import * as THREE from 'three';
import { makeRng } from '../../core/math.js';
import { strokeLight } from '../../sim/storm.js';
// One flash of lightning: a branched channel far away (or only a glow inside the clouds), and the light that it throws on everything.
// The sim decides when and where (event `lightning`). Here the strokes run on real time, so fast time in the game never makes a strobe.
const MAX = 300, PEAK = 0.25, UP = new THREE.Vector3(0, 1, 0);
const TINT = [0.66, 0.76, 1.0];

export function createLightning(ctx) {
  const g = new THREE.InstancedBufferGeometry(), A = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage), B = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('iA', A); g.setAttribute('iB', B); g.instanceCount = 0;
  const u = { uLit: { value: 0 }, uRes: { value: new THREE.Vector2(1280, 720) }, uTop: { value: 600 } };
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { ...ctx.env.uniforms, ...u },
    vertexShader: /* glsl */`attribute vec4 iA,iB; uniform vec2 uRes; uniform float uTop; varying float vX,vB,vW; // a piece of the channel from iA to iB (w = width in m, brightness), turned to the eye
      void main(){ vec4 a=projectionMatrix*viewMatrix*vec4(iA.xyz,1.), b=projectionMatrix*viewMatrix*vec4(iB.xyz,1.); if(a.w<1.||b.w<1.){ gl_Position=vec4(2.,2.,2.,1.); return; }
        vec2 pa=a.xy/a.w*uRes*.5, pb=b.xy/b.w*uRes*.5, d=pb-pa; float l=length(d); d=l>1e-3?d/l:vec2(0.,1.); vec2 n=vec2(-d.y,d.x);
        vec4 c=position.y<.5?a:b; vec3 w=position.y<.5?iA.xyz:iB.xyz; float core=max(.75,iA.w*projectionMatrix[1][1]*uRes.y*.5/c.w); vW=core*3.; vX=position.x;
        vec2 p=(position.y<.5?pa-d*.6:pb+d*.6)+n*position.x*vW; gl_Position=vec4(p/(uRes*.5)*c.w,c.z,c.w); vB=iB.w*smoothstep(uTop*1.02,uTop*.55,w.y); }`,
    fragmentShader: /* glsl */`uniform float uLit,uCamUnder; varying float vX,vB,vW; void main(){ float x=abs(vX)*3.; float c=exp(-x*x*1.6)+.05*exp(-x*1.2)*(1.-abs(vX)); gl_FragColor=vec4(vec3(.80,.88,1.)*c*vB*uLit*(1.-uCamUnder),1.); }` });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 34; mesh.visible = false; mesh.name = 'lightning';
  const eu = ctx.env.uniforms, P = Array.from({ length: 65 }, () => new THREE.Vector3()), dir = new THREE.Vector3(), far = new THREE.Vector3(), size = new THREE.Vector2(), log = [-9, -9, -9];
  let n = 0, cur = null;
  const seg = (a, b, w, k) => { if (n >= MAX) return; A.setXYZW(n, a.x, a.y, a.z, w); B.setXYZW(n, b.x, b.y, b.z, k); n++; };
  /** a crooked path between two points: each half of the line is bent again and again */
  function crook(pts, i, j, amp, r) { if (j - i < 2) return; const k = (i + j) >> 1, a = pts[i], b = pts[j]; pts[k].set((a.x + b.x) / 2 + r.range(-1, 1) * amp, (a.y + b.y) / 2 + r.range(-0.35, 0.35) * amp, (a.z + b.z) / 2 + r.range(-1, 1) * amp); crook(pts, i, k, amp * 0.54, r); crook(pts, k, j, amp * 0.54, r); }
  function branch(from, len, w, k, r, depth) { // side branches point down and away, and lose light on the way
    const N = depth ? 8 : 16, q = Array.from({ length: N + 1 }, () => new THREE.Vector3()), a = r.range(0, 6.283), out = r.range(0.45, 1.1); q[0].copy(from); q[N].set(from.x + Math.sin(a) * len * out, Math.max(25, from.y - len * r.range(0.5, 0.9)), from.z + Math.cos(a) * len * out); crook(q, 0, N, len * 0.17, r);
    for (let i = 0; i < N; i++) seg(q[i], q[i + 1], w * (1 - 0.7 * i / N), k * (1 - 0.85 * i / N)); if (!depth) for (let i = 0; i < 2; i++) if (r() < 0.7) branch(q[3 + Math.floor(r() * (N - 6))], len * r.range(0.3, 0.5), w * 0.6, k * 0.5, r, 1);
  }
  function build(e, base) {
    const r = makeRng(e.seed), top = base * r.range(0.96, 1.12); n = 0; u.uTop.value = top; P[0].set(e.x + r.range(-1, 1) * top * 0.55, top, e.z + r.range(-1, 1) * top * 0.55); P[64].set(e.x, -2, e.z); crook(P, 0, 64, top * 0.17, r);
    for (let i = 0; i < 64; i++) seg(P[i], P[i + 1], 1.5, 1); for (let i = 0, k = 4 + Math.floor(r() * 4); i < k; i++) branch(P[6 + Math.floor(r() * 40)], top * r.range(0.22, 0.55), 0.9, r.range(0.2, 0.55), r, 0);
    g.instanceCount = n; A.needsUpdate = B.needsUpdate = true;
  }
  return {
    mesh, light: 0, dir, fast: false, // fast: game time runs faster than the clock get active() { return !!cur; },
    strike(e, base) {
      const now = eu.uTime.value, st = []; if (this.fast && now - log[2] < 3) return; for (const s of e.strokes || [{ t: 0, a: 1 }]) { const t = now + s.t; if (t - log[0] < 1 || this.fast && st.length) continue; log.shift(); log.push(t); st.push({ t: s.t, a: s.a }); } if (!st.length) return; // three strokes in one second at most
      base = Math.max(base * 1.25, 1050); cur = { t: now, st, power: e.power ?? 1, sheet: !!e.sheet, dist: e.dist, x: e.x, z: e.z, y: base * (e.sheet ? 1.15 : 0.95) }; eu.uBoltPos.value.set(e.x, cur.y, e.z); if (!cur.sheet) build(e, base);
    },
    update(cam) {
      if (!cur) { if (this.light) { this.light = 0; eu.uBoltCol.value.set(0, 0, 0); mesh.visible = false; } return; }
      const q = eu.uTime.value - cur.t, L = strokeLight(cur.st, q) * cur.power; if (q > 3) { cur = null; return; }
      far.set(cur.x, 0, cur.z).sub(cam); far.y = 0; const d = Math.max(200, far.length()); dir.copy(far).normalize().addScaledVector(UP, Math.max(0.16, cur.y * 0.8 / d)).normalize(); eu.uBoltDir.value.copy(dir);
      this.light = L; eu.uBoltCol.value.set(TINT[0], TINT[1], TINT[2]).multiplyScalar(L * PEAK); mesh.visible = !cur.sheet && L > 0.01; u.uLit.value = L * 16 * Math.exp(-d / 11000); ctx.renderer.getDrawingBufferSize(size); u.uRes.value.copy(size);
    },
    clear() { cur = null; this.light = 0; eu.uBoltCol.value.set(0, 0, 0); mesh.visible = false; }, dispose() { g.dispose(); m.dispose(); },
  };
}
