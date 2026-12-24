// The two torpedo types, what each boat carried, how torpedoes fail, and the officer with the stopwatch. Pure JS.
//   world.torpedoTypes = { steam, electric? } with name, speed, range
//   player.torpKind = the selected type 'steam' | 'electric', player.stock = { steam, electric } = reserve, tube.kind = type in the tube
//   torpedo: kind, wake 0..1 (how visible the trail is), fail null | 'dud' | 'early' | 'deep', t0 and due (world time of the shot and of the hit that the officer expects)
import { clamp, makeRng, smoothstep, KN } from '../core/math.js';

// Speeds and ranges after navweaps.com (knots, metres). Rates: one torpedo of N fails; real numbers were worse, this is a game.
const german = (y) => (y < 1941 ? 0.13 : y < 1943 ? 0.075 : 0.05), american = (y) => (y < 1944 ? 0.17 : 0.055);
const TYPES = {
  type7: {
    steam: { name: 'G7a', speed: 40, range: 7500, fails: german, how: (y) => (y < 1941 ? [2, 4, 3] : [5, 3, 2]) },                                  // how: weights of dud, early, deep
    electric: { name: 'G7e', speed: 30, range: 5000, from: 1939, fails: (y) => german(y) * 1.15, how: (y) => (y < 1941 ? [2, 3, 5] : [5, 3, 2]) },
  },
  gato: {
    steam: { name: 'Mark 14', short: 'Mk 14', speed: 46, range: 4100, fails: american, how: (y) => (y < 1943 ? [3, 2, 5] : [6, 3, 1]) },
    electric: { name: 'Mark 18', short: 'Mk 18', speed: 29, range: 3650, from: 1943, fails: () => 0.065, how: () => [6, 2, 2] },
  },
  uclass: { steam: { name: 'Mark VIII', speed: 41, range: 6400, fails: () => 0.05, how: () => [5, 2, 3] } },                                       // the first British electric torpedo came in August 1944
};
export const KINDS = ['steam', 'electric'], KEY = { steam: 1, electric: 2 };
export const other = (k) => (k === 'steam' ? 'electric' : 'steam');

/** the year of a scenario, from its date text */
export const yearOf = (scenario) => parseInt((String(scenario.date).match(/\b(19\d\d)\b/) || [0, 1942])[1], 10);
/** What a boat could carry in a year: { steam, electric? } with name, speed (m/s), range (m), rate and how. */
export function torpedoTypes(boat, year) {
  const out = {}, T = TYPES[boat] || TYPES.type7;
  for (const k of KINDS) if (T[k] && year >= (T[k].from || 0)) out[k] = { kind: k, name: T[k].name, short: T[k].short || T[k].name, speed: T[k].speed * KN, range: T[k].range, rate: T[k].fails(year), how: T[k].how(year) };
  return out;
}
/** Part of the load that is electric. By day the crew wants no trail; at night a trail is hard to see and the fast torpedo is better. The US Navy fired 30 percent electric in 1944 and 70 percent in 1945. */
export function electricShare(boat, year, day) { return boat === 'gato' ? (year < 1944 ? 0.15 : year < 1945 ? 0.34 : 0.6) : day ? 0.6 : 0.5; }

const hash = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

/** Loads the tubes and the racks. p.torpedoes stays the size of the whole reserve. */
export function initTorpedoes(S) {
  const year = yearOf(S.scenario), p = S.world.player, w = S.wp, types = w.types = S.world.torpedoTypes = torpedoTypes(S.scenario.boat, year), day = S.light > 0.45; w.fish = { rng: makeRng((hash(S.scenario.id) ^ Math.imul(S.seed | 0, 0x9e3779b1) ^ 0x7093) >>> 0), n: 0, since: 0 }; w.shots = [];
  const share = types.electric ? electricShare(S.scenario.boat, year, day) : 0; let inTubes = 0;
  for (const end of ['bow', 'stern']) { const l = p.tubes.filter((t) => t.where === end), e = Math.round(l.length * share); l.forEach((t, i) => { t.kind = i >= l.length - e ? 'electric' : 'steam'; }); inTubes += e; }
  const e = clamp(Math.round((p.tubes.length + p.torpedoes) * share) - inTubes, 0, p.torpedoes);
  p.stock = { steam: p.torpedoes - e, electric: e }; p.torpKind = 'steam';
}
export const typeOf = (S) => S.wp.types[S.world.player.torpKind];

export function setTorpedoKind(S, kind) {
  const p = S.world.player, T = S.wp.types[kind]; if (p.destroyed || !KEY[kind]) return p.torpKind;
  if (!T) { S.say('nokind', `This boat carries only the ${S.wp.types.steam.name}`, 'warn', 'Torpedo officer', 2); return p.torpKind; }
  if (p.torpKind === kind) return kind;
  p.torpKind = kind; S.wp.solT = 0; const n = p.tubes.filter((t) => t.kind === kind && t.state === 'ready').length;
  S.say('kind', `${T.name}: ${Math.round(T.speed / KN)} knots, ${kind === 'steam' ? 'leaves a trail' : 'no trail'}. ${n ? `${n} ready` : 'None ready'}`, n ? 'info' : 'warn', 'Torpedo officer', 0.4); return kind;
}
/** The crew loads the selected type, or the other one when the rack is empty. */
export function takeFromRack(p) { const k = p.stock[p.torpKind] > 0 ? p.torpKind : other(p.torpKind); if (!(p.stock[k] > 0)) return null; p.stock[k]--; p.torpedoes--; return k; }
/** The last one of a type is gone: take the other type, so that the fire key still works. */
export function noneLeft(S) {
  const p = S.world.player, k = p.torpKind, o = other(k), has = (q) => p.stock[q] > 0 || p.tubes.some((t) => t.kind === q && t.state !== 'empty'); if (!S.wp.types[o] || has(k) || !has(o)) return;
  p.torpKind = o; S.wp.solT = 0; S.say('switch', `No ${S.wp.types[k].name} left. We use the ${S.wp.types[o].name} now`, 'warn', 'Torpedo officer', 1);
}
/** Why no tube at this end can fire the selected type. */
export function whyNot(S, where) {
  const p = S.world.player, at = p.tubes.filter((t) => t.where === where), k = p.torpKind, o = other(k), T = S.wp.types;
  if (at.some((t) => t.kind === o && t.state === 'ready')) return `No ${T[k].name} in a ${where} tube. Press ${KEY[o]} for the ${T[o].name}`;
  return at.some((t) => t.state === 'loading') ? 'Tubes are not loaded yet' : p.torpedoes > 0 || p.tubes.some((t) => t.state !== 'empty') ? `No ${where} tube ready` : 'No torpedoes left';
}

// ---------------------------------------------------------------- failures
/** Now and then a torpedo fails. The first two shots of a mission always work, and so do the two after each failure: bad luck, never a bad mission. */
function failure(S, T) {
  const f = S.wp.fish, r = f.rng(), q = f.rng(); f.n++; f.since++; if (f.n <= 2 || f.since <= 2 || r >= 1 / Math.max(1.5, 1 / T.rate - 2)) return null;
  f.since = 0; const [a, b, c] = T.how, x = q * (a + b + c); return x < a ? 'dud' : x < a + b ? 'early' : 'deep';
}
/** Fills in what a torpedo is. shot = the salvo it belongs to, draft = of the target or 0. */
export function makeTorpedo(S, t, kind, shot, draft) {
  const T = S.wp.types[kind], r = S.wp.fish.rng; t.kind = kind; t.name = T.name; t.speed = T.speed; t.range = T.range; t.t0 = S.world.t; t.due = shot.run ? S.world.t + shot.run : 0; t.shot = shot.id;
  t.wake = kind === 'steam' ? clamp(1.15 - 0.17 * S.hs, 0.25, 1) : 0;                       // a rough sea hides the trail
  t.fail = failure(S, T); t.dud = t.fail === 'dud'; const run = shot.run * T.speed;
  if (t.fail === 'early') t.blowAt = run ? Math.max(290, run - r.range(110, 300)) : r.range(450, 1100);
  if (t.fail === 'deep') t.setDepth = Math.max(draft, 6) + r.range(2.2, 3.6);
  return t;
}

// ---------------------------------------------------------------- the stopwatch
/** One order to fire: run = seconds that the torpedo computer expects, or 0 for a shot by eye. */
export function newShot(S, n, run, tgt, kind) { const w = S.wp, q = { id: S.nextId++, n, run, tgt, kind, left: n, t: S.world.t, due: run ? S.world.t + run : 0, told: false, end: null }; w.shots.push(q); return q; }
/** end: 'hit' | 'dud' | 'early' | 'deep' | 'gone'. The best news of the salvo counts. */
export function endOf(S, t, end) { const q = S.wp.shots.find((s) => s.id === t.shot); if (!q || t.told) return; t.told = true; q.left--; if (end !== 'gone' || !q.end) q.end = q.end === 'hit' ? 'hit' : end; }
export function stepShots(S) {
  const l = S.wp.shots, t = S.world.t;
  for (let i = 0; i < l.length; i++) {
    const q = l[i]; if (!q.due) { if (q.left <= 0 || t - q.t > 700) l.splice(i--, 1); continue; }
    if (!q.told && q.run > 26 && t > q.due - 10 && t < q.due - 7) { q.told = true; if (!q.end) S.say('ten', 'Ten seconds', 'info', 'Torpedo officer', 4); }
    if (t < q.due + 14 + (q.n - 1) * 1.3) continue; if (!q.end || q.end === 'gone') S.say('miss', q.n > 1 ? 'Time is up. All missed' : 'Time is up. We missed her', 'warn', 'Torpedo officer', 3); l.splice(i--, 1);
  }
}
/** How well a ship can see the trail now, 0..1 */
export const trailSeen = (S, t) => (t.wake ?? 1) * smoothstep(0.15, 0.7, S.light);
