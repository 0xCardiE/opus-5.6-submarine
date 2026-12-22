// player.depth = metres the hull has sunk below normal surfaced trim. 0 = surfaced.
export const SUB = {
  length: 67, beam: 6.2,
  deckY: 1.7,              // casing deck above waterline when surfaced
  bridgeEyeY: 6.6,         // lookout eye height above waterline when surfaced (conning tower)
  scopeTopY: 15.0,         // periscope head above surfaced waterline, fully raised
  awashDepth: 3.0,         // deck gun is unusable deeper than ~1.2, bridge must be cleared below this
  bridgeMaxDepth: 2.2,     // deeper: hatch shut, bridge view not allowed
  periscopeDepth: 13.0,    // scope head is 2 m above the calm sea
  periscopeMaxDepth: 15.0, // scope head goes under below this
  testDepth: 180, crushDepth: 240,
};
export const TELEGRAPH = [ // index into this = player.telegraph
  { name: 'FULL ASTERN', f: -0.45 }, { name: 'SLOW ASTERN', f: -0.2 }, { name: 'STOP', f: 0 },
  { name: 'DEAD SLOW', f: 0.2 }, { name: 'SLOW', f: 0.4 }, { name: 'HALF', f: 0.65 }, { name: 'FULL', f: 0.85 }, { name: 'FLANK', f: 1.0 },
];
