// How a ship breaks up: ammunition that goes in a chain, deck cargo that breaks loose, wrecks that groan on their way down.
// Own random stream (seeded by mission and seed). It never touches the shared S.rng or hit points, and a chain fits into the sinking time that the ship has anyway.
import { clamp, localToWorld, smoothstep, makeRng, dist2d } from '../core/math.js';
import { waterDepth } from './util.js';
import { igniteOil, addFire } from './structure.js';

const hash = (t) => { let h = 2166136261; for (const c of String(t)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const off = (S) => S.scenario?.lossDetail === false;
const brk = (S) => S.brk || (S.brk = { r: makeRng(hash(S.scenario?.id) ^ Math.imul((S.seed || 1) + 77, 0x9e3779b1)), wrecks: [], said: 0 });
/** how a hull moves while she sinks, the same for every run: one number per ship */
export const sinkPhase = (s) => (hash(s.name + s.type) % 997) / 997;

// ---------------------------------------------------------------- cargo
// Convoy SC 7: what the ships carried (convoy lists: trucks in Empire Brigade, crated aircraft and timber in Fiscus, pit props in Shekatika, pulpwood in Clintonia, wheat in Sedgepool)
const LOADS = { Beatus: ['timber', 'planes'], Fiscus: ['planes', 'timber'], Snefjeld: ['timber', 'timber'], Shekatika: ['props', 'props'], Clintonia: ['props', 'props'], 'Empire Brigade': ['trucks', 'trucks'], 'Empire Miniver': [null, 'crates'], Thalia: ['crates', null], Sedgepool: ['crates', 'trucks'], Assyrian: [null, null], Niritos: [null, 'drums'],
  'Ammunition ship': ['crates', 'crates'], 'Taikyo Maru': ['trucks', 'crates'], 'Troop transport': ['trucks', 'trucks'], 'HMS Pegasus': [null, null] };
/** places on deck, metres forward of amidships: [f, length], first the fore deck, then the after deck */
const WELLS = { cargo: [[[37, 10], [22, 9]], [[-23.2, 9.4], [-38, 9.6]]], cargo_large: [[[34, 9.4], [21, 9.6]], [[-22.6, 10], [-38.2, 9.6]]], tanker: [[[47, 7], [32, 7]], [[-20, 7], [-31, 7]]] };
/** tilt (rad) at which the lashings part: least, most */
const LASH = { timber: [0.36, 0.6], props: [0.32, 0.54], planes: [0.42, 0.66], trucks: [0.36, 0.56], crates: [0.34, 0.6], drums: [0.36, 0.6], parked: [0.2, 0.42] };
const isMunition = (s) => /munition|explosive/i.test(s.cargo || s.name || '');
/** how much on board can explode by itself: shells, bombs, petrol */
export const ammoOf = (s) => (isMunition(s) ? 1 : { carrier: 0.8, battleship: 0.6, destroyer: 0.6, corvette: 0.35, tanker: 0.5 }[s.type] || 0);

export function initBreakup(S) {
  S.brk = null; const B = brk(S), r = B.r;
  for (const s of S.world.ships) {
    s.ammo = ammoOf(s); s.deck = []; if (off(S)) continue;
    if (s.type === 'carrier') { for (let i = 0; i < 19; i++) s.deck.push({ id: i, kind: 'parked', f: 0, len: 9, limit: r.range(...LASH.parked), lost: 0, dir: 1, why: '' }); continue; } // the places are in models/ships/capital.js
    const W = WELLS[s.type]; if (!W) continue; const any = () => r.pick(['crates', 'crates', 'trucks', 'drums', 'props', null]), L = LOADS[s.name] || (s.type === 'tanker' ? [r() < 0.8 ? 'drums' : null, r() < 0.6 ? 'drums' : null] : s.cargo && LASH[s.cargo] ? [s.cargo, s.cargo] : [any(), any()]);
    W.forEach((w, k) => { if (L[k]) for (const [f, len] of w) s.deck.push({ id: s.deck.length, kind: L[k], f, len, limit: r.range(...LASH[L[k]]), lost: 0, dir: 1, why: '' }); });
  }
}
/** a stack breaks loose. why: 'tilt' it slides, 'blast' it is thrown, 'awash' the sea lifts it */
function loose(S, s, c, why, dir) {
  c.lost = S.world.t; c.why = why; c.dir = dir || 1; const p = localToWorld(s, 0, c.f); S.bus.emit('cargoLost', { ship: s, pos: { x: p.x, y: Math.max(0, s.freeboard + (s.sink?.y || 0)), z: p.z }, kind: c.kind, why });
}
function stepDeck(S, s) {
  const k = s.sink, list = k ? k.list : s.ai?.list || 0, trim = k ? k.trim : s.ai?.trim || 0, tilt = Math.acos(clamp(Math.cos(list) * Math.cos(trim), -1, 1));
  for (const c of s.deck) {
    if (c.lost) continue; if (tilt > c.limit) { loose(S, s, c, 'tilt', Math.sign(list)); continue; }
    if (k && (k.progress > 0.2) && c.kind !== 'parked' && s.freeboard + k.y + Math.sin(trim) * c.f - Math.abs(Math.sin(list)) * s.beam * 0.3 < -0.6) loose(S, s, c, 'awash', Math.sign(list));
  }
}
/** an explosion near a stack cuts the lashings and throws the cargo */
function shakeDeck(S, s, fwd, reach) { if (!s.deck) return; const r = brk(S).r; for (const c of s.deck) { if (c.lost || c.kind === 'parked') continue; const d = Math.abs(c.f - fwd); if (d < reach) loose(S, s, c, 'blast', r.sign()); else if (d < reach * 2) c.limit *= 0.7; } }

// ---------------------------------------------------------------- ammunition in a chain
/** magazines and holds that can go, metres forward of amidships, as a part of the length */
const HOLD = { battleship: [0.25, -0.27], carrier: [0.24, -0.26], destroyer: [0.27, -0.27], corvette: [0.24, -0.3], cargo: [0.19, -0.2], cargo_large: [0.2, -0.22], tanker: [0.22, -0.12] };
const CHANCE = { battleship: 0.85, carrier: 0.9, destroyer: 0.6, corvette: 0.5, tanker: 0.7, cargo: 0.9, cargo_large: 0.9 };
/** Starts a chain. fwd, right: where it begins; size: the last explosion (0 = small ones only). Returns the seconds until the last one, 0 when there is no chain */
export function startChain(S, s, fwd, right, size) {
  if (off(S) || s.chain?.big || !s.ammo) return 0; const r = brk(S).r; if (size && r() > (CHANCE[s.type] || 0)) return 0;
  const H = HOLD[s.type] || [0.2, -0.2], to = H.map((q) => q * s.length).sort((a, b) => Math.abs(a - fwd) - Math.abs(b - fwd))[0], n = size ? 5 + Math.floor(r() * 7) : 2 + Math.floor(r() * 4), list = []; let t = size ? r.range(2.6, 5.4) : r.range(0.6, 1.8); // the column of water of the torpedo falls first
  for (let i = 0; i < n; i++) { // the gaps get shorter on the way to the hold, with one longer wait somewhere
    const u = n > 1 ? i / (n - 1) : 1; list.push({ t, fwd: clamp(fwd + (to - fwd) * smoothstep(0, 1, u) + r.range(-0.05, 0.05) * s.length, -s.length * 0.42, s.length * 0.42), right: clamp(right * (1 - u) + r.range(-0.28, 0.28) * s.beam, -s.beam * 0.36, s.beam * 0.36), size: r.range(0.16, 0.3) + 0.3 * u * r() + (r() < 0.2 ? 0.16 : 0) });
    t += -Math.log(1 - r() * 0.95) * (1.05 - 0.7 * u) * (size ? 1.15 : 2.2) + 0.09 + (i === Math.floor(n * 0.55) ? r.range(0.5, 1.6) : 0);
  }
  const T = size ? list[n - 1].t + r.range(1.4, 3.1) : 0; s.chain = { t: 0, i: 0, list, T, size, big: !!size, fwd: to, done: false }; return T;
}
/** the chain has `room` seconds at the most: a sinking ship waits for it, and her time to sink stays the same */
export function fitChain(s, room) { const c = s.chain; if (!c || c.done || !c.size) return 0; const left = c.T - c.t; if (left > room) { const k = room / left; for (const e of c.list) if (e.t > c.t) e.t = c.t + (e.t - c.t) * k; c.T = c.t + room; } return c.T - c.t; }
function stepChain(S, s, dt) {
  const c = s.chain; if (!c || c.done) return; c.t += dt; const y = s.sink?.y || 0, P = (f, rt) => { const o = localToWorld(s, rt, f); return { x: o.x, y: Math.max(1, s.freeboard + 1 + y + Math.sin(s.sink?.trim || 0) * f), z: o.z }; };
  while (c.i < c.list.length && c.list[c.i].t <= c.t) { const e = c.list[c.i++], pos = P(e.fwd, e.right); S.bus.emit('shipSecondary', { ship: s, pos, size: e.size, last: false, fwd: e.fwd, right: e.right }); if (e.size > 0.35 || c.i % 3 === 0) { addFire(S, s, e.fwd, e.right, 0); shakeDeck(S, s, e.fwd, 3 + e.size * 9); } }
  if (c.i >= c.list.length && c.t >= c.T) {
    c.done = true; if (!c.size) return; const pos = P(c.fwd, 0); if (s.sink) s.fire = Math.max(s.fire, 0.75); addFire(S, s, c.fwd, 0, 0);
    S.bus.emit('shipSecondary', { ship: s, pos, size: c.size, last: true, fwd: c.fwd, right: 0 }); S.bus.emit('shipExplosion', { ship: s, pos, size: c.size }); igniteOil(S, pos.x, pos.z, 70, 1); shakeDeck(S, s, c.fwd, 24); s.damage.push({ fwd: c.fwd, right: s.beam * 0.45, size: 0.95, up: -1.2 }); breakBack(S, s, c.fwd);
  }
}
/** the last explosion breaks a hull that was still in one piece; the attitude goes on without a jump */
function breakBack(S, s, fwd) {
  const k = s.sink; if (!k || k.broken || k.progress > 0.4 || s.length < 55 || s.type === 'carrier' || s.type === 'battleship') return;
  k.broken = true; k.p0 = k.progress; k.breakAt = fwd; for (const q of ['list', 'trim']) { const f = k['f' + q] || 0, to = k[q] * 0.6; k[q + '0'] = (k[q] - to * f) / Math.max(0.05, 1 - f); k[q + '1'] = to; } k.y1 = -(s.height + 6 + s.length * 0.22);
  if (k.told || !k.hold) S.bus.emit('shipBreakup', { ship: s, pos: { x: s.x, y: 0, z: s.z } });
}
/** ammunition in a fire: now and then a cluster of small bursts, and in a ship that is lost the magazine can follow */
function cookOff(S, s, dt) {
  if (!s.ammo || s.fire < 0.35 || (s.chain && !s.chain.done)) return; const k = s.sink, r = brk(S).r; if (k && k.progress > 0.55) return;
  if (r() > dt * 0.05 * s.ammo * s.fire) return; const f = s.fires?.length ? s.fires[Math.floor(r() * s.fires.length)] : { fwd: 0, right: 0 }, was = s.chain?.big;
  const go = k && !was && k.progress > 0.08 && k.progress < 0.3 && r() < 0.35 * s.ammo; startChain(S, s, f.fwd, f.right, go ? (s.type === 'destroyer' || s.type === 'tanker' ? 0.7 : 1) : 0); if (was && s.chain) s.chain.big = true;
}

// ---------------------------------------------------------------- the wreck on its way down
const FALL = 3.6; // m/s
const LISTEN = ['Listen. She is breaking up', 'That is the ship. She goes down past us', 'Bulkheads. One after the other'];
function stepWrecks(S, dt) {
  const B = brk(S), L = B.wrecks, w = S.world, p = w.player, r = B.r; let n = 0;
  for (const q of L) {
    q.t += dt; if (q.depth < q.floor) { q.depth = Math.min(q.floor, q.depth + FALL * Math.min(1, 0.4 + q.t * 0.1) * dt); if (q.depth >= q.floor) { q.next = q.t; q.end = Math.min(q.end, q.t + 14); q.hit = true; } }
    if (q.t >= q.next) {
      q.next = q.t + r.range(2.2, 7.5) * (1 + q.t / 45); const u = r(), kind = q.hit ? 'bottom' : u < 0.5 ? 'groan' : u < 0.84 ? 'bulkhead' : 'collapse', f = r.range(-0.35, 0.35) * q.ship.length, o = localToWorld(q.ship, 0, f); q.hit = false;
      S.bus.emit('wreckGroan', { ship: q.ship, pos: { x: o.x, y: -q.depth, z: o.z }, kind });
      if (B.said < 4 && !q.said && !p.destroyed && p.depth > 9 && dist2d(q.ship, p) < 2600 && kind !== 'bottom') { q.said = true; S.say('wreck', LISTEN[B.said++ % LISTEN.length], 'info', 'Sonar', 40); }
    }
    if (q.t < q.end) L[n++] = q;
  }
  L.length = n;
}
/** called when the last of her is under water */
export function wreckGoes(S, s) { if (off(S) || s.type === 'patrol') return; const B = brk(S), r = B.r, floor = Math.max(4, waterDepth(S, s.x, s.z) - s.draft); B.wrecks.push({ ship: s, t: 0, depth: Math.min(floor, Math.max(6, -s.sink.y)), floor, next: r.range(1, 3), end: r.range(75, 130), said: false, hit: false }); if (B.wrecks.length > 6) B.wrecks.shift(); }

export function stepBreakup(S, dt) {
  if (off(S) || !S.brk) return;
  for (const s of S.world.ships) { if (s.state === 'sunk') continue; if (s.chain) stepChain(S, s, dt); if (s.fire > 0.3) cookOff(S, s, dt); if (s.deck?.length && (s.sink || s.ai?.list || s.ai?.trim)) stepDeck(S, s); }
  if (S.brk.wrecks.length) stepWrecks(S, dt);
}
