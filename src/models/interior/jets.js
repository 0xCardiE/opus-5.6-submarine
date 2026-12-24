// Hard jets of sea water from burst pipes: a thin fan that crosses the room, breaks into drops, hits something and runs down. Mist, splashes and the wet floor belong to it.
// The path is a ballistic curve (up to the first solid cell of the room volume); the streaks on it are noise that flies along with the water.
import * as THREE from 'three';
import { clamp, damp } from '../../core/math.js';
import { VOX } from './voxel.js';
import { PIPES } from '../../sim/leaks.js';
const MAX = 4, NU = 26, NV = 8, rn = Math.random;
export function createJets(U, vox, fx) {
  const pos = [], ix = [], iw = []; // position = (along 0..1, across -1..1, sheet), aJet = jet number; three sheets each: the fan, one that stands across it, and the solid core
  for (let j = 0; j < MAX; j++) for (let s = 0; s < 3; s++) { const b = pos.length / 3; for (let u = 0; u <= NU; u++) for (let v = 0; v <= NV; v++) { pos.push(u / NU, v / NV * 2 - 1, s); iw.push(j); } for (let u = 0; u < NU; u++) for (let v = 0; v < NV; v++) { const a = b + u * (NV + 1) + v; ix.push(a, a + 1, a + NV + 2, a, a + NV + 2, a + NV + 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aJet', new THREE.Float32BufferAttribute(iw, 1)); g.setIndex(ix);
  const v4 = () => Array.from({ length: MAX }, () => new THREE.Vector4()), u = { ...U, uJO: { value: v4() }, uJV: { value: v4() }, uJS: { value: v4() }, uG: { value: new THREE.Vector3(0, -9.8, 0) } }; // origin + strength | speed vector + flight time | side vector + spread
  const mat = new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: /* glsl */`attribute float aJet; uniform vec4 uJO[4],uJV[4],uJS[4],uLPos[4],uLDir[4]; uniform vec3 uG,uLCol[4],uSpPos,uSpDir,uSpCol,uAmb; uniform vec2 uSpCos; varying vec4 vJ; varying vec3 vL; varying vec2 vK; varying float vF;
      void main(){ int j=int(aJet+.5); vec4 O=uJO[j], W=uJV[j], S=uJS[j]; float t=position.x*W.w, sh=position.z; vec3 d=normalize(W.xyz), up=normalize(cross(S.xyz,d)); float sp=length(W.xyz);
        vec3 side= sh<.5?S.xyz: sh<1.5?up: normalize(cross(d,normalize(O.xyz-cameraPosition))); float wd=(sh<.5?S.w:sh<1.5?S.w*.62:S.w*.10)*t*sp+.007;
        vec3 p=O.xyz+W.xyz*t+.5*uG*t*t+side*position.y*wd; gl_Position=O.w>.004?projectionMatrix*viewMatrix*vec4(p,1.):vec4(2.,2.,2.,1.);
        vJ=vec4(t*sp,position.y,sh,position.x); vK=vec2(aJet*3.7+sh*1.9,sp); vF=O.w;
        vec3 vd=normalize(p-cameraPosition); vL=uAmb*1.2; // water throws light forward: bright against a lamp
        for(int i=0;i<4;i++){ vec3 l=uLPos[i].xyz-p; float d2=dot(l,l)+.05; l*=inversesqrt(d2); float f=1.; if(uLDir[i].w>-1.5) f=smoothstep(uLDir[i].w,uLDir[i].w+.35,dot(-l,uLDir[i].xyz)); vL+=uLCol[i]*f/d2*(.45+2.2*pow(max(dot(l,vd),0.),6.)); }
        vec3 l=uSpPos-p; float d2=dot(l,l)+.05; l*=inversesqrt(d2); vL+=uSpCol*smoothstep(uSpCos.x,uSpCos.y,dot(-l,uSpDir))/d2*(.45+2.2*pow(max(dot(l,vd),0.),6.)); vL*=.085; vL=mix(vL,vec3(dot(vL,vec3(.4,.4,.2))),.42); vL/=1.+max(vL.r,max(vL.g,vL.b))*.55; } // white water mixes the colours of the lamps`,
    fragmentShader: /* glsl */`uniform sampler2D uNoise; uniform float uT; varying vec4 vJ; varying vec3 vL; varying vec2 vK; varying float vF;
      float nz(vec2 p){ return texture2D(uNoise,p).r; }
      void main(){ float s=vJ.x, y=vJ.y, sh=vJ.z, run=s-uT*vK.y*.5, br=smoothstep(.10,1.3,s); // near the hole a closed white sheet, later threads, at the end drops; all of it flies with the water, at half the real speed: the eye can follow it and the threads do not flicker
        float rag=(nz(vec2(run*.20+vK.x,y*.2+vK.x))-.5)*1.1*br+(nz(vec2(run*.55,vK.x+y*.3))-.5)*.6*br, yy=y+rag*sign(y)*abs(y), e=1.-yy*yy; if(e<=0.) discard;
        float a=nz(vec2(y*.75+vK.x*.31,run*.08+vK.x)), b=nz(vec2(y*2.3+vK.x,run*.20+y*.08)), c=texture2D(uNoise,vec2(y*4.6+vK.x*2.,run*.42)).a, f=nz(vec2(y*6.+vK.x,run*.33));
        float th=smoothstep(.46,.60,a*.45+b*.40+f*.20), dr=smoothstep(.30,.06,c), k;
        if(sh<.5) k=mix(.55+.45*th,th*(.35+1.1*smoothstep(.45,.75,b))+dr*.55,br)*smoothstep(0.,.35,e);
        else if(sh<1.5) k=(.17+.34*smoothstep(.35,.7,a)*smoothstep(.3,.7,b)+dr*.25*br)*e*e;                      // mist and loose drops round it
        else k=mix(1.15,.42*(.4+b),br)*smoothstep(0.,.5,e);                                                    // solid core
        k*=smoothstep(0.,.03,vJ.w)*smoothstep(1.,.93,vJ.w)*mix(1.,.72,br)*vF*(.93+.07*sin(uT*3.1+vK.x*5.)); if(k<.004) discard; gl_FragColor=vec4(vL*vec3(.92,.98,1.)*k*2.5,min(.85,k*.5)); }` });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 7; mesh.visible = false;
  const [sx, sy, sz] = VOX.size.map((s) => Math.round(s / VOX.cell)), D = vox.image.data, solid = (x, y, z) => { const i = (x - VOX.min[0]) / VOX.cell | 0, j = (y - VOX.min[1]) / VOX.cell | 0, k = (z - VOX.min[2]) / VOX.cell | 0; return i < 0 || j < 0 || k < 0 || i >= sx || j >= sy || k >= sz || D[i + sx * (j + sy * k)] > 150; };
  const J = Array.from({ length: MAX }, () => ({ id: 0, k: 0, o: [0, 0, 0], d: [0, 0, 0], T: 0.3, hit: new THREE.Vector3(), drip: 0, glass: false })), X = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), W = new THREE.Vector3();
  /** where does this stream end? */
  const flight = (j, v, g3) => { let t = 0; for (; t < 0.62; t += 0.006) { X.set(j.o[0] + j.d[0] * v * t, j.o[1] + j.d[1] * v * t, j.o[2] + j.d[2] * v * t).addScaledVector(g3, 4.9 * t * t); if (t * v > 0.34 && (X.y < 0.01 || solid(X.x, X.y, X.z))) break; } j.T = j.T > 0 ? j.T + (t - j.T) * 0.06 : t; if (j.hit.lengthSq() === 0) j.hit.copy(X); else j.hit.lerp(X, 0.06); }; // slowly, so the end of the stream does not jump from cell to cell
  return { mesh, sites: J,
    update(dt, t, p, g3, floor) {
      const L = p.leaks || []; let any = 0; u.uG.value.copy(g3).multiplyScalar(9.8);
      for (const l of L) if (!J.some((j) => j.id === l.id)) { const j = J.find((q) => !q.id && q.k < 0.03) || J.find((q) => !q.id); if (!j) continue; const P = PIPES[l.key]; if (!P) continue; j.id = l.id; j.k = 0; j.o = [P.x, P.y, P.z]; j.d = P.d; j.glass = !!P.glass; j.drip = 1; j.T = 0; j.hit.set(0, 0, 0); }
      for (let i = 0; i < MAX; i++) { const j = J[i], l = j.id ? L.find((q) => q.id === j.id) : null; if (j.id && !l) j.id = 0; const want = l ? l.rate * (1 - 0.9 * l.fix ** 1.5) * (0.6 + 0.4 * clamp(p.depth / 90)) * (l.t < 0.12 ? 0.4 : 1) : 0; j.k = damp(j.k, want, want > j.k ? 14 : 6, dt); if (!l) j.drip = Math.max(0, j.drip - dt / 25);
        const O = u.uJO.value[i], V = u.uJV.value[i], S = u.uJS.value[i], pool = U.uPool.value[i]; pool.w = damp(Math.max(0, pool.w), Math.min(1.3, j.k * 2.6), j.k > 0.02 ? 0.5 : 0.045, dt); if (j.k < 0.01) { O.w = 0; if (j.drip > 0 && rn() < dt * 7 * j.drip) fx.spawn(2, j.o[0] + (rn() - 0.5) * 0.05, j.o[1] - 0.05, j.o[2] + (rn() - 0.5) * 0.05, 0, 0, 0, 1.2, 0.0026); continue; }
        any = 1; const v = 2.6 + 7.4 * Math.sqrt(j.k) ; if (l || j.T < 0.05) flight(j, v, g3); W.set(...j.d); S.set(W.z, 0, -W.x, 0).normalize(); X.crossVectors(W, Y).normalize().multiplyScalar(0.94).addScaledVector(Y, 0.34 * (i % 2 ? 1 : -1)).normalize(); S.set(X.x, X.y, X.z, j.glass ? 0.07 : 0.17); O.set(j.o[0] + j.d[0] * 0.03, j.o[1] + j.d[1] * 0.03, j.o[2] + j.d[2] * 0.03, clamp(0.30 + j.k * 1.0)); V.set(j.d[0] * v, j.d[1] * v, j.d[2] * v, j.T);
        pool.x += (j.hit.x - pool.x) * (pool.w < 0.05 ? 1 : 0.02); pool.y += (j.hit.z - pool.y) * (pool.w < 0.05 ? 1 : 0.02); pool.z = 0.95;
        for (let n = j.k * 330 * dt + rn(); n > 1; n--) { const a = rn(); if (a < 0.4) fx.spray(j.o, j.d, v * (0.5 + 0.55 * rn()), 0.36, 0.0022); else { const s = 0.5 + rn() * 1.6; fx.spawn(2, j.hit.x - j.d[0] * 0.05, j.hit.y, j.hit.z - j.d[2] * 0.05, (rn() - 0.5) * 2 * s - j.d[0] * s * 0.8, rn() * 1.7 * s, (rn() - 0.5) * 2 * s - j.d[2] * s * 0.8, 0.9, 0.0018 + rn() * 0.0032); } } // drops leave the sheet; others jump back from the place where it hits
        for (let n = j.k * 60 * dt + rn(); n > 1; n--) fx.spawn(2, j.hit.x + (rn() - 0.5) * 0.4, j.hit.y - rn() * 0.2, j.hit.z + (rn() - 0.5) * 0.4, 0, -0.4 - rn(), 0, 1.1, 0.0022 + rn() * 0.002); // and it runs down
        if (rn() < j.k * 20 * dt) { const a = rn() * 0.8; fx.spawn(1, j.o[0] + (j.hit.x - j.o[0]) * a, j.o[1] + (j.hit.y - j.o[1]) * a, j.o[2] + (j.hit.z - j.o[2]) * a, j.d[0] * 1.6, 0.1, j.d[2] * 1.6, 1.3 + rn(), 0.055); } if (rn() < j.k * 13 * dt) fx.spawn(1, j.hit.x, j.hit.y, j.hit.z, -j.d[0] * 0.9, 0.35, -j.d[2] * 0.9, 1.5 + rn(), 0.09); }
      mesh.visible = any > 0;
    },
    dispose() { g.dispose(); mat.dispose(); } };
}
