// The Row, house by house: what each one looks like in real ground-level photos. Built by rowHouse() in
// landmarks-campus.js. `src` is the photo the entry was matched to; `src: null` means no photo was found and the
// entry is inferred (say so if you rely on it). resed = resed.stanford.edu/houses/row-houses/<name>.
//
// Colours: wall, roof, trim (window frames, bargeboards, columns), door, glass.
// Massing: eave (metres, overrides LiDAR where its eave is wrong), floors, flatEave (ignore the baked LiDAR roof,
//   draw a plain overhanging lid), upper { from, c, win } (second material above height `from`), base { h, c } (plinth),
//   cornice { h, c }, belt [y...] and beltC (horizontal trim bands), corners (corner boards or quoins).
// Windows: win { t: punched|arched|ribbon|grid|none, w, h, sp, sill }, shut (shutter colour).
// Roof: dormers { n, t: gable|shed, w, h, spread, c }, gables [{ x, w, p, proud, c, timber, win }] (x = -1..1 along the
//   front, p = pitch, proud = a pavilion standing out of the wall, top to bottom), chim [[x, d, colour]] (x = -1..1 along the
//   front, d = 0..1 front to back), turret { x, r, h, c, roof }.
// Entrance: face [dx, dz] (world direction the front looks, when the nearest street gets it wrong), offset (metres along
//   the front), porch { t: stoop|portico|colonnade|round|wrap|piers|arches|deck|canopy|glassBay, w (metres or fraction), ... },
//   balcony { w, y, d }, terrace { w, d, h, c } (a raised forecourt with a balustrade), bay { x, w, h, d }.

const STUCCO_LOW = { floors: 1, overhang: 0.9, cornice: { h: 0.45, c: '#3e3a30' }, glass: '#39424e' }; // 1950s-60s cluster: one floor, deep eave, dark fascia
const PM = { // Pearce Mitchell condos (1975, not Row houses): brown cedar shingle, tan stair recesses, dark frames
  kind: 'pearce', wall: '#7b5a3f', roof: '#54463a', trim: '#2f2a25', door: '#c98f4a', glass: '#343b44', eave: 5.6, floors: 2, flatEave: true, overhang: 0.7,
  win: { t: 'punched', w: 1.7, h: 1.25, sp: 4.2, sill: 0.95 }, cornice: { h: 0.3, c: '#3a322a' }, porch: { t: 'recess', w: 3.4, c: '#c7a067' },
  src: 'listing photos, 78 Pearce Mitchell Pl (highrises.com)',
};

export default {
  // ---- Lasuen Mall and the top of Mayfield: Colonial Revival, stucco, grey shingle roofs with dormers
  w232805742: { name: 'Storey (544 Lasuen)', face: [1, -0.2], kind: 'georgian', wall: '#efe9da', roof: '#55565b', trim: '#fffdf6', door: '#3a3f46', floors: 3, eave: 9.0, win: { w: 1.15, h: 1.75, sp: 3.0 },
    corners: '#fffdf6', dormers: { n: 4, w: 1.5 }, chim: [[-0.92, 0.5, '#e8e1d0']], porch: { t: 'portico', w: 3.2, n: 2 }, src: 'resed storey (partly hidden by trees)' },
  w232805738: { name: 'Sigma Chi (550 Lasuen)', face: [1, -0.3], kind: 'georgian', wall: '#e6e2d2', roof: '#4e443e', trim: '#ffffff', door: '#f4efe4', floors: 2, win: { w: 1.25, h: 1.75, sp: 3.0 },
    shut: '#2f4f8a', dormers: { n: 6, w: 1.25, spread: 0.84 }, chim: [[0.92, 0.5, '#d9d1c0']], porch: { t: 'stoop', pediment: true }, src: 'resed sigma-chi' },
  w232805661: { name: 'Columbae (549 Lasuen)', face: [-0.9, 0.4], kind: 'georgian', wall: '#dcc99e', roof: '#7c7c7d', trim: '#f7f4ea', door: '#f7f4ea', floors: 2, win: { w: 1.3, h: 1.9, sp: 3.2 },
    dormers: { n: 4, w: 1.3, spread: 0.72 }, chim: [[-0.95, 0.5, '#d8c69c']], porch: { t: 'colonnade', w: 0.62, n: 5, deck: '#a8553f' }, src: 'resed columbae' },
  w232805728: { name: 'Muwekma-tah-ruk (543 Lasuen)', face: [-0.9, 0.4], kind: 'georgian', wall: '#dcc887', roof: '#6f6f70', trim: '#f4efe2', door: '#f4efe2', floors: 3, eave: 9.3, win: { w: 1.15, h: 1.9, sp: 2.5 },
    gables: [{ x: 0, w: 11, p: 0.42, oculus: true, trim: true }], balcony: { w: 9.5, y: 3.4, d: 0.9 }, porch: { t: 'stoop', pediment: false, steps: 5 }, chim: [[-0.5, 0.5, '#d8c483']], src: 'resed muwekma-tah-ruk' },
  w232805721: { name: 'Mars (553 Mayfield)', face: [-0.9, 0.4], kind: 'georgian', wall: '#b7cbc6', roof: '#74787a', trim: '#f3f1ea', door: '#f3f1ea', floors: 2, win: { w: 1.2, h: 1.8, sp: 3.0 },
    corners: '#f3f1ea', belt: [3.75], beltC: '#f3f1ea', dormers: { n: 6, w: 1.2, spread: 0.82 }, gables: [{ x: 0, w: 8.5, p: 0.36, proud: 0.45, trim: true, c: '#b7cbc6' }], chim: [[-0.72, 0.45, '#f3f1ea'], [0.72, 0.45, '#f3f1ea']], porch: { t: 'stoop', pediment: true }, src: 'resed mars' },
  w232805739: { name: 'Sigma Nu (557 Mayfield)', face: [-0.9, 0.4], kind: 'georgian', wall: '#d9d1a4', roof: '#6d6e70', trim: '#f6f3ea', door: '#3f3a34', floors: 2, eave: 8.4, win: { w: 1.15, h: 1.8, sp: 3.0 },
    cornice: { h: 0.75, c: '#f6f3ea' }, porch: { t: 'colonnade', w: 0.55, n: 4, deck: '#a8553f' }, src: 'resed sigma-nu' },
  w232805745: { name: 'Xanadu (558 Mayfield)', kind: 'modern', wall: '#b06c46', roof: '#4f4640', trim: '#2f2a26', door: '#c07a3a', glass: '#2f3844', floors: 3, win: { w: 1.5, h: 1.45, sp: 3.6, sill: 0.8 },
    porch: { t: 'terrace', w: 12, d: 3.6, c: '#8f8678' }, src: 'resed xanadu' },

  // ---- Robert Moore (1970s tan stucco)
  w232805715: { name: 'Well House (562 Mayfield)', kind: 'modern', wall: '#c9a86f', roof: '#5a5650', trim: '#3a352f', door: '#3a352f', glass: '#2f3844', floors: 3, win: { t: 'ribbon', w: 1.6, h: 1.3, sp: 3.2, sill: 0.9 },
    porch: { t: 'canopy', w: 0.8, d: 3.0, c: '#6d6358' }, src: 'resed row/robert-moore-north-well-house' },
  w232805655: { name: 'BOB (566 Mayfield)', kind: 'modern', wall: '#d2b47c', roof: '#7a6d5e', trim: '#3a352f', door: '#3a352f', glass: '#2f3844', floors: 3, win: { t: 'ribbon', w: 1.6, h: 1.3, sp: 3.2, sill: 0.9 },
    gables: [{ x: -0.55, w: 10, p: 0.85, slit: true }], porch: { t: 'canopy', w: 0.5, d: 2.4, c: '#8e7a5e' }, src: 'resed robert-moore-south-bob' },
  w182436550: { name: 'Lasuen (572 Mayfield)', kind: 'modern', wall: '#d2b47c', roof: '#7a6d5e', trim: '#3a352f', door: '#3a352f', glass: '#2f3844', floors: 2, win: { w: 1.4, h: 1.4, sp: 3.2 }, porch: { t: 'stoop' }, src: null },

  // ---- Lower Mayfield
  w182436553: { name: 'alpha Kappa Delta Phi (1018 Campus)', kind: 'colonial', wall: '#f1ede0', roof: '#7e6a55', trim: '#ffffff', door: '#3f3a34', glass: '#3a4048', floors: 2, eave: 5.6, win: { w: 1.6, h: 1.55, sp: 3.2 },
    gables: [{ x: -0.38, w: 8.5, p: 0.72, win: 2 }], porch: { t: 'stoop', pediment: false }, src: 'resed alpha-kappa-delta-phi' },
  w182436546: { name: 'Grove (584 Mayfield)', kind: 'mediterranean', wall: '#e6bc62', roof: '#a84f37', trim: '#8c2f26', door: '#5a1f2a', glass: '#3a4048', floors: 3, eave: 8.2, win: { w: 1.2, h: 1.45, sp: 3.5 },
    shut: '#6a2a70', cornice: { h: 0.4, c: '#8c2f26' }, porch: { t: 'stoop', arch: true, steps: 6, deck: '#b0463a', w: 3 }, src: 'resed grove' },
  w182436548: { name: 'Kairos (586 Mayfield)', wide: true, face: [0.7, -0.7], kind: 'georgian', wall: '#eef0ee', roof: '#6d6e70', trim: '#ffffff', door: '#3f3a34', floors: 2, win: { w: 1.25, h: 1.7, sp: 3.2 },
    corners: '#ffffff', base: { h: 1.0, c: '#a4604c' }, dormers: { n: 3, w: 1.7, spread: 0.5 }, porch: { t: 'arches', w: 0.45, n: 2, h: 3.6, terrace: true }, bay: { x: 0.55, w: 4.2, h: 3.3, d: 1.1 }, chim: [[-0.9, 0.5, '#e6e6e4']], src: 'resed 586-mayfield' },
  w182436551: { name: 'Phi Kappa Psi (592 Mayfield)', kind: 'prairie', wall: '#ecdba7', roof: '#78695a', trim: '#7c3b2c', door: '#7c3b2c', glass: '#39424e', floors: 2, overhang: 1.2, win: { t: 'grid', w: 2.2, h: 1.3, sp: 3.6, sill: 1.0 },
    belt: [3.4], beltC: '#6b6053', cornice: { h: 0.35, c: '#6b6053' }, porch: { t: 'arches', w: 0.62, n: 3, h: 3.6, c: '#ecdba7', roof: '#78695a' }, src: 'resed phi-kappa-psi' },
  w182436549: { name: 'Toussaint Louverture (610 Mayfield)', face: [0.7, -0.7], kind: 'shingle', wall: '#6e4128', roof: '#55565a', trim: '#f6f1e4', door: '#2c2622', glass: '#2d3640', floors: 2, overhang: 0.9, win: { t: 'arched', w: 1.9, h: 1.55, sp: 3.0, sill: 1.2 },
    base: { h: 1.0, c: '#a25a45' }, belt: [1.0, 3.3], beltC: '#f6f1e4', gables: [{ x: -0.52, w: 8, p: 0.72, win: 2, ov: 0.8 }, { x: 0.5, w: 9, p: 0.72, win: 3, ov: 0.8 }], chim: [[-0.95, 0.4, '#8e5340']], porch: { t: 'stoop', pediment: false, c: '#a25a45' }, src: 'resed toussaint-louverture' },
  w182436547: { name: 'Warehaus (620 Mayfield)', face: [0.7, -0.7], kind: 'prairie', wall: '#b49c7c', roof: '#7c6f5d', trim: '#2f4a3a', door: '#3c5a48', glass: '#36404c', floors: 2, overhang: 1.1, win: { t: 'grid', w: 2.1, h: 1.7, sp: 3.5, sill: 0.8 },
    cornice: { h: 0.55, c: '#e6cf8a' }, belt: [3.5], beltC: '#e6cf8a', porch: { t: 'piers', w: 7.2, d: 3.3, n: 3, c: '#b49c7c', hood: '#e6cf8a' }, src: 'resed warehaus' },
  w182436545: { name: 'Durand (634 Mayfield)', kind: 'tudor', wall: '#dcc39a', roof: '#3f4a4a', trim: '#26302e', door: '#c98f3a', glass: '#3d4a54', floors: 2, win: { t: 'grid', w: 2.0, h: 1.5, sp: 3.0, sill: 0.8 },
    gables: [{ x: -0.36, w: 7, p: 1.05, c: '#dcc39a', plain: true, slit: true }, { x: 0.36, w: 7, p: 1.05, c: '#dcc39a', plain: true, slit: true }], dormers: { n: 1, w: 4.6, t: 'shed' }, porch: { t: 'stoop', arch: true, w: 3.4, steps: 3 }, src: 'resed durand' },
  w182436558: { name: 'Neptune (650 Mayfield)', kind: 'shingle', wall: '#70878e', roof: '#77786f', trim: '#ffffff', door: '#2f3a42', glass: '#2d3640', floors: 2, win: { w: 1.3, h: 1.6, sp: 3.4 }, shut: '#44555c',
    dormers: { n: 3, w: 1.5, spread: 0.3 }, gables: [{ x: -0.78, w: 7, p: 0.48, trim: true, win: 1 }, { x: 0.78, w: 7, p: 0.48, trim: true, win: 1 }], chim: [[-0.35, 0.45, '#5a6a72'], [0.35, 0.45, '#5a6a72']], porch: { t: 'wrap', w: 0.72, d: 3.0, n: 8 }, src: 'resed neptune' },
  w232668635: { name: 'Pluto (717 Dolores)', kind: 'shingle', wall: '#3f6e6e', roof: '#7d7362', trim: '#ffffff', door: '#6a2f22', glass: '#2d3640', floors: 3, win: { w: 1.5, h: 1.45, sp: 3.0 },
    gables: [{ x: 0.62, w: 9.5, p: 0.95, trim: true, win: 2 }, { x: -0.72, w: 7, p: 0.8, trim: true, win: 1 }], dormers: { n: 2, w: 1.5, spread: 0.2 }, porch: { t: 'portico', w: 3.4, n: 2, rail: 5.2, deck: '#a8553f' }, src: 'resed pluto' },
  w232668053: { name: 'Roth (713 Santa Ynez)', kind: 'tudor', wall: '#bdb49d', roof: '#6a4f44', trim: '#4f4335', door: '#3a2f26', glass: '#343c46', floors: 2, win: { w: 1.5, h: 1.4, sp: 3.0 },
    base: { h: 1.1, c: '#9c5a4a' }, gables: [{ x: -0.42, w: 8, p: 1.05, timber: true, win: 2 }, { x: 0.16, w: 7.5, p: 1.05, timber: true, win: 2 }], porch: { t: 'wrap', w: 0.5, d: 2.8, n: 5, deck: '#9c5a4a', post: '#b8ae98' }, src: 'resed roth' },
  w232668058: { name: 'Synergy (550 San Juan)', kind: 'shingle', wall: '#c3cba9', roof: '#54545a', trim: '#efe3cf', door: '#3f3a34', glass: '#333c46', floors: 2, eave: 6.4, win: { w: 1.25, h: 1.5, sp: 2.9 }, upper: { from: 3.1, c: '#dcc4a2' },
    belt: [3.1], beltC: '#efe3cf', gables: [{ x: 0.55, w: 9, p: 0.95, win: 2, ov: 0.6 }, { x: -0.3, w: 6, p: 0.9, win: 1, ov: 0.5 }], chim: [[0.1, 0.45, '#e8d9c4']], porch: { t: 'wrap', w: 0.82, d: 3.2, n: 7, deck: '#d9c2a4', c: '#efe3cf' }, src: 'resed 550-san-juan' },

  // ---- Alvarado Row
  w232667867: { name: 'Hammarskjöld (592 Alvarado)', kind: 'georgian', wall: '#a79c7f', roof: '#4d4a4a', trim: '#efe6c8', door: '#efe6c8', glass: '#39424e', floors: 2, win: { w: 1.25, h: 1.7, sp: 2.9 }, shut: '#5b5c5d', hoods: true,
    corners: '#efe6c8', cornice: { h: 0.55, c: '#efe6c8' }, belt: [3.75], beltC: '#efe6c8', dormers: { n: 3, w: 1.5, spread: 0.6, h: 1.25 }, porch: { t: 'round', r: 3.2, n: 4 }, src: 'resed hammarskjold' },
  w232667856: { name: '576 Alvarado', kind: 'mediterranean', wall: '#efdfd0', roof: '#9c5c4a', trim: '#6a3a4a', door: '#6a3a4a', glass: '#36404c', floors: 2, overhang: 1.1, win: { t: 'arched', w: 1.5, h: 1.9, sp: 3.2, sill: 0.8 }, shut: '#6a3a4a',
    corners: '#e8d3bd', belt: [4.1], beltC: '#e8d3bd', chim: [[-0.8, 0.3, '#f0e6da']], porch: { t: 'arches', w: 0.45, n: 3, h: 3.7, terrace: true, c: '#e8d3bd' }, src: 'resed 576-alvarado' },
  w232667860: { name: 'Bolivar House (582 Alvarado)', kind: 'colonial', wall: '#e4dcc0', roof: '#5f5f60', trim: '#fbf8ee', door: '#2f4a3a', floors: 2, win: { w: 1.15, h: 1.55, sp: 2.8 }, porch: { t: 'stoop', pediment: true }, src: null },

  // ---- O'Conner Lane: two Queen Anne houses with conical towers
  w232805731: { name: 'Owen House (552 O\'Conner)', face: [0.9, -0.5], kind: 'victorian', wall: '#e9e3d3', roof: '#4d4c50', trim: '#fbf8ee', door: '#2f2a26', floors: 3, win: { w: 1.05, h: 1.5, sp: 2.4 }, turret: { x: -1, r: 2.3, h: 4.8 }, porch: { t: 'wrap', w: 3.8, d: 2.2, n: 2, c: '#c9b798', steps: 5 }, dormers: { n: 1, w: 2.0 }, src: 'Street View photosphere, Nov 2024' },
  w232805666: { name: 'Drell House (556 O\'Conner)', face: [0.9, -0.5], kind: 'victorian', wall: '#e9e3d3', roof: '#4d4c50', trim: '#fbf8ee', door: '#2f2a26', floors: 3, win: { w: 1.05, h: 1.5, sp: 2.4 }, turret: { x: -1, r: 2.3, h: 4.8 }, porch: { t: 'wrap', w: 3.8, d: 2.2, n: 2, c: '#c9b798', steps: 5 }, dormers: { n: 1, w: 2.0 }, src: 'Street View photosphere of Owen, Nov 2024; Drell is the matching house next door, not itself seen' },

  // ---- Cowell cluster (1960s): low tile roofs, deep eaves
  w26250739: { name: 'Pi Beta Phi (517 Cowell)', face: [0.4, -0.9], kind: 'cluster', wall: '#d6cdb6', roof: '#b1623f', trim: '#3e3a30', door: '#2f2a26', glass: '#3a4450', floors: 2, eave: 5.2, overhang: 1.0, win: { t: 'arched', w: 1.1, h: 1.9, sp: 3.6, sill: 0.5 }, upper: { from: 3.3, c: '#c9a657', win: { t: 'grid', w: 1.2, h: 0.95, sp: 3.6, sill: 0.45 } }, cornice: { h: 0.25, c: '#3e3a30' }, porch: { t: 'recess', w: 1.4, c: '#d6cdb6', arch: true }, src: 'resed pi-beta-phi' },
  w26250737: { name: 'Terra (539 Cowell)', face: [0.9, 0.3], kind: 'cluster', wall: '#d9d2bc', roof: '#b1623f', trim: '#3e3a30', door: '#2f2a26', glass: '#3a4450', floors: 2, eave: 5.2, overhang: 1.0, win: { t: 'arched', w: 1.1, h: 1.9, sp: 3.6, sill: 0.5 }, upper: { from: 3.3, c: '#b5935a', win: { t: 'grid', w: 1.2, h: 0.95, sp: 3.6, sill: 0.45 } }, cornice: { h: 0.25, c: '#3e3a30' }, porch: { t: 'recess', w: 1.4, c: '#d9d2bc', arch: true }, src: 'resed 539-cowell (Terra is assumed to be the 539 Cowell footprint)' },
  w161005360: { ...STUCCO_LOW, name: 'Kappa Alpha Theta (585 Cowell)', face: [-0.4, 0.9], kind: 'cluster', wall: '#e5d8b8', roof: '#ae6a4e', trim: '#3e3a30', door: '#3a342a', win: { w: 1.5, h: 1.5, sp: 5.2, sill: 0.8 }, porch: { t: 'recess', w: 4.2, c: '#3e3a30' }, src: 'resed kappa-alpha-theta' },
  w161005361: { ...STUCCO_LOW, name: 'ZAP / Kappa Kappa Gamma (710 Bowdoin)', face: [-0.4, 0.9], kind: 'cluster', wall: '#e5dcc2', roof: '#8e5a48', trim: '#3e3a30', door: '#3a342a', win: { w: 1.5, h: 1.5, sp: 5.2, sill: 0.8 }, porch: { t: 'recess', w: 3.6, c: '#8d7455' }, src: 'resed kappa-kappa-gamma (photo is signed ZAP)' },
  w161005359: { ...STUCCO_LOW, name: 'Alpha Phi (702 Bowdoin; OSM says Delta Delta Delta)', face: [0.4, -0.9], kind: 'cluster', wall: '#dfd2ac', roof: '#c06f47', trim: '#3e3a30', door: '#3a342a', win: { w: 1.4, h: 1.5, sp: 5.2, sill: 0.8 }, porch: { t: 'recess', w: 3.4, c: '#8d7455' }, src: 'resed alpha-phi (footprint assumed: the remaining house in the cluster)' },

  // ---- Lomita and Campus Drive clusters
  w232805673: { ...STUCCO_LOW, name: 'Kappa Sigma (1035 Campus)', face: [0.8, -0.7], kind: 'cluster', wall: '#c9c0a4', roof: '#5a5650', trim: '#3a352f', door: '#6a5a44', eave: 4.2, win: { t: 'grid', w: 2.2, h: 2.0, sp: 3.8, sill: 0.45 }, porch: { t: 'deck', w: 0.8, d: 3.0, h: 1.3, n: 7, c: '#8f8a7e' }, src: 'resed kappa-sigma' },
  w232805702: { ...STUCCO_LOW, name: '675 Lomita (OSM: Alpha Phi Kappa Kappa Gamma)', face: [0.7, -0.7], kind: 'cluster', wall: '#d8cfb2', roof: '#8d6f57', trim: '#3a352f', door: '#6a5a44', eave: 4.2, win: { t: 'grid', w: 2.2, h: 2.0, sp: 3.8, sill: 0.45 }, porch: { t: 'deck', w: 0.65, d: 3.4, h: 0.9, n: 6, c: '#8f8a7e' }, src: 'resed 675lomita' },
  w232805703: { ...STUCCO_LOW, name: '680 Lomita', face: [0.7, -0.7], kind: 'cluster', wall: '#b7ad8e', roof: '#8a6f5c', trim: '#3a352f', door: '#6a5a44', eave: 4.2, win: { t: 'grid', w: 2.2, h: 2.0, sp: 3.8, sill: 0.45 }, porch: { t: 'deck', w: 0.65, d: 3.4, h: 0.9, n: 6, c: '#8f8a7e' }, chim: [[0.1, 0.5, '#9c4a36']], src: 'resed 680-lomita' },
  w232805737: { name: 'Sigma Phi Epsilon (1047 Campus)', kind: 'cluster', wall: '#b5b0a0', roof: '#55524d', trim: '#2c2a27', door: '#3a3f46', glass: '#2d3640', floors: 2, eave: 5.8, overhang: 0.9, win: { w: 1.5, h: 1.85, sp: 3.6, sill: 0.45 }, base: { h: 1.0, c: '#6f6d66' }, cornice: { h: 0.25, c: '#3a3833' }, porch: { t: 'stoop', steps: 3, c: '#8f8c82' }, src: 'resed sigma-phi-epsilon' },
  w232805707: { name: 'Jerry (658 Lomita Ct)', kind: 'cluster', wall: '#a89f8a', roof: '#a45a3e', trim: '#2c312b', door: '#2c312b', glass: '#2d3640', floors: 2, overhang: 1.1, win: { w: 1.1, h: 1.8, sp: 3.0, sill: 0.6 }, cornice: { h: 0.25, c: '#2c312b' }, porch: { t: 'recess', w: 2.2, c: '#2c312b' }, src: 'resed jerry' },
  w1169137068: { ...STUCCO_LOW, name: 'Kappa Alpha (664 Lomita)', face: [-0.4, 0.9], kind: 'cluster', wall: '#d5c9a2', roof: '#7a5445', trim: '#3a352f', door: '#3a342a', floors: 2, win: { w: 1.2, h: 1.4, sp: 4.0 }, porch: { t: 'recess', w: 2.4, c: '#3a342a' }, src: 'resed kappa-alpha' },
  w232805730: { ...STUCCO_LOW, name: 'Narnia (1135 Campus)', kind: 'cluster', wall: '#ddb95f', roof: '#7a4e3a', trim: '#2f2a26', door: '#2f2a26', win: { w: 1.1, h: 1.7, sp: 4.6, sill: 0.7 }, porch: { t: 'glassBay', w: 4.6, h: 3.3, gable: true, roof: '#a85a3e' }, src: 'resed narnia' },
  w232805667: { ...STUCCO_LOW, name: 'Enchanted Broccoli Forest (1115 Campus)', kind: 'cluster', wall: '#d9cc9c', roof: '#b26a4c', trim: '#34322f', door: '#34322f', floors: 2, win: { w: 1.2, h: 1.5, sp: 4.0 }, porch: { t: 'glassBay', w: 5.6, h: 5.6, gable: false }, src: 'resed 1115-campus' },

  // ---- Not Row houses, but in the same list
  w232668769: { ...PM, name: 'Pearce Mitchell' },
  w232668765: { ...PM, name: 'Pearce Mitchell' },
  w232668809: { ...PM, name: 'Pearce Mitchell' },
  w232668816: { ...PM, name: 'Pearce Mitchell' },
  w232669506: { ...PM, name: 'Pearce Mitchell' },
  w232669469: { ...PM, name: 'Pearce Mitchell? (575 Salvatierra)', src: null },
  w232805692: { name: '563 Salvatierra Walk (Munger area)', kind: 'modern', wall: '#d9c39a', roof: '#b4573a', trim: '#f0e6cf', door: '#3a342a', floors: 3, win: { w: 1.4, h: 1.6, sp: 3.2 }, porch: { t: 'stoop' }, src: null },
  w232668702: { name: 'Constanzo St house', kind: 'colonial', wall: '#e3dccb', roof: '#6e6458', trim: '#ffffff', door: '#3a3f46', floors: 1, eave: 3.0, win: { w: 1.4, h: 1.3, sp: 3.4 }, porch: { t: 'stoop' }, src: null },
};
