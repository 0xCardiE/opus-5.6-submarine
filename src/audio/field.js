// The living soundscape around the boat, in layers that never loop: breakers, spray, wind in the wires, rain, passing ships,
// burning and dying ships, aircraft, the hull under pressure, the repair crew. Ported from Eternal Patrol: Adriatic (sound.ts).
import { KN, clamp, wrapPi, bearingTo, dist2d } from '../core/math.js';
import { ENV_PRESETS } from '../core/envpresets.js';
const rnd = (a, b) => a + (b - a) * Math.random();
const STAGES = [0, 0.09, 0.19, 0.28, 0.39, 0.5, 0.61, 0.69, 0.75, 0.81, 0.86, 0.92];

export class Field {
  constructor(m, syn, say) { this.m = m; this.syn = syn; this.say = say; this.reset(); }
  reset() { this.t = {}; this.stage = new Map(); this.beat = new Map(); this.world = null; this.lastB = null; this.wasUp = null; this.order = null; this.near = []; }
  /** true when the timer `k` has run out; then call again(k, seconds) */
  due(k) { return this.m.now >= (this.t[k] || 0); }
  again(k, s) { this.t[k] = this.m.now + s; }
  update(dt, world, view, menu, run) {
    const { m, syn, say } = this, now = m.now, p = world?.player;
    if (menu || !p) { if (menu && this.due('wave')) this.again('wave', syn.play('breaker', { g: 0.1, dest: m.amb }, 0.2) * rnd(0.5, 0.8) || 2); return; }
    if (world !== this.world) { this.reset(); this.world = world; this.start = now; }
    const inHull = view?.mode === 'periscope' || view?.mode === 'control', under = view?.mode === 'outside' && view.outside?.under, open = !inHull && !under, env = ENV_PRESETS[world.scenario?.env] || ENV_PRESETS.tropic, hs = env.sea.hs, storm = clamp(hs / 3), v = clamp(Math.abs(p.speed || 0) / 9.5), b = view?.bearing || 0;
    const pan = (q) => Math.sin(wrapPi(bearingTo(p, q) - b)) * 0.9, wet = inHull ? 0.5 : under ? 0.6 : 1;
    // the watch begins; orders carried out
    if (run && !this.hello && now - this.start > 1.6) { this.hello = true; say.say('taking-over-the-watch'); } if (run && hs > 2.2 && !this.seas && now - this.start > 14) { this.seas = true; say.say('heavy-seas-ahead'); }
    const up = p.depth < 0.6; if (this.wasUp === false && up) say.cue('breach', { gain: inHull ? 0.4 : 0.75, dest: inHull ? m.inside : m.amb, lp: inHull ? 1200 : 0 }); if (p.depth > 4) this.wasUp = false; else if (up) this.wasUp = true;
    if (Math.abs(p.depth - (p.orderedDepth || 0)) > 6) this.order = p.orderedDepth; else if (this.order !== null && this.order > 3 && Math.abs(p.depth - p.orderedDepth) < 0.8) { this.order = null; say.say('level-sir', { cool: 15 }); }
    // sea and weather
    if (this.due('wave')) { const near = open ? 1 : p.depth < 12 ? 0.3 : 0; const T = near ? syn.play('breaker', { g: near * (0.34 + 0.4 * storm), dest: open ? m.amb : m.inside, lp: open ? 0 : 420 }, storm) : 0; this.again('wave', T ? T * rnd(0.38, 0.61) : 1.5); }
    if (open && v > 0.08 && this.due('spray')) { syn.play('spray', { g: 0.4 + 0.5 * v, dest: m.amb }, v); this.again('spray', rnd(0.9, 2.6)); }
    if (open && storm > 0.2 && this.due('wind')) { syn.play('wind', { g: 0.09 + 0.2 * storm, pan: Math.sin(now), dest: m.amb }); this.again('wind', rnd(2.2, 4.5)); }
    if (open && env.rain && this.due('rain')) { const wet = world.storm?.rain ?? env.rain; syn.play('rain', { g: wet, dest: m.amb }); syn.play('patter', { g: 0.2 * wet, dest: m.amb }); this.again('rain', 1.4); }
    if (inHull && p.depth < 14 && this.due('hullw')) { syn.play('hullWater', { g: 0.2, dest: m.inside }); this.again('hullw', rnd(0.5, 1.6)); }
    // our own diesels: exhaust beats on top of the loop
    if (p.diesel && Math.abs(p.speed) > 0.2 && this.due('diesel')) this.again('diesel', syn.play('diesel', { g: (0.1 + 0.16 * v) * (inHull ? 0.9 : 1), dest: inHull ? m.inside : m.amb, hull: inHull ? 0.2 : 0 }, 0.72 + v * 0.55) ?? 0.5);
    // periscope training gear
    if (view?.mode === 'periscope') { if (this.lastB !== null && Math.abs(wrapPi(b - this.lastB)) > 0.02 && this.due('gear')) { syn.play('rotate', { g: 0.1, dest: m.inside, hull: 0.25 }); this.again('gear', 0.26); } this.lastB = b; } else this.lastB = null;
    // the hull complains: small frame ticks, then long pressure groans with depth
    if (!open && !m.still && this.due('frames')) { if (this.t.frames) syn.play('frames', { g: 0.12 + 0.18 * clamp(p.depth / 120), pan: rnd(-0.6, 0.6), dest: m.inside, hull: 0.4 }); this.again('frames', rnd(6, 20) / (1 + p.depth / 90)); }
    if (!open && !m.still && p.depth > 25 && this.due('press')) { syn.play('pressure', { g: 0.5 * clamp(p.depth / 130, 0.15, 1.2), pan: Math.sin(now * 0.63), dest: m.inside, hull: 0.5 }); this.again('press', Math.max(3, 15 - p.depth * 0.09) + rnd(0, 6)); }
    if (!open && p.flooding > 0.06 && this.due('leak')) { syn.play('leak', { g: 0.12 + 0.35 * clamp(p.flooding), pan: rnd(-0.7, 0.7), dest: m.inside, hull: 0.3 }); this.again('leak', rnd(1.8, 3)); }
    if (p.repair?.job && !open && !m.still && this.due('work')) { syn.play(p.silent ? 'wrench' : 'hammer', { g: p.silent ? 0.05 : 0.2, pan: 0.5, dest: m.inside, hull: 0.7 }); this.again('work', rnd(1.8, 3.4)); }
    // ships near us
    if (this.due('scan')) { this.again('scan', 0.3); const L = this.near; L.length = 0; for (const s of world.ships || []) { const d = dist2d(s, p); if (d < 3600) L.push({ s, d }); } L.sort((x, y) => x.d - y.d); }
    let heard = 0, fire = null; const slow = Math.max(1, view?.timeScale || 1);
    for (const { s, d } of this.near) {
      if (s.sink && s.state !== 'sunk') { let k = -1; for (let i = 0; i < STAGES.length; i++) if (s.sink.progress >= STAGES[i]) k = i; if (this.stage.get(s.id) !== k) { this.stage.set(s.id, k); const g = Math.sqrt(1 / (1 + (d / 785) ** 2)) * (0.65 + s.sink.progress) * 0.5; syn.play('strain', { g: g * (inHull ? 0.9 : 0.75), pan: pan(s), hull: inHull ? 0.4 : 0, sea: inHull ? 0 : 0.35 }, k); if (k % 3 === 2) syn.play('sink', { g: g * 0.8, at: 0.5, pan: pan(s) }); } }
      if (!fire && s.fire > 0.15 && s.state !== 'sunk') fire = { s, d };
      if (heard < 3 && open && slow < 3 && !s.sink && s.state !== 'dead' && Math.abs(s.speed) > 0.3) { heard++; if (now >= (this.beat.get(s.id) || 0)) { const r = 0.64 + Math.min(1.05, Math.abs(s.speed) / KN * 0.045), g = 0.5 / (1 + (d / 420) ** 2); this.beat.set(s.id, now + (g > 0.01 ? syn.play('ship', { g, pan: pan(s), lp: 500 + 9000 / (1 + d / 250) }, s.type, r) ?? 0.6 : 0.8)); } }
    }
    for (const q of world.slicks || []) if (q.lit > 0.1) { const d = dist2d(q, p); if (!fire || d < fire.d) fire = { s: q, d }; }
    if (fire && fire.d < 1900 && this.due('fire')) { syn.play('fire', { g: 0.8 / (1 + fire.d / 300) * (inHull ? 0.25 : 1), pan: pan(fire.s), lp: 900 + 12000 / (1 + fire.d / 350) }); this.again('fire', 0.68); }
    // aircraft: beats of the engines with a falling pitch as they pass
    if (world.aircraft?.length && this.due('plane')) {
      this.again('plane', 0.29); const L = world.aircraft.map((a) => ({ a, d: Math.hypot(a.x - p.x, a.z - p.z, a.y) })).filter((o) => o.d < 2600).sort((x, y) => x.d - y.d).slice(0, 2);
      for (const { a, d } of L) { const away = Math.tanh(((a.x - p.x) * Math.sin(a.heading) - (a.z - p.z) * Math.cos(a.heading)) / 260), fall = a.state === 'falling' ? 1.25 + clamp((200 - a.y) / 300, 0, 0.6) : 1; syn.play('plane', { g: Math.pow(1 - d / 2600, 1.6) * 0.95 * (inHull ? 0.12 + 0.2 * clamp(1 - p.depth / 15) : under ? 0.15 : 1), pan: pan(a), lp: 1200 + 9000 / (1 + d / 500) }, ({ torpedo: 1.17, bomber: 1, fighter: 1.3 }[a.type] || 1) * (1 - away * 0.19) * fall); }
    }
    // people in the water call; a harbour at night
    if (open && p.depth < 1 && this.due('help')) { let q = null, qd = 420; for (const s of world.survivors || []) { const d = dist2d(s, p); if (!s.rescued && d < qd) { qd = d; q = s; } } if (q) { say.say(['help-over-here', 'over-here', 'help-us'][Math.random() * 3 | 0], { cool: 30, far: { d: qd, pan: pan(q) } }); this.again('help', rnd(35, 60)); } else this.again('help', 3); }
    if (open && world.scenario?.terrain && this.due('dock')) { if (this.t.dock) syn.play('dock', { g: 0.1, pan: rnd(-0.7, 0.7), sea: 0.9, lp: 1600, dest: m.amb }); this.again('dock', rnd(24, 60)); }
  }
}
