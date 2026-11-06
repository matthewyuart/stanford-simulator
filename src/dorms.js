// Residence halls modelled from photos, table-driven: Lagunita Court, Toyon, Branner, and detail for Casper Quad and Crothers.
// landmarks-campus.js passes its helpers in; everything lands in the shared chunks, so no draw calls or materials.
// Coordinates are building frames: u along the campus grid (14.6 deg from +x, roughly east), v across it (south), y up.
// A wing is [u0, u1, v0, v1]. Photos used are named at each table; "inferred" marks what no photo confirms.
export function dormBuilders({ THREE, heightAt, frame, gy, begin, put, putAll, box, cyl, face, FX, byId, triGeo, quadT, addBuilding, style }) {
  const TILE = '#b4573a', STONE_SHADE = '#b7a177';
  // ---- a bag of geometry per colour, merged into the frame's chunk at the end
  const Bag = F => { const G = new Map(); return { F, add(col, geo, M) { if (M) geo.applyMatrix4(M); let l = G.get(col); if (!l) G.set(col, l = []); l.push(geo); return geo; }, flush() { for (const [c, gs] of G) putAll(F, gs, c); G.clear(); } }; };
  const QUAD = (x0, x1, y0, y1, z) => triGeo(quadT([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]));
  // A wall's own plane: x to the viewer's right seen from outside, y up, z outward; origin at frame coordinate `at`, height y.
  const SIDE = { n: [[-1, 0], [0, -1]], e: [[0, -1], [1, 0]], s: [[1, 0], [0, 1]], w: [[0, 1], [-1, 0]] };
  const plane = (r, side, at, y = 0) => { const [t, o] = SIDE[side], u = side === 'e' ? r[1] : side === 'w' ? r[0] : at, v = side === 'n' ? r[2] : side === 's' ? r[3] : at;
    return new THREE.Matrix4().makeBasis(new THREE.Vector3(t[0], 0, t[1]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(o[0], 0, o[1])).setPosition(u, y, v); };
  const ENDS = (r, s) => s === 'n' ? [[r[0], r[2]], [r[1], r[2]]] : s === 'e' ? [[r[1], r[2]], [r[1], r[3]]] : s === 's' ? [[r[1], r[3]], [r[0], r[3]]] : [[r[0], r[3]], [r[0], r[2]]];
  const footY = (F, r) => Math.min(...[[r[0], r[2]], [r[1], r[2]], [r[1], r[3]], [r[0], r[3]], [(r[0] + r[1]) / 2, (r[2] + r[3]) / 2]].map(p => gy(F, ...p)));
  // ---- walls: shader windows, except where `plain` (frame coordinate intervals per side) keeps the wall bare for hand-placed work
  function walls(F, r, y1, col, fx, { plain = {}, gv = 0, skip = '', sideFx = {}, groundPlain = null } = {}) {
    const y0 = footY(F, r) - 0.5;
    if (groundPlain) { for (const s of 'nesw') { if (skip.includes(s)) continue; const f = groundPlain[s]; if (f == null) continue; const [A, B] = ENDS(r, s); face(F, A, B, y0, f, col, null); } }
    const yOf = s => groundPlain?.[s] ?? y0;
    for (const s of 'nesw') { if (skip.includes(s)) continue; const [A, B] = ENDS(r, s), f = s in sideFx ? sideFx[s] : fx, along = s === 'n' || s === 's' ? 0 : 1, sgn = B[along] > A[along] ? 1 : -1;
      const P = t => along ? [A[0], t] : [t, A[1]]; let cur = A[along];
      for (const [a, b] of (plain[s] ?? []).slice().sort((p, q) => (p[0] - q[0]) * sgn)) { const [p0, p1] = sgn > 0 ? [a, b] : [b, a]; if ((p0 - cur) * sgn > 0.5) face(F, P(cur), P(p0), yOf(s), y1, col, f, gv); face(F, P(p0), P(p1), yOf(s), y1, col, null); cur = p1; }
      if ((B[along] - cur) * sgn > 0.05) face(F, P(cur), P(B[along]), yOf(s), y1, col, f, gv); }
  }
  // ---- roof: tile slopes with a real eave, rake tiles along gables, ridge cap, soffit and fascia. hip=false gives gable ends in the wall colour.
  function roof(bag, r, e, rise, { axis, hip = true, ov = 0.6, rake = 0.4, col = TILE, wall = '#e6d3a8', soffit = '#7a5a42', cap = '#a44c32' } = {}) {
    const [u0, u1, v0, v1] = r, ax = axis ?? (u1 - u0 >= v1 - v0 ? 'u' : 'v'), P = ax === 'u' ? (a, y, b) => [a, y, b] : (a, y, b) => [b, y, a];
    const [a0, a1, b0, b1] = ax === 'u' ? [u0, u1, v0, v1] : [v0, v1, u0, u1], hw = (b1 - b0) / 2, bm = (b0 + b1) / 2, tan = rise / hw, ye = e - ov * tan, yr = e + rise;
    const run = hip ? Math.min(hw, (a1 - a0) / 2) : 0, A0 = a0 - (hip ? ov : rake), A1 = a1 + (hip ? ov : rake), R0 = hip ? a0 + run : A0, R1 = hip ? a1 - run : A1, B0 = b0 - ov, B1 = b1 + ov;
    const ts = [...quadT(P(A0, ye, B0), P(A1, ye, B0), P(R1, yr, bm), P(R0, yr, bm)), ...quadT(P(A1, ye, B1), P(A0, ye, B1), P(R0, yr, bm), P(R1, yr, bm))];
    if (hip) ts.push([P(A0, ye, B1), P(A0, ye, B0), P(R0, yr, bm)], [P(A1, ye, B0), P(A1, ye, B1), P(R1, yr, bm)]);
    bag.add(col, triGeo(ts, 1));
    const so = [...quadT(P(A0, ye - 0.03, B0), P(A1, ye - 0.03, B0), P(A1, ye - 0.03, b0 + 0.02), P(A0, ye - 0.03, b0 + 0.02)), ...quadT(P(A0, ye - 0.03, b1 - 0.02), P(A1, ye - 0.03, b1 - 0.02), P(A1, ye - 0.03, B1), P(A0, ye - 0.03, B1))];
    if (hip) so.push(...quadT(P(A0, ye - 0.03, b0), P(a0 + 0.02, ye - 0.03, b0), P(a0 + 0.02, ye - 0.03, b1), P(A0, ye - 0.03, b1)), ...quadT(P(a1 - 0.02, ye - 0.03, b0), P(A1, ye - 0.03, b0), P(A1, ye - 0.03, b1), P(a1 - 0.02, ye - 0.03, b1)));
    bag.add(soffit, triGeo(so, -1)); // the eave's underside, only outside the walls
    const fas = []; for (const b of [B0, B1]) fas.push(...quadT(P(A0, ye - 0.2, b), P(A1, ye - 0.2, b), P(A1, ye, b), P(A0, ye, b)));
    bag.add(soffit, triGeo(fas));
    const ax0 = ax === 'u' ? box(R0, R1, yr - 0.05, yr + 0.1, bm - 0.13, bm + 0.13) : box(bm - 0.13, bm + 0.13, yr - 0.05, yr + 0.1, R0, R1); bag.add(cap, ax0);
    if (!hip) { const th = 0.3, out = (g, sg) => { const n = g.attributes.normal.array, v = P(sg, 0, 0); for (let i = 0; i < n.length; i += 3) { n[i] = v[0]; n[i + 1] = 0; n[i + 2] = v[2]; } return g; };
      for (const [a, sg] of [[a0, -1], [a1, 1]]) bag.add(wall, out(triGeo([[P(a, e - 0.4, b0), P(a, e - 0.4, b1), P(a, yr, bm)], [P(a, e - 0.4, b0), P(a, yr, bm), P(a, e, b0)], [P(a, e - 0.4, b1), P(a, e, b1), P(a, yr, bm)]]), sg)); // lapped over the wall top: a stepped-back wall can't open a slit
      for (const [a, sg] of [[A0, -1], [A1, 1]]) bag.add(cap, out(triGeo([...quadT(P(a, ye - th, B0), P(a, yr - th, bm), P(a, yr + 0.06, bm), P(a, ye + 0.06, B0)), ...quadT(P(a, ye - th, B1), P(a, yr - th, bm), P(a, yr + 0.06, bm), P(a, ye + 0.06, B1))]), sg)); }
  }
  // ---- openings and small parts, in a wall's plane (x right, y up, z out)
  const SEG = 8;
  const archGeo = (x, y, w, h, z) => { const r = w / 2, yc = y + h - r; return [QUAD(x - r, x + r, y, yc, z), new THREE.CircleGeometry(r, SEG, 0, Math.PI).translate(x, yc, z)]; };
  // A rectangular or round-headed window: reveal (the painted shadow of a deep wall), frame, glass, glazing bars.
  // Stacks closer than 8 cm get shuffled by separateCoplanar, so nothing overlaps within it: glass and reveal share a plane 11 cm out without
  // overlapping, the frame strips stand 9 cm in front of them.
  const ringGeo = (x, yc, r0, r1, z) => new THREE.RingGeometry(r0, r1, SEG, 1, 0, Math.PI).translate(x, yc, z);
  function win(bag, M, x, y, w, h, { arch = false, frame: fc = '#27534a', glass = '#46535c', reveal = null, rw = 0.2, bars = [1, 2], fan = true, noGlass = false, dz = 0 } = {}) {
    const add = (c, g) => bag.add(c, g, M), f = 0.08, Zg = 0.14 + dz, Zf = 0.3 + dz, r = w / 2, top = arch ? y + h - r : y + h;
    if (!noGlass) { add(glass, QUAD(x - r, x + r, y, top, Zg)); if (arch) add(glass, new THREE.CircleGeometry(r, SEG, 0, Math.PI).translate(x, top, Zg)); }
    if (reveal) { add(reveal, QUAD(x - r - rw, x - r, y - 0.04, top, Zg)); add(reveal, QUAD(x + r, x + r + rw, y - 0.04, top, Zg)); add(reveal, arch ? ringGeo(x, top, r, r + rw, Zg) : QUAD(x - r - rw, x + r + rw, top, top + rw, Zg)); }
    // Frame pieces butt, never cross: crossing bars in one plane get shuffled by separateCoplanar, and the shuffle pushed the glass behind the wall.
    const xi = x - r + f, xo = x + r - f, y0 = y + f, y1 = arch ? top : top - f, [nx, ny] = bars, xs = [];
    add(fc, QUAD(x - r, xi, y, top, Zf)); add(fc, QUAD(xo, x + r, y, top, Zf)); add(fc, QUAD(xi, xo, y, y0, Zf));
    if (arch) add(fc, ringGeo(x, top, r - f, r, Zf)); else add(fc, QUAD(xi, xo, y1, top, Zf));
    for (let i = 1; i < nx; i++) { const xb = x - r + w * i / nx; xs.push(xb); add(fc, QUAD(xb - 0.03, xb + 0.03, y0, y1, Zf)); }
    for (let i = 1; i < ny; i++) { const yb = y + (top - y) * i / ny; let a = xi; for (const xb of xs) { add(fc, QUAD(a, xb - 0.03, yb - 0.03, yb + 0.03, Zf)); a = xb + 0.03; } add(fc, QUAD(a, xo, yb - 0.03, yb + 0.03, Zf)); }
    if (arch && fan) { add(fc, QUAD(xi, xo, top, top + 0.08, Zf)); add(fc, QUAD(x - 0.03, x + 0.03, top + 0.08, y + h - f, Zf)); }
  }
  const steps = (bag, M, x, w, y, n, z0 = 0, { tread = '#d8d0bf', run = 0.34, drop = 1 } = {}) => { const r = y / n; for (let i = 0; i < n; i++) bag.add(tread, box(x - w / 2, x + w / 2, y - (i + 1) * r - drop * (i === n - 1 ? 1 : 0), y - i * r, z0 + i * run, z0 + (i + 1) * run), M); };
  const rail = (bag, M, x0, z0, y0, x1, z1, y1, { h = 0.95, col = '#2b2f2e', n = 2 } = {}) => { // sloping or level hand rail with posts
    const t = new THREE.Vector3(x1 - x0, y1 - y0, z1 - z0), L = t.length(); for (let i = 0; i <= n; i++) { const k = i / n, x = x0 + (x1 - x0) * k, z = z0 + (z1 - z0) * k, y = y0 + (y1 - y0) * k; bag.add(col, box(x - 0.03, x + 0.03, y, y + h, z - 0.03, z + 0.03), M); }
    const g = box(-0.03, 0.03, -L / 2, L / 2, -0.03, 0.03); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), t.clone().normalize())); g.translate((x0 + x1) / 2, (y0 + y1) / 2 + h, (z0 + z1) / 2); bag.add(col, g, M); };
  const balcony = (bag, M, x, y, w, d, col = '#2b4a41') => { bag.add(col, box(x - w / 2 - 0.1, x + w / 2 + 0.1, y - 0.12, y, -0.3, d + 0.1), M); for (const s of [-1, 1]) bag.add(col, box(x + s * (w / 2 - 0.3) - 0.07, x + s * (w / 2 - 0.3) + 0.07, y - 0.34, y - 0.12, -0.3, d * 0.7), M);
    const rc = '#2b2f2e', bars = Math.round(w / 0.26); for (let i = 0; i <= bars; i++) { const xb = x - w / 2 + w * i / bars; bag.add(rc, box(xb - 0.012, xb + 0.012, y, y + 1, d - 0.02, d + 0.02), M); } bag.add(rc, box(x - w / 2 - 0.03, x + w / 2 + 0.03, y + 0.97, y + 1.02, d - 0.04, d + 0.04), M); bag.add(rc, box(x - w / 2 - 0.03, x + w / 2 + 0.03, y + 0.05, y + 0.1, d - 0.04, d + 0.04), M);
    for (const s of [-1, 1]) bag.add(rc, box(x + s * w / 2 - 0.02, x + s * w / 2 + 0.02, y + 0.97, y + 1.02, -0.3, d), M); };
  const awning = (bag, M, x, y, w, d, h = 0.75, col = '#23604c') => { const pr = [[0, h], [d * 0.35, h * 0.92], [d * 0.75, h * 0.55], [d, 0]], ts = [], side = [];
    for (let i = 0; i < 3; i++) { const [a, ya] = pr[i], [b, yb] = pr[i + 1]; ts.push(...quadT([x - w / 2, y + ya, a], [x + w / 2, y + ya, a], [x + w / 2, y + yb, b], [x - w / 2, y + yb, b])); for (const s of [-1, 1]) side.push([[x + s * w / 2, y, 0], [x + s * w / 2, y + ya, a], [x + s * w / 2, y + yb, b]]); }
    bag.add(col, triGeo(ts, 1), M); bag.add(col, triGeo(side), M); bag.add('#e7dcc0', box(x - w / 2, x + w / 2, y - 0.14, y, d - 0.02, d + 0.02), M); };
  // Tile door hood on timber brackets (R&DE Adelfa): a small two-slope roof.
  const hood = (bag, M, x, y, w, d, rise = 0.55) => { const a = x - w / 2, b = x + w / 2, ye = y, yr = y + rise; bag.add(TILE, triGeo([...quadT([a, ye, d], [x, yr, d], [x, yr, -0.3], [a, ye, -0.3]), ...quadT([x, yr, d], [b, ye, d], [b, ye, -0.3], [x, yr, -0.3])], 1), M); bag.add('#8a3f2a', triGeo([...quadT([a, ye - 0.14, d], [x, yr - 0.14, d], [x, yr + 0.03, d], [a, ye + 0.03, d]), ...quadT([x, yr - 0.14, d], [b, ye - 0.14, d], [b, ye + 0.03, d], [x, yr + 0.03, d])]), M);
    for (const s of [-1, 1]) { bag.add('#5a3b2a', box(x + s * (w / 2 - 0.25) - 0.09, x + s * (w / 2 - 0.25) + 0.09, y - 0.5, y - 0.1, -0.3, d * 0.8), M); } };
  const lantern = (bag, M, x, y) => { bag.add('#27292a', box(x - 0.14, x + 0.14, y, y + 0.55, 0.12, 0.38), M); bag.add('#e8d7a4', box(x - 0.09, x + 0.09, y + 0.07, y + 0.47, 0.22, 0.5), M); bag.add('#27292a', box(x - 0.2, x + 0.2, y + 0.55, y + 0.65, 0.12, 0.5), M); };
  const chimney = (bag, u, v, y0, y1, col = '#e0cda4') => { bag.add(col, box(u - 0.75, u + 0.75, y0, y1, v - 0.55, v + 0.55)); bag.add('#d2bd92', box(u - 0.88, u + 0.88, y1, y1 + 0.2, v - 0.68, v + 0.68)); };
  const pipe = (bag, M, x, y0, y1) => bag.add('#94563c', box(x - 0.06, x + 0.06, y0, y1, 0.1, 0.2), M);
  const shrub = (bag, u, v, y, r, h = r * 0.9, k = 0) => bag.add(k % 2 ? '#578a45' : '#47753b', new THREE.IcosahedronGeometry(r, 1).scale(1, h / r, 1).rotateY(k * 1.7).translate(u, y + h * 0.55, v));
  const shrubRow = (bag, F, u0, v0, u1, v1, n, r = 0.85) => { for (let i = 0; i < n; i++) { const k = (i + 0.5) / n, u = u0 + (u1 - u0) * k, v = v0 + (v1 - v0) * k; shrub(bag, u, v, gy(F, u, v) - 0.1, r * (0.85 + ((i * 7) % 5) * 0.08), undefined, i); } };
  // A stucco garden wall with a red-brick cap (Commons "Lagunita Court - panoramio.jpg").
  const lowWall = (bag, F, a, b, h, { t = 0.34, wall = '#e9dfc6', capC = '#a5533c', capH = 0.13 } = {}) => { const dx = b[0] - a[0], dv = b[1] - a[1], L = Math.hypot(dx, dv), n = Math.max(1, Math.round(L / 3)), c = dx / L, s = dv / L;
    for (let i = 0; i < n; i++) { const k0 = i / n, k1 = (i + 1) / n, m = [a[0] + dx * (k0 + k1) / 2, a[1] + dv * (k0 + k1) / 2], y = gy(F, ...m), l = L / n; const R = new THREE.Matrix4().makeBasis(new THREE.Vector3(c, 0, s), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-s, 0, c)).setPosition(m[0], 0, m[1]);
      bag.add(wall, box(-l / 2 - 0.01, l / 2 + 0.01, y - 0.6, y + h, -t / 2, t / 2), R); bag.add(capC, box(-l / 2 - 0.02, l / 2 + 0.02, y + h, y + h + capH, -t / 2 - 0.07, t / 2 + 0.07), R); } };
  const pot = (bag, F, u, v) => { const y = gy(F, u, v); bag.add('#b0654a', cyl(u, v, 0.34, 0.5, y, y + 0.55, 8)); bag.add('#47753b', new THREE.IcosahedronGeometry(0.46, 1).translate(u, y + 0.8, v)); };
  // Brick walk laid over a mapped path: a thin draped ribbon, world coordinates.
  const brickWalk = (W, pts, w = 3.2, col = '#93604f') => { const ts = []; for (let i = 0; i < pts.length - 1; i++) { const [a, b] = [pts[i], pts[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / 3)), nx = -(b[1] - a[1]) / L * w / 2, nz = (b[0] - a[0]) / L * w / 2;
      for (let k = 0; k < n; k++) { const p = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], q0 = p(k / n), q1 = p((k + 1) / n), Y = (x, z) => heightAt(x, z) + 0.07; ts.push(...quadT([q0[0] + nx, Y(q0[0] + nx, q0[1] + nz), q0[1] + nz], [q1[0] + nx, Y(q1[0] + nx, q1[1] + nz), q1[1] + nz], [q1[0] - nx, Y(q1[0] - nx, q1[1] - nz), q1[1] - nz], [q0[0] - nx, Y(q0[0] - nx, q0[1] - nz), q0[1] - nz])); } }
    put(W, triGeo(ts, 1), col); };

  // =================================================================== Lagunita Court (Arthur Brown Jr., 1934; Meier and Norcliffe, BAR Architects, 2016)
  // Photos: Commons "Lagunita Court Stanford January 2013.jpg" (Ujamaa front, garden wall, arched ground windows on the next house),
  // "Lagunita Court - panoramio.jpg" (brick walk, capped walls, pots, Admin's garden porch), "Eucalypto Lounge at Lagunita Court - panoramio.jpg"
  // (lounge: arch, timber posts, brick planters); R&DE Lagunita Court page: hero and _DSC0446 (Admin's gable and tall arched window), Adelfa (tile door
  // hood, teal doors, brick walk, deep dark-green multi-pane windows), Granada (green awning, steel stair), _DSC0327 (Ujamaa from the road, chimneys, hedges),
  // _DSC0466 and Meier 2016 (three storeys, glazed timber corridor, front gable). Plan: R&DE Lagunita map and OSM. Heights: the 2020 LiDAR table below.
  const OLD = FX({ type: 'grid', w: 1.25, h: 2.15, sp: 3.1, sill: 0.95, fh: 3.55, glass: '#262f33', trim: '#27534a' });
  const LOUNGE = FX({ type: 'grid', w: 1.3, h: 1.65, sp: 3.5, sill: 1.1, fh: 3.8, glass: '#262f33', trim: '#27534a' });
  const NEW3 = FX({ type: 'grid', w: 1.55, h: 2.0, sp: 3.5, sill: 0.8, fh: 2.95, glass: '#262f33', trim: '#2b5a4d' });
  const GLAZED = FX({ type: 'grid', w: 2.3, h: 2.5, sp: 2.9, sill: 0.25, fh: 3.6, glass: '#262f33', trim: '#7a4d2c' });
  const WALLS = ['#e6d6ad', '#e3d1a4', '#e8dab5'], NEWWALL = '#e4d6ae';
  // id: frame centre; wings: [rect, eave, ridge, {options}] (rects from LiDAR, as massing() used).
  const LAG = {
    w1040629366: { n: 'Naranja', c: [-502.8, 238.5], w: [[[-6.7, 6.3, -31.8, 31.7], 7.5, 10.1], [[-13.2, -6.3, 17.5, 31], 3.6, 5.6, { fx: LOUNGE }]] },
    w1040629365: { n: 'Adelfa', c: [-555.2, 236.4], w: [[[-6, 6.5, -43.4, 6.1], 8, 10.5], [[-7, 0.1, 5.2, 11.5], 3.4, 5, { fx: LOUNGE }], [[-7, 6, 11.1, 21.1], 5, 7.8, { fx: LOUNGE }]] },
    w1040629369: { n: 'Eucalipto', c: [-580.6, 258.8], w: [[[-11.2, 3.8, -28.8, 31.7], 7.5, 10], [[3.4, 11.8, 14.7, 31.7], 3.3, 5.5, { fx: LOUNGE }], [[-19.7, -10.8, 23.7, 32.2], 5, 7.9, { fx: LOUNGE }]] },
    w1040629368: { n: 'Ujamaa A', c: [-496.7, 288], w: [[[-3.5, 10.5, -35.9, 24.1], 7.6, 10.2], [[-13, -3.1, 8.6, 24.1], 3.5, 5.6, { fx: LOUNGE }], [[-1.5, 11.5, 23.7, 30.6], 6.4, 9.2, { hip: false, axis: 'v', plain: { s: [[-1.5, 11.5]] } }]] },
    w1040231570: { n: 'Ujamaa B', c: [-466.3, 315.9], w: [[[-19, 19.5, -6.6, 6.4], 7.6, 10.2, { plain: { s: [[-19, 19.5]] } }]] },
    w1040377400: { n: 'Granada', c: [-629, 272.3], w: [[[-23.5, 23.5, -6.8, 6.7], 7.8, 10.3, { plain: { n: [[-3, 3]] } }]] },
    w1040629370: { n: 'Lakeside', c: [-540.7, 296.8], w: [[[-27.2, 6.3, -11.8, 22.7], 5.6, 8.9, { fx: FX({ type: 'arched', w: 2.0, h: 3.3, sp: 4.4, sill: 0.8, fh: 7, glass: '#262f33', trim: '#27534a' }) }], [[5.9, 19.8, -10.8, 7.2], 5.6, 9.3, { fx: LOUNGE }], [[-36.2, -26.8, -3.8, 23.2], 3.9, 5.6, { fx: LOUNGE }]] },
    w518906030: { n: 'Meier', c: [-456.6, 246.9], modern: 1, w: [[[8, 19.5, -18.8, 37.2], 8.8, 12.1], [[-29.6, 8.4, -16.6, -8], 8.8, 11.6], [[19.1, 31, -18.8, -7.3], 9, 12], [[-11.8, -2.6, -19.8, -16.2], 8.8, 11.8, { hip: false, axis: 'v' }],
      [[-8.3, 8.1, -8.4, 2.5], 5.4, 8.6, { hip: false, axis: 'v', fx: LOUNGE, plain: { s: [[-8.3, 8.1]] } }], [[-29.6, -7.9, -8.4, -2.4], 3.4, 4.6, { fx: GLAZED, axis: 'u' }]] },
    w917710378: { n: 'Norcliffe', c: [-602.2, 210.7], modern: 1, w: [[[-15.7, -5.2, -21, 34], 8.8, 12.2], [[-5.6, 16, -22, -10.5], 9, 12], [[-27.2, -15.3, -21, -10], 9, 11.9], [[4.3, 15.5, -10.9, 0], 5.6, 9, { hip: false, axis: 'v', fx: LOUNGE, plain: { s: [[4.3, 15.5]] } }],
      [[15.6, 34.6, -17.9, -10.1], 3.9, 6, { fx: GLAZED }]] },
  };
  const ADMIN = { id: 'w1040629367', c: [-524.4, 220] };
  function lagunitaCourt() {
    begin('lagunitaCourt');
    let k = 0;
    const bags = {};
    for (const [id, T] of Object.entries(LAG)) {
      const b = byId.get(id); if (!b) continue;
      const F = frame(T.c[0], T.c[1], 14.6, b.g), bag = Bag(F), wall = T.modern ? NEWWALL : WALLS[k++ % 3], fxD = T.modern ? NEW3 : OLD; bags[T.n] = { F, bag, wall, T, g: b.g };
      for (const [r, e, top, o = {}] of T.w) {
        const c = [(r[0] + r[1]) / 2, (r[2] + r[3]) / 2], gv = gy(F, ...c) + (T.modern ? 0.15 : 0.55), rise = top - e, fx = o.fx ?? fxD;
        walls(F, r, e, wall, fx, { plain: o.plain ?? {}, gv });
        roof(bag, r, e, rise, { axis: o.axis, hip: o.hip ?? true, wall, ov: rise < 2.4 ? 0.45 : 0.65 });
      }
    }
    const Nar = bags.Naranja, Ade = bags.Adelfa, Euc = bags.Eucalipto, UjA = bags['Ujamaa A'], UjB = bags['Ujamaa B'], Gra = bags.Granada, Mei = bags.Meier, Nor = bags.Norcliffe, Lak = bags.Lakeside;
    // Doors along the bars: the R&DE Adelfa door (raised, tile hood on brackets, teal arched doors, stair between stucco cheeks with brick caps)
    const courtDoor = (S, r, side, at, door = '#1f7a68') => { if (!S) return; const { F, bag } = S, Mg = plane(r, side, at), y0 = side === 'w' ? gy(F, r[0] - 2, at) : side === 'e' ? gy(F, r[1] + 2, at) : side === 'n' ? gy(F, at, r[2] - 2) : gy(F, at, r[3] + 2), yd = y0 + 1.15, M = plane(r, side, at);
      win(bag, Mg, 0, yd, 2.1, 2.6, { arch: true, frame: door, glass: '#2f3b3c', bars: [2, 3] }); hood(bag, Mg, 0, yd + 3.1, 3.9, 1.5); lantern(bag, Mg, 0, yd + 2.62);
      bag.add('#d8cdb4', box(-1.5, 1.5, y0 - 0.8, yd, -0.3, 1.1), Mg); steps(bag, Mg, 0, 2.3, yd, 6, 1.1); for (const s of [-1, 1]) { bag.add('#ece3cc', box(s * 1.2 - 0.32, s * 1.2 + 0.32, y0 - 0.8, yd - 0.1, 1.1, 2.5), Mg); bag.add('#a5533c', box(s * 1.2 - 0.4, s * 1.2 + 0.4, yd - 0.1, yd + 0.03, 1.05, 2.55), Mg); rail(bag, Mg, s * 0.85, 1.15, yd, s * 0.85, 3.1, y0, { n: 2, h: 0.92 }); }
      pot(bag, F, side === 'w' ? r[0] - 1.1 : side === 'e' ? r[1] + 1.1 : at + 2.2, side === 'n' ? r[2] - 1.1 : side === 's' ? r[3] + 1.1 : at + 2.4); M.identity(); };
    courtDoor(Ade, [-6, 6.5, -43.4, 6.1], 'w', -15); courtDoor(Ade, [-6, 6.5, -43.4, 6.1], 'e', -22, '#27534a'); courtDoor(Nar, [-6.7, 6.3, -31.8, 31.7], 'w', -6); courtDoor(Nar, [-6.7, 6.3, -31.8, 31.7], 'e', 2, '#27534a'); courtDoor(Euc, [-11.2, 3.8, -28.8, 31.7], 'e', -8); courtDoor(UjA, [-3.5, 10.5, -35.9, 24.1], 'w', -22);
    // Downspouts and chimneys on the old bars (Commons Ujamaa, R&DE _DSC0327)
    for (const [S, r, e, sp] of [[Nar, [-6.7, 6.3, -31.8, 31.7], 7.5, [-24, -8, 8, 24]], [Ade, [-6, 6.5, -43.4, 6.1], 8, [-36, -22, -8]], [Euc, [-11.2, 3.8, -28.8, 31.7], 7.5, [-22, -6, 10, 26]], [UjA, [-3.5, 10.5, -35.9, 24.1], 7.6, [-28, -12, 4]]]) if (S) for (const v of sp) for (const s of 'ew') { const y0 = (s === 'e' ? gy(S.F, r[1], v) : gy(S.F, r[0], v)) - 0.2; pipe(S.bag, plane(r, s, v), 1.55, y0, e - 0.1); }
    if (Nar) chimney(Nar.bag, -3.5, -26, 7, 11.4); if (Nar) chimney(Nar.bag, 2.8, 26.5, 7, 11.2); if (Ade) chimney(Ade.bag, 3, -37, 7, 11.6); if (Euc) chimney(Euc.bag, -6.5, 25, 7, 11.2); if (UjA) chimney(UjA.bag, 6.6, -30.5, 7, 11.3); if (UjB) chimney(UjB.bag, 13, -2.2, 7, 11.5); if (Gra) chimney(Gra.bag, -15, -3, 7, 11.5);
    // Lounge fronts: Commons "Eucalypto Lounge": an arch into a recess, then a tile porch on timber posts over two tall arched doors, brick-capped steps
    const lounge = (S, r, side, at, y1) => { if (!S) return; const { bag, F } = S, M = plane(r, side, at), y0 = (side === 'n' ? gy(F, at, r[2] - 1.5) : gy(F, at, r[3] + 1.5)) + 0.5;
      win(bag, M, -2.2, y0, 1.7, 2.6, { arch: true, bars: [2, 3], reveal: STONE_SHADE, rw: 0.45 }); win(bag, M, 1.9, y0, 1.5, 2.4, { arch: true, bars: [2, 3] });
      bag.add('#a5533c', box(-4, 4, y0 - 1, y0 - 0.02, -0.3, 2.6), M); bag.add('#a5533c', box(-2.8, 2.8, y0 - 1.3, y0 - 0.35, 2.6, 3.2), M); bag.add('#7c5136', box(3.6, 3.85, y0, Math.max(y0 + 2.4, y1 - 0.6), 1.8, 2.05), M); bag.add(TILE, triGeo(quadT([0.2, y1 - 0.4, 2.3], [4.2, y1 - 0.4, 2.3], [4.2, y1 + 0.1, -0.3], [0.2, y1 + 0.1, -0.3]), 1), M); };
    lounge(Euc, [3.8, 11.8, 14.7, 31.7], 'n', 7.8, 3.3); lounge(UjA, [-13, -3.5, 8.6, 24.1], 'n', -8.2, 3.5); lounge(Nar, [-13.2, -6.7, 17.5, 31], 'n', -10, 3.6); lounge(Ade, [-7, 6, 11.1, 21.1], 'e', 16, 5);
    // Ujamaa A's street front (Commons 2013; R&DE _DSC0327): deep arch, tall green window, iron balcony, green awning, steps with two steel rails
    if (UjA) { const { F, bag } = UjA, r = [-1.5, 11.5, 24.1, 30.6], M = plane(r, 's', 5), y0 = gy(F, 5, 32), yd = y0 + 1.05, yb = yd + 3.1;
      win(bag, M, 0, yb, 2.2, 3.4, { arch: true, bars: [3, 3], frame: '#245043', reveal: STONE_SHADE, rw: 0.5 }); balcony(bag, M, 0, yb, 3.1, 0.75);
      win(bag, M, 0, yd, 2.0, 2.55, { frame: '#245043', bars: [2, 2] }); awning(bag, M, 0, yd + 2.45, 3.2, 1.3, 0.72); bag.add('#d7cdb6', box(-1.3, 1.3, y0 - 0.8, yd, -0.3, 1.2), M); steps(bag, M, 0, 2.2, yd, 5, 1.2, { tread: '#9c5c47' });
      for (const s of [-1, 1]) { rail(bag, M, s * 1.1, 0.1, yd, s * 1.1, 1.2, yd, { n: 1 }); rail(bag, M, s * 1.1, 1.2, yd, s * 1.1, 2.9, y0, { n: 2 }); win(bag, M, s * 4.6, yd + 0.05, 1.3, 2.3); win(bag, M, s * 4.6, yd + 3.35, 1.3, 2.2); pipe(bag, M, s * 6.3, y0 - 0.3, 6.3); }
      // the stepped garden wall running east from the front, its green door and clipped shrubs
      lowWall(bag, F, [11.5, 28.8], [17, 28.8], 2.9, { capC: '#dcc79a', capH: 0.09 }); lowWall(bag, F, [17, 28.8], [20, 28.8], 2.2, { capC: '#dcc79a', capH: 0.09 }); lowWall(bag, F, [20, 28.8], [36, 28.8], 1.7, { capC: '#dcc79a', capH: 0.09 }); bag.add('#1f4f3f', box(13, 14.3, gy(F, 13.6, 29) - 0.3, gy(F, 13.6, 29) + 2.35, 28.55, 29.05));
      shrubRow(bag, F, 37, 29.6, 46, 29.6, 4, 1.25); shrub(bag, 11.8, 32.2, gy(F, 11.8, 32.2) - 0.2, 1.25, 1.4, 1); }
    // Ujamaa B's south face seen over that wall: rectangular windows above, small round-arched ones below (Commons 2013)
    if (UjB) { const { F, bag } = UjB, r = [-19, 19.5, -6.6, 6.4], g0 = gy(F, 0, 8); for (let i = -5; i <= 5; i++) { const u = i * 3.3 + 0.25, M = plane(r, 's', u); win(bag, M, 0, g0 + 3.95, 1.25, 2.1); win(bag, M, 0, g0 + 0.75, 1.3, 2.25, { arch: true, bars: [2, 2] }); } }
    // Granada's door: green awning, French doors, steel stair (R&DE 2019 Granada; which side it faces is inferred)
    if (Gra) { const { F, bag } = Gra, r = [-23.5, 23.5, -6.8, 6.7], M = plane(r, 'n', 0), y0 = gy(F, 0, -9), yd = y0 + 0.9; win(bag, M, 0, yd, 1.9, 2.5, { bars: [2, 3], frame: '#245043' }); awning(bag, M, 0, yd + 2.5, 2.8, 1.1, 0.65); bag.add('#d7cdb6', box(-1.1, 1.1, y0 - 0.6, yd, -0.3, 1), M); steps(bag, M, 0, 1.9, yd, 5, 1); for (const s of [-1, 1]) rail(bag, M, s * 1, 1, yd, s * 1, 2.7, y0, { n: 2 }); }
    // Meier's and Norcliffe's fronts: R&DE: a gable over a recessed timber door or a glazed lounge, a timber porch, lamp and lawn
    const frontNew = (S, r, at, glazed) => { if (!S) return; const { F, bag } = S, M = plane(r, 's', at), y0 = gy(F, at, r[3] + 1) + 0.1, w = r[1] - r[0];
      if (glazed) { const x0 = -w / 2 + 1.1, x1 = w / 2 - 1.1; bag.add('#262f33', QUAD(x0, x1, y0 + 0.1, y0 + 3.3, 0.11), M); for (let i = 0; i <= 6; i++) { const x = x0 + (x1 - x0) * i / 6; bag.add('#7a4d2c', QUAD(x - 0.05, x + 0.05, y0 + 0.1, y0 + 3.3, 0.2), M); } bag.add('#7a4d2c', QUAD(x0, x1, y0 + 2.4, y0 + 2.48, 0.3), M); bag.add('#7a4d2c', QUAD(x0, x1, y0 + 3.25, y0 + 3.4, 0.3), M); win(bag, M, 0, y0 + 4.6, 1.5, 1.6); }
      else { win(bag, M, 0, y0, 3.0, 3.9, { arch: true, frame: '#5a3c26', glass: '#3f3226', bars: [1, 1], fan: false, reveal: '#c4ab7c', rw: 0.2 }); bag.add('#7b4a2a', QUAD(-0.8, 0.8, y0, y0 + 2.4, 0.42), M); bag.add('#262f33', QUAD(-0.28, 0.28, y0 + 0.9, y0 + 2.2, 0.54), M); win(bag, M, -5.5, y0 + 0.9, 1.5, 1.9); win(bag, M, 5.5, y0 + 0.9, 1.5, 1.9); lantern(bag, M, -2.1, y0 + 2.4); lantern(bag, M, 2.1, y0 + 2.4); } };
    frontNew(Mei, [-8.3, 8.1, -8, 2.5], -0.1, false); frontNew(Nor, [4.3, 15.5, -10.5, 0], 9.9, true);
    // Lakeside's court door (inferred)
    if (Lak) { const { bag, F } = Lak, r = [-27.2, 6.3, -11.8, 22.7], M = plane(r, 'n', -10), y0 = gy(F, -10, -13); lantern(bag, M, -2.3, y0 + 2.6); lantern(bag, M, 2.3, y0 + 2.6); hood(bag, M, 0, y0 + 3.4, 4.6, 1.6); }
    // Foundation planting: the photos never show a bare wall base
    if (Nar) { const { F, bag } = Nar; shrubRow(bag, F, -8.2, -28, -8.2, -10, 6); shrubRow(bag, F, 7.8, -28, 7.8, -2, 7); shrubRow(bag, F, 7.8, 8, 7.8, 28, 5); }
    if (Ade) { const { F, bag } = Ade; shrubRow(bag, F, 8, -40, 8, -26, 4); shrubRow(bag, F, 8, -16, 8, 2, 5); shrubRow(bag, F, -7.5, -40, -7.5, -19, 6); shrubRow(bag, F, -7.5, -11, -7.5, 3, 4); }
    if (Euc) { const { F, bag } = Euc; shrubRow(bag, F, 5.4, -26, 5.4, -12, 4); shrubRow(bag, F, 5.4, -4, 5.4, 12, 4); shrubRow(bag, F, -12.8, -26, -12.8, 20, 10); }
    if (UjA) { const { F, bag } = UjA; shrubRow(bag, F, -5, -33, -5, -26, 2); shrubRow(bag, F, -5, -18, -5, 6, 6); shrubRow(bag, F, 12, -33, 12, 16, 11); }
    if (Gra) { const { F, bag } = Gra; shrubRow(bag, F, -22, -8.2, -3.5, -8.2, 5); shrubRow(bag, F, 3.5, -8.2, 22, -8.2, 5); }
    if (UjB) { const { F, bag } = UjB; shrubRow(bag, F, -18, -8, 18, -8, 8); }
    // Admin: R&DE hero and _DSC0446: a front gable holding one tall arched window with a fanlight and two big lanterns, one-storey wings with deep-set
    // windows and tile hips, a loft behind with small arched windows; a raised stoop with brick steps; on the garden side a porch (Commons panoramio).
    const ab = byId.get(ADMIN.id);
    if (ab) { const F = frame(...ADMIN.c, 14.6, ab.g), bag = Bag(F), wall = '#e6d0a0', G = gy(F, 0, -6), yf = G + 1.05, W = LOUNGE;
      const core = [-6.2, 6.4, -4.8, 4.7], loft = [-10.5, 10.7, -0.8, 4.3];
      walls(F, core, 6.3, wall, null); roof(bag, core, 6.3, 3.2, { hip: false, axis: 'v', wall, ov: 0.5, rake: 0.45 });
      walls(F, loft, 6.2, wall, null); roof(bag, loft, 6.2, 2, { wall, ov: 0.4 });
      for (const r of [[-19.4, -5.8, -2.4, 2.4], [6, 18.4, -2.4, 2.4]]) { walls(F, r, 3.9, wall, W, { gv: G + 0.3, sideFx: { e: null, w: null } }); roof(bag, r, 3.9, 1.3, { wall, ov: 0.55 }); }
      const M = plane(core, 'n', 0.1), yc = yf + 5.75 - 2.1, gc = '#245043'; win(bag, M, 0, yf, 4.2, 5.75, { arch: true, bars: [4, 2], frame: gc, fan: false, reveal: STONE_SHADE, rw: 0.42 });
      const yh = yc + 0.1; for (const k of [1, 2, 3, 4]) { const a = k / 5 * Math.PI; bag.add(gc, stroke(0.44 * Math.cos(a), yh + 0.44 * Math.sin(a), 1.94 * Math.cos(a), yh + 1.94 * Math.sin(a), 0.03, 0.3), M); } bag.add(gc, ringGeo(0, yh, 0.33, 0.42, 0.3), M); bag.add(gc, QUAD(-2.02, 2.02, yc, yh, 0.3), M);
      for (const s of [-1, 1]) { bag.add('#2c2b28', box(s * 3.2 - 0.32, s * 3.2 + 0.32, yf + 2.9, yf + 4, 0.12, 0.72), M); bag.add('#f0dfae', box(s * 3.2 - 0.22, s * 3.2 + 0.22, yf + 3.02, yf + 3.86, 0.22, 0.84), M); bag.add('#2c2b28', box(s * 3.2 - 0.38, s * 3.2 + 0.38, yf + 4, yf + 4.13, 0.12, 0.84), M); }
      bag.add('#d9d0bb', box(-3.6, 3.6, G - 0.5, yf, -0.3, 2.1), M); for (let i = 0; i < 6; i++) { const y = yf - (i + 1) * 0.18; bag.add(i % 2 ? '#ddd5c4' : '#99553f', box(-2.2, 2.2, G - 0.5, y + 0.18, 2.1 + i * 0.34, 2.1 + (i + 1) * 0.34), M); }
      for (const s of [-1, 1]) { bag.add('#e9dfc6', box(s * 3.1 - 0.5, s * 3.1 + 0.5, G - 0.5, yf + 0.3, 2.1, 3.2), M); bag.add('#a5533c', box(s * 3.1 - 0.58, s * 3.1 + 0.58, yf + 0.3, yf + 0.42, 2.03, 3.27), M); rail(bag, M, s * 0.8, 2.1, yf, s * 0.8, 4.1, G, { n: 2 }); pot(bag, F, s * 3.3 + 0.1, -7.4); }
      // loft's small round-arched windows either side of the gable
      for (const s of [-1, 1]) win(bag, plane(loft, 'n', s * 8.4 + 0.1, 0), 0, G + 4.4, 1.0, 1.55, { arch: true, bars: [2, 1], fan: false, frame: '#333a36', glass: '#2e3739' });
      // garden porch: lean-to on timber posts across the south side, door and side windows
      const Ms = plane(core, 's', 0.1), Gs = gy(F, 0, 7); for (let i = -2; i <= 2; i++) { if (i) win(bag, Ms, i * 2.4, Gs + 0.55, 1.5, 2.1); } win(bag, Ms, 0, Gs + 0.45, 1.9, 2.5, { frame: '#1f2f2a', bars: [2, 3] }); bag.add('#99553f', box(-6.6, 6.6, Gs - 0.5, Gs + 0.42, -0.3, 3.0), Ms); steps(bag, Ms, 0, 3.3, Gs + 0.42, 3, 3.0, { tread: '#ddd5c4' }); bag.add(TILE, triGeo(quadT([-7.4, 3.3, 3.5], [7.4, 3.3, 3.5], [7.4, 4.6, -0.3], [-7.4, 4.6, -0.3]), 1), Ms); bag.add('#6f4a33', box(-7.3, 7.3, 3.08, 3.28, 3.0, 3.2), Ms); for (let i = -3; i <= 3; i++) if (i % 3 || i === 0) { bag.add('#6f4a33', box(i * 2.3 - 0.11, i * 2.3 + 0.11, Gs + 0.4, 3.1, 2.96, 3.18), Ms); }
      // the hedge along the wings and low planting in front
      shrubRow(bag, F, -19, -5.2, -8.2, -5.2, 6, 0.8); shrubRow(bag, F, 8.4, -5.2, 18.4, -5.2, 6, 0.8);
      bag.flush(); }
    // Court: brick walks over the mapped paths, low capped walls, pots (Commons panoramio; Adelfa photo for the walk beside the bars)
    const W = frame(0, 0, 0, 0); for (const p of [[[-571, 265], [-545, 271], [-538, 270], [-531, 276], [-504, 283]], [[-538, 270], [-523, 216]], [[-510, 216], [-524, 274]], [[-558, 200], [-571, 251]], [[-550, 251], [-533, 253]], [[-487, 216], [-494, 245]], [[-542, 221], [-512, 229]], [[-461, 216], [-467, 227]]]) brickWalk(W, p);
    const C = frame(-531, 243, 14.6, heightAt(-531, 243)), cbag = Bag(C);
    lowWall(cbag, C, [-16, 0.5], [-1.9, 0.5], 0.62); lowWall(cbag, C, [1.9, 0.5], [12, 0.5], 0.62); pot(cbag, C, -2.5, -0.9); pot(cbag, C, 2.5, -0.9); pot(cbag, C, -2.5, 2); pot(cbag, C, 2.5, 2);
    const arc = (cu, cv, R, a0, a1, h) => { const n = 7; for (let i = 0; i < n; i++) { const t0 = a0 + (a1 - a0) * i / n, t1 = a0 + (a1 - a0) * (i + 1) / n; lowWall(cbag, C, [cu + R * Math.cos(t0), cv + R * Math.sin(t0)], [cu + R * Math.cos(t1), cv + R * Math.sin(t1)], h); } };
    arc(-3.5, 24, 8.5, 3.45, 4.35, 0.68); arc(-3.5, 24, 8.5, 5.05, 5.95, 0.68); pot(cbag, C, -5.2, 13.5); pot(cbag, C, -1, 14);
    cbag.flush();
    for (const s of Object.values(bags)) s.bag.flush();
  }
  // ---- a wall with real round-arched openings: faces front and back, soffits inside. holes: { x, w, ys, yt }
  function archScreen(bag, M, x0, x1, yb, yt, holes, zf, zb, col, shade = STONE_SHADE) {
    const sh = new THREE.Shape(); sh.moveTo(x0, yb); sh.lineTo(x1, yb); sh.lineTo(x1, yt); sh.lineTo(x0, yt); sh.closePath();
    for (const h of holes) { const r = h.w / 2, yc = h.yt - r, p = new THREE.Path(); p.moveTo(h.x - r, h.ys); p.lineTo(h.x + r, h.ys); p.lineTo(h.x + r, yc); p.absarc(h.x, yc, r, 0, Math.PI, false); p.lineTo(h.x - r, h.ys); sh.holes.push(p); }
    bag.add(col, new THREE.ShapeGeometry(sh, 6).translate(0, 0, zf), M); const back = new THREE.ShapeGeometry(sh, 6).translate(0, 0, zb), n = back.attributes.normal.array; for (let i = 2; i < n.length; i += 3) n[i] = -1; bag.add(col, back, M);
    const ts = []; for (const h of holes) { const r = h.w / 2, yc = h.yt - r, pts = [[h.x + r, h.ys], [h.x + r, yc]]; for (let i = 1; i <= 6; i++) { const a = i / 6 * Math.PI; pts.push([h.x + r * Math.cos(a), yc + r * Math.sin(a)]); } pts.push([h.x - r, h.ys]); for (let i = 0; i < pts.length - 1; i++) ts.push(...quadT([pts[i][0], pts[i][1], zf], [pts[i + 1][0], pts[i + 1][1], zf], [pts[i + 1][0], pts[i + 1][1], zb], [pts[i][0], pts[i][1], zb])); ts.push(...quadT([h.x - r, h.ys, zf], [h.x + r, h.ys, zf], [h.x + r, h.ys, zb], [h.x - r, h.ys, zb])); }
    if (ts.length) bag.add(shade, triGeo(ts), M);
    for (const [xa, xb] of [[x0, x0], [x1, x1]]) bag.add(shade, triGeo(quadT([xa, yb, zf], [xb, yb, zb], [xb, yt, zb], [xa, yt, zf])), M);
  }
  const cypress = (bag, F, u, v, h, r) => { const y = gy(F, u, v); bag.add('#2c4f33', new THREE.ConeGeometry(r, h * 0.78, 8).translate(u, y + h * 0.61, v)); bag.add('#2c4f33', new THREE.CylinderGeometry(r, r * 0.72, h * 0.2, 8).translate(u, y + h * 0.12, v)); bag.add('#3a2c22', cyl(u, v, 0.14, 0.14, y - 0.1, y + 0.4, 5)); };
  // Block capitals from strokes, for a carved name: 5x7 grid
  const GLYPH = { T: [[0, 6, 4, 6], [2, 0, 2, 6]], O: [[0, 0, 4, 0], [4, 0, 4, 6], [0, 6, 4, 6], [0, 0, 0, 6]], Y: [[0, 6, 2, 3], [4, 6, 2, 3], [2, 0, 2, 3]], N: [[0, 0, 0, 6], [4, 0, 4, 6], [0, 6, 4, 0]], H: [[0, 0, 0, 6], [4, 0, 4, 6], [0, 3, 4, 3]], A: [[0, 0, 2, 6], [4, 0, 2, 6], [1, 2.5, 3, 2.5]], L: [[0, 0, 0, 6], [0, 0, 4, 0]] };
  const stroke = (a, b, c, d, t, z) => { const L = Math.hypot(c - a, d - b) || 1, nx = -(d - b) / L * t, ny = (c - a) / L * t; return triGeo(quadT([a - nx, b - ny, z], [c - nx, d - ny, z], [c + nx, d + ny, z], [a + nx, b + ny, z])); };
  const nameOnArc = (bag, M, str, cy, R, u, col) => { const n = str.length, step = u * 5.4 / R; [...str].forEach((ch, i) => { if (!GLYPH[ch]) return; const a = (i - (n - 1) / 2) * step, o = [Math.sin(a) * R, cy + Math.cos(a) * R], c = Math.cos(-a), sn = Math.sin(-a), X = (p, q) => [o[0] + (p - 2) * u * c - q * u * sn, o[1] + (p - 2) * u * sn + q * u * c]; for (const [p0, q0, p1, q1] of GLYPH[ch]) { const A = X(p0, q0), B = X(p1, q1); bag.add(col, stroke(A[0], A[1], B[0], B[1], u * 0.35, 0.12), M); } }); };

  // =================================================================== Toyon Hall (Bakewell & Brown, 1923)
  // Photos: Commons "Toyon Hall Stanford University.jpg" and "StanfordToyonHallfront.jpg" (west front: gabled gate "TOYON HALL", paired-arch screen on a plinth, two square belfries on the main block,
  // octagonal lanterns on the wing ends, cypresses, blue pots); R&DE Toyon courtyard banner (three round-headed timber French doors, tiered fountain). Plan: OSM, R&DE map, Esri aerial.
  // Inferred: east lounge windows; octagon size and belfry height are scaled from the photo with the LiDAR maximum (18.9 m).
  function toyon() {
    const b = byId.get('w160447376'); if (!b) return; begin('toyon');
    const F = frame(589.2, 149, 14.6, b.g), bag = Bag(F), wall = '#dcc9a2', trim = '#e8dfca', soft = '#c9b58c';
    const fx = FX({ type: 'grid', w: 1.15, h: 1.95, sp: 3.3, sill: 0.95, fh: 3.25, glass: '#2c343a', trim: '#d8cfba' });
    const e = 10, gv = gy(F, 0, 0) + 0.25, rf = { wall, ov: 0.65 };
    const main = [1.5, 15, -58.7, 58], wn = [-32, 1.9, -25.2, -13], ws = [-32, 1.9, 13.6, 25.4], lounge = [14.6, 31, -6.4, 6.4];
    walls(F, main, e, wall, fx, { gv, plain: { w: [[-13, 13.6]] } }); roof(bag, main, e, 3.6, rf);
    for (const r of [wn, ws]) { walls(F, r, e, wall, fx, { gv, plain: { w: [[r[2], r[3]]] } }); roof(bag, r, e, 3, rf); }
    walls(F, lounge, e, wall, FX({ type: 'arched', w: 2.1, h: 5.4, sp: 3.5, sill: 1.4, fh: 9.4, glass: '#2c343a', trim: '#7d5a38' }), { gv }); roof(bag, lounge, e, 3, rf);
    // main block's court face: round-headed timber French doors, windows over them
    const cr = [1.5, 15, -13, 13.6], W = '#8b5e34', yc = gy(F, -4, 0.3) + 0.45;
    for (const [v, w, h] of [[0.3, 2.6, 3.9], [-5.7, 2.2, 3.4], [6.3, 2.2, 3.4]]) win(bag, plane(cr, 'w', v), 0, yc, w, h, { arch: true, frame: W, bars: [2, 3], reveal: soft, rw: 0.28, glass: '#36302a' });
    for (const v of [-9.8, 10.4]) win(bag, plane(cr, 'w', v), 0, yc + 0.6, 1.25, 2);
    for (const v of [-7.6, -5.6, -2.4, 3, 6.2, 8.2]) for (const y of [yc + 3.9, yc + 7]) win(bag, plane(cr, 'w', v), 0, y - 0.1, 1.25, 2, { frame: '#d8cfba' });
    win(bag, plane(cr, 'w', 0.3), 0, yc + 4.4, 1.6, 2.5, { arch: true, frame: '#d8cfba', bars: [2, 2] }); win(bag, plane(cr, 'w', 0.3), 0, yc + 7.25, 1.6, 2);
    bag.add('#c9c0ac', box(-1.6, 0.2, yc - 1.2, yc - 0.03, -10.5, 11.1)); steps(bag, plane([-1.6, 0, -2, 2.6], 'w', 0.3), 0, 5, yc - 0.03, 2, 0, { tread: '#c9c0ac' });
    // square belfries at the court's inner corners: two arches on each face, pyramid tile cap
    for (const v0 of [-14.8, 9.6]) { const r = [-1.8, 3.6, v0, v0 + 5.4], y0 = 16.8; walls(F, r, y0, wall, null); roof(bag, r, y0, 1.7, { wall, ov: 0.6 }); bag.add(trim, box(r[0] - 0.14, r[1] + 0.14, y0 - 0.35, y0, r[2] - 0.14, r[3] + 0.14)); for (const [sd, c] of [['w', v0 + 2.7], ['n', 0.9], ['s', 0.9]]) { const M = plane(r, sd, c); for (const x of [-1.15, 1.15]) win(bag, M, x, 12.4, 1.15, 3.5, { arch: true, bars: [1, 1], fan: false, frame: trim, glass: '#2f2c28', reveal: soft, rw: 0.16 }); } }
    // octagonal lanterns over the wing ends, three-part arched faces, low tile cone; the square body below has a tall arch
    for (const [r, c] of [[wn, -19.3], [ws, 19.6]]) { const R = 5.3, cu = -26.6, y0 = e - 0.6, y1 = 15.6, ap = R * Math.cos(Math.PI / 8); const G = gy(F, -33, c);
      bag.add(wall, new THREE.CylinderGeometry(R, R, y1 - y0, 8, 1, true, Math.PI / 8).translate(cu, (y0 + y1) / 2, c)); bag.add(trim, new THREE.CylinderGeometry(R + 0.22, R + 0.22, 0.34, 8, 1, false, Math.PI / 8).translate(cu, y1 - 0.15, c)); bag.add(TILE, new THREE.ConeGeometry(R + 0.8, 2.9, 8, 1, false, Math.PI / 8).translate(cu, y1 + 1.45, c));
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, M = new THREE.Matrix4().makeRotationY(a).setPosition(cu + Math.sin(a) * ap, 0, c + Math.cos(a) * ap); for (const x of [-0.82, 0.82]) win(bag, M, x, y0 + 1.1, 0.95, 3.3, { arch: true, bars: [1, 1], fan: false, frame: trim, glass: '#2b2926' }); }
      const Mw = plane(r, 'w', c); win(bag, Mw, 0, G + 0.5, 2.6, 4.2, { arch: true, bars: [1, 1], fan: false, frame: trim, glass: '#3a3228', reveal: soft, rw: 0.3 }); for (const x of [-4, 4]) { win(bag, Mw, x, G + 1.1, 1.05, 1.9, { frame: '#d8cfba' }); win(bag, Mw, x, G + 4.3, 1.05, 2, { frame: '#d8cfba' }); } win(bag, Mw, 0, G + 5.5, 1.3, 2.6, { frame: '#d8cfba' }); for (const s of [-1, 1]) bag.add(trim, QUAD(s < 0 ? -5.8 : 1.65, s < 0 ? -1.65 : 5.8, G + 4.05, G + 4.2, 0.11), Mw); }
    // the arcaded screen across the court's mouth and its gate
    const sc = [-32, -29.8, -13, 13.6], M = plane(sc, 'w', 0.3), G = gy(F, -31, 0.3), ys = G + 1.65, ytop = G + 3.75, top = G + 4.55, cols = [];
    const bays = s => [0, 1, 2].map(i => s * (5.1 + i * 3.2));
    for (const s of [-1, 1]) { const x0 = s < 0 ? -13.3 : 3.6, x1 = s < 0 ? -3.6 : 13.3, holes = []; for (const c of bays(s)) { for (const d of [-0.62, 0.62]) holes.push({ x: c + d, w: 1.02, ys, yt: ytop }); cols.push(c); }
      archScreen(bag, M, x0, x1, G - 0.6, top, holes, 0, -2.2, wall, soft); for (const c of cols.slice(-3)) { bag.add(trim, cyl(c, -1.1, 0.13, 0.11, ys, ytop - 0.3, 6), M); bag.add(trim, box(c - 0.22, c + 0.22, ytop - 0.32, ytop - 0.1, -1.3, -0.9), M); bag.add(trim, box(c - 0.2, c + 0.2, ys, ys + 0.12, -1.3, -0.9), M); }
      bag.add(trim, box(x0, x1, ys - 0.12, ys, -2.32, 0.12), M); roof(bag, [-32, -29.8, s < 0 ? -13 : 3.9, s < 0 ? -3.3 : 13.6], top, 1.0, { axis: 'v', wall, ov: 0.45, hip: false, rake: 0.1 }); }
    archScreen(bag, M, -3.75, 3.75, G - 0.6, G + 4.95, [{ x: 0, w: 2.6, ys: G - 0.6, yt: G + 4.1 }], 0.5, -2.7, wall, soft);
    bag.add(trim, ringGeo(0, G + 2.8, 1.3, 1.92, 0.61), M); bag.add(trim, QUAD(-3.75, 3.75, G + 4.85, G + 4.97, 0.61), M); nameOnArc(bag, M, 'TOYON HALL', G + 2.8, 2.2, 0.075, '#8c3f2b');
    for (const s of [-1, 1]) { bag.add(trim, cyl(s * 1.62, 0.2, 0.16, 0.14, G, G + 2.75, 8), M); bag.add(trim, cyl(s * 1.62, -2.4, 0.16, 0.14, G, G + 2.75, 8), M); bag.add(trim, box(s * 1.62 - 0.28, s * 1.62 + 0.28, G + 2.72, G + 2.98, -2.7, 0.5), M); }
    roof(bag, [-32.5, -29.3, -3.75, 4.35], G + 4.95, 1.8, { axis: 'u', hip: false, wall, ov: 0.45, rake: 0.42 });
    bag.add('#27292a', cyl(0, -1, 0.17, 0.17, G + 3.35, G + 3.75, 8), M);
    // plants and pots at the screen, cypresses behind it, tiered fountain in the court
    shrubRow(bag, F, -33.8, -13, -33.8, -5, 5, 1.05); shrubRow(bag, F, -33.8, 5.5, -33.8, 13.5, 5, 1.05);
    for (const v of [-3.6, 4.2]) { const u = -33.4, y = gy(F, u, v); bag.add('#2c4f8c', cyl(u, v, 0.26, 0.38, y, y + 0.7, 8)); bag.add('#47753b', new THREE.IcosahedronGeometry(0.4, 0).translate(u, y + 1, v)); }
    cypress(bag, F, -27, -10.4, 13, 1.1); cypress(bag, F, -27.5, 11, 19, 1.9); cypress(bag, F, -3.5, 7.6, 9, 1.3); cypress(bag, F, -3.5, -7, 8, 1.1);
    const fu = -15, fv = 0.3, fy = gy(F, fu, fv); bag.add('#8f6a55', cyl(fu, fv, 3.5, 3.5, fy - 0.4, fy + 0.5, 16)); bag.add('#5f8f9a', new THREE.CircleGeometry(3.2, 16).rotateX(-Math.PI / 2).translate(fu, fy + 0.53, fv)); bag.add('#b2a68f', cyl(fu, fv, 0.45, 0.32, fy + 0.5, fy + 1.3, 8)); bag.add('#b2a68f', cyl(fu, fv, 0.5, 1.6, fy + 1.3, fy + 1.65, 12)); bag.add('#b2a68f', cyl(fu, fv, 0.12, 0.1, fy + 1.6, fy + 2.3, 6));
    brickWalk(frame(0, 0, 0, 0), [F.P(-29.5, 0.3), F.P(1.5, 0.3)], 3.2, '#cdc6b8'); brickWalk(frame(0, 0, 0, 0), [F.P(-37, 0.3), F.P(-32, 0.3)], 5, '#a8604a');
    bag.flush();
  }

  // =================================================================== Branner Hall (Bakewell & Brown, 1924)
  // Photos: R&DE Branner banner P1016104 (entrance: three deep arches between pale stepped buttresses, "BRANNER HALL 655", iron balcony above, cypresses and palms) and Commons "Branner Hall Stanford University.jpg"
  // (court: tall round-headed timber doors on the ground floor, low terrace wall, clipped beds, brick-red walk). Plan: OSM, R&DE map, Esri aerial. Inferred: the entrance repeated on the east leg; dining wing heights.
  function branner() {
    const b = byId.get('w232805657'); if (!b) return; begin('branner');
    const F = frame(652.5, 203.4, 14.9, b.g), bag = Bag(F), wall = '#ebdfc4', buff = '#f1e9d6', rf = { wall, ov: 0.7 }, e = 10.3, gv = gy(F, 0, 25) + 0.2;
    const fx = FX({ type: 'grid', w: 1.15, h: 1.85, sp: 3, sill: 1, fh: 3.3, glass: '#333b42', trim: '#f0e9d8' });
    const bar = [-51, 51.5, 10.9, 23], lL = [-25.2, -13, 22.7, 52.3], lR = [13.7, 25.6, 22.7, 52.3], core = [-12.9, 13.6, -4.5, 11.3], stem = [-5.8, 6.4, -28.9, -4.1], din = [-12.6, 11.8, -40.9, -28.5];
    walls(F, bar, e, wall, fx, { gv, groundPlain: { s: 4.2 + gv } }); roof(bag, bar, e, 3.2, rf);
    for (const r of [lL, lR]) { walls(F, r, e, wall, fx, { gv, plain: { s: [[r[0], r[1]]] } }); roof(bag, r, e, 3.2, rf); }
    walls(F, core, e, wall, fx, { gv }); roof(bag, core, e, 3.2, rf);
    const L = FX({ type: 'arched', w: 1.5, h: 3.2, sp: 3.5, sill: 0.9, fh: 6, glass: '#333b42', trim: '#a8763e' });
    walls(F, stem, 5.6, wall, L, { gv: gy(F, 0, -16) + 0.2 }); roof(bag, stem, 5.6, 2.4, rf); walls(F, din, 5, wall, L, { gv: gy(F, 0, -35) + 0.2 }); roof(bag, din, 5, 2, rf);
    // ground floor toward the court: tall round-headed timber French doors between the legs and outside them
    const W = '#a8763e';
    for (let i = -3; i <= 3; i++) { const u = i * 3.55 + 0.2, Ms = plane(bar, 's', u), y0 = gy(F, u, 25) + 0.45; win(bag, Ms, 0, y0, 2, 3.3, { arch: true, frame: W, glass: '#3b3530', bars: [2, 3], reveal: '#d5c7a4', rw: 0.2 }); }
    for (const u of [-46, -42, -38, -34, -29.5, 30, 34, 38, 42, 46]) { const Ms = plane(bar, 's', u), y0 = gy(F, u, 25) + 1.1; win(bag, Ms, 0, y0, 1.25, 1.9, { frame: '#f0e9d8' }); }
    // low terrace wall and steps in front of those doors, beds along the walk
    lowWall(bag, F, [-12.4, 27.2], [-3, 27.2], 0.75, { wall: '#efe7d2', capC: '#e2d6bb' }); lowWall(bag, F, [3.4, 27.2], [12.8, 27.2], 0.75, { wall: '#efe7d2', capC: '#e2d6bb' }); bag.add('#d8cfba', box(-12.4, 12.8, gy(F, 0, 25) - 0.6, gy(F, 0, 25) + 0.42, 22.7, 27.2));
    steps(bag, new THREE.Matrix4().makeTranslation(0.2, 0, 27.2), 0, 5.6, gy(F, 0, 25) + 0.42, 3, 0, { tread: '#d8cfba' });
    shrubRow(bag, F, -12, 47, -2, 47, 7, 0.75); shrubRow(bag, F, 2.5, 47, 12.5, 47, 7, 0.75); shrubRow(bag, F, -46, 25, -28, 25, 8, 0.8); shrubRow(bag, F, 28, 25, 46, 25, 8, 0.8);
    // the entrance on each leg's south end: three arches, stepped buttresses, name over the middle arch, iron balcony
    for (const r of [lL, lR]) { const cu = (r[0] + r[1]) / 2, M = plane(r, 's', cu), G = gy(F, cu, r[3] + 1.5), hw = (r[1] - r[0]) / 2 + 0.3, yt = G + 4.7, ys = G + 0.55, holes = [-1, 0, 1].map(i => ({ x: i * 4, w: 2.75, ys, yt: G + 3.9 }));
      bag.add(STONE_SHADE, QUAD(-hw + 0.1, hw - 0.1, G - 0.4, yt, 0.11), M); archScreen(bag, M, -hw, hw, G - 0.6, yt, holes, 2.35, 0.2, wall, '#cdbf9e');
      bag.add(buff, box(-hw, hw, yt, yt + 0.22, 0.1, 2.55), M); bag.add('#d8cfba', box(-hw, hw, G - 0.6, ys, -0.3, 2.47), M); steps(bag, M, 0, 4, ys, 3, 2.47, { tread: '#d8cfba' }); for (const s of [-1, 1]) rail(bag, M, s * 1.9, 2.4, ys, s * 1.9, 3.3, G, { n: 1 });
      for (const x of [-6, -2, 2, 6]) { bag.add(buff, box(x - 0.42, x + 0.42, G - 0.5, G + 3.3, 2.0, 2.95), M); bag.add(buff, triGeo(quadT([x - 0.42, G + 3.3, 2.95], [x + 0.42, G + 3.3, 2.95], [x + 0.42, G + 4.25, 2.3], [x - 0.42, G + 4.25, 2.3]), 1), M); }
      win(bag, M, 0, ys + 0.02, 1.8, 2.95, { arch: true, frame: W, glass: '#3b3530', bars: [2, 3], dz: 0.11 }); for (const s of [-1, 1]) win(bag, M, s * 4, ys + 0.2, 1.7, 2.75, { arch: true, frame: W, glass: '#3b3530', bars: [2, 3], dz: 0.11 });
      for (const [p0, q0, p1, q1] of [[-1.2, 0, 1.2, 0], [-0.8, -0.24, 0.8, -0.24]]) bag.add('#4a4238', stroke(p0, G + 4.38 + q0, p1, G + 4.38 + q1, 0.045, 2.47), M);
      const yb = yt + 0.22, rr = '#2b2f2e'; for (let i = 0; i <= 48; i++) { const x = -hw + 2 * hw * i / 48; bag.add(rr, box(x - 0.012, x + 0.012, yb, yb + 1, 2.42, 2.46), M); } bag.add(rr, box(-hw, hw, yb + 0.97, yb + 1.03, 2.4, 2.48), M);
      for (const x of [-3.9, 0, 3.9]) { win(bag, M, x, yb + 0.15, 1.3, 2.25, { frame: '#f0e9d8' }); win(bag, M, x, yb + 3.35 - 0.05, 1.3, 1.8, { frame: '#f0e9d8' }); } bag.add(rr, QUAD(-hw + 0.3, hw - 0.3, yb + 2.6, yb + 2.66, 0.11), M);
      cypress(bag, F, cu - 7.4, r[3] + 1.6, 10, 0.7); cypress(bag, F, cu + 7.4, r[3] + 1.6, 10, 0.7); shrubRow(bag, F, cu + 8.7, r[3] + 0.2, cu + 8.7, r[3] - 6, 3, 0.8); }
    bag.flush();
  }

  // =================================================================== Gerhard Casper Quad: Kimball, Lantana, Castaño, Ng (Fisher-Friedman-era, 1991-2 and later)
  // Photos: R&DE Casper Quad page: Kimball_front-entr (centre bay in cast-stone frame, tall glazed entry, balconette, cross hip, white-framed gridded windows, ochre stucco, stone planter walls),
  // Lantana Exterior 3 and Castano Exterior 1 (square tower with three slots under a deep flat eave), banner; BAR "Stanford Ng" (tower, ribbon top floor, white frames).
  // OSM plans and baked LiDAR roofs are kept: they match the aerial. Tower positions are inferred: no photo fixes where they sit on the plan.
  const CASPER = {
    w232805713: { fh: 3.3, h: 10.2, wall: '#ddc48f', tower: null },
    w232805704: { fh: 3.3, h: 10.2, wall: '#e0c893', tower: { c: [833.6, 186.1], deg: 14.9, r: [8.5, 15.5, -2, 5], top: 15.2 } },
    w232805719: { fh: 3.3, h: 10.2, wall: '#e0c893', tower: { c: [816.9, 259.9], deg: 15.1, r: [6.2, 13.2, -8.4, -1.4], top: 15.2 } },
    w565268627: { fh: 3.4, h: 10.6, wall: '#d9c6a0', tower: { c: [761.7, 158.8], deg: 15.1, r: [-6.8, -0.8, -2.5, 3.5], top: 15.6 }, slitC: '#e8e2d2' },
  };
  function casperQuad() {
    begin('casperQuad');
    for (const [id, T] of Object.entries(CASPER)) { const b = byId.get(id); if (!b) continue;
      const S = style({ wall: T.wall, roof: TILE, trim: '#f3efe4', glass: '#2f3a42', win: { type: 'grid', w: 1.75, h: 1.75, sp: 3.5, sill: 0.8 }, floorH: T.fh, base: { h: 0.6, col: '#c2a97a' }, cornice: { h: 0.32, col: '#ede2c6' }, eave: 0.9 });
      addBuilding(b.rings, T.h, S, { idx: b.idx, id: b.id, ground: b.g, base: b.g - 1.5 });
      if (T.tower) { const t = T.tower, F = frame(t.c[0], t.c[1], t.deg, b.g), bag = Bag(F), r = t.r, cu = (r[0] + r[1]) / 2, cv = (r[2] + r[3]) / 2, hw = (r[1] - r[0]) / 2;
        walls(F, r, t.top, T.wall, null); roof(bag, [r[0], r[1], r[2], r[3]], t.top, 1.2, { wall: T.wall, ov: 1.25, rake: 1.2, soffit: '#5a4030' }); bag.add('#efe4c9', box(r[0] - 0.12, r[1] + 0.12, t.top - 0.42, t.top - 0.1, r[2] - 0.12, r[3] + 0.12));
        for (const [s, c] of [['n', cu], ['e', cv], ['s', cu], ['w', cv]]) { const M = plane(r, s, c); for (const x of [-hw * 0.52, 0, hw * 0.52]) { bag.add(T.slitC ? '#3a3f42' : '#c58a3e', QUAD(x - 0.42, x + 0.42, t.top - 3.5, t.top - 0.7, 0.11), M); } bag.add('#2f3a42', QUAD(-0.95, 0.95, T.h + 0.5, t.top - 4.5, 0.11), M); bag.add('#f3efe4', QUAD(-1.05, 1.05, T.h + 0.28, T.h + 0.5, 0.11), M); }
        bag.flush(); }
    }
    // Kimball's south entrance bay
    const kb = byId.get('w232805713'); if (kb) { const F = frame(736.4, 265.6, 18.1, kb.g), bag = Bag(F), r = [-7.5, 2.2, -5, 1.9], cu = -2.65, M = plane(r, 's', cu), G = gy(F, cu, 3.5), St = '#e9dfc8', Sh = '#c2a97a', y1 = 8.1;
      bag.add(St, QUAD(-2.9, -1.8, G - 0.3, y1 - 0.95, 0.11), M); bag.add(St, QUAD(1.8, 2.9, G - 0.3, y1 - 0.95, 0.11), M); bag.add(St, QUAD(-2.9, 2.9, y1 - 0.95, y1, 0.11), M);
      bag.add(Sh, QUAD(-1.8, 1.8, G + 6.95, y1 - 0.95, 0.11), M); win(bag, M, 0, G + 0.1, 3.3, 6.85, { frame: '#f3efe4', glass: '#2f3a42', bars: [3, 5] });      const yb = y1 + 0.02; bag.add(St, box(-2.9, 2.9, y1 - 0.2, yb, -0.3, 0.8), M); for (let i = 0; i <= 14; i++) { const x = -2.7 + 5.4 * i / 14; bag.add('#efe9dc', cyl(x, 0.6, 0.03, 0.03, yb, yb + 0.8, 4), M); } bag.add('#efe9dc', box(-2.8, 2.8, yb + 0.8, yb + 0.9, 0.5, 0.7), M); win(bag, M, 0, yb + 0.15, 1.9, 1.7, { frame: '#f3efe4', glass: '#2f3a42' });
      roof(bag, [-7.5, 2.2, -5, 1.9], 10.2, 2.4, { hip: true, axis: 'v', wall: CASPER.w232805713.wall, ov: 0.85 });
      lowWall(bag, F, [-10.5, 8.6], [-5.6, 8.6], 1.1, { t: 0.55, wall: '#c9b48a', capC: '#ddd0ae', capH: 0.1 }); lowWall(bag, F, [0.3, 8.6], [5.2, 8.6], 1.1, { t: 0.55, wall: '#c9b48a', capC: '#ddd0ae', capH: 0.1 });
      brickWalk(frame(0, 0, 0, 0), [F.P(cu, 1.9), F.P(cu, 12)], 4.6, '#cdc6b8'); bag.flush(); }
  }

  // =================================================================== Crothers and Crothers Memorial (1948, 1955; renovated 2009)
  // Photos: R&DE Crothers page: Crothers Memorial Exterior 5 (taupe stucco, grouped dark-framed windows, full-height recessed glass entry bay with timber balconies), Crothers 45 (same, gardens, balconied stair recess), Crothers 7 (red brick planter wall, tile roof).
  // OSM plan and baked roof kept. Entry bays on the lawn sides at mid-length (position from the aerial's bays and the photos; exact offset inferred).
  function crothers() {
    begin('crothers');
    const wf = { type: 'punched', w: 3.1, h: 1.55, sp: 5.2, sill: 1, }, dk = '#2c2925';
    for (const [id, c, deg, wall, cu, sd] of [['w26291934', [409.2, 151.8], 15, '#b9a486', -1, 'e'], ['w232841935', [469.5, 168.2], 15, '#bda88a', 6.6, 'w']]) { const b = byId.get(id); if (!b) continue;
      const S = style({ wall, roof: TILE, trim: dk, glass: '#2a3234', win: wf, floorH: 3.05, base: { h: 0.4, col: '#a18e74' }, eave: 0.8 }); addBuilding(b.rings, 9.4, S, { idx: b.idx, id: b.id, ground: b.g, base: b.g - 1.5 });
      const F = frame(c[0], c[1], deg, b.g), bag = Bag(F), r = [cu - (sd === 'e' ? 14 : 0), cu + (sd === 'w' ? 14 : 0), -30, 30], M = plane(r, sd, 0), G = gy(F, sd === 'e' ? cu + 1.5 : cu - 1.5, 0), wb = 3.4;
      bag.add('#2f363a', QUAD(-wb, wb, G, 9.1, 0.11), M); for (const x of [-wb, -wb / 3, wb / 3, wb]) bag.add(dk, QUAD(x - 0.07, x + 0.07, G, 9.1, 0.2), M); bag.add('#70492c', QUAD(-wb, wb, G + 2.72, G + 2.9, 0.3), M);
      for (const y of [3.1, 6.15]) { bag.add('#4b3424', box(-wb, wb, G + y - 0.1, G + y + 0.06, -0.3, 0.75), M); for (let i = 0; i <= 12; i++) { const x = -wb + 2 * wb * i / 12; bag.add('#4b3424', box(x - 0.035, x + 0.035, G + y + 0.06, G + y + 1.08, 0.65, 0.72), M); } bag.add('#4b3424', box(-wb, wb, G + y + 1.04, G + y + 1.12, 0.62, 0.76), M); }
      bag.add('#4e3a28', QUAD(-1.6, 1.6, G, G + 2.55, 0.3), M); bag.add('#39434a', QUAD(-1.3, -0.1, G + 0.2, G + 2.35, 0.4), M); bag.add('#39434a', QUAD(0.1, 1.3, G + 0.2, G + 2.35, 0.4), M);
      bag.flush(); }
    // Crothers 7: red brick planter along the south end of Crothers Memorial (inferred position)
    const F = frame(469.5, 168.2, 15, heightAt(469.5, 168.2)), bag = Bag(F); lowWall(bag, F, [-16, 49], [6, 49], 0.85, { t: 0.5, wall: '#a9543f', capC: '#b05f49', capH: 0.1 }); shrubRow(bag, F, -15, 50, 5, 50, 8, 0.7); bag.flush();
  }

  return { lagunitaCourt, toyon, branner, casperQuad, crothers };
}
