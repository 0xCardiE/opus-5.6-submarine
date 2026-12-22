import * as THREE from 'three';
// Volumetric clouds, ray marched into a panorama (azimuth x elevation, rows packed toward the horizon) a few tiles per frame.
// The map stores LIGHTING TERMS, not colours (R direct light, G ambient, B cirrus, A opacity), so colour, phase function and flashes stay live.
// Light march / dither structure after Maxime Heckel's
// "Real-time dreamy Cloudscapes with Volumetric Raymarching"; powder + multi-scatter terms after the cloud slab in three.js Sky.js (MIT).
const FS_VS = 'void main(){ gl_Position=vec4(position.xy,0.,1.); }';

const NOISE_FS = /* glsl */`precision highp float; uniform float uZ; uniform float uSize;
vec3 h3(vec3 p,float n){ p=mod(p,n); p=fract(p*vec3(.1031,.1030,.0973)+.017); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
float perlin(vec3 p,float n){ vec3 i=floor(p), f=fract(p), u=f*f*f*(f*(f*6.-15.)+10.); float r=0.;
  for(int k=0;k<8;k++){ vec3 o=vec3(k&1,(k>>1)&1,(k>>2)&1); vec3 g=h3(i+o,n)*2.-1.; vec3 w=mix(1.-u,u,o); r+=w.x*w.y*w.z*dot(g,f-o); } return r; }
float worley(vec3 p,float n){ vec3 i=floor(p), f=fract(p); float d=1.; for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){ vec3 o=vec3(x,y,z); vec3 q=o+h3(i+o,n)-f; d=min(d,dot(q,q)); } return 1.-sqrt(d); }
float wf(vec3 p,float n){ return worley(p*n,n)*.625+worley(p*n*2.,n*2.)*.25+worley(p*n*4.,n*4.)*.125; }
void main(){ vec3 p=vec3(gl_FragCoord.xy,uZ+.5)/uSize; float a=.55, s=0., f=4.; for(int i=0;i<5;i++){ s+=a*perlin(p*f,f); a*=.5; f*=2.; }
  float per=clamp(s*1.15+.5,0.,1.); float w4=wf(p,4.);
  float pw=clamp((per-(w4-1.))/(2.-w4),0.,1.);             // perlin-worley
  pw=mix(pw,clamp((per+w4*.6)/1.4,0.,1.),.5);
  gl_FragColor=vec4(pw,wf(p,7.),wf(p,14.),per); }`;

export const CLOUD_MAP_GLSL = /* glsl */`
const float SK_RP=6371000.;
float skShell(float mu,float h){ float b=SK_RP*max(mu,0.); return (2.*SK_RP*h+h*h)/(b+sqrt(b*b+2.*SK_RP*h+h*h)); }
// v 0..1 -> elevation: el = 90deg*(.3v+.7v^2)
float skElOfV(float v){ return 1.5707963*(.3*v+.7*v*v); }
float skVOfEl(float e){ e=max(e,0.)/1.5707963; return (-.3+sqrt(.09+2.8*e))/1.4; }
vec2 skCloudUv(vec3 d){ return vec2(atan(d.x,-d.z)/6.2831853, skVOfEl(asin(clamp(d.y,0.,1.)))); }`;

const BAKE_FS = /* glsl */`precision highp float; precision highp sampler3D;
uniform sampler3D uNoise; uniform vec2 uRes; uniform vec2 uWindOff; uniform float uEvo; uniform vec3 uL; uniform int uSteps;
uniform float uBase,uThick,uCover,uScale,uDens,uFlat,uCirrus,uErode;
${CLOUD_MAP_GLSL}
float rm(float v,float a,float b){ return clamp((v-a)/(b-a),0.,1.); }
float dens(vec3 p,float h,float det){   // p = metres (cloud space), h = 0..1 in the slab
  vec3 q=vec3(p.x,p.z,p.y*1.3+uEvo);
  mat2 r=mat2(.83,.56,-.56,.83);
  float w=texture(uNoise,vec3(r*q.xy/(uScale*7.3),.37+uEvo*2e-5)).a*.62+texture(uNoise,vec3(q.yx/(uScale*2.9),.71)).a*.38;
  float cov=clamp((w-.5)*2.6+uCover,0.,1.);
  if(cov<.02) return 0.;
  float puff=smoothstep(0.,.1,h)*smoothstep(1.,.25,h/mix(.35,1.,cov)), sheet=smoothstep(0.,.18,h)*smoothstep(1.,.62,h);
  float b=texture(uNoise,q/uScale).r*mix(puff,sheet,uFlat);
  float d=rm(b,1.-cov*.86,1.)*mix(.6,1.,cov);
  if(d<=0.) return 0.;
  if(det>0.){ vec4 n=texture(uNoise,q.yxz/(uScale*.23)+vec3(0.,0.,uEvo*1e-4)); vec4 n2=texture(uNoise,q/(uScale*.071));
    float e=n.g*.5+n.b*.2+n2.g*.3+(texture(uNoise,q.zxy/(uScale*.027)).g-.5)*.22; e=mix(1.-e,e,clamp(h*4.,0.,1.)); d=rm(d,e*uErode*det*(1.-d*.7),1.); }
  return d*uDens*mix(.55,1.35,h);
}
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
void main(){
  vec2 uv=gl_FragCoord.xy/uRes; float el=skElOfV(uv.y), az=uv.x*6.2831853;
  vec3 d=vec3(sin(az)*cos(el),sin(el),-cos(az)*cos(el));
  float t0=skShell(d.y,uBase), t1=skShell(d.y,uBase+uThick);
  float len=min(t1-t0,26000.), n=float(uSteps), dt=len/n, t=t0+dt*ign(gl_FragCoord.xy);
  float T=1., R=0., G=0.; float det=1.-smoothstep(25000.,90000.,t0)*.7;
  float ls=uThick*.075;
  for(int i=0;i<uSteps;i++){
    vec3 p=d*t; float alt=p.y+dot(p.xz,p.xz)/(2.*SK_RP); float h=(alt-uBase)/uThick; vec3 q=vec3(p.x-uWindOff.x,alt,p.z-uWindOff.y);
    float s=dens(q,h,det);
    if(s>.001){
      float tau=0., st=ls; vec3 lp=q; float lh=h;
      for(int j=0;j<6;j++){ lp+=uL*st; lh+=uL.y*st/uThick; if(lh<0.||lh>1.) break; tau+=dens(lp,lh,j<2?det:0.)*st; st*=1.75; }
      float x=s*dt, a=1.-exp(-x);
      float lit=exp(-tau)*.78+exp(-tau*.2)*.22;                       // cheap multiple scattering (two octaves)
      lit*=mix(1.,1.-exp(-s*ls*5.),.45);                                // powder
      R+=T*a*lit; G+=T*a*mix(.35,1.,smoothstep(0.,.9,h))*(.6+.4*exp(-s*uThick*.25)); T*=1.-a;
      if(T<.01) break;
    }
    t+=dt;
  }
  float A=1.-T;
  // cirrus: thin streaked sheet at 9 km
  float ci=0.; if(uCirrus>0.){ vec2 c=(d*skShell(d.y,9000.)).xz-uWindOff*1.6; c=mat2(.8,.6,-.6,.8)*c; vec2 k=c/vec2(60000.,15000.);
    k+=(vec2(texture(uNoise,vec3(c/90000.,.2)).a,texture(uNoise,vec3(c/90000.,.6)).a)-.5)*.16;
    float f=texture(uNoise,vec3(k,.45)).a*.55+texture(uNoise,vec3(k*vec2(2.3,3.7),.15)).a*.28+texture(uNoise,vec3(k*vec2(5.,13.),.85)).a*.17+(texture(uNoise,vec3(k*vec2(23.,41.),.25)).g-.5)*.12;
    float big=texture(uNoise,vec3(c/140000.,.9)).a; ci=pow(clamp((f-.46+(big-.5)*.7)*3.,0.,1.),1.4)*uCirrus; }
  gl_FragColor=vec4(sqrt(clamp(R/max(A,1e-3),0.,1.)),clamp(G/max(A,1e-3),0.,1.),ci,A);
}`;

export function createClouds(ctx) {
  const { renderer, env, quality } = ctx;
  const maxT = renderer.capabilities.maxTextureSize;
  const W = Math.min(maxT, quality === 'high' ? 8192 : quality === 'medium' ? 4096 : 3072), H = quality === 'high' ? 896 : quality === 'medium' ? 512 : 384;
  const TX = 16, TY = 8, TILES = TX * TY;
  const cam = new THREE.Camera(), scene = new THREE.Scene();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; scene.add(quad);
  const S = 128;
  const noise = new THREE.WebGL3DRenderTarget(S, S, S, { depthBuffer: false, format: THREE.RGBAFormat, type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  noise.texture.wrapS = noise.texture.wrapT = noise.texture.wrapR = THREE.RepeatWrapping;
  const save = (fn) => { // run off-screen passes without disturbing the caller's renderer state
    const rt = renderer.getRenderTarget(), sh = renderer.shadowMap.autoUpdate, ac = renderer.autoClear;
    renderer.shadowMap.autoUpdate = false; renderer.autoClear = false; fn();
    renderer.setRenderTarget(rt); renderer.shadowMap.autoUpdate = sh; renderer.autoClear = ac;
  };
  const mat = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ vertexShader: FS_VS, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending });
  { const m = mat(NOISE_FS, { uZ: { value: 0 }, uSize: { value: S } }); quad.material = m;
    save(() => { for (let z = 0; z < S; z++) { m.uniforms.uZ.value = z; renderer.setRenderTarget(noise, z); renderer.render(scene, cam); } }); m.dispose(); }
  const u = { uNoise: { value: noise.texture }, uRes: { value: new THREE.Vector2(W, H) }, uWindOff: { value: new THREE.Vector2() }, uEvo: { value: 0 }, uL: { value: new THREE.Vector3(0, 1, 0) }, uSteps: { value: quality === 'high' ? 96 : 64 },
    uBase: { value: 1200 }, uThick: { value: 900 }, uCover: { value: 0.5 }, uScale: { value: 6000 }, uDens: { value: 0.01 }, uFlat: { value: 0 }, uCirrus: { value: 0 }, uErode: { value: 0.4 } };
  const bake = mat(BAKE_FS, u);
  const mk = () => { const r = new THREE.WebGLRenderTarget(W, H, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping }); r.scissorTest = true; r.age = 0; return r; };
  let prev = mk(), cur = mk(), next = mk(), tile = 0, time = 0, blend = 1;
  const wind = new THREE.Vector2();
  const uniforms = { uCloudA: { value: null }, uCloudB: { value: null }, uCloudMix: { value: 1 }, uCloudShiftA: { value: new THREE.Vector2() }, uCloudShiftB: { value: new THREE.Vector2() }, uCloudNoise: { value: noise.texture }, uCloudH: { value: 1500 }, uCloudScale: u.uScale, uCloudPx: { value: 6.2831853 / W } };
  const start = () => { u.uWindOff.value.copy(wind).multiplyScalar(time); u.uEvo.value = time * 1.2; next.age = time; tile = 0; };
  const draw = (k) => { const w = W / TX, h = H / TY, x = (k % TX) * w, y = Math.floor(k / TX) * h; next.viewport.set(0, 0, W, H); next.scissor.set(x, y, w, h); renderer.setRenderTarget(next); renderer.render(scene, cam); };
  const swap = () => { const o = prev; prev = cur; cur = next; next = o; blend = 0; };
  const publish = () => { uniforms.uCloudA.value = prev.texture; uniforms.uCloudB.value = cur.texture; uniforms.uCloudMix.value = Math.min(1, blend);
    uniforms.uCloudShiftA.value.copy(wind).multiplyScalar(time - prev.age); uniforms.uCloudShiftB.value.copy(wind).multiplyScalar(time - cur.age); };
  const L = new THREE.Vector3();
  return {
    uniforms, get map() { return cur; },
    setPreset(p) {
      const c = p.clouds || {}, a = (p.sea?.windFrom ?? 0) + Math.PI, sp = c.wind ?? 11;
      wind.set(Math.sin(a) * sp, -Math.cos(a) * sp); time = c.seed ?? 0;
      u.uBase.value = c.base ?? 1200; u.uThick.value = c.thick ?? 900; u.uScale.value = c.scale ?? 6000; u.uDens.value = c.dens ?? 0.01; u.uFlat.value = c.flat ?? 0; u.uCirrus.value = c.cirrus ?? 0; u.uErode.value = c.erode ?? 0.4;
      u.uCover.value = p.cloudCover; uniforms.uCloudH.value = u.uBase.value + u.uThick.value * 0.35;
      L.copy(c.light === 'moon' ? env.uniforms.uMoonDir.value : env.uniforms.uSunDir.value); const el = c.lightElev ?? Math.asin(L.y), k = Math.cos(el) / Math.max(1e-4, Math.hypot(L.x, L.z)); L.set(L.x * k, Math.sin(el), L.z * k); u.uL.value.copy(L);
      quad.material = bake; start(); save(() => { for (let i = 0; i < TILES; i++) draw(i); }); swap(); prev.age = cur.age; blend = 1; start(); publish();
    },
    update(dt) {
      time += Math.min(dt, 0.1); quad.material = bake;
      save(() => draw(tile)); tile++; blend += 1 / TILES;
      if (tile >= TILES) { swap(); start(); }
      publish();
    },
    dispose() { for (const r of [prev, cur, next, noise]) r.dispose(); bake.dispose(); quad.geometry.dispose(); },
  };
}
