// The sound bank: every effect and loop is a recipe (rng, variant) => Float32Array at SR. Baked lazily, a few ms each.
// Explosions follow the layer idea of Farnell, Designing Sound, practical 31 (shock front, blast, fireball, pressure wave).
import { TAU, clamp, lerp, smoothstep } from '../core/math.js';
import { SR, buf, rng, ex, sat, sweep, ar, bell, LP1, SVF, pinkGen, drift, layer, noiseLayer, modal, resonate, stickSlip, finish, loopify } from './dsp.js';

const plate = (r, f, n, a = 1, d = 0.5, spread = 1.62) => Array.from({ length: n }, (_, i) => [f * Math.pow(i + 1, spread * 0.72) * r.range(0.95, 1.06), a * Math.pow(0.8, i) * r.range(0.6, 1), d * Math.pow(0.84, i) * r.range(0.7, 1.2)]);
const HULL = [[61, 1, .5], [97, .9, .42], [152, .8, .34], [233, .62, .26], [341, .45, .2], [522, .3, .14], [811, .2, .1], [1290, .1, .06]];
const LOW = [[31, 1, .9], [47, 1, .8], [71, .8, .6], [104, .6, .45], [163, .35, .3], [251, .2, .2]];
const sub = (out, at, f0, f1, tau, dec, g, a = 0.004) => { let p = 0; return layer(out, at, dec * 6, (t) => { p += TAU * sweep(f0, f1, t, tau) / SR; return g * Math.sin(p) * ar(t, a, dec); }); };
const crackle = (out, r, at, dur, rate, f, g, env) => { const e = buf(dur); let t = 0; while (t < dur) { t += -Math.log(1 - r()) / rate; const i = t * SR | 0; if (i < e.length) e[i] = r.n() * env(t) * (0.3 + r() ** 3); } const s = new SVF(f, 0.9); return layer(out, at, dur, (t, i) => { s.run(e[i]); return s.bp * g * 14; }); };
const shape = (o, d) => { let m = 0; for (const v of o) m = Math.max(m, Math.abs(v)); for (let i = 0; i < o.length; i++) o[i] = Math.tanh(o[i] / m * d); return o; };

function boom(r, { dur, size = 1, crack = 1, bright = 5000, dark = 110, fire = 0.8, dec = 0.35, drive = 2.2, debris = 0 }) {
  const o = buf(dur), pk = pinkGen(r), dr = drift(r, 11), dr2 = drift(r, 3.1);
  noiseLayer(o, r, 0, 0.05, 'hp', 1400, 0.7, (t) => crack * 1.3 * ex(t, 0.006));                                        // shock front
  layer(o, 0, 0.03, (t) => crack * 1.4 * Math.sin(Math.PI * Math.min(1, t / 0.007)) * (t < 0.007 ? 1 : 0) - crack * 0.6 * bell(t, 0.007, 0.022, 0.5)); // N-wave
  noiseLayer(o, r, 0, dur, 'lp', (t) => sweep(bright, dark, t, 0.11 * size), 0.8, (t) => 1.5 * ar(t, 0.002, dec));       // blast
  sub(o, 0, 95 / size, 27, 0.13 * size, 0.42 * size, 1.15);                                                              // pressure wave
  noiseLayer(o, r, 0.02, dur - 0.02, 'lp', (t) => sweep(700, 90, t, 0.5 * size) * (1 + 0.45 * dr()), 1.1, (t) => fire * 2.2 * ar(t, 0.09, 0.55 * size) * (0.75 + 0.35 * dr2()), pk); // fireball roll
  noiseLayer(o, r, 0, dur, 'bp', (t) => sweep(820, 240, t, 0.25 * size) * (1 + 0.3 * dr()), 0.7, (t) => 1.5 * ar(t, 0.004, 0.24 * size));  // mid-range body: keeps the boom audible on small speakers
  shape(o, drive); layer(o, dur * 0.7, dur * 0.3, (() => { let i = Math.round(dur * 0.7 * SR); return (t) => { const v = o[i++]; return -v * (1 - Math.cos(Math.PI * t / (dur * 0.3))) / 2; }; })());
  if (debris) crackle(o, r, 0.25, dur - 0.3, 60, 1500, debris, (t) => ex(t, dur * 0.28) * smoothstep(0, 0.3, t));
  return o;
}

export const RECIPES = {
  // ---------- explosions ----------
  explosion: { n: 2, g: (r) => finish(boom(r, { dur: 4.2, size: 1.3, debris: 0.12 }), 1, 0.0003, 0.8) },
  bigExplosion: { n: 1, g: (r) => { const o = buf(6.5), a = boom(r, { dur: 5, size: 1.8, bright: 3500, dec: 0.6, drive: 2.8 }), b = boom(r, { dur: 4, size: 1.4, crack: 0.5, dec: 0.5 }), c = boom(r, { dur: 3.5, size: 1.5, crack: 0.2, bright: 2000, dec: 0.6 });
    for (const [x, t, g] of [[a, 0, 1], [b, 0.38, 0.6], [c, 1.05, 0.5]]) layer(o, t, x.length / SR, (_, i) => x[i] * g); crackle(o, r, 0.6, 5.5, 90, 1200, 0.12, (t) => ex(t, 1.6)); return finish(shape(o, 1.3), 1, 0.0003, 1.2); } },
  // torpedo hit: warhead, then the reflected/gas bubble boom, plate tearing, water column falling back
  torpedoHit: { n: 2, g: (r) => { const o = buf(6), a = boom(r, { dur: 3.6, size: 1.7, crack: 0.9, bright: 2600, dec: 0.5, drive: 2.6 }), b = boom(r, { dur: 3.4, size: 1.9, crack: 0.25, bright: 1100, dec: 0.6 });
    layer(o, 0, 3.6, (_, i) => a[i]); layer(o, 0.21 + r() * 0.08, 3.4, (_, i) => b[i] * 0.85);
    resonate(o, stickSlip(r, 1.4, (t) => 60 - 25 * t, (t) => bell(t, 0, 1.4, 0.3)), HULL, 0.05, 0.35);
    noiseLayer(o, r, 0.7, 5, 'bp', (t) => sweep(900, 2400, t, 1.2), 0.5, (t) => 0.32 * bell(t, 0, 5, 0.45) * ex(t, 1.7)); return finish(o, 1, 0.0005, 1); } },
  // depth charge: pistol click, detonation, gas-bubble pulse, water rushing back
  dcClick: { n: 3, g: (r) => { const o = buf(0.22); noiseLayer(o, r, 0, 0.02, 'bp', 3200, 1.2, (t) => ex(t, 0.0018)); modal(o, 0, plate(r, 1450, 5, 0.5, 0.03)); modal(o, 0.011, plate(r, 2100, 4, 0.3, 0.02)); return finish(o); } },
  dcNear: { n: 3, g: (r) => { const o = buf(5.5), a = boom(r, { dur: 4, size: 2.1, crack: 1.2, bright: 5200, dark: 70, dec: 0.42, drive: 3.4 });
    layer(o, 0, 4, (_, i) => a[i]); const T = 0.52 + r() * 0.14; sub(o, T, 46, 24, 0.2, 0.32, 0.55, 0.05); noiseLayer(o, r, T, 1.6, 'lp', (t) => sweep(420, 70, t, 0.3), 1, (t) => 1.1 * ar(t, 0.05, 0.3));
    noiseLayer(o, r, 0.12, 5.2, 'bp', (t) => 300 + 500 * bell(t, 0, 5, 0.4), 0.6, (t) => 0.42 * bell(t, 0, 5.2, 0.35) * ex(t, 1.5), pinkGen(r));
    resonate(o, stickSlip(r, 1.2, () => 38, (t) => ex(t, 0.4)), HULL, 0.03, 0.05); return finish(o, 1, 0.0004, 1); } },
  dcFar: { n: 3, g: (r) => { const o = buf(5.5), pk = pinkGen(r), d = drift(r, 5);
    for (const [t0, g] of [[0, 1], [0.17 + r() * 0.1, 0.5], [0.55 + r() * 0.1, 0.45], [0.95 + r() * 0.25, 0.25]]) { sub(o, t0, 62, 29, 0.25, 0.4, g, 0.02); noiseLayer(o, r, t0, 2.6, 'lp', (t) => sweep(600, 80, t, 0.25), 0.9, (t) => g * 1.6 * ar(t, 0.012, 0.35)); }
    noiseLayer(o, r, 0.1, 5.4, 'lp', (t) => sweep(260, 60, t, 1.2), 0.8, (t) => 1.3 * ar(t, 0.3, 1.3) * (0.8 + 0.4 * d()), pk); return finish(shape(o, 1.4), 1, 0.002, 1.2); } },
  pressureWave: { n: 2, g: (r) => { const o = buf(3); sub(o, 0, 34, 21, 0.5, 0.6, 1, 0.12); sub(o, 0.45, 29, 19, 0.5, 0.45, 0.6, 0.15); noiseLayer(o, r, 0, 3, 'lp', (t) => sweep(210, 45, t, 0.7), 1.2, (t) => 1.6 * ar(t, 0.1, 0.55)); return finish(o, 1, 0.01, 0.6); } },
  rattle: { n: 3, g: (r) => { const o = buf(1.9); let t = 0.02; while (t < 1.5) { const k = ex(t, 0.45); modal(o, t, plate(r, r.pick([480, 730, 1150, 1700, 2600, 3300]) * r.range(0.93, 1.07), 4, k * r.range(0.25, 1), r.range(0.02, 0.09))); t += r.range(0.012, 0.05) * (1 + t * 2.2); } return finish(o, 1, 0.001, 0.3); } },
  glass: { n: 3, g: (r) => { const o = buf(1.3); noiseLayer(o, r, 0, 0.09, 'hp', 3800, 0.7, (t) => 0.7 * ex(t, 0.012)); for (let i = 0; i < 26; i++) { const t = r() ** 2 * 0.8; modal(o, t, [[r.range(2600, 7800), 0.4 * ex(t, 0.35) * r(), r.range(0.02, 0.12)], [r.range(4200, 11000), 0.3 * ex(t, 0.35) * r(), r.range(0.02, 0.07)]]); } return finish(o, 1, 0.0005, 0.2); } },
  // ---------- guns ----------
  deckGun: { n: 2, g: (r) => { const o = buf(4.2), a = boom(r, { dur: 3.2, size: 1.05, crack: 2.2, bright: 9000, dark: 130, fire: 0.3, dec: 0.12, drive: 3.4 });
    layer(o, 0, 3.2, (_, i) => a[i]); modal(o, 0.012, plate(r, 210, 9, 0.12, 0.3)); modal(o, 0.16, plate(r, 135, 6, 0.1, 0.12)); // barrel ring, recoil slam
    for (const [t0, g, f] of [[0.42, 0.2, 900], [0.81, 0.13, 600], [1.37, 0.085, 420], [2.05, 0.05, 300]]) noiseLayer(o, r, t0, 2, 'lp', f, 0.7, (t) => g * 2.6 * ar(t, 0.035, 0.3)); return finish(o, 1, 0.0002, 0.8); } },
  farGun: { n: 3, g: (r) => { const o = buf(3), dr = drift(r, 7); sub(o, 0, 88, 40, 0.1, 0.16, 1, 0.006); noiseLayer(o, r, 0, 1.2, 'lp', (t) => sweep(1500, 160, t, 0.06), 0.8, (t) => 1.4 * ar(t, 0.004, 0.13)); noiseLayer(o, r, 0.05, 2.9, 'lp', (t) => sweep(480, 110, t, 0.8), 0.8, (t) => 0.75 * ar(t, 0.07, 0.6) * (0.75 + 0.5 * dr()), pinkGen(r)); return finish(o, 1, 0.001, 0.8); } },
  mg: { n: 4, g: (r) => { const o = buf(0.5); noiseLayer(o, r, 0, 0.5, 'lp', (t) => sweep(5200, 380, t, 0.02), 0.8, (t) => ar(t, 0.0006, 0.035)); sub(o, 0, 170, 85, 0.03, 0.04, 0.7); return finish(shape(o, 1.8), 1, 0.0003, 0.1); } },
  casing: { n: 2, g: (r) => { const o = buf(2.2); for (const [t, g] of [[0, 1], [0.31, 0.6], [0.52, 0.42], [0.65, 0.28], [0.74, 0.2], [0.8, 0.14], [0.85, 0.1]]) { modal(o, t, [[612, .5, .32], [1034, .7, .4], [1688, .6, .3], [2467, .45, .22], [3810, .3, .12], [5230, .2, .07]].map(([f, a, d]) => [f * r.range(0.99, 1.012), a * r.range(0.6, 1), d]), g); noiseLayer(o, r, t, 0.02, 'bp', 2600, 0.8, (x) => g * 0.8 * ex(x, 0.003)); } noiseLayer(o, r, 0.9, 1, 'bp', 1900, 3, (t) => 0.08 * bell(t, 0, 0.9) * (0.5 + 0.5 * Math.sin(t * 95))); return finish(o, 1, 0.0005, 0.3); } },
  reload: { n: 1, g: (r) => { const o = buf(1.7); clunk(o, r, 0.03, 260, 0.8); noiseLayer(o, r, 0.22, 0.42, 'bp', (t) => 700 + 1500 * t, 2.2, (t) => 0.22 * bell(t, 0, 0.42)); clunk(o, r, 0.66, 170, 1); clunk(o, r, 1.02, 330, 0.75); clunk(o, r, 1.11, 480, 0.55); return finish(o, 1, 0.001, 0.2); } },
  whistle: { n: 2, g: (r) => { const o = buf(1.5), s = new SVF(2000, 18), w = drift(r, 9); let p = 0; layer(o, 0, 1.5, (t, i) => { const f = lerp(2350, 760, smoothstep(0.1, 1.5, t)) * (1 + 0.012 * w()); if (!(i & 7)) s.set(f, 14); s.run(r.n()); p += TAU * f / SR; return (s.bp * 2.2 + 0.28 * Math.sin(p)) * Math.pow(t / 1.5, 1.8); }); return finish(o, 1, 0.05, 0.025); } },
  // ---------- water ----------
  splash: { n: 3, g: (r) => { const o = buf(1.9), d = drift(r, 24); sub(o, 0, 130, 55, 0.05, 0.07, 0.7); noiseLayer(o, r, 0, 1.9, 'bp', (t) => 700 + 1500 * smoothstep(0, 0.5, t), 0.45, (t) => ar(t, 0.02, 0.3) * (0.8 + 0.3 * d())); crackle(o, r, 0.25, 1.5, 130, 2300, 0.28, (t) => ex(t, 0.4)); return finish(o, 1, 0.001, 0.4); } },
  bigSplash: { n: 2, g: (r) => { const o = buf(4), d = drift(r, 13); sub(o, 0, 80, 36, 0.12, 0.2, 1); noiseLayer(o, r, 0, 4, 'bp', (t) => 380 + 1500 * smoothstep(0, 1.2, t), 0.4, (t) => (ar(t, 0.03, 0.3) + 0.55 * bell(t, 0.35, 3.8, 0.4) * ex(t, 1.3)) * (0.8 + 0.35 * d())); crackle(o, r, 0.6, 3.2, 160, 2100, 0.2, (t) => bell(t, 0, 3.2, 0.3) * ex(t, 1)); return finish(o, 1, 0.001, 0.8); } },
  slap: { n: 5, g: (r, v) => { const o = buf(1.5), k = 0.8 + 0.12 * v; sub(o, 0, 105 * k, 48, 0.05, 0.09, 0.9, 0.012); noiseLayer(o, r, 0, 1.5, 'bp', (t) => sweep(420 * k, 1500, t, 0.4), 0.5, (t) => ar(t, 0.045, 0.24)); crackle(o, r, 0.1, 1.2, 100, 1900, 0.2, (t) => ex(t, 0.35)); return finish(o, 1, 0.004, 0.4); } },
  drip: { n: 5, g: (r, v) => { const o = buf(0.5), f = 620 + v * 170; let p = 0; layer(o, 0, 0.4, (t) => { p += TAU * (f + 900 * Math.max(0, t - 0.006) * 6 * ex(t, 0.05)) / SR; return Math.sin(p) * ar(t, 0.002, 0.028); }); noiseLayer(o, r, 0, 0.01, 'hp', 3000, 0.7, (t) => 0.25 * ex(t, 0.002)); if (v & 1) { let q = 0; layer(o, 0.09, 0.2, (t) => { q += TAU * (f * 1.5 + 2500 * t) / SR; return 0.35 * Math.sin(q) * ar(t, 0.002, 0.018); }); } return finish(o, 1, 0.0005, 0.1); } },
  lensWater: { n: 2, g: (r) => { const o = buf(2.6), d = drift(r, 17); noiseLayer(o, r, 0, 2.6, 'bp', (t) => sweep(700, 2600, t, 0.4), 0.7, (t) => ar(t, 0.05, 0.5) * (0.7 + 0.5 * d())); for (let i = 0; i < 34; i++) { const t = 0.15 + r() * 2.1, f = r.range(700, 2400); let p = 0; layer(o, t, 0.06, (x) => { p += TAU * f * (1 + 7 * x) / SR; return 0.35 * ex(t, 1.1) * Math.sin(p) * ar(x, 0.003, 0.014); }); } return finish(o, 1, 0.01, 0.5); } },
  bubbles: { n: 2, g: (r) => { const o = buf(4.5); for (let i = 0; i < 210; i++) { const t = r() ** 1.5 * 4.1, f = r.range(140, 900) * (1 - 0.1 * t); let p = 0; layer(o, t, 0.16, (x) => { p += TAU * f * (1 + 3 * x) / SR; return ex(t, 1.8) * r2(i) * Math.sin(p) * ar(x, 0.006, 0.03); }); } noiseLayer(o, r, 0, 4.5, 'lp', 520, 0.8, (t) => 0.8 * ex(t, 1.1) * smoothstep(0, 0.1, t)); return finish(o, 1, 0.01, 0.8); } },
  // ---------- boat machinery ----------
  tubeLaunch: { n: 2, g: (r) => { const o = buf(3.2), d = drift(r, 21); clunk(o, r, 0, 190, 0.5); noiseLayer(o, r, 0.05, 1.5, 'bp', (t) => sweep(2600, 520, t, 0.22), 0.55, (t) => 1.3 * ar(t, 0.02, 0.26)); sub(o, 0.07, 84, 31, 0.12, 0.26, 1.5, 0.01); noiseLayer(o, r, 0.07, 1.2, 'lp', (t) => sweep(700, 90, t, 0.12), 0.9, (t) => 1.6 * ar(t, 0.008, 0.18));
    noiseLayer(o, r, 0.45, 2.7, 'lp', (t) => 480 + 260 * d(), 2.4, (t) => 0.55 * bell(t, 0, 2.7, 0.3) * ex(t, 0.9)); clunk(o, r, 1.5, 145, 0.45); return finish(shape(o, 1.3), 1, 0.001, 0.6); } },
  ballastBlow: { n: 1, g: (r) => { const o = buf(6.5), d = drift(r, 9), d2 = drift(r, 31), e = (t) => smoothstep(0, 0.25, t) * (1 - smoothstep(3.6, 6.4, t)); clunk(o, r, 0, 520, 0.35); noiseLayer(o, r, 0.05, 6.4, 'bp', (t) => 1500 + 500 * d(), 0.45, (t) => 0.55 * e(t)); noiseLayer(o, r, 0.05, 6.4, 'lp', (t) => 300 + 60 * t, 1.6, (t) => 1.5 * e(t) * (0.7 + 0.5 * d2())); return finish(o, 1, 0.01, 0.8); } },
  vent: { n: 1, g: (r) => { const o = buf(5.5), d = drift(r, 13), d2 = drift(r, 5); clunk(o, r, 0, 240, 0.6); clunk(o, r, 0.22, 200, 0.5); noiseLayer(o, r, 0.1, 5.4, 'bp', (t) => sweep(1500, 420, t, 1.6) * (1 + 0.15 * d2()), 0.6, (t) => 0.9 * smoothstep(0, 0.2, t) * ex(t, 1.6)); noiseLayer(o, r, 0.8, 4.7, 'lp', (t) => 330 + 170 * d(), 3, (t) => 0.8 * bell(t, 0, 4.7, 0.35) * (0.7 + 0.5 * d())); return finish(o, 1, 0.002, 1); } },
  alarmBell: { n: 1, g: (r) => { const o = buf(3.6); for (let t = 0, i = 0; t < 2.5; t += 1 / 13.5, i++) modal(o, t + r.n() * 0.002, [[842, .5, .24], [1716, 1, .34], [2511, .75, .22], [3604, .5, .13], [5190, .25, .07]], (i ? 0.55 : 1) * r.range(0.85, 1)); return finish(shape(o, 1.1), 1, 0.001, 0.4); } },
  klaxon: { n: 1, g: (r) => { const o = buf(3.4), h1 = new SVF(980, 2.6), h2 = new SVF(1900, 3), h3 = new SVF(430, 1.4); let p = 0; const f = (t) => { const u = t % 1.6; return u < 0.22 ? lerp(120, 385, smoothstep(0, 0.22, u)) : u < 0.95 ? 385 + 9 * Math.sin(u * 40) : lerp(385, 105, smoothstep(0.95, 1.45, u)); };
    layer(o, 0, 3.2, (t) => { const u = t % 1.6; p = (p + f(t) / SR) % 1; const x = Math.exp(-p * 9) * 2 - 0.3 + (p > 0.5 ? 0.25 : 0); h1.run(x); h2.run(x); h3.run(x); return Math.tanh((h1.bp * 1.5 + h2.bp * 0.8 + h3.bp * 0.8) * 1.6) * smoothstep(0, 0.05, u) * (1 - smoothstep(1.2, 1.5, u)); }); return finish(o, 1, 0.004, 0.2); } },
  telegraph: { n: 1, g: (r) => { const o = buf(2.4); for (let i = 0; i < 5; i++) modal(o, i * 0.045, plate(r, 900, 4, 0.12, 0.02)); for (const [t, g] of [[0.27, 1], [0.49, 0.85]]) modal(o, t, [[1244, 1, .5], [2510, .5, .34], [3390, .45, .24], [4980, .25, .12], [622, .15, .3]], g); return finish(o, 1, 0.001, 0.4); } },
  lever: { n: 3, g: (r) => { const o = buf(0.5); clunk(o, r, 0, 420, 0.8); clunk(o, r, 0.08, 310, 0.6); return finish(o, 1, 0.0005, 0.1); } },
  valve: { n: 3, g: (r, v) => { const o = buf(1.5), T = 0.9 + 0.15 * v, e = stickSlip(r, T, (t) => 330 + 210 * Math.sin(t * (4 + v)) + 60 * t, (t) => bell(t, 0, T, 0.3) * (0.6 + 0.4 * Math.sin(t * 9)), 0.06); resonate(o, e, [[1180, 1, .012], [1870, .9, .01], [2720, .5, .008], [430, .4, .02]], 1); return finish(o, 1, 0.02, 0.2); } },
  clank: { n: 4, g: (r, v) => { const o = buf(1.6); modal(o, 0, plate(r, 190 + v * 95, 8, 1, 0.28)); noiseLayer(o, r, 0, 0.02, 'bp', 1800, 0.8, (t) => 0.6 * ex(t, 0.004)); if (v & 1) modal(o, 0.19, plate(r, 240 + v * 80, 6, 0.4, 0.2)); return finish(o, 1, 0.0005, 0.4); } },
  loaded: { n: 1, g: (r) => { const o = buf(1.8); noiseLayer(o, r, 0, 0.7, 'bp', (t) => 320 + 200 * t, 2, (t) => 0.4 * bell(t, 0, 0.7)); clunk(o, r, 0.68, 120, 1.1); clunk(o, r, 1.0, 260, 0.6); noiseLayer(o, r, 1.12, 0.5, 'hp', 2500, 0.7, (t) => 0.14 * ar(t, 0.01, 0.1)); return finish(o, 1, 0.005, 0.3); } },
  thunk: { n: 1, g: (r) => { const o = buf(0.7); clunk(o, r, 0, 130, 1); return finish(o, 1, 0.0005, 0.2); } },
  // ---------- hull ----------
  creak: { n: 6, g: (r, v) => { const T = 0.5 + r() * 1.1, o = buf(T + 0.7), up = v & 1 ? 1 : -1, f0 = r.range(34, 90); resonate(o, stickSlip(r, T, (t) => Math.max(9, f0 + up * 45 * (t / T) + 12 * Math.sin(t * 7)), (t) => bell(t, 0, T, 0.35)), HULL.map(([f, a, d]) => [f * r.range(1.4, 2.3), a, d * 0.45])); return finish(o, 1, 0.01, 0.4); } },
  groan: { n: 5, g: (r, v) => groan(r, 2.2 + r() * 1.6, 1, v) },
  deepGroan: { n: 4, g: (r, v) => groan(r, 4.5 + r() * 2.2, 0.52, v) },
  hullPing: { n: 3, g: (r) => { const o = buf(2.2); modal(o, 0, plate(r, r.range(310, 520), 9, 1, 0.55, 1.45)); noiseLayer(o, r, 0, 0.02, 'hp', 1500, 0.7, (t) => 1.2 * ex(t, 0.002)); sub(o, 0, 110, 52, 0.04, 0.1, 0.9); return finish(o, 1, 0.0003, 0.6); } }, // rivet / frame letting go
  dudClank: { n: 1, g: (r) => { const o = buf(2.8); modal(o, 0, plate(r, 118, 12, 1, 0.75, 1.5)); noiseLayer(o, r, 0, 0.05, 'bp', 1300, 0.7, (t) => 1.2 * ex(t, 0.006)); sub(o, 0, 75, 46, 0.05, 0.12, 0.9); modal(o, 0.24, plate(r, 151, 8, 0.25, 0.4)); return finish(o, 1, 0.0005, 0.8); } },
  metalHit: { n: 3, g: (r) => { const o = buf(2.4), a = boom(r, { dur: 1.6, size: 0.7, crack: 1.4, bright: 6000, dec: 0.12, fire: 0.35 }); layer(o, 0, 1.6, (_, i) => a[i] * 0.9); modal(o, 0.004, plate(r, 172, 12, 0.5, 0.42, 1.5)); crackle(o, r, 0.08, 1.3, 40, 3000, 0.35, (t) => ex(t, 0.3)); return finish(o, 1, 0.0003, 0.6); } },
  crunch: { n: 3, g: (r) => { const o = buf(3.2); for (let i = 0; i < 9; i++) { const t = r() ** 1.4 * 1.7; modal(o, t, plate(r, r.range(70, 210), 8, r.range(0.2, 0.7), 0.25, 1.4)); noiseLayer(o, r, t, 0.3, 'lp', r.range(500, 2200), 0.8, (x) => 0.9 * ex(x, 0.05) * r2(i)); } resonate(o, stickSlip(r, 2.2, (t) => 75 - 20 * t, (t) => bell(t, 0, 2.2, 0.2), 0.6), HULL, 0.22, 0.05); sub(o, 0, 70, 30, 0.15, 0.35, 1); return finish(shape(o, 1.8), 1, 0.001, 0.7); } },
  scrape: { n: 1, g: (r) => { const o = buf(3.6), d = drift(r, 6); resonate(o, stickSlip(r, 3.2, (t) => 46 + 24 * Math.sin(t * 3), (t) => bell(t, 0, 3.2, 0.2), 0.8), HULL, 0.5); noiseLayer(o, r, 0, 3.3, 'lp', (t) => 420 + 160 * d(), 1.2, (t) => 1.5 * bell(t, 0, 3.3, 0.2) * (0.6 + 0.5 * d()), pinkGen(r)); return finish(o, 1, 0.01, 0.5); } },
  // a ship dying, heard through the water: bulkheads give way one after another, long moans, air escaping
  breakup: { n: 2, g: (r) => { const o = buf(11), d = drift(r, 4); for (let i = 0; i < 7; i++) { const t = 0.2 + i * 1.25 + r() * 0.7, g = r.range(0.45, 1) * ex(t, 9); sub(o, t, 70, 31, 0.1, 0.22, g); noiseLayer(o, r, t, 1.2, 'lp', (x) => sweep(1100, 120, x, 0.09), 0.9, (x) => g * 1.6 * ar(x, 0.005, 0.16)); modal(o, t + 0.03, plate(r, r.range(62, 130), 7, g * 0.35, 0.5, 1.4)); }
    for (const [t, k, s] of [[0.7, 0.8, 0.6], [3.4, 1, 0.45], [6.6, 0.8, 0.38]]) { const g = groan(r, 3.6, s, 1); layer(o, t, g.length / SR, (_, i) => g[i] * 0.75 * k); }
    noiseLayer(o, r, 0, 11, 'lp', (t) => 260 + 110 * d(), 1, (t) => 0.7 * bell(t, 0, 11, 0.2) * (0.7 + 0.4 * d()), pinkGen(r)); return finish(shape(o, 1.3), 1, 0.01, 2); } },
  collapse: { n: 1, g: (r) => { const o = buf(10.5), put = (b, t, g) => layer(o, t, b.length / SR, (_, i) => b[i] * g);
    put(groan(r, 3.4, 0.8, 0), 0, 0.5); put(groan(r, 3.2, 0.55, 1), 1.3, 0.75); for (let i = 0; i < 26; i++) { const t = 3.3 * (1 - (1 - i / 26) ** 1.7); modal(o, t, plate(r, r.range(150, 600), 6, 0.1 + 0.4 * (t / 3.3), 0.25)); }
    noiseLayer(o, r, 1.6, 2, 'bp', (t) => 500 + 600 * t, 0.6, (t) => 0.7 * (t / 2) ** 2);
    const b = boom(r, { dur: 5, size: 2.4, crack: 1.2, bright: 4200, dark: 60, dec: 0.75, drive: 3.6 }); put(b, 3.45, 2); put(boom(r, { dur: 3, size: 1.8, crack: 0.3, dec: 0.5 }), 3.9, 1); noiseLayer(o, r, 3.6, 6.8, 'lp', (t) => sweep(1900, 130, t, 1.5), 0.7, (t) => 1.1 * ar(t, 0.25, 1.7)); put(groan(r, 3.5, 0.32, 0), 5.8, 0.6);
    return finish(o, 1, 0.01, 2); } },
  // ---------- sonar ----------
  ping: { n: 2, g: (r, v) => { const o = buf(3.6), f = 1420, w = drift(r, 6); let p = 0, q = 0; layer(o, 0, 3.6, (t) => { const c = f * (1 + 0.006 * ex(t, 0.05)); p += TAU * c / SR; q += TAU * (c * 1.0045) / SR; const e = t < 0.004 ? t / 0.004 : t < 0.11 ? 1 : 0.62 * ex(t - 0.11, 0.09) + 0.3 * ex(t - 0.11, 0.62) + 0.08 * ex(t - 0.11, 1.4); return e * (0.72 * Math.sin(p) + 0.28 * Math.sin(q + v) + 0.05 * Math.sin(2 * p)) * (1 + (t > 0.11 ? 0.18 : 0) * w()); }); return finish(o, 1, 0.003, 0.8); } },
  tink: { n: 2, g: (r) => { const o = buf(2); modal(o, 0, [[1420, .5, .22], [2130, .55, .3], [2874, 1, .26], [3985, .5, .16], [5560, .3, .08], [712, .3, .2]].map(([f, a, d]) => [f * r.range(0.995, 1.005), a, d])); noiseLayer(o, r, 0, 0.01, 'hp', 2500, 0.7, (t) => 0.6 * ex(t, 0.0015)); return finish(o, 1, 0.0005, 0.5); } },
  // ---------- small interface sounds ----------
  uiClick: { n: 2, g: (r) => { const o = buf(0.12); modal(o, 0, [[1750, .6, .008], [3100, .4, .005], [520, .6, .014]]); noiseLayer(o, r, 0, 0.01, 'hp', 2500, 0.7, (t) => 0.4 * ex(t, 0.001)); return finish(o, 1, 0.0003, 0.03); } },
  squelch: { n: 2, g: (r) => { const o = buf(0.24), c = drift(r, 90); noiseLayer(o, r, 0, 0.17, 'bp', 1750, 0.9, (t) => 0.55 * bell(t, 0, 0.17, 0.12) * (0.8 + 0.4 * c())); modal(o, 0, [[620, .8, .006], [1500, .5, .004]]); modal(o, 0.165, [[540, .8, .007], [1300, .5, .004]]); return finish(o, 1, 0.0005, 0.03); } },
  flare: { n: 1, g: (r) => { const o = buf(3), d = drift(r, 28); noiseLayer(o, r, 0, 0.5, 'lp', (t) => sweep(2600, 260, t, 0.04), 0.8, (t) => ar(t, 0.001, 0.06)); noiseLayer(o, r, 0.08, 2.9, 'bp', 3300, 0.7, (t) => 0.16 * ar(t, 0.1, 0.9) * (0.7 + 0.5 * d())); return finish(o, 1, 0.0005, 0.9); } },

  // ================= loops (RMS normalised) =================
  lWhite: { loop: 1, g: (r) => loopify(layer(buf(4.4), 0, 4.4, () => r.n()), 0.4, 0.3) },
  lPink: { loop: 1, g: (r) => { const p = pinkGen(r); return loopify(layer(buf(6.4), 0, 6.4, () => p()), 0.4, 0.22); } },
  lSea: { loop: 1, g: (r) => { const o = buf(13), p = pinkGen(r); for (const [hz, f, g] of [[0.16, 420, 1], [0.23, 900, 0.6], [0.37, 2100, 0.28]]) { const d = drift(r, hz * 2); noiseLayer(o, r, 0, 13, 'bp', f, 0.5, () => { const x = clamp(0.5 + 0.7 * d()); return g * (0.25 + x * x); }, p); } return loopify(o, 1.2, 0.16); } },
  lWash: { loop: 1, g: (r) => { const o = buf(7), a = drift(r, 3), b = drift(r, 8); noiseLayer(o, r, 0, 7, 'bp', (t) => 1100 + 420 * a(), 0.4, () => 0.8 + 0.3 * b()); noiseLayer(o, r, 0, 7, 'lp', 330, 0.8, () => 1.1 + 0.5 * a()); crackle(o, r, 0, 7, 220, 2600, 0.25, () => 1); return loopify(o, 0.8, 0.16); } },
  // four-stroke six-cylinder diesel at 470 rpm: 23.5 firings per second, uneven cylinders, knock, exhaust pipe resonance, valve gear
  lDiesel: { loop: 1, g: (r) => { const cyc = 60 / 470 * 2, N = 16, o = buf(cyc * N + 0.25), e = buf(cyc * N + 0.25), cyl = [1, .82, .93, .74, 1.05, .86];
    for (let c = -1; c <= N; c++) for (let k = 0; k < 6; k++) { const t = c * cyc + k * cyc / 6 + r.n() * 0.0009, g = cyl[k] * r.range(0.86, 1.1); if (t < 0) continue; layer(e, t, 0.05, (x) => g * (1.6 * Math.sin(TAU * 62 * x) * ar(x, 0.002, 0.011) + r.n() * 0.5 * ar(x, 0.001, 0.006))); modal(o, t, [[1130 + 40 * k, .05 * g, .007], [2240, .03 * g, .005], [365, .07 * g, .014]]); modal(o, t + cyc / 13, plate(r, 1700, 3, 0.012, 0.006)); }
    resonate(o, e, [[47, .4, .045], [94, 1, .035], [141, 1, .026], [223, .8, .018], [390, .6, .012], [720, .3, .007]], 1); noiseLayer(o, r, 0, o.length / SR, 'lp', 420, 0.7, () => 0.05); return loopify(shape(o, 1.5), o.length / SR - cyc * N, 0.2, true); } },
  // electric motors: commutator and gear whine over slot hum (harmonic loop, whole periods in 4 s)
  lMotor: { loop: 1, g: (r) => { const o = buf(4.5), H = [[55, .5], [110, .8], [165, .3], [220, .5], [330, .22], [440, .35], [660, .28], [662, .2], [880, .2], [1320, .13], [1326, .1], [1980, .05], [2640, .03]], a = drift(r, 2), ph = H.map(() => r() * TAU); layer(o, 0, 4.5, (t) => { let s = 0; for (let k = 0; k < H.length; k++) s += H[k][1] * Math.sin(TAU * H[k][0] * t + ph[k]); return s * (1 + 0.08 * a()); }); noiseLayer(o, r, 0, 4.5, 'bp', 900, 1.5, () => 0.25); return loopify(o, 0.5, 0.16, true); } },
  lHum: { loop: 1, g: (r) => { const o = buf(6.5), H = [[50, 1], [100, .55], [150, .22], [200, .16], [300, .06], [38.5, .5], [77, .25]]; layer(o, 0, 6.5, (t) => { let s = 0; for (const [f, a] of H) s += a * Math.sin(TAU * f * t + f); return s * 0.5; }); noiseLayer(o, r, 0, 6.5, 'lp', 260, 0.7, () => 1.2, pinkGen(r)); noiseLayer(o, r, 0, 6.5, 'bp', 640, 1, () => 0.12); return loopify(o, 0.5, 0.18, true); } },
  lClock: { loop: 1, g: (r) => { const o = buf(2.2); for (let i = 0; i < 4; i++) modal(o, i * 0.5 + 0.02, [[i & 1 ? 2350 : 2720, .6, .006], [4100, .4, .004], [880, .5, .01]], i & 1 ? 0.75 : 1); const q = o.slice(0, 2 * SR); return finish(q, 0.9, 0.001, 0.01); } },
  lFlood: { loop: 1, g: (r) => { const o = buf(6.6), a = drift(r, 5), b = drift(r, 17); noiseLayer(o, r, 0, 6.6, 'bp', () => 620 + 200 * a(), 0.5, () => 1 + 0.35 * b()); noiseLayer(o, r, 0, 6.6, 'lp', () => 330 + 150 * b(), 3, () => 0.8 + 0.4 * a()); crackle(o, r, 0, 6.6, 160, 2000, 0.35, () => 1); return loopify(o, 0.6, 0.17); } },
  lSteam: { loop: 1, g: (r) => { const o = buf(4.4), a = drift(r, 12); noiseLayer(o, r, 0, 4.4, 'bp', () => 4300 + 500 * a(), 0.8, () => 1 + 0.25 * a()); return loopify(o, 0.4, 0.15); } },
  lScope: { loop: 1, g: (r) => { const o = buf(3.4), H = [[100, .8], [200, .5], [400, .3], [740, .3], [746, .25], [1480, .16], [2220, .06]], a = drift(r, 14); layer(o, 0, 3.4, (t) => { let s = 0; for (const [f, g] of H) s += g * Math.sin(TAU * f * t + f); return s * (0.85 + 0.12 * Math.sin(TAU * 12.5 * t) + 0.08 * a()); }); noiseLayer(o, r, 0, 3.4, 'bp', 1500, 0.8, () => 0.3); return loopify(o, 0.4, 0.17, true); } },
  lTorpedo: { loop: 1, g: (r) => { const o = buf(3.4), H = [[165, .4], [330, 1], [333, .7], [660, .5], [667, .35], [990, .3], [1320, .16], [1980, .1]]; layer(o, 0, 3.4, (t) => { let s = 0; for (const [f, g] of H) s += g * Math.sin(TAU * f * t + f * 3); return s * (0.8 + 0.2 * Math.sin(TAU * 35 * t)); }); noiseLayer(o, r, 0, 3.4, 'bp', 2200, 0.7, (t) => 1.6 * (0.7 + 0.3 * Math.sin(TAU * 35 * t))); return loopify(o, 0.4, 0.15, true); } },

  // ================= music instruments (concert D) =================
  mStrings: { loop: 1, g: (r) => strings(r, 73.416, 6.8, 6, 1350, 0.0035) },
  mStringsHi: { loop: 1, g: (r) => strings(r, 293.66, 5.2, 6, 2100, 0.004) },
  mCello: { loop: 1, g: (r) => { const o = buf(5.6), lp = new SVF(1700, 0.8), b1 = new SVF(240, 2.4), b2 = new SVF(430, 3), b3 = new SVF(1150, 2), d = drift(r, 3), nz = new SVF(2600, 0.8); let p = 0, q = 0; layer(o, 0, 5.6, (t) => { const f = 146.83 * (1 + 0.0052 * Math.sin(TAU * 5 * t) + 0.0012 * d()); p = blepStep(p, f); q = blepStep(q, f * 1.0021); const x = saw(p, f) + 0.6 * saw(q, f); lp.run(x); const y = lp.lp; b1.run(y); b2.run(y); b3.run(y); nz.run(r.n()); return (y * 0.35 + b1.bp * 0.8 + b2.bp * 0.7 + b3.bp * 0.3 + nz.bp * 0.03) * (1 + 0.08 * Math.sin(TAU * 5 * t + 1)); }); return loopify(o, 1.6, 0.2); } },
  mHorn: { loop: 1, g: (r) => { const o = buf(4.6), d = drift(r, 2.5), ph = Array.from({ length: 14 }, () => r() * TAU); let p = 0; layer(o, 0, 4.6, (t) => { p += TAU * 146.83 * (1 + 0.002 * d()) / SR; let s = 0; for (let k = 1; k <= 13; k++) s += Math.exp(-((k - 2.4) ** 2) / 16) * Math.sin(k * p + ph[k] * 0.2) / Math.sqrt(k); return s; }); return loopify(o, 0.8, 0.2); } },
  mBell: { n: 1, g: () => { const o = buf(5); modal(o, 0, [[440, 1, 1.3], [441.6, .5, 1.5], [881, .28, .7], [1325, .1, .35], [2214, .05, .15]]); return finish(o, 1, 0.006, 1.5); } },
  mPiano: { n: 1, g: (r) => { const o = buf(6), f = 73.416; modal(o, 0, Array.from({ length: 22 }, (_, i) => { const k = i + 1; return [f * k * Math.sqrt(1 + 0.00032 * k * k), Math.abs(Math.sin(k * 0.42)) * Math.pow(k, -0.75), 1.9 / (1 + 0.16 * k)]; })); noiseLayer(o, r, 0, 0.08, 'lp', 420, 0.8, (t) => 0.8 * ex(t, 0.012)); return finish(o, 1, 0.003, 1.5); } },
  mSpic: { n: 3, g: (r) => { const o = buf(0.55), lp = new SVF(1500, 0.8), b = new SVF(260, 2); const ph = [r(), r(), r(), r()]; layer(o, 0, 0.5, (t, i) => { if (!(i & 15)) lp.set(sweep(4200, 620, t, 0.06), 0.8); let x = 0; for (let k = 0; k < 4; k++) { const f = 73.416 * (1 + (k - 1.5) * 0.004); ph[k] = blepStep(ph[k], f); x += saw(ph[k], f); } lp.run(x + r.n() * 0.8 * ex(t, 0.012)); b.run(lp.lp); return (lp.lp + b.bp * 0.8) * ar(t, 0.006, 0.085); }); return finish(o, 1, 0.001, 0.1); } },
  mTaiko: { n: 3, g: (r) => { const o = buf(1.8); sub(o, 0, 118, 53, 0.045, 0.24, 1.2, 0.002); modal(o, 0, [[96, .4, .18], [148, .25, .1], [211, .15, .07]]); noiseLayer(o, r, 0, 0.6, 'lp', (t) => sweep(1900, 160, t, 0.02), 0.8, (t) => 0.8 * ar(t, 0.001, 0.045)); noiseLayer(o, r, 0, 0.5, 'bp', 520, 1.2, (t) => 1.3 * ar(t, 0.001, 0.05)); return finish(shape(o, 1.7), 1, 0.0005, 0.5); } },
  mTimp: { n: 2, g: (r) => { const o = buf(3); modal(o, 0, [[73.4, 1, .85], [110.6, .7, .6], [146.5, .45, .45], [182, .25, .3], [54, .2, .2]]); noiseLayer(o, r, 0, 0.2, 'lp', 700, 0.7, (t) => 0.5 * ex(t, 0.014)); return finish(o, 1, 0.002, 1); } },
  mHeart: { n: 1, g: () => { const o = buf(0.9); sub(o, 0, 72, 41, 0.04, 0.07, 1, 0.008); sub(o, 0.27, 62, 38, 0.04, 0.055, 0.62, 0.008); return finish(shape(o, 2.2), 1, 0.003, 0.2); } },
  mGong: { n: 1, g: (r) => { const o = buf(9); modal(o, 0, [[55, 1, 2.6], [73.8, .7, 2.2], [89, .5, 1.8], [121, .45, 1.5], [163, .4, 1.3], [219, .35, 1.1], [287, .28, .9], [391, .2, .7], [533, .14, .5]].map(([f, a, d]) => [f, a * r.range(0.8, 1), d])); noiseLayer(o, r, 0, 9, 'bp', (t) => 300 + 900 * bell(t, 0, 5, 0.3), 0.6, (t) => 0.22 * bell(t, 0, 6, 0.2) * ex(t, 1.6)); return finish(o, 1, 0.01, 3); } },
  mTick: { n: 2, g: (r) => { const o = buf(0.2); modal(o, 0, [[930, .7, .012], [1580, .5, .009], [2900, .2, .005]]); return finish(o, 1, 0.0005, 0.05); } },
  // swell for "detected": clustered low strings that rise and are cut
  mSwell: { n: 1, g: (r) => { const T = 2.6, o = buf(4.4), v = [73.4, 77.8, 110, 116.5, 146.8, 155.6].map((f) => [f, r()]), lp = new SVF(400, 1); layer(o, 0, 4.2, (t, i) => { if (!(i & 15)) lp.set(t < T ? 250 + 2100 * (t / T) ** 2 : sweep(2350, 180, t - T, 0.3), 1); let x = 0; for (const u of v) { u[1] = blepStep(u[1], u[0] * (1 + 0.004 * Math.sin(TAU * 5.4 * t + u[0]))); x += saw(u[1], u[0]); } lp.run(x); return lp.lp * (t < T ? (t / T) ** 2.2 : ex(t - T, 0.45)) * (1 + 0.22 * Math.sin(TAU * 11 * t)); }); return finish(o, 1, 0.01, 0.4); } },
};

function r2(i) { return 0.35 + 0.65 * Math.abs(Math.sin(i * 12.9898) * 43758.5453 % 1); }
function clunk(o, r, at, f, g) { modal(o, at, plate(r, f, 7, g, 0.07, 1.5)); noiseLayer(o, r, at, 0.04, 'lp', f * 9, 0.8, (t) => g * 0.9 * ex(t, 0.006)); sub(o, at, f * 0.9, f * 0.45, 0.02, 0.03, g * 0.6, 0.002); }
/** Long bending moan of a loaded pressure hull: gliding rough partials plus slow stick-slip through hull modes. k = pitch scale. */
function groan(r, T, k, v) {
  const o = buf(T + 1.2), f0 = r.range(84, 128) * k, d = drift(r, 1.7), d2 = drift(r, 19), bend = v & 1 ? r.range(0.12, 0.3) : -r.range(0.1, 0.24), P = [1, 1.51, 2.03, 2.74, 3.62, 4.9], A = [1, .8, .7, .42, .28, .14], ph = P.map(() => r() * TAU);
  layer(o, 0, T, (t) => { const u = t / T, m = f0 * (1 + bend * Math.sin(u * Math.PI * (v > 1 ? 1.6 : 0.9)) + 0.045 * d()), rough = 1 + 0.45 * d2(); let s = 0; for (let i = 0; i < 6; i++) { ph[i] += TAU * m * P[i] / SR; s += A[i] * Math.sin(ph[i] + 1.3 * Math.sin(ph[0] * 0.5)); } return s * 0.3 * rough * bell(t, 0, T, 0.38); });
  resonate(o, stickSlip(r, T, (t) => (16 + 26 * Math.sin(Math.PI * t / T)) * (0.6 + 0.4 * k), (t) => bell(t, 0, T, 0.42), 0.5), (k < 0.7 ? LOW : HULL).map(([f, a, q]) => [f * r.range(0.92, 1.1) * (k < 0.7 ? 1.5 : 1), a, q]), 0.35);
  noiseLayer(o, r, 0, T, 'bp', 190 * k + 60, 2, (t) => 0.3 * bell(t, 0, T, 0.4));
  return finish(o, 1, 0.02, 0.8);
}
// band-limited saw (polyBLEP)
const blepStep = (p, f) => { p += f / SR; return p >= 1 ? p - 1 : p; };
const saw = (p, f) => { const d = f / SR; let y = 2 * p - 1; if (p < d) { const t = p / d; y -= t + t - t * t - 1; } else if (p > 1 - d) { const t = (p - 1) / d; y -= t * t + t + t + 1; } return y; };
function strings(r, f, dur, n, cut, det) {
  const o = buf(dur), v = Array.from({ length: n }, (_, i) => ({ p: r(), d: drift(r, 0.8 + 0.3 * i), k: 1 + (i - (n - 1) / 2) * det / n * 2, vr: r.range(4.4, 5.8), vp: r() * TAU })), lp = new SVF(cut, 0.6), lp2 = new SVF(cut * 1.4, 0.7), b = new SVF(f * 3.1, 1.6), nz = new SVF(cut * 1.6, 0.7);
  layer(o, 0, dur, (t) => { let x = 0; for (const u of v) { const g = f * u.k * (1 + 0.0028 * Math.sin(TAU * u.vr * t + u.vp) + 0.0018 * u.d()); u.p = blepStep(u.p, g); x += saw(u.p, g); } lp.run(x); lp2.run(lp.lp); b.run(lp.lp); nz.run(r.n()); return lp2.lp + b.bp * 0.5 + nz.bp * 0.05; });
  return loopify(o, 1.4, 0.2);
}

const seedOf = (s) => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; };
/** Lazy cache. get(name, variant?) -> AudioBuffer; needs no AudioContext (uses the AudioBuffer constructor). */
export class Bank {
  constructor() { this.cache = new Map(); this.last = new Map(); this.timer = 0; this.worker = null; this.started = false; }
  static raw(name, v = 0) { return RECIPES[name].g(rng(seedOf(name) + v * 7919), v); }
  variants(name) { return RECIPES[name].n || 1; }
  put(key, d) { const b = new AudioBuffer({ length: d.length, numberOfChannels: 1, sampleRate: SR }); b.copyToChannel(d, 0); this.cache.set(key, b); return b; }
  get(name, v) {
    const n = this.variants(name);
    if (v === undefined) {
      v = Math.floor(Math.random() * n);
      if (n > 1 && v === this.last.get(name)) v = (v + 1) % n;
      for (let i = 0; i < n && !this.cache.has(name + ':' + v); i++) v = (v + 1) % n;       // prefer a variant that is ready
      this.last.set(name, v);
    }
    const key = name + ':' + v;
    return this.cache.get(key) || this.put(key, Bank.raw(name, v));
  }
  /** Bake everything ahead: in a module worker, or in small idle slices when workers are not available. */
  prebake() {
    if (this.started || typeof AudioBuffer === 'undefined') return; this.started = true;
    const first = ['uiClick', 'mStrings', 'mCello', 'mPiano', 'mBell', 'mHeart', 'mStringsHi', 'mHorn', 'lPink', 'lWhite', 'lSea', 'lHum', 'lMotor', 'lDiesel', 'lWash', 'lClock', 'ping', 'tink', 'dcClick', 'dcNear', 'torpedoHit', 'tubeLaunch'], q = [];
    for (const n of [...first, ...Object.keys(RECIPES).filter((k) => !first.includes(k))]) for (let v = 0; v < this.variants(n); v++) q.push([n, v]);
    const go = () => { const t = performance.now(); while (q.length && performance.now() - t < 5) { const [n, v] = q.shift(); if (!this.cache.has(n + ':' + v)) this.get(n, v); } this.timer = q.length ? setTimeout(go, 40) : 0; };
    try {
      const w = this.worker = new Worker(new URL('./bake-worker.js', import.meta.url), { type: 'module' });
      w.onmessage = (e) => { const m = e.data; if (m.done) { w.terminate(); this.worker = null; } else if (!this.cache.has(m.key)) this.put(m.key, m.data); };
      w.onerror = (e) => { e.preventDefault?.(); w.terminate(); this.worker = null; go(); };
      w.postMessage(q);
    } catch { this.timer = setTimeout(go, 60); }
  }
  stop() { clearTimeout(this.timer); this.timer = 0; this.worker?.terminate(); this.worker = null; this.started = false; }
}
