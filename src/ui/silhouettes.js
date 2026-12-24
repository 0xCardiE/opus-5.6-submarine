// Recognition-manual side profiles, drawn from SHIP_TYPES proportions. x: 0 stern .. 1 bow, y: metres above water.
import { SHIP_TYPES } from '../core/shipdata.js';
const SUBS = { type7: { length: 67, height: 11 }, gato: { length: 95, height: 14 }, uclass: { length: 58, height: 10 } };
export const dims = (type) => SHIP_TYPES[type] || SUBS[type] || SHIP_TYPES.cargo;
const DRAW = {
  carrier(p, b, l) { p([0, 11], [.015, 14.5], [.985, 14.5], [1, 12.6], [.95, 11.4], [.965, 9], [.945, 0], [.045, 0], [.02, 7]); b(.2, .9, 14.5, 15.3); b(.62, .685, 14, 22); b(.635, .675, 22, 27); b(.64, .66, 27, 31); l(.65, 30, .65, 40, .9); l(.635, 35, .665, 35, .6); p([.5, 13], [.56, 13], [.54, 8], [.51, 6.5]); p([.43, 13], [.49, 13], [.47, 8], [.44, 6.5]); l(.32, 15, .32, 21, .5); l(.12, 15, .12, 20, .5); b(.75, .78, 14, 17); b(.16, .19, 14, 17); b(.36, .39, 14, 17); },
  battleship(p, b, l) {
    p([0, 5.5], [.4, 6.5], [.75, 7.2], [1, 8.6], [.985, 0], [.02, 0]);
    for (const [x, y, d] of [[.79, 7, 1], [.715, 10.5, 1], [.285, 10, -1], [.205, 6.6, -1]]) { b(x - .024, x + .024, y, y + 4); l(x, y + 2.6, x + d * .085, y + 3.6, 1); }
    b(.69, .74, 6, 10.6); b(.26, .31, 6, 10); b(.36, .69, 6, 11.5); b(.585, .675, 11, 20); b(.6, .66, 20, 26); l(.625, 24, .625, 36, 1.4); l(.605, 24, .625, 31, .8); l(.65, 24, .627, 31, .8); b(.608, .645, 30, 32.6); p([.475, 11], [.545, 11], [.54, 25], [.483, 25]); b(.4, .45, 11, 17); l(.42, 15, .42, 34, 1.1); l(.4, 15, .42, 26, .7); b(.405, .435, 24, 26); l(.41, 30, .435, 30, .5);
  },
  liner(p, b, l) { p([0, 11.5], [.03, 11], [.9, 11], [1, 13.6], [.975, 0], [.05, 0], [.03, 5]); b(.14, .84, 11, 14); b(.2, .78, 14, 17); b(.26, .75, 17, 19.6); b(.66, .745, 19.6, 22.4); for (const x of [.4, .57]) p([x, 19], [x + .055, 19], [x + .045, 31], [x - .008, 31]); l(.87, 11, .86, 34, .8); l(.13, 11, .12, 33, .8); l(.87, 15, .92, 22, .5); l(.13, 15, .08, 21, .5); for (let x = .28; x < .64; x += .045) b(x, x + .03, 19.6, 21); },
  tanker(p, b, l) { p([0, 7.5], [.2, 7.5], [.205, 4], [.88, 4.2], [.89, 7.2], [1, 8.4], [.98, 0], [.03, 0], [.015, 3]); b(.04, .19, 7, 10.4); b(.05, .15, 10, 13); p([.085, 12], [.125, 12], [.12, 20.5], [.083, 20.5]); b(.5, .6, 4, 13); b(.515, .59, 13, 16); b(.19, .9, 6.2, 6.8); for (let x = .22; x < .9; x += .055) l(x, 4, x, 6.6, .4); l(.36, 4, .36, 19, .7); l(.76, 4, .76, 20, .7); l(.555, 15, .555, 22, .6); l(.36, 8, .41, 14, .4); l(.76, 8, .71, 14, .4); },
  cargo(p, b, l) { p([0, 8], [.15, 7.6], [.155, 5], [.37, 5], [.375, 7.6], [.62, 7.6], [.625, 5], [.86, 5.2], [.865, 8], [1, 9.4], [.975, 0], [.035, 0], [.02, 3]); b(.4, .59, 7, 10.4); b(.5, .585, 10, 14); b(.515, .58, 14, 15.6); p([.425, 10], [.47, 10], [.468, 20.5], [.427, 20.5]); for (const x of [.265, .745]) { l(x, 5, x, 22, .8); l(x, 7, x + .085, 14.5, .5); l(x, 7, x - .085, 14.5, .5); l(x - .012, 17, x + .012, 17, .5); } b(.05, .11, 7, 9.6); },
  cargo_large(p, b, l) { p([0, 9], [.14, 8.6], [.145, 6], [.36, 6], [.365, 8.6], [.63, 8.6], [.635, 6], [.87, 6.2], [.875, 9], [1, 10.4], [.98, 0], [.035, 0], [.02, 3]); b(.39, .61, 8, 11.6); b(.51, .6, 11, 15.6); b(.525, .595, 15.6, 17.4); p([.43, 11], [.485, 11], [.482, 21], [.433, 21]); for (const x of [.2, .305, .7, .81]) { l(x, 6, x, x < .25 || x > .75 ? 19 : 23, .9); l(x, 8, x + .05, 15, .5); l(x, 8, x - .05, 15, .5); } b(.04, .11, 8, 10.6); },
  destroyer(p, b, l) { p([0, 3.2], [.6, 3.4], [.605, 6], [1, 7.4], [.965, 0], [.02, 0]); b(.62, .72, 5, 9.5); b(.64, .71, 9.5, 13); p([.5, 3], [.555, 3], [.54, 13.4], [.5, 13.4]); p([.365, 3], [.42, 3], [.405, 12.4], [.367, 12.4]); l(.605, 6, .59, 24, .8); l(.575, 17, .615, 17, .5); l(.24, 4, .235, 15, .6); for (const [x, y, d] of [[.82, 6.6, 1], [.74, 8.8, 1], [.17, 5.6, -1], [.08, 3.2, -1]]) { b(x - .018, x + .018, y, y + 2.4); l(x, y + 1.6, x + d * .055, y + 2.4, .6); } b(.14, .3, 3, 5.6); b(.44, .48, 3, 5); b(.3, .34, 3, 5); },
  corvette(p, b, l) { p([0, 4.6], [.3, 3.4], [.62, 3.8], [.63, 6], [1, 8.6], [.95, 0], [.05, 0]); b(.52, .67, 4, 8.6); b(.55, .66, 8.6, 11.4); p([.38, 3], [.46, 3], [.455, 13.6], [.385, 13.6]); l(.7, 5, .7, 19, .6); l(.68, 14, .72, 14, .4); b(.77, .85, 6, 9.4); l(.81, 9.6, .92, 11, .5); b(.24, .36, 3, 6.4); l(.29, 6, .25, 8.6, .4); },
  patrol(p, b, l) { p([0, 1.8], [.5, 2], [1, 3.2], [.95, 0], [.03, 0]); b(.4, .64, 2, 4.4); b(.46, .6, 4.4, 5.8); l(.44, 4, .44, 9, .22); l(.4, 7.4, .48, 7.4, .15); b(.75, .8, 2, 3.8); l(.77, 3.6, .87, 4, .2); b(.12, .22, 1.8, 3); },
  type7(p, b, l) { p([0, .7], [.05, 1.7], [.93, 2.1], [1, 1.4], [.99, 0], [.01, 0]); p([.45, 1.8], [.445, 4.6], [.47, 6.4], [.555, 6.6], [.565, 1.8]); b(.4, .45, 1.8, 3.6); l(.515, 6, .515, 11, .45); l(.535, 6, .535, 8.6, .35); b(.64, .665, 1.8, 3.2); l(.65, 3, .73, 3.5, .35); l(.92, 2, .9, 3.4, .25); l(.9, 3.4, .56, 6, .12); },
  gato(p, b, l) { p([0, .8], [.05, 2.2], [.92, 3.2], [1, 4], [.98, 0], [.01, 0]); p([.45, 2], [.45, 5.4], [.49, 5.6], [.5, 8.2], [.565, 8.2], [.575, 2]); l(.52, 8, .52, 14, .5); l(.54, 8, .54, 12.5, .4); b(.3, .33, 2, 3.8); l(.315, 3.6, .24, 4.3, .4); l(.46, 5.6, .43, 6.6, .3); },
  uclass(p, b, l) { p([0, .5], [.06, 1.5], [.82, 1.9], [.93, 3], [1, 2], [.98, 0], [.01, 0]); p([.47, 1.6], [.47, 5], [.55, 5.2], [.57, 1.6]); l(.51, 5, .51, 10, .4); l(.53, 5, .53, 8, .35); b(.6, .63, 1.6, 3); l(.61, 2.8, .7, 3.2, .3); },
};
/** Draws the side view with the waterline at (x,y), length px wide. dir 1 = bow right, -1 = bow left. */
export function profile(g, type, x, y, px, color, dir = 1, vscale = 1) {
  const d = dims(type), k = px / d.length, X = (u) => (dir > 0 ? x + u * px : x + (1 - u) * px), Y = (m) => y - m * k * vscale;
  g.fillStyle = color; g.strokeStyle = color; g.lineCap = 'butt';
  const p = (...pts) => { g.beginPath(); pts.forEach(([a, b], i) => (i ? g.lineTo(X(a), Y(b)) : g.moveTo(X(a), Y(b)))); g.closePath(); g.fill(); };
  const b = (a, c, m, n) => g.fillRect(Math.min(X(a), X(c)), Y(n), Math.abs(X(c) - X(a)), (n - m) * k * vscale + .4);
  const l = (a, m, c, n, w) => { g.lineWidth = Math.max(.7, w * k); g.beginPath(); g.moveTo(X(a), Y(m)); g.lineTo(X(c), Y(n)); g.stroke(); };
  (DRAW[type] || DRAW.cargo)(p, b, l);
}
/** Little period poster for a mission card: flat inks, sky body, target on the horizon, our boat below. */
const INK = {
  storm: { sky: ['#10161c', '#25323b', '#5b6d74'], body: null, sea: ['#31444c', '#1d2d35', '#101b21'], ship: '#0a1013', sub: '#030507', x: .3, y: .3, r: .1 },
  moonlit: { sky: ['#0d1a2b', '#1b3044', '#35506082'], body: '#e9e2c6', sea: ['#16293a', '#0f1e2d', '#0a1520'], ship: '#070d14', sub: '#03060a', x: .7, y: .27, r: .1 },
  tropic: { sky: ['#2f7f95', '#73b3ab', '#e6d9a8'], body: '#fbf0c8', sea: ['#2b8292', '#1c6377', '#12485c'], ship: '#17323b', sub: '#0a1c24', x: .26, y: .22, r: .1 },
  aurora: { sky: ['#071317', '#0d2426', '#1c4640'], body: null, sea: ['#12302f', '#0b2021', '#071516'], ship: '#030809', sub: '#010404', x: .5, y: .3, r: .1 },
  predawn: { sky: ['#2a3350', '#6b5a6c', '#d89a6e'], body: null, sea: ['#6a5661', '#3f3c50', '#232839'], ship: '#191a29', sub: '#0b0d17', x: .5, y: .5, r: .1 },
  biscay: { sky: ['#4f7288', '#9db3b4', '#e4dcc0'], body: null, sea: ['#4d7280', '#2f5264', '#1a3646'], ship: '#1c2f39', sub: '#0a171e', x: .5, y: .3, r: .1 },
  sunset: { sky: ['#8a2f22', '#cf5a2b', '#f0a14a'], body: '#fde2a0', sea: ['#a83e25', '#6f2a22', '#3f1b1c'], ship: '#2a0f10', sub: '#140708', x: .42, y: .5, r: .24 },
};
/** Aircraft from below and ahead, wing span px wide; bank in radians. */
export function planeProfile(g, type, x, y, px, color, bank = 0) {
  const k = px / 200; g.save(); g.translate(x, y); g.rotate(bank); g.scale(k, k); g.fillStyle = color; const P = (pts) => { g.beginPath(); pts.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b))); g.closePath(); g.fill(); }, both = (pts) => { P(pts); P(pts.map(([a, b]) => [-a, b])); };
  if (type === 'bomber') { P([[-4.5, -34], [0, -41], [4.5, -34], [5, 22], [2, 46], [-2, 46], [-5, 22]]); both([[0, -14], [96, -4], [100, 0], [96, 3], [0, 9]]); both([[0, 33], [31, 36], [32, 40], [0, 43]]); both([[29, 34], [31, 31], [32.5, 42], [30, 42]]); for (const e of [28, 55]) both([[e - 3.4, -20], [e, -25], [e + 3.4, -20], [e + 2.4, 2], [e - 2.4, 2]]); g.globalAlpha *= .5; for (const e of [28, 55, -28, -55]) g.fillRect(e - 11, -24, 22, 1.2); }
  else { const two = type === 'fighter'; P([[-6, -36], [0, -45], [6, -36], [6, 24], [3, 54], [-3, 54], [-6, 24]]); both([[0, -14], [92, -2], [100, 4], [94, 9], [0, 16]]); both([[0, 40], [36, 44], [37, 50], [0, 54]]); if (two) both([[27, -36], [33, -42], [39, -36], [37, 14], [29, 14]]); g.globalAlpha *= .5; for (const e of two ? [33, -33] : [0]) g.fillRect(e - 19, two ? -42 : -45, 38, 1.6); }
  g.restore();
}
export function poster(g, w, h, env, target, boat) {
  const c = INK[env] || INK.moonlit, hz = h * .62; let k = g.createLinearGradient(0, 0, 0, hz); c.sky.forEach((s, i) => k.addColorStop(i / 2, s)); g.fillStyle = c.sky[0]; g.fillRect(0, 0, w, h); g.fillStyle = k; g.fillRect(0, 0, w, hz);
  if (env === 'aurora') { for (let j = 0; j < 3; j++) for (let i = 0; i < w; i += 1.5) { const t = i / w, y = h * (.12 + j * .09) + Math.sin(t * 7 + j * 1.7) * h * .06 + Math.sin(t * 17 + j) * h * .02, l = h * (.2 + .1 * Math.sin(t * 11 + j * 2)); const q = g.createLinearGradient(0, y - l * .3, 0, y + l); q.addColorStop(0, 'rgba(120,230,170,0)'); q.addColorStop(.35, `rgba(130,235,175,${.26 - j * .05})`); q.addColorStop(1, 'rgba(90,200,170,0)'); g.fillStyle = q; g.fillRect(i, y - l * .3, 1.6, l * 1.3); } }
  if (env === 'moonlit' || env === 'aurora') for (let i = 0; i < 46; i++) { const a = (i * 73.7) % 100 / 100, b = (i * 41.3) % 100 / 100; g.fillStyle = `rgba(240,235,210,${.2 + (i % 5) * .1})`; g.fillRect(a * w, b * hz * .9, 1, 1); }
  if (c.body) { g.fillStyle = c.body; g.beginPath(); g.arc(c.x * w, c.y * h, c.r * Math.min(w, h * 1.12), 0, 7); g.fill(); }
  if (env === 'tropic') { g.fillStyle = 'rgba(255,250,225,.75)'; for (const [x, y, s] of [[.72, .2, 1], [.86, .33, .6], [.12, .42, .7]]) { g.beginPath(); g.ellipse(x * w, y * h, w * .13 * s, h * .022 * s, 0, 0, 7); g.ellipse(x * w - w * .03 * s, y * h - h * .02 * s, w * .06 * s, h * .026 * s, 0, 0, 7); g.fill(); } }
  if (env === 'moonlit') { g.fillStyle = 'rgba(12,22,34,.75)'; g.beginPath(); g.ellipse(.6 * w, .33 * h, w * .3, h * .016, 0, 0, 7); g.ellipse(.84 * w, .29 * h, w * .2, h * .012, 0, 0, 7); g.fill(); }
  if (env === 'predawn' || env === 'aurora') { const n = env === 'aurora' ? [.05, '#081618'] : [.17, '#4a4259']; for (let j = 0; j < 2; j++) { g.fillStyle = j ? (env === 'aurora' ? '#050f10' : '#33324a') : n[1]; g.beginPath(); g.moveTo(0, hz); for (let i = 0; i <= 30; i++) { const t = i / 30; g.lineTo(t * w, hz - h * n[0] * (1 - j * .4) * (.45 + .55 * Math.abs(Math.sin(t * 5.1 + 1 + j * 2.2)) + .12 * Math.sin(t * 19 + j))); } g.lineTo(w, hz); g.fill(); } }
  if (env === 'storm') stormSky(g, w, h, hz);
  for (let i = 0; i < 3; i++) { g.fillStyle = c.sea[i]; const y = hz + (h - hz) * [0, .3, .62][i]; g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= w; x += 3) g.lineTo(x, y + (i ? env === 'storm' ? -Math.abs(Math.sin(x / w * (9 - i * 2) + i * 2.3)) * h * .05 + h * .03 : Math.sin(x / w * 19 + i * 2) * h * .008 : 0)); g.lineTo(w, h); g.lineTo(0, h); g.fill(); }
  if (c.body) { g.fillStyle = c.body; for (let i = 0; i < 9; i++) { const y = hz + h * .012 + i * h * .02, l = w * (c.r * 1.7 - i * .012) * (.4 + .6 * ((i * 37) % 10) / 10); g.globalAlpha = .55 - i * .045; g.fillRect(c.x * w - l / 2 + Math.sin(i * 3) * 4, y, l, Math.max(1, h * .006)); } g.globalAlpha = 1; }
  if (!target) return airPoster(g, w, h, hz, c, boat);
  const px = w * Math.min(.8, .42 + dims(target).length / 650); profile(g, target, w * .5 - px * .5 + w * .06, hz + 1, px, c.ship, -1, 1.12);
  g.save(); g.beginPath(); g.rect(0, 0, w, h * .885); g.clip(); profile(g, boat, w * .06, h * .885, w * .62, c.sub, 1, 1.5); g.restore();
  g.strokeStyle = 'rgba(240,235,215,.5)'; g.lineWidth = 1; g.beginPath(); for (let x = w * .03; x < w * .72; x += 2) g.lineTo(x, h * .887 + Math.sin(x * .3) * .8); g.stroke();
  if (env === 'storm') { g.lineWidth = Math.max(.6, h * .004); for (let i = 0; i < 90; i++) { const x = (i * 61.8) % 113 / 100 * w, y = (i * 38.2) % 97 / 97 * h, l = h * (.05 + (i % 7) * .012); g.strokeStyle = `rgba(214,226,226,${.10 + (i % 4) * .06})`; g.beginPath(); g.moveTo(x, y); g.lineTo(x - l * .42, y + l); g.stroke(); } } // rain
  for (let i = 0; i < w * h / 26; i++) { g.fillStyle = Math.random() < .5 ? 'rgba(255,245,215,.05)' : 'rgba(0,0,0,.07)'; g.fillRect(Math.random() * w, Math.random() * h, 1, 1); } // print grain
}
function stormSky(g, w, h, hz) { // torn cloud, and one flash behind the ship
  const X = .3 * w, q = g.createRadialGradient(X, h * .2, 0, X, h * .3, w * .5); q.addColorStop(0, 'rgba(226,236,226,.62)'); q.addColorStop(.35, 'rgba(170,192,192,.26)'); q.addColorStop(1, 'rgba(120,150,155,0)'); g.fillStyle = q; g.fillRect(0, 0, w, hz);
  const P = [[.33, .15], [.27, .27], [.32, .30], [.24, .43], [.285, .455], [.225, .62]], line = (p, l) => { g.lineWidth = l; g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x * w, y * h) : g.moveTo(x * w, y * h))); g.stroke(); };
  g.lineJoin = 'miter'; g.strokeStyle = 'rgba(250,250,226,.28)'; line(P, h * .035); g.strokeStyle = '#fbfae6'; line(P, h * .013); line([[.32, .30], [.375, .38], [.36, .42], [.40, .49]], h * .006); line([[.24, .43], [.19, .49], [.2, .53]], h * .005);
  for (const [x, y, s, a] of [[.12, .06, 1.5, .95], [.5, .035, 1.7, .95], [.88, .09, 1.4, .92], [.72, .19, .9, .6], [.05, .22, .8, .55], [.42, .13, .8, .7], [.95, .31, .7, .4]]) { g.fillStyle = `rgba(13,19,24,${a})`; for (const [u, v, r] of [[0, 0, 1], [-.1, .012, .6], [.11, .018, .55]]) { g.beginPath(); g.ellipse((x + u * s) * w, (y + v) * h, w * .16 * s * r, h * .05 * s * r, -.04, 0, 7); g.fill(); } }
}
function airPoster(g, w, h, hz, c, boat) { // a bomber over a surfaced boat that shoots back
  g.fillStyle = 'rgba(247,242,222,.62)'; for (const [x, y, s] of [[.2, .2, 1.1], [.88, .44, .8], [.08, .47, .6]]) { g.beginPath(); g.ellipse(x * w, y * h, w * .15 * s, h * .026 * s, 0, 0, 7); g.ellipse(x * w + w * .04 * s, y * h - h * .026 * s, w * .07 * s, h * .034 * s, 0, 0, 7); g.fill(); }
  const by = h * .8, bl = w * .74, bx = w * .1, gx = bx + bl * .37, gy = by - h * .062, tx = w * .6, ty = h * .27;
  g.fillStyle = 'rgba(238,236,216,.85)'; g.beginPath(); g.moveTo(w * .8, by + h * .015); g.quadraticCurveTo(w * .79, by - h * .19, w * .815, by - h * .3); g.quadraticCurveTo(w * .85, by - h * .2, w * .865, by + h * .015); g.fill(); // near miss
  g.lineCap = 'round'; for (let i = 0; i < 6; i++) { const t = .2 + i * .13, s = t + .055, X = (q) => gx + (tx - gx) * q, Y = (q) => gy + (ty - gy) * q + Math.sin(q * 3) * -h * .01; g.strokeStyle = i & 1 ? '#f6c65b' : '#fff0c0'; g.lineWidth = Math.max(1, h * .011); g.beginPath(); g.moveTo(X(t), Y(t)); g.lineTo(X(s), Y(s)); g.stroke(); }
  planeProfile(g, 'bomber', tx, ty, w * .64, '#1b2b34', -.2); g.fillStyle = '#1b2b34'; for (const [x, y] of [[.655, .46], [.7, .56]]) { g.beginPath(); g.ellipse(x * w, y * h, w * .007, h * .024, .12, 0, 7); g.fill(); }
  g.save(); g.beginPath(); g.rect(0, 0, w, by); g.clip(); profile(g, boat, bx, by, bl, c.sub, 1, 1.75); g.strokeStyle = c.sub; g.lineWidth = Math.max(1, h * .012); g.beginPath(); g.moveTo(gx - w * .012, by - h * .035); g.lineTo(gx + w * .02, gy - h * .02); g.stroke(); g.restore();
  g.fillStyle = 'rgba(240,238,222,.8)'; g.beginPath(); g.moveTo(bx - w * .1, by + h * .02); g.quadraticCurveTo(w * .4, by - h * .012, bx + bl, by - h * .012); g.quadraticCurveTo(w * .5, by + h * .012, bx - w * .1, by + h * .02); g.fill(); g.beginPath(); g.ellipse(bx + bl * .97, by - h * .008, w * .035, h * .016, 0, 0, 7); g.fill();
  for (let i = 0; i < w * h / 26; i++) { g.fillStyle = Math.random() < .5 ? 'rgba(255,245,215,.05)' : 'rgba(0,0,0,.07)'; g.fillRect(Math.random() * w, Math.random() * h, 1, 1); }
}
