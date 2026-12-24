// Crew voices and the four recorded boat cues (mp3 files in assets/). Voices: Kokoro TTS, taken from Eternal Patrol: Adriatic.
import { clamp } from '../core/math.js';
const loc = globalThis.location, base = () => new URL(/\/test\//.test(loc?.pathname || '') ? '../assets/' : 'assets/', globalThis.document?.baseURI || 'http://localhost/');
const CUES = ['dive', 'rise', 'breach', 'launch'];
/** crew message text -> spoken line. u = urgent: may interrupt another line. c = seconds before the same line can come again */
const LINES = [
  [/have seen us|searchlight on us|enemy radar/i, 'we-have-been-spotted', 1, 40], [/depth charges/i, 'depth-charges', 1, 25], [/alarm!|^clear the bridge/i, 'diving', 1, 8], [/blow main ballast/i, 'coming-up', 0, 8], [/boat is on the surface/i, 'surfaced', 0, 20],
  [/open fire on us|bombs|star shell|torpedo.*(water|bearing|combing)|aircraft/i, 'incoming', 1, 22], [/^collision/i, 'collision-warning', 1, 15], [/^hull at|^water in|^leak in|valve broken|jammed|damaged|^report: /i, 'damage-reported', 1, 25],
  [/^that is /i, 'ship-identified', 0, 40], [/^silent running\./i, 'standing-by', 0, 10], [/have lost us/i, 'back-under-cover', 0, 60], [/given up the search|skies clear/i, 'all-quiet-captain', 0, 60],
];
export class Speech {
  constructor(m) { this.m = m; this.on = true; this.buf = new Map(); this.cool = new Map(); this.until = 0; this.live = null; this.said = 0; }
  load(file) {
    let b = this.buf.get(file); if (b) return b;
    b = fetch(new URL(file + '.mp3', base())).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then((a) => this.m.ctx.decodeAudioData(a)).then((d) => { b.data = d; return d; }).catch(() => null); this.buf.set(file, b); return b;
  }
  preload() { for (const c of CUES) this.load('boat/' + c); for (const v of ['we-have-been-spotted', 'depth-charges', 'diving', 'incoming', 'damage-reported', 'aye-captain', 'ahead-aye', 'taking-over-the-watch']) this.load('voice/' + v); }
  /** Stereo boat cue through the mixer. False when it is not ready: the caller then uses the synthesised sound. */
  cue(name, o = {}) {
    const d = this.load('boat/' + name).data; if (!d) return false; const { m } = this, c = m.ctx, s = c.createBufferSource(), g = c.createGain(), nodes = [s, g]; s.buffer = d; s.playbackRate.value = 0.965 + Math.random() * 0.07; g.gain.value = o.gain ?? 0.7; let h = s;
    if (o.lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; h.connect(f); h = f; nodes.push(f); }
    h.connect(g).connect(o.dest || m.inside); const V = { name: 'cue:' + name, src: s, g, nodes, t0: m.now, gain: g.gain.value, dying: false }; for (const v of m.voices) if (/^cue:(dive|rise)/.test(v.name) && /dive|rise/.test(name)) m.kill(v, 0.05);
    s.onended = () => { m.voices.delete(V); for (const x of nodes) x.disconnect(); }; s.start(m.now + (o.at || 0)); m.voices.add(V); return true;
  }
  /** A crew report. o: { urgent, cool (s), far: { d, pan } for a call across the water } */
  async say(line, o = {}) {
    const { m } = this, now = m.ctx.currentTime; if (!this.on) return; const c = this.cool.get(line); if (c !== undefined && now < c) return; if (now < this.until && !(o.urgent && !this.urgent)) return;
    this.cool.set(line, now + (o.cool ?? 12)); const id = ++this.said; this.until = now + 1.2; this.urgent = !!o.urgent; const d = await this.load('voice/' + line); if (!d || id !== this.said || !this.on) return;
    this.hush(0.03); const x = m.ctx, s = x.createBufferSource(), g = x.createGain(), hp = x.createBiquadFilter(), lp = x.createBiquadFilter(), pan = x.createStereoPanner(), wet = x.createGain(), far = o.far, k = far ? clamp(1 - far.d / 450) : 1;
    s.buffer = d; hp.type = 'highpass'; hp.frequency.value = far ? 350 : 190; lp.type = 'lowpass'; lp.frequency.value = far ? 950 + 850 * k : 5200; g.gain.value = far ? 0.16 * k : 0.62; pan.pan.value = far ? far.pan : 0; wet.gain.value = far ? 0.5 : 0.1;
    s.connect(hp).connect(lp).connect(g).connect(pan).connect(m.ui); pan.connect(wet).connect(far ? m.sea : m.hull); s.start(); const V = this.live = { s, g }; if (!far) { this.until = x.currentTime + d.duration + 0.15; m.talk(d.duration); }
    s.onended = () => { for (const n of [s, hp, lp, g, pan, wet]) n.disconnect(); if (this.live === V) this.live = null; };
  }
  message(text) { for (const [re, line, u, c] of LINES) if (re.test(text || '')) { this.say(line, { urgent: !!u, cool: c }); return true; } return false; }
  hush(tau = 0.05) { const v = this.live; if (!v) return; this.live = null; v.g.gain.setTargetAtTime(0, this.m.now, tau); try { v.s.stop(this.m.now + tau * 6); } catch { /* ended */ } }
  stop() { this.said++; this.hush(); this.until = 0; this.cool.clear(); }
  set(on) { this.on = !!on; if (!on) this.stop(); }
}
