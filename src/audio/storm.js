// Sounds of the storm: thunder that comes late (340 m/s) and is never the same twice, and the sea that breaks over the bow and the tower.
import { LIVE } from './synth.js';
import { bearingTo, clamp, makeRng, wrapPi } from '../core/math.js';
const C_AIR = 340, R = Math.random, rnd = (a, b) => a + (b - a) * R(), near = (d, ref) => 1 / (1 + d / ref);

Object.assign(LIVE, {
  /** d = distance (m). The sound of a channel some kilometres long: its near end arrives first, the rest rolls after it. Air takes the high tones away, so far thunder is only a long low roll. */
  thunder(p, d = 4000, seed = 1) {
    const r = makeRng(seed >>> 0), c = 1 / (1 + d / 1500), long = r.range(3.2, 5.5) + Math.min(6, d / 1500), side = (o) => clamp(p.pan * 0.8 + o, -1, 1);
    if (d < 2600) { // near: the air tears, then the crack
      const k = clamp(1.25 - d / 2600), tear = r.range(0.08, 0.42); for (let i = 0; i < 9; i++) p.n(r.range(2100, 4600), 1.6, k * r.range(0.35, 0.8), 0.001, r.range(0.04, 0.1), tear * i / 9 * r.range(0.85, 1.1), side(r.range(-0.3, 0.3)), 0.7);
      p.n(2300, 0.5, 2.6 * k, 0.001, 0.22, tear, undefined, 0.4).n(760, 0.5, 3.6 * k, 0.002, 0.6, tear + 0.01, undefined, 0.35).n(170, 0.6, 6 * k, 0.006, 1.5, tear + 0.015, undefined, 0.42).n(58, 0.9, 8 * k, 0.02, 3, tear + 0.03, undefined, 0.6);
    }
    let t = d < 2600 ? 0.5 : 0; const N = 6 + Math.floor(r() * 5); // claps: kinks of the channel that turn a flat side to the ear
    for (let i = 0; i < N && t < long; i++) { const a = (i === 0 ? 1 : r.range(0.3, 1)) * (1 - 0.6 * t / long), slow = 0.05 + d / 16000; p.n(90 + 520 * c * r.range(0.5, 1.2), 0.6, 3.4 * a * (0.35 + c), slow, r.range(0.9, 2.1), t, side(r.range(-0.5, 0.5)), 0.42).n(r.range(52, 86), 0.8, 6.2 * a, slow * 1.6, r.range(1.8, 3.6), t + 0.03, side(r.range(-0.35, 0.35)), 0.7); t += r.range(0.25, 1.25) * (0.7 + d / 9000); }
    p.wash(long + 2.5, 120 + 420 * c, 1.5, 0.1, side(-0.4)).wash(long + 3.5, 90 + 260 * c, 1.4, 0.5, side(0.4));
  },
  /** the bow falls into the next sea: a blow through the whole hull, then water along the casing */
  bowSlam(p, k = 0.6) { p.n(62, 0.8, 8 * k, 0.012, 0.9, 0, undefined, 0.6).n(190, 0.6, 3 * k, 0.02, 0.6, 0.01, undefined, 0.5).n(900, 0.5, 1.2 * k, 0.06, 1.1, 0.05, undefined, 0.6); p.wash(2.6, 1500, 1.1 * k, 0.1, -0.35).wash(3.1, 1100, 1 * k, 0.25, 0.35); },
  /** green water on the tower: thump, a wall of spray, and the drain afterwards */
  greenWater(p, k = 0.6) {
    p.n(74, 0.7, 8 * k, 0.008, 0.7, 0, undefined, 0.55).n(420, 0.5, 3.4 * k, 0.012, 0.7, 0, undefined, 0.5).n(1900, 0.4, 2.2 * k, 0.03, 1.1, 0.03, undefined, 0.55); p.wash(1.9, 5200, 1.9 * k, 0.02, 0.2).wash(2.4, 3400, 1.4 * k, 0.15, -0.3);
    for (let i = 0; i < 12; i++) p.n(rnd(1400, 4200), 3, 0.35 * k, 0.002, rnd(0.03, 0.09), rnd(0.35, 1.6), rnd(-0.8, 0.8)); p.wash(4.5, 1300, 0.6 * k, 0.9, 0.1);
  },
});

/** Thunder waits here until its sound arrives; game time counts, so fast time brings it sooner. */
export function createThunder() {
  const wait = [];
  return {
    strike(e) { if (e.dist >= 0 && wait.length < 6) wait.push({ d: e.dist, t: e.dist / C_AIR, x: e.x, z: e.z, g: e.power, seed: e.seed }); },
    update(dt, syn, m, world, view) {
      const s = Math.max(1, view?.timeScale || 1); for (let i = wait.length - 1; i >= 0; i--) { const q = wait[i]; if ((q.t -= dt * s) > 0) continue; wait.splice(i, 1); const p = world?.player; if (!p || !syn || view?.paused) continue;
        const hull = view.mode === 'periscope' || view.mode === 'control', wet = (p.depth || 0) > 3 ? 0.4 : 1, pan = Math.sin(wrapPi(bearingTo(p, q) - (view.bearing || 0))) * 0.7;
        syn.play('thunder', { g: (0.42 + 0.88 * near(q.d, 2600)) * (0.45 + 0.55 * q.g) * (hull ? 0.55 * wet : 1), pan: hull ? pan * 0.4 : pan, lp: hull ? 260 : 170 + 11000 / (1 + (q.d / 1300) ** 1.9), sea: hull ? 0 : 0.35, hull: hull ? 0.3 : 0 }, q.d, q.seed); }
    },
    clear() { wait.length = 0; },
  };
}
