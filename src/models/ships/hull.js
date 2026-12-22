// Lofted hull. A hull is a surface P(u, y): u 0..1 bow -> stern, y = height. Half-breadths come from a waterline curve, a deck curve,
// superelliptic underwater sections, flare above water, and stem / stern profiles given as offsets by height.
import { clamp, lerp, smoothstep } from '../../core/math.js';
import { ID, WS } from './kit.js';
/** plan curve: rises over the first a of the length and falls over the last b. n = fullness, m = roundness (2 = elliptical end) */
export const ends = (a, n, m, b, n2, m2) => (u) => { const p = clamp(u / a), q = clamp((1 - u) / b); return Math.pow(1 - Math.pow(1 - p, n), 1 / m) * Math.pow(1 - Math.pow(1 - q, n2), 1 / m2); };
export class Hull {
  /** s: { L, B, T, sheer(f), stem(y), stern(y) (metres cut from each end), wl(u), dk(u), p(u), flare, keel(u) (y of the bottom), bulge(u,y) } */
  constructor(s) {
    Object.assign(this, { flare: 1.5, bulge: null, p: (u) => lerp(1.5, 5, Math.min(smoothstep(0, 0.3, u), smoothstep(1, 0.72, u))), keel: (u) => -s.T * (1 - 0.75 * smoothstep(0.86, 1, u)) }, s);
    this.wS = 0.24; this.wE = 0.2;
  }
  f(u, y) { const L = this.L, a = u < this.wS ? (1 - u / this.wS) ** 2 : 0, b = u > 1 - this.wE ? (1 - (1 - u) / this.wE) ** 2 : 0; return L / 2 - L * u - (a ? this.stem(y) * a : 0) + (b ? this.stern(y) * b : 0); }
  u(f, y) { let a = 0, b = 1; for (let i = 0; i < 26; i++) { const m = (a + b) / 2; if (this.f(m, y) > f) a = m; else b = m; } return (a + b) / 2; }
  b(u, y) {
    const w = this.wl(u) * this.B / 2, yk = this.keel(u); let r;
    if (y <= 0) { const h = clamp((y - yk) / -yk), p = this.p(u); r = w * Math.pow(1 - Math.pow(1 - h, p), 1 / p); }
    else { const h = y / this.sheerU(u), d = this.dk(u) * this.B / 2; r = w + (d - w) * (h <= 1 ? Math.pow(h, this.flare) : 1 + (h - 1) * this.flare * 0.7); }
    return this.bulge ? r + this.bulge(u, y) : r;
  }
  sheerU(u) { return this.sheer(this.L / 2 - this.L * u); }
  dy(f) { return this.sheer(f); }
  hb(f, y = this.sheer(f)) { return this.b(this.u(f, y), y); }
  us(u0, u1, n) { const o = [u0]; for (let i = 1; i < n; i++) { const t = i / n, u = lerp(t, 0.5 - 0.5 * Math.cos(Math.PI * t), 0.82); if (u > u0 + 1e-3 && u < u1 - 1e-3) o.push(u); } o.push(u1); return o; }
  nrm(u, y) {
    const e = 0.0015, u0 = clamp(u - e, 0.0002, 0.9998), u1 = clamp(u + e, 0.0002, 0.9998), yk = this.keel(u), dy = 0.04, ya = Math.max(y - dy, yk + 0.001), yb = Math.max(y + dy, ya + 0.02);
    const uc = clamp(u, 0.0004, 0.9996), bu = (this.b(u1, y) - this.b(u0, y)) / (u1 - u0), fu = (this.f(u1, y) - this.f(u0, y)) / (u1 - u0), by = (this.b(uc, yb) - this.b(uc, ya)) / (yb - ya), fy = (this.f(uc, yb) - this.f(uc, ya)) / (yb - ya);
    const nx = -fu, ny = fu * by - bu * fy, nf = bu, l = Math.hypot(nx, ny, nf) || 1; return [nx / l, ny / l, nf / l];
  }
  /** side plating between two height curves, both sides. rows: list of 0..1 fractions */
  side(k, U, lo, hi, rows, o = {}) {
    const off = o.off || 0, flip = o.flip ? -1 : 1;
    k.both((s) => { let prev = null;
      for (const u of U) { const y0 = lo(u), y1 = hi(u), col = rows.map((t) => { const y = lerp(y0, y1, t), n = this.nrm(u, y), b = Math.max(0, this.b(u, y) - off); return k.vert(s * b, y, this.f(u, y), flip * s * n[0], flip * n[1], flip * n[2], (o.edge ? o.edge(u) : this.sheerU(u)) - y, y); });
        if (prev) for (let i = 0; i + 1 < col.length; i++) k.quad(prev[i], col[i], col[i + 1], prev[i + 1]); prev = col; } });
  }
  deck(k, U, y, o = {}) {
    const N = k.q ? 6 : 2, cam = o.camber ?? 0.15, inset = o.inset || 0; let prev = null;
    for (const u of U) { const Y = y(u), b = Math.max(0, this.b(u, Y) - inset), f = this.f(u, Y), row = []; for (let i = 0; i <= N; i++) { const t = i / N * 2 - 1; row.push(k.vert(t * b, Y + cam * (1 - t * t), f, t * cam * 0.1, o.down ? -1 : 1, 0)); } if (prev) for (let i = 0; i < N; i++) k.quad(prev[i], row[i], row[i + 1], prev[i + 1]); prev = row; }
  }
  /** transverse bulkhead across the hull at f, dir +1 faces forward */
  bulkhead(k, f, y0, y1, dir, st = WS.PORTS) { const sv = [k.id, k.st]; if (k.id === ID.HULL) k.set(ID.WALL, null, st); const n = 4, h = y1 - y0; let p = null; for (let i = 0; i <= n; i++) { const y = lerp(y0, y1, i / n), b = this.hb(f, y), v = [k.vert(-b, y, f, 0, 0, dir, y - y0, h), k.vert(b, y, f, 0, 0, dir, y - y0, h)]; if (p) k.quad(p[0], p[1], v[1], v[0]); p = v; } [k.id, k.st] = sv; }
  /** main body: bottom, topsides, weather deck, hidden interior decks and bulkheads (seen through holes and at a break) */
  body(k, { nu = 64, deckId = ID.STEELDECK, deckCol, ports = 0, interior = 2 } = {}) {
    const U = this.us(0, 1, k.q ? nu : Math.round(nu * 0.5)), col = k.col; k.set(ID.HULL, col, ports);
    const nb = k.q ? 9 : 5, na = k.q ? 7 : 4, rb = []; for (let i = 0; i <= nb; i++) rb.push((i / nb) ** 2); const ra = []; for (let i = 0; i <= na; i++) ra.push(i / na);
    this.side(k, U, (u) => this.keel(u), () => 0, rb); this.side(k, U, () => 0, (u) => this.sheerU(u), ra);
    k.set(deckId, deckCol || col); this.deck(k, U, (u) => this.sheerU(u));
    if (k.q && interior) { k.set(ID.INTERIOR, [0.05, 0.045, 0.04]); const ui = this.us(0.05, 0.95, 24);
      for (let i = 0; i < interior; i++) { const t = (i + 0.4) / interior, y = lerp(-this.T * 0.75, this.sheer(0) - 1.2, t); this.deck(k, ui, () => y, { inset: 0.25, camber: 0 }); }
      for (let i = 1; i < 10; i++) { const f = this.L * (0.5 - i / 10); const y0 = -this.T * 0.9, y1 = this.sheer(f) - 0.3; const o = []; for (let j = 0; j <= 6; j++) { const y = lerp(y0, y1, j / 6), b = Math.max(0.05, this.hb(f, y) - 0.25); o.push([k.vert(-b, y, f, 0, 0, 1), k.vert(b, y, f, 0, 0, 1)]); } for (let j = 0; j < 6; j++) k.quad(o[j][0], o[j][1], o[j + 1][1], o[j + 1][0]); } }
    k.set(ID.HULL, col); return this;
  }
  /** raised part of the hull (forecastle, bridge island, poop) between f0 (forward) and f1 (aft) */
  raise(k, f0, f1, h, { deckId = ID.STEELDECK, deckCol, nu = 64, base = (f) => this.sheer(f), ports = 0, fwdSt = WS.PORTS, aftSt = WS.PORTS } = {}) {
    const col = k.col, H = typeof h === 'function' ? h : () => h, lo = (u) => base(this.L / 2 - this.L * u), hi = (u) => lo(u) + H(this.L / 2 - this.L * u);
    const u0 = f0 >= this.L / 2 ? 0 : this.u(f0, base(f0)), u1 = f1 <= -this.L / 2 ? 1 : this.u(f1, base(f1)), U = this.us(u0, u1, k.q ? nu : Math.round(nu * 0.5));
    k.set(ID.HULL, col, ports); this.side(k, U, lo, hi, k.q ? [0, 0.35, 0.7, 1] : [0, 1], { edge: hi });
    if (u0 > 0) this.bulkhead(k, f0, base(f0) - 0.2, base(f0) + H(f0), 1, fwdSt); if (u1 < 1) this.bulkhead(k, f1, base(f1) - 0.2, base(f1) + H(f1), -1, aftSt);
    k.set(deckId, deckCol || col); this.deck(k, U, hi); k.set(ID.HULL, col); return (f) => base(f) + H(f);
  }
  bulwark(k, f0, f1, h = 1.1, base = (f) => this.sheer(f)) {
    const lo = (u) => base(this.L / 2 - this.L * u), hi = (u) => lo(u) + h, u0 = f0 >= this.L / 2 ? 0 : this.u(f0, base(f0)), u1 = f1 <= -this.L / 2 ? 1 : this.u(f1, base(f1)), U = this.us(u0, u1, k.q ? 64 : 32);
    k.set(ID.HULL, k.col); this.side(k, U, lo, hi, [0, 1], { edge: hi }); k.st = 9; this.side(k, U, lo, hi, [0, 1], { edge: hi, off: 0.14, flip: true }); k.st = 0;
    k.both((s) => { let p = null; for (const u of U) { const y = hi(u), b = this.b(u, y), f = this.f(u, y), v = [k.vert(s * b, y, f, 0, 1, 0), k.vert(s * Math.max(0, b - 0.14), y, f, 0, 1, 0)]; if (p) k.quad(p[0], v[0], v[1], p[1]); p = v; } });
  }
  /** narrow raised band along the side (degaussing cable, rubbing strake) */
  band(k, f0, f1, y0, y1, off = 0.12) { const U = this.us(this.u(f0, y0), this.u(f1, y0), k.q ? 48 : 20); k.set(ID.HULL, k.col); this.side(k, U, () => y0, () => y1, [0, 1], { off: -off }); }
  /** guard rails along the deck edge */
  rail(k, f0, f1, base = (f) => this.sheer(f), step = 2, inset = 0.12) {
    const n = Math.max(2, Math.round(Math.abs(f0 - f1) / (k.q ? 5 : 12))); k.both((s) => { const P = []; for (let i = 0; i <= n; i++) { const f = lerp(f0, f1, i / n), y = base(f); P.push([s * Math.max(0.05, this.hb(f, y) - inset), y, f]); } k.rail(P, 1.05, step); });
  }
}
