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
  'w232805703', 'w232667860', 'w232805728', 'w182436545'];
import { fountainParts } from './fountains.js';
import FOUNTAINS from './fountain-presets.js';
const OFF = typeof location !== 'undefined' && /[?&]nocampus\b/.test(location.search); // ?nocampus: A/B benchmarking
export const replaces = OFF ? [] : [
  'w232805680', 'w232805660', // Green Library: Bing Wing, East Wing
  'w232805662', // Coupa Café kiosk at Green Library (coupaGreen)
  'w30775809', 'w26252222', 'w232805686', 'w232805683', // Old Union, Tresidder, Bookstore, Clock Tower pergola
  'w232805722', 'w232805663', 'w232805684', // Memorial Auditorium, Cubberley (now GSE's ANKO building), Barnum (mapped with additions since demolished)
  'w81794792', 'w81794794', 'w232841885', 'w232841933', 'w81794793', // Huang, Spilker, Gates, Packard, Y2E2
  'w1434557267', 'w232841892', // CoDa, Hewlett Teaching Center
  'w205182889', 'r12236339', 'w158630340', // Bing Concert Hall, Cantor Arts Center, Clark Center
  'w232841906', 'w232841915', 'w232841954', // Encina Hall west, centre, east
  // second wave
  'w232805685', 'w232805717', 'w232805735', 'w333374283', 'r3126352', // Lathrop, Littlefield, Law, Arrillaga Dining, FloMo
  'w343020505', 'w343020506', 'w343020507', 'w182440069', 'w30775908', 'w182440070', 'w30775913', 'w182440071', 'w31711622', // Wilbur houses + dining
  'r22862', 'w232805733', 'w518906031', // Stern, Roble, Windhover
  'w518906030', 'w917710378', 'w1040629368', 'w1040231570', 'w1040629369', 'w1040629366', 'w1040629365', 'w1040377400', 'w1040629367', 'w1040629370', // Lagunita Court
  'w307364465', 'w86355804', // Shriram, Allen
  'r12460152', // Braun Music Center (Lasuen Mall passes through it; braun() below)
  ...ROW_IDS,
];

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
  function put(F, geo, col) {
    let g = geo.index ? geo.toNonIndexed() : geo;
    if (!g.attributes.normal) g.computeVertexNormals();
    g.applyMatrix4(F.M);
    const p = g.attributes.position.array, n = g.attributes.normal.array;
    const grad = Array.isArray(col), c0 = col3(grad ? col[0] : col), c1 = grad ? col3(col[1]) : c0;
    for (let i = 0; i < p.length; i += 3) {
      let c = c0;
      if (grad) { const t = Math.min(1, Math.max(0, (p[i + 1] - F.g - col[2]) / (col[3] - col[2]))); c = [0, 1, 2].map(k => c0[k] + (c1[k] - c0[k]) * t); }
      tri(F.ch, [[[p[i], p[i + 1], p[i + 2]]]], [n[i], n[i + 1], n[i + 2]], c);
    }
    count(p.length / 9);
  }
  // Boxes and cylinders in frame coordinates (u, y, v).
  const box = (u0, u1, y0, y1, v0, v1) => new THREE.BoxGeometry(u1 - u0, y1 - y0, v1 - v0).translate((u0 + u1) / 2, (y0 + y1) / 2, (v0 + v1) / 2);
  const cyl = (u, v, r0, r1, y0, y1, seg = 10, open = false) => new THREE.CylinderGeometry(r1, r0, y1 - y0, seg, 1, open).translate(u, (y0 + y1) / 2, v);
  const merge = gs => ctx.mergeGeometries(gs.map(g => (g.index ? g.toNonIndexed() : g)).map(g => { for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); return g; }));
  const putAll = (F, gs, col) => { if (gs.length) put(F, merge(gs), col); };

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
  function arcade(F, a, b, { depth = 3.2, h = 4.6, span = 3.6, spring = 2.6, pw = 0.7, wall = '#e6d5ae', trim = null, roof = '#b4573a', rise = 1.0, collide = true, y = 0 } = {}) {
    const t = [b[0] - a[0], b[1] - a[1]], L = Math.hypot(...t), n = Math.max(1, Math.round(L / span)), sp = L / n;
    const tz = t[1] / L, tx = t[0] / L, out = [-tz, tx];
    const front = [a[0] + out[0] * depth, a[1] + out[1] * depth], M = local([front[0], front[1], y], t);
    const gs = [], r = Math.min((sp - pw) / 2, h - spring - 0.3), seg = 8;
    for (let i = 0; i < n; i++) {
      const x0 = i * sp + pw / 2, x1 = (i + 1) * sp - pw / 2, w = x1 - x0, sh = new THREE.Shape();
      sh.moveTo(x0, h); sh.lineTo(x0, spring);
      for (let k = 1; k < seg; k++) { const th = Math.PI - k / seg * Math.PI; sh.lineTo(x0 + w / 2 + Math.cos(th) * w / 2, spring + Math.sin(th) * r); }
      sh.lineTo(x1, spring); sh.lineTo(x1, h); sh.closePath();
      const f = new THREE.ShapeGeometry(sh); gs.push(f, f.clone().translate(0, 0, -0.45));
      const ts = [];
      for (let k = 0; k < seg; k++) {
        const p = j => { const th = Math.PI - j / seg * Math.PI; return [x0 + w / 2 + Math.cos(th) * w / 2, spring + Math.sin(th) * r]; };
        const [p0, p1] = [p(k), p(k + 1)];
        ts.push(...quadT([p0[0], p0[1], 0], [p1[0], p1[1], 0], [p1[0], p1[1], -0.45], [p0[0], p0[1], -0.45]));
      }
      gs.push(triGeo(ts));
    }
    for (let i = 0; i <= n; i++) gs.push(box(i * sp - pw / 2, i * sp + pw / 2, 0, spring, -0.55, 0.1));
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

  // ================================================================== Green Library
  // Bing Wing (Bakewell & Brown 1919): west front on Lasuen Mall facing the Quad. LiDAR: the 31 x 36 m front
  // pavilion is the tall block (eave ~20.5, hip ridge 25.7), flanked by 13-15 m wings with their own tile hips;
  // north and south "transept" bars at ~17-18 m, a domed rotunda (~25 m) behind the pavilion, and a ~13.4 m
  // eave body. The pavilion front: three bays between rusticated piers, each with a column loggia below, two
  // blind arches and a medallion, a two-storey round-arched window with a light glazing grid, an attic gallery of
  // small arches, and a deep tile eave.
  function greenLibrary() {
    const b = byId.get('w232805680'); if (!b) return;
    begin('green');
    const F = frame(245, 70, 14.6, b.g);
    const SAND = '#d9bf91', TRIM = '#eadbb8', TILE = '#b4573a', DARK = '#6d5a48', GL = '#4a5770';
    const S = (win, fh, o = {}) => style({ wall: SAND, roof: TILE, trim: TRIM, glass: GL, win, floorH: fh, base: { h: 1.2, col: '#c8ab7e' }, ...o });
    const U0 = -58; // pavilion front plane
    // ---- body, transept bars, rotunda, lantern
    block(F, -32, 16, -42, 17, 13.4, S({ type: 'punched', w: 1.3, h: 2.6, sp: 2.7, sill: 1.0 }, 4.3), { hip: 3.4 });
    block(F, 16, 22, -25, 0, 12, S({ type: 'punched', w: 1.3, h: 2.4, sp: 2.7, sill: 1.0 }, 4.0), { hip: 2 });
    block(F, -32, 12, -37.5, -29.5, 17.5, S({ type: 'arched', w: 2.2, h: 4.6, sp: 4.4, sill: 1.6 }, 6), { hip: 2.6 }, 13);
    block(F, -32, 12, 3, 10.5, 17.0, S({ type: 'arched', w: 2.2, h: 4.6, sp: 4.4, sill: 1.6 }, 6), { hip: 2.6 }, 13);
    block(F, -1, 7, -17, -5, 18.5, S({ type: 'none' }, 6), { hip: 1.6 }, 13);
    block(F, -57, -49, 17, 29, 8, S({ type: 'punched', w: 1.2, h: 2.0, sp: 2.6, sill: 1.0 }, 4), 'flat');
    addBuilding([ngon(F, -13, -12, 5.4, 8, Math.PI / 8)], 7.5, S({ type: 'arched', w: 1.4, h: 3.6, sp: 3.0, sill: 1.6 }, 7.5, { base: null, cornice: { h: 0.6, col: TRIM } }),
      { ground: F.g + 13.5, base: F.g + 13, roof: 'none' });
    put(F, new THREE.CylinderGeometry(0.5, 6.0, 4.4, 8, 1).rotateY(Math.PI / 8).translate(-13, 21 + 2.2, -12), ['#a94f33', '#c9653f', 21, 25.4]);

    // ---- flanking wings of the west front: column loggia below, two tall arched windows above, own tile hip
    for (const [v0, v1] of [[-42, -29], [2, 17]]) {
      const uf = -56.6, ub = -54.4, top = 15.5, L = v1 - v0;
      block(F, ub, -32, v0, v1, top, S({ type: 'punched', w: 1.3, h: 2.4, sp: 3, sill: 1 }, 4.3), 'none');
      hip(F, uf, -32, v0, v1, top - 0.25, 3.2, TILE, 0.8);
      face(F, [uf, v1], [uf, v0], 5.2, top, SAND, FX({ type: 'arched', w: 3.0, h: 6.0, sp: (L - 1.4) / 2, sill: 2.4, fh: top - 5.2, glass: GL }));
      const outer = v0 < -30 ? v0 : v1, inner = v0 < -30 ? v1 : v0, dir = Math.sign(inner - outer);
      face(F, outer < 0 ? [uf, outer] : [ub, outer], outer < 0 ? [ub, outer] : [uf, outer], 0, top, SAND); // end return (outward normal)
      put(F, box(uf, ub, 5.2, 5.2 + 0.01, Math.min(v0, v1), Math.max(v0, v1)), '#b8a07a'); // loggia soffit
      const gs = [box(uf - 0.3, ub, 0, top - 0.6, outer - (dir < 0 ? 1.4 : 0) , outer + (dir > 0 ? 1.4 : 0))]; // corner pier
      solid(F, uf - 0.3, ub, Math.min(outer, outer + dir * 1.4), Math.max(outer, outer + dir * 1.4));
      const n = Math.round((L - 1.4) / 3.1), sp = (L - 1.4) / n;
      for (let i = 1; i < n; i++) { const v = outer + dir * (1.4 + i * sp); gs.push(cyl(uf + 0.5, v, 0.3, 0.26, 0.2, 4.6, 10), box(uf + 0.05, uf + 0.95, 4.6, 5.2, v - 0.45, v + 0.45), box(uf + 0.05, uf + 0.95, 0, 0.25, v - 0.4, v + 0.4)); post(F, uf + 0.5, v, 0.3); }
      gs.push(box(uf - 0.12, uf + 0.1, 4.95, 5.35, Math.min(v0, v1), Math.max(v0, v1))); // lintel band
      putAll(F, gs, TRIM);
      put(F, box(ub - 0.05, ub, 0.3, 3.4, Math.min(v0, v1) + 2, Math.max(v0, v1) - 2), DARK); // shaded doors/windows in the loggia
    }

    // ---- the pavilion
    const v0 = -29, v1 = 2, BW = 7.4, PW = 2.0, CW = 2.4, Ub = -55.2, top = 20.5, SL = 5.9; // SL: loggia soffit
    block(F, Ub, -21, v0, v1, top, S({ type: 'arched', w: 4.2, h: 7.6, sp: 7.6, sill: 9.2 }, 20, { cornice: { h: 0.8, col: TRIM } }), 'none');
    hip(F, U0 - 0.5, -21, v0, v1, top - 0.2, 5.0, TILE, 1.4);
    // eave: deep soffit band with a dark shadow line (the photos' strongest horizontal)
    put(F, box(U0 - 1.9, -21 + 1.4, top - 0.55, top - 0.2, v0 - 1.4, v1 + 1.4), ['#8c6a4c', '#b38457', top - 0.6, top - 0.2]);
    // front wall above the loggia: big arched windows (3 bays), attic gallery band, sill band
    face(F, [U0, v1], [U0, v0], SL, 18.0, SAND, FX({ type: 'arched', w: 5.4, h: 8.0, sp: BW + PW, sill: 3.6, fh: 18.0 - SL, glass: GL }));
    face(F, [U0, v1], [U0, v0], 18.0, top - 0.55, SAND, FX({ type: 'arched', w: 0.7, h: 1.5, sp: 1.15, sill: 0.35, fh: top - 0.55 - 18.0, glass: '#3e4658' }));
    put(F, box(U0, Ub, SL - 0.01, SL, v0, v1), '#b49c76');                         // loggia soffit
    face(F, [U0, v0], [Ub, v0], SL, top, SAND); face(F, [Ub, v1], [U0, v1], SL, top, SAND); // slab ends (above the corner piers)
    const gs = [], dk = [], wd = [];
    const bays = [0, 1, 2].map(i => v0 + CW + i * (BW + PW) + BW / 2);               // bay centres: -22.9, -13.5, -4.1
    // piers: corners 2.4 m, between bays 2.0 m; full depth at the ground, projecting 0.5 m above
    const piers = [[v0, v0 + CW], [bays[0] + BW / 2, bays[1] - BW / 2], [bays[1] + BW / 2, bays[2] - BW / 2], [v1 - CW, v1]];
    for (const [a, z] of piers) {
      gs.push(box(U0 - 0.5, Ub, 0, top - 0.6, a, z));
      gs.push(box(U0 - 0.75, U0 - 0.5, 0, 1.4, a - 0.2, z + 0.2), box(U0 - 0.7, U0 - 0.5, 9.0, 9.5, a - 0.1, z + 0.1)); // plinth, string course
      solid(F, U0 - 0.5, Ub, a, z);
    }
    for (const c of bays) {
      // loggia: a free column at the bay centre and engaged columns against the piers, bases and capitals
      for (const [v, r] of [[c, 0.42], [c - BW / 2 + 0.25, 0.32], [c + BW / 2 - 0.25, 0.32]]) {
        gs.push(cyl(U0 + 0.55, v, r, r * 0.88, 0.45, 5.15, 12), box(U0 + 0.55 - r - 0.15, U0 + 0.55 + r + 0.15, 5.15, SL, v - r - 0.15, v + r + 0.15), box(U0 + 0.55 - r - 0.1, U0 + 0.55 + r + 0.1, 0.3, 0.6, v - r - 0.1, v + r + 0.1));
        if (r > 0.4) post(F, U0 + 0.55, v, r);
      }
      // two blind arches over the openings, a medallion between them, the sill cornice under the big window
      for (const s of [-1, 1]) gs.push(new THREE.RingGeometry(1.35, 1.6, 12, 1, 0, Math.PI).rotateY(-Math.PI / 2).translate(U0 - 0.04, SL, c + s * 1.82));
      gs.push(new THREE.CircleGeometry(0.8, 14).rotateY(-Math.PI / 2).translate(U0 - 0.05, SL + 2.05, c), box(U0 - 0.35, U0, SL + 3.2, SL + 3.45, c - 3.3, c + 3.3));
      // big window glazing grid: two mullions and a transom (the window's arch springs at 9.5 + 8.0 - 2.7)
      const yb = SL + 3.6, spring = yb + 8.0 - 2.7;
      for (const s of [-0.95, 0.95]) gs.push(box(U0 - 0.08, U0 + 0.02, yb, spring + Math.sqrt(2.7 * 2.7 - 0.95 * 0.95), c + s - 0.09, c + s + 0.09));
      gs.push(box(U0 - 0.08, U0 + 0.02, spring - 0.09, spring + 0.09, c - 2.7, c + 2.7), box(U0 - 0.08, U0 + 0.02, yb + 2.6, yb + 2.75, c - 2.7, c + 2.7));
      // doors in the shaded loggia: paired oak doors with dark transoms
      for (const s of [-1, 1]) { wd.push(box(Ub - 0.06, Ub, 0.45, 3.4, c + s * 1.85 - 0.95, c + s * 1.85 + 0.95)); dk.push(box(Ub - 0.06, Ub, 3.6, 4.7, c + s * 1.85 - 0.95, c + s * 1.85 + 0.95)); }
    }
    // steps up to the loggia and its floor
    for (let i = 0; i < 3; i++) gs.push(box(U0 - 2.4 + i * 0.6, Ub, 0, 0.15 * (i + 1), v0 - 0.6, v1 + 0.6));
    putAll(F, gs, TRIM); putAll(F, dk, '#3c4252'); putAll(F, wd, '#7b5536');
    // (the forecourt fountain on the pavilion axis is fountain-presets.js 'green')
  }

  // East Wing (1980): pale precast in the same family, stacked bands of deep dark ribbon windows, a glazed
  // ground floor and a thin tile hip over a recessed top floor. LiDAR eave 12.45, ridge 17.6.
  function greenEast() {
    const b = byId.get('w232805660'); if (!b) return;
    begin('greenEast');
    addBuilding(b.rings, 12.45, style({ wall: '#dccfb3', roof: '#b4573a', trim: '#cbbd9f', glass: '#363d4c', win: { type: 'ribbon', w: 2, h: 1.7, sp: 6.2, sill: 1.1 }, floorH: 4.1,
      ground: 'glass', base: null, cornice: { h: 0.9, col: '#e6dcc6' }, eave: 1.2 }), { id: b.id, idx: b.idx, ground: b.g });
  }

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

  // Tresidder Memorial Union (1962): a low cream-stucco union under a broad, shallow tile hip with a deep white
  // fascia; glazed ground floor shops and the CoHo walk under a canopy hung with cardinal banners.
  function tresidder() {
    const b = byId.get('w26252222'); if (!b) return;
    begin('tresidder');
    addBuilding(b.rings, 8.6, style({ wall: '#ece5d6', roof: '#b4573a', trim: '#f6f3ec', glass: '#3e4b5e', win: { type: 'ribbon', w: 2.2, h: 1.9, sp: 4.5, sill: 0.9 }, floorH: 4.3, ground: 'glass', base: null, cornice: { h: 0.5, col: '#f6f3ec' } }),
      { ground: b.g, roof: 'none' });
    lowRoof(chunk(...b.rings[0][0]), b.rings[0], b.g + 8.6, 8.5, 3.5, '#b4573a', 1.6, '#f4f1ea');
    canopy(b, (nx, nz) => nz < -0.55 || nx > 0.6);
  }
  // Stanford Bookstore on White Plaza's east side: buff stucco, storefront glass, low tile hip, a deep entry canopy.
  function bookstore() {
    const b = byId.get('w232805686'); if (!b) return;
    begin('bookstore');
    addBuilding(b.rings, 6.6, style({ wall: '#dfc9a0', roof: '#b4573a', trim: '#efe3c8', glass: '#3f4b5c', win: { type: 'punched', w: 1.6, h: 1.5, sp: 3.4, sill: 0.9 }, floorH: 3.4, ground: 'storefront', base: { h: 0.5, col: '#cdb68c' }, cornice: { h: 0.4, col: '#efe3c8' } }),
      { ground: b.g, roof: 'none' });
    lowRoof(chunk(...b.rings[0][0]), b.rings[0], b.g + 6.6, 7, 3.6, '#b4573a', 1.2, '#efe3c8');
    canopy(b, (nx, nz) => nx < -0.6, { banner: null, depth: 3.0, y: 3.4, col: '#e9dfc9' });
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
      const f = fountainParts(THREE, P, hi - lo + 0.2), F = frame(P.x, P.z, P.rot, hi);
      for (const [gs, col] of f.parts) putAll(F, gs, col);
      for (const [u, v, r] of f.posts) post(F, u, v, r);
    }
  }

  // ================================================================== Memorial Auditorium, Cubberley
  // Memorial Auditorium (1937, "Memorial Hall" in OSM). LiDAR: stage fly tower to 27 m (eave ~21.5), auditorium
  // and central front block at ~17-18, side lobby wings ~12-13, low backstage wings. The south front faces Hoover
  // Tower across a plaza with a jet fountain: one great round-arched portal under a small gable.
  function memAud() {
    const b = byId.get('w232805722'); if (!b) return;
    begin('memAud');
    const F = frame(325, -172, 14.6, b.g), W = '#e0cca4', TR = '#ecdfc2', TILE = '#b4573a', GL = '#3f4658';
    const S = (o = {}) => style({ wall: W, roof: TILE, trim: TR, glass: GL, win: { type: 'punched', w: 1.1, h: 1.6, sp: 3.4, sill: 1.2 }, floorH: 4.2, base: { h: 0.9, col: '#cdb88f' }, cornice: { h: 0.5, col: TR }, ...o });
    block(F, -15, 14, -35, -15, 21.5, S({ win: { type: 'none' } }), { hip: 5.5 });
    block(F, -14, 14, -15, 28, 17, S({ win: { type: 'punched', w: 1.0, h: 1.2, sp: 3.0, sill: 13.6 }, floorH: 17 }), { hip: 3 });
    for (const s of [-1, 1]) {
      const a = s < 0 ? -21 : 14, z = s < 0 ? -14 : 21;
      block(F, a, z, 12, 28, 12.5, S(), { hip: 2.6 });
      block(F, s < 0 ? -20 : 14, s < 0 ? -14 : 20, -10, 12, 6, S({ win: { type: 'punched', w: 1.4, h: 2.2, sp: 3.4, sill: 1.0 } }), 'flat');
      block(F, s < 0 ? -33 : 15, s < 0 ? -15 : 35, -40, -10, 9, S({ win: { type: 'punched', w: 1.2, h: 1.6, sp: 3.6, sill: 1.2 } }), { hip: 1.6 });
      // small tile-roofed porches against the wings (seen either side of the portal)
      block(F, s < 0 ? -20.5 : 15.5, s < 0 ? -15.5 : 20.5, 28, 30.5, 3.6, S({ base: null, cornice: null, win: { type: 'none' }, ground: 'arcade', arcade: { span: 2.5, spring: 2.0 } }), { hip: 0.9 });
    }
    block(F, -13, 14, -46, -35, 8, S(), 'flat');
    // the portal: a projecting frame, the great arch (recessed, dark), a small gable on top
    const Fp = frame(...F.P(0, 30), 14.6 + 90, b.g); // u toward the plaza
    block(F, -6.5, 6.5, 27, 32, 15.5, S({ win: { type: 'none' }, cornice: null }), 'none');
    gable(Fp, -2.5, 2.5, -6.5, 6.5, 15.5, 2.6, TILE, W, 0.6);
    const sh = new THREE.Shape(); sh.moveTo(-4, 0); sh.lineTo(4, 0); sh.lineTo(4, 7); sh.absarc(0, 7, 4, 0, Math.PI, false); sh.closePath();
    put(Fp, new THREE.ShapeGeometry(sh, 12).rotateY(Math.PI / 2).translate(2.04, 0, 0), '#4a4a58');
    put(Fp, new THREE.RingGeometry(4.0, 4.7, 16, 1, 0, Math.PI).rotateY(Math.PI / 2).translate(2.06, 7, 0), TR);
    put(Fp, merge([box(2, 2.4, 0, 7, -4.7, -4.0), box(2, 2.4, 0, 7, 4.0, 4.7), box(2, 2.5, 13.2, 13.7, -6.6, 6.6)]), TR);
    put(Fp, merge([box(1.6, 2.0, 0, 3.6, -1.5, 1.5)]), '#7b5536'); // doors at the back of the arch (seen in shade)
    for (let i = 0; i < 4; i++) put(Fp, box(2.1 + i * 0.7, 2.8 + i * 0.7, 0, 0.6 - i * 0.15, -7, 7), '#d5ccb8'); // entry steps
    // (the plaza fountain in front, a round basin with a high centre jet, is fountain-presets.js 'memAud')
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
    for (let i = 0; i <= rows; i++) { const y = y0 + fh * i; steel.push(bar(lo, hi, y - 0.09, y + 0.09)); steel.push(bar(lo, hi, y + fh * 0.72 - 0.035, y + fh * 0.72 + 0.035)); }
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
    block(F, -24, 9.5, -35, 35, 14.2, S(), { hip: 2.2 });
    block(F, -24, 11.1, -48.5, -35, 15.2, S(), { hip: 2.2 });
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

  // B. Gerald Cantor Rodin Sculpture Garden: the Gates of Hell on the east end facing west into the garden,
  // bronzes on low stone plinths along the gravel walks.
  function rodin() {
    begin('rodin');
    const x = -32, z = -555, F = frame(x, z, 14.6 + 180, heightAt(x, z)), BR = '#2e271e', gs = [], ps = [];
    ps.push(box(-0.8, 0.8, 0, 0.5, -2.5, 2.5));
    gs.push(box(-0.42, 0.42, 0.5, 6.85, -2.0, 2.0));
    put(F, box(0.42, 0.47, 0.9, 5.1, -1.3, 1.3), '#2a241c');                                     // doors recess (west face is +u here)
    gs.push(box(0.4, 0.75, 5.1, 6.1, -1.8, 1.8), box(0.42, 0.62, 6.85, 7.15, -2.1, 2.1));        // tympanum, cornice
    gs.push(cyl(0.7, 0, 0.18, 0.15, 5.3, 5.85, 6), new THREE.SphereGeometry(0.12, 6, 5).translate(0.78, 5.95, 0)); // the Thinker
    for (const v of [-0.4, 0, 0.4]) gs.push(cyl(0, v, 0.13, 0.1, 6.85, 7.7, 6), new THREE.SphereGeometry(0.1, 6, 5).translate(0.05, 7.8, v)); // the Three Shades
    solid(F, -0.8, 0.8, -2.5, 2.5);
    // figures on plinths, deterministic layout west of the Gates
    const r = ctx.rng(5150);
    for (let i = 0; i < 18; i++) {
      const u = 8 + (i % 6) * 13 + (r() - 0.5) * 4, v = -30 + Math.floor(i / 6) * 28 + (r() - 0.5) * 6, h = 1.7 + r() * 0.6, lean = (r() - 0.5) * 0.3;
      const y0 = gy(F, u, v) + 0.6;
      ps.push(box(u - 0.7, u + 0.7, y0 - 0.6, y0, v - 0.7, v + 0.7));
      gs.push(cyl(u, v, 0.2, 0.28, y0, y0 + h * 0.55, 7), cyl(u + lean, v, 0.3, 0.22, y0 + h * 0.55, y0 + h * 0.88, 7), new THREE.SphereGeometry(0.13, 7, 5).translate(u + lean * 1.2, y0 + h * 0.95, v));
      post(F, u, v, 0.75);
    }
    putAll(F, gs, [BR, '#55604a', 0, 8]); putAll(F, ps, '#cfc8bb');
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
  // Ivy (Roble): leafy clumps climbing the wall in vines. blobs are [centre s along the edge, half width, y0, y1];
  // holes [s0, s1, y0, y1] stay clear so the windows are never covered. Every leaf disc is tilted a little: discs in
  // one plane within 8 cm of the wall would make separateCoplanar() push the wall back behind them (up to ~1 m).
  function ivy(ch, e, g, blobs, holes, r, { cell = 0.42, rad = [0.22, 0.38], col = ['#34592c', '#47733a', '#5f8d45'] } = {}) {
    const gs = col.map(() => []);
    const leaf = (s, yy, rr, k) => gs[k].push(new THREE.CircleGeometry(rr, 5, r() * 6).rotateX((r() - 0.5) * 0.5).rotateY((r() - 0.5) * 0.5).translate(e.L / 2 - s, yy, 0.16 + k * 0.05));
    for (const [sc, sh, y0, y1] of blobs) {
      const n = Math.round(2 * sh * (y1 - y0) / (cell * cell));
      for (let i = 0; i < n; i++) {
        const t = r(), yy = y0 + t * (y1 - y0), dx = r() * 2 - 1, s = sc + dx * sh, rr = rad[0] + r() * (rad[1] - rad[0]);
        if (Math.abs(dx) > 1 - 0.45 * t * t || s < 0.3 || s > e.L - 0.3) continue; // vines narrow as they climb
        if (holes.some(([a, b, c, d]) => s > a - rr * 0.8 && s < b + rr * 0.8 && yy > c - rr * 0.8 && yy < d + rr * 0.8)) continue;
        // a dark mass behind every third leaf fills the clump with few triangles
        if (i % 3 === 0) leaf(s, yy, rr * 1.9, 0);
        leaf(s, yy + (r() - 0.5) * 0.2, rr, 1 + Math.floor(r() * (col.length - 1)));
      }
    }
    gs.forEach((g1, k) => { if (g1.length) putAll({ ...W0, ch }, at(g1, EM(e.m, g, e.t)), col[k]); });
  }

  // ---------------------------------------------------------------- Lathrop Library (former GSB South, 1966)
  // Photos: Commons "Lathrop Library 1/2.jpg". Board-marked buff concrete; three upper floors of small square
  // windows between thin piers, recessed on a glazed ground floor behind square pilotis, broad steps; low red tile
  // hips. LiDAR: north and south wings eave ~15, a taller centre block (~18.5, to 22) around a light well.
  function lathrop() {
    const b = byId.get('w232805685'); if (!b) return;
    begin('lathrop');
    const F = frame(254, -200, 14.6, b.g), CON = '#cbbd9f', BAND = '#e2d8c2';
    const S = (o = {}) => style({ wall: CON, roof: '#b4573a', trim: '#d9cdb2', glass: '#3a4252', win: { type: 'punched', w: 1.5, h: 1.8, sp: 2.1, sill: 0.9 }, floorH: 3.7, base: null, cornice: { h: 0.7, col: BAND }, ...o });
    const G = S({ win: { type: 'curtain_wall', w: 3.0, h: 3.2, sp: 3.2, sill: 0 }, floorH: 4.2, wall: '#8f8678', cornice: null, glass: '#323a48' });
    // wings: upper floors over a recessed glazed ground floor
    for (const [u0, u1, v0, v1, eave] of [[-27.5, 29.3, -52.7, -7.5, 15.4], [-28.1, 29.9, 26.3, 53.9, 14.6]]) {
      block(F, u0 + 2.2, u1 - 2.2, v0 + 2.2, v1 - 2.2, 4.4, G, 'flat');
      block(F, u0, u1, v0, v1, eave, S(), { hip: 3.8 }, 4.4);
      put(F, box(u0, u1, 4.15, 4.45, v0, v1), BAND); // soffit / slab edge
      // pilotis along the four faces
      const gs = [];
      for (const [a, z, along, fix] of [[u0, u1, 'u', v0], [u0, u1, 'u', v1], [v0, v1, 'v', u0], [v0, v1, 'v', u1]]) {
        const n = Math.round((z - a) / 4.6);
        for (let i = 0; i <= n; i++) { const s = a + (z - a) * i / n, uu = along === 'u' ? s : fix, vv = along === 'u' ? fix : s, cu = clamp(uu, u0 + 0.45, u1 - 0.45), cv = clamp(vv, v0 + 0.45, v1 - 0.45);
          gs.push(box(cu - 0.45, cu + 0.45, 0, 4.2, cv - 0.45, cv + 0.45)); post(F, cu, cv, 0.5); }
      }
      putAll(F, gs, CON);
      // floor bands across the upper floors
      const bands = [];
      for (const y of [8.1, 11.8]) bands.push(box(u0 - 0.12, u1 + 0.12, y - 0.18, y + 0.12, v0 - 0.12, v1 + 0.12));
      putAll(F, bands, BAND);
    }
    block(F, -21.8, 15.2, -7.5, 26.3, 18.4, S({ win: { type: 'punched', w: 1.5, h: 1.8, sp: 2.1, sill: 0.9 } }), { hip: 3.4 });
    block(F, 15.2, 29.1, -7.5, 25.9, 4.6, G, 'flat');
    block(F, -28.1, -21.8, -6.5, 26.3, 4.6, G, 'flat');
    // the broad steps and podium on the west front (photo 1)
    const st = [];
    for (let i = 0; i < 7; i++) st.push(box(-38 + i * 0.4, -27.5, 0, 0.16 * (i + 1), -30, -14));
    st.push(box(-35, -27.5, 0, 1.1, -38, -30), box(-35, -27.5, 0, 1.1, -14, -8));
    putAll(F, st, '#d4cab8');
  }

  // ---------------------------------------------------------------- Littlefield Center (GSB, 1987)
  // A U open to the south: north bar and two side wings, eave ~15, tile hips; square corner pavilions with
  // pyramid roofs to ~24; massive square buff columns at the ground floor (Commons "No Golf Carts, Littlefield").
  function littlefield() {
    const b = byId.get('w232805717'); if (!b) return;
    begin('littlefield');
    const F = frame(235, -324, 14.6, b.g), W = '#d6c29c', TR = '#e8dbbf';
    const S = (o = {}) => style({ wall: W, roof: '#b4573a', trim: TR, glass: '#3d4555', win: { type: 'punched', w: 1.4, h: 1.9, sp: 2.8, sill: 0.9 }, floorH: 3.8, base: { h: 0.8, col: '#c4ad84' }, cornice: { h: 0.6, col: TR },
      ground: 'arcade', arcade: { span: 4.4, spring: 3.4 }, ...o });
    block(F, -22, 23.8, -15.3, -2.2, 15, S(), { hip: 4.2 });
    block(F, -36.2, -22, -2.2, 26.5, 15, S(), { hip: 4.2 });
    block(F, 23.8, 37, -2.1, 26.9, 15, S(), { hip: 4.2 });
    for (const [u0, u1] of [[-36.4, -22], [23.8, 37.1]]) block(F, u0, u1, -15.4, -2.2, 16.6, S({ win: { type: 'arched', w: 1.6, h: 2.6, sp: 3.2, sill: 1.0 } }), { hip: 6.6 });
    // the big square columns of the courtyard walk (inside the U)
    const gs = [];
    for (let i = 0; i <= 8; i++) { const u = -20 + i * 5.2; gs.push(box(u - 0.75, u + 0.75, 0, 4.6, -1.9, -0.4)); post(F, u, -1.15, 0.8); }
    gs.push(box(-21, 23, 4.6, 5.2, -2.2, -0.1));
    putAll(F, gs, ['#c9b48d', '#ddcca8', 0, 5]);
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
  // Commons "Arrillaga Family Dining Commons summer event.jpg": two tall storeys of warm beige stucco with tan
  // pilasters, a glazed entrance under a deep portico, a second-floor terrace with red umbrellas, tile hips.
  // LiDAR: eave ~10.5, two hipped bars (north and south) to ~14.5 with a lower terrace between.
  function afdc() {
    const b = byId.get('w333374283'); if (!b) return;
    begin('afdc');
    const F = frame(539, 219, 14.6, b.g), W = '#e1cfad', P = '#c7a983', TR = '#efe3c9';
    addBuilding(b.rings, 10.4, style({ wall: W, roof: '#b4573a', trim: TR, glass: '#3c4a5c', win: { type: 'punched', w: 2.0, h: 2.6, sp: 3.4, sill: 1.0 }, floorH: 5.2, ground: 'glass',
      base: { h: 0.7, col: '#cbb48d' }, cornice: { h: 0.6, col: TR } }), { ground: b.g, roof: 'none' });
    hip(F, -25.4, 20.6, -21.7, -6.5, 10.15, 4.0, '#b4573a', 0.9);
    hip(F, -21.6, 24.3, 6.5, 22, 10.15, 4.0, '#b4573a', 0.9);
    put(F, box(-25.4, 24.3, 10.2, 10.3, -6.5, 6.5), '#cdbfa6'); // terrace deck
    // pilasters on every face
    for (const e of edges(b.rings[0])) if (e.L > 6) piers(F.ch, e, b.g, 10.4, { sp: 6.8, w: 0.7, d: 0.35, col: P, end: 0.35, collide: false });
    // west entrance portico: four square piers carrying a flat slab, the name band
    const gs = [];
    for (const v of [-7, -2.4, 2.4, 7]) { gs.push(box(-30.2, -29.2, 0, 5.4, v - 0.5, v + 0.5)); post(F, -29.7, v, 0.6); }
    gs.push(box(-30.6, -25.4, 5.4, 6.2, -8, 8));
    putAll(F, gs, P);
    put(F, box(-30.65, -30.6, 5.5, 6.1, -4, 4), '#8c6a48');
    // terrace umbrellas
    const ug = [], uc = [];
    for (let i = 0; i < 6; i++) { const u = -18 + i * 7, v = (i % 2 ? 2.2 : -2.2); umbrella(ug, uc, u, v, 10.3, 1.6); }
    putAll(F, ug, '#e9e4da'); putAll(F, uc, ['#9e2a24', '#c9443a', 12, 13.2]);
    // parapet rails round the terrace
    put(F, merge([box(-25.4, 24.3, 10.3, 11.3, -6.6, -6.4), box(-25.4, 24.3, 10.3, 11.3, 6.4, 6.6)]), '#4b4a48');
  }
  // A café umbrella with a round table (canopy geometry into uc, the rest into ug), frame-local, base y.
  function umbrella(ug, uc, u, v, y, r = 1.4, chairs = true) {
    ug.push(cyl(u, v, 0.04, 0.04, y, y + 2.3, 5), cyl(u, v, 0.45, 0.45, y + 0.72, y + 0.76, 10), cyl(u, v, 0.06, 0.06, y, y + 0.72, 5));
    uc.push(new THREE.ConeGeometry(r, 0.5, 8, 1, true).translate(u, y + 2.35, v));
    if (chairs) for (let k = 0; k < 3; k++) { const a = k * 2.1 + u, cu = u + Math.cos(a) * 0.85, cv = v + Math.sin(a) * 0.85; ug.push(box(cu - 0.2, cu + 0.2, y + 0.42, y + 0.47, cv - 0.2, cv + 0.2), box(cu - 0.2, cu + 0.2, y, y + 0.42, cv - 0.02, cv + 0.02)); }
  }

  // ---------------------------------------------------------------- Florence Moore Hall (1956)
  // Seven three-storey wings (the houses Alondra, Cardenal, Faisan, Gavilan, Loro, Mirlo, Paloma) radiating from
  // a low one-storey commons around a central court. Commons "Stanford Florence Moore Hall 01/02.jpg": warm peach
  // stucco, tan pilaster strips, wide window bands, iron balconies over an open entrance breezeway, low tile hips,
  // dark timber decks and stairs in the courts. LiDAR: wing eave ~8.5-9, ridge ~11.5; commons ~4.5.
  function floMo() {
    const b = byId.get('r3126352'); if (!b) return;
    begin('flomo');
    const F = frame(-139, 593, 14.6, b.g), W = '#e6cfae', P = '#cfae86', TR = '#f3e7d2';
    const S = (fh, o = {}) => style({ wall: W, roof: '#b4573a', trim: TR, glass: '#3f4b5e', win: { type: 'punched', w: 2.3, h: 1.45, sp: 3.1, sill: 0.95 }, floorH: fh, base: { h: 0.6, col: '#d2b994' }, cornice: { h: 0.4, col: TR }, ...o });
    addBuilding([offsetRing(ccw(b.rings[0]), -0.15, 1), ...b.rings.slice(1).map(r => offsetRing(ccw(r), 0.15, 1))], 4.4, S(4.4, { roof: '#cfc4b2', win: { type: 'curtain_wall', w: 2.6, h: 2.6, sp: 3.0, sill: 0.3 }, ground: 'same' }), { ground: b.g, base: b.g - 1.5, roof: 'flat' });
    const wings = [[[30.1, -6.4], [74.5, -13.1], [76.5, 0.6], [32.8, 7.5]], [[27.1, 10.6], [62.3, 40.9], [53.2, 50.9], [18.0, 20.6]], [[14.2, 47.7], [4.8, 58], [-27.5, 29], [-18.1, 18.7]],
      [[-34.9, 11.6], [-37.6, 24.7], [-78.8, 16.5], [-76.2, 3.4]], [[-39.2, -12.5], [-80.5, -24.3], [-76.8, -37.4], [-36.6, -25.9]], [[-24.6, -27.5], [10.4, -50.8], [18.1, -39.3], [-16.9, -16]],
      [[18.5, -31.6], [52.0, -53.8], [59.3, -42.7], [23.2, -18.8]]];
    const r = ctx.rng(7070);
    wings.forEach((q, k) => {
      const ring = q.map(p => F.P(...p)), eave = 8.6 + (k % 3) * 0.25, gw = heightAt(...F.P((q[1][0] + q[2][0]) / 2, (q[1][1] + q[2][1]) / 2));
      const g = Math.min(b.g, gw + 0.2);
      addBuilding([ring], eave + (b.g - g), S(3.0), { ground: g, base: g - 1.5, roof: { hip: 2.6 } });
      // the far end face: pilaster strips, an iron balcony over the breezeway, tile-roofed end bays
      const es = edges(ring), far = es.reduce((m, e) => { const d = Math.hypot(e.m[0] - F.P(0, 0)[0], e.m[1] - F.P(0, 0)[1]); return d > m.d ? { d, e } : m; }, { d: 0, e: null }).e;
      if (!far) return;
      const M = EM(far.m, g, far.t), w = far.L, gs = [], dk = [];
      for (const x of [-w / 2 + 0.6, -1.9, 1.9, w / 2 - 0.6]) gs.push(box(x - 0.45, x + 0.45, 0, eave + (b.g - g) - 0.3, 0, 0.35));
      dk.push(box(-1.6, 1.6, 0.05, 3.0, -0.6, 0.02));                                  // the breezeway opening
      dk.push(box(-1.8, 1.8, 4.1, 4.15, 0, 1.2), box(-1.8, 1.8, 4.15, 5.1, 1.15, 1.2)); // balcony slab underside + rail
      putAll({ ...W0, ch: F.ch }, at(gs, M), P); putAll({ ...W0, ch: F.ch }, at(dk, M), '#3d3a38');
    });
    // timber decks and stairs in the central court (photo 02), a few café tables
    const dg = [], ug = [], uc = [];
    dg.push(box(-12, 10, 0, 0.6, -14, -11), box(-12, -9.5, 0, 0.6, -14, 4));
    for (let i = 0; i < 4; i++) dg.push(box(-9.5 + i * 0.35, -9.15 + i * 0.35, 0, 0.6 - i * 0.15, -10, -6));
    for (const [u, v] of [[-2, -4], [4, -1], [-4, 2], [7, -6]]) umbrella(ug, uc, u, v, gy(F, u, v), 1.3);
    putAll(F, dg, '#5b4636'); putAll(F, ug, '#d8d2c6'); putAll(F, uc, ['#a3332a', '#c9493d', 1.8, 3]);
  }

  // ---------------------------------------------------------------- Wilbur Hall (1956) and Stern Hall (1949)
  // Wilbur: eight houses, each a three-storey slab (eave ~8.6, shallow tile hip to ~10.4) with a one-storey lounge
  // wing, round a low central dining hall. Commons "Wilbur Hall Stanford University.jpg", "Stanford Wilbur May 2011".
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
    const W = '#ece0c6', TR = '#f6efe0';
    for (const [id, T] of Object.entries(WILBUR)) {
      const b = byId.get(id); if (!b) continue;
      const S = (h) => style({ wall: W, roof: '#b4573a', trim: TR, glass: '#3d495a', win: h > 6 ? { type: 'punched', w: 1.6, h: 1.5, sp: 3.0, sill: 0.95 } : { type: 'curtain_wall', w: 2.4, h: 2.4, sp: 2.8, sill: 0.4 },
        floorH: h > 6 ? 2.85 : 3.6, base: { h: 0.5, col: '#d6c7a8' }, cornice: { h: 0.35, col: TR }, eave: 1.0 });
      const { F, parts } = massing(b, T, S, { rest: 'low', minRise: 1.0, eaveFix: 1.9 });
      // concrete floor-slab bands on the slabs (the mid-century horizontal lines in the photos)
      for (const { r: [u0, u1, v0, v1], eave } of parts) if (eave > 6) put(F, merge([3.05, 5.9].map(y => box(u0 - 0.08, u1 + 0.08, y - 0.12, y + 0.08, v0 - 0.08, v1 + 0.08))), '#f4ecdb');
    }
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
      const blobs = isFront ? [[c + 5.5, 1.8, 0.6, top], [c + 9.2, 1.4, 0.8, 5.2], [c + 2.6, 0.9, 5.2, 8.2], [c - 5.2, 2.2, 3.1, 6.4], [c + 7, 6.5, 8.0, top], [c - 3.8, 3.8, 7.3, top], [c + 12.6, 1.2, 7.8, top]]
        : e.L > 3.5 ? Array.from({ length: Math.round(e.L / 16 + r() * 0.8) }, () => { const y1 = 3.5 + r() * (top - 3.5); return [e.L * (0.1 + r() * 0.8), 0.9 + r() * 1.3, 0.6, y1]; }) : [];
      if (blobs.length) ivy(ch, e, b.g, blobs, holes, r, isFront ? {} : { cell: 0.62, rad: [0.3, 0.48] });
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
    const bamboo = (u, v) => { const yy = gy(F, u, v), h = 4.6 + r() * 1.6; for (let i = 0; i < 4; i++) culm.push(cyl(u + (r() - 0.5) * 1.1, v + (r() - 0.5) * 1.1, 0.05, 0.04, yy, yy + h - 0.8, 4, true));
      for (let i = 0; i < 4; i++) leaf.push(new THREE.IcosahedronGeometry(1, 0).scale(0.5, 0.95, 0.5).rotateY(r() * 6).translate(u + (r() - 0.5) * 1.2, yy + h * (0.42 + i * 0.17), v + (r() - 0.5) * 1.2)); };
    for (const v of [-7.5, 7.5]) bamboo(-33.2, v); // the pool's south side stays open (plan, Esri)
    for (let u = -31; u < -26; u += 2.6) bamboo(u, 6.5);
    for (let u = -31; u < -20; u += 3) bamboo(u, -8.6);
    putAll(F, culm, ['#55703c', '#86a05a', 0, 5]); putAll(F, leaf, ['#4c6f39', '#7fa055', 1, 6.5]);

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

    // ---- courtyard maple, west ginkgos (the plan's yellow crowns; 2015 photos show them young and staked)
    const tree = (u, v, y, h, rr, cols, n = 3) => { put(F, cyl(u, v, 0.1 + h * 0.012, 0.05, y, y + h * 0.7, 5, true), '#4c3a2d'); for (let i = 0; i < n; i++) put(F, new THREE.IcosahedronGeometry(rr * (0.8 + r() * 0.3), 0).scale(1, 1.05, 1).rotateY(r() * 6).translate(u + (r() - 0.5) * rr, y + h * (0.62 + i * 0.16), v + (r() - 0.5) * rr), cols[i % cols.length]); };
    tree((cu0 + cu1) / 2, (cv0 + cv1) / 2, gy(F, 13, 0), 4.6, 1.5, ['#8f3a2c', '#a4493a', '#b25c43']);
    for (const u of [-5.5, 3.5, 9, 14, 20]) tree(u, -8.6, gy(F, u, -8.6), 5.4 + r() * 1.2, 0.7, ['#8ea04a', '#b3ae4b', '#cdbf55']);

    // ---- contemplative grove (a low stone ring among the oaks) and the meditation labyrinth (north-east of the bar)
    const stones = []; for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2, u = -4 + Math.cos(a) * 8.6, v = 17.3 + Math.sin(a) * 8.6, yy = gy(F, u, v), w = 0.55; stones.push(box(-w, w, -0.2, 0.42, -0.2, 0.2).rotateY(-a + Math.PI / 2).translate(u, yy, v)); }
    putAll(F, stones, ['#8b8476', '#b4ab99', 0, 9.2]);
    // a level stone disc on the falling ground, its rim buried on the high side: terrain folds would crack a draped one
    const LU = 33, LV = 22.2, LY = Math.max(...Array.from({ length: 12 }, (_, i) => gy(F, LU + Math.cos(i * 0.5236) * 6.2, LV + Math.sin(i * 0.5236) * 6.2))) + 0.34, flat = (R0, R1, a0, a1) => new THREE.RingGeometry(R0, R1, 24, 1, a0, a1 - a0).rotateX(-Math.PI / 2).translate(LU, LY + 0.09, LV);
    put(F, cyl(LU, LV, 6.2, 6.2, LY - 1.4, LY, 24), '#cabfa8');
    for (let i = 0; i < 6; i++) put(F, flat(1.0 + i * 0.84, 1.28 + i * 0.84, 0.55 + i * 0.5, 0.55 + i * 0.5 + 5.6), '#857d6f');
  }
  // Lagunita Court: two-storey Spanish Colonial houses of yellow-cream stucco and tile gables round garden courts
  // (Commons "Lagunita Court … January 2013.jpg", "Lagunita Court - panoramio.jpg"); Meier and Norcliffe (2016)
  // continue the palette. Heights from the LiDAR table below.
  const LAGCT = {
    w518906030: { c: [-456.6, 246.9], deg: 14.6, rects: [[8.0, 19.5, -18.8, 37.2, 8.6, 12.1], [-29.5, 8.0, -14.8, -8.8, 8.6, 12.2], [19.5, 31.0, -18.8, -7.3, 9.4, 12.0]], rest: [3.8, 5.0] },
    w917710378: { c: [-602.2, 210.7], deg: 14.6, rects: [[-15.7, -5.2, -21.0, 34.0, 8.6, 12.2], [-5.2, 15.8, -21.0, -10.5, 9.0, 12.0], [-27.2, -15.7, -21.0, -10.0, 9.0, 11.9]], rest: [3.9, 5.0] },
    w1040629368: { c: [-496.7, 288.0], deg: 14.6, rects: [[-3.5, 10.5, -35.9, 24.1, 7.3, 10.2], [-13.0, -3.5, 8.6, 24.1, 3.5, 5.6], [-1.5, 11.5, 24.1, 30.6, 5.0, 7.7]], rest: [2.7, 5.0] },
    w1040231570: { c: [-466.3, 315.9], deg: 14.6, rects: [[-19.0, 19.5, -6.6, 6.4, 7.6, 10.2]], rest: [4.0, 5.0] },
    w1040629369: { c: [-580.6, 258.8], deg: 14.6, rects: [[-11.2, 3.8, -28.8, 31.7, 7.5, 10.0], [3.8, 11.8, 14.7, 31.7, 3.3, 5.5], [-19.7, -11.2, 23.7, 32.2, 5.0, 7.9]], rest: [2.8, 5.0] },
    w1040629366: { c: [-502.8, 238.5], deg: 14.6, rects: [[-6.7, 6.3, -31.8, 31.7, 7.5, 10.1]], rest: [3.3, 5.0] },
    w1040629365: { c: [-555.2, 236.4], deg: 14.6, rects: [[-6.0, 6.5, -43.4, 6.1, 8.0, 10.5], [-7.0, 6.0, 11.1, 21.1, 5.0, 7.8]], rest: [4.4, 5.0] },
    w1040377400: { c: [-629.0, 272.3], deg: 14.6, rects: [[-23.5, 23.5, -6.8, 6.7, 7.8, 10.3]], rest: [4.4, 5.0] },
    w1040629367: { c: [-524.4, 220.0], deg: 14.6, rects: [[-5.9, 6.6, -4.9, 4.6, 6.0, 9.0]], rest: [3.6, 5.0] },
    w1040629370: { c: [-540.7, 296.8], deg: 14.6, rects: [[-27.2, 6.3, -11.8, 22.7, 5.6, 8.9], [6.3, 19.8, -10.8, 7.2, 5.6, 9.3], [-36.2, -27.2, -3.8, 23.2, 3.9, 5.6]], rest: [3.6, 5.0] },
  };
  function lagunitaCourt() {
    begin('lagunitaCourt');
    const r = ctx.rng(1934);
    for (const [id, T] of Object.entries(LAGCT)) {
      const b = byId.get(id); if (!b) continue;
      const modern = id === 'w518906030' || id === 'w917710378', wall = modern ? '#e9d7b2' : ['#ecd6a6', '#e8cf9c', '#efdcb4'][Math.floor(r() * 3)];
      const S = (h) => style({ wall, roof: '#b4573a', trim: modern ? '#5a4a3c' : '#f2e9d6', glass: '#3a4252', win: { type: 'punched', w: modern ? 1.6 : 1.1, h: modern ? 2.0 : 1.7, sp: modern ? 2.8 : 3.2, sill: 0.9 },
        floorH: h > 6 ? (h > 8.2 ? 3.0 : 3.5) : 3.4, base: { h: 0.5, col: '#cdb68c' }, cornice: null, eave: 0.6 });
      const { F, parts } = massing(b, T, S, { rest: 'low', gable: !modern, minRise: 1.2, eaveFix: 2.7 });
      // chimneys on the old houses; a green-awninged door with an iron balconette on the longest bar
      if (!modern && parts.length) {
        const [u0, u1, v0, v1] = parts[0].r, e = parts[0].eave, long = u1 - u0 > v1 - v0, cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
        put(F, box(long ? u1 - 2.2 : cu - 0.7, long ? u1 - 0.8 : cu + 0.7, e - 1, e + 3.6, long ? cv - 0.5 : v1 - 2.2, long ? cv + 0.5 : v1 - 0.8), '#e3caa0');
        const fu = long ? cu : u0, fv = long ? v0 : cv, gs = [], aw = [];
        if (long) { gs.push(box(fu - 1.2, fu + 1.2, 3.6, 3.7, fv - 0.9, fv), box(fu - 1.2, fu + 1.2, 3.7, 4.6, fv - 0.95, fv - 0.88)); aw.push(box(fu - 1.0, fu + 1.0, 2.5, 2.6, fv - 1.1, fv)); gs.push(box(fu - 0.6, fu + 0.6, 0, 2.3, fv - 0.04, fv)); }
        else { gs.push(box(fu - 0.9, fu, 3.6, 3.7, fv - 1.2, fv + 1.2), box(fu - 0.95, fu - 0.88, 3.7, 4.6, fv - 1.2, fv + 1.2)); aw.push(box(fu - 1.1, fu, 2.5, 2.6, fv - 1.0, fv + 1.0)); gs.push(box(fu - 0.04, fu, 0, 2.3, fv - 0.6, fv + 0.6)); }
        putAll(F, gs, '#3a3532'); putAll(F, aw, '#2f5a46');
      }
    }
  }

  // ---------------------------------------------------------------- the Row
  // Former fraternity/sorority and co-op houses along Mayfield Ave, Campus Drive East and Santa Ynez: big 2-3
  // storey houses, each its own style. The variant follows the research descriptor (south_east*.json: wood +
  // dark roof = Craftsman shingle, stucco + red tile = Spanish, pale + grey roof = Colonial/Tudor) and a seeded
  // palette, so neighbours never match. Every house gets a porch or loggia on the edge facing its street, a front
  // door, a chimney, and its own trim.
  const ROW = ROW_IDS;
  const ROW_STREETS = [[[-265, 514], [-180, 520], [-104, 525], [9, 534], [101, 534], [130, 607], [158, 663], [252, 771], [300, 818], [359, 874], [523, 1010]],
    [[77, 764], [105, 731], [134, 688], [158, 663], [193, 633], [236, 600], [314, 557], [379, 521], [430, 500], [473, 498], [558, 533], [644, 552], [701, 548], [734, 538]],
    [[466, 650], [387, 731], [300, 818], [256, 863], [214, 904]], [[-12, 424], [6, 491], [14, 521]], [[-155, 271], [-84, 290]]];
  const nearestStreet = p => { let best = null, bd = 1e9;
    for (const s of ROW_STREETS) for (let i = 0; i < s.length - 1; i++) { const [a, c] = [s[i], s[i + 1]], ex = c[0] - a[0], ez = c[1] - a[1], t = clamp(((p[0] - a[0]) * ex + (p[1] - a[1]) * ez) / (ex * ex + ez * ez), 0, 1), q = [a[0] + ex * t, a[1] + ez * t], d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < bd) { bd = d; best = q; } }
    return best; };
  const HOUSE = {
    craftsman: { w: ['#7a5a40', '#8b6a4a', '#6b5444', '#9a7b5a', '#5f6b55', '#6e6450'], r: ['#4f4b47', '#5d564e', '#6b4b3a', '#47504a'], t: ['#efe6d2', '#e8dcc0'], deck: '#8a7b68', door: ['#7a2a20', '#2f4a3a', '#3b2f28'] },
    spanish: { w: ['#efe2c8', '#f0d9b5', '#e9cfa8', '#f2e6d0', '#ecc7a5', '#f1dcc0', '#e7d3b9'], r: ['#b4573a', '#a94c33', '#bf6343'], t: ['#5a4030', '#f6efe2'], deck: '#b0563c', door: ['#5a3a26', '#2f4a3a'] },
    colonial: { w: ['#f2efe6', '#e9e2c8', '#dfe3d6', '#d6dfe2', '#f0e3b8', '#e6d6c2', '#cfd9cc', '#e3d7e0'], r: ['#55585c', '#4b4f55', '#6a6460', '#5d4e48'], t: ['#ffffff'], deck: '#b8b2a6', door: ['#8c1515', '#2c3e5a', '#2f4a3a', '#1f1f22'] },
    tudor: { w: ['#efe9dd', '#ebe3d2', '#e9e1cf', '#f0e6d0'], r: ['#4f4e4c', '#5c5650', '#4a4440'], t: ['#4b3a2c'], deck: '#9c9284', door: ['#4b3a2c', '#7a2a20'] },
    modern: { w: ['#8a6a4e', '#9a8068', '#7a6a58', '#a58f72', '#b9b2a2'], r: ['#5e5a52', '#4f4c47'], t: ['#e8e0d0', '#3d3a36'], deck: '#7c6a58', door: ['#c46a2a', '#2c3e5a', '#3d3a36'] },
  };
  function rowHouse(b, k) {
    const R = ctx.STYLES?.get(b.id), Ld = ctx.LIDAR?.[b.id], h = ctx.hashOf, pick = (l, s) => l[Math.floor(h(b.id + s) * l.length) % l.length];
    const mat = R?.walls?.material, rc = (R?.roof?.color ?? '').toLowerCase(), tile = /^#(b|a9|bf|ad)[0-9a-f]/.test(rc) && rc !== '#b9b2a2';
    let kind = mat === 'wood' ? ((R?.roof?.pitch_deg ?? 35) < 26 ? 'modern' : 'craftsman') : tile ? 'spanish' : (R?.windows?.frame === '#4b3a2c' ? 'tudor' : 'colonial');
    if (h(b.id + 'v') < 0.22) kind = ['craftsman', 'colonial', 'spanish', 'tudor', 'colonial'][Math.floor(h(b.id + 'k') * 5)]; // the Row is more varied than the research's 4 bins
    const P = R?.row; if (P?.kind && HOUSE[P.kind]) kind = P.kind; // photo-matched house (south_east.json "row": kind + real colours) beats the seeded palette
    const H = HOUSE[kind];
    const top = Ld?.h_max ?? 11, eave = clamp(Ld && Ld.h_eave >= 4.5 && Ld.roof !== 'complex' ? Ld.h_eave : top - 3.4, 4.6, 9.6);
    const floors = eave > 8 ? 3 : 2, fh = (eave - 0.6) / floors;
    const wall = P?.wall ?? pick(H.w, 'w'), trim = P?.trim ?? pick(H.t, 't'), roofC = P?.roof ?? pick(H.r, 'r');
    const S = style({ wall, roof: roofC, trim, glass: '#3f4a5c', win: { type: kind === 'spanish' && h(b.id + 'a') < 0.5 ? 'arched' : 'punched', w: kind === 'modern' ? 1.8 : 1.0, h: kind === 'modern' ? 1.6 : 1.55, sp: 2.4 + h(b.id + 's') * 1.2, sill: 0.85 },
      floorH: fh, floors: null, base: { h: 0.75, col: kind === 'craftsman' ? '#8a7b68' : kind === 'spanish' ? '#d8c2a0' : '#b8b0a2' }, cornice: kind === 'colonial' ? { h: 0.35, col: trim } : null, eave: kind === 'craftsman' ? 0.9 : 0.6,
      roofShape: kind === 'modern' && h(b.id + 'f') < 0.3 ? 'flat' : 'hip' });
    addBuilding(b.rings, eave, S, { id: b.id, idx: b.idx, ground: b.g, base: b.g - 1.5 });
    // the porch edge: long enough, facing the nearest street
    const es = edges(b.rings[0]), [cx, cz] = ctx.centroid(b.rings[0]), st = nearestStreet([cx, cz]) ?? [cx, cz - 10];
    let front = null, fs = -1e9;
    for (const e of es) { if (e.L < 4.5) continue; const dx = st[0] - e.m[0], dz = st[1] - e.m[1], dl = Math.hypot(dx, dz) || 1, s = (e.n[0] * dx + e.n[1] * dz) / dl * 10 + Math.min(e.L, 12) * 0.4 - dl * 0.05; if (s > fs) { fs = s; front = e; } }
    if (!front) return;
    const g = Math.min(b.g, heightAt(front.m[0] + front.n[0] * 2, front.m[1] + front.n[1] * 2) + 0.05), ch = chunk(cx, cz), Wf = { ...W0, ch, g };
    const M = EM(front.m, g, front.t), w = Math.min(front.L - 1.2, kind === 'tudor' ? 3.6 : 4 + h(b.id + 'p') * 5), d = kind === 'tudor' ? 1.8 : 2.6, ph = 0.55;
    const G = { deck: [], post: [], roof: [], trim: [], dark: [], door: [], stone: [], iron: [] };
    G.deck.push(box(-w / 2, w / 2, -0.4, ph, 0, d));
    for (let i = 0; i < 3; i++) G.deck.push(box(-1.1, 1.1, -0.4, ph - (i + 1) * 0.17, d + i * 0.32, d + (i + 1) * 0.32));
    G.door.push(box(-0.55, 0.55, ph, ph + 2.3, -0.02, 0.06)); G.trim.push(box(-0.75, 0.75, ph + 2.3, ph + 2.5, 0, 0.1), box(-0.75, -0.55, ph, ph + 2.3, 0, 0.08), box(0.55, 0.75, ph, ph + 2.3, 0, 0.08));
    const PT = ph + 2.75, np = Math.max(2, Math.round(w / 2.4));
    const postX = i => -w / 2 + 0.25 + (w - 0.5) * i / (np - 1);
    if (kind === 'colonial') {
      for (let i = 0; i < np; i++) G.post.push(cyl(postX(i), d - 0.3, 0.16, 0.13, ph, PT, 10));
      G.trim.push(box(-w / 2 - 0.15, w / 2 + 0.15, PT, PT + 0.35, -0.0, d + 0.1));
      if (h(b.id + 'b') < 0.5) { for (let i = 0; i <= Math.round(w / 0.5); i++) G.trim.push(box(-w / 2 + i * 0.5 - 0.03, -w / 2 + i * 0.5 + 0.03, PT + 0.35, PT + 1.15, d - 0.05, d + 0.05)); G.trim.push(box(-w / 2, w / 2, PT + 1.1, PT + 1.2, d - 0.08, d + 0.08)); }
      else G.roof.push(triGeo([[[-w / 2 - 0.3, PT + 0.35, d + 0.3], [w / 2 + 0.3, PT + 0.35, d + 0.3], [0, PT + 1.6, d + 0.3]]].concat(quadT([-w / 2 - 0.3, PT + 0.35, d + 0.3], [0, PT + 1.6, d + 0.3], [0, PT + 1.6, 0], [-w / 2 - 0.3, PT + 0.35, 0]), quadT([0, PT + 1.6, d + 0.3], [w / 2 + 0.3, PT + 0.35, d + 0.3], [w / 2 + 0.3, PT + 0.35, 0], [0, PT + 1.6, 0])), 0));
    } else if (kind === 'craftsman' || kind === 'tudor') {
      const steep = kind === 'tudor' ? 1.9 : 1.1;
      for (const i of [0, np - 1]) { const x = postX(i); if (kind === 'craftsman') { G.stone.push(box(x - 0.35, x + 0.35, ph, ph + 0.95, d - 0.65, d)); G.post.push(new THREE.CylinderGeometry(0.17, 0.26, PT - ph - 0.95, 4).rotateY(Math.PI / 4).translate(x, (PT + ph + 0.95) / 2, d - 0.32)); }
        else G.post.push(box(x - 0.12, x + 0.12, ph, PT, d - 0.42, d - 0.18)); }
      G.trim.push(box(-w / 2 - 0.1, w / 2 + 0.1, PT - 0.25, PT, d - 0.45, d - 0.15));
      const o = 0.45, A = [-w / 2 - o, PT, d + o], Bq = [w / 2 + o, PT, d + o], T = [0, PT + w / 2 * steep * 0.55 + 0.3, d + o];
      G.roof.push(triGeo([...quadT(A, T, [0, T[1], 0], [-w / 2 - o, PT, 0]), ...quadT(T, Bq, [w / 2 + o, PT, 0], [0, T[1], 0])], 1));
      G.trim.push(triGeo([[[-w / 2, PT, d + o - 0.05], [w / 2, PT, d + o - 0.05], [0, T[1] - 0.15, d + o - 0.05]]]));
      if (kind === 'tudor') { const ht = [], y0 = fh + 0.6; // half-timbering over the porch bay on the upper floor
        for (let x = -w / 2 - 1.5; x <= w / 2 + 1.5; x += 1.1) ht.push(box(x - 0.09, x + 0.09, y0, eave - 0.2, 0.0, 0.06));
        ht.push(box(-w / 2 - 1.6, w / 2 + 1.6, y0 - 0.1, y0 + 0.1, 0, 0.07), box(-w / 2 - 1.6, w / 2 + 1.6, eave - 0.3, eave - 0.1, 0, 0.07)); G.dark.push(...ht); }
    } else if (kind === 'modern') {
      for (let i = 0; i < np; i++) G.iron.push(box(postX(i) - 0.07, postX(i) + 0.07, ph, PT, d - 0.25, d - 0.11));
      G.trim.push(box(-w / 2 - 0.6, w / 2 + 0.6, PT, PT + 0.25, 0, d + 0.6));
    }
    if (kind === 'spanish') {
      // an arched loggia with a tile lean-to, and an iron balconette over the door
      arcade(Wf, [front.m[0] + front.t[0] * w / 2, front.m[1] + front.t[1] * w / 2], [front.m[0] - front.t[0] * w / 2, front.m[1] - front.t[1] * w / 2],
        { wall, roof: roofC, depth: 2.4, h: 3.4, span: w / 3, spring: 2.0, pw: 0.45, rise: 0.6, y: g, collide: true });
      G.iron.push(box(-0.9, 0.9, fh + 0.9, fh + 0.98, 0, 0.6), box(-0.9, 0.9, fh + 1.85, fh + 1.9, 0.55, 0.6), ...[-0.85, -0.4, 0, 0.4, 0.85].map(x => box(x - 0.025, x + 0.025, fh + 0.98, fh + 1.85, 0.56, 0.6)));
    } else for (let i = 0; i < np; i++) { const x = postX(i), p = [front.m[0] - front.t[0] * x + front.n[0] * (d - 0.3), front.m[1] - front.t[1] * x + front.n[1] * (d - 0.3)]; addSeg(p[0], p[1], p[0], p[1], 0.2); }
    // a cross gable on the street front (Craftsman, Tudor, Colonial): the gable wall in the facade plane and two roof
    // slopes running back into the main roof, so each house reads as a house and not a block
    if (kind !== 'modern' && front.L > 8.5) {
      const gw = Math.min(front.L * 0.45, kind === 'tudor' ? 6.5 : 8), gx = kind === 'colonial' ? 0 : (h(b.id + 'g') < 0.5 ? -1 : 1) * (front.L / 2 - gw / 2 - 0.6), pitch = kind === 'tudor' ? 1.15 : kind === 'spanish' ? 0.45 : 0.75;
      const y0 = eave + (b.g - g), rise = gw / 2 * pitch, ov = 0.45, back = Math.min(gw * 0.9, 7), gg = [], gr = [];
      gg.push(triGeo([[[gx - gw / 2, y0, 0.02], [gx + gw / 2, y0, 0.02], [gx, y0 + rise, 0.02]]]));
      gr.push(triGeo([...quadT([gx - gw / 2 - ov, y0 - ov * pitch, ov], [gx, y0 + rise, ov], [gx, y0 + rise, -back], [gx - gw / 2 - ov, y0 - ov * pitch, -back]),
        ...quadT([gx, y0 + rise, ov], [gx + gw / 2 + ov, y0 - ov * pitch, ov], [gx + gw / 2 + ov, y0 - ov * pitch, -back], [gx, y0 + rise, -back])], 1));
      putAll(Wf, at(gg, M), wall); putAll(Wf, at(gr, M), roofC);
      const z = ov + 0.02, L0 = [gx - gw / 2 - ov, y0 - ov * pitch], T0 = [gx, y0 + rise], R0 = [gx + gw / 2 + ov, y0 - ov * pitch];
      const tr = [triGeo([...quadT([L0[0], L0[1] - 0.3, z], [T0[0], T0[1] - 0.3, z], [T0[0], T0[1], z], [L0[0], L0[1], z]), ...quadT([T0[0], T0[1] - 0.3, z], [R0[0], R0[1] - 0.3, z], [R0[0], R0[1], z], [T0[0], T0[1], z])])]; // bargeboards
      putAll(Wf, at(tr, M), kind === 'tudor' ? '#3b2f26' : trim);
      // a window or vent in the gable, half-timbering on Tudor gables
      const gv = [box(gx - 0.5, gx + 0.5, y0 + rise * 0.18, y0 + rise * 0.18 + Math.min(1.2, rise * 0.5), 0.02, 0.07)];
      if (kind === 'tudor') for (const s of [-1, 1]) gv.push(box(gx + s * gw * 0.22 - 0.08, gx + s * gw * 0.22 + 0.08, y0, y0 + rise * 0.5, 0.02, 0.08));
      putAll(Wf, at(gv, M), kind === 'tudor' ? '#3b2f26' : '#46505e');
    }
    // a chimney on a side edge (brick, or stucco on Spanish houses), rising past the ridge
    const side = es.filter(e => e.L > 4 && Math.abs(e.n[0] * front.n[0] + e.n[1] * front.n[1]) < 0.35).sort((p, q) => q.L - p.L)[0];
    if (side) {
      const x = (h(b.id + 'c') - 0.5) * side.L * 0.5, Mc = EM(side.m, g, side.t), ctop = Math.max(top, eave + 2.5) + 0.9;
      putAll(Wf, at([box(x - 0.75, x + 0.75, 0, ctop, -0.2, 0.75), box(x - 0.85, x + 0.85, ctop, ctop + 0.18, -0.3, 0.85)], Mc), kind === 'spanish' ? wall : kind === 'modern' ? '#6e6a64' : '#8e4a3a');
      addSeg(...side.m.map((v, i) => v + side.n[i] * 0.3 - side.t[i] * x), ...side.m.map((v, i) => v + side.n[i] * 0.3 - side.t[i] * x), 0.6);
    }
    for (const [key, col] of [['deck', kind === 'spanish' ? '#b0563c' : H.deck], ['post', kind === 'colonial' ? '#ffffff' : trim], ['roof', roofC], ['trim', trim], ['dark', '#3b2f26'], ['door', P?.door ?? pick(H.door, 'd')], ['stone', '#8a7b6a'], ['iron', '#2e2c2a']])
      if (G[key].length) putAll(Wf, at(G[key], M), col);
    count(0); void k;
  }
  function row() { begin('row'); ROW.forEach((id, k) => { const b = byId.get(id); if (b) try { rowHouse(b, k); } catch (e) { console.error('row house', id, e); } }); }

  // ---------------------------------------------------------------- café patio: Tresidder (Coupa's is in coupaGreen)
  // Commons "Stanford University red umbrellas.jpg": teak tables under deep red market umbrellas.
  function patios() {
    begin('patios');
    const spots = [
      { c: [-28, 335], pts: [[0, -16], [4, -10], [0, -4], [4, 2], [0, 8], [4, 14], [8, -4], [8, 8]] }, // Tresidder, the plaza side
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
    units(60, 110, 167.3, 178.5, 2.4, 2.4, () => BS, WALKT, 0.03);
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
  // seen across the green. The west one shows its smooth convex back; the east one its hollow face with a riveted
  // raised rim and a column of round bosses.
  function amulets() {
    begin('amulets');
    const cx = 227.6, cz = 247.6, F = frame(cx, cz, 15, minH(cx, cz, 3.5)), TEAL = ['#4a7f6b', '#95c8ae', 0, 5.4];
    // plinth slab and its low step on the south (steps) side
    put(F, box(-4.6, 4.6, -0.3, 0.32, -2.4, 2.4), ['#bdb6a8', '#d6d0c3', -0.3, 0.32]); solid(F, -4.6, 4.6, -2.4, 2.4);
    put(F, box(-1.6, 1.6, -0.3, 0.16, 2.4, 2.9), '#cfc8ba');
    // a pod: an ellipsoid of length len along +y, widest a third of the way up, flattened through its thickness
    const pod = (hollow) => {
      const g = new THREE.SphereGeometry(1, 14, 10), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const t = (y + 1) / 2, w = 1.1 * (0.78 + 0.42 * Math.sin(Math.PI * Math.pow(t, 0.8)) - 0.3 * t);
        const x0 = x; x *= w; z *= 0.42;
        if (hollow && z > 0) z = -z * 0.25 + 0.08 * (1 - x0 * x0); // dished face, rim stands proud
        p.setXYZ(i, x, y * 2.9 + 2.9, z);
      }
      g.computeVertexNormals();
      return g;
    };
    const lean = 0.62, base = 3.05, gs = [], dk = [];
    // west pod (smooth back toward the viewer) and east pod (hollow face toward the viewer, i.e. south)
    const west = pod(false).rotateZ(-lean).translate(-base, 0.0, 0), east = pod(true).rotateZ(lean).translate(base, 0.0, 0);
    gs.push(west, east);
    // bosses in the east pod's dish: short open rings along its spine
    for (let k = 0; k < 5; k++) {
      const s = 0.9 + k * 0.85, r = 0.32 - k * 0.02;
      const ring = new THREE.CylinderGeometry(r, r, 0.22, 10, 1, true).rotateX(Math.PI / 2).translate((k % 2 ? 0.28 : -0.22), s, 0.06);
      gs.push(ring.rotateZ(lean).translate(base, 0, 0));
      dk.push(new THREE.CircleGeometry(r * 0.92, 10).translate((k % 2 ? 0.28 : -0.22), s, 0.02).rotateZ(lean).translate(base, 0.18, 0));
    }
    // the hollow pod's raised rim: one tube round its outline (the photo's riveted edge)
    const podW = t => 1.1 * (0.78 + 0.42 * Math.sin(Math.PI * Math.pow(t, 0.8)) - 0.3 * t), rimPts = [];
    for (let i = 0; i < 28; i++) {
      const a = i / 28 * Math.PI * 2, y = Math.sin(a), x = Math.cos(a) * podW((y + 1) / 2);
      rimPts.push(new V3(x, y * 2.9 + 2.9, 0.1));
    }
    const rim = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rimPts, true), 28, 0.1, 4, true).rotateZ(lean).translate(base, 0.18, 0);
    // low concrete posts and a timber top rail along the platform's north edge, overlooking the green
    const rail = [], railTop = [box(-8, 8, 0.86, 0.96, -4.42, -4.18)];
    for (let u = -8; u <= 8.01; u += 2.67) rail.push(box(u - 0.14, u + 0.14, -0.3, 0.86, -4.44, -4.16));
    addSeg(...F.P(-8, -4.3), ...F.P(8, -4.3), 0.15);
    putAll(F, rail, '#bdb6a6'); putAll(F, railTop, '#8d6c49'); put(F, rim, '#a4d2ba');
    // lift so the feet sink a little into the plinth top
    putAll(F, gs.map(g => g.translate(0, 0.18, 0)), TEAL); putAll(F, dk, '#5a8e79');
    post(F, -base + 0.3, 0, 0.9); post(F, base - 0.3, 0, 0.9);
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
    const R0 = 15.2, cv = -22.3, N = 14, HD = 21.4, st = [];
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
        fins.push(new THREE.BoxGeometry(0.3, HD - 4.9, 0.85).rotateY(ang).translate(p[0], 4.5 + (HD - 4.9) / 2, p[1]));
      }
    }
    putAll(F, fins, ['#a07e5a', '#cdae88', 4.5, HD]);
    putAll(F, st.map(p => box(p[0] - 0.09, p[0] + 0.09, 0, HD - 0.4, p[1] - 0.09, p[1] + 0.09)), '#1d232a'); // a mullion on every facet joint
    // the bar: one deep-eaved hip over all of it, narrower glazed end blocks set under the eave
    const HB = 19.6, SB = (x = {}) => style({ wall: BUFF, roof: TILE, trim: '#eee5d2', glass: '#2e3a4a', win: { type: 'punched', w: 1.25, h: 2.7, sp: 2.3, sill: 0.7 }, floorH: 3.9, ground: 'same', base: { h: 0.7, col: '#cdbb98' }, cornice: null, ...x });
    const SG = SB({ win: { type: 'curtain_wall', w: 1.5, h: 3.4, sp: 3.0, sill: 0 }, glass: '#334457', trim: INK, base: null });
    block(F, -26.4, 26.1, 3.2, 29.0, HB, SB(), 'none');
    block(F, -36.2, -26.4, 6.8, 25.2, HB, SG, 'none');
    block(F, 26.1, 36.4, 8.9, 25.6, HB, SG, 'none');
    hip(F, -36.2, 36.4, 3.2, 29, HB - 0.1, 5.2, TILE, 1.6);
    ctx.walls(F.ch, offsetRing(ccw(F.R(-36.2, 36.4, 3.2, 29)), 1.6, 1), 1, g + HB - 0.5, g + HB - 0.1, g, col3('#5b4637')); count(8);
    const FG = FX({ type: 'curtain_wall', w: 1.5, h: 3.4, sp: 3.0, fh: 3.9, glass: '#334457', trim: INK });
    face(F, [-26.4, 3.08], [-0.2, 3.08], 0.1, HB, BUFF, FG, 0);    // courtyard face, south of the Hive
    face(F, [13.8, 3.08], [26.1, 3.08], 0.1, HB, BUFF, FG, 0);     // and north of it
    face(F, [3.3, 29.09], [-3.3, 29.09], 0.1, HB, BUFF, FX({ type: 'curtain_wall', w: 1.5, h: 3.4, sp: 2.2, fh: 3.9, glass: '#364a5e', trim: '#3a4048' }), 0); // Lomita entrance slot
    const pier = [], row = (a, c, n, sp = 3.0, w = 0.7, d = 0.8) => {
      const L = Math.hypot(c[0] - a[0], c[1] - a[1]), t = [(c[0] - a[0]) / L, (c[1] - a[1]) / L], k = Math.max(0, Math.floor((L - 1) / sp)), off = (L - k * sp) / 2, ang = -Math.atan2(t[1], t[0]);
      for (let j = 0; j <= k; j++) { const s = off + j * sp; pier.push(new THREE.BoxGeometry(w, HB, d).rotateY(ang).translate(a[0] + t[0] * s + n[0] * d / 2, HB / 2, a[1] + t[1] * s + n[1] * d / 2)); }
    };
    row([-36.2, 6.8], [-36.2, 25.2], [-1, 0]); row([-36.2, 6.8], [-26.4, 6.8], [0, -1]); row([-36.2, 25.2], [-26.4, 25.2], [0, 1]);
    row([36.4, 8.9], [36.4, 25.6], [1, 0]); row([26.1, 8.9], [36.4, 8.9], [0, -1]); row([26.1, 25.6], [36.4, 25.6], [0, 1]);
    row([-26.4, 3.08], [-0.2, 3.08], [0, -1]); row([13.8, 3.08], [26.1, 3.08], [0, -1]);
    for (const u of [-26.4, 26.1]) for (const v of [3.2, 29]) pier.push(box(u - 0.2, u + 0.2, 0, HB, v - 0.2, v + 0.2)); // corner pilasters
    putAll(F, pier, ['#cdbc9a', '#e3d4b4', 0, HB]);
    // the Hive: glass both ways, the red stair crossing behind it floor by floor
    const HH = 21.0, FH = FX({ type: 'curtain_wall', w: 1.5, h: 3.6, sp: 2.4, fh: 4.25, glass: '#3d5670', trim: INK });
    face(F, [-0.2, 3.2], [-0.2, -7.1], -1, HH, INK, FH, 0);
    face(F, [13.8, -7.1], [13.8, 3.2], -1, HH, INK, FH, 0);
    put(F, box(-0.2, 13.8, HH - 0.3, HH, -7.1, 3.2), '#3a4048');
    const red = [];
    for (const [u, nu] of [[-0.27, -1], [13.87, 1]]) for (let f = 0; f < 4; f++) {
      const y0 = 0.6 + f * 4.25, y1 = y0 + 4.25, nrm = [nu, 0, 0];
      red.push(beam([u, y0, -5.8], [u, y1, 1.9], 0.55, 0.05, nrm), beam([u, y0, 1.9], [u, y1, -5.8], 0.55, 0.05, nrm), beam([u, y1, -6.3], [u, y1, 2.4], 0.3, 0.05, nrm));
    }
    putAll(F, red, '#c32a2e');
    // brick court with white umbrellas, south of the Hive
    // brick follows the ground on a 1 m grid: the real court is sunken, this ground is a ridge, and a level slab read as a plinth
    const lay = (u, v) => [u, gy(F, u, v) + 0.1, v], off = (u, v) => u < -18 ? v < -13.8 : Math.hypot(u + 2.7, v - cv) < R0 + 0.4 && u < 0 && v < 0, br = [];
    for (let u = -26; u < -0.3; u++) for (let v = -14; v < 3; v++) if (!off(u + 0.5, v + 0.5)) br.push(...quadT(lay(u, v), lay(u + 1, v), lay(u + 1, v + 1), lay(u, v + 1)));
    put(F, triGeo(br, 1), '#a65a43');
    const ug = [], uc = [];
    for (const [u, v] of [[-5, -2], [-10, -1], [-15, 0], [-20, -2], [-9, -5.5], [-21, -8]]) umbrella(ug, uc, u, v, gy(F, u, v) + 0.1, 1.35);
    putAll(F, ug, '#d8d2c6'); putAll(F, uc, '#f1ece2');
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
      // the entrance canopy on the core's east face, with its name band
      put(F, box(53.2, 54.8, 3.4, 3.8, -60, -52), '#d0d4d6'); putAll(F, [...'DAVID PACKARD ELECTRICAL ENGINEERING'].flatMap((l, i, all) => { const v = -56 + (i - (all.length - 1) / 2) * 0.21; return l === ' ' ? [] : [box(54.8, 54.84, 3.5, 3.7, v - 0.05, v + 0.05)]; }), '#59626b');
      // trabeated arcade stepping south into Via Pueblo / the quad
      const parts = [];
      for (let i = 0; i <= 14; i++) { const u = -5 + i * 4.6; parts.push(box(u - 0.4, u + 0.4, 0, 4.2, -21.6, -20.8)); post(F, u, -21.2, 0.45); }
      parts.push(box(-5.5, 60, 4.2, 4.9, -22.2, -20.4));
      putAll(F, parts, '#d3bf98');
    }
  }

  const builders = [greenLibrary, greenEast, oldUnion, clockTower, tresidder, bookstore, fountains, memAud, cubberley, gseRaikes, gseBarnum, gseCourt, engQuad, engNeighbours, bingHall, cantor, rodin, clark, encina, meyerGreen,
    lathrop, littlefield, lawSchool, afdc, floMo, wilbur, stern, roble, windhover, lagunitaCourt, row, patios, seqWest, huangRotundaDetail, engQuadGround, clarkStairs, braun, coupaGreen, amulets, coda, hewlettPackard];
  for (const f of builders) { try { f(); } catch (e) { console.error('campus landmark failed', f.name, e); } }
  globalThis.campusStats = { tris: Math.round(tris), ...stats }; // hand geometry only (addBuilding walls/roofs not counted)
  return { solids: [] };
}
