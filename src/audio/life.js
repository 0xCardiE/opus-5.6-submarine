// Voices of the sea life, made live by the synth: gulls, a fulmar, the breath and the splash of a dolphin, the blow of a whale. fx/sealife.js asks for them with the event `wildlife { kind, pos, gain, ref }`.
import { LIVE } from './synth.js';
const R = Math.random, rnd = (a, b) => a + (b - a) * R();
/** one cry: a quick rise and a long fall, with two overtones and a little breath */
const cry = (p, t, hz, long, k) => { for (const [m, g] of [[1, 0.05], [2.01, 0.034], [3.02, 0.013]]) p.h(hz * 0.72 * m, hz * 1.12 * m, 0.09, g * k, t, undefined, 0.5).h(hz * 1.1 * m, hz * 0.74 * m, long, g * k * 1.15, t + 0.065, undefined, 0.12); p.n(hz * 2.6, 5, 0.1 * k, 0.03, long * 0.8, t, undefined, 0.75); };

Object.assign(LIVE, {
  /** a mew, a short alarm, or now and then the long laughing call */
  gull(p, alarm = false) {
    const hz = rnd(760, 980); if (alarm) { let t = 0; for (let i = 0, n = 2 + Math.floor(R() * 3); i < n; i++) { cry(p, t, hz * rnd(1.05, 1.2), rnd(0.1, 0.16), 0.9); t += rnd(0.2, 0.32); } return; }
    if (R() < 0.6) { cry(p, 0, hz, rnd(0.4, 0.75), 0.8); if (R() < 0.4) cry(p, rnd(0.8, 1.2), hz * 0.95, rnd(0.35, 0.6), 0.6); return; }
    let t = 0; const n = 5 + Math.floor(R() * 5); for (let i = 0; i < n; i++) { const u = i / n; cry(p, t, hz * (1.25 - 0.3 * u), 0.42 - 0.24 * Math.min(1, u * 1.6), 0.5 + 0.5 * Math.sin(Math.PI * Math.min(1, u + 0.2))); t += 0.5 - 0.24 * Math.min(1, u * 1.6); }
  },
  fulmar(p) { let t = 0; for (let i = 0, n = 4 + Math.floor(R() * 5); i < n; i++) { p.n(rnd(520, 680), 4, 0.5, 0.012, 0.11, t, undefined, 0.8).h(rnd(290, 340), 250, 0.12, 0.03, t); t += rnd(0.13, 0.19); } },
  dolphinBlow(p) { p.n(1500, 0.8, 0.9, 0.02, 0.24, 0, undefined, 0.7).n(3600, 0.7, 0.4, 0.015, 0.16).n(780, 1.4, 0.3, 0.09, 0.22, 0.3, undefined, 1.3); },
  dolphinSplash(p, k = 1) { p.n(620, 0.6, 1.2 * k, 0.006, 0.3, 0, undefined, 0.4).n(2300, 0.6, 0.6 * k, 0.03, 0.5, 0.03, undefined, 0.6); for (let i = 0; i < 5; i++) p.n(rnd(1200, 3800), 3, 0.2 * k, 0.003, 0.07, rnd(0.15, 0.7), p.pan + rnd(-0.2, 0.2)); },
  whaleBlow(p) { p.n(420, 0.7, 2.2, 0.1, 1.1, 0, undefined, 0.6).n(1300, 0.6, 0.8, 0.12, 1.3, 0.02, undefined, 0.6).n(190, 1.2, 1.4, 0.2, 0.8, 1.3, undefined, 1.2); },
});
