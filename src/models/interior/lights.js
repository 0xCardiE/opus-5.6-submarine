// Electric light of the control room: calm lamps, dips when a shock hits the mains, full dark, emergency lamps, and the lamps that come back one after the other.
// Never a strobe: at most three changes of the light in one second (test/leaks.test.mjs counts them).
import { clamp, damp, smoothstep } from '../../core/math.js';
const BACK = [0.15, 1.5, 0.9, 0.55, 2.1]; // seconds after "lights back" until each lamp burns: bulkhead, chart table, next room, ceiling, hanging lamp
const bump = (t, c, w) => { const x = (t - c) / w; return x > -1 && x < 1 ? (1 - x * x) ** 2 : 0; };
export function createLights() {
  const L = { mains: [1, 1, 1, 1, 1], glow: [1, 1, 1, 1, 1], em: 0, torch: 0, dark: 0 }; // mains: light of each lamp; glow: its filament, which cools slowly; dark: seconds without mains
  let dipT = 9, dipK = 0, on = true, backT = 99, t = 0;
  /** the mains sag for a moment */
  L.dip = (k) => { if (dipT > 1.25 && backT > 3) { dipT = 0; dipK = clamp(k); } };
  L.step = (dt, lights = 1, low = 0) => {
    t += dt; dipT += dt; if (lights >= 1 !== on) { on = !on; backT = 0; } backT += dt; L.dark = on ? 0 : L.dark + dt;
    const dip = 1 - dipK * (0.75 * bump(dipT, 0.09, 0.15) + 0.14 * bump(dipT, 0.55, 0.26)), tired = 1 - 0.22 * low * smoothstep(0.55, 0.9, 0.5 + 0.5 * Math.sin(t * 0.83) * Math.sin(t * 0.37 + 1)); // a weak hull: the light sags slowly now and then
    for (let i = 0; i < 5; i++) { const go = on && backT > BACK[i], q = go ? dip * tired * (1 - 0.012 * Math.sin(t * 5.1 + i * 2.3)) : 0; L.mains[i] = damp(L.mains[i], q, go ? (backT < 5 ? 7 : 28) : 30, dt); L.glow[i] = damp(L.glow[i], q, go ? 9 : 3.2, dt); }
    L.em = damp(L.em, !on && lights > 0 ? 1 : 0, on ? 1.6 : 2.2, dt); L.torch = damp(L.torch, !on && L.dark > 0.75 || on && backT < 1.9 && L.torch > 0.5 ? 1 : 0, 22, dt);
  };
  L.reset = () => { L.mains.fill(1); L.glow.fill(1); L.em = L.torch = L.dark = 0; on = true; backT = 99; dipT = 9; };
  return L;
}
