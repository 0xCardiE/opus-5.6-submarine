// Silent Killer audio. Synthesised at run time (bank.js + live layers in synth.js), plus small mp3 files for crew voices and boat cues (speech.js).
//   createAudio({ bus }) -> { unlock, update, setVolume, setMuted, setPaused, stop, duck, dispose, play, ... }
// unlock() must run in a user gesture. All calls are safe before unlock(); update() accepts world === undefined (menu).
import { clamp, lerp, wrapPi, bearingTo } from '../core/math.js';
import { TELEGRAPH } from '../core/constants.js';
import { Bank } from './bank.js';
import { Mixer } from './mixer.js';
import { Ambience } from './ambience.js';
import { Hydrophone, screwLevel } from './hydrophone.js';
import { Music } from './music.js';
import { Synth } from './synth.js';
import { Speech } from './speech.js';
import { Field } from './field.js';
import { Attack } from './attack.js';
import { wreckSounds } from './wreck.js';
import { createThunder } from './storm.js';
import './life.js';
const rnd = (a, b) => a + (b - a) * Math.random();
const C_WATER = 1500, C_AIR = 340;

export function createAudio({ bus, context = null } = {}) {
  const bank = new Bank(), offs = [], thunder = createThunder(); if (!context) bank.prebake();
  let ctx = null, m = null, amb = null, hyd = null, mus = null, syn = null, say = null, field = null, atk = null, musicVol = 1, voices = true, world = null, view = null, vol = 0.8, muted = false, paused = false, hold = 0, lastPlayer = null, lastStatus = '', ended = false, whistled = new Set(), lastPing = {}, lastTel = null, reloadAt = 0;

  function build(c) { ctx = c; m = new Mixer(ctx, bank); m.volume = vol; m.muted = muted; m.out.gain.value = muted ? 0 : vol; amb = new Ambience(m); hyd = new Hydrophone(m); mus = new Music(m); syn = new Synth(m); say = new Speech(m); say.on = voices; field = new Field(m, syn, say); atk = new Attack(m, syn); m.musicVol.gain.value = musicVol; if (!context) say.preload(); }
  if (context) build(context);
  function unlock() {
    if (!ctx) { const AC = globalThis.AudioContext || globalThis.webkitAudioContext; if (!AC) return false; try { build(new AC({ latencyHint: 'interactive' })); } catch (e) { console.warn('audio is not available', e); ctx = null; return false; } }
    if (ctx.state === 'suspended' && !globalThis.document?.hidden) ctx.resume?.().catch(() => {});
    return true;
  }
  const onVis = () => { if (ctx && !context) { if (document.hidden) ctx.suspend().catch(() => {}); else ctx.resume().catch(() => {}); } };
  if (!context) globalThis.document?.addEventListener?.('visibilitychange', onVis);

  // ---- listener helpers
  const P = () => world?.player || lastPlayer;
  const inHull = () => view?.mode === 'periscope' || view?.mode === 'control';
  const submerged = () => (P()?.depth ?? 0) > 2;
  const scaleT = () => Math.max(1, view?.timeScale || 1);
  /** position -> { d, pan, air (s), sea (s) } relative to the player and the view */
  function at(pos, dflt = 600) {
    const p = P(); if (!p || !pos || pos.x === undefined) return { d: dflt, pan: 0, air: dflt / C_AIR / scaleT(), water: dflt / C_WATER / scaleT() };
    const d = Math.hypot(pos.x - p.x, pos.z - p.z, (pos.y ?? 0) + (p.depth || 0)), rel = wrapPi(bearingTo(p, pos) - (view?.bearing || 0));
    return { d, pan: Math.sin(rel) * 0.85 * clamp(d / 40), air: d / C_AIR / scaleT(), water: d / C_WATER / scaleT() };
  }
  const near = (d, ref, pw = 1) => 1 / (1 + (d / ref) ** pw);
  const airLP = (d) => 700 + 15000 / (1 + (d / 700) ** 1.3);
  /** Something loud in the open: through the air when we stand on the bridge, through water and steel when we are inside. */
  function outside(name, pos, { gain = 1, ref = 500, under = 1, rate = 1, delay = 0, sea = 0.35, thump = 0, max } = {}) {
    const q = at(pos), g = gain * near(q.d, ref, 0.95);
    if (inHull()) return m.play(name, { at: q.water + delay, gain: g * under, rate, pan: q.pan * 0.8, lp: 700 + 3200 * near(q.d, 500), hull: 0.3, max }), q;
    m.play(name, { at: q.air + delay, gain: g, rate, pan: q.pan, lp: airLP(q.d), sea: sea * (0.5 + 0.5 * clamp(q.d / 800)), max });
    if (thump) m.play('pressureWave', { at: q.water + delay, gain: g * thump, lp: 160, dest: m.amb });   // the hull hears it first
    return q;
  }
  /** Live layered sound out in the world. Same rules as outside(). */
  function live(name, pos, { gain = 1, ref = 900, under = 0.8, delay = 0, sea = 0.3, d: dd } = {}, ...a) {
    const q = at(pos, dd), hull = inHull(), g = gain * near(q.d, ref, 1) * (hull ? under : 1); syn.play(name, { g, at: (hull ? q.water : q.air) + delay, pan: q.pan * (hull ? 0.7 : 1), edge: near(q.d, 820), sea: hull ? 0 : sea, hull: hull ? 0.3 : 0, lp: hull ? 0 : airLP(q.d) }, ...a); return q;
  }
  const steel = (name, gain, o = {}, ...a) => syn.play(name, { g: gain * (inHull() ? 1 : 0.4), dest: m.inside, hull: 0.35, ...o }, ...a);
  const inside = (name, gain, o = {}) => m.play(name, { gain: gain * (inHull() ? 1 : 0.35), dest: m.inside, hull: 0.4, lp: inHull() ? 0 : 1500, ...o });
  const quake = (k, at_ = 0) => { if (k < 0.04) return; inside('rattle', 0.5 * k, { at: at_ + 0.05, pan: rnd(-0.6, 0.6) }); inside('rattle', 0.32 * k, { at: at_ + 0.22, rate: rnd(0.8, 1.1), pan: rnd(-0.6, 0.6) }); if (k > 0.35) inside('glass', 0.42 * k, { at: at_ + rnd(0.08, 0.25), pan: rnd(-0.8, 0.8) }); if (k > 0.3) inside('creak', 0.25 * k, { at: at_ + rnd(0.5, 0.9) }); };

  // ---- event map
  const H = {
    torpedoFired() { const g = inHull() ? 0.62 : 0.4, cue = say.cue('launch', { gain: g * 1.1, lp: inHull() ? 0 : 1400 }); m.play('tubeLaunch', { gain: g * (cue ? 0.45 : 1), dest: m.inside, hull: 0.35, lp: inHull() ? 0 : 900, rate: rnd(0.95, 1.05), max: 4 }); m.duck(0.25, 0.3, 1); },
    tubeLoaded() { inside('loaded', 0.32, { pan: rnd(-0.4, 0.4) }); },
    torpedoHit(e) { if (e.dud) return H.torpedoDud(e); const q = outside('torpedoHit', e.pos, { gain: 0.6, ref: 900, under: 1.1, thump: 0.7, sea: 0.5 }), t = inHull() ? q.water : q.air; live('torpedo', e.pos, { gain: 1.25, ref: 1000, under: 1.15, sea: 0.5 }); if (q.d < 900) quake(0.4 * near(q.d, 250), t); m.duck(0.6, 1.2, 3, t); if (e.ship) outside('breakup', e.pos, { gain: inHull() ? 0.3 : 0.08, ref: 900, delay: 2.4, max: 2 }); },
    lightning(e) { thunder.strike(e); },
    wildlife(e) { if (!inHull()) live(e.kind.replace('Alarm', ''), e.pos, { gain: e.gain, ref: e.ref, sea: 0.12 }, e.kind === 'gullAlarm'); },
    bowSlam(e) { steel('bowSlam', inHull() ? 0.35 : 1.1, {}, e.power); }, greenWater(e) { steel('greenWater', inHull() ? 0.3 : 1.15, {}, e.power); },
    torpedoDud(e) { live('dud', e.pos, { gain: 0.8, ref: 1000, under: 1.4 }); outside('dudClank', e.pos, { gain: 0.8, ref: 1100, under: 1.4 }); },
    torpedoExpired(e) { if (inHull()) outside('bubbles', e.pos, { gain: 0.12, ref: 500 }); },
    depthChargeThrown(e) { if (!inHull()) outside('farGun', e.pos, { gain: 0.4, ref: 300, rate: 1.4 }); },
    depthChargeSplash(e) { if (inHull() || submerged()) atk.splash(at(e.pos)); else { outside('splash', e.pos, { gain: 0.35, ref: 160, rate: 0.75, max: 5 }); live('splash', e.pos, { gain: 0.35, ref: 220 }); } },
    depthChargeExplode(e) {
      const q = at(e.pos), d = e.distance ?? q.d;
      if (inHull() || submerged()) { atk.blast(d, q, inHull()); m.duck(0.6, 0.8, 3); if (inHull() && d < 420) m.play('pressureWave', { at: d / C_WATER + 0.2, gain: 0.3 * near(d, 90), dest: m.inside, max: 3 });
      } else { live('charge', e.pos, { gain: 0.8, ref: 500 }); outside('torpedoHit', e.pos, { gain: 0.45, ref: 350, rate: 1.1, thump: 0.6, max: 4 }); outside('bigSplash', e.pos, { gain: 0.5, ref: 200, delay: 0.5, max: 3 }); }
    },
    pipeBurst(e) { atk.pipeBurst(e.leak, inHull()); }, leakClosed(e) { atk.leakClosed(e.leak, inHull()); }, lightsOut() { atk.lights(false, inHull()); }, lightsBack() { atk.lights(true, inHull()); },
    gunFired(e) {
      const q = at(e.pos, e.owner === 'player' ? 8 : 1500), kind = e.kind;
      if (e.owner === 'player') {
        const g = view?.mode === 'gun' ? 1.25 : view?.mode === 'bridge' ? 1 : 0.45; if (kind === 'mg') { m.play('mg', { gain: 0.4 * g, rate: rnd(0.95, 1.08), sea: 0.12, max: 6 }); return; }
        m.play('deckGun', { gain: g * 0.45, rate: rnd(0.97, 1.03), sea: 0.55, max: 3 }); syn.play('deckGun', { g: g * 0.8, sea: 0.4 }); m.play('pressureWave', { gain: 0.35 * g, rate: 1.6, max: 2 }); m.play('casing', { at: 1.05, gain: 0.13, pan: 0.45, rate: rnd(0.96, 1.05), sea: 0.05 }); if (ctx.currentTime > reloadAt) { m.play('reload', { at: 1.75, gain: 0.17, pan: 0.15 }); reloadAt = ctx.currentTime + 1.5; } m.duck(0.4, 0.4, 1.4); m.shocked(0.3, 0.05); return;
      }
      if (kind === 'mg') outside('mg', e.pos, { gain: 0.45, ref: 450, rate: rnd(0.85, 1.05), sea: 0.12, max: 6 }); else { live('farGun', e.pos, { gain: 0.8, ref: 1300, under: 0.4, sea: 0.5 }); outside('farGun', e.pos, { gain: 0.5, ref: 1100, rate: rnd(0.9, 1.12), under: 0.45, sea: 0.6, max: 6 }); if (q.d < 700 && !inHull()) outside('deckGun', e.pos, { gain: 0.5, ref: 250, rate: 0.95, max: 2 }); }
    },
    shellSplash(e) { const q = at(e.pos); if (q.d > 2500) return; if (e.kind === 'mg') outside('splash', e.pos, { gain: 0.16, ref: 90, rate: rnd(1.4, 1.8), under: 0.6, max: 4 }); else { live('splash', e.pos, { gain: 0.8, ref: 230, under: 1 }); outside('bigSplash', e.pos, { gain: 0.6, ref: 170, rate: rnd(0.95, 1.2), under: 1.1, max: 4 }); outside('explosion', e.pos, { gain: 0.42, ref: 200, rate: 1.25, under: 1, max: 3 }); if (q.d < 90) quake(0.3 * (1 - q.d / 90), q.water); spot(e.pos, q); } },
    shellHit(e) { if (!e.ship) { const mg = e.kind === 'mg'; m.play('metalHit', { gain: mg ? 0.22 : 0.95, rate: mg ? rnd(1.6, 2.1) : rnd(0.85, 1), dest: inHull() ? m.inside : m.amb, hull: 0.5, pan: rnd(-0.4, 0.4), max: 4 }); if (!mg) { steel('shell', 0.8, { dest: inHull() ? m.inside : m.amb }); quake(0.7); m.shocked(0.35); } return; } if (e.kind === 'mg' || e.kind === 'flak') live('strike', e.pos || e.ship, { gain: 0.6, ref: 350 }); else live('shell', e.pos || e.ship, { gain: 1, ref: 900, under: 0.8, sea: 0.4 }, at(e.pos || e.ship).d); outside('explosion', e.pos || e.ship, { gain: e.kind === 'mg' ? 0.1 : 0.4, ref: 600, rate: rnd(0.95, 1.2), under: 0.6, max: 4 }); outside('metalHit', e.pos || e.ship, { gain: 0.3, ref: 450, max: 3 }); },
    shipExplosion(e) { const s = clamp((e.size || 20) / 40, 0.5, 1.6), q = outside('bigExplosion', e.pos || e.ship, { gain: 0.6 * s, ref: 1300, rate: lerp(1.1, 0.85, s / 1.6), thump: 0.7, sea: 0.6, max: 2 }); live('shell', e.pos || e.ship, { gain: 1.2 * s, ref: 1500, sea: 0.6 }, q.d); live('torpedo', e.pos || e.ship, { gain: 0.8 * s, ref: 1300, delay: 0.35 }); m.duck(0.6, 1.2, 3, inHull() ? q.water : q.air); },
    shipSinking(e) { outside('breakup', e.ship, { gain: inHull() ? 0.55 : 0.16, ref: 1000, delay: 3.5, rate: rnd(0.9, 1.05), max: 2 }); },
    shipBreakup(e) { live('collapse', e.pos || e.ship, { gain: 0.9, ref: 900, delay: 0.4 }, true); outside('crunch', e.pos || e.ship, { gain: 0.8, ref: 900, rate: 0.7, max: 2 }); outside('breakup', e.pos || e.ship, { gain: inHull() ? 0.75 : 0.3, ref: 1100, rate: 0.85, delay: 0.6, max: 2 }); },
    shipSunk(e) { live('sink', e.ship, { gain: 0.8, ref: 900, under: 1 }); outside('bubbles', e.ship, { gain: inHull() ? 0.35 : 0.2, ref: 700 }); outside('deepGroan', e.ship, { gain: inHull() ? 0.28 : 0.05, ref: 1000, delay: 1.5, rate: 0.75 }); },
    playerDamaged(e) { const a = clamp((e.amount || 0.1) * 3, 0.15, 1); const dc = /depth/.test(e.cause || ''); if (!dc && !/shell|gun/i.test(e.cause || '')) inside('metalHit', 0.4 * a, { rate: 0.8 }); inside('hullPing', (dc ? 0.1 : 0.35) * a, { at: 0.25, rate: rnd(0.7, 0.95) }); if (e.flooding) { steel('leak', 0.35, { at: 0.5, pan: rnd(-0.7, 0.7) }); inside('splash', 0.3, { at: 0.35, rate: 0.9 }); inside('valve', 0.12, { at: 2.2 }); } },
    playerDestroyed() { m.play('collapse', { gain: 1.15, dest: m.inside, hull: 0.35, max: 1 }); m.play('bubbles', { at: 5.2, gain: 0.45, rate: 0.7, dest: m.inside, sea: 0.4 }); m.duck(0.9, 6, 4); },
    grounded() { steel('scrape', 0.45); inside('crunch', 0.5, { max: 1, lp: 1500 }); inside('scrape', 0.5, { at: 0.1, max: 1 }); quake(0.35); },
    rammed() { steel('collision', 0.9); m.play('crunch', { gain: 0.7, dest: m.inside, hull: 0.5, max: 2 }); inside('scrape', 0.5, { at: 0.7, rate: 0.8, max: 1 }); quake(0.9); m.shocked(0.4, 0.1); m.duck(0.6, 1.5, 2); },
    ping(e) {
      const r = e.range ?? 1200, rel = wrapPi((e.bearing || 0) - (view?.bearing || 0)), k = inHull() ? 1 : submerged() ? 0.5 : 0.1, g = k * (0.09 + 0.5 * near(r, 650, 1.15)), id = e.ship?.id ?? 0, tune = 1 + ((typeof id === 'number' ? id : String(id).length * 3) % 5 - 2) * 0.028, pan = Math.sin(rel) * 0.8, cold = submerged() && P()?.belowLayer; // under the cold layer: far away and dull
      if (cold) { m.play('ping', { gain: g * 0.3, rate: tune * 0.985, lp: 520 + 500 * near(r, 500), pan: pan * 0.5, dest: m.ping, hull: 0.6, max: 4 }); if (e.hit) m.play('tink', { at: 0.012, gain: k * 0.12 * near(r, 500), rate: tune, lp: 2200, dest: m.ping, hull: 0.8, max: 3 }); return; }
      const gap = ctx.currentTime - (lastPing[id] ?? -9); lastPing[id] = ctx.currentTime; const quick = gap < 2.3; // quick pings: each one must be alone, not a long whistle
      m.play('ping', { gain: g * (quick ? 0.5 : 1), rate: tune, lp: 1400 + 6000 * near(r, 700), pan, dest: m.ping, hull: quick ? 0.2 : 0.35, max: 5, dur: quick ? 0.2 : undefined, fade: 0.42 });
      if (!quick) m.play('ping', { at: 0.42 + r / 2600, gain: g * 0.16, rate: tune * 0.992, lp: 1300, pan: -pan * 0.6, dest: m.ping, hull: 0.5, max: 5 }); // reverberation off the bottom
      if (e.hit) { m.play('tink', { at: 0.012, gain: k * (0.12 + 0.34 * near(r, 500)), rate: tune * rnd(0.98, 1.02), pan: pan * 0.5, dest: m.ping, hull: 0.8, max: 4 }); if (r < 500) inside('hullPing', 0.07, { at: 0.02, rate: 1.7, hp: 600 }); }
    },
    layerCrossed() { inside('groan', 0.14, { rate: 0.8, max: 2 }); steel('pressure', 0.16, { pan: rnd(-0.5, 0.5) }); },
    decoyReleased() { inside('valve', 0.14); m.play('vent', { at: 0.12, gain: inHull() ? 0.22 : 0.12, rate: 1.7, dest: m.inside, hull: 0.3, max: 1 }); for (let i = 0; i < 5; i++) m.play('bubbles', { at: 0.5 + i * 3.1, gain: (inHull() ? 0.42 : 0.3) * 0.72 ** i, rate: 1.55 - i * 0.05, lp: 3800 - i * 550, pan: rnd(-0.25, 0.25), dest: m.inside, hull: 0.25, max: 5 }); }, // it fizzes, and falls astern
    alertChanged(e) { if (e.to >= 3 && (e.from ?? 0) < 3) mus.stab(); else if (e.to < (e.from ?? 0) && e.to === 0) mus.relief(); },
    detected() { mus.detected(); },
    contactLost() { mus.relief(); },
    searchlight(e) { if (e.on && !inHull()) outside('lever', e.ship, { gain: 0.25, ref: 500, rate: 0.7 }); },
    flareFired(e) { outside('flare', e.pos, { gain: 0.45, ref: 900, under: 0.2 }); },
    dive() { alarm(); const cue = say.cue('dive', { at: 0.6, gain: inHull() ? 0.55 : 0.7, dest: inHull() ? m.inside : m.amb }); m.play('vent', { at: 1.3, gain: (inHull() ? 0.4 : 0.6) * (cue ? 0.4 : 1), dest: inHull() ? m.inside : m.amb, hull: 0.2, max: 1 }); if (!inHull()) m.play('thunk', { at: 2.4, gain: 0.35, rate: 0.8 }); },
    surface() { blow(0.5); },
    blowBallast() { blow(0.65); },
    scope(e) { inside('lever', 0.12); steel('scope', 0.09); if (e.up) inside('lensWater', 0.13, { at: 1.6, hull: 0.1, pan: 0 }); },
    telegraph(e) { if (e.index === lastTel) return; lastTel = e.index; if (view?.mode !== 'menu' && world) { if (e.index === 2) say.say('all-stop', { cool: 10 }); else if (e.index > 2) say.say('ahead-aye', { cool: 25 }); } m.play('telegraph', { gain: inHull() ? 0.2 : 0.13, dest: m.inside, hull: 0.35, lp: inHull() ? 0 : 2600, pan: -0.25, max: 2 }); if ((TELEGRAPH[e.index]?.f ?? 0) && Math.random() < 0.3) inside('valve', 0.03, { at: 0.9, pan: 0.5 }); },
    crush() { steel('pressure', 0.8, { pan: rnd(-0.6, 0.6) }); inside('deepGroan', 0.55, { rate: rnd(0.7, 0.85), max: 3 }); inside('hullPing', 0.5, { at: rnd(0.4, 1.4), rate: 0.7 }); inside('rattle', 0.3, { at: 0.6 }); inside('crunch', 0.16, { at: rnd(1, 2), rate: 0.6, lp: 700, max: 2 }); },
    message(e) { say.message(e.text); const k = e.kind || 'info'; m.play('squelch', { gain: k === 'info' ? 0.075 : 0.1, rate: k === 'good' ? 1.15 : k === 'bad' ? 0.82 : 1, dest: m.ui, max: 1, lp: 4200 }); if (k === 'warn' || k === 'bad') for (let i = 0; i < (k === 'bad' ? 3 : 2); i++) m.play('mTick', { at: 0.2 + i * 0.12, gain: 0.09, rate: k === 'bad' ? 0.75 : 1, dest: m.ui, max: 4 }); },
    missionEnd(e) { if (ended) return; ended = true; if (e.won) { mus.victory(); setTimeout(() => ctx && say.say('assignment-complete', { urgent: true }), 1200); } else mus.defeat(); },
    // ---- air war, wrecks, people, repairs
    aircraftAttack() { say.say('incoming', { urgent: true, cool: 20 }); },
    flakFired(e) { const own = e.owner === 'player', flakView = view?.mode === 'flak'; if (own) syn.play('flak', { g: flakView ? 1.5 : 1.1, pan: rnd(-0.12, 0.12), sea: 0.12, dest: inHull() ? m.inside : m.amb }, true); else if (e.owner === 'crew') syn.play('flak', { g: inHull() ? 0.3 : 0.8, pan: 0.2, sea: 0.12, lp: inHull() ? 900 : 0 }, true); else live('flak', e.pos, { gain: 0.45, ref: 450 }); },
    flakEmpty(e) { if (e.owner !== 'crew') inside('lever', 0.3, { rate: 1.3 }); }, flakReload(e) { syn.play('drum', { g: e.owner === 'crew' ? 0.6 : 1.6, dest: m.amb }); }, flakBurst(e) { live('flak', e.pos, { gain: 0.35, ref: 400, under: 0.2 }); },
    aircraftHit(e) { live('strike', e.pos, { gain: 0.8, ref: 300 }); }, aircraftDown(e) { live('shell', e.pos, { gain: 0.6, ref: 700, under: 0.3 }, 300); },
    aircraftCrash(e) { live('shell', e.pos, { gain: 0.55, ref: 700 }, 300); live('splash', e.pos, { gain: 1, ref: 500, delay: 0.1 }); },
    bombDropped(e) { if (!inHull()) live('whistle', e.pos, { gain: 1.1, ref: 350 }); },
    bombExplode(e) { const q = live('charge', e.pos, { gain: 1.15, ref: 320, under: 1.3, d: e.distance }); live('splash', e.pos, { gain: 0.9, ref: 260, delay: 0.25 }); if (q.d < 160) { quake(near(q.d, 60, 1.4), inHull() ? q.water : q.air); if (q.d < 45) m.shocked(0.7, q.air); } m.duck(0.4, 0.6, 2); },
    airTorpedoDropped(e) { live('splash', e.pos, { gain: 0.8, ref: 400, delay: 0.8 }); }, airTorpedoHit(e) { live('torpedo', e.pos, { gain: 1.3, ref: 500, under: 1.3 }); quake(1); m.shocked(0.8); },
    shipCollapse(e) { live('collapse', e.pos || e.ship, { gain: 0.9, ref: 700 }, /mast|funnel|derrick/.test(e.part || '')); },
    slickLit(e) { live('fire', e.pos, { gain: 1.4, ref: 500 }); },
    survivorsSeen() { say.say('survivors-in-the-water', { cool: 90 }); }, survivorsRescued() { say.say('survivors-aboard', { cool: 8 }); },
    systemDamaged() { steel('leak', 0.3, { at: 0.8, pan: rnd(-0.7, 0.7) }); say.say('damage-reported', { cool: 25 }); }, systemRepaired(e) { say.say(/batter/.test(e.key) ? 'power-restored' : 'standing-by', { cool: 8 }); },
    ui() { m.play('uiClick', { gain: 0.13, dest: m.ui, max: 3 }); },
  };
  /** fall of our own shot, called by the gun crew */
  function spot(pos, q) {
    if (view?.mode !== 'gun' || q.d < 250 || !world) return; let best = null, bd = 0.09; const p = P(), b = bearingTo(p, pos); for (const s of world.ships || []) { if (s.sink || s.state === 'sunk') continue; const off = Math.abs(wrapPi(bearingTo(p, s) - b)); if (off < bd) { bd = off; best = s; } }
    if (!best) return; const miss = q.d - Math.hypot(best.x - p.x, best.z - p.z); if (Math.abs(miss) > 40 && Math.abs(miss) < 900) say.say(miss < 0 ? 'short-of-the-ship' : 'beyond-the-ship', { cool: 9 });
  }
  const boat = () => world?.scenario?.boat || 'type7';
  function alarm() { const g = inHull() ? 0.3 : 0.2; if (boat() === 'type7') m.play('alarmBell', { gain: g, dest: m.inside, hull: 0.35, lp: inHull() ? 6500 : 3000, max: 1 }); else m.play('klaxon', { gain: g * 1.05, dest: m.inside, hull: 0.45, max: 1 }); }
  function blow(g) { inside('valve', 0.07); const cue = say.cue('rise', { at: 0.2, gain: g * 1.05, dest: inHull() ? m.inside : m.amb }); m.play('ballastBlow', { at: 0.35, gain: g * (inHull() ? 0.8 : 1) * (cue ? 0.45 : 1), dest: inHull() ? m.inside : m.amb, hull: 0.2, max: 1 }); inside('groan', 0.12, { at: 2 }); }
  Object.assign(H, wreckSounds({ outside, live, inHull }));
  if (bus) for (const k in H) offs.push(bus.on(k, (e) => { if (ctx && ctx.currentTime >= hold && (!paused || k === 'ui')) H[k](e || {}); }));

  let lastWorld = null;
  function update(dt = 0.016, w, v) {
    world = w || null; view = v || null; if (!ctx) return; dt = clamp(dt, 0, 0.25);
    if (ctx.currentTime < hold) return;
    if (world !== lastWorld) { lastWorld = world; ended = false; whistled.clear(); lastTel = world?.player?.telegraph ?? null; amb.lastScope = null; amb.lastDepth = null; }
    if (world?.player) lastPlayer = world.player;
    const menu = !world || view?.mode === 'menu', run = !menu && (world.status || 'running') === 'running', p = world?.player;
    if (!menu && !paused && dt > 0) {
      for (const s of world.shells || []) if (s.owner === 'enemy' && s.kind !== 'mg' && s.vy < 0 && !whistled.has(s.id)) { // incoming: whistle ends at the splash
        const T = (s.vy + Math.sqrt(s.vy * s.vy + 19.62 * Math.max(0, s.y))) / 9.81; if (T > 1.25) continue; whistled.add(s.id); const mx = s.x + s.vx * T - p.x, mz = s.z + s.vz * T - p.z, miss = Math.hypot(mx, mz);
        if (miss < 320 && !inHull()) m.play('whistle', { off: Math.max(0, 1.5 - T / scaleT()), gain: 0.34 * near(miss, 130), rate: 1, pan: Math.sin(wrapPi(Math.atan2(s.x - p.x, -(s.z - p.z)) - (view?.bearing || 0))) * 0.8, sea: 0.15, max: 3 });
      } if (whistled.size > 300) whistled.clear();
    }
    amb.update(paused ? 0 : dt, world, view, menu); if (!paused) { field.update(dt, world, view, menu, run && !ended); atk.update(dt, world, view, menu, inHull()); if (!menu) thunder.update(dt, syn, m, world, view); } hyd.update(paused || menu ? null : world, view, menu ? 0 : inHull() ? 1 : 0.14);
    mus.update(dt, menu ? 'menu' : run && !ended ? 'game' : 'off', clamp(Math.round(world?.alert || 0), 0, 3), !!p?.silent);
  }
  function setPaused(b) { b = !!b; if (b === paused) return; paused = b; if (!ctx) return; const t = ctx.currentTime; for (const q of [m.world, m.blast]) q.gain.setTargetAtTime(b ? 0 : 1, t, b ? 0.08 : 0.25); m.music.gain.setTargetAtTime(b ? 0.35 : 1, t, 0.2); }
  /** Silence everything now (mission left). The next update() after 0.5 s starts again from a clean state. */
  function stop() { if (!ctx) return; m.killAll(); syn.killAll(); say.stop(); thunder.clear(); field.reset(); atk.reset(); hyd.update(null, view, 0); mus.stop(); mus.quietUntil = 0; amb.o = amb.i = 0; ended = false; lastWorld = null; hold = ctx.currentTime + 0.5; }
  function dispose() { offs.forEach((f) => f()); bank.stop(); globalThis.document?.removeEventListener?.('visibilitychange', onVis); if (ctx && !context) ctx.close().catch(() => {}); ctx = null; }

  return {
    unlock, update, setPaused, stop, dispose,
    setVolume(v) { vol = clamp(+v || 0); m?.setVolume(vol); },
    setMuted(b) { muted = !!b; m?.setMuted(muted); },
    setVoices(b) { voices = !!b; say?.set(voices); }, setMusicVolume(v) { musicVol = clamp(+v || 0); m?.musicVol.gain.setTargetAtTime(musicVol, ctx.currentTime, 0.05); },
    duck(a = 0.6, hold_ = 0.5, rel = 1.5) { m?.duck(a, hold_, rel); },
    /** direct access for tests and cinematics */
    play(name, o) { return ctx ? m.play(name, o) : null; },
    events: Object.keys(H),
    get context() { return ctx; }, get mixer() { return m; }, get music() { return mus; }, get ambience() { return amb; }, get hydrophone() { return hyd; }, get synth() { return syn; }, get speech() { return say; }, get field() { return field; }, bank, screwLevel,
  };
}
