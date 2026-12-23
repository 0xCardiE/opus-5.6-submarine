// Solid bits: depth charge drums, flying plates and planks, floating wreckage, lifeboats. Three instanced meshes, ballistic then buoyant.
import * as THREE from 'three';
import { mergeGeometries } from 'three/utils';
import { applyEnv } from '../core/env.js';
const paint = (g, r, gg, b) => { const n = g.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) { c[i * 3] = r; c[i * 3 + 1] = gg; c[i * 3 + 2] = b; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g.index ? g.toNonIndexed() : g; };
function drumGeo() { const P = [paint(new THREE.CylinderGeometry(0.3, 0.3, 0.72, 14), 0.16, 0.17, 0.17)]; for (const y of [-0.35, -0.12, 0.12, 0.35]) P.push(paint(new THREE.CylinderGeometry(0.32, 0.32, 0.035, 14), 0.1, 0.1, 0.1)); return mergeGeometries(P); }
function chunkGeo() { const g = new THREE.BoxGeometry(1, 0.12, 0.55, 3, 1, 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, p.getY(i) + Math.sin(x * 5 + z * 3) * 0.13); p.setZ(i, z * (1 + 0.45 * Math.sin(x * 7))); } g.computeVertexNormals(); return paint(g, 1, 1, 1); }
function crateGeo() { // boards with gaps and two battens
  const P = [paint(new THREE.BoxGeometry(0.94, 0.62, 0.62), 0.2, 0.15, 0.1)]; for (const y of [-0.21, 0, 0.21]) for (const z of [-0.33, 0.33]) P.push(paint(new THREE.BoxGeometry(1, 0.19, 0.05).translate(0, y, z), 1, 0.82, 0.6)); for (const z of [-0.21, 0, 0.21]) P.push(paint(new THREE.BoxGeometry(1, 0.05, 0.19).translate(0, 0.33, z), 1, 0.82, 0.6)); for (const x of [-0.4, 0.4]) P.push(paint(new THREE.BoxGeometry(0.1, 0.74, 0.74).translate(x, 0, 0), 0.75, 0.6, 0.42)); return mergeGeometries(P); }
function barrelGeo() { const P = [paint(new THREE.LatheGeometry([[0, -0.44], [0.25, -0.44], [0.29, -0.2], [0.305, 0], [0.29, 0.2], [0.25, 0.44], [0, 0.44]].map(([x, y]) => new THREE.Vector2(x, y)), 14), 0.8, 0.62, 0.42)]; for (const y of [-0.36, -0.15, 0.15, 0.36]) P.push(paint(new THREE.CylinderGeometry(0.305 - Math.abs(y) * 0.1, 0.305 - Math.abs(y) * 0.1, 0.045, 14, 1, true), 0.22, 0.2, 0.18)); return mergeGeometries(P); }
function plankGeo() { const g = new THREE.BoxGeometry(1, 0.05, 0.13, 4, 1, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) > 0.49) p.setX(i, p.getX(i) + Math.sin(p.getZ(i) * 60 + p.getY(i) * 40) * 0.035); return paint(g, 1, 0.84, 0.64); }
export class Props {
  constructor(ctx) {
    this.ctx = ctx; this.group = new THREE.Group(); const mk = (g, n, o) => { const m = new THREE.InstancedMesh(g, applyEnv(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, ...o }), ctx.env, { key: 'fxp' }), n); m.count = 0; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.setColorAt(0, new THREE.Color(1, 1, 1)); this.group.add(m); return m; };
    this.drums = mk(drumGeo(), 32, { roughness: 0.6, metalness: 0.3 }); this.chunks = mk(chunkGeo(), 180, { roughness: 0.85 }); this.planks = mk(plankGeo(), 110, { roughness: 0.9 }); this.crates = mk(crateGeo(), 48, { roughness: 0.9 }); this.barrels = mk(barrelGeo(), 40, { roughness: 0.75 }); this.meshes = [this.drums, this.chunks, this.planks, this.crates, this.barrels];
    this.bits = Array.from({ length: 180 }, () => ({ on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, rz: 0, ry: 0, wx: 0, wy: 0, s: 1, sx: 1, t: 0, life: 0, float: false, wet: false, burn: 0, acc: 0, c: 0 }));
    this.flots = Array.from({ length: 180 }, () => ({ on: false, k: 0, x: 0, y: 0, z: 0, vy: 0, ry: 0, wy: 0, s: 1, t: 0, life: 0, c: 0, lean: 0 })); this.fnext = 0; this.next = 0;
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(0, 0, 0, 'YXZ'); this.p = new THREE.Vector3(); this.s = new THREE.Vector3(); this.col = new THREE.Color();
  }
  fling(x, y, z, vx, vy, vz, size, life, o = {}) { const b = this.bits[this.next = (this.next + 1) % this.bits.length]; Object.assign(b, { on: true, x, y, z, vx, vy, vz, s: size, sx: 0.5 + Math.random() * 1.6, t: 0, life, float: !!o.float, wet: !!o.wet, burn: o.burn || 0, acc: 0, rx: Math.random() * 6, ry: Math.random() * 6, rz: Math.random() * 6, wx: (Math.random() - 0.5) * 9, wy: (Math.random() - 0.5) * 7, c: Math.random() }); return b; }
  /** floating wreckage: 0 plank, 1 crate, 2 barrel. up = seconds until it pops up from below */
  float(k, x, z, size, life, up = 0) { const b = this.flots[this.fnext = (this.fnext + 1) % this.flots.length]; b.on = true; b.k = k; b.x = x; b.z = z; b.y = -3; b.vy = 0; b.s = size; b.t = -up; b.life = life; b.c = Math.random(); b.ry = Math.random() * 6.28; b.wy = (Math.random() - 0.5) * 0.12; b.lean = Math.random(); return b; }
  reset() { for (const b of this.bits) b.on = false; for (const b of this.flots) b.on = false; }
  _set(mesh, i, x, y, z, rx, ry, rz, sx, sy, sz) { this.m.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e.set(rx, ry, rz)), this.s.set(sx, sy, sz)); mesh.setMatrixAt(i, this.m); }
  update(dt, world, onSplash, onTrail) {
    const W = this.ctx.waves, wd = W.windDir; let n = 0;
    for (const c of world.depthCharges || []) { if (c.state !== 'air' || n >= 32) continue; this._set(this.drums, n, c.x, c.y, c.z, world.t * 5 + n * 2, n * 1.7, 1.2, 1, 1, 1); this.drums.setColorAt(n++, this.col.setRGB(1, 1, 1)); }
    this._end(this.drums, n); n = 0;
    for (const b of this.bits) { if (!b.on) continue; b.t += dt; if (b.t > b.life) { b.on = false; continue; }
      if (!b.wet) { const k = Math.exp(-0.12 * dt); b.vx *= k; b.vz *= k; b.vy = b.vy * k - 9.81 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.rx += b.wx * dt; b.ry += b.wy * dt; if (b.burn > 0) onTrail(b, dt);
        if (b.vy < 0 && b.y < 0.3) { onSplash(b); if (b.float) { b.wet = true; b.rx *= 0; b.rz = 0; } else { b.on = false; continue; } } }
      else { b.x += Math.sin(wd) * 0.25 * dt; b.z -= Math.cos(wd) * 0.25 * dt; b.y = W.heightAt(b.x, b.z) + 0.03; b.rx = Math.sin(W.time * 0.9 + b.c * 20) * 0.12; b.rz = Math.cos(W.time * 0.7 + b.c * 9) * 0.12; }
      const sink = Math.min(1, (b.life - b.t) / 3); this._set(this.chunks, n, b.x, b.y - (1 - sink) * 0.5, b.z, b.rx, b.ry, b.rz, b.s * b.sx, b.s * (0.5 + b.c), b.s * (0.5 + 0.7 * b.c));
      const g = 0.035 + b.c * 0.1; this.chunks.setColorAt(n++, b.float ? this.col.setRGB(g * 1.8, g * 1.35, g * 0.9) : this.col.setRGB(g, g, g * 1.05)); }
    this._end(this.chunks, n);
    let a = 0, c = 0, d = 0; const sx = Math.sin(wd), sz = -Math.cos(wd), T = W.time;
    for (const b of this.flots) {
      if (!b.on) continue; b.t += dt; if (b.t < 0) continue; if (b.t > b.life) { b.on = false; continue; }
      const dr = b.k === 2 ? 0.26 : b.k === 1 ? 0.2 : 0.14; b.x += sx * dr * dt; b.z += sz * dr * dt; b.ry += b.wy * dt;
      const h = W.heightAt(b.x, b.z), out = Math.min(1, (b.life - b.t) / 12), deep = b.k === 1 ? 0.12 : b.k === 2 ? 0.08 : 0.02, eq = h - (deep + (1 - out) * 0.9) * b.s; // pops up, overshoots, then bobs; soaked through it goes under
      b.vy += ((eq - b.y) * 9 - b.vy * 2.2) * Math.min(dt, 0.05); b.y += b.vy * Math.min(dt, 0.05); if (Math.abs(b.y - eq) > 5) b.y = eq;
      const p1 = b.c * 20, tx = Math.sin(T * 0.93 + p1) * 0.13, tz = Math.cos(T * 0.71 + p1 * 1.7) * 0.13, g = 0.05 + b.c * 0.09;
      if (b.k === 0 && a < 110) { this._set(this.planks, a, b.x, b.y, b.z, tx * 0.6, b.ry, tz * 0.6, b.s * 1.9, b.s, b.s * 1.5); this.planks.setColorAt(a++, this.col.setRGB(g, g * 0.86, g * 0.7)); }
      else if (b.k === 1 && c < 48) { this._set(this.crates, c, b.x, b.y, b.z, tx * 1.4 + (b.lean - 0.5) * 0.7, b.ry, tz * 1.4, b.s, b.s, b.s); this.crates.setColorAt(c++, this.col.setRGB(g * 1.35, g * 1.25, g * 1.1)); }
      else if (b.k === 2 && d < 40) { this._set(this.barrels, d, b.x, b.y, b.z, 1.57 + tx, b.ry, T * 0.12 * (b.lean - 0.5) + tz * 2, b.s, b.s, b.s); this.barrels.setColorAt(d++, b.lean > 0.5 ? this.col.setRGB(g * 1.5, g * 1.3, g) : this.col.setRGB(0.05, 0.055, 0.06)); }
    }
    this._end(this.planks, a); this._end(this.crates, c); this._end(this.barrels, d);
  }
  _end(m, n) { m.count = n; m.visible = n > 0; if (n) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; } }
  dispose() { for (const m of this.meshes) { m.geometry.dispose(); m.material.dispose(); m.dispose(); } }
}
