// Aircraft and flak on the HUD: marks over the planes, the lead ring, the drum plate, planes on the dial and the tape.
import { TAU, DEG, clamp, wrapPi } from '../core/math.js';
import { C, text, plate } from './draw.js';
import { flakLead } from '../sim/air.js';
const NAME = { bomber: 'BOMBER', torpedo: 'TORPEDO PLANE', fighter: 'FIGHTER' }, L = {}, RED = '#ff8a63';
const sees = (p) => (p.surfaced ? 3600 : p.depth < 16 && p.scope > .3 ? 2600 : 0);
/** calls fn(plane, distance, absolute bearing) for each plane that the crew can see */
export function eachPlane(world, fn) {
  const l = world.aircraft, p = world.player, R = l && l.length ? sees(p) : 0; if (!R) return;
  for (const q of l) { const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz); if (d < R && q.alive !== false) fn(q, d, Math.atan2(dx, -dz)); }
}
export const threat = (q) => q.state === 'attack' || q.state === 'release' || q.state === 'hold';
export function planeMark(g, x, y, a, u, col) { // small aeroplane from above, nose along bearing a
  g.save(); g.translate(x, y); g.rotate(a); g.strokeStyle = 'rgba(0,0,0,.75)'; g.fillStyle = col; g.lineWidth = 1.6; g.beginPath(); g.moveTo(0, -6 * u); g.lineTo(1.3 * u, -2 * u); g.lineTo(7 * u, 0); g.lineTo(7 * u, 1.7 * u); g.lineTo(1.1 * u, 1.4 * u); g.lineTo(.8 * u, 4.4 * u); g.lineTo(2.7 * u, 5.6 * u); g.lineTo(-2.7 * u, 5.6 * u); g.lineTo(-.8 * u, 4.4 * u); g.lineTo(-1.1 * u, 1.4 * u); g.lineTo(-7 * u, 1.7 * u); g.lineTo(-7 * u, 0); g.lineTo(-1.3 * u, -2 * u); g.closePath(); g.stroke(); g.fill(); g.restore();
}
export const planeColor = (q) => (q.state === 'falling' ? '#8d8a80' : threat(q) ? C.red : C.amber);

export class Sky {
  constructor() { this.near = null; this.nd = 0; this.each = this.each.bind(this); }
  each(q, d) { if (q.state !== 'falling' && d < this.nd) { this.nd = d; this.near = q; } }
  marks(g, world, view, W, H, f, U) {
    this.near = null; this.nd = 1e9; eachPlane(world, this.each); const pr = view.project; if (!pr) return; const cx = W / 2, cy = H / 2, flak = view.mode === 'flak';
    eachPlane(world, (q, d) => {
      if (q.state === 'falling') return; const s = pr(q.x, q.y, q.z); if (!s || !s.visible || s.x < 0 || s.x > W || s.y < 0 || s.y > H) return; const r = clamp(13 * f / Math.max(60, Math.hypot(d, q.y)) + 5 * U, 9 * U, 80 * U), x = s.x, y = s.y, col = threat(q) ? RED : '#ffe2a0';
      g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 3; for (let k = 0; k < 2; k++) { g.beginPath(); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; g.moveTo(x + Math.cos(a - .28) * r, y + Math.sin(a - .28) * r); g.arc(x, y, r, a - .28, a + .28); } g.stroke(); g.strokeStyle = col; g.lineWidth = 1.3; }
      if (q === this.near || threat(q)) text(g, `${NAME[q.type] || 'AIRCRAFT'}   ${Math.round(Math.hypot(d, q.y) / 50) * 50} M`, x, y - r - 9 * U, 12 * U, { color: col, halo: 'rgba(0,0,0,.6)', ls: .06 });
    });
    const q = this.near; if (!q) return; const p = world.player, r = wrapPi(Math.atan2(q.x - p.x, -(q.z - p.z)) - view.bearing), half = Math.atan(W * .47 / f);
    if (Math.abs(r) > half) { const k = Math.sign(r), x = cx + k * W * .3, y = cy - 40 * U; g.fillStyle = threat(q) ? RED : '#ffd27a'; g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x + k * 10 * U, y); g.lineTo(x - k * 3 * U, y - 8 * U); g.lineTo(x - k * 3 * U, y + 8 * U); g.closePath(); g.fill(); g.stroke(); text(g, `AIRCRAFT ${Math.round(Math.abs(r) / DEG)}°`, x - k * 10 * U, y, 13 * U, { align: k > 0 ? 'right' : 'left', color: g.fillStyle, halo: 'rgba(0,0,0,.6)', ls: .05 }); }
    if (flak && this.nd < 1500) this.lead(g, world, view, q, pr, U);
  }
  lead(g, world, view, q, pr, U) { // hold this small ring in the middle of the sight
    const p = world.player; flakLead(p, q, L); if (!(L.range < 1300)) return; const c = Math.cos(L.pitch), D = 600, o = pr(p.x + Math.sin(L.yaw) * c * D + this.ex(view, 0), view.eyeY + Math.sin(L.pitch) * D, p.z - Math.cos(L.yaw) * c * D + this.ex(view, 1)); if (!o || !o.visible) return; const x = o.x, y = o.y, r = 7 * U;
    const on = Math.abs(wrapPi(L.yaw - view.bearing)) < 1.6 * DEG && Math.abs(L.pitch - view.pitch) < 1.6 * DEG, col = L.range > 950 ? 'rgba(255,226,160,.55)' : on ? '#b9f5b0' : '#ffe2a0'; g.lineWidth = 3.4; g.strokeStyle = 'rgba(0,0,0,.55)'; g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke(); g.lineWidth = 1.7; g.strokeStyle = col; g.stroke(); g.fillStyle = col; g.beginPath(); g.arc(x, y, 1.6 * U, 0, TAU); g.fill();
    if (L.range > 950) text(g, 'TOO FAR', x, y + r + 9 * U, 10.5 * U, { color: col, halo: 'rgba(0,0,0,.6)', ls: .08 });
  }
  ex(view, i) { return i ? view.eyeZ - this.pz : view.eyeX - this.px; }
  flak(g, world, view, W, H, U) { // drum plate under the sight
    const p = world.player, k = p.flak || {}, size = k.drumSize || 40, w = 212 * U, h = 46 * U, x = W / 2 - w / 2, y = H - h - 14 * U, n = Math.max(0, k.drum || 0), change = (k.reload ?? 1) < 1, jam = (p.systems?.flak ?? 1) < .2, col = jam || (!n && !change) ? RED : n < 9 ? '#ffc56b' : C.ivory;
    plate(g, x, y, w, h, 4); text(g, jam ? 'JAMMED' : change ? 'NEW DRUM' : String(n), x + 12 * U, y + 17 * U, (jam || change ? 17 : 25) * U, { align: 'left', color: col, ls: .04 }); text(g, `${Math.max(0, k.rounds || 0)} ROUNDS LEFT`, x + w - 12 * U, y + 12 * U, 11.5 * U, { align: 'right', color: C.dim, ls: .07 }); text(g, change ? '' : 'R  CHANGE DRUM', x + w - 12 * U, y + 26 * U, 10.5 * U, { align: 'right', color: C.dim, ls: .07 });
    const bw = w - 24 * U, q = change ? k.reload : n / size; g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(x + 12 * U, y + h - 11 * U, bw, 5 * U); g.fillStyle = change ? C.brassHi : col; g.fillRect(x + 12 * U, y + h - 11 * U, bw * clamp(q), 5 * U);
  }
}
/** what falls or runs at us: { text, sub } or null */
export function airAlarm(world) {
  const p = world.player; if (p.destroyed || p.depth > 30) return null; let fish = null, fd = 1500;
  for (const t of world.airTorpedoes || []) { const dx = p.x - t.x, dz = p.z - t.z, d = Math.hypot(dx, dz); if (d < fd && (dx * Math.sin(t.heading) - dz * Math.cos(t.heading) > 0 || t.inAir)) { fd = d; fish = t; } }
  if (fish) { const r = wrapPi(Math.atan2(fish.x - p.x, -(fish.z - p.z)) - p.heading), d = Math.round(Math.abs(r) / DEG); return { text: 'TORPEDO IN THE WATER', sub: `${d}° ${r > 0 ? 'starboard' : 'port'}, ${Math.round(fd / 50) * 50} m. ${Math.abs(r) < .5 || Math.abs(r) > 2.6 ? 'Hold this course' : 'Turn to it'}` }; }
  if ((world.bombs || []).some((b) => b.alive !== false && Math.hypot(b.x - p.x, b.z - p.z) < 500)) return { text: 'BOMBS FALL', sub: 'Full rudder' }; return null;
}
