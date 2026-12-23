import * as THREE from 'three';
import { FOG_GLSL } from '../../core/env.js';
// Drifting particles in the water around the lens. They stand in the world and wrap in a box around the camera, so a moving camera feels its speed.
const BOX = 44;
export function createSnow(env, quality) {
  const n = { high: 2600, medium: 1500, low: 700 }[quality] || 1500, p = new Float32Array(n * 3), s = new Float32Array(n * 2); let a = 9; const r = () => (a = (a * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 40; i++) r();
  for (let i = 0; i < n; i++) { p[i * 3] = r() * BOX; p[i * 3 + 1] = r() * BOX; p[i * 3 + 2] = r() * BOX; s[i * 2] = 0.5 + 1.7 * r() ** 4; s[i * 2 + 1] = r(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('s', new THREE.BufferAttribute(s, 2));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...env.uniforms, uPx: { value: 700 } }, vertexShader: `${FOG_GLSL} uniform float uTime,uPx; attribute vec2 s; varying vec3 vC; varying float vA;
    void main(){ float t=uTime; vec3 q=position+vec3(sin(t*.21+s.y*40.)*.5+t*.05,sin(t*.17+s.y*70.)*.35-t*.035,cos(t*.19+s.y*50.)*.5); vec3 P=cameraPosition+mod(q-cameraPosition,${BOX}.)-${BOX / 2}.;
      vec4 v=viewMatrix*vec4(P,1.); float d=length(v.xyz), px=.03*s.x*uPx*projectionMatrix[1][1]/max(-v.z,.1); gl_Position=projectionMatrix*v; gl_PointSize=clamp(px,2.2,14.);
      vA=min(1.,px/2.2)*smoothstep(.8,2.5,d)*smoothstep(${BOX / 2}.,${BOX / 2 - 8}.,d)*smoothstep(.1,.8,-P.y)*(.35+.5*fract(s.y*7.));
      vC=skFog((uWaterScatter*4.2+uKeyColor*vec3(.012,.022,.022))*(.6+.6*s.y),P); }`,
    fragmentShader: 'varying vec3 vC; varying float vA; void main(){ float r=length(gl_PointCoord-.5)*2.; float a=vA*smoothstep(1.,.15,r); if(a<.01) discard; gl_FragColor=vec4(vC,a); }' });
  const o = new THREE.Points(g, m); o.frustumCulled = false; o.visible = false; o.renderOrder = 890; o.name = 'snow'; const z = new THREE.Vector2();
  o.onBeforeRender = (R) => { m.uniforms.uPx.value = R.getDrawingBufferSize(z).y / 2; };
  return { mesh: o, dispose() { g.dispose(); m.dispose(); } };
}
