// Particle presets. Colours are albedo; sizes are half-widths in metres. The lighting comes from the environment.
import { preset, K } from './particles.js';
const WHITE = [0.47, 0.50, 0.52];
export const P = {
  // water
  jet: preset({ kind: K.JET, life: 8, s0: 3.2, s1: 8.5, sp: 0.55, col: WHITE, a: 0.9, fi: 0.01, fo: 0.3, drag: 0.10, grav: 1, wind: 0.5, soft: 0.10, ero: 0.75, push: 0.5 }),
  jetDirty: preset({ kind: K.JET, life: 6, s0: 2.6, s1: 7, sp: 0.55, col: [0.2, 0.205, 0.2], a: 0.95, fi: 0.01, fo: 0.4, drag: 0.12, grav: 1, wind: 0.5, soft: 0.10, ero: 0.75 }),
  mist: preset({ kind: K.MIST, life: 9, s0: 6, s1: 21, sp: 0.55, col: WHITE, a: 0.24, fi: 0.12, fo: 0.2, drag: 0.8, grav: 0.28, wind: 1, soft: 0.35 }),
  surge: preset({ kind: K.MIST, life: 8, s0: 3, s1: 14, sp: 0.55, col: WHITE, a: 0.32, fi: 0.08, fo: 0.15, drag: 0.7, wind: 0.8, soft: 0.6 }),
  spray: preset({ kind: K.MIST, life: 1.6, s0: 0.5, s1: 2.6, sp: 0.7, col: WHITE, a: 0.55, fi: 0.05, fo: 0.3, drag: 0.7, grav: 0.7, wind: 0.8, soft: 0.2 }),
  splashlet: preset({ kind: K.JET, life: 1.8, s0: 0.25, s1: 0.9, col: WHITE, a: 0.6, fi: 0.02, fo: 0.2, drag: 0.15, grav: 1, wind: 0.5, soft: 0.1, ero: 0.7 }),
  veil: preset({ kind: K.MIST, life: 5, s0: 2.6, s1: 8, sp: 0.6, col: WHITE, a: 0.42, fi: 0.03, fo: 0.25, drag: 0.35, grav: 0.8, wind: 0.8, soft: 0.2 }),
  steam: preset({ kind: K.MIST, life: 8, s0: 1.6, s1: 17, sp: 0.75, col: [0.6, 0.62, 0.64], a: 0.3, fi: 0.04, fo: 0.1, drag: 0.7, buoy: 2.2, soft: 0.4 }),
  vent: preset({ kind: K.MIST, life: 1.35, s0: 0.22, s1: 1.9, sp: 0.75, col: WHITE, a: 0.44, fi: 0.04, fo: 0.2, drag: 0.9, grav: 0.7, wind: 0.9, soft: 0.1 }),   // air and water that leave the ballast tanks
  // smoke
  black: preset({ life: 34, s0: 4, s1: 36, sp: 0.60, ero: 0.30, col: [0.035, 0.033, 0.032], a: 0.86, fi: 0.05, fo: 0.35, drag: 0.35, buoy: 2.6, soft: 0.3, spin: 0.05 }),
  funnel: preset({ life: 46, s0: 1.3, s1: 19, sp: 0.72, col: [0.17, 0.165, 0.16], a: 0.34, fi: 0.01, fo: 0.12, drag: 0.45, buoy: 0.75, soft: 0.2, spin: 0.05 }),
  shellSmoke: preset({ life: 6, s0: 1, s1: 6, col: [0.13, 0.125, 0.12], a: 0.7, fi: 0.02, fo: 0.25, drag: 0.8, buoy: 0.9 }),
  diesel: preset({ life: 6, s0: 0.35, s1: 3.6, sp: 0.8, ero: 0.35, col: [0.2, 0.21, 0.23], a: 0.065, fi: 0.16, fo: 0.2, drag: 0.9, buoy: 0.4, soft: 0.3 }),
  cordite: preset({ life: 2.1, s0: 0.35, s1: 3.6, sp: 0.5, push: 1.4, col: [0.30, 0.29, 0.27], a: 0.17, fi: 0.02, fo: 0.15, drag: 2.6, buoy: 0.35, heat: 1.0, cool: 16 }),
  corditeFar: preset({ life: 7, s0: 1, s1: 8, sp: 0.5, col: [0.42, 0.38, 0.33], a: 0.62, fi: 0.02, fo: 0.2, drag: 1.9, buoy: 0.35, heat: 1.6, cool: 12 }),
  flareSmoke: preset({ life: 12, s0: 0.8, s1: 7, col: [0.45, 0.45, 0.45], a: 0.18, fi: 0.04, fo: 0.2, drag: 0.8, buoy: 0.3 }),
  // fire
  ball: preset({ life: 6.5, s0: 4, s1: 19, sp: 0.4, col: [0.05, 0.042, 0.036], a: 0.96, fi: 0.01, fo: 0.45, drag: 1.5, buoy: 7, heat: 1.45, cool: 0.6, soft: 0.2, spin: 0.2 }),
  flame: preset({ kind: K.FLAME, life: 1.2, s0: 1.9, s1: 2.7, sp: 0.5, col: [0.06, 0.05, 0.04], a: 0.95, fi: 0.2, fo: 0.5, drag: 0.6, buoy: 2, wind: 0.5, heat: 1.0, soft: 0.12 }),
  fireSmoke: preset({ life: 40, s0: 2.2, s1: 34, sp: 0.62, ero: 0.30, col: [0.04, 0.037, 0.035], a: 0.76, fi: 0.05, fo: 0.3, drag: 0.35, buoy: 2.3, heat: 1.05, cool: 0.9, soft: 0.2, spin: 0.05 }),
  oilFlame: preset({ kind: K.FLAME, life: 2.2, s0: 3.4, s1: 5.6, sp: 0.5, col: [0.05, 0.04, 0.035], a: 0.9, fi: 0.25, fo: 0.4, drag: 0.7, buoy: 1.6, wind: 0.6, heat: 0.72, soft: 0.2 }),
  oilSmoke: preset({ life: 44, s0: 2.8, s1: 42, sp: 0.55, ero: 0.32, col: [0.022, 0.02, 0.019], a: 0.7, fi: 0.07, fo: 0.35, drag: 0.35, buoy: 2.5, heat: 0.85, cool: 0.8, soft: 0.3, spin: 0.05 }),
  // light
  flash: preset({ kind: K.GLOW, life: 0.16, s0: 1, s1: 1.5, col: [1, 0.72, 0.4], a: 1, fi: 0, fo: 0.3, drag: 0, wind: 0, heat: 6, cool: 7, spin: 0, push: 0.4 }),
  spark: preset({ kind: K.STREAK, life: 1.1, s0: 0.09, s1: 0.03, col: [1, 0.55, 0.2], a: 1, fi: 0, fo: 0.4, drag: 0.5, grav: 1, wind: 0, heat: 9, cool: 1.6, tr: 0.035, push: 0 }),
  ember: preset({ kind: K.STREAK, life: 4, s0: 0.1, s1: 0.04, col: [1, 0.42, 0.12], a: 1, fi: 0.02, fo: 0.4, drag: 0.6, buoy: 2.4, heat: 5, cool: 0.6, tr: 0.05, push: 0 }),
  // below the surface
  bubbles: preset({ kind: K.FROTH, life: 8, s0: 1, s1: 4.2, sp: 0.5, col: [0.8, 0.9, 0.93], a: 0.6, fi: 0.05, fo: 0.3, drag: 1.2, buoy: 3.2, wind: 0, soft: 0.1, under: 1, ero: 1 }),
  froth: preset({ kind: K.FROTH, life: 8.5, s0: 1.6, s1: 5.2, sp: 0.45, col: [0.86, 0.93, 0.95], a: 0.8, fi: 0.02, fo: 0.22, drag: 1.5, buoy: 5.4, wind: 0, soft: 0.1, spin: 0.35, under: 1, ero: 1 }),
  bubs: preset({ kind: K.FROTH, life: 6, s0: 0.35, s1: 1.1, sp: 0.6, col: [0.9, 0.96, 0.98], a: 0.85, fi: 0.03, fo: 0.4, drag: 2.0, buoy: 4.2, wind: 0, soft: 0.1, spin: 0.2, under: 1, ero: 1 }),
  murk: preset({ life: 14, s0: 2.5, s1: 10, sp: 0.5, col: [0.10, 0.16, 0.16], a: 0.22, fi: 0.08, fo: 0.25, drag: 1.2, buoy: 1.0, wind: 0, soft: 0.4, under: 1 }),
  rust: preset({ life: 6, s0: 0.3, s1: 2.0, sp: 0.55, col: [0.13, 0.10, 0.075], a: 0.24, fi: 0.04, fo: 0.2, drag: 1.3, buoy: -0.35, wind: 0, soft: 0.2, under: 1 }),
  plume: preset({ kind: K.MIST, life: 10, s0: 0.9, s1: 4.6, sp: 0.75, col: [0.46, 0.66, 0.72], a: 0.13, fi: 0.14, fo: 0.3, drag: 0.8, buoy: 2.2, wind: 0, soft: 0.2, under: 1 }),   // veil of fine air that rises from a leak in a wreck
  fizz: preset({ kind: K.FROTH, life: 7, s0: 0.35, s1: 2.0, sp: 0.6, col: [0.8, 0.92, 0.95], a: 0.34, fi: 0.05, fo: 0.4, drag: 1.4, buoy: 3.2, wind: 0, soft: 0.1, spin: 0.2, under: 1, ero: 1 }), // swarm of very small bubbles
  silt: preset({ life: 26, s0: 3, s1: 16, sp: 0.6, col: [0.10, 0.10, 0.08], a: 0.4, fi: 0.05, fo: 0.3, drag: 0.6, buoy: 0.05, wind: 0, soft: 0.4, under: 1 }),
};
