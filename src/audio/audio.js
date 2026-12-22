// Silent Killer audio. Everything is synthesised at run time: no samples, no network.
//   createAudio({ bus }) -> { unlock, update, setVolume, setMuted, setPaused, stop, duck, dispose, play, ... }
// unlock() must run in a user gesture. All calls are safe before unlock(); update() accepts world === undefined (menu).
import { clamp, lerp, wrapPi, bearingTo } from '../core/math.js';
import { TELEGRAPH } from '../core/constants.js';
import { Bank } from './bank.js';
import { Mixer } from './mixer.js';
import { Ambience } from './ambience.js';
import { Hydrophone, screwLevel } from './hydrophone.js';
import { Music } from './music.js';
const rnd = (a, b) => a + (b - a) * Math.random();
const C_WATER = 1500, C_AIR = 340;

export function createAudio({ bus, context = null } = {}) {
  const bank = new Bank(), offs = []; if (!context) bank.prebake();
  let ctx = null, m = null, amb = null, hyd = null, mus = null, world = null, view = null, vol = 0.8, muted = false, paused = false, hold = 0, lastPlayer = null, lastStatus = '', ended = false, whistled = new Set(), lastTel = null, reloadAt = 0;

  function build(c) { ctx = c; m = new Mixer(ctx, bank); m.volume = vol; m.muted = muted; m.out.gain.value = muted ? 0 : vol; amb = new Ambience(m); hyd = new Hydrophone(m); mus = new Music(m); }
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
    if (inHull()) return m.play(name, { at: q.water + delay, gain: g * under, rate, pan: q.pan * 0.8, lp: 500 + 1800 * near(q.d, 500), hull: 0.3, max }), q;
    m.play(name, { at: q.air + delay, gain: g, rate, pan: q.pan, lp: airLP(q.d), sea: sea * (0.5 + 0.5 * clamp(q.d / 800)), max });
    if (thump) m.play('pressureWave', { at: q.water + delay, gain: g * thump, lp: 160, dest: m.amb });   // the hull hears it first
    return q;
  }
  const inside = (name, gain, o = {}) => m.play(name, { gain: gain * (inHull() ? 1 : 0.35), dest: m.inside, hull: 0.4, lp: inHull() ? 0 : 1500, ...o });
  const quake = (k, at_ = 0) => { if (k < 0.04) return; inside('rattle', 0.5 * k, { at: at_ + 0.05, pan: rnd(-0.6, 0.6) }); inside('rattle', 0.32 * k, { at: at_ + 0.22, rate: rnd(0.8, 1.1), pan: rnd(-0.6, 0.6) }); if (k > 0.35) inside('glass', 0.42 * k, { at: at_ + rnd(0.08, 0.25), pan: rnd(-0.8, 0.8) }); if (k > 0.3) inside('creak', 0.25 * k, { at: at_ + rnd(0.5, 0.9) }); };

  // ---- event map
  const H = {
    torpedoFired() { const g = inHull() ? 0.62 : 0.4; m.play('tubeLaunch', { gain: g, dest: m.inside, hull: 0.35, lp: inHull() ? 0 : 900, rate: rnd(0.95, 1.05), max: 4 }); m.duck(0.25, 0.3, 1); },
    tubeLoaded() { inside('loaded', 0.32, { pan: rnd(-0.4, 0.4) }); },
    torpedoHit(e) { if (e.dud) return H.torpedoDud(e); const q = outside('torpedoHit', e.pos, { gain: 1.25, ref: 900, under: 1.1, thump: 0.7, sea: 0.5 }), t = inHull() ? q.water : q.air; if (q.d < 900) quake(0.4 * near(q.d, 250), t); m.duck(0.6, 1.2, 3, t); outside('breakup', e.pos, { gain: inHull() ? 0.3 : 0.08, ref: 900, delay: 2.4, max: 2 }); },
    torpedoDud(e) { outside('dudClank', e.pos, { gain: 0.6, ref: 700, under: 1.3 }); },
    torpedoExpired(e) { if (inHull()) outside('bubbles', e.pos, { gain: 0.12, ref: 500 }); },
    depthChargeThrown(e) { if (!inHull()) outside('farGun', e.pos, { gain: 0.4, ref: 300, rate: 1.4 }); },
    depthChargeSplash(e) { const q = at(e.pos); if (inHull()) m.play('splash', { at: q.water, gain: 0.34 * near(q.d, 260, 1.2), rate: rnd(0.55, 0.7), lp: 900, pan: q.pan, hull: 0.5, dest: m.inside, max: 5 }); else outside('splash', e.pos, { gain: 0.5, ref: 160, rate: 0.75, max: 5 }); },
    depthChargeExplode(e) {
      const q = at(e.pos), d = e.distance ?? q.d, t = d / C_WATER / scaleT(), k = near(d, 75, 1.35), hullEar = inHull() || submerged(), click = 0.09 + Math.min(0.28, d / 1800);
      if (hullEar) {
        m.play('dcClick', { at: t, gain: 0.5 * near(d, 260), pan: q.pan, lp: 1500 + 9000 * k, dest: m.inside, hull: 0.6, max: 6 });
        if (d < 330) m.play('dcNear', { at: t + click, gain: 0.35 + 0.95 * k, rate: rnd(0.88, 1.04), lp: 600 + 13000 * k * k + 900 * k, pan: q.pan * 0.6, dest: m.inside, hull: 0.25 + 0.3 * k, max: 5 });
        if (d > 130) m.play('dcFar', { at: t + click, gain: 0.8 * near(d, 520, 1.1), rate: rnd(0.85, 1.05), lp: 260 + 900 * near(d, 500), pan: q.pan * 0.7, dest: m.inside, hull: 0.25, max: 5 });
        if (d < 420) m.play('pressureWave', { at: t + click + 0.05, gain: 0.7 * k, dest: m.inside, max: 3 });
        quake(k, t + click); m.duck(0.35 + 0.45 * k, 0.6, 2.5, t + click); if (d < 60) m.shocked(1 - d / 75, t + click);
        if (k > 0.45) inside('groan', 0.3 * k, { at: t + click + rnd(0.8, 1.6), max: 3 });
      } else { outside('torpedoHit', e.pos, { gain: 0.7, ref: 350, rate: 1.1, thump: 0.6, max: 4 }); outside('bigSplash', e.pos, { gain: 0.5, ref: 200, delay: 0.5, max: 3 }); }
    },
    gunFired(e) {
      const q = at(e.pos, e.owner === 'player' ? 8 : 1500), kind = e.kind;
      if (e.owner === 'player') {
        const g = view?.mode === 'gun' ? 1.25 : view?.mode === 'bridge' ? 1 : 0.45; if (kind === 'mg') { m.play('mg', { gain: 0.4 * g, rate: rnd(0.95, 1.08), sea: 0.12, max: 6 }); return; }
        m.play('deckGun', { gain: g, rate: rnd(0.97, 1.03), sea: 0.55, max: 3 }); m.play('pressureWave', { gain: 0.35 * g, rate: 1.6, max: 2 }); m.play('casing', { at: 1.05, gain: 0.13, pan: 0.45, rate: rnd(0.96, 1.05), sea: 0.05 }); if (ctx.currentTime > reloadAt) { m.play('reload', { at: 1.75, gain: 0.17, pan: 0.15 }); reloadAt = ctx.currentTime + 1.5; } m.duck(0.4, 0.4, 1.4); m.shocked(0.3, 0.05); return;
      }
      if (kind === 'mg') outside('mg', e.pos, { gain: 0.45, ref: 450, rate: rnd(0.85, 1.05), sea: 0.12, max: 6 }); else { outside('farGun', e.pos, { gain: 0.85, ref: 1100, rate: rnd(0.9, 1.12), under: 0.45, sea: 0.6, max: 6 }); if (q.d < 700 && !inHull()) outside('deckGun', e.pos, { gain: 0.5, ref: 250, rate: 0.95, max: 2 }); }
    },
    shellSplash(e) { const q = at(e.pos); if (q.d > 2500) return; if (e.kind === 'mg') outside('splash', e.pos, { gain: 0.16, ref: 90, rate: rnd(1.4, 1.8), under: 0.6, max: 4 }); else { outside('bigSplash', e.pos, { gain: 0.85, ref: 170, rate: rnd(0.95, 1.2), under: 1.1, max: 4 }); outside('explosion', e.pos, { gain: 0.42, ref: 200, rate: 1.25, under: 1, max: 3 }); if (q.d < 90) quake(0.3 * (1 - q.d / 90), q.water); } },
    shellHit(e) { if (!e.ship) { const mg = e.kind === 'mg'; m.play('metalHit', { gain: mg ? 0.22 : 0.95, rate: mg ? rnd(1.6, 2.1) : rnd(0.85, 1), dest: inHull() ? m.inside : m.amb, hull: 0.5, pan: rnd(-0.4, 0.4), max: 4 }); if (!mg) { quake(0.7); m.shocked(0.35); } return; } outside('explosion', e.pos || e.ship, { gain: e.kind === 'mg' ? 0.12 : 0.7, ref: 600, rate: rnd(0.95, 1.2), under: 0.6, max: 4 }); outside('metalHit', e.pos || e.ship, { gain: 0.3, ref: 450, max: 3 }); },
    shipExplosion(e) { const s = clamp((e.size || 20) / 40, 0.5, 1.6), q = outside('bigExplosion', e.pos || e.ship, { gain: 1.15 * s, ref: 1300, rate: lerp(1.1, 0.85, s / 1.6), thump: 0.7, sea: 0.6, max: 2 }); m.duck(0.6, 1.2, 3, inHull() ? q.water : q.air); },
    shipSinking(e) { outside('breakup', e.ship, { gain: inHull() ? 0.55 : 0.16, ref: 1000, delay: 3.5, rate: rnd(0.9, 1.05), max: 2 }); },
    shipBreakup(e) { outside('crunch', e.pos || e.ship, { gain: 0.8, ref: 900, rate: 0.7, max: 2 }); outside('breakup', e.pos || e.ship, { gain: inHull() ? 0.75 : 0.3, ref: 1100, rate: 0.85, delay: 0.6, max: 2 }); },
    shipSunk(e) { outside('bubbles', e.ship, { gain: inHull() ? 0.35 : 0.2, ref: 700 }); outside('deepGroan', e.ship, { gain: inHull() ? 0.28 : 0.05, ref: 1000, delay: 1.5, rate: 0.75 }); },
    playerDamaged(e) { const a = clamp((e.amount || 0.1) * 3, 0.15, 1); if (e.cause !== 'depth charge' && !/shell|gun/i.test(e.cause || '')) inside('metalHit', 0.4 * a, { rate: 0.8 }); inside('hullPing', 0.35 * a, { at: 0.25, rate: rnd(0.7, 0.95) }); if (e.flooding) { inside('splash', 0.3, { at: 0.35, rate: 0.9 }); inside('valve', 0.12, { at: 2.2 }); } },
    playerDestroyed() { m.play('collapse', { gain: 1.15, dest: m.inside, hull: 0.35, max: 1 }); m.play('bubbles', { at: 5.2, gain: 0.45, rate: 0.7, dest: m.inside, sea: 0.4 }); m.duck(0.9, 6, 4); },
    grounded() { inside('crunch', 0.5, { max: 1, lp: 1500 }); inside('scrape', 0.5, { at: 0.1, max: 1 }); quake(0.35); },
    rammed() { m.play('crunch', { gain: 1.05, dest: m.inside, hull: 0.5, max: 2 }); inside('scrape', 0.5, { at: 0.7, rate: 0.8, max: 1 }); quake(0.9); m.shocked(0.4, 0.1); m.duck(0.6, 1.5, 2); },
    ping(e) {
      const r = e.range ?? 1200, rel = wrapPi((e.bearing || 0) - (view?.bearing || 0)), k = inHull() ? 1 : submerged() ? 0.5 : 0.1, g = k * (0.09 + 0.5 * near(r, 650, 1.15)), id = e.ship?.id ?? 0, tune = 1 + ((typeof id === 'number' ? id : String(id).length * 3) % 5 - 2) * 0.028, pan = Math.sin(rel) * 0.8;
      m.play('ping', { gain: g, rate: tune, lp: 1400 + 6000 * near(r, 700), pan, dest: m.ping, hull: 0.35, sea: 0, max: 5 });
      m.play('ping', { at: 0.42 + r / 2600, gain: g * 0.16, rate: tune * 0.992, lp: 1300, pan: -pan * 0.6, dest: m.ping, hull: 0.5, max: 5 }); // reverberation off the bottom
      if (e.hit) { m.play('tink', { at: 0.012, gain: k * (0.12 + 0.34 * near(r, 500)), rate: tune * rnd(0.98, 1.02), pan: pan * 0.5, dest: m.ping, hull: 0.8, max: 4 }); if (r < 500) inside('hullPing', 0.07, { at: 0.02, rate: 1.7, hp: 600 }); }
    },
    alertChanged(e) { if (e.to >= 3 && (e.from ?? 0) < 3) mus.stab(); else if (e.to < (e.from ?? 0) && e.to === 0) mus.relief(); },
    detected() { mus.detected(); },
    contactLost() { mus.relief(); },
    searchlight(e) { if (e.on && !inHull()) outside('lever', e.ship, { gain: 0.25, ref: 500, rate: 0.7 }); },
    flareFired(e) { outside('flare', e.pos, { gain: 0.45, ref: 900, under: 0.2 }); },
    dive() { alarm(); m.play('vent', { at: 1.3, gain: inHull() ? 0.4 : 0.6, dest: inHull() ? m.inside : m.amb, hull: 0.2, max: 1 }); if (!inHull()) m.play('thunk', { at: 2.4, gain: 0.35, rate: 0.8 }); },
    surface() { blow(0.5); },
    blowBallast() { blow(0.65); },
    scope(e) { inside('lever', 0.12); if (e.up) inside('lensWater', 0.13, { at: 1.6, hull: 0.1, pan: 0 }); },
    telegraph(e) { if (e.index === lastTel) return; lastTel = e.index; m.play('telegraph', { gain: inHull() ? 0.2 : 0.13, dest: m.inside, hull: 0.35, lp: inHull() ? 0 : 2600, pan: -0.25, max: 2 }); if ((TELEGRAPH[e.index]?.f ?? 0) && Math.random() < 0.3) inside('valve', 0.03, { at: 0.9, pan: 0.5 }); },
    crush() { inside('deepGroan', 0.55, { rate: rnd(0.7, 0.85), max: 3 }); inside('hullPing', 0.5, { at: rnd(0.4, 1.4), rate: 0.7 }); inside('rattle', 0.3, { at: 0.6 }); inside('crunch', 0.16, { at: rnd(1, 2), rate: 0.6, lp: 700, max: 2 }); },
    message(e) { const k = e.kind || 'info'; m.play('squelch', { gain: k === 'info' ? 0.075 : 0.1, rate: k === 'good' ? 1.15 : k === 'bad' ? 0.82 : 1, dest: m.ui, max: 1, lp: 4200 }); if (k === 'warn' || k === 'bad') for (let i = 0; i < (k === 'bad' ? 3 : 2); i++) m.play('mTick', { at: 0.2 + i * 0.12, gain: 0.09, rate: k === 'bad' ? 0.75 : 1, dest: m.ui, max: 4 }); },
    missionEnd(e) { if (ended) return; ended = true; if (e.won) mus.victory(); else mus.defeat(); },
    ui() { m.play('uiClick', { gain: 0.13, dest: m.ui, max: 3 }); },
  };
  const boat = () => world?.scenario?.boat || 'type7';
  function alarm() { const g = inHull() ? 0.3 : 0.2; if (boat() === 'type7') m.play('alarmBell', { gain: g, dest: m.inside, hull: 0.35, lp: inHull() ? 6500 : 3000, max: 1 }); else m.play('klaxon', { gain: g * 1.05, dest: m.inside, hull: 0.45, max: 1 }); }
  function blow(g) { inside('valve', 0.07); m.play('ballastBlow', { at: 0.35, gain: g * (inHull() ? 0.8 : 1), dest: inHull() ? m.inside : m.amb, hull: 0.2, max: 1 }); inside('groan', 0.12, { at: 2 }); }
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
    amb.update(paused ? 0 : dt, world, view, menu); hyd.update(paused || menu ? null : world, view, menu ? 0 : inHull() ? 1 : 0.14);
    mus.update(dt, menu ? 'menu' : run && !ended ? 'game' : 'off', clamp(Math.round(world?.alert || 0), 0, 3), !!p?.silent);
  }
  function setPaused(b) { b = !!b; if (b === paused) return; paused = b; if (!ctx) return; const t = ctx.currentTime; m.world.gain.setTargetAtTime(b ? 0 : 1, t, b ? 0.08 : 0.25); m.music.gain.setTargetAtTime(b ? 0.35 : 1, t, 0.2); }
  /** Silence everything now (mission left). The next update() after 0.5 s starts again from a clean state. */
  function stop() { if (!ctx) return; m.killAll(); hyd.update(null, view, 0); mus.stop(); mus.quietUntil = 0; amb.o = amb.i = 0; ended = false; lastWorld = null; hold = ctx.currentTime + 0.5; }
  function dispose() { offs.forEach((f) => f()); bank.stop(); globalThis.document?.removeEventListener?.('visibilitychange', onVis); if (ctx && !context) ctx.close().catch(() => {}); ctx = null; }

  return {
    unlock, update, setPaused, stop, dispose,
    setVolume(v) { vol = clamp(+v || 0); m?.setVolume(vol); },
    setMuted(b) { muted = !!b; m?.setMuted(muted); },
    duck(a = 0.6, hold_ = 0.5, rel = 1.5) { m?.duck(a, hold_, rel); },
    /** direct access for tests and cinematics */
    play(name, o) { return ctx ? m.play(name, o) : null; },
    events: Object.keys(H),
    get context() { return ctx; }, get mixer() { return m; }, get music() { return mus; }, get ambience() { return amb; }, get hydrophone() { return hyd; }, bank, screwLevel,
  };
}
