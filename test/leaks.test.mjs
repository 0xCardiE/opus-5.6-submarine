// node test/leaks.test.mjs : burst pipes, failing lights, the phases of a depth charge attack and the noise of the repairs
import { createSim } from '../src/sim/sim.js'; import { Bus } from '../src/core/bus.js'; import { DEG, dist2d } from '../src/core/math.js';
import { PIPES, burst, blastHull, chargesNear } from '../src/sim/leaks.js'; import { dropCharge } from '../src/sim/weapons.js';
let fails = 0, n = 0; const ok = (c, m) => { n++; if (!c) { fails++; console.log('FAIL', m); } };
const ship = (type, x, z, deg = 0, speed = 0, o = {}) => ({ type, nation: 'uk', name: 'S', x, z, heading: deg * DEG, speed, anchored: !speed, role: speed ? 'convoy' : 'anchored', ...o });
const mk = (o = {}, seed = 1) => { const bus = new Bus(), log = [], s = createSim({ id: 'leaks', title: 't', date: '1 June 1943', boat: 'type7', env: 'tropic', terrain: null, seaDepth: 2000, player: { x: 0, z: 0, heading: 0, depth: 80, telegraph: 3 }, torpedoes: 6, bow: 4, stern: 1, ships: [ship('cargo', 9000, 9000)], objectives: [{ id: 'a', text: 'Sink', kind: 'sinkCount', amount: 1 }], ...o }, { bus, seed }); bus.on('*', (d, t) => log.push([t, d, s.world.t]));
  s.log = log; s.count = (t) => log.filter((e) => e[0] === t).length; s.at = (t) => log.find((e) => e[0] === t)?.[2]; s.said = (re) => log.some((e) => e[0] === 'message' && re.test(e[1].text)); s.run = (t, f) => { const e = s.world.t + t; while (s.world.t < e) { f?.(); s.step(1 / 60); } }; return s; };
{ // one pipe: closes, faster with hammers; louder too
  const time = (silent, leaks = 1) => { const s = mk(), S = s._S, p = s.world.player; s.run(1); if (silent) s.cmd.toggleSilent(); s.run(10); const quiet = p.noise; let loud = 0; Object.keys(PIPES).slice(0, leaks).forEach((k) => burst(S, k, 0.8)); ok(p.leaks.length === leaks && p.leaks[0].x === PIPES.main.x, 'a pipe breaks'); const t0 = s.world.t; s.run(200, () => { if (!p.leaks.length) return; if (s.world.t - t0 > 6) loud = Math.max(loud, p.noise - quiet); s.last = s.world.t - t0; }); ok(!p.leaks.length && s.count('leakClosed') === leaks, 'all closed'); return { t: s.last, loud, flood: Math.max(p.flooding), hull: p.hull }; };
  const a = time(false), b = time(true), c = time(false, 4), d = time(true, 4); console.log(`  one pipe ${a.t.toFixed(0)} s, silent ${b.t.toFixed(0)} s; four pipes ${c.t.toFixed(0)} s, silent ${d.t.toFixed(0)} s, flooding ${(d.flood * 100).toFixed(1)} %; hammer noise +${a.loud.toFixed(2)}, silent +${b.loud.toFixed(2)}`);
  ok(a.t > 6 && a.t < 18, 'one pipe takes some seconds'); ok(b.t > a.t * 1.7, 'silent repair is slower'); ok(c.t > a.t * 2.5, 'more pipes, more time'); ok(a.loud > 0.05 && b.loud < a.loud * 0.4, 'hammers are loud'); ok(d.flood < 0.35, 'four pipes in silent running do not sink the boat'); ok(d.hull === 1, 'leaks do not hurt the hull');
}
{ // water comes in, but the pumps hold it
  const s = mk(), p = s.world.player; s.run(1); for (const k of Object.keys(PIPES)) burst(s._S, k, 1); ok(p.leaks.length === 4, 'four at most'); let top = 0; s.run(150, () => { top = Math.max(top, p.flooding); }); ok(top > 0.004 && top < 0.2, 'flooding stays small ' + top.toFixed(3)); ok(p.flooding < 0.02, 'pumps clear it');
}
{ // lights: dark, emergency light, normal light
  const s = mk(), p = s.world.player; s.run(1); for (let i = 0; i < 40 && p.lights === 1; i++) blastHull(s._S, 10); ok(p.lights === 0 && s.count('lightsOut') === 1, 'the light fails'); s.run(2.2); ok(p.lights > 0.2 && p.lights < 0.5, 'emergency light'); s.run(60); ok(p.lights === 1 && s.count('lightsBack') === 1, 'the light comes back'); const d = s.at('lightsBack') - s.at('lightsOut'); ok(d > 12 && d < 40, 'after ' + d.toFixed(0) + ' s');
  const f = mk(); f.run(1); for (let i = 0; i < 60; i++) blastHull(f._S, 130); ok(f.world.player.lights === 1 && !f.world.player.leaks.length, 'far charges break nothing');
}
{ // shocks add up: a few middle blasts do nothing, a long attack breaks a pipe and the light
  let first = [], dark = 0; for (let k = 1; k <= 12; k++) { const s = mk({}, k); s.run(1); let n = 0; while (!s.world.player.leaks.length && n < 60) { n++; blastHull(s._S, 65); if (s.world.player.lights < 1 && !s.q) { s.q = 1; dark++; } } first.push(n); } ok(Math.min(...first) >= 2 && Math.max(...first) <= 9, 'middle blasts loosen the pipes: ' + first.join(' ')); ok(dark < 12, 'the light holds longer than the pipes');
}
{ // an attack from the splash to the report, with a quiet crew
  const s = mk({ ships: [ship('destroyer', 0, 60, 0, 16)] }), S = s._S, p = s.world.player, seen = []; s.run(1); const e = s.world.ships[0]; for (const k of [0, -1, 1]) dropCharge(S, e, k, 95); let wait = 0, eta = 0; s.run(1.6, () => {}); eta = s.world.raid.eta; const t0 = s.world.t;
  s.run(45, () => { const r = s.world.raid; if (seen[seen.length - 1] !== r.phase) seen.push(r.phase); if (!wait && s.count('depthChargeExplode')) wait = s.world.t - t0; if (r.phase === 'fall') { ok(chargesNear(s.world), 'near') || 0; n -= 1; S.say('chat' + n, 'small talk', 'info', 'Officer', 0); } }); n = Math.max(n, 1);
  ok(!s.said(/small talk/), 'no small talk while the charges sink'); ok(Math.abs(wait - eta) < 0.6, `the wait is the real sinking time ${wait.toFixed(1)} / ${eta.toFixed(1)}`); ok(seen.includes('fall') && seen.includes('after') && seen.indexOf('fall') < seen.indexOf('after'), 'phases ' + seen.join(' ')); ok(s.said(/charges\. Hold on/), 'the officer counts'); ok(s.said(/^Report/), 'damage report'); ok(!chargesNear(s.world), 'the water is clear');
}
{ // the same seed gives the same leaks
  const a = mk({}, 5), b = mk({}, 5), c = mk({}, 6), q = (s) => { s.run(1); for (let i = 0; i < 6; i++) { blastHull(s._S, 14); s.run(3); } return JSON.stringify(s.world.player.leaks) + s.world.player.lights + s.count('pipeBurst'); }; const x = q(a); ok(x === q(b), 'seeded'); ok(x !== q(c), 'another seed, another battle');
}
{ // the lamps never work as a strobe, not even in a whole pattern of blasts
  const { createLights } = await import('../src/models/interior/lights.js'), L = createLights(), dt = 1 / 60, ch = []; let hi = 1, lo = 1, dir = 0; const r = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  for (let i = 0; i < 60 * 40; i++) { if (r() < dt * 2.5) L.dip(0.3 + r() * 0.8); L.step(dt, i > 900 && i < 1500 ? (i < 990 ? 0 : 0.3) : 1, 0.6); const v = L.mains[0]; if (dir <= 0) { lo = Math.min(lo, v); if (v > lo + 0.15) { dir = 1; hi = v; ch.push(i * dt); } } if (dir >= 0) { hi = Math.max(hi, v); if (v < hi - 0.15) { dir = -1; lo = v; ch.push(i * dt); } } }
  let most = 0; for (const a of ch) most = Math.max(most, ch.filter((b) => b >= a && b < a + 1).length); ok(most <= 3 && ch.length > 10, `at most three changes of light in one second: ${most}`); ok(L.mains.every((v) => v > 0.6) && L.torch < 0.02 && L.em < 0.02, 'normal light at the end');
}
void dist2d; console.log(fails ? `${fails} of ${n} checks failed` : `all ${n} checks ok`); process.exit(fails ? 1 : 0);
