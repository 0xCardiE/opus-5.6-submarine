// How the boat hides: the cold water layer, decoys, and the noise that the crew makes. Pure JS.
//   world.layer = { depth, known } or null; player.belowLayer; S.cover 0..1 = how much the layer hides the boat now
//   world.decoys = [{ id, x, z, depth, t (s old), life, strength, heading }]; player.decoys = how many are left
import { clamp, makeRng, smoothstep, wrapPi, DEG, bearingTo, dist2d } from '../core/math.js';
import { cull } from './util.js';

const hash = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const yearOf = (sc) => parseInt((String(sc.date).match(/\b(19\d\d)\b/) || [0, 1942])[1], 10);
const LAYER = [72, 104];        // m: the layer lies here if the scenario has no `layer: [min, max]`
const NEEDS = 160;              // m of water: a shallower sea is mixed by the tide and has no layer
const EJECT = 9;                // s until the ejector is ready again
export const DECOY = { rise: 0.3, full: 4 }; // the cloud climbs slowly (m/s) and needs some seconds to grow

/** What this boat had in this year. The German "Bold" came in 1942, the American false target shell after 1943. Every other boat blows air and oil out of a tube. */
export function decoyKit(boat, year) {
  if (boat === 'type7' && year >= 1942) return { kind: 'bold', n: 5, life: 78, strength: 1, out: 'Bold is out. Turn away and go slow' };
  if (boat === 'gato' && year >= 1944) return { kind: 'target', n: 4, life: 66, strength: 0.92, out: 'False target is out. Turn away and go slow' };
  return { kind: 'air', n: 3, life: 50, strength: 0.74, out: 'Air and oil are out. Turn away and go slow' };
}

export function initStealth(S) {
  const w = S.world, p = w.player, sc = S.scenario, r = S.hideRng = makeRng((hash(sc.id) ^ Math.imul(S.seed | 0, 0x9e3779b1) ^ 0xc01d) >>> 0), range = sc.layer === undefined ? LAYER : sc.layer;
  w.layer = range && S.landless && S.deep >= NEEDS ? { depth: Math.round(r.range(range[0], range[1])), known: false } : null;
  w.decoys = []; S.kit = decoyKit(sc.boat, yearOf(sc)); p.decoys = sc.decoys ?? S.kit.n; p.belowLayer = false;
  S.cover = 0; S.hide = { trim: 0, readyT: -99, used: 0, tips: 0, deepT: 0, trickT: Infinity, lurk: null, lurkEnd: 0, lurkFor: null };
}

// ---------------------------------------------------------------- own noise
const NOISE_FADE = 3.2; // s: how long a bang goes on in the enemy's headphones
/** A short burst of own noise (a dropped tool, a burst pipe, compressed air). amount 0..1. It raises p.noise and dies away in some seconds. */
export function addNoise(S, amount, why = '') {
  if (!(amount > 0) || S.world.player.destroyed) return;
  const n = S.din || (S.din = { level: 0, why: '', t: -99 });
  n.level = Math.min(0.9, Math.max(n.level, amount) + 0.25 * Math.min(n.level, amount)); n.why = why; n.t = S.world.t;
}
/** The burst that is left now; stepPlayer adds it to the noise of the machinery. */
export function stepNoise(S, dt) {
  const n = S.din; if (!n) return 0;
  n.level = n.level > 0.004 ? n.level * Math.exp(-dt / NOISE_FADE) : 0; return clamp(n.level);
}

// ---------------------------------------------------------------- cold layer
/** 0 above the layer, 1 when it is well above the given depth */
export const coldAt = (S, depth) => { const l = S.world.layer; return l ? smoothstep(l.depth - 3, l.depth + 9, depth) : 0; };

function stepLayer(S, dt) {
  const w = S.world, p = w.player, l = w.layer, H = S.hide; S.cover = coldAt(S, p.depth); H.trim *= Math.exp(-dt / 3.5);
  if (p.destroyed) return;
  if (!l) { if (w.alert >= 2 && p.depth > 9 && H.tips < 1) { H.tips = 1; S.say('nolayer', 'The water here is shallow and mixed. No cold layer can hide us', 'info', 'Navigator', 1e9); } return; }
  if (!l.known && w.alert >= 2 && p.depth > 16) S.say('layerhint', 'Go deeper. A layer of cold water can hide us from the sonar', 'info', 'Sonar', 260);
  const below = p.belowLayer ? p.depth > l.depth - 2 : p.depth > l.depth + 2; if (below === p.belowLayer) { if (below && H.deepT > 0 && (H.deepT -= dt) <= 0) S.say('under', 'We are under the layer. Their pings are weak', 'good', 'Sonar', 90); return; }
  // cold water is heavier: it holds the boat up for a moment on the way down, and lets her drop on the way up
  const first = !l.known; p.belowLayer = below; H.trim = below ? -0.3 : 0.24; H.deepT = below ? 9 : 0; l.known = true; S.bus.emit('layerCrossed', { below, first, depth: l.depth });
  if (first) S.say('layer', `The water gets colder. A layer at ${l.depth} metres`, 'good', 'Chief engineer', 1); else if (!below) S.say('over', 'We are above the cold layer again', w.alert >= 2 ? 'warn' : 'info', 'Sonar', 45);
}

// ---------------------------------------------------------------- decoys
export function releaseDecoy(S) {
  const w = S.world, p = w.player, H = S.hide, K = S.kit; if (p.destroyed) return false;
  if (p.depth < 6) { S.say('dry', 'Decoys work only under water', 'warn', 'Officer', 3); return false; }
  if (!p.decoys) { S.say('nodecoy', 'No decoys left', 'warn', 'Officer', 3); return false; }
  if (w.t - H.readyT < 0) { S.say('eject', 'The ejector is not ready', 'warn', 'Torpedo room', 3); return false; }
  p.decoys--; H.readyT = w.t + EJECT; H.used++; const b = 30, x = p.x - Math.sin(p.heading) * b, z = p.z + Math.cos(p.heading) * b; // it leaves near the stern
  w.decoys.push({ id: S.nextId++, kind: K.kind, x, z, depth: p.depth, t: 0, life: K.life * S.hideRng.range(0.88, 1.12), strength: K.strength, heading: p.heading, wise: new Set(), told: 0 });
  addNoise(S, 0.12, 'decoy'); S.bus.emit('decoyReleased', { pos: { x, y: -p.depth, z }, left: p.decoys, kind: K.kind }); S.say('decoy', K.out, 'info', 'Torpedo room', 1); return true;
}
/** how strong the echo of the cloud is now, 0..1 */
export const cloudEcho = (c) => c.strength * clamp(c.t / DECOY.full) * clamp((c.life - c.t) / (c.life * 0.28));
const loudness = (p) => clamp((p.noise - 0.07) / 0.3);
/** How well the cloud covers the boat for this ship, 0..1: turn away, go slow and quiet, show a narrow stern. A boat under the layer gives such a weak echo that the cloud wins. */
export function belief(S, c, s) {
  const p = S.world.player, turned = clamp(Math.abs(wrapPi(p.heading - c.heading)) / (45 * DEG)), narrow = 1 - Math.abs(Math.sin(bearingTo(s, p) - p.heading));
  return clamp((1 - 0.72 * loudness(p)) * (0.5 + 0.5 * turned) * (0.72 + 0.28 * narrow) * (1 + 0.35 * S.cover));
}
/** One ping of ship s: the cloud that the operator takes for the boat, or null. `mask` tells how much the cloud covers the real echo. */
export const pick = { cloud: null, mask: 0 };
export function decoyPing(S, s, R, sweep, all) {
  const w = S.world, r = S.hideRng; pick.cloud = null; pick.mask = 0;
  for (let i = w.decoys.length - 1; i >= 0; i--) {
    const c = w.decoys[i], d = dist2d(s, c); if (c.wise.has(s.id) || d < 130 || d > R * 1.15 || !all && Math.abs(wrapPi(bearingTo(s, c) - s.heading)) > 82 * DEG) continue;
    const q = belief(S, c, s) * cloudEcho(c); pick.mask = Math.max(pick.mask, q); if (pick.cloud || r() > clamp(1.3 - d / R) * q * sweep * (1 - 0.7 * coldAt(S, c.depth) * (S.cover > 0.5 ? 1 : 0.6))) continue;
    // a cloud does not move and gives no Doppler tone: a good operator sees that after a time, sooner if he knows the trick
    if (r() < (0.006 + 0.03 * loudness(w.player) + 0.005 * (S.hide.used - 1)) * clamp(0.5 + (s.ai.skill - 0.88) * 5, 0.4, 1.6) * (0.4 + 1.6 * c.t / c.life)) { wise(S, c, s); continue; }
    pick.cloud = c;
  }
  return pick;
}
/** this ship does not fall for this cloud any more */
export function wise(S, c, s) { if (c.wise.has(s.id)) return; c.wise.add(s.id); if (S.hunt.cloud === c.id && S.world.t - S.hunt.cloudT < 20) S.say('wise', 'He leaves the bubbles. He knows the trick', 'warn', 'Sonar', 30); }

function stepDecoys(S, dt) {
  const w = S.world, p = w.player, l = w.decoys, h = S.hunt; if (!l.length) return;
  for (let i = 0; i < l.length; i++) {
    const c = l[i]; c.t += dt; c.depth = Math.max(4, c.depth - DECOY.rise * dt); const on = h.cloud === c.id && w.t - h.cloudT < 9 && w.t - h.realT > 7;
    if (on && !c.told) { c.told = 1; S.say('fooled', 'They ping the bubbles, not us', 'good', 'Sonar', 20); }
    if (!c.hint && c.t > 11 && w.alert >= 2 && !on) { c.hint = 1; if (loudness(p) > 0.5) S.say('loudcloud', 'We are too loud. They hear us beside the bubbles', 'warn', 'Sonar', 20); else if (Math.abs(wrapPi(p.heading - c.heading)) < 12 * DEG && !S.world.player.onBottom) S.say('straight', 'Turn away from the bubbles', 'warn', 'Officer', 20); }
  }
  cull(l, (c) => c.t < c.life);
}

function stepCare(S) { // an escort listens and the boat is loud: the crew warns, and it can still help
  const w = S.world, p = w.player; if (p.depth < 3 || p.destroyed || p.noise < 0.3) return;
  for (const s of w.ships) if (s.listening && dist2d(s, p) < 1900) { S.say('tooloud', 'Too loud! He is listening', 'warn', 'Sonar', 35); return; }
}
export function stepStealth(S, dt) { stepLayer(S, dt); stepDecoys(S, dt); stepCare(S); }
