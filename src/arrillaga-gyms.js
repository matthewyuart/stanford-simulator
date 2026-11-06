// Called from landmarks-campus.js, which passes its helpers in. Flat colour in the shared chunks: no new draw calls or materials.
// The two Arrillaga recreation buildings are one design: a square hall of buff stucco piers and huge arched windows under a tile
// hip with a flat mechanical well, entered through a wide arch under a small gable with the name cut around it.
//
// AOERC, "Farrillaga" (2013, 285 Santa Teresa). Seen in: rec.stanford.edu facility photo (south front, gable, copper rakes, palms,
// pavers, sign), Stanford Daily 2013 opening photos (entry glazing, "285", lettering; starting blocks and gutter), rec.stanford.edu
// aquatics photos (east wall of 7 tall arches over the deck, retaining wall lettered AVERY RECREATION POOL with lamps, rails and a dark
// fence on top, blue reels, white umbrellas, lifeguard chair, closed green umbrella, bulkhead, lanes across the width, pennants),
// Google interior panorama (climbing wall window: pool, then lawn, then Via Ortega). Plan from Esri z19 and OSM; heights from LiDAR
// (eave 21.7, ridge 26, deck 5.6). No photo found of the north and west walls, the pool's south wall or the pump house (aerial only).
//
// Arrillaga Center for Sports and Recreation (2006, 341 Galvez). Seen in: Mar 2021 photosphere on the lawn (south front: flat-headed end
// bay, two arches, wide entry arch, four date palms, racks, tables, pink concrete with a brick edge), rec.stanford.edu facility photo and
// Commons "Arrillaga Center for Sports and Recreation" (sign, east arches, rail fence). Heights from LiDAR. West and north walls inferred.
const GLYPH = { A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111', F: '111100110100100', G: '011100101101011', I: '111010010010111', L: '100100100100111', M: '101111111101101', N: '110111111111101', O: '010101101101010', P: '110101110100100', R: '110101110101101', S: '011100010001110', T: '111010010010010', U: '101101101101111', V: '101101101101010', Y: '101101010010010', '&': '010101010101011', 2: '110001010100111', 5: '111100110001110', 8: '010101010101010' };

export function arrillagaGyms({ THREE, byId, heightAt, addBuilding, addSeg, frame, begin, put, putAll, triGeo, quadT, box, cyl, local, style, post, solid }) {
  const FRAME = '#12181a', ARCN = 10;

  // Everything for one building's walls, gathered per colour and put once.
  function shellKit(F, C) {
    const K = { wall: [], trim: [], rev: [], glass: [], bars: [], text: [] };
    // A wall a -> b (outside to the left) with openings: { m, w, sill, spring, arch, s } in along-the-wall metres, s the stepped
    // surround. Cells share corners, so no T-junction cracks; every opening in one wall keeps its rows out of other arches' heads.
    K.wallRun = (a, b, y0, y1, holes, bands = []) => {
      const t = [b[0] - a[0], b[1] - a[1]], L = Math.hypot(...t), M = local([a[0], a[1], 0], t), ts = [], rv = [], tr = [], gl = [], br = [];
      const xs = new Set([0, L]), ys = new Set([y0, y1, ...bands]), H = holes.map(h => { const s = h.s ?? 0, R = h.w / 2 + s; return { ...h, s, R, r: h.w / 2, x0: h.m - R, x1: h.m + R, top: h.arch ? h.spring + R : h.spring }; });
      for (const h of H) { xs.add(h.x0); xs.add(h.x1); ys.add(h.sill); ys.add(h.spring); ys.add(h.top); if (h.arch) xs.add(h.m); }
      const X = [...xs].sort((p, q) => p - q), Y = [...ys].sort((p, q) => p - q);
      const arc = (h, R, k) => { const th = k / ARCN * Math.PI; return [h.m + Math.cos(th) * R, h.spring + Math.sin(th) * R, 0]; };
      for (let i = 0; i + 1 < X.length; i++) for (let j = 0; j + 1 < Y.length; j++) {
        const x0 = X[i], x1 = X[i + 1], c0 = Y[j], c1 = Y[j + 1], cx = (x0 + x1) / 2, cy = (c0 + c1) / 2, h = H.find(o => cx > o.x0 && cx < o.x1 && cy > o.sill && cy < o.top);
        if (!h) { ts.push(...quadT([x0, c0, 0], [x1, c0, 0], [x1, c1, 0], [x0, c1, 0])); continue; }
        if (!h.arch || cy < h.spring) continue;
        const right = cx > h.m, Cn = [right ? h.x1 : h.x0, h.top, 0];
        for (let k = right ? 0 : ARCN / 2; k < (right ? ARCN / 2 : ARCN); k++) ts.push([arc(h, h.R, k), Cn, arc(h, h.R, k + 1)]);
      }
      for (const h of H) {
        const prof = R => h.arch ? [[h.m - R, h.sill, 0], ...Array.from({ length: ARCN + 1 }, (_, k) => arc(h, R, ARCN - k)), [h.m + R, h.sill, 0]] : [[h.m - R, h.sill, 0], [h.m - R, h.top, 0], [h.m + R, h.top, 0], [h.m + R, h.sill, 0]];
        const out = prof(h.R), inn = prof(h.r), ds = h.s ? 0.42 : 0, dg = 0.95;
        const wrap = (P, z0, z1, into) => { for (let i = 0; i + 1 < P.length; i++) { const p = P[i], q = P[i + 1]; into.push(...quadT([q[0], q[1], z0], [p[0], p[1], z0], [p[0], p[1], z1], [q[0], q[1], z1])); } };
        if (h.s) { wrap(out, 0, -ds, rv); for (let i = 0; i + 1 < out.length; i++) tr.push(...quadT([inn[i][0], inn[i][1], -ds], [inn[i + 1][0], inn[i + 1][1], -ds], [out[i + 1][0], out[i + 1][1], -ds], [out[i][0], out[i][1], -ds])); }
        wrap(inn, -ds, -dg, rv);
        const c = [h.m, (h.sill + h.spring) / 2, -dg];
        for (let i = 0; i + 1 < inn.length; i++) gl.push([c, [inn[i + 1][0], inn[i + 1][1], -dg], [inn[i][0], inn[i][1], -dg]]);
        gl.push([c, [inn[0][0], inn[0][1], -dg], [inn[inn.length - 1][0], inn[inn.length - 1][1], -dg]]);
        // glazing bars, flat and 11 cm proud of the glass
        const zb = -0.84, bar = (x0, y0, x1, y1, w) => { const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1, nx = -dy / l * w / 2, ny = dx / l * w / 2; br.push(...quadT([x0 - nx, y0 - ny, zb], [x1 - nx, y1 - ny, zb], [x1 + nx, y1 + ny, zb], [x0 + nx, y0 + ny, zb])); };
        const cols = h.door ? 6 : 4;
        for (let i = 1; i < cols; i++) { const x = h.m - h.r + i * h.w / cols; bar(x, h.sill, x, h.spring, 0.1); }
        const dy = h.door ? 3.15 : 2.05; for (let y = h.sill + dy; y < h.spring - 0.3; y += h.door ? 99 : dy) bar(h.m - h.r, y, h.m + h.r, y, 0.1);
        bar(h.m - h.r, h.spring, h.m + h.r, h.spring, 0.14);
        bar(h.m - h.r, h.sill + 0.06, h.m + h.r, h.sill + 0.06, 0.12);
        if (h.arch) {
          const r0 = h.r * 0.34, r1 = h.r * 0.72, ap = (R, a) => [h.m + Math.cos(a) * R, h.spring + Math.sin(a) * R];
          for (const R of [r0, r1]) for (let k = 0; k < 6; k++) bar(...ap(R, k / 6 * Math.PI), ...ap(R, (k + 1) / 6 * Math.PI), 0.09);
          for (const a of [Math.PI / 6, Math.PI / 3, Math.PI / 2, Math.PI * 2 / 3, Math.PI * 5 / 6]) bar(...ap(r0, a), ...ap(h.r, a), 0.09);
        }
      }
      for (const [list, src] of [[K.wall, ts], [K.rev, rv], [K.trim, tr], [K.glass, gl], [K.bars, br]]) if (src.length) list.push(triGeo(src).applyMatrix4(M));
      const A = F.P(...a), Bp = F.P(...b); addSeg(A[0], A[1], Bp[0], Bp[1]);
      return M;
    };
    // Letters in dark tone on a surface: straight, or on a curve round (cx, cy) radius R. Flat, 10 cm proud (z).
    K.words = (M, s, cx, cy, R, px, z, into, curve = true) => {
      const ts = [], W2 = s.length * px * 4 - px;
      [...s].forEach((ch, i) => { const m = GLYPH[ch]; if (!m) return; for (let r = 0; r < 5; r++) for (let k = 0; k < 3; k++) if (m[r * 3 + k] === '1') {
        const a0 = -W2 / 2 + i * px * 4 + k * px, b1 = 2.5 * px - r * px, pt = (a, b) => curve ? [cx + (R + b) * Math.sin(a / R), cy + (R + b) * Math.cos(a / R), z] : [cx + a, cy + b, z];
        ts.push(...quadT(pt(a0, b1 - px), pt(a0 + px, b1 - px), pt(a0 + px, b1), pt(a0, b1)));
      } });
      if (ts.length) into.push(triGeo(ts).applyMatrix4(M));
    };
    K.flush = () => {
      const { low, high, band } = C.wall;
      putAll(F, K.wall, band != null ? [low, high, band - 0.03, band + 0.03] : [low, high, 0, C.EAVE]);
      putAll(F, K.rev, C.reveal); putAll(F, K.trim, C.surround);
      putAll(F, K.glass, [C.glassLo, C.glassHi, C.glassY0, C.glassY1]); putAll(F, K.bars, FRAME);
      if (K.text.length) putAll(F, K.text, C.letters);
    };
    return K;
  }

  // Cornice, fascia, tile hip, the flat white well with its plant, and the small gable over the entry.
  function roof(F, { U, V, EAVE, RISE, INSET, C, bump, hw, gableRise }) {
    const ts = [], u = U + 1.3, v = V + 1.3, iu = U - INSET, iv = V - INSET, y = EAVE, yt = EAVE + RISE;
    const ring = [[-u, y, -v], [u, y, -v], [u, y, v], [-u, y, v]], inn = [[-iu, yt, -iv], [iu, yt, -iv], [iu, yt, iv], [-iu, yt, iv]];
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; ts.push(...quadT(ring[i], ring[j], inn[j], inn[i])); }
    put(F, triGeo(ts, 1), [C.tileLo, C.tileHi, EAVE, EAVE + RISE]);
    const Vb = V + bump, ap = EAVE + gableRise, e = 0.95, side = s => quadT([s * (hw + e), EAVE - 0.12, Vb + 0.75], [0, ap, Vb + 0.75], [0, ap, V - 8], [s * (hw + e), EAVE - 0.12, V - 8]);
    put(F, triGeo([...side(-1), ...side(1)], 1), [C.tileLo, C.tileHi, EAVE, EAVE + RISE]);
    put(F, triGeo([[[-hw, EAVE - 0.05, Vb], [hw, EAVE - 0.05, Vb], [0, ap - 0.2, Vb]]]), C.wall.high);
    // stepped rakes: the photos' three-layered metal bands, dark and copper
    const dark = [], copper = [], rake = (s, off0, off1, z, into) => { const L = hw + e, k = (ap - EAVE) / L, y0 = EAVE - 0.12; into.push(...(s > 0 ? quadT([0, ap - off1, z], [L, y0 - off1, z], [L, y0 - off0, z], [0, ap - off0, z]) : quadT([-L, y0 - off1, z], [0, ap - off1, z], [0, ap - off0, z], [-L, y0 - off0, z]))); return k; };
    for (const s of [-1, 1]) { rake(s, 0.12, 0.3, Vb + 0.55, copper); rake(s, 0.0, 0.14, Vb + 0.8, dark); rake(s, 0.3, 0.5, Vb + 0.34, dark); rake(s, 0.5, 0.62, Vb + 0.2, copper); }
    put(F, triGeo(dark), C.fascia); put(F, triGeo(copper), C.copper);
    // cornice and eave: a flat slab under the hip, so the soffit reads as the deep dark line in every photo
    putAll(F, [box(-U - 0.45, U + 0.45, EAVE - 0.95, EAVE - 0.3, -V - 0.45, V + 0.45)], C.trimBand);
    putAll(F, [box(-u, u, EAVE - 0.3, EAVE - 0.02, -v, v)], C.fascia);
    // the well
    const yw = yt - 1.1, wel = [];
    wel.push(...quadT([-iu, yw, -iv], [-iu, yt, -iv], [iu, yt, -iv], [iu, yw, -iv]), ...quadT([iu, yw, iv], [iu, yt, iv], [-iu, yt, iv], [-iu, yw, iv]), ...quadT([-iu, yw, iv], [-iu, yt, iv], [-iu, yt, -iv], [-iu, yw, -iv]), ...quadT([iu, yw, -iv], [iu, yt, -iv], [iu, yt, iv], [iu, yw, iv]));
    put(F, triGeo(wel), '#9c958a');
    put(F, box(-iu, iu, yw - 0.2, yw, -iv, iv), '#e6e3dc');
    const plant = [[-9, -2, 2.4, 5, 4, 1.6], [-1, 8, -10, -4, 1.8, 0], [0, 6, 2, 9, 2.6, 0], [-12, -6, -11, -6, 1.4, 0], [-6, 3, 10, 13, 1.6, 0]].map(([a, b, c, d, h]) => box(a, b, yw, yw + h, c, d));
    putAll(F, plant, '#a7aaa9');
  }

  // A dark steel fence along a -> b at height y: posts, top and mid rails.
  function fence(gs, a, b, y, h = 1.7, step = 3) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / step)), along = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]);
    for (let i = 0; i <= n; i++) { const u = a[0] + (b[0] - a[0]) * i / n, v = a[1] + (b[1] - a[1]) * i / n; gs.push(box(u - 0.05, u + 0.05, y, y + h, v - 0.05, v + 0.05)); }
    for (const yy of [y + h - 0.05, y + 0.12, y + h * 0.55]) gs.push(along ? box(Math.min(a[0], b[0]), Math.max(a[0], b[0]), yy - 0.03, yy + 0.03, a[1] - 0.025, a[1] + 0.025) : box(a[0] - 0.025, a[0] + 0.025, yy - 0.03, yy + 0.03, Math.min(a[1], b[1]), Math.max(a[1], b[1])));
  }

  // ================================================================== AOERC ("Farrillaga") and the Avery Recreation Pool
  function aoerc() {
    const b = byId.get('w255490604'); if (!b) return;
    begin('aoerc');
    const F = frame(-645.85, 72.3, 14.4, b.g), Y = w => w - F.g; // Y: world height to frame height. Deck 5.6, plaza 10.2 (LiDAR)
    const U = 31.5, V = 31.15, EAVE = Y(21.66), RISE = 4.3, bump = 1.4, hw = 8;
    const C = { EAVE, wall: { low: '#c7bfb0', high: '#dfcfb4', band: Y(12.4) }, reveal: '#c2ae90', surround: '#d6c4a6', trimBand: '#e8dcc4', letters: '#7c6a50', fascia: '#5c3029', copper: '#a0583f', tileLo: '#a9513a', tileHi: '#bf6a4a', glassLo: '#16242a', glassHi: '#35606e', glassY0: 0, glassY1: 13 };
    const K = shellKit(F, C);
    addBuilding([F.R(-U + 1.2, U - 1.2, -V + 1.2, V - 1.2)], EAVE - 1 - Y(5.4), style({ wall: '#2b3338', roof: C.tileLo, win: { type: 'none' }, floorH: 5, ground: 'same' }), { ground: F.g + Y(5.4), roof: 'none' });
    const y1 = EAVE - 0.05, topR = 2.6, spring = Y(18.2) - topR, sp7 = (2 * V - 2) / 7;
    // east, over the deck: seven tall arches from the deck up (aquatics photos)
    K.wallRun([U, V], [U, -V], Y(5.4), y1, Array.from({ length: 7 }, (_, i) => ({ m: 1 + (i + 0.5) * sp7, w: 5.2, s: 0.55, sill: Y(5.75), spring, arch: true })), [C.wall.band]);
    // north and west: same bays, standing on the pad (aerial and OSM only)
    const spW = (2 * U - 2) / 7;
    K.wallRun([U, -V], [-U, -V], -0.6, y1, Array.from({ length: 7 }, (_, i) => ({ m: 1 + (i + 0.5) * spW, w: 5.2, s: 0.55, sill: 0.3, spring, arch: true })), [C.wall.band]);
    K.wallRun([-U, -V], [-U, V], -0.6, y1, Array.from({ length: 7 }, (_, i) => ({ m: 1 + (i + 0.5) * sp7, w: 5.2, s: 0.55, sill: 0.3, spring, arch: true })), [C.wall.band]);
    // south front: three bays either side of the entry (bay count from the facility photo and the aerial's palm spacing)
    const sill = Y(10.25), Ls = U - hw, sb = (Ls - 1.4) / 3, side = i => ({ m: 0.7 + (i + 0.5) * sb, w: 4.6, s: 0.55, sill, spring, arch: true });
    K.wallRun([-U, V], [-hw, V], -0.6, y1, [0, 1, 2].map(side), [C.wall.band]);
    K.wallRun([hw, V], [U, V], -0.6, y1, [0, 1, 2].map(side), [C.wall.band]);
    K.wallRun([-hw, V], [-hw, V + bump], -0.6, y1, [], [C.wall.band]);
    K.wallRun([hw, V + bump], [hw, V], -0.6, y1, [], [C.wall.band]);
    const eR = 5.7, eSpring = sill + 3.9, eM = K.wallRun([-hw, V + bump], [hw, V + bump], -0.6, y1, [{ m: hw, w: eR * 2, s: 1.0, sill, spring: eSpring, arch: true, door: true }], [C.wall.band]);
    // pilasters between the bays (slightly proud; the photos' vertical joints) on the two walls people see
    const pil = [];
    for (let i = 0; i <= 7; i++) { const v = -V + 1 + i * sp7; pil.push(box(U - 0.3, U + 0.14, Y(5.4), EAVE - 0.95, v - 0.62, v + 0.62)); }
    for (const s of [-1, 1]) for (let i = 0; i <= 3; i++) { const u = s * (hw + 0.7 + i * sb) ; pil.push(box(u - 0.62, u + 0.62, -0.6, EAVE - 0.95, V - 0.3, V + 0.14)); }
    putAll(F, pil, ['#c7bfb0', '#e3d3b8', C.wall.band - 0.03, C.wall.band + 0.03]);
    // the name around the arch, and the door number
    K.words(eM, 'OUTDOOR EDUCATION & RECREATION CENTER', hw, eSpring, eR + 1.0 + 0.72, 0.085, 0.1, K.text);
    K.words(eM, '285', hw, sill + 3.55, 0, 0.055, -0.72, K.text, false);
    K.flush();
    // glass doors under the transom of the entry
    const fr = [], doorV = V + bump - 0.72;
    for (const u of [-4.3, -2.4, 2.4, 4.3, -0.75, 0.75]) fr.push(box(u - 0.04, u + 0.04, sill, sill + 3.1, doorV - 0.04, doorV + 0.04));
    putAll(F, fr, FRAME);
    roof(F, { U, V, EAVE, RISE, INSET: 9, C, bump, hw, gableRise: 3.4 });

    // ---- the pool yard. The terrain is graded to the deck and painted in stanford.js (AOERC_DECK); u 36.5-60, v -25.5..26 is water.
    begin('aoercPool');
    const yd = Y(5.6), PU0 = 36.5, PU1 = 60, PV0 = -25.5, PV1 = 26, yw = yd + 0.12, cop = '#ece9e0';
    const lanes = 20, lw = (PV1 - PV0) / lanes;
    // the water is a patchwork of near-identical blues, so no streak stacks on it (separateCoplanar buries anything closer than 8 cm)
    const blue = [[], [], []];
    for (let i = 0; i < lanes; i++) for (let k = 0; k < 6; k++) { const a0 = PU0 + k * (PU1 - PU0) / 6, a1 = a0 + (PU1 - PU0) / 6, v0 = PV0 + i * lw, h = (i * 0.618 + k * 0.37) % 1; blue[h < 0.55 ? 0 : h < 0.85 ? 1 : 2].push(...quadT([a0, yw, v0 + lw], [a1, yw, v0 + lw], [a1, yw, v0], [a0, yw, v0])); }
    put(F, triGeo(blue[0], 1), '#3cb4d2'); put(F, triGeo(blue[1], 1), '#47bdd9'); put(F, triGeo(blue[2], 1), '#58c8df');
    // lane stripes and ropes across the width (short-course yards: the photos' ropes run east-west), red and white with black middles.
    // Stripes run down the lane centres, ropes along the lane edges, so they share one plane without overlapping.
    const stripe = [], red = [], white = [], black = [], yl = yw + 0.12;
    const rope = (u0r, u1r, v, into, w = 0.11) => into.push(...quadT([u0r, yl, v + w / 2], [u1r, yl, v + w / 2], [u1r, yl, v - w / 2], [u0r, yl, v - w / 2]));
    for (let i = 0; i < lanes; i++) {
      const vc = PV0 + (i + 0.5) * lw, vr = PV0 + (i + 1) * lw;
      stripe.push(...quadT([PU0 + 1.6, yl, vc + 0.16], [PU1 - 1.6, yl, vc + 0.16], [PU1 - 1.6, yl, vc - 0.16], [PU0 + 1.6, yl, vc - 0.16]));
      if (i === lanes - 1 || i === 9) continue; // none at the far wall or under the bulkhead
      rope(PU0 + 8, PU1 - 8, vr, black);
      for (const [a, z] of [[PU0, PU0 + 8], [PU1 - 8, PU1]]) for (let u = a, n = 0; u < z - 0.01; u += 0.8, n++) rope(u, Math.min(z, u + 0.8), vr, n % 2 ? red : white);
    }
    for (const [g, c] of [[stripe, '#2279a8'], [black, '#20242a'], [white, '#f0ece2'], [red, '#b32a30']]) put(F, triGeo(g, 1), c);
    // rim: gutter grate, tan tile line, cream coping
    const rim = (d0, d1, y, col) => { const P = quadT; put(F, triGeo([...P([PU0 - d1, y, PV1 + d1], [PU1 + d1, y, PV1 + d1], [PU1 + d0, y, PV1 + d0], [PU0 - d0, y, PV1 + d0]), ...P([PU0 - d0, y, PV0 - d0], [PU1 + d0, y, PV0 - d0], [PU1 + d1, y, PV0 - d1], [PU0 - d1, y, PV0 - d1]), ...P([PU0 - d1, y, PV0 - d1], [PU0 - d1, y, PV1 + d1], [PU0 - d0, y, PV1 + d0], [PU0 - d0, y, PV0 - d0]), ...P([PU1 + d0, y, PV0 - d0], [PU1 + d0, y, PV1 + d0], [PU1 + d1, y, PV1 + d1], [PU1 + d1, y, PV0 - d1])], 1), col); };
    rim(0, 0.42, yl, '#f4f2ea'); rim(0.42, 0.62, yl, '#8f4a3a'); rim(0.62, 1.1, yl, cop);
    // the white bulkhead across the pool, with its dark slots (aq1) and its staff rail
    const vb = 0.2, bh = [box(PU0, PU1, yd, yw + 0.34, vb - 0.65, vb + 0.65)], slots = [];
    for (let u = PU0 + 1.2; u < PU1 - 1; u += 3.2) slots.push(box(u, u + 2, yl + 0.02, yw + 0.3, vb + 0.5, vb + 0.75));
    putAll(F, bh, '#eeece4'); putAll(F, slots, '#5c6b6e');
    // starting blocks along the west deck (Daily photo, aq4): a white step on a steel leg; ladders; lifeguard chairs; green umbrella; pennants
    const steel = [], blocks = [], ladder = (u, v, s) => { for (const dv of [-0.3, 0.3]) steel.push(box(u, u + s * 0.5, yw + 0.82, yw + 0.87, v + dv - 0.025, v + dv + 0.025), box(u + s * 0.5 - 0.025, u + s * 0.5 + 0.025, yw + 0.05, yw + 0.87, v + dv - 0.025, v + dv + 0.025), box(u - 0.025, u + 0.025, yw - 0.1, yw + 0.87, v + dv - 0.025, v + dv + 0.025)); };
    for (let i = 1; i < 10; i++) { const v = PV0 + i * 2.65 - 1; steel.push(box(PU0 - 1.15, PU0 - 1.05, yd, yd + 0.72, v - 0.3, v - 0.25), box(PU0 - 1.15, PU0 - 1.05, yd, yd + 0.72, v + 0.25, v + 0.3)); blocks.push(box(PU0 - 1.42, PU0 - 0.72, yd + 0.72, yd + 0.8, v - 0.34, v + 0.34)); }
    ladder(PU1 + 0.9, PV0 + 3, -1); ladder(PU1 + 0.9, 8, -1); ladder(PU0 - 0.9, PV1 - 3, 1); ladder(PU0 - 0.9, 3, 1);
    const chair = (u, v) => { for (const [du, dv] of [[-0.5, -0.45], [0.5, -0.45], [-0.5, 0.45], [0.5, 0.45]]) steel.push(box(u + du - 0.03, u + du + 0.03, yd, yd + 2, v + dv - 0.03, v + dv + 0.03)); steel.push(box(u - 0.55, u + 0.55, yd + 1.98, yd + 2.06, v - 0.5, v + 0.5), box(u - 0.3, u + 0.3, yd + 2.45, yd + 2.5, v + 0.25, v + 0.3), box(u - 0.3, u + 0.3, yd + 0.7, yd + 0.76, v - 0.72, v - 0.55), box(u - 0.3, u + 0.3, yd + 1.3, yd + 1.36, v - 0.6, v - 0.45)); };
    chair(PU1 + 2.2, -10); chair(PU1 + 2.2, 14);
    steel.push(cyl(PU1 + 2.9, -12.2, 0.03, 0.03, yd, yd + 3, 5));
    const greenU = [new THREE.ConeGeometry(0.42, 2.1, 7).translate(PU1 + 2.9, yd + 2.35, -12.2)];
    putAll(F, greenU, ['#1d5c42', '#2b7a58', yd + 1, yd + 3.4]);
    // pennant strings at both ends of the lanes, salmon and white
    const pw = [], ps = [], post2 = [];
    for (const v of [PV0 + 4.5, PV1 - 4.5]) {
      post2.push(cyl(PU0 - 1.6, v, 0.03, 0.03, yd, yd + 3, 5), cyl(PU1 + 1.6, v, 0.03, 0.03, yd, yd + 3, 5), box(PU0 - 1.6, PU1 + 1.6, yd + 2.96, yd + 3, v - 0.015, v + 0.015));
      for (let u = PU0 - 1.2, k = 0; u < PU1 + 1.2; u += 0.62, k++) (k % 2 ? ps : pw).push([[u - 0.22, yd + 2.96, v], [u + 0.22, yd + 2.96, v], [u, yd + 2.48, v]], [[u + 0.22, yd + 2.96, v], [u - 0.22, yd + 2.96, v], [u, yd + 2.48, v]]);
    }
    put(F, triGeo(pw), '#f4f0e6'); put(F, triGeo(ps), '#e4806a'); putAll(F, post2, '#9aa0a2');
    putAll(F, steel, '#c3c8ca'); putAll(F, blocks, '#efece2');
    // retaining walls: north is lettered AVERY RECREATION POOL with wall lamps and a dark fence; the south wall (aerial, LiDAR only) matches.
    const N = -31.2, S = 30.6, wallN = Y(8.95), wallS = Y(10.05), walls = [box(U, 68, yd, wallN, N - 0.4, N), box(U, 64.6, yd, wallS, S, S + 0.4), box(64.2, 64.6, yd, wallS, 28.8, S)];
    putAll(F, walls, ['#b9ae9d', '#d4c7b2', yd, wallS]);
    const tops = [box(U, 68, wallN - 0.55, wallN - 0.45, N - 3, N - 0.4), box(U, 64.6, wallS - 0.42, wallS - 0.32, S + 0.4, S + 3.2)];
    putAll(F, tops, '#bdb5a5');
    const steelF = [], piers = [], teal = [], lamps = [];
    fence(steelF, [47, N - 0.2], [68, N - 0.2], wallN, 1.5, 3);
    fence(steelF, [U, S + 0.2], [64, S + 0.2], wallS, 1.5, 3);
    for (const u of [32.2, 37, 41.8, 46.6]) piers.push(box(u - 0.45, u + 0.45, wallN, wallN + 1.2, N - 0.45, N + 0.05));
    for (const [a, z] of [[32.65, 36.55], [37.45, 41.35], [42.25, 46.15]]) for (const y of [0.25, 0.55, 0.85]) teal.push(box(a, z, wallN + y, wallN + y + 0.07, N - 0.22, N - 0.16));
    for (const u of [36, 44, 52, 60, 66]) lamps.push(new THREE.SphereGeometry(0.16, 8, 6).translate(u, yd + 2.25, N + 0.1));
    for (const u of [42, 53]) lamps.push(new THREE.SphereGeometry(0.16, 8, 6).translate(u, yd + 2.4, S - 0.05));
    putAll(F, steelF, '#3a2c26'); putAll(F, piers, '#d8ccb6'); putAll(F, teal, '#47665e'); putAll(F, lamps, '#efe4c6');
    // lettering, the pace clock, three blue reels on the north deck, white umbrellas and lounge chairs on the west deck
    const wTxt = [], wall0 = local([68, N, yd], [-1, 0]);
    K.words(wall0, 'AVERY', 24.5, 2.05, 0, 0.09, 0.1, wTxt, false);
    K.words(wall0, 'RECREATION POOL', 24.5, 1.5, 0, 0.09, 0.1, wTxt, false);
    putAll(F, wTxt, '#8a8071');
    put(F, box(47.6, 48.9, yd + 1.9, yd + 2.35, N - 0.02, N + 0.09), '#1b1a1a'); put(F, box(47.7, 48.8, yd + 1.97, yd + 2.28, N + 0.09, N + 0.1), '#c43a30');
    const reel = [], reelEnd = [];
    for (const u of [41, 47.5, 54]) { reel.push(new THREE.CylinderGeometry(0.55, 0.55, 5.6, 8).rotateZ(Math.PI / 2).translate(u, yd + 0.75, N + 1.55)); reelEnd.push(box(u - 2.9, u - 2.8, yd, yd + 1.1, N + 1.3, N + 1.8), box(u + 2.8, u + 2.9, yd, yd + 1.1, N + 1.3, N + 1.8)); }
    putAll(F, reel, ['#1f5fb0', '#3684d8', yd + 0.2, yd + 1.3]); putAll(F, reelEnd, '#8f969a');
    const parasol = [], stem = [], lounge = [], cu = U + 2.4;
    for (const v of [-27.5, -22, -16]) { parasol.push(new THREE.ConeGeometry(1.7, 0.55, 8).translate(cu, yd + 2.55, v)); stem.push(cyl(cu, v, 0.03, 0.03, yd, yd + 2.4, 5)); }
    for (const v of [-25, -19.5, -13.5, -9.5, 5, 9, 14]) lounge.push(box(cu - 0.9, cu + 0.9, yd + 0.3, yd + 0.38, v - 0.32, v + 0.32));
    putAll(F, parasol, '#efe7d6'); putAll(F, stem, '#b8b5ac'); putAll(F, lounge, '#f2efe6');
    // pump house at the pool's south-east corner (Esri: a grey roof, u 64.4-77.5, v 19.5-28.8; height and walls inferred)
    const pg = heightAt(...F.P(71, 24)) - F.g - 0.4;
    putAll(F, [box(64.4, 77.5, pg, pg + 3.6, 19.5, 28.8)], '#cbbfa8');
    putAll(F, [box(64, 77.9, pg + 3.6, pg + 3.85, 19.1, 29.2)], '#696c6e');
    solid(F, 64.4, 77.5, 19.5, 28.8);
    // collision: the walls, and the fence along the top from the south so you don't drop in by accident
    for (const [a, z, v] of [[U, 68, N], [U, 64.6, S]]) { const A = F.P(a, v), B2 = F.P(z, v); addSeg(A[0], A[1], B2[0], B2[1]); }
    // the stone sign on the south lawn (facility photo; exact spot is by eye) and the stamped-paver walk is painted, not modelled
    const SF = frame(...F.P(17, 44), 6, heightAt(...F.P(17, 44)) - 0.05);
    putAll(SF, [box(-4, 4, 0, 1.1, -0.22, 0.22), box(-4.5, -3.9, 0, 1.25, -0.32, 0.32), box(3.9, 4.5, 0, 1.25, -0.32, 0.32)], '#bdb09a');
    const sign = [], sM = local([0, 0.22, 0], [1, 0]);
    K.words(sM, 'ARRILLAGA OUTDOOR EDUCATION', 0, 0.78, 0, 0.042, 0.1, sign, false);
    K.words(sM, 'AND RECREATION CENTER', 0, 0.42, 0, 0.042, 0.1, sign, false);
    putAll(SF, sign, '#403629');
    post(SF, -4.2, 0, 0.4); post(SF, 4.2, 0, 0.4); post(SF, 0, 0, 0.4);
  }

  // ================================================================== Arrillaga Center for Sports and Recreation
  function acsr() {
    const b = byId.get('w232805668'); if (!b) return;
    begin('acsr');
    const F = frame(566, -285.3, 14.86, b.g), U = 30.2, V = 30, EAVE = 11.6, RISE = 4.3, bump = 1, hw = 8, sill = 0.68;
    const C = { EAVE, wall: { low: '#dcc29f', high: '#ecd5b4' }, reveal: '#cdb18c', surround: '#e4cba8', trimBand: '#f1e0c4', letters: '#8a7050', fascia: '#5b4136', copper: '#8f5a44', tileLo: '#a9543b', tileHi: '#c06b4c', glassLo: '#14282c', glassHi: '#2f5f68', glassY0: 0, glassY1: 9 };
    const K = shellKit(F, C), y1 = EAVE - 0.05, spring = 6.3, rr = 2.3;
    addBuilding([F.R(-U + 1.2, U - 1.2, -V + 1.2, V - 1.2)], EAVE - 1, style({ wall: '#2b3338', roof: C.tileLo, win: { type: 'none' }, floorH: 5, ground: 'same' }), { ground: F.g, roof: 'none' });
    const arch = m => ({ m, w: rr * 2, s: 0.5, sill, spring, arch: true }), flat = m => ({ m, w: 3.2, sill, spring, arch: false, s: 0 });
    const even = (n, L) => { const sp = (L - 2) / n; return Array.from({ length: n }, (_, i) => arch(1 + (i + 0.5) * sp)); };
    // south front, photosphere on the lawn: flat-headed end bay, two arches, the entry, two arches, end bay
    const Ls = U - hw;
    K.wallRun([-U, V], [-hw, V], -0.5, y1, [flat(3.1), arch(9.6), arch(16.9)]);
    K.wallRun([hw, V], [U, V], -0.5, y1, [arch(Ls - 16.9), arch(Ls - 9.6), flat(Ls - 3.1)]);
    K.wallRun([-hw, V], [-hw, V + bump], -0.5, y1, []);
    K.wallRun([hw, V + bump], [hw, V], -0.5, y1, []);
    const eR = 6, eSpring = sill + 3.2, eM = K.wallRun([-hw, V + bump], [hw, V + bump], -0.5, y1, [{ m: hw, w: eR * 2, s: 0.9, sill, spring: eSpring, arch: true, door: true }]);
    // east (rec.stanford.edu and Commons photos), north and west (inferred from the aerial, same bays)
    K.wallRun([U, V], [U, -V], -0.5, y1, even(7, 2 * V));
    K.wallRun([U, -V], [-U, -V], -0.5, y1, even(7, 2 * U));
    K.wallRun([-U, -V], [-U, V], -0.5, y1, even(7, 2 * V));
    const pil = [];
    for (const u of [-U + 6.3, -U + 13.25, -U + 20.9, U - 6.3, U - 13.25, U - 20.9]) pil.push(box(u - 0.55, u + 0.55, -0.5, EAVE - 0.95, V - 0.3, V + 0.12));
    const spE = (2 * V - 2) / 7; for (let i = 0; i <= 7; i++) { const v = -V + 1 + i * spE; pil.push(box(U - 0.3, U + 0.12, -0.5, EAVE - 0.95, v - 0.55, v + 0.55)); }
    putAll(F, pil, [C.wall.low, C.wall.high, 0, EAVE]);
    // the name around the arch (SV: "ARR..." on the left spring) and the bronze door frames
    K.words(eM, 'ARRILLAGA CENTER FOR SPORTS & RECREATION', hw, eSpring, eR + 0.9 + 0.66, 0.072, 0.1, K.text);
    K.flush();
    const fr = [], doorV = V + bump - 0.8;
    for (const u of [-4.2, -2.3, 2.3, 4.2, -0.65, 0.65]) fr.push(box(u - 0.04, u + 0.04, sill, sill + 3.1, doorV - 0.04, doorV + 0.04));
    putAll(F, fr, FRAME);
    roof(F, { U, V, EAVE, RISE, INSET: 8.6, C, bump, hw, gableRise: 2.6 });
    // ---- plaza furniture: terracotta planters flanking the entry, picnic tables east of the racks (photosphere), rail fence of the
    // east yard and the stone sign (Commons photo; its spot is by eye)
    begin('acsrSite');
    const yp = sill - 0.05, pots = [], wood = [];
    for (const u of [-9, 9, 21, -24]) pots.push(cyl(u, V + 1.8, 0.32, 0.42, yp, yp + 0.8, 8));
    for (const [u, v] of [[-29, 34], [-24.5, 37], [-28, 38.5], [-33, 37.5]]) {
      wood.push(box(u - 1.1, u + 1.1, yp + 0.72, yp + 0.78, v - 0.42, v + 0.42), box(u - 1.1, u + 1.1, yp + 0.42, yp + 0.47, v - 0.82, v - 0.56), box(u - 1.1, u + 1.1, yp + 0.42, yp + 0.47, v + 0.56, v + 0.82), box(u - 0.72, u - 0.6, yp, yp + 0.72, v - 0.7, v + 0.7), box(u + 0.6, u + 0.72, yp, yp + 0.72, v - 0.7, v + 0.7));
    }
    putAll(F, pots, '#b0694a'); putAll(F, wood, '#9d7a5a');
    const fp = [], fr2 = [];
    for (const u of [U + 1, U + 5, U + 9, U + 13]) fp.push(box(u - 0.2, u + 0.2, -0.3, 1.45, 27.2, 27.6));
    for (const [a, c] of [[U + 1.2, U + 4.8], [U + 5.2, U + 8.8], [U + 9.2, U + 12.8]]) for (const y of [0.35, 0.7, 1.05]) fr2.push(box(a, c, y, y + 0.07, 27.37, 27.43));
    putAll(F, fp, '#d6c29f'); putAll(F, fr2, '#3b5a58');
    const SF = frame(...F.P(36, 39), 4, heightAt(...F.P(36, 39)) - 0.05);
    putAll(SF, [box(-3.3, 3.3, 0, 0.95, -0.2, 0.2), box(-3.7, -3.2, 0, 1.15, -0.3, 0.3), box(3.2, 3.7, 0, 1.15, -0.3, 0.3)], '#bdb09a');
    const sign = [], sM = local([0, 0.2, 0], [1, 0]);
    K.words(sM, 'ARRILLAGA CENTER', 0, 0.62, 0, 0.056, 0.1, sign, false);
    K.words(sM, 'SPORTS & RECREATION', 0, 0.26, 0, 0.038, 0.1, sign, false);
    putAll(SF, sign, '#3a3026');
    post(SF, -3.4, 0, 0.4); post(SF, 3.4, 0, 0.4); post(SF, 0, 0, 0.4);
  }

  aoerc(); acsr();
}
