// Called from landmarks-campus.js, which passes its helpers in. Flat colour in the shared chunks: no new draw calls or materials.
// Green Earth Sciences (1993; OSM w232841956). Commons "Stanford Green Earth Sciences", "Stanford University March 2012 10",
// "View of Green Earth Sciences" and "StanfordGreenEarth"; Mapillary pixelpete Dec 2024 from the plaza; Esri z20 for the roof plan.
// Measured off the 2012 photo (wall 12.9 m = 160 px): two buff wings either side of a raised block, a glass lunette with teal bars and a railed
// balcony at its foot, the open gate below 6.8 m with a steel bridge across it. Four bays a wing on the long fronts: dark ground windows, French
// windows with teal balconies, pilasters to a band at 10 m, small windows above under the eave. Tile roofs with gable ends (a shed back to a
// flat plant roof, from Esri; ridge 18 m from the LiDAR), dark teal fascia ("View of Green Earth Sciences"), ivy on the north-east corner.
// Side elevations are the least documented: six bays are inferred.
export function greenEarth({ addSeg, frame, begin, putAll, box, triGeo, byId }) {
  const b = byId.get('w232841956'); if (!b) return;
  begin('greenEarth');
  const F = frame(-360, -170, 14.6, 0), G = b.g, Y0 = G - 1.5, EAVE = G + 12.9, TOP = G + 18, GATE = G + 6.8;
  const WALL = '#d3b989', PIL = '#dec79a', SPAN = '#c6ac7c', GLASS = '#2b4650', MUL = '#20343a', RAIL = '#2f4a48', SLAB = '#3a4f4c', TILE = '#aa5f45', FASCIA = '#34505a', IVY = '#3f6236', FLAT = '#cfcdc4', MECH = '#b4b2a8';
  const bk = new Map(), add = (c, ...gs) => { if (!bk.has(c)) bk.set(c, []); bk.get(c).push(...gs); }, flush = () => { for (const [c, gs] of bk) putAll(F, gs, c); bk.clear(); };
  // the wings: solid boxes with their collision; the middle stays open as the gateway
  const WW = [57.4, 78.25, 210.55, 247.35], WE = [87.8, 108.25, 211.1, 247.35];
  for (const [a, c, d, e] of [WW, WE]) { add(WALL, box(a, c, Y0, EAVE, d, e)); const R = F.R(a, c, d, e); for (let i = 0; i < 4; i++) addSeg(...R[i], ...R[(i + 1) % 4]); }
  // one elevation: plane w, outward s (+1/-1); along 'u' or 'v'; bays between a and b. Everything at least 10 cm proud, so walls aren't pushed around.
  const elevation = (w, s, along, a, b, bays, balconies, end = 1.4) => {
    const P = (t0, t1, y0, y1, o0, o1) => { const d0 = w + s * (o0 === 0 ? -0.3 : o0), d1 /* backs buried in the wall: a face on the wall's plane gets the wall pushed around (separateCoplanar) */ = w + s * o1, lo = Math.min(d0, d1), hi = Math.max(d0, d1); return along === 'u' ? box(t0, t1, y0, y1, lo, hi) : box(lo, hi, y0, y1, t0, t1); };
    const y = h => G + h, bw = (b - a - 2 * end) / bays;
    add(PIL, P(a, b, y(4.1), y(4.55), 0, 0.2), P(a, b, y(9.7), y(10.1), 0, 0.2));
    for (let i = 0; i <= bays; i++) { const t = a + end + i * bw; add(PIL, P(t - 0.35, t + 0.35, Y0, y(9.7), 0, 0.26)); }
    for (let i = 0; i < bays; i++) {
      const c = a + end + (i + 0.5) * bw, win = (w2, y0, y1, n) => {
        add(GLASS, P(c - w2, c + w2, y(y0), y(y1), 0, 0.1));
        add(MUL, P(c - w2 - 0.06, c + w2 + 0.06, y(y1), y(y1 + 0.1), 0, 0.15), P(c - w2 - 0.06, c + w2 + 0.06, y(y0 - 0.1), y(y0), 0, 0.15));
        for (let k = 0; k <= n; k++) { const t = c - w2 + 2 * w2 * k / n; add(MUL, P(t - 0.04, t + 0.04, y(y0), y(y1), 0, 0.15)); }
      };
      win(1.1, 1.3, 3.6, 2); win(1.25, 5.5, 8.2, 2); win(0.95, 11, 12.25, 2);
      if (balconies) { const o = 0.95, w2 = 1.6;
        add(SLAB, P(c - w2, c + w2, y(5.2), y(5.34), 0, o));
        add(RAIL, P(c - w2, c + w2, y(6.3), y(6.36), o - 0.05, o), P(c - w2, c + w2, y(5.88), y(5.91), o - 0.04, o), P(c - w2, c + w2, y(5.53), y(5.56), o - 0.04, o), P(c - w2, c - w2 + 0.05, y(5.34), y(6.36), 0, o), P(c + w2 - 0.05, c + w2, y(5.34), y(6.36), 0, o));
        for (const t of [-0.8, 0, 0.8]) add(RAIL, P(c + t - 0.03, c + t + 0.03, y(5.34), y(6.3), o - 0.05, o));
      }
    }
  };
  elevation(210.55, -1, 'u', 57.4, 78.25, 4, true); elevation(211.1, -1, 'u', 87.8, 108.25, 4, true);
  elevation(247.35, 1, 'u', 57.4, 78.25, 4, true); elevation(247.35, 1, 'u', 87.8, 108.25, 4, true);
  elevation(57.4, -1, 'v', 210.55, 247.35, 6, false); elevation(108.25, 1, 'v', 211.1, 247.35, 6, false);
  // ivy on the north front's east corner (Commons)
  add(IVY, box(104.4, 108.5, G - 0.2, G + 4, 210.75, 211.35));
  // the gateway's inner walls, plain and a shade darker
  add(SPAN, box(78.1, 78.36, G - 0.5, GATE + 0.1, 210.55, 247.35), box(87.69, 87.95, G - 0.5, GATE + 0.1, 211.1, 247.35));
  // the arch: a wall with a round-headed hole, a glass lunette set back in it, the block over the gateway behind; both fronts
  const CU = 83, UA = 78.25, UB = 87.8, YS = G + 8.9, RAD = 3.8, YT = TOP + 0.1, SEG = 14;
  const arcP = k => { const th = Math.PI - k / SEG * Math.PI; return [CU + Math.cos(th) * RAD, YS + Math.sin(th) * RAD]; };
  for (const [plane, s] of [[216.5, -1], [241.8, 1]]) {
    const rim = plane - s * 0.65, ts = [], gl = [], q = (a, b, c, d) => { ts.push([a, b, c], [a, c, d]); };
    // the wall round the hole: quads from the arc out to the block's edge, plus the straight piece under the springing
    for (let k = 0; k < SEG; k++) { const [p0, y0] = arcP(k), [p1, y1] = arcP(k + 1), f = (x, yy) => [x, yy, plane];
      const out = (x, yy) => { const dx = x - CU, dy = yy - YS, t = Math.min((dx < 0 ? UA - CU : UB - CU) / (dx || 1e-6), (YT - YS) / Math.max(dy, 1e-6)); return [CU + dx * t, YS + dy * t]; };
      const a0 = out(p0, y0), a1 = out(p1, y1); q(f(p0, y0), f(a0[0], a0[1]), f(a1[0], a1[1]), f(p1, y1)); }
    q([UA, GATE, plane], [UA, YS, plane], [CU - RAD, YS, plane], [CU - RAD, GATE, plane]); q([CU + RAD, GATE, plane], [CU + RAD, YS, plane], [UB, YS, plane], [UB, GATE, plane]);
    q([CU - RAD, GATE, plane], [CU - RAD, YS, plane], [CU + RAD, YS, plane], [CU + RAD, GATE, plane]);
    // fix up the winding for the side it faces
    const face = ts.map(t => { const A = t[0], B = t[1], C = t[2], nz = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]); return (nz > 0) === (s > 0) ? t : [A, C, B]; });
    add(PIL, triGeo(face));
    // the reveal round the arch head
    const rev = []; for (let k = 0; k < SEG; k++) { const [p0, y0] = arcP(k), [p1, y1] = arcP(k + 1), A = [p0, y0, plane], B = [p1, y1, plane], C = [p1, y1, rim], D = [p0, y0, rim]; const n = s > 0 ? [[A, B, C], [A, C, D]] : [[A, C, B], [A, D, C]]; rev.push(...n); }
    add(SPAN, triGeo(rev));
    // the glass and its frames
    for (let k = 0; k < SEG; k++) { const [p0, y0] = arcP(k), [p1, y1] = arcP(k + 1), A = [CU, YS, rim], B = [p0, y0, rim], C = [p1, y1, rim]; gl.push(s < 0 ? [A, C, B] : [A, B, C]); }
    add(GLASS, triGeo(gl));
    for (const d of [-2.9, -1.45, 0, 1.45, 2.9]) { const h = Math.sqrt(RAD * RAD - d * d); add('#6d8a8f', box(CU + d - 0.05, CU + d + 0.05, YS, YS + h, Math.min(rim, rim + s * 0.12), Math.max(rim, rim + s * 0.12))); }
    add('#6d8a8f', box(CU - Math.sqrt(RAD * RAD - 3.8), CU + Math.sqrt(RAD * RAD - 3.8), YS + 1.9, YS + 2, Math.min(rim, rim + s * 0.12), Math.max(rim, rim + s * 0.12)));
    // the balcony across the arch's foot, with the red banner seen on its rail (Mapillary)
    add(SLAB, box(CU - RAD, CU + RAD, YS - 0.65, YS - 0.5, Math.min(plane, rim), Math.max(plane, rim) + 0.15));
    add(RAIL, box(CU - RAD, CU + RAD, YS + 0.45, YS + 0.5, Math.min(plane + s * 0.1, plane), Math.max(plane + s * 0.1, plane)));
    add('#8c2a22', box(CU - 1.6, CU + 1.6, YS - 0.1, YS + 0.32, Math.min(plane + s * 0.1, plane + s * 0.16), Math.max(plane + s * 0.1, plane + s * 0.16)));
  }
  // the block over the gateway, its ceiling, a cornice at the arch's top
  add(WALL, box(UA, UB, GATE, YT, 217.2, 241.1));
  add(SPAN, box(UA, UB, GATE - 0.25, GATE, 216.5, 241.8));
  add(PIL, box(UA - 0.1, UB + 0.1, YT - 0.05, YT + 0.2, 216.3, 242));
  // the steel bridge across the gateway (Commons, both ways through)
  add(SLAB, box(UA, UB, G + 4.35, G + 4.8, 224.2, 227)); add(RAIL, box(UA, UB, G + 5.75, G + 5.82, 224.2, 224.27), box(UA, UB, G + 5.75, G + 5.82, 226.93, 227), box(UA, UB, G + 5.2, G + 5.24, 224.2, 224.25), box(UA, UB, G + 5.2, G + 5.24, 226.95, 227));
  for (let u = UA + 0.8; u < UB; u += 1.6) add(RAIL, box(u - 0.03, u + 0.03, G + 4.8, G + 5.75, 224.2, 224.27), box(u - 0.03, u + 0.03, G + 4.8, G + 5.75, 226.93, 227));
  flush();
  // the roofs: a tile shed from each long eave up to the ridge, gable walls at both ends, a walled flat roof between the ridges
  const roof = ([a, c, d, e]) => {
    const O = 0.7, n0 = d + 7.8, s0 = e - 7.8, vN = d - O, vS = e + O, yO = EAVE - O * (TOP - EAVE) / 7.8;
    const pt = (u, y, v) => [u, y, v], o0 = a - 0.25, o1 = c + 0.25;
    add(TILE, triGeo([[pt(o0, yO, vN), pt(o1, yO, vN), pt(o1, TOP, n0)], [pt(o0, yO, vN), pt(o1, TOP, n0), pt(o0, TOP, n0)], [pt(o0, yO, vS), pt(o1, TOP, s0), pt(o1, yO, vS)], [pt(o0, yO, vS), pt(o0, TOP, s0), pt(o1, TOP, s0)]], 1));
    const gab = u => { const s = u === a ? -1 : 1; for (const [v0, vt] of [[d, n0], [e, s0]]) { const t = [pt(u, EAVE, v0), pt(u, TOP, vt), pt(u, EAVE, vt)], nx = (t[1][1] - t[0][1]) * (t[2][2] - t[0][2]) - (t[1][2] - t[0][2]) * (t[2][1] - t[0][1]); add(WALL, triGeo([nx * s > 0 ? t : [t[0], t[2], t[1]]])); } };
    gab(a); gab(c);
    add(WALL, box(a, c, EAVE, TOP - 0.02, n0, s0)); add(FLAT, box(a + 0.3, c - 0.3, TOP - 0.02, TOP + 0.03, n0 + 0.3, s0 - 0.3));
    add(FASCIA, box(o0, o1, yO - 0.2, yO, vN, vN + 0.14), box(o0, o1, yO - 0.2, yO, vS - 0.14, vS));
    const ra = (TOP - yO) / (n0 - vN); for (const [u0, u1] of [[o0, o0 + 0.12], [o1 - 0.12, o1]]) add(FASCIA, ub2(u0, u1, vN, n0, v => yO + (v - vN) * ra), ub2(u0, u1, s0, vS, v => yO + (vS - v) * ra));
  };
  const ub2 = (u0, u1, v0, v1, f) => { const g = box(u0, u1, 0, 1, v0, v1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const top = p.getY(i) > 0.5, y = f(p.getZ(i)); p.setY(i, top ? y + 0.04 : y - 0.2); } return g; };
  roof(WW); roof(WE);
  add(FLAT, box(UA, UB, YT + 0.2, YT + 0.32, 217.2, 241.1));
  // rooftop plant, read from Esri, and the two dark-capped towers at the wings' ends (Commons)
  for (const [a, c, d, e, h] of [[63, 70, 221, 226, 1.3], [66, 74, 229, 237, 1.6], [92, 99, 221, 228, 1.5], [93, 103, 231, 237, 1.2], [61, 63.5, 222, 236, 0.8], [102.5, 105, 222, 236, 0.8]]) add(MECH, box(a, c, TOP - 0.05, TOP + h, d, e));
  for (const u of [63, 102.6]) { add(WALL, box(u - 2.3, u + 2.3, TOP, G + 19, 219.4, 221.8)); add('#34505a', box(u - 2.4, u + 2.4, G + 19, G + 19.55, 219.3, 221.9)); }
  flush();
}
