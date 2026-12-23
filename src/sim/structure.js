// What breaks, burns and leaks on a damaged ship: masts, funnels and bridges that come down, seats of fire in ship coordinates, oil on the water.
// Ideas and part of the rules from the owner's other game, https://github.com/0xCardiE/submarine (breakage.ts, damage.ts, spill.ts, drift.ts).
// It uses its own random stream and never changes hit points, sinking or the shared S.rng, so a mission runs the same with or without it.
import { clamp, worldToLocal, localToWorld, smoothstep, makeRng } from '../core/math.js';

const P = (key, f, y0, y1, o) => ({ key, f, y0, y1, w: 0, x: 0, tough: 1, on: null, ...o });
/** parts that can come down. f = metres forward of amidships, y0..y1 = foot and top above the waterline, w = half length, on = the part that carries it */
export const SHIP_PARTS = {
  cargo: [P('mast', 30, 4.5, 25), P('mast2', -30.5, 4.3, 25), P('bridge', 9.8, 9, 17, { w: 4, tough: 1.5 }), P('funnel', -3.2, 9, 19, { w: 1.5 })],
  cargo_large: [P('mast', 40.5, 6.2, 24), P('mast2', 27.8, 5.6, 25), P('mast3', -30.5, 5.3, 25), P('bridge', 5.5, 9, 18, { w: 5, tough: 1.6 }), P('funnel', -0.9, 10, 18.6, { w: 2 })],
  tanker: [P('mast', 38, 3.8, 23), P('mast2', -13, 3.2, 21), P('bridge', 18.5, 8.2, 16, { w: 4, tough: 1.5 }), P('funnel', -52.5, 9, 17, { w: 2 })],
  liner: [P('mast', 58, 9.8, 41), P('mast2', -55, 9, 38), P('bridge', 32, 17, 23, { w: 7, tough: 2 }), P('funnel', 15, 19, 32, { w: 3 }), P('funnel2', -12, 19, 32, { w: 3 })],
  carrier: [P('mast', 40, 20.6, 38, { x: 13, on: 'bridge' }), P('bridge', 45, 18, 26, { x: 13, w: 5, tough: 3 })],
  battleship: [P('mast', 23, 14, 42, { tough: 2.6, on: 'bridge' }), P('mast2', -19, 8, 40, { tough: 2 }), P('bridge', 26.5, 13, 22, { w: 5, tough: 3.6 }), P('funnel', 6.8, 12, 24, { w: 4, tough: 1.8 })],
  destroyer: [P('mast', 14, 5.5, 23), P('mast2', -28, 5.4, 15), P('bridge', 22.5, 8, 14, { w: 4, tough: 1.3 }), P('funnel', 8, 4.6, 13, { w: 2 }), P('funnel2', -4, 4.6, 12.6, { w: 2 })],
  corvette: [P('mast', 11, 5, 20), P('mast2', -9, 5, 12), P('bridge', 9.5, 7.6, 12, { w: 3, tough: 1.2 }), P('funnel', -1.3, 4.8, 12, { w: 1.4 })],
  patrol: [P('mast', -0.4, 3.3, 9.5), P('mast2', 5.8, 1.5, 9), P('bridge', 2.4, 3.4, 5.6, { w: 1.5 }), P('funnel', -2.8, 2.8, 6.4)],
};
SHIP_PARTS['destroyer:jp'] = [P('mast', 13.2, 5.4, 22.4), P('mast2', -29.8, 5.4, 15.8), P('bridge', 23, 8, 14.5, { w: 4, tough: 1.3 }), P('funnel', 7.2, 4.6, 12.8, { w: 2.4 }), P('funnel2', -9.5, 4.6, 12, { w: 2 })];
SHIP_PARTS['destroyer:it'] = [P('mast', 6.2, 3, 22.4), P('bridge', 23, 8, 14.5, { w: 4, tough: 1.3 }), P('funnel', 12.4, 5.4, 14.6, { w: 3 })];
SHIP_PARTS['corvette:jp'] = [P('mast', 5.4, 2.6, 19), P('bridge', 10.4, 7, 12, { w: 3, tough: 1.2 }), P('funnel', -1.4, 4.6, 10.2, { w: 1.5 })];
export const partsOf = (s) => SHIP_PARTS[s.type + ':' + s.nation] || SHIP_PARTS[s.type] || [];
export const MAX_SITES = 5, MAX_SLICKS = 12;

const OIL = { tanker: 92, carrier: 64, battleship: 50, liner: 40, cargo_large: 34, cargo: 30, destroyer: 24, corvette: 16, patrol: 9 }; // greatest radius of the slick (m)
const hash = (t) => { let h = 2166136261; for (const c of String(t)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
/** the random stream of everything in this file and in survivors.js */
export const lossRng = (S) => S.lossRng || (S.lossRng = makeRng(hash(S.scenario?.id) ^ 0x5eaf10a7));
export const lossId = (S) => (S.lossId = (S.lossId || 0) + 1);
const off = (S) => S.scenario?.lossDetail === false; // for tests that compare the two

function collapse(S, s, p, side) {
  s.parts[p.key] = 0; (s.falls || (s.falls = {}))[p.key] = { side: side || 1, t: S.world.t };
  const o = localToWorld(s, p.x, p.f); S.bus.emit('shipCollapse', { ship: s, pos: { x: o.x, y: Math.max(0.5, p.y0 + (s.sink?.y || 0)), z: o.z }, part: p.key });
  for (const q of partsOf(s)) if (q.on === p.key && s.parts[q.key] > 0) collapse(S, s, q, side);
}
function hurt(S, s, p, amount, side) {
  const h = s.parts[p.key]; if (!(h > 0) || amount <= 0) return; const n = h - amount / p.tough;
  if (n <= 0.02) collapse(S, s, p, side); else s.parts[p.key] = n;
}
const whole = (s) => { if (!s.parts) { s.parts = {}; for (const p of partsOf(s)) s.parts[p.key] = 1; } };

/** a seat of fire; close ones join */
export function addFire(S, s, fwd, right, up) {
  const L = s.fires || (s.fires = []), near = Math.max(7, s.length * 0.07); for (const f of L) if (Math.abs(f.fwd - fwd) < near) return f; if (L.length >= MAX_SITES) return null;
  const f = { fwd: clamp(fwd, -s.length * 0.43, s.length * 0.43), right: clamp(right, -s.beam * 0.3, s.beam * 0.3), up: Math.max(s.freeboard + 0.4, Math.min(up, s.freeboard + 6)), t0: S.world.t }; L.push(f); return f;
}
/** called by damageShip for each hit */
export function structuralHit(S, s, amount, pos, info = {}) {
  if (!pos || off(S)) return; const r = lossRng(S), l = worldToLocal(s, pos.x, pos.z), torp = !!info.torpedo, big = torp || amount > 40, reach = info.blow ? 36 : torp ? 15 : big ? 13 : 7, side = Math.sign(l.right) || info.side || 1;
  const e = s.damage[s.damage.length - 1]; if (e && e.up === undefined && Math.abs(e.fwd - l.fwd) < 1) e.up = torp ? -1.6 : pos.y;
  whole(s);
  for (const p of partsOf(s)) {
    const df = Math.max(0, Math.abs(l.fwd - p.f) - p.w), dy = big ? 0 : Math.max(0, p.y0 - pos.y, pos.y - p.y1), d = Math.hypot(df, dy * 0.7); if (d >= reach) continue;
    const k = 1 - d / reach; hurt(S, s, p, k * (info.blow ? r.range(0.9, 2.4) : torp ? r.range(0.55, 1.35) : big ? r.range(0.6, 1.4) : r.range(0.25, 0.75)), r() < 0.75 ? side : -side); // a shell shakes, a torpedo throws down
  }
  if (s.fire > 0.05) addFire(S, s, l.fwd, l.right, torp ? 0 : pos.y);
  if (torp || pos.y < 2) { if (s.type === 'tanker' || s.type === 'carrier' || (torp && r() < 0.35)) spillOil(S, s, l.fwd, l.right + side * 4, false); }
}
export function stepStructure(S, s, dt) {
  if (off(S) || s.state === 'sunk') return; const r = lossRng(S), k = s.sink;
  if (s.fire > 0.05) {
    if (!s.fires?.length) addFire(S, s, (s.ai?.rel || 0) * s.length * 0.5, 0, 0);
    if (s.fire > 0.5 && s.fires.length < 4 && r() < dt * 0.014) { const f = s.fires[Math.floor(r() * s.fires.length)]; addFire(S, s, f.fwd + r.sign() * r.range(0.08, 0.16) * s.length, r.range(-0.2, 0.2) * s.beam, 0); }
    if (s.fire > 0.35) { whole(s); for (const p of partsOf(s)) if (s.parts[p.key] > 0) for (const f of s.fires) if (Math.abs(f.fwd - p.f) < 6 + p.w) { hurt(S, s, p, dt * 0.0065 * s.fire, Math.sign(f.right) || 1); break; } } // heat takes the strength out of the steel
  }
  if (k && (Math.abs(k.list) > 0.7 || Math.abs(k.trim) > 0.5)) { whole(s); for (const p of partsOf(s)) if (s.parts[p.key] > 0 && r() < dt * (p.key.startsWith('bridge') ? 0.012 : 0.06)) collapse(S, s, p, Math.sign(k.list) || 1); } // stays part as she goes over
}

// ---------------------------------------------------------------- oil
export function spillOil(S, s, fwd, right, sinking) {
  const list = S.world.slicks; if (!list || off(S)) return null; const r = lossRng(S), always = s.type === 'tanker' || s.type === 'carrier' || s.type === 'battleship'; if (sinking && !always && r() > 0.45) return null;
  const o = localToWorld(s, right, sinking ? (s.ai?.rel || 0) * s.length * 0.3 : fwd), limit = OIL[s.type] || 30; let v = null;
  for (const q of list) if (Math.hypot(q.x - o.x, q.z - o.z) < Math.max(20, q.r * 0.8)) v = q;
  if (v) { v.limit = Math.min(limit * 1.25, v.limit + limit * 0.25); return v; } if (list.length >= MAX_SLICKS) return null;
  v = { id: lossId(S), x: o.x, z: o.z, r: 3, lit: 0, t0: S.world.t, limit: limit * r.range(0.85, 1.1) * (sinking ? 1 : 0.7), litT: -1, shipId: s.id }; list.push(v); return v;
}
function light(S, v) { if (v.litT >= 0) return; v.litT = S.world.t; S.bus.emit('slickLit', { pos: { x: v.x, y: 0, z: v.z } }); }
/** flames or an explosion at x,z reach the oil within `reach` metres */
export function igniteOil(S, x, z, reach, chance = 1) { const list = S.world.slicks; if (!list || !list.length) return; for (const v of list) if (Math.hypot(v.x - x, v.z - z) < v.r + reach && lossRng(S)() < chance) light(S, v); }
export const burnTime = (v) => 75 + v.limit * 1.35;
export function stepSlicks(S, dt) {
  const w = S.world, list = w.slicks; if (!list || !list.length) return; const r = lossRng(S), t = w.t, d = S.drift; let n = 0;
  for (let i = 0; i < list.length; i++) {
    const v = list[i], age = t - v.t0; v.x += d.x * dt; v.z += d.z * dt; let R = Math.min(v.limit, 3 + Math.sqrt(Math.max(0, age)) * v.limit * 0.105);
    if (v.litT >= 0) {
      const b = t - v.litT, T = burnTime(v); v.lit = smoothstep(0, 16, b) * (1 - smoothstep(T * 0.6, T, b)); R *= 1 - 0.55 * smoothstep(T * 0.45, T, b);
      for (const q of list) if (q.litT < 0 && Math.hypot(q.x - v.x, q.z - v.z) < Math.min(v.r, 4 + b * 1.8) + q.r * 0.7) light(S, q);
      if (b > T) continue;
    } else {
      if (age > 600) continue;
      if (age > 6) for (const s of w.ships) if (s.fire > 0.3 && s.state !== 'sunk' && r() < dt * (s.type === 'tanker' ? 0.1 : 0.03) && Math.abs(s.x - v.x) + Math.abs(s.z - v.z) < 400) { const l = worldToLocal(s, v.x, v.z), c = localToWorld(s, clamp(l.right, -s.beam / 2, s.beam / 2), clamp(l.fwd, -s.length * 0.4, s.length * 0.4)); if (Math.hypot(c.x - v.x, c.z - v.z) < v.r + 3) { light(S, v); break; } }
    }
    v.r = R; list[n++] = v;
  }
  list.length = n;
}
