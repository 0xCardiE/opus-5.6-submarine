// Damage to ships, fires, flooding and the ways a ship sinks.
import { clamp, worldToLocal, localToWorld, smoothstep, KN } from '../core/math.js';
import { waterDepth } from './util.js';
import { structuralHit, stepStructure, spillOil, igniteOil } from './structure.js';
import { startChain, fitChain, wreckGoes, sinkPhase } from './breakup.js';

const WARSHIP = { carrier: 1, battleship: 1, destroyer: 1, corvette: 1, patrol: 1 };
const FUEL = { tanker: 1, carrier: 0.55 };
const isMunition = (s) => /munition|ammunition|explosive/i.test(s.cargo || s.name || '');
export const isAfloat = (s) => s.state !== 'sinking' && s.state !== 'sunk';

export function hitByTorpedo(S, s, x, z, depth, torpedo = null) {
  const r = S.rng, l = worldToLocal(s, x, z), rel = l.fwd / (s.length / 2), mid = Math.abs(rel) < 0.45;
  const pos = { x, y: -depth, z }, keel = r() < (mid ? 0.16 : 0.04);
  const dmg = r.range(85, 118) * (mid ? 1.12 : 0.85) * (keel ? 1.6 : 1);
  s.damage.push({ fwd: l.fwd, right: l.right, size: keel ? 1 : 0.75 });
  S.world.stats.hits++;
  S.bus.emit('torpedoHit', { pos, ship: s, dud: false, torpedo });
  const f = FUEL[s.type]; s.fire = clamp(s.fire + (f ? f * r.range(0.6, 1) : r.range(0.1, 0.4)));
  if (s.anchored && s.type === 'battleship') s.fire = Math.max(s.fire, 0.3);
  // magazine / cargo / fuel
  const boom = isMunition(s) ? 0.75 : s.type === 'battleship' || s.type === 'carrier' ? (s.hp < s.maxHp * 0.75 ? 0.22 : 0.04) : s.type === 'destroyer' ? 0.3 : s.type === 'tanker' ? 0.2 : 0.03;
  const blow = r() < boom, side = Math.sign(l.right) || 1;
  const size = s.type === 'battleship' || s.type === 'carrier' || isMunition(s) ? 1 : 0.65, chain = blow && startChain(S, s, l.fwd, l.right, size); // the magazine goes at once, or some seconds later at the end of a chain
  damageShip(S, s, blow ? dmg * 2.6 : dmg, pos, { side, rel, keel, blow, torpedo: true });
  if (blow && !chain) S.bus.emit('shipExplosion', { ship: s, pos: { x: s.x, y: 6, z: s.z }, size });
  igniteOil(S, x, z, blow && !chain ? 70 : 18, blow && !chain ? 1 : 0.25);
}

export function damageShip(S, s, amount, pos, info = {}) {
  if (!isAfloat(s)) return;
  s.hp = Math.max(0, s.hp - amount); s.smoke = clamp(Math.max(s.smoke, 0.25 + 0.6 * (1 - s.hp / s.maxHp)));
  if (info.torpedo) { s.ai.leak = (s.ai.leak || 0) + 1; s.ai.side = info.side; s.ai.rel = info.rel; s.ai.last = info; }
  S.bus.emit('shipDamaged', { ship: s, pos, amount });
  structuralHit(S, s, amount, pos, info); // parts, fire sites and oil; own random stream, no effect on the result of a mission
  if (s.hp <= 0) startSinking(S, s, info);
  else if (s.hp < s.maxHp * 0.45 && s.state !== 'dead' && !s.anchored && S.rng() < 0.6) { s.state = 'dead'; S.say('dead' + s.id, `${s.name} is stopped`, 'good', 'Watch officer', 30); }
}

function startSinking(S, s, info = {}) {
  const r = S.rng, big = clamp(s.length / 200, 0.3, 1.3), rel = info.rel ?? s.ai.rel ?? 0, side = info.side ?? s.ai.side ?? r.sign();
  let mode;
  if (info.blow) mode = r() < 0.6 ? 'broken' : 'plunge';
  else if (info.keel && s.length > 55) mode = 'broken';
  else { const q = r(); mode = s.type === 'battleship' ? (q < 0.8 ? 'capsize' : 'stern') : Math.abs(rel) > 0.5 ? (rel > 0 ? 'bow' : 'stern') : q < 0.36 ? 'capsize' : q < 0.62 ? 'stern' : q < 0.84 ? 'bow' : 'level'; }
  const base = { broken: 55, plunge: 40, capsize: 85, stern: 90, bow: 85, level: 120 }[mode];
  const duration = clamp(base * (0.65 + 0.5 * big) * r.range(0.85, 1.25), info.blow ? 38 : 45, 150);
  const depth = waterDepth(S, s.x, s.z), room = Math.max(2, depth - s.draft), maxTrim = Math.asin(clamp(room / (s.length * 0.5), 0, 0.95));
  const trim = { broken: r.range(-0.1, 0.1), plunge: r.sign() * r.range(0.5, 0.9), capsize: r.range(-0.12, 0.12), stern: r.range(0.45, 1.15), bow: -r.range(0.4, 1), level: r.range(-0.07, 0.07) }[mode];
  const list = side * (mode === 'capsize' ? r.range(1.7, 2.7) : mode === 'level' ? r.range(0.1, 0.25) : mode === 'broken' ? r.range(0.1, 0.4) : r.range(0.15, 0.6));
  s.sink = { t: 0, duration, progress: 0, y: 0, list: s.ai.list || 0, trim: s.ai.trim || 0, broken: mode === 'broken', mode, list0: s.ai.list || 0, trim0: s.ai.trim || 0,
    list1: list, trim1: clamp(trim, -maxTrim, maxTrim), bottom: -room, y1: 0, resting: false, hold: fitChain(s, duration * 0.42), side, ph: sinkPhase(s) }; // hold: she waits for the end of a chain of explosions
  s.sink.y1 = -(s.height + 6 + Math.abs(Math.sin(s.sink.trim1)) * s.length * 0.5);
  s.state = 'sinking'; s.light && (s.light.on = false);
  if (!WARSHIP[s.type] || s.fire > 0.2) s.fire = Math.max(s.fire, 0.35);
  S.world.stats.tonnage += s.tons; S.world.stats.sunk.push({ type: s.type, name: s.name, tons: s.tons }); s.ai.counted = true;
  S.bus.emit('shipSinking', { ship: s });
  if (s.sink.hold) S.say('chain' + s.id, s.type === 'tanker' ? `Fire on ${s.name}. Her tanks explode` : `Fire on ${s.name}. Her ammunition explodes`, 'good', 'Watch officer', 1); else goesDown(S, s);
  spillOil(S, s, 0, 0, true); S.lastSink = S.world.t; S.sinkEnd = Math.max(S.sinkEnd || 0, S.world.t + duration);
}

/** the moment when everybody can see that she is lost */
function goesDown(S, s) {
  const k = s.sink; if (k.broken) S.bus.emit('shipBreakup', { ship: s, pos: { x: s.x, y: 0, z: s.z } });
  S.say('sink' + s.id, `${s.name} is going down${{ capsize: ', she capsizes', broken: ', her back is broken', stern: ' by the stern', bow: ' by the bow' }[k.mode] || ''}`, 'good', 'Watch officer', 1);
}

export function stepShipDamage(S, s, dt) {
  const a = s.ai; if (s.sink || s.fire > 0 || s.parts) stepStructure(S, s, dt);
  if (s.sink) {
    const k = s.sink; if (s.state === 'sunk') return;
    k.t += dt; if (k.hold) { if (k.t < k.hold) { k.list0 += (k.side * 0.07 - k.list0) * dt * 0.16; k.list = k.list0; k.trim = k.trim0; s.speed *= Math.exp(-dt / 18); return; } if (!k.told) { k.told = true; goesDown(S, s); } }
    const p = k.progress = Math.min(1, (k.t - k.hold) / (k.duration - k.hold)), q = clamp(p + 0.036 * Math.sin((p * 3 + k.ph) * 6.2832) * 4 * p * (1 - p)); // q: she goes in lurches, as one bulkhead after the other gives way
    const pr = k.t / k.duration; k.flist = k.mode === 'capsize' ? 0.2 * smoothstep(0, 0.36, q) + 0.8 * Math.pow(smoothstep(0.27, 0.74, q), 1.5) : smoothstep(0, 0.9, q); k.ftrim = Math.pow(smoothstep(0.05, 0.95, q), 1.4); // a capsize starts slowly, hangs, and then goes over
    k.list = k.list0 + (k.list1 - k.list0) * k.flist; k.trim = k.trim0 + (k.trim1 - k.trim0) * k.ftrim;
    const y = -(s.freeboard * 0.8 * smoothstep(0, 0.6, p)) + (k.y1 + s.freeboard * 0.8) * Math.pow(clamp((p - 0.5) / 0.5), k.mode === 'capsize' ? 3.2 : 2); // a hull that lies keel up floats longer
    k.y = Math.max(y, k.bottom); k.resting = k.y <= k.bottom + 0.01;
    s.speed *= Math.exp(-dt / 18); s.fire = clamp(s.fire - dt * (p > 0.6 ? 0.05 : 0)); s.smoke = Math.max(s.fire, s.smoke - dt * (p > 0.7 ? 0.03 : 0));
    if (!a.boom && pr > 0.35 && pr < 0.7 && S.rng() < dt * 0.012) { a.boom = true; const f = localToWorld(s, 0, S.rng.range(-0.3, 0.3) * s.length); S.bus.emit('shipExplosion', { ship: s, pos: { x: f.x, y: 4, z: f.z }, size: 0.4 }); igniteOil(S, f.x, f.z, 40, 0.8); }
    if (p >= 1) { s.state = 'sunk'; s.speed = 0; s.fire = 0; a.sunkT = S.world.t; if (!k.resting) s.smoke = 0; S.bus.emit('shipSunk', { ship: s }); wreckGoes(S, s); }
    return;
  }
  if (s.hp >= s.maxHp && s.fire === 0) return;
  // fire: fuel burns on, other fires are fought
  if (s.fire > 0) {
    s.fire = clamp(s.fire + dt * (FUEL[s.type] && s.fire > 0.3 ? 0.006 : s.fire > 0.75 ? 0.001 : -0.004));
    if (s.fire > 0.3) s.hp -= dt * 0.22 * s.fire * (WARSHIP[s.type] ? 0.6 : 1);
    s.smoke = clamp(Math.max(s.fire * 0.95, s.smoke - dt * 0.002));
  }
  // open compartments
  if (a.leak) {
    const h = s.hp / s.maxHp;
    if (h < 0.5) s.hp -= dt * s.maxHp * 0.0022 * Math.min(2, a.leak);
    a.list = (a.list || 0) + ((a.side || 1) * 0.16 * (1 - h) - (a.list || 0)) * dt / 40;
    a.trim = (a.trim || 0) + (-(a.rel || 0) * 0.045 * (1 - h) - (a.trim || 0)) * dt / 40;
  }
  if (s.hp <= 0) startSinking(S, s, a.last ? { ...a.last, blow: false, keel: false } : {});
}
/** Speed (m/s) that a ship can still make. */
export function speedLimit(s) {
  if (s.state === 'dead' || s.sink) return 0;
  const h = s.hp / s.maxHp; return s.maxSpeed * KN * (h > 0.85 ? 1 : 0.35 + 0.65 * h / 0.85);
}
