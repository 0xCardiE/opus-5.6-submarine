// Solid bits: depth charge drums, flying plates and planks, floating wreckage, lifeboats. Three instanced meshes, ballistic then buoyant.
import * as THREE from 'three';
import { mergeGeometries } from 'three/utils';
import { applyEnv } from '../core/env.js';
const paint = (g, r, gg, b) => { const n = g.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) { c[i * 3] = r; c[i * 3 + 1] = gg; c[i * 3 + 2] = b; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g.index ? g.toNonIndexed() : g; };
function drumGeo() { const P = [paint(new THREE.CylinderGeometry(0.3, 0.3, 0.72, 14), 0.16, 0.17, 0.17)]; for (const y of [-0.35, -0.12, 0.12, 0.35]) P.push(paint(new THREE.CylinderGeometry(0.32, 0.32, 0.035, 14), 0.1, 0.1, 0.1)); return mergeGeometries(P); }
function chunkGeo() { const g = new THREE.BoxGeometry(1, 0.12, 0.55, 3, 1, 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, p.getY(i) + Math.sin(x * 5 + z * 3) * 0.13); p.setZ(i, z * (1 + 0.45 * Math.sin(x * 7))); } g.computeVertexNormals(); return paint(g, 1, 1, 1); }
function boatGeo() { // clinker lifeboat: half-ellipsoid shell, open top, thwarts
  const g = new THREE.SphereGeometry(1, 14, 7, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const z = p.getZ(i); p.setXYZ(i, p.getX(i) * 1.15, p.getY(i) * 0.75 + 0.55 + z * z * 0.28, z * 4); } g.computeVertexNormals();
  const P = [paint(g, 0.55, 0.54, 0.5)]; for (const z of [-2, -0.7, 0.7, 2]) P.push(paint(new THREE.BoxGeometry(1.9, 0.08, 0.35).translate(0, 0.4, z), 0.3, 0.2, 0.12));
  for (const [x, z] of [[-0.4, -2], [0.4, -1.9], [-0.45, -0.7], [0.4, -0.6], [0.1, 0.7], [-0.4, 2], [0.45, 1.9]]) P.push(paint(new THREE.CylinderGeometry(0.16, 0.24, 0.75, 6).translate(x, 0.8, z), 0.05, 0.06, 0.08), paint(new THREE.SphereGeometry(0.14, 6, 5).translate(x, 1.27, z), 0.2, 0.15, 0.12));
  for (const s of [-1, 1]) for (const z of [-1.3, 0.1, 1.4]) { const o = new THREE.BoxGeometry(3, 0.05, 0.08); o.rotateZ(-s * 0.22); o.translate(s * 2.1, 0.55, z); P.push(paint(o, 0.35, 0.26, 0.15)); }
  return mergeGeometries(P.map((q) => { const r = q.index ? q.toNonIndexed() : q; r.deleteAttribute('uv'); return r; })); }
export class Props {
  constructor(ctx) {
    this.ctx = ctx; this.group = new THREE.Group(); const mk = (g, n, o) => { const m = new THREE.InstancedMesh(g, applyEnv(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, ...o }), ctx.env, { key: 'fxp' }), n); m.count = 0; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.setColorAt(0, new THREE.Color(1, 1, 1)); this.group.add(m); return m; };
    this.drums = mk(drumGeo(), 32, { roughness: 0.6, metalness: 0.3 }); this.chunks = mk(chunkGeo(), 180, { roughness: 0.85 }); this.boats = mk(boatGeo(), 14, { roughness: 0.8 });
    this.bits = Array.from({ length: 180 }, () => ({ on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, rz: 0, ry: 0, wx: 0, wy: 0, s: 1, sx: 1, t: 0, life: 0, float: false, wet: false, burn: 0, acc: 0, c: 0 }));
    this.rafts = Array.from({ length: 14 }, () => ({ on: false, x: 0, z: 0, h: 0, v: 0, t: 0, life: 0 })); this.next = 0;
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(0, 0, 0, 'YXZ'); this.p = new THREE.Vector3(); this.s = new THREE.Vector3(); this.col = new THREE.Color();
  }
  fling(x, y, z, vx, vy, vz, size, life, o = {}) { const b = this.bits[this.next = (this.next + 1) % this.bits.length]; Object.assign(b, { on: true, x, y, z, vx, vy, vz, s: size, sx: 0.5 + Math.random() * 1.6, t: 0, life, float: !!o.float, wet: !!o.wet, burn: o.burn || 0, acc: 0, rx: Math.random() * 6, ry: Math.random() * 6, rz: Math.random() * 6, wx: (Math.random() - 0.5) * 9, wy: (Math.random() - 0.5) * 7, c: Math.random() }); return b; }
  raft(x, z, h, v, life) { const r = this.rafts.find((q) => !q.on); if (r) Object.assign(r, { on: true, x, z, h, v, t: 0, life }); }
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
    this._end(this.chunks, n); n = 0;
    for (const r of this.rafts) { if (!r.on) continue; r.t += dt; if (r.t > r.life) { r.on = false; continue; } const v = r.v * Math.min(1, r.t / 20) * (0.7 + 0.3 * Math.sin(r.t * 2.4)); r.x += Math.sin(r.h) * v * dt; r.z -= Math.cos(r.h) * v * dt;
      const p = W.hullPose(r.x, r.z, r.h, 8, 2.4); this._set(this.boats, n, r.x, p.y, r.z, p.pitch, -r.h, -p.roll, 1, 1, 1); this.boats.setColorAt(n++, this.col.setRGB(1, 1, 1)); }
    this._end(this.boats, n);
  }
  _end(m, n) { m.count = n; m.visible = n > 0; if (n) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; } }
  dispose() { for (const m of [this.drums, this.chunks, this.boats]) { m.geometry.dispose(); m.material.dispose(); m.dispose(); } }
}
