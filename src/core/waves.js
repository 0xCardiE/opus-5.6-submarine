import * as THREE from 'three';
import { makeRng, TAU } from './math.js';
export const NUM_WAVES = 12;
const G = 9.81;
/** Sum of Gerstner waves. The SAME waves run on the GPU (WAVES_GLSL) and the CPU (heightAt), so ships sit in the visible sea. */
export class WaveField {
  constructor() {
    this.waves = [];
    this.time = 0;
    this.uniforms = {
      uWaveA: { value: Array.from({ length: NUM_WAVES }, () => new THREE.Vector4()) }, // dirX, dirZ, k, amplitude
      uWaveB: { value: Array.from({ length: NUM_WAVES }, () => new THREE.Vector4()) }, // omega, phase, Q (horizontal sharpness), 0
      uWaveTime: { value: 0 },
      uWaveHs: { value: 1 },
    };
    this.setSea({});
  }
  /** windFrom: bearing the wind blows FROM (rad). hs: significant wave height (m). peak: dominant wavelength (m). chop 0..1 */
  setSea({ windFrom = 0.8, hs = 1.0, peak = 70, chop = 0.7, seed = 7 }) {
    const r = makeRng(seed), dir0 = windFrom + Math.PI;
    this.windDir = dir0; this.hs = hs;
    const w = [];
    for (let i = 0; i < NUM_WAVES; i++) {
      const f = i / (NUM_WAVES - 1);
      const L = peak * Math.pow(0.05, f) * 1.25 * r.range(0.9, 1.1);
      const spread = (0.15 + 0.75 * f) * r.range(-1, 1);
      const h = dir0 + spread, k = TAU / L;
      w.push({ dx: Math.sin(h), dz: -Math.cos(h), k, L, a: Math.pow(L / peak, 1.05) * r.range(0.75, 1.15), om: Math.sqrt(G * k), ph: r.range(0, TAU) });
    }
    const e = Math.sqrt(w.reduce((s, x) => s + x.a * x.a / 2, 0)), scale = hs / (4 * e);
    let steep = 0; for (const x of w) { x.a *= scale; steep += x.k * x.a; }
    const Q = Math.min(1, 0.85 / Math.max(1e-4, steep)) * chop;
    w.forEach((x, i) => { x.Q = Q; this.uniforms.uWaveA.value[i].set(x.dx, x.dz, x.k, x.a); this.uniforms.uWaveB.value[i].set(x.om, x.ph, Q, 0); });
    this.waves = w; this.uniforms.uWaveHs.value = hs;
  }
  update(t) { this.time = t; this.uniforms.uWaveTime.value = t; }
  /** displacement of the undisturbed point (px,pz) */
  _disp(px, pz, t, out) {
    let x = 0, y = 0, z = 0;
    for (const w of this.waves) {
      const p = w.k * (w.dx * px + w.dz * pz) - w.om * t + w.ph, c = Math.cos(p);
      x += w.Q * w.a * w.dx * c; z += w.Q * w.a * w.dz * c; y += w.a * Math.sin(p);
    }
    out.x = x; out.y = y; out.z = z; return out;
  }
  /** true surface height at world x,z */
  heightAt(x, z, t = this.time) {
    const d = this._d || (this._d = {}); let px = x, pz = z;
    for (let i = 0; i < 3; i++) { this._disp(px, pz, t, d); px = x - d.x; pz = z - d.z; }
    return this._disp(px, pz, t, d).y;
  }
  /** Buoyancy pose for a hull: long hulls average the sea out. returns {y, pitch (bow up +), roll (starboard down +)} */
  hullPose(x, z, heading, length, beam, t = this.time) {
    const s = Math.sin(heading), c = Math.cos(heading), l = length * 0.36, b = Math.max(beam * 0.5, 3);
    const H = (r, f) => this.heightAt(x + r * c + f * s, z + r * s - f * c, t);
    const bow = H(0, l), mid = H(0, 0), stern = H(0, -l), st = H(b, 0), pt = H(-b, 0);
    const damp = Math.min(1, 60 / length);
    return { y: (bow + 2 * mid + stern) / 4 * Math.min(1, 80 / length), pitch: Math.atan2(bow - stern, 2 * l) * 0.8, roll: Math.atan2(pt - st, 2 * b) * 0.45 * damp };
  }
}
export const WAVES_GLSL = /* glsl */`
#ifndef SK_WAVES
#define SK_WAVES
uniform vec4 uWaveA[${NUM_WAVES}];
uniform vec4 uWaveB[${NUM_WAVES}];
uniform float uWaveTime;
uniform float uWaveHs;
// p = undisturbed xz. lodLen: waves shorter than this (m) are faded out. disp = xyz offset, n = normal, jac = <0..1.., small/negative = breaking crest
void skWaves(vec2 p, float lodLen, out vec3 disp, out vec3 n, out float jac){
  disp = vec3(0.); vec3 nn = vec3(0.,1.,0.); float jxx=1., jzz=1., jxz=0.;
  for(int i=0;i<${NUM_WAVES};i++){
    vec4 A=uWaveA[i]; vec4 B=uWaveB[i];
    float L=6.2831853/A.z; float f=lodLen<=0.?1.:smoothstep(lodLen,lodLen*2.,L); if(f<=0.) continue;
    float a=A.w*f, ph=A.z*dot(A.xy,p)-B.x*uWaveTime+B.y, s=sin(ph), c=cos(ph), ka=A.z*a;
    disp+=vec3(B.z*a*A.x*c, a*s, B.z*a*A.y*c);
    nn.x-=A.x*ka*c; nn.z-=A.y*ka*c; nn.y-=B.z*ka*s;
    jxx-=B.z*ka*A.x*A.x*s; jzz-=B.z*ka*A.y*A.y*s; jxz-=B.z*ka*A.x*A.y*s;
  }
  n=normalize(nn); jac=jxx*jzz-jxz*jxz;
}
#endif
`;
