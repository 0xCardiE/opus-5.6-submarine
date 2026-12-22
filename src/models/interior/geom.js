// Small geometry kit: everything static is appended to ONE vertex stream (one draw call).
// Per vertex: position, normal, uv, colour (linear), aMat = (roughness, metalness, wear, type), aEm = lamp id (0 = not a lamp).
import * as THREE from 'three';
export const T = { PAINT: 0, METAL: 1, DECK: 2, CLOTH: 3, FACE: 4, LAMP: 5, WOOD: 6, SKIN: 7, PLAIN: 8, KNIT: 9 };
const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _nm = new THREE.Matrix3(), I = new THREE.Matrix4();
export const M4 = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s));
// matrix whose +Y axis points along dir (for lathes)
export const along = (p, dir) => new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...dir).normalize()), new THREE.Vector3(1, 1, 1));
// +Y out of the face along dir, -Z is 'up' (12 o'clock)
export const facing = (p, dir) => { const y = new THREE.Vector3(...dir).normalize(), z = new THREE.Vector3(0, -1, 0); z.addScaledVector(y, -z.dot(y)).normalize(); const x = new THREE.Vector3().crossVectors(y, z); return new THREE.Matrix4().makeBasis(x, y, z).setPosition(...p); };
export class Builder {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.m = []; this.e = []; this.i = []; this.stack = [I]; this.set({ c: [0.5, 0.5, 0.5] }); }
  set({ c, r = 0.6, m = 0, w = 0.3, t = T.PAINT, em = 0 }) { this.col = c; this.mt = [r, m, w, t]; this.em = em; return this; }
  push(m) { this.stack.push(m ? this.top().clone().multiply(m) : this.top()); return this; }
  pop() { this.stack.pop(); return this; }
  top() { return this.stack[this.stack.length - 1]; }
  _x(m) { this.w = m ? this.top().clone().multiply(m) : this.top(); _nm.getNormalMatrix(this.w); this.flip = this.w.determinant() < 0; this.b = this.p.length / 3; }
  vert(x, y, z, nx, ny, nz, u = 0, v = 0, wear = 0) {
    _v.set(x, y, z).applyMatrix4(this.w); _n.set(nx, ny, nz).applyMatrix3(_nm).normalize();
    this.p.push(_v.x, _v.y, _v.z); this.n.push(_n.x, _n.y, _n.z); this.u.push(u, v); this.c.push(...this.col); this.m.push(this.mt[0], this.mt[1], Math.min(1, this.mt[2] + wear), this.mt[3]); this.e.push(this.em);
  }
  tri(a, b, c) { this.flip ? this.i.push(this.b + a, this.b + c, this.b + b) : this.i.push(this.b + a, this.b + b, this.b + c); }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
  /** chamfered box, chamfer faces get extra wear */
  box(m, sx, sy, sz, ch = 0.004, uvRect = null) {
    this._x(m); const h = [sx / 2, sy / 2, sz / 2]; ch = Math.min(ch, h[0] * 0.8, h[1] * 0.8, h[2] * 0.8); let k = 0; const P = [0, 0, 0], N = [0, 0, 0];
    for (let a = 0; a < 3; a++) for (const s of [-1, 1]) { const b = (a + 1) % 3, c = (a + 2) % 3, q = [];
      for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { P[a] = s * h[a]; P[b] = i * (h[b] - ch); P[c] = j * (h[c] - ch); N[0] = N[1] = N[2] = 0; N[a] = s;
        let u = 0, v = 0; if (uvRect && a === 2 && s === 1) { u = uvRect[0] + (P[0] / (2 * (h[0] - ch)) + 0.5) * uvRect[2]; v = uvRect[1] + (P[1] / (2 * (h[1] - ch)) + 0.5) * uvRect[3]; }
        this.vert(P[0], P[1], P[2], N[0], N[1], N[2], u, v); q.push(k++); }
      s > 0 ? this.quad(q[0], q[1], q[2], q[3]) : this.quad(q[3], q[2], q[1], q[0]); }
    if (ch > 0.0011) for (let a = 0; a < 3; a++) for (const i of [-1, 1]) for (const j of [-1, 1]) { // 12 edges
      const b = (a + 1) % 3, c = (a + 2) % 3, k0 = this.p.length / 3 - this.b; N[a] = 0; N[b] = i; N[c] = j;
      for (const s of [-1, 1]) { P[a] = s * (h[a] - ch); P[b] = i * h[b]; P[c] = j * (h[c] - ch); this.vert(...P, ...N, 0, 0, 0.35); P[b] = i * (h[b] - ch); P[c] = j * h[c]; this.vert(...P, ...N, 0, 0, 0.35); }
      i * j > 0 ? this.quad(k0 + 1, k0 + 3, k0 + 2, k0) : this.quad(k0, k0 + 2, k0 + 3, k0 + 1); }
    if (ch > 0.0011) for (const i of [-1, 1]) for (const j of [-1, 1]) for (const l of [-1, 1]) { const k0 = this.p.length / 3 - this.b, X = h[0] - ch, Y = h[1] - ch, Z = h[2] - ch; this.vert(i * h[0], j * Y, l * Z, i, j, l, 0, 0, 0.45); this.vert(i * X, j * h[1], l * Z, i, j, l, 0, 0, 0.45); this.vert(i * X, j * Y, l * h[2], i, j, l, 0, 0, 0.45); i * j * l > 0 ? this.tri(k0, k0 + 1, k0 + 2) : this.tri(k0, k0 + 2, k0 + 1); }
    return this;
  }
  /** lathe about +Y; prof = [[r,y],...] bottom to top on the outside; hard edges between segments */
  lathe(m, prof, seg = 16, { smooth = false, wear = 0, a0 = 0, a1 = Math.PI * 2 } = {}) {
    this._x(m); let k = 0;
    const nrm = []; for (let i = 0; i < prof.length - 1; i++) { const dr = prof[i + 1][0] - prof[i][0], dy = prof[i + 1][1] - prof[i][1], l = Math.hypot(dr, dy) || 1; nrm.push([dy / l, -dr / l]); }
    for (let i = 0; i < prof.length - 1; i++) { if (prof[i][0] === prof[i + 1][0] && prof[i][1] === prof[i + 1][1]) continue;
      const n0 = smooth && i > 0 ? [nrm[i][0] + nrm[i - 1][0], nrm[i][1] + nrm[i - 1][1]] : nrm[i], n1 = smooth && i < nrm.length - 1 ? [nrm[i][0] + nrm[i + 1][0], nrm[i][1] + nrm[i + 1][1]] : nrm[i];
      for (let s = 0; s <= seg; s++) { const a = a0 + (a1 - a0) * s / seg, ca = Math.cos(a), sa = Math.sin(a);
        this.vert(prof[i][0] * ca, prof[i][1], prof[i][0] * sa, n0[0] * ca, n0[1], n0[0] * sa, 0, 0, wear); this.vert(prof[i + 1][0] * ca, prof[i + 1][1], prof[i + 1][0] * sa, n1[0] * ca, n1[1], n1[0] * sa, 0, 0, wear); }
      for (let s = 0; s < seg; s++) { const o = k + s * 2; this.quad(o, o + 1, o + 3, o + 2); } k += (seg + 1) * 2; }
    return this;
  }
  cyl(m, r, h, seg = 14, ch = 0) { return this.lathe(m, ch ? [[0, 0], [r - ch, 0], [r, ch], [r, h - ch], [r - ch, h], [0, h]] : [[0, 0], [r, 0], [r, h], [0, h]], seg); }
  sphere(m, r, seg = 12, half = false) { const pr = [], n = half ? seg / 2 : seg; for (let i = 0; i <= n; i++) { const a = (half ? 0 : -Math.PI / 2) + (half ? Math.PI / 2 : Math.PI) * i / n; pr.push([Math.max(0, r * Math.cos(a)), r * Math.sin(a)]); } return this.lathe(m, pr, seg, { smooth: true }); }
  /** torus around +Y */
  torus(m, R, r, seg = 28, sides = 8, wear = 0) {
    this._x(m); for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a); for (let j = 0; j <= sides; j++) { const b = j / sides * Math.PI * 2, cb = Math.cos(b), sb = Math.sin(b); this.vert((R + r * cb) * ca, r * sb, (R + r * cb) * sa, cb * ca, sb, cb * sa, 0, 0, wear); } }
    const w = sides + 1; for (let i = 0; i < seg; i++) for (let j = 0; j < sides; j++) this.quad(i * w + j, i * w + j + 1, (i + 1) * w + j + 1, (i + 1) * w + j); return this;
  }
  /** disc facing +Y ... with atlas rect uv (u,v,du,dv), up on the face = -Z */
  disc(m, r, uv, seg = 32) { this._x(m); this.vert(0, 0, 0, 0, 1, 0, uv[0] + uv[2] / 2, uv[1] + uv[3] / 2);
    for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2, x = Math.cos(a), z = Math.sin(a); this.vert(x * r, 0, z * r, 0, 1, 0, uv[0] + uv[2] * (0.5 + x * 0.5), uv[1] + uv[3] * (0.5 - z * 0.5)); if (i) this.tri(0, i + 1, i); } return this; }
  /** round pipe through points, bends rounded with radius br */
  tube(pts, r, { br = 0.07, seg = 9, step = 0.35, bend = 5 } = {}) {
    const P = pts.map((p) => new THREE.Vector3(...p)), path = [P[0].clone()];
    for (let i = 1; i < P.length - 1; i++) { const a = P[i - 1].clone().sub(P[i]), b = P[i + 1].clone().sub(P[i]), la = a.length(), lb = b.length(); a.normalize(); b.normalize(); const d = Math.min(br, la * 0.49, lb * 0.49);
      const A = P[i].clone().addScaledVector(a, d), B = P[i].clone().addScaledVector(b, d); for (let k = 0; k <= bend; k++) { const t = k / bend; path.push(new THREE.Vector3().addScaledVector(A, (1 - t) * (1 - t)).addScaledVector(P[i], 2 * t * (1 - t)).addScaledVector(B, t * t)); } }
    path.push(P[P.length - 1].clone()); this._x(null);
    const tan = new THREE.Vector3(), nrm = new THREE.Vector3(), bin = new THREE.Vector3(), prev = new THREE.Vector3(); const w = seg + 1;
    for (let i = 0; i < path.length; i++) { tan.copy(path[Math.min(i + 1, path.length - 1)]).sub(path[Math.max(0, i - 1)]).normalize();
      if (!i) nrm.set(Math.abs(tan.y) > 0.9 ? 1 : 0, Math.abs(tan.y) > 0.9 ? 0 : 1, 0); else nrm.copy(prev); nrm.addScaledVector(tan, -nrm.dot(tan)).normalize(); prev.copy(nrm); bin.crossVectors(tan, nrm);
      for (let j = 0; j <= seg; j++) { const a = j / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), x = nrm.x * c + bin.x * s, y = nrm.y * c + bin.y * s, z = nrm.z * c + bin.z * s; this.vert(path[i].x + x * r, path[i].y + y * r, path[i].z + z * r, x, y, z); }
      if (i) for (let j = 0; j < seg; j++) this.quad((i - 1) * w + j, (i - 1) * w + j + 1, i * w + j + 1, i * w + j); }
    return this;
  }
  /** pipe flange with bolts, centred at p along dir */
  flange(p, dir, r, bolts = 6) { const m = along(p, dir), R = r * 1.55 + 0.008; this.lathe(m, [[r, -0.014], [R - 0.003, -0.014], [R, -0.010], [R, 0.010], [R - 0.003, 0.014], [r, 0.014]], 14, { wear: 0.1 });
    for (let i = 0; i < bolts; i++) { const a = i / bolts * Math.PI * 2, rr = (r + R) / 2 + 0.002; this.lathe(m.clone().multiply(M4(Math.cos(a) * rr, -0.021, Math.sin(a) * rr)), [[0, 0], [0.0065, 0], [0.0065, 0.042], [0, 0.042]], 5); } return this; }
  /** hand wheel around +Y at height 0 with stem below */
  wheel(m, R, { rim = 0.011, spokes = 5, stem = 0.08, dish = 0.02, stemMat = null } = {}) {
    this.push(m); this.torus(null, R, rim, Math.max(20, Math.round(R * 120)), 7, 0.15);
    for (let i = 0; i < spokes; i++) { const a = i / spokes * Math.PI * 2 + 0.3, c = Math.cos(a), s = Math.sin(a); this.tube([[c * R * 0.12, -dish, s * R * 0.12], [c * R * 0.55, -dish * 0.8, s * R * 0.55], [c * R * 0.98, 0, s * R * 0.98]], rim * 0.72, { seg: 6, br: 0.03, bend: 2 }); }
    this.lathe(null, [[R * 0.18, -dish - 0.014], [R * 0.2, -dish - 0.008], [R * 0.2, -dish + 0.012], [R * 0.12, -dish + 0.018], [0.008, -dish + 0.018], [0.008, -dish + 0.03], [0, -dish + 0.03]], 12);
    if (stemMat) this.set(stemMat); if (stem) this.lathe(null, [[0.009, -stem - dish], [0.009, -dish]], 8); this.pop(); return this;
  }
  geometry(sortFrom = null, near = null) {
    const g = new THREE.BufferGeometry(), n = this.p.length / 3; let idx = this.i;
    if (sortFrom) { // the eye never moves far: front-to-back triangle order kills nearly all overdraw
      const m = idx.length / 3, d = new Float32Array(m), o = new Uint32Array(m), p = this.p; for (let t = 0; t < m; t++) { let q = 0; for (let k = 0; k < 3; k++) { const j = idx[t * 3 + k] * 3; q += Math.hypot(p[j] - sortFrom[0], p[j + 1] - sortFrom[1], p[j + 2] - sortFrom[2]); } d[t] = q; o[t] = t; }
      const far = new Uint8Array(m); if (near) { let c = 0; for (let t = 0; t < m; t++) { const j = idx[t * 3] * 3; far[t] = near(p[j], p[j + 1], p[j + 2], this.n[j], this.n[j + 1], this.n[j + 2]) ? 0 : 1; c += far[t] ? 0 : 3; } g.userData.casters = c; } // shadow casters first: the shadow pass draws only that range
      o.sort((a, b) => far[a] - far[b] || d[a] - d[b]); const s = new Uint32Array(idx.length); for (let t = 0; t < m; t++) for (let k = 0; k < 3; k++) s[t * 3 + k] = idx[o[t] * 3 + k]; idx = s; }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.n), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.u), 2));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.c), 3)); g.setAttribute('aMat', new THREE.BufferAttribute(new Float32Array(this.m), 4)); g.setAttribute('aEm', new THREE.BufferAttribute(new Float32Array(this.e), 1));
    g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), 1)); return g;
  }
}
