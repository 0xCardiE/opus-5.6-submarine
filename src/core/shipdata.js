// Real-ish dimensions in metres; speeds in knots. Used by sim, 3D models and HUD silhouettes.
// height = top of superstructure/masts mass above waterline, freeboard = main deck above waterline.
export const SHIP_TYPES = {
  carrier:    { label: 'Aircraft carrier', length: 262, beam: 36, draft: 10, freeboard: 14, height: 40, maxSpeed: 27, hp: 400, tons: 64000, value: 1000, escort: false, guns: 6 },
  battleship: { label: 'Battleship',       length: 189, beam: 31, draft: 9,  freeboard: 7,  height: 36, maxSpeed: 21, hp: 300, tons: 29150, value: 800,  escort: false, guns: 8 },
  liner:      { label: 'Troop liner',      length: 180, beam: 23, draft: 8,  freeboard: 11, height: 34, maxSpeed: 17, hp: 170, tons: 17879, value: 500,  escort: false, guns: 1 },
  tanker:     { label: 'Tanker',           length: 148, beam: 19, draft: 8,  freeboard: 4,  height: 22, maxSpeed: 11, hp: 120, tons: 9500,  value: 300,  escort: false, guns: 1 },
  cargo:      { label: 'Freighter',        length: 118, beam: 16, draft: 7,  freeboard: 5,  height: 22, maxSpeed: 9,  hp: 90,  tons: 5200,  value: 180,  escort: false, guns: 0 },
  cargo_large:{ label: 'Large freighter',  length: 135, beam: 18, draft: 8,  freeboard: 6,  height: 24, maxSpeed: 11, hp: 115, tons: 7800,  value: 240,  escort: false, guns: 1 },
  destroyer:  { label: 'Destroyer',        length: 112, beam: 11, draft: 4,  freeboard: 4,  height: 24, maxSpeed: 34, hp: 70,  tons: 1900,  value: 200,  escort: true,  guns: 4 },
  corvette:   { label: 'Corvette',         length: 63,  beam: 10, draft: 4,  freeboard: 4,  height: 19, maxSpeed: 16, hp: 50,  tons: 925,   value: 120,  escort: true,  guns: 1 },
  patrol:     { label: 'Patrol boat',      length: 30,  beam: 5.5,draft: 2,  freeboard: 2,  height: 9,  maxSpeed: 20, hp: 22,  tons: 90,    value: 60,   escort: true,  guns: 1 },
};
