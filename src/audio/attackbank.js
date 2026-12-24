// Baked sounds of a depth charge attack, heard inside the hull. Every sound has several variants, and attack.js adds live layers, so no two blows are the same.
// Blast: pistol click, then the steel struck by the shock, the thump, the second beat of the gas globe (period after Cole, "Underwater Explosions"), roll, water that rushes back.
import { TAU } from '../core/math.js';
import { SR, buf, ex, sweep, ar, bell, SVF, pinkGen, drift, layer, noiseLayer, modal, resonate, finish, loopify } from './dsp.js';

const thump = (o, at, f0, f1, tau, dec, g, a = 0.003) => { let p = 0; return layer(o, at, dec * 7, (t) => { p += TAU * sweep(f0, f1, t, tau) / SR; return g * Math.sin(p) * ar(t, a, dec); }); };
/** the pressure hull as a struck body: many low modes that die fast, so it is a blow and not a bell */
const frames = (r, spread = 0.09) => [[54, 1, 0.34], [79, 1, 0.3], [113, 0.95, 0.24], [158, 0.85, 0.19], [221, 0.75, 0.15], [307, 0.62, 0.11], [433, 0.5, 0.085], [611, 0.36, 0.06], [874, 0.24, 0.042], [1260, 0.13, 0.028]].map(([f, a, d]) => [f * r.range(1 - spread, 1 + spread), a * r.range(0.55, 1.1), d * r.range(0.75, 1.25)]);
/** the hammer: a short push plus a burst of noise into the frames */
function blow(o, r, at, g, hard) { const e = buf(0.05), w = 0.0045 - 0.003 * hard; layer(e, 0, 0.05, (t) => (t < w ? Math.sin(Math.PI * t / w) * 0.5 : 0) + r.n() * 0.5 * ex(t, 0.004 + 0.006 * (1 - hard))); const x = buf(1.8); resonate(x, e, frames(r), 1); let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); return layer(o, at, 1.8, (_, i) => x[i] * g / m); }
const press = (o, d) => { let m = 0; for (const v of o) m = Math.max(m, Math.abs(v)); for (let i = 0; i < o.length; i++) o[i] = Math.tanh(o[i] / m * d); return o; };

export const ATTACK = {
  // very near to near: the hammer
  dcHit: { n: 5, g: (r, v) => {
    const o = buf(5.6), pk = pinkGen(r), d = drift(r, 6), d2 = drift(r, 2.3), T = [0.31, 0.44, 0.26, 0.52, 0.37][v] * r.range(0.95, 1.05);
    noiseLayer(o, r, 0, 0.05, 'hp', 1100, 0.6, (t) => 0.75 * ex(t, 0.0045)); blow(o, r, 0.001, 1.25, 0.8); thump(o, 0, 88, 31, 0.075, 0.26, 1.25);
    noiseLayer(o, r, 0, 1.4, 'lp', (t) => sweep(3400, 120, t, 0.045), 0.7, (t) => 1.35 * ar(t, 0.0015, 0.12));
    thump(o, T, 57, 27, 0.13, 0.3, 0.62, 0.02); blow(o, r, T + 0.01, 0.34, 0.15); noiseLayer(o, r, T, 1.6, 'lp', (t) => sweep(560, 80, t, 0.16), 0.9, (t) => 0.8 * ar(t, 0.02, 0.24)); // the gas globe falls in and swells again
    noiseLayer(o, r, 0.03, 4.6, 'lp', (t) => sweep(520, 85, t, 0.7) * (1 + 0.35 * d()), 1, (t) => 0.85 * ar(t, 0.05, 0.75) * (0.75 + 0.4 * d2()), pk);
    noiseLayer(o, r, 0.25, 5.2, 'bp', (t) => 260 + 620 * bell(t, 0, 4.4, 0.42), 0.55, (t) => 0.3 * bell(t, 0, 5.2, 0.32) * ex(t, 1.9) * (0.7 + 0.5 * d()), pk);                 // water rushes along the casing
    return finish(press(o, 1.7), 1, 0.0003, 1.2); } },
  // far: no hammer, a rolling weight with echoes from the surface and the deep
  dcRoll: { n: 5, g: (r) => {
    const o = buf(6.5), pk = pinkGen(r), d = drift(r, 3.7), d2 = drift(r, 1.4); let t0 = 0, g = 1;
    for (let i = 0; i < 5; i++) { thump(o, t0, r.range(52, 66), r.range(27, 33), 0.2, 0.34, g, 0.014 + 0.012 * i); noiseLayer(o, r, t0, 2.2, 'lp', (t) => sweep(1500, 120, t, 0.12), 0.8, ((k) => (t) => k * 1.7 * ar(t, 0.007, 0.24))(g)); t0 += r.range(0.12, 0.42) * (1 + 0.3 * i); g *= r.range(0.45, 0.75); }
    noiseLayer(o, r, 0.05, 6.4, 'lp', (t) => sweep(420, 90, t, 1.1) * (1 + 0.3 * d()), 0.9, (t) => 1.35 * ar(t, 0.22, 1.35) * (0.7 + 0.5 * d2()), pk); return finish(press(o, 1.2), 1, 0.002, 1.6); } },
  // a heavy drum goes in over our heads: heard through 80 m of water and steel, so no bright splash
  dcPlop: { n: 4, g: (r, v) => {
    const o = buf(4.2), k = 0.85 + 0.1 * v, d = drift(r, 15), d2 = drift(r, 5); thump(o, 0, 118 * k, 46, 0.06, 0.11, 0.9, 0.006);
    noiseLayer(o, r, 0.005, 1.6, 'bp', (t) => sweep(260, 620, t, 0.35) * k, 0.5, (t) => 1.25 * ar(t, 0.035, 0.27) * (0.75 + 0.4 * d())); { let p = 0; layer(o, 0.11, 0.5, (t) => { p += TAU * (92 + 210 * t) * k / SR; return 0.42 * Math.sin(p) * ar(t, 0.03, 0.09); }); } // the hole in the water closes
    noiseLayer(o, r, 0.2, 4, 'bp', (t) => sweep(2300, 1250, t, 1.6) * (1 + 0.12 * d()), 0.8, (t) => 0.17 * ar(t, 0.3, 1) * (0.65 + 0.6 * d2())); // it sinks and hisses
    for (let i = 0; i < 16; i++) { const t = 0.25 + r() ** 1.4 * 2.6, f = r.range(380, 1100); let p = 0; layer(o, t, 0.09, (x) => { p += TAU * f * (1 + 3.5 * x) / SR; return 0.11 * ex(t, 1.2) * Math.sin(p) * ar(x, 0.005, 0.02); }); } return finish(o, 1, 0.002, 1); } },
  // a man who holds his breath
  breath: { n: 2, g: (r, v) => {
    const o = buf(3.4), d = drift(r, 11), pk = pinkGen(r), inn = [0.95, 1.2][v]; // shaky breath in, a stop, half of it out again
    for (const [f, q, g] of [[520, 2.2, 0.8], [1350, 3, 1], [2550, 2.6, 0.7], [4300, 1.4, 0.35]]) { noiseLayer(o, r, 0.02, inn, 'bp', (t) => f * (0.92 + 0.16 * t / inn), q, (t) => g * bell(t, 0, inn, 0.42) * (0.62 + 0.42 * d()), pk); noiseLayer(o, r, inn + 1.15, 0.95, 'bp', (t) => f * (0.86 - 0.1 * t), q, (t) => 0.42 * g * ar(t, 0.07, 0.24), pk); }
    return finish(o, 1, 0.02, 0.2); } },
  // a pipe flange lets go
  pipeBang: { n: 3, g: (r) => {
    const o = buf(1.8), d = drift(r, 30); modal(o, 0, Array.from({ length: 9 }, (_, i) => [r.range(170, 240) * (1 + i * 0.83) * r.range(0.96, 1.05), 0.9 * 0.8 ** i, 0.16 * 0.82 ** i])); thump(o, 0, 140, 60, 0.03, 0.06, 0.8); noiseLayer(o, r, 0, 0.05, 'hp', 1500, 0.7, (t) => 0.6 * ex(t, 0.006));
    noiseLayer(o, r, 0.012, 1.7, 'bp', (t) => sweep(1100, 3100, t, 0.09), 0.5, (t) => 0.95 * ar(t, 0.03, 0.42) * (0.75 + 0.35 * d())); return finish(press(o, 1.4), 1, 0.0005, 0.5); } },
  // loop: a hard jet that hits steel plates; wide-band but with a body, so it is water and not radio noise
  lJet: { n: 1, loop: true, g: (r) => {
    const o = buf(5.4), d = drift(r, 8.3), d2 = drift(r, 2.1), pk = pinkGen(r); noiseLayer(o, r, 0, 5.4, 'bp', (t) => 2700 * (1 + 0.16 * d()), 0.55, () => 0.62 * (0.8 + 0.22 * d2())); noiseLayer(o, r, 0, 5.4, 'bp', () => 720 * (1 + 0.25 * d2()), 0.7, () => 0.8 * (0.7 + 0.45 * d()), pk); noiseLayer(o, r, 0, 5.4, 'lp', 190, 0.8, () => 0.7 * (0.6 + 0.5 * d2()), pk);
    const s = new SVF(1700, 1.1), e = buf(5.4); let t = 0; while (t < 5.3) { t += -Math.log(1 - r()) / 210; const i = t * SR | 0; if (i < e.length) e[i] = r.n() * (0.3 + r() ** 3); } layer(o, 0, 5.4, (_, i) => { s.run(e[i]); return s.bp * 9; }); return loopify(o, 0.5, 0.2); } },
  // main breaker of the switchboard: springs, copper on copper, the lamp circuits hum once
  breaker: { n: 2, g: (r, v) => {
    const o = buf(1.1); for (const [t, g] of v ? [[0, 0.8], [0.045, 1]] : [[0, 1], [0.03, 0.55], [0.12, 0.25]]) { modal(o, t, [[182, 1, 0.05], [415, 0.8, 0.035], [905, 0.6, 0.03], [1730, 0.5, 0.022], [3150, 0.3, 0.012]].map(([f, a, q]) => [f * r.range(0.93, 1.07), a * g, q])); noiseLayer(o, r, t, 0.03, 'bp', 1900, 0.8, (x) => g * 0.7 * ex(x, 0.004)); }
    let p = 0; layer(o, 0.05, 0.9, (t) => { p += TAU * 100 / SR; return 0.16 * (Math.sin(p) + 0.5 * Math.sin(2 * p) + 0.3 * Math.sin(3 * p)) * ar(t, 0.01, 0.16); }); return finish(o, 1, 0.0005, 0.3); } },
};
