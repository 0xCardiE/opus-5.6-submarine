import * as THREE from 'three';
import { createClouds } from './atmosphere/clouds.js';
import { createSkyDome } from './atmosphere/skydome.js';
import { createStars } from './atmosphere/stars.js';
import { createMist, createRain } from './atmosphere/weather.js';
const SHADOW_HALF = 48; // metres; covers the 67 m submarine at any heading
/** Sky, light and weather. -> { group, sun, update(dt, world, focus), setPreset(name), flash(strength), dispose() } */
export function createAtmosphere(ctx) {
  const { env, scene, renderer, camera, bus } = ctx, eu = env.uniforms, group = new THREE.Group(); group.name = 'atmosphere';
  const clouds = createClouds(ctx), dome = createSkyDome(ctx, clouds), stars = createStars(ctx, clouds.uniforms), mist = createMist(ctx, clouds.uniforms.uCloudNoise), rain = createRain(ctx);
  group.add(dome.mesh, stars.points, mist.mesh, rain.mesh);
  // --- lights
  const sun = new THREE.DirectionalLight(0xffffff, 1); sun.castShadow = true;
  const ms = ctx.quality === 'high' ? 2048 : 1024; sun.shadow.mapSize.set(ms, ms);
  Object.assign(sun.shadow.camera, { left: -SHADOW_HALF, right: SHADOW_HALF, top: SHADOW_HALF, bottom: -SHADOW_HALF, near: 10, far: 420 }); sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.06;
  const hemi = new THREE.HemisphereLight(0, 0, 1), flashLight = new THREE.DirectionalLight(0xcfdcff, 0), flareLight = new THREE.PointLight(0xfff1dc, 0, 2600, 2);
  flashLight.position.set(0.3, 1, 0.2); group.add(sun, sun.target, hemi, flashLight, flareLight);
  // --- image based light
  const pmrem = new THREE.PMREMGenerator(renderer), skyScene = new THREE.Scene(); let envRT = null;
  const rebuildEnv = () => {
    const parent = dome.mesh.parent, under = eu.uCamUnder.value, fl = eu.uFlash.value; skyScene.add(dome.mesh);
    dome.uniforms.uDisc.value = 0; dome.uniforms.uEnvMap.value = 1; eu.uCamUnder.value = 0; eu.uFlash.value = 0;
    const rt = pmrem.fromScene(skyScene, 0, 0.1, 100, { size: 128 });
    dome.uniforms.uDisc.value = 1; dome.uniforms.uEnvMap.value = 0; eu.uCamUnder.value = under; eu.uFlash.value = fl; (parent || group).add(dome.mesh);
    const old = envRT; envRT = rt; if (!old || scene.environment === old.texture) scene.environment = rt.texture; old?.dispose();
  };
  // --- flashes
  let flashV = 0, flashHold = 0, flicker = 0, lightning = 0, nextBolt = 8, clock = 0, preset = env.preset;
  const flash = (s) => { flashV = Math.min(1.6, Math.max(flashV, s)); flashHold = 0.05; };
  const flashAt = (pos, power, reach) => { if (!pos) return; const d = Math.hypot(pos.x - focusP.x, pos.z - focusP.z); const v = power * Math.exp(-d / reach); if (v > 0.01) flash(v); };
  const focusP = new THREE.Vector3();
  const off = [
    bus?.on('torpedoHit', (e) => { if (!e.dud) flashAt(e.pos, 0.45, 2500); }),
    bus?.on('shipExplosion', (e) => flashAt(e.pos, 0.75 * Math.min(1.6, 0.6 + (e.size ?? 1) * 0.4), 4500)),
    bus?.on('gunFired', (e) => { if (e.kind === 'main') flashAt(e.pos, 0.13, 1800); }),
  ];
  // --- shadow frame
  const kd = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3();
  const placeSun = (f) => { // snap the shadow frustum to whole texels so edges stay still while the boat moves
    kd.copy(eu.uKeyDir.value); right.crossVectors(Y, kd).normalize(); up.crossVectors(kd, right); const tx = 2 * SHADOW_HALF / ms;
    const a = Math.round(f.dot(right) / tx) * tx, b = Math.round(f.dot(up) / tx) * tx, c = f.dot(kd);
    P.set(0, 0, 0).addScaledVector(right, a).addScaledVector(up, b).addScaledVector(kd, c); sun.target.position.copy(P); sun.position.copy(P).addScaledVector(kd, 200);
  };
  const V3 = (v, a) => (Array.isArray(a) ? v.fromArray(a) : v.setScalar(a));
  function setPreset(name) {
    env.set(name); preset = env.preset; const p = preset, c = p.clouds || {}, d = dome.uniforms;
    const k = eu.uKeyColor.value; sun.color.setRGB(k.x, k.y, k.z); sun.intensity = 1; sun.castShadow = p.shadows !== false;
    const h = eu.uHorizon.value, z = eu.uZenith.value, w = eu.uWaterDeep.value, s = eu.uWaterScatter.value, f = p.hemi ?? 0.5; // rest of the ambient light comes from scene.environment
    hemi.color.setRGB((h.x + z.x) * 0.5, (h.y + z.y) * 0.5, (h.z + z.z) * 0.5); hemi.groundColor.setRGB(w.x + s.x * 0.4, w.y + s.y * 0.4, w.z + s.z * 0.4); hemi.intensity = f;
    V3(d.uCloudKey.value, c.color ?? p.keyColor); V3(d.uCloudAmb.value, c.amb ?? 1); d.uCloudFar.value = c.far ?? 50000;
    d.uCloudLight.value.copy(c.light === 'moon' ? eu.uMoonDir.value : eu.uSunDir.value); d.uCloudGlow.value.set(c.side ?? 0, c.lining ?? 1, 0, p.auroraGain ?? 0.12);
    d.uShafts.value = c.shafts ?? 0; V3(d.uSunDisc.value, p.sunDisc ?? 0); d.uMoonPhase.value = p.moonPhase ?? 0.3;
    stars.setSky(p.lat ?? 0.8, p.lst ?? 2, p.starGain ?? 1); d.uPole.value.set(...galPole).applyMatrix3(stars.uRot.value).normalize();
    clouds.setPreset(p); dome.renderAurora(clock);
    mist.uniforms.uMist.value = p.mist ?? 0; mist.mesh.visible = (p.mist ?? 0) > 0; rain.mesh.visible = p.rain > 0;
    const wd = (p.sea?.windFrom ?? 0) + Math.PI, ws = 2.2 * (p.sea?.hs ?? 1); rain.uniforms.uWindV.value.set(Math.sin(wd) * ws, -Math.cos(wd) * ws);
    rebuildEnv(); placeSun(focusP);
  }
  const ga = 12.857 * Math.PI / 12, gd = 27.13 * Math.PI / 180, galPole = [Math.cos(gd) * Math.cos(ga), Math.sin(gd), -Math.cos(gd) * Math.sin(ga)];
  function update(dt, world, focus) {
    dt = Math.min(dt, 0.1); clock += dt; if (focus) focusP.copy(focus);
    const near = (focus && camera) ? focusP : focusP; placeSun(near);
    clouds.update(dt); if ((frame++ & 1) === 0) dome.renderAurora(clock); stars.update();
    const w = preset.sea?.windFrom ?? 0; mist.uniforms.uWind.value.x -= Math.sin(w) * dt * 1.6; mist.uniforms.uWind.value.y += Math.cos(w) * dt * 1.6;
    // flashes: short hold then fast decay with a little flicker
    if (preset.lightning > 0) { nextBolt -= dt; if (nextBolt <= 0) { nextBolt = 5 + Math.random() * 22 / preset.lightning; lightning = 0.35 + Math.random() * 0.3; } }
    if (lightning > 0) { if (Math.random() < dt * 22) flash(lightning * (0.3 + Math.random() * 0.5)); lightning = Math.max(0, lightning - dt * 1.1); }
    if (flashHold > 0) flashHold -= dt; else flashV *= Math.exp(-dt * 5.5); if (flashV < 0.002) flashV = 0;
    flicker = 0.86 + 0.14 * Math.sin(clock * 91); const amb = flashV * flicker * (0.02 + 0.12 * (1 - eu.uNight.value) + 0.035 * eu.uNight.value);
    eu.uFlash.value = amb; flashLight.intensity = amb * 2.2; hemi.intensity = (preset.hemi ?? 0.5) + (flashV > 0 ? flashV * flicker * 0.5 : 0);
    // star shells: magnesium flare swinging under its parachute; the nearest bright one drives the uniforms and the point light
    let best = null, bs = 0; const fl = world?.flares; if (fl) for (let i = 0; i < fl.length; i++) { const f = fl[i], d2 = (f.x - focusP.x) ** 2 + (f.z - focusP.z) ** 2, s = Math.min(1, (f.life ?? 1) * 6) * 1e6 / (d2 + 4e5); if (s > bs) { bs = s; best = f; } }
    if (best) {
      const id = +best.id || 0, burn = Math.min(1, (best.life ?? 1) * 5) * (0.9 + 0.07 * Math.sin(clock * 23 + id) + 0.05 * Math.sin(clock * 57.3));
      eu.uFlarePos.value.set(best.x + Math.sin(clock * 1.1 + id) * 3, best.y, best.z + Math.cos(clock * 0.9 + id) * 3); eu.uFlareDir.value.copy(eu.uFlarePos.value).sub(focusP).normalize();
      eu.uFlareColor.value.set(1, 0.94, 0.82).multiplyScalar(burn); flareLight.position.copy(eu.uFlarePos.value); flareLight.intensity = burn * 110000;
    } else if (flareLight.intensity !== 0) { eu.uFlareColor.value.setScalar(0); flareLight.intensity = 0; }
  }
  let frame = 0;
  setPreset(env.name || 'tropic');
  return { group, sun, _debug: { clouds, dome, stars }, update, setPreset, flash,
    dispose() { off.forEach((f) => f?.()); clouds.dispose(); dome.dispose(); stars.dispose(); mist.dispose(); rain.dispose(); if (scene.environment === envRT?.texture) scene.environment = null; envRT?.dispose(); pmrem.dispose(); sun.shadow.map?.dispose(); group.removeFromParent(); } };
}
