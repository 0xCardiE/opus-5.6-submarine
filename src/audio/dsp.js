// Small offline DSP kit. Sounds are baked once into Float32Arrays (pure JS, works in node too), then played by cheap buffer sources.
import { makeRng, TAU } from '../core/math.js';
export const SR = 32000;
export const buf = (sec, sr = SR) => new Float32Array(Math.ceil(sec * sr));
export const rng = (seed) => { const r = makeRng(seed); r.n = () => r() * 2 - 1; return r; };
export const ex = (t, tau) => Math.exp(-t / tau);
export const sat = (x, d = 1) => Math.tanh(x * d);
export const sweep = (a, b, t, tau) => b + (a - b) * Math.exp(-t / tau);           // exponential glide a -> b
export const ar = (t, a, d) => (t < a ? t / a : Math.exp(-(t - a) / d));            // linear attack, exponential decay
export const bell = (t, a, b, f = 0.2) => { if (t < a || t > b) return 0; const w = (b - a) * f; return Math.sin(Math.min(1, (t - a) / w, (b - t) / w) * Math.PI / 2) ** 2; };

export class LP1 { constructor(f) { this.y = 0; this.set(f); } set(f) { this.a = 1 - Math.exp(-TAU * f / SR); return this; } run(x) { return (this.y += this.a * (x - this.y)); } }
/** Zero-delay state variable filter (TPT form): safe under fast cutoff modulation. After run(): .lp .bp (unity peak) .hp */
export class SVF {
  constructor(f, q = 0.7) { this.s1 = this.s2 = 0; this.set(f, q); }
  set(f, q = this.q) {
    this.q = q; const g = Math.tan(Math.PI * Math.min(Math.max(f, 5), SR * 0.45) / SR), k = 1 / q;
    this.k = k; this.a1 = 1 / (1 + g * (g + k)); this.a2 = g * this.a1; this.a3 = g * this.a2; return this;
  }
  run(x) {
    const v3 = x - this.s2, v1 = this.a1 * this.s1 + this.a2 * v3, v2 = this.s2 + this.a2 * this.s1 + this.a3 * v3;
    this.s1 = 2 * v1 - this.s1; this.s2 = 2 * v2 - this.s2;
    this.lp = v2; this.bp = v1 * this.k; this.hp = x - this.bp - v2; return v2;
  }
}
/** Pink noise, Paul Kellet's economy filter (musicdsp.org, public domain). */
export const pinkGen = (r) => { let a = 0, b = 0, c = 0; return () => { const w = r.n(); a = 0.99765 * a + w * 0.099046; b = 0.963 * b + w * 0.2965164; c = 0.57 * c + w * 1.0526913; return (a + b + c + w * 0.1848) * 0.22; }; };
/** Slow random control signal, about -1..1, rate in Hz (cosine interpolated). */
export const drift = (r, hz) => { let a = r.n(), b = r.n(), p = 0; return () => { p += hz / SR; if (p >= 1) { p -= 1; a = b; b = r.n(); } return a + (b - a) * (0.5 - 0.5 * Math.cos(Math.PI * p)); }; };

/** Mix fn(t, i) into out, from second `at` for `dur` seconds. */
export function layer(out, at, dur, fn) {
  const o = Math.round(at * SR), n = Math.min(Math.round(dur * SR), out.length - o), fo = Math.min(n, 0.01 * SR);
  for (let i = Math.max(0, -o); i < n; i++) out[o + i] += fn(i / SR, i) * (i > n - fo ? (n - i) / fo : 1);
  return out;
}
/** Filtered noise with moving cutoff. f(t) -> Hz, env(t) -> gain, type lp|bp|hp */
export function noiseLayer(out, r, at, dur, type, f, q, env, src = r.n) {
  const s = new SVF(1000, q), mod = typeof f === 'function';
  if (!mod) s.set(f, q);
  return layer(out, at, dur, (t, i) => { if (mod && !(i & 15)) s.set(f(t), q); s.run(src()); return s[type] * env(t); });
}
/** Struck body: decaying partials [[freq, amp, decay]] */
export function modal(out, at, modes, gain = 1) {
  const o = Math.round(at * SR);
  for (const [f, a, d] of modes) {
    if (f > SR * 0.46) continue;
    const w = TAU * f / SR, g = Math.exp(-1 / (d * SR)), c = 2 * g * Math.cos(w), g2 = g * g, n = Math.min(out.length - o, Math.ceil(d * 7 * SR));
    let y1 = 0, y2 = -Math.sin(w) / g * a * gain; // y[-1] of a decaying sine that starts at 0
    for (let i = 0; i < n; i++) { const y = i ? c * y1 - g2 * y2 : 0; if (o + i >= 0) out[o + i] += y; y2 = i ? y1 : y2; y1 = y; }
  }
  return out;
}
/** Run an excitation signal through a bank of two-pole resonators [[freq, amp, decay]], add to out. */
export function resonate(out, exc, modes, gain = 1, at = 0) {
  const o = Math.round(at * SR), n = out.length - o, ne = exc.length;
  for (const [f, a, d] of modes) {
    const g = Math.exp(-1 / (d * SR)), c = 2 * g * Math.cos(TAU * f / SR), g2 = g * g, k = a * gain * Math.sin(TAU * f / SR); let y1 = 0, y2 = 0;
    for (let i = 0; i < n; i++) { const y = c * y1 - g2 * y2 + (i < ne ? exc[i] * k : 0); out[o + i] += y; y2 = y1; y1 = y; }
  }
  return out;
}
/** Metal under load: stick-slip impulses whose rate follows the strain, exciting body modes (after Farnell's creaking door practical). */
export function stickSlip(r, dur, rate, env, rough = 0.35) {
  const e = buf(dur); let next = 0;
  for (let i = 0; i < e.length; i++) {
    const t = i / SR;
    if (t >= next) { const k = env(t), a = k * r.range(0.6, 1), w = 3 + Math.floor(r() * 18); for (let j = 0; j < w && i + j < e.length; j++) e[i + j] += a * Math.sin(Math.PI * j / w); next = t + (1 / rate(t)) * (1 + rough * r.n()); }
    e[i] += r.n() * 0.012 * env(t);
  }
  return e;
}
/** DC block, normalise to `peak`, short edge fades. */
export function finish(b, peak = 1, fi = 0.0008, fo = 0.03) {
  let x1 = 0, y = 0, m = 0; const R = 1 - TAU * 14 / SR;
  for (let i = 0; i < b.length; i++) { const x = b[i]; y = x - x1 + R * y; x1 = x; b[i] = y; }
  const a = Math.max(1, fi * SR | 0), z = Math.max(1, Math.min(b.length / 2, fo * SR) | 0), n = b.length;
  for (let i = 0; i < a; i++) b[i] *= i / a;
  for (let i = 0; i < z; i++) b[n - 1 - i] *= i / z;
  for (let i = 0; i < n; i++) { const v = Math.abs(b[i]); if (v > m) m = v; }
  if (m > 0) for (let i = 0; i < n; i++) b[i] *= peak / m;
  return b;
}
/** Seamless loop: folds the last xf seconds over the start (equal power), normalises to an RMS level with a peak guard. */
export function loopify(b, xf = 0.4, rms = 0.2, tonal = false) { // tonal: both ends are in phase, so use a linear fold
  const x = Math.round(xf * SR), n = b.length - x, o = new Float32Array(n);
  for (let i = 0; i < n; i++) o[i] = b[i];
  for (let i = 0; i < x; i++) { const k = i / x; o[i] = tonal ? b[i] * k + b[n + i] * (1 - k) : b[i] * Math.sin(k * Math.PI / 2) + b[n + i] * Math.cos(k * Math.PI / 2); }
  let s = 0, m = 0, dc = 0; for (const v of o) dc += v; dc /= n;
  for (let i = 0; i < n; i++) { o[i] -= dc; s += o[i] * o[i]; m = Math.max(m, Math.abs(o[i])); }
  const g = Math.min(rms / Math.sqrt(s / n), 0.98 / m); for (let i = 0; i < n; i++) o[i] *= g;
  return o;
}
/** Generated impulse responses. Decaying noise with a fade-in and a low-pass that closes over the tail
 *  follows the idea of reverbGen (A. Espinasse, Apache-2.0) / Moorer 1979; hull variant adds plate modes and early slaps. */
export function impulse(sr, kind) {
  const hull = kind === 'hull', dur = hull ? 1.3 : 4.2, r = rng(hull ? 91 : 17), n = Math.floor(dur * sr), ch = [];
  for (let c = 0; c < 2; c++) {
    const o = new Float32Array(n), t60 = hull ? 0.95 : 3.8, fade = hull ? 0.002 : 0.045, f0 = hull ? 5200 : 4200, f1 = hull ? 700 : 320; let y = 0, y2 = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr, a = 1 - Math.exp(-TAU * f0 * Math.pow(f1 / f0, Math.min(1, t / t60)) / sr);
      y += a * (r.n() - y); y2 += a * (y - y2); o[i] = y2 * Math.min(1, t / fade) * Math.pow(10, -3 * t / t60);
    }
    if (hull) {
      for (const [t, g] of [[0.004, 0.5], [0.0071, -0.42], [0.0113, 0.33], [0.0167, -0.25], [0.023, 0.2], [0.031, 0.14]]) o[Math.floor((t + c * 0.0009) * sr)] += g * 0.35;
      for (const f of [148, 231, 317, 468, 702, 1130, 1690]) { const w = TAU * f * (1 + 0.012 * c) / sr, p = r() * TAU, d = 0.1 + 60 / f; for (let i = 0; i < n; i++) o[i] += 0.012 * Math.sin(w * i + p) * Math.exp(-i / sr / d) * Math.min(1, i / 60); }
    }
    for (let i = 0; i < 400; i++) o[n - 1 - i] *= i / 400;
    ch.push(o);
  }
  return ch;
}
