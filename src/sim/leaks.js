// A depth charge attack from the inside: the run, the splashes, the wait, the blasts; then burst pipes, dark rooms and the report.
// The crew closes one pipe at a time. With hammers it is quick and loud; in silent running it is slow and quiet. Pure JS, own random stream.
import { clamp, makeRng, dist2d } from '../core/math.js';
import { SUB } from '../core/constants.js';
import { addNoise } from './stealth.js';

/** Places in the control room that can burst (room metres: x starboard, y up from the plates, z aft). d = where the jet goes; glass = a gauge, not a flange. */
export const PIPES = {
  main:  { x: 0.59, y: 2.29, z: -0.47, d: [-0.80, -0.22, -0.56] },
  port:  { x: -0.90, y: 2.19, z: -0.41, d: [0.86, -0.12, -0.49] },
  trim:  { x: 1.12, y: 2.06, z: -1.31, d: [-0.93, 0.05, 0.30] },
  blow:  { x: 0.88, y: 2.28, z: -1.84, d: [-0.86, -0.36, 0.36] },
  gauge: { x: 0.33, y: 2.02, z: -2.92, d: [-0.16, 0.05, 0.98], glass: true },
  bank:  { x: 1.46, y: 1.67, z: -1.72, d: [-0.86, 0.10, 0.50], glass: true },
};
const KEYS = Object.keys(PIPES), MAX = 4;
export const FLOW = 0.0011;        // flooding per second from one full jet near the surface; more with depth
export const CLOSE_TIME = 9;       // seconds of work for one pipe, with hammer and wrench
export const QUIET = 0.42;         // the same work in silent running goes at this pace
const HAMMER = 0.11, BURST = 0.2;  // own noise: one blow, a pipe that breaks
const STRAIN = 120;                // metres: blasts closer than this loosen pipes and lamps, shock by shock
const NEAR = 420;                  // metres: charges closer than this are our charges
const WORD = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];
const hash = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

export function initLeaks(S) {
  const p = S.world.player; p.leaks = []; p.lights = 1;
  /** what the attack does now: phase calm | run | fall | after; eta = seconds to the next blast near us; n = charges still in the water; ship = the one that runs in */
  S.world.raid = { phase: 'calm', ship: null, eta: 99, n: 0, t: 0 };
  S.lk = { rng: makeRng((hash(S.scenario.id) ^ Math.imul(S.seed | 0, 0x9e3779b1) ^ 0x1eaf) >>> 0), id: 1, dark: 0, fixT: 0, count: 0, loose: 0, give: 0.7, lamp: 0, sag: 1.1, splashT: -99, boomT: -99, worst: 999, burst: 0, wasDark: false, hull: 1, rest: 0, hitT: 0, told: false, report: false, turn: false };
}
/** Charges in the water near the boat: the clock goes back to x1 and the crew stops to talk. */
export const chargesNear = (w) => { const p = w.player; if (p.depth > 4) for (const c of w.depthCharges) if (c.alive !== false && dist2d(c, p) < NEAR) return true; return false; };

export function burst(S, key, rate) {
  const L = S.lk, p = S.world.player, P = PIPES[key]; if (!P || p.leaks.length >= MAX || p.leaks.some((l) => l.key === key)) return null;
  const leak = { id: L.id++, key, x: P.x, y: P.y, z: P.z, rate: clamp(rate, 0.25, 1), t: 0, fix: 0 }; p.leaks.push(leak); L.burst++;
  if (p.repair) p.repair.priority = null; // everybody runs to the water first; the captain can give another order after that
  addNoise(S, BURST, 'burst pipe'); S.bus.emit('pipeBurst', { leak }); return leak;
}
/** The blow of one charge at this distance from the hull (m). */
export function blastHull(S, d) {
  const L = S.lk, p = S.world.player; if (!L || p.destroyed || p.depth < 3) return; const r = L.rng, w = S.world, n0 = p.leaks.length; L.boomT = w.t; L.worst = Math.min(L.worst, d);
  const a = r(), b = r(), c = r(), k = clamp(1.1 - d / 40); // always three numbers, so the stream does not depend on the result
  if (a < (d < 13 ? 0.85 : d < 24 ? 0.5 : d < 38 ? 0.2 : 0)) lightsFail(S, 1 + b * 0.7);
  const chance = d < 5 ? 1 : d < 15 ? 0.72 : d < 28 ? 0.36 : d < 42 ? 0.1 : 0;
  for (let i = 0; i < (d < 9 ? 2 : 1); i++) if ((i ? c * 0.8 : c) < chance) { const free = KEYS.filter((q) => !p.leaks.some((l) => l.key === q)); if (free.length) burst(S, free[r() * free.length | 0], 0.35 + 0.65 * k * (0.6 + 0.4 * r())); }
  if (d >= STRAIN) return; const e = (1 - d / STRAIN) ** 2; L.loose += e; L.lamp += e; // each shock loosens flanges and lamp circuits a little more: a long attack breaks something without a direct hit
  if (p.leaks.length > n0) L.loose = 0; else if (L.loose > L.give) { L.loose = 0; L.give = 0.45 + 0.6 * r(); const free = KEYS.filter((q) => !p.leaks.some((l) => l.key === q)); if (free.length) burst(S, free[r() * free.length | 0], 0.3 + 0.3 * r()); }
  if (p.lights < 1) L.lamp = 0; else if (L.lamp > L.sag) { L.lamp = 0; L.sag = 0.8 + 0.8 * r(); lightsFail(S, 1 + 0.5 * r()); }
}
function lightsFail(S, dark) {
  const L = S.lk, p = S.world.player, first = p.lights >= 1; L.dark = dark; L.wasDark = true; p.lights = 0;
  L.fixT = Math.max(L.fixT, 13 + L.rng() * 9 + 10 * (1 - (p.systems?.batteries ?? 1))); if (first) S.bus.emit('lightsOut', {});
}

/** One mate looks after the lights, the others after the pipes. Returns true while the repair crew is at a pipe. */
export function stepLeaks(S, dt) {
  const L = S.lk, w = S.world, p = w.player, t = w.t; if (p.destroyed) return false; raid(S, L, w, p, t);
  if (p.lights < 1) { if (L.dark > 0) { if ((L.dark -= dt) <= 0) p.lights = 0.3; } else if (t - L.boomT > 3 && (L.fixT -= dt) <= 0) { L.fixT = 0; p.lights = 1; S.bus.emit('lightsBack', {}); } }
  if (p.depth > SUB.testDepth && L.rng() < dt * 0.012 * (p.depth - SUB.testDepth) / 30) burst(S, KEYS[L.rng() * KEYS.length | 0], 0.6); // too deep: the pipes give way one by one
  L.rest = Math.max(0, L.rest - dt); if (!p.leaks.length) return false;
  const press = clamp(0.5 + p.depth / 120, 0, 2.2) * (p.depth < 1.2 ? 0.3 : 1); let flow = 0; for (const l of p.leaks) { l.t += dt; flow += l.rate * (1 - 0.8 * l.fix * l.fix); }
  p.flooding = clamp(p.flooding + flow * FLOW * press * clamp((0.45 - p.flooding) / 0.2) * dt, 0, 0.995); // pipes alone never sink the boat
  if (p.repair?.priority) return false; // the captain wants another job first
  const l = p.leaks[0]; if (l.t < 1.6 || L.rest > 0 || t - L.boomT < 1.4) return true; // nobody works while the boat jumps
  l.fix = Math.min(1, l.fix + dt / CLOSE_TIME * (0.75 + 0.25 / l.rate) * (p.silent ? QUIET : 1) * (p.flooding > 0.4 ? 0.7 : 1) * (p.lights < 0.2 ? 0.4 : 1));
  if (!p.silent && (L.hitT -= dt) <= 0) { L.hitT = 1.9; addNoise(S, HAMMER, 'hammer'); }
  if (l.fix >= 1) { p.leaks.shift(); L.rest = 1.8; S.bus.emit('leakClosed', { leak: l }); if (!p.leaks.length) S.say('dry', p.flooding > 0.08 ? 'All pipes closed. Now the bilge' : 'All pipes closed', 'good', 'Chief engineer', 3); }
  return true;
}

/** The attack as the crew lives it: who runs in, what falls, what to say and when to be quiet. */
function raid(S, L, w, p, t) {
  const R = w.raid; let ship = null, n = 0, eta = 99, air = 0, sd = 700; const deep = p.depth > 6 && !p.surfaced;
  if (deep) for (const s of w.ships) if (s.escort && s.ai && (s.ai.phase === 'run' || s.ai.phase === 'drop' || s.ai.drops) && !s.sink) { const d = dist2d(s, p); if (d < sd) { sd = d; ship = s; } }
  if (p.depth > 4) for (const c of w.depthCharges) if (c.alive !== false && dist2d(c, p) < NEAR) { n++; if (c.state === 'air') air++; else eta = Math.min(eta, Math.max(0, (Math.min(c.set, c.floor ?? 1e9) + c.y) / c.sink)); }
  if (n > R.n) { L.count += n - R.n; L.splashT = t; }
  const was = R.phase, phase = n ? 'fall' : ship ? 'run' : t - L.boomT < 10 || was === 'fall' ? 'after' : 'calm'; if (phase !== was) { R.phase = phase; R.t = t; if (phase === 'after') { L.report = L.worst < 90; L.turn = true; } }
  R.ship = ship ? ship.id : null; R.n = n; R.eta = eta; S.quiet = phase === 'run' || phase === 'fall';
  if (phase !== was && (was === 'calm' || was === 'after') && phase !== 'after' && phase !== 'calm') { L.hull = p.hull; L.worst = 999; L.burst = 0; L.wasDark = false; L.count = n; }
  if (phase === 'run' && ship.ai.phase === 'run') S.say('runin', 'He is running in!', 'bad', 'Sonar', 40);
  if (phase === 'fall' && !air && !ship?.ai.drops && L.count > 1 && t - L.splashT > 1.3 && eta > 1.8 && t - L.boomT > 6) { S.say('count', `${WORD[Math.min(12, L.count)]} charges. Hold on!`, 'warn', 'Officer', 12); L.count = 0; }
  if (L.burst && !L.told && t - L.boomT > 2.6) { L.told = true; S.say('quietfix', p.silent ? 'No hammers in silent running: we repair slowly. N ends it' : 'They hear our hammers. N: silent, but slow repairs and more water', 'warn', 'Officer', 1e9); }
  if (phase !== 'after' && phase !== 'calm') return;
  if (L.report && t - L.boomT > 4.5) {
    L.report = false; const q = p.leaks.length, part = []; if (q) part.push(q > 1 ? `${WORD[q].toLowerCase()} pipes burst` : 'one pipe burst'); if (p.lights < 1) part.push('lights out'); const lost = L.hull - p.hull;
    if (part.length || lost > 0.015) S.say('report', `Report: ${part.join(', ') || 'light damage'}. Hull ${Math.round(p.hull * 100)} percent`, lost > 0.2 ? 'bad' : 'warn', 'Chief engineer', 8); else S.say('report', 'Report: no damage. The hull holds', 'good', 'Chief engineer', 8);
    L.worst = 999; L.burst = 0; L.hull = p.hull;
  }
  if (L.turn && t - L.boomT > 8.5) { L.turn = false; let more = false, near = false; for (const s of w.ships) if (s.escort && !s.sink && s.state !== 'dead' && dist2d(s, p) < 1800) { near = true; if (s.ai?.dcs > 0 && S.hunt?.level === 3) more = true; } if (near) S.say('turn', more ? 'They turn for another run' : 'The screws move away', more ? 'warn' : 'info', 'Sonar', 15); }
}
