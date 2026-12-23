// Right-hand instrument cluster: engine telegraph, depth gauge, tube lamps, edgewise meters.
import { TAU, DEG, KN, clamp, lerp } from '../core/math.js';
import { SUB, TELEGRAPH } from '../core/constants.js';
import { C, Surface, bezel, glass, needle, hub, plate, polar, text } from './draw.js';
const KNOTS = [[0, 0], [20, .42], [50, .58], [100, .74], [180, .9], [250, 1]], A0 = -140 * DEG, A1 = 140 * DEG;
const d2a = (d) => { d = clamp(d, 0, 250); for (let i = 1; i < KNOTS.length; i++) if (d <= KNOTS[i][0]) { const [a, p] = KNOTS[i - 1], [b, q] = KNOTS[i]; return lerp(A0, A1, lerp(p, q, (d - a) / (b - a))); } return A1; };
const a2d = (a) => { const v = clamp((a - A0) / (A1 - A0)); for (let i = 1; i < KNOTS.length; i++) if (v <= KNOTS[i][1]) { const [a1, p] = KNOTS[i - 1], [b, q] = KNOTS[i]; return lerp(a1, b, (v - p) / (q - p)); } return 250; };
const angleAt = (el, e) => { const r = el.getBoundingClientRect(); return Math.atan2(e.clientX - r.left - r.width / 2, -(e.clientY - r.top - r.height / 2)); };
const marker = (g, c, r, b, s, col) => { const [x, y] = polar(c, c, r, b); g.save(); g.translate(x, y); g.rotate(b); g.fillStyle = col; g.strokeStyle = 'rgba(0,0,0,.8)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, s); g.lineTo(-s * .75, -s * .6); g.lineTo(s * .75, -s * .6); g.closePath(); g.fill(); g.stroke(); g.restore(); };

export class DepthGauge {
  constructor(onDepth) {
    this.s = new Surface('sk-dial', 'Depth gauge. Click to order a depth.'); this.el = this.s.el; const drag = (e) => { const m = Math.max(0, a2d(angleAt(this.el, e))); this.hover = m < 1.5 ? 0 : m < 25 ? Math.round(m) : Math.round(m / 5) * 5; };
    this.el.addEventListener('pointermove', drag); this.el.addEventListener('pointerleave', () => (this.hover = null)); this.el.addEventListener('click', (e) => { drag(e); onDepth?.(this.hover); });
  }
  _face(g, w) {
    const c = w / 2, r = this.r = bezel(g, c, c, c - 1, { flange: .08, brass: .035, face: ['#1b1e1c', '#0f1110', '#070808'] });
    const band = (a, b, col, q = .955, t = .045) => { g.strokeStyle = col; g.lineWidth = r * t; g.beginPath(); g.arc(c, c, r * q, d2a(a) - Math.PI / 2, d2a(b) - Math.PI / 2); g.stroke(); };
    band(0, SUB.bridgeMaxDepth, 'rgba(143,196,214,.85)'); band(SUB.periscopeDepth - 2, SUB.periscopeMaxDepth, 'rgba(120,205,125,.9)'); band(SUB.testDepth, SUB.crushDepth, 'rgba(226,160,60,.85)'); band(SUB.crushDepth, 250, C.red);
    for (let d = 0; d <= 250; d += d < 20 ? 1 : d < 50 ? 5 : 10) { const big = d <= 20 ? d % 5 === 0 : d === 50 || d === 100 || d === 150 || d === 200 || d === 250, a = d2a(d); g.strokeStyle = big ? C.ivory : 'rgba(233,223,196,.6)'; g.lineWidth = big ? 1.6 : .8; g.beginPath(); g.moveTo(...polar(c, c, r * .925, a)); g.lineTo(...polar(c, c, r * (big ? .82 : .87), a)); g.stroke(); if (big) text(g, String(d), ...polar(c, c, r * .69, a), Math.max(10, w * .07), { color: C.ivory }); }
    text(g, 'DEPTH', c, c - r * .36, Math.max(9.5, w * .058), { color: C.dim, ls: .14 }); text(g, 'METRES', c, c + r * .83, Math.max(8.5, w * .045), { color: C.dim, ls: .14 });
  }
  draw(p, S) {
    const s = this.s; s.size(S, S); const g = s.begin(), c = S / 2; s.blit(s.layer('face', 1, (q, w) => this._face(q, w))); const r = this.r;
    if (p.seaFloor < 250) { const a = d2a(p.seaFloor); g.strokeStyle = 'rgba(150,112,64,.9)'; g.lineWidth = r * .05; g.beginPath(); g.arc(c, c, r * .955, a - Math.PI / 2, A1 - Math.PI / 2); g.stroke(); g.strokeStyle = 'rgba(30,20,8,.7)'; g.lineWidth = 1; g.beginPath(); for (let b = a; b < A1; b += .06) { g.moveTo(...polar(c, c, r * .98, b)); g.lineTo(...polar(c, c, r * .93, b + .04)); } g.stroke(); g.strokeStyle = '#d9a866'; g.lineWidth = 1.8; g.beginPath(); g.moveTo(...polar(c, c, r * .985, a)); g.lineTo(...polar(c, c, r * .8, a)); g.stroke(); }
    const y = c + r * .46, bw = r * .62; g.fillStyle = '#050605'; g.strokeStyle = 'rgba(165,132,73,.7)'; g.lineWidth = 1; g.beginPath(); g.roundRect(c - bw / 2, y - r * .14, bw, r * .28, 2); g.fill(); g.stroke();
    text(g, this.hover != null ? `▸ ${this.hover}` : String(Math.max(0, Math.round(p.depth))), c, y, r * .25, { color: this.hover != null ? C.brassHi : p.depth > SUB.testDepth ? C.red : C.ivory, ls: .04 });
    marker(g, c, r * .96, d2a(p.orderedDepth || 0), S * .045, C.brassHi); if (this.hover != null) marker(g, c, r * .96, d2a(this.hover), S * .035, '#fff3cf');
    needle(g, c, c, d2a(p.depth), r * .86, r * .2, S * .016, '#f3ead0'); hub(g, c, c, S * .04);
    s.blit(s.layer('glass', 1, (q, w) => glass(q, w / 2, w / 2, this.r)));
  }
}
const SHORT = ['FULL', 'SLOW', 'STOP', 'DEAD\nSLOW', 'SLOW', 'HALF', 'FULL', 'FLANK'], SEC = 38 * DEG, secA = (i) => (i - 2) * SEC;
export class Telegraph {
  constructor(onOrder) {
    this.s = new Surface('sk-dial', 'Engine telegraph. Click a sector to order a speed.'); this.el = this.s.el; this.a = 0;
    const at = (e) => { let b = angleAt(this.el, e); if (b < -2.5 * SEC) b += TAU; const i = Math.round(b / SEC) + 2; return i >= 0 && i < 8 ? i : null; };
    this.el.addEventListener('pointermove', (e) => { this.hover = at(e); if (e.buttons & 1 && this.hover != null && this.hover !== this.cur) onOrder?.(this.hover); }); this.el.addEventListener('pointerleave', () => (this.hover = null)); this.el.addEventListener('click', (e) => { const i = at(e); if (i != null) onOrder?.(i); });
  }
  _face(g, w) {
    const c = w / 2, r = this.r = bezel(g, c, c, c - 1, { flange: .05, brass: .07, screws: 0, face: ['#1b1e1c', '#101211', '#080909'] }), R0 = r * .52, R1 = r * .97;
    for (let i = 0; i < 8; i++) { const a = secA(i) - Math.PI / 2; g.fillStyle = i < 2 ? '#3f1710' : i === 2 ? '#d8cba8' : i % 2 ? '#1d211f' : '#262b28'; g.beginPath(); g.arc(c, c, R1, a - SEC / 2, a + SEC / 2); g.arc(c, c, R0, a + SEC / 2, a - SEC / 2, true); g.closePath(); g.fill(); g.strokeStyle = 'rgba(190,156,92,.75)'; g.lineWidth = 1; g.stroke();
      const [x, y] = polar(c, c, (R0 + R1) / 2, secA(i)), L = SHORT[i].split('\n'), px = Math.max(9, w * .068); L.forEach((t, k) => text(g, t, x, y + (k - (L.length - 1) / 2) * px * .92, px, { color: i === 2 ? '#191611' : C.ivory, ls: .02 })); }
    const m = (secA(7) + secA(0) + TAU) / 2; text(g, 'ASTERN', ...polar(c, c, r * .74, m + .02), Math.max(8.5, w * .05), { color: '#c98a72', ls: .06 });
  }
  draw(p, S, dt) {
    const s = this.s; s.size(S, S); const g = s.begin(), c = S / 2; this.cur = p.telegraph; s.blit(s.layer('face', 1, (q, w) => this._face(q, w))); const r = this.r, i = p.telegraph ?? 2; this.a += (secA(i) - this.a) * Math.min(1, dt * 9);
    const sector = (k, col, lw) => { const a = secA(k) - Math.PI / 2; g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); g.arc(c, c, r * .95, a - SEC / 2 + .03, a + SEC / 2 - .03); g.arc(c, c, r * .54, a + SEC / 2 - .04, a - SEC / 2 + .04, true); g.closePath(); g.stroke(); };
    sector(i, '#ffd98a', 2); if (this.hover != null && this.hover !== i) sector(this.hover, 'rgba(255,244,210,.55)', 1.2);
    // brass handle
    g.save(); g.translate(c, c); g.rotate(this.a); g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(-S * .012 + 2, -r * .53, S * .03, r * .3); let k = g.createLinearGradient(-S * .02, 0, S * .02, 0); k.addColorStop(0, '#6d5427'); k.addColorStop(.4, '#f0d89e'); k.addColorStop(1, '#6d5427'); g.fillStyle = k; g.beginPath(); g.moveTo(0, -r * .575); g.lineTo(S * .032, -r * .48); g.lineTo(S * .018, -r * .47); g.lineTo(S * .018, -r * .2); g.lineTo(-S * .018, -r * .2); g.lineTo(-S * .018, -r * .47); g.lineTo(-S * .032, -r * .48); g.closePath(); g.fill(); g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = .8; g.stroke(); g.restore();
    k = g.createRadialGradient(c - r * .1, c - r * .15, 0, c, c, r * .42); k.addColorStop(0, '#303531'); k.addColorStop(1, '#121513'); g.fillStyle = k; g.beginPath(); g.arc(c, c, r * .42, 0, TAU); g.fill(); g.strokeStyle = '#a58449'; g.lineWidth = 1.2; g.stroke();
    text(g, (Math.abs(p.speed) / KN).toFixed(1), c, c - r * .06, r * .34, { color: C.ivory }); text(g, 'KNOTS', c, c + r * .22, Math.max(8.5, S * .055), { color: C.dim, ls: .1 });
    s.blit(s.layer('glass', 1, (q, w) => glass(q, w / 2, w / 2, this.r, { glare: .6 })));
  }
}
export class Panel { // tube lamps (or gun state), rudder, battery / air / hull / flooding
  constructor() { this.s = new Surface('sk-panel', 'Torpedo tubes, rudder, battery, air, hull and flooding'); this.el = this.s.el; this.t = 0; }
  draw(world, view, W, H, dt) {
    const s = this.s, p = world.player; s.size(W, H); this.t += dt; const g = s.begin(), u = W / 288, gun = view.mode === 'gun', blink = Math.sin(this.t * 7) > 0;
    s.blit(s.layer('bg', 1, (q, w, h) => { plate(q, 0, 0, w, h, 4); q.strokeStyle = 'rgba(190,156,92,.28)'; q.lineWidth = 1; q.beginPath(); q.moveTo(8 * u, 41 * u); q.lineTo(w - 8 * u, 41 * u); q.moveTo(104 * u, 48 * u); q.lineTo(104 * u, h - 8 * u); q.stroke(); }));
    const F = (n) => Math.max(8.8, n * u), y = 21 * u;
    if (gun) {
      const q = p.gun, r = q.ready ?? 1, x0 = 104 * u, x1 = W - 14 * u; text(g, 'DECK GUN', 13 * u, y - 7 * u, F(11), { align: 'left', color: C.dim, ls: .1 }); text(g, r < 1 ? 'LOADING' : (q.lag || 0) > .03 ? 'TURNING' : 'READY', 13 * u, y + 7.5 * u, F(15), { align: 'left', color: r >= 1 ? C.radium : C.amber, ls: .05 });
      g.fillStyle = '#040504'; g.fillRect(x0, y - 4 * u, x1 - x0 - 58 * u, 8 * u); g.fillStyle = r >= 1 ? C.radium : C.amber; g.fillRect(x0 + 1, y - 4 * u + 1, (x1 - x0 - 58 * u - 2) * clamp(r), 8 * u - 2); text(g, String(q.ammo ?? 0), x1, y - 4 * u, F(20), { align: 'right', color: q.ammo > 10 ? C.ivory : C.red }); text(g, 'ROUNDS', x1, y + 11 * u, F(9), { align: 'right', color: C.dim, ls: .08 });
    } else {
      const n = p.tubes.length, st = Math.min(27, 176 / Math.max(n, 1)) * u, r = Math.min(10.5 * u, st * .42); let x = 18 * u, was = null;
      for (const t of p.tubes) {
        if (was && was !== t.where) { g.strokeStyle = 'rgba(190,156,92,.6)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x - st * .28, y - 11 * u); g.lineTo(x - st * .28, y + 11 * u); g.stroke(); x += st * .42; } was = t.where;
        g.fillStyle = '#7a5f33'; g.beginPath(); g.arc(x, y, r + 1.6 * u, 0, TAU); g.fill(); g.fillStyle = '#0a0c0a'; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
        if (t.state === 'ready') { const k = g.createRadialGradient(x - r * .2, y - r * .3, 0, x, y, r); k.addColorStop(0, '#e2ffd6'); k.addColorStop(.45, '#7fd487'); k.addColorStop(1, '#1e5a31'); g.fillStyle = k; g.beginPath(); g.arc(x, y, r * .9, 0, TAU); g.fill(); }
        else if (t.state === 'loading') { g.strokeStyle = C.amber; g.lineWidth = r * .34; g.beginPath(); g.arc(x, y, r * .72, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(t.progress)); g.stroke(); }
        text(g, String(t.id), x, y, F(11), { color: t.state === 'ready' ? '#0b2413' : C.dim }); x += st;
      }
      text(g, `SALVO ${p.salvo ?? 1}`, W - 13 * u, y - 7 * u, F(12.5), { align: 'right', color: C.ivory, ls: .06 }); text(g, `SPARE ${p.torpedoes ?? 0}`, W - 13 * u, y + 8 * u, F(12.5), { align: 'right', color: p.torpedoes ? C.dim : C.red, ls: .06 });
    }
    // rudder
    const rx = 54 * u, ry = 84 * u, rr = 32 * u, rA = clamp(p.rudder || 0, -1, 1) * 35 * DEG * 1.5; text(g, 'RUDDER', rx, 53 * u, F(9.5), { color: C.dim, ls: .12 }); g.lineWidth = 1;
    for (let i = -3; i <= 3; i++) { const b = Math.PI + i * 17.5 * DEG; g.strokeStyle = i < 0 ? '#74c48a' : i > 0 ? '#e07458' : C.ivory; g.lineWidth = i % 3 ? 1 : 1.8; g.beginPath(); g.moveTo(...polar(rx, ry - rr * .62, rr, b)); g.lineTo(...polar(rx, ry - rr * .62, rr * .8, b)); g.stroke(); }
    needle(g, rx, ry - rr * .62, Math.PI - rA, rr * .82, 2, 2 * u, '#f3ead0'); hub(g, rx, ry - rr * .62, 2.8 * u);
    text(g, Math.abs(p.rudder) < .04 ? 'MIDSHIPS' : `${Math.round(Math.abs(p.rudder) * 35)}° ${p.rudder > 0 ? 'STBD' : 'PORT'}`, rx, H - 9 * u, F(10), { color: C.ivory, ls: .05 });
    // edgewise meters
    const M = [['BATTERY', p.battery, p.battery < .2], ['AIR', p.air, p.air < .25], ['HULL', p.hull, p.hull < .4], ['FLOODING', p.flooding, p.flooding > .15]], x0 = 158 * u, x1 = W - 12 * u, h0 = 47 * u, rh = (H - h0 - 5 * u) / 4;
    M.forEach(([n, v, bad], i) => {
      const yy = h0 + rh * (i + .5), inv = n === 'FLOODING'; v = clamp(v || 0); text(g, n, 112 * u, yy, F(10.5), { align: 'left', color: bad ? (blink ? C.red : '#8d3a26') : C.dim, ls: .05 }); const bh = Math.min(rh * .62, 11 * u); g.fillStyle = '#d9cda9'; g.fillRect(x0, yy - bh / 2, x1 - x0, bh); const k = g.createLinearGradient(0, yy - bh / 2, 0, yy + bh / 2); k.addColorStop(0, 'rgba(0,0,0,.55)'); k.addColorStop(.4, 'rgba(0,0,0,.05)'); k.addColorStop(1, 'rgba(0,0,0,.25)'); g.fillStyle = 'rgba(178,52,28,.75)'; if (inv) g.fillRect(lerp(x0, x1, .6), yy - bh / 2, (x1 - x0) * .4, bh); else g.fillRect(x0, yy - bh / 2, (x1 - x0) * .22, bh); g.fillStyle = k; g.fillRect(x0, yy - bh / 2, x1 - x0, bh);
      g.strokeStyle = 'rgba(30,24,12,.8)'; g.lineWidth = .9; g.beginPath(); for (let j = 1; j < 10; j++) { const x = lerp(x0, x1, j / 10); g.moveTo(x, yy + bh / 2); g.lineTo(x, yy + bh / 2 - bh * (j === 5 ? .7 : .4)); } g.stroke(); const x = lerp(x0 + 2, x1 - 2, v); g.fillStyle = '#a01f0c'; g.fillRect(x - 1.2, yy - bh / 2 - 1.5, 2.4, bh + 3); g.strokeStyle = '#8a6d3b'; g.lineWidth = 1; g.strokeRect(x0 - .5, yy - bh / 2 - .5, x1 - x0 + 1, bh + 1);
    });
  }
}
