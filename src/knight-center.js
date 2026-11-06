// Knight Management Center, Stanford GSB (2011, BOORA Architects, landscape Peter Walker Partners). Flat colour in the shared
// chunks: no new draw calls or materials. Plain constants up here are shared with stanford.js for the ground paint.
//
// Seen in photos (bora.co project gallery, Architect magazine gallery, Commons "Knight Management Center.jpg" from Jane
// Stanford Way, the GSB's own map cover): buff precast panels, wide red tile hips with wood rafters and dark-red downspouts,
// dark bronze windows with sunshades, tall gridded window bays, loggias, wood-slat arcade ceilings on square piers, walks and
// square steel bridges between bars, red-painted stair towers behind grids of square holes, the Arbuckle drum with its
// timber-slat canopy on paired black posts, the striped Town Square, a lawn with a timber deck, palms and stairs on the
// street front, Wegner's flip-panel wall on Zambrano outside the CEMEX Auditorium.
// Plan from OSM footprints (they trace the roofs, so walls are inset 1.2 m) and Esri aerial: a tile ring around a flat white
// roof with plant, PV on the south and long slopes, the drum's flat roof of PV rows. Heights from the 2020 LiDAR.
// Inferred without a photo: Zambrano's outer west and north faces (tall slits from the interior photo of the auditorium),
// the north faces of the faculty blocks, which slots beyond the street one have bridges, the exact canopy plan.
const DEG = 14.8, C = Math.cos(DEG * Math.PI / 180), S = Math.sin(DEG * Math.PI / 180), OX = 700, OZ = -70;
export const kmcXY = (u, v) => [OX + u * C - v * S, OZ + u * S + v * C];
export const kmcUV = (x, z) => { const dx = x - OX, dz = z - OZ; return [dx * C + dz * S, -dx * S + dz * C]; };
const RECT = (u0, u1, v0, v1) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(p => kmcXY(...p));
const ZONE = [-122, 118, -86, 47]; // ways inside are replaced by the plan below
export const kmcZone = (x, z) => { const [u, v] = kmcUV(x, z); return u > ZONE[0] && u < ZONE[1] && v > ZONE[2] && v < ZONE[3]; };
export const KMC_BOX = (() => { const c = RECT(-125, 122, -90, 62), xs = c.map(p => p[0]), zs = c.map(p => p[1]); return [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)]; })();

const DRUM = [-43.2, -16.6, 13.2], COURT = [-77.3, -13.7]; // the Arbuckle drum (centre, radius) and the round lawn
const SQUARE = [-24, 7, -30, 18.5], WALK = [-24, 116, 18.5, 24.2], WALK_W = [-92, -24, 20, 24]; // Town Square; Knight Way, a walk here (photos)
const APRON = [-63, -24, -31, 11], COURTYARD = [28, 91, -30, -16], GREEN = [[-86, -63, -2, 20], [-63, -24, 11, 20]];
const DECK = [-66, -54, 12.5, 19.5];
const paved = [ // [u0, u1, v0, v1]: no blades here
  SQUARE, WALK, WALK_W, APRON, [-92, -86, -31, 20], [-91, -63, -31, -26.5], // walks along the Gunn arcade and Zambrano's arcade edge
  [-14, -4.5, 24, 62], [54.4, 58.4, -30, 49], [3.3, 7, -86, -30], [6, 116, 6.5, 9], [-125, -118, -30, 30], [-97, -91, 12.7, 25],
  [50.8, 62, 48, 63], DECK,
];
export const KMC_LUSH = [RECT(-125, 118, -90, 63)]; // irrigated, not the dry grass of the open land
export const KMC_MULCH = [[-86, -14, 49, 63], [-4.5, 50.8, 49, 63], [62, 114, 49, 63]]; // bark and clipped hedge on the berm over the garage (Commons photo)
export const KMC_PAVED = [...paved, ...KMC_MULCH].map(r => RECT(...r));
for (let i = 0; i < 16; i++) { // the ring walk round the lawn, in sectors so that the lawn keeps its blades
  const a = i / 16 * Math.PI * 2, b = (i + 1) / 16 * Math.PI * 2, P = (t, r) => kmcXY(COURT[0] + Math.cos(t) * r, COURT[1] + Math.sin(t) * r);
  KMC_PAVED.push([P(a, 8.3), P(b, 8.3), P(b, 11), P(a, 11)]);
}
export const KMC_PALMS = [[51.5, 56], [60.5, 56]].map(p => kmcXY(...p)); // either side of the street stairs (Commons photo)
export const KMC_LAMPS = [[-85, 16.6], [-60, 16.6], [-34, 16.6], [-20, 16.5], [4, 16.5], [24, 16.5], [46, 16.5], [66, 16.5], [88, 16.5], [108, 16.5], [-20, -31.5], [5, -31], [-62, -28], [-92, -8]].map(p => kmcXY(...p));

// Cut the mapped ways out of the zone (they run as a road and walks through Town Square), keep what lies outside.
export function kmcCutRoads(ROADS, bbox) {
  for (let i = ROADS.length - 1; i >= 0; i--) {
    const r = ROADS[i];
    if (r.box[2] < KMC_BOX[0] || r.box[0] > KMC_BOX[2] || r.box[3] < KMC_BOX[1] || r.box[1] > KMC_BOX[3] || !r.p.some((_, k) => k + 1 < r.p.length && [0, 0.25, 0.5, 0.75, 1].some(t => kmcZone(r.p[k][0] + (r.p[k + 1][0] - r.p[k][0]) * t, r.p[k][1] + (r.p[k + 1][1] - r.p[k][1]) * t)))) continue;
    const parts = []; let cur = null;
    for (let k = 0; k + 1 < r.p.length; k++) {
      const [ax, az] = r.p[k], [bx, bz] = r.p[k + 1], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az)));
      for (let j = 0; j <= n; j++) {
        const x = ax + (bx - ax) * j / n, z = az + (bz - az) * j / n;
        if (kmcZone(x, z)) { cur = null; continue; }
        const interior = j > 0 && j < n;
        if (!cur) parts.push(cur = [[x, z]]);
        else if (!interior || !kmcZone(ax + (bx - ax) * (j + 1) / n, az + (bz - az) * (j + 1) / n)) { const l = cur[cur.length - 1]; if (Math.hypot(l[0] - x, l[1] - z) > 0.01 && (!interior || j === n - 1 || cur.length < 2)) cur.push([x, z]); }
      }
    }
    ROADS.splice(i, 1, ...parts.filter(p => p.length > 1 && Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) > 1).map(p => ({ ...r, p, box: bbox(p), lanes: undefined })));
  }
}

// Ground paint, after the roads. Canvas coordinates are world metres; drawn here in (u, v).
export function paintKnightCenter(c, fine, lawn) {
  c.save(); c.transform(C, S, -S, C, OX, OZ);
  const R = ([u0, u1, v0, v1], col) => { c.fillStyle = col; c.fillRect(u0, v0, u1 - u0, v1 - v0); };
  for (const g of GREEN) R(g, lawn);
  R(COURTYARD, lawn);
  for (const m of KMC_MULCH) R(m, '#73513c');
  const CONC = '#a5a29a', DARK = '#8b8982'; // the dark integral-colour concrete of the walks, photos
  for (const a of [[-118.4, -91, -23.2, 25], [-100, -25.6, -71.5, -31], [-21, 3.3, -81.4, -29.6], [7, 55.2, -58, 5.8], [58.3, 114.9, -57, 6.2], [-86, -14, 23.6, 48.6], [-4.5, 54.4, 24.5, 49], [58.4, 114.3, 24.5, 48.8]]) R(a, DARK); // arcades and the strip under the eaves
  for (const a of paved) R(a, CONC);
  R(WALK, DARK); R(WALK_W, DARK); R([-92, -86, -31, 20], DARK); R([-91, -63, -31, -26.5], DARK); R([6, 116, 6.5, 9], CONC);
  R(APRON, '#9c9992');
  // Town Square: long bands of pale and mid concrete across the square, a brick-red rule along its west edge
  const [u0, u1, v0, v1] = SQUARE;
  for (let i = 0, v = v0; v < v1; v += 3.9, i++) R([u0, u1, v, Math.min(v + 3.9, v1)], i % 2 ? '#d4d1c9' : '#aaa79f');
  R([u0 - 0.5, u0, v0, v1], '#8d5343'); R([u1, u1 + 0.5, 9, v1], '#8d5343');
  // the round lawn in its ring walk, shrub beds at the corners of the court
  R([-91, -63, -26.5, -2], lawn);
  c.fillStyle = '#b9b3a6'; c.beginPath(); c.arc(COURT[0], COURT[1], 11, 0, Math.PI * 2); c.fill();
  R([COURT[0] - 1.6, COURT[0] + 1.6, -31, COURT[1] - 9], '#b9b3a6'); R([-91, COURT[0] - 9, COURT[1] - 1.6, COURT[1] + 1.6], '#b9b3a6'); R([COURT[0] + 9, -63, COURT[1] - 1.6, COURT[1] + 1.6], '#b9b3a6');
  c.fillStyle = lawn; c.beginPath(); c.arc(COURT[0], COURT[1], 8.3, 0, Math.PI * 2); c.fill();
  R([28, 91, -24.5, -21.5], CONC); for (const u of [38, 56.4, 74]) R([u - 1.2, u + 1.2, -30, -16], CONC);
  if (fine) { // joints
    c.strokeStyle = 'rgba(70,66,58,0.30)'; c.lineWidth = 0.05; c.beginPath();
    for (let u = u0; u < u1; u += 1.95) { c.moveTo(u, v0); c.lineTo(u, v1); }
    for (let v = WALK[2] + 1.9; v < WALK[3]; v += 1.9) { c.moveTo(WALK[0], v); c.lineTo(WALK[1], v); }
    for (let u = WALK[0]; u < WALK[1]; u += 1.9) { c.moveTo(u, WALK[2]); c.lineTo(u, WALK[3]); }
    for (let u = APRON[0]; u < APRON[1]; u += 1.8) { c.moveTo(u, APRON[2]); c.lineTo(u, APRON[3]); }
    for (let v = APRON[2]; v < APRON[3]; v += 1.8) { c.moveTo(APRON[0], v); c.lineTo(APRON[1], v); }
    c.stroke();
  }
  c.restore();
}

// ---------------------------------------------------------------- the buildings
// OSM roof outlines, clockwise on the map (north edge going east). Levels are floor heights in frame-local y.
const L3 = [0, 4.6, 8.6, 12.7];
const BUILDINGS = {
  zambrano: { // with the Charlie Munger wing ("North Building" in OSM): one tile ring over both
    poly: [[-100, -71.5], [-67.5, -71.5], [-67.5, -59.8], [-25.6, -59.8], [-25.6, -31], [-100, -31]], lv: [0, 4.8, 8.8, 12.75], rise: 4, pv: [0, 0, 0, 0, 1, 1],
    faces: [
      ['tttttttt', 'tttttttt', 'sWWssWWs'], // north, over the auditorium's tall side windows (inferred)
      ['gggg', 'sWWs', 'sssP'], // the service yard side
      ['bbbbbbbbbbbb', 'ssbbssbbssss', 'ssssssssssss'], // the Munger back, on the service yard
      ['gggggggg', 'sWWssWWs', 'sWWssWWs'],
      ['AAAAAAAAAAAAAAAAAAAAA', 'WWWWWWsssWWssWWsssWWs', 'ssWWsssWWssWWsssWWsss'], // the long south front: arcade, CEMEX and Wegner's wall to the west end
      ['tttttttttt', 'tttttttttt', 'sWWssWWsss'], // west
    ], adepth: [0, 0, 0, 0, 7, 0], slats: true,
  },
  gunn: {
    poly: [[-118.4, -23.2], [-91, -23.2], [-91, 12.7], [-97, 12.7], [-97, 25], [-118.4, 25]], lv: L3, rise: 3.4, pv: [0, 1, 0, 0, 0, 1],
    faces: [
      ['ggggGGgg', 'sssGGsss', 'sWWssWWs'],
      ['AAAAAAAAA', 'sWWsWWsWW', 'LLLsWWsss'],
      ['gg', 'ss', 'ss'], ['ggg', 'sss', 'sss'], ['ggGGgg', 'ssssss', 'sWWssP'],
      ['gggggggggggggg', 'sWWssWWssWWssP', 'sWWssWWssWWssP'],
    ], adepth: [0, 4.2, 0, 0, 0, 0],
  },
  mcclelland: {
    poly: [[-73, 23.6], [-14, 23.6], [-14, 48.6], [-86, 48.6], [-86, 28.6], [-73, 28.6]], lv: L3, rise: 3.4, pv: [0, 1, 1, 1, 0, 0],
    faces: [
      ['ggAAAAAAAAAAgggg', 'GGGsLLLLLLsWWsPs', 'GGGsLLLLLLsWWsPs'],
      ['ggGGGg', 'ssssss', 'ssWWss'],
      ['GGGgggggTTTTTTTTTTTTTTgggg', 'ssssWWsssWWsssWWsssWWsssss', 'ssssWWsssWWsssWWsssWWsssss'],
      ['GGGgg', 'ssWWs', 'ssWWs'], ['gggg', 'ssss', 'ssss'], ['gg', 'ss', 'ss'],
    ], adepth: [3.6, 0, 0, 0, 0, 0],
  },
  c1968: {
    poly: [[-4.5, 24.5], [54.4, 24.5], [54.4, 49], [-4.5, 49]], lv: L3, rise: 3.4, pv: [0, 1, 1, 1],
    faces: [
      ['GGGgAAAAAAgggggg', 'GGGsLLLLLLsWWssP', 'GGGsLLLLLLsWWssP'],
      ['AAAggg', 'RRRsss', 'RRRsss'], // the slot with the bridges (residential-scale photo)
      ['ggTTTTTTTTTTTTTTTTgg', 'ssWWsssWWsssWWsssss', 'ssWWsssWWsssWWsssss'],
      ['GGGggg', 'sssWWs', 'sssWWs'],
    ], adepth: [3.6, 2.2, 0, 0],
  },
  patterson: {
    poly: [[58.4, 24.5], [114.3, 24.5], [114.3, 48.8], [58.4, 48.8]], lv: L3, rise: 3.4, pv: [0, 1, 1, 1],
    faces: [
      ['ggAAAAAAAAgggggg', 'sWWsLLLLLLsWWsPs', 'sWWsLLLLLLsWWsPs'],
      ['gggGGG', 'ssssWW', 'ssssWW'],
      ['ggTTTTTTTTTTTTTTTTGGG', 'ssWWsssWWsssWWsssWWss', 'ssWWsssWWsssWWsssWWss'],
      ['gggAAA', 'sssRRR', 'sssRRR'], // the west pavilion in the Commons photo
    ], adepth: [3.6, 0, 0, 2.2],
  },
  bass: { // the four-storey library hub with the top-floor loggia (Architect magazine, "Bass Center")
    poly: [[-21, -81.4], [3.3, -81.4], [3.3, -29.6], [-21, -29.6]], lv: [0, 4.6, 8.3, 12, 15.7, 19.75], rise: 3.15, ring: 7.5, eave: 2.2, pv: [0, 1, 0, 1], bass: true,
    faces: [
      ['sbbbs', 'sbbbs', 'sbbbs', 'sbbbs', 'LLLL'],
      ['gggggggggggggg', 'sWWssWWssWWssP', 'sWWssWWssWWssP', 'sWWssWWssWWssP', 'WWWWWWWWWWWWWW'],
      ['gggg', 'sbbbs', 'sbbbs', 'sbbbs', 'LLLL'],
      ['gggggggggggggg', 'PssWWssWWssWWs', 'PssWWssWWssWWs', 'PssWWssWWssWWs', 'WWWWWWWWWWWWWW'],
    ],
  },
  facultyW: {
    poly: [[7, -58], [55.2, -58], [55.2, -29.9], [28.4, -29.9], [28.4, -15.8], [54.1, -15.8], [54.1, 5.8], [7.2, 5.8]], lv: L3, rise: 3.2, pv: [0, 1, 1, 0, 0, 1, 1, 0],
    faces: [
      ['GGGggggggggGGG', 'ssWWsssssWWsss', 'ssWWsssssWWsss'],
      ['gggggg', 'sWWsss', 'sWWsss'],
      ['AAAAAAAA', 'sWWssWWs', 'sWWssWWs'],
      ['gggg', 'ssss', 'ssss'],
      ['AAAAAAAA', 'sWWssWWs', 'sWWssWWs'],
      ['gggggg', 'sWWsss', 'sWWsss'],
      ['gggAAAAAAAAggg', 'sWWsLLLLLLsWWs', 'sWWsLLLLLLsWWs'],
      ['GGGggGGGggGGGggg', 'ssWWssPssWWsssss', 'ssWWssPssWWsssss'],
    ], adepth: [0, 0, 3.2, 0, 3.2, 0, 3.6, 0],
  },
  facultyE: {
    poly: [[58.5, -57], [114.9, -57], [114.9, 6.2], [58.2, 6.2], [58.2, -16.4], [91, -16.4], [91, -29.9], [58.4, -29.9]], lv: L3, rise: 3.2, pv: [0, 1, 1, 0, 1, 0, 1, 0],
    faces: [
      ['GGGgggggggggggGGG', 'ssWWsssssssWWssss', 'ssWWsssssssWWssss'],
      ['GGGggggggggggggggGGG', 'ssWWsssWWsssWWsssWWs', 'ssWWsssWWsssWWsssWWs'],
      ['gggAAAAAAAAAAggg', 'sWWsLLLLLLLLsWWs', 'sWWsLLLLLLLLsWWs'],
      ['gggggg', 'sWWsss', 'sWWsss'],
      ['AAAAAAAA', 'sWWssWWs', 'sWWssWWs'],
      ['gggg', 'ssss', 'ssss'],
      ['AAAAAAAA', 'sWWssWWs', 'sWWssWWs'],
      ['gggggg', 'sWWsss', 'sWWsss'],
    ], adepth: [0, 0, 3.6, 0, 3.2, 0, 3.2, 0],
  },
};

const WALL = '#e3ceb0', WALL_LOW = '#d9c2a0', STRING = '#d5bd9b', BRONZE = '#3a352f', GLASS = '#37444f', TILE = '#b05a3e', FASCIA = '#8a4631', WOOD = '#a2693a', RAFTER = '#74472a', SPOUT = '#96442f', STEEL = '#2b2b2c', GREY = '#6b6e70', PV = '#232f45', PV_RULE = '#56647a', ROOFW = '#e7e5de', PLANT = '#c9c8c2', RED = '#b83a24', RED_D = '#8c2c1c';

export function knightCenter({ THREE, ctx, heightAt, frame, begin, count, put, face, FX, box, cyl, triGeo, quadT, merge }) {
  const { chunk, cap, col3, tri } = ctx;
  const fxS = FX({ type: 'punched', w: 1.75, h: 2.35, sp: 2.2, sill: 0.95, fh: 4.1, glass: GLASS, trim: BRONZE });
  const fxW = FX({ type: 'punched', w: 1.72, h: 2.5, sp: 1.84, sill: 0.8, fh: 4.1, glass: GLASS, trim: BRONZE });
  const fxG = FX({ type: 'none', w: 1, h: 1, sp: 1.55, sill: 1, fh: 4.8, ground: 'glass', glass: GLASS, trim: BRONZE });
  const fxD = FX({ type: 'none', w: 1, h: 1, sp: 1.9, sill: 1, fh: 3.7, ground: 'glass', glass: GLASS, trim: BRONZE });
  const fxPane = FX({ type: 'punched', w: 1.5, h: 1.1, sp: 1.72, sill: 0.1, fh: 1.3, glass: GLASS, trim: BRONZE }); fxPane.F[2] = 1.1; fxPane.G[0] = 0.09; // facadeOf keeps a window 0.8 m under its floor; these panes are a tight grid
  // A wall quad whose window bays fill it edge to edge (face() leaves half a metre each end).
  function faceK(F, a, b, y0, y1, col, fx, gv) {
    const A = F.P(...a), Bp = F.P(...b), L = Math.hypot(Bp[0] - A[0], Bp[1] - A[1]), n = [(Bp[1] - A[1]) / L, 0, -(Bp[0] - A[0]) / L], c = col3(col);
    const sp = fx.F[3], k = Math.max(1, Math.floor((L + 0.05) / sp)), o = (L - k * sp) / 2, Y0 = F.g + y0, Y1 = F.g + y1, v0 = y0 - gv, v1 = y1 - gv;
    tri(F.ch, [[[A[0], Y0, A[1]], [-o, v0]], [[Bp[0], Y0, Bp[1]], [L - o, v0]], [[Bp[0], Y1, Bp[1]], [L - o, v1]], [[A[0], Y0, A[1]], [-o, v0]], [[Bp[0], Y1, Bp[1]], [L - o, v1]], [[A[0], Y1, A[1]], [-o, v1]]], n, c, [0, 0, v1, k * sp], fx);
    count(2);
  }
  const fxSlit = FX({ type: 'punched', w: 1.15, h: 3.7, sp: 2.4, sill: 0.7, fh: 8, glass: '#3f4d58', trim: BRONZE });

  // One building: a bag of parts by colour, flushed in one put each, into the chunk under the building.
  function bag(F) {
    const m = new Map(), n = (col) => { if (!m.has(col)) m.set(col, []); return m.get(col); };
    return { add: (col, ...gs) => n(col).push(...gs), flush: () => { for (const [col, gs] of m) if (gs.length) put(F, merge(gs), col); } };
  }
  const inset = (poly, d) => poly.map((p, i) => {
    const a = poly[(i - 1 + poly.length) % poly.length], b = poly[(i + 1) % poly.length];
    const e1 = [p[0] - a[0], p[1] - a[1]], e2 = [b[0] - p[0], b[1] - p[1]], l1 = Math.hypot(...e1), l2 = Math.hypot(...e2);
    return [p[0] - e1[1] / l1 * d - e2[1] / l2 * d, p[1] + e1[0] / l1 * d + e2[0] / l2 * d]; // inward = (-dv, du); the edges are square to each other
  });
  const quadG = (a, b, c, d, dir = 0) => triGeo(quadT(a, b, c, d), dir);

  // An edge of a footprint in (u, v): t along it, d inward from it.
  function edge(a, b) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), tx = (b[0] - a[0]) / L, tz = (b[1] - a[1]) / L, nx = -tz, nz = tx;
    const E = (t, d = 0) => [a[0] + tx * t + nx * d, a[1] + tz * t + nz * d];
    const bx = (t0, t1, d0, d1, y0, y1) => { const p = E(t0, d0), q = E(t1, d1); return box(Math.min(p[0], q[0]), Math.max(p[0], q[0]), y0, y1, Math.min(p[1], q[1]), Math.max(p[1], q[1])); };
    const plate = (t0, t1, d, y0, y1) => { const p = E(t0, d), q = E(t1, d); return quadG([p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]); }; // a vertical two-triangle strip
    const flat = (t0, t1, d0, d1, y, dir) => { const a0 = E(t0, d0), b0 = E(t1, d0), b1 = E(t1, d1), a1 = E(t0, d1); return quadG([a0[0], y, a0[1]], [b0[0], y, b0[1]], [b1[0], y, b1[1]], [a1[0], y, a1[1]], dir); };
    return { L, E, bx, plate, flat, t: [tx, tz] };
  }

  function rail(e, Bg, t0, t1, d, y) {
    Bg.add(STEEL, e.bx(t0, t1, d - 0.03, d + 0.03, y + 1.05, y + 1.11));
    for (let t = t0 + 0.25; t < t1; t += 0.42) Bg.add(STEEL, e.plate(t - 0.02, t + 0.02, d, y, y + 1.05));
    Bg.add(GREY, e.plate(t0, t1, d, y + 0.02, y + 0.14));
  }

  // A recess across one floor: an arcade (piers on the wall line) or a loggia (a rail on it).
  function recess(F, Bg, e, t0, t1, y0, y1, d, { arcade, red, slats, closeA, closeB, low }) {
    const back = red ? RED : WALL, bottom = low ?? y0;
    face(F, e.E(t0, d), e.E(t1, d), bottom, y1, back, red ? null : arcade ? fxG : fxD, y0);
    if (closeA) face(F, e.E(t0, 0), e.E(t0, d), bottom, y1, red ? RED : WALL);
    if (closeB) face(F, e.E(t1, d), e.E(t1, 0), bottom, y1, red ? RED : WALL);
    if (red) for (const [a, b, on] of [[t0 - 0.03, t0 + 0.28, closeA], [t1 - 0.28, t1 + 0.03, closeB]]) if (on) Bg.add(WALL, e.bx(a, b, -0.02, 0.3, bottom, y1)); // stone reveal: no red hairline at the wall joint
    Bg.add(WOOD, e.flat(t0, t1, -0.02, d, y1 - 0.08, -1));
    if (slats || arcade) { // ceiling slats, lengthwise (bora.co 02)
      const step = slats ? 0.34 : 0.7;
      for (let x = 0.15; x < d; x += step) Bg.add(RAFTER, e.flat(t0, t1, x, x + 0.07, y1 - 0.12, -1));
    }
    if (!arcade) { Bg.add(STRING, e.flat(t0, t1, 0, d, y0 + 0.04, 1)); rail(e, Bg, t0, t1, 0.06, y0 + 0.04); }
    const n = Math.max(1, Math.round((t1 - t0) / (arcade ? 6.6 : 7.5)));
    for (let i = 0; i <= n; i++) {
      const t = t0 + (t1 - t0) * i / n, hw = arcade ? 0.5 : 0.36;
      if ((i === 0 && closeA) || (i === n && closeB)) continue;
      Bg.add(WALL, e.bx(t - hw, t + hw, 0, arcade ? 0.95 : 0.65, bottom, y1));
      if (arcade) Bg.add(WALL_LOW, e.bx(t - hw - 0.05, t + hw + 0.05, -0.05, 1, bottom, y0 + 0.9));
    }
  }

  function perf(e, Bg, t0, t1, y0, y1) { // the stair tower: a grid of square holes onto red walls
    const cols = 3, rows = Math.round((y1 - y0 - 0.8) / 1.05), w = (t1 - t0) / (cols + 0.5);
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const c = t0 + w * (i + 0.75), y = y0 + 0.75 + j * 1.05;
      Bg.add(j % 2 ? RED : RED_D, e.plate(c - 0.3, c + 0.3, -0.1, y, y + 0.6));
    }
  }

  function gridBay(F, Bg, e, t0, t1, y0, y1) { // tall gridded window with a stone surround
    const yg = y0 - 1.3;
    faceK(F, e.E(t0), e.E(t1), y0, y1 + 0.45, WALL, fxPane, yg);
    const r = 0.22; y1 += 0.45;
    for (const [a, b] of [[t0 - r, t0 + 0.12], [t1 - 0.12, t1 + r]]) Bg.add(WALL, e.bx(a, b, -0.22, 0.02, y0, y1));
    Bg.add(WALL, e.bx(t0 - r, t1 + r, -0.22, 0.02, y1 - 0.26, y1)); Bg.add(WALL, e.bx(t0 - r, t1 + r, -0.22, 0.02, y0, y0 + 0.28));
    for (let y = y0 + 1.72; y < y1 - 0.6; y += 2.6) Bg.add(BRONZE, e.bx(t0 + 0.1, t1 - 0.1, -0.2, 0.02, y, y + 0.09)); // transom shades
  }

  function buildBar(name, S) {
    begin(name);
    const ring = S.ring ?? 6.5, eave = S.eave ?? 1.2, H = S.lv[S.lv.length - 1];
    const W = inset(S.poly, eave), Rg = inset(S.poly, ring);
    const gs = W.map(p => heightAt(...kmcXY(...p))), g = Math.max(...gs) + 0.02;
    const [cx, cz] = kmcXY(W.reduce((a, p) => a + p[0], 0) / W.length, W.reduce((a, p) => a + p[1], 0) / W.length);
    const F = { ...frame(OX, OZ, DEG, g), ch: chunk(cx, cz) }, Bg = bag(F), LOW = Math.min(...gs) - g - 2;
    // ---- walls, floor by floor, module by module
    W.forEach((a, i) => {
      const b = W[(i + 1) % W.length], e = edge(a, b), rows = S.faces[i] ?? [];
      const levels = S.lv.length - 1;
      for (let j = 0; j < levels; j++) {
        const y0 = S.lv[j], y1 = S.lv[j + 1], str = rows[j] ?? rows[rows.length - 1] ?? 's', n = str.length, m = e.L / n, low = j === 0 ? LOW : y0;
        for (let k = 0; k < n;) {
          const c = str[k]; let q = k + 1; while (q < n && str[q] === c) q++;
          const t0 = k * m, t1 = q * m, A = e.E(t0), Bp = e.E(t1); k = q;
          if (c === 'A' || c === 'L' || c === 'R') {
            const d = c === 'A' ? ((S.adepth?.[i] || 3.4)) : 2.3;
            recess(F, Bg, e, t0, t1, y0, y1, d, { arcade: c === 'A', red: c === 'R', slats: S.slats && c === 'A', closeA: t0 > 0.01, closeB: t1 < e.L - 0.01, low });
          } else if (c === 'G') {
            const span = str.split('').filter(x => x === 'G').length && 1; // one floor tall; 'G' rows repeat above it through their own rows
            face(F, A, Bp, low, y0 + 0.01, WALL_LOW);
            gridBay(F, Bg, e, t0, t1, y0, y1 * span);
          } else if (c === 'g' || c === 'T') {
            face(F, A, Bp, low, y1, WALL, fxG, y0);
            if (c === 'T') { // the low steel-and-slat pergola along the street fronts
              const dd = 3.2, yy = 3.5, sp = 3.2, N = Math.max(1, Math.round((t1 - t0) / sp));
              for (let u = 0; u <= N; u++) { const t = t0 + (t1 - t0) * u / N; Bg.add(STEEL, e.bx(t - 0.09, t + 0.09, -dd, -dd + 0.14, low, yy)); Bg.add(STEEL, e.bx(t - 0.05, t + 0.05, -dd, 0, yy, yy + 0.16)); }
              Bg.add(STEEL, e.bx(t0, t1, -dd - 0.05, -dd + 0.12, yy, yy + 0.2));
              for (let x = 0.3; x < dd; x += 0.6) Bg.add(RAFTER, e.bx(t0, t1, -x - 0.1, -x, yy + 0.16, yy + 0.22));
            }
          } else if (c === 'W') {
            face(F, A, Bp, low, y1, WALL, fxW, y0);
            const top = y0 + 3.42; // sunshade over the wide window, two louvres
            Bg.add(BRONZE, e.bx(t0 + 0.25, t1 - 0.25, -0.62, 0.02, top, top + 0.07)); Bg.add(BRONZE, e.bx(t0 + 0.25, t1 - 0.25, -0.5, -0.38, top - 0.34, top - 0.28));
          } else if (c === 't') {
            face(F, A, Bp, low, y1, WALL, fxSlit, y0);
          } else if (c === 'P') { face(F, A, Bp, low, y1, WALL); perf(e, Bg, t0, t1, y0, y1); }
          else if (c === 'b') face(F, A, Bp, low, y1, WALL);
          else face(F, A, Bp, low, y1, WALL, fxS, y0);
        }
        // string course at each floor line, base course
        if (j > 0) Bg.add(STRING, e.bx(0, e.L, -0.13, 0.03, y0 - 0.12, y0 + 0.06));
      }
      // eave: soffit, rafters, fascia
      const aE = S.poly[i], bE = S.poly[(i + 1) % W.length], eE = edge(aE, bE), yE = H;
      const wa = [a[0], yE, a[1]], wb = [b[0], yE, b[1]];
      Bg.add(WOOD, quadG(wa, wb, [bE[0], yE, bE[1]], [aE[0], yE, aE[1]], -1));
      face(F, aE, bE, yE - 0.24, yE, FASCIA);
      for (let t = eave + 0.8; t < eE.L - eave; t += 1.9) Bg.add(RAFTER, eE.bx(t - 0.05, t + 0.05, 0.05, eave, yE - 0.2, yE - 0.01));
      if (e.L > 18) for (let t0 = 6; t0 < e.L - 3; t0 += 12.4) { // dark red downspouts with their raking struts up to the gutter, on a module line
        const mm = e.L / (rows[1] ?? 's').length, t = Math.round(t0 / mm) * mm; if (t < 1 || t > e.L - 1) continue;
        const at = (r) => { const q = rows[r] ?? ''; return q[Math.min(q.length - 1, Math.floor(t / e.L * q.length))]; }, onRecess = c => c === 'L' || c === 'R';
        if (onRecess(at(1)) || onRecess(at(2)) || onRecess(at(1) === undefined ? '' : at(S.lv.length - 2))) continue; // a downspout never crosses a loggia
        const dLow = at(0) === 'A' ? S.lv[1] - 0.05 : LOW; // over an arcade it runs into the beam
        Bg.add(SPOUT, e.bx(t - 0.09, t + 0.09, -0.24, -0.05, dLow, yE - 0.5));
        Bg.add(SPOUT, e.bx(t - 0.15, t + 0.15, -0.3, 0, yE - 0.75, yE - 0.5));
        const p0 = e.E(t, -0.15), p1 = e.E(t, -eave + 0.12), len = Math.hypot(eave - 0.27, 0.42);
        Bg.add(SPOUT, new THREE.BoxGeometry(0.12, 0.12, len).rotateX(Math.atan2(0.42, eave - 0.27)).rotateY(Math.atan2(p1[0] - p0[0], p1[1] - p0[1])).translate((p0[0] + p1[0]) / 2, yE - 0.5 - 0.21, (p0[1] + p1[1]) / 2));
      }
    });
    // ---- the roof: a tile ring round a flat white deck
    const rise = S.rise, yR = H + rise, flatY = yR - 1.7;
    S.poly.forEach((a, i) => {
      const j = (i + 1) % S.poly.length, b = S.poly[j], ra = Rg[i], rb = Rg[j];
      const A0 = [a[0], H, a[1]], B0 = [b[0], H, b[1]], B1 = [rb[0], yR, rb[1]], A1 = [ra[0], yR, ra[1]];
      Bg.add(TILE, quadG(A0, B0, B1, A1, 1));
      face(F, rb, ra, flatY, yR, '#d9d4c8'); // the deck's parapet, inward
      if (S.pv?.[i]) { // PV modules lying on this slope, two banks
        const lerp = (p, q, t) => p.map((v, k) => v + (q[k] - v) * t), up = 0.13;
        for (const [s0, s1] of [[0.14, 0.53], [0.56, 0.93]]) {
          const a0 = lerp(A0, A1, s0), b0 = lerp(B0, B1, s0), a1 = lerp(A0, A1, s1), b1 = lerp(B0, B1, s1);
          const inA = (p, q) => lerp(p, q, 0.05), inB = (p, q) => lerp(p, q, 0.95);
          const P = [inA(a0, b0), inB(a0, b0), inB(a1, b1), inA(a1, b1)].map(v => [v[0], v[1] + up, v[2]]);
          Bg.add(PV, quadG(...P, 1));
          const sLen = Math.hypot(P[1][0] - P[0][0], P[1][2] - P[0][2]), Nr = Math.floor(sLen / 7);
          for (let r = 1; r < Nr; r++) { const t = r / Nr, c = lerp(P[0], P[1], t), d = lerp(P[3], P[2], t), wd = 0.05 / sLen; const c2 = lerp(P[0], P[1], t + wd), d2 = lerp(P[3], P[2], t + wd); Bg.add(PV_RULE, quadG([c[0], c[1] + 0.03, c[2]], [c2[0], c2[1] + 0.03, c2[2]], [d2[0], d2[1] + 0.03, d2[2]], [d[0], d[1] + 0.03, d[2]], 1)); }
        }
      }
    });
    cap(F.ch, [Rg.map(p => kmcXY(...p))], g + flatY, col3(ROOFW));
    // plant and ducts on the deck
    const ru = Rg.map(p => p[0]), rv = Rg.map(p => p[1]), u0 = Math.min(...ru), u1 = Math.max(...ru), v0 = Math.min(...rv), v1 = Math.max(...rv), hash = S.lv.length * 7 + name.length * 13;
    const inPoly = (u, v) => { let c = false; for (let i = 0, j = Rg.length - 1; i < Rg.length; j = i++) { const [a, b] = Rg[i], [p, q] = Rg[j]; if ((b > v) !== (q > v) && u < (p - a) * (v - b) / (q - b) + a) c = !c; } return c; };
    for (let i = 0; i < 9; i++) {
      const u = u0 + (u1 - u0) * ((i * 0.381 + hash * 0.07) % 1), v = v0 + (v1 - v0) * ((i * 0.618 + hash * 0.031) % 1), w = 1.6 + ((i * 3) % 4) * 0.7, d = 1.3 + ((i * 5) % 3) * 0.6, h = 0.9 + (i % 3) * 0.5;
      if ([[w, d], [-w, d], [w, -d], [-w, -d]].every(([a, b]) => inPoly(u + a, v + b))) Bg.add(i % 3 ? PLANT : '#aeb0ad', box(u - w, u + w, flatY, flatY + h, v - d, v + d));
    }
    Bg.flush();
    return { F, g };
  }

  // ---------------------------------------------------------------- CEMEX: what stands on Zambrano's south arcade
  function cemexFront({ F }) {
    const Bg = bag(F), v = -32.2 - 7; // the arcade's back wall is 7 m in from the wall line
    // Monument to Change (Peter Wegner, 2011; artist's site peterwegner.com/installations/mtc): 108 x 384 in, 2048 flap modules in a recessed
    // black steel frame, dark timber around it. It keeps changing; this holds one moment from his photo mtc-2: hard-edged red, blue and amber fields
    // with stray flaps. 128 x 16 is 2048 and matches the 1:2 module of the close-up mtc-3 (the grid itself is inferred).
    const u0 = -96.5, u1 = u0 + 9.75, y0 = 0.95, y1 = y0 + 2.74, cols = 128, rows = 16, front = v + 0.46, TOP = 4.85, TIMBER = '#4a2f1d', BLACK = '#14110e';
    // layers 10+ cm apart: flaps closer than that to the frame get shuffled by separateCoplanar into stepped rows. Timber's back stays clear of the wall, or the glazing shows through it
    Bg.add(TIMBER, box(-98.7, u1 + 0.1, 0, TOP, v + 0.01, v + 0.12));
    Bg.add(BLACK, box(u0 - 0.55, u1 + 0.08, y0 - 0.05, y1 + 0.32, v + 0.05, v + 0.22));
    Bg.add('#5d5349', box(u1 + 0.05, u1 + 0.6, 0, TOP, v + 0.01, v + 0.36)); // the bronze jamb on its east side
    Bg.add('#2f2117', box(u0 - 0.6, u1 + 0.05, y0 - 0.14, y0 - 0.05, v + 0.05, v + 0.36)); // the sill
    Bg.add('#8d8b84', box(u0, u1, y1 + 0.17, y1 + 0.21, v + 0.15, v + 0.34)); // the bar along the top of the recess
    const RED = ['#e8141c', '#d10f1e', '#f12c22', '#c20d24'], BLUE = ['#1450cb', '#0e41b5', '#1b5fdc', '#0b3aa6'];
    const AMBER = ['#ec5a12', '#f0741a', '#f3871c', '#f6a220', '#f8b226', '#f7a31f', '#f9c52c', '#f7ae24', '#f9c52c', '#f8b226', '#ffdf34', '#f6a220', '#ffdf34', '#ffe83a', '#f8c228', '#ffdf34'];
    const STRAY = ['#fbf3df', '#fbd62a', '#35b6d6', '#e2196d', '#f29ab8', '#ef6c14', '#f6d9b4', '#f6d9b4'], SEAM = ['#e2196d', '#b5157a', '#f29ab8', '#fbf3df', '#7a2aa8'];
    const redEnd = Math.round(cols * 0.23), blueEnd = Math.round(cols * 0.53);
    const hash = (i, j, s) => { const n = Math.sin(i * 12.9898 + j * 78.233 + s * 37.719) * 43758.5453; return n - Math.floor(n); };
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const r = hash(i, j, 0), s = hash(i, j, 1), band = rows - 1 - j;
      let col = i < redEnd ? RED[r * 4 | 0] : i < blueEnd ? BLUE[r * 4 | 0] : r < 0.2 ? AMBER[Math.min(rows - 1, band + 1)] : AMBER[band];
      if (i >= blueEnd - 2 && i < blueEnd && s < 0.45) col = SEAM[r * SEAM.length | 0]; // the flaps turning along the blue and amber seam
      else if (s > (i < blueEnd ? 0.975 : 0.955)) col = STRAY[r * STRAY.length | 0];
      const du = (u1 - u0) / cols, dy = (y1 - y0) / rows, a = u0 + du * i, b = a + du * 0.87, p = y0 + dy * j + dy * 0.2, q = p + dy * 0.72; // dark gaps, deepest under each flap (mtc-3)
      Bg.add(col, quadG([a, p, front], [b, p, front], [b, q, front], [a, q, front]));
    }
    // the low black rail in front of it, dark timber wainscot along the wall, then the auditorium doors
    for (let u = u0; u <= u1 + 0.01; u += 2.45) Bg.add(STEEL, box(u - 0.03, u + 0.03, 0, 0.85, v + 1.14, v + 1.2));
    Bg.add(STEEL, box(u0, u1, 0.8, 0.85, v + 1.14, v + 1.2));
    Bg.add('#4a2f1d', box(u1 + 0.3, -64, 0, 1.1, v + 0.01, v + 0.13));
    for (const u of [-85.2, -78.4, -71.6]) { Bg.add(BRONZE, box(u, u + 3.2, 0, 3.2, v + 0.02, v + 0.14)); Bg.add('#566876', box(u + 0.12, u + 1.54, 0.05, 3.08, v + 0.1, v + 0.17)); Bg.add('#566876', box(u + 1.66, u + 3.08, 0.05, 3.08, v + 0.1, v + 0.17)); }
    Bg.flush();
  }

  // Bass: the great window on each end, the deep top loggia of the Architect magazine photo, the skylight down its middle.
  function bassDetail({ F }) {
    const Bg = bag(F);
    const ends = [[[-19.8, -80.2], [2.1, -80.2]], [[2.1, -30.8], [-19.8, -30.8]]];
    for (const [a, b] of ends) {
      const e = edge(a, b), t0 = e.L / 2 - 5.9, t1 = e.L / 2 + 5.9, y0 = 4.6, y1 = 15.7, N = 6, M = 9;
      Bg.add(WALL, e.bx(t0 - 0.3, t1 + 0.3, -0.26, 0, y0 - 0.25, y0));
      Bg.add(WALL, e.bx(t0 - 0.3, t1 + 0.3, -0.26, 0, y1, y1 + 0.28));
      Bg.add(WALL, e.bx(t0 - 0.3, t0, -0.26, 0, y0, y1)); Bg.add(WALL, e.bx(t1, t1 + 0.3, -0.26, 0, y0, y1));
      const fxB = FX({ type: 'punched', w: 1.74, h: 1.1, sp: 1.95, sill: 0.1, fh: 1.3, glass: GLASS, trim: BRONZE }); fxB.F[2] = 1.08; fxB.G[0] = 0.11;
      faceK(F, e.E(t0, -0.12), e.E(t1, -0.12), y0, y1 + 0.3, WALL, fxB, y0 - 1.3);
      for (let y = y0 + 3.7; y < y1 - 1; y += 3.7) Bg.add(BRONZE, e.bx(t0, t1, -0.34, -0.1, y - 0.08, y + 0.08)); // the floor lines
    }
    // the atrium skylight: a saw-tooth strip on the deck (bora.co 03 from inside, aerial from above)
    const y = 19.75 + 3.15 - 1.7;
    for (let v = -72; v < -40; v += 4) {
      Bg.add('#dbe6ea', triGeo(quadT([-11.5, y + 0.05, v], [-6.5, y + 0.05, v], [-6.5, y + 1.3, v + 2.4], [-11.5, y + 1.3, v + 2.4]), 1));
      Bg.add('#d6d4cc', box(-11.5, -6.5, y, y + 1.3, v + 2.4, v + 2.75));
    }
    Bg.flush();
  }

  // ---------------------------------------------------------------- the Arbuckle drum and its canopy
  function arbuckle() {
    begin('kmcArbuckle');
    const [cu, cv, r] = DRUM, g = heightAt(...kmcXY(cu, cv)) + 0.02, F = { ...frame(OX, OZ, DEG, g), ch: chunk(...kmcXY(cu, cv)) }, Bg = bag(F), N = 32;
    const P = (i, q = r) => { const a = i / N * Math.PI * 2; return [cu + Math.cos(a) * q, cv + Math.sin(a) * q]; };
    const y1 = 3.9, y2 = 4.5, y3 = 7.4, y4 = 8.1, y5 = 11;
    const fxL = FX({ type: 'none', w: 0.6, h: 1, sp: 1.2, sill: 1, fh: 4.3, ground: 'glass', glass: GLASS, trim: BRONZE });
    const fxU = FX({ type: 'none', w: 0.6, h: 1, sp: 1.2, sill: 1, fh: 3.35, ground: 'glass', glass: '#3f4d58', trim: BRONZE });
    const ang = (i) => i / N * Math.PI * 2;
    for (let i = 0; i < N; i++) {
      const a = P(i), b = P(i + 1), a2 = P(i, r + 0.7), b2 = P(i + 1, r + 0.7), a3 = P(i, r + 0.18), b3 = P(i + 1, r + 0.18);
      // glass, spandrels, parapet
      if (a[1] < -29 && b[1] < -29) continue; // the side joined to the Munger wing
      faceK(F, a, b, -2, y1, WALL, fxL, 0);
      face(F, a, b, y1, y2, WALL); faceK(F, a, b, y2, y3, WALL, fxU, y2);
      face(F, a3, b3, y3, y4, WALL_LOW);
      face(F, a, b, y4, y5, WALL);
      // grey metal shelf between the floors, cap on the parapet (bora.co 09)
      Bg.add(GREY, quadG([a2[0], y1 + 0.3, a2[1]], [b2[0], y1 + 0.3, b2[1]], [b[0], y1 + 0.3, b[1]], [a[0], y1 + 0.3, a[1]], 1));
      Bg.add(WOOD, quadG([a2[0], y1 + 0.02, a2[1]], [b2[0], y1 + 0.02, b2[1]], [b[0], y1 + 0.02, b[1]], [a[0], y1 + 0.02, a[1]], -1));
      face(F, a2, b2, y1, y1 + 0.3, '#55585a');
      const c = P(i, r - 0.5), d = P(i + 1, r - 0.5);
      Bg.add('#ecdfc4', quadG([a[0], y5, a[1]], [b[0], y5, b[1]], [d[0], y5, d[1]], [c[0], y5, c[1]], 1));
      face(F, d, c, 9.3, y5, '#d9d4c8');
    }
    // buff piers round the drum
    for (let i = 0; i < 12; i++) {
      const a = (i + 0.5) / 12 * Math.PI * 2, u = cu + Math.cos(a) * (r + 0.05), v = cv + Math.sin(a) * (r + 0.05);
      if (v < -29) continue;
      const pr = new THREE.BoxGeometry(1.5, y4 + 2, 0.7).rotateY(-a + Math.PI / 2).translate(u, (y4 - 2) / 2, v);
      Bg.add(WALL, pr);
    }
    cap(F.ch, [Array.from({ length: N }, (_, i) => kmcXY(...P(i, r - 0.5)))], g + 9.3, col3('#d4d2ca'));
    for (let k = -4; k <= 4; k++) { // PV rows on the flat roof (aerial)
      const v = cv + k * 2.5, half = Math.sqrt(Math.max(0, (r - 1.8) ** 2 - (k * 2.5) ** 2));
      if (half < 2) continue;
      Bg.add(PV, triGeo(quadT([cu - half, 9.7, v - 0.8], [cu + half, 9.7, v - 0.8], [cu + half, 10.3, v + 0.8], [cu - half, 10.3, v + 0.8]), 1));
    }
    // the canopy: timber slats on steel beams and paired black posts, round three sides of the drum
    const bar = (u0, u1, v0, v1, slatsAlongV) => {
      const H = 5.25, Lu = u1 - u0, Lv = v1 - v0, long = Lu > Lv, len = long ? Lu : Lv, n = Math.max(1, Math.round(len / 7.2)), step = len / n;
      const B = (a0, a1, w0, w1, y0, y1) => long ? box(a0, a1, y0, y1, w0, w1) : box(w0, w1, y0, y1, a0, a1);
      const a0 = long ? u0 : v0, w0 = long ? v0 : u0, w1 = long ? v1 : u1;
      for (let i = 0; i <= n; i++) {
        const a = a0 + i * step;
        for (const w of [w0 + 0.5, w1 - 0.5]) for (const s of [-0.34, 0.34]) { const q = s > 0 ? 0.08 : -0.08; Bg.add(STEEL, B(a + s - 0.03, a + s + 0.03, w - 0.14, w + 0.14, 0, H)); Bg.add(GREY, B(a + q - 0.26, a + q + 0.26, w - 0.05, w + 0.05, H - 1.9, H - 1.7)); }
        Bg.add(GREY, B(a - 0.09, a + 0.09, w0, w1, H, H + 0.34)); // the cross beams
      }
      for (const w of [w0, w1]) Bg.add(GREY, B(a0, a0 + len, w - 0.06, w + 0.06, H, H + 0.42)); // the grey fascia
      for (const w of [w0 + 0.5, w1 - 0.5]) Bg.add(STEEL, B(a0, a0 + len, w - 0.1, w + 0.1, H - 0.02, H + 0.2));
      for (let a = a0 + 0.18; a < a0 + len; a += 0.34) { // slats across the bay, top and bottom faces only
        const p = long ? [[a, H + 0.3, w0], [a + 0.24, H + 0.3, w0], [a + 0.24, H + 0.3, w1], [a, H + 0.3, w1]] : [[w0, H + 0.3, a], [w1, H + 0.3, a], [w1, H + 0.3, a + 0.24], [w0, H + 0.3, a + 0.24]];
        Bg.add(WOOD, quadG(...p, 1));
      }
    };
    bar(-61.5, -24.5, -3, 8); bar(-61.5, -56.7, -25, -3); bar(-29.7, -24.5, -25, -3);
    // cafe tables under the south bar
    for (const [u, v] of [[-57, 1], [-52, 3.5], [-47, 1], [-42, 3.5], [-37, 1], [-32, 3.5], [-28, 0.5], [-59, -8], [-27, -8], [-59, -15], [-27, -15]]) {
      Bg.add(STEEL, cyl(u, v, 0.05, 0.05, 0, 0.72, 5)); Bg.add('#3f3a35', cyl(u, v, 0.48, 0.48, 0.72, 0.76, 8));
      for (const [du, dv] of [[0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8]]) { Bg.add('#6a6157', box(u + du - 0.16, u + du + 0.16, 0, 0.44, v + dv - 0.16, v + dv + 0.16)); }
    }
    Bg.flush();
  }

  // ---------------------------------------------------------------- bridges, stairs, the deck and bench on the green
  function walks() {
    begin('kmcGrounds');
    const g = heightAt(...kmcXY(56.4, 35)) + 0.02, F = { ...frame(OX, OZ, DEG, g), ch: chunk(...kmcXY(56.4, 35)) }, Bg = bag(F);
    // bridges, two levels, square steel-framed (Commons photo, residential-scale photo), between walls set by each slot
    const bridge = (u0, u1, vc, levels, w = 2.6) => { for (const y of levels) {
      Bg.add(GREY, box(u0, u1, y - 0.42, y, vc - w / 2, vc + w / 2));
      Bg.add(STRING, box(u0, u1, y, y + 0.03, vc - w / 2 + 0.03, vc + w / 2 - 0.03));
      const e1 = edge([u0, vc - w / 2], [u1, vc - w / 2]), e2 = edge([u0, vc + w / 2], [u1, vc + w / 2]);
      rail(e1, Bg, 0, u1 - u0, 0.03, y); rail(e2, Bg, 0, u1 - u0, -0.03, y);
    } };
    bridge(53, 59.8, 37, [4.6, 8.6]); // 1968 to Patterson, street slot
    bridge(53.8, 59.5, -42, [4.6, 8.6]); bridge(52.9, 59.4, -4, [4.6, 8.6]); // faculty West to East
    bridge(-97, -91.5, -26.5, [4.8]); // Gunn to Zambrano (bora.co 02)
    // the street stairs up to the slot between 1968 and Patterson (Commons photo)
    const uA = 53.8, uB = 58.8, vTop = 49.4, stepsN = 12, tr = 0.42;
    const top = heightAt(...kmcXY(56.3, vTop)) - g, foot = heightAt(...kmcXY(56.3, vTop + stepsN * tr)) - g, rs = (top - foot) / stepsN;
    for (let i = 0; i < stepsN; i++) Bg.add('#c8c1b2', box(uA, uB, foot - 0.6, top - rs * i, vTop + i * tr, vTop + (i + 1) * tr));
    for (const u of [uA - 0.15, uB + 0.15]) { Bg.add(STEEL, box(u - 0.03, u + 0.03, top + 0.95, top + 1.0, vTop, vTop + 2)); Bg.add('#b5ae9e', box(u - 0.25, u + 0.25, foot - 0.6, top, vTop, vTop + stepsN * tr)); }
    for (const [u, v] of [[52.3, vTop + stepsN * tr + 1.4], [60.3, vTop + stepsN * tr + 1.4]]) { const y = heightAt(...kmcXY(u, v)) - g; Bg.add('#b5ae9e', box(u - 0.28, u + 0.28, y, y + 0.9, v - 0.28, v + 0.28)); }
    // the timber deck on the green, the curved bench round young trees (Architect magazine)
    const gD = heightAt(...kmcXY(-78, 12)) - g, [d0, d1, d2, d3] = DECK;
    Bg.add('#ad8a60', box(d0, d1, gD - 0.3, gD + 0.14, d2, d3));
    for (let u = d0 + 0.3; u < d1; u += 0.5) Bg.add('#8d6d4a', quadG([u, gD + 0.15, d2], [u + 0.04, gD + 0.15, d2], [u + 0.04, gD + 0.15, d3], [u, gD + 0.15, d3], 1));
    const arc = (cu, cv, r, a0, a1, n) => { const y = heightAt(...kmcXY(cu, cv)) - g; for (let i = 0; i < n; i++) {
      const a = a0 + (a1 - a0) * i / n, b = a0 + (a1 - a0) * (i + 1) / n, Q = (t, q) => [cu + Math.cos(t) * q, cv + Math.sin(t) * q], A0 = Q(a, r - 0.35), A1 = Q(a, r + 0.35), B0 = Q(b, r - 0.35), B1 = Q(b, r + 0.35);
      Bg.add('#a97f53', quadG([A0[0], y + 0.46, A0[1]], [B0[0], y + 0.46, B0[1]], [B1[0], y + 0.46, B1[1]], [A1[0], y + 0.46, A1[1]], 1));
      Bg.add('#7f5e3c', quadG([A1[0], y - 0.1, A1[1]], [B1[0], y - 0.1, B1[1]], [B1[0], y + 0.46, B1[1]], [A1[0], y + 0.46, A1[1]]));
      Bg.add('#7f5e3c', quadG([A0[0], y - 0.1, A0[1]], [B0[0], y - 0.1, B0[1]], [B0[0], y + 0.46, B0[1]], [A0[0], y + 0.46, A0[1]]));
    } };
    arc(-46, 26, 11, Math.PI * 1.2, Math.PI * 1.8, 14);
    // clipped hedges: round the court's lawn outside its ring walk (aerial), either side of the street stairs (Commons photo)
    const HEDGE = '#4e6f38', hedgeArc = (cu, cv, r, a0, a1, n) => { const y = heightAt(...kmcXY(cu, cv)) - g; for (let i = 0; i < n; i++) {
      const a = a0 + (a1 - a0) * i / n, b = a0 + (a1 - a0) * (i + 1) / n, Q = (t, q) => [cu + Math.cos(t) * q, cv + Math.sin(t) * q], A0 = Q(a, r - 0.6), A1 = Q(a, r + 0.6), B0 = Q(b, r - 0.6), B1 = Q(b, r + 0.6), h = y + 0.85;
      Bg.add(HEDGE, quadG([A0[0], h, A0[1]], [B0[0], h, B0[1]], [B1[0], h, B1[1]], [A1[0], h, A1[1]], 1), quadG([A1[0], y - 0.2, A1[1]], [B1[0], y - 0.2, B1[1]], [B1[0], h, B1[1]], [A1[0], h, A1[1]]), quadG([A0[0], y - 0.2, A0[1]], [B0[0], y - 0.2, B0[1]], [B0[0], h, B0[1]], [A0[0], h, A0[1]]));
    } };
    for (let k = 0; k < 4; k++) hedgeArc(COURT[0], COURT[1], 12.2, k * Math.PI / 2 + 0.28, (k + 1) * Math.PI / 2 - 0.28, 6);
    for (const [a, b] of [[38, 50.6], [62.2, 74.8], [-36, -14.2], [-4.3, 8]]) { const v = 50.6, y = heightAt(...kmcXY((a + b) / 2, v + 0.6)) - g; Bg.add(HEDGE, box(a, b, y - 0.3, y + 0.8, v, v + 1.2)); }
    Bg.flush();
  }

  const stats = {};
  for (const [name, S] of Object.entries(BUILDINGS)) {
    stats[name] = buildBar('kmc_' + name, S);
    if (name === 'zambrano') cemexFront(stats[name]);
    if (name === 'bass') bassDetail(stats[name]);
  }
  arbuckle();
  walks();
}
