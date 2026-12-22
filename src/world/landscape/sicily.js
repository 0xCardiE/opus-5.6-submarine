// Sicily on the western horizon at sunset: painted ridge lines on a far ring that follows the camera. Etna smokes in the north-west.
import * as THREE from 'three';
import { HEAD, envUniforms } from './shading.js';
import { fbm } from '../terrain.js';
const D = Math.PI / 180;
export function createSicily(ctx) {
  const R = 23000, group = new THREE.Group(), N = 420, a0 = 212, a1 = 346;
  const etna = (a) => { const x = Math.abs(a - 326) / 13; return x > 1 ? 0 : Math.pow(1 - x, 1.55) * 0.88 + 0.12 * Math.pow(1 - x * x, 2) * (1 - x); };
  const layers = [ // [height (deg) by bearing, haze, distance]
    (a) => 2.55 * Math.min(etna(a), 0.93) + 0.2 * fbm(a * 0.16, 3, 4, 5) * Math.min(1, (346 - a) / 6), (a) => (0.32 + 0.85 * fbm(a * 0.1, 9, 5, 9)) * 0.9, (a) => 0.1 + 0.42 * fbm(a * 0.22, 21, 5, 13)];
  const p = [], h = [], idx = []; layers.forEach((f, l) => { const r = R - l * 900, b = p.length / 3; for (let i = 0; i <= N; i++) { const a = a0 + (a1 - a0) * i / N, edge = Math.min(1, (a - a0) / 22) * Math.min(1, (a1 - a) / (l === 2 ? 40 : l ? 24 : 5)), t = Math.tan(Math.max(0, f(a) * edge - (1 - edge) * 0.12) * D) * r; const x = Math.sin(a * D) * r, z = -Math.cos(a * D) * r; p.push(x, -60, z, x, t, z); h.push(l, 0, l, t); if (i) { const q = b + i * 2; idx.push(q - 2, q - 1, q, q, q - 1, q + 1); } } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('info', new THREE.Float32BufferAttribute(h, 2)); g.setIndex(idx);
  const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: envUniforms(ctx, {}), vertexShader: 'attribute vec2 info; varying vec2 vI; varying vec3 vD; void main(){ vI=info; vD=position; gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); }',
    fragmentShader: HEAD + `varying vec2 vI; varying vec3 vD; void main(){ vec3 d=normalize(vD); float y=vD.y, l=floor(vI.x+.5); vec3 sky=skSky(normalize(vec3(d.x,max(d.y,.012),d.z)));
      vec4 n=texture2D(uNoise,vec2(atan(d.x,-d.z)*5.,y/2600.)), q=texture2D(uNoise,vec2(atan(d.x,-d.z)*21.,y/700.));
      float haze=(l<.5?.5:l<1.5?.42:.28)+.2*exp(-y/110.); vec3 body=vec3(.055,.06,.1)*(uHorizon+uZenith)*(.7+.5*n.r+.3*q.b);
      if(l<.5){ float snow=smoothstep(690.,860.,y+(q.r-.5)*230.); body=mix(body,vec3(.5,.42,.46)*(uHorizon*.8+uZenith),snow*.55); }
      gl_FragColor=vec4(mix(body,sky,clamp(haze,0.,.93)),1.); }` });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = -5; group.add(mesh);
  // plume drifting from the summit
  const pl = new THREE.PlaneGeometry(1, 1), pm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: envUniforms(ctx, {}), vertexShader: 'varying vec2 vUv; varying vec3 vD; void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.); vD=w.xyz-cameraPosition; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: HEAD + `varying vec2 vUv; varying vec3 vD; void main(){ vec2 u=vUv; float x=u.x; float c=.16+.5*pow(x,.55); float w=.035+.24*pow(x,.8); float n=texture2D(uNoise,vec2(x*1.1-uTime*.0022,u.y*.6)).r*.6+texture2D(uNoise,vec2(x*2.7-uTime*.004,u.y*1.5+.3)).g*.4;
      float a=smoothstep(w,w*.15,abs(u.y-c+(n-.5)*.16*x))*smoothstep(.2,.75,n+.25*(1.-x))*(1.-smoothstep(.45,1.,x))*smoothstep(0.,.02,x); vec3 sky=skSky(normalize(vD)); vec3 col=sky*.62+uGlow*.13*smoothstep(c-w,c+w,u.y)*vec3(1.,.8,.75); gl_FragColor=vec4(col,a*.62); }` });
  const plume = new THREE.Mesh(pl, pm), ap = 326 * D, W = 5200, He = 1500, top = Math.tan(2.55 * 0.93 * D) * R; plume.scale.set(W, He, 1); plume.position.set(Math.sin(ap) * (R - 50) + Math.cos(ap) * W * 0.5, top + He * 0.34 - 20, -Math.cos(ap) * (R - 50) + Math.sin(ap) * W * 0.5); plume.rotation.y = -ap; plume.frustumCulled = false; plume.renderOrder = -4; group.add(plume);
  return { group, update() { const c = ctx.camera.position; group.position.set(c.x, 0, c.z); }, dispose() { g.dispose(); m.dispose(); pl.dispose(); pm.dispose(); } };
}
