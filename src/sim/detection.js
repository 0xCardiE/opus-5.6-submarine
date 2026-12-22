// Enemy sensors: lookouts, searchlights, radar, hydrophones, ASDIC, torpedo wakes. One shared "hunt" picture for all escorts (radio).
import { clamp, damp, wrapPi, wrap2pi, KN, DEG, bearingTo, dist2d, smoothstep } from '../core/math.js';
import { gauss, lineOfSight, cull } from './util.js';
import { isAfloat } from './damage.js';

const STEP = 0.4;
export function initDetection(S) {
  S.hunt = { level: 0, x: 0, z: 0, vx: 0, vz: 0, err: 999, t: -999, by: null, depth: 60, depthErr: 40, track: 0, since: -999, sonarT: -999, seenT: -999, lost: true, decoyT: 0 };
  S.sig = { hullR: 0, scopeR: 0, light: S.light, wake: 0 };
  S.delayed = [];   // reactions that come later {t, fn}
}

/** Player signature, once per step. */
export function updateSignature(S, dt) {
  const w = S.world, p = w.player, g = S.sig, d = p.depth; let L = S.light;
  for (const f of w.flares) { const r = Math.hypot(f.x - p.x, f.z - p.z); if (r < 1200) L = Math.max(L, 0.36 * (1 - r / 2200)); }
  for (const s of w.ships) if (s.fire > 0.45) { const r = Math.hypot(s.x - p.x, s.z - p.z); if (r < 1100) L = Math.max(L, S.light + 0.12 * s.fire * (1 - r / 1100)); }
  g.light = L;
  const hull = d < 1.2 ? 1 : d < 3.5 ? 1 - 0.4 * (d - 1.2) / 2.3 : d < 7.5 ? 0.6 * (1 - (d - 3.5) / 4) : 0, v = Math.abs(p.speed);
  g.hull = hull; g.hullR = (450 + 8500 * Math.pow(L, 1.6)) * hull * (0.78 + 0.3 * Math.min(1, v / 8)) * (w.t - (S.gunFlash ?? -99) < 4 ? 1.8 : 1);
  const out = clamp((15.2 - d) / 1.2) * p.scope * (d > 5 ? 1 : 0);
  g.scope = out; g.scopeR = (120 + 640 * L) * out * (0.72 + 0.9 * Math.min(1, v / 3.6)) * clamp(1.3 - 0.28 * S.hs, 0.6, 1.25);
  p.visibility = damp(p.visibility, clamp(hull > 0 ? hull * (0.35 + 0.65 * L) * (0.8 + 0.2 * Math.min(1, v / 8)) : out * (0.08 + 0.22 * Math.min(1, v / 3.6)) * (0.4 + 0.6 * L)), 2, dt);
}
const aspect = (S, s) => 0.78 + 0.34 * Math.abs(Math.sin(bearingTo(s, S.world.player) - S.world.player.heading));

export function raiseAlert(S, level, reason, ship) {
  const h = S.hunt; if (level > h.level) { if (h.level < 2 && level >= 2 && S.world.t - (h.startT ?? -999) > 900) h.startT = S.world.t; h.level = level; h.levelT = S.world.t; h.reason = reason; h.ship = ship; }
}
/** The enemy has a position for the player. err = 1-sigma error (m). */
export function fix(S, ship, by, err, level) {
  const h = S.hunt, p = S.world.player, t = S.world.t, r = S.rng, fresh = t - h.t; if (p.destroyed) return;
  const sharp = by === 'sonar' || by === 'lookout' || by === 'searchlight' || by === 'radar';
  if (sharp) { h.track = fresh < 12 ? h.track + Math.min(fresh, 6) : h.track * 0.4; if (by === 'sonar') h.sonarT = t; else h.seenT = t; }
  if (by === 'hydrophone' && fresh < 25 && h.err < err * 0.75) { h.x += h.vx * fresh; h.z += h.vz * fresh; h.err += fresh * 1.2; h.t = t; raiseAlert(S, level, by, ship); return; } // a bearing only keeps the better plot alive
  const q = clamp(h.track / 40), ve = 1.6 * (1 - q) + 0.25;
  h.x = p.x + gauss(r) * err; h.z = p.z + gauss(r) * err; h.vx = Math.sin(p.heading) * p.speed + gauss(r) * ve; h.vz = -Math.cos(p.heading) * p.speed + gauss(r) * ve;
  h.err = err; h.t = t; h.by = by;
  h.depthErr = clamp(34 * Math.exp(-h.track / 75), 9, 34); if (p.depth < 14 && sharp && by !== 'sonar') h.depthErr = 9;
  h.depth = clamp(p.depth + gauss(r) * h.depthErr * 0.7, 6, 220);
  raiseAlert(S, level, by, ship);
  if (sharp || by === 'hydrophone') {
    S.world.detectedBy = by;
    if (h.lost) { h.lost = false; h.since = t; S.world.stats.timesDetected++; S.bus.emit('detected', { by, ship });
      S.say('det', { lookout: 'They have seen us!', searchlight: 'Searchlight on us!', radar: 'Enemy radar has us', hydrophone: 'They hear us. Go quiet!', sonar: 'Sonar contact on the hull. They have us!' }[by], 'bad', by === 'sonar' || by === 'hydrophone' ? 'Sonar' : 'Watch officer', 12); }
  }
}
/** Position guess that is not on the player (torpedo tracks and explosions). */
export function datum(S, x, z, err, by, ship, level = 2) {
  const h = S.hunt, t = S.world.t; if (t - h.t < 25 && h.err < err) { raiseAlert(S, level, by, ship); return; }
  h.x = x + gauss(S.rng) * err; h.z = z + gauss(S.rng) * err; h.vx = h.vz = 0; h.err = err; h.t = t - 18; h.by = by; h.depth = S.rng.range(25, 70); h.depthErr = 30; h.newDatum = true; h.hold = 200;
  raiseAlert(S, level, by, ship);
}

export function torpedoWakeSeen(S, t, s, sure = false) {
  if (!isAfloat(s) || s.anchored && S.light < 0.5 || (!sure && S.world.t - (s.ai.wakeT ?? -99) < 25)) return;
  s.ai.wakeT = S.world.t; // one roll for each ship and salvo
  const day = smoothstep(0.15, 0.7, S.light), chance = sure ? 1 : (0.03 + 0.25 * day) * (s.escort ? 1.3 : 1) * (t.speed > 21.5 ? 0.85 : 1);
  if (S.rng() > chance) return;
  s.ai.comb = { until: S.world.t + 70, heading: Math.abs(wrapPi(t.course - s.heading)) < Math.PI / 2 ? t.course : wrap2pi(t.course + Math.PI), delay: S.world.t + S.rng.range(2, 7) };
  if (S.hunt.level < 2) S.say('comb', 'Target is turning away! They have seen the wake', 'warn', 'Watch officer', 25);
  datum(S, t.x0, t.z0, 230, 'torpedo wake', s, 2);
  if (S.world.detectedBy === null) S.world.detectedBy = 'torpedo wake';
}
export function onExplosion(S, t, s) {
  const now = S.world.t, port = (s && s.anchored) || !S.landless, delay = port ? S.rng.range(25, 50) : S.rng.range(4, 10), first = S.hunt.level === 0 || (port && !S.portWoke && S.hunt.level < 2);
  // guess: back along the torpedo course
  const back = Math.min(t.run, 4000) * S.rng.range(0.55, 1.1), h = t.course + Math.PI, err = port ? (first ? 850 : 450) : 260;
  let x = t.x + Math.sin(h) * back, z = t.z - Math.cos(h) * back;
  const go = () => { datum(S, x, z, err, 'explosion', s, 2); if (S.light < 0.5) S.wantFlares = Math.min(4, (S.wantFlares || 0) + 2); };
  if (port && S.portWoke && now < S.portWoke) return; // still confused
  if (!(port && first)) { S.delayed.push({ t: now + delay, fn: go }); return; }
  x += (t.x - x) * 0.55; z += (t.z - z) * 0.55;
  const awake = now + delay + S.rng.range(70, 120); S.portWoke = awake; // the first explosion in a harbour confuses everybody: an accident? a mine? an air raid?
  S.delayed.push({ t: now + delay, fn: () => { if (S.hunt.level === 0) { S.hunt.t = S.world.t - 60; raiseAlert(S, 1, 'explosion', s); } } });
  S.delayed.push({ t: awake, fn: () => { go(); S.say('port', 'The harbour is awake. Searchlights!', 'warn', 'Watch officer', 60); } });
}

// ------------------------------------------------------------------
export function updateDetection(S, dt) {
  const w = S.world, p = w.player, h = S.hunt, t = w.t; updateSignature(S, dt);
  for (let i = 0; i < S.delayed.length; i++) if (S.delayed[i].t <= t) { S.delayed[i].fn(); S.delayed.splice(i--, 1); }
  let worst = 0, by = null;
  for (let i = 0; i < w.ships.length; i++) {
    const s = w.ships[i], a = s.ai; if (!isAfloat(s)) continue;
    if (!p.destroyed) { if ((a.senseT -= dt) <= 0) { a.senseT += STEP; sense(S, s, a); } if (s.escort || s.sonarFitted) sonar(S, s, a, dt); }
    const m = Math.max(a.sus, a.hyd, a.echo * 0.9); if (m > worst) { worst = m; by = a.hyd > a.sus && a.hyd > a.echo ? 'hydrophone' : a.echo > a.sus ? 'sonar' : a.susBy; }
  }
  if (h.level === 2 && h.hold > 0 && !p.destroyed) { h.hold -= dt; if (S.huntFar) h.t = Math.max(h.t, t - 60); } // the search time starts when the first escort is there
  const age = t - h.t, held = !h.lost && age < 25;
  w.detection = damp(w.detection, held ? 1 : clamp(worst), 3, dt);
  if (!held) w.detectedBy = worst > 0.15 ? by : h.level >= 2 && h.by === 'torpedo wake' ? 'torpedo wake' : null;
  // ---- alert decays
  if (!h.lost && age > 50) {
    h.lost = true; h.track *= 0.3; S.bus.emit('contactLost', {}); if (!p.destroyed) S.say('lost', 'They have lost us. Stay quiet', 'good', 'Sonar', 30); if (h.level === 3) { h.level = 2; h.levelT = t; }
  }
  if (h.level === 3 && age > 50) { h.level = 2; h.levelT = t; } else if (h.level === 2 && age > (t - h.startT > (S.landless ? 540 : 330) ? 130 : 260)) { h.level = 1; h.levelT = t; } else if (h.level === 1 && age > (t - h.startT > (S.landless ? 540 : 330) ? 240 : 400)) { h.level = 0; h.levelT = t; }
  const L = p.destroyed ? Math.min(h.level, 1) : h.level;
  if (L !== w.alert) {
    const from = w.alert; w.alert = L; S.bus.emit('alertChanged', { from, to: L, ship: h.ship || null, reason: h.reason || 'contact lost' });
    if (L > from && L === 1) S.say('al1', 'They suspect something', 'warn', 'Watch officer', 40);
    if (L < from && L === 0) S.say('al0', 'The enemy has given up the search', 'good', 'Watch officer', 40);
  }
  for (const s of w.ships) s.alert = isAfloat(s) ? (s.escort ? L : Math.min(L, 2)) : 0;
  for (const q of w.pings) q.age = t - q.t; if (w.pings.length > 24 || (w.pings.length && t - w.pings[0].t > 12)) cull(w.pings, (q) => t - q.t < 12);
}

function sense(S, s, a) {
  const p = S.world.player, g = S.sig, h = S.hunt, d = dist2d(s, p), t = S.world.t, esc = s.escort;
  // ---- eyes
  let R = Math.max(g.hullR * aspect(S, s), g.scopeR), k = g.hull > 0.05 ? 0.24 : 0.065, by = 'lookout';
  const crew = (S.landless ? 1 : 0.85) * (esc ? 1 + 0.08 * h.level : s.anchored ? 0.45 : 0.7); R *= crew;
  if (s.light && s.light.on && g.hull + g.scope > 0.05) {
    const off = Math.abs(wrapPi(bearingTo(s, p) - s.light.yaw)), reach = g.hull > 0.05 ? 1500 * (0.5 + 0.5 * g.hull) : 400;
    if (off < 3.2 * DEG && d < reach) { R = Math.max(R, reach * 1.1); k = 0.5; by = 'searchlight'; }
  }
  if (S.scenario.radar && esc && p.depth < 3 && d < 1200) { const rr = 1200 * (p.depth < 1.2 ? 1 : 0.55); if (d < rr && rr > R) { R = rr; k = 0.06; by = 'radar'; } }
  let see = R > 0 && d < R * (a.sus >= 1 ? 1.15 : 1);
  if (see && !S.landless) see = lineOfSight(S, s.x, s.z, p.x, p.z, by === 'radar' ? 14 : 9);
  if (see) {
    const x = d / R; a.sus = Math.min(1.05, a.sus + STEP * k * (1.05 - x * x) * (1 + 0.35 * h.level) * (esc ? 1 : 0.6)); a.susBy = by;
    if (a.sus > 0.5 && a.sus < 1 && h.level === 0) raiseAlert(S, 1, by, s), h.t = Math.max(h.t, t - 150);
    if (a.sus >= 1) fix(S, s, by, 12 + d * (g.hull > 0.05 ? 0.012 : 0.04), 3);
  } else a.sus = Math.max(0, Math.min(a.sus, 1) - STEP * 0.07);
  // ---- hydrophones (passive)
  if (esc) {
    const own = clamp((15 * KN - s.speed) / (8 * KN)), rel = Math.abs(wrapPi(bearingTo(s, p) - s.heading)), baffle = rel > 145 * DEG ? 0.2 : 1;
    const layer = p.depth > 90 ? 0.4 : 1, bottom = p.onBottom && Math.abs(p.speed) < 0.4 ? 0.35 : 1, boom = t - (S.dcBoom ?? -99) < 9 ? 0.15 : 1;
    const Rh = (p.surfaced ? 0.4 : 1) * 3300 * Math.pow(p.noise, 0.85) * own * baffle * layer * boom * bottom * a.skill * (S.landless ? 1 : 0.6) * (s.type === 'patrol' ? 0.55 : 1); a.hearR = Rh;
    if (d < Rh) {
      a.hyd = Math.min(1.05, a.hyd + STEP * 0.075 * (1.1 - d / Rh) * (1 + 0.4 * h.level));
      if (a.hyd > 0.6 && h.level === 0) raiseAlert(S, 1, 'hydrophone', s), h.t = Math.max(h.t, t - 150);
      if (a.hyd >= 1 && (a.hydT = (a.hydT || 0) - STEP) <= 0) { a.hydT = 3; if (t - h.t > 3 || h.err > 90) fix(S, s, 'hydrophone', 45 + d * 0.11, d < 700 ? 3 : 2); }
    } else a.hyd = Math.max(0, Math.min(a.hyd, 1) - STEP * 0.05);
  }
}

function sonar(S, s, a, dt) {
  const h = S.hunt, w = S.world, p = w.player; if (s.type === 'patrol' && h.level < 2) return;
  if (!(s.nation === 'uk' || h.level >= 1) || s.speed > 18.5 * KN || a.phase === 'drop') return;
  if ((a.pingT -= dt) > 0) return;
  const d = dist2d(s, p), brg = bearingTo(s, p), rel = Math.abs(wrapPi(brg - s.heading)), t = w.t, attack = h.level === 3 && t - h.t < 15;
  a.pingT = attack ? (d < 450 ? 1.1 : d < 900 ? 1.9 : 2.6) : h.level === 2 ? 3.6 : 6;
  const R = 1250 * a.skill * (p.depth > 90 ? 0.72 : 1) * (S.landless ? 1 : 0.62);
  let hit = false;
  if (d > 150 && d < R && rel < 82 * DEG && p.depth > 0.8 && d > p.depth * 1.1) {
    const asp = 0.62 + 0.38 * Math.abs(Math.sin(brg - p.heading)), layer = p.depth > 90 ? 0.42 : p.depth < 8 ? 0.6 : 1, quench = t - (S.dcBoom ?? -99) < 14 ? 0.3 : 1;
    const bottom = p.onBottom && Math.abs(p.speed) < 0.4 ? 0.35 : 1, own = clamp(1.25 - s.speed / (20 * KN), 0.3, 1), sweep = attack ? 1 : h.level === 2 ? 0.7 : 0.34;
    hit = S.rng() < clamp(1.2 - d / R) * asp * layer * quench * bottom * own * sweep * (S.landless ? 1 : 0.75); // echoes from the bottom in shallow water
  }
  if (hit) { a.echo = Math.min(1, a.echo + 0.4); if (a.echo >= 0.99 || (h.level === 3 && !h.lost)) fix(S, s, 'sonar', 9 + d * 0.035, 3); else if (h.level === 0 && a.echo > 0.7) raiseAlert(S, 1, 'sonar', s), h.t = Math.max(h.t, t - 150); }
  else a.echo = Math.max(0, a.echo - 0.16);
  if (d < 4200 && p.depth > 0.8) {
    const b = wrap2pi(brg + Math.PI); w.pings.push({ bearing: b, range: d, t, age: 0, hit }); S.bus.emit('ping', { ship: s, bearing: b, range: d, hit });
    if (d < 1600) S.say('ping', hit ? 'Asdic pings are on the hull' : 'Asdic pings, they are searching', hit ? 'bad' : 'warn', 'Sonar', 110);
  }
}
