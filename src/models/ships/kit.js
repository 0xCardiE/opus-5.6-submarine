// Geometry kit for the ship models. Builder space is (x = starboard, y = up, f = forward); emitted vertices use z = -f (bow toward -z).
import * as THREE from 'three';
/** surface classes understood by shipmaterial.js */
export const ID = { HULL: 0, WALL: 1, WOOD: 2, STEELDECK: 3, METAL: 4, DARK: 5, CANVAS: 6, LENS: 7, BRONZE: 8, FLIGHT: 9, INTERIOR: 10, FLAG: 11, LINO: 12 };
/** wall styles (aMat.w) */
export const MAX_PARTS = 12;
export const WS = { PLAIN: 0, PORTS: 1, BRIDGE: 2, PROM: 3, HANGAR: 4, CASEMATE: 5 };
const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const _m = new THREE.Matrix4();
export class Kit {
  /** q: 1 = full detail, 0 = distant version */
  constructor(q = 1) {
    this.q = q; this.p = []; this.n = []; this.c = []; this.m = []; this.idx = []; this.nv = 0;
    this.lp = []; this.lq = []; this.ls = []; this.lc = []; this.li = []; this.ln = 0;
    this.M = new THREE.Matrix4(); this.stack = []; this.tur = 0; this.pivots = []; this.prt = 0; this.parts = [];
    this.id = ID.METAL; this.col = [0.2, 0.2, 0.2]; this.st = 0;
    this.anchors = { funnels: [], guns: [], searchlight: null, bow: null, stern: null, bridge: null, racks: null };
  }
  set(id, col, st = 0) { this.id = id; if (col) this.col = col; this.st = st; return this; }
  seg(n) { return this.q ? n : Math.max(5, Math.round(n * 0.5)); }
  /** local frame at x,y,f. yaw clockwise from forward, pitch up + */
  at(x, y, f, yaw, fn, pitch = 0) {
    this.stack.push(this.M.clone());
    this.M.multiply(_m.makeTranslation(x, y, f)); if (yaw) this.M.multiply(_m.makeRotationY(yaw)); if (pitch) this.M.multiply(_m.makeRotationX(-pitch));
    fn(this); this.M = this.stack.pop(); return this;
  }
  both(fn) { fn(1); fn(-1); return this; }
  /** everything until end() belongs to a part that can come down (mast, funnel, bridge): foot at x,y,f; o.h height, o.r half width. A second call close to the first adds to the same part */
  begin(base, x, y, f, o = {}) {
    (this.pstack || (this.pstack = [])).push(this.prt); const w = this.pt(x, y, f); let i = this.parts.findIndex((p) => p.base === base && Math.abs(p.z - w.z) < 2);
    if (i < 0) { if (this.parts.length >= MAX_PARTS - 1) return this; i = this.parts.push({ base, x: w.x, y: w.y, z: w.z, h: o.h || 6, r: o.r || 0, links: null }) - 1; }
    this.prt = i + 1; return this;
  }
  end() { this.prt = this.pstack.pop(); return this; }
  /** the part that carries a wire end */
  holder(p) { const w = this.pt(...p); return this.parts.findIndex((q) => !q.links && Math.abs(q.z - w.z) < 2.6 && Math.abs(q.x - w.x) < 6 && w.y > q.y + 3 && q.base !== 'bridge'); }
  pt(x, y, f) { _v.set(x, y, f).applyMatrix4(this.M); return new THREE.Vector3(_v.x, _v.y, -_v.z); }
  /** rotating gun mount; geometry in fn points forward and is baked at the rest bearing */
  turret(x, y, f, rest, fn, kind = 'gun') {
    if (this.pivots.length >= 8) { this.at(x, y, f, rest, fn); return; }
    const w = this.pt(x, y, f); this.pivots.push({ x: w.x, z: w.z, rest, kind }); this.tur = this.pivots.length;
    this.anchors.guns.push(new THREE.Vector3(w.x, w.y + 2, w.z)); this.at(x, y, f, rest, fn); this.tur = 0;
  }
  vert(x, y, f, nx, ny, nf, a = 0, b = 0) {
    _v.set(x, y, f).applyMatrix4(this.M); _n.set(nx, ny, nf).transformDirection(this.M);
    this.p.push(_v.x, _v.y, -_v.z); this.n.push(_n.x, _n.y, -_n.z);
    this.c.push(this.col[0], this.col[1], this.col[2], this.tur + 16 * this.prt); this.m.push(this.id, a, b, this.st); return this.nv++;
  }
  tri(a, b, c) { // winding follows the vertex normals
    const p = this.p, n = this.n;
    _a.set(p[b * 3] - p[a * 3], p[b * 3 + 1] - p[a * 3 + 1], p[b * 3 + 2] - p[a * 3 + 2]); _b.set(p[c * 3] - p[a * 3], p[c * 3 + 1] - p[a * 3 + 1], p[c * 3 + 2] - p[a * 3 + 2]);
    _c.crossVectors(_a, _b); if (_c.lengthSq() < 1e-10) return;
    const d = _c.x * (n[a * 3] + n[b * 3] + n[c * 3]) + _c.y * (n[a * 3 + 1] + n[b * 3 + 1] + n[c * 3 + 1]) + _c.z * (n[a * 3 + 2] + n[b * 3 + 2] + n[c * 3 + 2]);
    if (d >= 0) this.idx.push(a, b, c); else this.idx.push(a, c, b);
  }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
  /** outline [[x,f]...] extruded y0..y1. opts: top (id|false), topCol, bottom, inset (top shrink m), style, cx/cf shrink centre, dfTop (top shift forward) */
  prism(o, y0, y1, opts = {}) {
    const N = o.length, h = y1 - y0; let A = 0; for (let i = 0; i < N; i++) { const p = o[i], q = o[(i + 1) % N]; A += p[0] * q[1] - q[0] * p[1]; }
    const s = A > 0 ? 1 : -1, en = [], sv = [this.id, this.col, this.st]; if (opts.style !== undefined) this.st = opts.style;
    for (let i = 0; i < N; i++) { const p = o[i], q = o[(i + 1) % N], dx = q[0] - p[0], df = q[1] - p[1], l = Math.hypot(dx, df) || 1; en.push([df / l * s, -dx / l * s]); }
    let top = o; const dfT = opts.dfTop || 0;
    if (opts.inset || dfT) { let cx = 0, cf = 0; for (const p of o) { cx += p[0] / N; cf += p[1] / N; } top = o.map((p) => { const dx = p[0] - cx, df = p[1] - cf, l = Math.hypot(dx, df) || 1, k = 1 - (opts.inset || 0) / l; return [cx + dx * k, cf + df * k + dfT]; }); }
    const ny = opts.inset ? opts.inset / Math.max(h, 0.1) : 0;
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N, e = en[i], pr = en[(i + N - 1) % N], nx = en[j];
      const n0 = e[0] * pr[0] + e[1] * pr[1] > 0.72 ? [e[0] + pr[0], e[1] + pr[1]] : e, n1 = e[0] * nx[0] + e[1] * nx[1] > 0.72 ? [e[0] + nx[0], e[1] + nx[1]] : e;
      const a = this.vert(o[i][0], y0, o[i][1], n0[0], ny, n0[1], 0, h), b = this.vert(o[j][0], y0, o[j][1], n1[0], ny, n1[1], 0, h);
      const c = this.vert(top[j][0], y1, top[j][1], n1[0], ny, n1[1], h, h), d = this.vert(top[i][0], y1, top[i][1], n0[0], ny, n0[1], h, h); this.quad(a, b, c, d);
    }
    const cap = (out, y, dir) => { const f = THREE.ShapeUtils.triangulateShape(out.map((p) => new THREE.Vector2(p[0], p[1])), []), v = out.map((p) => this.vert(p[0], y, p[1], 0, dir, 0)); for (const t of f) this.tri(v[t[0]], v[t[1]], v[t[2]]); };
    if (opts.bottom) cap(o, y0, -1);
    if (opts.top !== false) { if (opts.top !== undefined && opts.top !== true) this.id = opts.top; if (opts.topCol) this.col = opts.topCol; this.st = 0; cap(top, y1, 1); }
    [this.id, this.col, this.st] = sv; return this;
  }
  /** box centred on x,f standing on y */
  box(x, y, f, w, h, l, opts = {}) { return this.prism([[x - w / 2, f - l / 2], [x + w / 2, f - l / 2], [x + w / 2, f + l / 2], [x - w / 2, f + l / 2]], y, y + h, opts); }
  /** deckhouse outline with rounded corners. rf/rb = corner radius front/back */
  rr(x, f, w, l, rf = 1, rb = 0.3) {
    const o = [], n = this.q ? 6 : 3, W = w / 2, H = l / 2, m = Math.min(W, H) * 0.999; rf = Math.min(rf, m); rb = Math.min(rb, m);
    const arc = (cx, cf, r, a0) => { for (let i = 0; i <= n; i++) { const a = a0 + (i / n) * Math.PI / 2; o.push([cx + Math.cos(a) * r, cf + Math.sin(a) * r]); } };
    arc(x + W - rf, f + H - rf, rf, 0); arc(x - W + rf, f + H - rf, rf, Math.PI / 2); arc(x - W + rb, f - H + rb, rb, Math.PI); arc(x + W - rb, f - H + rb, rb, Math.PI * 1.5); return o;
  }
  /** generalised tube through points; radii per point; opts: ax (x scale), n sides, caps, open, dark (inner lining) */
  sweep(P, R, n = 10, opts = {}) {
    n = this.seg(n); const pts = P.map((p) => new THREE.Vector3(...p)), T = new THREE.Vector3(), U = new THREE.Vector3(), V = new THREE.Vector3(), rings = [];
    for (let i = 0; i < pts.length; i++) {
      T.subVectors(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]).normalize();
      if (i === 0) { if (Math.abs(T.y) > 0.9) U.set(1, 0, 0); else U.set(0, 1, 0); }
      V.crossVectors(T, U).normalize(); U.crossVectors(V, T).normalize();
      const r = Array.isArray(R) ? R[i] : R, r2 = r * (opts.ax || 1), ring = [];
      for (let j = 0; j <= n; j++) { const a = j / n * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), nx = U.x * c / r + V.x * s / r2, ny = U.y * c / r + V.y * s / r2, nf = U.z * c / r + V.z * s / r2;
        ring.push(this.vert(pts[i].x + U.x * c * r + V.x * s * r2, pts[i].y + U.y * c * r + V.y * s * r2, pts[i].z + U.z * c * r + V.z * s * r2, nx * 1e2, ny * 1e2, nf * 1e2, i ? 1 : 0, 9)); }
      rings.push(ring);
    }
    for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < n; j++) this.quad(rings[i][j], rings[i][j + 1], rings[i + 1][j + 1], rings[i + 1][j]);
    if (opts.caps !== false) for (const e of [0, pts.length - 1]) {
      const q = pts[e], q2 = pts[e ? e - 1 : 1], t = new THREE.Vector3().subVectors(q, q2).normalize(), base = rings[e], sv = [this.id, this.col]; if (opts.dark && e) { this.id = ID.DARK; this.col = [0.006, 0.006, 0.006]; }
      const c = this.vert(q.x, q.y, q.z, t.x, t.y, t.z), rim = base.map((k) => { const x = this.p[k * 3], y = this.p[k * 3 + 1], z = this.p[k * 3 + 2]; this.p.push(x, y, z); const nn = this.n; const w = (c) * 3; nn.push(nn[w], nn[w + 1], nn[w + 2]); this.c.push(this.col[0], this.col[1], this.col[2], this.tur + 16 * this.prt); this.m.push(this.id, 0, 0, 0); return this.nv++; });
      for (let j = 0; j < n; j++) this.tri(c, rim[j], rim[j + 1]); [this.id, this.col] = sv;
    }
    return this;
  }
  tube(a, b, r0, r1 = r0, n = 8, opts) { return this.sweep([a, b], [r0, r1], n, opts); }
  cyl(x, y, f, r0, r1, h, n = 14, opts) { return this.sweep([[x, y, f], [x, y + h, f]], [r0, r1], n, opts); }
  /** thin member: becomes an anti-aliased line when it would be sub-pixel */
  rod(a, b, r, r1 = r) { if (r < 0.07 || (!this.q && r < 0.3)) return this.line(a, b, r * 2, r1 * 2); return this.tube(a, b, r, r1, 6, { caps: r > 0.15 }); }
  ball(x, y, f, rx, ry, rf, n = 10, half = false) {
    n = this.seg(n); const m = Math.max(3, n >> 1), rows = [];
    for (let i = 0; i <= m; i++) { const t = half ? i / m * Math.PI / 2 : i / m * Math.PI, row = []; for (let j = 0; j <= n; j++) { const a = j / n * Math.PI * 2, sx = Math.sin(t) * Math.cos(a), sy = Math.cos(t), sf = Math.sin(t) * Math.sin(a); row.push(this.vert(x + sx * rx, y + sy * ry, f + sf * rf, sx / rx, sy / ry, sf / rf)); } rows.push(row); }
    for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) this.quad(rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j]); return this;
  }
  /** flat patch from 4 corner points, facing nrm */
  patch(P, nrm, uv) { const v = P.map((p, i) => this.vert(p[0], p[1], p[2], nrm[0], nrm[1], nrm[2], uv ? uv[i][0] : 0, uv ? uv[i][1] : 0)); this.quad(v[0], v[1], v[2], v[3]); return this; }
  line(a, b, w = 0.04, w1 = w, col = this.col) {
    const A = this.pt(...a), B = this.pt(...b), k = this.ln; const T = this.tur + 16 * this.prt;
    for (const [e, s] of [[0, -1], [0, 1], [1, 1], [1, -1]]) { const P = e ? B : A, Q = e ? A : B; this.lp.push(P.x, P.y, P.z); this.lq.push(Q.x, Q.y, Q.z); this.ls.push(e ? -s : s, e ? w1 : w, T); this.lc.push(col[0], col[1], col[2]); }
    this.li.push(k, k + 1, k + 2, k, k + 2, k + 3); this.ln += 4; return this;
  }
  /** sagging wire */
  wire(a, b, sag = 0, w = 0.035, col) {
    if (!this.prt) { const L = [this.holder(a), this.holder(b)].filter((i) => i >= 0); if (L.length) { // comes down with either mast and then lies on the deck
      const id = L.join(); let i = this.parts.findIndex((p) => p.links && p.links.join() === id); if (i < 0 && this.parts.length < MAX_PARTS - 1) i = this.parts.push({ base: 'wire', x: 0, y: Math.min(...L.map((j) => this.parts[j].y)) + 0.4, z: 0, h: 1, r: 0, links: L }) - 1;
      if (i >= 0) { this.prt = i + 1; this.wire(a, b, sag, w, col); this.prt = 0; return this; } } }
    const n = sag && this.q ? 6 : 1; let p = a; for (let i = 1; i <= n; i++) { const t = i / n, q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]; this.line(p, q, w, w, col); p = q; } return this; }
  /** guard rail through points (closed optional) */
  rail(P, h = 1.05, step = 2, closed = false) {
    const Q = closed ? [...P, P[0]] : P;
    for (let i = 0; i + 1 < Q.length; i++) { const a = Q[i], b = Q[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(1, Math.round(L / step));
      for (const k of this.q ? [1, 0.66, 0.33] : [1, 0.5]) this.line([a[0], a[1] + h * k, a[2]], [b[0], b[1] + h * k, b[2]], k === 1 ? 0.045 : 0.025);
      if (this.q) for (let j = 0; j < n; j++) { const t = j / n, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, f = a[2] + (b[2] - a[2]) * t; this.line([x, y, f], [x, y + h, f], 0.045); } }
    return this;
  }
  build() {
    const g = new THREE.BufferGeometry(), F = (a, n) => new THREE.BufferAttribute(new Float32Array(a), n);
    g.setAttribute('position', F(this.p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(this.n.map((v) => Math.max(-127, Math.min(127, Math.round(v * 127))))), 3, true));
    const c = new Uint8Array(this.c.length); for (let i = 0; i < c.length; i++) c[i] = i % 4 === 3 ? this.c[i] : Math.round(Math.sqrt(Math.min(1, Math.max(0, this.c[i]))) * 255);
    g.setAttribute('aCol', new THREE.BufferAttribute(c, 4, false)); g.setAttribute('aMat', F(this.m, 4)); g.setIndex(this.nv > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.idx), 1) : new THREE.BufferAttribute(new Uint16Array(this.idx), 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    const l = new THREE.BufferGeometry(); l.setAttribute('position', F(this.lp, 3)); l.setAttribute('aOther', F(this.lq, 3)); l.setAttribute('aSide', F(this.ls, 3)); l.setAttribute('aCol', F(this.lc, 3)); l.setIndex(this.li.slice()); l.boundingSphere = g.boundingSphere;
    return { geo: g, lines: l, pivots: this.pivots, parts: this.parts, anchors: this.anchors, tris: this.idx.length / 3 };
  }
}
