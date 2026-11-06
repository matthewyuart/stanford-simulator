// Called from landmarks-campus.js, which passes its helpers in. Flat colour in the shared chunks: no new draw calls or materials.
// Papua New Guinea Sculpture Garden (Iatmul and Kwoma carvers, 1994; OSM way 26249820). The clearing is placed from a June 2016
// photosphere geotagged at (-300.6, 290.3) among the poles, with the deodars of the scan (PNG_CEDAR in stanford.js) around
// it. Seen in that photosphere and in Jennifer Bourn's 2017 photos: three rows of tall weathered poles on bare reddish dirt,
// dark stones at their feet, two slit-drum logs with a bench, yucca beds; black, yellow, white and red Kwoma posts in a
// ring of stones with parked cars behind them; dark pumice carvings on leaf litter; the eagle on an ancestress;
// the Thinker; a pale block of faces. Which piece stands exactly where outside the pole rows is inferred.
export function pngGarden({ THREE, ctx, heightAt, addSeg, frame, gy, begin, put, putAll, triGeo, quadT, post }) {
  begin('pngGarden');
  const CX = -300, CZ = 290, F = frame(CX, CZ, 0, heightAt(CX, CZ)), r = ctx.rng(1994);
  const G = (x, z) => gy(F, x - CX, z - CZ);
  const ring = (x, y, z, R, n, a0 = 0) => Array.from({ length: n }, (_, i) => { const a = a0 + i / n * Math.PI * 2; return [x + Math.cos(a) * R, y, z + Math.sin(a) * R]; });
  // Faceted tube through rings [{ x, y, z, r }] (frame coordinates).
  const tubeT = (rs, n, a0 = 0, ts = []) => { for (let k = 0; k + 1 < rs.length; k++) { const A = rs[k], B = rs[k + 1], ra = ring(A.x, A.y, A.z, A.r, n, a0), rb = ring(B.x, B.y, B.z, B.r, n, a0);
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; ts.push(...quadT(ra[i], rb[i], rb[j], ra[j])); } } return ts; };
  const lump = (x, y, z, sx, sy, sz, det = 0) => new THREE.IcosahedronGeometry(1, det).scale(sx, sy, sz).rotateY(r() * 6).translate(x, y, z);
  const rock = (x, y, z, sx, sy, sz) => new THREE.OctahedronGeometry(1, 0).scale(sx, sy * 1.3, sz).rotateY(r() * 6).translate(x, y, z);
  const aim = (g, a) => g.rotateY(Math.atan2(Math.cos(a), Math.sin(a))); // geometry's +z turned to point along angle a in the (u, v) plane
  const TONES = { pale: ['#8e7d66', '#c0ac8e'], grey: ['#5d5347', '#a39079'], dark: ['#332b24', '#5e5041'] };
  const stones = [], dark = [], light = [], wood = { pale: [], grey: [], dark: [] };

  // ---- carved poles. seq: f face, b body with arms, s flared collar, p plain, each [kind, share of height]; the top tapers off.
  const pole = (wx, wz, H, R0, seq, tone, rot, { wave = 0, tongue = false, tip = 0.3, figure = false, fork = false } = {}) => {
    const R = R0 * 1.22, x = wx - CX, z = wz - CZ, y0 = G(wx, wz) - 0.25, sum = seq.reduce((a, s) => a + s[1], 0), rs = [], sway = (y) => wave * Math.sin((y - y0) * 0.9 + rot);
    const add = (y, q) => rs.push({ x: x + sway(y) * Math.cos(rot), y, z: z + sway(y) * Math.sin(rot), r: q });
    add(y0, R * 1.1);
    let y = y0 + 0.25, fall = 1;
    const groove = (yy, q) => tubeT([{ x: x + sway(yy) * Math.cos(rot), y: yy - 0.035, z: z + sway(yy) * Math.sin(rot), r: q * 1.03 }, { x: x + sway(yy) * Math.cos(rot), y: yy + 0.035, z: z + sway(yy) * Math.sin(rot), r: q * 1.03 }], 8, 0, grooves);
    // shallow carved lines winding up the shaft: dark strips just proud of its surface
    const helix = (a, b, q, turns) => { const n = Math.max(4, Math.round((b - a) / 0.4)), W = 0.05; for (let k = 0; k < 1; k++) for (let i = 0; i < n; i++) { const t0 = i / n, t1 = (i + 1) / n, a0 = rot + k * 3.14 + t0 * turns * 6.28, a1 = rot + k * 3.14 + t1 * turns * 6.28, y0_ = a + (b - a) * t0, y1_ = a + (b - a) * t1, P_ = (ang, yy) => { const s = sway(yy); return [x + s * Math.cos(rot) + Math.cos(ang) * q * 1.04, yy, z + s * Math.sin(rot) + Math.sin(ang) * q * 1.04]; }; grooves.push(...quadT(P_(a0, y0_ - W), P_(a0, y0_ + W), P_(a1, y1_ + W), P_(a1, y1_ - W))); } };
    for (const [kind, w] of seq) {
      const h = (H - 0.25) * w / sum, q = R * fall;
      if (kind === 'f') { for (const [t, m] of [[0, 0.82], [0.2, 1.02], [0.58, 1.14], [0.82, 1], [1, 0.74]]) add(y + h * t, q * m);
        const sy = sway(y + h * 0.55), cx = x + sy * Math.cos(rot), cz = z + sy * Math.sin(rot), s = q * 1.08;
        for (const e of [-0.42, 0.42]) { const a = rot + e, ex = cx + Math.cos(a) * s, ez = cz + Math.sin(a) * s, ey = y + h * 0.62; light.push(aim(new THREE.CylinderGeometry(s * 0.3, s * 0.3, 0.1, 6).rotateX(Math.PI / 2), a).translate(ex, ey, ez)); dark.push(aim(new THREE.CylinderGeometry(s * 0.16, s * 0.16, 0.13, 4).rotateX(Math.PI / 2), a).translate(ex + Math.cos(a) * 0.03, ey, ez + Math.sin(a) * 0.03)); }
        const nx = cx + Math.cos(rot) * s * 1.02, nz = cz + Math.sin(rot) * s * 1.02;
        wood[tone].push(aim(new THREE.BoxGeometry(s * 0.3, h * 0.42, s * 0.42), rot).translate(nx, y + h * 0.42, nz));
        const mx = cx + Math.cos(rot) * s * 0.92, mz = cz + Math.sin(rot) * s * 0.92;
        dark.push(aim(new THREE.BoxGeometry(s * 0.95, h * 0.1, 0.1), rot).translate(mx, y + h * 0.2, mz));
        if (tongue) wood[tone].push(aim(new THREE.BoxGeometry(s * 0.36, h * 0.62, 0.1), rot).translate(mx + Math.cos(rot) * 0.05, y - h * 0.08, mz + Math.sin(rot) * 0.05));
      } else if (kind === 'b') { for (const [t, m] of [[0, 0.72], [0.28, 1.02], [0.55, 0.86], [0.85, 1.08], [1, 0.6]]) add(y + h * t, q * m);
        for (const e of [-1.15, 1.15]) { const a = rot + e, s = sway(y + h * 0.6), ax = x + s * Math.cos(rot) + Math.cos(a) * q * 0.98, az = z + s * Math.sin(rot) + Math.sin(a) * q * 0.98; wood[tone].push(aim(new THREE.BoxGeometry(q * 0.3, h * 0.72, q * 0.3), a).translate(ax, y + h * 0.56, az)); }
        for (const e of [-0.5, 0.5]) { const a = rot + e, s = sway(y + h * 0.78); wood[tone].push(lump(x + s * Math.cos(rot) + Math.cos(a) * q, y + h * 0.78, z + s * Math.sin(rot) + Math.sin(a) * q, q * 0.3, q * 0.3, q * 0.3)); }
        helix(y + h * 0.05, y + h * 0.5, q, 2);
      } else if (kind === 's') { for (const [t, m] of [[0, 0.86], [0.45, 1.26], [0.62, 1.26], [1, 0.84]]) add(y + h * t, q * m); groove(y + h * 0.54, q * 1.26);
      } else { for (const [t, m] of [[0, 0.92], [0.5, 0.98], [1, 0.9]]) add(y + h * t, q * m); if (kind === 'p') helix(y + 0.1, y + h - 0.1, q * 0.98, 3); }
      y += h; fall *= 0.965; groove(y, q * 0.84);
    }
    if (figure) { const q = R * 0.9, B = y, hh = 1.5; for (const [t, m] of [[0, 0.6], [0.25, 0.85], [0.5, 0.55], [0.68, 0.68], [0.86, 0.72], [1, 0.3]]) add(B + hh * t, q * m); y += hh; }
    else if (fork) { add(y + 0.2, R * 0.72);
      for (const s of [-1, 1]) { const c = rot + Math.PI / 2, top = y + 1.4; tubeT([{ x: x + sway(y) * Math.cos(rot), y: y + 0.1, z: z + sway(y) * Math.sin(rot), r: R * 0.42 }, { x: x + sway(y) * Math.cos(rot) + Math.cos(c) * s * 0.7, y: top, z: z + sway(y) * Math.sin(rot) + Math.sin(c) * s * 0.7, r: R * 0.2 }], 6, 0, wood[tone]); }
    } else add(y + tip, R * 0.28);
    tubeT(rs, 8, r() * 1, wood[tone]);
    for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28 + r() * 0.5, d = R + 0.32 + r() * 0.35, sx = x + Math.cos(a) * d, sz = z + Math.sin(a) * d; stones.push(rock(sx, gy(F, sx, sz) + 0.06, sz, 0.18 + r() * 0.2, 0.12 + r() * 0.12, 0.17 + r() * 0.18)); }
    post(F, x, z, R + 0.1);
  };
  const grooves = [];
  const FACE = (n) => Array.from({ length: n }, () => ['f', 1]);
  const axis = (a, b) => [-299 - a * 0.866 + b * 0.5, 291 + a * 0.5 + b * 0.866]; // the rows run west-south-west from the clearing's east end
  pole(...axis(-5, -6), 9.5, 0.3, [['p', 2], ['f', 1], ['s', 0.5], ['b', 1.4], ['f', 1], ['p', 3.5]], 'pale', 2.6);
  pole(...axis(0, -6), 11.2, 0.36, [['b', 1.3], ['f', 1], ['s', 0.5], ['b', 1.3], ['f', 1], ['s', 0.5], ['f', 1], ['p', 1.2], ['f', 0.9], ['p', 1]], 'grey', 2.1, { tongue: true });
  pole(...axis(5, -6), 8.2, 0.26, [['u', 1]], 'pale', 1.8, { wave: 0.1 }); // "untitled": left uncarved
  pole(-312.5, 293.5, 6.6, 0.32, [['b', 1.2], ['f', 1], ['p', 1.4]], 'grey', 0.3, { fork: true, wave: 0.08 });
  pole(...axis(-5, 0), 10.4, 0.34, [['f', 1], ['b', 1.3], ['s', 0.45], ['f', 1], ['b', 1.2], ['f', 1], ['s', 0.45], ['p', 2.6]], 'grey', 3.4, { tongue: true });
  pole(...axis(0, 0), 12, 0.4, [['b', 1.4], ['f', 1], ['b', 1.3], ['s', 0.5], ['f', 1], ['b', 1.2], ['f', 1], ['s', 0.5], ['f', 0.9], ['p', 1.2]], 'dark', 2.6, { tongue: true });
  pole(...axis(5, 0), 9.8, 0.25, [['p', 1.6], ['s', 0.4], ['p', 2.2]], 'dark', 4.2, { wave: 0.16, figure: true, tip: 0 });
  pole(...axis(10, 0), 7.2, 0.3, [['f', 1], ['p', 0.8], ['f', 1], ['s', 0.4], ['p', 1.8]], 'pale', 0.5);
  pole(...axis(-5, 6), 8.8, 0.33, [['b', 1.2], ['f', 1], ['s', 0.45], ['f', 1], ['p', 1.4], ['f', 0.9], ['p', 1.2]], 'pale', -0.6, { tongue: true });
  pole(...axis(0, 6), 10.8, 0.37, [['f', 1], ['s', 0.5], ['b', 1.3], ['f', 1], ['s', 0.5], ['b', 1.2], ['f', 1], ['p', 1.8]], 'grey', -1.2);
  pole(...axis(5, 6), 6.2, 0.42, [['f', 1], ['b', 1.2], ['f', 1], ['p', 0.5]], 'dark', 0.8);
  pole(...axis(10, 6), 9.2, 0.28, [['p', 2.4], ['f', 1], ['p', 1.2], ['f', 1], ['p', 1.4]], 'grey', -0.4, { wave: 0.08 });

  // ---- garamut slit drums lying beside the rows, one with a crocodile head, one with a hog's (photos); a bench behind the far one
  const drum = (wx, wz, L, R, head, ang) => { const c = Math.cos(ang), s = Math.sin(ang), x0 = wx - CX, z0 = wz - CZ, y = G(wx, wz), P = (t) => [x0 + c * t, z0 + s * t], [ax, az] = P(-L / 2), [bx, bz] = P(L / 2);
    const body = new THREE.CylinderGeometry(R, R * 0.9, L, 8).rotateZ(Math.PI / 2).rotateY(-ang).translate(x0, y + R * 0.92, z0); wood.dark.push(body);
    dark.push(new THREE.BoxGeometry(L * 0.76, 0.1, 0.12).rotateY(-ang).translate(x0, y + R * 1.88, z0));
    for (const t of [-L * 0.3, L * 0.3]) wood.dark.push(new THREE.BoxGeometry(0.42, R * 0.8, R * 1.6).rotateY(-ang).translate(x0 + c * t, y + R * 0.2, z0 + s * t));
    const hx = bx + c * R * 1.1, hz = bz + s * R * 1.1, hy = y + R * 1.05;
    if (head === 'croc') { light.push(new THREE.CylinderGeometry(R * 0.72, R * 0.3, R * 3.4, 6).rotateZ(Math.PI / 2).rotateY(-ang).scale(1, 0.42, 1).translate(hx + c * R * 0.65, hy + 0.18, hz + s * R * 0.65));
      wood.grey.push(new THREE.CylinderGeometry(R * 0.68, R * 0.3, R * 3.2, 6).rotateZ(Math.PI / 2).rotateY(-ang).scale(1, 0.32, 1).translate(hx + c * R * 0.65, hy - 0.16, hz + s * R * 0.65));
      for (let i = 0; i < 9; i++) { const t = R * (-0.7 + i * 0.4); for (const e of [-1, 1]) light.push(new THREE.ConeGeometry(0.035, 0.14, 3).translate(hx + c * (t + R * 0.65) - s * e * R * (0.5 - i * 0.035), hy, hz + s * (t + R * 0.65) + c * e * R * (0.5 - i * 0.035))); }
      for (const e of [-1, 1]) light.push(lump(hx - c * R * 0.3 - s * e * R * 0.42, hy + 0.42, hz - s * R * 0.3 + c * e * R * 0.42, 0.1, 0.08, 0.1));
    } else { wood.pale.push(new THREE.CylinderGeometry(R * 0.72, R * 0.42, R * 2.6, 7).rotateZ(Math.PI / 2).rotateY(-ang).translate(hx + c * R * 0.3, hy, hz + s * R * 0.3));
      light.push(new THREE.CylinderGeometry(R * 0.42, R * 0.42, 0.06, 7).rotateZ(Math.PI / 2).rotateY(-ang).translate(hx + c * R * 1.62, hy, hz + s * R * 1.62));
      for (const e of [-1, 1]) wood.pale.push(new THREE.BoxGeometry(0.1, 0.34, 0.26).rotateY(-ang).translate(hx - c * R * 0.5 - s * e * R * 0.62, hy + R * 0.72, hz - s * R * 0.5 + c * e * R * 0.62));
    }
    addSeg(...F.P(ax, az), ...F.P(bx, bz), R + 0.1);
  };
  const drumA = Math.atan2(0.5, -0.866);
  drum(...axis(2, -2.8), 5.2, 0.42, 'croc', drumA);
  drum(...axis(3, 3), 4.6, 0.38, 'hog', drumA);
  { const [bx, bz] = axis(4, -4.6), c = Math.cos(drumA), s = Math.sin(drumA), x = bx - CX, z = bz - CZ, y = G(bx, bz); wood.dark.push(new THREE.BoxGeometry(2, 0.07, 0.42).rotateY(-drumA).translate(x, y + 0.46, z));
    for (const e of [-0.85, 0.85]) wood.dark.push(new THREE.BoxGeometry(0.08, 0.46, 0.38).rotateY(-drumA).translate(x + c * e, y + 0.23, z + s * e)); }

  // ---- Kwoma posts: black, painted with yellow bands edged white, red and white shields with dotted rims and sprawling turtles
  const painted = (wx, wz, H, R, lean, leanA, shape) => { const x0 = wx - CX, z0 = wz - CZ, y0 = G(wx, wz) - 0.2, nr = Math.round(H / 0.15), nc = 18, cols = { k: [], y: [], w: [], m: [] }, C = 6.283 * R;
    const Rr = t => R * (1.04 - 0.24 * t + 0.1 * Math.sin(t * 6 + shape)) * (t > 0.95 ? (1 - t) / 0.05 * 0.75 + 0.25 : 1);
    const at = (i, j) => { const t = i / nr, a = j / nc * 6.283 + shape, R0 = Rr(t), y = y0 + H * t, d = lean * t * H; return [x0 + Math.cos(leanA) * d + Math.cos(a) * R0, y, z0 + Math.sin(leanA) * d + Math.sin(a) * R0]; };
    const paint = (i, j) => { const t = (i + 0.5) / nr, m = H * t, arc = ((j + 0.5) / nc - 0.5) * C;
      if (t < 0.045 || (t > 0.075 && t < 0.1)) return (i + j) % 2 ? 'w' : 'y'; if (t < 0.075) return 'k';
      // a yellow band edged in white and maroon, winding up the back of the post
      const wind = Math.abs(((arc + C / 2 + Math.sin(m * 1.7 + shape) * C * 0.11) % C + C) % C - C / 2); const dw = Math.abs(wind - C * 0.32);
      if (dw < 0.09) return 'y'; if (dw < 0.15) return 'w'; if (dw < 0.2) return 'm';
      // ringed shields stacked up the front, with little white legs
      const sp = 0.75 + R * 0.5, k = Math.round((m - 0.5) / sp), dy = m - 0.5 - k * sp, dx = arc + (k % 2 ? R * 0.3 : -R * 0.3), d = Math.hypot(dx, dy), S = R * 0.85;
      if (d < S * 0.28) return 'k'; if (d < S * 0.48) return 'm'; if (d < S * 0.72) return 'y'; if (d < S * 0.82) return 'k'; if (d < S) return 'w';
      if (Math.abs(Math.abs(dx) - Math.abs(dy)) < 0.05 && d < S * 1.5) return 'w';
      return (i % 3 === 1 && (j + (i >> 1)) % 2 === 0) ? 'w' : 'k'; };
    for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) cols[paint(i, j)].push(...quadT(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)));
    put(F, triGeo(cols.k), '#1c1a1a'); put(F, triGeo(cols.y), '#cfa73c'); put(F, triGeo(cols.w), '#e6dfcc'); put(F, triGeo(cols.m), '#7a2526');
    for (let i = 0; i < 16; i++) { const a = i / 16 * 6.28 + r() * 0.3, d = R + 0.5 + r() * 0.8, sx = x0 + Math.cos(a) * d, sz = z0 + Math.sin(a) * d; stones.push(rock(sx, gy(F, sx, sz) + 0.08, sz, 0.2 + r() * 0.2, 0.14 + r() * 0.14, 0.18 + r() * 0.2)); }
    post(F, x0, z0, R + 0.15); };
  painted(-282.4, 284.5, 5.6, 0.42, 0.05, 0.6, 1);
  painted(-280, 287.2, 5, 0.38, 0.09, 2.6, 3);
  painted(-284.6, 288.6, 3.2, 0.2, 0.02, 1, 5);
  // the short post's arms and head stones aside: a pale little face near its top
  { const x = -284.6 - CX + 0.2, z = 288.6 - CZ, y = G(-284.6, 288.6) + 2.2; light.push(lump(x, y, z, 0.2, 0.25, 0.16)); dark.push(lump(x + 0.14, y + 0.07, z - 0.08, 0.04, 0.04, 0.04), lump(x + 0.14, y + 0.07, z + 0.08, 0.04, 0.04, 0.04)); wood.dark.push(new THREE.BoxGeometry(0.1, 0.8, 0.1).rotateZ(0.8).translate(x - 0.3, y + 0.7, z)); }

  // ---- wood figures on plinths. Thinker: hands at the cheeks, knees up, big round eyes (photos; Roadside America).
  const figure = (wx, wz, H, rot, tone, thinker) => { const x = wx - CX, z = wz - CZ, y = G(wx, wz), c = Math.cos(rot), s = Math.sin(rot), o = (d, e = 0) => [x + c * d - s * e, z + s * d + c * e], ts = wood[tone], Pl = H * 0.3, hR = H * 0.135, Y = y + Pl;
    tubeT([{ x, y: y - 0.2, z, r: H * 0.17 }, { x, y: y + Pl * 0.6, z, r: H * 0.15 }, { x, y: Y, z, r: H * 0.13 }], 8, 0, ts);
    tubeT([{ x, y: Y, z, r: H * 0.1 }, { x, y: Y + H * 0.14, z, r: H * 0.13 }, { x, y: Y + H * 0.3, z, r: H * 0.11 }, { x, y: Y + H * 0.42, z, r: H * 0.075 }], 7, 0, ts);
    const hc = Y + H * 0.54; ts.push(lump(...[o(hR * 0.1)[0], hc, o(hR * 0.1)[1]], hR, hR * 1.2, hR * 0.95, 1));
    for (const e of [-1, 1]) { const [ex, ez] = o(hR * 0.9, e * hR * 0.45); light.push(aim(new THREE.CylinderGeometry(hR * 0.28, hR * 0.28, 0.05, 7).rotateX(Math.PI / 2), rot).translate(ex, hc + hR * 0.25, ez)); const [dx, dz] = o(hR * 0.96, e * hR * 0.45); dark.push(aim(new THREE.CylinderGeometry(hR * 0.13, hR * 0.13, 0.05, 6).rotateX(Math.PI / 2), rot).translate(dx, hc + hR * 0.25, dz));
      const [kx, kz] = o(hR * 0.9, e * H * 0.11); ts.push(lump(kx, Y + H * 0.14, kz, H * 0.06, H * 0.09, H * 0.06));
      if (thinker) { const [ax, az] = o(hR * 0.75, e * hR * 0.98), L = H * 0.3; tubeT([{ x: kx, y: Y + H * 0.2, z: kz, r: H * 0.03 }, { x: ax, y: hc - hR * 0.5, z: az, r: H * 0.03 }], 5, 0, ts); ts.push(lump(ax, hc - hR * 0.45, az, H * 0.04, H * 0.05, H * 0.04)); } else { const [ax, az] = o(0, e * H * 0.13); ts.push(new THREE.BoxGeometry(H * 0.05, H * 0.3, H * 0.05).translate(ax, Y + H * 0.26, az)); } }
    const [nx, nz] = o(hR * 1.02); light.push(lump(nx, hc - hR * 0.1, nz, hR * 0.2, hR * 0.38, hR * 0.22)); const [mx, mz] = o(hR * 0.92); dark.push(aim(new THREE.BoxGeometry(hR * 0.8, 0.05, 0.05), rot).translate(mx, hc - hR * 0.58, mz));
    if (thinker) { const pts = []; for (let i = 0; i < 8; i++) { const a = i / 8 * 6.28; pts.push({ x: x + Math.cos(a) * hR * 0.92, y: hc + hR * 1.05, z: z + Math.sin(a) * hR * 0.92 }); } for (const p of pts) ts.push(lump(p.x, p.y, p.z, hR * 0.2, hR * 0.15, hR * 0.2)); }
    post(F, x, z, H * 0.17); };
  figure(-309, 314.5, 3.5, 0.2, 'pale', true);  // the Thinker (Yerakdu)
  figure(-301, 322, 3, 2.4, 'grey', false);     // Kawatukit
  figure(-316, 318, 3.1, -0.4, 'grey', false);  // a Kura figure

  // ---- the eagle on the shoulders of an ancestress, at the entrance by Santa Teresa and Lomita (Wikipedia, photo)
  { const wx = -276, wz = 256, x = wx - CX, z = wz - CZ, y = G(wx, wz), t = wood.pale, B = y + 4.1, ang = -0.8, wc = Math.cos(ang), ws = Math.sin(ang);
    tubeT([{ x, y: y - 0.2, z, r: 0.3 }, { x, y: y + 0.9, z, r: 0.24 }, { x, y: y + 1.5, z, r: 0.27 }, { x, y: y + 2.1, z, r: 0.22 }, { x, y: y + 2.8, z, r: 0.27 }, { x, y: y + 3.2, z, r: 0.14 }], 7, 0, t);
    t.push(lump(x, y + 3.5, z, 0.25, 0.32, 0.23));
    for (const e of [-1, 1]) { t.push(lump(x + ws * e * 0.15 + wc * 0.2, y + 2.7, z - wc * e * 0.15 + ws * 0.2, 0.11, 0.13, 0.11)); t.push(new THREE.BoxGeometry(0.1, 1.1, 0.1).translate(x + ws * e * 0.32, y + 3.3, z - wc * e * 0.32)); }
    t.push(lump(x, B + 0.5, z, 0.48, 0.8, 0.42, 1));
    tubeT([{ x, y: B + 1.1, z, r: 0.22 }, { x: x + wc * 0.08, y: B + 2, z: z + ws * 0.08, r: 0.09 }], 6, 0, t); t.push(lump(x + wc * 0.14, B + 2.05, z + ws * 0.14, 0.14, 0.11, 0.1));
    for (const e of [-1, 1]) for (let i = 0; i < 7; i++) { const L = 2.5 - i * 0.14, a = 0.45 + i * 0.13, sx = ws * e * Math.cos(a), sy = Math.sin(a), sz = -wc * e * Math.cos(a), bx = x + ws * e * 0.3, by = B + 0.6 + i * 0.13, bz = z - wc * e * 0.3, ex = bx + sx * L, ey = by + sy * L, ez = bz + sz * L, wd = 0.2;
      const ts = [[bx - wc * wd, by, bz - ws * wd], [ex, ey, ez], [bx + wc * wd, by, bz + ws * wd]]; light.push(triGeo([ts, [ts[2], ts[1], ts[0]]])); }
    post(F, x, z, 0.35);
  }

  // ---- pumice: dark lumpy masses with goggle eyes, some on low plinths; the pale banded block; Gates of Hell, heads all over (photos)
  const pum = [], pumP = [];
  const pumice = (wx, wz, S, rot, kind, list = pum) => { const x = wx - CX, z = wz - CZ, y = G(wx, wz) - 0.1, c = Math.cos(rot), s = Math.sin(rot), Hh = S * 1.1;
    const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position; // rough, not smooth for (let i = 0; i < p.count; i++) { const q = 1 + (Math.sin(p.getX(i) * 6 + rot) + Math.cos(p.getZ(i) * 4 + p.getY(i) * 5)) * 0.1; p.setXYZ(i, p.getX(i) * q, p.getY(i) * q, p.getZ(i) * q); }
    list.push(g.scale(S * 0.86, Hh * 0.92, S * 0.72).rotateY(-rot).translate(x, y + Hh * 0.8, z));
    for (const e of [-1, 1]) { const o = (d, f) => [x + c * d - s * f, z + s * d + c * f]; const [kx, kz] = o(S * 0.42, e * S * 0.5); list.push(lump(kx, y + Hh * 0.34, kz, S * 0.34, S * 0.36, S * 0.3)); const [ax, az] = o(S * 0.1, e * S * 0.78); list.push(lump(ax, y + Hh * 1.05, az, S * 0.26, S * 0.5, S * 0.26)); }
    for (let i = 0; i < 4; i++) { const a = r() * 6.28, u = 0.35 + r() * 0.6; list.push(lump(x + Math.cos(a) * S * 0.7 * Math.sqrt(1 - u * u + 0.1), y + Hh * (0.8 + u * 0.85), z + Math.sin(a) * S * 0.6 * Math.sqrt(1 - u * u + 0.1), S * 0.12, S * 0.1, S * 0.12)); }
    const head = (t, e, H0, hr) => { const fx = x + c * S * 0.6 * t - s * e, fz = z + s * S * 0.6 * t + c * e, fy = y + H0; list.push(lump(fx, fy, fz, hr, hr * 1.15, hr * 0.85)); for (const k of [-1, 1]) { const ex = fx + c * hr * 0.75 - s * k * hr * 0.42, ez = fz + s * hr * 0.75 + c * k * hr * 0.42; pumP.push(aim(new THREE.CylinderGeometry(hr * 0.3, hr * 0.3, 0.05, 5).rotateX(Math.PI / 2), rot).translate(ex, fy + hr * 0.25, ez)); dark.push(aim(new THREE.CylinderGeometry(hr * 0.14, hr * 0.14, 0.06, 4).rotateX(Math.PI / 2), rot).translate(ex + c * 0.02, fy + hr * 0.25, ez + s * 0.02)); } };
    if (kind === 'gate') { for (let i = 0; i < 9; i++) { const H0 = S * (0.45 + (i % 3) * 0.55), e = (i - 4) * S * 0.14; head(1 - Math.abs(e) * 0.2 / S, e, H0, S * 0.15); } }
    else head(1, 0, Hh * 1.05, S * 0.42);
    post(F, x, z, S * 0.65); };
  pumice(-312, 305, 1.25, 0.8, 'frog');
  pumice(-320, 315, 1.05, 0.2, 'head');
  pumice(-325, 322, 1.2, 0.5, 'head');
  pumice(-305, 322, 0.9, 0.3, 'head');
  pumice(-308, 328, 1.5, 0.9, 'gate');
  pumice(-297, 321, 1, 2.8, 'head');
  putAll(F, pum, ['#39352f', '#6a6356', 0, 3.2]); putAll(F, pumP, '#8d8574');
  { const x = -318 - CX, z = 300 - CZ, y = G(-318, 300), S = 1; const blk = new THREE.BoxGeometry(1.7, 2, 1.3, 2, 3, 2), p = blk.attributes.position; for (let i = 0; i < p.count; i++) { const q = 0.08 * Math.sin(i * 2.3); p.setXYZ(i, p.getX(i) + q, p.getY(i), p.getZ(i) - q); } put(F, blk.rotateY(-0.5).translate(x, y + 0.9, z), ['#a89a7e', '#d0c3a5', 0, 3]);
    const c = Math.cos(0.5), s = Math.sin(0.5), fx = x + s * 0.68, fz = z + c * 0.68; for (const e of [-0.34, 0.34]) dark.push(lump(fx + c * e, y + 1.3, fz - s * e, 0.14, 0.14, 0.07)); light.push(new THREE.BoxGeometry(0.2, 0.7, 0.14).rotateY(-0.5).translate(fx, y + 1.05, fz)); dark.push(new THREE.BoxGeometry(0.7, 0.07, 0.08).rotateY(-0.5).translate(fx, y + 0.56, fz)); post(F, x, z, 1); }

  // ---- yucca and dracaena on short trunks, and low strappy beds, in bands round the clearing (photosphere, photos). Double-sided blades.
  const blades = [], stems = [];
  const rosette = (wx, wz, H, L, n) => { const x = wx - CX, z = wz - CZ, y = G(wx, wz); if (H > 0.2) stems.push(new THREE.CylinderGeometry(0.1, 0.14, H, 5, 1, true).translate(x, y + H / 2, z));
    for (let i = 0; i < n; i++) { const a = i * 2.39996 + r(), up = 0.2 + (i / n) * 1.15, c = Math.cos(a), s = Math.sin(a), W = 0.09 + L * 0.03, m1 = [x - s * W, y + H, z + c * W], m2 = [x + s * W, y + H, z - c * W], e = [x + c * L * Math.cos(up), y + H + L * Math.sin(up), z + s * L * Math.cos(up)]; blades.push([m1, e, m2], [m2, e, m1]); } };
  for (const [x, z, h] of [[-306, 275, 1.6], [-312, 276, 0.3], [-317, 279, 1], [-321, 288, 0.2], [-294, 272, 2], [-288, 274, 0.3], [-322, 300, 1.4], [-315, 307, 0.8], [-280, 274, 1.1], [-278, 263, 2.3], [-273, 259, 1.6], [-279, 252, 2.6], [-272, 253, 0.8], [-282, 260, 0.3], [-284, 298, 0.2], [-302, 310, 1.2], [-311, 325, 0.4], [-295, 330, 1.2], [-289, 322, 0.6], [-321, 307, 0.3], [-326, 310, 1.2]]) rosette(x, z, h, 1.2 + (h > 0.5 ? 0.3 : 0), 11);
  for (let i = 0; i < 36; i++) { const a = r() * 6.28, R = 18 + r() * 8, x = -299 + Math.cos(a) * R * 1.05, z = 291 + Math.sin(a) * R * 0.95; if (x > -285 && z > 300) continue; if (x < -331 + (z - 230) * -0.27 || x > -284 + (z < 280 ? (280 - z) * 0.3 : 0)) continue; rosette(x, z, 0, 0.55 + r() * 0.3, 5); }
  putAll(F, stems, '#6b5a47');
  put(F, triGeo(blades), ['#2f5f33', '#86b05a', 0, 3]);

  // ---- benches on the clearing's edge (the blog mentions them; the one by the drums is in the photosphere)
  for (const [wx, wz, a] of [[-293, 301, 0.4], [-288, 281, 1.2], [-314, 310, -0.6]]) { const x = wx - CX, z = wz - CZ, y = G(wx, wz); wood.dark.push(new THREE.BoxGeometry(2, 0.08, 0.45).rotateY(a).translate(x, y + 0.46, z), new THREE.BoxGeometry(0.1, 0.46, 0.4).rotateY(a).translate(x + Math.cos(a) * 0.85, y + 0.23, z - Math.sin(a) * 0.85), new THREE.BoxGeometry(0.1, 0.46, 0.4).rotateY(a).translate(x - Math.cos(a) * 0.85, y + 0.23, z + Math.sin(a) * 0.85)); }

  for (const t of ['pale', 'grey', 'dark']) { const arr = wood[t], tris = arr.filter(a => Array.isArray(a)), geos = arr.filter(a => !Array.isArray(a)); const all = tris.length ? [triGeo(tris), ...geos] : geos; putAll(F, all, [TONES[t][0], TONES[t][1], -0.5, 11]); }
  if (grooves.length) put(F, triGeo(grooves), '#2c241d');
  putAll(F, stones, ['#332f2b', '#5f574b', -0.5, 1.5]); putAll(F, light, '#b9a688'); putAll(F, dark, '#1d1916');
}
