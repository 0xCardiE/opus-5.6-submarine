// The director of a depth charge attack: the run overhead, the splashes, the silence, the blows, burst pipes, and the slow way back to normal.
// It follows world.raid and player.leaks of the simulation; audio.js sends it the events.
import { clamp, damp, smoothstep, wrapPi } from '../core/math.js';
import { glide } from './mixer.js';
import { LIVE } from './synth.js';
const rnd = (a, b) => a + (b - a) * Math.random(), C_WATER = 1500;
const near = (d, ref, pw) => 1 / (1 + (d / ref) ** pw);

Object.assign(LIVE, {
  /** what the shock does to our own steel: plates that answer, each time other ones */
  hullBlow(p, k) { p.n(rnd(58, 84), 1.1, 3.4 * k, 0.004, rnd(0.4, 0.7), 0, undefined, 0.52).n(rnd(210, 340), 0.8, 1.5 * k, 0.002, 0.2, 0, undefined, 0.4); for (let i = 0; i < 5; i++) p.n(rnd(170, 900), rnd(9, 18), rnd(0.5, 1.1) * k, 0.002, rnd(0.12, 0.42), rnd(0, 0.07), p.pan + rnd(-0.6, 0.6), 0.86); for (let i = 0; i < 3; i++) p.n(rnd(900, 2400), 6, 0.5 * k * k, 0.001, rnd(0.05, 0.14), rnd(0.02, 0.3), rnd(-0.9, 0.9), 0.7); },
  /** cork, paint and dust rain on the plates */
  patterDown(p, k) { for (let i = 0; i < 7 + 14 * k; i++) p.n(rnd(1300, 4200), rnd(3, 7), rnd(0.05, 0.3) * k, 0.001, rnd(0.015, 0.05), 0.25 + Math.random() ** 0.7 * 1.9, rnd(-0.9, 0.9), 0.75); p.n(2100, 0.5, 0.1 * k, 0.25, 1.5, 0.2); },
  /** the hanging lamp swings on its hook */
  swing(p, k) { for (let i = 0; i < 6; i++) p.n(rnd(1180, 1420), 26, 0.5 * k * 0.72 ** i, 0.05, 0.16, i * 0.61 + rnd(-0.03, 0.03), p.pan, i % 2 ? 1.12 : 0.9); },
  /** a wrench on a wet valve: squeaks and small grunts of the thread, no blows */
  wrench(p) { for (let i = 0; i < 3; i++) p.n(rnd(700, 980), 22, rnd(0.25, 0.5), 0.09, rnd(0.16, 0.3), i * 0.5 + rnd(0, 0.12), undefined, rnd(1.08, 1.25)); p.n(240, 3, 0.35, 0.05, 0.3, 0.15); },
});

export class Attack {
  constructor(m, syn) { this.m = m; this.syn = syn; this.jets = [m.loop('lJet', { dest: m.inside, filter: 'lowpass', f: 5000, hull: 0.22, tau: 0.16 }), m.loop('lJet', { dest: m.inside, filter: 'lowpass', f: 5000, hull: 0.22, tau: 0.16 })]; this.reset(); }
  reset() { this.h = 0; this.fallT = -1; this.plan = []; this.t = {}; this.m.still = false; for (const g of ['hushM', 'hushR', 'hushH', 'hushP']) glide(this.m[g].gain, 1, this.m.now, 0.3); }
  update(dt, world, view, menu, hull) {
    const { m, syn } = this, p = world?.player, R = menu ? null : world?.raid, now = m.now; if (!p || menu) { if (this.h) { this.reset(); for (const j of this.jets) j.set(0); } return; }
    // ---- the hush: talk, music and machines step back while the charges sink
    const ph = R?.phase || 'calm', fall = ph === 'fall', want = !hull ? 0 : fall ? 1 : ph === 'run' ? 0.5 : ph === 'after' ? 0.35 : 0; this.h = damp(this.h, want, want > this.h ? 1.5 : 0.28, dt); if (this.h < 0.004 && !want) this.h = 0; const h = this.h;
    if (!fall) this.fallT = -1; else if (this.fallT < 0) { this.fallT = now; this.plan.length = 0; this.planned = false; } const wait = fall ? smoothstep(1.5, 6, now - this.fallT) : 0;
    glide(m.hushM.gain, 1 - 0.97 * h, now, 0.12); glide(m.hushR.gain, 1 - 0.86 * h, now, 0.12); this.far = damp(this.far || 0, wait, 1.2, dt); glide(m.hushH.gain, 1 - 0.62 * this.far * (hull ? 1 : 0), now, 0.15); glide(m.hushP.gain, 1 - 0.6 * this.far * (hull ? 1 : 0), now, 0.15); m.still = hull && (fall || ph === 'run');
    if (fall && hull && !this.planned && R.eta < 60 && now - this.fallT > 0.5) { // the wait: a drip, a frame that creaks, one breath. Nothing else.
      this.planned = true; const T = R.eta; const add = (t, f) => { if (t > 0.4) this.plan.push([now + t, f]); };
      add(T * 0.3, () => m.play('drip', { gain: 0.16, pan: 0.35, rate: 0.95, dest: m.inside, hull: 1.1 })); add(T * 0.3 + 1.35, () => m.play('drip', { gain: 0.11, pan: 0.35, rate: 1.03, dest: m.inside, hull: 1.1 }));
      if (T > 6) add(T * 0.56, () => m.play('creak', { gain: 0.15, rate: rnd(0.66, 0.78), pan: rnd(-0.7, 0.7), dest: m.inside, hull: 0.8 })); if (T > 3.4) add(T - rnd(2.5, 2.9), () => m.play('breath', { gain: 0.085, pan: -0.45, rate: rnd(0.94, 1.03), dest: m.inside, hull: 0.12 })); }
    if (!fall) this.plan.length = 0; while (this.plan.length && this.plan[0][0] <= now) this.plan.shift()[1]();
    // ---- burst pipes: at most two jets are heard, the loudest ones
    const L = p.leaks || [], yaw = view?.mode === 'control' ? wrapPi((view.bearing || 0) - p.heading) : 0, force = (l) => l.rate * (1 - 0.85 * l.fix) * (0.75 + 0.25 * clamp(p.depth / 120));
    for (let i = 0; i < 2; i++) { const l = L[i], j = this.jets[i]; if (!l) { j.set(0); continue; } const f = force(l) * (hull ? 1 : 0.12) * (L.length > 2 && i ? 1.3 : 1) * smoothstep(0.02, 0.35, l.t); j.set(0.5 * f, 0.86 + 0.24 * f, 1200 + 5200 * f, Math.sin(Math.atan2(l.x - 0.12, 1.55 - l.z) - yaw) * 0.75); }
    if (L.length && hull && L[0].t > 1.8 && L[0].fix > 0.01 && now >= (this.t.work || 0)) { const pan = Math.sin(Math.atan2(L[0].x - 0.12, 1.55 - L[0].z) - yaw) * 0.6; if (p.silent) syn.play('wrench', { g: 0.055, pan, dest: m.inside, hull: 0.5 }); else syn.play(Math.random() < 0.7 ? 'hammer' : 'wrench', { g: 0.24, pan, dest: m.inside, hull: 0.7 }); this.t.work = now + rnd(1.5, 2.6) * (p.silent ? 1.5 : 1); }
  }
  /** a charge goes into the water. q: { d, pan, water } from the listener */
  splash(q) { const g = near(q.d, 150, 1.25), m = this.m; m.play('dcPlop', { at: q.water, gain: 0.6 * g, rate: rnd(0.9, 1.08), lp: 500 + 2600 * g, pan: q.pan, dest: m.inside, hull: 0.3, max: 8 }); }
  /** the blow, heard inside the hull or by a head under water. d = metres to our steel */
  blast(d, q, hull) {
    const { m, syn } = this, t = d / C_WATER, c = t + 0.085 + Math.min(0.3, d / 1500), k = near(d, 34, 1.7), pan = q.pan * 0.55, dest = m.blast, side = () => rnd(-0.8, 0.8);
    m.play('dcClick', { at: t, gain: 0.34 * near(d, 210, 1.1), rate: rnd(0.9, 1.1), pan: q.pan, lp: 1300 + 7000 * k, dest: m.inside, hull: 0.7, max: 6 });
    if (d < 170) { m.play('dcHit', { at: c, gain: 1.05 * k + 0.03, rate: rnd(0.88, 1.07), lp: 480 + 9500 * k ** 1.3, pan, dest, hull: 0.32 * k, max: 5 }); syn.play('hullBlow', { g: 0.5 * k, at: c, pan, dest, hull: 0.25 }, 0.4 + 0.6 * k); }
    m.play('dcRoll', { at: c + 0.02, gain: (d < 170 ? 0.7 : 0.85) * near(d, 230, 1.5), rate: rnd(0.84, 1.08), lp: 330 + 2100 * near(d, 130, 1.1), pan, dest, max: 6 });
    m.blow(0.25 + 0.7 * k, c); if (k > 0.3) m.shocked(clamp(k * 1.15 - 0.25), c); if (k < 0.05 || !hull) return;
    // what it shakes loose inside
    const j = Math.sqrt(k); m.play('rattle', { at: c + 0.03, gain: 0.42 * k, rate: rnd(0.85, 1.1), pan: side(), dest: m.inside, hull: 0.4 }); m.play('rattle', { at: c + 0.26, gain: 0.26 * k, rate: rnd(0.7, 1), pan: side(), dest: m.inside, hull: 0.5 });
    if (k > 0.2) { syn.play('patterDown', { g: 0.32 * j, at: c, dest: m.inside, hull: 0.35 }, j); syn.play('swing', { g: 0.13 * k, at: c + 0.7, pan: 0.15, dest: m.inside, hull: 0.4 }, 1); }
    if (k > 0.34) m.play('glass', { at: c + rnd(0.06, 0.2), gain: 0.3 * k, rate: rnd(0.85, 1.1), pan: side(), dest: m.inside, hull: 0.5, max: 3 }); if (k > 0.25) m.play('groan', { at: c + rnd(1.2, 2.2), gain: 0.2 * k, rate: rnd(0.75, 1), pan: side(), dest: m.inside, hull: 0.6, max: 2 });
  }
  pipeBurst(l, hull) { const { m } = this; m.play('pipeBang', { at: 0.28, gain: hull ? 0.42 : 0.05, rate: rnd(0.9, 1.12) * (l?.key === 'gauge' || l?.key === 'bank' ? 1.35 : 1), pan: clamp((l?.x || 0) * 0.5, -0.8, 0.8), dest: m.inside, hull: 0.4, max: 3 }); }
  leakClosed(l, hull) { if (!hull) return; const { m } = this, pan = clamp((l?.x || 0) * 0.45, -0.8, 0.8); m.play('valve', { gain: 0.13, rate: 0.85, pan, dest: m.inside, hull: 0.6 }); m.play('thunk', { at: 0.55, gain: 0.14, rate: 0.9, pan, dest: m.inside, hull: 0.6 }); }
  lights(on, hull) { if (!hull) return; const { m } = this; m.play('breaker', { at: on ? 0 : 0.12, gain: on ? 0.22 : 0.3, rate: on ? 1.05 : 0.9, pan: -0.55, dest: m.inside, hull: 0.8, max: 2 }); }
}
