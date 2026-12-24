// The master instrument: head-up sonar plot with rotating compass card, own ship in the centre.
import { TAU, DEG, KN, clamp, wrapPi, wrap2pi, damp } from '../core/math.js';
import { C, Surface, bezel, glass, text, polar, hullPath, pad3 } from './draw.js';
import { dims } from './silhouettes.js';
import { eachPlane, planeMark, planeColor } from './sky.js';
import { decoyMarks } from './hiding.js';
const RINGS = [250, 500, 1000, 2000, 4000, 8000], LOGK = Math.log2(1 + 1 / .22), SWEEP = 7; // seconds per turn
export const contactColor = (c, target) => (c.escort ? C.red : target ? C.gold : c.type ? C.amber : C.radium);
export class SonarDial {
  constructor(onSteer) {
    this.s = new Surface('sk-dial sk-sonar', 'Sonar dial, own bow at the top. Click to steer to a bearing.'); this.el = this.s.el; this.max = 4000; this.t = 0; this.hover = null; this.land = null; this.frame = 0;
    const at = (e) => { const r = this.el.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2, q = Math.hypot(x, y); return q > r.width * .5 || q < 4 ? null : { rel: Math.atan2(x, -y), q: q / (r.width / 2) }; };
    this.el.addEventListener('pointermove', (e) => (this.hover = at(e))); this.el.addEventListener('pointerleave', () => (this.hover = null));
    this.el.addEventListener('click', (e) => { const h = at(e); if (h) { this.flash = { b: wrap2pi(this.heading + h.rel), t: this.t }; onSteer?.(wrap2pi(this.heading + h.rel)); } });
  }
  setTerrain(grid) { this.grid = grid; this.land = null; }
  f(range) { return Math.log2(1 + range / (this.max * .22)) / LOGK; } // soft logarithmic scale: near ships get room, far ones keep their place
  _face(g, w) {
    const c = w / 2, r = bezel(g, c, c, c - 1, { flange: .07, brass: .03, face: ['#0c1f17', '#07130e', '#030806'] }); this.r = r; this.rp = r * .835;
    const k = g.createRadialGradient(c, c, 0, c, c, this.rp); k.addColorStop(0, 'rgba(74,170,104,.16)'); k.addColorStop(.6, 'rgba(50,130,80,.07)'); k.addColorStop(1, 'rgba(30,90,60,.03)'); g.fillStyle = k; g.beginPath(); g.arc(c, c, this.rp, 0, TAU); g.fill();
    g.fillStyle = '#0a0c0b'; g.beginPath(); g.arc(c, c, r, 0, TAU); g.arc(c, c, this.rp, 0, TAU, true); g.fill();
    g.strokeStyle = 'rgba(166,237,162,.5)'; g.lineWidth = 1; g.beginPath(); g.arc(c, c, this.rp, 0, TAU); g.stroke();
  }
  _card(g, w) { // rotating compass card, north up
    const c = w / 2, r = this.r - 1; for (let d = 0; d < 360; d += 5) {
      const big = d % 30 === 0, mid = d % 10 === 0, l = big ? .05 : mid ? .038 : .022; const [x0, y0] = polar(c, c, this.rp + 1, d * DEG), [x1, y1] = polar(c, c, this.rp + r * l, d * DEG);
      g.strokeStyle = big ? C.ivory : 'rgba(233,223,196,.55)'; g.lineWidth = big ? 1.5 : .9; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
    }
  }
  _coast(px, pz) { // land in the warped polar plot, north up; incremental: a few spokes each frame
    const s = this.s, G = this.grid, R = this.rp; if (!this.land) { this.land = document.createElement('canvas'); this.land.width = this.land.height = 320; this.spoke = 0; this.lx = px; this.lz = pz; this.full = true; }
    const g = this.land.getContext('2d'), N = 240, M = 72, q = 160 / R; let n = this.full ? N : 10; this.full = false; g.setTransform(1, 0, 0, 1, 160, 160);
    while (n--) {
      const i = this.spoke = (this.spoke + 1) % N, b = i / N * TAU, a0 = b - Math.PI / 2 - TAU / N * .52, a1 = a0 + TAU / N * 1.04, sx = Math.sin(b), cz = -Math.cos(b);
      g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000'; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 161, a0, a1); g.fill(); g.globalCompositeOperation = 'source-over';
      let was = false; for (let j = 0; j < M; j++) { const f0 = j / M, f1 = (j + 1) / M, rg = this.max * .22 * (Math.pow(2, LOGK * (f0 + f1) / 2) - 1), h = G.at(px + sx * rg, pz + cz * rg), land = h > 0; if (land || h > -12) { g.fillStyle = land ? (was ? 'rgba(134,160,100,.4)' : 'rgba(206,238,168,.95)') : 'rgba(110,190,130,.09)'; g.beginPath(); g.arc(0, 0, 160 * f1 + .4, a0, a1); g.arc(0, 0, 160 * f0, a1, a0, true); g.fill(); } was = land; }
    }
  }
  draw(dt, world, view, S) {
    const s = this.s; if (s.size(S, S)) this.land = null; const g = s.begin(), p = world.player, c = S / 2, H = p.heading; this.heading = H; this.t += dt; this.frame++;
    s.blit(s.layer('face', 1, (q, w) => this._face(q, w))); const R = this.rp, u = S / 270;
    let near = 9000; for (const k of world.contacts) if (k.range && k.state !== 'dead' && k.state !== 'sinking') near = Math.min(near, k.range); { const want = clamp(Math.max(near * 1.75, near + 1500), 3000, 8500); if (Math.abs(want - (this.want || 0)) > 500 || !this.want) this.want = want; this.max = damp(this.max, this.want, 1.2, dt); }
    g.save(); g.beginPath(); g.arc(c, c, R, 0, TAU); g.clip(); g.translate(c, c);
    if (this.grid) { this._coast(p.x, p.z); g.save(); g.rotate(-H); g.drawImage(this.land, -R, -R, R * 2, R * 2); g.restore(); }
    // torpedo arcs
    for (const [on, a] of [[p.tubes.some((t) => t.where === 'bow'), 0], [p.tubes.some((t) => t.where === 'stern'), Math.PI]]) if (on) {
      const k = g.createRadialGradient(0, 0, R * .1, 0, 0, R); k.addColorStop(0, `rgba(166,237,162,${a ? .1 : .15})`); k.addColorStop(1, 'rgba(166,237,162,.015)'); g.fillStyle = k; const m = a - Math.PI / 2, w = 50 * DEG; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, R, m - w, m + w); g.fill();
      g.strokeStyle = 'rgba(166,237,162,.2)'; g.lineWidth = .8; g.setLineDash([3 * u, 4 * u]); g.beginPath(); for (const e of [-w, w]) { g.moveTo(Math.cos(m + e) * R * .16, Math.sin(m + e) * R * .16); g.lineTo(Math.cos(m + e) * R, Math.sin(m + e) * R); } g.stroke(); g.setLineDash([]);
    }
    g.lineWidth = .8; for (const q of RINGS) { const r = this.f(q) * R; if (r > R * .985) break; if (r < R * .24) continue; g.strokeStyle = 'rgba(150,225,155,.24)'; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.stroke(); text(g, q < 1000 ? String(q) : q / 1000 + 'km', Math.sin(2.45) * r, -Math.cos(2.45) * r, Math.max(9.5, 10 * u), { color: 'rgba(205,246,198,.95)', halo: 'rgba(5,16,11,.9)', haloW: 3 }); }
    g.strokeStyle = 'rgba(150,225,155,.1)'; g.beginPath(); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 4; g.moveTo(-Math.cos(a) * R, -Math.sin(a) * R); g.lineTo(Math.cos(a) * R, Math.sin(a) * R); } g.stroke();
    // view cone (what the eye or the scope sees now)
    if (view.mode !== 'control' && Number.isFinite(view.bearing)) {
      const asp = view.mode === 'periscope' ? .92 : Math.min(2, innerWidth / innerHeight), hf = Math.max(Math.atan(Math.tan((view.fov || 1) / 2) * asp), .022), m = view.bearing - H - Math.PI / 2;
      const k = g.createRadialGradient(0, 0, 0, 0, 0, R); k.addColorStop(0, 'rgba(238,228,190,.34)'); k.addColorStop(1, 'rgba(238,228,190,.1)'); g.fillStyle = k; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, R, m - hf, m + hf); g.fill(); g.strokeStyle = 'rgba(244,234,200,.55)'; g.lineWidth = .9; g.stroke();
    }
    // hydrophone sweep with phosphor trail
    const sw = (this.t / SWEEP * TAU) % TAU, dim = world.player.surfaced ? .55 : 1; { const k = g.createConicGradient(sw - Math.PI / 2 - 1.5, 0, 0); k.addColorStop(0, 'rgba(120,240,140,0)'); k.addColorStop(1.5 / TAU - .001, `rgba(130,245,150,${.26 * dim})`); k.addColorStop(1.5 / TAU, 'rgba(120,240,140,0)'); g.fillStyle = k; g.fillRect(-R, -R, R * 2, R * 2); g.strokeStyle = `rgba(190,255,190,${.6 * dim})`; g.lineWidth = 1.1; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.sin(sw) * R, -Math.cos(sw) * R); g.stroke(); }
    // enemy pings: an arc that races in from the rim
    for (const q of world.pings || []) { const age = world.t - q.t; if (age < 0 || age > 1.8) continue; const a = q.bearing - H - Math.PI / 2, k = 1 - age / 1.8; g.strokeStyle = `rgba(255,120,80,${k * .9})`; g.lineWidth = 2.4 * u * k + .6; for (let i = 0; i < 3; i++) { const r = R * (1 - age * .5) - i * 6 * u; if (r > 0) { g.beginPath(); g.arc(0, 0, r, a - .16 + i * .03, a + .16 - i * .03); g.stroke(); } } g.fillStyle = `rgba(255,110,70,${k * .16})`; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, R, a - .13, a + .13); g.fill(); }
    // ordered course
    if (p.orderedHeading != null) { const d = wrapPi(p.orderedHeading - H); if (Math.abs(d) > .02) { g.strokeStyle = 'rgba(226,199,138,.75)'; g.lineWidth = 1.6 * u; g.beginPath(); g.arc(0, 0, R * .965, -Math.PI / 2, d - Math.PI / 2, d < 0); g.stroke(); g.setLineDash([5 * u, 4 * u]); g.lineWidth = 1; g.beginPath(); g.moveTo(Math.sin(d) * 24 * u, -Math.cos(d) * 24 * u); g.lineTo(Math.sin(d) * R, -Math.cos(d) * R); g.stroke(); g.setLineDash([]); } }
    this._contacts(g, world, H, R, u, sw);
    for (const t of world.torpedoes || []) if (t.alive !== false) { const dx = t.x - p.x, dz = t.z - p.z, r = this.f(Math.hypot(dx, dz)) * R, b = Math.atan2(dx, -dz) - H, h = t.heading - H; const [x, y] = polar(0, 0, r, b); g.strokeStyle = 'rgba(225,250,255,.45)'; g.lineWidth = 1.3 * u; g.beginPath(); g.moveTo(x, y); g.lineTo(x - Math.sin(h) * 10 * u, y + Math.cos(h) * 10 * u); g.stroke(); g.fillStyle = '#eafcff'; g.beginPath(); g.arc(x, y, 2.3 * u, 0, TAU); g.fill(); }
    for (const t of world.depthCharges || []) { const dx = t.x - p.x, dz = t.z - p.z, r = this.f(Math.hypot(dx, dz)) * R; const [x, y] = polar(0, 0, r, Math.atan2(dx, -dz) - H); g.strokeStyle = 'rgba(255,130,90,.8)'; g.lineWidth = 1; g.beginPath(); g.arc(x, y, 2.6 * u, 0, TAU); g.stroke(); }
    decoyMarks(g, world.decoys, (q) => { const dx = q.x - p.x, dz = q.z - p.z; return polar(0, 0, this.f(Math.hypot(dx, dz)) * R, Math.atan2(dx, -dz) - H); }, 5.2 * u, world.t);
    if (p.belowLayer) text(g, 'UNDER THE LAYER', 0, R * .7, Math.max(9, 10 * u), { color: '#a9dcf0', ls: .1, halo: 'rgba(5,16,11,.9)', haloW: 3 });
    // aircraft that the lookouts see, their bombs and their torpedoes
    if (world.aircraft) {
      eachPlane(world, (q, d, b) => { const [x, y] = polar(0, 0, this.f(d) * R, b - H); planeMark(g, x, y, q.heading - H, u * 1.05, planeColor(q)); });
      for (const t of world.airTorpedoes || []) { if (p.depth > 16) break; const dx = t.x - p.x, dz = t.z - p.z, [x, y] = polar(0, 0, this.f(Math.hypot(dx, dz)) * R, Math.atan2(dx, -dz) - H), h = t.heading - H; g.strokeStyle = C.red; g.lineWidth = 2 * u; g.beginPath(); g.moveTo(x, y); g.lineTo(x - Math.sin(h) * 11 * u, y + Math.cos(h) * 11 * u); g.stroke(); g.fillStyle = '#ffd9c8'; g.beginPath(); g.arc(x, y, 2.4 * u, 0, TAU); g.fill(); }
    }
    // own ship
    g.strokeStyle = 'rgba(166,237,162,.6)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, -20 * u); g.lineTo(0, -R); g.stroke();
    hullPath(g, 38 * u, 4.4 * u, 'sub'); g.fillStyle = '#d9f6d2'; g.fill(); g.strokeStyle = 'rgba(3,14,8,.9)'; g.lineWidth = 1; g.stroke(); g.fillStyle = '#17402a'; g.beginPath(); g.ellipse(0, -1.5 * u, 1.9 * u, 5 * u, 0, 0, TAU); g.fill();
    g.save(); g.translate(0, 18 * u); g.rotate(-(p.rudder || 0) * .7); g.strokeStyle = Math.abs(p.rudder) > .04 ? C.brassHi : '#d9f6d2'; g.lineWidth = 2.4 * u; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 7.5 * u); g.stroke(); g.restore();
    if (this.hover) { const b = this.hover.rel; g.strokeStyle = 'rgba(255,244,205,.75)'; g.lineWidth = 1; g.setLineDash([2, 3]); g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.sin(b) * R, -Math.cos(b) * R); g.stroke(); g.setLineDash([]); }
    if (this.flash && this.t - this.flash.t < .8) { const k = 1 - (this.t - this.flash.t) / .8, b = this.flash.b - H; g.strokeStyle = `rgba(255,232,160,${k})`; g.lineWidth = 3 * u; g.beginPath(); g.arc(0, 0, R * .96, b - Math.PI / 2 - .12, b - Math.PI / 2 + .12); g.stroke(); }
    g.restore();
    s.blit(s.layer('card', 1, (q, w) => this._card(q, w)), 0, 0, -H);
    for (let d = 0; d < 360; d += 30) { const b = d * DEG - H, card = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[d]; if (Math.abs(wrapPi(b)) < .1 && !card) continue; text(g, card || String(d), ...polar(c, c, this.r * .927, b), Math.max(card ? 14 : 10, S * (card ? .058 : .039)), { color: card ? (d ? '#fbeec6' : '#ff9468') : '#d8cfb4' }); } // upright, so they can be read at any course
    const tri = (b, r, sz, col, out) => { const [x, y] = polar(c, c, r, b); g.save(); g.translate(x, y); g.rotate(b + (out ? Math.PI : 0)); g.fillStyle = col; g.strokeStyle = 'rgba(0,0,0,.8)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, sz); g.lineTo(-sz * .72, -sz * .5); g.lineTo(sz * .72, -sz * .5); g.closePath(); g.fill(); g.stroke(); g.restore(); };
    if (p.orderedHeading != null) tri(p.orderedHeading - H, R - 3 * u, 7 * u, C.brassHi, true);
    const lk = world.player.tdc?.targetId, L = lk != null && world.contacts.find((q) => q.shipId === lk || q.id === lk); if (L) tri(L.bearing - H, R - 2.5 * u, 6 * u, contactColor(L, true), true);
    s.blit(s.layer('glass', 1, (q, w) => { glass(q, w / 2, w / 2, this.r, { glare: .7 }); const [x, y] = [w / 2, w / 2 - this.r - 1]; q.fillStyle = '#ff6d49'; q.strokeStyle = '#1a0803'; q.lineWidth = 1; q.beginPath(); q.moveTo(x, y + 15 * w / 270); q.lineTo(x - 5.5 * w / 270, y - 3); q.lineTo(x + 5.5 * w / 270, y - 3); q.closePath(); q.fill(); q.stroke(); })); // red lubber mark = own bow
    if (this.hover) { const b = pad3(H + this.hover.rel), y = c + R * .82, w = 92 * u; g.fillStyle = 'rgba(6,10,8,.88)'; g.strokeStyle = 'rgba(226,199,138,.7)'; g.lineWidth = 1; g.beginPath(); g.roundRect(c - w / 2, y - 10 * u, w, 20 * u, 3); g.fill(); g.stroke(); text(g, `STEER ${b}°`, c, y, 13.5 * u, { color: C.ivory, ls: .06 }); }
  }
  _contacts(g, world, H, R, u, sw) {
    const lk = world.player.tdc?.targetId;
    for (const k of world.contacts) {
      const b = k.bearing - H, rng = k.range || this.max, far = this.f(rng) > .95, r = clamp(this.f(rng), .13, .95) * R, [x, y] = polar(0, 0, r, b), ship = world.ships?.find((q) => q.id === k.shipId), tgt = !!(k.type && ship?.isTarget), dead = k.state === 'sinking' || k.state === 'sunk' || k.state === 'dead';
      const since = wrap2pi(sw - b) / TAU * SWEEP, ph = Math.exp(-since / 2.2), a = clamp((.42 + .58 * (k.strength ?? 1)) * Math.exp(-(k.age || 0) / 40), .2, 1), col = dead ? '#8b8f86' : contactColor(k, tgt), un = !k.type;
      g.globalAlpha = a;
      if (un) { // only a noise bearing: fuzzy wedge
        const sp = .05 + .1 * (1 - (k.strength ?? .5)); for (let i = 3; i > 0; i--) { g.globalAlpha = a * (.035 + .09 * ph); g.fillStyle = k.escort ? C.red : C.radium; const w = sp * i * .6, d = R * .055 * i; g.beginPath(); g.arc(0, 0, Math.min(R, r + d), b - Math.PI / 2 - w, b - Math.PI / 2 + w); g.arc(0, 0, Math.max(0, r - d), b - Math.PI / 2 + w, b - Math.PI / 2 - w, true); g.fill(); }
        g.globalAlpha = a * (.55 + .45 * ph);
      } else { g.globalAlpha = a * .5 * ph; const q = g.createRadialGradient(x, y, 0, x, y, 17 * u); q.addColorStop(0, col); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(x - 17 * u, y - 17 * u, 34 * u, 34 * u); g.globalAlpha = a * (.78 + .22 * ph); }
      const L = (un ? 15 : 11 + Math.sqrt(dims(k.type).length) * 1.05) * u * (far ? .68 : 1) * (world.contacts.length > 9 && lk !== k.shipId ? .76 : 1), hw = L * (k.type === 'carrier' ? .15 : k.escort ? .13 : .17), h = (k.heading ?? 0) - H;
      g.save(); g.translate(x, y); g.rotate(h);
      if (k.speed > .3 && !dead) { const v = (7 + Math.min(k.speed / KN, 30) * .95) * u; g.strokeStyle = col; g.lineWidth = 1.3; g.setLineDash(un ? [2, 3] : []); g.beginPath(); g.moveTo(0, -L / 2); g.lineTo(0, -L / 2 - v); g.stroke(); g.setLineDash([]); g.fillStyle = col; g.beginPath(); g.moveTo(0, -L / 2 - v - 4 * u); g.lineTo(-2.4 * u, -L / 2 - v + 1); g.lineTo(2.4 * u, -L / 2 - v + 1); g.fill(); }
      hullPath(g, L, hw, k.type === 'carrier' ? 'carrier' : 'ship'); if (un) { g.strokeStyle = col; g.setLineDash([2.5, 2]); g.lineWidth = 1.2; g.stroke(); g.setLineDash([]); } else { g.fillStyle = dead ? 'rgba(90,92,86,.7)' : tgt ? '#c98a2c' : col; g.fill(); g.strokeStyle = tgt ? '#fff0b8' : 'rgba(4,10,7,.9)'; g.lineWidth = tgt ? 1.7 : 1; g.stroke(); }
      if (k.stopped && !dead) { g.rotate(-h); g.strokeStyle = '#ffcf82'; g.lineWidth = 1.3; g.setLineDash([3 * u, 2.4 * u]); g.beginPath(); g.arc(0, 0, L * .5 + 4 * u, 0, TAU); g.stroke(); g.setLineDash([]); g.rotate(h); } // engines stopped: he listens
      if (dead) { g.strokeStyle = '#c9cbbf'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-5 * u, -5 * u); g.lineTo(5 * u, 5 * u); g.moveTo(5 * u, -5 * u); g.lineTo(-5 * u, 5 * u); g.stroke(); }
      g.restore(); g.globalAlpha = 1;
      if (lk != null && (lk === k.shipId || lk === k.id)) { const q = L * .5 + 8 * u, e = 5.5 * u; g.strokeStyle = '#fff3cf'; g.lineWidth = 1.6; g.beginPath(); for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.moveTo(x + i * q, y + j * (q - e)); g.lineTo(x + i * q, y + j * q); g.lineTo(x + i * (q - e), y + j * q); } g.stroke(); }
    }
  }
}
