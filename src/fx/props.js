// Solid bits: depth charge drums, flying plates and planks, floating wreckage, lifeboats. Three instanced meshes, ballistic then buoyant.
import * as THREE from 'three';
import { mergeGeometries } from 'three/utils';
import { applyEnv } from '../core/env.js';
import { boatGeo } from './castaways.js';
const paint = (g, r, gg, b) => { const n = g.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) { c[i * 3] = r; c[i * 3 + 1] = gg; c[i * 3 + 2] = b; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g.index ? g.toNonIndexed() : g; };
function drumGeo() { const P = [paint(new THREE.CylinderGeometry(0.3, 0.3, 0.72, 14), 0.16, 0.17, 0.17)]; for (const y of [-0.35, -0.12, 0.12, 0.35]) P.push(paint(new THREE.CylinderGeometry(0.32, 0.32, 0.035, 14), 0.1, 0.1, 0.1)); return mergeGeometries(P); }
function chunkGeo() { const g = new THREE.BoxGeometry(1, 0.12, 0.55, 3, 1, 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, p.getY(i) + Math.sin(x * 5 + z * 3) * 0.13); p.setZ(i, z * (1 + 0.45 * Math.sin(x * 7))); } g.computeVertexNormals(); return paint(g, 1, 1, 1); }
function crateGeo() { // boards with gaps and two battens
  const P = [paint(new THREE.BoxGeometry(0.94, 0.62, 0.62), 0.2, 0.15, 0.1)]; for (const y of [-0.21, 0, 0.21]) for (const z of [-0.33, 0.33]) P.push(paint(new THREE.BoxGeometry(1, 0.19, 0.05).translate(0, y, z), 1, 0.82, 0.6)); for (const z of [-0.21, 0, 0.21]) P.push(paint(new THREE.BoxGeometry(1, 0.05, 0.19).translate(0, 0.33, z), 1, 0.82, 0.6)); for (const x of [-0.4, 0.4]) P.push(paint(new THREE.BoxGeometry(0.1, 0.74, 0.74).translate(x, 0, 0), 0.75, 0.6, 0.42)); return mergeGeometries(P); }
function barrelGeo() { const P = [paint(new THREE.LatheGeometry([[0, -0.44], [0.25, -0.44], [0.29, -0.2], [0.305, 0], [0.29, 0.2], [0.25, 0.44], [0, 0.44]].map(([x, y]) => new THREE.Vector2(x, y)), 14), 0.8, 0.62, 0.42)]; for (const y of [-0.36, -0.15, 0.15, 0.36]) P.push(paint(new THREE.CylinderGeometry(0.305 - Math.abs(y) * 0.1, 0.305 - Math.abs(y) * 0.1, 0.045, 14, 1, true), 0.22, 0.2, 0.18)); return mergeGeometries(P); }
function plankGeo() { const g = new THREE.BoxGeometry(1, 0.05, 0.13, 4, 1, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) > 0.49) p.setX(i, p.getX(i) + Math.sin(p.getZ(i) * 60 + p.getY(i) * 40) * 0.035); return paint(g, 1, 0.84, 0.64); }
function beltGeo() { const P = [paint(new THREE.TorusGeometry(0.29, 0.085, 8, 20).rotateX(Math.PI / 2), 1, 0.96, 0.86)]; for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.78; P.push(paint(new THREE.TorusGeometry(0.29, 0.092, 7, 4, 0.42).rotateX(Math.PI / 2).rotateY(a), 0.55, 0.1, 0.07)); } return mergeGeometries(P); }
function hatchGeo() { const P = []; for (let i = 0; i < 3; i++) P.push(paint(new THREE.BoxGeometry(2.3, 0.07, 0.235).translate((i - 1) * 0.03, 0, (i - 1) * 0.25), 1 - i * 0.09, 0.84 - i * 0.07, 0.62 - i * 0.05)); for (const x of [-0.95, 0.95]) P.push(paint(new THREE.BoxGeometry(0.07, 0.09, 0.76).translate(x, 0, 0), 0.25, 0.22, 0.2)); return mergeGeometries(P); }
function netGeo() { // a cargo net or scramble net that hangs from its cork floats
  const P = [], N = 7, S = 3.4, y = (x, z) => -0.05 - 0.09 * Math.sin(x * 2.1 + 1) * Math.sin(z * 1.7), at = (i) => (i / N - 0.5) * S; for (let i = 0; i <= N; i++) for (let j = 0; j < N; j++) for (const t of [0, 1]) { const a = at(i) + Math.sin(j * 1.9 + i) * 0.1, b = at(j + 0.5), x = t ? b : a, z = t ? a : b; P.push(paint(new THREE.BoxGeometry(t ? S / N : 0.035, 0.03, t ? 0.035 : S / N).translate(x, y(x, z), z), 0.75, 0.62, 0.42)); }
  for (let i = 0; i < 9; i++) P.push(paint(new THREE.SphereGeometry(0.1, 7, 5).translate((i % 3 - 1) * S * 0.44, 0.02, (Math.floor(i / 3) - 1) * S * 0.44), 1, 0.8, 0.55)); return mergeGeometries(P); }
/** floating things: 0 plank, 1 crate, 2 barrel, 3 lifebelt, 4 hatch board, 5 net, 6 empty ship's boat. [mesh, how far the wind drives it, how deep it lies, how much it rocks] */
const FLOAT = [['planks', 0.14, 0.02, 0.6], ['crates', 0.2, 0.12, 1.4], ['barrels', 0.26, 0.08, 1], ['belts', 0.24, 0.03, 0.9], ['hatches', 0.14, 0.03, 0.6], ['nets', 0.1, 0.04, 0.25], ['boats', 0.3, 0.1, 0.8]];
export class Props {
  constructor(ctx) {
    this.ctx = ctx; this.group = new THREE.Group(); const mk = (g, n, o) => { const m = new THREE.InstancedMesh(g, applyEnv(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, ...o }), ctx.env, { key: 'fxp' }), n); m.count = 0; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.setColorAt(0, new THREE.Color(1, 1, 1)); this.group.add(m); return m; };
    this.drums = mk(drumGeo(), 32, { roughness: 0.6, metalness: 0.3 }); this.chunks = mk(chunkGeo(), 180, { roughness: 0.85 }); this.planks = mk(plankGeo(), 110, { roughness: 0.9 }); this.crates = mk(crateGeo(), 48, { roughness: 0.9 }); this.barrels = mk(barrelGeo(), 40, { roughness: 0.75 }); this.belts = mk(beltGeo(), 40, { roughness: 0.7 }); this.hatches = mk(hatchGeo(), 48, { roughness: 0.85 }); this.nets = mk(netGeo(), 14, { roughness: 0.95 }); this.boats = mk(boatGeo(), 10, { roughness: 0.75 }); this.meshes = [this.drums, this.chunks, this.planks, this.crates, this.barrels, this.belts, this.hatches, this.nets, this.boats]; this.cnt = new Int32Array(FLOAT.length);
    this.bits = Array.from({ length: 180 }, () => ({ on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, rz: 0, ry: 0, wx: 0, wy: 0, s: 1, sx: 1, t: 0, life: 0, float: false, wet: false, burn: 0, c: 0 }));
    this.flots = Array.from({ length: 180 }, () => ({ on: false, k: 0, x: 0, y: 0, z: 0, vx: 0, vz: 0, vy: 0, ry: 0, wy: 0, s: 1, t: 0, life: 0, c: 0, lean: 0 })); this.fnext = 0; this.next = 0;
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(0, 0, 0, 'YXZ'); this.p = new THREE.Vector3(); this.s = new THREE.Vector3(); this.col = new THREE.Color();
  }
  fling(x, y, z, vx, vy, vz, size, life, o = {}) { const b = this.bits[this.next = (this.next + 1) % this.bits.length]; Object.assign(b, { on: true, x, y, z, vx, vy, vz, s: size, sx: 0.5 + Math.random() * 1.6, t: 0, life, float: !!o.float, wet: !!o.wet, burn: o.burn || 0, rx: Math.random() * 6, ry: Math.random() * 6, rz: Math.random() * 6, wx: (Math.random() - 0.5) * 9, wy: (Math.random() - 0.5) * 7, c: Math.random() }); return b; }
  /** floating wreckage of kind k (see FLOAT). up = seconds until it pops up from below */
  float(k, x, z, size, life, up = 0) { const b = this.flots[this.fnext = (this.fnext + 1) % this.flots.length]; b.on = true; b.k = k; b.x = x; b.z = z; b.y = -3; b.vy = 0; b.s = size; b.t = -up; b.life = life; b.c = Math.random(); b.ry = Math.random() * 6.28; b.wy = (Math.random() - 0.5) * 0.12; b.lean = Math.random(); const a = Math.random() * 6.28, v = 0.05 + Math.random() * 0.3; b.vx = Math.cos(a) * v; b.vz = Math.sin(a) * v; return b; }
  reset() { for (const b of this.bits) b.on = false; for (const b of this.flots) b.on = false; }
  _set(mesh, i, x, y, z, rx, ry, rz, sx, sy, sz) { this.m.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e.set(rx, ry, rz)), this.s.set(sx, sy, sz)); mesh.setMatrixAt(i, this.m); }
  update(dt, world, onSplash, onGlow) {
    const W = this.ctx.waves, wd = W.windDir; let n = 0;
    for (const c of world.depthCharges || []) { if (n >= 32) break; const q = c.id * 1.7; if (c.state === 'air') this._set(this.drums, n, c.x, c.y, c.z, world.t * 5 + n * 2, n * 1.7, 1.2, 1, 1, 1); else if (c.alive !== false) this._set(this.drums, n, c.x + 0.35 * Math.sin(world.t * 1.3 + q), c.y, c.z + 0.35 * Math.cos(world.t * 1.1 + q), 1.35 + 0.42 * Math.sin(world.t * 1.9 + q), q + world.t * 0.35, 0.4 * Math.sin(world.t * 1.45 + q * 2), 1.4, 1.4, 1.4); else continue; this.drums.setColorAt(n++, this.col.setRGB(1, 1, 1)); } // under water they wobble down, a little larger than life
    this._end(this.drums, n); n = 0;
    for (const b of this.bits) { if (!b.on) continue; b.t += dt; if (b.t > b.life) { b.on = false; continue; }
      if (!b.wet) { const k = Math.exp(-0.12 * dt); b.vx *= k; b.vz *= k; b.vy = b.vy * k - 9.81 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.rx += b.wx * dt; b.ry += b.wy * dt; if (b.burn > 0) onGlow(b);
        if (b.vy < 0 && b.y < 0.3) { onSplash(b); if (b.float) { b.wet = true; b.rx *= 0; b.rz = 0; } else { b.on = false; continue; } } }
      else { b.x += Math.sin(wd) * 0.25 * dt; b.z -= Math.cos(wd) * 0.25 * dt; b.y = W.heightAt(b.x, b.z) + 0.03; b.rx = Math.sin(W.time * 0.9 + b.c * 20) * 0.12; b.rz = Math.cos(W.time * 0.7 + b.c * 9) * 0.12; }
      const sink = Math.min(1, (b.life - b.t) / 3); this._set(this.chunks, n, b.x, b.y - (1 - sink) * 0.5, b.z, b.rx, b.ry, b.rz, b.s * b.sx, b.s * (0.5 + b.c), b.s * (0.5 + 0.7 * b.c));
      const g = 0.035 + b.c * 0.1; this.chunks.setColorAt(n++, b.float ? this.col.setRGB(g * 1.8, g * 1.35, g * 0.9) : this.col.setRGB(g, g, g * 1.05)); }
    this._end(this.chunks, n);
    const cnt = this.cnt.fill(0); const sx = Math.sin(wd), sz = -Math.cos(wd), T = W.time;
    for (const b of this.flots) {
      if (!b.on) continue; b.t += dt; if (b.t < 0) continue; if (b.t > b.life) { b.on = false; continue; }
      const F = FLOAT[b.k], dr = F[1], ease = Math.exp(-dt / 70); b.x += (sx * dr + b.vx) * dt; b.z += (sz * dr + b.vz) * dt; b.vx *= ease; b.vz *= ease; b.ry += b.wy * dt; // the field of wreckage spreads slowly and drifts with the wind
      const h = W.heightAt(b.x, b.z), out = Math.min(1, (b.life - b.t) / 30), deep = F[2], eq = h - (deep + (1 - out) * (1 - out) * 1.7) * b.s; // pops up, overshoots, then bobs; soaked through it goes under
      b.vy += ((eq - b.y) * 9 - b.vy * 2.2) * Math.min(dt, 0.05); b.y += b.vy * Math.min(dt, 0.05); if (Math.abs(b.y - eq) > 5) b.y = eq;
      const p1 = b.c * 20, tx = Math.sin(T * 0.93 + p1) * 0.13, tz = Math.cos(T * 0.71 + p1 * 1.7) * 0.13, g = 0.05 + b.c * 0.09;
      const M = this[F[0]], n = cnt[b.k]; if (n >= M.instanceMatrix.count) continue; const w = F[3], S = b.s; cnt[b.k]++;
      if (b.k === 0) { this._set(M, n, b.x, b.y, b.z, tx * w, b.ry, tz * w, S * 1.9, S, S * 1.5); this.col.setRGB(g, g * 0.86, g * 0.7); }
      else if (b.k === 2) { this._set(M, n, b.x, b.y, b.z, 1.57 + tx, b.ry, T * 0.12 * (b.lean - 0.5) + tz * 2, S, S, S); if (b.lean > 0.5) this.col.setRGB(g * 1.5, g * 1.3, g); else this.col.setRGB(0.05, 0.055, 0.06); }
      else if (b.k === 6) { const over = b.lean > 0.6; this._set(M, n, b.x, b.y + (over ? 0.25 : -0.12), b.z, tx * w * 0.6, b.ry, over ? Math.PI + tz * 0.5 : tz * w + (b.lean - 0.3) * 0.5, S, S, S); this.col.setRGB(0.8, 0.8, 0.8); } // swamped, or keel up
      else { this._set(M, n, b.x, b.y, b.z, tx * w + (b.k === 1 ? (b.lean - 0.5) * 0.7 : 0), b.ry, tz * w, S, S, S); if (b.k === 3) this.col.setRGB(0.42, 0.42, 0.42); else if (b.k === 4) this.col.setRGB(g * 1.2, g * 1.05, g * 0.9); else if (b.k === 5) this.col.setRGB(0.16, 0.15, 0.13); else this.col.setRGB(g * 1.35, g * 1.25, g * 1.1); }
      M.setColorAt(n, this.col);
    }
    for (let i = 0; i < FLOAT.length; i++) this._end(this[FLOAT[i][0]], cnt[i]);
  }
  _end(m, n) { m.count = n; m.visible = n > 0; if (n) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; } }
  dispose() { for (const m of this.meshes) { m.geometry.dispose(); m.material.dispose(); m.dispose(); } }
}
