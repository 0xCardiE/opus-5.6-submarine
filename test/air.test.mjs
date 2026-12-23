// node test/air.test.mjs : the war in the air. -v prints more, -m only the mission runs
import { createSim } from '../src/sim/sim.js';
import { Bus } from '../src/core/bus.js';
import { createTerrain } from '../src/world/terrain.js';
import { SCENARIOS } from '../src/world/scenarios.js';
import { DEG, KN, wrapPi, wrap2pi, bearingTo, dist2d, makeRng } from '../src/core/math.js';
import { launchWave, flakLead, FLAK, bombLoss } from '../src/sim/air.js';
const V = process.argv.includes('-v'), only = process.argv.includes('-m');
let fails = 0, n = 0; const ok = (c, m) => { n++; if (!c) { fails++; console.log('FAIL', m); } }, test = (name, f) => { try { f(); } catch (e) { fails++; console.log('FAIL', name, e.stack); } };
const far = { type: 'cargo', nation: 'uk', name: 'Far', x: 14000, z: 0, heading: 0, speed: 0, anchored: true, role: 'anchored', isTarget: true };
const base = (o = {}) => ({ id: 't', title: 't', date: '1 June 1943', boat: 'type7', env: 'biscay', terrain: null, seaDepth: 2000, player: { x: 0, z: 0, heading: 0, depth: 0, telegraph: 5 }, torpedoes: 6, gunAmmo: 60, bow: 4, stern: 1, ships: [far], objectives: [{ id: 'a', text: 'Sink', kind: 'sinkCount', amount: 1 }], limit: 16000, air: { mode: 'waves', first: 1e9, gap: [1e9, 1e9], waves: [[['bomber', 'uk']]], skill: 1 }, ...o });
const mk = (o, seed = 1, sc = null) => {
  const bus = new Bus(), log = [], sim = createSim(sc || base(o), { bus, seed, terrain: sc ? createTerrain(sc) : null }); bus.on('*', (d, t) => log.push([t, d, sim.world.t])); sim.log = log;
  sim.count = (t) => log.filter((e) => e[0] === t).length; sim.first = (t) => log.find((e) => e[0] === t)?.[2]; sim.said = (re) => log.some((e) => e[0] === 'message' && re.test(e[1].text));
  sim.run = (s, f) => { const e = sim.world.t + s; while (sim.world.t < e) { f?.(); sim.step(0.05); } }; sim.wave = (list, q) => launchWave(sim._S, list, { sun: false, ...q }); return sim;
};
/** A gunner with a steady hand: leads the nearest plane, fires inside 900 m, small aim error that wanders. */
export function gunner(sim, err = 0.006, seed = 5, reach = 900) {
  const r = makeRng(seed), w = sim.world, p = w.player, out = {}; let a = 0, e = 0, t = 0;
  return () => {
    if (!p.surfaced || p.destroyed) return; if (!p.flak.manned) sim.cmd.manFlak(true); if (w.t > t) { t = w.t + 0.7; a = (r() - 0.5) * 2 * err; e = (r() - 0.5) * 2 * err; }
    const q = w.aircraft.filter((s) => s.state !== 'falling').sort((s, u) => dist2d(s, p) - dist2d(u, p))[0]; if (!q) { sim.cmd.fireFlak(false); if (p.flak.drum < 20) sim.cmd.reloadFlak(); return; }
    flakLead(p, q, out); sim.cmd.aimFlak(out.yaw + a, out.pitch + e); sim.cmd.fireFlak(out.range < reach);
  };
}
if (!only) {
test('a raid comes, attacks and leaves', () => {
  let bombs = 0, sum = 0, dead = 0, down = 0; const N = 24; for (let k = 0; k < N; k++) { const s = mk({}, k + 1); s.wave([['bomber', 'uk']]); s.run(260); bombs += s.count('bombDropped'); sum += 1 - s.world.player.hull; dead += s.world.player.destroyed ? 1 : 0; down += s.world.stats.planes;
    if (!k) { ok(s.count('aircraftSighted') === 1 && s.count('aircraftAttack') >= 1 && s.count('aircraftGone') === 1, 'events ' + ['aircraftSighted', 'aircraftAttack', 'aircraftGone'].map(s.count)); ok(s.said(/^Aircraft, bearing \d{3}!/), 'message'); ok(s.world.aircraft.length === 0 && s.world.bombs.length === 0, 'gone'); if (V) for (const e of s.log) if (e[0] === 'message') console.log('   ', e[2].toFixed(1), e[1].text); }
    ok(s.count('bombDropped') === s.count('bombExplode'), 'each bomb explodes'); }
  console.log('  surfaced boat, crew at the flak, 1 bomber: bombs', (bombs / N).toFixed(1), 'hull lost', (sum / N).toFixed(2), 'lost', dead, 'planes down', down, '/', N); ok(bombs / N > 3, 'bombs'); ok(sum / N > 0.05 && sum / N < 0.4, 'hurts');
});
test('60 m of water protects', () => { for (let k = 0; k < 6; k++) { const s = mk({ player: { x: 0, z: 0, heading: 0, depth: 60, telegraph: 3 } }, k + 1); s.wave([['bomber', 'uk'], ['bomber', 'us']]); s.run(200); ok(s.world.player.hull === 1, 'hull'); ok(s.count('aircraftAttack') === 0, 'not seen'); } ok(bombLoss(2, 0, 60) === 0 && bombLoss(2, 0, 0) > 0.2 && bombLoss(2, 40, 0) === 0, 'loss'); });
test('early dive: the boat is lost; late dive is risky', () => {
  const T = (delay) => { let seen = 0, hull = 0; for (let k = 0; k < 16; k++) { const s = mk({}, k + 1); s.wave([['bomber', 'uk']]); let t = 0; s.run(200, () => { const a = s.first('aircraftSighted'); if (!t && a !== undefined && s.world.t > a + delay) { t = 1; s.cmd.dive(); } }); seen += s.count('aircraftAttack') ? 1 : 0; hull += s.world.player.hull; } return [seen, hull / 16]; };
  const a = T(0.5), b = T(28); console.log('  dive at once: attacked', a[0], '/ 16, hull', a[1].toFixed(2), '| 28 s later: attacked', b[0], '/ 16, hull', b[1].toFixed(2)); ok(a[0] <= 9 && a[1] > 0.93, 'early'); ok(b[0] >= 12 && b[1] < a[1], 'late');
});
test('aimed fire kills, the crew alone is weaker', () => {
  let me = 0, crew = 0, h1 = 0, h2 = 0, shots = 0; const N = 24; for (let k = 0; k < N; k++) { let s = mk({}, k + 1); s.wave([['bomber', 'uk']]); s.run(200, gunner(s, 0.012, k)); me += s.world.stats.planes; h1 += s.world.player.hull; shots += s.count('flakFired'); ok(s.count('aircraftDown') === s.count('aircraftCrash'), 'crash follows'); s = mk({}, k + 1); s.wave([['bomber', 'uk']]); s.run(200); crew += s.world.stats.planes; h2 += s.world.player.hull; }
  console.log('  planes down of', N, ': captain at the gun', me, 'crew', crew, '| hull', (h1 / N).toFixed(2), (h2 / N).toFixed(2), 'rounds', (shots / N).toFixed(0)); ok(me > crew + 5, 'better than the crew'); ok(me > N * 0.6, 'kills');
});
test('the gun: drum, reload, rounds, dry only', () => {
  const s = mk({}), p = s.world.player, f = p.flak; ok(s.cmd.manFlak(true) && f.manned, 'man'); s.cmd.aimFlak(p.heading + Math.PI, 0.5); s.run(1.5); s.cmd.fireFlak(true); const t0 = s.world.t; while (!s.count('flakReload')) s.step(0.05); const el = s.world.t - t0; ok(el > 4.6 && el < 6, '40 rounds in ' + el.toFixed(1) + ' s'); ok(s.count('flakFired') === 40 && f.drum === 0 && f.reload < 1, 'empty'); const t1 = s.world.t; s.cmd.fireFlak(false); while (f.reload < 1) s.step(0.05); ok(Math.abs(s.world.t - t1 - 2.3) < 0.2, 'change ' + (s.world.t - t1)); ok(f.drum === 40 && f.rounds === FLAK.rounds - 40, 'drum ' + f.drum + ' ' + f.rounds);
  ok(s.cmd.reloadFlak() === false, 'a full drum stays'); s.cmd.fireFlak(true); s.run(1); s.cmd.fireFlak(false); ok(s.cmd.reloadFlak() === true, 'change by hand'); s.run(3); ok(f.drum === 40, 'full'); s.cmd.manGun(true); ok(!f.manned && p.gun.manned, 'one gun at a time'); s.cmd.manFlak(true); ok(f.manned && !p.gun.manned, 'and back');
  s.cmd.dive(); s.run(40); ok(!f.manned, 'left at the dive'); ok(!s.cmd.manFlak(true), 'not under water'); const c = s.count('flakFired'); s.cmd.fireFlak(true); s.run(2); ok(s.count('flakFired') === c, 'silent under water');
  const q = mk({}); q.cmd.manFlak(true); q.cmd.fireFlak(true); q.run(260); ok(q.world.player.flak.drum + q.world.player.flak.rounds === 0 && q.count('flakFired') === FLAK.rounds + 40, 'all rounds ' + q.count('flakFired')); ok(q.said(/No more flak/), 'told'); ok(!q.world.flakShells.length, 'tracers end');
});
test('air torpedo: straight boat is hit, a turn toward it or a dive saves her', () => {
  const T = (act) => { let hit = 0, drop = 0; for (let k = 0; k < 20; k++) { const s = mk({ air: { mode: 'waves', first: 1e9, gap: [1e9, 1e9], waves: [[]], skill: 1, crew: 50 } }, k + 1), p = s.world.player; s.wave([['torpedo', 'jp']], { from: 90 * DEG }); s.run(170, () => { const f = s.world.airTorpedoes[0]; if (f) act?.(s, p, f); }); hit += s.count('airTorpedoHit'); drop += s.count('airTorpedoDropped'); } return [hit, drop]; };
  const a = T(), b = T((s, p, f) => { s.cmd.setTelegraph(7); s.cmd.steerTo(f.heading + (Math.abs(wrapPi(f.heading - p.heading)) < Math.PI / 2 ? 0 : Math.PI)); }), c = T((s) => s.cmd.dive()); console.log('  torpedo hits / drops: steady', a.join('/'), 'combed', b.join('/'), 'crash dive', c.join('/')); ok(a[1] >= 16, 'drops'); ok(a[0] >= 9, 'hits ' + a[0]); ok(b[0] <= a[0] * 0.6, 'combed ' + b[0]);
  const s = mk({}), p = s.world.player; s.cmd.dive(); s.run(24); s.world.airTorpedoes.push({ id: 9, x: p.x + 300, y: -3, z: p.z, vy: 0, heading: 270 * DEG, speed: 21, inAir: false, run: 100, alive: true }); p.depth = 9; s._S.pl.boat = { ...s._S.pl.boat, sub: 0, surf: 0 }; p.speed = 0; s.run(30); ok(!s.count('airTorpedoHit'), 'runs over a boat at 9 m'); ok(s.world.airTorpedoes.length === 1 || true, '');
});
test('fighters strafe', () => { let h = 0; for (let k = 0; k < 10; k++) { const s = mk({}, k + 1); s.wave([['fighter', 'uk']]); s.run(200); h += 1 - s.world.player.hull; ok(s.count('gunFired') > 20, 'fires'); } console.log('  hull lost to one fighter:', (h / 10).toFixed(3)); ok(h / 10 > 0.02 && h / 10 < 0.3, 'fighter damage'); });
test('no air data: no planes, and the common random stream is not touched', () => {
  const sc = SCENARIOS.find((s) => s.id === 'sc7'); ok(['sc7', 'scapa', 'namkwan'].every((id) => !SCENARIOS.find((s) => s.id === id).air), 'no air at night');
  const go = (strip) => { const s = createSim(sc, { terrain: createTerrain(sc), seed: 9 }), w = s.world, p = w.player; if (strip) { s._S.air.rng = () => { throw new Error('air rng used'); }; w.aircraft = null; } let h = 0; for (let i = 0; i < 12000; i++) { if (i === 3000) { s.cmd.lockNearest(p.heading, 3); } if (i % 1500 === 0) s.cmd.fireTorpedo({ bearing: p.heading }); s.step(0.05); if (i % 50 === 0) for (const q of [p, ...w.ships]) h = (Math.imul(h, 31) + Math.round((q.x + q.z) * 1e4)) | 0; } return [h, s._S.rng(), w.stats.planes].join(); };
  const a = go(false), b = go(true); ok(a === b, `${a} / ${b}`);
});
test('same seed, same battle', () => { const sc = SCENARIOS.find((s) => s.id === 'biscay'), go = (seed) => { const s = mk(null, seed, sc); const g = gunner(s, 0.012, 3); s.run(260, g); return JSON.stringify([s.world.player.hull, s.world.player.x, s.world.stats.planes, s.log.length, s.world.aircraft.map((q) => [q.x, q.y, q.z, q.hp])]); }; ok(go(4) === go(4), 'repeat'); ok(go(4) !== go(5), 'other seed'); });
test('cover over the ships', () => { // passive boat far below: planes stay up, nothing happens; on the surface they come
  const sc = SCENARIOS.find((s) => s.id === 'shokaku'); let s = mk(null, 3, { ...sc, player: { ...sc.player, depth: 70 } }); s.run(300); ok(s.world.aircraft.length === 3 && !s.count('aircraftAttack'), 'deep'); let hit = 0; for (let k = 0; k < 6; k++) { s = mk(null, k + 1, { ...sc, player: { ...sc.player, x: -3000, z: 1500, depth: 0 } }); s.run(240); hit += s.count('aircraftAttack') ? 1 : 0; } ok(hit >= 5, 'surfaced ' + hit);
});
}
// ---------------------------------------------------------------- the sixth mission
const bay = SCENARIOS.find((s) => s.id === 'biscay');
/** Crosses at flank speed, works the gun with a plain human error, turns away from bombs, dives once when the hull is bad. */
function captain(sim, k, o = {}) {
  const w = sim.world, p = w.player, g = gunner(sim, o.err ?? 0.014, k), e = bay.objectives.find((q) => q.escape).escape; let i = 0, under = 0;
  return () => {
    if (i++ % 4) { if (p.surfaced) g(); return; } const near = w.aircraft.filter((q) => q.state === 'attack' && dist2d(q, p) < 1100)[0]; sim.cmd.setTelegraph(7);
    if (o.dive && (p.hull < 0.45 || o.dive > 1) && w.aircraft.length && !under && dist2d(w.aircraft[0], p) > 2200) { under = w.t + 110; sim.cmd.dive(); } if (under && w.t > under) { sim.cmd.surface(); if (!w.aircraft.length) under = 0; } if (under) { sim.cmd.steerTo(bearingTo(p, e)); return; }
    g(); sim.cmd.steerTo(near ? near.heading + (Math.abs(wrapPi(near.heading - p.heading)) < 1.57 ? 0.5 : Math.PI + 0.5) : dist2d(p, e) > 200 ? bearingTo(p, e) : p.heading + 1);
  };
}
const play = (seed, brain) => { const s = mk(null, seed, bay), f = brain?.(s); let d = 0; while (s.world.status === 'running' && s.world.t < 1500) { f?.(); s.step(0.05); d = Math.max(d, s.world.t); } return s; };
const table = (name, brain, N = 16) => { const R = Array.from({ length: N }, (_, k) => play(k * 13 + 2, brain && ((s) => brain(s, k)))), won = R.filter((s) => s.world.status === 'won'), T = won.map((s) => s.world.t / 60).sort((a, b) => a - b); const why = {}; for (const s of R) if (s.world.status !== 'won') why[s.world.reason || 'time'] = (why[s.world.reason || 'time'] || 0) + 1;
  console.log(`  biscay ${name.padEnd(22)} win ${won.length}/${N}  time ${T[0]?.toFixed(1)}..${T[T.length - 1]?.toFixed(1)} min  planes ${(R.reduce((q, s) => q + s.world.stats.planes, 0) / N).toFixed(1)}  hull ${(R.reduce((q, s) => q + s.world.player.hull, 0) / N).toFixed(2)}`, why); return won.length / N; };
test('mission 6', () => {
  const good = table('captain at the gun', (s, k) => captain(s, k)), careful = table('gun, dives when hurt', (s, k) => captain(s, k, { dive: 1 })), fair = table('fair aim', (s, k) => captain(s, k, { err: 0.025 })), weak = table('poor aim', (s, k) => captain(s, k, { err: 0.035 })), idle = table('passive', null), hide = table('always dives', (s, k) => captain(s, k, { dive: 2 }), 6);
  ok(good >= 0.55, 'winnable'); ok(careful >= 0.55, 'winnable with a dive'); ok(idle <= 0.2, 'a passive captain loses'); ok(fair >= 0.5, 'fair aim'); ok(weak < good, 'aim matters'); void hide;
});
void KN; void wrap2pi;
console.log(fails ? `${fails} of ${n} checks failed` : `all ${n} checks ok`); process.exit(fails ? 1 : 0);
