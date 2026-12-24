// Buses, reverbs, limiter, one-shot voices and persistent loops.
import { clamp } from '../core/math.js';
import { impulse } from './dsp.js';

/** Smoothed AudioParam write that skips tiny changes, so per-frame calls stay cheap. */
export function glide(param, v, now, tau = 0.15) {
  const l = param._v; if (l !== undefined && Math.abs(v - l) <= Math.abs(l) * 0.008 + 1e-5) return;
  param._v = v; param.setTargetAtTime(v, now, tau);
}

/*  routing
      sfx (outside world) -> outLP (muffled when we are inside / submerged) -+
      amb, hydro, ping, inside, ui ------------------------------------------+-> world -> shock LP -> duck --+-> sum -> glue comp -> soft clip -> volume -> out
      hull / sea reverb returns ---------------------------------------------+        music -> musicDuck ----+                                             */
export class Mixer {
  constructor(ctx, bank) {
    this.ctx = ctx; this.bank = bank; this.voices = new Set(); this.loops = new Set(); this.volume = 0.8; this.muted = false;
    const G = (v = 1, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
    this.out = G(this.volume, ctx.destination);
    const clip = ctx.createWaveShaper(), n = 2049, c = new Float32Array(n); // linear to 0.7, then a smooth knee that never passes 0.97
    for (let i = 0; i < n; i++) { const x = (i / (n - 1) * 2 - 1) * 2, a = Math.abs(x); c[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.27 * Math.tanh((a - 0.7) / 0.27)); }
    clip.curve = c; clip.connect(this.out);
    const pre = G(0.5, clip);                                    // the curve covers -2..2
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.knee.value = 14; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.28; comp.connect(pre);
    const shelf = ctx.createBiquadFilter(); shelf.type = 'lowshelf'; shelf.frequency.value = 105; shelf.gain.value = -9.5; // the weight sits at 100-1000 Hz, where small speakers can play it
    shelf.connect(comp);
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 30; hp.Q.value = 0.6; const body = ctx.createBiquadFilter(); body.type = 'peaking'; body.frequency.value = 900; body.Q.value = 0.5; body.gain.value = 2.5; hp.connect(body); body.connect(shelf);
    this.trim = G(0.85, hp);                                     // compensates the compressor's built-in make-up gain
    this.duckG = G(1, this.trim); this.talkG = G(1, this.duckG); this.shock = ctx.createBiquadFilter(); this.shock.type = 'lowpass'; this.shock.frequency.value = 20000; this.shock.Q.value = 0.3; this.shock.connect(this.talkG);
    this.world = G(1, this.shock); this.hushM = G(1, this.trim); this.musicDuck = G(1, this.hushM); this.musicVol = G(1, this.musicDuck); this.music = G(1, this.musicVol);
    this.outLP = ctx.createBiquadFilter(); this.outLP.type = 'lowpass'; this.outLP.frequency.value = 18000; this.outLP.Q.value = 0.5; this.outLP.connect(this.world);
    this.sfx = G(1, this.outLP); this.amb = G(1, this.world); this.hushH = G(1, this.world); this.hydro = G(1, this.hushH); this.hushP = G(1, this.world); this.ping = G(1, this.hushP); this.inside = G(1, this.world); this.ui = G(1, this.trim);
    this.open = G(0.5, this.amb); this.hushR = G(1, this.inside); this.room = G(0.55, this.hushR); // trims for the continuous layers only; hushM, hushR, hushH: attack.js takes music, machines and screws down
    const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -8; lim.knee.value = 5; lim.ratio.value = 14; lim.attack.value = 0.001; lim.release.value = 0.11; lim.connect(G(0.92, pre)); const low = ctx.createBiquadFilter(); low.type = 'lowshelf'; low.frequency.value = 88; low.gain.value = -7; low.connect(lim); const mid = ctx.createBiquadFilter(); mid.type = 'peaking'; mid.frequency.value = 235; mid.Q.value = 0.55; mid.gain.value = 5.5; mid.connect(low); this.blast = G(1, mid); this.still = false; // blows on the hull go round the shelf and the slow compressor, so they keep their weight (at 100-400 Hz: small speakers can play it); their own limiter holds a whole pattern
    const verb = (kind, level, to) => { const conv = ctx.createConvolver(), d = impulse(ctx.sampleRate, kind), b = ctx.createBuffer(2, d[0].length, ctx.sampleRate); b.copyToChannel(d[0], 0); b.copyToChannel(d[1], 1); conv.buffer = b; conv.connect(G(level, to)); const s = G(1, conv); return s; };
    this.hull = verb('hull', 0.9, this.world); this.sea = verb('sea', 1.1, this.outLP); this.hall = verb('sea', 1.0, this.music);
  }
  get now() { return this.ctx.currentTime; }
  setVolume(v) { this.volume = clamp(v); this.applyVolume(); }
  setMuted(b) { this.muted = !!b; this.applyVolume(); }
  applyVolume() { this.out.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.now, 0.03); }
  /** Pull the ambience and/or music down for a moment. */
  duck(amount = 0.5, hold = 0.4, release = 1.2, at = 0) {
    const t = this.now + at, p = this.musicDuck.gain; p.cancelScheduledValues(t); p.setTargetAtTime(1 - amount, t, 0.05); p.setTargetAtTime(1, t + hold, release / 3);
  }
  /** A blow on the hull pushes everything else aside for a moment: loud without a higher peak. */
  blow(k, at = 0) { const t = this.now + at, p = this.duckG.gain; p.cancelScheduledValues(t); p.setTargetAtTime(1 - 0.8 * clamp(k), t, 0.008); p.setTargetAtTime(1, t + 0.18 + 0.25 * k, 0.35 + 0.5 * k); }
  /** The crew speaks: the world steps back for as long as the line lasts. */
  talk(dur) { const t = this.now, p = this.talkG.gain; p.cancelScheduledValues(t); p.setTargetAtTime(0.5, t, 0.04); p.setTargetAtTime(1, t + dur, 0.22); }
  /** Stunned ears after a very near detonation: everything goes dull, then clears. */
  shocked(k, at = 0) {
    const t = this.now + at, f = this.shock.frequency; f.cancelScheduledValues(t); f.setTargetAtTime(20000 - 19300 * Math.min(1, k), t + 0.35, 0.12); f.setTargetAtTime(20000, t + 0.9 + 1.4 * k, 0.9);
  }
  /** One-shot. o: { at (s from now), gain, rate, pan, lp (Hz), hp (Hz), dest (bus), hull, sea, hall (sends), v (variant), max (per-name limit), off, dur, fade } */
  play(name, o = {}) {
    const { ctx } = this, gain = o.gain ?? 1; if (!(gain > 0.0008)) return null;
    let same = 0, fx = 0, old = null; for (const v of this.voices) { if (!v.music) fx++; if (v.name !== name || v.dying || v.music) continue; same++; if (!old || v.t0 < old.t0) old = v; }
    if (same >= (o.max ?? 4)) this.kill(old); else if (fx > 44) { old = null; for (const v of this.voices) if (!v.dying && !v.music && (!old || v.gain < old.gain)) old = v; if (old && old.gain < gain) this.kill(old); else return null; }
    const t0 = this.now + Math.max(0, o.at || 0) + 0.002, src = ctx.createBufferSource(), g = ctx.createGain(), nodes = [src, g];
    src.buffer = this.bank.get(name, o.v); src.playbackRate.value = o.rate ?? 1; g.gain.value = gain; let h = src;
    for (const [type, f] of [['lowpass', o.lp], ['highpass', o.hp]]) if (f && f < 15000) { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = 0.4; h.connect(b); h = b; nodes.push(b); }
    h.connect(g); h = g;
    if (o.pan) { const p = ctx.createStereoPanner(); p.pan.value = clamp(o.pan, -1, 1); g.connect(p); h = p; nodes.push(p); }
    h.connect(o.dest || this.sfx);
    for (const s of ['hull', 'sea', 'hall']) if (o[s]) { const x = ctx.createGain(); x.gain.value = o[s]; h.connect(x); x.connect(this[s]); nodes.push(x); }
    const V = { name, src, g, nodes, t0, gain, dying: false, music: !!o.music };
    src.onended = () => { this.voices.delete(V); for (const x of nodes) x.disconnect(); src.onended = null; };
    if (o.dur) { const f = o.fade ?? 0.1; g.gain.setValueAtTime(gain, t0 + o.dur); g.gain.linearRampToValueAtTime(0, t0 + o.dur + f); src.start(t0, o.off || 0); src.stop(t0 + o.dur + f + 0.01); } else src.start(t0, o.off || 0);
    this.voices.add(V); return V;
  }
  kill(v, tau = 0.02) {
    if (!v || v.dying) return; v.dying = true; const t = this.now; v.g.gain.cancelScheduledValues(t); v.g.gain.setTargetAtTime(0, t, tau); try { v.src.stop(t + tau * 7); } catch { /* already ended */ }
  }
  loop(name, o) { const l = new Loop(this, name, o); this.loops.add(l); return l; }
  killAll(tau = 0.15) { for (const v of this.voices) this.kill(v, tau); for (const l of this.loops) l.set(0); }
}
/** Looped layer that only exists while audible. stereo: two decorrelated copies of the same buffer. */
export class Loop {
  constructor(m, name, { dest, filter, f = 1000, q = 0.7, pan = 0, stereo = 0, hull = 0, tau = 0.4 } = {}) { Object.assign(this, { m, name, dest: dest || m.amb, filter, f, q, pan, stereo, hull, tau, live: null, zero: 0 }); }
  start() {
    const { m } = this, c = m.ctx, g = c.createGain(), nodes = [g]; g.gain.value = 0; let tail = g, head = g, flt = null, pn = null;
    if (this.filter) { flt = c.createBiquadFilter(); flt.type = this.filter; flt.frequency.value = this.f; flt.Q.value = this.q; flt.connect(g); head = flt; nodes.push(flt); }
    if (!this.stereo) { pn = c.createStereoPanner(); pn.pan.value = this.pan; g.connect(pn); tail = pn; nodes.push(pn); }
    tail.connect(this.dest); if (this.hull) { const s = c.createGain(); s.gain.value = this.hull; tail.connect(s); s.connect(m.hull); nodes.push(s); }
    const buffer = m.bank.get(this.name, 0), srcs = [];
    for (let i = 0; i < (this.stereo ? 2 : 1); i++) {
      const s = c.createBufferSource(); s.buffer = buffer; s.loop = true; let h = s;
      if (this.stereo) { h = c.createStereoPanner(); h.pan.value = (i ? 1 : -1) * this.stereo; s.connect(h); nodes.push(h); }
      h.connect(head); s.start(m.now, buffer.duration * (i ? 0.53 : Math.random() * 0.4)); srcs.push(s); nodes.push(s);
    }
    this.live = { g, flt, pn, srcs, nodes };
  }
  /** gain 0..; rate, f (filter Hz), pan optional */
  set(gain, rate, f, pan, tau = this.tau) {
    const now = this.m.now;
    if (gain < 0.0006) { if (!this.live) return; glide(this.live.g.gain, 0, now, tau); if (!this.zero) this.zero = now; else if (now - this.zero > 8 * tau + 1) this.free(); return; }
    this.zero = 0; if (!this.live) this.start(); const l = this.live;
    glide(l.g.gain, gain, now, tau); if (rate) for (const s of l.srcs) glide(s.playbackRate, rate, now, tau); if (f && l.flt) glide(l.flt.frequency, f, now, tau); if (pan !== undefined && l.pn) glide(l.pn.pan, pan, now, 0.08);
  }
  free() { const l = this.live; this.live = null; this.zero = 0; if (!l) return; for (const s of l.srcs) { try { s.stop(); } catch { /* */ } } for (const n of l.nodes) n.disconnect(); }
}
