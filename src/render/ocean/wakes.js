import * as THREE from 'three';
import { clamp } from '../../core/math.js';
import { viewWedge } from './grid.js';
// Foam / wake maps. Everything (ship trails, torpedo tracks, hull contact, bow waves, splashes) is REDRAWN each frame from CPU history into two maps:
//  near  : world-aligned square around the camera (crisp wake behind the conning tower)
//  far   : polar map (azimuth inside the view wedge, log distance) -> detail follows the periscope zoom out to 9 km
// Texel: R fresh foam coverage, G aerated / smoothed water, B,A slope offset (x,z) of bow, Kelvin and ring waves.
export const NEAR_SIZE = 170, FAR_R0 = 28, FAR_R1 = 9000;
const ROWS = 34, PTS = 64, SPL = 192, HUL = 18;
export const MAP_UNIFORMS = () => ({ uNearC: { value: new THREE.Vector2() }, uFarO: { value: new THREE.Vector4(0, 0, 0, 1) } }); // far: origin xz, azimuth, half width
const MAP_VS = /* glsl */`
  uniform float uMode; uniform vec2 uNearC; uniform vec4 uFarO;
  float wrapA(float a){ return a-6.2831853*floor(a/6.2831853+.5); }
  vec4 toMap(vec2 p, vec2 centre){
    if(uMode<.5) return vec4((p-uNearC)*${(2 / NEAR_SIZE).toFixed(8)},0.,1.);
    vec2 d=p-uFarO.xy, c=centre-uFarO.xy; float rc=length(c), r=length(d);
    float ac=wrapA(atan(c.x,-c.y)-uFarO.z); float a=ac+wrapA(atan(d.x,-d.y)-uFarO.z-ac);
    return vec4(a/uFarO.w, log(max(r,1.)/${FAR_R0.toFixed(1)})/${Math.log(FAR_R1 / FAR_R0).toFixed(6)}*2.-1.,0.,1.);
  }`;
// exact world position of this map texel; the interpolated one is only right along straight edges (polar warp)
const MAP_FS = /* glsl */`uniform float uMode, uMapPx; uniform vec2 uNearC; uniform vec4 uFarO;
  vec2 texelW(vec2 w){ vec2 q=gl_FragCoord.xy/uMapPx*2.-1.; if(uMode<.5) return uNearC+q*${(NEAR_SIZE / 2).toFixed(4)};
    float a=uFarO.z+q.x*uFarO.w, r=${FAR_R0.toFixed(1)}*exp((q.y*.5+.5)*${Math.log(FAR_R1 / FAR_R0).toFixed(6)}); vec2 p=uFarO.xy+vec2(sin(a),-cos(a))*r; if(length(p-w)>6.+r*.4) discard; return p; }
`;
const blend = { transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor };
const gridGeo = (nx, ny) => { const g = new THREE.PlaneGeometry(2, 2, nx, ny), i = new THREE.InstancedBufferGeometry(); i.index = g.index; i.setAttribute('position', g.attributes.position); return i; };

export class Wakes {
  constructor(renderer, foamTex, quality) {
    this.r = renderer; const S = quality === 'low' ? 512 : 1024, o = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
    this.near = new THREE.WebGLRenderTarget(S, S, o); this.far = new THREE.WebGLRenderTarget(S, S, o); this.map = MAP_UNIFORMS(); this.wedge = {};
    this.scene = new THREE.Scene(); this.cam = new THREE.Camera(); this.uMode = { value: 0 }; this.time = { value: 0 };
    const common = { ...this.map, uMode: this.uMode, uMapPx: { value: S }, uT: this.time, tFoam: { value: foamTex } };
    // --- trails
    this.data = new Float32Array(PTS * 2 * ROWS * 4); this.tex = new THREE.DataTexture(this.data, PTS * 2, ROWS, THREE.RGBAFormat, THREE.FloatType);
    this.slots = Array.from({ length: ROWS }, (_, row) => ({ row, id: null, kind: 0, n: 0, total: 0, L: 1, B: 1, ds: 10, seen: 0, pts: new Float32Array(PTS * 6), used: -1 }));
    const tg = gridGeo(14, PTS - 1); this.iTrail = new THREE.InstancedBufferAttribute(new Float32Array(ROWS * 4), 4).setUsage(THREE.DynamicDrawUsage); tg.setAttribute('iA', this.iTrail);
    this.mTrail = new THREE.ShaderMaterial({ ...blend, uniforms: { ...common, tTrail: { value: this.tex } }, vertexShader: `${MAP_VS}
      uniform highp sampler2D tTrail; attribute vec4 iA; varying vec4 vS; varying vec4 vI; varying vec2 vD; varying vec2 vW;
      void main(){ int row=int(iA.x), j=int((.5-position.y*.5)*${(PTS - 1).toFixed(1)}+.5);
        vec4 a=texelFetch(tTrail,ivec2(j*2,row),0), b=texelFetch(tTrail,ivec2(j*2+1,row),0);   // a: x,z,s,age  b: dirx,dirz,speed,strength
        float hw=iA.w<.5?iA.z*1.1+a.z*.42:(iA.w<1.5?2.2+a.z*.010+(uMode>.5?length(a.xy-uFarO.xy)*uFarO.w*.004:0.):.9+a.z*.36);
        float q=position.x; q=sign(q)*pow(abs(q),1.5); vec2 rt=vec2(-b.y,b.x); vec2 p=a.xy+rt*q*hw;
        vS=vec4(a.z,q*hw,a.w,b.z); vI=vec4(iA.yzw,b.w); vD=b.xy; vW=p; gl_Position=toMap(p,a.xy); }`,
      fragmentShader: MAP_FS + /* glsl */`uniform sampler2D tFoam; uniform float uT; varying vec4 vS; varying vec4 vI; varying vec2 vD; varying vec2 vW;
      void main(){ vec2 pw=texelW(vW), dl=pw-vW; float s=max(vS.x-dot(dl,vD),0.), l=vS.y+dot(dl,vec2(-vD.y,vD.x)), al=abs(l), age=vS.z, V=abs(vS.w), L=vI.x, B=vI.y, str=vI.w; float foam=0., slick=0.; vec2 sl=vec2(0.);
        vec4 n=texture2D(tFoam,pw*.021), n2=texture2D(tFoam,vec2(s*.012,l*.05)); float ln=(n.b-.5)+(n2.a-.5);
        if(vI.z<.5){ // ship: turbulent stern wake + bow arms + Kelvin pattern
          float a=s-L*.93; float w=B*.40+max(a,0.)*.035+sqrt(max(a,0.))*.28; float ageA=max(age-L/max(V,.5),0.); float vf=smoothstep(.6,7.,V);
          float core=smoothstep(w*1.12,w*.5,al+ln*w*.95)*smoothstep(0.,L*.04+1.,a);
          float rim=exp(-pow((al-w*.86)/(w*.17+.4),2.))*smoothstep(0.,6.,a);
          float clot=clamp(.5+(texture2D(tFoam,vec2(l*.045+3.,s*.016)).b-.5)*2.6+(texture2D(tFoam,pw*.06).a-.5)*1.4,0.,1.3);
          foam+=(core*(.92*exp(-ageA/13.)*(.35+.65*clot)+.42*exp(-ageA/60.)*clot)+rim*.36*exp(-ageA/45.)*(.4+clot*.7))*vf;
          slick+=core*exp(-ageA/170.)*min(1.,.4+vf);
          float x=max(s-1.5,0.), bl=B*.5*smoothstep(0.,L*.2,s)+x*.17, bw=.5+x*.035; // breaking bow wave, peels off the stem
          float arm=exp(-pow((al-bl)/bw,2.)); float fr=smoothstep(1.,9.,V);
          foam+=arm*fr*(1.25*exp(-x/(L*.16+4.))+.35*exp(-x/(L*.7)))*(.7+ln*1.2);
          foam+=smoothstep(bl+bw,bl*.5,al)*fr*.5*exp(-x/(L*.22))*step(s,L);
          // exact stationary-phase Kelvin wake: phase = g/V^2 (x cos t + y sin t)/cos^2 t, two solutions (transverse, diverging) inside 19.47 deg
          float k0=9.81/max(V*V,.6), xx=max(s,1.), al2=al/xx; float D=1.-8.*al2*al2;
          if(D>0.&&V>.7){ float sd=sqrt(D), q=al2*4.; float env=smoothstep(2.,14.,s)*exp(-age/90.)*smoothstep(0.,.06,D+.02);
            for(int i=0;i<2;i++){ float t=i==0?(q>.001?(1.-sd)/q:al2):(1.+sd)/max(q,.02); float c2=1./(1.+t*t), c=sqrt(c2); float ph=k0*xx*(c-al2*t*c)/c2; float k=k0/c2;
              float amp=.8*min(B*.055,V*V*.02)*(i==0?.55:1.)/sqrt(1.+k0*xx*.35)*(1.+.8*exp(-D*9.)); amp=min(amp*k,.30); amp*=smoothstep(2.2,.7,fwidth(ph))*smoothstep(3.,1.5,t);
              sl+=(-vD*c+vec2(-vD.y,vD.x)*sign(l)*(-t*c))*amp*cos(ph)*env; }
            foam+=exp(-D*14.)*exp(-xx/(L*2.5+20.))*fr*.18; }
        } else if(vI.z<1.5){ // steam torpedo: the exhaust needs B seconds to rise, so the trail starts well behind the weapon; then it widens and fades
          float w0=.42+max(s-30.,0.)*.0032, w=uMode>.5?max(w0,length(pw-uFarO.xy)*uFarO.w*2./uMapPx*.9):w0, up=smoothstep(B*.55,B*1.25,age); float c=smoothstep(w*1.25,w*.35,al+ln*w*.8)*up*pow(w0/w,.55);
          float grain=clamp(.62+(texture2D(tFoam,vec2(s*.045,l*.16)).b-.5)*1.7+(n.a-.5)*1.3,.12,1.25);
          foam+=c*(1.05*exp(-age/16.)+.62*exp(-age/75.))*grain; slick+=c*(.9*exp(-age/80.)+2.2*exp(-max(age-B,0.)/11.)*grain);   // more than 1.6 of slick = stirred water that glows at night
        } else { // periscope feather
          float w=.16+sqrt(s)*.16; foam+=(smoothstep(w,w*.4,al+ln*w)*1.1*exp(-s/9.)+exp(-pow((al-s*.3-.12)/(.08+s*.025),2.))*.6*exp(-s/5.))*smoothstep(.5,3.,V)*smoothstep(0.,.3,s); }
        gl_FragColor=vec4(foam,slick,sl)*str; }` });
    // --- discs: splashes, explosions, addFoam()
    const sg = gridGeo(6, 6); this.iS1 = new THREE.InstancedBufferAttribute(new Float32Array(SPL * 4), 4).setUsage(THREE.DynamicDrawUsage); this.iS2 = new THREE.InstancedBufferAttribute(new Float32Array(SPL * 4), 4).setUsage(THREE.DynamicDrawUsage); sg.setAttribute('iA', this.iS1); sg.setAttribute('iB', this.iS2);
    this.mSplat = new THREE.ShaderMaterial({ ...blend, uniforms: common, vertexShader: `${MAP_VS}
      attribute vec4 iA, iB; varying vec2 vW; varying vec4 vA, vB; void main(){ vW=iA.xy+position.xy*2.1*iA.z; vA=iA; vB=iB; gl_Position=toMap(vW,iA.xy); }`,
      fragmentShader: MAP_FS + /* glsl */`uniform sampler2D tFoam; varying vec2 vW; varying vec4 vA, vB; // A: x,z,radius,strength  B: age 0..1, age s, kind, seed
      void main(){ vec2 vQ=(texelW(vW)-vA.xy)/vA.z; float r=length(vQ); vec2 w=vQ*vA.z; vec4 n=texture2D(tFoam,w*.017+vB.w), m=texture2D(tFoam,w*.05-vB.w); float e=(n.b-.5)*1.1+(m.a-.5)*.7; float a=vB.x, f, g; vec2 sl=vec2(0.);
        f=smoothstep(1.05,.45,r+e)*(1.-a)*(1.-a); g=smoothstep(1.1,.5,r+e*.5)*(1.-a);
        if(vB.z>.5){ float R=.55+.45*a; f+=exp(-pow((r+e*.3-R)/.12,2.))*.8*(1.-a)*exp(-a*2.5); f+=smoothstep(.5,0.,r)*exp(-vB.y*.35)*1.6;     // boil with an outer ring
          float rr=vB.y*7./vA.z, ph=(r-rr)*vA.z*.8; sl=vQ/max(r,.01)*cos(ph)*exp(-pow((r-rr)*2.2,2.))*.22*exp(-vB.y*.22)*smoothstep(1.9,1.4,r)*smoothstep(2.5,1.,fwidth(ph)); }
        f*=mix(1.,clamp(.45+(m.b+n.a-1.)*2.4+n.g*.35,.12,1.2),smoothstep(.0,.25,a)*.85+.15); gl_FragColor=vec4(f*vA.w,g*min(vA.w,1.)*.8,sl); }` });
    // --- hull contact line
    const hg = gridGeo(8, 24); this.iH1 = new THREE.InstancedBufferAttribute(new Float32Array(HUL * 4), 4).setUsage(THREE.DynamicDrawUsage); this.iH2 = new THREE.InstancedBufferAttribute(new Float32Array(HUL * 4), 4).setUsage(THREE.DynamicDrawUsage); hg.setAttribute('iA', this.iH1); hg.setAttribute('iB', this.iH2);
    this.mHull = new THREE.ShaderMaterial({ ...blend, uniforms: common, vertexShader: `${MAP_VS}
      attribute vec4 iA, iB; varying vec2 vW; varying vec4 vA, vB; void main(){ vec2 h=iB.xy*.5+vec2(8.,8.); vec2 vQ=vec2(position.x*h.y,position.y*h.x); vA=iA; vB=iB; vec2 f=vec2(sin(iA.z),-cos(iA.z)), rt=vec2(-f.y,f.x);
        vec2 p=iA.xy+f*vQ.y+rt*vQ.x; vW=p; gl_Position=toMap(p,iA.xy); }`,
      fragmentShader: MAP_FS + /* glsl */`uniform sampler2D tFoam; uniform float uT; varying vec2 vW; varying vec4 vA, vB; // B: length, beam, speed, strength
      void main(){ vec2 pw=texelW(vW), f0=vec2(sin(vA.z),-cos(vA.z)), dd=pw-vA.xy; vec2 vQ=vec2(dot(dd,vec2(-f0.y,f0.x)),dot(dd,f0)); float t=clamp(vQ.y/(vB.x*.5),-1.2,1.2); float bw=vB.y*.5*(t>0.?1.-pow(min(abs(t),1.),2.6):1.-.45*pow(min(abs(t),1.),4.));
        float d=abs(vQ.x)-bw; d=max(d,(abs(t)-1.)*vB.x*.5); vec4 n=texture2D(tFoam,pw*.03+vec2(uT*.004,0.)), m=texture2D(tFoam,pw*.011-vec2(0.,uT*.006)); float e=(n.b+m.a-1.);
        float w=.35+.10*vB.z+vB.y*.012; float ff=exp(-max(d+e*w*1.6,0.)/w)*(.5+.7*smoothstep(0.,5.,vB.z))*(.55+m.b*.9);
        float sk=texture2D(tFoam,vec2((vQ.y+uT*vB.z*.8)*.020,d*.16+vA.z)).b*.6+texture2D(tFoam,vec2((vQ.y+uT*vB.z*.8)*.055,d*.42)).a*.5; ff*=mix(1.,clamp((sk-.30)*2.6,.10,1.25),smoothstep(.15,w*1.1,d+.35)*smoothstep(.5,4.,vB.z)*.9+.1); // drawn out along the hull by the flow: streaks, not a painted band
        gl_FragColor=vec4(ff,exp(-max(d,0.)/(w*3.))*.5,0.,0.)*vB.w; }` });
    this.meshes = [[tg, this.mTrail], [sg, this.mSplat], [hg, this.mHull]].map(([g, m]) => { const x = new THREE.Mesh(g, m); x.frustumCulled = false; g.instanceCount = 0; this.scene.add(x); return x; });
    this.spl = Array.from({ length: SPL }, () => ({ on: false, x: 0, z: 0, r0: 0, r1: 0, str: 0, age: 0, life: 1, kind: 0, seed: 0 })); this.next = 0; this.frame = 0;
  }
  add(x, z, r, str = 1, life = 0, kind = 0, grow = 1.6) {
    const s = this.spl[this.next]; this.next = (this.next + 1) % SPL; s.on = true; s.x = x; s.z = z; s.r0 = r * 0.6; s.r1 = r * grow; s.str = str; s.age = 0; s.life = life || clamp(6 + r * 1.3, 6, 70); s.kind = kind; s.seed = (this.next * 0.37) % 1;
  }
  slot(kind, id, L, B, ds) {
    let best = null; for (const s of this.slots) if (s.id === id && s.kind === kind) { s.used = this.frame; return s; }
    for (const s of this.slots) if (s.id === null) { best = s; break; }
    if (!best) for (const s of this.slots) if (s.used < this.frame - 1 && s.kind !== 0 && (!best || s.used < best.used)) best = s;
    if (!best) return null; best.id = id; best.kind = kind; best.n = 0; best.total = 0; best.L = L; best.B = B; best.ds = ds; best.used = this.frame; return best;
  }
  /** x,z = where the wake starts (stem, screw or mast) */
  trail(kind, id, x, z, heading, speed, str, L, B, ds, dt) {
    const s = this.slot(kind, id, L, B, ds); if (!s) return; const p = s.pts, dx = Math.sin(heading), dz = -Math.cos(heading);
    const set = (i) => { const o = i * 6; p[o] = x; p[o + 1] = z; p[o + 2] = s.total; p[o + 3] = this.time.value; p[o + 4] = dx; p[o + 5] = dz; s.sp[i] = speed; s.st[i] = str; };
    if (!s.sp) { s.sp = new Float32Array(PTS); s.st = new Float32Array(PTS); }
    if (s.n === 0) { s.n = 2; set(0); set(1); return; }
    const mv = Math.hypot(x - p[0], z - p[1]); if (mv > 200) { s.n = 0; s.total = 0; return; } s.total += mv; set(0);
    if (s.total - p[6 + 2] > ds) { const n = Math.min(PTS - 1, s.n); p.copyWithin(6, 0, n * 6); s.sp.copyWithin(1, 0, n); s.st.copyWithin(1, 0, n); s.n = n + 1; set(0); }
  }
  /** CPU part, runs every step */
  step(dt, world) {
    this.time.value += dt; this.frame++; const t = this.time.value;
    if (world) {
      const P = world.player; if (P) {
        const f = clamp(1 - (P.depth || 0) / 4), sp = P.speed || 0, sx = Math.sin(P.heading), sz = -Math.cos(P.heading);
        this.trail(0, 'player', P.x + sx * 33, P.z + sz * 33, P.heading, Math.max(0, sp), f, 67, 6.2, 7, dt);
        const up = (P.scope || 0) * clamp(((P.depth || 0) - 4) / 3) * clamp((15.4 - (P.depth || 0)) / 0.6); if (up > 0.01) this.trail(2, 'scope', P.x, P.z, P.heading, Math.abs(sp), up, 0.4, 0.4, 0.9, dt);
      }
      for (const s of world.ships || []) { if (s.state === 'sunk') continue; const k = s.sink ? clamp(1 - s.sink.progress * 1.3) : 1; this.trail(0, s.id, s.x + Math.sin(s.heading) * s.length * 0.49, s.z - Math.cos(s.heading) * s.length * 0.49, s.heading, Math.max(0, s.speed), k, s.length, s.beam, Math.max(9, s.length * 0.16), dt); }
      for (const s of world.torpedoes || []) if (s.alive !== false && s.wake > 0) this.trail(1, s.id, s.x, s.z, s.heading, s.speed, s.wake, 7, 2.6, 24, dt); // an electric one leaves nothing
    }
    for (const s of this.slots) if (s.id !== null && s.used < this.frame) { if (t - s.pts[3] > (s.kind === 1 ? 170 : 150)) s.id = null; }
    for (const s of this.spl) if (s.on) { s.age += dt; if (s.age > s.life) s.on = false; }
  }
  /** GPU part, once per drawn frame */
  render(camera, world, hs) {
    const t = this.time.value, d = this.data; let ni = 0;
    for (const s of this.slots) {
      if (s.id === null || s.n < 2) continue; const p = s.pts, base = s.row * PTS * 8, maxS = Math.max(s.ds * (PTS - 3), 1);
      for (let j = 0; j < PTS; j++) { const i = Math.min(j, s.n - 1), o = i * 6, q = base + j * 8, sd = s.total - p[o + 2]; d[q] = p[o]; d[q + 1] = p[o + 1]; d[q + 2] = sd; d[q + 3] = t - p[o + 3]; d[q + 4] = p[o + 4]; d[q + 5] = p[o + 5]; d[q + 6] = s.sp[i]; d[q + 7] = s.st[i] * clamp((maxS - sd) / (maxS * 0.25)) * (j >= s.n - 1 ? 0 : 1); }
      this.iTrail.setXYZW(ni++, s.row, s.L, s.B, s.kind);
    }
    this.tex.needsUpdate = true; this.iTrail.needsUpdate = true; this.meshes[0].geometry.instanceCount = ni;
    ni = 0; for (const s of this.spl) if (s.on) { const a = s.age / s.life; this.iS1.setXYZW(ni, s.x, s.z, s.r0 + (s.r1 - s.r0) * Math.pow(a, 0.45), s.str * clamp(s.age * 5 + 0.2)); this.iS2.setXYZW(ni++, a, s.age, s.kind, s.seed); }
    this.iS1.needsUpdate = this.iS2.needsUpdate = true; this.meshes[1].geometry.instanceCount = ni;
    ni = 0; const hull = (x, z, h, L, B, V, st) => { if (ni < HUL && st > 0.01) { this.iH1.setXYZW(ni, x, z, h, 0); this.iH2.setXYZW(ni++, L, B, Math.abs(V), st); } };
    if (world?.player) hull(world.player.x, world.player.z, world.player.heading, 67, 5.2, world.player.speed, clamp(1 - (world.player.depth || 0) / 2.5) * 0.9);
    for (const s of world?.ships || []) if (s.state !== 'sunk') hull(s.x, s.z, s.heading, s.length, s.beam, s.speed, s.sink ? clamp(1.2 - s.sink.progress) * 1.6 : clamp(0.35 + hs * 0.6));
    this.iH1.needsUpdate = this.iH2.needsUpdate = true; this.meshes[2].geometry.instanceCount = ni;
    const w = viewWedge(camera, hs, this.wedge), px = NEAR_SIZE / this.near.width; this.map.uNearC.value.set(Math.round(w.x / px) * px, Math.round(w.z / px) * px);
    this.map.uFarO.value.set(w.x, w.z, w.az, Math.min(Math.PI, w.half * 1.12 + 0.03));
    this.uMode.value = 0; this.r.setRenderTarget(this.near); this.r.render(this.scene, this.cam); this.uMode.value = 1; this.r.setRenderTarget(this.far); this.r.render(this.scene, this.cam);
  }
  dispose() { this.near.dispose(); this.far.dispose(); this.tex.dispose(); for (const m of this.meshes) { m.geometry.dispose(); m.material.dispose(); } }
}
