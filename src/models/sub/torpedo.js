// Running torpedoes for the outside camera. createTorpedoes(ctx) -> { group, update(dt, world, on), dispose() }
// Steam type: a bright body and a thick stream of exhaust bubbles. Electric type: a dark body and clean water, only the screws turn.
// A dud that struck a hull tumbles and sinks for a few seconds.
import * as THREE from 'three';
import { mergeGeometries } from 'three/utils';
import { applyEnv, FOG_GLSL } from '../../core/env.js';
const N = 8, B = 1500, SINK = 14; // torpedoes, bubbles of one stream, seconds that a dud is seen to sink
const tint = (g, r, gr, b) => { g = g.index ? g.toNonIndexed() : g; const n = g.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.set([r, gr, b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.deleteAttribute('uv'); return g; };
function bladeGeo(hand, blades = 4) { const P = [], I = []; for (let i = 0; i <= 5; i++) for (let j = 0; j <= 4; j++) { const u = i / 5, r = 0.045 + 0.165 * u, c = 0.075 * Math.sin(Math.PI * (0.12 + 0.82 * u)) * (j / 4 - 0.5) * 2, a = 0.95 - 0.55 * u; P.push(c * Math.cos(a) * hand, r, c * Math.sin(a)); } for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) { const a = i * 5 + j; I.push(a, a + 5, a + 1, a + 1, a + 5, a + 6); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); const l = []; for (let k = 0; k < blades; k++) l.push(tint(g.clone().rotateZ(k * Math.PI * 2 / blades), 0.5, 0.31, 0.11)); l.push(tint(new THREE.CylinderGeometry(0.05, 0.05, 0.09, 16).rotateX(Math.PI / 2), 0.4, 0.26, 0.1)); return mergeGeometries(l); }
export function createTorpedoes(ctx) {
  const { env } = ctx, group = new THREE.Group(); group.name = 'torpedoes'; group.visible = false;
  const prof = [[0.001, 3.55], [0.09, 3.52], [0.17, 3.42], [0.225, 3.25], [0.2625, 2.95], [0.2665, 2.6], [0.2665, -2.0], [0.245, -2.45], [0.18, -2.95], [0.1, -3.35], [0.06, -3.45]].reverse().map(([r, z]) => new THREE.Vector2(r, z));
  const parts = [tint(new THREE.LatheGeometry(prof, 32).rotateX(-Math.PI / 2), 0.2, 0.215, 0.215)]; // nose to -z
  for (const z of [-2.55, -1.1, 0.7, 2.0]) parts.push(tint(new THREE.TorusGeometry(0.2675, 0.004, 6, 36).translate(0, 0, z), 0.09, 0.095, 0.1));
  parts.push(tint(new THREE.CylinderGeometry(0.268, 0.268, 0.09, 32, 1, true).rotateX(Math.PI / 2).translate(0, 0, -2.3), 0.3, 0.07, 0.04)); // red band behind the war head
  for (let k = 0; k < 4; k++) { const f = new THREE.BoxGeometry(0.014, 0.21, 0.5); const p = f.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0 && p.getZ(i) < 0) p.setZ(i, -0.05); parts.push(tint(f.translate(0, 0.2, 2.95).rotateZ(k * Math.PI / 2), 0.17, 0.185, 0.19)); }
  const body = mergeGeometries(parts), at = (g, z) => g.translate(0, 0, z), S4 = [at(bladeGeo(1), 3.4), at(bladeGeo(-1), 3.54)], SCREWS = { G7a: [at(bladeGeo(1, 6), 3.44), null], G7e: [at(bladeGeo(1, 2), 3.4), at(bladeGeo(-1, 2), 3.54)] };
  const mat = applyEnv(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.45, side: THREE.DoubleSide }), env, {}), dark = applyEnv(new THREE.MeshStandardMaterial({ color: 0x59615f, vertexColors: true, roughness: 0.55, metalness: 0.35, side: THREE.DoubleSide }), env, {});
  // The exhaust stream: every bubble keeps its own place in the sea; the position is a pure function of the distance run. One in four is a soft white cloud of very fine bubbles.
  const g = new THREE.BufferGeometry(), p = new Float32Array(B * 3), r = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); }; for (let i = 0; i < B; i++) p.set([i / B, r(i, 1), (i % 4 ? 0 : 2) + r(i, 2)], i * 3); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const bubbles = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...env.uniforms, uRun: { value: 0 }, uSpeed: { value: 20 }, uPx: { value: 500 } },
    vertexShader: `${FOG_GLSL} uniform float uTime,uRun,uSpeed,uPx; varying vec3 vC; varying vec2 vA; void main(){ float L=46., k=fract(position.x-uRun/L), back=(1.-k)*L; back=min(back,uRun); float age=back/max(uSpeed,2.), z=fract(position.z), cl=step(1.5,position.z); float a=position.y*6.2832+age*5., q=.04+min(age,2.2)*(.16+.42*z)*mix(1.,.6,cl);
      vec3 l=vec3(cos(a)*q,sin(a)*q+age*(.45+.5*z),3.55+back); vec4 w=modelMatrix*vec4(l,1.); w.y=min(w.y,-.05); vec4 v=viewMatrix*w; gl_Position=projectionMatrix*v; float s=mix((.016+.055*z*z)*(1.+age*.8),.13+age*.34,cl), px=s*uPx*projectionMatrix[1][1]/max(-v.z,.2)*2.; gl_PointSize=clamp(px,1.2,mix(26.,150.,cl)); vA=vec2(min(1.,px/1.2)*exp(-age*mix(.75,.95,cl))*smoothstep(0.,.05,back)*mix(.8,.3,cl)*smoothstep(L,L*.7,back),cl); vC=skFog(uWaterScatter*6.+uKeyColor*vec3(.05,.075,.075)+uHorizon*.25,w.xyz); }`,
    fragmentShader: 'varying vec3 vC; varying vec2 vA; void main(){ vec2 q=gl_PointCoord*2.-1.; float r=dot(q,q); if(r>1.) discard; float e=.25+.75*r*r+.8*smoothstep(.12,.0,dot(q-vec2(-.35,-.4),q-vec2(-.35,-.4))); gl_FragColor=vA.y>.5?vec4(vC*1.05,vA.x*(1.-r)*(1.-r)):vec4(vC*e*1.2,vA.x*smoothstep(1.,.75,r)*(.35+.65*r)); }' });
  const sz = new THREE.Vector2(), pool = Array.from({ length: N }, () => {
    const o = new THREE.Group(), hull = new THREE.Mesh(body, mat), a = new THREE.Mesh(S4[0], mat), c = new THREE.Mesh(S4[1], mat), m = bubbles(), t = new THREE.Points(g, m); t.frustumCulled = false; t.renderOrder = 20; t.onBeforeRender = (R) => { m.uniforms.uPx.value = R.getDrawingBufferSize(sz).y / 2; };
    o.rotation.order = 'YXZ'; o.add(hull, a, c, t); o.visible = false; group.add(o); return { o, hull, a, c, m, t };
  });
  const lost = { t: SINK, x: 0, z: 0, depth: 0, heading: 0, kind: 'steam', name: '' }, off = ctx.bus?.on('torpedoDud', ({ torpedo: f }) => { if (f) Object.assign(lost, { t: 0, x: f.x, z: f.z, depth: f.depth, heading: f.heading, kind: f.kind, name: f.name }); });
  const dress = (q, f) => { const k = f.kind === 'electric' ? dark : mat, S = SCREWS[f.name] || S4; q.hull.material = q.a.material = q.c.material = k; q.a.geometry = S[0]; q.c.visible = !!S[1]; if (S[1]) q.c.geometry = S[1]; q.o.visible = true; };
  return { group, update(dt, world, on) {
    lost.t += dt; group.visible = on; if (!on) return; let i = 0;
    for (const t of world.torpedoes || []) { if (i >= N - 1 || t.alive === false) continue; const q = pool[i++]; dress(q, t); q.t.visible = t.kind !== 'electric'; q.o.position.set(t.x, -Math.max(0.6, t.depth), t.z); q.o.rotation.set(0, -t.heading, 0); const s = (t.run || 0) * 3.1; q.a.rotation.z = s; q.c.rotation.z = -s; q.m.uniforms.uRun.value = t.run || 0; q.m.uniforms.uSpeed.value = t.speed || 20; }
    if (lost.t < SINK) { const q = pool[i++], t = lost.t, back = 5 + 1.6 * t; dress(q, lost); q.t.visible = false; q.o.position.set(lost.x - Math.sin(lost.heading) * back, -lost.depth - 0.16 * t * t, lost.z + Math.cos(lost.heading) * back); q.o.rotation.set(-1.25 * Math.min(1, t / 7), -lost.heading + 0.22 * t, 0.5 * t); }
    for (; i < N; i++) pool[i].o.visible = false;
  }, dispose() { off?.(); body.dispose(); for (const s of [...S4, ...SCREWS.G7a, ...SCREWS.G7e]) s?.dispose(); g.dispose(); mat.dispose(); dark.dispose(); pool.forEach((q) => q.m.dispose()); group.removeFromParent(); } };
}
