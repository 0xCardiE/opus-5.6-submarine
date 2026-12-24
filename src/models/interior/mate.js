// The machinist's mate: a man with joints. He stands at the starboard valves, takes cover when charges fall, walks to a burst pipe and closes it.
// Body as a signed distance field (crew.js), bound to 11 bones; arms and legs follow two-bone inverse kinematics (law of cosines).
import * as THREE from 'three';
import { clamp, damp, lerp, smoothstep, wrapPi } from '../../core/math.js';
import { mesh, cone, ell, slab, head, wr, SK, HAIR, NAVY, TROU, BOOT, GREY } from './crew.js';
import { Builder, T, M4 } from './geom.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), HIP = 0.93, SHY = 1.415, SHX = 0.205, UA = 0.30, FA = 0.275, HAND = 0.085, THX = 0.095, TH = 0.43, SHN = 0.41, REACH = UA + FA + HAND - 0.01;
const HOME = [1.06, 0.55, Math.PI / 2]; // x, z, heading (looks to starboard)
/** where he stands for each pipe (x, z): free floor, away from the scope and the stools */
const STAND = { main: [0.66, -0.12], port: [-0.52, -0.22], trim: [0.80, -0.98], blow: [0.56, -1.42], gauge: [0.26, -2.42], bank: [1.02, -1.30] };
const VIA = [0.46, -0.10]; // the aisle: every way goes through it
const bindDir = { u: V(0.42, -0.905, 0.06).normalize(), f: V(0.34, -0.935, -0.10).normalize() };
/** frame with -Y along the bone and +Z near the hint */
const _x = V(), _y = V(), _z = V(); const frame = (m, d, hint, p) => { _y.copy(d).negate().normalize(); _z.copy(hint).addScaledVector(_y, -hint.dot(_y)); if (_z.lengthSq() < 1e-6) _z.set(0.01, 0, 1).addScaledVector(_y, -_y.z); _z.normalize(); _x.crossVectors(_y, _z); return m.makeBasis(_x, _y, _z).setPosition(p); };
const BACKW = V(0, 0, 1), FORE = V(0, 0, -1);

function body() {
  const P = [], M = [NAVY, TROU, GREY, SK, BOOT], add = (b, ...p) => { for (const q of p) { q.b = b; P.push(q); } };
  add(0, ell([0, 0.94, 0], [0.165, 0.125, 0.125], 1, 0.05), slab([0, 0.985, 0], 0.158, 0.016, 4, 0.01));
  add(1, cone([0, 1.04, 0], [0, 1.30, -0.005], 0.146, 0.160, 0, 0.08), ell([0, 1.32, 0.01], [0.202, 0.165, 0.125], 0, 0.06), cone([-0.17, 1.415, 0.01], [0.17, 1.415, 0.01], 0.072, 0.072, 0, 0.05), cone([0, 1.44, 0.012], [0, 1.535, 0], 0.086, 0.066, 2, 0.02));
  const bind = [];
  for (const s of [-1, 1]) {
    const sh = V(s * SHX, SHY, 0.005), u = bindDir.u.clone(), f = bindDir.f.clone(); u.x *= s; f.x *= s; const el = sh.clone().addScaledVector(u, UA), wr_ = el.clone().addScaledVector(f, FA), ha = wr_.clone().addScaledVector(f, 0.055), o = s < 0 ? 3 : 5;
    add(o, cone(sh.toArray(), el.toArray(), 0.068, 0.052, 0, 0.03)); add(o + 1, cone(el.toArray(), wr_.toArray(), 0.052, 0.036, 0, 0.02), ell(ha.toArray(), [0.036, 0.055, 0.044], 3, 0.012)); const hint = V(s * 0.75, 0, 0.45); bind[o] = [sh, u, hint]; bind[o + 1] = [el, f, hint];
    const h = V(s * THX, 0.90, 0), k = V(s * (THX + 0.018), 0.90 - TH, -0.012), a = V(s * (THX + 0.028), 0.90 - TH - SHN + 0.02, 0.012), l = s < 0 ? 7 : 9;
    add(l, cone(h.toArray(), k.toArray(), 0.092, 0.067, 1, 0.03)); add(l + 1, cone(k.toArray(), a.toArray(), 0.065, 0.054, 1, 0.02), ell([a.x + s * 0.008, 0.045, a.z - 0.055], [0.050, 0.048, 0.130], 4, 0.02)); bind[l] = [h, k.clone().sub(h).normalize(), FORE]; bind[l + 1] = [k, a.clone().sub(k).normalize(), FORE];
  }
  bind[0] = [V(0, HIP, 0), V(0, -1, 0), BACKW]; bind[1] = [V(0, 1.02, 0), V(0, -1, 0), BACKW]; bind[2] = [V(0, 1.55, 0), V(0, -1, 0), BACKW];
  const g = mesh(P, M, 0.026, wr(0.005)), p = g.attributes.position.array, n = p.length / 3, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), d = new Float32Array(11);
  for (let i = 0; i < n; i++) { d.fill(9); for (const q of P) d[q.b] = Math.min(d[q.b], q.d(p[i * 3], p[i * 3 + 1], p[i * 3 + 2])); const m = Math.min(...d), w = [...d].map((e, b) => [Math.exp(-(e - m) / 0.016), b]).sort((a, b) => b[0] - a[0]).slice(0, 4), s = w.reduce((a, b) => a + b[0], 0); w.forEach(([e, b], j) => { si[i * 4 + j] = b; sw[i * 4 + j] = e / s; }); }
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4)); return { g, bind };
}
/** torch (lens along -Y) and wrench (jaw along -Y), grip at the origin */
export function torchGeometry() { const b = new Builder(); b.set({ c: [0.05, 0.05, 0.045], r: 0.4, m: 0.6, w: 0.4 }).lathe(M4(), [[0, 0.085], [0.017, 0.082], [0.018, 0.0], [0.018, -0.06], [0.029, -0.085], [0.030, -0.108], [0.026, -0.108]], 14); b.set({ c: [1, 1, 1], t: T.LAMP, em: 5 }).lathe(M4(), [[0.026, -0.104], [0, -0.103]], 14); return b.geometry(); }
function wrenchGeometry() { const b = new Builder(); b.set({ c: [0.42, 0.40, 0.37], r: 0.35, m: 1, w: 0.5, t: T.METAL }).box(M4(0, -0.10, 0), 0.020, 0.30, 0.010, 0.003); b.box(M4(0, -0.262, 0), 0.055, 0.045, 0.016, 0.005); b.box(M4(-0.021, -0.292, 0), 0.014, 0.035, 0.016, 0.003); b.box(M4(0.021, -0.292, 0), 0.014, 0.035, 0.016, 0.003); return b.geometry(); }

export function createMate(mat, matSkin) {
  const { g, bind } = body(), bones = [], inv = []; for (let i = 0; i < 11; i++) { const b = new THREE.Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; bones.push(b); inv.push(frame(new THREE.Matrix4(), bind[i][1], bind[i][2], bind[i][0]).invert()); }
  const man = new THREE.SkinnedMesh(g, matSkin); man.bind(new THREE.Skeleton(bones, inv), new THREE.Matrix4()); const hd = new THREE.Mesh(mesh(head('knit', false), [SK, HAIR, GREY, BOOT], 0.0105), mat), tool = new THREE.Mesh(wrenchGeometry(), mat), group = new THREE.Group(); hd.matrixAutoUpdate = tool.matrixAutoUpdate = false;
  for (const o of [man, hd, tool]) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; group.add(o); }
  const S = { x: HOME[0], z: HOME[1], a: HOME[2], v: 0, ph: 0, gait: 0, crouch: 0, up: 0, lean: 0, work: 0, ly: 0, lp: 0, t: 0, key: null, via: false }, hands = [V(), V()], want = [V(), V()], T3 = V(), root = new THREE.Matrix4(), chest = new THREE.Matrix4(), R = new THREE.Matrix4(), A = V(), B = V(), C = V(), D = V(), H = V(), E = V(), q = V(); let first = true;
  const n1 = (x) => Math.sin(x) * 0.6 + Math.sin(x * 2.17 + 1.3) * 0.3 + Math.sin(x * 4.3 + 2.1) * 0.1;
  /** two bones from s to the target; pole = side to which the joint bends */
  const ik = (i, s, target, la, lb, pole, ext) => { D.subVectors(target, s); let l = D.length(); D.divideScalar(l || 1); l = clamp(l, 0.12, la + lb + ext - 0.004); const lb2 = lb + ext, c = clamp((la * la + l * l - lb2 * lb2) / (2 * la * l), -1, 1), si = Math.sqrt(1 - c * c); q.copy(pole).addScaledVector(D, -pole.dot(D)).normalize(); E.copy(s).addScaledVector(D, la * c).addScaledVector(q, la * si); C.copy(s).addScaledVector(D, l);
    A.subVectors(E, s); frame(bones[i].matrixWorld, A, q, s); B.subVectors(C, E); frame(bones[i + 1].matrixWorld, B, q, E); return C; };
  const pole = V(), hip = V(), foot = V();
  return { group, man, hands, state: S, STAND,
    /** o: { leak (site with x,y,z,d and fix), busy (works now), silent, cover 0..1 (charges fall), look: [yaw, pitch] in the room or null, torch 0..1, roll, pitch } */
    update(dt, t, o) {
      const leak = o.leak, key = leak ? leak.key : null; S.t += dt; if (key !== S.key) { S.key = key; S.t = 0; const g = leak ? STAND[key] : HOME; S.via = Math.hypot(g[0] - S.x, g[1] - S.z) > 0.7 && (S.z > 0.1 || g[1] > 0.1 || S.x * g[0] < 0); }
      // --- the way: home <-> aisle <-> pipe
      const st = leak ? STAND[leak.key] : HOME, dHome = Math.hypot(S.x - HOME[0], S.z - HOME[1]); let gx = st[0], gz = st[1]; const direct = Math.hypot(gx - S.x, gz - S.z), far = Math.hypot(VIA[0] - S.x, VIA[1] - S.z); if (S.via && far < 0.2) S.via = false; if (S.via) { gx = VIA[0]; gz = VIA[1]; }
      const dx = gx - S.x, dz = gz - S.z, dist = Math.hypot(dx, dz), hold = o.cover > 0.35 ? 0 : 1, vmax = (leak ? 1.75 : 1.0) * hold, vw = dist > 0.03 ? Math.min(vmax, dist * 4) : 0; S.v = damp(S.v, vw, 7, dt); if (dist > 1e-3) { const s = Math.min(dist, S.v * dt); S.x += dx / dist * s; S.z += dz / dist * s; S.ph += s / 1.12; }
      const moving = S.v > 0.18 && dist > 0.06, face = moving ? Math.atan2(dx, -dz) : leak ? Math.atan2(leak.x - S.x, -(leak.z - S.z)) : HOME[2]; S.a += wrapPi(face - S.a) * (1 - Math.exp(-dt * (moving ? 8 : 5))); S.gait = damp(S.gait, moving ? clamp(S.v / 1.2, 0.35, 1) : 0, 9, dt);
      const there = leak && direct < 0.12 ? 1 : 0, high = leak ? smoothstep(1.7, 2.25, leak.y) : 0; S.work = damp(S.work, there && o.cover < 0.4 ? 1 : 0, 5, dt); S.crouch = damp(S.crouch, o.cover, o.cover > S.crouch ? 11 : 2.2, dt); S.up = damp(S.up, S.work * high, 4, dt);
      const sn = Math.sin(S.a), cs = Math.cos(S.a), beat = o.silent ? 2.3 : 1.25, w = S.work * (o.busy ? 1 : 0.25), sw = Math.sin(t * 6.283 / beat), push = w * (o.silent ? smoothstep(-1, 1, sw) : Math.pow(0.5 + 0.5 * sw, 0.45));
      // --- trunk. heading a: 0 looks forward (-z), positive to starboard
      const step = Math.sin(S.ph * 12.566) * 0.018 * S.gait, hy = HIP - 0.012 + S.up * 0.045 - S.crouch * 0.15 - S.gait * 0.03 + step + n1(t * 0.9) * 0.003; S.lean = damp(S.lean, 0.03 + S.gait * 0.13 + S.crouch * 0.42 - S.up * 0.10 + push * 0.02, 8, dt);
      root.makeRotationY(-S.a).setPosition(S.x, 0, S.z); bones[0].matrixWorld.copy(root).multiply(R.makeRotationX(-S.lean * 0.3)); bones[0].matrixWorld.setPosition(S.x, hy, S.z);
      R.makeRotationFromEuler(new_(-S.lean, Math.sin(S.ph * 6.283) * 0.10 * S.gait + w * 0.10 * sw * (o.silent ? 0.5 : 1), o.roll * 0.5)); chest.copy(root).multiply(R); A.set(0, 0.09, 0).applyMatrix4(bones[0].matrixWorld); bones[1].matrixWorld.copy(chest).setPosition(A);
      const sc = (x, y, z, out) => out.set(x, y - 1.02, z).applyMatrix4(bones[1].matrixWorld); // a point of the chest at rest -> now
      // --- head: at the work, at the noise above, or straight on
      let ly = 0, lp = 0.02 + n1(t * 0.31) * 0.03; if (S.work > 0.3 && leak) { sc(0, 1.6, 0, B); ly = wrapPi(Math.atan2(leak.x - B.x, -(leak.z - B.z)) - S.a); lp = Math.atan2(leak.y - 0.08 - B.y, Math.hypot(leak.x - B.x, leak.z - B.z)); } else if (o.look) { ly = wrapPi(o.look[0] - S.a); lp = o.look[1]; } else if (!moving) ly = n1(t * 0.23 + 2) * 0.35;
      S.ly = damp(S.ly, clamp(ly, -1.0, 1.0), 4, dt); S.lp = damp(S.lp, clamp(lp + S.lean - S.crouch * 0.75, -0.7, 0.75), 4, dt); sc(0, 1.55 - S.crouch * 0.03, 0, A); hd.matrix.copy(root).multiply(R.makeRotationFromEuler(new_(S.lp - S.lean * 0.6, -S.ly, 0))).setPosition(A); bones[2].matrixWorld.copy(hd.matrix);
      // --- hands: 0 left (torch, or he holds on), 1 right (wrench)
      for (let i = 0; i < 2; i++) { const s = i ? 1 : -1, h = want[i], swing = Math.sin(S.ph * 6.283 + (i ? Math.PI : 0)) * 0.22 * S.gait; sc(s * (0.27 + 0.02 * S.gait), 0.90 + Math.abs(swing) * 0.25 + S.gait * 0.10, -0.08 - swing - S.gait * 0.08, h); // at rest
        if (!leak && S.gait < 0.5 && S.crouch < 0.5) { H.set(1.50, i ? 1.20 : 1.24, S.z + (i ? 0.20 : -0.22)); h.lerp(H, clamp(1 - dHome * 4) * 0.9); } // the valves at home
        if (S.crouch > 0.02) { sc(s * 0.15, 1.60, -0.13, H); if (i === 0) { H.copy(sc(-0.30, 1.38, -0.30, q)); } h.lerp(H, smoothstep(0, 0.6, S.crouch) * (1 - 0.6 * S.work)); }
        if (o.torch > 0.3 && !i && S.work < 0.99) { sc(-0.17, 1.30, -0.36, H); h.lerp(H, 0.9 * (1 - S.work) * (1 - S.crouch * 0.6)); }
        if (leak && S.work > 0.01) { T3.set(leak.x, leak.y, leak.z); if (i) { H.set(cs * 0.10 + sn * -0.10, -0.255, sn * 0.10 + cs * 0.10).add(T3); const r = (push - 0.5) * 0.15 * w; H.x += cs * r; H.z += sn * r; H.y += Math.abs(r) * 0.35; } else { H.set(-cs * 0.30, o.torch > 0.3 ? -0.50 : -0.06, -sn * 0.30).add(T3); if (o.torch > 0.3) H.addScaledVector(q.set(sn, 0, -cs), -0.20); } h.lerp(H, S.work); }
        if (first) hands[i].copy(h); hands[i].lerp(h, 1 - Math.exp(-dt * 13)); sc(s * SHX, SHY + (S.work * high * 0.055), 0.005, H); pole.set(cs * s * 0.75 + sn * -0.45, -0.75 + 0.35 * S.work, sn * s * 0.75 + cs * 0.45); hands[i].copy(ik(i ? 5 : 3, V3.copy(H), hands[i], UA, FA, pole, HAND)); }
      // --- wrench: from the right hand to the nut
      if (leak && S.work > 0.4) A.set(leak.x, leak.y, leak.z).sub(hands[1]); else A.set(sn * 0.5, -0.85, -cs * 0.5); frame(tool.matrix, A, q.set(-sn, 0.2, cs), hands[1]);
      // --- legs
      for (let i = 0; i < 2; i++) { const s = i ? 1 : -1, l = i ? 9 : 7; hip.set(s * THX, -0.03, 0).applyMatrix4(bones[0].matrixWorld); let u = S.ph + (i ? 0.5 : 0); u -= Math.floor(u); const off = u < 0.55 ? lerp(0.5, -0.5, u / 0.55) : lerp(-0.5, 0.5, smoothstep(0, 1, (u - 0.55) / 0.45)), lift = u < 0.55 ? 0 : Math.sin((u - 0.55) / 0.45 * Math.PI) * 0.10, ls = S.gait * 0.56, spread = 0.02 + S.crouch * 0.05 + S.work * 0.03, fz = off * ls + (1 - S.gait) * (i ? -0.03 : 0.07);
        foot.set(S.x + cs * s * (THX + spread) + sn * fz, 0.085 + lift * S.gait + S.up * 0.04, S.z + sn * s * (THX + spread) - cs * fz); pole.set(sn + cs * s * 0.12, 0.05, -cs + sn * s * 0.12); ik(l, V3.copy(hip), foot, TH, SHN, pole, 0); }
      first = false; for (const m of [hd, tool]) m.matrixWorldNeedsUpdate = true;
    },
    dispose() { g.dispose(); hd.geometry.dispose(); tool.geometry.dispose(); man.skeleton.dispose(); } };
}
const EU = new THREE.Euler(0, 0, 0, 'YXZ'), V3 = V(), new_ = (x, y, z) => EU.set(x, y, z);
