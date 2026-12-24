// The torpedo officer's stopwatch: it runs while our torpedoes run. The red mark is the second of the hit that the torpedo computer expects.
import { TAU, clamp } from '../core/math.js';
import { C, text, polar, mmss } from './draw.js';

/** The torpedo to watch: the next one that is due, or the last one that is late, or the newest shot by eye. */
export function watched(world) {
  let best = null, n = 0, late = null, eye = null; const now = world.t;
  for (const t of world.torpedoes || []) { if (t.alive === false || t.owner !== 'player' || t.t0 === undefined) continue; n++; if (!t.due) { if (!eye || t.t0 > eye.t0) eye = t; } else if (t.due > now) { if (!best || t.due < best.due) best = t; } else if (now - t.due < 14 && (!late || t.due > late.due)) late = t; }
  const t = best || late || eye; return t ? { t, n, left: t.due ? t.due - now : null, run: now - t.t0 } : null;
}
function face(g, w) {
  const c = w / 2, r = c * .78, k = g.createLinearGradient(0, 0, w, w); k.addColorStop(0, '#f1dfae'); k.addColorStop(.45, '#8f7038'); k.addColorStop(1, '#3c2d13');
  g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.arc(c + w * .01, c + w * .04, r * 1.16, 0, TAU); g.fill(); g.fillStyle = k; g.fillRect(c - w * .045, c - r * 1.27, w * .09, r * .2); g.beginPath(); g.roundRect(c - w * .075, c - r * 1.28, w * .15, r * .13, 1.5); g.fill();
  g.beginPath(); g.arc(c, c, r * 1.13, 0, TAU); g.fill(); const f = g.createRadialGradient(c - r * .3, c - r * .4, 0, c, c, r); f.addColorStop(0, '#f6edd2'); f.addColorStop(1, '#cdbd93'); g.fillStyle = f; g.beginPath(); g.arc(c, c, r, 0, TAU); g.fill();
  g.strokeStyle = '#2a2115'; for (let i = 0; i < 60; i += w < 60 ? 5 : 1) { const big = i % 15 === 0; g.lineWidth = big ? 1.6 : i % 5 ? .5 : 1; const a = i / 60 * TAU; g.beginPath(); g.moveTo(...polar(c, c, r * .95, a)); g.lineTo(...polar(c, c, r * (big ? .72 : i % 5 ? .87 : .8), a)); g.stroke(); }
}
/** s = the Surface that keeps the drawn face; x, y = centre, r = radius */
export function drawStopwatch(g, s, world, x, y, r, U) {
  const q = watched(world); if (!q) return false; const w = r * 2.56, c = w / 2, R = c * .78; s.blit(s.layer('watch', r.toFixed(1), (k) => face(k, w), w, w), x - c, y - c);
  if (q.left !== null) { const a = (q.run + q.left) % 60 / 60 * TAU, near = clamp(1 - q.left / 20); if (q.left > 0) { g.fillStyle = `rgba(196,44,20,${.16 + .2 * near})`; const b = a - Math.min(q.left, 60) / 60 * TAU; g.beginPath(); g.moveTo(x, y); g.arc(x, y, R * .7, b - TAU / 4, a - TAU / 4); g.fill(); } g.strokeStyle = '#b3260f'; g.lineWidth = 2 * U; g.beginPath(); g.moveTo(...polar(x, y, R * .97, a)); g.lineTo(...polar(x, y, R * .66, a)); g.stroke(); }
  const h = q.run % 60 / 60 * TAU; g.strokeStyle = '#15110b'; g.lineWidth = 1.3 * U; g.lineCap = 'round'; g.beginPath(); g.moveTo(...polar(x, y, R * .25, h + Math.PI)); g.lineTo(...polar(x, y, R * .9, h)); g.stroke(); g.lineCap = 'butt'; g.fillStyle = '#15110b'; g.beginPath(); g.arc(x, y, 1.9 * U, 0, TAU); g.fill();
  const over = q.left !== null && q.left <= 0, big = q.left === null ? mmss(q.run) : over ? `+${mmss(-q.left)}` : mmss(Math.ceil(q.left)), halo = 'rgba(0,0,0,.7)';
  text(g, big, x + r * 1.5, y - 5 * U, 19 * U, { align: 'left', color: over ? '#ffb35c' : q.left !== null && q.left <= 10 ? '#fff6dc' : C.ivory, halo, ls: .04 }); text(g, `${q.n > 1 ? q.n + ' × ' : ''}${q.t.name || 'Torpedo'}`, x + r * 1.5, y + 11 * U, 11.5 * U, { align: 'left', color: '#cfeef5', halo, ls: .06 }); return true;
}
