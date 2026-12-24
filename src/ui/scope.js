// Optics overlay: periscope reticle, binoculars, gun ring sight, compass tape, lock bracket, firing advice.
import { TAU, DEG, clamp, wrapPi, wrap2pi } from '../core/math.js';
import { SCOPE_R } from './layout.js';
import { C, Surface, text, polar, pad3, mmss, plate } from './draw.js';
import { contactColor } from './sonar.js';
import { dims } from './silhouettes.js';
import { Sky, eachPlane, planeMark, planeColor } from './sky.js';
import { drawStopwatch } from './stopwatch.js';
const STEPS = [.05, .1, .2, .5, 1, 2, 5, 10], ARC = 50 * DEG, GUN_V = 680, G = 9.81;
// soft dark plate that keeps the firing advice readable over glitter
const shade = (g, x, y, U) => { g.save(); g.translate(x, y); g.scale(1, .2); const w = 190 * U, k = g.createRadialGradient(0, 0, 0, 0, 0, w); k.addColorStop(0, 'rgba(2,6,8,.62)'); k.addColorStop(.6, 'rgba(2,6,8,.45)'); k.addColorStop(1, 'rgba(2,6,8,0)'); g.fillStyle = k; g.fillRect(-w, -w, 2 * w, 2 * w); g.restore(); };
const caps = (n = '') => (n.startsWith('G7') ? n : n.toUpperCase());   // G7a and G7e differ only in a small letter
export const targetContact = (w) => { const id = w.player.tdc?.targetId; return id == null ? null : w.contacts.find((c) => c.shipId === id || c.id === id) || null; };
/** What must the captain do to hit the locked target? {text, sub, tone, turn} */
export function firingAdvice(world) {
  const p = world.player, t = p.tdc || {}, s = t.solution, c = targetContact(world), F = p.shot;
  if (F && world.t - F.t < 3) return { text: F.n > 1 ? `SALVO OF ${F.n} AWAY` : `TUBE ${F.tube} AWAY`, sub: F.run ? `${F.weak ? 'WEAK SOLUTION   ' : ''}${caps(F.name)}   REACHES HER IN ${mmss(F.run)}` : `${caps(F.name)}   AIMED BY EYE, NO TARGET LOCKED`, tone: 'good', turn: 0, fired: true };
  if (t.targetId == null || !c) return { text: 'NO TARGET LOCKED', sub: 'POINT AT A SHIP AND PRESS L', tone: 'dim', turn: 0 };
  if (s && s.gyro != null) { // the sim's fire control knows the tube and the gyro angle
    const q = Math.round((t.quality || 0) * 100), over = Math.abs(s.gyro) - ARC, run = s.runTime ? `${caps(world.torpedoTypes?.[p.torpKind]?.name)}   RUN ${mmss(s.runTime)}   ` : '';
    if (over > 0) { const d = Math.ceil(over / DEG); return { text: `TURN ${d}° TO ${s.gyro > 0 ? 'STARBOARD' : 'PORT'}`, sub: `TUBES DO NOT BEAR   SOLUTION ${q}%`, tone: 'warn', turn: Math.sign(s.gyro) * d }; }
    if (!s.ok) return { text: `SOLUTION ${q}%`, sub: String(s.reason || 'HOLD FIRE').toUpperCase(), tone: 'warn', turn: 0 };
    return { text: `SOLUTION ${q}%`, sub: `${run}${s.where === 'stern' ? 'STERN TUBES' : 'BOW TUBES'}   ${q >= 60 ? 'READY' : 'HOLD THE VIEW ON HER'}`, tone: q >= 60 ? 'good' : 'dim', turn: 0 };
  }
  const aim = wrapPi((s?.bearing ?? c.bearing) - p.heading), ready = (w) => p.tubes.some((q) => q.where === w && q.state === 'ready'), sternOnly = !ready('bow') && ready('stern'), off = sternOnly ? wrapPi(aim - Math.PI) : aim;
  const bears = Math.abs(off) <= ARC || (ready('stern') && Math.abs(wrapPi(aim - Math.PI)) <= ARC), q = Math.round((t.quality || 0) * 100), run = s?.runTime ? `RUN ${mmss(s.runTime)}` : '';
  if (!ready('bow') && !ready('stern')) return { text: 'NO TUBE READY', sub: `SOLUTION ${q}%`, tone: 'warn', turn: 0 };
  if (!bears) { const d = Math.ceil((Math.abs(off) - ARC) / DEG) + 2; return { text: `TURN ${d}° TO ${off > 0 ? 'STARBOARD' : 'PORT'}`, sub: `TUBES DO NOT BEAR   SOLUTION ${q}%`, tone: 'warn', turn: Math.sign(off) * d }; }
  if (s && s.ok === false) return { text: `SOLUTION ${q}%`, sub: String(s.reason || 'HOLD FIRE').toUpperCase(), tone: 'warn', turn: 0 };
  return { text: `SOLUTION ${q}%`, sub: `${run}${run ? '   ' : ''}${q >= 60 ? 'READY TO FIRE' : 'HOLD THE LOCK TO REFINE'}`, tone: q >= 60 ? 'good' : 'dim', turn: 0 };
}
const TONE = { dim: 'rgba(233,223,196,.72)', warn: '#ffc56b', good: '#b9f5b0' };
export class Optics {
  constructor() { this.sky = new Sky(); this.s = new Surface('sk-optics'); this.el = this.s.el; this.el.setAttribute('aria-hidden', 'true'); }
  draw(world, view, W, H, U) {
    const s = this.s; s.size(W, H, Math.min(2, Math.max(1, Math.sqrt(3.4e6 / (W * H))))); const g = s.begin(), m = view.mode; if (m === 'control' || m === 'menu' || m === 'outside') { if (m === 'control') this.tape(g, world, world.player.heading, W, U, true); return; }
    const f = (H / 2) / Math.tan((view.fov || .8) / 2); this.f = f;
    if (m === 'periscope') this.periscope(g, world, view, W, H, U, f);
    else { if (view.binoculars) this.binoculars(g, W, H, f, U); if (m === 'gun') { this.gun(g, view, W, H, f, U); const q = world.player.gun, dx = Math.tan(clamp(wrapPi(world.player.heading + q.yaw - view.bearing), -1.2, 1.2)) * f, dy = -Math.tan(q.pitch - view.pitch) * f; if (q.lag > .01) this.line(g, '#ffc56b', 1.4, () => g.rect(W / 2 + dx - 7 * U, H / 2 + dy - 7 * U, 14 * U, 14 * U)); } this.sky.px = world.player.x; this.sky.pz = world.player.z; this.sky.marks(g, world, view, W, H, f, U); if (m === 'flak') this.sky.flak(g, world, view, W, H, U); else this.marks(g, world, view, W, H, f, U); this.tape(g, world, view.bearing, W, U); if (view.zoom > 1.05) text(g, `×${view.zoom.toFixed(1)}`, W / 2, 66 * U, 14 * U, { color: C.ivory, halo: 'rgba(0,0,0,.6)', ls: .05 }); if (m === 'bridge') drawStopwatch(g, s, world, W / 2 - 292 * U, H * .70 + 8 * U, 19 * U, U); const a = m === 'bridge' ? firingAdvice(world) : null; if (a && (a.fired || world.player.tdc?.targetId != null)) { shade(g, W / 2, H * .70 + 9 * U, U); text(g, a.text, W / 2, H * .70, 21 * U, { color: TONE[a.tone], halo: 'rgba(0,0,0,.65)', ls: .08 }); text(g, a.sub, W / 2, H * .70 + 21 * U, 12.5 * U, { color: TONE.dim, halo: 'rgba(0,0,0,.65)', ls: .1 }); } }
  }
  line(g, col, w, path) { g.beginPath(); path(); g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = w + 1.6; g.stroke(); g.strokeStyle = col; g.lineWidth = w; g.stroke(); }
  _reticle(g, w, f, U) {
    const c = w / 2, R = c, st = STEPS.find((q) => f * q * DEG >= 8) || 10, L = R * .86, ink = 'rgba(238,230,205,.78)', dig = st < .1 ? 2 : st * 10 < 1 ? 1 : 0;
    this.line(g, ink, .9, () => { g.moveTo(c - L, c); g.lineTo(c - 14 * U, c); g.moveTo(c + 14 * U, c); g.lineTo(c + L, c); g.moveTo(c, c - R * .62); g.lineTo(c, c - 14 * U); g.moveTo(c, c + 14 * U); g.lineTo(c, c + R * .60); });
    this.line(g, ink, .9, () => { for (let i = 1; ; i++) { const d = Math.tan(i * st * DEG) * f, l = (i % 10 === 0 ? 11 : i % 5 === 0 ? 7.5 : 4) * U; if (d > L) break; for (const q of [-1, 1]) { g.moveTo(c + q * d, c - l); g.lineTo(c + q * d, c + (i % 5 ? 0 : l)); if (d < R * .6) { g.moveTo(c - (i % 5 ? 0 : l), c + q * d); g.lineTo(c + l, c + q * d); } } } });
    for (let i = 10; ; i += 10) { const d = Math.tan(i * st * DEG) * f; if (d > L * .97) break; const t = (i * st).toFixed(dig); for (const q of [-1, 1]) text(g, t, c + q * d, c + 21 * U, 11.5 * U, { color: ink, halo: 'rgba(0,0,0,.5)' }); if (d < R * .56) for (const q of [-1, 1]) text(g, t, c + 18 * U, c + q * d, 11.5 * U, { align: 'left', color: ink, halo: 'rgba(0,0,0,.5)' }); }
    this.line(g, ink, .9, () => g.arc(c, c, 2.2 * U, 0, TAU));
  }
  periscope(g, world, view, W, H, U, f) {
    const cx = W / 2, cy = H / 2, R = H * SCOPE_R, s = this.s, p = world.player, r = R * .925, k = f / r, span = 34 * DEG; g.save(); g.beginPath(); g.arc(cx, cy, R - 1, 0, TAU); g.clip();
    s.blit(s.layer('ret', f.toFixed(0), (q, w) => this._reticle(q, w, f, U), R * 2, R * 2), cx - R, cy - R);
    this.marks(g, world, view, W, H, f, U);
    this.sky.marks(g, world, view, W, H, f, U);
    // bearing scale engraved along the top of the rim; it moves with the picture
    const kk = g.createRadialGradient(cx, cy, R * .8, cx, cy, R); kk.addColorStop(0, 'rgba(0,0,0,0)'); kk.addColorStop(.5, 'rgba(0,0,0,.42)'); kk.addColorStop(1, 'rgba(0,0,0,.75)'); g.fillStyle = kk; g.beginPath(); g.arc(cx, cy, R, -Math.PI / 2 - span * 1.15, -Math.PI / 2 + span * 1.15); g.arc(cx, cy, R * .8, -Math.PI / 2 + span * 1.15, -Math.PI / 2 - span * 1.15, true); g.fill();
    const st = STEPS.find((q) => q * DEG * k * r >= 6.5 * U) || 10, b0 = view.bearing / DEG, half = span / k / DEG, lab = st < .2 ? 1 : st < 1 ? 5 : 10; g.strokeStyle = C.ivory;
    for (let i = Math.ceil((b0 - half) / st); i * st <= b0 + half; i++) { const d = i * st, a = (d - b0) * DEG * k, big = Math.abs(d / lab - Math.round(d / lab)) < 1e-6, mid = Math.abs(d / (lab / 2) - Math.round(d / (lab / 2))) < 1e-6; g.globalAlpha = 1 - Math.pow(Math.abs(a) / span, 4); g.lineWidth = big ? 1.6 : .9; g.beginPath(); g.moveTo(...polar(cx, cy, r + 13 * U, a)); g.lineTo(...polar(cx, cy, r + (big ? 2 : mid ? 5 : 8) * U, a)); g.stroke(); if (big) { g.save(); g.translate(...polar(cx, cy, r - 8 * U, a)); g.rotate(a); text(g, pad3(d * DEG), 0, 0, 13.5 * U, { color: C.ivory, ls: .03 }); g.restore(); } } g.globalAlpha = 1;
    for (const c of world.contacts) { const a = wrapPi(c.bearing - view.bearing) * k; if (Math.abs(a) < span) { g.fillStyle = contactColor(c, false); const [x, y] = polar(cx, cy, r + 17 * U, a); g.beginPath(); g.arc(x, y, 2.6 * U, 0, TAU); g.fill(); } }
    { const a = wrapPi(p.heading - view.bearing) * k; if (Math.abs(a) < span) { g.save(); g.translate(...polar(cx, cy, r + 15 * U, a)); g.rotate(a); text(g, 'BOW', 0, 0, 11 * U, { color: '#ff8a63', halo: '#000' }); g.restore(); } }
    g.fillStyle = '#ff7a55'; g.beginPath(); g.moveTo(cx, cy - r + 1 * U); g.lineTo(cx - 5 * U, cy - r - 9 * U); g.lineTo(cx + 5 * U, cy - r - 9 * U); g.fill();
    const rel = wrapPi(view.bearing - p.heading), rd = Math.round(Math.abs(rel) / DEG); text(g, `${pad3(view.bearing)}°`, cx, cy - R * .765, 25 * U, { color: C.ivory, halo: 'rgba(0,0,0,.55)', ls: .05 });
    text(g, rd === 0 ? 'DEAD AHEAD' : rd === 180 ? 'DEAD ASTERN' : `${rd}° ${rel > 0 ? 'STARBOARD' : 'PORT'} OF THE BOW`, cx, cy - R * .69, 11.5 * U, { color: TONE.dim, halo: 'rgba(0,0,0,.55)', ls: .1 });
    text(g, `×${(1.5 * (view.zoom || 1)).toFixed(1).replace('.0', '')}`, cx + R * .74, cy - R * .36, 17 * U, { color: C.ivory, halo: 'rgba(0,0,0,.55)', ls: .05 });
    const a = firingAdvice(world); shade(g, cx, cy + R * .70 + 9 * U, U); text(g, a.text, cx, cy + R * .70, 21 * U, { color: TONE[a.tone], halo: 'rgba(0,0,0,.65)', ls: .08 }); text(g, a.sub, cx, cy + R * .70 + 21 * U, 12 * U, { color: TONE.dim, halo: 'rgba(0,0,0,.65)', ls: .1 });
    drawStopwatch(g, s, world, cx - R * .62, cy + R * .5, 19 * U, U);
    g.restore();
  }
  marks(g, world, view, W, H, f, U) { // carets over sighted ships, bracket on the locked one, lead mark
    const pr = view.project, p = world.player, id = p.tdc?.targetId, sc = view.mode === 'periscope', lim = sc ? H * SCOPE_R * .9 : 1e9, cx = W / 2, cy = H / 2;
    if (pr) for (const c of world.contacts) {
      if (c.source !== 'visual' && c.shipId !== id) continue; const sh = world.ships.find((q) => q.id === c.shipId); if (!sh || sh.state === 'sunk') continue; const hgt = sh.height || dims(sh.type).height, top = pr(sh.x, hgt, sh.z); if (!top || !top.visible) continue; const tx = top.x, ty = top.y, bot = pr(sh.x, 0, sh.z), by = bot.y, bx = bot.x; if (Math.hypot(bx - cx, by - cy) > lim) continue;
      const rg = Math.max(30, Math.hypot(sh.x - p.x, sh.z - p.z)), lk = c.shipId === id || c.id === id;
      if (!lk) { const col = contactColor(c, sh.isTarget); g.globalAlpha = .75; g.strokeStyle = 'rgba(0,0,0,.5)'; g.fillStyle = col; g.lineWidth = 1; g.beginPath(); g.moveTo(tx, ty - 5 * U); g.lineTo(tx - 4 * U, ty - 11 * U); g.lineTo(tx + 4 * U, ty - 11 * U); g.closePath(); g.fill(); g.stroke(); g.globalAlpha = 1; continue; }
      const L = sh.length || dims(sh.type).length, w = Math.max(15 * U, (Math.abs(Math.sin(sh.heading - view.bearing)) * L + 14) * f / rg / 2 + 6 * U), y0 = Math.min(ty - 7 * U, by - 20 * U), y1 = by + 9 * U, e = Math.min(9 * U, w * .5);
      this.line(g, '#ffe7a8', 1.4, () => { for (const [x, q] of [[bx - w, 1], [bx + w, -1]]) { g.moveTo(x + q * e, y0); g.lineTo(x, y0); g.lineTo(x, y0 + e); g.moveTo(x + q * e, y1); g.lineTo(x, y1); g.lineTo(x, y1 - e); } });
      text(g, `${(c.type ? dims(c.type).label : 'Unknown vessel').toUpperCase()}   ${Math.round(c.range / 50) * 50} M`, sc ? clamp(bx, cx - lim * .72, cx + lim * .72) : bx, y0 - 11 * U, 12.5 * U, { color: '#ffe7a8', halo: 'rgba(0,0,0,.6)', ls: .06 });
    }
    const c = targetContact(world), s = p.tdc?.solution; if (!c) return; const r = wrapPi(c.bearing - view.bearing), hx = Math.tan(clamp(r, -1.4, 1.4)) * f, edge = sc ? H * SCOPE_R * .86 : W * .30;
    if (Math.abs(r) > 1.4 || Math.abs(hx) > edge) { const q = Math.sign(r), x = cx + q * edge, y = cy - 30 * U; g.fillStyle = '#ffd27a'; g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x + q * 10 * U, y); g.lineTo(x - q * 3 * U, y - 8 * U); g.lineTo(x - q * 3 * U, y + 8 * U); g.closePath(); g.fill(); g.stroke(); text(g, `TARGET ${Math.round(Math.abs(r) / DEG)}°`, x - q * 10 * U, y, 13 * U, { align: q > 0 ? 'right' : 'left', color: '#ffd27a', halo: 'rgba(0,0,0,.6)', ls: .05 }); }
    if (s && Number.isFinite(s.bearing) && view.mode !== 'gun') { const q = wrapPi(s.bearing - view.bearing), x = cx + Math.tan(clamp(q, -1.4, 1.4)) * f; if (Math.abs(q) < 1.4 && Math.abs(x - cx) < edge) { const y = cy + Math.tan(view.pitch || 0) * f, col = s.ok === false ? '#ffb35c' : '#b9f5b0'; this.line(g, col, 1.3, () => { g.moveTo(x, y + 12 * U); g.lineTo(x, y + 34 * U); g.moveTo(x, y + 6 * U); g.lineTo(x + 5 * U, y + 12 * U); g.lineTo(x, y + 18 * U); g.lineTo(x - 5 * U, y + 12 * U); g.closePath(); }); text(g, 'AIM', x, y + 42 * U, 10.5 * U, { color: col, halo: 'rgba(0,0,0,.6)', ls: .1 }); } }
  }
  binoculars(g, W, H, f, U) {
    this.s.blit(this.s.layer('bino', 1, (q, w, h) => { q.fillStyle = '#020303'; q.fillRect(0, 0, w, h); q.globalCompositeOperation = 'destination-out'; const R = h * .56, o = Math.min(h * .34, w * .21); for (const x of [w / 2 - o, w / 2 + o]) { const k = q.createRadialGradient(x, h / 2, R * .72, x, h / 2, R); k.addColorStop(0, '#000'); k.addColorStop(.72, 'rgba(0,0,0,.82)'); k.addColorStop(.93, 'rgba(0,0,0,.35)'); k.addColorStop(1, 'rgba(0,0,0,0)'); q.fillStyle = k; q.beginPath(); q.arc(x, h / 2, R, 0, TAU); q.fill(); } }));
    const cx = W / 2, cy = H / 2; this.line(g, 'rgba(238,230,205,.6)', .9, () => { for (let i = -4; i <= 4; i++) { const x = cx + Math.tan(i * DEG) * f; if (Math.abs(x - cx) > H * .4) continue; g.moveTo(x, cy + 26 * U); g.lineTo(x, cy + (i % 2 ? 32 : 38) * U); } });
  }
  gun(g, view, W, H, f, U) { // the small open square is the barrel: it follows the sight, and the gun waits for it
    const cx = W / 2, cy = H / 2, ink = 'rgba(238,230,205,.85)'; this.line(g, ink, 1.3, () => { for (const r of [16, 52]) { g.moveTo(cx + r * U, cy); g.arc(cx, cy, r * U, 0, TAU); } for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; g.moveTo(cx + Math.cos(a) * 16 * U, cy + Math.sin(a) * 16 * U); g.lineTo(cx + Math.cos(a) * (i === 1 ? 52 : 78) * U, cy + Math.sin(a) * (i === 1 ? 52 : 78) * U); } });
    g.fillStyle = '#ff8a63'; g.beginPath(); g.arc(cx, cy, 1.8 * U, 0, TAU); g.fill(); const V = view.gunV || GUN_V; // hold the target on the mark of its range
    for (const r of [1000, 2000, 3000, 4000]) { const y = cy + Math.tan(.5 * Math.asin(clamp(G * r / (V * V), 0, 1))) * f; if (y > cy + H * .3) break; this.line(g, ink, 1.1, () => { g.moveTo(cx - (r % 2000 ? 7 : 11) * U, y); g.lineTo(cx + (r % 2000 ? 7 : 11) * U, y); }); if (y - (this._ly ?? -99) < 12 * U && r > 1000) continue; this._ly = y; text(g, r / 1000 + ' km', cx + 60 * U, y, 11 * U, { align: 'left', color: ink, halo: 'rgba(0,0,0,.55)' }); this.line(g, 'rgba(238,230,205,.4)', .7, () => { g.moveTo(cx + 14 * U, y); g.lineTo(cx + 56 * U, y); }); }
  }
  tape(g, world, bearing, W, U, own) {
    const w = Math.min(430 * U, W * .36), h = 40 * U, x = (W - w) / 2, y = 10 * U, s = this.s, p = world.player, span = 84 * DEG, k = w / span, cx = W / 2; s.blit(s.layer('tape', 1, (q, a, b) => plate(q, 0, 0, a, b, 4), w, h), x, y); g.save(); g.beginPath(); g.rect(x + 4, y + 2, w - 8, h - 4); g.clip(); const b0 = bearing / DEG;
    for (let d = Math.ceil((b0 - 45) / 5) * 5; d < b0 + 45; d += 5) { const X = cx + (d - b0) * DEG * k, big = d % 15 === 0; g.globalAlpha = 1 - Math.pow(Math.abs(X - cx) / (w / 2), 3) * .85; g.strokeStyle = C.ivory; g.lineWidth = big ? 1.4 : .8; g.beginPath(); g.moveTo(X, y + h - 3 * U); g.lineTo(X, y + h - (big ? 11 : 7) * U); g.stroke(); if (big) { const n = ((d % 360) + 360) % 360, q = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[n]; text(g, q || String(n).padStart(3, '0'), X, y + h * .44, (q ? 16 : 13) * U, { color: q ? '#ffe2a0' : C.ivory }); } } g.globalAlpha = 1;
    const at = (b) => cx + wrapPi(b - bearing) * k; for (const c of world.contacts) { const X = at(c.bearing); if (Math.abs(X - cx) > w / 2) continue; const lk = c.shipId === p.tdc?.targetId; g.fillStyle = contactColor(c, lk); g.beginPath(); g.arc(X, y + 6 * U, (lk ? 3.6 : 2.6) * U, 0, TAU); g.fill(); }
    eachPlane(world, (q, d, b) => { const X = at(b); if (Math.abs(X - cx) < w / 2) planeMark(g, X, y + 9 * U, 0, U * .9, planeColor(q)); });
    if (p.orderedHeading != null) { const X = at(p.orderedHeading); g.fillStyle = C.brassHi; g.beginPath(); g.moveTo(X, y + h - 10 * U); g.lineTo(X - 6 * U, y + h); g.lineTo(X + 6 * U, y + h); g.fill(); }
    if (!own) { const X = at(p.heading); g.strokeStyle = '#ff7a55'; g.lineWidth = 2; g.beginPath(); g.moveTo(X, y); g.lineTo(X, y + h); g.stroke(); } g.restore();
    g.fillStyle = '#ffefc8'; g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = 1; g.beginPath(); g.moveTo(cx, y + h - 6 * U); g.lineTo(cx - 5 * U, y + h + 4 * U); g.lineTo(cx + 5 * U, y + h + 4 * U); g.closePath(); g.fill(); g.stroke(); void wrap2pi;
  }
}
