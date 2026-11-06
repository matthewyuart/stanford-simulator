// Fire Truck House, Product Realization Lab (Santa Teresa St), Dinkelspiel Auditorium, its outdoor stage, and di Suvero's
// "The Sieve of Eratosthenes". Hand-modelled into the shared building chunks (no draw calls or materials added).
//
// Sources, re-checked by eye in a later audit (the first pass was written without seeing most images): Street View May 2026
// (Fire Truck House front, PRL south front; PRL east passage is blurry), Apr 2011 (Dinkelspiel west front, stage from the
// north-west); Commons "Stanford Fire Truck House.jpg" and "Dinkelspiel Auditorium.jpg"; music.stanford.edu Dinkelspiel
// banner photo; Stanford Magazine Nov/Dec 2008 photo; Stanford Daily 2014-02-03 photo and text for the Sieve (23 ft); Esri
// z20 and OSM for plans; 2020 LiDAR for heights (Fire Truck House eave 7.1, max 8.4; PRL eave 5.2, max 9.0; Dinkelspiel max 13.0).
export function santaTeresa({ THREE, ctx, heightAt, frame, gy, begin, put, putAll, box, cyl, merge, face, FX, style, block, hip, solid, post, triGeo, quadT, addSeg, count }) {
  const V3 = THREE.Vector3;
  const CLAY = '#a8563c', TAN = '#d4c2a0', SOFFIT = '#a58e6c';

  // A gable with its ridge along v at u = uc (or along u at v = vc): tile planes, soffit below, pale fascia on the rakes.
  function gableV(F, uc, half, v0, v1, yE, yR, col = CLAY, fascia = '#e8e0cc', sof = SOFFIT, th = 0.22) {
    const up = [], dn = [], fa = [];
    for (const s of [-1, 1]) {
      const a = [uc + s * half, yE, v0], b = [uc + s * half, yE, v1], c = [uc, yR, v1], d = [uc, yR, v0];
      up.push(...quadT(a, b, c, d));
      dn.push(...quadT([a[0], yE - th, v0], [b[0], yE - th, v1], [c[0], yR - th, v1], [d[0], yR - th, v0]));
      fa.push(...quadT([a[0], yE - th, v1], a.slice(0, 1).concat([yE, v1]), [uc, yR, v1], [uc, yR - th, v1]));
      fa.push(...quadT([a[0], yE - th, v0], [a[0], yE, v0], [uc, yR, v0], [uc, yR - th, v0]));
      fa.push(...quadT([a[0], yE - th, v0], [a[0], yE - th, v1], [a[0], yE, v1], [a[0], yE, v0]));
    }
    put(F, triGeo(up, 1), col); put(F, triGeo(dn, -1), sof);
    const g = triGeo(fa); g.setAttribute('normal', g.attributes.normal); put(F, g, fascia);
  }
  function gableU(F, vc, half, u0, u1, yE, yR, col = CLAY, fascia = '#e8e0cc', sof = SOFFIT, th = 0.22) {
    const up = [], dn = [], fa = [], edge = [];
    for (const s of [-1, 1]) {
      const v = vc + s * half;
      up.push(...quadT([u0, yE, v], [u1, yE, v], [u1, yR, vc], [u0, yR, vc]));
      dn.push(...quadT([u0, yE - th, v], [u1, yE - th, v], [u1, yR - th, vc], [u0, yR - th, vc]));
      for (const u of [u0, u1]) fa.push(...quadT([u, yE - th, v], [u, yE, v], [u, yR, vc], [u, yR - th, vc]));
      fa.push(...quadT([u0, yE - th, v], [u1, yE - th, v], [u1, yE, v], [u0, yE, v]));
      for (const u of [u0, u1]) edge.push(...quadT([u, yE, v], [u, yE + 0.13, v], [u, yR + 0.13, vc], [u, yR, vc])); // the tile edge over the pale fascia (banner photo)
    }
    put(F, triGeo(up, 1), col); put(F, triGeo(dn, -1), sof); put(F, triGeo(fa), fascia); put(F, triGeo(edge), col);
  }
  // Stroke font on a unit cell: thin raised bars, so a name band reads without a texture.
  const LET = {
    A: [[0, 0, .4, 1], [.4, 1, .8, 0], [.15, .35, .65, .35]], C: [[.8, 1, 0, 1], [0, 1, 0, 0], [0, 0, .8, 0]], D: [[0, 0, 0, 1], [0, 1, .6, 1], [.6, 1, .8, .7], [.8, .7, .8, .3], [.8, .3, .6, 0], [.6, 0, 0, 0]],
    E: [[0, 0, 0, 1], [0, 1, .8, 1], [0, .5, .6, .5], [0, 0, .8, 0]], F: [[0, 0, 0, 1], [0, 1, .8, 1], [0, .5, .6, .5]], G: [[.8, 1, 0, 1], [0, 1, 0, 0], [0, 0, .8, 0], [.8, 0, .8, .45], [.8, .45, .45, .45]],
    H: [[0, 0, 0, 1], [.8, 0, .8, 1], [0, .5, .8, .5]], I: [[.3, 0, .3, 1]], K: [[0, 0, 0, 1], [.8, 1, 0, .45], [.2, .55, .8, 0]], L: [[0, 1, 0, 0], [0, 0, .8, 0]], N: [[0, 0, 0, 1], [0, 1, .8, 0], [.8, 0, .8, 1]],
    O: [[0, 0, 0, 1], [0, 1, .8, 1], [.8, 1, .8, 0], [.8, 0, 0, 0]], R: [[0, 0, 0, 1], [0, 1, .8, 1], [.8, 1, .8, .5], [.8, .5, 0, .5], [.3, .5, .8, 0]], S: [[.8, 1, 0, 1], [0, 1, 0, .5], [0, .5, .8, .5], [.8, .5, .8, 0], [.8, 0, 0, 0]],
    T: [[0, 1, .8, 1], [.4, 1, .4, 0]], U: [[0, 1, 0, 0], [0, 0, .8, 0], [.8, 0, .8, 1]], W: [[0, 1, .15, 0], [.15, 0, .4, .6], [.4, .6, .65, 0], [.65, 0, .8, 1]], Y: [[0, 1, .4, .5], [.8, 1, .4, .5], [.4, .5, .4, 0]],
    0: [[0, 0, 0, 1], [0, 1, .7, 1], [.7, 1, .7, 0], [.7, 0, 0, 0]], 1: [[.3, 0, .3, 1]], 2: [[0, 1, .7, 1], [.7, 1, .7, .5], [.7, .5, 0, .5], [0, .5, 0, 0], [0, 0, .7, 0]], 4: [[0, 1, 0, .45], [0, .45, .75, .45], [.6, 1, .6, 0]], 9: [[.7, .5, 0, .5], [0, .5, 0, 1], [0, 1, .7, 1], [.7, 1, .7, 0], [.7, 0, 0, 0]],
    o: [[0, 0, 0, .6], [0, .6, .6, .6], [.6, .6, .6, 0], [.6, 0, 0, 0]], '*': [[.4, 0, .8, .5], [.8, .5, .4, 1], [.4, 1, 0, .5], [0, .5, .4, 0]],
  };
  const textW = (str, h) => { let w = 0; for (const ch of str) w += ch === ' ' ? h * 0.6 : h * 1.05; return w - h * 0.25; };
  function text(F, str, uc, y, v, h, col, weight = 0.16) { // centred on uc, in the plane v, readable from +v
    const gs = []; let u = uc - textW(str, h) / 2; const t = h * weight;
    for (const ch of str) {
      const L = LET[ch];
      if (L) for (const [a, b, c, d] of L) {
        const dx = (c - a) * h, dy = (d - b) * h, len = Math.hypot(dx, dy);
        // flat strokes tilted 4 degrees: as boxes, separateCoplanar buried the axis-aligned ones in their own stack
        gs.push(new THREE.PlaneGeometry(len + t, t).rotateX(-0.07).rotateZ(Math.atan2(dy, dx)).translate(u + (a + c) / 2 * h, y + (b + d) / 2 * h, v + 0.015));
      }
      u += ch === ' ' ? h * 0.6 : h * 1.05;
    }
    putAll(F, gs, col);
  }
  // A front-facing quad, and a box with no back. separateCoplanar counts hidden faces too, and a box's back lying on the
  // face behind it gets both shuffled: the planes end up millimetres apart and z-fight (the Fire Truck House speckle).
  const fq = (u0, u1, y0, y1, v) => triGeo(quadT([u0, y0, v], [u1, y0, v], [u1, y1, v], [u0, y1, v]));
  const plate = (u0, u1, y0, y1, d0, d1) => triGeo([
    ...quadT([u0, y0, d1], [u1, y0, d1], [u1, y1, d1], [u0, y1, d1]), ...quadT([u0, y1, d1], [u1, y1, d1], [u1, y1, d0], [u0, y1, d0]), ...quadT([u0, y0, d0], [u1, y0, d0], [u1, y0, d1], [u0, y0, d1]),
    ...quadT([u0, y0, d0], [u0, y0, d1], [u0, y1, d1], [u0, y1, d0]), ...quadT([u1, y0, d1], [u1, y0, d0], [u1, y1, d0], [u1, y1, d1]),
  ]);

  // ================================================================== Fire Truck House (Charles Hodges, 1904; OSM w26249839)
  // Two-storey clapboard front with a pediment and a name frieze, gabled one-storey wings either side, sign bands over
  // the bays, a white lattice tower behind the east wing, a railed deck behind the west one. Pale sage clapboard, white trim,
  // pale panelled doors (Street View May 2026; the older Commons photo has them maroon), dark multi-pane sash (Commons).
  // Sides and rear are inferred; the flat annex is from the aerial.
  function fireTruckHouse() {
    begin('fireTruckHouse');
    const cx = -133.85, cz = 263.0, F = frame(cx, cz, 14.6, heightAt(cx, cz)), SAGE = '#bcc8aa', WHITE = '#eeeadc', BAND = '#d7d6bc', INK = '#2d2f2b', GLASS = '#30383c', DOOR = '#b7b9a2';
    const S = style({ wall: SAGE, roof: CLAY, trim: WHITE, glass: GLASS, win: { type: 'punched', w: 1.05, h: 1.6, sp: 2.8, sill: 1.1 }, floorH: 3.6, base: null, cornice: null });
    block(F, -4.2, 4.2, -14.3, 0, 7.05, S, 'none');
    const W = style({ wall: SAGE, roof: CLAY, trim: WHITE, glass: GLASS, win: { type: 'none' }, floorH: 3.8, base: null, cornice: null });
    block(F, -7.3, -4.2, -13, -0.25, 3.8, W, 'none'); block(F, 4.2, 6.2, -13, -0.25, 3.8, W, 'none');
    block(F, -5, 4.6, -24, -14.3, 4.2, style({ wall: '#cfc9b0', roof: '#6f6c63', trim: WHITE, glass: GLASS, win: { type: 'grid', w: 1.6, h: 1.6, sp: 3.6, sill: 1 }, floorH: 4.2, base: null, cornice: null }), 'flat');
    // clapboard skin on the front; the shadow lines are thin wedges, tilted so they share no plane with it.
    // Layers from the skin (v 0.12) out, each 10 cm or more clear of the one it covers: doors and panes 0.22, ribs, frames and sash 0.32, surrounds 0.42. Bars butt, never cross.
    put(F, plate(-4.2, 4.2, 0, 7.05, 0, 0.12), SAGE);
    const lines = [], white = [], band = [plate(-3.95, 3.95, 3.3, 3.8, 0.12, 0.4), plate(-3.95, 3.95, 6.12, 6.82, 0.12, 0.22)];
    for (let y = 4.05; y < 6.05; y += 0.2) lines.push(triGeo(quadT([-4.05, y, 0.12], [4.05, y, 0.12], [4.05, y + 0.05, 0.16], [-4.05, y + 0.05, 0.16]))); // faces down and out, the shadow under each board's lip
    putAll(F, lines, '#8d9078');
    // pilasters, cornices, window surrounds
    for (const u of [-4.2, 0.1, 4.2]) white.push(plate(u - 0.2, u + 0.2, 0, 3.95, 0.12, 0.52));
    for (const u of [-4.2, 4.2]) white.push(plate(u - 0.17, u + 0.17, 3.95, 6.9, 0.12, 0.26));
    white.push(plate(-4.3, 4.3, 3.82, 3.98, 0.12, 0.28), plate(-4.25, 4.25, 6.0, 6.12, 0.12, 0.38), plate(-4.55, 4.55, 6.82, 7.1, 0.12, 0.44));
    const panes = [], sash = [];
    for (const u of [-2.65, 0, 2.65]) {
      white.push(plate(u - 0.72, u - 0.55, 4.3, 5.95, 0.12, 0.42), plate(u + 0.55, u + 0.72, 4.3, 5.95, 0.12, 0.42), plate(u - 0.55, u + 0.55, 5.8, 5.95, 0.12, 0.42), plate(u - 0.55, u + 0.55, 4.3, 4.45, 0.12, 0.42));
      white.push(plate(u - 0.82, u + 0.82, 5.95, 6.0, 0.12, 0.52), plate(u - 0.82, u + 0.82, 4.22, 4.3, 0.12, 0.52));
      panes.push(fq(u - 0.55, u + 0.55, 4.45, 5.8, 0.22));
      // dark sash and glazing bars, three lights across, four up (Commons)
      for (const d of [-0.525, -0.18, 0.18, 0.525]) sash.push(plate(u + d - 0.025, u + d + 0.025, 4.45, 5.8, 0.22, 0.32));
      for (const [a, b] of [[-0.5, -0.205], [-0.155, 0.155], [0.205, 0.5]]) for (const y of [4.79, 5.12, 5.46]) sash.push(plate(u + a, u + b, y - 0.025, y + 0.025, 0.22, 0.32));
    }
    // ground floor: engine door, glazed entry, wing doors with their signs
    const doors = [fq(-3.95, -0.1, 0, 3.36, 0.22)], ribs = [], dark = [fq(0.3, 3.95, 0, 3.36, 0.22)], frames = []; // tops run up behind the sign band: ending level with its underside, they fought it
    const ribU = [-3.95, -2.99, -2.03, -1.07, -0.11];
    for (const u of ribU) ribs.push(plate(u - 0.03, u + 0.03, 0, 3.36, 0.22, 0.32));
    for (let i = 0; i < 4; i++) for (const y of [0.82, 1.64, 2.46]) ribs.push(plate(ribU[i] + 0.03, ribU[i + 1] - 0.03, y - 0.03, y + 0.03, 0.22, 0.32));
    for (const u of [0.45, 1.2, 1.5, 2.1, 2.7, 3.0, 3.8]) frames.push(plate(u - 0.06, u + 0.06, 0, 3.36, 0.22, 0.32));
    for (const [a, b] of [[0.51, 1.14], [1.26, 1.44], [1.56, 2.04], [2.16, 2.64], [2.76, 2.94], [3.06, 3.74]]) for (const y of [2.5, 3.2]) frames.push(plate(a, b, y - 0.05, y + 0.05, 0.22, 0.32));
    for (const [a, b] of [[1.56, 2.04], [2.16, 2.64]]) frames.push(plate(a, b, 1.0, 1.08, 0.22, 0.32));
    // wings: door 0, ribs 0.1, jambs and lintel 0.2
    const wing = (u0, u1, label) => {
      const m = (u0 + u1) / 2;
      put(F, plate(u0, u1, 0, 3.8, -0.25, -0.1), SAGE);
      put(F, triGeo([[[u0 - 0.2, 3.8, -0.1], [u1 + 0.2, 3.8, -0.1], [m, 4.85, -0.1]]]), SAGE);
      gableV(F, m, (u1 - u0) / 2 + 0.3, -13, 0.1, 3.75, 4.9, '#9e5a44', WHITE, '#d9d5c0', 0.14);
      white.push(plate(u0 - 0.1, u0 + 0.14, 0, 3.62, -0.1, 0.2), plate(u1 - 0.14, u1 + 0.1, 0, 3.62, -0.1, 0.2), plate(u0 - 0.2, u1 + 0.2, 3.62, 3.82, -0.1, 0.2));
      doors.push(fq(u0 + 0.14, u1 - 0.14, 0, 3.02, 0));
      band.push(plate(u0 + 0.14, u1 - 0.14, 3.08, 3.62, -0.1, 0.02));
      for (let y = 0.8; y < 3; y += 0.8) ribs.push(plate(u0 + 0.14, u1 - 0.14, y - 0.03, y + 0.03, 0, 0.1));
      text(F, label, m, 3.25, 0.12, Math.min(0.22, (u1 - u0 - 0.4) / (label.length * 0.95)), INK);
    };
    wing(-7.3, -4.2, 'TANK WAGON'); wing(4.2, 6.2, 'ENGINE No 2');
    putAll(F, white, WHITE); putAll(F, band, BAND); putAll(F, doors, DOOR); putAll(F, ribs, '#9d9f88'); putAll(F, dark, ['#333d42', '#58666d', 0, 3.28]); putAll(F, frames, '#26221e'); putAll(F, panes, ['#2c3539', '#5a6870', 4.45, 5.8]); putAll(F, sash, '#46291f');
    // the railed deck showing behind the west wing (both photos); its depth is inferred
    const deck = [box(-9.5, -4.2, 5.35, 5.45, -3.6, -3.5), box(-9.5, -4.2, 4.95, 5.03, -3.6, -3.5)]; for (let u = -9.4; u < -4.2; u += 1.3) deck.push(box(u - 0.05, u + 0.05, 4.2, 5.45, -3.6, -3.5));
    putAll(F, deck, '#e0dac6');
    // pediment, roof, the name
    put(F, triGeo([[[-4.5, 7.1, 0.14], [4.5, 7.1, 0.14], [0, 8.42, 0.14]]]), '#d3d2b8');
    gableV(F, 0, 4.85, -14.6, 0.6, 7.02, 8.45, '#a2573f', WHITE, '#ded9c6', 0.2);
    text(F, 'FIRE * TRUCK * HOUSE', 0, 6.29, 0.3, 0.38, INK);
    put(F, plate(-0.68, 0.68, 7.33, 7.83, 0.14, 0.26), WHITE); text(F, '1904', 0, 7.45, 0.3, 0.27, INK);
    text(F, 'ENGINE No 1', -2, 3.44, 0.5, 0.22, INK); text(F, 'LADDER TRUCK No 1', 2.1, 3.46, 0.5, 0.19, INK, 0.11);
    // hose tower behind the east wing: four legs, ledgers and X braces in pale timber
    const T = [], tu = 5.3, tv = -7.5, tw = 0.8, TOP = 9.0; // top: Street View has it about level with the pediment from the street; it stands behind, so a bit higher (estimated)
    for (const a of [-1, 1]) for (const b of [-1, 1]) T.push(box(tu + a * tw - 0.08, tu + a * tw + 0.08, 3.5, TOP, tv + b * tw - 0.08, tv + b * tw + 0.08));
    const beam = (a, b, r = 0.05) => { const d = new V3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = d.length(); return new THREE.BoxGeometry(r * 2, L, r * 2).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), d.clone().normalize())).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); };
    for (let y = 4.6, k = 0; y < TOP + 0.1; y += 1.1, k++) {
      T.push(box(tu - tw - 0.1, tu + tw + 0.1, y, y + 0.1, tv + tw, tv + tw + 0.1), box(tu - tw - 0.1, tu + tw + 0.1, y, y + 0.1, tv - tw - 0.1, tv - tw), box(tu + tw, tu + tw + 0.1, y, y + 0.1, tv - tw, tv + tw), box(tu - tw - 0.1, tu - tw, y, y + 0.1, tv - tw, tv + tw));
      if (y + 1.1 < TOP + 0.1) { const s = k % 2 ? 1 : -1; T.push(beam([tu - s * tw, y, tv + tw], [tu + s * tw, y + 1.1, tv + tw]), beam([tu + tw, y, tv - s * tw], [tu + tw, y + 1.1, tv + s * tw])); }
    }
    putAll(F, T, '#e0dac6');
    // the hedge and clipped shrubs along the front (Street View); no hedge in front of the entry
    putAll(F, [box(-7.4, -0.4, 0, 0.75, 0.64, 1.3), box(4.5, 6.2, 0, 0.7, 0.64, 1.2)], ['#566f3a', '#6d8b45', 0, 0.8]);
  }

  // ================================================================== Product Realization Lab (ME Bldg 610; OSM w26292291)
  // Identified by OSM's name; the Stanford Daily 2011 places PRL in "Mechanical Engineering 610, directly across the street
  // from the Axe and Palm", and maker.stanford.edu lists Building 610. A U of three wings round a yard, open to the west.
  // Street front: stucco piers with dark windows set deep behind them, clipped cypress columns between, black doors, a
  // deep soffit under a tile hip (Street View May 2026). East side: a passage through to the yard, under a dark band, two
  // bollards (blurry frames only). Near-black glass as drawn panels: the facade shader's windows read sky blue. Yard
  // elevations and north side are inferred.
  function prl() {
    begin('prl');
    const cx = -127.9, cz = 265.4, F = frame(cx, cz, 14.4, heightAt(cx + 20, cz + 5)), PIER = '#d8c7a6', GLASS = '#1c2023', CYP = ['#34493a', '#55704f', 0, 4];
    const S = style({ wall: TAN, roof: CLAY, trim: PIER, glass: GLASS, win: { type: 'none' }, floorH: 5.3, base: null, cornice: null });
    const cypress = (u, v, r = 0.95, h = 3.5) => [new THREE.CylinderGeometry(r * 0.88, r, h, 8).translate(u, h / 2, v), new THREE.SphereGeometry(r * 0.88, 8, 3, 0, 6.3, 0, 1.57).scale(1, 0.55, 1).translate(u, h, v)];
    // Windows (Street View Apr 2011, close up): black frames set a little behind the wall, a sill wall below, two columns split by a
    // thick mullion, a wide transom band about 60% up, each upper light split again. The glass is painted as flat gradients for what it
    // reflects: paler upper lights, darker lower ones, varying by window. Frames butt, never cross. The east side repeats the pattern (inferred).
    const SILL = 1.1, HEAD = 4.05, T0 = 2.8, T1 = 3.05, up = [[], []], low = [[], []], bars = [], walls = [];
    const opening = (t0, t1, k, east) => { // t runs along the wall; d is measured out from the wall's plane
      const O = east ? 40.4 : 0, q = (a, b, y0, y1) => east ? triGeo(quadT([O - 0.34, y0, -a], [O - 0.34, y0, -b], [O - 0.34, y1, -b], [O - 0.34, y1, -a])) : fq(a, b, y0, y1, -0.34);
      const bar = (a, b, y0, y1) => bars.push(east ? box(O - 0.5, O - 0.22, y0, y1, -b, -a) : box(a, b, y0, y1, -0.5, -0.22));
      const m = (t0 + t1) / 2, f = 0.07, s = k % 2;
      up[s].push(q(t0, t1, T1, HEAD)); low[s].push(q(t0, t1, SILL, T1));
      bar(t0, t0 + f, SILL, HEAD); bar(t1 - f, t1, SILL, HEAD); bar(m - 0.07, m + 0.07, SILL, HEAD);
      for (const [a, b] of [[t0 + f, m - 0.07], [m + 0.07, t1 - f]]) {
        bar(a, b, SILL, SILL + f); bar(a, b, HEAD - f, HEAD); bar(a, b, T0, T1);
        const c = (a + b) / 2; bar(c - 0.025, c + 0.025, T1, HEAD - f);
      }
      walls.push(east ? box(O - 1.4, O - 0.12, 0, SILL, -t1 - 0.1, -t0 + 0.1) : box(t0 - 0.1, t1 + 0.1, 0, SILL, -1.4, -0.12));
    };
    for (let u = 1.05, k = 0; u < 38; u += 4, k++) if (u < 32 || u > 36) opening(u - 0.02, u + 2.92, k, false); // pier to pier, ends just inside them
    for (const [a, b] of [[-30, -2.55], [-53, -41.55]]) for (let v = b, k = 0; v > a; v -= 4, k++) opening(-v - 0.02, -v + 2.92, k, true);
    putAll(F, up[0], ['#4a565d', '#8796a0', T1, HEAD]); putAll(F, up[1], ['#3d484f', '#6f7e88', T1, HEAD]);
    putAll(F, low[0], ['#2e383e', '#66767f', SILL, T1]); putAll(F, low[1], ['#283136', '#566570', SILL, T1]);
    putAll(F, bars, '#17191b'); putAll(F, walls, PIER);
    const E = 5.3, Rise = 3.7;
    block(F, 0, 26.2, -13.1, -1.5, E, S, 'none');                         // south wing, wall set back behind the piers
    block(F, 26.2, 39, -38, -1.5, E, S, 'none');                          // east wing, south part (passage at v -38...-31 is the gap below)
    block(F, 26.2, 39, -53.4, -31, E, S, 'none');
    block(F, 0.3, 26.2, -53.4, -39.5, E, S, 'none');                      // north wing
    hip(F, 0, 40.4, -13.1, 0, E, Rise, CLAY, 1.0);
    hip(F, 26.2, 40.4, -53.4, 0, E, Rise, CLAY, 1.0);
    hip(F, 0.3, 40.4, -53.4, -39.5, E, Rise, CLAY, 1.0);
    // south front: head band, soffit, piers on a 4.05 m rhythm, doors
    const piers = [], head = [box(0, 40.4, HEAD, E, -1.5, 0)], cyp = [], dark = [], sof = [box(-1, 41.4, E - 0.12, E - 0.02, -1, 1)];
    for (let u = 0.5, k = 0; u < 40.4; u += 4.0, k++) {
      piers.push(box(u - 0.55, u + 0.55, 0, HEAD + 0.05, -1.5, 0));
      if (k < 10) cyp.push(...cypress(u, 0.9)); // broad clipped cypress on the pier rhythm, nearly to the eave (Street View)
    }
    piers.push(box(39.97, 40.4, 0, HEAD + 0.05, -1.5, 0)); // closes the corner: the last bay's recess was open to the east, showing the roof's underside
    // black glazed double doors under a black sign band, one light over them (Street View Apr 2011)
    dark.push(fq(33.15, 35.85, 0, HEAD, -0.34));
    const leaf = []; for (const [a, b] of [[33.3, 34.42], [34.58, 35.7]]) leaf.push(fq(a, b, 0.25, 2.85, -0.22));
    putAll(F, piers, PIER); putAll(F, head, TAN); putAll(F, sof, SOFFIT); putAll(F, dark, '#191a1c'); putAll(F, leaf, ['#20262a', '#4b5860', 0.25, 2.85]);
    putAll(F, [fq(33.3, 35.7, 3.5, 3.95, -0.22)], ['#3d484f', '#6f7e88', 3.5, 3.95]);
    // west end of the south wing is a blank stucco return; the wings' soffits read from the street
    put(F, box(-0.05, 0.06, 0, E, -1.5, 0), PIER);
    // east front on Duena St: piers and windows, then the passage under a dark sign band
    const pe = [], be = [];
    for (let v = -2, k = 0; v > -30; v -= 4, k++) pe.push(box(39, 40.4, 0, HEAD + 0.05, v - 0.55, v + 0.55));
    for (let v = -41, k = 0; v > -53; v -= 4, k++) pe.push(box(39, 40.4, 0, HEAD + 0.05, v - 0.55, v + 0.55));
    pe.push(box(39, 40.4, HEAD, E, -30.6, 0), box(39, 40.4, HEAD, E, -53.4, -38.4));
    putAll(F, pe, TAN);
    be.push(box(26.2, 40.4, 3.1, E, -38.4, -30.6)); put(F, box(40.4, 40.5, 3.1, 4.0, -38.2, -30.8), '#2a2c30');
    putAll(F, be, TAN);
    post(F, 41, -33, 0.15); post(F, 41, -36, 0.15);
    putAll(F, [new THREE.CylinderGeometry(0.1, 0.1, 1, 6).translate(41, 0.5, -33), new THREE.CylinderGeometry(0.1, 0.1, 1, 6).translate(41, 0.5, -36)], '#55585c');
    // collision: the deep bay fronts stop at the wall, the piers and street edge read through the block behind them
    for (let u = 0.5; u < 40.4; u += 4.0) post(F, u, -0.8, 0.8);
    // plantings
    putAll(F, cyp, CYP);
    const hedges = [];
    for (let u = 2; u < 31; u += 8) hedges.push(box(u, u + 5.4, 0, 0.8, 0.15, 1.1));
    putAll(F, hedges, ['#566f3a', '#6d8b45', 0, 0.85]);
    const cypE = []; for (const v of [-6, -14, -22, -29, -40, -46, -52]) cypE.push(...cypress(41.2, v, 0.8, 3.3)); // the east row is inferred from two blurry frames
    putAll(F, cypE, CYP);
  }

  // ================================================================== Dinkelspiel Auditorium (Pflueger, 1957; OSM w232805665)
  // The walls are not all one colour. Photos (music.stanford.edu banner, Commons, Street View 2011): warm tan stucco,
  // taupe-brown vertical metal battens with dark joints on the high wall, a near-black lattice of deep fins filling the
  // west gable with paler panels in its upper cells, red tile edging a pale fascia over a deep tan soffit. The west front
  // rises up wide steps with low cream cheek walls from an asphalt plaza with five brick strips.
  function dinkelspiel() {
    begin('dinkelspiel');
    const cx = 4.8, cz = 370, F = frame(cx, cz, -3.2, heightAt(cx - 10, cz)), STUCCO = '#c9b491', FRAME = '#58432f', GLASS = '#2a3036', BROWN = ['#6b5847', '#83705c', 1, 10];
    const S = style({ wall: STUCCO, roof: CLAY, trim: '#e6dcc4', glass: GLASS, win: { type: 'none' }, floorH: 5, base: null, cornice: null });
    // lobby wing (lattice front at u = 0), then the hall, full width. The aerial shows the hall's plan as a slight fan and
    // the roof as folded planes: both simplified to a rectangle and one low gable to the LiDAR's 13 m.
    block(F, 0.2, 16, -14.3, 15.3, 5.7, S, 'none');
    block(F, 16, 46, -21, 16.5, 9.8, S, 'none');
    // the brown batten flanks, from just over the planting to the eaves; the stage-house end stays tan (Commons, banner photo)
    const bat = [box(16, 32, 1.1, 9.8, -21.14, -21), box(16, 32, 1.1, 9.8, 16.5, 16.64)], ribs = [];
    for (let u = 16.5; u < 32; u += 1.15) ribs.push(box(u - 0.05, u + 0.05, 1.1, 9.8, -21.28, -21.14), box(u - 0.05, u + 0.05, 1.1, 9.8, 16.64, 16.78));
    putAll(F, bat, BROWN); putAll(F, ribs, '#3d2f25');
    // the two big gables, both with deep pale soffits; the lobby's runs out 3.4 m over the steps
    const VC = 0.5;
    gableU(F, VC, 16.7, -3.4, 17, 5.45, 9.45, CLAY, '#ece4d0', '#e3dac6', 0.3); // cream under the lobby's, salmon under the hall's (Stanford Jazz Workshop photo)
    gableU(F, -2.25, 20.6, 12.5, 46.8, 9.5, 13, CLAY, '#ece4d0', '#c4967a', 0.3);
    // west face of the hall above the lobby roof
    put(F, box(15.7, 16, 5.7, 9.7, -21, 16.5), STUCCO);
    put(F, triGeo([[[15.7, 9.6, 16.5], [15.7, 9.6, -21], [15.7, 12.75, -2.25]]]), STUCCO);
    // The glazed west front (Stanford Jazz Workshop photo, square-on, and the banner photo). It does fill the whole gable, between cream end
    // piers, so what changed is its weight: slim dark-brown frames, 1.2 m bays with a heavier fin every second one, a row of six double doors
    // in the middle twelve bays, and glass painted cell by cell with what it reflects: sky over the trees in the middle and north, alternating
    // with the paler louvre panels, dark to the south and low down, brown panels in the top row. The reflection's outline is by eye.
    const soffitY = v => 5.15 + 4 * (1 - Math.abs(v - VC) / 16.7), yTop = v => soffitY(v) + 0.12; // tops end inside the roof slab, so the slope cuts them cleanly
    const N = 24, vs = i => -14.2 + 29.4 * i / N, DOOR = 3.55, fr = [], door = [], piers = [];
    const cells = { dark: [], low: [], sky: [], pale: [], brown: [] };
    const skyFrom = v => v < 9.5 ? 4.3 + Math.max(0, v + 8) * 0.13 + 0.15 * Math.sin(v * 1.7) : 99; // rises gently to the south, then none
    const rows = [1.2, 2.25, DOOR]; for (let y = DOOR + 0.5; y < 9.3; y += 0.5) rows.push(y);
    for (let r = 0; r < rows.length; r++) for (let i = 0; i < N; i++) {
      const y0 = rows[r], y1 = rows[r + 1] ?? 9.4, a = vs(i), b = vs(i + 1), ta = Math.min(y1, yTop(a)), tb = Math.min(y1, yTop(b));
      if (ta <= y0 && tb <= y0) continue;
      const m = (a + b) / 2, under = yTop(m) - y1 < 0.45;
      const pick = y0 < DOOR ? 'low' : under ? 'brown' : y0 >= skyFrom(m) ? (r % 2 ? 'sky' : 'pale') : 'dark';
      cells[pick].push(triGeo(quadT([-0.05, y0, a], [-0.05, y0, b], [-0.05, Math.max(y0, tb), b], [-0.05, Math.max(y0, ta), a])));
    }
    putAll(F, cells.low, ['#1c2123', '#2a3231', 1.2, DOOR]); putAll(F, cells.dark, ['#262c30', '#2f3539', DOOR, 8]); putAll(F, cells.sky, ['#4f7096', '#6a8db4', DOOR, 8.5]); putAll(F, cells.pale, '#62606a'); putAll(F, cells.brown, '#4b3a30');
    // Fronts step out so nothing shares a plane: glass -0.05, rails -0.14, slim fin -0.26, door head -0.36, heavy fin -0.46 (backs behind the glass, away from the wall at 0.2). Rails butt into the fins.
    for (let i = 1; i < N; i++) { const v = vs(i), heavy = i % 2 === 0, w = heavy ? 0.055 : 0.03; fr.push(box(heavy ? -0.46 : -0.26, 0.08, 1.2, yTop(v), v - w, v + w)); }
    const inDoors = i => i >= 6 && i < 18;
    for (let r = 0; r < rows.length; r++) for (let i = 0; i < N; i++) {
      const y = rows[r], a = vs(i) + (i && (i % 2 === 0 ? 0.055 : 0.03)), b = vs(i + 1) - (i + 1 < N && ((i + 1) % 2 === 0 ? 0.055 : 0.03));
      if (Math.min(yTop(a), yTop(b)) < y + 0.1) continue;
      if (y === DOOR) { fr.push(box(-0.36, 0.08, y - 0.07, y + 0.07, a, b)); continue; }
      if (y === 2.25 && inDoors(i)) { door.push(box(-0.2, 0.08, y - 0.03, y + 0.03, a + 0.05, b - 0.05)); continue; } // push bars across the door leaves
      fr.push(box(-0.14, 0.08, y - 0.03, y + 0.03, a, b));
    }
    piers.push(box(-0.6, 0.25, 1.2, yTop(-14.4), -14.7, -14.2), box(-0.6, 0.25, 1.2, yTop(15.4), 15.2, 15.7));
    putAll(F, fr, FRAME); putAll(F, door, '#7d7f7a'); putAll(F, piers, '#e6dcc4');
    // west steps across the whole front: terrace at +1.2, seven risers down to the plaza, pale nosings
    const st = [box(-3.2, 0.3, -1.5, 1.2, -15, 16)], nose = [];
    for (let k = 1; k <= 7; k++) { const u = -3.2 - k * 0.72, t = 1.2 - k * 0.17; st.push(box(u, -3.2, -1.5, t, -15, 16)); nose.push(box(u - 0.02, u + 0.04, t - 0.06, t + 0.01, -15, 16)); }
    putAll(F, st, '#a6a7a3'); putAll(F, nose, '#c8c9c5'); // grey concrete in both clear photos; the warm sun tints paler greys tan
    // low cream cheek walls at both ends of the steps, and the two handrails
    putAll(F, [box(-8.9, 0, -1, 1.45, -16.1, -15), box(-8.9, 0, -1, 1.45, 16, 17.1)], '#e4dcc8');
    const rails = []; for (const v of [-10, 0.5, 11]) rails.push(box(-8.3, -3.2, 1.65, 1.72, v - 0.03, v + 0.03), box(-8.3, -8.24, 0, 1.7, v - 0.03, v + 0.03), box(-3.3, -3.24, 1.1, 1.7, v - 0.03, v + 0.03));
    putAll(F, rails, '#2f2a26');
    // The plaza's brick strips (Stanford Jazz Workshop photo: about 2 m wide at the foot of the steps, pale salmon, against dark asphalt). Laid as
    // flat courses of butted pavers with a darker soldier edge, a few cm over the painted strip, which shows in the joints and carries them at distance.
    // Same lines as paintDinkPlaza() in stanford.js and clipped to its DINK_PLAZA. Their positions stay approximate. No overlap inside, so nothing to shuffle.
    const PLAZA = [[-30, 332], [-20, 314], [-5, 318], [12, 318], [14, 331], [17.5, 340], [14, 352], [3, 353], [3, 388], [-30, 388]];
    const inside = (x, z) => { let c = false; for (let i = 0, j = PLAZA.length - 1; i < PLAZA.length; j = i++) { const [xi, zi] = PLAZA[i], [xj, zj] = PLAZA[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
    const FW = frame(0, 355, 0, 0), brick = [[], [], []], edge = [], W = 0.95, ROW = 0.24, J = 0.018;
    const tile = (list, ax, az, nx, nz, s0, s1, t0, t1) => { // s along the strip, t across
      const p = (s, t) => { const x = ax + nx * s - nz * t, z = az + nz * s + nx * t; return [x, heightAt(x, z) + 0.04, z - 355]; };
      list.push(triGeo(quadT(p(s0, t0), p(s0, t1), p(s1, t1), p(s1, t0))));
    };
    const strip = (x0, z0, x1, z1) => {
      const L = Math.hypot(x1 - x0, z1 - z0), nx = (x1 - x0) / L, nz = (z1 - z0) / L;
      for (let k = 0, s = 0; s + ROW <= L; k++, s += ROW) {
        const xc = x0 + nx * (s + ROW / 2), zc = z0 + nz * (s + ROW / 2);
        if (!inside(xc + nz * W, zc - nx * W) || !inside(xc - nz * W, zc + nx * W)) continue;
        tile(edge, x0, z0, nx, nz, s, s + ROW - J, -W, -W + 0.2); tile(edge, x0, z0, nx, nz, s, s + ROW - J, W - 0.2, W);
        const cuts = k % 2 ? [-W + 0.2 + J, -0.56, -0.19, 0.19, 0.56, W - 0.2 - J] : [-W + 0.2 + J, -0.375, 0, 0.375, W - 0.2 - J]; // running bond
        for (let c = 0; c + 1 < cuts.length; c++) tile(brick[(k * 2 + c * 3 + (k >> 2)) % 3], x0, z0, nx, nz, s, s + ROW - J, cuts[c] + (c ? J / 2 : 0), cuts[c + 1] - (c + 2 < cuts.length ? J / 2 : 0));
      }
    };
    for (const a of [-168, -140, -112, -84]) { const t = a * Math.PI / 180; strip(6.6 + Math.cos(t) * 11, 340.9 + Math.sin(t) * 11, 6.6 + Math.cos(t) * 32, 340.9 + Math.sin(t) * 32); }
    for (const d of [-30, -15, 0, 15, 30]) strip(-3.2, 370.5 + d * 0.33, -34, 370.5 + d);
    putAll(FW, brick[0], '#ae8d7d'); putAll(FW, brick[1], '#a38271'); putAll(FW, brick[2], '#b89a8a'); putAll(FW, edge, '#8e7265');
  }

  // ================================================================== Dinkelspiel's outdoor stage (OSM has nothing; Esri aerial)
  // The round concrete disc north of the auditorium: "an outdoor stage adjacent to Dinkelspiel Auditorium", added in the
  // 2008 White Plaza renovation (Stanford Magazine), "Dink's outdoor stage" for concerts (Stanford Daily 2022), the "Main
  // Stage" on Tresidder's White Plaza page. Aerial: about 18 m across, cut by a wall to the south. Stanford Magazine photo,
  // Commons and Street View 2011: curved steps, a cream wall behind with a shrub mass over it. Measured by eye from those.
  function dinkStage() {
    begin('dinkStage');
    const cx = 6.6, cz = 340.9, F = frame(cx, cz, 0, heightAt(cx, cz) - 0.1), D = 5.7, CONC = '#d9cfba', STEP = '#cdc3ad', NOSE = '#ebe5d6', WALL = '#e8e0cc';
    const tier = (R, top) => {
      const sh = new THREE.Shape(), a0 = Math.asin(D / R), n = 30;
      for (let i = 0; i <= n; i++) { const t = Math.PI - a0 + (Math.PI + 2 * a0) * i / n, x = R * Math.cos(t), y = R * Math.sin(t); if (i) sh.lineTo(x, y); else sh.moveTo(x, y); }
      sh.closePath();
      const g = new THREE.ExtrudeGeometry(sh, { depth: top + 1, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, top, 0);
      return g;
    };
    put(F, tier(7.55, 0.96), CONC); put(F, tier(8.0, 0.72), STEP); put(F, tier(8.5, 0.48), NOSE); put(F, tier(9.2, 0.24), STEP);
    // the map's ground falls about 1 m to the north here, where the real plaza is flat: more steps take up the drop (hidden where the ground is level)
    put(F, tier(9.9, -0.02), NOSE); put(F, tier(10.6, -0.28), STEP); put(F, tier(11.3, -0.54), NOSE);
    // the wall behind: tall across the back, stepping to the low return running south to the lobby corner, shrubs over it
    putAll(F, [box(-7, 9.1, -0.8, 2.95, D, D + 0.35), box(-7.2, -6.85, -0.8, 1.7, D, 14)], ['#d8cfba', WALL, 0, 3]);
    putAll(F, [box(-7.1, 9.2, 2.92, 3.02, D - 0.05, D + 0.4)], '#f1ebdb');
    solid(F, -7, 9.1, D, D + 0.35); solid(F, -7.2, -6.85, D + 0.35, 14);
    // the plaza's low cream poster blocks in three rows, where OSM maps them as benches (Street View 2011 shows blocks with flyers
    // pasted on, also Commons; Tresidder's White Plaza page: "the concrete blocks in front of the Birdcage and Main Stage").
    // That OSM's bench nodes are these blocks is inferred, and the photos show longer rows than OSM maps.
    for (const row of [[[3, 323.5], [4.8, 323.9], [6.6, 324.3], [8.3, 324.8], [10.1, 325.2]], [[-4.8, 329.3], [-3, 329.7], [-1.3, 330.1], [0.5, 330.5]], [[8.6, 330.8], [10.5, 331.2], [12.3, 331.7]]]) {
      row.forEach(([x, z], i) => {
        const d = Math.hypot(x - cx, z - cz), base = Math.max(heightAt(x, z), d < 9.9 ? F.g - 0.02 : d < 10.6 ? F.g - 0.28 : d < 11.3 ? F.g - 0.54 : -1e9), Fb = frame(x, z, 13.5, base);
        put(Fb, box(-0.82, 0.82, -0.6, 0.58, -0.3, 0.3), ['#cfc6b0', '#e4dcc8', -0.1, 0.58]);
        solid(Fb, -0.82, 0.82, -0.3, 0.3);
        put(Fb, box(-0.55 + (i % 3) * 0.3, -0.05 + (i % 3) * 0.3, 0.1, 0.48, -0.42, -0.3), '#efece2'); // a white flyer on the north face (their positions are invented)
      });
    }
    // shrubs in the mulched bed east of the stage (Street View 2011; their positions are invented)
    const bed = []; for (const [u, v, r] of [[13, -14, 1.1], [17, -8, 1.3], [14, -1, 1], [19, 2, 1.2], [13, 6, 1.1], [20, -14, 1]]) bed.push(new THREE.IcosahedronGeometry(r, 1).scale(1.2, 0.7, 1.1).translate(u, r * 0.55 + heightAt(cx + u, cz + v) - F.g, v));
    putAll(F, bed, ['#3f5a33', '#65853f', -1, 2]);
    const sh = []; for (let u = -5.2, k = 0; u < 8; u += 2.5, k++) sh.push(new THREE.IcosahedronGeometry(1.35 + (k % 2) * 0.25, 1).scale(1.3, 0.62, 1.1).translate(u, 3.0, D + 1.7));
    putAll(F, sh, ['#3f5a33', '#5e7d40', 2.4, 4.2]);
  }

  // ================================================================== The Sieve of Eratosthenes (Mark di Suvero, 1999; "Clifford")
  // OSM node 37.425345, -122.1656846, moved here from outside the Cantor in 2014. 23 ft (7.0 m) (Stanford Daily 2014,
  // Wikipedia). Red-painted steel I-beams, a stainless loop (Wikidata: "stainless steel and paint"). Positions measured
  // from the Stanford Daily 2014 photo at ~91 px/m (7 m = its 635 px), assuming it faces the piece square-on. Its compass
  // orientation and depths (z) can't be read from one photo: inferred.
  function sieve() {
    begin('sieve');
    const cx = 399.2, cz = 227.2, F = frame(cx, cz, 0, heightAt(cx, cz) - 0.05), RED = ['#a51b30', '#d0243c', 0, 7], STEEL = '#cfd3d6', gs = [];
    // I-beam from a to b: flanges of width w, depth d; `side` is the direction of the flange width
    const ibeam = (a, b, w, d, side = [0, 0, 1], t = 0.05) => {
      const A = new V3(...a), Dv = new V3(...b).sub(A), L = Dv.length(), Y = Dv.clone().normalize(), Z = new V3(...side).addScaledVector(Y, -new V3(...side).dot(Y)).normalize(), X = new V3().crossVectors(Y, Z);
      const M = new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(A);
      gs.push(box(-d / 2, d / 2, 0, L, -w / 2, w / 2).applyMatrix4(M)); // one solid bar: four thin plates frayed at the junction under separateCoplanar
    };
    const J = [0, 4.25, 0];
    ibeam([1.0, -0.2, 1.65], [0.05, 4.5, 0.05], 0.6, 0.42, [1, 0, 0.4]);   // front leg, the broad one
    ibeam([-1.3, -0.2, -0.35], [0.0, 4.5, 0], 0.6, 0.4, [1, 0, 0.3]);      // west leg
    ibeam([1.25, -0.2, -1.5], [0.05, 4.3, -0.05], 0.45, 0.38, [1, 0, -0.3]); // the leg behind
    ibeam([-0.75, 4.25, 0], [4.2, 3.95, 0], 0.46, 0.5, [0, 0, 1]);         // the long arm, east
    ibeam([-0.05, 4.4, 0], [-1.72, 7.05, 0.02], 0.5, 0.36, [0, 0, 1]);     // the high arm to the top
    ibeam([0.05, 4.4, 0.05], [0.55, 5.6, 0.1], 0.42, 0.32, [0, 0, 1]);     // the short stub
    ibeam([0.95, 1.1, -0.75], [1.65, 1.45, -0.55], 0.42, 0.4, [0, 1, 0.2]); // the short stub low down between the legs
    // the slim east leg: a plate tapering to a point foot
    { const s = 0.22, a = [0.45, 4.05, 0], b = [3.0, 0, -0.35], off = 0.32;
      gs.push(triGeo([
        ...quadT([a[0] - off * 0.7, a[1] - off, a[2] - s], [a[0] + off * 0.7, a[1] + off, a[2] - s], [b[0] + 0.05, b[1] + 0.05, b[2] - 0.06], [b[0] - 0.05, b[1] - 0.05, b[2] - 0.06]),
        ...quadT([a[0] - off * 0.7, a[1] - off, a[2] + s], [b[0] - 0.05, b[1] - 0.05, b[2] + 0.06], [b[0] + 0.05, b[1] + 0.05, b[2] + 0.06], [a[0] + off * 0.7, a[1] + off, a[2] + s]),
        ...quadT([a[0] + off * 0.7, a[1] + off, a[2] - s], [a[0] + off * 0.7, a[1] + off, a[2] + s], [b[0] + 0.05, b[1] + 0.05, b[2] + 0.06], [b[0] + 0.05, b[1] + 0.05, b[2] - 0.06]),
        ...quadT([a[0] - off * 0.7, a[1] - off, a[2] - s], [b[0] - 0.05, b[1] - 0.05, b[2] - 0.06], [b[0] - 0.05, b[1] - 0.05, b[2] + 0.06], [a[0] - off * 0.7, a[1] - off, a[2] + s]),
      ]));
      gs.push(box(2.8, 3.25, -0.03, 0.1, -0.6, -0.1)); }
    // the red C-ring round the junction, a bent plate on edge
    { const n = 14, c = [0.4, 4.25], r = 0.88, w = 0.2, ts = [];
      for (let i = 0; i < n; i++) {
        const t0 = 3.3 - i / n * 3.6, t1 = 3.3 - (i + 1) / n * 3.6, p = (t, rr) => [c[0] + rr * Math.cos(t), c[1] + rr * Math.sin(t)];
        const [a0, a1] = [p(t0, r), p(t0, r - 0.09)], [b0, b1] = [p(t1, r), p(t1, r - 0.09)];
        for (const z of [-w, w]) ts.push(...quadT([a0[0], a0[1], z], [a1[0], a1[1], z], [b1[0], b1[1], z], [b0[0], b0[1], z]));
        ts.push(...quadT([a0[0], a0[1], -w], [a0[0], a0[1], w], [b0[0], b0[1], w], [b0[0], b0[1], -w]), ...quadT([a1[0], a1[1], -w], [b1[0], b1[1], -w], [b1[0], b1[1], w], [a1[0], a1[1], w]));
      }
      gs.push(triGeo(ts)); }
    // the arrow-head plate under the arm, carrying the steel loop
    gs.push(triGeo([[[1.85, 3.72, 0.32], [2.85, 3.3, 0.32], [2.95, 3.85, 0.32]], [[1.85, 3.72, 0.26], [2.95, 3.85, 0.26], [2.85, 3.3, 0.26]]]));
    putAll(F, gs, RED);
    // the stainless loop: a wide band, tilted, standing on the arm
    { const c = new V3(2.86, 4.6, 0), R = 0.72, W = 0.16, n = 18, ts = [], U = new V3(0.72, 0.1, 0.69).normalize(), Vv = new V3(0.1, 1, 0).normalize(), N = new V3().crossVectors(U, Vv).normalize();
      for (let i = 0; i < n; i++) {
        const p = (k, s) => c.clone().addScaledVector(U, R * Math.cos(k / n * 6.283)).addScaledVector(Vv, R * 1.12 * Math.sin(k / n * 6.283)).addScaledVector(N, s).toArray();
        ts.push(...quadT(p(i, -W), p(i + 1, -W), p(i + 1, W), p(i, W)), ...quadT(p(i, -W), p(i, W), p(i + 1, W), p(i + 1, -W)));
      }
      put(F, triGeo(ts), STEEL);
      put(F, box(2.55, 2.75, 3.85, 4.3, -0.1, 0.1), STEEL); }
    // nothing to walk through at the feet
    post(F, 1.0, 1.65, 0.35); post(F, -1.3, -0.35, 0.35); post(F, 1.25, -1.5, 0.3); post(F, 3.0, -0.35, 0.15);
  }

  return [fireTruckHouse, prl, dinkelspiel, dinkStage, sieve];
}
