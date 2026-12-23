// Damage and loss of ships: parts that fall, fire sites, oil, survivors. node test/loss.test.mjs
import { createSim } from '../src/sim/sim.js';
import { SCENARIOS } from '../src/world/scenarios.js';
import { damageShip, hitByTorpedo } from '../src/sim/damage.js';
import { partsOf, MAX_SITES, MAX_SLICKS, spillOil, igniteOil, burnTime } from '../src/sim/structure.js';
import { MAX_SURVIVORS, RESCUE } from '../src/sim/survivors.js';
import { localToWorld } from '../src/core/math.js';
import { shipUniforms } from '../src/models/shipmaterial.js';
let n = 0, bad = 0; const ok = (c, m) => { n++; if (!c) { bad++; console.log('  FAIL', m); } };
const waves = { heightAt: () => 0, hullPose: () => ({ y: 0, pitch: 0, roll: 0 }), hs: 1, windDir: 1, time: 0, update() {} };
const mkBus = () => { const m = new Map(); return { on(k, f) { (m.get(k) || m.set(k, []).get(k)).push(f); return () => {}; }, emit(k, d) { for (const f of m.get(k) || []) f(d); } }; };
function make(ships, seed = 1, extra = {}) {
  const bus = mkBus(), log = {}; for (const k of ['shipCollapse', 'slickLit', 'survivorsSeen', 'survivorsRescued', 'shipSunk', 'shipSinking', 'message', 'crew']) bus.on(k, (d) => (log[k] || (log[k] = [])).push(d));
  const sim = createSim({ id: 'losstest', env: 'tropic', seaDepth: 3000, player: { x: 0, z: 0, heading: 0, depth: 0, telegraph: 2 }, torpedoes: 4, gunAmmo: 60, bow: 4, stern: 1, objectives: [{ id: 'a', text: '', kind: 'sinkTonnage', amount: 1e9 }], limit: 50000, ships: ships.map(([type, nation, x, z], i) => ({ type, nation, name: 'SS Test ' + i, x, z, heading: 1, speed: 0, anchored: false, role: 'convoy', isTarget: true })), ...extra }, { waves, bus, seed });
  return { sim, w: sim.world, S: sim._S, bus, log, run(t) { for (let i = 0; i < t * 20; i++) sim.step(1 / 20); } };
}
const kill = (o, s, rel = 0.1) => damageShip(o.S, s, 1e5, { x: s.x, y: 0, z: s.z }, { torpedo: true, side: 1, rel });

{ // a ship that nobody has hit: nothing leans, nothing is crushed, no soot
  const U = shipUniforms(); ok(U.uPrtA.value.every((v) => v.w === 0), 'parts of a new ship stand upright'); ok(U.uPrtB.value.every((v) => v.z === 1 && v.w === 0), 'parts of a new ship have their full height');
  ok(U.uBurn.value.every((v) => v.w === 0), 'a new ship has no burn marks'); ok(U.uTur.value.every((v) => v.z === 0 && v.w === 1), 'turrets of a new ship are at rest');
}
{ // parts
  for (const [t, nat] of [['cargo', 'uk'], ['tanker', 'uk'], ['battleship', 'uk'], ['carrier', 'jp'], ['destroyer', 'it'], ['corvette', 'jp'], ['patrol', 'uk'], ['liner', 'it']]) ok(partsOf({ type: t, nation: nat }).some((p) => p.key === 'mast') && partsOf({ type: t, nation: nat }).some((p) => p.key === 'bridge'), 'parts of ' + t);
  const o = make([['cargo', 'uk', 3000, 0]]), s = o.w.ships[0], shell = () => { const f = partsOf(s).find((p) => p.key === 'funnel'), q = localToWorld(s, 2, f.f); s.hp = s.maxHp; s.damage.push({ fwd: f.f, right: 2, size: 0.18 }); damageShip(o.S, s, 4, { x: q.x, y: 13, z: q.z }, { side: 1, rel: 0 }); };
  shell(); ok(s.parts.funnel < 1 && s.parts.funnel > 0, 'one shell shakes the funnel ' + s.parts.funnel); ok(s.damage[0].up === 13, 'height of the hit is kept'); for (let i = 0; i < 9; i++) shell(); ok(s.parts.funnel === 0, 'shells bring the funnel down'); ok(o.log.shipCollapse?.filter((e) => e.part === 'funnel').length === 1, 'one event per part'); ok(s.parts.mast === 1, 'a mast 30 m away stands');
  let fell = 0; for (let i = 0; i < 20; i++) { const a = make([['cargo', 'uk', 3000, 0]], i + 1, { id: 'l' + i }), q = a.w.ships[0], p = localToWorld(q, 6, 30); hitByTorpedo(a.S, q, p.x, p.z, 3); if (q.parts.mast === 0) fell++; } ok(fell > 3 && fell < 20, 'torpedo under the mast fells it now and then ' + fell);
  const c = make([['carrier', 'jp', 3000, 0]]), v = c.w.ships[0]; for (let i = 0; i < 40; i++) { v.hp = v.maxHp; const p = localToWorld(v, 12, 45); damageShip(c.S, v, 20, { x: p.x, y: 20, z: p.z }, {}); } ok(v.parts.bridge === 0 && v.parts.mast === 0, 'the mast falls with the island that carries it');
}
{ // fires, survivors, rescue
  const o = make([['liner', 'it', 600, 0]]), s = o.w.ships[0]; s.fire = 0.8; for (let i = 0; i < 30; i++) { s.damage.push({ fwd: (i % 9 - 4) * 15, right: 3, size: 0.18 }); damageShip(o.S, s, 0.1, { x: s.x + i, y: 9, z: s.z + i * 3 }, {}); } o.run(60); ok(s.fires.length >= 2 && s.fires.length <= MAX_SITES, 'fire sites ' + s.fires.length);
  const hp = o.w.objectives?.map((q) => q.done); kill(o, s); o.run(400); const L = o.w.survivors; ok(L.length >= 5, 'boats leave the liner ' + L.length); ok(L.some((q) => q.kind === 'lifeboat') && L.some((q) => q.kind === 'raft'), 'kinds'); ok(o.log.survivorsSeen?.length === 1, 'seen once'); ok(L.every((q) => Number.isFinite(q.x + q.z + q.heading) && q.shipName === 'SS Test 0'), 'finite');
  const b = L.find((q) => q.kind === 'lifeboat'), p = o.w.player; ok(Math.hypot(b.x - s.x, b.z - s.z) > 25, 'the boat rows clear'); p.speed = 0; p.x = b.x + 30; p.z = b.z; p.depth = 20; o.S.sv.hold = 0; const r0 = o.w.stats.rescued;
  const st = (surf, speed, t) => { for (let i = 0; i < t * 20; i++) { p.x = b.x + 30; p.z = b.z; Object.assign(p, { depth: surf ? 0 : 30, surfaced: surf, speed }); o.S._sv(1 / 20); } }; const { stepSurvivors } = await import('../src/sim/survivors.js'); o.S._sv = (dt) => stepSurvivors(o.S, dt);
  st(false, 0, 10); ok(o.w.stats.rescued === r0 && !b.rescued, 'no rescue submerged'); st(true, 5, 10); ok(!b.rescued, 'no rescue at speed'); st(true, 0.5, RESCUE.hold + 2); ok(b.rescued && o.w.stats.rescued > 0, 'rescue works ' + o.w.stats.rescued); ok(o.log.survivorsRescued?.length >= 1 && o.log.survivorsRescued.reduce((a, e) => a + e.people, 0) === o.w.stats.rescued, 'event and counter agree');
  const k = o.w.stats.rescued; const only = o.w.survivors.filter((q) => !q.rescued && Math.hypot(q.x - p.x, q.z - p.z) < 60).length; st(true, 0.5, 6); if (!only) ok(o.w.stats.rescued === k, 'nobody is counted twice'); void hp;
}
{ // oil
  const o = make([['tanker', 'uk', 3000, 0], ['corvette', 'uk', 9000, 0]]), s = o.w.ships[0]; kill(o, s); ok(o.w.slicks.length === 1, 'a tanker leaves oil'); const v = o.w.slicks[0]; o.S.world.ships.forEach((q) => { q.fire = 0; }); v.litT = -1; v.lit = 0; o.run(5); const r1 = v.r; for (const q of o.w.ships) q.fire = 0; o.run(3); ok(v.r > r1, 'it spreads');
  if (v.litT < 0) { igniteOil(o.S, v.x + 500, v.z, 20); ok(v.litT < 0, 'far flames do not reach it'); igniteOil(o.S, v.x, v.z, 20); } ok(o.log.slickLit?.length === 1, 'slickLit once'); o.run(30); ok(v.lit > 0.9, 'burns ' + v.lit); o.run(burnTime(v) + 5); ok(!o.w.slicks.includes(v), 'burns out');
  for (let i = 0; i < 60; i++) spillOil(o.S, { ...s, id: 100 + i, x: i * 400, z: 5000, ai: { rel: 0 } }, 0, 0, true); ok(o.w.slicks.length <= MAX_SLICKS, 'slicks bounded');
}
{ // many losses at once
  const T = ['liner', 'cargo', 'tanker', 'battleship', 'carrier', 'destroyer']; const o = make(Array.from({ length: 24 }, (_, i) => [T[i % 6], T[i % 6] === 'carrier' ? 'jp' : T[i % 6] === 'liner' ? 'it' : 'uk', 2000 + (i % 6) * 700, i * 500])); for (const s of [...o.w.ships]) kill(o, s, 0); let ms = 0, md = 0; for (let k = 0; k < 40; k++) { o.run(15); ms = Math.max(ms, o.w.survivors.length); md = Math.max(md, o.w.slicks.length); } ok(ms <= MAX_SURVIVORS && ms > 10, 'survivors bounded ' + ms); ok(md <= MAX_SLICKS && md > 3, 'slicks bounded ' + md);
  o.run(700); ok(o.w.slicks.length === 0, 'oil goes'); ok(o.S.sv.plans.length === 0, 'no plans left');
}
{ // a mission runs the same with and without all of this
  const play = (id, seed, on) => { const sc = SCENARIOS.find((s) => s.id === id) || SCENARIOS[1], bus = mkBus(), log = []; const sim = createSim({ ...sc, ...(on ? {} : { lossDetail: false }) }, { waves, bus, seed }); const S = sim._S; bus.on('shipSunk', (e) => log.push([e.ship.name, +sim.world.t.toFixed(2)]));
    for (let i = 0; i < 20 * 700; i++) { if (i % 1200 === 400) { const s = sim.world.ships.filter((q) => q.state !== 'sunk' && q.state !== 'sinking' && !q.escort)[0]; if (s) { const p = localToWorld(s, s.beam / 2, s.length * 0.2); hitByTorpedo(S, s, p.x, p.z, 3); } } if (i % 700 === 300) { const s = sim.world.ships.find((q) => q.hp > 0 && !q.sink); if (s) { s.fire = Math.min(1, s.fire + 0.3); damageShip(S, s, 8, { x: s.x, y: 8, z: s.z }, { side: 1, rel: 0 }); } } sim.step(1 / 20); }
    return JSON.stringify({ log, ton: sim.world.stats.tonnage, hp: sim.world.ships.map((s) => [s.name, s.hp, s.state, s.x, s.z]), p: [sim.world.player.hull, sim.world.player.x], rng: S.rng() }); };
  for (const id of SCENARIOS.map((s) => s.id).filter((q) => /sc.?7/i.test(q)).concat(SCENARIOS[1].id, SCENARIOS[2].id)) for (const seed of [4, 9]) { const a = play(id, seed, true), b = play(id, seed, false); ok(a === b, `${id} seed ${seed} the same with and without`); if (seed === 4) console.log('  ' + id, JSON.parse(a).ton, 't', JSON.parse(a).log.length, 'sunk'); }
}
console.log(bad ? `${bad} of ${n} FAILED` : `all ${n} checks ok`); process.exit(bad ? 1 : 0);
