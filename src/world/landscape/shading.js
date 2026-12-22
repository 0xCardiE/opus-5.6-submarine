// Shared GLSL and noise texture for the land, buildings and floating objects.
import * as THREE from 'three';
import { FOG_GLSL } from '../../core/env.js';
import { WAVES_GLSL } from '../../core/waves.js';

let tex = null;
/** tileable 256^2 noise, r: soft fbm, g: fine fbm, b: ridged cracks, a: grain (mip-mapped, so far detail fades by itself) */
export function noiseTexture() {
  if (tex) return tex;
  const N = 256, d = new Uint8Array(N * N * 4), H = (x, y, s) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const vn = (x, y, per, s) => { const ix = Math.floor(x), iy = Math.floor(y), a = x - ix, b = y - iy, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), X = ix % per, Y = iy % per, X1 = (ix + 1) % per, Y1 = (iy + 1) % per, p = H(X, Y, s), q = H(X1, Y, s), r = H(X, Y1, s), t = H(X1, Y1, s); return p + (q - p) * u + (r - p) * v + (p - q - r + t) * u * v; };
  const fb = (x, y, p0, oct, s, ridge) => { let v = 0, a = 0.5, n = 0; for (let i = 0; i < oct; i++) { let q = vn(x * p0, y * p0, p0, s + i); if (ridge) q = 1 - Math.abs(q * 2 - 1); v += a * q; n += a; a *= 0.5; p0 *= 2; } return v / n; };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = i / N, y = j / N, k = (j * N + i) * 4; const c = (v) => Math.max(0, Math.min(255, v * 255)); d[k] = c((fb(x, y, 4, 5, 1) - 0.5) * 1.6 + 0.5); d[k + 1] = c((fb(x, y, 16, 4, 11) - 0.5) * 1.7 + 0.5); d[k + 2] = c(Math.pow(fb(x, y, 6, 5, 21, true), 1.6)); d[k + 3] = c(vn(x * 128, y * 128, 128, 31)); }
  tex = new THREE.DataTexture(d, N, N); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.anisotropy = 4; tex.generateMipmaps = true; tex.needsUpdate = true; return tex;
}
export const HEAD = FOG_GLSL + /* glsl */`
uniform sampler2D uNoise; uniform vec3 uFlarePos,uFlareColor; uniform float uTime,uRain;
// two-plane projection after Inigo Quilez, https://iquilezles.org/articles/biplanar/
vec4 biplanar(vec3 p, vec3 n, float k){
  vec3 dx=dFdx(p), dy=dFdy(p); n=abs(n);
  ivec3 ma=(n.x>n.y&&n.x>n.z)?ivec3(0,1,2):(n.y>n.z)?ivec3(1,2,0):ivec3(2,0,1);
  ivec3 mi=(n.x<n.y&&n.x<n.z)?ivec3(0,1,2):(n.y<n.z)?ivec3(1,2,0):ivec3(2,0,1);
  ivec3 me=ivec3(3)-mi-ma;
  vec4 a=textureGrad(uNoise,vec2(p[ma.y],p[ma.z]),vec2(dx[ma.y],dx[ma.z]),vec2(dy[ma.y],dy[ma.z]));
  vec4 b=textureGrad(uNoise,vec2(p[me.y],p[me.z]),vec2(dx[me.y],dx[me.z]),vec2(dy[me.y],dy[me.z]));
  vec2 w=pow(clamp((vec2(n[ma.x],n[me.x])-.5773)/(1.-.5773),0.,1.),vec2(k/8.));
  return (a*w.x+b*w.y)/max(w.x+w.y,1e-4);
}
vec3 bumped(vec3 p, vec3 n, float h){ // normal from a height value through screen derivatives
  vec3 dx=dFdx(p), dy=dFdy(p), r1=cross(dy,n), r2=cross(n,dx); float det=dot(dx,r1);
  vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2); return normalize(max(abs(det),1e-9)*n-g);
}
// same energy scale as three's Lambert under the game's sun + sky lights
vec3 skLit(vec3 alb, vec3 n, vec3 p, float sh, float ao, float wet){
  float up=n.y*.5+.5; vec3 v=normalize(cameraPosition-p);
  vec3 amb=mix(uWaterDeep+uWaterScatter*.5+uHorizon*.12, mix(uHorizon,uZenith,.35+.4*n.y)+uGlow*.12, up)*ao;
  amb+=uFlash*vec3(.5,.55,.7)*ao;
  if(uAurora>.5) amb+=vec3(.02,.038,.034)*(.4+.6*up)*ao;
  vec3 c=alb*(uKeyColor*max(dot(n,uKeyDir),0.)*sh*.3183+amb*.9);
  vec3 h=normalize(v+uKeyDir); float nh=clamp(dot(n,h),0.,1.);
  c+=uKeyColor*sh*wet*(pow(nh,60.)*.35+pow(nh,12.)*.03);
  float fr=pow(clamp(1.-dot(n,v),0.,1.),5.); c+=wet*fr*.35*mix(uHorizon,uZenith,.3);
  vec3 f=uFlarePos-p; float d2=dot(f,f); float nl=max(dot(n,f*inversesqrt(d2+1.)),0.);
  c+=alb*uFlareColor*(nl*.9+.1*ao)*170000./(d2+17000.)*.3183*exp(-sqrt(d2)*uFogDensity);
  return c;
}
`;
export const VERT_WAVES = WAVES_GLSL;
export const envUniforms = (ctx, extra) => ({ ...ctx.env.uniforms, uNoise: { value: noiseTexture() }, ...extra });
