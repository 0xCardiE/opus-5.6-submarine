// Enemy ships: station keeping, zigzag, evasion, escort hunting tactics, guns, searchlights, star shells.
import { clamp, damp, wrapPi, wrap2pi, KN, DEG, approachAngle, bearingTo, dist2d, headingVec, localToWorld, worldToLocal } from '../core/math.js';
import { SHIP_TYPES } from '../core/shipdata.js';
import { SUB } from '../core/constants.js';
import { gauss, waterDepth, lineOfSight, cull, inHull, brg3 } from './util.js';
import { stepShipDamage, speedLimit, isAfloat } from './damage.js';
import { spawnShell, elevationFor, dropCharge } from './weapons.js';
import { damagePlayer } from './player.js';
import { setListening, nextAttacker, nextListener, standAndListen, lurker } from './listen.js';

const DC = { destroyer: { n: 35, pat: [[0, 0], [0.4, -1], [0.4, 1], [3.2, 0], [3.6, -1], [3.6, 1], [6.4, 0]] }, corvette: { n: 30, pat: [[0, 0], [0.4, -1], [0.4, 1], [3.8, 0], [7.6, 0]] }, patrol: { n: 9, pat: [[0, 0], [3.6, 0], [7.2, 0]] } };
const ACC = { destroyer: 0.2, corvette: 0.12, patrol: 0.22, carrier: 0.05, battleship: 0.04 };

export function createShipState(S, d, id) {
  const T = SHIP_TYPES[d.type], r = S.rng, light = S.scenario.searchlights && (T.escort || d.type === 'battleship');
  return {
    id, type: d.type, nation: d.nation, name: d.name || T.label, label: T.label, role: d.role || (T.escort ? 'patrol' : 'convoy'), isTarget: !!d.isTarget, escort: T.escort, tons: d.tons || T.tons,
    x: d.x, z: d.z, heading: wrap2pi(d.heading || 0), speed: d.anchored ? 0 : (d.speed || 0) * KN, hp: T.hp, maxHp: T.hp, length: T.length, beam: T.beam, draft: T.draft, height: T.height, freeboard: T.freeboard, maxSpeed: d.type === 'patrol' && (d.speed || 0) < 6.5 ? 13 : T.maxSpeed, guns: T.guns,
    anchored: !!d.anchored, state: 'cruise', listening: false, alert: 0, fire: 0, smoke: 0, damage: [], sink: null, yawRate: 0, light: light ? { yaw: d.heading || 0, pitch: -0.02, on: false } : null, cargo: d.cargo,
    ai: { sus: 0, susBy: 'lookout', hyd: 0, echo: 0, senseT: r() * 0.4, pingT: r() * 6, thinkT: r() * 0.5, skill: r.range(0.88, 1.08), wantH: d.heading || 0, wantV: (d.speed || 0) * KN, goH: d.heading || 0, goV: (d.speed || 0) * KN,
      cruise: (d.speed || 0) * KN, route: d.route || null, leg: 1, phase: null, cool: 0, dcs: DC[d.type]?.n || 0, gunT: r.range(2, 5), gerr: 230, mgT: 0, ph: r.range(0, 6.28), ox: 0, oz: 0, jx: 0, jz: 0, wp: null, wpT: 0, leg2: 0, ramT: -99 },
  };
}
export function initAI(S) {
  const conv = S.world.ships.filter((s) => s.role === 'convoy' && !s.anchored); S.guide = null; S.roleT = 0; S.flareT = 0; S.wantFlares = 0;
  if (conv.length) {
    const lead = conv.find((s) => s.isTarget) || conv[0], n = conv.length, v = lead.ai.cruise;
    S.guide = { x: conv.reduce((q, s) => q + s.x, 0) / n, z: conv.reduce((q, s) => q + s.z, 0) / n, base: lead.heading, heading: lead.heading, speed: v, v, fast: v > 11 * KN, zig: 0, zigT: S.rng.range(100, 170), side: S.rng.sign(), evade: 0, evadeH: 0 };
    for (const s of S.world.ships) if (!s.anchored && s.role !== 'patrol') { s.ai.station = true; s.ai.ox = s.x - S.guide.x; s.ai.oz = s.z - S.guide.z; }
  }
}

function stepGuide(S, dt) {
  const g = S.guide, h = S.hunt, t = S.world.t; if (!g) return;
  if (h.level >= 2 && h.newDatum !== undefined && t > g.evade) {
    const b = bearingTo(g, h), rel = wrapPi(b - g.base), away = rel > 0 ? -1 : 1; g.evade = t + 300; g.evadeH = g.base + away * (g.fast ? 45 : 35) * DEG;
    for (const s of S.world.ships) if (s.ai.station && !s.escort) { s.ai.jx = gauss(S.rng) * 70; s.ai.jz = gauss(S.rng) * 70; }
  }
  if (g.fast && (g.zigT -= dt) <= 0) { g.side = -g.side; g.zig = g.zig === 0 || S.rng() < 0.75 ? g.side * S.rng.range(14, 26) * DEG : 0; g.zigT = S.rng.range(130, 220); }
  const want = t < g.evade && h.level >= 1 ? g.evadeH : g.base + g.zig;
  g.heading = approachAngle(g.heading, want, 0.008 * dt); g.v = damp(g.v, g.speed * (h.level >= 2 ? 1.12 : 1), 0.05, dt);
  const v = headingVec(g.heading); g.x += v.x * g.v * dt; g.z += v.z * g.v * dt;
}

// ---------------------------------------------------------------- roles
const mobile = (s) => s.escort && !s.anchored && isAfloat(s) && s.state !== 'dead';
function assignRoles(S) {
  const h = S.hunt, w = S.world, t = w.t, list = S._esc || (S._esc = []); list.length = 0;
  for (const s of w.ships) if (mobile(s)) { s.ai.d = Math.hypot(s.x - h.x, s.z - h.z); list.push(s); }
  if (h.level < 2) { for (const s of list) { s.ai.role = h.level === 1 && t - h.t < 200 && s === nearest(list) && s.ai.d < 3000 ? 'look' : null; if (s.ai.phase === 'run') s.ai.phase = null; } return; }
  list.sort((a, b) => a.ai.d - b.ai.d); S.huntFar = list.length > 0 && list[0].ai.d > 700 && list[0].ai.d < 9000;
  const guard = S.guide && list.length >= 3 ? list[list.length - 1] : null; let n = 0, attacker = null;
  if (h.level === 3) for (const s of list) if (s.ai.phase === 'run' || s.ai.phase === 'drop') { attacker = s; break; }
  let near = 0; for (const s of list) if (s !== guard && s.ai.d < 4500) near++; const team = h.level === 3 && near >= 2; if (team) attacker ||= nextAttacker(list, guard, t);
  const ear = team ? nextListener(list, attacker, guard) : null, wait = lurker(S, list);
  for (const s of list) {
    const a = s.ai; if (a.phase === 'run' || a.phase === 'drop' || a.phase === 'open') { a.role = 'attack'; n++; continue; }
    if (s === guard || a.d > 9000 || n >= (h.level === 3 ? 3 : 2)) { a.role = null; continue; }
    if (h.level === 3) { if (s === ear) a.role = 'listen'; else if (s === attacker || !team && !attacker && t > a.cool && a.dcs > 0) { a.role = 'attack'; attacker = s; } else a.role = n <= 1 ? 'ping' : 'ring'; }
    else if (wait && a.d < 5000) a.role = s === wait ? 'lurk' : 'leave'; else { if (a.role !== 'search') { a.role = 'search'; a.wp = null; a.leg2 = n * 2; } }
    n++;
  }
}
const nearest = (l) => { let b = null; for (const s of l) if (!b || s.ai.d < b.ai.d) b = s; return b; };

// ---------------------------------------------------------------- think (2 Hz)
function goTo(a, s, x, z, v) { a.wantH = Math.atan2(x - s.x, -(z - s.z)); a.wantV = v; }
function think(S, s) {
  const a = s.ai, h = S.hunt, g = S.guide, w = S.world, p = w.player, t = w.t, max = speedLimit(s), age = t - h.t;
  if (s.state === 'dead') { a.wantV = 0; return; }
  if (a.comb && t < a.comb.until) { if (t > a.comb.delay) { a.wantH = a.comb.heading; a.wantV = max; s.state = 'evade'; return; } } else a.comb = null;
  if (s.escort && a.role) {
    const hx = h.x + h.vx * Math.min(age, 45), hz = h.z + h.vz * Math.min(age, 45), d = Math.hypot(hx - s.x, hz - s.z);
    const surf = h.seenT > t - 6 && p.depth < 4 && !p.destroyed;
    if (surf) { // on the surface: close, shoot, ram
      s.state = 'attack'; const tgo = d / Math.max(4, s.speed + 2); a.phase = null; const ram = a.role === 'attack' || d < 600;
      if (ram || d > 1800) goTo(a, s, hx + h.vx * tgo * 0.8, hz + h.vz * tgo * 0.8, max * 0.95); else { a.wantH = bearingTo(s, h) + 0.9 * Math.sign(Math.sin(a.ph)); a.wantV = max * 0.7; }
      return;
    }
    if (a.role === 'attack') { attackRun(S, s, a, hx, hz, d, age, max); return; }
    if (a.role === 'listen') { s.state = 'search'; standAndListen(s, a, hx, hz, d, max, goTo); return; }
    if (a.role === 'lurk') { s.state = 'search'; a.wantV = 0; a.wantH = s.heading; return; }
    if (a.role === 'leave') { s.state = 'cruise'; a.wantH = bearingTo(h, s); a.wantV = Math.min(max, d > 3600 ? 6 * KN : 15 * KN); a.wp = null; return; }
    if (a.role === 'ping' || a.role === 'ring') {
      s.state = 'search'; const R = a.role === 'ping' ? 650 : 1150, b = bearingTo(h, s) + (d < R * 1.6 ? 0.55 : 0.1) * Math.sign(Math.sin(a.ph));
      goTo(a, s, hx + Math.sin(b) * R, hz - Math.cos(b) * R, d > R * 2 ? Math.min(max, 20 * KN) : Math.min(max, 9.5 * KN)); return;
    }
    s.state = 'search'; // expanding square round the datum, sprint and drift
    const far = d > 1500 + h.err;
    if (!a.wp || Math.hypot(a.wp.x - s.x, a.wp.z - s.z) < 130 || t > a.wpT || h.newDatum === true) {
      const k = a.leg2++, r = Math.min(2300, 180 + h.err * 0.4 + 190 * (k >> 1)), an = a.ph + k * Math.PI / 2; a.wp = far && k < 3 ? { x: h.x + Math.sin(an) * h.err * 0.4, z: h.z - Math.cos(an) * h.err * 0.4 } : { x: h.x + Math.sin(an) * r, z: h.z - Math.cos(an) * r }; a.wpT = t + (far ? 240 : 100);
      if (S.landless === false && waterDepth(S, a.wp.x, a.wp.z) < s.draft + 3) a.wpT = t + 2;
      if (d < 750 && h.err < 480 && age < 220 && a.dcs > 8 && t > a.cool && S.rng() < 0.7) { a.cool = t + 38; a.dcs -= 3; a.drops = [[0, 0], [3.2, S.rng.sign()], [6.4, 0]]; a.dropT = 0; } // scare charges on the datum
    }
    const listen = (t + a.ph * 9) % 62 < 30; goTo(a, s, a.wp.x, a.wp.z, far ? Math.min(max, 28 * KN) : Math.min(max, (listen ? 7.5 : 14.5) * KN)); return;
  }
  if (a.route && !s.anchored) {
    const q = a.route[a.leg % a.route.length]; if (Math.hypot(q.x - s.x, q.z - s.z) < 130 + s.length) a.leg++;
    s.state = 'cruise'; goTo(a, s, q.x, q.z, Math.min(max, a.cruise)); return;
  }
  if (a.station && g) {
    let ox = a.ox + a.jx, oz = a.oz + a.jz;
    if (s.escort) { const q = Math.sin(t * 0.03 + a.ph) * 190, v = headingVec(g.base + Math.PI / 2); ox += v.x * q; oz += v.z * q; }
    const v = headingVec(g.heading), px = g.x + ox, pz = g.z + oz, along = (px - s.x) * v.x + (pz - s.z) * v.z, look = Math.max(s.escort ? 260 : 420, g.v * 45), dd = Math.hypot(px - s.x, pz - s.z);
    s.state = t < g.evade && h.level >= 1 ? 'evade' : g.zig ? 'zigzag' : 'cruise';
    if (dd > 1500) goTo(a, s, px + v.x * dd * 0.5, pz + v.z * dd * 0.5, max * 0.92);
    else if (along < -350) { a.wantH = g.heading; a.wantV = g.v * 0.55; }
    else goTo(a, s, px + v.x * look, pz + v.z * look, clamp(g.v + along * 0.012, g.v * 0.5, Math.max(g.v * 1.02, Math.min(max, g.v * 1.7))));
    a.wantV = Math.min(max, a.wantV); return;
  }
  if (!s.anchored) a.wantV = Math.min(max, a.cruise);
}

function attackRun(S, s, a, hx, hz, d, age, max) {
  const h = S.hunt, t = S.world.t; s.state = 'attack';
  if (a.phase === 'open') { a.wantV = Math.min(max, 17 * KN); if (t > a.openT) { a.phase = null; a.cool = t + S.rng.range(12, 30); a.role = 'ping'; } return; }
  if (a.phase === 'drop') { a.wantV = Math.min(max, 15.5 * KN); return; }
  if (h.err > 170 && d < 400) { a.role = 'search'; a.wp = null; a.leg2 = 0; return; }
  const v = Math.max(5, s.speed), lead = h.depth / 4.25 + 2, tgo = Math.max(0, d / v) + lead, ax = h.x + h.vx * Math.min(60, age + tgo), az = h.z + h.vz * Math.min(60, age + tgo);
  if (a.phase !== 'run' && d < 260) { a.phase = 'run'; a.runT = t; a.dmin = 1e9; }
  if (a.phase === 'run') {
    const v2 = headingVec(s.heading), al = (ax - s.x) * v2.x + (az - s.z) * v2.z, off = Math.hypot(ax - s.x, az - s.z);
    if (al < s.length * -0.32 || t - a.runT > 55) {
      if (off < 130 && (h.level === 3 || h.err < 200)) { a.phase = 'drop'; a.drops = DC[s.type].pat.slice(0, a.dcs); a.dcs -= a.drops.length; a.dropT = 0; a.runN = (a.runN || 0) + 1; a.wantH = s.heading; return; }
      a.phase = 'open'; a.openT = t + 20; a.runN = (a.runN || 0) + 1; return;
    }
    if (al > 0) a.wantH = Math.atan2(ax - s.x, -(az - s.z)); a.wantV = Math.min(max, 16.5 * KN); return;
  }
  goTo(a, s, ax, az, d > 1100 ? Math.min(max, 24 * KN) : Math.min(max, 13.5 * KN));
}

/** keep clear of land and other ships: sets goH, goV from wantH, wantV */
const FEEL = [0, 0.35, -0.35, 0.75, -0.75, 1.2, -1.2, 1.7, -1.7, 2.4, -2.4, 3.1];
function avoid(S, s) {
  const a = s.ai, ships = S.world.ships; let h = a.wantH, v = a.wantV; const sv = headingVec(s.heading);
  let worst = 65, bias = 0;
  for (let i = 0; i < ships.length; i++) {
    const o = ships[i]; if (o === s || o.state === 'sunk' && !o.sink.resting) continue; const dx = o.x - s.x, dz = o.z - s.z, d2 = dx * dx + dz * dz; if (d2 > 810000) continue;
    const ov = headingVec(o.heading), rx = ov.x * o.speed - sv.x * s.speed, rz = ov.z * o.speed - sv.z * s.speed, rv = rx * rx + rz * rz; if (rv < 0.02) continue;
    const tc = clamp(-(dx * rx + dz * rz) / rv, 0, 90), cx = dx + rx * tc, cz = dz + rz * tc, miss = Math.hypot(cx, cz), need = (s.length + o.length) * 0.5 + 35;
    if (miss < need && tc < worst) { worst = tc; const side = cx * Math.cos(s.heading) + cz * Math.sin(s.heading), fwd = dx * sv.x + dz * sv.z; bias = fwd < -s.length * 0.5 ? 0 : (side > 0 || Math.abs(side) < 4 && s.id > o.id ? -1 : 1) * (0.5 + 0.7 * (1 - miss / need)); if (!s.escort && tc < 30 && fwd > 0) v *= 0.6; }
  }
  if (bias && a.phase !== 'drop') h = s.heading + bias;
  if (!S.landless) {
    const reach = Math.max(170, s.speed * 26) + s.length * 0.5, need = s.draft + 2.2; let best = null;
    for (const f of FEEL) {
      const c = h + f, x = Math.sin(c), z = -Math.cos(c);
      if (waterDepth(S, s.x + x * reach * 0.33, s.z + z * reach * 0.33) > need && waterDepth(S, s.x + x * reach * 0.66, s.z + z * reach * 0.66) > need && waterDepth(S, s.x + x * reach, s.z + z * reach) > need) { best = f; break; }
    }
    if (best === null) { v = Math.min(v, 2); h += Math.PI; } else if (best) { h += best; v = Math.min(v, Math.max(3, a.wantV * (1 - 0.2 * Math.abs(best)))); }
    if (Math.abs(wrapPi(h - s.heading)) > 0.6) v = Math.min(v, Math.max(3, a.wantV * 0.6));
  }
  a.goH = h; a.goV = v;
}

function move(S, s, dt) {
  const a = s.ai, acc = ACC[s.type] || 0.035, dv = a.goV - s.speed; s.speed = Math.max(0, s.speed + clamp(dv * 0.3, -acc * 1.3, acc) * dt);
  const R = s.length * (s.escort ? 2.1 : 3.2), lim = (s.speed + (s.escort ? 0.4 : 0.05)) / R, want = clamp(wrapPi(a.goH - s.heading) * (s.escort ? 0.16 : 0.06), -lim, lim);
  s.yawRate = damp(s.yawRate, want, s.escort ? 0.6 : 0.25, dt); s.heading = wrap2pi(s.heading + s.yawRate * dt);
  const v = headingVec(s.heading), x = s.x + v.x * s.speed * dt, z = s.z + v.z * s.speed * dt;
  if (!S.landless && waterDepth(S, x, z) < s.draft + 0.6 && waterDepth(S, x, z) < waterDepth(S, s.x, s.z)) { s.speed *= Math.max(0, 1 - 2 * dt); s.heading = wrap2pi(s.heading + 0.03 * dt); return; }
  s.x = x; s.z = z;
}

// ---------------------------------------------------------------- guns, lights
function gunnery(S, s, a, dt) {
  const h = S.hunt, w = S.world, p = w.player, t = w.t; a.gunT -= dt;
  if (p.destroyed || p.depth > 3 || h.level < 3 || t - h.seenT > 5 || s.guns < 1 || s.type === 'carrier') { a.gerr = Math.min(260, a.gerr + dt * 6); return; }
  const d = dist2d(s, p), reach = (s.escort ? 1 : 0.7) * (S.sig.light > 0.5 ? 6500 : 2600); if (d > reach || s.anchored && a.sus < 0.3) return;
  if (a.gunT <= 0) {
    a.gunT = (s.escort ? 5.2 : 8.5) * S.rng.range(0.9, 1.2); if (!S.landless && !lineOfSight(S, s.x, s.z, p.x, p.z, 10)) return;
    const n = s.type === 'destroyer' ? 3 : 1, v0 = 740, tof = d / (v0 * 0.98); const dark = S.sig.light < 0.5 ? 1.5 : 1; a.gerr = Math.max((20 + d * 0.013) * dark, a.gerr * (dark > 1 ? 0.88 : 0.84) + Math.abs(p.yawRate) * 500);
    const ex = p.x + Math.sin(p.heading) * p.speed * tof + gauss(S.rng) * a.gerr * 0.6, ez = p.z - Math.cos(p.heading) * p.speed * tof + gauss(S.rng) * a.gerr * 0.6;
    for (let i = 0; i < n; i++) {
      const m = localToWorld(s, 0, s.length * (i === 0 ? 0.3 : i === 1 ? 0.2 : -0.3)), tx = ex + gauss(S.rng) * (8 + d * 0.004), tz = ez + gauss(S.rng) * (8 + d * 0.004), y = s.freeboard + 3;
      spawnShell(S, { x: m.x, y, z: m.z }, bearingTo(m, { x: tx, z: tz }), elevationFor(Math.hypot(tx - m.x, tz - m.z), v0, y), v0, 'enemy', 'main', s);
    }
    S.say('guns', 'They open fire on us!', 'bad', 'Watch officer', 45);
  }
  if (d < 900 && s.escort && (a.mgT -= dt) <= 0 && w.shells.length < 60) {
    a.mgT = S.rng() < 0.12 ? 1.6 : 0.16; const e = 5 + d * 0.012, tx = p.x + gauss(S.rng) * e, tz = p.z + gauss(S.rng) * e;
    spawnShell(S, { x: s.x, y: s.freeboard + 4, z: s.z }, bearingTo(s, { x: tx, z: tz }), elevationFor(Math.hypot(tx - s.x, tz - s.z), 800, s.freeboard + 3), 800, 'enemy', 'mg', s);
  }
}
function lights(S, s, a, dt) {
  const l = s.light; if (!l) return; const h = S.hunt, t = S.world.t, p = S.world.player, d = Math.hypot(h.x - s.x, h.z - s.z);
  const on = S.light < 0.5 && h.level >= 2 && t - h.t < 230 && s.state !== 'dead' && (S.landless ? d < 1700 && s.escort && !!a.role : d < 5000);
  if (on !== l.on) { l.on = on; S.bus.emit('searchlight', { ship: s, on }); }
  if (!on) return;
  const seen = a.sus >= 0.6 && S.sig.hull + S.sig.scope > 0.05, b = seen ? bearingTo(s, p) : bearingTo(s, h) + Math.sin(t * 0.21 + a.ph) * 0.75;
  l.yaw = approachAngle(l.yaw, b, 0.45 * dt); l.pitch = -Math.atan2(s.freeboard + 8, seen ? dist2d(s, p) : clamp(d, 400, 1500));
}
function flares(S, dt) {
  const w = S.world, h = S.hunt; S.flareT -= dt;
  for (const f of w.flares) { f.life -= dt / 46; f.y = Math.max(5, f.y - 5.5 * dt); f.x += f.wx * dt; f.z += f.wz * dt; }
  if (w.flares.length && w.flares[0].life <= 0) cull(w.flares, (f) => f.life > 0);
  if (S.light > 0.5 || S.flareT > 0 || h.level < 2) return;
  if (h.level === 3 && S.sig.hull > 0.05 && w.t - h.t < 20 && w.t - h.seenT < 40) S.wantFlares = Math.max(S.wantFlares, 1);
  if (S.wantFlares < 1 || w.flares.length >= 3 || !w.ships.some((s) => isAfloat(s) && s.guns > 0 && Math.hypot(s.x - h.x, s.z - h.z) < 5500)) return;
  S.wantFlares--; S.flareT = S.rng.range(7, 13);
  const f = { id: S.nextId++, x: h.x + gauss(S.rng) * 260, y: S.rng.range(270, 340), z: h.z + gauss(S.rng) * 260, life: 1, wx: 1.5, wz: 0.8 }; w.flares.push(f);
  S.bus.emit('flareFired', { pos: { x: f.x, y: f.y, z: f.z } }); S.say('flare', 'Star shell overhead!', 'warn', 'Watch officer', 50);
}

function collide(S, s, a) {
  const p = S.world.player, dx = p.x - s.x, dz = p.z - s.z, r = s.length * 0.5 + 40; if (p.destroyed || dx * dx + dz * dz > r * r || p.depth > s.draft + 4.3 || s.state === 'sunk' || S.world.t - a.ramT < 20) return;
  for (let f = -0.5; f <= 0.5; f += 0.125) {
    if (p.depth > s.draft + 1 && Math.abs(f) > 0.13) continue; // only the tower can touch the keel
    const q = localToWorld(p, 0, f * SUB.length), l = worldToLocal(s, q.x, q.z);
    if (!inHull(l.right, l.fwd, s.length, s.beam, 1.5)) continue;
    a.ramT = S.world.t; const rel = Math.hypot(Math.sin(s.heading) * s.speed - Math.sin(p.heading) * p.speed, Math.cos(s.heading) * s.speed - Math.cos(p.heading) * p.speed), tower = p.depth > s.draft + 1;
    S.bus.emit('rammed', { ship: s }); S.say('ram', tower ? 'Something hit the tower!' : 'Collision!', 'bad', 'Officer', 5);
    damagePlayer(S, clamp((tower ? 0.025 : 0.055) * rel, 0.02, 0.75), 'ramming', 0.0008 * rel); p.speed *= 0.4; s.speed *= 0.75;
    if (s.escort) s.hp -= rel * 1.5; return;
  }
}

export function stepShips(S, dt) {
  const w = S.world, h = S.hunt; stepGuide(S, dt); if ((S.roleT -= dt) <= 0) { S.roleT = 1; assignRoles(S); }
  for (let i = 0; i < w.ships.length; i++) {
    const s = w.ships[i], a = s.ai; stepShipDamage(S, s, dt); collide(S, s, a);
    if (s.sink) { s.listening = false; if (s.speed > 0.05) { const v = headingVec(s.heading); s.x += v.x * s.speed * dt; s.z += v.z * s.speed * dt; } continue; }
    if (!s.anchored) {
      if ((a.thinkT -= dt) <= 0) { a.thinkT += 0.4; think(S, s); setListening(S, s, a.wantV === 0 && (a.role === 'listen' || a.role === 'lurk') && s.speed < 1.4 && isAfloat(s)); avoid(S, s); }
      move(S, s, dt);
    }
    if (a.drops) {
      a.dropT += dt; while (a.drops && a.drops.length && a.drops[0][0] <= a.dropT) {
        const k = a.drops[0][1]; a.drops = a.drops.slice(1); const floor = waterDepth(S, s.x, s.z);
        dropCharge(S, s, k, Math.min(floor - 1, clamp(h.depth + gauss(S.rng) * h.depthErr * 0.55, 12, 230)));
      }
      if (!a.drops.length) { a.drops = null; if (a.phase === 'drop') { a.phase = 'open'; a.openT = w.t + 32; a.wantH = s.heading; } }
    }
    gunnery(S, s, a, dt); lights(S, s, a, dt);
  }
  if (h.newDatum === true) h.newDatum = false;
  flares(S, dt); shoreGuns(S, dt);
  cull(w.ships, (s) => { const gone = s.state === 'sunk' && !s.sink.resting && w.t - s.ai.sunkT > 25; if (gone) S.byId.delete(s.id); return !gone; });
}
function shoreGuns(S, dt) {
  const list = S.scenario.shoreGuns, p = S.world.player, h = S.hunt; if (!list || !list.length || h.level < 3 || p.depth > 2 || S.world.t - h.seenT > 5) return;
  for (let i = 0; i < list.length; i++) {
    const g = list[i], st = (S._shore || (S._shore = []))[i] || (S._shore[i] = { t: 4 + i * 2, e: 260 }); if ((st.t -= dt) > 0) continue; st.t = S.rng.range(8, 12);
    const d = dist2d(g, p); if (d > 4500) continue; st.e = Math.max(45, st.e * 0.85); const tx = p.x + gauss(S.rng) * st.e, tz = p.z + gauss(S.rng) * st.e, y = Math.max(6, -waterDepth(S, g.x, g.z) + 4);
    spawnShell(S, { x: g.x, y, z: g.z }, bearingTo(g, { x: tx, z: tz }), elevationFor(d, 740, y), 740, 'enemy', 'main', null);
  }
}
