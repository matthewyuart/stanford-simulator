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

// ---- Painted water, vertex coloured so it stays in the shared chunks (part flag `true`; landmarks-campus.js put). From
// Commons "Terman Fountain, March 2019": bubblers are ragged white foam columns with streaks and a few flying drops, in a
// bright uneven splash on dark slate water with fine light ripples, darker along the walls. Nothing stacks on the water:
// the sheet is one plane with the foam painted into it, and the glints are tilted, or separateCoplanar buries them.
const hash2 = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const vnoise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, a = f * f * (3 - 2 * f), b = g * g * (3 - 2 * g); return (hash2(i, j) * (1 - a) + hash2(i + 1, j) * a) * (1 - b) + (hash2(i, j + 1) * (1 - a) + hash2(i + 1, j + 1) * a) * b; };
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const rgb = (THREE, hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const vcGeo = (THREE, pos, nor, col) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g; };

function waterSheet(THREE, S, hu, hv, y, spots, foamR) { // the pool as one vertex-coloured sheet, finer round each bubbler
  const deep = rgb(THREE, S.deep), mid = rgb(THREE, S.mid), hi = rgb(THREE, S.hi), foam = rgb(THREE, S.foam);
  const fine = S.fine ?? 0.3, lines = (h, coarse, near) => { const a = []; for (let t = -h; t < h - 0.05; t += near(t) ? fine : coarse) a.push(t); a.push(h); return a; };
  const us = lines(hu, 0.9, u => spots.some(s => Math.abs(u - s[0]) < 2.1)), vs = lines(hv, 0.75, v => spots.some(s => Math.abs(v - s[1]) < 2.1));
  const colour = (u, v) => {
    let c = mix3(deep, mid, sstep(0.28, 0.72, vnoise(u * 0.42 + 3, v * 0.8 + 7) * 0.65 + vnoise(u * 1.3, v * 2.1) * 0.35));
    c = mix3(c, hi, 0.5 * sstep(0.62, 0.82, vnoise(u * 0.55 + 11, v * 2.6))); // long strokes of sky along the pool
    let ring = 0, f = 0;
    for (const s of spots) {
      const du = u - s[0], dv = v - s[1], d = Math.hypot(du, dv), a = Math.atan2(dv, du);
      const n = vnoise(a * 1.7 + s[0], 4.2) * 0.8 + vnoise(u * 2.3, v * 2.3) * 0.4;
      ring = Math.max(ring, Math.exp(-d / 2.6) * (0.5 + 0.5 * Math.cos(d * 4.6 + n * 3)));
      f = Math.max(f, 1 - sstep(foamR * (0.55 + n * 0.6), foamR * (1.05 + n * 1.25), d));
    }
    c = mix3(c, hi, ring * 0.75);
    const wall = Math.min(hu - Math.abs(u), hv - Math.abs(v)); // the walls' dark band
    c = mix3(c, deep, (1 - sstep(0, 0.9, wall)) * 0.75);
    return mix3(c, foam, f);
  };
  const pos = [], nor = [], col = [], cs = vs.map(v => us.map(u => colour(u, v)));
  const push = (i, j) => { pos.push(us[i], y, vs[j]); nor.push(0, 1, 0); col.push(...cs[j][i]); };
  for (let j = 0; j < vs.length - 1; j++) for (let i = 0; i < us.length - 1; i++) { push(i, j); push(i, j + 1); push(i + 1, j + 1); push(i, j); push(i + 1, j + 1); push(i + 1, j); }
  return vcGeo(THREE, pos, nor, col);
}
function waterGlints(THREE, S, hu, hv, y, spots) { // thin pale strokes tilted 5 degrees out of the water's plane, crowding toward the bubblers
  const pos = [], nor = [], col = [], hi = rgb(THREE, S.glint), T = Math.tan(5 * Math.PI / 180);
  for (let k = 0; k < S.glints; k++) {
    const s = spots[k % spots.length], near = k % 3 !== 2, a = hash2(k, 1) * Math.PI * 2, d = 1 + hash2(k, 2) * 3.4;
    const u = near ? s[0] + Math.cos(a) * d * 1.3 : (hash2(k, 3) * 2 - 1) * (hu - 0.5), v = near ? s[1] + Math.sin(a) * d : (hash2(k, 4) * 2 - 1) * (hv - 0.5);
    if (Math.abs(u) > hu - 0.35 || Math.abs(v) > hv - 0.2) continue;
    const L = 0.07 + hash2(k, 5) * 0.17, w = 0.02 + hash2(k, 6) * 0.025, c = mix3(hi, [1, 1, 1], hash2(k, 7) * 0.5), t = (hash2(k, 8) - 0.5) * 1.1, cu = Math.cos(t), su = Math.sin(t);
    const lo = y + 0.012, up = lo + 2 * w * T, at = (a, b, yy) => [u + a * cu - b * su, yy, v + a * su + b * cu], q = [at(-L, 0, lo + w * T), at(0, -w, up), at(L, 0, lo + w * T), at(0, w, lo)];
    for (const i of [0, 3, 2, 0, 2, 1]) { pos.push(...q[i]); nor.push(0, 1, 0); col.push(...c); }
  }
  return vcGeo(THREE, pos, nor, col);
}
function bubblerGeo(THREE, C, u, v, y, h, w, seed) { // a foam column: a ragged body, two shorter lobes against it, flying drops
  const lo = rgb(THREE, C.jet[0]), hi = rgb(THREE, C.jet[1]), pos = [], nor = [], col = [];
  const blob = (bu, bv, H, R, sides, rings, sd) => {
    const PR = t => t < 0.12 ? 1.32 - t * 2.6 : t < 0.55 ? 1.01 - (t - 0.12) * 0.28 : 0.89 * Math.sqrt(Math.max(0, 1 - ((t - 0.55) / 0.47) ** 2)) * 0.8 + 0.2; // blunt at the top, never a point
    const vert = (i, r) => { // i: around, r: ring; the last ring is a ragged crest, not a point
      const t = r / rings, a = i / sides * Math.PI * 2 + sd + t * 0.7, n = vnoise(i * 1.9 + sd * 9, r * 1.4 + sd), rad = R * PR(t) * (0.8 + 0.42 * n), yy = H * t + (r >= rings - 1 ? H * 0.1 * (vnoise(i * 2.7 + sd, 5) - 0.6) : 0);
      const streak = vnoise(i * 2.3 + sd * 5, t * 0.8 + sd), tone = Math.min(1, 0.6 + t * 1.1); // streaks run up the column
      return { p: [bu + Math.cos(a) * rad, y + yy, bv + Math.sin(a) * rad], n: (() => { const ny = 1.1 + t * t * 1.6, l = Math.hypot(1, ny); return [Math.cos(a) / l, ny / l, Math.sin(a) / l]; })(), c: mix3(mix3(lo, hi, tone), lo, sstep(0.48, 0.66, streak) * 0.7) }; // normals lean up: foam stays lit all the way down, with no two-tone line across it
    };
    const cell = (a, b, c) => { for (const q of [a, b, c]) { pos.push(...q.p); nor.push(...q.n); col.push(...q.c); } };
    for (let r = 0; r < rings; r++) for (let i = 0; i < sides; i++) {
      const A = vert(i, r), B = vert(i + 1, r), D = vert(i + 1, r + 1), E = vert(i, r + 1);
      cell(A, E, D); cell(A, D, B);
    }
    const top = { p: [bu, y + H * 1.03, bv], n: [0, 1, 0], c: hi };
    for (let i = 0; i < sides; i++) cell(vert(i, rings), top, vert(i + 1, rings));
  };
  blob(u, v, h, w, 12, 7, seed);
  const a1 = seed * 2.1, a2 = a1 + 2.4;
  blob(u + Math.cos(a1) * w * 0.62, v + Math.sin(a1) * w * 0.62, h * 0.66, w * 0.55, 6, 3, seed + 1.3);
  blob(u + Math.cos(a2) * w * 0.66, v + Math.sin(a2) * w * 0.66, h * 0.46, w * 0.5, 6, 3, seed + 2.7);
  for (let k = 0; k < 4; k++) { // the crest breaks into a few small peaks, each a short tuft started inside the column
    const a = seed * 1.3 + k * 1.75, o = w * (0.28 + hash2(k, seed + 4) * 0.22), y0 = h * (0.52 + hash2(k, seed + 5) * 0.2), H = h * (0.28 + hash2(k, seed + 6) * 0.2), base = y;
    y = base + y0; blob(u + Math.cos(a) * o, v + Math.sin(a) * o, H, w * 0.34, 5, 3, seed + 4.1 + k); y = base;
  }
  for (let k = 0; k < 18; k++) { // drops: tetrahedra, lit from above whatever their facing
    const a = hash2(k, seed) * Math.PI * 2, r = w * (0.9 + hash2(k, seed + 1) * 1.1), yy = h * (0.08 + hash2(k, seed + 2) * 0.72), s = 0.014 + hash2(k, seed + 3) * 0.022, x = u + Math.cos(a) * r, z = v + Math.sin(a) * r, Y = y + yy;
    const q = [[x, Y + s, z], [x + s, Y - s, z + s], [x - s, Y - s, z + s], [x, Y - s, z - s]];
    for (const i of [0, 1, 3, 0, 2, 1, 0, 3, 2, 1, 2, 3]) { pos.push(...q[i]); nor.push(0, 1, 0); col.push(...hi); }
  }
  return vcGeo(THREE, pos, nor, col);
}

// The Red Hoop's rain curtain (Commons "Fountain outside Green Library", siegelr "fountain bike", Google Maps visitor
// photos): thin straight streams all round the underside of the ring, unbroken at the top and parting into drops lower
// down. Each stream is a three-sided prism (seen from any side, no double faces), pale glassy blue going white below.
function curtainGeo(THREE, H, C, yTop, yBot) {
  const lo = rgb(THREE, C.curtain[0]), hi = rgb(THREE, C.curtain[1]), pos = [], nor = [], col = [], span = yTop - yBot;
  for (let k = 0; k < H.strands; k++) {
    const a = (k + hash2(k, 1) * 0.7) / H.strands * Math.PI * 2, r = H.r + (hash2(k, 2) - 0.5) * H.tube, w = H.w * (0.6 + hash2(k, 3) * 0.8), tone = hash2(k, 4);
    const cu = Math.cos(a), cv = Math.sin(a), su = -cv, sv = cu; // radial and tangent
    const brk = yBot + span * (0.12 + hash2(k, 5) * 0.4), segs = [[brk, yTop]]; // one long stream from the pipe, then drops
    for (let y = brk - 0.06 - hash2(k, 6) * 0.1, j = 0; y > yBot + 0.02; j++) { const L = 0.1 + hash2(k, j + 7) * 0.28; segs.push([Math.max(yBot, y - L), y]); y -= L + 0.05 + hash2(k, j + 31) * 0.12; }
    const corner = i => { const t = i / 3 * Math.PI * 2 + a; return [Math.cos(t), Math.sin(t)]; };
    for (const [y0, y1] of segs) for (let i = 0; i < 3; i++) {
      const [p, q] = [corner(i), corner(i + 1)], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], ml = Math.hypot(...m) || 1;
      const at = (c, y) => [cu * r + c[0] * w * 0.6, y, cv * r + c[1] * w * 0.6];
      const shade = y => mix3(lo, hi, Math.min(1, 0.25 + tone * 0.35 + (1 - (y - yBot) / span) * 0.45));
      const n = [m[0] / ml * 0.55, 0.83, m[1] / ml * 0.55]; // leaning up: lit all the way down, no hard two-tone across a stream
      for (const [c, y] of [[p, y0], [q, y1], [q, y0], [p, y0], [p, y1], [q, y1]]) { pos.push(...at(c, y)); nor.push(...n); col.push(...shade(y)); }
    }
  }
  return vcGeo(THREE, pos, nor, col);
}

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
    if (!B.ripple) add([long(disc(B.r, water, sides, a0))], C.water); // ripple: a painted sheet, below once the bubblers are placed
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
  const J = P.jet, R = P.ring, jets = [], spots = [];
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
      if (R.kind === 'bubbler') { parts.push([[bubblerGeo(THREE, C, u, v, water, h, R.w, 1.7 + k * 3.1)], C.jet[1], true]); spots.push([u, v]); jetTop = Math.max(jetTop, water + h); continue; }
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
  // ---- hoop: a red pipe ring held up on two legs, raining a curtain all round into a foam ring on the water
  const Hp = P.hoop;
  if (Hp && Hp.r > 0) {
    const yc = water + Hp.y, gs = [new THREE.TorusGeometry(Hp.r, Hp.tube, 8, 72).rotateX(Math.PI / 2).translate(0, yc, 0)];
    for (const d of Hp.legs) { // straight down into the pool, a round elbow where each leg meets the ring
      const u = Math.cos(d * D2R) * Hp.r, v = Math.sin(d * D2R) * Hp.r;
      gs.push(cyl(Hp.tube, Hp.tube, water - 0.3, yc, 10, true).translate(u, 0, v), new THREE.SphereGeometry(Hp.tube * 1.04, 10, 6).translate(u, yc, v));
    }
    add(gs, C.hoop);
    parts.push([[curtainGeo(THREE, Hp, C, yc - Hp.tube * 0.7, water)], C.water, true]);
    for (let k = 0; k < Hp.spots; k++) { const a = k / Hp.spots * Math.PI * 2; spots.push([Math.cos(a) * Hp.r, Math.sin(a) * Hp.r]); }
  }
  // ---- terrace: a flight of seat steps up from the coping on each side of a square sunken basin (u-, u+, v-, v+), so
  // each side can climb to its own grade; ring i is a level band all round, the sides that ran out of treads drop out
  const Tr = P.terrace;
  if (Tr && B.r > 0 && sides === 4) {
    const c0 = outer * Math.cos(a0), ext = (k, i) => c0 + Math.min(i, Tr.n[k]) * Tr.tread[k], q = [], yb = -drop;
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
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(q, 3)); g.computeVertexNormals();
    add([g], C.step ?? C.stone);
  }
  if (B.r > 0 && B.ripple) { // a square basin's half sizes (a flat side faces +u)
    const hv = B.r * Math.cos(a0), hu = hv * st0;
    parts.push([[waterSheet(THREE, B.ripple, hu, hv, water, spots, Hp?.r > 0 ? Hp.foam : R.w * 2.3)], C.water, true]);
    parts.push([[waterGlints(THREE, B.ripple, hu, hv, water, spots)], C.water, true]);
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
  }
  let tris = 0;
  for (const [gs] of parts) for (const g of gs) tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
  // collision: one round post, or a row of them along a stretched trough
  const st = Math.max(1, stOut), rr = Math.max(outer * (st > 1 ? Math.cos(a0) : 1), 0.5), half = Math.max(0, outer * st * (st > 1 ? Math.cos(a0) : 1) - rr), n = Math.ceil(half / rr);
  const posts = Array.from({ length: 2 * n + 1 }, (_, i) => [n ? (i / n - 1) * half : 0, 0, rr]);
  if (Tr && sides === 4 && st === 1) { // a sunken square pool you can sit round: the coping's inscribed circle and its four corners
    const c0 = outer * Math.cos(a0), k = c0 - 0.7;
    posts.splice(0, posts.length, [0, 0, c0], ...[[k, k], [-k, k], [k, -k], [-k, -k]].map(([u, v]) => [u, v, 0.75]));
  }
  return { parts, r: Math.max(outer * st, 0.5), posts, tris };
}
