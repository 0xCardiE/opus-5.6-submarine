import * as THREE from 'three';
import { NUM_WAVES } from '../core/waves.js';
import { clamp } from '../core/math.js';
import { makeFoamTexture, Cascades } from './ocean/textures.js';
import { makeGrid, viewWedge, columnStep } from './ocean/grid.js';
import { Wakes } from './ocean/wakes.js';
import { Mirror } from './ocean/mirror.js';
import { createSnow } from './ocean/snow.js';
import { OCEAN_VS, OCEAN_FS, UNDER_VS, MURK_FS, RAYS_FS } from './ocean/shaders.js';

/** createOcean(ctx) -> { group, update(dt, world), addFoam(x,z,radius,strength), dispose() }. Call update() after the camera has moved. */
export function createOcean(ctx) {
  const { renderer, env, waves, bus, quality = 'high' } = ctx, group = new THREE.Group(); group.name = 'ocean';
  const [rows, cols] = { high: [760, 260], medium: [560, 200], low: [380, 140] }[quality] || [760, 260];
  const foamTex = makeFoamTexture(renderer), cas = new Cascades(renderer, 256, { high: 16, medium: 8, low: 4 }[quality] || 16), wakes = new Wakes(renderer, foamTex, quality), mirror = quality === 'high' ? new Mirror(ctx) : null;
  const v4s = (n) => Array.from({ length: n }, () => new THREE.Vector4());
  const u = {
    ...env.uniforms, ...waves.uniforms, ...wakes.map, uGrid: { value: new THREE.Vector4() }, uGrid2: { value: new THREE.Vector4() }, uCasAmp: { value: new THREE.Vector2() },
    tCas0: { value: cas.rt[0].texture }, tCas1: { value: cas.rt[1].texture }, tCas2: { value: cas.rt[2].texture }, tFoam: { value: foamTex }, tNear: { value: wakes.near.texture }, tFar: { value: wakes.far.texture },
    uMss: { value: new THREE.Vector3() }, uLag: { value: v4s(NUM_WAVES) }, uCap: { value: new THREE.Vector4() }, uWind: { value: new THREE.Vector2() },
    uFireP: { value: v4s(4) }, uFireN: { value: 0 }, uSpotP: { value: v4s(3) }, uSpotD: { value: Array.from({ length: 3 }, () => new THREE.Vector3()) }, uSpotN: { value: 0 },
    uGale: { value: 0 }, tRefl: { value: mirror?.rt.texture || null }, uReflM: { value: mirror?.matrix || new THREE.Matrix4() }, uReflOn: { value: 0 }, uMove: { value: new THREE.Vector2() },
  };
  ctx.swell = { tCas0: u.tCas0, uCasAmp: u.uCasAmp };   // the fine swell near the eye, for foam and oil that lie on this surface
  const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: OCEAN_VS, fragmentShader: OCEAN_FS, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(makeGrid(rows, cols), mat); mesh.frustumCulled = false; mesh.name = 'sea'; mesh.receiveShadow = mesh.castShadow = false; group.add(mesh);
  const wedge = {}; let drawn = true, seaKey = null;
  mesh.onBeforeRender = (r, s, cam) => {
    const w = viewWedge(cam, waves.hs, wedge), st = columnStep(w.half, cols);
    u.uGrid.value.set(w.x, w.z, Math.round(w.az / st) * st, st); u.uGrid2.value.set(w.rMin, w.half, cols / 2, rows); mat.uniformsNeedUpdate = true; drawn = true;
  };
  const quad = new THREE.PlaneGeometry(2, 2), full = (z, fs, o) => { const m = new THREE.Mesh(quad, new THREE.ShaderMaterial({ uniforms: u, vertexShader: UNDER_VS.replace('Z_', z), fragmentShader: fs, depthWrite: false, depthTest: false, ...o })); m.frustumCulled = false; m.visible = false; group.add(m); return m; };
  const murk = full('0.99999', MURK_FS, {}); murk.renderOrder = -5;
  const rays = full('0.', RAYS_FS, { transparent: true, blending: THREE.AdditiveBlending }); rays.renderOrder = 900;
  const snow = createSnow(env, quality); group.add(snow.mesh);

  function sea() { // everything that depends on the sea state
    const hs = waves.hs, U = 3 + 3.2 * hs, mss = 0.003 + 0.00512 * U; cas.setWind(waves.windDir);
    u.uMss.value.set(mss * 0.24, mss * 0.33, mss * 0.33); u.uCasAmp.value.set(Math.sqrt(mss * 0.24) * 0.85, 0);
    u.uWind.value.set(Math.sin(waves.windDir), -Math.cos(waves.windDir)).multiplyScalar(U * 0.12);
    let v = 0; waves.waves.forEach((w, i) => { v += (w.Q * w.k * w.a) ** 2 / 2; const a = w.om * 1.6, b = w.om * 4; u.uLag.value[i].set(Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)); });
    const sj = Math.max(0.02, Math.sqrt(v)), z = 2.35 - 0.6 * Math.log(Math.max(0.2, hs)); u.uCap.value.set(1 - z * sj, sj, clamp((hs - 0.45) / 0.3), clamp((hs - 0.9) / 1.2)); u.uGale.value = clamp((hs - 2.6) / 1.4);
  }
  function lights(world) {
    const cam = ctx.camera.position, F = u.uFireP.value; let n = 0; const near = (s) => (s.x - cam.x) ** 2 + (s.z - cam.z) ** 2, t = waves.time, day = 0.08 + 0.92 * Math.sqrt(u.uNight.value), fp = u.uFlarePos.value, fc = u.uFlareColor.value;
    for (const s of world?.ships || []) { if (!(s.fire > 0.05) || s.state === 'sunk' || (fc.x > 0 && fp.y < 60 && Math.hypot(fp.x - s.x, fp.z - s.z) < s.length * 0.6)) continue; // that fire already is the shared flare light
      let i = n; if (n === 4) { i = 0; for (let j = 1; j < 4; j++) if (F[j]._d > F[i]._d) i = j; if (near(s) > F[i]._d) continue; } else n++;
      const fl = 0.8 + 0.09 * Math.sin(t * 4.3 + s.x) + 0.05 * Math.sin(t * 7.1 + s.z); const o = ctx.fireAt?.get(s.id), at = o && Math.abs(world.t - o.t) < 1 ? o : null; F[i].set(at ? at.x : s.x, Math.max(5, at ? at.y + 4 : s.height * 0.45 + (s.sink?.y || 0)), at ? at.z : s.z, 9 * s.fire * fl * day * (at ? at.k : 1)); F[i]._d = near(s); }
    u.uFireN.value = n; let m = 0;
    for (const s of world?.ships || []) { if (m >= 3 || !s.light?.on || s.state === 'sunk') continue; const cp = Math.cos(s.light.pitch || 0); u.uSpotP.value[m].set(s.x, s.height * 0.6, s.z, 26 - 19 * u.uGale.value); u.uSpotD.value[m++].set(Math.sin(s.light.yaw) * cp, Math.sin(s.light.pitch || 0), -Math.cos(s.light.yaw) * cp); }
    u.uSpotN.value = m;
  }
  const off = [
    bus?.on('depthChargeExplode', ({ pos }) => { const d = Math.max(0, -pos.y); if (d < 160) { wakes.add(pos.x, pos.z, 24 + d * 0.08, clamp(1.5 - d / 130, 0.3, 1.5), 38, 1); } }),
    bus?.on('torpedoHit', ({ pos }) => wakes.add(pos.x, pos.z, 20, 1.5, 45, 1)),
    bus?.on('shellSplash', ({ pos, kind }) => kind === 'mg' ? wakes.add(pos.x, pos.z, 1.2, 0.8, 4) : wakes.add(pos.x, pos.z, kind === 'main' ? 9 : 5.5, 1.2, 14, 1)),
    bus?.on('depthChargeSplash', ({ pos }) => wakes.add(pos.x, pos.z, 4, 1.1, 10, 1)),
    bus?.on('shipExplosion', ({ pos, size = 1 }) => wakes.add(pos.x, pos.z, 26 * Math.max(0.6, Math.min(3, size)), 1.3, 45, 1)),
    bus?.on('shipSunk', ({ ship }) => { const l = ship.length || 100; wakes.add(ship.x, ship.z, l * 0.33, 1.4, 90, 1); for (let i = -1; i <= 1; i += 2) wakes.add(ship.x + Math.sin(ship.heading) * l * 0.28 * i, ship.z - Math.cos(ship.heading) * l * 0.28 * i, l * 0.2, 1.1, 110); }),
  ];
  const cc = new THREE.Color(), eye = new THREE.Vector3(NaN, 0, 0);
  function motion() { // how far the camera travels over the sea in one frame, smoothed; the shader blurs ripples and foam by it, else they strobe
    const c = ctx.camera.position, x = c.x - eye.x, z = c.z - eye.z, l = Math.hypot(x, z), m = u.uMove.value; eye.copy(c); if (!(l < 6)) return; const k = Math.min(1, 1.2 / Math.max(l, 1e-6)); m.x += (x * k - m.x) * 0.15; m.y += (z * k - m.y) * 0.15;
  }
  return {
    group, wakes,
    addFoam(x, z, radius = 5, strength = 1) { wakes.add(x, z, radius, strength); },
    update(dt, world) {
      const key = waves.waves; if (key !== seaKey) { seaKey = key; sea(); }
      motion(); wakes.step(dt, world); const under = env.uniforms.uCamUnder.value > 0.5; murk.visible = rays.visible = under; snow.mesh.visible = under && env.uniforms.uUnderFog.value.w > 0;
      if (!drawn) return; drawn = false;                                  // nothing looked at the sea since the last pass (control room, pre-simulation)
      lights(world); ctx.camera.updateMatrixWorld();
      const rt = renderer.getRenderTarget(), ac = renderer.autoClear, al = renderer.getClearAlpha(); renderer.getClearColor(cc); renderer.autoClear = true; renderer.setClearColor(0x000000, 0);
      cas.render(waves.time); wakes.render(ctx.camera, world, waves.hs);
      const cp = ctx.camera.position, P = world?.player, m = mirror && waves.hs < 1.3 && !under && (!P || P.depth < 4 || (world.ships || []).some((s) => (s.x - cp.x) ** 2 + (s.z - cp.z) ** 2 < 9e6)); u.uReflOn.value = m ? 1 : 0; if (m) mirror.render(group);
      renderer.setRenderTarget(rt); renderer.autoClear = ac; renderer.setClearColor(cc, al);
    },
    dispose() { off.forEach((f) => f?.()); cas.dispose(); wakes.dispose(); mirror?.dispose(); foamTex.dispose(); mesh.geometry.dispose(); mat.dispose(); quad.dispose(); murk.material.dispose(); rays.material.dispose(); snow.dispose(); group.removeFromParent(); },
  };
}
