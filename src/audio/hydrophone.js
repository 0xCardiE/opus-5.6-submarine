// Propeller noise of nearby ships as heard through the hull / hydrophone: up to 5 voices.
// Cavitation hiss is broadband noise amplitude-modulated at blade rate and shaft rate (the signal that DEMON analysis looks for).
import { TAU, KN, clamp, wrapPi, dist2d, bearingTo, smoothstep } from '../core/math.js';
import { SHIP_TYPES } from '../core/shipdata.js';
import { glide } from './mixer.js';
const MAX = 5, ENV_SR = 8000, REVS = 4;

// One loop = REVS shaft revolutions in REVS seconds, so playbackRate = shaft revolutions per second.
function screwEnvelope(ctx, blades, sharp, twin, uneven) {
  const b = ctx.createBuffer(1, ENV_SR * REVS, ENV_SR), d = b.getChannelData(0), amp = [1, 0.62, 0.86, 0.7, 0.8];
  for (let i = 0; i < d.length; i++) {
    const rev = i / ENV_SR; let v = 0;
    for (let s = 0; s <= twin; s++) { const p = rev * blades * (s ? 1 + 1 / (blades * REVS) : 1) + s * 0.37, k = Math.floor(p) % blades; v += Math.pow(0.5 + 0.5 * Math.cos(TAU * p), sharp) * (1 - uneven + uneven * amp[(k + s) % 5]); }
    d[i] = v / (1 + 0.6 * twin);
  }
  return b;
}
const KINDS = { //          blades sharp twin uneven  rpm per knot  hiss f, q       hiss  thump  machinery
  heavy: { env: [4, 2.6, 0, 0.55], rpk: 8.5, f: 620, q: 0.55, hiss: 0.8, thump: 1.5 },   // slow single screw: chuff ... chuff
  big:   { env: [4, 1.7, 1, 0.35], rpk: 8.0, f: 760, q: 0.5, hiss: 0.9, thump: 1.3 },    // liners, carriers, battleships
  fast:  { env: [3, 1.5, 1, 0.34], rpk: 11, f: 1750, q: 0.5, hiss: 1.05, thump: 0.6 },    // destroyers, corvettes: quick bright swish; overhead a train on an iron bridge
};
const kindOf = (t) => (SHIP_TYPES[t]?.escort ? 'fast' : t === 'carrier' || t === 'liner' || t === 'battleship' ? 'big' : 'heavy');

class Screw {
  constructor(h, kind) {
    const c = h.m.ctx, K = this.K = KINDS[kind]; this.kind = kind; this.h = h; this.id = null; this.level = 0;
    const N = (n, set) => { Object.assign(n, set); return n; };
    this.noise = c.createBufferSource(); this.noise.buffer = h.m.bank.get('lWhite', 0); this.noise.loop = true;
    this.env = c.createBufferSource(); this.env.buffer = h.envs[kind] || (h.envs[kind] = screwEnvelope(c, ...K.env)); this.env.loop = true;
    this.bp = c.createBiquadFilter(); this.bp.type = 'bandpass'; this.bp.frequency.value = K.f; this.bp.Q.value = K.q;
    this.lo = c.createBiquadFilter(); this.lo.type = 'bandpass'; this.lo.frequency.value = 165; this.lo.Q.value = 0.9;
    this.amHi = c.createGain(); this.amHi.gain.value = kind === 'fast' ? 0.22 : 0.09; this.amLo = c.createGain(); this.amLo.gain.value = 0.05;
    this.gLo = c.createGain(); this.gLo.gain.value = K.thump * 4; this.gHi = c.createGain(); this.gHi.gain.value = K.hiss;
    this.steel = c.createBiquadFilter(); this.steel.type = 'bandpass'; this.steel.frequency.value = 385 + Math.random() * 60; this.steel.Q.value = 2.4; this.amSt = c.createGain(); this.amSt.gain.value = 0.12; this.steelG = c.createGain(); this.steelG.gain.value = 0; // our own plates answer to every blade when he is overhead
    this.air = c.createBiquadFilter(); this.air.type = 'lowpass'; this.air.frequency.value = 3000; this.out = c.createGain(); this.out.gain.value = 0; this.pan = c.createStereoPanner();
    this.noise.connect(this.bp).connect(this.amHi).connect(this.gHi).connect(this.air); this.noise.connect(this.lo).connect(this.amLo).connect(this.gLo).connect(this.air); this.noise.connect(this.steel).connect(this.amSt).connect(this.steelG).connect(this.air); this.env.connect(this.amSt.gain);
    this.env.connect(this.amHi.gain); this.env.connect(this.amLo.gain); this.air.connect(this.out).connect(this.pan).connect(h.m.hydro);
    this.noise.start(c.currentTime, Math.random() * 3); this.env.start(c.currentTime, Math.random() * 3);
  }
  set(level, rps, lp, pan, near = 0) { const n = this.h.m.now, K = this.K; this.level = level; glide(this.gLo.gain, K.thump * 4 * (1 + 4.2 * near), n, 0.3); glide(this.gHi.gain, K.hiss * (1 - 0.72 * near), n, 0.3); glide(this.bp.frequency, K.f * (1 - 0.45 * near), n, 0.4); glide(this.lo.frequency, 165 - 45 * near, n, 0.4); glide(this.steelG.gain, 2.4 * near, n, 0.3); glide(this.out.gain, level, n, 0.25); glide(this.env.playbackRate, clamp(rps, 0.2, 9), n, 0.5); glide(this.air.frequency, lp, n, 0.3); glide(this.pan.pan, pan, n, 0.08); }
  free() { for (const s of [this.noise, this.env]) { try { s.stop(); } catch { /* */ } } for (const n of [this.noise, this.env, this.bp, this.lo, this.amHi, this.amLo, this.gLo, this.gHi, this.steel, this.amSt, this.steelG, this.air, this.out, this.pan]) n.disconnect(); }
}
/** Loudness 0..~1.3 of a ship's screws at the player. */
export function screwLevel(s, p) {
  if (s.anchored || s.state === 'sunk' || s.state === 'dead') return 0;
  const kn = Math.abs(s.speed || 0) / KN; if (kn < 0.5) return 0;
  const fast = SHIP_TYPES[s.type]?.escort, r = Math.hypot(dist2d(s, p), (p.depth || 0) * 0.8), work = clamp(kn / (fast ? 20 : 9), 0.15, 1.35) ** 0.9;
  return work * (fast ? 1 : 0.8) * (s.state === 'sinking' ? 0.4 : 1) / (1 + (r / 330) ** 1.35) * (1 + 1.1 * (1 - smoothstep(25, 210, r))) * (1 - smoothstep(5500, 8000, r));
}
export class Hydrophone {
  constructor(m) { this.m = m; this.envs = {}; this.voices = []; this.list = []; }
  update(world, view, k) { // k = overall audibility (1 submerged, small on the bridge)
    const p = world?.player, L = this.list; L.length = 0;
    if (p && k > 0.001) for (const s of world.ships || []) { const a = screwLevel(s, p) * (p.belowLayer ? 0.45 : 1); if (a > 0.004) L.push({ s, a: a * (this.voices.some((v) => v.id === s.id) ? 1.15 : 1) }); }
    L.sort((a, b) => b.a - a.a); if (L.length > MAX) L.length = MAX;
    for (const v of this.voices) v.keep = false;
    for (const { s, a } of L) {
      let v = this.voices.find((x) => x.id === s.id);
      if (!v) { if (this.voices.length >= MAX + 2) continue; v = new Screw(this, kindOf(s.type)); v.id = s.id; this.voices.push(v); }
      const r = dist2d(s, p), rel = wrapPi(bearingTo(p, s) - (view?.bearing || 0)), kn = Math.abs(s.speed) / KN, near = 1 - smoothstep(20, 200, r);
      v.keep = true; v.quiet = 0;
      v.set(0.36 * (1 - Math.exp(-1.75 * a)) * (1 + 0.45 * near ** 2) * k, kn * v.K.rpk / 60, (p.belowLayer ? 0.45 : 1) * (700 + 9000 / (1 + (r / 600) ** 1.2)) * (Math.abs(rel) > 1.9 ? 0.75 : 1), Math.sin(rel) * 0.85 * (1 - 0.45 * near), near * (p.belowLayer ? 0.4 : 1));
    }
    for (let i = this.voices.length - 1; i >= 0; i--) { const v = this.voices[i]; if (v.keep) continue; v.set(0, 1, 900, 0); if (!v.quiet) v.quiet = this.m.now; else if (this.m.now - v.quiet > 2.5) { v.free(); this.voices.splice(i, 1); } }
  }
}
