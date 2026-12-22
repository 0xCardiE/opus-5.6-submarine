// Small mesh builder: everything is merged into a few buffers. Per vertex: colour, aM (metalness, roughness, edge wear, kind), aP (surface parameters in metres).
import * as THREE from 'three';
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();
export class Geo {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.mat = []; this.par = []; this.idx = []; this.m = new THREE.Matrix4(); this.st = []; }
  push() { this.st.push(this.m.clone()); return this; }
  pop() { this.m = this.st.pop(); return this; }
  tr(x, y, z) { this.m.multiply(new THREE.Matrix4().makeTranslation(x, y, z)); return this; }
  rx(a) { this.m.multiply(new THREE.Matrix4().makeRotationX(a)); return this; }
  ry(a) { this.m.multiply(new THREE.Matrix4().makeRotationY(a)); return this; }
  rz(a) { this.m.multiply(new THREE.Matrix4().makeRotationZ(a)); return this; }
  sc(x, y = x, z = x) { this.m.multiply(new THREE.Matrix4().makeScale(x, y, z)); return this; }
  at(x, y, z, fn, ry = 0, rx = 0, rz = 0) { this.push().tr(x, y, z); if (ry) this.ry(ry); if (rx) this.rx(rx); if (rz) this.rz(rz); fn(this); return this.pop(); }
  get n() { return this.pos.length / 3; }
  get tris() { return this.idx.length / 3; }
  /** P: flat positions, N: flat normals | null (then computed from the winding), I: indices, m: material {c,me,r,w,k}, W: wear per vertex | null, A: aP pairs | null */
  add(P, N, I, m, W = null, A = null) {
    const o = this.n, c = P.length / 3; if (!N) N = normals(P, I);
    const flip = this.m.determinant() < 0, nm = new THREE.Matrix3().getNormalMatrix(this.m);
    for (let i = 0; i < c; i++) {
      v1.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]).applyMatrix4(this.m); this.pos.push(v1.x, v1.y, v1.z);
      v1.set(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]).applyMatrix3(nm).normalize(); this.nor.push(v1.x, v1.y, v1.z);
      this.col.push(m.c[0], m.c[1], m.c[2]); this.mat.push(m.me, m.r, W ? Math.min(1, W[i] + m.w) : m.w, m.k); this.par.push(A ? A[i * 2] : 0, A ? A[i * 2 + 1] : 0);
    }
    for (let i = 0; i < I.length; i += 3) flip ? this.idx.push(o + I[i], o + I[i + 2], o + I[i + 1]) : this.idx.push(o + I[i], o + I[i + 1], o + I[i + 2]);
    return this;
  }
  /** f(u,v) -> [x,y,z, wear, a0, a1]; u,v in 0..1 or explicit lists */
  surf(U, Vv, f, m, flip = false) {
    const us = Array.isArray(U) ? U : Array.from({ length: U + 1 }, (_, i) => i / U), vs = Array.isArray(Vv) ? Vv : Array.from({ length: Vv + 1 }, (_, i) => i / Vv);
    const P = [], W = [], A = [], I = [], w = vs.length;
    for (const u of us) for (const v of vs) { const q = f(u, v); P.push(q[0], q[1], q[2]); W.push(q[3] || 0); A.push(q[4] || 0, q[5] || 0); }
    for (let i = 0; i < us.length - 1; i++) for (let j = 0; j < w - 1; j++) { const a = i * w + j, b = a + w; flip ? I.push(a, a + 1, b, b, a + 1, b + 1) : I.push(a, b, a + 1, b, b + 1, a + 1); }
    // weld normals of coincident border rows (closed surfaces)
    const N = normals(P, I), nu = us.length, same = (a, b) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]) < 1e-4;
    const weld = (a, b) => { if (a !== b && same(a, b)) for (let k = 0; k < 3; k++) N[a * 3 + k] = N[b * 3 + k] = N[a * 3 + k] + N[b * 3 + k]; };
    for (let j = 0; j < w; j++) weld(j, (nu - 1) * w + j); for (let i = 0; i < nu; i++) weld(i * w, i * w + w - 1);
    return this.add(P, N, I, m, W, A);
  }
  /** bevelled box centred on the origin, worn edges */
  box(x, y, z, w, h, d, m, b = 0.012, inset = 0.03) {
    const H = [w / 2, h / 2, d / 2]; b = Math.min(b, Math.min(...H) * 0.6); const P = [], N = [], W = [], I = [], key = new Map();
    for (let a = 0; a < 3; a++) for (const s of [-1, 1]) {
      const u = (a + 1) % 3, v = (a + 2) % 3, base = P.length / 3, iu = Math.min(inset, (H[u] - b) * 0.45), iv = Math.min(inset, (H[v] - b) * 0.45);
      for (const r of [0, 1]) for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const p = [0, 0, 0]; p[a] = s * H[a]; p[u] = su * (H[u] - b - (r ? iu : 0)); p[v] = sv * (H[v] - b - (r ? iv : 0));
        if (!r) { const sg = [0, 0, 0]; sg[a] = s; sg[u] = su; sg[v] = sv; key.set(a + ':' + sg.join(), P.length / 3); }
        P.push(x + p[0], y + p[1], z + p[2]); const n = [0, 0, 0]; n[a] = s; N.push(...n); W.push(r ? 0 : 1);
      }
      const q = (i, j, k, l) => (s > 0 ? I.push(i, j, k, i, k, l) : I.push(i, k, j, i, l, k));
      q(base + 4, base + 5, base + 6, base + 7); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; q(base + i, base + j, base + 4 + j, base + 4 + i); }
    }
    const tri = (i, j, k) => { // orient outwards
      const g = (q, i2) => v1.set(P[q * 3] - x, P[q * 3 + 1] - y, P[q * 3 + 2] - z).getComponent(i2), A = [0, 1, 2].map((t) => g(i, t)), B = [0, 1, 2].map((t) => g(j, t)), C = [0, 1, 2].map((t) => g(k, t));
      v2.set(B[0] - A[0], B[1] - A[1], B[2] - A[2]).cross(v3.set(C[0] - A[0], C[1] - A[1], C[2] - A[2])); v1.set(N[i * 3] + N[j * 3] + N[k * 3], N[i * 3 + 1] + N[j * 3 + 1] + N[k * 3 + 1], N[i * 3 + 2] + N[j * 3 + 2] + N[k * 3 + 2]);
      v2.dot(v1) > 0 ? I.push(i, j, k) : I.push(i, k, j); };
    for (let a = 0; a < 3; a++) { const u = (a + 1) % 3, v = (a + 2) % 3; for (const su of [-1, 1]) for (const sv of [-1, 1]) {
      const s0 = [0, 0, 0], s1 = [0, 0, 0]; s0[a] = -1; s1[a] = 1; s0[u] = s1[u] = su; s0[v] = s1[v] = sv;
      const A = key.get(u + ':' + s0.join()), B = key.get(u + ':' + s1.join()), C = key.get(v + ':' + s0.join()), D = key.get(v + ':' + s1.join()); tri(A, B, C); tri(B, D, C); } }
    for (const a of [-1, 1]) for (const c of [-1, 1]) for (const e of [-1, 1]) { const s = [a, c, e].join(); tri(key.get('0:' + s), key.get('1:' + s), key.get('2:' + s)); }
    return this.add(P, N, I, m, W);
  }
  /** profile [[r,y,wear?],...] around y; hard creases above 50 degrees */
  lathe(pr, seg, m, a0 = 0, a1 = Math.PI * 2) {
    const P = [], N = [], W = [], I = [], A = [], sn = [];
    for (let i = 0; i < pr.length - 1; i++) { const dr = pr[i + 1][0] - pr[i][0], dy = pr[i + 1][1] - pr[i][1], l = Math.hypot(dr, dy) || 1; sn.push([dy / l, -dr / l]); }
    const mix = (i, j) => { const a = sn[i], b = sn[j]; if (!b || a[0] * b[0] + a[1] * b[1] < 0.62) return a; const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
    for (let i = 0; i < pr.length - 1; i++) {
      const n0 = mix(i, i - 1), n1 = mix(i, i + 1), o = P.length / 3;
      for (let s = 0; s <= seg; s++) { const t = a0 + (a1 - a0) * s / seg, c = Math.cos(t), z = Math.sin(t);
        for (const [q, n] of [[pr[i], n0], [pr[i + 1], n1]]) { P.push(c * q[0], q[1], z * q[0]); N.push(c * n[0], n[1], z * n[0]); W.push(q[2] || 0); A.push(t * q[0], q[1]); } }
      for (let s = 0; s < seg; s++) { const a = o + s * 2; if (pr[i][0] > 1e-5) I.push(a, a + 1, a + 2); if (pr[i + 1][0] > 1e-5) I.push(a + 1, a + 3, a + 2); }
    }
    return this.add(P, N, I, m, W, A);
  }
  /** cylinder from y=0 to y=h with worn, bevelled ends */
  cyl(r, h, m, seg = 16, b = 0.008, r2 = r) {
    b = Math.min(b, r * 0.4, h * 0.3); const e = Math.min(0.025, h * 0.3);
    return this.lathe([[0, 0], [r - b - 0.01 * (r > 0.03), 0, 0], [r - b, 0, 1], [r, b, 1], [r + (r2 - r) * e / h, b + e, 0], [r2, h - b - e, 0], [r2, h - b, 1], [r2 - b, h, 1], [r2 - b - 0.01 * (r2 > 0.03), h, 0], [0, h]], seg, m);
  }
  /** cylinder between two points */
  rod(a, b, r, m, seg = 8, r2 = r) {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), l = d.length(); this.push(); this.m.multiply(new THREE.Matrix4().compose(new THREE.Vector3(...a), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1)));
    this.cyl(r, l, m, seg, 0.005, r2); return this.pop();
  }
  /** round tube along a polyline (Catmull-Rom smoothed when smooth>0) */
  pipe(pts, r, m, seg = 8, smooth = 0, closed = false, wear = 0) {
    let p = pts.map((a) => new THREE.Vector3(...a)); if (smooth) p = new THREE.CatmullRomCurve3(p, closed, 'centripetal').getPoints(smooth * p.length);
    const P = [], N = [], I = [], W = [], A = [], n = p.length, T = p.map((_, i) => new THREE.Vector3().subVectors(p[Math.min(n - 1, i + 1)], p[Math.max(0, i - 1)]).normalize());
    if (closed) { T[0].subVectors(p[1], p[n - 2]).normalize(); T[n - 1].copy(T[0]); }
    let u = new THREE.Vector3(0, 1, 0); if (Math.abs(T[0].y) > 0.9) u.set(1, 0, 0); u.addScaledVector(T[0], -u.dot(T[0])).normalize(); let L = 0;
    for (let i = 0; i < n; i++) { u.addScaledVector(T[i], -u.dot(T[i])).normalize(); const w = new THREE.Vector3().crossVectors(T[i], u); if (i) L += p[i].distanceTo(p[i - 1]);
      for (let s = 0; s <= seg; s++) { const rr = typeof r === 'function' ? r(i / (n - 1)) : r, a = s / seg * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), nx = u.x * c + w.x * q, ny = u.y * c + w.y * q, nz = u.z * c + w.z * q; P.push(p[i].x + nx * rr, p[i].y + ny * rr, p[i].z + nz * rr); N.push(nx, ny, nz); W.push(wear); A.push(L, a * rr); }
      if (i) for (let s = 0; s < seg; s++) { const a = (i - 1) * (seg + 1) + s, b = a + seg + 1; I.push(a, a + 1, b, b, a + 1, b + 1); } }
    if (!closed) for (const [i, s] of [[0, -1], [n - 1, 1]]) { const o = P.length / 3, t = T[i]; P.push(p[i].x, p[i].y, p[i].z); N.push(t.x * s, t.y * s, t.z * s); W.push(0); A.push(0, 0); const b = i * (seg + 1); for (let k = 0; k <= seg; k++) { P.push(P[(b + k) * 3], P[(b + k) * 3 + 1], P[(b + k) * 3 + 2]); N.push(t.x * s, t.y * s, t.z * s); W.push(0.5); A.push(0, 0); } for (let k = 0; k < seg; k++) s > 0 ? I.push(o, o + 1 + k, o + 2 + k) : I.push(o, o + 2 + k, o + 1 + k); }
    return this.add(P, N, I, m, W, A);
  }
  torus(R, r, m, sa = 24, sb = 8) { const p = []; for (let i = 0; i <= sa; i++) { const a = i / sa * Math.PI * 2; p.push([Math.cos(a) * R, 0, Math.sin(a) * R]); } return this.pipe(p, r, m, sb, 0, true); }
  sphere(r, m, s = 16, sy = 1, y0 = -1, y1 = 1) { const pr = []; for (let i = 0; i <= s / 2; i++) { const a = -Math.PI / 2 * -y0 + (Math.PI / 2 * (y1 - y0)) * i / (s / 2); pr.push([Math.max(0, Math.cos(a) * r), Math.sin(a) * r * sy]); } return this.lathe(pr, s, m); }
  /** flat polygon (x,z pairs) extruded in y from 0 to t */
  plate(out, t, m) {
    const sh = out.map((p) => new THREE.Vector2(p[0], p[1])); if (THREE.ShapeUtils.area(sh) < 0) { sh.reverse(); } const F = THREE.ShapeUtils.triangulateShape(sh, []), n = sh.length;
    for (const top of [0, 1]) { const P = [], N = [], I = [], W = []; for (const p of sh) { P.push(p.x, top * t, p.y); N.push(0, top ? 1 : -1, 0); W.push(0.25); } for (const f of F) top ? I.push(f[0], f[2], f[1]) : I.push(f[0], f[1], f[2]); this.add(P, N, I, m, W); }
    for (let i = 0; i < n; i++) { const a = sh[i], b = sh[(i + 1) % n], nx = b.y - a.y, nz = -(b.x - a.x), l = Math.hypot(nx, nz) || 1; this.add([a.x, 0, a.y, b.x, 0, b.y, b.x, t, b.y, a.x, t, a.y], [nx / l, 0, nz / l, nx / l, 0, nz / l, nx / l, 0, nz / l, nx / l, 0, nz / l], [0, 2, 1, 0, 3, 2], m, [0.8, 0.8, 0.8, 0.8]); }
    return this;
  }
  build() {
    const g = new THREE.BufferGeometry(), F = (a, n) => new THREE.BufferAttribute(new Float32Array(a), n);
    g.setAttribute('position', F(this.pos, 3)); g.setAttribute('normal', F(this.nor, 3)); g.setAttribute('color', F(this.col, 3)); g.setAttribute('aM', F(this.mat, 4)); g.setAttribute('aP', F(this.par, 2)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(this.idx), 1)); g.computeBoundingSphere();
    return g;
  }
}
function normals(P, I) {
  const N = new Float32Array(P.length);
  for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], wx = P[c] - P[a], wy = P[c + 1] - P[a + 1], wz = P[c + 2] - P[a + 2];
    const x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx; for (const k of [a, b, c]) { N[k] += x; N[k + 1] += y; N[k + 2] += z; } }
  for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; }
  return N;
}
// kinds understood by material.js
export const K = { PAINT: 0, WOOD: 1, METAL: 2, CLOTH: 3, RUBBER: 4, GLASS: 5, HULL: 6, DECK: 7, GRATE: 8, GLOW: 9, SKIN: 10, DIAL: 11 };
const mt = (c, me, r, w, k) => ({ c, me, r, w, k });
export const palette = (boat) => {
  const p = { type7: { up: [0.125, 0.14, 0.145], hull: [0.105, 0.12, 0.125], deck: [0.085, 0.07, 0.055] }, gato: { up: [0.075, 0.088, 0.102], hull: [0.055, 0.064, 0.075], deck: [0.075, 0.06, 0.047] }, uclass: { up: [0.105, 0.135, 0.15], hull: [0.085, 0.11, 0.125], deck: [0.06, 0.066, 0.07] } }[boat], s = (c, k) => c.map((x) => x * k);
  return {
    paint: mt(p.up, 0, 0.62, 0, K.PAINT), dark: mt(s(p.up, 0.55), 0, 0.6, 0, K.PAINT), light: mt(s(p.up, 1.35), 0, 0.58, 0, K.PAINT), hull: mt(p.hull, 0, 0.6, 0, K.HULL), deck: mt(p.deck, 0, 0.78, 0, K.DECK), wood: mt([0.17, 0.115, 0.07], 0, 0.7, 0, K.WOOD), grate: mt([0.1, 0.078, 0.055], 0, 0.75, 0, K.GRATE),
    steel: mt([0.3, 0.3, 0.3], 0.9, 0.34, 0, K.METAL), gunmetal: mt([0.1, 0.105, 0.11], 0.75, 0.4, 0.15, K.METAL), brass: mt([0.42, 0.27, 0.1], 0.95, 0.36, 0, K.METAL), rubber: mt([0.018, 0.018, 0.019], 0, 0.72, 0, K.RUBBER), glass: mt([0.01, 0.014, 0.02], 0, 0.05, 0, K.GLASS), wire: mt([0.05, 0.05, 0.05], 0.5, 0.6, 0, K.METAL),
    oil: mt([0.034, 0.036, 0.034], 0, 0.42, 0, K.CLOTH), oil2: mt([0.05, 0.046, 0.036], 0, 0.5, 0, K.CLOTH), wool: mt([0.03, 0.036, 0.05], 0, 0.95, 0, K.CLOTH), skin: mt([0.36, 0.2, 0.14], 0, 0.55, 0, K.SKIN), red: mt([0.38, 0.05, 0.025], 0, 0.6, 0, K.PAINT), white: mt([0.55, 0.53, 0.48], 0, 0.7, 0, K.PAINT), canvas: mt([0.16, 0.15, 0.12], 0, 0.92, 0, K.CLOTH), glow: mt([1, 0.16, 0.05], 0, 1, 0, K.GLOW), dial: (r) => mt([0.5, 0.5, 0.45], 0, 0.1, r, K.DIAL), black: mt([0.006, 0.006, 0.007], 0, 0.9, 0, K.RUBBER),
  };
};
