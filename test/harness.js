// Shared test bench. Usage in test/<asset>.html:  import { bench } from './harness.js'; bench(async (ctx) => { ...build...; return (dt, t) => {...update...}; }, { env:'tropic', cam:[40,20,60], look:[0,5,0], fov:50 });
// URL overrides: ?env=moonlit&cam=x,y,z&look=x,y,z&fov=50&t=12 (t = pre-simulated seconds before the first frame)&scope=1&ocean=0
import * as THREE from 'three';
import { Env } from '../src/core/env.js';
import { WaveField } from '../src/core/waves.js';
import { Bus } from '../src/core/bus.js';
import { Post } from '../src/render/post.js';
export async function bench(build, o = {}) {
  const q = new URLSearchParams(location.search), vec = (k, d) => (q.get(k) ? q.get(k).split(',').map(Number) : d);
  document.body.style.cssText = 'margin:0;background:#000;overflow:hidden';
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1); renderer.setSize(innerWidth, innerHeight); document.body.appendChild(renderer.domElement);
  renderer.toneMapping = THREE.NoToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene(), env = new Env(), waves = new WaveField(), bus = new Bus();
  env.set(q.get('env') || o.env || 'tropic'); waves.setSea(env.preset.sea);
  const camera = new THREE.PerspectiveCamera(+(q.get('fov') || o.fov || 50), innerWidth / innerHeight, 0.4, 40000);
  camera.position.set(...vec('cam', o.cam || [40, 20, 60])); const look = new THREE.Vector3(...vec('look', o.look || [0, 5, 0])); camera.lookAt(look);
  const ctx = { THREE, renderer, scene, camera, env, waves, bus, quality: q.get('quality') || 'high', q };
  const post = new Post(renderer); let ready = false;
  if (!o.noLights) { // fallback lights; disable with noLights when atmosphere.js provides them
    const p = env.uniforms, sun = new THREE.DirectionalLight(0xffffff, 1); sun.position.copy(p.uKeyDir.value).multiplyScalar(500);
    const kc = p.uKeyColor.value; sun.color.setRGB(kc.x, kc.y, kc.z); scene.add(sun);
    const h = p.uHorizon.value, z = p.uZenith.value, g = p.uWaterDeep.value; const hemi = new THREE.HemisphereLight(0, 0, 2.2); hemi.color.setRGB((h.x + z.x) / 2, (h.y + z.y) / 2, (h.z + z.z) / 2); hemi.groundColor.setRGB(g.x, g.y, g.z); scene.add(hemi);
    if (!o.noSky) { const { SKY_GLSL } = await import('../src/core/skyglsl.js');
      const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: env.uniforms, vertexShader: 'varying vec3 d; void main(){ d=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }', fragmentShader: SKY_GLSL + 'varying vec3 d; void main(){ gl_FragColor=vec4(skSky(normalize(d)),1.); }' });
      const s = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), m); s.frustumCulled = false; s.renderOrder = -10; scene.add(s); } }
  let drag = null; addEventListener('pointerdown', (e) => (drag = [e.clientX, e.clientY])); addEventListener('pointerup', () => (drag = null));
  addEventListener('pointermove', (e) => { if (!drag) return; const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(look)); s.theta -= (e.clientX - drag[0]) * 0.005; s.phi = Math.min(3, Math.max(0.05, s.phi - (e.clientY - drag[1]) * 0.005)); camera.position.setFromSpherical(s).add(look); camera.lookAt(look); drag = [e.clientX, e.clientY]; });
  addEventListener('wheel', (e) => { camera.position.sub(look).multiplyScalar(1 + e.deltaY * 0.001).add(look); });
  const update = (await build(ctx)) || (() => {});
  let t = 0, last = performance.now(), n = 0, acc = 0; const step = (dt) => { t += dt; env.uniforms.uTime.value = t; waves.update(t); update(dt, t); };
  for (let i = 0, k = Math.round((+(q.get('t') || 0)) * 30); i < k; i++) step(1 / 30);
  renderer.setAnimationLoop(() => {
    const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now; step(dt);
    env.uniforms.uCamUnder.value = camera.position.y < waves.heightAt(camera.position.x, camera.position.z) ? 1 : 0;
    renderer.info.autoReset = false; renderer.info.reset();
    post.render(scene, camera, t, { exposure: env.exposure, scope: q.get('scope') ? 1 : 0, night: env.uniforms.uNight.value, under: env.uniforms.uCamUnder.value });
    acc += dt; if (++n >= 30) { window.__stats = { fps: Math.round(n / acc), calls: renderer.info.render.calls, tris: renderer.info.render.triangles }; n = 0; acc = 0; }
    if (!ready) { ready = true; requestAnimationFrame(() => (window.__ready = true)); }
  });
  return ctx;
}
