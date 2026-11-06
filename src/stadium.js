// Stanford Stadium, the 2006 rebuild. Plan from the OSM outline and Esri imagery; every level from the USGS 2020 LiDAR
// returns; everything you can only see from the ground (seat colours, aisles, ribbon, press box, arcades, gates, portal)
// from Wikimedia Commons photos. Sources and what is inferred: docs/AGENTS-LOG.md, "stad".
//
// Frame: u along the field to the south-east, v across it to the north-east, y is scene height. The real bowl is sunk:
// the field is 8 m below the road round the stadium, the lower deck sits on the ground, the upper deck stands behind it
// with its back wall rising out of the top of the old earth berm. The press box is on the south-west side, the arcades
// and main scoreboard on a lawn at the north-west end, the field tunnel under the east corner.
//
// All flat colour in the shared building chunks: no new materials, no draw calls beyond the chunks it touches. Every
// surface is walkable through the solid index; risers are under a step.
const UX = 0.672, UZ = 0.7406, CX = 805.2, CZ = -786.5, FIELD_Y = -17.2, CONC_Y = -9.4;
const P = (u, v) => [CX + u * UX + v * UZ, CZ + u * UZ - v * UX];
const UV = (x, z) => { const dx = x - CX, dz = z - CZ; return [dx * UX + dz * UZ, dx * UZ - dz * UX]; };
const lerp2 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const inPoly = (r, u, v) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > v) !== (r[j][1] > v) && u < (r[j][0] - r[i][0]) * (v - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };

// Eight corners, clockwise from the north end of the north-east side: a b (NE side) c d (SE end) e f (SW side) g h (NW end).
const WALL = [[-58, 35.5], [58, 35.5], [66, 22], [66, -27.5], [58, -35.5], [-58, -35.5], [-66, -27.5], [-66, 27.5]]; // field wall
const LOWER = [[-66, 53.5], [66, 53.5], [85, 22], [85, -33], [66, -53.5], [-66, -53.5], [-85, -33], [-85, 33]];    // top of the lower deck
const LIP = [[-63, 51.5], [63, 51.5], [83, 31], [83, -31], [63, -51.5], [-63, -51.5], [-83, -31], [-83, 31]];      // front of the upper deck
const RIM = [[-68.4, 86.1], [69.2, 86.1], [100, 45.5], [100, -45.9], [68, -81], [-75, -81], [-100.5, -45.6], [-99.9, 45.9]]; // OSM outline, back of the upper deck
const BACK = [[-64, 62], [64, 62], [92, 38], [92, -38], [64, -62], [-64, -62], [-92, -38], [-92, 38]]; // back of the mid concourse
const BACK_M = BACK.map(([u, v]) => [u * 1.12, v * 1.12]); // a lattice triangle's reach beyond it, or the rising ground pokes through the concourse floor
const FIELD_R = [[-66, 35.5], [66, 35.5], [66, -35.5], [-66, -35.5]];
const TUNNEL = { u0: 56, u1: 104, v0: 24, v1: 36, y0: FIELD_Y, y1: -15.8 }; // main bay; LiDAR: the road cut runs at v 24..45, -15.8 at the portal
const tunnelY = u => TUNNEL.y0 + (TUNNEL.y1 - TUNNEL.y0) * Math.min(1, Math.max(0, (u - 66) / (TUNNEL.u1 - 66)));

// Height of the terrain lattice under the stadium: nothing may rise through what's laid over it. Called on grid nodes.
export function stadGround(x, z, h) {
  const [u, v] = UV(x, z);
  if (u >= 104 && u <= 176 && v >= 12 && v <= 57) { // the road cut, smoothed from its 2 m LiDAR lumps, flat to behind its retaining walls; back to the DTM at the far end
    const y = -15.8 + (u - 104) * 0.086, ev = Math.max(0, Math.max(19 - v, v - 50)) / 7, eu = Math.max(0, u - 150) / 26, t = Math.min(1, Math.max(ev, eu));
    return y + (h - y) * t * t * (3 - 2 * t);
  }
  if (Math.abs(u) > 128 || Math.abs(v) > 100) return h;
  if (u > 80 && u < 108 && v > 16 && v < 52) return Math.min(h, tunnelY(u) - 0.5);
  if (inPoly(BACK_M, u, v)) return FIELD_Y - 0.5;
  if (inPoly(RIM, u, v)) return Math.min(h, -2.2);
  return h;
}
// Inside the stadium walls: no trees, lamps or grass.
export const stadInside = (x, z) => { const [u, v] = UV(x, z); return inPoly(RIM, u, v) || (u > 80 && u < 176 && v > 21 && v < 48); };
export const stadRing = (d = 0) => RIM.map(([u, v]) => P(u + Math.sign(u) * d, v + Math.sign(v) * d));

// Painted ground, as world-space rings (every one also keeps the grass off): the concrete concourse round the back wall on the
// top of the berm, the mulch and clipped shrubs down the berm (Red Zone photo), the asphalt road round its foot (Esri, Red Zone
// photo), the lawn at the north-west end and the road cut down to the tunnel.
const ANNULUS = (a, b) => [...a, a[0], b[0], ...b.slice().reverse(), b[0]];
const CONC_OUT = [[-74, 99], [78, 99], [114, 52], [114, -52], [78, -97], [-86, -97], [-140, -52], [-140, 52]];
const ROAD_IN = [[-84, 120], [92, 120], [134, 60], [134, -60], [92, -120], [-100, -120], [-156, -60], [-156, 60]];
const ROAD_OUT = ROAD_IN.map(([u, v]) => [u + Math.sign(u) * 8, v + Math.sign(v) * 8]);
const world = r => r.map(p => P(...p));
export const STAD_PAINT = [
  { r: world(ANNULUS(CONC_OUT, RIM)), col: '#b5ad9c' },
  { r: world(ANNULUS(ROAD_IN, CONC_OUT)), col: '#6d5a42' },
  { r: world(ANNULUS(ROAD_OUT, ROAD_IN)), col: '#66666a' },
  { r: world([[-100.5, -45.6], [-99.9, 45.9], [-108, 36], [-118.5, 0], [-108, -36]]), col: '#6c9a48' },
  { r: world([[-99.9, 45.9], [-108, 36], [-118.5, 0], [-108, -36], [-100.5, -45.6], [-101, -52], [-127, -40], [-131, 0], [-127, 40], [-101, 52]]), col: '#6c9a48' },
  { r: world([[100, 23], [172, 23], [172, 46], [100, 46]]), col: '#5d5d62' },
  { r: world([[-34, -128], [50, -128], [50, -168], [-34, -168]]), col: '#c8b795' }, // decomposed granite in front of Gate 2 (Esri)
];
export const STAD_PAVED = STAD_PAINT.map(p => p.r);
// Clipped shrubs on the berm: [x, z, size, rot]
export const stadShrubs = hash => {
  const o = [];
  for (let i = 0; i < 320; i++) {
    const t = hash(i + 0.5), s = hash(i * 3 + 0.25), e = Math.floor(t * 8), f = t * 8 - e;
    const A = lerp2(CONC_OUT[e], CONC_OUT[(e + 1) % 8], f), B = lerp2(ROAD_IN[e], ROAD_IN[(e + 1) % 8], f), m = lerp2(A, B, 0.08 + 0.84 * s), [u, v] = m;
    if (u > 96 && u < 180 && v > 18 && v < 52) continue; // the road cut
    if (u < -100 && Math.abs(v) < 52) continue; // the lawn end is planted differently
    o.push([...P(u, v), 0.8 + hash(i * 7 + 0.1) * 0.9, hash(i * 11 + 0.3) * 6.28]);
  }
  return o;
};

export const replaces = [
  'w232715653', 'w232715848', 'w232715852', 'w232715845', 'w232715707', // the gate arcades on the outer road, mapped as plain boxes
  'w232715861', 'w1357063452', // the press box stair tower and its bridge
  'w1355821547', 'w1355821548', // the two scoreboards
];

const hex = c => { const n = parseInt(c.slice(1), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255].map(k => Math.pow(k, 2.2)); };

export function build(ctx) {
  const { chunk, tri, heightAt, col3 } = ctx;
  let count = 0;
  const C = {}; const K = c => C[c] ??= col3(c);
  const W = (u, v, y) => { const [x, z] = P(u, v); return [x, y, z]; };
  // a quad of world points; hint: which way it faces, in (u, y, v)
  const quad = (a, b, c, d, col, h = [0, 1, 0]) => {
    const e1 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], e2 = [d[0] - b[0], d[1] - b[1], d[2] - b[2]]; // the diagonals: a corner may collapse
    let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const L = Math.hypot(...n) || 1; n = n.map(k => k / L);
    const [hx, hz] = [h[0] * UX + h[2] * UZ, h[0] * UZ - h[2] * UX];
    if (n[0] * hx + n[1] * h[1] + n[2] * hz < 0) n = n.map(k => -k);
    const ch = chunk((a[0] + c[0]) / 2, (a[2] + c[2]) / 2);
    tri(ch, [[a], [b], [c], [a], [c], [d]], n, K(col)); count += 2;
  };
  const tria = (a, b, c, col, h = [0, 1, 0]) => {
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const L = Math.hypot(...n) || 1; n = n.map(k => k / L);
    const [hx, hz] = [h[0] * UX + h[2] * UZ, h[0] * UZ - h[2] * UX];
    if (n[0] * hx + n[1] * h[1] + n[2] * hz < 0) n = n.map(k => -k);
    tri(chunk(a[0], a[2]), [[a], [b], [c]], n, K(col)); count++;
  };
  // flat rectangle on the ground, in frame coordinates
  const flat = (u0, v0, u1, v1, y, col) => quad(W(u0, v0, y), W(u1, v0, y), W(u1, v1, y), W(u0, v1, y), col);
  // an upright wall between two plan points
  const upright = (p, q, y0, y1, col, h) => { const n = h ?? [q[1] - p[1], 0, p[0] - q[0]]; quad(W(p[0], p[1], y0), W(q[0], q[1], y0), W(q[0], q[1], y1), W(p[0], p[1], y1), col, n); };
  const upright2 = (p, q, y0a, y0b, y1a, y1b, col, h) => quad(W(p[0], p[1], y0a), W(q[0], q[1], y0b), W(q[0], q[1], y1b), W(p[0], p[1], y1a), col, h ?? [q[1] - p[1], 0, p[0] - q[0]]);
  // axis-aligned box in a local plan frame: centre (u,v), half sizes, optional plan angle
  const box = (u, v, hu, hv, y0, y1, col, topCol = col, a = 0, faces = 'nsewt') => {
    const c = Math.cos(a), s = Math.sin(a), q = (p, r) => [u + p * c - r * s, v + p * s + r * c];
    const A = q(-hu, -hv), Bq = q(hu, -hv), Cq = q(hu, hv), D = q(-hu, hv);
    if (faces.includes('n')) upright(A, Bq, y0, y1, col, [s, 0, -c]);
    if (faces.includes('e')) upright(Bq, Cq, y0, y1, col, [c, 0, s]);
    if (faces.includes('s')) upright(Cq, D, y0, y1, col, [-s, 0, c]);
    if (faces.includes('w')) upright(D, A, y0, y1, col, [-c, 0, -s]);
    if (faces.includes('t')) quad(W(...A, y1), W(...Bq, y1), W(...Cq, y1), W(...D, y1), topCol);
  };
  const cyl = (u, v, r, y0, y1, col, n = 6) => { for (let i = 0; i < n; i++) { const a = i / n * 6.2832, b = (i + 1) / n * 6.2832; upright([u + Math.cos(a) * r, v + Math.sin(a) * r], [u + Math.cos(b) * r, v + Math.sin(b) * r], y0, y1, col, [Math.cos(a + 0.5), 0, Math.sin(a + 0.5)]); } };

  // Lettering: drawn once in a canvas, thresholded and merged into rectangles (a slab serif, as on the end zones and gates).
  const glyphs = (() => {
    const cv = document.createElement('canvas'), g = cv.getContext('2d', { willReadFrequently: true });
    return (s, rows, weight = 'bold') => {
      const fs = 64; g.font = `${weight} ${fs}px Georgia, "Times New Roman", serif`;
      const w = Math.ceil(g.measureText(s).width) + 4; cv.width = w; cv.height = 64;
      g.fillStyle = '#000'; g.fillRect(0, 0, w, 64); g.fillStyle = '#fff'; g.font = `${weight} ${fs}px Georgia, "Times New Roman", serif`; g.textBaseline = 'alphabetic'; g.fillText(s, 2, 54);
      const d = g.getImageData(0, 0, w, 64).data, top = 8, bot = 56, rh = (bot - top) / rows, out = [], cols = Math.round(w / rh * 0.62);
      const open = new Map();
      for (let r = 0; r < rows; r++) {
        const y = Math.floor(top + (r + 0.5) * rh), runs = []; let st = -1;
        for (let c = 0; c <= cols; c++) {
          const x = Math.floor((c + 0.5) * w / cols), on = c < cols && d[(y * w + x) * 4] > 110;
          if (on && st < 0) st = c; if (!on && st >= 0) { runs.push([st, c]); st = -1; }
        }
        const seen = new Set();
        for (const [a, b] of runs) { const k = a * 1000 + b; seen.add(k); if (open.has(k)) open.get(k)[3] = r + 1; else { const q = [a, b, r, r + 1]; open.set(k, q); out.push(q); } }
        for (const k of [...open.keys()]) if (!seen.has(k)) open.delete(k);
      }
      return { rects: out, cols, rows, aspect: w / (bot - top) };
    };
  })();
  // text on a plane: origin o, along-text unit a, up unit b, in (u,y,v) frame
  const text = (s, o, a, b, H, col, rows = 7, h = [0, 1, 0], { outline = 0, outlineCol = null, lift = null, weight } = {}) => {
    const g = glyphs(s, rows, weight), L = H * g.aspect, pt = (x, y, off = 0) => {
      const u = o[0] + a[0] * x + b[0] * y + (lift?.[0] ?? 0) * off, yy = o[1] + a[1] * x + b[1] * y + (lift?.[1] ?? 0) * off, v = o[2] + a[2] * x + b[2] * y + (lift?.[2] ?? 0) * off;
      return W(u, v, yy);
    };
    for (const [c0, c1, r0, r1] of g.rects) {
      const x0 = c0 / g.cols * L - L / 2, x1 = c1 / g.cols * L - L / 2, y0 = H - r1 / g.rows * H, y1 = H - r0 / g.rows * H;
      if (outline) quad(pt(x0 - outline, y0 - outline), pt(x1 + outline, y0 - outline), pt(x1 + outline, y1 + outline), pt(x0 - outline, y1 + outline), outlineCol, h);
      quad(pt(x0, y0, 1), pt(x1, y0, 1), pt(x1, y1, 1), pt(x0, y1, 1), col, h);
    }
  };

  // ------------------------------------------------------------------ the seating decks
  const SEAT = '#8a1f28', SEAT_TOP = '#9c2f36', SEAT_LOW = '#8f232b', AISLE_A = '#cfc7b8', AISLE_B = '#b8afa0';
  const RAIL = '#c9cdcd', WHITE = '#e2ded5', SOFFIT = '#4d4037', CONC = '#b9a585', CONC_D = '#8e7a60', BOARD = '#b09672', DARK = '#2a2422', RIBBON = '#7b1a20';
  const railAt = (p, q, y0a, y0b, ht = 1.05, col = RAIL) => { quad(W(p[0], p[1], y0a + ht - 0.09), W(q[0], q[1], y0b + ht - 0.09), W(q[0], q[1], y0b + ht), W(p[0], p[1], y0a + ht), col, [q[1] - p[1], 0.3, p[0] - q[0]]); };
  const VOMS = []; // { p (rim), q (front), y }: corridors through the back wall

  function deck(I, O, secs, { rowD, riser: riser0, top, y0, skip = () => false, vomAt = () => false, seat, seatTop, seat2 }) {
    const ha = 0.65, vh = 2.3, N = I.length, rimY = [];
    for (let e = 0; e < N; e++) {
      const S = secs[e]; if (!S) continue;
      const i0 = I[e], i1 = I[(e + 1) % N], o0 = O[e], o1 = O[(e + 1) % N];
      for (let s = 0; s < S; s++) {
        if (skip(e, s)) continue;
        const I0 = lerp2(i0, i1, s / S), I1 = lerp2(i0, i1, (s + 1) / S), O0 = lerp2(o0, o1, s / S), O1 = lerp2(o0, o1, (s + 1) / S);
        const D = (Math.hypot(O0[0] - I0[0], O0[1] - I0[1]) + Math.hypot(O1[0] - I1[0], O1[1] - I1[1])) / 2, R = Math.max(3, Math.round(D / rowD));
        const riser = top !== undefined ? (top - y0) / R : riser0;
        const vom0 = vomAt(e, s), vom1 = s + 1 < S ? vomAt(e, s + 1) : vomAt((e + 1) % N, 0);
        const ra = Math.round(R * 0.42), rb = ra + Math.max(4, Math.round(5 * rowD / (D / R)));
        const y = r => y0 + riser * r, line = (a, b, f) => lerp2(a, b, f);
        const dirAt = f => { const A = line(I0, O0, f), B = line(I1, O1, f), L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1; return [(B[0] - A[0]) / L, (B[1] - A[1]) / L, A, B]; };
        const inV = (v, r) => v && r >= ra && r < rb;
        for (let r = 0; r < R; r++) {
          const f0 = r / R, f1 = (r + 1) / R, [d0x, d0z, A0, B0] = dirAt(f0), [d1x, d1z, A1, B1] = dirAt(f1);
          const h0 = inV(vom0, r) ? vh : ha, h1 = inV(vom1, r) ? vh : ha;
          const a0 = [A0[0] + d0x * h0, A0[1] + d0z * h0], b0 = [B0[0] - d0x * h1, B0[1] - d0z * h1], a1 = [A1[0] + d1x * h0, A1[1] + d1z * h0], b1 = [B1[0] - d1x * h1, B1[1] - d1z * h1];
          const n = [I0[0] - O0[0], 0, I0[1] - O0[1]]; // risers face the field
          quad(W(a0[0], a0[1], y(r)), W(b0[0], b0[1], y(r)), W(b1[0], b1[1], y(r)), W(a1[0], a1[1], y(r)), r % 2 ? seatTop : seat2);
          quad(W(a1[0], a1[1], y(r)), W(b1[0], b1[1], y(r)), W(b1[0], b1[1], y(r + 1)), W(a1[0], a1[1], y(r + 1)), seat, n);
          // the aisle at this section's start: a stepped-looking ramp (light and dark treads), one per boundary
          if (!inV(vom0, r)) {
            const p0 = [A0[0] - d0x * ha, A0[1] - d0z * ha], p1 = [A0[0] + d0x * ha, A0[1] + d0z * ha], p2 = [A1[0] + d1x * ha, A1[1] + d1z * ha], p3 = [A1[0] - d1x * ha, A1[1] - d1z * ha];
            quad(W(p0[0], p0[1], y(r)), W(p1[0], p1[1], y(r)), W(p2[0], p2[1], y(r + 1)), W(p3[0], p3[1], y(r + 1)), r % 2 ? AISLE_A : AISLE_B);
          }
        }
        // soffit under this section, plus a cheek at the far end of a run that stops
        const yR = y(R);
        rimY[e] = yR;
        if (seat !== SEAT_LOW) quad(W(I0[0], I0[1], y0 - 0.7), W(I1[0], I1[1], y0 - 0.7), W(O1[0], O1[1], yR - 0.9), W(O0[0], O0[1], yR - 0.9), SOFFIT, [0, -1, 0]);
        // rail lines down the aisle
        const [dx, dz, A0] = dirAt(0), [ex, ez, Ae] = dirAt(1);
        railAt([A0[0] + dx * (ha + 0.05), A0[1] + dz * (ha + 0.05)], [Ae[0] + ex * (ha + 0.05), Ae[1] + ez * (ha + 0.05)], y(0), yR, 0.9);
        if (vom0) { // vomitory: white-walled well in the rows, then a corridor out through the back wall
          const fa = ra / R, fb = rb / R, [ax, az, Pa] = dirAt(fa), [bx, bz, Pb] = dirAt(fb), floor = y(ra), l = (A, x, z, k) => [A[0] + x * k, A[1] + z * k];
          const pa0 = l(Pa, ax, az, -vh), pa1 = l(Pa, ax, az, vh), pb0 = l(Pb, bx, bz, -vh), pb1 = l(Pb, bx, bz, vh);
          quad(W(...pa0, floor), W(...pa1, floor), W(...pb1, floor), W(...pb0, floor), CONC);
          const top = y(rb);
          for (const [a, b, sgn] of [[pa0, pb0, 1], [pa1, pb1, -1]]) {
            quad(W(...a, floor), W(...b, floor), W(...b, top + 0.9), W(...a, floor + 0.9), WHITE, [ax * sgn, 0, az * sgn]);
            railAt(a, b, floor + 0.9, top + 0.9, 0.15, RAIL);
          }
          if (e === 2 || e === 6) { upright2(pb0, pb1, floor, floor, top + 0.9, top + 0.9, DARK, [I0[0] - O0[0], 0, I0[1] - O0[1]]); continue; } // the ground behind the end stands is as high as their top row: no corridor
          const out = [O0[0] + (O0[0] - I0[0]) * 0.04, O0[1] + (O0[1] - I0[1]) * 0.04], g = heightAt(...P(...O0)) + 0.06, cf = floor;
          upright2(pb0, pb1, floor + 3.2, floor + 3.2, top + 0.9, top + 0.9, WHITE, [I0[0] - O0[0], 0, I0[1] - O0[1]]); // over the corridor's mouth
          const c0 = [out[0] - ax * vh, out[1] - az * vh], c1 = [out[0] + ax * vh, out[1] + az * vh];
          quad(W(...pb0, floor), W(...pb1, floor), W(...c1, g), W(...c0, g), CONC_D); // corridor floor
          upright2(pb0, c0, floor, g, floor + 3.2, g + 3.2, CONC_D);
          upright2(pb1, c1, floor, g, floor + 3.2, g + 3.2, CONC_D);
          quad(W(...pb0, floor + 3.2), W(...pb1, floor + 3.2), W(...c1, g + 3.2), W(...c0, g + 3.2), DARK, [0, -1, 0]);
          VOMS.push({ e, s, at: O0, ax, az, y: g });
        }
      }
    }
    return rimY;
  }
  // Upper deck: LiDAR rake 0.5 from -6 at the lip to 10.8 at the back wall on the sidelines; the ends and corners stop lower.
  const upperVom = (e, s) => e === 4 && (s === 3 || s === 5) ? false : (e === 0 || e === 4) ? s % 2 === 1 : (e === 2 || e === 6) ? s === 1 || s === 3 : s === 2;
  deck(LIP, RIM, [8, 4, 4, 4, 8, 4, 4, 4], { rowD: 1.05, riser: 0.525, y0: -6, vomAt: upperVom, seat: SEAT, seatTop: SEAT_TOP, seat2: '#93282f' });
  // Lower deck: rake 0.33, -15.95 at the wall to -10.3. The east corner is left open for the field tunnel.
  deck(WALL, LOWER, [7, 0, 4, 2, 7, 2, 4, 2], { rowD: 1.0, top: -9.72, y0: -15.95, seat: SEAT_LOW, seatTop: '#9a2d34', seat2: '#91262d' });

  // ------------------------------------------------------------------ field wall, mid concourse, columns, soffit fascia
  const N = 8;
  for (let i = 0; i < N; i++) {
    const a = WALL[i], b = WALL[(i + 1) % N], inward = [-(a[0] + b[0]), 0, -(a[1] + b[1])];
    if (i === 1) continue; // the tunnel mouth
    const parts = [[0, 1]];
    // stair gaps in the field wall (seats_8 photo: a stair and gate at intervals)
    if (i === 0 || i === 4) { parts.length = 0; parts.push([0, 0.24], [0.30, 0.70], [0.76, 1]); }
    for (const [t0, t1] of parts) {
      const p = lerp2(a, b, t0), q = lerp2(a, b, t1), n = 5, tl = Math.hypot(q[0] - p[0], q[1] - p[1]);
      for (let k = 0; k < Math.max(1, Math.round(tl / 9)); k++) { // board-formed bays with slightly different pours
        const m = Math.max(1, Math.round(tl / 9)), P0 = lerp2(p, q, k / m), P1 = lerp2(p, q, (k + 1) / m);
        upright(P0, P1, FIELD_Y - 0.2, -15.25, k % 2 ? BOARD : '#b9a07b', inward);
      }
      quad(W(...p, -15.25), W(...q, -15.25), W(...q.map((c, j) => c - Math.sign(inward[j * 2]) * 0), -15.25), W(...p, -15.25), BOARD); // (collapsed: wall cap comes with the first row)
      railAt(p, q, -15.25, -15.25, 0.95);
    }
    if (i === 0 || i === 4) for (const t of [0.27, 0.73]) { // the stairs through those gaps, onto the first row
      const c = lerp2(a, b, t), side = Math.sign(a[1]), w = 1.9;
      for (let k = 0; k < 6; k++) {
        const v0 = c[1] - side * (3 - k * 0.5), v1 = v0 + side * 0.5, y = FIELD_Y + (k + 1) * (1.25 / 6);
        flat(c[0] - w, v0, c[0] + w, v1, y, AISLE_A); upright([c[0] - w, v0], [c[0] + w, v0], y - 1.25 / 6, y, CONC_D, [0, 0, -side]);
      }
      upright([c[0] - w, c[1] - side * 3], [c[0] - w, c[1]], FIELD_Y, -15.95, BOARD, [-1, 0, 0]); upright([c[0] + w, c[1] - side * 3], [c[0] + w, c[1]], FIELD_Y, -15.95, BOARD, [1, 0, 0]);
    }
  }
  // the end of each lower-deck run at the tunnel mouth: buttress walls, filling under the rows
  const stepWall = (p, q, y0, y1, h) => { quad(W(...p, FIELD_Y - 0.3), W(...q, FIELD_Y - 0.3), W(...q, y1), W(...p, y0), BOARD, h); };
  stepWall(WALL[1], LOWER[1], -15.2, -10, [1, 0, -1]);
  stepWall(WALL[2], LOWER[2], -15.2, -10, [-0.3, 0, 1]);

  // mid concourse: floor, back wall with concession bays, round columns under the lip
  for (let i = 0; i < N; i++) {
    const a = LOWER[i], b = LOWER[(i + 1) % N], c = BACK[(i + 1) % N], d = BACK[i];
    quad(W(...a, CONC_Y), W(...b, CONC_Y), W(...c, CONC_Y), W(...d, CONC_Y), '#a79c8a');
    const lip = LIP[i], lip2 = LIP[(i + 1) % N];
    // front edge of the concourse: rail, over the top lower row
    { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = [7, 0, 4, 2, 7, 2, 4, 2][i], gaps = [];
      for (let k = 0; k <= n; k++) if (n) gaps.push(k / n * L); // gaps where the aisles come up
      if (i === 0 || i === 4) for (const su of [-34, 30]) gaps.push(((su - a[0]) / (b[0] - a[0])) * L);
      gaps.sort((p, q) => p - q);
      let t = 0; for (const g of [...gaps, L + 9]) { const e = Math.min(L, g - 1.1); if (e > t + 0.2) railAt(lerp2(a, b, t / L), lerp2(a, b, e / L), CONC_Y, CONC_Y, 1.0); t = g + 1.1; }
    }
    quad(W(...a, -10.3), W(...b, -10.3), W(...b, CONC_Y), W(...a, CONC_Y), CONC_D, [-(a[0] + b[0]), 0, -(a[1] + b[1])]);
    // back wall, with darker service bays
    const L = Math.hypot(c[0] - d[0], c[1] - d[1]), bays = Math.max(1, Math.round(L / 14));
    for (let k = 0; k < bays; k++) {
      const p0 = lerp2(d, c, k / bays), p1 = lerp2(d, c, (k + 1) / bays), n = [-(c[0] + d[0]), 0, -(c[1] + d[1])], pm0 = lerp2(p0, p1, 0.18), pm1 = lerp2(p0, p1, 0.82);
      upright(p0, p1, -5.9, 1, CONC_D, n);
      upright(p0, pm0, CONC_Y, -5.9, CONC_D, n); upright(pm1, p1, CONC_Y, -5.9, CONC_D, n);
      upright(pm0, pm1, CONC_Y, -5.9, k % 2 ? '#5c4d40' : '#6a5a4a', n);
    }
    // upper deck front: fascia, cardinal, with the ribbon board over the two sidelines
    const nf = [-(lip[0] + lip2[0]), 0, -(lip[1] + lip2[1])];
    upright(lip, lip2, -7.1, -6.0, RIBBON, nf);
    const lb = lerp2(lip, lip2, 0.002), le = lerp2(lip, lip2, 0.998);
    quad(W(...lb, -6.9), W(...le, -6.9), W(...le, -6.1), W(...lb, -6.1), i % 2 === 0 ? '#22191b' : RIBBON, [nf[0], 0.05, nf[2]]);
    if (i === 0 || i === 4) { // gaps where the stairs land
      const us = (i === 0 ? [[-25, -29.2], [21.2, 25.3]] : [[25.3, 21.2], [-29.2, -25]]).map(g => g.map(u => (u - lip[0]) / (lip2[0] - lip[0]))).sort((p, q) => p[0] - q[0]);
      let t = 0; for (const [g0, g1] of [...us, [1, 1]]) { railAt(lerp2(lip, lip2, t), lerp2(lip, lip2, Math.min(g0, g1)), -6, -6, 1.1); t = Math.max(g0, g1); }
    } else railAt(lip, lip2, -6, -6, 1.1);
    // the round columns: one every 16 m or so, in line behind the lip
    const LL = Math.hypot(lip2[0] - lip[0], lip2[1] - lip[1]), cn = Math.max(1, Math.round(LL / 16));
    for (let k = 0; k < cn; k++) {
      const t = (k + 0.5) / cn, m = lerp2(lerp2(LOWER[i], LOWER[(i + 1) % N], t), lerp2(BACK[i], BACK[(i + 1) % N], t), 0.32);
      cyl(m[0], m[1], 0.55, CONC_Y, -3.2, '#c1ad90');
    }
    // speaker clusters and lights hanging from the lip (dark boxes in the field-side photos)
    for (let k = 0; k < cn; k++) {
      const t = (k + 0.5) / cn, m = lerp2(lip, lip2, t);
      box(m[0] + nf[0] * 0.012, m[1] + nf[2] * 0.012, 0.3, 0.3, -7.95, -7.1, DARK, DARK);
    }
  }
  // lit LED ribbon lettering on the north-east and south-west fascias
  const ribbonText = (u, v, s, sign) => text(s, [u, -6.82, v - sign * 0.14], [sign, 0, 0], [0, 1, 0], 0.62, '#f2e3df', 8, [0, 0, -sign], {});
  ribbonText(0, 51.5, 'STANFORD', 1); ribbonText(-36, 51.5, 'CARDINAL', 1); ribbonText(36, 51.5, 'CARDINAL', 1);
  ribbonText(0, -51.5, 'STANFORD', -1); ribbonText(-36, -51.5, 'CARDINAL', -1); ribbonText(36, -51.5, 'CARDINAL', -1);

  // stairs in steel from the mid concourse up to the upper deck's front row (under the lip in every field-side photo)
  const stair = (uStart, v, dir, w = 1.1) => {
    const n = 12, rise = (-6 - CONC_Y) / n, run = 0.48, sgn = Math.sign(v);
    for (let k = 0; k < n; k++) {
      const u0 = uStart + dir * k * run, u1 = u0 + dir * run, y = CONC_Y + (k + 1) * rise;
      flat(u0, v - w, u1, v + w, y, '#6b6866');
      upright([u0, v - w], [u0, v + w], y - rise, y, '#3a3836', [-dir, 0, 0]);
    }
    const ue = uStart + dir * n * run;
    flat(ue, v - w, ue + dir * 2.2, v + w, -6, '#6b6866');
    railAt([uStart, v + sgn * w], [ue, v + sgn * w], CONC_Y, -6, 1.0, RAIL);
    railAt([uStart, v - sgn * w], [ue, v - sgn * w], CONC_Y, -6, 1.0, RAIL);
    return [ue, v];
  };
  for (const [u, v, d] of [[-34, 50.3, 1], [30, 50.3, -1], [-34, -50.3, 1], [30, -50.3, -1]]) {
    stair(u, v, d); // in front of the lip, from a landing off the concourse edge
    const sg = Math.sign(v); flat(u - d * 1.6, v + sg * 1.05, u + d * 0.3, sg * 53.6, CONC_Y, '#6b6866');
    flat(u - d * 1.6, v - sg * 1.05, u, v + sg * 1.05, CONC_Y, '#6b6866');
  }

  // ------------------------------------------------------------------ the field
  // Grass mown in five-yard bands; NCAA field, 53 1/3 x 120 yd with cardinal end zones, S at midfield, a grey apron beside the benches.
  const YD = 0.9144, HW = 26.67 * YD, GL = 50 * YD, EL = 60 * YD;
  const G1 = '#4d8638', G2 = '#568f3f', GE = '#4d8638';
  { const y = FIELD_Y; // nothing laid over anything at this level: coplanar faces get pushed apart
    // The white lines lie in the gaps between the strips, at the same level: a line over the grass gets pushed under it by separateCoplanar.
    const mown = (u0, u1, col) => flat(u0, -HW, u1, HW, y, col), lw = k => Math.abs(k) === 10 ? 0.2 : k % 2 === 0 ? 0.14 : 0.1;
    for (let k = -10; k < 10; k++) mown(k * 5 * YD + lw(k), (k + 1) * 5 * YD - lw(k + 1), k % 2 ? G1 : G2);
    mown(-EL, -GL - 0.2, '#568f3f'); mown(GL + 0.2, EL, '#568f3f');
    flat(-66.2, -35.6 + 4.1, -EL - 0.3, 31.5, y, GE); flat(EL + 0.3, -31.5, 66.2, 31.5, y, GE);
    flat(-EL - 0.3, HW + 0.3, EL + 0.3, 31.5, y, GE); flat(-EL - 0.3, -31.5, EL + 0.3, -HW - 0.3, y, GE);
    // apron along both long walls, and concrete into the tunnel mouth
    flat(-66.2, 31.5, 66.2, 35.6, y, '#8d8a80'); flat(-66.2, -35.6, 66.2, -31.5, y, '#8d8a80');
  }
  const LINE = FIELD_Y + 0.11, WHITE_L = '#ece9df';
  const hline = (u0, v0, u1, v1) => flat(u0, v0, u1, v1, FIELD_Y, WHITE_L);
  hline(-EL - 0.3, HW, EL + 0.3, HW + 0.3); hline(-EL - 0.3, -HW - 0.3, EL + 0.3, -HW); hline(-EL - 0.3, -HW, -EL, HW); hline(EL, -HW, EL + 0.3, HW);
  for (let k = -9; k <= 9; k++) if (k !== -10) {
    const u = k * 5 * YD, w = k % 2 === 0 ? 0.14 : 0.1; // wider than life, or they alias away
    hline(u - w, -HW, u + w, HW);
    const tick = (a, b, c, d) => flat(a, b, c, d, LINE, WHITE_L);
    if (k < 9) for (const v of [-6.1, 6.1, -HW + 0.5, HW - 0.5]) tick(u + 2.5 * YD - 0.35, v - 0.08, u + 2.5 * YD + 0.35, v + 0.08);
  }
  hline(-GL - 0.2, -HW, -GL + 0.2, HW); hline(GL - 0.2, -HW, GL + 0.2, HW);
  // numbers, every ten yards on both sides
  for (const [yd, u] of [[10, -40 * YD], [20, -30 * YD], [30, -20 * YD], [40, -10 * YD], [50, 0], [40, 10 * YD], [30, 20 * YD], [20, 30 * YD], [10, 40 * YD]])
    for (const [v, sgn] of [[-14.5, 1], [14.5, -1]]) {
      text(String(yd), [u, LINE + 0.12, v - sgn * 0.9], [sgn, 0, 0], [0, 0, sgn], 1.8, '#e6e2d6', 9, [0, 1, 0]);
    }
  // end zones: cardinal letters outlined in white, as painted on the field
  const EZ = (uc, sign) => {
    text('STANFORD', [uc + sign * 3.2, LINE + 0.02, 0], [0, 0, sign], [-sign, 0, 0], 6.4, '#f0ebe0', 18, [0, 1, 0], { outline: 0.2, outlineCol: '#8c1515', lift: [0, 0.12, 0] });
  };
  EZ(-(GL + EL) / 2 + 0.2, 1); EZ((GL + EL) / 2 - 0.2, -1);
  // midfield: a cardinal S on an oval
  { const a = 8.2, b = 3.8, y = LINE + 0.12, n = 16; for (let i = 0; i < n; i++) { const t0 = i / n * 6.2832, t1 = (i + 1) / n * 6.2832; tria(W(0, 0, y), W(a * Math.cos(t0), b * Math.sin(t0), y), W(a * Math.cos(t1), b * Math.sin(t1), y), '#8c1515'); }
    text('S', [0, y + 0.12, -2.6], [1, 0, 0], [0, 0, 1], 5.2, '#f0ebe0', 14, [0, 1, 0]); }
  // goalposts: single gooseneck, white with a cardinal pad, ribbon on each upright
  for (const sign of [-1, 1]) {
    const u = sign * (EL + 0.2), uq = u + sign * 0.0;
    cyl(u + sign * 1.6, 0, 0.14, FIELD_Y, FIELD_Y + 2.1, '#8c1515', 5);
    box(u + sign * 1.6, 0, 0.3, 0.3, FIELD_Y, FIELD_Y + 2.1, '#8c1515', '#8c1515');
    quad(W(u + sign * 1.6, -0.1, FIELD_Y + 2.1), W(u + sign * 1.6, 0.1, FIELD_Y + 2.1), W(uq, 0.1, FIELD_Y + 3.05), W(uq, -0.1, FIELD_Y + 3.05), '#eeeeea', [-sign, 0.7, 0]);
    box(uq, 0, 0.08, 2.82, FIELD_Y + 3.0, FIELD_Y + 3.12, '#eeeeea');
    for (const v of [-2.82, 2.82]) { box(uq, v, 0.06, 0.06, FIELD_Y + 3.05, FIELD_Y + 12, '#eeeeea'); quad(W(uq, v, FIELD_Y + 12), W(uq, v, FIELD_Y + 11), W(uq + 0.05, v + 0.5, FIELD_Y + 10.95), W(uq + 0.05, v + 0.5, FIELD_Y + 11.95), '#c7251c', [sign, 0, 0]); }
  }

  // ------------------------------------------------------------------ the back wall: tan precast panels over board-formed concrete
  const PANEL = ['#c6a97f', '#bfa278', '#ccb087', '#b89b70'];
  const rimLine = [...RIM, RIM[0]];
  const rimYAt = (e, t) => { const i0 = LIP[e], i1 = LIP[(e + 1) % 8], o0 = RIM[e], o1 = RIM[(e + 1) % 8], D = Math.hypot(lerp2(o0, o1, t)[0] - lerp2(i0, i1, t)[0], lerp2(o0, o1, t)[1] - lerp2(i0, i1, t)[1]); return -6 + 0.525 * Math.round(D / 1.05); };
  const secsU = [8, 4, 4, 4, 8, 4, 4, 4];
  for (let e = 0; e < 8; e++) {
    const a = rimLine[e], b = rimLine[e + 1], S = secsU[e], nrm = [(a[0] + b[0]), 0, (a[1] + b[1])];
    for (let s = 0; s < S; s++) {
      const t0 = s / S, t1 = (s + 1) / S, p0 = lerp2(a, b, t0), p1 = lerp2(a, b, t1), L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), dx = (p1[0] - p0[0]) / L, dz = (p1[1] - p0[1]) / L;
      const top0 = rimYAt(e, t0) + 0.2, top1 = rimYAt(e, t1) + 0.2;
      const through = (k, i) => k !== 2 && k !== 6 && upperVom(k, i), v0 = through(e, s), v1 = s + 1 < S ? through(e, s + 1) : through((e + 1) % 8, 0);
      const q0 = v0 ? [p0[0] + dx * 2.5, p0[1] + dz * 2.5] : p0, q1 = v1 ? [p1[0] - dx * 2.5, p1[1] - dz * 2.5] : p1;
      const cols = Math.max(1, Math.round(Math.hypot(q1[0] - q0[0], q1[1] - q0[1]) / 5));
      for (let c = 0; c < cols; c++) {
        const c0 = lerp2(q0, q1, c / cols), c1 = lerp2(q0, q1, (c + 1) / cols), tA = top0 + (top1 - top0) * ((c0[0] - p0[0]) * dx + (c0[1] - p0[1]) * dz) / L, tB = top0 + (top1 - top0) * ((c1[0] - p0[0]) * dx + (c1[1] - p0[1]) * dz) / L;
        const mid = lerp2(c0, c1, 0.5), [mu, mv] = mid, inPortal = e === 2 && mv > 21.5 && mv < 46.5;
        const gA = inPortal ? -5.6 : heightAt(...P(...c0)) - 1.2, gB = inPortal ? -5.6 : heightAt(...P(...c1)) - 1.2, base = Math.min(gA, gB);
        if (mu > -28 && mu < 27 && mv < -70) continue; // behind the press box
        const y1 = Math.max(base + 3.2, inPortal ? -5.6 : base + 3.2);
        upright2(c0, c1, gA, gB, y1, y1, BOARD, nrm); // board-formed base
        const rows = Math.max(1, Math.round((Math.min(tA, tB) - y1) / 2.6));
        for (let r = 0; r < rows; r++) {
          const f0 = r / rows, f1 = (r + 1) / rows, ya0 = y1 + (tA - y1) * f0, ya1 = y1 + (tA - y1) * f1, yb0 = y1 + (tB - y1) * f0, yb1 = y1 + (tB - y1) * f1;
          upright2(c0, c1, ya0, yb0, ya1, yb1, PANEL[(c * 2 + r * 3 + e) % 4], nrm);
        }
        railAt(c0, c1, tA, tB, 1.05); // rail at the back of the top row
        if (c % 2 === 0) railAt(c0, c1, tA, tB, 0.5);
      }
      if (v0) upright2([p0[0] - dx * 2.5, p0[1] - dz * 2.5], [p0[0] + dx * 2.5, p0[1] + dz * 2.5], heightAt(...P(...p0)) + 3.3, heightAt(...P(...p0)) + 3.3, top0, top0, PANEL[(s + e) % 4], nrm); // lintel over the corridor
    }
  }

  // ------------------------------------------------------------------ the field tunnel under the east corner
  { const { u0, u1, v0, v1 } = TUNNEL, roof = CONC_Y - 0.4, bot = u => tunnelY(u);
    // floor, from the mouth to the portal
    const us = [66.2, 76, 86, 96, 104];
    for (let k = 0; k < us.length - 1; k++) quad(W(us[k], v0 - 1, bot(us[k]) + 0.05), W(us[k + 1], v0 - 1, bot(us[k + 1]) + 0.05), W(us[k + 1], v1 + 1, bot(us[k + 1]) + 0.05), W(us[k], v1 + 1, bot(us[k]) + 0.05), '#54525a');
    tria(W(66.2, v1 + 1, bot(66.2) + 0.05), W(92, v1 + 1, bot(92) + 0.05), W(66.2, 54, bot(66.2) + 0.05), '#54525a'); // the wedge under the open corner
    quad(W(66.2, 18, bot(66.2) + 0.05), W(85, 18, bot(85) + 0.05), W(85, v0 - 1, bot(85) + 0.05), W(66.2, v0 - 1, bot(66.2) + 0.05), '#54525a');
    // side walls: from the stand's buttresses out to the portal
    upright2([85, v0 - 1], [u1, v0 - 1], bot(85), bot(u1), roof, roof, '#9a815f', [0, 0, 1]);
    upright2([66, v1 + 18], [92, v1 + 1], FIELD_Y, bot(92), roof, roof, '#9a815f', [-1, 0, -1]);
    upright2([92, v1 + 1], [u1, v1 + 1], bot(92), bot(u1), roof, roof, '#9a815f', [0, 0, -1]);
    // ceiling: the steel deck and cross-bracing seen in the tunnel photo
    quad(W(84, v0 - 1, roof), W(u1, v0 - 1, roof), W(u1, v1 + 1, roof), W(84, v1 + 1, roof), '#55504a', [0, -1, 0]);
    for (let u = 87; u < u1; u += 6) {
      box(u, (v0 + v1) / 2, 0.14, (v1 - v0) / 2 + 1, roof - 0.5, roof, '#3a3a3a', '#3a3a3a');
      if (u + 6 < u1) for (const [a, b] of [[v0 - 1, v1 + 1], [v1 + 1, v0 - 1]]) quad(W(u, a, roof - 0.3), W(u + 6, b, roof - 0.3), W(u + 6, b, roof - 0.5), W(u, a, roof - 0.5), '#41403e', [0, -1, 0]); // the X bracing
    }
    // the round columns against both walls (tunnel photo)
    for (const u of [72, 82, 92, 100]) { cyl(u, v0 - 0.2, 0.65, bot(u), roof, '#a48d6d', 8); if (u > 88) cyl(u, v1 + 0.2, 0.65, bot(u), roof, '#a48d6d', 8); }
    // the portal: board-formed wall, STANFORD FOOTBALL cut into it, a second darker bay beside the main one
    const yb = TUNNEL.y1 - 0.5, up = u1 - 0.2;
    upright([up, v0 - 3.5], [up, v0 - 1], yb, -5.6, '#a78b68', [1, 0, 0]);
    upright([up, v1 + 1], [up, v1 + 2.8], yb, -5.6, '#a78b68', [1, 0, 0]);
    upright([up, v1 + 2.8 + 7.2], [up, v1 + 11], yb, -5.6, '#a78b68', [1, 0, 0]);
    upright([up, v0 - 3.5], [up, v1 + 11], roof + 0.4, -5.6, '#ab8f6b', [1, 0, 0]);
    upright([up - 0.2, v1 + 2.8], [up - 0.2, v1 + 10], yb, roof + 0.5, '#171513', [1, 0, 0]);
    text('STANFORD FOOTBALL', [up + 0.16, -8.2, (v0 + v1) / 2 + 1.5], [0, 0, 1], [0, 1, 0], 1.0, '#5a4630', 18, [1, 0, 0]);
    for (const v of [v0 + 0.4, v1 - 0.4]) cyl(u1 - 2, v, 0.65, bot(u1), roof, '#b6a181', 8);
    upright2([u1 - 4, 46.4], [146, 46.4], -16.2, -12.8, -0.5, -9.5, '#a68c69', [0, 0, -1]); // retaining walls along the cut, tapering out
    upright2([u1 - 4, 22.8], [146, 22.8], -16.2, -12.8, -3, -9.5, '#a68c69', [0, 0, 1]);
  }

  // ------------------------------------------------------------------ the press box (south-west side, u -27..26, v -92..-75)
  // LiDAR: roof 20.3, parapet 21.7, the tents to 24.6, the elevator overrun to 32. Media tower photo for the field face, the Hoover Tower
  // view for the back: green glass either side of a tan panel with the tree-in-S relief.
  { const u0 = -27, u1 = 26, vF = -74.5, vB = -92, top = 20.3, base = 6.2, bands = [[6.2, 10.1], [10.7, 14.6], [15.2, 18.6]];
    const GLASS = '#3f6470', TEAL = '#6f9aa3', FRAME = '#d6d0c3', TAN = '#c9ad85', GREEN = '#2f6a60', GREEN2 = '#3a7e70';
    // field face
    quad(W(u0, vF, -6), W(u1, vF, -6), W(u1, vF, base), W(u0, vF, base), CONC_D, [0, 0, 1]);
    upright([u0, vF], [u1, vF], base, top, TEAL, [0, 0, 1]);
    for (const [y0, y1] of bands) {
      const n = 20;
      for (let k = 0; k < n; k++) { const a = u0 + 0.6 + (u1 - u0 - 1.2) * k / n, b = u0 + 0.6 + (u1 - u0 - 1.2) * (k + 1) / n; upright([a + 0.09, vF + 0.1], [b - 0.09, vF + 0.1], y0, y1, k % 3 === 1 ? '#50808e' : GLASS, [0, 0, 1]); }
      upright([u0 + 0.4, vF + 0.14], [u1 - 0.4, vF + 0.14], y1 + 0.08, y1 + 0.2, FRAME, [0, 0, 1]);
    }
    upright([u0, vF], [u1, vF], top - 1.65, top + 1.4, '#c8b48f', [0, 0, 1]);
    // the STANFORD sign box rises through the top band
    upright([-22, vF + 0.3], [12, vF + 0.3], 17.2, 21.4, '#d4c19d', [0, 0, 1]);
    text('STANFORD', [-5, 17.9, vF + 0.42], [-1, 0, 0], [0, 1, 0], 2.8, '#8c1515', 14, [0, 0, 1]);
    // roof and rail, the four cardinal tents (peaks to 24.6)
    flat(u0, vF, u1, vB, top, '#c9c3b6');
    for (const [a, b, h] of [[[u0, vF], [u1, vF], 1], [[u0, vB], [u1, vB], -1]]) railAt(a, b, top + 1.4, top + 1.4, 1);
    for (const uc of [-16.5, -8.5, -0.5, 7.5]) {
      const vc = -83, R = 4, ap = [uc, 24.6, vc]; const corner = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      for (let k = 0; k < 4; k++) { const [au, av] = corner[k], [bu, bv] = corner[(k + 1) % 4]; tria(W(uc + au * R, vc + av * R, top + 1.8), W(uc + bu * R, vc + bv * R, top + 1.8), W(ap[0], ap[2], ap[1]), k % 2 ? '#8c2a33' : '#a03540', [au + bu, 0.5, av + bv]); }
      for (const [au, av] of corner) cyl(uc + au * R * 0.95, vc + av * R * 0.95, 0.09, top, top + 1.85, RAIL, 4);
    }
    // ends
    upright([u0, vB], [u0, vF], -2, top + 1.4, TAN, [-1, 0, 0]); upright([u1, vF], [u1, vB], -2, top + 1.4, TAN, [1, 0, 0]);
    // the back: three-storey green glass either side of the tan panel with the tree
    upright([u0, vB], [u1, vB], -2.5, 4.2, '#b89c78', [0, 0, -1]);
    upright([u0, vB], [u1, vB], 4.2, top + 1.4, GREEN, [0, 0, -1]);
    for (const y of [8.2, 12.2, 16.2]) upright([u0, vB - 0.1], [u1, vB - 0.1], y, y + 0.14, '#b7d2cd', [0, 0, -1]);
    for (let k = 0; k < 12; k++) { const a = u0 + (u1 - u0) * k / 12, b = a + (u1 - u0) / 12 - 0.2; upright([a + 0.1, vB - 0.06], [b + 0.1, vB - 0.06], 0.9, 3.8, '#3f6470', [0, 0, -1]); }
    upright([-13, vB - 0.2], [6, vB - 0.2], 4.2, top + 1.4, '#cfb891', [0, 0, -1]);
    // the relief: an S-shield frame and tree, slightly darker stone
    const RF = '#bda37c', rel = (u, y, w, h) => upright([u - w, vB - 0.32], [u + w, vB - 0.32], y, y + h, RF, [0, 0, -1]);
    rel(-3.5, 6.3, 6.3, 0.35); rel(-3.5, 18.6, 6.3, 0.35); rel(-9.5, 7, 0.35, 11.6); rel(2.5, 7, 0.35, 11.6); rel(-3.5, 7.2, 0.5, 8.8);
    for (let k = 0; k < 5; k++) rel(-3.5, 8.8 + k * 2, 0.9 + k % 2 * 0.5 + (4 - k) * 0.45, 0.8);
    // elevator overrun and stair (south-east end, u 15..26)
    box(21, -84, 5, 7, top, 32, '#c7ad86', '#b89c78'); upright([16, -77 + 0.1], [26, -77 + 0.1], 21.7, 31, '#3f6470', [0, 0, 1]);
    // red steel stairs at that end (Media tower photo), four landings
    for (let k = 0; k < 4; k++) { const y = 5.5 + k * 4; box(u1 + 3.2, -80, 3, 3.6, y, y + 0.35, '#7e2a22', '#a23a30'); railAt([u1 + 6.2, -83.6], [u1 + 6.2, -76.4], y + 0.35, y + 0.35); cyl(u1 + 6, -83.2, 0.14, y - 4, y, '#7e2a22', 4); cyl(u1 + 6, -76.8, 0.14, y - 4, y, '#7e2a22', 4); }
    // the detached tower in front of the back wall (Hoover view: glass, red steel, cardinal cap) and its bridge
    box(14.35, -116, 4.3, 4.6, -9, 16, '#3f7f76', '#355b56'); box(14.35, -116, 4.5, 4.8, 16, 18.2, '#8c2a2a', '#7a2a24');
    for (let k = 0; k < 6; k++) box(9.7, -116, 0.5, 4.4, -6 + k * 3.8, -6 + k * 3.8 + 2, '#6c2a23', '#8f3a2e');
    box(9, -105, 1.3, 13.5, 12.6, 14, '#b9a68a', '#a8a29a'); railAt([10.2, -118], [10.2, -92], 14, 14); railAt([7.8, -118], [7.8, -92], 14, 14);
    for (const v of [-112, -100]) cyl(9, v, 0.28, heightAt(...P(9, v)) - 1, 12.6, '#a89476', 6);
  }

  // ------------------------------------------------------------------ north-west end: the lawn, the curving arcade, the main scoreboard
  { const G = 2.7, STUC = '#d7bb91', STUC2 = '#c7aa7f', arcU = v => -117.5 + v * v / (35 * 35) * 9.5;
    flat(-117, -12, -102, 12, G + 0.03, '#62913f'); // the lawn is painted too; this keeps its middle green under the board
    const arcade = (v0, v1, top, arches) => {
      const n = arches, H = top - G;
      for (let k = 0; k < n; k++) {
        const a = v0 + (v1 - v0) * k / n, b = v0 + (v1 - v0) * (k + 1) / n, ua = arcU(a), ub = arcU(b), m = (a + b) / 2, um = arcU(m), w = Math.abs(b - a), pierW = w * 0.2;
        const pa = [ua, a], pb = [ub, b], t = (x, y) => [ua + (ub - ua) * x, a + (b - a) * x, y], Sp = H * 0.4; // spring line: photo proportions
        // piers
        const q = (x0, x1, y0, y1, col, front) => { const A = t(x0), Bq = t(x1); upright([A[0], A[1]], [Bq[0], Bq[1]], y0, y1, col, [1, 0, 0]); upright([A[0] - 1, A[1]], [Bq[0] - 1, Bq[1]], y0, y1, STUC2, [-1, 0, 0]); };
        const pw = 0.27;
        q(0, pw, G, G + Sp, STUC); q(1 - pw, 1, G, G + Sp, STUC);
        // the round head: one sloped quad each side per step
        const steps = 5, r = (H - Sp) * 0.47;
        for (let s = 0; s < steps; s++) {
          const th0 = s / steps * 1.5708, th1 = (s + 1) / steps * 1.5708, y0 = G + Sp + r * Math.sin(th0), y1 = G + Sp + r * Math.sin(th1), x0 = pw + (0.5 - pw) * (1 - Math.cos(th0)), x1 = pw + (0.5 - pw) * (1 - Math.cos(th1));
          for (const [ae, be, ai, bi] of [[0, 0, x0, x1], [1, 1, 1 - x0, 1 - x1]]) for (const off of [0, -1]) {
            const pa = t(pw * (ae ? -1 : 1) + ae), pm0 = t(ai), pm1 = t(bi), col = off ? STUC2 : STUC;
            quad(W(pa[0] + off, pa[1], y0), W(pm0[0] + off, pm0[1], y0), W(pm1[0] + off, pm1[1], y1), W(pa[0] + off, pa[1], y1), col, [off ? -1 : 1, 0, 0]);
          }
        }
        q(0, pw, G + Sp, G + Sp + r, STUC); q(1 - pw, 1, G + Sp, G + Sp + r, STUC);
        q(0, 1, G + Sp + r, top - 0.6, STUC);
        q(0, 1, top - 0.6, top, STUC2);
        const A = t(0), Bq = t(1); quad(W(A[0], A[1], top), W(Bq[0], Bq[1], top), W(Bq[0] - 1, Bq[1], top), W(A[0] - 1, A[1], top), STUC2);
      }
    };
    arcade(-35, -18.5, 10.8, 4); arcade(-13.5, 13.5, 8.9, 6); arcade(18.5, 35, 10.8, 4);
    // main scoreboard: on two dark steel posts behind the centre, top at 22.4 (LiDAR); black screen, side panels, red STANFORD / CARDINAL
    const u = -118, B0 = 11.6, B1 = 20.9, hw = 11.2;
    for (const v of [-5.8, 5.8]) box(u - 0.6, v, 0.8, 0.8, G, B0, '#2f3336', '#2f3336');
    box(u, 0, 0.7, hw, B0, B1, '#17181a', '#26282b');
    upright([u + 0.75, -hw + 2.6], [u + 0.75, hw - 2.6], B0 + 0.45, B1 - 0.4, '#0d0e10', [1, 0, 0]);
    upright([u + 0.8, -hw + 0.3], [u + 0.8, -hw + 2.4], B0 + 0.5, B1 - 0.5, '#2c3238', [1, 0, 0]);
    upright([u + 0.8, hw - 2.4], [u + 0.8, hw - 0.3], B0 + 0.5, B1 - 0.5, '#2c3238', [1, 0, 0]);
    box(u, 0, 0.7, 3, B1, 22.4, '#1a1b1d', '#26282b');
    text('STANFORD', [u + 0.85, B1 + 0.2, -7.2], [0, 0, 1], [0, 1, 0], 1.05, '#b52a2a', 10, [1, 0, 0]);
    text('CARDINAL', [u + 0.85, B1 + 0.2, 7.2], [0, 0, 1], [0, 1, 0], 1.05, '#b52a2a', 10, [1, 0, 0]);
    text('S', [u + 0.9, B0 + 2.1, 0], [0, 0, 1], [0, 1, 0], 5.2, '#c42323', 14, [1, 0, 0]);
    // the palms (data has them where they're mapped; the seats_8 and aerial views show them at the arcade ends)
  }

  // ------------------------------------------------------------------ south-east scoreboard, higher, on the same axis
  { const u = 116.8, y0 = 18, y1 = 29.3, hw = 10;
    for (const v of [-6, 6]) box(u + 0.8, v, 0.9, 0.9, heightAt(...P(u + 0.8, v)) - 1, y0, '#2f3336', '#2f3336');
    box(u, -1, 0.8, hw, y0, y1, '#1b1c1e', '#222428');
    upright([u - 0.85, -hw + 1.5], [u - 0.85, hw - 3.5], y0 + 0.6, y1 - 0.8, '#0d0e10', [-1, 0, 0]);
    box(u, -1, 0.7, 4.5, y1, 31.5, '#1b1c1e', '#222428');
    text('STANFORD', [u - 0.9, y1 + 0.3, -1], [0, 0, -1], [0, 1, 0], 1.5, '#b52a2a', 10, [-1, 0, 0]);
    // back of the board: the steel frame that shows over Gate 2 in the photo
    for (let k = 0; k < 5; k++) upright([u + 0.85, -hw - 1], [u + 0.85, hw - 1], y0 + k * 2.6, y0 + k * 2.6 + 0.25, '#58626a', [1, 0, 0]);
  }

  // ------------------------------------------------------------------ rim furniture: flags, S banners and speakers; the light racks
  // Banner poles stand along the back of the top row (seats_8, Hoover view); LiDAR: racks at y 21.
  const CAR = '#8c1515';
  const bannerPole = (u, v, y0, end = false) => {
    const top = y0 + 8.6;
    cyl(u, v, 0.09, y0 - 0.5, top, '#9aa3a8', 4);
    box(u, v, 0.28, 0.4, y0 + 7, y0 + 7.8, '#2d2d2d', '#2d2d2d'); // speaker head
    if (end) { // on the end stands they face along the field
      const nu = Math.sign(u);
      quad(W(u - nu * 0.12, v, y0 + 3.6), W(u - nu * 0.12, v + 1.4, y0 + 3.6), W(u - nu * 0.12, v + 1.4, y0 + 6.2), W(u - nu * 0.12, v, y0 + 6.2), CAR, [-nu, 0, 0]);
      text('S', [u - nu * 0.14, y0 + 4.1, v + 0.74], [0, 0, nu < 0 ? 1 : -1], [0, 1, 0], 1.6, '#f4eee4', 9, [-nu, 0, 0]);
      tria(W(u, v, top), W(u, v + 1, top - 0.25), W(u, v, top - 0.5), '#b52a2a', [-nu, 0, 0]);
      return;
    }
    const nv = Math.sign(v) || 1;
    quad(W(u, v - nv * 0.12, y0 + 3.6), W(u + 1.4, v - nv * 0.12, y0 + 3.6), W(u + 1.4, v - nv * 0.12, y0 + 6.2), W(u, v - nv * 0.12, y0 + 6.2), CAR, [0, 0, -nv]);
    text('S', [u + 0.74, y0 + 4.1, v - nv * 0.14], [nv > 0 ? 1 : -1, 0, 0], [0, 1, 0], 1.6, '#f4eee4', 9, [0, 0, -nv]);
    tria(W(u, v, top), W(u + 1.0, v, top - 0.25), W(u, v, top - 0.5), '#b52a2a', [0, 0, -nv]); // pennant
  };
  for (const v of [86.1, -81]) for (let u = -60; u <= 60; u += 15) { if (v < 0 && u > -30 && u < 28) continue; bannerPole(u + 1, v - Math.sign(v) * 0.3, rimYAt(v > 0 ? 0 : 4, 0.5)); }
  for (const u of [-100, 100]) for (let v = -32; v <= 32; v += 16) bannerPole(u - Math.sign(u) * 0.3, v, rimYAt(u > 0 ? 2 : 6, 0.5), true);
  for (let v = -30; v <= 30; v += 20) if (Math.abs(v) > 12) bannerPole(-108, v + 2, 2.7, true);
  // the light racks: a tall steel mast with a dense rectangular rack of lamps (tan lattice in the photos), head at about y 21-22
  const rack = (u, v, a) => {
    const y1 = 22.4, y0 = 20.3, g = Math.max(heightAt(...P(u, v)) - 1, -3), hw = 2.6, c = Math.cos(a), s = Math.sin(a);
    cyl(u, v, 0.22, g, y0, '#7f8689', 4);
    box(u, v, 0.14, hw, y0, y1, '#3a4043', '#3a4043', a, 'nesw');
    const p = (d, h) => [u + (-s * d - c * 0.2) , v + (c * d - s * 0.2), h];
    for (let r = 0; r < 3; r++) quad(W(p(-hw + 0.1, 0)[0], p(-hw + 0.1, 0)[1], y0 + 0.2 + r * 0.7), W(p(hw - 0.1, 0)[0], p(hw - 0.1, 0)[1], y0 + 0.2 + r * 0.7), W(p(hw - 0.1, 0)[0], p(hw - 0.1, 0)[1], y0 + 0.65 + r * 0.7), W(p(-hw + 0.1, 0)[0], p(-hw + 0.1, 0)[1], y0 + 0.65 + r * 0.7), '#f1ecd9', [-c, 0, -s]);
  };
  for (const u of [-53, -20, 23, 57]) rack(u, 89, 1.5708);
  for (const u of [-58, -42, 41, 56]) rack(u, -84, -1.5708);

  // ------------------------------------------------------------------ the gates on the outer road (Gate 2 photo)
  // Stucco, a taupe band at pier height, deep frieze, cornice; arches with brown-red steel gates over chain link, swung open so you can walk in.
  const gate = (label, a, b, depth = 1.0) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(2, Math.round(L / 5.6)), dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, ox = dz, oz = -dx; // o: away from the stadium
    const out = (a[0] * ox + a[1] * oz > 0) ? 1 : -1, nx = ox * out, nz = oz * out, g = Math.min(heightAt(...P(...a)), heightAt(...P(...b)));
    const STU = '#dcc6a3', BAND = '#b49b78', TOP = '#cdb48d', FR = '#6e2b1e';
    const yS = 3.0, yA = 5.2, yF = 7.2, spr = yS + 0.4; // the gate leaves are 2.3 m, the wall about three times that
    const at = (t, d = 0) => [a[0] + dx * t + nx * d, a[1] + dz * t + nz * d];
    for (let k = 0; k < n; k++) {
      const t0 = L * k / n, t1 = L * (k + 1) / n, w = t1 - t0, p = 0.2;
      for (const d of [0, -depth]) {
        const sf = d === 0 ? [nx, 0, nz] : [-nx, 0, -nz], q = (x0, x1, y0, y1, col = STU) => upright(at(t0 + w * x0, d), at(t0 + w * x1, d), g + y0, g + y1, col, sf);
        q(0, p, -0.5, 0.75, BAND); q(0, p, 0.75, yS - 0.4); q(0, p, yS - 0.4, yS, BAND); q(0, p, yS, yS + 0.4);
        q(1 - p, 1, -0.5, 0.75, BAND); q(1 - p, 1, 0.75, yS - 0.4); q(1 - p, 1, yS - 0.4, yS, BAND); q(1 - p, 1, yS, yS + 0.4);
        const st = 6;
        for (let s = 0; s < st; s++) {
          const th0 = s / st * 1.5708, th1 = (s + 1) / st * 1.5708, y0 = spr + (yA - spr) * Math.sin(th0), y1 = spr + (yA - spr) * Math.sin(th1), x0 = p + (0.5 - p) * (1 - Math.cos(th0)), x1 = p + (0.5 - p) * (1 - Math.cos(th1));
          for (const [pe, ai, bi] of [[p, x0, x1], [1 - p, 1 - x0, 1 - x1]]) {
            const A = at(t0 + w * pe, d), m0 = at(t0 + w * ai, d), m1 = at(t0 + w * bi, d);
            quad(W(...A, g + y0), W(...m0, g + y0), W(...m1, g + y1), W(...A, g + y1), STU, sf);
          }
        }
        q(0, p, spr, yA); q(1 - p, 1, spr, yA);
        q(0, 1, yA, yF - 0.5);
      }
      // the arch soffit, flat, deep in shadow; and the open gate leaves folded against the piers
      upright(at(t0 + w * p, 0), at(t0 + w * p, -depth), g, g + yS + 0.4, TOP, [1, 0, 0]);
      upright(at(t1 - w * p, 0), at(t1 - w * p, -depth), g, g + yS + 0.4, TOP, [-1, 0, 0]);
      for (const [xa, xb] of [[p, p + 0.3], [1 - p - 0.3, 1 - p]]) {
        const A = at(t0 + w * xa, -depth * 0.55), Bq = at(t0 + w * xb, -depth * 0.55);
        upright(A, Bq, g + 2.2, g + 2.35, FR, [nx, 0, nz]); upright(A, Bq, g + 0.05, g + 0.2, FR, [nx, 0, nz]);
        upright(A, [A[0] + dx * 0.14, A[1] + dz * 0.14], g, g + 2.3, FR, [nx, 0, nz]); upright([Bq[0] - dx * 0.14, Bq[1] - dz * 0.14], Bq, g, g + 2.3, FR, [nx, 0, nz]);
      }
    }
    // the frieze and cornice, full length
    upright(at(0, 0.1), at(L, 0.1), g + yF - 0.5, g + yF - 0.25, BAND, [nx, 0, nz]);
    upright(at(0, 0.18), at(L, 0.18), g + yF - 0.25, g + yF, TOP, [nx, 0, nz]);
    const c0 = at(0, 0.18), c1 = at(L, 0.18), c2 = at(L, -depth - 0.18), c3 = at(0, -depth - 0.18);
    quad(W(...c0, g + yF), W(...c1, g + yF), W(...c2, g + yF), W(...c3, g + yF), TOP);
    upright(at(0, 0.18), c3, g + 0.75, g + yF, STU, [-dx, 0, -dz]); upright(c1, c2, g + 0.75, g + yF, STU, [dx, 0, dz]);
    // lettering on the frieze: read from outside (flip the text direction to the viewer's left to right)
    if (label) {
      const c = at(L / 2, 0.14), yL = g + 5.45, ra = [-nz, 0, nx];
      text(label, [c[0], yL, c[1]], ra, [0, 1, 0], 0.95, '#7a1a22', 14, [nx, 0, nz], { weight: 'normal' });
    }
  };
  gate('GATE 2', [-4.8, -137.8], [25.6, -137.8]);
  { // the ticket office behind it: pale walls, grey shingled hip roof (Gate 2 photo, Esri); leaves the left-hand arches open to walk through
    const u0 = 9, u1 = 25.3, v0 = -133.6, v1 = -130.8, g = heightAt(...P(17, -132)), y1 = g + 2.9, y2 = g + 4.9, SH = '#7d8380';
    box((u0 + u1) / 2, (v0 + v1) / 2, (u1 - u0) / 2, (v1 - v0) / 2, g - 0.5, y1, '#e6dcc8', '#d8cfbc', 0, 'nesw');
    const m = (v0 + v1) / 2;
    quad(W(u0 - 0.7, v0 - 0.7, y1), W(u1 + 0.7, v0 - 0.7, y1), W(u1 - 1.6, m, y2), W(u0 + 1.6, m, y2), SH, [0, 1, -1]);
    quad(W(u0 - 0.7, v1 + 0.7, y1), W(u1 + 0.7, v1 + 0.7, y1), W(u1 - 1.6, m, y2), W(u0 + 1.6, m, y2), SH, [0, 1, 1]);
    tria(W(u0 - 0.7, v0 - 0.7, y1), W(u0 - 0.7, v1 + 0.7, y1), W(u0 + 1.6, m, y2), SH, [-1, 1, 0]);
    tria(W(u1 + 0.7, v0 - 0.7, y1), W(u1 + 0.7, v1 + 0.7, y1), W(u1 - 1.6, m, y2), SH, [1, 1, 0]);
  }
  // the other four sit on the mapped footprints; which number each carries isn't known, so they go unlabelled
  gate('', [110.5, -82], [122.5, -72.8]);
  gate('', [-36, 112.5], [-21.8, 113.2]);
  gate('', [-133.5, -60.5], [-125, -68.8]);
  gate('', [-132.5, 60.5], [-125, 68.3]);

  globalThis.stadiumStats = { tris: count };
  return { solids: [] };
}
