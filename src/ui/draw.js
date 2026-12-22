// Canvas toolkit for the instruments: palette, type, bezels, glass, cached layers.
import { TAU, clamp } from '../core/math.js';
export const C = {
  ivory: '#e9dfc4', dim: '#a59c84', faint: 'rgba(233,223,196,.34)', brassHi: '#e2c78a', brass: '#a58449', brassLo: '#4b391b',
  radium: '#a6eda2', radiumMid: '#5fae6c', amber: '#f1ae48', gold: '#ffe28c', red: '#f0613f', redDeep: '#a5301c', face: '#0b0e0d', blue: '#8fc4d6',
};
export const ENGRAVE = "'DIN Condensed','Bahnschrift Condensed','Oswald','Roboto Condensed','Avenir Next Condensed','Bahnschrift','Arial Narrow',sans-serif";
export const TYPED = "'American Typewriter','Courier Prime','Courier New',Courier,monospace";
export const pad3 = (rad) => String(((Math.round(rad * 180 / Math.PI) % 360) + 360) % 360).padStart(3, '0');
export const polar = (cx, cy, r, b) => [cx + Math.sin(b) * r, cy - Math.cos(b) * r]; // b = clockwise from the top

const caps = new Map();
export function text(g, s, x, y, px, o = {}) { // centred on the cap height, so every font sits right
  const f = `${o.weight || 600} ${px}px ${o.font || ENGRAVE}`; g.font = f; g.textAlign = o.align || 'center'; g.textBaseline = 'alphabetic';
  const key = `${o.weight || 600}${o.font ? 't' : 'e'}`; let k = caps.get(key);
  if (!k) { g.font = `${o.weight || 600} 100px ${o.font || ENGRAVE}`; k = (g.measureText('H').actualBoundingBoxAscent || 70) / 100; caps.set(key, k); g.font = f; }
  if ('letterSpacing' in g) g.letterSpacing = `${(o.ls || 0) * px}px`;
  if (o.color) g.fillStyle = o.color;
  const dx = (o.align || 'center') === 'center' ? (o.ls || 0) * px * 0.5 : 0;
  if (o.halo) { g.lineWidth = o.haloW || 3; g.strokeStyle = o.halo; g.lineJoin = 'round'; g.strokeText(s, x + dx, y + px * k / 2); }
  g.fillText(s, x + dx, y + px * k / 2); if ('letterSpacing' in g) g.letterSpacing = '0px';
}

/** A canvas sized in CSS px that keeps named, cached static layers. */
export class Surface {
  constructor(cls, label) {
    this.el = document.createElement('canvas'); this.el.className = cls || ''; this.g = this.el.getContext('2d'); this.w = this.h = 0; this.layers = new Map();
    if (label) { this.el.setAttribute('role', 'img'); this.el.setAttribute('aria-label', label); }
  }
  size(w, h, maxDpr = 2) {
    w = Math.round(w); h = Math.round(h); const d = Math.min(window.devicePixelRatio || 1, maxDpr); if (w === this.w && h === this.h && d === this.d) return false;
    this.w = w; this.h = h; this.d = d; this.el.width = Math.round(w * d); this.el.height = Math.round(h * d); this.el.style.width = w + 'px'; this.el.style.height = h + 'px'; this.layers.clear(); return true;
  }
  begin() { const g = this.g; g.setTransform(this.d, 0, 0, this.d, 0, 0); g.clearRect(0, 0, this.w, this.h); return g; }
  /** draws a cached layer; fn(g,w,h) paints it once per size/key */
  layer(name, key, fn, w = this.w, h = this.h) {
    let l = this.layers.get(name);
    if (!l || l.key !== key) {
      const c = l?.c || document.createElement('canvas'); c.width = Math.round(w * this.d); c.height = Math.round(h * this.d);
      const g = c.getContext('2d'); g.setTransform(this.d, 0, 0, this.d, 0, 0); fn(g, w, h); l = { key, c, w, h }; this.layers.set(name, l);
    }
    return l;
  }
  blit(l, x = 0, y = 0, rot = 0) { const g = this.g; if (!rot) return g.drawImage(l.c, x, y, l.w, l.h); g.save(); g.translate(x + l.w / 2, y + l.h / 2); g.rotate(rot); g.drawImage(l.c, -l.w / 2, -l.h / 2, l.w, l.h); g.restore(); }
}

const ring = (g, cx, cy, a, b) => { g.beginPath(); g.arc(cx, cy, a, 0, TAU); g.arc(cx, cy, b, 0, TAU, true); };
function screw(g, x, y, r, a) {
  const s = g.createRadialGradient(x - r * .3, y - r * .4, 0, x, y, r); s.addColorStop(0, '#d8c08c'); s.addColorStop(.6, '#86693a'); s.addColorStop(1, '#2d210f');
  g.fillStyle = 'rgba(0,0,0,.6)'; g.beginPath(); g.arc(x, y + r * .15, r * 1.25, 0, TAU); g.fill(); g.fillStyle = s; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  g.strokeStyle = 'rgba(20,12,2,.85)'; g.lineWidth = Math.max(1, r * .32); g.beginPath(); g.moveTo(x - Math.cos(a) * r * .8, y - Math.sin(a) * r * .8); g.lineTo(x + Math.cos(a) * r * .8, y + Math.sin(a) * r * .8); g.stroke();
}
/** Painted iron flange, brass ring and a dark face. Returns the radius of the face. */
export function bezel(g, cx, cy, R, o = {}) {
  const fl = R * (1 - (o.flange ?? .075)), br = fl - R * (o.brass ?? .035);
  let k = g.createLinearGradient(cx - R * .6, cy - R, cx + R * .5, cy + R); k.addColorStop(0, '#585b55'); k.addColorStop(.3, '#2c2f2c'); k.addColorStop(.75, '#171917'); k.addColorStop(1, '#30332f');
  g.fillStyle = k; g.beginPath(); g.arc(cx, cy, R - .5, 0, TAU); g.fill();
  for (let i = 0; i < R * 5; i++) { const a = Math.random() * TAU, r = fl + Math.random() * (R - fl); g.fillStyle = Math.random() < .5 ? 'rgba(255,255,255,.045)' : 'rgba(0,0,0,.14)'; g.fillRect(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 1, 1); }
  g.strokeStyle = 'rgba(0,0,0,.75)'; g.lineWidth = 1; g.beginPath(); g.arc(cx, cy, R - .5, 0, TAU); g.stroke();
  k = g.createLinearGradient(0, cy - R, 0, cy + R); k.addColorStop(0, 'rgba(255,250,230,.4)'); k.addColorStop(.35, 'rgba(255,250,230,.03)'); k.addColorStop(1, 'rgba(255,250,230,.08)'); g.strokeStyle = k; g.beginPath(); g.arc(cx, cy, R - 1.6, 0, TAU); g.stroke();
  if (o.screws !== 0) for (let i = 0, n = o.screws || 4; i < n; i++) { const a = Math.PI / 4 + i * TAU / n; screw(g, cx + Math.cos(a) * (R + fl) / 2, cy + Math.sin(a) * (R + fl) / 2, (R - fl) * .27, a * 2.7 + i); }
  const cg = g.createConicGradient(-2.4, cx, cy); [[0, '#f0dba6'], [.1, '#a9874b'], [.24, '#5d4722'], [.4, '#8d6f3a'], [.5, '#d9bd80'], [.6, '#806232'], [.78, '#4a3719'], [.92, '#b39151'], [1, '#f0dba6']].forEach(([p, c]) => cg.addColorStop(p, c));
  g.fillStyle = cg; ring(g, cx, cy, fl, br); g.fill();
  g.lineWidth = 1; g.strokeStyle = 'rgba(0,0,0,.7)'; g.beginPath(); g.arc(cx, cy, fl, 0, TAU); g.stroke(); g.strokeStyle = 'rgba(0,0,0,.85)'; g.beginPath(); g.arc(cx, cy, br, 0, TAU); g.stroke();
  k = g.createRadialGradient(cx, cy - br * .15, br * .1, cx, cy, br); (o.face || ['#191c1a', '#0c0e0d', '#050606']).forEach((c, i, a) => k.addColorStop(i / (a.length - 1), c));
  g.fillStyle = k; g.beginPath(); g.arc(cx, cy, br, 0, TAU); g.fill();
  return br;
}
/** Old glass: inner shadow, a soft window reflection, hair scratches. */
export function glass(g, cx, cy, r, o = {}) {
  g.save(); g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.clip();
  let k = g.createRadialGradient(cx, cy + r * .06, r * .78, cx, cy, r); k.addColorStop(0, 'rgba(0,0,0,0)'); k.addColorStop(.75, 'rgba(0,0,0,.22)'); k.addColorStop(1, 'rgba(0,0,0,.72)'); g.fillStyle = k; g.fillRect(cx - r, cy - r, r * 2, r * 2);
  k = g.createLinearGradient(cx - r * .7, cy - r, cx - r * .1, cy + r * .1); k.addColorStop(0, `rgba(235,240,225,${.13 * (o.glare ?? 1)})`); k.addColorStop(1, 'rgba(235,240,225,0)'); g.fillStyle = k;
  g.beginPath(); g.arc(cx, cy, r * .97, Math.PI * .93, Math.PI * 1.72); g.quadraticCurveTo(cx - r * .1, cy - r * .42, cx - r * .945, cy + r * .21); g.fill();
  g.lineWidth = .5; for (let i = 0; i < 9; i++) { const a = Math.random() * TAU, q = Math.random() * r, x = cx + Math.cos(a) * q, y = cy + Math.sin(a) * q, b = Math.random() * 3, l = r * (.05 + Math.random() * .2); g.strokeStyle = `rgba(255,255,240,${.03 + Math.random() * .05})`; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(b) * l * .5 + 2, y + Math.sin(b) * l * .5, x + Math.cos(b) * l, y + Math.sin(b) * l); g.stroke(); }
  g.restore();
}
export function needle(g, cx, cy, b, len, tail, w, color) {
  g.save(); g.translate(cx, cy); g.rotate(b); g.fillStyle = 'rgba(0,0,0,.5)'; g.beginPath(); g.moveTo(-w + 1.5, tail + 2); g.lineTo(1.5, -len + 2); g.lineTo(w + 1.5, tail + 2); g.fill();
  g.fillStyle = color; g.beginPath(); g.moveTo(-w, tail); g.lineTo(-w * .3, -len); g.lineTo(w * .3, -len); g.lineTo(w, tail); g.closePath(); g.fill(); g.restore();
}
export function hub(g, cx, cy, r) { const k = g.createRadialGradient(cx - r * .3, cy - r * .4, 0, cx, cy, r); k.addColorStop(0, '#f2dfae'); k.addColorStop(.55, '#94753f'); k.addColorStop(1, '#2d210f'); g.fillStyle = 'rgba(0,0,0,.6)'; g.beginPath(); g.arc(cx + .5, cy + 1.5, r * 1.12, 0, TAU); g.fill(); g.fillStyle = k; g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.fill(); }
/** Dark engraved metal plate with brass edge (rectangular panels) */
export function plate(g, x, y, w, h, r = 4) {
  const k = g.createLinearGradient(0, y, 0, y + h); k.addColorStop(0, '#242725'); k.addColorStop(.12, '#161917'); k.addColorStop(1, '#0c0e0d'); g.fillStyle = k; g.beginPath(); g.roundRect(x + .5, y + .5, w - 1, h - 1, r); g.fill();
  for (let i = 0; i < w * h / 90; i++) { g.fillStyle = Math.random() < .5 ? 'rgba(255,255,255,.03)' : 'rgba(0,0,0,.2)'; g.fillRect(x + 2 + Math.random() * (w - 4), y + 2 + Math.random() * (h - 4), 1, 1); }
  const b = g.createLinearGradient(x, y, x + w, y + h); b.addColorStop(0, '#b89a5e'); b.addColorStop(.3, '#5f4a25'); b.addColorStop(.6, '#8a6d3b'); b.addColorStop(1, '#3f3016'); g.strokeStyle = b; g.lineWidth = 1.2; g.stroke();
}
/** Deck plan of a hull, bow up, centred, length L and half width hw. */
export function hullPath(g, L, hw, kind = 'ship') {
  const h = L / 2; g.beginPath();
  if (kind === 'sub') { g.moveTo(0, -h); g.bezierCurveTo(hw * .9, -h * .8, hw, -h * .3, hw, 0); g.bezierCurveTo(hw, h * .45, hw * .45, h * .8, 0, h); g.bezierCurveTo(-hw * .45, h * .8, -hw, h * .45, -hw, 0); g.bezierCurveTo(-hw, -h * .3, -hw * .9, -h * .8, 0, -h); }
  else if (kind === 'carrier') { g.moveTo(-hw * .7, -h); g.lineTo(hw * .7, -h); g.lineTo(hw, -h * .7); g.lineTo(hw, h * .85); g.lineTo(hw * .7, h); g.lineTo(-hw * .7, h); g.lineTo(-hw, h * .8); g.lineTo(-hw, -h * .7); g.closePath(); }
  else { g.moveTo(0, -h); g.quadraticCurveTo(hw, -h * .55, hw, -h * .2); g.lineTo(hw, h * .7); g.quadraticCurveTo(hw * .95, h, 0, h); g.quadraticCurveTo(-hw * .95, h, -hw, h * .7); g.lineTo(-hw, -h * .2); g.quadraticCurveTo(-hw, -h * .55, 0, -h); }
  g.closePath();
}
export const el = (tag, cls, html, parent) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; parent?.appendChild(e); return e; };
export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const put = (e, s) => { if (e._t !== s) { e._t = s; e.textContent = s; } };
export const cls = (e, c, on) => { const k = '_c' + c; if (e[k] !== !!on) { e[k] = !!on; e.classList.toggle(c, !!on); } };
export const mmss = (s) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '-:--');
export const swallow = (e) => { for (const t of ['pointerdown', 'mousedown', 'click', 'dblclick', 'wheel', 'contextmenu']) e.addEventListener(t, (v) => { v.stopPropagation(); if (t === 'contextmenu') v.preventDefault(); }, t === 'wheel' ? { passive: true } : undefined); };
export { clamp };
