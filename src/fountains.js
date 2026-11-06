// Parametric fountains: every fountain on the map is one preset in fountain-presets.js, built here. landmarks-campus.js
// pushes the parts into the shared building chunks (flat vertex colour, no new draw calls or materials); fountainlab.html
// shows them all side by side with sliders. Parts are in a local frame: u (x) along the preset's rot, y up from the
// lowest ground under the rim, v (z) across.
//
// A preset: { label, on, x, z, rot, basin, tiers[], spout, hub, jet, ring, plaza, seats, claw, col }. Any block can be
// zeroed (r / h / n = 0) to drop it.

const D2R = Math.PI / 180;
// the Claw's bronze blades: [start angle, height, reach, width] (Aristides Demetrios, 1964)
const CLAW = [[0.0, 4.9, 1.1, 1.0], [0.9, 3.4, 2.1, 0.8], [1.8, 2.7, 2.4, 0.7], [2.6, 3.9, 1.8, 0.9], [3.5, 2.5, 2.3, 0.65], [4.3, 3.1, 2.2, 0.75], [5.2, 3.6, 1.9, 0.85]];
// Solid water shapes for ring.kind, [radius x w, height x h] from the water up. plume: a thin column bursting into a wide
// feathered head (Tanner Fountain). bubbler: a low, fat foaming mound (Terman Fountain).
const JET = {
  plume: [[0.2, 0], [0.16, 0.4], [0.3, 0.66], [0.62, 0.86], [0.5, 0.96], [0.12, 1]],
  bubbler: [[2, 0], [1.05, 0.06], [0.85, 0.4], [0.6, 0.75], [0.3, 0.94], [0.04, 1]],
};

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
  let top = water; // where the centre jet starts
  if (B.r > 0) {
    const turn = (g, s) => g.rotateY(a0).scale(s, 1, 1), long = g => g.scale(st0, 1, 1); // stretch: a long trough along u
    add([turn(cyl(B.r, B.r, -drop, B.h, sides, true), st0), B.lip > 0 && ringGeo(B.r, outer, B.h, sides, a0, st0, stOut)], C.stone);
    if (B.lip > 0) add([turn(cyl(outer, outer, -drop, B.h, sides, true), stOut)], C.wall ?? C.stone); // wall: optional outer face (a wet, darker rim)
    add([long(disc(B.r, water, sides, a0))], C.water);
  }
  // ---- plaza paving and curved seat walls
  if (P.plaza.r > 0) add([disc(P.plaza.r, 0.05, 40), cyl(P.plaza.r, P.plaza.r, -drop, 0.05, 40, true)], C.plaza); // with a skirt for the downhill side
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
  const tg = [], tw = [];
  let y = water;
  for (const T of P.tiers) {
    if (T.r <= 0) continue;
    const y0 = T.y - T.depth;
    if (y0 > y) tg.push(cyl(T.stem, T.stem * 0.75, y, y0, 12));
    tg.push(cyl(T.r * T.foot, T.r, y0, T.y, 20, true), disc(T.r * T.foot, y0, 20, 0)); // open bowl (its water shows), floored
    tw.push(disc(T.r * 0.9, T.y - 0.03, 20, 0));
    y = top = T.y;
  }
  add(tg, C.stone); add(tw, C.tierWater);
  if (P.spout.h > 0) { add([cyl(P.spout.r, P.spout.r * 0.8, top, top + P.spout.h, 8)], C.stone); top += P.spout.h; }
  // ---- water: a centre jet with a spray crown, a ring (or line) of small jets around it
  const J = P.jet, R = P.ring, jets = [];
  let jetTop = 0;
  if (J.h > 0) {
    jets.push(cyl(J.w, J.w * 0.4, top, top + J.h, 6, true));
    if (J.crown > 0) jets.push(cyl(0.05, J.crown, top + J.h - 1.0, top + J.h + 0.2, 8, true));
    jetTop = top + J.h;
  }
  if (R.n > 0 && R.h > 0) {
    for (let k = 0; k < R.n; k++) {
      const [u, v] = R.line ? [(R.n > 1 ? k / (R.n - 1) - 0.5 : 0) * R.r * 2, 0] : [Math.cos(k / R.n * Math.PI * 2) * R.r, Math.sin(k / R.n * Math.PI * 2) * R.r];
      const h = R.h * (R.hs?.[k % R.hs.length] ?? 1); // hs: a height multiplier per jet, repeating
      jets.push(JET[R.kind]
        ? new THREE.LatheGeometry(JET[R.kind].map(([r, y]) => new THREE.Vector2(r * R.w, y * h)), 6).translate(u, water, v)
        : cyl(R.w, R.w * 0.4, water, water + h, 5, true).translate(u, 0, v));
      if (R.kind === 'plume') { // the head: thin two-sided feathers of water falling away from the top of the column
        const p = [];
        for (let b = 0; b < 9; b++) {
          const a = (b + k * 0.37) / 9 * Math.PI * 2, reach = R.w * (0.75 + (b % 3) * 0.3), fall = h * (0.42 + ((b * 5) % 3) * 0.2), o = [Math.cos(a), Math.sin(a)], s = [-o[1], o[0]];
          const at = (t, w) => { const r = reach * Math.sin(Math.min(1, t * 1.6) * Math.PI / 2) + R.w * 0.12, y = water + h * 0.985 - fall * t * t; return [u + o[0] * r + s[0] * w, y, v + o[1] * r + s[1] * w]; };
          const w0 = R.w * 0.3;
          for (let i = 0; i < 3; i++) {
            const t0 = i / 3, t1 = (i + 1) / 3, q = [at(t0, -w0 * (1 - t0 * 0.8)), at(t0, w0 * (1 - t0 * 0.8)), at(t1, w0 * (1 - t1 * 0.8)), at(t1, -w0 * (1 - t1 * 0.8))];
            p.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3], ...q[0], ...q[2], ...q[1], ...q[0], ...q[3], ...q[2]);
          }
        }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); jets.push(g);
      }
      jetTop = Math.max(jetTop, water + h);
    }
  }
  if (jets.length) add(jets, [C.jet[0], C.jet[1], water, Math.max(water + 0.5, jetTop)]);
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
  }
  let tris = 0;
  for (const [gs] of parts) for (const g of gs) tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
  // collision: one round post, or a row of them along a stretched trough
  const st = Math.max(1, stOut), rr = Math.max(outer * (st > 1 ? Math.cos(a0) : 1), 0.5), half = Math.max(0, outer * st * (st > 1 ? Math.cos(a0) : 1) - rr), n = Math.ceil(half / rr);
  const posts = Array.from({ length: 2 * n + 1 }, (_, i) => [n ? (i / n - 1) * half : 0, 0, rr]);
  return { parts, r: Math.max(outer * st, 0.5), posts, tris };
}
