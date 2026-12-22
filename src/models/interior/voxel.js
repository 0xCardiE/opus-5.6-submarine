// The room rasterised into a coarse occupancy volume. The material cone-traces its mip chain for ambient occlusion and soft lamp shadows
// (idea: voxel cone tracing, Crassin et al. 2011).
import * as THREE from 'three';
export const VOX = { min: [-2.4, -0.35, -7.0], size: [4.8, 3.2, 10.4], cell: 0.05 };
export function voxelize(geos, inside) {
  const [sx, sy, sz] = VOX.size.map((s) => Math.round(s / VOX.cell)), d = new Uint8Array(sx * sy * sz), hit = new Uint8Array(d.length), cs = VOX.cell, mn = VOX.min;
  const put = (x, y, z) => { const i = ((x - mn[0]) / cs) | 0, j = ((y - mn[1]) / cs) | 0, k = ((z - mn[2]) / cs) | 0; if (i >= 0 && j >= 0 && k >= 0 && i < sx && j < sy && k < sz) hit[i + sx * (j + sy * k)] = Math.min(255, hit[i + sx * (j + sy * k)] + 60); };
  for (const g of geos) { const p = g.attributes.position.array, em = g.attributes.aEm.array, ix = g.index.array;
    for (let t = 0; t < ix.length; t += 3) { const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3; if (em[ix[t]] > 0) continue;
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
      const n = Math.max(1, Math.ceil(Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(ux - vx, uy - vy, uz - vz)) / 0.04));
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) { const u = (i + 0.33) / (n + 1), v = (j + 0.33) / (n + 1); put(p[a] + ux * u + vx * v, p[a + 1] + uy * u + vy * v, p[a + 2] + uz * u + vz * v); } } }
  for (let k = 0, q = 0; k < sz; k++) for (let j = 0; j < sy; j++) for (let i = 0; i < sx; i++, q++) d[q] = inside(mn[0] + (i + 0.5) * cs, mn[1] + (j + 0.5) * cs, mn[2] + (k + 0.5) * cs) ? hit[q] : 255;
  const tex = new THREE.Data3DTexture(d, sx, sy, sz); tex.format = THREE.RedFormat; tex.type = THREE.UnsignedByteType; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = true; tex.unpackAlignment = 1; tex.needsUpdate = true;
  return tex;
}
/** tileable noise: R fbm, G/B its gradient, A cells + scratches */
export function noiseTexture(S = 512) {
  let s = 12345; const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  const h = new Float32Array(S * S), f = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  for (let o = 0, fr = 4, am = 0.5; o < 7; o++, fr *= 2, am *= 0.52) { const g = new Float32Array(fr * fr).map(rnd); for (let y = 0, i = 0; y < S; y++) { const v = y / S * fr, y0 = v | 0, fy = f(v - y0), a = y0 % fr * fr, b = (y0 + 1) % fr * fr; for (let x = 0; x < S; x++, i++) { const u = x / S * fr, x0 = u | 0, fx = f(u - x0), x1 = (x0 + 1) % fr; h[i] += am * ((g[a + x0] * (1 - fx) + g[a + x1] * fx) * (1 - fy) + (g[b + x0] * (1 - fx) + g[b + x1] * fx) * fy); } } }
  let lo = 9, hi = -9; for (const v of h) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  const N = 24, cx = [], cy = []; for (let i = 0; i < N * N; i++) { cx.push(rnd()); cy.push(rnd()); }
  const d = new Uint8Array(S * S * 4), at = (x, y) => (h[((y + S) % S) * S + ((x + S) % S)] - lo) / (hi - lo);
  for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i += 4) { const u = x / S * N, v = y / S * N, xi = u | 0, yi = v | 0; let m = 9; for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) { const k = ((yi + b + N) % N) * N + ((xi + a + N) % N), dx = xi + a + cx[k] - u, dy = yi + b + cy[k] - v; m = Math.min(m, dx * dx + dy * dy); }
    d[i] = at(x, y) * 255; d[i + 1] = Math.min(255, Math.max(0, 127.5 + (at(x + 1, y) - at(x - 1, y)) * 900)); d[i + 2] = Math.min(255, Math.max(0, 127.5 + (at(x, y + 1) - at(x, y - 1)) * 900)); d[i + 3] = Math.min(1, Math.sqrt(m)) * 255; }
  const t = new THREE.DataTexture(d, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
