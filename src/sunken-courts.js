// Called from landmarks-campus.js, which passes its helpers in. Flat colour in the shared chunks: no new draw calls or materials.
// The two sunken courts of the Science & Engineering Quad's south and west. Levels and plan in stanford.js (SEQ_PITS),
// frame: the SEQ grid, origin (-360,-170), 14.6 deg, u east, v south, y absolute.
//
// Shriram Center's court. Bora Architects' Shriram_03 (from above; the one photo that shows the court) and Shriram_04 (from the plaza);
// floor depth, 5.4 m, from the LiDAR. Plan from Esri z20. Pale stone walls, French doors under fin canopies below the arcade, a steel-railed
// stair down from the plaza (the real one is a wider dog-leg: not matched), pale pavers, slim trees in square pits, a clipped hedge behind a bar rail on the rim.
//
// Kresge Plaza, in front of Green Earth Sciences (Doerr School). Mapillary pixelpete 23 Dec 2024 from the bridge end and the plaza's
// east side, Commons "Stanford University March 2012 10" and "Stanford Green Earth Sciences"; depth, 5.4 m, from the LiDAR.
// Grey-brown cobble pavers; a knee-high concrete wall on three sides, seat tiers stepping down behind it to a dark teal rail,
// then a straight drop; teal-framed glass pavilions; grey rocks in a mulch bed. Wikipedia says the pit holds rock sculptures
// of miniature faults: no photo shows them, so the slabs in the pit are inferred. The stair: see "the way down" below.
export function sunkenCourts({ THREE, ctx, heightAt, addSeg, frame, begin, put, putAll, box, cyl, triGeo, post, arcade }) {
  const PITS = ctx.SEQ_PITS; if (!PITS) return;
  begin('sunkenCourts');
  const F = frame(-360, -170, 14.6, 0), BASE = -3.2, HG = ctx.hashOf;
  const bk = new Map(), add = (c, ...gs) => { if (!bk.has(c)) bk.set(c, []); bk.get(c).push(...gs); }, flush = () => { for (const [c, gs] of bk) putAll(F, gs, c); bk.clear(); };
  const ub = (u0, u1, v0, v1, f) => { const g = box(u0, u1, 0, 1, v0, v1), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, f(p.getX(i), p.getZ(i), p.getY(i) > 0.5)); return g; };
  const flat = (u0, u1, v0, v1, lv) => { const g = new THREE.PlaneGeometry(u1 - u0, v1 - v0).rotateX(-Math.PI / 2).translate((u0 + u1) / 2, 0, (v0 + v1) / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, lv(p.getX(i), p.getZ(i))); return g; };
  const poly = (ps, y) => { const ts = []; for (let i = 1; i + 1 < ps.length; i++) ts.push([[ps[0][0], y, ps[0][1]], [ps[i][0], y, ps[i][1]], [ps[i + 1][0], y, ps[i + 1][1]]]); return triGeo(ts, 1); };
  // a podium: wall up to the level, a thin skin on top
  const slab = (u0, u1, v0, v1, lv, wall, skin) => { add(wall, ub(u0, u1, v0, v1, (u, v, hi) => hi ? lv(u, v) - 0.08 : BASE)); add(skin, ub(u0, u1, v0, v1, (u, v, hi) => lv(u, v) + (hi ? 0.03 : -0.08))); };
  // real paving: separate units over a bed, the joints are gaps (see engQuadGround)
  const units = (u0, u1, v0, v1, du, dv, lv, tones, gap, bond, wall, bed) => {
    add(wall, ub(u0, u1, v0, v1, (u, v, hi) => hi ? lv(u, v) - 0.3 : BASE)); add(bed, flat(u0, u1, v0, v1, (u, v) => lv(u, v) - 0.12));
    let row = 0;
    for (let v = v0; v < v1 - 0.01; v += dv, row++) for (let u = u0 - (row % 2 ? bond : 0); u < u1 - 0.01; u += du) {
      const a = Math.max(u, u0), b = Math.min(u + du, u1), c = Math.min(v + dv, v1); if (b - a < 0.1) continue;
      add(tones[Math.floor(HG(a * 13.1 + v * 7.3) * tones.length)], flat(a + gap, b - gap, v + gap, c - gap, (p, q) => lv(p, q) + 0.03));
    }
  };
  // rail bars are upright ribbons with no top face, so feet can't climb them
  const rib = (a, ya, b, yb, t, c) => { const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), nx = dz / L, nz = -dx / L, q = [];
    for (const s of [1, -1]) { const ox = nx * s * 0.012, oz = nz * s * 0.012, A = [a[0] + ox, ya - t, a[1] + oz], B = [b[0] + ox, yb - t, b[1] + oz], C = [b[0] + ox, yb + t, b[1] + oz], D = [a[0] + ox, ya + t, a[1] + oz];
      const v = s > 0 ? [A, C, B, A, D, C] : [A, B, C, A, C, D]; for (const w of v) q.push(w[0], w[1], w[2]); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(q, 3)); g.computeVertexNormals(); add(c, g); };
  const fence = (u0, v0, u1, v1, top) => addSeg(...F.P(u0, v0), ...F.P(u1, v1), 0.1, top);
  // a straight guard rail: horizontal bars on posts, from (a) to (b) in frame coords, ya and yb the walk level at each end
  const guard = (a, ya, b, yb, bar, pst, { n = 5, h = 1.05, st = 2.4 } = {}) => {
    fence(a[0], a[1], b[0], b[1], Math.max(ya, yb) + h + 0.05);
    for (let k = 1; k <= n; k++) rib(a, ya + h * k / n, b, yb + h * k / n, k === n ? 0.03 : 0.018, bar);
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.max(1, Math.round(L / st));
    for (let i = 0; i <= m; i++) { const t = i / m, u = a[0] + (b[0] - a[0]) * t, v = a[1] + (b[1] - a[1]) * t, y = ya + (yb - ya) * t; add(pst, box(u - 0.03, u + 0.03, y - 0.1, y + h + 0.02, v - 0.03, v + 0.03)); }
  };
  const rock = (u, v, y, sx, sy, sz, tilt, c) => add(c, new THREE.OctahedronGeometry(1, 0).scale(sx, sy, sz).rotateZ(tilt).rotateY(HG(u * 3.1 + v) * 6.28).translate(u, y, v));
  const bench = (u, v, y, along, wood = '#a0764c', leg = '#3b3d40') => { // slatted seat on two dark legs; along: 'u' or 'v'
    const [du, dv] = along === 'u' ? [0.95, 0.24] : [0.24, 0.95];
    add(wood, box(u - du, u + du, y + 0.42, y + 0.48, v - dv, v + dv));
    for (const s of [-0.75, 0.75]) add(leg, along === 'u' ? box(u + s - 0.04, u + s + 0.04, y, y + 0.42, v - dv, v + dv) : box(u - du, u + du, y, y + 0.42, v + s - 0.04, v + s + 0.04));
    post(F, u, v, 0.5);
  };

  // ---------------------------------------------------------------------- Shriram's court
  {
    const S = PITS.shriram, { P, FL, pit: [U0, U1, V0, V1], stair: [SA, SB], VT, VM, VL, VF, YM } = S, lvP = () => P;
    const STONE = '#d5ccba', PALE = '#ded6c5', COPE = '#ece6d6', WALK = '#837b70', WALK2 = '#8c8479', MULCH = '#5e4a39', FRAME = '#6e3226', GLASS = '#2c3440', STEEL = '#55595c', DARKST = '#3d4144', HEDGE = '#3d5c33', BAND = ['#d7cfbe', '#d0c8b6', '#ddd5c5'];
    const CREAM = ['#e2d9c5', '#e2d9c5', '#dcd2bd', '#e7dfcd', '#d8ceb8'], WOOD = '#8a6844';
    // plaza and rim. South and east of the pit in cream running bond (Shriram_04); the arcade's floor under the new front
    units(-100, S.r[1], 49.6, S.r[3], 1.6, 0.8, lvP, CREAM, 0.025, 0.8, STONE, '#a89c82');
    units(U1 + 1.1, S.r[1], 24, 49.6, 1.6, 0.8, lvP, CREAM, 0.025, 0.8, STONE, '#a89c82');
    slab(-86, U1 + 1.1, 24, V0, lvP, STONE, PALE); slab(S.r[1], -26.5, 24, V0, lvP, STONE, PALE); // the floor runs on under the arcade east of the court, level with the plaza
    add(STONE, box(-86, U0, BASE, P - 0.02, V0, 49.6)); add(PALE, box(-86, U0, P - 0.02, P + 0.04, V0, 49.6));
    // planter ledges on the rim with their clipped hedge (Shriram_03, _04), stone behind the rail; a gap for the stair
    const ledge = (a, b, c, d) => { add(STONE, box(a, b, BASE, P + 0.42, c, d)); add(MULCH, box(a + 0.1, b - 0.1, P + 0.42, P + 0.46, c + 0.1, d - 0.1)); add(HEDGE, box(a + 0.12, b - 0.12, P + 0.46, P + 0.9, c + 0.12, d - 0.12)); };
    ledge(U0, SA, V1, 49.6); ledge(SB, U1 + 1.1, V1, 49.6); ledge(U1, U1 + 1.1, V0, V1);
    add(STONE, box(SA - 0.4, SA, BASE, P + 0.42, V1, 49.6), box(SB, SB + 0.4, BASE, P + 0.42, V1, 49.6));
    // walls round the pit: stone with a cap line at plaza level; joints would need 9 cm proud, so one string course only
    add(COPE, box(U0 - 0.06, U1, P - 0.28, P - 0.02, V0 - 0.1, V0 + 0.1));
    add(BAND[1], box(U0, U1, FL + 3.9, FL + 4.02, V0 - 0.02, V0 + 0.09));
    for (const y of [1.3, 2.6, 3.9]) { const a = FL + y, b = a + 0.07; add(BAND[1], box(U0, SA - 0.14, a, b, V1 - 0.1, V1), box(SB + 0.14, U1, a, b, V1 - 0.1, V1), box(U1 - 0.1, U1, a, b, V0, V1)); if (y > 3) add(BAND[1], box(U0, U0 + 0.1, a, b, V0, V1)); } // the ashlar's coursing, 10 cm proud so the walls aren't pushed around
    // red-brown French doors with transoms under the arcade (Shriram_05): five bays, a stone pier between each
    const doors = (a, b, plane, s, along) => { // the row of French doors on one wall; s: the side of the wall the court is on
      const fr = along === 'v' ? (u0, u1, y0, y1, d0, d1) => box(d0, d1, y0, y1, u0, u1) : (u0, u1, y0, y1, d0, d1) => box(u0, u1, y0, y1, d0, d1);
      const d = (p, q) => s > 0 ? [plane + p, plane + q] : [plane - q, plane - p], N = 5, w = (b - a) / N;
      for (let i = 0; i < N; i++) { const x0 = a + i * w + 0.45, x1 = a + (i + 1) * w - 0.45, T = FL + 3.45, TR = FL + 2.65;
        add(GLASS, fr(x0, x1, FL + 0.02, T, ...d(0.02, 0.1)));
        add(FRAME, fr(x0, x0 + 0.1, FL, T, ...d(0.02, 0.17)), fr(x1 - 0.1, x1, FL, T, ...d(0.02, 0.17)), fr(x0, x1, T - 0.1, T, ...d(0.02, 0.17)), fr(x0, x1, TR - 0.05, TR + 0.05, ...d(0.02, 0.17)), fr(x0, x1, FL, FL + 0.1, ...d(0.02, 0.17)));
        for (let k = 1; k < 4; k++) { const X = x0 + (x1 - x0) * k / 4; add(FRAME, fr(X - 0.04, X + 0.04, FL, T, ...d(0.02, 0.15))); }
        add('#f0ece0', fr(x0 - 0.15, x1 + 0.15, T + 0.05, T + 0.13, ...d(0.02, 0.6))); // the white sunshade over each bay
      } };
    doors(U0 + 0.8, U1 - 0.8, V0, 1, 'u');
    doors(V0 + 5, V1 - 1, U0, 1, 'v');
    doors(V0 + 5, V1 - 4, U1, -1, 'v');
    // the floor: pale pavers wall to wall, slim trees in flush dark square pits (Shriram_03, the only photo that shows it)
    units(U0, U1, V0, V1, 1.6, 0.8, () => FL, CREAM, 0.025, 0.8, STONE, '#a89c82');
    for (const [u, v] of [[-79.6, 35.7], [-73.4, 37.2], [-79.6, 43.9], [-74.6, 44.3], [-80.8, 31.25], [-71.2, 31.25]]) add(MULCH, box(u - 0.9, u + 0.9, FL, FL + 0.1, v - 0.9, v + 0.9));
    // the stair: straight down the middle of the south rim (Esri, Shriram_03); a landing, a short second flight to the floor
    const nU = Math.round((VT - VM) / 0.3077), rU = (P - YM) / nU, tU = (VT - VM) / nU, nL = Math.round((YM - FL) / 0.166), rL = (YM - FL) / nL, tL = (VL - VF) / nL;
    const STEP = '#c6bfb0', STRING = '#cfc7b7';
    for (let i = 0; i < nU; i++) add(i % 2 ? STEP : '#cac3b4', box(SA, SB, BASE, P - (i + 1) * rU, VT - (i + 1) * tU, VT - i * tU));
    add(STEP, box(SA, SB, BASE, YM, VL, VM));
    for (let i = 0; i < nL; i++) add(i % 2 ? STEP : '#cac3b4', box(SA, SB, BASE, YM - (i + 1) * rL, VL - (i + 1) * tL, VL - i * tL));
    for (const [a, b] of [[SA - 0.14, SA], [SB, SB + 0.14]]) { // concrete stringers rising with the flights, a steel rail along each
      add(STRING, ub(a, b, VM, VT, (u, v, hi) => hi ? YM + (v - VM) / (VT - VM) * (P - YM) + 0.12 : FL), ub(a, b, VL, VM, (u, v, hi) => hi ? YM + 0.12 : FL), ub(a, b, VF, VL, (u, v, hi) => hi ? FL + (v - VF) / (VL - VF) * (YM - FL) + 0.12 : FL));
      const u = (a + b) / 2;
      guard([u, VT], P, [u, VM], YM, STEEL, DARKST, { n: 4, st: 2.6 }); guard([u, VM], YM, [u, VL], YM, STEEL, DARKST, { n: 4 }); guard([u, VL], YM, [u, VF], FL, STEEL, DARKST, { n: 4 });
    }
    // the rail on the rim, at the pit edge of the ledges
    const RC = '#4a4e50', RP = '#34373a';
    guard([U0, V1 - 0.03], P, [SA - 0.4, V1 - 0.03], P, RC, RP); guard([SB + 0.4, V1 - 0.03], P, [U1, V1 - 0.03], P, RC, RP); guard([U1 - 0.03, V1], P, [U1 - 0.03, V0], P, RC, RP);
    // the arcade across the whole south face, floor at plaza level; rails in the arches over the court (Shriram_03, _05). Its roof is the terrace
    arcade(F, [-85.5, 24], [-26.5, 24], { depth: 5, h: 5.2, span: 4.4, spring: 3.1, pw: 1.1, wall: '#e4dccb', trim: '#efe9dc', roof: '#e2d9c6', rise: 0.05, y: P, thick: 1.0, fill: true });
    guard([U0, V0 - 0.1], P, [U1, V0 - 0.1], P, '#3e4144', '#2f3235', { st: 4.4 });
    guard([-85.5, 24.2], P + 5.25, [-26.5, 24.2], P + 5.25, RC, RP, { n: 3, st: 4.4 });
    flush();
    // square stone planters under the palm rows on the axis (Shriram_04); palms themselves are the map's
    for (const v of [59, 68.5]) for (const u of [-67.9, -74.7, -81.3, -87.9, -94.6]) { const y = heightAt(...F.P(u, v)); add('#d8cfbd', box(u - 1.3, u + 1.3, y - 0.3, y + 0.5, v - 1.3, v + 1.3)); add('#7c6650', box(u - 1.1, u + 1.1, y + 0.5, y + 0.54, v - 1.1, v + 1.1)); }
    flush();
  }

  // ---------------------------------------------------------------------- Kresge Plaza
  {
    const K = PITS.kresge, { P, FL, pit: [U0, U1, V0, V1], ring: [RU0, RU1, RV0, RV1], r } = K;
    const CONC = '#c8c3b6', CONC2 = '#bdb7a9', TIER = '#b6b0a3', WALLK = '#a89f8e', TEAL = '#2f4a48', TEAL2 = '#233735', MULCH = '#574636', GLASS = '#1f2b2e', BED = '#6e6a63';
    const COB = ['#8b877f', '#938e85', '#807c75', '#9a9288', '#87827a', '#79756e'];
    // cobble pavers all round the ring
    const cob = (a, b, c, d) => units(a, b, c, d, 1.2, 1.2, (u, v) => P(v), COB, 0.02, 0.6, CONC2, BED);
    const { u0: Fu0, u1: Fu1, l0: FL0, l1: FL1, v1: Fv1, top: Ftop } = K.flights;
    cob(r[0], r[1], r[2], RV0); cob(r[0], r[1], Fv1, r[3]); cob(r[0], Fu0 - 0.6, RV1, Fv1); cob(Fu1 + 0.6, r[1], RV1, Fv1); cob(r[0], RU0, RV0, RV1); cob(RU1, r[1], RV0, RV1);
    units(78.25, 87.8, r[3], 216.6, 1.2, 1.2, () => P(r[3]) - 0.02, COB, 0.02, 0.6, CONC2, BED); // on into the gateway's mouth, over the ground the stair's lowered lattice slopes down to
    // the wall (a knee-high cap), then seat tiers stepping down to the rail on the north, east and west; a plain wall on the south
    const CAP = 0.55, W = 0.5, T = [0.15, -0.25, -0.65];
    const yP = P(RV0 + 3);
    const armU = (a, b, c, d, top, col) => add(col, box(a, b, BASE, top, c, d));
    armU(RU0, RU1, RV0, RV0 + W, yP + CAP, CONC); armU(RU0, RU0 + W, RV0 + W, RV1, yP + CAP, CONC); armU(RU1 - W, RU1, RV0 + W, RV1, yP + CAP, CONC); armU(RU0 + W, Fu0, V1, RV1, yP + CAP, CONC); armU(Fu1, RU1 - W, V1, RV1, yP + CAP, CONC);
    // the south wall falls with the flights behind it, to a gap into the pit at the landing (Mapillary: a concrete wall sloping down toward the arch)
    add(CONC, ub(Fu0, FL0, V1, RV1, (u, v, hi) => hi ? yP + CAP + (u - Fu0) / (FL0 - Fu0) * (FL + 0.95 - yP - CAP) : BASE), ub(FL1, Fu1, V1, RV1, (u, v, hi) => hi ? yP + CAP + (Fu1 - u) / (Fu1 - FL1) * (FL + 0.95 - yP - CAP) : BASE));
    const nv = T.length;
    const uw = (U0 - RU0 - W) / nv, ue = (RU1 - W - U1) / nv, vn = (V0 - RV0 - W) / nv;
    for (let i = 0; i < nv; i++) {
      const y = yP + T[i], ui0 = RU0 + W + i * uw, ui1 = RU1 - W - i * ue, vi = RV0 + W + i * vn, c = i % 2 ? TIER : "#bdb7aa";
      armU(ui0, ui1, vi, vi + vn, y, c);
      armU(ui0, ui0 + uw, vi + vn, V1, y, c);
      armU(ui1 - ue, ui1, vi + vn, V1, y, c);
    }
    // the drop: pit walls, teal rail at the inner edge of the tiers and along the south wall
    const yR = yP + T[nv - 1];
    add(WALLK, box(U0, U1, FL + 2.8, FL + 2.9, V0 - 0.02, V0 + 0.09), box(U0, FL0, FL + 2.8, FL + 2.9, V1 - 0.09, V1 + 0.02), box(FL1, U1, FL + 2.8, FL + 2.9, V1 - 0.09, V1 + 0.02));
    guard([U0, V0 - 0.04], yR, [U1, V0 - 0.04], yR, TEAL, TEAL2, { n: 4 }); guard([U0 - 0.04, V0], yR, [U0 - 0.04, V1], yR, TEAL, TEAL2, { n: 4 }); guard([U1 + 0.04, V0], yR, [U1 + 0.04, V1], yR, TEAL, TEAL2, { n: 4 });
    guard([Fu0, V1 + 0.04], yP + CAP, [FL0, V1 + 0.04], FL + 0.95, TEAL, TEAL2, { n: 3, h: 0.9 }); guard([Fu1, V1 + 0.04], yP + CAP, [FL1, V1 + 0.04], FL + 0.95, TEAL, TEAL2, { n: 3, h: 0.9 });
    // the way down: a flight each side along the building's front, a concrete end block at the top of each with the rail starting from it
    // Seen: a concrete wall and a rail falling toward the gate on the south side (Mapillary), a sloped rail each side by the facade (Commons March 2012).
    // Not seen: the flights themselves (stair or ramp), their exact line, the landing, the gap into the pit. Those are inferred.
    { const n = 29, t = (FL0 - Fu0) / n, ri = (Ftop - FL) / n, yW = P(Fv1), STP = ['#c0bbae', '#c6c1b4'];
      for (let i = 0; i < n; i++) { const c = STP[i % 2], y = Ftop - (i + 1) * ri; add(c, box(Fu0 + i * t, Fu0 + (i + 1) * t, BASE, y, RV1, Fv1), box(Fu1 - (i + 1) * t, Fu1 - i * t, BASE, y, RV1, Fv1)); }
      add('#b6aa94', box(FL0, FL1, BASE, FL + 0.1, V1, Fv1));
      add(CONC, box(Fu0 - 0.6, Fu0, BASE, yW + 0.6, RV1, Fv1), box(Fu1, Fu1 + 0.6, BASE, yW + 0.6, RV1, Fv1), box(Fu0, Fu1, BASE, yW + 0.06, Fv1 - 0.22, Fv1));
      guard([Fu0 + 1.7, Fv1 - 0.1], yW, [Fu1 - 1.7, Fv1 - 0.1], yW, TEAL, TEAL2, { n: 3 });
      rib([Fu0 + 0.2, Fv1 - 0.3], Ftop + 0.9, [FL0, Fv1 - 0.3], FL + 0.95, 0.03, TEAL); rib([Fu1 - 0.2, Fv1 - 0.3], Ftop + 0.9, [FL1, Fv1 - 0.3], FL + 0.95, 0.03, TEAL); }
    for (let v = V0 + 2; v < V1; v += 3.6) add(WALLK, box(U0, U0 + 0.1, FL, yR - 0.1, v - 0.02, v + 0.02), box(U1 - 0.1, U1, FL, yR - 0.1, v - 0.02, v + 0.02)); // form joints on the side walls (Mapillary shows the same board-marked tan concrete on the dock wall)
    // pit floor: mulch and a pale flag cross
    add(MULCH, ub(U0, U1, V0, V1, (u, v, hi) => hi ? FL : BASE));
    add('#b6aa94', box(U0 + 8.2, U0 + 10.2, FL, FL + 0.1, V0, V1), box(U0, U1, FL, FL + 0.1, V0 + 7, V0 + 8.8));
    // the sculptures: tilted slabs of grey rock in a row, as a fault line would break them (Wikipedia; placement inferred)
    for (const [u, v, s, t] of [[U0 + 4, V0 + 12, 1.5, 0.7], [U0 + 5.6, V0 + 13.3, 1.1, 0.75], [U0 + 7.2, V0 + 15.4, 1.3, 0.6], [U0 + 12.4, V0 + 11.8, 1.2, -0.7], [U0 + 14, V0 + 13.6, 1.5, -0.65], [U0 + 15.2, V0 + 15.8, 1, -0.75]]) rock(u, v, FL + s * 0.42, s * 1.1, s * 0.62, s * 0.5, t, HG(u + v) < 0.5 ? '#7e888c' : '#9aa1a3');
    // north wall red-brown windows (Esri: a reddish band under the rail); south wall, Green Earth's basement windows and dark frames (Mapillary)
    for (let u = U0 + 1; u < U1 - 3; u += 3.4) { add(GLASS, box(u, u + 2.5, FL + 0.4, FL + 2.5, V0, V0 + 0.09)); add('#6e3226', box(u - 0.08, u + 2.58, FL + 2.5, FL + 2.62, V0, V0 + 0.14), box(u + 1.2, u + 1.3, FL + 0.4, FL + 2.5, V0, V0 + 0.13)); }
    for (let v = V0 + 1; v < V1 - 2.6; v += 3.3) { add(GLASS, box(U1 - 0.09, U1, FL + 0.3, FL + 2.5, v, v + 2.4)); add(TEAL2, box(U1 - 0.14, U1, FL + 2.5, FL + 2.6, v - 0.07, v + 2.47), box(U1 - 0.13, U1, FL + 0.3, FL + 2.5, v + 1.15, v + 1.25)); add('#f3ecd6', box(U1 - 0.16, U1, FL + 3.1, FL + 3.32, v + 2.72, v + 2.92)); } // the east wall: teal-framed windows and wall lamps on the piers (Mapillary, zoomed)
    for (let u = U0 + 0.8; u < U1 - 2.4; u += 3.3) if (u + 2.5 < FL0 - 0.05 || u - 0.1 > FL1 + 0.05) { add(GLASS, box(u, u + 2.4, FL + 0.2, FL + 2.5, V1 - 0.09, V1)); add(TEAL2, box(u - 0.07, u + 2.47, FL + 2.5, FL + 2.6, V1 - 0.14, V1), box(u + 1.15, u + 1.25, FL + 0.2, FL + 2.5, V1 - 0.13, V1)); }
    // two teal-framed glass pavilions on the plaza (Mapillary)
    const kiosk = (u0, u1, v0, v1) => { const y = P(v0) + 0.03, H = 3, cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
      add(CONC, box(u0 - 0.1, u1 + 0.1, y, y + 0.25, v0 - 0.1, v1 + 0.1)); add(GLASS, box(u0 + 0.05, u1 - 0.05, y + 0.25, y + H, v0 + 0.05, v1 - 0.05));
      for (let a = u0; a <= u1 + 0.01; a += (u1 - u0) / Math.round((u1 - u0) / 1.05)) for (const v of [v0, v1]) add(TEAL, box(a - 0.05, a + 0.05, y + 0.25, y + H, v - 0.04, v + 0.04));
      for (let b = v0; b <= v1 + 0.01; b += (v1 - v0) / Math.round((v1 - v0) / 1.05)) for (const u of [u0, u1]) add(TEAL, box(u - 0.04, u + 0.04, y + 0.25, y + H, b - 0.05, b + 0.05));
      for (const yy of [1.2, 2.2]) add(TEAL, box(u0 - 0.03, u1 + 0.03, y + yy, y + yy + 0.07, v0 - 0.03, v0 + 0.05), box(u0 - 0.03, u1 + 0.03, y + yy, y + yy + 0.07, v1 - 0.05, v1 + 0.03), box(u0 - 0.03, u0 + 0.05, y + yy, y + yy + 0.07, v0, v1), box(u1 - 0.05, u1 + 0.03, y + yy, y + yy + 0.07, v0, v1));
      add(TEAL2, box(u0 - 0.2, u1 + 0.2, y + H, y + H + 0.14, v0 - 0.2, v1 + 0.2));
      const ty = y + H + 0.14, pk = ty + 0.85, A = [u0 - 0.1, ty, v0 - 0.1], B = [u1 + 0.1, ty, v0 - 0.1], C = [u1 + 0.1, ty, v1 + 0.1], D = [u0 - 0.1, ty, v1 + 0.1], M = [cu, pk, cv];
      add(TEAL, triGeo([[A, M, B], [B, M, C], [C, M, D], [D, M, A]], 1));
      const R = F.R(u0, u1, v0, v1); for (let i = 0; i < 4; i++) addSeg(...R[i], ...R[(i + 1) % 4], 0.1, ty + 1);
    };
    kiosk(102.4, 108, 176.8, 183.6); kiosk(60, 63.4, 180, 184.2);
    // benches beside the pavilion and on the west of the plaza, round tables on the south strip (Mapillary, Esri)
    for (const u of [103.6, 106.6]) { const y = P(186), W2 = '#8d6a46'; add(W2, box(u - 0.45, u + 0.45, y + 0.72, y + 0.78, 184.4, 186.5), box(u - 0.95, u - 0.68, y + 0.42, y + 0.47, 184.4, 186.5), box(u + 0.68, u + 0.95, y + 0.42, y + 0.47, 184.4, 186.5), box(u - 0.95, u + 0.95, y, y + 0.72, 184.9, 185)); post(F, u, 185.5, 0.95); } // wood picnic tables against the pavilion's south side (Mapillary)
    bench(98.6, 174.4, 4.53, 'u'); bench(67.5, 187, P(187), 'v'); bench(67.5, 196, P(196), 'v');
    // the rock bed north-east of the pit: grey and pale blocks on mulch behind a low curb (Mapillary; the row along the east walk from Esri)
    { const B0 = [103, 110, 168.5, 175.8], y = 4.53;
      add('#a79e8e', box(B0[0], B0[1], y - 0.2, y + 0.18, B0[2], B0[3])); add('#5e4b3a', box(B0[0] + 0.15, B0[1] - 0.15, y + 0.18, y + 0.22, B0[2] + 0.15, B0[3] - 0.15));
      for (const [u, v, s, t, c] of [[104.3, 170, 1.15, 0.5, '#8a9498'], [106, 171.8, 1.5, 0.75, '#a9afb0'], [108.2, 170.2, 0.95, 0.45, '#7c868b'], [104.8, 174, 0.9, 0.3, '#b4b8b7'], [107.6, 174.3, 1.2, 0.6, '#8f989b']]) { rock(u, v, y + 0.18 + s * 0.28, s * 1.15, s * 0.55, s * 0.72, t, c); post(F, u, v, s * 0.75); }
      for (const [u, v, s, c] of [[109.8, 192, 0.8, '#8a9498'], [110.2, 197, 1, '#a9afb0'], [109.6, 201, 0.7, '#7c868b'], [110, 205.6, 0.95, '#a4aaac'], [109.6, 209.4, 0.8, '#8f989b']]) { const yy = heightAt(...F.P(u, v)); rock(u, v, yy + s * 0.25, s * 1.1, s * 0.6, s * 0.7, 0.35, c); post(F, u, v, s * 0.6); } }
    flush();
  }
}
