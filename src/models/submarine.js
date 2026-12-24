// Player submarine: hull, tower, gun, running gear, crew, spray. See ./sub/*.js. Bow = -z, starboard = +x, origin amidships at the surfaced waterline.
import * as THREE from 'three';
import { SUB } from '../core/constants.js';
import { applyEnv } from '../core/env.js';
import { clamp, damp, lerp, smoothstep, approach } from '../core/math.js';
import { Geo, palette } from './sub/geo.js';
import { createHullMaterial, noiseTextures, bakeAO, STATIONS } from './sub/material.js';
import { hullShape, buildHull } from './sub/hull.js';
import { TOWERS } from './sub/tower.js';
import { GUNS, GUN_EYE, buildGun } from './sub/gun.js';
import { FLAK_EYE, TRUNNION, MUZZLE, buildFlak, createHeat } from './sub/flak.js';
import { createLookouts } from './sub/lookouts.js';
import { createSpray } from './sub/spray.js';
import { markingTexture, markingGeometry } from './sub/decals.js';
import * as P from './sub/parts.js';

const LAYOUT = { type7: { gunZ: -8.9, seed: 3 }, gato: { gunZ: -10.6, seed: 5 }, uclass: { gunZ: -8.4, seed: 8 } };

function deckFittings(g, H, m, boat, L, T) {
  const d = (z) => H.deck(z), half = H.half, Y = (z) => d(z).y + 0.05, put = (x, z, fn) => fn(x, Y(z), z);
  g.at(0, Y(L.gunZ) - 0.02, L.gunZ, () => g.cyl(0.95, 0.05, m.paint, 48, 0.01)); // steel gun seat
  // hatches, ready-use lockers, raft containers
  const fore = boat === 'gato' ? [[0, -16], [0.0, -30]] : boat === 'type7' ? [[0, -16.5]] : [[0, -13]], aft = boat === 'gato' ? [[0, 17], [0, 30]] : boat === 'type7' ? [[0, 13], [0, 22]] : [[0, 12]];
  for (const [x, z] of [...fore, ...aft]) put(x, z, (X, y, Z) => P.hatch(g, X, y - 0.02, Z, m, 0.38));
  if (boat === 'type7') { for (const z of [-21.6, -20.6, -19.6, -18.7]) put(0, z, (x, y, Z) => P.lifeRaftLid(g, x, y - 0.02, Z, m, 0.33)); 
    put(0, -26.4, (x, y, z) => { g.at(x, y, z, () => { g.cyl(0.09, 0.42, m.paint, 18); g.box(0, 0.5, 0, 0.95, 0.15, 0.13, m.paint, 0.04); }); }); // hydrophone head
    put(0.55, -11.2, (x, y, z) => g.box(x, y + 0.13, z, 0.42, 0.28, 0.95, m.paint, 0.02)); }
  if (boat !== 'type7') { put(0, half * -0.62, (x, y, z) => { g.at(x, y, z, () => { g.cyl(0.12, 0.45, m.paint, 18); g.at(0, 0.45, 0, () => g.sphere(0.17, m.paint, 18)); }); }); }
  put(0, -half * 0.86, (x, y, z) => g.at(x, y - 0.02, z, () => g.lathe([[0.2, 0], [0.2, 0.05], [0.13, 0.09], [0.11, 0.24], [0.16, 0.31, 0.8], [0.16, 0.36, 1], [0.1, 0.38], [0, 0.385]], 24, m.paint))); // capstan
  for (const z of [-0.8, -0.55, -0.32, 0.36, 0.6, 0.82].map((k) => k * half)) for (const s of [-1, 1]) if (d(z).w > 0.5) put(s * (d(z).w - 0.22), z, (x, y, Z) => P.bollards(g, x, y - 0.03, Z, m, 0.075));
  for (const z of [-0.68, -0.43, 0.48, 0.7].map((k) => k * half)) for (const s of [-1, 1]) put(s * (d(z).w - 0.16), z, (x, y, Z) => P.cleat(g, x, y - 0.03, Z, m));
  // flush steel lids and margin plates that break up the planking
  let r = L.seed; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647; r *= 7919; for (let z = -half * 0.8; z < half * 0.8; z += 2.3 + rnd() * 2) { if (z > T.front - 0.8 && z < T.aft + 0.5) continue; if (Math.abs(z - L.gunZ) < 1.4) continue; const w = d(z).w, x = (rnd() - 0.5) * (w - 0.5) * 1.6; g.box(x, Y(z) - 0.012, z, 0.34 + rnd() * 0.35, 0.035, 0.4 + rnd() * 0.5, m.paint, 0.006); }
  // bullnose and jackstaff at the stem, stern light, jumping wires with insulators
  const b = d(-half); g.at(0, b.y, -half + 0.25, () => { g.torus(0.15, 0.05, m.paint, 24, 10); }, 0, Math.PI / 2 - 0.1); g.rod([0, b.y, -half + 0.5], [0, b.y + (boat === 'gato' ? 0.9 : 0.62), -half + 0.62], 0.03, m.paint, 10); g.rod([0, b.y, -half + 1.4], [0, b.y + 0.6, -half + 0.62], 0.024, m.paint, 8);
  const F = [0, b.y + (boat === 'gato' ? 0.9 : 0.62), -half + 0.62], w = T.wireF, A = T.wireA, s = d(half * 0.93);
  if (w) for (const q of w[0] ? [-1, 1] : [1]) { P.insulatorWire(g, F, [w[0] * q, w[1], w[2]], 0.012, m, [0.05, 0.93]); g.box(w[0] * q, w[1] - 0.03, w[2] + 0.05, 0.08, 0.14, 0.16, m.paint, 0.02); }
  for (const q of A[0] ? [-1, 1] : [1]) P.insulatorWire(g, [A[0] * q, A[1], A[2]], [0, s.y + 0.35, half * 0.93], 0.013, m, [0.05, 0.94]); g.at(0, s.y, half * 0.93, () => g.cyl(0.035, 0.38, m.paint, 10));
  g.at(0, d(half * 0.96).y, half * 0.96, () => { g.cyl(0.03, 0.5, m.paint, 10); g.at(0, 0.5, 0, () => g.cyl(0.05, 0.1, m.glass, 12)); });
  // antenna wire strops on the tower, hand lines along the foredeck
  if (boat !== 'uclass') { const st = []; for (let z = T.front - 6.5; z > -half * 0.55; z -= 2.6) st.push(z); for (const q of [-1, 1]) for (const z of st) { const x = q * (d(z).w - 0.1); g.rod([x, Y(z) - 0.03, z], [x, Y(z) + 0.13, z], 0.016, m.paint, 8); } }
  // anchor recess and torpedo tube shutters are painted on by plates
  for (const q of [-1, 1]) { const z = -half * 0.8, p = H.point(z, 0.78); g.at(q * (p[0] + 0.01), p[1], z, () => { g.box(0, 0, 0, 0.05, 0.5, 0.9, m.paint, 0.02); if (q > 0) { g.rod([0.04, 0.12, -0.2], [0.04, 0.12, 0.45], 0.045, m.gunmetal, 10); g.pipe([[0.05, -0.12, -0.3], [0.06, 0.1, -0.34], [0.05, 0.32, -0.3]], 0.05, m.gunmetal, 10, 4); } }); }
}
function propeller(g, m, R, hand = 1) { // axis z, four blades with a raked, twisted section that has a real thickness
  g.push().rx(Math.PI / 2); g.lathe([[0, -0.26], [0.1, -0.26], [0.15, -0.2, 0.6], [0.16, 0], [0.14, 0.16], [0.08, 0.32], [0, 0.42]], 28, m.brass); g.pop();
  for (let k = 0; k < 4; k++) { g.push().rz(k / 4 * Math.PI * 2); g.surf(14, 18, (u, v) => { const r = 0.1 + u * (R - 0.1), c = 0.36 * Math.sin(Math.PI * Math.pow(u * 0.95 + 0.05, 0.8)) + 0.012, t = 1.2 - 0.82 * u, a = v * Math.PI * 2, s = Math.cos(a) * c + 0.14 * u * u, h = Math.sin(a) * 0.028 * (1 - 0.75 * u) * (1 + 0.4 * Math.cos(a)); return [hand * (s * Math.cos(t) - h * Math.sin(t)), r, s * Math.sin(t) + h * Math.cos(t) + 0.08 * u, 0.25 + 0.5 * (u > 0.93), r, s]; }, m.brass); g.pop(); }
}
/** shaft tubes, A-brackets and the rail that keeps lines out of the screws */
function shafting(g, H, m, sx, py, pz, R) {
  for (const s of [-1, 1]) { const z0 = pz - R * 7.5, x0 = Math.min(sx * 0.82, H.point(z0, 0.3)[0] * 0.9); g.rod([s * x0, py + 0.28, z0], [s * sx, py, pz - 0.2], 0.1, m.hull, 16); g.at(s * sx, py, pz - 0.62, () => { g.push().rx(Math.PI / 2); g.lathe([[0.1, 0], [0.17, 0.03, 0.4], [0.18, 0.36, 0.4], [0.16, 0.42]], 20, m.hull); g.pop(); });
    for (const [y, x] of [[py + 1.5, 0.35], [py + 0.55, 0.05]]) { const a = [s * sx, py, pz - 0.42], b = [s * x, y, pz - 0.75]; g.rod(a, b, 0.055, m.hull, 10); g.rod([a[0], a[1], a[2] + 0.1], [b[0], b[1], b[2] + 0.12], 0.045, m.hull, 10); }
    const w = H.point(pz - R * 2.4, 0.55)[0]; g.pipe([[s * w, py + 0.9, pz - R * 2.4], [s * (sx + R * 0.95), py + 0.72, pz - R], [s * (sx + R * 1.12), py + 0.62, pz + R * 0.2], [s * (sx + R * 0.7), py + 0.62, pz + R * 1.2]], 0.045, m.hull, 10, 6); }
}
const foil = (g, m, w, h, c) => g.surf(10, 20, (u, v) => { const a = v * Math.PI * 2, y = (u - 0.5) * h, k = 1 - 0.25 * Math.pow(Math.abs(u * 2 - 1), 4), t = u === 0 || u === 1 ? 0 : 1; return [Math.sin(a) * w * (1 - 0.5 * (0.5 - 0.5 * Math.cos(a))) * t, y, (0.5 - 0.5 * Math.cos(a) - 0.25) * c * k, 0, y, a]; }, m);

/** opts (optional): { emblem:'bull'|'horseshoe'|'swordfish'|null, number:string|null, lookouts:boolean } */
export function createSubmarine(boat = 'type7', ctx, opts = {}) {
  const { env, waves } = ctx, m = palette(boat), H = hullShape(boat), L = LAYOUT[boat], G = GUNS[boat], half = H.half, group = new THREE.Group(); group.name = `sub-${boat}`; group.rotation.order = 'YXZ';
  // ---- static body
  const body = new Geo(); buildHull(body, H, m); const T = TOWERS[boat](body, m); deckFittings(body, H, m, boat, L, T);
  const sx = boat === 'gato' ? 1.75 : 1.05, pz = half * 0.86, py = boat === 'gato' ? -3.1 : -2.75; shafting(body, H, m, sx, py, pz, boat === 'gato' ? 1.2 : 0.82);
  const ao = bakeAO([body], [-3.4, 0.6, -14], [3.4, boat === 'gato' ? 11 : 7.6, 13], 0.2), nz = noiseTextures();
  const U = { uNa: { value: nz.a }, uNb: { value: nz.b }, uAo: { value: ao.texture }, uAoMin: { value: ao.min }, uAoSize: { value: ao.size }, uBoatInv: { value: new THREE.Matrix4() }, uBoatRot: { value: new THREE.Matrix3() }, uWetLine: { value: 1.2 }, uDrain: { value: 0 }, uWash: { value: new Float32Array(STATIONS) }, uHullZ: { value: new THREE.Vector2(-half, half) },
    uSlot: { value: new THREE.Vector4(...H.slot) }, uSlot2: { value: new THREE.Vector4(...H.slot2) }, uDeckP: { value: new THREE.Vector3(...H.deckP) }, uGlowPos: { value: new THREE.Vector3(...T.glow) }, uGlowCol: { value: new THREE.Vector3() } };
  const mat = createHullMaterial(env, U), geos = [], mk = (g, parent, shadow = true) => { const q = g.build(); geos.push(q); const o = new THREE.Mesh(q, mat); o.castShadow = shadow; o.receiveShadow = true; o.frustumCulled = false; parent.add(o); return o; };
  mk(body, group);
  // ---- deck gun
  const yaw = new THREE.Group(), cradle = new THREE.Group(), slide = new THREE.Group(); { const a = new Geo(), b = new Geo(), c = new Geo(); buildGun(a, b, c, G, m); yaw.position.set(0, H.deck(L.gunZ).y + 0.07, L.gunZ); cradle.position.y = G.h; mk(a, yaw); mk(b, cradle); mk(c, slide); cradle.add(slide); yaw.add(cradle); group.add(yaw); }
  // ---- flak gun behind the tower: yaw, pitch, a drum that comes off, and recoil
  const fYaw = new THREE.Group(), fPitch = new THREE.Group(), fDrum = new THREE.Group(), fSlide = new THREE.Group(), heat = createHeat(env); { const a = new Geo(), b = new Geo(), c = new Geo(), d = new Geo(); buildFlak(a, b, c, d, m, T.flak); fYaw.position.set(...T.flak.at); fYaw.rotation.y = Math.PI; fPitch.position.y = TRUNNION; mk(a, fYaw); mk(b, fPitch); mk(c, fDrum); mk(d, fSlide); fSlide.add(heat.group); fPitch.add(fDrum, fSlide); fYaw.add(fPitch); group.add(fYaw); }
  // ---- attack periscope
  const mast = new THREE.Group(); { const a = new Geo(), len = SUB.scopeTopY - T.mastDown + 1.2; P.periscope(a, m, len, boat === 'uclass' ? 0.08 : 0.085, true); mk(a, mast); mast.position.set(0, T.mastDown, T.mast[1]); group.add(mast); }
  // ---- propellers, rudders, planes
  const props = [-1, 1].map((s) => { const a = new Geo(); propeller(a, m, boat === 'gato' ? 1.2 : 0.82, s); const o = new THREE.Group(); o.position.set(s * sx, py, pz); mk(a, o, false); group.add(o); return o; });
  const rudder = new THREE.Group(); { const a = new Geo(); if (boat === 'type7') for (const s of [-1, 1]) a.at(s * 1.0, 0, 0, () => foil(a, m.hull, 0.09, 1.9, 1.5)); else foil(a, m.hull, 0.12, 2.6, 1.7); rudder.position.set(0, py + 0.1, pz + (boat === 'gato' ? 1.6 : 1.1)); mk(a, rudder, false); group.add(rudder); }
  const planes = [[-half * 0.8, boat === 'uclass' ? 0.3 : -1.9, H.point(-half * 0.8, 0.45)[0] + 0.75], [pz + 0.6, py, sx + 0.55]].map(([z, y, x], i) => { const a = new Geo(); for (const s of [-1, 1]) a.at(s * x, 0, 0, () => foil(a, m.hull, 0.1, 1.9, 1.3), 0, 0, Math.PI / 2); a.rod([-x, 0, 0], [x, 0, 0], 0.08, m.hull, 10); const o = new THREE.Group(); o.position.set(0, y, z); mk(a, o, false); group.add(o); return o; });
  // ---- crew
  const lid = new THREE.Group(); { const a = new Geo(); P.hatchLid(a, m, T.lid[2]); lid.position.set(0, T.lid[0], T.lid[1]); mk(a, lid); group.add(lid); }
  const home = new THREE.Vector3(...T.eye), crewMat = opts.lookouts === false ? null : createHullMaterial(env, U, true), crew = crewMat && createLookouts({ boat, material: crewMat, lid, ctx, eye: home.clone(), parent: group });
  // ---- markings
  const emblem = opts.emblem === undefined ? (boat === 'type7' ? 'bull' : null) : opts.emblem, extra = [];
  const mark = (kind, area) => { if (!kind || !area) return; const t = markingTexture(kind), q = markingGeometry(T.O, area, ['bull', 'swordfish', 'horseshoe'].includes(kind)), a = applyEnv(new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), env, { key: 'submark', uniforms: { uNa: U.uNa }, fragmentHead: 'uniform sampler2D uNa;', onShader(sh) { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n { vec4 n=texture2D(uNa,vMapUv*.31), f=texture2D(uNa,vMapUv*1.9); diffuseColor.a*=smoothstep(.72,.6,n.r*.5+f.r*.45)*(1.-.7*smoothstep(.3,.55,texture2D(uNa,vMapUv*2.7).b))*.85; diffuseColor.rgb*=.55+.35*f.g; }'); } }); const o = new THREE.Mesh(q, a); o.receiveShadow = true; o.renderOrder = 1; group.add(o); extra.push(t, q, a); };
  mark(emblem, T.emblem); mark(opts.number, T.number || (T.emblem && { ...T.emblem, s0: 0.62, s1: 0.75, y0: 3, y1: 3.9 }));
  // ---- spray lives in world space next to the boat
  const spray = createSpray(ctx, ctx.quality === 'low' ? 160 : 420), root = group; group.add(spray.mesh); // the spray shader ignores the model matrix

  const anchors = {}, anchor = (n, p, x, y, z) => { const o = new THREE.Object3D(); o.position.set(x, y, z); p.add(o); anchors[n] = o; return o; };
  anchor('bridgeEye', group, ...T.eye); anchor('gunEye', cradle, ...GUN_EYE); anchor('gunMuzzle', slide, 0, 0, -G.L - 0.05); anchor('flakEye', fPitch, ...FLAK_EYE); anchor('flakMuzzle', fSlide, 0, 0, -MUZZLE - 0.03); anchor('scopeEye', group, 0, T.mastDown, T.mast[1] - 0.12);
  anchor('bow', group, 0, H.deck(-half).y, -half); anchor('stern', group, 0, H.deck(half).y, half); anchor('exhaust', group, ...T.exhaust); anchor('tubesBow', group, 0, -2.6, -half * 0.93); anchor('tubesStern', group, 0, -1.9, half * 0.95);

  // ---- state
  let mode = 'bridge', fRec = 0, fHeat = 0, rec = 0, recV = 0, scope = 0, rud = 0, drain = 0, wet = 1.9, lastDepth = null, spin = 0, t = 0, acc = 0, prevBow = 0, ready = false, bowV = 0, wasHigh = false; const jolt = { r: 0, rv: 0, y: 0, yv: 0, p: 0, pv: 0 }; const pose = { y: 0, pitch: 0, roll: 0 }, v = new THREE.Vector3(), w = new THREE.Vector3(), inv = new THREE.Matrix4(), wash = U.uWash.value, q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e1 = new THREE.Euler(0, 0, 0, 'YXZ');
  const local = (x, y, z, out) => out.set(x, y, z).applyMatrix4(group.matrixWorld);
  /** world and view: the men on the bridge look at the real contacts */
  function update(dt, p, world, view) {
    t += dt; const depth = p.depth || 0, gale = smoothstep(2.6, 4, waves.hs), f = Math.max(1 - smoothstep(0, 12, depth), gale * Math.exp(-depth * 0.045)), h = waves.hullPose(p.x, p.z, p.heading, half * 2, SUB.beam);
    if (!ready || dt > 0.5) Object.assign(pose, h); else { const k = 1 - Math.exp(-dt * (3 - 1.9 * gale)); pose.y += (h.y - pose.y) * k; pose.pitch += (h.pitch - pose.pitch) * k; pose.roll += (h.roll - pose.roll) * k; }
    group.position.set(p.x, -depth + pose.y * f, p.z); group.rotation.set(pose.pitch * f + (p.pitch || 0), -p.heading, -(pose.roll * f * (1 + gale) + (p.roll || 0)) - Math.sin(t * 0.9) * 0.004 * f);
    for (let k = 0, n = Math.min(8, Math.ceil(dt / 0.016)), e = Math.min(dt / (n || 1), 0.016); k < n; k++) { jolt.rv += (-jolt.r * 7 - jolt.rv * 1.5) * e; jolt.r += jolt.rv * e; jolt.yv += (-jolt.y * 9 - jolt.yv * 3.2) * e; jolt.y += jolt.yv * e; jolt.pv += (-jolt.p * 6 - jolt.pv * 1.9) * e; jolt.p += jolt.pv * e; }
    group.position.y += jolt.y; group.rotation.z += jolt.r; group.rotation.x += jolt.p;
    // moving parts
    const gun = p.gun || {}; yaw.rotation.y = -(gun.yaw || 0); cradle.rotation.x = gun.pitch || 0; for (let k = 0, n = Math.min(12, Math.ceil(dt / 0.012)), e = Math.min(dt / (n || 1), 0.012); k < n; k++) { recV += (-rec * 130 - recV * 17) * e; rec = clamp(rec + recV * e, -0.02, 0.5); } slide.position.z = rec;
    const fk = p.flak, change = fk ? fk.reload ?? 1 : 1; if (fk) { fYaw.rotation.y = -(fk.yaw || 0); fPitch.rotation.x = fk.pitch || 0; if (mode === 'flak') { q1.copy(group.quaternion).multiply(fYaw.quaternion).invert(); fPitch.quaternion.copy(q1.multiply(q2.setFromEuler(e1.set(fk.pitch || 0, -(p.heading + (fk.yaw || 0)), 0)))); } }
    fRec *= Math.exp(-dt * 19); fHeat = Math.max(0, fHeat - dt * (depth > 1 ? 1 : 0.075)); fSlide.position.z = fRec * 0.055; heat.set(fHeat, Math.sin(p.heading) * (p.speed || 0), -Math.cos(p.heading) * (p.speed || 0));
    { const off = change < 1 ? smoothstep(0, 0.22, change) * (1 - smoothstep(0.62, 0.92, change)) : 0; fDrum.position.set(-0.5 * off, 0.26 * Math.sin(off * Math.PI / 2) - 0.75 * off * off, 0.18 * off); fDrum.rotation.z = off * 0.9; fDrum.visible = !fk || change < 1 ? off < 0.97 : fk.drum > 0 || fk.rounds > 0; }
    scope = p.scope || 0; const top = lerp(T.mastDown, SUB.scopeTopY, scope); mast.position.y = top; anchors.scopeEye.position.y = top; anchors.scopeEye.position.x = 0;
    rud = damp(rud, p.rudder || 0, 2.5, dt); rudder.rotation.y = -rud * 0.6; const sp = p.speed || 0; spin += sp * dt * 2.1; props[0].rotation.z = spin; props[1].rotation.z = -spin; const dv = clamp((p.vy || 0) * 0.5, -0.45, 0.45); planes[0].rotation.x = dv; planes[1].rotation.x = -dv;
    crew?.update(dt, p, world, view, group.quaternion); if (crew && mode === 'bridge') crew.captainEye(anchors.bridgeEye.position, home, dt);
    root.updateMatrixWorld(true); U.uBoatInv.value.copy(inv.copy(group.matrixWorld).invert()); U.uBoatRot.value.setFromMatrix4(group.matrixWorld);
    // wetness: high-water mark drains down after surfacing
    const seaL = -group.position.y; if (lastDepth === null) { lastDepth = depth; } if (depth > 2) wasHigh = true; if (wasHigh && depth < 1.0) { wasHigh = false; drain = 1; } if (depth > 1.2) drain = Math.max(drain, 0.6 * (1 - smoothstep(6, 9, depth))); drain = Math.max(0, drain - dt / 14); lastDepth = depth;
    wet = Math.max(1.9, seaL + 0.3, wet - dt * (wet > 1.9 ? 0.075 : 0)); U.uWetLine.value = wet; U.uDrain.value = drain;
    const night = env.uniforms.uNight.value; U.uGlowCol.value.set(0.5, 0.11, 0.035).multiplyScalar(depth < 0.8 ? 0.03 + 0.16 * night : 0);
    // sea over the deck, spray
    if (depth < 4 && dt > 0) { for (let i = 0; i < STATIONS; i++) { const z = lerp(-half, half, i / (STATIONS - 1)), d = H.deck(clamp(z, -half + 0.5, half - 0.5)); local(0, d.y, z, v); const over = waves.heightAt(v.x, v.z) - v.y; wash[i] = Math.max(over > -0.25 ? smoothstep(-0.25, 0.15, over) : 0, wash[i] - dt / 9); }
      local(0, H.deck(-half).y, -half + 0.8, v); const sea = waves.heightAt(v.x, v.z), rel = v.y - sea, bv = ready ? (prevBow - rel) / dt : 0; prevBow = rel; bowV = damp(bowV, clamp(bv, -6, 6), 8, dt); const fwd = Math.max(0, sp), sh = Math.sin(p.heading), ch = Math.cos(p.heading), fx = sh * sp, fz = -ch * sp;
      if (fwd > 1) { const fb = H.deck(-half).y, plunge = Math.max(0, bowV - 0.5) * smoothstep(fb + 1.2, fb * 0.35, rel) * (0.4 + fwd * 0.1), base = (fwd - 2) * 0.05 * smoothstep(fb + 0.8, fb * 0.6, rel); acc += dt * Math.min(170, plunge * 75 + Math.max(0, base) * 45);
        while (acc > 1) { acc--; const s = Math.random() < 0.5 ? -1 : 1, z = -half + 0.6 + Math.random() * Math.random() * 7, d = H.point(clamp(z, -half + 0.1, half), 0.86); local(s * (d[0] + 0.1), Math.max(-group.position.y + 0.1, d[1] - Math.random() * 0.8), z, w); w.y = Math.max(waves.heightAt(w.x, w.z), Math.min(w.y, sea + 1.4)); const k = 0.6 + Math.random() * 0.8, out = s * (1.2 + plunge * 1.4) * k, up = (1.6 + plunge * 3.4 + fwd * 0.12) * k; spray.emit(w.x, w.y, w.z, fx * 0.62 + ch * out, up, fz * 0.62 + sh * out, 0.35 + Math.random() * 0.6, 0.7 + Math.random() * 0.9, 1.1 + plunge * 0.5, 0.22, 0.26 + 0.5 * Math.min(1, plunge)); } } else acc = 0;
      if (drain > 0.05 && depth < 3) { const n = drain * 130 * dt + Math.random(); for (let i = 1; i < n; i++) { const s = Math.random() < 0.5 ? -1 : 1, twr = Math.random() < 0.25, z = twr ? lerp(T.front, T.aft, Math.random()) : lerp(-half * 0.8, half * 0.8, Math.random()), d = H.deck(z), row = H.slot; const x = twr ? 1.25 : H.point(z, 0.93)[0], y = twr ? 1.9 : d.y - row[2] + 0.02; local(s * (x + 0.05), y, z, w); if (w.y < waves.heightAt(w.x, w.z)) continue; const o = s * (0.7 + Math.random()); spray.emit(w.x, w.y, w.z, fx + ch * o, 0.1, fz + sh * o, 0.13 + Math.random() * 0.12, 0.65, 0.35, 0.55, 0.6 * drain); } }
    } else { acc = 0; for (let i = 0; i < STATIONS; i++) wash[i] = depth >= 4 ? 1 : wash[i]; }
    spray.update(dt, 0, 0); ready = true;
  }
  function setView(q) { mode = q; crew?.setMode(q); group.visible = q !== 'control'; mast.visible = q !== 'periscope'; }
  return { group, anchors, update, setView, crew, recoil() { recV = 6.5; },
    /** the shot replay puts her where she was; the next update() takes her back */
    place(at, rot) { group.position.copy(at); group.rotation.set(rot.x, rot.y, rot.z); crew.visible = at.y > -0.6; root.updateMatrixWorld(true); U.uBoatInv.value.copy(group.matrixWorld).invert(); U.uBoatRot.value.setFromMatrix4(group.matrixWorld); },
    /** a near explosion throws the whole boat: side it came from (1 = starboard), above or below, strength 0..1 */
    knock(side, dy, k, fwd = 0) { jolt.rv += side * k * 0.32; jolt.yv -= dy * k * 2.2; jolt.pv += -dy * fwd * k * 0.12; },
    flakRecoil() { fRec = 1; fHeat = Math.min(1, fHeat + 0.017); }, layout: { gunZ: L.gunZ, deckGunY: yaw.position.y + G.h, muzzle: G.L, length: half * 2, bridge: [T.front, T.aft] },
    dispose() { geos.forEach((g) => g.dispose()); mat.dispose(); crew?.dispose(); crewMat?.dispose(); heat.dispose(); ao.texture.dispose(); extra.forEach((e) => e.dispose()); spray.dispose(); root.removeFromParent(); } };
}
