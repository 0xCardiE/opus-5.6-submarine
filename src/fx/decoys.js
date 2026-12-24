// A decoy in the water: a can (or a gulp of air from a tube) that fizzes for a minute. A dense white cloud stands where the boat was, a plume climbs from it,
// and after a time the sea above it seethes a little. No new meshes: it uses the shared particles and foam patches.
import { clamp, smoothstep } from '../core/math.js';
import { P } from './presets.js';
import { D } from './surface.js';
const R = Math.random, rr = (a, b) => a + (b - a) * R(), TAU = Math.PI * 2, POOL = 6, CLIMB = 2.6; // CLIMB m/s: how fast the front of the plume rises

export class DecoyFX {
  constructor(ps, dec, waves) { this.ps = ps; this.dec = dec; this.waves = waves; this.pool = Array.from({ length: POOL }, () => ({ on: false, id: -1 })); }
  /** the first gulp: air rushes out at the stern and rolls up */
  burst(q, air) {
    const ps = this.ps, n = air ? 60 : 34;
    for (let j = 0; j < n; j++) { const a = R() * TAU, e = Math.asin(rr(-1, 1)), c = Math.cos(e), v = rr(1.5, 6) * (air ? 1.4 : 1), big = j < n * 0.4, i = ps.spawn(big ? P.froth : P.bubs, q.x, q.y, q.z, Math.cos(a) * c * v, Math.sin(e) * v, Math.sin(a) * c * v, big ? rr(0.35, 0.7) : rr(0.5, 1.3), R() * 0.5); ps.buoy[i] *= rr(0.2, 1); ps.life[i] *= rr(0.8, 1.3); }
  }
  update(dt, w, uw, load) {
    const list = w.decoys, ps = this.ps; if (list) for (const d of list) if (!this.pool.some((q) => q.on && q.id === d.id)) {
      const q = this.pool.find((v) => !v.on) || this.pool[0]; Object.assign(q, { on: true, id: d.id, x: d.x, z: d.z, y: -d.depth, y0: -d.depth, t: d.t, life: d.life, air: d.kind === 'air', a: 0, b: 0, seed: R() * 40, oil: false }); if (uw && d.t < 2) this.burst(q, q.air);
    }
    for (const q of this.pool) {
      if (!q.on) continue; q.t += dt; q.y = Math.min(-3, q.y + 0.3 * dt); const up = -q.y0 / CLIMB, e = smoothstep(0, 3, q.t) * (1 - smoothstep(q.life * 0.7, q.life, q.t)); if (q.t > q.life + up + 12) { q.on = false; continue; }
      if (uw && e > 0) {
        const k = q.air ? 0.75 : 1; q.a += dt * 13 * e * k * load; q.b += dt * 44 * e * k * load;
        while (q.a > 1) { q.a -= 1; const a = R() * TAU, r = 3.4 * Math.sqrt(R()), i = ps.spawn(P.froth, q.x + Math.cos(a) * r, q.y + rr(-1.6, 1.8), q.z + Math.sin(a) * r, Math.cos(a) * 0.5, rr(-0.1, 0.5), Math.sin(a) * 0.5, rr(0.42, 0.85)); ps.buoy[i] *= rr(0.04, 0.22); ps.a[i] *= 0.72; ps.life[i] *= 1.15; } // the cloud hangs
        while (q.b > 1) { q.b -= 1; const h = R() * R() * Math.min(-q.y - 1, q.t * CLIMB, 34), s = 0.6 + h * 0.09, a = R() * TAU, r = s * Math.sqrt(R()) * 1.6, i = ps.spawn(P.bubs, q.x + Math.cos(a) * r + Math.sin(h * 0.21 + q.seed) * h * 0.05, q.y + h, q.z + Math.sin(a) * r + Math.cos(h * 0.17 + q.seed) * h * 0.05, rr(-0.4, 0.4), rr(0.8, 2.2), rr(-0.4, 0.4), rr(0.4, 1.15)); ps.buoy[i] *= rr(0.35, 0.8); ps.a[i] *= 1 - h * 0.012; } // the plume climbs
      }
      const s = q.t - up, top = smoothstep(0, 7, s) * (1 - smoothstep(q.life - 6, q.life + 10, s)) * clamp(1.15 - -q.y0 / 170, 0.25, 1); if (top < 0.01) continue; // the surface: a small patch that seethes
      for (let k = 0; k < 2; k++) this.dec.put(D.FOAM, q.x + Math.sin(q.seed + k * 2.6) * 2.4, q.z + Math.cos(q.seed * 1.3 + k * 2.6) * 2.4, 5.5 + 3 * k, 5 + 2.5 * k, q.seed, 1, 1, 1, 0.55 * top * (0.85 + 0.15 * Math.sin(q.t * 0.9 + k)), 2 + s * 0.05, q.seed + k * 3 + s * 0.05);
      if (!uw && R() < dt * 5 * top * load) { const x = q.x + rr(-3, 3), z = q.z + rr(-3, 3), i = ps.spawn(P.spray, x, this.waves.heightAt(x, z) + 0.1, z, rr(-0.3, 0.3), rr(0.4, 1.1), rr(-0.3, 0.3), rr(0.3, 0.6)); ps.a[i] = 0.25; }
      if (q.air && !q.oil && s > 2) { q.oil = true; this.dec.add(D.OIL, q.x, q.z, 1.5, 13, 110, 0.62, { fadeIn: 0.12 }); }
    }
  }
  reset() { for (const q of this.pool) q.on = false; }
}
