// Pooled spray: bow sheets, wash along the casing, water pouring out of the limber holes after surfacing. One instanced draw call.
import * as THREE from 'three';
import { FOG_GLSL } from '../../core/env.js';
import { noiseTextures, declare } from './material.js';
export function createSpray(ctx, max, light = 0.95) { // light: how much of the sky the water throws back
  const { env } = ctx, g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
  const A = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage), B = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage), C = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('iA', A); g.setAttribute('iB', B); g.setAttribute('iV', C); g.instanceCount = 0;
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...env.uniforms, uNa: { value: noiseTextures().a } },
    vertexShader: /* glsl */`attribute vec4 iA, iB; attribute vec3 iV; varying vec2 vU; varying vec4 vB; varying vec3 vW;
      void main(){ // iA = position, size; iB = age 0..1, seed, stretch, opacity. Stretched along the velocity seen from the camera
        vec3 c=(viewMatrix*vec4(iA.xyz,1.)).xyz, v=mat3(viewMatrix)*iV; vec2 d=v.xy; float sp=length(d); d=sp>.05?d/sp:vec2(0.,1.); vec2 n=vec2(-d.y,d.x);
        float st=1.+min(iB.z*sp,5.); vec2 o=n*position.x*iA.w+d*position.y*iA.w*st; vU=uv; vB=iB; vW=iA.xyz; float nr=smoothstep(.9,2.6,-c.z); vB.w*=nr; gl_Position=projectionMatrix*vec4(c+vec3(o,0.),1.); }`,
    fragmentShader: FOG_GLSL + declare([['float', 'uTime']]) + /* glsl */`uniform sampler2D uNa; varying vec2 vU; varying vec4 vB; varying vec3 vW;
      void main(){ vec2 p=vU-.5; float r=length(p)*2.; float n=texture2D(uNa,vU*.23+vB.y*vec2(3.7,9.1)).r, f=texture2D(uNa,vU*.8+vB.y*vec2(7.7,1.3)).g, dr=texture2D(uNa,vU*.55+vB.y*5.1).b;
        float a=smoothstep(1.,.15,r+(n-.5)*1.1); a*=smoothstep(.34+.42*vB.x,.72+.22*vB.x,n*.62+f*.48+.16*(1.-r)); a=max(a*.75,smoothstep(.35,.6,dr)*smoothstep(1.,.5,r)*(1.-.6*vB.x)); a*=vB.w*smoothstep(0.,.08,vB.x)*(1.-smoothstep(.45,1.,vB.x)); if(a<.004) discard;
        vec3 v=normalize(vW-cameraPosition); float fw=pow(max(dot(v,uKeyDir),0.),6.); vec3 amb=skSky(vec3(0.,1.,0.))*.55+skSky(normalize(vec3(-v.x,.15,-v.z)))*.45+uHorizon*.25;
        vec3 col=amb*${light.toFixed(2)}+uKeyColor*(.16+.75*fw)*smoothstep(-.02,.2,uKeyDir.y+.05); gl_FragColor=vec4(skFog(col,vW),a); }` });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 6; mesh.castShadow = false;
  const N = Array.from({ length: max }, () => ({ life: 0, age: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s: 1, gr: 1, st: 0, o: 1, seed: 0, floor: -99 })); let head = 0;
  return {
    mesh, material: mat,
    emit(x, y, z, vx, vy, vz, size, life, grow, stretch, op) { const p = N[head]; head = (head + 1) % max; p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.s = size; p.life = life; p.age = 0; p.gr = grow; p.st = stretch; p.o = op; p.seed = Math.random(); },
    update(dt, wx, wz) { let n = 0; const a = A.array, b = B.array, c = C.array; for (const p of N) { if (p.age >= p.life) continue; p.age += dt; if (p.age >= p.life) continue; const k = Math.exp(-dt * 0.9); p.vx = wx + (p.vx - wx) * k; p.vz = wz + (p.vz - wz) * k; p.vy = p.vy * k - 9.0 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.s += p.gr * dt; const i = n * 4; a[i] = p.x; a[i + 1] = p.y; a[i + 2] = p.z; a[i + 3] = p.s; b[i] = p.age / p.life; b[i + 1] = p.seed; b[i + 2] = p.st; b[i + 3] = p.o; c[n * 3] = p.vx; c[n * 3 + 1] = p.vy; c[n * 3 + 2] = p.vz; n++; } g.instanceCount = n; mesh.visible = n > 0; if (n) { A.needsUpdate = B.needsUpdate = C.needsUpdate = true; } },
    dispose() { g.dispose(); mat.dispose(); },
  };
}
