// Things that lie on the sea (one instanced draw, displaced by the shared waves) and the searchlight beams (one instanced draw).
import * as THREE from 'three';
import { FOG_GLSL } from '../core/env.js';
import { WAVES_GLSL } from '../core/waves.js';
import { TILES } from '../render/ocean/textures.js';
export const D = { FOAM: 0, RING: 1, POOL: 2, OIL: 3, TORPEDO: 4, GLOW: 5 };
export const NOISE = /* glsl */`
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fb(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*vn(p); p=mat2(1.6,1.2,-1.2,1.6)*p*1.01; a*=.5; } return s; }`;
const ST = 16;
export class Decals {
  constructor(ctx, max = 140) {
    this.max = max; this.n = 0; const N = 24, pos = [], idx = [];
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) pos.push(i / N * 2 - 1, 0, j / N * 2 - 1);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i; idx.push(a, a + N + 1, a + 1, a + 1, a + N + 1, a + N + 2); }
    const g = this.geo = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    this.buf = new THREE.InstancedInterleavedBuffer(new Float32Array(max * ST), ST); this.buf.setUsage(THREE.DynamicDrawUsage); for (let i = 0; i < 4; i++) g.setAttribute('i' + i, new THREE.InterleavedBufferAttribute(this.buf, 4, i * 4));
    this.mat = new THREE.ShaderMaterial({ uniforms: { ...ctx.env.uniforms, ...ctx.waves.uniforms, ...(ctx.swell || { tCas0: { value: null }, uCasAmp: { value: new THREE.Vector2() } }) }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: WAVES_GLSL + /* glsl */`
        uniform sampler2D tCas0; uniform vec2 uCasAmp;
        attribute vec4 i0,i1,i2,i3; varying vec2 vP,vM; varying vec3 vW,vN; flat varying vec4 vC,vK;
        void main(){ float c=cos(i1.x),s=sin(i1.x); vec2 q=position.xz*i0.zw; vec2 w=i0.xy+vec2(q.x*c-q.y*s,q.x*s+q.y*c);
          vec3 d,n; float j; float dist=length(vec3(w.x,0.,w.y)-cameraPosition); skWaves(w,max(max(i0.z,i0.w)*.085,dist*.004),d,n,j); d.y+=textureLod(tCas0,w/${TILES[0].toFixed(1)},max(0.,log2(max(i0.z,i0.w)/${(12 * TILES[0] / 256).toFixed(3)})-.5)).a*uCasAmp.x*smoothstep(500.,150.,dist); /* the same fine swell as the sea */ vP=position.xz; vM=q; vN=n; vC=i2; vK=vec4(i1.yzw,i3.x);
          vW=vec3(w.x+d.x,d.y+.06+(abs(i1.y-2.)<.5?uWaveHs*.7*smoothstep(10.,60.,i0.z):0.),w.y+d.z); /* a wide glow lies over the crests that its coarse grid does not follow */ vec4 mv=viewMatrix*vec4(vW,1.); gl_Position=projectionMatrix*mv;
          float b=min(.5,(.6+uWaveHs*.55+max(i0.z,i0.w)*.012+dist*.005)/max(-mv.z,1.)); vec4 c2=projectionMatrix*vec4(mv.xyz*(1.-b),1.); if(c2.w>.4) gl_Position.z=c2.z/c2.w*gl_Position.w; }`,
      fragmentShader: FOG_GLSL + NOISE + /* glsl */`
        uniform float uTime; varying vec2 vP,vM; varying vec3 vW,vN; flat varying vec4 vC,vK;
        void main(){ if(uCamUnder>.5) discard; float r=length(vP),kind=vK.x,age=vK.y,seed=vK.z; vec3 n=normalize(vN); vec3 add=vec3(0.),c=vec3(0.); float a=0.;
          vec3 E=uKeyColor*max(dot(n,uKeyDir),0.)*.9+skSky(vec3(0.,1.,0.))*.8+skSky(vec3(0.,.1,-1.))*.3;
          if(kind<.5){ float f=fb(vM*.16+seed)+.5*fb(vM*.55-seed+age*.15); float lace=smoothstep(.45,.75,1.-abs(fb(vM*.32+seed*2.+age*.05)*2.-1.)); a=smoothstep(.25+age*.06,.85,f*(1.15-r*r)+.2*(1.-r))*mix(1.,lace,clamp(age*.12,0.,.8))*smoothstep(1.,.55,r); a*=mix(.1,.9,smoothstep(.5,.76,.7*fb(vM*.9+seed*3.)+.65*fb(vM*3.6-age*.1))); c=E*vC.rgb*.52*(.72+.5*fb(vM*1.3+seed)); }
          else if(kind<1.5){ float w=clamp(vK.w,.16,.4), e=r+(fb(vP*2.6+seed)-.47)*.16; float s=smoothstep(1.,1.-w*.6,e)*smoothstep(1.-2.4*w,1.-w*.7,e); a=s*smoothstep(.40,.66,fb(vP*3.7+seed*2.))*smoothstep(.40,.70,fb(vM*.21+seed)+.2*vn(vM*1.3))*.8; c=E*vC.rgb*.42; } // the sea is ruffled in broken patches; no line
          else if(kind<2.5){ float g=smoothstep(1.,.2,r); vec3 v=normalize(cameraPosition-vW); float sp=pow(fb(vM*.7+uTime*.7),2.)*2.2; float fr=.04+.5*pow(1.-max(dot(v,n),0.),4.); add=vC.rgb*g*(.10+sp*(.25+fr)); }
          else if(kind<3.5){ float an=atan(vP.y,vP.x),f=fb(vM*.045+seed),e=r+(fb(vec2(cos(an),sin(an))*1.7+seed)-.45)*.55+(f-.45)*.35; a=smoothstep(.92,.66,e); float thin=smoothstep(.45,.9,e); // ragged edge, thick black middle, thin film outside
            vec3 V=normalize(cameraPosition-vW),nn=normalize(mix(n,vec3(0.,1.,0.),.72)),Rf=reflect(-V,nn); Rf.y=abs(Rf.y); float fr=.04+.30*pow(1.-max(dot(V,nn),0.),4.); vec3 film=.5+.5*cos(6.28*(f*2.4+e*2.2+vec3(0.,.33,.67)));
            float sp=pow(max(dot(Rf,uKeyDir),0.),240.)*3.; c=skSky(Rf)*fr*mix(vec3(1.),.55+.9*film,thin*.5)+uKeyColor*sp*fr+vec3(.0035,.003,.0026)*(uKeyColor*max(uKeyDir.y,0.)+skSky(vec3(0.,1.,0.))); a*=mix(.96,.5,thin); if(vK.w>.5){ float s2=fb(vM*.022+seed*1.7); a=smoothstep(.95,.35,e)*(.12+.36*smoothstep(.35,.62,s2)); vec3 f2=.5+.5*cos(6.28*(s2*5.5+f*1.7+vec3(0.,.33,.67))); c=skSky(Rf)*(fr*1.5+.02)*mix(vec3(1.),.5+f2,.28)+uKeyColor*sp*fr; } } // w = 1: only a thin film, that calms the ripples and shows dull colours
          else if(kind<4.5){ float body=smoothstep(.5,.35,abs(vP.x))*smoothstep(-1.,-.85,vP.y)*step(vP.y,-.15); float bub=step(.80,h21(floor(vM*vec2(9.,6.)+vec2(0.,uTime*30.))))*smoothstep(-.3,.0,vP.y)*smoothstep(1.,.2,vP.y)*smoothstep(.9,.2,abs(vP.x)); a=max(body*.5,bub*.7); c=mix(uWaterDeep*.3,E*.8,bub/(bub+body+.01)); }
          else { float g=pow(max(0.,1.-r),2.); add=vC.rgb*g*(.25+1.5*pow(fb(vM*.25+uTime*vec2(.3,.5)),2.)); }
          if(kind>.5&&kind<1.5) a*=smoothstep(45.,150.,distance(vW,cameraPosition)); a*=vC.a; add*=vC.a; vec3 S=skFog(vec3(0.),vW), T=max(skFog(vec3(1.),vW)-S,0.); gl_FragColor=vec4((c*a+add)*T+S*a,a); }` });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 20;
    this.live = Array.from({ length: max }, () => ({ on: false })); // long-lived patches
  }
  /** timed patch: radius grows r0 -> r1 over life */
  add(kind, x, z, r0, r1, life, alpha, o = {}) {
    if (kind === D.FOAM && r1 > 26) { // one wide patch is too coarse for the waves (crests cut through it), so white water is made of five smaller ones that spread apart
      const s0 = (x * 0.71 + z * 0.39) % 6.28; for (let k = 0; k < 5; k++) { const a = s0 + k * 1.7, f = 0.5 + 0.13 * Math.sin(s0 * 3 + k * 2.3), q = this.add(-1, x, z, r0 * f, r1 * f, life * (0.8 + 0.1 * k), alpha, o), e = k ? r1 * (0.44 + 0.12 * Math.sin(s0 + k * 4.1)) : 0; q.kind = D.FOAM; q.ox = Math.cos(a) * e; q.oz = Math.sin(a) * e; q.seed += k * 7.3; } return; }
    let d = this.live.find((v) => !v.on); if (!d) { d = this.live[0]; for (const v of this.live) if (v.life - v.t < d.life - d.t) d = v; }
    d.on = true; d.kind = kind; d.x = x; d.z = z; d.r0 = r0; d.r1 = r1; d.life = life; d.t = -(o.delay || 0); d.a = alpha; d.p = o.pow || 0.5; d.w = o.width || 0.15; d.fi = o.fadeIn || 0.03; d.ox = d.oz = 0; d.seed = (x * 0.37 + z * 0.73 + life) % 50; return d;
  }
  begin() { this.n = 0; }
  put(kind, x, z, rx, rz, rot, r, g, b, a, age = 0, seed = 0, w = 0) {
    if (this.n >= this.max) return; const d = this.buf.array; let o = this.n++ * ST;
    d[o++] = x; d[o++] = z; d[o++] = rx; d[o++] = rz; d[o++] = rot; d[o++] = kind; d[o++] = age; d[o++] = seed; d[o++] = r; d[o++] = g; d[o++] = b; d[o++] = a; d[o] = w;
  }
  end(dt) { // oil first: foam lies on top of it, so that a slick does not cut a dark hole into white water
    for (const oil of [true, false]) for (const d of this.live) { if (!d.on || (d.kind === D.OIL) !== oil) continue; d.t += dt; if (d.t >= d.life) { d.on = false; continue; } if (d.t < 0) continue; const u = d.t / d.life, r = d.r0 + (d.r1 - d.r0) * Math.pow(u, d.p);
      this.put(d.kind, d.x + d.ox * r / d.r1, d.z + d.oz * r / d.r1, r, r, 0, 1, 1, 1, d.a * Math.min(1, u / d.fi) * Math.pow(1 - u, d.kind === 1 ? 1.5 : 0.8), d.t, d.seed, d.w); }
    this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0; this.buf.needsUpdate = true;
  }
  dispose() { this.geo.dispose(); this.mat.dispose(); }
}

// Beam: a camera-facing strip along the axis. The chord through the cone at (s,u) gives radiance ~ sqrt(1-u^2)/(R sin), the closed form of the
// ray/cone in-scattering integral; idea from "In-scattering for spot lights" (H. Olejnik, after M. Macklin).
export class Beams {
  constructor(ctx, max = 6) {
    this.max = max; this.n = 0; const N = 40, pos = [], idx = []; for (let i = 0; i <= N; i++) { const s = Math.pow(i / N, 2); pos.push(-1, s, 0, 1, s, 0); if (i < N) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    const g = this.geo = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    this.buf = new THREE.InstancedInterleavedBuffer(new Float32Array(max * 8), 8); this.buf.setUsage(THREE.DynamicDrawUsage); g.setAttribute('i0', new THREE.InterleavedBufferAttribute(this.buf, 4, 0)); g.setAttribute('i1', new THREE.InterleavedBufferAttribute(this.buf, 4, 4));
    this.uniforms = { ...ctx.env.uniforms, uBeam: { value: 1 } };
    this.mat = new THREE.ShaderMaterial({ uniforms: this.uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      vertexShader: /* glsl */`attribute vec4 i0,i1; varying float vU,vS,vR,vSin; varying vec3 vW; flat varying float vL,vI;
        void main(){ float s=position.y*i0.w; vec3 ax=i1.xyz; vec3 c=i0.xyz+ax*s; float R=.7+s*.024; vec3 v=normalize(cameraPosition-c); vec3 r=cross(ax,v); float sl=length(r); r/=max(sl,.001); vU=position.x; vS=s; vR=R; vSin=sl; vL=i0.w; vI=i1.w; vW=c+r*position.x*R*1.0; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
      fragmentShader: FOG_GLSL + NOISE + /* glsl */`uniform float uTime,uBeam; varying float vU,vS,vR,vSin; varying vec3 vW; flat varying float vL,vI;
        void main(){ if(uCamUnder>.5) discard; float u=vU*vU; float prof=pow(max(0.,1.-u),1.6); float d=prof/(max(vR,1.)*max(vSin,.12)); float core=exp(-u*9.)*.5+1.;
          vec2 q=vW.xz*.013+vec2(vW.y*.045-uTime*.22,vW.y*.02); float m=.45+1.1*fb(q)*fb(q*3.1+7.);
          float att=exp(-vS*(uFogDensity*2.+.0006)); vec3 c=vec3(.80,.90,1.)*d*core*m*att*vI*uBeam*smoothstep(-.5,3.,vW.y)*smoothstep(vL,vL*.8,vS)*(1.+2.*exp(-vS*.02))*smoothstep(25.,220.,distance(vW,cameraPosition))*mix(.35,1.,smoothstep(.02,.2,vSin));
          vec3 S=skFog(vec3(0.),vW),T=max(skFog(vec3(1.),vW)-S,0.); gl_FragColor=vec4(c*T,0.); }` });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 31;
  }
  begin() { this.n = 0; }
  put(x, y, z, dx, dy, dz, len, I) { if (this.n >= this.max) return; const d = this.buf.array; let o = this.n++ * 8; d[o++] = x; d[o++] = y; d[o++] = z; d[o++] = len; d[o++] = dx; d[o++] = dy; d[o++] = dz; d[o] = I; }
  end() { this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0; this.buf.needsUpdate = true; }
  dispose() { this.geo.dispose(); this.mat.dispose(); }
}
