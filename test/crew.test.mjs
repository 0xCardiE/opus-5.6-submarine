// node test/crew.test.mjs : damage to the systems of the boat and the repair crew
import { createSim } from '../src/sim/sim.js';
import { Bus } from '../src/core/bus.js';
import { KN } from '../src/core/math.js';
import { damagePlayer } from '../src/sim/player.js';
import { SYSTEMS, JAMMED, damageSystems, setRepair, nextRepair, power } from '../src/sim/repairs.js';
let fails = 0, n = 0; const ok = (c, m) => { n++; if (!c) { fails++; console.log('FAIL', m); } }, test = (name, f) => { try { f(); } catch (e) { fails++; console.log('FAIL', name, e.stack); } };
const base = (o = {}) => ({ id: 't', title: 't', date: '1 June 1943', boat: 'type7', env: 'tropic', terrain: null, seaDepth: 2000, player: { x: 0, z: 0, heading: 0, depth: 0, telegraph: 2 }, torpedoes: 6, gunAmmo: 60, bow: 4, stern: 1, ships: [{ type: 'cargo', nation: 'uk', name: 'far', x: 12000, z: 0, heading: 1.5, speed: 0, anchored: true, role: 'anchored', isTarget: true }], objectives: [{ id: 'a', text: 'Sink', kind: 'sinkCount', amount: 1 }], limit: 16000, ...o });
const mk = (o, seed = 1) => { const bus = new Bus(), log = [], sim = createSim(base(o), { bus, seed }); bus.on('*', (d, t) => log.push([t, d, sim.world.t])); sim.log = log; sim.count = (t) => log.filter((e) => e[0] === t).length; sim.run = (s, f) => { const e = sim.world.t + s; while (sim.world.t < e) { f?.(); sim.step(0.05); } }; return sim; };
const deep = (d = 30, telegraph = 2) => ({ player: { x: 0, z: 0, heading: 0, depth: d, telegraph } });
const broken = (p) => SYSTEMS.filter((k) => p.systems[k] < 1);

test('hits break systems', () => {
  const s = mk(deep()), p = s.world.player; ok(SYSTEMS.every((k) => p.systems[k] === 1), 'whole at the start'); ok(p.repair.job === null && p.repair.priority === null, 'no job');
  for (let i = 0; i < 4; i++) damagePlayer(s._S, 0.12, 'depth charges', 0); ok(broken(p).length >= 2, 'broken: ' + broken(p)); ok(s.count('systemDamaged') >= 2, 'events'); ok(SYSTEMS.every((k) => p.systems[k] >= 0 && p.systems[k] <= 1), 'range');
  const q = mk(deep()); damagePlayer(q._S, 0.1, 'the seabed', 0); ok(!broken(q.world.player).length, 'the sea bed breaks nothing');
  const seen = new Set(); for (let k = 0; k < 40; k++) { const r = mk({ id: 'x' + k }); damageSystems(r._S, 0.2, ['depth charges', 'gunfire', 'ramming', 'bombs'][k % 4]); broken(r.world.player).forEach((b) => seen.add(b)); } ok(seen.size === 6, 'all six can break: ' + [...seen]);
});
test('one job at a time, and it ends', () => {
  const s = mk(deep()), p = s.world.player; for (const k of ['engines', 'batteries', 'tubes']) p.systems[k] = 0.5; let two = 0, last = { ...p.systems };
  s.run(20, () => { const up = SYSTEMS.filter((k) => p.systems[k] > last[k] + 1e-9); if (up.length > 1) two++; last = { ...p.systems }; }); ok(two === 0, 'one job at a time'); ok(p.repair.job === 'engines' && p.repair.progress > 0.6, 'engines first ' + p.repair.job); ok(p.systems.batteries === 0.5 && p.systems.tubes === 0.5, 'others wait');
  s.run(8); ok(p.systems.engines === 1, 'engines whole'); ok(s.count('systemRepaired') === 1, 'one event'); ok(p.repair.job && p.repair.job !== 'engines', 'next job'); s.run(60); ok(!broken(p).length && p.repair.job === null && p.repair.progress === 0, 'all done'); ok(s.count('systemRepaired') === 3, 'three events');
});
test('the captain sets the first job', () => {
  const s = mk(deep()), p = s.world.player; p.systems.engines = 0.4; p.systems.periscope = 0.7; s.run(2); ok(p.repair.job === 'engines', 'automatic'); ok(s.cmd.setRepair('periscope') !== false, 'accepted'); s.run(0.1); ok(p.repair.job === 'periscope', 'priority respected'); s.run(17); ok(p.systems.periscope === 1 && p.repair.priority === null, 'priority ends with the job'); s.run(0.1); ok(p.repair.job === 'engines', 'back to the engines');
  ok(setRepair(s._S, 'tubes') === false, 'a whole system is refused'); ok(setRepair(s._S, 'nonsense') === false, 'unknown key'); ok(nextRepair(p) === 'engines', 'key R: next'); setRepair(s._S, 'engines'); ok(nextRepair(p) === null, 'key R: then automatic'); setRepair(s._S, null); ok(p.repair.priority === null, 'automatic');
});
test('the flak gun needs a dry deck', () => { const s = mk(deep()), p = s.world.player; p.systems.flak = 0.6; s.run(5); ok(p.systems.flak === 0.6 && p.repair.job === null, 'not under water'); const q = mk(); q.world.player.systems.flak = 0.6; q.run(25); ok(q.world.player.systems.flak === 1, 'on the surface'); });
test('effects apply and end', () => {
  const hold = (key, h, o, sec, f) => { const s = mk(o), p = s.world.player; s.run(sec, () => { if (key) p.systems[key] = h; f?.(s); }); return s; };
  const v0 = hold(null, 1, deep(30, 7), 120).world.player, v1 = hold('engines', 0.2, deep(30, 7), 120).world.player; ok(v1.speed < v0.speed * 0.75 && v1.speed > v0.speed * 0.6, `engines ${(v1.speed / KN).toFixed(1)} of ${(v0.speed / KN).toFixed(1)} kn`);
  const b1 = hold('batteries', 0.2, deep(30, 5), 120).world.player, b0 = hold(null, 1, deep(30, 5), 120).world.player; ok(1 - b1.battery > (1 - b0.battery) * 1.5, 'battery drains faster');
  const fl = (s) => { s.world.player.leak = 0; }, f0 = mk(deep()), f1 = mk(deep()); f0.world.player.flooding = f1.world.player.flooding = 0.3; f0.run(30, () => fl(f0)); f1.run(30, () => { fl(f1); f1.world.player.systems.pumps = 0; }); ok(f1.world.player.flooding > f0.world.player.flooding + 0.05, 'pumps slower'); ok(f1.world.player.flooding < 0.3, 'pumps still work');
  const load = (h) => { const s = mk(), p = s.world.player; s.cmd.fireTorpedo({ bearing: 0 }); s.run(2); const t0 = s.world.t; s.run(200, () => { p.systems.tubes = h; if (!s.at && p.tubes.every((t) => t.state === 'ready')) s.at = s.world.t - t0; }); return s.at; }, a = load(1), b = load(0.2); ok(b > a * 1.6 && b < a * 2.6, `loading ${a?.toFixed(0)} s, broken ${b?.toFixed(0)} s`);
  const s = mk(deep(13)), p = s.world.player; s.cmd.setScope(true); s.run(4); ok(p.scope === 1, 'scope up'); p.systems.periscope = 0.1; s.run(1); ok(!p.scopeWanted && p.scope < 1, 'stuck: it comes down'); s.run(60); ok(p.systems.periscope === 1, 'repaired'); s.cmd.setScope(true); s.run(4); ok(p.scope === 1, 'works again'); ok(JAMMED > 0 && power({}, 'engines') === 1, 'a world without systems runs');
});
test('deterministic by seed', () => {
  const go = (seed) => { const s = mk(deep(30, 5), seed), p = s.world.player, out = []; for (let i = 0; i < 6; i++) { damagePlayer(s._S, 0.05 + 0.02 * i, i & 1 ? 'depth charges' : 'gunfire', 0); s.run(6); out.push(SYSTEMS.map((k) => p.systems[k].toFixed(5)).join(), p.repair.job, p.x.toFixed(4), p.battery.toFixed(6)); } return out.join('|'); };
  ok(go(3) === go(3), 'same seed, same story'); const s = mk(), a = mk(), r = s._S.rng, q = a._S.rng; for (let i = 0; i < 20; i++) damageSystems(s._S, 0.2, 'bombs'); ok(r() === q(), 'the shared random stream is not used');
});
console.log(fails ? `${fails} of ${n} checks FAILED` : `all ${n} checks ok`); process.exit(fails ? 1 : 0);
