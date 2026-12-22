// Lookout in oilskins with binoculars up. Faces -z, feet at the origin, 1.76 m tall.
import { binocular } from './parts.js';
export function buildLookout(g, m, coat, seed = 1) {
  const n = (a, y) => Math.sin(a * 3 + y * 5 + seed) * 0.42 + Math.pow(Math.abs(Math.sin(a * 4.5 + y * 2.2 + seed * 2.1)), 3) * 0.55 + Math.sin(a * 11 - y * 17 + seed) * 0.16;
  // coat: elliptical sections [y, rx, rz, cz, fold]
  const C = [[0.36, .235, .2, .02, .022], [0.42, .23, .195, .02, .022], [0.7, .205, .17, .015, .017], [0.95, .19, .145, .01, .01], [1.05, .19, .14, .005, .008], [1.2, .205, .145, 0, .007], [1.34, .215, .14, .0, .006], [1.42, .19, .12, .005, .004], [1.475, .12, .095, .005, .002], [1.52, .075, .08, -.005, 0]];
  const at = (y) => { let i = 0; while (i < C.length - 2 && y > C[i + 1][0]) i++; const t = Math.min(1, (y - C[i][0]) / (C[i + 1][0] - C[i][0])), s = t * t * (3 - 2 * t); return C[i].map((v, k) => v + (C[i + 1][k] - v) * (k ? s : t)); };
  g.surf(72, 48, (u, v) => { const y = 0.36 + v * 1.16, a = u * Math.PI * 2, q = at(y), f = 1 + n(a, y) * q[4] * 5.5 - 0.05 * Math.exp(-(((y - 1.0) / 0.022) ** 2)); return [Math.cos(a) * q[1] * f, y + (v === 0 ? 0 : 0), q[3] + Math.sin(a) * q[2] * f, 0, a, y]; }, coat, true);
  for (const s of [-1, 1]) { // boots, trousers
    g.pipe([[s * .1, 0.02, 0], [s * .1, .2, 0], [s * .105, .45, .01], [s * .1, .75, .01]], (t) => 0.068 + 0.02 * t, m.rubber, 16, 4); g.at(s * .1, .045, -.05, () => g.sphere(.075, m.rubber, 14, .62)); g.push().tr(s * .1, .04, -.075).sc(1, .8, 1.7); g.sphere(.06, m.rubber, 14); g.pop();
    // arms: shoulder, elbow out, hands at the glasses
    const el = [s * .37, 1.24, -.17], ha = [s * .085, 1.555, -.245]; g.pipe([[s * .17, 1.385, .005], [s * .27, 1.33, -.05], el, [s * .27, 1.38, -.235], [s * .15, 1.5, -.25]], (t) => .078 - .024 * t + .005 * Math.sin(t * 34 + seed) + .004 * Math.sin(t * 61 + seed * 3) + (t > .93 ? .008 : 0), coat, 18, 6);
    g.push().tr(...ha).rz(s * .5); g.sc(1, 1.25, .8); g.sphere(.046, m.oil2, 14); g.pop(); g.pipe([[s * .13, 1.52, -.25], ha], .032, m.oil2, 10); }
  g.at(0, 1.625, -.02, () => { g.push().sc(.9, 1.15, 1.05); g.sphere(.1, m.skin, 20); g.pop(); g.at(0, -.12, .01, () => g.cyl(.062, .1, m.wool, 14)); });
  { const p = []; for (let i = 0; i <= 28; i++) { const a = i / 28 * Math.PI * 2, q = at(1.0); p.push([Math.cos(a) * q[1] * 1.0, 1.0, q[3] + Math.sin(a) * q[2] * 1.0]); } g.pipe(p, .014, m.rubber, 6, 0, true); }
  g.pipe([[.09, 1.49, -.06], [.1, 1.49, .03], [0, 1.5, .09], [-.1, 1.49, .03], [-.09, 1.49, -.06], [0, 1.475, -.1], [.09, 1.49, -.06]], .034, m.wool, 12, 5, true); // scarf
  { // knitted watch cap with a rolled edge, hair at the nape
    g.surf(40, 16, (u, v) => { const a = u * Math.PI * 2, b = v * Math.PI / 2, r = Math.pow(Math.sin(b), .72) * (.103 + .0022 * Math.sin(a * 26)), y = 1.652 + Math.pow(Math.cos(b), .8) * (.118 + .012 * Math.sin(a + 1)); return [Math.cos(a) * r, y, -.008 + Math.sin(a) * r * 1.14 + .018 * Math.cos(b), 0, a, v]; }, m.wool, false);
    { const p = []; for (let i = 0; i <= 32; i++) { const a = i / 32 * Math.PI * 2; p.push([Math.cos(a) * .102, 1.662 - .012 * Math.sin(a) + .003 * n(a, 3), -.008 + Math.sin(a) * .117]); } g.pipe(p, .021, m.wool, 10, 0, true); }
    g.push().tr(0, 1.6, .02).sc(.88, .95, .95); g.sphere(.103, { ...m.wool, c: [.03, .02, .014] }, 18); g.pop(); }
  binocular(g, m, 1.625, 1.05, -.235);
}
