// Hand-modelled heart of campus: the Main Quad (Inner + Outer Quad, Memorial Court, the arch stumps), Memorial
// Church and Hoover Tower. Landmark module protocol (see stanford.js): `replaces` lists OSM ids this module takes
// over; `build(ctx)` models them with the ctx toolkit.
//
// Plan, heights and arcade runs come from the OSM multipolygon r35820 (re-expressed in the quad frame) and the USGS
// 3DEP 2020 LiDAR (class-6 returns per part, see data/styles/core-landmarks.md and data/styles/quad-refs.md for the
// photo references). Everything is built in the quad frame (E = quad-east, N = toward the Oval, y up) and merged per
// material into one mesh each: sandstone, dressed stone, tile, shadow, mosaic gold, mosaic figures, Hoover stucco.
// Enclosed rooms behind the arcades use addBuilding (batched walls with the facade shader + collision); arcades,
// roofs, gate passages, the church front and Hoover Tower are real geometry you can walk through and under.
export const replaces = ['r35820', 'w232805688'];

export function build(ctx) {
  const { THREE, scene, styleMat, addBuilding, addSeg, Q, qRect, quad, B, courtC, courtLen, courtWid, AXIS } = ctx;
  const V3 = THREE.Vector3, V2 = THREE.Vector2;
  const g0 = quad.g ?? 0;

  // ------------------------------------------------------------------ materials (one draw call each)
  const MAT = {
    sand: styleMat('#bd9764', '#dcbd8b', g0, g0 + 13, { shadeScale: 0.8 }),   // rock-faced Greystone sandstone
    light: styleMat('#cfb488', '#ead6ae', g0, g0 + 8, { shadeScale: 0.8 }),   // dressed stone: columns, voussoirs, trim
    tile: styleMat('#9c4630', '#c8653f', g0 + 4, g0 + 24, { stripes: 2.6 }),   // weathered imbrex tile (u = metres along the eave)
    dark: styleMat('#6e5a45', '#2b221d', g0 + 0.2, g0 + 5.4, { shadeScale: 0.15, nightGlow: '#9a5a26' }), // arcade shade: warm at the floor, deep under the ceiling; openings, glass
    gold: styleMat('#b5862a', '#e9c255', g0 + 11, g0 + 23, { shadeScale: 0.3 }),
    wood: styleMat('#4a3022', '#7a5034', g0 + 4.3, g0 + 5.6, { stripes: 1.25, shadeScale: 0.45, nightGlow: '#8a5424' }), // arcade ceilings: boarded, beamed
    lamp: styleMat('#f0cf86', '#fff0c8', g0 + 3.4, g0 + 4.2, { shadeScale: 0, nightGlow: '#ffb050' }),  // lantern glass
    fig: null, fig2: null,                                                      // mosaic figures (alpha-cut, made below)
    hoov: styleMat('#cfc1a1', '#e9e0cb', g0, g0 + 90),                         // Hoover Tower's pigmented stucco (greyer buff than the Quad)
  };
  // Rock-faced ashlar on the Quad's sandstone (spandrels, piers, gate, church, stumps): the same courses as the shared facade
  // shader (0.42 m courses, 1.2 m staggered blocks, a flat tone per block, a crisp joint), faded with distance and resolution.
  MAT.sand.fragmentShader = MAT.sand.fragmentShader.replace('float s = uShade * uShadeScale;', /* glsl */`{
    vec3 cn = normalize(vN);
    if (abs(cn.y) < 0.35) {
      vec2 hn = normalize(cn.xz + 1e-5); float su = dot(vWorld.xz, vec2(-hn.y, hn.x)), cy = vWorld.y / 0.42, row = floor(cy);
      float bu = su / 1.2 + 0.5 * mod(row, 2.0) + fract(row * 0.37) * 0.3, fwv = fwidth(vWorld.y), fwu = fwidth(su);
      float kd = (1.0 - smoothstep(0.035, 0.11, max(fwv, fwu))) * (1.0 - smoothstep(40.0, 115.0, distance(vWorld, cameraPosition))), flatF = step(fwidth(cn.x) + fwidth(cn.z), 0.01);
      float bh = fract(sin(dot(vec2(floor(bu), row), vec2(12.9898, 78.233))) * 43758.5453);
      float dy = (0.5 - abs(fract(cy) - 0.5)) * 0.42, dx = (0.5 - abs(fract(bu) - 0.5)) * 1.2;
      float joint = max(1.0 - smoothstep(0.011, 0.011 + fwv, dy), flatF * (1.0 - smoothstep(0.011, 0.011 + fwu, dx)));
      col *= mix(1.0, (0.97 + 0.06 * bh * flatF + 0.04 * step(0.86, bh) * flatF) * (1.0 - 0.16 * joint), kd);
    }
  }
  float s = uShade * uShadeScale;`);
  const BUF = {};
  const buf = m => (BUF[m] ??= { p: [], uv: [] });
  // quad frame (E, y, N) -> module-local space (E, y, -N): a proper rotation of world space (applied at the end)
  const L = (E, y, N) => [E, y, -N];
  const D = (dE, dy, dN) => [dE, dy, -dN];
  const Z2 = [0, 0];
  function tri(m, a, b, c, hint, ua = Z2, ub = Z2, uc = Z2) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, o = buf(m);
    if (hint && nx * hint[0] + ny * hint[1] + nz * hint[2] < 0) { o.p.push(...a, ...c, ...b); o.uv.push(...ua, ...uc, ...ub); }
    else { o.p.push(...a, ...b, ...c); o.uv.push(...ua, ...ub, ...uc); }
  }
  const quad4 = (m, a, b, c, d, hint, uv) => { tri(m, a, b, c, hint, uv?.[0], uv?.[1], uv?.[2]); tri(m, a, c, d, hint, uv?.[0], uv?.[2], uv?.[3]); };
  function addGeo(m, geo, mat4, uvScale = 0.0001) {
    const gg = (geo.index ? geo.toNonIndexed() : geo); if (mat4) gg.applyMatrix4(mat4);
    const p = gg.attributes.position.array, uv = gg.attributes.uv?.array, o = buf(m);
    for (let i = 0; i < p.length; i++) o.p.push(p[i]);
    if (uv) for (let i = 0; i < uv.length; i++) o.uv.push(uv[i] * uvScale); else for (let i = 0; i < p.length / 3; i++) o.uv.push(0, 0);
  }
  // axis-aligned box in quad frame (E0..E1, y0..y1, N0..N1); skip = faces to leave out ('b' bottom, 't' top)
  function box(m, E0, E1, y0, y1, N0, N1, skip = 'b') {
    const P = (e, y, n) => L(e, y, n);
    if (!skip.includes('t')) quad4(m, P(E0, y1, N0), P(E1, y1, N0), P(E1, y1, N1), P(E0, y1, N1), [0, 1, 0]);
    if (!skip.includes('b')) quad4(m, P(E0, y0, N0), P(E1, y0, N0), P(E1, y0, N1), P(E0, y0, N1), [0, -1, 0]);
    if (!skip.includes('n')) quad4(m, P(E0, y0, N1), P(E1, y0, N1), P(E1, y1, N1), P(E0, y1, N1), D(0, 0, 1));
    if (!skip.includes('s')) quad4(m, P(E0, y0, N0), P(E1, y0, N0), P(E1, y1, N0), P(E0, y1, N0), D(0, 0, -1));
    if (!skip.includes('e')) quad4(m, P(E1, y0, N0), P(E1, y0, N1), P(E1, y1, N1), P(E1, y1, N0), D(1, 0, 0));
    if (!skip.includes('w')) quad4(m, P(E0, y0, N0), P(E0, y0, N1), P(E0, y1, N1), P(E0, y1, N0), D(-1, 0, 0));
  }
  // collision: world segments from quad-frame points
  const seg = (E0, N0, E1, N1, r = 0) => { const a = Q(E0, N0), b = Q(E1, N1); addSeg(a[0], a[1], b[0], b[1], r); };
  const solid = (E0, E1, N0, N1) => { seg(E0, N0, E1, N0); seg(E1, N0, E1, N1); seg(E1, N1, E0, N1); seg(E0, N1, E0, N0); };

  // A face frame: x along the face from S to T (quad-frame [E, N]), y up, z out of the face (outward o).
  function frame(S, T, o) {
    const len = Math.hypot(T[0] - S[0], T[1] - S[1]), a = [(T[0] - S[0]) / len, (T[1] - S[1]) / len];
    const al = [a[0], 0, -a[1]], ol = [o[0], 0, -o[1]];
    if (-al[2] * ol[0] + al[0] * ol[2] < 0) return frame(T, S, o); // keep (along, up, out) right-handed
    const O = L(S[0], 0, S[1]);
    const f = (x, y, z) => [O[0] + al[0] * x + ol[0] * z, y, O[2] + al[2] * x + ol[2] * z];
    f.dir = (x, y, z) => [al[0] * x + ol[0] * z, y, al[2] * x + ol[2] * z];
    f.m = new THREE.Matrix4().makeBasis(new V3(...al), new V3(0, 1, 0), new V3(...ol)).setPosition(O[0], 0, O[2]);
    f.len = len; f.S = S; f.T = T;
    f.q = (x, z) => { const p = f(x, 0, z); return [p[0], -p[2]]; }; // back to quad-frame [E, N]
    return f;
  }
  // Round-arched opening outline (from its sill up and over), as a hole or a notch.
  const archPts = (c, r, s, b, seg = 10) => {
    const p = [[c - r, b]]; if (s > b) p.push([c - r, s]);
    for (let i = 1; i < seg; i++) { const t = Math.PI - Math.PI * i / seg; p.push([c + r * Math.cos(t), s + r * Math.sin(t)]); }
    if (s > b) p.push([c + r, s]); p.push([c + r, b]); return p;
  };
  // A wall slab in frame f between z = 0 (outer face) and z = -thick: outline x0..x1, yb..top (+ optional gable apex),
  // notched from below by arches whose sill is at yb, holed by openings above it. Faces in `face`, cut edges (arch
  // intrados, jambs) in `edge`, so the openings read as deep dressed-stone reveals.
  function slab(f, x0, x1, yb, top, { notches = [], holes = [], apex = null, thick = 0.7, face = 'sand', back = face, edge = 'light', seg = 10 } = {}) {
    const outline = [[x0, yb]];
    for (const o of [...notches].sort((a, b) => a.c - b.c)) outline.push(...archPts(o.c, o.r, o.s, yb, o.seg ?? seg));
    outline.push([x1, yb], [x1, top]); if (apex) outline.push(apex); outline.push([x0, top]);
    const hs = holes.map(o => o.rect ? [[o.c - o.r, o.b], [o.c + o.r, o.b], [o.c + o.r, o.s], [o.c - o.r, o.s]] : archPts(o.c, o.r, o.s, o.b, o.seg ?? seg).reverse());
    const all = [outline, ...hs].flat(), tris = THREE.ShapeUtils.triangulateShape(outline.map(p => new V2(...p)), hs.map(h => h.map(p => new V2(...p))));
    const out = f.dir(0, 0, 1), inn = f.dir(0, 0, -1);
    for (const [i, j, k] of tris) {
      tri(face, f(...all[i], 0), f(...all[j], 0), f(...all[k], 0), out);
      if (back) tri(back, f(...all[i], -thick), f(...all[j], -thick), f(...all[k], -thick), inn);
    }
    const ring = (pts, cw) => { // cut faces: outward normal of each edge is to the right of a CCW outline
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], q = pts[(i + 1) % pts.length], dx = q[0] - p[0], dy = q[1] - p[1];
        if (Math.abs(dy) < 1e-6 && (Math.abs(p[1] - top) < 1e-6)) continue;          // the top is under the roof
        const n = cw ? f.dir(-dy, dx, 0) : f.dir(dy, -dx, 0);
        quad4(edge, f(...p, 0), f(...q, 0), f(...q, -thick), f(...p, -thick), n);
      }
    };
    ring(outline, false); for (const h of hs) ring(h, true);
  }
  // Squat Romanesque column: square plinth, round shaft, cushion capital flaring to a square abacus.
  const colCache = new Map();
  function columnGeo(spring, capW, shaftR) {
    const k = `${spring}|${capW}|${shaftR}`; if (colCache.has(k)) return colCache.get(k);
    // (photos: a deep, wide capital, about twice the shaft, over a necking ring; a moulded base on a square plinth)
    const capH = Math.min(0.72, spring * 0.22), baseH = 0.36, sh = spring - capH - 0.16 - baseH - 0.14;
    const parts = [
      new THREE.BoxGeometry(shaftR * 2.7, baseH, shaftR * 2.7).translate(0, baseH / 2, 0),
      new THREE.CylinderGeometry(shaftR * 1.02, shaftR * 1.22, 0.14, 10, 1, true).translate(0, baseH + 0.07, 0),             // torus of the base
      new THREE.CylinderGeometry(shaftR * 0.9, shaftR, sh, 10, 1, true).translate(0, baseH + 0.14 + sh / 2, 0),
      new THREE.CylinderGeometry(shaftR * 1.08, shaftR * 1.08, 0.1, 10, 1, true).translate(0, spring - 0.16 - capH - 0.05, 0), // necking
      new THREE.CylinderGeometry(capW / 2 * Math.SQRT2, shaftR * 1.0, capH * 0.78, 4, 1, true).rotateY(Math.PI / 4).translate(0, spring - 0.16 - capH * 0.61, 0),
      new THREE.BoxGeometry(capW * 0.98, capH * 0.22, capW * 0.98).translate(0, spring - 0.16 - capH * 0.11, 0),            // carved band
      new THREE.BoxGeometry(capW + 0.08, 0.16, capW + 0.08).translate(0, spring - 0.08, 0),                                  // abacus
    ].map(g => { g.deleteAttribute('uv'); g.deleteAttribute('normal'); return g.index ? g.toNonIndexed() : g; });
    const g = ctx.mergeGeometries(parts); colCache.set(k, g); return g;
  }

  // Hanging arcade lantern (origin at the ceiling hook, hanging down): chain, a hipped iron cap with a finial, four
  // glass panes between iron corner posts, a tapered iron base. ~70 triangles.
  const LANTERN = (() => {
    const strip = g => { g.deleteAttribute('uv'); g.deleteAttribute('normal'); return g.index ? g.toNonIndexed() : g; };
    const iron = [
      new THREE.BoxGeometry(0.035, 0.6, 0.035).translate(0, -0.3, 0),
      new THREE.ConeGeometry(0.3, 0.24, 4, 1).rotateY(Math.PI / 4).translate(0, -0.72, 0),
      new THREE.BoxGeometry(0.4, 0.05, 0.4).translate(0, -0.85, 0),
      new THREE.CylinderGeometry(0.05, 0.19, 0.18, 4, 1).rotateY(Math.PI / 4).translate(0, -1.37, 0),
      new THREE.SphereGeometry(0.05, 5, 3).translate(0, -1.5, 0),
      ...[[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([a, b]) => new THREE.BoxGeometry(0.035, 0.44, 0.035).translate(a * 0.165, -1.08, b * 0.165)),
    ].map(strip);
    const glass = [new THREE.CylinderGeometry(0.21, 0.17, 0.42, 4, 1, true).rotateY(Math.PI / 4).translate(0, -1.08, 0)].map(strip);
    return { iron: ctx.mergeGeometries(iron), glass: ctx.mergeGeometries(glass) };
  })();

  // ------------------------------------------------------------------ arcades
  // An arcade run: arched face along S..T (quad frame), facing outward o, walkway `depth` deep behind it with a dark
  // timber ceiling. Columns at every bay line are collidable; the walkway is open.
  // A = { pitch, spring, capW, shaftR, top, ceil, thick, depth, ends: [extend start, extend end] (ceiling into corners),
  //       upper: window rows on the face above the arches (multi-storey ranges) }
  const INNER = { pitch: 4.05, spring: 3.0, capW: 0.98, shaftR: 0.27, top: 6.2, ceil: 5.25, thick: 0.75, depth: 4.0 };
  const COURT = { ...INNER, pitch: 3.85, spring: 2.95, top: 6.0, ceil: 5.15 };
  const FRONT = { ...INNER, pitch: 4.4, spring: 3.2, capW: 1.02, shaftR: 0.3, ceil: 5.6, thick: 0.85 };
  const BIG = { ...FRONT, pitch: 5.9, spring: 3.7, capW: 1.14, shaftR: 0.36, ceil: 7.0, thick: 1.0 };
  const solids = [];
  function arcade(S, T, o, A) {
    const f = frame(S, T, o), n = Math.max(1, Math.round(f.len / A.pitch)), p = f.len / n, r = (p - A.capW) / 2;
    const swapped = f.S[0] !== S[0] || f.S[1] !== S[1];
    const notches = []; for (let i = 0; i < n; i++) notches.push({ c: (i + 0.5) * p, r, s: A.spring });
    slab(f, 0, f.len, A.spring, A.top, { notches, thick: A.thick });
    for (const o of notches) addGeo('light', new THREE.RingGeometry(o.r + 0.02, o.r + 0.48, 10, 1, 0, Math.PI).translate(o.c, o.s, 0.04), f.m); // voussoirs
    // columns on the bay lines, half-piers at the ends
    const colG = columnGeo(A.spring, A.capW, A.shaftR);
    for (let i = 1; i < n; i++) {
      addGeo('light', colG.clone(), new THREE.Matrix4().multiplyMatrices(f.m, new THREE.Matrix4().makeTranslation(i * p, 0, -A.thick / 2)));
      const [E, N] = f.q(i * p, -A.thick / 2); seg(E, N, E, N, A.shaftR + 0.08);
    }
    for (const x of [0, f.len]) {
      const s = x ? -1 : 1, w = A.capW / 2;
      const a = f(x, 0, 0), b = f(x + s * w, 0, 0), c = f(x + s * w, 0, -A.thick), d = f(x, 0, -A.thick);
      const up = (P, y) => [P[0], y, P[2]];
      quad4('sand', a, b, up(b, A.spring), up(a, A.spring), f.dir(0, 0, 1));
      quad4('sand', b, c, up(c, A.spring), up(b, A.spring), f.dir(s, 0, 0));
      quad4('sand', c, d, up(d, A.spring), up(c, A.spring), f.dir(0, 0, -1));
      const [E0, N0] = f.q(x, 0), [E1, N1] = f.q(x + s * w, -A.thick); solid(Math.min(E0, E1), Math.max(E0, E1), Math.min(N0, N1), Math.max(N0, N1));
    }
    // walkway ceiling (boarded timber, the boards striped along the walk), from the back of the arches to the back wall
    const ends = A.ends ?? [0, 0], [e0, e1] = swapped ? [ends[1], ends[0]] : ends, x0 = -e0, x1 = f.len + e1;
    quad4('wood', f(x0, A.ceil, -A.thick), f(x1, A.ceil, -A.thick), f(x1, A.ceil, -A.depth), f(x0, A.ceil, -A.depth), [0, -1, 0], [[x0, 0], [x1, 0], [x1, 0], [x0, 0]]);
    // multi-storey ranges: close the ends of the space between the upper face and the block behind, above the ceiling,
    // or where the next range is lower you look into it and up through the one-sided roof at the sky
    if (A.upper) for (const [x, s] of [[0, -1], [f.len, 1]]) quad4('sand', f(x, A.ceil, -A.thick), f(x, A.ceil, -A.depth), f(x, A.top, -A.depth), f(x, A.top, -A.thick), f.dir(s, 0, 0));
    // the back wall of the walkway: sandstone, with a deep doorway or window in every other bay
    const zb = -A.depth + 0.04;
    quad4('sand', f(x0, 0, zb), f(x1, 0, zb), f(x1, A.ceil, zb), f(x0, A.ceil, zb), f.dir(0, 0, 1));
    for (let i = 0; i < n; i++) {
      const c = (i + 0.5) * p, door = i % 2 === 0, w = door ? 0.8 : 0.6, s0 = door ? 2.4 : 2.9, b = door ? 0 : 1.2;
      addGeo('dark', new THREE.ShapeGeometry(new THREE.Shape(archPts(c, w, s0, b, 6).map(q => new V2(...q)))).translate(0, 0, zb + 0.02), f.m);
      addGeo('light', new THREE.RingGeometry(w, w + 0.22, 6, 1, 0, Math.PI).translate(c, s0, zb + 0.03), f.m);
    }
    // the beams, one over every column and two between
    for (let i = 0; i <= 3 * n; i++) {
      const x = Math.min(f.len - 0.12, Math.max(0.12, i * p / 3)), big = i % 3 === 0, hw = big ? 0.13 : 0.08;
      box2(f, x - hw, x + hw, A.ceil - (big ? 0.3 : 0.18), A.ceil, -A.depth, -A.thick, 'wood');
    }
    // a wrought-iron lantern hanging in every bay
    const lz = -(A.thick + A.depth) / 2;
    for (let i = 0; i < n; i++) {
      const M = new THREE.Matrix4().multiplyMatrices(f.m, new THREE.Matrix4().makeTranslation((i + 0.5) * p, A.ceil - 0.3, lz));
      addGeo('dark', LANTERN.iron.clone(), M); addGeo('lamp', LANTERN.glass.clone(), M);
    }
    if (A.upper) upperWindows(f, n, p, A);
    // camera proxy (ceiling + face), cheap to raycast
    solids.push([f(0, 0, 0), f(f.len, 0, 0), f(f.len, A.top, 0), f(0, A.top, 0)], [f(x0, A.ceil, -A.thick), f(x1, A.ceil, -A.thick), f(x1, A.ceil, -A.depth), f(x0, A.ceil, -A.depth)]);
    return f;
  }
  // a box in a face frame (x along, z out), no bottom
  function box2(f, x0, x1, y0, y1, z0, z1, m) {
    const P = (x, y, z) => f(x, y, z);
    quad4(m, P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1), f.dir(0, 0, 1));
    quad4(m, P(x0, y0, z0), P(x1, y0, z0), P(x1, y1, z0), P(x0, y1, z0), f.dir(0, 0, -1));
    quad4(m, P(x0, y0, z0), P(x0, y0, z1), P(x0, y1, z1), P(x0, y1, z0), f.dir(-1, 0, 0));
    quad4(m, P(x1, y0, z0), P(x1, y0, z1), P(x1, y1, z1), P(x1, y1, z0), f.dir(1, 0, 0));
    quad4(m, P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1), [0, 1, 0]);
    quad4(m, P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1), [0, -1, 0]);
  }
  // Upper storey over a front arcade: per bay a group of tall windows with transoms (Jordan Hall / Bldg 160), a
  // dressed string course over the arches, and the eave cornice.
  function upperWindows(f, n, p, A) {
    const { per, w, y0, h, h2 } = A.upper, gap = 0.28, z = 0.04;
    for (let i = 0; i < n; i++) {
      const c = (i + 0.5) * p, W = per * w + (per - 1) * gap;
      for (let k = 0; k < per; k++) {
        const x = c - W / 2 + k * (w + gap);
        quad4('dark', f(x, y0, z), f(x + w, y0, z), f(x + w, y0 + h, z), f(x, y0 + h, z), f.dir(0, 0, 1));
        if (h2) quad4('dark', f(x, y0 + h + 0.3, z), f(x + w, y0 + h + 0.3, z), f(x + w, y0 + h + 0.3 + h2, z), f(x, y0 + h + 0.3 + h2, z), f.dir(0, 0, 1));
      }
      box2(f, c - W / 2 - 0.25, c + W / 2 + 0.25, y0 - 0.32, y0 - 0.05, 0, 0.18, 'light'); // sill
    }
    box2(f, 0, f.len, A.spring + p / 2 - A.capW / 2 + 0.75, A.spring + p / 2 - A.capW / 2 + 1.05, 0, 0.12, 'light'); // string course
  }

  // ------------------------------------------------------------------ roofs
  // Hipped (or gabled) clay-tile roof over a quad-frame rectangle: eave at the wall line, deep overhang with a
  // shadowed soffit, ridge along the long side. Tile channels: u = metres along each eave.
  function roof(E0, E1, N0, N1, eave, ridge, { over = 0.85, gable = false, pitchMax = 0.62, axis = null, gableWalls = true } = {}) {
    const W = E1 - E0, Dn = N1 - N0, alongE = axis ? axis === 'E' : W >= Dn, half = (alongE ? Dn : W) / 2;
    const rise = Math.min(ridge - eave, half * pitchMax), slope = rise / half, yE = eave - over * slope;
    const e0 = E0 - over, e1 = E1 + over, n0 = N0 - over, n1 = N1 + over, hs = half + over, top = eave + rise;
    const V = (e, y, n) => L(e, y, n);
    let r0, r1;
    if (alongE) { const nm = (N0 + N1) / 2; r0 = [gable ? e0 : e0 + hs, nm]; r1 = [gable ? e1 : e1 - hs, nm]; }
    else { const em = (E0 + E1) / 2; r0 = [em, gable ? n0 : n0 + hs]; r1 = [em, gable ? n1 : n1 - hs]; }
    const R0 = V(r0[0], top, r0[1]), R1 = V(r1[0], top, r1[1]);
    const c = [V(e0, yE, n0), V(e1, yE, n0), V(e1, yE, n1), V(e0, yE, n1)];
    const uvE = P => [P[0], 0], uvN = P => [-P[2], 0];
    if (alongE) {
      quad4('tile', c[0], c[1], R1, R0, D(0, 1, -1), [uvE(c[0]), uvE(c[1]), uvE(R1), uvE(R0)]);
      quad4('tile', c[3], c[2], R1, R0, D(0, 1, 1), [uvE(c[3]), uvE(c[2]), uvE(R1), uvE(R0)]);
      if (!gable) { tri('tile', c[0], c[3], R0, D(-1, 1, 0), uvN(c[0]), uvN(c[3]), uvN(R0)); tri('tile', c[1], c[2], R1, D(1, 1, 0), uvN(c[1]), uvN(c[2]), uvN(R1)); }
      else if (gableWalls) for (const [e, s] of [[E0, -1], [E1, 1]]) tri('sand', V(e, eave, N0), V(e, eave, N1), V(e, top, (N0 + N1) / 2), D(s, 0, 0));
      if (gable) for (const [e, s] of [[e0, -1], [e1, 1]]) for (const [a, b] of [[c[0], R0], [c[3], R0]]) { const A = [e, a[1], a[2]], Bq = [e, b[1], b[2]]; quad4('tile', [A[0], A[1] - 0.3, A[2]], [Bq[0], Bq[1] - 0.3, Bq[2]], Bq, A, D(s, 0, 0)); }
    } else {
      quad4('tile', c[0], c[3], R1, R0, D(-1, 1, 0), [uvN(c[0]), uvN(c[3]), uvN(R1), uvN(R0)]);
      quad4('tile', c[1], c[2], R1, R0, D(1, 1, 0), [uvN(c[1]), uvN(c[2]), uvN(R1), uvN(R0)]);
      if (!gable) { tri('tile', c[0], c[1], R0, D(0, 1, -1), uvE(c[0]), uvE(c[1]), uvE(R0)); tri('tile', c[3], c[2], R1, D(0, 1, 1), uvE(c[3]), uvE(c[2]), uvE(R1)); }
      else if (gableWalls) for (const [nn, s] of [[N0, -1], [N1, 1]]) tri('sand', V(E0, eave, nn), V(E1, eave, nn), V((E0 + E1) / 2, top, nn), D(0, 0, s));
      if (gable) for (const [nn, s] of [[n0, -1], [n1, 1]]) for (const a of [c[0], c[1]]) { const A = [a[0], a[1], -nn], Bq = [R0[0], R0[1], -nn]; quad4('tile', [A[0], A[1] - 0.3, A[2]], [Bq[0], Bq[1] - 0.3, Bq[2]], Bq, A, D(0, 0, s)); }
    }
    // soffit (the dark band under the eaves) and a tile fascia
    const w = [V(E0, yE, N0), V(E1, yE, N0), V(E1, yE, N1), V(E0, yE, N1)];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      if (gable && (alongE ? i % 2 === 1 : i % 2 === 0)) continue;
      quad4('dark', c[i], c[j], w[j], w[i], [0, -1, 0]);
      const lo = (P) => [P[0], P[1] - 0.28, P[2]];
      const mid = [(c[i][0] + c[j][0]) / 2 - (w[i][0] + w[j][0]) / 2, 0, (c[i][2] + c[j][2]) / 2 - (w[i][2] + w[j][2]) / 2];
      quad4('tile', lo(c[i]), lo(c[j]), c[j], c[i], mid);
    }
    if (alongE) roofSolids.push([c[0], c[1], R1, R0], [c[3], c[2], R1, R0], [c[0], c[3], R0], [c[1], c[2], R1]);
    else roofSolids.push([c[0], c[3], R1, R0], [c[1], c[2], R1, R0], [c[0], c[1], R0], [c[3], c[2], R1]);
  }
  const roofSolids = [];

  // ------------------------------------------------------------------ enclosed ranges (addBuilding: walls, windows, collision)
  const base = { ...ctx.defaultStyle(quad), wall: '#cdb085', roof: '#ad5538', trim: '#dcc6a0', glass: '#3a3c46', roofShape: 'hip', eave: 0.8,
    base: { h: 0.9, col: '#b39466' }, cornice: { h: 0.45, col: '#d9c29a' }, ground: 'same', arcade: null, floors: null };
  const ONE = { ...base, win: { type: 'arched', w: 1.1, h: 2.1, sp: 4.2, sill: 1.0 }, floorH: 7 };
  const TWO = { ...base, win: { type: 'arched', w: 1.2, h: 2.3, sp: 4.2, sill: 1.1 }, floorH: 5.4 };
  const BLANK = { ...base, win: { type: 'none', w: 1, h: 1, sp: 4, sill: 1 }, floorH: 30, base: null, cornice: null };
  const core = (E0, E1, N0, N1, h, S = ONE) => addBuilding([qRect(E0, E1, N0, N1)], h, S, { ground: g0, roof: 'none' });

  // ------------------------------------------------------------------ the Main Quad, east half then mirrored west
  // (s = +1 east, -1 west). Coordinates are the OSM ring's corners in the quad frame; heights are LiDAR.
  const X = (s, a, b) => s > 0 ? [a, b] : [-b, -a];
  for (const s of [1, -1]) {
    const R = (a, b, n0, n1, eave, ridge, o) => { const [e0, e1] = X(s, a, b); roof(e0, e1, n0, n1, eave, ridge, o); };
    const C = (a, b, n0, n1, h, S) => { const [e0, e1] = X(s, a, b); core(e0, e1, n0, n1, h, S); };
    const P = (E, N) => [s * E, N];
    // Inner Quad arcades round the court (court: E ±88.4, N ±36.6)
    arcade(P(11, 36.6), P(88.4, 36.6), [0, -1], { ...INNER, ends: [0, 4] });                                // north side
    arcade(P(88.4, 8.5), P(88.4, 36.6), [-s, 0], { ...INNER, ends: [0, 4] });                          // east side, north of the gate
    arcade(P(88.4, -36.6), P(88.4, -6.4), [-s, 0], { ...INNER, ends: [4, 0] });                        // east side, south of the gate
    arcade(P(13.6, -36.6), P(88.4, -36.6), [0, 1], { ...INNER, ends: [0, 4] });                               // south side, from the church
    for (const N of [36.6, -36.6]) { // corner piers where the court arcades turn
      const [e0, e1] = X(s, 88.4, 88.4 + INNER.thick), n0 = N > 0 ? N : N - INNER.thick, n1 = N > 0 ? N + INNER.thick : N;
      box('sand', e0, e1, 0, INNER.top, n0, n1, 'b'); solid(e0, e1, n0, n1);
    }
    // north range: arcade strip + the four blocks behind it (yards between them)
    C(23.6, 92.4, 40.6, 44.5, 6.2); R(11, 88.4, 36.6, 44.5, 6.2, 9.6);
    C(11, 19.6, 40.3, 40.8, 6.2, BLANK);                                                           // spine wall of the double arcade by the gate
    arcade(P(11, 44.5), P(19.6, 44.5), [0, 1], { ...COURT, depth: 3.7, ends: [0, 4] });                    // court-side arcade by the gate
    C(27.3, 60, 44.5, 59.5, 6.3); R(27.3, 60, 44.5, 59.5, 6.3, 12.0);
    C(67.7, 90.5, 44.5, 59.5, 6.2); R(67.7, 90.5, 44.5, 59.5, 6.2, 11.4);
    // Memorial Court side arcade (arches face the court)
    arcade(P(19.6, 44.5), P(19.6, 117.9), [-s, 0], { ...COURT, ends: [4, 0] });
    C(23.6, 27.3, 44.5, 117.9, 6.0); R(19.6, 27.3, 44.5, 117.9, 6.0, 9.4);
    // front (Oval) range: 1-storey link, 2-storey block, the big block (Bldg 160 E / Jordan Hall W), the corner
    arcade(P(14.1, 125.7), P(27.3, 125.7), [0, 1], { ...FRONT, top: 6.5, depth: 3.8 });
    C(14.1, 27.3, 117.9, 121.9, 6.5); R(14.1, 27.3, 117.9, 125.7, 6.5, 10.8);
    arcade(P(27.3, 125.7), P(56.8, 125.7), [0, 1], { ...FRONT, top: 11.2, upper: { per: 3, w: 0.95, y0: 7.3, h: 2.2, h2: 0.8 } });
    C(27.3, 56.8, 98.4, 121.7, 11.2, TWO); R(27.3, 56.8, 98.4, 125.7, 11.2, 17.0);
    arcade(P(56.8, 125.7), P(110, 125.7), [0, 1], { ...BIG, top: 13.2, upper: { per: 4, w: 0.95, y0: 8.6, h: 2.5, h2: 0.9 } });
    C(56.8, 110, 98.4, 121.7, 13.2, TWO); R(56.8, 110, 98.4, 125.7, 13.2, 21.2);
    arcade(P(110, 125.7), P(133, 125.7), [0, 1], { ...FRONT, top: 11.0, upper: { per: 3, w: 0.95, y0: 7.3, h: 2.2, h2: 0.8 } });
    C(110, 142, 98.4, 121.7, 11.0, TWO); C(133, 142, 121.7, 125.7, 11.0, TWO); R(110, 142, 98.4, 125.7, 11.0, 16.8);
    C(29.7, 54, 83.1, 98.4, 10.5, TWO); R(29.7, 54, 83.1, 98.4, 10.5, 16.2);                      // rear wings into the front yards
    C(70.4, 93.1, 76.7, 98.4, 9.5, TWO); R(70.4, 93.1, 76.7, 98.4, 9.5, 15.0);
    C(120.5, 142, 71.4, 98.4, 10.5, TWO); R(120.5, 142, 71.4, 98.4, 10.5, 16.5);                // History / Math corner wing
    C(134, 142, 44.5, 71.4, 6.0); R(134, 142, 44.5, 71.4, 6.0, 8.2);
    // Memorial Arch stump (the arch fell in 1906; its bases were capped with tile)
    C(6.1, 14.1, 116.5, 127, 8.6, BLANK); R(6.1, 14.1, 116.5, 127, 8.6, 11.0, { over: 0.7, pitchMax: 0.5 });
    box2(frame(P(6.1, 127), P(14.1, 127), [0, 1]), -0.15, 8.15, 6.9, 7.25, 0, 0.15, 'light');
    // side ranges: inner (with the court arcade) and outer, split by the gate passage; links between the light wells
    C(92.4, 111, 8.5, 44.5, 6.3); R(88.4, 111, 8.5, 44.5, 6.3, 11.8);
    C(92.4, 111, -43, -6.4, 6.3); R(88.4, 111, -43, -6.4, 6.3, 12.0);
    C(119, 142, 7.8, 44.5, 6.2); R(119, 142, 7.8, 44.5, 6.2, 11.4);
    C(119, 142, -42.7, -6.4, 6.2); R(119, 142, -42.7, -6.4, 6.2, 11.6);
    for (const [n0, n1] of [[36.4, 44.5], [7.8, 15.5], [-14.2, -6.4], [-43, -35.4]]) { C(111, 119, n0, n1, 5.6); R(111, 119, n0, n1, 5.6, 7.6); }
    gatehouse(s);
    // south range: arcade strip past the church, blocks behind, Engineering / Geology Corner back blocks
    C(13.6, 92.4, -43, -40.6, 6.2); R(14.4, 88.4, -43, -36.6, 6.2, 9.0);
    C(25.3, 60, -58.7, -43, 6.4); R(25.3, 60, -58.7, -43, 6.4, 11.9);
    C(67.7, 90.3, -58, -43, 6.4); R(67.7, 90.3, -58, -43, 6.4, 11.6);
    C(120.8, 141.6, -117, -62.8, 10.8, TWO); R(120.8, 141.6, -117, -62.8, 10.8, 16.8);
    C(102.3, 120.8, -117, -90.7, 10.8, TWO); R(102.3, 120.8, -117, -90.7, 10.8, 16.4);
    C(67.8, 90.1, -117, -94.5, 6.4); R(67.8, 90.1, -117, -94.5, 6.4, 11.1);
    C(90.1, 102.3, -117, -109.5, 6.0); R(90.1, 102.3, -117, -109.5, 6.0, 8.0);
    C(134, 141.6, -62.8, -42.7, 6.4); R(134, 141.6, -62.8, -42.7, 6.4, 8.4);
  }
  mainGate();
  // The terrace balustrade along the Oval front (urns on the posts), with gaps where the walks come up to the arcade.
  for (const s of [1, -1]) for (const [a, b] of [[28, 56], [62, 104], [110, 134]]) {
    const [e0, e1] = s > 0 ? [a, b] : [-b, -a], N = 130.2;
    box('light', e0, e1, 0, 0.32, N - 0.35, N + 0.35, 'b');
    box('sand', e0 + 0.1, e1 - 0.1, 0.32, 0.78, N - 0.18, N + 0.18, 'bt');
    box('light', e0, e1, 0.78, 0.95, N - 0.3, N + 0.3, 'b');
    const n = Math.round((e1 - e0) / 5.6);
    for (let i = 0; i <= n; i++) {
      const E = e0 + (e1 - e0) * i / n; box('light', E - 0.3, E + 0.3, 0, 1.05, N - 0.33, N + 0.33, 'b');
      if (i % 2 === 0) { addGeo('light', new THREE.CylinderGeometry(0.28, 0.14, 0.55, 8).translate(E, 1.33, -N)); addGeo('light', new THREE.SphereGeometry(0.3, 8, 5).translate(E, 1.62, -N)); }
    }
    seg(e0, N, e1, N, 0.3);
  }
  // The Oval-front terrace: the front arcade walk and the balustrade stand on a stone platform at the Quad's floor
  // level; its retaining wall drops ~1.4 m to the Oval-side apron (graded down in stanford.js, after the building
  // pads). Broad steps come down in the balustrade's gaps: the main flight before Memorial Court, side flights to
  // Wallenberg Hall / Bldg 420 (E ±59) and at E ±107. Step tops are walkable through the landmark overlay.
  {
    const WN = 130.6, TOP = 0.04, Eend = 142.5, WQ = Q(0, 146), LOW = Math.min(-0.6, ctx.heightAt(WQ[0], WQ[1]) - g0);
    const R = Math.max(3, Math.round((TOP - LOW) / 0.17)), rise = (TOP - LOW) / R, tr = 0.42, run = (R - 1) * tr, BOT = LOW - 0.35;
    const flights = [[-28, 28], [56, 62], [104, 110], [-62, -56], [-110, -104]];
    box('sand', -Eend, Eend, BOT, TOP, 125.7, WN, 'bts');                                            // retaining wall + ends
    quad4('light', L(-Eend, TOP, 125.7), L(Eend, TOP, 125.7), L(Eend, TOP, WN), L(-Eend, TOP, WN), [0, 1, 0]); // terrace paving
    const solidSpans = [[-Eend, -110], [-104, -62], [-56, -28], [28, 56], [62, 104], [110, Eend]];
    for (const [a, b] of solidSpans) { box('light', a, b, TOP - 0.1, TOP + 0.08, WN - 0.3, WN + 0.14, 'b'); seg(a, WN + 0.1, b, WN + 0.1); } // coping
    for (const e of [-Eend, Eend]) seg(e, 125.7, e, WN);
    for (const [a, b] of flights) {
      for (let k = 1; k < R; k++) box('light', a, b, BOT, TOP - k * rise, WN + (k - 1) * tr, WN + k * tr, 'bs');
      for (const [e, sd] of [[a, -1], [b, 1]]) { // sloped cheek walls, flush with the flight's ends
        const i0 = e - (sd < 0 ? 0.55 : 0), i1 = e + (sd > 0 ? 0.55 : 0), n1 = WN + run + 0.3, yT0 = TOP + 0.5, yT1 = LOW + 0.3;
        for (const [E, s2] of [[i0, -1], [i1, 1]]) quad4('sand', L(E, BOT, WN), L(E, BOT, n1), L(E, yT1, n1), L(E, yT0, WN), D(s2, 0, 0));
        quad4('light', L(i0, yT0, WN), L(i1, yT0, WN), L(i1, yT1, n1), L(i0, yT1, n1), [0, 1, 0]);
        quad4('sand', L(i0, BOT, n1), L(i1, BOT, n1), L(i1, yT1, n1), L(i0, yT1, n1), D(0, 0, 1));
        seg((i0 + i1) / 2, WN, (i0 + i1) / 2, n1, 0.28);
      }
    }
  }
  // Rodin's Burghers of Calais (Stanford cast, 1985), in Memorial Court EAST of the axis walk, ~16 m in front of the
  // main gate (the left side as you walk in from the Oval). Unlike the Calais/London groups, Stanford shows the six
  // figures spread out, each on its own low bronze base, on a cobbled rectangle (~6.3 x 9 m, set at 45 deg, long side
  // along the diagonal walk). Spot and spacing from OSM node 5648594207 and Esri World Imagery (z20, corrected by the
  // axis walk), poses from Commons photos ("Stanford University, Burghers of Calais, May 28, 2023 - 71.jpg",
  // "BURGHERS OF CALAIS STATUES AT STANFORD UNIVERSITY.jpg"). Hand-modelled low-poly (no permissively licensed scan
  // could be downloaded without an account): ~320 tris a figure incl. base, 1.9k total, flat-shaded, one bronze draw call.
  {
    MAT.bronze ??= styleMat('#2b2620', '#6a5a3e', g0, g0 + 2.3, { shadeScale: 0.45 });
    MAT.cobble ??= styleMat('#8f8a80', '#a8a296', g0, g0 + 1, { shadeScale: 0.8 });       // grey granite setts
    const cE = 8.6, cN = 60.8, s2 = Math.SQRT1_2;
    { // cobbled rectangle: long axis along (E+, N-), raised a hair over the lawn
      const at = (u, v) => L(cE + (u - v) * s2, 0.035, cN + (-u - v) * s2), U = 4.5, W = 3.15;
      quad4('cobble', at(-U, -W), at(U, -W), at(U, W), at(-U, W), [0, 1, 0]);
    }
    const V = THREE.Vector3, up = new V(0, 1, 0);
    const limb = (parts, a, b, r0, r1) => { // tapered 5-sided bar from a to b
      const A = new V(...a), d = new V(...b).sub(A), len = d.length();
      const g = new THREE.CylinderGeometry(r1, r0, len, 5).translate(0, len / 2, 0);
      parts.push(g.applyMatrix4(new THREE.Matrix4().compose(A, new THREE.Quaternion().setFromUnitVectors(up, d.normalize()), new V(1, 1, 1))));
    };
    const ball = (parts, p, r, sy = 1.15) => parts.push(new THREE.IcosahedronGeometry(r, 0).scale(1, sy, 1).translate(...p));
    // pose: arms as [shoulder->elbow->hand] in the upright figure frame (x right, y up, z = facing), lean = forward bow
    const sh = 1.5, SL = [0.23, sh, 0], SR = [-0.23, sh, 0];
    const POSES = {
      eustache: { lean: 0.32, head: 0.12, arms: [[SL, [0.27, 1.12, 0.06], [0.24, 0.78, 0.1]], [SR, [-0.27, 1.12, 0.06], [-0.24, 0.78, 0.1]]] },          // old, arms hanging, deep bow
      jeanAire: { lean: 0.06, head: 0.02, key: true, arms: [[SL, [0.25, 1.16, 0.14], [0.06, 1.02, 0.3]], [SR, [-0.25, 1.16, 0.14], [-0.06, 1.02, 0.3]]] }, // upright, the key in both hands
      pierre: { lean: 0.14, head: 0.1, stride: 1, arms: [[SL, [0.33, 1.25, 0.2], [0.14, 1.7, 0.22]], [SR, [-0.27, 1.14, 0.0], [-0.26, 0.8, 0.06]]] },      // turning, hand raised to the face
      jacques: { lean: 0.16, head: 0.08, stride: -1, arms: [[SL, [0.27, 1.12, 0.05], [0.25, 0.8, 0.08]], [SR, [-0.32, 1.2, 0.22], [-0.4, 1.02, 0.55]]] },   // arm out, gesturing
      andrieu: { lean: 0.42, head: 0.16, arms: [[SL, [0.36, 1.48, 0.28], [0.08, 1.72, 0.28]], [SR, [-0.36, 1.48, 0.28], [-0.08, 1.72, 0.28]]] },        // hands clutching his head
      fiennes: { lean: 0.04, head: 0.0, stride: 1, arms: [[SL, [0.5, 1.2, 0.1], [0.66, 1.0, 0.32]], [SR, [-0.5, 1.2, 0.1], [-0.66, 1.0, 0.32]]] },     // young, arms open
    };
    const ROBE = [[0.0, 0.0], [0.33, 0.02], [0.3, 0.3], [0.25, 0.85], [0.24, 1.25], [0.27, 1.45], [0.17, 1.56], [0.07, 1.6]]; // lathe profile [r, y]
    function burgher(pose, E, N, a, k) {
      const P = POSES[pose], parts = [];
      const robe = new THREE.LatheGeometry(ROBE.map(([r, y]) => new V2(r, y)), 7).scale(1, 1, 0.72), rp = robe.attributes.position.array;
      for (let i = 0; i < rp.length; i += 3) { const n = Math.sin(rp[i] * 37.1 + rp[i + 1] * 11.3 + k * 91) * Math.cos(rp[i + 2] * 29.7 + k * 13); rp[i] *= 1 + 0.16 * n; rp[i + 2] *= 1 - 0.12 * n; } // drapery folds
      parts.push(robe);                                                                                           // robe, flattened front-back
      parts.push(new THREE.CylinderGeometry(0.06, 0.07, 0.12, 5).translate(0, 1.63, 0.02));                      // neck
      ball(parts, [0, 1.76, 0.03 + P.head], 0.13);                                                                // head
      for (const [s, e, h] of P.arms) { limb(parts, s, e, 0.1, 0.085); limb(parts, e, h, 0.08, 0.06); ball(parts, h, 0.08, 1.3); }
      for (const x of [0.11, -0.11]) {                                                                           // bare feet, one forward if striding
        const f = P.stride && Math.sign(x) === P.stride ? 0.24 : 0.12;
        parts.push(new THREE.BoxGeometry(0.1, 0.07, 0.24).translate(x, 0.035, f));
      }
      if (P.stride) limb(parts, [0.11 * P.stride, 0.0, 0.24], [0.06 * P.stride, 0.7, 0.05], 0.06, 0.09);            // the striding shin out of the robe
      if (P.key) parts.push(new THREE.BoxGeometry(0.05, 0.62, 0.05).translate(0, 0.74, 0.3));                    // Jean d'Aire's city key
      parts.push(new THREE.CylinderGeometry(0.5, 0.56, 0.12, 6).scale(1.15, 1, 0.9).translate(0, -0.06, 0.02)); // low bronze base
      const m = new THREE.Matrix4().makeRotationY(a).setPosition(E, 0.18, -N), hs = k;
      for (const g0_ of parts) {
        const g = g0_.index ? g0_.toNonIndexed() : g0_, p = g.attributes.position.array;
        for (let i = 0; i < p.length; i += 3) { const t = Math.max(0, p[i + 1] - 0.4) / 1.4; p[i + 2] += P.lean * t * t; } // bow forward
        g.scale(hs, hs, hs); addGeo('bronze', g, m);
      }
      seg(E, N, E, N, 0.5);
    }
    // [pose, E, N, facing a (0 = toward the gate, PI = toward the Oval)], positions from the aerial
    for (const [pose, E, N, a, k] of [['eustache', 5.9, 59.6, 2.6, 1.08], ['jeanAire', 8.0, 60.7, 3.0, 1.1], ['pierre', 9.2, 62.3, -2.4, 1.12],
      ['jacques', 11.6, 60.5, -2.0, 1.1], ['andrieu', 8.2, 57.7, 2.2, 1.06], ['fiennes', 10.8, 58.5, -2.8, 1.1]]) burgher(pose, E, N, a, k);
  }

  // Gatehouse over each side passage (E 88.4..97): a square stone tower, one big arch through it, a blind arcade
  // frieze under a hipped tile cap (LiDAR eave 14.7, top 17.7).
  function gatehouse(s) {
    const E0 = s > 0 ? 88.4 : -97, E1 = s > 0 ? 97 : -88.4, N0 = -6.4, N1 = 8.5, H = 14.8, t = 1.2;
    const nc = (N0 + N1) / 2, r = 3.3, spring = 4.7;
    for (const [E, o] of [[E0, -1], [E1, 1]]) {
      const f = frame([E, N0], [E, N1], [o, 0]);
      const cx = Math.abs(nc - f.S[1]);
      slab(f, 0, N1 - N0, 0, H, { notches: [{ c: cx, r, s: spring, seg: 14 }], thick: t });
      addGeo('light', new THREE.RingGeometry(r + 0.02, r + 0.75, 14, 1, 0, Math.PI).translate(cx, spring, 0.05), f.m);
      box2(f, -0.1, N1 - N0 + 0.1, 11.0, 11.35, 0, 0.14, 'light');                              // string course
      for (let i = 0; i < 11; i++) { // blind arcade frieze
        const c = 0.9 + i * (N1 - N0 - 1.8) / 10, w = 0.34;
        const sh = new THREE.Shape(archPts(c, w, 13.6, 11.7, 6).map(p => new V2(...p)));
        const geo = new THREE.ShapeGeometry(sh); geo.translate(0, 0, 0.03);
        addGeo('dark', geo, f.m);
      }
    }
    for (const [N, o] of [[N0, -1], [N1, 1]]) { // side walls of the passage (abut the ranges)
      const f = frame([E0, N], [E1, N], [0, o]);
      // the court walkway runs on through the tower: an arched passage in each side wall on its line
      const wE = s * 90.95, wr = 1.33, wc = Math.abs(wE - f.S[0]);
      slab(f, 0, E1 - E0, 0, H, { notches: [{ c: wc, r: wr, s: 2.9, seg: 10 }], thick: t });
      addGeo('light', new THREE.RingGeometry(wr + 0.02, wr + 0.45, 10, 1, 0, Math.PI).translate(wc, 2.9, 0.04), f.m);
      box2(f, -0.1, E1 - E0 + 0.1, 11.0, 11.35, 0, 0.14, 'light');
      for (let i = 0; i < 6; i++) { const c = 0.9 + i * (E1 - E0 - 1.8) / 5; addGeo('dark', new THREE.ShapeGeometry(new THREE.Shape(archPts(c, 0.34, 13.6, 11.7, 6).map(p => new V2(...p)))).translate(0, 0, 0.03), f.m); }
      for (const n of [N, N - o * t]) { seg(E0, n, wE - wr, n); seg(wE + wr, n, E1, n); }
    }
    quad4('dark', L(E0, spring + r, N0 + t), L(E1, spring + r, N0 + t), L(E1, spring + r, N1 - t), L(E0, spring + r, N1 - t), [0, -1, 0]);
    roof(E0, E1, N0, N1, H, 17.7, { over: 0.9, pitchMax: 0.75 });
    for (const E of [E0, E1]) { seg(E, N0, E, nc - r); seg(E, nc + r, E, N1); }
  }

  // The main gate between Memorial Court and the Inner Quad: a gabled pavilion pierced by three arches (the centre one
  // taller), a medallion over the centre, gables to both courts.
  function mainGate() {
    const E0 = -11, E1 = 11, N0 = 36.6, N1 = 44.5, eave = 6.6, apex = 11.0, t = 1.0;
    const ops = [{ c: 11, r: 2.75, s: 3.7 }, { c: 4.4, r: 1.75, s: 2.8 }, { c: 17.6, r: 1.75, s: 2.8 }];
    for (const [N, o] of [[N0, -1], [N1, 1]]) {
      const f = frame([E0, N], [E1, N], [0, o]);
      slab(f, 0, 22, 0, eave, { notches: ops.map(q => ({ ...q, seg: 12 })), apex: [11, apex], thick: t });
      for (const q of ops) addGeo('light', new THREE.RingGeometry(q.r + 0.02, q.r + (q.r > 2 ? 0.7 : 0.5), 12, 1, 0, Math.PI).translate(q.c, q.s, 0.05), f.m);
      addGeo('light', new THREE.CircleGeometry(0.9, 14).translate(11, 8.2, 0.06), f.m);       // medallion
      box2(f, -0.2, 22.2, eave - 0.35, eave, 0, 0.18, 'light');
    }
    // tunnels: walls between the arches and a ceiling
    // The Inner Quad's north walkway runs on through the gate (photos: the arcade goes all the way round the court), so
    // each wall between the arches is pierced by an arched passage on the walkway line (N 37.65..40.55).
    const pc = 39.1, pr = 1.45, ps = 2.9;
    for (const [a, b] of [[-11, -8.35], [-4.85, -2.75], [2.75, 4.85], [8.35, 11]]) {
      const f = frame([b, N0 + t], [b, N1 - t], [1, 0]);
      slab(f, 0, f.len, 0, 6.5, { notches: [{ c: Math.abs(pc - f.S[1]), r: pr, s: ps, seg: 10 }], thick: b - a });
      solid(a, b, pc + pr, N1); solid(a, b, N0, pc - pr);
    }
    quad4('dark', L(-2.75, 6.45, N0 + t), L(2.75, 6.45, N0 + t), L(2.75, 6.45, N1 - t), L(-2.75, 6.45, N1 - t), [0, -1, 0]);
    for (const a of [-1, 1]) quad4('dark', L(a * 8.35, 4.55, N0 + t), L(a * 4.85, 4.55, N0 + t), L(a * 4.85, 4.55, N1 - t), L(a * 8.35, 4.55, N1 - t), [0, -1, 0]);
    roof(E0, E1, N0, N1, eave, apex, { gable: true, axis: 'N', over: 0.6, pitchMax: 0.42, gableWalls: false });
  }

  // ------------------------------------------------------------------ Memorial Church
  memorialChurch();
  function memorialChurch() {
    const CH = { ...base, wall: '#cdb085', win: { type: 'arched', w: 1.5, h: 4.2, sp: 5.2, sill: 9.8 }, floorH: 30 };
    const CHL = { ...CH, win: { type: 'arched', w: 1.3, h: 3.0, sp: 4.4, sill: 3.5 } };
    // nave (behind the facade slab), aisles, crossing, transepts with apsidal ends, chancel apse, the round room
    core(-10, 10, -64.5, -38.1, 16.5, CH); roof(-10, 10, -64.5, -38.7, 16.5, 22.0, { gable: true, axis: 'N', over: 0.5, gableWalls: false });
    for (const s of [-1, 1]) {
      const [a, b] = s > 0 ? [10, 13.4] : [-13.4, -10];
      core(a, b, -61, -38.1, 9.6, CHL);
      lean(a, b, -61, -38.6, s, 9.6, 12.4);
    }
    core(-10.5, 10.5, -85, -64.5, 21, BLANK); roof(-10.5, 10.5, -85, -64.5, 21, 27.8, { over: 0.6, pitchMax: 0.75 });
    for (const s of [-1, 1]) {
      const [a, b] = s > 0 ? [10.5, 17.5] : [-17.5, -10.5];
      core(a, b, -83, -66, 16.5, CH); roof(a, b, -83, -66, 16.5, 21.2, { gable: true, axis: 'E', over: 0.5, gableWalls: false });
      apse(s * 17.5, -74.5, 8.5, s, 16.5, 21.2, CH);
    }
    core(-8.6, 8.6, -88, -85, 15.5, CH); // chancel bay: gabled at the apse's pitch, ridge running into its half-cone
    roof(-8.6, 8.6, -88, -85, 15.5, 19.5, { gable: true, axis: 'N', over: 0.6, gableWalls: false });
    apse(0, -88, 8.6, null, 15.5, 19.5, CH);
    roundRoom(-21.5, -90.2, 4.9, 8.5, 11.5);
    churchFront();
  }
  // lean-to aisle roof sloping away from the nave
  function lean(E0, E1, N0, N1, s, lo, hi) {
    const eIn = s > 0 ? E0 : E1, eOut = s > 0 ? E1 + 0.6 : E0 - 0.6, yOut = lo - 0.3;
    quad4('tile', L(eIn, hi, N0), L(eIn, hi, N1), L(eOut, yOut, N1), L(eOut, yOut, N0), D(s, 2, 0), [[-N0, 0], [-N1, 0], [-N1, 0], [-N0, 0]].map(([u]) => [-u, 0]));
    quad4('dark', L(s > 0 ? E1 : E0, yOut, N0), L(s > 0 ? E1 : E0, yOut, N1), L(eOut, yOut, N1), L(eOut, yOut, N0), [0, -1, 0]);
  }
  // semicircular apse: polygon walls by addBuilding, half-cone tile roof
  function apse(cE, cN, r, s, eave, top, S) {
    const seg = 10, ring = [], a0 = s == null ? Math.PI : (s > 0 ? -Math.PI / 2 : Math.PI / 2);
    for (let i = 0; i <= seg; i++) { const a = a0 + Math.PI * i / seg; ring.push([cE + Math.cos(a) * r, cN + Math.sin(a) * r]); }
    addBuilding([ring.map(([e, n]) => Q(e, n))], eave, S, { ground: g0, roof: 'none' });
    const ro = r + 0.6, yE = eave - 0.6 * (top - eave) / r;
    for (let i = 0; i < seg; i++) {
      const a = a0 + Math.PI * i / seg, b = a0 + Math.PI * (i + 1) / seg;
      const A = L(cE + Math.cos(a) * ro, yE, cN + Math.sin(a) * ro), Bp = L(cE + Math.cos(b) * ro, yE, cN + Math.sin(b) * ro), T = L(cE, top, cN);
      const m = (a + b) / 2; tri('tile', A, Bp, T, D(Math.cos(m), 1, Math.sin(m)), [ro * a, 0], [ro * b, 0], [ro * m, 0]);
      quad4('dark', A, Bp, L(cE + Math.cos(b) * r, yE, cN + Math.sin(b) * r), L(cE + Math.cos(a) * r, yE, cN + Math.sin(a) * r), [0, -1, 0]);
    }
  }
  function roundRoom(cE, cN, r, eave, top) {
    const seg = 14, ring = [];
    for (let i = 0; i < seg; i++) { const a = i / seg * Math.PI * 2; ring.push(Q(cE + Math.cos(a) * r, cN + Math.sin(a) * r)); }
    addBuilding([ring], eave, ONE, { ground: g0, roof: 'none' });
    const cone = new THREE.ConeGeometry(r + 0.6, top - eave + 0.4, seg, 1, true); cone.translate(cE, eave - 0.4 + (top - eave + 0.4) / 2, -cN);
    addGeo('tile', cone);
  }
  // The facade on the Inner Quad axis: three portals in line with the arcade, the organ-loft window flanked by
  // triplets, and the gold-ground mosaic filling the gable, a Celtic cross on the apex, round turrets at the corners.
  function churchFront() {
    const NF = -36.6, W = 13.5, t = 1.6, eave = 16.4, apex = 22.6;
    const f = frame([-W, NF], [W, NF], [0, 1]), X0 = f.S[0]; // x = E + W when running west -> east
    const x = E => f.S[0] < 0 ? E + W : W - E;
    const portals = [{ c: x(0), r: 2.7, s: 3.85, seg: 14 }, { c: x(-7.6), r: 2.25, s: 3.4, seg: 12 }, { c: x(7.6), r: 2.25, s: 3.4, seg: 12 }];
    const upper = [{ c: x(0), r: 2.2, s: 9.8, b: 8.05, seg: 14 }];
    for (const k of [-1, 1]) for (let i = 0; i < 3; i++) upper.push({ c: x(k * (4.0 + i * 1.45)), r: 0.42, s: 10.6, b: 8.4, seg: 6 });
    slab(f, 0, 2 * W, 0, eave, { notches: portals, holes: upper, apex: [W, apex], thick: t });
    void X0;
    // doors deep in the portals, glass in the upper windows
    for (const o of portals) addGeo('dark', new THREE.ShapeGeometry(new THREE.Shape(archPts(o.c, o.r, o.s, 0, 12).map(p => new V2(...p)))).translate(0, 0, -t + 0.15), f.m);
    for (const o of upper) addGeo('dark', new THREE.ShapeGeometry(new THREE.Shape(archPts(o.c, o.r, o.s, o.b, 10).map(p => new V2(...p)))).translate(0, 0, -t + 0.3), f.m);
    // stone frames: porch cornice, gable rakes, the stepped jambs of the portals
    box2(f, -0.3, 2 * W + 0.3, 7.3, 7.9, 0, 0.45, 'light');
    box2(f, -0.2, 2 * W + 0.2, 12.08, 12.42, 0, 0.3, 'light');
    const rake = (x0, y0, x1, y1) => {
      const len = Math.hypot(x1 - x0, y1 - y0), ang = Math.atan2(y1 - y0, x1 - x0);
      const g = new THREE.BoxGeometry(len + 0.5, 0.55, 0.5).rotateZ(ang).translate((x0 + x1) / 2, (y0 + y1) / 2 + 0.2, 0.1);
      addGeo('light', g, f.m);
    };
    rake(0, eave, W, apex); rake(2 * W, eave, W, apex);
    for (const o of portals) { // archivolt ring proud of the face
      addGeo('light', new THREE.RingGeometry(o.r + 0.05, o.r + 0.5, 14, 1, 0, Math.PI).translate(o.c, o.s, 0.06), f.m);
      addGeo('sand', new THREE.RingGeometry(o.r - 0.35, o.r + 0.01, 14, 1, 0, Math.PI).translate(o.c, o.s, -0.55), f.m); // recessed inner order
    }
    addGeo('light', new THREE.RingGeometry(2.25, 2.85, 14, 1, 0, Math.PI).translate(x(0), 9.8, 0.06), f.m);
    // (Commons "Stanford Memorial Church May 2011 002": the mosaic is not only the gable: it runs down the whole upper storey
    // round the organ-loft window and the triplets to the porch cornice; the big window is glazed behind stone tracery.)
    { const band = new THREE.Shape([[0.6, 8.0], [2 * W - 0.6, 8.0], [2 * W - 0.6, 12.05], [0.6, 12.05]].map(p => new V2(...p)));
      for (const o of upper) band.holes.push(new THREE.Path(archPts(o.c, o.r + (o.r > 1 ? 0.7 : 0.2), o.s, 8.0, 10).map(p => new V2(...p))));
      addGeo('gold', new THREE.ShapeGeometry(band).translate(0, 0, 0.05), f.m);
      for (const o of upper) if (o.r < 1) { // dressed-stone surrounds of the triplets
        addGeo('light', new THREE.RingGeometry(o.r, o.r + 0.2, 8, 1, 0, Math.PI).translate(o.c, o.s, 0.1), f.m);
        for (const k of [-1, 1]) addGeo('light', new THREE.PlaneGeometry(0.2, o.s - 8.0).translate(o.c + k * (o.r + 0.1), (o.s + 8.0) / 2, 0.1), f.m); }
      const c = x(0), zt = -t + 0.42; // tracery: two lights under a roundel, a transom at the springing
      for (const k of [-1, 0, 1]) addGeo('light', new THREE.BoxGeometry(0.16, 9.8 - 8.05 + (k ? 0 : 0.55), 0.14).translate(c + k * 0.74, (9.8 + 8.05) / 2 + (k ? 0 : 0.27), zt), f.m);
      addGeo('light', new THREE.BoxGeometry(4.4, 0.16, 0.14).translate(c, 9.8, zt), f.m);
      addGeo('light', new THREE.TorusGeometry(0.82, 0.09, 4, 16).translate(c, 10.95, zt), f.m);
      for (const k of [-1, 1]) addGeo('light', new THREE.TorusGeometry(0.42, 0.07, 4, 12).translate(c + k * 1.35, 10.35, zt), f.m); }
    // gold-ground mosaics: the gable field and the panels over the side portals
    const gable = new THREE.Shape([[0.6, 12.5], [2 * W - 0.6, 12.5], [2 * W - 0.6, eave - 0.1], [W, apex - 0.7], [0.6, eave - 0.1]].map(p => new V2(...p)));
    addGeo('gold', new THREE.ShapeGeometry(gable).translate(0, 0, 0.05), f.m);
    for (const c of [x(-4.95), x(4.95), x(-11.2), x(11.2)]) addGeo('gold', new THREE.PlaneGeometry(1.6, 1.0).translate(c, 6.55, 0.05), f.m); // the virtues over the porch
    // the figures: alpha-cut silhouettes over the gold (Christ enthroned at the centre, saints and palms either side)
    const tex = mosaicTexture();
    MAT.fig = styleMat('#9e4a36', '#d6c08f', g0 + 13.0, g0 + 17.5, { map: tex, shadeScale: 0.3 });  // russet robes in front, cream behind; Christ, haloes
    MAT.fig2 = styleMat('#3c5682', '#5e7444', g0 + 14.4, g0 + 17.6, { map: tex, shadeScale: 0.3 }); // muted blue robes below, palm greens above
    for (const [k, v0] of [['fig', 0.5], ['fig2', 0]]) {
      const pl = new THREE.PlaneGeometry(2 * W - 1.2, apex - 0.7 - 12.5).translate(W, (12.5 + apex - 0.7) / 2, k === 'fig' ? 0.08 : 0.09);
      const uv = pl.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, v0 + 0.5 * uv.getY(i));
      addGeo(k, pl, f.m, 1);
    }
    // Celtic cross on the apex
    const cross = [new THREE.BoxGeometry(0.45, 3.4, 0.45).translate(W, apex + 1.6, 0), new THREE.BoxGeometry(1.9, 0.42, 0.45).translate(W, apex + 2.35, 0),
      new THREE.TorusGeometry(0.55, 0.1, 5, 14).translate(W, apex + 2.35, 0), new THREE.BoxGeometry(1.1, 0.5, 0.9).translate(W, apex + 0.1, 0)];
    for (const g of cross) addGeo('light', g, f.m);
    // collision: the front, with the portal recesses walkable
    for (const o of portals) seg(...f.q(o.c - o.r, -t + 0.2), ...f.q(o.c + o.r, -t + 0.2));
    const piers = [[-W, -9.85], [-5.35, -2.7], [2.7, 5.35], [9.85, W]].map(([e0, e1]) => [x(e0), x(e1)]);
    for (const [a, b] of piers) { const [e0, n0] = f.q(Math.min(a, b), 0), [e1, n1] = f.q(Math.max(a, b), -t); solid(Math.min(e0, e1), Math.max(e0, e1), Math.min(n0, n1), Math.max(n0, n1)); }
    // round turrets with tile caps at the corners
    for (const k of [-1, 1]) {
      const cE = k * 14.9, cN = -40.6;
      addGeo('sand', new THREE.CylinderGeometry(1.75, 1.75, 17.4, 12, 1, true).translate(cE, 8.7, -cN));
      addGeo('light', new THREE.CylinderGeometry(1.95, 1.95, 0.45, 12, 1, true).translate(cE, 17.2, -cN));
      addGeo('tile', new THREE.ConeGeometry(2.15, 2.8, 12, 1, true).translate(cE, 18.8, -cN));
      seg(cE, cN, cE, cN, 1.75);
    }
  }
  // Two alpha layers stacked in one canvas (top half -> 'fig', bottom half -> 'fig2'), both spanning the gable field
  // x 0..25.8 m, y 12.5..21.9 m: a crowd converging on Christ, in rows that step up under the rakes, palms above.
  function mosaicTexture() {
    const S = 1024, H = 384, cv = document.createElement('canvas'); cv.width = S; cv.height = 2 * H; const c = cv.getContext('2d');
    const Wm = 25.8, Hm = 9.4, px = m => m * S / Wm, py = (y, l) => l * H + (Hm - (y - 12.5)) * H / Hm;
    const r = (k => () => (k = (k * 16807) % 2147483647) / 2147483647)(11);
    const rakeY = m => 16.25 + (21.9 - 16.25) * Math.max(0, 1 - Math.abs(m - Wm / 2) / (Wm / 2));
    const clip = l => { c.beginPath(); c.moveTo(0, py(12.5, l)); c.lineTo(S, py(12.5, l)); c.lineTo(S, py(16.25, l)); c.lineTo(S / 2, py(21.9, l)); c.lineTo(0, py(16.25, l)); c.closePath(); c.clip(); };
    const fig = (l, m, base, h, w) => { // robed figure: flared robe, sloped shoulders, head
      const x = px(m), y0 = py(base, l), ys = py(base + h * 0.8, l), hw = px(w / 2);
      c.beginPath(); c.moveTo(x - hw * 1.2, y0); c.lineTo(x + hw * 1.2, y0); c.lineTo(x + hw * 0.85, ys + 3); c.quadraticCurveTo(x, ys - 7, x - hw * 0.85, ys + 3); c.closePath(); c.fill();
      c.beginPath(); c.arc(x, py(base + h * 0.9, l), Math.max(3, hw * 0.5), 0, 7); c.fill();
    };
    c.fillStyle = '#fff'; c.strokeStyle = '#fff';
    for (const l of [0, 1]) { c.save(); clip(l); c.restore(); }
    const rows = [[12.6, 2.0, 0.78], [13.7, 1.9, 0.8], [14.9, 1.75, 0.85], [16.1, 1.6, 0.95]];
    const figs = [];
    rows.forEach(([base, h, step], ri) => {
      for (let d = 1.7 + (ri % 2) * step / 2; d < Wm / 2; d += step * (0.9 + r() * 0.25)) for (const sd of [-1, 1]) {
        const m = Wm / 2 + sd * d, hh = Math.min(h, rakeY(m) - base - 0.25);
        if (hh > 1.0) figs.push([r() < 0.68 ? 0 : 1, m, base + r() * 0.15, hh * (0.9 + r() * 0.12), 0.56 + r() * 0.12]);
      }
    });
    for (const l of [0, 1]) {
      c.save(); clip(l);
      for (const [fl, m, base, h, w] of figs.slice().reverse()) if (fl === l) fig(l, m, base, h, w);
      if (l === 0) { // Christ, standing raised at the centre, with a halo
        fig(0, Wm / 2, 13.1, 4.4, 1.2);
        c.lineWidth = 5; c.beginPath(); c.arc(px(Wm / 2), py(13.1 + 4.6 * 0.9, 0), px(0.78), 0, 7); c.stroke();
      } else { // palms rising behind the crowd
        for (const m of [Wm / 2 - 4.6, Wm / 2 + 4.6, Wm / 2 - 8.6, Wm / 2 + 8.6]) {
          const x = px(m), top = Math.min(19.2, rakeY(m) - 0.8); c.fillRect(x - 3, py(top, 1), 6, py(14.5, 1) - py(top, 1));
          c.lineWidth = 7;
          for (let k = 0; k < 8; k++) { const a = -Math.PI / 2 + (k - 3.5) * 0.42, R = 42; c.beginPath(); c.moveTo(x, py(top, 1)); c.quadraticCurveTo(x + Math.cos(a) * R * 0.7, py(top, 1) + Math.sin(a) * R * 0.7, x + Math.cos(a) * R, py(top, 1) + Math.sin(a) * R * 0.4 + 26); c.stroke(); }
        }
      }
      c.restore();
    }
    const t = new THREE.CanvasTexture(cv); t.anisotropy = 4; return t;
  }

  // ------------------------------------------------------------------ Inner Quad: raised sandstone rims of the 8 round beds
  {
    const t = [Math.cos(AXIS), Math.sin(AXIS)], n = [-t[1], t[0]];
    for (const u of [-0.36, -0.13, 0.13, 0.36]) for (const v of [-0.22, 0.22]) {
      const x = courtC[0] + t[0] * u * courtLen + n[0] * v * courtWid, z = courtC[1] + t[1] * u * courtLen + n[1] * v * courtWid;
      // world -> quad frame
      const dx = x + 5.55, dz = z + 9.5, E = 0.9664 * dx + 0.2571 * dz, N = 0.2571 * dx - 0.9664 * dz;
      addGeo('light', new THREE.CylinderGeometry(9.2, 9.2, 0.5, 40, 1, true).translate(E, 0.25, -N));
      addGeo('light', new THREE.RingGeometry(8.7, 9.2, 40).rotateX(-Math.PI / 2).translate(E, 0.5, -N));
      addGeo('sand', new THREE.CylinderGeometry(8.7, 8.7, 0.5, 40, 1, true).scale(-1, 1, 1).translate(E, 0.25, -N));
    }
  }

  // ------------------------------------------------------------------ meshes (quad frame -> world)
  const toWorld = new THREE.Matrix4().makeBasis(new V3(0.9664, 0, 0.2571), new V3(0, 1, 0), new V3(-0.2571, 0, 0.9664)).setPosition(-5.55, g0, -9.5);
  const meshes = [];
  const flush = (key, m4) => {
    const o = BUF[key]; if (!o || !o.p.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(o.uv, 2));
    g.applyMatrix4(m4); g.computeVertexNormals(); g.computeBoundingSphere();
    if (o.nrm) { const na = g.attributes.normal, v = new V3();                   // faces shaded by a normal other than their own
      for (const [i, x, y, z] of o.nrm) { v.set(x, y, z).transformDirection(m4); for (let j = 0; j < 3; j++) na.setXYZ(i + j, v.x, v.y, v.z); } }
    const mesh = new THREE.Mesh(g, MAT[key]); mesh.userData.quadLM = key; scene.add(mesh); meshes.push(mesh);
    delete BUF[key];
  };

  // camera-collision proxies: small meshes (cheap bounding-sphere rejects), never drawn
  const proxyMat = new THREE.MeshBasicMaterial();
  const proxy = list => {
    for (let i = 0; i < list.length; i += 12) {
      const p = [];
      for (const q of list.slice(i, i + 12)) {
        if (q.length === 4) p.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]); else p.push(...q[0], ...q[1], ...q[2]);
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.applyMatrix4(toWorld); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, proxyMat); m.material.side = THREE.DoubleSide; m.updateMatrixWorld(); proxies.push(m);
    }
  };
  const proxies = [];
  proxy(solids); proxy(roofSolids);

  // ------------------------------------------------------------------ Hoover Tower (Arthur Brown Jr., 1941)
  const hb = B.find(b => b.id === 'w232805688');
  const quadBUF = { ...BUF }; for (const k of Object.keys(BUF)) delete BUF[k];
  if (hb) hooverTower(hb);
  Object.assign(BUF, quadBUF);
  for (const k of Object.keys(BUF)) flush(k, toWorld);
  function hooverTower(b) {
    // Every dimension comes from measured sources, not from photos alone:
    // - USGS 3DEP 2020 LiDAR at full EPT density (33k returns on the tower, 100k on the podium), folded into one octant
    //   of the tower frame: plan positions and top heights of the podium, shaft, belfry, pinnacles, drum, dome and lantern.
    // - Bakewell & Brown elevation "Hoover War Library", 1/16" = 1'-0" (Stanford purl rg068rv5406, scanned at 600 dpi,
    //   37.5 px/ft): the bay, arch, string-course and window heights on the shaft, and the entrance portal. Its EL 193
    //   and EL 222 marks land exactly on the LiDAR belfry floor and cornice.
    // - Ernest J. Kump "Hoover Tower Grille Work", 3/4" = 1'-0" (purl xy932ms3040, 1965): the belfry arch, 8'-0" wide
    //   and 19'-2" from sill to crown.
    // Heights are metres above the tower's ground; plan is the tower frame (x = campus east, z = campus south).
    const g = b.g ?? ctx.heightAt(285, -23.6);
    // shaft centre from the LiDAR (dome returns), axes on the campus grid like the Quad
    const T = new THREE.Matrix4().makeBasis(new V3(0.9664, 0, 0.2571), new V3(0, 1, 0), new V3(-0.2571, 0, 0.9664)).setPosition(285.0, g, -23.6);
    const shw = (x, z) => { const p = new V3(x, 0, z).applyMatrix4(T); return [p.x, p.z]; };
    // face frame along S -> T (tower-local [x, z]): x along the face, y up, z out of the tower
    const side = (S, T) => {
      const len = Math.hypot(T[0] - S[0], T[1] - S[1]), a = [(T[0] - S[0]) / len, (T[1] - S[1]) / len];
      let o = [a[1], -a[0]]; if (o[0] * (S[0] + T[0]) + o[1] * (S[1] + T[1]) < 0) o = [-o[0], -o[1]];
      if (-a[1] * o[0] + a[0] * o[1] < 0) return side(T, S);                     // keep (along, up, out) right-handed
      const f = (x, y, z) => [S[0] + a[0] * x + o[0] * z, y, S[1] + a[1] * x + o[1] * z];
      f.dir = (x, y, z) => [a[0] * x + o[0] * z, y, a[1] * x + o[1] * z];
      f.m = new THREE.Matrix4().makeBasis(new V3(a[0], 0, a[1]), new V3(0, 1, 0), new V3(o[0], 0, o[1])).setPosition(S[0], 0, S[1]);
      f.len = len; return f;
    };
    const panel = (m, f, pts, z) => {                                              // flat outline lying in a face
      for (const [i, j, l] of THREE.ShapeUtils.triangulateShape(pts.map(p => new V2(...p)), []))
        tri(m, f(...pts[i], z), f(...pts[j], z), f(...pts[l], z), f.dir(0, 0, 1));
    };
    const rect = (c, hw, b, t) => [[c - hw, b], [c + hw, b], [c + hw, t], [c - hw, t]];
    const fbox = (m, f, x0, x1, y0, y1, z0, z1) => {                               // a block standing proud of a face
      quad4(m, f(x0, y0, z1), f(x1, y0, z1), f(x1, y1, z1), f(x0, y1, z1), f.dir(0, 0, 1));
      quad4(m, f(x0, y1, z0), f(x1, y1, z0), f(x1, y1, z1), f(x0, y1, z1), [0, 1, 0]);
      quad4(m, f(x0, y0, z0), f(x1, y0, z0), f(x1, y0, z1), f(x0, y0, z1), [0, -1, 0]);
      quad4(m, f(x0, y0, z0), f(x0, y1, z0), f(x0, y1, z1), f(x0, y0, z1), f.dir(-1, 0, 0));
      quad4(m, f(x1, y0, z0), f(x1, y1, z0), f(x1, y1, z1), f(x1, y0, z1), f.dir(1, 0, 0));
    };
    // tower-local box (x0..x1, y0..y1, z0..z1); `box` above works in the quad frame, whose N axis is -z
    const tbox = (m, x0, x1, y0, y1, z0, z1, skip = 'b') => box(m, x0, x1, y0, y1, -z1, -z0, skip);
    const prism = (m, pts, y0, y1) => {                                            // vertical sides + flat top
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], q = pts[(i + 1) % pts.length], n = [q[1] - p[1], 0, p[0] - q[0]];
        quad4(m, [p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]], n[0] * (p[0] + q[0]) + n[2] * (p[1] + q[1]) < 0 ? [-n[0], 0, -n[2]] : n);
      }
      for (let i = 1; i < pts.length - 1; i++) tri(m, [pts[0][0], y1, pts[0][1]], [pts[i][0], y1, pts[i][1]], [pts[i + 1][0], y1, pts[i + 1][1]], [0, 1, 0]);
    };
    const squareFaces = h => [[[-h, h], [h, h]], [[h, h], [h, -h]], [[h, -h], [-h, -h]], [[-h, -h], [-h, h]]].map(([S, T]) => side(S, T));

    // ---- podium (LiDAR roof heights; it is a square centred on the shaft, ~1.2 m east of the OSM outline)
    // wings 6.67 m over ±19 m; a terrace block 9.85 m over ±13 m; the shaft's base block 13.9 m over ±9.7 m;
    // the north entrance: side block ±6.9 m and a frontispiece ±4.9 m to z -23.2, both 11.8 m, and a raised
    // pavilion ±4.3 m (z -19.5..-10.1) with a hipped tile roof, eave 13.6 m, peak 15.3 m.
    const WING = 19, WH = 6.67, TER = 13, TH = 9.85, BB = 9.7, BH = 13.9, EH = 11.8;
    tbox('hoov', -WING, WING, -1, WH - 0.32, -WING, WING, 'bnsew');                      // roof only: the walls are slabs below
    tbox('hoov', -WING - 0.15, WING + 0.15, WH - 0.32, WH, -WING - 0.15, WING + 0.15, '');      // parapet coping
    for (const [k, f] of squareFaces(WING).entries()) {
      // ground-floor windows (photo "Hoover Tower, Stanford, California 01.jpg"): deep reveals, heads 4.3 m, a carved
      // plaque on each pier at head height; the north face is interrupted by the entrance block
      const xs = []; for (let x = 2.0; x < 2 * WING - 1.9; x += 3.4) xs.push(x);
      const open = xs.filter(x => k !== 2 || Math.abs(x - WING) > 7.6);            // face 2 runs along z = -WING (north)
      slab(f, 0, 2 * WING, -1, WH - 0.32, { holes: open.map(x => ({ rect: true, c: x, r: 0.8, b: 1.0, s: 4.3 })), thick: 0.4, face: 'hoov', back: null, edge: 'hoov' });
      for (const x of open) panel('dark', f, rect(x, 0.8, 1.0, 4.3), -0.38);
      for (const x of open) if (x + 3.4 < 2 * WING - 1.9 && (k !== 2 || Math.abs(x + 1.7 - WING) > 7.6)) fbox('light', f, x + 1.05, x + 2.35, 4.45, 4.85, 0, 0.07);
    }
    tbox('hoov', -TER, TER, WH - 0.5, TH, -TER, TER);
    tbox('hoov', -TER - 0.08, TER + 0.08, 8.25, 8.42, -TER - 0.08, TER + 0.08, '');              // string course
    for (const [k, f] of squareFaces(TER).entries())                                              // the row of small squares
      for (let x = 1.5; x < 2 * TER - 1.4; x += 2.3) if (k !== 2 || Math.abs(x - TER) > 7.4) panel('dark', f, rect(x, 0.55, 6.95, 8.15), 0.06);
    tbox('hoov', -BB, BB, TH - 0.5, BH, -BB, BB);                                                 // base block of the shaft
    // entrance: side block, frontispiece with the portal (drawing: archivolt r 3.6 m, opening 4.0 m wide, impost 5.45 m,
    // a column under each end of the archivolt), raised pavilion with a hipped roof
    // The side block and pavilion run back into the base block (z -9.7). Stopping them at -12.5 and -10.1 left a tunnel under the
    // open-bottomed pavilion across the terrace: you saw in under its wall and out through its far side, one-sided from inside.
    tbox('hoov', -6.9, 6.9, -1, EH - 0.3, -20.8, -9.6, 'bs');      // copings below close the tops
    tbox('hoov', -4.9, 4.9, -1, EH - 0.3, -23.2, -20.8, 'bn');
    tbox('hoov', -7.0, 7.0, EH - 0.3, EH, -20.9, -9.6, 's');
    tbox('hoov', -5.0, 5.0, EH - 0.3, EH, -23.3, -20.8, '');
    {
      const f = side([4.9, -23.2], [-4.9, -23.2]), c = 4.9;
      slab(f, 0, 9.8, -1, EH - 0.3, { notches: [{ c, r: 2.0, s: 5.45, seg: 14 }], thick: 1.4, face: 'hoov', back: null, edge: 'light' });
      panel('dark', f, archPts(c, 2.0, 5.45, -1, 14), -1.35);                                  // the doors, deep in the arch
      addGeo('light', new THREE.RingGeometry(2.0, 3.6, 16, 1, 0, Math.PI).translate(c, 5.45, 0.08), f.m);
      for (const s of [-1, 1]) fbox('light', f, c + s * 2.36 - 0.33, c + s * 2.36 + 0.33, -1, 5.45, 0, 0.3);
      for (const s of [-1, 1]) fbox('light', f, Math.min(c + s * 1.95, c + s * 3.75), Math.max(c + s * 1.95, c + s * 3.75), 5.3, 5.6, 0, 0.32); // impost blocks
    }
    tbox('hoov', -4.3, 4.3, EH - 0.3, 13.6, -19.5, -9.6, 'bs');
    addGeo('tile', new THREE.ConeGeometry(Math.SQRT2, 1, 4, 1, false).rotateY(Math.PI / 4).scale(4.75, 1.7, 5.15).translate(0, 13.6 + 0.85, -14.8), null, 30);

    // ---- shaft: battered from ±8.4 m (LiDAR at 20-55 m) to ±8.15 m at the cornice (drawing: 54.1 ft -> 52.9 ft wide)
    const W = 8.4, S0 = BH, S1 = 56.6, TAPER = 0.03;
    // drawing: bays 9.35 ft wide at ±15.3 ft, from 55 ft up to arch crowns at 175 ft; string course at 169 ft; paired
    // windows from 156.4 ft to 166.4 ft; one square at 148-151 ft and slits (one at 109.7-116.4 ft) below them
    const BAYS = [-4.66, 0, 4.66], BR = 1.425, SPRING = 51.7, BAY0 = 16.8, REC = 0.35;
    const taper = y => 1 - TAPER * Math.min(Math.max((y - S0) / (S1 - S0), 0), 1);
    const shaftFace = k => {                         // face k of the battered shaft: x 0..2W along the face, y up, z out
      const c = Math.cos(k * Math.PI / 2), s = Math.sin(k * Math.PI / 2), rot = (x, y, z) => [x * c + z * s, y, -x * s + z * c];
      const f = (x, y, z) => { const t = taper(y); return rot((x - W) * t, y, W * t + z); };
      f.dir = rot; return f;
    };
    addGeo('hoov', new THREE.CylinderGeometry(W * Math.SQRT2, BB * Math.SQRT2, 0.8, 4, 1, true).rotateY(Math.PI / 4).translate(0, S0 + 0.4, 0)); // sloped water table
    for (let k = 0; k < 4; k++) {
      const f = shaftFace(k), c = W;                                               // x = W is the middle of the face
      slab(f, 0, 2 * W, S0 + 0.8, S1, { holes: BAYS.map(bx => ({ c: c + bx, r: BR, s: SPRING, b: BAY0 })), thick: REC, face: 'hoov', back: null, edge: 'hoov' });
      for (const bx of BAYS) {
        panel('hoov', f, archPts(c + bx, BR, SPRING, BAY0, 10), -REC);              // back of the recessed bay
        for (const dx of [-0.45, 0.45]) panel('dark', f, archPts(c + bx + dx, 0.31, 50.3, 47.7, 6), -REC + 0.12);
      }
      for (const [y0, y1] of [[21.8, 23.9], [27.6, 29.7], [33.4, 35.5], [39.2, 41.3]]) panel('dark', f, rect(c, 0.3, y0, y1), -REC + 0.12); // centre-bay slits
      panel('dark', f, rect(c, 0.32, 45.2, 46.0), -REC + 0.12);
      for (const dx of [-0.5, 0.5]) panel('dark', f, rect(c + dx, 0.27, 54.4, 54.95), 0.1);              // two squares over the centre arch
      const piers = [0, c - 4.66 - BR, c - 4.66 + BR, c - BR, c + BR, c + 4.66 - BR, c + 4.66 + BR, 2 * W];
      for (let i = 0; i < piers.length; i += 2) fbox('hoov', f, piers[i], piers[i + 1], 51.4, 51.7, 0, 0.1); // string course
    }
    const WT = W * (1 - TAPER);
    tbox('hoov', -WT - 0.3, WT + 0.3, 55.9, S1, -WT - 0.3, WT + 0.3, 't');                         // cornice (LiDAR ledge 56.4-56.8)
    for (let k = 0; k < 4; k++) {                                                                  // its top: one mitred strip per face, under the plinth
      const c = Math.cos(k * Math.PI / 2), s = Math.sin(k * Math.PI / 2), R = WT + 0.3, r = 7.9, P = (x, z) => [x * c + z * s, S1, -x * s + z * c];
      quad4('hoov', P(-R, R), P(R, R), P(r, r), P(-r, r), [0, 1, 0]);
    }

    // ---- belfry (observation deck), LiDAR plan: a plinth to 58.8 m (drawing EL 193); walls at ±7.25 m along the main
    // faces, chamfered corners on x + z = 10.75; fluted piers either side of each arch standing out to 7.95 m; cornice
    // 67.7 m (drawing EL 222). Grille sheet: arch 2.44 m wide, 5.84 m from sill to crown.
    tbox('hoov', -8.0, 8.0, S1 - 0.2, 58.8, -8.0, 8.0);
    const A = 7.25, HW = 3.5, oct = [[-HW, A], [HW, A], [A, HW], [A, -HW], [HW, -A], [-HW, -A], [-A, -HW], [-A, HW]];
    const SILL = 59.4, BTOP = 67.7;
    // The dark carillon chamber behind the arches: photos show the openings dark, never sky. A thin column left the belfry
    // hollow, so you could see out through the opposite arches and up past the cornice and drum (one-sided from inside).
    addGeo('dark', new THREE.CylinderGeometry(6 / Math.cos(Math.PI / 8), 6 / Math.cos(Math.PI / 8), BTOP - 0.42 - 58.8, 8, 1, true, Math.PI / 8).translate(0, (BTOP - 0.42 + 58.8) / 2, 0));
    const innerOct = oct.map(([x, z]) => [x * 0.97, z * 0.97]);
    for (let i = 1; i < 7; i++) {
      tri('dark', [innerOct[0][0], 58.92, innerOct[0][1]], [innerOct[i][0], 58.92, innerOct[i][1]], [innerOct[i + 1][0], 58.92, innerOct[i + 1][1]], [0, 1, 0]);
      tri('dark', [innerOct[0][0], BTOP - 0.42, innerOct[0][1]], [innerOct[i][0], BTOP - 0.42, innerOct[i][1]], [innerOct[i + 1][0], BTOP - 0.42, innerOct[i + 1][1]], [0, -1, 0]);
    }
    for (let k = 0; k < 8; k++) {
      const f = side(oct[k], oct[(k + 1) % 8]), mid = f.len / 2, main = k % 2 === 0;
      slab(f, 0, f.len, 58.8, BTOP, { holes: [main ? { c: mid, r: 1.22, s: SILL + 5.84 - 1.22, b: SILL } : { c: mid, r: 0.9, s: SILL + 5.84 - 0.9, b: SILL }], thick: 0.6, face: 'hoov', back: 'dark', edge: 'hoov' });
      if (!main) continue;
      for (const s of [-1, 1]) {                                                    // fluted piers: a core and four ribs
        const p0 = mid + s * 1.25, p1 = mid + s * 3.5;
        fbox('hoov', f, Math.min(p0, p1), Math.max(p0, p1), 58.8, 68.0, 0, 0.5);
        for (let r = 0; r < 4; r++) { const x0 = Math.min(p0, p1) + 0.06 + r * 0.56; fbox('hoov', f, x0, x0 + 0.38, 58.8, 68.0, 0.5, 0.7); }
      }
      addGeo('hoov', new THREE.CylinderGeometry(0.45, 0.45, 0.22, 10).rotateX(Math.PI / 2).translate(mid, 66.45, 0.11), f.m); // medallion
    }
    prism('hoov', oct.map(([x, z]) => [x * 1.03, z * 1.03]), BTOP - 0.4, BTOP);                  // belfry cornice
    // stepped corner pinnacles, LiDAR: centred at (±6.6, ±6.6), ~2.2 m square, peak 63.7 m
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const px = sx * 6.6, pz = sz * 6.6;
      tbox('hoov', px - 1.1, px + 1.1, S1, 60.4, pz - 1.1, pz + 1.1);
      tbox('hoov', px - 0.85, px + 0.85, 60.4, 62.0, pz - 0.85, pz + 0.85);
      addGeo('hoov', new THREE.ConeGeometry(0.85 * Math.SQRT2, 1.7, 4).rotateY(Math.PI / 4).translate(px, 62.85, pz));
      for (const [fx, fz] of [[sx, 0], [0, sz]]) for (const o of [-0.5, 0, 0.5])            // ribs on the two outer faces
        tbox('hoov', fx ? px + fx * 1.1 - (fx > 0 ? 0 : 0.14) : px + o - 0.12, fx ? px + fx * 1.1 + (fx > 0 ? 0.14 : 0) : px + o + 0.12, S1, 60.2,
          fz ? pz + fz * 1.1 - (fz > 0 ? 0 : 0.14) : pz + o - 0.12, fz ? pz + fz * 1.1 + (fz > 0 ? 0.14 : 0) : pz + o + 0.12);
    }
    // ---- drum, dome, lantern (LiDAR radial profile): octagonal drum, apothem 6.95 m, to 69.8 m; dome springing at r 6.3 m,
    // upright to 71.6 m, then a hemisphere to the crown at 77.85 m; lantern r 1.65 m to 81.6 m, cap to 84.5 m
    const oc = ap => ap / Math.cos(Math.PI / 8);
    addGeo('hoov', new THREE.CylinderGeometry(oc(6.95), oc(6.95), 69.4 - BTOP, 8, 1, true, Math.PI / 8).translate(0, (69.4 + BTOP) / 2, 0));
    addGeo('hoov', new THREE.CylinderGeometry(oc(7.15), oc(7.15), 0.4, 8, 1, false, Math.PI / 8).translate(0, 69.6, 0));
    addGeo('tile', new THREE.CylinderGeometry(6.3, 6.3, 1.8, 28, 1, true).translate(0, 70.7, 0), null, 30);
    addGeo('tile', new THREE.SphereGeometry(6.3, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 6.25 / 6.3, 1).translate(0, 71.6, 0), null, 30);
    addGeo('hoov', new THREE.CylinderGeometry(1.9, 1.9, 0.5, 12).translate(0, 77.85, 0));                      // lantern base
    addGeo('hoov', new THREE.CylinderGeometry(1.65, 1.65, 3.25, 8, 1, true).translate(0, 79.73, 0));
    for (let k = 0; k < 8; k++) { const a = (k + 0.5) / 8 * Math.PI * 2; addGeo('dark', new THREE.ShapeGeometry(new THREE.Shape(archPts(0, 0.32, 80.6, 78.6, 6).map(p => new V2(...p)))).translate(0, 0, 1.56).applyMatrix4(new THREE.Matrix4().makeRotationY(a))); }
    addGeo('hoov', new THREE.CylinderGeometry(1.8, 1.8, 0.35, 12).translate(0, 81.6, 0));
    addGeo('hoov', new THREE.ConeGeometry(1.55, 2.75, 8).translate(0, 83.15, 0));
    addGeo('hoov', new THREE.SphereGeometry(0.28, 8, 6).translate(0, 84.7, 0));
    addGeo('hoov', new THREE.CylinderGeometry(0.05, 0.08, 0.9, 5).translate(0, 85.3, 0));                       // finial
    // into the Quad's frame, so the tower shares the Quad's meshes
    const M = new THREE.Matrix4().copy(toWorld).invert().multiply(T), v = new V3();
    // Thin ledge tops on the shaft (bay sills, string course, cornice) take their wall's normal, tilted up a little to keep a
    // faint edge: too narrow for the shadow map, and with the tower out of its range they would burn full-lit on the shaded
    // faces, as bright dashed lines.
    const hv = BUF.hoov.p, nrm = [];
    for (let i = 0; i < hv.length; i += 9) {
      const y = hv[i + 1];
      if (y !== BAY0 && y !== SPRING && y !== S1 || hv[i + 4] !== y || hv[i + 7] !== y) continue;
      const x = hv[i] + hv[i + 3] + hv[i + 6], z = hv[i + 2] + hv[i + 5] + hv[i + 8];
      v.set(Math.abs(x) > Math.abs(z) ? Math.sign(x) : 0, 0.15, Math.abs(x) > Math.abs(z) ? 0 : Math.sign(z)).transformDirection(M);
      nrm.push([i / 3, v.x, v.y, v.z]);
    }
    for (const [k, o] of Object.entries(BUF)) {
      const dst = quadBUF[k] ??= { p: [], uv: [] };
      if (k === 'hoov') { const i0 = dst.p.length / 3; dst.nrm = nrm.map(([i, ...n]) => [i + i0, ...n]); }
      for (let i = 0; i < o.p.length; i += 3) { v.set(o.p[i], o.p[i + 1], o.p[i + 2]).applyMatrix4(M); dst.p.push(v.x, v.y, v.z); }
      dst.uv.push(...o.uv);
    }
    // collision: the podium outline with the entrance block
    const outline = [[-WING, -WING], [-6.9, -WING], [-6.9, -20.8], [-4.9, -20.8], [-4.9, -23.2], [4.9, -23.2], [4.9, -20.8], [6.9, -20.8], [6.9, -WING], [WING, -WING], [WING, WING], [-WING, WING]].map(([x, z]) => shw(x, z));
    for (let i = 0; i < outline.length; i++) addSeg(...outline[i], ...outline[(i + 1) % outline.length]);
  }

  (ctx.stanfordDebugLayers ?? (window.__lm ??= {})).quad = meshes;
  return { solids: proxies };
}
