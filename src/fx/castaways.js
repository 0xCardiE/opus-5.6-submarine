// Lifeboats, rafts and people in the water, drawn from world.survivors. Four instanced meshes: boats, rafts, oars, figures. Everything procedural.
import * as THREE from 'three';
import { mergeGeometries } from 'three/utils';
import { applyEnv } from '../core/env.js';
import { clamp } from '../core/math.js';
import { K } from './particles.js';
import { D } from './surface.js';

const paint = (g, r, gg, b) => { const q = g.index ? g.toNonIndexed() : g, n = q.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) { c[i * 3] = r; c[i * 3 + 1] = gg; c[i * 3 + 2] = b; } q.setAttribute('color', new THREE.BufferAttribute(c, 3)); q.deleteAttribute('uv'); return q; };
const HL = 4, HB = 1.25; // half length and half beam of a ship's boat
const beamAt = (t) => HB * Math.pow(Math.max(0, 1 - Math.abs(t) ** 2.6), 0.62), sheer = (t) => 0.62 + 0.38 * t * t;
export function boatGeo() { // double-ended clinker boat: every strake laps over the one below
  const N = 16, S = 6, P = [], pos = [], pt = (t, u, lap) => { const a = u * Math.PI * 0.5, b = beamAt(t) * Math.sin(a) ** 0.72 + lap, top = sheer(t), y = -0.38 + (top + 0.38) * (1 - Math.cos(a)) ** 0.85; return [b, y, t * (HL - 0.22 * (1 - u))]; };
  for (const s of [-1, 1]) for (let j = 0; j < S; j++) for (let i = 0; i < N; i++) { const t0 = i / N * 2 - 1, t1 = (i + 1) / N * 2 - 1, a = pt(t0, j / S, 0.035), b = pt(t1, j / S, 0.035), c = pt(t1, (j + 1) / S, 0), d = pt(t0, (j + 1) / S, 0); for (const q of s > 0 ? [a, c, b, a, d, c] : [a, b, c, a, c, d]) pos.push(q[0] * s, q[1], q[2]); }
  const shell = new THREE.BufferGeometry(); shell.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); shell.computeVertexNormals(); P.push(paint(shell, 0.42, 0.41, 0.37));
  const rail = []; for (const s of [-1, 1]) for (let i = 0; i < N; i++) { const t0 = i / N * 2 - 1, t1 = (i + 1) / N * 2 - 1, x0 = beamAt(t0) * s, x1 = beamAt(t1) * s, len = Math.hypot(x1 - x0, (t1 - t0) * HL), g = new THREE.BoxGeometry(0.1, 0.07, len + 0.03); g.rotateY(Math.atan2(x1 - x0, (t1 - t0) * HL)); g.translate((x0 + x1) / 2, (sheer(t0) + sheer(t1)) / 2, (t0 + t1) / 2 * HL); rail.push(paint(g, 0.2, 0.13, 0.075)); } P.push(...rail);
  const fl = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2).scale(HB * 0.86, 1, HL * 0.86).translate(0, 0.12, 0); P.push(paint(fl, 0.13, 0.1, 0.065)); // floor boards above the waterline, so no sea shows inside
  for (const z of [-2.5, -1.25, 0, 1.25, 2.5]) P.push(paint(new THREE.BoxGeometry(beamAt(z / HL) * 1.72, 0.06, 0.3).translate(0, 0.4, z), 0.26, 0.18, 0.1));
  for (const e of [-1, 1]) P.push(paint(new THREE.BoxGeometry(0.09, 1.25, 0.14).translate(0, 0.45, e * HL * 0.985), 0.2, 0.13, 0.075));
  for (const s of [-1, 1]) for (let i = 0; i < 9; i++) { const z = (i - 4) * 0.72; P.push(paint(new THREE.TorusGeometry(0.17, 0.018, 4, 6, Math.PI).rotateX(Math.PI).rotateY(Math.PI / 2).translate(s * (beamAt(z / HL) + 0.05), sheer(z / HL) - 0.06, z), 0.5, 0.45, 0.34)); } // grab lines
  P.push(paint(new THREE.CylinderGeometry(0.025, 0.03, 1.9, 6).translate(0, 1.2, -HL * 0.72), 0.22, 0.15, 0.09), paint(new THREE.CylinderGeometry(0.09, 0.09, 0.2, 8).translate(0, 2.1, -HL * 0.72), 0.12, 0.12, 0.1)); return mergeGeometries(P);
}
function raftGeo() { // Carley float: canvas-covered ring with a slatted floor and grab lines
  const P = [], ring = new THREE.TorusGeometry(1, 0.2, 8, 28).rotateX(Math.PI / 2).scale(1.05, 1, 1.75); P.push(paint(ring, 0.34, 0.33, 0.28)); for (let i = -4; i <= 4; i++) P.push(paint(new THREE.BoxGeometry(1.7 * Math.sqrt(1 - (i / 5.2) ** 2), 0.05, 0.2).translate(0, -0.02, i * 0.33), 0.24, 0.17, 0.1));
  for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; P.push(paint(new THREE.TorusGeometry(0.24, 0.02, 4, 6, Math.PI).rotateX(Math.PI).rotateY(a + Math.PI / 2).translate(Math.cos(a) * 1.29, 0.08, -Math.sin(a) * 2.08), 0.5, 0.46, 0.36)); } return mergeGeometries(P);
}
const oarGeo = () => mergeGeometries([paint(new THREE.CylinderGeometry(0.028, 0.034, 3, 6).rotateZ(Math.PI / 2).translate(1, 0, 0), 0.4, 0.28, 0.16), paint(new THREE.BoxGeometry(0.75, 0.16, 0.025).translate(2.8, 0, 0), 0.46, 0.34, 0.2)]);
function figureGeo() { // head and trunk of a seated person: coat (tinted by the instance), kapok life vest, wool cap
  const P = [], C = [1, 1, 1]; P.push(paint(new THREE.CapsuleGeometry(0.2, 0.34, 3, 9).scale(1, 1, 0.76).translate(0, 0.3, 0), ...C), paint(new THREE.CapsuleGeometry(0.09, 0.32, 3, 6).rotateX(-1.25).translate(-0.1, 0.02, -0.24), ...C), paint(new THREE.CapsuleGeometry(0.09, 0.32, 3, 6).rotateX(-1.25).translate(0.1, 0.02, -0.24), ...C));
  for (const s of [-1, 1]) P.push(paint(new THREE.CapsuleGeometry(0.06, 0.3, 3, 6).rotateX(-0.75).rotateZ(s * 0.2).translate(s * 0.23, 0.34, -0.12), ...C));
  P.push(paint(new THREE.SphereGeometry(0.105, 9, 7).scale(0.92, 1.12, 1).translate(0, 0.72, -0.02), 2.6, 1.85, 1.4)); P.push(paint(new THREE.SphereGeometry(0.122, 9, 5, 0, 6.3, 0, 1.45).translate(0, 0.755, 0.005), 0.5, 0.5, 0.55));
  for (const s of [-1, 1]) P.push(paint(new THREE.CapsuleGeometry(0.095, 0.2, 3, 8).scale(1, 1, 0.6).translate(s * 0.088, 0.4, -0.125), 4.2, 3.4, 2.1)); P.push(paint(new THREE.CapsuleGeometry(0.15, 0.16, 3, 9).scale(1.1, 1, 0.5).translate(0, 0.42, 0.12), 4, 3.2, 2)); return mergeGeometries(P);
}
const MAXB = 24, MAXR = 16, MAXF = 300, SEATS = [[-0.42, -1.25], [0.42, -1.25], [-0.45, 0], [0.45, 0], [-0.42, 1.25], [0.42, 1.25], [0, 2.75], [-0.35, -2.4], [0.35, -2.4], [0.02, -0.6], [-0.05, 0.62], [0.3, 2.2], [-0.32, 2.15], [0.02, -1.85]];
const COAT = [[0.03, 0.034, 0.045], [0.05, 0.045, 0.035], [0.022, 0.024, 0.028], [0.07, 0.066, 0.06], [0.035, 0.045, 0.05]];
const fr = (v) => v - Math.floor(v), h1 = (n) => fr(Math.sin(n * 12.9898) * 43758.5453);

export class Castaways {
  constructor(ctx) {
    this.ctx = ctx; this.group = new THREE.Group(); const mk = (g, n, o) => { const m = new THREE.InstancedMesh(g, applyEnv(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, ...o }), ctx.env, { key: 'fxp' }), n); m.count = 0; m.visible = false; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.setColorAt(0, new THREE.Color(1, 1, 1)); this.group.add(m); return m; };
    this.boats = mk(boatGeo(), MAXB, { roughness: 0.75 }); this.rafts = mk(raftGeo(), MAXR, { roughness: 0.9 }); this.oars = mk(oarGeo(), MAXB * 4, { roughness: 0.8 }); this.figs = mk(figureGeo(), MAXF, { roughness: 0.95 }); this.all = [this.boats, this.rafts, this.oars, this.figs];
    this.m = new THREE.Matrix4(); this.b = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(0, 0, 0, 'YXZ'); this.p = new THREE.Vector3(); this.s = new THREE.Vector3(1, 1, 1); this.col = new THREE.Color(); this.st = new Map();
  }
  _m(out, x, y, z, rx, ry, rz) { return out.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e.set(rx, ry, rz)), this.s); }
  _fig(n, x, y, z, rx, ry, rz, seed) { this._m(this.m, x, y, z, rx, ry, rz).premultiply(this.b); this.figs.setMatrixAt(n, this.m); const c = COAT[Math.floor(h1(seed) * COAT.length)]; this.figs.setColorAt(n, this.col.setRGB(c[0], c[1], c[2])); }
  reset() { this.st.clear(); for (const m of this.all) { m.count = 0; m.visible = false; } }
  update(dt, world, cam, ps, dec, night, emis) {
    const L = world.survivors || [], W = this.ctx.waves, T = W.time; let nb = 0, nr = 0, no = 0, nf = 0;
    for (const q of L) {
      const d = Math.hypot(q.x - cam.x, q.z - cam.z); if (d > 6000) continue; let r = this.st.get(q.id); if (!r) this.st.set(q.id, r = { y: 0, pitch: 0, roll: 0, ph: h1(q.id) * 6.28, seen: 0 }); r.seen = T;
      const boat = q.kind === 'lifeboat', p = W.hullPose(q.x, q.z, q.heading, boat ? 8 : 4, 2.6); r.y = p.y; r.pitch = p.pitch; r.roll = p.roll;
      if (boat && nb < MAXB) {
        this._m(this.b, q.x, r.y + 0.1, q.z, r.pitch, -q.heading, -r.roll); this.boats.setMatrixAt(nb, this.b); const c = 0.8 + 0.35 * h1(q.id * 3.1); this.boats.setColorAt(nb++, this.col.setRGB(c, c, c)); const row = clamp((q.v ?? 0.8) / 0.8), w = T * 2.1 + r.ph, pull = Math.sin(w) * row;
        if (d < 1800) {
          const n = Math.min(SEATS.length, Math.max(3, Math.round(q.people / 2.2))); for (let i = 0; i < n && nf < MAXF; i++) { const s = SEATS[i], rower = i < 4; this._fig(nf++, s[0], 0.42, s[1], rower ? -0.12 + pull * 0.26 : 0.1 * (h1(q.id + i * 7) - 0.3), rower ? Math.PI : (h1(q.id * 2 + i) - 0.5) * 2.4 + (i > 5 ? 0 : Math.PI), (h1(q.id + i * 3) - 0.5) * 0.2, q.id * 13 + i); }
          for (const s of [-1, 1]) for (const z of [-0.95, 0.3]) { this._m(this.m, s * 1.12, 0.68, z, 0, (s > 0 ? 0 : Math.PI) + s * pull * 0.42, -0.24 + Math.max(0, -Math.cos(w)) * 0.2 * row); this.m.premultiply(this.b); this.oars.setMatrixAt(no, this.m); this.oars.setColorAt(no++, this.col.setRGB(1, 1, 1)); }
        }
        if (night > 0.35 && d < 3500) { this.p.set(0, 2.1, -HL * 0.72).applyMatrix4(this.b); const k = clamp((night - 0.35) * 3), s = 0.94 + 0.06 * Math.sin(T * 1.3 + r.ph); ps.now(K.GLOW, this.p.x, this.p.y, this.p.z, 0.5 + d * 0.004, 1, 0.66, 0.3, k, 2.2 * s); dec.put(D.GLOW, q.x, q.z, 7, 7, 0, 1, 0.62, 0.28, 0.12 * k * s * emis, 0, r.ph); } // storm lantern at the bow
      } else if (q.kind === 'raft' && nr < MAXR) {
        this._m(this.b, q.x, r.y + 0.08, q.z, r.pitch, -q.heading, -r.roll); this.rafts.setMatrixAt(nr, this.b); this.rafts.setColorAt(nr++, this.col.setRGB(1, 1, 1)); if (d < 1800) for (let i = 0, n = Math.min(8, q.people); i < n && nf < MAXF; i++) { const a = i / n * 6.283 + r.ph; this._fig(nf++, Math.cos(a) * 0.62, 0.08, Math.sin(a) * 1.15, 0.12, -a + Math.PI / 2 + (h1(q.id + i) - 0.5), 0, q.id * 17 + i); }
      } else if (q.kind === 'swimmers' && d < 1400) {
        for (let i = 0, n = Math.min(6, q.people); i < n && nf < MAXF; i++) { const a = i * 2.4 + r.ph, rr = 0.7 + 0.45 * i * 0.6, x = q.x + Math.cos(a) * rr, z = q.z + Math.sin(a) * rr; this.b.identity(); this._fig(nf++, x, W.heightAt(x, z) - 0.42 + Math.sin(T * 1.1 + i * 2) * 0.03, z, -0.25, a, 0, q.id * 19 + i); } // they keep together in their life vests
      }
    }
    if (this.st.size > 60) for (const [k, r] of this.st) if (r.seen !== T) this.st.delete(k);
    const n = [nb, nr, no, nf]; for (let i = 0; i < 4; i++) { const m = this.all[i]; m.count = n[i]; m.visible = n[i] > 0; if (n[i]) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; } }
  }
  dispose() { for (const m of this.all) { m.geometry.dispose(); m.material.dispose(); m.dispose(); } }
}
