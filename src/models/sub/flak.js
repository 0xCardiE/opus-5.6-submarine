import * as THREE from 'three';
import { FOG_GLSL } from '../../core/env.js';
// The flak gun on its pedestal, in four buffers: carriage (yaw), cradle (pitch), drum (comes off for the reload) and barrel (recoil).
// Barrel along -z, trunnion at the origin of cradle, drum and barrel. The gunner's eye looks through the ring sight, left of the bore.
export const FLAK_EYE = [-0.262, 0.355, 0.68], TRUNNION = 1.2, MUZZLE = 1.86;
const TAU = Math.PI * 2;
export function buildFlak(base, cradle, drum, barrel, m, { shield = false } = {}) {
  const b = base, c = cradle, h = TRUNNION, [ex, ey] = FLAK_EYE;
  b.lathe([[0.36, 0], [0.36, 0.03, 0.9], [0.3, 0.05], [0.2, 0.16], [0.13, 0.5], [0.12, 0.76], [0.19, 0.82, 0.7], [0.19, 0.89, 0.9], [0, 0.91]], 36, m.paint);
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; b.at(Math.cos(a) * 0.325, 0.03, Math.sin(a) * 0.325, () => b.cyl(0.018, 0.022, m.steel, 6)); }
  for (const s of [-1, 1]) { b.box(s * 0.13, h - 0.14, 0, 0.032, 0.38, 0.2, m.paint, 0.01); b.at(s * 0.112, h, 0, () => { b.cyl(0.05, 0.05, m.steel, 18); b.at(0, 0.05, 0, () => b.cyl(0.018, 0.012, m.steel, 6)); }, 0, 0, -s * Math.PI / 2); }
  b.box(0, 0.93, 0, 0.3, 0.05, 0.22, m.paint, 0.012); b.rod([0.17, 0.9, 0.05], [0.25, 0.9, 0.1], 0.016, m.steel, 8);
  if (shield) for (const s of [-1, 1]) { b.box(s * 0.47, h + 0.02, -0.34, 0.5, 0.78, 0.014, m.paint, 0.004); b.rod([s * 0.13, h - 0.1, 0], [s * 0.3, h - 0.06, -0.33], 0.016, m.paint, 8); b.rod([s * 0.13, h - 0.28, 0], [s * 0.34, h - 0.3, -0.33], 0.016, m.paint, 8); }
  // receiver, cocking gear, spent case chute
  c.box(0, 0, 0.26, 0.13, 0.15, 0.86, m.gunmetal, 0.014); c.box(0, 0.03, -0.22, 0.105, 0.105, 0.32, m.gunmetal, 0.012); c.box(0, 0.082, 0.42, 0.075, 0.02, 0.42, m.steel, 0.005); c.box(0, -0.1, 0.02, 0.09, 0.08, 0.3, m.paint, 0.01);
  for (const z of [0.1, 0.25, 0.4, 0.55]) for (const s of [-1, 1]) c.at(s * 0.065, 0.03, z, () => c.cyl(0.011, 0.007, m.steel, 6), 0, 0, -s * Math.PI / 2);
  c.box(0.075, 0.02, 0.3, 0.02, 0.035, 0.34, m.steel, 0.005); c.rod([0.08, 0.02, 0.42], [0.15, 0.03, 0.42], 0.011, m.steel, 10); c.box(0, 0.1, -0.05, 0.13, 0.05, 0.22, m.steel, 0.01);
  // shoulder rests and grips
  for (const s of [-1, 1]) { c.pipe([[s * 0.06, -0.02, 0.62], [s * 0.2, -0.02, 0.76], [s * 0.25, -0.05, 0.94]], 0.015, m.steel, 10, 4); c.pipe([[s * 0.25, 0.03, 0.84], [s * 0.25, 0.05, 1.0], [s * 0.25, -0.05, 1.08], [s * 0.25, -0.18, 1.04]], 0.03, m.rubber, 10, 4); c.rod([s * 0.06, -0.06, 0.56], [s * 0.15, -0.12, 0.6], 0.013, m.steel, 8); c.rod([s * 0.15, -0.09, 0.6], [s * 0.15, -0.21, 0.62], 0.019, m.wood, 12); }
  // ring sight on a braced post, rear bead near the eye
  const Z = -0.36, R = 0.155; c.rod([-0.05, 0.03, -0.3], [ex, 0.05, Z], 0.011, m.gunmetal, 10); c.rod([ex, 0.03, Z], [ex, ey - R, Z], 0.0085, m.gunmetal, 10); c.rod([-0.055, 0.05, -0.08], [ex, ey - R - 0.03, Z + 0.006], 0.006, m.gunmetal, 8); c.box(ex, ey - R - 0.012, Z, 0.034, 0.018, 0.02, m.gunmetal, 0.004);
  c.at(ex, ey, Z, () => { for (const [r, w] of [[R, 0.0034], [R * 0.64, 0.0019], [R * 0.28, 0.0016]]) c.torus(r, w, m.black, 72, 8); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2, k = R * 0.28; c.rod([Math.cos(a) * k, 0, Math.sin(a) * k], [Math.cos(a) * R, 0, Math.sin(a) * R], 0.0013, m.black, 6); } }, 0, Math.PI / 2);
  // drum: clockwork magazine with ribs and carrying strap
  drum.push().tr(0, 0.05, -0.06).sc(0.74); drum.push().tr(0, 0.262, -0.05).rx(-Math.PI / 2); drum.lathe([[0, -0.1], [0.12, -0.1, 0.3], [0.142, -0.088, 1], [0.148, -0.07, 0.4], [0.148, 0.07, 0.4], [0.142, 0.088, 1], [0.12, 0.1, 0.3], [0.05, 0.1], [0.045, 0.114, 0.7], [0, 0.116]], 44, m.gunmetal); drum.lathe([[0, -0.115], [0.045, -0.114, 0.7], [0.05, -0.1]], 24, m.steel);
  for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; drum.rod([Math.cos(a) * 0.147, -0.066, Math.sin(a) * 0.147], [Math.cos(a) * 0.147, 0.066, Math.sin(a) * 0.147], 0.0055, m.gunmetal, 6); } drum.pop();
  drum.pipe([[-0.1, 0.36, 0.0], [-0.07, 0.435, 0.0], [0.07, 0.435, 0.0], [0.1, 0.36, 0.0]], 0.011, m.rubber, 10, 5); drum.pop();
  // barrel with recoil spring and flash hider
  const q = barrel; q.push().rx(-Math.PI / 2); q.lathe([[0.036, 0.3], [0.036, 0.62], [0.027, 0.64], [0.0205, 1.2], [0.018, 1.64], [0.031, 1.66, 0.8], [0.036, MUZZLE, 0.8], [0.016, MUZZLE], [0.012, MUZZLE - 0.1]], 22, m.gunmetal);
  const p = []; for (let i = 0; i <= 132; i++) { const a = i / 132 * TAU * 11; p.push([Math.cos(a) * 0.044, 0.32 + i / 132 * 0.42, Math.sin(a) * 0.044]); } q.pipe(p, 0.0065, m.steel, 7); q.at(0, 0.74, 0, () => q.cyl(0.05, 0.025, m.steel, 20)); q.pop();
}

/** Heat of the barrel: a dull red skin and thin smoke from the muzzle. heat 0..1 */
export function createHeat(env) {
  const u = { ...env.uniforms, uHeat: { value: 0 }, uPx: { value: 500 }, uDrift: { value: new THREE.Vector3() } }, group = new THREE.Group(), geo = new THREE.CylinderGeometry(0.0195, 0.0225, 0.95, 16, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -1.16);
  const m1 = new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'varying float z; void main(){ z=-position.z; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform float uHeat; varying float z; void main(){ float h=max(0.,uHeat*1.25-.35)*smoothstep(.68,.8,z)*(1.-.75*smoothstep(1.,1.63,z)); gl_FragColor=vec4(vec3(1.,.13,.02)*h*h*.9,1.); }' });
  const N = 26, p = new Float32Array(N * 3); for (let i = 0; i < N; i++) p.set([i / N, (i * 0.618) % 1, (i * 0.382) % 1], i * 3); const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const m2 = new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, vertexShader: `${FOG_GLSL} uniform float uTime,uPx,uHeat; uniform vec3 uDrift; varying float vA; varying vec3 vC; void main(){ float k=fract(position.x+uTime*.55), a=position.y*6.283; vec4 w=modelMatrix*vec4(0.,.01,-1.86,1.); w.xyz+=vec3(cos(a+k*3.)*.05*k,k*(.35+.25*position.z),sin(a+k*3.)*.05*k)+uDrift*k; vec4 v=viewMatrix*w; gl_Position=projectionMatrix*v; gl_PointSize=min(220.,(.02+.16*k)*uPx*projectionMatrix[1][1]/max(-v.z,.2)*2.); vA=smoothstep(0.,.08,k)*(1.-k)*(1.-k)*uHeat*.16; vC=skFog(skSky(vec3(0.,1.,0.))*.5+uKeyColor*.13,w.xyz); }`,
    fragmentShader: 'varying float vA; varying vec3 vC; void main(){ float r=length(gl_PointCoord*2.-1.); float a=vA*smoothstep(1.,0.,r); if(a<.002) discard; gl_FragColor=vec4(vC,a); }' });
  const skin = new THREE.Mesh(geo, m1), smoke = new THREE.Points(g2, m2); smoke.frustumCulled = skin.frustumCulled = false; smoke.renderOrder = 30; group.add(skin, smoke); const z = new THREE.Vector2(); smoke.onBeforeRender = (R) => { u.uPx.value = R.getDrawingBufferSize(z).y / 2; };
  return { group, set(h, vx, vz) { u.uHeat.value = h; u.uDrift.value.set(-vx * 0.5, 0, -vz * 0.5); group.visible = h > 0.03; }, dispose() { geo.dispose(); g2.dispose(); m1.dispose(); m2.dispose(); } };
}
