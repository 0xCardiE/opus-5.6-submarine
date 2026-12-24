// What the shot replay remembers: the last half minute of every ship and of our own torpedoes, and which torpedo sank whom. Pure JS.
// All rows are made once, at the start. Nothing is allocated while a mission runs, except a small object for each hit.
import { clamp, lerp, wrapPi, wrap2pi, dist2d, worldToLocal } from '../core/math.js';
import { isAfloat } from '../sim/damage.js';

const STEP = 0.1, ROWS = 300, SHIPS = 40, FISH = 12, NOTES = 48;    // one row each 0.1 s: the last 30 s
const DELAY = 2.8, LATE = 10, GAP = 90, LINK = 8;                   // s after the hit: first moment, last moment. s between two replays. s from a hit to the sinking that it still counts for
export const TIMES = { DELAY, LATE, GAP, LINK };

/** A ring of rows. Column 0 = time, 1 = x, 2 = z, 3 = heading, 4 = speed, then what the owner likes. */
export class Track {
  constructor(cols, rows = ROWS) { this.c = cols; this.rows = rows; this.d = new Float64Array(cols * rows); this.id = null; this.n = 0; this.head = -1; }
  clear(id = null) { this.id = id; this.n = 0; this.head = -1; }
  /** offset of a fresh row */
  add(t) { this.head = (this.head + 1) % this.rows; if (this.n < this.rows) this.n++; const o = this.head * this.c; this.d[o] = t; return o; }
  at(back) { return ((this.head - back + this.rows) % this.rows) * this.c; }                                        // offset of the row that is `back` rows old
  get last() { return this.n ? this.d[this.head * this.c] : -1; }
  get first() { return this.n ? this.d[this.at(this.n - 1)] : -1; }
  /** the row at time t, blended, into out. Before the first row she sails on backwards in a straight line. */
  read(t, out) {
    const { d, c, n } = this; if (!n) return null; let i = 0; while (i < n - 1 && d[this.at(i)] > t) i++;
    const a = this.at(i), b = this.at(Math.max(0, i - 1)), k = b === a ? 0 : clamp((t - d[a]) / Math.max(1e-6, d[b] - d[a]));
    for (let j = 0; j < c; j++) out[j] = lerp(d[a + j], d[b + j], k); out[3] = wrap2pi(d[a + 3] + wrapPi(d[b + 3] - d[a + 3]) * k);
    const over = t - (t < d[a] ? d[a] : t > d[b] ? d[b] : t); if (over < 0 || (over > 0 && b === a)) { out[1] += Math.sin(out[3]) * out[4] * over; out[2] -= Math.cos(out[3]) * out[4] * over; }
    out[0] = t; return out;
  }
}

export class ShotLog {
  constructor() {
    this.ships = Array.from({ length: SHIPS }, () => new Track(12));                                                 // + height, list, trim, sinking (-1 = afloat), broken, fire, number of holes
    this.fish = Array.from({ length: FISH }, () => Object.assign(new Track(6), { t0: 0, end: 0, side: 1, stern: false, kind: 'steam', boat: { x: 0, z: 0, depth: 0, heading: 0, pitch: 0, roll: 0, speed: 0 } })); // + depth
    this.notes = Array.from({ length: NOTES }, () => ({ t: -1e9, type: '', e: null })); this.hits = Array.from({ length: 8 }, () => ({ t: -1e9, ship: null, fish: null, x: 0, y: 0, z: 0, parts: null, falls: null, sinking: false })); this.reset(null);
  }
  reset(world) { this.w = world; this.t = -1; this.kill = null; this.last = -1e9; this.nn = this.nh = 0; for (const s of this.ships) s.clear(); for (const f of this.fish) f.clear(); for (const n of this.notes) { n.t = -1e9; n.e = null; } for (const h of this.hits) { h.t = -1e9; h.ship = h.fish = h.parts = h.falls = null; } }

  /** After every simulation step. */
  step() {
    const w = this.w, t = w.t; if (t < this.t + STEP - 1e-6) return; this.t = t;
    for (const s of w.ships) this.ship(s, t);
    for (const q of w.torpedoes) { if (!q.alive || q.owner !== 'player') continue; const f = this.fishOf(q.id); if (f) this.swim(f, q, t); }
  }
  ship(s, t) {
    let k = null, old = null; for (const q of this.ships) { if (q.id === s.id) { k = q; break; } if (!old || (old.id !== null && (q.id === null || q.last < old.last))) old = q; }
    if (!k) { k = old; k.clear(s.id); } const o = k.add(t), d = k.d, q = s.sink; d[o + 1] = s.x; d[o + 2] = s.z; d[o + 3] = s.heading; d[o + 4] = s.speed || 0;
    d[o + 5] = q ? q.y || 0 : 0; d[o + 6] = (q ? q.list : s.ai?.list) || 0; d[o + 7] = (q ? q.trim : s.ai?.trim) || 0; d[o + 8] = q ? q.progress || 0 : -1; d[o + 9] = q?.broken ? 1 : 0; d[o + 10] = s.fire || 0; d[o + 11] = s.damage?.length || 0;
  }
  swim(f, q, t) { const o = f.add(t), d = f.d; d[o + 1] = q.x; d[o + 2] = q.z; d[o + 3] = q.heading; d[o + 4] = q.speed; d[o + 5] = q.depth; f.end = t; }
  fishOf(id) { for (const f of this.fish) if (f.id === id) return f; return null; }
  shipOf(id) { for (const s of this.ships) if (s.id === id) return s; return null; }

  // ---------------------------------------------------------------- events
  fired({ torpedo: q, tube }) {
    if (!q || !this.w || q.owner !== 'player') return; let f = this.fish[0]; for (const k of this.fish) if (k.id === null ? f.id !== null : f.id !== null && k.end < f.end) f = k;
    const p = this.w.player, b = f.boat, l = worldToLocal(p, q.x, q.z); f.clear(q.id); f.t0 = this.w.t; f.side = l.right < 0 ? -1 : 1; f.stern = tube ? tube.where === 'stern' : l.fwd < 0; f.kind = q.kind || 'steam'; f.q = q;
    b.x = p.x; b.z = p.z; b.depth = p.depth; b.heading = p.heading; b.pitch = p.pitch || 0; b.roll = p.roll || 0; b.speed = p.speed; this.swim(f, q, this.w.t);
  }
  /** Every event about a ship goes into the notes: the film sets off the same explosions again. */
  note(e, type) { if (!e || !e.ship || !this.w || typeof e.ship !== 'object') return; const n = this.notes[this.nn = (this.nn + 1) % NOTES]; n.t = this.w.t; n.type = type; n.e = e; }
  hit({ ship, torpedo: q, pos, dud }) {
    const f = q && ship && !dud ? this.fishOf(q.id) : null; if (!f) return; this.swim(f, q, this.w.t); const h = this.hits[this.nh = (this.nh + 1) % this.hits.length];
    h.t = this.w.t; h.ship = ship; h.fish = f; h.x = pos.x; h.y = pos.y; h.z = pos.z; h.parts = ship.parts ? { ...ship.parts } : null; h.falls = ship.falls ? { ...ship.falls } : null; h.sinking = !isAfloat(ship); this.ship(ship, this.w.t);
  }
  /** She goes down: the last torpedo that hit her did it. */
  sinking({ ship }) { let h = null; for (const q of this.hits) if (q.ship === ship && !q.sinking && this.w.t - q.t < LINK && (!h || q.t > h.t)) h = q; if (h && h.fish.id !== null) this.kill = { ...h, sank: this.w.t }; }

  /** A sinking that can be shown now, or null. now = seconds of play, calm = a function that says why not. */
  ready(now, force, why) {
    const k = this.kill; if (!k) return null; const t = this.w.t, since = t - k.t;
    if (since > LATE || k.fish.id === null) { this.kill = null; return null; }
    if (t < Math.max(k.t + DELAY, k.sank + 1.2)) return null;
    if (!force) { if (now - this.last < (this.w.status === 'won' ? GAP / 3 : GAP)) { this.kill = null; return null; } if (why(this.w, k)) return null; }
    this.kill = null; this.last = now; return k;
  }
}

/** Why the player has no time for a film now, or ''. */
export function busy(w, k, mode) {
  const p = w.player; if (p.destroyed || w.status === 'lost') return 'lost'; if (w.status === 'won') return '';
  if (p.gun?.manned || p.flak?.manned || mode === 'gun' || mode === 'flak') return 'gun';
  if (w.depthCharges.length) return 'depth charges';
  for (const s of w.shells) if (s.owner !== 'player') return 'shells';
  if (w.bombs?.length || w.airTorpedoes?.length) return 'bombs';
  for (const a of w.aircraft || []) if (a.state !== 'falling' && a.state !== 'home' && Math.hypot(a.x - p.x, a.z - p.z) < (p.depth < 6 ? 5000 : 1200)) return 'aircraft'; // under water only a plane right above us counts
  if (p.crash && p.depth < 25 && p.orderedDepth > p.depth + 3) return 'dive';
  const near = w.alert >= 3 ? 2000 : w.alert === 2 ? 350 : 150; for (const s of w.ships) if (s.escort && !s.anchored && isAfloat(s) && dist2d(s, p) < near) return 'escort';
  if (p.shot && w.t - p.shot.t < 4) return 'firing';
  const aim = mode === 'periscope' || mode === 'bridge';
  for (const q of w.torpedoes) if (q.alive && q.owner === 'player') { const T = meets(w, q); if (T >= 0 && (T < 12 || (aim && T < 90))) return 'torpedo'; }
  return '';
}
/** Seconds until a running torpedo is next to a ship that is still afloat, or -1. */
function meets(w, q) {
  let best = -1; const vx = Math.sin(q.heading) * q.speed, vz = -Math.cos(q.heading) * q.speed;
  for (const s of w.ships) {
    if (!isAfloat(s)) continue; const dx = s.x - q.x, dz = s.z - q.z, rx = Math.sin(s.heading) * s.speed - vx, rz = -Math.cos(s.heading) * s.speed - vz, v2 = rx * rx + rz * rz || 1, T = -(dx * rx + dz * rz) / v2;
    if (T > 0 && Math.hypot(dx + rx * T, dz + rz * T) < s.length * 0.55 && (best < 0 || T < best)) best = T;
  }
  return best;
}
