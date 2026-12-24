// Fittings shared by the three boats. All functions draw into a Geo at the current matrix.
const TAU = Math.PI * 2;
export function railing(g, pts, m, { h = 1.0, n = 3, r = 0.017, post = 1.1, y0 = 0, seg = 6 } = {}) {
  let L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]));
  const at = (s) => { let i = 1; while (i < pts.length - 1 && s > L[i]) i++; const t = (s - L[i - 1]) / (L[i] - L[i - 1] || 1); return pts[i - 1].map((v, k) => v + (pts[i][k] - v) * t); };
  for (let k = 1; k <= n; k++) g.pipe(pts.map((p) => [p[0], p[1] + y0 + h * k / n, p[2]]), k === n ? r * 1.35 : r, m, k === n ? 10 : seg, 0, false, k === n ? 0.35 : 0);
  const T = L[L.length - 1], c = Math.max(1, Math.round(T / post)); for (let i = 0; i <= c; i++) { const p = at(T * i / c); g.rod([p[0], p[1], p[2]], [p[0], p[1] + h + y0, p[2]], r * 1.25, m, 8); g.at(p[0], p[1], p[2], () => g.cyl(0.045, 0.02, m, 10)); }
}
export function ladder(g, x, y0, y1, z, m, { w = 0.36, rx = 0, step = 0.3 } = {}) { g.at(x, y0, z, () => { const h = y1 - y0; for (const s of [-1, 1]) g.rod([s * w / 2, 0, 0], [s * w / 2, h, 0], 0.018, m, 8); for (let y = step; y < h; y += step) g.rod([-w / 2, y, 0], [w / 2, y, 0], 0.012, m, 6); }, 0, rx); }
export function wheel(g, r, m, m2, spokes = 4, tube = 0.013) { g.torus(r, tube, m, 28, 8); g.at(0, -0.02, 0, () => g.cyl(0.03, 0.04, m2, 12)); for (let i = 0; i < spokes; i++) { const a = i / spokes * TAU; g.rod([0, 0, 0], [Math.cos(a) * r, 0, Math.sin(a) * r], tube * 0.75, m, 6); } }
export function bollards(g, x, y, z, m, r = 0.085) { g.at(x, y, z, () => { g.box(0, 0.02, 0, 0.26, 0.04, 0.72, m.paint, 0.01); for (const s of [-1, 1]) g.at(0, 0.03, s * 0.2, () => g.lathe([[r * 0.9, 0], [r * 0.8, 0.1], [r * 0.8, 0.17, 0.6], [r * 1.12, 0.21, 1], [r * 1.12, 0.24, 1], [r * 0.9, 0.262, 0.5], [0, 0.268]], 16, m.paint)); }); }
export function cleat(g, x, y, z, m) { g.at(x, y, z, () => { g.box(0, 0.05, 0, 0.07, 0.1, 0.14, m.paint); g.pipe([[0, 0.1, -0.2], [0, 0.115, -0.1], [0, 0.11, 0], [0, 0.115, 0.1], [0, 0.1, 0.2]], 0.024, m.paint, 8, 3, false, 0.6); }); }
export function hatch(g, x, y, z, m, r = 0.36) { g.at(x, y, z, () => { g.lathe([[r + 0.07, 0], [r + 0.07, 0.05, 1], [r + 0.03, 0.06, 0.4], [r + 0.03, 0.1, 1], [r * 0.7, 0.15, 0.1], [0, 0.17]], 32, m.paint); g.box(0, 0.09, r + 0.07, 0.24, 0.07, 0.12, m.paint); for (const s of [-1, 1]) g.box(s * r * 0.5, 0.155, -r * 0.35, 0.03, 0.03, 0.2, m.steel); g.at(0, 0.17, 0, () => { g.cyl(0.05, 0.04, m.steel, 12); }); }); }
/** tower hatch: coaming, shaft with a ladder, red light far below. Origin on the floor; the lid is a moving part, see hatchLid */
export function towerHatch(g, m, r, wear = 1) {
  g.lathe([[r + 0.09, 0], [r + 0.09, 0.1, 0.6], [r + 0.06, 0.13, wear], [r + 0.02, 0.13, wear], [r, 0.1, 0.5], [r, -2.1]], 36, m.paint); g.lathe([[r - 0.01, -2.05], [0, -2.05]], 24, m.glow);
  for (const s of [-1, 1]) { g.rod([s * 0.13, -2, r - 0.07], [s * 0.13, 0.02, r - 0.07], 0.012, m.steel, 8); g.box(s * 0.09, 0.1, r + 0.1, 0.04, 0.06, 0.08, m.paint, 0.008); } for (let y = -1.9; y < -0.1; y += 0.29) g.rod([-0.13, y, r - 0.07], [0.13, y, r - 0.07], 0.011, m.steel, 8);
}
/** the lid, hinge at the origin, closed = flat toward -z */
export function hatchLid(g, m, r) { g.at(0, 0, -r - 0.07, () => { g.lathe([[0, 0], [r + 0.03, 0], [r + 0.045, 0.02, 1], [r + 0.045, 0.05, 1], [r - 0.03, 0.1, 0.2], [0, 0.13]], 36, m.paint); g.at(0, 0.13, 0, () => g.cyl(0.05, 0.03, m.steel, 14)); g.lathe([[r - 0.02, -0.018], [r + 0.02, -0.018], [r + 0.02, 0]], 32, m.rubber); g.at(0, -0.07, 0, () => { wheel(g, 0.12, m.steel, m.steel, 3, 0.012); g.cyl(0.02, 0.07, m.steel, 10); }); }); for (const s of [-1, 1]) g.box(s * 0.09, 0.02, -0.03, 0.035, 0.05, 0.16, m.paint, 0.008); g.rod([-0.13, 0, 0], [0.13, 0, 0], 0.016, m.steel, 10); }
export function lifebuoy(g, m) { const R = 0.27; g.torus(R, 0.062, m.red, 36, 12); for (let i = 0; i < 4; i++) { const a = (i + 0.5) * Math.PI / 2; g.push().ry(-a).tr(R, 0, 0); const p = []; for (let k = 0; k <= 12; k++) { const b = k / 12 * TAU; p.push([Math.cos(b) * 0.0, Math.sin(b), 0]); } g.at(0, 0, -0.045, () => g.lathe([[0.066, 0], [0.066, 0.09]], 14, m.white), 0, Math.PI / 2); g.pop(); } }
export function junction(g, x, y, z, m, w = 0.16, h = 0.22, ry = 0) { g.at(x, y, z, () => { g.box(0, 0, 0, w, h, 0.08, m.paint, 0.012); for (const a of [-1, 1]) for (const b of [-1, 1]) g.at(a * (w / 2 - 0.022), b * (h / 2 - 0.022), 0.038, () => g.cyl(0.009, 0.012, m.steel, 6), 0, Math.PI / 2); g.pipe([[0, h / 2 - 0.01, 0], [0, h / 2 + 0.12, 0], [0, h / 2 + 0.2, -0.03]], 0.014, m.rubber, 8, 3); }, ry); }
export function voicePipe(g, m) { g.pipe([[0, 0, 0], [0, 0.7, 0], [0, 0.95, 0.03], [0, 1.06, 0.12]], 0.028, m.paint, 12, 4); g.push().tr(0, 1.06, 0.12).rx(0.95); g.lathe([[0.028, 0], [0.03, 0.03], [0.055, 0.09], [0.075, 0.12, 0.8], [0.068, 0.122, 0.8], [0.03, 0.05], [0, 0.03]], 20, m.brass); g.pop(); }
/** U-Boot-Zieloptik: pillar with bearing ring and pressure-proof 7x50 binocular, looking to -z. Origin on the floor, optics at y=h */
export function uzo(g, m, h = 1.32) {
  g.lathe([[0.17, 0], [0.17, 0.02, 0.8], [0.12, 0.05], [0.085, 0.12], [0.075, 0.5], [0.075, h - 0.38], [0.1, h - 0.33, 0.6], [0.135, h - 0.3, 1], [0.135, h - 0.255, 1], [0.12, h - 0.245, 0.3], [0.05, h - 0.24], [0.045, h - 0.14], [0, h - 0.14]], 28, m.paint);
  g.at(0, h - 0.248, 0, () => g.lathe([[0.129, 0], [0.129, 0.006, 0.6], [0.095, 0.006, 0.2]], 36, m.brass));
  g.at(0, h - 0.3, 0, () => { for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; g.at(Math.cos(a) * 0.15, -0.02, Math.sin(a) * 0.15, () => g.cyl(0.012, 0.05, m.steel, 6)); } });
  g.box(0, h - 0.12, 0.01, 0.2, 0.035, 0.12, m.gunmetal, 0.008); for (const s of [-1, 1]) g.box(s * 0.092, h - 0.075, 0.01, 0.016, 0.1, 0.07, m.gunmetal, 0.004);
  binocular(g, m, h, 1.0); g.pipe([[-0.1, h - 0.12, 0.05], [-0.17, h - 0.14, 0.13], [-0.19, h - 0.15, 0.22]], 0.013, m.rubber, 8, 4); g.pipe([[0.1, h - 0.12, 0.05], [0.17, h - 0.14, 0.13], [0.19, h - 0.15, 0.22]], 0.013, m.rubber, 8, 4);
}
export function binocular(g, m, y, k = 1, z = 0) {
  g.push().tr(0, y, z).sc(k); for (const s of [-1, 1]) { g.push().tr(s * 0.048, 0, 0.09).rx(-Math.PI / 2); // axis toward -z
    g.lathe([[0, 0], [0.017, 0], [0.021, 0.004, 0.6], [0.021, 0.03], [0.016, 0.036], [0.016, 0.055], [0.033, 0.07], [0.036, 0.08], [0.036, 0.13], [0.03, 0.14]], 20, m.rubber); g.push().tr(s * 0.012, 0, 0);
    g.lathe([[0.02, 0.12], [0.03, 0.15], [0.036, 0.235, 0.2], [0.04, 0.24, 0.9], [0.04, 0.268, 0.9], [0.035, 0.268, 0.5], [0.033, 0.25]], 24, m.gunmetal); g.lathe([[0.034, 0.252], [0.02, 0.256], [0, 0.257]], 20, m.glass); g.pop().pop(); }
  g.push().tr(0, 0, 0.0).rx(-Math.PI / 2); g.cyl(0.016, 0.07, m.gunmetal, 12); g.pop(); g.box(0, 0, -0.045, 0.1, 0.014, 0.02, m.gunmetal, 0.003); g.box(0, 0, 0.02, 0.1, 0.014, 0.02, m.gunmetal, 0.003); g.pop();
}
/** periscope mast; y=0 is the head optics, the tube goes down len metres. Window looks to -z */
export function periscope(g, m, len, r = 0.09, attack = true) {
  const n = attack ? 0.032 : 0.055;
  g.lathe([[r, -len], [r, -1.35], [r * 0.98, -1.3, 0.4], [r * 0.78, -1.1], [n * 1.35, -0.75], [n, -0.35], [n, -0.09], [n * 1.18, -0.07, 0.5], [n * 1.18, 0.075, 0.5], [n * 0.9, 0.1, 0.6], [0, 0.11]], 24, m.steel);
  g.push().tr(0, 0, -n * 1.0).rx(-Math.PI / 2); const q = attack ? 0.021 : 0.036; g.lathe([[q * 1.35, 0], [q * 1.4, n * 0.42, 0.5], [q * 1.25, n * 0.5, 0.9], [q, n * 0.5, 0.6], [q * 0.96, n * 0.3]], 24, m.gunmetal); g.lathe([[q, n * 0.36], [q * 0.6, n * 0.42], [0, n * 0.45]], 20, m.glass); g.pop();
}
/** single 2 cm flak on a pedestal, muzzle to -z before rotation. Origin on the platform */
export function flak20(g, m, yaw = 0, pitch = 0.35, shield = false) {
  g.push().ry(yaw); g.lathe([[0.36, 0], [0.36, 0.03, 0.9], [0.3, 0.05], [0.2, 0.16], [0.13, 0.5], [0.12, 0.78], [0.18, 0.84, 0.7], [0.18, 0.9, 0.9], [0, 0.92]], 28, m.paint); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; g.at(Math.cos(a) * 0.325, 0.03, Math.sin(a) * 0.325, () => g.cyl(0.018, 0.022, m.steel, 6)); }
  for (const s of [-1, 1]) { g.box(s * 0.13, 1.06, 0, 0.03, 0.34, 0.2, m.paint); g.at(s * 0.115, 1.17, 0, () => g.cyl(0.045, 0.05, m.steel, 14), 0, 0, -s * Math.PI / 2); }
  g.push().tr(0, 1.17, 0).rx(pitch); g.box(0, 0, 0.28, 0.13, 0.15, 0.82, m.gunmetal, 0.014); g.box(0, 0.03, -0.2, 0.1, 0.1, 0.3, m.gunmetal, 0.012); // receiver
  g.push().rx(-Math.PI / 2); g.lathe([[0.034, 0.3], [0.034, 0.6], [0.026, 0.62], [0.019, 1.2], [0.017, 1.62], [0.03, 1.64, 0.8], [0.034, 1.8, 0.8], [0.013, 1.8], [0.011, 1.7]], 16, m.gunmetal); g.at(0, 0.33, 0, () => { const p = []; for (let i = 0; i <= 90; i++) { const a = i / 90 * TAU * 11; p.push([Math.cos(a) * 0.045, i / 90 * 0.42, Math.sin(a) * 0.045]); } g.pipe(p, 0.006, m.steel, 5); }); g.pop();
  g.push().tr(0, 0.16, 0.05); g.box(0, 0.05, 0, 0.09, 0.28, 0.17, m.gunmetal, 0.012); g.pop(); // magazine
  for (const s of [-1, 1]) { g.pipe([[s * 0.06, 0, 0.6], [s * 0.2, 0.02, 0.72], [s * 0.24, 0.0, 0.9]], 0.014, m.steel, 8, 4); g.pipe([[s * 0.24, 0.03, 0.78], [s * 0.24, 0.09, 0.95], [s * 0.24, -0.02, 1.05], [s * 0.24, -0.14, 1.02]], 0.028, m.rubber, 8, 4); }
  g.at(-0.13, 0.17, 0.2, () => { g.torus(0.075, 0.004, m.steel, 28, 5); g.torus(0.035, 0.0025, m.steel, 20, 4); g.rod([-0.075, 0, 0], [0.075, 0, 0], 0.002, m.steel, 4); g.rod([0, 0, -0.075], [0, 0, 0.075], 0.002, m.steel, 4); }, 0, Math.PI / 2); g.rod([-0.13, 0.095, 0.2], [-0.06, 0.03, 0.2], 0.007, m.steel, 6); g.pop();
  if (shield) for (const s of [-1, 1]) g.box(s * 0.38, 1.2, -0.3, 0.48, 0.75, 0.014, m.paint, 0.004); g.pop();
}
export function insulatorWire(g, a, b, r, m, insul = []) { g.pipe([a, b], r, m.wire, 6); for (const t of insul) { const p = a.map((v, i) => v + (b[i] - v) * t), d = b.map((v, i) => v - a[i]), l = Math.hypot(...d), q = p.map((v, i) => v + d[i] / l * 0.3); g.rod(p, q, 0.036, m.white, 10); for (const k of [0.08, 0.15, 0.22]) { const e = p.map((v, i) => v + d[i] / l * k), f = p.map((v, i) => v + d[i] / l * (k + 0.025)); g.rod(e, f, 0.055, m.white, 12); } } }
export function lifeRaftLid(g, x, y, z, m, r = 0.3) { g.at(x, y, z, () => { g.lathe([[r, 0], [r, 0.035, 1], [r - 0.03, 0.05, 0.3], [0, 0.055]], 28, m.paint); g.box(0, 0.06, 0, r * 1.3, 0.02, 0.035, m.steel, 0.004); }); }
/** round instrument face at the current origin, facing +y */
export function dial(g, r, m) { g.surf(32, [0, 1], (u, v) => { const a = u * TAU, x = Math.cos(a) * r * v, z = Math.sin(a) * r * v; return [x, 0, z, 0, x, -z]; }, m.dial(r)); }
