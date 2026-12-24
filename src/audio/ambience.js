// Continuous soundscape: the open bridge and the closed hull, crossfaded. Everything is driven from world.player and view.mode.
import { clamp, lerp, damp, smoothstep, wrapPi, bearingTo, dist2d } from '../core/math.js';
import { SUB, TELEGRAPH } from '../core/constants.js';
import { ENV_PRESETS } from '../core/envpresets.js';
import { glide } from './mixer.js';
const rnd = (a, b) => a + (b - a) * Math.random();

export class Ambience {
  constructor(m) {
    this.m = m; const a = m.open, i = m.room;
    this.L = {
      wind: m.loop('lPink', { dest: a, filter: 'bandpass', f: 480, q: 0.55, stereo: 0.8, tau: 0.35 }), wire: m.loop('lWhite', { dest: a, filter: 'bandpass', f: 1050, q: 14, stereo: 0.4, tau: 0.5 }),
      sea: m.loop('lSea', { dest: a, filter: 'lowpass', f: 2600, stereo: 0.75 }), wash: m.loop('lWash', { dest: a, filter: 'lowpass', f: 3200, stereo: 0.55 }), rain: m.loop('lWhite', { dest: a, filter: 'highpass', f: 2600, stereo: 0.9 }),
      dieselP: m.loop('lDiesel', { dest: a, filter: 'lowpass', f: 1500, pan: -0.3 }), dieselS: m.loop('lDiesel', { dest: a, filter: 'lowpass', f: 1500, pan: 0.3 }),
      hum: m.loop('lHum', { dest: i, filter: 'lowpass', f: 700, stereo: 0.35, hull: 0.1 }), motor: m.loop('lMotor', { dest: i, filter: 'lowpass', f: 2200, hull: 0.35, tau: 0.6 }), flow: m.loop('lSea', { dest: i, filter: 'lowpass', f: 300, stereo: 0.7 }),
      murk: m.loop('lPink', { dest: i, filter: 'lowpass', f: 130, stereo: 0.6 }), clock: m.loop('lClock', { dest: i, pan: 0.45, hull: 0.25 }), flood: m.loop('lFlood', { dest: i, filter: 'lowpass', f: 2400, stereo: 0.5, hull: 0.25 }), steam: m.loop('lSteam', { dest: i, pan: -0.5, hull: 0.2 }),
      scope: m.loop('lScope', { dest: i, hull: 0.3, tau: 0.07 }), torp: m.loop('lTorpedo', { dest: i, filter: 'lowpass', f: 1400, hull: 0.15, tau: 0.3 }),
    };
    this.o = 0; this.i = 0; this.gust = 0; this.g1 = 0; this.t = { slap: 1, drip: 4, creak: 9, clank: 14, valve: 25, steam: 3, gust: 0 }; this.lastScope = null; this.scopeV = 0; this.dv = 0; this.lastDepth = null; this.lastPitch = 0; this.steamOn = 0;
  }
  silence() { for (const l of Object.values(this.L)) l.set(0, 0, 0, undefined, 0.25); }
  update(dt, world, view, menu) {
    const { m, L, t } = this, p = world?.player, now = m.now;
    if (menu || !p) { // menu: a quiet deep-water room under the theme
      this.o = this.i = 0; for (const k in L) if (k !== 'murk' && k !== 'sea') L[k].set(0); L.murk.set(menu ? 0.16 : 0, 1, 110); L.sea.set(menu ? 0.05 : 0, 0.7, 480);
      if (menu && (t.creak -= dt) < 0) { t.creak = rnd(16, 34); m.play('deepGroan', { gain: 0.05, rate: rnd(0.7, 0.9), lp: 420, sea: 0.8, pan: rnd(-0.6, 0.6) }); } return;
    }
    const in_ = view?.mode === 'periscope' || view?.mode === 'control', sunk = clamp((p.depth - 1) / 3), full = TELEGRAPH[p.telegraph]?.f ?? 0;
    this.i = damp(this.i, in_ ? 1 : 0, 5, dt); this.o = damp(this.o, in_ ? 0 : 1, 5, dt); const { o, i } = this, hush = p.silent ? 1 : 0;
    const env = ENV_PRESETS[world.scenario?.env] || ENV_PRESETS.tropic, hs = env.sea.hs, spd = Math.abs(p.speed || 0), v = clamp(spd / 9.5);
    // world outside is muffled when we listen through the hull
    glide(m.outLP.frequency, in_ ? lerp(2600, 1250, sunk) : 17000, now, 0.12);
    // wind
    if ((t.gust -= dt) < 0) { t.gust = rnd(0.8, 3.2); this.g1 = Math.random() ** 1.4; } this.gust = damp(this.gust, this.g1, 0.9, dt);
    const w = 0.35 + 0.28 * hs, head = 0.8 + 0.4 * v; L.wind.set(o * (0.16 + 0.34 * this.gust) * w * head, 1, 300 + 420 * this.gust * (0.6 + 0.3 * hs)); L.wire.set(o * 0.1 * Math.max(0, this.gust - 0.35) * w, 1, 820 + 620 * this.gust); L.rain.set(o * 0.12 * (world.storm?.rain ?? env.rain ?? 0));
    // sea and bow wash: the wash surges when the bow drops
    const pr = dt > 0 ? (p.pitch - this.lastPitch) / dt : 0; this.lastPitch = p.pitch || 0; const surge = clamp(1 - pr * 14, 0.6, 1.7);
    L.sea.set(o * (0.16 + 0.13 * hs) + 0.03 * i * (1 - sunk), 1, 1500 + 900 * hs); L.wash.set(o * v ** 1.3 * 0.6 * surge * (p.surfaced || p.depth < 2 ? 1 : 0.5), 0.8 + 0.3 * v, 1500 + 2600 * v);
    if ((t.slap -= dt) < 0) { t.slap = rnd(1.2, 5.5) / (0.45 + 0.45 * hs + 0.5 * v); const g = (0.12 + 0.1 * hs + 0.14 * v) * rnd(0.5, 1); if (o > 0.5) m.play('slap', { gain: g, rate: rnd(0.75, 1.15), pan: rnd(-0.6, 0.6), dest: m.amb }); else if (sunk < 0.5) m.play('slap', { gain: g * 0.7, rate: rnd(0.5, 0.7), lp: 380, dest: m.inside, hull: 0.4 }); }
    // diesels (two shafts, slightly apart, so the throb beats)
    const dg = p.diesel ? 0.5 + 0.5 * Math.abs(full) : 0, rate = (0.42 + 0.62 * Math.max(Math.abs(full) * 0.75, v * 0.9)), dl = dg * (o * 0.34 + i * 0.44), dF = o * (700 + 1300 * v) + i * 520;
    L.dieselP.set(dl, rate, dF); L.dieselS.set(dl * 0.92, rate * 1.017, dF * 0.92);
    // electric drive, ventilation, water along the casing
    const mot = p.diesel ? 0 : clamp(0.35 * Math.abs(full) + 0.75 * v * 1.6); L.motor.set(i * 0.27 * mot ** 0.8 * (hush ? 0.3 : 1), 0.45 + 0.95 * clamp(v * 1.7), hush ? 700 : 2400);
    L.hum.set(i * (hush ? 0.03 : 0.2) * ((p.lights ?? 1) < 1 ? 0.05 : 1), hush ? 0.92 : 1, hush ? 260 : 700); L.murk.set(i * (0.09 + 0.12 * clamp(p.depth / 150)), 1, 150 + 80 * v); L.flow.set(i * (0.06 + 0.42 * v ** 1.2), 0.8, 240 + 500 * v);
    L.clock.set(i * (hush ? 0.3 : 0.08));
    // damage
    const fl = clamp(p.flooding || 0), hurt = 1 - clamp(p.hull ?? 1); L.flood.set(i * 0.5 * Math.sqrt(fl) + o * 0.05 * Math.sqrt(fl), 0.85 + 0.25 * fl, 900 + 2200 * fl);
    if ((t.steam -= dt) < 0) { this.steamOn = !this.steamOn && fl + hurt > 0.08; t.steam = this.steamOn ? rnd(0.6, 2.8) : rnd(2, 9) / (0.4 + fl + hurt); } L.steam.set(this.steamOn ? i * 0.2 * clamp(0.25 + fl + 0.5 * hurt) : 0);
    // periscope motor follows the real mast movement
    const sv = this.lastScope === null || !dt ? 0 : Math.abs(p.scope - this.lastScope) / dt; this.lastScope = p.scope; this.scopeV = damp(this.scopeV, sv > 0.01 ? 1 : 0, 12, dt); if (this.wasScope && sv <= 0.01) m.play('thunk', { gain: 0.16, dest: m.inside, hull: 0.4 }); this.wasScope = sv > 0.01;
    L.scope.set(this.scopeV > 0.05 ? this.scopeV * (i * 0.2 + o * 0.03) : 0, 0.9 + 0.15 * this.scopeV);
    // nearest running torpedo of ours
    let td = 1e9, tb = 0, quiet = false; for (const x of world.torpedoes || []) if (x.alive) { const d = dist2d(x, p); if (d < td) { td = d; tb = bearingTo(p, x); quiet = x.kind === 'electric'; } } // the electric one only hums
    if (td < 2600) { const near = 1 / (1 + (td / 210) ** 1.3); L.torp.set((i * 0.32 + o * 0.03) * near * (quiet ? 0.5 : 1), (quiet ? 0.8 : 1.06) - 0.12 * clamp(td / 2000), 500 + 2200 * near, Math.sin(wrapPi(tb - (view?.bearing || 0))) * 0.8); } else L.torp.set(0);
    if (i < 0.5 || m.still) return;
    // interior details
    if ((t.drip -= dt) < 0) { t.drip = rnd(2.5, 11) / (1 + 5 * fl + hurt); m.play('drip', { gain: rnd(0.035, 0.1), rate: rnd(0.8, 1.25), pan: rnd(-0.9, 0.9), dest: m.inside, hull: 0.9 }); }
    if (!hush && (t.clank -= dt) < 0) { t.clank = rnd(14, 45); m.play('clank', { gain: rnd(0.012, 0.035), rate: rnd(0.8, 1.2), lp: 1300, pan: rnd(-0.9, 0.9), dest: m.inside, hull: 1.2 }); }
    if (!hush && (t.valve -= dt) < 0) { t.valve = rnd(35, 100); m.play('valve', { gain: 0.03, pan: rnd(-0.8, 0.8), dest: m.inside, hull: 0.8 }); }
    // the hull under pressure: more often, longer and deeper with depth; changing depth works the frames
    const dv = this.lastDepth === null || !dt ? 0 : Math.abs(p.depth - this.lastDepth) / dt; this.lastDepth = p.depth; this.dv = damp(this.dv, dv, 0.8, dt); const k = p.depth / SUB.testDepth, over = smoothstep(0.75, 1.25, k);
    t.creak -= dt * (1 + 2.2 * clamp(this.dv) + hurt) * (k > 0.1 ? 1 : 0.25);
    if (t.creak < 0) { t.creak = lerp(20, 3.2, smoothstep(0.1, 1.1, k)) * rnd(0.5, 1.4); this.stress(k, over); }
  }
  /** One hull complaint for relative depth k (1 = test depth). */
  stress(k, over = 0) {
    const m = this.m, pan = rnd(-0.8, 0.8), q = Math.random(), base = { pan, dest: m.inside };
    if (k < 0.35 || q > 0.62 + 0.3 * k) m.play('creak', { ...base, gain: rnd(0.05, 0.11) * (0.7 + k), rate: rnd(0.75, 1.2) * (1 - 0.2 * Math.min(k, 1)), hull: 0.5 });
    else if (q < 0.25 + 0.4 * over) m.play('deepGroan', { ...base, gain: 0.16 + 0.24 * over, rate: rnd(0.8, 1.05) - 0.15 * over, hull: 0.7, max: 2 });
    else m.play('groan', { ...base, gain: 0.09 + 0.13 * Math.min(k, 1.3), rate: rnd(0.85, 1.1) - 0.2 * over, hull: 0.6, max: 3 });
    if (over > 0.15 && Math.random() < 0.35 * over + 0.1) { m.play('hullPing', { gain: 0.3 * over + 0.08, rate: rnd(0.7, 1), at: rnd(0.3, 2), pan: -pan, dest: m.inside, hull: 0.6 }); m.play('rattle', { gain: 0.1 * over, at: rnd(0.4, 2.1), dest: m.inside, hull: 0.4 }); }
  }
}
