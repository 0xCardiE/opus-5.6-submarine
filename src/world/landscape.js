// Land, harbours and horizon for a mission. createLandscape(ctx, scenario, terrain) -> { group, update(dt, world), dispose() }
import * as THREE from 'three';
import { createGround } from './landscape/ground.js';
import { Soup, createLamps } from './landscape/kit.js';
import { buildOrkney, buildNamkwan } from './landscape/harbour.js';
import { createSicily } from './landscape/sicily.js';
import { HEAD, envUniforms } from './landscape/shading.js';

const STYLE = {
  scapa: { style: 'orkney', focus: [[4400, 900, 900], [1000, -1900, 700], [3000, 500, 500]], build: buildOrkney },
  namkwan: { style: 'fujian', focus: [[4300, 300, 2300], [-500, 0, 2300]], build: buildNamkwan },
};
export function createLandscape(ctx, scenario, terrain) {
  const group = new THREE.Group(); group.name = 'landscape';
  if (scenario.id === 'conterosso') { const s = createSicily(ctx); group.add(s.group); return { group, update: s.update, dispose() { s.dispose(); group.removeFromParent(); } }; }
  const st = STYLE[scenario.terrain]; if (!st) return { group, update() {}, dispose() { group.removeFromParent(); } };
  const ground = createGround(ctx, terrain, st), S = new Soup(), F = new Soup(), lamps = []; group.add(ground.group);
  const { light } = st.build(S, F, lamps, terrain); const meshes = [S.build(ctx, false), F.build(ctx, true)]; if (light) lamps.push({ x: light.x, y: light.y, z: light.z, color: [2.2, 1.9, 1.3], size: 1.4 });
  meshes.push(createLamps(ctx, lamps)); let beam = null; if (light) { beam = createBeam(ctx, light); meshes.push(beam); }
  meshes.forEach((m) => group.add(m));
  return { group, update(dt) { if (beam) beam.rotation.y -= dt * 0.42; }, dispose() { ground.dispose(); meshes.forEach((m) => { m.geometry.dispose(); m.material.dispose(); }); group.removeFromParent(); } };
}
function createBeam(ctx, l) { // two soft opposite light fans
  const g = new THREE.ConeGeometry(1, 1, 20, 1, true); g.translate(0, -0.5, 0); g.rotateX(Math.PI / 2); const L = 2600, a = g.clone(), b = g; a.scale(95, 60, L); b.scale(95, 60, -L);
  const pos = new Float32Array([...a.toNonIndexed().attributes.position.array, ...b.toNonIndexed().attributes.position.array]), geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); a.dispose(); b.dispose();
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: envUniforms(ctx, {}), vertexShader: 'varying vec3 vP,vL; void main(){ vL=position; vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: HEAD + `varying vec3 vP,vL; void main(){ float t=abs(vL.z)/${L.toFixed(1)}; vec3 v=normalize(cameraPosition-vP); vec3 fn=normalize(cross(dFdx(vP),dFdy(vP))); float e=clamp(dot(fn,v),-1.,1.); e*=e; float a=pow(max(1.-t,0.),3.)*(.12+.88*e)*exp(-length(cameraPosition-vP)*uFogDensity); gl_FragColor=vec4(vec3(1.,.92,.7)*a*.016,1.); }` });
  const mesh = new THREE.Mesh(geo, m); mesh.position.set(l.x, l.y, l.z); mesh.frustumCulled = false; mesh.renderOrder = 5; return mesh;
}
