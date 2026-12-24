// Pooled particles, one draw call per blend mode: sparks, steam, spray from leaks, drips, falling paint flakes, floating dust.
import * as THREE from 'three';
const N = 900;
export function createFx(U) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const A = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4), B = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4), C = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); for (const a of [A, B, C]) a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iA', A); g.setAttribute('iB', B); g.setAttribute('iC', C); g.instanceCount = 0;
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: U, // premultiplied
    vertexShader: /* glsl */`attribute vec4 iA,iB,iC; varying vec2 q; varying vec4 vC; varying vec3 vL; varying float vS; uniform vec4 uLPos[4],uLDir[4]; uniform vec3 uLCol[4],uSpPos,uSpDir,uSpCol,uAmb; uniform vec2 uSpCos;
      void main(){ vec3 p=iA.xyz; float s=iA.w; q=position.xy; vC=iC; vS=iC.w; vec3 vd=normalize(p-cameraPosition), R=normalize(cross(vd,vec3(0.,1.,0.))), Up=cross(R,vd); vec3 v=iB.xyz; float str=iB.w;
        vec3 a=R*s, b=Up*s; if(vS>3.5&&vS<4.5){ float n=iC.x*40.+p.y*13.+p.x*7., c=cos(n), z=sin(n); a=(R*c+Up*z)*s; b=(Up*c-R*z)*s*(.25+.75*abs(cos(p.y*21.+iC.y*30.))); } if(str>0.){ vec3 dir=normalize(v+vec3(0.,1e-4,0.)); b=dir*(s+length(v)*str); a=normalize(cross(dir,vd))*s; }
        vec3 w=p+a*position.x+b*position.y; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
        vL=uAmb; for(int i=0;i<4;i++){ vec3 l=uLPos[i].xyz-p; float d2=dot(l,l)+.03; float f=1.; if(uLDir[i].w>-1.5) f=smoothstep(uLDir[i].w,uLDir[i].w+.35,dot(-normalize(l),uLDir[i].xyz)); vL+=uLCol[i]*f/d2; } vec3 l=uSpPos-p; vL+=uSpCol*smoothstep(uSpCos.x,uSpCos.y,dot(-normalize(l),uSpDir))/(dot(l,l)+.03); vL*=.08; vL=vL/(1.+max(vL.r,max(vL.g,vL.b))*.9); }`,
    fragmentShader: /* glsl */`varying vec2 q; varying vec4 vC; varying vec3 vL; varying float vS; uniform sampler2D uNoise; uniform float uT;
      void main(){ float r=dot(q,q); if(r>1.) discard; float a=(1.-r); 
        if(vS<.5) gl_FragColor=vec4(vC.rgb*a*a,0.);                                   // spark
        else if(vS<1.5){ float n=texture2D(uNoise,q*.11+vC.g*7.+vec2(0.,-uT*.05)).r*.65+texture2D(uNoise,q*.27+vC.g*3.).r*.45; float k=vC.r*a*sqrt(a)*mix(.25,1.,smoothstep(.30,.95,n)); gl_FragColor=vec4(vL*vec3(.94,.98,1.)*k*.42,k*.34); } // steam
        else if(vS<2.5){ float k=vC.r*a; gl_FragColor=vec4(vL*k*vec3(.95,1.,1.)*2.6,k*.25); }   // water
        else if(vS<3.5){ gl_FragColor=vec4(vL*vC.r*a*a,0.); }                         // dust mote
        else if(vS<4.5){ gl_FragColor=vec4(vL*vC.rgb*2.2,1.)*step(max(abs(q.x)*.8,abs(q.y)),.62); } // paint flake, crumb of cork
        else { float n=texture2D(uNoise,q*.13+vC.g*7.).r*.6+texture2D(uNoise,q*.31+vC.g*3.).r*.45; float k=vC.r*a*a*smoothstep(.38,.85,n); gl_FragColor=vec4(vL*vec3(1.,.82,.60)*k*.5,k*.30); } }` }); // dust from the ceiling
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 8;
  const P = Array.from({ length: N }, () => ({ k: -1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0, T: 1, s: 0, seed: 0 })); let head = 0; const rn = Math.random, DUST = 170;
  for (let i = 0; i < DUST; i++) Object.assign(P[i], { k: 3, x: rn() * 3 - 1.5, y: 0.4 + rn() * 1.9, z: -2.8 + rn() * 3.9, s: 0.0011 + rn() * 0.0016, seed: rn() * 100 });
  const spawn = (k, x, y, z, vx, vy, vz, T, s) => { head = (head + 1) % (N - DUST); const p = P[DUST + head]; p.k = k; p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.t = 0; p.T = T; p.s = s; p.seed = rn(); };
  return { mesh, spawn,
    sparks(x, y, z, n) { for (let i = 0; i < n; i++) { const a = rn() * 6.283, v = 0.6 + rn() * 2.6; spawn(0, x, y, z, Math.cos(a) * v, rn() * 1.8 - 0.4, Math.sin(a) * v, 0.25 + rn() * 0.7, 0.0022 + rn() * 0.002); } },
    flakes(n) { for (let i = 0; i < n; i++) { const big = rn() < 0.22; spawn(4, rn() * 2.6 - 1.3, 2.1 + rn() * 0.3, -2.7 + rn() * 3.6, rn() * 0.6 - 0.3, -rn() * 0.4, rn() * 0.6 - 0.3, 1.3 + rn() * 0.9, big ? 0.006 + rn() * 0.006 : 0.002 + rn() * 0.0035); } },
    /** dust that shakes loose from the ceiling and falls as thin veils */
    dust(n) { for (let i = 0; i < n; i++) { const a = rn() * 1.5 + 0.8, x = Math.cos(a) * 1.75; spawn(5, x, 0.62 + Math.sin(a) * 1.75, -2.8 + rn() * 3.4, (rn() - 0.5) * 0.15, -0.25 - rn() * 0.5, (rn() - 0.5) * 0.15, 2.2 + rn() * 1.8, 0.10 + rn() * 0.10); } },
    steam(o, d, v, dens) { spawn(1, o[0], o[1], o[2], d[0] * v + (rn() - 0.5) * 0.3, d[1] * v + (rn() - 0.5) * 0.3, d[2] * v + (rn() - 0.5) * 0.3, 0.9 + rn() * 0.8, dens); },
    spray(o, d, v, w = 0.16, s = 0.0012) { spawn(2, o[0], o[1], o[2], d[0] * v + (rn() - 0.5) * v * w, d[1] * v + (rn() - 0.5) * v * w, d[2] * v + (rn() - 0.5) * v * w, 1.2, s + rn() * 0.0020); },
    update(dt, t, g3, waterY) { let n = 0; const a = A.array, b = B.array, c = C.array;
      for (const p of P) { if (p.k < 0) continue; const o = n * 4; let str = 0, r = 1, gg = p.seed, bb = 0;
        if (p.k === 3) { p.x += (Math.sin(t * 0.13 + p.seed) * 0.02) * dt; p.y += (Math.sin(t * 0.17 + p.seed * 2) * 0.015 - 0.003) * dt; p.z += Math.cos(t * 0.11 + p.seed) * 0.02 * dt; if (p.y < 0.4) p.y = 2.3; r = 7 * (0.5 + 0.5 * Math.sin(t * 0.8 + p.seed * 9)); }
        else { p.t += dt; const f = p.t / p.T; if (f >= 1) { p.k = -1; continue; } const G = p.k === 1 ? -0.25 : p.k === 5 ? 0.35 : p.k === 4 ? (p.s > 0.006 ? 7 : 3.4) : 9.8; p.vx += g3.x * G * dt; p.vy += g3.y * G * dt; p.vz += g3.z * G * dt; const dr = Math.exp(-dt * (p.k === 1 ? 2.2 : p.k === 5 ? 0.9 : p.k === 4 ? 1.5 : 0.5)); p.vx *= dr; p.vy *= dr; p.vz *= dr; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
          const fl = Math.max(0, waterY); if (p.y < fl) { if (p.k === 0 && fl <= 0) { p.vy = Math.abs(p.vy) * 0.35; p.y = 0.001; } else if (p.k === 2 && p.vy < -1 && rn() < 0.35) { p.y = fl + 0.001; p.vy = 0.5 + rn() * 0.8; p.vx = (rn() - 0.5) * 0.9; p.vz = (rn() - 0.5) * 0.9; p.t = p.T - 0.28; } else { p.k = -1; continue; } }
          if (p.k === 0) { str = 0.014; const h = Math.pow(1 - f, 1.5) * 26; r = h; gg = h * (0.55 - 0.3 * f); bb = h * (0.2 - 0.17 * f); } else if (p.k === 1) { r = p.s * 4 * Math.min(1, f * 5) * (1 - f) ** 1.6; str = 0.10 * Math.exp(-f * 6); } else if (p.k === 2) { str = 0.010; r = 0.42 + p.seed * 0.4; } else if (p.k === 4) { const q = p.seed; r = q < 0.45 ? 0.36 : q < 0.8 ? 0.30 : 0.13; gg = q < 0.45 ? 0.33 : q < 0.8 ? 0.19 : 0.13; bb = q < 0.45 ? 0.26 : q < 0.8 ? 0.09 : 0.12; } else if (p.k === 5) r = p.s * 4 * Math.min(1, f * 4) * (1 - f) ** 1.3; }
        a[o] = p.x; a[o + 1] = p.y; a[o + 2] = p.z; a[o + 3] = p.k === 5 ? 0.06 + 0.30 * p.t / p.T : p.k === 1 ? 0.025 + 0.36 * Math.sqrt(p.t / p.T) * (0.6 + 0.8 * p.seed) : p.s; b[o] = p.vx; b[o + 1] = p.vy; b[o + 2] = p.vz; b[o + 3] = str; c[o] = r; c[o + 1] = gg; c[o + 2] = bb; c[o + 3] = p.k; n++; }
      g.instanceCount = n; for (const at of [A, B, C]) { at.clearUpdateRanges(); at.addUpdateRange(0, n * 4); at.needsUpdate = true; } },
    dispose() { g.dispose(); mat.dispose(); } };
}
