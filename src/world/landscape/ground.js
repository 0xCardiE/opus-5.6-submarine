// Terrain mesh: adaptive quadtree patches (fine at the coast and near the action, coarse inland), one rock/heather/scrub shader, shoreline boulders.
import * as THREE from 'three';
import { makeRng, clamp, smoothstep } from '../../core/math.js';
import { noise2, fbm } from '../terrain.js';
import { HEAD, envUniforms } from './shading.js';
const R = 16; // quads per patch side

export function createGround(ctx, terrain, { style, focus }) {
  const H = terrain.heightAt, B = terrain.bounds, size = B.maxX - B.minX, low = ctx.quality === 'low' ? 2 : 1;
  const vis = (x, z) => { // height for the eye: heightAt + metre-scale relief that gives a ragged waterline
    const h = H(x, z); if (h < -6) return h;
    const r = (noise2(x / 23, z / 23, 5) - 0.5) * 1.5 + (noise2(x / 9, z / 9, 6) - 0.5) * 0.7; return h + r * smoothstep(-5, 0.3, h) * (h < 0.5 ? 0.75 : 1 + smoothstep(2, 14, h) * 1.4);
  };
  const interest = (x, z) => { let d = 1e9; for (const f of focus) d = Math.min(d, Math.hypot(x - f[0], z - f[1]) - f[2]); return Math.max(0, d); };
  const leaves = [];
  (function split(x, z, S) {
    const cx = x + S / 2, cz = z + S / 2, half = S * 0.71, sd = terrain.shoreDist(cx, cz); if (sd < -half - 320 && S < 3000) return;
    const far = interest(cx, cz), want = (180 + clamp((far - 1300) * 0.12, 0, 900)) * low + 0.4 * Math.max(0, Math.abs(sd) - half);
    if (S > want * 1.42 && S > 100) { const s = S / 2; split(x, z, s); split(x + s, z, s); split(x, z + s, s); split(x + s, z + s, s); return; }
    let m = -1e9; for (let j = 0; j <= 6; j++) for (let i = 0; i <= 6; i++) m = Math.max(m, H(x + S * i / 6, z + S * j / 6)); if (m > -9) leaves.push([x, z, S]);
  })(B.minX, B.minZ, size);
  // key light (sun or moon) shadow by a short march over the height field
  const L = ctx.env.uniforms.uKeyDir.value, lh = Math.hypot(L.x, L.z) || 1e-3, tan = L.y / lh, lx = L.x / lh, lz = L.z / lh;
  const shade = (x, z, h) => { let s = 1; for (let d = 30, i = 0; i < 16; i++, d *= 1.33) s = Math.min(s, 0.5 + (h + 2 + d * tan - H(x + lx * d, z + lz * d)) / (d * 0.09 + 3)); return clamp(s); };
  const groups = new Map(), key = (l) => { const k = size / 4; return Math.floor((l[0] + l[2] / 2 - B.minX) / k) * 4 + Math.floor((l[1] + l[2] / 2 - B.minZ) / k); };
  for (const l of leaves) (groups.get(key(l)) || groups.set(key(l), []).get(key(l))).push(l);
  const mat = new THREE.ShaderMaterial({ uniforms: envUniforms(ctx, {}), defines: style === 'orkney' ? { ORKNEY: 1 } : {}, side: THREE.DoubleSide, vertexShader: VS, fragmentShader: FS });
  const group = new THREE.Group(), n1 = R + 1; let tris = 0;
  for (const ls of groups.values()) {
    const nv = ls.length * (n1 * n1 + 4 * n1), pos = new Float32Array(nv * 3), nor = new Int8Array(nv * 4), aux = new Uint8Array(nv * 4), idx = []; let v = 0;
    const put = (x, y, z, src) => { pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z; if (src >= 0) { nor.copyWithin(v * 4, src * 4, src * 4 + 4); aux.copyWithin(v * 4, src * 4, src * 4 + 4); } return v++; };
    for (const [x0, z0, S] of ls) {
      const st = S / R, e = Math.max(5, st * 0.7), base = v;
      for (let j = 0; j < n1; j++) for (let i = 0; i < n1; i++) {
        const x = x0 + i * st, z = z0 + j * st, h = vis(x, z), nx = vis(x - e, z) - vis(x + e, z), nz = vis(x, z - e) - vis(x, z + e), il = 1 / Math.hypot(nx, 2 * e, nz), k = put(x, h, z, -1);
        nor[k * 4] = nx * il * 127; nor[k * 4 + 1] = 2 * e * il * 127; nor[k * 4 + 2] = nz * il * 127;
        const conc = (H(x - 60, z) + H(x + 60, z) + H(x, z - 60) + H(x, z + 60)) / 4 - H(x, z); // valley -> darker, greener
        aux[k * 4] = shade(x, z, h) * 255; aux[k * 4 + 1] = clamp(0.8 - conc * 0.02, 0.3, 1) * 255; aux[k * 4 + 2] = clamp(0.5 + conc * 0.03) * 255; aux[k * 4 + 3] = fbm(x / 260, z / 260, 3, 91) * 255;
      }
      for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) { const a = base + j * n1 + i, b = a + 1, c = a + n1, d = c + 1; if ((i + j) & 1) idx.push(a, c, b, b, c, d); else idx.push(a, c, d, a, d, b); }
      const drop = 1.5 + st * 0.25; // skirts hide the cracks between patch sizes
      for (const f of [(i) => i, (i) => R * n1 + i, (i) => i * n1, (i) => i * n1 + R]) { const s0 = v; for (let i = 0; i < n1; i++) { const q = base + f(i); put(pos[q * 3], pos[q * 3 + 1] - drop, pos[q * 3 + 2], q); if (i) { const p = base + f(i - 1); idx.push(p, q, s0 + i - 1, q, s0 + i, s0 + i - 1); } } }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true)); g.setAttribute('aux', new THREE.BufferAttribute(aux, 4, true)); g.setIndex(idx); g.computeBoundingSphere(); tris += idx.length / 3;
    const m = new THREE.Mesh(g, mat); m.matrixAutoUpdate = false; group.add(m);
  }
  // boulders and skerries on the waterline
  const rng = makeRng(77), rock = new THREE.IcosahedronGeometry(1, 1), rp = rock.attributes.position; for (let i = 0; i < rp.count; i++) { const x = rp.getX(i), y = rp.getY(i), z = rp.getZ(i), k = 0.72 + 0.55 * noise2(x * 1.7 + 9, y * 1.7 + z * 2.3, 3); rp.setXYZ(i, x * k, y * k * 0.8, z * k); } rock.computeVertexNormals();
  const M = [], m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e3 = new THREE.Euler(), p3 = new THREE.Vector3(), s3 = new THREE.Vector3(), want = ctx.quality === 'low' ? 500 : 1700;
  for (let i = 0; i < 240000 && M.length < want; i++) {
    const f = focus[i % focus.length], a = rng.range(0, 6.283), r = (f[2] + 1500) * Math.sqrt(rng()), x = f[0] + Math.cos(a) * r, z = f[1] + Math.sin(a) * r, h = H(x, z); if (h < -1.6 || h > 1.6 || fbm(x / 160, z / 160, 2, 17) < 0.47) continue;
    const s = 0.7 + 3.4 * rng() ** 3; M.push(m4.compose(p3.set(x, Math.max(h, -0.7) + s * 0.1, z), q.setFromEuler(e3.set(rng.range(-0.4, 0.4), rng.range(0, 6.28), rng.range(-0.4, 0.4))), s3.set(s * rng.range(0.9, 1.7), s * rng.range(0.5, 1), s * rng.range(0.9, 1.5))).clone());
  }
  if (M.length) { const im = new THREE.InstancedMesh(rock, mat, M.length); M.forEach((m, i) => im.setMatrixAt(i, m)); rock.setAttribute('aux', new THREE.BufferAttribute(new Uint8Array(rp.count * 4).fill(190), 4, true)); im.frustumCulled = false; group.add(im); tris += M.length * 80; }
  group.userData.tris = tris; return { group, vis, dispose() { group.traverse((o) => o.geometry?.dispose()); mat.dispose(); } };
}
const VS = /* glsl */`
attribute vec4 aux; varying vec3 vP,vN; varying vec4 vA;
void main(){ vec4 p=vec4(position,1.); vec3 n=normal; 
#ifdef USE_INSTANCING
  p=instanceMatrix*p; mat3 m=mat3(instanceMatrix); n=n/vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2])); n=m*n;
#endif
  p=modelMatrix*p; vP=p.xyz; vN=n; vA=aux; gl_Position=projectionMatrix*viewMatrix*p; }`;
const FS = HEAD + /* glsl */`
varying vec3 vP,vN; varying vec4 vA;
void main(){
  vec3 n=normalize(vN), p=vP; float d=length(p-cameraPosition);
  vec4 a=biplanar(p/210.,n,8.), b=mix(biplanar(p/31.,n,8.),biplanar((p.zyx*vec3(.8,1.,-.8)+p.xyz*.6)/47.,normalize(n.zyx*vec3(.8,1.,-.8)+n*vec3(.6,0.,.6)),8.),.5), c=biplanar(p/6.3,n,8.);
  float slope=1.-n.y, h=p.y;
#ifdef ORKNEY
  // flagstone: level beds with dark joints; moor: heather, dead grass, small walled fields on the low ground
  float bed=texture2D(uNoise,vec2(p.y*.055+a.g*.03,.37)).g, bed2=texture2D(uNoise,vec2(p.y*.21+b.r*.05,.11)).r;
  vec3 rock=mix(vec3(.085,.07,.058),vec3(.25,.215,.175),clamp(bed*.8+bed2*.5-.15,0.,1.))*(.6+.6*b.g);
  vec3 moor=mix(vec3(.07,.055,.034),vec3(.15,.125,.07),a.r); moor=mix(moor,vec3(.05,.032,.036),smoothstep(.45,.75,a.g*.6+vA.a*.5)*smoothstep(12.,60.,h));
  vec2 f=p.xz/vec2(155.,118.); f=mat2(.94,-.34,.34,.94)*f+(a.rg-.5)*.5; vec2 id=floor(f), q=fract(f); float rnd=fract(sin(dot(id,vec2(12.7,78.2)))*437.5);
  float farm=smoothstep(75.,20.,h)*smoothstep(.16,.05,slope)*smoothstep(5.,9.,h); vec3 field=mix(vec3(.075,.095,.035),vec3(.17,.145,.07),rnd);
  float wall=smoothstep(.03,.01,min(min(q.x,1.-q.x),min(q.y,1.-q.y))); moor=mix(moor,mix(field,vec3(.05),wall*.7),farm*.75);
  float rk=smoothstep(.07,.2,slope+(b.b-.4)*.12)*smoothstep(90.,45.,h)+smoothstep(.2,.4,slope);
  rk=min(rk,1.); float relief=mix(b.r*1.1+a.r*2.+c.g*.3, bed*1.6+bed2*.7+c.b*.25, rk);
#else
  // granite hills with dry winter scrub in the gullies, terraces near the villages
  vec3 rock=mix(vec3(.1,.085,.07),vec3(.3,.26,.21),a.b*.5+b.g*.5)*(.55+.7*b.b);
  vec3 moor=mix(vec3(.06,.055,.028),vec3(.17,.14,.075),a.r*.7+b.g*.3); moor=mix(moor,vec3(.022,.033,.018),smoothstep(.5,.72,vA.b*.6+b.r*.45));
  float t=fract(h/5.5+a.r*.6); float ter=smoothstep(70.,35.,h)*smoothstep(6.,14.,h)*smoothstep(.55,.62,vA.a); moor=mix(moor,mix(vec3(.05,.045,.03),vec3(.16,.14,.08),smoothstep(.12,.3,t)),ter*.8);
  float rk=smoothstep(.24,.46,slope+(b.b-.4)*.4+(a.b-.4)*.25);
  float relief=mix(b.r*1.2+c.g*.3, b.b*2.+a.b*2.+c.b*.35, rk);
#endif
  moor*=.55+.9*smoothstep(.25,.75,b.g*.6+b.r*.4);
  vec3 alb=mix(moor*(.65+.7*c.g),rock*(.75+.5*c.r),rk);
  // shore: shingle / sand, weed-black tidal band, wet sheen, breathing surf line
  float hb=h+(b.r-.5)*1.6, sand=smoothstep(4.2,2.,hb)*(1.-rk); alb=mix(alb,mix(vec3(.17,.145,.105),vec3(.09,.082,.074),b.b)*(.7+.6*c.a),sand);
  float tide=smoothstep(1.9,.6,hb); alb*=mix(1.,.32,tide); alb=mix(alb,vec3(.014,.019,.009),smoothstep(.55,.8,b.g+c.g*.35)*smoothstep(1.4,.5,hb)*.7);
  float wet=clamp(tide+uRain*.5,0.,1.)*(.4+.6*c.g);
  float near=1./(1.+d*.0022); n=bumped(p,n,relief*near*1.1);
  float ph=uTime*.42+a.g*9.+a.r*5., run=.22+.42*sin(ph)+.2*(b.r-.5); // height the wash reaches
  float w=p.y-run, foam=smoothstep(.34,.0,abs(w))*.95+smoothstep(.75,0.,w)*.3; foam*=smoothstep(.33,.62,c.g*.55+b.g*.35+c.a*.25+.08*sin(ph+1.)); foam=max(foam,smoothstep(60.,900.,d)*smoothstep(.62,.1,p.y)*(.35+.4*b.g));
  foam*=smoothstep(-1.2,-.2,p.y);
  vec3 col=skLit(alb,n,p,vA.r,vA.g,wet*.5);
  col=mix(col,skLit(vec3(.62,.66,.68),normalize(vec3(n.x,1.6,n.z)),p,max(vA.r,.35),1.,0.),clamp(foam,0.,.85));
  gl_FragColor=vec4(skFog(col,p),1.);
}`;
