// Simulation entry point. Pure JS: no three, no DOM.
//   createSim(scenario, { terrain, waves, bus, seed }) -> { world, step(dt), cmd }
import { clamp, makeRng, wrap2pi } from '../core/math.js';
import { ENV_PRESETS } from '../core/envpresets.js';
import { SUB, TELEGRAPH } from '../core/constants.js';
import { lightLevel } from './util.js';
import { createPlayer, initPlayer, stepPlayer, orderDepth, depthLimit } from './player.js';
import { initWeapons, stepTorpedoes, stepShells, stepCharges, stepGun, cullWeapons, updateTDC, lockTarget, fireTorpedo, fireGun, triggerGun, gunMuzzle, GUN } from './weapons.js';
import { createShipState, initAI, stepShips } from './ai.js';
import { initDetection, updateDetection, fix } from './detection.js';
import { initContacts, updateContacts, pickTarget } from './contacts.js';
import { initObjectives, updateObjectives } from './objectives.js';
import { initAir, stepAir, airCommands } from './air.js';
import { setTorpedoKind } from './torpedoes.js';
import { initSurvivors, stepSurvivors } from './survivors.js';
import { initBreakup, stepBreakup } from './breakup.js';
import { initRepairs, stepRepairs, setRepair } from './repairs.js';
import { initStorm, stepStorm } from './storm.js';
import { initLeaks, stepLeaks } from './leaks.js';
import { initStealth, stepStealth, releaseDecoy } from './stealth.js';

export function createSim(scenario, { terrain = null, waves = null, bus = null, seed = 1 } = {}) {
  const preset = ENV_PRESETS[scenario.env] || ENV_PRESETS.moonlit;
  bus = bus || { emit() {}, on() {} };
  const S = {
    scenario, terrain, waves, bus, seed, rng: makeRng(seed), nextId: 1000, deep: scenario.seaDepth || 3000, landless: !terrain || !!terrain.isOpenSea, light: lightLevel(scenario.env), hs: preset.sea ? preset.sea.hs : 1,
    view: null, byId: new Map(), said: new Map(), sayT: [], delayed: [],
  };
  S.say = (key, text, kind = 'info', speaker, cool = 10) => {
    const t = S.world.t, last = S.said.get(key); if (last !== undefined && t - last < cool) return;
    while (S.sayT.length && t - S.sayT[0] > 5) S.sayT.shift(); if (S.sayT.length >= 3 && kind === 'info' || S.quiet && kind === 'info') return; // quiet: charges are in the water
    S.said.set(key, t); S.sayT.push(t); bus.emit('message', { text, kind, speaker });
  };
  S.gunHit = (s) => fix(S, s, 'lookout', 90, 3);
  const world = S.world = {
    t: 0, scenario, status: 'running', reason: null, stats: { tonnage: 0, sunk: [], fired: 0, hits: 0, shells: 0, shellHits: 0, timesDetected: 0 }, objectives: [], alert: 0, detection: 0, detectedBy: null,
    player: createPlayer(scenario), ships: [], torpedoes: [], depthCharges: [], shells: [], flares: [], contacts: [], pings: [],
  };
  scenario.ships.forEach((d, i) => { const s = createShipState(S, d, i + 1); world.ships.push(s); S.byId.set(s.id, s); });
  initPlayer(S); initStealth(S); initWeapons(S); initDetection(S); initAI(S); initObjectives(S); initContacts(S);
  initRepairs(S); initLeaks(S); initSurvivors(S); initBreakup(S); initAir(S); initStorm(S, preset);

  function tick(dt) {
    world.t += dt;
    stepPlayer(S, dt); stepStealth(S, dt); stepGun(S, dt); stepTorpedoes(S, dt); stepShells(S, dt); stepCharges(S, dt); stepShips(S, dt);
    stepSurvivors(S, dt); stepBreakup(S, dt); S.lk.busy = stepLeaks(S, dt); stepRepairs(S, dt); stepAir(S, dt);
    stepStorm(S, dt); updateDetection(S, dt); if (S.air.notice > world.detection) { world.detection = S.air.notice; world.detectedBy = 'lookout'; } updateContacts(S, dt); updateTDC(S, dt); updateObjectives(S, dt); cullWeapons(S);
  }
  const p = world.player, live = () => !p.destroyed;
  const air = airCommands(S);
  const cmd = {
    ...air, setRepair(key) { return setRepair(S, key); },
    setTelegraph(i) { if (!live()) return; i = clamp(Math.round(i), 0, TELEGRAPH.length - 1); if (i !== p.telegraph) { p.telegraph = i; bus.emit('telegraph', { index: i }); } },
    telegraph(d) { cmd.setTelegraph(p.telegraph + d); },
    setRudder(v) { if (!live()) return; v = clamp(v, -1, 1); if (v === 0 && !S.pl.manual) return; S.pl.manual = v !== 0; S.pl.rudderCmd = v; p.orderedHeading = null; }, // setRudder(0) every frame does not cancel steerTo
    steerTo(b) { if (live()) { p.orderedHeading = wrap2pi(b); S.pl.manual = false; } },
    setDepth(m) { orderDepth(S, m); },
    changeDepth(d) { orderDepth(S, Math.max(0, p.orderedDepth + d)); },
    surface() { orderDepth(S, 0); },
    periscopeDepth() { orderDepth(S, SUB.periscopeDepth); },
    dive() { if (!live()) return; p.scopeWanted = false; if (p.telegraph < 6 && !p.silent) cmd.setTelegraph(6); orderDepth(S, Math.min(world.layer?.known ? Math.max(80, world.layer.depth + 14) : 80, Math.max(0, depthLimit(S))), true); }, // a layer that the crew knows: go below it
    setScope(on) {
      if (!live()) return false; if (on && p.depth > SUB.periscopeMaxDepth) { S.say('scope', 'Too deep for the periscope', 'warn', 'Officer', 4); return false; }
      if (!!on !== p.scopeWanted) { p.scopeWanted = !!on; bus.emit('scope', { up: !!on }); } return true;
    },
    toggleSilent() { if (!live()) return; p.silent = !p.silent; S.say('silent', p.silent ? 'Silent running. Pumps off' : 'Silent running ends', 'info', 'Officer', 0.5); return p.silent; },
    lock(id) { return lockTarget(S, id); },
    lockNearest(bearing, half = 0.12) { const s = pickTarget(S, bearing, half); if (!s) return null; return lockTarget(S, s.id); },
    releaseDecoy() { return releaseDecoy(S); },
    cycleSalvo() { p.salvo = p.salvo === 1 ? 2 : p.salvo === 2 ? 4 : 1; return p.salvo; },
    fireTorpedo(o) { return fireTorpedo(S, o); }, setTorpedoKind(kind) { return setTorpedoKind(S, kind); },
    aimGun(yawAbs, pitch) { S.wp.gunYaw = yawAbs; S.wp.gunPitch = clamp(pitch, -0.07, 0.52); },
    fireGun() { return fireGun(S); },
    triggerGun(on) { triggerGun(S, on); },
    manGun(on) {
      if (!live()) return false; if (on && S.hs > 3) { S.say('gunSea', 'Too much sea for the deck gun', 'warn', 'Gun crew', 3); return false; } if (on && !p.surfaced) { S.say('gun', 'Surface first', 'warn', 'Gun crew', 3); return false; }
      if (on) { air.manFlak(false); } if (on && !p.gun.manned) { S.wp.gunYaw = p.heading + p.gun.yaw; S.say('mangun', 'Gun crew to the deck gun', 'info', 'Officer', 5); } p.gun.manned = !!on; return true;
    },
    setView(v) { S.view = v ? Object.assign(S.view || { mode: 'bridge', bearing: 0, fov: 1 }, v) : null; },
  };
  return { world, cmd, step(dt) { while (dt > 1e-6) { const h = Math.min(0.05, dt); tick(h); dt -= h; } }, gunMuzzle: () => gunMuzzle(p), GUN, _S: S };
}
export { GUN };
