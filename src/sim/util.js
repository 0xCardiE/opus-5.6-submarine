// Small helpers for the simulation. Pure JS (runs in node).
import { TAU, wrap2pi, DEG, clamp, smoothstep } from '../core/math.js';
import { ENV_PRESETS } from '../core/envpresets.js';

export const gauss = (r) => (r() + r() + r() - 1.5) * 2; // sd ~1, limited to +-3
export const brg3 = (a) => { const d = Math.round(wrap2pi(a) / DEG) % 360; return String(d).padStart(3, '0'); };

const LIGHT = { tropic: 1, sunset: 0.7, predawn: 0.22, moonlit: 0.18, aurora: 0.12, storm: 0.13 };
/** Daylight 0..1 that the lookouts have, from the environment preset. */
export function lightLevel(name) {
  if (LIGHT[name] !== undefined) return LIGHT[name];
  const p = ENV_PRESETS[name]; if (!p) return 1;
  return clamp(0.12 + 0.1 * Math.max(0, Math.sin(p.moonElev)) + 0.8 * smoothstep(-0.14, 0.2, p.sunElev), 0.1, 1);
}

/** Depth of water (m, positive) at x,z. */
export const waterDepth = (S, x, z) => (S.landless ? S.deep : -S.terrain.heightAt(x, z));

/** True if no land blocks the line between two points. h = eye/target height above the sea. */
export function lineOfSight(S, ax, az, bx, bz, h = 9) {
  if (S.landless) return true;
  const d = Math.hypot(bx - ax, bz - az), n = Math.min(14, Math.ceil(d / 160));
  for (let i = 1; i < n; i++) { const f = i / n; if (S.terrain.heightAt(ax + (bx - ax) * f, az + (bz - az) * f) > h) return false; }
  return true;
}

/** Remove the entries that fail `keep` in place (no new array). */
export function cull(arr, keep) {
  let n = 0; for (let i = 0; i < arr.length; i++) if (keep(arr[i])) arr[n++] = arr[i];
  arr.length = n;
}
/** Is a point within the plan shape of a hull (tapered ends)? right/fwd in ship-local metres. */
export function inHull(right, fwd, length, beam, margin = 0) {
  const f = Math.abs(fwd) / (length / 2 + margin); if (f >= 1) return false;
  return Math.abs(right) < beam / 2 * (1 - f * f * f * f) + margin;
}
export { TAU };
