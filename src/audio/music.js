// Original score, sequenced live from baked instruments. D minor.
//  menu   : an eight-bar elegy for solo cello over low strings and piano
//  game   : four stems on one 100 bpm grid, crossfaded by world.alert (0 calm, 1 uneasy, 2 pulse, 3 chase)
//  stings : victory, defeat, detected, contact lost
import { damp } from '../core/math.js';
const f = (n) => 440 * Math.pow(2, (n - 69) / 12);       // MIDI note -> Hz
const BASE = { mStrings: 73.416, mStringsHi: 293.66, mCello: 146.83, mHorn: 146.83, mBell: 440, mPiano: 73.416, mSpic: 73.416, mTaiko: 1, mTimp: 73.416, mHeart: 1, mGong: 1, mTick: 1, mSwell: 1 };
const D1 = 26, D2 = 38, A2 = 45, D3 = 50;

// Menu theme, 4/4 at 60 bpm: [beat, midi, beats]
const THEME = [[0, 57, 1], [1, 62, 2], [3, 64, 1], [4, 65, 3], [7, 64, .5], [7.5, 62, .5], [8, 58, 1], [9, 67, 2], [11, 65, 1], [12, 64, 2], [14, 62, 1], [15, 61, 1],
  [16, 57, 1], [17, 62, 2], [19, 64, 1], [20, 65, 1], [21, 69, 3], [24, 70, 1.5], [25.5, 69, .5], [26, 67, 1], [27, 64, 1], [28, 62, 4]];
const CHORDS = [[38, 45, 53], [34, 46, 53], [31, 46, 50], [33, 45, 49], [38, 45, 53], [29, 45, 53], [31, 46, 52], [38, 45, 50]]; // Dm Bb Gm A Dm F Gm6 Dm
const COUNTER = [[0, 69, 4], [4, 70, 4], [8, 70, 2], [10, 69, 2], [12, 69, 4], [16, 69, 4], [20, 72, 4], [24, 74, 2], [26, 70, 2], [28, 69, 4]];

export class Music {
  constructor(m) {
    this.m = m; const G = (v) => { const g = m.ctx.createGain(); g.gain.value = v; g.connect(m.music); return g; };
    this.menuG = G(0); this.L = [G(0), G(0), G(0), G(0)]; this.w = [0, 0, 0, 0]; this.menuW = 0; this.sting = G(0.85);
    this.mode = 'off'; this.next = 0; this.step = 0; this.menuNext = 0; this.pass = 0; this.quietUntil = 0; this.lastSting = -99;
  }
  /** note on an instrument; t = absolute context time */
  note(inst, midi, t, dur, gain, dest, { a = 0.05, r = 0.3, lp = 0, pan = 0, hall = 0.35, vib = 0 } = {}) {
    const m = this.m, c = m.ctx, src = c.createBufferSource(), g = c.createGain(), nodes = [src, g], looped = ['mStrings', 'mStringsHi', 'mCello', 'mHorn'].includes(inst);
    if (t < c.currentTime) t = c.currentTime; src.buffer = m.bank.get(inst); src.loop = looped; const rate = BASE[inst] === 1 ? midi || 1 : f(midi) / BASE[inst]; src.playbackRate.value = rate;
    if (vib) src.playbackRate.setTargetAtTime(rate * vib, t + dur * 0.5, dur * 0.4);
    let h = src; if (lp) { const b = c.createBiquadFilter(); b.type = 'lowpass'; b.Q.value = 0.4; b.frequency.setValueAtTime(lp * 0.45, t); b.frequency.linearRampToValueAtTime(lp, t + Math.max(a, 0.02) * 1.5); h.connect(b); h = b; nodes.push(b); }
    h.connect(g); g.gain.value = 0; const end = t + dur;
    if (looped) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + a); g.gain.setValueAtTime(gain, Math.max(end, t + a)); g.gain.setTargetAtTime(0, Math.max(end, t + a), r / 3); }
    else { g.gain.setValueAtTime(gain, t); if (dur) g.gain.setTargetAtTime(0, end, r / 3); }
    h = g; if (pan) { const p = c.createStereoPanner(); p.pan.value = pan; g.connect(p); h = p; nodes.push(p); }
    h.connect(dest); if (hall) { const s = c.createGain(); s.gain.value = hall; h.connect(s); nodes.push(s); s.connect(this.hallFor(dest)); }
    const stop = looped ? Math.max(end, t + a) + r * 2.4 : dur ? end + r * 2.4 : 0; src.start(t, looped ? Math.random() * 1.5 : 0); if (stop) src.stop(stop);
    const V = { name: inst, src, g, nodes, t0: t, gain, dying: false, music: true, menu: dest === this.menuG }; m.voices.add(V); src.onended = () => { m.voices.delete(V); for (const n of nodes) n.disconnect(); src.onended = null; };
  }
  hallFor(dest) { // reverb send that follows the stem fader
    if (!dest._hall) { dest._hall = this.m.ctx.createGain(); dest._hall.gain.value = dest.gain.value; dest._hall.connect(this.m.hall); } return dest._hall;
  }
  fader(g, v, tau) { const n = this.m.now; if (Math.abs((g._v ?? -1) - v) < 0.002) return; g._v = v; g.gain.setTargetAtTime(v, n, tau); this.hallFor(g).gain.setTargetAtTime(v, n, tau); }

  update(dt, mode, alert, silent) {
    const { m } = this, t = m.now; if (t < this.quietUntil) mode = 'off';
    if (mode !== this.mode) { if (this.mode === 'menu') for (const v of m.voices) if (v.menu) m.kill(v, 0.5); // the theme is laid down bars ahead
      if (mode === 'menu') { this.menuNext = t + 0.4; this.pass = 0; } if (mode === 'game') { this.next = t + 0.3; this.step = 0; } this.mode = mode; }
    const tm = mode === 'menu' ? 1 : 0; this.menuW = damp(this.menuW, tm, tm ? 1.2 : 0.9, dt); this.fader(this.menuG, this.menuW < 0.004 ? 0 : this.menuW, 0.08);
    for (let i = 0; i < 4; i++) { // stems: louder quickly, quieter slowly
      const on = mode === 'game' ? [[.72, .62, .36, .18], [0, .75, .45, .25], [0, 0, .72, .5], [0, 0, 0, .72]][i][alert] * (silent ? [1, .9, .8, .75][i] : 1) : 0;
      this.w[i] = damp(this.w[i], on, on > this.w[i] ? 0.9 : mode === 'game' ? 0.3 : 1, dt); this.fader(this.L[i], this.w[i] < 0.004 ? 0 : this.w[i], 0.08);
    }
    const ahead = 0.25;
    if (mode === 'menu' && t + ahead > this.menuNext) { this.menuPass(this.menuNext, this.pass++); this.menuNext += this.pass % 2 ? 32 : 40; }
    if (mode === 'game') { if (this.next < t - 0.5) this.next = t + 0.05; while (this.next < t + ahead) { this.tick(this.step++, this.next); this.next += 0.15; } }
  }
  // the whole eight bars are laid down at once (about 60 short-lived nodes); the stem fader silences them if the menu is left
  menuPass(t, n) {
    const B = 1, g = this.menuG, second = n % 2 === 1;
    CHORDS.forEach((c, i) => {
      const s = t + i * 4 * B; c.forEach((k, j) => this.note('mStrings', k, s, 4.1 * B, [.17, .11, .1][j], g, { a: 1.1, r: 1.8, lp: 800, pan: [0, -.35, .35][j] }));
      this.note('mPiano', c[0] < 33 ? c[0] + 12 : c[0], s, 0, .15, g, { hall: .6 }); if (i % 2) this.note('mPiano', c[2] + 12, s + 2 * B, 0, .05, g, { hall: .8, pan: .3 });
    });
    for (const [b, k, d] of THEME) { this.note('mCello', k, t + b * B + (second ? 0.02 : 0), d * B * 0.96, .19, g, { a: d > 1 ? .22 : .12, r: .5, lp: second ? 1700 : 1250, pan: -.1, hall: .55 }); if (second) this.note('mHorn', k - 12, t + b * B, d * B * 0.95, .055, g, { a: .25, r: .5, lp: 800, pan: .25, hall: .6 }); }
    if (second) for (const [b, k, d] of COUNTER) this.note('mStringsHi', k, t + b * B, d * B, .032, g, { a: 1.2, r: 1.6, lp: 1500, pan: .3, hall: .8 });
    for (const b of [0, 16]) this.note('mTimp', D2, t + b * B, 0, .1, g, { hall: .6 });
    this.note('mBell', 69, t + 30 * B, 0, .05, g, { hall: 1.6, pan: .4 }); if (second) { this.note('mBell', 69, t + 35 * B, 0, .035, g, { hall: 1.8, pan: -.4 }); this.note('mStrings', D2, t + 32 * B, 7, .1, g, { a: 2, r: 3, lp: 420 }); }
  }
  // one 16th note at 100 bpm = 0.15 s; bar = 16 steps = 2.4 s
  tick(n, t) {
    const [A, B, C, D] = this.L, s = n % 16, bar = Math.floor(n / 16), on = (i) => this.w[i] > 0.02, rnd = Math.random;
    if (on(0) && s === 0) {
      if (bar % 4 === 0) { const root = [D1, D1, 34 - 12, D1][(bar / 4) % 4] + 12; this.note('mStrings', root, t, 10.2, .14, A, { a: 3, r: 4.5, lp: 420 }); this.note('mStrings', root + 7, t + 1, 8.6, .055, A, { a: 3.5, r: 4, lp: 560, pan: .3 }); if (rnd() < .5) this.note('mStringsHi', [69, 65, 64, 62][Math.floor(rnd() * 4)], t + 3, 5, .013, A, { a: 3, r: 3.5, lp: 900, pan: -.4, hall: 1.2 }); }
      if (bar % 7 === 3) { const k = [[69, 76], [74, 69], [69, 77], [65, 69]][Math.floor(rnd() * 4)]; this.note('mBell', k[0], t, 0, .05, A, { hall: 2, pan: -.3 }); this.note('mBell', k[1], t + 1.8, 0, .036, A, { hall: 2, pan: .35 }); if (rnd() < .5) this.note('mPiano', D2, t + 3.6, 0, .07, A, { hall: 1.2 }); }
    }
    if (on(1)) { // uneasy: minor-second cluster that breathes, distant pulse
      if (s === 0 && bar % 4 === 2) { this.note('mStringsHi', 62, t, 6.4, .026, B, { a: 2.8, r: 2.5, lp: 1100, pan: -.4, hall: .9 }); this.note('mStringsHi', 63, t + .4, 6, .022, B, { a: 3.2, r: 2.5, lp: 1100, pan: .4, hall: .9, vib: .985 }); }
      if (s === 0 && bar % 4 === 0) this.note('mHorn', bar % 8 ? 39 : 38, t, 3.6, .07, B, { a: 1.4, r: 2, lp: 420, hall: .8 });
      if (s === 0 && bar % 2 === 0) { this.note('mTimp', D2, t, 0, .085, B, { hall: .7 }); this.note('mTimp', D2, t + .45, 0, .045, B, { hall: .7 }); }
      if (s === 8 && bar % 4 === 1) this.note('mPiano', 39, t, 0, .06, B, { hall: 1 });
    }
    if (on(2)) { // pulse: heartbeat at half tempo, muted ostinato
      if (s === 0 || s === 8) this.note('mHeart', 1, t, 0, s ? .2 : .24, C, { hall: .12 });
      if (s % 2 === 0) { const o = [38, 38, 39, 38, 38, 36, 38, 41][s / 2] + (bar % 8 > 5 ? 1 : 0); this.note('mSpic', o, t, 0, (s % 8 === 0 ? .16 : .1) * (.9 + .2 * rnd()), C, { hall: .3, lp: 1700, pan: -.2 }); }
      if (s === 0 && bar % 4 === 0) this.note('mStrings', [38, 39, 34, 37][(bar / 4) % 4], t, 9, .12, C, { a: 1.6, r: 1.4, lp: 800, pan: .15 });
    }
    if (on(3)) { // chase: taiko pattern, driving low strings, horn clusters
      const p = [1, 0, 0, .55, 0, 0, .75, 0, 0, .5, 0, 0, .8, 0, .45, .35][s], f2 = bar % 4 === 3 && s > 9 ? .5 + (s - 9) * .07 : 0; if (p || f2) this.note('mTaiko', .94 + rnd() * .04 + (s % 4 ? .12 : 0), t, 0, .25 * Math.max(p, f2) * (.9 + .15 * rnd()), D, { hall: .25, pan: s % 4 ? .25 : -.12 });
      const o = [38, 38, 50, 38, 39, 38, 38, 41, 38, 38, 50, 38, 37, 38, 39, 41][s] + [0, 0, 1, -1][(bar >> 1) % 4]; this.note('mSpic', o, t, 0, (s % 4 === 0 ? .22 : .13) * (.9 + .2 * rnd()), D, { hall: .25, lp: 3400, pan: .2 });
      if (s % 4 === 2) this.note('mTick', 1, t, 0, .03, D, { hall: .3, pan: .5 });
      if (s === 0 && bar % 2 === 0) { const r = [38, 38, 39, 37][(bar >> 1) % 4]; for (const [k, g] of [[r, .11], [r + 7, .07], [r + 13, .045]]) this.note('mHorn', k, t, 1.5, g, D, { a: .06, r: .9, lp: 2000, hall: .6, pan: -.25 }); this.note('mTimp', 38, t, 0, .2, D, { hall: .4 }); }
      if (s === 8 && bar % 4 === 1) { this.note('mStringsHi', 74, t, 2.6, .03, D, { a: .5, r: 1, lp: 2600, hall: .7, pan: .3, vib: 1.02 }); this.note('mStringsHi', 75, t, 2.6, .028, D, { a: .5, r: 1, lp: 2600, hall: .7, pan: -.3 }); }
    }
  }
  detected() { const t = this.m.now; if (t - this.lastSting < 14) return; this.lastSting = t; this.note('mSwell', 1, t, 0, .3, this.sting, { hall: .5 }); this.note('mGong', 1.1, t + 2.55, 0, .16, this.sting, { hall: .3 }); }
  stab() { const t = this.m.now; if (t - this.lastSting < 6) return; this.lastSting = t; for (const [k, g] of [[26, .2], [38, .17], [45, .1], [51, .08], [56, .05]]) this.note('mHorn', k, t, .5, g, this.sting, { a: .03, r: 1.2, lp: 1700, hall: .8 }); this.note('mTaiko', .85, t, 0, .4, this.sting, { hall: .5 }); this.note('mGong', .95, t, 0, .12, this.sting); }
  relief() { const t = this.m.now; for (const [k, d] of [[50, 0], [57, .5], [62, 1]]) this.note('mStrings', k, t + d, 3.4 - d, .07, this.sting, { a: 1, r: 2.6, lp: 600, hall: .8 }); this.note('mBell', 69, t + 1.6, 0, .045, this.sting, { hall: 1.8 }); }
  victory() { // Dm - Bb - F - C - D major
    const t = this.m.now + 0.9, g = this.sting; this.quietUntil = t + 13;
    [[[26, 38, 50, 57, 65], 0, 1.7], [[34, 41, 50, 58, 65], 1.7, 1.7], [[29, 41, 53, 57, 65], 3.4, 1.7], [[36, 43, 52, 60, 67], 5.1, 1.7], [[26, 38, 54, 57, 66], 6.8, 4]].forEach(([c, s, d], i) => { c.forEach((k, j) => { this.note(j > 2 ? 'mHorn' : 'mStrings', k, t + s, d, [.2, .16, .11, .1, .1][j], g, { a: i ? .18 : .4, r: i === 4 ? 3.5 : .7, lp: 1100 + i * 260, pan: (j - 2) * .2, hall: .6 }); }); this.note('mTimp', c[0] < 33 ? c[0] + 12 : c[0], t + s, 0, .26, g, { hall: .5 }); });
    for (const [k, s, d] of [[69, 0, 1.7], [70, 1.7, 1.2], [69, 2.9, .5], [72, 3.4, 1.7], [76, 5.1, 1.1], [74, 6.2, .6], [74, 6.8, 4]]) this.note('mStringsHi', k, t + s, d, .06, g, { a: .15, r: s > 6.5 ? 3.5 : .5, lp: 2600, hall: .8 });
    for (let i = 0; i < 10; i++) this.note('mTimp', 38, t + 5.9 + i * .09, .05, .06 + i * .014, g, { r: .1 });
  }
  defeat() { // falling line D C Bb A over a gong, then only the low strings are left
    const t = this.m.now + 1.6, g = this.sting; this.quietUntil = t + 14; this.note('mGong', .8, t, 0, .3, g, { hall: .4 });
    [[62, 38, 0, 2.2], [60, 36, 2.2, 2.2], [58, 34, 4.4, 2.2], [57, 33, 6.6, 1.6], [50, 26, 8.4, 3.6]].forEach(([a, b, s, d], i) => { this.note('mCello', a, t + s, d, .2, g, { a: .3, r: i === 4 ? 3.5 : .8, lp: 1100 - i * 130, hall: .8 }); this.note('mStrings', b, t + s, d, .2, g, { a: .6, r: i === 4 ? 4 : 1, lp: 420 }); this.note('mStrings', b + 7, t + s, d, .08, g, { a: .8, r: 1.4, lp: 420, pan: .3 }); });
    this.note('mTimp', 38, t + 8.4, 0, .2, g, { hall: .6 }); this.note('mHeart', .85, t + 10.4, 0, .3, g); this.note('mHeart', .8, t + 12, 0, .2, g);
  }
  stop() { this.mode = 'off'; this.menuW = 0; this.w.fill(0); for (const g of [this.menuG, ...this.L]) { g._v = undefined; this.fader(g, 0, 0.1); } }
}
