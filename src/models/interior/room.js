// Control room layout. Room space: x = starboard, y = up from the deck plates, z = aft; hull axis (0, AY), radius R.
import * as THREE from 'three';
import { Builder, T, M4, along, facing } from './geom.js';
import { UV, label } from './dials.js';
export const AY = 0.62, R = 2.08, ZF = -3.05, ZA = 3.05, EYE = [0.12, 1.6, 1.55];
const P = {
  hull: { c: [0.33, 0.335, 0.275], r: 0.42, w: 0.34 }, rib: { c: [0.30, 0.31, 0.25], r: 0.45, w: 0.5 }, bulk: { c: [0.36, 0.36, 0.29], r: 0.4, w: 0.36 }, dark: { c: [0.10, 0.115, 0.10], r: 0.5, w: 0.45 }, grey: { c: [0.19, 0.205, 0.195], r: 0.42, w: 0.45 },
  black: { c: [0.022, 0.022, 0.024], r: 0.42, w: 0.35 }, red: { c: [0.46, 0.035, 0.02], r: 0.3, w: 0.42 }, green: { c: [0.05, 0.13, 0.07], r: 0.4, w: 0.4 }, blue: { c: [0.05, 0.10, 0.17], r: 0.4, w: 0.4 }, ochre: { c: [0.42, 0.26, 0.05], r: 0.4, w: 0.45 },
  steel: { c: [0.50, 0.49, 0.47], r: 0.34, m: 1, w: 0.4, t: T.METAL }, chrome: { c: [0.62, 0.61, 0.59], r: 0.15, m: 1, w: -0.7, t: T.METAL }, brass: { c: [0.78, 0.50, 0.17], r: 0.27, m: 1, w: 0.35, t: T.METAL }, copper: { c: [0.72, 0.33, 0.17], r: 0.33, m: 1, w: 0.5, t: T.METAL },
  deck: { c: [0.16, 0.155, 0.15], r: 0.5, m: 0.7, w: 0.5, t: T.DECK }, wood: { c: [0.20, 0.085, 0.035], r: 0.38, w: 0.3, t: T.WOOD }, leather: { c: [0.05, 0.026, 0.014], r: 0.45, w: 0.2, t: T.CLOTH }, cloth: { c: [0.16, 0.15, 0.11], r: 0.95, t: T.CLOTH }, rubber: { c: [0.018, 0.018, 0.018], r: 0.62, t: T.PLAIN }, cable: { c: [0.05, 0.048, 0.042], r: 0.6, t: T.PLAIN },
  face: { c: [0.92, 0.9, 0.86], r: 0.2, t: T.FACE }, bake: { c: [0.03, 0.016, 0.01], r: 0.22, t: T.PLAIN },
  lampA: { c: [0.8, 0.8, 0.8], r: 0.2, t: T.LAMP, em: 1 }, lampB: { c: [0.6, 0.1, 0.05], r: 0.2, t: T.LAMP, em: 2 }, lampC: { c: [0.8, 0.8, 0.8], r: 0.2, t: T.LAMP, em: 3 }, lampD: { c: [0.8, 0.8, 0.8], r: 0.2, t: T.LAMP, em: 4 },
};
export const PAL = P;
export function rng(s) { return () => ((s = (Math.imul(s, 48271) >>> 0) % 2147483647) / 2147483647); }
const hx = (y, r = R) => Math.sqrt(Math.max(0, r * r - (y - AY) * (y - AY)));
const faceAft = M4(0, 0, 0, Math.PI / 2); // lathe +Y -> +Z
export const NEEDLES = []; // {m: Matrix4 (dial frame: +Y out of the face, -Z = 12 o'clock), len, kind, scale}
function gauge(b, m, r, uv, kind, { rim = P.brass, body = P.black, pointer = 'black', depth = 0.07 } = {}) {
  b.push(m); b.set(body).lathe(null, [[0, -depth], [r * 0.8, -depth], [r * 1.03, -depth * 0.75], [r * 1.05, 0]], 32); b.set(rim).lathe(null, [[r * 1.05, -0.012], [r * 1.13, -0.010], [r * 1.14, 0.006], [r * 1.09, 0.022], [r * 1.0, 0.020], [r * 0.985, 0.002]], 40, { smooth: true, wear: -0.1 });
  for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283 + 0.5; b.cyl(M4(Math.cos(a) * r * 1.09, 0.015, Math.sin(a) * r * 1.09), r * 0.03 + 0.002, 0.008, 6); }
  b.set(P.face).disc(M4(0, 0.002, 0), r, uv, 40); if (kind) NEEDLES.push({ m: b.top().clone(), r, kind, pointer }); b.pop();
}
function cageLamp(b, m, em, cage = P.steel, base = P.grey) { // bulkhead lamp, axis +Y out of the wall
  b.push(m); b.set(base).lathe(null, [[0.075, -0.02], [0.075, 0.012], [0.062, 0.022], [0.05, 0.024], [0.05, 0.04], [0, 0.04]], 18); b.set(em).lathe(null, [[0.044, 0.035], [0.046, 0.085], [0.036, 0.115], [0.016, 0.13], [0, 0.132]], 16, { smooth: true }); b.set(cage);
  for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283, c = Math.cos(a), s = Math.sin(a); b.tube([[c * 0.06, 0.02, s * 0.06], [c * 0.06, 0.1, s * 0.06], [c * 0.03, 0.146, s * 0.03], [0, 0.15, 0]], 0.0032, { seg: 5, br: 0.03, bend: 3 }); } b.torus(M4(0, 0.06, 0), 0.06, 0.0032, 20, 5); b.torus(M4(0, 0.1, 0), 0.0595, 0.0032, 20, 5); b.pop();
}
function ring(b, z, r0, r1, w, seg = 84, open = 0) { // rib web: rectangle r0..r1 x w around the hull axis
  const m = M4(0, AY, z - w / 2, Math.PI / 2); b.lathe(m, [[r1, 0], [r0, 0], [r0, w], [r1, w]].map((q) => [q[0], q[1]]), seg, { a0: open, a1: Math.PI * 2 - open }); }
function valve(b, p, dir, R0, col, body = P.brass) { const m = along(p, dir); b.push(m); b.set(body).lathe(null, [[0, -0.03], [0.034, -0.03], [0.036, 0.0], [0.026, 0.015], [0.018, 0.03], [0.018, 0.06], [0.026, 0.062], [0.026, 0.074], [0.01, 0.078]], 12); b.set(P.steel).cyl(M4(0, 0.07, 0), 0.007, 0.07, 6); b.set(col).wheel(M4(0, 0.13, 0), R0, { stem: 0, rim: 0.0065 + R0 * 0.035 }); b.pop(); }
export function buildRoom(q = 1) {
  NEEDLES.length = 0; const b = new Builder(), r = rng(99);
  // --- hull, ribs, stringers
  b.set(P.hull).lathe(M4(0, AY, ZA, -Math.PI / 2), [[R, ZA - ZF], [R, 0]], 96);
  for (let z = ZF + 0.42; z < ZA; z += 0.52) { b.set(P.rib); ring(b, z, R - 0.10, R + 0.01, 0.014); ring(b, z, R - 0.112, R - 0.098, 0.075); }
  for (const s of [-1, 1]) for (const a of [0.12, 0.62]) { const x = Math.cos(a) * (R - 0.03) * s, y = AY + Math.sin(a) * (R - 0.03); b.set(P.rib).box(M4(x, y, 0, 0, 0, a * s), 0.05, 0.012, 6.1, 0.003); }
  // --- bulkheads with circular hatches
  for (const [z, d] of [[ZF, 1], [ZA, -1]]) { const HR = 0.47, HY = 1.0; b.push(M4(0, 0, z, 0, d < 0 ? Math.PI : 0));
    const sh = new THREE.Shape(); sh.absarc(0, AY, R + 0.02, 0, Math.PI * 2); const ho = new THREE.Path(); ho.absarc(0, HY, HR, 0, Math.PI * 2, true); sh.holes.push(ho); const g = new THREE.ShapeGeometry(sh, 48), pp = g.attributes.position; b.set(P.bulk)._x(null); for (let i = 0; i < pp.count; i++) b.vert(pp.getX(i), pp.getY(i), 0, 0, 0, 1); for (let i = 0; i < g.index.count; i += 3) b.tri(g.index.array[i], g.index.array[i + 1], g.index.array[i + 2]);
    b.set(P.rib); for (const [x, y, w, h] of [[-0.62, 1.2, 0.02, 2.8], [0.62, 1.2, 0.02, 2.8], [0, 1.60, 1.24, 0.02], [-1.25, 1.12, 1.25, 0.02], [1.25, 1.12, 1.25, 0.02]]) { b.box(M4(x, y, 0.035), w, h, 0.07, 0.003); b.box(M4(x, y, 0.07), w + 0.045 * (w < 0.1 ? 1 : 0), h + 0.045 * (h < 0.1 ? 1 : 0), 0.012, 0.003); }
    b.push(M4(0, HY, 0, Math.PI / 2)); b.set({ c: [0.13, 0.15, 0.125], r: 0.36, w: 0.62 }).lathe(null, [[HR - 0.005, -0.16], [HR - 0.012, 0.075], [HR + 0.004, 0.115], [HR + 0.03, 0.115], [HR + 0.045, 0.078], [HR + 0.05, 0.03], [HR + 0.10, 0.018], [HR + 0.105, 0]], 64, { smooth: true, wear: 0.25 }); b.set(P.rubber).torus(M4(0, 0.112, 0), HR + 0.017, 0.010, 64, 6);
    b.set(P.steel); for (let i = 0; i < 24; i++) { const a = i / 24 * 6.283; b.cyl(M4(Math.cos(a) * (HR + 0.078), 0.014, Math.sin(a) * (HR + 0.078)), 0.011, 0.016, 6); }
    for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283 + 0.5; b.set(P.grey).box(M4(Math.cos(a) * (HR + 0.065), 0.075, Math.sin(a) * (HR + 0.065), 0, -a), 0.11, 0.03, 0.045, 0.006); b.set(P.steel).cyl(M4(Math.cos(a) * (HR + 0.085), 0.08, Math.sin(a) * (HR + 0.085)), 0.013, 0.03, 8); } b.pop();
    b.set(P.steel).tube([[-0.24, 1.66, 0.02], [-0.24, 1.66, 0.075], [0.24, 1.66, 0.075], [0.24, 1.66, 0.02]], 0.013, { br: 0.03 }); // grab rail to swing through
    b.set(P.face).box(M4(0, 1.735, 0.012), 0.26, 0.062, 0.006, 0.002, label(d > 0 ? 15 : 13)); 
    // rivet lines
    b.set(P.bulk); for (const x of [-0.70, 0.70]) for (let y = -0.1; y < 2.4; y += 0.075) b.sphere(M4(x, y, 0.0, Math.PI / 2), 0.0085, 6, true); b.pop(); }
  // hatch door, opened into the forward compartment, and the aft one into this room
  const door = (m) => { b.push(m); b.set(P.grey).lathe(null, [[0.50, 0], [0.50, 0.035], [0.44, 0.045], [0.3, 0.085], [0, 0.11]], 40, { smooth: true }); b.lathe(null, [[0, 0.02], [0.46, 0.0], [0.5, 0.0]], 40); b.set(P.steel).wheel(M4(0, 0.2, 0), 0.13); b.set(P.grey); for (let i = 0; i < 4; i++) b.box(M4(Math.cos(i * 1.571) * 0.3, 0.09, Math.sin(i * 1.571) * 0.3, 0, -i * 1.571), 0.34, 0.02, 0.035, 0.005); b.pop(); };
  door(along([-0.60, 1.0, ZF - 0.62], [-1, 0, 0.15])); door(along([-0.72, 1.0, ZA - 0.55], [1, 0, 0.12]));
  // --- forward compartment seen through the hatch, then another hatch and a last lit space
  const R2 = 1.35, FC = { c: [0.17, 0.19, 0.15], r: 0.5, w: 0.5 }; b.set(FC).lathe(M4(0, AY + 0.35, ZF - 0.03, -Math.PI / 2), [[R2, 3.6], [R2, 0]], 40);
  for (let z = ZF - 0.5; z > -6.6; z -= 0.55) { b.set(P.rib).lathe(M4(0, AY + 0.35, z, Math.PI / 2), [[R2, 0], [R2 - 0.09, 0], [R2 - 0.09, 0.05], [R2, 0.05]], 40); }
  b.set(P.deck).box(M4(0, -0.02, -4.85), 0.75, 0.04, 3.6, 0.004); b.set(FC).lathe(M4(0, 0.98, -6.62, Math.PI / 2), [[0.40, -0.02], [0.40, 0.08], [0.45, 0.08], [0.48, 0.02], [R2, 0]].reverse(), 40); b.set(P.ochre).box(M4(0, 1.05, -6.97), 1.0, 1.1, 0.02); b.set(P.dark).box(M4(-0.2, 1.0, -6.88), 0.10, 1.1, 0.1); b.wheel(along([0.12, 0.95, -6.8], [0, 0, 1]), 0.13); b.set(P.lampC).sphere(M4(0.05, 1.27, -6.85), 0.03, 12);
  for (const s of [-1, 1]) { b.set(P.wood).box(M4(s * 0.62, 0.55, -4.9), 0.5, 0.05, 2.6, 0.01); b.box(M4(s * 0.62, 1.25, -4.9), 0.5, 0.05, 2.6, 0.01); b.box(M4(s * 0.39, 0.62, -4.9), 0.03, 0.16, 2.6, 0.006); b.box(M4(s * 0.39, 1.32, -4.9), 0.03, 0.16, 2.6, 0.006); b.set(P.cloth).box(M4(s * 0.64, 0.64, -4.9), 0.44, 0.14, 2.5, 0.05); b.box(M4(s * 0.64, 1.34, -4.9), 0.44, 0.14, 2.5, 0.05); b.set(P.leather); for (let k = 0; k < 9; k++) b.cyl(M4(s * (0.36 + 0.012 * (k % 2)), 0.85, -3.95 - k * 0.035), 0.022, 1.05, 8); }
  for (let i = 0; i < 6; i++) b.set([P.grey, P.copper, P.dark, P.cable, P.green, P.cable][i]).tube([[-0.42 + i * 0.16, 2.02 + (i % 3) * 0.05, ZF - 0.05], [-0.42 + i * 0.16, 2.02 + (i % 3) * 0.05, -6.6]], 0.02 + (i % 3) * 0.012);
  cageLamp(b, M4(0.12, 1.93, -5.1, Math.PI), P.lampC); b.set(P.red).wheel(along([0.30, 1.86, -3.7], [-0.3, -1, 0.5]), 0.09);
  // --- deck: chequered plates with a strip of open grating over the bilge
  b.set(P.black).box(M4(0, -0.30, 0), 3.9, 0.02, 6.1, 0.001);
  for (let i = -3; i < 3; i++) for (let k = 0; k < 9; k++) { const x = (i + 0.5) * 0.62 + (i < 0 ? -0.17 : 0.17), z = ZF + 0.36 + k * 0.675; b.set(P.deck).box(M4(x, -0.012 - r() * 0.004, z, (r() - 0.5) * 0.004, 0, (r() - 0.5) * 0.004), 0.608, 0.02, 0.663, 0.004); b.set(P.steel); for (const [u, v] of [[-1, -1], [1, 1]]) b.cyl(M4(x + u * 0.26, -0.002, z + v * 0.29), 0.012, 0.004, 8); }
  b.set(P.dark); for (let k = 0; k < 140; k++) b.box(M4(0, -0.014, ZF + 0.06 + k * 0.0432), 0.33, 0.026, 0.006, 0.001); for (const x of [-0.165, -0.055, 0.055, 0.165]) b.box(M4(x, -0.012, 0), 0.008, 0.03, 6.05, 0.001);
  for (const x of [-0.09, 0.07]) b.set(P.copper).tube([[x, -0.17, ZF], [x, -0.17, ZA]], 0.045);
  // --- periscope guides, cables, overhead gland, deck well
  const sx = -0.36, sz = -1.45; b.set(P.steel).lathe(M4(sx, -0.02, sz), [[0.215, 0], [0.24, 0.0], [0.24, 0.03], [0.215, 0.035], [0.20, 0.03], [0.20, -0.25]], 40); b.set(P.black).lathe(M4(sx, -0.26, sz), [[0.2, 0.001], [0, 0.001]], 24);
  b.set(P.grey).lathe(M4(sx, 2.12, sz), [[0.105, 0], [0.15, 0], [0.155, 0.01], [0.155, 0.075], [0.20, 0.08], [0.205, 0.09], [0.205, 0.125], [0.16, 0.13], [0.16, 0.6]], 36, { wear: 0.1 }); b.set(P.brass).lathe(M4(sx, 2.085, sz), [[0.1, 0], [0.13, 0], [0.135, 0.006], [0.135, 0.036]], 32); b.set(P.steel); for (let i = 0; i < 10; i++) b.cyl(M4(sx + Math.cos(i * 0.6283) * 0.181, 2.19, sz + Math.sin(i * 0.6283) * 0.181), 0.011, 0.075, 6);
  b.set(P.steel); for (const a of [-0.25, 0.25]) { b.cyl(M4(sx + a, -0.02, sz + 0.03), 0.017, 2.6, 10); b.cyl(M4(sx + a * 0.7, -0.02, sz - 0.12), 0.006, 2.6, 6); b.set(P.grey).box(M4(sx + a, 2.05, sz + 0.03), 0.075, 0.12, 0.075, 0.008); b.set(P.steel); }
  // --- planes station (starboard forward) and helm (port forward)
  const station = (x, wheelY) => { b.set(P.grey).box(M4(x, 0.42, -2.78), 0.22, 0.86, 0.26, 0.012); b.set(P.black).lathe(M4(x, wheelY, -2.90, Math.PI / 2), [[0.0, 0], [0.12, 0], [0.125, 0.10], [0.09, 0.13], [0.045, 0.14], [0.045, 0.22], [0, 0.22]], 24, { smooth: false }); b.set(P.steel).cyl(M4(x, 0, -2.05), 0.028, 0.42, 12); b.set(P.steel).lathe(M4(x, 0, -2.05), [[0.15, 0], [0.15, 0.012], [0.03, 0.03]], 20); b.set(P.leather).lathe(M4(x, 0.41, -2.05), [[0, 0], [0.16, 0], [0.18, 0.02], [0.18, 0.045], [0.15, 0.065], [0, 0.07]], 24, { smooth: true }); };
  station(0.93, 0.93); station(1.50, 0.93); station(-1.16, 0.95);
  gauge(b, M4(1.13, 1.78, ZF + 0.14, Math.PI / 2), 0.315, UV.depth, 'depth', { depth: 0.13 });
  b.set(P.grey).box(M4(1.13, 1.78, ZF + 0.035), 0.5, 0.5, 0.07, 0.01);
  gauge(b, M4(0.745, 1.30, ZF + 0.12, Math.PI / 2), 0.085, UV.planes, 'planeF'); gauge(b, M4(0.96, 1.27, ZF + 0.12, Math.PI / 2), 0.085, UV.trim, 'trim', { pointer: 'red' }); gauge(b, M4(1.42, 1.27, ZF + 0.12, Math.PI / 2), 0.085, UV.planes, 'planeA'); gauge(b, M4(1.20, 1.28, ZF + 0.12, Math.PI / 2), 0.075, UV.bar, 0.55);
  gauge(b, M4(1.60, 1.60, ZF + 0.14, Math.PI / 2), 0.075, UV.bar, 0.4); 
  // spirit level tube under the depth gauge: glass arc (bubble is a moving mesh)
  b.set(P.brass).box(M4(0.0, 1.84, ZF + 0.055), 0.44, 0.075, 0.045, 0.006); b.set(P.face); 
  gauge(b, M4(-0.98, 1.80, ZF + 0.12, Math.PI / 2), 0.155, UV.rudder, 'rudder', { pointer: 'white' }); gauge(b, M4(-1.36, 1.72, ZF + 0.12, Math.PI / 2), 0.14, UV.compass, 'heading', { pointer: 'red' }); gauge(b, M4(-0.79, 1.44, ZF + 0.12, Math.PI / 2), 0.075, UV.rpm, 'speed', { pointer: 'white' });
  gauge(b, M4(-1.24, 1.42, ZF + 0.10, Math.PI / 2), 0.095, UV.clock, 'clock');
  gauge(b, M4(-0.33, 2.02, ZF + 0.10, Math.PI / 2), 0.09, UV.bar, 0.72); gauge(b, M4(0.33, 2.02, ZF + 0.10, Math.PI / 2), 0.09, UV.volt, 'battery'); gauge(b, M4(0, 2.10, ZF + 0.10, Math.PI / 2), 0.075, UV.bar, 'air');
  // engine telegraphs on a pedestal left of the periscope
  for (const [x, z] of [[-0.80, -2.72]]) { b.push(M4(x, 0, z, 0, 0.22)); b.set(P.brass).lathe(null, [[0.13, 0], [0.13, 0.02], [0.05, 0.05], [0.042, 0.75], [0.07, 0.80]], 20); gauge(b, M4(0, 0.96, 0.04, Math.PI / 2 - 0.15), 0.145, UV.telegraph, 'telegraph', { pointer: 'big', depth: 0.10, body: P.brass }); b.pop(); }
  // --- starboard wall: the flood / blow manifold, the famous red wheels
  const wallM = (y, z, off, s = 1) => { const x = hx(y) - off, a = Math.atan2(y - AY, hx(y)); return { p: [s * x, y, z], d: [-s * Math.cos(a), -Math.sin(a), 0] }; };
  for (let k = 0; k < 9; k++) { const z = -2.0 + k * 0.36, col = [P.copper, P.grey, P.dark, P.green, P.copper, P.grey, P.blue, P.dark, P.copper][k]; const rr = 0.024 + (k % 3) * 0.007, o = 0.19;
    const Q = [0.05, 0.62, 1.1, 1.5, 1.85].map((y) => { const w = wallM(y, z, o); return w.p; }); b.set(col).tube([[1.6, -0.1, z], ...Q, [0.98, 2.33, z], [0.9, 2.45, z - 0.2]], rr, { br: 0.12 });
    for (const [y, R0, c] of [[0.80, 0.085, k % 3 === 1 ? P.black : P.red], [1.22, 0.105, k % 4 === 2 ? P.green : P.red], [0.47, 0.078, k % 4 === 1 ? P.ochre : P.red]]) { if (r() < 0.10) continue; const w = wallM(y + (k % 2) * 0.05, z, o); b.set(P.brass).flange(w.p, [0, 1, 0], rr); valve(b, w.p, [w.d[0], w.d[1] + 0.25, 0.12], R0 * (0.92 + r() * 0.2), c); }
    const lw = wallM(1.42, z + 0.09, 0.13); b.set(P.face).box(M4(lw.p[0], 1.42, z + 0.06, 0, -Math.PI / 2, 0).multiply(M4(0, 0, 0, 0.35)), 0.115, 0.03, 0.004, 0.001, label(k % 12)); }
  for (const [y, rr, c] of [[0.42, 0.055, P.grey], [1.02, 0.042, P.dark], [1.43, 0.030, P.copper], [1.93, 0.045, P.ochre]]) { const w = wallM(y, 0, 0.11); b.set(c).tube([[w.p[0], y, ZF + 0.02], [w.p[0], y, ZA - 0.02]], rr); for (let z = -2.4; z < 3; z += 1.3) b.flange([w.p[0], y, z + r() * 0.3], [0, 0, 1], rr); }
  for (let k = 0; k < 8; k++) { const z = -1.72 + k * 0.38, w = wallM(1.665, z, 0.335); b.set(P.black).tube([[w.p[0] + 0.03, 1.66, z - 0.02], [w.p[0] + 0.12, 1.72, z - 0.03], [w.p[0] + 0.24, 1.72, z - 0.03]], 0.014); gauge(b, facing(w.p, [-0.86, -0.12, 0.45]), 0.085 + (k % 3 === 0 ? 0.03 : 0), [UV.bar, UV.volt, UV.rpm, UV.bar][k % 4], 0.2 + r() * 0.6, { rim: k % 2 ? P.brass : P.steel, pointer: k % 4 === 2 ? 'white' : 'black' }); }
  // --- port wall: chart table, switchboard, boxes, books
  b.set(P.wood).box(M4(-1.42, 0.92, 0.10, 0, 0, 0), 0.82, 0.035, 1.35, 0.008); b.box(M4(-1.02, 0.945, 0.10), 0.02, 0.045, 1.35, 0.005); b.box(M4(-1.45, 0.72, 0.10), 0.70, 0.36, 1.25, 0.008); for (let k = 0; k < 3; k++) { b.box(M4(-1.09, 0.62 + k * 0.1, 0.10), 0.02, 0.085, 1.15, 0.006); b.set(P.brass); for (const z of [-0.2, 0.4]) b.box(M4(-1.072, 0.62 + k * 0.1, z), 0.018, 0.02, 0.09, 0.005); b.set(P.wood); }
  b.set({ ...P.face, r: 0.9 }); { b._x(M4(-1.41, 0.9395, 0.10, 0, -0.06)); const w = 0.36, h = 0.56, u = UV.chart; b.vert(-w, 0, -h, 0, 1, 0, u[0] + u[2], u[1]); b.vert(w, 0, -h, 0, 1, 0, u[0] + u[2], u[1] + u[3]); b.vert(w, 0, h, 0, 1, 0, u[0], u[1] + u[3]); b.vert(-w, 0, h, 0, 1, 0, u[0], u[1]); b.quad(0, 3, 2, 1); }
  b.set(P.steel); b.tube([[-1.30, 0.945, -0.05], [-1.38, 0.96, 0.12]], 0.004); b.tube([[-1.30, 0.945, -0.05], [-1.26, 0.96, 0.14]], 0.004); b.set(P.wood).box(M4(-1.55, 0.945, 0.35, 0, 0.5), 0.035, 0.008, 0.42, 0.002); b.set(P.ochre).tube([[-1.2, 0.947, 0.35], [-1.33, 0.947, 0.42]], 0.004); b.set({ c: [0.55, 0.53, 0.48], r: 0.3, w: 0.2 }).lathe(M4(-1.15, 0.94, -0.42), [[0.036, 0], [0.04, 0.01], [0.04, 0.085], [0.036, 0.085], [0.034, 0.012], [0, 0.012]], 20);
  // chart lamp on a bent arm
  b.set(P.brass).tube([[-1.72, 1.36, -0.30], [-1.55, 1.50, -0.28], [-1.36, 1.50, -0.12]], 0.009, { br: 0.08 }); b.set(P.green).lathe(M4(-1.36, 1.40, -0.12, 0, 0, 0), [[0.095, 0], [0.098, 0.004], [0.085, 0.05], [0.045, 0.09], [0.028, 0.115], [0, 0.12]], 24, { smooth: true }); b.set(P.lampD).sphere(M4(-1.36, 1.425, -0.12), 0.027, 10);
  b.set(P.wood).box(M4(-1.72, 1.50, 0.45), 0.24, 0.02, 0.75, 0.004); for (let k = 0; k < 13; k++) { b.set([P.leather, P.green, P.red, P.blue, P.cloth][(r() * 5) | 0]).box(M4(-1.74 + r() * 0.02, 1.60 - r() * 0.015, 0.14 + k * 0.045, (r() - 0.5) * 0.15), 0.15, 0.18, 0.032 + r() * 0.01, 0.004); }
  b.set(P.brass).tube([[-1.60, 1.56, 0.08], [-1.60, 1.56, 0.82]], 0.006);
  for (const [y, z, w, h] of [[1.42, -1.55, 0.62, 0.62], [1.35, -0.86, 0.34, 0.42]]) { const q = wallM(y, z, 0.17, -1); const m = M4(q.p[0], y, z, 0, Math.PI / 2, 0).multiply(M4(0, 0, 0, 0.32)); b.push(m); b.set(P.grey).box(null, w, h, 0.16, 0.01); b.set({ ...P.face, r: 0.4 }).box(M4(0, 0, 0.082), w * 0.9, h * 0.9, 0.006, 0.001, UV.panel); 
    for (let j = 0; j < 4; j++) for (let i = 0; i < 5; i++) { const X = (-0.8 + i * 0.4) * w * 0.45, Y = (0.74 - j * 0.46) * h * 0.45; b.set(P.bake).cyl(M4(X, Y, 0.083, Math.PI / 2), 0.017, 0.012, 10); b.set(P.brass).tube([[X, Y, 0.09], [X + 0.004, Y + (r() < 0.7 ? 0.022 : -0.022), 0.118]], 0.005, { seg: 6 }); } b.pop(); }
  const jb = (y, z, s, w = 0.17, h = 0.13) => { const q = wallM(y, z, 0.10, s), m = along(q.p, q.d); b.push(m); b.set(r() < 0.5 ? P.grey : P.black).box(null, h, 0.10, w, 0.012); b.set(P.steel); for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.cyl(M4(u * h * 0.4, 0.045, v * w * 0.41), 0.007, 0.012, 6); b.pop(); b.set(P.cable); for (let k = 0; k < 3; k++) { const z2 = z - w * 0.3 + k * w * 0.3; const e = wallM(2.05, z2, 0.06, s); b.tube([[q.p[0], y + h * 0.5, z2], [q.p[0] - s * 0.03, y + h * 0.5 + 0.12, z2], e.p, [e.p[0] - s * 0.4, 2.45, z2]], 0.010, { br: 0.08, seg: 6 }); } };
  jb(1.72, -2.42, -1); jb(1.78, -0.35, -1, 0.22); jb(1.72, 1.25, -1, 0.3, 0.2); jb(1.35, 1.7, -1, 0.24, 0.3); jb(1.75, 2.3, -1); jb(1.70, 1.75, 1, 0.26, 0.2); jb(1.25, 2.1, 1, 0.3, 0.34); jb(1.80, -2.5, 1);
  // loudspeaker and voice pipes
  { const q = wallM(1.98, -0.95, 0.22, -1); b.push(along(q.p, [0.8, -0.45, 0.3])); b.set(P.grey).lathe(null, [[0, -0.1], [0.10, -0.1], [0.135, 0], [0.14, 0.01], [0.12, 0.02]], 28); b.set(P.black).lathe(null, [[0.12, 0.012], [0, 0.012]], 20); b.set(P.steel); for (let i = -4; i <= 4; i++) b.box(M4(i * 0.025, 0.02, 0), 0.006, 0.006, 2 * Math.sqrt(0.0144 - (i * 0.025) ** 2), 0.001); b.pop(); }
  for (const [x, z] of [[-0.66, -1.95], [0.62, -2.62]]) b.set(P.brass).tube([[x, 2.5, z - 0.1], [x, 1.78, z - 0.1], [x, 1.66, z + 0.02]], 0.02, { br: 0.09 }).lathe(along([x, 1.70, z - 0.02], [0, -0.7, 1]), [[0.02, 0], [0.024, 0.05], [0.05, 0.10], [0.053, 0.10], [0.03, 0.05]], 20, { smooth: true });
  // --- overhead: pipes, cable trays, valves
  const OH = [[24, 0.060, P.grey], [31, 0.022, P.copper], [47, 0.045, P.dark], [43, 0.075, P.hull], [51, 0.028, P.green], [56, 0.02, P.copper], [62, 0.052, P.grey], [70, 0.034, P.dark], [77, 0.05, P.blue], [101, 0.028, P.copper], [107, 0.06, P.hull], [115, 0.026, P.dark], [120, 0.04, P.grey], [128, 0.075, P.dark], [137, 0.03, P.copper], [143, 0.05, P.ochre], [151, 0.035, P.grey], [158, 0.02, P.copper]];
  OH.forEach(([deg, rr, c], i) => { const a = deg * Math.PI / 180, q = R - 0.15 - rr - (i % 3) * 0.045, x = Math.cos(a) * q, y = AY + Math.sin(a) * q; if (Math.abs(x - sx) < rr + 0.18) return; const zz = -2.2 + r() * 1.6, jog = (r() - 0.5) * 0.14, dn = r() * 0.08;
    const el = deg > 26 && deg < 60; b.set(c).tube([...(el ? [[x * 1.25, y + 0.12, -2.30], [x, y, -2.28]] : [[x, y, ZF + 0.01]]), [x, y, el ? Math.max(zz, -1.9) : zz], [x + jog, y - dn, (el ? Math.max(zz, -1.9) : zz) + 0.14], [x + jog, y - dn, ZA]], rr, { br: 0.06, seg: 12 }); for (let z = (el ? -2.1 : ZF + 0.5) + r() * 0.8; z < ZA; z += 1.1 + r() * 0.9) { b.set(c === P.copper ? P.brass : c); b.flange([z < zz ? x : x + jog, z < zz ? y : y - dn, Math.abs(z - zz) < 0.2 ? z + 0.4 : z], [0, 0, 1], rr, 8); }
    if (i % 3 === 1 || i % 7 === 2) { const z = -2.5 + r() * 2.6; const X = z < zz ? x : x + jog, Y = z < zz ? y : y - dn; if (Math.hypot(X - sx, z - sz) > 0.35) valve(b, [X, Y - rr, z], [-x * 0.35, -1, 0.35], 0.06 + r() * 0.045, r() < 0.7 ? P.red : P.black, P.brass); } });
  for (let k = 0; k < 9; k++) { const x = 0.02 + k * 0.026 + (k % 2) * 0.004; b.set(k % 4 === 1 ? P.leather : P.cable); const pts = []; for (let z = ZF; z <= ZA + 0.01; z += 0.61) pts.push([x + (r() - 0.5) * 0.012, 2.46 - r() * 0.03, z]); b.tube(pts, 0.011, { seg: 6, br: 0.12, bend: 2 }); } b.set(P.steel); for (let z = ZF + 0.3; z < ZA; z += 0.61) b.box(M4(0.13, 2.44, z), 0.28, 0.006, 0.03, 0.001);
  for (let k = 0; k < 10; k++) { const z = -2.7 + k * 0.52; b.set(k % 3 ? P.copper : P.steel).tube([[hx(2.1) * 0.98 - 0.1, 2.05, z], [0.7, 2.42 - (k % 2) * 0.05, z], [0.1, 2.40 - (k % 2) * 0.05, z], [-0.8, 2.36, z + 0.1], [-1.35, 1.98, z + 0.1]], 0.010 + (k % 3) * 0.003, { br: 0.15, seg: 7 }); }
  // conning tower trunk (dark ring overhead)
  b.set(P.bulk).lathe(M4(0.42, 2.22, 0.98), [[0.33, 0], [0.37, 0], [0.38, 0.02], [0.38, 0.5]], 40); b.lathe(M4(0.42, 2.22, 0.98), [[0.33, 0.5], [0.33, 0]], 40); b.set(P.black).lathe(M4(0.42, 2.62, 0.98), [[0.34, 0], [0, 0]], 24); b.set(P.steel).wheel(M4(0.42, 2.5, 0.98, Math.PI), 0.14);
  b.set(P.steel); for (const s of [-0.14, 0.14]) b.tube([[0.42 + s, 2.6, 1.24], [0.42 + s, 2.02, 1.30], [0.42 + s, 1.98, 1.26]], 0.013, { br: 0.03 }); b.tube([[0.28, 2.05, 1.297], [0.56, 2.05, 1.297]], 0.011);
  // aft clutter for a look over the shoulder: compressor drum, lockers
  b.set(P.grey).lathe(M4(1.05, 0, 2.35), [[0.26, 0], [0.27, 0.02], [0.27, 0.85], [0.22, 0.95], [0.06, 1.0], [0.06, 1.1]], 28); b.set(P.red).wheel(M4(1.05, 1.18, 2.35), 0.12); gauge(b, M4(1.05, 1.42, ZA - 0.13, -Math.PI / 2, 0, 0).multiply(M4(0, 0, 0, 0, Math.PI)), 0.13, UV.volt, 'battery'); gauge(b, M4(-1.15, 1.6, ZA - 0.13, -Math.PI / 2, 0, 0).multiply(M4(0, 0, 0, 0, Math.PI)), 0.16, UV.depth, 'depth');
  b.set(P.grey).box(M4(-1.25, 0.55, 2.2), 0.55, 1.1, 0.9, 0.015);
  // lamps
  cageLamp(b, along([0.60, 2.22, -2.93], [-0.2, -0.75, 1]), P.lampA); cageLamp(b, along([-0.62, 2.20, -2.93], [0.1, -0.8, 1]), P.lampB); cageLamp(b, along([1.05, 2.16, 0.55], [-0.6, -1, 0]), P.lampB); cageLamp(b, along([-0.12, 2.24, 1.95], [0, -1, 0]), P.lampA);
  return { builder: b, sx, sz };
}
/** the moving scope: polished tube, and the eyepiece box that is up at eye level when scope = 1 */
export function buildScope() { const b = new Builder(); b.set(P.chrome).cyl(M4(0, -2.2, 0), 0.093, 6.4, 40);
  b.set(P.black).lathe(M4(0, 1.36, 0), [[0.094, 0], [0.13, 0.01], [0.135, 0.04], [0.135, 0.40], [0.12, 0.44], [0.094, 0.45]], 32); b.box(M4(0, 1.58, 0.15), 0.16, 0.22, 0.12, 0.012); b.set(P.brass).lathe(M4(0, 1.60, 0.20, Math.PI / 2), [[0.045, 0], [0.045, 0.05], [0.038, 0.055]], 20); b.set(P.rubber).lathe(M4(0, 1.60, 0.25, Math.PI / 2), [[0.036, 0], [0.05, 0.05], [0.046, 0.05], [0.028, 0]], 20);
  for (const s of [-1, 1]) { b.set(P.steel).tube([[s * 0.12, 1.45, 0], [s * 0.30, 1.45, 0.02]], 0.014); b.set(P.bake).tube([[s * 0.19, 1.45, 0.007], [s * 0.34, 1.45, 0.022]], 0.021); } return b; }
export function buildLamp() { const b = new Builder(); // origin = pivot, hangs down -Y
  b.set(P.cable).tube([[0, 0.05, 0], [0, -0.23, 0]], 0.006); b.set(P.brass).cyl(M4(0, -0.25, 0), 0.02, 0.05, 10); b.set(P.dark).lathe(M4(0, -0.36, 0), [[0.15, 0], [0.153, 0.004], [0.13, 0.05], [0.06, 0.095], [0.028, 0.12], [0, 0.125]], 28, { smooth: true, wear: 0.2 }); b.set({ c: [0.75, 0.74, 0.7], r: 0.5, w: 0.2 }).lathe(M4(0, -0.36, 0), [[0, 0.112], [0.05, 0.09], [0.12, 0.045], [0.148, 0]], 28, { smooth: true });
  b.set(P.lampA).lathe(M4(0, -0.345, 0), [[0, -0.035], [0.022, -0.028], [0.032, 0], [0.026, 0.03], [0.014, 0.06]], 14, { smooth: true }); b.set(P.steel); for (let i = 0; i < 6; i++) { const a = i * 1.0472; b.tube([[Math.cos(a) * 0.146, -0.36, Math.sin(a) * 0.146], [Math.cos(a) * 0.09, -0.42, Math.sin(a) * 0.09], [0, -0.435, 0]], 0.003, { seg: 5, br: 0.04, bend: 3 }); } b.torus(M4(0, -0.418, 0), 0.085, 0.003, 24, 5); return b; }
export function buildWheel() { const b = new Builder(); b.set(P.steel).wheel(null, 0.25, { rim: 0.014, spokes: 6, stem: 0.10, dish: 0.03 }); b.set(P.wood).torus(null, 0.25, 0.0165, 48, 10); b.set(P.brass).lathe(M4(0.21, 0.01, 0), [[0.014, 0], [0.016, 0.02], [0.02, 0.07], [0.012, 0.085], [0, 0.088]], 12, { smooth: true }); return b; }
export const WHEELS = [{ p: [0.93, 0.93, -2.62], kind: 'planeF' }, { p: [1.50, 0.93, -2.62], kind: 'planeA' }, { p: [-1.16, 0.95, -2.62], kind: 'helm' }];
