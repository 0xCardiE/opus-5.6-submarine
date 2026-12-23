import * as THREE from 'three';
import { makeRng, TAU } from '../../core/math.js';

// ---------------------------------------------------------------- foam pattern (tileable, baked once on the CPU)
// R: lacy foam web, G: dense bubbles, B/A: two smooth fbm fields. R and G are histogram equalised, so `tex > 1 - coverage` covers exactly `coverage`.
export function makeFoamTexture(renderer, S = 512) {
  const r = makeRng(77);
  const worley = (cells) => {
    const px = new Float32Array(cells * cells), py = new Float32Array(cells * cells); for (let i = 0; i < px.length; i++) { px[i] = r(); py[i] = r(); }
    return (u, v, out) => {
      const x = u * cells, y = v * cells, ix = Math.floor(x), iy = Math.floor(y); let a = 9, b = 9;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const c = ((iy + j + cells) % cells) * cells + ((ix + i + cells) % cells), dx = ix + i + px[c] - x, dy = iy + j + py[c] - y, d = dx * dx + dy * dy;
        if (d < a) { b = a; a = d; } else if (d < b) b = d;
      }
      out[0] = Math.sqrt(a); out[1] = Math.sqrt(b); return out;
    };
  };
  const value = (cells) => {
    const g = new Float32Array(cells * cells); for (let i = 0; i < g.length; i++) g[i] = r();
    return (u, v) => {
      const x = u * cells, y = v * cells, ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
      const m = (i, j) => g[((j % cells) + cells) % cells * cells + ((i % cells) + cells) % cells];
      return (m(ix, iy) * (1 - fx) + m(ix + 1, iy) * fx) * (1 - fy) + (m(ix, iy + 1) * (1 - fx) + m(ix + 1, iy + 1) * fx) * fy;
    };
  };
  const fbm = (base, n) => { const o = Array.from({ length: n }, (_, i) => value(base << i)); return (u, v) => { let s = 0, a = 0.5, t = 0; for (const f of o) { s += a * f(u, v); t += a; a *= 0.55; } return s / t; }; };
  const w1 = worley(9), w2 = worley(21), w3 = worley(47), w4 = worley(90), n1 = fbm(4, 6), n2 = fbm(3, 5), wx = fbm(5, 4), wy = fbm(5, 4);
  const N = S * S, R = new Float32Array(N), Gc = new Float32Array(N), d = new Uint8Array(N * 4), o = [0, 0];
  for (let j = 0, k = 0; j < S; j++) for (let i = 0; i < S; i++, k++) {
    let u = i / S, v = j / S; const lo = n1(u, v); d[k * 4 + 2] = lo * 255; d[k * 4 + 3] = n2(u, v) * 255;
    const du = u + (wx(u, v) - 0.5) * 0.09 + 1, dv = v + (wy(u, v) - 0.5) * 0.09 + 1; u = du % 1; v = dv % 1;
    w1(u, v, o); const e1 = o[1] - o[0]; w2(u, v, o); const e2 = o[1] - o[0]; w3(u, v, o); const e3 = o[1] - o[0], c3 = o[0]; w4(u, v, o); const e4 = o[1] - o[0], c4 = o[0];
    R[k] = Math.exp(-e1 * 5) * 0.9 + Math.exp(-e2 * 5) * 0.65 + Math.exp(-e3 * 4) * 0.35 + (lo - 0.5) * 2.2 + (1 - c4) * 0.12;
    Gc[k] = (1 - c3) * 0.5 + (1 - c4) * 0.45 + Math.exp(-e4 * 4) * 0.25 + Math.exp(-e2 * 4) * 0.35 + (lo - 0.5) * 2.0;
  }
  for (const [src, ch] of [[R, 0], [Gc, 1]]) {
    const s = Float32Array.from(src).sort();
    for (let k = 0; k < N; k++) { let a = 0, b = N - 1; const x = src[k]; while (a < b) { const m = (a + b) >> 1; if (s[m] < x) a = m + 1; else b = m; } d[k * 4 + ch] = (a / N) * 255; }
  }
  const t = new THREE.DataTexture(d, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true; return t;
}

// ---------------------------------------------------------------- small-wave cascades
// Tessendorf-style sum of periodic, dispersive waves, evaluated directly (48 waves per texel, no FFT) into three tiling maps with mipmaps.
// Texel = (slope x, slope z, |slope|^2, height), slopes normalised to unit variance. The mip chain of the square gives the slope variance that a pixel
// cannot resolve, which becomes roughness (idea: Bruneton, Neyret, Holzschuch 2010, "geometry to BRDF").
export const TILES = [89, 21.7, 4.3];
const NW = 48;
export class Cascades {
  constructor(renderer, size = 256, maxAniso = 16) {
    this.r = renderer; this.t = 0;
    const aniso = Math.min(maxAniso, renderer.capabilities.getMaxAnisotropy());
    this.rt = TILES.map(() => new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, depthBuffer: false, anisotropy: aniso }));
    this.sets = null;
    this.mat = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, uniforms: { uW: { value: Array.from({ length: NW }, () => new THREE.Vector4()) }, uK: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: `varying vec2 vUv; uniform vec4 uW[${NW}]; uniform float uK;
      void main(){ vec2 s=vec2(0.); float h=0.;
        for(int i=0;i<${NW};i++){ vec4 w=uW[i]; float p=6.2831853*dot(w.xy,vUv)+w.z, c=cos(p), q=sin(p);
          s+=w.xy*w.w*(c+.55*(2.*c*c-1.)*0.5); h+=w.w*q; }      // second harmonic sharpens the crests
        gl_FragColor=vec4(s,dot(s,s),h*uK); }` });
    this.scene = new THREE.Scene(); this.cam = new THREE.Camera(); const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); m.frustumCulled = false; this.scene.add(m);
  }
  setWind(dir) { // dir: heading the wind blows TO
    // the finest ripples run slower than in nature: at true speed they swing four times a second and read as flicker
    const r = makeRng(4242); this.dir = dir;
    this.sets = TILES.map((T, c) => {
      const kLo = [2.2, 3, 3][c], kHi = [26, 30, 32][c], w = [], seen = new Set(); let guard = 0;
      while (w.length < NW && guard++ < 5000) {
        const k = kLo * Math.pow(kHi / kLo, (w.length + r()) / NW), sp = [0.75, 1.0, 1.35][c], th = dir + (r() + r() + r() - 1.5) * 1.3 * sp;
        const kx = Math.round(k * Math.sin(th)), kz = Math.round(-k * Math.cos(th)); if (!kx && !kz) continue; const id = kx + ',' + kz; if (seen.has(id)) continue; seen.add(id);
        const kk = Math.hypot(kx, kz), K = TAU * kk / T;
        w.push({ kx, kz, om: Math.sqrt(9.81 * K + 7.4e-5 * K * K * K) * [1, 0.85, 0.5][c], ph: r() * TAU, a: Math.pow(kk, -1.0 - 0.12) * r.range(0.6, 1.4) });
      }
      let v = 0; for (const x of w) v += x.a * x.a * (x.kx * x.kx + x.kz * x.kz) / 2 * 1.08; const s = 1 / Math.sqrt(v); for (const x of w) x.a *= s;
      return { w, K: T / TAU };
    });
  }
  render(t) {
    if (!this.sets) return;
    this.rt.forEach((rt, c) => {
      const { w, K } = this.sets[c], u = this.mat.uniforms; for (let i = 0; i < NW; i++) { const x = w[i % w.length]; u.uW.value[i].set(x.kx, x.kz, (x.ph - x.om * t) % TAU, i < w.length ? x.a : 0); } u.uK.value = K;
      this.mat.uniformsNeedUpdate = true; this.r.setRenderTarget(rt); this.r.render(this.scene, this.cam);
    });
  }
  dispose() { this.rt.forEach((x) => x.dispose()); this.mat.dispose(); }
}
