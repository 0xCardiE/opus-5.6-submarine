// Crew figures: signed distance fields polygonised with naive surface nets. Seen only in dim, raking light.
// SDF primitives and smooth minimum after Inigo Quilez, https://iquilezles.org/articles/distfunctions/
import * as THREE from 'three';
import { T } from './geom.js';
const len = Math.hypot, mix = (a, b, t) => a + (b - a) * t, cl = (x) => Math.min(1, Math.max(0, x));
export const cone = (a, b, r1, r2, m, k = 0.03) => ({ k, m, d: (x, y, z) => { const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2], t = cl((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)); return len(px - bx * t, py - by * t, pz - bz * t) - mix(r1, r2, t); } });
export const ell = (c, r, m, k = 0.03) => ({ k, m, d: (x, y, z) => { const px = x - c[0], py = y - c[1], pz = z - c[2], k0 = len(px / r[0], py / r[1], pz / r[2]), k1 = len(px / r[0] ** 2, py / r[1] ** 2, pz / r[2] ** 2); return k1 < 1e-6 ? -Math.min(...r) : k0 * (k0 - 1) / k1; } });
export const slab = (c, r, h, m, k = 0.01, tilt = 0) => ({ k, m, d: (x, y, z) => { const px = x - c[0], pz = z - c[2], py = y - c[1] - pz * tilt; const q = len(px, pz) - r, w = Math.abs(py) - h; return Math.min(Math.max(q, w), 0) + len(Math.max(q, 0), Math.max(w, 0)) - 0.006; } });
export function mesh(prims, mats, cell, disp) {
  const lo = [9, 9, 9], hi = [-9, -9, -9], f = (x, y, z) => { let d = 9; for (const p of prims) { const e = p.d(x, y, z), h = cl(0.5 + 0.5 * (d - e) / p.k); d = d > 8 ? e : mix(d, e, h) - p.k * h * (1 - h); } return d - (disp ? disp(x, y, z) : 0); };
  for (let i = -20; i <= 20; i++) for (let j = -2; j <= 40; j++) for (let k = -20; k <= 20; k++) { const x = i * 0.05, y = j * 0.05, z = k * 0.05; if (f(x, y, z) < 0.05) { lo[0] = Math.min(lo[0], x); lo[1] = Math.min(lo[1], y); lo[2] = Math.min(lo[2], z); hi[0] = Math.max(hi[0], x); hi[1] = Math.max(hi[1], y); hi[2] = Math.max(hi[2], z); } }
  for (let a = 0; a < 3; a++) { lo[a] -= 0.06; hi[a] += 0.06; } const n = lo.map((v, a) => Math.ceil((hi[a] - v) / cell) + 1), [nx, ny, nz] = n, D = new Float32Array(nx * ny * nz), id = (i, j, k) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) D[id(i, j, k)] = f(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
  const V = new Int32Array(D.length).fill(-1), P = [], N = [], C = [], M = [], I = [];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { let sx = 0, sy = 0, sz = 0, c = 0; const v = (a, b, e) => D[id(i + a, j + b, k + e)];
    const edge = (a0, b0, c0, a1, b1, c1) => { const u = v(a0, b0, c0), w = v(a1, b1, c1); if (u < 0 !== w < 0) { const t = u / (u - w); sx += mix(a0, a1, t); sy += mix(b0, b1, t); sz += mix(c0, c1, t); c++; } };
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) { edge(0, a, b, 1, a, b); edge(a, 0, b, a, 1, b); edge(a, b, 0, a, b, 1); } if (!c) continue;
    const x = lo[0] + (i + sx / c) * cell, y = lo[1] + (j + sy / c) * cell, z = lo[2] + (k + sz / c) * cell, e = 0.004; V[id(i, j, k)] = P.length / 3; P.push(x, y, z); const gx = f(x + e, y, z) - f(x - e, y, z), gy = f(x, y + e, z) - f(x, y - e, z), gz = f(x, y, z + e) - f(x, y, z - e), l = len(gx, gy, gz) || 1; N.push(gx / l, gy / l, gz / l);
    let bd = 9, bm = 0; for (const p of prims) { const q = p.d(x, y, z) - (p.pri || 0); if (q < bd) { bd = q; bm = p.m; } } const mt = mats[bm]; C.push(...mt.c); M.push(mt.r, 0, 0.1, mt.t); }
  const q4 = (a, b, c, d, fl) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; fl ? I.push(a, b, c, a, c, d) : I.push(a, c, b, a, d, c); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const s = D[id(i, j, k)] < 0;
    if (s !== D[id(i + 1, j, k)] < 0) q4(V[id(i, j - 1, k - 1)], V[id(i, j, k - 1)], V[id(i, j, k)], V[id(i, j - 1, k)], s);
    if (s !== D[id(i, j + 1, k)] < 0) q4(V[id(i - 1, j, k - 1)], V[id(i - 1, j, k)], V[id(i, j, k)], V[id(i, j, k - 1)], s);
    if (s !== D[id(i, j, k + 1)] < 0) q4(V[id(i - 1, j - 1, k)], V[id(i, j - 1, k)], V[id(i, j, k)], V[id(i - 1, j, k)], s); }
  const g = new THREE.BufferGeometry(), nV = P.length / 3; g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(nV * 2), 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('aMat', new THREE.Float32BufferAttribute(M, 4)); g.setAttribute('aEm', new THREE.BufferAttribute(new Float32Array(nV), 1)); g.setIndex(I); return g;
}
export const SK = { c: [0.36, 0.19, 0.125], r: 0.48, t: T.SKIN }, HAIR = { c: [0.03, 0.019, 0.012], r: 0.7, t: T.CLOTH }, LEA = { c: [0.040, 0.030, 0.024], r: 0.40, t: T.CLOTH }, KNIT = { c: [0.21, 0.19, 0.145], r: 0.95, t: T.KNIT }, NAVY = { c: [0.028, 0.033, 0.046], r: 0.85, t: T.CLOTH }, WHITE = { c: [0.42, 0.40, 0.34], r: 0.85, t: T.CLOTH }, TROU = { c: [0.05, 0.052, 0.050], r: 0.9, t: T.CLOTH }, BOOT = { c: [0.012, 0.010, 0.009], r: 0.35, t: T.CLOTH }, GREY = { c: [0.10, 0.11, 0.10], r: 0.9, t: T.CLOTH };
export const wr = (a) => (x, y, z) => a * (Math.sin(x * 31 + Math.sin(y * 23) * 2.1 + z * 9) * Math.sin(y * 27 + z * 19 + Math.sin(x * 14) * 1.7)) + a * 0.5 * Math.sin(y * 61 + x * 24 + Math.sin(z * 33) * 2);
// head in its own frame: origin = base of the skull, looks along -z
export function head(hat, beard) { // materials: 0 skin 1 hair 2 hat 3 visor
  const p = [ell([0, 0.105, 0.005], [0.076, 0.100, 0.097], 0, 0.02), ell([0, 0.04, -0.040], [0.054, 0.062, 0.058], 0, 0.03), cone([0, -0.07, 0.022], [0, 0.03, 0.012], 0.056, 0.054, 0, 0.025), cone([0, 0.090, -0.092], [0, 0.058, -0.112], 0.009, 0.014, 0, 0.012), ell([0, 0.103, -0.082], [0.052, 0.012, 0.018], 0, 0.014), ell([0, 0.015, -0.082], [0.024, 0.018, 0.018], 0, 0.02), ell([-0.078, 0.075, 0.006], [0.011, 0.031, 0.020], 0, 0.008), ell([0.078, 0.075, 0.006], [0.011, 0.031, 0.020], 0, 0.008)];
  p.push({ ...ell([0, 0.115, 0.030], [0.081, 0.092, 0.086], 1, 0.008), pri: 0.004 }, { ...ell([0, 0.045, 0.050], [0.060, 0.050, 0.050], 1, 0.02), pri: 0.002 });
  if (beard) p.push({ ...ell([0, 0.012, -0.052], [0.062, 0.050, 0.055], 1, 0.02), pri: 0.004 }, { ...ell([0, 0.044, -0.098], [0.032, 0.010, 0.014], 1, 0.01), pri: 0.006 });
  if (hat === 'cap') p.push({ ...slab([0, 0.152, 0.004], 0.088, 0.021, 3, 0.004, 0.10), pri: 0.004 }, { ...ell([0, 0.196, 0.004], [0.128, 0.030, 0.128], 2, 0.012), pri: 0.006 }, { ...ell([0, 0.213, -0.045], [0.085, 0.030, 0.055], 2, 0.03), pri: 0.006 }, { ...ell([0, 0.132, -0.103], [0.070, 0.0075, 0.050], 3, 0.004), pri: 0.006 });
  if (hat === 'knit') p.push({ ...ell([0, 0.140, 0.012], [0.090, 0.085, 0.098], 2, 0.006), pri: 0.008 }, { ...slab([0, 0.128, 0.010], 0.089, 0.018, 2, 0.008, 0.18), pri: 0.008 });
  if (hat === 'side') p.push({ ...ell([0, 0.176, 0.006], [0.074, 0.056, 0.112], 2, 0.006), pri: 0.008 }, { ...ell([0, 0.150, 0.006], [0.086, 0.028, 0.110], 2, 0.006), pri: 0.008 });
  return p; }
export function buildCrew() {
  const seated = (m, o = {}) => mesh([ell([0, 0.52, 0.01], [0.175, 0.13, 0.15], 1, 0.05), cone([0, 0.58, 0.02], [0, 0.98, 0.0 + (o.lean || 0)], 0.150, 0.165, 0, 0.09), ell([0, 0.98, 0.015 + (o.lean || 0)], [0.205, 0.17, 0.125], 0, 0.06), cone([-0.17, 1.075, 0.01 + (o.lean || 0)], [0.17, 1.075, 0.01 + (o.lean || 0)], 0.074, 0.074, 0, 0.05), cone([0, 1.09, 0.01 + (o.lean || 0)], [0, 1.185, -0.004 + (o.lean || 0)], 0.080, 0.066, 2, 0.02),
    cone([-0.205, 1.06, 0 + (o.lean || 0)], [-0.285, 0.83, -0.13], 0.070, 0.055, 0, 0.035), cone([-0.285, 0.83, -0.13], [-0.20, 0.97, -0.44], 0.054, 0.038, 0, 0.02), ell([-0.192, 0.985, -0.485], [0.032, 0.040, 0.048], 3, 0.012), cone([0.205, 1.06, 0 + (o.lean || 0)], [0.29, 0.82, -0.10], 0.070, 0.055, 0, 0.035), cone([0.29, 0.82, -0.10], [0.19, 0.86, -0.44], 0.054, 0.038, 0, 0.02), ell([0.185, 0.865, -0.485], [0.032, 0.040, 0.048], 3, 0.012),
    cone([-0.09, 0.50, -0.03], [-0.16, 0.50, -0.42], 0.092, 0.066, 1, 0.03), cone([-0.16, 0.50, -0.42], [-0.16, 0.09, -0.36], 0.062, 0.050, 1, 0.02), ell([-0.16, 0.045, -0.42], [0.048, 0.050, 0.125], 4, 0.02), cone([0.09, 0.50, -0.03], [0.17, 0.50, -0.42], 0.092, 0.066, 1, 0.03), cone([0.17, 0.50, -0.42], [0.17, 0.09, -0.36], 0.062, 0.050, 1, 0.02), ell([0.17, 0.045, -0.42], [0.048, 0.050, 0.125], 4, 0.02), slab([0, 0.54, 0.02], 0.158, 0.02, 4, 0.01)], m, 0.025, wr(0.0045));
  const stand = mesh([ell([0, 0.94, 0], [0.165, 0.13, 0.125], 1, 0.05), cone([0, 0.90, 0.0], [0, 1.32, -0.005], 0.158, 0.165, 0, 0.08), ell([0, 1.33, 0.01], [0.212, 0.17, 0.13], 0, 0.06), cone([-0.175, 1.43, 0.01], [0.175, 1.43, 0.01], 0.076, 0.076, 0, 0.05), cone([0, 1.45, 0.012], [0, 1.545, 0], 0.090, 0.069, 2, 0.02), slab([0, 0.80, 0], 0.172, 0.035, 0, 0.05),
    cone([0.21, 1.42, 0], [0.33, 1.62, -0.16], 0.072, 0.056, 0, 0.04), cone([0.33, 1.62, -0.16], [0.36, 1.86, -0.26], 0.055, 0.037, 0, 0.02), ell([0.365, 1.915, -0.27], [0.036, 0.046, 0.036], 3, 0.012), cone([-0.215, 1.41, 0.01], [-0.29, 1.12, 0.05], 0.072, 0.056, 0, 0.035), cone([-0.29, 1.12, 0.05], [-0.215, 0.92, -0.10], 0.055, 0.042, 0, 0.02), ell([-0.19, 0.89, -0.13], [0.036, 0.045, 0.04], 3, 0.012),
    cone([-0.09, 0.88, 0], [-0.13, 0.48, -0.03], 0.098, 0.070, 1, 0.03), cone([-0.13, 0.48, -0.03], [-0.13, 0.09, 0.01], 0.068, 0.056, 1, 0.02), ell([-0.14, 0.045, -0.05], [0.05, 0.05, 0.135], 4, 0.02), cone([0.09, 0.88, 0], [0.12, 0.48, 0.0], 0.098, 0.070, 1, 0.03), cone([0.12, 0.48, 0.0], [0.14, 0.09, 0.04], 0.068, 0.056, 1, 0.02), ell([0.15, 0.045, -0.02], [0.05, 0.05, 0.135], 4, 0.02)], [LEA, TROU, KNIT, SK, BOOT], 0.025, wr(0.005));
  const c = 0.0105;
  return [
    { body: seated([KNIT, TROU, KNIT, SK, BOOT], { lean: -0.03 }), head: mesh(head('knit', false), [SK, HAIR, NAVY, BOOT], c), pos: [0.93, 0, -2.06], yaw: 0.0, neck: [0, 1.20, -0.03] },
    { body: seated([LEA, TROU, WHITE, SK, BOOT]), head: mesh(head('side', false), [SK, HAIR, GREY, BOOT], c), pos: [1.50, 0, -2.06], yaw: 0.10, neck: [0, 1.20, 0] },
    { body: seated([GREY, TROU, GREY, SK, BOOT], { lean: -0.05 }), head: mesh(head(null, true), [SK, HAIR, NAVY, BOOT], c), pos: [-1.16, 0, -2.06], yaw: -0.08, neck: [0, 1.20, -0.05] },
    { body: stand, head: mesh(head('cap', true), [SK, HAIR, WHITE, BOOT], c), pos: [-0.98, 0, -1.02], yaw: -0.75, neck: [0, 1.565, 0], officer: true },
  ];
}
