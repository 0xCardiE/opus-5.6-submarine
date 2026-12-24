// The torpedo part of the ship panel: one lamp for each tube, and two keys for the torpedo type with the reserve.
// A round lamp is a steam torpedo (it leaves a trail of bubbles), a square lamp is an electric one (no trail). The lamps of the selected type are bright.
import { TAU, clamp } from '../core/math.js';
import { C, el, put, cls, text } from './draw.js';

const shape = (g, kind, x, y, r) => { g.beginPath(); if (kind === 'electric') g.roundRect(x - r * .9, y - r * .9, r * 1.8, r * 1.8, r * .28); else g.arc(x, y, r, 0, TAU); };
/** Draws the lamps in the top row of the panel and keeps their places in `hits` for the mouse. */
export function drawTubes(g, p, u, W, y, F, hits) {
  const n = p.tubes.length, st = Math.min(27, 176 / Math.max(n, 1)) * u, r = Math.min(10.5 * u, st * .42), sel = p.torpKind; let x = 18 * u, was = null, ready = 0; hits.length = 0;
  for (const t of p.tubes) {
    if (was && was !== t.where) { g.strokeStyle = 'rgba(190,156,92,.6)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x - st * .28, y - 11 * u); g.lineTo(x - st * .28, y + 11 * u); g.stroke(); x += st * .42; } was = t.where;
    const on = t.kind === sel, k = t.kind; g.fillStyle = on ? '#b08c4c' : '#5a4727'; shape(g, k, x, y, r + 1.6 * u); g.fill(); g.fillStyle = '#0a0c0a'; shape(g, k, x, y, r); g.fill();
    if (t.state === 'ready') {
      if (on) ready++; const q = g.createRadialGradient(x - r * .2, y - r * .3, 0, x, y, r * (k === 'electric' ? 1.25 : 1)); if (on) { q.addColorStop(0, '#e2ffd6'); q.addColorStop(.45, '#7fd487'); q.addColorStop(1, '#1e5a31'); } else { q.addColorStop(0, '#56795a'); q.addColorStop(.5, '#2f5237'); q.addColorStop(1, '#14301d'); }
      g.fillStyle = q; shape(g, k, x, y, r * .9); g.fill();
    } else if (t.state === 'loading') { // a ring for the round one, a rising bar for the square one
      g.strokeStyle = g.fillStyle = on ? C.amber : '#8a6a35'; const v = clamp(t.progress);
      if (k === 'electric') { const h = r * 1.56 * v; g.globalAlpha = .8; g.fillRect(x - r * .78, y + r * .78 - h, r * 1.56, h); g.globalAlpha = 1; } else { g.lineWidth = r * .34; g.beginPath(); g.arc(x, y, r * .72, -Math.PI / 2, -Math.PI / 2 + TAU * v); g.stroke(); }
    }
    text(g, String(t.id), x, y, F(11), { color: t.state === 'ready' ? (on ? '#0b2413' : '#a9b9a2') : C.dim }); hits.push([x, st * .5, k]); x += st;
  }
  text(g, `SALVO ${p.salvo ?? 1}`, W - 13 * u, y - 7 * u, F(12.5), { align: 'right', color: C.ivory, ls: .06 }); text(g, `READY ${ready}`, W - 13 * u, y + 8 * u, F(12.5), { align: 'right', color: ready ? C.dim : C.red, ls: .06 });
}
/** A click on a lamp selects the type in that tube. */
export function clickTubes(canvas, hits, onKind) {
  const at = (e) => { const b = canvas.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top; if (y > b.height * .37) return null; for (const [q, w, k] of hits) if (Math.abs(x - q) < w) return k; return null; };
  canvas.addEventListener('pointermove', (e) => { canvas.style.cursor = at(e) ? 'pointer' : ''; }); canvas.addEventListener('click', (e) => { const k = at(e); if (k) onKind(k); });
}

export const ICON = {
  steam: '<svg class="st" viewBox="0 0 21 12" aria-hidden="true"><circle cx="15.5" cy="6" r="5"/><g opacity=".8"><circle cx="7.6" cy="6.7" r="1.8"/><circle cx="3.4" cy="4.8" r="1.3"/><circle cx=".9" cy="7.2" r=".8"/></g></svg>',
  electric: '<svg viewBox="14 0 12 12" aria-hidden="true"><path fill-rule="evenodd" d="M16.4 1h7.2A1.4 1.4 0 0 1 25 2.4v7.2a1.4 1.4 0 0 1-1.4 1.4h-7.2A1.4 1.4 0 0 1 15 9.6V2.4A1.4 1.4 0 0 1 16.4 1Zm4.5 1.3-3.6 4.3h2.3l-.9 3.2 3.6-4.4h-2.2Z"/></svg>',
};
/** Two keys above the panel: 1 and 2, name and reserve. A boat with one type shows one plate. */
export class TorpedoKeys {
  constructor(parent, before, onKind) {
    this.el = el('div', 'sk-torps'); parent.insertBefore(this.el, before); this.k = {};
    for (const [i, k] of ['steam', 'electric'].entries()) { const b = el('button', 'sk-key', `<kbd>${i + 1}</kbd>${ICON[k]}<b></b><span></span>`, this.el); b.tabIndex = -1; b.onclick = () => { onKind(k); b.blur(); }; this.k[k] = { b, name: b.querySelector('b'), n: b.querySelector('span') }; }
  }
  update(world) {
    const p = world.player, T = world.torpedoTypes || {}; if (!p.stock) return;
    for (const k in this.k) { const q = this.k[k], t = T[k]; if (q.b.hidden === !!t) q.b.hidden = !t; if (!t) continue; put(q.name, t.short); put(q.n, `${p.stock[k]} spare`); cls(q.b, 'on', p.torpKind === k); cls(q.b, 'empty', !p.stock[k]); const title = `${Math.round(t.speed / .514444)} knots, ${(t.range / 1000).toFixed(1)} km, ${k === 'steam' ? 'leaves a trail' : 'no trail'}`; if (q.b.title !== title) q.b.title = title; }
    cls(this.el, 'one', !T.electric || !T.steam);
  }
}
