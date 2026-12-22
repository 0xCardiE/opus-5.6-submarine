// Tiny modelling kit: everything goes into one big triangle soup (buildings) or one floating soup (buoys, junks), one draw call each.
import * as THREE from 'three';
import { HEAD, VERT_WAVES, envUniforms } from './shading.js';
export class Soup {
  constructor() { this.p = []; this.n = []; this.c = []; this.a = []; this.anchor = [0, 0, 0]; this.m = new THREE.Matrix4(); this.stack = []; this.v = [0, 1, 2, 3].map(() => new THREE.Vector3()); }
  /** run fn in a local frame: x,y,z position, yaw = heading (bow -z), pitch, roll */
  at(x, y, z, heading, fn, pitch = 0, roll = 0, s = 1) { this.stack.push(this.m); this.m = this.m.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, -heading, roll, 'YXZ')), new THREE.Vector3(s, s, s))); fn(this); this.m = this.stack.pop(); return this; }
  tri(a, b, c, col, e = 0) {
    const [A, B, C] = this.v; A.set(...a).applyMatrix4(this.m); B.set(...b).applyMatrix4(this.m); C.set(...c).applyMatrix4(this.m);
    const ux = B.x - A.x, uy = B.y - A.y, uz = B.z - A.z, vx = C.x - A.x, vy = C.y - A.y, vz = C.z - A.z; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz); if (l < 1e-9) return; nx /= l; ny /= l; nz /= l;
    for (const V of [A, B, C]) { this.p.push(V.x, V.y, V.z); this.n.push(nx, ny, nz); this.c.push(col[0], col[1], col[2], e); this.a.push(...this.anchor); }
  }
  quad(a, b, c, d, col, e) { this.tri(a, b, c, col, e); this.tri(a, c, d, col, e); }
  box(x, y, z, w, h, d, col, taper = 1, e) { // y = bottom
    const X = w / 2, Z = d / 2, x2 = X * taper, z2 = Z * taper, t = y + h; const P = [[x - X, y, z - Z], [x + X, y, z - Z], [x + X, y, z + Z], [x - X, y, z + Z], [x - x2, t, z - z2], [x + x2, t, z - z2], [x + x2, t, z + z2], [x - x2, t, z + z2]];
    for (const [a, b, c, d2] of [[1, 0, 4, 5], [2, 1, 5, 6], [3, 2, 6, 7], [0, 3, 7, 4], [7, 6, 5, 4]]) this.quad(P[a], P[b], P[c], P[d2], col, e);
  }
  gable(x, y, z, w, h, d, col, over = 0.3) { // ridge along z
    const X = w / 2 + over, Z = d / 2 + over, t = y + h; this.quad([x - X, y, z + Z], [x, t, z + Z], [x, t, z - Z], [x - X, y, z - Z], col); this.quad([x + X, y, z - Z], [x, t, z - Z], [x, t, z + Z], [x + X, y, z + Z], col); this.tri([x - X, y, z + Z], [x + X, y, z + Z], [x, t, z + Z], col); this.tri([x + X, y, z - Z], [x - X, y, z - Z], [x, t, z - Z], col);
  }
  cyl(x, y, z, r0, r1, h, n, col, cap = true, e) { for (let i = 0; i < n; i++) { const a = i / n * 6.28318, b = (i + 1) / n * 6.28318, p = (q, r, yy) => [x + Math.cos(q) * r, yy, z + Math.sin(q) * r]; this.quad(p(a, r0, y), p(a, r1, y + h), p(b, r1, y + h), p(b, r0, y), col, e); if (cap) this.tri([x, y + h, z], p(b, r1, y + h), p(a, r1, y + h), col, e); } }
  beam(a, b, r, col) { // square bar between two points
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), u = Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0), s = u.clone().cross(d).normalize().multiplyScalar(r), t = d.clone().cross(s).normalize().multiplyScalar(r);
    const c = (p, i, j) => [p[0] + s.x * i + t.x * j, p[1] + s.y * i + t.y * j, p[2] + s.z * i + t.z * j], k = [[1, 1], [-1, 1], [-1, -1], [1, -1]]; for (let i = 0; i < 4; i++) { const m = k[i], q = k[(i + 1) % 4]; this.quad(c(a, ...m), c(a, ...q), c(b, ...q), c(b, ...m), col); }
  }
  /** hull lofted from sections [z, halfBeam, deckY, keelY]; bow at -z */
  hull(sec, col, deck, under = col) { for (let i = 0; i + 1 < sec.length; i++) { const [z, b, y, k] = sec[i], [z2, b2, y2, k2] = sec[i + 1], w = y * 0.15, w2 = y2 * 0.15; for (const s of [1, -1]) { const Q = (a, bb, c, d, cc) => (s > 0 ? this.quad(a, bb, c, d, cc) : this.quad(d, c, bb, a, cc)); Q([s * b, y, z], [s * b2, y2, z2], [s * b2 * 0.94, w2, z2], [s * b * 0.94, w, z], col); Q([s * b * 0.94, w, z], [s * b2 * 0.94, w2, z2], [s * b2 * 0.5, k2, z2], [s * b * 0.5, k, z], under); } this.quad([-b, y, z], [-b2, y2, z2], [b2, y2, z2], [b, y, z], deck); }
    const cap = (q, f) => { const [z, b, y, k] = q; if (b < 0.05) return; const P = [[-b, y, z], [b, y, z], [b * 0.5, k, z], [-b * 0.5, k, z]]; if (f) P.reverse(); this.quad(...P, col); }; cap(sec[0], false); cap(sec[sec.length - 1], true); }
  build(ctx, floating) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('tint', new THREE.Float32BufferAttribute(this.c, 4));
    if (floating) g.setAttribute('anchor', new THREE.Float32BufferAttribute(this.a, 3)); // anchor.xz + size of the hull (m)
    const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, defines: floating ? { FLOATING: 1 } : {}, uniforms: envUniforms(ctx, floating ? ctx.waves.uniforms : {}), vertexShader: VS, fragmentShader: FS });
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; return mesh;
  }
}
export const FLOAT_GLSL = VERT_WAVES + /* glsl */`
void skFloat(vec3 an, inout vec3 p, inout vec3 nrm){ vec3 D,N; float j; vec2 q=an.xy; skWaves(q,an.z*1.5,D,N,j); skWaves(q-D.xz,an.z*1.5,D,N,j); N=normalize(mix(vec3(0.,1.,0.),N,.8)); vec3 r=p-vec3(q.x,0.,q.y);
  vec3 T=normalize(vec3(1.,0.,0.)-N*N.x), Bt=cross(T,N); mat3 m=mat3(T,N,Bt); r=m*r; nrm=m*nrm; p=vec3(q.x,D.y,q.y)+r; }`;
const VS = /* glsl */`
attribute vec4 tint; varying vec3 vP,vN,vL; varying vec4 vT;
#ifdef FLOATING
attribute vec3 anchor; ${FLOAT_GLSL}
#endif
void main(){ vec3 p=position,n=normal; vL=position;
#ifdef FLOATING
  skFloat(anchor,p,n);
#endif
  vP=p; vN=n; vT=tint; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
const FS = HEAD + /* glsl */`
varying vec3 vP,vN,vL; varying vec4 vT;
void main(){ vec3 n=normalize(vN); if(!gl_FrontFacing) n=-n; vec4 a=biplanar(vL/9.,n,8.), b=biplanar(vL/1.7,n,8.);
  vec3 alb=vT.rgb*(.55+.6*a.r+.3*b.g); alb=mix(alb,alb*vec3(.55,.42,.32),smoothstep(.5,.85,a.g*.7+a.b*.4)*.6);
  float wl=smoothstep(1.6,.2,vP.y+a.r); alb*=1.-.6*wl;
  vec3 c=skLit(alb,n,vP,1.,.55+.45*smoothstep(0.,5.,vP.y),.12+wl*.4)+vT.a*vec3(1.,.62,.28);
  gl_FragColor=vec4(skFog(c,vP),1.); }`;
/** glowing lamps. list: [{x,y,z,color:[r,g,b],size (m of the halo core), blink:[period,on,phase]|null, anchor:[x,z,size]|null}] */
export function createLamps(ctx, list) {
  const g = new THREE.BufferGeometry(), P = [], C = [], B = [], A = []; for (const l of list) { P.push(l.x, l.y, l.z); C.push(...l.color, l.size || 0.5); B.push(...(l.blink || [0, 1, 0])); A.push(...(l.anchor || [0, 0, 0])); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('tint', new THREE.Float32BufferAttribute(C, 4)); g.setAttribute('blink', new THREE.Float32BufferAttribute(B, 3)); g.setAttribute('anchor', new THREE.Float32BufferAttribute(A, 3));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...ctx.env.uniforms, ...ctx.waves.uniforms, uPx: { value: 700 } },
    vertexShader: FLOAT_GLSL + `attribute vec4 tint; attribute vec3 blink,anchor; varying vec3 vC; uniform float uTime,uPx,uFogDensity;
      void main(){ vec3 p=position,n=vec3(0.,1.,0.); if(anchor.z>0.) skFloat(anchor,p,n); float d=length(p-cameraPosition), on=1.; if(blink.x>0.) on=smoothstep(0.,.06,blink.y-fract(uTime/blink.x+blink.z)); on*=.88+.12*sin(uTime*7.+position.x*3.);
      vC=tint.rgb*on*exp(-d*uFogDensity*1.3); vec4 v=viewMatrix*vec4(p,1.); v.xyz*=1.-min(.02,3./d); gl_Position=projectionMatrix*v; float s=tint.a*uPx*projectionMatrix[1][1]/d; float s0=max(s,3.2); vC*=clamp(s*s/(s0*s0)*6.,.12,1.); gl_PointSize=min(s0,90.); }`,
    fragmentShader: 'varying vec3 vC; void main(){ vec2 q=gl_PointCoord*2.-1.; float r=dot(q,q); if(r>1.) discard; gl_FragColor=vec4(vC*(exp(-r*9.)*1.6+.12*(1.-r)),1.); }' });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 6; pts.onBeforeRender = (r) => { m.uniforms.uPx.value = (r.getRenderTarget()?.height || r.domElement.height) * 0.5; m.uniformsNeedUpdate = true; }; return pts;
}
