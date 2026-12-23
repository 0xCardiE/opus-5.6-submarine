// Live layered sounds: every shot, blast, wave and groan is built from fresh noise and tones when it happens, so nothing repeats.
// Recipes ported from the sound engine of Eternal Patrol: Adriatic (github.com/0xCardiE/submarine), re-voiced for this mixer.
import { clamp } from '../core/math.js';
const R = Math.random, rnd = (a, b) => a + (b - a) * R();
const MAX = 150;                                                                   // live sources; quiet layers are dropped first

/** A patch = one sound made of many layers behind one gain. o: { g, pan, dest, lp, hull, sea, at, edge } */
class Patch {
  constructor(s, o) {
    const c = s.m.ctx, out = this.out = c.createGain(); this.s = s; this.c = c; this.at = c.currentTime + Math.max(0, o.at || 0) + 0.004; this.pan = o.pan || 0; this.edge = o.edge ?? 1; this.live = 0; this.nodes = [out]; s.patches.add(this);
    this.g = o.g ?? 1; out.gain.value = this.g * s.unit; let h = out;
    if (o.lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; f.Q.value = 0.4; out.connect(f); h = f; this.nodes.push(f); }
    h.connect(o.dest || s.m.sfx); for (const k of ['hull', 'sea']) if (o[k]) { const x = c.createGain(); x.gain.value = o[k]; h.connect(x); x.connect(s.m[k]); this.nodes.push(x); }
  }
  free(src, nodes) { this.live++; this.s.count++; src.onended = () => { src.onended = null; this.s.count--; src.disconnect(); for (const n of nodes) n.disconnect(); if (--this.live <= 0) this.end(); }; }
  end() { this.s.patches.delete(this); for (const n of this.nodes) n.disconnect(); }
  side(x) { const p = this.c.createStereoPanner(); p.pan.value = clamp(x ?? this.pan, -1, 1); p.connect(this.out); return p; }
  room(level) { return this.s.count < MAX * (level * this.g > 0.5 ? 1 : 0.6); }
  /** filtered noise burst: centre Hz, Q, level, attack, decay, delay, pan, pitch bend */
  n(hz, q, level, a, dur, t = 0, pan, bend = 1) {
    if (hz > 1000) level *= this.edge; if (!this.room(level)) return this; const { c } = this, t0 = this.at + t, src = c.createBufferSource(), f = c.createBiquadFilter(), v = c.createGain(), lr = this.side(pan);
    src.buffer = this.s.bed; src.loop = true; src.playbackRate.value = rnd(0.945, 1.055); const p = hz * rnd(0.96, 1.04); f.type = 'bandpass'; f.Q.value = q; f.frequency.value = p;
    if (bend !== 1) { f.frequency.setValueAtTime(p, t0); f.frequency.exponentialRampToValueAtTime(p * 1.12, t0 + a); f.frequency.exponentialRampToValueAtTime(Math.max(12, p * bend), t0 + a + dur * 0.78); }
    v.gain.setValueAtTime(0, t0); v.gain.linearRampToValueAtTime(level, t0 + a); v.gain.exponentialRampToValueAtTime(0.00001, t0 + a + dur);
    src.connect(f).connect(v).connect(lr); src.start(t0, R() * 3.8); src.stop(t0 + a + dur + 0.01); this.free(src, [f, v, lr]); return this;
  }
  /** gliding tone: whistles, engines, voices */
  h(hz, end, life, level, t = 0, pan, attack = 0.07) {
    if (!this.room(level * 6)) return this; const { c } = this, t0 = this.at + t, o = c.createOscillator(), v = c.createGain(), lr = this.side(pan);
    o.frequency.setValueAtTime(hz, t0); o.frequency.exponentialRampToValueAtTime(end, t0 + life); v.gain.setValueAtTime(0, t0); v.gain.linearRampToValueAtTime(level, t0 + attack * life); v.gain.linearRampToValueAtTime(level * 0.68, t0 + life * 0.65); v.gain.exponentialRampToValueAtTime(0.00001, t0 + life);
    o.connect(v).connect(lr); o.start(t0); o.stop(t0 + life); this.free(o, [v, lr]); return this;
  }
  /** struck steel: inharmonic partials that die at their own pace */
  ring(hz, level, t, decay, pan) {
    if (!this.room(level * 8)) return this; const { c } = this, t0 = this.at + t, lr = this.side(pan); 
    for (const k of [1, 1.53, 2.71, 4.23]) {
      const o = c.createOscillator(), v = c.createGain(), life = decay / Math.sqrt(k); o.frequency.setValueAtTime(hz * k, t0); o.frequency.exponentialRampToValueAtTime(hz * k * 0.93, t0 + life);
      v.gain.setValueAtTime(0.00001, t0); v.gain.linearRampToValueAtTime(level / k, t0 + 0.004); v.gain.exponentialRampToValueAtTime(0.00001, t0 + life); o.connect(v).connect(lr); o.start(t0); o.stop(t0 + life + 0.01);
      this.free(o, [v]);
    } this.nodes.push(lr); return this;
  }
  /** a breaker: noise whose brightness and level swell and fall */
  wash(dur, cut, level, t = 0, pan) {
    if (!this.room(level)) return this; const { c } = this, t0 = this.at + t, src = c.createBufferSource(), f = c.createBiquadFilter(), v = c.createGain(), lr = this.side(pan), top = dur * rnd(0.17, 0.41);
    src.buffer = this.s.bed; src.loop = true; src.playbackRate.value = rnd(0.9, 1.1); f.frequency.setValueAtTime(cut * 0.6, t0); f.frequency.linearRampToValueAtTime(cut, t0 + dur * 0.36); f.frequency.exponentialRampToValueAtTime(cut * 0.42, t0 + dur);
    v.gain.setValueAtTime(0, t0); v.gain.linearRampToValueAtTime(level, t0 + top); v.gain.linearRampToValueAtTime(0, t0 + dur); src.connect(f).connect(v).connect(lr); src.start(t0, R() * 3.8); src.stop(t0 + dur); this.free(src, [f, v, lr]); return this;
  }
}

/** Engine notes per ship type: shaft tone (Hz), beat (s). Slow heavy freighters, quick bright destroyers. */
const NOTE = { cargo: [58, 0.31], cargo_large: [46, 0.32], tanker: [42, 0.38], liner: [64, 0.28], destroyer: [108, 0.124], corvette: [88, 0.19], patrol: [96, 0.13], carrier: [52, 0.22], battleship: [34, 0.41] };

/** The recipes. p = Patch, d = distance (m). */
export const LIVE = {
  charge(p) { // depth charge
    p.n(320, 0.55, 3, 0.003, 0.48, 0, undefined, 0.26).n(51, 0.68, 10, 0.012, 3.8, 0, undefined, 0.54); for (let i = 1; i <= 3; i++) p.n(53 + i * 8, 1, 7 / i, 0.04, 1.9, i * 0.32, undefined, 0.67);
    p.n(490, 0.53, 1.35, 0.27, 3.7, 0.3, undefined, 0.38); for (let i = 0; i < 8; i++) p.n(rnd(430, 1630), 7, 0.93, 0.002, 0.32, rnd(0.06, 0.71), rnd(-1, 1), 0.75);
  },
  torpedo(p) { // warhead, second boom, plates tearing, spray
    p.n(720, 0.55, 3, 0.003, 0.48, 0, undefined, 0.26).n(76, 0.68, 10, 0.012, 3.8, 0, undefined, 0.54); for (let i = 1; i <= 3; i++) p.n(53 + i * 8, 1, 7 / i, 0.04, 1.9, i * 0.23, undefined, 0.67);
    p.n(490, 0.53, 1.35, 0.27, 3.7, 0.3, undefined, 0.38).n(171, 6, 2.4, 0.15, 2, 0.22, undefined, 0.38).n(97, 0.7, 5, 0.013, 2.8, rnd(0.72, 1.19), undefined, 0.49).n(992, 10, 1.57, 0.14, 1.6, 0.43, undefined, 0.27);
  },
  shell(p, d = 0) { // burst on a ship: crack, body, low roll, fragments, reflections that spread outwards
    const k = rnd(0.91, 1.09), lag = Math.min(0.4, d / 343 * 0.075), at = (o) => p.pan + o * (1 - Math.abs(p.pan));
    p.n(3250 * k, 0.57, 1.55, 0.001, 0.16, 0, undefined, 0.41).n(815 * k, 0.46, 2.38, 0.003, 0.54, 0.003, undefined, 0.34).n(235 * k, 0.63, 4.4, 0.009, 1.37, 0.006, undefined, 0.39).n(101 * k, 0.78, 7.6, 0.016, 2.13, 0.011, undefined, 0.48).n(57 * k, 1.1, 6.8, 0.042, 3.18, 0.025, p.pan * 0.73, 0.62).ring(151 * k, 0.065, 0.091, 0.85);
    for (let i = 0; i < 4; i++) p.n(rnd(950, 3350), 2.4, 0.51, 0.003, 0.33, 0.09 + i * 0.084 + rnd(0, 0.05), at(rnd(-0.2, 0.2)), 0.46);
    for (let i = 0; i < 4; i++) p.n((330 - i * 54) * k, 0.58, 2.25 - i * 0.36, 0.038, 2.19, 0.105 + lag + i * 0.126 + rnd(0, 0.038), at(i % 2 ? 0.38 : -0.38), 0.44);
  },
  deckGun(p) { // our own gun: crack, breech ring, brass on the deck, ram, echo that rolls away
    p.n(1700, 0.54, 2.35, 0.002, 0.37, 0).n(104, 0.9, 6, 0.007, 1.65).n(54, 1.4, 8, 0.042, 3.6); for (let i = 0; i < 5; i++) p.n(110 + i * 65, 0.65, 1.45, 0.03, 1.65, 0.1 + i * 0.089, i % 2 ? 0.53 : -0.53);
    p.n(68, 0.66, 5.4, 0.009, 1.57, 0.013, 0, 0.48).n(240, 3, 1.93, 0.031, 0.61, 0.094, -0.17, 0.43).ring(1120, 0.042, 1.17, 0.46, 0.66).n(790, 2, 0.74, 0.02, 0.28, 0.29, -0.16, 0.44);
    p.n(3500, 0.8, 0.82, 0.001, 0.12).n(73, 1.6, 3.8, 0.008, 0.53, 0.018).n(315, 1.1, 0.94, 0.045, 1.05, 0.26, -0.46).n(188, 1.3, 1.18, 0.065, 1.43, 0.47, 0.54);
  },
  farGun(p) { p.n(640, 0.54, 1.6, 0.003, 0.3).n(104, 0.9, 5, 0.012, 1.5).n(54, 1.4, 6, 0.05, 3); for (let i = 0; i < 4; i++) p.n(110 + i * 65, 0.65, 1.3, 0.04, 1.8, 0.16 + i * 0.17, p.pan * 0.5 + (i % 2 ? 0.4 : -0.4)); },
  flak(p, own) { const k = rnd(0.93, 1.07); p.n(2900 * k, 0.7, 1.05, 0.001, 0.055, 0, undefined, 0.42).n(640 * k, 0.7, 1.9, 0.001, 0.1, 0, undefined, 0.4).n(150 * k, 0.8, 3.1, 0.003, 0.17, 0.004, undefined, 0.42).n(1900, 6, 0.3, 0.002, 0.05, 0.06); if (own) p.n(2470, 32, 0.35, 0.002, 0.2, rnd(0.25, 0.4), 0.6).n(330, 0.7, 0.8, 0.03, 0.5, 0.05, -p.pan); },
  strike(p) { p.n(3300, 9, 0.5, 0.001, 0.09, 0, undefined, 0.5).n(1250, 7, 0.5, 0.001, 0.12, 0.01, undefined, 0.45); },
  splash(p) { p.n(480, 0.49, 2.5, 0.004, 0.54, 0, undefined, 0.23).n(130, 0.6, 3, 0.014, 1.29).n(1960, 0.58, 0.84, 0.21, 1.93, 0.39, undefined, 0.39).n(377, 0.7, 1.61, 0.22, 1.94, 0.76, undefined, 0.58); for (let i = 0; i < 9; i++) p.n(rnd(480, 1780), 1.1, 0.29, 0.025, 0.32, rnd(0.45, 1.7), p.pan + rnd(-0.4, 0.4)); },
  collision(p) { LIVE.scrape(p); p.n(82, 1.3, 7, 0.01, 1.8, 0, undefined, 0.51).n(483, 2, 2.4, 0.015, 0.96, 0.04, undefined, 0.35).ring(142, 0.27, 0.03, 2).n(1060, 12, 1.9, 0.13, 1.25, 0.04, undefined, 0.38); },
  scrape(p) { p.n(121, 6, 3.2, 0.12, 2.4, 0, undefined, 0.38); for (let i = 0; i < 6; i++) p.n(rnd(560, 1300), 18, 1.16, 0.038, 0.82, i * 0.137, undefined, 0.39); },
  dud(p) { p.n(240, 9, 1.8, 0.007, 0.73).n(900, 0.8, 0.58, 0.03, 0.35).ring(236, 0.12, 0.004, 1.5); },
  collapse(p, tall) { // a mast or funnel goes over the side
    const land = tall ? 1.32 : 0.89, at = (o) => p.pan + o * (1 - Math.abs(p.pan)); p.n(tall ? 690 : 338, 13, 2.8, 0.07, 1.36, 0, undefined, 0.32).n(178, 4, 3.3, 0.16, 1.35, 0.04, undefined, 0.48).n(1510, 7, 1.2, 0.02, 0.72, 0.21, undefined, 0.49).n(96, 0.84, 5.4, 0.008, 1.32, land).ring(tall ? 174 : 236, 0.19, land, 1.83);
    for (let j = 0; j < 8; j++) { const t = 0.08 + j * 0.16 + rnd(0, 0.07), x = at(rnd(-0.24, 0.24)); p.n(rnd(1400, 4500), 6.4, 0.84, 0.001, 0.31, t, x, 0.67); if (j % 3 === 0) p.ring(rnd(780, 1740), 0.067, t, 0.91, x); } p.n(387, 0.61, 1.62, 0.04, 0.86, land + 0.14).n(1950, 0.74, 0.65, 0.11, 1.12, land + 0.23);
  },
  sink(p) { p.n(119, 11, 3, 0.3, 3, 0, undefined, 0.36).n(690, 21, 1.5, 0.19, 2, 0.23, undefined, 0.33).n(92, 0.84, 4, 0.013, 2, 0.85, undefined, 0.58).n(870, 0.61, 0.85, 0.55, 3.1, 0.69, undefined, 0.38); for (let i = 0; i < 11; i++) { const f = rnd(120, 560); p.h(f, f * 1.72, rnd(0.1, 0.28), 0.032, rnd(0.8, 2.8)); } },
  /** one stage of a dying hull: frames that sing, then plates that go one by one */
  strain(p, stage) {
    if (stage < 10) { const f = [197, 263, 178, 225][stage % 4]; for (const r of [1, 1.51, 2.04, 3.83]) p.n(f * r, 39, 2.7 / Math.sqrt(r), 0.38, 3.35, 0.04 * r, undefined, 0.51); p.n(87, 7, 4, 0.23, 4.6, 0.24, undefined, 0.65); for (let j = 0; j < 4; j++) p.n(640 + j * 43, 22, 0.67, 0.012, 0.51, 0.73 + j * 0.115, undefined, 0.72); }
    if ([4, 7, 9, 10, 11].includes(stage)) p.n(67, 1.6, 6, 0.15, 4.8).n(420, 0.72, 1.54, 0.8, 4.6, 0.11).n(1650, 0.83, 0.84, 1.2, 3.5, 0.28);
  },
  pressure(p) { p.n(78, 11, 2, 0.26, 3.6, 0, undefined, 0.63); for (let i = 0; i < 5; i++) p.n(340 - i * 29, 23, 0.82, 0.023, 0.47, 0.12 + i * 0.092, undefined, 0.69); p.n(423, 37, 0.36, 0.15, 1.8, 0.22, -p.pan, 0.82); },
  frames(p) { const f = rnd(230, 410); for (let j = 0; j < 6; j++) p.n(f * (1 - 0.027 * j), 24, 0.56, 0.035, 0.43, j * 0.075); p.n(102, 6, 0.83, 0.08, 0.91, 0.2); },
  fire(p) { p.n(141, 0.56, 1.88, 0.18, 2.47).n(860, 0.72, 0.65, 0.11, 1.57); for (let i = 0; i < 10; i++) p.n(rnd(1100, 4200), 1.2, rnd(0.22, 0.64), 0.002, 0.16, rnd(0, 0.8), undefined, 0.58); if (R() < 0.24) p.n(79, 0.8, 3, 0.013, 1.55, 0.61, undefined, 0.46); },
  wind(p) { p.n(274, 0.76, 1.07, 0.62, 3.9).n(854, 19, 0.4, 0.55, 2.74, 0.19, undefined, 0.69); for (let i = 0; i < 10; i++) p.n(rnd(1700, 4900), 11, 0.42, 0.001, 0.12, rnd(0, 1.7), rnd(-1, 1), 0.67); p.n(364, 0.45, 1.33, 0.16, 2.36, 1.12, undefined, 0.33); },
  breaker(p, storm) { const T = rnd(2.7, 5.7), x = rnd(-0.75, 0.75); p.wash(T, rnd(240, 620), 0.34 + 0.12 * storm, 0, x).wash(T * 0.76, rnd(1200, 3200), rnd(0.075, 0.133), 0.25, -x); return T; },
  spray(p, k) { const x = R() > 0.5 ? 0.82 : -0.82; p.wash(1.8 + k, 2900, 0.05 + 0.18 * k, 0, x).n(210, 0.85, 0.7, 0.13, 1.35, 0, x); },
  rain(p) { for (const x of [-0.65, 0.65]) p.wash(3.8, 7300, 0.17, 0, x); },
  patter(p) { for (let i = 0; i < 9; i++) p.n(rnd(2600, 6200), 5, rnd(0.1, 0.5), 0.001, 0.04, rnd(0, 0.5), rnd(-0.9, 0.9), 0.7); },
  hullWater(p) { const x = rnd(-0.8, 0.8); p.n(770, 0.72, 0.27, 0.15, 1.6, 0, x); for (let j = 0; j < 7; j++) p.n(rnd(400, 2300), 5, 0.25, 0.006, rnd(0.12, 0.4), rnd(0, 0.32), x); },
  diesel(p, rate) { const f = 49 * rate, st = 0.092 / rate; for (let i = 0; i < 4; i++) p.n(f * 1.6, 2, (i ? 1 : 1.55) * 0.83, 0.012, st * 2.85, st * i, undefined, 0.68).n(740, 1.3, 0.28, 0.006, st * 1.6, st * i, undefined, 0.63); p.h(f, f * 1.01, st * 4, 0.062).h(f * 2.04, f * 2, st * 4, 0.028); return st * 4; },
  ship(p, type, rate) { // machinery and screws of a ship that passes in the open
    const [n, beat] = NOTE[type] || NOTE.cargo, f = n * rate, st = beat / rate; p.h(f, f * 1.01, st * 4, 0.062).h(f * 2.04, f * 2, st * 4, 0.028); for (let i = 0; i < 4; i++) { p.n(f * 1.6, 2, (i ? 1 : 1.55) * 1.1, 0.012, st * 2.85, st * i, undefined, 0.68).n(410, 1.3, 0.16, 0.006, st * 1.6, st * i, undefined, 0.63); if (rate > 1) p.n(1220, 0.65, 0.36 * (rate - 0.85), 0.04, st * 3, st * i); } return st * 4;
  },
  plane(p, rate) { for (let i = 1; i <= 5; i++) p.h(89 * i * rate, 87 * i * rate, 0.55, 0.084 / i, 0, undefined, 0.3); p.n(342, 0.58, 1.15, 0.12, 0.87, 0, undefined, 0.82); },
  whistle(p) { p.h(1850, 620, 2.7, 0.05); },
  scope(p) { p.n(325, 8, 1.22, 0.13, 1.45, 0, undefined, 1.74).n(945, 2, 0.64, 0.003, 0.33, 0.6).n(130, 3, 1.4, 0.003, 0.53, 0.61); },
  rotate(p) { p.n(419, 9, 0.56, 0.05, 0.52, 0, undefined, 1.13).n(1140, 11, 0.32, 0.004, 0.11); },
  leak(p) { p.n(2450, 0.65, 0.45, 0.12, 2.2).n(346, 0.7, 1.08, 0.24, 2.6); for (let i = 0; i < 4; i++) p.n(91, 4, 1.34, 0.04, 0.65, 0.31 * i, undefined, 0.61).n(3320, 1, 0.33, 0.001, 0.062, rnd(0, 0.51)); },
  hammer(p) { for (const d of [0, 0.38, 0.84]) p.n(185, 8, 0.64, 0.005, 0.35, d).n(1270, 23, 0.38, 0.004, 0.61, d); },
  dock(p) { for (const r of [1, 2.02, 3.04]) p.h(129 * r, 125 * r, 1.85, 0.115 / r); for (const r of [1, 2.01, 2.64, 4.14]) for (let j = 0; j < 2; j++) p.n(330 * r, 110, 0.63 / r, 0.025, 4.6, 3 + j * 1.6); }, // ship's horn, then a buoy bell
  drum(p) { p.n(340, 1.6, 0.68, 0.11, 0.44, 0, 0.21, 1.9).n(860, 4, 0.79, 0.002, 0.18, 0.77, -0.13).n(195, 2, 1.6, 0.002, 0.28, 0.94, -0.08).n(2470, 32, 0.5, 0.002, 0.28, 0.1, 0.5); },
};

export class Synth {
  constructor(m) {
    this.m = m; this.count = 0; this.patches = new Set(); this.unit = 0.62; const c = m.ctx, b = this.bed = c.createBuffer(1, c.sampleRate * 4, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = R() * 2 - 1;
  }
  /** play(name, patch options, ...recipe arguments) -> what the recipe returns (often its length in s) */
  play(name, o, ...a) { if (!((o.g ?? 1) > 0.004) || this.count > MAX) return undefined; const p = new Patch(this, o), r = LIVE[name](p, ...a); if (!p.live) p.end(); return r; }
  /** fade everything that still sounds or waits (mission left) */
  killAll() { const t = this.m.now; for (const p of this.patches) { p.out.gain.cancelScheduledValues(t); p.out.gain.setTargetAtTime(0, t, 0.08); } }
}
