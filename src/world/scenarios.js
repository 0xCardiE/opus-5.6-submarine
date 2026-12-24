// The seven missions. Pure data (angles in radians, speeds in knots, metres; x = east, z = south).
// Objective kinds:
//   sinkTarget  target = ship name | sinkCount amount = number of ships (non-escort) | sinkTonnage amount = tons
//   escape      reach the circle escape{x,z,r} alive, counts only after all required sink objectives are done
//   survive     after all required sink objectives are done, shake off the hunters (alert back to 0/1, or no escort within ~4 km)
//   shootDown   amount = planes shot down by the flak, counts from the start
// air: { mode:'waves', first, gap:[a,b] (quiet seconds between waves), waves:[[ [type, nation], .. ], ..], repeat (the last n waves come again), skill 0..3, rounds, crew (aim error factor) }
//   or { mode:'cover', orbit (m), planes:[[type, nation], ..], relief (s), skill } = planes that circle over the ships and attack only what they see
// Extra keys beyond the contract: seaDepth (open sea bed, m), layer ([min, max] depth of the cold water layer, m; the seed picks one), time (local clock at the start), result (one-line historical score).
const D = Math.PI / 180;
/** place ships relative to a formation: fwd / right metres from a guide position on heading h */
const form = (cx, cz, hdg, speed, list) => list.map(([type, nation, name, fwd, right, role, extra]) => {
  const s = Math.sin(hdg * D), c = Math.cos(hdg * D);
  return { type, nation, name, x: Math.round(cx + right * c + fwd * s), z: Math.round(cz + right * s - fwd * c), heading: hdg * D, speed, role, ...extra };
});
const at = (type, nation, name, x, z, hdg, extra = {}) => ({ type, nation, name, x, z, heading: hdg * D, speed: 0, anchored: true, role: 'anchored', ...extra });
const pts = (...a) => a.map(([x, z]) => ({ x, z }));

export const SCENARIOS = [
  {
    id: 'sc7', title: 'Inside the Columns', date: '18 October 1940', time: '21:30', place: 'North Atlantic, north-west of Ireland',
    boat: 'type7', boatName: 'U-99', captain: 'Kapit\u00e4nleutnant Otto Kretschmer', env: 'moonlit', terrain: null, difficulty: 2, seaDepth: 1500, layer: [58, 92],
    intro: 'A full moon burns through torn cloud, and the horizon is full of ships. Convoy SC 7, slow and heavy with timber, steel and grain, comes toward you in columns. Its few escorts are strangers to each other and none of them has radar. Do not dive. On the surface you are a low shadow, faster than any corvette below. Keep the ships between you and the moon, slip past the screen, and go in between the columns. One torpedo for each ship. Then vanish into the dark before they understand where you are.',
    history: 'SC 7 left Sydney, Nova Scotia, on 5 October 1940. In the night of 18 to 19 October a group of U-boats attacked it together on the surface. Kretschmer took U-99 inside the convoy and fired at short range, and sank six ships. Of the 35 ships that sailed, 20 were lost. The disaster forced the Royal Navy to rebuild its escort tactics.',
    result: 'U-99 sank six ships of SC 7 that night.',
    player: { x: 3750, z: -1700, heading: 235 * D, depth: 0, telegraph: 5 }, torpedoes: 7, gunAmmo: 90, bow: 4, stern: 1,
    ships: [
      ...form(0, 0, 120, 7, [
        ['cargo', 'uk', 'Assyrian', 500, -250, 'convoy'], ['cargo_large', 'uk', 'Empire Miniver', 0, -250, 'convoy'], ['cargo', 'uk', 'Beatus', -500, -250, 'convoy'],
        ['cargo_large', 'uk', 'Fiscus', 480, -800, 'convoy'], ['cargo', 'uk', 'Niritos', -20, -800, 'convoy'], ['cargo', 'uk', 'Snefjeld', -520, -800, 'convoy'],
        ['cargo', 'uk', 'Empire Brigade', 520, 300, 'convoy'], ['tanker', 'uk', 'Thor\u00f8y', 10, 300, 'convoy'], ['cargo_large', 'uk', 'Thalia', -490, 300, 'convoy'],
        ['cargo', 'uk', 'Clintonia', 470, 850, 'convoy'], ['cargo_large', 'uk', 'Sedgepool', -30, 850, 'convoy'], ['cargo', 'uk', 'Shekatika', -530, 850, 'convoy'],
      ]),
      ...form(0, 0, 120, 8, [
        ['corvette', 'uk', 'HMS Leith', 1900, 0, 'escort-ahead'], ['corvette', 'uk', 'HMS Bluebell', 300, -1900, 'escort-flank'],
        ['corvette', 'uk', 'HMS Heartsease', 100, 1950, 'escort-flank'], ['corvette', 'uk', 'HMS Fowey', -1700, 200, 'escort-rear'],
      ]),
    ],
    objectives: [
      { id: 'tons', text: 'Sink 18,000 tons of shipping', kind: 'sinkTonnage', amount: 18000 },
      { id: 'away', text: 'Break contact with the escorts', kind: 'survive' },
      { id: 'six', text: 'Equal Kretschmer: sink six merchant ships', kind: 'sinkCount', amount: 6, optional: true },
    ],
    radar: false, searchlights: true, limit: 16000,
  },
  {
    id: 'shokaku', title: 'The Crane Falls', date: '19 June 1944', time: '10:52', place: 'Philippine Sea, west of the Marianas',
    boat: 'gato', boatName: 'USS Cavalla', captain: 'Lieutenant Commander Herman J. Kossler', env: 'tropic', terrain: null, difficulty: 4, seaDepth: 4500, layer: [84, 108],
    intro: 'Masts on the western horizon, then a flat dark deck with aircraft circling above it. She is a Shokaku-class carrier, one of the ships that struck Pearl Harbor, and she steams into the wind to land her planes. It is your first patrol and the sea is bright, calm and clear as glass. Stay at periscope depth and show the scope only for seconds. Slip inside the destroyer screen, fire a full spread from close range, then go deep. They will come for you, and they will not leave soon.',
    history: 'USS Cavalla was on her first war patrol when she met Shokaku during the Battle of the Philippine Sea. At about 11:18 Kossler fired six torpedoes, and at least three hit. Fuel vapour and fires spread through the carrier and she sank a few hours later with more than 1,200 men. Escorts dropped over 100 depth charges in three hours, but Cavalla escaped.',
    result: 'Cavalla sank Shokaku and lived through more than 100 depth charges.',
    player: { x: 0, z: 1500, heading: 320 * D, depth: 13, telegraph: 4 }, torpedoes: 14, gunAmmo: 50, bow: 6, stern: 4,
    ships: form(-4700, 0, 90, 15, [
      ['carrier', 'jp', 'Shokaku', 0, 0, 'convoy', { isTarget: true, tons: 25675 }],
      ['destroyer', 'jp', 'Urakaze', 250, 1000, 'escort-flank'], ['destroyer', 'jp', 'Wakatsuki', 1650, -350, 'escort-ahead'],
      ['destroyer', 'jp', 'Hatsuzuki', -150, -1150, 'escort-flank'], ['destroyer', 'jp', 'Isokaze', -1400, 250, 'escort-rear'],
    ]),
    objectives: [
      { id: 'shokaku', text: 'Sink the aircraft carrier Shokaku', kind: 'sinkTarget', target: 'Shokaku' },
      { id: 'away', text: 'Survive the depth charges and break contact', kind: 'survive' },
      { id: 'urakaze', text: 'Sink the destroyer Urakaze', kind: 'sinkTarget', target: 'Urakaze', optional: true },
    ],
    air: { mode: 'cover', orbit: 1500, planes: [['bomber', 'jp'], ['torpedo', 'jp'], ['fighter', 'jp']], relief: 260, skill: 1 },
    radar: false, searchlights: false, limit: 20000,
  },
  {
    id: 'scapa', title: 'The Bull of Scapa Flow', date: '14 October 1939', time: '00:20', place: 'Scapa Flow, Orkney Islands',
    boat: 'type7', boatName: 'U-47', captain: 'Kapit\u00e4nleutnant G\u00fcnther Prien', env: 'aurora', terrain: 'scapa', difficulty: 3,
    intro: 'The Home Fleet sleeps behind nets, booms and guns. One door is not quite shut: Kirk Sound, where rusting blockships leave a gap close to the northern shore. The tide is high, the moon is new, and green northern lights hang over the hills like a lamp you did not ask for. Steer past the wrecks, stay on the surface, and keep to the dark water. To the north-west, under the cliffs, a battleship lies at anchor. Sink her. Then come out by the same narrow door, before the whole Flow wakes.',
    history: 'U-47 passed the blockships in Kirk Sound at about 00:27 on 14 October 1939. One torpedo of the first attack struck the bow of HMS Royal Oak, and the crew suspected an internal explosion. A second salvo of three torpedoes hit at 01:16, and the ship capsized in about 13 minutes. 835 men and boys died. U-47 escaped through Kirk Sound, which the Churchill Barriers now close.',
    result: 'U-47 sank HMS Royal Oak and escaped unseen.',
    player: { x: 4850, z: 950, heading: 274 * D, depth: 0, telegraph: 4 }, torpedoes: 5, gunAmmo: 60, bow: 4, stern: 1,
    ships: [
      at('battleship', 'uk', 'HMS Royal Oak', 60, -1850, 20, { isTarget: true }), at('cargo', 'uk', 'HMS Pegasus', -350, -3150, 35), at('battleship', 'uk', 'HMS Iron Duke', -4000, 3300, 340),
      at('patrol', 'uk', 'Drifter Daisy II', -260, -1700, 20),
      { type: 'patrol', nation: 'uk', name: 'Guard drifter', x: 2300, z: 1700, heading: 300 * D, speed: 5, role: 'patrol', route: pts([2300, 1700], [700, 300], [-500, 1300], [1300, 2600]) },
      { type: 'patrol', nation: 'uk', name: 'Patrol trawler', x: -1500, z: -900, heading: 60 * D, speed: 6, role: 'patrol', route: pts([-1500, -900], [-700, -2600], [-2100, -2300], [-2700, -600]) },
      { type: 'destroyer', nation: 'uk', name: 'Duty destroyer', x: -2300, z: 1900, heading: 90 * D, speed: 9, role: 'patrol', route: pts([-2300, 1900], [400, 3400], [1500, 4400], [-600, 3900], [-3100, 2600]) },
    ],
    objectives: [
      { id: 'oak', text: 'Sink the battleship HMS Royal Oak', kind: 'sinkTarget', target: 'HMS Royal Oak' },
      { id: 'out', text: 'Escape through Kirk Sound to the open sea', kind: 'escape', escape: { x: 7300, z: 1500, r: 700 } },
      { id: 'pegasus', text: 'Sink the seaplane carrier HMS Pegasus', kind: 'sinkTarget', target: 'HMS Pegasus', optional: true },
      { id: 'duke', text: 'Sink the old battleship HMS Iron Duke', kind: 'sinkTarget', target: 'HMS Iron Duke', optional: true },
    ],
    radar: false, searchlights: true, shoreGuns: [], limit: 9000,
  },
  {
    id: 'namkwan', title: 'Galloping Ghost', date: '23 January 1945', time: '03:45', place: 'Namkwan Harbor, coast of China',
    boat: 'gato', boatName: 'USS Barb', captain: 'Commander Eugene B. Fluckey', env: 'predawn', terrain: 'namkwan', difficulty: 4,
    intro: 'Two convoys lie at anchor in Namkwan Harbor, line behind line, sure that no submarine would dare to follow them in. The chart is old. It shows rocks awash and marks the approaches as mined. The water is too shallow to dive deep, so you go in on the surface, among islets and sleeping fishing junks, past the frigates at the entrance. Fire bow and stern tubes into the anchorage, then turn for the sea and give her every revolution she has. An hour until daylight. Make it count.',
    history: 'Fluckey took USS Barb into Namkwan Harbor on the surface before dawn on 23 January 1945 and found close to 30 ships at anchor. She fired eight torpedoes and reported eight hits, then ran for deep water at high speed through uncharted, rock-filled shallows. Fluckey received the Medal of Honor for the patrol, and the crew received the Presidential Unit Citation.',
    result: 'Barb fired eight torpedoes and claimed eight hits.',
    player: { x: 5200, z: 800, heading: 268 * D, depth: 0, telegraph: 3 }, torpedoes: 8, gunAmmo: 60, bow: 6, stern: 4,
    ships: [
      at('cargo', 'jp', 'Taikyo Maru', 350, -900, 15, { isTarget: true }), at('cargo_large', 'jp', 'Ammunition ship', 220, -300, 22), at('tanker', 'jp', 'Fleet tanker', 380, 330, 12), at('cargo', 'jp', 'Freighter No. 4', 200, 920, 18),
      at('cargo_large', 'jp', 'Freighter No. 5', -260, -1150, 25), at('cargo', 'jp', 'Freighter No. 6', -380, -560, 14), at('tanker', 'jp', 'Coastal tanker', -260, 60, 20), at('cargo_large', 'jp', 'Troop transport', -400, 680, 10),
      at('cargo', 'jp', 'Freighter No. 9', -900, -780, 20), at('cargo', 'jp', 'Freighter No. 10', -860, 300, 16),
      { type: 'corvette', nation: 'jp', name: 'Escort frigate A', x: 2500, z: 1000, heading: 0, speed: 7, role: 'patrol', route: pts([2500, 1000], [2000, -1100], [1500, -300], [1800, 1200]) },
      { type: 'corvette', nation: 'jp', name: 'Escort frigate B', x: 3300, z: -700, heading: 90 * D, speed: 8, role: 'patrol', route: pts([3300, -700], [3700, 0], [3100, 900], [2700, -300]) },
      { type: 'patrol', nation: 'jp', name: 'Patrol launch', x: 1300, z: 1700, heading: 270 * D, speed: 7, role: 'patrol', route: pts([1300, 1700], [-700, 1500], [900, 1300]) },
      at('corvette', 'jp', 'Escort frigate C', 900, -1450, 30),
    ],
    objectives: [
      { id: 'four', text: 'Sink four ships of the anchored convoy', kind: 'sinkCount', amount: 4 },
      { id: 'out', text: 'Run for open water, east of the islets', kind: 'escape', escape: { x: 6700, z: 900, r: 900 } },
      { id: 'taikyo', text: 'Sink the transport Taikyo Maru', kind: 'sinkTarget', target: 'Taikyo Maru', optional: true },
      { id: 'tons', text: 'Sink 45,000 tons', kind: 'sinkTonnage', amount: 45000, optional: true },
    ],
    radar: true, searchlights: true, shoreGuns: [], limit: 10500,
  },
  {
    id: 'conterosso', title: 'Red Count at Sunset', date: '24 May 1941', time: '20:20', place: 'Ionian Sea, off Syracuse, Sicily',
    boat: 'uclass', boatName: 'HMS Upholder', captain: 'Lieutenant Commander Malcolm D. Wanklyn', env: 'sunset', terrain: null, difficulty: 3, seaDepth: 2200, layer: [40, 58],
    intro: 'The sun goes down behind Sicily and the sea turns to copper. Your listening gear is failing, your torpedoes are few, and out of the glare come four tall liners, packed with troops for North Africa. Destroyers weave on both sides of them. They are fast, and you get one chance. Stay submerged on the dark eastern side, where the evening hides your periscope. Let the ships stand black against the sky, close in, and aim for the great two-funnelled liner. After that, only silence and depth will keep you alive.',
    history: 'HMS Upholder attacked a fast troop convoy at dusk on 24 May 1941, with her listening gear out of action and a few torpedoes left. Two hits sank the liner Conte Rosso, which carried 2,729 soldiers and crew. Nearly 1,300 of them died. The escorts dropped 37 depth charges in about 20 minutes. Wanklyn received the Victoria Cross for this patrol. Upholder was lost in April 1942.',
    result: 'Upholder sank the 17,879-ton liner Conte Rosso.',
    player: { x: 950, z: 300, heading: 290 * D, depth: 13, telegraph: 3 }, torpedoes: 4, gunAmmo: 30, bow: 4, stern: 0,
    ships: form(500, -4000, 195, 13, [
      ['liner', 'it', 'Conte Rosso', 350, -280, 'convoy', { isTarget: true }], ['liner', 'it', 'Esperia', 380, 320, 'convoy'], ['liner', 'it', 'Marco Polo', -420, -300, 'convoy'], ['liner', 'it', 'Victoria', -390, 300, 'convoy'],
      ['destroyer', 'it', 'Freccia', 1500, 0, 'escort-ahead'], ['destroyer', 'it', 'Procione', 200, -1250, 'escort-flank'], ['destroyer', 'it', 'Orsa', 150, 1300, 'escort-flank'], ['destroyer', 'it', 'Pegaso', -1400, 50, 'escort-rear'],
    ]),
    objectives: [
      { id: 'rosso', text: 'Sink the troop liner Conte Rosso', kind: 'sinkTarget', target: 'Conte Rosso' },
      { id: 'away', text: 'Evade the escorts', kind: 'survive' },
      { id: 'second', text: 'Sink a second liner', kind: 'sinkCount', amount: 2, optional: true },
    ],
    air: { mode: 'cover', orbit: 1700, planes: [['bomber', 'it']], relief: 600, skill: 0 },
    radar: false, searchlights: true, limit: 18000,
  },
  {
    id: 'biscay', title: 'Stay Up and Fight', date: '12 July 1943', time: '13:30', place: 'Bay of Biscay, west of Brest',
    boat: 'type7', boatName: 'U-441', captain: 'Kapit\u00e4nleutnant G\u00f6tz von Hartmann', env: 'biscay', terrain: null, difficulty: 4, seaDepth: 4200, layer: [36, 54],
    intro: 'Every boat must cross the Bay of Biscay to reach the Atlantic, and aircraft hunt here all day. Your orders are new: do not hide, stay on the surface and fight. U-441 carries extra flak guns and a larger crew for this work. The sky is wide and there is no friend in it. Keep your speed, turn when a plane starts its run, and fire in short bursts. You can dive, but under water you are slow, and the planes will wait. Shoot down two aircraft and reach the western edge of the Bay.',
    history: 'In 1943 U-441 became a "flak boat", built to fight aircraft. On 24 May she shot down a Sunderland, and its crew of eleven died. On 12 July three Beaufighters of 248 Squadron attacked her. Ten of her men were killed and thirteen were wounded, with all officers among them except the doctor, Paul Pfaffinger. He took command and brought the boat home to Brest. The flak boats were soon given up.',
    result: 'U-441 came home under her doctor. The flak boats were a failure.',
    player: { x: 0, z: 0, heading: 262 * D, depth: 0, telegraph: 5 }, torpedoes: 4, gunAmmo: 40, bow: 4, stern: 1,
    ships: [],
    objectives: [
      { id: 'planes', text: 'Shoot down two aircraft', kind: 'shootDown', amount: 2 },
      { id: 'west', text: 'Cross to the western edge of the Bay', kind: 'escape', escape: { x: -4150, z: 580, r: 450 } },
      { id: 'four', text: 'Shoot down four aircraft', kind: 'shootDown', amount: 4, optional: true },
    ],
    air: { mode: 'waves', first: 22, gap: [30, 45], skill: 2, rounds: 800, repeat: 2, waves: [
      [['bomber', 'uk']],
      [['bomber', 'us'], ['bomber', 'uk']],
      [['fighter', 'uk'], ['fighter', 'uk'], ['fighter', 'uk']],
      [['bomber', 'us'], ['fighter', 'uk']],
      [['bomber', 'uk'], ['bomber', 'us']],
    ] },
    radar: false, searchlights: false, limit: 12000,
  },
  {
    id: 'sc104', title: 'The Whale in the Storm', date: '13 October 1942', time: '23:50', place: 'North Atlantic, south of Greenland',
    boat: 'type7', boatName: 'U-221', captain: 'Oberleutnant zur See Hans-Hartwig Trojer', env: 'storm', terrain: null, difficulty: 4, seaDepth: 3200, layer: [66, 96],
    intro: 'The second night on convoy SC 104. Rain and hail beat on the bridge, the bow goes under in every third sea, and there is no moon. The same sea has broken the radar of HMS Fame, so tonight they have only their eyes. Stay on the surface and go from one rain squall into the next. When lightning opens the sky, everybody sees everything for one second: you, and they. The prize sails last in the ninth column: Southern Empress, a whale factory ship, now full of fuel oil. Get close, fire, and let the storm hide you.',
    history: 'Convoy SC 104 left New York on 3 October 1942. In the night of 12 to 13 October, in a rough sea, U-221 came through the escort and sank three ships. The next night, in rain and hail, Trojer sank the freighter Susana and hit Southern Empress. He loaded again in the deep, came back, and sank the whale factory ship from 400 metres. The convoy lost eight ships, and the escorts sank two U-boats.',
    result: 'U-221 sank five ships of SC 104 in two nights.',
    player: { x: 4000, z: 1050, heading: 276 * D, depth: 0, telegraph: 5 }, torpedoes: 5, gunAmmo: 60, bow: 4, stern: 1,
    ships: [
      ...form(0, 0, 68, 7, [
        ['cargo_large', 'uk', 'Empire Lightning', 620, -820, 'convoy', { tons: 6942 }], ['cargo', 'uk', 'Merchant Royal', 60, -820, 'convoy', { tons: 5008 }], ['tanker', 'uk', 'British Renown', -540, -820, 'convoy', { tons: 6997 }],
        ['cargo', 'uk', 'Peterston', 600, -270, 'convoy', { tons: 4680 }], ['tanker', 'uk', 'Vinga', 40, -270, 'convoy', { tons: 7321 }], ['cargo', 'uk', 'Campus', -560, -270, 'convoy', { tons: 3667 }],
        ['cargo', 'uk', 'Llangollen', 640, 280, 'convoy', { tons: 5056 }], ['cargo_large', 'us', 'Susana', 60, 280, 'convoy', { tons: 5929 }], ['tanker', 'uk', 'Southern Empress', -540, 280, 'convoy', { tons: 12398, isTarget: true }],
        ['cargo_large', 'uk', 'Empire Mersey', 580, 830, 'convoy', { tons: 5791 }], ['cargo', 'uk', 'Nikolina Matkovic', -20, 830, 'convoy', { tons: 3672 }],
      ]),
      ...form(0, 0, 68, 8, [
        ['destroyer', 'uk', 'HMS Fame', 2000, 150, 'escort-ahead'], ['corvette', 'uk', 'HNoMS Montbretia', 250, 1950, 'escort-flank'], ['corvette', 'uk', 'HNoMS Acanthus', 150, -1950, 'escort-flank'], ['corvette', 'uk', 'HNoMS Potentilla', -2300, 500, 'escort-rear'],
      ]),
    ],
    objectives: [
      { id: 'whale', text: 'Sink the whale factory ship Southern Empress', kind: 'sinkTarget', target: 'Southern Empress' },
      { id: 'away', text: 'Break contact with the escorts', kind: 'survive' },
      { id: 'three', text: 'Sink three merchant ships', kind: 'sinkCount', amount: 3, optional: true },
    ],
    radar: false, searchlights: true, limit: 16000,
  },
];
export const getScenario = (id) => SCENARIOS.find((s) => s.id === id);
