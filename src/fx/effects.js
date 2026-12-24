// Explosions, water columns, smoke, fire, tracers, searchlights, star shells, sinking. Listens on ctx.bus, reads world.
// Water column staging (spray dome, then plume, then fall-back surge) after Glasstone & Dolan ch. II, https://abomb1.org/nukeffct/enw77b2.html, scaled to 300 kg charges.
import * as THREE from 'three';
import { SHIP_TYPES } from '../core/shipdata.js';
import { SUB } from '../core/constants.js';
import { clamp, headingVec, worldToLocal } from '../core/math.js';
import { bakeFlipbooks } from './bake.js';
import { Particles, K, MAX_FIRES } from './particles.js';
import { Threads } from './threads.js';
import { Decals, Beams, D } from './surface.js';
import { Props } from './props.js';
import { Castaways } from './castaways.js';
import { Undersea } from './undersea.js';
import { Cargo } from './cargo.js';
import { createWreck } from './wreck.js';
import { DecoyFX } from './decoys.js';
import { P } from './presets.js';
const fract = (v) => v - Math.floor(v), R = Math.random, rr = (a, b) => a + (b - a) * R(), TAU = Math.PI * 2, G = 9.81;

export function createEffects(ctx) {
  const { env, waves, bus, scene } = ctx, group = new THREE.Group(); group.name = 'effects'; ctx.fireAt ||= new Map(); // ship id -> place and share (k) of the fire that is still above the water; the sea reads it
  const share = ctx.share, atlas = share?.atlas || bakeFlipbooks(ctx.renderer, ctx.quality), uFireP = { value: Array.from({ length: MAX_FIRES }, () => new THREE.Vector4()) }, uFireC = { value: Array.from({ length: MAX_FIRES }, () => new THREE.Vector3()) };
  const max = share?.max || { high: 6000, medium: 4000, low: 2200 }[ctx.quality] || 6000;
  const ps = new Particles(ctx, atlas, max, { uFireP, uFireC }), dec = new Decals(ctx), beams = new Beams(ctx), props = new Props(ctx), threads = new Threads(ctx, { uFireP, uFireC }), people = new Castaways(ctx), deep = new Undersea(ctx, ps), decoys = new DecoyFX(ps, dec, waves);
  group.add(deep.mesh, dec.mesh, threads.mesh, ps.mesh, beams.mesh, props.group, people.group);
  const lamps = share?.lamps || [0, 1, 2].map(() => { const l = new THREE.PointLight(0xffffff, 0, 900, 2); group.add(l); return l; });
  let models = null, uw = false, time = 0, world = null, windX = 0, windZ = 0, emis = 1, dark = 1; // dark: how much a flame shows on the sea, 0.1 at noon, 1 at night
  const cam = ctx.camera, v = new THREE.Vector3(), v2 = new THREE.Vector3(), camP = new THREE.Vector3();
  const load = () => (ps.n > max * 0.85 ? 0.35 : ps.n > max * 0.65 ? 0.65 : 1) * clamp(6 / (ps.cover + 0.01), 0.45, 1); // pool use and overdraw (in screens)

  // ---------- light sources collected every frame ----------
  const srcs = Array.from({ length: 40 }, () => ({ x: 0, y: 0, z: 0, r: 0, g: 0, b: 0, I: 0, rad: 0, w: 0 })); let nSrc = 0;
  const light = (x, y, z, r, g, b, I, rad) => { if (nSrc >= srcs.length || I <= 0) return; const s = srcs[nSrc++], d = Math.hypot(x - camP.x, y - camP.y, z - camP.z); s.x = x; s.y = y; s.z = z; s.r = r; s.g = g; s.b = b; s.I = I; s.rad = rad; s.w = I * rad * rad / (d * d + rad * rad * 4); };
  const flashes = Array.from({ length: 16 }, () => ({ t: 9, life: 1, x: 0, y: 0, z: 0, I: 0, rad: 0, r: 1, g: 0.6, b: 0.3 })); let fi = 0;
  const flash = (x, y, z, I, rad, life, r = 1, g = 0.62, b = 0.32) => Object.assign(flashes[fi = (fi + 1) % 16], { t: 0, life, x, y, z, I, rad, r, g, b });
  const flick = (s) => 0.9 + 0.07 * Math.sin(time * 2.3 + s) * Math.sin(time * 3.7 + s * 2.1) + 0.05 * Math.sin(time * 1.1 + s * 3);

  // ---------- water ----------
  /** Ballistic column: every jet is a stack of sprites that share a launch ray with speeds f*v, so the stack stretches, tops out and falls by itself. */
  function column(x, z, height, radius, { jets = 24, stack = 6, dirty = 0, lean = 0, nx = 0, nz = 0, mist = 1, delay = 0, y0 = 0 } = {}) {
    const q = load(), v0 = Math.sqrt(2 * G * height) * 1.13; jets = Math.max(5, Math.round(jets * q));
    for (let j = 0; j < jets; j++) {
      const u = (j + 0.5) / jets, an = j * 2.39996 + rr(-0.3, 0.3), rad = Math.sqrt(u), side = Math.pow(1 - rad * 0.86, 0.75) * rr(0.82, 1.06), tilt = 0.03 + rad * rad * 0.30 * rr(0.6, 1.3), v1 = v0 * Math.max(0.24, side);
      const dx = Math.cos(an) * tilt + nx * lean, dz = Math.sin(an) * tilt + nz * lean, px = x + Math.cos(an) * rad * radius * 0.7, pz = z + Math.sin(an) * rad * radius * 0.7, dl = delay + rad * 0.12;
      for (let k = 0; k < stack; k++) {
        const f = 0.10 + 0.90 * (k + rr(0.2, 0.8)) / stack, vy = v1 * f, sc = height / 70 * (1.25 - 0.45 * f), d = dirty > 0 && R() < dirty * (1.2 - f);
        const i = ps.spawn(d ? P.jetDirty : P.jet, px, y0, pz, dx * vy, vy, dz * vy, sc * rr(0.8, 1.25), dl);
        ps.life[i] = 2 * vy / G + 0.6 + height * 0.006; ps.axis(i, dx + rr(-0.05, 0.05), 1, dz + rr(-0.05, 0.05), v1 / stack * 0.85); ps.normal(i, Math.cos(an) * rad, 0.15, Math.sin(an) * rad);
      }
    }
    for (let j = 0; j < jets * 2; j++) { // broken water around the fingers hides their outline
      const an = R() * TAU, rad = Math.sqrt(R()) * 1.05, f = rr(0.1, 1.0), vy = v0 * f * Math.max(0.22, Math.pow(Math.max(0, 1 - rad * 0.8), 0.75)), t = 0.04 + rad * rad * 0.28, dx = Math.cos(an) * t + nx * lean, dz = Math.sin(an) * t + nz * lean;
      const i = ps.spawn(P.veil, x + Math.cos(an) * rad * radius, y0, z + Math.sin(an) * rad * radius, dx * vy, vy * 1.05, dz * vy, height / 70 * rr(0.8, 1.5), delay); ps.life[i] = 2 * vy / G + 1.4; ps.axis(i, dx, 1, dz, vy * 0.16); ps.normal(i, Math.cos(an) * rad, 0.2, Math.sin(an) * rad); }
    const nm = Math.round(height * 0.75 * mist * q), s = height / 70;
    for (let j = 0; j < nm; j++) { // fine spray shed on the way up and left hanging, then drifting down
      const an = R() * TAU, f = rr(0.12, 0.98), h = height * f * rr(0.7, 1), r = radius * rr(0.2, 1.3) * (0.7 + f * 0.7); const i = ps.spawn(P.mist, x + Math.cos(an) * r + nx * lean * h, h, z + Math.sin(an) * r + nz * lean * h, Math.cos(an) * 2, rr(1, 5) * s, Math.sin(an) * 2, (s * 0.8 + 0.12) * rr(0.7, 1.5), delay + Math.sqrt(2 * height / G) * (1 - Math.sqrt(1 - f)) + 0.35 + R());
      ps.life[i] *= 0.45 + 0.55 * Math.min(1, s * 1.6); ps.normal(i, Math.cos(an) * 0.7, 0.2, Math.sin(an) * 0.7);
    }
    const ns = Math.round(height * 0.9 * mist * q); // the collapse throws a low surge outwards
    for (let j = 0; j < ns; j++) { const an = R() * TAU, sp = rr(5, 13) * Math.sqrt(s), late = R() < 0.65 ? rr(0.95, 1.7) * v0 / G : rr(0.05, 0.4); const i = ps.spawn(P.surge, x + Math.cos(an) * radius * 0.9, 1.2 * s, z + Math.sin(an) * radius * 0.9, Math.cos(an) * sp, rr(0.3, 1.6), Math.sin(an) * sp, s * rr(0.6, 1.1), delay + late); ps.life[i] *= 0.4 + 0.6 * Math.min(1, s * 1.5); }
    dec.add(D.FOAM, x, z, radius * 0.8, radius * 2.6 + height * 0.35, 14 + height * 0.5, 0.95, { delay: delay + 0.05, pow: 0.35 });
  }
  function shellSplash(x, z, kind) {
    if (kind === 'mg') { for (let k = 0; k < 3; k++) { const vy = rr(3, 7), i = ps.spawn(P.splashlet, x + rr(-0.2, 0.2), 0, z + rr(-0.2, 0.2), rr(-0.4, 0.4), vy, rr(-0.4, 0.4), rr(0.6, 1)); ps.life[i] = 1.2; ps.axis(i, rr(-0.1, 0.1), 1, rr(-0.1, 0.1), 2); } return; }
    const h = (kind === 'main' ? 26 : 16) * rr(0.85, 1.2); column(x, z, h, h * 0.085, { jets: 9, stack: 5, mist: 0.6 });
    for (let k = 0; k < 8; k++) { const a = R() * TAU, vy = rr(4, 9), i = ps.spawn(P.splashlet, x, 0, z, Math.cos(a) * vy * 0.7, vy, Math.sin(a) * vy * 0.7, rr(1.2, 2.2)); ps.axis(i, Math.cos(a) * 0.7, 1, Math.sin(a) * 0.7, 2.5); }
  }
  function sparks(x, y, z, n, sp, nx = 0, nz = 0, up = 0.5, sc = 1) { n = Math.round(n * load()); for (let k = 0; k < n; k++) { const a = R() * TAU, e = rr(-0.2, 1.2), s = sp * rr(0.3, 1); ps.spawn(P.spark, x, y, z, (Math.cos(a) * Math.cos(e) + nx) * s, (Math.sin(e) + up) * s, (Math.sin(a) * Math.cos(e) + nz) * s, rr(0.7, 1.6) * sc); } }

  // ---------- timed emitters (smoke that keeps rising after a hit) ----------
  const ems = Array.from({ length: 14 }, () => ({ on: false }));
  const emitter = (o) => { const e = ems.find((q) => !q.on) || ems[0]; Object.assign(e, { t: 0, acc: 0, ship: null, right: 0, up: 0, fwd: 0, x: 0, y: 0, z: 0, p: P.black, rate: 5, rateEnd: 1, vy: 6, scale: 1, spread: 3, life: 20, delay: 0, cool: 0.9, heat: 0, ...o, on: true }); return e; };

  // ---------- ship geometry ----------
  const rec = new Map(), dims = (s) => SHIP_TYPES[s.type] || SHIP_TYPES.cargo;
  const recOf = (s) => { let r = rec.get(s.id); if (!r) { r = { fun: 0, bow: 0, foam: 0, steam: 0, bub: 0, vent: 0, flood: 0, blow: 0, seed: (rec.size * 7.31) % 50, pose: { y: 0, pitch: 0, roll: 0 }, m: new THREE.Matrix4() }; rec.set(s.id, r); } return r; };
  const e_ = new THREE.Euler(0, 0, 0, 'YXZ'), q_ = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
  const poseShip = (s, r) => { // waves + sink attitude; the real model matrix wins when it is known
    const g = models?.get?.(s.id)?.group; if (g) { g.updateWorldMatrix(true, false); r.m.copy(g.matrixWorld); return; }
    const p = waves.hullPose(s.x, s.z, s.heading, s.length || dims(s).length, s.beam || dims(s).beam), k = s.sink; e_.set(p.pitch + (k?.trim || 0), -s.heading, -(p.roll + (k?.list || 0))); r.m.compose(v.set(s.x, p.y + (k?.y || 0), s.z), q_.setFromEuler(e_), one); };
  const at = (r, right, up, fwd, out) => out.set(right, up, -fwd).applyMatrix4(r.m), hm = new THREE.Matrix4();
  const onHull = (s, r, right, up, fwd, out) => { const f = models?.get?.(s.id)?.group?.userData?.frame; return out.set(right, up, -fwd).applyMatrix4(f ? f(fwd, hm) : r.m); }; // also right when she has broken in two
  const nearShip = (x, z, reach = 40) => { let b = null, bd = 1e9; for (const s of world?.ships || []) { const d = Math.hypot(s.x - x, s.z - z) - (s.length || 100) * 0.5; if (d < reach && d < bd) { bd = d; b = s; } } return b; };

  // ---------- events ----------
  /** the pistol fired in open water: no ship, no fire, only a tall white tower of water */
  function earlyBlast({ x, z }) {
    flash(x, 5, z, 34, 34, 0.45); column(x, z, rr(74, 88), 13, { jets: 50, stack: 8, dirty: 0.05 }); column(x, z, rr(24, 30), 21, { jets: 20, stack: 4, dirty: 0.12, delay: 0.06, mist: 1.1 });
    dec.add(D.RING, x, z, 6, 190, 1.7, 0.45, { pow: 0.7, width: 0.18 }); dec.add(D.FOAM, x, z, 8, 34, 26, 0.8, { delay: 0.3 });
  }
  /** a dud strikes the plates: a burst of spray at the side of the ship */
  function dudStrike({ pos, ship }) {
    let x = pos.x, z = pos.z; if (ship) { const l = worldToLocal(ship, x, z), s = l.right >= 0 ? 1 : -1, k = Math.max(0, (ship.beam || dims(ship).beam) * 0.5 + 1.2 - Math.abs(l.right)) * s; x += Math.cos(ship.heading) * k; z += Math.sin(ship.heading) * k; }
    column(x, z, rr(19, 23), 2.6, { jets: 18, stack: 5, mist: 1.1 }); dec.add(D.FOAM, x, z, 2, 9, 14, 0.9, { delay: 0.1 });
  }
  function torpedoHit({ pos, ship, early }) {
    if (early) return earlyBlast(pos); let nx = 0, nz = 0, x = pos.x, z = pos.z; ship = ship || nearShip(x, z);
    if (ship) { const l = worldToLocal(ship, x, z), s = l.right >= 0 ? 1 : -1, c = Math.cos(ship.heading), sn = Math.sin(ship.heading); nx = c * s; nz = sn * s; const push = Math.max(0, (ship.beam || dims(ship).beam) * 0.5 + 3.5 - Math.abs(l.right)); x += nx * push; z += nz * push;
      emitter({ ship, right: l.right * 0.7, up: dims(ship).freeboard, fwd: l.fwd, rate: 9, rateEnd: 1.4, life: 36, delay: 0.7, vy: 14, scale: 1.25, spread: 6, heat: 1.1, cool: 1.4 }); }
    const y = 0; { const i = ps.spawn(P.flash, x, y + 8, z, 0, 0, 0, 58); ps.life[i] = 0.26; } { const i = ps.spawn(P.flash, x + nx * 2, y + 3, z + nz * 2, 0, 14, 0, 22); ps.heat[i] = 20; ps.life[i] = 0.24; }
    for (let k = 0; k < 18; k++) { const a = R() * TAU, i = ps.spawn(P.ball, x, 2, z, Math.cos(a) * 12 + nx * 8, rr(10, 40), Math.sin(a) * 12 + nz * 8, rr(0.5, 0.85)); ps.life[i] = rr(1.2, 2.4); ps.cool[i] = 1.9; }
    for (let k = 0; k < 16 * load(); k++) { const a = R() * TAU, i = ps.spawn(P.black, x + nx * 2, 4, z + nz * 2, Math.cos(a) * 7 + nx * 7, rr(14, 34), Math.sin(a) * 7 + nz * 7, rr(0.55, 0.95), 0.1 + R() * 0.5); ps.life[i] = rr(9, 16); ps.a[i] = 0.62; ps.heat[i] = 0.9; ps.cool[i] = 1.6; ps.drag[i] = 0.6; }
    flash(x + nx * 6, 9, z + nz * 6, 60, 60, 0.7); column(x, z, rr(92, 112), 18, { jets: 52, stack: 7, dirty: 0.3, lean: 0.12, nx, nz }); column(x, z, rr(34, 44), 26, { jets: 20, stack: 4, dirty: 0.45, delay: 0.05, mist: 0.5 });
    dec.add(D.RING, x, z, 6, 220, 1.7, 0.45, { pow: 0.7, width: 0.18 });
    for (let k = 0; k < 26; k++) { const a = R() * TAU, vy = rr(14, 40); props.fling(x, 3, z, Math.cos(a) * rr(2, 12) + nx * 5, vy, Math.sin(a) * rr(2, 12) + nz * 5, rr(0.5, 2.2), k % 3 ? 14 : 200, { float: k % 3 === 0 }); }
    sparks(x, 5, z, 44, 42, nx * 0.4, nz * 0.4, 0.7);
  }
  function shipExplosion({ ship, pos, size = 1 }) {
    const S = clamp(size > 6 ? size / 40 : size, 0.5, 2), x = pos.x, y = Math.max(4, pos.y || 0), z = pos.z, q = load();
    { let i = ps.spawn(P.flash, x, y + 12 * S, z, 0, 0, 0, 105 * S); ps.life[i] = 0.4; ps.cool[i] = 5; i = ps.spawn(P.flash, x, y + 8 * S, z, 0, 0, 0, 46 * S); ps.life[i] = 0.5; ps.heat[i] = 22; ps.cool[i] = 5; }
    flash(x, y + 26 * S, z, 42 * S, 130 * S, 3.6, 1, 0.5, 0.2);
    for (let k = 0; k < 46 * q; k++) { const a = R() * TAU, e = Math.asin(R()), sp = rr(12, 44) * S, i = ps.spawn(P.ball, x + rr(-6, 6), y, z + rr(-6, 6), Math.cos(a) * Math.cos(e) * sp, Math.sin(e) * sp * 1.35 + 6, Math.sin(a) * Math.cos(e) * sp, S * rr(0.7, 1.15)); ps.heat[i] *= rr(0.8, 1.15); ps.normal(i, Math.cos(a) * Math.cos(e) * 0.8, Math.sin(e) * 0.8, Math.sin(a) * Math.cos(e) * 0.8); }
    for (let k = 0; k < 44 * q; k++) { // rising cap: a vortex ring reads as a rolling mushroom
      const a = k * 2.4, ring = 0.35 + 0.65 * R(), i = ps.spawn(P.black, x, y + 6, z, Math.cos(a) * 15 * ring * S, rr(24, 34) * S * (1.15 - ring * 0.35), Math.sin(a) * 15 * ring * S, S * rr(0.85, 1.2), 0.15 + R() * 0.7); ps.drag[i] = 0.42; ps.buoy[i] = 5; ps.heat[i] = 1.35; ps.cool[i] = 0.55; ps.life[i] = rr(26, 40); ps.normal(i, Math.cos(a) * ring, 0.35, Math.sin(a) * ring); }
    emitter({ ship: ship || null, x, y, z, right: 0, up: y, fwd: ship ? worldToLocal(ship, x, z).fwd : 0, rate: 12, rateEnd: 2, life: 45, delay: 0.5, vy: 20 * S, scale: 1.25 * S, spread: 7, heat: 1.5, cool: 0.8 });
    const nT = 6 + Math.floor(R() * 4); for (let k = 0; k < 40; k++) { const far = k < nT, a = far ? (k + R()) * TAU / nT : R() * TAU, vy = rr(far ? 27 : 18, 58) * S, h = rr(far ? 17 : 6, 36) * S, b = props.fling(x, y + 4, z, Math.cos(a) * h, vy, Math.sin(a) * h, rr(0.6, 3), k % 4 ? 16 : 240, { float: k % 4 === 0, burn: far || k % 5 < 2 ? 1 : 0 }); if (far) threads.follow(b); } // 6 to 9 fly out in high arcs and leave a thread of smoke
    sparks(x, y + 6, z, 130, 62 * S, 0, 0, 0.6);
    dec.add(D.RING, x, z, 14, 360 * S, 1.9, 0.5, { pow: 0.8, width: 0.16 }); dec.add(D.FOAM, x, z, 20, 95 * S, 40, 0.7, { delay: 0.2 });
    for (let k = 0; k < 90 * q; k++) { const a = R() * TAU, i = ps.spawn(P.surge, x + Math.cos(a) * 14, 1.5, z + Math.sin(a) * 14, Math.cos(a) * rr(30, 50) * S, 0.3, Math.sin(a) * rr(30, 50) * S, S * rr(0.3, 0.8), 0.1); ps.a[i] = 0.16; ps.axis(i, -Math.sin(a), 0, Math.cos(a), 9); }
  }
  function depthBlast({ pos }) {
    const depth = Math.max(0, -pos.y), x = pos.x, z = pos.z, k = clamp(1.25 - depth / 130, 0.12, 1.05), hY = waves.heightAt(x, z);
    deep.blast(pos, world?.player);
    dec.add(D.RING, x, z, 4, 55 * k + 20, 0.8, 0.6 * k, { pow: 0.8, width: 0.35 }); dec.add(D.FOAM, x, z, 10 * k + 4, 34 * k + 12, 32, 0.95, { delay: 0.08, pow: 0.3 });
    if (k > 0.2) for (let j = 0; j < 46 * load(); j++) { // spray dome: the whole surface jumps, fastest in the middle
      const u = Math.sqrt((j + 0.5) / 46), a = j * 2.4, r = u * 17 * k, vy = (1 - u * u) * 15 * k + 2.5, i = ps.spawn(P.jet, x + Math.cos(a) * r, hY - 0.4, z + Math.sin(a) * r, Math.cos(a) * u * 3.5, vy, Math.sin(a) * u * 3.5, (0.75 + 0.5 * (1 - u)) * k); ps.life[i] = 2 * vy / G + 1; ps.axis(i, Math.cos(a) * u * 0.6, 1, Math.sin(a) * u * 0.6, vy * 0.35); ps.normal(i, Math.cos(a) * u, 0.5, Math.sin(a) * u); const m = ps.spawn(P.veil, x + Math.cos(a) * r * 1.05, hY, z + Math.sin(a) * r * 1.05, Math.cos(a) * u * 4, vy * rr(0.7, 1.1), Math.sin(a) * u * 4, k * rr(0.8, 1.4)); ps.life[m] = 2 * vy / G + 1.2; ps.normal(m, Math.cos(a) * u, 0.4, Math.sin(a) * u); }
    if (k > 0.35) { const h = 34 * k * rr(0.85, 1.15), dl = 0.45 + depth * 0.012; column(x, z, h, 5.5 * k, { jets: 20, stack: 6, dirty: 0.22, delay: dl, mist: 1.1 });
      for (let j = 0; j < 9; j++) { const a = j / 9 * TAU + R(), vy = h * rr(0.35, 0.6), i = ps.spawn(P.jet, x, 0, z, Math.cos(a) * vy * 0.6, vy, Math.sin(a) * vy * 0.6, k * 0.5, dl); ps.life[i] = 2 * vy / G + 0.8; ps.axis(i, Math.cos(a) * 0.6, 1, Math.sin(a) * 0.6, vy * 0.2); ps.a[i] = 0.6; ps.fo[i] = 0.1; } }
    flash(x, 2, z, 1.5 * k, 16, 0.12, 0.6, 0.85, 1);
  }
  function gunFired({ pos, dir, owner, kind }) {
    const dd = Math.hypot(pos.x - camP.x, pos.y - camP.y, pos.z - camP.z), near = dd < 25, dx = dir.x, dy = dir.y, dz = dir.z;
    if (kind === 'mg') { const i = ps.spawn(P.flash, pos.x, pos.y, pos.z, 0, 0, 0, 0.8); ps.life[i] = 0.05; ps.heat[i] = 3; return; }
    const S = kind === 'main' ? 1.5 : 1;
    if (near) { // first person: short bright tongue well ahead of the eye, thin smoke that blows clear
      for (let k = 0; k < 4; k++) { const d = 0.4 + k * 0.75, i = ps.spawn(P.flash, pos.x + dx * d, pos.y + dy * d, pos.z + dz * d, dx * 14, dy * 14, dz * 14, 1.25 - k * 0.15); ps.life[i] = 0.085; ps.heat[i] = 3.2 - k * 0.5; ps.cool[i] = 14; }
      for (let k = 0; k < 6; k++) { const i = ps.spawn(P.flame, pos.x + dx * (0.8 + k * 0.35), pos.y + dy * 0.8, pos.z + dz * (0.8 + k * 0.35), dx * 20, dy * 20, dz * 20, 0.36); ps.life[i] = 0.1; ps.fi[i] = 0; ps.heat[i] = 1.1; ps.axis(i, dx + rr(-0.13, 0.13), dy + rr(-0.1, 0.16), dz + rr(-0.13, 0.13), 9); ps.soft[i] = 0.01; }
      for (let k = 0; k < 15; k++) { const s = rr(10, 48), i = ps.spawn(P.cordite, pos.x + dx * 0.8, pos.y + dy * 0.8, pos.z + dz * 0.8, dx * s + rr(-2, 2), dy * s + rr(-1.4, 2), dz * s + rr(-2, 2), rr(0.6, 1.1)); }
      ringPuff(P.cordite, pos, dir, 14, 7, 11, 0.55); sparks(pos.x + dx, pos.y, pos.z + dz, 14, 20, dx * 2.2, dz * 2.2, 0.05, 0.22); flash(pos.x + dx * 3, pos.y + 1.2, pos.z + dz * 3, 5, 8, 0.12);
      for (let k = 0; k < 8; k++) { const d = rr(3, 9), i = ps.spawn(P.spray, pos.x + dx * d + rr(-2, 2), 0.4, pos.z + dz * d + rr(-2, 2), dx * 3, 1, dz * 3, 0.8, 0.05); ps.a[i] = 0.18; }
      return;
    }
    let i = ps.spawn(P.flash, pos.x + dx * 2, pos.y, pos.z + dz * 2, 0, 0, 0, 9 * S); ps.heat[i] = 8; i = ps.spawn(P.flash, pos.x + dx * 3, pos.y, pos.z + dz * 3, dx * 20, 0, dz * 20, 3 * S); ps.heat[i] = 22;
    for (let k = 0; k < 12; k++) { const s = rr(6, 38) * S; ps.spawn(P.corditeFar, pos.x + dx * 2, pos.y + dy * 2, pos.z + dz * 2, dx * s + rr(-2, 2), dy * s + rr(-1, 2), dz * s + rr(-2, 2), S * rr(0.6, 1.1)); }
    ringPuff(P.corditeFar, pos, dir, 8, 6, 12, 0.5 * S); flash(pos.x + dx * 4, pos.y + 1, pos.z + dz * 4, 14 * S, 20, 0.14);
  }
  function ringPuff(p, pos, dir, n, out, fwd, sc) { v.set(dir.x, dir.y, dir.z).normalize(); v2.set(-v.z, 0, v.x).normalize(); const ux = v.y * v2.z, uy = v.z * v2.x - v.x * v2.z, uz = -v.y * v2.x; for (let k = 0; k < n; k++) { const a = k / n * TAU, c = Math.cos(a) * out, s = Math.sin(a) * out; const i = ps.spawn(p, pos.x + v.x, pos.y + v.y, pos.z + v.z, v2.x * c + ux * s + v.x * fwd, Math.abs(uy) * s + v.y * fwd, v2.z * c + uz * s + v.z * fwd, sc); ps.a[i] *= 0.7; } }
  function shellHit({ pos, ship, kind }) {
    const S = kind === 'mg' ? 0.15 : kind === 'main' ? 1.25 : 1, { x, y, z } = pos; let i = ps.spawn(P.flash, x, y, z, 0, 0, 0, 9 * S); ps.heat[i] = 9; sparks(x, y, z, kind === 'mg' ? 5 : 42, kind === 'mg' ? 9 : 24); if (kind === 'mg') return;
    const n = ship || nearShip(x, z); let nx = 0, nz = 0; if (n) { const l = worldToLocal(n, x, z), s = l.right >= 0 ? 1 : -1; nx = Math.cos(n.heading) * s; nz = Math.sin(n.heading) * s; }
    for (let k = 0; k < 9; k++) { const a = R() * TAU; i = ps.spawn(P.ball, x, y, z, Math.cos(a) * 5 + nx * 7, rr(1, 10), Math.sin(a) * 5 + nz * 7, S * rr(0.13, 0.26)); ps.life[i] = rr(0.7, 1.5); ps.cool[i] = 2.2; }
    for (let k = 0; k < 12; k++) { const a = R() * TAU; ps.spawn(P.shellSmoke, x, y, z, Math.cos(a) * 4 + nx * 4, rr(1, 6), Math.sin(a) * 4 + nz * 4, S * rr(0.8, 1.3), R() * 0.25); }
    for (let k = 0; k < 8; k++) { const a = R() * TAU; props.fling(x, y, z, Math.cos(a) * 8 + nx * 9, rr(5, 17), Math.sin(a) * 8 + nz * 9, rr(0.3, 1), 9); }
    flash(x + nx * 4, y + 2, z + nz * 4, 16 * S, 22, 0.35);
  }
  const MIX = { war: [0.42, 0.1, 0.1, 0.26, 0.04, 0.08], cargo: [0.36, 0.17, 0.14, 0.1, 0.17, 0.06], tanker: [0.34, 0.08, 0.36, 0.14, 0.04, 0.04], liner: [0.34, 0.1, 0.06, 0.36, 0.08, 0.06] }; // plank, crate, barrel, lifebelt, hatch board, net
  /** what floats free: planks, crates and barrels. up = they come up one by one after she has gone */
  function wreckage(ship, n, up) { const d = dims(ship), L = ship.length || d.length, war = ship.type === 'battleship' || ship.type === 'destroyer' || ship.type === 'corvette' || ship.type === 'patrol', c = Math.cos(ship.heading), sn = Math.sin(ship.heading);
    const mix = war ? MIX.war : ship.type === 'tanker' ? MIX.tanker : ship.type === 'liner' ? MIX.liner : MIX.cargo;
    for (let k = 0; k < n; k++) { const f = rr(-0.45, 0.45) * L, o = rr(-1, 1) * (d.beam * 0.5 + 10); let u = R(), kind = 0; while (kind < 5 && (u -= mix[kind]) > 0) kind++; props.float(kind, ship.x + c * o + sn * f, ship.z + sn * o - c * f, kind === 0 ? rr(0.8, 2) : kind === 1 ? rr(0.7, 1.4) : kind === 2 ? rr(0.9, 1.25) : rr(0.9, 1.1), rr(240, 520), up ? 1 + R() * R() * up : R() * 12); }
    if (up && L > 60 && R() < 0.7) { const o = (R() < 0.5 ? -1 : 1) * rr(16, 34), f = rr(-0.3, 0.3) * L; props.float(6, ship.x + c * o + sn * f, ship.z + sn * o - c * f, 1, rr(380, 620), rr(2, 14)); } } // a boat that nobody could use
  function shipCollapse({ ship, pos, part }) { // sparks and soot from the break, then the splash of what goes over the side
    const mast = part.startsWith('mast'), n = mast ? 5 : 16, d = dims(ship), side = ship.falls?.[part]?.side || 1, c = Math.cos(ship.heading) * side, sn = Math.sin(ship.heading) * side; if (pos.y < 1) return; sparks(pos.x, pos.y + 1, pos.z, mast ? 14 : 34, 12, 0, 0, 0.6, 0.8);
    for (let k = 0; k < n; k++) { const i = ps.spawn(P.shellSmoke, pos.x + rr(-2, 2), pos.y + rr(0, 4), pos.z + rr(-2, 2), c * rr(0, 5) + rr(-1, 1), rr(0.5, 4), sn * rr(0, 5) + rr(-1, 1), mast ? 0.7 : 1.4, k * 0.09); ps.life[i] *= 1.4; }
    if (part.startsWith('funnel')) for (let k = 0; k < 18; k++) ps.spawn(P.steam, pos.x + rr(-1.5, 1.5), pos.y + 1, pos.z + rr(-1.5, 1.5), rr(-1, 1), rr(5, 12), rr(-1, 1), rr(0.4, 0.8), k * 0.16);
    if (part.startsWith('bridge')) for (let k = 0; k < 10; k++) props.fling(pos.x + rr(-4, 4), pos.y + 3, pos.z + rr(-4, 4), c * rr(1, 6), rr(1, 6), sn * rr(1, 6), rr(0.4, 1.2), 9);
    else if (mast) { const o = d.beam * 0.5 + 3; for (let k = 0; k < 10; k++) { const e = rr(0, 6), i = ps.spawn(P.spray, pos.x + c * (o + e), 0.4, pos.z + sn * (o + e), rr(-1, 1), rr(3, 7), rr(-1, 1), 1.1, 2 + e * 0.03); ps.a[i] = 0.4; } }
  }
  function boil(s, L, B) { const g = graves[gi = (gi + 1) % graves.length], h = headingVec(s.heading); g.on = true; g.t = 0; g.x = s.x; g.z = s.z; g.hx = h.x; g.hz = h.z; g.L = L; g.B = B; g.seed = R() * 40; g.a1 = 0; }
  const graves = Array.from({ length: 6 }, () => ({ on: false })); let gi = 0;
  /** air that is still in the wreck comes up for minutes: a boil on the surface that fades (below it: leaks() in wreck.js) */
  function overWrecks(dt) {
    for (const g of graves) { if (!g.on) continue; g.t += dt; const u = g.t / 95; if (u >= 1) { g.on = false; continue; } const e = Math.pow(1 - u, 1.6) * (0.75 + 0.25 * Math.sin(g.t * 0.6 + g.seed)), d = Math.hypot(g.x - camP.x, g.z - camP.z), near = clamp(1.4 - d / 3000, 0.25, 1) * load();
      const nn = g.t < 40 ? 3 : 2; for (let k = 0; k < nn; k++) { const f = (k - (nn - 1) / 2) * g.L * 0.24, q = g.B * (0.6 + 0.5 * e) + g.L * 0.05; dec.put(D.FOAM, g.x + g.hx * f, g.z + g.hz * f, q, q, 0, 1, 1, 1, 0.8 * e, 1 + g.t * 0.1, g.seed + k * 3 + g.t * 0.03); }
      g.a1 += dt * 13 * e * near; while (g.a1 > 1) { g.a1 -= 1; const f = rr(-0.32, 0.32) * g.L, o = rr(-0.5, 0.5) * g.B, x = g.x + g.hx * f - g.hz * o, z = g.z + g.hz * f + g.hx * o, i = ps.spawn(P.spray, x, waves.heightAt(x, z) + 0.15, z, rr(-0.6, 0.6), rr(1.2, 3.6) * (0.5 + e), rr(-0.6, 0.6), rr(0.7, 1.5)); ps.a[i] = 0.45; }
    }
  }
  /** what cargo and wrecks need from here */
  const splashOf = (x, z, m, v0) => { const h = Math.min(16, m * (1.2 + v0 * 0.35)); if (m >= 1.4) { column(x, z, h, 0.9 + m * 0.55, { jets: 8, stack: 3, mist: 0.6 }); return; } for (let k = 0; k < 3; k++) { const a = R() * TAU, i = ps.spawn(P.splashlet, x, waves.heightAt(x, z), z, Math.cos(a) * h * 0.4, rr(0.6, 1) * Math.sqrt(2 * G * h), Math.sin(a) * h * 0.4, 1 + m); ps.axis(i, Math.cos(a) * 0.3, 1, Math.sin(a) * 0.3, 2); } const i = ps.spawn(P.spray, x, 0.3, z, 0, 2.5, 0, 0.8 + m); ps.a[i] = 0.4; if (R() < 0.4) dec.add(D.FOAM, x, z, 1, 3 + m * 2, 9, 0.6, { pow: 0.4 }); };
  const cargo = new Cargo(ctx, { splash: splashOf, bubble: (x, y, z, m) => { if (uw || y > -4) { const i = ps.spawn(uw ? P.bubs : P.spray, x + rr(-0.4, 0.4), uw ? y : 0.2, z + rr(-0.4, 0.4), 0, uw ? 1.5 : 1, 0, 0.5 + 0.3 * m); ps.a[i] *= 0.7; } },
    breaks: (x, y, z, nx, nz) => { sparks(x, y, z, 10, 9, nx * 0.5, nz * 0.5, 0.3, 0.7); for (let k = 0; k < 7; k++) props.fling(x + rr(-2, 2), y + 0.4, z + rr(-2, 2), nx * rr(2, 6) + rr(-1, 1), rr(1, 5), nz * rr(2, 6) + rr(-1, 1), rr(0.3, 0.9), 12); } });
  const wreck = createWreck(ctx, { ps, dec, props, threads, cargo, dims, onHull, poseShip, recOf, load, camP, v, sparks, flash, under: () => uw }); group.add(cargo.group);
  const offs = Object.entries({
    shipSecondary: (e) => wreck.secondary(e), wreckGroan: (e) => wreck.groan(e), cargoLost: ({ ship }) => { const m = models?.get?.(ship.id); for (const c of ship.deck) if (c.lost && !c.seen) { c.seen = true; cargo.lost(ship, c, m); } },
    torpedoFired: (e) => torpedoFired(e), dive: () => { Object.assign(dv, { on: true, t: 0, acc: 0, foam: 0, tower: false }); },
    torpedoHit, shipExplosion, shipCollapse, depthChargeExplode: depthBlast, gunFired, shellHit,
    torpedoDud: dudStrike, torpedoExpired: ({ pos }) => { dec.add(D.FOAM, pos.x, pos.z, 1, 5, 8, 0.5); },
    shellSplash: ({ pos, kind }) => shellSplash(pos.x, pos.z, kind),
    depthChargeSplash: ({ pos }) => { column(pos.x, pos.z, rr(5, 8), 0.8, { jets: 7, stack: 3, mist: 0.8 }); },
    depthChargeThrown: ({ pos }) => { const i = ps.spawn(P.flash, pos.x, pos.y, pos.z, 0, 0, 0, 3); ps.heat[i] = 3; for (let k = 0; k < 7; k++) ps.spawn(P.shellSmoke, pos.x, pos.y, pos.z, rr(-3, 3), rr(2, 9), rr(-3, 3), 0.55); },
    shipBreakup: ({ ship, pos }) => { column(pos.x, pos.z, 28, 9, { jets: 16, stack: 5, dirty: 0.4 }); for (let k = 0; k < 26; k++) ps.spawn(P.steam, pos.x + rr(-9, 9), 3, pos.z + rr(-9, 9), rr(-5, 5), rr(4, 16), rr(-5, 5), rr(0.8, 1.5), R() * 2); emitter({ ship, up: 3, fwd: ship ? worldToLocal(ship, pos.x, pos.z).fwd : 0, x: pos.x, z: pos.z, rate: 7, life: 25, vy: 9, scale: 1, heat: 1.1 }); },
    shipSinking: ({ ship }) => wreckage(ship, ship.type === 'patrol' ? 5 : 16, 0),
    slickLit: ({ pos }) => { flash(pos.x, 6, pos.z, 10, 50, 1.6); for (let k = 0; k < 12; k++) { const a = R() * TAU, i = ps.spawn(P.ball, pos.x, 2, pos.z, Math.cos(a) * 7, rr(3, 9), Math.sin(a) * 7, 0.4, R() * 0.5); ps.life[i] = rr(1, 2); ps.cool[i] = 1.8; } },
    shipSunk: ({ ship }) => { const L = ship.length || 100; for (let k = 0; k < 4; k++) { const f = rr(-0.3, 0.3) * L, h = headingVec(ship.heading); column(ship.x + h.x * f, ship.z + h.z * f, rr(7, 14), 6, { jets: 10, stack: 3, dirty: 0.4, delay: k * 1.3 }); } dec.add(D.FOAM, ship.x, ship.z, L * 0.16, L * 0.36, 60, 0.6, { fadeIn: 0.02 }); if (!world?.slicks) dec.add(D.OIL, ship.x, ship.z, L * 0.15, L * 0.6, 420, 0.8, { fadeIn: 0.05 }); boil(ship, L, dims(ship).beam); wreck.gone(ship); wreckage(ship, ship.type === 'patrol' ? 6 : 30, 45); },
    playerDestroyed: () => { const p = world?.player; if (p) { column(p.x, p.z, 45, 9, { jets: 24, dirty: 0.3 }); for (let k = 0; k < 30; k++) ps.spawn(P.bubbles, p.x + rr(-15, 15), -p.depth, p.z + rr(-15, 15), rr(-3, 3), rr(1, 5), rr(-3, 3), 1.5, R() * 4); } },
    blowBallast: () => { const p = world?.player; if (!p || p.depth > 9) return; const h = headingVec(p.heading); for (let k = 0; k < 26; k++) { const f = rr(-26, 26), s = k % 2 ? 1 : -1; ps.spawn(P.spray, p.x + h.x * f - h.z * 3.4 * s, 0.3, p.z + h.z * f + h.x * 3.4 * s, -h.z * s * 3, rr(1, 4), h.x * s * 3, 1.2, R() * 3); } },
  }).map(([k, f]) => bus.on(k, f));

  // ---------- continuous ----------
  const count = (r, k, rate, dt) => { r[k] += rate * dt; const n = Math.floor(r[k]); r[k] -= n; return Math.min(n, 12); };
  function ships(dt, w) {
    const q = load(), h0 = Math.tan(cam.fov * Math.PI / 360) / 0.466;
    for (const s of w.ships || []) {
      const r = recOf(s), d = dims(s), L = s.length || d.length, B = s.beam || d.beam; if (s.state === 'sunk') continue; poseShip(s, r);
      const hv = headingVec(s.heading), sx = hv.x * s.speed, sz = hv.z * s.speed, dist = Math.hypot(s.x - camP.x, s.z - camP.z) * h0, far = clamp(1.15 - dist / 5000, 0.35, 1) * q, sinking = s.state === 'sinking', prog = s.sink?.progress || 0, hurt = 1 - s.hp / (s.maxHp || 1);
      // funnel smoke
      const an = models?.get?.(s.id)?.group?.userData?.anchors, fun = an?.funnels, nf = fun?.length || 1, sp = Math.abs(s.speed) / (d.maxSpeed * 0.5144), power = s.anchored ? 0.12 : 0.3 + 0.7 * sp + (s.state === 'attack' || s.state === 'evade' ? 0.35 : 0);
      const keys = models?.get?.(s.id)?.group?.userData?.funnelKeys, feet = models?.get?.(s.id)?.group?.userData?.funnelFoot;
      if (sinking && !r.flood) { let y = 1; if (feet?.length) { y = 99; for (const f of feet) { onHull(s, r, 0, 0, -f.z, v); y = Math.min(y, v.y); } y += d.freeboard * 0.5; } if (y < 0 || prog > 0.45) { r.flood = 1; r.blow = 9; } } // the sea is in the boiler rooms: one long breath of steam, then no more smoke
      if (r.blow > 0) { r.blow -= dt; for (let k = count(r, 'vent', 11 * Math.max(0.5, far) * Math.min(1, r.blow / 4), dt); k > 0; k--) { const j = Math.floor(R() * nf), f = fun?.[j]; if (f) onHull(s, r, f.x, f.y, -f.z, v); else at(r, 0, d.height * 0.6, 0, v); if (v.y < 1) continue; ps.spawn(P.steam, v.x, v.y, v.z, rr(-0.6, 0.6), rr(7, 13), rr(-0.6, 0.6), rr(0.7, 1.2)); } }
      if (!r.flood) { const small = s.type === 'patrol' ? 0.4 : 1, n = count(r, 'fun', (s.anchored ? 1.3 : 2.8) * Math.max(0.6, far) * small, dt), dirty = clamp(hurt * 1.3 + (s.smoke || 0));
        for (let k = 0; k < n; k++) { const j = Math.floor(R() * nf), dn = s.parts && keys && s.parts[keys[j]] === 0, f = dn ? feet[j] : fun?.[j]; if (f) onHull(s, r, f.x, f.y, -f.z, v); else at(r, 0, d.height * 0.72, s.type === 'tanker' ? -L * 0.36 : 0, v); if (v.y < 2) break;
          const i = ps.spawn(P.funnel, v.x, v.y + 0.5, v.z, sx, rr(4, 6.5), sz, (0.55 + 0.45 * (L / 130)) * rr(0.85, 1.25) / Math.sqrt(Math.max(0.6, far))); ps.a[i] *= clamp(power + dirty * 0.7) * (0.9 + 0.35 * Math.sin(time * 0.35 + r.seed)); const c = 1 - 0.75 * dirty; ps.r[i] *= c; ps.g[i] *= c; ps.b[i] *= c; if (far < 0.6) ps.a[i] *= 1.25; } }
      // seats of fire that belong to the ship; the sea puts them out one by one
      const fire = clamp(s.fire || 0), F = s.fires; if (fire > 0.02) {
        const own = F?.length, dm = s.damage || [], ns = own || clamp(Math.ceil(fire * 3), 1, Math.max(1, Math.min(4, dm.length || 2))), size = Math.sqrt(L / 120), share = ns > 3 ? 3 / ns : 1; let gx = 0, gy = 0, gz = 0, gI = 0, gA = 0;
        for (let k = 0; k < ns; k++) { const m = own ? F[k] : dm[dm.length - 1 - k], fwd = m ? m.fwd : (k ? -0.22 : 0.06) * L, rt = m ? clamp(m.right, -B * 0.3, B * 0.3) : 0, grow = own ? clamp((w.t - m.t0) / 14 + 0.25) : 1, I = fire * grow * (0.8 + 0.2 * Math.sin(k * 2.1 + r.seed)), area = (1.8 + 4.4 * I) * size; onHull(s, r, rt, own ? m.up : d.freeboard + 1, fwd, v2); const X = v2.x, Y = v2.y, Z = v2.z; gA += I;
          if (Y < 0.4) { if (own && !m.out) { m.out = 1; if (dist < 6000) for (let j = 0; j < 26 * q; j++) ps.spawn(P.steam, X + rr(-1, 1) * area, 0.6, Z + rr(-1, 1) * area, rr(-1.5, 1.5), rr(4, 11), rr(-1.5, 1.5), rr(0.7, 1.4), R() * 4); } continue; }
          const wet = clamp((3 - Y) / 2.6), gk = I * (1 - wet); gx += X * gk; gy += Y * gk; gz += Z * gk; gI += gk; // sea spray reaches it: more steam, less flame
          if (R() < 24 * dt * Math.max(0.5, q) * (0.5 + I) * share * (1 - wet * 0.6)) { const i = ps.spawn(P.flame, X + rr(-1, 1) * area, Y + rr(-0.5, 1.2), Z + rr(-1, 1) * area, sx + windX * 0.1, rr(1.5, 4), sz + windZ * 0.1, (0.8 + 1.7 * I) * size * rr(0.7, 1.3)); ps.axis(i, windX * 0.05 + rr(-0.22, 0.22), 1, windZ * 0.05 + rr(-0.22, 0.22), (0.9 + 2 * I) * size); ps.heat[i] = rr(0.7, 0.95); }
          if (R() < 4.6 * dt * Math.max(0.55, far) * (0.5 + I) * share) { const i = ps.spawn(P.fireSmoke, X + rr(-1, 1) * area * 0.6, Y + 2 + 2.6 * I, Z + rr(-1, 1) * area * 0.6, sx * 0.6, rr(5, 9), sz * 0.6, (0.65 + 0.75 * I) * rr(0.8, 1.2)); ps.axis(i, windX * 0.06 + rr(-0.25, 0.25), 1, windZ * 0.06 + rr(-0.25, 0.25), rr(1, 3)); const low = clamp((9 - Y) / 8); /* the sea comes near: thinner smoke that does not last, so that no round ball stays in the sky */ ps.heat[i] *= 0.6 + 0.5 * I; ps.a[i] *= (0.7 + 0.4 * I) * (1 - 0.72 * low); ps.life[i] *= 1 - 0.62 * low * R(); ps.normal(i, rr(-0.7, 0.7), 0.1, rr(-0.7, 0.7)); }
          if (wet > 0 && R() < 9 * dt * wet * q) ps.spawn(P.steam, X + rr(-1, 1) * area, Math.max(0.4, Y), Z + rr(-1, 1) * area, 0, rr(3, 7), 0, rr(0.4, 0.8));
          if (R() < 8 * dt * I * q && dist < 1500) ps.spawn(P.ember, X + rr(-1, 1) * area, Y + 3, Z + rr(-1, 1) * area, rr(-1.5, 1.5), rr(3, 9), rr(-1.5, 1.5), rr(0.8, 1.6));
          const N = flick(r.seed + k * 9) * (1 - wet * 0.5); light(X, Y + 4 + 3 * I, Z, 1, 0.42, 0.12, 9 * I * N * (own ? Math.sqrt(share) : 1), 24 + 16 * I); dec.put(D.GLOW, X, Z, L * 0.3, L * 0.3, 0, 1, 0.36, 0.09, 0.6 * I * N * emis * dark * share, 0, r.seed + k); }
        const o = r.lit || (r.lit = { k: 1, x: s.x, y: 8, z: s.z, t: 0 }), a = Math.min(1, dt * 2.5); o.k += ((gA > 0 ? gI / gA : 0) - o.k) * a; o.t = w.t; if (gI > 0) { o.x += (gx / gI - o.x) * a; o.y += (gy / gI - o.y) * a; o.z += (gz / gI - o.z) * a; } ctx.fireAt.set(s.id, o); } // where the fire still burns above the water, for its light on the sea
      // sinking: air and steam leaving the hull, boil along the waterline
      if (sinking) { const near = clamp(1.3 - dist / 3500, 0.3, 1) * q, e = wreck.sinking(dt, s, r, d, L, B, dist, uw);
        if (R() < dt * 0.35 * e * near) { at(r, (R() < 0.5 ? -1 : 1) * B * 0.5, 0, rr(-0.4, 0.4) * L, v); column(v.x, v.z, rr(5, 13), 2.2, { jets: 7, stack: 3, dirty: 0.3 }); }
        for (let k = -1; k < 2; k++) dec.put(D.FOAM, s.x + hv.x * L * 0.3 * k, s.z + hv.z * L * 0.3 * k, B * 0.95 + L * 0.07, B * 0.95 + L * 0.07, 0, 1, 1, 1, 0.75 * e, 3, r.seed + k + time * 0.02); }
      // bow spray of fast ships
      if (s.speed > 6.5 && !sinking && dist < 3000) { const k = clamp((s.speed - 6.5) / 9), n = count(r, 'bow', 16 * k * far, dt); for (let j = 0; j < n; j++) { const o = j % 2 ? 1 : -1, sd = (R() < 0.5 ? -1 : 1) * o; at(r, sd * B * 0.12, 0, L * 0.47, v); const y = waves.heightAt(v.x, v.z), i = ps.spawn(P.spray, v.x, y + 0.6, v.z, sx * 0.75 - hv.z * sd * rr(2, 5.5), rr(2, 6.5) * (0.6 + k), sz * 0.75 + hv.x * sd * rr(2, 5.5), rr(0.7, 1.5) * (0.7 + 0.5 * k)); } }
      // searchlight
      if (s.light?.on) { const sl = an?.searchlight || an?.searchlights?.[0]; if (sl) v.copy(sl).applyMatrix4(r.m); else at(r, 0, d.height * 0.52, L * 0.12, v); beam(v.x, v.y, v.z, s.light.yaw, -Math.abs(s.light.pitch || 0.02), w); }
    }
  }
  // oil on the sea; it burns in patches that wander, under one heavy cloud
  const sst = new Map();
  function slicks(dt, w) {
    const L = w.slicks; if (!L || !L.length) return; const q = load(); let lit = 0; for (const o of L) if (o.lit > 0.02) lit++;
    for (const o of L) {
      let r = sst.get(o.id); if (!r) sst.set(o.id, r = { f: 0, s: 0, seed: (o.id * 7.77) % 40, seen: 0 }); r.seen = time; const d = Math.hypot(o.x - camP.x, o.z - camP.z); if (d - o.r > 9000) continue; const age = w.t - o.t0; dec.put(D.OIL, o.x, o.z, o.r * 1.25, o.r * 1.25, 0, 1, 1, 1, clamp(age / 8) * clamp((600 - age) / 60) * 0.95, 0, r.seed);
      const I = o.lit; if (I < 0.02) continue; const far = clamp(1.25 - d / 4500, 0.35, 1) * Math.max(q, 0.75) / Math.max(1, lit * 0.6), big = Math.min(1.6, 0.7 + o.r / 70), cells = 5;
      for (let n = count(r, 'f', Math.min(120, 24 + o.r * 1.9) * I * far, dt); n > 0; n--) { const c = Math.floor(R() * cells), ca = c / cells * TAU + r.seed + time * 0.011, cr = o.r * (0.28 + 0.36 * fract(c * 0.618 + r.seed)), a = R() * TAU, e = Math.sqrt(R()) * o.r * 0.34, x = o.x + Math.cos(ca) * cr + Math.cos(a) * e, z = o.z + Math.sin(ca) * cr + Math.sin(a) * e, i = ps.spawn(P.oilFlame, x, waves.heightAt(x, z) + 0.9, z, windX * 0.15, rr(0.8, 2.4), windZ * 0.15, big * rr(1, 2.4)); ps.axis(i, windX * 0.05 + rr(-0.2, 0.2), 1, windZ * 0.05 + rr(-0.2, 0.2), rr(0.6, 1.8)); ps.heat[i] = rr(0.6, 0.85); }
      for (let n = count(r, 's', (3.6 + o.r * 0.09) * Math.sqrt(I) * Math.max(0.5, far), dt); n > 0; n--) { const a = R() * TAU, e = Math.sqrt(R()) * o.r * 0.6, i = ps.spawn(P.oilSmoke, o.x + Math.cos(a) * e, 3, o.z + Math.sin(a) * e, -Math.cos(a) * e * 0.05, rr(5, 9), -Math.sin(a) * e * 0.05, big * rr(0.7, 1.2)); ps.axis(i, windX * 0.05 + rr(-0.25, 0.25), 1, windZ * 0.05 + rr(-0.25, 0.25), rr(2, 6)); ps.normal(i, Math.cos(a) * 0.7, 0.1, Math.sin(a) * 0.7); }
      const N = flick(r.seed); light(o.x, 10 + o.r * 0.1, o.z, 1, 0.4, 0.1, 6 * I * N, 22 + o.r * 0.5); dec.put(D.GLOW, o.x, o.z, o.r * 1.6, o.r * 1.6, 0, 1, 0.3, 0.06, 0.34 * I * N * emis * dark, 0, r.seed);
    }
    if (sst.size > 30) for (const [k, r] of sst) if (time - r.seen > 2) sst.delete(k);
  }
  function beam(x, y, z, yaw, pitch, w) {
    const cp = Math.cos(pitch), dx = Math.sin(yaw) * cp, dy = Math.sin(pitch), dz = -Math.cos(yaw) * cp, hit = dy < -0.002 ? y / -dy : 1e9, len = Math.min(hit, 3200), nk = 0.12 + 0.88 * env.uniforms.uNight.value; beams.put(x, y, z, dx, dy, dz, len * 1.03, 0.62 * nk);
    const tx = camP.x - x, ty = camP.y - y, tz = camP.z - z, td = Math.hypot(tx, ty, tz) || 1, c = (tx * dx + ty * dy + tz * dz) / td, aim = Math.pow(clamp((c - 0.9985) / 0.0015), 1.5), side = clamp(c) ** 6;
    ps.now(K.GLOW, x, y, z, 1.3 + aim * 7 + td * 0.0012 * (1 + aim * 3), 0.85, 0.93, 1, 1, (2 + 5 * side + 60 * aim) * nk); if (aim > 0) ps.now(K.GLOW, x, y, z, 14 + td * 0.05, 0.8, 0.9, 1, aim, 2.2 * nk);
    if (hit < 3200) { const Rr = 0.7 + hit * 0.024, el = Math.min(Rr / Math.max(0.03, -dy), Rr * 14), I = 1.7 / (1 + (hit / 900) ** 2) * nk; dec.put(D.POOL, x + dx * hit, z + dz * hit, Rr, el, yaw, 0.8 * I, 0.9 * I, I, 1, 0, 1); light(x + dx * hit, 4, z + dz * hit, 0.8, 0.9, 1, 0.35 * nk, Rr); }
    if (aim > 0.02 && td < 2500) light(camP.x - tx / td * 30, camP.y + 6, camP.z - tz / td * 30, 0.8, 0.9, 1, 2.2 * aim * nk, 30);
  }
  function player(dt, w) {
    const p = w.player; if (!p) return; const h = headingVec(p.heading), pr = recOf(PL);
    if (p.surfaced && p.diesel && p.depth < 1.3) { const n = count(pr, 'fun', 9 + 9 * Math.abs(p.speed) / 9, dt); for (let k = 0; k < n; k++) { const s = R() < 0.5 ? -1 : 1, f = -SUB.length * 0.36, x = p.x + h.x * f - h.z * 2 * s, z = p.z + h.z * f + h.x * 2 * s; const i = ps.spawn(P.diesel, x, waves.heightAt(x, z) + 0.7, z, h.x * p.speed * 0.4 - h.z * s * 2, rr(0.6, 1.5), h.z * p.speed * 0.4 + h.x * s * 2, rr(0.7, 1.4)); ps.axis(i, -h.x + rr(-0.3, 0.3), rr(0, 0.5), -h.z + rr(-0.3, 0.3), rr(1, 3)); } }
    diving(dt, p);
    if (p.depth < 1.3 && p.speed > 5) { const n = count(pr, 'bow', 9 * (p.speed - 5) / 4, dt); for (let k = 0; k < n; k++) { const s = R() < 0.5 ? -1 : 1, f = SUB.length * 0.47, x = p.x + h.x * f, z = p.z + h.z * f, i = ps.spawn(P.spray, x, waves.heightAt(x, z) + 0.3, z, h.x * p.speed * 0.8 - h.z * s * 2.5, rr(1, 3.4), h.z * p.speed * 0.8 + h.x * s * 2.5, rr(0.4, 0.8)); ps.a[i] = 0.35; } }
  }
  /** She goes down: the vents roar along the deck, the sea closes over the casing, then over the tower, and leaves a white scar */
  const dv = { on: false, t: 0, acc: 0, foam: 0, tower: false, last: 0 };
  function diving(dt, p) {
    const h = headingVec(p.heading), going = p.orderedDepth > 1 && !p.destroyed; if (p.depth < 0.6 && !going) dv.on = false; if (!dv.on) { dv.last = p.depth; return; } dv.t += dt; const down = p.depth - dv.last; dv.last = p.depth; if (p.depth > 26 || (dv.t > 4 && !going)) { dv.on = false; return; }
    const X = (f, o) => p.x + h.x * f - h.z * o, Z = (f, o) => p.z + h.z * f + h.x * o, deck = SUB.deckY - p.depth, E = clamp(dv.t * 2) * clamp(1.25 - p.depth / 6) * (0.75 + 0.25 * Math.sin(dv.t * 9)), q = load(), sx = h.x * p.speed, sz = h.z * p.speed;
    if (E > 0.02 && !uw) { dv.acc += dt * 170 * E * q; while (dv.acc > 1) { dv.acc -= 1; const k = Math.floor(R() * 5), s = R() < 0.5 ? -1 : 1, f = [-25, -15, 4.5, 14, 24][k] + rr(-1.2, 1.2), o = s * rr(0.7, 1.5), y = Math.max(deck, waves.heightAt(X(f, o), Z(f, o)) - 0.1), up = rr(4, 14) * (0.55 + 0.45 * E);
      const i = ps.spawn(P.vent, X(f, o), y, Z(f, o), sx * 0.7 - h.z * s * rr(0.3, 2.2), up, sz * 0.7 + h.x * s * rr(0.3, 2.2), rr(0.7, 1.35)); ps.axis(i, -h.z * s * 0.14 + rr(-0.08, 0.08), 1, h.x * s * 0.14 + rr(-0.08, 0.08), up * 0.13); if (R() < 0.3) { const j = ps.spawn(P.mist, X(f, o), y + up * 0.3, Z(f, o), sx * 0.5 - h.z * s, up * 0.35, sz * 0.5 + h.x * s, rr(0.12, 0.22)); ps.life[j] = rr(1.4, 2.8); ps.a[j] = 0.15; } } }
    if (p.depth > 0.5 && p.depth < 8) { const k = clamp(1.3 - Math.abs(p.depth - 2.6) / 4.2); dv.foam += dt * (4 + 7 * k); while (dv.foam > 1) { dv.foam -= 1; const f = rr(-0.48, 0.48) * SUB.length, o = rr(-1, 1) * 2.6; dec.add(D.FOAM, X(f, o), Z(f, o), rr(1.6, 2.6), rr(4, 7), rr(14, 24), 0.75 * k, { pow: 0.45, fadeIn: 0.03 });
        if (!uw) for (let j = 0; j < 3; j++) { const s = R() < 0.5 ? -1 : 1, g = rr(-0.48, 0.48) * SUB.length, w = s * rr(1.4, 3.2), x = X(g, w), z = Z(g, w), i = ps.spawn(P.spray, x, waves.heightAt(x, z) + 0.2, z, sx * 0.5 - h.z * s * 1.2, rr(1.5, 4.5) * (0.5 + k), sz * 0.5 + h.x * s * 1.2, rr(0.7, 1.4)); ps.a[i] = 0.5; } } }
    if (!dv.tower && p.depth > 5.2) { dv.tower = true; const x = X(1, 0), z = Z(1, 0); if (!uw) column(x, z, 8, 1.7, { jets: 9, stack: 3, mist: 1.4 }); for (let k = 0; k < 5; k++) dec.add(D.FOAM, X(rr(-9, 7), rr(-2, 2)), Z(rr(-9, 7), rr(-2, 2)), 2, rr(7, 11), 30, 0.9, { pow: 0.4 }); }
    if (uw && dv.t < 34) for (let n = count(pr_, 'bub', 60 * clamp(1.2 - dv.t / 34), dt); n > 0; n--) { const f = rr(-0.45, 0.45) * SUB.length, o = rr(-1.8, 1.8); ps.spawn(P.bubs, X(f, o), deck + rr(-0.6, 0.2), Z(f, o), sx * 0.3, rr(0.6, 2), sz * 0.3, rr(0.5, 1.3)); }
  }
  /** the slug of air that follows a torpedo out of the tube */
  function torpedoFired({ torpedo: pos }) { const p = world?.player; if (!p || !pos) return; const h = headingVec(pos.heading), y = -Math.max(2.5, p.depth + 2.6); if (p.depth < 20) { for (let k = 0; k < 3; k++) dec.add(D.FOAM, pos.x + h.x * rr(-1, 4) + rr(-1, 1), pos.z + h.z * rr(-1, 4) + rr(-1, 1), 0.8, rr(2.5, 5), rr(7, 12), 0.75, { delay: 0.4 + p.depth * 0.09 + k * 0.25, pow: 0.4 }); if (!uw && p.depth < 6) column(pos.x, pos.z, 3.2, 1.1, { jets: 6, stack: 2, mist: 0.9 }); }
    if (uw) for (let k = 0; k < 34; k++) { const s = rr(1, 15); ps.spawn(k < 12 ? P.froth : P.bubs, pos.x, y, pos.z, h.x * s + rr(-1.5, 1.5), rr(-1, 1.5), h.z * s + rr(-1.5, 1.5), k < 12 ? 0.35 : rr(0.5, 1.2), R() * 0.35); } }
  const PL = { id: '__player', type: 'patrol' }, pr_ = { bub: 0 }, flareRec = new Map();
  function flying(dt, w) {
    for (const s of w.shells || []) { const sp = Math.hypot(s.vx, s.vy, s.vz) || 1, d = Math.hypot(s.x - camP.x, s.y - camP.y, s.z - camP.z), mg = s.kind === 'mg', len = mg ? 5 : 7, wd = Math.max(mg ? 0.05 : 0.10, d * 0.0011 * Math.tan(cam.fov * Math.PI / 360) / 0.466); if (d < 6) continue;
      ps.now(K.STREAK, s.x - s.vx / sp * len, s.y - s.vy / sp * len, s.z - s.vz / sp * len, wd, 1, mg ? 0.75 : 0.5, mg ? 0.35 : 0.2, 1, mg ? 6 : 8, s.vx / sp * len, s.vy / sp * len, s.vz / sp * len, 0); ps.now(K.GLOW, s.x, s.y, s.z, wd * 9, 1, 0.5, 0.2, 1, 0.8); }
    const fu = env.uniforms; let best = null;
    for (const f of w.flares || []) {
      const life = clamp(f.life ?? 1), I = Math.min(1, life * 6) * (0.94 + 0.06 * Math.sin(time * 5.3 + f.id)), sw = Math.sin(time * 0.9 + f.id) * 1.2; let r = flareRec.get(f.id); if (!r) flareRec.set(f.id, r = { fun: 0, seen: 0 }); r.seen = time; const x = f.x + sw, y = f.y, z = f.z;
      ps.now(K.GLOW, x, y, z, 42, 1, 0.93, 0.78, 1, 1.0 * I); ps.now(K.GLOW, x, y, z, 7, 1, 0.96, 0.86, 1, 30 * I); ps.now(K.CHUTE, f.x + sw * 0.3, y + 7.5, z, 5.2, 0.75, 0.75, 0.72, 0.9, 0, 0, 0, 0, 0);
      const n = count(r, 'fun', 8, dt); for (let k = 0; k < n; k++) ps.spawn(P.flareSmoke, x, y + 2, z, rr(-0.5, 0.5), 2.5, rr(-0.5, 0.5), 1); if (I > 0.5 && R() < dt * 14) ps.spawn(P.spark, x, y, z, rr(-2, 2), -1, rr(-2, 2), 1);
      light(x, y, z, 1, 0.93, 0.78, 5 * I, 170); if (!best || life > best.life) best = f; if (best === f) best.I_ = I; }
    for (const [k, r] of flareRec) if (time - r.seen > 2) flareRec.delete(k);
    return best;
  }
  const splashBit = (b) => { if (b.s < 0.7) return; const h = waves.heightAt(b.x, b.z); for (let k = 0; k < 2; k++) { const vy = rr(4, 8), i = ps.spawn(P.splashlet, b.x, h, b.z, rr(-1, 1), vy, rr(-1, 1), b.s * rr(0.6, 1.1)); ps.life[i] = 2 * vy / G + 0.2; ps.axis(i, rr(-0.25, 0.25), 1, rr(-0.25, 0.25), 2.4); } };
  const glowBit = (b) => ps.now(K.GLOW, b.x, b.y, b.z, b.s * 0.9, 1, 0.45, 0.13, clamp(1.5 - b.t * 0.3), 3.4); // a burning fragment; its smoke is in threads.js

  function update(dt, w) {
    world = w; time += dt; cam.getWorldPosition(camP); uw = env.uniforms.uCamUnder.value > 0.5; nSrc = 0; dec.begin(); beams.begin();
    const ws = 2.5 + 4.2 * Math.sqrt(waves.hs), wv = headingVec(waves.windDir); windX = ps.windX = wv.x * ws; windZ = ps.windZ = wv.z * ws;
    dark = 0.1 + 0.9 * Math.sqrt(env.uniforms.uNight.value); emis = Math.pow(1 / env.exposure, 0.75); ps.uniforms.uEmis.value = emis * 1.4; beams.uniforms.uBeam.value = 0.9 / env.exposure;
    if (dt > 0) ps.step(dt); else ps.nImm = 0;
    ships(dt, w); slicks(dt, w); overWrecks(dt); cargo.update(dt, w, models, camP, Math.tan(cam.fov * Math.PI / 360) / 0.466); wreck.update(dt, uw); people.update(dt, w, camP, ps, dec, env.uniforms.uNight.value, emis); player(dt, w); const best = flying(dt, w);
    for (const e of ems) { if (!e.on) continue; e.t += dt; if (e.t < e.delay) continue; const u = (e.t - e.delay) / e.life; if (u >= 1) { e.on = false; continue; } let X = e.x, Y = e.y, Z = e.z; if (e.ship) { if (e.ship.state === 'sunk') { e.on = false; continue; } at(recOf(e.ship), e.right, e.up, e.fwd, v2); X = v2.x; Y = Math.max(1, v2.y); Z = v2.z; if (v2.y < -1) e.life = Math.min(e.life, e.t - e.delay + 1.5); } // the sea is over it
      if (e.heat > 0) { const I = e.heat * (1 - u) ** 2 * flick(e.life); light(X, Y + 8, Z, 1, 0.42, 0.12, 9 * I, 38 * e.scale); dec.put(D.GLOW, X, Z, 75 * e.scale, 75 * e.scale, 0, 1, 0.36, 0.09, (ctx.share ? 0.35 : 1) * I * emis * dark, 0, e.life); }
      e.acc += dt * (e.rate + (Math.max(2.6, e.rateEnd) - e.rate) * Math.sqrt(u)) * load(); while (e.acc > 1) { e.acc -= 1; const k = 1 - 0.55 * u, a = R() * TAU, i = ps.spawn(e.p, X + Math.cos(a) * e.spread * R(), Y, Z + Math.sin(a) * e.spread * R(), Math.cos(a) * 1.5, e.vy * k * rr(0.8, 1.2), Math.sin(a) * 1.5, e.scale * k * rr(0.8, 1.2)); ps.heat[i] = e.heat * k * k; ps.a[i] *= 1 - 0.75 * u; ps.axis(i, windX * 0.05 + rr(-0.3, 0.3), 1, windZ * 0.05 + rr(-0.3, 0.3), 2 + 5 * u); ps.cool[i] = e.cool; ps.normal(i, Math.cos(a) * 0.7, 0.1, Math.sin(a) * 0.7); } }
    props.update(dt, w, splashBit, glowBit); threads.update(dt, windX, windZ); if (uw) deep.sink(dt, w, cam); deep.update(dt, cam, uw); decoys.update(dt, w, uw, load());
    for (const f of flashes) { if (f.t >= f.life) continue; const u = f.t / f.life; f.t += dt; light(f.x, f.y, f.z, f.r, f.g, f.b, f.I * (1 - u) ** 2, f.rad); if (f.rad > 20 && f.y > 1) dec.put(D.GLOW, f.x, f.z, f.rad * 2.2, f.rad * 2.2, 0, f.r, f.g * 0.62, f.b * 0.5, (ctx.share ? 0.3 : 1) * Math.min(0.5, f.I * 0.012) * (1 - u) ** 2 * emis * dark, 0, f.life * 9); }
    // strongest sources light the smoke (6) and the models (3)
    const S = srcs; for (let i = 1; i < nSrc; i++) { const a = S[i]; let j = i - 1; while (j >= 0 && S[j].w < a.w) { S[j + 1] = S[j]; j--; } S[j + 1] = a; }
    for (let i = 0; i < MAX_FIRES; i++) { if (i < nSrc) { const s = S[i], k = s.I * emis; uFireP.value[i].set(s.x, s.y, s.z, s.rad); uFireC.value[i].set(s.r * k, s.g * k, s.b * k).multiplyScalar(s.g < 0.55 ? 0.2 : 0.42); } else uFireP.value[i].w = 0; }
    for (let i = 0; i < 3; i++) { const l = lamps[i], s = i < nSrc ? S[i] : null; if (s) { l.position.set(s.x, s.y, s.z); l.color.setRGB(s.r, s.g, s.b); l.intensity = s.I * s.rad * s.rad * emis * 0.55; l.distance = s.rad * 14; } else l.intensity = 0; }
    // star shell (or else the biggest fire) for the custom shaders of the others
    const u = env.uniforms, s0 = nSrc ? S[0] : null; if (best) { const k = 5 * (best.I_ || 1) * emis * 0.5; u.uFlarePos.value.set(best.x, best.y, best.z); u.uFlareColor.value.set(k, k * 0.93, k * 0.78); } else if (s0) { const k = s0.I * emis * 0.5 * dark * Math.min(1, s0.rad * s0.rad / 14000); u.uFlarePos.value.set(s0.x, s0.y, s0.z); u.uFlareColor.value.set(s0.r * k, s0.g * k, s0.b * k); } else u.uFlareColor.value.set(0, 0, 0);
    u.uFlareDir.value.copy(u.uFlarePos.value).sub(camP).normalize();
    dec.end(dt); beams.end(); ps.upload(cam);
  }
  /** a new mission starts with a clean sea */
  function reset() { rec.clear(); sst.clear(); flareRec.clear(); dv.on = false; for (const e of ems) e.on = false; for (const f of flashes) f.t = 9; for (const g of graves) g.on = false; for (const d of dec.live) d.on = false; ps.n = 0; deep.reset(); decoys.reset(); props.reset(); threads.reset(); people.reset(); cargo.reset(); wreck.reset(); }
  return { group, atlas, lamps, update, reset, setShipModels(m) { models = m; }, // atlas, lamps: the shot replay has its own effects and borrows these through ctx.share
    cargo, setSubmarine(m) { deep.onKnock = (side, dy, k, fwd) => m.knock?.(side, dy, k, fwd); }, stats: () => ({ particles: ps.n, sources: nSrc, cover: +ps.cover.toFixed(1) }), _ps: ps, deep,
    dispose() { offs.forEach((f) => f()); ps.dispose(); deep.dispose(); dec.dispose(); beams.dispose(); props.dispose(); threads.dispose(); people.dispose(); cargo.dispose(); atlas.dispose(); lamps.forEach((l) => l.dispose()); group.removeFromParent(); env.uniforms.uFlareColor.value.set(0, 0, 0); } };
}
