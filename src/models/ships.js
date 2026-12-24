// Enemy ships: createShip(type, nation, ctx, opts) -> { group, update(dt, shipState|null), dispose() }
import * as THREE from 'three';
import { SHIP_TYPES } from '../core/shipdata.js';
import { clamp, damp, lerp, smoothstep, wrapPi, approach } from '../core/math.js';
import { Kit } from './ships/kit.js';
import { makeShipMaterial, makeShipDepth, makeLineMaterial, shipUniforms } from './shipmaterial.js';
import { carrier, battleship } from './ships/capital.js';
import { cargo, cargoLarge, tanker, liner } from './ships/merchants.js';
import { destroyer, corvette, patrol } from './ships/escorts.js';
import { partsOf } from '../sim/structure.js';
const BUILD = { carrier, battleship, liner, tanker, cargo, cargo_large: cargoLarge, destroyer, corvette, patrol };
const WAR = { carrier: 1, battleship: 1, destroyer: 1, corvette: 1, patrol: 1 };
const FLAG = { uk: 0, jp: 1, it: 2, us: 3 };
const hash = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return ((h >>> 0) % 9973) / 9973; };
/** paint schemes, linear albedo */
function palette(type, nation) {
  const wood = [0.20, 0.145, 0.09], black = [0.012, 0.012, 0.013]; let P;
  if (WAR[type]) {
    const g = nation === 'jp' ? [0.125, 0.14, 0.15] : nation === 'it' ? [0.33, 0.35, 0.35] : nation === 'us' ? [0.13, 0.16, 0.20] : type === 'battleship' ? [0.105, 0.118, 0.13] : [0.30, 0.33, 0.34];
    P = { hull: g, up: g, deck: nation === 'it' ? [0.15, 0.155, 0.15] : [g[0] * 0.55, g[1] * 0.56, g[2] * 0.56], funnel: g, mast: g, dark: [g[0] * 0.6, g[1] * 0.6, g[2] * 0.6], wood: [0.19, 0.145, 0.10], black, flight: [0.17, 0.125, 0.085], boat: [g[0] * 1.15, g[1] * 1.15, g[2] * 1.15] };
    if (nation === 'jp' && (type === 'destroyer')) P.lino = [0.115, 0.045, 0.028];
  } else if (type === 'liner') P = { hull: [0.10, 0.115, 0.125], up: [0.36, 0.37, 0.36], deck: [0.12, 0.12, 0.115], funnel: [0.30, 0.31, 0.30], mast: [0.26, 0.23, 0.17], dark: [0.14, 0.14, 0.14], wood, black, boat: [0.5, 0.5, 0.48] };
  else if (nation === 'jp') P = { hull: [0.075, 0.082, 0.085], up: [0.20, 0.215, 0.21], deck: [0.11, 0.075, 0.055], funnel: [0.09, 0.095, 0.095], mast: [0.19, 0.16, 0.10], dark: [0.07, 0.07, 0.07], wood, black, band: [0.30, 0.29, 0.26], boat: [0.4, 0.4, 0.37] };
  else P = { hull: type === 'cargo' ? [0.028, 0.029, 0.031] : [0.17, 0.185, 0.195], up: type === 'cargo' ? [0.30, 0.255, 0.18] : [0.25, 0.265, 0.27], deck: [0.10, 0.065, 0.05], funnel: type === 'cargo' ? [0.03, 0.03, 0.03] : [0.17, 0.185, 0.195], mast: [0.26, 0.20, 0.12], dark: [0.06, 0.06, 0.06], wood, black, band: type === 'cargo' ? [0.33, 0.05, 0.035] : null, boat: [0.5, 0.5, 0.48] };
  return P;
}
/** camouflage: [style, colourA, colourB] */
function camouflage(type, nation, seed) {
  if (nation === 'uk' && (type === 'corvette' || (type === 'destroyer' && seed > 0.3))) return [1, [0.27, 0.36, 0.40], [0.13, 0.19, 0.24]];
  if (nation === 'it' && (type === 'destroyer' || type === 'corvette')) return [2, [0.075, 0.09, 0.10], [0.17, 0.20, 0.20]];
  if (nation === 'uk' && type === 'cargo_large' && seed > 0.65) return [1, [0.09, 0.11, 0.13], [0.30, 0.32, 0.32]];
  if (nation === 'us' && type === 'cargo_large') return [3, [0.055, 0.07, 0.095], [0, 0, 0]];
  return [0, [0, 0, 0], [0, 0, 0]];
}
const cache = new Map();
function model(type, nation, q) {
  const key = type + '|' + nation + '|' + q; let g = cache.get(key); if (g) return g;
  const k = new Kit(q), P = palette(type, nation), d = SHIP_TYPES[type]; const info = BUILD[type](k, P, d, nation); g = k.build(); g.hawse = info.hawse; g.deckH = info.deckH; g.hb = info.H.hb(info.hawse[1], info.hawse[0]); g.hull = info.H;
  if (k.bare) { const cut = (a, n) => { const b = new THREE.BufferGeometry(); for (const q in a.attributes) b.setAttribute(q, a.attributes[q]); b.setIndex(a.index); b.boundingSphere = a.boundingSphere; b.boundingBox = a.boundingBox; b.setDrawRange(0, n); return b; }; g.bare = { geo: cut(g.geo, k.bare.tri), lines: cut(g.lines, k.bare.line) }; } // the same hull without the aircraft on deck
  cache.set(key, g); return g;
}
/** build geometry ahead of time (both levels of detail) */
export function preloadShips(list) { for (const [t, n] of list) { model(t, n, 1); model(t, n, 0); } }
const res = { value: new THREE.Vector2(1280, 720) }, _c = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0);

export function createShip(type, nation = 'uk', ctx, opts = {}) {
  if (!BUILD[type]) type = 'cargo'; const D = SHIP_TYPES[type], { env, waves } = ctx, seed = opts.seed ?? hash((opts.name || '') + type), U = shipUniforms(), hi = model(type, nation, 1), lo = model(type, nation, 0);
  const [cs, ca, cb] = opts.camo || camouflage(type, nation, seed); U.uCamo.value.set(cs, 1 + seed * 40, D.length, hi.deckH); U.uCamoA.value.fromArray(ca); U.uCamoB.value.fromArray(cb); U.uFlagN.value = FLAG[nation] ?? 0; U.uHawse.value.set(hi.hawse[0], -hi.hawse[1], 0, WAR[type] ? 0.55 : 0.9);
  const wear0 = opts.rust ?? ({ carrier: 0.28, battleship: 0.22, liner: 0.35, destroyer: 0.32, corvette: 0.6, patrol: 0.6 }[type] ?? 0.6 + 0.35 * seed); U.uWear.value.set(wear0, WAR[type] ? 0.5 : 0.7, 0, 0);
  const group = new THREE.Group(); group.rotation.order = 'YXZ'; group.name = `ship:${type}:${nation}`;
  const cutB = { uCut: { value: new THREE.Vector3(1, 0, 1 + seed * 5) } }; U.uCut.value.z = 1 + seed * 5;
  const depth = makeShipDepth(U), depthB = makeShipDepth(U, cutB), mats = [makeShipMaterial(env, waves, U), makeLineMaterial(env, U, {}, res)]; let matsB = null;
  const half = (m, ml, dm = depth) => { const h = new THREE.Group(), a = new THREE.Mesh(hi.geo, m), l = new THREE.Mesh(hi.lines, ml); a.customDepthMaterial = dm; a.receiveShadow = true; l.renderOrder = 2; h.add(a, l); h.userData = { a, l }; return h; };
  const A = half(mats[0], mats[1]); group.add(A); let B = null; // B = stern half, created when the hull breaks
  group.userData.anchors = hi.anchors; group.userData.type = type; group.userData.length = D.length;
  const st = { y: 0, pitch: 0, roll: 0, heel: 0, h: null, init: false, trav: hi.pivots.map(() => 0), dmgN: -1, lod: 1, shadow: null, list: 0, trim: 0, rails: [], bare: false, sec: new Float32Array(8).fill(1), secT: 0 };
  const pose = {}, sim = partsOf({ type, nation }), key = (p) => { let b = null; for (const q of sim) if (q.key.replace(/\d+$/, '') === p.base && (!b || Math.abs(q.f + p.z) < Math.abs(b.f + p.z))) b = q; return b?.key; };
  const parts = hi.parts.map((p, i) => ({ p, i: i + 1, key: p.links ? null : key(p), down: false, a: 0, v: 0, q: 1, vq: 0, t: 0, side: 1, skew: (hash(p.base + i + seed) - 0.5) * 0.7 }));
  group.userData.frame = (fwd, out) => { const h = B && fwd < U.uCut.value.y * -1 ? B : A; h.updateWorldMatrix(true, false); return out.copy(h.matrixWorld); }; // where a point of the hull is, also when she has broken in two
  /** what lies on deck needs the shape of the deck; cargo that goes over the side takes a piece of the bulwark with it; loose aircraft are drawn by fx/cargo.js */
  Object.assign(group.userData, { deck: (f) => hi.hull.dy(f), half: (f, y) => hi.hull.hb(f, y), tearRail(f, side, r = 2) { if (st.rails.length < 3) { st.rails.push({ fwd: f, right: side, r }); st.dmgN = -1; } }, clearDeck() { st.bare = true; st.lod = -1; } });
  group.userData.funnelKeys = parts.filter((e) => e.p.base === 'funnel').map((e) => e.key); group.userData.funnelFoot = parts.filter((e) => e.p.base === 'funnel').map((e) => new THREE.Vector3(e.p.x, e.p.y, e.p.z));
  /** masts and funnels topple about their feet like a falling pole, bridges fold down on themselves, wires follow their mast. The list of the ship helps or slows the fall */
  function collapse(dt, s) {
    const H = s.parts; if (!H) return; const lean = (s.sink?.list ?? s.ai?.list ?? 0) + st.roll;
    for (const e of parts) {
      const p = e.p; let h = 1; if (p.links) { for (const j of p.links) if (parts[j].down) h = 0; } else h = H[e.key] ?? 1;
      if (h <= 0 && !e.down) { e.down = true; e.side = s.falls?.[e.key]?.side || (lean < 0 ? -1 : 1); e.a = Math.abs(e.a); e.v = 0.1; }
      if (!e.down && h >= 1) continue; let a = 0, drop = 0;
      if (!e.down) { e.a = damp(e.a, (1 - h) * 0.055, 1.2, dt); e.side = s.falls?.[e.key]?.side || (e.skew < 0 ? -1 : 1); a = e.a; } // shaken, not down yet
      else if (e.settled) continue;
      else if (p.links) { e.vq += dt * 2.2; e.q = Math.max(0.004, e.q - e.vq * dt); if (e.q <= 0.004) e.settled = true; }
      else if (p.base === 'bridge') { e.vq += dt * 0.9; e.q = Math.max(0.4, e.q - e.vq * dt); e.a = 0.13 * (1 - e.q) / 0.6; a = e.a; if (e.q <= 0.4) e.settled = true; }
      else { const rest = p.base === 'funnel' ? 1.62 : 1.5, n = Math.ceil(dt / 0.02), g = 14.7 / Math.max(5, p.h); for (let i = 0; i < n; i++) { const d = dt / n; e.v += g * Math.sin(Math.max(0.1, e.a + lean * e.side * 0.8)) * d; e.v *= 1 - 0.12 * d; e.a += e.v * d; if (e.a > rest) { e.a = rest; e.v = e.v > 0.22 ? -e.v * 0.2 : 0; if (!e.v) e.settled = true; } }
        a = e.a; e.q = 1 - 0.1 * smoothstep(0.9, 1.5, a); }
      const k = e.skew * e.side, A = U.uPrtA.value[e.i], B = U.uPrtB.value[e.i], sh = p.base === 'funnel' && e.down ? e.side * p.r : 0; // a funnel rolls over its lower edge
      A.set(p.x + sh, p.y, p.z, -e.side * a); B.set(p.links ? 0 : Math.sin(k), Math.cos(k), e.q, drop);
    }
  }
  function soot(dt, s) { // blackened paint grows round the seats of fire and stays
    const F = s.fires; if (!F) return; for (let i = 0; i < F.length && i < 5; i++) { const v = U.uBurn.value[i], f = F[i]; v.set(f.right, f.up, -f.fwd, Math.min(1, v.w + dt * 0.03 * Math.min(1, (s.fire || 0) * 1.6))); }
  }
  function lod(state) {
    ctx.renderer.getDrawingBufferSize(res.value); const cam = ctx.camera, e = cam.matrixWorld.elements; _c.set(e[12], e[13], e[14]); const dist = Math.max(5, _c.distanceTo(group.position) - D.length * 0.4), ppm = res.value.y * cam.projectionMatrix.elements[5] * 0.5 / dist; // pixels per metre at the ship
    const k = ctx.quality === 'low' ? 2 : 1, want = st.lod ? (ppm > 1.5 * k ? 1 : 0) : (ppm > 1.9 * k ? 1 : 0); if (want !== st.lod || !st.init) { st.lod = want; const q = want ? hi : lo, g = st.bare && q.bare || q; for (const h of [A, B]) if (h) { h.userData.a.geometry = g.geo; h.userData.l.geometry = g.lines; } }
    const near = dist < (ctx.quality === 'high' ? 700 : 350); if (near !== st.shadow) { st.shadow = near; for (const h of [A, B]) if (h) h.userData.a.castShadow = near; } const lv = ppm > 0.35; A.userData.l.visible = lv; if (B) B.userData.l.visible = lv;
  }
  function split(state) {
    if (!B) { matsB = [makeShipMaterial(env, waves, U, cutB), makeLineMaterial(env, U, cutB, res)]; B = half(matsB[0], matsB[1], depthB); group.add(B); B.userData.a.castShadow = !!st.shadow; const g = st.lod ? hi : lo; B.userData.a.geometry = g.geo; B.userData.l.geometry = g.lines;
      let bz = 0, best = 0; for (const e of state.damage || []) if (e.size > best && Math.abs(e.fwd) < D.length * 0.3) { best = e.size; bz = -e.fwd; } st.bz = bz; U.uCut.value.x = 1; U.uCut.value.y = bz; cutB.uCut.value.x = -1; cutB.uCut.value.y = bz; }
    // each half pivots about the keel at the break: broken ends go down first, bow and stern rise
    const p = clamp(state.sink.progress ?? 0), a = 0.05 * smoothstep(0, 0.05, p) + 0.62 * smoothstep(0.05, 0.95, p) ** 1.4, z = st.bz, gap = 0.6 + 5 * smoothstep(0, 0.4, p), py = -D.draft * 0.6;
    const put = (h, ang, dz, roll) => { h.rotation.set(ang, 0, roll); _q.setFromEuler(h.rotation); _c.set(0, py, z).applyQuaternion(_q); h.position.set(-_c.x, py - _c.y - a * D.length * 0.13, z - _c.z + dz); }; put(A, a, -gap, 0.12 * a); put(B, -a * 0.86, gap, -0.3 * a);
  }
  function damageUniforms(s) {
    const L = s.damage || []; if (L.length === st.dmgN) return; st.dmgN = L.length; const max = 8 - st.rails.length, list = L.length > max ? [...L].sort((a, b) => b.size - a.size).slice(0, max) : L; const hull = hi.hull;
    list.forEach((e, i) => { const torp = e.size > 0.45, r = torp ? 2.2 + 3.6 * e.size : 0.55 + 1.6 * e.size, f = clamp(e.fwd, -D.length * 0.49, D.length * 0.49), h = hash(f.toFixed(2) + i), y = torp ? -0.6 - h * 1.1 : e.up !== undefined ? Math.max(0.8, e.up) : 1.5 + h * (D.freeboard + (h > 0.5 ? 5 : 0)); let b = 0; try { b = hull.hb(f, Math.min(y, D.freeboard)); } catch { b = D.beam / 2; } U.uDmg.value[i].set((e.right >= 0 ? 1 : -1) * Math.min(b, D.beam / 2) * (y > D.freeboard ? 0.6 : 1), y, -f, r); });
    st.rails.forEach((e, i) => U.uDmg.value[list.length + i].set(e.right * hull.hb(e.fwd, hull.dy(e.fwd)), hull.dy(e.fwd) + e.r * 0.55, -e.fwd, e.r)); U.uNumDmg.value = list.length + st.rails.length;
  }
  /** the blackout is gone when she is hit: light in the ports, and then it dies section by section as the sea comes in */
  function lightsOut(dt, s) {
    if (type === 'patrol' || env.uniforms.uNight.value < 0.3) return; const k = s.sink, T = (st.secT += dt); let any = 0;
    for (let i = 0; i < 8; i++) { const f = (0.4375 - i / 8) * D.length, e = group.matrixWorld.elements, wy = e[13] + e[5] * 1.5 - e[9] * f, h = hash(i * 3.7 + seed), out = wy < -0.5 || k.progress > 0.24 + 0.5 * h, near = !out && k.progress > 0.14 + 0.5 * h; let v = out ? 0 : 0.9; if (near && Math.sin(T * (7 + 9 * h)) + Math.sin(T * 23.7 + i) > 0.5) v *= 0.12; // the last seconds: it flickers
      st.sec[i] = damp(st.sec[i], v, out ? 5 : 22, dt); any = Math.max(any, st.sec[i]); }
    U.uSec.value[0].fromArray(st.sec, 0); U.uSec.value[1].fromArray(st.sec, 4); st.glow = damp(st.glow || 0, 1, 0.8, dt); U.uWear.value.z = any > 0.01 ? (s.anchored ? 0.8 : 0.45) * st.glow : 0;
  }
  function turrets(dt, s) {
    const T = U.uTur.value, h = s?.heading || 0; hi.pivots.forEach((p, i) => { let want = 0; if (s && s.gunBearing !== undefined && s.gunBearing !== null && !s.sink) { const lim = p.kind === 'tube' ? 0 : Math.abs(Math.abs(p.rest) - Math.PI / 2) < 0.1 ? 1.35 : 2.45; want = clamp(wrapPi(s.gunBearing - h - p.rest), -lim, lim); }
      const rate = type === 'battleship' && i < 4 ? 0.035 : 0.2; st.trav[i] = approach(st.trav[i], want, rate * dt); T[i + 1].set(p.x, p.z, Math.sin(st.trav[i]), Math.cos(st.trav[i])); });
  }
  function update(dt, s = null) {
    if (!s) { group.position.set(0, 0, 0); group.rotation.set(0, 0, 0); turrets(dt, null); lod(null); st.init = true; U.uWear.value.z = opts.lights ?? 0; return; }
    const spd = s.speed || 0; Object.assign(pose, waves.hullPose(s.x, s.z, s.heading, D.length, D.beam));
    const dh = st.h === null || dt <= 0 ? 0 : wrapPi(s.heading - st.h) / dt; st.h = s.heading; const lam = st.init ? 1 : 1e6, t60 = clamp(70 / D.length, 0.35, 2);
    st.heel = damp(st.heel, clamp(-dh * spd * (s.type === 'destroyer' ? 0.35 : 0.2), -0.16, 0.16), 0.6, dt); // heels outward in a turn
    st.y = damp(st.y, pose.y, 2.2 * t60 * lam, Math.max(dt, 1e-3)); st.pitch = damp(st.pitch, pose.pitch, 1.6 * t60 * lam, Math.max(dt, 1e-3)); st.roll = damp(st.roll, pose.roll, 1.3 * t60 * lam, Math.max(dt, 1e-3));
    const k = s.sink; let y = st.y, list = 0, trim = 0; if (k) { const calm = 1 - 0.8 * clamp(k.progress || 0); y = st.y * calm + (k.y || 0); list = k.list || 0; trim = k.trim || 0; } 
    if (k && s.state === 'sunk' && !k.resting) { st.fv = Math.min(5.5, (st.fv || 1.5) + dt * 0.5); st.fall = (st.fall || 0) + st.fv * dt; y -= st.fall; const u = 1 - Math.exp(-st.fall / 45), z = 1 - 2 * (k.ph ?? 0.5); trim *= 1 - 0.45 * u; list += z * 0.5 * u; st.turn = z * st.fall * 0.006; } // she turns slowly and comes back towards an even keel // the wreck goes on down for a camera that follows it
    else if (!k && s.ai) { list = s.ai.list || 0; trim = s.ai.trim || 0; }
    group.position.set(s.x, y, s.z); group.rotation.set(st.pitch + trim, -s.heading - (st.turn || 0), -(st.roll + st.heel + list));
    if (k?.broken) split(s); damageUniforms(s); turrets(dt, s); collapse(dt, s); soot(dt, s);
    const w = U.uWear.value; w.w = damp(w.w, s.fire || 0, 1.5, dt); w.z = (s.anchored && !k && env.uniforms.uNight.value > 0.3 ? (opts.lights ?? 0.8) : (opts.lights ?? 0)) * (k ? 0 : 1); U.uLens.value = s.light?.on ? 14 : 0;
    if (k) lightsOut(dt, s);
    lod(s); st.init = true;
  }
  update(0, null); st.init = false;
  return { group, update, fall: () => -(st.fall || 0), type, nation, anchors: hi.anchors, dims: D, dispose() { group.removeFromParent(); mats[0].dispose(); mats[1].dispose(); matsB?.forEach((m) => m.dispose()); depth.dispose(); depthB.dispose(); } };
}
export function shipStats(type, nation) { const h = model(type, nation, 1), l = model(type, nation, 0); return { hi: h.tris, lo: l.tris, lines: h.lines.index.count / 6, linesLo: l.lines.index.count / 6, pivots: h.pivots.length }; }
/** the parts of both levels of detail with the key the simulation uses, for tests */
export function shipParts(type, nation) { const sim = partsOf({ type, nation }), f = (q) => model(type, nation, q).parts.map((p) => { if (p.links) return 'wire' + p.links.join('+'); let b = null; for (const e of sim) if (e.key.replace(/\d+$/, '') === p.base && (!b || Math.abs(e.f + p.z) < Math.abs(b.f + p.z))) b = e; return `${b?.key}@${Math.round(-p.z)},${p.y.toFixed(1)} (${b ? b.f + ',' + b.y0 : 'none'})`; }); const a = f(1), b = f(0); return { parts: a, same: a.join() === b.join() }; }
