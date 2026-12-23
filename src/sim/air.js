// The war in the air: search planes, bombs, air torpedoes, strafing fighters, and the 2 cm flak gun. Pure JS.
// Plane behaviour, bombing and the hand-worked gun are ported from the owner's other game (0xCardiE/submarine: airraid.ts, flak.ts, warfare.ts).
// Own random stream: a mission without `scenario.air` never touches S.rng here, so it plays exactly as before.
import { clamp, damp, wrapPi, wrap2pi, DEG, bearingTo, dist2d, localToWorld, worldToLocal, headingVec, makeRng } from '../core/math.js';
import { ENV_PRESETS } from '../core/envpresets.js';
import { brg3, cull, inHull } from './util.js';
import { damagePlayer } from './player.js';
import { datum, raiseAlert } from './detection.js';
import { isAfloat } from './damage.js';

const G = 9.81;
/** speed m/s, turn rad/s, r = hit radius for the flak (m), run = height of the attack run, load = bombs, torpedoes or gun passes */
export const PLANES = {
  bomber:  { name: 'Bomber',        speed: 66, turn: 12 * DEG, hp: 13, load: 6, stick: 3, run: 48, r: 7.5 },
  torpedo: { name: 'Torpedo plane', speed: 60, turn: 17 * DEG, hp: 8,  load: 1, stick: 1, run: 22, r: 5.6 },
  fighter: { name: 'Fighter',       speed: 88, turn: 20 * DEG, hp: 6,  load: 3, stick: 0, run: 14, r: 5.6 },
};
const OWN = { 'bomber:jp': { speed: 74, turn: 17 * DEG, hp: 7, load: 2, stick: 1, run: 95, r: 5.6 }, 'bomber:it': { speed: 56, hp: 9, load: 4, stick: 2, run: 62, r: 6.6 } };
const SPECS = new Map();
/** Data of one plane kind; nation 'jp' and 'it' differ from the big four-engine patrol bombers. */
export const planeSpec = (type, nation) => { const k = type + ':' + nation; let s = SPECS.get(k); if (!s) SPECS.set(k, s = { ...(PLANES[type] || PLANES.bomber), ...OWN[k] }); return s; };

export const FLAK = { v0: 640, rate: 7.5, drum: 40, rounds: 480, change: 2.3, life: 2, spread: 0.0036, fwd: -4.85, y: 5.95, barrel: 1.7, slew: 130 * DEG, lowest: -5 * DEG, highest: 80 * DEG };
const FISH = { speed: 21, range: 1700, arm: 60, depth: 3 };
const SEE = { crew: 3500, crewScope: 2300 };

export function initAir(S) {
  const w = S.world, p = w.player, cfg = S.scenario.air || null, rounds = cfg?.rounds ?? FLAK.rounds;
  w.aircraft = []; w.bombs = []; w.airTorpedoes = []; w.flakShells = []; w.stats.planes = 0;
  p.flak = { manned: false, yaw: Math.PI, pitch: 0.3, drum: FLAK.drum, drumSize: FLAK.drum, rounds, reload: 1, firing: false };
  const rng = makeRng(((S.seed ?? 1) ^ 0x3a1f00d) >>> 0);
  S.air = {
    cfg, rng, skill: clamp(cfg?.skill ?? 1, 0, 3), hitScale: [1.45, 1.3, 1.2, 1][Math.round(clamp(cfg?.skill ?? 1, 0, 3))], id: 1,
    wantYaw: 0, wantPitch: 0.3, held: false, gap: 0, burst: 0, burstT: 0, errA: 0, errE: 0, lookT: 0, hot: -99,       // the gun
    mark: { x: p.x, z: p.z }, lost: 999, seen: false, warned: false, bombT: -99, bomb: false,                        // what the pilots know, what the crew knows
    wave: 0, nextT: cfg ? cfg.first ?? 45 : Infinity, busy: false, planes: w.aircraft,
  };
  if (cfg && cfg.mode === 'cover') cfg.planes.forEach(([type, nation], i) => spawnCover(S, type, nation, i, true));
}

const gauss = (r) => (r() + r() + r() - 1.5) * 2;
const light = (S) => Math.sqrt(S.light);
const active = (q) => q.state !== 'falling';
const busy = (q) => q.state === 'hold' || q.state === 'attack' || q.state === 'release' || q.state === 'away';

// ---------------------------------------------------------------- arrivals
function makePlane(S, type, nation, x, z, y, heading) {
  const k = planeSpec(type, nation), A = S.air;
  const q = { id: A.id++, type, nation, x, y, z, heading: wrap2pi(heading), pitch: 0, bank: 0, speed: k.speed, hp: k.hp, maxHp: k.hp, smoke: 0, state: 'search',
    load: k.load, k, px: x, py: y, pz: z, goal: null, loiter: 0, wait: 0, side: A.rng() < 0.5 ? -1 : 1, err: null, shaken: -99, hurt: false, out: 0, next: 0, drops: 0, fall: 0, spin: 1, orbit: 0, gunT: 0, alive: true };
  A.planes.push(q); return q;
}
/** One wave: planes in line abreast from one side, toward the place where they expect the boat. */
export function launchWave(S, list, o = {}) {
  const p = S.world.player, A = S.air, r = A.rng, env = ENV_PRESETS[S.scenario.env], sun = o.sun ?? (r() < 0.3 && env.sunElev > 0), from = o.from ?? (sun ? env.sunAz + r.range(-0.15, 0.15) : r.range(0, Math.PI * 2)), D = o.dist ?? 4600;
  A.sun = sun; const v = headingVec(p.heading), off = r.range(0, 6.28), miss = r.range(0, 330), gx = p.x + v.x * p.speed * 50 + Math.sin(off) * miss, gz = p.z + v.z * p.speed * 50 + Math.cos(off) * miss;
  list.forEach(([type, nation], i) => {
    const s = (i - (list.length - 1) / 2) * 130, d = D + i * 90, x = p.x + Math.sin(from) * d + Math.cos(from) * s, z = p.z - Math.cos(from) * d + Math.sin(from) * s;
    const q = makePlane(S, type, nation, x, z, 230 + i * 34, bearingTo({ x, z }, { x: gx, z: gz })); q.goal = { x: gx, z: gz }; q.wait = i * 9; q.loiter = r.range(26, 44); q.group = A.wave;
  });
}
function coverCentre(S) {
  let x = 0, z = 0, n = 0; for (const s of S.world.ships) if (!s.escort && isAfloat(s)) { x += s.x; z += s.z; n++; }
  const c = S.air.centre || (S.air.centre = { x: 0, z: 0 }); if (n) { c.x = x / n; c.z = z / n; } return n > 0;
}
function spawnCover(S, type, nation, i, first) {
  coverCentre(S); const A = S.air, c = A.centre, R = (A.cfg.orbit ?? 1300) + i * 420, a = A.rng.range(0, 6.28), d = first ? R : 6500;
  const q = makePlane(S, type, nation, c.x + Math.sin(a) * d, c.z - Math.cos(a) * d, 260 + i * 60, a + Math.PI / 2 * (i % 2 ? -1 : 1)); q.orbit = R; q.side = i % 2 ? -1 : 1; q.wait = i * 9; q.slot = i; return q;
}

// ---------------------------------------------------------------- flight
const steer = (q, want, rate, dt) => {
  const turn = clamp(wrapPi(want - q.heading) * 1.6, -rate, rate); q.turnV = damp(q.turnV || 0, turn, 2.2, dt); q.heading = wrap2pi(q.heading + q.turnV * dt);
  q.bank = damp(q.bank, Math.atan(q.turnV * q.speed / G) * 0.92, 4, dt);
};
const climb = (q, want, dt, down = 26) => {
  const v = clamp((want - q.y) * 0.9, -down, 14); q.vy = damp(q.vy || 0, v, 1.8, dt); q.y = Math.max(q.state === 'falling' ? -5 : 7, q.y + q.vy * dt);
  q.pitch = damp(q.pitch, clamp(Math.atan2(q.vy, q.speed), -0.5, 0.35), 4, dt);
};
/** Metres of clear water or air between a point and the pressure hull, seen from above. */
export function hullGap(p, x, z) { const l = worldToLocal(p, x, z); return Math.hypot(Math.max(0, Math.abs(l.fwd) - 32), Math.max(0, Math.abs(l.right) - 2.6)); }
/** Loss of hull for a bomb at this gap. Water above the boat protects it: nothing below 28 m. */
export function bombLoss(skill, gap, depth) {
  const raw = gap < 3 ? 0.27 : gap < 27 ? 0.13 * (1 - (gap - 3) / 24) : 0; return raw * clamp(1 - depth / 28) * [0.6, 0.85, 1, 1.15][Math.round(skill)];
}
function meet(q, mark, vx, vz, speed) { let t = dist2d(q, mark) / speed; for (let i = 0; i < 4; i++) t = Math.hypot(mark.x + vx * t - q.x, mark.z + vz * t - q.z) / speed; meetP.x = mark.x + vx * t; meetP.z = mark.z + vz * t; return t; }
const meetP = { x: 0, z: 0 }, aimP = { x: 0, z: 0 };

function setAttack(S, q) { q.state = 'attack'; q.err = null; q.next = 0; S.bus.emit('aircraftAttack', { plane: q }); }

function flyPlane(S, q, dt) {
  const A = S.air, p = S.world.player, k = q.k, t = S.world.t, r = A.rng, M = A.mark, know = A.lost < 1.5, vx = know ? Math.sin(p.heading) * p.speed : 0, vz = know ? -Math.cos(p.heading) * p.speed : 0;
  q.px = q.x; q.py = q.y; q.pz = q.z; const cruise = 200 + (q.id % 4) * 26;
  if (q.state === 'falling') {
    q.fall += dt; q.pitch = Math.max(-1.05, q.pitch - dt * 0.36); q.bank += q.spin * dt * (0.5 + q.fall * 0.42); q.heading = wrap2pi(q.heading + q.spin * dt * 0.22);
    q.vy = -(3 + 15 * q.fall); q.y += q.vy * dt; q.speed = k.speed * 0.94;
  } else {
    const d = dist2d(q, M);
    switch (q.state) {
      case 'search':
        if (q.orbit) { // round the ships that they protect
          const c = A.centre, dc = dist2d(q, c), b = bearingTo(c, q); steer(q, b + q.side * (Math.PI / 2 + clamp((dc - q.orbit) / 420, -1, 1) * 1.1), k.turn, dt); climb(q, 240 + (q.slot || 0) * 55, dt);
        } else {
          const g = dist2d(q, q.goal); climb(q, cruise, dt); if (!q.there && g < 260) q.there = true;
          if (!q.there) steer(q, bearingTo(q, q.goal), k.turn, dt); else { q.loiter -= dt; steer(q, bearingTo(q.goal, q) + q.side * (Math.PI / 2 + clamp((g - 700) / 400, -1, 1)), k.turn, dt); if (q.loiter <= 0) q.state = 'home'; }
        }
        break;
      case 'hold': // circle out of easy reach until the plane ahead has made its run
        q.wait -= dt; steer(q, bearingTo(M, q) + q.side * (Math.PI / 2 + clamp((d - 1350) / 350, -1, 1) * 1.1), k.turn, dt); climb(q, 150 + (q.id % 4) * 22, dt);
        if (q.wait <= 0 && d > 900) { if (q.type === 'torpedo' && (p.depth > 5 || !know)) q.wait = 5; else setAttack(S, q); }
        break;
      case 'attack': attack(S, q, dt, d, vx, vz, t, r); break;
      case 'release': // bombs leave one by one
        climb(q, k.run, dt); steer(q, q.heading, k.turn, dt); q.next -= dt;
        if (q.next <= 0 && q.drops > 0) {
          const shake = t - q.shaken < 2.5 ? 20 : 0, v = headingVec(q.heading); q.drops--; q.load--; q.next = 0.32; // accurate flak spoils the last corrections
          const b = { id: S.nextId++, x: q.x, y: q.y - 1.5, z: q.z, vx: v.x * q.speed, vy: q.vy * 0.5, vz: v.z * q.speed, alive: true }; if (shake) { b.vx += gauss(r) * shake / 3; b.vz += gauss(r) * shake / 3; }
          S.world.bombs.push(b); S.bus.emit('bombDropped', { pos: { x: b.x, y: b.y, z: b.z }, plane: q });
        }
        if (!q.drops) { q.state = 'away'; q.out = 0; } break;
      case 'away':
        q.out += dt; climb(q, q.type === 'torpedo' ? 60 : q.type === 'fighter' ? 110 : 130, dt); steer(q, q.out > 2.2 && d < 1000 ? bearingTo(M, q) + q.side * 0.3 : q.heading, k.turn, dt);
        if (d > (q.type === 'fighter' ? 1150 : 1350) || q.out > 30) { if (q.load > 0) { q.state = 'hold'; q.wait = q.type === 'fighter' ? 0 : r.range(0, 6); } else q.state = 'home'; } break;
      default: // home
        steer(q, q.exit ??= bearingTo(p, q), k.turn * 0.7, dt); climb(q, q.hurt ? 80 : cruise, dt); if (dist2d(q, p) > 5200) q.alive = false;
    }
    q.speed = damp(q.speed, k.speed * (q.hurt ? 0.86 : 1), 0.6, dt); q.smoke = q.hp < q.maxHp * 0.62 ? clamp(1.05 - q.hp / q.maxHp, 0.3, 0.8) : 0;
  }
  const c = q.speed * dt * Math.cos(Math.min(0.9, Math.abs(q.pitch))); q.x += Math.sin(q.heading) * c; q.z -= Math.cos(q.heading) * c;
  if (q.state === 'falling' && q.y <= 0) {
    q.y = 0; q.alive = false; S.bus.emit('aircraftCrash', { pos: { x: q.x, y: 0, z: q.z } });
    if (p.surfaced && !p.destroyed && hullGap(p, q.x, q.z) < 6) { S.say('planehit', 'The plane has struck us!', 'bad', 'Watch officer', 1); hurt(S, 0.12, 'aircraft wreck', 0.003); }
  }
}
function hurt(S, amount, cause, leak) { const p = S.world.player; if (p.destroyed) return; damagePlayer(S, amount, cause, leak); if (p.destroyed) S.endReason = { bombs: 'Aircraft bombs sank the boat', 'air torpedo': 'An air torpedo sank the boat' }[cause] || S.endReason; }

function attack(S, q, dt, d, vx, vz, t, r) {
  const A = S.air, p = S.world.player, k = q.k, M = A.mark, sd = [30, 21, 15, 11][Math.round(A.skill)] * (1 + clamp(A.lost / 10, 0, 1.6)); q.err ??= { x: gauss(r) * sd, z: gauss(r) * sd, a: gauss(r) * [3.6, 2.4, 1.6, 1][Math.round(A.skill)] * DEG };
  if (q.type === 'bomber') {
    const fall = Math.sqrt(2 * Math.max(1, q.y) / G), reach = q.speed * (fall + (k.stick - 1) * 0.16), eta = Math.max(0, d / q.speed); aimP.x = M.x + vx * eta + q.err.x; aimP.z = M.z + vz * eta + q.err.z;
    const left = dist2d(q, aimP), want = bearingTo(q, aimP); steer(q, want, k.turn, dt); climb(q, d < 1300 ? k.run : 150, dt);
    if (left <= reach + 8) { if (Math.abs(wrapPi(want - q.heading)) < 0.2 && q.y < k.run + 45) { q.drops = Math.min(k.stick, q.load); q.next = 0; q.state = 'release'; if (dist2d(q, p) < 900 && (p.surfaced || p.scope > 0.6)) S.say('bombs', 'Bombs falling!', 'bad', 'Watch officer', 5); } else { q.state = 'away'; q.out = 0; } }
  } else if (q.type === 'torpedo') {
    if (p.depth > 6) { q.state = 'hold'; q.wait = 5; return; }
    meet(q, M, vx, vz, FISH.speed); const want = bearingTo(q, meetP); steer(q, want, k.turn, dt); climb(q, d < 1700 ? k.run : 110, dt);
    if (d < 820 && d > 430 && q.y < 34 && Math.abs(wrapPi(want - q.heading)) < 0.07) {
      const shaky = t - q.shaken < 2.5 ? gauss(r) * 6 * DEG : 0, y = q.y - 1.5; q.load = 0; q.state = 'away'; q.out = 0;
      S.world.airTorpedoes.push({ id: S.nextId++, x: q.x, y, z: q.z, vy: 0, heading: wrap2pi(q.heading + q.err.a + shaky), speed: q.speed, inAir: true, run: 0, past: false, alive: true });
      S.bus.emit('airTorpedoDropped', { pos: { x: q.x, y, z: q.z } }); if (p.depth < 9) S.say('fish', `Torpedo in the water, bearing ${brg3(bearingTo(p, q))}!`, 'bad', 'Watch officer', 3);
    } else if (d <= 430) { q.state = 'away'; q.out = 0; }
  } else { // fighter: shallow dive with cannon fire
    const tb = d / 780; aimP.x = M.x + vx * tb + q.err.x * 0.18; aimP.z = M.z + vz * tb + q.err.z * 0.18; const want = bearingTo(q, aimP); steer(q, want, k.turn, dt); climb(q, clamp((d - 90) * 0.13, k.run, 130), dt, 30);
    if (p.depth > 2.5 && A.lost > 1.5) { q.state = 'hold'; q.wait = 8; return; }
    if (d < 760 && d > 210 && Math.abs(wrapPi(want - q.heading)) < 0.06) {
      if (!q.told) { q.told = true; S.say('strafe', 'Fighter! Keep down!', 'bad', 'Watch officer', 9); }
      q.gunT -= dt; while (q.gunT <= 0) { q.gunT += 0.11; strafe(S, q, aimP, r, t); }
    }
    if (d < 170) { q.load--; q.state = 'away'; q.out = 0; q.told = false; }
  }
}
function strafe(S, q, at, r, t) {
  const v = headingVec(q.heading), sp = t - q.shaken < 2.5 ? 1.7 : 1, x = q.x + v.x * 5, y = q.y - 0.6, z = q.z + v.z * 5, R = Math.hypot(at.x - x, at.z - z), T = R / 780, s = (0.007 + 0.003 * (3 - S.air.skill)) * sp;
  const yaw = Math.atan2(at.x - x, -(at.z - z)) + gauss(r) * s, el = Math.atan2(2 - y + 4.9 * T * T, R) + gauss(r) * s * 0.5, c = Math.cos(el), dir = { x: Math.sin(yaw) * c, y: Math.sin(el), z: -Math.cos(yaw) * c };
  S.world.shells.push({ id: S.nextId++, x, y, z, vx: dir.x * 780, vy: dir.y * 780, vz: dir.z * 780, owner: 'enemy', kind: 'mg', hurt: 0.0042, t: 0, alive: true }); S.bus.emit('gunFired', { pos: { x, y, z }, dir, owner: 'enemy', kind: 'mg', ship: null });
}

// ---------------------------------------------------------------- bombs and torpedoes
function stepOrdnance(S, dt) {
  const w = S.world, p = w.player, A = S.air;
  for (const b of w.bombs) {
    b.vy -= G * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; if (b.y > 0) continue;
    b.alive = false; const gap = hullGap(p, b.x, b.z), distance = Math.hypot(gap, p.depth), loss = p.destroyed ? 0 : bombLoss(A.skill, gap, p.depth); S.bus.emit('bombExplode', { pos: { x: b.x, y: 0, z: b.z }, distance }); S.dcBoom = w.t;
    if (loss > 0) { S.say('bombhit', gap < 3 && p.depth < 2 ? 'Bomb hit!' : 'Near miss!', 'bad', 'Watch officer', 4); hurt(S, loss, 'bombs', loss * 0.024); }
  }
  for (const f of w.airTorpedoes) {
    const v = headingVec(f.heading);
    if (f.inAir) { f.vy -= G * dt; f.y += f.vy * dt; f.x += v.x * f.speed * dt; f.z += v.z * f.speed * dt; if (f.y <= 0) { f.inAir = false; f.y = 0; f.speed = FISH.speed; } continue; }
    f.y = damp(f.y, -FISH.depth, 1.2, dt); f.x += v.x * f.speed * dt; f.z += v.z * f.speed * dt; f.run += f.speed * dt;
    if (f.run > FISH.arm && p.depth < 6 && !p.destroyed) { const l = worldToLocal(p, f.x, f.z); if (inHull(l.right, l.fwd, 67, 6.2, 0.7)) { f.alive = false; S.bus.emit('airTorpedoHit', { pos: { x: f.x, y: f.y, z: f.z } }); hurt(S, [0.34, 0.45, 0.55, 0.62][Math.round(A.skill)], 'air torpedo', 0.012); continue; } }
    if (f.run > FISH.range) f.alive = false;
    if (!f.past && Math.abs(wrapPi(bearingTo(f, p) - f.heading)) > 1.7 && dist2d(f, p) > 60) { f.past = true; if (!p.destroyed) S.say('fishpast', 'Torpedo passed clear', 'good', 'Watch officer', 3); }
  }
}

// ---------------------------------------------------------------- the 2 cm gun
export function flakMuzzle(p, out = {}) { const o = localToWorld(p, 0, FLAK.fwd), yaw = p.heading + p.flak.yaw, c = Math.cos(p.flak.pitch) * FLAK.barrel; out.x = o.x + Math.sin(yaw) * c; out.y = FLAK.y - p.depth + Math.sin(p.flak.pitch) * FLAK.barrel; out.z = o.z - Math.cos(yaw) * c; return out; }
/** Yaw (absolute) and pitch that hit a plane with this gun: lead and drop. Used by the crew and by the tests. */
export function flakLead(p, q, out = {}) {
  const o = localToWorld(p, 0, FLAK.fwd), v = headingVec(q.heading), c = Math.cos(q.pitch), pv = headingVec(p.heading), y0 = FLAK.y - p.depth; let T = 0, x = 0, y = 0, z = 0, h = 0;
  for (let i = 0; i < 4; i++) { x = q.x + v.x * q.speed * c * T - o.x; z = q.z + v.z * q.speed * c * T - o.z; y = q.y + (q.vy || 0) * T - y0; h = Math.hypot(x, z); T = Math.hypot(h, y) / FLAK.v0; }
  void pv; out.yaw = wrap2pi(Math.atan2(x, -z)); out.pitch = Math.atan2(y + 0.5 * G * T * T, h); out.time = T; out.range = Math.hypot(h, y); return out;
}
const mz = {}, ld = {};
const jammed = (p) => (p.systems?.flak ?? 1) < 0.2;
function changeDrum(S, owner) { const f = S.world.player.flak; if (f.reload < 1 || f.drum >= f.drumSize || f.rounds <= 0) return false; f.rounds += f.drum; f.drum = 0; f.reload = 0; S.bus.emit('flakReload', { owner }); return true; }
function shoot(S, owner, yaw, pitch) {
  const p = S.world.player, f = p.flak, A = S.air, r = A.rng, sp = FLAK.spread * (1 + 0.12 * S.hs), a = yaw + gauss(r) * sp, e = pitch + gauss(r) * sp, c = Math.cos(e), m = flakMuzzle(p, mz), dir = { x: Math.sin(a) * c, y: Math.sin(e), z: -Math.cos(a) * c };
  f.drum--; A.hot = S.world.t; S.world.flakShells.push({ id: S.nextId++, x: m.x, y: m.y, z: m.z, vx: dir.x * FLAK.v0, vy: dir.y * FLAK.v0, vz: dir.z * FLAK.v0, owner, age: 0, alive: true });
  S.bus.emit('flakFired', { owner, pos: { x: m.x, y: m.y, z: m.z }, dir });
  if (f.drum <= 0) { S.bus.emit('flakEmpty', { owner }); if (f.rounds > 0) changeDrum(S, owner); else S.say('noflak', 'No more flak ammunition!', 'bad', 'Gun crew', 60); }
}
function stepGun(S, dt) {
  const p = S.world.player, f = p.flak, A = S.air, t = S.world.t, sys = p.systems?.flak ?? 1; f.firing = t - A.hot < 0.2; A.crewing = false;
  if (f.manned && (!p.surfaced || p.destroyed)) { f.manned = false; A.held = false; A.tap = 0; }
  if (f.reload < 1) { f.reload = Math.min(1, f.reload + dt / FLAK.change * (0.5 + 0.5 * sys)); if (f.reload >= 1) { const n = Math.min(f.drumSize, f.rounds); f.drum = n; f.rounds -= n; } }
  if (!f.manned && !(A.planes.length && p.surfaced)) { f.yaw = wrapPi(f.yaw + clamp(wrapPi(Math.PI - f.yaw), -dt, dt)); f.pitch = damp(f.pitch, 0.42, 1, dt); return; }
  A.gap = Math.max(-0.05, A.gap - dt); let yaw, pitch, fire = false;
  if (f.manned) { yaw = A.wantYaw; pitch = A.wantPitch; fire = A.held || A.tap > 0; }
  else {
    if (p.destroyed || jammed(p)) return; const q = crewTarget(S); if (!q) return; const L = flakLead(p, q, ld); A.crewing = L.range < 900;
    A.burstT -= dt; if (A.burstT <= 0) { A.burstT = A.rng.range(1.5, 2.4); A.burst = L.range < 850 && f.reload >= 1 ? 5 : 0; const e = [0.03, 0.036, 0.042, 0.046][Math.round(A.skill)] * (A.cfg?.crew ?? 1) * (0.6 + 260 / Math.max(120, L.range)); A.errA = gauss(A.rng) * e; A.errE = gauss(A.rng) * e * 0.7; if (A.burst) S.say('flakcrew', 'Flak opens fire', 'info', 'Gun crew', 60); }
    yaw = L.yaw + A.errA; pitch = L.pitch + A.errE; fire = A.burst > 0;
  }
  const slew = FLAK.slew * dt * (f.manned ? 1 : 0.6); f.yaw = wrapPi(f.yaw + clamp(wrapPi(yaw - p.heading - f.yaw), -slew, slew)); f.pitch = clamp(f.pitch + clamp(pitch - f.pitch, -slew, slew), FLAK.lowest, FLAK.highest);
  if (!fire || jammed(p) || f.reload < 1) return; if (!f.manned && Math.abs(wrapPi(yaw - p.heading - f.yaw)) > 0.03) return;
  while (A.gap <= 0 && f.drum > 0 && f.reload >= 1) { A.gap += 1 / (FLAK.rate * (0.6 + 0.4 * sys)); if (!f.manned && A.burst-- <= 0) break; if (A.tap > 0) A.tap--; shoot(S, f.manned ? 'player' : 'crew', p.heading + f.yaw, f.pitch); }
}
function crewTarget(S) { const p = S.world.player; let b = null, bd = 1200; for (const q of S.air.planes) if (active(q) && (q.state !== 'home' || q.hurt)) { const d = Math.hypot(dist2d(q, p), q.y); if (d < bd) { bd = d; b = q; } } return b; }

function strike(S, q, owner) {
  const A = S.air, x = q.x, y = q.y, z = q.z; q.hp--; q.shaken = S.world.t; S.bus.emit('aircraftHit', { plane: q, pos: S.hitAir || { x, y, z } });
  if (q.hp <= 0) {
    q.hp = 0; q.state = 'falling'; q.smoke = 1; q.fall = 0; q.spin = A.rng() < 0.5 ? -1 : 1; q.load = 0; S.world.stats.planes++; S.bus.emit('aircraftDown', { plane: q, pos: { x, y, z } });
    S.say('down' + q.id, `${q.k.name} is going down!`, 'good', owner === 'player' ? 'Watch officer' : 'Gun crew', 1);
  } else if (q.hp <= q.maxHp * 0.34 && !q.hurt) { q.hurt = true; if (A.rng() < 0.4 && q.state !== 'home') { q.state = 'home'; q.load = 0; S.say('broke', `${q.k.name} is damaged and turns away`, 'good', 'Watch officer', 4); } }
}
function stepFlakShells(S, dt) {
  const w = S.world, list = w.flakShells, P = S.air.planes;
  for (const s of list) {
    const x = s.x, y = s.y, z = s.z; s.age += dt; s.vy -= G * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
    for (const q of P) { // closest approach during this step; the plane moves as well
      if (!active(q) || !q.alive) continue; const ax = x - q.px, ay = y - q.py, az = z - q.pz, bx = s.x - q.x - ax, by = s.y - q.y - ay, bz = s.z - q.z - az, R = q.k.r * S.air.hitScale; if (ax * ax + az * az > 90000 && Math.abs(ax) + Math.abs(az) > 700) continue;
      const u = clamp(-(ax * bx + ay * by + az * bz) / (bx * bx + by * by + bz * bz || 1)), ex = ax + bx * u, ey = ay + by * u, ez = az + bz * u;
      if (Math.hypot(ex, ey * 1.6, ez) < R) { s.alive = false; const k = 0.45; S.hitAir = { x: q.px + (q.x - q.px) * u + ex * k, y: q.py + (q.y - q.py) * u + ey * k, z: q.pz + (q.z - q.pz) * u + ez * k }; strike(S, q, s.owner); S.hitAir = null; break; }
    }
    if (!s.alive) continue;
    if (s.y <= 0) { s.alive = false; S.bus.emit('shellSplash', { pos: { x: s.x, y: 0, z: s.z }, kind: 'mg' }); } else if (s.age > FLAK.life) { s.alive = false; S.bus.emit('flakBurst', { pos: { x: s.x, y: s.y, z: s.z } }); }
  }
}

// ---------------------------------------------------------------- who sees whom
function look(S) {
  const A = S.air, p = S.world.player, L = light(S); let R = 0, chance = 1; const out = p.scope > 0.4 && p.depth > 5 && p.depth < 15.2;
  if (p.depth < 1.2) R = 2250; else if (p.depth < 3.2) { R = 1100; chance = 0.8; } else if (p.depth < 9) { R = 480; chance = 0.4; } else if (p.depth < 16) { R = 210; chance = 0.05; } // the dark shape under clear water
  if (out && R < 420) { R = 420; chance = 0.02 + 0.06 * Math.min(1, Math.abs(p.speed) / 3); } R *= L; if (!R || p.destroyed) return;
  for (const q of A.planes) {
    if (!active(q) || q.state === 'home' || dist2d(q, p) > R || (chance < 1 && A.rng() > chance)) continue;
    A.mark.x = p.x; A.mark.z = p.z; A.lost = 0; if (!A.seen) spotted(S); return;
  }
}
function spotted(S) {
  const A = S.air, p = S.world.player; A.seen = true; A.warned = true; let n = 0;
  S.say('airseen', p.surfaced ? 'They attack! Man the flak or dive!' : 'A plane has seen us! Go deep!', 'bad', 'Watch officer', 25);
  for (const q of A.planes) if (q.state === 'search' && dist2d(q, A.mark) < 4200 && q.load > 0) { q.state = 'hold'; q.wait = n * 9; if (!n) q.wait = 0; n++; }
  if (S.world.ships.some((s) => s.escort && !s.anchored && isAfloat(s) && dist2d(s, p) < 4500)) { if (p.depth < 8) datum(S, p.x, p.z, 240, 'aircraft', null, 2); else { S.hunt.t = Math.max(S.hunt.t, S.world.t - 150); raiseAlert(S, 1, 'aircraft', null); } } // the pilot tells the ships; a feather of a periscope is only a rumour
}

export function stepAir(S, dt) {
  const A = S.air, w = S.world, p = w.player, t = w.t, cfg = A.cfg;
  if (cfg) {
    if (cfg.mode === 'cover') coverCentre(S);
    if (p.depth < 3 && A.seen && !p.destroyed && A.planes.some(busy)) { A.mark.x = p.x; A.mark.z = p.z; A.lost = 0; } else A.lost += dt;
    if ((A.lookT -= dt) <= 0) { A.lookT = 0.5; look(S); watch(S); }
    for (const q of A.planes) flyPlane(S, q, dt);
    stepOrdnance(S, dt);
    if (A.seen && A.lost > 26 || p.destroyed) { let n = 0; for (const q of A.planes) if (busy(q) && q.state !== 'release') { q.state = q.orbit && !p.destroyed ? 'search' : 'home'; n++; } if (A.seen && n && !p.destroyed) S.say('airlost', 'The planes have lost us', 'good', 'Officer', 20); A.seen = false; }
    if (A.seen && !A.planes.some((q) => busy(q))) A.seen = false;
  }
  stepGun(S, dt); if (w.flakShells.length) stepFlakShells(S, dt);
  cull(A.planes, alive); cull(w.bombs, alive); cull(w.airTorpedoes, alive); cull(w.flakShells, alive);
  if (cfg) { schedule(S, dt, t); mood(S, t); }
}
const alive = (o) => o.alive;

/** What the crew reports. */
function watch(S) {
  const A = S.air, w = S.world, p = w.player; if (p.destroyed) return; const eyes = p.depth < 1.2 ? SEE.crew : p.scope > 0.8 && p.depth < 15.2 ? SEE.crewScope : 0; if (!eyes) return;
  let n = 0, near = null, nd = 1e9; for (const q of A.planes) if (active(q) && !q.reported) { const d = dist2d(q, p); if (d < nd) { nd = d; near = q; } }
  if (!near || nd > eyes * light(S) * (A.sun && !near.orbit ? 0.62 : 1)) return;
  for (const q of A.planes) if (active(q) && !q.reported && dist2d(q, near) < 1500) { q.reported = true; n++; }
  const b = bearingTo(p, near); A.warned = true; S.bus.emit('aircraftSighted', { count: n, bearing: b }); S.say('sight' + near.id, near.orbit ? `Aircraft over the ships, bearing ${brg3(b)}` : `${A.sun ? 'Out of the sun! ' : ''}${n > 1 ? n + ' aircraft' : 'Aircraft'}, bearing ${brg3(b)}!`, near.orbit ? 'warn' : 'bad', 'Watch officer', 1);
}
/** Waves with pauses between them, or a standing patrol over the ships. */
function schedule(S, dt, t) {
  const A = S.air, cfg = A.cfg, w = S.world, p = w.player; if (p.destroyed || w.status !== 'running') return;
  if (cfg.mode === 'cover') { if (A.planes.length < cfg.planes.length) { if (!A.refill) A.refill = t + (cfg.relief ?? 240); if (t > A.refill) { A.refill = 0; const used = new Set(A.planes.map((q) => q.slot)), i = cfg.planes.findIndex((_, k) => !used.has(k)); if (coverCentre(S)) spawnCover(S, cfg.planes[i][0], cfg.planes[i][1], i, false); else A.refill = 1e9; } } return clear(S); }
  if (A.planes.length || w.bombs.length || w.airTorpedoes.length) { A.busy = true; return; }
  if (A.busy) { A.busy = false; const g = cfg.gap || [40, 60]; A.nextT = t + A.rng.range(g[0], g[1]); clear(S); }
  if (t < A.nextT) return; if (p.depth > 16) { A.nextT = t + 15; return; } // nothing to find: they look elsewhere
  const L = cfg.waves, i = A.wave < L.length ? A.wave : Math.max(0, L.length - (cfg.repeat || 1)) + (A.wave - L.length) % (cfg.repeat || 1); launchWave(S, L[i]); A.wave++; A.busy = true;
}
function clear(S) { const A = S.air, w = S.world; if (A.warned && !A.planes.length && !w.bombs.length && !w.airTorpedoes.length) { A.warned = false; A.sun = false; S.bus.emit('aircraftGone', {}); S.say('clear', 'Skies clear', 'good', 'Watch officer', 5); } }
/** A mission without ships: the alarm level and the HUD eye follow the planes. */
function mood(S, t) {
  const A = S.air, w = S.world; if (w.ships.length) return; const h = S.hunt, lv = S.world.player.destroyed ? 0 : A.seen ? 3 : A.warned && A.planes.length ? 2 : 0;
  h.level = lv; h.t = t; S.said.set('al0', t); S.said.set('al1', t); A.notice = A.seen ? (A.lost < 1.5 ? 1 : 0.6) : 0;
}

export function airCommands(S) {
  const p = S.world.player, A = S.air;
  return {
    manFlak(on) {
      if (p.destroyed) return false; if (!on) { p.flak.manned = false; A.held = false; A.tap = 0; return true; }
      if (!p.surfaced) { S.say('flakdry', 'Surface first', 'warn', 'Gun crew', 3); return false; }
      if (jammed(p)) S.say('flakjam', 'The flak gun does not fire. Repair it', 'warn', 'Gun crew', 6);
      if (!p.flak.manned) { A.wantYaw = wrap2pi(p.heading + p.flak.yaw); A.wantPitch = p.flak.pitch; } p.gun.manned = false; p.flak.manned = true; return true;
    },
    aimFlak(yawAbs, pitch) { A.wantYaw = yawAbs; A.wantPitch = clamp(pitch, FLAK.lowest, FLAK.highest); },
    fireFlak(held) { const was = A.held; A.held = !!held && p.flak.manned; if (A.held && !was) { A.tap = p.flak.reload >= 1 ? 3 : 0; if (jammed(p)) S.say('flakjam', 'The flak gun does not fire. Repair it', 'warn', 'Gun crew', 6); }   // a tap is a burst of three
      if (A.held && !p.flak.drum && !p.flak.rounds && p.flak.reload >= 1) S.say('noflak', 'No more flak ammunition!', 'bad', 'Gun crew', 6); return A.held; },
    reloadFlak() { return changeDrum(S, 'player'); },
  };
}
