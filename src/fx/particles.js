// One pool, one draw call: every puff, jet, flame, spark, tracer and glow is an instanced billboard with premultiplied blending,
// sorted back to front on the CPU. Six-way lit from the env key light, sky, sea bounce, star shell and up to 6 fires.
import * as THREE from 'three';
import { FOG_GLSL } from '../core/env.js';
import { GRID } from './bake.js';
export const K = { SMOKE: 0, JET: 1, MIST: 2, FLAME: 3, GLOW: 4, STREAK: 5, CHUTE: 6, FROTH: 7 };   // FROTH: a swarm of air bubbles under water
export const MAX_FIRES = 6;
const VS = FOG_GLSL + /* glsl */`
attribute vec4 i0,i1,i2,i3,i4,i5;
uniform vec4 uFireP[${MAX_FIRES}]; uniform vec3 uFireC[${MAX_FIRES}]; uniform vec3 uFlarePos,uFlareColor;
varying vec2 vQ; varying vec4 vCell; flat varying vec3 cR,cL,cT,cD,cF,cB; flat varying vec3 vFogS,vFogT; flat varying vec4 vCol; flat varying vec4 vMisc; varying vec2 vY; varying vec4 vDk; uniform mat4 uDeckInv; uniform vec4 uDeckBox;
vec3 R_,U_,F_;
void addL(vec3 l,vec3 c){ vec3 w=vec3(dot(l,R_),dot(l,U_),dot(l,F_)); vec3 s=w*w; if(w.x>0.) cR+=c*s.x; else cL+=c*s.x; if(w.y>0.) cT+=c*s.y; else cD+=c*s.y; if(w.z>0.) cF+=c*s.z; else cB+=c*s.z; }
void main(){
  vec3 P=i0.xyz; float size=i0.w; vec3 tc=cameraPosition-P; float dist=length(tc); F_=tc/max(dist,.01);
  float len=length(i1.xyz); vec2 q=position.xy*(i4.x<.5?vec2(.84):i4.x<1.5?vec2(.66,1.):i4.x<2.5?vec2(.88):i4.x<3.5?vec2(.66,1.):vec2(1.)); vec3 off; // trimmed to the painted part of the cell
  if(len>.001){ // stretched along an axis; stays at least as long as it is wide
    vec3 ax=i1.xyz/len; vec3 s=cross(ax,F_); float sl=length(s); s=sl>.02?s/sl:vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);
    U_=normalize(cross(F_,s)); R_=s; float h=max(size,len*sl); if(dot(U_,ax)<0.){U_=-U_;R_=-R_;} off=R_*q.x*size*(i1.w<0.?-1.:1.)+U_*q.y*h;
  } else {
    vec3 cu=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]); vec3 r=normalize(cross(cu,F_)); vec3 u=cross(F_,r); float c=cos(i1.w),s=sin(i1.w); R_=r*c+u*s; U_=u*c-r*s; off=(R_*q.x+U_*q.y)*size;
  }
  vec3 wp=P+off; vQ=q; vCol=i2; vMisc=vec4(i4.x,i3.z,i3.w,i4.y);
  float under=i4.w; float a=i2.a*(under==uCamUnder?1.:0.);
  if(i4.x<3.5||i4.x>6.5) a*=smoothstep(size*.35,size*1.5+.6,dist);           // never blind the camera, saves overdraw
  vCol.a=a;
  float g=${GRID}.; vCell=vec4(mod(i3.x,g),floor(i3.x/g),mod(i3.y,g),floor(i3.y/g));
  cR=cL=cT=cD=cF=cB=vec3(0.);
  if(under>.5&&(i4.x<3.5||i4.x>5.5)){ // below the surface: soft light from above, and the flash of a depth charge
    vec3 w=uWaterScatter*vec3(14.,3.3,3.0)+uKeyColor*.014; cT+=w*1.25; cR+=w*.55; cL+=w*.55; cF+=w*.6; cB+=w*.5; cD+=w*.16;
    if(uBoomCol.g>0.){ vec3 l=uBoomPos-P; float d2=dot(l,l); addL(l/sqrt(d2+1.),uBoomCol*700./(d2+30.+size*size)); cF+=uBoomCol*60./(d2+30.); }
  } else if(i4.x<3.5||i4.x>5.5){
    vec3 n=i5.xyz; float nl=length(n), wrapK=mix(1.,.30+.70*smoothstep(-.8,.7,dot(n,uKeyDir)/max(nl,.01)),min(nl,1.));
    addL(uKeyDir,uKeyColor*1.05*wrapK);
    vec3 zen=skSky(vec3(0.,1.,0.)), hor=skSky(normalize(vec3(-F_.x,.12,-F_.z))), hor2=skSky(normalize(vec3(F_.x,.12,F_.z)));
    vec3 sideA=mix(hor,hor2,.5)*.75+zen*.2, top=zen*.95+hor*.25, bot=uWaterDeep+hor*.10+uKeyColor*max(uKeyDir.y,0.)*.02; float amb=.62*mix(1.,.8,min(nl,1.));
    cR+=(sideA)*amb*.55; cL+=(sideA)*amb*.55; cT+=(U_.y>0.?top:bot)*amb; cD+=(U_.y>0.?bot:top)*amb; cF+=hor2*amb*.5; cB+=hor*amb*.4;
    for(int i=0;i<${MAX_FIRES};i++){ if(uFireP[i].w<=0.) continue; vec3 d=uFireP[i].xyz-P; float r=uFireP[i].w, d2=dot(d,d); addL(d/sqrt(d2+1.),uFireC[i]*(1.-.93*clamp(i3.z*1.6,0.,1.))*(r*r/(d2+r*r*.5+size*size*.3))); }
    { vec3 d=uFlarePos-P; float d2=dot(d,d); addL(d/sqrt(d2+1.),uFlareColor*(14000./(d2+14000.))); }
  }
  vFogS=skFog(vec3(0.),P); vFogT=max(skFog(vec3(1.),P)-vFogS,0.);
  vY=vec2(wp.y*(uCamUnder>.5?-1.:1.),max(i4.z*size,.05));
  vec4 mv=viewMatrix*vec4(wp,1.); gl_Position=projectionMatrix*mv;
  vDk=vec4((uDeckInv*vec4(wp,1.)).xyz,uDeckBox.w);
  float b=min(.4,(i5.w*size)/max(-mv.z,.5))*(1.-uDeckBox.w*(1.-smoothstep(14.,40.,-mv.z))); vec4 c2=projectionMatrix*vec4(mv.xyz*(1.-b),1.); if(c2.w>.3) gl_Position.z=c2.z/c2.w*gl_Position.w; // pulled to the viewer: hides hull intersections
  if(a<.003) gl_Position=vec4(2.,2.,2.,1.);
}`;
const FS = /* glsl */`
uniform sampler2D uSmA,uSmB,uSpA,uSpB; uniform float uEmis;
varying vec2 vQ; varying vec4 vCell; flat varying vec3 cR,cL,cT,cD,cF,cB; flat varying vec3 vFogS,vFogT; flat varying vec4 vCol; flat varying vec4 vMisc; varying vec2 vY; varying vec4 vDk; uniform vec4 uDeckBox;
vec3 fire(float t){ t=max(t,0.); return vec3(1.,.22,.03)*(t*t*2.4)+vec3(1.,.58,.2)*pow(t,5.)*2.2; }  // soot black-body, dark red to yellow-white
void main(){
  float kind=vMisc.x, heat=vMisc.y, ero=vMisc.w; vec3 emi=vec3(0.), lit=vec3(0.); float al=0.;
  if(kind<3.5){
    vec2 uv=clamp(vQ*.5+.5,.004,.996); vec2 u0=(vCell.xy+uv)/${GRID}., u1=(vCell.zw+uv)/${GRID}.; vec2 gx=dFdx(uv)/${GRID}., gy=dFdy(uv)/${GRID}.; vec4 a,b; float f=vMisc.z;
    bool sm=kind<.5; a=sm?mix(textureGrad(uSmA,u0,gx,gy),textureGrad(uSmA,u1,gx,gy),f):mix(textureGrad(uSpA,u0,gx,gy),textureGrad(uSpA,u1,gx,gy),f);
    if((a.a-ero)*vCol.a<.004) discard;
    vec2 un=f<.5?u0:u1; b=sm?textureGrad(uSmB,un,gx,gy):kind>2.5?mix(textureGrad(uSpB,u0,gx,gy),textureGrad(uSpB,u1,gx,gy),f):textureGrad(uSpB,un,gx,gy);
    al=clamp((a.a-ero)/(1.-ero*.6),0.,1.);
    lit=a.r*cR+a.g*cT+a.b*cB+b.r*cL+b.g*cD+b.b*cF;
    if(kind>2.5){ emi=fire(b.a*heat*1.25)*al; al*=.25; }
    else emi=fire(b.a*heat*1.5-max(0.,.25-heat*.2))*al*step(.01,heat);
  } else if(kind<4.5){ float r=length(vQ); float q=max(0.,1.-r); float g=.22*q*q*q+.78*pow(q,7.)*1.6; emi=vCol.rgb*heat*g; al=0.; }
  else if(kind<5.5){ float g=exp(-vQ.x*vQ.x*5.)*smoothstep(1.,.1,abs(vQ.y))*smoothstep(1.,.6,abs(vQ.x)); emi=vCol.rgb*heat*g; }
  else if(kind>6.5){ // froth: a ragged body of fine foam with single bubbles in and around it, thinner with age
    vec2 p=vQ; float r=length(p), u=ero; vec2 sd=vec2(vCell.x*3.1+vCell.y*1.7,vCell.y*5.3); vec4 a=texture2D(uSpA,(vec2(floor(mix(1.,6.9,u)),2.+step(4.,vCell.x))+clamp(p*.42+.5,.01,.99))/${GRID}.); float px=fwidth(p.x)+1e-4;
    float body=smoothstep(.98,.25,r+(.5-a.a)*.5)*mix(.62,.20,sqrt(u)); vec2 bl=vec2(0.);
    for(int k=0;k<2;k++){ float n=(k==0?4.5:10.)*mix(1.,2.3,u); vec2 g=p*n+sd*float(k+1), c=floor(g), f=fract(g)-.5; vec3 h=fract(sin(vec3(dot(c,vec2(127.1,311.7)),dot(c,vec2(269.5,183.3)),dot(c,vec2(419.2,371.9))))*43758.5453);
      float R=.08+.26*h.z*h.z*h.z, l=length(f-(h.xy-.5)*(1.-2.*R))/R, e=px*n/R; float on=step(.22+.45*r,h.x*.5+h.y*.5+.18)*smoothstep(1.02,.82,length((c+.5-sd*float(k+1))/n)), aa=clamp(1.6/max(e*3.,1.6),0.,1.);
      float ring=smoothstep(1.+e,1.-e,l)*(.5+.5*smoothstep(.45,.92,l)), hi=smoothstep(.42,.08,length((f-(h.xy-.5)*(1.-2.*R))/R-vec2(-.28,.38))); bl=max(bl,vec2(ring,hi)*on*mix(.35,1.,aa)); }
    al=clamp(max(body,bl.x*.85),0.,1.); float t=.5+.5*p.y; vec3 s=cT*(.35+.65*t)+cD*(1.-t)+(cR*(.5+.5*p.x)+cL*(.5-.5*p.x))*.7+cF*.6+cB*.25; lit=s*(.6+.45*a.a+1.1*bl.y+.25*bl.x); }
  else { vec2 p=vQ; float r=length(vec2(p.x,(p.y-.25)*1.15)); float dome=smoothstep(.62,.58,r)*smoothstep(.2,.24,p.y+.05*cos(p.x*24.)); float ln=0.; for(int i=0;i<5;i++){ float x0=(float(i)-2.)*.26; float t=clamp((p.y+.95)/1.17,0.,1.); ln=max(ln,smoothstep(.035,.0,abs(p.x-x0*t))*step(p.y,.24)); }
    al=max(dome*.92,ln*.5); lit=(cT+cR+cL+cF+cB)*.4+cD*(.5+.4*p.x*p.x); }
  float soft=smoothstep(-.02,1.,vY.x/vY.y); if(vMisc.x>3.5) soft=1.;
  if(vDk.w>.5){ vec3 q=vDk.xyz; float e=.35; soft*=1.-(1.-smoothstep(uDeckBox.x,uDeckBox.x+e,abs(q.x)))*smoothstep(uDeckBox.y-e,uDeckBox.y,q.z)*(1.-smoothstep(uDeckBox.z,uDeckBox.z+e,q.z))*(1.-smoothstep(5.8,6.5,q.y)); } // the bulwark keeps mist out of the bridge, else its sheets cut through the steel
  al*=vCol.a*soft; emi*=vCol.a*soft*uEmis; if(al+dot(emi,vec3(1.))<.0025) discard;
  vec3 c=lit*vCol.rgb*step(kind,3.5)+lit*step(5.5,kind)*vCol.rgb;
  gl_FragColor=vec4((c*al+emi)*vFogT+vFogS*al,al);
}`;

const FIELDS = ['x','y','z','vx','vy','vz','age','life','s0','s1','sp','ax','ay','az','sl','rot','vr','r','g','b','a','fi','fo','drag','grav','buoy','wind','heat','cool','kind','cell','soft','nx','ny','nz','under','push','ero','tr'];
/** static preset -> all numbers; colours are albedo (or tint for glows) */
export const preset = (o) => ({ kind: 0, life: 4, s0: 1, s1: 4, sp: 0.6, col: [0.6, 0.6, 0.6], a: 0.6, fi: 0.05, fo: 0.4, drag: 0.5, grav: 0, buoy: 0, wind: 1, heat: 0, cool: 1, soft: 0.5, spin: 0.15, under: 0, push: 0.6, ero: 0, tr: 0, ...o });
const BUCKETS = 4096, ST = 24;
export class Particles {
  constructor(ctx, atlas, max, extra) {
    this.max = max; this.n = 0; this.ctx = ctx; this.f = {}; for (const k of FIELDS) this[k] = this.f[k] = new Float32Array(max); this.cols = FIELDS.map((k) => this[k]);
    this.imm = 320; this.total = max + this.imm; this.nImm = 0; this.immData = new Float32Array(this.imm * ST);
    this.buf = new THREE.InstancedInterleavedBuffer(new Float32Array(this.total * ST), ST); this.buf.setUsage(THREE.DynamicDrawUsage);
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    for (let i = 0; i < 6; i++) g.setAttribute('i' + i, new THREE.InterleavedBufferAttribute(this.buf, 4, i * 4));
    g.instanceCount = 0; this.geo = g;
    this.uniforms = { ...ctx.env.uniforms, ...extra, uSmA: { value: atlas.smoke[0] }, uSmB: { value: atlas.smoke[1] }, uSpA: { value: atlas.spray[0] }, uSpB: { value: atlas.spray[1] }, uEmis: { value: 1 } };
    this.mat = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 30;
    this.count = new Uint32Array(BUCKETS + 1); this.key = new Uint16Array(this.total); this.order = new Uint32Array(this.total);
    this.cover = 0; this.windX = 0; this.windZ = 0; this.rnd = 1;
  }
  rand() { this.rnd = (Math.imul(this.rnd, 1664525) + 1013904223) >>> 0; return this.rnd / 4294967296; }
  /** returns the slot; tweak fields right after the call. scale multiplies sizes, delay in seconds */
  spawn(p, x, y, z, vx, vy, vz, scale = 1, delay = 0) {
    let i = this.n; if (i >= this.max) { i = Math.floor(this.rand() * this.max); } else this.n++;
    const q = this.rand(), q2 = this.rand();
    this.x[i] = x; this.y[i] = y; this.z[i] = z; this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz; this.age[i] = -delay; this.life[i] = p.life * (0.75 + 0.5 * q);
    this.s0[i] = p.s0 * scale; this.s1[i] = p.s1 * scale; this.sp[i] = p.sp; this.ax[i] = this.ay[i] = this.az[i] = 0; this.sl[i] = 0; this.rot[i] = q2 * 6.283; this.vr[i] = (q - 0.5) * 2 * p.spin;
    const v = 0.9 + 0.2 * q2; this.r[i] = p.col[0] * v; this.g[i] = p.col[1] * v; this.b[i] = p.col[2] * v; this.a[i] = p.a; this.fi[i] = p.fi; this.fo[i] = p.fo;
    this.drag[i] = p.drag; this.grav[i] = p.grav; this.buoy[i] = p.buoy; this.wind[i] = p.wind; this.heat[i] = p.heat; this.cool[i] = p.cool; this.kind[i] = p.kind;
    this.cell[i] = p.kind === 0 ? Math.floor(q * 3.999) : p.kind === 1 ? Math.floor(q * 15.999) : p.kind === 2 ? 16 + 8 * Math.floor(q * 1.999) : q * 32;
    this.soft[i] = p.soft; this.nx[i] = this.ny[i] = this.nz[i] = 0; this.under[i] = p.under; this.push[i] = p.push; this.ero[i] = p.ero; this.tr[i] = p.tr; return i;
  }
  axis(i, x, y, z, rate) { const l = Math.hypot(x, y, z) || 1; this.ax[i] = x / l; this.ay[i] = y / l; this.az[i] = z / l; this.sl[i] = rate; return i; }
  normal(i, x, y, z) { this.nx[i] = x; this.ny[i] = y; this.nz[i] = z; return i; }
  /** one-frame sprite: tracers, lenses, flares. ax.. = half-length axis vector (0 = round) */
  now(kind, x, y, z, size, r, g, b, a, heat, ax = 0, ay = 0, az = 0, push = 0.5) {
    if (this.nImm >= this.imm) return; const d = this.immData; let o = this.nImm++ * ST;
    d[o++] = x; d[o++] = y; d[o++] = z; d[o++] = size; d[o++] = ax; d[o++] = ay; d[o++] = az; d[o++] = 0; d[o++] = r; d[o++] = g; d[o++] = b; d[o++] = a;
    d[o++] = 0; d[o++] = 0; d[o++] = heat; d[o++] = 0; d[o++] = kind; d[o++] = 0; d[o++] = 0.2; d[o++] = 0; d[o++] = 0; d[o++] = 0; d[o++] = 0; d[o] = push;
  }
  kill(i) { const l = --this.n; if (i !== l) for (const c of this.cols) c[i] = c[l]; }
  step(dt) {
    this.nImm = 0; const { x, y, z, vx, vy, vz, age, life, drag, grav, buoy, wind, kind, under, rot } = this, wx = this.windX, wz = this.windZ;
    for (let i = this.n - 1; i >= 0; i--) {
      const t = (age[i] += dt); if (t < 0) continue;
      if (t >= life[i] || (grav[i] > 0 && kind[i] !== 1 && y[i] < -3 && vy[i] < 0)) { this.kill(i); continue; }
      const k = Math.exp(-drag[i] * dt), w = wind[i], gz = wind[i] > 0 ? Math.min(1.25, 0.55 + Math.max(0, y[i]) * 0.006) : 0; // wind grows with height
      const tx = wx * w * gz, tz = wz * w * gz;
      vx[i] = tx + (vx[i] - tx) * k; vz[i] = tz + (vz[i] - tz) * k; vy[i] = vy[i] * k + (buoy[i] / (1 + t * 0.12) - grav[i] * 9.81) * dt;
      if (under[i] > 0.5) { // eddies: neighbours drift together, the cloud curls instead of growing as a ball
        const s = 2.1 * Math.min(1, t) * dt, q = rot[i] * 0.25; vx[i] += Math.sin(y[i] * 0.42 + z[i] * 0.23 + t * 0.9 + q) * s; vz[i] += Math.cos(y[i] * 0.37 - x[i] * 0.21 - t * 0.8 + q) * s; vy[i] += Math.sin(x[i] * 0.31 + z[i] * 0.27 + t * 0.6 + q) * s * 0.7;
        if (y[i] > -0.4 && vy[i] > 0) vy[i] = 0; }
      x[i] += vx[i] * dt; y[i] += vy[i] * dt; z[i] += vz[i] * dt;
    }
  }
  upload(cam) {
    const m = cam.matrixWorld.elements, cx = m[12], cy = m[13], cz = m[14], { x, y, z, age, life, count, key, order } = this, n = this.n, tot = n + this.nImm;
    count.fill(0); const im = this.immData;
    for (let i = 0; i < tot; i++) { // counting sort on log distance, far first
      let k; if (i < n && age[i] < 0) k = BUCKETS; else {
        const dx = (i < n ? x[i] : im[(i - n) * ST]) - cx, dy = (i < n ? y[i] : im[(i - n) * ST + 1]) - cy, dz = (i < n ? z[i] : im[(i - n) * ST + 2]) - cz;
        k = BUCKETS - 1 - Math.min(BUCKETS - 1, Math.max(0, Math.floor(Math.log2(dx * dx + dy * dy + dz * dz + 1) * 135))); }
      key[i] = k; count[k]++;
    }
    this.cover = 0; let s = 0; const drawn = tot - count[BUCKETS]; for (let k = 0; k <= BUCKETS; k++) { const c = count[k]; count[k] = s; s += c; }
    for (let i = 0; i < tot; i++) order[count[key[i]]++] = i;
    const d = this.buf.array; let o = 0; const pj = cam.projectionMatrix.elements, area = pj[0] * pj[5], diag = Math.hypot(1 / pj[0], 1 / pj[5]);
    for (let j = 0; j < drawn; j++) {
      const i = order[j]; if (i >= n) { const b = (i - n) * ST; for (let q = 0; q < ST; q++) d[o++] = im[b + q]; continue; }
      const t = age[i], u = t / life[i], kd = this.kind[i], size = this.s0[i] + (this.s1[i] - this.s0[i]) * Math.pow(u, this.sp[i]);
      { const dx = x[i] - cx, dy = y[i] - cy, dz = z[i] - cz; const dp = -(dx * m[8] + dy * m[9] + dz * m[10]), d2 = dx * dx + dy * dy + dz * dz, rm = dp * diag + size; if (kd < 3.5 && dp > 0 && d2 - dp * dp < rm * rm) this.cover += Math.min(1.5, size * size * area / (d2 + 1)); }
      d[o++] = x[i]; d[o++] = y[i]; d[o++] = z[i]; d[o++] = size;
      const te = this.sl[i] * (1 - Math.exp(-t * 0.5)) * 2 + size; let ax = this.ax[i], ay = this.ay[i], az = this.az[i];
      if (this.tr[i] > 0) { const q = this.tr[i]; ax = this.vx[i] * q; ay = this.vy[i] * q; az = this.vz[i] * q; d[o++] = ax; d[o++] = ay; d[o++] = az; } else { d[o++] = ax * te; d[o++] = ay * te; d[o++] = az * te; }
      d[o++] = kd === 1 || kd === 3 ? this.rot[i] - 3.14 : this.rot[i] + this.vr[i] * t;
      const fi = this.fi[i], fo = this.fo[i]; let al = this.a[i]; if (u < fi) al *= u / fi; if (u > fo) { const q = 1 - (u - fo) / (1 - fo); al *= q * q * (3 - 2 * q); }
      d[o++] = this.r[i]; d[o++] = this.g[i]; d[o++] = this.b[i]; d[o++] = al;
      const c = this.cell[i];
      if (kd === 0) { const f = Math.min(14.999, Math.sqrt(u) * 15), a = Math.floor(f); d[o++] = c * 16 + a; d[o++] = c * 16 + a + 1; d[o++] = this.heat[i] * Math.exp(-t * this.cool[i]); d[o++] = f - a; }
      else if (kd === 2) { const f = Math.min(6.999, u * 7), a = Math.floor(f); d[o++] = c + a; d[o++] = c + a + 1; d[o++] = 0; d[o++] = f - a; }
      else if (kd === 3) { const f = (c + t * 26) % 32, a = Math.floor(f); d[o++] = 32 + a; d[o++] = 32 + (a + 1) % 32; d[o++] = this.heat[i]; d[o++] = f - a; }
      else { d[o++] = c; d[o++] = c; d[o++] = this.heat[i] * Math.exp(-t * this.cool[i]); d[o++] = 0; }
      d[o++] = kd; d[o++] = kd === 1 ? Math.min(0.8, this.ero[i] * u * u) : this.ero[i] * u; d[o++] = this.soft[i]; d[o++] = this.under[i];
      d[o++] = this.nx[i]; d[o++] = this.ny[i]; d[o++] = this.nz[i]; d[o++] = this.push[i];
    }
    this.geo.instanceCount = drawn; this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, drawn * ST); this.buf.needsUpdate = true; this.mesh.visible = drawn > 0;
  }
  dispose() { this.geo.dispose(); this.mat.dispose(); }
}
