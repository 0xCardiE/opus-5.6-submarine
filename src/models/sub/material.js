// One weathered-steel / wood / cloth uber material for the whole boat, layered on MeshStandardMaterial through applyEnv.
// Credits (see docs/credits/submarine.json): biplanar mapping by Inigo Quilez; wet surface response by Sebastien Lagarde;
// height -> normal without tangents after Morten Mikkelsen (three.js bumpmap chunk). Weathering layers are original.
import * as THREE from 'three';
import { applyEnv, FOG_GLSL } from '../../core/env.js';
import { makeRng } from '../../core/math.js';

/** tileable noise. A: fbm, grain, chips (inverted cells), streak lines.  B: gradients of a fine and of a coarse height field */
let cache = null;
export function noiseTextures() {
  if (cache) return cache;
  const S = 512, r = makeRng(77), lat = (n) => { const a = new Float32Array(n * n); for (let i = 0; i < a.length; i++) a[i] = r(); return a; };
  const layer = (nx, ny, out, amp) => { const n = Math.max(nx, ny), L = lat(n); for (let y = 0; y < S; y++) { const fy = y / S * ny, iy = fy | 0; let ty = fy - iy; ty = ty * ty * (3 - 2 * ty); const y0 = iy % ny, y1 = (iy + 1) % ny; for (let x = 0; x < S; x++) { const fx = x / S * nx, ix = fx | 0; let tx = fx - ix; tx = tx * tx * (3 - 2 * tx); const x0 = ix % nx, x1 = (ix + 1) % nx; const a = L[y0 * n + x0], b = L[y0 * n + x1], c = L[y1 * n + x0], d = L[y1 * n + x1]; out[y * S + x] += amp * (a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty); } } };
  const F = () => new Float32Array(S * S), norm = (a) => { let lo = 1e9, hi = -1e9; for (const v of a) { if (v < lo) lo = v; if (v > hi) hi = v; } for (let i = 0; i < a.length; i++) a[i] = (a[i] - lo) / (hi - lo); return a; };
  const fbm = F(); for (let o = 0, n = 4, a = 1; o < 7; o++, n *= 2, a *= 0.55) layer(n, n, fbm, a); norm(fbm);
  const grain = F(); layer(128, 128, grain, 0.6); layer(256, 256, grain, 0.7); layer(512, 512, grain, 0.5); norm(grain);
  const streak = F(); layer(32, 2, streak, 0.6); layer(64, 4, streak, 0.9); layer(128, 4, streak, 0.8); layer(256, 8, streak, 0.5); norm(streak);
  const chips = F(); { const n = 22, px = [], G = Array.from({ length: n * n }, () => [r(), r(), Math.pow(r(), 2.2)]); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const w = fbm[y * S + x] - 0.5, gx = x / S * n + w * 0.9, gy = y / S * n + grain[y * S + x] * 0.25, ix = Math.floor(gx), iy = Math.floor(gy); let b = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const c = G[((iy + j + n) % n) * n + ((ix + i + n) % n)], d = Math.hypot(ix + i + c[0] - gx, (iy + j + c[1] - gy) * 1.25); b = Math.max(b, c[2] * 1.1 - d); } chips[y * S + x] = Math.max(0, b); } norm(chips); }
  const hf = F(); layer(48, 48, hf, 0.5); layer(96, 96, hf, 0.6); layer(192, 192, hf, 0.35); layer(256, 256, hf, 0.18); const hc = F(); layer(6, 6, hc, 1); layer(12, 12, hc, 0.7); layer(24, 24, hc, 0.35);
  const A = new Uint8Array(S * S * 4), B = new Uint8Array(S * S * 4), g = (h, x, y, k) => [h[y * S + (x + 1) % S] - h[y * S + (x + S - 1) % S], h[((y + 1) % S) * S + x] - h[((y + S - 1) % S) * S + x]].map((v) => Math.max(0, Math.min(255, 127.5 + v * k * 127.5)));
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = y * S + x, a = g(hf, x, y, 2.2), b = g(hc, x, y, 9); A[i * 4] = fbm[i] * 255; A[i * 4 + 1] = grain[i] * 255; A[i * 4 + 2] = chips[i] * 255; A[i * 4 + 3] = streak[i] * 255; B[i * 4] = a[0]; B[i * 4 + 1] = a[1]; B[i * 4 + 2] = b[0]; B[i * 4 + 3] = b[1]; }
  const T = (d) => { const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t; };
  return (cache = { a: T(A), b: T(B) });
}

/** Sky visibility volume around the superstructure: rasterise the triangles into voxels, then march a few rays per cell. R = upper hemisphere, G = all round */
export function bakeAO(geos, min, max, cell) {
  const n = [0, 1, 2].map((i) => Math.ceil((max[i] - min[i]) / cell)), [nx, ny, nz] = n, occ = new Uint8Array(nx * ny * nz), ix = (x, y, z) => x + nx * (y + ny * z);
  for (const g of geos) { const P = g.pos, I = g.idx; for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const e = Math.max(Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]), Math.hypot(P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]), Math.hypot(P[c] - P[b], P[c + 1] - P[b + 1], P[c + 2] - P[b + 2])); if (e < cell * 0.45) continue; // tiny parts do not occlude
    const s = Math.min(400, Math.ceil(e / cell * 1.6)); for (let i = 0; i <= s; i++) for (let j = 0; j <= s - i; j++) { const u = i / s, v = j / s, w = 1 - u - v, x = Math.floor((P[a] * w + P[b] * u + P[c] * v - min[0]) / cell), y = Math.floor((P[a + 1] * w + P[b + 1] * u + P[c + 1] * v - min[1]) / cell), z = Math.floor((P[a + 2] * w + P[b + 2] * u + P[c + 2] * v - min[2]) / cell); if (x >= 0 && y >= 0 && z >= 0 && x < nx && y < ny && z < nz) occ[ix(x, y, z)] = 1; } } }
  const D = []; for (let i = 0; i < 26; i++) { const y = 1 - (i + 0.5) / 26 * 2, r = Math.sqrt(1 - y * y), a = i * 2.39996; D.push([Math.cos(a) * r, y, Math.sin(a) * r]); }
  const out = new Uint8Array(nx * ny * nz * 2), steps = Math.round(2.4 / cell);
  for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { let up = 0, uw = 0, al = 0; for (const d of D) { let v = 1; for (let s = 1; s <= steps; s++) { const X = Math.floor(x + 0.5 + d[0] * s), Y = Math.floor(y + 0.5 + d[1] * s), Z = Math.floor(z + 0.5 + d[2] * s); if (X < 0 || Y < 0 || Z < 0 || X >= nx || Y >= ny || Z >= nz) break; if (occ[ix(X, Y, Z)]) { v = s / steps * 0.55; break; } } al += v; if (d[1] > 0) { up += v * d[1]; uw += d[1]; } } const o = ix(x, y, z) * 2; out[o] = up / uw * 255; out[o + 1] = al / D.length * 255; }
  const t = new THREE.Data3DTexture(out, nx, ny, nz); t.format = THREE.RGFormat; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
  return { texture: t, min: new THREE.Vector3(...min), size: new THREE.Vector3(nx * cell, ny * cell, nz * cell) };
}

/** declare shared uniforms only if the core sky/fog chunk does not declare them already */
export const declare = (names) => names.map(([t, n]) => (new RegExp(`uniform[^;]*\\b${n}\\b`).test(FOG_GLSL) ? '' : `uniform ${t} ${n};\n`)).join('');
export const STATIONS = 12;
const HEAD = declare([['float', 'uTime'], ['float', 'uRain']]) + /* glsl */`
varying vec3 vOP, vON, vBP, vTint; varying vec4 vM; varying vec2 vP;
#ifdef SK_CREW
varying vec3 vSN;
#endif
uniform sampler2D uNa, uNb; uniform highp sampler3D uAo; uniform vec3 uAoMin, uAoSize, uGlowPos, uGlowCol; uniform float uWetLine, uDrain, uWash[${STATIONS}]; uniform vec2 uHullZ; uniform vec4 uSlot, uSlot2; uniform vec3 uDeckP;
vec3 kAlb, kEmit, kGrad; float kRough, kMetal, kWet, kH, kAo, kSky;
ivec3 bA, bB; vec2 bW; vec3 bX, bY, bN;
// biplanar mapping after Inigo Quilez, https://iquilezles.org/articles/biplanar/
void biInit(vec3 p, vec3 n){ bN=n; n=abs(n); bX=dFdx(p); bY=dFdy(p);
  bA=(n.x>n.y&&n.x>n.z)?ivec3(0,1,2):(n.y>n.z)?ivec3(1,2,0):ivec3(2,0,1);
  ivec3 mi=(n.x<n.y&&n.x<n.z)?ivec3(0,1,2):(n.y<n.z)?ivec3(1,2,0):ivec3(2,0,1);
  bB=ivec3(3)-mi-bA; vec2 w=vec2(n[bA.x],n[bB.x]); w=clamp((w-.5773)/(1.-.5773),0.,1.); w=pow(w,vec2(.6)); bW=w/max(w.x+w.y,1e-4); }
vec4 bi(sampler2D t, vec3 p, float s){
  vec4 a=textureGrad(t,vec2(p[bA.y],p[bA.z])*s,vec2(bX[bA.y],bX[bA.z])*s,vec2(bY[bA.y],bY[bA.z])*s);
  if(bW.y<.02) return a;
  return a*bW.x+textureGrad(t,vec2(p[bB.y],p[bB.z])*s+.37,vec2(bX[bB.y],bX[bB.z])*s,vec2(bY[bB.y],bY[bB.z])*s)*bW.y; }
vec3 biGrad(vec3 p, float s, bool coarse){ // world-aligned gradient of the noise height on the dominant plane
  vec4 a=textureGrad(uNb,vec2(p[bA.y],p[bA.z])*s,vec2(bX[bA.y],bX[bA.z])*s,vec2(bY[bA.y],bY[bA.z])*s)*2.-1.; vec2 g=coarse?a.zw:a.xy; vec3 o=vec3(0.); o[bA.y]=g.x; o[bA.z]=g.y; return o; }
float h1(float n){ return fract(sin(n*12.9898)*43758.5453); }
float slotRow(vec2 p, vec4 s, float aa){ // s = pitch, half length, centre below the deck, half height
  float c=mod(p.x,s.x)-s.x*.5; vec2 q=abs(vec2(c,p.y+s.z))-vec2(s.y-s.w,0.); float d=length(max(q,0.))-s.w+min(max(q.x,q.y),0.); return smoothstep(aa,-aa,d); }
void skSurface(float face){
  vec3 p=vOP, n=normalize(vON)*face; float kind=floor(vM.w+.5); biInit(p,n);
#ifdef SK_CREW
  n=normalize(vSN)*face;                                    // the cloth pattern stays on the man, light and water follow the pose
#endif
  float dist=length(vSkW-cameraPosition), aa=max(fwidth(vP.x),fwidth(vP.y));
  vec4 lo=bi(uNa,p+3.1,.11), hi=bi(uNa,p,.9), md=bi(uNa,p+7.7,.37);
  vec3 col=vTint; float rough=vM.y, metal=vM.x, wear=vM.z, H=0., bumpN=.05; kEmit=vec3(0.); kGrad=vec3(0.);
  float vert=1.-smoothstep(.45,.85,abs(n.y)), up=smoothstep(.5,.95,n.y);
  float hor=abs(n.x)>abs(n.z)?p.z:p.x; vec4 st=texture2D(uNa,vec2(hor*.42,p.y*.07)); float runs=st.a;
  vec3 xg=vec3(0.); float hB=vBP.y; float por=.7, noWet=0., slot=0.;
  if(kind<.5||kind==6.){                                   // painted steel / outer hull
    col*=.74+.5*lo.r; col*=.9+.2*md.g; col=mix(col,vec3(dot(col,vec3(.33)))*1.35,smoothstep(.55,.85,lo.r+md.r*.25-.12)*.5); // sun-bleached, chalky
    if(kind==6.){                                           // plating: strakes, weld seams, dished plates, limber holes
      vec2 g=vec2(vP.x,vP.y); float row=floor(g.y/.92); vec2 q=vec2(mod(g.x+row*1.9,3.8),mod(g.y,.92));
      float sx=min(q.x,3.8-q.x), sy=min(q.y,.92-q.y); float seam=max(smoothstep(.02+aa,.004,sx),smoothstep(.02+aa,.004,sy)); H+=seam*.004*step(aa,.05); col*=1.-.25*seam;
      col*=.93+.14*h1(row*7.+floor((g.x+row*1.9)/3.8));
      float frame=abs(mod(g.x,.6)-.3)/.3; H+=-.006*pow(1.-frame,2.)*(1.-smoothstep(.02,.1,aa));
      slot=max(slotRow(vP,uSlot,max(aa,.004)),slotRow(vP,uSlot2,max(aa,.004)))*step(uHullZ.x*.92,vP.x)*step(vP.x,uHullZ.y*.9);
      float around=slotRow(vP,uSlot+vec4(0.,.05,0.,.03),.03); wear=max(wear,.25*around);
      float low=smoothstep(.55,-.35,hB+lo.r*.6-.3); col=mix(col,vec3(.028,.034,.022)*(.6+.9*md.r),low*.8); rough=mix(rough,.8,low*.6); // weed and slime at the waterline
      col=mix(col,vec3(.055,.016,.012)*(.7+.6*md.r),smoothstep(-1.1,-1.5,hB+md.r*.1));
      float r2=smoothstep(.0,.5,-vP.y-uSlot.z)*smoothstep(1.8,.5,-vP.y-uSlot.z); runs=mix(runs,min(1.,runs+.10),r2);
    }
    if(kind<.5&&vP.x>20.){ // tower plating: butt and lap welds, slightly dished plates
      vec2 g=vP-vec2(20.,-10.); float row=floor(g.y/1.35); vec2 q=vec2(mod(g.x+row*.8,1.7),mod(g.y,1.35)); float sx=min(q.x,1.7-q.x), sy=min(q.y,1.35-q.y), w=max(aa*1.2,.007); float seam=max(smoothstep(w*1.8,w*.4,sx),smoothstep(w*1.8,w*.4,sy))*(1.-smoothstep(.02,.06,aa));
      H+=seam*.0035; col*=1.-.22*seam; wear+=.12*seam; col*=.92+.16*h1(row*5.+floor((g.x+row*.8)/1.7)); float rv=length(vec2(sy-.045,mod(q.x,.085)-.0425)); H+=smoothstep(.013,.007,rv)*.003*step(aa,.006); }
    vec4 fi=bi(uNa,p+1.3,3.1); float chipv=hi.b*.42+fi.b*.34+(fi.g-.5)*.22+(hi.r-.5)*.25+wear*(.26+.5*md.r)+(lo.r-.5)*.3; float th=.6; 
    float chip=smoothstep(th,th+.035+min(.2,dist*.004),chipv), prim=smoothstep(th-.09,th-.02,chipv);
    float rustZ=smoothstep(.45,.75,lo.r*.6+md.r*.5), run=vert*smoothstep(.60,.86,runs*.8+rustZ*.28)*(kind==6.?.5:.5);
    vec3 rust=mix(vec3(.105,.034,.012),vec3(.23,.088,.03),hi.r)*(.6+.7*hi.g);
    col=mix(col,rust*.75,run); rough=mix(rough,.85,run*.7);
    col=mix(col,rust,prim*(.35+.5*rustZ)); rough=mix(rough,.88,prim*.8);
    float bare=chip*smoothstep(.3,.75,wear+hi.g*.35); vec3 stl=vec3(.33,.32,.31)*(.7+.5*hi.g);
    col=mix(col,mix(rust*.8,stl,bare),chip); metal=mix(metal,.85*bare,chip); rough=mix(rough,mix(.85,.42,bare),chip); H-=.0012*prim+.0008*chip;
    float dirt=vert*smoothstep(.35,.75,1.-st.r)*.35+(1.-vert)*smoothstep(.55,.3,md.r)*.35; col*=1.-dirt;
    float salt=smoothstep(.56,.8,md.r*.55+hi.g*.25+lo.r*.35)*smoothstep(.8,2.2,hB)*.22; col=mix(col,vec3(.30,.31,.31),salt); rough=mix(rough,.9,salt);
    bumpN=.06; col=mix(col,vec3(.0015),slot); rough=mix(rough,1.,slot); metal*=1.-slot; H-=slot*.006;
  } else if(kind==7.){                                      // slotted deck: vP = (athwartships, along), planks run fore and aft
    float pw=uDeckP.x, gap=uDeckP.y, id=floor(vP.x/pw), fx=vP.x/pw-id, a1=fwidth(vP.x)/pw; float g=smoothstep(gap+a1,gap-a1,min(fx,1.-fx)*2.)*mix(1.,.8,clamp(a1*3.,0.,1.));
    g=mix(g,gap*1.4,smoothstep(.18,.5,a1));
    float L=4.2, zz=vP.y+h1(id)*L, bid=floor(zz/L), fz=mod(zz,L), a2=fwidth(vP.y); float butt=smoothstep(.006+a2,.002,min(fz,L-fz))*step(a2,.03);
    float tone=h1(id*3.1+bid*17.); vec4 gr=texture2D(uNa,vec2(vP.x*2.2+tone*7.,vP.y*.16+tone)), gr2=texture2D(uNa,vec2(vP.x*.9,vP.y*.05).yx*vec2(1.,1.)+tone);
    vec4 gs=texture2D(uNa,vec2(vP.x*1.7+tone,vP.y*.045));
    if(uDeckP.z>.5){ // steel deck with raised tread
      col*=.8+.45*lo.r; col=mix(col,vec3(.14,.055,.02),smoothstep(.62,.85,md.r)*.45); H+=.002*step(.5,hi.g); }
    else { col*=(.55+.75*tone)*(.6+.75*gs.a); col=mix(col,vec3(dot(col,vec3(.4)))*1.55,smoothstep(.35,.8,lo.r)*.55); H+=(gs.a-.5)*.0035+(fx-.5)*(tone-.5)*.004;
      float bolt=mod(vP.y+.35,1.4)-.7; float bd=length(vec2((abs(fx-.5)-.0)*pw,bolt)); float bo=smoothstep(.011+a2,.007,bd)*step(a2,.02); col=mix(col,vec3(.05,.03,.02),bo); H-=bo*.002; }
    H-=max(g,butt*.6)*.022; H*=1.-smoothstep(.02,.09,a1); xg.x=-sign(fx-.5)*smoothstep(.26,.5,abs(fx-.5))*.45*(1.-smoothstep(.1,.4,a1))+(tone-.5)*.05; col=mix(col,vec3(.0012,.0013,.0015),max(g,butt*.8)*.97); rough=mix(.82,1.,g); por=1.; slot=g; bumpN=.05;
    col*=mix(1.,.7+.6*lo.r,.6);
  } else if(kind==8.){ if(length(vBP.xz-uGlowPos.xz)<.32) discard; // hatch shaft
                                      // teak grating on the bridge floor
    vec2 q=vP/.062, f=abs(fract(q)-.5), a1=fwidth(q); float hole=smoothstep(.29+a1.x,.29-a1.x,f.x)*smoothstep(.29+a1.y,.29-a1.y,f.y); hole=mix(hole,.33,smoothstep(.3,.8,max(a1.x,a1.y)));
    col*=.7+.6*md.r+.3*(hi.a-.5); col=mix(col,vec3(.001),hole*.96); H-=hole*.02; slot=hole; rough=.8; por=1.;
  } else if(kind==1.){ float s=texture2D(uNa,vec2(p.x+p.y,p.z*.12)*1.7).a; col*=.55+.8*s; rough=.55+.3*hi.g; H+=(s-.5)*.002; por=1.; }
  else if(kind==2.){                                        // machined metal: scratches, grease, light rust bloom
    vec4 sc=texture2D(uNa,vec2(p.x*1.6+p.y*1.6,p.z*.35)); col*=.65+.6*md.r; rough=clamp(rough+(hi.g-.5)*.3+(sc.a-.5)*.25,.12,1.);
    float gre=smoothstep(.55,.75,lo.r*.5+md.r*.6); col=mix(col,col*.45,gre*.8); metal=mix(metal,metal*.5,gre); rough=mix(rough,.22,gre*.7);
    float rb=smoothstep(.62,.8,hi.r*.4+md.b*.3+lo.r*.45-wear*.2); col=mix(col,vec3(.15,.055,.02)*(.6+hi.g),rb*.75); metal*=1.-rb*.8; rough=mix(rough,.85,rb);
    float ed=wear*smoothstep(.35,.7,hi.g+md.r*.4); col=mix(col,vec3(.42,.41,.39),ed*.8*(1.-gre)); metal=mix(metal,.95,ed*.7); rough=mix(rough,.3,ed*.6); bumpN=.03;
  } else if(kind==3.){ col*=.75+.5*md.r; col=mix(col,col*1.6,smoothstep(.6,.8,hi.r)*.3); bumpN=.05; por=.35; rough+=(hi.g-.5)*.12; }
  else if(kind==5.){ noWet=1.; bumpN=0.; } else if(kind==9.){ kEmit=col*uGlowCol*1.6; col=vec3(.01); bumpN=0.; } else if(kind==11.){ // compass / bearing dial under glass, faint luminous paint
    float r=length(vP), a=atan(vP.x,vP.y)*57.29578, e=fwidth(r)*1.2, dg=max(r,.01)*.01745; float t10=abs(mod(a+5.,10.)-5.)*dg, t30=abs(mod(a+15.,30.)-15.)*dg, ae=max(e,.0012);
    float ink=smoothstep(ae*1.6,ae*.4,t10)*step(.8,r/vM.z)*step(r/vM.z,.93)+smoothstep(ae*2.4,ae*.9,t30)*step(.68,r/vM.z)*step(r/vM.z,.93)+smoothstep(e*1.5,e*.4,abs(r-vM.z*.95)); ink=max(ink,smoothstep(.0042,.0028,abs(vP.x)-.004*(1.-max(vP.y,0.)/vM.z))*step(-vM.z*.3,vP.y)*step(vP.y,vM.z*.62)); ink=clamp(ink,0.,1.);
    col=mix(vec3(.012,.014,.016),vec3(.5,.5,.42),ink); rough=.08; kEmit=vec3(.25,.8,.45)*ink*uNight*.012; bumpN=0.; noWet=.7; }
  else if(kind==10.){ // skin; the front of a face carries its own coordinates: x, y in metres from the joint of the skull. vM.z = stubble
    col*=.82+.36*md.r; bumpN=.02; por=.15; if(vP.y<10.){ vec2 f=vP, e=vec2(abs(f.x)-.0315,f.y-.0688); float a=max(fwidth(f.y),.0007), s=vM.z;
      col*=mix(vec3(1.),vec3(1.12,.86,.82),smoothstep(.03,.0,length(vec2(abs(f.x)-.03,(f.y-.035)*1.2)))*.8+smoothstep(.02,.0,length(f-vec2(0.,.034)))); // wind on cheeks and nose
      float jaw=smoothstep(.03,.006,f.y)+smoothstep(.052,.062,abs(f.x))*smoothstep(.07,.045,f.y); col=mix(col,vec3(.05,.037,.03),clamp(jaw,0.,1.)*s*(.45+.35*hi.g));
      float lip=smoothstep(.0115,.0095,abs(f.y+.0025)*1.15+f.x*f.x*9.)*smoothstep(.024,.02,abs(f.x)); col=mix(col,vec3(.24,.085,.07)*(.7+.5*md.r),lip*.75*(1.-s*.5)); col*=1.-.7*smoothstep(.0012+a,.0004,abs(f.y+.0022))*smoothstep(.023,.018,abs(f.x));
      vec2 b=vec2(abs(f.x)-.034,f.y-.0905+pow(abs(abs(f.x)-.03)*8.,2.)*.05); col=mix(col,vec3(.028,.018,.012),smoothstep(.0042+a*.5,.0018,abs(b.y))*smoothstep(.021,.014,abs(b.x))*.85); // brows
      float h=.0058*(1.-e.x*e.x/(.0142*.0142)), op=smoothstep(a*.7,-a*.7,abs(e.y+.0006)-h); vec3 ey=mix(vec3(.3,.28,.25),vec3(.035,.045,.05),smoothstep(.0062+a*.5,.0052-a*.5,length(e*vec2(1.,.95)))); ey*=.55+.45*smoothstep(.006,-.002,e.y); col=mix(col,ey,op); rough=mix(rough,.18,op); // eyes
      col*=1.-.6*smoothstep(.0016+a,.0,abs(e.y+.0006-max(h,0.)))*smoothstep(.0155,.013,abs(e.x)); col*=1.-.25*smoothstep(.011,.004,length(e*vec2(.6,1.)))*(1.-op); } }
  // --- water: below 1.5 m everything is wet, higher parts after a dive (uWetLine), decks under wash (uWash), rain
  float fz=clamp((vBP.z-uHullZ.x)/(uHullZ.y-uHullZ.x),0.,.999)*float(${STATIONS - 1}); int iw=int(fz); float wash=mix(uWash[iw],uWash[min(iw+1,${STATIONS - 1})],fract(fz))*smoothstep(3.4,1.9,hB);
  float line=smoothstep(uWetLine+.7,uWetLine-.5,hB+(lo.r-.5)*1.6+(st.a-.5)*.9);
  float spray=smoothstep(.62,.35,lo.g*.3+md.r*.55+hB*.035)*.75;                         // drying patches of old spray
  float wet=max(max(line,wash),max(spray,uRain)); wet=clamp(wet,0.,1.)*(1.-noWet)*(1.-slot);
  float pud=wet*up*smoothstep(.52,.32,md.r*.6+lo.r*.4)*(1.-slot)*(kind==7.?.3:1.);
  // wet surface response after Sebastien Lagarde, "Water drop 3b" (porosity darkens the diffuse, gloss moves towards water)
  float poro=clamp((rough-.35)/.4,0.,1.)*por, fac=mix(1.,.28,(1.-metal)*poro); col*=mix(1.,fac,wet); float g0=1.-rough; g0=mix(1.,g0,mix(1.,fac,.62*wet)); g0=mix(g0,max(g0,.72),wet*.8); rough=1.-g0;
  rough=mix(rough,.06,pud); col*=1.-.35*pud; metal*=1.-.8*pud; H*=1.-.5*pud;
  // running water after surfacing or under wash
  float fl=max(uDrain*smoothstep(uWetLine+.3,uWetLine-.3,hB),wash)*(1.-uCamUnder); if(fl>.02){
    float a=texture2D(uNa,vec2(hor*1.3,p.y*.16+uTime*.55)).a, b=texture2D(uNa,vec2(hor*.7+.3,p.y*.1+uTime*.37)).a; float s=smoothstep(.62,.8,a*.6+b*.5)*vert*fl;
    vec2 q=vBP.xz; float dir=sign(q.x+.001); float f1=texture2D(uNa,vec2(q.x*.35-dir*uTime*.22,q.y*.2)).r, f2=texture2D(uNa,vec2(q.x*1.3-dir*uTime*.6,q.y*1.1+f1*.3)).r, f3=texture2D(uNa,vec2(q.x*4.1-dir*uTime*1.5,q.y*3.3+f2*.4)).r; float lace=1.-abs(f2*.6+f3*.4-.5)*7.; float fo=clamp(lace,0.,1.)*smoothstep(.4,.75,f1+.15*f3)*up*fl*(1.-slot*.6);
    col=mix(col,vec3(.42,.46,.47),max(s*.3,fo*.5)); rough=mix(rough,.12,max(s,up*fl*.8)); H+=s*.002+f2*.004*up*fl; }
  // --- ambient visibility
  vec3 q=(vBP+n*.16-uAoMin)/uAoSize; vec2 ao=vec2(1.); if(all(greaterThan(q,vec3(0.)))&&all(lessThan(q,vec3(1.)))){ ao=texture(uAo,q).rg; vec3 e=min(q,1.-q)*uAoSize; float k=clamp(min(e.x,min(e.y,e.z))*1.5,0.,1.); ao=mix(vec2(1.),ao,k); }
  kSky=clamp(ao.x*1.25-.05,0.03,1.); kAo=mix(clamp(ao.y*1.45-.12,0.04,1.),kSky,.45+.45*max(n.y,0.)); kSky*=1.-slot; kAo*=1.-slot*.9;
  vec3 gl=uGlowPos-vBP; float gd=dot(gl,gl); kEmit+=col*uGlowCol*max(dot(normalize(gl),n)*.8+.2,0.)*.9/(gd+.12)*smoothstep(5.,.4,gd);
  float near=1.-smoothstep(6.,26.,dist); if(bumpN>0.) kGrad=(biGrad(p,kind==3.?1.6:2.3,false)*bumpN*2.2+biGrad(p,.45,true)*(kind==3.?.17:.035))*near*(1.-.75*pud);
  kGrad+=xg; rough=max(rough,.34*smoothstep(5.,30.,dist)*(1.-noWet)*(kind==6.?.6:1.));
  kAlb=max(col,0.); kRough=clamp(rough,.05,1.); kMetal=clamp(metal,0.,1.); kWet=wet; kH=H*near;
}
vec3 skRefl(vec3 r, float rough){ vec3 up=skSky(normalize(vec3(r.x,abs(r.y)+.02+rough*.25,r.z))); vec3 dn=mix(uWaterDeep*1.5,up,.18); return mix(dn,up,smoothstep(-.12-rough*.5,.08+rough*.5,r.y)); }
`;
/** crew: the variant for the skinned men on the bridge */
export function createHullMaterial(env, u, crew = false) {
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.6, metalness: 0 }); if (crew) m.defines.SK_CREW = '';
  m.shadowSide = THREE.DoubleSide;
  return applyEnv(m, env, {
    key: 'subhull', uniforms: u, fragmentHead: HEAD,
    vertexHead: 'attribute vec3 color; attribute vec4 aM; attribute vec2 aP; varying vec3 vOP, vON, vBP, vTint; varying vec4 vM; varying vec2 vP; uniform mat4 uBoatInv;\n#ifdef SK_CREW\nvarying vec3 vSN;\n#endif\n',
    onShader(sh) {
      sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vOP=position; vON=normal; vM=aM; vTint=color; vP=aP;\n#ifdef SK_CREW\n vSN=objectNormal;\n#endif').replace('#include <fog_vertex>', '#include <fog_vertex>\n vBP=(uBoatInv*vec4(vSkW,1.)).xyz;');
      const R = (a, b) => { if (!sh.fragmentShader.includes(a)) console.warn('submarine shader: missing', a); sh.fragmentShader = sh.fragmentShader.replace(a, b); };
      R('#include <map_fragment>', 'skSurface(gl_FrontFacing?1.:-1.);');
      R('#include <color_fragment>', 'diffuseColor.rgb=kAlb;');
      R('#include <roughnessmap_fragment>', 'float roughnessFactor=kRough;');
      R('#include <metalnessmap_fragment>', 'float metalnessFactor=kMetal;');
      R('#include <normal_fragment_maps>', `{ vec3 g=kGrad*faceDirection; g-=vON*dot(g,vON);
#ifdef SK_CREW
        { vec3 ra=normalize(vON), rb=normalize(vSN), rc=cross(ra,rb); g+=cross(rc,g)+cross(rc,cross(rc,g))/(1.+max(dot(ra,rb),-.9)); }
#endif
        normal=normalize(normal-normalMatrix2*g);
        // screen-space height bump (Mikkelsen 2010, as in three.js bumpmap_pars_fragment)
        vec3 sx=dFdx(-vViewPosition), sy=dFdy(-vViewPosition); vec3 R1=cross(sy,normal), R2=cross(normal,sx); float det=dot(sx,R1); vec3 gr=sign(det)*(dFdx(kH)*R1+dFdy(kH)*R2); normal=normalize(max(abs(det),1e-9)*normal-gr); }`);
      sh.fragmentShader = sh.fragmentShader.replace(/normalMatrix2\*g/, '(viewMatrix*vec4(uBoatRot*g,0.)).xyz').replace('uniform sampler2D uNa', 'uniform mat3 uBoatRot; uniform sampler2D uNa');
      R('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        { float so=clamp(mix(kSky,kAo,.5)*1.15,0.,1.);
        #ifdef USE_ENVMAP
          radiance*=so;
        #else
          vec3 wr=inverseTransformDirection(reflect(-geometryViewDir,geometryNormal),viewMatrix); radiance+=skRefl(wr,material.roughness)*so*(1.-uCamUnder);
        #endif
          irradiance*=kAo; reflectedLight.directDiffuse*=mix(1.,kAo,.25); if(uCamUnder>.5&&uUnderFog.w>0.){ float k=.3*exp(min(vSkW.y,0.)*.045); reflectedLight.directDiffuse*=k; reflectedLight.directSpecular*=k*.7; } }`);
      // outside camera under water: soft light from above, and the net of light that the waves throw on the hull
      R('#include <emissivemap_fragment>', `totalEmissiveRadiance+=kEmit; if(uCamUnder>.5&&uUnderFog.w>0.){ vec3 wn=(vec4(normal,0.)*viewMatrix).xyz; float up=wn.y*.5+.5, dy=min(vSkW.y,0.); vec2 q=(vSkW.xz-vSkW.y*vec2(.35,.2))*.42; float c=0., a=1.; for(int i=0;i<3;i++){ q+=vec2(sin(q.y*1.7+uTime*(.55+.13*float(i))),cos(q.x*1.5-uTime*.47))*.62; c+=a*(1.-abs(sin(q.x+q.y*.6))); a*=.62; q=mat2(.8,.6,-.6,.8)*q*1.55; } c=pow(c/2.,5.)*3.2;
        totalEmissiveRadiance+=(kAlb+.012)*(uWaterScatter*vec3(9.,9.,8.5)+uKeyColor*.05)*kAo*(.20+1.25*up*up)*(.95+c*3.0*smoothstep(.35,.9,up)*exp(dy*.05)); vec3 vv=normalize(cameraPosition-vSkW); float rim=pow(1.-clamp(dot(vv,wn),0.,1.),3.); totalEmissiveRadiance+=(.35+.65*kWet)*rim*up*uWaterScatter*vec3(1.2,.75,.7)*kAo+(kAlb+.02)*skBoomLit(vSkW,wn)*(.35+.65*kAo); }`);
    },
  });
}
