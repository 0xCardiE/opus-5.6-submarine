// Headless captains that play every mission. node test/simbot.mjs [runs] [scenarioId] [-v]
import { createSim } from '../src/sim/sim.js';
import { SCENARIOS } from '../src/world/scenarios.js';
import { createTerrain } from '../src/world/terrain.js';
import { Bus } from '../src/core/bus.js';
import { wrapPi, wrap2pi, DEG, KN, bearingTo, dist2d, clamp } from '../src/core/math.js';
const args = process.argv.slice(2), verbose = args.includes('-v'), only = args.find((a) => /^[a-z]/.test(a)), RUNS = +(args.find((a) => /^\d+$/.test(a)) || 12);

/** A* on a coarse grid with a cost near the shore; returns waypoints */
const grids = new Map();
function path(terrain, key, a, b, need = 7.5, avoid = []) {
  const C = 50, N = 460, O = -11500; let g = grids.get(key + need);
  if (!g) { g = new Float32Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = O + i * C, z = O + j * C; let c = 0; const d = -terrain.heightAt(x, z); if (d < need) c = -1; else { for (const [u, v] of [[C, 0], [-C, 0], [0, C], [0, -C], [35, 35], [-35, 35], [35, -35], [-35, -35]]) if (-terrain.heightAt(x + u, z + v) < need) c += 2.5; if (d < 16) c += 0.4; } g[j * N + i] = c; } grids.set(key + need, g); }
  const danger = (i, j) => { let c = 0; for (const e of avoid) { const d = Math.hypot(O + i * C - e.x, O + j * C - e.z); if (d < e.r) c += 9 * (1 - d / e.r); } return c; };
  const id = (p) => Math.round((p.z - O) / C) * N + Math.round((p.x - O) / C), s = id(a), e = id(b), G = new Map([[s, 0]]), from = new Map(), heap = [[0, s]];
  const push = (n) => { heap.push(n); let i = heap.length - 1; while (i && heap[(i - 1) >> 1][0] > heap[i][0]) { const q = (i - 1) >> 1;[heap[i], heap[q]] = [heap[q], heap[i]]; i = q; } };
  const pop = () => { const r = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let m = i; for (const k of [2 * i + 1, 2 * i + 2]) if (k < heap.length && heap[k][0] < heap[m][0]) m = k; if (m === i) break;[heap[i], heap[m]] = [heap[m], heap[i]]; i = m; } } return r; };
  while (heap.length) { const [, k] = pop(); if (k === e) break; const gx = k % N, gz = (k / N) | 0; for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dz) continue; const x = gx + dx, z = gz + dz; if (x < 0 || z < 0 || x >= N || z >= N) continue; const q = z * N + x; if (g[q] < 0 && q !== e) continue; const c = G.get(k) + Math.hypot(dx, dz) * (1 + Math.max(0, g[q]) + danger(x, z)); if (c < (G.get(q) ?? 1e9)) { G.set(q, c); from.set(q, k); push([c + Math.hypot(x - e % N, z - ((e / N) | 0)), q]); } } }
  const out = []; for (let k = e; k !== undefined && k !== s; k = from.get(k)) out.push({ x: O + (k % N) * C, z: O + ((k / N) | 0) * C }); return out.reverse();
}

function competent(sim, sc, terrain) {
  const { world: w, cmd } = sim, p = w.player, st = { mode: 'approach', scopeT: 0, tgt: null, fireT: -99, way: null, wi: 0, zigT: 0, fired: new Map() }, port = !terrain.isOpenSea;
  const alive = (s) => s.state !== 'sinking' && s.state !== 'sunk' && s.state !== undefined;
  const view = (b, mode) => cmd.setView({ mode, bearing: b, fov: 0.3 });
  const esc = () => w.contacts.filter((c) => c.escort && c.age < 60);
  const wanted = () => {
    const open = w.objectives.find((o) => o.kind?.startsWith('sink') && !o.optional && o.state === 'open'); if (!open) return null;
    const def = sc.objectives.find((o) => o.id === open.id); let l = w.ships.filter((s) => alive(s) && !s.escort); if (def.kind === 'sinkTarget') l = l.filter((s) => s.name === def.target);
    l = l.filter((s) => { const f = st.fired.get(s.id); return !f || w.t > f; });
    if (port && def.kind === 'sinkCount') l = l.filter((s) => s.x > -500);
    return l.sort((a, b) => score(a) - score(b))[0] || null;
  };
  const score = (s) => dist2d(s, p) * (1 + 0.5 * Math.abs(wrapPi(bearingTo(p, s) - p.heading)) / Math.PI) * (s.hp < s.maxHp ? 0.7 : 1) - (st.tgt === s ? 250 : 0);
  function follow(goal, tele) {
    if (!st.way || dist2d(st.goal, goal) > 200 || w.t > st.replan) { st.replan = w.t + 45; st.goal = { ...goal }; st.way = path(terrain, sc.terrain, p, goal, p.orderedDepth > 5 && p.seaFloor > 20 ? 19 : 7.5, esc().filter((e) => e.range > 300 && e.age < 60).map((e) => ({ x: e.x + Math.sin(e.heading) * e.speed * 60, z: e.z - Math.cos(e.heading) * e.speed * 60, r: 1400 }))); st.wi = 0; if (!st.way.length) st.way = [goal]; }
    while (st.wi < st.way.length - 1 && dist2d(p, st.way[Math.min(st.way.length - 1, st.wi)]) < 110) st.wi++;
    cmd.steerTo(bearingTo(p, st.way[Math.min(st.way.length - 1, st.wi + 1)])); cmd.setTelegraph(tele);
  }
  /** decoy when attacked, then turn away slow and silent; near silence while an escort listens. true = this decides the course and speed */
  function hide(near) {
    const t = w.t, hot = w.alert === 3 && w.detection > 0.7, ear = w.contacts.some((c) => c.stopped && c.range < 2200);
    if (near && hot && near.range < 800 && near.range > 180 && p.depth > 8 && p.decoys && t > (st.decoyT || 0) && cmd.releaseDecoy()) { st.decoyT = t + 100; st.slip = t + 62; const off = wrapPi(near.bearing + Math.PI - p.heading); st.slipH = p.heading + (Math.abs(off) < 0.8 ? 1.2 * (Math.sign(off) || 1) : off); }
    if (t < (st.slip || 0)) { if (!p.silent) cmd.toggleSilent(); cmd.setTelegraph(4); cmd.steerTo(st.slipH); return true; }
    if (ear && !(hot && near && near.range < 420)) { if (!p.silent) cmd.toggleSilent(); cmd.setTelegraph(3); return true; }
    return false;
  }
  function evade() {
    const near = esc().sort((a, b) => a.range - b.range)[0], floor = p.seaFloor; cmd.setScope(false);
    const L = w.layer; if (port) cmd.setDepth(Math.max(0, floor - 9)); else { if (L?.known && !st.cold) { st.cold = true; st.depth = L.depth + 14 + (w.t % 10); } cmd.setDepth(st.depth ||= 125); } // look for the cold layer, then stay under it
    if (hide(near)) return;
    if (near && near.range < 420 && w.alert === 3 && w.detection > 0.8) { // break: speed and hard turn at the last moment
      if (p.silent) cmd.toggleSilent(); cmd.setTelegraph(7); if (w.t > st.zigT) { st.zigT = w.t + 25; cmd.steerTo(near.bearing + (Math.sin(w.t) > 0 ? 1.7 : -1.7)); st.depth = clamp((st.depth || 120) + (w.t % 2 > 1 ? 25 : -25), st.cold ? L.depth + 12 : 95, 165); }
    } else { if (!p.silent && (p.flooding < 0.25)) cmd.toggleSilent(); if (p.silent && p.flooding > 0.45) cmd.toggleSilent(); cmd.setTelegraph(4); if (near && w.t > st.zigT) { st.zigT = w.t + 60; cmd.steerTo(near.bearing + Math.PI + 0.4 * Math.sin(w.t)); } }
  }
  /** harbour: move to a place on the surface if nobody is near, else submerged and slow */
  function sneak(goal, fast) {
    const t = w.t, E = esc().filter((e) => e.age < 40).sort((a, b) => a.range - b.range)[0], r = E ? E.range : 1e9, deep = p.seaFloor > 20, hunted = w.alert === 3 && r < 1700;
    if (deep && (r < (sc.radar ? 1250 : 950) || hunted)) st.under = t + 30; const under = t < (st.under || 0) && deep;
    cmd.setDepth(under ? Math.max(13, w.alert >= 2 ? p.seaFloor - 8 : 13) : 0);
    if (hunted && under) st.quiet = t + 50; const quiet = under && t < (st.quiet || 0) && t >= (st.burst || 0); if (p.silent !== quiet) cmd.toggleSilent();
    if (hunted && r < 330 && under && w.detection > 0.8 && t > (st.burst || 0) + 40) st.burst = t + 14;
    if (under && hunted && hide(E)) return under;
    if (t < (st.burst || 0)) { cmd.steerTo(E ? E.heading + Math.PI / 2 : p.heading); cmd.setTelegraph(7); return under; }
    follow(goal, under ? (r < 750 ? 3 : r < 1300 ? 4 : 6) : fast); return under;
  }
  return () => {
    if (p.destroyed) return; const s = st.tgt = wanted(), t = w.t, nearE = esc().sort((a, b) => a.range - b.range)[0], ports = port && terrain;
    if (!s) { // leave
      const e = sc.objectives.find((o) => o.kind === 'escape'); cmd.setScope(false);
      if (!e) return evade();
      sneak(e.escape, 7); return;
    }
    const d = dist2d(p, s), b = bearingTo(p, s);
    if (port) {
      const con = w.contacts.find((c) => c.shipId === s.id), clear = con && con.source === 'visual' && con.age < 3, there = d < (sc.radar ? 2700 : 1700) && clear, under = sneak(d < 700 && !clear ? { x: s.x + 900, z: s.z + 300 } : s, 6);
      cmd.setScope(p.depth > 2.2 && d < 2600 && p.depth < 15 && (there || t % 40 < 25)); view(b, p.depth > 2.2 ? 'periscope' : 'bridge');
      if (!there || w.alert === 3 && nearE && nearE.range < 900) return; if (under) cmd.setDepth(13);
      cmd.setTelegraph(d > 600 ? 3 : 2); cmd.steerTo(b); return shoot(s, d, 0.6, s.maxHp > 250 ? 4 : 1);
    }
    const surf = sc.player.depth < 1;
    if (st.shot && w.alert === 3 && w.detection > 0.9 || (w.alert === 3 && nearE && nearE.range < 1600)) { st.run = t + (surf ? 200 : 400); }
    if (t < (st.run || 0)) return evade(); if (p.silent) cmd.toggleSilent();
    const inter = d / (surf ? 8 : 3), ax = s.x + Math.sin(s.heading) * s.speed * Math.min(inter, 700), az = s.z - Math.cos(s.heading) * s.speed * Math.min(inter, 700);
    if (surf) {
      cmd.setDepth(0); view(b, 'bridge'); const danger = nearE && nearE.range < 1350;
      cmd.steerTo(danger ? wrap2pi(nearE.bearing + Math.sign(wrapPi(b - nearE.bearing)) * 1.9) : d < 1700 ? b : bearingTo(p, { x: ax, z: az })); cmd.setTelegraph(danger ? 6 : d > 1600 || Math.abs(wrapPi(s.heading - p.heading)) < 1 ? 6 : 4);
      if (d < 1700) shoot(s, d, 0.62, 2); return;
    }
    cmd.setDepth(13); view(b, 'periscope'); cmd.setTelegraph(nearE && nearE.range < 1500 ? 4 : d > 2600 ? 6 : 4);
    const close = d < 2700; if (w.detection > 0.55 && w.alert < 2) st.hide = t + 14; cmd.setScope(t > (st.hide || 0) && (close ? t % 34 < 22 : t % 60 < 10));
    // choose a track that ends ~900 m from the target's course, then turn toward it
    const r = { x: s.x - p.x, z: s.z - p.z }, vx = Math.sin(s.heading), vz = -Math.cos(s.heading), along = -(r.x * vx + r.z * vz), off = Math.abs(r.x * vz - r.z * vx);
    if (d < 2100) { if (!shoot(s, d, 0.72, sc.bow >= 6 ? 4 : 4)) return; st.run = t + 420; st.depth = 0; return; }
    const lead = clamp(along - 900, 0, 4500), px = s.x + vx * lead, pz = s.z + vz * lead; cmd.steerTo(off < 900 && along > 0 ? bearingTo(p, s) + 0.5 * Math.sign(wrapPi(p.heading - b) || 1) : bearingTo(p, { x: px, z: pz }));
  };
  
  function shoot(s, d, q, n) {
    if (p.tdc.targetId !== s.id) cmd.lock(s.id); while (p.salvo !== n) cmd.cycleSalvo();
    { const full = (k) => p.tubes.filter((x) => x.kind === k && x.state === 'ready').length, k = p.torpKind, o = k === 'steam' ? 'electric' : 'steam'; if (full(k) < Math.min(n, 2) && full(o) > full(k)) cmd.setTorpedoKind(o); } // use the type that is in the tubes
    const sol = p.tdc.solution, press = sol && !sol.ok && /Press ([12])/.exec(sol.reason); if (press) cmd.setTorpedoKind(press[1] === '1' ? 'steam' : 'electric'); if (!sol) return false;
    if (!sol.ok) { if (sol.reason.startsWith('Turn')) cmd.steerTo(sol.bearing + (sol.where === 'stern' ? Math.PI : 0)); return false; }
    cmd.steerTo(sol.bearing + (sol.where === 'stern' ? Math.PI : 0));
    const ready = p.tubes.filter((x) => x.where === sol.where && x.state === 'ready').length; if (ready < Math.min(n, 2) || sol.run > 3200 || w.t < st.fireT + (port ? 4 : 8)) return false;
    const recede = Math.abs(p.tdc.aob) > 1.9, okRange = sc.id === 'shokaku' || sc.id === 'conterosso' ? sol.run < 1500 || (recede && sol.run < 2600) || sol.run < 2200 && d > (st.ld || 1e9) : true; st.ld = d;
    if (p.tdc.quality < (d < 700 ? 0.4 : q) || !okRange) return false; if (s.speed > 1 && Math.abs(Math.sin(p.tdc.aob)) < 0.5 && d > 800 && !recede) return false;
    if (cmd.fireTorpedo({ bearing: sol.bearing })) { st.fireT = w.t; st.shot = true; const got = (s.maxHp > 250 ? 0 : 1); if (got) st.fired.set(s.id, w.t + sol.runTime + 25); return true; }
    return false;
  }
}
/** Flank speed on the surface, straight at the nearest target, fires at once and stays up. */
function careless(sim, sc, terrain) {
  const { world: w, cmd } = sim, p = w.player; let way = null, wi = 0;
  return () => {
    if (p.destroyed) return; const s = w.ships.filter((q) => !q.escort && q.state !== 'sinking' && q.state !== 'sunk').sort((a, b) => dist2d(a, p) - dist2d(b, p))[0]; if (!s) return;
    cmd.surface(); cmd.setTelegraph(7); const b = bearingTo(p, s); cmd.setView({ mode: 'bridge', bearing: b, fov: 0.8 });
    if (!terrain.isOpenSea && dist2d(p, s) > 1500) { way ||= path(terrain, sc.terrain, p, s); while (wi < way.length - 1 && dist2d(p, way[wi]) < 110) wi++; cmd.steerTo(bearingTo(p, way[Math.min(way.length - 1, wi + 1)])); } else cmd.steerTo(b);
    if (dist2d(p, s) < 3500) { if (p.tdc.targetId !== s.id) cmd.lock(s.id); if (p.tdc.quality > 0.3) cmd.fireTorpedo({}); }
  };
}
function run(sc, captain, seed, log) {
  const terrain = createTerrain(sc), bus = new Bus(), sim = createSim(sc, { terrain, bus, seed }), w = sim.world, brain = captain(sim, sc, terrain); const r = { first: null, first2: null, dcs: 0, dmg: {}, cause: '' };
  bus.on('detected', ({ by }) => { r.first ??= w.t; r.by ??= by; }); bus.on('alertChanged', (e) => { if (e.to >= 2) r.first2 ??= w.t; }); bus.on('depthChargeSplash', () => r.dcs++); bus.on('playerDamaged', (e) => { r.dmg[e.cause] = (r.dmg[e.cause] || 0) + e.amount; });
  if (log) { bus.on('message', (m) => console.log(`${w.t.toFixed(0).padStart(5)} d${w.player.depth.toFixed(0)} ${m.speaker}: ${m.text}`)); bus.on('torpedoFired', () => console.log(w.t.toFixed(0), 'FIRE q', w.player.tdc.quality.toFixed(2), 'rng', w.player.tdc.range.toFixed(0), 'aob', (w.player.tdc.aob / DEG).toFixed(0))); }
  let nextP = 0;
  let n = 0, max = 0; const t0 = performance.now();
  while (w.status === 'running' && w.t < 3600) { if (args.includes('-p') && w.t > nextP) { nextP += 60; const p = w.player, g = sim._S.guide; console.log('  P', w.t.toFixed(0), p.x.toFixed(0), p.z.toFixed(0), 'v', p.speed.toFixed(1), 'tg', p.telegraph, 'hd', (p.heading / DEG).toFixed(0), 'dep', p.depth.toFixed(0), 'al', w.alert, 'bat', p.battery.toFixed(2), g ? `guide ${g.x.toFixed(0)} ${g.z.toFixed(0)} ${(g.heading / DEG).toFixed(0)}` : '', 'near', w.ships.map((s) => [dist2d(s, p) | 0, s.type, s.speed.toFixed(1)]).sort((a, b) => a[0] - b[0])[0].join(' ')); }
    if (n++ % 20 === 0) { brain(); max = Math.max(max, w.torpedoes.length + w.shells.length + w.depthCharges.length + w.flares.length + w.pings.length); } sim.step(0.05); }
  const p = w.player; for (const v of [p.x, p.z, p.depth, p.heading, p.speed, p.hull, p.noise, p.pitch, w.detection, p.tdc.quality]) if (!Number.isFinite(v)) throw new Error('NaN in player ' + sc.id);
  for (const s of w.ships) for (const v of [s.x, s.z, s.heading, s.speed, s.hp]) if (!Number.isFinite(v)) throw new Error('NaN in ship ' + s.name); for (const c of w.contacts) if (!Number.isFinite(c.heading + c.bearing + c.range)) throw new Error('NaN contact');
  return { ...r, won: w.status === 'won', status: w.status, reason: w.reason, t: w.t, hits: w.stats.hits, fired: w.stats.fired, duds: w.stats.duds || 0, sunk: w.stats.sunk.length, tons: w.stats.tonnage, det: w.stats.timesDetected, hull: p.hull, max, ms: (performance.now() - t0) / n };
}
const med = (l) => { l = l.filter((x) => x != null).sort((a, b) => a - b); return l.length ? l[l.length >> 1] : null; }, avg = (l) => l.reduce((a, b) => a + b, 0) / l.length; let bad = 0;
for (const [name, cap] of [['competent', competent], ['careless', careless]]) {
  if (verbose && args.includes('good') === false && name === 'careless') break;
  console.log(`\n--- ${name} captain, ${verbose ? 1 : RUNS} runs`);
  for (const sc of SCENARIOS) {
    if (only && only !== 'good' && sc.id !== only) continue;
    const R = verbose ? [run(sc, cap, RUNS, true)] : Array.from({ length: RUNS }, (_, i) => run(sc, cap, 101 + i * 7)), wins = R.filter((r) => r.won).length;
    const why = {}; for (const r of R) if (!r.won) why[r.reason || 'timeout'] = (why[r.reason || 'timeout'] || 0) + 1; const by = {}; for (const r of R) if (r.by) by[r.by] = (by[r.by] || 0) + 1;
    if (args.includes('-l')) R.forEach((r, i) => console.log('   ', 101 + i * 7, r.status, r.reason, (r.t / 60).toFixed(1), 'det', r.det, 'hits', r.hits, '/', r.fired, 'dc', r.dcs, 'hull', r.hull.toFixed(2)));
    console.log(`${sc.id.padEnd(11)} win ${wins}/${R.length}  time ${(med(R.map((r) => r.t)) / 60).toFixed(1)} min  first detected ${med(R.map((r) => r.first))?.toFixed(0) ?? '-'} s ${JSON.stringify(by)} alert2 ${med(R.map((r) => r.first2))?.toFixed(0) ?? '-'} s  detections ${avg(R.map((r) => r.det)).toFixed(1)}  torps ${avg(R.map((r) => r.hits)).toFixed(1)}/${avg(R.map((r) => r.fired)).toFixed(1)}  sunk ${avg(R.map((r) => r.sunk)).toFixed(1)}  DCs ${avg(R.map((r) => r.dcs)).toFixed(0)}  hull ${avg(R.map((r) => r.hull)).toFixed(2)} (dead ${R.filter((r) => r.hull <= 0).length})  maxObj ${Math.max(...R.map((r) => r.max))}  ${avg(R.map((r) => r.ms)).toFixed(4)} ms/step`, Object.keys(why).length ? why : '');
    if (!verbose && name === 'competent' && wins < RUNS * 0.5) bad++; if (!verbose && name === 'careless' && avg(R.map((r) => r.first2 != null || !terrainless(sc) ? 1 : 0)) < 0.6) bad++;
  }
}
function terrainless(sc) { return !sc.terrain; }
process.exit(bad && !verbose ? 1 : 0);
