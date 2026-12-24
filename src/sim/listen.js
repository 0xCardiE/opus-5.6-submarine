// Escorts that work together: one stops his engines and listens while the other attacks, then they change places.
// The trick: sometimes one stops without a sound near the lost contact while the others leave, and waits for a careless captain. Pure JS.
import { KN, bearingTo, dist2d } from '../core/math.js';

export const STAND = 640;              // m: the listener stops this far from the contact
const KEEP = [240, 1200];              // m: he stays where he is while the contact is between these ranges
const TRICK = { chance: 0.6, wait: [22, 70], stay: [75, 135], range: 1700, again: 0.25, home: 0.5 }; // s after the loss of contact; s that he waits; m from the last plot

/** Engines on or off. Render, HUD and audio read s.listening. */
export function setListening(S, s, on) {
  if (!!s.listening === on) return; s.listening = on; S.bus.emit('escortListening', { ship: s, on });
  const w = S.world, p = w.player, c = S.contacts.get(s.id); if (c && !on) c.stopped = false; if (p.destroyed || p.depth < 3 || !c || c.age > 25 && on || dist2d(s, p) > 2800) return; // the sonar operator can only report what he heard before
  const trick = s.ai.role === 'lurk'; if (on) c.stopped = true;
  if (!on) { S.say('screwsback', 'Propellers again. He starts his engines', 'info', 'Sonar', 45); return; }
  if (trick) S.say('trick', 'Propellers gone... I do not trust it. Stay slow and quiet', 'warn', 'Sonar', 40); else S.say('listen', 'One has stopped his engines. He is listening', 'warn', 'Sonar', 75);
}

/** Level 3, two or more ships: who attacks now? The one who did not attack last. */
export function nextAttacker(list, guard, t) {
  let best = null, bv = 1e9; for (const s of list) { const a = s.ai; if (s === guard || a.dcs <= 0 || t <= a.cool || a.d > 3500) continue; const v = (a.runN || 0) * 900 + a.d; if (v < bv) { bv = v; best = s; } } return best;
}
/** The best ship to stop and listen: the one that does it now, else the nearest one that does not attack. */
export function nextListener(list, attacker, guard) {
  let best = null, bv = 1e9; for (const s of list) { const a = s.ai; if (s === attacker || s === guard || a.phase || a.d > 3200) continue; const v = Math.abs(a.d - STAND) - (a.role === 'listen' ? 600 : 0); if (v < bv) { bv = v; best = s; } } return best;
}
/** Course and speed of the listener. (x, z) is the plot of the contact. */
export function standAndListen(s, a, x, z, d, max, goTo) {
  if (a.stay && d > KEEP[0] * 0.5 && d < KEEP[1] || d > STAND * 0.7 && d < STAND * 1.25) { a.stay = true; a.wantV = 0; a.wantH = bearingTo(s, { x, z }); return; }
  a.stay = false; const b = bearingTo({ x, z }, s); goTo(a, s, x + Math.sin(b) * STAND, z - Math.cos(b) * STAND, Math.min(max, (d > 1700 ? 21 : 13) * KN));
}

/** Contact lost: plan the trick once, with some luck. Called each second at alert 2. Returns the ship that waits, or null. */
export function lurker(S, list) {
  const h = S.hunt, H = S.hide, t = S.world.t, r = S.hideRng;
  if (!h.lost || h.level !== 2 || h.realT < 0) { H.trickT = Infinity; H.lurk = null; H.lurkFor = null; return null; }
  if (H.lurkFor !== h.realT) { H.lurkFor = h.realT; H.lurk = null; H.trickT = r() < TRICK.chance ? t + r.range(TRICK.wait[0], TRICK.wait[1]) : Infinity; }
  if (H.lurk) { if (t < H.lurkEnd && list.includes(H.lurk)) return H.lurk; H.lurk = null; H.trickT = r() < TRICK.again ? t + r.range(50, 110) : Infinity; if (r() < TRICK.home) h.t -= 140; return null; } // he heard nothing: often that ends the search
  if (t < H.trickT) return null;
  let best = null, bd = TRICK.range; for (const s of list) if (!s.ai.phase && s.ai.d < bd) { bd = s.ai.d; best = s; } if (!best) { H.trickT = t + 15; return null; }
  H.lurk = best; H.lurkEnd = t + r.range(TRICK.stay[0], TRICK.stay[1]); return best;
}
