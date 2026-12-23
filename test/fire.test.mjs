// node test/fire.test.mjs : the fire button and what each weapon does with it
import { createSim } from '../src/sim/sim.js'; import { Bus } from '../src/core/bus.js'; import { DEG, bearingTo, dist2d, wrapPi } from '../src/core/math.js'; import { GUN, elevationFor } from '../src/sim/weapons.js';
let fails = 0, n = 0; const ok = (c, m) => { n++; if (!c) { fails++; console.log('FAIL', m); } };
const ship = (type, x, z, deg = 0, speed = 0) => ({ type, nation: 'uk', name: 'S', x, z, heading: deg * DEG, speed, anchored: !speed, role: speed ? 'convoy' : 'anchored', isTarget: true });
const mk = (o = {}, seed = 1) => { const bus = new Bus(), log = [], s = createSim({ id: 't', title: 't', date: '1 June 1943', boat: 'type7', env: 'tropic', terrain: null, seaDepth: 2000, player: { x: 0, z: 0, heading: 0, depth: 0, telegraph: 3 }, torpedoes: 6, gunAmmo: 60, bow: 4, stern: 1, ships: [ship('cargo', 9000, 9000)], objectives: [{ id: 'a', text: 'Sink', kind: 'sinkCount', amount: 1 }], ...o }, { bus, seed }); bus.on('*', (d, t) => log.push([t, d]));
  s.count = (t) => log.filter((e) => e[0] === t).length; s.said = (re) => log.some((e) => e[0] === 'message' && re.test(e[1].text)); s.run = (t, f) => { const e = s.world.t + t; while (s.world.t < e) { f?.(); s.step(1 / 60); } }; return s; };
{ // torpedoes
  let s = mk(), p = s.world.player; ok(p.salvo === 1, 'salvo of one'); ok(s.cmd.fireTorpedo({ bearing: 0 }), 'fires'); s.run(2, () => s.cmd.fireTorpedo({ bearing: 0 })); ok(s.count('torpedoFired') === 1, 'fast taps: one torpedo, not ' + s.count('torpedoFired')); s.run(1); ok(s.cmd.fireTorpedo({ bearing: 0 }), 'next shot'); s.run(0.1); ok(s.count('torpedoFired') === 2, 'second torpedo');
  s = mk(); s.cmd.cycleSalvo(); s.cmd.fireTorpedo({ bearing: 0 }); s.run(3, () => s.cmd.fireTorpedo({ bearing: 0 })); ok(s.count('torpedoFired') === 2, 'salvo of two');
  s = mk(); s.cmd.cycleSalvo(); s.cmd.cycleSalvo(); s.cmd.fireTorpedo({ bearing: 0 }); s.run(1.4); s._S.world.player.depth = 40; s.run(4); ok(s.count('torpedoFired') === 2, 'salvo stops when too deep ' + s.count('torpedoFired')); ok(s.world.player.tubes.filter((t) => t.state === 'ready').length === 3, 'the rest stays in the tubes');
  for (const [z, re] of [[-9500, /^Out of range/], [-200, /^Too close/]]) { s = mk({ ships: [ship('cargo', 0, z, 90)] }); s.cmd.lock(s.world.ships[0].id); s.run(1); ok(!s.cmd.fireTorpedo({}) && s.said(re) && !s.world.torpedoes.length, 'no wasted shot ' + z); }
  for (const R of [800, 1300, 2000]) { let hit = 0; const N = 40; for (let k = 0; k < N; k++) { s = mk({ ships: [ship('cargo', -120, -R, 90, 8)] }, k + 1); const t = s.world.ships[0]; p = s.world.player; s.cmd.lock(t.id); s.run(16, () => { s.cmd.setView({ mode: 'periscope', bearing: bearingTo(p, t), fov: 0.3 }); }); s.cmd.fireTorpedo({}); s.run(170); if (s.world.stats.hits + (s.world.stats.duds || 0)) hit++; }
    console.log(`  one torpedo, freighter at 8 kn, ${R} m: ${hit}/${N}`); ok(hit / N >= (R < 1500 ? 0.75 : 0.4), 'accuracy ' + R); }
}
{ // deck gun
  const aim = (s, on = 0) => { const p = s.world.player, t = s.world.ships[0], m = s.gunMuzzle(); s.cmd.aimGun(bearingTo(m, t) + on, elevationFor(dist2d(m, t), GUN.v0, m.y - 5)); }, T = { ships: [ship('cargo', 700, -700, 45)] };
  let s = mk(T), p = s.world.player; s.cmd.manGun(true); s.run(0.05, () => aim(s)); s.cmd.triggerGun(true); s.cmd.triggerGun(false); s.run(0.3, () => aim(s)); ok(s.count('gunFired') === 0, 'waits for the barrel'); s.run(3, () => aim(s)); ok(s.count('gunFired') === 1, 'one press, one shell'); ok(s.count('shellHit') === 1, 'and it hits');
  s.run(4, () => aim(s)); s.cmd.triggerGun(true); s.run(11, () => aim(s)); s.cmd.triggerGun(false); ok(s.count('gunFired') === 5, 'held: a shell after each reload ' + s.count('gunFired')); s.run(5, () => aim(s)); ok(s.count('gunFired') === 5, 'stops'); ok(s.world.stats.shellHits >= 4, 'hits ' + s.world.stats.shellHits);
  s.cmd.triggerGun(true); s.run(0.1); s.cmd.manGun(false); s.run(0.1); s.cmd.manGun(true); s.run(6, () => aim(s)); ok(s.count('gunFired') <= 6, 'trigger is free after the crew left');
  s = mk({ ships: [ship('cargo', 0, 900, 90)] }); s.cmd.manGun(true); s.run(8, () => aim(s)); s.cmd.triggerGun(true); s.run(1, () => aim(s)); ok(s.count('gunFired') === 0 && s.said(/tower/), 'not through the tower');
}
{ // flak
  let s = mk(), p = s.world.player; s.cmd.manFlak(true); s.cmd.aimFlak(p.heading + Math.PI, 0.5); s.run(1); s.cmd.fireFlak(true); s.cmd.fireFlak(false); s.run(1); ok(s.count('flakFired') === 3, 'a tap is a short burst ' + s.count('flakFired'));
  s.cmd.fireFlak(true); s.run(2); s.cmd.fireFlak(false); const c = s.count('flakFired'); ok(c >= 16 && c <= 19, 'held fire ' + c); s.run(1); ok(s.count('flakFired') === c, 'stops at once');
}
void wrapPi; console.log(fails ? `${fails} of ${n} checks failed` : `all ${n} checks ok`); process.exit(fails ? 1 : 0);
