// node test/scenarios.test.mjs
import { SCENARIOS } from '../src/world/scenarios.js'; import { createTerrain } from '../src/world/terrain.js'; import { SHIP_TYPES } from '../src/core/shipdata.js';
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } };
const words = (s) => s.trim().split(/\s+/).length, KINDS = ['sinkTarget', 'sinkTonnage', 'sinkCount', 'escape', 'survive', 'shootDown'], ROLES = ['convoy', 'escort-ahead', 'escort-flank', 'escort-rear', 'patrol', 'anchored'];
/** coarse flood fill: can a ship that needs `need` m of water get from a to b? returns path length or -1 */
export function route(t, a, b, need, cell = 50) {
  const B = t.bounds, n = Math.floor((B.maxX - B.minX) / cell) + 1, id = (p) => Math.round((p.z - B.minZ) / cell) * n + Math.round((p.x - B.minX) / cell), seen = new Int32Array(n * n).fill(-1), q = [id(a)], end = id(b); seen[q[0]] = 0;
  for (let i = 0; i < q.length; i++) { const k = q[i]; if (k === end) return seen[k] * cell; const cx = k % n, cz = (k / n) | 0; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = cx + dx, z = cz + dz; if (x < 0 || z < 0 || x >= n || z >= n) continue; const m = z * n + x; if (seen[m] >= 0 || t.heightAt(x * cell + B.minX, z * cell + B.minZ) > -need) continue; seen[m] = seen[k] + 1; q.push(m); } }
  return -1;
}
ok(SCENARIOS.length === 7, 'seven scenarios');
for (const s of SCENARIOS) {
  const t0 = performance.now(), t = createTerrain(s), ms = performance.now() - t0, P = s.player, names = new Set(s.ships.map((q) => q.name)); let near = 1e9;
  ok(names.size === s.ships.length, s.id + ' duplicate names'); const iw = words(s.intro), hw = words(s.history); ok(iw >= 60 && iw <= 110, `${s.id} intro ${iw} words`); ok(hw >= 40 && hw <= 80, `${s.id} history ${hw} words`);
  ok(t.heightAt(P.x, P.z) < -(P.depth + 7), `${s.id} player depth ${t.heightAt(P.x, P.z)}`);
  for (const q of s.ships) {
    const T = SHIP_TYPES[q.type]; ok(T, q.type); ok(ROLES.includes(q.role), q.name + ' role'); ok(q.speed <= T.maxSpeed, q.name + ' speed'); near = Math.min(near, Math.hypot(q.x - P.x, q.z - P.z));
    for (const [f, r] of [[0, 0], [.5, 0], [-.5, 0], [0, 2], [0, -2]]) { const x = q.x + Math.sin(q.heading) * T.length * f + Math.cos(q.heading) * T.beam * r, z = q.z - Math.cos(q.heading) * T.length * f + Math.sin(q.heading) * T.beam * r; ok(t.heightAt(x, z) < -(T.draft + 3), `${s.id} ${q.name} depth ${t.heightAt(x, z).toFixed(1)}`); }
    for (const o of s.ships) if (o !== q) ok(Math.hypot(o.x - q.x, o.z - q.z) > (SHIP_TYPES[o.type].length + T.length) * .55, `${s.id} ${q.name} too close to ${o.name}`);
    if (q.route) q.route.forEach((a, i) => { const b = q.route[(i + 1) % q.route.length]; for (let k = 0; k <= 60; k++) { const x = a.x + (b.x - a.x) * k / 60, z = a.z + (b.z - a.z) * k / 60; ok(t.heightAt(x, z) < -(T.draft + 2), `${s.id} ${q.name} leg ${i} shoal at ${x | 0},${z | 0}: ${t.heightAt(x, z).toFixed(1)}`); for (const o of s.ships) if (o.anchored && o !== q) ok(Math.hypot(o.x - x, o.z - z) > SHIP_TYPES[o.type].length * .6 + 40, `${s.id} ${q.name} leg ${i} runs into ${o.name}`); } });
  }
  for (const o of s.objectives) { ok(KINDS.includes(o.kind), o.kind); if (o.kind === 'sinkTarget') ok(names.has(o.target), `${s.id} target ${o.target}`); if (o.kind === 'escape') ok(o.escape && t.heightAt(o.escape.x, o.escape.z) < -12, s.id + ' escape'); }
  let info = '';
  if (!t.isOpenSea) {
    for (const q of s.ships.filter((e) => e.anchored)) { const a = Math.sin(q.heading + Math.PI / 2), b = -Math.cos(q.heading + Math.PI / 2), d = route(t, P, { x: q.x + a * 150, z: q.z + b * 150 }, 7); ok(d > 0, `${s.id} no route to ${q.name}`); }
    const e = s.objectives.find((o) => o.escape).escape, tg = s.ships.find((q) => q.isTarget); info = `escape route ${route(t, tg, e, 6)} m, submerged route to target ${route(t, P, tg, 18)} m, outline ${t.outline.length} lines / ${t.outline.reduce((n, l) => n + l.length, 0)} pts`;
    const f0 = performance.now(); let u = 0; for (let i = 0; i < 1e6; i++) u += t.heightAt((i * 37) % 9000, (i * 91) % 9000); info += `, heightAt ${(performance.now() - f0).toFixed(0)} ns`;
  }
  console.log(`${s.id.padEnd(11)} ships ${s.ships.length} nearest ${near < 1e9 ? near | 0 : '-'} m, words ${iw}/${hw}, bake ${ms.toFixed(0)} ms ${info}`);
}
console.log(fails ? `${fails} failures` : 'all ok'); process.exit(fails ? 1 : 0);
