// Deck cargo: lashed stacks that ride with the ship, and the loose pieces when the lashings part. A piece slides in the plane of the deck with
// friction, breaks through the bulwark, falls, splashes, and then floats for minutes or goes down. Also the timber that shoots up from a wreck.
// Which stack breaks loose, and when, is decided in sim/breakup.js. All meshes are instanced and all pieces come from one pool.
import * as THREE from 'three';
import { mergeGeometries } from 'three/utils';
import { applyEnv } from '../core/env.js';
import { clamp, smoothstep } from '../core/math.js';
import { PARKED, PARK_Y, planeGeometry } from '../models/ships/capital.js';

const R = Math.random, rr = (a, b) => a + (b - a) * R(), h1 = (n) => { const v = Math.sin(n * 12.9898) * 43758.5453; return v - Math.floor(v); };
const paint = (g, r, gg, b, x = 0, y = 0, z = 0) => { const q = g.index ? g.toNonIndexed() : g, n = q.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) { c[i * 3] = r; c[i * 3 + 1] = gg; c[i * 3 + 2] = b; } q.setAttribute('color', new THREE.BufferAttribute(c, 3)); q.deleteAttribute('uv'); return q.translate(x, y, z); };
const box = (w, h, l, c, x = 0, y = 0, z = 0) => paint(new THREE.BoxGeometry(w, h, l), c[0], c[1], c[2], x, y, z);
const WOOD = [0.29, 0.215, 0.135], WOOD2 = [0.235, 0.172, 0.108], BARK = [0.13, 0.095, 0.065], CUT = [0.42, 0.31, 0.19], CANVAS = [0.135, 0.13, 0.095], IRON = [0.05, 0.05, 0.05], ROPE = [0.3, 0.25, 0.17];
const L0 = 4.6; // length of a baulk or a log, m
// ---------- pieces: length along z, centre at the origin ----------
function baulkGeo() { const P = []; for (const [x, y, e, c] of [[-0.19, 0, 0.1, WOOD], [0.19, 0, -0.14, WOOD2]]) P.push(box(0.36, 0.46, L0 - 0.3, c, x, y, e)); return mergeGeometries(P); }
function logGeo() { const P = [paint(new THREE.CylinderGeometry(0.21, 0.27, L0, 9, 1, true).rotateX(Math.PI / 2), ...BARK)]; for (const s of [-1, 1]) P.push(paint(new THREE.CircleGeometry(s > 0 ? 0.21 : 0.27, 9).rotateY(s > 0 ? 0 : Math.PI), ...CUT, 0, 0, s * L0 / 2)); return mergeGeometries(P); }
/** boarded case with battens; w, h, l in metres */
function caseGeo(w, h, l, boards = 4) {
  const P = [box(w * 0.97, h * 0.97, l * 0.97, [0.09, 0.066, 0.042])]; for (let i = 0; i < boards; i++) { const y = (-0.5 + (i + 0.5) / boards) * h, c = i % 2 ? WOOD : WOOD2; P.push(box(w, h / boards * 0.93, l, c, 0, y, 0)); }
  const n = Math.max(2, Math.round(l / 1.5) + 1); for (let i = 0; i < n; i++) { const z = (-0.5 + i / (n - 1)) * (l - 0.14); for (const s of [-1, 1]) P.push(box(0.05, h * 1.01, 0.14, CUT, s * w * 0.51, 0, z)); P.push(box(w * 1.03, 0.05, 0.14, CUT, 0, h * 0.51, z)); }
  for (const s of [-1, 1]) for (const x of [-1, 1]) P.push(box(0.12, h, 0.05, CUT, x * w * 0.42, 0, s * l * 0.507)); return mergeGeometries(P);
}
function truckGeo() { // three-ton lorry, the back under a canvas tilt
  const P = [], G = [0.072, 0.078, 0.045], y0 = -1.22; P.push(box(0.8, 0.22, 5.5, IRON, 0, y0 + 0.72, 0.1)); P.push(box(1.05, 0.72, 1.25, G, 0, y0 + 1.2, -2.15)); P.push(box(1.9, 0.12, 1.5, G, 0, y0 + 0.92, -2.1)); P.push(box(1.85, 1.2, 1.15, G, 0, y0 + 1.55, -1.0)); P.push(box(1.7, 0.5, 0.04, [0.02, 0.025, 0.03], 0, y0 + 1.8, -1.6)); P.push(box(1.7, 0.45, 0.6, [0.02, 0.025, 0.03], 0, y0 + 1.8, -1.05).scale(1.1, 1, 1));
  P.push(box(2.05, 0.5, 3.2, G, 0, y0 + 1.22, 1.25)); const t = new THREE.CylinderGeometry(1.03, 1.03, 3.15, 10, 1, false, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2).scale(1, 0.62, 1); P.push(paint(t, ...CANVAS, 0, y0 + 1.85, 1.25)); P.push(box(2.05, 0.42, 3.15, CANVAS, 0, y0 + 1.66, 1.25));
  for (const s of [-1, 1]) for (const z of [-2.05, 1.0, 2.05]) { P.push(paint(new THREE.CylinderGeometry(0.46, 0.46, 0.26, 12).rotateZ(Math.PI / 2), 0.016, 0.016, 0.017, s * 0.88, y0 + 0.46, z)); P.push(paint(new THREE.CylinderGeometry(0.2, 0.2, 0.28, 8).rotateZ(Math.PI / 2), ...G, s * 0.89, y0 + 0.46, z)); } return mergeGeometries(P);
}
function drumGeo() { const P = [paint(new THREE.CylinderGeometry(0.29, 0.29, 0.88, 10), 1, 1, 1)]; for (const y of [-0.15, 0.15]) P.push(paint(new THREE.CylinderGeometry(0.305, 0.305, 0.05, 10, 1, true), 0.75, 0.75, 0.75, 0, y, 0)); return mergeGeometries(P); }
function planeGeo(v) { // same shape as on the flight deck, colours unpacked from the ship format
  const g = planeGeometry(v), c = g.attributes.aCol, n = c.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) a[i * 3 + j] = (c.array[i * 4 + j] / 255) ** 2; g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(g.attributes.normal.array, (q) => q / 127), 3)); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('aCol'); g.deleteAttribute('aMat');
  const q = g.toNonIndexed(), legs = []; for (const s of [-1, 1]) legs.push(box(0.12, 1.2, 0.14, [0.2, 0.21, 0.2], s * 1.4, 0.95, -2.5)); q.translate(0, -1.5, 0); legs.forEach((l) => l.translate(0, -1.5, 0)); return mergeGeometries([q, ...legs]);
}
// ---------- lashed stacks of timber: only what can be seen from outside ----------
const ROWS = 14, TIERS = 5, PITCH = 0.76, TH = 0.5; // timber: 14 packets abreast, 5 high
function stackGeo(log) {
  const P = [], W = ROWS * PITCH / 2, H = TIERS * TH; P.push(box(W * 2 - 0.7, H - 0.5, L0 * 2 - 0.5, [0.06, 0.045, 0.03], 0, H / 2 - 0.15, 0));
  for (let e = -1; e < 2; e += 2) for (let t = 0; t < TIERS; t++) for (let i = 0; i < ROWS; i++) { if (t < TIERS - 1 && i > 0 && i < ROWS - 1) { // hidden inside: only its end
        const c = h1(i * 3 + t * 17 + e) * 0.35 + 0.75, z = e * (L0 + rr0(i, t) * 0.12), g = log ? new THREE.CircleGeometry(0.26, 7) : new THREE.PlaneGeometry(0.7, 0.45); if (e < 0) g.rotateY(Math.PI); P.push(paint(g, CUT[0] * c, CUT[1] * c, CUT[2] * c, (i - (ROWS - 1) / 2) * PITCH + (log && t % 2 ? 0.18 : 0), (t + 0.5) * TH, z)); continue; }
      const c = h1(i * 7 + t * 5 + e * 3) * 0.4 + 0.72, k = log ? BARK : i % 3 ? WOOD : WOOD2, x = (i - (ROWS - 1) / 2) * PITCH + (log && t % 2 ? 0.18 : 0), y = (t + 0.5) * TH, z = e * (L0 / 2 + rr0(i, t) * 0.1);
      if (log) { P.push(paint(new THREE.CylinderGeometry(0.24, 0.28, L0, 7, 1, true).rotateX(Math.PI / 2), k[0] * c, k[1] * c, k[2] * c, x, y, z)); P.push(paint(e > 0 ? new THREE.CircleGeometry(0.26, 7) : new THREE.CircleGeometry(0.26, 7).rotateY(Math.PI), CUT[0] * c, CUT[1] * c, CUT[2] * c, x, y, z + e * L0 / 2)); } else P.push(box(0.71, 0.46, L0, [k[0] * c, k[1] * c, k[2] * c], x, y, z)); }
  for (const s of [-1, 1]) for (const z of [-4, -2, 0, 2, 4]) P.push(box(0.2, H + 0.55, 0.2, BARK, s * (W + 0.12), H / 2 + 0.12, z)); // uprights at the bulwark
  for (const z of [-3, -1, 1, 3]) { P.push(box(W * 2 + 0.2, 0.07, 0.09, IRON, 0, H + 0.04, z)); for (const s of [-1, 1]) P.push(box(0.07, H, 0.09, IRON, s * (W + 0.03), H / 2, z)); } // chains over the top
  return mergeGeometries(P);
}
const rr0 = (i, t) => h1(i * 13.7 + t * 5.1) - 0.5;
/** tarpaulin and ropes that hold smaller cargo on a hatch */
function lashGeo() { const P = []; for (const z of [-2.2, 0, 2.2]) { P.push(box(6.6, 0.05, 0.07, ROPE, 0, 2.3, z)); for (const s of [-1, 1]) { const g = box(0.05, 2.75, 0.07, ROPE); g.rotateZ(s * 0.42); g.translate(s * 3.85, 1.1, z); P.push(g); } } return mergeGeometries(P); }

/** half size right / up / forward, floats (s; 0 = goes down at once), draught below the centre, friction, splash */
const K = {
  baulk: { hx: 0.37, hy: 0.23, hz: 2.2, fl: 420, dr: 0.02, mu: 0.27, sp: 0.5 }, log: { hx: 0.24, hy: 0.24, hz: 2.3, fl: 420, dr: 0.06, mu: 0.12, sp: 0.5 },
  crate: { hx: 0.75, hy: 0.65, hz: 0.9, fl: 260, dr: 0.2, mu: 0.3, sp: 0.9 }, big: { hx: 1.15, hy: 1.1, hz: 1.7, fl: 90, dr: 0.55, mu: 0.3, sp: 1.6 }, planes: { hx: 1.15, hy: 1.25, hz: 4.3, fl: 200, dr: 0.45, mu: 0.3, sp: 2.4 },
  truck: { hx: 1.05, hy: 1.22, hz: 2.9, fl: 0, dr: 0, mu: 0.34, sp: 2.4 }, drum: { hx: 0.3, hy: 0.44, hz: 0.3, fl: 330, dr: 0.1, mu: 0.2, sp: 0.45 }, plane0: { hx: 4, hy: 1.45, hz: 4.5, fl: 50, dr: 0.15, mu: 0.22, sp: 2.6 }, plane1: { hx: 3, hy: 1.45, hz: 5, fl: 45, dr: 0.15, mu: 0.22, sp: 2.8 }, plane2: { hx: 3.2, hy: 1.45, hz: 5.4, fl: 40, dr: 0.15, mu: 0.24, sp: 3 },
};
const POOL = 720, G = 9.81;
/** the pieces of a stack: kind, right, height of the centre above the deck, forward of the centre of the stack, turn, layer */
function layout(kind, id) {
  const o = [], q = (n) => h1(id * 7.3 + n);
  if (kind === 'timber' || kind === 'props') for (let e = -1; e < 2; e += 2) for (let t = 0; t < TIERS; t++) for (let i = 0; i < ROWS; i++) { if (t < TIERS - 2 && (i * 5 + t * 3) % 3 === 1) continue; o.push([kind === 'timber' ? 'baulk' : 'log', (i - (ROWS - 1) / 2) * PITCH, (t + 0.5) * TH, e * L0 / 2, (q(i + t * 20) - 0.5) * 0.02, t]); }
  else if (kind === 'trucks') { for (const [x, y, f, a] of [[-1.35, 1.25, 0.1, 0], [1.35, 1.25, -0.15, Math.PI], [-5.2, 0.02, 0.3, 0.02], [5.2, 0.02, -0.2, -0.02]]) o.push(['truck', x, y + 1.24, f, a, y > 1 ? 1 : 0]); }
  else if (kind === 'planes') { for (const [x, y] of [[-1.35, 1.25], [1.35, 1.25], [-5.1, 0.05], [5.1, 0.05]]) o.push(['planes', x, y + 1.27, (q(x) - 0.5) * 0.3, 0, y > 1 ? 1 : 0]); }
  else if (kind === 'crates') { for (const [x, f] of [[-1.6, 1.9], [1.2, 1.9], [-0.9, -1.9], [1.75, -1.9]]) o.push(['big', x, 2.38, f + (q(x) - 0.5) * 0.3, (q(f + x) - 0.5) * 0.12, 1]); for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const f = -3.3 + i * 2.15; if (q(i * s + 9) < 0.85) o.push(['crate', s * (4.7 + q(i + s) * 0.4), 0.68, f, (q(i * 3 + s) - 0.5) * 0.3, 0]); if (q(i * s + 31) < 0.45) o.push(['crate', s * 4.85, 1.98, f, (q(i * 5 + s) - 0.5) * 0.5, 1]); } }
  else if (kind === 'drums') for (const s of [-1, 1]) for (let i = 0; i < 3; i++) for (let j = 0; j < 9; j++) o.push(['drum', s * (4.75 + i * 0.64), 0.46, (j - 4) * 0.66 + (i % 2) * 0.3, 0, 0]);
  return o;
}
const spread = (t) => ({ tanker: 1.35, cargo_large: 1.06 }[t] || 1); // beam against the freighter that the lists above fit

export class Cargo {
  constructor(ctx, fx) {
    this.ctx = ctx; this.fx = fx; this.group = new THREE.Group(); this.first = true;
    const mk = (g, n, o = {}) => { const m = new THREE.InstancedMesh(g, applyEnv(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.86, ...o }), ctx.env, { key: 'fxp' }), n); m.count = 0; m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.setColorAt(0, new THREE.Color(1, 1, 1)); this.group.add(m); return m; };
    this.mesh = { baulk: mk(baulkGeo(), 480), log: mk(logGeo(), 480), crate: mk(caseGeo(1.5, 1.3, 1.8), 150), big: mk(caseGeo(2.3, 2.2, 3.4, 6), 60), planes: mk(caseGeo(2.3, 2.5, 8.6, 6), 32), truck: mk(truckGeo(), 48, { roughness: 0.7 }), drum: mk(drumGeo(), 480, { roughness: 0.55, metalness: 0.2 }), plane0: mk(planeGeo(0), 9, { roughness: 0.6 }), plane1: mk(planeGeo(1), 5, { roughness: 0.6 }), plane2: mk(planeGeo(2), 5, { roughness: 0.6 }), timber: mk(stackGeo(false), 24), props: mk(stackGeo(true), 24), lash: mk(lashGeo(), 40) };
    this.all = Object.values(this.mesh); for (const k of ['drum', 'crate', 'big', 'lash', 'log']) this.mesh[k].renderOrder = -1; /* small things stay out of the mirror of the sea */ this.small = new Set([this.mesh.drum, this.mesh.lash]); this.n = {}; this.bits = Array.from({ length: POOL }, () => ({ on: false, q: new THREE.Quaternion(), ql: new THREE.Quaternion() })); this.next = 0; this.live = 0;
    this.ships = new Map(); this.m = new THREE.Matrix4(); this.f = new THREE.Matrix4(); this.p = new THREE.Vector3(); this.s = new THREE.Vector3(1, 1, 1); this.q = new THREE.Quaternion(); this.qt = new THREE.Quaternion(); this.e = new THREE.Euler(0, 0, 0, 'YXZ'); this.col = new THREE.Color(); this.ax = new THREE.Vector3();
  }
  reset() { this.ships.clear(); for (const b of this.bits) b.on = false; for (const m of this.all) { m.count = 0; m.visible = false; } }
  // ---------- places on the ship ----------
  _setup(s, u) {
    const r = { items: [], gear: 0, bare: false }; this.ships.set(s.id, r); if (!s.deck || !u) return r; const w = spread(s.type);
    for (const c of s.deck) {
      if (c.kind === 'parked') { const a = PARKED[c.id]; c.f = a.f; r.items.push({ c, stack: null, list: [['plane' + a.v, a.x, PARK_Y - u.deck(a.f) + 1.5, 0, a.yaw, 0]], m: [], y: u.deck(a.f) }); continue; }
      const wood = c.kind === 'timber' || c.kind === 'props', y = u.deck(c.f), b = u.half(c.f, y), list = layout(c.kind, c.id + s.id * 11), k = wood ? 1 : c.kind === 'drums' && s.type === 'tanker' ? 1.42 : w;
      if (!wood) for (const o of list) o[1] = clamp(Math.abs(o[1]) > 3 ? o[1] * k : o[1], -(b - K[o[0]].hx - 0.45), b - K[o[0]].hx - 0.45);
      r.items.push({ c, stack: wood ? c.kind : null, sx: wood ? Math.min(1.12, (b - 0.75) * 2 / (ROWS * PITCH)) : 1, lash: !wood && c.kind !== 'drums' && s.type !== 'tanker', list, m: [], y });
    }
    for (const it of r.items) it.m = it.list.map((o) => new THREE.Matrix4().compose(new THREE.Vector3(o[1], it.y + o[2], -it.c.f - o[3]), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -o[4], 0)), new THREE.Vector3(1, 1, 1)));
    return r;
  }
  _put(name, m, r, g, b) { const M = this.mesh[name], i = this.n[name] || 0; if (i >= M.instanceMatrix.count) return; M.setMatrixAt(i, m); M.setColorAt(i, this.col.setRGB(r, g, b)); this.n[name] = i + 1; }
  _tint(kind, h) { if (kind === 'drum') return h < 0.3 ? this.col.setRGB(0.2, 0.045, 0.03) : h < 0.65 ? this.col.setRGB(0.06, 0.068, 0.06) : this.col.setRGB(0.035, 0.038, 0.045); if (kind[0] === 'p' && kind !== 'planes') return this.col.setRGB(1, 1, 1); const c = 0.62 + 0.62 * h, g = h * 7.3 % 1; return this.col.setRGB(c, c * (0.92 + 0.1 * g), c * (0.82 + 0.24 * g)); }
  // ---------- a stack breaks loose ----------
  lost(s, c, model) {
    const u = model?.group?.userData; let r = this.ships.get(s.id); if (!r) r = this._setup(s, u); const it = r.items.find((q) => q.c === c); if (!it || !u) return; const frame = u.frame(c.f, this.f), e = frame.elements, big = c.why === 'blast', awash = c.why === 'awash';
    if (c.kind === 'parked' && !r.bare) { r.bare = true; u.clearDeck(); }
    const low = Math.sign(-e[1]) || c.dir, wide = u.half(c.f, it.y), top = Math.max(1, ...it.list.map((o) => o[5]));
    for (let j = 0; j < it.list.length; j++) {
      const [kind, x, y, f, yaw, tier] = it.list[j], b = this._get(), k = K[kind]; Object.assign(b, { on: true, sz: 1, st: 0, kind, k, s: s, it, tier, x, y: it.y + y, f: c.f + f, vx: 0, vy: 0, vf: 0, t: 0, wait: big ? 0 : (top - tier) * 0.55 + (1 - low * x / wide) * 0.6 + R() * 0.5, mu: k.mu * rr(0.85, 1.25), rail: 0, life: 0, c: h1(j * 1.7 + c.id), spin: 0, roll: 0, yaw, wy: 0, home: x, h0: y, sx: kind === 'baulk' || kind === 'log' ? (it.sx || 1) : 1, X: 0, Y: 0, Z: 0, vX: 0, vY: 0, vZ: 0, wx: 0, wz: 0, ph: R() * 6.28, land: 0, bub: 0 }); b.x *= b.sx;
      if (big) { const a = R() * 6.28, v = rr(3, 11) * Math.min(1, 1.6 / Math.sqrt(k.sp)); this._leave(b, frame, Math.cos(a) * v * 0.7, rr(5, 17) * Math.min(1, 1.4 / Math.sqrt(k.sp)), Math.sin(a) * v * 0.7, rr(1, 4)); } else if (awash) b.wait = R() * 3;
    }
  }
  _get() { for (let i = 0; i < POOL; i++) { const b = this.bits[this.next = (this.next + 1) % POOL]; if (!b.on) return b; } let old = this.bits[0]; for (const b of this.bits) if (b.st === 2 && b.t > old.t) old = b; return old; }
  /** from the deck into the air: world position, speed and turn */
  _leave(b, frame, vX, vY, vZ, w = 1) {
    b.st = 1; b.t = 0; this.p.set(b.x, b.y, -b.f).applyMatrix4(frame); b.X = this.p.x; b.Y = this.p.y; b.Z = this.p.z; b.q.setFromRotationMatrix(frame).multiply(this.q.setFromEuler(this.e.set(0, -b.yaw, b.roll))); b.vX = vX; b.vY = vY; b.vZ = vZ; const i = 1 / (0.5 + b.k.hz * 0.35); b.wx = rr(-1, 1) * w * i; b.wy = rr(-1, 1) * w * i; b.wz = rr(-1, 1) * w;
  }
  /** loose gear on a deck that stands steep: boxes, planks and drums run down it */
  gear(s, model, n) {
    const u = model?.group?.userData; if (!u) return; const kinds = s.type === 'tanker' ? ['drum', 'crate'] : ['crate', 'baulk', 'drum'];
    for (let i = 0; i < n; i++) { const b = this._get(), kind = kinds[Math.floor(R() * kinds.length)], k = K[kind], f = rr(-0.4, 0.4) * s.length, y = s.type === 'carrier' ? PARK_Y : u.deck(f), w = u.half(f, u.deck(f)); Object.assign(b, { on: true, sz: 1, st: 0, kind, k, s, it: null, tier: 0, x: rr(-0.7, 0.7) * w, y: y + k.hy, f, vx: 0, vy: 0, vf: 0, t: 0, wait: rr(0, 9), mu: k.mu * rr(0.8, 1.3), rail: 0, life: 0, c: R(), roll: 0, yaw: rr(-1.5, 1.5), home: 0, h0: k.hy, sx: 1, X: 0, Y: 0, Z: 0, vX: 0, vY: 0, vZ: 0, wx: 0, wy: 0, wz: 0, ph: R() * 6.28, land: 0, bub: 0, hide: true }); }
  }
  /** wood that was held in the wreck comes up from below and jumps out of the water */
  rise(s, kind, n, L, B, deep) {
    const c = Math.cos(s.heading), sn = Math.sin(s.heading), k = K[kind]; for (let i = 0; i < n; i++) { const b = this._get(), f = rr(-0.36, 0.36) * L, o = rr(-0.7, 0.7) * B; Object.assign(b, { on: true, sz: rr(0.5, 1), st: 2, kind, k, s, it: null, t: 0, X: s.x + c * o + sn * f, Y: -rr(deep * 0.4, deep) - i * 0.5, Z: s.z + sn * o - c * f, vX: rr(-0.7, 0.7), vY: rr(2, 5), vZ: rr(-0.7, 0.7), wx: 0, wy: rr(-0.4, 0.4), wz: 0, c: R(), yaw: R() * 6.28, sx: 1, ph: R() * 6.28, life: k.fl * rr(0.75, 1.4), leap: 1, bub: 0, land: 0 }); b.q.setFromEuler(this.e.set(rr(-1.3, 1.3), b.yaw, rr(-0.5, 0.5))); }
  }
  /** things that fall out of a hull below the surface: some go up, some go down */
  spill(X, Y, Z, n) {
    for (let i = 0; i < n; i++) { const b = this._get(), kind = ['crate', 'baulk', 'drum'][Math.floor(R() * 3)], k = K[kind], up = R() < 0.5; Object.assign(b, { on: true, sz: 1, st: 2, kind, k, s: null, it: null, t: 0, X, Y, Z, vX: rr(-1.4, 1.4), vY: up ? 1 : -1, vZ: rr(-1.4, 1.4), wx: rr(-0.7, 0.7), wy: rr(-0.5, 0.5), wz: rr(-0.7, 0.7), c: R(), yaw: R() * 6.28, sx: 1, ph: R() * 6.28, life: up ? k.fl * rr(0.6, 1.2) : 0, leap: 0, bub: 0, land: 0 }); b.q.setFromEuler(this.e.set(rr(-1.5, 1.5), b.yaw, rr(-1.5, 1.5))); }
  }
  // ---------- one step ----------
  _deck(b, dt, model) {
    const s = b.s, u = model?.group?.userData, k = b.k; if (!u || s.state === 'sunk') { if (k.fl && b.t < 200) { this._toSea(b, u); } else b.on = false; return; }
    const F = u.frame(b.f, this.f), e = F.elements, gx = -G * e[1], gu = -G * e[5], gf = G * e[9]; this.p.set(b.x, b.y, -b.f).applyMatrix4(F); const sea = this.ctx.waves.heightAt(this.p.x, this.p.z), wet = sea - this.p.y;
    if (wet > k.hy * 0.4 && k.fl) { this._leave(b, F, 0, 0.5, 0, 0.2); b.st = 2; b.life = k.fl * rr(0.7, 1.35); this._swim(b); return; } // the sea lifts it off
    if (wet > 25) { b.on = false; return; } if (b.wait > 0) { b.wait -= dt; return; } b.hide = false;
    if (gu > -0.6 || (e[5] < 0.35 && R() < dt * 3)) { this._leave(b, F, F.elements[0] * b.vx, rr(-0.5, 0.5), F.elements[2] * b.vx, 0.8); return; } // the deck stands on its side: it drops off
    const hull = u.deck(b.f), base = s.type === 'carrier' ? PARK_Y : hull, edge = s.type === 'carrier' ? 13.4 : u.half(b.f, hull), over = Math.abs(b.x) - edge, tierY = b.it && s.type !== 'carrier' ? Math.max(0, b.h0 - k.hy) * (1 - smoothstep(1.6, 4.2, b.t)) * (Math.abs(b.x - b.home) < 2.2 + b.tier * 0.4 ? 1 : 0) : 0, floor = base + k.hy + tierY;
    const N = -gu, v = Math.hypot(b.vx, b.vf), mx = b.kind === 'log' ? b.mu * 0.5 : b.mu, mf = b.kind === 'log' ? 0.35 : b.mu; b.t += dt; let ax = gx, af = gf;
    if (b.y > floor + 0.02) b.vy += gu * dt; else { b.y = floor; if (b.vy < 0) b.vy *= -0.18; if (v > 0.02) { ax -= b.vx / v * mx * N; af -= b.vf / v * mf * N; } else if (Math.hypot(gx, gf) < b.mu * 1.1 * N) ax = af = 0; }
    b.vx += ax * dt; b.vf += af * dt; b.y += b.vy * dt; b.x += b.vx * dt; b.f += b.vf * dt; b.yaw += (b.wy += (b.vx * rr(-0.05, 0.05)) * dt) * dt; if (b.kind === 'log' || (b.kind === 'drum' && v > 0.6)) b.roll -= b.vx * dt / k.hx;
    // raised parts of the hull stop what runs along the deck
    const ahead = u.deck(clamp(b.f + Math.sign(b.vf) * (k.hz + 0.6), -s.length * 0.48, s.length * 0.48)); if (ahead > hull + 1.2 && b.y - k.hy < ahead - 0.3 && s.type !== 'carrier') { b.vf *= -0.1; }
    if (Math.abs(b.f) > s.length * 0.48) { this._leave(b, F, -e[8] * b.vf, -e[9] * b.vf, -e[10] * b.vf, 0.8); return; }
    const press = Math.abs(b.x) + k.hx * 0.8 - edge; if (press > 0 && b.y - k.hy - base < 1.1 && b.rail < 1 && s.type !== 'carrier') { // against the bulwark, and through it
      const sd = Math.sign(b.x), key = sd > 0 ? 'rr' : 'rl', open = b.it ? b.it[key] || 0 : 1; if (open < 1) { b.x = sd * (edge - k.hx * 0.8); b.vx *= 0.2; b.it[key] = open + dt * (0.7 + k.sp * 0.5); if (b.it[key] >= 1) { if (s.type !== 'tanker') u.tearRail(b.it.c.f + rr(-1.5, 1.5), sd, 2.1); this.fx.breaks(this.p.x, this.p.y, this.p.z, e[0] * sd, e[2] * sd); } } else b.rail = 1; }
    if (over > 0) this._leave(b, F, e[0] * b.vx - e[8] * b.vf, e[1] * b.vx + Math.min(0, b.vy), e[2] * b.vx - e[10] * b.vf, 0.9);
  }
  _toSea(b, u) { const F = u ? u.frame(b.f, this.f) : null; if (!F) { b.on = false; return; } this._leave(b, F, rr(-0.5, 0.5), 0, rr(-0.5, 0.5), 0.3); if (b.Y < -40) { b.on = false; return; } b.st = 2; b.life = b.k.fl * rr(0.7, 1.35); }
  _air(b, dt) {
    b.t += dt; b.vY -= G * dt; b.X += b.vX * dt; b.Y += b.vY * dt; b.Z += b.vZ * dt; this._turn(b, dt); const h = this.ctx.waves.heightAt(b.X, b.Z);
    if (b.Y < h + 0.1) { this.fx.splash(b.X, b.Z, b.k.sp, -b.vY); b.st = 2; b.t = 0; b.vX *= 0.4; b.vZ *= 0.4; b.vY *= 0.55; this._swim(b); b.life = b.k.fl * rr(0.7, 1.35); if (b.kind === 'drum' && b.c < 0.45 || b.kind === 'big' && b.c < 0.35) b.life = 0; }
  }
  /** free on the water: every piece goes its own way */
  _swim(b) { if (b.k.hz > 2 && b.k.sp < 1) b.sz = rr(0.55, 1); b.wy = rr(-2.4, 2.4) / (0.6 + b.k.hz * 0.4); const a = R() * 6.28, v = rr(0.1, 1.5); b.vX += Math.cos(a) * v; b.vZ += Math.sin(a) * v; }
  _turn(b, dt) { const w = Math.hypot(b.wx, b.wy, b.wz); if (w < 1e-3) return; b.q.premultiply(this.qt.setFromAxisAngle(this.ax.set(b.wx / w, b.wy / w, b.wz / w), w * dt)); }
  _sea(b, dt, wx, wz, T) {
    const k = b.k, h = this.ctx.waves.heightAt(b.X, b.Z); b.t += dt; const go = !b.life || b.t > b.life, soak = b.life ? clamp((b.life - b.t) / 22) : 0; // soaked through: it settles, and then it goes
    if (go) { const v = b.life ? 0.7 : 2.6; b.vY += (-v - b.vY) * Math.min(1, dt * 1.2); b.wx *= 0.99; this._turn(b, dt * 0.35); if (b.Y > -30 && (b.bub += dt * (b.life ? 1 : 9)) > 1) { b.bub = 0; this.fx.bubble(b.X, b.Y, b.Z, k.sp); } if (b.Y < -75) { b.on = false; return; } }
    else {
      const eq = h - k.dr - (1 - soak) * (k.hy + 0.5), d = eq - b.Y, under = b.Y < h - 0.1, was = b.vY; b.vY += clamp(d * 14, -G, 13) * dt; b.vY -= b.vY * (under ? 1.9 : 0.4) * dt * (Math.abs(d) < 1.2 ? 1.6 : 1);
      if (b.leap && !under) { b.leap = 0; if (was > 2) this.fx.splash(b.X, b.Z, k.sp * 0.6, was * 1.3); }
      if (Math.abs(d) < 1.5) { const a = 1 - Math.exp(-1.6 * dt), p = b.ph; b.yaw += b.wy * dt; b.wy *= Math.exp(-dt * 0.16); this.e.set(Math.sin(T * 0.83 + p) * 0.07 / (0.5 + k.hz * 0.4), b.yaw, Math.sin(T * 1.07 + p * 1.9) * 0.1 + (b.c - 0.5) * (b.kind === 'crate' || b.kind === 'big' ? 0.7 : 0.12)); this.q.setFromEuler(this.e); if (b.kind === 'drum') this.q.multiply(this.qt.setFromAxisAngle(this.ax.set(1, 0, 0), 1.57)); b.q.slerp(this.q, a); } else this._turn(b, dt * 0.6);
      const sp = Math.exp(-dt / 26); b.vX = wx + (b.vX - wx) * sp; b.vZ = wz + (b.vZ - wz) * sp;
    }
    b.X += b.vX * dt; b.Y += b.vY * dt; b.Z += b.vZ * dt;
  }
  update(dt, world, models, cam, h0) {
    this.n = {}; const W = this.ctx.waves, wx = Math.sin(W.windDir) * 0.17, wz = -Math.cos(W.windDir) * 0.17; let near = 1e9;
    for (const s of world.ships) {
      if (!s.deck?.length) continue; const m = models?.get?.(s.id), u = m?.group?.userData; if (!u?.frame || !m.group.visible || s.state === 'sunk') continue; const r = this.ships.get(s.id) || this._setup(s, u), d = Math.hypot(s.x - cam.x, s.z - cam.z); near = Math.min(near, d - s.length / 2); if (d * h0 > 5200) continue;
      if (s.sink && !r.gear && s.type !== 'patrol' && Math.abs(s.sink.trim) + Math.max(0, Math.abs(s.sink.list) - 0.3) > 0.42) { r.gear = 1; this.gear(s, m, s.length > 80 ? 14 : 6); }
      for (const it of r.items) { if (it.c.lost || (it.c.kind === 'parked' && !r.bare) || (!it.stack && d * h0 > (it.c.kind === 'drums' ? 1500 : 3000))) continue; /* smaller than a pixel */ u.frame(it.c.f, this.f);
        if (it.stack) { this.m.compose(this.p.set(0, it.y, -it.c.f), this.q.identity(), this.s.set(it.sx, 1, 1)).premultiply(this.f); this._put(it.stack, this.m, 1, 1, 1); this.s.set(1, 1, 1); continue; }
        if (it.lash) { this.m.makeTranslation(0, it.y + 1.25, -it.c.f).premultiply(this.f); this._put('lash', this.m, 1, 1, 1); }
        for (let i = 0; i < it.m.length; i++) { this.m.multiplyMatrices(this.f, it.m[i]); const o = it.list[i], c = this._tint(o[0], h1(i * 1.7 + it.c.id)); this._put(o[0], this.m, c.r, c.g, c.b); } }
    }
    let live = 0; for (const b of this.bits) {
      if (!b.on) continue; live++; const m = b.st ? null : models?.get?.(b.s.id); if (dt > 0) { if (b.st === 0) this._deck(b, dt, m); else if (b.st === 1) this._air(b, dt); else this._sea(b, dt, wx, wz, W.time); } if (!b.on || b.hide) continue; const c = this._tint(b.kind, b.c), wet = b.st === 2 ? 0.62 : 1;
      if (b.st === 0) { const u = models?.get?.(b.s.id)?.group?.userData; if (!u) continue; u.frame(b.f, this.f); this.m.compose(this.p.set(b.x, b.y, -b.f), this.q.setFromEuler(this.e.set(0, -b.yaw, b.roll)), this.s.set(b.sx, 1, 1)).premultiply(this.f); this.s.set(1, 1, 1); } else this.m.compose(this.p.set(b.X, b.Y, b.Z), b.q, this.s.set(b.sx, 1, b.sz || 1));
      this.s.set(1, 1, 1); this._put(b.kind, this.m, c.r * wet, c.g * wet, c.b * wet);
    }
    this.live = live; const sh = near < 700 || this.first; for (const k in this.mesh) { const M = this.mesh[k], n = this.n[k] || 0; M.count = n; M.visible = n > 0 || this.first; M.castShadow = sh && !this.small.has(M); if (n) { M.instanceMatrix.needsUpdate = true; M.instanceColor.needsUpdate = true; } } this.first = false; // the first frame draws all of them empty, so that the shadow shaders are ready
  }
  dispose() { for (const m of this.all) { m.geometry.dispose(); m.material.dispose(); m.dispose(); } }
}
