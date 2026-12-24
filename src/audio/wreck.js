// Sounds of ships that break up: ammunition that goes in a chain, cargo that goes over the side, and the long dying of a wreck under water.
// Built from the sounds that exist: `outside` plays one from the bank out in the world, `live` a layered one, both with distance, delay and water.
const rnd = (a, b) => a + Math.random() * (b - a);

/** handlers for the events of sim/breakup.js; h = { outside, live, inHull } from audio.js */
export function wreckSounds({ outside, live, inHull }) {
  return {
    shipSecondary(e) {
      if (e.last) return; const s = e.size, hull = inHull(); // the last one is the big explosion, that has its own sound
      outside('explosion', e.pos, { gain: 0.35 + 0.6 * s, ref: 700 + 700 * s, rate: rnd(0.95, 1.35) - 0.35 * s, thump: 0.25 + 0.5 * s, sea: 0.5, max: 5 }); live('shell', e.pos, { gain: 0.45 + 0.7 * s, ref: 800, under: 0.8, sea: 0.5 });
      if (!hull) for (let k = 2 + Math.floor(Math.random() * 4); k > 0; k--) live('flak', e.pos, { gain: rnd(0.2, 0.45), ref: 420, delay: rnd(0.1, 1.7) }); // cartridges in the fire
    },
    cargoLost(e) {
      const wood = e.kind === 'timber' || e.kind === 'props', heavy = e.kind === 'trucks' || e.kind === 'planes' || e.kind === 'parked';
      if (e.why !== 'awash') { outside('crunch', e.pos, { gain: heavy ? 0.4 : 0.28, ref: 420, rate: wood ? rnd(1.25, 1.5) : rnd(0.8, 1), max: 2 }); live('scrape', e.pos, { gain: 0.6, ref: 420, delay: 0.3 }); }
      for (let k = wood ? 5 : 3; k > 0; k--) live('splash', e.pos, { gain: heavy ? 0.6 : 0.36, ref: 320, delay: rnd(1.6, 5.5) });
    },
    /** groan: frames that sing; bulkhead: a dull thud and air; collapse: the pressure folds a hold; bottom: she is down */
    wreckGroan(e) {
      const k = inHull() ? 1 : 0.16, P = e.pos;
      if (e.kind === 'groan') outside(Math.random() < 0.6 ? 'deepGroan' : 'groan', P, { gain: 0.62 * k, ref: 800, under: 1.25, rate: rnd(0.55, 0.9), max: 3 });
      else if (e.kind === 'bulkhead') { outside('pressureWave', P, { gain: 0.42 * k, ref: 700, under: 1.2, rate: rnd(0.6, 0.85), max: 3 }); outside('bubbles', P, { gain: 0.3 * k, ref: 500, delay: 0.5, rate: rnd(0.7, 0.95), max: 2 }); }
      else if (e.kind === 'collapse') { live('strain', P, { gain: 0.8 * k, ref: 800, under: 1.2 }, 9); outside('crunch', P, { gain: 0.6 * k, ref: 750, under: 1.2, rate: rnd(0.5, 0.65), max: 2 }); outside('pressureWave', P, { gain: 0.55 * k, ref: 800, under: 1.2, rate: 0.55, delay: 0.5, max: 3 }); outside('bubbles', P, { gain: 0.42 * k, ref: 600, delay: 1.1, rate: 0.7, max: 2 }); }
      else { outside('torpedoHit', P, { gain: 0.22 * k, ref: 700, under: 1.1, rate: 0.5, max: 1 }); outside('breakup', P, { gain: 0.5 * k, ref: 900, under: 1.1, rate: 0.75, delay: 0.4, max: 2 }); }
    },
  };
}
