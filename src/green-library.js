// Green Library exterior, all sides. Called from landmarks-campus.js (greenLibrary, greenEast), same geometry protocol.
// Frame for both wings: origin (245, 70), u along the campus grid (east), v south. Refs in data/styles/campus-refs.md section 1.
//
// Bing Wing (Bakewell & Brown, 1919). HABS CA-2613 sheets 15 and 16 (measured elevations) set every bay below; LiDAR confirms eaves
// and ridges. Two long hipped bars (eave 16, ridge 20) run east from a taller front pavilion (eave 20.6, hip ridge 26):
//   north bar: reading rooms, 12 tall arched windows over paired windows over basement pairs
//   south bar: book stacks, 11 groups of three narrow lights, seven tiers, floor to eave
//   west: three giant arches between piers, oak doors in a column loggia, attic of colonnettes; a column loggia under a tile
//   lean-to on each side, two arched windows above it
//   east ends: north two arches over pairs, south two stack groups, corner piers with quoins. Rotunda lantern and skylight on the roof.
// Walls are thin panels with real openings and reveals around a dark core that carries the collision.
const FONT = { C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'], E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'], I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'], L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'], G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'], R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'], N: ['10001', '11001', '10101', '10101', '10011', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'], A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'], Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'], '.': ['00000', '00000', '00000', '00000', '00000', '00000', '00100'] };

export function greenBuilders({ THREE, ctx, byId, addBuilding, addSeg, frame, begin, putAll, box, cyl, triGeo, quadT, local, post, solid, style, block, gy }) {
  const FX = 245, FZ = 70, DEG = 14.6;
  const WALLD = '#2b2e35';
  const core = () => style({ wall: WALLD, roof: WALLD, trim: WALLD, glass: WALLD, win: { type: 'none' }, floorH: 5, base: null, cornice: null });
  // A colour bucket per builder: every part goes through add(), flush() merges each colour once.
  const bucket = () => {
    const m = new Map();
    return { add(c, ...g) { let l = m.get(c); if (!l) m.set(c, l = []); l.push(...g); }, flush(F) { for (const [c, l] of m) putAll(F, l, c); m.clear(); } };
  };

  // Wall panel a -> b (frame u, v), outward is right of the walk with +v down, local z outward. Openings {x0, x1, y0, y1, arch} get reveals
  // and a pane at depth d. One grid through every opening's edges so cells share corners (no T-junction cracks). All arches of one
  // panel must share spring and crown; rectangles at other heights go in their own panel.
  function panel(K, a, b, y0, y1, holes, { d = 0.55, wall, rev, glass }) {
    const t = [b[0] - a[0], b[1] - a[1]], L = Math.hypot(...t), M = local([a[0], a[1], 0], t), ts = [], rs = [], gs = [];
    const xs = new Set([0, L]), ys = new Set([y0, y1]);
    const arc = (h, k) => { const r = (h.x1 - h.x0) / 2, th = k / 8 * Math.PI; return [h.x0 + r + Math.cos(th) * r, h.y1 - r + Math.sin(th) * r, 0]; };
    for (const h of holes) {
      xs.add(h.x0); xs.add(h.x1); ys.add(h.y0); ys.add(h.y1);
      if (h.arch) { xs.add((h.x0 + h.x1) / 2); ys.add(h.y1 - (h.x1 - h.x0) / 2); }
      const ps = h.arch ? [[h.x0, h.y0, 0], [h.x1, h.y0, 0], ...Array.from({ length: 9 }, (_, k) => arc(h, k))] : [[h.x0, h.y0, 0], [h.x1, h.y0, 0], [h.x1, h.y1, 0], [h.x0, h.y1, 0]];
      ps.forEach((p, i) => {
        const q = ps[(i + 1) % ps.length]; if (Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) < 1e-6) return;
        rs.push(...quadT(p, q, [q[0], q[1], -d], [p[0], p[1], -d]));
      });
      const c = ps.map(p => [p[0], p[1], -d]);
      for (let i = 1; i + 1 < c.length; i++) gs.push([c[0], c[i], c[i + 1]]);
    }
    const X = [...xs].sort((p, q) => p - q), Y = [...ys].sort((p, q) => p - q);
    for (let i = 0; i + 1 < X.length; i++) for (let j = 0; j + 1 < Y.length; j++) {
      const x0 = X[i], x1 = X[i + 1], c0 = Y[j], c1 = Y[j + 1], cx = (x0 + x1) / 2, cy = (c0 + c1) / 2, h = holes.find(o => cx > o.x0 && cx < o.x1 && cy > o.y0 && cy < o.y1);
      if (!h) { ts.push(...quadT([x0, c0, 0], [x1, c0, 0], [x1, c1, 0], [x0, c1, 0])); continue; }
      if (!h.arch || cy < h.y1 - (h.x1 - h.x0) / 2) continue;
      const right = cx > (h.x0 + h.x1) / 2, C = [right ? h.x1 : h.x0, h.y1, 0];
      for (let k = right ? 0 : 4; k < (right ? 4 : 8); k++) ts.push([arc(h, k), arc(h, k + 1), C]);
    }
    const g = triGeo(ts); fixN(g, [0, 0, 1]); K.add(wall, g.applyMatrix4(M));
    if (rs.length) { K.add(rev || wall, triGeo(rs).applyMatrix4(M)); const gg = triGeo(gs); fixN(gg, [0, 0, 1]); K.add(glass, gg.applyMatrix4(M)); }
    return { M, L };
  }
  // Flat panels: force one normal whatever the winding (the building material is double sided, shading uses the normal).
  function fixN(g, n) { const a = g.attributes.normal.array; for (let i = 0; i < a.length; i += 3) { a[i] = n[0]; a[i + 1] = n[1]; a[i + 2] = n[2]; } }
  // Local helpers on a wall matrix: a box, a flat quad facing outward, a half ring, a disc.
  const B = (M, x0, x1, y0, y1, z0, z1) => box(x0, x1, y0, y1, z0, z1).applyMatrix4(M);
  const Q = (M, x0, x1, y0, y1, z) => new THREE.PlaneGeometry(x1 - x0, y1 - y0).translate((x0 + x1) / 2, (y0 + y1) / 2, z).applyMatrix4(M);
  const HALF = (M, x, y, r0, r1, z, sy = 1) => new THREE.RingGeometry(r0, r1, 12, 1, 0, Math.PI).scale(1, sy, 1).translate(x, y, z).applyMatrix4(M);
  const DISC = (M, x, y, rx, ry, z, n = 12) => new THREE.CircleGeometry(1, n).scale(rx, ry, 1).translate(x, y, z).applyMatrix4(M);

  // Hipped roof over a frame rectangle: tile slopes rising to an inner rectangle, soffit and fascia under the eave, flat cap on top.
  function hipTop(K, F, u0, u1, v0, v1, y, rise, ov, { inset = 0, tile = ['#a64e32', '#c2643f'], soffit = '#6e5240', fascia = '#7c5b43', cap = null } = {}) {
    const a = u0 - ov, b = u1 + ov, c = v0 - ov, d = v1 + ov, w = Math.min(b - a, d - c) / 2, k = Math.min(inset || w, w);
    const P = (u, v, h) => [u, y + h, v], t = [
      ...quadT(P(a, c, 0), P(b, c, 0), P(b - k, c + k, rise), P(a + k, c + k, rise)), ...quadT(P(b, c, 0), P(b, d, 0), P(b - k, d - k, rise), P(b - k, c + k, rise)),
      ...quadT(P(b, d, 0), P(a, d, 0), P(a + k, d - k, rise), P(b - k, d - k, rise)), ...quadT(P(a, d, 0), P(a, c, 0), P(a + k, c + k, rise), P(a + k, d - k, rise))];
    K.add([tile[0], tile[1], y, y + rise], triGeo(t, 1));
    if (k < w) K.add(cap || tile[1], triGeo(quadT(P(a + k, c + k, rise), P(b - k, c + k, rise), P(b - k, d - k, rise), P(a + k, d - k, rise)), 1));
    if (ov > 0) {
      K.add(soffit, triGeo(quadT(P(a, c, 0), P(a, d, 0), P(b, d, 0), P(b, c, 0)), -1));
      K.add(fascia, box(a, b, y - 0.12, y, c - 0.02, c + 0.1), box(a, b, y - 0.12, y, d - 0.1, d + 0.02), box(a - 0.02, a + 0.1, y - 0.12, y, c, d), box(b - 0.1, b + 0.02, y - 0.12, y, c, d));
    }
  }

  // ================================================================== Bing Wing
  function greenLibrary() {
    const b = byId.get('w232805680'); if (!b) return;
    begin('green');
    const F = frame(FX, FZ, DEG, b.g), K = bucket(), r = ctx.rng(1919);
    const STONE = '#dcc595', TRIM = '#ead9b2', BRICK = '#c8ad7e', BRICKH = ['#b89c6e', '#cfb486', 0, 16], RUST = '#d6b988', RUST2 = '#c9a978', DK = '#8a6a4c', SHADE = '#b49a70';
    const GL = ['#34485f', '#6d8ba8', 8, 15], GL2 = ['#2e3640', '#4d5a68', 0, 8], GLS = ['#35404c', '#6c7f90', 0, 16], WOOD = '#8a5a34', REV = '#b79e72', MUN = '#c3c7c2', BASE = '#c4a878', WARM = '#4c3b2a';
    const WS = { d: 0.55, wall: BRICKH, rev: REV, glass: GLS };

    // ---- the dark core: collision and what shows behind the wall panels. Pavilion core takes brick: its sides show above the bars.
    block(F, -52.8, 13.9, -41.2, -25.8, 15.7, core(), 'none');
    block(F, -52.8, 13.1, 1.2, 15.5, 15.7, core(), 'none');
    block(F, -21, 14.2, -25.8, 1.2, 14.6, core(), 'none');
    block(F, -56.4, -21, -28.9, 1.9, 20.2, style({ wall: BRICK, roof: BRICK, trim: BRICK, glass: BRICK, win: { type: 'none' }, floorH: 5, base: null, cornice: null }), 'none');
    solid(F, -53.5, 15, -42, -25); solid(F, -53.5, 14, 0, 16.3);

    // ---- brackets under the bars' eaves (HABS photos 7, 8: exposed rafter ends)
    const brackets = (M, L, y = 15.72) => { for (let x = 0.5; x < L - 0.2; x += 1.5) K.add(DK, B(M, x - 0.1, x + 0.1, y, 16, 0.02, 1.0)); };
    // Corner pier with long-and-short stone quoins: dir +1 runs into the wall from x, -1 from the other side.
    const pier = (M, x0, x1, y1 = 15.7, z = 0.38) => K.add(STONE, B(M, x0, x1, -1.5, y1, -0.3, z));
    const quoins = (M, x, dir, y0, y1, z = 0.38) => { for (let y = y0, i = 0; y < y1 - 0.2; y += 0.7, i++) { const w = i % 2 ? 0.55 : 0.95; K.add(i % 2 ? RUST2 : RUST, Q(M, dir > 0 ? x : x - w, dir > 0 ? x + w : x, y, y + 0.62, z + 0.1)); } };
    // An arched reading-room window with hood ring, sill and glazing grid; xc in wall coords.
    const archWin = (M, xc, w, y0, y1, glass = GL) => {
      const rr = w / 2, sp = y1 - rr;
      K.add(TRIM, HALF(M, xc, sp, rr + 0.02, rr + 0.42, 0.13), B(M, xc - rr - 0.42, xc - rr + 0.02, sp - 1.1, sp, 0.03, 0.13), B(M, xc + rr - 0.02, xc + rr + 0.42, sp - 1.1, sp, 0.03, 0.13));
      K.add(TRIM, B(M, xc - rr - 0.3, xc + rr + 0.3, y0 - 0.22, y0, -0.05, 0.22));
      const m = [], top = x => sp + Math.sqrt(Math.max(0, rr * rr - x * x));
      for (const s of [-0.5, 0, 0.5]) { const x = s * w * 0.66; m.push(Q(M, xc + x - 0.035, xc + x + 0.035, y0, top(x), -0.45)); }
      for (let y = y0 + 0.75; y < y1 - 0.2; y += 0.75) { const hw = y > sp ? Math.sqrt(Math.max(0, rr * rr - (y - sp) ** 2)) : rr; m.push(Q(M, xc - hw, xc + hw, y - 0.03, y + 0.03, -0.45)); }
      K.add(MUN, ...m);
      return { hole: { x0: xc - rr, x1: xc + rr, y0, y1, arch: true } };
    };
    // A pair of square-headed windows with a shared stone head and sill: returns the two holes.
    const pair = (M, xc, y0, y1, w = 1.3, gap = 0.42) => {
      K.add(TRIM, B(M, xc - w - gap / 2 - 0.16, xc + w + gap / 2 + 0.16, y0 - 0.16, y0, -0.05, 0.18), B(M, xc - w - gap / 2 - 0.16, xc + w + gap / 2 + 0.16, y1, y1 + 0.2, -0.05, 0.18), B(M, xc - gap / 2, xc + gap / 2, y0, y1, -0.05, 0.1));
      const m = [];
      for (const s of [-1, 1]) { const c = xc + s * (w + gap) / 2; m.push(Q(M, c - 0.03, c + 0.03, y0, y1, -0.45), Q(M, c - w / 2, c + w / 2, (y0 + y1) / 2 - 0.03, (y0 + y1) / 2 + 0.03, -0.45)); }
      K.add(MUN, ...m);
      return [{ x0: xc - w - gap / 2, x1: xc - gap / 2, y0, y1 }, { x0: xc + gap / 2, x1: xc + w + gap / 2, y0, y1 }];
    };
    // Reading-room bays on a wall a -> b at the given window centres: arch over pair over basement pair, string courses, cornice.
    const reading = (a, b0, centres, w = 3.2) => {
      const lo = [], hi = [], L = Math.hypot(b0[0] - a[0], b0[1] - a[1]), M0 = local([a[0], a[1], 0], [b0[0] - a[0], b0[1] - a[1]]);
      for (const c of centres) { hi.push(archWin(M0, c, w, 8.4, 14.5).hole); lo.push(...pair(M0, c, 2.9, 5.8), ...pair(M0, c, 0.45, 1.5)); }
      panel(K, a, b0, -1.5, 7.8, lo, WS); panel(K, a, b0, 7.8, 15.8, hi, WS);
      K.add(TRIM, B(M0, 0, L, 7.45, 7.95, -0.1, 0.16)); K.add(BASE, B(M0, 0, L, -1.5, 0.3, -0.1, 0.15));
      K.add(STONE, B(M0, -0.1, L + 0.1, 15.3, 15.8, -0.1, 0.34));
      brackets(M0, L);
      return M0;
    };

    // ---- north wall (HABS sheet 15): pier, 11 bays at 4.7 m, pier, one bay, pier
    {
      const a = [15, -42], e = [-53.5, -42], cs = Array.from({ length: 11 }, (_, i) => 2.4 + 4.7 * (i + 0.5)).concat(61.4), M = reading(a, e, cs);
      pier(M, 0, 2.4); pier(M, 54.1, 57); pier(M, 65.3, 68.5);
      quoins(M, 2.4, 1, 0.3, 15.2); quoins(M, 65.3, -1, 0.3, 15.2);
    }
    // ---- north end of the east side: two arches over pairs between corner piers (HABS sheet 16, photo 7)
    {
      const M = reading([15, -25], [15, -42], [8.5 - 3.2, 8.5 + 3.2], 3.0);
      pier(M, 0, 1.9); pier(M, 15.1, 17);
      quoins(M, 1.9, 1, 0.3, 15.2); quoins(M, 15.1, -1, 0.3, 15.2);
      K.add(STONE, B(M, 0, 17, 15.3, 15.8, -0.1, 0.34));
    }
    // ---- book stacks: a group is one tall opening; three lights, seven tiers set in the reveal (HABS sheets 8, 16)
    const stacks = (M, xc) => {
      const w = 3.1, y0 = 0.6, y1 = 15, T = 7, gs = [], tier = (y1 - y0) / T;
      for (const s of [-1, 1]) gs.push(B(M, xc + s * w / 6 - 0.17, xc + s * w / 6 + 0.17, y0, y1, -0.42, -0.08));
      for (let i = 1; i < T; i++) gs.push(B(M, xc - w / 2, xc + w / 2, y0 + i * tier - 0.14, y0 + i * tier + 0.14, -0.42, -0.08));
      K.add(BRICK, ...gs);
      return { x0: xc - w / 2, x1: xc + w / 2, y0, y1 };
    };
    // ---- south wall: the west bay as on the north side, then 11 stack groups at 4.58 m (HABS sheet 16)
    {
      const a = [-53.5, 16.3], e = [14, 16.3], L = 67.5, M = local([a[0], a[1], 0], [1, 0]), split = 11.6, hs = [];
      for (let i = 0; i < 11; i++) hs.push(stacks(M, 15.5 + 4.58 * i));
      const h2 = hs.map(h => ({ ...h, x0: h.x0 - split, x1: h.x1 - split }));
      panel(K, [a[0] + split, a[1]], e, -1.5, 15.8, h2, WS);
      const lo = pair(M, 6.6, 2.9, 5.8), hi = archWin(M, 6.6, 3.2, 8.4, 14.5).hole; lo.push(...pair(M, 6.6, 0.45, 1.5));
      panel(K, a, [a[0] + split, a[1]], -1.5, 7.8, lo, WS); panel(K, a, [a[0] + split, a[1]], 7.8, 15.8, [hi], WS);
      K.add(TRIM, B(M, 0, split, 7.45, 7.95, -0.1, 0.16));
      K.add(BASE, B(M, 0, L, -1.5, 0.3, -0.1, 0.15)); K.add(STONE, B(M, -0.1, L + 0.1, 15.3, 15.8, -0.1, 0.34));
      brackets(M, L);
      pier(M, 0, 2.8); pier(M, 10.4, 12.2); pier(M, 64.6, 67.5);
      quoins(M, 2.8, 1, 0.3, 15.2); quoins(M, 64.6, -1, 0.3, 15.2);
    }
    // ---- south end of the east side: two stack groups between corner piers (HABS sheet 16, Commons "Green Library Stanford University")
    {
      const a = [14, 16.3], e = [14, 0], L = 16.3, M = local([a[0], a[1], 0], [0, -1]);
      panel(K, a, e, -1.5, 15.8, [stacks(M, L / 2 - 2.2), stacks(M, L / 2 + 2.2)], WS);
      K.add(BASE, B(M, 0, L, -1.5, 0.3, -0.1, 0.15)); K.add(STONE, B(M, -0.1, L + 0.1, 15.3, 15.8, -0.1, 0.34));
      brackets(M, L); pier(M, 0, 2.6); pier(M, L - 2.6, L);
      quoins(M, 2.6, 1, 0.3, 15.2); quoins(M, L - 2.6, -1, 0.3, 15.2);
    }

    // ---- bar roofs: hips at both ends, skylight monitor on the north ridge (HABS sheets 1, 15; LiDAR flat strip v -36..-30)
    hipTop(K, F, -53.5, 15, -42, -25, 15.95, 4.1, 1.15);
    hipTop(K, F, -53.5, 14, -0.5, 16.3, 15.95, 3.9, 1.15);
    hipTop(K, F, -21, 14, -25, -0.5, 14.8, 1.6, 0, { inset: 6 });
    {
      const y = 19.7, P = (u, v, h) => [u, y + h, v];
      K.add(['#70828f', '#a8b6bd', y, y + 1.1], triGeo([...quadT(P(-28, -36.6, 0), P(6, -36.6, 0), P(6, -33.5, 1.0), P(-28, -33.5, 1.0)), ...quadT(P(6, -30.4, 0), P(-28, -30.4, 0), P(-28, -33.5, 1.0), P(6, -33.5, 1.0))], 1));
      K.add(TRIM, box(-28, 6, y + 0.95, y + 1.1, -33.6, -33.4));
    }
    // back of the pavilion: flat tile behind the hip block (LiDAR 21 m to u -21)
    hipTop(K, F, -40, -21, -29, 1.9, 20.4, 0.7, 0.8, { inset: 3 });

    // ---- rotunda lantern (HABS sheets 13, 15): octagon, an arch on each side, tile pyramid
    {
      const c = [-13, -12], n = 8, R = 5.4, g = [];
      const P = i => { const a = Math.PI / 8 + i / n * Math.PI * 2; return [c[0] + Math.cos(a) * R, c[1] + Math.sin(a) * R]; };
      for (let i = 0; i < n; i++) {
        const A = P(i + 1), E = P(i), side = Math.hypot(E[0] - A[0], E[1] - A[1]), M = local([A[0], A[1], 0], [E[0] - A[0], E[1] - A[1]]);
        panel(K, A, E, 14, 21, [{ x0: side / 2 - 0.85, x1: side / 2 + 0.85, y0: 16.2, y1: 20, arch: true }], { d: 0.5, wall: STONE, rev: REV, glass: '#39424e' });
        g.push(B(M, -0.1, side + 0.1, 20.7, 21, -0.05, 0.25));
      }
      K.add(TRIM, ...g);
      const ts = [], top = [c[0], 24.8, c[1]];
      for (let i = 0; i < n; i++) { const a = P(i), e = P(i + 1), k = 1.12; ts.push([[c[0] + (a[0] - c[0]) * k, 21, c[1] + (a[1] - c[1]) * k], [c[0] + (e[0] - c[0]) * k, 21, c[1] + (e[1] - c[1]) * k], top]); }
      K.add(['#a64e32', '#c2643f', 21, 24.8], triGeo(ts, 1));
    }
    // the stair block east of the rotunda: three arches and a small hip (HABS sheet 16)
    {
      const u0 = 0, u1 = 8, v0 = -22, v1 = -7;
      block(F, u0 + 0.5, u1 - 0.5, v0 + 0.5, v1 - 0.5, 19.5, core(), 'none', 14);
      const M = local([u1, v1, 0], [0, -1]), L = v1 - v0, cs = [L / 2 - 3.6, L / 2, L / 2 + 3.6];
      panel(K, [u1, v1], [u1, v0], 13, 20, cs.map(c => ({ x0: c - 1.15, x1: c + 1.15, y0: 15.8, y1: 19.2, arch: true })), { d: 0.4, wall: BRICK, rev: REV, glass: '#39424e' });
      K.add(TRIM, ...cs.map(c => HALF(M, c, 18.05, 1.17, 1.45, 0.11)));
      panel(K, [u0, v0], [u0, v1], 13, 20, [], { wall: BRICK }); panel(K, [u0, v1], [u1, v1], 13, 20, [], { wall: BRICK }); panel(K, [u1, v0], [u0, v0], 13, 20, [], { wall: BRICK });
      hipTop(K, F, u0, u1, v0, v1, 20, 2, 0.7);
    }

    // ---- gabled side porches (HABS sheets 15, 16; OSM's south bump to v 24)
    for (const [v0, v1, out] of [[16.3, 24, 1], [-45.6, -42, -1]]) {
      const u0 = -56.6, u1 = -50.7, um = (u0 + u1) / 2, front = out > 0 ? v1 : v0, h = 5.6, rise = 1.9, ov = 0.5, back = out > 0 ? v0 - 0.3 : v1 + 0.3;
      K.add(STONE, box(u0, u1, -1.5, h, Math.min(v0, v1) + (out > 0 ? -0.2 : 0), Math.max(v0, v1) + (out > 0 ? 0 : 0.2)));
      solid(F, u0, u1, v0, v1);
      const Pt = (u, y, v) => [u, y, v], f2 = front + out * ov;
      K.add(['#a64e32', '#c2643f', h, h + rise], triGeo([...quadT(Pt(u0 - ov, h - 0.1, f2), Pt(um, h + rise, f2), Pt(um, h + rise, back), Pt(u0 - ov, h - 0.1, back)), ...quadT(Pt(um, h + rise, f2), Pt(u1 + ov, h - 0.1, f2), Pt(u1 + ov, h - 0.1, back), Pt(um, h + rise, back))], 1));
      const gab = triGeo([[Pt(u0, h, front), Pt(u1, h, front), Pt(um, h + rise * 0.86, front)]]); fixN(gab, [0, 0, out]); K.add(TRIM, gab);
      const M = out > 0 ? local([u0, front, 0], [1, 0]) : local([u1, front, 0], [-1, 0]), w = u1 - u0;
      K.add('#3a342c', DISC(M, w / 2, 3.4, 1.15, 1.15, 0.12, 14), Q(M, w / 2 - 1.15, w / 2 + 1.15, 0, 3.4, 0.12));
      K.add(WOOD, Q(M, w / 2 - 0.95, w / 2 + 0.95, 0, 2.9, 0.24));
      K.add(TRIM, HALF(M, w / 2, 3.4, 1.15, 1.6, 0.16), B(M, w / 2 - 1.6, w / 2 - 1.15, 0, 3.4, 0.02, 0.18), B(M, w / 2 + 1.15, w / 2 + 1.6, 0, 3.4, 0.02, 0.18));
    }

    // ---- flanking wings of the west front: column loggia under a tile lean-to, two arched windows above (photos: "Bing Wing 01-03")
    for (const [v0, v1] of [[-42, -29], [2, 16.3]]) {
      const north = v0 < -30, uw = -53.5, uf = -56.7, L = v1 - v0, M = local([uw, v0, 0], [0, 1]);
      const c = L / 2, a0 = archWin(M, c - 3.15, 3.0, 8.3, 14.4), a1 = archWin(M, c + 3.15, 3.0, 8.3, 14.4);
      panel(K, [uw, v0], [uw, v1], 7, 15.8, [a0.hole, a1.hole], { d: 0.55, wall: '#c9ad7b', rev: REV, glass: GLS });
      K.add(STONE, B(M, -0.05, L + 0.05, 15.3, 15.8, -0.1, 0.34));
      brackets(M, L);
      // ashlar: the wing walls are rough coursed stone, not brick
      for (let y = 8.0, k = 0; y < 15.2; y += 0.42, k++) for (let x = 0.25 + (k % 2) * 0.5; x < L - 0.6; x += 0.85 + r() * 0.7) {
        if (Math.abs(x - (c - 3.15)) < 1.95 && y > 8 && y < 14.9) continue; if (Math.abs(x - (c + 3.15)) < 1.95 && y > 8 && y < 14.9) continue;
        if (r() < 0.55) K.add(r() < 0.5 ? RUST : RUST2, Q(M, x, x + 0.6, y, y + 0.34, 0.1));
      }
      // outer corner pilaster
      K.add(STONE, north ? B(M, 0, 1.4, 0, 15.7, -0.2, 0.4) : B(M, L - 1.4, L, 0, 15.7, -0.2, 0.4));
      // loggia: back wall, doors and shuttered windows, ceiling
      K.add(SHADE, Q(M, 0, L, -1.5, 7, 0));
      for (const s of [-1, 1]) { K.add('#343a44', Q(M, c + s * 3.15 - 1.2, c + s * 3.15 + 1.2, 0.8, 4.2, 0.12)); K.add(MUN, Q(M, c + s * 3.15 - 0.03, c + s * 3.15 + 0.03, 0.8, 4.2, 0.16), Q(M, c + s * 3.15 - 1.2, c + s * 3.15 + 1.2, 2.45, 2.51, 0.16)); }
      K.add('#ab9470', triGeo(quadT([uw, 5.15, v0], [uw, 5.15, v1], [uf, 5.15, v1], [uf, 5.15, v0]), -1));
      // columns on a stylobate, entablature, outer pier
      const n = Math.round((L - 1.6) / 1.95), sp = (L - 1.6) / n, outerStart = north ? v0 + 1.6 : v1 - 1.6, dir = north ? 1 : -1, cols = [], Mc = local([uf, v0, 0], [0, 1]);
      cols.push(B(Mc, 0, L, -1, 0.55, -0.1, 0.45));
      for (let i = 1; i < n; i++) {
        const v = outerStart + dir * i * sp, x = v - v0;
        cols.push(cyl(uf + 0.45, v, 0.27, 0.23, 0.55, 4.45, 10), B(Mc, x - 0.36, x + 0.36, 4.45, 4.75, -0.8, -0.1), B(Mc, x - 0.32, x + 0.32, 0.55, 0.75, -0.76, -0.14));
        post(F, uf + 0.45, v, 0.3);
      }
      cols.push(B(Mc, 0, L, 4.75, 5.55, -0.98, 0.08));
      const ox0 = north ? 0 : L - 1.6, ox1 = north ? 1.6 : L;
      cols.push(B(Mc, ox0, ox1, -1, 5.7, -3.2, 0.15));
      solid(F, uf - 0.1, uw, north ? v0 : v1 - 1.6, north ? v0 + 1.6 : v1);
      K.add(TRIM, ...cols);
      // the lean-to: wall at 7.3 down to 5.75 over the columns
      const ue = uf - 0.55, Pt = (u, y, v) => [u, y, v];
      K.add(['#a64e32', '#c2643f', 5.7, 7.3], triGeo(quadT(Pt(ue, 5.72, v0 - 0.3), Pt(ue, 5.72, v1 + 0.3), Pt(uw + 0.1, 7.3, v1 + 0.3), Pt(uw + 0.1, 7.3, v0 - 0.3)), 1));
      K.add(DK, box(ue, uf, 5.58, 5.72, v0 - 0.3, v1 + 0.3));
    }

    // ---- the pavilion front, in wall coords: x = v + 29 (0..31), z = outward from the pier face (u -59.4)
    const Up = -59.4, Lp = 31, CW = 2.4, BW = 7.4, PW = 2.0, Mf = local([Up, -29, 0], [0, 1]), SL = 5.5, FLOOR = 1.2, FR = 16.9;
    const bays = [0, 1, 2].map(i => CW + BW / 2 + i * (BW + PW));
    const piers = [[0, CW], [bays[0] + BW / 2, bays[1] - BW / 2], [bays[1] + BW / 2, bays[2] - BW / 2], [Lp - CW, Lp]];
    const fp = K, S = (...g) => fp.add(STONE, ...g), T = (...g) => fp.add(TRIM, ...g);
    for (const [a, z] of piers) {
      S(B(Mf, a, z, -1, FR, -3.2, 0));                                                 // the mass
      solid(F, Up - 0.6, -56.4, a - 29, z - 29);
      // stepped plinth, reeded drum, moulded cap (photo "Bing Wing facade 1, 2")
      T(B(Mf, a - 0.38, z + 0.38, -1, 0.72, -0.1, 1.9), B(Mf, a - 0.18, z + 0.18, 0.72, 1.45, -0.1, 1.2));
      S(B(Mf, a, z, 1.45, 5.0, -0.1, 0.55));
      const n = 5, gs = [];
      for (let i = 0; i < n; i++) { const x = a + (z - a) * (i + 0.5) / n; gs.push(B(Mf, x - (z - a) / n * 0.3, x + (z - a) / n * 0.3, 1.55, 4.9, 0.5, 0.68)); }
      fp.add(RUST2, ...gs);
      T(B(Mf, a - 0.2, z + 0.2, 5.0, 5.65, -0.1, 0.88), B(Mf, a - 0.08, z + 0.08, 5.65, 5.95, -0.1, 0.42));
      // rough random ashlar between the caps and the frieze, the front's strongest texture
      for (let y = 6.05, k = 0; y < FR - 0.3; y += 0.56, k++) {
        let x = a + 0.12 + (k % 2) * 0.22;
        while (x < z - 0.3) { const w = Math.min(z - 0.12 - x, 0.5 + r() * 0.7), h = 0.3 + r() * 0.2; fp.add(r() < 0.5 ? RUST : RUST2, Q(Mf, x, x + w, y, y + h, 0.1)); x += w + 0.07; }
      }
      T(B(Mf, a - 0.05, z + 0.05, FR - 0.25, FR, -0.1, 0.2));
    }
    // corner masses run back along the sides to the wing wall
    S(B(Mf, 0, 0.28, 5.5, FR, -5.9, -3.2), B(Mf, Lp - 0.28, Lp, 5.5, FR, -5.9, -3.2), B(Mf, 0, 0.28, FR, 20.4, -5.9, -0.1), B(Mf, Lp - 0.28, Lp, FR, 20.4, -5.9, -0.1));
    const Zw = -0.8;
    for (const c of bays) {
      const x0 = c - BW / 2, x1 = c + BW / 2, Uw = Up - Zw, rr = 2.85, sill = 8.45, crown = 15.1, sp = crown - rr, Mb = local([Uw, x0 - 29, 0], [0, 1]), xm = BW / 2;
      // the arch wall with its glass
      panel(K, [Uw, x0 - 29], [Uw, x1 - 29], SL, FR + 0.1, [{ x0: xm - rr, x1: xm + rr, y0: sill, y1: crown, arch: true }], { d: 1.0, wall: STONE, rev: REV, glass: GL });
      // two orders of arch moulding and their jambs
      T(HALF(Mb, xm, sp, rr + 0.02, rr + 0.38, 0.13)); fp.add(STONE, HALF(Mb, xm, sp, rr + 0.38, rr + 0.72, 0.1));
      for (const s of [-1, 1]) {
        T(B(Mb, xm + s * (rr + 0.2) - 0.18, xm + s * (rr + 0.2) + 0.18, sill - 0.3, sp, -0.05, 0.13));
        fp.add(STONE, B(Mb, xm + s * (rr + 0.55) - 0.17, xm + s * (rr + 0.55) + 0.17, sill - 0.3, sp, -0.05, 0.1));
        // the two stone mullions: side light, centre light, side light (photo facade 2)
        const mx = xm + s * 1.72, mt = sp + Math.sqrt(rr * rr - 1.72 * 1.72);
        fp.add(STONE, B(Mb, mx - 0.26, mx + 0.26, sill, mt, -1.0, -0.72));
      }
      // glazing grid: fine bars on all three lights
      const m = [], top = x => sp + Math.sqrt(Math.max(0, rr * rr - x * x));
      for (let x = -2.5; x <= 2.51; x += 0.5) { if (Math.abs(Math.abs(x) - 1.72) < 0.3) continue; m.push(Q(Mb, xm + x - 0.025, xm + x + 0.025, sill, top(x), -0.93)); }
      for (let y = sill + 0.5; y < crown - 0.1; y += 0.5) { const hw = y > sp ? Math.sqrt(Math.max(0, rr * rr - (y - sp) ** 2)) : rr; m.push(Q(Mb, xm - hw, xm + hw, y - 0.025, y + 0.025, -0.93)); }
      fp.add(MUN, ...m);
      // stepped gable and sill over the medallion, the medallion, rosettes, trefoil heads over the openings (photo facade 1)
      T(B(Mb, xm - 3.5, xm + 3.5, sill - 0.42, sill - 0.2, -0.05, 0.3));
      const gab = triGeo([[[xm - 2.0, sill - 0.42, 0.24], [xm + 2.0, sill - 0.42, 0.24], [xm, sill + 0.2, 0.24]]]); fixN(gab, [0, 0, 1]); T(gab.applyMatrix4(Mb));
      fp.add(TRIM, DISC(Mb, xm, 7.0, 0.82, 1.02, 0.14, 16)); fp.add(RUST2, DISC(Mb, xm, 7.0, 0.62, 0.82, 0.24, 14)); fp.add('#d8c398', DISC(Mb, xm, 7.2, 0.26, 0.3, 0.34, 8), DISC(Mb, xm, 6.72, 0.34, 0.42, 0.34, 8));
      for (const s of [-1, 1]) {
        fp.add(TRIM, DISC(Mb, xm + s * 2.65, 7.2, 0.34, 0.34, 0.14, 10)); fp.add(RUST2, DISC(Mb, xm + s * 2.65, 7.2, 0.18, 0.18, 0.24, 8));
        fp.add('#cfb88c', HALF(Mb, xm + s * 1.85, SL, 0, 1.3, 0.1, 0.72));
        T(HALF(Mb, xm + s * 1.85, SL, 1.3, 1.5, 0.14, 0.72), HALF(Mb, xm + s * 1.85, SL + 0.72, 0.1, 0.3, 0.2));
      }
      // the loggia: soffit, floor, columns (one free, two engaged), doors at the back wall
      fp.add('#a99270', triGeo(quadT([Uw, SL, x0 - 29], [Uw, SL, x1 - 29], [-56.45, SL, x1 - 29], [-56.45, SL, x0 - 29]), -1));
      for (const [xc, rc] of [[c, 0.42], [x0 + 0.42, 0.32], [x1 - 0.42, 0.32]]) {
        const u = Up - Zw + 0.45, v = xc - 29;
        T(cyl(u, v, rc, rc * 0.88, FLOOR + 0.3, SL - 0.55, 12), B(Mf, xc - rc - 0.16, xc + rc + 0.16, SL - 0.55, SL, Zw - 0.45 - rc - 0.16 + 0, Zw - 0.45 + rc + 0.16), B(Mf, xc - rc - 0.12, xc + rc + 0.12, FLOOR, FLOOR + 0.3, Zw - 0.45 - rc - 0.12, Zw - 0.45 + rc + 0.12));
        if (rc > 0.4) post(F, u, v, rc);
      }
      for (const s of [-1, 1]) {
        const xd = c + s * 1.85;
        fp.add('#6a4c2e', Q(Mf, xd - 1.25, xd + 1.25, FLOOR, 5.2, -2.88));
        fp.add(WOOD, Q(Mf, xd - 1.08, xd - 0.02, FLOOR, 3.75, -2.76), Q(Mf, xd + 0.02, xd + 1.08, FLOOR, 3.75, -2.76));
        fp.add('#20252c', Q(Mf, xd - 1.08, xd + 1.08, 3.92, 5.05, -2.76), Q(Mf, xd - 0.72, xd - 0.34, 2.1, 3.3, -2.64), Q(Mf, xd + 0.34, xd + 0.72, 2.1, 3.3, -2.64));
      }
      // ---- attic above this bay: colonnette group
      const gr = [], w = 0.82, g = 0.5, nw = 4, gw = nw * w + (nw - 1) * g, xs = c - gw / 2;
      for (let i = 0; i <= nw; i++) {
        const x = i === 0 ? xs - 0.14 : i === nw ? xs + gw + 0.14 : xs + i * (w + g) - g / 2, u = Up - 0.02, v = x - 29;
        gr.push(cyl(u, v, 0.17, 0.14, 17.45, 19.2, 8), B(Mf, x - 0.26, x + 0.26, 19.2, 19.4, -0.1, 0.2));
      }
      gr.push(B(Mf, xs - 0.5, xs + gw + 0.5, 17.15, 17.42, -0.1, 0.3), B(Mf, xs - 0.5, xs + gw + 0.5, 19.4, 19.62, -0.1, 0.22));
      T(...gr);
    }
    // the frieze wall with the attic openings, then cornice and eave
    {
      const holes = [], w = 0.82, g = 0.5, nw = 4, gw = nw * w + (nw - 1) * g;
      for (const c of bays) for (let i = 0; i < nw; i++) { const x = c - gw / 2 + i * (w + g); holes.push({ x0: x, x1: x + w, y0: 17.42, y1: 19.2 }); }
      panel(K, [Up, -29], [Up, 2], FR, 20.5, holes, { d: 0.7, wall: STONE, rev: REV, glass: WARM });
      S(B(Mf, CW, Lp - CW, FR, FR + 0.05, -0.85, -0.09));                                  // underside of the frieze over the arch walls
      T(B(Mf, -0.08, Lp + 0.08, 19.72, 20.05, -0.1, 0.3));
      const dn = []; for (let x = 0.2; x < Lp - 0.1; x += 0.56) dn.push(Q(Mf, x, x + 0.3, 20.05, 20.3, 0.24));
      fp.add(DK, ...dn); T(B(Mf, -0.1, Lp + 0.1, 20.3, 20.5, -0.1, 0.42));
      // west steps: seven risers between and over the plinths (photos facade 1, 2). The drawn treads are the walkable surface
      // (solid index); the top one runs back as the loggia floor, its back buried in the core so it never sits coplanar with it.
      const st = [];
      for (let i = 0; i < 7; i++) st.push(B(Mf, CW - 0.25, Lp - CW + 0.25, -1, FLOOR * (i + 1) / 7, -3.3, 1.75 - i * 0.36));
      T(...st);
    }
    // sides of the pavilion above the bars: small triple windows (HABS sheets 15, 16), piers at the back corners
    for (const [a, walk] of [[[-41.2, -29], [-1, 0]], [[-46.2, 2], [1, 0]]]) {
      const M = local([a[0], a[1], 0], walk);
      for (let i = 0; i < 3; i++) K.add('#39424e', Q(M, 0.2 + i * 1.5, 1.2 + i * 1.5, 18, 19.6, 0.12));
    }
    // the pavilion roof: hip block 20 m deep, flat ridge with a stone coping (HABS sheet 15, LiDAR 26 m at u -48)
    hipTop(K, F, -59.4, -39.4, -29, 2, 20.5, 5.3, 1.7, { inset: 10.3, soffit: '#6b4e3a', fascia: '#8a6a4c' });
    K.add(TRIM, box(-50.5, -48.3, 25.8, 25.98, -20.1, -6.9));
    K.flush(F);
  }

  // ================================================================== East Wing (1980)
  // Photos: Commons "Green Library Stanford University.jpg", "Stanford University March 2012 40", "Stanford University (2018) - 37..39",
  // HABS photo 7, Street View Apr 2011 from Lomita. Board-formed buff concrete in stacked bands on a stepped plan: ground and second
  // floor ribbons flush in the wall behind big blank corner masses, a third floor parapet cantilevered over a raking soffit, the top
  // ribbon set back under a thin tile eave, hipped tile roofs over the stepped outline. "CECIL H. GREEN LIBRARY" over the entry.
  function greenEast() {
    const b = byId.get('w232805660'); if (!b) return;
    begin('greenEast');
    const F0 = frame(FX, FZ, DEG, b.g), F = { ...F0, ch: ctx.chunk(...F0.P(52, 2)) }, K = bucket();
    const CON = ['#b8aa8e', '#d4c6a8', 0, 12.5], CON2 = '#d2c4a6', SOF = '#bfb196', REV = '#aa9c82', JOINT = '#b5a88e', GLA = ['#303a44', '#66757f', 0, 8], GL3 = ['#34404c', '#71828f', 9.9, 11.9], ENT = ['#2a3238', '#58666f', 0, 3.8], MULL = '#2b2d30';
    // Stepped outline (OSM, LiDAR): clockwise on the map, so right of the walk is outward; starts at the forecourt's back wall.
    const O = [[20.1, 11.2], [35.3, 11.2], [35.3, 27.8], [50.4, 27.8], [50.4, 43.1], [69.2, 43.1], [69.2, 35.1], [82.8, 35.1], [82.8, 26.2], [86.4, 26.2], [86.4, -10.5], [83.4, -10.5], [83.4, -22.6], [67.9, -22.6], [67.9, -30.6], [52.8, -30.6], [52.8, -38.6], [35.2, -38.6], [35.2, -32.7], [20.1, -32.7]];
    const offs = (ring, d) => ring.map((p, i) => {
      const a = ring[(i + ring.length - 1) % ring.length], c = ring[(i + 1) % ring.length], n = (x, y) => { const t = [y[0] - x[0], y[1] - x[1]], L = Math.hypot(...t); return [-t[1] / L, t[0] / L]; };
      const n1 = n(a, p), n2 = n(p, c), k = 1 + n1[0] * n2[0] + n1[1] * n2[1];
      return [p[0] + d * (n1[0] + n2[0]) / k, p[1] + d * (n1[1] + n2[1]) / k];
    });
    const N = O.length, P = offs(O, -2.1), R = offs(O, -0.35), W3 = offs(O, -1.1), CORE = offs(O, -3.0), INN = offs(O, -2.0);
    addBuilding([CORE.map(p => F.P(...p))], 12, core(), { ground: F.g, roof: 'none' });
    for (let i = 0; i < N; i++) { const j = (i + 1) % N; if (i === N - 1) continue; addSeg(...F.P(...P[i]), ...F.P(...P[j])); }
    const EY = 11.95, EE = 12.45;
    K.add(CON, ...P.map(p => box(p[0] - 0.07, p[0] + 0.07, -1.5, 7.8, p[1] - 0.07, p[1] + 0.07))); // closes the hairline where two wall panels meet
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N, A = P[i], E = P[j], L = Math.hypot(E[0] - A[0], E[1] - A[1]), M = local([A[0], A[1], 0], [E[0] - A[0], E[1] - A[1]]);
      const entry = i === 0, court = i <= 1, west = i === N - 1, lo = [], lo2 = [];
      const c = entry ? 1.0 : L > 15 ? 2.9 : 2.1;                                            // blank corner masses (the photos' strongest read)
      const nb = L < 7 ? 0 : entry ? 3 : Math.max(1, Math.round((L - c * 2) / 5.0)), pw = 0.75, sp = nb ? (L - c * 2 + pw) / nb : 0, y1b = court ? 0.2 : 0.95;
      for (let k = 0; k < nb; k++) { const x0 = c + k * sp, x1 = x0 + sp - pw; lo.push({ x0, x1, y0: y1b, y1: 3.75 }); lo2.push({ x0, x1, y0: 5.25, y1: 7.6 }); }
      if (!west) {
        panel(K, A, E, -1.5, 4.5, lo, { d: 0.75, wall: CON, rev: REV, glass: entry ? ENT : GLA });
        panel(K, A, E, 4.5, 7.85, lo2, { d: 0.75, wall: CON, rev: REV, glass: GLA });
      } else panel(K, W3[i], W3[j], -1.5, EY, [], { wall: CON });
      // mullions in the ribbons, joints in the bands
      const mu = [];
      for (const h of lo) { for (let x = h.x0 + 1.5; x < h.x1 - 0.5; x += 1.5) mu.push(Q(M, x - 0.03, x + 0.03, h.y0, h.y1, -0.66)); }
      for (const h of lo2) { for (let x = h.x0 + 1.5; x < h.x1 - 0.5; x += 1.5) mu.push(Q(M, x - 0.03, x + 0.03, h.y0, h.y1, -0.66)); mu.push(Q(M, h.x0, h.x1, h.y1 - 0.5, h.y1 - 0.46, -0.66)); }
      if (mu.length) K.add(MULL, ...mu);
      if (L > 2) K.add(JOINT, Q(M, 0, L, 4.46, 4.54, 0.1));
      if (!court && L > 2) K.add(SOF, B(M, 0, L, -1.5, 0.75, -0.1, 0.12));
      // the raking soffit up to the parapet, then the parapet, ledge, top ribbon, eave
      const Ra = R[i], Rb = R[j], Wa = W3[i], Wb = W3[j], Oa = O[i], Ob = O[j], y = (p, h) => [p[0], h, p[1]];
      if (!west) {
        K.add(SOF, triGeo(quadT(y(A, 7.75), y(E, 7.75), y(Rb, 8.15), y(Ra, 8.15)), -1));
        panel(K, Ra, Rb, 8.15, 9.9, [], { wall: CON2 });
        const LR = Math.hypot(Rb[0] - Ra[0], Rb[1] - Ra[1]), MR = local([Ra[0], Ra[1], 0], [Rb[0] - Ra[0], Rb[1] - Ra[1]]);
        K.add(JOINT, Q(MR, 0, LR, 9.05, 9.09, 0.1));
        K.add('#dfd2b6', triGeo(quadT(y(Ra, 9.9), y(Rb, 9.9), y(Wb, 9.9), y(Wa, 9.9)), 1));
        const LW = Math.hypot(Wb[0] - Wa[0], Wb[1] - Wa[1]), MW = local([Wa[0], Wa[1], 0], [Wb[0] - Wa[0], Wb[1] - Wa[1]]), hw = [], cw = LW > 15 ? 2.0 : 1.5, nw = LW < 6 ? 0 : Math.max(1, Math.round((LW - cw * 2) / 4.4)), pw3 = 0.65, sw = nw ? (LW - cw * 2 + pw3) / nw : 0;
        for (let k = 0; k < nw; k++) { const x0 = cw + k * sw; hw.push({ x0, x1: x0 + sw - pw3, y0: 10.0, y1: 11.85 }); }
        panel(K, Wa, Wb, 9.9, EY, hw, { d: 0.6, wall: CON2, rev: REV, glass: GL3 });
        const mw = []; for (const h of hw) for (let x = h.x0 + 1.4; x < h.x1 - 0.4; x += 1.4) mw.push(Q(MW, x - 0.03, x + 0.03, h.y0, h.y1, -0.52));
        if (mw.length) K.add(MULL, ...mw);
      }
      K.add('#6e5a48', triGeo(quadT(y(Wa, EY), y(Oa, EY), y(Ob, EY), y(Wb, EY)), -1));      // dark soffit under the eave
      panel(K, Oa, Ob, EY, EE, [], { wall: '#a89a80' });
      // tile slope to the inner ring (shallow, so the hips below rise clear of it)
      K.add(['#a64e32', '#b95b3b', EE, EE + 0.9], triGeo(quadT(y(Oa, EE), y(Ob, EE), y(INN[j], EE + 0.9), y(INN[i], EE + 0.9)), 1));
    }
    // flat tile cap on the inner ring, then the hipped roofs (LiDAR ridges: 16 at u 28, 17 at u 44-60, 16 at u 77)
    {
      const ring = INN.map(p => F.P(...p));
      ctx.cap(F.ch, [ctx.ccw(ring)], F.g + EE + 0.9, ctx.col3('#a9533a'));
      const H = (u0, u1, v0, v1, y, rise, inset = 0) => hipTop(K, F, u0, u1, v0, v1, y, rise, 0, { inset });
      H(20.1, 35.3, -32.7, 11.2, EE + 0.02, 4.1);          // front block: the hip end over the forecourt
      H(36.6, 67.9, -29.6, 26.6, EE + 0.3, 4.6, 9);        // the main hip behind it
      H(50.4, 69.2, 27.8, 43.1, EE + 0.02, 3.6);           // south block
      H(69.2, 83.4, -21.6, 34.1, EE + 0.25, 3.5);          // east block
      H(35.2, 52.8, -38.6, -30.6, EE + 0.02, 2.2);         // north block
    }
    // ---- the entry: lettering on the band over the doors, door frames (Commons "Green Library Stanford University")
    {
      const A = P[0], E = P[1], Lb = E[0] - A[0], M = local([A[0], A[1], 0], [1, 0]), px = 0.05, y0 = 4.05, text = 'CECIL H. GREEN LIBRARY', ps = [];
      let x = 0.7;
      for (const ch of text) { const g = FONT[ch]; if (g) g.forEach((row, ry) => { for (let k = 0; k < 5; k++) if (row[k] === '1') { let e = k; while (row[e + 1] === '1') e++; ps.push(Q(M, x + k * px, x + (e + 1) * px, y0 + (6 - ry) * px, y0 + (7 - ry) * px, 0.11)); k = e; } }); x += 6 * px;  }
      K.add('#2a2622', ...ps);
      // revolving door surround: paired frames in the middle bay
      const dm = Lb * 0.42, fr = [];
      for (const s of [-1.6, -0.8, 0, 0.8, 1.6]) fr.push(Q(M, dm + s - 0.05, dm + s + 0.05, 0.2, 3.75, -0.62));
      fr.push(Q(M, dm - 1.6, dm + 1.6, 2.65, 2.75, -0.62));
      K.add(MULL, ...fr);
    }
    // ---- link to the Bing Wing and the low board-formed walls round the light wells (Commons photo, HABS photos 7, 8)
    block(F, 14.6, 20.1, -25.4, 0.6, 12.4, style({ wall: CON2, roof: '#a9533a', trim: CON2, glass: CON2, win: { type: 'none' }, floorH: 5, base: null, cornice: null }), { hip: 1.2 });
    const lowWall = (u0, u1, v0, v1) => {
      const y = Math.max(gy(F, u0, v0), gy(F, u1, v1));
      K.add(['#c9bc9f', '#dcd0b4', y, y + 1.35], box(u0, u1, y - 1, y + 1.35, v0, v1)); solid(F, u0, u1, v0, v1);
    };
    lowWall(-3, 21.4, 21, 21.35); lowWall(21.05, 21.4, 11.4, 21);
    lowWall(13, 35.2, -44.5, -44.15); lowWall(34.85, 35.2, -44.15, -38.8);
    K.flush(F);
  }
  return { greenLibrary, greenEast };
}
