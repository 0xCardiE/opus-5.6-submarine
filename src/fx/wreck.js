// A ship that dies: ammunition that cooks off in a chain, air that bursts out of ports and hatches, white water along the hull, the last ring of foam,
// and the hull on its way down with a trail of air and debris. Events come from sim/breakup.js. Uses the pools and helpers of effects.js.
import { clamp, headingVec } from '../core/math.js';
import { K } from './particles.js';
import { D } from './surface.js';
import { P } from './presets.js';

const R = Math.random, rr = (a, b) => a + (b - a) * R(), TAU = Math.PI * 2;
const HOT = [[1, 0.5, 0.2], [1, 0.36, 0.14], [1, 0.82, 0.55]]; // burning rounds: tracer, dull red, white

export function createWreck(ctx, fx) {
  const { waves } = ctx, { ps, dec, props, threads, cargo, dims, onHull, recOf, load, camP, v } = fx;
  const rounds = Array.from({ length: 72 }, () => ({ on: false })), pops = Array.from({ length: 40 }, () => ({ on: false })), jets = Array.from({ length: 18 }, () => ({ on: false })), falls = Array.from({ length: 6 }, () => ({ on: false })); let ri = 0, pi = 0, ji = 0, fi = 0;
  // ---------- ammunition ----------
  function round(x, y, z, sp) { const r = rounds[ri = (ri + 1) % rounds.length], a = R() * TAU, e = Math.asin(rr(0.12, 0.97)), s = sp * rr(0.35, 1); r.on = true; r.x = x; r.y = y; r.z = z; r.vx = Math.cos(a) * Math.cos(e) * s; r.vy = Math.sin(e) * s; r.vz = Math.sin(a) * Math.cos(e) * s; r.t = 0; r.life = rr(0.5, 2.3); r.c = HOT[R() < 0.6 ? 0 : R() < 0.5 ? 1 : 2]; r.w = rr(0.6, 1.2); r.spin = R() < 0.25 ? rr(4, 11) : 0; }
  /** one burst of the chain; the last one is drawn by the big explosion itself and only adds its rounds here */
  function secondary({ ship, pos, size, last }) {
    const { x, y, z } = pos, q = load(), S = last ? 1 : size;
    for (let k = Math.round((last ? 34 : 4 + 18 * size) * (0.5 + 0.5 * q)); k > 0; k--) round(x + rr(-2, 2), y + 1, z + rr(-2, 2), last ? 130 : 50 + 90 * size);
    for (let k = last ? 14 : 3 + Math.round(9 * size); k > 0; k--) { const p = pops[pi = (pi + 1) % pops.length], a = R() * TAU, d = rr(1, 5 + 9 * S); p.on = true; p.t = -(last ? rr(1.5, 7) : rr(0.08, 1.6)); p.x = x + Math.cos(a) * d; p.y = y + rr(0, 3); p.z = z + Math.sin(a) * d; p.s = rr(0.4, 1); p.ship = ship; }
    if (last) return; const h = 4 + 10 * size; let i = ps.spawn(P.flash, x, y + 2, z, 0, 0, 0, 16 + 44 * size); ps.life[i] = 0.12 + 0.2 * size; ps.heat[i] = 8; i = ps.spawn(P.flash, x, y + 1.5, z, 0, 6, 0, 6 + 14 * size); ps.life[i] = 0.2; ps.heat[i] = 20;
    fx.flash(x, y + 4 + h * 0.5, z, 11 + 24 * size, 22 + 50 * size, 0.4 + size * 0.8, 1, 0.55, 0.24);
    for (let k = 0; k < (5 + 15 * size) * q; k++) { const a = R() * TAU, e = R(), sp = rr(4, 15) * (0.6 + size); i = ps.spawn(P.ball, x, y, z, Math.cos(a) * sp, e * sp * 1.6 + 3, Math.sin(a) * sp, rr(0.16, 0.3) * (0.6 + 1.5 * size)); ps.life[i] = rr(0.9, 1.9) * (0.7 + size); ps.cool[i] = 1.7; }
    for (let k = 0; k < (4 + 9 * size) * q; k++) { const a = R() * TAU, sp = rr(1, 6); i = ps.spawn(P.black, x, y + 1, z, Math.cos(a) * sp, rr(6, 15) * (0.6 + size), Math.sin(a) * sp, rr(0.2, 0.36) * (0.7 + size), 0.08 + R() * 0.4); ps.life[i] = rr(7, 13); ps.heat[i] = 0.9; ps.cool[i] = 1.7; ps.a[i] = 0.6; ps.normal(i, Math.cos(a) * 0.7, 0.3, Math.sin(a) * 0.7); }
    fx.sparks(x, y + 1, z, 20 + 60 * size, 20 + 26 * size, 0, 0, 0.6);
    const nT = 2 + Math.floor(R() * 2 + size); for (let k = 0; k < 4 + 12 * size; k++) { const far = k < nT, a = R() * TAU, h0 = rr(far ? 7 : 3, 9 + 14 * size), b = props.fling(x, y + 1, z, Math.cos(a) * h0, rr(far ? 15 : 9, 24 + 22 * size), Math.sin(a) * h0, rr(0.35, 0.9 + 1.4 * size), k % 3 ? 14 : 220, { float: k % 3 === 0, burn: far || k % 4 === 0 ? 1 : 0 }); if (far) threads.follow(b, 0.45 + 0.5 * size); } // 2 to 4 of them leave a thread of smoke
    if (size > 0.4) dec.add(D.RING, x, z, 5, 110 * size, 1.3, 0.4, { pow: 0.75, width: 0.2 });
  }
  // ---------- air out of the hull ----------
  /** the pressure of the water drives the air out through hatches and ports, first a jet, then white water where the opening went under */
  function vents(dt, s, r, d, L, B, near, prog, dist) {
    const e = Math.sin(Math.PI * clamp(prog * 0.85 + 0.12));
    if (dist < 5000 && R() < dt * (0.5 + 1.6 * e) * near) for (let n = 0; n < 5; n++) { // look for an opening that is close to the water now
        const hatch = R() < 0.4, side = R() < 0.5 ? -1 : 1, f = rr(-0.44, 0.44) * L, rt = hatch ? rr(-0.12, 0.12) * B : side * B * 0.49, up = d.freeboard + (hatch ? 1 : -rr(1.4, 3)); onHull(s, r, rt, up, f, v); const h = v.y - waves.heightAt(v.x, v.z); if (h < -1.2 || h > 3.2) continue;
        const j = jets[ji = (ji + 1) % jets.length], X = v.x, Y = v.y, Z = v.z; onHull(s, r, rt + (hatch ? 0 : side), up + (hatch ? 1 : 0.25), f, v); Object.assign(j, { on: true, s, r, rt, up, f, nx: v.x - X, ny: v.y - Y, nz: v.z - Z, t: 0, life: rr(1.1, 3.6), p: rr(0.45, 1) * Math.min(1.25, L / 110), acc: 0, hatch }); break; }
  }
  function runJets(dt) {
    for (const j of jets) {
      if (!j.on) continue; j.t += dt; if (j.t > j.life || j.s.state === 'sunk') { j.on = false; continue; } onHull(j.s, j.r, j.rt, j.up, j.f, v); const h = waves.heightAt(v.x, v.z), sub = h - v.y; if (sub > 9) { j.on = false; continue; }
      const u = j.t / j.life, E = Math.min(1, j.t * 6) * Math.pow(1 - u, 0.7) * (0.8 + 0.2 * Math.sin(j.t * 17 + j.f)) * j.p; j.acc += dt * (sub > 0.2 ? 26 : 62) * (0.4 + 0.6 * E) * load();
      while (j.acc > 1) { j.acc -= 1; if (sub > 0.2) { const i = ps.spawn(P.splashlet, v.x + rr(-3.4, 3.4), h, v.z + rr(-3.4, 3.4), rr(-1.2, 1.2), rr(2, 5.5) * (0.4 + E), rr(-1.2, 1.2), rr(0.5, 1.2) * j.p); ps.life[i] = rr(0.6, 1.1); ps.a[i] = 0.5; ps.axis(i, rr(-0.3, 0.3), 1, rr(-0.3, 0.3), 2.2); continue; }
        const sp = rr(7, 19) * E, up = Math.max(j.ny, j.hatch ? 0.4 : -0.1), kd = R(), i = ps.spawn(j.hatch && kd < 0.22 ? P.steam : kd < 0.66 ? P.splashlet : P.vent, v.x, v.y, v.z, j.nx * sp + rr(-1.2, 1.2), up * sp + rr(0.2, 1.8), j.nz * sp + rr(-1.2, 1.2), rr(0.4, 0.8) * j.p); if (ps.life[i] < 3) { ps.life[i] = rr(0.5, 1.1); ps.a[i] = kd < 0.66 ? 0.42 : 0.16; } else { ps.life[i] = rr(2.6, 5); ps.a[i] = 0.07; ps.s1[i] *= 0.5; } ps.axis(i, j.nx + rr(-0.1, 0.1), up + rr(-0.1, 0.1), j.nz + rr(-0.1, 0.1), sp * 0.19); }
    }
  }
  /** where the sea cuts the plates it boils. The cut is found on the hull itself, so it is right for any list and trim */
  function waterline(dt, s, r, d, L, B, near, e) {
    r.boil = (r.boil || 0) + dt * 46 * e * near; let n = Math.min(12, Math.floor(r.boil)); r.boil -= Math.floor(r.boil);
    for (; n > 0; n--) { const f = rr(-0.49, 0.49) * L, side = R() < 0.5 ? -1 : 1, w = B * 0.5 * (1 - Math.abs(f / L * 2) ** 5 * 0.7); onHull(s, r, side * w * 0.9, -d.draft, f, v); const x0 = v.x, y0 = v.y, z0 = v.z; onHull(s, r, side * w, d.freeboard, f, v); const h = waves.heightAt(v.x, v.z); if ((y0 - h) * (v.y - h) > 0) continue; const t = (h - y0) / (v.y - y0 || 1), x = x0 + (v.x - x0) * t, z = z0 + (v.z - z0) * t, ox = x - s.x, oz = z - s.z, l = Math.hypot(ox, oz) || 1;
      const kd = R(); if (kd < 0.8) { const i = ps.spawn(kd < 0.52 ? P.splashlet : P.spray, x, h + 0.2, z, ox / l * rr(0.5, 2.6), rr(1.2, 4.8) * (0.5 + e), oz / l * rr(0.5, 2.6), rr(0.5, 1.2)); if (kd < 0.52) { ps.life[i] = rr(0.6, 1.2); ps.a[i] = 0.5; ps.axis(i, ox / l * 0.5, 1, oz / l * 0.5, 2); } else { ps.a[i] = 0.16; ps.axis(i, ox / l * 0.3, 1, oz / l * 0.3, rr(0.4, 1.2)); } } else { const i = ps.spawn(P.surge, x, h + 0.5, z, ox / l * rr(0.5, 2), rr(0.4, 1.6), oz / l * rr(0.5, 2), rr(0.2, 0.42)); ps.life[i] = rr(2, 4); ps.a[i] = 0.09; }
      if (R() < 0.13) dec.add(D.FOAM, x + ox / l, z + oz / l, rr(2, 4), rr(6, 11), rr(9, 18), 0.7, { pow: 0.5, fadeIn: 0.05 }); }
  }
  /** below the surface the air leaves the hull at 3 to 5 leaks: veils of fine froth that rise in a column, swarms of very small bubbles, now and then a large one that wobbles */
  function leaks(dt, s, r, d, L, B, k, rise) {
    const n = 3 + Math.floor(R() * 3), q = r.leaks || (r.leaks = Array.from({ length: n }, (_, i) => ({ f: -0.43 + 0.86 * (i + rr(0.2, 0.8)) / n, rt: rr(-0.4, 0.4), up: rr(0.3, 1.1), k: rr(0.4, 1), w: rr(0.35, 0.9), ph: R() * TAU, t: 0, a: 0, b: 0, c: 0 })));
    for (const o of q) {
      o.t += dt; onHull(s, r, o.rt * B, o.up * d.freeboard, o.f * L, v); if (v.y > -1.5 || v.y < -230) continue; const X = v.x, Y = v.y, Z = v.z, e = k * o.k * (0.45 + 0.75 * Math.max(0, Math.sin(o.t * o.w + o.ph)) ** 2), top = Math.min(rise, -Y - 1), at = () => (R() < 0.4 ? Y + R() * top : Y); // some start higher, else the column ends where the ship was
      for (o.a += dt * 3.4 * e; o.a > 1; o.a--) { const i = ps.spawn(P.plume, X + rr(-1.2, 1.2), at(), Z + rr(-1.2, 1.2), rr(-0.4, 0.4), rr(1.4, 3), rr(-0.4, 0.4), rr(0.7, 1.5)); ps.a[i] *= rr(0.5, 1.1); ps.axis(i, rr(-0.16, 0.16), 1, rr(-0.16, 0.16), rr(3, 6)); }
      for (o.b += dt * 5.5 * e; o.b > 1; o.b--) { const i = ps.spawn(P.fizz, X + rr(-1.8, 1.8), at(), Z + rr(-1.8, 1.8), rr(-0.7, 0.7), rr(1, 3.4), rr(-0.7, 0.7), 0.35 + 1.9 * R() ** 3); ps.a[i] *= rr(0.4, 1.2); ps.axis(i, rr(-0.3, 0.3), 1, rr(-0.3, 0.3), rr(0.3, 1.3)); }
      for (o.c += dt * 0.55 * e; o.c > 1; o.c--) { const i = ps.spawn(P.bubs, X, Y, Z, rr(-1.6, 1.6), rr(3, 5), rr(-1.6, 1.6), rr(1.2, 2.4)); ps.life[i] = rr(4, 7); ps.vr[i] = rr(-1.4, 1.4); ps.axis(i, rr(-1, 1), 0.25, rr(-1, 1), rr(0.2, 0.7)); }
    }
  }
  /** one step for a ship that is going down; called from the loop over the ships */
  function sinking(dt, s, r, d, L, B, dist, uw) {
    const prog = s.sink?.progress || 0, near = clamp(1.3 - dist / 3500, 0.3, 1) * load(), e = Math.sin(Math.PI * clamp(prog * 0.9 + 0.08)); if (s.sink?.hold > s.sink?.t) return e;
    vents(dt, s, r, d, L, B, near, prog, dist); waterline(dt, s, r, d, L, B, near, e);
    if (uw) leaks(dt, s, r, d, L, B, near, 5); if (uw && prog > 0.5 && R() < dt * 0.5) burst(s, r, d, L, B, 0.6); return e;
  }
  /** a bulkhead or a hatch gives way below the surface: one large bubble, rust, and things that were inside */
  function burst(s, r, d, L, B, S, spill = R() < 0.35) {
    const f = rr(-0.42, 0.42) * L, side = R() < 0.5 ? -1 : 1; onHull(s, r, side * B * 0.4, rr(0, d.freeboard), f, v); if (v.y > -3) return; const X = v.x, Y = v.y, Z = v.z;
    for (let k = 0; k < 22 * S; k++) { const i = ps.spawn(k % 3 ? P.bubs : P.froth, X + rr(-2, 2), Y + rr(-1, 1), Z + rr(-2, 2), rr(-2.4, 2.4), rr(1, 5), rr(-2.4, 2.4), (k % 3 ? rr(0.6, 1.5) : rr(0.35, 0.8)) * (0.6 + 0.5 * S), R() * 0.7); ps.life[i] = rr(4, 9); }
    for (let k = 0; k < 6 * S; k++) ps.spawn(P.rust, X + rr(-2, 2), Y, Z + rr(-2, 2), rr(-1.5, 1.5), rr(-1, 1), rr(-1.5, 1.5), rr(1.5, 3.4)); if (spill) cargo.spill(X, Y, Z, 1 + Math.floor(R() * 2));
  }
  // ---------- the last moment ----------
  function gone(ship) {
    const L = ship.length || 100, d = dims(ship), B = ship.beam || d.beam, h = headingVec(ship.heading), small = ship.type === 'patrol', war = small || ship.type === 'battleship' || ship.type === 'destroyer' || ship.type === 'corvette' || ship.type === 'carrier', q = load();
    const g = falls[fi = (fi + 1) % falls.length]; Object.assign(g, { on: !small, t: 0, s: ship, L, B, next: rr(1.5, 3) });
    const n = small ? 6 : 13; for (let k = 0; k < n; k++) { const a = k / n * TAU + R() * 0.3, f = Math.cos(a) * L * 0.4, o = Math.sin(a) * (B * 0.8 + L * 0.06); dec.add(D.FOAM, ship.x + h.x * f - h.z * o, ship.z + h.z * f + h.x * o, L * 0.035 + 2, L * 0.085 + 5, rr(26, 48), 0.85, { pow: 0.35, fadeIn: 0.02, delay: R() * 1.2 }); } // the ring that is left on the water
    for (let k = 0; k < (small ? 14 : 70) * q; k++) { const a = R() * TAU, f = Math.cos(a) * L * 0.36, o = Math.sin(a) * (B * 0.7 + 3), i = ps.spawn(P.surge, ship.x + h.x * f - h.z * o, 0.8, ship.z + h.z * f + h.x * o, (h.x * Math.cos(a) - h.z * Math.sin(a)) * rr(3, 8), rr(0.4, 2.4), (h.z * Math.cos(a) + h.x * Math.sin(a)) * rr(3, 8), rr(0.25, 0.5), R() * 0.8); ps.life[i] = rr(2, 4.5); ps.a[i] = 0.13; ps.axis(i, h.x * Math.cos(a) - h.z * Math.sin(a), 0.25, h.z * Math.cos(a) + h.x * Math.sin(a), 2.2); }
    const load0 = ship.deck?.find((c) => c.kind === 'timber' || c.kind === 'props')?.kind, wood = load0 === 'props' ? 'log' : 'baulk', k = small ? 0.2 : Math.min(1.3, L / 115);
    cargo.rise(ship, wood, Math.round((load0 ? 44 : war ? 7 : 14) * k), L, B, 26); cargo.rise(ship, 'crate', Math.round((war ? 3 : 6) * k), L, B, 30); cargo.rise(ship, 'drum', Math.round((ship.type === 'tanker' ? 14 : 5) * k), L, B, 24);
    dec.add(D.OIL, ship.x, ship.z, L * 0.2, L * 1.15, 540, 1, { fadeIn: 0.12, width: 1 }); // thin film, far wider than the black oil
  }
  function runFalls(dt, uw) { // seen from below: the hull goes down in the haze with a trail behind it
    for (const g of falls) {
      if (!g.on) continue; g.t += dt; if (g.t > 45) { g.on = false; continue; } if (!uw) continue; const r = recOf(g.s), d = dims(g.s); fx.poseShip(g.s, r); leaks(dt, g.s, r, d, g.L, g.B, 1.25 * Math.pow(1 - g.t / 47, 0.6) * load(), 4 + g.t * 1.6);
      if (g.t > g.next) { g.next = g.t + rr(1.6, 5); burst(g.s, r, d, g.L, g.B, rr(0.6, 1.3)); }
    }
  }
  function groan({ ship, pos, kind }) {
    if (!fx.under()) return; if (kind === 'bottom') { const h = headingVec(ship.heading), L = ship.length; for (let k = 0; k < 40 * load(); k++) { const f = rr(-0.5, 0.5) * L; ps.spawn(P.silt, pos.x + h.x * f + rr(-9, 9), pos.y + rr(0, 4), pos.z + h.z * f + rr(-9, 9), rr(-3, 3), rr(0.3, 2.6), rr(-3, 3), rr(0.8, 1.6), R()); } }
    else if (kind !== 'groan' && ship.sink) burst(ship, recOf(ship), dims(ship), ship.length, ship.beam, kind === 'collapse' ? 1.7 : 1, kind === 'collapse');
  }
  function update(dt, uw) {
    for (const r of rounds) { if (!r.on) continue; r.t += dt; if (r.t > r.life) { r.on = false; continue; } const k = Math.exp(-0.55 * dt); r.vx *= k; r.vz *= k; r.vy = r.vy * k - 9.81 * dt; if (r.spin) { const a = Math.sin(r.t * r.spin) * 26 * dt; r.vx += a; r.vz -= a; } r.x += r.vx * dt; r.y += r.vy * dt; r.z += r.vz * dt; if (r.y < 0.2) { r.on = false; const i = ps.spawn(P.splashlet, r.x, 0, r.z, 0, rr(3, 6), 0, 0.9); ps.axis(i, 0, 1, 0, 2); continue; }
      const sp = Math.hypot(r.vx, r.vy, r.vz) || 1, l = Math.min(4.5, sp * 0.035), d = Math.hypot(r.x - camP.x, r.y - camP.y, r.z - camP.z), w = Math.max(0.07, d * 0.0009) * r.w, a = clamp((r.life - r.t) * 4), c = r.c; ps.now(K.STREAK, r.x - r.vx / sp * l, r.y - r.vy / sp * l, r.z - r.vz / sp * l, w, c[0], c[1], c[2], a, 7, r.vx / sp * l, r.vy / sp * l, r.vz / sp * l, 0); ps.now(K.GLOW, r.x, r.y, r.z, w * 7, c[0], c[1], c[2], a, 0.8); }
    for (const p of pops) { if (!p.on) continue; const was = p.t; p.t += dt; if (was >= 0 || p.t < 0) continue; p.on = false; if (p.y + (p.ship?.sink?.y || 0) < 0.5) continue; const i = ps.spawn(P.flash, p.x, p.y, p.z, 0, 0, 0, 1.4 + 2.4 * p.s); ps.life[i] = 0.08 + 0.08 * p.s; ps.heat[i] = 10; fx.sparks(p.x, p.y, p.z, 7, 14, 0, 0, 0.6, 0.8); fx.flash(p.x, p.y + 2, p.z, 7 * p.s, 16, 0.16); if (R() < 0.6) round(p.x, p.y, p.z, 70); }
    runJets(dt); runFalls(dt, uw);
  }
  return { secondary, sinking, gone, groan, update, reset() { for (const L of [rounds, pops, jets, falls]) for (const o of L) o.on = false; } };
}
