// node test/storm.test.mjs : lightning, squalls, what they do to eyes and sonar, and that the other missions feel nothing of it
import { createSim } from '../src/sim/sim.js'; import { Bus } from '../src/core/bus.js'; import { SCENARIOS } from '../src/world/scenarios.js'; import { ENV_PRESETS } from '../src/core/envpresets.js'; import { stormSight, seaNoise, strokeLight, rainAt } from '../src/sim/storm.js'; import { dist2d } from '../src/core/math.js';
let fails = 0, n = 0; const ok = (c, m) => { n++; if (!c) { fails++; console.log('FAIL', m); } };
const SC = SCENARIOS.find((s) => s.id === 'sc104'), mk = (sc = SC, seed = 1) => { const bus = new Bus(), log = [], s = createSim(sc, { terrain: null, waves: null, bus, seed }); for (const t of ['lightning', 'message']) bus.on(t, (e) => log.push([t, e])); s.log = log; s.all = (t) => log.filter((e) => e[0] === t).map((e) => e[1]); s.run = (T, f) => { const e = s.world.t + T; while (s.world.t < e) { f?.(); s.step(1 / 30); } }; return s; };
{ // the same seed gives the same storm; flashes are rare and never a strobe
  const a = mk(SC, 5), b = mk(SC, 5), c = mk(SC, 6); for (const s of [a, b, c]) s.run(400); const A = a.all('lightning'), B = b.all('lightning'), C = c.all('lightning'), key = (l) => JSON.stringify(l.map((e) => [e.t.toFixed(2), Math.round(e.x), Math.round(e.z), e.seed]));
  ok(A.length > 12 && A.length < 60, 'number of flashes in 400 s: ' + A.length); ok(key(A) === key(B), 'same seed, same lightning'); ok(key(A) !== key(C), 'another seed, another storm');
  let most = 0, near = 1e9, far = 0, sheets = 0; const T = []; for (const l of [A, C]) for (const e of l) { near = Math.min(near, e.dist); far = Math.max(far, e.dist); sheets += e.sheet; ok(e.strokes.length >= 2 && e.strokes.length <= 4, 'strokes ' + e.strokes.length); ok(e.power > 0 && e.power <= 1, 'power'); ok(Math.abs(e.dist - dist2d(e, { x: e.x - Math.sin(e.bearing) * e.dist, z: e.z + Math.cos(e.bearing) * e.dist })) < 1, 'place fits bearing and distance'); }
  for (const e of A) for (const s of e.strokes) T.push(e.t + s.t); T.sort((x, y) => x - y); for (let i = 0; i < T.length; i++) { let k = 0; while (i + k < T.length && T[i + k] - T[i] < 1) k++; most = Math.max(most, k); }
  ok(most <= 3, 'at most three strokes in one second: ' + most); ok(near >= 1000 && far < 20000, `distances ${Math.round(near)}..${Math.round(far)}`); ok(sheets > 0 && sheets < A.length + C.length, 'some flashes stay inside the clouds'); console.log(`  ${A.length} flashes in 400 s, ${Math.round(near)} to ${Math.round(far)} m, ${sheets} of ${A.length + C.length} inside the clouds`);
  ok(strokeLight([{ t: 0, a: 1 }], -1) === 0 && strokeLight([{ t: 0, a: 1 }], 0.03) > 0.95 && strokeLight([{ t: 0, a: 1 }], 1.5) < 0.01, 'one stroke: up at once, dark again soon');
}
{ // a flash shows ships that the lookouts cannot see in the dark, and shows the boat to them
  const s = mk(SC, 3), S = s._S, p = s.world.player; s.run(1); S.storm.next = 1e9; for (const q of s.world.storm.squalls) { q.x = p.x + 6500; q.z = p.z; q.r = 1; } s.world.contacts.length = 0; let dark = 0, lit = 0, sig = 0, sigLit = 0;
  s.run(6); dark = s.world.contacts.filter((c) => c.source === 'visual' && c.age < 1).length; sig = S.sig.light; S.storm.bolt = { t: s.world.t, strokes: [{ t: 0, a: 1 }, { t: 0.2, a: 1 }, { t: 0.4, a: 1 }], power: 1 };
  s.run(1.2, () => { sigLit = Math.max(sigLit, S.sig.light); }); lit = s.world.contacts.filter((c) => c.source === 'visual' && c.age < 1.3).length; ok(lit > dark, `ships seen: ${dark} in the dark, ${lit} in the flash`); ok(sigLit > sig + 0.2, `light on the boat ${sig.toFixed(2)} -> ${sigLit.toFixed(2)}`); s.run(6); ok(S.stormLight === 0 && s.world.storm.flash === 0, 'dark again'); console.log(`  ships in sight: ${dark} in the dark, ${lit} in the flash`);
}
{ // rain hides, for both sides; the squalls move on; the sea covers a shallow boat only
  const s = mk(SC, 2), S = s._S, p = s.world.player, w = s.world.storm, t = s.world.ships[0]; s.run(1); for (const q of w.squalls) { q.x = p.x + 6000; q.z = p.z + 6000; q.k = 1; } t.x = p.x; t.z = p.z - 3000; const clear = stormSight(S, t); w.squalls[0].x = p.x; w.squalls[0].z = p.z - 1500; w.squalls[0].r = 800; const wet = stormSight(S, t);
  ok(wet < clear * 0.6 && wet >= 0.25, `sight ${clear.toFixed(2)} -> ${wet.toFixed(2)} through a squall`); ok(rainAt(S, p.x, p.z - 1500) > rainAt(S, p.x, p.z + 1500), 'more rain inside'); p.depth = 0; const a = seaNoise(S); p.depth = 90; ok(a < 0.8 && seaNoise(S) > 0.98, 'sea noise'); p.depth = 0;
  const x0 = w.squalls[0].x, z0 = w.squalls[0].z; s.run(20); ok(Math.hypot(w.squalls[0].x - x0, w.squalls[0].z - z0) > 150, 'squalls drift'); s.run(900); for (const q of w.squalls) ok(Math.hypot(q.x - p.x, q.z - p.z) < 9000 && q.k >= 0 && q.k <= 1, 'squalls stay around the boat'); ok(w.rain >= 0 && w.rain <= 1, 'rain 0..1');
}
{ // too much sea for the gun
  const s = mk(); ok(!s.cmd.manGun(true) && !s.world.player.gun.manned && s.all('message').some((m) => /Too much sea/.test(m.text)), 'the gun crew stays below');
}
{ // the other missions: no storm at all, and their weather is as before
  for (const sc of SCENARIOS) { if (sc.id === 'sc104') continue; const s = mk(sc), S = s._S; s.run(3); ok(!s.world.storm && S.stormLight === 0 && stormSight(S, s.world.ships[0] || { x: 0, z: 0 }) === 1 && seaNoise(S) === 1 && !s.all('lightning').length, 'no storm in ' + sc.id); ok(ENV_PRESETS[sc.env].rain === 0 && ENV_PRESETS[sc.env].lightning === 0 && ENV_PRESETS[sc.env].sea.hs < 3, 'dry preset ' + sc.env); }
}
console.log(fails ? `${fails} of ${n} checks failed` : `all ${n} checks ok`); process.exit(fails ? 1 : 0);
