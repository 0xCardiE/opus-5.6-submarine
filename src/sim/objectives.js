// Mission goals and the end of a mission.
import { dist2d } from '../core/math.js';
import { isAfloat } from './damage.js';
import { brg3 } from './util.js';
import { bearingTo } from '../core/math.js';

const doomed = (s) => !isAfloat(s);
const match = (o, s) => o.target ? s.name === o.target || s.type === o.target || s.id === o.target : s.isTarget;
const isSink = (o) => o.kind.startsWith('sink');

/** Goals that fill up by themselves: shootDown amount = planes. */
const tally = (S, d) => (d.kind === 'shootDown' ? S.world.stats.planes || 0 : null);

export function initObjectives(S) {
  S.objT = 0; S.noAmmoT = 0; S.fleet = S.world.ships.slice();
  S.world.objectives = S.scenario.objectives.map((o) => ({ id: o.id, text: o.text, state: 'open', optional: !!o.optional, kind: o.kind, amount: o.amount, progress: 0, escape: o.escape || null }));
}
function progress(S, o) {
  const m = S.fleet; if (o.kind === 'sinkTarget') { const l = m.filter((s) => match(o, s)); return { have: l.filter(doomed).length, need: Math.max(1, Math.min(o.amount || l.length, l.length)), pool: l.filter((s) => isAfloat(s)) }; }
  const l = m.filter((s) => !s.escort), k = o.kind === 'sinkTonnage' ? (s) => s.tons : () => 1; const all = o.kind === 'sinkTonnage' ? m : l;
  return { have: all.filter(doomed).reduce((q, s) => q + k(s), 0), need: o.amount, pool: l.filter((s) => isAfloat(s)), k };
}
const lost = (S, s) => { const p = S.world.player, d = dist2d(s, p); return !s.anchored && (d > (s.ai.cruise > 5.6 ? 9000 : 13000) || Math.hypot(s.x, s.z) > (S.scenario.limit || 1e9) * 1.4); };

export function updateObjectives(S, dt) {
  const w = S.world, p = w.player, t = w.t;
  if (S.endAt !== undefined && t >= S.endAt && w.status === 'running') { finish(S, false, S.endReason); return; }
  if ((S.objT -= dt) > 0 || w.status !== 'running' || p.destroyed) return; S.objT = 0.5;
  const defs = S.scenario.objectives; let sinksDone = true, anyFail = null;
  for (let i = 0; i < defs.length; i++) {
    const d = defs[i], o = w.objectives[i]; if (!isSink(d)) continue;
    if (o.state === 'open') {
      const g = progress(S, d); o.progress = Math.min(1, g.have / g.need);
      if (g.have >= g.need) { o.state = 'done'; S.say('obj' + o.id, `Done: ${o.text}`, 'good', 'Officer', 1); }
      else {
        if (d.kind === 'sinkTarget' && !d.optional && g.pool[0] && !g.pool[0].anchored && dist2d(g.pool[0], p) > 6500 && t > 300) S.say('losing', `${g.pool[0].name} is getting away!`, 'warn', 'Officer', 200);
        const reach = g.pool.filter((s) => !lost(S, s)), pot = d.kind === 'sinkTonnage' ? reach.reduce((q, s) => q + s.tons, 0) : reach.length;
        if (g.have + pot < g.need) { o.state = 'failed'; o.reason = 'The target has escaped'; }
        else {
          const torp = p.torpedoes + p.tubes.filter((q) => q.state !== 'empty').length + w.torpedoes.length + S.wp.queue.length, gun = p.gun.ammo > 4 && S.hs <= 3 && reach.some((s) => s.type !== 'battleship' && s.type !== 'carrier');
          const bleeding = reach.some((s) => s.hp < s.maxHp * 0.5); if (!torp && !gun && !bleeding && !w.shells.length) { S.noAmmoT += 0.5; if (S.noAmmoT > 25) { o.state = 'failed'; o.reason = 'No torpedoes left for the mission'; } }
        }
      }
    }
    if (!o.optional) { if (o.state !== 'done') sinksDone = false; if (o.state === 'failed') anyFail = o; }
  }
  if (anyFail) { finish(S, false, anyFail.reason); return; }
  if (sinksDone && !S.sinksDone) { S.sinksDone = t; if (defs.some(isSink)) { const e = defs.find((q) => q.kind === 'escape'); S.say('next', e ? `Now get out. Course ${brg3(bearingTo(p, e.escape))}` : 'Now slip away. Go deep and quiet', 'info', 'Officer', 1); } }
  let all = sinksDone;
  for (let i = 0; i < defs.length; i++) {
    const d = defs[i], o = w.objectives[i]; if (isSink(d)) continue;
    if (o.state === 'open' && tally(S, d) !== null) {
      const have = tally(S, d), f = p.flak; o.progress = Math.min(1, have / d.amount);
      if (have >= d.amount) { o.state = 'done'; S.say('obj' + o.id, `Done: ${o.text}`, 'good', 'Officer', 1); }
      else if (!o.optional && f && !f.drum && !f.rounds && f.reload >= 1 && !w.flakShells.length) { o.state = 'failed'; finish(S, false, 'No flak ammunition left for the mission'); return; }
    } else if (o.state === 'open' && sinksDone) {
      if (d.kind === 'escape') { if (dist2d(p, d.escape) < d.escape.r) o.state = 'done'; }
      else if (t - S.sinksDone > 20) { const near = w.ships.some((s) => s.escort && !s.anchored && isAfloat(s) && dist2d(s, p) < 4000); if (S.hunt.level <= 1 || (!near && S.hunt.lost)) o.state = 'done'; }
      if (o.state === 'done') S.say('obj' + o.id, `Done: ${o.text}`, 'good', 'Officer', 1);
    }
    if (!o.optional && o.state !== 'done') all = false;
  }
  if (all) { S.winT ??= Math.min(t + 90, Math.max(t + 5, (S.sinkEnd || 0) + 4)); if (t >= S.winT) finish(S, true, S.scenario.result ? 'Mission complete' : 'All objectives done'); }
}
function finish(S, won, reason) {
  const w = S.world; w.status = won ? 'won' : 'lost'; w.reason = reason; for (const o of w.objectives) if (o.state === 'open') o.state = 'failed';
  S.bus.emit('missionEnd', { won, reason });
}
