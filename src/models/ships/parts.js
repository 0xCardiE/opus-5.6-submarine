// Fittings shared by the ship builders. All positions in builder space (x starboard, y up, f forward).
import { ID, WS } from './kit.js';
const DARK = [0.008, 0.008, 0.008], BRASS = [0.42, 0.24, 0.09], CANVAS = [0.30, 0.28, 0.22];
const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
/** deckhouse with rounded front, rail on the roof */
export function house(k, P, x, y, f, w, h, l, o = {}) {
  k.set(ID.WALL, o.col || P.up, o.style ?? WS.PORTS); const out = k.rr(x, f, w, l, o.rf ?? 0.8, o.rb ?? 0.3);
  k.prism(out, y, y + h, { top: o.top ?? ID.STEELDECK, topCol: o.topCol || P.deck });
  if (o.lip !== false) k.set(ID.METAL, o.col || P.up).prism(k.rr(x, f, w + 0.36, l + 0.36, o.rf ?? 0.8, o.rb ?? 0.3), y + h, y + h + 0.12, { top: o.top ?? ID.STEELDECK, topCol: o.topCol || P.deck, bottom: true });
  if (o.rail) { k.set(ID.METAL, P.up); const n = out.filter((_, i) => i % (k.q ? 3 : 2) === 0 || o.rf < 1); k.rail(n.map((p) => [p[0], y + h + 0.1, p[1]]), 1.05, 1.8, true); }
  return y + h;
}
/** platform with splinter screen */
export function tub(k, P, x, y, f, r, h = 1.1, ax = 1, floor = true) {
  const n = k.q ? 18 : 9, o = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; o.push([x + Math.cos(a) * r * ax, f + Math.sin(a) * r]); }
  k.set(ID.METAL, P.up); if (floor) k.prism(o, y - 0.15, y, { bottom: true, top: ID.STEELDECK, topCol: P.deck }); if (h) { k.prism(o, y, y + h, { top: false }); k.prism(o.map((p) => [x + (p[0] - x) * 0.965, f + (p[1] - f) * 0.965]).reverse(), y, y + h, { top: false }); }
}
export function funnel(k, P, x, y, f, rx, rf, h, o = {}) {
  const rk = o.rake ?? 0.1, top = [x, y + h, f - h * rk], ax = rx / rf, col = o.col || P.funnel; k.begin('funnel', x, y, f, { h, r: rx });
  k.set(ID.METAL, col).sweep([[x, y - 0.6, f + 0.6 * rk], [x, y + h * 0.5, f - h * rk * 0.5], top], [rf * (o.flare || 1.04), rf, rf * 0.98], 24, { ax, dark: true });
  if (o.cap !== false) { k.set(ID.METAL, o.capCol || P.black); const c = o.capH || Math.max(0.9, h * 0.13); k.sweep([[x, y + h - c, f - (h - c) * rk], [x, y + h + 0.02, f - h * rk - 0.02]], [rf * 1.055, rf * 1.055], 24, { ax, caps: false }); }
  if (o.band) { k.set(ID.METAL, o.band); k.sweep([[x, y + h * 0.55, f - h * 0.55 * rk], [x, y + h * 0.76, f - h * 0.76 * rk]], rf * 1.035, 24, { ax, caps: false }); }
  if (k.q) { k.set(ID.METAL, col); for (const t of [0.36, 0.68, 0.985]) k.sweep([[x, y + h * t, f - h * t * rk], [x, y + h * t + 0.13, f - (h * t + 0.13) * rk]], rf * 1.075, 24, { ax, caps: false });
    k.rod([x, y, f + rf * 1.09], [x, y + h + 0.5, f + rf * 1.07 - (h + 0.5) * rk], 0.1); k.rod([x + rx * 0.35, y, f - rf * 1.03], [x + rx * 0.35, y + h + 0.2, f - rf * 1.02 - h * rk], 0.1);
    k.both((s) => { for (let i = 0; i < 2; i++) { const e = [x + s * (rx + 4 + i), y - 0.4, f + (i ? -1 : 1) * rf * 1.6]; k.line([x + s * rx * 0.9, y + h * 0.88, f - h * rk * 0.88 + (i ? -1 : 1) * rf * 0.3], e, 0.045); } });
    k.both((s) => k.line([x + s * rx * 0.96, y + 0.4, f + rf * 0.25], [x + s * rx * 0.96, y + h * 0.95, f + rf * 0.25 - h * rk], 0.32, 0.32, mul(col, 0.5))); }
  k.end(); k.anchors.funnels.push(k.pt(...top));
}
/** pole mast with cross-tree and stays. returns truck height */
export function mast(k, P, f, y, h, o = {}) {
  const r = o.r || 0.3, rk = o.rake || 0, top = [0, y + h, f - h * rk], at = (t) => [0, y + h * t, f - h * rk * t]; k.begin('mast', 0, y, f, { h, r }); k.set(ID.METAL, o.col || P.mast || P.up);
  k.tube([0, y, f], at(0.62), r, r * 0.75, 10); k.tube(at(0.6), top, r * 0.5, r * 0.22, 8);
  if (o.tripod) k.both((s) => k.rod([s * o.tripod, y, f - (o.tripodF ?? 3)], at(0.6), r * 0.62));
  if (o.yard) { const p = at(o.yardT || 0.72); k.rod([-o.yard, p[1], p[2]], [o.yard, p[1], p[2]], 0.09); k.both((s) => { k.line([s * o.yard, p[1], p[2]], at(0.93), 0.03); for (let i = 1; i <= 3; i++) k.line([s * o.yard * i / 3.2, p[1], p[2]], [s * (o.hal || 2.5) * (0.6 + i * 0.13), y + 1, f - 1.5], 0.02); }); }
  if (o.nest) { const p = at(o.nest); k.set(ID.METAL, P.up); k.at(0, p[1], p[2], 0, () => { k.cyl(0, 0, 0.35, 0.6, 0.75, 1.25, 10); }); }
  if (o.stays) { const w = o.stays; k.both((s) => { for (const d of [1.2, -1.2, -3.2]) k.line([s * w, y + (o.stayY || 0), f + d], at(0.6), 0.045); k.line([s * w * 0.8, y + (o.stayY || 0), f - 1], at(0.95), 0.03); }); }
  k.end(); return top;
}
/** cargo derricks lying at an angle from a mast foot. dirs: +1 forward, -1 aft */
export function derricks(k, P, f, y, h, len, dirs = [1, -1], o = {}) {
  k.set(ID.METAL, P.mast || P.up); if (o.house !== false) { k.set(ID.WALL, P.up, WS.PORTS); k.prism(k.rr(0, f, o.w || 5, 3.2, 0.4, 0.4), y, y + 2.6, { top: ID.STEELDECK, topCol: P.deck }); }
  const y0 = y + (o.house === false ? 1.4 : 3); for (const d of dirs) k.both((s) => { const lift = o.lift ?? 0.22, a = [s * 1.5, y0, f + d * 0.5], b = [s * (o.spread || 2.7), y0 + len * lift, f + d * (0.5 + len * Math.sqrt(1 - lift * lift))]; k.begin('mast', 0, y, f, { h }).set(ID.METAL, P.mast || P.up).rod(a, b, 0.19, 0.12);
    k.line(b, [s * 0.4, y + h * 0.62, f], 0.05); k.line(b, [s * 1.2, y + 3, f + d * 0.4], 0.035); k.line(b, [s * 5.5, y - 0.2, b[2] - d * 4], 0.035); k.end(); winch(k, P, s * 1.9, y + (o.house === false ? 0 : 0), f + d * 2.6); });
}
export function winch(k, P, x, y, f) { if (!k.q) return; k.set(ID.METAL, P.dark || P.up).box(x, y, f, 1.5, 0.5, 1.3); k.tube([x - 0.9, y + 0.75, f], [x + 0.9, y + 0.75, f], 0.36, 0.36, 8); }
export function hatch(k, P, f, y, w, l, x = 0) {
  k.set(ID.WALL, P.up, WS.PLAIN).box(x, y - 0.1, f, w, 1.15, l, { top: false }); k.set(ID.CANVAS, P.tarp || [0.10, 0.10, 0.085]); k.box(x, y + 1.05, f, w + 0.12, 0.16, l + 0.12, { inset: 0.1 });
  if (k.q) { k.set(ID.METAL, P.dark); for (const t of [-0.3, 0, 0.3]) k.box(x, y + 1.18, f + l * t, w + 0.2, 0.05, 0.12); }
}
export function vent(k, P, x, y, f, h = 2.4, r = 0.35, yaw = 0, inner = [0.25, 0.03, 0.02]) {
  if (!k.q && r < 0.3) return; k.at(x, y, f, yaw, () => { k.set(ID.METAL, P.up).sweep([[0, 0, 0], [0, h * 0.72, 0], [0, h * 0.93, r * 0.25], [0, h, r * 1.3]], [r, r, r * 1.25, r * 1.75], 10, { caps: false }); k.set(ID.METAL, inner); k.sweep([[0, h, r * 1.1], [0, h, r * 1.22]], r * 1.6, 10); });
}
export function boat(k, P, x, y, f, l = 8, w = 2.5, cover = true, col) { // y = keel height
  const n = k.q ? 8 : 4, h = l * 0.13 + 0.25; k.set(ID.CANVAS, col || P.boat || [0.42, 0.42, 0.40]); let prev = null;
  for (let i = 0; i <= n; i++) { const t = i / n * 2 - 1, b = w / 2 * Math.pow(Math.max(0, 1 - Math.abs(t) ** 2.6), 0.75), s = h * (1 + 0.22 * t * t), kl = h * 0.45 * Math.abs(t) ** 6, ff = f + t * l / 2; const nf = t * t * t * 0.8;
    const row = [k.vert(x - b, y + s, ff, -1, 0.1, nf), k.vert(x - b * 0.8, y + kl + (s - kl) * 0.38, ff, -0.8, -0.6, nf), k.vert(x, y + kl, ff, 0, -1, nf), k.vert(x + b * 0.8, y + kl + (s - kl) * 0.38, ff, 0.8, -0.6, nf), k.vert(x + b, y + s, ff, 1, 0.1, nf)]; if (prev) for (let j = 0; j < 4; j++) k.quad(prev[j], row[j], row[j + 1], prev[j + 1]); prev = row; }
  k.set(ID.CANVAS, cover ? CANVAS : [0.10, 0.07, 0.045]); prev = null; for (let i = 0; i <= n; i++) { const t = i / n * 2 - 1, b = w / 2 * Math.pow(Math.max(0, 1 - Math.abs(t) ** 2.6), 0.75), s = h * (1 + 0.22 * t * t) + 0.01, ff = f + t * l / 2, r = cover ? 0.38 * (1 - t * t) : -0.25; const row = [k.vert(x - b, y + s, ff, -0.4, 1, 0), k.vert(x, y + s + r, ff, 0, 1, 0), k.vert(x + b, y + s, ff, 0.4, 1, 0)]; if (prev) { k.quad(prev[0], row[0], row[1], prev[1]); k.quad(prev[1], row[1], row[2], prev[2]); } prev = row; }
}
export function davitBoat(k, P, x, y, f, l = 8.5, w = 2.6, up = 1.1) {
  const s = Math.sign(x); boat(k, P, x, y + up, f, l, w); k.set(ID.METAL, P.boat || P.up);
  for (const e of [-1, 1]) { const ff = f + e * l * 0.36; if (k.q) k.sweep([[x - s * w * 0.66, y, ff], [x - s * w * 0.62, y + up + 1.7, ff], [x - s * w * 0.35, y + up + 2.7, ff], [x + s * 0.1, y + up + 2.9, ff]], [0.13, 0.12, 0.1, 0.08], 6); else k.line([x - s * w * 0.66, y, ff], [x, y + up + 2.9, ff], 0.2); k.line([x, y + up + 2.8, ff], [x, y + up + 1.2, ff], 0.05); k.box(x, y, ff, w * 0.7, up + 0.15, 0.25); }
}
export function carley(k, P, x, y, f, l = 2.8, w = 1.5, tilt = 0) { if (!k.q) { k.set(ID.CANVAS, [0.25, 0.25, 0.22]).box(x, y, f, w, 0.4, l); return; } k.set(ID.CANVAS, [0.27, 0.27, 0.24]); const p = [], n = 12; for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2; p.push([x + Math.cos(a) * w / 2, y + 0.25 + Math.cos(a) * tilt, f + Math.sin(a) * l / 2]); } k.sweep(p, 0.23, 7, { caps: false }); }
export function searchlight(k, P, x, y, f, r = 0.55, yaw = 0, main = false) {
  k.at(x, y, f, yaw, () => { k.set(ID.METAL, P.up).cyl(0, 0, 0, r * 0.45, r * 0.4, r * 1.2, 8); k.tube([0, r * 1.9, -r * 0.8], [0, r * 1.9, r * 0.7], r, r, 14); k.set(ID.LENS, [0.2, 0.2, 0.2]).tube([0, r * 1.9, r * 0.7], [0, r * 1.9, r * 0.74], r * 0.9, r * 0.9, 14); });
  if (main || !k.anchors.searchlight) k.anchors.searchlight = k.pt(x, y + r * 1.9, f + 0.4);
}
// ---- guns (drawn pointing forward at the local origin) ----
export const barrel = (k, x, y, f, l, r, el = 0.03, col) => { const c = Math.cos(el), s = Math.sin(el), p = (t) => [x, y + s * l * t, f + c * l * t]; k.set(ID.METAL, col || k.col); if (r < 0.05 || (!k.q && r < 0.1)) k.line(p(0), p(1), r * 2.4, r * 2); else k.sweep([p(0), p(0.45), p(0.5), p(1)], [r * 1.55, r * 1.35, r * 1.12, r], 10, { dark: true }); };
export function turret15(k, P) { // British 15 inch Mk I
  k.set(ID.WALL, P.up, 0); const o = [[-3.1, 6.1], [3.1, 6.1], [4.7, 2.6], [4.75, -3.6], [3.3, -6.6], [-3.3, -6.6], [-4.75, -3.6], [-4.7, 2.6]]; k.prism(o, 0.25, 3.0, { inset: 0.42, topCol: P.deck, top: ID.STEELDECK });
  k.set(ID.METAL, P.up).cyl(0, -3.6, 0, 4.7, 4.7, 3.9, 28, { caps: false }); k.box(0, 3.0, -4.2, 7.6, 0.75, 1.1); k.set(ID.METAL, DARK); k.both((s) => k.box(s * 1.25, 1.0, 6.02, 1.35, 1.35, 0.14)); k.set(ID.CANVAS, CANVAS); k.both((s) => k.tube([s * 1.25, 1.75, 5.6], [s * 1.25, 1.85, 7.0], 0.72, 0.5, 12)); k.both((s) => barrel(k, s * 1.25, 1.8, 6.4, 10.4, 0.36, 0.045, P.up));
  k.set(ID.METAL, P.up); k.both((s) => k.box(s * 2.2, 2.95, 1.5, 0.5, 0.45, 0.7));
}
export function turretJP(k, P) { // 12.7 cm Type C/D twin
  k.set(ID.WALL, P.up, 0); const o = [[-1.55, 2.3], [1.55, 2.3], [2.15, 1.3], [2.15, -2.0], [1.3, -2.9], [-1.3, -2.9], [-2.15, -2.0], [-2.15, 1.3]]; k.prism(o, 0.1, 2.75, { inset: 0.38, top: ID.STEELDECK, topCol: P.up }); k.set(ID.METAL, P.up).cyl(0, -0.4, 0, 1.75, 1.75, 0.55, 18, { caps: false }); k.box(-0.9, 2.7, -0.7, 0.8, 0.45, 0.9);
  k.set(ID.CANVAS, [0.38, 0.37, 0.33]); k.both((s) => k.tube([s * 0.62, 1.55, 1.9], [s * 0.62, 1.62, 2.8], 0.36, 0.22, 10)); k.both((s) => barrel(k, s * 0.62, 1.6, 2.5, 4.1, 0.105, 0.05, P.up));
}
export function gunShield(k, P, o = {}) { // open-backed single or twin mount
  const w = o.w || 2.7, h = o.h || 2.1, l = o.l || 1.9, L = o.len || 4.7, r = o.r || 0.1; k.set(ID.METAL, P.up).cyl(0, 0, 0, 0.75, 0.55, 1.1, 12); k.box(0, 0.95, -0.35, 0.8, 0.75, 1.7);
  const t = 0.05, a = w / 2, e = o.slope ?? 0.5; const S = [[a, 0.35, l - e * 0], [a, h * 0.55, l - 0.05], [a, h, l - e]]; for (let i = 0; i < 2; i++) { const p = S[i], q = S[i + 1], ny = i ? 0.6 : 0.05; k.patch([[-p[0], p[1], p[2]], [p[0], p[1], p[2]], [q[0], q[1], q[2]], [-q[0], q[1], q[2]]], [0, ny, 1]); k.patch([[-p[0], p[1], p[2] - t], [p[0], p[1], p[2] - t], [q[0], q[1], q[2] - t], [-q[0], q[1], q[2] - t]], [0, -ny, -1]); }
  k.patch([[-a, h, l - e], [a, h, l - e], [a * 0.95, h + 0.08, -0.5], [-a * 0.95, h + 0.08, -0.5]], [0, 1, 0]); k.both((s) => { for (const d of [0, t]) { const X = s * (a - d), n = [d ? -s : s, 0, 0]; k.patch([[X, 0.35, l], [X, h, l - e], [X, h, -0.5], [X, 0.35, 0.2]], n); } });
  const xs = o.twin ? [-0.45, 0.45] : [0]; for (const x of xs) barrel(k, x, 1.35, l - 0.5, L, r, 0.06, P.up);
}
export function aa25(k, P, n = 3) { k.set(ID.METAL, P.dark || P.up).cyl(0, 0, 0, 0.55, 0.4, 0.7, 8); k.box(0, 0.7, -0.2, 1.1, 0.5, 1.1); for (let i = 0; i < n; i++) k.line([(i - (n - 1) / 2) * 0.32, 1.1, 0.2], [(i - (n - 1) / 2) * 0.32, 1.9, 2.0], 0.1, 0.07, P.dark || P.up); if (k.q) k.both((s) => k.box(s * 0.75, 0.55, -0.3, 0.35, 0.7, 0.6)); }
export function aa5(k, P) { // open twin 12.7 cm Type 89
  k.set(ID.METAL, P.up).cyl(0, 0, 0, 1.5, 1.25, 0.9, 16); k.both((s) => k.prism([[s * 0.75, 1.0], [s * 1.55, 0.8], [s * 1.6, -1.3], [s * 0.75, -1.4]], 0.7, 2.0, { inset: 0.12 })); k.box(0, 0.8, -0.3, 1.2, 1.5, 1.6); k.both((s) => barrel(k, s * 0.4, 1.95, 0.6, 4.7, 0.11, 0.35, P.up));
}
export function twin4(k, P) { k.set(ID.METAL, P.up).cyl(0, 0, 0, 1.2, 1, 0.6, 14); k.prism([[-1.6, 1.4], [1.6, 1.4], [1.7, -0.9], [-1.7, -0.9]], 0.5, 2.5, { inset: 0.18 }); k.both((s) => barrel(k, s * 0.35, 1.7, 1.2, 3.6, 0.09, 0.15, P.up)); }
export function pompom(k, P, n = 8) { k.set(ID.METAL, P.dark || P.up).cyl(0, 0, 0, 1.1, 0.9, 0.7, 12); k.box(0, 0.7, -0.2, 2.4, 1.3, 1.8); for (let i = 0; i < n; i++) k.line([-1 + (i % (n / 2)) * (2 / (n / 2 - 1)), i < n / 2 ? 1.3 : 1.7, 0.7], [-1 + (i % (n / 2)) * (2 / (n / 2 - 1)), (i < n / 2 ? 1.3 : 1.7) + 0.5, 2.3], 0.13, 0.1, P.dark || P.up); }
export function oerlikon(k, P) { k.set(ID.METAL, P.dark || P.up).cyl(0, 0, 0, 0.3, 0.2, 1.1, 8); k.line([0, 1.35, -0.6], [0, 1.75, 1.7], 0.14, 0.08); k.box(0, 1.0, 0.25, 1.2, 0.8, 0.05); }
export function tubes(k, P, n = 4, len = 8.6, sh = false) { // torpedo tubes, pointing forward
  k.set(ID.METAL, P.up).cyl(0, 0, 0, 1.2, 1.2, 0.8, 16); for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * 0.76; k.sweep([[x, 1.2, -len / 2], [x, 1.2, len * 0.2], [x, 1.2, len / 2]], [0.36, 0.36, 0.34], 10, { dark: true }); } if (sh) k.prism(k.rr(0, -0.6, n * 0.76 + 0.7, 3.6, 1.1, 0.5), 0.7, 2.6, { inset: 0.25 }); else k.box(0, 1.5, -0.8, 1, 0.8, 1.2);
}
export function dcRack(k, P, x, y, f, l = 5.5) { k.set(ID.METAL, P.dark || P.up); k.both((s) => { k.box(x + s * 0.5, y + 0.55, f, 0.08, 0.12, l); k.box(x + s * 0.5, y + 1.25, f, 0.08, 0.1, l); if (k.q) for (let i = 0; i <= 4; i++) k.box(x + s * 0.5, y, f - l / 2 + i * l / 4, 0.09, 1.35, 0.09); }); k.set(ID.METAL, [0.05, 0.05, 0.05]); const n = Math.floor(l / 0.62); for (let i = 0; i < n; i++) k.tube([x - 0.42, y + 0.85, f - l / 2 + 0.35 + i * 0.6], [x + 0.42, y + 0.85, f - l / 2 + 0.35 + i * 0.6], 0.24, 0.24, k.q ? 10 : 6); }
export function thrower(k, P, x, y, f) { const s = Math.sign(x) || 1; k.set(ID.METAL, P.dark || P.up).box(x, y, f, 0.8, 0.35, 0.8); k.tube([x, y + 0.3, f], [x + s * 0.55, y + 1.05, f], 0.17, 0.17, 7); k.set(ID.METAL, [0.05, 0.05, 0.05]).tube([x + s * 0.6, y + 1.25, f - 0.42], [x + s * 0.6, y + 1.25, f + 0.42], 0.24, 0.24, 9); }
export function anchor(k, P, x, y, f, sz = 1) { const s = Math.sign(x); k.set(ID.METAL, [0.03, 0.028, 0.026]); k.tube([x, y, f], [x + s * 0.12, y - 1.5 * sz, f - 0.1], 0.13 * sz, 0.16 * sz, 6); k.box(x + s * 0.1, y - 1.75 * sz, f - 0.1, 0.3 * sz, 0.3 * sz, 1.35 * sz); k.both((e) => k.tube([x + s * 0.14, y - 1.6 * sz, f - 0.1 + e * 0.6 * sz], [x + s * 0.16, y - 0.55 * sz, f - 0.1 + e * 0.42 * sz], 0.17 * sz, 0.04 * sz, 6)); k.tube([x - s * 0.25, y, f], [x + s * 0.1, y, f], 0.42 * sz, 0.42 * sz, 10, { dark: true }); }
export function groundTackle(k, P, H, f, base, big = 1) { // capstans, chain, bollards
  if (!k.q) return; const y = base(f) + 0.12; k.set(ID.METAL, P.dark || P.up); k.box(0, y, f - 4 * big, 2.6 * big, 0.8 * big, 1.4 * big); k.both((s) => { k.cyl(s * 1.1 * big, y, f - 2, 0.42 * big, 0.34 * big, 0.8 * big, 10); k.line([s * 1.1 * big, y + 0.12, f - 2], [s * Math.max(0.3, H.hb(f + 6 * big) * 0.62), base(f + 6 * big) + 0.2, f + 6 * big], 0.22, 0.22, [0.03, 0.026, 0.024]); });
  bollards(k, P, H, [f + 3 * big, f - 6 * big], base);
}
export function bollards(k, P, H, fs, base = (f) => H.dy(f)) { if (!k.q) return; k.set(ID.METAL, P.dark || P.up); for (const f of fs) k.both((s) => { for (const d of [-0.5, 0.5]) k.cyl(s * (H.hb(f) - 0.7), base(f), f + d, 0.19, 0.22, 0.6, 7); }); }
export function props(k, H, o = {}) { // shafts, brackets, screws and rudder(s)
  const f = o.f, r = o.r || 2, y = o.y ?? -H.T * 0.62, xs = o.xs || [0], n = o.blades || 3;
  for (const x of xs) { if (x) { k.set(ID.HULL, [0.1, 0.1, 0.1]); k.tube([x * 0.8, y + 0.35, f + (o.shaft || 14)], [x, y, f + 0.4], 0.2 * r / 1.8, 0.2 * r / 1.8, 8); k.rod([x, y, f + 1.2], [x * 0.55, y + r * 1.25, f + 1.2], 0.12); k.rod([x, y, f + 1.2], [x * 1.1, y + r * 1.3, f + 1.2], 0.12); }
    k.set(ID.BRONZE, BRASS); k.tube([x, y, f + 0.55], [x, y, f - 0.7], r * 0.17, r * 0.06, 10); for (let b = 0; b < n; b++) { const a = b / n * Math.PI * 2 + 0.4, c = Math.cos(a), s = Math.sin(a), T = [-s, c], pt = (rr, w, d) => [x + c * rr + T[0] * w, y + s * rr + T[1] * w, f + d]; k.patch([pt(r * 0.12, -r * 0.1, 0.2), pt(r * 0.12, r * 0.1, -0.2), pt(r * 0.62, r * 0.33, -0.3), pt(r * 0.62, -r * 0.28, 0.25)], [T[0] * -0.4, T[1] * -0.4, 1]); k.patch([pt(r * 0.62, -r * 0.28, 0.25), pt(r * 0.62, r * 0.33, -0.3), pt(r, r * 0.12, -0.12), pt(r, -r * 0.06, 0.08)], [T[0] * -0.4, T[1] * -0.4, 1]); } }
  k.set(ID.HULL, [0.1, 0.1, 0.1]); for (const x of o.rx || [0]) { const rf = o.rf ?? f - r - 0.8, l = o.rl || r * 1.5, y1 = o.ry1 ?? 0.2, y0 = o.ry0 ?? -H.T * 0.93; k.prism([[x, rf + l / 2], [x + 0.28, rf + l * 0.2], [x, rf - l / 2], [x - 0.28, rf + l * 0.2]], y0, y1, { bottom: true, top: ID.HULL }); }
}
export function flag(k, f, y, h = 1.6, x = 0, staff = 3.5) { k.set(ID.METAL, [0.3, 0.28, 0.24]).line([x, y, f], [x, y + staff, f - 0.35], 0.07); const Y = y + staff - h - 0.1, w = h * 1.7, n = 5; k.set(ID.FLAG, [1, 1, 1]); for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n; k.patch([[x, Y, f - 0.3 - a * w], [x, Y, f - 0.3 - b * w], [x, Y + h, f - 0.3 - b * w], [x, Y + h, f - 0.3 - a * w]], [1, 0, 0], [[a, 0], [b, 0], [b, 1], [a, 1]]); } }
/** open lattice / mattress radar and similar aerials as lines */
export function radarJP(k, P, x, y, f) { k.set(ID.METAL, P.dark || P.up); k.both((s) => k.sweep([[x + s * 0.45, y, f], [x + s * 0.45, y, f + 0.5], [x + s * 0.45, y, f + 1.0]], [0.14, 0.2, 0.42], 8, { dark: true })); k.box(x, y - 0.7, f - 0.2, 0.9, 1.4, 0.7); }
export function radar13(k, P, x, y, f, h = 3.6) { k.set(ID.METAL, P.dark || P.up); for (const d of [-0.16, 0.16]) k.line([x + d, y, f], [x + d, y + h, f], 0.07); for (let i = 0; i <= 6; i++) k.line([x - 0.75, y + h * i / 6, f + 0.1], [x + 0.75, y + h * i / 6, f + 0.1], 0.06); }
export function lantern271(k, P, x, y, f) { k.set(ID.METAL, P.up).box(x, y, f, 1.9, 1.5, 1.9); k.cyl(x, y + 1.5, f, 0.85, 0.85, 1.7, 12); k.ball(x, y + 3.2, f, 0.85, 0.35, 0.85, 12, true); }
export function director(k, P, x, y, f, w = 2.4, arm = 0) { k.set(ID.METAL, P.up).cyl(x, y, f, w * 0.42, w * 0.42, 0.8, 14); k.prism(k.rr(x, f, w, w * 0.95, 0.5, 0.3), y + 0.7, y + 2.2, { inset: 0.12 }); if (arm) k.tube([x - arm, y + 1.6, f - 0.1], [x + arm, y + 1.6, f - 0.1], 0.27, 0.27, 8); }
/** open bridge wing platform with screens and brackets */
export const wing = (k, P, y, f, w, l) => { k.set(ID.METAL, P.up).box(0, y - 0.1, f, w, 0.12, l, { bottom: true, top: ID.STEELDECK, topCol: P.deck }); k.both((s) => { k.box(s * w / 2, y, f, 0.06, 1.1, l); k.box(s * w * 0.42, y, f + l / 2, w * 0.16, 1.1, 0.06); k.rod([s * (w / 2 - 0.2), y - 0.1, f], [s * (w / 2 - 1.6), y - 2.3, f], 0.07); }); };
export { WS, ID, mul, DARK, CANVAS };
