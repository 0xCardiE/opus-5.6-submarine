// Storm weather: lightning (when, where, how strong) and rain squalls that drift with the wind. Pure JS, own random stream.
// Only missions whose weather preset has `lightning` get world.storm; for all others the functions below return neutral values.
//   world.storm = { flash 0..1 (light at the boat now), rain 0..1 (at the boat now), squalls: [{ id, x, z, r, k }] (k = strength 0..1) }
//   event `lightning` { bearing, dist, power 0..1, t, x, z, sheet (true = inside the clouds), strokes: [{ t, a }], seed }
import { clamp, damp, makeRng, smoothstep, bearingTo, dist2d, headingVec, TAU } from '../core/math.js';
import { brg3 } from './util.js';

const SQUALLS = 6, REACH = 6800, DRIFT = 10.5;   // number of squalls, how far out they live (m), their speed (m/s)
const SHOW = 0.5;                                // extra daylight that a full flash gives to all eyes (S.stormLight)
const GAP = [10, 28], CLOSE = 0.12;              // seconds between two flashes; part of them that strike close to the boat (1.1 to 2.6 km)
const hash = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

/** Light of one flash, u seconds after it began: quick strokes, each with a short bright part and a glow that dies away. */
export function strokeLight(strokes, u) {
  let v = 0; for (let i = 0; i < strokes.length; i++) { const q = u - strokes[i].t; if (q <= 0) continue; v = Math.max(v, strokes[i].a * (q < 0.03 ? q / 0.03 : 0.72 * Math.exp(-(q - 0.03) / 0.075) + 0.28 * Math.exp(-(q - 0.03) / 0.3))); } return v;
}
/** 2 to 4 strokes, never more than three in one second (safe for people who react to flicker). */
function makeStrokes(r) {
  const s = [{ t: 0, a: r.range(0.75, 1) }, { t: r.range(0.09, 0.16), a: r.range(0.6, 1) }];
  if (r() < 0.7) s.push({ t: s[1].t + r.range(0.2, 0.45), a: r.range(0.45, 0.85) }); if (s.length === 3 && r() < 0.3) s.push({ t: r.range(1.04, 1.3), a: r.range(0.35, 0.6) }); return s;
}

export function initStorm(S, preset) {
  S.stormLight = 0; S.storm = null; if (!(preset.lightning > 0)) return;
  const r = makeRng((hash(S.scenario.id) ^ Math.imul(S.seed + 1, 0x9e3779b1)) >>> 0), p = S.world.player, dir = preset.sea.windFrom + Math.PI, v = headingVec(dir);
  const Q = S.storm = { r, base: preset.rain, v: { x: v.x * DRIFT, z: v.z * DRIFT }, dir, bolt: null, next: r.range(7, 12) / preset.lightning, rate: preset.lightning, known: new Set(), inside: false, cells: [], checkT: -1 };
  // storm cells: lightning comes from these places; the first one stands behind the convoy
  const g = S.world.ships.find((s) => s.isTarget) || S.world.ships[0], b = g ? bearingTo(p, g) : 0;
  for (let i = 0; i < 3; i++) { const a = i ? b + r.sign() * r.range(0.9, 2.6) : b + r.range(-0.25, 0.25), d = i ? r.range(4500, 11000) : dist2d(p, g || p) + 5200; Q.cells.push({ x: p.x + Math.sin(a) * d, z: p.z - Math.cos(a) * d }); }
  const w = S.world.storm = { flash: 0, rain: 0, squalls: [] };
  for (let i = 0; i < SQUALLS; i++) { const a = (i + r()) / SQUALLS * TAU, d = r.range(1500, REACH); w.squalls.push({ id: i, x: p.x + Math.sin(a) * d, z: p.z - Math.cos(a) * d, r: r.range(480, 900), k: 1, top: r.range(0.7, 1) }); }
  w.rain = rainAt(S, p.x, p.z); S.world.storm.wind = Q.v;
}

/** Rain 0..1 at a place. */
export function rainAt(S, x, z) {
  const w = S.world.storm; if (!w) return 0; let m = 0; for (const q of w.squalls) { const d = Math.hypot(x - q.x, z - q.z); if (d < q.r) m = Math.max(m, q.k * q.top * smoothstep(q.r, q.r * 0.45, d)); }
  return S.storm.base + (1 - S.storm.base) * m;
}
/** How much of the normal sight is left between the boat and a ship: rain on the way hides both from each other. 1 without a storm. */
export function stormSight(S, s) {
  const w = S.world.storm; if (!w) return 1; const p = S.world.player, dx = s.x - p.x, dz = s.z - p.z, L = Math.hypot(dx, dz) || 1; let way = 0;
  for (const q of w.squalls) { // length of the line of sight inside the squall
    const c = clamp(((q.x - p.x) * dx + (q.z - p.z) * dz) / L, -1e5, 1e5), h2 = (q.x - p.x) ** 2 + (q.z - p.z) ** 2 - c * c, R = q.r * 0.85; if (h2 > R * R) continue;
    const half = Math.sqrt(R * R - h2), a = Math.max(0, c - half), b = Math.min(L, c + half); if (b > a) way += (b - a) * q.k * q.top;
  }
  return Math.max(0.25, (1 - 0.35 * S.storm.base) / (1 + way / 620));
}
/** The noise of a high sea covers a boat near the surface: factor for enemy sonar and hydrophones. */
export const seaNoise = (S) => (S.storm ? 1 - 0.28 * Math.exp(-S.world.player.depth / 24) : 1);

export function stepStorm(S, dt) {
  const Q = S.storm; if (!Q) return; const w = S.world, W = w.storm, p = w.player, r = Q.r, t = w.t;
  for (const q of W.squalls) {
    q.x += Q.v.x * dt; q.z += Q.v.z * dt; const d = Math.hypot(q.x - p.x, q.z - p.z); q.k = damp(q.k, d > REACH ? 0 : 1, 0.12, dt);
    if (d > REACH && q.k < 0.03) { const a = Q.dir + Math.PI + r.range(-1, 1), R = r.range(REACH * 0.75, REACH * 0.98); q.x = p.x + Math.sin(a) * R; q.z = p.z - Math.cos(a) * R; q.r = r.range(480, 900); q.top = r.range(0.7, 1); q.k = 0; }
  }
  W.rain = rainAt(S, p.x, p.z); const inside = W.rain > S.storm.base + 0.22, open = p.depth < 2.2 && !p.destroyed;
  if (inside !== Q.inside) { Q.inside = inside; if (open) { if (inside) S.say('squall', 'A rain squall covers us. We see little, and they see little', 'info', 'Watch officer', 160); else S.say('squallEnd', 'The rain gets thinner', 'info', 'Watch officer', 160); } }
  for (const c of Q.cells) { c.x += Q.v.x * 0.7 * dt; c.z += Q.v.z * 0.7 * dt; if (Math.hypot(c.x - p.x, c.z - p.z) > 15000) { const a = Q.dir + Math.PI + r.range(-1.3, 1.3), d = r.range(8000, 13000); c.x = p.x + Math.sin(a) * d; c.z = p.z - Math.cos(a) * d; } }
  if ((Q.next -= dt) <= 0) strike(S);
  const b = Q.bolt, f = b ? strokeLight(b.strokes, t - b.t) * b.power : 0; W.flash = f; if (b && t - b.t > 4) Q.bolt = null;
  S.stormLight = Math.max(f * SHOW, S.stormLight * Math.exp(-dt / 0.45)); if (S.stormLight < 0.004) S.stormLight = 0; // the eye keeps the picture for a moment
  if (Q.checkT > 0 && t > Q.checkT) { Q.checkT = -1; if (open) report(S); }
}
function strike(S) {
  const Q = S.storm, r = Q.r, w = S.world, p = w.player; Q.next = r.range(GAP[0], GAP[1]) / Q.rate; if (r() < 0.22) Q.next = r.range(5, 7);
  const c = Q.cells[r() < 0.5 ? 0 : r() < 0.5 ? 1 : 2], here = r() < CLOSE; let x = (here ? p.x : c.x) + r.range(-1900, 1900), z = (here ? p.z : c.z) + r.range(-1900, 1900), d = Math.hypot(x - p.x, z - p.z); if (d < 1100) { const k = 1100 / Math.max(d, 1); x = p.x + (x - p.x) * k; z = p.z + (z - p.z) * k; d = 1100; }
  const sheet = !here && r() < 0.38, power = clamp((sheet ? 0.72 : 1) * r.range(0.78, 1) * clamp(1.22 - d / 13000, 0.22, 1)), at = { x, z };
  Q.bolt = { t: w.t, strokes: makeStrokes(r), power }; Q.known.clear(); for (const k of w.contacts) if (k.live && k.source === 'visual') Q.known.add(k.shipId); if (power > 0.4) Q.checkT = w.t + 0.95;
  S.bus.emit('lightning', { bearing: bearingTo(p, at), dist: d, power, t: w.t, x, z, sheet, strokes: Q.bolt.strokes, seed: Math.floor(r() * 1e9) });
}
/** What the lookouts found in the flash. They do not speak each time. */
function report(S) {
  const Q = S.storm, w = S.world, p = w.player; let best = null, bd = 1e9, n = 0; for (const k of w.contacts) { if (k.source !== 'visual' || k.age > 1.1 || Q.known.has(k.shipId)) continue; const s = S.byId.get(k.shipId); if (!s) continue; n++; const d = dist2d(s, p) * (s.escort ? 0.6 : 1); if (d < bd) { bd = d; best = s; } }
  if (best) S.say('flashSight', n > 2 ? `${n} ships in the lightning, the nearest at ${brg3(bearingTo(p, best))}` : `${best.escort ? 'Escort' : 'Ship'} in the lightning, bearing ${brg3(bearingTo(p, best))}`, best.escort ? 'warn' : 'info', 'Watch officer', 45);
  else { let e = null, ed = 2600; for (const s of w.ships) if (s.escort && !s.sink) { const d = dist2d(s, p); if (d < ed) { ed = d; e = s; } } if (e && w.alert < 2) S.say('flashDanger', 'The lightning shows us to them. Keep the bow on the escort', 'warn', 'Watch officer', 240); }
}
