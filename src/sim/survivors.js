// People who leave a sinking ship: lifeboats, rafts and small groups in the water. They row clear, drift with the wind, pick up swimmers and keep away from
// burning oil. A surfaced boat that stops near them gives water, food and a course, or takes them aboard. It never touches an objective.
// The idea is from the owner's other game, https://github.com/0xCardiE/submarine (rescue.ts, drift.ts).
import { clamp, dist2d, headingVec, localToWorld, wrap2pi, wrapPi, bearingTo, approachAngle, KN } from '../core/math.js';
import { ENV_PRESETS } from '../core/envpresets.js';
import { waterDepth } from './util.js';
import { lossRng, lossId, stepSlicks } from './structure.js';

// boats, people in a boat, rafts, groups in the water
const CREW = { liner: [6, 38, 3, 2], cargo: [2, 18, 1, 1], cargo_large: [2, 24, 1, 1], tanker: [2, 20, 1, 1], carrier: [3, 30, 4, 3], battleship: [3, 32, 4, 2], destroyer: [1, 16, 3, 1], corvette: [1, 14, 1, 1], patrol: [0, 0, 1, 1] };
export const RESCUE = { range: 60, speed: 3 * KN, hold: 4 }, MAX_SURVIVORS = 40;

export function initSurvivors(S) {
  const w = S.world; w.survivors = []; w.slicks = []; w.stats.rescued = 0; S.sv = { left: new Set(), plans: [], hold: 0, seen: new Set() };
  const wf = (S.waves?.windDir ?? (ENV_PRESETS[S.scenario.env]?.sea?.windFrom ?? 0.8) + Math.PI), h = headingVec(wf); S.drift = { x: h.x * 0.14, z: h.z * 0.14 };
}
function abandon(S, s) { // plan the launches over the time that the ship has left
  const r = lossRng(S), c = CREW[s.type] || CREW.cargo, T = s.sink.duration, few = s.sink.mode === 'plunge' || T < 45 ? 0.5 : 1, t = S.world.t;
  const add = (kind, k, n, t0) => { const side = k % 2 ? 1 : -1; S.sv.plans.push({ kind, ship: s, t: t + t0, side, fwd: clamp((k - (n - 1) / 2) / Math.max(1, n) * 0.6 + r.range(-0.06, 0.06), -0.42, 0.42) * s.length, people: kind === 'lifeboat' ? Math.round(c[1] * r.range(0.6, 1)) : kind === 'raft' ? 4 + Math.floor(r() * 5) : 3 + Math.floor(r() * 4), turn: r.range(-0.5, 0.5) }); };
  const nb = Math.ceil(c[0] * few); for (let k = 0; k < nb; k++) add('lifeboat', k, nb, 5 + (T * 0.55) * (k + r()) / Math.max(1, nb));
  for (let k = 0; k < c[2]; k++) add('raft', k + 1, c[2], T * r.range(0.4, 0.9)); for (let k = 0; k < c[3]; k++) add('swimmers', k, c[3], T * r.range(0.45, 0.95));
}
function launch(S, p) {
  const s = p.ship, w = S.world, L = w.survivors, o = localToWorld(s, p.side * (s.beam * 0.5 + (p.kind === 'lifeboat' ? 6 : 10)), p.fwd); if (!S.landless && waterDepth(S, o.x, o.z) < 1) return;
  if (L.length >= MAX_SURVIVORS) { let k = 0; for (let i = 1; i < L.length; i++) if (L[i].t0 < L[k].t0) k = i; L.splice(k, 1); }
  const away = wrap2pi(s.heading + p.side * Math.PI / 2 + p.turn);
  L.push({ id: lossId(S), x: o.x, z: o.z, kind: p.kind, people: p.people, heading: p.kind === 'lifeboat' ? away : wrap2pi(away + p.turn * 3), shipName: s.name, t0: w.t, rescued: false, away, v: 0, shipId: s.id });
}
const SPEED = { lifeboat: 1.0, raft: 0.12, swimmers: 0.18 };
function move(S, q, dt) {
  const w = S.world, age = w.t - q.t0; let want = q.away, v = SPEED[q.kind] * (age < 150 || q.rescued ? 1 : 0.45);
  for (const o of w.slicks) { const d = Math.hypot(q.x - o.x, q.z - o.z); if (d < o.r + 18 && (o.litT >= 0 || q.kind === 'lifeboat')) { want = bearingTo(o, q); v *= o.litT >= 0 ? 1.5 : 1; } }
  if (q.kind === 'lifeboat' && age > 45 && !q.rescued) { // fetch people out of the water
    let b = null, bd = 110; for (const o of w.survivors) if (o.kind === 'swimmers' && !o.gone && !o.rescued) { if (o.by !== undefined && o.by !== q.id) continue; const d = dist2d(o, q); if (d < bd) { bd = d; b = o; } }
    if (b) { b.by = q.id; want = bearingTo(q, b); if (bd < 5) { q.people += b.people; b.gone = true; } }
  }
  if (q.kind === 'lifeboat') for (const o of w.survivors) if (o !== q && o.kind === 'lifeboat') { const dx = q.x - o.x, dz = q.z - o.z, d = Math.hypot(dx, dz); if (d < 16) { const k = (16 - d) * 0.05 * dt / (d || 1); q.x += (dx || 0.1) * k; q.z += dz * k; } } // boats keep oar room
  if (q.kind === 'lifeboat') { q.heading = approachAngle(q.heading, want, 0.12 * dt); v *= Math.max(0.15, Math.cos(wrapPi(want - q.heading))); } else { q.heading = wrap2pi(q.heading + Math.sin(w.t * 0.05 + q.id) * 0.03 * dt); }
  q.v += (v - q.v) * Math.min(1, dt * 0.4); const h = headingVec(q.kind === 'lifeboat' ? q.heading : want), k = q.kind === 'lifeboat' ? 0.7 : 1.2, x = q.x + (h.x * q.v + S.drift.x * k) * dt, z = q.z + (h.z * q.v + S.drift.z * k) * dt;
  if (S.landless || waterDepth(S, x, z) > 0.6) { q.x = x; q.z = z; }
}
export function stepSurvivors(S, dt) {
  const w = S.world, V = S.sv, p = w.player; if (!V || S.scenario.lossDetail === false) return; stepSlicks(S, dt);
  for (const s of w.ships) if (s.sink && s.state === 'sinking' && !V.left.has(s.id)) { V.left.add(s.id); abandon(S, s); }
  if (V.plans.length) { let n = 0; for (const q of V.plans) if (w.t >= q.t) launch(S, q); else V.plans[n++] = q; V.plans.length = n; }
  const L = w.survivors; if (!L.length) { V.hold = 0; return; }
  let near = false; const calm = !p.destroyed && p.surfaced && Math.abs(p.speed) < RESCUE.speed;
  for (const q of L) {
    move(S, q, dt); const d = dist2d(q, p); if (q.rescued) continue; if (d < RESCUE.range) { near = true; if (calm && q.kind !== 'lifeboat' && d > 9) { const b = bearingTo(q, p); q.x += Math.sin(b) * 0.8 * dt; q.z -= Math.cos(b) * 0.8 * dt; } }
    if (d < 900 && (p.surfaced || p.scope > 0.8) && !p.destroyed && !V.seen.has(q.shipId)) { V.seen.add(q.shipId); let n = 0; for (const o of L) if (o.shipId === q.shipId) n += o.people; S.bus.emit('survivorsSeen', { pos: { x: q.x, y: 0, z: q.z }, people: n }); S.say('boats', `Lifeboats in the water, from ${q.shipName}`, 'info', 'Watch officer', 60); }
  }
  V.hold = near && calm ? V.hold + dt : 0;
  if (near && !calm && p.surfaced && !p.destroyed && w.alert < 3) S.say('svslow', 'People in the water. Stop engines and we can help them', 'info', 'Watch officer', 240);
  if (V.hold >= RESCUE.hold) {
    let boats = 0, aboard = 0; V.hold = 0;
    for (const q of L) { if (q.rescued || q.gone || dist2d(q, p) >= RESCUE.range) continue; q.rescued = true; if (q.kind === 'lifeboat') { boats += q.people; q.away = wrap2pi(bearingTo(p, q)); } else { aboard += q.people; q.gone = true; } }
    const n = boats + aboard; if (n) { w.stats.rescued += n; S.bus.emit('survivorsRescued', { people: n });
      if (boats) S.say('svboat', 'We pass down water, bread and blankets, and a course for land', 'good', 'Watch officer', 3); if (aboard) S.say('svaboard', `${aboard} ${aboard === 1 ? 'survivor' : 'survivors'} taken aboard. Dry clothes and hot soup for them`, 'good', 'Watch officer', 3); }
  }
  let n = 0; for (const q of L) if (!q.gone && !(w.t - q.t0 > 900 && dist2d(q, p) > 5000)) L[n++] = q; L.length = n;
}

