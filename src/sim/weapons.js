// Torpedoes, fire control (TDC), deck gun, shells, depth charges.
import { clamp, damp, wrapPi, wrap2pi, KN, DEG, headingVec, localToWorld, worldToLocal, bearingTo, dist2d, approach } from '../core/math.js';
import { SUB } from '../core/constants.js';
import { gauss, brg3, waterDepth, cull, inHull } from './util.js';
import { hitByTorpedo, damageShip, isAfloat } from './damage.js';
import { damagePlayer } from './player.js';
import { blastHull } from './leaks.js';
import { torpedoWakeSeen, onExplosion } from './detection.js';
import { initTorpedoes, typeOf, takeFromRack, noneLeft, whyNot, makeTorpedo, newShot, endOf, stepShots } from './torpedoes.js';

const G = 9.81, ARM = 250, GYRO = 50 * DEG, TORP_TURN = 0.3, STRAIGHT = 32, FIRE_DEPTH = 26, RELOAD = 32, SHOT_GAP = 2.5;   // SHOT_GAP: s between two torpedo orders, so that fast taps cannot empty the tubes
export const GUN = { v0: 680, reload: 3.6, y: 3.3, fwd: 9, arc: 155 * DEG, slew: 46 * DEG, elev: 18 * DEG };

export function initWeapons(S) {
  S.wp = { queue: [], nextShot: 0, gunHeld: false, gunOrder: -1, loading: false, gunYaw: 0, gunPitch: 0.02, err: [0, 0, 0], errT: 0, solT: 0, obs: 0,
    sol: { bearing: 0, runTime: 0, ok: false, reason: '', where: 'bow', gyro: 0 } };
  initTorpedoes(S);
}

// ---------------------------------------------------------------- fire control
/** Course and run time for a torpedo from one end of the boat to a moving target (straight run, gyro turn, straight run). */
export function solveIntercept(p, where, tgt, v) {
  const tube = wrap2pi(p.heading + (where === 'stern' ? Math.PI : 0)), o = localToWorld(p, 0, (where === 'stern' ? -1 : 1) * SUB.length * 0.5), hv = headingVec(tube);
  const X = o.x + hv.x * STRAIGHT, Z = o.z + hv.z * STRAIGHT, tv = headingVec(tgt.heading), vx = tv.x * tgt.speed, vz = tv.z * tgt.speed, r = v / TORP_TURN;
  let course = bearingTo(o, tgt), T = 0, g = 0, run = 0;
  for (let i = 0; i < 9; i++) {
    g = wrapPi(course - tube); const s = Math.sign(g) || 1, t0 = STRAIGHT / v + Math.abs(g) / TORP_TURN;
    const cx = X + s * r * Math.cos(tube), cz = Z + s * r * Math.sin(tube), ex = cx - s * r * Math.cos(course), ez = cz - s * r * Math.sin(course);
    const dx = tgt.x + vx * t0 - ex, dz = tgt.z + vz * t0 - ez, a = vx * vx + vz * vz - v * v, b = 2 * (dx * vx + dz * vz), c = dx * dx + dz * dz, D = b * b - 4 * a * c;
    if (D < 0) return null;
    const q = Math.sqrt(D), t1 = (-b - q) / (2 * a), t2 = (-b + q) / (2 * a), t = Math.min(t1 > 0 ? t1 : 1e9, t2 > 0 ? t2 : 1e9);
    if (t > 1e8) return null;
    course = wrap2pi(Math.atan2(dx + vx * t, -(dz + vz * t))); T = t0 + t; run = T * v;
  }
  return { course, gyro: g, T, run, where };
}

export function lockTarget(S, id) {
  const p = S.world.player, w = S.wp, s = id == null ? null : S.world.ships.find((q) => q.id === id && q.state !== 'sunk');
  if (!s) { p.tdc.targetId = null; p.tdc.quality = 0; p.tdc.solution = null; return null; }
  if (p.tdc.targetId !== s.id) {
    p.tdc.targetId = s.id; p.tdc.quality = 0.08; w.solT = 0;
    for (let i = 0; i < 3; i++) w.err[i] = clamp(gauss(S.rng), -1.6, 1.6);
    const c = S.contacts.get(s.id);
    S.say('lock', `Target ${c && c.type ? s.label.toLowerCase() : 'unknown ship'}, bearing ${brg3(bearingTo(p, s))}`, 'info', 'Watch officer', 3);
  }
  updateTDC(S, 0); return s.id;
}

export function updateTDC(S, dt) {
  const p = S.world.player, d = p.tdc, w = S.wp; if (d.targetId == null) return;
  const s = S.byId.get(d.targetId);
  if (!s || s.state === 'sunk' || (s.state === 'sinking' && s.sink.progress > 0.35)) { d.targetId = null; d.solution = null; d.quality = 0; return; }
  const range = dist2d(p, s), c = S.contacts.get(s.id), seen = c && c.source === 'visual' && c.age < 1.2, heard = c && c.age < 2;
  const looking = seen && (!S.view || Math.abs(wrapPi(bearingTo(p, s) - S.view.bearing)) < Math.max(4 * DEG, S.view.fov * 0.6 + 2 * DEG));
  if (looking) { const rate = 1 / (7 + range / 210); d.quality = Math.min(1, d.quality + dt * rate); w.obs += dt; }
  else if (seen) d.quality = d.quality < 0.6 ? d.quality + dt / 45 : d.quality - dt / 200;
  else if (heard) d.quality += dt * (d.quality < 0.4 ? 1 / 60 : -1 / 140);
  else d.quality -= dt / 90;
  const turn = Math.abs(s.yawRate); if (turn > 0.004 && d.quality > 0.3) d.quality -= dt * Math.min(0.12, turn * 3.5);
  d.quality = clamp(d.quality, 0.02, 1);
  const q = (1 - d.quality) + 0.02, e = w.err;
  d.range = Math.max(50, range * (1 + e[0] * 0.2 * q)); d.bearing = bearingTo(p, s);
  const h = wrap2pi(s.heading + e[1] * 0.4 * q); d.speed = s.speed < 0.15 && d.quality > 0.2 ? 0 : Math.max(0, s.speed * (1 + e[2] * 0.28 * q) + (s.speed < 0.15 ? 0 : 0.35 * e[2] * q));
  d.heading = h; d.aob = wrapPi(d.bearing + Math.PI - h);
  w.solT -= dt; if (w.solT > 0) return; w.solT = 0.2;
  computeSolution(S);
}
function computeSolution(S) {
  const p = S.world.player, d = p.tdc, w = S.wp, sol = w.sol, est = { x: p.x + Math.sin(d.bearing) * d.range, z: p.z - Math.cos(d.bearing) * d.range, heading: d.heading, speed: d.speed };
  const T = typeOf(S), kind = p.torpKind, b = solveIntercept(p, 'bow', est, T.speed), hasStern = p.tubes.some((t) => t.where === 'stern'), st = hasStern ? solveIntercept(p, 'stern', est, T.speed) : null;
  const rdy = (wh) => p.tubes.some((t) => t.where === wh && t.state === 'ready' && t.kind === kind);
  let best = b;
  if (st && Math.abs(st.gyro) <= GYRO && (!b || Math.abs(b.gyro) > GYRO || (!rdy('bow') && rdy('stern')))) best = st;
  d.solution = sol; sol.ok = false;
  if (!best) { sol.reason = 'Target is too fast to reach'; sol.bearing = d.bearing; sol.runTime = 0; sol.gyro = 0; return; }
  sol.bearing = best.course; sol.runTime = best.T; sol.where = best.where; sol.gyro = best.gyro; sol.run = best.run;
  if (Math.abs(best.gyro) > GYRO) { const need = Math.abs(best.gyro) - GYRO; sol.reason = `Turn the boat ${Math.ceil(need / DEG)}° to ${best.gyro > 0 ? 'starboard' : 'port'}`; }
  else if (best.run > T.range) sol.reason = `Out of range (${(best.run / 1000).toFixed(1)} km)`;
  else if (best.run < ARM + 40) sol.reason = 'Too close, torpedo will not arm';
  else if (p.depth > FIRE_DEPTH) sol.reason = 'Too deep to fire';
  else if (!rdy(best.where)) sol.reason = whyNot(S, best.where);
  else { sol.ok = true; sol.reason = d.quality > 0.8 ? 'Solution good' : d.quality > 0.5 ? 'Solution fair, keep watching' : 'Solution weak, keep watching'; }
}

export function fireTorpedo(S, { bearing } = {}) {
  const p = S.world.player, w = S.wp; if (p.destroyed) return false;
  const no = (t) => { S.say('nofire', t, 'warn', 'Torpedo room', 1.5); return false; };
  if (p.depth > FIRE_DEPTH) return no('Too deep to fire. Come up to periscope depth');
  if (w.queue.length || S.world.t < w.nextShot) return false;   // the last order is still in work
  const s = p.tdc.targetId != null ? S.byId.get(p.tdc.targetId) : null; let where = 'bow', course, spread, depth = 3.2;
  if (s) {
    computeSolution(S); const sol = w.sol;
    if (!sol.ok) return no(sol.reason.startsWith('Turn') ? `Turn the boat. ${sol.reason.replace('Turn the boat ', '')}` : sol.reason);
    where = sol.where; course = sol.bearing;
    spread = Math.atan2(s.length * 0.27 * Math.max(0.35, Math.abs(Math.sin(p.tdc.aob))), Math.max(300, p.tdc.range)) + (1 - p.tdc.quality) * 1.6 * DEG;
    depth = Math.max(1, Math.min(4.5, s.draft * 0.6));
  } else {
    course = wrap2pi(bearing ?? p.heading); const g = wrapPi(course - p.heading), gs = wrapPi(course - p.heading - Math.PI);
    if (Math.abs(g) > GYRO) { if (Math.abs(gs) <= GYRO && p.tubes.some((t) => t.where === 'stern')) where = 'stern'; else return no('Turn the boat. Bearing is outside the tube arc'); }
    spread = 1.6 * DEG;
  }
  const ready = p.tubes.filter((t) => t.where === where && t.state === 'ready' && t.kind === p.torpKind);
  if (!ready.length) return no(whyNot(S, where));
  const n = Math.min(p.salvo, ready.length), shot = newShot(S, n, s ? w.sol.runTime : 0, s ? s.id : null, p.torpKind), draft = s ? s.draft : 0;
  for (let i = 0; i < n; i++) w.queue.push({ tube: ready[i], course: wrap2pi(course + (n > 1 ? (i - (n - 1) / 2) * spread * (n === 2 ? 1 : 0.75) : 0)), depth, delay: i * 1.3, shot, draft });
  S.say('fire', n > 1 ? `Salvo of ${n}, fire!` : `Tube ${ready[0].id}, fire!`, 'info', 'Torpedo officer', 0.5);
  w.nextShot = S.world.t + (n - 1) * 1.3 + SHOT_GAP; p.shot = { t: S.world.t, n, tube: ready[0].id, run: s ? w.sol.runTime : 0, kind: p.torpKind, name: typeOf(S).name, weak: !!s && p.tdc.quality < 0.5 };
  stepQueue(S, 0); return true;
}
function stepQueue(S, dt) {
  const w = S.wp, p = S.world.player;
  if (p.destroyed || p.depth > FIRE_DEPTH + 4) { w.queue.length = 0; return; }   // the rest of the salvo stays in the tubes
  for (let i = 0; i < w.queue.length; i++) {
    const q = w.queue[i]; q.delay -= dt; if (q.delay > 0 || q.done) continue; q.done = true;
    const stern = q.tube.where === 'stern', o = localToWorld(p, i % 2 ? 1.2 : -1.2, (stern ? -1 : 1) * SUB.length * 0.5), h = wrap2pi(p.heading + (stern ? Math.PI : 0));
    const t = { id: S.nextId++, x: o.x, z: o.z, depth: Math.max(q.depth, p.depth), setDepth: q.depth, heading: h, course: q.course, speed: 0, owner: 'player', alive: true, run: 0, x0: p.x, z0: p.z, checked: new Set(), dud: false, landT: 0 };
    makeTorpedo(S, t, q.tube.kind, q.shot, q.draft); S.world.torpedoes.push(t); q.tube.state = 'empty'; q.tube.progress = 0; S.world.stats.fired++;
    S.bus.emit('torpedoFired', { torpedo: t, tube: q.tube });
  }
  if (w.queue.length && w.queue.every((q) => q.done)) { w.queue.length = 0; noneLeft(S); }
}
function stepTubes(S, dt) {
  const p = S.world.player; S.wp.loading = false; if (p.destroyed) return;
  for (const end of ENDS) {
    let cur = null; for (const t of p.tubes) if (t.where === end && t.state === 'loading') { cur = t; break; }
    if (!cur && p.torpedoes > 0) for (const t of p.tubes) if (t.where === end && t.state === 'empty') { cur = t; t.kind = takeFromRack(p); t.state = 'loading'; t.progress = 0; break; }
    if (!cur) continue;
    S.wp.loading = !p.silent; cur.progress = Math.min(1, cur.progress + dt / RELOAD * (p.silent ? 0.35 : 1) * (p.flooding > 0.4 ? 0.5 : 1));
    if (cur.progress >= 1) { cur.state = 'ready'; S.bus.emit('tubeLoaded', { tube: cur }); S.say('load', `Tube ${cur.id} loaded${S.wp.types.electric ? `, ${S.wp.types[cur.kind].name}` : ''}`, 'info', 'Torpedo room', 2); }
  }
}
const ENDS = ['bow', 'stern'];

export function stepTorpedoes(S, dt) {
  const w = S.world, list = w.torpedoes; if (S.wp.queue.length) stepQueue(S, dt); stepTubes(S, dt); stepShots(S);
  for (let i = 0; i < list.length; i++) {
    const t = list[i]; if (!t.alive) continue;
    if (t.run > STRAIGHT) t.heading = wrap2pi(t.heading + clamp(wrapPi(t.course - t.heading), -TORP_TURN * dt, TORP_TURN * dt));
    t.x += Math.sin(t.heading) * t.speed * dt; t.z -= Math.cos(t.heading) * t.speed * dt; t.run += t.speed * dt; t.depth = damp(t.depth, t.setDepth, 0.6, dt);
    if (t.run > t.range) { t.alive = false; endOf(S, t, 'gone'); S.bus.emit('torpedoExpired', { pos: { x: t.x, y: -t.depth, z: t.z }, torpedo: t }); continue; }
    if (t.blowAt && t.run > t.blowAt) { blowEarly(S, t); continue; }
    if (!S.landless && (t.landT -= dt) <= 0) {
      t.landT = 0.15; if (waterDepth(S, t.x, t.z) < t.depth + 0.4) {
        t.alive = false; const pos = { x: t.x, y: -t.depth, z: t.z };
        endOf(S, t, 'gone');
        if (t.run > ARM && !t.fail) { S.bus.emit('torpedoHit', { pos, ship: null, dud: false, torpedo: t }); onExplosion(S, t, null); S.say('land', 'Torpedo hit the shore', 'warn', 'Watch officer', 8); } else S.bus.emit('torpedoExpired', { pos, torpedo: t });
        continue;
      }
    }
    for (let k = 0; k < w.ships.length; k++) {
      const s = w.ships[k]; if (s.state === 'sunk') continue;
      const dx = t.x - s.x, dz = t.z - s.z, d2 = dx * dx + dz * dz, h = s.length * 0.5 + 3;
      if (d2 > h * h) { if (d2 < 620 * 620 && !t.checked.has(s.id) && t.run > 120) { t.checked.add(s.id); torpedoWakeSeen(S, t, s); } continue; }
      const l = worldToLocal(s, t.x, t.z);
      if (!inHull(l.right, l.fwd, s.length, s.beam, 0.8)) continue;
      if (t.depth > s.draft - (s.sink ? s.sink.y : 0) + 0.7) { if (t.fail === 'deep' && !t.under && isAfloat(s)) { t.under = s.id; t.underT = w.t; } continue; }
      t.alive = false; const pos = { x: t.x, y: -t.depth, z: t.z };
      if (t.dud || t.run < ARM) {
        w.dudT = w.t; S.bus.emit('torpedoDud', { pos, ship: s, torpedo: t }); endOf(S, t, 'dud'); S.world.stats.duds = (S.world.stats.duds || 0) + 1;
        S.say('dud', t.run < ARM ? 'Hit, but too close to arm!' : 'She is hit, but no explosion. A dud!', 'bad', 'Sonar', 1); if (!s.anchored) torpedoWakeSeen(S, t, s, true);
      } else { S.say('hit', S.rng.pick(['Torpedo hit!', 'Hit! Explosion on the target', 'We have a hit!']), 'good', 'Sonar', 2); endOf(S, t, 'hit'); hitByTorpedo(S, s, t.x, t.z, t.depth, t); onExplosion(S, t, s); }
      break;
    }
    if (t.under && w.t - t.underT > 4 && !t.told) { endOf(S, t, 'deep'); w.stats.duds = (w.stats.duds || 0) + 1; S.say('deep', 'No explosion. It must have gone under her', 'bad', 'Torpedo officer', 2); }
  }
}
/** The pistol fires on its own, short of the target. The ship ahead sees the splash and turns. */
function blowEarly(S, t) {
  const w = S.world, pos = { x: t.x, y: -t.depth, z: t.z }; t.alive = false; endOf(S, t, 'early'); w.stats.duds = (w.stats.duds || 0) + 1;
  S.bus.emit('torpedoHit', { pos, ship: null, dud: false, early: true, torpedo: t }); S.say('early', t.due ? 'Too early! It exploded short of her' : 'Too early! It exploded in open water', 'bad', 'Watch officer', 2);
  let near = null, d = 900; for (const s of w.ships) { const r = dist2d(s, t); if (r < d && isAfloat(s)) { d = r; near = s; } } if (near && !near.anchored) torpedoWakeSeen(S, t, near, true); onExplosion(S, t, near);
}

// ---------------------------------------------------------------- guns and shells
export function stepGun(S, dt) {
  const p = S.world.player, g = p.gun, w = S.wp;
  g.ready = Math.min(1, g.ready + (g.manned ? dt / GUN.reload : 0));
  if (!g.manned) { w.gunHeld = false; w.gunOrder = -1; g.yaw = approach(g.yaw, 0, GUN.slew * dt * 0.5); g.pitch = approach(g.pitch, 0.02, GUN.elev * dt * 0.5); return; }
  const e = wrapPi(w.gunYaw - p.heading - g.yaw); g.yaw = wrapPi(g.yaw + clamp(e, -GUN.slew * dt, GUN.slew * dt)); g.pitch = approach(g.pitch, w.gunPitch, GUN.elev * dt);
  g.lag = Math.max(Math.abs(wrapPi(w.gunYaw - p.heading - g.yaw)), Math.abs(w.gunPitch - g.pitch));
  if ((w.gunHeld || S.world.t < w.gunOrder) && g.ready >= 1 && g.lag < 0.6 * DEG) { w.gunOrder = -1; if (!fireGun(S)) w.gunHeld = false; }
}
/** Fire button at the deck gun. A press is one shell, as soon as the gun is loaded and on the aim point. A held button fires again after each reload. */
export function triggerGun(S, on) {
  const w = S.wp, g = S.world.player.gun; w.gunHeld = !!on && g.manned; if (!on || !g.manned) return;
  w.gunOrder = S.world.t + (g.ready >= 1 ? 4 : g.ready > 0.75 ? 1.2 : 0); if (g.ammo <= 0) fireGun(S);
}
export function gunMuzzle(p) { const o = localToWorld(p, 0, GUN.fwd), yaw = p.heading + p.gun.yaw; return { x: o.x + Math.sin(yaw) * 3.5, y: GUN.y - p.depth + Math.sin(p.gun.pitch) * 3.5, z: o.z - Math.cos(yaw) * 3.5 }; }
export function fireGun(S) {
  const p = S.world.player, g = p.gun, hs = S.hs; if (p.destroyed || !g.manned) return false;
  if (!p.surfaced) return S.say('gun', 'The gun is under water', 'warn', 'Gun crew', 3), false;
  if (hs > 3.2) return S.say('gun', 'Sea is too rough for the gun', 'warn', 'Gun crew', 5), false;
  if (g.ammo <= 0) return S.say('gun', 'No more shells', 'warn', 'Gun crew', 5), false;
  if (g.ready < 1) return false;
  if (Math.abs(g.yaw) > GUN.arc) return S.say('gun', 'The tower is in the way. Turn the boat', 'warn', 'Gun crew', 3), false;
  g.ready = 0; g.ammo--; S.world.stats.shells++;
  const sc = 0.0014 + 0.0009 * hs, yaw = p.heading + g.yaw + gauss(S.rng) * sc, el = g.pitch + gauss(S.rng) * sc * 0.75, m = gunMuzzle(p);
  spawnShell(S, m, yaw, el, GUN.v0, 'player', 'deck', null); S.gunFlash = S.world.t; return true;
}
export function spawnShell(S, m, yaw, el, v0, owner, kind, ship) {
  const c = Math.cos(el), dir = { x: Math.sin(yaw) * c, y: Math.sin(el), z: -Math.cos(yaw) * c };
  S.world.shells.push({ id: S.nextId++, x: m.x, y: m.y, z: m.z, vx: dir.x * v0, vy: dir.y * v0, vz: dir.z * v0, owner, kind, small: !!ship && ship.type === 'patrol', t: 0, alive: true });
  S.bus.emit('gunFired', { pos: { x: m.x, y: m.y, z: m.z }, dir, owner, kind, ship });
}
/** Elevation for range R at muzzle speed v (low arc, from height h). */
export const elevationFor = (R, v, h = 0) => 0.5 * Math.asin(Math.min(1, G * R / (v * v))) - Math.atan2(h, R);

function hitShip(S, q, ox, oy, oz) {
  const ships = S.world.ships, len = Math.hypot(q.x - ox, q.z - oz), n = Math.max(1, Math.ceil(len / 6));
  for (let i = 0; i < ships.length; i++) {
    const s = ships[i]; if (s.state === 'sunk' && !(s.sink && s.sink.resting)) continue;
    const dx = q.x - s.x, dz = q.z - s.z, h = s.length * 0.5 + len + 4; if (dx * dx + dz * dz > h * h) continue;
    const sy = s.sink ? s.sink.y : 0;
    for (let j = 1; j <= n; j++) {
      const f = j / n, x = ox + (q.x - ox) * f, y = oy + (q.y - oy) * f, z = oz + (q.z - oz) * f; if (y < -1.5) break;
      const l = worldToLocal(s, x, z), mid = Math.abs(l.fwd) < s.length * 0.22;
      if (y < sy + (mid ? s.height * 0.5 : s.freeboard + 0.5) && inHull(l.right, l.fwd, s.length, s.beam)) { S.hitPos = { x, y: Math.max(0.3, y), z }; S.hitLocal = l; return s; }
    }
  }
  return null;
}
export function stepShells(S, dt) {
  const w = S.world, p = w.player, list = w.shells;
  for (let i = 0; i < list.length; i++) {
    const q = list[i]; if (!q.alive) continue; const ox = q.x, oy = q.y, oz = q.z;
    q.vy -= G * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.t += dt;
    if (q.owner === 'player') {
      const s = q.y < 45 ? hitShip(S, q, ox, oy, oz) : null;
      if (s) {
        q.alive = false; w.stats.shellHits++; S.bus.emit('shellHit', { pos: S.hitPos, ship: s, kind: q.kind });
        if (isAfloat(s)) {
          const war = s.type === 'battleship' || s.type === 'carrier' ? 0.25 : s.escort ? 0.7 : 1, low = S.hitPos.y < s.freeboard ? 1.15 : 0.9;
          s.fire = clamp(s.fire + S.rng.range(0.02, 0.1) * (s.type === 'tanker' ? 2.2 : 1)); if (s.damage.length < 14) s.damage.push({ fwd: S.hitLocal.fwd, right: S.hitLocal.right, size: 0.18 });
          damageShip(S, s, S.rng.range(8.5, 13) * war * low, S.hitPos, { side: Math.sign(S.hitLocal.right) || 1, rel: S.hitLocal.fwd / (s.length / 2) });
          S.gunHit(s);
        }
        continue;
      }
    } else if (q.y < 4 && !p.destroyed && p.depth < 3.2) {
      // enemy shell against the boat: a few samples along the last step
      let hit = false; const n = 4;
      for (let j = 1; j <= n && !hit; j++) { const f = j / n, y = oy + (q.y - oy) * f; if (y > 4.8 - p.depth || y < -1.5) continue; const l = worldToLocal(p, ox + (q.x - ox) * f, oz + (q.z - oz) * f); hit = y < 1.8 - p.depth ? inHull(l.right, l.fwd, SUB.length, SUB.beam, 0.6) : Math.abs(l.fwd) < 6 && Math.abs(l.right) < 2.4; }
      if (hit) {
        q.alive = false; const pos = { x: q.x, y: 1, z: q.z }; S.bus.emit('shellHit', { pos, ship: null, kind: q.kind });
        if (q.kind === 'main') damagePlayer(S, S.rng.range(0.05, 0.11) * (q.small ? 0.4 : 1), 'gunfire', S.rng.range(0.0008, 0.003)); else damagePlayer(S, q.hurt ?? 0.0012, 'gunfire', 0); // aircraft cannon carry their own value
        continue;
      }
    }
    if (q.y <= 0 || (!S.landless && q.y < 90 && q.y < S.terrain.heightAt(q.x, q.z))) {
      q.alive = false; const f = oy > 0 && q.y <= 0 ? oy / (oy - q.y) : 1; S.bus.emit('shellSplash', { pos: { x: ox + (q.x - ox) * f, y: Math.max(0, q.y), z: oz + (q.z - oz) * f }, kind: q.kind });
    } else if (q.t > 25 || (q.kind === 'mg' && q.t > 2.2)) q.alive = false;
  }
}

// ---------------------------------------------------------------- depth charges
/** kind 0 = rolled off the stern, -1 / 1 = thrown to port / starboard */
export function dropCharge(S, s, kind, setDepth) {
  const o = localToWorld(s, kind * s.beam * 0.5, kind ? -s.length * 0.25 : -s.length * 0.5), hv = headingVec(s.heading), th = kind ? 24 : 0, side = headingVec(s.heading + kind * Math.PI / 2);
  S.world.depthCharges.push({ id: S.nextId++, x: o.x, y: s.freeboard, z: o.z, vx: hv.x * s.speed * 0.6 + side.x * th, vz: hv.z * s.speed * 0.6 + side.z * th, vy: kind ? 8.5 : 1, state: 'air', set: Math.max(8, setDepth), sink: S.rng.range(3.9, 4.6), alive: true });
  if (kind) S.bus.emit('depthChargeThrown', { pos: { x: o.x, y: s.freeboard, z: o.z }, ship: s });
}
export function stepCharges(S, dt) {
  const w = S.world, p = w.player, list = w.depthCharges;
  for (let i = 0; i < list.length; i++) {
    const c = list[i]; if (!c.alive) continue;
    if (c.state === 'air') {
      c.vy -= G * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
      if (c.y <= 0) { c.y = 0; c.state = 'sinking'; S.bus.emit('depthChargeSplash', { pos: { x: c.x, y: 0, z: c.z } }); if (dist2d(c, p) < 1200 && p.depth > 5) S.say('dc', 'Depth charges in the water!', 'bad', 'Sonar', 14); }
      continue;
    }
    c.vx *= Math.exp(-dt * 1.5); c.vz *= Math.exp(-dt * 1.5); c.x += c.vx * dt; c.z += c.vz * dt; c.y -= c.sink * dt;
    if (-c.y >= c.set || -c.y >= (c.floor ??= waterDepth(S, c.x, c.z)) - 0.5) {
      c.alive = false; explodeCharge(S, c);
    }
  }
}
function explodeCharge(S, c) {
  const p = S.world.player, l = worldToLocal(p, c.x, c.z), half = SUB.length * 0.42, f = l.fwd - clamp(l.fwd, -half, half);
  const distance = Math.max(0, Math.hypot(l.right, f, -c.y - (p.depth + 1)) - 2.5);
  S.bus.emit('depthChargeExplode', { pos: { x: c.x, y: c.y, z: c.z }, distance }); S.dcBoom = S.world.t; blastHull(S, distance);
  if (p.destroyed) return;
  let d = 0, leak = 0;
  if (distance < 4.5) { d = S.rng.range(0.5, 0.95); leak = 0.012; }
  else if (distance < 15) { const k = 1 - (distance - 4.5) / 10.5; d = 0.05 + 0.32 * k * k; leak = 0.002 + 0.007 * k; }
  else if (distance < 36) { const k = 1 - (distance - 15) / 21; d = 0.008 + 0.042 * k; leak = 0.0025 * k; }
  else if (distance < 60) d = 0.002 + 0.005 * (60 - distance) / 24;
  if (d > 0) damagePlayer(S, d, 'depth charges', leak);
}
export function cullWeapons(S) {
  const w = S.world, live = (o) => o.alive; cull(w.torpedoes, live); cull(w.shells, live); cull(w.depthCharges, live);
}
