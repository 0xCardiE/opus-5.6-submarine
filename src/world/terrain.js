// Sea bed and land for a scenario. Pure JS, deterministic, no three. x = east, z = SOUTH, height up, sea level 0.
// createTerrain(scenario) -> { heightAt(x,z), shoreDist(x,z) (+ = inland, - = metres off the coast), isOpenSea, bounds:{minX,maxX,minZ,maxZ},
//   outline: [[ [x,z],... ], ...] coast polylines, markers:[{name,x,z}], wrecks:[{x,z,heading,length,beam,list}], grid|null }
// Outlines are simplified and compressed versions of the real places (Scapa Flow; Namkwan / Shacheng harbour), shaped for play.
import { clamp, lerp, smoothstep } from '../core/math.js';

const hash = (x, y, s) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const GX = new Float64Array(256), GY = new Float64Array(256); for (let i = 0; i < 256; i++) { GX[i] = Math.cos(i / 256 * Math.PI * 2); GY[i] = Math.sin(i / 256 * Math.PI * 2); }
let nX = 0, nY = 0; // derivatives of the last noise2 call
export function noise2(x, y, s = 0) { // gradient noise ~0..1 with analytic derivatives (derivative scheme after I. Quilez, iquilezles.org/articles/morenoise)
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10), du = 30 * fx * fx * (fx * (fx - 2) + 1), dv = 30 * fy * fy * (fy * (fy - 2) + 1);
  const a = hash(ix, iy, s) * 256 | 0, b = hash(ix + 1, iy, s) * 256 | 0, c = hash(ix, iy + 1, s) * 256 | 0, d = hash(ix + 1, iy + 1, s) * 256 | 0;
  const va = GX[a] * fx + GY[a] * fy, vb = GX[b] * (fx - 1) + GY[b] * fy, vc = GX[c] * fx + GY[c] * (fy - 1), vd = GX[d] * (fx - 1) + GY[d] * (fy - 1), k = va - vb - vc + vd;
  nX = (GX[a] + u * (GX[b] - GX[a]) + v * (GX[c] - GX[a]) + u * v * (GX[a] - GX[b] - GX[c] + GX[d]) + du * (v * k + vb - va)) * 0.75;
  nY = (GY[a] + u * (GY[b] - GY[a]) + v * (GY[c] - GY[a]) + u * v * (GY[a] - GY[b] - GY[c] + GY[d]) + dv * (u * k + vc - va)) * 0.75;
  return clamp(0.5 + 0.75 * (va + u * (vb - va) + v * (vc - va) + u * v * k));
}
/** eroded hills 0..1: octaves are damped where the slope is already steep (I. Quilez, terrain fbm in "morenoise") */
function eroded(x, y, oct, s) { let v = 0, a = 0.5, n = 0, dx = 0, dy = 0; for (let i = 0; i < oct; i++) { const q = noise2(x, y, s + i); dx += nX * 1.5; dy += nY * 1.5; v += a * q / (1 + dx * dx + dy * dy); n += a; a *= 0.5; const t = x * 1.6 + y * 1.2; y = y * 1.6 - x * 1.2; x = t; } return clamp(v / n * 1.7); }
export function fbm(x, y, oct, s = 0) { let v = 0, a = 0.5, n = 0; for (let i = 0; i < oct; i++) { v += a * noise2(x, y, s + i); n += a; a *= 0.5; const t = x * 1.6 + y * 1.2; y = y * 1.6 - x * 1.2; x = t; } return v / n; }
function ridged(x, y, oct, s) { let v = 0, a = 0.5, n = 0, w = 1; for (let i = 0; i < oct; i++) { const q = (noise2(x, y, s + i) * 2 - 1) * 1.5; let r = 1.2 - Math.sqrt(q * q + 0.045); r = Math.max(r, 0); r *= r * w; w = clamp(0.25 + r); v += a * r; n += a; a *= 0.5; const t = x * 1.6 + y * 1.2; y = y * 1.6 - x * 1.2; x = t; } return v / n; }
const blob = (cx, cz, rx, rz = rx, n = 12, seed = 1, rot = 0) => Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2, k = 0.8 + 0.4 * hash(i, seed, 77), x = Math.cos(a) * rx * k, z = Math.sin(a) * rz * k; return [cx + x * Math.cos(rot) - z * Math.sin(rot), cz + x * Math.sin(rot) + z * Math.cos(rot)]; });
const E = 11500; // half size of the baked square

const MAPS = {
  scapa: {
    seed: 41, base: 33, shelf: 130, wobble: [55, 16], hill: 95, hillRun: 1500, cliff: 19,
    land: [
      // Mainland of Orkney: Houton, Orphir, Scapa Bay, Gaitnip cliffs, St Mary's, Holm
      [[-12500, -1300], [-9400, -1700], [-7700, -2300], [-6300, -1800], [-5200, -2600], [-3900, -2350], [-2900, -3100], [-1700, -3450], [-900, -4300], [-250, -4750], [450, -4350], [650, -3500], [1000, -2900], [1050, -2100], [1350, -1500], [1300, -900], [1900, -350], [2500, 100], [3100, 480], [3700, 640], [4300, 610], [4900, 740], [5400, 640], [5900, 120], [6700, -500], [7100, -1600], [8300, -2200], [9100, -3600], [12500, -4200], [12500, -12500], [-12500, -12500]],
      blob(4330, 1760, 660, 470, 14, 3), blob(4250, 2920, 520, 400, 12, 5),                       // Lamb Holm, Glimps Holm
      [[3300, 3900], [4000, 3680], [4900, 3750], [5900, 3950], [6900, 4300], [6700, 4900], [5700, 5150], [4700, 5100], [3900, 5250], [3300, 4700], [2500, 4500], [2450, 4250]], // Burray + Hunda
      [[3000, 6500], [3700, 5800], [4600, 5700], [5600, 5850], [6900, 6100], [7800, 7600], [7300, 9500], [7600, 12500], [3600, 12500], [2700, 9400], [3300, 8300], [2500, 7300]], // South Ronaldsay
      [[-3400, 5300], [-2400, 4700], [-1300, 4900], [-500, 5500], [-900, 6300], [-1900, 6700], [-2900, 6500]],       // Flotta
      blob(-5000, 1300, 380, 800, 12, 9), blob(-5400, 3900, 420, 900, 12, 11),                     // Cava, Fara
      [[-12500, 300], [-9300, -100], [-8300, 700], [-7400, 1900], [-6900, 3200], [-6700, 4500], [-6100, 5900], [-5000, 7200], [-3900, 8300], [-3500, 9400], [-5500, 10200], [-8000, 12500], [-12500, 12500]], // Hoy
    ],
    hills: [[-10200, 1900, 1500, 400], [-9000, 3900, 1300, 330], [-10400, 5200, 1700, 260], [-4600, -5600, 1800, 170], [-1800, -6500, 1700, 120], [2700, -2400, 1300, 55], [5200, -3500, 1700, 65], [-8500, -5200, 1900, 150], [5500, 8000, 1500, 60]],
    // [x, z, radius, depth]: local limit of the depth
    shoals: [[4300, 2330, 420, 4], [4500, 3370, 420, 4.5], [4500, 5480, 520, 5], [4250, 930, 700, 15], [5300, 1500, 600, 22]],
    keep: [[4300, 900, 1500], [300, -1800, 700]], // narrow water: no coastline wobble here
    markers: [['Kirk Sound', 4650, 930], ['Lamb Holm', 4330, 1800], ['St Mary\u2019s', 3650, 420], ['Scapa Bay', -200, -3800], ['Gaitnip', 1500, -2000], ['Burray', 4900, 4450], ['Flotta', -1900, 5700], ['Hoy', -8800, 3000], ['Cava', -5000, 1300], ['Hoxa Sound', 1100, 7000], ['Holm Sound', 6500, 1600], ['North Sea', 9300, 1800]],
    wrecks: [ // blockships; the gap is on the north side, near the shore
      { x: 4240, z: 985, heading: 0.35, length: 88, beam: 13, list: 0.16, name: 'Seriano' }, { x: 4170, z: 1105, heading: 0.12, length: 96, beam: 14, list: -0.22, name: 'Numidian' },
      { x: 4330, z: 1185, heading: 0.9, length: 80, beam: 12, list: 0.3, name: 'Minieh' }, { x: 4250, z: 2300, heading: 0.3, length: 85, beam: 12, list: -0.12, name: 'Cape Ortegal' }, { x: 4330, z: 2390, heading: 1.0, length: 70, beam: 11, list: 0.2, name: 'Teeswood' },
    ],
  },
  namkwan: {
    seed: 87, base: 27, shelf: 170, wobble: [120, 32], hill: 330, hillRun: 1500, cliff: 24, steep: true,
    land: [
      [[12500, -7600], [9200, -7000], [7300, -5700], [6500, -4500], [5400, -4900], [4500, -3700], [3700, -3000], [2900, -3600], [2000, -2900], [1100, -2450], [300, -3100], [-700, -2700], [-1500, -3300], [-2300, -2500], [-2700, -1500], [-3500, -900], [-3200, 100], [-3800, 900], [-3100, 1700], [-2500, 2500], [-1300, 2350], [-600, 3100], [500, 3000], [1300, 3700], [2500, 3400], [3300, 4300], [4600, 4200], [5400, 5300], [7000, 5900], [8300, 7300], [12500, 8000], [12500, 12500], [-12500, 12500], [-12500, -12500], [12500, -12500]],
      blob(3500, -1650, 430, 300, 11, 2, 0.4), blob(4300, 1900, 330, 480, 11, 4, 0.5), blob(6300, -2500, 380, 280, 10, 6), blob(6700, 2900, 520, 340, 11, 8, -0.4),
      blob(2100, 2250, 230, 170, 9, 12), blob(-1900, 1150, 200, 150, 9, 13), blob(8300, -700, 210, 160, 9, 15), blob(2750, -800, 90, 70, 8, 16), blob(5250, 2650, 110, 80, 8, 17), blob(5450, -1500, 80, 60, 8, 18), blob(9300, 2700, 260, 190, 9, 19),
    ],
    hills: [[600, -5200, 1500, 300], [-5600, 300, 1700, 420], [5200, -7200, 1600, 330], [1800, 6000, 1600, 340], [-4200, 5200, 1700, 280], [-4300, -4800, 1700, 330], [6200, 8300, 1700, 280]],
    shoals: [[-1700, 0, 1500, 14], [-300, 0, 1700, 17], [2600, 200, 1300, 21]],
    keep: [],
    markers: [['Namkwan Harbor', -900, -1500], ['Seaward', 9300, 900], ['Unmarked rocks', 5450, -1500], ['North islet', 3500, -1650], ['South islet', 4300, 1900], ['Fishing fleet', 5600, 1250]],
    wrecks: [],
  },
};

function sdf(x, z, polys) { // + inside
  let best = 1e18, inside = false;
  for (const p of polys) {
    let c = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const ax = p[j][0], az = p[j][1], bx = p[i][0], bz = p[i][1], ex = bx - ax, ez = bz - az, px = x - ax, pz = z - az;
      const t = clamp((px * ex + pz * ez) / (ex * ex + ez * ez)), dx = px - ex * t, dz = pz - ez * t, d = dx * dx + dz * dz; if (d < best) best = d;
      if ((az > z) !== (bz > z) && x < ex * (z - az) / ez + ax) c = !c;
    }
    if (c) inside = true;
  }
  return inside ? Math.sqrt(best) : -Math.sqrt(best);
}
function lookup(g, n, cell, x, z) {
  let u = (x + E) / cell, v = (z + E) / cell; const m = n - 1.001; u = u < 0 ? 0 : u > m ? m : u; v = v < 0 ? 0 : v > m ? m : v;
  const i = u | 0, j = v | 0, fx = u - i, fz = v - j, k = j * n + i, a = g[k], b = g[k + 1], c = g[k + n], d = g[k + n + 1];
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}
function bake(m) {
  const cc = 50, cn = 2 * E / cc + 1, coarse = new Float32Array(cn * cn), S = m.seed;
  for (let j = 0; j < cn; j++) for (let i = 0; i < cn; i++) coarse[j * cn + i] = sdf(i * cc - E, j * cc - E, m.land);
  const cell = 25, n = 2 * E / cell + 1, h = new Float32Array(n * n), sd = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = i * cell - E, z = j * cell - E; let d = lookup(coarse, cn, cc, x, z), k = 1, y;
    if (d > -900 && d < 1500) {
      for (const q of m.keep) k = Math.min(k, 0.15 + 0.85 * smoothstep(q[2] * 0.7, q[2], Math.hypot(x - q[0], z - q[1])));
      d += k * (m.wobble[0] * (fbm(x / 420, z / 420, 2, S) * 2 - 1) * 1.5 + m.wobble[1] * (fbm(x / 90, z / 90, 2, S + 5) * 2 - 1) * 1.5);
    }
    sd[j * n + i] = d;
    if (d >= 0) {
      const cl = smoothstep(m.steep ? 0.35 : 0.38, m.steep ? 0.7 : 0.56, fbm(x / 700, z / 700, 2, S + 11));                       // cliffy or beachy stretch
      const run = smoothstep(0, m.hillRun, d); let hill = m.hill * run * (0.25 + 0.75 * fbm(x / 1500, z / 1500, 3, S + 20));
      for (const q of m.hills) { const r2 = ((x - q[0]) ** 2 + (z - q[1]) ** 2) / (q[2] * q[2]); if (r2 < 6) hill += q[3] * Math.exp(-r2 * 1.3) * smoothstep(0, 700, d); }
      const rough = m.steep ? 0.6 * ridged(x / 1300, z / 1300, 5, S + 31) + 0.5 * eroded(x / 1000, z / 1000, 5, S + 37) : eroded(x / 1100, z / 1100, 5, S + 31);
      hill *= m.steep ? 0.45 + 1.1 * rough : 0.7 + 0.6 * rough;
      const isl = m.steep ? 60 * smoothstep(0, 260, d) * (0.4 + rough) : 7 * smoothstep(0, 260, d);   // islets stay proud of the sea
      y = 0.2 + lerp(d * 0.045, m.cliff * (0.5 + 0.8 * fbm(x / 160, z / 160, 2, S + 40)) * smoothstep(0, m.steep ? 45 : 30, d), cl) + isl + hill + (m.steep ? 9 : 1.6) * (fbm(x / 110, z / 110, 3, S + 50) - 0.3) * smoothstep(10, 160, d);
      y = Math.max(y, 0.15 + Math.min(d, 60) * 0.03);
    } else {
      const w = -d; let b = m.base; if (x > 5500) b += smoothstep(5500, 10500, x) * 22;
      for (const q of m.shoals) { const r = Math.hypot(x - q[0], z - q[1]) / q[2]; if (r < 1) b = Math.min(b, lerp(q[3], b, smoothstep(0.55, 1, r))); }
      y = -b * (1 - Math.exp(-w / (m.shelf * b / 30))) * (0.9 + 0.2 * fbm(x / 260, z / 260, 2, S + 60)) - Math.min(w * 0.02, 0.8);
    }
    for (const w of m.wrecks) { const dx = x - w.x, dz = z - w.z; if (dx * dx + dz * dz > 8000) continue; const s = Math.sin(w.heading), c = Math.cos(w.heading); if (Math.abs(dx * s - dz * c) < w.length * 0.5 + 6 && Math.abs(dx * c + dz * s) < w.beam * 0.5 + 9) y = Math.max(y, -0.6); }
    h[j * n + i] = y;
  }
  return { h, sd, n, cell };
}
function coastlines(g, step = 2) { // marching squares on every 2nd node -> chained, simplified polylines
  const { h, n, cell } = g, segs = new Map(), at = (i, j) => h[j * n + i], add = (a, b) => { for (const [p, q] of [[a, b], [b, a]]) { const k = p[0].toFixed(1) + ',' + p[1].toFixed(1); (segs.get(k) || segs.set(k, []).get(k)).push(q); } };
  for (let j = 0; j + step < n; j += step) for (let i = 0; i + step < n; i += step) {
    const a = at(i, j), b = at(i + step, j), c = at(i + step, j + step), d = at(i, j + step), X = i * cell - E, Z = j * cell - E, L = step * cell, p = [];
    if ((a > 0) !== (b > 0)) p.push([X + L * a / (a - b), Z]); if ((b > 0) !== (c > 0)) p.push([X + L, Z + L * b / (b - c)]);
    if ((c > 0) !== (d > 0)) p.push([X + L * d / (d - c), Z + L]); if ((d > 0) !== (a > 0)) p.push([X, Z + L * a / (a - d)]);
    for (let k = 0; k + 1 < p.length; k += 2) add(p[k], p[k + 1]);
  }
  const key = (p) => p[0].toFixed(1) + ',' + p[1].toFixed(1), out = [], take = (p) => { const l = segs.get(key(p)); if (!l || !l.length) return null; const q = l.pop(), r = segs.get(key(q)), kk = key(p), ix = r.findIndex((e) => key(e) === kk); if (ix >= 0) r.splice(ix, 1); return q; };
  const starts = [...segs.entries()].sort((a, b) => a[1].length - b[1].length);
  for (const [k] of starts) for (let q, p = k.split(',').map(Number); (q = take(p));) { const line = [p]; while (q) { line.push(q); q = take(q); } if (line.length > 5) out.push(simplify(line, 12)); }
  return out;
}
function simplify(p, tol) { // Douglas-Peucker; a closed ring is split in two first
  const closed = Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) < 60;
  const rec = (a, b, out) => { let m = 0, k = -1; const [x0, z0] = p[a], ex = p[b][0] - x0, ez = p[b][1] - z0, L = Math.hypot(ex, ez) || 1e-6; for (let i = a + 1; i < b; i++) { const d = Math.abs((p[i][0] - x0) * ez - (p[i][1] - z0) * ex) / L; if (d > m) { m = d; k = i; } } if (m > tol) { rec(a, k, out); rec(k, b, out); } else out.push(p[b]); };
  const out = [p[0]], h = p.length >> 1; if (closed) { rec(0, h, out); rec(h, p.length - 1, out); out[out.length - 1] = out[0]; } else rec(0, p.length - 1, out);
  return out.map(([x, z]) => [Math.round(x), Math.round(z)]);
}
const cache = new Map();
export function createTerrain(scenario) {
  const m = MAPS[scenario?.terrain];
  if (!m) { const deep = -(scenario?.seaDepth || 3000), L = scenario?.limit || 16000; return { heightAt: () => deep, shoreDist: () => -1e6, isOpenSea: true, bounds: { minX: -L, maxX: L, minZ: -L, maxZ: L }, outline: [], markers: [], wrecks: [], grid: null }; }
  if (cache.has(scenario.terrain)) return cache.get(scenario.terrain);
  const g = bake(m);
  const t = {
    heightAt: (x, z) => lookup(g.h, g.n, g.cell, x, z), shoreDist: (x, z) => lookup(g.sd, g.n, g.cell, x, z), isOpenSea: false,
    bounds: { minX: -E, maxX: E, minZ: -E, maxZ: E }, outline: coastlines(g), markers: m.markers.map(([name, x, z]) => ({ name, x, z })), wrecks: m.wrecks,
    grid: { data: g.h, size: g.n, cell: g.cell, min: -E }, // for shaders / charts: data[row * size + col], row along z
  };
  cache.set(scenario.terrain, t); return t;
}
