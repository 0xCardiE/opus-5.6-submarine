// A depth charge seen from below the surface: flash, gas globe that swells, falls in and swells again, shock front, froth that boils up,
// and what the shock shakes loose from our own hull. Globe size and period after Cole, "Underwater Explosions" (1948): R ~ (W/(d+10))^(1/3), T ~ W^(1/3)/(d+10)^(5/6), slowed for the eye.
import * as THREE from 'three';
import { FOG_GLSL } from '../core/env.js';
import { SUB } from '../core/constants.js';
import { clamp, headingVec, worldToLocal } from '../core/math.js';
import { P } from './presets.js';
const R = Math.random, rr = (a, b) => a + (b - a) * R(), TAU = Math.PI * 2, POOL = 6, SPEED = 95; // SPEED: the shock front, m/s. The real one (1500) is gone in one frame
const VS = `${FOG_GLSL} uniform float uTime; attribute vec4 g; attribute vec4 h; varying vec3 vN,vW; varying vec4 vG; varying float vD;
float nz(vec3 p){ return sin(p.x*2.3+p.y*1.7)*.5+sin(p.y*3.1-p.z*2.2+1.3)*.32+sin(p.z*4.3+p.x*3.7)*.2+sin(p.x*7.1+p.y*6.3-p.z*5.2)*.12; }
void main(){ vec3 n=position; float s=h.x, a=h.z; vec3 q=n*1.25+s*7.; float e=.05; vec3 t=normalize(abs(n.y)<.9?cross(n,vec3(0.,1.,0.)):cross(n,vec3(1.,0.,0.))), b=cross(n,t); // swells smooth, tears as it falls in
  float d0=nz(q)*a, d1=nz(q+t*e*1.25)*a, d2=nz(q+b*e*1.25)*a; vN=normalize(n-(t*(d1-d0)+b*(d2-d0))/e); vD=d0; vec3 w=n*(1.+d0); w.y*=1.-.16*h.w; w.y+=h.w*.35*(1.-n.y*n.y);
  vW=g.xyz+w*g.w; vG=h; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); if(h.y<.004) gl_Position=vec4(2.,2.,2.,1.); }`;
const FS = `${FOG_GLSL} varying vec3 vN,vW; varying vec4 vG; varying float vD;
void main(){ vec3 V=normalize(cameraPosition-vW), N=normalize(vN); float c=clamp(dot(N,V),0.,1.), f=pow(1.-c,2.2); vec3 R=reflect(-V,N); // gas in water acts as a mirror ball: bright sky in the upper part, a bright rim, a dim heart
  float top=smoothstep(-.2,.95,R.y); vec3 w=(uWaterScatter*vec3(11.,3.,2.8)+uKeyColor*.012)*skDeep(vW.y); vec3 col=skMurk(R)*(.7+1.6*f)+w*(.75*pow(top,2.5)*(.35+.65*f)+.55*pow(f,1.6)+1.3*pow(max(R.y,0.),14.));
  float cr=clamp(-vD*2.2,0.,1.); col+=w*cr*.7+uBoomCol*(.6+5.*pow(c,1.5))+uBoomCol*uBoomCol*uBoomCol*9.5*pow(c,1.6); float al=vG.y*clamp(.42+.6*f+cr*.6,0.,1.); gl_FragColor=vec4(skFog(col,vW),al); }`;

export class Undersea {
  constructor(ctx, ps) {
    this.ctx = ctx; this.ps = ps; this.u = ctx.env.uniforms; const g = new THREE.InstancedBufferGeometry().copy(new THREE.IcosahedronGeometry(1, 14)); this.g = new THREE.InstancedBufferAttribute(new Float32Array(POOL * 4), 4); this.h = new THREE.InstancedBufferAttribute(new Float32Array(POOL * 4), 4); g.setAttribute('g', this.g); g.setAttribute('h', this.h); g.instanceCount = POOL;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: ctx.env.uniforms, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 29; this.mesh.visible = false;
    this.pool = Array.from({ length: POOL }, () => ({ on: false })); this.next = 0; this.jobs = []; this.shock = new THREE.Vector4(0, 0, 0, 0); this.v = new THREE.Vector3(); this.c = new THREE.Vector3();
  }
  /** pos: centre; player: our boat, for what the blast does to her */
  blast(pos, player) {
    const depth = -pos.y, T = clamp(2.11 * 5.8 / Math.pow(depth + 10, 5 / 6) * 2.1, 0.5, 1.15), Rm = clamp(3.5 * Math.cbrt(190 / (depth + 10)) * 1.15, 4, 9), b = this.pool[this.next = (this.next + 1) % POOL];
    Object.assign(b, { on: true, t: 0, x: pos.x, y: pos.y, z: pos.z, T, Rm, seed: R() * 9, stage: 0, player });
  }
  froth(b, k) { // the globe breaks up: a rolling cloud. Big bubbles race ahead, small ones hang back, so the cloud draws itself out to a column
    const ps = this.ps, S = b.Rm / 6;
    for (let j = 0; j < 46 * k; j++) { const a = R() * TAU, e = Math.asin(rr(-1, 1)), c = Math.cos(e), r = b.Rm * 0.62 * Math.cbrt(R()), v = rr(3, 9) * S, i = ps.spawn(P.froth, b.x + Math.cos(a) * c * r, b.y + Math.sin(e) * r, b.z + Math.sin(a) * c * r, Math.cos(a) * c * v, Math.sin(e) * v * 0.8 + rr(1, 5), Math.sin(a) * c * v, S * rr(0.6, 1.25)); ps.buoy[i] *= rr(0.35, 1.35); ps.life[i] *= rr(0.7, 1.2); }
    for (let j = 0; j < 34 * k; j++) { const a = R() * TAU, e = Math.asin(rr(-1, 1)), c = Math.cos(e), v = rr(9, 26) * S, i = ps.spawn(P.bubs, b.x, b.y, b.z, Math.cos(a) * c * v, Math.sin(e) * v, Math.sin(a) * c * v, rr(0.6, 1.6)); ps.buoy[i] *= rr(0.5, 1.4); } // stray bubbles thrown wide
    for (let j = 0; j < 16 * k; j++) { const a = R() * TAU, i = ps.spawn(P.murk, b.x + rr(-2, 2), b.y + rr(-3, 3), b.z + rr(-2, 2), Math.cos(a) * 5, rr(-2, 3), Math.sin(a) * 5, S * rr(0.7, 1.2)); ps.a[i] *= 0.8; }
  }
  /** the shock front reaches our hull: scale, dust and air come off her along the near side */
  shake(b, p) {
    const l = worldToLocal(p, b.x, b.z), side = l.right >= 0 ? 1 : -1, half = SUB.length * 0.46, dy = b.y + p.depth, f0 = clamp(l.fwd, -half, half), d = Math.hypot(l.right, dy, l.fwd - f0), k = clamp(1.25 - d / 42); if (k <= 0) return; const ps = this.ps, h = headingVec(p.heading);
    for (let j = 0; j < 40 * k; j++) { const f = clamp(f0 + (R() + R() - 1) * 26, -half, half), w = SUB.beam * 0.5 * Math.sqrt(Math.max(0.05, 1 - (f / (half * 1.06)) ** 2)), o = side * w * rr(0.6, 1.05), y = -p.depth + rr(-3.2, 1.4); ps.spawn(P.rust, p.x + h.x * f - h.z * o, y, p.z + h.z * f + h.x * o, -h.z * side * rr(0.3, 1.6), rr(-0.5, 0.3), h.x * side * rr(0.3, 1.6), rr(0.6, 1.3), R() * 0.2); }
    if (k > 0.3) this.jobs.push({ t: 0, life: 2 + 5 * k, f: f0, side, k, acc: 0, p }); if (this.jobs.length > 6) this.jobs.shift(); this.onKnock?.(side, Math.sign(dy) || 1, k, f0 / half);
  }
  /** charges that sink: a thread of bubbles stands above each drum and shows from where it comes */
  sink(dt, world, cam) {
    for (const c of world.depthCharges) { if (c.state !== 'sinking' || c.alive === false || Math.hypot(c.x - cam.position.x, c.y - cam.position.y, c.z - cam.position.z) > 260) continue; const deep = clamp(-c.y / 9), n = dt * (11 + 26 * (1 - deep)), q = world.t * 1.9 + c.id * 1.7; // much air at the surface, less below
      for (let k = n + R(); k > 1; k--) { const i = this.ps.spawn(P.bubs, c.x + 0.35 * Math.sin(q * 0.7) + rr(-0.25, 0.25), c.y + rr(0.2, 0.9), c.z + rr(-0.25, 0.25), rr(-0.35, 0.35), rr(-1.6, 0.2), rr(-0.35, 0.35), rr(0.42, 0.8)); this.ps.buoy[i] *= rr(0.25, 0.8); this.ps.life[i] *= rr(0.9, 1.5); } }
  }
  update(dt, cam, uw) {
    const u = this.u, g = this.g.array, h = this.h.array, pc = cam.position; let any = false, best = 0; u.uBoomCol.value.set(0, 0, 0); this.shock.w = 0;
    for (let i = 0; i < POOL; i++) {
      const b = this.pool[i], o = i * 4; h[o + 1] = 0; if (!b.on) continue; b.t += dt; const { t, T, Rm } = b;
      const u1 = t / T, u2 = (t - T) / (T * 0.72), second = u1 >= 1; let r, tear, al; // two pulses, the second one smaller and already in rags
      if (!second) { r = Rm * Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(0.94, u1 * 0.94 + 0.03))), 0.55); tear = 0.02 + 0.30 * u1 ** 3; al = 0.95; } else { r = Rm * 0.62 * Math.pow(Math.max(0, Math.sin(Math.PI * clamp(u2 * 0.8 + 0.12))), 0.5); tear = 0.36; al = clamp(1 - u2 * 1.5) * 0.8; }
      b.y += dt * (second ? 3.4 : 1.2); if (uw) { if (b.stage === 0 && u1 > 0.72) { b.stage = 1; this.froth(b, 0.55); } if (b.stage === 1 && second) { b.stage = 2; this.froth(b, 1); } }
      const front = t * SPEED, p = b.player; if (p && !b.hit && uw) { const d = Math.hypot(p.x - b.x, p.z - b.z, p.depth + b.y); if (front > Math.max(0, d - 24)) { b.hit = true; this.shake(b, p); } }
      // light: white-hot for a moment, a second weaker blink when the globe has fallen in
      const I = 2100 * Math.exp(-t * 11) + 420 * Math.exp(-(((t - T) / 0.055) ** 2)); if (I > best) { best = I; u.uBoomPos.value.set(b.x, b.y, b.z); const w = Math.exp(-t * 14); u.uBoomCol.value.set(0.55 + 0.35 * w, 0.92, 0.9).multiplyScalar(I * 0.001); }
      const d = this.c.set(b.x - pc.x, b.y - pc.y, b.z - pc.z).length(), s = clamp(1.05 - front / 150) * clamp(1.4 - d / 220) * clamp((front - 5) / 12); if (s > 0.01 && uw && t < 1.6) { this.v.set(b.x, b.y, b.z).project(cam); if (this.v.z < 1) { const q = front / Math.max(4, d) / Math.tan(cam.fov * Math.PI / 360) * 0.5; if (s * 0.03 > this.shock.w) this.shock.set(this.v.x * 0.5 + 0.5, this.v.y * 0.5 + 0.5, q, s * 0.03); } }
      if (t > 3) { b.on = false; b.hit = false; } if (al > 0) { any = true; g[o] = b.x; g[o + 1] = b.y; g[o + 2] = b.z; g[o + 3] = r; h[o] = b.seed; h[o + 1] = al; h[o + 2] = tear; h[o + 3] = clamp(u1 * 0.9); }
    }
    this.mesh.visible = any && uw; this.g.needsUpdate = this.h.needsUpdate = true;
    for (let j = this.jobs.length - 1; j >= 0; j--) { const q = this.jobs[j]; q.t += dt; if (q.t > q.life) { this.jobs.splice(j, 1); continue; } if (!uw) continue; // air leaks from a sprung seam for some seconds
      const p = q.p, hv = headingVec(p.heading); q.acc += dt * 26 * q.k * (1 - q.t / q.life); while (q.acc > 1) { q.acc -= 1; const f = q.f + rr(-1.2, 1.2), o = q.side * SUB.beam * 0.42; this.ps.spawn(P.bubs, p.x + hv.x * f - hv.z * o, -p.depth + rr(0, 1), p.z + hv.z * f + hv.x * o, hv.x * p.speed * 0.4 + rr(-0.5, 0.5), rr(1, 3), hv.z * p.speed * 0.4 + rr(-0.5, 0.5), rr(0.5, 1.1)); } }
  }
  reset() { for (const b of this.pool) b.on = b.hit = false; this.jobs.length = 0; this.shock.w = 0; }
  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
