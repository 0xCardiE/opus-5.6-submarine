// node test/sim.test.mjs : unit tests of the simulation
import { createSim } from '../src/sim/sim.js';
import { Bus } from '../src/core/bus.js';
import { createTerrain } from '../src/world/terrain.js';
import { SCENARIOS } from '../src/world/scenarios.js';
import { DEG, KN, wrapPi, bearingTo, dist2d, headingVec } from '../src/core/math.js';
import { solveIntercept, elevationFor, GUN } from '../src/sim/weapons.js';
import { dropCharge } from '../src/sim/weapons.js';
let fails = 0, n = 0; const ok = (c, m) => { n++; if (!c) { fails++; console.log('FAIL', m); } }, test = (name, f) => { try { f(); } catch (e) { fails++; console.log('FAIL', name, e.stack); } };
const base = (o = {}) => ({ id: 't', title: 't', date: '1 June 1943', boat: 'type7', env: 'tropic', terrain: null, seaDepth: 2000, player: { x: 0, z: 0, heading: 0, depth: 0, telegraph: 2 }, torpedoes: 6, gunAmmo: 60, bow: 4, stern: 1, ships: [], objectives: [{ id: 'a', text: 'Sink', kind: 'sinkCount', amount: 1 }], limit: 16000, ...o });
const ship = (type, x, z, hdg = 0, kn = 0, o = {}) => ({ type, nation: 'uk', name: type + x, x, z, heading: hdg * DEG, speed: kn, anchored: kn === 0, role: kn === 0 ? 'anchored' : 'convoy', isTarget: true, ...o });
const mk = (o, seed = 1) => { const bus = new Bus(), log = []; const sim = createSim(base(o), { bus, seed }); bus.on('*', (d, t) => log.push([t, d, sim.world.t])); sim.log = log; sim.count = (t) => log.filter((e) => e[0] === t).length; sim.run = (s, f) => { const e = sim.world.t + s; while (sim.world.t < e) { f?.(); sim.step(0.05); } }; return sim; };
const far = [ship('cargo', 12000, 0, 90, 0)]; // something that keeps the mission open

test('dive and depth keeping', () => {
  const s = mk({ ships: far, player: { x: 0, z: 0, heading: 0, depth: 0, telegraph: 7 } }); const p = s.world.player; s.run(60); ok(p.speed / KN > 13, 'surface speed ' + p.speed / KN);
  s.cmd.dive(); const t0 = s.world.t; while (p.depth < 13 && s.world.t < t0 + 200) s.step(0.05); const dt = s.world.t - t0; ok(dt > 26 && dt < 38, 'crash dive time ' + dt.toFixed(1)); console.log('  crash dive to 13 m:', dt.toFixed(1), 's');
  s.run(120); ok(Math.abs(p.depth - 80) < 2, 'at 80 m ' + p.depth); s.cmd.periscopeDepth(); let min = 99; s.run(220, () => { min = Math.min(min, p.depth); }); ok(Math.abs(p.depth - 13) < 0.5, 'periscope depth ' + p.depth); ok(min > 11, 'overshoot ' + min); ok(p.speed / KN < 8 && p.speed / KN > 6.5, 'submerged speed ' + p.speed / KN);
  ok(s.cmd.setScope(true), 'scope'); s.run(4); ok(p.scope === 1, 'scope up'); s.cmd.setDepth(40); s.run(20); ok(p.scope < 0.1, 'scope comes down when deep'); ok(!s.cmd.setScope(true), 'no scope when deep'); s.cmd.surface(); s.run(120); ok(p.surfaced, 'surfaced'); ok(s.count('dive') === 1 && s.count('surface') === 1 && s.count('blowBallast') === 1, 'events');
});
test('steering', () => {
  const s = mk({ ships: far, player: { x: 0, z: 0, heading: 0, depth: 13, telegraph: 5 } }); const p = s.world.player; s.cmd.steerTo(90 * DEG); let over = 0; s.run(150, () => { over = Math.max(over, wrapPi(p.heading - 90 * DEG)); s.cmd.setRudder(0); }); ok(Math.abs(wrapPi(p.heading - 90 * DEG)) < DEG, 'course ' + p.heading / DEG); ok(over < 6 * DEG, 'over ' + over / DEG);
  s.cmd.setRudder(1); ok(p.orderedHeading === null, 'manual cancels'); s.run(20); ok(p.yawRate > 0.01, 'turns to starboard');
});
test('intercept solution hits a moving ship', () => {
  let hit = 0, N = 0; for (let k = 0; k < 24; k++) { const h = k * 15, s = mk({ ships: [ship('cargo_large', 300 - k * 30, -1400, h, 9)] }, k + 5); const p = s.world.player, t = s.world.ships[0]; s.cmd.setView({ mode: 'bridge', bearing: 0, fov: 0.3 }); s.cmd.lock(t.id);
    s.run(24, () => { s.cmd.setView({ bearing: bearingTo(p, t) }); s.cmd.steerTo(p.tdc.solution ? p.tdc.solution.bearing : 0); }); if (!p.tdc.solution.ok) continue; N++; s.cmd.cycleSalvo(); s.cmd.fireTorpedo({}); s.run(130); if (s.world.stats.hits + (s.world.stats.duds || 0) > 0) hit++; }
  console.log('  salvo of 2 at 9 kn freighter, 1400 m:', hit, '/', N); ok(N >= 18, 'solutions ' + N); ok(hit / N > 0.7, 'hit rate');
});
test('gyro limit', () => { const s = mk({ ships: [ship('cargo', 1500, 0)], stern: 0 }); const p = s.world.player; s.cmd.lock(1); s.run(1); ok(!p.tdc.solution.ok && p.tdc.solution.reason.startsWith('Turn the boat'), p.tdc.solution.reason); ok(s.cmd.fireTorpedo({}) === false, 'refused'); ok(!s.world.torpedoes.length, 'no fish'); ok(s.log.some((e) => e[0] === 'message' && /Turn the boat/.test(e[1].text)), 'message'); });
test('arming run and reload', () => { const s = mk({ ships: [ship('cargo', 0, -180, 90)] }); s.cmd.fireTorpedo({ bearing: 0 }); s.run(30); ok(s.count('torpedoDud') === 1 && s.count('torpedoHit') === 0, 'dud when close'); s.run(12); ok(s.world.player.tubes.every((t) => t.state === 'ready') && s.world.player.torpedoes === 5, 'reloaded'); });
test('torpedoes sink ships and the mission ends', () => {
  const modes = {}; for (let k = 0; k < 30; k++) { const s = mk({ ships: [ship('cargo', 0, -900, 90)] }, k + 1); s.cmd.cycleSalvo(); s.cmd.cycleSalvo(); s.cmd.lock(1); s.run(8); s.cmd.fireTorpedo({}); const sh = s.world.ships[0]; let y = 0; s.run(330, () => { if (sh.sink) y = Math.min(y, sh.sink.y); }); if (sh.sink) { modes[sh.sink.mode] = (modes[sh.sink.mode] || 0) + 1; ok(sh.sink.duration >= 38 && sh.sink.duration <= 150, 'duration'); ok(y < -20, 'goes under'); ok(s.world.ships.length === 0, 'culled'); ok(s.world.status === 'won', 'won ' + s.world.status); ok(s.count('missionEnd') === 1 && s.count('shipSunk') === 1, 'one end'); } }
  console.log('  ways to sink:', JSON.stringify(modes)); ok(Object.keys(modes).length >= 4, 'variety');
});
test('deck gun', () => {
  let hits = []; for (let k = 0; k < 6; k++) { const s = mk({ ships: [ship('cargo', 1500, 0, 0)] }, k + 1), p = s.world.player; ok(s.cmd.manGun(true), 'man'); let sunkAt = 0; s.run(260, () => { const m = s.gunMuzzle(), t = s.world.ships[0]; if (!t || t.sink) { sunkAt ||= s.world.stats.shellHits; return; } s.cmd.aimGun(bearingTo(m, t), elevationFor(dist2d(m, t), GUN.v0, m.y - 5)); if (Math.abs(wrapPi(p.heading + p.gun.yaw - bearingTo(m, t))) < 0.004) s.cmd.fireGun(); }); hits.push(sunkAt); }
  console.log('  shell hits to sink a freighter:', hits.join(' ')); ok(hits.every((h) => h >= 6 && h <= 20), 'hits');
  const s = mk({ ships: far, player: { x: 0, z: 0, heading: 0, depth: 13, telegraph: 2 } }); ok(!s.cmd.manGun(true), 'not under water');
});
test('depth charge damage by distance', () => {
  const at = (r) => { let q = 0; for (let k = 0; k < 10; k++) { const s = mk({ ships: [...far, ship('destroyer', 5000, 5000, 0, 0)], player: { x: 0, z: 0, heading: 0, depth: 60, telegraph: 2 } }, k + 1); s.world.depthCharges.push({ id: 1, x: r, y: -60, z: 0, vx: 0, vz: 0, vy: 0, state: 'sinking', set: 61, sink: 4, alive: true }); s.run(1); q += 1 - s.world.player.hull; } return q / 10; };
  const a = [3, 10, 18, 30, 50, 80].map(at); console.log('  hull lost at 3/10/18/30/50/80 m:', a.map((x) => x.toFixed(3)).join(' ')); ok(a[0] > 0.5 && a[1] > 0.1 && a[1] < 0.4 && a[2] < a[1] && a[5] === 0, 'curve');
});
test('hunted boat that does nothing', () => { // straight at half speed, 60 m deep, two destroyers have contact
  const T = [], first = []; for (let k = 0; k < 48; k++) { const s = mk({ ships: [...far, ship('destroyer', 1500, -300, 270, 12, { role: 'patrol', isTarget: false }), ship('destroyer', -1700, 200, 90, 12, { role: 'patrol', isTarget: false })], player: { x: 0, z: 0, heading: 0, depth: 60, telegraph: 5 } }, k + 1); let f = 0; s.run(900, () => { if (!f && s.count.dc === undefined && s.world.depthCharges.length) f = s.world.t; }); const d = s.log.find((e) => e[0] === 'playerDestroyed'); T.push(d ? d[2] : 9999); first.push(f); }
  const alive300 = T.filter((t) => t > 300).length; console.log('  first attack', first.map((x) => x | 0).sort((a, b) => a - b)[24], 's, lost at', T.map((x) => x | 0).sort((a, b) => a - b).join(' ')); ok(T.filter((t) => t < 9999).length >= 11, 'a passive boat dies often') /* measured: 37 % of 160 battles */; ok(alive300 >= 30, 'but not at once');
});
test('silent and deep boat gets away', () => {
  let away = 0; for (let k = 0; k < 16; k++) { const s = mk({ ships: [...far, ship('destroyer', 1500, -300, 270, 12, { role: 'patrol', isTarget: false })], player: { x: 0, z: 0, heading: 0, depth: 50, telegraph: 6 } }, k + 1), p = s.world.player, d = s.world.ships[1]; s.run(100); s.cmd.setDepth(130); s.cmd.toggleSilent(); s.cmd.setTelegraph(4); let b = 0; s.run(1000, () => { const r = dist2d(d, p); if (r < 260 && d.state === 'attack' && s.world.t > b) { b = s.world.t + 40; s.cmd.steerTo(d.heading + (k % 2 ? 1.6 : -1.6)); } }); if (!p.destroyed && s.world.alert <= 2 && s.world.detection < 0.9) away++; } console.log('  escaped', away, '/ 16'); ok(away >= 9, 'escape is possible');
});
test('detection ranges', () => {
  const T = (env, r, o) => { let q = 0; for (let k = 0; k < 6; k++) { const s = mk({ env, ships: [ship('corvette', r, 0, 0, 0)], player: { x: 0, z: 0, heading: 0, telegraph: 2, ...o } }, k + 1); if (o.depth === 13) s.cmd.setScope(true); s.run(60); if (s.world.stats.timesDetected) q++; } return q; };
  ok(T('tropic', 5000, { depth: 0 }) === 6, 'surfaced by day at 5 km'); ok(T('moonlit', 1700, { depth: 0 }) === 0, 'surfaced at night at 1700 m'); ok(T('moonlit', 500, { depth: 0 }) === 6, 'surfaced at night at 500 m'); ok(T('tropic', 1100, { depth: 13 }) === 0, 'scope at 1100 m'); ok(T('tropic', 400, { depth: 13 }) >= 5, 'scope kept up at 400 m'); ok(T('moonlit', 500, { depth: 13 }) === 0, 'scope at night at 500 m');
});
test('contacts always have a heading', () => { const s = mk({ ships: [ship('cargo', 3000, -1000, 40, 8), ship('destroyer', 2500, -800, 40, 10, { role: 'escort-ahead' })], player: { x: 0, z: 0, heading: 0, depth: 30, telegraph: 4 } }); ok(s.world.contacts.length === 2, 'initial'); s.run(5); const e0 = Math.abs(wrapPi(s.world.contacts[0].heading - s.world.ships[0].heading)); s.run(120, () => { for (const c of s.world.contacts) if (!Number.isFinite(c.heading) || !Number.isFinite(c.range)) throw new Error('bad contact'); }); const c = s.world.contacts[0], t = s.world.ships[0]; ok(Math.abs(wrapPi(c.heading - t.heading)) <= e0 + 0.01, 'converges'); ok(Math.abs(wrapPi(c.bearing - bearingTo(s.world.player, t))) < 6 * DEG, 'bearing'); ok(c.source === 'hydrophone', c.source); });
test('crush, air and grounding', () => {
  const s = mk({ ships: far, player: { x: 0, z: 0, heading: 0, depth: 150, telegraph: 5 } }); s.cmd.setDepth(230); s.run(900); ok(s.world.status === 'lost' && s.count('crush') > 3, 'crushed ' + s.world.player.depth); ok(s.count('playerDestroyed') === 1 && s.count('missionEnd') === 1, 'once');
  const sc = SCENARIOS.find((q) => q.terrain === 'scapa'), bus = new Bus(); let g = 0; bus.on('grounded', () => g++); const m = createSim({ ...sc, player: { ...sc.player, heading: 0, telegraph: 6 } }, { terrain: createTerrain(sc), bus, seed: 2 }); while (m.world.t < 150) m.step(0.05); ok(g > 0 && !m.world.player.destroyed, 'grounded'); 
});
test('speed with 20 ships, no waves, big dt', () => { const L = []; for (let i = 0; i < 20; i++) L.push(ship(i % 4 ? 'cargo' : 'destroyer', -2000 + (i % 5) * 700, -3000 + (i / 5 | 0) * 700, 60, 8, { name: 'S' + i, role: i % 4 ? 'convoy' : 'escort-flank' })); const s = mk({ ships: L, env: 'moonlit' }); s.log.length = 0; const t0 = performance.now(); let k = 0; while (k < 20000) { s.step(0.05); k++; } const ms = (performance.now() - t0) / k; console.log('  ', ms.toFixed(4), 'ms per step'); ok(ms < 0.3, 'slow'); s.step(0.4); ok(Math.abs(s.world.t - 1000.4) < 0.01, 'splits long steps'); });
console.log(fails ? `${fails} of ${n} checks failed` : `all ${n} checks ok`); process.exit(fails ? 1 : 0);
