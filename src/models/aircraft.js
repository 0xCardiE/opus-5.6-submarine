// Procedural aircraft of 1941-45: patrol bombers, a heavy fighter, Japanese carrier planes and an Italian floatplane.
// One merged geometry for the airframe, one for all propeller discs. The paint (two-tone camouflage, panel lines, soot, national markings) is
// drawn by the shader in model space, so it stays sharp at any distance. Skin and wing lofts start from the owner's other game (0xCardiE/submarine, airview.ts).
import * as THREE from 'three';
import { mergeGeometries } from 'three/utils';
import { applyEnv, FOG_GLSL } from '../core/env.js';

const TAU = Math.PI * 2, KIND = { plain: 0, skin: 1, glass: 2, metal: 3 };
const C = { dark: 0x141617, steel: 0x3c4143, rubber: 0x1a1a1a, soot: 0x3a2a20, frame: 0x59605a, prop: 0x1b1d1e, yellow: 0xb98a1c, white: 0xb9bab4, float: 0x8d9396 };

/** Catmull-Rom through rows of numbers: few control rows give a smooth body. */
function smooth(rows, per = 4) {
  const out = []; for (let i = 0; i < rows.length - 1; i++) { const a = rows[Math.max(0, i - 1)], b = rows[i], c = rows[i + 1], d = rows[Math.min(rows.length - 1, i + 2)];
    for (let k = 0; k < per; k++) { const t = k / per, t2 = t * t, t3 = t2 * t; out.push(b.map((_, j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3))); } }
  out.push(rows[rows.length - 1].slice()); return out;
}
const FOIL = [[1, 0], [0.84, 0.17], [0.66, 0.36], [0.46, 0.52], [0.28, 0.58], [0.14, 0.48], [0.055, 0.31], [0.012, 0.13], [0, 0], [0.012, -0.11], [0.055, -0.22], [0.14, -0.31], [0.28, -0.38], [0.46, -0.37], [0.66, -0.26], [0.84, -0.12]];
function kit() {
  const parts = [];
  const put = (g, col, kind = KIND.plain) => { const q = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k); if (!q.attributes.normal) q.computeVertexNormals();
    const c = new THREE.Color(col), n = q.attributes.position.count, a = new Float32Array(n * 3), b = new Float32Array(n).fill(kind); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } q.setAttribute('color', new THREE.BufferAttribute(a, 3)); q.setAttribute('aKind', new THREE.BufferAttribute(b, 1)); parts.push(q); };
  const skin = (rings, col, kind) => { // stretched over rings of equal point count, closed at both ends
    const m = rings[0].length, pos = [], idx = []; for (const r of rings) for (const v of r) pos.push(v[0], v[1], v[2]);
    for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < m; j++) { const a = i * m + j, b = i * m + (j + 1) % m; idx.push(a, a + m, b, b, a + m, b + m); }
    for (const [i, flip] of [[0, 0], [rings.length - 1, 1]]) { const k = pos.length / 3, mid = [0, 1, 2].map((q) => rings[i].reduce((s, v) => s + v[q], 0) / m); pos.push(...mid); for (let j = 0; j < m; j++) { const a = i * m + j, b = i * m + (j + 1) % m; flip ? idx.push(k, b, a) : idx.push(k, a, b); } }
    let vol = 0; for (let i = 0; i < idx.length; i += 3) { const [a, b, c] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3]; vol += pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1]) - pos[a + 1] * (pos[b] * pos[c + 2] - pos[b + 2] * pos[c]) + pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c]); }
    if (vol < 0) for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; } // mirrored parts come out inside out
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); put(g, col, kind);
  };
  /** rows [z, half width, half height, centre y, squareness 0 round .. 1 box] */
  const body = (x, y, rows, col = 0xffffff, kind = KIND.skin, n = 24, per = 4) => skin(smooth(rows.map((r) => [r[0], r[1], r[2], r[3] || 0, r[4] || 0]), per).map(([z, w, h, c, q]) => Array.from({ length: n }, (_, j) => { const a = (j + 0.5) / n * TAU, e = 1 / (1 + Math.max(0, q) * 1.6), s = Math.sin(a), k = Math.cos(a); w = Math.max(0.01, w); h = Math.max(0.01, h); return [x + w * Math.sign(k) * Math.abs(k) ** e, y + c + h * Math.sign(s) * Math.abs(s) ** e, z]; })), col, kind);
  /** rows [span, leading edge z, chord, thickness, y]; upright = fin */
  const wing = (rows, col = 0xffffff, kind = KIND.skin, upright = 0, x0 = 0) => skin((upright ? smooth(rows, 4) : rows).map(([s, z, ch, th, h]) => FOIL.map(([u, v]) => (upright ? [x0 + h + v * th, s, z + u * ch] : [s, h + v * th, z + u * ch]))), col, kind);
  /** rounded tip from the last row */
  const tip = (rows, d) => { const a = rows[rows.length - 1], sg = Math.sign(a[0]) || 1, out = rows.slice(); for (const t of [0.45, 0.8, 0.97]) { const k = Math.sqrt(1 - t * t); out.push([a[0] + sg * d * t, a[1] + a[2] * (1 - k) * 0.42, a[2] * (0.12 + 0.88 * k), a[3] * k + 0.015, a[4] + (a[4] - rows[rows.length - 2][4]) * t * 0.3]); } return out; };
  const rod = (a, b, r, col = C.dark, n = 7, kind = KIND.metal) => { const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), d = q.clone().sub(p), g = new THREE.CylinderGeometry(r, r, d.length(), n); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); put(g, col, kind); };
  const hoop = (z, r, y, col = C.frame, x = 0, arc = Math.PI, sy = 1) => { const g = new THREE.TorusGeometry(r, 0.022, 5, 22, arc); g.scale(1, sy, 1); g.translate(x, y, z); put(g, col, KIND.plain); };
  const box = (x, y, z, w, h, d, col, kind = KIND.plain) => put(new THREE.BoxGeometry(w, h, d).translate(x, y, z), col, kind);
  return { put, body, wing, tip, rod, hoop, box, done: () => mergeGeometries(parts) };
}
/** radial engine: cowling, cylinders, spinner. Returns the propeller place. */
function radial(k, x, y, z, r, blade, len = 1.5, col = 0xffffff, kind = KIND.skin) {
  k.body(x, y, [[z, r * 0.8, r * 0.8], [z + 0.05, r * 0.93, r * 0.93], [z + 0.25, r, r], [z + len * 0.6, r * 1.01, r * 1.01], [z + len, r * 0.93, r * 0.93]], col, kind, 24, 3); k.put(new THREE.CylinderGeometry(r * 0.76, r * 0.76, 0.06, 24).rotateX(Math.PI / 2).translate(x, y, z - 0.01), C.dark);
  for (let j = 0; j < 9; j++) { const a = j / 9 * TAU; k.rod([x + r * 0.2 * Math.cos(a), y + r * 0.2 * Math.sin(a), z - 0.05], [x + r * 0.7 * Math.cos(a), y + r * 0.7 * Math.sin(a), z - 0.05], r * 0.075, C.steel, 5); }
  k.body(x, y, [[z - 0.5, 0.03, 0.03], [z - 0.4, 0.13, 0.13], [z - 0.15, 0.2, 0.2], [z, 0.2, 0.2]], C.prop, KIND.metal, 12, 2); return [x, y, z - 0.3, blade];
}
const mirror = (f) => { f(1); f(-1); };

// ------------------------------------------------------------------ the types
const BUILD = {
  /** Short Sunderland: deep two-step hull, high wing, four radials, one tall fin */
  sunderland() {
    const k = kit(), props = [];
    k.body(0, 0, [[-12.6, 0.5, 0.75, 0.1, 0.1], [-12.1, 1.02, 1.35, 0], [-10.4, 1.42, 2.0, -0.05, 0.2], [-7.5, 1.55, 2.45, 0, 0.3], [-3, 1.55, 2.55, 0.05, 0.3], [0.5, 1.5, 2.4, 0.2, 0.25], [4, 1.18, 1.85, 0.75, 0.15], [8, 0.78, 1.25, 1.35], [11.2, 0.5, 0.85, 1.75], [12.8, 0.38, 0.6, 1.9]], 0xffffff, KIND.skin, 28);
    k.body(0, 0, [[-12.3, 0.1, 0.5, -0.95], [-11, 0.75, 1.0, -1.35], [-8, 1.35, 1.2, -1.75, 0.2], [-4, 1.52, 1.25, -1.85, 0.3], [-0.6, 1.5, 1.2, -1.8, 0.3], [0.1, 1.45, 1.05, -1.7, 0.3], [0.22, 0.9, 0.5, -1.4]], 0xffffff, KIND.skin, 18, 3); // planing bottom with the step
    k.body(0, 0, [[0.3, 0.5, 0.2, -1.95], [3, 0.6, 0.35, -1.35], [6.5, 0.25, 0.3, -0.5], [8, 0.05, 0.1, 0]], 0xffffff, KIND.skin, 14, 3);
    k.body(0, 0, [[-12.9, 0.35, 0.4, 0.25], [-12.55, 0.72, 0.78, 0.25], [-11.9, 0.82, 0.86, 0.3], [-11.5, 0.5, 0.5, 0.4]], 0x0, KIND.glass, 18); k.hoop(-12.55, 0.75, 0.25, C.frame, 0, TAU); k.hoop(-12.1, 0.85, 0.28, C.frame, 0, TAU);
    k.body(0, 2.2, [[-9.3, 0.4, 0.1], [-8.9, 1.05, 0.55, 0, 0.3], [-7.6, 1.1, 0.72, 0, 0.3], [-6.4, 1.0, 0.4]], 0x0, KIND.glass, 18); for (const z of [-8.7, -8.1, -7.5, -6.9]) k.hoop(z, 1.09, 2.22, C.frame, 0, Math.PI, 0.66);
    k.body(0, 1.95, [[12.55, 0.42, 0.5], [13.1, 0.62, 0.7], [13.6, 0.5, 0.55], [13.85, 0.1, 0.1]], 0x0, KIND.glass, 16); k.hoop(13.1, 0.63, 1.95, C.frame, 0, TAU); mirror((s) => { k.rod([s * 0.22, 2.0, 13.6], [s * 0.22, 2.0, 14.7], 0.03); k.rod([s * 0.16, 0.25, -12.8], [s * 0.16, 0.25, -13.7], 0.03); });
    k.body(0.2, 2.75, [[2.2, 0.2, 0.1], [2.6, 0.62, 0.42], [3.4, 0.62, 0.42], [3.8, 0.2, 0.1]], 0x0, KIND.glass, 16, 3);
    mirror((s) => {
      k.wing(k.tip([[s * 0.4, -5.4, 5.7, 1.35, 2.0], [s * 4.5, -5.15, 5.2, 1.12, 2.15], [s * 9, -4.55, 4.3, 0.8, 2.36], [s * 15.2, -3.6, 2.7, 0.38, 2.64]], 1.95));
      for (const [x, y, z] of [[3.9, 2.05, -7.0], [8.1, 2.3, -6.2]]) { k.body(s * x, y, [[z + 0.9, 0.62, 0.62], [z + 2.6, 0.66, 0.7], [z + 4.6, 0.4, 0.5, 0.05], [z + 5.8, 0.06, 0.1, 0.1]], 0xffffff, KIND.skin, 18, 3); props.push(radial(k, s * x, y, z, 0.72, 1.95)); }
      k.body(s * 12.6, -0.65, [[-5.2, 0.05, 0.1, 0.1], [-4.4, 0.36, 0.42], [-2.6, 0.42, 0.5], [-0.8, 0.24, 0.3, 0.1], [0.1, 0.04, 0.06, 0.2]], 0xffffff, KIND.skin, 14, 3); for (const z of [-3.6, -1.9]) { k.rod([s * 12.6, -0.25, z], [s * 12.55, 2.35, z + 0.1], 0.07, C.white, 6, KIND.plain); }
      k.rod([s * 12.6, -0.2, -3.6], [s * 11, 2.3, -2.8], 0.03); k.rod([s * 12.6, -0.2, -1.9], [s * 14.1, 2.4, -2.2], 0.03);
      k.wing(k.tip([[s * 0.3, 8.9, 3.1, 0.34, 2.35], [s * 3, 9.35, 2.5, 0.26, 2.42], [s * 4.9, 9.8, 1.8, 0.16, 2.46]], 0.75));
      k.box(s * 1.52, 0.55, -5.6, 0.06, 0.34, 0.34, 0x0, KIND.glass); for (let i = 0; i < 4; i++) k.box(s * 1.5, 0.5, -3.8 + i * 1.5, 0.05, 0.34, 0.34, 0x0, KIND.glass);
    });
    k.wing([[2.1, 6.9, 5.3, 0.45, 0], [3.4, 8.4, 4.2, 0.4, 0], [5.4, 9.5, 3.05, 0.3, 0], [6.7, 10.2, 2.1, 0.2, 0], [7.3, 10.75, 1.3, 0.1, 0], [7.5, 11.2, 0.5, 0.03, 0]], 0xffffff, KIND.skin, 1);
    for (const [z, h] of [[-0.5, 1.5], [1.2, 1.5], [2.8, 1.4], [4.4, 1.2]]) { k.rod([0, 2.2, z + 1.4], [0, 2.4 + h, z + 1.4], 0.03, C.steel); mirror((s) => k.rod([0, 2.4 + h, z + 1.4], [s * 0.6, 2.6, z + 1.4], 0.012, C.steel, 4)); } // radar masts
    return { g: k.done(), props, mark: { wing: [11.6, -2.2, 1.05], side: [5.9, 0.85, 0.72], tail: [9.95, 4.0] }, camo: 0, load: null };
  },
  /** Consolidated Liberator: deep box body, thin long wing, two oval fins */
  liberator() {
    const k = kit(), props = [];
    k.body(0, 0, [[-9.9, 0.3, 0.45, -0.25], [-9.3, 0.72, 0.95, -0.2, 0.2], [-7.6, 0.98, 1.42, 0, 0.45], [-3, 1.08, 1.58, 0, 0.6], [1.5, 1.08, 1.55, 0.02, 0.6], [5, 0.92, 1.2, 0.35, 0.45], [8, 0.66, 0.82, 0.7, 0.3], [9.6, 0.5, 0.6, 0.85, 0.2]], 0xffffff, KIND.skin, 28);
    k.body(0, -0.25, [[-10.25, 0.25, 0.35, 0.15], [-9.9, 0.55, 0.72, 0.12], [-9.1, 0.78, 0.98, 0.08], [-8.5, 0.5, 0.6]], 0x0, KIND.glass, 18); k.hoop(-9.75, 0.62, -0.13, C.frame, 0, TAU, 1.25); k.hoop(-9.2, 0.77, -0.15, C.frame, 0, TAU, 1.25);
    k.body(0, 1.2, [[-7.9, 0.3, 0.1], [-7.4, 0.82, 0.5, 0, 0.3], [-6.2, 0.86, 0.66, 0, 0.3], [-5.3, 0.6, 0.3]], 0x0, KIND.glass, 18); for (const z of [-7.2, -6.6, -6]) k.hoop(z, 0.85, 1.22, C.frame, 0, Math.PI, 0.74);
    k.body(0, 1.55, [[-4.6, 0.2, 0.1], [-4.2, 0.56, 0.42], [-3.5, 0.56, 0.42], [-3.1, 0.2, 0.1]], 0x0, KIND.glass, 16, 3); k.body(0, 0.85, [[9.4, 0.42, 0.45], [9.95, 0.58, 0.62], [10.4, 0.4, 0.42], [10.6, 0.08, 0.08]], 0x0, KIND.glass, 16);
    mirror((s) => {
      k.rod([s * 0.18, 0.9, 10.4], [s * 0.18, 0.9, 11.4], 0.03); k.rod([s * 0.16, 2.0, -4.1], [s * 0.16, 2.1, -5.3], 0.028);
      k.wing(k.tip([[s * 0.4, -3.9, 4.35, 0.95, 1.1], [s * 4, -3.55, 3.7, 0.76, 1.25], [s * 8.5, -3.1, 2.85, 0.5, 1.5], [s * 15.4, -2.35, 1.65, 0.22, 1.95]], 1.35));
      for (const [x, y, z] of [[3.5, 1.05, -5.6], [7.6, 1.3, -5.1]]) { k.body(s * x, y, [[z + 0.9, 0.62, 0.66], [z + 2.4, 0.6, 0.72, -0.05], [z + 4.2, 0.36, 0.42, 0.05], [z + 5.2, 0.06, 0.1, 0.15]], 0xffffff, KIND.skin, 18, 3); props.push(radial(k, s * x, y, z, 0.7, 1.76)); }
      k.wing([[s * 0.3, 7.6, 2.5, 0.3, 1.35], [s * 3.9, 7.75, 2.2, 0.24, 1.42]]);
      k.wing([[-0.75, 8.6, 0.9, 0.06, 0], [-0.4, 7.9, 1.9, 0.16, 0], [0.5, 7.45, 2.75, 0.22, 0], [1.6, 7.35, 2.9, 0.22, 0], [2.7, 7.5, 2.55, 0.2, 0], [3.5, 7.9, 1.8, 0.14, 0], [3.95, 8.4, 0.9, 0.05, 0]], 0xffffff, KIND.skin, 1, s * 3.95);
      k.box(s * 1.07, 0.35, 4.1, 0.06, 0.5, 0.75, 0x0, KIND.glass);
    });
    k.rod([0, 1.55, -1], [0, 2.4, -0.6], 0.03); k.rod([0, 2.4, -0.6], [0, 2.0, 8], 0.01, C.dark, 3);
    return { g: k.done(), props, mark: { wing: [11.3, -1.75, 0.95], side: [6.3, 0.5, 0.56], tail: [8.7, 1.7] }, camo: 1, load: null };
  },
  /** Bristol Beaufighter: two big radials in front of a short nose */
  beaufighter() {
    const k = kit(), props = [];
    k.body(0, 0, [[-4.15, 0.2, 0.26, -0.05], [-3.95, 0.45, 0.55, -0.02], [-3, 0.62, 0.86, 0], [-1, 0.64, 0.95, 0], [1.5, 0.54, 0.8, 0.05], [4, 0.36, 0.52, 0.18], [6.4, 0.2, 0.3, 0.3], [7.4, 0.06, 0.1, 0.35]], 0xffffff, KIND.skin, 24);
    k.body(0, 0.72, [[-3.3, 0.2, 0.08], [-2.85, 0.42, 0.42], [-2.1, 0.46, 0.5], [-1.4, 0.34, 0.24]], 0x0, KIND.glass, 16); for (const z of [-2.75, -2.3, -1.9]) k.hoop(z, 0.46, 0.73, C.frame, 0, Math.PI, 1.05); k.body(0, 0.78, [[1.2, 0.1, 0.05], [1.6, 0.4, 0.42], [2.2, 0.38, 0.38], [2.6, 0.1, 0.06]], 0x0, KIND.glass, 14, 3);
    mirror((s) => {
      k.wing(k.tip([[s * 0.3, -2.3, 3.4, 0.58, -0.12], [s * 2.6, -2.25, 3.2, 0.5, -0.08], [s * 5.2, -1.75, 2.35, 0.32, 0.18], [s * 7.7, -1.2, 1.45, 0.16, 0.42]], 1.05));
      k.body(s * 2.45, -0.1, [[-3.6, 0.7, 0.7], [-2, 0.7, 0.74], [0, 0.5, 0.56, 0.02], [1.6, 0.24, 0.3, 0.08], [2.4, 0.05, 0.06, 0.1]], 0xffffff, KIND.skin, 20, 3); props.push(radial(k, s * 2.45, -0.1, -4.75, 0.74, 1.95, 1.3));
      k.wing(k.tip([[s * 0.15, 5.1, 1.75, 0.2, 0.42], [s * 1.9, 5.35, 1.3, 0.13, 0.72], [s * 2.7, 5.6, 0.95, 0.09, 0.86]], 0.45));
      for (const y of [-0.62, -0.5]) k.rod([s * 0.3, y, -3.2], [s * 0.3, y, -4.35], 0.04, C.dark); k.rod([s * 3.24, -0.42, -3.6], [s * 3.32, -0.5, -1.2], 0.09, C.soot);
    });
    k.wing([[0.4, 4.6, 2.5, 0.2, 0], [1.4, 5.35, 1.85, 0.16, 0], [2.1, 5.8, 1.3, 0.1, 0], [2.4, 6.2, 0.6, 0.04, 0]], 0xffffff, KIND.skin, 1); k.rod([0, 1.1, -0.6], [0, 1.8, -0.4], 0.02);
    return { g: k.done(), props, mark: { wing: [5.9, -0.75, 0.62], side: [3.05, 0.1, 0.42], tail: [6.1, 1.35] }, camo: 2, load: null };
  },
  /** Nakajima B6N type torpedo plane, three seats */
  jill() {
    const k = kit(), props = [];
    k.body(0, 0, [[-4, 0.68, 0.7, 0], [-2.6, 0.68, 0.84, 0], [-0.8, 0.62, 0.92, 0.02], [1.4, 0.5, 0.76, 0.05], [3.2, 0.32, 0.5, 0.13], [4.9, 0.14, 0.26, 0.2], [5.5, 0.03, 0.06, 0.22]], 0xffffff, KIND.skin, 24); props.push(radial(k, 0, 0, -4.95, 0.76, 1.7, 1.3, 0x14181b, KIND.plain));
    k.body(0, 0.74, [[-2.5, 0.15, 0.06], [-2.1, 0.36, 0.42], [-1, 0.4, 0.52], [0.6, 0.4, 0.5], [1.7, 0.33, 0.36], [2.3, 0.1, 0.06]], 0x0, KIND.glass, 16); for (let z = -2; z < 1.9; z += 0.5) k.hoop(z, 0.4, 0.76, C.frame, 0, Math.PI, 1.24 - Math.abs(z + 0.2) * 0.12); k.rod([0, 1.1, 1.7], [0, 1.28, 2.7], 0.03);
    mirror((s) => { k.wing(k.tip([[s * 0.3, -2.35, 2.85, 0.42, -0.42], [s * 2.5, -2.15, 2.5, 0.34, -0.34], [s * 5, -1.75, 1.75, 0.2, 0], [s * 6.6, -1.35, 1.2, 0.11, 0.2]], 0.85)); k.wing(k.tip([[s * 0.1, 3.75, 1.45, 0.15, 0.28], [s * 1.7, 3.95, 1.05, 0.1, 0.3], [s * 2.2, 4.1, 0.8, 0.07, 0.31]], 0.45)); k.rod([s * 0.66, -0.25, -3.6], [s * 0.72, -0.35, -2.6], 0.1, C.soot); });
    k.wing([[0.25, 3.4, 2.0, 0.15, 0], [1.2, 3.75, 1.55, 0.12, 0], [1.75, 4.15, 1.05, 0.08, 0], [2.05, 4.6, 0.45, 0.03, 0]], 0xffffff, KIND.skin, 1); k.rod([0, 1.2, -0.4], [0, 1.85, -0.3], 0.022);
    return { g: k.done(), props, mark: { wing: [5.15, -0.95, 0.62], side: [2.65, 0.12, 0.4], tail: [4.5, 1.1] }, camo: 3, load: 'torpedo', hang: [0.22, -1.12, -0.7] };
  },
  /** Yokosuka D4Y type dive bomber, slim, two seats */
  judy() {
    const k = kit(), props = [];
    k.body(0, 0, [[-3.7, 0.6, 0.62, 0], [-2.4, 0.56, 0.72, 0], [-0.8, 0.5, 0.78, 0.02], [1.2, 0.42, 0.62, 0.05], [3, 0.26, 0.42, 0.1], [4.7, 0.11, 0.2, 0.15], [5.2, 0.03, 0.05, 0.16]], 0xffffff, KIND.skin, 22); props.push(radial(k, 0, 0, -4.6, 0.66, 1.6, 1.2, 0x14181b, KIND.plain));
    k.body(0, 0.62, [[-2.1, 0.12, 0.06], [-1.7, 0.33, 0.4], [-0.6, 0.36, 0.46], [0.8, 0.33, 0.38], [1.6, 0.08, 0.06]], 0x0, KIND.glass, 16); for (let z = -1.6; z < 1; z += 0.45) k.hoop(z, 0.355, 0.64, C.frame, 0, Math.PI, 1.24 - Math.abs(z + 0.4) * 0.18);
    mirror((s) => { k.wing(k.tip([[s * 0.25, -1.85, 2.45, 0.36, -0.36], [s * 2.2, -1.7, 2.05, 0.28, -0.24], [s * 4.7, -1.3, 1.2, 0.13, 0.06]], 1.0)); k.wing(k.tip([[s * 0.1, 3.6, 1.2, 0.12, 0.24], [s * 1.6, 3.8, 0.85, 0.08, 0.26]], 0.5)); });
    k.wing([[0.2, 3.2, 1.8, 0.13, 0], [1.0, 3.6, 1.35, 0.1, 0], [1.5, 4.0, 0.85, 0.06, 0], [1.7, 4.35, 0.4, 0.02, 0]], 0xffffff, KIND.skin, 1);
    return { g: k.done(), props, mark: { wing: [4.1, -0.75, 0.5], side: [2.35, 0.1, 0.34], tail: [4.2, 0.95] }, camo: 3, load: 'bomb', hang: [0, -1.0, -0.6] };
  },
  /** Mitsubishi A6M type fighter */
  zero() {
    const k = kit(), props = [];
    k.body(0, 0, [[-3, 0.55, 0.57, 0], [-1.8, 0.52, 0.66, 0], [-0.3, 0.46, 0.7, 0], [1.4, 0.36, 0.52, 0.04], [3.2, 0.2, 0.32, 0.1], [4.6, 0.08, 0.13, 0.14], [5.0, 0.02, 0.03, 0.14]], 0xffffff, KIND.skin, 22); props.push(radial(k, 0, 0, -3.85, 0.59, 1.52, 1.1, 0x14181b, KIND.plain));
    k.body(0, 0.55, [[-1.5, 0.12, 0.06], [-1.1, 0.32, 0.4], [-0.3, 0.35, 0.5], [0.5, 0.31, 0.38], [1.2, 0.08, 0.06]], 0x0, KIND.glass, 16); for (let z = -1; z < 0.6; z += 0.36) k.hoop(z, 0.345, 0.58, C.frame, 0, Math.PI, 1.38 - Math.abs(z + 0.3) * 0.25);
    mirror((s) => { k.wing(k.tip([[s * 0.2, -1.75, 2.5, 0.34, -0.34], [s * 2.4, -1.6, 2.0, 0.25, -0.16], [s * 4.6, -1.25, 1.2, 0.12, 0.1]], 1.0)); k.wing(k.tip([[s * 0.1, 3.35, 1.15, 0.11, 0.2], [s * 1.7, 3.55, 0.8, 0.07, 0.22]], 0.5)); k.rod([s * 2.2, -0.12, -1.6], [s * 2.2, -0.12, -2.15], 0.03); });
    k.wing([[0.2, 3.1, 1.75, 0.12, 0], [0.95, 3.45, 1.35, 0.1, 0], [1.4, 3.8, 0.9, 0.06, 0], [1.65, 4.2, 0.4, 0.02, 0]], 0xffffff, KIND.skin, 1); k.rod([0, 0.9, 0.7], [0, 1.6, 0.8], 0.02);
    return { g: k.done(), props, mark: { wing: [3.95, -0.7, 0.5], side: [2.2, 0.05, 0.34], tail: [4.1, 0.9] }, camo: 3, load: null };
  },
  /** CANT Z.506 type floatplane: three engines, two long floats */
  cant() {
    const k = kit(), props = [];
    k.body(0, 0, [[-6.6, 0.62, 0.66, 0.1], [-5, 0.82, 1.05, 0.05, 0.2], [-2, 0.9, 1.3, 0, 0.3], [1.5, 0.85, 1.25, 0.1, 0.3], [4.5, 0.6, 0.85, 0.4, 0.2], [7.6, 0.3, 0.45, 0.8], [9, 0.06, 0.1, 0.95]], 0xffffff, KIND.skin, 26); props.push(radial(k, 0, 0.1, -7.7, 0.68, 1.65));
    k.body(0, 1.05, [[-5.1, 0.3, 0.1], [-4.6, 0.72, 0.45, 0, 0.2], [-3.5, 0.76, 0.6, 0, 0.2], [-2.5, 0.5, 0.25]], 0x0, KIND.glass, 18); for (const z of [-4.5, -4, -3.5, -3]) k.hoop(z, 0.75, 1.06, C.frame, 0, Math.PI, 0.76); k.body(0, 1.35, [[0.6, 0.2, 0.1], [1, 0.5, 0.42], [1.6, 0.5, 0.42], [2, 0.2, 0.1]], 0x0, KIND.glass, 16, 3); k.rod([0, 1.75, 1.6], [0, 1.95, 2.8], 0.03);
    k.body(0, -1.2, [[-2.6, 0.2, 0.05], [-1.8, 0.55, 0.42, 0, 0.3], [1.4, 0.55, 0.42, 0, 0.3], [2.8, 0.2, 0.08, 0.15]], 0xffffff, KIND.skin, 16, 3); // gondola
    mirror((s) => {
      k.wing(k.tip([[s * 0.4, -3.6, 4.3, 0.85, 0.55], [s * 4, -3.3, 3.7, 0.68, 0.72], [s * 8.5, -2.6, 2.6, 0.4, 1.05], [s * 12, -2.0, 1.7, 0.2, 1.32]], 1.25)); k.body(s * 3.6, 0.6, [[-4.4, 0.6, 0.6], [-3, 0.62, 0.66], [-1, 0.4, 0.45], [0.4, 0.06, 0.1]], 0xffffff, KIND.skin, 18, 3); props.push(radial(k, s * 3.6, 0.6, -5.35, 0.68, 1.65));
      k.body(s * 2.45, -3.1, [[-6.6, 0.08, 0.12, 0.35], [-5.6, 0.42, 0.45, 0.1, 0.2], [-3, 0.56, 0.6, 0, 0.3], [0.2, 0.55, 0.55, 0.02, 0.3], [0.35, 0.45, 0.38, 0.15, 0.2], [3.6, 0.25, 0.3, 0.3], [5.4, 0.04, 0.06, 0.45]], C.float, KIND.plain, 18, 3); for (const z of [-3.6, -0.4]) { k.rod([s * 2.45, -2.6, z], [s * 2.2, 0.4, z + 0.3], 0.08, C.float, 8, KIND.plain); k.rod([s * 2.45, -2.6, z], [s * 0.8, -0.7, z + 0.2], 0.05, C.float, 6, KIND.plain); } k.rod([s * 2.45, -2.6, -3.6], [s * 2.2, 0.4, -0.2], 0.04, C.float, 6, KIND.plain);
      k.wing(k.tip([[s * 0.2, 6.6, 2.1, 0.22, 1.05], [s * 2.6, 6.9, 1.5, 0.14, 1.1], [s * 3.4, 7.1, 1.1, 0.1, 1.12]], 0.6)); k.rod([s * 2.2, 1.1, 7.6], [0.02 * s, 0.2, 7.4], 0.035, C.float, 5, KIND.plain);
    });
    k.wing([[1.0, 5.7, 3.1, 0.24, 0], [2.4, 6.5, 2.5, 0.2, 0], [3.5, 7.2, 1.75, 0.14, 0], [4.0, 7.8, 0.8, 0.04, 0]], 0xffffff, KIND.skin, 1);
    return { g: k.done(), props, mark: { wing: [9.4, -1.4, 0.0], side: [4.6, 0.5, 0.0], tail: [7.7, 2.6] }, camo: 4, load: null };
  },
};
/** which airframe flies for a type and nation */
export const airframe = (type, nation) => (nation === 'jp' ? { bomber: 'judy', torpedo: 'jill', fighter: 'zero' }[type] : nation === 'it' ? 'cant' : type === 'fighter' ? 'beaufighter' : type === 'torpedo' ? 'beaufighter' : nation === 'us' ? 'liberator' : 'sunderland') || 'liberator';

export function torpedoGeometry() {
  const k = kit(); k.body(0, 0, [[-2.7, 0.04, 0.04], [-2.62, 0.15, 0.15], [-2.35, 0.225, 0.225], [1.6, 0.225, 0.225], [2.45, 0.07, 0.07]], 0x6b7371, KIND.metal, 16, 3); k.box(0, 0, 2.25, 0.62, 0.02, 0.42, C.steel); k.box(0, 0, 2.25, 0.02, 0.62, 0.42, C.steel); k.box(0, 0.05, 2.75, 0.7, 0.45, 0.03, 0x5c462f); return k.done();
}
export function bombGeometry() {
  const k = kit(); k.body(0, 0, [[-0.85, 0.05, 0.05], [-0.78, 0.2, 0.2], [-0.6, 0.25, 0.25], [0.45, 0.25, 0.25], [0.85, 0.16, 0.16]], 0x2e322c, KIND.metal, 14, 2); k.box(0, 0, 0.98, 0.46, 0.02, 0.32, C.steel); k.box(0, 0, 0.98, 0.02, 0.46, 0.32, C.steel); k.put(new THREE.CylinderGeometry(0.24, 0.24, 0.16, 14, 1, true).rotateX(Math.PI / 2).translate(0, 0, 1.05), C.steel); return k.done();
}

// ------------------------------------------------------------------ paint
// top A, top B, under; markings 0 British, 1 American, 2 Japanese, 3 none (white band)
const PAINT = [
  { a: 0x3f484d, b: 0x465056, u: 0xc4c6c2, m: 0, line: 0.55, blot: 0 }, // Coastal Command white, slate top
  { a: 0x3a3c33, b: 0x42463d, u: 0xbfc1bd, m: 1, line: 0.42, blot: 0.3 },
  { a: 0x474f53, b: 0x39433c, u: 0x8f9c94, m: 0, line: -0.15, blot: 1 },
  { a: 0x20332a, b: 0x263a2e, u: 0x8d9592, m: 2, line: 0.02, blot: 0.4 },
  { a: 0x55636b, b: 0x505d64, u: 0xa1a7a7, m: 3, line: 0.0, blot: 0.3 },
];
const lin = (h) => { const c = new THREE.Color(h); return new THREE.Vector3(c.r, c.g, c.b); };
const PAINT_HEAD = /* glsl */`
varying vec3 vAp,vAn; flat varying float vAk; uniform vec3 uPA,uPB,uPU; uniform vec4 uPM; uniform vec3 uMW,uMS; uniform vec2 uMT;
float acH(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float acN(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(acH(i),acH(i+vec2(1,0)),f.x),mix(acH(i+vec2(0,1)),acH(i+vec2(1,1)),f.x),f.y); }
float acLine(float v,float w){ float e=fwidth(v)+1e-4; return smoothstep(w+e,w,abs(fract(v)-.5))*clamp(1.3-e*9.,0.,1.); }
vec4 acMark(vec2 q,float R,float m){ // q metres from the centre
  float r=length(q)/R, e=fwidth(r)+.004; if(R<.01||r>2.6) return vec4(0.);
  vec3 blue=vec3(.012,.028,.10), red=vec3(.30,.022,.018), white=vec3(.62), yel=vec3(.55,.34,.02);
  if(m<.5){ vec3 c=mix(red,white,smoothstep(.36,.36+e,r)); c=mix(c,blue,smoothstep(.44,.44+e,r)); c=mix(c,yel,smoothstep(.88,.88+e,r)); return vec4(c,1.-smoothstep(1.,1.+e,r)); }
  if(m<1.5){ float bar=step(abs(q.y),R*.28)*step(abs(q.x),R*2.); float edge=step(abs(q.y),R*.36)*step(abs(q.x),R*2.1); vec3 c=mix(blue,white,bar); float a=max(1.-smoothstep(1.,1.+e,r),edge); c=mix(c,blue,1.-smoothstep(1.,1.+e,r));
    float t=atan(q.x,q.y), k=6.2831853/5.; t=abs(mod(t+k*.5,k)-k*.5); vec2 s=length(q)*vec2(cos(t),sin(t))/R; vec2 A=vec2(.92,0.), B=vec2(.351*cos(k*.5),.351*sin(k*.5)); vec2 d=B-A; float side=(s.x-A.x)*d.y-(s.y-A.y)*d.x; c=mix(c,white,(1.-smoothstep(-.012,.004,side))); return vec4(c,a); }
  if(m<2.5) return vec4(red*.95,1.-smoothstep(.98,.98+e,r)); return vec4(0.);
}`;
const PAINT_MAIN = /* glsl */`#include <color_fragment>
  float acRough=.5, acMetal=0.;
  if(vAk>.5&&vAk<1.5){
    vec3 p=vAp, n=normalize(vAn); float big=acN(p.xz*.42+vec2(3.,p.y*.3))+.35*acN(p.xz*1.7+9.); vec3 top=mix(uPA,uPB,uPM.z>.8?smoothstep(.62,.68,big):.5+uPM.z*(big-.68));
    float wave=.10*(acN(vec2(p.z*.9,2.))-.5); float under=1.-smoothstep(uPM.y-.07,uPM.y+.07,n.y+wave); if(uPM.x>1.5&&abs(p.x)<.32&&p.y>uMS.y+.62&&p.z>uMS.x) under=0.; vec3 c=mix(top,uPU,under);
    bool vert=abs(n.y)<.5;
    vec4 m=vec4(0.); if(abs(n.y)>.6&&abs(abs(p.x)-uMW.x)<uMW.z*2.5&&(uPM.x<.5||uPM.x>1.5||p.x*n.y<0.)) m=acMark(vec2(p.x-sign(p.x)*uMW.x,p.z-uMW.y),uMW.z,uPM.x);
    if(abs(n.x)>.45&&abs(p.x)<1.9&&abs(p.z-uMS.x)<uMS.z*2.6) m=acMark(vec2((p.z-uMS.x)*sign(p.x),p.y-uMS.y),uMS.z,uPM.x);
    if(uPM.x<.5&&abs(n.x)>.7&&abs(p.x)<.3&&p.y>uMT.y-.35&&p.y<uMT.y+.35&&abs(p.z-uMT.x)<.32){ float s=(p.z-uMT.x)/.32; m=vec4(s<-.4?vec3(.30,.022,.018):s<.1?vec3(.62):vec3(.012,.028,.10),1.); }
    if(uPM.x>2.5){ if(abs(p.z-uMS.x)<.45&&abs(p.x)<1.2) m=vec4(vec3(.55),1.); if(abs(n.x)>.7&&abs(p.x)<.3&&p.y>1.3&&(abs(p.z-uMT.x)<.16||abs(p.y-uMT.y)<.16)&&abs(p.z-uMT.x)<1.1) m=vec4(vec3(.6),1.); }
    if(uPM.x>1.5&&uPM.x<2.5&&abs(p.x)>1.&&abs(p.x)<uMW.x*.72&&n.z<-.55) m=vec4(.50,.27,.02,1.);
    c=mix(c,m.rgb,m.a*.93);
    float wear=acN(p.xz*vec2(5.,1.6)+p.y*3.); float seam=max(acLine(p.z*.8,.008),acLine((abs(p.x)>1.7?p.x:p.y*1.3)*.95+.2,.008)); c*=1.-.17*seam; c*=.86+.26*wear;
        c=mix(c,vec3(.02),.45*smoothstep(.55,1.,acN(vec2(p.x*3.,p.z*.35)))*smoothstep(.2,2.5,p.z)*step(abs(p.x),uMW.x*.8)); // soot and oil behind the engines
    diffuseColor.rgb=c; acRough=.56+.18*wear;
  } else if(vAk<2.5&&vAk>1.5){ diffuseColor.rgb=vec3(.012,.018,.022); acRough=.12; }
  else if(vAk>2.5){ acRough=.38; acMetal=.55; }`;
function paintMaterial(env, camo, mark) {
  const P = PAINT[camo], u = { uPA: { value: lin(P.a) }, uPB: { value: lin(P.b) }, uPU: { value: lin(P.u) }, uPM: { value: new THREE.Vector4(P.m, P.line, P.blot, 0) }, uMW: { value: new THREE.Vector3(...mark.wing) }, uMS: { value: new THREE.Vector3(...mark.side) }, uMT: { value: new THREE.Vector2(...mark.tail) } };
  return applyEnv(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0, side: THREE.DoubleSide }), env, { uniforms: u, key: 'plane', vertexHead: 'attribute float aKind; varying vec3 vAp,vAn; flat varying float vAk;', fragmentHead: PAINT_HEAD, onShader(sh) {
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvAp=position; vAn=normal; vAk=aKind;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', PAINT_MAIN).replace('#include <roughnessmap_fragment>', 'float roughnessFactor=acRough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=acMetal;');
  } });
}
/** Blurred propellers: a soft disc with two faint slow bands. Never a hard blade, so nothing strobes. */
function discGeometry(props) {
  const pos = [], uv = [], idx = []; props.forEach(([x, y, z, r], i) => { const o = i * 4; pos.push(x - r, y - r, z, x + r, y - r, z, x + r, y + r, z, x - r, y + r, z); uv.push(-1, -1, 1, -1, 1, 1, -1, 1); idx.push(o, o + 1, o + 2, o, o + 2, o + 3); });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}
const discMaterial = (env) => new THREE.ShaderMaterial({ uniforms: env.uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  vertexShader: 'varying vec2 vU; varying vec3 vW; void main(){ vU=uv; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
  fragmentShader: FOG_GLSL + /* glsl */`uniform float uTime; varying vec2 vU; varying vec3 vW;
    void main(){ float r=length(vU); if(r>1.) discard; float e=fwidth(r)+.01, a=atan(vU.y,vU.x)*1.5+uTime*2.1; float band=.5+.5*cos(a*2.); float al=(.10+.10*band*band)*smoothstep(1.,1.-e*2.,r)*mix(1.,.55,smoothstep(.15,1.,r)); float tip=smoothstep(.90-e,.92,r)*smoothstep(1.,.98-e,r);
      vec3 sky=skSky(vec3(0.,1.,0.))+uKeyColor*max(uKeyDir.y,.1)*.3; vec3 c=mix(vec3(.018),vec3(.30,.19,.03),tip*.8)*sky; vec3 S=skFog(vec3(0.),vW),T=max(skFog(vec3(1.),vW)-S,0.); gl_FragColor=vec4((c*T+S)*al,al); }` });

const shapes = new Map(), mats = new WeakMap();
const shape = (name) => { let s = shapes.get(name); if (!s) { s = BUILD[name](); s.disc = discGeometry(s.props); s.g.computeBoundingSphere(); shapes.set(name, s); } return s; };
const loadShape = { torpedo: null, bomb: null };
function materials(env) { let m = mats.get(env); if (!m) { m = { paint: new Map(), disc: discMaterial(env), plain: applyEnv(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.3 }), env) }; mats.set(env, m); } return m; }
export const ordnanceMaterial = (env) => materials(env).plain;

/** Bow toward -z, right wing +x, one unit to a metre. Geometry and materials are shared between planes of one kind. */
export function createAircraft(type, nation, ctx) {
  const name = airframe(type, nation), s = shape(name), M = materials(ctx.env); let paint = M.paint.get(name); if (!paint) M.paint.set(name, paint = paintMaterial(ctx.env, s.camo, s.mark));
  const group = new THREE.Group(); group.name = 'aircraft:' + name; group.rotation.order = 'YXZ'; const hull = new THREE.Mesh(s.g, paint), disc = new THREE.Mesh(s.disc, M.disc); disc.renderOrder = 12; group.add(hull, disc); let load = null;
  if (s.load) { loadShape[s.load] ||= s.load === 'torpedo' ? torpedoGeometry() : bombGeometry(); load = new THREE.Mesh(loadShape[s.load], M.plain); load.position.set(...s.hang); group.add(load); }
  let t = 0;
  return { group, name, props: s.props,
    update(dt, q) { t += dt; const calm = q.state === 'falling' ? 0 : 1; group.position.set(q.x, q.y + calm * 0.35 * Math.sin(t * 0.9 + q.id * 2.1), q.z); group.rotation.set((q.pitch || 0) + calm * 0.008 * Math.sin(t * 1.3 + q.id), -q.heading, -(q.bank || 0) + calm * 0.018 * Math.sin(t * 1.1 + q.id * 1.7)); if (load) load.visible = (q.load ?? 1) > 0; },
    dispose() { group.removeFromParent(); } };
}
/** Free the shared geometry and materials (end of the program or a test). */
export function disposeAircraft(env) {
  for (const s of shapes.values()) { s.g.dispose(); s.disc.dispose(); } shapes.clear(); for (const k of ['torpedo', 'bomb']) { loadShape[k]?.dispose(); loadShape[k] = null; }
  const m = env && mats.get(env); if (m) { for (const p of m.paint.values()) p.dispose(); m.disc.dispose(); m.plain.dispose(); mats.delete(env); }
}
