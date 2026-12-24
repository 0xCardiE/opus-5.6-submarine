// The small strip between the ship panel and the order keys: own noise, and the decoys that are left.
import { clamp } from '../core/math.js';
import { el } from './draw.js';
const LED = 12;                 // lamps of the noise bar
/** p.noise 0..1 -> 0..1 on the bar; the quiet end gets most of the room */
const scale = (n) => clamp(Math.sqrt(Math.max(0, n - 0.012)) * 1.12);
export class HidingStrip {
  constructor(parent, before, onDecoy) {
    const s = this.el = el('div', 'sk-hide', '<div class="sk-noise sk-metal" role="img"><b>Noise</b><i></i></div><button class="sk-key" tabindex="-1" aria-label="Release a decoy"><kbd>J</kbd>Decoy<span></span></button>'); parent.insertBefore(s, before);
    this.bar = s.querySelector('i'); this.word = s.querySelector('b'); this.noise = s.firstChild; for (let i = 0; i < LED; i++) el('u', i < 5 ? '' : i < 8 ? 'mid' : 'high', '', this.bar); this.led = [...this.bar.children];
    this.btn = s.lastChild; this.dots = this.btn.lastChild; this.btn.addEventListener('click', () => { onDecoy(); this.btn.blur(); }); this.n = this.left = -1; this.sig = '';
  }
  update(world) { // ~16 Hz
    const p = world.player, lit = Math.round(scale(p.noise || 0) * LED); if (lit !== this.n) { this.n = lit; this.led.forEach((u, i) => u.classList.toggle('on', i < lit)); }
    let ear = false; for (const c of world.contacts || []) if (c.stopped) { ear = true; break; } const sig = ear ? 'listen' : ''; // the crew knows that somebody listens
    if (sig !== this.sig) { this.sig = sig; this.noise.classList.toggle('ear', ear); this.word.textContent = ear ? 'They listen' : 'Noise'; }
    const left = p.decoys ?? 0; if (left !== this.left) { this.max = this.left < 0 || left > this.left ? left : this.max; this.left = left; const many = this.max > 3; this.dots.classList.toggle('num', many); // more than three: a number, dots do not fit the narrow button
      if (many) this.dots.textContent = left; else this.dots.replaceChildren(...Array.from({ length: this.max }, (_, i) => { const d = document.createElement('i'); if (i >= left) d.className = 'gone'; return d; }));
      this.btn.classList.toggle('empty', !left); this.btn.title = `${left} left`; }
    const out = !!world.decoys?.length; if (out !== this.out) { this.out = out; this.btn.classList.toggle('on', out); }
  }
}
/** Decoys on the sonar and on the chart: a small swarm of rings that gets thin with age. at(q) gives the place [x, y]. */
const SWARM = [[0, 0, 1], [-1, -.5, .55], [.9, -.8, .65], [.8, .7, .5], [-.7, .9, .6], [.1, -1.4, .4]];
export function decoyMarks(g, list, at, s, t, col = '#c8f0fb') {
  if (!list || !list.length) return; g.strokeStyle = col; g.lineWidth = 1.2;
  for (const q of list) { const [x, y] = at(q), k = clamp((q.life - q.t) / (q.life * .35)); SWARM.forEach(([a, b, r], i) => { g.globalAlpha = (.35 + .65 * k) * (.8 + .2 * Math.sin(t * 1.7 + i * 2)); if (i > 5 * k + 1) return; g.beginPath(); g.arc(x + a * s, y + b * s, r * s * .55, 0, 6.2832); g.stroke(); }); } g.globalAlpha = 1;
}
