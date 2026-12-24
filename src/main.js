import * as THREE from 'three';
import { Env } from './core/env.js';
import { WaveField } from './core/waves.js';
import { Bus } from './core/bus.js';
import { Input } from './core/input.js';
import { SUB, TELEGRAPH } from './core/constants.js';
import { clamp, damp, lerp, wrap2pi, wrapPi, DEG, smoothstep } from './core/math.js';
import { Post } from './render/post.js';
import { createOcean } from './render/ocean.js';
import { createAtmosphere } from './render/atmosphere.js';
import { createShip } from './models/ships.js';
import { createSubmarine } from './models/submarine.js';
import { createTorpedoes } from './models/sub/torpedo.js';
import { createInterior } from './models/interior.js';
import { createEffects } from './fx/effects.js';
import { createAirFX } from './fx/air.js';
import { createSeaSpray, ROUGH } from './fx/seaspray.js';
import { createSeaLife } from './fx/sealife.js';
import { OutsideCamera, OUTSIDE_FOV } from './render/outside.js';
import { Replay } from './render/replay.js';
import { nextRepair, newSystems } from './sim/repairs.js';
import { SCENARIOS } from './world/scenarios.js';
import { createTerrain } from './world/terrain.js';
import { createLandscape } from './world/landscape.js';
import { createSim } from './sim/sim.js';
import { chargesNear } from './sim/leaks.js';
import { createHUD } from './ui/hud.js';
import { createAudio } from './audio/audio.js';
import { CREDITS } from './credits.js';

const params = new URLSearchParams(location.search);
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem('sk.' + k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem('sk.' + k, JSON.stringify(v)); } catch { /* private mode */ } } };
const BASE_FOV = { menu: 42, bridge: 62, gun: 52, periscope: 44, control: 60, flak: 62, outside: OUTSIDE_FOV };
const MAX_ZOOM = { bridge: 7, gun: 3.5, periscope: 6, control: 1.6, menu: 1, flak: 2, outside: 1 };

class Game {
  constructor() {
    this.canvas = document.getElementById('view');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, powerPreference: 'high-performance' });
    const r = this.renderer; r.toneMapping = THREE.NoToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = false;
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(60, 1, 0.3, 40000); this.camera.rotation.order = 'YXZ';
    this.env = new Env(); this.waves = new WaveField(); this.bus = new Bus(); this.quality = params.get('quality') || store.get('quality', 'high');
    this.ctx = { THREE, renderer: r, scene: this.scene, camera: this.camera, env: this.env, waves: this.waves, bus: this.bus, quality: this.quality };
    this.post = new Post(r); this.input = new Input(this.canvas); this.sens = store.get('sens', 1);
    this.time = 0; this.scale = 1; this.paused = false; this.state = 'loading'; this.renderScale = 1; this.fpsAcc = { t: 0, n: 0, bad: 0 };
    this.fade = { v: 0, to: 1, then: null }; this.shake = 0; this.wet = 0; this.damageFlash = 0;
    this.view = { mode: 'menu', bearing: 0, pitch: 0, zoom: 1, fov: 42 * DEG, timeScale: 1, paused: false, binoculars: false, project: (x, y, z) => this.project(x, y, z) };
    this.controlYaw = 0; this.controlPitch = 0; this.zoomTarget = 1; this.eye = new THREE.Vector3(); this.tmp = new THREE.Vector3(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(0, 0, 0, 'YXZ');
    this.outside = new OutsideCamera(this.ctx); this.view.outside = this.outside.info; this.ships = new Map(); this.shipPool = [];
    addEventListener('resize', () => this.resize()); this.resize(); this.bindInput(); this.bindBus();
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); fatal('The graphics context was lost. Reload the page to continue.'); });
  }
  async load() {
    const step = async (p, text, fn) => { this.hud?.setLoading?.(p, text); await new Promise((r) => setTimeout(r, 0)); const t0 = performance.now(); const v = await fn(); if (params.has('debug')) console.info(text, Math.round(performance.now() - t0), 'ms'); return v; };
    this.audio = createAudio({ bus: this.bus }); this.audio.setVolume?.(store.get('vol', 0.8)); this.audio.setVoices?.(store.get('voices', true)); this.audio.setMusicVolume?.(store.get('music', 1));
    this.hud = createHUD(document.getElementById('hud'), { bus: this.bus, actions: this.actions() }); this.hud.setCredits?.(CREDITS);
    this.atmo = await step(0.1, 'Reading the weather', () => createAtmosphere(this.ctx)); this.scene.add(this.atmo.group);
    this.ocean = await step(0.3, 'Filling the ocean', () => createOcean(this.ctx)); this.scene.add(this.ocean.group);
    this.fx = await step(0.5, 'Arming torpedoes', () => createEffects(this.ctx)); this.scene.add(this.fx.group); this.airfx = createAirFX(this.ctx); this.scene.add(this.airfx.group); this.life = createSeaLife(this.ctx); this.scene.add(this.life.group); this.seaspray = createSeaSpray(this.ctx); this.seaspray.setNoise(this.atmo.noise); this.scene.add(this.seaspray.group); this.fish = createTorpedoes(this.ctx); this.scene.add(this.fish.group);
    { const r = params.get('replay'), t = params.has('test'); this.replay = new Replay(this, { force: r === 'force', off: r === '0' || (t && !r), on: store.get('replay', true) }); } // &replay=0 never, &replay=force after every sinking; a test page shows none unless it asks
    this.interior = await step(0.65, 'Checking the control room', () => createInterior(this.ctx));
    await step(0.8, 'Raising steam', () => this.setupMenuScene());
    await step(0.92, 'Closing the hatches', () => this.warm());
    this.hud.setLoading?.(1, ''); const unlock = () => this.audio.unlock(); addEventListener('pointerdown', unlock); addEventListener('keydown', unlock);
    const auto = params.get('mission'); if (auto) this.start(SCENARIOS[+auto - 1]?.id || auto); else this.toMenu();
    this.last = performance.now(); this.renderer.setAnimationLoop((t) => this.frame(t)); window.__game = this;
    requestAnimationFrame(() => requestAnimationFrame(() => (window.__ready = true)));
  }
  warm() { // compile programs up front, otherwise the first explosion stutters
    const r = this.renderer, was = r.getRenderTarget(); r.setRenderTarget(this.post.main); // the scenes are drawn into this target: a program for the screen is another program
    const hidden = []; this.scene.traverse((o) => { if (!o.visible) { hidden.push(o); o.visible = true; } });
    this.renderer.compile(this.scene, this.camera); hidden.forEach((o) => (o.visible = false));
    this.renderer.compile(this.interior.scene, this.interior.camera); r.setRenderTarget(was);
  }
  resize() {
    this.dirty = true; // also redraw while the game is paused
    const w = innerWidth, h = innerHeight, cap = { high: 1.5, medium: 1.1, low: 0.8 }[this.quality] || 1.5;
    this.renderer.setPixelRatio(Math.max(0.5, Math.min(devicePixelRatio, cap) * this.renderScale)); this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); if (this.interior) { this.interior.camera.aspect = w / h; this.interior.camera.updateProjectionMatrix(); } this.post.setSize();
  }
  // ------------------------------------------------------------------ world set-up
  clearMission() {
    this.replay?.reset(null); this.audio?.stop?.();
    for (const s of this.ships.values()) { this.scene.remove(s.group); s.dispose?.(); } this.ships.clear();
    if (this.sub) { this.scene.remove(this.sub.group); this.sub.dispose?.(); this.sub = null; }
    if (this.land) { this.scene.remove(this.land.group); this.land.dispose?.(); this.land = null; }
    this.sim = null; this.world = null;
  }
  setEnv(name) { this.atmo.setPreset(name); this.waves.setSea(this.env.preset.sea); }
  setupMenuScene() {
    this.clearMission(); this.setEnv('sunset'); this.menuT = 0;
    this.sub = createSubmarine('type7', this.ctx); this.sub.setView?.('outside'); this.scene.add(this.sub.group);
    const mk = (id, type, nation, x, z) => ({ id, type, nation, name: '', x, z, heading: 1.9, speed: 4, hp: 1, maxHp: 1, length: 118, beam: 16, draft: 7, height: 22, state: 'cruise', alert: 0, fire: 0, smoke: 0.5, damage: [], sink: null, light: null });
    const p = { x: 0, z: 0, depth: 0, orderedDepth: 0, vy: 0, heading: 1.75, orderedHeading: null, rudder: 0, speed: 2.2, telegraph: 5, pitch: 0, roll: 0, surfaced: true, battery: 1, diesel: true, air: 1, hull: 1, flooding: 0, silent: false, noise: 0, visibility: 1, scope: 0, scopeWanted: false, seaFloor: 3000, tubes: [], torpedoes: 0, salvo: 1, gun: { yaw: 0, pitch: 0, ready: 1, ammo: 0, manned: false }, flak: { manned: false, yaw: Math.PI, pitch: 0.42, drum: 40, drumSize: 40, rounds: 0, reload: 1, firing: false }, systems: newSystems(), repair: { priority: null, job: null, progress: 0 }, tdc: { targetId: null, quality: 0, solution: null } };
    this.world = { t: 0, status: 'running', stats: { sunk: [] }, objectives: [], alert: 0, detection: 0, player: p, ships: [mk('m1', 'cargo', 'uk', -900, -500), mk('m2', 'tanker', 'uk', -1300, -200), mk('m3', 'destroyer', 'uk', -500, -1100)], torpedoes: [], depthCharges: [], shells: [], flares: [], contacts: [], pings: [], aircraft: [], bombs: [], airTorpedoes: [], flakShells: [], survivors: [], slicks: [] };
    for (const s of this.world.ships) this.addShip(s);
    this.fx.setShipModels?.(this.ships); this.airfx.reset?.(); this.life.reset();
  }
  addShip(s) { const m = createShip(s.type, s.nation, this.ctx, { name: s.name }); this.ships.set(s.id, m); this.scene.add(m.group); return m; }
  toMenu() { this.state = 'menu'; this.scale = 1; this.input.enabled = false; this.input.unlock(); this.view.mode = 'menu'; this.pendingMode = null; this.bus.emit('viewChanged', { mode: 'menu' }); this.paused = false; this.fadeIn(); this.hud.setPaused?.(false); this.hud.showMenu(SCENARIOS); }
  start(id) {
    this.state = 'loading'; this.hud.setLoading?.(0.6, 'Casting off'); this.fade.v = 0; setTimeout(() => { try { this.begin(id); } catch (e) { console.error(e); fatal('This mission could not start: ' + e.message); return; } this.hud.setLoading?.(1, ''); this.last = performance.now(); }, 60);
  }
  begin(id) {
    const sc = SCENARIOS.find((s) => s.id === id) || SCENARIOS[0]; this.scenario = sc; this.clearMission(); this.setEnv(sc.env);
    this.terrain = createTerrain(sc); this.land = createLandscape(this.ctx, sc, this.terrain); this.scene.add(this.land.group);
    this.sim = createSim(sc, { terrain: this.terrain, waves: this.waves, bus: this.bus, seed: +(params.get('seed') || Date.now() % 1e6) }); this.world = this.sim.world;
    this.sub = createSubmarine(sc.boat, this.ctx, { emblem: { sc7: 'horseshoe', scapa: 'bull' }[sc.id] ?? null, number: null }); this.scene.add(this.sub.group);
    for (const s of this.world.ships) this.addShip(s);
    this.replay.reset(this.world); this.fx.reset?.(); this.airfx.reset?.(); this.life.reset(); this.seaspray.reset(); this.pendingMode = null; this.view.mode = 'menu'; this.ocean.reset?.(); this.fx.setShipModels?.(this.ships); this.fx.setSubmarine?.(this.sub); this.hud.setTerrain?.(this.terrain);
    this.view.bearing = this.world.player.heading; this.view.pitch = -2 * DEG; this.zoomTarget = this.view.zoom = 1; this.wantScope = this.world.player.depth > 5; this.scale = 1; this.paused = false; this.endT = 0; this.wet = 0; this.shake = this.kick = this.kickV = this.jerk = this.pulse = 0; this.damageFlash = 0; this.controlYaw = this.controlPitch = 0;
    if (this.wantScope) this.sim.cmd.setScope(true);
    this.setMode(this.world.player.depth < SUB.bridgeMaxDepth ? 'bridge' : 'control', true);
    this.sub.update(0, this.world.player); this.warm(); this.state = 'play'; this.input.enabled = true; this.hud.setPaused?.(false); this.hud.showGame(); this.fade.v = 0; this.fadeIn(); this.canvas.focus({ preventScroll: true });
  }
  // ------------------------------------------------------------------ commands
  actions() {
    return {
      selectScenario: (id) => { this.previewId = id; }, start: (id) => this.start(id), resume: () => this.pause(false), restart: () => this.start(this.scenario.id),
      quitToMenu: () => { this.setupMenuScene(); this.warm(); this.toMenu(); }, steerTo: (b) => this.sim?.cmd.steerTo(b), setTelegraph: (i) => this.sim?.cmd.setTelegraph(i), setDepth: (m) => this.sim?.cmd.setDepth(m),
      setVolume: (v) => { this.audio.setVolume(v); store.set('vol', v); }, setQuality: (q) => { this.quality = this.ctx.quality = q; store.set('quality', q); this.renderScale = 1; this.resize(); }, setSensitivity: (v) => { this.sens = v; store.set('sens', v); },
      command: (n) => this.command(n), setRepair: (k) => this.repair(k),
      setVoices: (on) => { this.audio.setVoices?.(on); store.set('voices', on); }, setMusicVolume: (v) => { this.audio.setMusicVolume?.(v); store.set('music', v); }, setReplay: (on) => { this.replay.on = on; store.set('replay', on); }, settings: { voices: store.get('voices', true), replay: store.get('replay', true), music: store.get('music', 1), volume: store.get('vol', 0.8), quality: this.quality, sensitivity: this.sens },
    };
  }
  repair(key) { // a click on the system that is already first puts the crew back on its own order
    const c = this.sim?.cmd, p = this.world?.player; if (!c || this.state !== 'play' || this.paused) return; c.setRepair?.(p.repair?.priority === key ? null : key);
  }
  /** the station that fits the present depth */
  station() { const p = this.world.player; return p.depth < SUB.bridgeMaxDepth && !p.scopeWanted ? 'bridge' : p.scopeWanted && p.scope > 0.55 && p.depth <= SUB.periscopeMaxDepth + 1.5 ? 'periscope' : 'control'; }
  command(n) {
    const c = this.sim?.cmd, p = this.world?.player; if (!c || this.state !== 'play' || this.paused || this.replay.active) return;
    const msg = (text, kind = 'warn') => this.bus.emit('message', { text, kind });
    if (this.view.mode === 'outside') {
      if (n === 'periscope' && p.scopeWanted) return this.setMode(this.station()); if (n === 'fire' || n === 'lock' || n === 'unlock') return n === 'fire' ? msg('Leave the outside view to aim. Press Esc.', 'info') : undefined;
      if (n === 'periscope' || n === 'bridge' || n === 'gun' || n === 'flak') this.setMode(this.station());
    }
    switch (n) {
      case 'outside': if (this.pendingMode === 'outside') break; if (this.view.mode === 'outside') this.outside.next(this.world, this.ships); else { c.manGun(false); this.setMode('outside'); } break;
      case 'flak':
        if (this.view.mode === 'flak') this.setMode('bridge'); else if (p.depth >= 1.2) msg('The flak gun needs a dry deck. Press X to surface.'); else if (this.waves.hs > ROUGH) msg('Too much sea for the guns. The waves run over the deck.'); else { this.wantScope = false; c.setScope(false); this.force('flak'); } break;
      case 'repair': if (this.view.mode === 'flak') c.reloadFlak?.(); else { const k = nextRepair(p); if (k || p.repair?.priority) c.setRepair?.(k); else msg('Nothing is broken.', 'info'); } break;
      case 'surface': this.wantScope = false; c.setScope(false); c.surface(); break;
      case 'periscopeDepth': this.wantScope = true; c.manGun(false); c.periscopeDepth(); break;
      case 'dive': this.wantScope = false; c.setScope(false); c.manGun(false); c.dive(); break;
      case 'periscope':
        if (this.view.mode === 'periscope' || p.scopeWanted) { this.wantScope = false; c.setScope(false); }
        else if (p.depth > SUB.periscopeMaxDepth) msg('Too deep for the periscope. Press C for periscope depth.');
        else { this.wantScope = true; c.manGun(false); c.setScope(true); } break;
      case 'bridge': if (p.depth < SUB.bridgeMaxDepth) { this.wantScope = false; c.setScope(false); c.manGun(false); this.force('bridge'); } else msg('The bridge is under water. Press X to surface.'); break;
      case 'gun':
        if (this.view.mode === 'gun') { c.manGun(false); this.setMode('bridge'); }
        else if (p.depth >= 1.2) msg('The deck gun needs a dry deck. Press X to surface.'); else if (this.waves.hs > ROUGH) msg('Too much sea for the guns. The waves run over the deck.'); else { this.wantScope = false; c.setScope(false); c.manGun(true); this.force('gun'); } break;
      case 'lock': if (p.tdc?.targetId != null && this.view.lockHeld) c.lock(null); else c.lockNearest(this.view.bearing, Math.max(4 * DEG, this.view.fov * 0.35)); break;
      case 'unlock': c.lock(null); break;
      case 'fire': if (!this.canFire() || this.view.mode === 'flak') break; if (this.view.mode === 'gun') { c.triggerGun(true); if (!this.input.held) c.triggerGun(false); } else if (this.view.mode === 'periscope' || this.view.mode === 'bridge') c.fireTorpedo({ bearing: this.view.bearing }); else msg('Raise the periscope to aim.', 'info'); break;
      case 'decoy': c.releaseDecoy(); break; case 'salvo': c.cycleSalvo(); break; case 'steam': case 'electric': c.setTorpedoKind(n); break; case 'silent': c.toggleSilent(); break; case 'steerToView': c.steerTo(this.view.bearing); break;
      case 'faster': this.scale = Math.min(8, this.scale * 2); break; case 'slower': this.scale = Math.max(1, this.scale / 2); break;
      case 'time': this.scale = this.scale >= 8 ? 1 : this.scale * 2; break; // one key: x1, x2, x4, x8 and back to x1
      case 'chart': this.hud.toggleChart?.(); this.input.unlock(); break; case 'help': this.hud.toggleHelp?.(); break;
    }
  }
  /** No weapon fires while the view changes, right after it changed, or behind the chart, the help page or the pause page: that shot was meant for something else. */
  canFire() { return !this.pendingMode && !this.replay.active && this.time > (this.armT || 0) && !this.hud.isOverlayOpen?.(); }
  bindInput() {
    const map = { KeyX: 'surface', KeyC: 'periscopeDepth', KeyV: 'dive', KeyP: 'periscope', KeyB: 'bridge', KeyG: 'gun', KeyL: 'lock', Backspace: 'unlock', KeyF: 'salvo', KeyN: 'silent', KeyJ: 'decoy', Digit1: 'steam', Digit2: 'electric', Numpad1: 'steam', Numpad2: 'electric', KeyU: 'steerToView', KeyT: 'time', Period: 'faster', Comma: 'slower', KeyM: 'chart', KeyH: 'help', KeyO: 'outside', KeyK: 'flak', KeyR: 'repair' };
    this.input.handlers = {
      key: (k) => {
        if (this.state !== 'play') return; if (k === 'Escape') { if (this.hud.closeOverlay?.()) return; if (this.view.mode === 'outside' && !this.paused) { this.setMode(this.station()); return; } this.pause(!this.paused); return; }
        if (this.paused) return; const c = this.sim.cmd;
        if (k === 'KeyW') c.telegraph(1); else if (k === 'KeyS') c.telegraph(-1); else if (k === 'KeyQ') c.changeDepth(-5); else if (k === 'KeyE') c.changeDepth(5);
        else if (k === 'Tab') { if (this.input.locked) this.input.unlock(); else this.input.lock(); } else if (map[k]) this.command(map[k]);
      },
      trigger: (on) => { const c = this.sim?.cmd; this.trigger = on && this.state === 'play' && !this.paused; if (!on) { c?.fireFlak?.(false); c?.triggerGun?.(false); } else if (this.trigger && this.view.mode === 'flak' && this.canFire()) { this.held = true; c.fireFlak(true); } },
      fire: (key) => { if (key || this.view.mode !== 'outside') this.command('fire'); }, zoom: () => { if (this.view.mode === 'outside') { this.outside.recentre(this.world); return; } this.zoomTarget = this.zoomTarget > 1.3 ? 1 : MAX_ZOOM[this.view.mode]; }, lock: () => {},
    };
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.state === 'play' && !params.has('test')) this.pause(true); });
  }
  pause(p) { if (this.state !== 'play') return; this.paused = p; this.input.enabled = !p; if (p) { this.input.unlock(); this.input.trigger(false); } this.hud.setPaused(p); this.audio.setPaused?.(p); this.last = performance.now(); }
  bindBus() {
    const b = this.bus, me = () => this.world?.player, dist = (pos) => (me() ? Math.hypot(pos.x - me().x, pos.z - me().z, (pos.y || 0) + me().depth) : 1e9);
    b.on('depthChargeExplode', (e) => { const d = e.distance ?? dist(e.pos), k = clamp(1.35 - d / 130); this.shake = Math.max(this.shake, k * k * 1.3); });
    b.on('playerDamaged', (e) => { this.damageFlash = Math.max(this.damageFlash, clamp(0.25 + e.amount * 2.5, 0, 0.9)); this.shake = Math.max(this.shake, 0.7); this.scale = 1; });
    b.on('torpedoHit', (e) => { this.shake = Math.max(this.shake, clamp(0.62 - dist(e.pos) / 5200)); this.pulse = Math.max(this.pulse || 0, clamp(1 - dist(e.pos) / 3600)); this.scale = Math.min(this.scale, 1); });
    b.on('shipExplosion', (e) => { this.shake = Math.max(this.shake, clamp(0.85 - dist(e.pos) / 4500)); this.pulse = clamp(1.3 - dist(e.pos) / 4500); });
    b.on('gunFired', (e) => { if (e.ship && e.dir) e.ship.gunBearing = Math.atan2(e.dir.x, -e.dir.z); if (e.owner === 'player') { const a = this.sub?.anchors.gunMuzzle; if (a) { a.getWorldPosition(this.tmp); e.pos = { x: this.tmp.x, y: this.tmp.y, z: this.tmp.z }; } this.shake = Math.max(this.shake, 0.45); this.kickV = (this.kickV || 0) + 0.6; this.sub?.recoil?.(); } });
    b.on('flakFired', (e) => { const a = this.sub?.anchors.flakMuzzle; if (a && e.pos) { a.getWorldPosition(this.tmp); e.pos.x = this.tmp.x; e.pos.y = this.tmp.y; e.pos.z = this.tmp.z; } this.sub?.flakRecoil?.(); if (this.view.mode === 'flak') { this.shake = Math.max(this.shake, 0.11); this.jerk = Math.min(1.6, (this.jerk || 0) + 1); } });
    b.on('bombExplode', (e) => { const k = clamp(1.3 - (e.distance ?? dist(e.pos)) / 160); this.shake = Math.max(this.shake, k * k * 1.3); }); b.on('airTorpedoHit', () => { this.shake = 1.4; });
    b.on('aircraftSighted', () => { this.scale = 1; }); b.on('aircraftAttack', () => { this.scale = 1; });
    b.on('torpedoFired', () => { this.shake = Math.max(this.shake, 0.14); });
    b.on('rammed', () => { this.shake = 1.4; }); b.on('grounded', () => { this.shake = Math.max(this.shake, 0.6); });
    b.on('alertChanged', (e) => { if (e.to >= 2 && e.to > e.from) this.scale = 1; }); b.on('detected', () => { this.scale = 1; });
    b.on('missionEnd', (e) => { if (this.state !== 'play') return; this.scale = 1; this.endInfo = e; this.endT = 2.5; });
  }
  // ------------------------------------------------------------------ views
  fadeIn() { this.fade.to = 1; this.fade.then = null; }
  toFlak(c) { // the picture is dark now: look at the nearest plane, with the gun already on that side
    const p = this.world.player, v = this.view; let d = 3000; v.pitch = 14 * DEG; this.held = false;
    for (const q of this.world.aircraft || []) { const r = Math.hypot(q.x - p.x, q.z - p.z); if (q.state !== 'falling' && r < d) { d = r; v.bearing = wrap2pi(Math.atan2(q.x - p.x, -(q.z - p.z))); v.pitch = clamp(Math.atan2(q.y, r), 0, 60 * DEG); } }
    if (p.flak) { p.flak.yaw = wrapPi(v.bearing - p.heading); p.flak.pitch = v.pitch; } c?.manFlak?.(true);
  }
  force(mode) { if (this.pendingMode) { this.pendingMode = null; this.fade.then = null; if (this.view.mode === mode) { this.fadeIn(); return; } } this.setMode(mode); }
  setMode(mode, now) {
    if (this.view.mode === mode || this.pendingMode === mode) return; const apply = () => {
      const prev = this.view.mode; this.view.mode = mode; this.pendingMode = null; this.armT = this.time + ((prev === 'gun' || prev === 'flak') && mode !== 'gun' && mode !== 'flak' ? 1.2 : 0.3); this.zoomTarget = this.view.zoom = 1; this.sub?.setView?.(mode); const c = this.sim?.cmd; if (mode !== 'flak') c?.manFlak?.(false); c?.manGun(mode === 'gun'); if (mode === 'flak') this.toFlak(c);
      if (mode === 'outside') { this.backBearing = this.view.bearing; this.outside.enter(this.world); } else if (prev === 'outside') { this.view.bearing = this.backBearing ?? this.view.bearing; this.view.pitch = 0; }
      if (mode === 'control' || prev === 'control') { this.controlYaw = this.controlPitch = 0; } if (mode === 'gun' && prev !== 'gun') this.view.pitch = 1 * DEG;
      if (mode === 'periscope' && this.view.pitch < -8 * DEG) this.view.pitch = 0; if (mode === 'bridge' || mode === 'periscope') this.view.pitch = clamp(this.view.pitch, -6 * DEG, 6 * DEG); this.fadeIn(); this.bus.emit('viewChanged', { mode });
    };
    if (now) return apply(); this.pendingMode = mode; this.fade.to = 0; this.fade.then = apply;
  }
  autoMode() {
    const p = this.world.player, m = this.pendingMode || this.view.mode, c = this.sim.cmd, inside = !!this.sub.crew?.inside;
    if (m === 'gun' && p.depth > 1.2) { c.manGun(false); this.setMode(p.depth < SUB.bridgeMaxDepth && !inside ? 'bridge' : 'control'); return; }
    if (m === 'flak' && p.depth > 1.2) { c.manFlak?.(false); this.setMode(p.depth < SUB.bridgeMaxDepth && !inside ? 'bridge' : 'control'); return; }
    if (this.wantScope && !p.scopeWanted && p.depth <= SUB.periscopeMaxDepth && p.depth > 6 && p.vy > -1.2) c.setScope(true);
    const scopeUsable = p.scopeWanted && p.scope > 0.55 && p.depth <= SUB.periscopeMaxDepth + 1.5;
    if (m === 'bridge') { if (p.depth > SUB.bridgeMaxDepth || inside) this.setMode('control'); else if (scopeUsable) this.setMode('periscope'); }
    else if (m === 'periscope') { if (!scopeUsable) this.setMode(p.depth < 1.2 && !inside ? 'bridge' : 'control'); }
    else if (m === 'control') { if (scopeUsable) this.setMode('periscope'); else if (p.depth < 1.2 && !p.scopeWanted && !inside) this.setMode('bridge'); }
  }
  controls(dt) {
    const i = this.input, v = this.view, c = this.sim.cmd, m = i.take(), sens = 0.0022 * this.sens * Math.min(1, v.fov / (50 * DEG));
    const kx = i.axis('ArrowLeft', 'ArrowRight') * dt * 0.7 * Math.min(1, v.fov / (50 * DEG)), ky = i.axis('ArrowDown', 'ArrowUp') * dt * 0.5 * Math.min(1, v.fov / (50 * DEG));
    const dx = m.dx * sens + kx, dy = -m.dy * sens + ky;
    if (v.mode === 'control') { this.controlYaw = clamp(this.controlYaw + dx, -1.75, 1.75); this.controlPitch = clamp(this.controlPitch + dy, -0.7, 0.7); }
    else if (v.mode === 'outside') this.outside.look(m.dx * 0.0032 * this.sens + kx * 1.6, -m.dy * 0.0026 * this.sens + ky * 1.6, m.wheel);
    else { v.bearing = wrap2pi(v.bearing + dx); const lim = { periscope: [-12, 20], bridge: [-65, 70], gun: [-6, 25], flak: [-5, 80] }[v.mode] || [-60, 60]; v.pitch = clamp(v.pitch + dy, lim[0] * DEG, lim[1] * DEG); }
    if (m.wheel && v.mode !== 'outside') this.zoomTarget = clamp(this.zoomTarget * Math.exp(-m.wheel * 0.16), 1, MAX_ZOOM[v.mode]);
    v.zoom = damp(v.zoom, this.zoomTarget, 9, dt);
    const ad = i.axis('KeyA', 'KeyD'); if (ad !== 0) { c.setRudder(ad); this.steering = true; } else if (this.steering) { c.setRudder(0); this.steering = false; }
    if (v.mode === 'gun') c.aimGun(v.bearing, v.pitch);
    if (v.mode === 'flak') { c.aimFlak?.(v.bearing, v.pitch); const on = !!this.trigger && this.canFire(); if (this.held !== on) { this.held = on; c.fireFlak?.(on); } }
    v.binoculars = v.mode === 'bridge' && v.zoom > 1.6;
  }
  project(x, y, z) { const p = this.tmp.set(x, y, z).project(this.camera); const o = this._pr || (this._pr = {}); o.x = (p.x * 0.5 + 0.5) * innerWidth; o.y = (0.5 - p.y * 0.5) * innerHeight; o.visible = p.z < 1 && Math.abs(p.x) < 1.1 && Math.abs(p.y) < 1.1; return o; }
  placeCamera(dt) {
    const v = this.view, cam = this.camera, p = this.world.player, a = this.sub.anchors, t = this.time;
    v.fov = 2 * Math.atan(Math.tan(BASE_FOV[v.mode] * DEG / 2) / v.zoom);
    if (v.mode === 'menu') { // slow drift around the surfaced boat
      const s = this.sub.group.position, an = 2.55 + Math.sin(t * 0.03) * 0.22; cam.position.set(s.x + Math.sin(an) * 46, 0, s.z - Math.cos(an) * 46);
      cam.position.y = Math.max(this.waves.heightAt(cam.position.x, cam.position.z) + 1.1, 2.6 + Math.sin(t * 0.11) * 0.5); cam.up.set(0, 1, 0); cam.lookAt(s.x + Math.sin(an - 1.57) * -15, -1.8, s.z - Math.cos(an - 1.57) * -15); cam.rotateZ(Math.sin(t * 0.4) * 0.008); v.bearing = 0;
    } else if (v.mode === 'outside') {
      this.sub.group.updateMatrixWorld(true); if (this.outside.update(dt, this.world, this.sub, this.ships, cam, this.terrain?.isOpenSea ? null : this.terrain) && this.state === 'play') { this.fade.v = 0; this.fadeIn(); }
      cam.getWorldDirection(this.tmp); v.bearing = wrap2pi(Math.atan2(this.tmp.x, -this.tmp.z)); v.pitch = Math.asin(clamp(this.tmp.y, -1, 1));
    } else {
      const anchor = v.mode === 'gun' ? a.gunEye : v.mode === 'flak' ? a.flakEye : v.mode === 'periscope' ? a.scopeEye : a.bridgeEye; this.sub.group.updateMatrixWorld(true); anchor.getWorldPosition(this.eye); cam.position.copy(this.eye);
      const k = v.mode === 'flak' ? 0 : v.mode === 'periscope' ? 0.3 : 0.4, rel = v.bearing - p.heading, gp = this.sub.group.rotation.x, gr = this.sub.group.rotation.z; // keep part of the boat's motion in the view
      const pitch = (gp * Math.cos(rel) + gr * Math.sin(rel)) * k, roll = (gr * Math.cos(rel) - gp * Math.sin(rel)) * k * (v.zoom > 2 ? 0.4 : 1);
      cam.rotation.set(v.pitch + pitch * (v.zoom > 2 ? 0.25 : 1), -v.bearing, roll);
    }
    if (this.waves.hs > ROUGH && p.depth < 0.5 && v.mode !== 'menu' && v.mode !== 'outside') cam.position.y = Math.max(cam.position.y, this.waves.heightAt(cam.position.x, cam.position.z) + 0.7); // the men duck, the wave goes over them
    if (this.shake > 0.002) { const s = this.shake, n = (f, o) => Math.sin(t * f + o) * Math.sin(t * f * 0.37 + o * 2.1), z = 1 / Math.sqrt(v.zoom); cam.rotateX(n(47, 1) * 0.022 * s * z); cam.rotateY(n(53, 4) * 0.018 * s * z); cam.rotateZ(n(41, 7) * 0.03 * s); cam.position.y += n(61, 3) * 0.06 * s; }
    // recoil: the deck gun throws the view up and it settles; the flak gun hammers the shoulder, but the sight stays on the aim point
    if (this.kickV || this.kick) { for (let k = 0, n = Math.min(8, Math.ceil(dt / 0.012)), e = Math.min(dt / (n || 1), 0.012); k < n; k++) { this.kickV += (-(this.kick || 0) * 70 - this.kickV * 11) * e; this.kick = (this.kick || 0) + this.kickV * e; } if (Math.abs(this.kick) + Math.abs(this.kickV) < 1e-4) this.kick = this.kickV = 0; if (v.mode === 'gun') { cam.rotateX(this.kick); cam.position.y += this.kick * 0.9; } }
    if (this.jerk > 0.01) { if (v.mode === 'flak') { cam.updateMatrixWorld(); const m = cam.matrixWorld.elements; cam.position.x += m[8] * 0.011 * this.jerk; cam.position.y += m[9] * 0.011 * this.jerk; cam.position.z += m[10] * 0.011 * this.jerk; } this.jerk *= Math.exp(-dt * 16); }
    this.shake *= Math.exp(-dt * 2.2); this.pulse = (this.pulse || 0) * Math.exp(-dt * 7);
    v.eyeX = cam.position.x; v.eyeY = cam.position.y; v.eyeZ = cam.position.z; cam.fov = v.fov / DEG; cam.near = v.mode === 'periscope' ? 1.2 : v.mode === 'menu' ? 1 : v.mode === 'outside' ? 0.5 : v.mode === 'flak' ? 0.14 : 0.28; OutsideCamera.fog(this.env, v.mode === 'outside'); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
    const U = this.env.uniforms, B = this.sub.layout.bridge; U.uDeckInv.value.copy(this.sub.group.matrixWorld).invert(); U.uDeckBox.value.set(1.25, B[0], B[1], v.mode === 'bridge' || v.mode === 'gun' || v.mode === 'flak' ? 1 : 0); // for the mist around the tower
    const under = cam.position.y < this.waves.heightAt(cam.position.x, cam.position.z) - 0.05; this.env.uniforms.uCamUnder.value = under ? 1 : 0;
    if (under) this.wet = 1; else this.wet = Math.max(0, this.wet - dt * 0.3); this.under = under;
  }
  // ------------------------------------------------------------------ main loop
  tick(dt) { // dt real seconds; public so that tests can fast-forward
    const w = this.world, playing = this.state === 'play' && !this.paused; if (this.paused) return;
    if (this.scale > 1 && this.state === 'play' && chargesNear(w)) this.scale = 1; // charges sink towards us: nobody winds the clock
    const sdt = dt * (playing ? this.scale : 1); this.time += dt; this.env.uniforms.uTime.value = this.time; this.waveT = (this.waveT || 0) + sdt; this.waves.update(this.waveT);
    if (this.sim && this.state !== 'menu') {
      if (playing) this.controls(dt); this.sim.cmd.setView?.(this.view); const n = Math.max(1, Math.ceil(sdt / 0.05)); for (let i = 0; i < n; i++) { this.sim.step(sdt / n); this.replay.record(); } if (playing) this.autoMode();
      if (this.endT > 0 && !this.replay.due && (this.endT -= dt) <= 0) { this.state = 'ended'; this.input.enabled = false; this.input.unlock(); store.set('best.' + this.scenario.id, Math.max(store.get('best.' + this.scenario.id, 0), w.stats.tonnage || 0)); this.hud.showEnd(w, this.endInfo); }
    } else { w.t += dt; w.player.x += Math.sin(w.player.heading) * w.player.speed * dt; w.player.z -= Math.cos(w.player.heading) * w.player.speed * dt; for (const s of w.ships) { s.x += Math.sin(s.heading) * s.speed * dt; s.z -= Math.cos(s.heading) * s.speed * dt; } }
    this.view.timeScale = this.scale; this.view.paused = this.paused;
    this.sub.update(sdt, w.player, w, this.view); this.placeCamera(dt);
    if (this.land && this.terrain?.isOpenSea) this.land.group.visible = !this.under;
    const out = this.view.mode === 'outside' && this.state !== 'menu'; this.fish.update(sdt, w, out);
    for (const m of this.ships.values()) m.live = false;
    for (const s of w.ships) { const m = this.ships.get(s.id); if (!m) continue; m.live = true; m.update(sdt, s); m.group.visible = !(out && !s.sink && !this.known(s)); }
    for (const m of this.ships.values()) if (!m.live) m.group.visible = false; // deep wrecks leave the list
    this.land?.update(sdt, w); this.fx.update(sdt, w); this.airfx.update(sdt, w); this.life.update(sdt, w, this.sub, this.view); this.seaspray.update(sdt, w, this.sub, this.view); this.focus = this.focus || new THREE.Vector3(); this.focus.copy(out ? this.outside.f : this.sub.group.position); this.atmo.update(sdt, w, this.focus); this.ocean.update(sdt, w);
    if (this.view.mode === 'control') { const cv = this._cv || (this._cv = {}); Object.assign(cv, this.view, { bearing: wrap2pi(w.player.heading + this.controlYaw), pitch: this.controlPitch }); this.interior.update(dt, w, cv); }
    this.damageFlash *= Math.exp(-dt * 1.6);
  }
  /** the outside camera shows only ships that the crew knows, or a hull right in front of it */
  known(s) { for (const c of this.world.contacts) if (c.shipId === s.id) return true; const c = this.camera.position; return (s.x - c.x) ** 2 + (s.z - c.z) ** 2 < 62500; }
  frame(t) { // t: display time of the frame; steadier than the clock, so motion does not judder
    const now = t || performance.now(), raw = Math.max(0, (now - this.last) / 1000), dt = Math.min(0.1, raw); this.last = now;
    if (this.replay?.active) { this.replay.frame(dt); this.autoScale(raw); if (!this.paused || this.dirty) { this.dirty = false; this.draw(); } return; } // the world waits
    const f = this.fade; f.v = f.to > f.v ? Math.min(1, f.v + dt * 2.6) : Math.max(f.to, f.v - dt * 5); if (f.v <= 0 && f.then) { const g = f.then; f.then = null; g(); }
    this.tick(dt); this.replay.watch(); this.hud.update(dt, this.world, this.view); this.audio.update(dt, this.world, this.view.mode === 'control' && this._cv ? this._cv : this.view);
    this.autoScale(raw); if (!this.paused || this.dirty) { this.dirty = false; this.draw(); } // scale first: a resize clears the canvas, so it must be drawn again in the same frame
  }
  draw() {
    if (this.replay?.film) return this.replay.draw(); const v = this.view, ctl = v.mode === 'control' && this.state !== 'menu'; this.renderer.info.reset();
    const P = this._pp || (this._pp = {}); P.scope = v.mode === 'periscope' ? 1 : 0; P.wet = ctl ? 0 : v.mode === 'periscope' ? Math.max(smoothstep(0, 1, this.wet), 0.95 * (1 - (this.world.player.systems?.periscope ?? 1))) : v.mode === 'outside' && !this.under ? 0.45 * smoothstep(0.3, 1, this.wet) : 0; if (!ctl && !P.under && this.waves.hs > ROUGH && v.mode !== 'menu') P.wet = Math.max(P.wet, v.mode === 'outside' ? 0 : 0.75 * this.seaspray.wet, this.rainGlass()); P.damage = this.damageFlash * (ctl ? 0.22 : 1); P.fade = this.fade.v; P.under = !ctl && this.under ? 1 : 0; P.night = ctl ? 0 : this.env.uniforms.uNight.value; P.exposure = ctl ? this.interior.exposure || 1 : this.env.exposure * (1 + (0.12 + 0.2 * P.night) * (this.pulse || 0)); if (v.mode === 'outside' && P.under) P.exposure *= OutsideCamera.exposure(this.env, -this.camera.position.y); P.blur = this.paused ? 0.6 : 0; P.shock = this.fx.deep.shock; if (ctl) P.shock.w = 0; P.grain = ctl || P.night > 0.5 ? 0.022 : 0.014;
    if (ctl) this.post.render(this.interior.scene, this.interior.camera, this.time, P); else this.post.render(this.scene, this.camera, this.time, P);
  }
  /** drops on the glass: periscope and binoculars in the rain */
  rainGlass() { const v = this.view, r = this.env.uniforms.uRain.value; return v.mode === 'periscope' ? 0.3 * r * clamp(this.world.player.scope || 0) : v.mode === 'bridge' ? 0.3 * r * smoothstep(1.8, 3, v.zoom) : 0; }
  autoScale(raw) { // drop the resolution when the machine cannot hold ~45 fps
    const a = this.fpsAcc; if (raw > 0.25) return; a.t += raw; a.n++; if (a.t < 1.5) return; const fps = a.n / a.t; window.__stats = { fps: Math.round(fps), calls: this.renderer.info.render.calls, tris: this.renderer.info.render.triangles, scale: this.renderScale }; a.t = a.n = 0;
    if (params.has('test')) return; a.bad = fps < 42 ? a.bad + 1 : 0; if (a.bad >= 2 && this.renderScale > 0.55) { this.renderScale = Math.max(0.55, this.renderScale - 0.15); a.bad = 0; this.resize(); }
  }
  /** test helper: simulate s seconds without drawing */
  skip(s) { this.replay.stop(); this.replay.fast = true; for (let t = 0; t < s; t += 1 / 20) this.tick(1 / 20); this.replay.fast = false; this.fade.v = this.fade.to; if (this.fade.then) { const g = this.fade.then; this.fade.then = null; g(); this.fade.v = 1; } }
}
function fatal(msg) { const el = document.getElementById('fatal'); el.textContent = msg; el.style.display = 'grid'; }
try { const g = new Game(); g.load().catch((e) => { console.error(e); fatal('Silent Killer could not start: ' + e.message); }); } catch (e) { console.error(e); fatal('Silent Killer needs WebGL 2. Turn on hardware acceleration in your browser and reload.'); }
void lerp; void wrapPi; void TELEGRAPH;
