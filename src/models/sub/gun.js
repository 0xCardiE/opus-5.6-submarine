// Deck gun: three buffers (carriage = yaw, cradle = pitch, barrel = recoil). Barrel along -z, trunnion at the origin of cradle and barrel.
import * as P from './parts.js';
export const GUNS = { type7: { L: 3.75, r: 0.062, h: 1.42, pads: true }, gato: { L: 4.7, r: 0.074, h: 1.5, pads: false }, uclass: { L: 3.1, r: 0.056, h: 1.4, pads: false } };
export const GUN_EYE = [-0.34, 0.36, 1.2];
export function buildGun(base, cradle, barrel, G, m) {
  const h = G.h, [ex, ey] = GUN_EYE;
  // fixed-looking cone pedestal turns with the carriage: rotationally symmetric, so nobody sees it
  base.lathe([[0.62, 0], [0.62, 0.035, 1], [0.5, 0.05], [0.42, 0.12], [0.3, 0.6], [0.27, h - 0.62], [0.36, h - 0.58, 0.6], [0.38, h - 0.5, 1], [0.38, h - 0.45, 1], [0.2, h - 0.43], [0, h - 0.43]], 40, m.paint);
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; base.at(Math.cos(a) * 0.56, 0.04, Math.sin(a) * 0.56, () => base.cyl(0.024, 0.03, m.steel, 6)); }
  for (const s of [-1, 1]) { base.box(s * 0.215, h - 0.2, 0.02, 0.05, 0.56, 0.42, m.paint, 0.014); base.box(s * 0.225, h + 0.06, 0.02, 0.07, 0.12, 0.2, m.paint, 0.03); base.at(s * 0.245, h, 0.0, () => base.lathe([[0.085, 0], [0.085, 0.03, 0.8], [0.06, 0.045], [0, 0.048]], 22, m.steel), 0, 0, -s * Math.PI / 2); base.box(s * 0.14, h - 0.42, 0.02, 0.2, 0.05, 0.44, m.paint); }
  // training and elevating gear boxes with handwheels
  const hw = (s, y, z, r) => { base.box(s * 0.33, y, z, 0.2, 0.18, 0.2, m.paint, 0.03); base.rod([s * 0.3, y, z], [s * 0.3, h - 0.45, 0], 0.035, m.paint, 10); base.at(s * 0.47, y, z, () => { P.wheel(base, r, m.steel, m.steel, 4, 0.014); base.rod([r, 0, 0], [r, 0.12, 0], 0.017, m.wood, 10); }, 0, 0, -s * Math.PI / 2); base.rod([s * 0.4, y, z], [s * 0.49, y, z], 0.02, m.steel, 10); };
  hw(-1, h - 0.36, 0.42, 0.15); hw(1, h - 0.36, 0.42, 0.17);
  base.box(-0.46, 0.34, 0.55, 0.34, 0.03, 0.5, m.paint); base.box(0.46, 0.34, 0.55, 0.34, 0.03, 0.5, m.paint); for (const s of [-1, 1]) base.rod([s * 0.46, 0.33, 0.5], [s * 0.26, 0.55, 0.05], 0.028, m.paint, 8);
  // cradle, recuperator cylinders above the barrel, slide rails
  const c = cradle; c.box(0, -0.12, -0.12, 0.27, 0.1, 1.5, m.paint, 0.02); for (const s of [-1, 1]) c.box(s * 0.135, -0.03, -0.1, 0.03, 0.22, 1.42, m.paint, 0.01); c.box(0, 0.0, -0.8, 0.29, 0.28, 0.07, m.paint, 0.03); 
  c.push().rx(-Math.PI / 2); c.at(0, -0.3, 0.155, () => c.lathe([[0, 0], [0.012, 0], [0.014, -0.02, 0.8], [0.03, -0.02, 0.8], [0.034, 0.01, 0.6], [0.04, 0.012, 0.9], [0.04, 0.04], [0.036, 0.05], [0.036, 1.2], [0.043, 1.21, 0.6], [0.043, 1.27, 0.9], [0.02, 1.285, 0.4], [0, 1.285]], 22, m.paint)); c.at(0, -0.3, -0.19, () => c.lathe([[0, 0], [0.042, 0, 0.6], [0.042, 1.1], [0.02, 1.12], [0.02, 1.35, 0.3], [0, 1.35]], 18, m.gunmetal)); c.pop();
  for (const z of [0.28, -0.25, -0.76]) c.box(0, 0.12, z, 0.13, 0.13, 0.045, m.paint, 0.012);
  // sight bar with telescope (left) and open ring sight on the eye line
  c.rod([-0.14, 0.02, 0.1], [ex - 0.02, 0.02, 0.1], 0.026, m.gunmetal, 10); c.box(ex, 0.07, 0.08, 0.05, 0.12, 0.34, m.gunmetal, 0.01);
  c.push().tr(ex - 0.1, 0.13, 0.42).rx(-Math.PI / 2); c.lathe([[0.018, 0], [0.034, 0, 0.5], [0.038, 0.03], [0.034, 0.07], [0.022, 0.09], [0.022, 0.42], [0.034, 0.46], [0.036, 0.62, 0.7], [0.031, 0.62, 0.5], [0.03, 0.6]], 20, m.gunmetal); c.lathe([[0.031, 0.6], [0, 0.602]], 18, m.glass); c.at(0, -0.055, 0, () => c.lathe([[0.02, 0.0], [0.042, 0.0], [0.045, 0.055], [0.036, 0.06]], 20, m.rubber)); c.pop(); c.box(ex - 0.05, 0.1, 0.1, 0.12, 0.025, 0.05, m.gunmetal, 0.005);
  c.rod([ex, 0.1, 0.2], [ex, ey - 0.012, 0.2], 0.008, m.gunmetal, 8); c.at(ex, ey, 0.2, () => { c.torus(0.018, 0.0035, m.gunmetal, 24, 6); }, 0, Math.PI / 2); // rear peep
  c.rod([ex, 0.05, -0.55], [ex, ey - 0.1, -0.55], 0.009, m.gunmetal, 8); c.rod([-0.14, 0.05, -0.55], [ex, 0.05, -0.55], 0.012, m.gunmetal, 8); c.at(ex, ey, -0.55, () => { c.torus(0.1, 0.0045, m.gunmetal, 44, 6); c.torus(0.05, 0.003, m.gunmetal, 32, 6); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; c.rod([Math.cos(a) * 0.012, 0, Math.sin(a) * 0.012], [Math.cos(a) * 0.1, 0, Math.sin(a) * 0.1], 0.0022, m.gunmetal, 5); } }, 0, Math.PI / 2);
  if (G.pads) for (const s of [-1, 1]) { c.pipe([[s * 0.16, -0.05, 0.35], [s * 0.36, -0.16, 0.45], [s * 0.42, -0.24, 0.62]], 0.02, m.paint, 10, 5); c.pipe([[s * 0.42, -0.1, 0.6], [s * 0.42, -0.16, 0.7], [s * 0.42, -0.27, 0.73], [s * 0.42, -0.38, 0.65]], 0.04, m.rubber, 12, 5); }
  // barrel, breech ring, block, lever
  const r = G.r, L = G.L; barrel.push().rx(-Math.PI / 2); barrel.lathe([[r * 1.75, -0.35], [r * 1.75, 0.55, 0.4], [r * 1.6, 0.6, 0.5], [r * 1.6, 1.25, 0.2], [r * 1.36, 1.28, 0.6], [r * 1.25, 1.9, 0.1], [r * 1.02, L - 0.35], [r * 1.02, L - 0.22, 0.2], [r * 1.22, L - 0.16, 0.6], [r * 1.24, L - 0.02, 0.9], [r * 1.15, L, 1], [r * 0.72, L, 1], [r * 0.7, L - 0.02, 0.4]], 32, m.gunmetal); barrel.lathe([[r * 0.7, L - 0.02], [r * 0.68, L - 0.5], [0, L - 0.5]], 24, m.black); barrel.pop();
  barrel.box(0, 0, 0.47, 0.3, 0.3, 0.34, m.gunmetal, 0.03); barrel.box(0, -0.01, 0.6, 0.15, 0.36, 0.13, m.steel, 0.012); barrel.push().tr(0, 0, 0.645).rx(Math.PI / 2); barrel.lathe([[0.075, 0], [0.075, 0.006, 0.8], [0.05, 0.008]], 24, m.steel); barrel.pop();
  barrel.rod([0.16, 0.02, 0.5], [0.22, 0.02, 0.5], 0.026, m.steel, 12); barrel.pipe([[0.21, 0.02, 0.5], [0.215, 0.1, 0.56], [0.22, 0.2, 0.62]], 0.014, m.steel, 8, 4); barrel.at(0.222, 0.215, 0.63, () => barrel.sphere(0.024, m.steel, 14)); for (const x of [-0.11, 0.11]) for (const y of [-0.11, 0.11]) barrel.at(x, y, 0.635, () => barrel.cyl(0.016, 0.018, m.steel, 6), 0, Math.PI / 2);
}
