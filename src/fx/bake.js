// Start-up bake of the effect flipbooks: a tiling 3D noise volume, then ray-marched puffs, water jets and flames,
// lit from six directions and packed in two RGBA atlases.
// Six-way layout (A = right, top, back, alpha / B = left, bottom, front, heat) after Unity's "Realistic smoke lighting with 6-way lighting" (M. Muller, 2023).
// fbm octave detuning after Inigo Quilez, https://iquilezles.org/articles/fbm/
import * as THREE from 'three';
import { makeRng } from '../core/math.js';
export const GRID = 8; // cells per side

function noiseVolume(N) {
  const rng = makeRng(77), data = new Uint8Array(N * N * N * 4);
  const lattice = (n) => { const a = new Float32Array(n * n * n * 3); for (let i = 0; i < a.length; i++) a[i] = rng(); return a; };
  const perlin = (g, n) => { // gradient noise on a wrapping lattice
    const at = (x, y, z, fx, fy, fz) => { const i = (((z % n) * n + (y % n)) * n + (x % n)) * 3; return (g[i] * 2 - 1) * fx + (g[i + 1] * 2 - 1) * fy + (g[i + 2] * 2 - 1) * fz; };
    const q = (t) => t * t * t * (t * (t * 6 - 15) + 10), mix = (a, b, t) => a + (b - a) * t;
    return (u, v, w) => { const x = u * n, y = v * n, z = w * n, X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), a = x - X, b = y - Y, c = z - Z, i = q(a), j = q(b), k = q(c);
      return mix(mix(mix(at(X, Y, Z, a, b, c), at(X + 1, Y, Z, a - 1, b, c), i), mix(at(X, Y + 1, Z, a, b - 1, c), at(X + 1, Y + 1, Z, a - 1, b - 1, c), i), j),
        mix(mix(at(X, Y, Z + 1, a, b, c - 1), at(X + 1, Y, Z + 1, a - 1, b, c - 1), i), mix(at(X, Y + 1, Z + 1, a, b - 1, c - 1), at(X + 1, Y + 1, Z + 1, a - 1, b - 1, c - 1), i), j), k); };
  };
  const worley = (g, n) => (u, v, w) => { const x = u * n, y = v * n, z = w * n, X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z); let m = 9;
    for (let c = -1; c < 2; c++) for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) {
      const i = ((((Z + c + n) % n) * n + ((Y + b + n) % n)) * n + ((X + a + n) % n)) * 3, dx = X + a + g[i] - x, dy = Y + b + g[i + 1] - y, dz = Z + c + g[i + 2] - z, d = dx * dx + dy * dy + dz * dz; if (d < m) m = d; }
    return 1 - Math.min(1, Math.sqrt(m)); };
  const p4 = perlin(lattice(4), 4), p8 = perlin(lattice(8), 8), p16 = perlin(lattice(16), 16), w4 = worley(lattice(4), 4), w8 = worley(lattice(8), 8), w14 = worley(lattice(14), 14);
  let o = 0; const B = (v) => Math.max(0, Math.min(255, v * 255));
  for (let k = 0; k < N; k++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = i / N, v = j / N, w = k / N, a = p4(u, v, w), b = p8(u, v, w), c = p16(u, v, w), x = w4(u, v, w), y = w8(u, v, w), z = w14(u, v, w);
    data[o++] = B(0.5 + a * 0.62 + b * 0.31 + c * 0.16); // smooth fbm
    data[o++] = B(x * 0.6 + y * 0.28 + z * 0.14);         // billows (inverted worley fbm)
    data[o++] = B(y * 0.55 + z * 0.5);                    // fine billows
    data[o++] = B(0.5 + b * 0.5 + c * 0.5);               // fine fbm
  }
  const t = new THREE.Data3DTexture(data, N, N, N); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}

const FS = /* glsl */`
precision highp float; precision highp sampler3D;
layout(location=0) out vec4 oA; layout(location=1) out vec4 oB;
in vec2 vUv; uniform sampler3D uN; uniform float uSheet;
#define G ${GRID}.
float cellRow, cellCol, age, seed;
vec4 N(vec3 p){ return texture(uN,p); }
float remap(float v,float a,float b){ return clamp((v-a)/(b-a),0.,1.); }
// density at p in the unit cube [-1,1]
float puff(vec3 p){
  float lim=smoothstep(.83,.70,length(p)); p*=.84;
  vec3 o=vec3(seed*.37,seed*.71+age*.10,seed*.13);
  vec4 n=N(p*.24+o); vec4 m=N(p*.61+o.zxy*1.7+n.x*.05);
  float r=length(p*vec3(1.,1.04,1.)+(n.xwx-.5)*vec3(.35,.3,.3));
  float body=mix(.60,.70,age)-r+(n.y-.45)*mix(.85,1.0,age)+(m.y-.45)*.36+(m.z-.4)*.10;
  float d=smoothstep(0.,mix(.20,.46,age),body);
  d*=mix(1.,smoothstep(.22,.75,m.x+n.x*.35-.12),age*.75);       // tears open with age
  float e=length(p)+(m.y-.45)*.62+(n.y-.45)*.34+(m.z-.4)*.16;                 // thins out inside the painted part of the cell (.84): a clipped puff shows a straight edge
  return d*smoothstep(.86,.50,e)*lim*mix(8.,3.2,age);
}
// one finger of a water column: narrow, streaked, shredded at the top
float jet(vec3 p){
  float y=p.y*.5+.5; vec3 o=vec3(seed*.31,seed*.17,seed*.57);
  vec4 n=N(vec3(p.x*.30,p.y*.13,p.z*.30)+o); vec4 m=N(vec3(p.x*.95,p.y*.27,p.z*.95)+o.yzx); vec4 k=N(p*vec3(1.7,.95,1.7)+o.zxy);
  float w=mix(.60,.17,pow(y,.85))*smoothstep(-.02,.16,y)*(.75+.5*n.y);
  vec2 c=(n.xw-.5)*vec2(.55,.4)*(.3+y); float r=length(p.xz-c);
  float body=w-r+(m.y-.48)*.42+(m.w-.5)*.30;
  float d=smoothstep(0.,.30,body)*smoothstep(1.,.45+.35*n.x,y)*smoothstep(0.,.18,y);
  d*=mix(1.,smoothstep(.38,.64,k.w*.6+m.x*.45),smoothstep(-.1,.7,y)*.95);
  return d*6.*smoothstep(1.,.88,abs(p.x));
}
// ragged spray / mist with droplets
float mist(vec3 p){
  vec3 o=vec3(seed*.21,seed*.43-age*.05,seed*.83); vec4 n=N(p*.30+o), m=N(p*.95+o.yzx), k=N(p*2.1+o.zxy);
  float body=.62-length(p)+(n.y-.45)*.95+(m.w-.5)*.55;
  float d=smoothstep(0.,.5,body)*smoothstep(.30,.72,m.x*.5+k.w*.55);
  return d*mix(5.,1.9,age)*smoothstep(1.,.8,length(p));
}
// flame: loops because the volume tiles in y
float flame(vec3 p,float t){
  float y=p.y*.5+.5; vec3 o=vec3(seed*.31,0.,seed*.57);
  vec4 n=N(vec3(p.x*.28,p.y*.21-t,p.z*.28)+o); vec4 m=N(vec3(p.x*.62,p.y*.42-t*2.,p.z*.62)+o.zyx);
  vec2 c=(n.xw-.5)*vec2(1.0,.6)*y; float w=mix(.44,.02,pow(y,.75))*smoothstep(-.1,.3,y);
  float body=w-length(p.xz-c)+(n.y-.5)*.95*(.3+y)+(m.y-.5)*.55;
  return smoothstep(0.,.20,body)*smoothstep(.98,.7,y)*smoothstep(1.,.86,abs(p.x))*5.;
}
float D(vec3 p){
  if(uSheet<.5) return puff(p);
  if(cellRow<2.) return jet(p);
  if(cellRow<4.) return mist(p);
  return flame(p,fract((cellRow-4.)*.25+cellCol/32.));
}
float L(vec3 p,vec3 d){ float s=0., h=.09; for(int i=0;i<5;i++){ s+=D(p+d*h)*h*1.1; h*=1.55; } return s; }
// two-lobe Beer: single scattering plus a soft multiple scattering tail
float T(float s,float k){ return .62*exp(-s*k)+.38*exp(-s*k*.22); }
void main(){
  vec2 g=vUv*G; vec2 c=floor(g); cellCol=c.x; cellRow=c.y; vec2 q=(fract(g)*2.-1.)*1.02;
  if(uSheet<.5){ float v=floor(c.y*.5); float f=mod(c.y,2.)*8.+c.x; age=f/15.; seed=1.7+v*3.1; }
  else if(cellRow<2.){ age=0.; seed=2.3+(c.y*8.+c.x)*1.37; }
  else if(cellRow<4.){ age=c.x/7.; seed=5.1+c.y*2.3; }
  else { age=0.; seed=4.4; }
  const int S=36; float dz=2./float(S), tr=1., heat=0.; vec3 a=vec3(0.), b=vec3(0.); float k=uSheet<.5?.95:.95;
  float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);
  float front=0., wsum=0.;
  for(int i=0;i<S;i++){
    vec3 p=vec3(q,1.-(float(i)+j)*dz); float d=D(p); if(d<.01) continue;
    float al=1.-exp(-d*dz*1.35), w=al*tr;
    a+=w*vec3(T(L(p,vec3(1,0,0)),k),T(L(p,vec3(0,1,0)),k),T(L(p,vec3(0,0,-1)),k));
    b+=w*vec3(T(L(p,vec3(-1,0,0)),k),T(L(p,vec3(0,-1,0)),k),T(L(p,vec3(0,0,1)),k));
    float e; if(uSheet>.5&&cellRow>3.) e=smoothstep(0.,4.5,d)*(1.-.35*(p.y*.5+.5)); else { vec4 n=N(p*.42+vec3(seed*.9,seed*.4+age*.12,.2)); e=remap(n.y*.75+n.w*.35,.28,.78)*(1.1-.45*length(p)); }
    heat+=w*e; wsum+=w; tr*=1.-al; if(tr<.01) break;
  }
  float A=1.-tr, inv=1./max(wsum,1e-3);
  oA=vec4(a*inv,A); oB=vec4(b*inv,heat*inv);
}`;

/** returns { smoke:[A,B], spray:[A,B], noise, dispose } */
export function bakeFlipbooks(renderer, quality) {
  const size = quality === 'low' ? 1024 : 2048, noise = noiseVolume(48);
  const mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms: { uN: { value: noise }, uSheet: { value: 0 } },
    vertexShader: 'out vec2 vUv; uniform vec2 uRow; void main(){ vUv=vec2(uv.x,(uv.y+uRow.x)/uRow.y); gl_Position=vec4(position.x,vUv.y*2.-1.,0.,1.); }', fragmentShader: FS });
  mat.uniforms.uRow = { value: new THREE.Vector2(0, GRID) };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat), scene = new THREE.Scene(), cam = new THREE.Camera(); mesh.frustumCulled = false; scene.add(mesh);
  const prev = renderer.getRenderTarget(), ac = renderer.autoClear, sh = renderer.shadowMap.autoUpdate, tm = renderer.toneMapping; renderer.autoClear = false; renderer.shadowMap.autoUpdate = false; renderer.toneMapping = THREE.NoToneMapping;
  const sheets = [0, 1].map((s) => {
    const rt = new THREE.WebGLRenderTarget(size, size, { count: 2, depthBuffer: false, type: THREE.UnsignedByteType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true });
    for (const t of rt.textures) { t.generateMipmaps = false; }
    mat.uniforms.uSheet.value = s;
    for (let r = 0; r < GRID; r++) { // one row per draw keeps slow GPUs away from the watchdog
      if (r === GRID - 1) for (const t of rt.textures) t.generateMipmaps = true;
      mat.uniforms.uRow.value.x = r; renderer.setRenderTarget(rt); renderer.render(scene, cam);
    }
    return rt;
  });
  renderer.setRenderTarget(prev); renderer.autoClear = ac; renderer.shadowMap.autoUpdate = sh; renderer.toneMapping = tm; mat.dispose(); mesh.geometry.dispose();
  return { smoke: sheets[0].textures, spray: sheets[1].textures, noise, dispose() { sheets.forEach((s) => s.dispose()); noise.dispose(); } };
}
