import * as THREE from 'three';
import { SKY_GLSL } from './skyglsl.js';
import { ENV_PRESETS } from './envpresets.js';
/** default of uUnderFog; the outside camera sets clearer water while it runs and puts this back */
export const UNDER_FOG = [0.16, 0.075, 0.06, 0];
const V = (x = 0, y = 0, z = 0) => ({ value: new THREE.Vector3(x, y, z) }), F = (v = 0) => ({ value: v });
export const dirFrom = (az, elev, out = new THREE.Vector3()) => out.set(Math.sin(az) * Math.cos(elev), Math.sin(elev), -Math.cos(az) * Math.cos(elev));
/** Shared lighting / fog uniforms. Every material uses the SAME uniform objects (never clone them). */
export class Env {
  constructor() {
    this.uniforms = {
      uTime: F(), uSunDir: V(0, 1, 0), uMoonDir: V(0, -1, 0),
      uKeyDir: V(0, 1, 0), uKeyColor: V(1, 1, 1),               // dominant light (sun OR moon), colour * intensity
      uZenith: V(), uHorizon: V(), uGlow: V(), uNight: F(), uAurora: F(), uFlash: F(), // uFlash: explosion/lightning ambient flash
      uCloudCover: F(), uFogDensity: F(0.0001), uRain: F(),
      uWaterDeep: V(), uWaterScatter: V(),
      uCamUnder: F(),                                            // 1 when the camera is below the sea surface
      uUnderFog: { value: new THREE.Vector4(...UNDER_FOG) },     // under water: extinction rgb (1/m), loss of light with depth (1/m)
      uBoomPos: V(), uBoomCol: V(),                              // under-water explosion: place, colour * strength (only the outside camera sees it)
      uDeckInv: { value: new THREE.Matrix4() }, uDeckBox: { value: new THREE.Vector4(1.25, -2.6, 6.3, 0) }, // world -> own boat; bridge inside the bulwark: half width, front, aft, 1 = the camera stands on the boat
      uFlareDir: V(), uFlareColor: V(), uFlarePos: V(),          // star shell / big fire point light for custom shaders
      uBoltDir: V(0, 1, 0), uBoltCol: V(), uBoltPos: V(),        // lightning: direction from the camera, colour * strength now (0 = dark), place of the flash in the cloud
    };
    this.exposure = 1; this.set('tropic');
  }
  set(name) {
    const p = typeof name === 'string' ? ENV_PRESETS[name] : name, u = this.uniforms;
    this.name = name; this.preset = p; this.exposure = p.exposure;
    dirFrom(p.sunAz, p.sunElev, u.uSunDir.value); dirFrom(p.moonAz, p.moonElev, u.uMoonDir.value);
    u.uKeyDir.value.copy(p.keyIsMoon ? u.uMoonDir.value : u.uSunDir.value);
    if (p.keyElev !== undefined) dirFrom(p.keyAz, p.keyElev, u.uKeyDir.value); // overcast night: soft light from above, no moon
    if (u.uKeyDir.value.y < 0.03) { u.uKeyDir.value.y = p.aurora ? 0.8 : 0.03; u.uKeyDir.value.normalize(); }
    u.uKeyColor.value.fromArray(p.keyColor).multiplyScalar(p.keyIntensity);
    u.uZenith.value.fromArray(p.zenith); u.uHorizon.value.fromArray(p.horizon); u.uGlow.value.fromArray(p.glow);
    u.uNight.value = p.night; u.uAurora.value = p.aurora; u.uCloudCover.value = p.cloudCover; u.uFogDensity.value = p.fogDensity; u.uRain.value = p.rain; u.uBoltCol.value.set(0, 0, 0);
    u.uWaterDeep.value.fromArray(p.waterDeep); u.uWaterScatter.value.fromArray(p.waterScatter);
  }
}
/** skFog(colour, worldPos): aerial perspective above water, murk below it. Uses built-in cameraPosition. */
export const FOG_GLSL = SKY_GLSL + /* glsl */`
#ifndef SK_FOG
#define SK_FOG
uniform float uFogDensity, uCamUnder; uniform vec3 uWaterDeep, uWaterScatter; uniform vec4 uUnderFog; uniform vec3 uBoomPos, uBoomCol;
float skDeep(float y){ return uUnderFog.w>0.?.07+.93*exp(uUnderFog.w*min(y,0.)):1.; }   // light left at height y (negative = below the sea)
vec3 skMurk(vec3 dir){ vec3 c=mix(uWaterDeep,uWaterScatter,clamp(.45+dir.y*.7,0.,1.)); if(uUnderFog.w>0.) c=mix(c,dot(c,vec3(.25,.45,.3))*vec3(.16,1.15,1.5),.55)*(.55+.9*smoothstep(-.7,.9,dir.y)); // blue-green, brighter towards the surface
  return c*skDeep(cameraPosition.y+dir.y*30.); }
// light of an under-water explosion: scattered towards the eye along a view ray (closed form of 1/r^2), and falling on a surface
vec3 skBoomRay(vec3 dir, float far){ if(uBoomCol.g<=0.) return vec3(0.); vec3 c=uBoomPos-cameraPosition; float b=dot(c,dir), h=sqrt(max(dot(c,c)-b*b,0.)+2.); return uBoomCol*(atan((far-b)/h)+atan(b/h))/h*exp(-h*.045)*exp(-uUnderFog.rgb*1.3*length(c)); }
vec3 skBoomLit(vec3 p, vec3 n){ if(uBoomCol.g<=0.) return vec3(0.); vec3 l=uBoomPos-p; float d=length(l); l/=d; return uBoomCol*(max(dot(l,n)*.85+.15,0.)+.05)*4200./(d*d+60.)*exp(-uUnderFog.rgb*d*1.2); }
vec3 skFog(vec3 col, vec3 wp){
  vec3 v=wp-cameraPosition; float d=length(v); vec3 dir=v/max(d,1e-3);
  if(uCamUnder>.5){
    return mix(skMurk(dir),col*mix(1.,skDeep(wp.y),.8),exp(-uUnderFog.rgb*d))+skBoomRay(dir,d);
  }
  float hav=max(0.,(wp.y+cameraPosition.y)*.5);
  float a=1.-exp(-d*uFogDensity*exp(-hav/140.)); a*=a*.35+.65;
  dir=normalize(vec3(dir.x,max(dir.y,.015),dir.z)); vec3 s=skSky(dir); if(uBoltCol.g>0.) s-=skBolt(dir)*(1.-smoothstep(0.,1.15,d/max(length(uBoltPos-cameraPosition),900.)));   // the haze before the flash stays darker: ships stand black against the light
  return mix(col, s, clamp(a,0.,1.));
}
#endif
`;
/** Patch any built-in three material (Standard/Lambert/Basic/...) so it uses skFog.
 *  opts.vertexHead/fragmentHead: extra GLSL declarations; opts.onShader(shader): further string edits; opts.key: unique cache key if onShader is used.
 *  In the fragment shader `vSkW` is the world position. */
export function applyEnv(material, env, opts = {}) {
  material.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, env.uniforms, opts.uniforms || {});
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vSkW;\n${opts.vertexHead || ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 skw=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          skw=instanceMatrix*skw;
        #endif
        vSkW=(modelMatrix*skw).xyz; }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vSkW;\n${FOG_GLSL}\n${opts.fragmentHead || ''}`)
      .replace('#include <fog_fragment>', opts.noFog ? '' : 'gl_FragColor.rgb=skFog(gl_FragColor.rgb,vSkW);');
    opts.onShader?.(sh);
  };
  material.customProgramCacheKey = () => 'sk' + (opts.key || '') + (opts.noFog ? 'n' : '');
  return material;
}
