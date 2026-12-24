// Damage control: six systems, one repair crew. Idea from the owner's other game (0xCardiE/submarine, repairs.ts and plant.ts).
// The crew does one job at a time, the most urgent first; the captain can put one system first. Pure JS.
import { clamp, makeRng } from '../core/math.js';
import { addNoise } from './stealth.js';

export const SYSTEMS = ['engines', 'batteries', 'periscope', 'tubes', 'pumps', 'flak'];
const RATE = 0.02;          // health per second with a free crew: half a system takes 25 s
const WHOLE = 0.995;
const WEIGHT = { pumps: 0.8, engines: 1, batteries: 0.75, tubes: 0.7, periscope: 0.65, flak: 0.4 };
// where each kind of hit does its harm: engines, batteries, periscope, tubes, pumps, flak
const HARM = { 'depth charges': [3, 3, 2, 2, 3, 1], gunfire: [2, 0.5, 3, 0.5, 1, 4], ramming: [1, 0.5, 4, 1, 1, 4], bombs: [3, 2, 2, 1.5, 2, 3], other: [2, 2, 2, 1, 2, 2] };
const HURT = {
  engines: ['Engines damaged. We lose speed', 'Chief engineer'], batteries: ['Battery cells broken. Power goes fast', 'Chief engineer'], periscope: ['Water in the periscope. The picture is cloudy', 'Officer'],
  tubes: ['Tube gear damaged. Loading takes longer', 'Torpedo room'], pumps: ['Pumps damaged. The water leaves slowly', 'Chief engineer'], flak: ['The flak gun is damaged', 'Gun crew'],
};
const DOWN = { engines: 'One engine has stopped!', batteries: 'Half of the battery is dead!', periscope: 'The periscope is stuck!', tubes: 'The tube gear is nearly dead!', pumps: 'The pumps have nearly stopped!', flak: 'The flak gun is jammed!' };
const DONE = { engines: 'Engines repaired', batteries: 'Battery repaired', periscope: 'Periscope clear again', tubes: 'Tube gear repaired', pumps: 'Pumps repaired', flak: 'Flak gun repaired' };
const NAME = { engines: 'the engines', batteries: 'the battery', periscope: 'the periscope', tubes: 'the tubes', pumps: 'the pumps', flak: 'the flak gun' };
const hash = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const kindOf = (cause) => (/depth/.test(cause) ? 'depth charges' : /bomb|torpedo|air/.test(cause) ? 'bombs' : /gun|shell|strafe|fighter/.test(cause) ? 'gunfire' : /ram/.test(cause) ? 'ramming' : 'other');

export const newSystems = () => ({ engines: 1, batteries: 1, periscope: 1, tubes: 1, pumps: 1, flak: 1 });
/** Working power of a system, 0..1; `floor` is what remains when it is broken. A world without systems works at full power. */
export const power = (p, key, floor = 0) => { const h = p.systems ? p.systems[key] ?? 1 : 1; return floor + (1 - floor) * h; };
export const JAMMED = 0.2;   // below this the periscope is stuck and the flak gun does not fire

function state(S) {
  const p = S.world.player; p.systems ||= newSystems(); p.repair ||= { priority: null, job: null, progress: 0 };
  return S.fix ||= { rng: makeRng((hash(S.scenario.id) ^ 0x5eed17) >>> 0), from: 0, tube: p.tubes.map((t) => t.progress) };
}
export function initRepairs(S) { S.fix = null; state(S); }

/** A hit on the boat. amount = loss of hull 0..1. Uses its own random stream, so the rest of the battle does not change. */
export function damageSystems(S, amount, cause = 'other') {
  const p = S.world.player; if (!(amount > 0) || p.destroyed) return;
  const F = state(S), r = F.rng, w = HARM[kindOf(String(cause))];
  if (r() > clamp(amount * 7, 0.02, 0.85)) return;
  for (let n = amount > 0.16 ? 2 : 1; n > 0; n--) {
    let sum = 0; for (let i = 0; i < 6; i++) sum += w[i] * (p.systems[SYSTEMS[i]] > 0 ? 1 : 0); if (!sum) return;
    let q = r() * sum, i = 0; for (; i < 5; i++) { q -= w[i] * (p.systems[SYSTEMS[i]] > 0 ? 1 : 0); if (q < 0) break; }
    const key = SYSTEMS[i], was = p.systems[key], now = p.systems[key] = clamp(was - clamp(0.14 + amount * (1.6 + 1.6 * r()), 0.12, 0.65));
    if (p.repair.job === key) F.from = Math.min(F.from, now);
    S.bus.emit('systemDamaged', { key, health: now });
    if (now < JAMMED && was >= JAMMED) S.say('sys!' + key, DOWN[key], 'bad', HURT[key][1], 6); else S.say('sys' + key, HURT[key][0], 'warn', HURT[key][1], 12);
  }
}

/** The captain's first job, or null for the crew's own order. */
export function setRepair(S, key) {
  const p = S.world.player; state(S); if (p.destroyed) return false;
  if (key == null) { if (p.repair.priority) { p.repair.priority = null; S.say('fixauto', 'The crew decides the order', 'info', 'Chief engineer', 1); } return true; }
  if (!SYSTEMS.includes(key) || p.systems[key] >= WHOLE) return false;
  if (p.repair.priority !== key) { p.repair.priority = key; S.say('fix' + key, `Repair ${NAME[key]} first`, 'info', 'Captain', 1); if (key === 'flak' && !p.surfaced) S.say('fixdry', 'We can repair the flak gun only on the surface', 'warn', 'Chief engineer', 6); }
  return true;
}
/** Key R: next broken system, then back to automatic. */
export function nextRepair(p) {
  if (!p.systems) return null; const from = p.repair?.priority ? SYSTEMS.indexOf(p.repair.priority) + 1 : 0;
  for (let i = from; i < SYSTEMS.length; i++) if (p.systems[SYSTEMS[i]] < WHOLE) return SYSTEMS[i]; return null;
}
const possible = (p, key) => p.systems[key] < WHOLE && (key !== 'flak' || p.surfaced);

function choose(p) {
  const R = p.repair; if (R.priority && possible(p, R.priority)) return R.priority; if (R.job && possible(p, R.job) && !(p.flooding > 0.25 && p.systems.pumps < 0.6 && R.job !== 'pumps')) return R.job;
  let best = null, bv = 0; for (const k of SYSTEMS) { if (!possible(p, k)) continue; const v = (1 - p.systems[k]) * WEIGHT[k] * (k === 'pumps' && p.flooding > 0.05 ? 3 : k === 'periscope' && p.systems[k] < JAMMED ? 1.6 : 1); if (v > bv) { bv = v; best = k; } } return best;
}
export function stepRepairs(S, dt) {
  const p = S.world.player, F = state(S), R = p.repair, h = p.systems;
  // broken tube gear: hold back a part of what the torpedo room did in this step
  const k = power(p, 'tubes', 0.4); for (let i = 0; i < p.tubes.length; i++) { const t = p.tubes[i], was = F.tube[i] ?? 1; if (k < 1 && t.state === 'loading' && t.progress > was) t.progress = was + (t.progress - was) * k; F.tube[i] = t.progress; }
  if (h.periscope < JAMMED && p.scopeWanted && !p.destroyed) { p.scopeWanted = false; S.bus.emit('scope', { up: false }); S.say('stuck', 'The periscope is stuck. The crew must repair it', 'warn', 'Officer', 5); }
  if (p.destroyed) { R.job = null; R.progress = 0; return; }
  if (R.priority && h[R.priority] >= WHOLE) R.priority = null;
  if (S.lk?.busy) { R.job = null; R.progress = 0; return; } // all hands at a burst pipe
  const job = choose(p); if (job !== R.job) { R.job = job; R.progress = 0; F.from = job ? h[job] : 0; } if (!job) return;
  h[job] = Math.min(1, h[job] + dt * RATE * (p.silent ? 0.5 : 1) * (p.flooding > 0.4 ? 0.5 : 1)); if (!p.silent && !p.surfaced && (F.hit = (F.hit || 0) - dt) <= 0) { F.hit = 2.6; addNoise(S, 0.05, 'hammer'); }
  R.progress = clamp((h[job] - F.from) / Math.max(0.01, 1 - F.from));
  if (h[job] >= WHOLE) { h[job] = 1; R.job = null; R.progress = 0; if (R.priority === job) R.priority = null; S.bus.emit('systemRepaired', { key: job }); S.say('ok' + job, DONE[job], 'good', 'Chief engineer', 3); }
}
