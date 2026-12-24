// A boat in a heavy sea (hs > 3 m): the bow digs in, green water runs along the casing, breaks on the tower and flies over the bridge.
// Also the spindrift that the wind tears from breaking crests all around. Only for the eye and the ear; the sim knows nothing about it.
// createSeaSpray(ctx) -> { group, wet 0..1 (water in the eyes now), update(dt, world, sub, view), reset(), dispose() }. Emits bowSlam { power, pos } and greenWater { power, pos }.
import * as THREE from 'three';
import { FOG_GLSL } from '../core/env.js';
import { WAVES_GLSL } from '../core/waves.js';
import { clamp, damp, makeRng, smoothstep } from '../core/math.js';
import { createSpray } from '../models/sub/spray.js';
export const ROUGH = 3;          // from this wave height on (m) the sea comes over the deck

function spindrift(ctx, uStorm) {
  const N = { high: 6000, medium: 3200, low: 1400 }[ctx.quality] || 6000, r = makeRng(77), g = new THREE.InstancedBufferGeometry(), a = new Float32Array(N * 4); for (let i = 0; i < N * 4; i++) a[i] = r();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('a', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = N;
  const u = { uGo: { value: new THREE.Vector4() }, uJ: { value: new THREE.Vector2(0.4, 0.1) }, uCloudNoise: { value: null } };
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...ctx.env.uniforms, ...ctx.waves.uniforms, ...u, uStorm },
    // Each puff travels with the long waves (uGo.xy, m/s), so it stays with its crest, and shows only while that crest breaks. The wind (uGo.zw) then draws it out and lifts it.
    vertexShader: /* glsl */`${WAVES_GLSL}
      attribute vec4 a; uniform vec4 uGo; uniform vec2 uJ; uniform float uStorm; varying vec2 vU; varying vec3 vW; varying float vA,vS;
      void main(){ const float R=170.; float life=1.5+a.w*1.3, ph=uWaveTime/life+a.z*17., k=fract(ph), n=floor(ph); vec2 j=fract(vec2(a.x+n*.618,a.y+n*.414));
        vec2 p=mod(j*2.*R+uGo.xy*uWaveTime-cameraPosition.xz,2.*R)-R+cameraPosition.xz; vec3 d,nn; float J; skWaves(p,0.,d,nn,J);
        float br=smoothstep(uJ.x+uJ.y*.6,uJ.x-uJ.y*.9,J), age=k*life; vec2 w=normalize(uGo.zw); float s=(1.5+a.w*2.2)*(.6+1.5*k);
        vec3 c=vec3(p.x+d.x,d.y+.25+s*.25+age*(1.5-age*.55),p.y+d.z); c.xz+=(uGo.zw-uGo.xy)*age*.75; float dist=length(c-cameraPosition);
        vA=br*uStorm*smoothstep(0.,.12,k)*(1.-k)*smoothstep(7.,20.,dist)*smoothstep(R,R*.6,dist); vU=position.xy; vS=a.w*9.; vec3 e=normalize(c-cameraPosition), ax=normalize(vec3(w.x,-.10,w.y)); vec3 sd=normalize(cross(ax,e)+vec3(0.,1e-3,0.));
        vW=c+ax*position.x*s*2.3+sd*position.y*s*.62; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); if(vA<.004) gl_Position=vec4(2.,2.,2.,1.); }`,
    fragmentShader: /* glsl */`precision highp sampler3D; ${FOG_GLSL} uniform sampler3D uCloudNoise; varying vec2 vU; varying vec3 vW; varying float vA,vS;
      void main(){ float r=dot(vU,vU); if(r>1.) discard; vec4 n=texture(uCloudNoise,vec3(vU*vec2(.42,.17)+vS,vS)); float al=vA*(1.-r)*(1.-r)*smoothstep(.25,.72,n.g*.6+n.b*.4); vec3 v=normalize(vW-cameraPosition);
        vec3 col=skSky(vec3(0.,1.,0.))*1.3+skSky(normalize(vec3(-v.x,.15,-v.z)))*1.1+uKeyColor*.3+uBoltCol*.35; gl_FragColor=vec4(skFog(col,vW),al*.62); }` });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 5; mesh.visible = false; mesh.name = 'spindrift'; return { mesh, u, dispose() { g.dispose(); m.dispose(); } };
}

export function createSeaSpray(ctx) {
  const { waves, bus, env } = ctx, group = new THREE.Group(), pool = createSpray(ctx, ctx.quality === 'low' ? 320 : 900, 2.3), uStorm = { value: 0 }, drift = spindrift(ctx, uStorm); group.name = 'seaspray'; group.add(pool.mesh, drift.mesh); pool.mesh.visible = false;
  const v = new THREE.Vector3(), R = Math.random, rnd = (a, b) => a + (b - a) * R(); let key = null, front = null, cool = 2, last = 0, acc = 0, hit = 0, hitT = -1, wet = 0; const wind = { x: 0, z: 0 };
  function sea() { // direction and speed of the longest wave, wind speed, threshold for a breaking crest
    let b = waves.waves[0], s = 0; for (const w of waves.waves) { if (w.k * w.a * w.a > b.k * b.a * b.a && w.k < 0.09) b = w; s += (w.Q * w.k * w.a) ** 2 / 2; } s = Math.sqrt(s);
    const x = Math.sin(waves.windDir), z = -Math.cos(waves.windDir), c = b.om / b.k, U = 6 + 2.6 * waves.hs; drift.u.uGo.value.set(x * c, z * c, x * U, z * U); drift.u.uJ.value.set(1 - 1.45 * s, s); wind.x = x * U * 0.6; wind.z = z * U * 0.6;
  }
  const puff = (sub, x, y, z, vx, vy, vz, size, life, grow, st, op) => { v.set(x, y, z).applyMatrix4(sub.group.matrixWorld); const h = waves.heightAt(v.x, v.z); if (v.y < h - 0.1) v.y = h; pool.emit(v.x, v.y, v.z, vx, vy, vz, size, life, grow, st, op); };
  return {
    group, get wet() { return wet; },
    setNoise(u) { drift.mesh.material.uniforms.uCloudNoise = u; },
    reset() { front = null; cool = 2; last = 0; wet = 0; hitT = -1; },
    update(dt, world, sub, view) {
      if (waves.waves !== key) { key = waves.waves; sea(); }
      const rough = smoothstep(ROUGH - 0.4, ROUGH + 1, waves.hs), under = env.uniforms.uCamUnder.value > 0.5; uStorm.value = rough; drift.mesh.visible = rough > 0 && !under; wet = Math.max(0, wet - dt * 0.42); if (!(rough > 0) || !sub) { pool.mesh.visible = false; return; }
      const p = world.player, out = (p.depth || 0) < 1.5; if (out && dt > 0) step(dt, p, sub, view); else { front = null; last = 0; } pool.update(dt, wind.x, wind.z);
    },
    dispose() { pool.dispose(); drift.dispose(); group.removeFromParent(); },
  };
  function step(dt, p, sub, view) {
    const B = sub.anchors.bow.position, bz = B.z, by = B.y, tz = sub.anchors.bridgeEye.position.z - 1.7, ty = sub.anchors.bridgeEye.position.y, sp = p.speed || 0, sh = Math.sin(p.heading), ch = Math.cos(p.heading); cool -= dt;
    v.set(0, by, bz * 0.88).applyMatrix4(sub.group.matrixWorld); const over = waves.heightAt(v.x, v.z) - v.y, rise = clamp((over - last) / dt, -8, 8); last = over;
    if (!front && cool <= 0 && over > 0.05 && rise > 0.4 && sp > 0.8) { // the bow goes in
      const power = clamp(0.3 + over * 0.35 + rise * 0.12 + sp * 0.025); front = { z: bz * 0.92, power, t: 0 }; cool = 4.5; bus?.emit('bowSlam', { power, pos: { x: v.x, y: v.y, z: v.z } });
      for (let i = 0, n = 60 + 110 * power; i < n; i++) { const s = i & 1 ? 1 : -1, k = R() < 0.3 ? rnd(0.9, 1.3) : rnd(0.25, 0.9), o = s * rnd(1.5, 7) * (0.5 + power * 0.7), z = bz + 0.5 + R() * R() * 13, f = sp * 0.75 + rnd(-0.5, 2.5); puff(sub, s * rnd(0.2, 1.7), by - rnd(0, 0.7), z, sh * f + ch * o, (2.4 + 5.8 * power) * k, -ch * f + sh * o, rnd(0.5, 1.5), rnd(0.9, 1.9), rnd(1.8, 3.8), 0.13, rnd(0.45, 0.95)); }
    }
    if (front) { // the water runs aft over the deck, white in front
      const f = front, run = 6.5 + sp * 0.6; f.t += dt; f.z += run * dt; acc += dt * 170 * f.power;
      while (acc > 1) { acc--; const s = R() < 0.5 ? -1 : 1, y = by + (1.7 - by) * smoothstep(bz, bz * 0.45, f.z), a = -rnd(1.5, 4.5); puff(sub, s * rnd(0, 1.9), y + 0.15, f.z + rnd(-3.5, 0.6), sh * a + ch * s * rnd(0.2, 2.2), rnd(0.8, 2.8) * (0.5 + f.power), -ch * a + sh * s * rnd(0.2, 2.2), rnd(0.35, 0.8), rnd(0.5, 1), rnd(0.8, 1.7), 0.2, rnd(0.35, 0.7)); }
      if (f.z > tz) { // it breaks on the tower
        const P = f.power; hit = P; hitT = 0.28; for (let i = 0, n = 80 + 150 * P; i < n; i++) { const s = R() * 2 - 1, k = R(), a = -rnd(-0.5, 2.5) + sp * 0.6, o = s * rnd(1, 5.5); puff(sub, s * 1.6, 1.8 + k * (ty - 3), tz - rnd(0.1, 1.1), sh * a + ch * o, (3.4 + 6 * P) * rnd(0.4, 1.2), -ch * a + sh * o, rnd(0.45, 1.3), rnd(0.8, 1.7), rnd(1.6, 3.6), 0.15, rnd(0.45, 0.95)); }
        v.set(0, 3, tz).applyMatrix4(sub.group.matrixWorld); bus?.emit('greenWater', { power: P, pos: { x: v.x, y: v.y, z: v.z } }); front = null;
      }
    }
    if (hitT > 0 && (hitT -= dt) <= 0 && (view.mode === 'bridge' || view.mode === 'gun' || view.mode === 'flak')) { const rel = Math.cos(view.bearing - p.heading); wet = Math.max(wet, hit * (0.45 + 0.55 * smoothstep(-0.2, 0.8, rel))); } // the men turn their backs: less water in the eyes
  }
}
