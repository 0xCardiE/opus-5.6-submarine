// Threads of smoke behind burning fragments: thin, pale and uneven, narrow at the piece, wider and clearer with age, carried away by the wind.
// Each thread is one ribbon that faces the camera, all of them in one mesh, so that there are no single puffs to see. Most fragments leave none.
import * as THREE from 'three';
import { FOG_GLSL } from '../core/env.js';
import { MAX_FIRES } from './particles.js';
import { NOISE } from './surface.js';

const N = 22, M = 38, STEP = 0.075, ST = 12, R = Math.random, rr = (a, b) => a + (b - a) * R(); // threads, points in one, seconds between two points, numbers per vertex
const VS = FOG_GLSL + /* glsl */`
attribute vec4 i0,i1,i2; uniform float uPx; uniform vec4 uFireP[${MAX_FIRES}]; uniform vec3 uFireC[${MAX_FIRES}];
varying vec4 vA; varying float vAl; varying vec3 vL,vS,vT;
void main(){ vec3 P=i0.xyz, tc=cameraPosition-P; float d=length(tc); vec3 s=cross(i1.xyz,tc); float sl=length(s); s=sl>1e-4?s/sl:vec3(1.,0.,0.);
  float w=i1.w, ww=max(w,d*uPx*1.3); vec3 wp=P+s*i0.w*ww; vA=vec4(i0.w,i2.y,i2.z,i2.w); vAl=i2.x*pow(w/ww,.6)*smoothstep(1.,5.,d)*(1.-uCamUnder); // never thinner than a pixel: weaker instead
  vL=uKeyColor*.42+skSky(vec3(0.,1.,0.))*.5+skSky(normalize(vec3(-tc.x,.12*d,-tc.z)))*.3;
  for(int i=0;i<${MAX_FIRES};i++){ if(uFireP[i].w<=0.) continue; vec3 l=uFireP[i].xyz-P; float r=uFireP[i].w; vL+=uFireC[i]*.3*(r*r/(dot(l,l)+r*r*.5)); }
  vS=skFog(vec3(0.),P); vT=max(skFog(vec3(1.),P)-vS,0.); gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.); }`;
const FS = NOISE + /* glsl */`
varying vec4 vA; varying float vAl; varying vec3 vL,vS,vT;
void main(){ float v=vA.x, l=vA.y, sd=vA.z, t=vA.w; float n=fb(vec2(l*.33+sd,v*.8+sd*3.+t*.2)), f=vn(vec2(l*1.7-sd,v*2.3+sd)); // long wisps and fine grain, both run along the thread
  float a=vAl*smoothstep(1.,.15,abs(v+(n-.47)*.7))*smoothstep(.08+.13*min(t,2.),.56,n+.22*f); if(a<.003) discard;
  vec3 c=vL*vec3(.60,.59,.58)*(.8+.4*f); gl_FragColor=vec4(c*a*vT+vS*a,a); }`;

export class Threads {
  constructor(ctx, fires) {
    this.list = Array.from({ length: N }, () => ({ on: false, b: null, n: 0, head: 0, p: new Float32Array(M * 10) })); // x y z, own drift x y z, age, width, density, way along the thread
    const g = this.geo = new THREE.BufferGeometry(), idx = []; this.buf = new THREE.InterleavedBuffer(new Float32Array(N * (M + 1) * 2 * ST), ST); this.buf.setUsage(THREE.DynamicDrawUsage);
    for (let k = 0; k < 3; k++) g.setAttribute('i' + k, new THREE.InterleavedBufferAttribute(this.buf, 4, k * 4)); g.setAttribute('position', g.attributes.i0);
    for (let k = 0; k < N; k++) for (let j = 0; j < M; j++) { const a = (k * (M + 1) + j) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setIndex(idx); g.setDrawRange(0, 0);
    this.uPx = { value: 0.001 }; this.mat = new THREE.ShaderMaterial({ uniforms: { ...ctx.env.uniforms, ...fires, uPx: this.uPx }, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    const m = this.mesh = new THREE.Mesh(g, this.mat); m.frustumCulled = false; m.renderOrder = 29; m.visible = false; const z = new THREE.Vector2(); m.onBeforeRender = (r, s, c) => { this.uPx.value = 1 / (c.projectionMatrix.elements[5] * r.getDrawingBufferSize(z).y); };
  }
  /** a flying piece of props.js gets a thread; k = how strong, 0..1. When all are in use the piece leaves none */
  follow(b, k = 1) { const q = this.list.find((o) => !o.on); if (!q) return; q.on = true; q.b = b; q.bt = b.t; q.n = 0; q.head = 0; q.acc = STEP; q.len = 0; q.t = 0; q.k = k * (0.35 + 0.65 * Math.sqrt(R())); q.feed = rr(1, 3.2) * (0.5 + 0.5 * k); q.life = rr(1.9, 3.6); q.w = rr(0.09, 0.17) * (0.8 + 0.25 * Math.min(2, b.s)); q.sp = rr(0.3, 0.65); q.seed = R() * 40; }
  reset() { for (const q of this.list) q.on = false; }
  _point(q, b, back) { // where the piece was `back` seconds ago. Slow waves along the thread keep neighbours together while it frays
    const i = (q.head = (q.head + M - 1) % M) * 10, p = q.p, s = q.len * 0.13 + q.seed, v = Math.hypot(b.vx, b.vy, b.vz); p[i + 9] = q.len; q.len += v * STEP; if (q.n < M) q.n++;
    p[i] = b.x - b.vx * back; p[i + 1] = b.y - b.vy * back; p[i + 2] = b.z - b.vz * back; p[i + 3] = b.vx * 0.05 + Math.sin(s) * 0.7 + Math.sin(s * 2.7) * 0.3; p[i + 4] = b.vy * 0.04 + 0.35 + Math.sin(s * 1.6 + 2) * 0.4; p[i + 5] = b.vz * 0.05 + Math.cos(s * 1.2) * 0.7 + Math.sin(s * 3.1) * 0.3;
    p[i + 6] = back; p[i + 7] = 0.65 + 0.7 * Math.abs(Math.sin(s * 1.9)); p[i + 8] = 0.45 + 0.55 * Math.sin(s * 2.3 + q.seed) ** 2; }
  update(dt, wx, wz) {
    const d = this.buf.array; let live = 0;
    for (const q of this.list) {
      if (!q.on) continue; const b = q.b, p = q.p; q.t += dt;
      if (b) { if (!b.on || b.wet || b.t < q.bt || q.t > q.feed) q.b = null; else { q.bt = b.t; q.acc += dt; } }
      const dr = 1 - Math.exp(-0.9 * dt); for (let j = 0; j < q.n; j++) { const i = ((q.head + j) % M) * 10; p[i + 6] += dt; const g = Math.min(1.2, 0.5 + Math.max(0, p[i + 1]) * 0.006); p[i] += p[i + 3] * dt; p[i + 1] += p[i + 4] * dt; p[i + 2] += p[i + 5] * dt; p[i + 3] += (wx * g - p[i + 3]) * dr; p[i + 5] += (wz * g - p[i + 5]) * dr; }
      if (q.b) while (q.acc >= STEP) { q.acc -= STEP; this._point(q, b, q.acc); }
      while (q.n && p[((q.head + q.n - 1) % M) * 10 + 6] > q.life) q.n--; if (!q.n) { q.on = false; q.b = null; continue; }
      let o = live * (M + 1) * 2 * ST, len = q.len, lx = 0, ly = 0, lz = 0, tx = 0, ty = 1, tz = 0, some = false; live++;
      for (let j = 0; j <= M; j++) { // the piece itself, then the points from new to old; what is left over lies on the last one
        const at = q.b ? j - 1 : j, e = Math.min(at, q.n - 1), i = ((q.head + Math.max(0, e)) % M) * 10, hd = at < 0, x = hd ? b.x : p[i], y = hd ? b.y : p[i + 1], z = hd ? b.z : p[i + 2];
        if (at < q.n && some) { const ux = lx - x, uy = ly - y, uz = lz - z, l = Math.hypot(ux, uy, uz); if (l > 1e-3) { tx = ux / l; ty = uy / l; tz = uz / l; } } else if (hd) { const l = Math.hypot(b.vx, b.vy, b.vz) || 1; tx = b.vx / l; ty = b.vy / l; tz = b.vz / l; }
        lx = x; ly = y; lz = z; some = true; if (!hd) len = p[i + 9]; const age = hd ? 0 : p[i + 6], u = Math.min(1, age / q.life), w = (q.w + q.sp * Math.pow(age, 0.8)) * (hd ? 0.8 : 0.4 + 0.6 * p[i + 7]), al = at >= q.n - 1 || y < 0.1 ? 0 : 0.95 * q.k * (hd ? 0.8 : p[i + 8]) * (1 - u) ** 1.5 / (1 + 0.55 * age);
        for (let s = -1; s < 2; s += 2) { d[o++] = x; d[o++] = y; d[o++] = z; d[o++] = s; d[o++] = tx; d[o++] = ty; d[o++] = tz; d[o++] = w; d[o++] = al; d[o++] = len; d[o++] = q.seed; d[o++] = age; }
      }
    }
    this.mesh.visible = live > 0; this.geo.setDrawRange(0, live * M * 6); if (live) { this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, live * (M + 1) * 2 * ST); this.buf.needsUpdate = true; }
  }
  dispose() { this.geo.dispose(); this.mat.dispose(); }
}
