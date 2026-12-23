// Conning towers. Common frame: bridge floor 4.9 m, coaming rim about 6.1 m, eye 6.6 m above the surfaced waterline.
import * as P from './parts.js';
const TAU = Math.PI * 2, ss = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** plan outline, s in -1..1: port quarter -> round the front (s=0) -> starboard quarter; |s|=1 meets astern */
export function outline({ zf, a, hw, hwa = hw, zr, b, pw = 2 }) {
  const e = (v) => Math.sign(v) * Math.pow(Math.abs(v), 2 / pw), pt = (s) => { const t = Math.abs(s), q = s < 0 ? -1 : 1; if (t < 0.4) { const th = t / 0.4 * Math.PI / 2; return [q * hw * e(Math.sin(th)), zf + a * (1 - e(Math.cos(th)))]; } if (t < 0.8) { const k = (t - 0.4) / 0.4; return [q * (hw + (hwa - hw) * k), zf + a + (zr - b - zf - a) * k]; } const th = (t - 0.8) / 0.2 * Math.PI / 2; return [q * hwa * Math.cos(th), zr - b + b * Math.sin(th)]; };
  const f = (s, off = 0) => { const p = pt(s), d = 0.004, A = pt(Math.max(-1, s - d)), B = pt(Math.min(1, s + d)); let tx = B[0] - A[0], tz = B[1] - A[1]; if (Math.abs(s) > 0.997) { tx = -1; tz = 0; } const l = Math.hypot(tx, tz) || 1; return [p[0] + tz / l * off, p[1] - tx / l * off, tz / l, -tx / l]; };
  return f;
}
const list = (a, b, n, extra = []) => [...Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n), ...extra].sort((x, y) => x - y);
/** sweep profile(s) = [[offset, y, wear], ...] along the outline */
export function sweep(g, O, S, prof, m) {
  const n = prof(0).length; const L = [0]; for (let i = 1; i < S.length; i++) { const a = O(S[i - 1]), b = O(S[i]); L.push(L[i - 1] + Math.hypot(a[0] - b[0], a[1] - b[1])); }
  g.surf(S, Array.from({ length: n }, (_, i) => i), (s, j) => { const q = prof(s)[j], p = O(s, q[0]); return [p[0], q[1], p[1], q[2] || 0, L[S.indexOf(s)] + 40, q[1] - 6.1]; }, m, true);
}
export function disc(g, cx, y, cz, r, m, r0 = 0) { g.surf(48, [r0, (r + r0) / 2, r], (u, q) => { const a = u * TAU; return [cx + Math.cos(a) * q, y, cz + Math.sin(a) * q, 0, Math.cos(a) * q, cz + Math.sin(a) * q]; }, m, false); }
function floor(g, O, y, m, off = -0.05, sMax = 0.8) { g.surf(list(0, sMax, 40), 10, (s, v) => { const p = O(s, off), x = p[0] * (v * 2 - 1); return [x, y, p[1], 0, x, p[1]]; }, m, false); }
const smoothProfile = (pts) => { const r = []; for (let i = 0; i < pts.length - 1; i++) { const [a, b] = [pts[i], pts[i + 1]], n = Math.max(1, Math.round(Math.hypot(a[0] - b[0], a[1] - b[1]) / 0.35)); for (let k = 0; k < n; k++) r.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, k ? 0 : a[2] || 0]); } r.push(pts[pts.length - 1]); return r; };

/** ribs, cables, boxes and hand rail on the inside of the bulwark */
function liner(g, O, m, { s1, y0, rim, step = 0.42, off = -0.07 }) {
  let acc = 0, last = O(-s1); for (let s = -s1; s <= s1; s += 0.002) { const p = O(s, off); acc += Math.hypot(p[0] - last[0], p[1] - last[1]); last = p; if (acc > step) { acc = 0; const h = rim(s) - 0.05 - y0; g.at(p[0], y0, p[1], () => { g.box(0, h / 2, 0.03, 0.012, h, 0.06, m.paint, 0.003); g.box(0, h / 2, 0.062, 0.05, h - 0.02, 0.01, m.paint, 0.003); }, Math.atan2(-p[2], -p[3])); } }
  const R = (dy, o) => list(-s1 + 0.01, s1 - 0.01, 70).map((s) => { const p = O(s, off + o); return [p[0], rim(s) + dy, p[1]]; });
  g.pipe(R(-0.13, -0.11), 0.019, m.paint, 10, 0, false, 0.45);           // grab rail
  g.pipe(R(-0.42, -0.085), 0.013, m.rubber, 8); g.pipe(R(-0.46, -0.085), 0.013, m.rubber, 8); g.pipe(R(-0.505, -0.09), 0.02, m.paint, 8);
}
const inward = (p) => Math.atan2(-p[2], -p[3]);

function tower7(g, m) {
  const O = outline({ zf: -2.62, a: 1.55, hw: 1.24, hwa: 1.1, zr: 3.7, b: 1.0, pw: 2.25 });
  const yF = 4.9, front = (s) => 1 - ss(0.3, 0.62, Math.abs(s)), rim = (s) => 5.9 + 0.08 * ss(0.3, 0.5, Math.abs(s)) - 0.45 * ss(0.62, 0.74, Math.abs(s));
  // outer skin: fillet, spray deflector at 4.5 m, flared wind deflector at the rim
  const outer = (s) => { const f = front(s), y = rim(s), w = 0.35 + 0.65 * f; return [...smoothProfile([[0.14, 1.72, 0.6], [0.05, 1.79], [0.012, 1.92], [0, 2.1], [0, 4.2]]), [0.02 * f, 4.32], [0.08 * f, 4.42], [0.17 * f, 4.5], [0.25 * f, 4.545, 0.7], [0.27 * f, 4.56, 1], [0.26 * f, 4.575, 1], [0.16 * f, 4.57, 0.2], [0.05 * f, 4.585], [0.008 * f, 4.63], [0, 4.8], [0, (4.8 + y) / 2], [0, y - 0.36], [0.02 * w, y - 0.24], [0.07 * w, y - 0.13], [0.145 * w, y - 0.045, 0.3], [0.19 * w, y - 0.004, 0.9], [0.19 * w, y + 0.006, 1], [0.165 * w, y + 0.004, 0.8], [0.08 * w, y - 0.05, 0.2], [-0.005, y - 0.075, 0.2]]; };
  sweep(g, O, list(-0.76, 0.76, 120), outer, m.paint);
  for (const q of [-1, 1]) sweep(g, O, list(q * 0.76, q, 24), () => smoothProfile([[0.14, 1.72, 0.6], [0.05, 1.79], [0.012, 1.92], [0, 2.1], [0, 4.2], [0, yF - 0.02, 0.6]]), m.paint);
  sweep(g, O, list(-0.76, 0.76, 120), (s) => { const y = rim(s); return [[-0.005, y - 0.075, 0.3], [-0.03, y - 0.05, 1], [-0.055, y - 0.06, 0.9], [-0.065, y - 0.09, 0.2], [-0.07, y - 0.2], [-0.07, (y + yF) / 2], [-0.07, yF + 0.12], [-0.07, yF]]; }, m.light);
  floor(g, O, yF, m.grate, -0.07, 0.8); liner(g, O, m, { s1: 0.72, y0: yF, rim });
  for (const q of [-1, 1]) { const p = O(q * 0.76, -0.035), h = rim(0.76) - yF; g.box(p[0], yF + h / 2 - 0.03, p[1], 0.075, h, 0.05, m.paint, 0.012); }
  // compass housing on the forward foot of the tower, with window
  g.push().tr(0, 1.73, -2.95); g.surf(24, 14, (u, v) => { const a = (u - 0.5) * Math.PI * 1.1, b = v * Math.PI / 2, r = Math.pow(Math.cos(b), 0.45); return [Math.sin(a) * 0.46 * r, 1.12 * Math.pow(Math.sin(b), 0.8), 0.35 - Math.cos(a) * 0.95 * r, 0.1, a, v]; }, m.paint, true); g.pop();
  g.at(0, 2.86, -2.72, () => { g.lathe([[0.16, 0], [0.16, 0.05, 1], [0.12, 0.09], [0, 0.11]], 20, m.paint); });
  // periscope block with the two housings
  g.push().tr(0, yF, 0.72); { const B = outline({ zf: -0.95, a: 0.35, hw: 0.23, hwa: 0.2, zr: 1.0, b: 0.35 }); sweep(g, B, list(-1, 1, 60), () => smoothProfile([[0.04, 0, 0.4], [0.0, 0.05], [0, 0.98], [-0.012, 1.02, 1], [-0.05, 1.03, 0.3], [-0.13, 1.03]]), m.paint); g.box(0, 1.018, 0.02, 0.36, 0.04, 1.62, m.paint, 0.008);
    for (const [z, h] of [[-0.55, 1.42], [0.5, 1.5]]) g.at(0, 0.95, z, () => g.lathe([[0.2, 0], [0.2, 0.09], [0.17, 0.13], [0.155, h - 1.12], [0.18, h - 1.08, 0.7], [0.18, h - 1.0, 1], [0.15, h - 0.98, 0.5], [0.098, h - 0.98]], 26, m.paint)); 
    for (const s of [-1, 1]) for (const z of [-0.6, 0, 0.55]) g.box(s * 0.225, 0.5, z, 0.02, 0.9, 0.04, m.paint, 0.004); } g.pop();
  g.at(0, 6.62, 0.17, () => P.periscope(g, m, 1.6, 0.095, false));
  g.at(0.52, yF, -1.98, () => P.uzo(g, m, 1.24)); // UZO, a little to starboard so that the bow stays clear
  g.at(-0.52, yF, -2.02, () => P.voicePipe(g, m), 0.15); g.at(-0.74, yF, -1.8, () => P.voicePipe(g, m), 0.35);
  // tower hatch, open, warm red light from below
  g.at(0.0, yF, -0.95, () => { g.lathe([[0.4, 0], [0.4, 0.1, 0.6], [0.37, 0.13, 1], [0.33, 0.13, 1], [0.31, 0.1, 0.5], [0.31, -0.9]], 36, m.paint); g.lathe([[0.3, -0.8], [0, -0.8]], 24, m.glow); g.push().tr(0, 0.12, 0.42).rx(1.9); g.at(0, 0, -0.38, () => { g.lathe([[0, 0], [0.37, 0], [0.38, 0.02, 1], [0.38, 0.05, 1], [0.3, 0.1, 0.2], [0, 0.13]], 32, m.paint); g.at(0, -0.05, 0, () => P.wheel(g, 0.12, m.steel, m.steel, 3, 0.012)); }); g.pop(); });
  { let p = O(-0.36, -0.12); P.junction(g, p[0], 5.35, p[1], m, 0.18, 0.25, inward(p)); p = O(0.47, -0.12); P.junction(g, p[0], 5.3, p[1], m, 0.24, 0.18, inward(p)); p = O(-0.5, -0.14); g.at(p[0], 5.22, p[1], () => { g.box(0, 0, 0, 0.42, 0.5, 0.15, m.paint, 0.02); for (const x of [-0.12, 0.12]) g.box(x, 0.12, 0.08, 0.04, 0.09, 0.02, m.steel, 0.004); }, inward(p));
    p = O(0.22, -0.12); g.at(p[0], 5.5, p[1], () => { g.push().rx(Math.PI / 2); g.lathe([[0, 0], [0.1, 0], [0.1, 0.05, 0.8], [0.085, 0.06, 0.8], [0.082, 0.05]], 28, m.brass); g.at(0, 0.052, 0, () => P.dial(g, 0.083, m)); g.pop(); }, inward(p));
    p = O(0.6, -0.16); g.at(p[0], 5.45, p[1], () => { g.push().rx(Math.PI / 2); P.wheel(g, 0.13, m.gunmetal, m.steel, 5); g.at(0, -0.1, 0, () => g.cyl(0.02, 0.1, m.steel, 10)); g.pop(); }, inward(p)); }
  // direction finder loop in its slot, starboard rim; commander's small mast to port
  g.at(1.12, 5.95, 0.35, () => { g.cyl(0.045, 0.3, m.paint, 14); g.at(0, 0.62, 0, () => g.torus(0.3, 0.026, m.paint, 40, 10), 0, Math.PI / 2); g.box(0, 0.3, 0, 0.09, 0.08, 0.09, m.paint); g.rod([0, 0.33, 0], [0, 0.9, 0], 0.012, m.steel); });
  // wintergarten: bandstand platform with the 2 cm C/30
  { const zc = 4.75, r = 1.52; disc(g, 0, yF, zc, r, m.grate); g.at(0, yF - 0.13, zc, () => g.lathe([[r - 0.02, 0], [r, 0.02, 0.8], [r, 0.13, 1], [r - 0.02, 0.135, 0.6]], 56, m.paint));
    for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; g.rod([Math.cos(a) * 0.2, yF - 0.07, zc + Math.sin(a) * 0.2], [Math.cos(a) * r, yF - 0.07, zc + Math.sin(a) * r], 0.03, m.paint, 6); }
    for (const s of [-1, 1]) { g.rod([s * 0.9, yF - 0.1, zc + 0.7], [s * 0.75, 1.75, zc + 0.5], 0.045, m.paint, 10); g.rod([s * 0.9, yF - 0.1, zc + 0.7], [s * 0.72, 3.2, zc - 0.9], 0.03, m.paint, 8); }
    g.at(0, 1.7, zc, () => g.cyl(0.24, yF - 1.75, m.paint, 24));
    const a0 = -0.72, a1 = Math.PI + 0.72, p = []; for (let i = 0; i <= 40; i++) { const a = a0 + (a1 - a0) * i / 40; p.push([Math.cos(a) * (r - 0.05), yF, zc + Math.sin(a) * (r - 0.05)]); } P.railing(g, p, m.paint, { h: 1.02, n: 3, post: 0.72 });
    for (const q of [-1, 1]) { const e = O(q * 0.76, -0.03); P.railing(g, [[e[0], yF, e[1]], [q * (r - 0.05) * Math.cos(-0.72), yF, zc + Math.sin(-0.72) * (r - 0.05)]], m.paint, { h: 0.98, n: 3, post: 0.8 }); }
    g.surf(12, 6, (u, v) => { const z = 3.0 + u * 0.75, x = (v * 2 - 1) * 0.95; return [x, yF - 0.003, z, 0, x, z]; }, m.grate);
    for (const s of [-1, 1]) g.at(s * 1.38, 5.45, zc + 0.75, () => P.lifebuoy(g, m), -s * 0.5 + Math.PI / 2, Math.PI / 2); }
  // outside: ladders, hand rails, air trunks, lamp
  for (const s of [-1, 1]) { P.railing(g, list(0.12, 0.66, 14).map((t) => { const p = O(s * t, 0.09); return [p[0], 2.45, p[1]]; }), m.paint, { h: 0.55, n: 1, post: 0.9, r: 0.014 }); g.at(s * 1.13, 1.75, 2.9, () => { g.box(0, 1.2, 0, 0.16, 2.4, 0.7, m.paint, 0.04); for (let i = 0; i < 9; i++) g.box(s * 0.083, 0.5 + i * 0.16, 0, 0.02, 0.05, 0.56, m.dark, 0.004); }); 
    const p = O(s * 0.44, 0.07); g.at(p[0], 5.1, p[1], () => { g.sphere(0.075, m.paint, 14, 1); g.at(0, 0, -0.05, () => g.cyl(0.04, 0.05, m.glass, 12), 0, -Math.PI / 2); }); }
  P.ladder(g, 0, 1.75, yF, 6.45, m.paint, { rx: -0.09 });
  return { O, eye: [0, 6.6, -1.2], mast: [0, 1.22], mastDown: 6.72, front: -2.62, aft: 6.3, wireF: [0, 5.62, -2.63], wireA: [0.95, 5.9, 5.5], emblem: { s0: 0.36, s1: 0.6, y0: 2.95, y1: 4.15 }, number: null, glow: [0, 4.75, -0.95], crew: [[-0.72, 4.9, 1.75, -1.75], [0.66, 4.9, 2.55, 2.2]], exhaust: [0, 1.4, 9.5], flak: { at: [0, yF, 4.85], shield: false } };
}

function towerG(g, m) {
  const O = outline({ zf: -2.6, a: 1.25, hw: 1.3, hwa: 1.2, zr: 9.4, b: 1.2, pw: 2.4 }), yF = 4.9, yC = 4.15;
  const zOf = (s) => O(s)[1], rim = (s) => 5.88 + 0.06 * ss(0.3, 0.45, Math.abs(s)), cut = (z) => (z < 2.0 ? 1 : 0);
  const top = (s) => { const z = zOf(s); return z < 1.8 ? rim(s) : yC + 0.02 + (rim(s) - yC) * (1 - ss(1.8, 2.8, z)); };
  const S = list(-1, 1, 200);
  sweep(g, O, S, (s) => { const y = top(s), f = 1 - ss(1.4, 2.2, zOf(s)); return [...smoothProfile([[0.02, 1.72, 0.5], [0, 1.85], [0, 3.9]]), [0, 3.9 + (y - 3.9) * 0.4], [0, 3.9 + (y - 3.9) * 0.75], [0.03 * f, y - 0.06, 0.3], [0.045 * f, y - 0.01, 1], [0.03 * f, y, 1], [0, y, 0.8], [-0.02, y - 0.02, 0.4]]; }, m.paint);
  sweep(g, O, list(-0.62, 0.62, 100), (s) => { const y = top(s); return [[-0.02, y - 0.02, 0.6], [-0.03, y - 0.1], [-0.03, (y + yF) / 2], [-0.03, Math.min(yF, y)]]; }, m.light);
  g.surf(16, 10, (u, v) => { const z = -2.5 + u * 5.1, x = 1.24 * (v * 2 - 1) * Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, -1.35 - z) / 1.22, 2.4))); return [x, yF, z, 0, x, z]; }, m.grate);
  g.box(0, (yF + yC) / 2, 2.62, 2.3, yF - yC, 0.05, m.paint);
  g.surf(20, 8, (u, v) => { const z = 2.6 + u * 6.75, x = 1.16 * (v * 2 - 1) * Math.sqrt(Math.max(0.0, 1 - Math.pow(Math.max(0, z - 8.2) / 1.2, 2))); return [x, yC, z, 0, x, z]; }, { ...m.deck, c: m.wood.c.map((v) => v * 0.6) });
  liner(g, O, m, { s1: 0.52, y0: yF, rim, step: 0.55, off: -0.03 });
  // windscreen with deadlights along the front of the coaming
  sweep(g, O, list(-0.3, 0.3, 40), () => [[0.03, 5.86, 0.4], [0.12, 5.93, 0.4], [0.17, 5.96, 1], [0.16, 5.975, 1], [0.1, 5.95], [0.02, 5.88]], m.paint);
  for (const s of [-0.21, -0.1, 0, 0.1, 0.21]) { const p = O(s, 0.0); g.at(p[0], 5.5, p[1], () => { for (const q of [0.012, -0.05]) { g.push().tr(0, 0, q).rx(Math.PI / 2); g.lathe([[0.075, 0], [0.105, 0, 0.5], [0.105, 0.025, 1], [0.078, 0.03, 0.8], [0.075, 0.01]], 22, m.brass); g.lathe([[0.076, 0.012], [0, 0.012]], 18, m.glass); g.pop(); } }, Math.atan2(p[2], p[3])); }
  // target bearing transmitters
  g.at(-0.55, yF, -1.9, () => P.uzo(g, m, 1.22)); g.at(0, yC, 3.75, () => P.uzo(g, m, 1.5), Math.PI);
  g.at(0.42, yF, -2.0, () => { g.lathe([[0.12, 0], [0.09, 0.05], [0.08, 0.85], [0.17, 0.95, 0.5], [0.18, 1.08, 1], [0.15, 1.1, 0.5], [0.14, 1.08]], 24, m.paint); g.at(0, 1.085, 0, () => P.dial(g, 0.141, m)); g.lathe([[0.15, 1.1], [0.15, 1.115, 1], [0.142, 1.115, 1], [0.141, 1.1]], 28, m.brass); }); // gyro repeater
  g.at(0.78, yF, -1.7, () => P.voicePipe(g, m), -0.3); { let p = O(-0.4, -0.09); P.junction(g, p[0], 5.4, p[1], m, 0.22, 0.28, inward(p)); p = O(0.42, -0.09); P.junction(g, p[0], 5.35, p[1], m, 0.3, 0.2, inward(p)); p = O(0.48, -0.12); g.at(p[0], 5.5, p[1], () => { g.push().rx(Math.PI / 2); g.lathe([[0, 0], [0.12, 0], [0.16, 0.06, 0.4], [0.17, 0.1, 1], [0.1, 0.05], [0, 0.05]], 26, m.paint); g.pop(); }, inward(p)); }
  g.at(0, yF, -0.75, () => { g.lathe([[0.42, 0], [0.42, 0.1, 0.6], [0.38, 0.14, 1], [0.34, 0.14, 1], [0.32, 0.1, 0.5], [0.32, -0.7]], 36, m.paint); g.lathe([[0.31, -0.6], [0, -0.6]], 24, m.glow); g.push().tr(0, 0.12, 0.43).rx(1.85); g.at(0, 0, -0.38, () => { g.lathe([[0, 0], [0.38, 0], [0.39, 0.02, 1], [0.39, 0.05, 1], [0.3, 0.1, 0.2], [0, 0.13]], 32, m.paint); }); g.pop(); });
  // periscope shears: two heavy tubes, web plates, braces, lookout stands
  const zs = [1.55, 2.75], yS = 10.4; for (const z of zs) g.at(0, yF - 0.8, z, () => g.lathe([[0.36, 0], [0.34, 0.8], [0.27, 2.0], [0.225, 3.6], [0.2, yS - yF + 0.6], [0.235, yS - yF + 0.64, 0.8], [0.235, yS - yF + 0.78, 1], [0.2, yS - yF + 0.8, 0.5], [0.12, yS - yF + 0.8]], 30, m.paint));
  g.box(0, 6.7, 2.15, 0.05, 3.6, 0.9, m.paint, 0.01); for (const y of [8.6, 9.4, 10.15]) g.box(0, y, 2.15, 0.1, 0.1, 0.9, m.paint, 0.02);
  for (const s of [-1, 1]) { for (const z of zs) g.rod([s * 0.95, yF, z + 0.3], [s * 0.12, 8.2, z], 0.045, m.paint, 10);
    const y = 7.75; g.surf(12, 6, (u, v) => { const a = (u - 0.5) * Math.PI, x = s * (0.2 + (0.95) * v * (0.75 + 0.25 * Math.cos(a * 1.0))), z = 2.15 + (u - 0.5) * 1.5; return [x, y, z, 0, x, z]; }, m.grate, s < 0); g.box(s * 0.6, y - 0.06, 2.15, 0.8, 0.07, 0.07, m.paint); g.box(s * 0.6, y - 0.06, 1.5, 0.7, 0.07, 0.07, m.paint); g.box(s * 0.6, y - 0.06, 2.8, 0.7, 0.07, 0.07, m.paint);
    P.railing(g, [[s * 0.35, y, 1.42], [s * 0.95, y, 1.45], [s * 1.12, y, 1.8], [s * 1.12, y, 2.5], [s * 0.95, y, 2.85], [s * 0.35, y, 2.88]], m.paint, { h: 1.0, n: 2, post: 0.75, r: 0.018 }); P.ladder(g, s * 0.3, yF, y, 1.2, m.paint, { w: 0.26 }); }
  // SJ radar on its mast ahead of the shears, SD mast aft
  g.at(0.36, yF, 0.72, () => { g.lathe([[0.12, 0], [0.1, 0.1], [0.085, 5.5], [0.075, 7.0], [0.1, 7.05, 0.6], [0.1, 7.15, 0.8], [0, 7.2]], 20, m.paint); g.rod([0, 4.9, 0], [-0.36, 4.9, 0.85], 0.04, m.paint, 8); g.rod([0, 3.0, 0], [-0.36, 3.0, 0.85], 0.04, m.paint, 8);
    g.push().tr(0, 7.45, 0).ry(0.35); g.surf(16, 10, (u, v) => { const a = (u - 0.5) * 1.7, x = Math.sin(a) * 0.62, y = (v - 0.5) * 0.52 * Math.sqrt(Math.max(0.05, 1 - (u * 2 - 1) ** 4)); return [x, y, 0.28 - Math.cos(a) * 0.45 * 0 - 0.32 * (x * x) / 0.38 - y * y * 0.5, 0.2, x, y]; }, m.gunmetal); g.rod([0, -0.3, 0.1], [0, 0, 0.25], 0.03, m.paint); g.rod([0, -0.24, 0], [0, 0, -0.22], 0.016, m.steel); g.box(0, 0, -0.22, 0.12, 0.05, 0.04, m.gunmetal); g.pop(); });
  g.at(0, yC, 3.35, () => { g.lathe([[0.1, 0], [0.075, 0.2], [0.05, 7.8], [0, 7.82]], 14, m.paint); g.rod([-0.6, 7.7, 0], [0.6, 7.7, 0], 0.022, m.steel); g.rod([-0.45, 7.45, 0], [0.45, 7.45, 0], 0.012, m.steel); });
  // cigarette deck: rails, 20 mm guns fore and aft
  { const p = []; for (let i = 0; i <= 30; i++) { const s = 0.62 + (1 - 0.62) * i / 30; p.push(s); } for (const q of [-1, 1]) P.railing(g, p.filter((s) => zOf(s) > 2.9).map((s) => { const e = O(q * s, -0.05); return [e[0], yC, e[1]]; }), m.paint, { h: 1.05, n: 3, post: 0.9 }); }
  { const zc = -4.35, y = 3.55; g.at(0, 1.72, zc, () => g.lathe([[0.75, 0], [0.75, y - 1.82], [1.15, y - 1.76, 0.4], [1.2, y - 1.74, 1], [1.2, y - 1.72, 1]], 44, m.paint)); disc(g, 0, y, zc, 1.19, m.grate); const p = []; for (let i = 0; i <= 26; i++) { const a = Math.PI * 0.5 + 0.75 + (TAU - 1.5) * i / 26; p.push([Math.cos(a) * 1.13, y, zc + Math.sin(a) * 1.13]); } P.railing(g, p, m.paint, { h: 0.95, n: 3, post: 0.75 }); g.at(0, y, zc, () => { g.push().sc(0.95); P.flak20(g, m, 0, 0.12); g.pop(); }); }
  P.ladder(g, 0.9, 1.72, yC, 9.2, m.paint, { rx: -0.08 }); for (const s of [-1, 1]) { P.railing(g, list(0.2, 0.75, 20).map((t) => { const p = O(s * t, 0.08); return [p[0], 2.5, p[1]]; }), m.paint, { h: 0.4, n: 1, post: 1.2, r: 0.015 }); g.at(s * 1.24, 4.9, 3.6, () => P.lifebuoy(g, m), 0, 0, Math.PI / 2); }
  return { O, eye: [0, 6.6, -1.1], mast: [0, 1.55], mastDown: 10.75, front: -2.6, aft: 9.4, wireF: null, wireA: [0, 10.2, 3.0], emblem: null, glow: [0, 4.75, -0.75], crew: [[-0.82, 7.75, 2.2, -1.4], [0.82, 7.75, 2.1, 1.5]], exhaust: [1.7, 1.2, 22], flak: { at: [0, yC, 6.6], shield: true }, number: { s0: 0.405, s1: 0.5, y0: 3.55, y1: 4.55 } };
}

function towerU(g, m) {
  const O = outline({ zf: -2.45, a: 1.35, hw: 1.12, hwa: 0.92, zr: 4.1, b: 1.3, pw: 2.1 }), yF = 4.9, rim = (s) => 5.88 - 0.02 * ss(0.4, 0.6, Math.abs(s)), zOf = (s) => O(s)[1], top = (s) => rim(s) - 1.15 * ss(1.35, 2.6, zOf(s));
  sweep(g, O, list(-1, 1, 180), (s) => { const y = top(s), f = 1 - ss(0.2, 0.55, Math.abs(s)); return [...smoothProfile([[0.24, 1.72, 0.4], [0.12, 1.84], [0.05, 2.05], [0.02, 2.5], [0, 3.2], [-0.02, 4.4]]), [-0.02, (4.4 + y) / 2], [0, y - 0.2], [0.05 * f, y - 0.09], [0.12 * f, y - 0.02, 0.7], [0.12 * f, y, 1], [0.05 * f, y + 0.012, 1], [-0.03, y, 1], [-0.05, y - 0.03, 0.6]]; }, m.paint);
  sweep(g, O, list(-0.78, 0.78, 100), (s) => { const y = top(s); return [[-0.05, y - 0.03, 0.6], [-0.065, y - 0.12], [-0.065, (y + yF) / 2], [-0.065, Math.min(yF, y)]]; }, m.light);
  g.surf(40, 10, (u, v) => { const s = u * 0.995, p = O(s, -0.05), x = p[0] * (v * 2 - 1); return [x, yF - 0.02 * 0, p[1], 0, x, p[1]]; }, m.grate); liner(g, O, m, { s1: 0.56, y0: yF, rim, step: 0.5, off: -0.065 });
  g.at(0.46, yF, -1.72, () => { g.push().tr(0, -0.1, 0); g.lathe([[0.14, 0], [0.1, 0.05], [0.08, 0.95], [0.16, 1.02, 0.6], [0.17, 1.13, 1], [0.13, 1.15, 0.4]], 26, m.paint); g.at(0, 1.152, 0, () => P.dial(g, 0.135, m)); g.lathe([[0.16, 1.14], [0.16, 1.165, 1], [0.137, 1.165, 1], [0.135, 1.14]], 30, m.brass); P.binocular(g, m, 1.33, 1.1); g.rod([0, 1.1, 0.0], [0, 1.31, 0], 0.02, m.gunmetal); g.pop(); }); // torpedo sight on the gyro repeater
  g.at(-0.45, yF, -1.8, () => P.voicePipe(g, m), 0.2); g.at(-0.62, yF, -1.6, () => P.voicePipe(g, m), 0.3);
  g.at(0, yF, -0.8, () => { g.lathe([[0.38, 0], [0.38, 0.1, 0.6], [0.35, 0.13, 1], [0.31, 0.13, 1], [0.29, 0.1, 0.5], [0.29, -0.8]], 36, m.paint); g.lathe([[0.28, -0.7], [0, -0.7]], 24, m.glow); g.push().tr(0, 0.12, 0.4).rx(1.95); g.at(0, 0, -0.36, () => g.lathe([[0, 0], [0.35, 0], [0.36, 0.02, 1], [0.36, 0.05, 1], [0.28, 0.1, 0.2], [0, 0.12]], 32, m.paint)); g.pop(); });
  { let p = O(-0.38, -0.12); P.junction(g, p[0], 5.35, p[1], m, 0.2, 0.26, inward(p)); p = O(0.42, -0.12); P.junction(g, p[0], 5.3, p[1], m, 0.26, 0.2, inward(p)); p = O(0.52, -0.12); g.at(p[0], 5.35, p[1], () => g.box(0, 0, 0, 0.36, 0.42, 0.13, m.paint, 0.02), inward(p)); }
  // periscope standards
  const zs = [0.75, 1.95]; for (const [i, z] of zs.entries()) g.at(0, yF, z, () => g.lathe([[0.3, 0], [0.27, 0.15], [0.2, 0.9], [0.165, 3.0 - i * 0.5], [0.19, 3.05 - i * 0.5, 0.8], [0.19, 3.18 - i * 0.5, 1], [0.15, 3.2 - i * 0.5, 0.4], [0.1, 3.2 - i * 0.5]], 28, m.paint));
  g.box(0, 5.9, 1.35, 0.04, 1.9, 0.9, m.paint, 0.01); g.rod([0, 7.2, 0.8], [0, 7.0, 1.9], 0.04, m.paint, 10); g.at(0, 8.0, 1.95, () => P.periscope(g, m, 1.4, 0.09, false));
  g.at(-0.55, yF, 1.5, () => { g.lathe([[0.05, 0], [0.04, 0.2], [0.025, 3.9], [0, 3.92]], 12, m.paint); });
  P.railing(g, list(0.8, 1, 14).map((s) => { const p = O(s, -0.06); return [p[0], 4.95, p[1]]; }), m.paint, { h: 0.95, n: 3, post: 0.75 }); P.railing(g, list(0.8, 1, 14).map((s) => { const p = O(-s, -0.06); return [p[0], 4.95, p[1]]; }), m.paint, { h: 0.95, n: 3, post: 0.75 });
  P.ladder(g, 0, 1.75, yF, 4.32, m.paint, { rx: -0.05 }); for (const s of [-1, 1]) { P.railing(g, list(0.1, 0.72, 16).map((t) => { const p = O(s * t, 0.11); return [p[0], 2.6, p[1]]; }), m.paint, { h: 0.4, n: 1, post: 1, r: 0.014 }); g.at(s * 0.95, 5.4, 2.55, () => P.lifebuoy(g, m), Math.PI / 2, Math.PI / 2); }
  return { O, eye: [0, 6.6, -1.05], mast: [0, 0.75], mastDown: 8.25, front: -2.45, aft: 4.1, wireF: [0.8, 5.72, -1.9], wireA: [0, 7.1, 2.05], emblem: null, glow: [0, 4.75, -0.8], crew: [[0.55, 4.9, 1.5, 1.9]], exhaust: [0.9, 1.0, 13], flak: { at: [0, yF, 3.15], shield: false }, number: null };
}
export const TOWERS = { type7: tower7, gato: towerG, uclass: towerU };
