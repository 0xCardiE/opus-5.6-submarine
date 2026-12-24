// The player's submarine: handling, buoyancy, machinery, air, damage control.
import { clamp, damp, approach, wrapPi, wrap2pi, KN, TAU, headingVec, DEG } from '../core/math.js';
import { SUB, TELEGRAPH } from '../core/constants.js';
import { waterDepth } from './util.js';
import { damageSystems, newSystems, power } from './repairs.js';
import { stepNoise, addNoise } from './stealth.js';

export const BOATS = {
  type7:  { surf: 17,   sub: 7.6 },   // torpedoes: see torpedoes.js
  gato:   { surf: 20.5, sub: 8.7 },
  uclass: { surf: 12,   sub: 8.5 },
};
const KEEL = 4.8;                 // keel below the waterline when surfaced
const AIR_TIME = 65 * 60, BATT_FLANK = 16 * 60;

export function createPlayer(sc) {
  const s = sc.player, tubes = [];
  for (let i = 0; i < (sc.bow ?? 4); i++) tubes.push({ id: tubes.length + 1, where: 'bow', state: 'ready', progress: 1 });
  for (let i = 0; i < (sc.stern ?? 0); i++) tubes.push({ id: tubes.length + 1, where: 'stern', state: 'ready', progress: 1 });
  const depth = s.depth || 0, boat = BOATS[sc.boat] || BOATS.type7, tg = s.telegraph ?? 4;
  const vmax = (depth < 2 ? boat.surf : boat.sub) * KN;
  return {
    x: s.x, z: s.z, depth, orderedDepth: depth, vy: 0, heading: wrap2pi(s.heading || 0), orderedHeading: null, rudder: 0,
    speed: TELEGRAPH[tg].f * vmax, telegraph: tg, pitch: 0, roll: 0, surfaced: depth < 1.2, battery: 1, diesel: depth < 1.2, air: 1, hull: 1, flooding: 0,
    silent: false, noise: 0.2, visibility: 0, scope: 0, scopeWanted: false, seaFloor: 1000, tubes, torpedoes: sc.torpedoes ?? 6, salvo: 1,
    gun: { yaw: 0, pitch: 0.02, ready: 1, ammo: sc.gunAmmo ?? 60, manned: false },
    tdc: { targetId: null, quality: 0, range: 0, bearing: 0, aob: 0, speed: 0, solution: null },
    systems: newSystems(), repair: { priority: null, job: null, progress: 0 },
    // extras
    crushDepth: SUB.crushDepth, testDepth: SUB.testDepth, grounded: false, onBottom: false, leak: 0, yawRate: 0, crash: false, destroyed: false, lastDamage: null, turnedAway: 0,
  };
}

export function initPlayer(S) {
  S.pl = { rudderCmd: 0, ballast: 0, groanT: 0, groundT: -99, airT: 0, boat: BOATS[S.scenario.boat] || BOATS.type7, wasSurfaced: S.world.player.surfaced, warn: {} };
  S.world.player.seaFloor = waterDepth(S, S.world.player.x, S.world.player.z);
}

export const depthLimit = (S) => Math.min(230, S.world.player.seaFloor - KEEL - 1.5);

export function orderDepth(S, m, crash = false) {
  const p = S.world.player; if (p.destroyed) return;
  const lim = Math.max(0, depthLimit(S)), was = p.orderedDepth;
  m = clamp(m, 0, 230);
  if (m > lim) { m = lim; S.say('shoal', `Only ${Math.round(p.seaFloor)} metres of water here`, 'warn', 'Navigator', 25); }
  if (m < 1.2 && was > 1.2 && m < 0.5) m = 0;
  p.orderedDepth = m; p.crash = crash;
  if (p.surfaced && m >= 1.2 && was < 1.2) {
    S.pl.ballast = 0; if (p.gun.manned) p.gun.manned = false;
    S.bus.emit('dive', {}); S.say('dive', crash ? 'ALARM! Crash dive!' : 'Clear the bridge. Dive', crash ? 'warn' : 'info', 'Officer', 4);
  } else if (!p.surfaced && m < 0.5 && was >= 0.5) { S.bus.emit('blowBallast', {}); addNoise(S, 0.6, 'tanks'); S.say('blow', 'Blow main ballast. Surface', 'info', 'Chief engineer', 4); }
  if (m > SUB.periscopeMaxDepth && p.scopeWanted) p.scopeWanted = false;
}

export function damagePlayer(S, amount, cause, leak = amount * 0.02) {
  const p = S.world.player; if (p.destroyed || amount <= 0 && leak <= 0) return;
  p.hull = Math.max(0, p.hull - amount); p.leak = Math.min(0.03, p.leak + leak); p.lastDamage = cause;
  S.bus.emit('playerDamaged', { amount, cause, flooding: p.flooding });
  if (p.hull <= 0) return destroyPlayer(S, cause);
  if (cause !== 'grounding' && cause !== 'the seabed') damageSystems(S, amount, cause);
  if (amount > 0.02) {
    if (p.hull < 0.3) S.say('dmg', `Hull at ${Math.round(p.hull * 100)} percent! She cannot take more`, 'bad', 'Chief engineer', 12);
    else if (leak > 0.003) S.say('dmg', S.rng.pick(['Water in the engine room!', 'Leak in the control room!', 'Seawater valve broken, we take water!']), 'bad', 'Chief engineer', 10);
    else S.say('dmg', S.rng.pick(['Light damage. Glass and gauges only', 'Some gauges broken. Hull is holding']), 'warn', 'Chief engineer', 12);
  }
}
export function destroyPlayer(S, cause) {
  const p = S.world.player; if (p.destroyed) return;
  p.destroyed = true; p.hull = 0; p.scopeWanted = false; p.gun.manned = false; p.telegraph = 2; p.orderedDepth = Math.max(0, p.seaFloor - KEEL);
  S.bus.emit('playerDestroyed', { cause }); S.endAt = S.world.t + 5; S.endReason = { crush: 'The sea crushed the hull', flooding: 'The boat flooded and sank', air: 'The crew ran out of air' }[cause] || `The boat was lost: ${cause}`;
}

export function stepPlayer(S, dt) {
  const w = S.world, p = w.player, L = S.pl, boat = L.boat, t = w.t;
  p.seaFloor = waterDepth(S, p.x, p.z);
  // ---- engines
  const under = clamp((p.depth - 1.5) / 4), vmax = (boat.surf + (boat.sub - boat.surf) * under) * KN;
  let f = TELEGRAPH[p.telegraph].f;
  if (p.silent) f = clamp(f, -0.2, 0.3);
  p.diesel = p.depth < 2 && !p.destroyed;
  if (!p.diesel && p.battery <= 0) f = clamp(f, -0.08, 0.08);
  if (p.destroyed) f = 0;
  const turnLoss = 1 - 0.28 * Math.min(1, Math.abs(p.yawRate) / 0.05), target = f * vmax * turnLoss * (1 - 0.35 * p.flooding) * (0.7 + 0.3 * Math.min(1, p.hull * 2)) * power(p, 'engines', 0.62);
  p.speed = damp(p.speed, target, Math.abs(target) > Math.abs(p.speed) ? 1 / 22 : 1 / 28, dt);
  // ---- rudder
  if (p.orderedHeading !== null && !p.destroyed) {
    const e = wrapPi(p.orderedHeading - p.heading); L.rudderCmd = clamp((e * 3.2 - p.yawRate * 14) * (p.speed < -0.3 ? -1 : 1), -1, 1);
  }
  p.rudder = approach(p.rudder, p.destroyed ? 0 : L.rudderCmd, 0.4 * dt);
  const R = 165 - 60 * under, twist = Math.abs(f) > 0.05 && !(p.battery <= 0 && !p.diesel) ? 0.0032 * Math.sign(f) : 0; // engines help the boat turn at low speed
  p.yawRate = damp(p.yawRate, p.rudder * (p.speed / R + twist), 0.45, dt);
  p.heading = wrap2pi(p.heading + p.yawRate * dt);
  p.roll = damp(p.roll, clamp(p.yawRate * p.speed * 0.32, -0.14, 0.14), 0.8, dt);
  // ---- move, with the seabed
  const v = headingVec(p.heading), nx = p.x + v.x * p.speed * dt, nz = p.z + v.z * p.speed * dt, wd = S.landless ? p.seaFloor : waterDepth(S, nx, nz);
  if (wd < KEEL + 0.3 && wd <= p.seaFloor) {
    if (Math.abs(p.speed) > 0.5 && t - L.groundT > 6) {
      L.groundT = t; S.bus.emit('grounded', {}); S.say('aground', 'We are aground! Engines astern', 'bad', 'Navigator', 12);
      if (Math.abs(p.speed) > 2) damagePlayer(S, 0.012 * Math.abs(p.speed), 'grounding');
    }
    p.speed *= Math.max(0, 1 - 4 * dt); p.grounded = true;
  } else { p.x = nx; p.z = nz; p.grounded = false; }
  // ---- depth
  let want = p.orderedDepth;
  const air0 = p.air <= 0; if (air0 && !p.destroyed && p.orderedDepth > 0) { orderDepth(S, 0); want = 0; }
  const spd = clamp(Math.abs(p.speed) / 3.2), e = want - p.depth;
  L.ballast = p.surfaced && want >= 1.2 ? Math.min(1, L.ballast + dt / (p.crash ? 9 : 13)) : p.surfaced ? 0 : 1;
  const down = (p.crash ? 0.45 : 0.32) + (p.depth > 12 ? 0.35 + spd * 0.2 : 0) + spd * 0.27, up = (want < 0.5 ? 0.85 : 0.3) + spd * 0.5;
  let rate = clamp(e * 0.12, -up * (1 - 0.4 * p.flooding), down) + p.flooding * 0.35 * (p.depth > 2 ? 1 : 0) + (S.hide?.trim || 0); // trim: the push of a cold water layer
  if (p.surfaced && want >= 1.2 && L.ballast < 1) rate = Math.min(rate, 0.05 + 0.3 * L.ballast * L.ballast); // the tanks fill: slow at first, then faster and faster
  if (p.destroyed) rate = 1.6;
  L.sink = damp(L.sink || 0, rate, 0.24, dt);
  p.depth += L.sink * dt;
  if (p.depth <= 0) { p.depth = 0; if (L.sink < 0) L.sink = 0; }
  const floor = p.seaFloor - KEEL; p.onBottom = false;
  if (p.depth > floor && floor > 0) {
    if (L.sink > 0.5 && !p.destroyed) { damagePlayer(S, 0.03 * L.sink, 'the seabed', 0); S.say('bottom', 'We touched the bottom', 'warn', 'Navigator', 15); }
    if (Math.abs(p.speed) > 1.6 && !p.destroyed && t - L.groundT > 8) { L.groundT = t; S.bus.emit('grounded', {}); damagePlayer(S, 0.015 * Math.abs(p.speed), 'the seabed'); S.say('bottom', 'We scrape the bottom! Come up', 'warn', 'Navigator', 15); }
    p.depth = floor; L.sink = 0; p.onBottom = true; p.speed *= Math.max(0, 1 - 0.25 * dt);
    if (p.orderedDepth > floor) p.orderedDepth = Math.max(0, floor);
  }
  p.vy = -L.sink;
  p.pitch = damp(p.pitch, p.destroyed ? -0.35 : clamp(-L.sink / Math.max(2.6, Math.abs(p.speed)) * 0.9, -0.21, 0.24) - (p.crash && want > 1 && p.depth < 16 ? 0.085 * Math.min(1, L.ballast * 1.4) * clamp((16 - p.depth) / 8) : 0), 0.5, dt); // a crash dive flies the bow under first
  p.surfaced = p.depth < 1.2;
  if (p.surfaced !== L.wasSurfaced) {
    L.wasSurfaced = p.surfaced;
    if (p.surfaced) { p.crash = false; S.bus.emit('surface', {}); S.say('surf', 'Boat is on the surface', 'info', 'Officer', 10); }
  }
  // ---- periscope
  if (p.scopeWanted && p.depth > SUB.periscopeMaxDepth + 0.6) p.scopeWanted = false;
  p.scope = approach(p.scope, p.scopeWanted ? 1 : 0, dt / 3);
  if (p.gun.manned && !p.surfaced) p.gun.manned = false;
  // ---- battery, air
  if (p.destroyed) return;
  if (p.diesel) { const cells = power(p, 'batteries', 0.5); p.battery = Math.min(Math.max(p.battery, cells), p.battery + dt / (18 * 60) * (1.1 - 0.7 * Math.abs(f))); p.air = Math.min(1, p.air + dt / 40); L.airT = 0; }
  else {
    p.battery = Math.max(0, p.battery - dt / BATT_FLANK * (2 - power(p, 'batteries')) * (0.035 + Math.pow(Math.min(1, Math.abs(p.speed) / (boat.sub * KN)), 2.2)));
    p.air = Math.max(0, p.air - dt / AIR_TIME * (p.silent ? 0.8 : 1));
    if (air0) { L.airT += dt; S.say('air0', 'No more air! We must surface now', 'bad', 'Chief engineer', 20); if (L.airT > 150) destroyPlayer(S, 'air'); }
    if (p.battery < 0.2) S.say('batt', 'Battery below 20 percent', 'warn', 'Chief engineer', 120);
    if (p.air < 0.25 && !air0) S.say('air', 'The air becomes foul', 'warn', 'Chief engineer', 150);
  }
  // ---- flooding
  p.leak *= Math.exp(-dt / 55);
  if (p.leak < 1e-5) p.leak = 0;
  const pumps = p.flooding > 0 && !p.silent && (p.battery > 0 || p.diesel);
  p.pumping = pumps;
  p.flooding = clamp(p.flooding + (p.leak * (p.surfaced ? 0.6 : 1 + p.depth / 250) - (pumps ? 0.0045 * power(p, 'pumps', 0.35) : 0.0006)) * dt);
  if (p.flooding >= 1) return destroyPlayer(S, 'flooding');
  if (p.flooding > 0.6) S.say('flood', 'We are too heavy! Pumps cannot hold the water', 'bad', 'Chief engineer', 25);
  // ---- deep water
  p.crushDepth = SUB.crushDepth * (0.62 + 0.38 * p.hull);
  if (p.depth > SUB.testDepth * 0.78) {
    L.groanT -= dt; if (L.groanT <= 0) { L.groanT = S.rng.range(5, 13) * (p.depth > SUB.testDepth ? 0.5 : 1); S.bus.emit('crush', {}); }
    if (p.depth > SUB.testDepth) {
      S.say('deep', `Depth ${Math.round(p.depth)} metres, below test depth!`, 'bad', 'Chief engineer', 20);
      p.hull -= dt * 0.012 * (p.depth - SUB.testDepth) / 60; if (S.rng() < dt * 0.05) p.leak += 0.002;
      if (p.hull <= 0) return destroyPlayer(S, 'crush');
    }
    if (p.depth > p.crushDepth) return destroyPlayer(S, 'crush');
  }
  // ---- signature: noise
  const vn = Math.min(1.2, Math.abs(p.speed) / (boat.sub * KN));
  let n = p.diesel ? 0.45 + 0.5 * Math.min(1, Math.abs(p.speed) / (boat.surf * KN)) : 0.045 + 0.8 * Math.pow(vn, 1.5) * (p.depth < 25 ? 1.1 : 1);
  if (pumps) n += 0.12; if (S.wp.loading) n += 0.07; if (!p.diesel && Math.abs(L.sink) > 0.8) n += 0.06;
  if (p.silent && !p.diesel) n *= 0.45;
  n += stepNoise(S, dt);
  p.noise = damp(p.noise, clamp(n), 1.2, dt);
}
