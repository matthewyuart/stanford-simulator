// Parametric fountains: every fountain on the map is one preset in fountain-presets.js, built here. landmarks-campus.js
// pushes the parts into the shared building chunks (flat vertex colour, no new draw calls or materials); fountainlab.html
// shows them all side by side with sliders. Parts are in a local frame: u (x) along the preset's rot, y up from the
// lowest ground under the rim, v (z) across.
//
// A preset: { label, on, x, z, rot, basin, tiers[], spout, hub, jet, ring, plaza, seats, claw, col }. Any block can be
// zeroed (r / h / n = 0) to drop it. basin.wade: how deep you stand in it (default: down to just over the paving, 0.15-0.4 m).

const D2R = Math.PI / 180;
// the Claw's bronze blades: [start angle, height, reach, width] (Aristides Demetrios, 1964)
const CLAW = [[0.0, 4.9, 1.1, 1.0], [0.9, 3.4, 2.1, 0.8], [1.8, 2.7, 2.4, 0.7], [2.6, 3.9, 1.8, 0.9], [3.5, 2.5, 2.3, 0.65], [4.3, 3.1, 2.2, 0.75], [5.2, 3.6, 1.9, 0.85]];
// ---- Water. Nothing wet is modelled here: the surfaces, jets and falling water are drawn by water.js, from what
// this file describes (in the preset's own frame; landmarks-campus.js and the lab place them):
//   water: [{ shape, r, n, a0 | hu, hv, y, depth, floor, island, decor }]   a surface, `depth` over the floor built below it
//   jets:  [{ p, v, w, land, grow, breakup, ring }]                         a stream leaving p at v (m/s), falling to `land`
// Jets are real ballistics: one that should rise h leaves at sqrt(2 g h).
const hash2 = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const lighten = (THREE, hex, to, t) => '#' + new THREE.Color(hex).lerp(new THREE.Color(to), t).getHexString();

// drop: how far the basin walls run below y = 0, down to the lowest ground under the rim on a slope
export function fountainParts(THREE, P, drop = 0.2) {
  const V3 = THREE.Vector3, parts = [], C = P.col;
  const add = (gs, col) => { gs = gs.filter(Boolean); if (gs.length) parts.push([gs, col]); };
  const cyl = (r0, r1, y0, y1, seg, open = false) => new THREE.CylinderGeometry(r1, r0, y1 - y0, seg, 1, open).translate(0, (y0 + y1) / 2, 0);
  // flat discs and rings on the cylinders' vertex angles (x = r sin a, z = r cos a), facing up
  const ringGeo = (r0, r1, y, seg, a0 = 0, s0 = 1, s1 = 1) => { // s0, s1: stretch of each edge along u
    const p = [], at = (r, i, s = 1) => { const a = a0 + i / seg * Math.PI * 2; return [r * Math.sin(a) * s, y, r * Math.cos(a)]; };
    for (let i = 0; i < seg; i++) {
      if (r0 <= 0) p.push(0, y, 0, ...at(r1, i), ...at(r1, i + 1));
      else p.push(...at(r0, i, s0), ...at(r1, i, s1), ...at(r1, i + 1, s1), ...at(r0, i, s0), ...at(r1, i + 1, s1), ...at(r0, i + 1, s0));
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); return g;
  };
  const disc = (r, y, seg, a0) => ringGeo(0, r, y, seg, a0);

  // ---- basin: an inner and outer wall with a flat lip between, water `depth` below the lip
  const B = P.basin, sides = Math.max(3, Math.round(B.sides)), a0 = Math.PI / sides; // a flat side faces +u
  const water = B.h - B.depth, outer = B.r + B.lip, st0 = B.stretch ?? 1, stOut = (B.r * st0 + B.lip) / (outer || 1); // the lip keeps its width along a stretched trough
  const wade = B.wade ?? Math.min(0.4, Math.max(0.15, water - 0.06)), floorY = water - wade, waterOut = [], jetsOut = [];
  // a jet that rises h from (u, y0, v): n streams leaving at the speed that carries them there, leaning `lean` m/s apart
  const rise = (u, v, y0, h, w, n, lean, land, o = {}) => { const vy = Math.sqrt(19.6 * h);
    for (let i = 0; i < n; i++) { const a = (i + hash2(u + i, v) * 0.8) / n * Math.PI * 2, l = n > 1 ? lean * (0.6 + 0.4 * hash2(i, u + v + 3)) : 0;
      jetsOut.push({ p: [u, y0, v], v: [Math.cos(a) * l, vy * (n > 1 ? 1 - 0.1 * hash2(i, 7 + u) : 1), Math.sin(a) * l], w: w * (0.8 + 0.4 * hash2(i, v + 1)), land, ...o }); } };
  let top = water; // where the centre jet starts
  if (B.r > 0) {
    const turn = (g, s) => g.rotateY(a0).scale(s, 1, 1), long = g => g.scale(st0, 1, 1); // stretch: a long trough along u
    add([turn(cyl(B.r, B.r, -drop, B.h, sides, true), st0), B.lip > 0 && ringGeo(B.r, outer, B.h, sides, a0, st0, stOut)], C.stone);
    if (B.lip > 0) add([turn(cyl(outer, outer, -drop, B.h, sides, true), stOut)], C.wall ?? C.stone); // wall: optional outer face (a wet, darker rim)
    const floor = C.floor ?? (B.ripple ? lighten(THREE, B.ripple.mid, '#eef6f2', 0.3) : lighten(THREE, C.water, '#eef6f2', 0.5)); // the basin's paint (ripple.mid: a dark tiled pool), seen through the water
    add([long(disc(B.r, floorY, sides, a0))], floor); // the floor you wade on
    waterOut.push(sides === 4 ? { shape: 'rect', hu: B.r * Math.cos(a0) * st0, hv: B.r * Math.cos(a0), y: water, depth: wade, floor }
      : { shape: 'poly', r: B.r, n: sides, a0, y: water, depth: wade, floor });
  }
  // ---- plaza paving and curved seat walls
  if (P.plaza.r > 0) add([B.r > 0 && st0 === 1 && sides > 4 && B.lip > 0.15 ? ringGeo(B.r + B.lip * 0.45, P.plaza.r, 0.05, 40) : disc(P.plaza.r, 0.05, 40), cyl(P.plaza.r, P.plaza.r, -drop, 0.05, 40, true)], C.plaza); // with a skirt for the downhill side (and none of it under the basin's own floor)
  const S = P.seats;
  if (S.n > 0 && S.r > 0) {
    const gs = [];
    for (let q = 0; q < S.n; q++) gs.push(new THREE.TorusGeometry(S.r, S.tube, 4, Math.max(4, Math.round(S.arc * 64)), S.arc * Math.PI * 2)
      .rotateX(Math.PI / 2).rotateY((S.rot - q * 360 / S.n) * D2R).scale(1, S.h, 1).translate(0, S.tube * S.h - 0.15, 0));
    add(gs, C.seat);
  }
  // ---- centre hub (a low stone drum the jets rise from)
  if (P.hub.r > 0 && P.hub.h > 0) { add([cyl(P.hub.r, P.hub.r * 0.85, 0, P.hub.h, 16)], C.stone); top = Math.max(top, P.hub.h); }
  // ---- tiers: a stem up to each bowl, a flared bowl, a little water in it
  const tg = [], tiersUp = P.tiers.filter(T => T.r > 0);
  let y = water;
  for (const T of P.tiers) {
    if (T.r <= 0) continue;
    const y0 = T.y - T.depth;
    if (y0 > y) tg.push(cyl(T.stem, T.stem * 0.75, y, y0, 12));
    tg.push(cyl(T.r * T.foot, T.r, y0, T.y, 20, true), disc(T.r * T.foot, y0, 20, 0)); // open bowl (its water shows), floored
    waterOut.push({ shape: 'poly', r: T.r * 0.93, n: 20, a0: 0, y: T.y - 0.04, depth: Math.max(0.1, T.depth * 0.7), floor: lighten(THREE, C.tierWater ?? C.water, '#eef6f2', 0.5), decor: true });
    // the bowl brims over all round, in broken sheets, onto whatever lies below
    const below = tiersUp.filter(t => t.y < T.y && t.r > T.r * 1.05).pop(), land = below ? below.y - 0.04 : water, nf = Math.max(8, Math.round(T.r * 7));
    for (let k = 0; k < nf; k++) { const a = (k + hash2(k, T.y) * 0.6) / nf * Math.PI * 2, o = 0.35 + 0.3 * hash2(k, T.r);
      jetsOut.push({ p: [Math.sin(a) * T.r * 0.99, T.y - 0.02, Math.cos(a) * T.r * 0.99], v: [Math.sin(a) * o, 0.1, Math.cos(a) * o], w: T.r * (0.1 + 0.08 * hash2(k, 5)), land, grow: 0.5, breakup: 0.5 + 0.4 * hash2(k, 9), ring: k % 2 ? 0 : T.r * 0.22 }); }
    y = top = T.y;
  }
  add(tg, C.stone);
  if (P.spout.h > 0) { add([cyl(P.spout.r, P.spout.r * 0.8, top, top + P.spout.h, 8)], C.stone); top += P.spout.h; }
  // ---- water: a centre jet, a ring (or line) of jets around it. plume: a tall column bursting into a wide feathered
  // head (Tanner Fountain). bubbler: a low, fat foaming mound (Terman Fountain).
  const J = P.jet, R = P.ring, landTop = tiersUp.length ? tiersUp[tiersUp.length - 1].y - 0.04 : water;
  if (J.h > 0) rise(0, 0, top, J.h, J.w * 1.3, 3, 0.22 + J.crown * 0.4, landTop, { breakup: 0.7, ring: J.w * 3 });
  else if (P.spout.h > 0 && tiersUp.length) rise(0, 0, top, 0.28, 0.07, 3, 0.3, landTop, { breakup: 0.5, ring: 0.2 }); // a spout brims over
  if (R.n > 0 && R.h > 0) {
    for (let k = 0; k < R.n; k++) {
      const [u, v] = R.line ? [(R.n > 1 ? k / (R.n - 1) - 0.5 : 0) * R.r * 2, 0] : [Math.cos(k / R.n * Math.PI * 2) * R.r, Math.sin(k / R.n * Math.PI * 2) * R.r];
      const h = R.h * (R.hs?.[k % R.hs.length] ?? 1); // hs: a height multiplier per jet, repeating
      if (R.kind === 'bubbler') { rise(u, v, water, h, R.w * 0.3, 8, 0.5, water, { grow: 1.2, breakup: 0.35 }); rise(u, v, water, h * 0.6, R.w * 0.42, 3, 0.25, water, { grow: 0.8, breakup: 0.15, ring: R.w * 3 }); }
      else if (R.kind === 'plume') { rise(u, v, water, h, R.w * 0.2, 7, 0.55, water, { grow: 2.4, breakup: 0.6, ring: R.w * 0.9 }); rise(u, v, water, h * 0.97, R.w * 0.26, 1, 0, water, { grow: 0.8, breakup: 0.35, ring: R.w * 2.2 }); }
      else rise(u, v, water, h, R.w * 1.3, 2, 0.18, water, { breakup: 0.7, ring: R.w * 5 });
    }
  }
  // ---- hoop: a red pipe ring held up on two legs, raining a curtain all round into a foam ring on the water
  const Hp = P.hoop;
  if (Hp && Hp.r > 0) {
    const yc = water + Hp.y, gs = [new THREE.TorusGeometry(Hp.r, Hp.tube, 12, 72).rotateX(Math.PI / 2).translate(0, yc, 0)]; // a round pipe, 12 sides
    for (const d of Hp.legs) { // straight down into the pool, a round elbow where each leg meets the ring
      const u = Math.cos(d * D2R) * Hp.r, v = Math.sin(d * D2R) * Hp.r;
      gs.push(cyl(Hp.tube, Hp.tube, water - 0.3, yc, 12, true).translate(u, 0, v), new THREE.SphereGeometry(Hp.tube * 1.04, 12, 8).translate(u, yc, v));
    }
    add(gs, C.hoop);
    // the rain curtain (Commons "Fountain outside Green Library", siegelr "fountain bike"): thin straight streams all
    // round the underside of the ring, unbroken at the top and parting into drops lower down
    const ns = Math.min(96, Math.round(Hp.strands * 0.6));
    for (let k = 0; k < ns; k++) { const a = (k + hash2(k, 1) * 0.7) / ns * Math.PI * 2, r = Hp.r + (hash2(k, 2) - 0.5) * Hp.tube;
      jetsOut.push({ p: [Math.cos(a) * r, yc - Hp.tube * 0.7, Math.sin(a) * r], v: [0, -0.4 - 0.5 * hash2(k, 3), 0], w: Hp.w * (0.9 + 0.9 * hash2(k, 4)), land: water, grow: 0.6, breakup: 0.35 + 0.4 * hash2(k, 5), ring: k % 3 ? 0 : Hp.foam * 0.9 }); }
  }
  // ---- terrace: a flight of seat steps up from the coping on each side of a square sunken basin (u-, u+, v-, v+), so
  // each side can climb to its own grade; ring i is a level band all round, the sides that ran out of treads drop out
  const Tr = P.terrace;
  if (Tr && B.r > 0 && sides === 4) {
    const c0 = outer * Math.cos(a0), ext = (k, i) => c0 + Math.min(i, Tr.n[k]) * Tr.tread[k], yb = -drop;
    let q = [];
    const face = (pts, n) => { // a quad, wound to face n
      const [a, b, c] = pts, e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], p = cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] >= 0 ? pts : [...pts].reverse();
      q.push(...p[0], ...p[1], ...p[2], ...p[0], ...p[2], ...p[3]);
    };
    const wallU = (u, v0, v1, y0, y1, s) => { if (v1 - v0 > 1e-3 && y1 > y0) face([[u, y0, v0], [u, y0, v1], [u, y1, v1], [u, y1, v0]], [s, 0, 0]); };
    const wallV = (v, u0, u1, y0, y1, s) => { if (u1 - u0 > 1e-3 && y1 > y0) face([[u0, y0, v], [u1, y0, v], [u1, y1, v], [u0, y1, v]], [0, 0, s]); };
    for (let i = 0, N = Math.max(...Tr.n); i < N; i++) {
      const y0 = i * Tr.rise, y1 = y0 + Tr.rise, [iW, iE, iN, iS] = [0, 1, 2, 3].map(k => ext(k, i)), [oW, oE, oN, oS] = [0, 1, 2, 3].map(k => ext(k, i + 1));
      const top = (u0, u1, v0, v1) => face([[u0, y1, v0], [u1, y1, v0], [u1, y1, v1], [u0, y1, v1]], [0, 1, 0]);
      if (i < Tr.n[0]) { top(-oW, -iW, -oN, oS); wallU(-iW, -iN, iS, y0, y1, 1); if (i === Tr.n[0] - 1) wallU(-oW, -oN, oS, yb, y1, -1); }
      if (i < Tr.n[1]) { top(iE, oE, -oN, oS); wallU(iE, -iN, iS, y0, y1, -1); if (i === Tr.n[1] - 1) wallU(oE, -oN, oS, yb, y1, 1); }
      if (i < Tr.n[2]) { top(-iW, iE, -oN, -iN); wallV(-iN, -iW, iE, y0, y1, 1); if (i === Tr.n[2] - 1) wallV(-oN, -oW, oE, yb, y1, -1); }
      if (i < Tr.n[3]) { top(-iW, iE, iS, oS); wallV(iS, -iW, iE, y0, y1, -1); if (i === Tr.n[3] - 1) wallV(oS, -oW, oE, yb, y1, 1); }
      // the ends of flights that outlast the side they meet
      if (i >= Tr.n[2]) { if (i < Tr.n[0]) wallV(-oN, -oW, -iW, yb, y1, -1); if (i < Tr.n[1]) wallV(-oN, iE, oE, yb, y1, -1); }
      if (i >= Tr.n[3]) { if (i < Tr.n[0]) wallV(oS, -oW, -iW, yb, y1, 1); if (i < Tr.n[1]) wallV(oS, iE, oE, yb, y1, 1); }
      for (const [k, sv] of [[2, -1], [3, 1]]) if (i < Tr.n[k]) { // and of the north and south flights past the west and east ones
        const [a, b] = k === 2 ? [-oN, -iN] : [iS, oS];
        if (i >= Tr.n[0]) wallU(-iW, a, b, yb, y1, -1); if (i >= Tr.n[1]) wallU(iE, a, b, yb, y1, 1);
      }
    }
    const geo = () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(q, 3)); g.computeVertexNormals(); q = []; return g; };
    add([geo()], C.step ?? C.stone);
    // aprons: the lawn or paving level with the top step for a few metres out on each side (the 4 m ground lattice dips
    // next to the pit), west and south over the corners, a riser where two sides meet at different heights, skirts outside
    const A = Tr.apron;
    if (A) {
      const f = [0, 1, 2, 3].map(k => ext(k, Tr.n[k])), t = [0, 1, 2, 3].map(k => Tr.n[k] * Tr.rise), w = A.w;
      // corners go to the north, south and east aprons (the plaza east, the path north), west keeps to its own side
      const R = [[-f[0] - w[0], -f[0], -f[2], f[3]], [f[1], f[1] + w[1], -f[2] - w[2], f[3] + w[3]], [-f[0] - w[0], f[1], -f[2] - w[2], -f[2]], [-f[0] - w[0], f[1], f[3], f[3] + w[3]]];
      R.forEach(([u0, u1, v0, v1], k) => {
        const y = t[k] - 0.01; face([[u0, y, v0], [u1, y, v0], [u1, y, v1], [u0, y, v1]], [0, 1, 0]);
        if (k !== 1) wallU(u0, v0, v1, yb, y, -1); if (k === 1) wallU(u1, v0, v1, yb, y, 1); if (k === 1 || k === 2) wallV(v0, u0, u1, yb, y, -1); if (k === 1 || k === 3) wallV(v1, u0, u1, yb, y, 1);
        add([geo()], A.col[k]);
      });
      // where two aprons meet at different heights, a short flight of the same risers down from the higher onto the lower.
      // along 0: the top riser stands at u = at (1: at v = at), across a0..a1; dir: which way it steps down
      const flight = (along, at, a0, a1, ya, yb2, dir) => {
        const lo = Math.min(ya, yb2) - 0.01, hi = Math.max(ya, yb2) - 0.01, m = Math.round((hi - lo) / Tr.rise); if (m < 1) return;
        const h = (hi - lo) / m, wall = (p, y0, y1) => along ? wallV(p, a0, a1, y0, y1, dir) : wallU(p, a0, a1, y0, y1, dir), ends = (p0, p1, y) => {
          const [l, r] = [Math.min(p0, p1), Math.max(p0, p1)];
          if (along) { wallU(a0, l, r, lo, y, -1); wallU(a1, l, r, lo, y, 1); } else { wallV(a0, l, r, lo, y, -1); wallV(a1, l, r, lo, y, 1); }
          return [l, r];
        };
        wall(at, hi - h, hi);
        for (let j = 1; j < m; j++) {
          const y = lo + j * h, b = at + dir * (m - j) * 0.4, [l, r] = ends(at, b, y);
          face(along ? [[a0, y, l], [a1, y, l], [a1, y, r], [a0, y, r]] : [[l, y, a0], [r, y, a0], [r, y, a1], [l, y, a1]], [0, 1, 0]); wall(b, y - h, y);
        }
        add([geo()], C.step ?? C.stone);
      };
      flight(1, -f[2], -f[0] - w[0], -f[0], t[0], t[2], t[0] > t[2] ? -1 : 1); // west down to north
      flight(1, f[3], -f[0] - w[0], -f[0], t[0], t[3], t[0] > t[3] ? 1 : -1); // west / south
      flight(0, f[1], -f[2] - w[2], -f[2], t[2], t[1], t[1] > t[2] ? -1 : 1); // east down to north
      flight(0, f[1], f[3], f[3] + w[3], t[3], t[1], t[3] > t[1] ? 1 : -1); // south down to east
    }
  }
  // ---- the Claw: spiralling bronze blades curling out of a gnarled rock base
  const K = P.claw;
  if (K && K.n > 0) {
    const blades = [];
    for (const [a0, H0, R0, W0] of CLAW.slice(0, Math.round(K.n))) {
      const H = H0 * K.scale, Rr = R0 * K.spread, W = W0 * K.width, N = 12, p = [];
      const Cv = t => { const a = a0 + K.twist * t, hk = Math.max(0, (t - 0.78) / 0.22), r = 0.35 + Rr * Math.sin(Math.PI * t * 0.8) - hk * hk * 0.5 * K.curl, yy = 0.35 + H * Math.pow(t, 0.85) - hk * hk * 0.7 * K.curl; return new V3(Math.cos(a) * r, yy, Math.sin(a) * r); };
      const side = t => { const a = a0 + 0.9 * t + Math.PI / 2, tilt = 0.5 + 0.6 * t; return new V3(Math.cos(a) * Math.cos(tilt), Math.sin(tilt) * 0.6, Math.sin(a) * Math.cos(tilt)).normalize(); };
      const w = t => 1.35 * W * Math.pow(1 - t, 0.55) * (0.6 + 0.4 * Math.sin(Math.PI * Math.min(1, t * 2.2))) + 0.05;
      for (let k = 0; k < N; k++) {
        const t0 = k / N, t1 = (k + 1) / N, p0 = Cv(t0), p1 = Cv(t1), s0 = side(t0), s1 = side(t1);
        const A = p0.clone().addScaledVector(s0, -w(t0) / 2), Bv = p0.clone().addScaledVector(s0, w(t0) / 2), Cc = p1.clone().addScaledVector(s1, w(t1) / 2), Dd = p1.clone().addScaledVector(s1, -w(t1) / 2);
        p.push(...A.toArray(), ...Bv.toArray(), ...Cc.toArray(), ...A.toArray(), ...Cc.toArray(), ...Dd.toArray());
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); blades.push(g);
    }
    add(blades, [C.bronze[0], C.bronze[1], 0.3, 0.35 + 4.3 * K.scale]);
    add([new THREE.DodecahedronGeometry(1.1, 0).scale(1.3 * K.rock, 0.55 * K.rock, 1.2 * K.rock).translate(0, 0.45 * K.rock, 0),
      new THREE.DodecahedronGeometry(0.7, 0).scale(K.rock, 0.9 * K.rock, K.rock).translate(0.3, 0.9 * K.rock, -0.2)], C.rock);
    // its jets ("65 jets", streetscape.json): thin arcs thrown out from among the blades, about 1.2 m high, and a ring
    // of low ones round the rock
    for (let k = 0; k < 14; k++) { const a = (k + hash2(k, 3) * 0.7) / 14 * Math.PI * 2, o = 1.5 + 1.3 * hash2(k, 4), y0 = (0.7 + 1.5 * hash2(k, 6)) * K.scale;
      jetsOut.push({ p: [Math.cos(a) * 0.55, y0, Math.sin(a) * 0.55], v: [Math.cos(a) * o, 2.6 + 2.2 * hash2(k, 5), Math.sin(a) * o], w: 0.045 + 0.03 * hash2(k, 7), land: water, grow: 1.6, breakup: 0.8, ring: 0.32 }); }
    for (let k = 0; k < 10; k++) { const a = (k + 0.5) / 10 * Math.PI * 2, r0 = 1.75 * K.rock;
      jetsOut.push({ p: [Math.cos(a) * r0, water, Math.sin(a) * r0], v: [-Math.cos(a) * 0.9, 3.4 + 0.8 * hash2(k, 8), -Math.sin(a) * 0.9], w: 0.04, land: 0.5 * K.rock, grow: 1.2, breakup: 0.8, ring: 0 }); }
  }
  let tris = 0;
  for (const [gs] of parts) for (const g of gs) tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
  // collision: only what stands in the water (the basin's walls are drawn, so they collide by their own height and
  // you step or hop over the rim and wade in)
  const posts = [], st = Math.max(1, stOut);
  const mid = Math.max(K && K.n > 0 ? 1.45 * K.rock : 0, P.hub.r > 0 && P.hub.h > 0 ? P.hub.r : 0, ...tiersUp.map(T => Math.max(T.stem, T.r * T.foot * 0.6)));
  if (mid > 0) { posts.push([0, 0, mid]); if (waterOut[0] && !waterOut[0].decor) waterOut[0].island = mid; }
  if (Hp && Hp.r > 0) for (const d of Hp.legs) posts.push([Math.cos(d * D2R) * Hp.r, Math.sin(d * D2R) * Hp.r, Hp.tube + 0.05]);
  return { parts, r: Math.max(outer * st, 0.5), posts, tris, water: waterOut, jets: jetsOut };
}
