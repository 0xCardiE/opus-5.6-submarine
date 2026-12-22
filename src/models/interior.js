// The control room: what the captain sees while submerged with the periscope down.
import * as THREE from 'three';
import { clamp, damp, lerp, smoothstep, wrapPi, DEG } from '../core/math.js';
import { voxelize, noiseTexture } from './interior/voxel.js';
import { makeUniforms, uberMaterial } from './interior/material.js';
import { dialAtlas, depthAngle, telegraphAngle } from './interior/dials.js';
import { buildRoom, buildScope, buildLamp, buildWheel, WHEELS, NEEDLES, EYE, AY, R, ZF, ZA } from './interior/room.js';
import { Builder, T, M4 } from './interior/geom.js';
import { buildCrew } from './interior/crew.js';
import { createWater } from './interior/water.js';
import { createFx } from './interior/fx.js';
const WARM = [1.0, 0.58, 0.27], RED = [1.0, 0.055, 0.022], YAW_MAX = 100 * DEG;
const LEAKS = [{ o: [0.92, 2.18, -2.2], d: [-0.45, -0.8, 0.5], at: 0.06 }, { o: [-1.45, 1.75, -1.95], d: [0.95, 0.15, 0.35], at: 0.22 }, { o: [1.62, 1.55, -0.9], d: [-0.9, 0.25, -0.1], at: 0.4 }, { o: [-0.15, 2.32, -2.7], d: [0.15, -0.9, 0.6], at: 0.6 }];
const STEAM = [{ o: [1.42, 1.72, -1.6], d: [-0.8, 0.15, 0.45] }, { o: [-1.35, 2.0, -2.1], d: [0.75, -0.5, 0.45] }, { o: [0.75, 2.3, -0.7], d: [-0.7, -0.65, -0.3] }];
const IDLE = { depth: 0, pitch: 0, roll: 0, heading: 0, rudder: 0, telegraph: 2, scope: 0, flooding: 0, hull: 1, battery: 1, air: 1, speed: 0, silent: false, vy: 0 };
function envRoom(renderer) { // tiny room: a few glowing panels in the dark, only for reflections and soft fill
  const s = new THREE.Scene(), box = (c, k, x, y, z, a, b, d) => { const m = new THREE.Mesh(new THREE.BoxGeometry(a, b, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(c[0] * k, c[1] * k, c[2] * k), side: THREE.DoubleSide })); m.position.set(x, y, z); s.add(m); };
  box([1, 0.85, 0.7], 0.055, 0, 0.3, 0, 4, 3, 6); box([1, 1, 1], 9, 0.6, 1.5, -2.6, 0.3, 0.2, 0.2); box([1, 1, 1], 7, 0.3, 1.55, 0.3, 0.35, 0.08, 0.35); box([1, 1, 1], 5, -1.5, 1.0, 0.8, 0.25, 0.12, 0.25); box([1, 1, 1], 0.7, 0, -0.2, -2.9, 0.7, 0.7, 0.1); box([1, 1, 1], 3, 1.6, 1.2, 1.5, 0.2, 0.2, 0.3);
  for (let i = 0; i < 9; i++) box([0, 0, 0], 0, -1.8 + (i % 3) * 1.8, 0.3 + (i % 2) * 0.6, -2 + i * 0.5, 0.16, 2, 0.1);
  const p = new THREE.PMREMGenerator(renderer), rt = p.fromScene(s, 0.02, 0.05, 20); p.dispose(); s.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); return rt;
}
export function createInterior(ctx) {
  const { renderer, bus } = ctx, quality = ctx.quality || 'high', scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(56, 16 / 9, 0.05, 30); camera.position.set(...EYE); camera.rotation.order = 'YXZ'; scene.background = new THREE.Color(0, 0, 0);
  const { builder, sx, sz } = buildRoom(), roomG = builder.geometry(EYE, (x, y, z, nx, ny, nz) => nx * (0.36 - x) + ny * (2.05 - y) + nz * (-1 - z) < 0.3 * Math.hypot(x - 0.36, y - 2.05, z + 1) && y < 2.1 && y > 0.05 && z > -2.98 && x * x + (y - AY) ** 2 < 1.95 ** 2 && Math.hypot(x - 0.36, y - 2.05, z + 1) < 2.5), scopeG = buildScope().geometry(), crew = buildCrew();
  // occupancy volume: room + scope tube + seated bodies
  const vg = [roomG, scopeG.clone().translate(sx, 0, sz)]; for (const c of crew) vg.push(c.body.clone().rotateY(c.yaw).translate(...c.pos));
  const vox = voxelize(vg, (x, y, z) => { const dy = y - AY; if (z > ZF && z < ZA) return x * x + dy * dy < R * R; if (z <= ZF && z > ZF - 0.05) return x * x + (y - 1) ** 2 < 0.23; const e = y - AY - 0.35; return z < ZF && z > -6.95 && x * x + e * e < 1.35 * 1.35; });
  const noise = noiseTexture(), atlas = dialAtlas(Math.min(8, renderer.capabilities.getMaxAnisotropy())), U = makeUniforms(noise, vox, atlas), mat = uberMaterial(U), matCrew = uberMaterial(U, { breath: true });
  const envRT = envRoom(renderer); scene.environment = envRT.texture;
  const add = (g, m = mat, shadow = true) => { const o = new THREE.Mesh(g, m); o.castShadow = shadow; o.receiveShadow = true; o.frustumCulled = false; scene.add(o); return o; };
  const room = add(roomG); room.onBeforeShadow = () => roomG.setDrawRange(0, roomG.userData.casters); room.onAfterShadow = () => roomG.setDrawRange(0, Infinity); const scope = add(scopeG); scope.position.set(sx, 0, sz);
  // hanging lamp + the single real light
  const lampB = add(buildLamp().geometry(), mat, false), PIV = new THREE.Vector3(0.36, 2.40, -1.0); lampB.position.copy(PIV);
  const spot = new THREE.SpotLight(0xffffff, 1, 9, 1.18, 0.55, 2); spot.castShadow = true; const sm = quality === 'high' ? 1536 : quality === 'medium' ? 1024 : 512; spot.shadow.mapSize.set(sm, sm); spot.shadow.camera.near = 0.07; spot.shadow.camera.far = 6; spot.shadow.bias = -0.002; spot.shadow.normalBias = 0.012; spot.shadow.radius = 2.2; scene.add(spot, spot.target); U.uSpMat.value = spot.shadow.matrix; U.uSpCos.value.set(Math.cos(1.18), Math.cos(1.18 * 0.45));
  // moving wheels, needles, bubble
  const wg = buildWheel().geometry(), wheels = new THREE.InstancedMesh(wg, mat, 3); wheels.castShadow = wheels.receiveShadow = true; wheels.frustumCulled = false; scene.add(wheels);
  const nb = new Builder(); nb.set({ c: [1, 1, 1], r: 0.35, t: T.PLAIN }); nb.box(M4(0, 0, -0.36), 0.045, 0.012, 0.84, 0.001); nb.box(M4(0, 0, -0.74), 0.10, 0.012, 0.13, 0.001); nb.cyl(M4(0, -0.01, 0), 0.10, 0.035, 14); nb.box(M4(0, 0, 0.14), 0.09, 0.012, 0.16, 0.001);
  const all = []; for (const n of NEEDLES) { all.push({ ...n, a: 0, v: 0 }); if (n.kind === 'clock') all.push({ ...n, kind: 'clockH', a: 0, v: 0 }); }
  const needles = new THREE.InstancedMesh(nb.geometry(), mat, all.length); needles.frustumCulled = false; needles.receiveShadow = true; const col = { black: [0.015, 0.014, 0.013], white: [0.75, 0.72, 0.62], red: [0.55, 0.05, 0.02], big: [0.62, 0.42, 0.13] }; all.forEach((n, i) => needles.setColorAt(i, new THREE.Color(...col[n.pointer]))); scene.add(needles);
  const bb = new Builder(); bb.set({ c: [0.20, 0.35, 0.08], r: 0.12, t: T.PLAIN }).tube([[-0.19, 1.84, ZF + 0.085], [0.19, 1.84, ZF + 0.085]], 0.017); bb.set({ c: [0.9, 0.9, 0.9], r: 0.12, t: T.PLAIN }); const level = add(bb.geometry(), mat, false);
  const bub = new Builder(); bub.set({ c: [0.75, 0.85, 0.5], r: 0.1, t: T.PLAIN }).sphere(M4(0, 0, 0, 0, 0, 0, [2.0, 0.9, 0.8]), 0.013, 12); const bubble = add(bub.geometry(), mat, false);
  const men = crew.map((c, i) => { const g = new THREE.Group(); g.position.set(...c.pos); g.rotation.y = c.yaw; const b = new THREE.Mesh(c.body, matCrew), h = new THREE.Mesh(c.head, mat); for (const o of [b, h]) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; } h.position.set(...c.neck); h.rotation.order = 'YXZ'; g.add(b, h); scene.add(g); return { g, b, h, c, yaw: 0, pitch: 0, ty: 0, tp: 0, next: 1 + i, look: 0, delay: 0.1 + i * 0.13 }; });
  const water = createWater(U, quality), fx = createFx(U); scene.add(water.mesh, fx.mesh);
  // --- state
  let t = 0, trauma = 0, blackout = 0, flick = 0, red = 0, redWanted = 0, yaw = 0, pitch = 0, first = true, steam = 0, hurt = 0, slosh = 0, wy = -0.2, first2 = true, sparkT = 0, scopeY = 0; const pen = { x: 0, z: 0, vx: 0, vz: 0 }, up = new THREE.Vector3(0, 1, 0), g3 = new THREE.Vector3(), v = new THREE.Vector3(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), size = new THREE.Vector2(), power = [1, 1, 1, 1, 1], offs = [], rn = Math.random;
  const shake = (s) => { s = clamp(s, 0, 1.5); if (s < 0.02) return; trauma = Math.max(trauma, Math.min(1, s)); pen.vx += (rn() - 0.5) * 7 * s; pen.vz += (rn() - 0.5) * 7 * s; slosh = Math.max(slosh, s); flick = Math.max(flick, s * 1.6); if (s > 0.12) for (const m of men) m.look = Math.max(m.look, 1.5 + s * 4 + rn());
    if (s > 0.25) fx.flakes((s * 60) | 0); if (s > 0.55) { blackout = Math.max(blackout, 0.18 + rn() * 0.5 * s); fx.sparks(0.86, 2.02, -1.75, (46 * s) | 0); if (rn() < 0.6) fx.sparks(-1.30, 1.55, -1.45, (30 * s) | 0); steam = Math.max(steam, 1.2 + s * 3.5); } };
  offs.push(bus.on('depthChargeExplode', (e) => { const d = e.distance ?? 200; shake(Math.pow(clamp(1 - d / 260), 2.2) * 1.15); }), bus.on('playerDamaged', (e) => { hurt = 1; shake(clamp(0.35 + (e.amount ?? 0.1) * 3, 0, 1.2)); }), bus.on('torpedoHit', () => shake(0.10)), bus.on('crush', () => { shake(0.16); }), bus.on('grounded', () => shake(0.6)), bus.on('rammed', () => shake(1)));
  const setL = (i, x, y, z, s, c, k, dx = 0, dy = 0, dz = 0, cos = -2) => { U.uLPos.value[i].set(x, y, z, s); U.uLCol.value[i].set(c[0] * k, c[1] * k, c[2] * k); U.uLDir.value[i].set(dx, dy, dz, cos); };
  const n1 = (x) => Math.sin(x) * 0.6 + Math.sin(x * 2.17 + 1.3) * 0.3 + Math.sin(x * 4.3 + 2.1) * 0.1;
  const target = (k, p, w) => { switch (k) { case 'depth': return depthAngle(p.depth); case 'rudder': return p.rudder * 80 * DEG; case 'telegraph': return telegraphAngle(p.telegraph); case 'trim': return clamp(-p.pitch / DEG * 5, -80, 80) * DEG; case 'planeF': return (90 - clamp(((p.orderedDepth ?? p.depth) - p.depth) * -3, -28, 28) * -2.3) * DEG; case 'planeA': return (90 - clamp(((p.orderedDepth ?? p.depth) - p.depth) * -1.8 - p.pitch / DEG, -28, 28) * -2.3) * DEG; case 'heading': return p.heading; case 'speed': return (-135 + 270 * clamp(Math.abs(p.speed) / 11)) * DEG; case 'battery': return (-135 + 270 * (0.35 + 0.4 * clamp(p.battery))) * DEG; case 'air': return (-135 + 270 * 0.85 * clamp(p.air)) * DEG; case 'clock': return (t / 3600 * 6.2832) % 6.2832 + 0.7; case 'clockH': return 0.92 + t / 43200 * 6.2832; default: return (-135 + 270 * (typeof k === 'number' ? k : 0)) * DEG; } };
  function update(dt, world, view) {
    dt = Math.min(dt, 0.1); t += dt; const p = world?.player || IDLE, al = world?.alert || 0, flood = clamp(p.flooding || 0), low = smoothstep(0.55, 0.1, p.hull ?? 1); U.uT.value = t;
    // --- gravity direction in room space: bow up tips things aft, starboard-down roll tips them to starboard
    const tp = p.pitch || 0, tr = p.roll || 0; up.set(-Math.sin(tr), Math.cos(tr) * Math.cos(tp), -Math.sin(tp)).normalize(); g3.copy(up).negate();
    // --- lights
    redWanted = al >= 2 || p.silent ? 1 : 0; if (first) red = redWanted; if (redWanted !== (red > 0.5 ? 1 : 0)) { red = redWanted; blackout = Math.max(blackout, 0.12); flick = Math.max(flick, 0.5); }
    blackout -= dt; flick = Math.max(0, flick - dt * 0.75); hurt = Math.max(0, hurt - dt * 0.4); const dead = blackout > 0 ? 0.02 : 1;
    for (let i = 0; i < 5; i++) { let q = 1 - 0.015 * n1(t * 9 + i * 7); const f = Math.max(flick, low * 0.35 * (n1(t * 0.7 + i * 3) > 0.45 ? 1 : 0)); if (f > 0.02) q *= n1(t * (19 + i * 3) + i * 5) > 0.75 - f * 1.1 ? 1 - f * 0.75 * rn() : 1; power[i] = damp(power[i], q * (i === 2 ? Math.max(dead, 0.3) : dead), q * dead > power[i] ? 16 : 34, dt); }
    const w = 1 - red, warm = WARM, c = red ? RED : WARM;
    red ? setL(0, -0.60, 2.02, -2.72, 0.09, RED, 6.5 * power[0]) : setL(0, 0.57, 2.06, -2.70, 0.09, warm, 4.2 * power[0]);
    setL(1, -1.36, 1.41, -0.12, 0.05, warm, (red ? 0.9 : 3.2) * power[1], 0.05, -1, 0.05, 0.30);
    setL(2, 0.12, 1.72, -5.1, 0.10, warm, (red ? 1.2 : 3.4) * power[2]);
    red ? setL(3, 1.0, 2.0, 0.55, 0.10, RED, 1.9 * power[3]) : setL(3, -0.12, 2.00, 1.95, 0.22, warm, 3.4 * power[3]);
    const em = (o, col2, k) => o.value.set(col2[0] * k, col2[1] * k, col2[2] * k); em(U.uLampA, [1, 0.62, 0.3], w * 24 * power[0] + 0.02); em(U.uLampB, RED, red * 15 * power[3] + 0.01); em(U.uLampC, [1, 0.62, 0.3], (red ? 7 : 14) * power[2]); em(U.uLampD, [1, 0.62, 0.3], (red ? 8 : 28) * power[1]);
    const amb = (red ? 0.9 : 1) * (power[0] + power[3]) * 0.5; U.uAmb.value.set(red ? 0.055 : 0.050, red ? 0.0035 : 0.036, red ? 0.003 : 0.026).multiplyScalar(amb); U.uAmb.value.x += 0.010; U.uAmb.value.y += 0.020; U.uAmb.value.z += 0.024; U.uEnvTint.value.set(c[0], c[1] * (red ? 1 : 1.25), c[2] * (red ? 1 : 1.5)).multiplyScalar(0.55 * amb + 0.01); U.uRadium.value = red ? 0.022 : 0.010; U.uHaze.value = 0.040 + 0.05 * clamp(steam) + 0.03 * hurt;
    // --- pendulum: the lamp chases gravity, damped, kicked by shocks
    const gx = Math.atan2(g3.x, -g3.y), gz = Math.atan2(g3.z, -g3.y), k = 9.81 / 0.36, sub = 4, h = dt / sub; for (let i = 0; i < sub; i++) { pen.vx += (-k * Math.sin(pen.x - gx) - pen.vx * 0.55 + n1(t * 1.1) * 0.22) * h; pen.vz += (-k * Math.sin(pen.z - gz) - pen.vz * 0.55 + n1(t * 0.9 + 4) * 0.16) * h; pen.x = clamp(pen.x + pen.vx * h, -1, 1); pen.z = clamp(pen.z + pen.vz * h, -1, 1); }
    v.set(Math.sin(pen.x), -Math.cos(pen.x) * Math.cos(pen.z), Math.sin(pen.z)).normalize(); lampB.quaternion.setFromUnitVectors(Y, U.uSpDir.value.copy(v).negate()); U.uSpDir.value.copy(v);
    spot.position.copy(PIV).addScaledVector(v, 0.335); spot.target.position.copy(PIV).addScaledVector(v, 2); U.uSpPos.value.copy(spot.position); const sk = (red ? 0 : 10.5) * power[4] + (red ? 5.0 * power[4] : 0); spot.color.setRGB(c[0], c[1], c[2]); spot.intensity = sk; U.uSpCol.value.set(c[0] * sk, c[1] * sk, c[2] * sk); if (red) U.uLampA.value.set(9 * power[4], 0.3 * power[4], 0.1 * power[4]);
    // --- instruments
    for (let i = 0; i < all.length; i++) { const n = all[i], T0 = target(n.kind, p, world) + (trauma > 0.02 ? (rn() - 0.5) * trauma * 0.35 : 0) + n1(t * 0.8 + i) * 0.004; if (first) n.a = T0; const d = n.kind === 'heading' ? wrapPi(T0 - n.a) : T0 - n.a; n.v += (d * 70 - n.v * 13) * Math.min(dt, 0.04); n.a += n.v * Math.min(dt, 0.04);
      const L = n.kind === 'clockH' ? n.r * 0.6 : n.r * 0.95, wd = n.kind === 'clockH' ? n.r * 1.2 : n.kind === 'depth' ? n.r * 0.8 : n.r; m1.makeRotationY(-n.a).setPosition(0, n.kind === 'clockH' ? 0.007 : 0.010, 0); m2.makeScale(wd, n.r, L); m1.premultiply(n.m).multiply(m2); needles.setMatrixAt(i, m1); } needles.instanceMatrix.needsUpdate = true;
    const dz = (p.orderedDepth ?? p.depth) - p.depth, wa = [clamp(dz * 0.25, -2.5, 2.5), clamp(dz * 0.15, -2, 2) + p.pitch * 6, p.rudder * 3.4]; WHEELS.forEach((q, i) => { q.a = damp(q.a ?? wa[i], wa[i] + n1(t * 0.6 + i * 9) * 0.06, 3, dt); m1.makeRotationX(Math.PI / 2).setPosition(...q.p); m2.makeRotationY(-q.a); wheels.setMatrixAt(i, m1.multiply(m2)); }); wheels.instanceMatrix.needsUpdate = true;
    const bx = clamp(tr * 0.9, -0.15, 0.15); bubble.position.set(damp(bubble.position.x, -bx, 4, dt), 1.850, ZF + 0.097);
    scopeY = first ? (p.scope || 0) : damp(scopeY, p.scope || 0, 5, dt); scope.position.y = -1.95 * (1 - scopeY);
    // --- crew
    U.uBreath.value = 0.5 + 0.5 * Math.sin(t * (al >= 2 ? 2.3 : 1.5)); for (const m of men) { m.look -= dt; const alarm = m.look > 0; m.next -= dt; if (m.next < 0) { m.next = 2 + rn() * 5; m.ty = (rn() - 0.5) * (m.c.officer ? 1.1 : 0.7); m.tp = m.c.officer ? (al >= 2 ? 0.42 + rn() * 0.2 : rn() * 0.18) : -0.05 + rn() * 0.2; } const sway = -pen.x * 0.05; m.yaw = damp(m.yaw, alarm ? m.ty * 0.4 : m.ty, alarm ? 6 : 2.2, dt); m.pitch = damp(m.pitch, alarm ? 0.50 : m.tp, alarm ? 7 : 2, dt); m.h.rotation.set(m.pitch, m.yaw, sway); m.g.rotation.z = -tr * 0.35 + trauma * trauma * 0.05 * n1(t * 17 + m.delay * 30); m.g.rotation.x = tp * 0.3 - (m.c.officer ? 0 : trauma * trauma * 0.06); }
    // --- water, leaks, steam
    slosh = Math.max(0, slosh - dt * 0.35); const lv = flood > 0.004 ? -0.05 + 0.95 * Math.pow(flood, 0.85) : -0.22; wy = first ? lv : damp(wy, lv, 0.8, dt); water.mesh.visible = wy > -0.045; water.mesh.position.set(0, wy + Math.sin(t * 1.7) * 0.012 * slosh, 0); water.mesh.quaternion.setFromUnitVectors(Y, up); water.u.uSlosh.value = slosh; U.uUp.value.copy(up); U.uWaterY.value = wy > -0.045 ? wy : -1; U.uWet.value = 0.22 + 0.5 * clamp(flood * 2 + low * 0.5 + p.depth / 600);
    LEAKS.forEach((l, i) => { const a = clamp((flood - l.at) * 4 + (low > 0.3 && i < 2 ? low * 0.6 : 0) + (hurt > 0.2 && i === 0 ? 0.6 : 0)); water.u.uLeak.value[i].set(l.o[0] + l.d[0] * 0.9, l.o[2] + l.d[2] * 0.9, a); if (a > 0.02) { const n = a * 420 * dt; for (let q = Math.floor(n + rn()); q > 0; q--) fx.spray(l.o, l.d, 1.5 + a * 2.2); if (rn() < a * 9 * dt) fx.steam(l.o, l.d, 1.0, 0.16 * a); } });
    if (rn() < dt * (1.6 + U.uWet.value * 5)) fx.spawn(2, rn() * 2.4 - 1.2, 2.25, -2.7 + rn() * 3, 0, 0, 0, 1.4, 0.0024);
    steam = Math.max(0, steam - dt); if (steam > 0) for (const [i, s] of STEAM.entries()) if ((i === 0 || steam > i) && rn() < 42 * dt) fx.steam(s.o, s.d, 2.6, 0.42 * clamp(steam)); 
    if (low > 0.2 && (sparkT -= dt) < 0) { sparkT = 1.5 + rn() * 6; fx.sparks(-1.30, 1.55, -1.45, 14); flick = Math.max(flick, 0.5); }
    fx.update(dt, t, g3, wy);
    // --- captain's head
    let rel = view ? wrapPi((view.bearing || 0) - (p.heading || 0)) : 0; if (Math.abs(rel) > 2.45 && Math.sign(rel) !== Math.sign(yaw) && Math.abs(yaw) > 0.5) rel = Math.sign(yaw) * YAW_MAX; const ar = Math.abs(rel), kn = 1.35; if (ar > kn) rel = Math.sign(rel) * (kn + (YAW_MAX - kn) * (1 - Math.exp(-(ar - kn) / (YAW_MAX - kn)))); const pv = clamp(view?.pitch || 0, -0.75, 0.75);
    yaw = first ? rel : damp(yaw, rel, 14, dt); pitch = first ? pv : damp(pitch, pv, 14, dt); trauma = Math.max(0, trauma - dt * 0.85); const s2 = trauma * trauma, j = (a) => n1(t * 31 + a) + 0.5 * n1(t * 57 + a * 2.1), cy = Math.cos(yaw), sy = Math.sin(yaw);
    camera.position.set(EYE[0] + n1(t * 0.43) * 0.016 + sy * 0.10 + j(1) * s2 * 0.045, EYE[1] + n1(t * 0.61 + 3) * 0.010 + j(5) * s2 * 0.05, EYE[2] + n1(t * 0.37 + 7) * 0.014 + j(9) * s2 * 0.03);
    const tiltP = tp * cy + tr * sy, tiltR = tr * cy - tp * sy; camera.rotation.set(pitch + 0.028 + n1(t * 0.52 + 2) * 0.006 - tiltP * 0.55 + j(3) * s2 * 0.045, -yaw + n1(t * 0.41 + 5) * 0.008 + j(7) * s2 * 0.035, tiltR * 0.75 + n1(t * 0.35) * 0.006 + j(11) * s2 * 0.05);
    const tgt = renderer.getSize(size); camera.aspect = tgt.x / Math.max(1, tgt.y); camera.fov = clamp(56 / clamp(view?.zoom || 1, 1, 2.5), 20, 60); camera.updateProjectionMatrix(); first = false;
  }
  update(0.001, null, null); first = true;

  return { scene, camera, update, shake, exposure: 1.5, lights: () => power.slice(), dispose() { offs.forEach((f) => f?.()); water.dispose(); fx.dispose(); scene.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }); mat.dispose(); matCrew.dispose(); noise.dispose(); atlas.dispose(); vox.dispose(); envRT.dispose(); spot.shadow.map?.dispose(); } };
}
