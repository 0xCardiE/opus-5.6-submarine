// What the player's crew knows about the enemy ships.
import { clamp, damp, wrapPi, wrap2pi, KN, DEG, bearingTo, dist2d } from '../core/math.js';
import { gauss, lineOfSight, brg3 } from './util.js';
import { stormSight } from './storm.js';

const STEP = 0.3;
export function initContacts(S) {
  S.contacts = new Map(); S.conT = 0; const p = S.world.player;
  // first report (radio / sound bearing): rough picture of what is near
  for (const s of S.world.ships) if (dist2d(s, p) < 9500) { const c = make(S, s); c.source = 'hydrophone'; c.unc = 0.8; c.strength = 0.35; estimate(S, c, s); }
  refresh(S);
}
function make(S, s) {
  const r = S.rng, e = () => clamp(gauss(r) * 0.6, -1, 1);
  const c = { id: s.id, shipId: s.id, type: null, escort: false, bearing: 0, range: 0, heading: s.heading, speed: s.speed, strength: 0, source: 'hydrophone', age: 0, state: 'cruise', name: null, isTarget: false,
    unc: 1, bu: 1, er: e(), eh: e(), eb: e(), ev: e(), x: s.x, z: s.z, obs: 0, los: true, losT: 0, live: false, told: false };
  S.contacts.set(s.id, c); return c;
}
function estimate(S, c, s) {
  const p = S.world.player, u = c.unc, b = bearingTo(p, s) + (c.source === 'visual' ? 0 : c.eb * 5 * DEG * (0.25 + 0.75 * u)), r = dist2d(p, s) * (1 + c.er * 0.38 * u);
  c.x = p.x + Math.sin(b) * r; c.z = p.z - Math.cos(b) * r; c.heading = wrap2pi(s.heading + c.eh * 0.85 * u); c.speed = Math.max(0, s.speed * (1 + c.ev * 0.35 * u)); c.bearing = wrap2pi(b); c.range = r;
}
export function visualRange(S, s) {
  const L = S.light + 1.2 * (S.stormLight || 0), k = (2700 + 11300 * Math.pow(L, 1.15)) * Math.sqrt(s.height / 24); return k * (s.fire > 0.2 && L < 0.6 ? 1.7 : 1) * (s.light && s.light.on ? 1.6 : 1);
}
function sense(S, s) {
  const w = S.world, p = w.player, v = S.view, d = dist2d(s, p), b = bearingTo(p, s); let c = S.contacts.get(s.id), src = null, str = 0;
  if (s.state === 'sunk') { if (c) S.contacts.delete(s.id); return; }
  const bridge = p.depth < 2.2, scope = !bridge && p.scope > 0.9 && p.depth <= 15.4 && (!v || v.mode === 'periscope'), off = v ? Math.abs(wrapPi(b - v.bearing)) : 0, look = !v || off < Math.max(5 * DEG, v.fov * 0.95);
  if (bridge || (scope && look)) {
    const R = visualRange(S, s) * stormSight(S, s) * (scope ? 0.8 : 1); if (d < R) { let ok = true; if (!S.landless) { if (c && c.losT > w.t) ok = c.los; else { ok = lineOfSight(S, p.x, p.z, s.x, s.z, 8); if (c) { c.los = ok; c.losT = w.t + 2; } } } if (ok) { src = 'visual'; str = clamp(1.25 - d / R); } }
  }
  if (!src && p.depth > 2.2 && s.state !== 'dead') {
    const quiet = 1 - 0.75 * Math.min(1, p.noise * 1.15), base = s.listening ? 380 : s.speed < 0.3 ? 900 : (3800 + 6500 * Math.min(1, s.speed / (22 * KN))) * (s.escort ? 0.9 : 1), astern = Math.abs(wrapPi(b - p.heading)) > 155 * DEG ? 0.55 : 1, R = base * quiet * astern * (1 - 0.45 * (S.cover || 0)) * (w.t - (S.dcBoom ?? -99) < 6 ? 0.2 : 1);
    if (d < R) { src = 'hydrophone'; str = clamp(1.1 - d / R); }
  }
  if (!src) { if (c) { c.live = false; c.strength = Math.max(0, c.strength - STEP * 0.012); if (c.age > (s.anchored ? 1500 : 260)) S.contacts.delete(s.id); } return; }
  if (!c) c = make(S, s);
  if (src === 'hydrophone' && c.type && c.age < 60 && c.unc < 0.25) c.unc = Math.min(0.25, c.unc);
  c.live = true; c.source = src; c.strength = damp(c.strength, str, 1.5, STEP); c.age = 0;
  const floor = src === 'visual' ? 0.04 : s.speed < 0.3 ? 0.4 : 0.22, tau = src === 'visual' ? 9 + d / 220 : 55 / (0.35 + str); c.unc = c.unc > floor ? floor + (c.unc - floor) * Math.exp(-STEP / tau) : Math.min(floor, c.unc + STEP / 120);
  c.state = src === 'visual' ? s.state : 'cruise';
  if (src === 'visual') {
    c.obs += STEP * (look ? 1 + (v ? clamp(0.9 / Math.max(0.1, v.fov) - 1, 0, 3) : 1) : 0.35);
    if (!c.type && (c.obs > 3 + d / 450 || d < 700)) { c.type = s.type; c.name = s.name; c.escort = s.escort; c.isTarget = s.isTarget; if (s.isTarget) S.say('id' + s.id, `That is ${s.name}! Bearing ${brg3(b)}`, 'good', 'Watch officer', 600); else S.say('ident', `${s.label}, bearing ${brg3(b)}`, 'info', 'Watch officer', 14); }
    if (!c.told) { c.told = true; S.say('sight', `${s.escort ? 'Escort' : 'Ship'} in sight, bearing ${brg3(b)}`, 'info', 'Watch officer', 25); }
  } else {
    if (c.unc < 0.65) c.escort = s.escort;
    const closing = -((s.x - p.x) * (Math.sin(s.heading) * s.speed) + (s.z - p.z) * (-Math.cos(s.heading) * s.speed)) / d;
    if (s.escort && d < 2200 && closing > 5.5 && s.speed > 9 * KN && w.t > (c.warnT || 0)) { c.warnT = w.t + 150; S.say('screws', `High-speed screws, bearing ${brg3(c.bearing)}, closing`, 'warn', 'Sonar', 40); }
    else if (!c.told) { c.told = true; S.say('sound', `${s.speed > 11 * KN ? 'Fast' : 'Slow'} screws, bearing ${brg3(b)}`, 'info', 'Sonar', 35); }
  }
}
export function updateContacts(S, dt) {
  const w = S.world, p = w.player; if ((S.conT -= dt) <= 0) { S.conT += STEP; for (let i = 0; i < w.ships.length; i++) sense(S, w.ships[i]); refresh(S); }
  for (let i = 0; i < w.contacts.length; i++) {
    const c = w.contacts[i], s = S.byId.get(c.shipId); c.age += dt;
    if (c.live && s) estimate(S, c, s); else { c.x += Math.sin(c.heading) * c.speed * dt; c.z -= Math.cos(c.heading) * c.speed * dt; c.bearing = bearingTo(p, c); c.range = dist2d(p, c); }
  }
}
function refresh(S) { const l = S.world.contacts; l.length = 0; for (const c of S.contacts.values()) if (S.byId.has(c.shipId)) l.push(c); else S.contacts.delete(c.shipId); }

/** The ship nearest to a view bearing; ships that are seen come before ships that are only heard. */
export function pickTarget(S, bearing, half) {
  let best = null, bs = 1e9; const p = S.world.player;
  for (const c of S.world.contacts) { if (c.age > 8) continue; const s = S.byId.get(c.shipId); if (!s || s.state === 'sunk') continue; const hw = Math.atan2(s.length * 0.4, c.range), o = Math.max(0, Math.abs(wrapPi(bearingTo(p, s) - bearing)) - hw); if (o > half) continue; const k = o + (c.source === 'visual' ? 0 : 0.3) + (s.sink ? 0.5 : 0) + c.range * 1e-6; if (k < bs) { bs = k; best = s; } }
  return best;
}
