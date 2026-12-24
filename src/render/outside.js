// The outside camera: a calm orbit around the boat, its screws, a running torpedo or a ship that sinks.
// Idea and framing from the owner's other game (0xCardiE/submarine, view.ts). It never stays in the waterline, in a hull or in the sea bed.
import * as THREE from 'three';
import { clamp, damp, smoothstep, wrapPi, wrap2pi } from '../core/math.js';
import { UNDER_FOG } from '../core/env.js';

const CLEAR = [0.03, 0.0105, 0.0088, 0.021];   // clear water for the outside view: extinction rgb per metre, loss of light with depth
const MARGIN = 1.3, FAR = 420, ORDER = ['boat', 'stern', 'torpedo', 'ship'];
export const OUTSIDE_FOV = 50;
export class OutsideCamera {
  constructor(ctx) {
    this.ctx = ctx; this.info = { target: 'boat', under: false, name: '' }; this.az = 0; this.el = 0; this.zoom = 1; this.azT = this.elT = 0; this.zoomT = 1; this.base = 0; this.dist = 60; this.y = 5; this.above = true; this.idle = 0; this.hold = 0; this.id = null; this.hitName = '';
    this.f = new THREE.Vector3(); this.off = new THREE.Vector3(); this.pos = new THREE.Vector3(); this.last = new THREE.Vector3(); this.v = new THREE.Vector3(); this.cut = false; this.fresh = true;
  }
  /** the eye adapts: dim water is shown brighter */
  static exposure(env, depth) { const s = env.uniforms.uWaterScatter.value, L = (0.2 * s.x + 0.6 * s.y + 0.2 * s.z) * env.exposure; return clamp(0.115 / Math.max(L, 1e-4), 1.2, 9) * (1 + 0.9 * smoothstep(20, 110, depth)); }
  static fog(env, on) { env.uniforms.uUnderFog.value.fromArray(on ? CLEAR : UNDER_FOG); }
  enter(world) { this.info.target = 'boat'; this.id = null; this.hold = 0; this.fresh = true; this.frame(world); }
  /** default framing of the present target */
  frame(world) {
    const t = this.info.target, d = world.player.depth; this.zoomT = 1; this.idle = 0;
    if (t === 'boat') { this.above = d < 4 || (d < 17 && world.player.scope > 0.3); this.azT = 2.45; this.elT = this.above ? 0.13 : 0.1; }
    else if (t === 'stern') { this.above = false; this.azT = 2.52; this.elT = 0.02; } else if (t === 'torpedo') { this.above = false; this.azT = 0.6; this.elT = 0.12; } else { this.azT = 2.2; this.elT = 0.12; this.above = true; }
    if (this.fresh) { this.az = this.azT; this.el = this.elT; this.zoom = 1; }
  }
  torpedo(world) { let best = null; for (const t of world.torpedoes || []) if (t.alive !== false && (this.id === t.id || !best || (best.id !== this.id && (t.run || 0) < (best.run || 0)))) best = t; return best; }
  wreck(world, models) { let best = null, bd = 1e12; const p = world.player; for (const s of world.ships) { if (!s.sink || !models.get(s.id)?.group.visible) continue; const d = (s.x - p.x) ** 2 + (s.z - p.z) ** 2 - (this.id === s.id ? 1e9 : 0); if (d < bd) { bd = d; best = s; } } return best; }
  next(world, models) {
    let i = ORDER.indexOf(this.info.target); for (let k = 0; k < 4; k++) { i = (i + 1) % 4; const t = ORDER[i]; this.id = null; if (t === 'torpedo' && !this.torpedo(world)) continue; if (t === 'ship' && !this.wreck(world, models)) continue; this.go(t, world); return; }
  }
  go(t, world) { this.info.target = t; this.hold = 0; if (t === 'boat' || t === 'stern') this.id = null; this.moved = true; this.frame(world); }
  look(dx, dy, wheel) { if (Math.abs(dx) + Math.abs(dy) > 1e-4 || wheel) this.idle = 0; this.azT += dx; this.elT = clamp(this.elT - dy, -0.85, 1.25); if (wheel) this.zoomT = clamp(this.zoomT * Math.exp(wheel * 0.13), 0.42, 2.6); }
  recentre(world) { this.frame(world); }

  /** moves cam; returns true when it was a cut (the caller fades in from black) */
  update(dt, world, sub, models, cam, terrain) {
    const p = world.player, I = this.info, w = this.ctx.waves, S = sub.group, half = sub.layout.length / 2; let heading = p.heading, want = 62, above = false, allowUnder = true, len = 0;
    if (I.target === 'torpedo' && !this.hold) { const t = this.torpedo(world); if (!t || (this.id !== null && t.id !== this.id)) { // it hit something or its run ended
      let near = null; for (const s of world.ships) if (Math.hypot(s.x - this.last.x, s.z - this.last.z) < s.length * 0.7 && (s.sink || s.damage?.length)) near = s; this.hold = near ? 5.5 : world.dudT !== undefined && world.t - world.dudT < 0.5 ? 5 : 1.6; this.hitName = near ? near.name || 'Hit' : ''; if (near) { this.above = true; this.elT = 0.16; } } else { this.id = t.id; this.last.set(t.x, -Math.max(0.6, t.depth), t.z); heading = this.th = t.heading; want = 9.5; I.name = t.run ? `Torpedo, ${Math.round(t.run / 10) * 10} m` : 'Torpedo'; } }
    const f = this.v;
    if (I.target === 'torpedo') { f.copy(this.last); heading = this.th ?? heading; if (this.hold) { want = this.hitName ? 120 : 16; above = !!this.hitName; if (above) f.y = 4; I.name = this.hitName || (world.t - (world.dudT ?? -99) < 6 ? 'A dud' : 'The torpedo run ends'); if ((this.hold -= dt) <= 0) { this.go('boat', world); } } }
    if (I.target === 'ship') { const s = this.wreck(world, models), m = s && models.get(s.id); if (!m) this.go('boat', world); else { if (this.id !== s.id) { this.id = s.id; this.moved = true; } f.copy(m.group.position); f.y = clamp(f.y + 6, -600, 8); heading = s.heading; len = s.length; above = m.group.position.y > -22; want = above ? len * 0.95 + 55 : 30 + len * 0.12; if (!above && this.wasUp) this.azT = 1.85; this.wasUp = above; I.name = s.name ? `${s.name} sinks` : 'A ship sinks'; } }
    if (I.target === 'stern') { f.set(0, -2.6, half * 0.84).applyMatrix4(S.matrixWorld); want = 14; above = p.depth < 3; I.name = 'The screws'; }
    if (I.target === 'boat') { above = p.depth < 4 || (p.depth < 17 && p.scope > 0.3); f.copy(S.position); heading = p.heading; const low = smoothstep(4, 10, p.depth); if (this.above && above) { f.y = f.y * (1 - low) + 1.6; want = 54 - 37 * low; } else f.y += 2.1 * low - 1.5; I.name = 'Your boat'; }
    // which side of the surface
    this.idle += dt; if (this.idle > 7) this.azT += dt * 0.012 * smoothstep(7, 12, this.idle); const e = this.fresh ? 1e3 : dt;
    if (this.fresh) this.base = heading; else this.base = wrap2pi(this.base + wrapPi(heading - this.base) * (1 - Math.exp(-dt * 0.9)));
    this.az = damp(this.az, this.azT, 9, e); this.el = damp(this.el, this.elT, 9, e); this.zoom = damp(this.zoom, this.zoomT, 7, e); this.dist = damp(this.dist, want, 2.6, e);
    if (this.moved || this.fresh) { if (this.fresh || f.distanceTo(this.f) > FAR) { this.off.set(0, 0, 0); this.cut = true; this.dist = want; this.base = heading; this.az = this.azT; this.el = this.elT; } else this.off.copy(this.f).sub(f); } else if (Math.abs(f.y - this.f.y + this.off.y) > 1.5) this.off.y = this.f.y - f.y; // the aim point jumps when we cross the surface: glide
    this.moved = false; this.off.multiplyScalar(Math.exp(-dt * 2.4)); this.f.copy(f).add(this.off);
    const D = this.dist * this.zoom, a = this.base + this.az, ce = Math.cos(this.el), c = this.pos; c.set(this.f.x + Math.sin(a) * ce * D, this.f.y + Math.sin(this.el) * D, this.f.z - Math.cos(a) * ce * D); // az 0 = ahead of the target
    this.clear(c, S.position.x, S.position.z, S.position.y - 0.5, p.heading, half + 5, 7.5, 8.5); // out of our own hull
    for (const s of world.ships) { const m = models.get(s.id); if (m && m.group.visible && Math.abs(s.x - c.x) < 260 && Math.abs(s.z - c.z) < 260) this.clear(c, m.group.position.x, m.group.position.z, m.group.position.y + 4, s.heading, s.length / 2 + 14, s.beam / 2 + 11, 34); }
    // keep a clear margin to the surface: choose one side, change it only on purpose, then glide across
    const sea = w.heightAt(c.x, c.z); let y = c.y; if (!above) this.above = false; else if (this.above ? y < sea - 0.8 && allowUnder : y > sea + 0.8) this.above = !this.above;
    y = this.above ? Math.max(y, sea + MARGIN) : Math.min(y, sea - MARGIN); const ground = terrain ? terrain.heightAt(c.x, c.z) : -(p.seaFloor || 4000); y = Math.max(y, ground + 2.6); if (ground > -4 && !this.above) y = Math.max(y, sea + MARGIN);
    if (this.fresh || this.cut) this.y = y; else { const gap = Math.abs(y - this.y), near = Math.abs(this.y - sea) < MARGIN; this.y = damp(this.y, y, near ? 9 : 5, dt); if (near && gap > 0.05) this.y += clamp(y - this.y, -4.5 * dt, 4.5 * dt); }
    this.fresh = false; cam.position.set(c.x, this.y, c.z); cam.up.set(0, 1, 0); cam.lookAt(this.f); I.under = this.y < sea; const cut = this.cut; this.cut = false; return cut;
  }
  /** pushes c out of an upright ellipsoid with half axes L (fore and aft), B (beam), H */
  clear(c, x, z, y, heading, L, B, H) {
    const s = Math.sin(heading), k = Math.cos(heading), dx = c.x - x, dz = c.z - z, fwd = dx * s - dz * k, dy = c.y - y; let right = dx * k + dz * s; const q = (fwd / L) ** 2 + (dy / H) ** 2; if (q >= 1) return; const min = B * Math.sqrt(1 - q); if (Math.abs(right) >= min) return;
    const r = (right < 0 ? -1 : 1) * min; c.x += (r - right) * k; c.z += (r - right) * s;
  }
}
