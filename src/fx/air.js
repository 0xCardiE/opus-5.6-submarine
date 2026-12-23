// Everything that flies or falls out of the sky: planes, bombs, air torpedoes, tracers, flak puffs, smoke and fire trails, crash and bomb columns.
// Uses the billboard pool and the sea decals of the other effects (particles.js, surface.js). Nothing is built, stepped or drawn before the first plane or
// flak shell of a mission. Trails and tracer lengths follow the owner's other game (0xCardiE/submarine, airview.ts).
import * as THREE from 'three';
import { clamp, headingVec } from '../core/math.js';
import { createAircraft, torpedoGeometry, bombGeometry, ordnanceMaterial } from '../models/aircraft.js';
import { bakeFlipbooks } from './bake.js';
import { Particles, K, MAX_FIRES, preset } from './particles.js';
import { Decals, D } from './surface.js';
import { P } from './presets.js';

const R = Math.random, rr = (a, b) => a + (b - a) * R(), TAU = Math.PI * 2, G = 9.81;
const Q = {
  engine: preset({ life: 6.5, s0: 1.5, s1: 8, sp: 0.62, col: [0.085, 0.08, 0.076], a: 0.34, fi: 0.02, fo: 0.2, drag: 1.4, buoy: 0.5, soft: 0.01, spin: 0.12 }),
  burn: preset({ life: 11, s0: 1.1, s1: 13, sp: 0.66, col: [0.045, 0.042, 0.04], a: 0.78, fi: 0.02, fo: 0.3, drag: 1.3, buoy: 0.9, heat: 1.2, cool: 3.2, soft: 0.01, spin: 0.1 }),
  fire: preset({ kind: K.FLAME, life: 0.55, s0: 1.5, s1: 2.3, sp: 0.5, col: [0.06, 0.05, 0.04], a: 0.95, fi: 0.12, fo: 0.4, drag: 1.2, buoy: 1, wind: 0, heat: 1.15, soft: 0.01 }),
  brass: preset({ kind: K.STREAK, life: 0.9, s0: 0.0045, s1: 0.0045, col: [1, 0.70, 0.30], a: 1, fi: 0, fo: 0.7, drag: 0.1, grav: 1, wind: 0, heat: 1.1, cool: 0, tr: 0.005, push: 0 }),   // spent cases
  puff: preset({ life: 3.4, s0: 0.7, s1: 3.6, sp: 0.45, col: [0.12, 0.118, 0.115], a: 0.55, fi: 0.02, fo: 0.15, drag: 1.6, buoy: 0.2, soft: 0.01 }),
  bit: preset({ life: 1.7, s0: 0.5, s1: 2.6, sp: 0.6, col: [0.2, 0.19, 0.18], a: 0.5, fi: 0.02, fo: 0.2, drag: 1.5, buoy: 0.2, soft: 0.01 }),
  gun: preset({ life: 1.1, s0: 0.1, s1: 1.1, sp: 0.6, col: [0.4, 0.38, 0.35], a: 0.12, fi: 0.05, fo: 0.2, drag: 2.4, buoy: 0.3, soft: 0.01, push: 0.8 }),
};

export function createAirFX(ctx) {
  const { env, waves, bus } = ctx, cam = ctx.camera, group = new THREE.Group(); group.name = 'air'; const planes = new Map(), pool = new Map(), camP = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e3 = new THREE.Euler(0, 0, 0, 'YXZ'), v3 = new THREE.Vector3();
  let X = null, time = 0, windX = 0, windZ = 0, stamp = 0, live = false, gunGlow = 0, gunT = 9, gunOwn = false, gunAt = null, warmed = null; const gunP = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0 };
  const smokes = Array.from({ length: 8 }, () => ({ on: false, x: 0, z: 0, t: 0, life: 1, acc: 0, size: 1 })), wet = new Map();

  /** Atlas, particles, decals and ordnance: made once, at the first need. */
  function build() {
    const atlas = bakeFlipbooks(ctx.renderer, ctx.quality), max = { high: 3600, medium: 2400, low: 1400 }[ctx.quality] || 3600;
    const ps = new Particles(ctx, atlas, max, { uFireP: { value: Array.from({ length: MAX_FIRES }, () => new THREE.Vector4()) }, uFireC: { value: Array.from({ length: MAX_FIRES }, () => new THREE.Vector3()) } }), dec = new Decals(ctx, 40), mat = ordnanceMaterial(env);
    const inst = (g, n) => { const m = new THREE.InstancedMesh(g, mat, n); m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.visible = false; group.add(m); return m; };
    X = { atlas, ps, dec, max, bombs: inst(bombGeometry(), 24), fish: inst(torpedoGeometry(), 6) }; group.add(dec.mesh, ps.mesh); ps.mesh.visible = dec.mesh.visible = false;
  }
  const load = () => (X.ps.n > X.max * 0.8 ? 0.4 : X.ps.n > X.max * 0.6 ? 0.7 : 1) * clamp(5 / (X.ps.cover + 0.01), 0.45, 1);
  const need = () => { if (!X) build(); live = true; return X; };

  // ---------------------------------------------------------------- water and fire
  /** Ballistic water column, the same build as in effects.js: stacks of jets that share a launch ray, a torn veil, hanging mist and a low surge. */
  function column(x, z, height, radius, { jets = 20, stack = 6, dirty = 0, mist = 1, delay = 0 } = {}) {
    const { ps, dec } = X, q = load(), v0 = Math.sqrt(2 * G * height) * 1.13, s = height / 70; jets = Math.max(5, Math.round(jets * q));
    for (let j = 0; j < jets; j++) {
      const u = (j + 0.5) / jets, an = j * 2.39996 + rr(-0.3, 0.3), rad = Math.sqrt(u), v1 = v0 * Math.max(0.24, Math.pow(1 - rad * 0.86, 0.75) * rr(0.82, 1.06)), tilt = 0.03 + rad * rad * 0.3 * rr(0.6, 1.3), dx = Math.cos(an) * tilt, dz = Math.sin(an) * tilt, px = x + Math.cos(an) * rad * radius * 0.7, pz = z + Math.sin(an) * rad * radius * 0.7;
      for (let k = 0; k < stack; k++) { const f = 0.1 + 0.9 * (k + rr(0.2, 0.8)) / stack, vy = v1 * f, i = ps.spawn(R() < dirty * (1.2 - f) ? P.jetDirty : P.jet, px, 0, pz, dx * vy, vy, dz * vy, s * (1.25 - 0.45 * f) * rr(0.8, 1.25), delay + rad * 0.12); ps.life[i] = 2 * vy / G + 0.6 + height * 0.006; ps.axis(i, dx + rr(-0.05, 0.05), 1, dz + rr(-0.05, 0.05), v1 / stack * 0.85); ps.normal(i, Math.cos(an) * rad, 0.15, Math.sin(an) * rad); }
    }
    for (let j = 0; j < jets * 2; j++) { const an = R() * TAU, rad = Math.sqrt(R()) * 1.05, vy = v0 * rr(0.1, 1) * Math.max(0.22, Math.pow(Math.max(0, 1 - rad * 0.8), 0.75)), t = 0.04 + rad * rad * 0.28, i = ps.spawn(P.veil, x + Math.cos(an) * rad * radius, 0, z + Math.sin(an) * rad * radius, Math.cos(an) * t * vy, vy * 1.05, Math.sin(an) * t * vy, s * rr(0.8, 1.5), delay); ps.life[i] = 2 * vy / G + 1.4; ps.axis(i, Math.cos(an) * t, 1, Math.sin(an) * t, vy * 0.16); ps.normal(i, Math.cos(an) * rad, 0.2, Math.sin(an) * rad); }
    for (let j = Math.round(height * 0.75 * mist * q); j > 0; j--) { const an = R() * TAU, f = rr(0.12, 0.98), r = radius * rr(0.2, 1.3) * (0.7 + f * 0.7), i = ps.spawn(P.mist, x + Math.cos(an) * r, height * f * rr(0.7, 1), z + Math.sin(an) * r, Math.cos(an) * 2, rr(1, 5) * s, Math.sin(an) * 2, (s * 0.8 + 0.12) * rr(0.7, 1.5), delay + Math.sqrt(2 * height / G) * (1 - Math.sqrt(1 - f)) + 0.35 + R()); ps.life[i] *= 0.45 + 0.55 * Math.min(1, s * 1.6); ps.normal(i, Math.cos(an) * 0.7, 0.2, Math.sin(an) * 0.7); }
    for (let j = Math.round(height * 0.7 * mist * q); j > 0; j--) { const an = R() * TAU, sp = rr(5, 13) * Math.sqrt(s), i = ps.spawn(P.surge, x + Math.cos(an) * radius * 0.9, 1.2 * s, z + Math.sin(an) * radius * 0.9, Math.cos(an) * sp, rr(0.3, 1.6), Math.sin(an) * sp, s * rr(0.6, 1.1), delay + (R() < 0.65 ? rr(0.95, 1.7) * v0 / G : rr(0.05, 0.4))); ps.life[i] *= 0.4 + 0.6 * Math.min(1, s * 1.5); }
    dec.add(D.FOAM, x, z, radius * 0.8, radius * 2.6 + height * 0.35, 14 + height * 0.5, 0.95, { delay: delay + 0.05, pow: 0.35 });
  }
  function sparks(x, y, z, n, sp, vx = 0, vy = 0, vz = 0, sc = 1) { const ps = X.ps; for (let k = 0; k < n; k++) { const a = R() * TAU, e = rr(-1.3, 1.3), s = sp * rr(0.3, 1), c = Math.cos(e) * s; ps.spawn(P.spark, x, y, z, Math.cos(a) * c + vx, Math.sin(e) * s + vy, Math.sin(a) * c + vz, rr(0.9, 2) * sc); } }
  const flash = (x, y, z, size, heat, life = 0.22) => { const i = X.ps.spawn(P.flash, x, y, z, 0, 0, 0, size); X.ps.heat[i] = heat; X.ps.life[i] = life; X.ps.cool[i] = 5; };
  const vel = (q) => { const v = headingVec(q.heading), s = q.speed || 60; v3.set(v.x * s, (q.vy || 0), v.z * s); return v3; };

  // ---------------------------------------------------------------- events
  const offs = Object.entries({
    bombExplode({ pos }) { need(); const h = rr(34, 46); column(pos.x, pos.z, h, 5.5, { jets: 22, dirty: 0.3 }); X.dec.add(D.RING, pos.x, pos.z, 4, 95, 1.5, 0.5, { pow: 0.75, width: 0.09 }); flash(pos.x, 2.5, pos.z, 9, 7); },
    airTorpedoHit({ pos }) { need(); column(pos.x, pos.z, rr(58, 68), 9, { jets: 34, stack: 7, dirty: 0.35 }); X.dec.add(D.RING, pos.x, pos.z, 6, 190, 2.4, 0.55, { pow: 0.7, width: 0.06 }); flash(pos.x, 5, pos.z, 26, 9, 0.3); for (let k = 0; k < 7; k++) { const a = R() * TAU, i = X.ps.spawn(P.ball, pos.x, 2, pos.z, Math.cos(a) * 8, rr(8, 22), Math.sin(a) * 8, rr(0.35, 0.55)); X.ps.life[i] = rr(0.9, 1.5); X.ps.cool[i] = 2.6; } sparks(pos.x, 4, pos.z, 18, 30); },
    aircraftHit({ plane, pos }) { need(); const v = vel(plane), d = Math.hypot(pos.x - camP.x, pos.y - camP.y, pos.z - camP.z), far = clamp(d / 450, 1, 2.6); flash(pos.x, pos.y, pos.z, 1.5 * far, 4.5, 0.14); sparks(pos.x, pos.y, pos.z, 5, 13, v.x * 0.55, v.y * 0.5, v.z * 0.55, far); for (let k = 0; k < 2; k++) X.ps.spawn(Q.bit, pos.x, pos.y, pos.z, v.x * 0.5 + rr(-3, 3), rr(-2, 2), v.z * 0.5 + rr(-3, 3), rr(0.8, 1.3)); },
    aircraftDown({ plane, pos }) { need(); const v = vel(plane); flash(pos.x, pos.y, pos.z, 11, 8, 0.3); sparks(pos.x, pos.y, pos.z, 22, 24, v.x * 0.6, v.y * 0.5, v.z * 0.6, 1.6); for (let k = 0; k < 9; k++) { const i = X.ps.spawn(P.ball, pos.x, pos.y, pos.z, v.x * 0.75 + rr(-6, 6), rr(-3, 7), v.z * 0.75 + rr(-6, 6), rr(0.22, 0.4)); X.ps.life[i] = rr(1.6, 3); X.ps.cool[i] = 1.7; X.ps.soft[i] = 0.01; } },
    aircraftCrash({ pos }) {
      need(); const { ps, dec } = X, x = pos.x, z = pos.z; column(x, z, rr(30, 36), 8, { jets: 24, dirty: 0.25, mist: 0.9 }); flash(x, 4, z, 24, 8, 0.35);
      for (let k = 0; k < 16; k++) { const a = R() * TAU, i = ps.spawn(P.ball, x + rr(-4, 4), 2, z + rr(-4, 4), Math.cos(a) * rr(3, 12), rr(5, 20), Math.sin(a) * rr(3, 12), rr(0.3, 0.6), R() * 0.25); ps.cool[i] = 1.1; ps.life[i] = rr(2, 4); }
      for (let k = 0; k < 14; k++) { const a = R() * TAU, vy = rr(9, 24), i = ps.spawn(P.spray, x, 1, z, Math.cos(a) * rr(5, 16), vy, Math.sin(a) * rr(5, 16), rr(1.2, 2.4)); ps.life[i] = 2; }
      sparks(x, 3, z, 24, 30, 0, 8, 0, 1.4); dec.add(D.OIL, x, z, 5, 30, 70, 0.75, { fadeIn: 0.05 }); dec.add(D.FOAM, x, z, 9, 24, 45, 0.8, { delay: 0.6 }); const s = smokes.find((q) => !q.on) || smokes[0]; Object.assign(s, { on: true, x, z, t: 0, life: 26, acc: 0, size: 1 });
    },
    flakBurst({ pos }) { need(); const ps = X.ps, d = Math.hypot(pos.x - camP.x, pos.z - camP.z), s = 0.8 + Math.min(1.2, d / 1200); for (let k = 0; k < 2; k++) ps.spawn(Q.puff, pos.x + rr(-0.6, 0.6), pos.y + rr(-0.6, 0.6), pos.z + rr(-0.6, 0.6), rr(-1, 1), rr(-0.5, 1), rr(-1, 1), s * rr(0.8, 1.1)); },
    flakFired({ pos, dir, owner }) { need(); gunOwn = owner === 'player'; gunT = 0; gunAt = pos; gunP.dx = dir.x; gunP.dy = dir.y; gunP.dz = dir.z; },
    airTorpedoDropped() { need(); }, bombDropped() { need(); },
  }).map(([k, f]) => bus.on(k, f));

  // ---------------------------------------------------------------- every frame
  const take = (q) => { const key = q.type + ':' + q.nation, free = pool.get(key); let a = free && free.pop(); if (!a) { a = createAircraft(q.type, q.nation, ctx); a.key = key; group.add(a.group); } a.group.visible = true; a.acc = 0; a.fire = 0; a.lx = q.x; a.ly = q.y; a.lz = q.z; planes.set(q.id, a); return a; };
  const give = (id, a) => { a.group.visible = false; let l = pool.get(a.key); if (!l) pool.set(a.key, l = []); l.push(a); planes.delete(id); };
  function fly(dt, list) {
    stamp++; for (const q of list) {
      const a = planes.get(q.id) || take(q); a.seen = stamp; a.update(dt, q); const smoke = q.smoke || 0; if (smoke <= 0 || dt <= 0) { a.lx = q.x; a.ly = q.y; a.lz = q.z; continue; }
      const { ps } = X, fall = q.state === 'falling', dx = q.x - a.lx, dy = q.y - a.ly, dz = q.z - a.lz, len = Math.hypot(dx, dy, dz), ql = load(), prop = a.props[(q.id * 7) % a.props.length]; // the same engine burns all the time
      a.group.updateMatrixWorld(); v3.set(prop[0], prop[1], prop[2] + 2.2).applyMatrix4(a.group.matrixWorld); const px = v3.x, py = v3.y, pz = v3.z, v = headingVec(q.heading), s = q.speed;
      if (len < 60) { // smoke lies along the path that was flown
        a.acc += len / (fall ? 2.1 : 2.3 - 0.9 * smoke) * ql; const n = Math.floor(a.acc); a.acc -= n;
        for (let k = 0; k < n; k++) { const u = (k + R()) / n, i = ps.spawn(fall ? Q.burn : Q.engine, px - dx * u, py - dy * u, pz - dz * u, v.x * s * 0.22 + rr(-0.8, 0.8), rr(-0.5, 0.8), v.z * s * 0.22 + rr(-0.8, 0.8), (fall ? 1 : 0.65 + 0.7 * smoke) * rr(0.8, 1.2)); if (!fall) ps.a[i] *= 0.45 + 0.7 * smoke; }
        if (fall || smoke > 0.62) { a.fire += dt * (fall ? 34 : 15) * ql; while (a.fire > 1) { a.fire--; const u = R(), i = ps.spawn(Q.fire, px - dx * u, py - dy * u, pz - dz * u, v.x * s * 0.86 + rr(-1, 1), (q.vy || 0) * 0.9 + rr(-1, 1), v.z * s * 0.86 + rr(-1, 1), (fall ? 1.25 : 0.6) * rr(0.7, 1.2)); ps.axis(i, -v.x * s, -(q.vy || 0) + 6, -v.z * s, fall ? 4 : 2.2); } }
      }
      a.lx = q.x; a.ly = q.y; a.lz = q.z;
    }
    for (const [id, a] of planes) if (a.seen !== stamp) give(id, a);
  }
  function ordnance(w) {
    const { bombs, fish, dec, ps } = X; let n = 0;
    for (const b of w.bombs || []) { if (n >= 24) break; e3.set(Math.atan2(b.vy, Math.hypot(b.vx, b.vz)), -Math.atan2(b.vx, -b.vz), 0); bombs.setMatrixAt(n++, m4.compose(v3.set(b.x, b.y, b.z), q4.setFromEuler(e3), one)); } bombs.count = n; bombs.visible = n > 0; if (n) bombs.instanceMatrix.needsUpdate = true;
    n = 0; for (const f of w.airTorpedoes || []) {
      if (f.inAir) { if (n < 6) { e3.set(Math.atan2(f.vy || -8, f.speed) * 0.7, -f.heading, 0); fish.setMatrixAt(n++, m4.compose(v3.set(f.x, f.y, f.z), q4.setFromEuler(e3), one)); } wet.set(f.id, 1); continue; }
      if (wet.get(f.id) === 1) { wet.set(f.id, 2); column(f.x, f.z, 11, 1.8, { jets: 10, stack: 4, mist: 0.8 }); }
      const v = headingVec(f.heading), run = Math.min(f.run, 170); dec.put(D.TORPEDO, f.x, f.z, 1.1, 7, f.heading, 1, 1, 1, 1, time, 1); // the running torpedo and its fading track of bubbles
      for (let k = 0; k < 3; k++) { const a = run * k / 3, b = run * (k + 1) / 3; if (b - a > 4) dec.put(D.FOAM, f.x - v.x * (a + b) / 2, f.z - v.z * (a + b) / 2, 1.3 + k * 1.1, (b - a) * 0.75, f.heading, 1, 1, 1, 0.85 - k * 0.25, 1 + k * 2, (f.id * 3.7 + k) % 40); }
    } fish.count = n; fish.visible = n > 0; if (n) fish.instanceMatrix.needsUpdate = true; if (wet.size > 24) wet.clear();
    // tracers
    const zoom = Math.tan(cam.fov * Math.PI / 360) / 0.466; for (const s of w.flakShells || []) {
      const v = Math.hypot(s.vx, s.vy, s.vz) || 1, d = Math.hypot(s.x - camP.x, s.y - camP.y, s.z - camP.z); if (d < 7) continue; const len = Math.min(8.5, (s.age ?? 1) * v * 0.45), wd = Math.max(0.07, d * 0.0017 * zoom), ux = s.vx / v * len, uy = s.vy / v * len, uz = s.vz / v * len, dim = clamp(1.25 - (s.age ?? 0) * 0.35, 0.5, 1);
      ps.now(K.STREAK, s.x - ux, s.y - uy, s.z - uz, wd, 1, 0.62, 0.24, 1, 19 * dim, ux, uy, uz, 0); ps.now(K.GLOW, s.x, s.y, s.z, wd * 8, 1, 0.5, 0.18, 1, 2.6 * dim);
    }
    if (gunAt) { // read here, not in the event: main.js moves the point to the muzzle of the model in its own listener
      gunP.x = gunAt.x; gunP.y = gunAt.y; gunP.z = gunAt.z; gunAt = null; if (gunOwn) { const m = cam.matrixWorld.elements, i = ps.spawn(Q.brass, camP.x + m[0] * 0.2 - m[8] * 0.75 - m[4] * 0.16, camP.y + m[1] * 0.2 - m[9] * 0.75 - m[5] * 0.16, camP.z + m[2] * 0.2 - m[10] * 0.75 - m[6] * 0.16, m[0] * rr(1.6, 2.6) + rr(-0.3, 0.3), rr(0.9, 1.9), m[2] * rr(1.6, 2.6) + rr(-0.3, 0.3)); ps.heat[i] *= 1 - 0.85 * env.uniforms.uNight.value; }
      ps.spawn(Q.gun, gunP.x + gunP.dx, gunP.y + gunP.dy, gunP.z + gunP.dz, gunP.dx * 9, gunP.dy * 9 + 0.5, gunP.dz * 9, gunOwn ? 0.7 : 1.3);
    }
    if (gunGlow > 0.02) { ps.now(K.GLOW, gunP.x + gunP.dx * 0.5, gunP.y + gunP.dy * 0.5, gunP.z + gunP.dz * 0.5, gunOwn ? 0.34 : 0.7, 1, 0.68, 0.34, 1, (gunOwn ? 1.8 : 3.8) * gunGlow);
      const L = (gunOwn ? 0.34 : 0.6) * (0.85 + 0.3 * R()) * gunGlow; ps.now(K.STREAK, gunP.x + gunP.dx * L, gunP.y + gunP.dy * L, gunP.z + gunP.dz * L, gunOwn ? 0.05 : 0.12, 1, 0.74, 0.38, 1, 7 * gunGlow, gunP.dx * L, gunP.dy * L, gunP.dz * L, 0); } // tongue of flame
  }
  /** First tick of a mission with planes, still behind the fade: build the planes and compile the shaders now, so the first raid does not cost a frame. */
  function warm(air) {
    if (!X) build(); for (const [t, n] of (air.waves || [air.planes || air.cover?.planes || []]).flat()) { const key = t + ':' + n; if (!pool.get(key)?.length) { const a = createAircraft(t, n, ctx); a.key = key; a.group.visible = false; group.add(a.group); pool.set(key, [a]); } }
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }), old = ctx.renderer.getRenderTarget(); ctx.renderer.setRenderTarget(rt); ctx.renderer.compile(group, cam, ctx.scene); ctx.renderer.setRenderTarget(old); rt.dispose(); // the scene is drawn into a half float target: same program
  }
  function update(dt, w) {
    const air = w.scenario?.air; if (air && air !== warmed) { warmed = air; warm(air); }
    const list = w.aircraft; if (!live && !(list && list.length) && !(w.flakShells && w.flakShells.length)) return; need(); time += dt; cam.getWorldPosition(camP); const { ps, dec } = X;
    const ws = 2.5 + 4.2 * Math.sqrt(waves.hs), wv = headingVec(waves.windDir); windX = ps.windX = wv.x * ws; windZ = ps.windZ = wv.z * ws; ps.uniforms.uEmis.value = Math.pow(1 / env.exposure, 0.75) * 1.4;
    gunT += dt; gunGlow += ((gunT < 0.18 ? 1 : 0) - gunGlow) * (1 - Math.exp(-dt * 16)); // one steady glow for a burst, not a flash for each round
    dec.begin(); if (dt > 0) ps.step(dt); else ps.nImm = 0;
    fly(dt, list || NONE); ordnance(w);
    for (const s of smokes) { if (!s.on) continue; s.t += dt; const u = s.t / s.life; if (u >= 1) { s.on = false; continue; } const y = waves.heightAt(s.x, s.z); s.acc += dt * (9 - 6 * u) * load();
      while (s.acc > 1) { s.acc--; const i = ps.spawn(P.fireSmoke, s.x + rr(-3, 3), y + 1.5, s.z + rr(-3, 3), windX * 0.1, rr(3, 6), windZ * 0.1, (0.75 - 0.35 * u) * rr(0.8, 1.2)); ps.life[i] = rr(12, 20); ps.heat[i] = 1 - u; ps.a[i] *= 0.95 - 0.5 * u; if (u < 0.7) { const j = ps.spawn(P.flame, s.x + rr(-4, 4), y + 0.8, s.z + rr(-4, 4), windX * 0.12, rr(1, 2.6), windZ * 0.12, (1.2 - u) * rr(0.8, 1.4)); ps.axis(j, windX * 0.04, 1, windZ * 0.04, 1.6); } } }
    dec.end(dt); if (ps.n + ps.nImm > 0) ps.upload(cam); else ps.mesh.visible = false;
    live = ps.n > 0 || planes.size > 0 || dec.n > 0 || gunGlow > 0.02 || dec.live.some(on) || smokes.some(on);
  }
  const NONE = [], on = (s) => s.on;
  function reset() { for (const [id, a] of planes) give(id, a); for (const s of smokes) s.on = false; wet.clear(); gunGlow = 0; gunT = 9; gunAt = null; live = false; if (!X) return; X.ps.n = 0; X.ps.nImm = 0; X.ps.mesh.visible = false; for (const d of X.dec.live) d.on = false; X.dec.begin(); X.dec.mesh.visible = false; X.bombs.visible = X.fish.visible = false; }
  return { group, update, reset, stats: () => ({ particles: X ? X.ps.n : 0, planes: planes.size, live, cover: X ? +X.ps.cover.toFixed(1) : 0 }),
    dispose() { offs.forEach((f) => f()); reset(); for (const l of pool.values()) for (const a of l) a.dispose(); pool.clear(); if (X) { X.ps.dispose(); X.dec.dispose(); X.atlas.dispose(); for (const m of [X.bombs, X.fish]) { m.geometry.dispose(); m.dispose(); } X = null; } group.removeFromParent(); } };
}
