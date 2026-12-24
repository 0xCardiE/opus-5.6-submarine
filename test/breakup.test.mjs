// Ships that break up: chains of explosions, deck cargo, wrecks that groan. node test/breakup.test.mjs
import { createSim } from '../src/sim/sim.js';
import { SCENARIOS } from '../src/world/scenarios.js';
import { damageShip, hitByTorpedo } from '../src/sim/damage.js';
import { ammoOf, startChain, stepBreakup } from '../src/sim/breakup.js';
import { localToWorld } from '../src/core/math.js';
import { Bus } from '../src/core/bus.js';
let n = 0, bad = 0; const ok = (c, m) => { n++; if (!c) { bad++; console.log('  FAIL', m); } };
const waves = { heightAt: () => 0, hullPose: () => ({ y: 0, pitch: 0, roll: 0 }), hs: 1, windDir: 1, time: 0, update() {} };
const EV = ['shipSecondary', 'shipExplosion', 'cargoLost', 'wreckGroan', 'shipSunk', 'shipSinking', 'shipBreakup', 'message'];
function make(ships, seed = 1, extra = {}) {
  const bus = new Bus(), log = []; let sim = null; for (const k of EV) bus.on(k, (e) => log.push({ k, t: sim?.world.t ?? 0, e }));
  sim = createSim({ id: 'breakup', env: 'tropic', seaDepth: 3000, player: { x: 0, z: 0, heading: 0, depth: 0, telegraph: 2 }, torpedoes: 4, gunAmmo: 60, bow: 4, stern: 1, objectives: [{ id: 'a', text: '', kind: 'sinkTonnage', amount: 1e9 }], limit: 50000, ships: ships.map(([type, nation, x, z, name]) => ({ type, nation, name: name || type, x, z, heading: 0.4, speed: 0, anchored: true, role: 'anchored', isTarget: true })), ...extra }, { bus, waves, seed });
  const o = { sim, w: sim.world, S: sim._S, log, of: (k) => log.filter((q) => q.k === k), run(t) { for (let i = 0; i < t * 20; i++) sim.step(1 / 20); } }; return o;
}
const hit = (o, s, rel = 0.1) => { const p = localToWorld(s, s.beam * 0.48, rel * s.length / 2); hitByTorpedo(o.S, s, p.x, p.z, 3); };

{ // chains: only ships that carry something that explodes, and at the end one big explosion
  let chains = 0, at = [], gaps = [], ends = 0, broke = 0, N = 60, dur = 0;
  for (let k = 0; k < N; k++) {
    const o = make([['cargo_large', 'jp', 2500, 0, 'Ammunition ship']], k + 1), s = o.w.ships[0]; o.run(1); const t0 = o.w.t; hit(o, s); if (!s.chain?.big) continue; chains++; const D = s.sink?.duration; o.run(Math.max(40, (D || 0) + 2)); const L = o.of('shipSecondary'), last = L.filter((q) => q.e.last), X = o.of('shipExplosion').filter((q) => q.e.size === 1);
    ok(L.length >= 6 && L.length < 60, 'bursts of one ship ' + L.length); ok(last.length === 1 && X.length >= 1, 'one last explosion'); if (!last.length) continue; at.push(last[0].t - t0); const first = L.filter((q) => q.t <= last[0].t); for (let i = 1; i < first.length; i++) gaps.push(first[i].t - first[i - 1].t);
    ok(first[first.length - 1].e.last, 'the big one comes last'); ok(L.every((q) => Math.hypot(q.e.pos.x - s.x, q.e.pos.z - s.z) < s.length), 'bursts are on the ship'); if (s.sink?.broken) broke++; const sunk = o.of('shipSunk')[0]; if (sunk) { ends++; dur = Math.max(dur, Math.abs(sunk.t - t0 - D)); }
  }
  const m = at.reduce((a, b) => a + b, 0) / at.length, sd = Math.sqrt(gaps.reduce((a, g) => a + g * g, 0) / gaps.length - (gaps.reduce((a, g) => a + g, 0) / gaps.length) ** 2); console.log(`  ammunition ship: ${chains}/${N} chains, last explosion after ${m.toFixed(1)} s (${Math.min(...at).toFixed(1)}..${Math.max(...at).toFixed(1)}), ${broke} broken, spread of the gaps ${sd.toFixed(2)} s`);
  ok(chains > N * 0.45 && chains < N * 0.85, 'share of chains'); ok(m > 6 && m < 17 && Math.max(...at) < 26, 'time of the chain'); ok(sd > 0.3, 'irregular gaps'); ok(ends === chains, 'every one goes down'); ok(dur < 0.2, 'the time to sink is not longer: ' + dur.toFixed(2));
  const o = make([['cargo', 'uk', 2500, 0], ['liner', 'uk', -2500, 0]]); ok(o.w.ships.every((s) => ammoOf(s) === 0) && startChain(o.S, o.w.ships[0], 0, 0, 1) === 0, 'grain does not explode');
}
{ // the same seed gives the same chain, another seed another one
  const f = (seed) => { const o = make([['destroyer', 'jp', 2500, 0, 'A']], seed), s = o.w.ships[0]; startChain(o.S, s, 10, 2, 0.65); return s.chain ? s.chain.list.map((e) => e.t.toFixed(3) + e.fwd.toFixed(2)).join() : ''; }; const a = [1, 2, 3, 4, 5, 6].map(f), b = [1, 2, 3, 4, 5, 6].map(f); ok(a.join('|') === b.join('|'), 'seeded'); ok(new Set(a.filter(Boolean)).size === a.filter(Boolean).length && a.some(Boolean), 'different from seed to seed');
}
{ // deck cargo stays while she is upright and goes when she lies over
  const o = make([['cargo', 'uk', 2500, 0, 'Beatus'], ['cargo', 'uk', 2500, 900, 'Snefjeld'], ['tanker', 'uk', -2500, 0, 'T'], ['carrier', 'jp', -2500, 900, 'C'], ['liner', 'uk', 4000, 0, 'L']]), W = o.w.ships; o.run(5); ok(!o.of('cargoLost').length, 'nothing moves on a sound ship'); ok(W[0].deck.length === 4 && W[1].deck.every((c) => c.kind === 'timber'), 'cargo of SC 7 ships'); ok(W[3].deck.length === 19, 'aircraft on deck'); ok(!W[4].deck.length, 'a liner has no deck cargo');
  for (const s of [W[1], W[3]]) { damageShip(o.S, s, 1e5, { x: s.x, y: 0, z: s.z }, { torpedo: true, side: 1, rel: 0.1 }); Object.assign(s.sink, { mode: 'capsize', broken: false, list1: 2.3, trim1: 0.05, duration: 80, hold: 0 }); }
  let first = null; for (let i = 0; i < 1600 && !first; i++) { o.sim.step(1 / 20); if (o.of('cargoLost').some((q) => q.e.ship === W[1])) first = W[1].sink.list; } ok(first > 0.34 && first < 0.75, 'lashings part at a list of ' + first?.toFixed(2)); o.run(70); const L = o.of('cargoLost'); ok(L.filter((q) => q.e.ship === W[1]).length === 4 && L.filter((q) => q.e.ship === W[3]).length === 19, 'all of it is lost ' + L.length); ok(new Set(L.map((q) => q.e.ship.id + '|' + q.t.toFixed(2))).size > 8, 'not all at once'); ok(L.every((q) => q.e.kind && Number.isFinite(q.e.pos.x) && Number.isFinite(q.e.pos.y)), 'events are complete');
}
{ // wrecks groan on their way down and then are silent
  const o = make([['cargo', 'uk', 600, 0, 'X'], ['patrol', 'uk', 900, 0, 'P']]), s = o.w.ships[0]; o.w.player.depth = o.w.player.orderedDepth = 60; for (const q of o.w.ships) damageShip(o.S, q, 1e5, { x: q.x, y: 0, z: q.z }, { torpedo: true, side: 1, rel: 0.1 }); o.run(170); const T = o.of('shipSunk').find((q) => q.e.ship === s).t; o.run(200); const G = o.of('wreckGroan'), g = G.map((q) => q.t - T); console.log(`  wreck: ${G.length} sounds in ${g[g.length - 1]?.toFixed(0)} s, down to ${Math.min(...G.map((q) => q.e.pos.y)).toFixed(0)} m, ` + JSON.stringify(G.reduce((a, q) => (a[q.e.kind] = (a[q.e.kind] || 0) + 1, a), {})));
  ok(G.length > 8 && G.length < 60, 'number of sounds'); ok(G.every((q) => q.e.ship === s), 'a boat is too small'); ok(g.every((t) => t > 0 && t < 135), 'it ends'); ok(G.every((q, i) => !i || q.e.pos.y <= G[i - 1].e.pos.y + 0.01), 'deeper and deeper'); ok(o.of('message').filter((q) => /breaking up|goes down past us|Bulkheads/.test(q.e.text)).length === 1, 'the crew speaks once'); ok(!o.w.ships.includes(s), 'the ship has left the list');
}
{ // no effect on the mission itself: same hits, same tonnage, same shared random stream, with and without the detail
  for (const sc of [SCENARIOS[0], SCENARIOS[3]]) for (const seed of [3, 8]) { const R = [true, false].map((d) => { const bus = new Bus(), sim = createSim({ ...sc, lossDetail: d }, { bus, waves, seed }); for (let i = 0; i < 20 * 260; i++) { sim.step(1 / 20); if (i % 700 === 350) { const s = sim.world.ships.find((q) => q.hp > 0 && !q.sink && !q.escort); if (s) { const p = localToWorld(s, s.beam * 0.48, 8); hitByTorpedo(sim._S, s, p.x, p.z, 3); } } } return JSON.stringify([sim.world.stats.tonnage, sim.world.ships.map((s) => [s.name, s.state, s.hp.toFixed(3), s.x.toFixed(2), s.ai.sunkT?.toFixed(1)]), sim._S.rng()]); }); ok(R[0] === R[1], `${sc.id} seed ${seed}: same result`); }
}
{ const o = make([['cargo_large', 'jp', 2500, 0, 'Ammunition ship'], ['cargo', 'uk', 2500, 900, 'Beatus']]); const t = performance.now(); for (let i = 0; i < 20000; i++) stepBreakup(o.S, 1 / 60); const ms = (performance.now() - t) / 20000; console.log(`  ${ms.toFixed(5)} ms per step`); ok(ms < 0.05, 'fast'); }
console.log(bad ? `${bad} of ${n} FAILED` : `all ${n} checks ok`); process.exit(bad ? 1 : 0);
