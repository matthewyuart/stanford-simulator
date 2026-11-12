// Hand-modelled campus landmarks outside the Main Quad (Green Library, White Plaza, Old Union, Clock Tower,
// Engineering Quad, Cantor, Bing, ...). Same protocol as landmarks-quad.js. Massing is measured from the USGS
// 2020 LiDAR returns (rotated DSM per building) and cross-checked against photos; notes in data/styles/campus-refs.md.
//
// Everything is pushed into the shared building chunks (ctx.chunk + ctx.tri): walls get the facade shader's
// windows, and hand geometry (columns, piers, domes, canopies) is flat vertex colour in the same material, so the
// whole module adds no draw calls and no materials.
// The Row: former fraternity/sorority and co-op houses on Mayfield Ave, Campus Drive East and Santa Ynez St.
const ROW_IDS = ['w232805742', 'w232805738', 'w232805692', 'w232805721', 'w232805739', 'w232805745', 'w232805715', 'w232669469', 'w232667867', 'w232805655', 'w232668769', 'w232668765',
  'w182436550', 'w232668809', 'w232668816', 'w232669506', 'w182436553', 'w182436546', 'w182436548', 'w182436551', 'w232668702', 'w182436549', 'w182436547', 'w232668053',
  'w232805661', 'w232805731', 'w232805666', 'w232668058', 'w26250737', 'w26250739', 'w161005361', 'w161005360', 'w161005359', 'w232805673', 'w232805702', 'w232805737',
  'w232805703', 'w232667860', 'w232805728', 'w182436545',
  'w182436558', 'w232668635', 'w232667856', 'w232805707', 'w232805667', 'w232805730', 'w1169137068']; // Neptune, Pluto, 576 Alvarado, Jerry, EBF, Narnia, Kappa Alpha
import ROW_SPEC from './row-presets.js';
import { rowHouseBuilder } from './row-houses.js';
import { pngGarden } from './png-garden.js';
import { arrillagaGyms } from './arrillaga-gyms.js';
import { greenBuilders } from './green-library.js';
import { knightCenter } from './knight-center.js';
import { sunkenCourts } from './sunken-courts.js';
import { greenEarth } from './green-earth.js';
import { dormBuilders } from './dorms.js';
import { ovalHedges } from './oval-garden.js';
import { santaTeresa } from './santa-teresa.js';
import { fountainParts } from './fountains.js';
import { addFountain } from './water.js';
import FOUNTAINS from './fountain-presets.js';
import { worldEdge } from './world-edge.js';
const OFF = typeof location !== 'undefined' && /[?&]nocampus\b/.test(location.search); // ?nocampus: A/B benchmarking
export const replaces = OFF ? [] : [
  'w232805680', 'w232805660', // Green Library: Bing Wing, East Wing
  'w232805662', // Coupa Café kiosk at Green Library (coupaGreen)
  'w30775809', 'w26252222', 'w232805686', 'w232805683', // Old Union, Tresidder, Bookstore, Clock Tower pergola
  'w232805722', 'w232805663', 'w232805684', // Memorial Auditorium, Cubberley (now GSE's ANKO building), Barnum (mapped with additions since demolished)
  'w81794792', 'w81794794', 'w232841885', 'w232841933', 'w81794793', // Huang, Spilker, Gates, Packard, Y2E2
  'w1434557267', 'w232841892', // CoDa, Hewlett Teaching Center
  'w545210038', // Traitel Building (traitel)
  'w205182889', 'r12236339', 'w158630340', // Bing Concert Hall, Cantor Arts Center, Clark Center
  'w232841906', 'w232841915', 'w232841954', // Encina Hall west, centre, east
  // second wave
  'w232805685', 'w232805717', 'w232805735', 'w333374283', 'r3126352', // Lathrop, Littlefield, Law, Arrillaga Dining, FloMo
  'w343020505', 'w343020506', 'w343020507', 'w182440069', 'w30775908', 'w182440070', 'w30775913', 'w182440071', 'w31711622', // Wilbur houses + dining
  'r22862', 'w232805733', 'w518906031', // Stern, Roble, Windhover
  'w232715624', 'w232715623', 'w232715625', 'w26249523', // EAST (Treat), Murray, Yost, Mirrielees
  'w518906030', 'w917710378', 'w1040629368', 'w1040231570', 'w1040629369', 'w1040629366', 'w1040629365', 'w1040377400', 'w1040629367', 'w1040629370', // Lagunita Court
  'w160447376', 'w232805657', 'w232805713', 'w232805704', 'w232805719', 'w565268627', 'w26291934', 'w232841935', // Toyon, Branner, Kimball, Lantana, Castaño, Ng, Crothers, Crothers Memorial (dorms.js)
  'w307364465', 'w86355804', // Shriram, Allen
  'w232841956', // Green Earth Sciences (green-earth.js)
  'r12460152', // Braun Music Center (Lasuen Mall passes through it; braun() below)
  'w26249839', 'w26292291', 'w232805665', // Fire Truck House, Product Realization Lab, Dinkelspiel (santa-teresa.js)
  'w255490604', 'w232805668', // AOERC ("Farrillaga"), Arrillaga Center for Sports and Recreation (arrillaga-gyms.js)
  'w131641541', 'w131641542', 'w131641543', 'w131641545', 'w131641546', 'w131641547', 'w131641548', 'w232805699', 'w666427563', // Knight Management Center (knight-center.js)
  ...ROW_IDS,
];

// Night lights the landmarks hang themselves (string lights): [x, ground y, z, radius, reach, intensity], baked into the
// lamp map with the street lamps (stanford.js streetProps -> sky.js bakeNightLights).
export const nightLights = [];

export function build(ctx) {
  if (OFF) return { solids: [] };
  const { THREE, B, heightAt, addBuilding, addSeg, chunk, tri, facadeOf, col3, offsetRing, ccw, hipRect } = ctx;
  const V3 = THREE.Vector3, D2R = Math.PI / 180;
  const byId = new Map(B.map(b => [b.id, b]));
  const stats = {}; let cur = null, tris = 0;

  // ------------------------------------------------------------------ local frames
  // A building frame: u along the building's long axis (deg from +x), v across it, y up from its graded ground g.
  function frame(cx, cz, deg, g) {
    const a = deg * D2R, c = Math.cos(a), s = Math.sin(a);
    const P = (u, v) => [cx + u * c - v * s, cz + u * s + v * c];
    const M = new THREE.Matrix4().makeBasis(new V3(c, 0, s), new V3(0, 1, 0), new V3(-s, 0, c)).setPosition(cx, g, cz);
    return { P, M, g, c, s, ch: chunk(cx, cz), R: (u0, u1, v0, v1) => [P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)] };
  }
  const begin = name => { cur = name; stats[name] = 0; };
  const count = n => { tris += n; if (cur) stats[cur] += n; };

  // ------------------------------------------------------------------ geometry into the chunks
  // col: hex, or [bottomHex, topHex, y0, y1] for a vertical gradient in frame-local y.
  function put(F, geo, col, vertexColours = false) { // vertexColours: use geo's own `color` attribute instead (painted fountain water, the Oval's hedge)
    let g = geo.index ? geo.toNonIndexed() : geo;
    if (!g.attributes.normal) g.computeVertexNormals();
    g.applyMatrix4(F.M);
    const p = g.attributes.position.array, n = g.attributes.normal.array, vc = vertexColours ? g.attributes.color.array : null;
    const grad = Array.isArray(col), c0 = col3(grad ? col[0] : col), c1 = grad ? col3(col[1]) : c0;
    for (let i = 0; i < p.length; i += 3) {
      let c = c0;
      if (vc) c = [vc[i], vc[i + 1], vc[i + 2]];
      else if (grad) { const t = Math.min(1, Math.max(0, (p[i + 1] - F.g - col[2]) / (col[3] - col[2]))); c = [0, 1, 2].map(k => c0[k] + (c1[k] - c0[k]) * t); }
      tri(F.ch, [[[p[i], p[i + 1], p[i + 2]]]], [n[i], n[i + 1], n[i + 2]], c);
    }
    count(p.length / 9);
  }
  // Boxes and cylinders in frame coordinates (u, y, v).
  const box = (u0, u1, y0, y1, v0, v1) => new THREE.BoxGeometry(u1 - u0, y1 - y0, v1 - v0).translate((u0 + u1) / 2, (y0 + y1) / 2, (v0 + v1) / 2);
  const cyl = (u, v, r0, r1, y0, y1, seg = 10, open = false) => new THREE.CylinderGeometry(r1, r0, y1 - y0, seg, 1, open).translate(u, (y0 + y1) / 2, v);
  const merge = gs => ctx.mergeGeometries(gs.map(g => (g.index ? g.toNonIndexed() : g)).map(g => { for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); return g; }));
  const putAll = (F, gs, col) => { if (gs.length) put(F, merge(gs), col); };
  // Bulbs and lantern panes that light up at night, in the shared chunks: the facade shader's lit-window path (storefront
  // glass all over the face). Its window seed is floor(u / sp) + the wall colour + the normal's compass bin; u = 133 (bay 33),
  // a black wall colour and this fixed near-vertical normal (bin -3) make the seed exactly 0, so every bulb comes on with
  // the first windows at dusk, in the warm end of the window colours. `hex` is the glass colour by day.
  const GLOW_N = [-0.12, 0.9927, -0.01];
  function putGlow(F, gs, hex) {
    if (!gs.length) return;
    const g = merge(gs).applyMatrix4(F.M), p = g.attributes.position.array, fx = { trim: [0, 0, 0], glass: col3(hex), F: [0, 1, 1, 4], G: [0, 10, 0, 0], D: [2, 0] };
    for (let i = 0; i < p.length; i += 3) tri(F.ch, [[[p[i], p[i + 1], p[i + 2]], [133, 2]]], GLOW_N, [0, 0, 0], [0, 0, 10, 1e5], fx);
    count(p.length / 9);
  }

  // A facade style for the shader: window type/size/spacing, floor height, ground-floor mode.
  const FX = ({ type = 'punched', w = 1.2, h = 2, sp = 3, sill = 1, fh = 4, ground = 'same', glass = '#4d5a72', trim = '#efe3c8', cornice = 0, arcade = null }) =>
    facadeOf({ win: { type, w, h, sp, sill }, floorH: fh, floors: null, arcade, ground, cornice: cornice ? { h: cornice } : null, trim, glass }, fh);
  // One flat wall face from a to b (frame u,v) with shader windows; v counts from frame height gv. The lit side
  // (normal) is to the left walking a -> b on a map with +v down: (du, dv) -> (dv, -du).
  function face(F, a, b, y0, y1, col, fx = null, gv = y0) {
    const A = F.P(...a), Bp = F.P(...b), L = Math.hypot(Bp[0] - A[0], Bp[1] - A[1]); if (L < 0.01) return;
    const n = [(Bp[1] - A[1]) / L, 0, -(Bp[0] - A[0]) / L];
    const Y0 = F.g + y0, Y1 = F.g + y1, v0 = y0 - gv, v1 = y1 - gv, c = col3(col);
    if (!fx) { tri(F.ch, [[[A[0], Y0, A[1]]], [[Bp[0], Y0, Bp[1]]], [[Bp[0], Y1, Bp[1]]], [[A[0], Y0, A[1]]], [[Bp[0], Y1, Bp[1]]], [[A[0], Y1, A[1]]]], n, c); count(2); return; }
    const sp = fx.F[3], k = Math.max(0, Math.floor((L - 1.0) / sp)), o = (L - k * sp) / 2;
    const e = k >= 1 ? fx : { ...fx, F: [0, 0, 0, sp], D: [fx.D[0] === 1 ? 0 : fx.D[0], fx.D[1]] };
    tri(F.ch, [[[A[0], Y0, A[1]], [-o, v0]], [[Bp[0], Y0, Bp[1]], [L - o, v0]], [[Bp[0], Y1, Bp[1]], [L - o, v1]],
      [[A[0], Y0, A[1]], [-o, v0]], [[Bp[0], Y1, Bp[1]], [L - o, v1]], [[A[0], Y1, A[1]], [-o, v1]]], n, c, [0, 0, v1, k * sp], e);
    count(2);
  }
  // Collision for a frame-local rectangle (or a segment list).
  const solid = (F, u0, u1, v0, v1) => { const r = F.R(u0, u1, v0, v1); for (let i = 0; i < 4; i++) addSeg(...r[i], ...r[(i + 1) % 4]); };
  const post = (F, u, v, r) => { const p = F.P(u, v); addSeg(p[0], p[1], p[0], p[1], r); };
  // Building style for addBuilding.
  const style = (o) => ({ roofShape: 'hip', eave: 0.7, base: null, cornice: null, ground: 'same', arcade: null, floors: null, floorH: 4, trim: '#efe3c8', glass: '#4d5a72', ...o });
  // Hand massing block (walls with collision, hip/flat/no roof): addBuilding on a frame rectangle.
  const block = (F, u0, u1, v0, v1, h, S, roof = { hip: 3 }, y0 = 0) =>
    addBuilding([F.R(u0, u1, v0, v1)], h - y0, S, { ground: F.g + y0, base: y0 > 0 ? F.g + y0 : null, roof });
  const hip = (F, u0, u1, v0, v1, y, rise, col, eave = 0.6, gable = false) => { hipRect(F.ch, offsetRing(ccw(F.R(u0, u1, v0, v1)), eave, 1), F.g + y, rise, col3(col), gable); count(6); };
  // Regular-polygon ring in world coords (for drums and rotundas).
  const gy = (F, u, v) => heightAt(...F.P(u, v)) - F.g; // terrain height in frame-local y
  // Lowest terrain under a round rim (so basins on slopes never float): frame-local y.
  const minH = (x, z, r) => Math.min(heightAt(x, z), ...Array.from({ length: 12 }, (_, i) => heightAt(x + Math.cos(i * Math.PI / 6) * r, z + Math.sin(i * Math.PI / 6) * r)));
  const ngon = (F, u, v, r, n, rot = 0) => Array.from({ length: n }, (_, i) => { const a = rot + i / n * Math.PI * 2; return F.P(u + Math.cos(a) * r, v + Math.sin(a) * r); });
  // Clip a world ring to the half-plane u <= umax of frame F (Sutherland-Hodgman).
  function clipU(F, ring, umax) {
    const U = p => (p[0] - F.M.elements[12]) * F.c + (p[1] - F.M.elements[14]) * F.s, out = [];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length], ua = U(a), ub = U(b);
      if (ua <= umax) out.push(a);
      if ((ua <= umax) !== (ub <= umax)) { const t = (umax - ua) / (ub - ua); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    }
    return out;
  }
  const W0 = frame(0, 0, 0, 0); // world frame: frame coords are world x, y, z
  // Raw triangles [[x,y,z] x3, ...] -> flat-shaded geometry.
  // dir: +1 forces upward normals (roofs), -1 downward (ceilings), 0 keeps the winding's.
  const triGeo = (ts, dir = 0) => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(ts.flat(2), 3)); g.computeVertexNormals();
    if (dir) { const n = g.attributes.normal.array; for (let i = 0; i < n.length; i += 3) if (n[i + 1] * dir < 0) { n[i] *= -1; n[i + 1] *= -1; n[i + 2] *= -1; } }
    return g;
  };
  const WF = (x, z) => ({ ...W0, ch: chunk(x, z) }); // world frame whose geometry goes into the chunk at (x, z)
  const quadT = (a, b, c, d) => [[a, b, c], [a, c, d]];
  // Matrix placing 2D-built geometry (x along t, y up, z outward = t x up) at frame point o.
  const local = (o, t) => { const L = Math.hypot(t[0], t[1]), tx = t[0] / L, tz = t[1] / L; return new THREE.Matrix4().makeBasis(new V3(tx, 0, tz), new V3(0, 1, 0), new V3(-tz, 0, tx)).setPosition(o[0], o[2] ?? 0, o[1]); };
  // Round-arched arcade along a -> b (frame u,v); the open side is t x up (to the right walking a -> b, seen from
  // above with +v down). Piers, arch spandrels with a soffit, a lean-to tile roof back to the wall, a ceiling.
  function arcade(F, a, b, { depth = 3.2, h = 4.6, span = 3.6, spring = 2.6, pw = 0.7, wall = '#e6d5ae', trim = null, roof = '#b4573a', rise = 1.0, collide = true, y = 0, thick = 0.45, fill = false } = {}) { // thick: depth of the arch reveal; fill: wall over the piers, so no gap shows between the arches
    const t = [b[0] - a[0], b[1] - a[1]], L = Math.hypot(...t), n = Math.max(1, Math.round(L / span)), sp = L / n;
    const tz = t[1] / L, tx = t[0] / L, out = [-tz, tx];
    const front = [a[0] + out[0] * depth, a[1] + out[1] * depth], M = local([front[0], front[1], y], t);
    const gs = [], r = Math.min((sp - pw) / 2, h - spring - 0.3), seg = 8;
    for (let i = 0; i < n; i++) {
      const x0 = i * sp + pw / 2, x1 = (i + 1) * sp - pw / 2, w = x1 - x0, sh = new THREE.Shape();
      sh.moveTo(x0, h); sh.lineTo(x0, spring);
      for (let k = 1; k < seg; k++) { const th = Math.PI - k / seg * Math.PI; sh.lineTo(x0 + w / 2 + Math.cos(th) * w / 2, spring + Math.sin(th) * r); }
      sh.lineTo(x1, spring); sh.lineTo(x1, h); sh.closePath();
      const f = new THREE.ShapeGeometry(sh); gs.push(f, f.clone().translate(0, 0, -thick));
      const ts = [];
      for (let k = 0; k < seg; k++) {
        const p = j => { const th = Math.PI - j / seg * Math.PI; return [x0 + w / 2 + Math.cos(th) * w / 2, spring + Math.sin(th) * r]; };
        const [p0, p1] = [p(k), p(k + 1)];
        ts.push(...quadT([p0[0], p0[1], 0], [p1[0], p1[1], 0], [p1[0], p1[1], -thick], [p0[0], p0[1], -thick]));
      }
      gs.push(triGeo(ts));
    }
    for (let i = 0; i <= n; i++) gs.push(box(i * sp - pw / 2, i * sp + pw / 2, 0, fill ? h : spring, -thick - 0.1, 0.1));
    for (const g of gs) g.applyMatrix4(M);
    putAll(F, gs, wall);
    if (trim) { const tg = [box(-0.2, L + 0.2, h - 0.35, h, -0.05, 0.12).applyMatrix4(M)]; putAll(F, tg, trim); }
    // lean-to roof from the wall (higher) down to the front, plus a ceiling under it
    const P3 = (p, yy, d) => [p[0] + out[0] * d, y + yy, p[1] + out[1] * d];
    put(F, triGeo([...quadT(P3(a, h + rise, -0.2), P3(b, h + rise, -0.2), P3(b, h, depth + 0.5), P3(a, h, depth + 0.5))], 1), roof);
    put(F, triGeo([...quadT(P3(a, h - 0.4, 0), P3(a, h - 0.4, depth - 0.4), P3(b, h - 0.4, depth - 0.4), P3(b, h - 0.4, 0))], -1), '#cdbd9c');
    if (collide) for (let i = 0; i <= n; i++) { const p = [front[0] + tx * i * sp - out[0] * 0.2, front[1] + tz * i * sp - out[1] * 0.2]; post(F, p[0], p[1], 0.4); }
  }
  // Gable roof over a frame rectangle, ridge along u; stucco gable triangles at both ends.
  function gable(F, u0, u1, v0, v1, y, rise, roof, wallCol, ov = 0.7) {
    const vm = (v0 + v1) / 2;
    put(F, triGeo([...quadT([u0 - ov, y - 0.3, v0 - ov], [u1 + ov, y - 0.3, v0 - ov], [u1 + ov, y + rise, vm], [u0 - ov, y + rise, vm]),
      ...quadT([u1 + ov, y - 0.3, v1 + ov], [u0 - ov, y - 0.3, v1 + ov], [u0 - ov, y + rise, vm], [u1 + ov, y + rise, vm])], 1), roof);
    const k = rise * (vm - v0) / (vm - v0 + ov) - 0.05;
    put(F, triGeo([[[u0, y, v0], [u0, y, v1], [u0, y + k, vm]], [[u1, y, v1], [u1, y, v0], [u1, y + k, vm]]]), wallCol);
  }
  // Low hipped roof over any footprint: an eave ring sloping up to an inset ring, flat on top.
  function lowRoof(ch, ring, y, inset, rise, col, eave = 0.8, fascia = null) {
    const o = ccw(ring), eo = offsetRing(o, eave, 1), inn = offsetRing(o, inset, -1), c = col3(col), ts = [];
    for (let i = 0; i < o.length; i++) {
      const j = (i + 1) % o.length;
      ts.push(...quadT([eo[i][0], y, eo[i][1]], [eo[j][0], y, eo[j][1]], [inn[j][0], y + rise, inn[j][1]], [inn[i][0], y + rise, inn[i][1]]));
    }
    put({ ...W0, ch }, triGeo(ts, 1), col);
    ctx.cap(ch, [inn], y + rise, c); count(inn.length);
    if (fascia) ctx.walls(ch, eo, 1, y - 0.5, y, y, col3(fascia));
  }

  // ================================================================== Green Library: Bing Wing and East Wing, in green-library.js
  // (the forecourt fountain on the pavilion axis is fountain-presets.js 'green')
  const { greenLibrary, greenEast } = greenBuilders({ THREE, ctx, byId, addBuilding, addSeg, frame, begin, putAll, box, cyl, triGeo, quadT, local, post, solid, style, block, gy });

  // ================================================================== White Plaza
  // Old Union (1915-22): cream stucco and tile. LiDAR: a N-S main bar (eave ~11, ridge ~14), a 17 m east wing
  // ending in a gable on the courtyard, flanked by two square towers (domes to ~19.5 m); one-storey round-arched
  // arcades frame the courtyard, whose tiered fountain sits on the gable's axis.
  function oldUnion() {
    const b = byId.get('w30775809'); if (!b) return;
    begin('oldUnion');
    const F = frame(-2, 258, 14.6, b.g);
    const WALL = '#e7d6ad', TRIM = '#f1e6cc', TILE = '#b4573a', GL = '#3f4658';
    const S = (o = {}) => style({ wall: WALL, roof: TILE, trim: TRIM, glass: GL, win: { type: 'punched', w: 1.2, h: 2.0, sp: 3.3, sill: 1.0 }, floorH: 3.8, base: { h: 0.8, col: '#d6c39a' }, ...o });
    block(F, -28, -16, -35, 2, 11, S(), { hip: 3 });
    block(F, -41, -28, -27, -19, 11, S(), { hip: 2.6 });
    block(F, -41, -16, 0, 14, 10.5, S(), { hip: 2.6 });
    // east wing: gable front with three bays of windows and an arched ground floor
    block(F, -16, 1, -15, -2, 11.5, S({ win: { type: 'punched', w: 1.3, h: 2.1, sp: 3.6, sill: 1.1 }, ground: 'arcade', arcade: { span: 3.6, spring: 2.3 }, floorH: 4.0 }), 'none');
    gable(F, -16, 1, -15, -2, 11.5, 3.4, TILE, WALL, 0.7);
    const vc = -8.5, tg = [], dk = [];
    tg.push(box(1, 1.35, 0, 7.4, vc - 2.3, vc - 1.7), box(1, 1.35, 0, 7.4, vc + 1.7, vc + 2.3), box(1, 1.5, 7.2, 7.8, vc - 2.6, vc + 2.6)); // entrance pilasters + entablature
    tg.push(box(1, 1.9, 4.0, 4.3, vc - 1.6, vc + 1.6), box(1.75, 1.9, 4.3, 5.2, vc - 1.6, vc + 1.6));                                     // balcony + balustrade
    tg.push(box(1, 1.3, 11.2, 11.6, -15.3, -1.7));                                                                                         // cornice line under the gable
    dk.push(new THREE.CircleGeometry(0.6, 14).rotateY(Math.PI / 2).translate(1.05, 13.0, vc));                                             // oculus
    tg.push(new THREE.RingGeometry(0.6, 0.85, 14).rotateY(Math.PI / 2).translate(1.04, 13.0, vc));
    // twin towers at the gable corners: shaft, arched belfry, octagonal drum, tile dome, lantern
    for (const tv of [-15.8, -1.2]) {
      const u = -1.2, h = 2.2;
      block(F, u - h, u + h, tv - h, tv + h, 13.0, S({ win: { type: 'none' } }), 'none');
      block(F, u - h, u + h, tv - h, tv + h, 16.2, S({ base: null, win: { type: 'arched', w: 1.5, h: 2.5, sp: 4.2, sill: 0.3 }, floorH: 3.2 }), 'none', 13.0);
      tg.push(box(u - h - 0.25, u + h + 0.25, 12.8, 13.25, tv - h - 0.25, tv + h + 0.25), box(u - h - 0.3, u + h + 0.3, 16.2, 16.6, tv - h - 0.3, tv + h + 0.3));
      tg.push(new THREE.CylinderGeometry(1.95, 1.95, 1.1, 8).rotateY(Math.PI / 8).translate(u, 17.15, tv), cyl(u, tv, 0.32, 0.28, 19.4, 20.4, 8));
      put(F, new THREE.SphereGeometry(2.0, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.05, 1).translate(u, 17.7, tv), ['#a94f33', '#cf6d47', 17.7, 19.8]);
      put(F, new THREE.SphereGeometry(0.42, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2).translate(u, 20.4, tv), '#b4573a');
    }
    putAll(F, tg, TRIM); putAll(F, dk, '#3a3f4e');
    // courtyard arcades (open toward the fountain)
    const AR = { wall: WALL, trim: TRIM, roof: TILE, depth: 3.4, h: 4.8, span: 3.8, spring: 2.7 };
    arcade(F, [-16, -15], [-16, -32], AR);
    arcade(F, [-16, 16], [-16, -2], AR);
    arcade(F, [14, 16], [-16, 16], AR);
    face(F, [-16, 16.05], [14, 16.05], 0, 4.8, WALL); // back wall of the south arcade (a walk to Tresidder behind it)
    // (the octagonal tiered fountain on the gable axis is fountain-presets.js 'oldUnion')
  }

  // Stanford Clock Tower (1983, Kimball gift; chimes from MemChu's lost steeple), corner of Lasuen and Escondido
  // Malls. LiDAR: ~4 m square, 15.5 m. Buff concrete shaft, glass-walled mechanism room at the foot, clock dials
  // under an open belfry, and an attached pergola of square posts and beams.
  function clockTower() {
    begin('clockTower');
    const x = 118.5, z = 158.4, F = frame(x, z, 14.6, heightAt(x, z)), C = '#d3b177', T = '#dcbd85', gs = [], dk = []; // ochre stucco (GSE 2025 photos), not grey-buff concrete
    gs.push(box(-2.0, 2.0, 0, 0.4, -2.0, 2.0));
    // shaft as corner piers + panels so the belfry stays open
    const H = 14.6, b0 = 11.4, b1 = 13.8, h = 1.8;
    for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) gs.push(box(su > 0 ? h - 0.7 : -h, su > 0 ? h : -h + 0.7, 0.4, H - 0.55, sv > 0 ? h - 0.7 : -h, sv > 0 ? h : -h + 0.7));
    for (const s of [-1, 1]) {
      const p0 = s > 0 ? h - 0.6 : -h, p1 = s > 0 ? h : -h + 0.6;
      gs.push(box(-h + 0.65, h - 0.65, 3.2, b0, p0, p1), box(p0, p1, 3.2, b0, -h + 0.65, h - 0.65)); // solid shaft above the glass room
      gs.push(box(-h + 0.65, h - 0.65, b1, H - 0.55, p0, p1), box(p0, p1, b1, H - 0.55, -h + 0.65, h - 0.65)); // belfry heads
    }
    gs.push(box(-h - 0.18, h + 0.18, H - 0.55, H, -h - 0.18, h + 0.18), box(-h + 0.3, h - 0.3, b0 - 0.1, b0 + 0.1, -h + 0.3, h - 0.3));
    putAll(F, gs, [C, T, 0, H]);
    dk.push(box(-h + 0.55, h - 0.55, 0.4, 3.2, -h + 0.55, h - 0.55), box(-1.0, 1.0, 11.6, 12.9, -1.0, 1.0)); // glass mechanism room, bells in shadow
    putAll(F, dk, '#3d4352');
    const dial = [], hands = [];
    for (const [nu, nv] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ry = Math.atan2(nu, nv), d = h + 0.03;
      dial.push(new THREE.CircleGeometry(0.8, 20).rotateY(ry).translate(nu * d, 9.6, nv * d));
      hands.push(new THREE.RingGeometry(0.72, 0.8, 20).rotateY(ry).translate(nu * (d + 0.01), 9.6, nv * (d + 0.01)),
        new THREE.PlaneGeometry(0.08, 0.58).translate(0, 0.26, 0).rotateZ(-0.6).rotateY(ry).translate(nu * (d + 0.02), 9.6, nv * (d + 0.02)),
        new THREE.PlaneGeometry(0.1, 0.4).translate(0, 0.18, 0).rotateZ(2.2).rotateY(ry).translate(nu * (d + 0.02), 9.6, nv * (d + 0.02)));
    }
    putAll(F, dial, '#efe9dc'); putAll(F, hands, '#2b2b2f');
    solid(F, -h, h, -h, h);
    // pergola (LiDAR ~3.5 m): a 3 m wide walk running south along the tower's east side, a stub to the west
    const pg = [], P = (u0, u1, v0, v1, n, along) => {
      for (let i = 0; i <= n; i++) for (const s of [0, 1]) {
        const u = along === 'v' ? (s ? u1 : u0) : u0 + (u1 - u0) * i / n, v = along === 'v' ? v0 + (v1 - v0) * i / n : (s ? v1 : v0);
        pg.push(cyl(u, v, 0.21, 0.17, 0, 3.1, 8)); post(F, u, v, 0.24); // slim round columns (GSE clock tower photo)
      }
      if (along === 'v') { for (const u of [u0, u1]) pg.push(box(u - 0.2, u + 0.2, 3.1, 3.5, v0 - 0.4, v1 + 0.4)); for (let k = 0; k <= (v1 - v0) / 1.6; k++) pg.push(box(u0 - 0.6, u1 + 0.6, 3.5, 3.72, v0 + k * 1.6 - 0.1, v0 + k * 1.6 + 0.12)); }
      else { for (const v of [v0, v1]) pg.push(box(u0 - 0.4, u1 + 0.4, 3.1, 3.5, v - 0.2, v + 0.2)); for (let k = 0; k <= (u1 - u0) / 1.6; k++) pg.push(box(u0 + k * 1.6 - 0.1, u0 + k * 1.6 + 0.12, 3.5, 3.72, v0 - 0.6, v1 + 0.6)); }
    };
    P(2.3, 4.7, 2.2, 18.6, 5, 'v'); P(-5.0, 1.6, 4.2, 7.4, 2, 'u');
    putAll(F, pg, '#e8d8b4');
  }

  // A canopy band along the footprint edges whose outward normal passes `pick`: slab, fascia, posts, banners.
  function canopy(b, pick, { depth = 3.6, y = 3.9, post: pst = 6.5, col = '#f0ede6', banner = '#8c1515' } = {}) {
    const o = ccw(b.rings[0]), F = { ...W0, ch: chunk(...o[0]), g: b.g }, gs = [], bn = [];
    for (let i = 0; i < o.length; i++) {
      const a = o[i], c = o[(i + 1) % o.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]); if (L < 8) continue;
      const tx = (c[0] - a[0]) / L, tz = (c[1] - a[1]) / L, nx = tz, nz = -tx; if (!pick(nx, nz)) continue;
      const M = new THREE.Matrix4().makeBasis(new V3(tx, 0, tz), new V3(0, 1, 0), new V3(nx, 0, nz)).setPosition(a[0], b.g, a[1]);
      const loc = [box(0, L, y, y + 0.45, 0, depth)];
      const n = Math.max(1, Math.round(L / pst));
      for (let k = 0; k <= n; k++) { const s = Math.min(L - 0.3, Math.max(0.3, k * L / n)); loc.push(box(s - 0.12, s + 0.12, 0, y, depth - 0.45, depth - 0.21)); addSeg(a[0] + tx * s + nx * (depth - 0.33), a[1] + tz * s + nz * (depth - 0.33), a[0] + tx * s + nx * (depth - 0.33), a[1] + tz * s + nz * (depth - 0.33), 0.2);
        if (banner && k % 2 === 1) bn.push(new THREE.PlaneGeometry(0.75, 2.2).translate(s, y - 1.5, depth - 0.15).applyMatrix4(M)); }
      for (const g of loc) gs.push(g.applyMatrix4(M));
    }
    putAll(F, gs, col); if (bn.length) putAll(F, bn, banner);
  }

  // Tresidder Memorial Union (Spencer, Lee & Busse, 1962). Plan: OSM footprint and Esri imagery; LiDAR eave 8.75, ridge ~12.
  // Photos (tresidder.stanford.edu, CAW Architects, Yelp, Commons "Tressider Memorial Union", "Tresidder Memorial Union outside",
  // Stanford Jazz Workshop 2022, Campus Bike Shop; list in data/styles/campus-refs.md): a long bent spine and two wings under shallow
  // tile gables on dark outriggers. An upper storey behind an external gallery (dark steel pickets, ochre posts) oversails the
  // ground floor on folded cream soffits, so the shop glass peaks between concrete piers hung with cardinal banners; mustard
  // plaster between. Outside: a raised terrace behind low ochre walls and a rubble-stone tree circle on the east, and on the west the
  // dining courtyard under string lights, with The Arbor, the student bar: oxblood posts and corrugated panels, a slatted red trellis.
  function tresidder() {
    const b = byId.get('w26252222'); if (!b) return;
    begin('tresidder');
    const G = b.g, E = G + 8.9, RIDGE = G + 12, SLAB = G + 4.2, DECK = G + 4.62, W = WF(-60, 345), NE = 10;
    const MUST = '#c9a557', PLAST = '#d1b271', CONC = '#b3a586', SOFF = '#e7dec9', BROWN = '#7d4a38', STEEL = '#1f2023', TILE = ['#a54f35', '#bd6243', E, RIDGE];
    const GLASS = ['#222d38', '#47586a', G, G + 4], GL2 = ['#26313d', '#4d6074', G + 4.6, G + 8.3], FRAME = '#17181a', CREAM = '#efe6d2', EAVE = '#5d4433', DECKC = '#aaa08f', RED = '#9c2029', STUCCO = '#cda966';
    const bk = new Map(), add = (c, ...g) => { let l = bk.get(c); if (!l) bk.set(c, l = []); l.push(...g); };
    const Q = (c, p, q, r, s, dir = 0) => add(c, triGeo(quadT(p, q, r, s), dir));
    const eM = (a, c, y = 0) => local([a[0], a[1], y], [c[0] - a[0], c[1] - a[1]]), lerp2 = (a, c, f) => [a[0] + (c[0] - a[0]) * f, a[1] + (c[1] - a[1]) * f];
    const plane = (u0, u1, y0, y1, v) => new THREE.PlaneGeometry(u1 - u0, y1 - y0).translate((u0 + u1) / 2, (y0 + y1) / 2, v);
    const dist = (a, c) => Math.hypot(c[0] - a[0], c[1] - a[1]);
    // Outline clockwise on the map from the spine's NW corner, so local +z (see local()) is outward on every edge. Edges: 0 spine west
    // (service yard), 1 north wing north, 2 its west end, 3 its south side on the court, 4-5 spine west side, 6 south end, 7-8 east front, 9 north end.
    const O = [[-59.2, 294.7], [-63.3, 310.2], [-85.6, 304.3], [-92.3, 329.4], [-68.8, 335.6], [-66.5, 368], [-64.8, 388.7], [-42.4, 387.2], [-45.8, 337.5], [-36, 300.7]];
    const inset = d => O.map((_, i) => {
      const line = k => { const a = O[k], c = O[(k + 1) % NE], L = dist(a, c), t = [(c[0] - a[0]) / L, (c[1] - a[1]) / L]; return { p: [a[0] + t[1] * d[k], a[1] - t[0] * d[k]], t }; }; // inward = -(-tz, tx)
      const A = line((i + NE - 1) % NE), C = line(i), den = A.t[0] * C.t[1] - A.t[1] * C.t[0];
      if (Math.abs(den) < 0.02) return C.p;
      const k = ((C.p[0] - A.p[0]) * C.t[1] - (C.p[1] - A.p[1]) * C.t[0]) / den;
      return [A.p[0] + A.t[0] * k, A.p[1] + A.t[1] * k];
    });
    const UPI = [0.4, 0.4, 0.6, 1.2, 2.4, 2.4, 1.2, 2.6, 2.6, 1.2], SL = inset([0, 0, 0, -2.5, 0, 0, 0, 0, 0, 0]), UP = inset(UPI), GR = inset([0.4, 0.4, 0.6, 3.6, 4.6, 4.6, 3.2, 5.8, 5.8, 2.6]);
    const nx = i => (i + 1) % NE, ON = i => [SL, UP, GR, O].map(r => [r[i], r[nx(i)]]);
    // ---- the two storeys
    const core = o => style({ wall: MUST, roof: TILE[1], trim: CREAM, glass: '#2a3540', win: { type: 'none' }, floorH: 4.3, base: null, cornice: null, ...o });
    addBuilding([GR], 4.4, core(), { ground: G, base: G - 1.5, roof: 'none' });
    addBuilding([UP], E - G - 4.4, core({ wall: STUCCO }), { ground: G + 4.4, base: G + 4.3, roof: 'none' });
    // ---- ground floor: piers, banners, glass that peaks into the folded soffit, mustard plaster with doors
    const BAYS = { 3: 'mggg', 4: 'gggg', 6: 'mmm', 7: 'mmgggag', 8: 'mgggm', 9: 'ggm' };
    for (const i of [3, 4, 5, 6, 7, 8, 9]) {
      const [[s0, s1], , [g0, g1]] = ON(i), L = dist(g0, g1), kinds = BAYS[i], M = eM(g0, g1, G);
      if (!kinds) { Q(SOFF, [s1[0], SLAB, s1[1]], [s0[0], SLAB, s0[1]], [g0[0], G + 3.4, g0[1]], [g1[0], G + 3.4, g1[1]], -1); continue; }
      const n = kinds.length, sp = L / n;
      for (let k = 0; k < n; k++) {
        const u0 = k * sp, u1 = u0 + sp, f0 = k / n, f1 = (k + 1) / n, fm = (f0 + f1) / 2, peak = G + (kinds[k] === 'm' ? 3.7 : 4.05), low = G + 3.2;
        const P = (a, c, f, y) => { const p = lerp2(a, c, f); return [p[0], y, p[1]]; };
        const a = P(s0, s1, f0, SLAB), c = P(s0, s1, f1, SLAB), w0 = P(g0, g1, f0, low), wm = P(g0, g1, fm, peak), w1 = P(g0, g1, f1, low);
        add(SOFF, triGeo([[a, w0, wm], [a, wm, c], [c, wm, w1]], -1));
        const gl = [], fr = [];
        if (kinds[k] !== 'm') {
          gl.push(plane(u0 + 0.5, u1 - 0.5, 0, 3.2, 0.12));
          gl.push(triGeo([[[u0 + 0.5, 3.2, 0.12], [u1 - 0.5, 3.2, 0.12], [(u0 + u1) / 2, 4, 0.12]]]));
          for (let j = 1; j < 4; j++) { const u = u0 + 0.5 + (sp - 1) * j / 4; fr.push(box(u - 0.04, u + 0.04, 0, 3.2 + 0.8 * (1 - Math.abs(j / 4 - 0.5) * 2), 0.12, 0.26)); }
          fr.push(box(u0 + 0.5, u1 - 0.5, 2.62, 2.7, 0.12, 0.26), box(u0 + 0.5, u1 - 0.5, 0, 0.1, 0.12, 0.26));
          if (k % 2) fr.push(plane((u0 + u1) / 2 - 1.05, (u0 + u1) / 2 + 1.05, 0, 2.5, 0.28));
        } else {
          fr.push(plane((u0 + u1) / 2 - 1, (u0 + u1) / 2 + 1, 0, 2.4, 0.12)); // doors and a notice case in the plaster
          fr.push(plane((u0 + u1) / 2 + 1.6, (u0 + u1) / 2 + 2.8, 1, 2.3, 0.12));
        }
        for (const g of gl) add(GLASS, g.applyMatrix4(M)); for (const g of fr) add(FRAME, g.applyMatrix4(M));
      }
      for (let k = 0; k <= n; k++) {
        const u = Math.min(L - 0.65, Math.max(0.65, k * sp));
        add(CONC, box(u - 0.65, u + 0.65, -0.2, 3.5, 0, 0.75).applyMatrix4(M));
        if (i === 4 && k % 2) continue;
        add(RED, plane(u - 0.46, u + 0.46, 0.45, 3.05, 0.86).applyMatrix4(M));
        add(CREAM, plane(u - 0.38, u + 0.38, 2.45, 2.97, 0.98).applyMatrix4(M));
      }
    }
    // ---- the gallery: slab with its brown fascia, deck, steel pickets, ochre posts
    const railGap = { 3: [6.1, 8.0], 9: [1.1, 3.1] };
    const rail = (a, c, y, gap) => {
      const L = dist(a, c), M = eM(a, c, y), ins = u => gap && u > gap[0] && u < gap[1];
      for (let u = 0.3; u < L; u += 0.5) if (!ins(u)) add(STEEL, plane(u - 0.022, u + 0.022, 0, 1.08, -0.1).applyMatrix4(M));
      const spans = gap ? [[0, gap[0]], [gap[1], L]] : [[0, L]];
      for (const [p, q] of spans) add(STEEL, box(p, q, 1.05, 1.11, -0.14, -0.05).applyMatrix4(M), plane(p, q, 0.08, 0.13, -0.1).applyMatrix4(M));
      const m = Math.max(1, Math.round(L / 3.6));
      for (let k = 0; k <= m; k++) { const u = k * L / m; if (!ins(u)) add(PLAST, box(u - 0.13, u + 0.13, 0, 1.14, -0.24, -0.02).applyMatrix4(M)); }
    };
    const fascia = (a, c, col = BROWN) => Q(col, [a[0], SLAB, a[1]], [c[0], SLAB, c[1]], [c[0], DECK, c[1]], [a[0], DECK, a[1]]);
    for (const i of [3, 4, 5, 6, 7, 8, 9]) {
      const [[s0, s1], [u0, u1]] = ON(i);
      fascia(s0, s1); Q(DECKC, [s0[0], DECK, s0[1]], [s1[0], DECK, s1[1]], [u1[0], DECK, u1[1]], [u0[0], DECK, u0[1]], 1);
      rail(s0, s1, DECK, railGap[i]);
    }
    fascia(UP[3], SL[3]); rail(UP[3], SL[3], DECK); fascia(SL[0], UP[0]); rail(SL[0], UP[0], DECK); // the gallery's two open ends
    Q(SOFF, [SL[3][0], SLAB, SL[3][1]], [UP[3][0], SLAB, UP[3][1]], [GR[3][0], G + 3.4, GR[3][1]], [GR[3][0], G + 3.4, GR[3][1]], -1);
    // ---- upper storey glass, outriggers, eave
    for (let i = 0; i < NE; i++) {
      const [, [a, c], , [o0, o1]] = ON(i), L = dist(a, c), M = eM(a, c, G), n = Math.max(1, Math.round(L / 3.6)), sp = L / n, full = i === 2;
      for (let k = 0; k < n; k++) {
        const u = k * sp;
        add(GL2, plane(u + (full ? 0.08 : 0.36), u + sp - (full ? 0.08 : 0.36), full ? 0.2 : 4.85, 8.3, 0.12).applyMatrix4(M));
        add(FRAME, box(u + sp / 2 - 0.04, u + sp / 2 + 0.04, full ? 0.2 : 4.85, 8.3, 0.12, 0.26).applyMatrix4(M), box(u + 0.3, u + sp - 0.3, 7.1, 7.17, 0.12, 0.26).applyMatrix4(M));
      }
      for (let k = 0; k <= n; k++) add(EAVE, box(k * sp - 0.1, k * sp + 0.1, 8.25, 8.72, 0, UPI[i] + 0.1).applyMatrix4(M));
      Q(EAVE, [o1[0], G + 8.72, o1[1]], [o0[0], G + 8.72, o0[1]], [a[0], G + 8.72, a[1]], [c[0], G + 8.72, c[1]], -1);
      Q(CREAM, [o0[0], G + 8.68, o0[1]], [o1[0], G + 8.68, o1[1]], [o1[0], E + 0.02, o1[1]], [o0[0], E + 0.02, o0[1]]);
    }
    // the court side of the north wing has a second, thick cream canopy under the eave (Yelp): roof over the gallery, clerestory above
    { const M = eM(UP[3], UP[4], G), L = dist(UP[3], UP[4]); add(CREAM, box(0, L, 6.95, 7.3, 0, 2.4).applyMatrix4(M)); }
    // ---- roofs: bent gable over the spine, a gable across the north wing whose planes run into it, gable ends in plaster
    const N = lerp2(O[0], O[9], 0.5), Mid = lerp2(O[4], O[8], 0.48), S = lerp2(O[6], O[7], 0.5), Y = (p, y) => [p[0], y, p[1]];
    const roof = (...ps) => { for (let i = 1; i + 1 < ps.length; i++) add(TILE, triGeo([[ps[0], ps[i], ps[i + 1]]], 1)); };
    roof(Y(O[9], E), Y(O[8], E), Y(Mid, RIDGE), Y(N, RIDGE)); roof(Y(O[8], E), Y(O[7], E), Y(S, RIDGE), Y(Mid, RIDGE));
    roof(Y(N, RIDGE), Y(Mid, RIDGE), Y(O[4], E), Y(O[0], E)); roof(Y(Mid, RIDGE), Y(S, RIDGE), Y(O[6], E), Y(O[4], E));
    const wr = lerp2(O[2], O[3], 0.52), wrE = [-54.8, 323.4];
    roof(Y(O[2], E), Y([-59.5, 311.1], E), Y(wrE, RIDGE), Y(wr, RIDGE)); roof(Y(wr, RIDGE), Y(wrE, RIDGE), Y([-62, 337.4], E), Y(O[3], E));
    for (const [i, top] of [[9, N], [6, S]]) add(STUCCO, triGeo([[Y(UP[i], E - 0.2), Y(top, RIDGE - 0.25), Y(UP[nx(i)], E - 0.2)]]), triGeo([[Y(UP[i], E - 0.2), Y(UP[nx(i)], E - 0.2), Y(top, RIDGE - 0.25)]]));
    add(GL2, triGeo([[Y(UP[2], E - 0.2), Y(wr, RIDGE - 0.25), Y(UP[3], E - 0.2)]]), triGeo([[Y(UP[2], E - 0.2), Y(UP[3], E - 0.2), Y(wr, RIDGE - 0.25)]]));
    add(CREAM, box(-71, -64.2, G + 9.8, G + 13, 308, 315), box(-70.2, -68, G + 10, G + 13.8, 319, 321.2)); add('#9a9a96', box(-71.3, -63.9, G + 13, G + 13.2, 307.7, 315.3)); // penthouse and chimney
    // ---- the south wing: tile hips round a mechanical well, a roof terrace and low tile roof on its east
    const SW = [[-98.2, 370.1], [-95.3, 411.3], [-73, 409.9], [-73, 383.4], [-66.6, 383], [-66.5, 368]];
    const W2 = o => style({ wall: MUST, roof: TILE[1], trim: CREAM, glass: '#27323e', win: { type: 'ribbon', w: 2.4, h: 2.4, sp: 3.6, sill: 0.9 }, floorH: 4.3, ground: 'storefront', base: null, cornice: null, ...o });
    addBuilding([SW], 8.4, W2(), { ground: G, roof: 'none' });
    lowRoof(chunk(-85, 390), SW, G + 8.4, 6.5, 2.3, TILE[1], 0.9, CREAM);
    add('#9e9e9a', box(-89.5, -80, G + 10.5, G + 10.75, 377, 401.5));
    for (const [x, z, h] of [[-87, 381, 1.3], [-83, 385, 1], [-86.5, 392, 1.5], [-82.5, 397, 1.1]]) add('#c7c9c8', box(x - 1.3, x + 1.3, G + 10.7, G + 10.7 + h, z - 2.2, z + 2.2));
    const DP = [[-73, 383.6], [-66.7, 383.6], [-66.7, 398], [-62, 398], [-62.2, 409.2], [-73, 409.9]];
    addBuilding([DP], 4.3, W2({ win: { type: 'none' } }), { ground: G, roof: 'none' });
    { const o = ccw(DP); ctx.cap(W.ch, [o], DECK - 0.3, col3(DECKC)); for (let i = 3; i < 6; i++) rail(DP[i], DP[(i + 1) % 6], DECK - 0.3); }
    block({ ...W0, ch: W.ch, g: 0 }, -66.7, -60.9, 388.7, 398, G + 5.4, style({ wall: MUST, roof: TILE[1], trim: CREAM, win: { type: 'none' }, floorH: 4, base: null, cornice: null }), { hip: 1.1 }, G);
    // ---- stairs. a -> c rises from y0 to y1.
    function flight(a, c, y0, y1, w, tread = '#cfc7b6', string = BROWN, railed = true) {
      const L = dist(a, c), n = Math.max(2, Math.round((y1 - y0) / 0.17)), M = eM(a, c), rs = (y1 - y0) / n, run = L / n;
      for (let j = 0; j < n; j++) add(tread, box(j * run, (j + 1) * run + 0.04, y0 + (j + 1) * rs - 0.09, y0 + (j + 1) * rs, -w / 2, w / 2).applyMatrix4(M));
      if (string) for (const v of [-w / 2 - 0.04, w / 2 + 0.04]) add(string, triGeo(quadT([0, y0 - 0.25, v], [L, y1 - 0.25, v], [L, y1, v], [0, y0, v])).applyMatrix4(M), triGeo(quadT([L, y1 - 0.25, v], [0, y0 - 0.25, v], [0, y0, v], [L, y1, v])).applyMatrix4(M));
      if (railed) for (const v of [-w / 2, w / 2]) {
        add(STEEL, triGeo(quadT([0, y0 + 1, v], [L, y1 + 1, v], [L, y1 + 1.06, v], [0, y0 + 1.06, v])).applyMatrix4(M), triGeo(quadT([L, y1 + 1, v], [0, y0 + 1, v], [0, y0 + 1.06, v], [L, y1 + 1.06, v])).applyMatrix4(M));
        for (let j = 0; j <= n; j += 3) { const u = j * run, y = y0 + j * rs; add(STEEL, box(u - 0.018, u + 0.018, y, y + 1.02, v - 0.018, v + 0.018).applyMatrix4(M)); }
      }
    }
    const along = (i, u, v) => { const [a, c] = [SL[i], SL[nx(i)]], L = dist(a, c), t = [(c[0] - a[0]) / L, (c[1] - a[1]) / L]; return [a[0] + t[0] * u - t[1] * v, a[1] + t[1] * u + t[0] * v]; };
    // the court stair (Yelp): a concrete landing block, then one long flight up along the gallery to a short top landing
    { const M = eM(SL[3], SL[4]), lv = G + 0.95;
      add('#b9ad96', box(-2.6, 0, G - 0.5, lv, 0.1, 2.1).applyMatrix4(M));
      flight(along(3, -5.0, 1.1), along(3, -2.6, 1.1), G, lv, 1.8, '#d0c8b7', null, false);
      flight(along(3, 0, 1.1), along(3, 6.2, 1.1), lv, DECK, 1.7);
      add(DECKC, box(6.2, 8, DECK - 0.2, DECK, 0.05, 2).applyMatrix4(M)); add(BROWN, box(6.3, 6.6, G, DECK - 0.2, 0.2, 0.5).applyMatrix4(M), box(7.6, 7.9, G, DECK - 0.2, 1.6, 1.9).applyMatrix4(M)); }
    // the north-end stair (Commons April 2013; rises east to the gallery)
    { const y0 = heightAt(...along(9, 14, 1.2)), M = eM(SL[9], SL[0]);
      flight(along(9, 14.5, 1.2), along(9, 3.1, 1.2), y0, DECK, 1.7); add(DECKC, box(1.1, 3.1, DECK - 0.2, DECK, 0.05, 2.1).applyMatrix4(M)); add(BROWN, box(2.8, 3.1, y0, DECK - 0.2, 0.3, 0.6).applyMatrix4(M)); }
    // concrete steps: up from the walk to the east terrace (OSM, fs photo, between low walls), up past the SE corner to Lagunita
    flight([-22.4, 333], [-27, 333], heightAt(-22.2, 333), G, 7, '#cdc6b6', null, false);
    add(STEEL, box(-27, -22.6, G + 0.5, G + 0.56, 329.3, 329.36));
    const ys = heightAt(-40, 388.6); flight([-40, 382], [-40, 388.5], G, ys, 3.8, '#cdc6b6', null, false);
    // spiral stair in the notch at the bend (Jazz Workshop, Student Spaces photos): cream wall, red underside, steel rail
    { const c = lerp2(GR[8], SL[8], 0.42), segs = 18, ro = 2.2, ri = 1.0, top = G + 3.75, turn = 1.1 * Math.PI * 2;
      const pt = (r, j, dy = 0) => { const a = 2.2 + j / segs * turn; return [c[0] + Math.cos(a) * r, G + (top - G) * j / segs + dy, c[1] + Math.sin(a) * r]; };
      for (let j = 0; j < segs; j++) {
        Q('#d9d0bc', pt(ri, j), pt(ro, j), pt(ro, j + 1), pt(ri, j + 1), 1); Q('#a4372c', pt(ri, j, -0.28), pt(ro, j, -0.28), pt(ro, j + 1, -0.28), pt(ri, j + 1, -0.28), -1);
        Q('#ece3cf', pt(ro, j, -0.28), pt(ro, j + 1, -0.28), pt(ro, j + 1, 0.05), pt(ro, j, 0.05)); Q('#ece3cf', pt(ri, j + 1, -0.28), pt(ri, j, -0.28), pt(ri, j, 0.05), pt(ri, j + 1, 0.05));
        Q(STEEL, pt(ro, j, 1), pt(ro, j + 1, 1), pt(ro, j + 1, 1.06), pt(ro, j, 1.06)); Q(STEEL, pt(ro, j + 1, 1), pt(ro, j, 1), pt(ro, j, 1.06), pt(ro, j + 1, 1.06));
        if (j % 2 === 0) add(STEEL, cyl(pt(ro, j)[0], pt(ro, j)[2], 0.02, 0.02, pt(ro, j)[1], pt(ro, j)[1] + 1, 3));
      }
      add(CREAM, cyl(c[0], c[1], 0.16, 0.16, G, top + 0.2, 6)); }
    // ---- low walls and hedges (fs and tour photos: ochre plaster walls, tall privet behind; Commons 2013: north walk)
    // a clipped hedge section: a box with chamfered top arrises (leaf dabs come from the facade shader)
    const hedgeBox = (u0, u1, y0, y1, v0, v1, b = 0.14) => { const S = [[v0, y0], [v0 + 0.03, y1 - b], [v0 + b, y1], [v1 - b, y1], [v1 - 0.03, y1 - b], [v1, y0]], p = [];
      for (let i = 0; i < 5; i++) { const [va, ya] = S[i], [vb, yb] = S[i + 1]; p.push(u0, ya, va, u1, yb, vb, u1, ya, va, u0, ya, va, u0, yb, vb, u1, yb, vb); }
      for (let i = 1; i < 5; i++) p.push(u1, S[0][1], S[0][0], u1, S[i][1], S[i][0], u1, S[i + 1][1], S[i + 1][0], u0, S[0][1], S[0][0], u0, S[i + 1][1], S[i + 1][0], u0, S[i][1], S[i][0]);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); return g; };
    const wallRun = (pts, y0, y1, th, col) => { for (let i = 0; i + 1 < pts.length; i++) add(col, box(0, dist(pts[i], pts[i + 1]), y0, y1, 0, th).applyMatrix4(eM(pts[i], pts[i + 1]))); };
    const WALLC = '#cbaf7c', HEDGE = ['#3e5f33', '#6f9a4e', G - 1.5, G + 1];
    wallRun([[-34, 297], [-27, 299], [-25, 312], [-25, 329.5], [-27, 329.5]], G - 2, G + 0.55, 0.3, WALLC);
    wallRun([[-27, 336.6], [-25, 337]], G - 2, G + 0.55, 0.3, WALLC);
    const hedge = (a, c, y, h, w = 1.3) => { const L = dist(a, c), M = eM(a, c), n = Math.max(1, Math.round(L / 2.2)); for (let k = 0; k < n; k++) add(HEDGE, hedgeBox(k * L / n - (k ? 0 : 0.1), (k + 1) * L / n + (k === n - 1 ? 0.1 : 0), y, y + h + (k % 2 ? 0.05 : 0), -w / 2, w / 2).applyMatrix4(M)); };
    hedge([-25.6, 299.8], [-23.7, 312], G - 1.3, 1.45); hedge([-23.7, 312], [-23.7, 329], G - 1.3, 1.45);
    hedge([-50, 289.6], [-32, 294], heightAt(-40, 292), 1.25); wallRun([[-50, 288.5], [-32, 292.8]], heightAt(-40, 291) - 0.8, heightAt(-40, 291) + 0.5, 0.3, '#c4bba7');
    hedge([-34.6, 368], [-34.6, 381], G, 1.3); hedge([-39, 389.5], [-48, 389.5], heightAt(-44, 389.5), 1.1);
    // raised concrete tree boxes on the terrace
    for (const [x, z, r] of [[-28.5, 327.5, 2.6], [-38.5, 326.5, 2.6]]) {
      add(WALLC, box(x - r * 1.3, x + r * 1.3, G, G + 0.62, z - r, z - r + 0.25), box(x - r * 1.3, x + r * 1.3, G, G + 0.62, z + r - 0.25, z + r), box(x - r * 1.3, x - r * 1.3 + 0.25, G, G + 0.62, z - r, z + r), box(x + r * 1.3 - 0.25, x + r * 1.3, G, G + 0.62, z - r, z + r));
      add('#6b5742', box(x - r * 1.3 + 0.2, x + r * 1.3 - 0.2, G + 0.5, G + 0.52, z - r + 0.2, z + r - 0.2));
    }
    // ---- the rubble-stone circle (Student Spaces photo): a low dry-stone ring round a DG floor, open toward the shops
    const stones = ['#a39783', '#8d8170', '#b1a48e', '#978a76', '#837766', '#bbae98'], ring = (cx, cz, r, a0, a1, y, h, th = 0.5) => {
      const n = Math.round((a1 - a0) * r / 0.62), rnd = (s, k) => { const v = Math.sin(s * 91.7 + k * 12.3) * 4375.5; return v - Math.floor(v); };
      for (let k = 0; k < n; k++) {
        const t = a0 + (a1 - a0) * (k + 0.5) / n, c0 = cx + Math.cos(t) * r, c1 = cz + Math.sin(t) * r, m = local([c0, c1, y], [-Math.sin(t), Math.cos(t)]), w = (a1 - a0) * r / n / 2 + 0.02;
        add(stones[Math.floor(rnd(1, k) * 6)], box(-w, w, -1, h + (rnd(2, k) - 0.5) * 0.12, -th / 2 - rnd(3, k) * 0.05, th / 2 + rnd(4, k) * 0.05).applyMatrix4(m));
      }
    };
    ring(-30, 342, 6.3, -0.75 * Math.PI, 0.72 * Math.PI, G, 0.7);
    ring(-84, 357, 7, 0.93 * Math.PI, 1.72 * Math.PI, G, 0.55); // the curved wall on the Arbor's garden (imagery only)
    // ---- furniture: black mesh tables and chairs (Student Spaces, Yelp), cream umbrellas on wood poles (Arbor, Student Spaces); white chairs on the galleries (CAW, Commons)
    const MESH = '#25272a', UMB = '#efe8d5', WOOD = '#b58b57', FLOOR = (x, z) => Math.max(heightAt(x, z), G);
    const chairs = (x, y, z, c, seed = 0) => {
      for (let k = 0; k < 3; k++) {
        const a = seed + x * 0.7 + k * 2.09, cx = x + Math.cos(a) * 0.95, cz = z + Math.sin(a) * 0.95, m = local([cx, cz, y], [-Math.sin(a), Math.cos(a)]);
        add(c, new THREE.PlaneGeometry(0.42, 0.42).rotateX(-Math.PI / 2).translate(0, 0.46, 0).applyMatrix4(m));
        add(c, plane(-0.21, 0.21, 0.46, 0.92, -0.2).applyMatrix4(m), box(-0.02, 0.02, 0, 0.46, -0.02, 0.02).applyMatrix4(m));
      }
    };
    const table = (x, z, umb = 0, y = FLOOR(x, z), c = MESH) => { // umb: 0 none, 1 open, 2 furled
      add(MESH, cyl(x, z, 0.52, 0.52, y + 0.72, y + 0.75, 7), cyl(x, z, 0.04, 0.04, y, y + 0.72, 4), cyl(x, z, 0.3, 0.3, y, y + 0.03, 6));
      chairs(x, y, z, c);
      if (umb) add(WOOD, cyl(x, z, 0.035, 0.035, y + 0.7, y + 2.5, 4));
      if (umb === 1) add(UMB, new THREE.ConeGeometry(1.45, 0.62, 8, 1, true).translate(x, y + 2.62, z));
      if (umb === 2) add(UMB, new THREE.ConeGeometry(0.2, 1.55, 6, 1, true).translate(x, y + 1.95, z));
    };
    // west court: the umbrellas are where the imagery has them; the plain tables fill in round them
    for (const [x, z] of [[-71.2, 340.7], [-73.4, 349], [-70.6, 352.6], [-73, 359.6], [-71.8, 362.8], [-78.4, 348.6], [-87, 345.6], [-88.6, 342.6], [-95, 343.4], [-93.6, 346.8], [-99, 348], [-99.5, 344.2], [-104, 341], [-104, 348]]) table(x, z, 1);
    for (const [x, z] of [[-83, 342], [-79, 340], [-76, 344], [-91, 349.5], [-96, 351.5], [-101.5, 351.5], [-99, 340], [-84, 347.5], [-68.7, 357], [-108, 337.5], [-108, 345], [-92, 339.5]]) table(x, z, 0);
    for (const [x, z] of [[-90.1, 331.6], [-80.1, 333.4], [-74, 335]]) table(x, z, 1, DECK, '#eeece6');
    for (const [x, z] of [[-85, 332.3], [-77, 334.1]]) table(x, z, 0, DECK, '#eeece6');
    for (const [x, z] of [[-69, 392], [-69.5, 399], [-66, 404], [-70, 405.5]]) table(x, z, 1, DECK - 0.3, '#eeece6');
    // east: the circle under open umbrellas, the terrace with them furled, the walk at the bend
    for (const [x, z] of [[-30.5, 339], [-33, 344.2], [-27.5, 345]]) table(x, z, 1);
    for (const [x, z] of [[-36.5, 304], [-33, 308.5], [-37.5, 312.5], [-33, 315.5], [-37.5, 319], [-32.5, 321], [-42, 330], [-36, 333]]) table(x, z, 2);
    for (const [x, z] of [[-38, 350], [-35, 347], [-41, 353], [-37, 355.5], [-32.5, 351.5]]) table(x, z, 0);
    for (const [i, fs] of [[7, [0.25, 0.42, 0.6, 0.78]], [8, [0.3, 0.55, 0.8]]]) for (const f of fs) { const a = lerp2(SL[i], SL[nx(i)], f), d = lerp2(UP[i], UP[nx(i)], f), p = lerp2(a, d, 0.5); table(p[0], p[1], 0, DECK, '#eeece6'); }
    // Yelp: tall patio heaters among the west tables
    for (const [x, z] of [[-81, 345], [-89, 353.5], [-102, 344.5], [-75, 341.5], [-95.5, 339.5]]) { const y = FLOOR(x, z); add('#a4a7a6', cyl(x, z, 0.05, 0.05, y, y + 2.2, 4), cyl(x, z, 0.22, 0.22, y, y + 0.08, 6)); add('#c9cbc9', new THREE.ConeGeometry(0.5, 0.26, 7, 1, true).translate(x, y + 2.32, z)); }
    // picnic tables and steel-cage gazebos on the DG by CoHo ("outside" photo)
    const picnic = (x, z, a = 0.2) => { const m = local([x, z, FLOOR(x, z)], [Math.cos(a), Math.sin(a)]); add('#7d5f42', box(-1, 1, 0.7, 0.76, -0.38, 0.38).applyMatrix4(m), box(-1, 1, 0.42, 0.47, -0.85, -0.58).applyMatrix4(m), box(-1, 1, 0.42, 0.47, 0.58, 0.85).applyMatrix4(m)); add('#2a2c2e', box(-0.72, -0.64, 0, 0.72, -0.8, 0.8).applyMatrix4(m), box(0.64, 0.72, 0, 0.72, -0.8, 0.8).applyMatrix4(m)); };
    picnic(-38, 372, 1.5); picnic(-37.5, 376.5, 1.5); picnic(-36, 359, 1.5);
    const gazebo = (x, z, s = 1.8) => {
      const y = FLOOR(x, z), H = y + 2.35;
      for (const [p, q] of [[-s, -s], [s, -s], [s, s], [-s, s]]) add(STEEL, cyl(x + p, z + q, 0.04, 0.04, y, H, 4));
      add(STEEL, box(x - s, x + s, y + 0.95, y + 1, z - s, z - s + 0.03), box(x - s, x + s, y + 0.95, y + 1, z + s - 0.03, z + s), box(x - s, x - s + 0.03, y + 0.95, y + 1, z - s, z + s));
      add('#a8aaa6', new THREE.ConeGeometry((s + 0.35) * Math.SQRT2, 0.75, 4, 1, true).rotateY(Math.PI / 4).translate(x, H + 0.37, z));
      add('#c1c2bd', new THREE.ConeGeometry(0.9, 0.3, 4, 1, true).rotateY(Math.PI / 4).translate(x, H + 0.85, z));
    };
    gazebo(-38.2, 365); gazebo(-85, 352.2); gazebo(-80.6, 351.6, 1.6);
    // concrete planters: pots at the bend, a flower pot at the head of the steps (Student Spaces)
    const pot = (x, z, r = 0.72, flowers = false) => { const y = FLOOR(x, z); add('#cfc7b4', cyl(x, z, r * 0.8, r, y, y + 0.8, 8)); add('#55843f', new THREE.IcosahedronGeometry(r * 0.85, 0).scale(1, 0.62, 1).translate(x, y + 1.02, z)); if (flowers) for (let k = 0; k < 6; k++) add(k % 2 ? '#a77bc4' : '#e9d36a', new THREE.OctahedronGeometry(0.1, 0).translate(x + Math.cos(k * 1.05) * r * 0.5, y + 1.32, z + Math.sin(k * 1.05) * r * 0.5)); };
    for (const f of [0.68, 0.74, 0.8, 0.86, 0.92]) { const p = lerp2(GR[7], GR[8], f), q = lerp2(SL[7], SL[8], f); pot(p[0] + (q[0] - p[0]) * 0.34, p[1] + (q[1] - p[1]) * 0.34, 0.66); }
    pot(-29, 335.2, 0.75, true); pot(-36.5, 328.5, 0.72); pot(-34, 299.5, 0.72);
    // ---- string lights on tall black poles over the west court (Yelp, Arbor)
    const BULB = '#ffe6ad', bulbs = [], POLES = [[-105.5, 339], [-102.5, 353], [-91, 337.5], [-87, 349.5], [-77.5, 338.5], [-70.2, 345.5], [-69.8, 363.7], [-91, 361.5]];
    for (const [x, z] of POLES) { const y = FLOOR(x, z); add(STEEL, cyl(x, z, 0.055, 0.04, y, y + 7.2, 5)); }
    const wire = (i, j) => {
      const [ax, az] = POLES[i], [cx, cz] = POLES[j], ya = FLOOR(ax, az) + 7, yc = FLOOR(cx, cz) + 7, L = Math.hypot(cx - ax, cz - az), n = 7, p = t => [ax + (cx - ax) * t, ya + (yc - ya) * t - L * 0.045 * 4 * t * (1 - t), az + (cz - az) * t];
      for (let k = 0; k < n; k++) { const a = p(k / n), c = p((k + 1) / n), up = [0, 0.025, 0]; Q(STEEL, a, c, [c[0], c[1] + up[1], c[2]], [a[0], a[1] + up[1], a[2]]); Q(STEEL, c, a, [a[0], a[1] + up[1], a[2]], [c[0], c[1] + up[1], c[2]]); }
      for (let k = 1, nb = Math.round(L / 2.6); k < nb; k++) { const q = p(k / nb); bulbs.push(new THREE.OctahedronGeometry(0.09, 0).translate(q[0], q[1] - 0.14, q[2])); }
      for (const t of [0.25, 0.75]) { const q = p(t); nightLights.push([q[0], FLOOR(q[0], q[2]), q[2], 11, 12, 0.2]); } // the pool under each run: court floor, tables, the walls round it
    };
    for (const [i, j] of [[0, 2], [2, 4], [4, 5], [1, 3], [3, 5], [0, 3], [2, 3], [3, 4], [1, 7], [3, 7], [7, 6], [5, 6]]) wire(i, j);
    putGlow(W, bulbs, BULB);
    for (const [x, z] of [[-30, 303], [-40.5, 316], [-31, 325]]) { const y = FLOOR(x, z); add(STEEL, cyl(x, z, 0.05, 0.04, y, y + 6, 5)); } // the terrace's bare poles (tour, fs photos)
    // ---- The Arbor (Stanford Daily 2022, Stanford Report): the outdoor student bar, north of the imagery's tree clump, facing the court
    { const A = frame(-75.5, 356.5, 92, G), RD = '#a4262c', OX = '#83212a', OX2 = '#a43036', parts = [], corr = [], ribs = [], top = [], dark = [], steel = [], raft = [], bulbs = [], awn = [], tr = []; // (this block's own `bulbs`: the bar's)
      for (const u of [-3.7, -1.25, 1.25, 3.7]) for (const v of [-1.8, 1.8]) { parts.push(box(u - 0.09, u + 0.09, 0, 2.8, v - 0.09, v + 0.09)); post(A, u, v, 0.12); }
      corr.push(box(-3.7, 3.7, 0, 1.05, 1.62, 1.74), box(-3.72, -3.6, 0, 1.05, -1.8, 1.7), box(3.6, 3.72, 0, 1.05, -1.8, 1.7));
      for (let u = -3.55; u < 3.65; u += 0.3) ribs.push(plane(u, u + 0.13, 0.02, 1.03, 1.86));
      top.push(box(-3.8, 3.8, 1.05, 1.12, 1.4, 1.98), box(-3.8, -3.3, 1.05, 1.12, -1.85, 1.4), box(3.3, 3.8, 1.05, 1.12, -1.85, 1.4));
      dark.push(box(-3.2, 3.2, 0, 0.92, -1.7, -1.05)); steel.push(box(1.4, 2.6, 0, 1.28, -1.68, -1.05), box(-2.9, -2, 0, 1.0, -1.68, -1.05));
      for (const u of [-1.3, -0.9, -0.5]) steel.push(cyl(u, 1.72, 0.05, 0.05, 1.12, 1.62, 5));
      parts.push(box(-4, 4, 2.8, 3, -1.92, -1.72), box(-4, 4, 2.8, 3, 1.72, 1.92), box(-4, 4, 2.8, 3, -0.1, 0.1));
      for (let u = -3.9; u <= 3.95; u += 0.46) raft.push(box(u - 0.04, u + 0.04, 3, 3.16, -2.5, 2.5));
      put(A, triGeo(quadT([-4.1, 3.34, -2.6], [4.1, 3.34, -2.6], [4.1, 3.18, 0], [-4.1, 3.18, 0]), 1), '#b0312e'); // corrugated panel over the back; the slats stay open over the bar
      awn.push(triGeo(quadT([0.5, 2.5, 2.95], [3.95, 2.5, 2.95], [3.95, 3.2, 1.95], [0.5, 3.2, 1.95]), 1));
      for (let k = 0; k < 9; k++) { const u0 = 0.5 + k * 0.383, u1 = u0 + 0.383; awn.push(triGeo([[[u0, 2.5, 2.95], [(u0 + u1) / 2, 2.26, 2.95], [u1, 2.5, 2.95]], [[u1, 2.5, 2.95], [(u0 + u1) / 2, 2.26, 2.95], [u0, 2.5, 2.95]]])); tr.push(plane(u0, u1, 2.48, 2.52, 2.96)); }
      for (const v of [-1.72, 0.1, 1.72]) for (let u = -3.5; u <= 3.5; u += 1.15) bulbs.push(new THREE.OctahedronGeometry(0.075, 0).translate(u, 2.62, v));
      for (const [gs, c] of [[parts, RD], [corr, OX], [ribs, OX2], [top, '#452b20'], [dark, '#3d2a24'], [steel, '#a9acad'], [raft, RD], [awn, '#6f1f2a'], [tr, '#efe8d8']]) putAll(A, gs, c);
      putGlow(A, bulbs, BULB); nightLights.push([-75.5, G, 356.5, 9, 6, 0.45]); // the bar's bulbs under the trellis, and their pool
      // the raised slab in front of the Treehouse where the announcers stand (Stanford Daily); position inferred
      add('#bdb4a2', box(-72, -68.5, G, G + 0.3, 342.5, 347.5)); }
    for (const [c, gs] of bk) putAll(W, gs, c);
  }
  // Stanford Bookstore (Warnecke, 1960; PCAD): tan stucco walls, a red-tile hip over the 85 ft sales hall with a 100 ft skylight along
  // its ridge, a second flat-topped block behind. West front on the raised terrace: precast groin vaults on rough round columns with
  // a thin white fascia, arched shopfront glass behind, four steps with dark nosings down to grey-taupe interlocking pavers.
  // Commons photos 2022-2023 and Street View for the front; LiDAR and 2026 aerial for the roof plan (ridge 10.7 m, flat top 8.8, eaves 4.8,
  // flat wings 3.8). North and east walls have no photo: their windows are inferred. Frame: u east, v south, origin the fascia's north end.
  function bookstore() {
    const b = byId.get('w232805686'); if (!b) return;
    begin('bookstore');
    const F = frame(104.9, 263.3, 14.8, b.g), EAVE = 4.8, FW = 3.85, FS = 3.7, SP = 30.8 / 6;
    const WALL = '#d3bf8c', COL = '#bfb190', WHITE = '#f6f2e8', VAULT = '#f0ebdd', TILE = '#b4573a', FLAT = '#a8604a', COPE = '#d9cdb5', DARK = '#26282c';
    // Triangles [u, y, v] with the normal forced to n, for the two-tone lighting.
    const tv = (ts, n) => { for (const t of ts) { const [a, p, q] = t, e = [p[0] - a[0], p[1] - a[1], p[2] - a[2]], f = [q[0] - a[0], q[1] - a[1], q[2] - a[2]], c = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; if (c[0] * n[0] + c[1] * n[1] + c[2] * n[2] < 0) { t[1] = q; t[2] = p; } } return triGeo(ts); };
    const roofT = (a, p, q, r, y0, y1) => quadT([a[0], y0, a[1]], [p[0], y0, p[1]], [q[0], y1, q[1]], [r[0], y1, r[1]]);

    // ---- walls and collision, clockwise from the hall's north-west corner, so each face looks outward
    const fx = FX({ type: 'punched', w: 1.8, h: 1.7, sp: 5.4, sill: 0.9, fh: 4.6, glass: '#3f4b5c', trim: '#e6dcc0' });
    for (const [a, p, h, x] of [[[4.4, -10.3], [27.7, -10.3], EAVE, fx], [[27.7, -10.3], [27.7, -14.5], FW], [[27.7, -14.5], [51.2, -14.5], FW, fx], [[51.2, -14.5], [51.2, -1.3], EAVE], [[51.2, -1.3], [64.7, -1.3], EAVE, fx],
      [[64.7, -1.3], [64.7, 32.1], EAVE, fx], [[64.7, 32.1], [52.4, 32.1], EAVE], [[52.4, 32.1], [52.4, 38.9], FS], [[52.4, 38.9], [33.4, 38.9], FS, fx], [[33.4, 38.9], [33.4, 40.8], FS], [[33.4, 40.8], [4.4, 40.8], EAVE, fx],
      [[4.4, 40.8], [4.4, 25.7], EAVE], [[4.4, 0], [4.4, -10.3], EAVE]]) { face(F, a, p, -0.8, h, WALL, x ?? null, 0); addSeg(...F.P(...a), ...F.P(...p)); }
    addSeg(...F.P(4.4, 25.7), ...F.P(4.4, 0));
    face(F, [4.55, 25.7], [4.55, 0], 0, EAVE, '#4a3f34'); // backing behind the glass, so no roof shows past the vault arcs
    face(F, [27.7, -2.7], [51.2, -2.7], FW, EAVE, WALL);

    // ---- roofs: the hall's hip to the skylight, then the east block's hip to its flat top, which the hall's east slope runs down into
    const E0 = 0.1, E1 = 31, N0 = -11, S0 = 41.4, TU = [14, 21.5], TV = [-1, 29], RG = 10.7, BT = 8.8;
    put(F, tv([...roofT([E0, N0], [E0, S0], [TU[0], TV[1]], [TU[0], TV[0]], EAVE, RG), ...roofT([E1, N0], [E0, N0], [TU[0], TV[0]], [TU[1], TV[0]], EAVE, RG), ...roofT([E0, S0], [E1, S0], [TU[1], TV[1]], [TU[0], TV[1]], EAVE, RG), ...roofT([E1, S0], [E1, N0], [TU[1], TV[0]], [TU[1], TV[1]], EAVE, RG),
      ...roofT([24, -2.7], [65.2, -2.7], [58.5, 5], [24, 5], EAVE, BT), ...roofT([65.2, 32.6], [24, 32.6], [24, 24], [58.5, 24], EAVE, BT), ...roofT([65.2, -2.7], [65.2, 32.6], [58.5, 24], [58.5, 5], EAVE, BT)], [0, 1, 0]), TILE);
    putAll(F, [box(24, 58.5, BT - 0.2, BT, 5, 24), box(27.7, 51.2, FW - 0.3, FW, -14.5, -2.7), box(33.4, 52.4, FS - 0.3, FS, 32.6, 38.9)], FLAT);
    putAll(F, [box(24, 58.5, BT, BT + 0.14, 4.85, 5.1), box(24, 58.5, BT, BT + 0.14, 23.9, 24.15), box(58.3, 58.6, BT, BT + 0.14, 5, 24), box(27.7, 51.2, FW, FW + 0.16, -14.6, -14.35), box(51, 51.3, FW, FW + 0.16, -14.5, -2.7), box(33.4, 52.5, FS, FS + 0.16, 38.75, 39)], COPE);
    putAll(F, [box(TU[0], TU[1], RG - 0.1, RG + 0.14, TV[0], TV[1])], '#ddd9ce'); putAll(F, [box(15.6, 19.9, RG + 0.14, RG + 0.3, 0.2, 27.8)], '#c3cccd');

    // ---- the vaults: each bay's four edges rise in a shallow arc to the crown; the open edges carry a spandrel up to the fascia
    const under = [], span = [];
    const vault = (u0, u1, v0, v1, yc, yt, yf, open) => {
      const c = [(u0 + u1) / 2, yt + 0.1, (v0 + v1) / 2], seg = 5, ed = [[[u0, v0], [u1, v0], [0, 0, -1]], [[u1, v0], [u1, v1], [1, 0, 0]], [[u1, v1], [u0, v1], [0, 0, 1]], [[u0, v1], [u0, v0], [-1, 0, 0]]];
      ed.forEach(([a, p, n], i) => { const Q = t => [a[0] + (p[0] - a[0]) * t, yc + (yt - yc) * Math.sin(Math.PI * t), a[1] + (p[1] - a[1]) * t];
        for (let k = 0; k < seg; k++) { const A = Q(k / seg), B0 = Q((k + 1) / seg); under.push([c, A, B0]); if (open[i]) span.push(...quadT(A, B0, [B0[0], yf, B0[2]], [A[0], yf, A[2]]).map(t => { const m = open[i] === 2 ? [-1, 0, 0] : n; tv([t], m); return t; })); } });
    };
    for (let k = 0; k < 6; k++) vault(0.55, 4.15, k * SP, (k + 1) * SP, 3.42, 4.42, 4.54, [k === 0, 2, k === 5, 1]);
    const LY = 0.15, LU = [24.6, 30, 35.4], LV = [40.8, 46.7, 52.6, 58.5]; // the arcade to the post office (PCAD; Street View shows the vaults; the middle row of columns is a guess)
    for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) vault(LU[i], LU[i + 1], LV[j], LV[j + 1], LY + 2.6, LY + 3.2, LY + 3.28, [0, i === 1, 0, i === 0]);
    put(F, tv(under, [0, -1, 0]), VAULT); put(F, triGeo(span), VAULT);
    putAll(F, [box(0.2, 0.6, 4.54, EAVE, -0.25, 31.05), box(0.2, 4.4, 4.54, EAVE, -0.25, 0.05), box(0.2, 4.4, 4.54, EAVE, 30.75, 31.05), box(LU[0] - 0.2, LU[2] + 0.2, LY + 3.28, LY + 3.62, 40.8, 58.5)], WHITE);
    putAll(F, [box(LU[0] - 0.2, LU[2] + 0.2, LY + 3.62, LY + 3.66, 40.8, 58.5)], FLAT);
    // past the canopy the tile eave runs on over a dark soffit
    putAll(F, [box(0.2, 4.4, 4.42, 4.5, N0, -0.25), box(0.2, 4.4, 4.42, 4.5, 31.05, S0)], '#6b5140'); putAll(F, [box(0.1, 0.32, 4.42, EAVE, N0, -0.25), box(0.1, 0.32, 4.42, EAVE, 31.05, S0)], '#7b5a43');

    // ---- columns: rough tan shafts, a flared capital and a square abacus; a slimmer row stands at the glass
    const shafts = [], caps = [];
    const column = (u, v, r, y0, y1) => { shafts.push(cyl(u, v, r, r * 0.94, y0, y1 - 0.42, 10)); caps.push(cyl(u, v, r * 0.94, r * 1.3, y1 - 0.42, y1 - 0.08, 10), box(u - r * 1.36, u + r * 1.36, y1 - 0.08, y1 + 0.02, v - r * 1.36, v + r * 1.36)); post(F, u, v, r + 0.05); };
    for (let k = 0; k <= 6; k++) { column(0.85, k * SP, 0.36, 0, 3.4); column(3.95, k * SP, 0.24, 0, 3.4); }
    for (const u of LU) for (const v of LV) column(u, v, 0.3, -0.4, LY + 2.58);
    putAll(F, shafts, COL); putAll(F, caps, '#c8ba98');

    // ---- the shopfront: arched glass filling each bay under the vault, warm inside; doors in two bays; the south bay is solid wall with three slit windows and the sign (photos)
    const glass = [], arcs = [], frames = [], panes = [], red = [], cream = [];
    for (let k = 0; k < 5; k++) { const v0 = k * SP + 0.25, v1 = (k + 1) * SP - 0.25, vm = (v0 + v1) / 2, X = 4.4;
      glass.push(...quadT([X, 0, v1], [X, 0, v0], [X, 3.35, v0], [X, 3.35, v1]));
      for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI, c = (i + 1) / 7 * Math.PI, P0 = t => [X, 3.35 + 1.0 * Math.sin(t), vm - Math.cos(t) * (v1 - v0) / 2]; arcs.push([[X, 3.35, vm], P0(a), P0(c)]); }
      for (const t of [1 / 3, 2 / 3]) frames.push(box(4.3, 4.4, 0, 3.35 + 1.0 * Math.sin(t * Math.PI), v0 + t * (v1 - v0) - 0.04, v0 + t * (v1 - v0) + 0.04));
      frames.push(box(4.3, 4.4, 2.72, 2.8, v0, v1), box(4.3, 4.4, 0, 0.2, v0, v1));
      if (k === 1 || k === 4) { frames.push(box(4.28, 4.4, 0, 2.72, v0 + 0.5, v1 - 0.5)); for (const s of [0, 1]) panes.push(box(4.2, 4.28, 0.15, 2.5, v0 + 0.68 + s * (v1 - v0 - 1) / 2, v0 + 0.48 + (s + 1) * (v1 - v0 - 1) / 2)); }
      else { red.push(box(4.24, 4.32, 0.3, 1.25, v0 + 0.55, v0 + 1.1), box(4.24, 4.32, 0.3, 1.05, v1 - 1.2, v1 - 0.7)); cream.push(box(4.24, 4.32, 0.3, 1.5, vm - 0.22, vm + 0.22)); }
    }
    put(F, tv(glass, [-1, 0, 0]), ['#2b2c30', '#a8814f', 0, 3.35]); put(F, tv(arcs, [-1, 0, 0]), ['#a8814f', '#e2bb80', 3.35, 4.35]);
    putAll(F, frames, DARK); putAll(F, panes, '#4b5558'); putAll(F, red, '#7a1a1c'); putAll(F, cream, '#c9c1ad');
    putAll(F, [box(4.27, 4.4, 1.55, 3, 27.35, 27.85), box(4.27, 4.4, 1.55, 3, 28.15, 28.65), box(4.27, 4.4, 1.55, 3, 28.95, 29.45), box(4.27, 4.4, 3.2, 3.36, 27.5, 29.3), box(3.75, 4.4, 0, 1.15, 25.95, 26.85)], '#2c2e30');

    // ---- the terrace, four steps with dark nosings (the bottom riser lands on the apron), low wall at the south end, handrails
    // Terrace top 10 cm above the column and furniture bases: any closer and separateCoplanar lifts it off its own sides.
    const TOPY = 0.1, STEP = (TOPY + 0.72) / 4, TD = 0.4, SV = [-1, 33], tread = [], nose = [];
    tread.push(box(-0.7, 4.4, -1.4, TOPY, -6, 36));
    // Each tread is a pale box, with a dark strip let into its top just behind a thin pale lip: the risers stay pale, as in the photos.
    for (let r = 1; r <= 3; r++) { const u1 = -0.7 - (r - 1) * TD, T = TOPY - r * STEP; tread.push(box(u1 - TD + 0.1, u1, -1.4, T, SV[0], SV[1]), box(u1 - TD, u1 - TD + 0.03, -1.4, T, SV[0], SV[1]), box(u1 - TD + 0.03, u1 - TD + 0.1, -1.4, T - 0.02, SV[0], SV[1])); nose.push(box(u1 - TD + 0.03, u1 - TD + 0.1, T - 0.02, T, SV[0], SV[1])); }
    putAll(F, tread, '#c4bdae'); putAll(F, nose, '#6c6a64');
    putAll(F, [box(-2.3, -0.7, -1.2, 0.26, 33, 33.3)], '#bdb6a6'); solid(F, -2.3, -0.7, 33, 33.3);
    const rail = [];
    for (const v of [-0.4, 14, 27]) { const tilt = new THREE.BoxGeometry(2.3, 0.05, 0.05).rotateZ(Math.atan(STEP / TD)).translate(-1.45, 0.96 - STEP / TD * 0.95 - 0.08, v);
      rail.push(tilt, box(-0.42, -0.36, -0.1, 0.92, v - 0.03, v + 0.03), box(-2.42, -2.36, -0.8, 0.14, v - 0.03, v + 0.03), box(-1.42, -1.36, -0.5, 0.5, v - 0.03, v + 0.03)); post(F, -0.4, v, 0.06); post(F, -2.4, v, 0.06); }
    putAll(F, rail, '#2a2c2e');

    // ---- wooden cafe chairs and tables under the vaults; the clipped hedges off the ends of the steps
    const wood = [];
    for (const [u, v] of [[2.5, 2.6], [2.5, 12.8], [2.5, 18.1], [2.5, 23.2]]) {
      wood.push(cyl(u, v, 0.55, 0.55, 0.72, 0.77, 10), cyl(u, v, 0.05, 0.05, 0, 0.72, 5)); post(F, u, v, 0.55);
      for (const [a, c] of [[0.85, 0], [-0.85, 0], [0, 0.85], [0, -0.85]]) wood.push(box(u + a - 0.22, u + a + 0.22, 0.44, 0.48, v + c - 0.22, v + c + 0.22), box(u + a * 1.25 - (c ? 0.22 : 0.03), u + a * 1.25 + (c ? 0.22 : 0.03), 0, 0.92, v + c * 1.25 - (c ? 0.03 : 0.22), v + c * 1.25 + (c ? 0.03 : 0.22)));
    }
    putAll(F, wood, '#a0623a');
    const hedge = [];
    for (const [u0, u1, v0, v1, top] of [[-10.6, -2.6, 36.2, 38.6, 0.42], [-10.2, -6.6, -10.6, -4.6, 0.3], [-4.2, -3, -10.8, -3.4, 0.25]]) { hedge.push(box(u0, u1, -1, top - 0.16, v0, v1), box(u0 + 0.14, u1 - 0.14, top - 0.16, top, v0 + 0.14, v1 - 0.14)); solid(F, u0, u1, v0, v1);
      const n = Math.max(2, Math.round((u1 - u0) / 1.5)), m = Math.max(1, Math.round((v1 - v0) / 1.5)), hr = ctx.rng(7 + Math.round(u0 * 10)); // lumps on top: clipped, not machined
      for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const r = 0.6 + hr() * 0.25; hedge.push(new THREE.IcosahedronGeometry(r, 0).scale(1, 0.55, 1).rotateY(hr() * 3).translate(u0 + (i + 0.5) * (u1 - u0) / n, top - 0.08, v0 + (j + 0.5) * (v1 - v0) / m)); } }
    put(F, merge(hedge), ['#35592d', '#5f8d45', -0.9, 0.6]);
  }

  // Every fountain on the map (Green Library forecourt, Old Union, the Claw, Memorial Auditorium, and the OSM sites
  // once switched on), from fountain-presets.js through fountains.js; tuned in fountainlab.html. Each basin and plaza sits
  // on the highest ground under it (so the slope never covers the water or paving) with walls down to the lowest (never floats).
  function fountains() {
    begin('fountains');
    const ring = (x, z, r) => [heightAt(x, z), ...Array.from({ length: 18 }, (_, i) => { const a = i < 12 ? i * Math.PI / 6 : (i + 0.5) * Math.PI / 3, k = i < 12 ? r : r * 0.6; return heightAt(x + Math.cos(a) * k, z + Math.sin(a) * k); })]; // rim + half radius
    for (const P of Object.values(FOUNTAINS.fountains)) {
      if (!P.on) continue;
      const hs = ring(P.x, P.z, Math.max((P.basin.r + P.basin.lip) * Math.max(1, P.basin.stretch ?? 1), P.plaza.r)), hi = Math.max(...hs), lo = Math.min(...hs);
      const base = P.level ?? hi, f = fountainParts(THREE, P, Math.max(0.4, base - lo + 0.2)), F = frame(P.x, P.z, P.rot, base); // level: a graded site's own height
      for (const [gs, col, vc] of f.parts) { if (vc) for (const g of gs) put(F, g, col, true); else putAll(F, gs, col); }
      for (const [u, v, r] of f.posts) post(F, u, v, r);
      addFountain(f, F.M); // water.js draws the water and the jets
    }
  }

  // ---- shared bits for the two fountain sites below
  const flatGeo = (pts, y) => { // a level outline facing up
    const ts = THREE.ShapeUtils.triangulateShape(pts.map(p => new THREE.Vector2(...p)), []).map(([a, b, c]) => {
      const [A, B2, C] = [pts[a], pts[b], pts[c]], up = (B2[1] - A[1]) * (C[0] - A[0]) - (B2[0] - A[0]) * (C[1] - A[1]) > 0;
      return (up ? [A, B2, C] : [A, C, B2]).map(p => [p[0], y, p[1]]);
    });
    return triGeo(ts);
  };
  const arcGeo = (r0, r1, a0, a1, y0, y1, step = 5 * D2R) => { // a curved block: top, outer and inner faces
    const n = Math.max(1, Math.ceil((a1 - a0) / step)), ts = [];
    const at = (r, a, y) => [Math.cos(a) * r, y, Math.sin(a) * r];
    for (let i = 0; i < n; i++) {
      const a = a0 + (a1 - a0) * i / n, b = a0 + (a1 - a0) * (i + 1) / n;
      ts.push([at(r0, a, y1), at(r1, b, y1), at(r1, a, y1)], [at(r0, a, y1), at(r0, b, y1), at(r1, b, y1)]); // top
      ts.push([at(r1, a, y0), at(r1, a, y1), at(r1, b, y1)], [at(r1, a, y0), at(r1, b, y1), at(r1, b, y0)]); // outer
      ts.push([at(r0, a, y0), at(r0, b, y1), at(r0, a, y1)], [at(r0, a, y0), at(r0, b, y0), at(r0, b, y1)]); // inner
    }
    return triGeo(ts);
  };
  // Terman's and Tanner's benches: a plank on stone pedestals, along direction `ang` in the frame
  const benchParts = (u, v, ang, len, stoneOut, woodOut) => {
    const place = g => g.rotateY(-ang).translate(u, 0, v);
    woodOut.push(place(box(-len / 2, len / 2, 0.38, 0.46, -0.25, 0.25)));
    for (const s of [-0.38, 0, 0.38]) stoneOut.push(place(box(s * len - 0.2, s * len + 0.2, 0, 0.38, -0.2, 0.2)));
  };
  const globe = (u, y, v, r = 0.3) => new THREE.IcosahedronGeometry(r, 1).translate(u, y, v);

  // Tanner Fountain (1977), between Hoover Tower and Memorial Auditorium: the island inside the ring road, from Commons
  // "Stanford University from Hoover Tower May 2011 001", Terragalleria usca44168, the two "pink fountain" photos (the
  // three steps and curved wall, clipped hedges) and Esri imagery (radii: pool 6.5, paving 9.7, island 17). The pool
  // itself is the 'memAud' preset. OSM marks steps on the north and east arms.
  function tannerIsland() {
    begin('tannerIsland');
    const P = FOUNTAINS.fountains.memAud; if (!P.on) return;
    const F = frame(P.x, P.z, P.rot, P.level), R = 9.7, ARM = [[0, 1.5, 16.2], [Math.PI / 2, 2, 15.2], [Math.PI, 1.5, 16.6], [-Math.PI / 2, 2, 15.2]]; // E, S, W, N: angle, half width, end
    // the paved ring and its four arms, one outline so nothing overlaps
    const outline = [];
    for (let k = 0; k < 4; k++) {
      const [a, hw, end] = ARM[(k + 3) % 4], c = Math.cos(a), s = Math.sin(a), to = (r, w) => [c * r - s * w, s * r + c * w], da = Math.asin(hw / R);
      outline.push(to(Math.sqrt(R * R - hw * hw), -hw), to(end, -hw), to(end, hw), to(Math.sqrt(R * R - hw * hw), hw));
      const [nx, nhw] = ARM[k], a1 = (k === 3 ? nx + Math.PI * 2 : nx) - Math.asin(nhw / R), a0 = a + da;
      for (let i = 1; i < 10; i++) { const t = a0 + (a1 - a0) * i / 10; outline.push([Math.cos(t) * R, Math.sin(t) * R]); }
    }
    putAll(F, [flatGeo(outline, 0.05)], '#cfc7b4');
    // curved retaining wall around the island; a kerb stops at each stair and the west ramp
    const gaps = [[-Math.PI / 2, 15 * D2R], [0, 10 * D2R], [Math.PI / 2, 15 * D2R], [Math.PI, 8 * D2R]];
    const wall = [];
    for (let k = 0; k < 4; k++) {
      const [a, w] = gaps[k], [b, wb] = gaps[(k + 1) % 4], end = (k === 3 ? b + Math.PI * 2 : b) - wb;
      wall.push(arcGeo(16.3, 17.2, a + w, end, -1.2, 0.14));
    }
    putAll(F, wall, ['#9b917c', '#cdc4b0', -1, 0.14]);
    // stairs down to the road, wider at the foot (photos: three steps, north); the west arm ramps (no steps in OSM or imagery)
    const treads = [];
    for (const [a, hw] of [[-Math.PI / 2, 12], [0, 8], [Math.PI / 2, 12]]) {
      const roadY = heightAt(...F.P(Math.cos(a) * 18.6, Math.sin(a) * 18.6)) - P.level, n = Math.max(1, Math.round(-roadY / 0.28)), rise = -roadY / n;
      for (let i = 0; i < n; i++) {
        const w = (hw + (i + 1) * (3 / n)) * D2R, r0 = 15.2 + i * 2.3 / n, r1 = 15.2 + (i + 1) * 2.3 / n;
        treads.push(arcGeo(r0, r1, a - w, a + w, -(i + 1) * rise - 0.6, -i * rise));
      }
    }
    putAll(F, treads, '#c9c1ae');
    const wY = heightAt(...F.P(-18.4, 0)) - P.level;
    putAll(F, [triGeo([[[-16.5, 0.05, -1.5], [-18.4, wY, 1.5], [-16.5, 0.05, 1.5]], [[-16.5, 0.05, -1.5], [-18.4, wY, -1.5], [-18.4, wY, 1.5]]])], '#cfc7b4');
    // clipped hedge along the inner curve of each lawn quadrant, with rounded ends; a bench in front of each
    const hedge = [], stone = [], wood = [];
    for (let k = 0; k < 4; k++) {
      const a0 = k * Math.PI / 2 + 0.34, a1 = (k + 1) * Math.PI / 2 - 0.34, n = 9, H = 1.15, Rc = 11.1, w = 0.85, ts = [];
      const sec = [[-1, 0], [-0.95, 0.55], [-0.55, 0.92], [0, 1], [0.55, 0.92], [0.95, 0.55], [1, 0]];
      const at = (a, [p, q]) => [Math.cos(a) * (Rc + p * w), q * H, Math.sin(a) * (Rc + p * w)];
      for (let i = 0; i < n; i++) {
        const a = a0 + (a1 - a0) * i / n, b = a0 + (a1 - a0) * (i + 1) / n;
        for (let j = 0; j < sec.length - 1; j++) ts.push([at(a, sec[j]), at(b, sec[j + 1]), at(a, sec[j + 1])], [at(a, sec[j]), at(b, sec[j]), at(b, sec[j + 1])]);
      }
      hedge.push(triGeo(ts));
      for (const e of [a0, a1]) hedge.push(new THREE.IcosahedronGeometry(1, 1).scale(0.95, H * 1.05, 0.95).translate(Math.cos(e) * Rc, H * 0.42, Math.sin(e) * Rc));
      const m = k * Math.PI / 2 + Math.PI / 4;
      benchParts(Math.cos(m) * 9.15, Math.sin(m) * 9.15, m + Math.PI / 2, 2.4, stone, wood);
    }
    putAll(F, hedge, ['#2c5230', '#648f49', 0, 1.15]);
    putAll(F, stone.map(g => g.translate(0, 0.05, 0)), '#c4bca9');
    putAll(F, wood.map(g => g.translate(0, 0.05, 0)), '#8f6a48');
  }

  // Terman Park (SWA, 2012), on the site of the Terman Engineering Center, which screened this pool: Commons "Terman
  // Fountain, March 2019", Stanford Daily photos from 2012 and 2025 (pool, bubblers, benches, lamps, the far stair),
  // SWA's project notes (blue-grey retiling, redwood seats, three restored 1970s fixtures), Esri imagery (pool 40 x 9 m,
  // terrace, bench groups) and OSM (both stairs). The pool itself is the 'terman' preset; the terrace is graded and
  // painted in stanford.js. Bench and globe-lamp spots are by eye; of the three cluster fixtures only the one
  // north-east of the pool is seen in photos, the other two are placed to fit "around it".
  function termanPark() {
    begin('termanPark');
    const P = FOUNTAINS.fountains.terman; if (!P.on) return;
    const F = frame(P.x, P.z, P.rot, P.level), stone = [], wood = [], black = [], white = [], clear = [], step = [];
    for (const u of [-26, -13.5, -9.5, 0, 4.5, 8.5]) for (const v of [-12.6, -10.4]) benchParts(u, v + (u < -20 ? 2 : 0), 0, 3, stone, wood);
    benchParts(-27.5, 1, Math.PI / 2, 3, stone, wood); benchParts(-25, 1, Math.PI / 2, 3, stone, wood);
    benchParts(20, -5.5, Math.PI / 2, 3, stone, wood); benchParts(17.6, -7.6, 0.3, 3, stone, wood);
    // globe lamps: a black fluted post on a flared foot, one white ball
    for (const [u, v] of [[-16.2, 8.6], [-9, 13.5], [-16.5, 22], [12, -21], [-4, -22.6], [-20, -24.5], [18.5, -30]]) {
      const y = gy(F, u, v);
      black.push(cyl(u, v, 0.2, 0.09, y - 0.1, y + 0.75, 6), cyl(u, v, 0.075, 0.06, y + 0.75, y + 3.9, 5), cyl(u, v, 0.05, 0.12, y + 3.9, y + 4.05, 5));
      white.push(globe(u, y + 4.32, v, 0.3));
      post(F, u, v, 0.2);
    }
    // the restored 1970s fixtures: a thin black pole with a spray of clear globes on short arms
    for (const [u, v] of [[20, -8.6], [-24.5, -6.5], [3, 6.2]]) {
      const y = gy(F, u, v);
      black.push(cyl(u, v, 0.13, 0.07, y, y + 6.2, 5));
      for (let k = 0; k < 6; k++) {
        const a = k * Math.PI / 3 + 0.35, Y = y + 5.2 + (k % 3) * 0.55, du = Math.cos(a) * 0.5, dv = Math.sin(a) * 0.5;
        clear.push(globe(u + du, Y, v + dv, 0.24));
        black.push(box(u + Math.min(du, 0) - 0.02, u + Math.max(du, 0) + 0.02, Y - 0.02, Y + 0.02, v + Math.min(dv, 0) - 0.02, v + Math.max(dv, 0) + 0.02));
      }
      post(F, u, v, 0.2);
    }
    // stairs up the bowl with landings and black pipe rails: south lawn (OSM -299,166 to -302,180) and the north-east corner
    const stair = (u0, v0, v1, w) => {
      const dir = Math.sign(v1 - v0), n = Math.round(Math.abs(v1 - v0) / 0.42), yTop = gy(F, u0, v1), rise = yTop - 0.02;
      const land = i => i >= 7 && i < 10 || i >= n - 9 && i < n - 6, risers = Array.from({ length: n }, (_, i) => !land(i)).filter(Boolean).length, dy = rise / risers;
      let y = 0.02;
      const railPts = [];
      for (let i = 0; i < n; i++) {
        if (!land(i)) y += dy;
        const a = v0 + dir * i * 0.42, b = a + dir * 0.42;
        step.push(box(u0 - w / 2, u0 + w / 2, y - 0.6, y, Math.min(a, b), Math.max(a, b)));
        if (i % 3 === 0 || i === n - 1) railPts.push([(a + b) / 2, y]);
      }
      for (const s of [-1, 1]) for (let i = 0; i < railPts.length; i++) {
        const [v, yy] = railPts[i], u = u0 + s * (w / 2 + 0.05);
        black.push(cyl(u, v, 0.03, 0.03, yy, yy + 0.95, 4));
        if (i) {
          const [pv, py] = railPts[i - 1], L = Math.hypot(v - pv, yy - py);
          black.push(new THREE.CylinderGeometry(0.03, 0.03, L, 4).rotateX(Math.atan2(v - pv, yy - py)).translate(u, (yy + py) / 2 + 0.95, (v + pv) / 2));
        }
      }
    };
    stair(-12.6, 6.3, 20.5, 3.4);
    stair(15.8, -15.8, -27.5, 4.2);
    putAll(F, stone, '#c9c4b6');
    putAll(F, wood, '#9a6b45');
    putAll(F, black, '#23262a');
    putAll(F, white, ['#d8dadc', '#ffffff', 2, 8]);
    putAll(F, clear, ['#aab4b8', '#e6eef0', 2, 8]);
    putAll(F, step, '#d3cdbf');
  }

  // ------------------------------------------------------------------ hand facades
  // Single quads in frame coordinates, binned by colour and flushed into the chunks: a wall with real reveals costs a
  // fraction of what boxes would. A wall is a plane with an outward normal; s runs along it, d is outward from it.
  function facadeKit(F) {
    const bins = new Map();
    const emit = (col, ps, n) => { let b = bins.get(col); if (!b) bins.set(col, b = { p: [], n: [] }); for (const q of ps) { b.p.push(q[0], q[1], q[2]); b.n.push(n[0], n[1], n[2]); } };
    const Q = (col, a, b, c, d, n) => {
      const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const x = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
      emit(col, x[0] * n[0] + x[1] * n[1] + x[2] * n[2] >= 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c], n);
    };
    const Bx = (col, u0, u1, y0, y1, v0, v1, bottom = true) => {
      Q(col, [u0, y0, v1], [u1, y0, v1], [u1, y1, v1], [u0, y1, v1], [0, 0, 1]);
      Q(col, [u0, y0, v0], [u1, y0, v0], [u1, y1, v0], [u0, y1, v0], [0, 0, -1]);
      Q(col, [u1, y0, v0], [u1, y0, v1], [u1, y1, v1], [u1, y1, v0], [1, 0, 0]);
      Q(col, [u0, y0, v0], [u0, y0, v1], [u0, y1, v1], [u0, y1, v0], [-1, 0, 0]);
      Q(col, [u0, y1, v0], [u1, y1, v0], [u1, y1, v1], [u0, y1, v1], [0, 1, 0]);
      if (bottom) Q(col, [u0, y0, v0], [u1, y0, v0], [u1, y0, v1], [u0, y0, v1], [0, -1, 0]);
    };
    const wallV = (v, sg) => ({ at: (s, y, d) => [s, y, v + sg * d], n: [0, 0, sg], sv: [1, 0, 0], uv: (s, d) => [s, v + sg * d] });
    const wallU = (u, sg) => ({ at: (s, y, d) => [u + sg * d, y, s], n: [sg, 0, 0], sv: [0, 0, 1], uv: (s, d) => [u + sg * d, s] });
    const front = (w, col, s0, s1, y0, y1, d = 0) => Q(col, w.at(s0, y0, d), w.at(s1, y0, d), w.at(s1, y1, d), w.at(s0, y1, d), w.n);
    // a rectangle minus holes {s0, s1, y0, y1}: rect(a, b, y0, y1) for what is left, in columns
    const pierce = (rect, s0, s1, y0, y1, holes) => {
      const xs = [...new Set([s0, s1, ...holes.flatMap(h => [h.s0, h.s1])])].filter(x => x >= s0 && x <= s1).sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i++) {
        const a = xs[i], b = xs[i + 1]; let y = y0;
        for (const h of holes.filter(h => h.s0 <= a && h.s1 >= b).sort((p, q) => p.y0 - q.y0)) { if (h.y0 > y) rect(a, b, y, h.y0); y = Math.max(y, h.y1); }
        if (y < y1) rect(a, b, y, y1);
      }
    };
    // the four sides of an opening, from depth d0 back to d1 (d1 < d0)
    const reveal = (w, col, h, d0, d1, sill = true) => {
      const j = (s, dir) => Q(col, w.at(s, h.y0, d0), w.at(s, h.y0, d1), w.at(s, h.y1, d1), w.at(s, h.y1, d0), w.sv.map(x => x * dir));
      const l = (y, dir) => Q(col, w.at(h.s0, y, d0), w.at(h.s1, y, d0), w.at(h.s1, y, d1), w.at(h.s0, y, d1), [0, dir, 0]);
      j(h.s0, 1); j(h.s1, -1); l(h.y1, -1); if (sill) l(h.y0, 1);
    };
    const flush = () => {
      for (const [col, b] of bins) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3)); put(F, g, col); }
      bins.clear();
    };
    return { Q, Bx, wallV, wallU, front, pierce, reveal, flush };
  }
  // An eave ring sloping up to an inset ring, with a flat roof of its own colour on top. Works on notched footprints.
  function ringRoof(ch, ring, y, inset, rise, col, eave, capCol) {
    const o = ccw(ring), eo = offsetRing(o, eave, 1), inn = offsetRing(o, inset, -1), ts = [];
    for (let i = 0; i < o.length; i++) {
      const j = (i + 1) % o.length;
      ts.push(...quadT([eo[i][0], y, eo[i][1]], [eo[j][0], y, eo[j][1]], [inn[j][0], y + rise, inn[j][1]], [inn[i][0], y + rise, inn[i][1]]));
    }
    put({ ...W0, ch }, triGeo(ts, 1), col);
    ctx.cap(ch, [inn], y + rise, col3(capCol)); count(inn.length);
    return { o, eo, inn };
  }
  // Arch-shaped outline pieces in (u, y), extruded along v.
  const archBand = (rIn, rOut, spring, v, dep, seg = 16) => {
    const sh = new THREE.Shape(); sh.moveTo(rOut, spring);
    for (let k = 1; k <= seg; k++) { const a = k / seg * Math.PI; sh.lineTo(Math.cos(a) * rOut, spring + Math.sin(a) * rOut); }
    sh.lineTo(-rIn, spring);
    for (let k = 1; k <= seg; k++) { const a = Math.PI - k / seg * Math.PI; sh.lineTo(Math.cos(a) * rIn, spring + Math.sin(a) * rIn); }
    sh.closePath();
    return new THREE.ExtrudeGeometry(sh, { depth: dep, bevelEnabled: false }).translate(0, 0, v);
  };
  const archDisc = (r, spring, y0, seg = 16) => { // a flat round-headed shape (+v facing)
    const sh = new THREE.Shape(); sh.moveTo(-r, y0); sh.lineTo(r, y0); sh.lineTo(r, spring);
    for (let k = 1; k <= seg; k++) { const a = k / seg * Math.PI; sh.lineTo(Math.cos(a) * r, spring + Math.sin(a) * r); }
    sh.closePath(); return new THREE.ShapeGeometry(sh);
  };
  // A footprint in (u, v) raised into a prism from y0 to y1.
  const prism = (pts, y0, y1) => {
    const sh = new THREE.Shape(); sh.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) sh.lineTo(p[0], p[1]); sh.closePath();
    return new THREE.ExtrudeGeometry(sh, { depth: y1 - y0, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, y1, 0);
  };
  // Word-shaped dashes standing in for lettering at reading distance.
  const lettering = (K, w, col, text, sc, y, h, d = 0.1) => {
    const cw = h * 0.82, n = text.length;
    [...text].forEach((l, i) => { if (l !== ' ') K.front(w, col, sc + (i - (n - 1) / 2) * cw - cw * 0.36, sc + (i - (n - 1) / 2) * cw + cw * 0.36, y, y + h, d); });
  };

  // ================================================================== Memorial Auditorium, Cubberley
  // Memorial Auditorium (Bakewell & Brown, 1937; "Memorial Hall" in OSM). LiDAR: stage fly tower to 27 m (eave ~21.5),
  // auditorium and central front block roofs at ~17-18, side wing roofs ~12-13, low backstage wings.
  // The south front, from Commons "Stanford Memorial Auditorium.jpg", "... from above.jpg" (2019-ish, from Hoover Tower),
  // "Memorial Hall - panoramio.jpg" and "Stanford University (2018) - 01.jpg": plain buff stucco, no columns. A gabled
  // portal with one deep round arch in a moulded ring on impost blocks; inside the vault an oculus over an arched
  // door, and a lantern on a long chain. Behind it a taller central block with four small windows, then buttressed
  // side blocks, then lower wings, and tile lean-tos either side of the portal with white 6-over-6 sashes. In front a
  // paved terrace, a flared bowed flight between stone cheeks, a ramp with a black picket rail on the west. Heights
  // scaled from the 2018 photo (central block 12.8 m wide = 30.5 px/m). The plaza fountain is 'memAud' in the presets.
  function memAud() {
    const b = byId.get('w232805722'); if (!b) return;
    begin('memAud');
    const F = frame(325, -172, 14.6, b.g), W = '#dcbf88', W2 = '#cfb27b', TR = '#e6d09f', TILE = '#b85c3d', GL = '#2b3038', SASH = '#efe8d6', DK = '#26282b';
    const STONE = '#d9cba9', STEP = '#d4c7a8', K = facadeKit(F);
    const S = (o = {}) => style({ wall: W, roof: TILE, trim: TR, glass: GL, win: { type: 'punched', w: 1.1, h: 1.6, sp: 3.4, sill: 1.2 }, floorH: 4.2, base: { h: 0.9, col: W2 }, cornice: { h: 0.5, col: TR }, ...o });
    const NONE = { type: 'none' };
    const fv = v => K.wallV(v, 1);
    // a stucco plate on a block's face with recessed windows: the block stays behind as the back of the wall
    const plate = (w, s0, s1, y0, y1, wins, col = W, d = 0.42) => { // glass 0.16 clear of the block, or separateCoplanar buries it
      K.pierce((a, c, p, q) => K.front(w, col, a, c, p, q, d), s0, s1, y0, y1, wins);
      for (const h of wins) { K.reveal(w, W2, h, d, 0.16); K.front(w, GL, h.s0, h.s1, h.y0, h.y1, 0.16); }
    };
    const sash = (w, h) => { // white frame with glazing bars, 6-over-6
      const mid = (h.y0 + h.y1) / 2, t = 0.05, dz = 0.27;
      K.front(w, SASH, h.s0, h.s1, mid - 0.05, mid + 0.05, dz + 0.02);
      for (const y of [h.y0 + 0.04, h.y1 - 0.04]) K.front(w, SASH, h.s0, h.s1, y - 0.04, y + 0.04, dz + 0.02);
      for (const k of [0, 1, 2, 3]) { const x = h.s0 + (h.s1 - h.s0) * k / 3; K.front(w, SASH, x - t, x + t, h.y0, h.y1, dz); }
      for (const f of [1 / 6, 2 / 6, 4 / 6, 5 / 6]) { const y = h.y0 + (h.y1 - h.y0) * f; K.front(w, SASH, h.s0, h.s1, y - 0.025, y + 0.025, dz + 0.02); }
    };
    const win = (u, y0, y1, hw) => ({ s0: u - hw, s1: u + hw, y0, y1 });

    // ---- back of house and the hall (the hall's roof: a wide tile ring round a flat membrane, as seen from the air)
    block(F, -15, 14, -35, -15, 21.5, S({ win: NONE }), { hip: 5.5 });
    block(F, -14, 14, -15, 26, 14, S({ win: NONE }), 'none');
    ringRoof(F.ch, F.R(-14, 14, -15, 26), F.g + 14, 7, 3.5, TILE, 0.6, '#9a8a73');
    const clere = FX({ type: 'punched', w: 0.9, h: 1.2, sp: 3, sill: 0.2, fh: 2.4, glass: GL, trim: TR });
    face(F, [14.12, -15], [14.12, 12], 10.6, 12.2, W, clere); face(F, [-14.12, 12], [-14.12, -15], 10.6, 12.2, W, clere);
    for (const s of [-1, 1]) {
      const a = s < 0 ? -21 : 14, z = s < 0 ? -14 : 21;
      block(F, a, z, 12, 28.3, 10.2, S({ win: NONE }), { hip: 2 });
      block(F, s < 0 ? -20 : 14, s < 0 ? -14 : 20, -10, 12, 6, S({ win: { type: 'punched', w: 1.4, h: 2.2, sp: 3.4, sill: 1.0 } }), 'flat');
      block(F, s < 0 ? -33 : 15, s < 0 ? -15 : 35, -40, -10, 9, S({ win: { type: 'punched', w: 1.2, h: 1.6, sp: 3.6, sill: 1.2 } }), { hip: 1.6 });
    }
    block(F, -13, 14, -46, -35, 8, S(), 'flat');
    // ---- central block, projecting with its own hip nose into the hall roof
    block(F, -6.4, 6.4, 14, 27.5, 14.1, S({ win: NONE }), 'none');
    hip(F, -6.4, 6.4, 14, 27.5, 14.1, 2.6, TILE, 0.6);
    plate(fv(27.5), -6.4, 6.4, 9.5, 13.55, [-3.9, -1.9, 1.9, 3.9].map(u => win(u, 11.9, 12.95, 0.25)));
    for (const u of [-3.9, -1.9, 1.9, 3.9]) { K.front(fv(27.5), SASH, u - 0.03, u + 0.03, 11.9, 12.95, 0.27); K.front(fv(27.5), SASH, u - 0.25, u + 0.25, 12.4, 12.45, 0.3); }
    // ---- side blocks and wings: small high windows, buttresses, one large sash low down, the eave scuppers
    for (const s of [-1, 1]) {
      const m = (x, y) => (s < 0 ? [-y, -x] : [x, y]); // mirror a span
      const [a0, a1] = m(6.4, 14);
      plate(fv(26), a0, a1, 3, 13.45, [win(s * 7.3, 7.4, 8.5, 0.25), win(s * 10.6, 7.4, 8.5, 0.25)]);
      const [c0, c1] = m(11.4, 13.8);
      K.Bx(W, c0, c1, 2, 10, 26.42, 26.95, false);
      const [d0, d1] = m(5.25, 6.3); K.Bx(W2, d0, d1, 1, 12, 27.92, 28.3, false);
      const [e0, e1] = m(14, 21), big = win(s * 17.5, 0.7, 3, 0.6);
      plate(fv(28.3), e0, e1, -1, 9.65, [win(s * 15.3, 7.1, 8.2, 0.25), big]);
      sash(fv(28.3), big);
      for (const u of [s * 3, s * 8.6, s * 12.5, s * 17.8]) { const v = Math.abs(u) > 14 ? 28.6 : Math.abs(u) > 6.4 ? 26.3 : 27.8, y = Math.abs(u) > 14 ? 9.8 : 13.6; K.Bx(DK, u - 0.09, u + 0.09, y - 0.4, y, v, v + 0.25, true); }
      // tile lean-to against the hall, either side of the portal, on a low wall with two tall sashes
      const [l0, l1] = m(5.25, 13.2);
      block(F, l0, l1, 26, 31, 3.1, S({ win: NONE, cornice: null, base: null }), 'none');
      const lean = [win(s * 7.9, 0.7, 2.75, 0.55), win(s * 11.6, 0.7, 2.75, 0.55)];
      plate(fv(31), l0, l1, -1, 3.1, lean); lean.forEach(h => sash(fv(31), h));
      const out = s * 13.8, ri = s * 11.7, inn = s * 5.25, ey = 3.05, ry = 4.7, ev = 31.6, rv = 26.1;
      K.Q(TILE, [inn, ey, ev], [out, ey, ev], [ri, ry, rv], [inn, ry, rv], [0, 0.96, 0.29]);
      K.Q(TILE, [out, ey, ev], [out, ey, rv], [ri, ry, rv], [ri, ry, rv], [s * 0.62, 0.78, 0]);
      K.Bx('#c9ad78', Math.min(inn, out), Math.max(inn, out), 2.95, 3.05, 31, ev, true);
    }
    // ---- the portal: an arch cut through a block 4.5 m deep, gable on top
    const OUT = 5.25, AR = 2.45, SP = 6.6, Fp = frame(...F.P(0, 30), 14.6 + 90, b.g);
    { const sh = new THREE.Shape(); sh.moveTo(-OUT, -1.5); sh.lineTo(-AR, -1.5); sh.lineTo(-AR, SP);
      for (let k = 1; k < 18; k++) { const a = Math.PI - k / 18 * Math.PI; sh.lineTo(Math.cos(a) * AR, SP + Math.sin(a) * AR); }
      sh.lineTo(AR, SP); sh.lineTo(AR, -1.5); sh.lineTo(OUT, -1.5); sh.lineTo(OUT, 10.1); sh.lineTo(-OUT, 10.1); sh.closePath();
      put(F, new THREE.ExtrudeGeometry(sh, { depth: 4.5, bevelEnabled: false }).translate(0, 0, 28), [W2, W, 0, 7]); }
    gable(Fp, -2.5, 2.5, -OUT, OUT, 10.1, 2.25, TILE, W, 0.4);
    // buff soffit under the raking eaves, so the gable shows a thin tile lip from below, not a red band
    for (const s of [-1, 1]) K.Q(W2, [s * (OUT + 0.4), 9.76, 27.1], [0, 12.33, 27.1], [0, 12.33, 32.92], [s * (OUT + 0.4), 9.76, 32.92], [0, -1, 0]);
    put(F, archBand(2.95, 3.7, SP, 32.5, 0.24), TR);   // the moulded ring
    put(F, archBand(AR, 2.95, SP, 32.5, 0.11), W);     // and its inner step
    for (const s of [-1, 1]) {
      const [a0, a1] = s < 0 ? [-4.1, -AR] : [AR, 4.1];
      K.Bx(TR, a0, a1, 6.2, 6.6, 32.5, 32.85); K.Bx(TR, a0 - (s < 0 ? 0.1 : 0), a1 + (s > 0 ? 0.1 : 0), 6.5, 6.66, 32.5, 32.95); // impost block and cap
    }
    // the back wall of the vault: oculus above, a moulded arched door below
    const TF = 1.2; // terrace floor above the plaza
    put(F, archDisc(AR + 0.15, SP, TF - 0.1).translate(0, 0, 28.02), W2); // oversize: its edge sits inside the vault's solid
    put(F, archBand(1.72, 2.12, 3.6, 28.02, 0.2), TR);
    K.Bx(TR, -2.12, -1.72, TF, 3.6, 28.02, 28.22, false); K.Bx(TR, 1.72, 2.12, TF, 3.6, 28.02, 28.22, false);
    put(F, archDisc(1.72, 3.6, TF, 12).translate(0, 0, 28.13), '#1f242c');
    K.Bx('#4c2f22', -1.72, 1.72, TF, 3.45, 28.02, 28.26, false);
    for (const u of [-1.15, 0, 1.15]) K.Bx('#21252b', u - 0.42, u + 0.42, TF + 1.05, 3.32, 28.02, 28.3, false); // glazed door panels
    for (const u of [-1.15, -0.73, 0, 0.73, 1.15, 0.42, -0.42]) K.Bx('#6a4630', u - 0.03, u + 0.03, TF + 1.05, 3.32, 28.02, 28.34, false);
    for (const y of [TF + 1.6, TF + 1.25]) K.Bx('#6a4630', -1.57, 1.57, y - 0.03, y + 0.03, 28.02, 28.36, false);
    K.Bx('#6a4630', -1.72, 1.72, 3.45, 3.6, 28.13, 28.4, false);
    for (const a of [0.45, 0.9, 1.35, 1.8, 2.25, 2.7]) { const c = Math.cos(a), sn = Math.sin(a); K.Q('#6a4630', [c * 0.3 - sn * 0.03, 3.6 + sn * 0.3 + c * 0.03, 28.28], [c * 0.3 + sn * 0.03, 3.6 + sn * 0.3 - c * 0.03, 28.28], [c * 1.72 + sn * 0.03, 3.6 + sn * 1.72 - c * 0.03, 28.28], [c * 1.72 - sn * 0.03, 3.6 + sn * 1.72 + c * 0.03, 28.28], [0, 0, 1]); }
    put(F, new THREE.CircleGeometry(0.62, 14).translate(0, 7.35, 28.16), '#20262f');
    put(F, archBand(0.62, 0.86, 7.35, 28.02, 0.26, 10), TR); put(F, archBand(0.62, 0.86, 7.35, 28.02, 0.26, 10).rotateZ(Math.PI).translate(0, 14.7, 0), TR);
    K.Bx('#6a4630', -0.62, 0.62, 7.32, 7.38, 28.1, 28.26, false); K.Bx('#6a4630', -0.03, 0.03, 6.73, 7.97, 28.1, 28.26, false);
    // the lantern on its chain, hung from the crown of the vault
    const LV = 30.1;
    K.Bx(DK, -0.022, 0.022, 4.62, SP + AR - 0.02, LV - 0.022, LV + 0.022, false);
    put(F, cyl(0, LV, 0.2, 0.27, 3.72, 4.42, 6, false), '#efd98f');
    put(F, cyl(0, LV, 0.28, 0.05, 4.42, 4.66, 6, false), DK); put(F, cyl(0, LV, 0.08, 0.21, 3.58, 3.72, 6, false), DK);
    for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2, x = Math.cos(a) * 0.26, z = LV + Math.sin(a) * 0.26; K.Bx(DK, x - 0.012, x + 0.012, 3.72, 4.42, z - 0.012, z + 0.012, false); }
    solid(F, -OUT, -AR, 28, 32.5); solid(F, AR, OUT, 28, 32.5); addSeg(...F.P(-AR, 28.2), ...F.P(AR, 28.2));
    // address on the pier left of the arch
    lettering(K, fv(32.5), '#3b3429', 'MEMORIAL', -3.75, 2.82, 0.14, 0.11); lettering(K, fv(32.5), '#3b3429', 'AUDITORIUM', -3.75, 2.6, 0.14, 0.11); lettering(K, fv(32.5), '#3b3429', '551', -3.75, 2.38, 0.14, 0.11);
    // ---- terrace, seven bowed treads between flared cheeks, the ramp and its rail
    K.Bx('#c3ad8e', -6.8, 6.8, -1, TF, 32.5, 37.5, false);
    K.Bx('#b8a283', -AR, AR, -1, TF, 28, 32.5, false);
    for (const s of [-1, 1]) { const [a0, a1] = s < 0 ? [-6.3, -2.4] : [2.4, 6.3]; K.Bx('#a78a68', a0, a1, TF, TF + 0.09, 33, 37, false); }
    const treads = [];
    for (let i = 0; i < 7; i++) {
      const hw = 3.95 + i * 0.3, v0 = 37.4, v1 = 37.5 + (i + 1) * 0.5, pts = [[-hw, v0], [hw, v0]];
      for (let k = 0; k <= 8; k++) { const t = 1 - k / 4, u = t * hw; pts.push([u, v1 + 0.45 * (1 - t * t)]); }
      treads.push(prism(pts, -1, TF - (i + 1) * 0.15));
    }
    putAll(F, treads, STEP);
    for (const s of [-1, 1]) {
      // the west cheek stops at the flight, leaving the terrace open to the ramp; the east one runs back to the building
      putAll(F, [prism(s < 0 ? [[-3.95, 37.4], [-6, 41.7], [-7.5, 41.7], [-7.1, 37.4]] : [[3.95, 37.4], [6, 41.7], [7.5, 41.7], [6.8, 32.5], [6, 32.5], [6, 37.4]], -1, TF + 0.55)], STONE);
      for (const u of [s * 1.3]) { // pipe rails down the flight
        const y = v => TF + 0.95 - (v - 37.5) * 0.3, V = [37.5, 39, 40.6];
        K.Q(DK, [u - 0.03, y(37.5), 37.5], [u + 0.03, y(37.5), 37.5], [u + 0.03, y(41), 41], [u - 0.03, y(41), 41], [0, 0.96, 0.29]);
        K.Q(DK, [u, y(37.5) - 0.07, 37.5], [u, y(37.5), 37.5], [u, y(41), 41], [u, y(41) - 0.07, 41], [s, 0, 0]);
        for (const v of V) K.Bx(DK, u - 0.025, u + 0.025, y(v) - 1, y(v), v - 0.025, v + 0.025, false);
      }
    }
    // the west ramp along the front, level with the terrace at its east end (rail from the photos; its run is inferred)
    { const R0 = -21, R1 = -6.8, V0 = 33.6, V1 = 36.2, y0 = 0.12;
      K.Q('#cfc4aa', [R0, y0, V0], [R1, TF, V0], [R1, TF, V1], [R0, y0, V1], [-0.08, 1, 0]);
      K.Q('#c6b99f', [R0, -1, V1], [R1, -1, V1], [R1, TF, V1], [R0, y0, V1], [0, 0, 1]);
      K.Q('#c6b99f', [R0, -1, V0], [R1, -1, V0], [R1, TF, V0], [R0, y0, V0], [0, 0, -1]);
      const y = u => y0 + (TF - y0) * (u - R0) / (R1 - R0), RV = V1 + 0.03;
      K.Q(DK, [R0, y(R0) + 1, RV], [R1, TF + 1, RV], [R1, TF + 1.05, RV], [R0, y(R0) + 1.05, RV], [0, 0, 1]);
      K.Q(DK, [R0, y(R0) + 0.16, RV], [R1, TF + 0.16, RV], [R1, TF + 0.2, RV], [R0, y(R0) + 0.2, RV], [0, 0, 1]);
      for (let u = R0; u <= R1; u += 0.55) K.front(K.wallV(RV, 1), DK, u - 0.018, u + 0.018, y(u) + 0.15, y(u) + 1.02, 0.01); }
    // ---- the pair of black lanterns either side of the flight, out on the plaza
    { const poles = [], glass = [], caps = [];
      for (const u of [-14, 14]) { const v = 44, y = gy(F, u, v);
        poles.push(cyl(u, v, 0.1, 0.075, y, y + 3.55, 8), cyl(u, v, 0.2, 0.13, y, y + 0.7, 8));
        glass.push(cyl(u, v, 0.14, 0.24, y + 3.55, y + 4.2, 6));
        caps.push(cyl(u, v, 0.28, 0.04, y + 4.2, y + 4.5, 6), cyl(u, v, 0.09, 0.14, y + 3.48, y + 3.56, 6));
        post(F, u, v, 0.18); }
      putAll(F, poles, DK); putAll(F, caps, DK); putAll(F, glass, '#f3e7c3'); }
    // ---- safety rails up the hips of the hall roof (they read on the skyline in every photo)
    { const R = '#77756e';
      for (const s of [-1, 1]) {
        const A = [s * 13.4, 15.45, 25.4], B = [s * 7.6, 18.2, 19.6], L = t => A.map((a, i) => a + (B[i] - a) * t);
        K.Q(R, A, [A[0], A[1] + 0.06, A[2]], [B[0], B[1] + 0.06, B[2]], B, [0.7, 0, 0.7]);
        K.Q(R, A, [A[0], A[1] + 0.06, A[2]], [B[0], B[1] + 0.06, B[2]], B, [-0.7, 0, -0.7]);
        for (const t of [0, 0.25, 0.5, 0.75, 1]) { const p = L(t); K.Bx(R, p[0] - 0.025, p[0] + 0.025, p[1] - 1, p[1], p[2] - 0.025, p[2] + 0.025, false); }
      } }
    K.flush();
    // (the plaza fountain in front, a round basin with a high centre jet, is fountain-presets.js 'memAud')
  }

  // ================================================================== Traitel Building (Hoover Institution)
  // David & Joan Traitel Building (William Rawn Associates with CAW, 2017; address 435). Photos: Rawn project page
  // (traitel-0262 the entry walk, 0157 the court, 1155 the terrace), Stanford Daily 2018 (the NW corner, joints and
  // grey base at dusk), hoover.org 6_front (the west end under construction, 5_entrance, 9_dsc_7325 the link glass),
  // Esri imagery (roof plan, notches, court). Pale limestone in ashlar courses over a grey granite base; two tall
  // storeys with a heavy belt course and flat stone cornice; narrow piers and big black-framed grids on the long north
  // side; on the west end one big grid then panels of slits, narrow windows and small squares. A recessed third storey
  // of dark glass behind terraces, under a deep black soffit and a clay tile perimeter roof round a flat centre. North:
  // a stone-and-glass pavilion under a black metal hip, a glass link with its entrance canopy, a timber trellis on the
  // court side. Heights: vanishing-point measure of traitel-0262 (camera height 1.6 m) against LiDAR (median 13.4, top
  // 16.3). No ground photo of the south or east sides: they reuse the west end's vocabulary and are inferred.
  function traitel() {
    const b = byId.get('w545210038'); if (!b) return;
    begin('traitel');
    const F = frame(170, -6.4, 14.9, b.g), K = facadeKit(F), { Q, Bx, front, wallV, wallU, pierce, reveal } = K;
    const ST1 = '#f4eddf', ST2 = '#f0e8d9', ST3 = '#ece3d2', JT = '#c7bea9', REV = '#d8cfbc', CORN = '#f8f2e6', GRANITE = '#96958f', STEEL = '#15181b', SOFFIT = '#1b1e21';
    const TILE = '#bb6040', METAL = '#34383c', WOOD = '#c08a4d', DECK = '#c9c5ba', CONC = '#d9d0bc';
    const GH = 4.75, BELT0 = 5.15, BELT1 = 5.7, UL = 6.3, UH = 9.45, TOP0 = 10.15, TOP1 = 10.6, RECESS = -0.55, BOT = -1.2;
    const gfx = (sp, fh) => FX({ type: 'curtain_wall', w: 1, h: fh - 1, sp, sill: 0, fh, glass: '#26323d', trim: STEEL });
    // ashlar: 0.72 m courses of 1.5 m blocks in running bond, three close stone tones, thin dark joints, granite below.
    // Blocks and joints are side-by-side quads, never overlays, so nothing has to stand proud of the wall.
    const stone = (w, a, c, y0, y1, d = 0) => {
      const B0 = 0.62, H = 0.72, BL = 1.5, TONES = [ST1, ST2, ST3];
      if (y0 < B0) front(w, GRANITE, a, c, y0, Math.min(B0, y1), d);
      const yy = Math.max(y0, B0); if (yy >= y1) return;
      for (let k = Math.floor((yy - B0) / H + 1e-4); ; k++) {
        const r0 = Math.max(yy, B0 + k * H), top = B0 + (k + 1) * H, r1 = Math.min(y1, top); if (r0 >= y1) break;
        const jt = r1 === top && r1 < y1 ? 0.035 : 0, off = k % 2 ? BL / 2 : 0;
        if (jt) front(w, JT, a, c, r1 - jt, r1, d);
        for (let n = Math.floor((a - off) / BL), s = a; s < c - 1e-3; n++) {
          const e = Math.min(c, off + (n + 1) * BL), full = e < c;
          front(w, TONES[Math.abs(n * 7 + k * 13) % 3], s, full ? e - 0.03 : e, r0, r1 - jt, d);
          if (full) front(w, JT, e - 0.03, e, r0, r1 - jt, d);
          s = e;
        }
      }
    };
    // a glass plane behind the openings, with the shader's sky reflection and night glow
    const glassWall = (w, s0, s1, y0, y1, d, fx) => {
      let A = w.uv(s0, d), Bb = w.uv(s1, d); const du = Bb[0] - A[0], dv = Bb[1] - A[1];
      if (dv * w.n[0] + -du * w.n[2] < 0) [A, Bb] = [Bb, A];
      face(F, A, Bb, y0, y1, '#26323d', fx, y0);
    };
    // ---- the two stone storeys: each side is a list of openings, everything else is pier
    const big = (w, a, c) => {
      const hs = [{ s0: a, s1: c, y0: BOT, y1: GH }, { s0: a, s1: c, y0: UL, y1: UH }], mid = (a + c) / 2;
      for (const [y0, y1, rows] of [[BOT, GH, [2.2, 3.05, 3.9]], [UL, UH, [7.05, 7.85, 8.65]]]) {
        for (const x of [a + 0.06, mid, c - 0.06]) front(w, STEEL, x - (x === mid ? 0.09 : 0.06), x + (x === mid ? 0.09 : 0.06), y0, y1, RECESS + 0.12);
        for (const y of rows) front(w, STEEL, a, c, y - 0.05, y + 0.05, RECESS + 0.24);
      }
      return hs;
    };
    const panel = (w, a, c) => { // ground: a recessed panel under a lintel with two slits; upper: three windows, each with a small square above
      const n = c - a, hs = [{ s0: a, s1: c, y0: BOT, y1: 3.95 }];
      for (const f of [1 / 6, 1 / 2, 5 / 6]) { const x = a + n * f; hs.push({ s0: x - 0.42, s1: x + 0.42, y0: 6.3, y1: 8.45 }, { s0: x - 0.42, s1: x + 0.42, y0: 8.8, y1: 9.5 }); }
      const slits = [0.33, 0.67].map(f => ({ s0: a + n * f - 0.3, s1: a + n * f + 0.3, y0: 0.95, y1: 3.35 }));
      pierce((p, q, r, t) => stone(w, p, q, r, t, -0.3), a, c, BOT, 3.95, slits);
      slits.forEach(h => reveal(w, REV, h, -0.3, RECESS));
      return hs;
    };
    const sides = [
      [wallV(-28.6, -1), 0, 75, Array.from({ length: 18 }, (_, i) => ['big', 2.2 + i * 3.922, 2.2 + i * 3.922 + 2.9])],
      [wallU(0, -1), -28.6, 0, [['big', -26.6, -20], ['panel', -18, -11], ['panel', -9, -2.2]]],
      [wallV(0, 1), 0, 75, [['panel', 2.4, 8.9], ['big', 11, 17.5], ['panel', 19.5, 26], ['big', 28, 34.5], ['panel', 36.5, 43], ['big', 45, 51.5], ['panel', 53.5, 60], ['big', 62, 68.5]]],
      [wallU(75, 1), -28.6, 0, [['big', -26.6, -20], ['panel', -18, -2.2]]],
    ];
    for (const [w, s0, s1, ops] of sides) {
      const holes = ops.flatMap(([k, a, c]) => (k === 'big' ? big : panel)(w, a, c));
      pierce((a, c, y0, y1) => stone(w, a, c, y0, y1), s0, s1, BOT, TOP0, holes);
      holes.forEach(h => reveal(w, REV, h, 0, RECESS, h.y0 > 0));
      glassWall(w, s0, s1, BOT, TOP0, RECESS, gfx(2.45, 11.4));
    }
    solid(F, 0, 75, -28.6, 0);
    const band = (col, y0, y1, p) => {
      Bx(col, -p, 75 + p, y0, y1, -28.6 - p, -27.6); Bx(col, -p, 75 + p, y0, y1, -1, p);
      Bx(col, -p, 1, y0, y1, -27.6, -1); Bx(col, 74, 75 + p, y0, y1, -27.6, -1);
    };
    band(CORN, BELT0, BELT1, 0.18); band(CORN, TOP0, TOP1, 0.14);
    Q(DECK, [1, TOP1, -27.6], [74, TOP1, -27.6], [74, TOP1, -1], [1, TOP1, -1], [0, 1, 0]);
    // ---- recessed glass storey, deep black soffit, tile round a flat centre; the plan's two terrace notches from the air
    const G = F.g, ring = [[0, -28.6], [47, -28.6], [47, -21.7], [63.4, -21.7], [63.4, -28.6], [75, -28.6], [75, 0], [23, 0], [23, -6], [11, -6], [11, 0], [0, 0]].map(p => F.P(...p));
    const { o, eo } = ringRoof(F.ch, ring, G + 13.6, 6.7, 2.2, TILE, 0.55, '#a9a9a2');
    const third = offsetRing(o, 2.3, -1);
    ctx.walls(F.ch, third, 1, G + TOP1, G + 13.25, G + TOP1, col3('#26323d'), gfx(2.45, 3.4));
    const so = []; for (let i = 0; i < o.length; i++) { const j = (i + 1) % o.length; so.push(...quadT([eo[i][0], G + 13.25, eo[i][1]], [eo[j][0], G + 13.25, eo[j][1]], [third[j][0], G + 13.25, third[j][1]], [third[i][0], G + 13.25, third[i][1]])); }
    put({ ...W0, ch: F.ch }, triGeo(so, -1), SOFFIT);
    ctx.walls(F.ch, eo, 1, G + 13.25, G + 13.6, G + 13.25, col3(SOFFIT));
    for (const [a, c, v0, v1] of [[24, 33, -19, -12], [40, 50, -14, -8], [54, 62, -14, -9]]) Bx('#b4b5ae', a, c, 15.8, 16.25, v0, v1, false); // plant on the flat roof
    // terrace rails and the timber trellis on the south terrace (Raisian Terrace; photo 2023)
    for (const [a, c, v] of [[47, 63.4, -28.35], [11, 23, -0.25]]) { Bx(STEEL, a, c, 11.55, 11.62, v - 0.03, v + 0.03, false); for (let u = a; u <= c; u += 2.4) Bx(STEEL, u - 0.025, u + 0.025, TOP1, 11.55, v - 0.025, v + 0.025, false); }
    for (let u = 11.5; u < 23; u += 0.95) Bx(WOOD, u - 0.07, u + 0.07, 13.05, 13.2, -5.5, -0.6);
    for (const u of [12, 22]) for (const v of [-0.8]) Bx('#34383c', u - 0.06, u + 0.06, TOP1, 13.05, v - 0.06, v + 0.06, false);
    // ---- east service annex: low, flat, pale parapet
    block(F, 75, 80.8, -23.2, -3.3, 4.6, style({ wall: ST2, roof: '#8b8d88', trim: CORN, glass: '#26323d', win: { type: 'none' }, base: { h: 0.6, col: GRANITE }, cornice: { h: 0.35, col: CORN } }), 'flat');
    // ---- the pavilion: glass box under a black hip, with a lower stone-and-glass aisle along the walk's side
    const WP = wallU(20.5, -1), EP = wallU(38.8, 1), P0 = -55.9, P1 = -36.4;
    glassWall(wallU(23.5, -1), P0, P1, BOT, 9.3, 0, gfx(3.2, 3.2));
    glassWall(wallV(P0, -1), 23.5, 38.8, BOT, 9.3, 0, gfx(3.2, 3.2));
    glassWall(EP, P0, P1, BOT, 9.3, 0, gfx(3.25, 12));
    glassWall(wallV(P1, 1), 23.5, 38.8, 8.2, 9.3, 0, gfx(3.2, 3.2));
    for (let k = 0; k <= 6; k++) { const v = P0 + k * 3.25; front(EP, STEEL, v - 0.07, v + 0.07, BOT, 9.3, 0.12); }
    for (const y of [2.7, 4.5, 5.8, 7.1, 8.2]) front(EP, STEEL, P0, P1, y - (y === 4.5 ? 0.16 : 0.05), y + (y === 4.5 ? 0.16 : 0.05), 0.24);
    Bx(SOFFIT, 22.8, 39.5, 9.0, 9.3, -56.6, -35.7);
    hip(F, 23.5, 38.8, P0, P1, 9.3, 2.1, METAL, 0.7);
    const openings = [{ s0: -52.7, s1: -46.2, y0: BOT, y1: 5.1 }, { s0: -44.9, s1: -37.7, y0: BOT, y1: 5.1 }];
    pierce((a, c, y0, y1) => stone(WP, a, c, y0, y1), -54, -36.4, BOT, 7.1, openings);
    openings.forEach(h => { reveal(WP, REV, h, 0, -0.5, false); const n = 4; for (let k = 0; k <= n; k++) { const v = h.s0 + (h.s1 - h.s0) * k / n; front(WP, STEEL, v - 0.05, v + 0.05, BOT, h.y1, -0.38); } for (const y of [2.5, 4.1]) front(WP, STEEL, h.s0, h.s1, y - 0.05, y + 0.05, -0.26); });
    glassWall(WP, -54, -36.4, BOT, 7.1, -0.5, gfx(1.6, 12));
    Bx(CORN, 20.35, 23.5, 7.1, 7.28, -54.15, -36.25);
    pierce((a, c, y0, y1) => stone(wallV(-36.4, 1), a, c, y0, y1), 20.5, 25, BOT, 7.1, []);
    pierce((a, c, y0, y1) => stone(wallV(-54, -1), a, c, y0, y1), 20.5, 23.5, BOT, 7.1, []);
    solid(F, 20.5, 38.8, P0, P1);
    // ---- the glass link: five bays, black band on top, entrance canopy on the walk side
    const LW = wallU(25, -1), LE = wallU(37.4, 1), L0 = -36.4, L1 = -28.6;
    for (const w of [LW, LE]) {
      glassWall(w, L0, L1, BOT, 7.6, 0, gfx(1.56, 12));
      for (let k = 0; k <= 5; k++) { const v = L0 + k * 1.56; front(w, STEEL, v - 0.06, v + 0.06, BOT, 7.6, 0.12); }
      for (const y of [3.3, 4.6, 5.9]) front(w, STEEL, L0, L1, y - 0.05, y + 0.05, 0.24);
    }
    Bx(SOFFIT, 24.8, 37.6, 7.6, 8.2, L0 - 0.1, L1); Bx(SOFFIT, 23.5, 25, 3.25, 3.75, -34.6, -30.4);
    for (const v of [-34.3, -32.5, -30.7]) front(LW, STEEL, v - 0.09, v + 0.09, BOT, 3.25, 0.13);
    solid(F, 25, 37.4, L0, L1);
    // ---- trellis on the court side: slats on two steel beams, slender posts
    for (let v = -55.2; v < -36.8; v += 0.62) Bx(WOOD, 38.9, 44.6, 4.5, 4.72, v - 0.15, v + 0.15);
    for (const u of [39.4, 44.1]) Bx(METAL, u - 0.07, u + 0.07, 4.28, 4.5, -55.4, -36.8);
    const posts = [];
    for (const v of [-54.5, -49, -43.5, -38]) { const y = gy(F, 44.1, v); posts.push(cyl(44.1, v, 0.09, 0.09, y, 4.5, 8)); post(F, 44.1, v, 0.14); }
    putAll(F, posts, METAL);
    // ---- the name block at the head of the walk and the saucer lamps along it (positions from the photos, by eye)
    { const SN = wallU(-8.4, -1), y = gy(F, -8.2, -39.5);
      Bx(CONC, -8.4, -7.9, y + 0.14, y + 1.45, -43.2, -36.2); Bx('#c6bca6', -8.5, -7.8, y - 0.5, y + 0.14, -43.3, -36.1);
      lettering(K, SN, '#3b3a36', 'HOOVER INSTITUTION', -39.7, y + 0.98, 0.21);
      lettering(K, SN, '#3b3a36', 'DAVID & JOAN TRAITEL BUILDING', -39.7, y + 0.58, 0.13);
      lettering(K, SN, '#7c7869', 'IDEAS DEFINING A FREE SOCIETY', -39.7, y + 0.78, 0.09);
      solid(F, -8.4, -7.9, -43.2, -36.2); }
    { const poles = [], discs = [], lit = [];
      for (const [u, v] of [[0, -35.7], [10, -35.7], [20, -35.7], [46, -46], [58, -38], [68, -50]]) { const y = gy(F, u, v);
        poles.push(cyl(u, v, 0.08, 0.07, y, y + 5.2, 8)); discs.push(cyl(u, v, 0.56, 0.5, y + 5.2, y + 5.28, 12, false)); lit.push(cyl(u, v, 0.34, 0.3, y + 5.16, y + 5.2, 10, false)); post(F, u, v, 0.14); }
      putAll(F, poles, '#2b3136'); putAll(F, discs, '#b9b8b0'); putAll(F, lit, '#f6ecc4'); }
    K.flush();
  }

  // ================================================================== Graduate School of Education (reopened fall 2025)
  // Three buildings round a concrete courtyard (ed.stanford.edu site plan, McCarthy handoff photos, Esri imagery).
  // Frame for all of them: world origin, u toward Meyer Green, v toward Barnum and Raikes.
  const GSE_OCHRE = '#d2b27a', GSE_OCHRE2 = '#c2a26a', GSE_DARK = '#25282e';
  const gseF = (g, u, v) => { const f = frame(0, 0, 14.6, g); f.ch = chunk(...f.P(u, v)); return f; };
  // Black-framed glass wall in the plane u = cu or v = cv: sky-reading curtain wall behind proud steel.
  function gseGlass(F, a, b, y0, y1, bays, rows, glassCol = '#26364a') {
    const nu = a[1] === b[1], fix = nu ? a[1] : a[0], s0 = nu ? a[0] : a[1], s1 = nu ? b[0] : b[1], fh = (y1 - y0) / rows;
    const out = nu ? Math.sign(s0 - s1) : Math.sign(s1 - s0); // the lit side of a -> b (see face())
    face(F, a, b, y0, y1, glassCol, FX({ type: 'curtain_wall', w: 1, h: fh, sp: Math.abs(s1 - s0) / bays, sill: 0, fh, glass: glassCol, trim: GSE_DARK }), y0);
    const steel = [], lo = Math.min(s0, s1), hi = Math.max(s0, s1), p = fix + out * 0.14, q = fix + out * 0.02;
    const bar = (l0, l1, m0, m1) => nu ? box(l0, l1, m0, m1, Math.min(p, q), Math.max(p, q)) : box(Math.min(p, q), Math.max(p, q), m0, m1, l0, l1);
    for (let i = 0; i <= bays; i++) { const t = lo + (hi - lo) * i / bays, w = i % 2 ? 0.05 : 0.1; steel.push(bar(t - w, t + w, y0, y1)); }
    for (let i = 0; i <= rows; i++) { const y = y0 + fh * i; steel.push(bar(lo, hi, y - 0.09, y + 0.09)); if (i < rows) steel.push(bar(lo, hi, y + fh * 0.72 - 0.035, y + fh * 0.72 + 0.035)); } // no transom above the top row (it floated over the roof)
    putAll(F, steel, GSE_DARK);
  }

  // The north building (Bakewell & Brown 1938, formerly Cubberley, now ANKO): an E of cement-plaster wings with tall
  // narrow windows under tile hips, a sandstone front block on Lasuen with a round-arched arcade on rusticated piers,
  // a tall window band and a corbelled cornice; the Forum's glass wall and rust-red trellis face the courtyard.
  function cubberley() {
    const b = byId.get('w232805663'); if (!b) return;
    begin('cubberley');
    const g = heightAt(...frame(0, 0, 14.6, 0).P(162, 70)), F = gseF(g, 180, 70), TILE = '#b4573a', STONE = '#d4c29c', STONE2 = '#c5b08a', JOINT = '#a3916f', CREAM ='#e6d6b0';
    const S = (o = {}) => style({ wall: GSE_OCHRE, roof: TILE, trim: '#e4cfa0', glass: '#2f3540', win: { type: 'grid', w: 1.3, h: 3.5, sp: 3.3, sill: 1.5 }, floorH: 6.1, base: { h: 0.7, col: GSE_OCHRE2 }, cornice: { h: 0.45, col: '#e0c48c' }, ...o });
    // plaster wings, Forum body
    block(F, 168.3, 181, 35.4, 105.1, 12.3, S(), { hip: 3.5 });
    block(F, 200.4, 212.6, 35.5, 105.1, 12.3, S(), { hip: 3.5 });
    block(F, 181, 200.4, 50.8, 89.2, 13.2, S({ win: { type: 'none' }, base: null }), { hip: 3 }); // stops short of the glass (v 90): a wall within 8 cm of it gets shuffled in front by separateCoplanar
    addSeg(...F.P(181, 90), ...F.P(200.4, 90));
    // sandstone front block: solid core behind the loggia, upper storey carried on the arcade, one tile hip
    const ST = (o = {}) => style({ wall: STONE, roof: TILE, trim: CREAM, glass: '#2f3540', win: { type: 'none' }, floorH: 6, base: null, cornice: null, ...o });
    block(F, 166.2, 181, 50.5, 90, 13.6, ST({ win: { type: 'punched', w: 1.5, h: 2.4, sp: 5.6, sill: 0.5 }, floorH: 5.6 }), 'none');
    block(F, 162.3, 166.2, 50.5, 90, 13.6, ST(), 'none', 5.6);
    hip(F, 162.3, 181, 50.5, 90, 13.55, 3.5, TILE, 0.75);
    put(F, box(162.34, 166.2, 5.5, 5.62, 50.6, 89.9), STONE2);
    // arcade: 7 bays, one extruded outline per bay (half pier, arch, half pier), rooted below the graded ground
    const BAY = 39.5 / 7, pw = 1.7, spring = 2.5, arches = [], joints = [];
    { const sh = new THREE.Shape(); sh.moveTo(50.5, 5.62); sh.lineTo(50.5, -1.5);
      for (let i = 0; i < 7; i++) { // one outline for the whole arcade, so no seams between bays
        const x0 = 50.5 + i * BAY, a0 = x0 + pw / 2, a1 = x0 + BAY - pw / 2, r = (a1 - a0) / 2;
        sh.lineTo(a0, -1.5); sh.lineTo(a0, spring);
        for (let k = 1; k < 8; k++) { const th = Math.PI - k / 8 * Math.PI; sh.lineTo(a0 + r + Math.cos(th) * r, spring + Math.sin(th) * r); }
        sh.lineTo(a1, spring); sh.lineTo(a1, -1.5);
      }
      sh.lineTo(90, -1.5); sh.lineTo(90, 5.62); sh.closePath();
      arches.push(new THREE.ExtrudeGeometry(sh, { depth: 0.85, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(163.15, 0, 0)); }
    // quoins up the upper storey's corners
    for (const c of [50.5, 90]) for (let y = 5.9, k = 0; y < 12.8; y += 0.62, k++) { const L = k % 2 ? 0.9 : 1.5, s = c < 70 ? 1 : -1, a = c, z = c + s * L; joints.push(box(162.18, 162.32, y, y + 0.54, Math.min(a, z), Math.max(a, z))); }
    for (let i = 0; i <= 7; i++) { // rusticated piers: courses of block 12 cm proud of a darker pier, the gaps read as joints
      const m = 50.5 + i * BAY;
      post(F, 162.75, m, 0.9);
      for (let y = -0.2; y < 2.6; y += 0.62) joints.push(box(162.18, 162.32, y, y + 0.54, Math.max(50.5, m - pw / 2 - 0.05), Math.min(90, m + pw / 2 + 0.05)));
    }
    putAll(F, arches, [JOINT, STONE2, 0, 5.6]); putAll(F, joints, STONE);
    // the loggia's back wall reads in shade: a darker skin with doors and windows
    face(F, [166.1, 90], [166.1, 50.5], 0.3, 5.5, '#a4906d', FX({ type: 'punched', w: 1.9, h: 3.0, sp: BAY, sill: 0.1, fh: 5.6, glass: '#2a2f38', trim: '#c9b48c' }), 0.3);
    // the tall window band over the arcade, single large windows in the corner bays, a corbel table under the eave
    const UPPER = FX({ type: 'grid', w: 1.25, h: 5.2, sp: 2.72, sill: 0.8, fh: 8, glass: '#2f3540', trim: CREAM });
    face(F, [162.2, 84.7], [162.2, 55.8], 5.62, 13.0, STONE, UPPER, 5.62);
    for (const [v0, v1] of [[50.5, 55.8], [84.7, 90]])
      face(F, [162.2, v1], [162.2, v0], 5.62, 13.0, STONE, FX({ type: 'grid', w: 2.6, h: 4.4, sp: 5.2, sill: 1.5, fh: 8, glass: '#2f3540', trim: CREAM }), 5.62);
    const corbels = [box(161.95, 162.32, 12.95, 13.05, 50.1, 90.4), box(161.75, 162.32, 13.3, 13.58, 49.9, 90.6)];
    for (let v = 50.5; v <= 90; v += 1.32) corbels.push(box(161.85, 162.32, 13.05, 13.3, v - 0.2, v + 0.2));
    putAll(F, corbels, CREAM);
    // string course over the arches, and the loggia floor with three steps up from the walk
    put(F, box(162.05, 162.32, 5.5, 5.72, 50.3, 90.2), CREAM);
    putAll(F, [box(162.3, 166.2, -1, 0.34, 50.5, 90), box(158.2, 162.3, -1, 0.1, 63, 77.5), box(159.2, 162.3, -1, 0.2, 63, 77.5), box(160.2, 162.3, -1, 0.3, 63, 77.5)], '#d9d3c4');
    // Forum: glass from the paving to the trellis, plaster band above; round steel columns; louvred rust-red trellis
    gseGlass(F, [200.4, 90.0], [181, 90.0], -0.5, 11.3, 8, 3);
    const FC = gseF(g, 192, 96), cols = [], beams = [], slats = [], CU = [183, 187.1, 191.2, 195.3, 199.4], TOP = 11.3;
    for (const u of CU) for (const v of [94.2, 101.6]) { cols.push(cyl(u, v, 0.27, 0.27, -1.5, TOP, 8)); post(FC, u, v, 0.34); }
    for (const u of CU) beams.push(box(u - 0.09, u + 0.09, TOP - 0.05, TOP + 0.3, 90, 103.6));
    for (const v of [94.2, 101.6]) beams.push(box(181, 201.4, TOP - 0.05, TOP + 0.3, v - 0.1, v + 0.1));
    beams.push(box(181, 201.4, TOP + 0.15, TOP + 0.34, 103.5, 103.7));
    for (let v = 90.3; v < 103.6; v += 0.46) slats.push(box(181, 201.4, TOP + 0.32, TOP + 0.5, v - 0.09, v + 0.09));
    putAll(FC, cols, '#3f434c'); putAll(FC, beams, GSE_DARK); putAll(FC, slats, ['#b04a28', '#b04a28', 0, 20]);
    // the wing returns are plaster up to a slim fascia at the forum head
    put(FC, box(180.8, 200.5, TOP + 0.5, 13.3, 89.1, 90.0), '#e0c48c');
  }

  // The Raikes building (2025): two three-storey ochre stucco wings under tile hips, black-framed paired windows,
  // and between them a four-storey black-framed glass wall under a flat dark oversailing roof, up wide concrete steps.
  function gseRaikes() {
    begin('raikes');
    const g = heightAt(...frame(0, 0, 14.6, 0).P(192, 150)), F = gseF(g, 192, 150), TILE = '#b4573a';
    const S = (o = {}) => style({ wall: GSE_OCHRE, roof: TILE, trim: '#1f2227', glass: '#262c36', win: { type: 'grid', w: 1.9, h: 2.9, sp: 4.5, sill: 0.95 }, floorH: 4.25, base: { h: 0.6, col: GSE_OCHRE2 }, cornice: { h: 0.55, col: '#e0c084' }, ...o });
    block(F, 168.5, 181.5, 129, 172, 13.1, S(), { hip: 3.5 });
    block(F, 203.5, 216.5, 129, 172, 13.1, S(), { hip: 3.5 });
    addSeg(...F.P(181.5, 146.9), ...F.P(203.5, 146.9));
    block(F, 181.5, 203.5, 148, 170, 16.4, S({ win: { type: 'punched', w: 1.9, h: 2.9, sp: 4.5, sill: 0.95 }, wall: '#c9a468', roof: '#34373d', base: null, cornice: null }), 'flat');
    // floor lines scored in the plaster on the wing ends, as in the photos
    const lines = []; for (const y of [4.3, 8.55]) { lines.push(box(168.4, 181.6, y - 0.03, y + 0.03, 128.86, 129.02), box(203.4, 216.6, y - 0.03, y + 0.03, 128.86, 129.02)); }
    putAll(F, lines, '#b99455');
    // glass wall, flat dark oversailing roof with a deep fascia
    gseGlass(F, [181.5, 146.9], [203.5, 146.9], 0.7, 16.0, 8, 4);
    putAll(F, [box(181.1, 203.9, 16.0, 17.1, 145.9, 171), box(181.5, 203.5, 15.6, 16.05, 145.6, 146.95)], '#2a2d33');
    // the entry terrace and its steps (the outdoor classroom), ochre-capped return walls either side
    const CONC = '#d4cfc1', st = [box(181.5, 203.5, -1.5, 0.9, 133, 148.2)];
    const nose = [box(183, 202, 0.82, 0.92, 132.86, 133.02)];
    for (let k = 1; k <= 5; k++) { const t = 0.9 - k * 0.2, f = 133 - k * 0.42; st.push(box(183, 202, -1.5, t, f, 133)); nose.push(box(183, 202, t - 0.08, t + 0.01, f - 0.13, f + 0.02)); }
    putAll(F, st, CONC); putAll(F, nose, '#ece8dc'); // pale step edges: the risers alone read as one grey wall
    // door frames at the terrace
    putAll(F, [183, 185.2, 187.4].map(u => box(u - 0.06, u + 0.06, 0.9, 3.6, 146.68, 146.78)).concat([box(183, 187.4, 3.55, 3.68, 146.68, 146.78)]), '#191c21');
    put(F, box(183.5, 202.5, 17.1, 17.22, 148, 169.5), '#6d7173'); // grey membrane inside the dark roof edge
  }

  // Barnum (c. 1906, the old bookstore), freed of its additions: rusticated sandstone, two storeys of mullioned windows, a low
  // tile hip; ground-floor arcade on the courtyard side.
  function gseBarnum() {
    const b = byId.get('w232805684'); if (!b) return;
    begin('barnum');
    const g = heightAt(...frame(0, 0, 14.6, 0).P(158.5, 155.5)), F = gseF(g, 158.5, 155.5), ST = '#cfbd98', TR = '#e2d3b0';
    const S = style({ wall: ST, roof: '#b4573a', trim: TR, glass: '#2d333f', win: { type: 'grid', w: 1.25, h: 2.3, sp: 2.8, sill: 1.0 }, floorH: 3.95, base: { h: 0.9, col: '#b99b6c' }, cornice: { h: 0.45, col: TR } });
    block(F, 152, 165.2, 143, 168, 8, S, { hip: 3.8 });
    // stone courses where the windows leave room: joint lines 10 cm proud (no thickness), quoins at the corners
    for (const y of [3.45, 3.8, 4.35, 4.7, 7.5]) { face(F, [152, 142.9], [165.2, 142.9], y, y + 0.05, '#a48f6c'); face(F, [165.2, 168.1], [152, 168.1], y, y + 0.05, '#a48f6c'); face(F, [151.9, 168], [151.9, 143], y, y + 0.05, '#a48f6c'); }
    const q = []; for (const [cu, cv] of [[152, 143], [165.2, 143], [152, 168], [165.2, 168]]) for (let y = 0.9, k = 0; y < 7.5; y += 0.62, k++) { const L = k % 2 ? 0.7 : 1.1, su = cu < 158 ? 1 : -1, sv = cv < 155 ? 1 : -1;
      q.push(box(Math.min(cu - su * 0.12, cu + su * L), Math.max(cu - su * 0.12, cu + su * L), y, y + 0.54, Math.min(cv - sv * 0.12, cv + sv * 0.8), Math.max(cv - sv * 0.12, cv + sv * 0.8))); }
    putAll(F, q, '#d8c8a6');
    // the courtyard side: a low stone arcade below (seen beside the tile hip in the clock tower photos)
    face(F, [165.32, 143.3], [165.32, 167.7], 0, 3.8, ST, FX({ type: 'none', fh: 3.8, ground: 'arcade', arcade: { span: 3.05, spring: 1.8 }, glass: '#2d333f' }));
    putAll(F, [box(152, 165.2, 3.85, 4.05, 142.86, 142.98), box(152, 165.2, 3.85, 4.05, 168.02, 168.14), box(151.86, 151.98, 3.85, 4.05, 143, 168), box(165.22, 165.4, 3.85, 4.05, 143, 168)], TR);
  }

  // The courtyard's furniture: slatted teak benches, disc-head lamps, low ochre walls with lantern piers, the entry
  // sign block, patio tables under maroon umbrellas. Everything sits on the terrain (y is world y; frame ground 0).
  function gseCourt() {
    begin('gseCourt');
    const F = gseF(0, 190, 118), T = (u, v) => heightAt(...F.P(u, v));
    const wood = [], dark = [], disc = [], och = [], pale = [], maroon = [], WOOD = '#94643a';
    const bench = (u, v, along, L) => { const y = T(u, v), a = along === 'u', B0 = (l0, l1, m0, m1, y0, y1) => a ? box(u + l0, u + l1, y + y0, y + y1, v + m0, v + m1) : box(u + m0, u + m1, y + y0, y + y1, v + l0, v + l1);
      wood.push(B0(-L / 2, L / 2, -0.28, 0.28, 0.4, 0.47), B0(-L / 2, L / 2, -0.26, -0.21, 0.56, 0.68), B0(-L / 2, L / 2, -0.26, -0.21, 0.74, 0.86));
      for (const s of [-1, 1]) wood.push(B0(s * L / 2 - 0.05, s * L / 2 + 0.05, -0.26, 0.26, -0.2, 0.42)); };
    for (const [u, v, a, L] of [[192.5, 105.5, 'u', 5.6], [192.5, 113, 'u', 5.6], [185.4, 105.5, 'u', 4], [199.6, 105.5, 'u', 4], [175.2, 116, 'u', 3.2], [175.2, 124, 'u', 3.2], [212, 116, 'u', 3.2], [212, 124, 'u', 3.2], [164.7, 116, 'u', 3.2], [164.7, 124, 'u', 3.2], [204, 110, 'v', 3.2], [181.6, 110, 'v', 3.2]]) bench(u, v, a, L);
    for (const [u, v] of [[182.2, 104.4], [202.2, 104.4], [169.2, 116.2], [169.2, 123.8], [204.2, 116.2], [204.2, 123.8], [219.6, 123.6], [160, 118]]) {
      const y = T(u, v); dark.push(cyl(u, v, 0.14, 0.14, y - 0.3, y + 0.5, 6), cyl(u, v, 0.07, 0.08, y, y + 5.2, 6), cyl(u, v, 0.09, 0.09, y + 5.2, y + 5.4, 6)); disc.push(cyl(u, v, 0.62, 0.7, y + 5.42, y + 5.5, 10)); post(F, u, v, 0.14);
    }
    const wall = (u0, u1, v0, v1, h, list = och) => { const y = Math.min(T(u0, v0), T(u1, v1)), top = Math.max(T(u0, v0), T(u1, v1)) + h; list.push(box(u0, u1, y - 0.5, top, v0, v1)); pale.push(box(u0 - 0.03, u1 + 0.03, top, top + 0.06, v0 - 0.03, v1 + 0.03)); };
    const lantern = (u, v) => { const y = T(u, v); och.push(box(u - 0.5, u + 0.5, y - 0.5, y + 0.8, v - 0.5, v + 0.5), box(u - 0.28, u + 0.28, y + 0.8, y + 2.2, v - 0.28, v + 0.28)); dark.push(box(u - 0.2, u + 0.2, y + 2.2, y + 2.9, v - 0.2, v + 0.2), new THREE.ConeGeometry(0.34, 0.25, 4).rotateY(Math.PI / 4).translate(u, y + 3.03, v)); };
    wall(218.7, 219.3, 124.4, 130.5, 0.85); lantern(219, 124);
    wall(160, 168, 105.4, 106, 0.85); wall(149.7, 150.3, 127, 143, 0.65, pale); lantern(150, 127);
    wall(157.4, 158.2, 106, 114, 1.5, pale); // the entry sign block (unlettered)
    for (const [u, v] of [[153.2, 133], [153.2, 138.5], [155.2, 141]]) { const y = T(u, v);
      dark.push(cyl(u, v, 0.05, 0.05, y, y + 2.5, 5)); maroon.push(new THREE.ConeGeometry(1.5, 0.5, 8).translate(u, y + 2.35, v)); wood.push(cyl(u, v, 0.55, 0.55, y + 0.72, y + 0.78, 8)); post(F, u, v, 0.4); }
    bench(155.4, 135.5, 'u', 2.2); bench(151.6, 141, 'u', 2.2);
    putAll(F, wood, WOOD); putAll(F, dark, '#34373d'); putAll(F, disc, '#e6dfc9'); putAll(F, och, GSE_OCHRE2); putAll(F, pale, '#ddd2b6'); putAll(F, maroon, '#7c2a2e');
  }

  // ================================================================== Science & Engineering Quad
  // Frame: the SEQ grid, origin (-360, -170). Spilker (north) and the Huang bar (south) face each other across the
  // paved quad; Huang's octagonal limestone rotunda (Coupa) stands out into the quad on the south side. LiDAR:
  // both bars eave ~16.8, tile hip ridge ~23.8; rotunda ~17 m, flat. Freestanding stone-pier arcades with pale
  // fabric canopies line the quad's north and south edges.
  function engQuad() {
    const hb = byId.get('w81794792'), sb = byId.get('w81794794'); if (!hb || !sb) return;
    begin('engQuad');
    const g = (hb.g + sb.g) / 2, F = frame(-360, -170, 14.6, g), SAND = '#d8c193', TR = '#ece0c4', TILE = '#b4573a', GL = '#3c4656';
    const S = (o = {}) => style({ wall: SAND, roof: TILE, trim: TR, glass: GL, win: { type: 'punched', w: 1.5, h: 2.3, sp: 3.2, sill: 1.0 }, floorH: 4.1, base: { h: 1.0, col: '#c4aa7c' }, cornice: { h: 0.7, col: TR },
      ground: 'arcade', arcade: { span: 4.6, spring: 3.4 }, ...o });
    const Fh = frame(-360, -170, 14.6, hb.g), Fs = frame(-360, -170, 14.6, sb.g);
    block(Fh, -12.6, 58.9, 107.8, 138.6, 16.7, S(), { hip: 6.2 });
    block(Fs, -11.8, 59.2, -6.5, 24.4, 16.9, S(), { hip: 6.2 });
    // top-floor loggias of round arches on the quad faces
    face(Fh, [-12.6, 107.75], [58.9, 107.75], 12.4, 15.9, SAND, FX({ type: 'arched', w: 2.4, h: 2.9, sp: 3.6, sill: 0.3, fh: 3.5, glass: '#3a3f4c' }));
    face(Fs, [59.2, 24.45], [-11.8, 24.45], 12.4, 15.9, SAND, FX({ type: 'arched', w: 2.4, h: 2.9, sp: 3.6, sill: 0.3, fh: 3.5, glass: '#3a3f4c' }));
    // the rotunda: a dark core set back behind the limestone facade that huangRotundaDetail() hangs on the octagon
    const oct = [[21.4, 71.5], [35.2, 71.7], [43, 79.4], [43, 90], [34.8, 98.1], [21.9, 97.7], [13.5, 89.5], [13.7, 79]], cu = 28.25, cv = 84.8, H = 17.2;
    addBuilding([oct.map(p => Fh.P(cu + (p[0] - cu) * 0.91, cv + (p[1] - cv) * 0.91))], H, style({ wall: '#2a2e36', roof: '#d9d4c8', trim: '#2a2e36', glass: '#2a2e36', win: { type: 'none', w: 1, h: 1, sp: 8, sill: 0 }, floorH: 4.2,
      ground: 'same', base: null, cornice: null }), { ground: Fh.g, base: Fh.g - 4.3, roof: 'flat' });
    // freestanding arcades: stone piers carrying a thin pale fabric canopy
    const colon = (u0, u1, v0, v1) => {
      const n = Math.round((u1 - u0) / 6.2), parts = [];
      for (let i = 0; i <= n; i++) for (const v of [v0, v1]) { const u = u0 + (u1 - u0) * i / n; parts.push(box(u - 0.45, u + 0.45, 0, 4.4, v - 0.45, v + 0.45)); post(F, u, v, 0.5); }
      for (const v of [v0, v1]) parts.push(box(u0 - 0.5, u1 + 0.5, 4.4, 4.75, v - 0.35, v + 0.35));
      putAll(F, parts, '#cdb68c');
      put(F, box(u0 - 0.8, u1 + 0.8, 4.75, 4.85, v0 - 0.8, v1 + 0.8), '#f1eee6');
    };
    colon(-28, 70, 27, 31.5); colon(-28, 11, 102, 106.5); // the east half is engQuadGround's stone arcade (photos)
  }

  // Gates (RAMSA 1996), Packard, Y2E2: the SEQ's other faces, restyled on their own footprints and baked roofs.
  function engNeighbours() {
    begin('engNeighbours');
    const gb = byId.get('w232841885'), yb = byId.get('w81794793'); // Packard: hewlettPackard()
    if (gb) addBuilding(gb.rings, 16.6, style({ wall: '#dcc59b', roof: '#b4573a', trim: '#e6d4ae', glass: '#3f4859', win: { type: 'punched', w: 1.3, h: 2.0, sp: 2.9, sill: 1.0 }, floorH: 3.9,
      base: { h: 1.2, col: '#c8ad7e' }, cornice: { h: 0.6, col: '#e6d4ae' }, ground: 'arcade', arcade: { span: 4.0, spring: 3.0 } }), { id: gb.id, idx: gb.idx, ground: gb.g });
    if (yb) addBuilding(yb.rings, 15.3, style({ wall: '#d6c095', roof: '#b4573a', trim: '#8b5a3c', glass: '#3c4a5a', win: { type: 'grid', w: 2.2, h: 2.4, sp: 3.0, sill: 0.8 }, floorH: 3.9,
      base: { h: 1.0, col: '#c2a77a' }, cornice: { h: 0.6, col: '#e6d4ae' }, ground: 'glass' }), { id: yb.id, idx: yb.idx, ground: yb.g });
  }

  // ================================================================== Arts district
  // Bing Concert Hall (Ennead 2013). LiDAR: an elliptical drum 56 x 36 m centred (362, -515), rim ~19-21 m
  // (highest to the west), sitting in a one-storey glass lobby (roof ~7 m) under a thin pale roof plane that
  // oversails on slender posts. Photos: the drum is several overlapping curved shells with stepped seams.
  function bingHall() {
    const b = byId.get('w205182889'); if (!b) return;
    begin('bing');
    const g = b.g, cx = 362, cz = -515, A = 28, Bz = 18, F = frame(cx, cz, 0, g);
    addBuilding(b.rings, 6.9, style({ wall: '#e9e6df', roof: '#dedbd3', trim: '#e6e3dc', glass: '#58707f', win: { type: 'curtain_wall', w: 3.3, h: 6.2, sp: 3.45, sill: 0 }, floorH: 7.0, ground: 'same', base: null, cornice: null }),
      { ground: g, roof: 'none' }); // big panes, thin mullions (first wave read fence-like up close)
    const o = ccw(b.rings[0]), eo = offsetRing(o, 3.2, 1), ch = chunk(cx, cz);
    ctx.cap(ch, [eo], g + 7.25, col3('#e4e1da')); count(eo.length);
    ctx.walls(ch, eo, 1, g + 6.75, g + 7.3, g, col3('#efede6'));
    // slender white posts under the oversail
    for (let i = 0; i < o.length; i++) {
      const a = offsetRing(o, 2.4, 1)[i], c = offsetRing(o, 2.4, 1)[(i + 1) % o.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]), n = Math.floor(L / 6.5);
      for (let k = 1; k <= n; k++) { const t = k / (n + 1), x = a[0] + (c[0] - a[0]) * t, z = a[1] + (c[1] - a[1]) * t; put(F, cyl(x - cx, z - cz, 0.14, 0.14, 0, 6.8, 6), '#f2f1ec'); addSeg(x, z, x, z, 0.2); }
    }
    // the drum: overlapping curved shells, each a little proud of the last, tops stepping toward the west
    const shells = [[-0.25, 1.35, 1.0, 19.6], [1.0, 1.3, 1.02, 19.0], [2.15, 1.25, 1.0, 19.3], [3.25, 1.3, 1.025, 20.4], [4.4, 1.3, 1.0, 21.0], [5.55, 1.05, 1.03, 20.2]];
    for (const [t0, len, k, top] of shells) {
      const geo = new THREE.CylinderGeometry(1, 1, 1, 22, 1, true, t0, len), p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i) * A * k, z = p.getZ(i) * Bz * k, up = p.getY(i) > 0; p.setXYZ(i, x, up ? top - 0.6 * (x / A) : 6.5, z); }
      geo.computeVertexNormals();
      put(F, geo, ['#cdb489', '#e2cfa8', 7, 20.5]);
      const band = new THREE.CylinderGeometry(1, 1, 1, 22, 1, true, t0, len), q = band.attributes.position; // pale top band
      for (let i = 0; i < q.count; i++) { const x = q.getX(i) * A * (k + 0.004), z = q.getZ(i) * Bz * (k + 0.004), up = q.getY(i) > 0, yt = top - 0.6 * (q.getX(i) * k); q.setXYZ(i, x, up ? yt : yt - 1.1, z); }
      band.computeVertexNormals(); put(F, band, '#e6d6b4');
    }
    // the shallow dish inside the rim
    put(F, new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2).scale(A * 0.99, 1, Bz * 0.99).translate(0, 17.6, 0), '#cbbfa8');
    // back-of-house shoulder on the north flank and the Bing Studio box at the north-west corner
    const S = style({ wall: '#d9c49b', roof: '#cfc8b8', trim: '#e6e3dc', glass: '#58707f', win: { type: 'none' }, floorH: 5 });
    addBuilding([[[356, -545], [400, -545], [400, -527], [356, -527]]], 10.5, S, { ground: g, roof: 'flat' });
    addBuilding([[[333, -561], [347, -561], [347, -546], [333, -546]]], 8.6, { ...S, win: { type: 'ribbon', w: 2, h: 1.2, sp: 3, sill: 5.5 }, floorH: 8.6 }, { ground: g, roof: 'flat' });
  }

  // Cantor Arts Center (1894 Leland Stanford Jr. Museum). Frame on the campus grid, origin (-40, -619), u toward
  // the east front on Lomita Dr. LiDAR: front block ~96 m long, cornice ~13.5-15, central pavilion to ~19-20.
  // The front: four Ionic columns in antis under a deep inscribed entablature and an attic, a broad flight of
  // steps flanked by statues, blind buff wings with colourful Salviati mosaic panels; the 1999 wing behind.
  function cantor() {
    const b = byId.get('r12236339'); if (!b) return;
    begin('cantor');
    const F = frame(-40, -619, 14.6, b.g), BUFF = '#d9c69c', TR = '#e9dcbc', TILE = '#b4573a';
    const S = (o = {}) => style({ wall: BUFF, roof: TILE, trim: TR, glass: '#3e4352', win: { type: 'slit', w: 1.2, h: 2.6, sp: 7.5, sill: 3.4 }, floorH: 13, base: { h: 1.6, col: '#cbb994' }, cornice: { h: 1.4, col: TR }, ...o });
    addBuilding(b.rings.map(r => clipU(F, r, 8.8)), 12.4, style({ wall: '#dccbaa', roof: '#cfc6b4', trim: TR, glass: '#4a5868', win: { type: 'none' }, floorH: 6, base: null, cornice: { h: 0.6, col: TR } }), { ground: b.g, roof: 'flat' });
    // north of the centre the back wall steps in to OSM's u -11.7 (and the end wing to the aerial's u -8), leaving the
    // cul-de-sac that holds Serra's Sequence open beside the octagon; the old block ran through it
    block(F, -11.7, 9.5, -35, -6.6, 14.2, S(), { hip: 2.2 });
    block(F, -24, 9.5, -6.6, 35, 14.2, S(), { hip: 2.2 });
    block(F, -8, 11.1, -48.5, -35, 15.2, S(), { hip: 2.2 });
    block(F, -24, 10.4, 35, 47.7, 15.2, S(), { hip: 2.2 });
    block(F, -20, 9.4, -12.8, 12.8, 17.4, S({ win: { type: 'none' }, cornice: null }), 'flat');
    block(F, -14, 6, -11.5, 11.5, 20.0, S({ win: { type: 'none' }, base: null, cornice: { h: 0.5, col: TR } }), 'flat', 17.4); // attic
    const gs = [], dk = [], P0 = 1.7;
    for (const s of [-1, 1]) { gs.push(box(9.4, 12.9, 0, 14.4, s < 0 ? -12.8 : 8.9, s < 0 ? -8.9 : 12.8)); solid(F, 9.4, 12.9, s < 0 ? -12.8 : 8.9, s < 0 ? -8.9 : 12.8); }
    gs.push(box(9.2, 13.2, 14.4, 16.7, -12.9, 12.9), box(9.0, 13.7, 16.7, 17.4, -13.4, 13.4), box(9.4, 12.9, 0, P0, -8.9, 8.9)); // entablature, cornice, portico floor
    for (const v of [-5.4, -1.8, 1.8, 5.4]) {
      gs.push(cyl(11.6, v, 0.58, 0.5, P0 + 0.35, 13.7, 14), box(10.9, 12.3, P0, P0 + 0.35, v - 0.7, v + 0.7), box(10.95, 12.25, 13.7, 14.0, v - 0.75, v + 0.75), box(11.0, 12.2, 14.0, 14.4, v - 0.95, v + 0.95));
      gs.push(cyl(12.25, v - 0.72, 0.28, 0.28, 13.45, 13.45, 8).rotateX(0), new THREE.CylinderGeometry(0.26, 0.26, 1.3, 8).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).translate(11.6, 13.75, v - 0.85), new THREE.CylinderGeometry(0.26, 0.26, 1.3, 8).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).translate(11.6, 13.75, v + 0.85));
      post(F, 11.6, v, 0.6);
    }
    for (let i = 0; i < 9; i++) gs.push(box(12.9, 12.9 + 0.5 * (9 - i), 0, P0 * (i + 1) / 9, -8.6, 8.6)); // the steps
    for (const s of [-1, 1]) { gs.push(box(12.9, 17.6, 0, P0 + 0.5, s * 8.6 - 1.1, s * 8.6 + 1.1)); solid(F, 12.9, 17.6, s * 8.6 - 1.1, s * 8.6 + 1.1); }
    putAll(F, gs, [BUFF, TR, 0, 17]);
    put(F, box(13.22, 13.26, 15.1, 15.9, -7.5, 7.5), '#a8946d');                              // the inscription band
    dk.push(box(9.4, 9.44, P0, 9.4, -7.6, 7.6)); putAll(F, dk, '#5a5560');                     // shaded portico wall + doors
    putAll(F, [-3.6, 3.6].map(v => box(9.6, 9.66, 6.0, 12.2, v - 0.9, v + 0.9)), '#b0384a'); // banners
    put(F, box(9.6, 9.66, 6.0, 12.2, -0.9, 0.9), '#3a3a44');
    // statues on the step plinths
    const st = [];
    for (const s of [-1, 1]) { const u = 15.2, v = s * 8.6; st.push(cyl(u, v, 0.45, 0.32, P0 + 0.5, P0 + 1.9, 8), new THREE.SphereGeometry(0.22, 8, 6).translate(u, P0 + 2.1, v), box(u - 0.5, u + 0.5, P0 + 0.5, P0 + 0.8, v - 0.5, v + 0.5)); }
    putAll(F, st, '#f0eee8');
    // Salviati mosaic panels on the wings (gold ground, blue and red figures, as flat strips)
    for (const v of [-30, -19, 19, 30]) {
      const u = 9.55, y0 = 7.2, y1 = 10.0;
      put(F, box(u, u + 0.05, y0 - 0.25, y1 + 0.25, v - 2.3, v + 2.3), TR);
      put(F, box(u + 0.05, u + 0.08, y0, y1, v - 2.0, v + 2.0), ['#c7922f', '#e2b85a', y0, y1]);
      put(F, merge([box(u + 0.08, u + 0.1, y0 + 0.3, y1 - 0.5, v - 1.4, v - 0.8), box(u + 0.08, u + 0.1, y0 + 0.3, y1 - 0.8, v + 0.5, v + 1.1)]), '#2f4f7a');
      put(F, box(u + 0.08, u + 0.1, y0 + 0.3, y1 - 0.6, v - 0.4, v + 0.2), '#a3352b');
    }
  }

  // B. Gerald Cantor Rodin Sculpture Garden, from photos (Stanford Daily 2013 and Punch Magazine front views of the Gates,
  // Commons "Gates of Hell sculpture by Rodin", a 2013 blog walk-through) and the Esri aerial: the Gates stand against a
  // free-standing pale ashlar wall on the garden's NORTH edge, facing south over a round concrete terrace with oval stone
  // benches; Adam (west) and Eve (east) flank them on white plinths. Other bronzes sit at OSM's individually named nodes.
  // limb: a tapered round bar between two frame points (u, y, v).
  const limb = (a, b, r0, r1 = r0, seg = 6) => {
    const A = new V3(...a), d = new V3(...b).sub(A), L = d.length(), g = new THREE.CylinderGeometry(r1, r0, L, seg, 1, true);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), d.clone().normalize()));
    return g.translate(A.x + d.x / 2, A.y + d.y / 2, A.z + d.z / 2);
  };
  // A low-poly standing bronze: h metres tall at (u, y, v), rot about y; a across, c forward of the figure.
  function bronze(out, u, y, v, h, rot = 0, pose = 'stand') {
    const cr = Math.cos(rot), sr = Math.sin(rot), P = (a, b, c) => [u + (a * cr + c * sr) * h, y + b * h, v + (-a * sr + c * cr) * h];
    const L = (a, b, r0, r1) => out.push(limb(P(...a), P(...b), r0 * h, (r1 ?? r0) * h));
    const head = (a, b, c, r = 0.062) => out.push(new THREE.IcosahedronGeometry(r * h, 0).translate(...P(a, b, c)));
    if (pose === 'bust') { L([0, 0, 0], [0, 0.45, 0], 0.17, 0.11); head(0, 0.68, 0.02, 0.27); return; }
    if (pose === 'seated') { for (const s of [-1, 1]) { L([s * 0.09, 0, 0.2], [s * 0.09, 0.3, 0.22], 0.05, 0.065); L([s * 0.09, 0.3, 0.22], [s * 0.09, 0.32, 0], 0.07, 0.09); } L([0, 0.3, 0], [0, 0.72, 0.03], 0.12, 0.1); head(0, 0.83, 0.05, 0.08); return; }
    if (pose === 'torso') { L([-0.1, 0, 0.1], [0, 0.3, 0], 0.07, 0.11); L([0.1, 0, -0.1], [0, 0.3, 0], 0.07, 0.11); L([0, 0.3, 0], [0.05, 0.72, 0.1], 0.13, 0.16); return; }
    if (pose === 'walk') { L([0.05, 0, 0.18], [0, 0.5, 0], 0.04, 0.08); L([-0.05, 0, -0.16], [0, 0.5, 0], 0.04, 0.08); L([0, 0.5, 0], [0, 0.82, 0.03], 0.09, 0.12); return; } // headless, armless
    const bow = pose === 'adam' ? 0.13 : pose === 'eve' ? 0.08 : 0, sh = [0, 0.81, bow];
    if (pose === 'adam') { L([0.05, 0, 0], [0.05, 0.5, 0], 0.035, 0.075); L([-0.05, 0.14, 0.12], [-0.05, 0.3, 0.13], 0.04, 0.06); L([-0.05, 0.3, 0.13], [-0.05, 0.5, 0], 0.065, 0.08); L([-0.05, 0, 0.02], [-0.05, 0.14, 0.12], 0.03, 0.04); }
    else for (const s of [-1, 1]) L([s * 0.05, 0, 0], [s * 0.05, 0.5, 0], 0.035, 0.075);
    L([0, 0.5, 0], sh, 0.085, 0.11);
    head(0, bow ? 0.88 : 0.91, bow + (bow ? 0.07 : 0.01));
    for (const s of [-1, 1]) {
      const a0 = [s * 0.13, 0.79, bow];
      if (pose === 'eve') L(a0, [-s * 0.03, 0.74, bow + 0.13], 0.035, 0.03);
      else if (pose === 'adam') L(a0, s > 0 ? [0.13, 0.47, 0.14] : [-0.08, 0.48, 0.2], 0.04, 0.03);
      else L(a0, [s * 0.15, 0.45, 0.04], 0.04, 0.03);
    }
  }
  function rodin() {
    begin('rodin');
    const x = -52.4, z = -562.5, F = frame(x, z, 14.6, heightAt(x, z)), gs = [], fr = [], hi = [], ps = [], wall = [];
    const r = ctx.rng(5150), q = ctx.rng(5151);
    // Painted bronze: every facet takes its colour from where it faces (lit from above left), so relief reads in shade too. One geometry, vertex colours.
    const BZ0 = col3('#1d1811'), BZ1 = col3('#3d3224'), BZ2 = col3('#98804f'), bzP = [], bzC = [];
    let LY = 0.26, LX = 0.12; // relief: gentle, so a body reads as one form; full figures below take stronger light
    const T = (a, b, c, k = 0) => {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const L = Math.hypot(nx, ny, nz) || 1; nx /= L; ny /= L; nz /= L;
      const t = Math.min(1, Math.max(0, 0.42 + LY * ny + 0.12 * nz - LX * nx + k)), A = t < 0.5 ? BZ0 : BZ1, B = t < 0.5 ? BZ1 : BZ2, f = t < 0.5 ? t * 2 : t * 2 - 1;
      for (const p of [a, b, c]) { bzP.push(p[0], p[1], p[2]); bzC.push(A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f, A[2] + (B[2] - A[2]) * f); }
    };
    // A relief stroke on a plane facing +v, from (ax, ay) to (bx, by), blunt at both ends, ridged along the middle: 8 tris, no back faces.
    const pill = (ax, ay, bx, by, w, d, v0, k = 0, w1 = w) => {
      const tx = bx - ax, ty = by - ay, L = Math.hypot(tx, ty) || 1, nx = -ty / L, ny = tx / L, p = (s, o, h = 0) => [ax + tx * s + nx * o, ay + ty * s + ny * o, v0 + h];
      const A = p(0, 0), B = p(1, 0), R1 = p(0.14, -w), R2 = p(0.86, -w1), L1 = p(0.14, w), L2 = p(0.86, w1), M1 = p(0.14, 0, d), M2 = p(0.86, 0, d);
      T(A, R1, M1, k); T(R1, R2, M2, k); T(R1, M2, M1, k); T(R2, B, M2, k); T(B, L2, M2, k); T(L2, L1, M1, k); T(L2, M1, M2, k); T(L1, A, M1, k);
    };
    // One writhing body in low relief: torso, head, bent limbs thick enough to overlap into a mass. 80 tris.
    let bound = [-9, 9, -9, 9]; // limbs stay inside the current panel, or they hang off the bronze into the air
    const relBody = (cu, cy, h, ang, v0, d, k = 0) => {
      const ca = Math.cos(ang), sa = Math.sin(ang), P = (a, b) => [Math.min(bound[1], Math.max(bound[0], cu + (a * ca - b * sa) * h)), Math.min(bound[3], Math.max(bound[2], cy + (a * sa + b * ca) * h))], hip = P(0, -0.04), neck = P((q() - 0.5) * 0.12, 0.3);
      pill(...hip, ...neck, 0.105 * h, d, v0, k, 0.135 * h);
      pill(...neck, ...P((q() - 0.5) * 0.16, 0.47), 0.07 * h, d * 0.9, v0, k);
      for (const s of [-1, 1]) {
        const knee = P(s * (0.07 + q() * 0.14), -0.27), foot = P(s * (0.02 + q() * 0.22), -0.5 - q() * 0.06), sh = P(s * 0.1, 0.27), up = q() < 0.5 ? 1 : -1, el = P(s * (0.2 + q() * 0.08), 0.27 + up * 0.13), ha = P(s * (0.14 + q() * 0.2), 0.27 + up * (0.2 + q() * 0.12));
        pill(...hip, ...knee, 0.075 * h, d * 0.85, v0, k, 0.06 * h); pill(...knee, ...foot, 0.055 * h, d * 0.65, v0, k, 0.035 * h);
        pill(...sh, ...el, 0.052 * h, d * 0.7, v0, k, 0.042 * h); pill(...el, ...ha, 0.04 * h, d * 0.55, v0, k, 0.028 * h);
      }
    };
    // n bodies on a jittered grid over a panel, so they crowd without bald spots or rows; clear(u, y) keeps out of a gap
    const crowd = (u0, u1, y0, y1, n, h0, h1, lean, v0, d0, d1, k, panel) => {
      const W = u1 - u0, H = y1 - y0, cols = Math.max(1, Math.round(Math.sqrt(n * W / H))), rows = Math.max(1, Math.round(n / cols));
      bound = panel;
      for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
        const u = u0 + W * (i + 0.15 + q() * 0.7) / cols, y = y0 + H * (j + 0.15 + q() * 0.7) / rows;
        relBody(u, y, h0 + q() * (h1 - h0), (q() - 0.5) * 2 * lean, v0, d0 + q() * (d1 - d0), k + (q() - 0.5) * 0.1);
      }
      bound = [-9, 9, -9, 9];
    };
    const flow = (u0, u1, y0, y1, n, v0, k = -0.14) => { for (let i = 0; i < n; i++) { const u = u0 + q() * (u1 - u0), y = y0 + q() * (y1 - y0), a = (q() - 0.5) * 1.4, L = 0.28 + q() * 0.5; pill(u, y, Math.min(u1, Math.max(u0, u + Math.sin(a) * L)), Math.min(y1, y + Math.cos(a) * L), 0.03 + q() * 0.05, 0.015 + q() * 0.02, v0, k); } };
    // Full figures: tubes through the joints, with a real chest, shoulders and bent limbs. Local a across, b up, c forward, in figure heights.
    const tube = (Rf, pts, rad, n = 6, k = 0) => {
      const Q = pts.map(Rf), rings = []; let side = null;
      Q.forEach((p, i) => {
        const a = Q[Math.max(0, i - 1)], b = Q[Math.min(Q.length - 1, i + 1)], t = new V3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
        const ref = side ?? (Math.abs(t.y) < 0.9 ? new V3(0, 1, 0) : new V3(1, 0, 0)); side = ref.clone().addScaledVector(t, -ref.dot(t)).normalize();
        const bin = t.clone().cross(side), ring = [];
        for (let j = 0; j < n; j++) { const A = j / n * Math.PI * 2, cs = Math.cos(A) * rad[i], sn = Math.sin(A) * rad[i]; ring.push([p[0] + side.x * cs + bin.x * sn, p[1] + side.y * cs + bin.y * sn, p[2] + side.z * cs + bin.z * sn]); }
        rings.push(ring);
      });
      for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < n; j++) { const a = rings[i][j], b = rings[i][(j + 1) % n], c = rings[i + 1][(j + 1) % n], d = rings[i + 1][j]; T(a, b, c, k); T(a, c, d, k); }
      const e = rings.length - 1; for (let j = 0; j < n; j++) { T(Q[0], rings[0][(j + 1) % n], rings[0][j], k); T(Q[e], rings[e][j], rings[e][(j + 1) % n], k); }
    };
    const mid = (a, b, o = [0, 0, 0]) => [(a[0] + b[0]) / 2 + o[0], (a[1] + b[1]) / 2 + o[1], (a[2] + b[2]) / 2 + o[2]];
    const fig = (u, y, v, h, rot, P, k = 0.03) => {
      const cr = Math.cos(rot), sr = Math.sin(rot), Rf = ([a, b, c]) => [u + (a * cr + c * sr) * h, y + b * h, v + (-a * sr + c * cr) * h], R = l => l.map(w => w * h);
      tube(Rf, [P.hip, mid(P.hip, P.chest), P.chest, P.neck], R([0.085, 0.082, 0.105, 0.06]), 8, k);
      tube(Rf, [P.arms[0][0], P.chest, P.arms[1][0]], R([0.05, 0.078, 0.05]), 6, k);
      const d = new V3(P.head[0] - P.neck[0], P.head[1] - P.neck[1], P.head[2] - P.neck[2]).normalize(), H = s => [P.head[0] + d.x * s, P.head[1] + d.y * s, P.head[2] + d.z * s];
      tube(Rf, [P.neck, H(-0.045), H(0), H(0.045), H(0.075)], R([0.036, 0.05, 0.07, 0.058, 0.02]), 6, k);
      for (const [hp, kn, an, to] of P.legs) tube(Rf, [hp, mid(hp, kn), kn, mid(kn, an, [0, 0, -0.02]), an, to], R([0.07, 0.066, 0.044, 0.046, 0.025, 0.02]), 6, k);
      for (const [sh, el, ha] of P.arms) tube(Rf, [sh, mid(sh, el), el, mid(el, ha), ha], R([0.042, 0.04, 0.03, 0.029, 0.021]), 6, k);
    };
    const POSE = {
      adam: { hip: [0.03, 0.44, 0], chest: [0.07, 0.74, 0.04], neck: [0.14, 0.82, 0.07], head: [0.23, 0.9, 0.1], // stooped, head dropped toward the Gates, the raised foot on a rock (Commons, front view)
        legs: [[[-0.03, 0.47, -0.02], [-0.02, 0.26, 0.02], [-0.05, 0.03, 0.02], [0.04, 0, 0.08]], [[0.07, 0.45, 0.02], [0.2, 0.33, 0.12], [0.07, 0.14, 0.09], [0.15, 0.12, 0.15]]],
        arms: [[[-0.1, 0.8, 0.03], [-0.17, 0.6, 0.06], [-0.13, 0.46, 0.12]], [[0.21, 0.72, 0.08], [0.26, 0.54, 0.12], [0.22, 0.38, 0.16]]] },
      eve: { hip: [0.02, 0.48, 0], chest: [0, 0.74, 0.03], neck: [-0.03, 0.83, 0.05], head: [-0.06, 0.91, 0.07], // twisted away, arms crossed over her chest, head tucked
        legs: [[[-0.03, 0.5, 0], [-0.13, 0.3, 0.06], [-0.04, 0.04, 0.02], [0.02, 0, 0.08]], [[0.06, 0.5, 0], [0.07, 0.26, 0.02], [0.1, 0.05, -0.02], [0.14, 0, 0.05]]],
        arms: [[[-0.1, 0.79, 0.03], [-0.18, 0.72, 0.12], [0.06, 0.83, 0.13]], [[0.11, 0.8, 0.03], [0.12, 0.65, 0.12], [-0.06, 0.71, 0.13]]] },
      thinker: { hip: [0, 0.48, 0], chest: [0, 0.78, 0.14], neck: [0, 0.87, 0.21], head: [0, 0.95, 0.29], // right elbow on the left thigh, chin on the fist, left hand on the knee
        legs: [[[-0.09, 0.47, 0], [-0.13, 0.45, 0.35], [-0.12, 0.05, 0.35], [-0.12, 0, 0.46]], [[0.09, 0.47, 0], [0.13, 0.45, 0.35], [0.12, 0.05, 0.3], [0.12, 0, 0.41]]],
        arms: [[[-0.17, 0.82, 0.16], [0.07, 0.53, 0.3], [0, 0.85, 0.33]], [[0.17, 0.82, 0.16], [0.25, 0.58, 0.2], [0.13, 0.5, 0.35]]] },
      shade: { hip: [0, 0.47, 0], chest: [0, 0.76, 0.16], neck: [0, 0.85, 0.26], head: [0, 0.9, 0.34], // bowed hard forward, one leg bent, the inner arm hanging toward the others
        legs: [[[-0.05, 0.47, 0], [-0.06, 0.25, -0.02], [-0.07, 0.02, -0.04], [-0.07, 0, 0.05]], [[0.05, 0.47, 0], [0.09, 0.28, 0.1], [0.09, 0.05, 0.06], [0.09, 0, 0.13]]],
        arms: [[[-0.16, 0.8, 0.16], [-0.18, 0.6, 0.2], [-0.12, 0.44, 0.24]], [[0.16, 0.8, 0.16], [0.14, 0.6, 0.3], [0.06, 0.46, 0.36]]] },
    };
    // the wall behind: big pale ashlar courses (~1.05 m) with hairline joints, on a backing that shows through them
    put(F, box(-3.25, 3.25, -0.3, 8.0, -1.0, -0.2), '#a8a191');
    for (let c = 0; c < 8; c++) {
      const y0 = c * 1.05 - 0.3, off = c % 2 ? 1.1 : 0, cut = [-3.2, -1.1 + off, 1.1 + off, 3.2];
      for (let i = 0; i < 3; i++) (r() < 0.5 ? wall : ps).push(box(cut[i] + 0.02, cut[i + 1] - 0.02, y0 + 0.02, Math.min(8, y0 + 1.03), -0.2, -0.13));
    }
    putAll(F, wall, '#e6dfcd');
    solid(F, -3.25, 3.25, -1.0, 1.0);
    // The Gates, proportions measured off Commons "Gates of Hell sculpture by Rodin surrounded by Adam and Eve" (square on): stepped base blocks and sill steps,
    // framed pilasters, recessed door leaves, a shelf-like lintel, a deep tympanum with the Thinker forward of it, a frieze of heads, the cornice, the Three Shades.
    // Backs run into the wall. stanford.js separateCoplanar skips this box: at this density of faces it would scatter them into slivers.
    for (const s of [-1, 1]) {
      const B = (a, b, y0, y1, v0, v1) => gs.push(box(Math.min(s * a, s * b), Math.max(s * a, s * b), y0, y1, v0, v1));
      B(1.22, 2.12, -0.3, 0.42, -0.3, 0.98); B(1.24, 2.07, 0.42, 0.6, -0.3, 0.9); B(1.26, 2.0, 0.6, 0.82, -0.3, 0.82); // the base blocks
      B(1.25, 1.82, 0.82, 4.5, -0.3, 0.6);                                                                                // pilaster
      B(1.06, 1.25, 0.62, 3.98, -0.3, 0.46);                                                                              // jamb
      B(1.22, 1.86, 4.42, 4.52, -0.3, 0.72); B(1.22, 1.95, 4.52, 4.72, -0.3, 0.82);                                       // the flared capital
      B(1.25, 1.74, 4.72, 5.3, -0.3, 0.56); B(1.19, 1.25, 3.98, 5.3, -0.3, 0.5);                                          // corner block, tympanum jamb
      const panel = s < 0 ? [-1.76, -1.31] : [1.31, 1.76];
      flow(panel[0], panel[1], 0.9, 4.35, 8, 0.6); crowd(panel[0] + 0.05, panel[1] - 0.05, 1.2, 4.2, 13, 0.52, 0.72, 0.55, 0.6, 0.06, 0.1, 0.04, [panel[0] + 0.02, panel[1] - 0.02, 0.88, 4.38]); // the writhing pilaster
      const leaf = s < 0 ? [-0.96, -0.1] : [0.1, 0.96];
      const Fr = (a, b, y0, y1, v1) => fr.push(box(Math.min(s * a, s * b), Math.max(s * a, s * b), y0, y1, -0.3, v1)); // frames catch the light, or the panels vanish into one dark slab
      Fr(0.96, 1.06, 0.88, 3.98, 0.36); Fr(0.04, 0.1, 0.88, 3.98, 0.34); Fr(1.25, 1.31, 0.82, 4.42, 0.68); Fr(1.76, 1.82, 0.82, 4.42, 0.68); // stiles, pilaster frames
      Fr(0.1, 0.96, 0.9, 0.98, 0.34); Fr(0.1, 0.96, 1.26, 1.32, 0.34); Fr(0.1, 0.96, 3.86, 3.93, 0.34); Fr(0.1, 0.96, 2.42, 2.47, 0.3); // rails: the niches below, the crowded lower field, the sparse upper field
      crowd(leaf[0] + 0.04, leaf[1] - 0.04, 1.13, 1.17, 4, 0.2, 0.24, 0.5, 0.24, 0.04, 0.06, 0, [leaf[0] + 0.02, leaf[1] - 0.02, 1.0, 1.25]);                    // the low niches of small bodies
      pill(leaf[0] + 0.04, 1.42, leaf[1] - 0.04, 1.47, 0.08, 0.05, 0.24, 0.08);                                     // the drapery that crosses each door
      flow(leaf[0], leaf[1], 1.34, 2.4, 6, 0.24); crowd(leaf[0] + 0.1, leaf[1] - 0.1, 1.62, 2.24, 16, 0.38, 0.56, 3.14, 0.24, 0.05, 0.1, 0.07, [leaf[0] + 0.02, leaf[1] - 0.02, 1.34, 2.4]);
      flow(leaf[0], leaf[1], 2.5, 3.84, 14, 0.24); crowd(leaf[0] + 0.1, leaf[1] - 0.1, 2.78, 3.6, 7, 0.36, 0.5, 1.4, 0.24, 0.04, 0.07, 0.02, [leaf[0] + 0.02, leaf[1] - 0.02, 2.49, 3.84]);
      relBody(s * 1.5, 5.02, 0.46, s * 0.9, 0.56, 0.07, 0.05); relBody(s * 1.46, 4.9, 0.36, -s * 0.6, 0.56, 0.06); pill(s * 1.72, 5.2, s * 1.34, 5.22, 0.09, 0.07, 0.56, 0.04); // figures on the corner blocks
      crowd(s < 0 ? -1.12 : 0.3, s < 0 ? -0.3 : 1.12, 4.42, 4.72, 12, 0.5, 0.64, 0.3, 0.12, 0.05, 0.08, 0.03, [-1.17, 1.17, 4.07, 5.06]);      // the tympanum crowd, each side of the Thinker
    }
    gs.push(box(-1.22, 1.22, -0.3, 0.2, -0.3, 0.76), box(-1.22, 1.22, 0.2, 0.42, -0.3, 0.64), box(-1.22, 1.22, 0.42, 0.66, -0.3, 0.52), box(-1.22, 1.22, 0.66, 0.9, -0.3, 0.4)); // the sill steps
    gs.push(box(-1.06, 1.06, 0.88, 3.98, -0.3, 0.24), box(-0.04, 0.04, 0.66, 3.98, -0.3, 0.44));   // the leaves' ground, the meeting bar
    gs.push(box(-1.3, 1.3, 3.93, 4.05, -0.3, 0.72));                                                // the lintel shelf
    gs.push(box(-1.19, 1.19, 4.05, 5.08, -0.3, 0.12), box(-1.25, 1.25, 5.08, 5.3, -0.3, 0.5));      // tympanum, its head frame
    gs.push(box(-1.74, 1.74, 5.3, 5.42, -0.3, 0.6), box(-1.8, 1.8, 5.42, 5.55, -0.3, 0.4));         // the cornice
    for (let i = 0; i < 24; i++) { const u = -1.18 + i * 0.1026 + (q() - 0.5) * 0.04, y = 5.13 + q() * 0.03, l = 0.09 + q() * 0.05; pill(u, y, u + (q() - 0.5) * 0.05, y + l, 0.034 + q() * 0.018, 0.05, 0.5, 0.03); } // the frieze of heads, no two alike
    for (let i = 0; i < 16; i++) { const u = -1.62 + q() * 3.24, a = (q() - 0.5) * 2.4, L = 0.12 + q() * 0.18; pill(u, 5.36, u + Math.cos(a) * L, 5.36 + Math.sin(a) * 0.05, 0.03, 0.04, 0.6, 0.02); } // skulls and thorn stems on the cornice
    flow(-1.19, 1.19, 4.1, 5.04, 10, 0.12);
    relBody(-0.52, 3.72, 0.42, 1.25, 0.34, 0.08, 0.06); relBody(0, 3.3, 0.36, 0, 0.44, 0.05, 0.06); // the falling figure under the lintel; the small figure on the meeting bar
    gs.push(new THREE.IcosahedronGeometry(1, 0).scale(0.2, 0.26, 0.18).translate(0, 4.25, 0.3), box(-0.3, 0.3, 4.05, 4.13, 0.34, 0.68)); // the Thinker's rock, the slab at his feet
    LY = 0.5; LX = 0.25; // full figures: stronger light on their facets
    fig(0, 4.13, 0.36, 0.72, 0, POSE.thinker, 0.06);
    fig(-0.36, 5.55, 0.12, 0.8, 0.95, POSE.shade); fig(0, 5.55, -0.02, 0.8, 0, POSE.shade); fig(0.36, 5.55, 0.12, 0.8, -0.95, POSE.shade); // the Three Shades, heads meeting
    putAll(F, gs, ['#2b2419', '#4a3e2c', 0, 6]); putAll(F, fr, ['#5a4b34', '#6e5c40', 0, 6]);
    // Adam and Eve, placed from the front photos in the Gates' own frame
    for (const [u, v, h, pose] of [[-3.15, 1.35, 1.95, POSE.adam], [3.2, 1.35, 1.75, POSE.eve]]) {
      ps.push(box(u - 0.62, u + 0.62, -0.1, 0.5, v - 0.62, v + 0.62)); post(F, u, v, 0.65);
      hi.push(new THREE.IcosahedronGeometry(1, 0).scale(0.56, 0.1, 0.44).translate(u, 0.56, v)); // the bronze base each stands on
      if (pose === POSE.adam) hi.push(new THREE.IcosahedronGeometry(1, 0).scale(0.26, 0.22, 0.24).translate(u + 0.25, 0.66, v + 0.22)); // the rock under his raised foot
      fig(u, 0.6, v, h, 0, pose);
    }
    const OSM = [ // [world x, z, h, pose, plinth h, plinth half-size]: OSM's named nodes, low-poly stand-ins for each piece
      [-82.1, -535.8, 0.75, 'bust', 1.05, 0.34], [-77.5, -534.8, 0.75, 'bust', 1.05, 0.34], [-80.4, -547.3, 1.2, 'torso', 0.55, 0.55], [-72.9, -544.3, 2.0, 'stand', 0.16, 0.6], // Pierre de Wissant, Jean d'Aire heads, Falling Man, Jean d'Aire
      [-74.9, -553.6, 2.1, 'walk', 0.3, 0.62], [-76.2, -560.8, 1.5, 'torso', 0.55, 0.6], [-67.7, -564.0, 1.3, 'walk', 0.55, 0.5], // Walking Man, Cybele, Prayer
      [-43.1, -551.4, 1.5, 'stand', 0.5, 0.5], [-47.7, -546.3, 1.2, 'torso', 0.55, 0.7], [-65.9, -540.2, 1.9, 'stand', 0.5, 0.6], [-45.9, -538.5, 1.2, 'seated', 0.5, 0.55], // Meditation, Martyr, Spirit of Eternal Repose, Caryatid with Urn
      [-58.6, -533.8, 1.5, 'stand', 0.5, 0.6], [-75.0, -519.5, 1.9, 'stand', 0.9, 0.5], [-55.8, -525.0, 2.3, 'stand', 1.1, 0.6], [-38.0, -558.4, 1.5, 'stand', 0.5, 0.5], [-51.7, -534.8, 1.2, 'seated', 0.5, 0.55], // Orpheus, Bastien-Lepage, Claude Lorrain, Meditation, Caryatid with Stone
    ];
    const uvOf = (wx, wz) => { const dx = wx - x, dz = wz - z; return [dx * F.c + dz * F.s, -dx * F.s + dz * F.c]; };
    for (const [wx, wz, h, pose, py, ph] of OSM) {
      const [u, v] = uvOf(wx, wz), y0 = gy(F, u, v);
      ps.push(box(u - ph, u + ph, y0 - 0.1, y0 + py, v - ph, v + ph));
      bronze(hi, u, y0 + py, v, h, r() * 6.28, pose);
      post(F, u, v, ph + 0.05);
    }
    { // the Three Shades group on its long low plinth seen from Lomita, and the garden's stone name block
      const [u, v] = uvOf(-37.6, -544.1), y0 = gy(F, u, v);
      ps.push(box(u - 2.0, u + 2.0, y0 - 0.1, y0 + 0.28, v - 1.0, v + 1.0));
      for (const [du, dv, rt] of [[-0.75, 0.15, 0.9], [0, -0.1, 0], [0.75, 0.15, -0.9]]) fig(u + du, y0 + 0.28, v + dv, 2.0, rt, POSE.shade);
      solid(F, u - 2.0, u + 2.0, v - 1.0, v + 1.0);
      const [su, sv] = uvOf(-31.8, -551.5), sy = gy(F, su, sv);
      put(F, box(su - 0.25, su + 0.25, sy - 0.1, sy + 1.45, sv - 1.3, sv + 1.3), ['#c9c0ab', '#dcd3bd', sy, sy + 1.45]); solid(F, su - 0.25, su + 0.25, sv - 1.3, sv + 1.3);
    }
    // oval stone benches on the terrace (one square in front of the Gates in the photos, one at OSM's mapped bench)
    const [bu, bv] = uvOf(-57.7, -559.0), bench = [];
    for (const [u, v] of [[0, 4.7], [bu, bv]]) {
      bench.push(new THREE.CylinderGeometry(0.62, 0.68, 0.34, 14).translate(u, 0.17, v), new THREE.SphereGeometry(1, 16, 6).scale(1.42, 0.24, 0.72).translate(u, 0.5, v));
      post(F, u, v, 0.9);
    }
    putAll(F, bench, '#d9d0bc');
    putAll(F, hi, ['#4a4130', '#7c6d4e', 0, 7]);
    putAll(F, ps, '#e4dfd2');
    const bz = new THREE.BufferGeometry(); bz.setAttribute('position', new THREE.Float32BufferAttribute(bzP, 3)); bz.setAttribute('color', new THREE.Float32BufferAttribute(bzC, 3)); bz.computeVertexNormals();
    put(F, bz, '#000000', true);
  }

  // Richard Serra, Sequence (2006; on the Cantor's north side since 2019). Weathering steel, not bronze: 12 plates,
  // 3.89 x 12.4 x 19.87 m. Plan traced from the Esri aerial: two parallel S-curves, point-symmetric about the centre,
  // each the outer wall of one lobe and the inner wall of the other, so one corridor runs the whole way between them
  // and each lobe opens on a round room. The walls torque: their lean swaps along the run (2011 install and interior
  // photos). Two faces plus a top per step: about 2k triangles in the shared chunk, no draw call of its own.
  function sequence() {
    begin('sequence');
    const CX = -60, CZ = -652.6, g = heightAt(CX, CZ), H = 3.89, ch = chunk(CX, CZ);
    const A = [[2.9, -3.9], [2.55, -5.35], [1.04, -7.42], [-1.23, -8.59], [-3.87, -8.74], [-6.32, -7.42], [-8.09, -4.76], [-8.85, -1.56], [-7.83, 1.01], [-5.38, 2.34], [-2.74, 2.34], [-1.6, 1.95], [0.85, 0.78], [3.49, 0.08], [5.94, 0.35], [7.19, 1.56], [7.19, 3.4], [5.75, 5.23], [3.49, 5.93], [0.66, 5.54], [-1.04, 4.68]];
    const B = A.map(p => [-p[0], -p[1]]);
    const spline = (P, n = 8) => { // Catmull-Rom through the traced points
      const Q = [P[0], ...P, P[P.length - 1]], o = [];
      for (let i = 1; i < Q.length - 2; i++) for (let k = 0; k < n; k++) {
        const t = k / n, f = j => 0.5 * (2 * Q[i][j] + (Q[i + 1][j] - Q[i - 1][j]) * t + (2 * Q[i - 1][j] - 5 * Q[i][j] + 4 * Q[i + 1][j] - Q[i + 2][j]) * t * t + (3 * Q[i][j] - Q[i - 1][j] - 3 * Q[i + 1][j] + Q[i + 2][j]) * t * t * t);
        o.push([f(0), f(1)]);
      }
      o.push(P[P.length - 1]); return o;
    };
    const LOW = col3('#8c4f1e'), TOP = col3('#b56e2a');
    const rust = (s, y) => { const k = 0.93 + 0.07 * Math.sin(s * 0.9 + 1.3 * Math.sin(s * 0.31)) + 0.04 * Math.sin(s * 3.7), t = Math.min(1, Math.max(0, y)); return [0, 1, 2].map(i => (LOW[i] + (TOP[i] - LOW[i]) * t) * k); };
    const quad = (a, b, c, d, na, nb, ca, cb, cc, cd) => { // quad a b c d, wound to agree with its normals
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx, flip = cx * na[0] + cy * na[1] + cz * na[2] < 0;
      const T = flip ? [[a, na, ca], [c, nb, cc], [b, nb, cb], [a, na, ca], [d, na, cd], [c, nb, cc]] : [[a, na, ca], [b, nb, cb], [c, nb, cc], [a, na, ca], [c, nb, cc], [d, na, cd]];
      for (const [p, n, col] of T) tri(ch, [[p]], n, col);
      count(2);
    };
    const ribbon = (P, phase) => {
      const pts = spline(P), N = pts.length; let run = 0;
      const rows = pts.map((p, i) => {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(N - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]), tx = (b[0] - a[0]) / L, tz = (b[1] - a[1]) / L, nx = tz, nz = -tx;
        if (i) run += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
        const lean = 0.5 * Math.sin(run * 0.34 + phase), wx = CX + p[0], wz = CZ + p[1], nyK = lean / H, len = Math.hypot(1, nyK); // the face leans: its normal tips up or down accordingly
        return { x: wx, z: wz, tx: wx + nx * lean, tz: wz + nz * lean, nx, nz, s: run, nO: [nx / len, -nyK / len, nz / len], nI: [-nx / len, nyK / len, -nz / len] };
      });
      const t = 0.06, y0 = g - 0.5, y1 = g + H, up = [0, 1, 0]; // 12 cm thick, not the real 5: faces under 8 cm apart get shuffled by separateCoplanar, which opens slits
      for (let i = 0; i < N - 1; i++) {
        const a = rows[i], b = rows[i + 1];
        for (const [sgn, na, nb] of [[1, a.nO, b.nO], [-1, a.nI, b.nI]]) {
          const o = sgn * t;
          quad([a.x + a.nx * o, y0, a.z + a.nz * o], [b.x + b.nx * o, y0, b.z + b.nz * o], [b.tx + b.nx * o, y1, b.tz + b.nz * o], [a.tx + a.nx * o, y1, a.tz + a.nz * o], na, nb, rust(a.s, 0), rust(b.s, 0), rust(b.s, 1), rust(a.s, 1));
        }
        const c = rust(a.s, 1), d = rust(b.s, 1);
        quad([a.tx + a.nx * t, y1, a.tz + a.nz * t], [b.tx + b.nx * t, y1, b.tz + b.nz * t], [b.tx - b.nx * t, y1, b.tz - b.nz * t], [a.tx - a.nx * t, y1, a.tz - a.nz * t], up, up, c, d, d, c);
        if (i % 2 === 0) { const e = rows[Math.min(N - 1, i + 2)]; addSeg(a.x, a.z, e.x, e.z, 0.06, y1); } // collision on the floor line: the corridor stays walkable
      }
      for (const [e, sg] of [[rows[0], -1], [rows[N - 1], 1]]) { // the plate's two ends
        const n = [sg * e.nz, 0, -sg * e.nx], ca = rust(e.s, 0), cb = rust(e.s, 1);
        quad([e.x + e.nx * t, y0, e.z + e.nz * t], [e.x - e.nx * t, y0, e.z - e.nz * t], [e.tx - e.nx * t, y1, e.tz - e.nz * t], [e.tx + e.nx * t, y1, e.tz + e.nz * t], n, n, ca, ca, cb, cb);
      }
    };
    ribbon(A, 0.4); ribbon(B, 1.3);
  }

  // Deborah Kass, OY/YO (2019, installed Dec 2019): bright yellow painted aluminium block letters, 96 x 194.5 x 52 in, on a
  // pale plinth at the foot of the Cantor's steps on the axis of Museum Way. Photo (Cantor, via Zwicky, Stanford News): from
  // the road (east) it reads YO, Y on the south; from the steps (west) the same letters read OY.
  function oyYo() {
    begin('oyYo');
    const F = frame(-40, -619, 14.6, heightAt(-40 + 24 * 0.96771, -619 + 24 * 0.25207)), u0 = 24, Y0 = 0.3, D = 0.62;
    put(F, box(u0 - 0.72, u0 + 0.72, -0.3, Y0, -2.6, 2.6), ['#d7d5cf', '#f0efea', -0.3, Y0]);
    const ex = (shape, vc) => new THREE.ExtrudeGeometry(shape, { depth: D, bevelEnabled: false, curveSegments: 10 }).rotateY(-Math.PI / 2).translate(u0 + D / 2, Y0, vc);
    const Y = new THREE.Shape([[-0.4, 0], [0.4, 0], [0.4, 1.0], [1.22, 2.44], [0.33, 2.44], [0, 1.72], [-0.33, 2.44], [-1.22, 2.44], [-0.4, 1.0]].map(p => new THREE.Vector2(...p)));
    const O = new THREE.Shape(); O.absellipse(0, 1.22, 1.24, 1.22, 0, Math.PI * 2, false, 0);
    const hole = new THREE.Path(); hole.absellipse(0, 1.22, 0.46, 0.46, 0, Math.PI * 2, true, 0); O.holes.push(hole);
    // paint brighter than 1 so the letters stay signal yellow when the east face falls into shade (the photos' yellow never goes olive)
    const L = merge([ex(Y, 1.27), ex(O, -1.26)]); L.applyMatrix4(F.M);
    const lp = L.attributes.position.array, ln = L.attributes.normal.array;
    for (let i = 0; i < lp.length; i += 3) tri(F.ch, [[[lp[i], lp[i + 1], lp[i + 2]]]], [ln[i], ln[i + 1], ln[i + 2]], [1.55, 1.27, 0.03]);
    count(lp.length / 9);
    solid(F, u0 - 0.72, u0 + 0.72, -2.6, 2.6);
  }

  // ================================================================== Clark Center
  // James H. Clark Center (Foster + Partners 2003). Three curved wings in a horseshoe open to the north round a
  // pear-shaped courtyard. LiDAR roof ~17 m. Limestone outer walls with tall glazing; on the courtyard side
  // undulating glass with continuous cantilevered balconies at both upper levels, terracotta-red slab edges,
  // slender red posts carrying a deep oversailing roof, and a round plaza over the sunken auditorium.
  function clark() {
    const b = byId.get('w158630340'); if (!b) return;
    begin('clark');
    const g = b.g, o = ccw(b.rings[0]), ch = chunk(-368, -449), F = { ...W0, ch, g }, H = 16.8, RED = '#b85a40';
    const FL = FX({ type: 'punched', w: 1.7, h: 3.4, sp: 3.3, sill: 0.8, fh: 5.3, glass: '#47586a', trim: '#cfc3a8' });
    const FG = FX({ type: 'curtain_wall', w: 2, h: 5, sp: 2.4, sill: 0, fh: 5.3, glass: '#5b7387', trim: '#d9dde0' });
    const n = o.length, court = [];
    for (let i = 0; i < n; i++) {
      const a = o[i], c = o[(i + 1) % n], L = Math.hypot(c[0] - a[0], c[1] - a[1]), endCap = (a[1] + c[1]) / 2 < -494;
      const inner = L < 60 && !endCap; court.push(inner);
      face(F, [a[0], a[1]], [c[0], c[1]], -1, H, inner ? '#d9dde0' : '#dccdb0', inner ? FG : FL, 0);
      addSeg(a[0], a[1], c[0], c[1]);
    }
    // roof: a thin plane oversailing everything, with a terracotta fascia
    const ro = offsetRing(o, 1.5, 1);
    ctx.cap(ch, [ro], g + H + 0.6, col3('#e7e4dc')); count(ro.length);
    ctx.walls(ch, ro, 1, g + H, g + H + 0.75, g, col3(RED)); count(ro.length * 2);
    ctx.cap(ch, [o], g + H, col3('#d7d2c8'));
    // balconies along the courtyard chain at the two upper floors, red posts up to the roof
    const bo = offsetRing(o, 2.8, 1), ts = [], rail = [], posts = [];
    for (let i = 0; i < n; i++) {
      if (!court[i]) continue;
      const j = (i + 1) % n, A = o[i], Bp = o[j], A2 = bo[i], B2 = bo[j];
      for (const y of [5.3, 10.6]) {
        const Y = g + y;
        ts.push(...quadT([A[0], Y, A[1]], [Bp[0], Y, Bp[1]], [B2[0], Y, B2[1]], [A2[0], Y, A2[1]]));
        ts.push(...quadT([A2[0], Y - 0.4, A2[1]], [B2[0], Y - 0.4, B2[1]], [B2[0], Y, B2[1]], [A2[0], Y, A2[1]]));
        rail.push(...quadT([A2[0], Y, A2[1]], [B2[0], Y, B2[1]], [B2[0], Y + 1.1, B2[1]], [A2[0], Y + 1.1, A2[1]]));
      }
      const L = Math.hypot(B2[0] - A2[0], B2[1] - A2[1]), k = Math.max(1, Math.round(L / 9));
      for (let m = 0; m < k; m++) { const t = (m + 0.5) / k, x = A2[0] + (B2[0] - A2[0]) * t, z = A2[1] + (B2[1] - A2[1]) * t; posts.push(new THREE.CylinderGeometry(0.16, 0.16, H + 0.6, 6).translate(x, g + (H + 0.6) / 2, z)); addSeg(x, z, x, z, 0.25); }
    }
    put(F, triGeo(ts), RED); put(F, triGeo(rail), '#c6d0d4'); putAll(F, posts, RED);
    // round plaza over the auditorium: paved disc, a glazed ring, two curved limestone seat walls
    const pz = frame(-377, -412, 0, heightAt(-377, -412)), pg = [];
    put(pz, new THREE.CircleGeometry(9.5, 36).rotateX(-Math.PI / 2).translate(0, 0.06, 0), '#bdb8ad');
    put(pz, new THREE.RingGeometry(9.5, 10.6, 36).rotateX(-Math.PI / 2).translate(0, 0.07, 0), '#7f9aa8');
    for (const [r, h, a0] of [[12.5, 0.9, 0.55], [14.0, 1.4, 0.6]]) pg.push(new THREE.CylinderGeometry(r, r, h, 24, 1, true, Math.PI * a0, Math.PI * 0.75).translate(0, h / 2, 0), new THREE.RingGeometry(r - 0.5, r, 24, 1, Math.PI * (a0 - 0.5), Math.PI * 0.75).rotateX(-Math.PI / 2).translate(0, h, 0));
    putAll(pz, pg, '#e0d4b5');
  }

  // ================================================================== Encina Hall
  // Encina Hall (1891, Shepley Rutan & Coolidge): one ~97 m four-storey bar of rusticated buff sandstone under a
  // long red tile hip, with projecting end blocks and a rear centre wing. LiDAR eaves 13.8-15.4, ridges 18.5-20.8.
  // The north front's centre has a five-arch entrance loggia (~6 m) up a broad flight of steps.
  function encina() {
    const w = byId.get('w232841906'), c = byId.get('w232841915'), e = byId.get('w232841954'); if (!w || !c || !e) return;
    begin('encina');
    const F = frame(482, 20, 14.6, c.g), SAND = '#cdae7e', TR = '#dcc49a', TILE = '#a5503a';
    const S = (o = {}) => style({ wall: SAND, roof: TILE, trim: TR, glass: '#3d4555', win: { type: 'punched', w: 1.1, h: 1.9, sp: 2.8, sill: 0.9 }, floorH: 3.6,
      base: { h: 1.7, col: '#b8976a' }, cornice: { h: 0.6, col: TR }, ...o });
    block(frame(482, 20, 14.6, w.g), -48, -29.6, -30.2, 16.4, 15.0, S(), { hip: 5.2 });
    block(frame(482, 20, 14.6, e.g), 31.2, 48.9, -29.1, 16.2, 15.2, S(), { hip: 5.2 });
    block(F, -29.6, 31.3, -26.1, -5.1, 14.6, S(), { hip: 5.6 });
    block(F, -15, 15.5, -5.1, 16, 13, S({ win: { type: 'punched', w: 1.1, h: 1.8, sp: 2.8, sill: 0.9 } }), { hip: 3.6 });
    // the entrance loggia: five round arches with a balustraded flat top, steps down to the lawn
    arcade(F, [11.5, -26.1], [-7.5, -26.1], { wall: SAND, trim: TR, roof: '#b8976a', depth: 3.6, h: 6.0, span: 3.8, spring: 3.3, pw: 0.9, rise: 0.15 });
    put(F, box(-7.7, 11.7, 6.0, 6.9, -29.9, -29.5), TR);
    const st = [];
    for (let i = 0; i < 6; i++) st.push(box(-6.5, 10.5, 0, 0.2 * (i + 1), -29.7 - (6 - i) * 0.45, -29.7));
    putAll(F, st, '#d8cdb6');
    // paired round-arched windows over the entry (third floor), as on the photos
    face(F, [-7.5, -26.15], [11.5, -26.15], 8.0, 11.2, SAND, FX({ type: 'arched', w: 1.2, h: 2.2, sp: 3.0, sill: 0.4, fh: 3.2, glass: '#3d4555' }));
  }

  // Meyer Green (2015): the domed lawn south of the East Wing; its round paved seating circle with a low stone rim
  // (OSM ring footway w665219068, 18 m across, seen in Commons "Stanford University (2018) - 38.jpg").
  function meyerGreen() {
    begin('meyer');
    const x = 274.3, z = 156.6, F = frame(x, z, 14.6, minH(x, z, 9));
    put(F, new THREE.CircleGeometry(8.6, 36).rotateX(-Math.PI / 2).translate(0, 0.08, 0), '#a9a395');
    const rim = [];
    for (const [a0, len] of [[0.12, 0.88], [1.12, 0.76]]) rim.push(new THREE.CylinderGeometry(9.0, 9.0, 0.5, 26, 1, true, Math.PI * a0, Math.PI * len).translate(0, 0.25, 0),
      new THREE.CylinderGeometry(8.5, 8.5, 0.5, 26, 1, true, Math.PI * a0, Math.PI * len).translate(0, 0.25, 0),
      new THREE.RingGeometry(8.5, 9.0, 26, 1, Math.PI * (a0 - 0.5), Math.PI * len).rotateX(-Math.PI / 2).translate(0, 0.5, 0));
    putAll(F, rim, '#d2c6ad');
  }

  // ================================================================== second wave: students' daily places
  // Massing tables come from tools in the campus-refs notes: each footprint rasterised in its frame, the largest
  // rectangles extracted greedily, and LiDAR heights above the DTM measured per rectangle (eave = p20, top = p97).
  // A rect is [u0, u1, v0, v1, eave, top] in frame(c, deg); `rest` is the remainder's [eave, top].
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  // Frame-local edge matrix: x runs b -> a along a CCW ring edge, z points out of the wall, origin at m (world).
  const EM = (m, y, t) => new THREE.Matrix4().makeBasis(new V3(-t[0], 0, -t[1]), new V3(0, 1, 0), new V3(t[1], 0, -t[0])).setPosition(m[0], y, m[1]);
  const edges = ring => { const o = ccw(ring), out = []; for (let i = 0; i < o.length; i++) { const a = o[i], b = o[(i + 1) % o.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.5) continue;
    const t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; out.push({ a, b, L, t, n: [t[1], -t[0]], m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }); } return out; };
  const at = (gs, M) => gs.map(g => g.applyMatrix4(M));
  // Square piers along an edge (world), set `out` metres proud of the wall, full height h from ground g.
  function piers(ch, e, g, h, { sp = 5, w = 0.9, d = 0.9, out = 0.0, col = '#c9bca0', y0 = 0, end = 0.4, collide = true } = {}) {
    const n = Math.max(1, Math.round((e.L - 2 * end) / sp)), s = (e.L - 2 * end) / n, gs = [];
    for (let i = 0; i <= n; i++) { const x = -e.L / 2 + end + i * s; gs.push(box(x - w / 2, x + w / 2, y0, h, out, out + d));
      if (collide) { const p = [e.m[0] - e.t[0] * x + e.n[0] * (out + d / 2), e.m[1] - e.t[1] * x + e.n[1] * (out + d / 2)]; addSeg(p[0], p[1], p[0], p[1], Math.max(w, d) / 2); } }
    putAll({ ...W0, ch }, at(gs, EM(e.m, g, e.t)), col);
  }
  // Generic massing from a measured table: rect blocks (hip if they have a pitch), then the rest of the footprint.
  function massing(b, T, S, { rest = 'flat', restH = null, hipMax = 6, minRise = 1.3, gable = false, eaveFix = 2.6, skipRest = false } = {}) {
    const F = frame(T.c[0], T.c[1], T.deg, b.g), out = [];
    for (const [u0, u1, v0, v1, e0, top] of T.rects) {
      if (top < 2.5) continue;
      const eave = Math.max(e0, top - eaveFix), rise = top - eave;
      block(F, u0, u1, v0, v1, eave, S(eave, [u0, u1, v0, v1]), rise > minRise ? { hip: Math.min(hipMax, rise), gable } : 'flat');
      out.push({ r: [u0, u1, v0, v1], eave });
    }
    if (!skipRest) {
      const h = restH ?? clamp(Math.max(T.rest[0], T.rest[1] - 2.2), 3.2, 30);
      if (rest === 'low') { addBuilding(b.rings, h, S(h, null), { ground: b.g, base: b.g - 1.5, roof: 'none' }); lowRoof(chunk(...b.rings[0][0]), b.rings[0], b.g + h, 3, 1.2, S(h, null).roof, 0.7); }
      else addBuilding(b.rings, h, S(h, null), { ground: b.g, base: b.g - 1.5, roof: rest === 'baked' ? undefined : 'flat', idx: rest === 'baked' ? b.idx : null });
    }
    return { F, parts: out };
  }
  // Ivy (Roble): a continuous sheet of overlapping leaf clumps. blobs are [centre s along the edge, half width, y0, y1]; one starting
  // near the ground is a vine, widest at the root and narrowing as it climbs, one higher up a hanging mass. Clumps sit on a jittered
  // grid so nothing floats apart; holes [s0, s1, y0, y1] stay clear so the windows are never covered. Each disc is tilted 3.5-6 degrees
  // on both axes and sits 20+ cm out, so its edge stays over 9 cm off the wall: separateCoplanar() would push the wall back (up to ~1 m).
  function ivy(ch, e, g, blobs, holes, r, { cell = 0.52, rad = [0.24, 0.38], col = ['#34592c', '#47733a', '#5f8d45'] } = {}) {
    const gs = col.map(() => []), tilt = () => (r() < 0.5 ? -1 : 1) * (0.06 + r() * 0.05);
    const leaf = (s, yy, rr, k) => gs[k].push(new THREE.CircleGeometry(rr, 5, r() * 6).rotateX(tilt()).rotateY(tilt()).translate(e.L / 2 - s, yy, 0.2 + k * 0.06));
    const clear = (s, yy, m) => !holes.some(([a, b, c, d]) => s > a - m && s < b + m && yy > c - m && yy < d + m);
    const dy = cell * 0.62, dx = cell * 0.8;
    for (const [sc, sh, y0, y1] of blobs) {
      const vine = y0 < 1, ph = r() * 6;
      for (let yy = y0, row = 0; yy < y1; yy += dy, row++) {
        const t = (yy - y0) / (y1 - y0), half = sh * (vine ? 1 - 0.62 * Math.pow(t, 1.2) : 0.55 + 0.45 * Math.sin(t * Math.PI)) * (t > 0.88 ? (1 - t) / 0.12 * 0.7 + 0.3 : 1) + 0.2 * sh * Math.sin(yy * 1.3 + ph);
        for (let s0 = sc - half, i = 0; s0 <= sc + half; s0 += dx, i++) {
          const s = s0 + (r() - 0.5) * dx * 0.8, y = yy + (r() - 0.5) * dy * 0.8, rr = rad[0] + r() * (rad[1] - rad[0]);
          if (s < 0.3 || s > e.L - 0.3) continue;
          if ((i + row) % 2 === 0 && clear(s, y, rr * 1.45)) leaf(s, y, rr * 1.45, 0); // the dark mass behind, on every other clump
          if (clear(s, y, rr * 0.8)) leaf(s, y + (r() - 0.5) * 0.2, rr, 1 + Math.floor(r() * (col.length - 1)));
        }
      }
    }
    gs.forEach((g1, k) => { if (g1.length) putAll({ ...W0, ch }, at(g1, EM(e.m, g, e.t)), col[k]); });
  }

  // ---------------------------------------------------------------- Lathrop Library (former GSB South, 1966)
  // Rebuilt from ground photos: Commons "Lathrop Library 1.jpg" (east side: court, circular planter, passage under the
  // deck, pipe-tile wall) and "Lathrop Library 2.jpg" (west stair), Google Maps photos (west front on axis with the
  // bronze; a glass wedge skylight in the lower court). Plan and levels from Esri z20 and the 2020 LiDAR. Walk levels,
  // all drawn so they collide and carry you: the west plaza (+1.3) up a chevron and a central flight to the deck (+4.4),
  // through the breezeway under the mid block to the east deck and the north terrace; down an east stair to the lower
  // level (0): the sunken skylight court, the passage under the deck, the east walk, and the walk under the west deck.
  // Inferred, no photo: the breezeway's width, the east stair's position, the north and south elevations.
  function lathrop() {
    const b = byId.get('w232805685'); if (!b) return;
    begin('lathrop');
    const F = frame(254, -200, 14.6, b.g), DY = 4.4, UY = 7.8, LP = 1.3;
    const CON = '#cdba96', LT = '#d9c9a8', SOF = '#e7dcc4', TILE = '#b4573a', MEM = '#8e604c', DK = '#26282c', WOOD = '#b4904f', STEEL = '#2e2c2a', FLOOR = '#c9bfac', STEP = '#a79c8a';
    const con = [], lt = [], sof = [], dk = [], steel = [], floor = [], stp = [], plant = [], sky = [], red = [], canvas = [];
    const FX2 = FX({ type: 'punched', w: 1.02, h: 2.1, sp: 1.15, sill: 0.9, fh: 3.7, glass: '#37414f', trim: '#d8c8a8' }); // the mid block: two bands
    const FX1 = FX({ type: 'punched', w: 1.02, h: 2.6, sp: 1.15, sill: 3.0, fh: 8.3, glass: '#37414f', trim: '#d8c8a8' }); // the wings: a parapet and one band
    const GL = FX({ type: 'curtain_wall', w: 2.7, h: 3.2, sp: 3.0, sill: 0.2, fh: 4.0, glass: '#3a4450', trim: '#1e2023' });
    const pier = (u, v, nu, nv, y0, y1, w = 0.34, pr = 0.42) => con.push(nu ? box(Math.min(u + nu * pr, u - nu * 0.2), Math.max(u + nu * pr, u - nu * 0.2), y0, y1, v - w, v + w) : box(u - w, u + w, y0, y1, Math.min(v + nv * pr, v - nv * 0.2), Math.max(v + nv * pr, v - nv * 0.2)));
    // n wall panels a -> b (the lit side is to the left on the map, see face()), with a pier at every joint
    const bays = (a, c, n, y0, y1, col, fx, py0 = null) => {
      const L = Math.hypot(c[0] - a[0], c[1] - a[1]), tu = (c[0] - a[0]) / L, tv = (c[1] - a[1]) / L, nu = tv, nv = -tu;
      for (let i = 0; i < n; i++) face(F, [a[0] + (c[0] - a[0]) * i / n, a[1] + (c[1] - a[1]) * i / n], [a[0] + (c[0] - a[0]) * (i + 1) / n, a[1] + (c[1] - a[1]) * (i + 1) / n], y0, y1, col, fx, y0);
      if (py0 !== null) for (let i = 0; i <= n; i++) pier(a[0] + (c[0] - a[0]) * i / n, a[1] + (c[1] - a[1]) * i / n, nu, nv, py0, y1);
    };
    const glassRun = (a, c, _n, y0 = 0, y1 = 4.0) => bays(a, c, 1, y0, y1, '#2b2d31', GL); // one panel: under sp + 1 m the shader draws no glazing at all
    const eaveRing = (u0, u1, v0, v1, y, e, d = 3) => sof.push(box(u0 - e, u1 + e, y, y + 0.3, v0 - e, v0 + d), box(u0 - e, u1 + e, y, y + 0.3, v1 - d, v1 + e), box(u0 - e, u0 + d, y, y + 0.3, v0 + d, v1 - d), box(u1 - d, u1 + e, y, y + 0.3, v0 + d, v1 - d));
    const slope = (r0, y0, r1, y1, col) => { // a hip ring from rectangle r0 at y0 to r1 at y1 ([u0, u1, v0, v1])
      const P = (r, i, y) => [i === 0 || i === 3 ? r[0] : r[1], y, i < 2 ? r[2] : r[3]], ts = [];
      for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; ts.push(...quadT(P(r0, i, y0), P(r0, j, y0), P(r1, j, y1), P(r1, i, y1))); }
      put(F, triGeo(ts, 1), col);
    };
    const deck = (u0, u1, v0, v1) => lt.push(box(u0, u1, DY - 0.5, DY, v0, v1));
    const shrub = (u, v, y, r) => plant.push(new THREE.IcosahedronGeometry(1, 1).scale(r * 1.2, r * 0.8, r * 1.1).rotateY(u * 3 + v).translate(u, y + r * 0.55, v));
    // a dark steel rail (collides at waist height) along a frame axis, or sloped up a flight
    const rail = (a, c, y0, y1 = y0) => {
      const L = Math.hypot(c[0] - a[0], c[1] - a[1]), n = Math.max(1, Math.round(L / 1.8)), t = 0.025, ts = [];
      const nu = (c[1] - a[1]) / L * t, nv = -(c[0] - a[0]) / L * t;
      for (const h of [0.45, 0.98]) { // two runs, drawn as thin double-faced bands
        ts.push(...quadT([a[0], y0 + h, a[1]], [c[0], y1 + h, c[1]], [c[0], y1 + h + 0.06, c[1]], [a[0], y0 + h + 0.06, a[1]]));
      }
      for (let i = 0; i <= n; i++) { const p = i / n, u = a[0] + (c[0] - a[0]) * p, v = a[1] + (c[1] - a[1]) * p, y = y0 + (y1 - y0) * p; steel.push(box(u - 0.03 + nu, u + 0.03 + nu, y, y + 1.03, v - 0.03 + nv, v + 0.03 + nv)); }
      steel.push(triGeo(ts));
    };
    // a straight flight along u or v: top (y0) at the a end, n risers down to y1 at the c end
    const flight = (along, au, cu, av, cv, y0, y1, n, thick = 0.28, down = false) => {
      for (let i = 0; i < n; i++) {
        const p0 = i / n, p1 = (i + 1) / n, y = y0 + (y1 - y0) * i / Math.max(1, n - 1), a = Math.min(au, cu), z = Math.max(au, cu), c = Math.min(av, cv), d = Math.max(av, cv);
        stp.push(along ? box(Math.min(au + (cu - au) * p0, au + (cu - au) * p1), Math.max(au + (cu - au) * p0, au + (cu - au) * p1), down ? 0 : y - thick, y, c, d) : box(a, z, down ? 0 : y - thick, y, Math.min(av + (cv - av) * p0, av + (cv - av) * p1), Math.max(av + (cv - av) * p0, av + (cv - av) * p1)));
      }
    };

    // ------------------------------------------------ north wing and south wing, over recessed glazing
    const NU0 = -27.5, NU1 = 24.5, NV0 = -52.7, NV1 = -7.5, SU0 = -28.1, SU1 = 29.9, SV0 = 23.8, SV1 = 53.9, E1 = 12.7;
    bays([NU0, NV1], [NU0, NV0], 7, DY, E1, CON, FX1, 0); bays([NU0, NV0], [NU1, NV0], 8, DY, E1, CON, FX1, 0);
    bays([NU1, NV0], [NU1, NV1], 7, DY, E1, CON, FX1, DY); bays([NU1, NV1], [10.5, NV1], 2, DY, E1, CON, FX1, DY); bays([-21.8, NV1], [NU0, NV1], 1, DY, E1, CON, FX1, 0);
    bays([SU0, SV1], [SU0, 26.3], 4, DY, E1, CON, FX1, 0); bays([SU1, SV1], [SU0, SV1], 8, DY, E1, CON, FX1, 0);
    bays([SU1, SV0], [SU1, SV1], 4, DY, E1, CON, FX1, 0); bays([10.5, SV0], [SU1, SV0], 3, DY, E1, CON, FX1, DY); bays([SU0, 26.3], [-21.8, 26.3], 1, DY, E1, CON, FX1, 0);
    const GN = NU0 + 2.2, GS = SU0 + 2.2;
    glassRun([GN, NV1 - 2.2], [GN, NV0 + 2.2], 7); glassRun([GN, NV0 + 2.2], [NU1 - 2.2, NV0 + 2.2], 8); glassRun([NU1, NV0 + 2.2], [NU1, NV1], 7); glassRun([NU1, NV1], [10.5, NV1], 3); glassRun([-14.4, NV1 - 2.2], [GN, NV1 - 2.2], 2);
    face(F, [NU1 - 2.2, NV0 + 2.2], [NU1, NV0 + 2.2], 0, 4, '#2b2d31');
    glassRun([GS, SV1 - 2.2], [GS, 28.5], 3); glassRun([SU1 - 2.2, SV1 - 2.2], [GS, SV1 - 2.2], 8); glassRun([SU1 - 2.2, SV0 + 2.2], [SU1 - 2.2, SV1 - 2.2], 4); glassRun([GS, 28.5], [-14.4, 28.5], 2);
    // the passage's south wall under the deck: the ochre boarding of photo 1
    bays([10.5, SV0], [SU1 - 2.2, SV0], 3, 0, 4.0, WOOD, null); face(F, [SU1 - 2.2, SV0], [SU1 - 2.2, SV0 + 2.2], 0, 4, WOOD);
    for (const r of [[NU0, NU1, NV0, NV1], [SU0, SU1, SV0, SV1]]) sof.push(box(r[0], r[1], DY - 0.4, DY, r[2], r[3]));
    eaveRing(NU0, NU1, NV0, NV1, E1, 2.2); eaveRing(SU0, SU1, SV0, SV1, E1, 2.2);
    // north roof: a tile hip ring round a flat membrane with skylights and a light well
    slope([NU0 - 2.2, NU1 + 2.2, NV0 - 2.2, NV1 + 2.2], E1 + 0.3, [NU0 + 5, NU1 - 5, NV0 + 5, NV1 - 5], 16, TILE);
    put(F, box(NU0 + 5, NU1 - 5, 15.8, 16, NV0 + 5, NV1 - 5), MEM);
    for (const [u, v] of [[-19, -44], [-5, -41], [8, -39], [14, -42], [15, -35], [-21, -30], [-21, -25], [-16, -28], [-22, -19], [2, -22]]) sky.push(box(u - 1, u + 1, 16, 16.5, v - 0.9, v + 0.9));
    dk.push(box(-11, -1, 16, 16.1, -25, -15)); sky.push(box(-8, -4, 16.1, 16.9, -22, -18));
    // south roof: the same round two open courts
    slope([SU0 - 2.2, SU1 + 2.2, SV0 - 2.2, SV1 + 2.2], E1 + 0.3, [-23, 25, 31.3, 49], 15, TILE);
    for (const r of [[-23, 25, 31.3, 33], [-23, 25, 41, 49], [-23, -18, 33, 41], [-9, -3, 33, 41], [16, 25, 33, 41]]) put(F, box(r[0], r[1], 14.8, 15, r[2], r[3]), MEM);
    for (const [a, z] of [[-18, -9], [-3, 16]]) { // the courts: terrace floor, windows all round, umbrellas and a tree
      floor.push(box(a, z, DY - 0.4, DY, 33, 41));
      const n = Math.round((z - a) / 5);
      bays([z, 33], [a, 33], n, DY, 14.8, CON, FX2); bays([a, 41], [z, 41], n, DY, 14.8, CON, FX2); bays([a, 33], [a, 41], 2, DY, 14.8, CON, FX2); bays([z, 41], [z, 33], 2, DY, 14.8, CON, FX2);
      for (let k = 0; k < 2; k++) { const u = a + (z - a) * (k + 0.7) / 2.6, v = 37 + (k ? 1.5 : -1.5); canvas.push(new THREE.ConeGeometry(1.7, 0.7, 8).translate(u, DY + 2.75, v)); steel.push(cyl(u, v, 0.04, 0.04, DY, DY + 2.5, 5)); }
    }

    // ------------------------------------------------ the mid block: two window bands on a slab, lifted over a breezeway
    const MW = -21.8, ME = 10.5, MV0 = NV1, MV1 = 26.3, CU = -15.6, E2 = 15.4;
    bays([MW, MV1], [MW, MV0], 6, UY, E2, CON, FX2, UY - 0.2); bays([ME, MV0], [ME, MV1], 6, UY - 0.2, E2, CON, FX2, UY - 0.2);
    put(F, triGeo(quadT([MW, UY, MV0], [MW, UY, MV1], [CU, 7.1, MV1], [CU, 7.1, MV0]), -1), SOF); // the canted soffit over the deck
    sof.push(box(CU, ME, 7.1, UY - 0.2, MV0, MV1));
    face(F, [ME, 12], [ME, MV1], 7.1, UY - 0.2, LT); face(F, [ME, MV0], [ME, 12], 7.1, UY - 0.2, LT);
    for (const v of [-2.6, 3.4, 12.6, 18.6, 24]) { // mushroom columns, deck to soffit and on down to the walk
      con.push(box(CU - 0.42, CU + 0.42, 0, 6.7, v - 0.42, v + 0.42));
      dk.push(box(CU - 0.75, CU + 0.75, 6.25, 6.45, v - 0.2, v + 0.2), box(CU - 0.2, CU + 0.2, 6.25, 6.45, v - 0.75, v + 0.75));
      lt.push(box(CU - 1.1, CU + 1.1, 6.7, 7.1, v - 1.1, v + 1.1));
    }
    // lower floor behind the walk, upper lobbies behind the deck; the breezeway between them
    glassRun([-14.4, MV1 + 2.2], [-14.4, NV1 - 2.2], 7); glassRun([ME, NV1], [ME, SV0], 8);
    glassRun([CU, 4], [CU, MV0], 2, DY, 7.1); glassRun([CU, MV1], [CU, 12], 2, DY, 7.1); glassRun([ME, MV0], [ME, 4], 2, DY, 7.1); glassRun([ME, 12], [ME, SV0], 2, DY, 7.1);
    glassRun([ME, 4], [CU, 4], 6, DY, 7.1); glassRun([CU, 12], [ME, 12], 6, DY, 7.1);
    sof.push(box(MW - 2.2, MW + 3, E2, E2 + 0.3, MV0, MV1), box(ME - 3, ME + 2.2, E2, E2 + 0.3, MV0, MV1));
    for (let v = MV0 + 1; v < MV1; v += 1.7) for (const u of [MW - 1.6, ME + 1.6]) lt.push(box(u - 0.6, u + 0.6, E2 - 0.16, E2, v - 0.07, v + 0.07)); // rafters under the deep eave
    // its roof: tile rings up to a membrane plateau, and down again to the long light well
    const PO = [-16, 8, -8, 27], PI = [-12, 2, -6, 24], WL = [-9, -2, -4, 21];
    slope([MW - 2.2, ME + 2.2, MV0 - 6, MV1 + 2], E2 + 0.36, PO, 20, TILE); slope(PI, 20, WL, 17.2, TILE);
    for (const r of [[PO[0], PI[0], PO[2], PO[3]], [PI[1], PO[1], PO[2], PO[3]], [PI[0], PI[1], PO[2], PI[2]], [PI[0], PI[1], PI[3], PO[3]]]) put(F, box(r[0], r[1], 19.8, 20, r[2], r[3]), MEM);
    face(F, [WL[0], WL[2]], [WL[0], WL[3]], 8, 17.2, CON, FX2, 8); face(F, [WL[1], WL[3]], [WL[1], WL[2]], 8, 17.2, CON, FX2, 8);
    face(F, [WL[1], WL[2]], [WL[0], WL[2]], 8, 17.2, CON); face(F, [WL[0], WL[3]], [WL[1], WL[3]], 8, 17.2, CON);
    dk.push(box(WL[0], WL[1], 7.8, 8, WL[2], WL[3]));

    // ------------------------------------------------ decks (all at DY): west, breezeway, east, the north terrace
    deck(-26.4, CU, MV0, MV1); deck(CU, ME, 4, 12); deck(ME, 13, MV0, SV0); deck(13, 24.5, MV0, -3); deck(13, 22, 19, SV0); deck(22, 31, -3, SV0); deck(24.5, 31, MV0, -3); deck(NU1, 29, -50, MV0);
    con.push(box(-26.65, -26.4, DY - 0.7, DY + 0.25, MV0, 4), box(-26.65, -26.4, DY - 0.7, DY + 0.25, 12, MV1)); // the deck's concrete edge
    con.push(box(31, 31.25, DY - 0.9, DY + 0.5, MV0, -2.4), box(31, 31.25, DY - 0.9, DY + 0.5, 0, SV0)); // photo 1's heavy parapet, with its little slots
    for (let v = 1.4; v < SV0; v += 3.6) dk.push(box(31.25, 31.35, DY - 0.45, DY + 0.1, v - 0.07, v + 0.07));
    for (const [a, c] of [[[-26.5, MV0], [-26.5, 4]], [[-26.5, 12], [-26.5, MV1]], [[13, -3], [13, 19]], [[22, -3], [22, 19]], [[13, -3], [22, -3]], [[13, 19], [22, 19]], [[31.1, MV0], [31.1, -2.4]], [[31.1, 0], [31.1, SV0]], [[29, -50], [29, MV0]], [[NU1, -50], [29, -50]]]) rail(a, c, DY);
    for (const [u, v] of [[-25.6, -4], [-25.6, 1.6], [-25.6, 14.4], [-25.6, 20.5], [13.2, -3], [13.2, 19], [22, -3.2], [22, 19.2], [30.6, -7], [30.6, 23.3]]) con.push(box(u - 0.3, u + 0.3, 0, DY - 0.5, v - 0.3, v + 0.3));
    for (let v = -48; v < -8; v += 6.5) con.push(box(28.5, 29, 0, DY - 0.5, v - 0.25, v + 0.25));
    // planters on the rail, tables and canvas umbrellas on the terrace (the article's "sunny balcony")
    for (const [u0, u1, v0, v1] of [[-26.3, -25.2, -7, 2.6], [-26.3, -25.2, 13.4, 25.8], [29.6, 30.9, 3, 22]]) {
      con.push(box(u0, u1, DY, DY + 0.55, v0, v1));
      const n = Math.round((v1 - v0) / 1.5); for (let i = 0; i < n; i++) shrub((u0 + u1) / 2, v0 + (v1 - v0) * (i + 0.5) / n, DY + 0.45, 0.55);
    }
    for (let v = -43; v < -9; v += 8.5) { canvas.push(new THREE.ConeGeometry(1.5, 0.6, 8).translate(26.8, DY + 2.7, v)); steel.push(cyl(26.8, v, 0.04, 0.04, DY, DY + 2.45, 5)); sof.push(cyl(26.8, v, 0.55, 0.55, DY + 0.68, DY + 0.72, 8)); }

    // ------------------------------------------------ west front: plaza, sunken walk, chevron, landing, central flight
    const AX = 8, st = 6, RS = 0.16, LAND = LP + st * RS;
    { const tops = [], risers = [];
      for (let i = 0; i < st; i++) {
        const ua = -42.4 + 0.45 * i, uf = ua + 3.6, w = 12.5 - 0.75 * i, y = LP + RS * (i + 1), yb = LP - 0.25;
        const A = [ua, AX], R = [uf, AX + w], Rb = [-36, AX + w], Lb = [-36, AX - w], Lf = [uf, AX - w], p3 = (p, yy) => [p[0], yy, p[1]];
        tops.push(...quadT(p3(A, y), p3(R, y), p3(Rb, y), p3(Lb, y)), [p3(A, y), p3(Lb, y), p3(Lf, y)]);
        for (const [s, t] of [[A, R], [R, Rb], [Lf, A], [Lb, Lf]]) risers.push(...quadT(p3(s, yb), p3(t, yb), p3(t, y), p3(s, y)));
      }
      put(F, triGeo(tops, 1), STEP); put(F, triGeo(risers), '#8d8373');
    }
    stp.push(box(-36, -31, 0, LAND, AX - 4.4, AX + 4.4));
    flight(true, -31, -26.4, AX - 4, AX + 4, LAND + (DY - LAND) / 13, DY, 13);
    rail([-31, AX - 4], [-26.4, AX - 4], LAND, DY); rail([-31, AX + 4], [-26.4, AX + 4], LAND, DY);
    for (const v of [AX - 4.2, AX + 4.2]) rail([-36, v], [-31, v], LAND);
    // flanking planter blocks, with grasses (photo 2's plaque is on the south one)
    for (const [v0, v1] of [[-4.5, AX - 4.4], [AX + 4.4, 20.5]]) {
      con.push(box(-36, -31, 0, 3.0, v0, v1));
      const n = Math.round((v1 - v0) / 1.2); for (let i = 0; i < n; i++) for (const u of [-35, -33.5, -32]) plant.push(new THREE.IcosahedronGeometry(1, 1).scale(0.8, 0.5, 0.75).translate(u + (i % 2) * 0.2, 3.0, v0 + (v1 - v0) * (i + 0.5) / n));
    }
    // the plaza's edge over the sunken walk, with a stair down at each end
    for (const [v0, v1] of [[-12, -11], [-6.5, -4.5], [20.5, 22], [26.5, 28]]) { floor.push(box(-36, -31, 0, LP, v0, v1)); rail([-31, v0], [-31, v1], LP); }
    flight(true, -34.4, -31, -11, -6.5, LP - 0.16, 0.05, 8, 0.3, true); flight(true, -34.4, -31, 22, 26.5, LP - 0.16, 0.05, 8, 0.3, true);
    floor.push(box(-36, -34.4, 0, LP, -11, -6.5), box(-36, -34.4, 0, LP, 22, 26.5)); // the stair heads
    for (const v of [-11, -6.5, 22, 26.5]) rail([-34.4, v], [-31, v], LP, 0.05);
    // the sunken walk (level 0), under the deck and flight, and on round the wings
    floor.push(box(-31, -14.4, -0.3, 0.05, -9.7, MV1 + 2.2), box(-31, NU0 + 2.2, -0.3, 0.05, -14, -9.7), box(-31, SU0 + 2.2, -0.3, 0.05, 28.5, 32));
    // the bronze, on axis at the plaza's west edge: two black piers and a lintel in a ring of grey stone
    { const u = -44.3, v = AX + 0.4, y = gy(F, u, v);
      floor.push(cyl(u, v, 3.1, 3.1, y - 0.1, y + 0.3, 24)); dk.push(cyl(u, v, 2.8, 2.55, y + 0.3, y + 0.46, 24));
      const blk = [new THREE.CylinderGeometry(0.42, 0.6, 3.9, 8).scale(1, 1, 1.25).translate(u, y + 2.25, v - 1.45), new THREE.CylinderGeometry(0.5, 0.72, 5.2, 8).scale(1, 1, 1.5).translate(u, y + 2.9, v + 1.2), new THREE.BoxGeometry(1.05, 1.15, 3.1).translate(u, y + 4.6, v - 0.1), new THREE.IcosahedronGeometry(0.7, 0).scale(0.8, 0.7, 1.3).translate(u, y + 5.35, v + 0.75)];
      putAll(F, blk, ['#191b1e', '#34373b', y, y + 6]);
    }

    // ------------------------------------------------ east side: the sunken court, passage, east walk, east stair
    floor.push(box(13, 22, -0.2, 0.08, -3, 18.5), box(ME, 36, -0.2, 0.08, 18.5, SV0), box(ME, 36, -0.2, 0.08, MV0, -3), box(ME, 13, -0.2, 0.08, -3, 18.5), box(31, 36, -0.2, 0.08, -3, 18.5), box(29, 34, -0.2, 0.08, -20, MV0));
    // the glazed block under the east deck: photo 1's black-framed corner; the passage runs along its south side
    glassRun([22, 18.5], [22, -3], 7); glassRun([22, -3], [31, -3], 3); glassRun([31, -3], [31, 18.5], 7); glassRun([31, 18.5], [22, 18.5], 3);
    con.push(box(30.6, 31.05, 0, DY - 0.5, 18.1, 18.55));
    // the wedge skylights: a concrete curb, a sloped glass box with a dark top bar
    for (const v of [1.5, 8, 14.5]) {
      con.push(box(15.2, 19.8, 0, 0.55, v - 1.3, v + 1.3));
      const a = [15.5, 0.55], c = [19.5, 0.55], t = [19.5, 2.8], ts = [];
      for (const w of [v - 1.15, v + 1.15]) ts.push([[a[0], a[1], w], [c[0], c[1], w], [t[0], t[1], w]]);
      ts.push(...quadT([a[0], a[1], v - 1.15], [t[0], t[1], v - 1.15], [t[0], t[1], v + 1.15], [a[0], a[1], v + 1.15]), ...quadT([c[0], c[1], v - 1.15], [t[0], t[1], v - 1.15], [t[0], t[1], v + 1.15], [c[0], c[1], v + 1.15]));
      put(F, triGeo(ts), ['#7fb0ac', '#bcd8d2', 0.5, 2.9]);
      lt.push(box(19.4, 19.9, 2.8, 3.25, v - 1.3, v + 1.3));
    }
    for (const [u0, u1, v0, v1] of [[13.2, 14.6, -2.2, 3], [13.2, 14.6, 12, 18]]) { con.push(box(u0, u1, 0, 0.7, v0, v1)); for (let v = v0 + 0.7; v < v1; v += 1.5) shrub((u0 + u1) / 2, v, 0.6, 0.6); }
    // the stair down off the east deck: a landing, then one long flight south along the deck's edge
    floor.push(box(31.2, 33.8, DY - 0.5, DY, -2.4, 0));
    flight(false, 31.2, 33.8, 0, 8.8, DY - 0.16, 0.08, 27);
    rail([33.8, -2.4], [33.8, 0], DY); rail([31.2, -2.4], [33.8, -2.4], DY); rail([33.8, 0], [33.8, 8.8], DY, 0.08);
    con.push(box(33.8, 34.2, 0, 0.12, 8.7, 9.1));
    // the circular planter by the passage mouth, and the stepped pipe-tile wall along the brick walk
    { const u = 37.6, v = 25.6, y = gy(F, u, v) + 0.1; floor.push(cyl(u, v, 3.1, 3.1, y - 0.5, y + 0.3, 20), cyl(u, v, 2.8, 2.8, y + 0.3, y + 0.62, 20));
      for (let i = 0; i < 9; i++) { const a = i * 0.7, r = i < 5 ? 1.8 : 0.8; shrub(u + Math.cos(a) * r, v + Math.sin(a) * r, y + 0.55, 0.7); } }
    { const U = 39.6, y0 = 0, yT = 1.72;
      lt.push(box(U, U + 0.42, y0, yT - 1.0, -14, 15.5), box(U - 0.06, U + 0.48, yT, yT + 0.14, -14, 15.5));
      for (let v = -13.6; v < 15.4; v += 7) lt.push(box(U - 0.03, U + 0.45, y0, yT, v - 0.3, v + 0.3));
      for (let v = -13.2; v < 15.3; v += 0.66) for (const y of [yT - 0.75, yT - 0.32]) if ((v + 13.6) % 7 > 0.5 && (v + 13.6) % 7 < 6.5) red.push(new THREE.CylinderGeometry(0.28, 0.28, 0.36, 8, 1, true).rotateZ(Math.PI / 2).translate(U + 0.2, y, v + (y > yT - 0.5 ? 0.33 : 0)));
      dk.push(box(U + 0.18, U + 0.22, y0, yT, -14, 15.5));
      const yU = gy(F, 40.6, 17.2) + 0.03;
      flight(true, 40.2, 36.2, 15.6, 18.9, yU - (yU - 0.08) / 6, 0.08, 6, 0.2, true);
      rail([40.2, 15.6], [36.2, 15.6], yU, 0.08); rail([40.2, 18.9], [36.2, 18.9], yU, 0.08);
    }

    putAll(F, con, [CON, LT, 0, 16]); putAll(F, lt, LT); putAll(F, sof, SOF); putAll(F, dk, DK); putAll(F, floor, FLOOR); putAll(F, stp, STEP); putAll(F, steel, STEEL);
    putAll(F, plant, ['#4f7a31', '#a2c552', 0, 7]); putAll(F, sky, '#cfe0dc'); putAll(F, red, '#b0583a'); putAll(F, canvas, '#efe9da');
  }

  // ---------------------------------------------------------------- Littlefield Center (GSB, 1987)
  // A U open to the south: north bar and two side wings, eave ~15, tile hips; square corner pavilions with pyramid roofs
  // to ~24. Google Maps photos: cream cast stone, tall recessed bays, two-storey windows with brown spandrels. Lasuen
  // Mall runs through the north bar's middle (OSM way 694397329, tunnel=building_passage, u ~ -0.3) under a barrel vault:
  // stepped stone arch rings, round columns on plinths, potted agaves, dark paver mats on cream stone, "LITTLEFIELD
  // MANAGEMENT CENTER" round the arch and a big three-part window above, on both faces. From the wing's foot a
  // timber-raftered tile pergola on round columns runs south to Lathrop (Esri z20 for its line; photos for its look).
  function littlefield() {
    const b = byId.get('w232805717'); if (!b) return;
    begin('littlefield');
    const F = frame(235, -324, 14.6, b.g), W = '#e2d6bb', TR = '#f0e7d2', STN = '#dccdac', BROWN = '#7f5740', GLS = '#39465a', Y1 = 6.4, EAVE = 15;
    const S = (o = {}) => style({ wall: W, roof: '#b4573a', trim: TR, glass: GLS, win: { type: 'punched', w: 1.7, h: 5.7, sp: 4.2, sill: 0.45 }, floorH: EAVE - Y1, base: null, cornice: { h: 0.6, col: TR }, ...o });
    const LOW = S({ win: { type: 'punched', w: 1.9, h: 3.7, sp: 4.2, sill: 0.3 }, floorH: Y1, base: { h: 0.7, col: '#d2c29d' }, cornice: null }), PLAIN = { ...LOW, win: { type: 'none' }, base: null };
    const bar = (u0, u1, v0, v1, roof = { hip: 4.2 }) => { block(F, u0, u1, v0, v1, Y1, LOW, 'none'); block(F, u0, u1, v0, v1, EAVE, S(), roof, Y1); };
    bar(-36.2, -22, -2.2, 26.5); bar(23.8, 37, -2.1, 26.9);
    for (const [u0, u1] of [[-36.4, -22], [23.8, 37.1]]) block(F, u0, u1, -15.4, -2.2, 16.6, S({ win: { type: 'arched', w: 1.6, h: 2.6, sp: 3.2, sill: 1.0 }, floorH: 3.8, base: { h: 0.7, col: '#d2c29d' } }), { hip: 6.6 });

    // ---- the north bar, cut for the passage: walls stop at +-HW; the upper floors carry on over the vault
    const HW = 3.3, R = 2.7, SP = 3.5, V0 = -15.3, V1 = -2.2, CRN = SP + R;
    block(F, -22, -6, V0, V1, Y1, LOW, 'none'); block(F, 6, 23.8, V0, V1, Y1, LOW, 'none');
    block(F, -6, -HW, V0, V1, Y1, PLAIN, 'none'); block(F, HW, 6, V0, V1, Y1, PLAIN, 'none');
    block(F, -22, 23.8, V0, V1, EAVE, S(), { hip: 4.2 }, Y1);
    const stone = [], ring = [], dark = [], glass = [], brown = [], paver = [], ston = [];
    // the portal wall on each face, with a real arched hole in it
    for (const [v, n] of [[V0, -1], [V1, 1]]) {
      const sh = new THREE.Shape(); sh.moveTo(-HW, 0); sh.lineTo(HW, 0); sh.lineTo(HW, Y1); sh.lineTo(-HW, Y1); sh.closePath();
      const h = new THREE.Path(); h.moveTo(-R, 0); h.lineTo(-R, SP);
      for (let k = 1; k < 16; k++) { const a = Math.PI - k / 16 * Math.PI; h.lineTo(Math.cos(a) * R, SP + Math.sin(a) * R); }
      h.lineTo(R, SP); h.lineTo(R, 0); h.closePath(); sh.holes.push(h);
      const wall = new THREE.ShapeGeometry(sh, 1); if (n < 0) wall.rotateY(Math.PI); wall.translate(0, 0, v);
      stone.push(wall);
    }
    // stepped arch bands: front face, inner and outer reveals
    const band = (r0, r1, sp, z0, z1, into) => {
      const n = 14, ts = [], P = (r, k, z) => { const a = k / n * Math.PI; return [Math.cos(a) * r, sp + Math.sin(a) * r, z]; };
      for (let k = 0; k < n; k++) ts.push(...quadT(P(r0, k, z1), P(r1, k, z1), P(r1, k + 1, z1), P(r0, k + 1, z1)), ...quadT(P(r0, k, z0), P(r0, k, z1), P(r0, k + 1, z1), P(r0, k + 1, z0)), ...quadT(P(r1, k, z0), P(r1, k + 1, z0), P(r1, k + 1, z1), P(r1, k, z1)));
      into.push(triGeo(ts));
    };
    for (const [v, n] of [[V0, -1], [V1, 1]]) {
      band(R + 0.02, R + 0.58, SP, v - n * 0.05, v + n * 0.2, ring);
      band(R - 0.35, R, SP, v - n * 0.55, v + n * 0.02, ring);
      band(R - 0.62, R - 0.35, SP, v - n * 1.3, v - n * 0.55, ring);
      // the name, as dark letters round the arch
      const txt = 'LITTLEFIELD MANAGEMENT CENTER', sgn = n < 0 ? 1 : -1;
      [...txt].forEach((l, i) => { if (l === ' ') return; const a = Math.PI / 2 + sgn * (i - (txt.length - 1) / 2) * 0.092, r = R + 0.3; dark.push(new THREE.BoxGeometry(0.11, 0.2, 0.03).rotateZ(a - Math.PI / 2).translate(Math.cos(a) * r, SP + Math.sin(a) * r, v + n * 0.22)); });
      // recessed side doors with stone frames, and the two roundels above them
      for (const s of [-1, 1]) {
        dark.push(box(s * 4.85 - 0.72, s * 4.85 + 0.72, 0, 3.75, n < 0 ? v - 0.1 : v, n < 0 ? v : v + 0.1));
        for (const [a, z] of [[-0.98, -0.72], [0.72, 0.98]]) ston.push(box(s * 4.85 + a, s * 4.85 + z, 0, 4.0, n < 0 ? v - 0.22 : v - 0.02, n < 0 ? v + 0.02 : v + 0.22));
        ston.push(box(s * 4.85 - 1, s * 4.85 + 1, 3.75, 4.1, n < 0 ? v - 0.24 : v - 0.02, n < 0 ? v + 0.02 : v + 0.24));
        const rd = new THREE.CylinderGeometry(0.42, 0.42, 0.12, 12).rotateX(Math.PI / 2).translate(s * 4.85, 5.1, v + n * 0.06); ston.push(rd);
      }
      // above: the stone pier group, three-part window and a tall window either side, brown spandrels
      const zo = t => n < 0 ? [v - t, v + 0.05] : [v - 0.05, v + t];
      // (each layer 10+ cm proud of the last, or separateCoplanar buries it)
      ston.push(box(-7.3, 7.3, Y1, 13.6, ...zo(0.1)), box(-7.45, 7.45, Y1 - 0.2, Y1 + 0.2, ...zo(0.34)), box(-7.45, 7.45, 13.5, 13.8, ...zo(0.34)));
      // single outward quads: boxes here would share a back plane, and separateCoplanar pushes the big ones behind the stone
      const pane = (u0, u1, y0, y1, t) => { const a = n > 0 ? u0 : u1, z = n > 0 ? u1 : u0, w = v + n * t; return triGeo(quadT([a, y0, w], [z, y0, w], [z, y1, w], [a, y1, w])); };
      for (const [c, w] of [[0, 2.7], [-5.3, 0.9], [5.3, 0.9]]) {
        glass.push(pane(c - w, c + w, 7.0, 12.9, 0.22));
        brown.push(pane(c - w, c + w, 9.45, 10.5, 0.34));
        const nm = c ? [c] : [c - 0.9, c + 0.9]; for (const m of nm) brown.push(box(m - 0.05, m + 0.05, 7.0, 12.9, ...zo(0.34)));
        brown.push(box(c - w - 0.06, c - w + 0.02, 7.0, 12.9, ...zo(0.34)), box(c + w - 0.02, c + w + 0.06, 7.0, 12.9, ...zo(0.34)));
        ston.push(box(c - w - 0.15, c + w + 0.15, 6.85, 7.0, ...zo(0.46)));
      }
      for (const s of [-1, 1]) ston.push(cyl(s * 3.5, v + n * 0.1, 0.33, 0.33, 7.0, 12.9, 10));
    }
    // the barrel vault (seen from inside) with ribs, darkening to the crown
    { const n = 14, ts = [], P = (k, z) => { const a = k / n * Math.PI; return [Math.cos(a) * R, SP + Math.sin(a) * R, z]; };
      for (let k = 0; k < n; k++) ts.push(...quadT(P(k, V0 - 0.02), P(k + 1, V0 - 0.02), P(k + 1, V1 + 0.02), P(k, V1 + 0.02)));
      const g = triGeo(ts), po = g.attributes.position.array, nr = g.attributes.normal.array;
      for (let i = 0; i < po.length; i += 3) if (po[i] * nr[i] + (po[i + 1] - SP) * nr[i + 1] > 0) { nr[i] *= -1; nr[i + 1] *= -1; nr[i + 2] *= -1; }
      put(F, g, ['#a58f69', '#cdb890', SP, CRN]);
      for (const v of [-12.8, -10.1, -7.4, -4.7]) band(R - 0.26, R, SP, v - 0.28, v + 0.28, ring);
    }
    // imposts, columns on plinths, stone floor with dark paver mats, pots of agave
    for (const s of [-1, 1]) {
      const a = s < 0 ? -HW - 0.02 : R - 0.3, z = s < 0 ? -R + 0.3 : HW + 0.02;
      ston.push(box(a, z, SP - 0.18, SP + 0.14, V0 - 0.28, V1 + 0.28));
      for (const v of [-14.7, -11.5, -8.8, -6.1, -2.9]) {
        const u = s * 2.9;
        ston.push(cyl(u, v, 0.42, 0.42, 0.55, SP - 0.18, 12), box(u - 0.5, u + 0.5, 0, 0.55, v - 0.5, v + 0.5));
      }
      for (const v of [-14.2, -10.4, -7.1, -3.3]) {
        const u = s * 1.98, pts = [[0, 0], [0.24, 0], [0.36, 0.28], [0.38, 0.55], [0.3, 0.8], [0.26, 0.82]].map(p => new THREE.Vector2(...p));
        stone.push(new THREE.LatheGeometry(pts, 8).translate(u, 0.06, v));
        for (let k = 0; k < 5; k++) { const th = k * 1.257; paver.push(new THREE.ConeGeometry(0.1, 0.62, 4).translate(0, 0.31, 0).rotateZ(0.5).rotateY(th).translate(u, 0.84, v)); }
      }
    }
    put(F, box(-HW, HW, -0.2, 0.05, V0 - 3.8, V1 + 5.2), '#d8cbaf'); // cream stone and concrete, the mall's own width at either end
    const mats = []; for (const [c0, c1] of [[-18.9, -15.9], [-14.7, -12.4], [-11.3, -8.9], [-8.0, -5.6], [-5, -2.9], [-1.9, 4.8]]) mats.push(box(-1.65, 1.65, 0.05, 0.09, c0, c1));
    putAll(F, mats, '#5c5f64');
    // north apron and its bollards with a white band (the service road's stop line)
    { const bo = [], ba = []; for (const u of [-7.2, -4.2, -1.6, 1.6, 4.2, 7.2]) { const v = -22.3, y = gy(F, u, v); bo.push(cyl(u, v, 0.11, 0.11, y, y + 0.95, 8)); ba.push(cyl(u, v, 0.115, 0.115, y + 0.72, y + 0.79, 8)); }
      putAll(F, bo, '#1f2124'); putAll(F, ba, '#e8e6df'); }
    // hedges and two red benches where the courtyard path meets the south face (photos)
    { const hg = [], rb = []; for (const s of [-1, 1]) {
        hg.push(box(s * 3.4 - 0.5, s * 3.4 + 0.5, 0, 1.0, 1.0, 6.2), box(s * 7 - 2.2, s * 7 + 2.2, 0, 1.0, -1.6, -0.6));
        const u = s * 3.05; rb.push(box(u - 0.28, u + 0.28, 0.42, 0.48, 3, 4.6), box(s > 0 ? u - 0.31 : u + 0.25, s > 0 ? u - 0.25 : u + 0.31, 0.5, 0.9, 3, 4.6), box(u - 0.3, u + 0.3, 0, 0.42, 3.02, 3.1), box(u - 0.3, u + 0.3, 0, 0.42, 4.5, 4.58));
      }
      putAll(F, hg, ['#3f6a2e', '#6c9440', 0, 1]); putAll(F, rb, '#8c3d2a'); }
    // ---- the pergola south from the east wing's foot toward Lathrop: tile gable on rafters, round columns both sides
    { const u0 = 22.1, u1 = 25.7, v0 = 27, v1 = 61, n = 9, H = 4.0, gs = [], tb = [], um = (u0 + u1) / 2;
      for (let i = 0; i <= n; i++) { const v = v0 + (v1 - v0) * i / n;
        for (const u of [u0, u1]) { const y = gy(F, u, v); gs.push(cyl(u, v, 0.34, 0.3, y + 0.4, H, 10), box(u - 0.42, u + 0.42, y - 0.3, y + 0.4, v - 0.42, v + 0.42), box(u - 0.42, u + 0.42, H, H + 0.22, v - 0.42, v + 0.42)); } }
      for (const u of [u0, u1]) tb.push(box(u - 0.2, u + 0.2, H + 0.22, H + 0.55, v0 - 0.5, v1 + 0.5));
      for (let v = v0 - 0.3; v < v1 + 0.4; v += 1.15) tb.push(box(u0 - 0.45, u1 + 0.45, H + 0.55, H + 0.68, v - 0.06, v + 0.06));
      const r0 = H + 0.6, r1 = H + 1.5, ov = 0.75;
      put(F, triGeo([...quadT([u0 - ov, r0, v0 - 0.7], [u0 - ov, r0, v1 + 0.7], [um, r1, v1 + 0.7], [um, r1, v0 - 0.7]), ...quadT([u1 + ov, r0, v0 - 0.7], [u1 + ov, r0, v1 + 0.7], [um, r1, v1 + 0.7], [um, r1, v0 - 0.7])], 1), '#b05539');
      put(F, triGeo([...quadT([u0 - ov, r0 - 0.05, v0 - 0.7], [u0 - ov, r0 - 0.05, v1 + 0.7], [um, r1 - 0.05, v1 + 0.7], [um, r1 - 0.05, v0 - 0.7]), ...quadT([u1 + ov, r0 - 0.05, v0 - 0.7], [u1 + ov, r0 - 0.05, v1 + 0.7], [um, r1 - 0.05, v1 + 0.7], [um, r1 - 0.05, v0 - 0.7])], -1), '#5a4230');
      putAll(F, gs, ['#d9c79f', '#efe2c3', 0, 4]); putAll(F, tb, '#5a4230');
    }
    putAll(F, stone, W); putAll(F, ring, ['#d4c29c', '#e6d8b8', 0, 7]); putAll(F, ston, TR); putAll(F, dark, '#2f2d2b'); putAll(F, glass, GLS); putAll(F, brown, BROWN); putAll(F, paver, ['#3f6a35', '#7da04c', 0.8, 1.5]);
  }

  // ---------------------------------------------------------------- Stanford Law School (Crown Quadrangle, 1975)
  // Commons "Stanford Law School building.jpg": heavy board-marked concrete piers standing proud of deep,
  // full-height recessed glazed bays, a thick fascia, red tile hips. LiDAR: west block eave ~15, connector ~8.5,
  // east (Crown) block eave ~17 with a hip to ~23.
  function lawSchool() {
    const b = byId.get('w232805735'); if (!b) return;
    begin('law');
    const F = frame(215, 370, 14.6, b.g), CON = '#bdb197', DK = '#5d5a55';
    const S = (o = {}) => style({ wall: DK, roof: '#b4573a', trim: '#7b746a', glass: '#2f3644', win: { type: 'curtain_wall', w: 2.4, h: 3.1, sp: 2.6, sill: 0.2 }, floorH: 3.8, base: null, cornice: null, ...o });
    const parts = [[-62.6, -34.1, -28.3, 27.3, 15, 4.2], [-34.1, -3.1, -9.6, 4.8, 8.6, 2.4], [-3.1, 55.4, -28, 28, 17, 5.8]];
    for (const [u0, u1, v0, v1, eave, rise] of parts) {
      // the glazed wall sits 1.4 m behind the pier line; the piers and fascia carry the roof
      block(F, u0 + 1.4, u1 - 1.4, v0 + 1.4, v1 - 1.4, eave - 0.2, S(), 'none');
      hip(F, u0, u1, v0, v1, eave + 1.0, rise, '#b4573a', 0.6);
      put(F, box(u0 - 0.1, u1 + 0.1, eave - 1.3, eave + 1.0, v0 - 0.1, v1 + 0.1), [CON, '#d2c7ae', eave - 1.3, eave + 1]);
      const r = F.R(u0, u1, v0, v1);
      for (const e of edges(r)) piers(F.ch, e, F.g - 1, eave - 1.2 + 1, { sp: 5.2, w: 1.5, d: 1.4, out: -1.4, col: CON, end: 0.75 });
      solid(F, u0, u1, v0, v1);
    }
    // Crown Quad courtyard north of the connector: paving and a ring of seat walls round a tree well
    const pv = [new THREE.CircleGeometry(6, 28).rotateX(-Math.PI / 2).translate(-18.5, gy(F, -18.5, -19) + 0.05, -19)];
    putAll(F, pv, '#c7bca6');
    put(F, new THREE.CylinderGeometry(6.4, 6.4, 0.5, 28, 1, true).translate(-18.5, gy(F, -18.5, -19) + 0.25, -19), '#cfc4ad');
  }

  // ---------------------------------------------------------------- Arrillaga Family Dining Commons (2014)
  // Stanford Daily photos ("Arrillaga Dining Hall" entrance, 2017; SW corner, 2019), Commons "summer event" photos
  // and Street View (May 2026): buff cast-stone shell, tall recessed arches below, paired dark sash windows above a
  // string course, a very deep chocolate soffit under low tile hips. West front: name band and dark glazed doors
  // between two big piers, a recessed bay either side, a railed terrace with red umbrellas on top. Plan and roof from
  // Esri aerial: hip bars north and south, shed roofs east and west, an open mechanical well in the middle; the
  // south bar's west face stands ~4 m behind the north bar's. North and east elevations: no photo, same bay language.
  function afdc() {
    const b = byId.get('w333374283'); if (!b) return;
    begin('afdc');
    const F = frame(539, 219, 14.6, b.g), W = '#d8c9ae', TR = '#e2d4b9', TILE = '#b05539', SOF = '#5b4332', FR = '#1f1c1a', DARK = '#35424c';
    const EAVE = 10.3, STR = 5.75, walls = [], lines = [], frames = [], glassLo = [], glassHi = [];
    // Hidden faces count for separateCoplanar too: every overlay is buried well behind the plane it sits on, or its
    // back face drags single triangles of the wall away and opens cracks.
    // The dark core: seen through every opening as glass, it carries the collision. Inset from the shell, so no coplanar faces.
    const core = [[-24.8, -21], [19.8, -21], [19.8, 6.4], [23.7, 6.4], [23.7, 21.3], [-20.9, 21.3], [-20.9, 9.4], [-18, 9.4], [-18, 5.35], [-19.5, 5.35], [-19.5, -5.35], [-22, -5.35], [-22, -9.4], [-24.8, -9.4]];
    addBuilding([core.map(p => F.P(...p))], EAVE - 0.1, style({ wall: DARK, roof: TILE, win: { type: 'none' }, floorH: 5, ground: 'same' }), { ground: F.g, roof: 'none' });
    // A wall panel a -> b (frame u, v; faces t x up) with arched or square openings and their reveals.
    const shell = (a, b0, y0, y1, holes = [], d = 0.7, into = walls) => {
      const t = [b0[0] - a[0], b0[1] - a[1]], L = Math.hypot(...t), M = local([a[0], a[1], 0], t), ts = [];
      // A grid through every opening's edges, so all cells share corners: earcut would drop collinear points and its
      // T-junctions open into hairline cracks with the dark core behind them.
      const xs = new Set([0, L]), ys = new Set([y0, y1]);
      const arc = (h, k) => { const r = (h.x1 - h.x0) / 2, th = k / 8 * Math.PI; return [h.x0 + r + Math.cos(th) * r, h.y1 - r + Math.sin(th) * r, 0]; };
      for (const h of holes) {
        xs.add(h.x0); xs.add(h.x1); ys.add(h.y0); ys.add(h.y1);
        if (h.arch) { xs.add((h.x0 + h.x1) / 2); ys.add(h.y1 - (h.x1 - h.x0) / 2); }
        const ps = h.arch ? [[h.x0, h.y0, 0], [h.x1, h.y0, 0], ...Array.from({ length: 9 }, (_, k) => arc(h, k))] : [[h.x0, h.y0, 0], [h.x1, h.y0, 0], [h.x1, h.y1, 0], [h.x0, h.y1, 0]];
        ps.forEach((p, i) => { const q = ps[(i + 1) % ps.length]; if (p[0] !== q[0] || p[1] !== q[1]) ts.push(...quadT(p, q, [q[0], q[1], -d], [p[0], p[1], -d])); });
      }
      const X = [...xs].sort((p, q) => p - q), Y = [...ys].sort((p, q) => p - q);
      for (let i = 0; i + 1 < X.length; i++) for (let j = 0; j + 1 < Y.length; j++) {
        const x0 = X[i], x1 = X[i + 1], c0 = Y[j], c1 = Y[j + 1], cx = (x0 + x1) / 2, cy = (c0 + c1) / 2, h = holes.find(o => cx > o.x0 && cx < o.x1 && cy > o.y0 && cy < o.y1);
        if (!h) { ts.push(...quadT([x0, c0, 0], [x1, c0, 0], [x1, c1, 0], [x0, c1, 0])); continue; }
        if (!h.arch || cy < h.y1 - (h.x1 - h.x0) / 2) continue;
        const right = cx > (h.x0 + h.x1) / 2, C = [right ? h.x1 : h.x0, h.y1, 0]; // a spandrel: fan from the outer corner to the arc
        for (let k = right ? 0 : 4; k < (right ? 4 : 8); k++) ts.push([arc(h, k), C, arc(h, k + 1)]);
      }
      const g = triGeo(ts); g.applyMatrix4(M); into.push(g);
      return M;
    };
    // A run of bays along a wall: arched or square below, sash window above, pilasters, string course, collision.
    const run = (a, b0, n, { end = 1.3, arch = true, corner = 0, lo = 2.5, hi = 2.5 } = {}) => {
      const t = [b0[0] - a[0], b0[1] - a[1]], L = Math.hypot(...t), sp = (L - end * 2) / n, holes = [];
      for (let i = 0; i < n; i++) {
        const m = end + (i + 0.5) * sp, big = (corner & 1 && i === 0) || (corner & 2 && i === n - 1), w = big ? hi + 0.6 : hi;
        holes.push({ x0: m - lo / 2, x1: m + lo / 2, y0: 0, y1: arch ? 4.75 : 3.2, arch });
        holes.push({ x0: m - w / 2, x1: m + w / 2, y0: big ? 6.3 : 6.75, y1: 9.35 });
      }
      const M = shell(a, b0, -1.2, EAVE, holes);
      const ls = [box(-0.05, L + 0.05, STR, STR + 0.3, -0.4, 0.2)], fs = [], pane = (x0, x1, y0, y1) => new THREE.PlaneGeometry(x1 - x0, y1 - y0).translate((x0 + x1) / 2, (y0 + y1) / 2, -0.58);
      for (let i = 0; i <= n; i++) { const x = end + i * sp; ls.push(box(x - 0.28, x + 0.28, -1.2, EAVE - 0.1, -0.4, 0.1)); }
      for (let i = 0; i < n; i++) {
        const m = end + (i + 0.5) * sp, big = (corner & 1 && i === 0) || (corner & 2 && i === n - 1), w = big ? hi + 0.6 : hi, y0w = big ? 6.3 : 6.75;
        ls.push(box(m - w / 2 - 0.12, m + w / 2 + 0.12, y0w - 0.16, y0w, -0.4, 0.14)); // sill
        fs.push(box(m - 0.05, m + 0.05, y0w, 9.35, -0.85, -0.46), box(m - w / 2, m + w / 2, y0w + (9.35 - y0w) * 0.62, y0w + (9.35 - y0w) * 0.62 + 0.09, -0.85, -0.46), box(m - w / 2, m + w / 2, y0w + (9.35 - y0w) * 0.3, y0w + (9.35 - y0w) * 0.3 + 0.07, -0.85, -0.46));
        fs.push(box(m - 0.06, m + 0.06, 0, arch ? 3.4 : 3.2, -0.85, -0.46));
        if (arch) fs.push(box(m - lo / 2, m + lo / 2, 3.35, 3.46, -0.85, -0.46));
        const g0 = pane(m - lo / 2 - 0.1, m + lo / 2 + 0.1, 0, arch ? 4.8 : 3.3), g1 = pane(m - w / 2 - 0.1, m + w / 2 + 0.1, y0w - 0.1, 9.45);
        g0.applyMatrix4(M); g1.applyMatrix4(M); glassLo.push(g0); glassHi.push(g1);
      }
      for (const g of ls) { g.applyMatrix4(M); lines.push(g); }
      for (const g of fs) { g.applyMatrix4(M); frames.push(g); }
      const A = F.P(...a), Bp = F.P(...b0); addSeg(A[0], A[1], Bp[0], Bp[1]);
    };
    // ---- the shell, walking the footprint with the outside to the left
    run([-25.5, -21.7], [-25.5, -9.25], 3, { corner: 1 });                               // west, north of the entrance
    run([-21.6, 9.25], [-21.6, 22], 3, { corner: 2 });                                  // west, south of the entrance
    run([-21.6, 22], [24.4, 22], 10, { end: 1.6, corner: 1 });                          // south, on the patio
    run([24.4, 22], [24.4, 5.7], 4, { arch: false });                                   // east: service side
    shell([24.4, 5.7], [20.3, 5.7], -1.2, EAVE);
    run([20.5, 5.7], [20.5, -21.7], 6, { arch: false });
    run([20.5, -21.7], [-25.5, -21.7], 10, { end: 1.6, corner: 2 });                    // north, in the trees
    // ---- the entrance: two big piers, a name band, recessed bays with a covered balcony above
    const y = 7.3, gs = [];
    for (const [u0, v0, v1] of [[-25.5, -5.45, -2.75], [-24.5, 2.75, 5.45]]) {
      gs.push(box(u0, -19.2, -1.2, y, v0, v1), box(u0 - 0.12, -19.1, y, y + 0.14, v0 - 0.12, v1 + 0.12), box(u0 - 0.12, -19.1, STR, STR + 0.3, v0 - 0.12, v1 + 0.12));
      solid(F, u0, -19.5, v0, v1);
    }
    gs.push(box(-25.1, -19.2, 4.5, 6, -2.65, 2.65));                                    // name band and terrace slab
    gs.push(box(-25.4, -21.8, 4.6, 6, -9.4, -5.3), box(-21.5, -17.8, 4.6, 6, 5.3, 9.4)); // side bays: spandrel and balcony floor
    putAll(F, gs, W);
    shell([-25.5, -9.25], [-22, -9.25], -1.2, EAVE);                                    // returns and recess backs
    shell([-22.3, -5.22], [-19.5, -5.22], -1.2, EAVE);
    shell([-18, 9.25], [-21.6, 9.25], -1.2, EAVE);
    shell([-19.6, 5.48], [-17.9, 5.48], -1.2, EAVE);
    const bay = (u, v0, v1) => shell([u, v0], [u, v1], -1.2, EAVE, [{ x0: 1, x1: v1 - v0 - 1, y0: 0, y1: 3.2 }, { x0: 1.1, x1: v1 - v0 - 1.1, y0: 6.5, y1: 9.3 }], 0.1);
    bay(-22.12, -9.25, -5.1); bay(-18.12, 5.2, 9.25);
    shell([-19.62, -5.35], [-19.62, 5.35], 6, EAVE, [{ x0: 1.2, x1: 9.5, y0: 6.2, y1: 9.4 }], 0.1); // terrace wall with its window wall
    shell([-19.62, -5.35], [-19.62, -2.75], -1.2, 6); shell([-19.62, 2.75], [-19.62, 5.35], -1.2, 6);
    for (const v of [-3.15, -1.5, 0.15, 1.8, 3.45]) frames.push(box(-19.76, -19.4, 6.2, 9.4, v - 0.05, v + 0.05));
    frames.push(box(-19.76, -19.4, 8.3, 8.38, -4.15, 4.15));
    // door wall: pairs of glass doors under a transom
    for (const v of [-2.65, -1.45, 0, 1.45, 2.65]) frames.push(box(-19.78, -19.4, 0, 4.5, v - 0.07, v + 0.07));
    frames.push(box(-19.78, -19.4, 3.15, 3.3, -2.75, 2.75), box(-19.78, -19.4, 0, 0.12, -2.75, 2.75));
    const facing = (u, v0, v1, y0, y1) => new THREE.PlaneGeometry(v1 - v0, y1 - y0).rotateY(-Math.PI / 2).translate(u, (y0 + y1) / 2, (v0 + v1) / 2);
    glassLo.push(facing(-19.62, -2.7, 2.7, 0, 4.5)); glassHi.push(facing(-19.63, -4.2, 4.2, 6.1, 9.5));
    // ceiling lanterns and the wall lanterns on the big piers
    const lamp = [], glow = [];
    for (const [u, v] of [[-22.5, 0], [-23.8, -7.3], [-19.9, 7.3]]) { lamp.push(box(u - 0.02, u + 0.02, 3.95, 4.55, v - 0.02, v + 0.02)); glow.push(new THREE.ConeGeometry(0.24, 0.5, 7).translate(u, 3.72, v)); }
    for (const [u, v] of [[-25.72, -4.05], [-24.72, 4.05]]) { lamp.push(box(u, u + 0.2, 3.15, 3.25, v - 0.03, v + 0.03), box(u - 0.2, u + 0.1, 3.1, 3.18, v - 0.2, v + 0.2), box(u - 0.18, u + 0.08, 3.74, 3.84, v - 0.2, v + 0.2)); glow.push(box(u - 0.14, u + 0.04, 3.18, 3.74, v - 0.15, v + 0.15)); }
    putAll(F, lamp, FR); putAll(F, glow, '#d9b35c');
    // the name, cut in dark letters on the band (3x5 block glyphs, front faces only)
    const GL = { A: '010101111101101', R: '110101110101101', I: '111010010010111', L: '100100100100111', G: '011100101101011', F: '111100110100100', M: '101111111101101', Y: '101101010010010', D: '110101101101110', N: '110111111111101', O: '010101101101010', C: '011100100100011', S: '011100010001110', 4: '101101111001001', 8: '010101010101010', 9: '011101011001110' };
    const text = (s, yc, px) => {
      const ts = [], u = -25.2, W2 = s.length * px * 4 - px;
      [...s].forEach((c, i) => { const m = GL[c]; if (!m) return; for (let r = 0; r < 5; r++) for (let k = 0; k < 3; k++) if (m[r * 3 + k] === '1') {
        const v0 = -W2 / 2 + i * px * 4 + k * px, y1 = yc + 2.5 * px - r * px;
        ts.push([[u, y1 - px, v0], [u, y1 - px, v0 + px], [u, y1, v0 + px]], [[u, y1 - px, v0], [u, y1, v0 + px], [u, y1, v0]]);
      } });
      return triGeo(ts);
    };
    putAll(F, [text('ARRILLAGA FAMILY DINING COMMONS', 5.45, 0.04), text('489', 5.16, 0.03)], '#2a2520');
    // terrace: rails with balusters between the piers, wooden tables and red umbrellas
    const rail = [], rr = (u, v0, v1) => { rail.push(box(u - 0.04, u + 0.04, 7.05, 7.12, v0, v1), box(u - 0.03, u + 0.03, 6.14, 6.2, v0, v1)); for (let v = v0 + 0.2; v < v1; v += 0.42) rail.push(box(u - 0.02, u + 0.02, 6, 7.05, v - 0.02, v + 0.02)); };
    rr(-24.95, -2.75, 2.75); rr(-25.3, -9.25, -5.45); rr(-21.4, 5.45, 9.25);
    putAll(F, rail, FR);
    const ug = [], uc = [], uw = [], ucw = [];
    for (const [u, v] of [[-22.2, -1.3], [-21.5, 1.6]]) umbrella(ug, uc, u, v, 6, 1.5);
    umbrella(ug, uc, -23.7, -7.3, 6, 1.2); umbrella(ug, uc, -19.8, 7.3, 6, 1.2);
    // ground tables: red north of the walk (Street View), cream on the south patio (SW corner photo)
    for (const v of [-20, -16.4, -12.8]) umbrella(ug, uc, -28.3, v, gy(F, -28.3, v), 1.3);
    for (const u of [-11, -2.5, 6, 14.5]) umbrella(ug, ucw, u, 25.2, gy(F, u, 25.2), 1.7);
    putAll(F, ug, '#6d4a31'); putAll(F, uc, ['#a12b25', '#c9403a', 6, 9]); putAll(F, ucw, '#e6dfcc');
    // ---- the roof: tile hips and sheds on a deep chocolate soffit, the mechanical well in the middle
    putAll(F, [box(-26.9, 21.9, EAVE - 0.28, EAVE + 0.02, -23.1, -4.1), box(-23, 25.8, EAVE - 0.28, EAVE + 0.02, 4.3, 23.4), box(-20.9, -19.4, EAVE - 0.28, EAVE + 0.02, -5.4, 5.4), box(19.5, 21.9, EAVE - 0.28, EAVE + 0.02, -5.4, 5.4)], SOF);
    hip(F, -25.5, 20.5, -21.7, -5.5, EAVE, 4.2, TILE, 1.4);
    hip(F, -21.6, 24.4, 5.7, 22, EAVE, 4.2, TILE, 1.4);
    // sheds: the ridge dies into the inner slope of each hip bar (slope 4.2 / 9.5), so the well walls are trapezoids
    const ridge = EAVE + 3, vN = -4.1 - 3 / 0.442, vS = 4.3 + 3 / 0.442, shed = (ue, ur) => triGeo(quadT([ue, EAVE, vN], [ue, EAVE, vS], [ur, ridge, vS], [ur, ridge, vN]), 1);
    putAll(F, [shed(-20.9, -11.4), shed(21.9, 12.4)], TILE);
    const wellWall = u => [[u, ridge, vN], [u, EAVE, -4.1], [u, EAVE, 4.3], [u, ridge, vS]];
    putAll(F, [-11.4, 12.4].map(u => { const [a, b, c, d] = wellWall(u); return triGeo(quadT(a, b, c, d)); }), '#8b8478');
    put(F, box(-11.4, 12.4, EAVE - 0.3, EAVE - 0.05, -5.8, 6.3), '#7f7d78');                // well floor
    const mech = [box(-8.5, -3.5, EAVE, EAVE + 1.8, -4, 1), box(-1.5, 3, EAVE, EAVE + 1.4, -4.5, -1), box(5, 10.5, EAVE, EAVE + 2.2, -3, 3.5), box(-7, 2, EAVE, EAVE + 1.1, 2.3, 4.6)];
    putAll(F, mech, '#a7a9a6');
    putAll(F, walls, W); putAll(F, lines, TR); putAll(F, frames, FR);
    putAll(F, glassLo, ['#26303a', '#566c7a', 0, 4.8]); putAll(F, glassHi, ['#2b3742', '#6b8796', 6.2, 9.5]);
  }
  // A café umbrella with a round table (canopy geometry into uc, the rest into ug), frame-local, base y.
  function umbrella(ug, uc, u, v, y, r = 1.4, chairs = true) {
    ug.push(cyl(u, v, 0.04, 0.04, y, y + 2.3, 5), cyl(u, v, 0.45, 0.45, y + 0.72, y + 0.76, 10), cyl(u, v, 0.06, 0.06, y, y + 0.72, 5));
    uc.push(new THREE.ConeGeometry(r, 0.5, 8, 1, true).translate(u, y + 2.35, v));
    if (chairs) for (let k = 0; k < 3; k++) { const a = k * 2.1 + u, cu = u + Math.cos(a) * 0.85, cv = v + Math.sin(a) * 0.85; ug.push(box(cu - 0.2, cu + 0.2, y + 0.42, y + 0.47, cv - 0.2, cv + 0.2), box(cu - 0.2, cu + 0.2, y, y + 0.42, cv - 0.02, cv + 0.02)); }
  }

  // ---------------------------------------------------------------- Florence Moore Hall (1956)
  // Seven three-storey wings (the houses Alondra, Cardenal, Faisan, Gavilan, Loro, Mirlo, Paloma) radiating from
  // a low one-storey commons around a central court. As renovated (R&DE house photos 2019, ResEd 2019; the 2007 Commons
  // photos with peach stucco and timber decks predate it): greige board spandrels between ribbon windows, paler pilaster
  // strips every two bays, a recessed ground floor of taupe panels and glass under a thin canopy, plain pale end walls with
  // stacked dark balconies, dull terracotta hips on a dark fascia. Dining: flat brown roof (Esri), paver court with wood
  // tables and red umbrellas (R&DE). Entrance: rose panels framed in grey piers over the breezeway, cypresses (ResEd 2019).
  // LiDAR: wing eave ~8.5-9, ridge ~11.5; commons ~4.5.
  function floMo() {
    const b = byId.get('r3126352'); if (!b) return;
    begin('flomo');
    const F = frame(-139, 593, 14.6, b.g), SPAN = '#aca595', PIL = '#c8c2b3', TP = '#7f786a', ENDW = '#c9c4b6', FR = '#e9e6dc', RAIL = '#33302c', GL = '#3a454e', TILE = '#a8634a', FAS = '#5f4435', ROSE = '#a4504a';
    const FXL = FX({ type: 'ribbon', w: 2, h: 1.3, sp: 1.85, sill: 0.85, fh: 2.95, ground: 'glass', glass: GL, trim: FR }), FXN = FX({ type: 'ribbon', w: 2, h: 1.3, sp: 1.85, sill: 0.85, fh: 2.75, ground: 'glass', glass: GL, trim: FR });
    const FLO_N = 11.15; // LiDAR: Mirlo, Paloma and Alondra stand on ground ~11.15 (ridge ~21), 3.4 m below the other four (14.5, ridge ~24.7); stanford.js grades their pads
    const wings = [[[30.1, -6.4], [74.5, -13.1], [76.5, 0.6], [32.8, 7.5]], [[27.1, 10.6], [62.3, 40.9], [53.2, 50.9], [18.0, 20.6]], [[14.2, 47.7], [4.8, 58], [-27.5, 29], [-18.1, 18.7]],
      [[-34.9, 11.6], [-37.6, 24.7], [-78.8, 16.5], [-76.2, 3.4]], [[-39.2, -12.5], [-80.5, -24.3], [-76.8, -37.4], [-36.6, -25.9]], [[-24.6, -27.5], [10.4, -50.8], [18.1, -39.3], [-16.9, -16]],
      [[18.5, -31.6], [52.0, -53.8], [59.3, -42.7], [23.2, -18.8]]];
    // the commons: walls from the OSM outline, except where that outline wraps the three lower wings
    const inR = (r, x, z) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < (r[j][0] - r[i][0]) * (z - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
    const nPad = wings.slice(4).map(q => offsetRing(ccw(q.map(p => F.P(...p))), 2.5, 1)), CO = offsetRing(ccw(b.rings[0]), -0.15, 1), CH = b.rings.slice(1).map(r => offsetRing(ccw(r), 0.15, 1)), CC = { ...W0, ch: F.ch };
    const FXC = FX({ type: 'curtain_wall', w: 2.6, h: 2.6, sp: 3.0, sill: 0.3, fh: 4.4, glass: '#39434b', trim: '#55504a' });
    const cw = (a, c) => { if (nPad.some(r => inR(r, (a[0] + c[0]) / 2, (a[1] + c[1]) / 2))) return; face(CC, a, c, b.g - 5, b.g + 4.4, '#a89f8d', FXC, b.g); face(CC, a, c, b.g + 4.4, b.g + 5.2, '#8f8879'); };
    for (const e of edges(CO)) cw(e.a, e.b);
    for (const r of CH) for (const e of edges(r)) cw(e.b, e.a);
    ctx.cap(F.ch, [CO, ...CH.map(r => r.slice().reverse())], b.g + 4.6, col3('#6f5a4c')); count(CO.length);
    wings.forEach((q, k) => {
      const north = k >= 4, ring = q.map(p => F.P(...p)), eave = north ? 8.2 : 8.6 + (k % 3) * 0.25, gw = heightAt(...F.P((q[1][0] + q[2][0]) / 2, (q[1][1] + q[2][1]) / 2));
      const g = north ? FLO_N : Math.min(b.g, gw + 0.2), h = north ? eave : eave + (b.g - g), o = ccw(ring), ch = chunk(...F.P((q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2)), WC = { ...W0, ch };
      const es = edges(ring), far = es.reduce((m, e) => { const d = Math.hypot(e.m[0] - F.P(0, 0)[0], e.m[1] - F.P(0, 0)[1]); return d > m.d ? { d, e } : m; }, { d: 0, e: null }).e;
      const pil = [], tp = [], can = [], dk = [], rail = [], glass = [], fr = [];
      for (const e of es) {
        const long = e.L > 25, M = EM(e.m, g, e.t), L2 = e.L / 2, g1 = [], g2 = [], g3 = [], g4 = [];
        face(WC, e.a, e.b, g - 1.5, g + h, long ? SPAN : ENDW, long ? (north ? FXN : FXL) : null, g);
        if (long) {
          const n = Math.round(e.L / 7.4), sp = e.L / n;
          for (let i = 0; i <= n; i++) { const x = -L2 + i * sp, xc = Math.max(-L2 + 0.3, Math.min(L2 - 0.3, x)); g1.push(box(xc - 0.3, xc + 0.3, 0, h - 0.1, 0, 0.32)); if (i < n) { g2.push(box(x + sp / 2 - 0.17, x + sp / 2 + 0.17, 0, 3.05, 0, 0.17)); if (i % 2 === 0) g2.push(box(x + 0.3, x + sp / 2 - 0.17, 0, 3.05, 0, 0.12)); } }
          g3.push(box(-L2, L2, 3.05, 3.27, 0, 1.0));
        } else {
          g3.push(box(-L2, L2, 3.05, 3.27, 0, 1.0));
          g2.push(box(-L2, L2, 0, 3.05, 0, 0.12));
          g4.push(box(-L2 + 1, L2 - 1, 0.4, 2.75, 0, 0.17));
        }
        pil.push(...at(g1, M)); tp.push(...at(g2, M)); can.push(...at(g3, M)); glass.push(...at(g4, M));
      }
      // one glazed entry under its own hood on the court-side long face (Alondra photo)
      const lg = es.filter(e => e.L > 25), ent = lg.reduce((m, e) => { const d = Math.hypot(e.m[0] - F.P(0, -5)[0], e.m[1] - F.P(0, -5)[1]); return d < m.d ? { d, e } : m; }, { d: 1e9, e: lg[0] }).e, EMe = EM(ent.m, g, ent.t);
      tp.push(...at([box(-3, 3, 0, 3.4, 0, 1.7), box(-3.2, 3.2, 3.4, 3.55, 0, 2)], EMe));
      glass.push(...at([box(-1.5, 1.5, 0.05, 2.7, 1.7, 1.8), box(-2.8, -1.8, 0.4, 2.7, 1.7, 1.8), box(1.8, 2.8, 0.4, 2.7, 1.7, 1.8)], EMe));
      fr.push(...at([box(-0.04, 0.04, 0.05, 2.7, 1.8, 1.84), box(-1.55, 1.55, 2.1, 2.16, 1.8, 1.84)], EMe));
      // the far end wall: a dark recess with two stacked balconies (Gavilan, R&DE 6)
      if (far) {
        const M = EM(far.m, g, far.t), parts = [], rs = [], gl = [];
        parts.push(box(-1.7, 1.7, 3.27, h - 0.5, 0, 0.13));
        for (const y of [3.45, 6.35]) {
          rs.push(box(-1.8, 1.8, y, y + 0.1, 0, 1.0), box(-1.8, 1.8, y + 0.98, y + 1.03, 0.95, 1.0));
          for (let i = 0; i <= 8; i++) rs.push(box(-1.8 + i * 0.45 - 0.02, -1.8 + i * 0.45 + 0.02, y, y + 1, 0.96, 0.99));
          gl.push(box(-1.1, 1.1, y + 0.1, y + 2.1, 0.13, 0.17));
        }
        dk.push(...at(parts, M)); rail.push(...at(rs, M)); glass.push(...at(gl, M));
      }
      // tile hip on a dark fascia and soffit
      const eo = offsetRing(o, 1.05, 1), yE = g + h - 0.1;
      ctx.walls(ch, eo, 1, yE - 0.3, yE, yE, col3(FAS)); ctx.cap(ch, [eo], yE - 0.3, col3('#7a6757')); count(10);
      hipRect(ch, eo, yE, north ? 1.9 : 2.6, col3(TILE)); count(6);
      putAll(WC, pil, PIL); putAll(WC, tp, TP); putAll(WC, can, '#8d8675'); putAll(WC, dk, '#55504a'); putAll(WC, rail, RAIL); putAll(WC, glass, GL); putAll(WC, fr, FR);
    });
    // The Mayfield entrance (ResEd "florence moore paloma" 2019): grey piers frame rose panels over the breezeway. LiDAR shows a
    // cross hip peaking at 21.5 on Paloma's north face, about 2 m proud of the wall, and Esri a matching notch in the roof,
    // so the block stands there, with the wing receding either side as in the photo. stanford.js FLOMO_ENTRY paints the walk.
    const T = frame(-132.2, 554.4, -19.03, FLO_N), H = 8.9;
    const TS = style({ wall: '#bdb7a8', roof: TILE, trim: FR, glass: GL, win: { type: 'none', w: 1, h: 1, sp: 4, sill: 1 }, floorH: 3 });
    block(T, -5.2, 5.2, -4.2, -1, H, TS, 'none', 3.05);
    const tp = [], tr = [], tf = [], tg = [], td = [], tl = [];
    for (const s of [-1, 1]) tp.push(box(s * 4.7 - 0.6, s * 4.7 + 0.6, gy(T, s * 4.7, -3) - 0.3, H + 0.05, -4.7, -2.1));
    tp.push(box(-0.45, 0.45, 0, H, -4.55, -3.2));
    td.push(box(-4.1, 4.1, -0.3, 3.05, -3.27, -3.22));
    tr.push(box(-4.1, 4.1, 3.05, H - 0.1, -4.35, -4.2), box(-4.1, 4.1, 3.05, 4.1, -4.85, -4.2), box(-4.25, 4.25, 4.1, 4.22, -5.6, -4.2));
    for (const y of [4.45, 7.05]) for (const s of [-1, 1]) {
      tf.push(box(s * 2.3 - 1.65, s * 2.3 + 1.65, y - 0.06, y + 1.46, -4.4, -4.35));
      tg.push(box(s * 2.3 - 1.57, s * 2.3 - 0.03, y, y + 1.4, -4.44, -4.4), box(s * 2.3 + 0.03, s * 2.3 + 1.57, y, y + 1.4, -4.44, -4.4));
    }
    tl.push(box(-4.25, 4.25, 5.2, 5.25, -5.6, -5.55));
    for (let i = 0; i <= 17; i++) tl.push(box(-4.25 + i * 0.5 - 0.02, -4.25 + i * 0.5 + 0.02, 4.22, 5.2, -5.59, -5.56));
    [...'FLORENCE MOORE HALL'].forEach((c, i) => { if (c !== ' ') td.push(box((i - 9) * 0.24 - 0.08, (i - 9) * 0.24 + 0.08, 3.5, 3.7, -4.89, -4.85)); });
    putAll(T, tp, '#c5bfb0'); putAll(T, tr, ROSE); putAll(T, tf, FR); putAll(T, tg, GL); putAll(T, td, '#2f2a26'); putAll(T, tl, RAIL);
    const tch = T.ch, tro = offsetRing(ccw(T.R(-5.3, 5.3, -4.7, 6)), 0.9, 1);
    ctx.walls(tch, tro, 1, T.g + H - 0.3, T.g + H, T.g + H, col3(FAS)); ctx.cap(tch, [tro], T.g + H - 0.3, col3('#7a6757')); hipRect(tch, tro, T.g + H, 1.5, col3(TILE)); count(16);
    const cy = []; for (const s of [-1, 1]) { const u = s * 6.3; cy.push(cyl(u, -5.6, 0.62, 0.1, gy(T, u, -5.6), gy(T, u, -5.6) + 8.6, 7)); } putAll(T, cy, ['#27492f', '#3f6b3e', 0, 8]);
    // the court: pavers, wood tables under red umbrellas (Esri shows about twenty; R&DE photo)
    const hole = b.rings[1];
    if (hole) {
      const ug = [], uc = [], hc = hole.reduce((m, p) => [m[0] + p[0] / hole.length, m[1] + p[1] / hole.length], [0, 0]);
      const inH = (x, z) => { let c = false; for (let i = 0, j = hole.length - 1; i < hole.length; j = i++) { const [xi, zi] = hole[i], [xj, zj] = hole[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
      const CF = frame(hc[0], hc[1], 14.6, b.g); let n = 0;
      for (let u = -22; u <= 22 && n < 14; u += 7) for (let v = -18; v <= 18 && n < 14; v += 6.5) {
        const uu = u + ((v + 18) / 6.5 % 2) * 2.5, p = CF.P(uu, v), far2 = [[3.2, 0], [-3.2, 0], [0, 3.2], [0, -3.2]].every(([du, dv]) => inH(...CF.P(uu + du, v + dv)));
        if (far2 && inH(...p)) { umbrella(ug, uc, uu, v, gy(CF, uu, v), 1.5); post(CF, uu, v, 0.5); n++; }
      }
      putAll(CF, ug, '#94643f'); putAll(CF, uc, ['#a82a26', '#d03f38', 1.8, 3]);
    }
  }

  // ---------------------------------------------------------------- Wilbur Hall (1956) and Stern Hall (1949)
  // Wilbur: eight houses, each a three-storey slab (eave ~8.3, LiDAR 18 degree tile roof to ~10.4) with a one-storey lounge
  // wing, round a low central dining hall. R&DE exterior photos (Arroyo, Cedro, Junipero, Okada, Soto) and ResEd 2022: warm buff
  // stucco, dark-framed paired windows, dark stacked balconies. Every house's entry is the gabled slab end facing its court:
  // a deeper tan centre bay, a dark-green glazed front, a green-railed balcony, a wide window above, a round vent in the
  // gable, three small squares on the pier (the plan position is each slab's end nearest its lounge; it lands all eight
  // on the four shared courts, matching Esri). Cream lounges with big dark windows under tile hips. Dining: tile round a flat
  // mechanical well (Esri), glazed walls, a skylight strip, red umbrellas on the south court (R&DE "Common Area East").
  const WILBUR = {
    w343020505: { c: [665.9, 346.3], deg: 14.6, rects: [[-10.6, 27.4, -15.2, -1.2, 8.7, 10.4], [-15.1, -2.1, 0.3, 15.8, 4.2, 5.8]], rest: [3.1, 5.6] },
    w343020506: { c: [704.0, 378.9], deg: 14.6, rects: [[-9.9, 5.1, -37.8, 5.2, 8.1, 10.4], [-26.9, -9.9, -4.3, 10.2, 3.9, 6.0], [7.1, 14.6, 0.2, 13.7, 3.0, 4.9]], rest: [3.0, 5.6] },
    w343020507: { c: [689.2, 421.4], deg: 14.6, rects: [[-4.8, 8.2, -9.8, 32.7, 8.8, 10.4], [-24.3, -8.3, -14.8, -1.3, 3.9, 5.7], [10.2, 18.2, -18.3, -4.8, 2.9, 4.8]], rest: [2.8, 5.6] },
    w182440069: { c: [639.1, 435.4], deg: 14.6, rects: [[-7.2, 31.8, -7.6, 5.9, 8.7, 10.3], [-11.2, 1.3, -25.6, -9.6, 4.4, 6.1], [-13.2, -0.2, 9.9, 18.4, 2.9, 4.1]], rest: [2.6, 5.6] },
    w30775908: { c: [578.7, 419.3], deg: 14.6, rects: [[-28.6, 9.4, -9.4, 6.6, 8.4, 10.7], [-0.1, 12.9, -25.4, -10.4, 4.0, 5.9], [1.9, 14.9, 9.6, 19.1, 2.9, 4.8]], rest: [2.7, 5.6] },
    w182440070: { c: [550.7, 388.6], deg: 14.6, rects: [[-15.7, -1.2, -13.8, 28.2, 8.4, 10.4], [0.8, 16.8, -18.8, -4.8, 4.2, 5.9]], rest: [3.0, 5.6] },
    w30775913: { c: [556.6, 336.0], deg: 14.6, rects: [[-7.7, 6.8, -35.0, 7.0, 8.4, 10.3], [8.8, 23.8, -1.0, 12.5, 4.1, 5.7], [-19.2, -9.7, 3.0, 15.5, 3.0, 4.7]], rest: [3.0, 5.6] },
    w182440071: { c: [599.7, 326.8], deg: 14.6, rects: [[-24.7, 13.3, -14.9, -0.4, 8.3, 10.4], [4.8, 18.8, 0.1, 17.6, 3.7, 5.6]], rest: [2.9, 5.6] },
    w31711622: { c: [629.7, 376.1], deg: 14.6, rects: [[-40.7, 29.8, -13.3, 18.7, 5.4, 7.9], [-14.2, 4.8, -25.3, -13.3, 5.7, 8.4]], rest: [3.2, 5.8] },
  };
  function wilbur() {
    begin('wilbur');
    const W = '#dcc29c', CN = '#cfac80', TILE = '#ad5f44', SOF = '#6f4c3a', GR = '#2e4a41', GL = '#2f3b42', CR = '#e6d6b8', DK = '#4c4a44';
    const SS = style({ wall: W, roof: TILE, trim: '#55504a', glass: GL, win: { type: 'punched', w: 1.35, h: 1.45, sp: 3.1, sill: 0.9 }, floorH: 2.85, base: { h: 0.45, col: '#c9ae88' }, eave: 0.9 });
    const SL = style({ wall: '#e2cfa8', roof: TILE, trim: '#3b4440', glass: GL, win: { type: 'punched', w: 2.7, h: 2.1, sp: 4.4, sill: 0.45 }, floorH: 4, eave: 1.0 });
    const SD = style({ wall: '#d9c5a0', roof: TILE, trim: '#3b4440', glass: '#34404a', win: { type: 'curtain_wall', w: 2.4, h: 2.4, sp: 2.8, sill: 0.4 }, floorH: 3.6, base: { h: 0.4, col: '#c4ae8a' }, eave: 1.0 });
    for (const [id, T] of Object.entries(WILBUR)) {
      const b = byId.get(id); if (!b) continue;
      const dining = id === 'w31711622', slabs = dining ? [] : T.rects.filter(r => r[4] > 6), lows = T.rects.filter(r => !slabs.includes(r));
      const { F } = massing(b, { ...T, rects: lows }, () => (dining ? SD : SL), { rest: 'low', minRise: 1.0, eaveFix: 1.9 });
      if (dining) {
        // flat mechanical well in the tile, a skylight strip on the south slope
        putAll(F, [box(-27, 14, 6.9, 7.95, -6, 11)], '#b7b2a6');
        putAll(F, [box(-22, -14, 7.95, 9.3, -3, 3), box(-10, -3, 7.95, 8.9, 1, 8), box(2, 9, 7.95, 9.6, -4, 4)], '#9fa19c');
        const sky = (v0, v1) => { const y = v => 5.75 + 1.9 * (19.3 - v) / 16.6 + 0.07; return triGeo(quadT([-32, y(v0), v0], [24, y(v0), v0], [24, y(v1), v1], [-32, y(v1), v1]), 1); };
        put(F, sky(13.5, 16.8), '#8fb0bd');
        // tables and red umbrellas along the south wall
        const ug = [], uc = [], wood = [];
        for (let u = -34; u <= 22; u += 8) { umbrella(ug, uc, u, 22.6, gy(F, u, 22.6), 1.7, false); post(F, u, 22.6, 0.3); }
        for (const [u, v] of [[-30, 25.5], [-14, 25.5], [2, 25.5], [18, 25.5]]) { const y = gy(F, u, v); wood.push(box(u - 3, u + 3, y + 0.72, y + 0.78, v - 0.42, v + 0.42), box(u - 3, u + 3, y + 0.42, y + 0.47, v - 0.85, v - 0.55), box(u - 3, u + 3, y + 0.42, y + 0.47, v + 0.55, v + 0.85), box(u - 2.4, u - 2.2, y, y + 0.72, v - 0.5, v + 0.5), box(u + 2.2, u + 2.4, y, y + 0.72, v - 0.5, v + 0.5)); }
        putAll(F, ug, '#3b3f3f'); putAll(F, uc, ['#b22a2a', '#d8393a', 1.8, 3]); putAll(F, wood, '#b98a58');
        continue;
      }
      const low = lows[0], lc = [(low[0] + low[1]) / 2, (low[2] + low[3]) / 2];
      for (const s of slabs) {
        const [u0, u1, v0, v1, , top] = s, rise = 2.15, e = top - rise, axU = u1 - u0 > v1 - v0;
        block(F, u0, u1, v0, v1, e, SS, 'none');
        const [p0, p1, q0, q1] = axU ? [u0, u1, v0, v1] : [v0, v1, u0, u1], qm = (q0 + q1) / 2, lp = axU ? lc[0] : lc[1], a0 = Math.abs(lp - p0) < Math.abs(lp - p1) ? p0 : p1, a1 = a0 === p0 ? p1 : p0, dir = Math.sign(a1 - a0);
        const P = (a, y, q) => (axU ? [a, y, q] : [q, y, a]), hw = (q1 - q0) / 2, ov = 0.9, ew = hw + ov, A = a0 - dir * ov, Z = a1 + dir * ov, RZ = Z - dir * ew, T1 = e + rise;
        put(F, triGeo([...quadT(P(A, e, qm - ew), P(Z, e, qm - ew), P(RZ, T1, qm), P(A, T1, qm)), ...quadT(P(Z, e, qm + ew), P(A, e, qm + ew), P(A, T1, qm), P(RZ, T1, qm)), [P(Z, e, qm - ew), P(Z, e, qm + ew), P(RZ, T1, qm)]], 1), ['#a05a41', '#b5664a', e, T1]);
        const [aA, aB] = [Math.min(a0, Z), Math.max(a0, Z)], [sa, sb] = axU ? [[aA, aB], [qm - ew, qm + ew]] : [[qm - ew, qm + ew], [aA, aB]];
        putAll(F, [box(sa[0], sa[1], e - 0.16, e - 0.02, sb[0], sb[1])], SOF);
        // the entry on the gabled end
        const es = edges(F.R(u0, u1, v0, v1)), ep = axU ? F.P(a0, qm) : F.P(qm, a0), en = es.reduce((m, x) => { const d = Math.hypot(x.m[0] - ep[0], x.m[1] - ep[1]); return d < m.d ? { d, x } : m; }, { d: 1e9, x: null }).x;
        const M = EM(en.m, b.g, en.t), w = en.L / 2, WC = { ...W0, ch: F.ch }, tan = [], green = [], glass = [], cream = [], dark = [], hedge = [], wood = [];
        const gab = triGeo([[[-w, e, 0.02], [w, e, 0.02], [0, T1, 0.02]]]);
        const rake = [triGeo(quadT([-ew, e - 0.28, ov], [0, T1 - 0.28, ov], [0, T1, ov], [-ew, e, ov])), triGeo(quadT([0, T1 - 0.28, ov], [ew, e - 0.28, ov], [ew, e, ov], [0, T1, ov]))];
        tan.push(box(-3.3, 3.3, -0.2, e - 0.05, 0, 0.42));
        cream.push(box(-3.35, 3.35, 2.92, 3.1, 0.42, 0.72), box(-w, w, e - 0.1, e + 0.02, 0, 0.5));
        green.push(box(-2.75, 2.75, 0, 2.88, 0.42, 0.5), box(-2.7, 2.7, 3.3, 5.5, 0.42, 0.5), box(-2.2, 2.2, 6.15, 7.6, 0.42, 0.5), box(-3.15, 3.15, 3.2, 3.33, 0.42, 1.4), box(-3.15, 3.15, 4.3, 4.37, 1.33, 1.4), box(-3.15, -3.08, 3.33, 4.3, 0.42, 1.4), box(3.08, 3.15, 3.33, 4.3, 0.42, 1.4));
        for (let i = 0; i <= 12; i++) green.push(box(-3 + i * 0.5 - 0.02, -3 + i * 0.5 + 0.02, 3.33, 4.3, 1.34, 1.39));
        for (const x of [-1.85, 0, 1.85]) { glass.push(box(x - 0.8, x + 0.8, 3.5, 5.3, 0.5, 0.54)); if (x) glass.push(box(x - 0.8, x + 0.8, 0.25, 2.65, 0.5, 0.54)); else { glass.push(box(-0.8, 0.8, 0, 2.65, 0.5, 0.54)); } }
        for (const x of [-1.42, 0, 1.42]) glass.push(box(x - 0.6, x + 0.6, 6.32, 7.45, 0.5, 0.54));
        for (const sx of [-1, 1]) { dark.push(box(sx * 3.75 - 0.1, sx * 3.75 + 0.1, 2.2, 2.6, 0, 0.2)); for (let k = -1; k <= 1; k++) dark.push(box(sx * 3.75 + k * 0.28 - 0.07, sx * 3.75 + k * 0.28 + 0.07, 3.3, 3.44, 0, 0.1)); }
        const oc = T1 - 1.2; cream.push(new THREE.CylinderGeometry(0.66, 0.66, 0.12, 14).rotateX(Math.PI / 2).translate(0, oc, 0.08)); dark.push(new THREE.CylinderGeometry(0.5, 0.5, 0.12, 14).rotateX(Math.PI / 2).translate(0, oc, 0.14));
        // clipped hedges either side of the walk; a board fence on the side away from the lounge
        const lw = axU ? F.P(lc[0], lc[1]) : F.P(lc[0], lc[1]), side = (lw[0] - en.m[0]) * -en.t[0] + (lw[1] - en.m[1]) * -en.t[1] > 0 ? 1 : -1;
        hedge.push(box(3.7, 7.6, -0.3, 1.05, 2.4, 3.8), box(-7.6, -3.7, -0.3, 1.05, 2.4, 3.8));
        const [f0, f1] = side > 0 ? [-w - 4, -w + 0.1] : [w - 0.1, w + 4];
        wood.push(box(f0, f1, -0.3, 1.8, 3.0, 3.12)); for (let x = f0 + 0.1; x < f1; x += 0.6) wood.push(box(x - 0.03, x + 0.03, -0.3, 1.82, 3.12, 3.16));
        // a stack of dark balconies in a recess on one long face (R&DE Wilbur exterior)
        const lg = es.filter(x => x.L > 25).reduce((m, x) => { const d = Math.hypot(x.m[0] - lw[0], x.m[1] - lw[1]); return d > m.d ? { d, x } : m; }, { d: -1, x: null }).x;
        if (lg) { const LM = EM(lg.m, b.g, lg.t), rs = [box(-2.3, 2.3, 3, e - 0.55, 0, 0.13)], rl = []; for (const y of [3.05, 5.9]) { rl.push(box(-2.4, 2.4, y, y + 0.1, 0, 1), box(-2.4, 2.4, y + 0.98, y + 1.03, 0.95, 1)); for (let i = 0; i <= 6; i++) rl.push(box(-2.4 + i * 0.8 - 0.02, -2.4 + i * 0.8 + 0.02, y, y + 1, 0.96, 0.99)); } putAll(WC, at(rs, LM), DK); putAll(WC, at(rl, LM), '#2d2f2e'); }
        put(WC, gab.applyMatrix4(M), CN); putAll(WC, at(rake, M), SOF);
        putAll(WC, at(tan, M), CN); putAll(WC, at(cream, M), CR); putAll(WC, at(green, M), GR); putAll(WC, at(glass, M), '#39525a'); putAll(WC, at(dark, M), '#3c3a36'); putAll(WC, at(hedge, M), ['#3f6a33', '#6a9548', b.g, b.g + 1]); putAll(WC, at(wood, M), '#7a5a3e');
      }
    }
  }
  // ---------------------------------------------------------------- Governor's Corner independent houses (1982)
  // EAST (Treat), Murray and Yost, in that order north to south along Governors Ave (R&DE GovCo map; OSM only names Murray).
  // ResEd 2022 + R&DE photos: saturated ochre stucco, orange tile, dark bronze window frames; flat parapet blocks with a band
  // of sage concrete-grille panels, one tile-gabled block with exposed rafters and timber brackets, low tile roofs round the
  // foot, a timber pergola on square piers at the entry, lattice fences. Massing from a LiDAR height grid and Esri (white
  // flat roofs, tile gables). The pergola on Treat is from the photos; on Murray and Yost its position is inferred.
  // Table: flat [u0,u1,v0,v1,h], gab [u0,u1,v0,v1,eave,top], low [u0,u1,v0,v1,eave,top], terr = flat with grille, door [u,v0,v1,len].
  const GOVCO = {
    w232715624: { c: [-736.6, 193.3], flat: [[-12.8, 14.4, 7.2, 16.8, 9.7], [-8.5, 5.6, 0.2, 7.2, 9.7]], gab: [[-9.4, 13.8, -11.6, 0.2, 8.5, 11.0]], low: [[-4, 10.5, -23.9, -17.5, 4.6, 7]], terr: [[13.8, 17.7, -10.2, -1.3, 5.6]], door: [5.6, 1.4, 6.2, 7.5] },
    w232715623: { c: [-725.9, 249.4], flat: [[-12.7, 1.9, -17.5, 1.1, 9.7], [-14.7, 12.3, 1.1, 9.2, 9.8]], gab: [], low: [[-4, 6.5, -26.8, -17.5, 3.6, 5.2]], terr: [], door: [12.3, 2.6, 7.6, 7] },
    w232715625: { c: [-728.1, 293.4], flat: [[-14, 14.5, -10.9, -1.5, 9.8]], gab: [[-10.1, 3.1, -1.5, 18.9, 9.4, 12]], low: [[-1, 7.8, 18.9, 26.9, 3.6, 5.2], [-3.8, 5, -23.3, -10.9, 3.4, 4.6]], terr: [], door: [3.1, 5.1, 10.3, 7] },
  };
  function govCorner() {
    begin('govcorner');
    const O = '#e4b35a', TILE = '#bb5c39', FR = '#6d5233', GL = '#3a474e', TM = '#7d6344', RF = '#8a5a38';
    const base = { wall: O, trim: FR, glass: GL, win: { type: 'punched', w: 1.35, h: 1.55, sp: 3.4, sill: 0.85 }, floorH: 3.05, base: { h: 0.4, col: '#b88c48' } };
    const SF = style({ ...base, roof: '#e9e7de', roofShape: 'flat' }), SG = style({ ...base, roof: TILE, eave: 0.9 }), SL = style({ ...base, roof: TILE, win: { type: 'punched', w: 1.5, h: 1.6, sp: 4.2, sill: 0.75 }, floorH: 3.4, eave: 0.8 });
    const FXG = FX({ type: 'grid', w: 0.6, h: 0.75, sp: 0.86, sill: 1.15, fh: 3, glass: '#6f7f6c', trim: '#d9a850' });
    for (const [id, T] of Object.entries(GOVCO)) {
      const b = byId.get(id); if (!b) continue;
      const F = frame(T.c[0], T.c[1], 14.8, b.g), ch = F.ch, WC = { ...W0, ch }, cop = [], rafter = [], tim = [], pier = [], shrub = [];
      addBuilding(b.rings, 3.6, SL, { ground: b.g, base: b.g - 1.5, roof: 'none' });
      lowRoof(ch, b.rings[0], b.g + 3.6, 2, 1.1, TILE, 0.75, RF);
      const grilles = (r, h) => { for (const e of edges(F.R(...r))) if (e.L > 3.5) { const f = Math.min(0.8, Math.max(0.35, 1 - 3.4 / e.L)), L2 = e.L * f / 2, off = 0.12;
        const a = [e.m[0] - e.t[0] * L2 + e.n[0] * off, e.m[1] - e.t[1] * L2 + e.n[1] * off], c = [e.m[0] + e.t[0] * L2 + e.n[0] * off, e.m[1] + e.t[1] * L2 + e.n[1] * off];
        face(WC, a, c, b.g + h - 0.55, b.g + h + 0.75, O, FXG, b.g + h - 1.55); } };
      const coping = (r, h) => { const [u0, u1, v0, v1] = r; cop.push(box(u0 - 0.15, u1 + 0.15, h + 0.82, h + 0.98, v0 - 0.15, v0 + 0.25), box(u0 - 0.15, u1 + 0.15, h + 0.82, h + 0.98, v1 - 0.25, v1 + 0.15), box(u0 - 0.15, u0 + 0.25, h + 0.82, h + 0.98, v0, v1), box(u1 - 0.25, u1 + 0.15, h + 0.82, h + 0.98, v0, v1)); };
      for (const [u0, u1, v0, v1, h] of T.flat) { block(F, u0, u1, v0, v1, h, SF, 'flat'); coping([u0, u1, v0, v1], h); grilles([u0, u1, v0, v1], h); }
      for (const [u0, u1, v0, v1, h] of T.terr) { block(F, u0, u1, v0, v1, h, SF, 'flat'); coping([u0, u1, v0, v1], h); grilles([u0, u1, v0, v1], h); }
      for (const [u0, u1, v0, v1, e, top] of T.low) block(F, u0, u1, v0, v1, e, SL, { hip: top - e });
      for (const [u0, u1, v0, v1, e, top] of T.gab) {
        block(F, u0, u1, v0, v1, e, SG, 'none');
        const ring = F.R(u0, u1, v0, v1), eo = offsetRing(ccw(ring), 1.0, 1), y = F.g + e;
        ctx.walls(ch, eo, 1, y - 0.25, y, y, col3(RF)); ctx.cap(ch, [eo], y - 0.25, col3('#9b7a52')); hipRect(ch, eo, y, top - e, col3(TILE), true); count(10);
        for (const x of edges(ring)) {
          const M = EM(x.m, F.g, x.t), L2 = x.L / 2, short = x.L < Math.max(u1 - u0, v1 - v0) - 0.5, rs = [];
          if (short) { // gable end: wall triangle, timber brackets under the rake
            const gt = triGeo([[[-L2, e, 0.02], [L2, e, 0.02], [0, top, 0.02]]]); put(WC, gt.applyMatrix4(M), O);
            for (const f of [-0.85, -0.45, 0, 0.45, 0.85]) { const xx = f * L2, yy = e + (top - e) * (1 - Math.abs(f)) - 0.1; rs.push(box(xx - 0.1, xx + 0.1, yy - 0.28, yy - 0.02, 0, 1.0)); if (f) rs.push(beam([xx, yy - 1.2, 0.05], [xx, yy - 0.2, 0.95], 0.12, 0.12, [1, 0, 0])); }
          } else for (let t = -L2 + 0.8; t < L2; t += 1.9) rs.push(box(t - 0.06, t + 0.06, e - 0.28, e - 0.08, 0, 0.98));
          rafter.push(...at(rs, M));
        }
      }
      // the entry: square concrete piers, a timber pergola, a lattice fence, a stone sign, round shrubs
      const [du, dv0, dv1, len] = T.door, y0 = (u, v) => gy(F, u, v);
      for (const v of [dv0, dv1]) for (const u of [du + len * 0.5, du + len]) { pier.push(box(u - 0.2, u + 0.2, y0(u, v) - 0.3, y0(u, v) + 2.95, v - 0.2, v + 0.2)); post(F, u, v, 0.28); }
      const yp = y0(du + len, dv0) + 2.95;
      for (const v of [dv0, dv1]) tim.push(box(du, du + len + 0.9, yp, yp + 0.22, v - 0.1, v + 0.1));
      for (let u = du + 0.4; u < du + len + 0.8; u += 0.75) tim.push(box(u - 0.05, u + 0.05, yp + 0.22, yp + 0.36, dv0 - 0.75, dv1 + 0.75));
      tim.push(box(du + len + 0.2, du + len + 0.3, yp - 0.55, yp - 0.05, (dv0 + dv1) / 2 - 1.3, (dv0 + dv1) / 2 + 1.3));
      for (const [vA, vB] of [[dv0 - 6.5, dv0 - 0.3], [dv1 + 0.3, dv1 + 6.5]]) { const u = du + len, yb = y0(u, (vA + vB) / 2); tim.push(box(u - 0.04, u + 0.04, yb + 1.45, yb + 1.53, vA, vB), box(u - 0.04, u + 0.04, yb + 0.1, yb + 0.18, vA, vB)); for (let v = vA; v <= vB; v += 0.42) tim.push(box(u - 0.025, u + 0.025, yb, yb + 1.5, v - 0.03, v + 0.03)); addSeg(...F.P(u, vA), ...F.P(u, vB)); }
      const su = du + len + 1.8, sv = dv1 + 1.5; pier.push(box(su - 0.35, su + 0.35, y0(su, sv) - 0.2, y0(su, sv) + 1.2, sv - 0.12, sv + 0.12), box(su - 0.2, su + 0.2, y0(su, sv), y0(su, sv) + 0.42, sv + 0.8, sv + 2.2));
      for (const [u, v, r] of [[du + len + 1.4, dv0 - 2.2, 1.0], [du + len + 1.8, dv1 + 4.5, 1.2], [du + len * 0.3, dv1 + 2.4, 0.9]]) shrub.push(new THREE.IcosahedronGeometry(r, 1).scale(1.1, 0.85, 1.1).translate(u, y0(u, v) + r * 0.6, v));
      putAll(F, cop, '#c4693c'); putAll(WC, rafter, '#6a4d30'); putAll(F, tim, TM); putAll(F, pier, '#cbbd9c'); putAll(F, shrub, ['#3d6a33', '#6d9a4a', -1, 3]);
    }
  }
  // ---------------------------------------------------------------- Mirrielees House
  // A Y of three arms. Esri: a saw-toothed outline of about 8 m bays, a dark sloped perimeter roof round a white flat centre.
  // ResEd exteriors: tan stucco with the top floor in deep rust, thin white window frames, a wide window on each flat bay
  // and a narrow one on the angled returns, a dark brown fascia. 4 floors (OSM + photo); LiDAR max 13.8.
  function mirrielees() {
    const b = byId.get('w26249523'); if (!b) return;
    begin('mirrielees');
    const base = ccw(b.rings[0]), inner = offsetRing(base, 3.4, -1), g = b.g, ye = g + 11.4, ch = chunk(...base[0]), WC = { ...W0, ch }, OFF = 1.2, zig = [];
    for (let i = 0; i < base.length; i++) {
      const a = base[i], c = base[(i + 1) % base.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]), t = [(c[0] - a[0]) / L, (c[1] - a[1]) / L], n = [t[1], -t[0]];
      const ia = inner[i], ic = inner[(i + 1) % base.length], bays = Math.max(1, Math.round(L / 8)), B = L / bays;
      const add = (s, o) => zig.push({ p: [a[0] + t[0] * s + n[0] * o, a[1] + t[1] * s + n[1] * o], q: [ia[0] + (ic[0] - ia[0]) * s / L, ia[1] + (ic[1] - ia[1]) * s / L], o });
      for (let k = 0; k < bays; k++) { add(k * B, 0); add(k * B + 1.9, OFF); add(k * B + B - 1.9, OFF); }
    }
    const yFoot = Math.min(...base.map(p => heightAt(...p))) - 1.5;
    const win = (w, sp) => FX({ type: 'grid', w, h: 1.5, sp, sill: 0.8, fh: 2.85, glass: '#3f5360', trim: '#efe9da' });
    const FW = win(2.0, 2.4), FN = win(0.8, 1.2);
    for (let i = 0; i < zig.length; i++) {
      const A = zig[i], C = zig[(i + 1) % zig.length], fx = A.o > 0 && C.o > 0 ? FW : FN;
      face(WC, A.p, C.p, yFoot, g + 8.55, '#d8c3a2', fx, g);
      face(WC, A.p, C.p, g + 8.55, ye, '#94512f', fx, g);
    }
    const ring = zig.map(z => z.p), eo = offsetRing(ring, 0.8, 1), ts = [];
    for (let i = 0; i < zig.length; i++) { const j = (i + 1) % zig.length, q = zig[i].q, r = zig[j].q; ts.push(...quadT([eo[i][0], ye, eo[i][1]], [eo[j][0], ye, eo[j][1]], [r[0], ye + 2, r[1]], [q[0], ye + 2, q[1]])); }
    put(WC, triGeo(ts, 1), ['#4b4643', '#6a625c', ye, ye + 2]);
    ctx.walls(ch, eo, 1, ye - 0.45, ye + 0.02, ye, col3('#5a3a28')); ctx.cap(ch, [eo], ye - 0.45, col3('#7b5a45'));
    ctx.cap(ch, [inner], ye + 2.02, col3('#e7e5dd')); count(zig.length * 3);
  }
  const STERN = { c: [398.1, 326.1], deg: 14.6, rects: [[-52.7, -37.7, 5.6, 46.6, 8.1, 9.6], [40.8, 54.3, 5.1, 47.1, 8.2, 9.6], [8.8, 53.8, 57.1, 69.6, 8.3, 9.4], [-54.7, -4.7, 56.1, 69.6, 6.4, 9.0]], rest: [6.6, 7.2] };
  function stern() {
    const b = byId.get('r22862'); if (!b) return;
    begin('stern');
    // R&DE house photos 2022 (Burbank, Twain, Larkin): coral / peach stucco, deeper orange-red fins and end walls,
    // sage-green window frames and a sage band under a thin orange-red flat-roof fascia, slatted pergola entries,
    // dark steel balcony rails.
    const COR = '#f09872', PEACH = '#f2b48e', DEEP = '#dc6740', SAGE = '#7f9c88', FASC = '#c4532f', RAIL = '#3b4644';
    const S = (h, r) => style({ wall: !r ? COR : r[2] > 50 ? PEACH : '#f0a07a', roof: '#c9c2b4', trim: SAGE, glass: '#34454f', win: { type: 'punched', w: 1.9, h: 1.45, sp: 3.2, sill: 0.9 }, floorH: h > 7.5 ? 2.75 : 3.2,
      base: { h: 0.45, col: '#bf6446' }, cornice: { h: 0.5, col: FASC }, roofShape: 'flat' });
    const { F, parts } = massing(b, STERN, S, { rest: 'flat', minRise: 99 });
    const restH = 6.6, U = (p) => { const dx = p[0] - F.M.elements[12], dz = p[1] - F.M.elements[14]; return [dx * F.c + dz * F.s, -dx * F.s + dz * F.c]; };
    const inRect = (p, pad = 0.6) => { const [u, v] = U(p); return parts.some(({ r: [u0, u1, v0, v1] }) => u > u0 - pad && u < u1 + pad && v > v0 - pad && v < v1 + pad); };
    const flip = e => ({ ...e, a: e.b, b: e.a, t: [-e.t[0], -e.t[1]], n: [-e.n[0], -e.n[1]] });
    const runs = []; // [edge, wall top, wing?]
    // fascia runs past convex corners only (so the ends meet without stubs poking out of reflex corners)
    const withExt = (es, hole) => { const sg = Math.sign(es.reduce((acc, e) => acc + e.a[0] * e.b[1] - e.b[0] * e.a[1], 0)) * (hole ? -1 : 1);
      return es.map((e, i) => { const p = es[(i - 1 + es.length) % es.length], n = es[(i + 1) % es.length], cv = (t1, t2) => Math.sign(t1[0] * t2[1] - t1[1] * t2[0]) === sg ? 0.75 : 0;
        const ea = cv(p.t, e.t), eb = cv(e.t, n.t); return hole ? { ...flip(e), ea: eb, eb: ea } : { ...e, ea, eb }; }); };
    for (const e of withExt(edges(b.rings[0]), false)) if (!inRect(e.m)) runs.push([e, restH, false]);
    for (const h of b.rings.slice(1)) for (const e of withExt(edges(h), true)) if (!inRect(e.m)) runs.push([e, restH, false]);
    for (const { r, eave } of parts) for (const e of edges(F.R(...r))) runs.push([{ ...e, ea: 0.75, eb: 0.75 }, eave, true]);
    const ch = chunk(...b.rings[0][0]), band = [], fas = [], fin = [], slat = [], dk = [], rail = [], slab = [];
    const wp = (e, x, z) => [e.m[0] - e.t[0] * x + e.n[0] * z, e.m[1] - e.t[1] * x + e.n[1] * z];
    const longest = runs.filter(([e, , w]) => !w && e.L > 16).sort((p, q) => q[0].L - p[0].L).slice(0, 8);
    for (const [e, top, wing] of runs) {
      const M = EM(e.m, b.g, e.t), L2 = e.L / 2;
      band.push(...at([box(-L2, L2, top - 1.05, top - 0.45, 0, 0.05)], M));                                  // sage band under the fascia
      fas.push(...at([box(-L2 - e.eb, L2 + e.ea, top - 0.38, top + 0.04, 0, 0.75)], M));     // thin cantilevered roof fascia
      if (wing && e.L > 12) for (const x of [L2 - 3.2, -L2 + 3.2]) { // corner balconies on the three-storey wings
        const y = top - 3.0; slab.push(...at([box(x - 1.4, x + 1.4, y - 0.18, y, 0, 1.25)], M));
        const rs = [box(x - 1.4, x + 1.4, y + 0.95, y + 1.0, 1.2, 1.25), box(x - 1.4, x + 1.4, y + 0.1, y + 0.14, 1.2, 1.25)];
        for (let k = 0; k <= 6; k++) rs.push(box(x - 1.4 + k * 0.466 - 0.02, x - 1.4 + k * 0.466 + 0.02, y, y + 1.0, 1.21, 1.24));
        rail.push(...at(rs, M)); if (e.L < 18) break;
      }
    }
    // Along-edge shift (metres along the walk, keyed to each edge's midpoint) keeps the LiDAR trees off the entries;
    // stanford.js STERN_ENTRIES paints the matching concrete landings.
    const SHIFT = [[447.5, 264.8, 1.8], [389.1, 249.8, 7], [377.9, 261.5, 5], [449, 282.3, -2], [460.3, 305.8, 7]];
    const hedge = [], curb = [];
    for (const [e] of longest) { // slatted pergola entries between deep orange-red fins, clipped hedges in coral-curbed beds either side
      const su = SHIFT.find(q => Math.hypot(q[0] - e.m[0], q[1] - e.m[1]) < 1)?.[2] ?? 0, M = EM(e.m, b.g, e.t), X = x => x - su;
      fin.push(...at([box(X(-2.6), X(-2.2), -0.3, 3.7, 0, 3.4), box(X(2.2), X(2.6), -0.3, 3.7, 0, 3.4), box(X(-2.6), X(2.6), 3.7, 3.9, 3.1, 3.4)], M));
      for (let k = 0; k < 7; k++) slat.push(...at([box(X(-2.2), X(2.2), 3.45, 3.62, 0.35 + k * 0.45, 0.47 + k * 0.45)], M));
      face({ ...W0, ch }, wp(e, X(1.7), 0.24), wp(e, X(-1.7), 0.24), b.g - 0.1, b.g + 2.9, '#34454f'); // glazed double door
      band.push(...at([box(X(-0.04), X(0.04), 0, 2.9, 0.24, 0.29), box(X(-1.7), X(1.7), 2.32, 2.4, 0.24, 0.29), box(X(-1.76), X(-1.68), 0, 2.96, 0.2, 0.29), box(X(1.68), X(1.76), 0, 2.96, 0.2, 0.29), box(X(-1.76), X(1.76), 2.9, 2.98, 0.2, 0.29)], M)); // door leaves, transom bar
      for (const sx of [-1, 1]) { // handrails up the entry, then the planting beds
        const rx = X(sx * 1.95), rs = [box(rx - 0.03, rx + 0.03, 0.9, 0.96, 0.4, 3.3)];
        for (const z of [0.5, 1.85, 3.2]) rs.push(box(rx - 0.025, rx + 0.025, -0.1, 0.92, z - 0.025, z + 0.025));
        rail.push(...at(rs, M));
        const h0 = X(sx > 0 ? 2.9 : -6), h1 = X(sx > 0 ? 6 : -2.9);
        hedge.push(...at([box(h0 + 0.1, h1 - 0.1, -0.2, 1.05, 0.55, 1.65)], M));
        curb.push(...at([box(h0, h1, -0.2, 0.22, 0.4, 1.8)], M));
        addSeg(...wp(e, h0, 1.1), ...wp(e, h1, 1.1));
      }
      for (const x of [X(-2.4), X(2.4)]) { const p = wp(e, x, 0.2), q = wp(e, x, 3.4); addSeg(p[0], p[1], q[0], q[1]); }
    }
    const WC = { ...W0, ch };
    putAll(WC, band, SAGE); putAll(WC, fas, FASC); putAll(WC, fin, DEEP); putAll(WC, slat, '#f2ede4'); putAll(WC, dk, '#4a3a34'); putAll(WC, rail, RAIL); putAll(WC, slab, '#d9795a'); putAll(WC, curb, '#d5704c'); putAll(WC, hedge, ['#4d7a3c', '#7fa958', 0, 1.05]);
    sternCourts();
  }
  // Courts between Stern and Wilbur (Esri imagery; OSM pitches; Stanford Daily 2012 "Where's our sand?"): two full
  // basketball courts on a concrete pad, a round sand pit with two volleyball nets, a small skate corner on the
  // pad's east strip (rail, ledge, kicker). Ground paint lives in stanford.js paintSternCourts().
  function sternCourts() {
    const C = frame(499.2, 323.7, 14.5, heightAt(499.2, 323.7)), pole = [], board = [], rim = [], line = [], skate = [], steel = [];
    for (const v0 of [-7.45, 7.45]) for (const s of [-1, 1]) {
      const y = gy(C, s * 13.6, v0);
      pole.push(cyl(s * 13.6, v0, 0.1, 0.09, y - 0.3, y + 3.45, 8), box(Math.min(s * 13.6, s * 11.6), Math.max(s * 13.6, s * 11.6), y + 3.15, y + 3.3, v0 - 0.06, v0 + 0.06));
      board.push(box(s * 11.6 - 0.03, s * 11.6 + 0.03, y + 2.9, y + 3.95, v0 - 0.9, v0 + 0.9));
      line.push(box(s * 11.57 - 0.02, s * 11.57 + 0.02, y + 3.05, y + 3.5, v0 - 0.3, v0 + 0.3));
      rim.push(new THREE.TorusGeometry(0.23, 0.025, 4, 10).rotateX(Math.PI / 2).translate(s * 11.15, y + 3.05, v0));
      post(C, s * 13.6, v0, 0.15);
    }
    putAll(C, pole, '#3f4a47'); putAll(C, board, '#f3f1ea'); putAll(C, line, '#c4532f'); putAll(C, rim, '#e0662a');
    // skate corner on the east strip
    let y = gy(C, 18, -10);
    steel.push(box(15, 21, y + 0.32, y + 0.38, -10.03, -9.97), box(15.4, 15.48, y, y + 0.32, -10.04, -9.96), box(20.52, 20.6, y, y + 0.32, -10.04, -9.96));
    y = gy(C, 17.5, 5);
    skate.push(box(15.5, 19.5, y - 0.2, y + 0.42, 4, 6)); steel.push(box(15.5, 19.5, y + 0.42, y + 0.46, 3.97, 4.05));
    const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(2.2, 0); sh.lineTo(2.2, 0.55); sh.closePath();
    y = gy(C, 18, -3);
    skate.push(new THREE.ExtrudeGeometry(sh, { depth: 1.8, bevelEnabled: false }).translate(16.4, y, -3.9));
    putAll(C, skate, '#bdbab0'); putAll(C, steel, '#5d6468'); solid(C, 15.5, 19.5, 4, 6);
    // sand volleyball: two nets end to end on one line across the pit
    const V = frame(504.8, 286.8, 20, heightAt(504.8, 286.8)), vp = [], net = [], tape = [];
    for (const uc of [-5.5, 5.5]) {
      const yy = gy(V, uc, 0);
      for (const s of [-1, 1]) { vp.push(cyl(uc + s * 4.7, 0, 0.07, 0.06, yy - 0.3, yy + 2.6, 8)); post(V, uc + s * 4.7, 0, 0.1); }
      tape.push(box(uc - 4.6, uc + 4.6, yy + 2.36, yy + 2.43, -0.02, 0.02));
      for (const h of [1.55, 1.8, 2.05]) net.push(box(uc - 4.6, uc + 4.6, yy + h, yy + h + 0.025, -0.012, 0.012));
      for (let k = 0; k <= 18; k++) net.push(box(uc - 4.6 + k * 0.511 - 0.012, uc - 4.6 + k * 0.511 + 0.012, yy + 1.43, yy + 2.36, -0.012, 0.012));
      tape.push(box(uc - 4.6, uc + 4.6, yy + 1.4, yy + 1.45, -0.015, 0.015));
    }
    putAll(V, vp, '#e6e2d8'); putAll(V, net, '#2e3333'); putAll(V, tape, '#f6f3ec');
  }

  // ---------------------------------------------------------------- Roble Hall (1918) and Lagunita Court (1934)
  // Roble: Commons "Roble Hall at Stanford University on August 16 2022.jpg" and "View of Roble Hall.jpg", Esri z19
  // for the plan, LiDAR for heights (eave 11.24, ridge 15.97). Dusty rose-tan stucco, weathered taupe tile (not red),
  // three floors of white double-hung sash in pale moulded surrounds at 3.66 m bays, ivy in vines round the centre,
  // a pink-columned arched doorway with a balcony; hedges, planter walls, a walk and steps down to a concrete plaza.
  function roble() {
    const b = byId.get('w232805733'); if (!b) return;
    begin('roble');
    const WALL = '#c9a893', MOULD = '#dec8b4', SASH = '#f4f0e6', PINK = '#c39d8a', H = 11.3;
    const S = style({ wall: WALL, roof: '#877768', trim: SASH, glass: '#4a5560', win: { type: 'punched', w: 1.2, h: 2.1, sp: 3.66, sill: 0.85 }, floorH: 3.7, base: { h: 0.55, col: '#a98d79' }, cornice: { h: 0.35, col: '#eadfce' }, eave: 0.9 });
    addBuilding(b.rings, H, S, { idx: b.idx, ground: b.g, base: b.g - 1.5 });
    const r = ctx.rng(1918), es = edges(b.rings[0]), ch = chunk(...b.rings[0][0]), CH = { ...W0, ch };
    const fx = facadeOf(S, H), sp = fx.F[3], ww = fx.F[1], wh = fx.F[2], sill = fx.G[0], fh = fx.G[1];
    const front = es.filter(e => e.n[1] < -0.8).sort((p, q) => q.L - p.L)[0]; // the 44.6 m north side between the wings
    const plane = (x0, x1, y0, y1, z) => new THREE.PlaneGeometry(x1 - x0, y1 - y0).translate((x0 + x1) / 2, (y0 + y1) / 2, z);
    const lintels = [], sashes = [];
    for (const e of es) {
      const k = Math.max(0, Math.floor((e.L - 1) / sp)), o = (e.L - k * sp) / 2, holes = [], isFront = e === front;
      if (isFront) holes.push([e.L / 2 - 3.1, e.L / 2 + 3.1, 0, 6.3]);
      if (e.L > 6) for (let i = 0; i < k; i++) for (let f = 0; f < 3; f++) {
        const s = o + (i + 0.5) * sp, y0 = sill + f * fh, y1 = y0 + wh, x = e.L / 2 - s;
        holes.push([s - ww / 2 - 0.22, s + ww / 2 + 0.22, y0 - 0.22, y1 + (isFront && f === 0 ? 0.9 : 0.22)]);
        if (isFront && i === (k - 1) / 2 && f === 0) continue; // the door
        const m = at([plane(x - ww / 2 - 0.2, x + ww / 2 + 0.2, y1, y1 + 0.2, 0.1), plane(x - ww / 2 - 0.2, x + ww / 2 + 0.2, y0 - 0.14, y0, 0.1),
          plane(x - ww / 2 - 0.2, x - ww / 2, y0, y1, 0.1), plane(x + ww / 2, x + ww / 2 + 0.2, y0, y1, 0.1)], EM(e.m, b.g, e.t));
        lintels.push(...m);
        sashes.push(...at([plane(x - ww / 2, x + ww / 2, y0 + wh * 0.52, y0 + wh * 0.52 + 0.07, 0.1)], EM(e.m, b.g, e.t)));
        if (isFront && f === 0) lintels.push(...at([new THREE.RingGeometry(ww * 0.86, ww * 0.86 + 0.2, 10, 1, 0.5, Math.PI - 1).translate(x, y1 + 0.22 - ww * 0.42, 0.19), plane(x - ww / 2 - 0.3, x + ww / 2 + 0.3, y1 + 0.2, y1 + 0.3, 0.28)], EM(e.m, b.g, e.t)));
      }
      // Vines: measured off the 2022 photo round the door (+s is the photo's left); elsewhere a seeded scatter.
      const c = e.L / 2, top = H - 0.7;
      const blobs = isFront ? [[c + 5.5, 1.8, 0, top], [c + 9.2, 1.4, 0, 5.2], [c + 2.6, 0.9, 5.2, 8.2], [c - 5.2, 2.2, 3.1, 6.4], [c + 7, 6.5, 8.0, top], [c - 3.8, 3.8, 7.3, top], [c + 12.6, 1.2, 7.8, top]]
        : e.L > 3.5 ? Array.from({ length: Math.round(e.L / 16 + r() * 0.8) }, () => { const y1 = 3.5 + r() * (top - 3.5); return [e.L * (0.1 + r() * 0.8), 1.1 + r() * 1.2, 0, y1]; }) : [];
      if (blobs.length) ivy(ch, e, b.g, blobs, holes, r, isFront ? {} : { cell: 0.7, rad: [0.32, 0.5] });
    }
    putAll(CH, lintels, MOULD); putAll(CH, sashes, SASH);
    // ridge vents: dark boxes with a pale band, wings ~30% and 70% along their ridges, one mid-bar (Esri, 2022 photo)
    const deg = Math.atan2(front.t[1], front.t[0]) / D2R, vent = (x, z, y0, wide = 1) => { const V = frame(x, z, deg, b.g); putAll(V, [box(-0.9 * wide, 0.9 * wide, y0, y0 + 1.1, -0.7, 0.7)], '#5f5046'); putAll(V, [box(-1.0 * wide, 1.0 * wide, y0 + 1.1, y0 + 1.2, -0.8, 0.8)], '#d9d0c0'); };
    vent(front.m[0] + front.n[0] * -10.5, front.m[1] + front.n[1] * -10.5, H + 3.8, 1.1);
    for (const [xa, za, xb, zb] of [[-337.4, 347.85, -359, 387.3], [-391.7, 317.8, -413.6, 356.9], [-417.75, 303.3, -440, 342]]) for (const t of [0.3, 0.7]) vent(xa + (xb - xa) * t, za + (zb - za) * t, H + 2.1);
    // ---- entrance
    const M = EM(front.m, b.g, front.t), pk = [], tg = [], dk = [], wh1 = [], step = [];
    for (const x of [-1.95, 1.95]) {
      pk.push(box(x - 0.5, x + 0.5, 0.45, 4.15, -0.2, 0.32)); // pilaster back
      pk.push(cyl(x, 0.95, 0.27, 0.23, 0.75, 4.0, 10), box(x - 0.36, x + 0.36, 4.0, 4.2, 0.59, 1.31)); tg.push(box(x - 0.36, x + 0.36, 0.45, 0.75, 0.59, 1.31));
    }
    pk.push(box(-2.6, 2.6, 4.2, 4.7, -0.2, 1.35));              // entablature
    tg.push(box(-2.75, 2.75, 4.7, 4.86, -0.2, 1.5));            // balcony slab
    for (let i = 0; i <= 10; i++) { const x = -2.4 + i * 0.48; tg.push(cyl(x, 1.3, 0.05, 0.05, 4.86, 5.6, 5)); }
    for (let i = 0; i <= 2; i++) { const z = 0.2 + i * 0.4; for (const x of [-2.4, 2.4]) tg.push(cyl(x, z, 0.05, 0.05, 4.86, 5.6, 5)); }
    tg.push(box(-2.55, 2.55, 5.6, 5.72, 1.22, 1.38), box(-2.55, -2.25, 5.6, 5.72, -0.2, 1.38), box(2.25, 2.55, 5.6, 5.72, -0.2, 1.38));
    // arched doorway: a white surround, dark fanlight, white French doors with a glazed grid
    wh1.push(new THREE.RingGeometry(1.0, 1.28, 14, 1, 0, Math.PI).translate(0, 2.62, 0.1), plane(-1.28, -1.0, 0.45, 2.62, 0.1), plane(1.0, 1.28, 0.45, 2.62, 0.1), plane(-1.0, 1.0, 0.45, 2.55, 0.1));
    dk.push(new THREE.CircleGeometry(1.0, 14, 0, Math.PI).translate(0, 2.62, 0.1), plane(-0.04, 0.04, 0.45, 2.55, 0.19));
    for (const s of [-1, 1]) for (let i = 0; i < 2; i++) for (let j = 0; j < 4; j++) dk.push(plane(s * 0.5 + (i - 0.5) * 0.4 - 0.15, s * 0.5 + (i - 0.5) * 0.4 + 0.15, 1.15 + j * 0.34, 1.43 + j * 0.34, 0.19));
    for (let i = 0; i < 3; i++) step.push(box(-3.5 + i * 0.25, 3.5 - i * 0.25, -0.4, 0.15 * (i + 1), -0.2, 2.6 - i * 0.55));
    for (const s of [-1, 1]) { const lp = [[0.18, 0.45], [0.26, 0.56], [0.17, 0.8], [0.3, 1.02]]; tg.push(new THREE.LatheGeometry(lp.map(([a, y]) => new THREE.Vector2(a, y)), 8).translate(s * 2.95, 0, 1.2)); }
    putAll(CH, at(pk, M), PINK); putAll(CH, at(tg, M), '#ece6d8'); putAll(CH, at(wh1, M), '#f6f3ec'); putAll(CH, at(dk, M), '#2f3238'); putAll(CH, at(step, M), '#d6cfc0');
    // ---- grounds. Frame on the door: u along the facade, v = -distance from the wall. The walk stays level to a
    // retaining line at d 17, then three steps fall to the plaza (LiDAR ground drops 0.5 m here).
    const G = frame(front.m[0], front.m[1], deg, b.g), ty = gy(G, 0, -3) + 0.1, pl = gy(G, 0, -20), cn = [], curb = [], hedge = [], hedge2 = [], rose = [], rail = [];
    cn.push(box(-1.7, 1.7, -1, ty, -17, -2.2));
    const nS = 3; for (let i = 0; i < nS; i++) cn.push(box(-3.1, 3.1, -1, ty + (pl + 0.02 - ty) * (i + 1) / (nS + 0.0), -17.6 - i * 0.55, -17));
    for (const s of [-1, 1]) {
      const z = s * 13.5;
      curb.push(box(Math.min(s * 3.1, z), Math.max(s * 3.1, z), -1, ty + 0.12, -17.45, -17.0));
      // planted beds: clipped hedges behind the wall and along the facade, roses at the door end
      const row = (u0, u1, v0, v1, h, list) => { list.push(box(Math.min(u0, u1), Math.max(u0, u1), -0.6, ty + h - 0.3, v0, v1)); const n = Math.max(2, Math.round(Math.abs(u1 - u0) / 1.5)); for (let i = 0; i < n; i++) { const u = u0 + (u1 - u0) * (i + 0.5) / n; list.push(new THREE.IcosahedronGeometry(0.85, 0).scale(1.05, 0.55, (v1 - v0) / 1.6).rotateY(r() * 6).translate(u, ty + h - 0.3, (v0 + v1) / 2)); } };
      row(s * 3.3, s * 13.2, -16.9, -15.4, 0.85, hedge);
      row(s * 3.7, s * 19.8, -2.7, -1.0, 1.25, hedge2);
      for (const u of [4.4, 5.6, 7.2, 8.6, 10.5, 12.2, 14, 16]) rose.push(new THREE.IcosahedronGeometry(0.2 + r() * 0.08, 0).translate(s * u, ty + 0.98 + r() * 0.22, -3.0 + r() * 0.5));
      solid(G, Math.min(s * 3.1, z), Math.max(s * 3.1, z), -17.45, -17.0);
      // steel rail at the top of the steps (2022 photo)
      { const L = Math.hypot(ty - pl, 2.3); rail.push(new THREE.BoxGeometry(0.06, 0.06, L).rotateX(-Math.asin((ty - pl) / L)).translate(s * 2.75, (ty + pl) / 2 + 0.92, -17.55), box(s * 2.75 - 0.03, s * 2.75 + 0.03, pl, pl + 0.92, -18.73, -18.67), box(s * 2.75 - 0.03, s * 2.75 + 0.03, ty, ty + 0.92, -16.43, -16.37)); }
    }
    putAll(G, cn, '#d3cec5'); putAll(G, curb, '#bdb4a4'); putAll(G, hedge, ['#3e5e33', '#5f8347', ty, ty + 1]); putAll(G, hedge2, ['#3e5e33', '#5f8347', ty, ty + 1.2]); putAll(G, rose, '#c9708c'); putAll(G, rail, '#efeee8');
  }
  // Windhover Contemplative Center (Aidlin Darling 2014). Layout from the architects' floor plan on ArchDaily, oriented
  // and sized against Esri z19 (pool south, restrooms north, grove and labyrinth east, parking west) and LiDAR (roof
  // 5.2, plant to 5.76). Materials from Matthew Millman's photos: banded rammed-earth walls, a thin black metal roof
  // with a warm slatted soffit, full-height glass, black pool with two stone monoliths, corten planter, bamboo, dark
  // timber deck behind a screen of irregular vertical fins (east), pebble strip and DG with young ginkgos (west).
  // Frame: u runs south to north along the bar, v points east to the grove.
  function windhover() {
    const b = byId.get('w518906031'); if (!b) return;
    begin('windhover');
    const F = frame(-369.25, 266, -76.7, b.g), r = ctx.rng(2014);
    const STRATA = ['#c6b493', '#bfad8c', '#cdbc9b', '#b8a686', '#c3b190', '#d0c09f', '#bcaa89', '#c9b896'];
    const wallsE = STRATA.map(() => []);
    // Rammed earth: stacked lifts of slightly different tones; `ends` closes collision.
    const rammed = (u0, u1, v0, v1, top = 4.9) => {
      let y = -0.4, i = Math.floor(r() * 8);
      while (y < top) { const h = 0.12 + r() * 0.26, y1 = Math.min(top, y + h); wallsE[(i += 1 + Math.floor(r() * 3)) % 8].push(box(u0, u1, y, y1, v0, v1)); y = y1; }
      solid(F, u0, u1, v0, v1);
    };
    // Ground overlay following the terrain on a coarse grid.
    const groundT = (u0, u1, v0, v1, lift, step = 5) => { const nu = Math.max(1, Math.round((u1 - u0) / step)), nv = Math.max(1, Math.round((v1 - v0) / step)), ts = [], p = (u, v) => [u, gy(F, u, v) + lift, v];
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a0 = u0 + (u1 - u0) * i / nu, a1 = u0 + (u1 - u0) * (i + 1) / nu, c0 = v0 + (v1 - v0) * j / nv, c1 = v0 + (v1 - v0) * (j + 1) / nv; ts.push(...quadT(p(a0, c0), p(a0, c1), p(a1, c1), p(a1, c0))); } return triGeo(ts, 1); };
    const lay = (u0, u1, v0, v1, col, lift = 0.07, step) => put(F, groundT(u0, u1, v0, v1, lift, step), col);
    const ringT = (uc, vc, r0, r1, a0, a1, lift, n = 24) => { const ts = [], p = (R, a) => { const u = uc + Math.cos(a) * R, v = vc + Math.sin(a) * R; return [u, gy(F, u, v) + lift, v]; };
      for (let i = 0; i < n; i++) { const t0 = a0 + (a1 - a0) * i / n, t1 = a0 + (a1 - a0) * (i + 1) / n; ts.push(...quadT(p(r0, t0), p(r1, t0), p(r1, t1), p(r0, t1))); } return triGeo(ts, 1); };
    const INK = '#3a2b21', WOOD = ['#5c3e2b', '#8a5f40', 0, 4.4];

    // ---- ground: mulch under the grove (east), DG walk and ginkgos (west), pebble strips, stone landing
    lay(-34, 42, 7.2, 32, '#77624c', 0.18, 4);
    lay(-14, 36, -12.2, -7.4, '#c8a678', 0.18, 4);
    lay(-34, -14, -12.2, -9.6, '#c8a678', 0.18, 4);
    lay(-11, 25, 7.2, 8.4, '#50565a', 0.27, 6);
    lay(6, 25, -7.4, -5.4, '#50565a', 0.27, 6);
    lay(-34, -5, -9.6, -7.4, '#d9d3c3', 0.27, 6);
    lay(-21, -18.3, -7.4, -2.1, '#d9d3c3', 0.27, 6);
    for (let i = 0; i < 7; i++) { const u = -13 + i * 3.1, w = 1 + 0.5 * (i % 3); put(F, groundT(u, u + 2.2, -11.2 + (i % 2) * 0.5, -11.2 + (i % 2) * 0.5 + w, 0.27, 4), '#d4cdbb'); }
    const peb = []; for (let i = 0; i < 90; i++) { const west = r() < 0.4, u = west ? 6 + r() * 19 : -11 + r() * 36, v = west ? -7.3 + r() * 1.8 : 7.3 + r() * 1; peb.push(new THREE.CircleGeometry(0.05 + r() * 0.06, 5).rotateX(-Math.PI / 2).scale(1.4, 1, 1).rotateY(r() * 6).translate(u, gy(F, u, v) + 0.36, v)); }
    putAll(F, peb, '#646a6d');
    const bark = []; for (let i = 0; i < 70; i++) { const u = -32 + r() * 72, v = 9 + r() * 22; bark.push(new THREE.CircleGeometry(0.25 + r() * 0.5, 5).rotateX(-Math.PI / 2).scale(1.5, 1, 1).rotateY(r() * 6).translate(u, gy(F, u, v) + 0.27, v)); }
    putAll(F, bark, '#67533f');

    // ---- reflecting pool: black water with painted reflections of the walls and of the sky
    const py = Math.max(gy(F, -31.6, -5.2), gy(F, -31.6, 5), gy(F, -16, -5.2), gy(F, -16, 5)) + 0.22;
    const lvl = (u0, u1, v0, v1, y, col) => put(F, box(u0, u1, y - 0.5, y, v0, v1), col);
    lvl(-31.6, -15.5, -5.2, 5, py, '#1d262c');
    lvl(-31.6, -25.9, -3.5, 2, py + 0.09, '#2c404d'); lvl(-25.9, -22.4, -3.5, 0.5, py + 0.09, '#2c404d'); // open sky in the middle of the water
    for (const [v0, v1, c] of [[3.9, 5, '#a0906f'], [2.6, 3.9, '#83765d'], [1.4, 2.6, '#5e5647'], [0.5, 1.4, '#3f3e38']]) lvl(-25.9, -15.5, v0, v1, py + 0.09, c); // east wall reflection
    for (const [u0, u1, c] of [[-20.4, -18.3, '#7f735e'], [-22.4, -20.4, '#55503f']]) lvl(u0, u1, -5.2, -2.1, py + 0.09, c);
    lvl(-31, -29, 2.2, 4.8, py + 0.09, '#6d6c63');                    // monolith reflection
    const lip = []; lip.push(box(-32, -31.6, -1, py + 0.2, -5.6, 5.4), box(-31.6, -18.3, -1, py + 0.2, -5.6, -5.2), box(-31.6, -25.9, -1, py + 0.2, 5, 5.4));
    putAll(F, lip, '#2c3236');
    // two split stone monoliths in the south-east corner, a stone bench on the landing, a rain chain off the eave
    putAll(F, [box(-30.3, -29.6, py - 0.2, py + 2.6, 3.1, 4.0), box(-29.45, -28.95, py - 0.2, py + 2.2, 3.5, 4.3)], ['#a9a597', '#c9c5b6', py, py + 2.6]);
    put(F, box(-20.7, -19, py, py + 0.42, -7.4, -4.8), '#b6aa92');
    put(F, cyl(-19.9, -6.9, 0.035, 0.035, py + 0.6, 4.4, 5, true), '#35383a');
    // corten planter of pale rocks and grass tufts along the pool's west side, bamboo beyond it
    put(F, box(-31.5, -21, -0.3, py + 0.65, -7.4, -5.2), ['#5c3a24', '#7a4e2e', py, py + 0.65]); solid(F, -31.5, -21, -7.4, -5.2);
    lay(-31.3, -21.2, -7.25, -5.35, '#d7d4cb', py + 0.76 - gy(F, -26, -6.3), 12);
    const tufts = []; for (let i = 0; i < 8; i++) { const u = -30.2 + i * 1.3, v = -6.3 + (i % 2 ? 0.45 : -0.45); tufts.push(new THREE.ConeGeometry(0.34, 0.75, 5).translate(u, py + 1.05, v)); }
    putAll(F, tufts, ['#5c7144', '#93a169', py + 0.7, py + 1.8]);
    const culm = [], leaf = [];
    // A clump: slim leaning culms, and sprays of narrow hanging leaves up the top two thirds (Millman's photos: tall and airy, not stacked balls).
    const bamboo = (u, v) => { const yy = gy(F, u, v), H = 5.6 + r() * 2.2;
      for (let i = 0; i < 6; i++) { const a = r() * 6.28, d = r() * 0.55, cu = u + Math.cos(a) * d, cv = v + Math.sin(a) * d, h = H * (0.7 + r() * 0.3), lu = Math.cos(a) * 0.06, lv = Math.sin(a) * 0.06;
        culm.push(new THREE.CylinderGeometry(0.022, 0.045, h, 4, 1, true).translate(0, h / 2, 0).rotateZ(-lu).rotateX(lv).translate(cu, yy, cv));
        for (let j = 0; j < 9; j++) { const t = 0.34 + 0.66 * (j + r()) / 9, b = r() * 6.28, sp = 0.2 + r() * 0.5 * (1.15 - t), S = 0.3 + r() * 0.25;
          leaf.push(new THREE.TetrahedronGeometry(1).scale(0.05, S, 0.1).rotateZ(1 + r() * 0.8).rotateY(b).translate(cu + lu * h * t + Math.cos(b) * sp, yy + h * t, cv + lv * h * t + Math.sin(b) * sp)); } } };
    for (const v of [-7.5, 7.5]) bamboo(-33.2, v); // the pool's south side stays open (plan, Esri)
    for (let u = -32.5; u < -21; u += 1.7) { bamboo(u, 6.4 + r() * 0.5); bamboo(u + 0.7, 8.6 + r() * 0.7); } // the stand behind the pool's east wall and monoliths, as tall as the wall
    for (let u = -31; u < -20; u += 2.2) bamboo(u, -8.6 - r() * 0.5);
    putAll(F, culm, ['#6f8a3f', '#b0b062', 0, 7]); putAll(F, leaf, ['#3f6431', '#86a34e', 1.5, 7.5]);

    // ---- rammed-earth walls (the plan's heavy black lines)
    rammed(-25.9, -11, 5, 5.6);          // east wall, standing in the pool
    rammed(-18.3, -17.7, -9, -2.1);      // south face of the vestibule, past the eave to the west
    rammed(-17.7, -14.7, -7.6, -7);      // vestibule west
    rammed(-15.3, -14.7, -7, -2.1);      // vestibule east
    rammed(-10.7, 6.5, -6, -5.4);        // long west wall
    rammed(6.5, 7.1, -7.5, -5.4, 5.05);  // its fin, through the eave
    rammed(31.4, 32, -5.6, 5.6);         // north end
    wallsE.forEach((gs, i) => putAll(F, gs, STRATA[i]));

    // ---- glass: dark-framed full-height panes. West and pool sides reflect sky and trees, east shows the warm room.
    const glassBox = (u0, u1, v0, v1, col) => { put(F, box(u0, u1, 0, 4.36, v0, v1), col); solid(F, u0, u1, v0, v1); };
    const SKY = ['#33423f', '#a5bcc0', 0.3, 4.3], ROOM = ['#6a4f36', '#d9b987', 0.3, 4.3], COURT = ['#5a6a60', '#d7e2dc', 0.3, 4.3];
    glassBox(7.1, 23.9, -5.45, -5.35, SKY);
    glassBox(-15.55, -15.45, -2.1, 5, SKY);
    glassBox(-11, 23.9, 4.35, 4.45, ROOM);
    glassBox(-14.7, -10.7, -5.55, -5.45, ['#2d3233', '#62737a', 0.3, 4.3]); // entry
    const cu0 = 8.6, cu1 = 17.8, cv0 = -3.5, cv1 = 3;      // open courtyard
    put(F, box(cu0, cu1, 0, 4.36, cv0, cv0 + 0.06), COURT); put(F, box(cu0, cu1, 0, 4.36, cv1 - 0.06, cv1), COURT);
    put(F, box(cu0, cu0 + 0.06, 0, 4.36, cv0, cv1), COURT); put(F, box(cu1 - 0.06, cu1, 0, 4.36, cv0, cv1), COURT);
    lay(cu0, cu1, cv0, cv1, '#50565a', 0.1, 10);
    const mull = [], mullRun = (u0, u1, v, st) => { const n = Math.round((u1 - u0) / st); for (let i = 0; i <= n; i++) { const u = u0 + (u1 - u0) * i / n; mull.push(box(u - 0.035, u + 0.035, 0, 4.36, v - 0.16, v + 0.16)); } };
    mullRun(7.1, 23.9, -5.4, 1.5); mullRun(-11, 23.9, 4.4, 2.4);
    for (let v = -2.1; v <= 5; v += 1.78) mull.push(box(-15.66, -15.34, 0, 4.36, v - 0.035, v + 0.035));
    for (let u = -14.7; u <= -10.7; u += 1.33) mull.push(box(u - 0.035, u + 0.035, 0, 4.36, -5.66, -5.34));
    put(F, box(-15.64, -15.58, 1.2, 2.9, 1.75, 2.95), '#8e3f30'); // the red painting on the far wall, seen through the pool glass (photos)
    mullRun(cu0, cu1, cv0 + 0.03, 2.3); mullRun(cu0, cu1, cv1 - 0.03, 2.3);
    for (let v = cv0; v <= cv1; v += 2.15) mull.push(box(cu0 - 0.08, cu0 + 0.16, 0, 4.36, v - 0.035, v + 0.035), box(cu1 - 0.16, cu1 + 0.08, 0, 4.36, v - 0.035, v + 0.035));
    putAll(F, mull, '#23262a');
    put(F, box(7.1, 23.9, -0.3, 0.4, -5.62, -5.42), '#212427'); // black plinth under the west glass
    put(F, box(7.1, 23.9, -0.3, 0.14, -5.78, -5.62), '#cfc8b8');

    // ---- restroom block: warm vertical timber cladding, with its boards as thin dark grooves
    const cl = []; put(F, box(23.9, 31.4, -0.3, 4.36, -5.6, 5.6), WOOD); solid(F, 23.9, 31.4, -5.6, 5.6);
    for (let u = 24.3; u < 31.4; u += 0.62) for (const v of [-5.6, 5.6]) cl.push(box(u - 0.018, u + 0.018, 0, 4.36, v - 0.1, v + 0.1));
    putAll(F, cl, '#523524');

    // ---- east deck and its screen: dark timber deck on a plinth, irregular fins from deck to soffit
    put(F, box(-11, 24, -0.4, 0.34, 4.45, 7.3), '#4a3325');
    const pl = []; for (let v = 4.7; v < 7.25; v += 0.31) pl.push(box(-11, 24, 0.34, 0.43, v, v + 0.03)); putAll(F, pl, '#2f2118');
    const fin = []; { let u = -10.8; while (u < 24) { const w = 0.05 + r() * 0.06; fin.push(box(u, u + w, 0.2, 4.36, 6.74, 6.86)); u += r() < 0.35 ? 0.13 + r() * 0.15 : 0.3 + r() * 0.75; } }
    putAll(F, fin, [INK, '#553c2b', 0.3, 4.4]);
    const bench = []; for (const [u0, u1] of [[-6, -1.5], [3, 7.5], [11, 15.5]]) bench.push(box(u0, u1, 0.72, 0.84, 5.2, 5.8), box(u0 + 0.2, u0 + 0.5, 0.2, 0.72, 5.25, 5.75), box(u1 - 0.5, u1 - 0.2, 0.2, 0.72, 5.25, 5.75));
    putAll(F, bench, '#5b3f2c');

    // ---- roof: a thin black lid with a warm slatted soffit, cut open over the courtyard
    const RU0 = -20, RU1 = 32.3, RV0 = -7, RV1 = 7, RY0 = 4.4, RY1 = 5.2;
    const roofPieces = [[RU0, cu0, RV0, RV1], [cu1, RU1, RV0, RV1], [cu0, cu1, RV0, cv0], [cu0, cu1, cv1, RV1]];
    putAll(F, roofPieces.map(([a, c, d, e]) => box(a, c, RY0, RY1, d, e)), ['#1f2225', '#2b2e31', RY0, RY1]);
    putAll(F, roofPieces.map(([a, c, d, e]) => box(a + 0.02, c - 0.02, RY1, RY1 + 0.09, d + 0.02, e - 0.02)), '#3b3e40');
    putAll(F, roofPieces.map(([a, c, d, e]) => box(a + 0.04, c - 0.04, RY0 - 0.09, RY0, d + 0.04, e - 0.04)), '#7a5433');
    const sl = []; for (let u = RU0 + 0.2; u < RU1; u += 0.36) if (u < cu0 || u > cu1) sl.push(triGeo(quadT([u, RY0 - 0.18, RV0 + 0.1], [u + 0.04, RY0 - 0.18, RV0 + 0.1], [u + 0.04, RY0 - 0.18, RV1 - 0.1], [u, RY0 - 0.18, RV1 - 0.1]), -1));
    putAll(F, sl, '#472f1e');
    put(F, box(26, 31, RY1 + 0.09, 5.76, -4, 2), '#4b4e50');                  // rooftop plant (LiDAR h_max 5.76, Esri)
    put(F, box(19.6, 23, RY1 + 0.09, 5.45, -4.2, 4.2), '#55595b'); put(F, box(19.9, 22.7, 5.45, 5.54, -3.9, 3.9), '#b9c6cc'); // skylight (Esri)

    // Courtyard tree, west ginkgos and the grove are real trees now: planted in stanford.js ("The grove round Windhover").

    // ---- contemplative grove (a low stone ring among the oaks) and the meditation labyrinth (north-east of the bar)
    const stones = []; for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2, u = -4 + Math.cos(a) * 8.6, v = 17.3 + Math.sin(a) * 8.6, yy = gy(F, u, v), w = 0.55; stones.push(box(-w, w, -0.2, 0.42, -0.2, 0.2).rotateY(-a + Math.PI / 2).translate(u, yy, v)); }
    putAll(F, stones, ['#8b8476', '#b4ab99', 0, 9.2]);
    // a level stone disc on the falling ground, its rim buried on the high side: terrain folds would crack a draped one
    const LU = 33, LV = 22.2, LY = Math.max(...Array.from({ length: 12 }, (_, i) => gy(F, LU + Math.cos(i * 0.5236) * 6.2, LV + Math.sin(i * 0.5236) * 6.2))) + 0.34, flat = (R0, R1, a0, a1) => new THREE.RingGeometry(R0, R1, 24, 1, a0, a1 - a0).rotateX(-Math.PI / 2).translate(LU, LY + 0.09, LV);
    put(F, cyl(LU, LV, 6.2, 6.2, LY - 1.4, LY, 24), '#cabfa8');
    for (let i = 0; i < 6; i++) put(F, flat(1.0 + i * 0.84, 1.28 + i * 0.84, 0.55 + i * 0.5, 0.55 + i * 0.5 + 5.6), '#857d6f');
  }
  // Residence halls from photos: Lagunita Court and the others are table-driven in dorms.js.
  const DORMS = dormBuilders({ THREE, heightAt, frame, gy, begin, put, putAll, box, cyl, face, FX, byId, triGeo, quadT, addBuilding, style });

  // ---------------------------------------------------------------- the Row
  // Former fraternity/sorority and co-op houses along Mayfield Ave, Campus Drive East and Santa Ynez, each matched to
  // its own photo: row-presets.js holds the houses, row-houses.js builds them.
  const ROW = ROW_IDS;
  const ROW_STREETS = [[[-265, 514], [-180, 520], [-104, 525], [9, 534], [101, 534], [130, 607], [158, 663], [252, 771], [300, 818], [359, 874], [523, 1010]],
    [[77, 764], [105, 731], [134, 688], [158, 663], [193, 633], [236, 600], [314, 557], [379, 521], [430, 500], [473, 498], [558, 533], [644, 552], [701, 548], [734, 538]],
    [[466, 650], [387, 731], [300, 818], [256, 863], [214, 904]], [[-12, 424], [6, 491], [14, 521]], [[-155, 271], [-84, 290]]];
  const nearestStreet = p => { let best = null, bd = 1e9;
    for (const s of ROW_STREETS) for (let i = 0; i < s.length - 1; i++) { const [a, c] = [s[i], s[i + 1]], ex = c[0] - a[0], ez = c[1] - a[1], t = clamp(((p[0] - a[0]) * ex + (p[1] - a[1]) * ez) / (ex * ex + ez * ez), 0, 1), q = [a[0] + ex * t, a[1] + ez * t], d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < bd) { bd = d; best = q; } }
    return best; };
  function row() { begin('row'); const house = rowHouseBuilder({ THREE, ctx, clamp, heightAt, addBuilding, addSeg, chunk, edges, EM, W0, triGeo, quadT, box, cyl, putAll, arcade, nearestStreet, style }); ROW.forEach(id => { const b = byId.get(id), P = ROW_SPEC[id]; if (b && P) try { house(b, P); } catch (e) { console.error('row house', id, e); } }); }

  // ---------------------------------------------------------------- café patio: Tresidder (Coupa's is in coupaGreen)
  // Commons "Stanford University red umbrellas.jpg": teak tables under deep red market umbrellas.
  function patios() {
    begin('patios');
    const spots = [
    ];
    for (const s of spots) {
      const F = frame(s.c[0], s.c[1], 14.6, heightAt(...s.c)), ug = [], uc = [], pv = [];
      for (const [u, v] of s.pts) { const y = gy(F, u, v); umbrella(ug, uc, u, v, y, 1.45); post(F, u, v, 0.5); pv.push(new THREE.CircleGeometry(2.0, 10).rotateX(-Math.PI / 2).translate(u, y + 0.03, v)); }
      putAll(F, pv, '#cbbfa8'); putAll(F, ug, '#9b7a55'); putAll(F, uc, ['#9e2a24', '#c9443a', 2, 3]);
    }
  }

  // ---------------------------------------------------------------- Allen and Shriram (SEQ west)
  // Shriram (2014): Commons "Shriram Center, Stanford University.jpg": pale limestone ashlar, a round-arched
  // ground-floor arcade, red-brown window frames, a deep dark-brown oversailing eave. LiDAR eave ~16.5, ridge ~22.5.
  // Allen (2004): buff stucco, tile hip, arcaded base, as the SEQ family. LiDAR eave ~11, ridge ~13.5.
  function seqWest() {
    begin('seqWest');
    const s = byId.get('w307364465'), a = byId.get('w86355804');
    if (s) {
      const S = style({ wall: '#e4dccb', roof: '#a9533a', trim: '#7a3b2a', glass: '#323947', win: { type: 'punched', w: 1.5, h: 2.3, sp: 2.7, sill: 1.0 }, floorH: 4.0, ground: 'arcade', arcade: { span: 4.2, spring: 3.3 },
        base: { h: 0.9, col: '#d6cdb9' }, cornice: { h: 0.6, col: '#efe9dc' }, eave: 2.2 });
      addBuilding(s.rings, 16.6, S, { idx: s.idx, ground: s.g, base: s.g - 1.5 });
      const o = ccw(s.rings[0]), ch = chunk(...o[0]);
      ctx.walls(ch, offsetRing(o, 2.2, 1), 1, s.g + 16.3, s.g + 16.9, s.g, col3('#4a3226')); // the dark fascia of the deep eave
      // ashlar coursing: fine horizontal joints across the limestone
      for (const y of [6.0, 8.1, 10.1, 12.1, 14.2]) ctx.walls(ch, offsetRing(o, 0.03, 1), 1, s.g + y, s.g + y + 0.07, s.g, col3('#cfc5b1'));
      count(o.length * 14);
    }
    if (a) {
      const S = style({ wall: '#dcc59b', roof: '#b4573a', trim: '#e9dcbc', glass: '#3e4757', win: { type: 'punched', w: 1.4, h: 2.0, sp: 3.0, sill: 1.0 }, floorH: 3.7, ground: 'arcade', arcade: { span: 4.0, spring: 3.0 },
        base: { h: 1.0, col: '#c8ad7e' }, cornice: { h: 0.6, col: '#e9dcbc' } });
      addBuilding(a.rings, 11.2, S, { idx: a.idx, ground: a.g, base: a.g - 1.5 });
    }
  }

  // Fixes to first-wave pieces: the Huang rotunda's warm ashlar and piers, Bing's lobby glass, Clark's red stairs.
  // The Huang rotunda's facade (Commons Huang 1/2/3/2016, OFFICE 52 HEC_10/HEC_14): limestone ashlar in big blocks, grey
  // cast stone below y 1.95, a grey frieze, segmental-arched top-floor loggias, two rows of three punched windows on the
  // NE and NW facets, tall red-brown framed bays with a red balcony on N and E, a tall bay without one on W, slits on SE.
  // Real openings: blocks and backing stop at them, glass sits in the reveal. Blocks are separate quads 12 cm in front
  // of a backing, so joints are real gaps and nothing stacks within separateCoplanar's 8 cm.
  function huangRotundaDetail() {
    const hb = byId.get('w81794792'); if (!hb) return;
    begin('huangDetail');
    const Fh = frame(-360, -170, 14.6, hb.g), oct = [[21.4, 71.5], [35.2, 71.7], [43, 79.4], [43, 90], [34.8, 98.1], [21.9, 97.7], [13.5, 89.5], [13.7, 79]], cu = 28.25, cv = 84.8;
    const LIME = ['#e5dcc7', '#e2d8c2', '#e8dfcb', '#dfd5bf'], GREY = ['#c3bdb0', '#bfb9ac', '#c6c0b4'], FRIEZE = ['#d3cdbd', '#d0c9b9'], BAND = '#dcd5c4', JOINT = '#a79f8d';
    const RED = '#7a3a2a', FRM = '#5f2e24', GL = '#37445a', STEEL = '#8e9497', POST = '#55595d', WOOD = '#3c2d27';
    const Q = new Map(), emit = (c, ...v) => { if (!Q.has(c)) Q.set(c, []); const o = Q.get(c); for (const n of v) o.push(n); };
    let E; // current facet's local -> frame map
    const quad = (c, a, b, d, e) => { const p = [a, b, d, a, d, e].map(q => E(...q)); for (const q of p) emit(c, q[0], q[1], q[2]); };
    const front = (c, x0, x1, y0, y1, z) => quad(c, [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]);
    const both = (c, x0, x1, y0, y1, z) => { front(c, x0, x1, y0, y1, z + 0.012); quad(c, [x1, y0, z - 0.012], [x0, y0, z - 0.012], [x0, y1, z - 0.012], [x1, y1, z - 0.012]); };
    // a block standing out from the wall: front, top, underside, two ends
    const lump = (c, x0, x1, y0, y1, z0, z1) => { front(c, x0, x1, y0, y1, z1); quad(c, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]); quad(c, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
      quad(c, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]); quad(c, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]); };
    const Ybase = [1.45, -4.25, -4.25, -4.25, -0.2, -0.2, -0.2, -0.2], H = 17.2, SILL = 10.95, SPRING = 12.9, CROWN = 14.6;
    const arch = w => { const s = CROWN - SPRING, R = (w * w / 4 + s * s) / (2 * s), yc = CROWN - R; return { kind: 'arch', xc: 0, y0: SILL, y1: CROWN, hw: y => y <= SPRING ? w / 2 : Math.sqrt(Math.max(0, R * R - (y - yc) ** 2)) + 0.12 }; }; // past the spring, blocks stop under the arch ring so their corners can't poke into the opening
    const rect = (xc, w, y0, y1) => ({ kind: 'rect', xc, y0, y1, hw: () => w / 2 });
    oct.forEach((pa, i) => {
      let a = oct[(i + 1) % 8], b = pa, L = Math.hypot(b[0] - a[0], b[1] - a[1]); const t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n = [-t[1], t[0]], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      E = (x, y, z) => [m[0] + t[0] * x + n[0] * z, y, m[1] + t[1] * x + n[1] * z];
      const yB = Ybase[i], open = [], loggia = [0, 1, 2, 6, 7].includes(i), LW = 0.6 * L;
      if (loggia) open.push(arch(LW));
      const punched = (cols, w, rows) => { for (const c of cols) for (const [y0, y1] of rows) open.push(Object.assign(rect(c, w, y0, y1), { win: 1 })); };
      const C3 = [-0.25 * L, 0, 0.25 * L];
      if (i === 1 || i === 7) { punched(C3, 1.85, [[1.95, 5.15], [6.4, 9.8]]); if (i === 1) punched(C3, 2.1, [[-4.25, -0.9]]); }
      if (i === 3) { punched(C3, 0.85, [[4.6, 8.9]]); open.push(Object.assign(rect(-0.2 * L, 2.6, -4.25, -1.2), { win: 1 })); }
      // N: doors, clerestory and glazing in one opening. E: court doors, then a grey band with the name under the balcony, then glazing (HEC_14). W: no balcony.
      const bays = i === 0 ? [{ w: 0.66 * L, y0: 1.45, y1: 9.8, fas: [5.9, 6.7], cols: 6, rows: [4.5, 5.75, 8.1], head: 4.5 }] : i === 2 ? [{ w: 0.66 * L, y0: -4.25, y1: -0.4, fas: null, cols: 6, rows: [-1.5], head: -1.5 }, { w: 0.66 * L, y0: 1.7, y1: 9.8, fas: [0.9, 1.7], cols: 6, rows: [3.9, 6.1, 8.1] }] : i === 6 ? [{ w: 0.64 * L, y0: -0.2, y1: 9.8, fas: null, cols: 6, rows: [3.1, 4.6, 6.4, 8.1], head: 3.1 }] : [];
      for (const bay of bays) open.push(rect(0, bay.w, bay.y0, bay.y1));
      open.sort((p, q) => p.xc - q.xc);
      // ---- rows: course lines plus every opening edge, so block edges land on the openings
      const CH = 0.74, breaks = new Set([yB, 1.95, 16.15, H - 0.2]);
      for (let k = Math.ceil(yB / CH); k * CH < H; k++) breaks.add(+(k * CH).toFixed(3));
      for (const o of open) { breaks.add(o.y0); breaks.add(o.y1); if (o.kind === 'arch') for (const y of [SPRING, 13.3, 13.7, 14.05, 14.35]) breaks.add(y); }
      const ys = [...breaks].filter(y => y >= yB && y <= H - 0.2).sort((p, q) => p - q);
      for (let r = 0; r + 1 < ys.length; r++) {
        const ya = ys[r], yb = ys[r + 1]; if (yb - ya < 0.015) continue;
        const k = Math.floor((ya + 1e-3) / CH), tones = yb <= 1.95 + 1e-3 ? GREY : ya >= 16.15 - 1e-3 ? FRIEZE : LIME, BW = tones === LIME ? 1.85 : 2.4, onLine = Math.abs(yb / CH - Math.round(yb / CH)) < 0.01 || yb >= H - 0.21, jt = onLine ? 0.02 : 0;
        const act = open.filter(o => o.y0 < yb - 1e-3 && o.y1 > ya + 1e-3); let lo = () => -L / 2;
        for (let j = 0; j <= act.length; j++) {
          const o = act[j], hi = o ? (y => o.xc - o.hw(y)) : () => L / 2, l0 = lo(ya), l1 = lo(yb), h0 = hi(ya), h1 = hi(yb), of = (k % 2 ? 0 : BW / 2) - L / 2;
          for (let q = Math.floor((Math.min(l0, l1) - of) / BW); of + q * BW < Math.max(h0, h1); q++) {
            const bx0 = of + q * BW, bx1 = bx0 + BW, c = tones[Math.floor(ctx.hashOf(i * 97 + q * 13 + k * 7 + 0.3) * tones.length)];
            const A = Math.max(bx0 + 0.012, l0), B = Math.min(bx1 - 0.012, h0), Cx = Math.min(bx1 - 0.012, h1), D = Math.max(bx0 + 0.012, l1);
            if (B - A < 0.02 && Cx - D < 0.02) continue;
            quad(c, [A, ya, 0], [Math.max(A, B), ya, 0], [Math.max(D, Cx), yb - jt, 0], [D, yb - jt, 0]);
          }
          if (o) lo = y => o.xc + o.hw(y);
        }
      }
      // ---- backing, 12 cm in, with the same holes
      const sh = new THREE.Shape(); sh.moveTo(-L / 2, yB); sh.lineTo(L / 2, yB); sh.lineTo(L / 2, H - 0.2); sh.lineTo(-L / 2, H - 0.2); sh.closePath();
      const pts2 = o => { const v = []; if (o.kind === 'rect') { const w = o.hw(); return [[o.xc - w, o.y0], [o.xc - w, o.y1], [o.xc + w, o.y1], [o.xc + w, o.y0]]; }
        v.push([-LW / 2, SILL], [-LW / 2, SPRING]); for (let s = 1; s < 10; s++) { const x = -LW / 2 + LW * s / 10, y = yOfX(x); v.push([x, y]); } v.push([LW / 2, SPRING], [LW / 2, SILL]); return v; };
      const R = (LW * LW / 4 + (CROWN - SPRING) ** 2) / (2 * (CROWN - SPRING)), yOfX = x => CROWN - R + Math.sqrt(R * R - x * x);
      for (const o of open) if (o.y0 >= yB && o.y0 > yB + 0.01) { const h = new THREE.Path(); pts2(o).forEach(([x, y], z) => z ? h.lineTo(x, y) : h.moveTo(x, y)); h.closePath(); sh.holes.push(h); }
      const notch = open.filter(o => o.y0 <= yB + 0.01); // openings down to the base: cut them out of the outline instead
      if (notch.length) { sh.curves.length = 0; sh.moveTo(-L / 2, yB); const os = notch.slice().sort((p, q) => p.xc - q.xc); for (const o of os) { const w = o.hw(); sh.lineTo(o.xc - w, yB); sh.lineTo(o.xc - w, o.y1); sh.lineTo(o.xc + w, o.y1); sh.lineTo(o.xc + w, yB); } sh.lineTo(L / 2, yB); sh.lineTo(L / 2, H - 0.2); sh.lineTo(-L / 2, H - 0.2); sh.closePath(); }
      const sg = new THREE.ShapeGeometry(sh, 1), sp = sg.attributes.position, si = sg.index; for (let z = 0; z + 2 < si.count; z += 3) { const g = [si.getX(z), si.getX(z + 1), si.getX(z + 2)].map(w => E(sp.getX(w), sp.getY(w), -0.12)); for (const q of g) emit(JOINT, q[0], q[1], q[2]); }
      // ---- cornice (mitred ring) and the roof edge back to the core
      const ring = (f, y) => [a, b].map(p => [cu + (p[0] - cu) * f, y, cv + (p[1] - cv) * f]), o0 = ring(1, H - 0.2), o1 = ring(1.022, H - 0.2), o2 = ring(1.022, H + 0.05), o3 = ring(0.91, H + 0.05);
      const raw = (c, A, B, C, D) => { for (const q of [A, B, C, A, C, D]) emit(c, q[0], q[1], q[2]); };
      raw(BAND, o0[0], o1[0], o1[1], o0[1]); raw(BAND, o1[0], o1[1], o2[1], o2[0]); raw('#cfc9b9', o2[0], o2[1], o3[1], o3[0]);
      // ---- punched windows and door bays: reveal, glass, frame, mullions, a stone lintel and sill
      for (const o of open) if (o.win) { const w = o.hw(), x0 = o.xc - w, x1 = o.xc + w, y0 = o.y0, y1 = o.y1, Z = w < 0.6 ? -0.3 : -0.5, low = y0 < 0;
        const rv = low ? GREY[0] : LIME[1];
        quad(rv, [x0, y0, 0], [x0, y0, Z], [x0, y1, Z], [x0, y1, 0]); quad(rv, [x1, y0, Z], [x1, y0, 0], [x1, y1, 0], [x1, y1, Z]); quad(rv, [x0, y1, 0], [x1, y1, 0], [x1, y1, Z], [x0, y1, Z]); quad(rv, [x0, y0, Z], [x1, y0, Z], [x1, y0, 0], [x0, y0, 0]);
        front(GL, x0, x1, y0, y1, Z);
        const fz = Z + 0.12; for (const [p, q, u, v] of [[x0, x0 + 0.09, y0, y1], [x1 - 0.09, x1, y0, y1], [x0, x1, y1 - 0.09, y1], [x0, x1, y0, y0 + 0.09]]) front(FRM, p, q, u, v, fz);
        const nc = w > 1 ? 2 : 1; for (let c = 1; c < nc + (w > 1.2 ? 1 : 0); c++) { const X = x0 + (x1 - x0) * c / (nc + (w > 1.2 ? 1 : 0)); front(FRM, X - 0.04, X + 0.04, y0, y1, fz); }
        if (w > 0.6) { const Y = y0 + (y1 - y0) * 0.68; front(FRM, x0, x1, Y - 0.035, Y + 0.035, fz); }
        if (!low) { lump(BAND, x0 - 0.25, x1 + 0.25, y1, y1 + 0.42, 0, 0.12); lump(BAND, x0 - 0.12, x1 + 0.12, y0 - 0.2, y0, 0, 0.14); } }
      // ---- the tall bay: stone head, deep mullions, red-brown doors, the balcony
      for (const bay of bays) { const w = bay.w / 2, Z = -0.75, y0 = bay.y0, y1 = bay.y1, dx = bay.w / bay.cols;
        quad(LIME[1], [-w, y0, 0], [-w, y0, Z], [-w, y1, Z], [-w, y1, 0]); quad(LIME[1], [w, y0, Z], [w, y0, 0], [w, y1, 0], [w, y1, Z]); quad(BAND, [-w, y1, 0], [w, y1, 0], [w, y1, Z], [-w, y1, Z]);
        front(GL, -w, w, y0, y1, Z);
        for (let c = 0; c <= bay.cols; c++) { const X = -w + c * dx; lump(FRM, X - 0.055, X + 0.055, y0, y1, Z, Z + 0.3); }
        for (const Y of [...bay.rows, y1 - 0.08]) lump(FRM, -w, w, Y - 0.05, Y + 0.05, Z, Z + 0.26);
        if (y1 > 5) lump(BAND, -w - 0.3, w + 0.3, y1 + 0.02, y1 + 0.62, 0, 0.14);
        if (bay.head != null) lump(RED, -w, w, bay.head - 0.12, bay.head + 0.12, Z, Z + 0.34); // the red head over the doors
        if (bay.fas) { const [f0, f1] = bay.fas, D = 1.55, bx = w + 0.3;
          lump(RED, -bx, bx, f0, f1, 0.1, D); lump('#4d3a33', -bx, bx, f0 - 0.1, f0, 0.1, D - 0.1);
          const yR = f1 + 1.08; for (const r of [0.18, 0.38, 0.58, 0.78, 0.98]) { both(STEEL, -bx, bx, f1 + r - 0.018, f1 + r + 0.018, D - 0.06); }
          both(STEEL, -bx, bx, yR - 0.02, yR + 0.02, D - 0.06);
          for (const s of [-1, 1]) { for (const r of [0.18, 0.58, 0.98]) quad(STEEL, [s * bx, f1 + r - 0.018, 0.1], [s * bx, f1 + r - 0.018, D], [s * bx, f1 + r + 0.018, D], [s * bx, f1 + r + 0.018, 0.1]), quad(STEEL, [s * bx, f1 + r - 0.018, D], [s * bx, f1 + r - 0.018, 0.1], [s * bx, f1 + r + 0.018, 0.1], [s * bx, f1 + r + 0.018, D]); }
          for (let X = -bx; X <= bx + 0.01; X += 1.5) both(POST, X - 0.025, X + 0.025, f1, yR, D - 0.05);
        }
      }
      // the name in dark letters: on the grey band over the court doors (E), on the stone beside the bay (N)
      if (i === 2) { front('#3a342e', -1.35, 1.35, 0.42, 0.55, 0.1); front('#3a342e', -1.1, 1.1, 0.2, 0.31, 0.1); }
      if (i === 0) { const X = 0.33 * L + 0.32; front('#3a342e', X, X + 1.45, 5.05, 5.18, 0.1); front('#3a342e', X + 0.05, X + 1.4, 4.82, 4.92, 0.1); front('#3a342e', X + 0.25, X + 1.2, 3.75, 3.85, 0.1); }
      // ---- the loggia: arch ring, wood soffit, ledge, steel rail, dark glazing behind
      if (loggia) { const w = LW / 2, BW = 0.5, Z = -1.2, N = 10, arcY = x => yOfX(x), Ro = R + BW, ycx = CROWN - R, outer = th => [Ro * Math.sin(th), ycx + Ro * Math.cos(th)], th0 = Math.asin(w / R);
        for (let k = 0; k < N; k++) { const x0 = -w + LW * k / N, x1 = -w + LW * (k + 1) / N, a0 = Math.asin(x0 / R), a1 = Math.asin(x1 / R), [ox0, oy0] = outer(a0), [ox1, oy1] = outer(a1), y0 = arcY(x0), y1 = arcY(x1);
          quad(BAND, [x0, y0, 0.12], [x1, y1, 0.12], [ox1, oy1, 0.12], [ox0, oy0, 0.12]); quad(BAND, [ox0, oy0, 0.12], [ox1, oy1, 0.12], [ox1, oy1, 0], [ox0, oy0, 0]); quad(BAND, [x1, y1, 0.12], [x0, y0, 0.12], [x0, y0, 0], [x1, y1, 0]);
          quad(WOOD, [x1, y1, 0], [x0, y0, 0], [x0, y0, Z], [x1, y1, Z]); }
        for (const s of [-1, 1]) { const [ox, oy] = outer(s * th0), xi = s * w, xo = ox;
          quad(BAND, s < 0 ? [xo, SILL, 0.12] : [xi, SILL, 0.12], s < 0 ? [xi, SILL, 0.12] : [xo, SILL, 0.12], s < 0 ? [xi, SPRING, 0.12] : [xo, oy, 0.12], s < 0 ? [xo, oy, 0.12] : [xi, SPRING, 0.12]);
          quad(LIME[1], s < 0 ? [xi, SILL, 0] : [xi, SILL, Z], s < 0 ? [xi, SILL, Z] : [xi, SILL, 0], s < 0 ? [xi, SPRING, Z] : [xi, SPRING, 0], s < 0 ? [xi, SPRING, 0] : [xi, SPRING, Z]); }
        lump(BAND, -w - 0.55, w + 0.55, SILL - 0.3, SILL, 0, 0.32); quad('#8f8a7e', [-w, SILL, 0], [w, SILL, 0], [w, SILL, Z], [-w, SILL, Z]);
        for (const r of [0.2, 0.42, 0.64, 0.86, 1.05]) both(STEEL, -w, w, SILL + r - 0.016, SILL + r + 0.016, -0.3);
        for (let X = -w; X <= w + 0.01; X += 1.4) both(POST, X - 0.025, X + 0.025, SILL, SILL + 1.07, -0.28);
        for (let k = 1; k < 6; k++) { const X = -w + LW * k / 6; front('#4b3a33', X - 0.05, X + 0.05, SILL, Math.min(arcY(X), H), Z + 0.1); } front('#4b3a33', -w, w, SPRING - 0.05, SPRING + 0.05, Z + 0.1); }
    });
    for (const [c, v] of Q) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); put(Fh, g, c); }
  }
  function engQuadGround() {
    if (!byId.get('w81794792')) return;
    begin('engQuadGround');
    const F = frame(-360, -170, 14.6, 0), BASE = -3.2, HG = ctx.hashOf;
    const CONC = '#d6d1c4', CAST = '#bfbaad', TAN = ['#a4937a', '#c7b48f', -1, 4.5], COPE = '#ece6d6', STEEL = '#8e9497', DARKST = '#4c5155', FRAME = '#6e3226', GLASS = '#2c3440', MULCH = '#6f5b46', GROUT = '#a89c82';
    const bk = new Map(), add = (c, ...gs) => { if (!bk.has(c)) bk.set(c, []); bk.get(c).push(...gs); }, flush = () => { for (const [c, gs] of bk) putAll(F, gs, c); bk.clear(); };
    const ub = (u0, u1, v0, v1, f) => { const g = box(u0, u1, 0, 1, v0, v1), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, f(p.getX(i), p.getZ(i), p.getY(i) > 0.5)); return g; };
    const flat = (u0, u1, v0, v1, lv) => { const g = new THREE.PlaneGeometry(u1 - u0, v1 - v0).rotateX(-Math.PI / 2).translate((u0 + u1) / 2, 0, (v0 + v1) / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, lv(p.getX(i), p.getZ(i))); return g; };
    // a podium: wall up to the level, a thin skin on top; fn (u, v) -> level for sloped tops
    const slab = (u0, u1, v0, v1, top, wall = CONC, skin = CONC, fn = null) => { const lv = fn ?? (() => top);
      add(wall, ub(u0, u1, v0, v1, (u, v, hi) => hi ? lv(u, v) - 0.06 : BASE)); add(skin, ub(u0, u1, v0, v1, (u, v, hi) => lv(u, v) + (hi ? 0.03 : -0.06))); };
    // real paving: separate units over a dark bed 15 cm down, so the joints are gaps. Faces under 8 cm apart get pushed
    // around by stanford.js separateCoplanar (the doubled joints and sunk tiles of the last pass): never stack that close
    const units = (u0, u1, v0, v1, du, dv, lv, tones, gap = 0.03, bond = 0) => {
      add(CAST, ub(u0, u1, v0, v1, (u, v, hi) => hi ? lv(u, v) - 0.3 : BASE)); add(GROUT, flat(u0, u1, v0, v1, (u, v) => lv(u, v) - 0.12));
      let row = 0;
      for (let v = v0; v < v1 - 0.01; v += dv, row++) for (let u = u0 - (row % 2 ? bond : 0); u < u1 - 0.01; u += du) {
        const a = Math.max(u, u0), b = Math.min(u + du, u1), c = Math.min(v + dv, v1); if (b - a < 0.1) continue;
        add(tones[Math.floor(HG(a * 13.1 + v * 7.3) * tones.length)], flat(a + gap, b - gap, v + gap, c - gap, (p, q) => lv(p, q) + 0.03));
      }
    };
    // rail bars are upright ribbons with no top face, so feet can't climb them (the walk overlay takes any upward face)
    const rib = (a, ya, b, yb, t, c) => { const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), nx = dz / L, nz = -dx / L, q = [];
      for (const s of [1, -1]) { const ox = nx * s * 0.012, oz = nz * s * 0.012, A = [a[0] + ox, ya - t, a[1] + oz], B = [b[0] + ox, yb - t, b[1] + oz], C = [b[0] + ox, yb + t, b[1] + oz], D = [a[0] + ox, ya + t, a[1] + oz];
        const v = s > 0 ? [A, C, B, A, D, C] : [A, B, C, A, C, D]; for (const w of v) q.push(w[0], w[1], w[2]); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(q, 3)); g.computeVertexNormals(); add(c, g); };
    const barU = (u0, y0, u1, y1, v, c = STEEL, t = 0.02) => rib([u0, v], y0, [u1, v], y1, t, c);
    const barV = (v0, y0, v1, y1, u, c = STEEL, t = 0.02) => rib([u, v0], y0, [u, v1], y1, t, c);
    const fence = (u0, v0, u1, v1, top) => addSeg(...F.P(u0, v0), ...F.P(u1, v1), 0.1, top);
    // horizontal-bar guard rail on dark posts (photos: every wall top in the quad)
    const guardU = (u0, u1, v, lv, n = 5, h = 1.05, st = 2.4) => { fence(u0, v, u1, v, Math.max(lv(u0), lv(u1)) + h + 0.05); for (let k = 1; k <= n; k++) barU(u0, lv(u0) + h * k / n, u1, lv(u1) + h * k / n, v);
      for (let u = u0; u <= u1 + 0.01; u += st) add(DARKST, box(u - 0.028, u + 0.028, lv(u) - 0.1, lv(u) + h + 0.02, v - 0.028, v + 0.028)); };
    const guardV = (v0, v1, u, y, n = 5, h = 1.05, st = 2.4) => { fence(u, v0, u, v1, y + h + 0.05); for (let k = 1; k <= n; k++) barV(v0, y + h * k / n, v1, y + h * k / n, u);
      for (let v = v0; v <= v1 + 0.01; v += st) add(DARKST, box(u - 0.028, u + 0.028, y - 0.1, y + h + 0.02, v - 0.028, v + 0.028)); };

    // ---- Huang terrace level (OFFICE 52 HEC_12, Archinect amphitheater photo, Hargreaves 04, Commons Huang 3/2023)
    const FL = -2, TE = 2.65, TS = 2.15, TN = u => 3.4 - 0.02 * (u - 40), EG = v => v <= 104 ? TE : TE + (v - 104) * 0.02535, RMP = v => TS + (v - 107) / 5.3 * (EG(112.3) - TS);
    const U0 = 50, U1 = 78, NT = 9, TW = (U1 - U0) / NT, TR = (TE - FL) / NT, NF = 6, RS = (TE - FL) / 30, SG = (U1 - U0) / NF, TD = 0.33, LAND = SG - 5 * TD;
    const CT = ['#e4d9bf', '#e4d9bf', '#e0d4b8', '#e8decb', '#dbcfb2'], WALKT = ['#cfc9bb', '#cfc9bb', '#c8c1b1', '#d6d0c2'], ST = ['#d9d4c7', '#d9d4c7', '#d2ccbe'];
    // north wall, its top walk in buff pavers, colonnade walk, promenade
    add(CAST, ub(15, 34, 57.7, 71.4, (u, v, hi) => hi ? TN(u) - 0.3 : BASE), ub(34, 78, 57.7, 62, (u, v, hi) => hi ? TN(u) - 0.3 : BASE));
    add(CT[0], flat(15, 34, 57.7, 71.4, u => TN(u) + 0.03), flat(34, 78, 57.7, 62, u => TN(u) + 0.03)); units(34, 78, 62, 69, 1.6, 0.8, u => TN(u), CT, 0.03, 0.8);
    guardU(34, 78, 68.7, u => TN(u)); // planted row behind it in stanford.js
    add(CAST, ub(15, 46, 101, 107, (u, v, hi) => hi ? TS - 0.3 : BASE), ub(46, 74.5, 101, 102, (u, v, hi) => hi ? TS - 0.3 : BASE)); add(WALKT[0], flat(15, 46, 101, 107, () => TS + 0.03), flat(46, 74.5, 101, 102, () => TS + 0.03));
    units(46, 74.5, 102, 107, 1.6, 0.8, () => TS, WALKT, 0.03, 0.8);
    slab(15, 59, 107, 107.9, TS); slab(15, 34, 97.9, 101, TS); slab(59, 74.5, 107, 112.3, 0, CAST, WALKT[0], (u, v) => RMP(v));
    slab(74.5, 76, 101, 107, 2.42, CAST, WALKT[0]); slab(74.5, 76, 107, 112.3, 0, CAST, WALKT[0], (u, v) => (RMP(v) + EG(v)) / 2);
    units(84, 97, 57.7, 104, 2.4, 2.4, () => TE, WALKT, 0.03); units(78, 84, 57.7, 79.2, 2.4, 2.4, () => TE, WALKT, 0.03); units(78, 84, 97.3, 104, 2.4, 2.4, () => TE, WALKT, 0.03);
    slab(76, 78, 101, 104, TE, CAST, WALKT[0]); slab(76, 97, 104, 112.3, 0, CAST, WALKT[0], (u, v) => EG(v));
    // the lawn at the top of the tiers (Commons Huang 5, satellite), a concrete edge round it
    add(CONC, box(78, 84, BASE, TE - 0.08, 79.2, 97.3), box(78, 84, TE - 0.08, TE + 0.14, 79.2, 79.5), box(78, 84, TE - 0.08, TE + 0.14, 97, 97.3)); add('#7da641', box(78, 84, TE - 0.08, TE + 0.04, 79.5, 97));
    // Huang's east garden: decomposed granite either side of the concrete walk to the bridge
    for (const [a, b, sk] of [[59.2, 80, '#cdb78f'], [80, 88, WALKT[0]], [88, 97, '#cdb78f']]) slab(a, b, 112.3, 139.5, 0, CAST, sk, (u, v) => EG(v));
    // the court floor: buff interlocking pavers ("light-toned tiles", Huang self-guided tour)
    units(30, 50, 69, 101, 0.8, 0.4, () => FL, CT, 0.016, 0.4);
    // grassy tiers (a seat-height concrete riser and cap, mown turf), running north-south; planted beds with trees south of the cross curb
    for (let k = 0; k < NT; k++) {
      const ua = U0 + k * TW, ub2 = Math.min(U1, ua + TW), y = FL + (k + 1) * TR;
      add(CONC, box(ua, U1, BASE, y - 0.1, 79.5, 101)); add(COPE, box(ua, ua + 0.62, y - 0.1, y + 0.02, 79.5, 101), box(ua + 0.62, ub2, y - 0.1, y + 0.02, 89.6, 90.2));
      const m = (ua + 0.62 + ub2) / 2;
      add('#7ba33f', flat(ua + 0.62, m, 79.5, 89.6, () => y - 0.01)); add('#86ad46', flat(m, ub2, 79.5, 89.6, () => y - 0.01));
      add(MULCH, flat(ua + 0.62, ub2, 90.2, 101, () => y - 0.01));
    }
    // the long stair: six flights of five risers with landings, between the tiers and the north beds
    const stairY = k => FL + k * 5 * RS;
    for (let k = 0; k < NF; k++) { const u0 = U0 + k * SG, y = stairY(k);
      add(ST[k % 3 === 2 ? 1 : 0], box(u0, u0 + LAND, BASE, y + 0.02, 74.5, 79.5));
      for (let r = 0; r < 5; r++) add(ST[0], box(u0 + LAND + r * TD, u0 + LAND + (r + 1) * TD, BASE, y + (r + 1) * RS + 0.02, 74.5, 79.5));
      const a = u0 + LAND - 0.3, b = u0 + LAND + 5 * TD + 0.3, ya = y, yb = y + 5 * RS, tv = [74.72, 77, 79.28];
      for (const v of tv) { barU(a, ya + 0.95, b, yb + 0.95, v, STEEL, 0.022); barU(a, ya + 0.55, b, yb + 0.55, v, STEEL, 0.016);
        add(DARKST, box(a - 0.03, a + 0.03, ya, ya + 0.97, v - 0.03, v + 0.03), box(b - 0.03, b + 0.03, yb, yb + 0.97, v - 0.03, v + 0.03)); }
      // the bed behind this flight, stepping up with it: pale concrete walls, low planting
      const bedY = stairY(k + 1) + 0.25; add(CONC, box(u0, u0 + SG, BASE, bedY - 0.12, 69, 74.5)); add(COPE, box(u0, u0 + SG, bedY - 0.12, bedY + 0.02, 74.1, 74.5), box(u0, u0 + 0.28, bedY - 0.12, bedY + 0.02, 69, 74.1)); add('#62793f', flat(u0 + 0.28, u0 + SG, 69, 74.1, () => bedY - 0.02));
    }
    // north wall: cast panels with scored joints; three glazed bays (red-brown frames, white sunshades), piers, a louvred plant door
    const yT = u => TN(u);
    for (let u = 36; u < U1; u += 4.2) add('#a9a498', box(u - 0.012, u + 0.012, FL, yT(u) - 0.1, 69, 69.012));
    barU(30, FL + 3.15, 78, FL + 3.15, 69.006, '#a9a498', 0.012);
    for (const [a, b] of [[34.6, 38.2], [39.4, 43], [44.2, 47.8]]) {
      add(GLASS, box(a, b, FL, FL + 2.75, 69, 69.03));
      for (let u = a; u <= b + 0.01; u += (b - a) / 3) add(FRAME, box(u - 0.05, u + 0.05, FL, FL + 2.75, 69, 69.09));
      add(FRAME, box(a, b, FL + 2.7, FL + 2.8, 69, 69.09), box(a, b, FL + 2.1, FL + 2.17, 69, 69.08));
      add('#f3f1ea', box(a - 0.1, b + 0.1, FL + 2.84, FL + 2.92, 69, 69.55)); add(CAST, box(a - 1.2, a, FL, FL + 3.3, 69, 69.3));
    }
    add(CAST, box(47.8, 49, FL, FL + 3.3, 69, 69.3));
    // court side of Huang's base, under the arcade: the same grey with dark windows
    for (let u = 35; u < 49; u += 4.8) { add(GLASS, box(u, u + 3.4, FL + 0.6, FL + 3.2, 100.95, 101)); add(FRAME, box(u - 0.05, u + 3.45, FL + 3.2, FL + 3.28, 100.9, 101), box(u + 1.67, u + 1.73, FL + 0.6, FL + 3.2, 100.9, 101)); }
    // stone arcade along Huang's north side (Commons Huang 5, HEC_14): replaces the fabric-canopy piers; bar rails in the openings
    arcade(F, [72, 107.8], [40, 107.8], { depth: 5.8, h: 6.2, span: 5.3, spring: 3.1, pw: 1.15, wall: '#e6dcc6', trim: COPE, roof: '#e8dfca', rise: 0.05, y: TS });
    for (let k = 1; k <= 5; k++) barU(40, TS + 0.21 * k, 72, TS + 0.21 * k, 101.8); fence(40, 101.8, 72, 101.8, TS + 1.15);
    guardU(40, 72, 102.2, () => TS + 6.25, 4); // the terrace on the arcade roof (Commons Huang 5)
    for (let u = 40; u <= 72.01; u += 32 / 6) add(CAST, box(u - 0.7, u + 0.7, FL, TS + 0.05, 101, 102.4));
    // umbrella tables on the court (HEC_12, HEC_14)
    const ug = [], uc = []; for (const [u, v] of [[38.5, 74], [45, 73], [47.2, 80], [47, 92]]) umbrella(ug, uc, u, v, FL + 0.03, 1.45);
    add('#8d9295', ...ug); add('#f4f2ea', ...uc);
    flush();

    // ---- S Service Rd, the dock and the footbridge (Mapillary pixelpete, Dec 2024)
    const BN = EG(139.5), BS = 4.5, B0 = 81.6, B1 = 86.2, V0 = 139.3, V1 = 167.2, deck = v => BN + (BS - BN) * Math.min(1, Math.max(0, (v - V0) / (V1 - V0)));
    const trench = (u0, u1, v0, v1, top, fn) => add(TAN, ub(u0, u1, v0, v1, (u, v, hi) => hi ? (fn ? fn(v) : top) - 0.06 : -1.2));
    trench(59.5, 110, 139.3, 139.5, 0, EG);
    trench(60, 72, 155, 155.3, BS); trench(71.7, 72, 155, 167, BS); trench(72, 110, 167, 167.3, BS); trench(97, 110, 150, 150.3, 4); trench(97, 97.3, 150, 167, 4);
    add(CAST, ub(60, 71.7, 155.3, 167, (u, v, hi) => hi ? BS - 0.06 : BASE)); add('#62793f', flat(60, 71.7, 155.3, 167, () => BS + 0.01));
    units(60, 110, 167.3, 178.5, 1.2, 1.2, () => BS, ['#8b877f', '#938e85', '#807c75', '#9a9288', '#87827a', '#79756e'], 0.02, 0.6); // the bridge lands on Kresge Plaza's grey-brown cobble pavers (Mapillary; sunken-courts.js lays the rest)
    slab(97, 110, 126, 139.3, 0, CAST, '#cdb78f', (u, v) => EG(v)); add(CAST, ub(97.3, 110, 150.3, 167, (u, v, hi) => hi ? 3.94 : BASE)); add('#62793f', flat(97.3, 110, 150.3, 167, () => 4.01));
    // wall tops: thin rail with a chain-link look over the road; form joints, wall lamps, service doors; the dock's concrete apron
    guardU(59.5, B0, 139.4, () => BN, 4); guardU(B1, 110, 139.4, () => BN, 4); guardU(60, 72, 155.1, () => BS, 4); guardV(155, 167, 71.85, BS, 4); guardU(72, B0, 167.15, () => BS, 4); guardU(B1, 110, 167.15, () => BS, 4); guardU(97, 110, 150.15, () => 4, 4); guardV(150, 167, 97.15, 4, 4);
    for (let u = 62; u < 110; u += 5.1) add('#9c8c72', box(u - 0.015, u + 0.015, -0.9, 3.4, 139.5, 139.515));
    for (let u = 74; u < 110; u += 5.1) if (u < 81 || u > 87) add('#9c8c72', box(u - 0.015, u + 0.015, -0.9, 4.4, 166.985, 167));
    for (const [a, b] of [[74.5, 76.3], [77.2, 79], [89, 90.8], [92, 93.8]]) { add('#a79777', box(a, b, -0.9, 1.5, 166.94, 167)); add('#847660', box(a - 0.06, b + 0.06, 1.5, 1.62, 166.92, 167)); }
    for (const [u, v0] of [[66, 139.5], [75, 139.5], [93, 139.5], [103, 139.5]]) add('#f3efdf', box(u - 0.28, u + 0.28, 2.25, 2.4, v0, v0 + 0.12));
    add('#2a2c30', box(75.2, 77.4, -0.9, 2.2, 161.8, 164.5)); add('#c9a542', box(75.8, 76.4, 0.9, 1.3, 161.76, 161.8));
    for (const u of [73.8, 74.6, 78.2, 79]) add('#e3dfd2', cyl(u, 160.6, 0.07, 0.07, -0.9, 0.05, 6));
    add('#b3aea2', box(72, 97, -1.2, -0.87, 153.5, 167));
    // the road fills the cut wall to wall (Mapillary): asphalt over the painted ground and its curbs, yellow and red curb paint along the north wall
    const RL = u => u < 72 ? 0.15 - (u - 60) * 0.0875 : u < 97 ? -0.9 : -0.9 + (u - 97) * 0.092, ASPH = '#56575b';
    for (const [a, b, c] of [[60, 72, 155], [72, 97, 153.5], [97, 110, 150]]) add(ASPH, flat(a, b, 139.5, c, u => RL(u) + 0.04));
    for (const [a, b, c] of [[60, 70, '#c9a53c'], [70, 92, '#c9a53c'], [92, 110, '#a8392c']]) add(c, ub(a, b, 139.5, 139.72, (u, v, hi) => RL(u) + (hi ? 0.2 : -0.1)));
    // the bridge: steel plate-girder sides with stiffeners and a top rail, open grating deck, braced steel framing beneath, no pier
    const GR = '#7f8c86', GRD = '#5f6b66', BEAM = '#2d3236';
    for (const [a, b, o] of [[B0, B0 + 0.1, -1], [B1 - 0.1, B1, 1]]) {
      add(GR, ub(a, b, V0, V1, (u, v, hi) => deck(v) + (hi ? 1.15 : -0.85)));
      add(GRD, ub(a - 0.1, b + 0.1, V0, V1, (u, v, hi) => deck(v) + (hi ? -0.85 : -0.97)), ub(a - 0.04, b + 0.04, V0, V1, (u, v, hi) => deck(v) + (hi ? 1.22 : 1.15)));
      for (let v = V0 + 0.15; v < V1; v += 2.87) { const y = deck(v); add(GRD, box(o < 0 ? a - 0.1 : b, o < 0 ? a : b + 0.1, y - 0.85, y + 1.15, v - 0.06, v + 0.06), box(o < 0 ? b : a - 0.1, o < 0 ? b + 0.1 : a, y - 0.2, y + 1.15, v - 0.06, v + 0.06)); }
    }
    add('#17191c', ub(B0 + 0.1, B1 - 0.1, V0, V1, (u, v, hi) => deck(v) + (hi ? -0.12 : -0.2)));
    for (let u = B0 + 0.1; u < B1 - 0.14; u += 0.12) add('#6a6f73', flat(u + 0.015, u + 0.105, V0, V1, (p, q) => deck(q) + 0.02)); // fine open grating
    for (let v = V0 + 0.15; v < V1; v += 2.87) add(GRD, flat(B0 + 0.1, B1 - 0.1, v - 0.03, v + 0.03, (p, q) => deck(q) + 0.11)); // splice plates
    fence(B0, V0, B0, V1, BS + 1.2); fence(B1, V0, B1, V1, BS + 1.2);
    for (let v = V0 + 0.15; v < V1; v += 2.87) { const y = deck(v); add(BEAM, box(B0 + 0.12, B1 - 0.12, y - 0.72, y - 0.22, v - 0.09, v + 0.09));
      if (v + 2.87 < V1) { const dv = 2.87, w = B1 - B0, len = Math.hypot(w, dv), a = Math.atan2(dv, w); for (const s of [1, -1]) add(BEAM, new THREE.BoxGeometry(len, 0.12, 0.1).rotateY(s * a).translate((B0 + B1) / 2, y - 0.5, v + dv / 2)); } }
    add(BEAM, ub(B0 + 0.5, B0 + 0.7, V0, V1, (u, v, hi) => deck(v) + (hi ? -0.22 : -0.75)), ub(B1 - 0.7, B1 - 0.5, V0, V1, (u, v, hi) => deck(v) + (hi ? -0.22 : -0.75)));
    // trailing plants over the north wall (Mapillary): a jagged grey-green curtain, hung from the rail
    const drapeA = [], drapeB = []; let seed = 3; const tri3 = (x0, x1, xm, y0, y1, z) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([x0, y0, z, x1, y0, z, xm, y1, z], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); return g; };
    for (const [a, b] of [[60, B0 - 0.5], [B1 + 0.5, 109]]) { add('#66765a', ub(a, b, 139.5, 139.58, (u, v, hi) => BN + (hi ? 0.02 : -0.9)));
      for (let u = a - 0.2; u < b - 0.3; u += 0.17) { seed = (seed * 137 + 11) % 997; const r = seed / 997, len = 0.35 + 1.5 * r * r + 1.1 * Math.sin(u * 0.53) ** 2 * Math.abs(Math.sin(u * 0.17)), w = 0.3 + 0.28 * r; (seed % 2 ? drapeA : drapeB).push(tri3(Math.max(a, u), Math.min(b, u + w), u + w * (0.3 + 0.4 * r), BN - 0.8, BN - 0.8 - len, 139.585 + 0.012 * (seed % 3))); } }
    add('#6f7f5c', ...drapeA); add('#5a6b4c', ...drapeB);
    flush();
  }
  function clarkStairs() {
    const b = byId.get('w158630340'); if (!b) return;
    begin('clarkStairs');
    // two flights per stair (ground -> 5.3 -> 10.6) on the courtyard side, at both arms of the horseshoe
    const g = b.g, ch = chunk(-368, -449), F = { ...W0, ch, g }, RED = '#b8442f', o = ccw(b.rings[0]), bo = offsetRing(o, 2.8, 1), es = [];
    for (let i = 0; i < o.length; i++) { const a = o[i], c = o[(i + 1) % o.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]); if (L < 60 && (a[1] + c[1]) / 2 >= -494 && L > 9) es.push(i); }
    for (const i of [es[0], es[es.length - 1]]) {
      if (i == null) continue;
      const A = bo[i], Bq = bo[(i + 1) % o.length], L = Math.hypot(Bq[0] - A[0], Bq[1] - A[1]), t = [(Bq[0] - A[0]) / L, (Bq[1] - A[1]) / L], m = [(A[0] + Bq[0]) / 2, (A[1] + Bq[1]) / 2];
      const M = new THREE.Matrix4().makeBasis(new V3(t[0], 0, t[1]), new V3(0, 1, 0), new V3(-t[1], 0, t[0])).setPosition(m[0], g, m[1]), gs = [], rail = [];
      for (const [x0, y0, dir] of [[-4.5, 0, 1], [4.5, 5.3, -1]]) {
        const run = 8.0, n = 16;
        for (let k = 0; k < n; k++) { const x = x0 + dir * run * k / n, y = y0 + 5.3 * (k + 1) / n; gs.push(box(Math.min(x, x + dir * 0.5), Math.max(x, x + dir * 0.5), y - 0.06, y, -2.6, -1.2)); }
        const xa = x0, xb = x0 + dir * run, sl = (y0 + 5.3 + 0.2 - y0) / run;
        const ang = Math.atan(5.3 / run) * dir;
        for (const z of [-2.65, -1.15]) { const L2 = run * Math.hypot(1, sl); gs.push(new THREE.BoxGeometry(L2, 0.35, 0.08).rotateZ(ang).translate((xa + xb) / 2, y0 + 2.65, z));
          rail.push(new THREE.BoxGeometry(L2, 0.05, 0.05).rotateZ(ang).translate((xa + xb) / 2, y0 + 2.65 + 1.0, z)); }
      }
      gs.push(box(-5.6, -4.0, 5.1, 5.3, -2.7, -1.1), box(4.0, 5.6, 5.1, 5.3, -2.7, -1.1), box(-5.6, -5.4, 0, 5.3, -2.7, -2.5), box(5.4, 5.6, 0, 10.6, -2.7, -2.5));
      putAll(F, at(gs, M), RED); putAll(F, at(rail, M), '#d9dde0');
    }
  }

  // Braun Music Center (Marquis Associates, 1984): a long two-storey stucco bar under tile, which Lasuen Mall runs
  // straight through (Wikipedia; Commons StanfordBraunMusicCenter.jpg). OSM maps it as one footprint whose middle
  // courtyard the mall crosses, so the generic extrusion walled the mall off. Here the footprint is cut either side of
  // that courtyard; over the two passages the upper floor bridges across on a soffit, and on the White Plaza (north)
  // side the entry is a taller flat-topped block with one big glazed arch over the open portal and round columns.
  // Generic research style and LiDAR height, same as the default extrusion, so nothing else about it changes.
  function braun() {
    const b = byId.get('r12460152'); if (!b) return;
    begin('braun');
    const R = ctx.STYLES?.get(b.id), Ld = ctx.LIDAR?.[b.id];
    const H = Ld && Ld.n_pts > 15 ? (Ld.roof === 'pitched' ? Math.max(Ld.h_eave, 3) : Ld.h_median) : R?.height_m ?? b.h;
    const S = ctx.mergeResearch(ctx.defaultStyle(b), R);
    // frame on the passage courtyard: u along the bar (ESE), v across it (+v = south, toward the Row)
    const F = frame(64.5, 400.2, -8.27, b.g), Fm = frame(64.5, 400.2, 171.73, b.g), HW = 3.5, Y0 = 4.2;
    const outer = b.rings[0], inP = r => r.some(p => { const u = (p[0] - 64.5) * F.c + (p[1] - 400.2) * F.s; return Math.abs(u) < HW + 0.5; });
    const holesW = b.rings.slice(1).filter(r => !inP(r) && (r[0][0] - 64.5) * F.c + (r[0][1] - 400.2) * F.s < 0);
    const holesE = b.rings.slice(1).filter(r => !inP(r) && (r[0][0] - 64.5) * F.c + (r[0][1] - 400.2) * F.s > 0);
    addBuilding([clipU(F, outer, -HW), ...holesW], H, S, { idx: b.idx, ground: b.g, base: b.g - 1.5 }); // the baked roof spans both passages
    addBuilding([clipU(Fm, outer, -HW), ...holesE], H, S, { ground: b.g, base: b.g - 1.5, roof: 'none' });
    // south passage (the Row side): the upper floor carries on over it
    const vS0 = 6.3, vS1 = 15.0, vN0 = -10.3, vN1 = -6.2;
    block(F, -HW, HW, vS0, vS1, H, S, 'none', Y0);
    // north entry (White Plaza side): taller flat block, one big arched window, open portal under it
    const EH = H + 2.2, ew = HW + 1.4;
    block(F, -ew, ew, vN0, vN1, EH, { ...S, roofShape: 'flat', win: { type: 'arched', w: 5.4, h: Math.min(4.8, EH - Y0 - 1.2), sp: 9, sill: 0.5 }, floorH: EH - Y0, ground: 'same', arcade: null }, 'flat', Y0);
    // soffits (both passages) and portal columns with collision
    putAll(F, [box(-HW, HW, Y0 - 0.25, Y0, vS0, vS1), box(-ew, ew, Y0 - 0.35, Y0, vN0, vN1)], S.wall ?? '#e3d0aa');
    putAll(F, [-HW + 0.4, HW - 0.4].flatMap(u => [cyl(u, vN0 + 0.45, 0.38, 0.38, 0, Y0 - 0.3, 12), cyl(u, vN0 + 0.45, 0.48, 0.48, Y0 - 0.55, Y0 - 0.3, 12)]), '#e8dcc2');
    for (const u of [-HW + 0.4, HW - 0.4]) post(F, u, vN0 + 0.45, 0.4);
  }

  // ---------------------------------------------------------------- Coupa Café, Green Library (coupa agent)
  // OSM w232805662, the 2010 Stanley Saitowitz kiosk between the East Wing and Meyer Green. Stanford Daily
  // 2026-01-26 photos (Cayden Gu, Iris Hwang): a charcoal steel box under a thin flat roof that oversails the south
  // counter side with a gently waved edge, pale soffit on dark ribs and slim posts; a long counter with a glass
  // pastry case, menu boards and half-raised silver roll shutters; a white end panel; mulched planters of low
  // shrubs in front; slate-topped bistro tables with grey metal chairs on plain concrete under eucalyptus.
  function coupaGreen() {
    begin('coupa');
    const F = frame(285.2, 132.3, 15, heightAt(285.2, 132.3)), L = 5.2, W = 2.9, H = 3.1;
    const STEEL = '#3b3f43', DARK = '#26282b', LIGHT = '#e6e3da';
    // ---- the box
    put(F, box(-L, L, 0, H, -W, W), [DARK, STEEL, 0, H]); solid(F, -L, L, -W, W);
    put(F, box(-L - 0.05, L + 0.05, 0, 0.18, -W - 0.05, W + 0.05), '#55595d'); // kick plate
    const gs = [], sil = [], glass = [], warm = [], white = [], blk = [];
    // south counter: steel base, counter top, glass case, the lit opening, half-raised shutters (two bays)
    for (const [u0, u1] of [[-4.8, -1.7], [-1.5, 1.6]]) {
      gs.push(box(u0, u1, 0.2, 0.95, W, W + 0.08), box(u0 - 0.05, u1 + 0.05, 0.95, 1.03, W, W + 0.45));
      glass.push(box(u0 + 0.1, u1 - 0.1, 1.03, 1.42, W + 0.05, W + 0.4));
      warm.push(box(u0, u1, 1.03, 2.2, W - 0.01, W + 0.005));
      blk.push(box(u0 + 0.25, u1 - 0.25, 1.55, 2.15, W + 0.006, W + 0.02)); // menu boards inside
      sil.push(box(u0, u1, 2.2, 2.95, W, W + 0.07));
      for (const y of [2.38, 2.56, 2.74]) gs.push(box(u0, u1, y, y + 0.025, W + 0.07, W + 0.085));
    }
    white.push(box(1.85, L - 0.1, 0.2, 2.95, W, W + 0.04));
    blk.push(box(3.0, 4.6, 1.55, 2.4, W + 0.04, W + 0.06)); // framed class poster
    // west end: pick-up window with a shutter
    warm.push(box(-L - 0.005, -L + 0.01, 1.05, 2.2, -1.6, 1.6)); sil.push(box(-L - 0.07, -L, 2.2, 2.95, -1.6, 1.6));
    gs.push(box(-L - 0.4, -L, 0.95, 1.03, -1.7, 1.7));
    const pastry = [];
    for (let u = -4.5; u < 1.4; u += 0.42) if (u < -1.85 || u > -1.35) pastry.push(box(u, u + 0.26, 1.1, 1.22, W + 0.12, W + 0.3));
    putAll(F, pastry, '#d9a24e');
    putAll(F, gs, '#6c7276'); putAll(F, sil, ['#aeb3b6', '#d6d9da', 2.2, 2.95]); putAll(F, glass, '#bfd3d8');
    putAll(F, warm, '#8a6644'); putAll(F, white, LIGHT); putAll(F, blk, '#1f2124');
    // ---- the roof: flat slab, straight north edge, waved south edge sweeping out over the counter
    const RY = 3.45, n = 14, U0 = -6.6, U1 = 6.4, vs = u => 4.9 + 0.55 * Math.cos((u + 1.0) * 0.42), vn = -3.5;
    const top = [], bot = [], fas = [], P = (u, v, y) => [u, y, v];
    for (let i = 0; i < n; i++) {
      const a = U0 + (U1 - U0) * i / n, b = U0 + (U1 - U0) * (i + 1) / n;
      top.push(...quadT(P(a, vn, RY), P(a, vs(a), RY), P(b, vs(b), RY), P(b, vn, RY)));
      bot.push(...quadT(P(a, vn, RY - 0.16), P(b, vn, RY - 0.16), P(b, vs(b), RY - 0.16), P(a, vs(a), RY - 0.16)));
      fas.push(...quadT(P(a, vs(a), RY - 0.16), P(b, vs(b), RY - 0.16), P(b, vs(b), RY), P(a, vs(a), RY)));
      fas.push(...quadT(P(b, vn, RY - 0.16), P(a, vn, RY - 0.16), P(a, vn, RY), P(b, vn, RY)));
    }
    for (const u of [U0, U1]) fas.push(...quadT(P(u, vn, RY - 0.16), P(u, vs(u), RY - 0.16), P(u, vs(u), RY), P(u, vn, RY)));
    put(F, triGeo(top, 1), '#55595c'); put(F, triGeo(bot, -1), LIGHT); put(F, triGeo(fas), DARK);
    const rib = [];
    for (let u = U0 + 0.5; u < U1; u += 1.6) rib.push(box(u - 0.05, u + 0.05, RY - 0.34, RY - 0.16, W, vs(u) - 0.1));
    rib.push(box(U0 + 0.2, U1 - 0.2, RY - 0.34, RY - 0.16, vs(0) - 0.6, vs(0) - 0.5));
    for (const u of [-4.2, 3.6]) { const v = vs(u) - 0.7; rib.push(box(u - 0.07, u + 0.07, 0, RY - 0.16, v - 0.07, v + 0.07)); post(F, u, v, 0.12); }
    rib.push(box(-L, L, H, RY - 0.16, -W, W)); // roof upstand over the box
    putAll(F, rib, DARK);
    // ---- planters: low concrete curbs, mulch, clipped shrubs (gaps line up with the counter bays)
    const curb = [], mulch = [], shrub = [];
    const bed = (u0, u1, v0, v1) => {
      const y = Math.min(gy(F, u0, v0), gy(F, u1, v1));
      curb.push(box(u0, u1, y - 0.1, y + 0.22, v0, v1)); mulch.push(box(u0 + 0.12, u1 - 0.12, y + 0.22, y + 0.25, v0 + 0.12, v1 - 0.12)); solid(F, u0, u1, v0, v1);
      const k = Math.max(1, Math.round((u1 - u0) / 1.1)), kv = Math.max(1, Math.round((v1 - v0) / 1.2));
      for (let i = 0; i < k; i++) for (let j = 0; j < kv; j++) {
        const su = u0 + (u1 - u0) * (i + 0.5) / k, sv = v0 + (v1 - v0) * (j + 0.5) / kv, r = 0.45 + 0.12 * Math.sin(i * 2.3 + j);
        shrub.push(new THREE.IcosahedronGeometry(1, 0).scale(r * 1.15, r * 0.9, r * 1.1).rotateY(i + j).translate(su, y + 0.2 + r * 0.7, sv));
      }
    };
    bed(-7.4, -3.4, 6.2, 7.6); bed(-1.9, 3.2, 6.2, 7.6); bed(6.6, 9.2, -2.2, 3.4); bed(-9.8, -7.6, -2.5, 2.0);
    putAll(F, curb, '#cbc5b7'); putAll(F, mulch, '#6a4832'); putAll(F, shrub, ['#4c7a2c', '#9cc64a', 0.2, 1.4]);
    // ---- bistro tables and chairs, bins, the sandwich board
    const tb = [], tt = [], ch = [];
    const table = (u, v, rot) => {
      const y = gy(F, u, v);
      tt.push(cyl(u, v, 0.4, 0.4, y + 0.72, y + 0.76, 10)); tb.push(cyl(u, v, 0.035, 0.035, y, y + 0.72, 5), cyl(u, v, 0.28, 0.24, y, y + 0.04, 8)); post(F, u, v, 0.45);
      for (const k of [0, 1]) {
        const a = rot + k * Math.PI, cu = u + Math.cos(a) * 0.72, cv = v + Math.sin(a) * 0.72, M = local([cu, cv, y], [-Math.sin(a), Math.cos(a)]);
        ch.push(...[box(-0.21, 0.21, 0.44, 0.47, -0.2, 0.2), box(-0.2, 0.2, 0.62, 0.68, 0.19, 0.21), box(-0.2, 0.2, 0.8, 0.86, 0.19, 0.21),
          ...[[-0.19, -0.19], [0.19, -0.19], [-0.19, 0.19], [0.19, 0.19]].map(([a2, b2]) => box(a2 - 0.016, a2 + 0.016, 0, b2 > 0 ? 0.88 : 0.45, b2 - 0.016, b2 + 0.016))].map(g => g.applyMatrix4(M)));
      }
    };
    [[-8.6, 9.4, 0.3], [-5.6, 9.8, 1.4], [-2.6, 9.4, 0.8], [0.6, 9.9, 2.0], [3.8, 9.3, 0.4], [7.0, 9.6, 1.1], [9.8, 7.4, 0.6], [10.6, 4.4, 1.7], [10.2, 0.9, 0.2],
     [-11.4, 4.8, 1.2], [-11.8, 1.4, 0.5], [-10.6, 7.6, 2.4], [5.0, 6.4, 0.9]].forEach(([u, v, r]) => table(u, v, r));
    putAll(F, tb, '#5b6165'); putAll(F, tt, '#454b50'); putAll(F, ch, ['#7f878b', '#b2b8bb', 0, 0.9]);
    const bins = [];
    for (const [u, v] of [[-3.0, 6.9], [4.4, 7.2]]) { const y = gy(F, u, v); bins.push(box(u - 0.4, u + 0.4, y, y + 1.0, v - 0.35, v + 0.35), box(u - 0.45, u + 0.45, y + 1.0, y + 1.08, v - 0.4, v + 0.4)); solid(F, u - 0.4, u + 0.4, v - 0.35, v + 0.35); }
    putAll(F, bins, '#5c6164');
    // sandwich board: black panel on splayed legs with the stained-glass Coupa bean
    const sb = [], su = -1.1, sv = 5.4, sy = gy(F, su, sv);
    sb.push(box(su - 0.45, su + 0.45, sy + 0.35, sy + 1.45, sv - 0.03, sv + 0.03), box(su - 0.55, su - 0.45, sy, sy + 1.5, sv - 0.25, sv + 0.25), box(su + 0.45, su + 0.55, sy, sy + 1.5, sv - 0.25, sv + 0.25));
    putAll(F, sb, '#1d1f22');
    [['#d23a2e', -0.13, 1.25], ['#f2c230', 0.1, 1.27], ['#2f8f4e', -0.12, 1.06], ['#2b6cc4', 0.11, 1.07]].forEach(([c, du, y]) =>
      put(F, new THREE.CircleGeometry(0.12, 6).translate(su + du, sy + y, sv + 0.035), c));
  }

  // ---------------------------------------------------------------- Amulets (Alia Farid, 2024), the Meyer Green plinth
  // Plinth Project piece on the raised paved platform at the south edge of Meyer Green (OSM pedestrian area
  // w580337072), successor to Xu Zhen's "Hello". Stanford Daily 2024-10-14 (Paolo Reitz): two big glossy teal-green
  // lozenge "amulets" leaning on each other at their tips into a pointed arch, framing Hoover Tower and the East Wing
  // seen across the green. Each amulet is an elongated rounded hexagon: a lumpy bulging shell outside, hollow inside with
  // seven tube "eyes" (Stanford Report: "two large amulet forms ... each with seven apertures"), stitched seams, a raised rim.
  // No published dimensions found, so the size is an estimate: ~5.7 m above the plinth (range 5-6), ~8.6 m foot to foot.
  // Scale: "Hello" (listed 475 cm) stood here; in the Daily's June 2024 photo it gives ~106 px/m. The Daily's Oct 2024 photo of
  // Amulets, from nearly the same place, has the bench posts and the tower each ~1.08x larger, so ~115 px/m: apex to plinth
  // ~655 px, apparent span ~960 px. A rough shadow check on Esri z20 gives ~5.6 m above the lawn, a bit lower. Shell width/length
  // ~0.65 from the crane and ArtDaily photos. The arch runs with the plinth (lobes ~18 deg on Esri, partly hidden by the cedars):
  // the photos' mix of outer face and hollow comes from the camera standing south-west. Plinth: OSM w580337072.
  function amulets() {
    begin('amulets');
    const cx = 227.6, cz = 247.6, F = frame(cx, cz, 15, minH(cx, cz, 3.5)), TOP = 0.45, TEAL = ['#5d9179', '#a4cfb6', TOP, TOP + 6.8], INNER = ['#4f8570', '#7db299', TOP, TOP + 6.8];
    const Fa = F;
    // the platform: gravel top, stone edge, three steps down in the notch on the south side (OSM outline, Daily photos)
    const edge = '#cfc8ba', U0 = -8.4, U1 = 8, V0 = -3.9, V1 = 3.5, V2 = 5.9, N0 = -3.6, N1 = 2.9;
    putAll(F, [box(U0, U1, -1, TOP, V0, V1), box(U0, N0, -1, TOP, V1, V2), box(N1, U1, -1, TOP, V1, V2)], ['#bdb6a8', edge, -0.3, TOP]);
    put(F, box(-7.6, 7.2, TOP, TOP + 0.03, -3.1, 3.2), '#b4a892'); // gravel bed
    for (let k = 1; k <= 3; k++) { const t = TOP - k * 0.15, v = V1 + k * 0.72; put(F, box(N0, N1, -1, t, V1, v), k % 2 ? '#d6d0c2' : edge); }
    // an amulet: rounded hexagon outline in (s along the length, t across), bulge in w; mirror +1 east, -1 west
    const L = 7.1, Wd = 4.6, lean = 0.646, foot = L * Math.sin(lean), SA = Math.sin(lean), CA = Math.cos(lean);
    const hex = [[L / 2, -0.24 * Wd], [L / 2, 0.24 * Wd], [0.05, Wd / 2], [-L / 2, 0.24 * Wd], [-L / 2, -0.24 * Wd], [0.05, -Wd / 2]];
    const rOut = th => { // distance to the hexagon along th, its corners eased
      let best = 1e9; const dx = Math.cos(th), dy = Math.sin(th);
      for (let i = 0; i < 6; i++) { const a = hex[i], b = hex[(i + 1) % 6], ex = b[0] - a[0], ey = b[1] - a[1], den = dx * ey - dy * ex; if (Math.abs(den) < 1e-6) continue;
        const k = (a[0] * ey - a[1] * ex) / den, m = (a[0] * dy - a[1] * dx) / den; if (k > 0 && m >= -1e-6 && m <= 1 + 1e-6) best = Math.min(best, k); }
      return best * (0.93 + 0.07 * Math.abs(Math.cos(3 * th)) ** 0.5);
    };
    const eyes = [[0, 0], ...Array.from({ length: 6 }, (_, i) => { const a = i / 6 * Math.PI * 2 + Math.PI / 6; return [Math.cos(a) * L * 0.29, Math.sin(a) * Wd * 0.3]; })];
    const dimple = (s, t) => eyes.reduce((d, e) => d + Math.exp(-((s - e[0]) ** 2 + (t - e[1]) ** 2) / 0.6), 0);
    // fat pillow with folds running between the eyes (Daily, ArtDaily, crane photos)
    const hOut = (s, t, rho) => (1.15 + 0.28 * Math.cos(2.1 * s + 0.6) * Math.cos(1.9 * t)) * Math.pow(Math.max(0, 1 - rho ** 3.2), 0.62) - 0.55 * dimple(s, t) * (1 - rho ** 6);
    const hIn = rho => 0.62 * (1 - rho * rho);
    const RINGS = [0.14, 0.28, 0.42, 0.56, 0.7, 0.82, 0.92, 0.98, 1], NA = 48;
    // the east shell's tip rides over the west one's (rendering, Daily); the west foot sinks a little to make room
    const toW = (s, t, w, m) => [m * (foot - (s + L / 2) * SA + w * CA), TOP - (m < 0 ? 0.35 : 0.1) + (s + L / 2) * CA + w * SA, t - 0.15];
    const surface = (h, m, outward) => { // indexed so the shell shades smooth, as the glossy resin does
      const pos = [...toW(0, 0, h(0, 0, 0), m)], idx = [];
      for (const rho of RINGS) for (let a = 0; a < NA; a++) { const th = a / NA * Math.PI * 2, r = rOut(th) * rho, s = r * Math.cos(th), t = r * Math.sin(th); pos.push(...toW(s, t, h(s, t, rho), m)); }
      for (let a = 0; a < NA; a++) idx.push(0, 1 + a, 1 + (a + 1) % NA);
      for (let k = 0; k < RINGS.length - 1; k++) for (let a = 0; a < NA; a++) { const p = 1 + k * NA + a, q = 1 + k * NA + (a + 1) % NA, r = p + NA, u = q + NA; idx.push(p, r, u, p, u, q); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      const A = new V3(pos[0], pos[1], pos[2]), B = new V3(pos[3], pos[4], pos[5]), C = new V3(pos[6], pos[7], pos[8]);
      const n = B.sub(A).cross(C.sub(A)), want = new V3(m * CA * outward, SA * outward, 0);
      if (n.dot(want) < 0) for (let i = 0; i < idx.length; i += 3) { const z = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = z; }
      g.setIndex(idx); g.computeVertexNormals(); return g;
    };
    const eyeGeo = [], eyeDark = [], seams = [], rims = [];
    const Y = new V3(0, 1, 0);
    for (const m of [-1, 1]) {
      put(Fa, surface((s, t, rho) => hOut(s, t, rho), m, 1), TEAL); // the shell's outer face
      put(Fa, surface((s, t, rho) => hIn(rho), m, -1), INNER);      // the hollow, facing under the arch
      const nOut = new V3(m * CA, SA, 0); // toward +w
      const q = new THREE.Quaternion().setFromUnitVectors(Y, nOut);
      for (const [s, t] of eyes) {
        const rho = Math.hypot(s / (L / 2), t / (Wd / 2)) * 0.8;
        const c0 = new V3(...toW(s, t, hIn(rho), m)), c1 = new V3(...toW(s, t, hOut(s, t, rho) + 0.02, m));
        // the tube standing into the hollow, with a dark bore; a dark eye with a pale lip on the outer face
        const tube = new THREE.CylinderGeometry(0.33, 0.38, 0.75, 12, 1, true).applyQuaternion(q).translate(...c0.clone().addScaledVector(nOut, -0.3).toArray());
        eyeGeo.push(tube);
        eyeDark.push(new THREE.CircleGeometry(0.31, 12).rotateX(-Math.PI / 2).applyQuaternion(q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new V3(1, 0, 0), Math.PI))).translate(...c0.clone().addScaledVector(nOut, -0.55).toArray()));
        eyeDark.push(new THREE.CircleGeometry(0.31, 12).rotateX(-Math.PI / 2).applyQuaternion(q).translate(...c1.toArray()));
        rims.push(new THREE.TorusGeometry(0.33, 0.035, 3, 12).rotateX(Math.PI / 2).applyQuaternion(q).translate(...c1.toArray()));
      }
      // the raised rim round the outline, and stitched seams from the centre across the hollow
      const pts = []; for (let a = 0; a < NA; a++) { const th = a / NA * Math.PI * 2, r = rOut(th); pts.push(new V3(...toW(r * Math.cos(th), r * Math.sin(th), -0.03, m))); }
      rims.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), NA, 0.12, 4, true));
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * Math.PI * 2, A = new V3(...toW(0, 0, hIn(0) - 0.03, m)), r = rOut(a) * 0.96, Bp = new V3(...toW(r * Math.cos(a), r * Math.sin(a), hIn(0.96) - 0.03, m));
        seams.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([A, new V3(...toW(r * 0.5 * Math.cos(a), r * 0.5 * Math.sin(a), hIn(0.48) - 0.03, m)), Bp]), 3, 0.035, 3));
      }
    }
    putAll(Fa, eyeGeo, '#79b097'); putAll(Fa, eyeDark, '#254a3f'); putAll(Fa, rims, '#a9d3bb'); putAll(Fa, seams, '#2f5c4e');
    // low concrete posts and a top rail along the platform's north edge, overlooking the green
    const rail = [], railTop = [box(-8, 8, TOP + 0.86, TOP + 0.96, -4.42, -4.18)];
    for (let u = -8; u <= 8.01; u += 2.67) rail.push(box(u - 0.14, u + 0.14, -0.3, TOP + 0.86, -4.44, -4.16));
    addSeg(...F.P(-8, -4.3), ...F.P(8, -4.3), 0.15);
    putAll(F, rail, '#bdb6a6'); putAll(F, railTop, '#b5a488');
    post(Fa, -foot, -0.15, 1.1); post(Fa, foot, -0.15, 1.1);
  }

  // ---------------------------------------------------------------- CoDa, Hewlett, Packard: shared bits
  // A wall face whose top slopes from ya (at a) to yb (at b); v counts from the frame's ground.
  function faceT(F, a, b, y0, ya, yb, col, fx = null) {
    const A = F.P(...a), Bp = F.P(...b), L = Math.hypot(Bp[0] - A[0], Bp[1] - A[1]); if (L < 0.01) return;
    const n = [(Bp[1] - A[1]) / L, 0, -(Bp[0] - A[0]) / L], c = col3(col), Y = y => F.g + y;
    if (!fx) { tri(F.ch, [[[A[0], Y(y0), A[1]]], [[Bp[0], Y(y0), Bp[1]]], [[Bp[0], Y(yb), Bp[1]]], [[A[0], Y(y0), A[1]]], [[Bp[0], Y(yb), Bp[1]]], [[A[0], Y(ya), A[1]]]], n, c); count(2); return; }
    const sp = fx.F[3], k = Math.max(0, Math.floor((L - 1) / sp)), o = (L - k * sp) / 2;
    const e = k >= 1 ? fx : { ...fx, F: [0, 0, 0, sp], D: [fx.D[0] === 1 ? 0 : fx.D[0], fx.D[1]] };
    tri(F.ch, [[[A[0], Y(y0), A[1]], [-o, y0]], [[Bp[0], Y(y0), Bp[1]], [L - o, y0]], [[Bp[0], Y(yb), Bp[1]], [L - o, yb]],
      [[A[0], Y(y0), A[1]], [-o, y0]], [[Bp[0], Y(yb), Bp[1]], [L - o, yb]], [[A[0], Y(ya), A[1]], [-o, ya]]], n, c, [0, 0, Math.max(ya, yb), k * sp], e);
    count(2);
  }
  // A lid over a frame polygon with height hf(u, v) at each corner.
  function slopedLid(F, poly, hf, col) {
    const ts = THREE.ShapeUtils.triangulateShape(poly.map(p => new THREE.Vector2(p[0], p[1])), []);
    put(F, triGeo(ts.map(t => t.map(i => [poly[i][0], hf(...poly[i]), poly[i][1]])), 1), col);
  }
  // A beam between two frame points [u, y, v]; nrm is the face normal it lies flat against (perpendicular to it).
  const beam = (a, b, w, th, nrm) => {
    const d = new V3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = d.length(); d.multiplyScalar(1 / L);
    const z = new V3(...nrm).normalize(), y = new V3().crossVectors(z, d).normalize();
    return new THREE.BoxGeometry(L, w, th).applyMatrix4(new THREE.Matrix4().makeBasis(d, y, z).setPosition((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2));
  };
  // Triangles for a convex polygon [[u, y, v], ...], wound so the normal agrees with `out`.
  const fanOut = (pts, out) => {
    const e1 = new V3(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1], pts[1][2] - pts[0][2]), e2 = new V3(pts[2][0] - pts[0][0], pts[2][1] - pts[0][1], pts[2][2] - pts[0][2]);
    const flip = new V3().crossVectors(e1, e2).dot(new V3(...out)) < 0, ts = [];
    for (let i = 1; i < pts.length - 1; i++) ts.push(flip ? [pts[0], pts[i + 1], pts[i]] : [pts[0], pts[i], pts[i + 1]]);
    return ts;
  };
  // Flat panel joints on a world ring: vertical strips at bay boundaries, horizontal courses.
  function joints(ch, ring, g, y0, y1, sp, hs, col, out = 0.03) {
    const o = ccw(ring), c = col3(col), oo = offsetRing(o, out, 1);
    for (let y = y0 + hs; y < y1 - 0.3; y += hs) { ctx.walls(ch, oo, 1, g + y, g + y + 0.07, g, c); count(o.length * 2); }
    for (let i = 0; i < o.length; i++) {
      const a = o[i], b = o[(i + 1) % o.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 2) continue;
      const t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], nn = [t[1], 0, -t[0]], k = Math.max(0, Math.floor((L - 1) / sp)), off = (L - k * sp) / 2;
      for (let j = 0; j <= k; j++) {
        const s = off + j * sp; if (s < 0.3 || s > L - 0.3) continue;
        const p = d => [a[0] + t[0] * (s + d) + nn[0] * out, a[1] + t[1] * (s + d) + nn[2] * out], p0 = p(-0.035), p1 = p(0.035);
        tri(ch, [[[p0[0], g + y0, p0[1]]], [[p1[0], g + y0, p1[1]]], [[p1[0], g + y1, p1[1]]], [[p0[0], g + y0, p0[1]]], [[p1[0], g + y1, p1[1]]], [[p0[0], g + y1, p0[1]]]], nn, c); count(2);
      }
    }
  }
  // A facade overlay on world edge a -> b of a ccw ring, `out` metres proud.
  const overlay = (ch, g, a, b, y0, y1, col, fx, out = 0.07) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = [(b[1] - a[1]) / L, -(b[0] - a[0]) / L];
    face({ ...W0, ch, g }, [a[0] + n[0] * out, a[1] + n[1] * out], [b[0] + n[0] * out, b[1] + n[1] * out], y0, y1, col, fx, 0); };

  // ---------------------------------------------------------------- Computing and Data Science (CoDa, LMN 2025)
  // Photos: e-architect (Bruce Damonte set), Commons "Fathom, 2025 ... Computing and Data Science Building 01". Two
  // wings joined by the glass Hive. West: a five-storey stadium-plan wing of dark glass behind dense tan terracotta
  // fins, under a black metal crown band. East, on Lomita Mall: a buff bar with tall punched windows, a central glazed
  // slot and a deep-eaved red tile hip; its ends and courtyard face are dark glass between buff piers. The red
  // binary-code stair reads through the Hive's glass, over a brick court with white umbrellas.
  // Frame: u north along the bar, v east. Footprint from OSM; heights from photos (the 2020 LiDAR predates it).
  function coda() {
    const b = byId.get('w1434557267'); if (!b) return;
    begin('coda');
    const F = frame(-140, -280, -75.4, b.g), g = b.g, BUFF = '#ddcca9', TILE = '#b4573a', INK = '#2a3038';
    const C = ctx.CODA, FL = C ? C.FL : 0, R0 = 15.2, cv = -22.3, N = 14, HD = 21.4, st = [];
    for (let i = 0; i <= N; i++) { const a = Math.PI / 2 + i / N * Math.PI; st.push([-2.7 + Math.cos(a) * R0, cv + Math.sin(a) * R0]); }
    for (let i = 0; i <= N; i++) { const a = -Math.PI / 2 + i / N * Math.PI; st.push([25.3 + Math.cos(a) * R0, cv + Math.sin(a) * R0]); }
    const ring = st.map(p => F.P(...p)), o = ccw(ring), crown = offsetRing(o, 1.05, 1), lip = offsetRing(o, 1.12, 1);
    addBuilding([ring], HD, style({ wall: '#27303a', roof: '#7d8186', trim: '#1d232a', glass: '#2c4766', win: { type: 'curtain_wall', w: 1.5, h: 3.6, sp: 2.2, sill: 0 }, floorH: 4.25, ground: 'same', base: null, cornice: null }), { ground: g, roof: 'none' }); // sp < the 3.4 m arc edges, or they'd get no glass
    ctx.cap(F.ch, [o], g + HD - 0.1, col3('#7d8186')); count(o.length);
    ctx.walls(F.ch, crown, 1, g + HD - 0.4, g + HD + 2.6, g, col3('#3b434d')); count(o.length * 2);
    const sof = []; for (let i = 0; i < o.length; i++) { const j = (i + 1) % o.length, y = g + HD - 0.38; sof.push(...quadT([o[i][0], y, o[i][1]], [o[j][0], y, o[j][1]], [lip[j][0], y, lip[j][1]], [lip[i][0], y, lip[i][1]])); }
    put({ ...W0, ch: F.ch }, triGeo(sof, -1), '#2b3036');
    // terracotta fins, close-spaced, from the top of the glazed ground floor to the crown
    const fins = [];
    for (let i = 0; i < st.length; i++) {
      const a = st[i], c = st[(i + 1) % st.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]); if (L < 0.5) continue;
      const t = [(c[0] - a[0]) / L, (c[1] - a[1]) / L], m = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2], ctr = [clamp(m[0], -2.7, 25.3), cv];
      let n = [t[1], -t[0]]; if ((m[0] - ctr[0]) * n[0] + (m[1] - ctr[1]) * n[1] < 0) n = [-n[0], -n[1]];
      const k = Math.max(1, Math.round(L / 1.45)), ang = -Math.atan2(t[1], t[0]);
      for (let j = 0; j < k; j++) {
        const s = (j + 0.5) * L / k, p = [a[0] + t[0] * s + n[0] * 0.5, a[1] + t[1] * s + n[1] * 0.5];
        if (p[0] > -0.8 && p[0] < 14.6 && p[1] > -8) continue; // the Hive joins here
        // over the sunken court they reach a storey lower: from the south path they start at about eye height (Damonte, Commons)
        const yb = C && i < N && Math.PI / 2 + (i + 0.5) / N * Math.PI < C.A1 ? 1 : 4.5;
        fins.push(new THREE.BoxGeometry(0.3, HD - 0.4 - yb, 0.85).rotateY(ang).translate(p[0], yb + (HD - 0.4 - yb) / 2, p[1]));
      }
    }
    putAll(F, fins, ['#a07e5a', '#cdae88', 1, HD]);
    putAll(F, st.map(p => box(p[0] - 0.09, p[0] + 0.09, FL, HD - 0.4, p[1] - 0.09, p[1] + 0.09)), '#1d232a'); // a mullion on every facet joint
    if (C) { // the south lobe's basement storey, glazed down to the brick, on heavy black columns (LMN basement plan)
      const FB = FX({ type: 'curtain_wall', w: 1.5, h: 3.4, sp: 2.2, fh: 4.25, glass: '#2c4766', trim: '#1d232a' }), col = [];
      for (let i = 0; i < N; i++) if (Math.PI / 2 + (i + 0.5) / N * Math.PI < C.A1) { face(F, st[i], st[i + 1], FL, 0.12, '#27303a', FB, FL); if (i % 3 === 1) { const p = st[i], a = Math.PI / 2 + i / N * Math.PI, x = p[0] + Math.cos(a) * 0.4, y = p[1] + Math.sin(a) * 0.4; col.push(box(x - 0.38, x + 0.38, FL, 1, y - 0.38, y + 0.38)); } }
      putAll(F, col, '#1d232a');
    }
    // the bar: one deep-eaved hip over all of it, narrower glazed end blocks set under the eave
    const HB = 19.6, SB = (x = {}) => style({ wall: BUFF, roof: TILE, trim: '#eee5d2', glass: '#2e3a4a', win: { type: 'punched', w: 1.25, h: 2.7, sp: 2.3, sill: 0.7 }, floorH: 3.9, ground: 'same', base: { h: 0.7, col: '#cdbb98' }, cornice: null, ...x });
    const SG = SB({ win: { type: 'curtain_wall', w: 1.5, h: 3.4, sp: 3.0, sill: 0 }, glass: '#334457', trim: INK, base: null });
    block(F, -26.4, 26.1, 3.2, 29.0, HB, SB(), 'none');
    block(F, -36.2, -26.4, 6.8, 25.2, HB, SG, 'none');
    block(F, 26.1, 36.4, 8.9, 25.6, HB, SG, 'none');
    hip(F, -36.2, 36.4, 3.2, 29, HB - 0.1, 5.2, TILE, 1.6);
    ctx.walls(F.ch, offsetRing(ccw(F.R(-36.2, 36.4, 3.2, 29)), 1.6, 1), 1, g + HB - 0.5, g + HB - 0.1, g, col3('#5b4637')); count(8);
    const FG = FX({ type: 'curtain_wall', w: 1.5, h: 3.4, sp: 3.0, fh: 3.9, glass: '#334457', trim: INK });
    face(F, [-26.4, 3.08], [-0.2, 3.08], 0.1, HB, BUFF, FG, FL);    // courtyard face, south of the Hive (floors counted from the sunken brick)
    // the storey below it, well proud of the walls' footings or the glass loses to them (separateCoplanar), and the south block's the same
    face(F, [-26.55, 2.88], [-0.2, 2.88], FL, 0.12, BUFF, FG, FL);
    face(F, [-26.55, 6.6], [-26.55, 2.88], FL, 0.12, BUFF, FG, FL); face(F, [-34, 6.6], [-26.55, 6.6], FL, 0.12, BUFF, FG, FL);
    face(F, [13.8, 3.08], [26.1, 3.08], 0.1, HB, BUFF, FG, 0);     // and north of it
    face(F, [3.3, 29.09], [-3.3, 29.09], 0.1, HB, BUFF, FX({ type: 'curtain_wall', w: 1.5, h: 3.4, sp: 2.2, fh: 3.9, glass: '#364a5e', trim: '#3a4048' }), 0); // Lomita entrance slot
    const pier = [], row = (a, c, n, sp = 3.0, w = 0.7, d = 0.8, lo = 0) => {
      const L = Math.hypot(c[0] - a[0], c[1] - a[1]), t = [(c[0] - a[0]) / L, (c[1] - a[1]) / L], k = Math.max(0, Math.floor((L - 1) / sp)), off = (L - k * sp) / 2, ang = -Math.atan2(t[1], t[0]);
      for (let j = 0; j <= k; j++) { const s = off + j * sp; pier.push(new THREE.BoxGeometry(w, HB - lo, d).rotateY(ang).translate(a[0] + t[0] * s + n[0] * d / 2, (HB + lo) / 2, a[1] + t[1] * s + n[1] * d / 2)); }
    };
    row([-36.2, 6.8], [-36.2, 25.2], [-1, 0]); row([-36.2, 6.8], [-26.4, 6.8], [0, -1], 3.0, 0.7, 0.8, FL); row([-36.2, 25.2], [-26.4, 25.2], [0, 1]);
    row([36.4, 8.9], [36.4, 25.6], [1, 0]); row([26.1, 8.9], [36.4, 8.9], [0, -1]); row([26.1, 25.6], [36.4, 25.6], [0, 1]);
    row([-26.4, 3.08], [-0.2, 3.08], [0, -1], 3.0, 0.7, 0.8, FL); row([13.8, 3.08], [26.1, 3.08], [0, -1]);
    for (const u of [-26.4, 26.1]) for (const v of [3.2, 29]) pier.push(box(u - 0.2, u + 0.2, u < 0 && v < 4 ? FL : 0, HB, v - 0.2, v + 0.2)); // corner pilasters
    putAll(F, pier, ['#cdbc9a', '#e3d4b4', 0, HB]);
    // the Hive: glass both ways, the red stair crossing behind it floor by floor
    const HH = 21.0, FH = FX({ type: 'curtain_wall', w: 1.5, h: 3.6, sp: 2.4, fh: 4.25, glass: '#3d5670', trim: INK });
    face(F, [-0.2, 3.2], [-0.2, -7.1], Math.min(FL, -1), HH, INK, FH, Math.min(FL, 0));
    face(F, [13.8, -7.1], [13.8, 3.2], -1, HH, INK, FH, 0);
    put(F, box(-0.2, 13.8, HH - 0.3, HH, -7.1, 3.2), '#3a4048');
    const red = [];
    for (const [u, nu, f0] of [[-0.27, -1, C ? -1 : 0], [13.87, 1, 0]]) for (let f = f0; f < 4; f++) { // south side: one more run, down to the brick
      const y0 = 0.6 + f * 4.25, y1 = y0 + 4.25, nrm = [nu, 0, 0];
      red.push(beam([u, y0, -5.8], [u, y1, 1.9], 0.55, 0.05, nrm), beam([u, y0, 1.9], [u, y1, -5.8], 0.55, 0.05, nrm), beam([u, y1, -6.3], [u, y1, 2.4], 0.3, 0.05, nrm));
    }
    putAll(F, red, '#c32a2e');
    // the sunken south court. Plan from LMN's Level 1 and basement drawings and Esri imagery; finishes from Damonte's photos
    // (N79 dusk court, N70 from the south path, e-architect 11 and 12): herringbone-toned brick, one long stair from the west,
    // concrete-walled planted tiers round the lobe, a planted wedge under the long ramp, black picket guard on the ramp.
    if (C) {
      const { Y, A0, A1, V0, V1, SD, ST = C.ST, nat, uw, uc: ax, uB, uE, e, e0, pol, yEdge, yWall, arc, aTop } = C;
      const CONC = '#d6ccb4', COPE = '#e8e0cc', SOIL = '#6f5b46', DARK = '#2b2f33', APRON = '#c9bda3', rails = [];
      const poly = (pts, y, col, holes = []) => { const fy = typeof y === 'function' ? y : () => y, all = [...pts, ...holes.flat()], V = p => new THREE.Vector2(p[0], p[1]);
        const idx = THREE.ShapeUtils.triangulateShape(pts.map(V), holes.map(h => h.map(V))); put(F, triGeo(idx.map(t => t.map(i => [all[i][0], fy(all[i][0], all[i][1]), all[i][1]])), 1), col); };
      const dense = (R, s) => R.flatMap((p, i) => { const q = R[(i + 1) % R.length], n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / s)); return Array.from({ length: n }, (_, k) => [p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n]); });
      const strip = (ts, a, ya, b, yb, c, yc, d, yd) => ts.push(...quadT([a[0], ya, a[1]], [b[0], yb, b[1]], [c[0], yc, c[1]], [d[0], yd, d[1]]));
      const rib = (a, ya, b, yb, t = 0.022) => strip(rails, a, ya - t, b, yb - t, b, yb + t, a, ya + t); // an upright ribbon: no top face for feet to climb
      const guard = (P, h = 1.08, pick = 0.42, post = 2.4) => { for (let i = 0; i + 1 < P.length; i++) { const [a, ya] = P[i], [b, yb] = P[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        rib(a, ya + h, b, yb + h, 0.03); rib(a, ya + 0.12, b, yb + 0.12); addSeg(...F.P(...a), ...F.P(...b), 0.1, g + Math.max(ya, yb) + h + 0.05);
        for (let s = 0; s < L; s += pick) { const t = s / L, p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], y = ya + (yb - ya) * t, w = Math.abs(s % post) < pick ? 0.035 : 0.011, dx = (b[0] - a[0]) / L * w, dy = (b[1] - a[1]) / L * w; strip(rails, [p[0] - dx, p[1] - dy], y, [p[0] + dx, p[1] + dy], y, [p[0] + dx, p[1] + dy], y + h, [p[0] - dx, p[1] - dy], y + h); } } };
      // everything in the lowered zone that isn't the pit: planting beds at the old ground level, so the lawn outside meets them
      const [u0, u1, v0, v1] = C.r, gnd = (u, v) => nat(u, v) + 0.05;
      poly(dense([[u0, v0], [u1, v0], [u1, v1], [u0, v1]], 4), gnd, '#77614a', [dense(C.HOLE, 4)]);
      poly(C.BRICK, FL, '#a65a43');
      // the planted tiers: soil, a concrete wall behind each, coped
      const T = arc(a => a, A0, A1, 0.07), soil = [], cope = [];
      for (let k = 0; k + 1 < T.length; k++) { const a = T[k], c = T[k + 1];
        // beside the stair the tiers step down with it, or they stack into one tall wall at its foot
        const lv = (y, A, p) => A < aTop ? Math.min(y, C.stairY(p[1]) + 0.35) : y;
        for (let i = 1; i <= 3; i++) { const p0 = pol(a, e(a, i - 1)), p1 = pol(c, e(c, i - 1)), q0 = pol(a, e(a, i)), q1 = pol(c, e(c, i)), t0 = lv(Y[i], a, p0) + 0.12, t1 = lv(Y[i], c, p1) + 0.12, b = Math.min(lv(Y[i - 1], a, p0), lv(Y[i - 1], c, p1));
          if (e(a, i) - e(a, i - 1) > 0.03 || e(c, i) - e(c, i - 1) > 0.03) strip(soil, p0, lv(Y[i], a, p0), p1, lv(Y[i], c, p1), q1, lv(Y[i], c, q1), q0, lv(Y[i], a, q0));
          if (Math.max(t0, t1) - b > 0.2) { faceT(F, p1, p0, b, t1, t0, CONC);
            strip(cope, p0, t0, p1, t1, pol(c, e(c, i - 1) + 0.25), t1, pol(a, e(a, i - 1) + 0.25), t0); } }
        if (c > aTop) { const o0 = pol(a, e(a, 3)), o1 = pol(c, e(c, 3)); faceT(F, o1, o0, Y[3], nat(...o1) + 0.12, nat(...o0) + 0.12, CONC); } }
      put(F, triGeo(soil, 1), SOIL); put(F, triGeo(cope, 1), COPE);
      { const rr = [15, e0(A1), e(A1, 1), e(A1, 2), e(A1, 3)]; for (let i = 0; i < 4; i++) { const a = pol(A1, rr[i]), c = pol(A1, rr[i + 1]); faceT(F, a, c, Y[i], nat(...a) + 0.12, nat(...c) + 0.12, CONC); } } // where the pit stops, on the lobe's west side
      // the stair: three flights, two landings, cheek walls, rails down both sides and the middle
      const RS = (ST - FL) / 28, TD = 0.33, LAND = (V1 - V0 - 28 * TD) / 2, prof = [[V0, ST]], tread = [], rise = [];
      for (let r = 0, v = V0, y = ST; r < 28; r++) { const nv = v + TD, ny = y - RS, end = r === 8 || r === 18 ? nv + LAND : nv;
        const n0 = ax(v) + SD, s0 = ax(v) - SD, n1 = ax(end) + SD, s1 = ax(end) - SD; strip(tread, [n0, v], y, [n1, end], y, [s1, end], y, [s0, v], y);
        face(F, [n1, end], [s1, end], ny, y, CONC); v = end; y = ny; if (r === 8 || r === 18 || r === 27) { prof.push([nv, y + RS], [end, y]); } }
      put(F, triGeo(tread, 1), COPE);
      for (const off of [SD + 0.3, -SD]) { const s = [], w = 0.3; for (let i = 0; i + 1 < prof.length; i++) { const [a, ya] = prof[i], [c, yc] = prof[i + 1], A = [ax(a) + off, a], B = [ax(c) + off, c], A2 = [ax(a) + off - w, a], B2 = [ax(c) + off - w, c], ta = ya + 0.35, tc = yc + 0.35;
          faceT(F, A, B, FL, ta, tc, CONC); faceT(F, B2, A2, FL, tc, ta, CONC); strip(s, A, ta, B, tc, B2, tc, A2, ta);
          for (const m of off > 0 ? [off - 0.15] : [off - (-0.15), 0.15 - 0.15]) { const P = [ax(a) + m, a], Q = [ax(c) + m, c]; rib(P, ya + 1.25, Q, yc + 1.25, 0.028); rib(P, ya + 0.85, Q, yc + 0.85); rib(P, ya, P, ya + 1.25, 0.03); } }
        put(F, triGeo(s, 1), COPE); }
      // the wedge under the ramp, and the ramp's retaining wall
      const WV = [V0, -27, V1, -10, 6.75], wed = [];
      for (let i = 0; i + 1 < WV.length; i++) { const a = WV[i], c = WV[i + 1]; strip(wed, [uE(a), a], yEdge(a), [uE(c), c], yEdge(c), [uw(c), c], yWall(c), [uw(a), a], yWall(a)); }
      put(F, triGeo(wed, 1), SOIL);
      for (const [a, c] of [[V1, -10], [-10, 6.75]]) { const A = [uB(a), a], Q = [uB(c), c]; face(F, A, Q, FL, FL + 0.55, CONC); poly([A, Q, [uB(c) - 0.3, c], [uB(a) - 0.3, a]], FL + 0.55, COPE); }
      const RW = []; for (let v = V0; v < 6.8; v += 6) RW.push(v); RW.push(6.8);
      const rY = v => nat(uw(v), v) - 0.03, RG = [];
      for (let i = 0; i + 1 < RW.length; i++) { const a = RW[i], c = RW[i + 1]; faceT(F, [uw(a), a], [uw(c), c], FL, rY(a), rY(c), CONC); }
      for (const v of RW) RG.push([[uw(v) - 0.06, v], rY(v)]);
      guard(RG);
      // the long ramp and the apron at its west end, poured concrete on the old ground level; a seat-height wall along its south side
      const AP = [[uw(6.8) - 3, 6.8], [uw(-44.7) - 3, -44.7], [ax(-44.7) + SD, -44.7], [ax(V0) + SD, V0], [ax(V0) - SD, V0], [uw(V0), V0], [uw(6.8), 6.8]];
      poly(dense(AP, 6), (u, v) => v <= V0 + 0.01 && v > V0 - 4 && Math.abs(u - ax(v)) < SD + 0.5 ? ST + (nat(u, v) - 0.03 - ST) * (V0 - v) / 4 : nat(u, v) - 0.03, APRON);
      const SW = []; for (let v = -30; v < 6.8; v += 6) SW.push(v); SW.push(6.8); const sw = [];
      for (let i = 0; i + 1 < SW.length; i++) { const a = SW[i], c = SW[i + 1], ua = uw(a) - 3, uc2 = uw(c) - 3, ya = nat(ua, a) + 0.5, yc = nat(uc2, c) + 0.5; faceT(F, [ua, a], [uc2, c], ya - 0.8, ya, yc, CONC); faceT(F, [uc2 - 0.32, c], [ua - 0.32, a], yc - 0.8, yc, ya, CONC); strip(sw, [ua, a], ya, [uc2, c], yc, [uc2 - 0.32, c], yc, [ua - 0.32, a], ya); }
      put(F, triGeo(sw, 1), COPE);
      guard(arc(a => { const p = pol(a, e(a, 3) + 0.14); return [p, nat(...p) + 0.12]; }, aTop, A1, 0.14));
      // the island bed by the Hive, and a long timber bench against the first tier
      const IS = Array.from({ length: 10 }, (_, i) => [-6 + 2.4 * Math.cos(i * 0.628), -2 + 2.4 * Math.sin(i * 0.628)]);
      poly(IS, FL + 0.42, SOIL); IS.forEach((p, i) => face(F, p, IS[(i + 1) % 10], FL, FL + 0.5, CONC));
      put(F, box(-19.5, -19, FL, FL + 0.45, -26, -23), '#9a7650');
      // the Level 1 balcony along the bar, over the brick
      put(F, box(-26.2, -0.4, -0.14, 0.1, 1.7, 3.04), '#b9ad93');
      guard([[[-26.2, 1.74], 0.1], [[-0.4, 1.74], 0.1]]);
      put(F, triGeo(rails), DARK);
      // nine tables under off-white umbrellas (N79)
      const ug = [], uc = [];
      for (const [u, v] of [[-13, -9], [-17, -9], [-21, -9], [-10.5, -4.5], [-14.5, -4.5], [-18.5, -4.5], [-11, 0], [-15, 0], [-19, 0]]) umbrella(ug, uc, u, v, FL, 1.35);
      putAll(F, ug, '#3a3d40'); putAll(F, uc, '#f1ece2');
    }
    // cafe tables with red umbrellas on the north plaza
    const ng = [], nc = [];
    for (const [u, v] of [[43.5, -32], [44.5, -25], [45, -18], [44.5, -11], [43.5, -4]]) umbrella(ng, nc, u, v, gy(F, u, v), 1.35);
    putAll(F, ng, '#d8d2c6'); putAll(F, nc, ['#a3332a', '#c9493d', 1.8, 3]);
  }

  // ---------------------------------------------------------------- Hewlett Teaching Center and Packard EE
  // Photos: Commons "William R. Hewlett Teaching Center.jpg", "Stanford Hewlett Teaching Center.jpg", "Stanford University
  // EE Building .jpg", "Stanford Packard Electrical Engineering.jpg". LiDAR for the massing. Frame: the SEQ grid.
  // Hewlett: grey metal panels; the curved north-west wall leans outward over a glazed ground floor, with a curved
  // entrance canopy, a stone-grid stair tower to the south-west and a low tan east wing. LiDAR: ~11 m rising to ~14.5.
  // Packard: a pale panel-clad core (~15 m) with two sloped glass clerestories (~18 m) inside a low limestone and tile
  // ring (~9.5 m); the east front on the plaza is a big glass atrium whose roof slopes up to the core.
  function hewlettPackard() {
    begin('hewlettPackard');
    const hb = byId.get('w232841892'), pb = byId.get('w232841933');
    const LOWGL = FX({ type: 'curtain_wall', w: 1.5, h: 3, sp: 2.2, fh: 4.2, glass: '#4a6274', trim: '#7d858b' });
    if (hb) {
      const F = frame(-360, -170, 14.6, hb.g), g = hb.g, MET = '#c4c9cc', JOINT = '#949ba3', main = clipU(F, hb.rings[0], 124.85), o = ccw(main);
      addBuilding([main], 11, style({ wall: MET, roof: '#a7acaf', trim: '#8f969c', glass: '#4f6577', win: { type: 'none', w: 1, h: 1, sp: 3.2, sill: 1 }, floorH: 4.2, base: { h: 0.5, col: '#77797a' }, cornice: null }), { ground: g, roof: 'none' });
      lowRoof(F.ch, main, g + 11, 7.5, 3.2, '#a3a9ad', 0.5, '#b7bdc1');
      joints(F.ch, main, g, 4, 11, 3.2, 1.75, JOINT);
      for (let i = 0; i < o.length; i++) { const a = o[i], c = o[(i + 1) % o.length]; if (Math.hypot(c[0] - a[0], c[1] - a[1]) > 4) overlay(F.ch, g, a, c, 0.1, 3.9, MET, LOWGL); }
      const ew = [[124.8, -45.8], [143.6, -46], [143.8, -30.1], [137.2, -29.8], [137.3, -21.6], [124.8, -21.5]].map(p => F.P(...p));
      addBuilding([ew], 7.2, style({ wall: '#c9c1b3', roof: '#a9a59e', trim: '#8f969c', glass: '#4f6577', win: { type: 'ribbon', w: 2.4, h: 1.5, sp: 3.4, sill: 1.0 }, floorH: 3.6, ground: 'glass', roofShape: 'flat', base: { h: 0.5, col: '#77797a' }, cornice: null }), { ground: g, roof: 'flat' });
      joints(F.ch, ew, g, 3.6, 7.2, 3.4, 1.8, '#a49d90');
      // the leaning hull of the north-west curve, with skewed slot windows and panel lines
      const arc = [[90, -32.1], [91.7, -41.4], [96.2, -49.7], [102.8, -56.4], [111.1, -60.8]], C = [115, -42], Y0 = 4, Y1 = 11, LEAN = 2.0;
      const nrm = p => { const d = Math.hypot(p[0] - C[0], p[1] - C[1]); return [(p[0] - C[0]) / d, (p[1] - C[1]) / d]; };
      const skin = (p, t, e = 0.08) => { const n = nrm(p), k = e + LEAN * t; return [p[0] + n[0] * k, Y0 + (Y1 - Y0) * t, p[1] + n[1] * k]; };
      const hull = [], line = [], slot = [], lid = [];
      for (let i = 0; i < arc.length - 1; i++) {
        const a = arc[i], c = arc[i + 1], m = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2], nm = nrm(m), out = [nm[0], 0.2, nm[1]];
        hull.push(...fanOut([skin(a, 0), skin(c, 0), skin(c, 1), skin(a, 1)], out));
        for (const t of [0.22, 0.47, 0.72]) line.push(...fanOut([skin(a, t, 0.11), skin(c, t, 0.11), skin(c, t + 0.012, 0.11), skin(a, t + 0.012, 0.11)], out));
        const w = 0.6 / Math.hypot(c[0] - a[0], c[1] - a[1]), lerp = s => [a[0] + (c[0] - a[0]) * s, a[1] + (c[1] - a[1]) * s], s0 = lerp(0.5 - w), s1 = lerp(0.5 + w);
        slot.push(...fanOut([skin(s0, 0.2, 0.13), skin(s1, 0.2, 0.13), skin(s1, 0.86, 0.13), skin(s0, 0.86, 0.13)], out));
        const top = (p, k) => { const n = nrm(p); return [p[0] + n[0] * k, 10.96, p[1] + n[1] * k]; };
        lid.push(...fanOut([top(a, 0), top(c, 0), top(c, LEAN + 0.08), top(a, LEAN + 0.08)], [0, 1, 0]));
      }
      put(F, triGeo(hull), ['#a9b0b5', '#d6dadc', Y0, Y1]); put(F, triGeo(line), JOINT); put(F, triGeo(slot), '#55718a'); put(F, triGeo(lid), '#a3a9ad');
      // the entrance canopy, with its dark lettering band
      const can = [], let_ = [];
      for (const [a, c] of [[[111.1, -60.8], [120.5, -62.5]], [[120.5, -62.5], [124.9, -62]]]) {
        const L = Math.hypot(c[0] - a[0], c[1] - a[1]), t = [(c[0] - a[0]) / L, (c[1] - a[1]) / L], m = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2], ang = -Math.atan2(t[1], t[0]);
        let n = [t[1], -t[0]]; if ((m[0] - C[0]) * n[0] + (m[1] - C[1]) * n[1] < 0) n = [-n[0], -n[1]];
        can.push(new THREE.BoxGeometry(L + 0.3, 0.55, 2.6).rotateY(ang).translate(m[0] + n[0] * 1.3, 3.95, m[1] + n[1] * 1.3));
        if (L > 8) [...'WILLIAM R. HEWLETT TEACHING CENTER'].forEach((ltr, i, all) => { if (ltr === ' ') return; const s = (i - (all.length - 1) / 2) * 0.26; let_.push(new THREE.BoxGeometry(0.12, 0.2, 0.03).rotateY(ang).translate(m[0] + t[0] * s + n[0] * 2.62, 3.95, m[1] + t[1] * s + n[1] * 2.62)); });
      }
      putAll(F, can, '#d5d9db'); putAll(F, let_, '#59626b');
      // the stone-grid stair tower
      block(F, 92, 96.3, -27.9, -24.1, 15, style({ wall: '#d8ccb5', roof: '#c9c0ae', trim: '#bfb29a', glass: '#4f6577', win: { type: 'none', w: 1, h: 1, sp: 3, sill: 1 }, floorH: 4, base: { h: 0.6, col: '#77797a' }, cornice: null, roofShape: 'flat' }), 'flat');
      joints(F.ch, F.R(92, 96.3, -27.9, -24.1), g, 0, 15, 1.2, 1.2, '#b5a88f');
    }
    if (pb) {
      const F = frame(-360, -170, 14.6, pb.g), g = pb.g, PAN = '#dfe2e0', low = clipU(F, pb.rings[0], 52.6);
      addBuilding([low], 9.4, style({ wall: '#e2dbc9', roof: '#b4573a', trim: '#4b4f53', glass: '#53667a', win: { type: 'punched', w: 2.0, h: 1.8, sp: 3.1, sill: 1.0 }, floorH: 4.4, base: { h: 0.6, col: '#cbc2ae' }, cornice: null }), { ground: g, roof: 'none' });
      lowRoof(F.ch, low, g + 9.4, 4.6, 1.7, '#b4573a', 0.3);
      block(F, 8, 53.2, -64, -27, 15.2, style({ wall: PAN, roof: '#b9bdbd', trim: '#8c959b', glass: '#4b6074', win: { type: 'punched', w: 1.9, h: 2.1, sp: 3.4, sill: 1.0 }, floorH: 4.3, ground: 'glass', base: null, cornice: null, roofShape: 'flat' }), 'flat');
      joints(F.ch, F.R(8, 53.2, -64, -27), g, 0, 15.2, 1.7, 1.45, '#b3b9bb');
      // two sloped glass clerestories along the core's roof
      const y0 = 15.2, y1 = 18.4, yl = 16.1, FM = FX({ type: 'curtain_wall', w: 1.5, h: 2.6, sp: 2.0, fh: 3.2, glass: '#5d7a92', trim: '#9aa3a8' });
      for (const [vh, vl] of [[-60, -55], [-31, -36]]) {
        if (vh < vl) face(F, [18, vh], [50, vh], y0, y1, PAN, FM, y0); else face(F, [50, vh], [18, vh], y0, y1, PAN, FM, y0);
        put(F, triGeo(quadT([18, y1, vh], [50, y1, vh], [50, yl, vl], [18, yl, vl]), 1), ['#6f8ca3', '#9db4c4', y0, y1]);
        for (const [u, nu] of [[18, -1], [50, 1]]) put(F, triGeo(fanOut([[u, y0, vh], [u, y1, vh], [u, yl, vl], [u, y0, vl]], [nu, 0, 0])), PAN);
      }
      // the east atrium: all glass, its roof sloping up to the core, on grey mullions and ribs
      const A = [[53.2, -49.1], [68.2, -42.5], [64.4, -22.6], [52.6, -22.6], [52.6, -27], [53.2, -27]], hA = u => 16.8 - (u - 53.2) * 0.36;
      const FA = FX({ type: 'curtain_wall', w: 1.5, h: 3.8, sp: 3.0, fh: 4.4, glass: '#5a7891', trim: '#aab3b8' });
      for (let i = 0; i < 3; i++) faceT(F, A[i], A[i + 1], -1, hA(A[i][0]), hA(A[i + 1][0]), '#aab3b8', FA);
      slopedLid(F, A, u => hA(u), ['#6d8ba3', '#9fb5c5', 11, 17]);
      const ue = v => v < -42.5 ? 53.2 + (v + 49.1) / 6.6 * 15 : 68.2 - (v + 42.5) / 19.9 * 3.8, rib = [];
      for (const v of [-45, -40, -35, -30, -25]) rib.push(beam([52.8, hA(52.8) + 0.1, v], [ue(v) - 0.2, hA(ue(v) - 0.2) + 0.1, v], 0.25, 0.25, [0.36, 1, 0]));
      putAll(F, rib, '#9aa3a8');
      // the plaza's edges (stanford.js HP_PLAZA; Street View 2011, Commons March 2012 18): the coped planter wall against the lawn,
      // the lower wall round the dirt grove, and the row of black bollards in the gap between them
      if (ctx.HPX) { const wall = (A, h, t, col) => { for (let i = 0; i + 1 < A.length; i++) { const a = ctx.HPX(...A[i]), c = ctx.HPX(...A[i + 1]), W = WF(...a), L = Math.hypot(c[0] - a[0], c[1] - a[1]), nx = (c[1] - a[1]) / L * t, nz = -(c[0] - a[0]) / L * t, ya = heightAt(...a), yc = heightAt(...c), a2 = [a[0] + nx, a[1] + nz], c2 = [c[0] + nx, c[1] + nz];
            faceT(W, c, a, Math.min(ya, yc) - 0.3, yc + h, ya + h, col); faceT(W, a2, c2, Math.min(ya, yc) - 0.3, ya + h, yc + h, col);
            put(W, triGeo(quadT([a[0], ya + h, a[1]], [c[0], yc + h, c[1]], [c2[0], yc + h, c2[1]], [a2[0], ya + h, a2[1]]), 1), '#d9cfba'); } };
        wall([[150, 612], [392, 668]], 0.72, 0.45, '#b3a283');
        wall([[452, 690], [500, 800], [560, 855], [700, 765], [1075, 835]], 0.45, 0.3, '#c2b8a2');
        const bol = []; for (let i = 0; i < 5; i++) { const [x, z] = ctx.HPX(399 + i * 11.5, 640); bol.push(cyl(x, z, 0.1, 0.09, heightAt(x, z), heightAt(x, z) + 0.95, 6)); post(W0, x, z, 0.14); }
        put(WF(...ctx.HPX(420, 640)), merge(bol), '#26282a'); }
      // the entrance canopy on the core's east face, with its name band
      put(F, box(53.2, 54.8, 3.4, 3.8, -60, -52), '#d0d4d6'); putAll(F, [...'DAVID PACKARD ELECTRICAL ENGINEERING'].flatMap((l, i, all) => { const v = -56 + (i - (all.length - 1) / 2) * 0.21; return l === ' ' ? [] : [box(54.8, 54.84, 3.5, 3.7, v - 0.05, v + 0.05)]; }), '#59626b');
      // trabeated arcade stepping south into Via Pueblo / the quad
      const parts = [];
      for (let i = 0; i <= 14; i++) { const u = -5 + i * 4.6; parts.push(box(u - 0.4, u + 0.4, 0, 4.2, -21.6, -20.8)); post(F, u, -21.2, 0.45); }
      parts.push(box(-5.5, 60, 4.2, 4.9, -22.2, -20.4));
      putAll(F, parts, '#d3bf98');
    }
  }

  const builders = [greenLibrary, greenEast, oldUnion, clockTower, tresidder, bookstore, fountains, tannerIsland, termanPark, memAud, traitel, cubberley, gseRaikes, gseBarnum, gseCourt, engQuad, engNeighbours, bingHall, cantor, rodin, sequence, oyYo, clark, encina, meyerGreen,
    function knightCenterB() { knightCenter({ THREE, ctx, heightAt, frame, begin, count, put, face, FX, box, cyl, triGeo, quadT, merge }); },
    lathrop, littlefield, lawSchool, afdc, floMo, wilbur, govCorner, mirrielees, stern, roble, windhover, DORMS.lagunitaCourt, DORMS.toyon, DORMS.branner, DORMS.casperQuad, DORMS.crothers, row, patios, seqWest, huangRotundaDetail, engQuadGround, function sunkenCourtsB() { sunkenCourts({ THREE, ctx, heightAt, addSeg, frame, begin, put, putAll, box, cyl, triGeo, post, arcade }); }, function greenEarthB() { greenEarth({ addSeg, frame, begin, putAll, box, triGeo, byId }); }, clarkStairs, braun, coupaGreen, amulets, coda, hewlettPackard, function pngGardenB() { pngGarden({ THREE, ctx, heightAt, addSeg, frame, gy, begin, put, putAll, triGeo, quadT, post }); }, function ovalHedgesB() { ovalHedges({ THREE, frame, heightAt, begin, put }); }, function arrillagaGymsB() { arrillagaGyms({ THREE, byId, heightAt, addBuilding, addSeg, frame, begin, put, putAll, triGeo, quadT, box, cyl, local, style, post, solid }); },
    ...santaTeresa({ THREE, ctx, heightAt, frame, gy, begin, put, putAll, box, cyl, merge, face, FX, style, block, hip, solid, post, triGeo, quadT, addSeg, count })];
  for (const f of builders) { try { f(); } catch (e) { console.error('campus landmark failed', f.name, e); } }
  globalThis.campusStats = { tris: Math.round(tris), ...stats }; // hand geometry only (addBuilding walls/roofs not counted)
  return { solids: [], update: worldEdge(ctx) }; // world-edge.js: the land past the map, built on the first frame
}
