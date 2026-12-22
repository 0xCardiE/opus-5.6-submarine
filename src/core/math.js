// Shared maths. Conventions: x = east, z = south, y = up, sea level y = 0, units = metres, seconds, radians.
// Heading / absolute bearing: 0 = north (-z), clockwise positive (PI/2 = east, +x).
// Models are built with the bow toward -z, origin amidships at the waterline => object.rotation.y = -heading.
export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;
export const KN = 0.514444; // m/s per knot
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export const wrap2pi = (a) => ((a % TAU) + TAU) % TAU;                     // [0, 2PI)
export const wrapPi = (a) => { a = wrap2pi(a); return a > Math.PI ? a - TAU : a; }; // (-PI, PI]
export const dist2d = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const bearingTo = (from, to) => wrap2pi(Math.atan2(to.x - from.x, -(to.z - from.z)));
export const headingVec = (h) => ({ x: Math.sin(h), z: -Math.cos(h) });
export const approach = (v, target, step) => (v < target ? Math.min(target, v + step) : Math.max(target, v - step));
export const approachAngle = (a, target, step) => wrap2pi(a + clamp(wrapPi(target - a), -step, step));
// point given in ship-local metres (right = starboard, fwd = bow) -> world x,z
export const localToWorld = (o, right, fwd) => {
  const s = Math.sin(o.heading), c = Math.cos(o.heading);
  return { x: o.x + right * c + fwd * s, z: o.z + right * s - fwd * c };
};
export const worldToLocal = (o, x, z) => {
  const s = Math.sin(o.heading), c = Math.cos(o.heading), dx = x - o.x, dz = z - o.z;
  return { right: dx * c + dz * s, fwd: dx * s - dz * c };
};
export function makeRng(seed = 1) { // mulberry32
  let a = seed >>> 0;
  const r = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  r.range = (a, b) => a + (b - a) * r(); r.pick = (arr) => arr[Math.floor(r() * arr.length)]; r.sign = () => (r() < 0.5 ? -1 : 1);
  return r;
}
