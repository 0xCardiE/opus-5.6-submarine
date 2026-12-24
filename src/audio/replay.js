// Sound of the shot replay: a dull world under water, the whirr of the torpedo, one deep slow blast. The live sounds are silent meanwhile.
// createReplaySound(audio) -> { start(), launch(), run(level, pace), hit(big), hold(paused), stop() }. Nothing happens before the browser lets us play.
import { clamp } from '../core/math.js';
const LEVEL = 0.6; // of the whole film

export function createReplaySound(audio) {
  let c = null, m = null, bed = null, L = null; // L = the nodes of the running film
  const R = Math.random, now = () => c.currentTime;
  const gain = (v, to) => { const g = c.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
  const filter = (type, f, q, to) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; };
  const osc = (type, f, to) => { const o = c.createOscillator(); o.type = type; o.frequency.value = f; o.connect(to); o.start(); L.src.push(o); return o; };
  const noise = (to, rate = 1) => { const s = c.createBufferSource(); s.buffer = bed; s.loop = true; s.playbackRate.value = rate; s.connect(to); s.start(now(), R() * 3); L.src.push(s); return s; };
  function open() {
    c = audio?.context; m = audio?.mixer; if (!c || !m || c.state !== 'running') return false;
    if (!bed || bed.sampleRate !== c.sampleRate) { bed = c.createBuffer(1, c.sampleRate * 4, c.sampleRate); const d = bed.getChannelData(0); let b = 0; for (let i = 0; i < d.length; i++) { const w = R() * 2 - 1; b = b * 0.985 + w * 0.1; d[i] = b * 0.9 + w * 0.16; } }
    return true;
  }
  /** a tone or a burst that ends by itself */
  function boom(f0, f1, life, level, to, at = 0) { const o = c.createOscillator(), g = gain(0, to), t = now() + at; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + life * 0.8); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + 0.012); g.gain.exponentialRampToValueAtTime(1e-4, t + life); o.connect(g); o.start(t); o.stop(t + life + 0.02); }
  function gust(f0, f1, q, attack, life, level, to, at = 0) { const s = c.createBufferSource(), b = c.createBiquadFilter(), g = gain(0, to), t = now() + at; s.buffer = bed; s.loop = true; b.type = 'lowpass'; b.Q.value = q; b.frequency.setValueAtTime(f0, t); b.frequency.exponentialRampToValueAtTime(f1, t + life); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + attack); g.gain.exponentialRampToValueAtTime(1e-4, t + life); s.connect(b).connect(g); s.start(t, R() * 3); s.stop(t + life + 0.02); }
  const bubble = (at, to) => { const f = 260 + 900 * R(), o = c.createOscillator(), g = gain(0, to), t = now() + at, l = 0.04 + 0.09 * R(); o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * (1.3 + 0.7 * R()), t + l); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05 + 0.08 * R(), t + 0.006); g.gain.exponentialRampToValueAtTime(1e-4, t + l); o.connect(g); o.start(t); o.stop(t + l + 0.01); };
  const to = (p, v, tau = 0.12) => p.setTargetAtTime(v, now(), tau);

  return {
    start() {
      L = null; if (!open()) return; L = { src: [] }; L.out = gain(0, m.trim); L.wet = filter('lowpass', 1900, 0.4, L.out); L.sea = gain(0.35, m.hall); L.wet.connect(L.sea); to(L.out.gain, LEVEL, 0.1);
      L.deep = gain(0.3, L.wet); noise(filter('lowpass', 190, 0.6, L.deep), 0.6); const hum = gain(0.06, L.deep); osc('sine', 58, hum); osc('sine', 87.4, hum);                                                  // pressure in the ears
      // the torpedo: two screws that beat against each other, and the engine above them
      L.fish = gain(0, L.wet); L.beat = gain(0.55, L.fish); const lfo = gain(0.45, L.beat.gain); L.lfo = osc('sine', 19, lfo);
      const body = filter('lowpass', 620, 1.2, L.beat); L.a = osc('sawtooth', 92, gain(0.2, body)); L.b = osc('sawtooth', 139.5, gain(0.17, body)); L.hiss = filter('bandpass', 1050, 0.9, gain(1.9, L.beat)); noise(L.hiss);
    },
    /** the slug of air that drives her out of the tube */
    launch() { if (!L) return; gust(1500, 150, 0.7, 0.03, 1.1, 1.5, L.wet); boom(120, 46, 0.6, 0.55, L.wet); for (let i = 0; i < 44; i++) bubble(0.1 + 1.9 * R() ** 1.4, L.wet); },
    /** level 0..1; pace = speed of the picture, so a slow picture sounds low */
    run(level, pace) { if (!L) return; const k = 0.42 + 0.58 * clamp(pace) ** 0.6; to(L.fish.gain, level * 0.5, 0.09); to(L.a.frequency, 92 * k, 0.12); to(L.b.frequency, 139.5 * k, 0.12); to(L.lfo.frequency, 19 * k, 0.12); to(L.hiss.frequency, 1050 * k, 0.12); },
    /** the blast, as slow as the picture: first a thud, then a long fall, then the water comes down */
    hit(big = 1) {
      if (!L) return; to(L.fish.gain, 0, 0.015); to(L.wet.frequency, 5200, 0.06); to(L.deep.gain, 0.12, 0.2);
      boom(150, 34, 1.1, 0.95, L.wet); boom(74, 27, 3.4, 0.7 * big, L.wet, 0.02); gust(3400, 160, 0.5, 0.012, 3.6, 2.3 * big, L.wet); gust(900, 90, 0.7, 0.25, 4.2, 1.7 * big, L.wet, 0.18); gust(5200, 900, 0.4, 1.3, 3.4, 0.5, L.wet, 0.9);
      m.play?.('torpedoHit', { rate: 0.45, gain: 0.5, lp: 900, dest: L.out, max: 1 });
    },
    hold(p) { if (L) to(L.out.gain, p ? 0 : LEVEL, 0.06); },
    stop() { if (!L) return; const k = L; L = null; k.out.gain.cancelScheduledValues(now()); to(k.out.gain, 0, 0.12); setTimeout(() => { for (const s of k.src) { try { s.stop(); } catch { /* */ } s.disconnect(); } k.out.disconnect(); k.wet.disconnect(); k.sea.disconnect(); }, 900); },
  };
}
