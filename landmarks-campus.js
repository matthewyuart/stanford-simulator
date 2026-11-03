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
  'w232805722', 'w232805663', // Memorial Auditorium, Cubberley
  'w81794792', 'w81794794', 'w232841885', 'w232841933', 'w81794793', // Huang, Spilker, Gates, Packard, Y2E2
  'w205182889', 'r12236339', 'w158630340', // Bing Concert Hall, Cantor Arts Center, Clark Center
  'w232841906', 'w232841915', 'w232841954', // Encina Hall west, centre, east
  // second wave
  'w232805685', 'w232805717', 'w232805735', 'w333374283', 'r3126352', // Lathrop, Littlefield, Law, Arrillaga Dining, FloMo
  'w343020505', 'w343020506', 'w343020507', 'w182440069', 'w30775908', 'w182440070', 'w30775913', 'w182440071', 'w31711622', // Wilbur houses + dining
  'r22862', 'w232805733', // Stern, Roble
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
    const x = 118.5, z = 158.4, F = frame(x, z, 14.6, heightAt(x, z)), C = '#d8c49c', T = '#e6d7b8', gs = [], dk = [];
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
        pg.push(box(u - 0.25, u + 0.25, 0, 3.1, v - 0.25, v + 0.25)); post(F, u, v, 0.28);
      }
      if (along === 'v') { for (const u of [u0, u1]) pg.push(box(u - 0.2, u + 0.2, 3.1, 3.5, v0 - 0.4, v1 + 0.4)); for (let k = 0; k <= (v1 - v0) / 1.6; k++) pg.push(box(u0 - 0.6, u1 + 0.6, 3.5, 3.72, v0 + k * 1.6 - 0.1, v0 + k * 1.6 + 0.12)); }
      else { for (const v of [v0, v1]) pg.push(box(u0 - 0.4, u1 + 0.4, 3.1, 3.5, v - 0.2, v + 0.2)); for (let k = 0; k <= (u1 - u0) / 1.6; k++) pg.push(box(u0 + k * 1.6 - 0.1, u0 + k * 1.6 + 0.12, 3.5, 3.72, v0 - 0.6, v1 + 0.6)); }
    };
    P(2.3, 4.7, 2.2, 18.6, 5, 'v'); P(-5.0, 1.6, 4.2, 7.4, 2, 'u');
    putAll(F, pg, '#e4d6b6');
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
  // once switched on), from fountain-presets.js through fountains.js; tuned in fountainlab.html. Each basin sits on
  // the highest ground under it (so the slope never covers the water) with walls down to the lowest (never floats).
  function fountains() {
    begin('fountains');
    const ring = (x, z, r) => [heightAt(x, z), ...Array.from({ length: 18 }, (_, i) => { const a = i < 12 ? i * Math.PI / 6 : i * Math.PI / 3, k = i < 12 ? r : r / 2; return heightAt(x + Math.cos(a) * k, z + Math.sin(a) * k); })]; // rim + half radius
    for (const P of Object.values(FOUNTAINS.fountains)) {
      if (!P.on) continue;
      const hs = ring(P.x, P.z, (P.basin.r + P.basin.lip) * Math.max(1, P.basin.stretch ?? 1)), hi = Math.max(...hs), lo = Math.min(...hs);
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

  // Cubberley Education Building (1938): buff stucco, three storeys under tile hips on an E plan, with a taller
  // entrance block on the west (Lasuen Mall / Clock Tower) side that carries the arched entry.
  function cubberley() {
    const b = byId.get('w232805663'); if (!b) return;
    begin('cubberley');
    const F = frame(161, 115, 14.6, b.g), W = '#dcc499', TR = '#eadcbc';
    const S = (o = {}) => style({ wall: W, roof: '#b4573a', trim: TR, glass: '#414a5c', win: { type: 'punched', w: 1.3, h: 2.1, sp: 3.1, sill: 1.0 }, floorH: 3.8, base: { h: 0.8, col: '#c9b089' }, cornice: { h: 0.5, col: TR }, ...o });
    addBuilding(b.rings, 11.5, S(), { id: b.id, idx: b.idx, ground: b.g });
    block(F, -16, -8, -13, 11, 15, S({ win: { type: 'arched', w: 1.6, h: 3.2, sp: 3.6, sill: 7.6 }, floorH: 15 }), { hip: 3 });
    // west entrance: three tall arches on the raised block's front
    face(F, [-16.05, 11], [-16.05, -13], 0, 7.2, W, FX({ type: 'none', fh: 7.2, ground: 'arcade', arcade: { span: 4.4, spring: 3.6 }, glass: '#414a5c' }));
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
    // the rotunda: pale limestone octagon, glass bays with bronze frames, a corten balcony, a top-floor arched loggia
    const oct = [[21.4, 71.5], [35.2, 71.7], [43, 79.4], [43, 90], [34.8, 98.1], [21.9, 97.7], [13.5, 89.5], [13.7, 79]];
    const LIME = '#e6dfcf', H = 17.2;
    addBuilding([oct.map(p => Fh.P(...p))], H, style({ wall: LIME, roof: '#d9d4c8', trim: '#5a4436', glass: '#2f3644', win: { type: 'grid', w: 3.6, h: 3.0, sp: 8, sill: 0.6 }, floorH: 4.2,
      ground: 'glass', base: null, cornice: { h: 0.6, col: '#f1ece1' } }), { ground: Fh.g, roof: 'flat' });
    const cu = 28.25, cv = 84.8, gs = [], dk = [], rust = [];
    for (let i = 0; i < 8; i++) {
      const a = oct[i], b = oct[(i + 1) % 8], L = Math.hypot(b[0] - a[0], b[1] - a[1]), mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], out = [-t[1], t[0]];
      const sign = (mid[0] - cu) * out[0] + (mid[1] - cv) * out[1] > 0 ? 1 : -1, n = [out[0] * sign, out[1] * sign];
      const M = local([mid[0] + n[0] * 0.03, mid[1] + n[1] * 0.03, 0], [-n[1] * -1, n[0] * -1]); // x along the face, z out
      const wide = L > 12;
      // top loggia: an arched dark opening with a railing line
      const w = wide ? 7.2 : 5.0, sh = new THREE.Shape(); sh.moveTo(-w / 2, 12.6); sh.lineTo(w / 2, 12.6); sh.lineTo(w / 2, 14.4); sh.absarc(0, 14.4, w / 2, 0, Math.PI, false); sh.closePath();
      if (14.4 + w / 2 > H - 0.4) { sh.curves.length = 0; }
      const shp = new THREE.Shape(); const top = Math.min(H - 0.7, 14.4 + w / 2), sp = top - (w / 2) * 0.55;
      shp.moveTo(-w / 2, 12.6); shp.lineTo(w / 2, 12.6); shp.lineTo(w / 2, sp); shp.quadraticCurveTo(w / 2, top, 0, top); shp.quadraticCurveTo(-w / 2, top, -w / 2, sp); shp.closePath();
      dk.push(new THREE.ShapeGeometry(shp, 6).applyMatrix4(M));
      gs.push(box(-w / 2, w / 2, 13.55, 13.65, 0.02, 0.12).applyMatrix4(M), box(-w / 2 - 0.1, w / 2 + 0.1, 12.45, 12.7, 0, 0.35).applyMatrix4(M));
      if (wide && i % 2 === 0) rust.push(box(-w / 2, w / 2, 4.3, 4.75, 0, 1.4).applyMatrix4(M));
    }
    putAll(Fh, dk, '#3a3d48'); putAll(Fh, gs, '#e9e5dc'); putAll(Fh, rust, '#8a4b2e');
    // freestanding arcades: stone piers carrying a thin pale fabric canopy
    const colon = (u0, u1, v0, v1) => {
      const n = Math.round((u1 - u0) / 6.2), parts = [];
      for (let i = 0; i <= n; i++) for (const v of [v0, v1]) { const u = u0 + (u1 - u0) * i / n; parts.push(box(u - 0.45, u + 0.45, 0, 4.4, v - 0.45, v + 0.45)); post(F, u, v, 0.5); }
      for (const v of [v0, v1]) parts.push(box(u0 - 0.5, u1 + 0.5, 4.4, 4.75, v - 0.35, v + 0.35));
      putAll(F, parts, '#cdb68c');
      put(F, box(u0 - 0.8, u1 + 0.8, 4.75, 4.85, v0 - 0.8, v1 + 0.8), '#f1eee6');
    };
    colon(-28, 70, 27, 31.5); colon(-28, 11, 102, 106.5); colon(46, 70, 102, 106.5);
  }

  // Gates (RAMSA 1996), Packard, Y2E2: the SEQ's other faces, restyled on their own footprints and baked roofs.
  function engNeighbours() {
    begin('engNeighbours');
    const gb = byId.get('w232841885'), pb = byId.get('w232841933'), yb = byId.get('w81794793');
    if (gb) addBuilding(gb.rings, 16.6, style({ wall: '#dcc59b', roof: '#b4573a', trim: '#e6d4ae', glass: '#3f4859', win: { type: 'punched', w: 1.3, h: 2.0, sp: 2.9, sill: 1.0 }, floorH: 3.9,
      base: { h: 1.2, col: '#c8ad7e' }, cornice: { h: 0.6, col: '#e6d4ae' }, ground: 'arcade', arcade: { span: 4.0, spring: 3.0 } }), { id: gb.id, idx: gb.idx, ground: gb.g });
    if (pb) {
      addBuilding(pb.rings, 14, style({ wall: '#dcc8a2', roof: '#cfc6b4', trim: '#9aa29a', glass: '#4a6074', win: { type: 'curtain_wall', w: 3, h: 3.6, sp: 3.0, sill: 0 }, floorH: 4.4, ground: 'glass', base: null, cornice: { h: 0.6, col: '#e8dcc0' } }),
        { ground: pb.g, roof: 'flat' });
      const Fp = frame(-360, -170, 14.6, pb.g);
      block(Fp, 2, 46, -60, -32, 17.2, style({ wall: '#e3d3b0', roof: '#cfc6b4', trim: '#e8dcc0', glass: '#4a6074', win: { type: 'ribbon', w: 2, h: 1.6, sp: 4, sill: 0.4 }, floorH: 3.2 }), 'flat', 14);
      // trabeated arcade stepping south into Via Pueblo / the quad
      const parts = [];
      for (let i = 0; i <= 14; i++) { const u = -5 + i * 4.6; parts.push(box(u - 0.4, u + 0.4, 0, 4.2, -21.6, -20.8)); post(Fp, u, -21.2, 0.45); }
      parts.push(box(-5.5, 60, 4.2, 4.9, -22.2, -20.4));
      putAll(Fp, parts, '#d3bf98');
    }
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
  // Ivy (Roble): the wall itself turns ivy-green bay by bay, as an overlay 4 cm proud of the facade that carries the
  // same window layout (u measured from the parent edge's first bay, as walls() lays it out: count = floor((L-1)/sp),
  // offset o = (L - count*sp)/2), so the windows peep through the leaves. Heights random-walk from bay to bay and
  // the top edge billows with leafy scallops.
  function ivy(ch, e, g, top, fx, r, { cover = 0.85, col = ['#4a6b38', '#6f9548'] } = {}) {
    const sp = fx.F[3], k = Math.max(0, Math.floor((e.L - 1) / sp)), o = (e.L - k * sp) / 2, n = [e.n[0], 0, e.n[1]], c0 = col3(col[0]), c1 = col3(col[1]);
    const cut = [0, ...Array.from({ length: k + 1 }, (_, i) => o + i * sp), e.L].filter((v, i, a) => i === 0 || v - a[i - 1] > 0.05);
    let hh = top * (0.4 + r() * 0.5); const caps = [];
    for (let i = 0; i < cut.length - 1; i++) {
      hh = clamp(hh + (r() - 0.5) * 4.5, 0, top - 0.6); if (r() > cover || hh < 1.2) continue;
      const s0 = cut[i], s1 = cut[i + 1], P = s => [e.a[0] + e.t[0] * s + e.n[0] * 0.04, e.a[1] + e.t[1] * s + e.n[1] * 0.04], A = P(s0), Bq = P(s1), y1 = g + hh;
      const mix = t => c0.map((v, j) => v + (c1[j] - v) * t), cb = mix(0), ct = mix(hh / top);
      const V = (p, y, s, c) => [[p[0], y, p[1]], [s - o, y - g]];
      // two tris with per-vertex colour: push them as two calls so the gradient survives (tri takes one colour)
      tri(ch, [V(A, g - 1, s0), V(Bq, g - 1, s1), V(Bq, y1, s1)], n, ct, [0, 0, top, k * sp], fx);
      tri(ch, [V(A, g - 1, s0), V(Bq, y1, s1), V(A, y1, s0)], n, ct, [0, 0, top, k * sp], fx);
      count(2);
      const m = Math.max(1, Math.round((s1 - s0) / 0.9));
      for (let j = 0; j < m; j++) { const sc = s0 + (j + 0.5) * (s1 - s0) / m, rr = (s1 - s0) / m * (0.55 + r() * 0.25); caps.push(new THREE.CircleGeometry(rr, 7, 0, Math.PI).translate(e.L / 2 - sc, hh - 0.05, 0.045)); }
    }
    if (caps.length) putAll({ ...W0, ch }, at(caps, EM(e.m, g, e.t)), col[1]);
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
    for (const [e] of longest) { // slatted pergola entries between deep orange-red fins, the dark breezeway behind
      const M = EM(e.m, b.g, e.t);
      fin.push(...at([box(-2.6, -2.2, 0, 3.7, 0, 3.4), box(2.2, 2.6, 0, 3.7, 0, 3.4), box(-2.6, 2.6, 3.7, 3.9, 0, 3.4)], M));
      for (let k = 0; k < 7; k++) slat.push(...at([box(-2.2, 2.2, 3.45, 3.62, 0.35 + k * 0.45, 0.47 + k * 0.45)], M));
      dk.push(...at([box(-1.7, 1.7, 0.05, 2.9, -0.6, 0.03)], M));
      rail.push(...at([box(-2.1, -2.06, 0, 0.95, 0.4, 3.3), box(2.06, 2.1, 0, 0.95, 0.4, 3.3)], M)); // ramp rails
      for (const x of [-2.4, 2.4]) { const p = wp(e, x, 0.2), q = wp(e, x, 3.4); addSeg(p[0], p[1], q[0], q[1]); }
    }
    const WC = { ...W0, ch };
    putAll(WC, band, SAGE); putAll(WC, fas, FASC); putAll(WC, fin, DEEP); putAll(WC, slat, '#f2ede4'); putAll(WC, dk, '#4a3a34'); putAll(WC, rail, RAIL); putAll(WC, slab, '#d9795a');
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
  // Roble: Commons "View of Roble Hall.jpg", "Roble Hall … August 16 2022.jpg": a three-storey H of warm tan
  // stucco smothered in ivy, white-sashed windows, a central round-arched doorway with a balcony, low hips.
  function roble() {
    const b = byId.get('w232805733'); if (!b) return;
    begin('roble');
    const S = style({ wall: '#c8ad86', roof: '#a9533a', trim: '#f4f0e6', glass: '#3c4250', win: { type: 'punched', w: 1.15, h: 1.9, sp: 2.7, sill: 0.9 }, floorH: 3.7, base: { h: 1.2, col: '#a99172' }, cornice: { h: 0.5, col: '#ddcaa7' }, eave: 0.9 });
    addBuilding(b.rings, 11.8, S, { idx: b.idx, ground: b.g, base: b.g - 1.5 });
    const r = ctx.rng(1918), es = edges(b.rings[0]), ch = chunk(...b.rings[0][0]);
    const fx = facadeOf(S, 11.8);
    for (const e of es) if (e.L > 4) ivy(ch, e, b.g, 11.8, fx, r, { cover: 0.72 });
    // entrance: the north-facing edge nearest the centroid's x gets the arched door, steps and balcony
    const [cx] = ctx.centroid(b.rings[0]), front = es.filter(e => e.n[1] < -0.85 && e.L > 8).sort((p, q) => Math.abs(p.m[0] - cx) - Math.abs(q.m[0] - cx))[0];
    if (front) {
      const M = EM(front.m, b.g, front.t), tg = [], dk = [];
      tg.push(box(-2.2, -1.5, 0, 4.4, 0, 0.45), box(1.5, 2.2, 0, 4.4, 0, 0.45), box(-2.4, 2.4, 4.4, 4.9, 0, 0.55));
      tg.push(new THREE.RingGeometry(1.15, 1.5, 12, 1, 0, Math.PI).translate(0, 2.9, 0.47));
      tg.push(box(-2.0, 2.0, 4.9, 5.05, 0, 1.2), ...[-1.9, -0.95, 0, 0.95, 1.9].map(x => box(x - 0.05, x + 0.05, 5.05, 5.95, 1.1, 1.2)), box(-2.0, 2.0, 5.9, 6.0, 1.1, 1.2));
      for (let i = 0; i < 4; i++) tg.push(box(-2.6, 2.6, -0.3, 0.18 * (i + 1), 0, 0.4 * (4 - i)));
      const dsh = new THREE.Shape(); dsh.moveTo(-1.15, 0.7); dsh.lineTo(1.15, 0.7); dsh.lineTo(1.15, 2.9); dsh.absarc(0, 2.9, 1.15, 0, Math.PI, false); dsh.closePath();
      dk.push(new THREE.ShapeGeometry(dsh, 8).translate(0, 0, 0.03));
      putAll({ ...W0, ch }, at(tg, M), '#efe8da'); putAll({ ...W0, ch }, at(dk, M), '#4a3a2e');
    }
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

  // ---------------------------------------------------------------- café patios: Coupa (Green Library) and Tresidder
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
  function huangRotundaDetail() {
    const hb = byId.get('w81794792'); if (!hb) return;
    begin('huangDetail');
    const Fh = frame(-360, -170, 14.6, hb.g), oct = [[21.4, 71.5], [35.2, 71.7], [43, 79.4], [43, 90], [34.8, 98.1], [21.9, 97.7], [13.5, 89.5], [13.7, 79]];
    const ring = oct.map(p => Fh.P(...p)), o = ccw(ring), ch = Fh.ch;
    for (let y = 1.25; y < 12.4; y += 1.25) ctx.walls(ch, offsetRing(o, 0.03, 1), 1, hb.g + y, hb.g + y + 0.06, hb.g, col3('#c9bea6'));
    ctx.walls(ch, offsetRing(o, 0.12, 1), 1, hb.g - 1, hb.g + 0.9, hb.g, col3('#bfb39b'));    // a darker plinth
    count(o.length * 22);
    // corner piers standing proud, catching the light on one cheek and the shade on the other
    const gs = [];
    for (let i = 0; i < 8; i++) { const p = oct[i], q = oct[(i + 7) % 8], r2 = oct[(i + 1) % 8], cu = 28.25, cv = 84.8, dn = Math.hypot(p[0] - cu, p[1] - cv), nu = (p[0] - cu) / dn, nv = (p[1] - cv) / dn;
      gs.push(new THREE.BoxGeometry(1.5, 16.4, 0.9).rotateY(-Math.atan2(nv, nu) + Math.PI / 2).translate(p[0] + nu * 0.25, 8.2, p[1] + nv * 0.25)); void q; void r2; }
    putAll(Fh, gs, ['#d3c7ad', '#e6dcc6', 0, 16]);
  }
  // ---------------------------------------------------------------- SEQ ground: Huang sunken court, road cut, footbridge
  // Esri/Maxar satellite + 3DEP LiDAR: east of the rotunda the quad drops ~4.6 m into a paved court on Huang's
  // lower level, reached by a long stair on its north side and six planted terraces stepping down from the east
  // lawn; south of Huang a service road runs in a cut into a loading dock, and a walled concrete footbridge
  // (u 81.6-86.2) carries the walk from Huang's east garden over it to the plaza to the south. stanford.js SEQ_SUNK
  // grades the ground to these levels (never above them); this lays the slabs, walls, steps and bridge on it.
  function engQuadGround() {
    if (!byId.get('w81794792')) return;
    begin('engQuadGround');
    const F = frame(-360, -170, 14.6, 0), Fh = frame(-360, -170, 14.6, 2.15), BASE = -3.2;
    const WALL = '#c9b896', COPE = '#e8dfca', PAVE = '#d6cfc0', STONE = '#d9cfba', GRASS = '#7d9a45', SHRUB = '#5d7a3a';
    const walls = [], tops = [], copes = [], greens = [], shrubs = [], steps = [], conc = [], rail = [];
    // boxes from a unit box: setY moves its bottom (hi=false) and top (hi=true) vertices, for sloped tops
    const ub = (u0, u1, v0, v1, f) => { const g = box(u0, u1, 0, 1, v0, v1), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, f(p.getX(i), p.getZ(i), p.getY(i) > 0.5)); return g; };
    // a podium: walls up to `top - 0.25`, a paving skin to `top + 0.03`; fn (u, v) -> level for a sloped top
    const slab = (u0, u1, v0, v1, top, skin = tops, fn = null) => {
      const lv = fn ?? (() => top);
      walls.push(ub(u0, u1, v0, v1, (u, v, hi) => hi ? lv(u, v) - 0.25 : BASE));
      skin.push(ub(u0, u1, v0, v1, (u, v, hi) => lv(u, v) + (hi ? 0.03 : -0.25)));
    };
    const parapet = (u0, u1, v0, v1, top, h = 1.0, fn = null) => {
      const lv = fn ?? (() => top);
      walls.push(ub(u0, u1, v0, v1, (u, v, hi) => lv(u, v) + (hi ? h - 0.1 : -0.3)));
      copes.push(ub(u0 - 0.06, u1 + 0.06, v0 - 0.06, v1 + 0.06, (u, v, hi) => lv(u, v) + (hi ? h : h - 0.1)));
    };

    // ---- Huang court (Fh frame levels are world y - 2.15, so slab tops below take world levels via F)
    const FL = -2, TE = 2.65, TS = 2.15, TN = u => 3.4 - 0.02 * (u - 40), NT = 6, TW = 22 / NT, RISE = (TE - FL) / NT;
    slab(15, 76, 57.7, 69, 0, tops, u => TN(u)); slab(15, 34, 69, 71.4, 0, tops, u => TN(u));   // north podium (quad level)
    slab(15, 76, 101, 112.3, TS); slab(15, 34, 97.9, 101, TS);                                     // colonnade walk along Huang
    slab(76, 88, 57.7, 112.3, TE, greens);                                                         // the east lawn
    for (let k = 0; k < NT; k++) {                                                                 // planted terraces
      const ua = 54 + k * TW, y = FL + (k + 1) * RISE;
      slab(ua, 76, 72.5, 101, y);
      const pu0 = ua + 1.1, pu1 = ua + TW - 0.15;
      walls.push(box(pu0, pu1, y, y + 0.45, 74.5, 99.5));
      (k % 2 ? shrubs : greens).push(box(pu0 + 0.15, pu1 - 0.15, y + 0.45, y + 0.48, 74.65, 99.35));
    }
    const NS = 26, SR = (TE - FL) / NS, ST = 22 / NS;                                               // the long stair up the north side
    for (let k = 0; k < NS; k++) steps.push(box(54 + k * ST, 76, BASE, FL + (k + 1) * SR, 69, 72.5));
    rail.push(new THREE.BoxGeometry(Math.hypot(22, TE - FL), 0.06, 0.06).rotateZ(Math.atan2(TE - FL, 22)).translate(65, (FL + TE) / 2 + 0.95, 72.4));
    parapet(34, 76, 68.65, 69, 0, 1.0, u => TN(u)); parapet(34, 76, 101, 101.35, TS, 0.95);
    putAll(F, walls, WALL); putAll(F, tops, PAVE); putAll(F, copes, COPE); putAll(F, greens, GRASS); putAll(F, shrubs, SHRUB);
    putAll(F, steps, STONE); putAll(F, rail, '#4a4f55');
    walls.length = tops.length = copes.length = greens.length = shrubs.length = steps.length = rail.length = 0;
    // Huang's lower level: the rotunda's east facets and the court's south side are glazed down to the court floor
    const oct = [[21.4, 71.5], [35.2, 71.7], [43, 79.4], [43, 90], [34.8, 98.1], [21.9, 97.7], [13.5, 89.5], [13.7, 79]];
    const GLZ = FX({ type: 'grid', w: 3.2, h: 3.0, sp: 3.8, sill: 0.4, fh: 4.15, glass: '#34404f', trim: '#5a4436' });
    for (const i of [1, 2, 3]) face(Fh, oct[i], oct[(i + 1) % 8], FL - 2.15 - 0.1, 0, '#e6dfcf', GLZ);
    face(Fh, [34, 100.98], [54, 100.98], FL - 2.15 - 0.1, 0, '#e6dfcf', GLZ);

    // ---- road cut, loading dock and the footbridge
    const BN = 3.55, BS = 4.5, U0 = 81.6, U1 = 86.2, V0 = 139.3, V1 = 167.2, deck = (u, v) => BN + (BS - BN) * Math.min(1, Math.max(0, (v - V0) / (V1 - V0)));
    slab(59.5, 97, 128, 139.5, BN);                         // Huang's east garden walk
    slab(60, 72, 155, 167, BS, shrubs);                     // planted bank between the road and the dock
    slab(60, 97, 167, 178.5, BS);                           // the plaza south of the dock
    parapet(59.5, U0, 139.5, 139.85, BN, 1.05); parapet(U1, 97, 139.5, 139.85, BN, 1.05);
    parapet(60, 72, 154.65, 155, BS, 1.05); parapet(71.65, 72, 155, 167, BS, 1.05);
    parapet(72, U0, 166.65, 167, BS, 1.05); parapet(U1, 97, 166.65, 167, BS, 1.05);
    // deck: 0.8 m thick, sloping gently north to south, solid concrete sides with a steel top rail
    conc.push(ub(U0, U1, V0, V1, (u, v, hi) => deck(u, v) + (hi ? 0.02 : -0.8)));
    for (const [a, b] of [[U0, U0 + 0.3], [U1 - 0.3, U1]]) {
      conc.push(ub(a, b, V0, V1, (u, v, hi) => deck(u, v) + (hi ? 1.05 : -0.8)));
      rail.push(ub(a + 0.08, b - 0.08, V0, V1, (u, v, hi) => deck(u, v) + (hi ? 1.12 : 1.05)));
    }
    conc.push(box(U0 + 0.4, U1 - 0.4, -1, deck(0, 153) - 0.8, 152.5, 153.5));   // mid-span pier wall
    putAll(F, walls, WALL); putAll(F, tops, PAVE); putAll(F, copes, COPE); putAll(F, shrubs, SHRUB);
    putAll(F, conc, ['#bdb4a2', '#d3cab6', -1, 5]); putAll(F, rail, '#4a4f55');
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
    // lift so the feet sink a little into the plinth top
    putAll(F, gs.map(g => g.translate(0, 0.18, 0)), TEAL); putAll(F, dk, '#5a8e79');
    post(F, -base + 0.3, 0, 0.9); post(F, base - 0.3, 0, 0.9);
  }

  const builders = [greenLibrary, greenEast, oldUnion, clockTower, tresidder, bookstore, fountains, memAud, cubberley, engQuad, engNeighbours, bingHall, cantor, rodin, clark, encina, meyerGreen,
    lathrop, littlefield, lawSchool, afdc, floMo, wilbur, stern, roble, lagunitaCourt, row, patios, seqWest, huangRotundaDetail, engQuadGround, clarkStairs, braun, coupaGreen, amulets];
  for (const f of builders) { try { f(); } catch (e) { console.error('campus landmark failed', f.name, e); } }
  globalThis.campusStats = { tris: Math.round(tris), ...stats }; // hand geometry only (addBuilding walls/roofs not counted)
  return { solids: [] };
}
