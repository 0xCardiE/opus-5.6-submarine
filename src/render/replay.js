// The shot replay: a short film of the torpedo that sank a ship, from the tube to the hit. The simulation stands still meanwhile and nothing in it changes.
// The film plays in the normal scene, at the real places, with its own small world: copies of the recorded poses (shotlog.js), a clean second model of
// the ship, a second set of effects with its own event bus, and its own wakes. The live effects are only hidden, so they go on as they were.
import * as THREE from 'three';
import { Bus } from '../core/bus.js';
import { clamp, lerp, smoothstep, wrap2pi, worldToLocal } from '../core/math.js';
import { createShip } from '../models/ships.js';
import { createEffects } from '../fx/effects.js';
import { createReplaySound } from '../audio/replay.js';
import { OutsideCamera } from './outside.js';
import { ShotLog, Track, busy, TIMES } from './shotlog.js';

const OUT = 0.28, IN = 0.22, END = 0.4;                                  // s: fade out of the game, fade in of a shot after black, fade out of the film
const DUR = { tube: 2.0, run: 1.7, target: 2.3, blast: 3.9 };          // s of film for each shot
const ORDER = ['tube', 'run', 'target', 'blast'];
const ease = (u) => u * u * (3 - 2 * u), S = Math.sin, C = Math.cos;

export class Replay {
  /** force: every sinking starts a film. off: never */
  constructor(game, { force = false, off = false, on = true } = {}) {
    const g = this.g = game, ctx = g.ctx; this.force = force; this.off = off; this.on = on; this.active = false; this.film = false; this.log = new ShotLog(); this.sound = createReplaySound(g.audio);
    this.bus = new Bus(); this.fx = createEffects({ ...ctx, bus: this.bus, share: { atlas: g.fx.atlas, lamps: g.fx.lamps, max: 3600 } }); this.fx.group.visible = false; ctx.scene.add(this.fx.group);
    const w = g.ocean.wakes; this.wakes = { slots: w.slots.map((s) => ({ ...s, id: null, n: 0, total: 0, used: -1, sp: null, st: null, pts: new Float32Array(s.pts.length) })), spl: w.spl.map((s) => ({ ...s, on: false })), next: 0, frame: 0, t: 0 };
    this.models = new Map(); this.P = {}; this.row = new Float64Array(12); this.eye = new THREE.Vector3(); this.aim = new THREE.Vector3(); this.a = new THREE.Vector3(); this.b = new THREE.Vector3(); this.hidden = [];
    this.fish = { id: 'film', x: 0, z: 0, depth: 0, setDepth: 0, heading: 0, course: 0, speed: 0, owner: 'player', alive: true, run: 0, kind: 'steam', wake: 1 };
    g.bus.on('torpedoFired', (e) => this.log.fired(e)); g.bus.on('*', (e, type) => { if (!this.active) this.log.note(e, type); }); g.bus.on('torpedoHit', (e) => { this.log.hit(e); if (g.view.mode === 'outside' && g.outside.info.target === 'torpedo' && e.torpedo) this.watched = e.torpedo.id; }); g.bus.on('shipSinking', (e) => this.log.sinking(e));
    this.page(); this.guard();
  }
  page() {
    const e = this.el = document.createElement('div'); e.className = 'sk-film'; e.setAttribute('aria-live', 'off'); e.innerHTML = '<i></i><i></i><p></p><span>Press any key to skip</span>'; this.root = document.getElementById('hud'); this.root.append(e); this.name = e.querySelector('p');
  }
  /** While the film runs no press reaches the game. The press that skips it is spent, with its repeats and its click. */
  guard() {
    let key = null, click = 0; const stop = (e) => { e.preventDefault(); e.stopImmediatePropagation(); }, live = () => this.active && !this.g.paused, add = (t, f) => addEventListener(t, f, { capture: true, passive: false });
    add('keydown', (e) => { if (key === e.code && e.repeat) return stop(e); if (!live()) return; if (/^(Shift|Control|Alt|Meta|CapsLock)/.test(e.key) || e.metaKey || e.ctrlKey || e.altKey) return; stop(e); if (!e.repeat) { key = e.code; this.skip(); } });
    add('keyup', (e) => { if (e.code === key) key = null; });
    add('pointerdown', (e) => { click = 0; if (!live()) return; stop(e); click = performance.now() + 1200; this.skip(); });
    for (const t of ['mousedown', 'mouseup', 'click', 'dblclick', 'auxclick', 'contextmenu']) add(t, (e) => { if (live() || performance.now() < click) stop(e); });
    for (const t of ['wheel', 'pointermove', 'mousemove']) add(t, (e) => { if (live()) stop(e); });
    document.addEventListener('pointerlockchange', () => { if (live() && !document.pointerLockElement && this.locked) this.skip(); }); // Escape frees the mouse without a key event
  }

  // ---------------------------------------------------------------- when
  /** a new mission or the menu */
  reset(world) { this.stop(); this.log.reset(world); this.watched = -1; }
  record() { if (this.log.w && !this.off) this.log.step(); }
  /** once per frame of play: is there a sinking to show, and does the player have time for it? */
  watch() {
    const g = this.g; if (this.active || this.off || g.state !== 'play' || g.paused || !this.log.kill) return; if (!this.on && !this.force) { this.log.kill = null; return; }
    if (this.log.kill.fish.id === this.watched && !this.force) { this.log.kill = null; return; } // he rode with this torpedo in the outside view and saw it all
    if (g.pendingMode || g.fade.v < 0.99 || g.hud.isOverlayOpen?.()) return;
    const k = this.log.ready(g.time, this.force, (w, q) => busy(w, q, g.view.mode)); if (k) this.start(k);
  }
  /** a film for this sinking comes in the next seconds: the end page waits for it */
  get due() { const k = this.log.kill; return !!k && !this.off && !this.fast && (this.on || this.force) && this.log.w.t - k.t < TIMES.LATE; }
  /** for tests and pictures: the film for a ship (its id, its name or the ship), also when nothing hit it. o: { dist, angle, stern, kind, depth, blow } */
  show(ship, o = {}) {
    const w = this.log.w, p = w?.player, s = w?.ships.find((q) => q === ship || q.id === ship || q.name === ship) || w?.ships[0]; if (!s || this.active) return false; const t = w.t, run = o.dist ?? 900, v = o.speed ?? 20.6, a = s.heading + (o.angle ?? 75) * Math.PI / 180, h = wrap2pi(a + Math.PI);
    const side = S(a - s.heading) < 0 ? -1 : 1, x = s.x + S(s.heading) * (o.fwd ?? 8) + C(s.heading) * side * s.beam * 0.5, z = s.z - C(s.heading) * (o.fwd ?? 8) + S(s.heading) * side * s.beam * 0.5, f = Object.assign(new Track(6, 4), { id: 'show', t0: t - run / v, end: t, side: 1, stern: !!o.stern, kind: o.kind || 'steam', q: null });
    f.boat = { x: x + S(a) * run, z: z - C(a) * run, depth: o.boat ?? Math.max(p.depth, 0), heading: wrap2pi(h + (o.stern ? Math.PI : 0)), pitch: 0, roll: 0, speed: 2 }; for (const q of [t - 1, t]) { const i = f.add(q), d = f.d; d[i + 1] = x - S(h) * v * (t - q); d[i + 2] = z + C(h) * v * (t - q); d[i + 3] = h; d[i + 4] = v; d[i + 5] = o.depth ?? Math.min(4, s.draft * 0.6); }
    const l = worldToLocal(s, x, z), ghost = { ...s, damage: [...(s.damage || []), { fwd: l.fwd, right: l.right, size: 0.75 }], fire: Math.max(s.fire || 0, 0.3) }; if (o.blow) this.extra = { t: t + 0.5, type: 'shipExplosion', e: { ship: ghost, pos: { x: s.x, y: 4, z: s.z }, size: o.blow } };
    return this.start({ t, ship: ghost, fish: f, x, y: -f.d[5], z, parts: s.parts, falls: s.falls, sank: t, live: s });
  }

  // ---------------------------------------------------------------- start and end
  start(k) {
    const g = this.g; this.k = k; this.active = true; this.film = false; this.clock = 0; this.fade = 1; this.ending = 0; this.locked = !!document.pointerLockElement; this.name.textContent = `${k.ship.name || k.ship.label}, ${(k.ship.tons || 0).toLocaleString('en-US')} tons`;
    this.root.classList.add('sk-replay'); g.audio.setPaused?.(true); g.input.trigger(false); return true;
  }
  skip() { if (!this.active) return; if (!this.film) this.finish(); else if (!this.ending) this.ending = 0.12; }
  /** everything back at once: a new mission, the menu, a test */
  stop() { if (this.active) this.finish(); }
  /** the picture is black: put the film on the stage */
  set() {
    const g = this.g, k = this.k, w = this.log.w, s = k.ship; this.film = true; this.id = k.live?.id ?? s.id;
    this.hidden.length = 0; const hide = (o) => { if (o && o.visible) { o.visible = false; this.hidden.push(o); } };
    for (const o of g.fx.group.children) if (!o.isLight) hide(o); hide(g.airfx.group); hide(g.seaspray?.group); hide(g.life?.group); hide(g.ships.get(this.id)?.group); // the lamps stay: a change of their number would build every shader again
    this.model = createShip(s.type, s.nation, g.ctx, { name: s.name }); g.scene.add(this.model.group); this.model.group.visible = false; this.models.clear(); for (const [id, m] of g.ships) if (id !== this.id) this.models.set(id, m); this.models.set(this.id, this.model); this.fx.setShipModels(this.models); this.fx.group.visible = true; this.fx.reset();
    // the ship as it was, and a small world around it
    this.ship = { ...s, id: this.id, deck: s.deck?.map((c) => ({ ...c, lost: 0, seen: false, at: c.lost })), sink: null, light: null, ai: { list: 0, trim: 0 }, fires: null, damage: [], parts: k.parts, falls: k.falls, state: 'cruise', smoke: Math.max(s.smoke || 0, 0.35) }; this.holes = -1; this.track = this.log.shipOf(this.id);
    this.player = { ...w.player, scope: 0, gun: { ...w.player.gun }, crash: false }; const none = [];
    const others = w.ships.filter((q) => q.id !== this.id && q.state !== 'sunk').map((q) => ({ ...q, fires: q.fires?.map((f) => ({ ...f })) }));
    this.world = { ...w, player: this.player, ships: [this.ship, ...others], torpedoes: [this.fish], depthCharges: none, shells: none, flakShells: none, flares: none, aircraft: none, bombs: none, airTorpedoes: none, survivors: none, slicks: none, decoys: none, contacts: none, pings: none };
    const f = k.fish, q = f.q; Object.assign(this.fish, { kind: f.kind, wake: q?.wake ?? (f.kind === 'electric' ? 0 : 1), name: q?.name });
    this.T0 = (g.waveT || 0) - w.t; this.half = g.sub.layout.length / 2; this.keepSub(); this.swapWakes(); this.landOn = g.land?.group.visible; this.time0 = g.time; this.real = 0; this.pulse = this.shake = 0; this.i = -1; this.wait = 3; this.cut();
  }
  /** back to the player's view, exactly as it was. The next live frame places everything again. */
  finish() {
    const g = this.g; if (this.film) {
      this.fx.reset(); this.fx.group.visible = false; for (const o of this.hidden) o.visible = true; this.hidden.length = 0; this.model.dispose(); this.model = null; this.models.clear(); this.fish.alive = false; g.fish.group.visible = false; this.skin?.color.copy(this.plain); this.skin = null; this.swapWakes(); this.backSub();
      if (g.land) g.land.group.visible = this.landOn; g.waves.update(g.waveT || 0); g.env.uniforms.uTime.value = g.time; g.fade.v = 0; g.fadeIn();
    }
    this.active = this.film = false; this.k = this.world = this.track = this.extra = null; this.root.classList.remove('sk-replay'); this.sound.stop(); g.audio.setPaused?.(g.paused); g.input.take(); g.armT = g.time + 0.35;
  }
  swapWakes() { const w = this.g.ocean.wakes, k = this.wakes; this.wakes = { slots: w.slots, spl: w.spl, next: w.next, frame: w.frame, t: w.time.value }; w.slots = k.slots; w.spl = k.spl; w.next = k.next; w.frame = k.frame; w.time.value = k.t; }
  keepSub() { const o = this.g.sub.group; this.sub = { p: o.position.clone(), r: o.rotation.clone(), v: o.visible }; }
  backSub() { const s = this.sub, m = this.g.sub; m.place(s.p, s.r); m.setView(this.g.view.mode); }

  // ---------------------------------------------------------------- the film
  cut() {
    this.i++; const n = this.shot = ORDER[this.i]; if (!n) return false; this.f = 0; this.fx.reset(); this.fresh = true; const g = this.g, w = g.ocean.wakes; for (const s of w.slots) s.id = null; for (const s of w.spl) s.on = false; w.time.value = 0; w.frame = 0;
    this[n](true, 0); this.wake(); return true;
  }
  /** a whole wake for the first picture of a shot: the ship and the torpedo come from where they were */
  wake() { const w = this.g.ocean.wakes, t1 = this.t, n = 90, d = 0.8; for (let i = n; i > 0; i--) { this.poses(t1 - i * d); w.step(d, this.world); } this.poses(t1); }
  /** the recorded poses at world time t */
  poses(t) {
    const k = this.k, s = this.ship, q = this.fish, r = this.row, before = t < k.t;
    if (this.track?.read(t, r)) { s.x = r[1]; s.z = r[2]; s.heading = r[3]; s.speed = Math.max(0, r[4]); } else { const v = k.ship, d = t - k.t; s.x = v.x + S(v.heading) * v.speed * d; s.z = v.z - C(v.heading) * v.speed * d; s.heading = v.heading; s.speed = v.speed; r.fill(0); r[8] = -1; r[10] = v.fire; r[11] = v.damage.length; }
    const holes = before ? Math.min(r[11] | 0, Math.max(0, k.ship.damage.length - 1)) : Math.max(1, r[11] | 0); if (holes !== this.holes) { this.holes = holes; s.damage = k.ship.damage.slice(0, holes); }
    s.fire = before && holes === 0 ? 0 : r[10]; const F = k.ship.fires; if (F?.length) { let n = 0; for (const f of F) if (f.t0 <= t) n++; if (!s.fires || s.fires.length !== n) s.fires = F.slice(0, n).map((f) => ({ ...f, out: 0 })); }
    if (r[8] >= 0) { const v = s.sink || (s.sink = { ...k.ship.sink }); v.y = r[5]; v.list = r[6]; v.trim = r[7]; v.progress = r[8]; v.broken = r[9] > 0.5; s.state = 'sinking'; } else { s.sink = null; s.state = 'cruise'; s.ai.list = r[6]; s.ai.trim = r[7]; }
    if (!before) { s.parts = k.ship.parts; s.falls = k.ship.falls; } if (s.deck) for (const c of s.deck) c.lost = c.at && c.at <= t ? c.at : 0; // cargo that left the deck
    if (this.shot !== 'tube') { k.fish.read(Math.min(t, k.t), r); q.x = r[1]; q.z = r[2]; q.heading = r[3]; q.speed = r[4]; q.depth = r[5]; q.run = Math.max(0, (t - k.fish.t0) * r[4]); q.alive = before; }
    this.world.t = t;
  }
  frame(dt) {
    const g = this.g; if (g.paused) { this.sound.hold(true); return; } g.audio.setPaused?.(true); this.sound.hold(false); this.clock += dt;
    if (!this.film) { g.fade.v = this.fade = clamp(1 - this.clock / OUT); if (this.fade <= 0) { this.set(); this.sound.start(); } return; }
    if (this.wait) { this.wait--; dt = 0; } // the card loads the new ship behind the black picture
    this.f += dt; this.real += dt; if (this.ending) { this.ending -= dt; if (this.ending <= 0) { this.finish(); return; } } else if (this.f >= DUR[this.shot] && !this.cut()) { this.finish(); return; }
    const last = this.shot === 'blast', left = DUR[this.shot] - this.f; this.fade = this.ending ? this.fade * Math.exp(-dt * 22) : Math.min(this.i === 0 ? clamp(this.f / IN) : 1, last ? clamp(left / END) : 1);
    this[this.shot](false, dt); this.play(dt);
  }
  /** the dark electric type gets a lighter coat at night, or nobody sees it against a dark hull */
  paint() { if (this.skin || !this.fish.alive) return; const m = this.skin = this.g.fish.group.children[0].children[0].material; this.plain = this.plain || new THREE.Color(); this.plain.copy(m.color); m.color.multiplyScalar(1 + (this.fish.kind === 'electric' ? 4 : 0.4) * this.g.env.uniforms.uNight.value); }
  /** one picture: the same order as Game.tick() */
  play(dt) {
    const g = this.g, u = g.env.uniforms, sdt = dt * this.pace, W = this.world, cam = g.camera; this.t += sdt; g.waves.update(this.t + this.T0); u.uTime.value = this.time0 + this.real * 0.6; this.poses(this.t);
    this.camera(dt); const under = this.under; u.uCamUnder.value = under ? 1 : 0; OutsideCamera.fog(g.env, true); if (g.land && g.terrain?.isOpenSea) g.land.group.visible = !under;
    this.model.group.visible = true; this.model.update(this.fresh ? 4 : sdt, this.ship); g.fish.update(sdt, W, true); this.paint(); this.after?.(sdt, dt); this.fx.update(sdt, W); this.shine?.(dt); this.focus = this.focus || new THREE.Vector3(); this.focus.copy(this.shot === 'blast' || this.shot === 'target' ? this.aim : cam.position); g.atmo.update(sdt, W, this.focus); g.ocean.update(sdt, W); this.fresh = false;
    this.pulse *= Math.exp(-dt * 2.2); // the lens stops down for the flash
  }
  camera(dt) {
    const g = this.g, cam = g.camera, c = this.eye, T = g.terrain, sea = g.waves.heightAt(c.x, c.z), ground = T && !T.isOpenSea ? T.heightAt(c.x, c.z) : -1e4; this.under = this.below;
    c.y = Math.max(ground + (this.below ? 0.8 : 3), c.y); if (this.below) c.y = Math.min(c.y, sea - 0.7); else c.y = Math.max(c.y, sea + 1.2); if (this.below && c.y < ground + 0.3) { this.under = false; c.y = sea + 1.2; } // no room between the sea bed and the surface: look from above
    cam.position.copy(c); cam.up.set(0, 1, 0); cam.lookAt(this.aim); const s = this.shake, t = this.real; if (s > 0.002) { cam.rotateX(S(t * 41) * S(t * 17 + 1) * 0.02 * s); cam.rotateY(S(t * 37 + 4) * S(t * 13 + 2) * 0.016 * s); cam.rotateZ(S(t * 29 + 2) * 0.014 * s); } this.shake *= Math.exp(-dt * 1.8);
    cam.rotateZ(this.tilt || 0); cam.fov = this.fov; cam.near = this.below ? 0.08 : 0.5; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
  }
  /** a point fwd / right of (x, z) for the heading h */
  put(out, x, z, h, fwd, right, y) { return out.set(x + S(h) * fwd + C(h) * right, y, z - C(h) * fwd + S(h) * right); }

  // -------- (a) out of the tube, past the camera
  tube(begin) {
    const g = this.g, k = this.k, F = k.fish, b = F.boat, q = this.fish, h = wrap2pi(b.heading + (F.stern ? Math.PI : 0)), f = this.f;
    if (begin) { this.side = this.light(h); this.t = F.t0; this.pace = 0.5; this.below = true; this.fov = 52; this.puffs = 0; g.sub.setView('outside'); Object.assign(this.player, { depth: b.depth, heading: b.heading, speed: b.speed, surfaced: b.depth < 1.2 }); }
    const t = this.t, d = (t - F.t0) * b.speed, x = b.x + S(b.heading) * d, z = b.z - C(b.heading) * d; this.player.x = x; this.player.z = z;
    const m = 1 - smoothstep(0, 12, b.depth), w = g.waves.hullPose(x, z, b.heading, this.half * 2, 6.2); this.a.set(x, -b.depth + w.y * m, z); this.b.set(w.pitch * m + b.pitch, -b.heading, -(w.roll * m + b.roll)); g.sub.place(this.a, this.b);
    const near = this.side, side = F.stern ? 0 : near * 0.45, half = this.half, go = Math.max(0, f - 0.22), s = 1.6 * go + 4.4 * go * go, v = 1.6 + 8.8 * go, y = this.a.y - (F.stern ? 1.9 : 2.35); this.put(this.b, x, z, h, half * 0.76 + s, side, y); q.x = this.b.x; q.z = this.b.z; q.depth = -y; q.heading = h; q.run = s; q.speed = Math.max(6, v); q.alive = f > 0.2;
    this.put(this.eye, x, z, h, half + 5.6 - f * 0.5, near * (4.1 - 0.4 * f), y - 1.0 + 0.2 * f); this.put(this.a, x, z, h, half - 5.5, 0, y + 0.7); this.aim.lerpVectors(this.a, this.b, 0.3 * smoothstep(0.7, 1.9, f)); this.tilt = near * 0.03;
    this.after = () => { if (F.stern) for (const o of g.fish.group.children[0].children) if (o.isPoints) o.visible = false; // the stream would start as a cloud in front of the lens
      if (this.puffs < 3 && f > 0.16 + this.puffs * 0.16) { if (!this.puffs) this.sound.launch(); this.puffs++; this.put(this.a, x, z, h, half * 0.76 + 4.6, side * 1.7, 0); this.player.depth = -y - 2.6; const ps = this.fx._ps, n = ps.n; this.bus.emit('torpedoFired', { torpedo: { x: this.a.x, z: this.a.z, heading: h } }); for (let i = n; i < ps.n; i++) { ps.r[i] *= 0.6; ps.g[i] *= 0.9; } // air as blue as the water around it
        this.player.depth = b.depth; } }; this.shine = null;
    this.sound.run(smoothstep(0.5, 1.8, f), 0.8);
  }
  // -------- (b) with the torpedo, from the screws to the war head
  run(begin) {
    const k = this.k, q = this.fish; if (begin) { this.backSub(); this.g.sub.setView('outside'); Object.assign(this.player, this.log.w.player); this.t = clamp(k.t - 13, k.fish.t0 + 1.5, k.t - 6); this.pace = 0.7; this.below = true; this.fov = 50; this.after = this.shine = null; this.poses(this.t); this.side = this.light(q.heading); }
    const u = clamp(this.f / DUR.run), e = ease(u), n = this.side; this.put(this.eye, q.x, q.z, q.heading, lerp(-6.4, 1.4, e), n * lerp(0.9, 5.0, e), -q.depth + lerp(0.42, -0.95, e)); this.put(this.aim, q.x, q.z, q.heading, lerp(2.5, -0.5, e), n * 0.1, -q.depth + lerp(0.1, 0.12, e)); this.tilt = -n * 0.02; this.sound.run(1, this.pace);
  }
  /** the side of the torpedo that the light falls on */
  light(h) { const l = this.g.env.uniforms.uKeyDir.value; return l.x * C(h) + l.z * S(h) < 0 ? -1 : 1; }
  // -------- (c) she runs in under the hull; the time slows down
  target(begin, dt) {
    const g = this.g, k = this.k, q = this.fish, D = Math.min(58, 2.3 * (q.speed || 20), (k.t - k.fish.t0) * 0.5 * (q.speed || 20)); if (begin) { this.t = k.t - D / (q.speed || 20); this.below = true; this.fov = 56; this.after = null; this.poses(this.t); this.side = this.light(q.heading); }
    const u = clamp(this.f / (DUR.target - 0.12)), v = q.speed || 20, far = (x) => D * (0.1 * (1 - x) + 0.9 * (1 - x) ** 2.3) + 0.35 * (1 - x), want = Math.min(k.t - 0.012, k.t - far(u) / v); this.pace = begin || !dt ? 0.5 : u < 1 ? clamp((want - this.t) / dt, 0, 2.6) : 0.35; const d = Math.max(0, k.t - this.t - this.pace * dt) * v;
    const n = this.side, back = Math.max(6.4, lerp(6.4, (this.fish.kind === 'electric' ? 11.5 : 14.5) - d, smoothstep(30, 4, d))); // the dark electric type without a trail needs a closer look
    this.put(this.eye, k.x, k.z, q.heading, -d - back, n * lerp(1.7, 4.2, smoothstep(26, 5, d)), -q.depth - lerp(0.3, 1.5, smoothstep(34, 5, d))); this.put(this.aim, k.x, k.z, q.heading, -d * 0.55 + 2, 0, -q.depth + lerp(0.15, 0.35, u)); this.tilt = n * 0.025; this.sound.run(1, this.pace);
    this.shine = () => { if (u < 1) return; const e = g.env.uniforms, w = this.f - DUR.target + 0.12; e.uBoomPos.value.set(k.x, k.y, k.z); e.uBoomCol.value.set(1, 0.94, 0.8).multiplyScalar(0.7 + w * 30); this.shake = 0.6; };
  }
  // -------- (d) the hit, from outside
  blast(begin) {
    const g = this.g, k = this.k, s = this.ship;
    if (begin) { this.t = k.t - 0.09; this.below = false; this.fov = 40; this.tilt = 0; this.poses(this.t); this.stand(); this.done = false; this.nextNote = 0; this.after = (sdt) => this.events(sdt); this.shine = null; g.waves.update(this.t + this.T0); this.pace = 0; this.smoke(); }
    const f = this.f, after = Math.max(0, f - 0.3); this.pace = f < 0.3 ? 0.28 : 0.3 + 0.35 * Math.exp(-after * 3.5) + 0.38 * smoothstep(0.9, 2.7, after); const e = this.eye, u = clamp(f / DUR.blast); // quickly through the flash, then the column in slow motion
    e.copy(this.from).lerp(this.a.set(k.x, 0, k.z), 0.05 - 0.17 * ease(u)); e.y = this.from.y + 1.6 * ease(u); this.aim.set(k.x + (s.x - k.x) * 0.3, lerp(8, 20, smoothstep(0.1, 2.2, after)), k.z + (s.z - k.z) * 0.3);
  }
  /** where to stand for the hit: on the side of the hit, off the near end, with a free view of it */
  stand() {
    const g = this.g, k = this.k, s = this.ship, l = worldToLocal(s, k.x, k.z), out = s.heading + (l.right < 0 ? -1 : 1) * Math.PI / 2, turn = (l.right < 0 ? -1 : 1) * (l.fwd >= 0 ? -1 : 1), T = g.terrain && !g.terrain.isOpenSea ? g.terrain : null, hs = g.waves.hs || 0; let best = null, top = -1e9;
    for (const [deg, R] of [[40, 98], [58, 104], [24, 98], [-40, 104], [40, 74], [-20, 90], [70, 90], [-62, 100], [10, 66], [30, 56]]) {
      const a = out + turn * deg * Math.PI / 180, r = R + Math.max(0, s.length - 130) * 0.28, x = k.x + S(a) * r, z = k.z - C(a) * r; let sc = -Math.abs(deg - 42) * 0.02 - Math.abs(R - 98) * 0.02 - (deg < 0 ? 0.8 : 0);
      if (T) for (let i = 1; i <= 10; i++) { const y = T.heightAt(lerp(k.x, x, i / 10), lerp(k.z, z, i / 10)); if (y > 1) sc -= 3; else if (i > 8 && y > -1.5) sc -= 1; }
      for (const q of this.world.ships) if (q !== s) { const c = worldToLocal(q, x, z); if (Math.abs(c.fwd) < q.length * 0.5 + 20 && Math.abs(c.right) < q.beam * 0.5 + 20) sc -= 4; const dx = k.x - x, dz = k.z - z, i = clamp(((q.x - x) * dx + (q.z - z) * dz) / (r * r)); if (Math.hypot(x + dx * i - q.x, z + dz * i - q.z) < q.length * 0.4 && i < 0.9) sc -= 2; }
      if (sc > top) { top = sc; best = [x, z]; }
    }
    this.from = this.from || new THREE.Vector3(); this.from.set(best[0], 2.8 + hs * 0.9, best[1]);
  }
  /** the funnel already smokes when the shot begins */
  smoke() { const n = 60, d = 0.12; this.camera(0); this.g.env.uniforms.uCamUnder.value = 0; this.model.update(4, this.ship); for (let i = n; i > 0; i--) { this.poses(this.t - i * d); this.model.update(d, this.ship); this.fx.update(d, this.world); } this.poses(this.t); }
  /** the same events as in the game, at the same moments */
  events() {
    const g = this.g, k = this.k, s = this.ship; if (this.t < k.t) return;
    if (!this.done) { this.done = true; const pos = { x: k.x, y: k.y, z: k.z }; this.bus.emit('torpedoHit', { pos, ship: s, dud: false, torpedo: this.fish }); g.ocean.wakes.add(k.x, k.z, 20, 1.5, 45, 1); g.atmo.flash?.(0.5); this.sound.hit(); this.pulse = 1; this.shake = 0.9; this.seen = k.t; }
    for (const n of this.log.notes) if (n.e && n.t > this.seen - 1e-6 && n.t <= this.t && n.t >= k.t && n.e.ship === k.ship && n.type !== 'torpedoHit') { this.bus.emit(n.type, { ...n.e, ship: s }); if (n.type === 'shipExplosion') { this.big(n.e); } }
    if (this.extra && this.t > this.extra.t) { this.bus.emit(this.extra.type, { ...this.extra.e, ship: s }); this.big(this.extra.e); this.extra = null; } this.seen = this.t + 1e-6;
  }
  big(e) { this.g.atmo.flash?.(0.8); this.g.ocean.wakes.add(e.pos.x, e.pos.z, 26, 1.3, 45, 1); this.shake = 1.2; this.pulse = 1.3; this.sound.hit(1.2); }

  draw() {
    const g = this.g, P = this.P, e = g.env, night = e.uniforms.uNight.value; g.renderer.info.reset(); P.scope = P.wet = P.damage = 0; P.fade = this.fade; P.under = this.under ? 1 : 0; P.night = night; P.exposure = e.exposure * (1 - (0.3 + 0.25 * night) * this.pulse) * (this.under ? OutsideCamera.exposure(e, -g.camera.position.y) * (1 + 0.22 * night) : 1); P.blur = g.paused ? 0.6 : 0; P.shock = this.fx.deep.shock; P.grain = night > 0.5 ? 0.022 : 0.016;
    g.post.render(g.scene, g.camera, e.uniforms.uTime.value, P);
  }
}
