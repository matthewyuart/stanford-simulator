// Far-view cost, with nothing to change up close. Shared and automatic: landmark builders don't call anything here.
//   splitChunks: the 250 m building chunks become coarse massing meshes (always drawn) and near-only meshes of small parts.
//   mergeLoTiles: one draw call per block of far ground tiles instead of one per tile.
//   outerTerrain: the 10 m terrain around campus loses the part buried under the campus tiles and frustum-culls in blocks.
//   blobSectors: far canopy blobs sorted by bearing, so only those on the camera's side go in the instance buffer.
// Trade-offs and numbers: docs/AGENTS-LOG.md ("perf").

const NAMES = ['position', 'normal', 'aCol', 'aTrim', 'aGlass', 'aWall', 'aWin', 'aWin2', 'aGround'];

// A triangle is a small part if its longest edge is under EDGE. Where small parts pile up into real coverage (paving laid
// tile by tile, a wall of small quads) their area in a 3 CELL m box passes DENSE and they stay in the massing, so far views
// keep every surface and only lose furniture, rails and bars. DETAIL_FAR is where small parts have dithered out at a wide
// lens: past it their longest edge is under about 4 px at 2552x1800. Narrower lenses push it out (see update).
const EDGE = 1.0, CELL = 5, DENSE = 15, COARSE = 400, FINE = 250, DETAIL_FAR = 300, DETAIL_FADE = 60, WIDE_TAN = 0.77;

function freeArray() { this.array = null; } // BufferAttribute.onUpload: drop the CPU copy once it is on the GPU (bounds are computed before)

export function splitChunks({ THREE, scene, meshes, mat }) {
  const uDetailFar = { value: new THREE.Vector2(DETAIL_FAR - DETAIL_FADE, DETAIL_FAR) };
  const detailMat = new THREE.ShaderMaterial({ side: mat.side, defines: { DETAIL_FADE: 1 }, uniforms: { ...mat.uniforms, uDetailFar }, vertexShader: mat.vertexShader, fragmentShader: mat.fragmentShader });

  const stride = NAMES.map(n => meshes[0].geometry.attributes[n].itemSize);
  const cellKey = (x, y, z) => (Math.floor(x / CELL) + 4000) * 64000000 + (Math.floor(z / CELL) + 4000) * 8000 + Math.floor(y / CELL) + 200;
  const edge2 = (p, a, b) => { const x = p[a] - p[b], y = p[a + 1] - p[b + 1], z = p[a + 2] - p[b + 2]; return x * x + y * y + z * z; };
  const area = new Map(), lim = EDGE * EDGE;
  for (const m of meshes) { // area of small parts per box
    const p = m.geometry.attributes.position.array;
    for (let i = 0; i < p.length; i += 9) {
      const e = Math.max(edge2(p, i, i + 3), edge2(p, i + 3, i + 6), edge2(p, i + 6, i));
      if (e >= lim) continue;
      const ux = p[i + 3] - p[i], uy = p[i + 4] - p[i + 1], uz = p[i + 5] - p[i + 2], vx = p[i + 6] - p[i], vy = p[i + 7] - p[i + 1], vz = p[i + 8] - p[i + 2];
      const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx, k = cellKey((p[i] + p[i + 3] + p[i + 6]) / 3, (p[i + 1] + p[i + 4] + p[i + 7]) / 3, (p[i + 2] + p[i + 5] + p[i + 8]) / 3);
      area.set(k, (area.get(k) ?? 0) + Math.hypot(cx, cy, cz) / 2);
    }
  }
  const memo = new Map(), dense = k => { // summed over the box and its neighbours, so one wall doesn't come out patchy
    let d = memo.get(k);
    if (d === undefined) {
      let sum = 0;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) sum += area.get(k + a * 64000000 + b * 8000 + c) ?? 0;
      memo.set(k, d = sum >= DENSE);
    }
    return d;
  };
  const bins = new Map(); // key -> { detail, at: flat list of source mesh index, first vertex }
  const binOf = (detail, x, z) => {
    const S = detail ? FINE : COARSE, k = (Math.floor(x / S) + 100) * 1000 + Math.floor(z / S) + 100 + (detail ? 1e7 : 0);
    let b = bins.get(k); if (!b) bins.set(k, b = { detail, at: [] }); return b;
  };
  meshes.forEach((m, mi) => {
    const p = m.geometry.attributes.position.array;
    for (let i = 0, v = 0; i < p.length; i += 9, v += 3) {
      const x = (p[i] + p[i + 3] + p[i + 6]) / 3, y = (p[i + 1] + p[i + 4] + p[i + 7]) / 3, z = (p[i + 2] + p[i + 5] + p[i + 8]) / 3;
      const small = Math.max(edge2(p, i, i + 3), edge2(p, i + 3, i + 6), edge2(p, i + 6, i)) < lim;
      binOf(small && !dense(cellKey(x, y, z)), x, z).at.push(mi, v);
    }
  });
  const drawn = [], near = [];
  for (const { detail, at } of bins.values()) {
    const n = at.length / 2, g = new THREE.BufferGeometry();
    NAMES.forEach((name, a) => {
      const it = stride[a], out = new Float32Array(n * 3 * it), arrs = meshes.map(m => m.geometry.attributes[name].array), w = 3 * it;
      for (let t = 0, o = 0; t < n; t++) {
        const src = arrs[at[t * 2]], v = at[t * 2 + 1] * it;
        for (let q = 0; q < w; q++) out[o++] = src[v + q];
      }
      g.setAttribute(name, new THREE.BufferAttribute(out, it).onUpload(freeArray)); // ~115 bytes a vertex, 1.5 M vertices: the GPU's copy is the only one needed
    });
    g.computeBoundingSphere(); g.computeBoundingBox();
    const m = new THREE.Mesh(g, detail ? detailMat : mat); scene.add(m); drawn.push(m);
    if (detail) near.push(m); // stay visible until the first update, so compileAsync sees the detail program
  }
  bins.clear(); area.clear(); memo.clear(); // update() below would keep them alive through the shared closure scope
  // The originals leave the scene but stay world.solids (rays don't care): positions only from here.
  for (const m of meshes) { scene.remove(m); for (const n of NAMES) if (n !== 'position') m.geometry.deleteAttribute(n); }

  const update = camera => {
    const far = DETAIL_FAR * Math.max(1, WIDE_TAN / Math.tan(camera.fov * Math.PI / 360)), P = camera.position; // long lenses magnify: keep detail further out
    uDetailFar.value.set(far - DETAIL_FADE, far);
    for (const m of near) { const b = m.geometry.boundingBox; m.visible = b.distanceToPoint(P) < far; }
  };
  return { drawn, near, update, uDetailFar };
}

// Far ground tiles: tiles grouped into blocks of B x B. Each block is one mesh; a tile that goes near (its fine mesh takes over)
// drops out of the block's index. tiles: [{ lo: BufferGeometry, x0, z0 }], all with the same vertex and index counts.
export function mergeLoTiles({ THREE, scene, material, tiles, size, B = 4 }) {
  const blocks = new Map();
  tiles.forEach(t => {
    const k = `${Math.floor((t.x0 - tiles[0].x0) / (size * B))},${Math.floor((t.z0 - tiles[0].z0) / (size * B))}`;
    if (!blocks.has(k)) blocks.set(k, { tiles: [] }); blocks.get(k).tiles.push(t);
  });
  const meshes = [];
  for (const b of blocks.values()) {
    const vn = b.tiles[0].lo.attributes.position.count, inN = b.tiles[0].lo.index.count, n = b.tiles.length;
    const P = new Float32Array(vn * n * 3), N = new Float32Array(vn * n * 3), I = new Uint32Array(inN * n);
    b.full = new Uint32Array(inN * n); b.inN = inN; b.dirty = true;
    b.tiles.forEach((t, i) => {
      P.set(t.lo.attributes.position.array, i * vn * 3); N.set(t.lo.attributes.normal.array, i * vn * 3);
      const src = t.lo.index.array; for (let q = 0; q < inN; q++) b.full[i * inN + q] = src[q] + i * vn;
      t.block = b; t.loOn = true; t.lo.dispose(); t.lo = null;
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setIndex(new THREE.BufferAttribute(I, 1).setUsage(THREE.DynamicDrawUsage)); // rewritten by flush() as tiles come and go
    g.computeBoundingSphere();
    b.mesh = new THREE.Mesh(g, material); scene.add(b.mesh); meshes.push(b.mesh);
  }
  const setFar = (t, on) => { if (t.loOn !== on) { t.loOn = on; t.block.dirty = true; } };
  const flush = () => {
    for (const b of blocks.values()) if (b.dirty) {
      b.dirty = false;
      const ia = b.mesh.geometry.index; let c = 0;
      b.tiles.forEach((t, i) => { if (t.loOn) { ia.array.set(b.full.subarray(i * b.inN, (i + 1) * b.inN), c); c += b.inN; } });
      ia.needsUpdate = true; b.mesh.geometry.setDrawRange(0, c); b.mesh.visible = c > 0;
    }
  };
  return { meshes, setFar, flush };
}

// The outer terrain: triangles for which hidden(x, z) holds at all three corners are dropped, the rest go in B x B blocks that
// share one vertex buffer and frustum-cull on their own.
export function outerTerrain({ THREE, scene, material, geo, hidden, B = 4 }) {
  const P = geo.attributes.position, idx = geo.index.array, box = new THREE.Box3().setFromBufferAttribute(P);
  const W = (box.max.x - box.min.x) / B, D = (box.max.z - box.min.z) / B, lists = Array.from({ length: B * B }, () => []);
  let dropped = 0;
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i], b = idx[i + 1], c = idx[i + 2], ax = P.getX(a), az = P.getZ(a), bx = P.getX(b), bz = P.getZ(b), cx = P.getX(c), cz = P.getZ(c);
    if (hidden(ax, az) && hidden(bx, bz) && hidden(cx, cz)) { dropped++; continue; }
    const u = Math.min(B - 1, Math.floor(((ax + bx + cx) / 3 - box.min.x) / W)), v = Math.min(B - 1, Math.floor(((az + bz + cz) / 3 - box.min.z) / D));
    lists[v * B + u].push(a, b, c);
  }
  const meshes = [], s = new THREE.Box3(), pt = new THREE.Vector3();
  for (const l of lists) {
    if (!l.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', P); g.setAttribute('normal', geo.attributes.normal); g.setIndex(new THREE.BufferAttribute(new Uint32Array(l), 1));
    s.makeEmpty(); for (const q of l) s.expandByPoint(pt.fromBufferAttribute(P, q));
    g.boundingSphere = s.getBoundingSphere(new THREE.Sphere());
    const m = new THREE.Mesh(g, material); scene.add(m); meshes.push(m);
  }
  return { meshes, dropped };
}

// Far canopy blobs, one draw call a tier and no per-instance test: each pick is sorted into SECTORS by bearing from the pick
// point, and each frame only the sectors the lens can see (padded for the travel since that pick) sit in the buffer.
// Rewritten only when the view leaves what's already there, so most frames do nothing.
export function blobSectors(THREE, blobs, MAX) {
  const SECTORS = 72, SEC = Math.PI * 2 / SECTORS, MARGIN = 0.35; // extra rad kept on each side, so small turns don't upload
  const tiers = blobs.map(b => ({ b, sorted: new Float32Array(MAX * 16), start: new Int32Array(SECTORS + 1), n: 0, x: 0, z: 0, minR: 400, from: 0, to: -1 }));
  const secOf = new Int32Array(MAX), f = new THREE.Vector3(), r = new THREE.Vector3(), u = new THREE.Vector3(), TAU = Math.PI * 2;
  const set = (t, back, n, pos, minR) => {
    const T = tiers[t]; T.n = n; T.x = pos.x; T.z = pos.z; T.minR = minR; T.to = -1; T.b.count = 0;
    T.start.fill(0);
    for (let i = 0; i < n; i++) {
      const a = Math.atan2(back[i * 16 + 14] - pos.z, back[i * 16 + 12] - pos.x) + Math.PI, s = Math.min(SECTORS - 1, Math.floor(a / SEC));
      secOf[i] = s; T.start[s + 1]++;
    }
    for (let s = 0; s < SECTORS; s++) T.start[s + 1] += T.start[s];
    const next = T.start.slice();
    for (let i = 0; i < n; i++) T.sorted.set(back.subarray(i * 16, i * 16 + 16), next[secOf[i]]++ * 16);
  };
  const update = camera => {
    const e = camera.matrixWorld.elements, tv = Math.tan(camera.fov * Math.PI / 360), th = tv * camera.aspect;
    f.set(-e[8], -e[9], -e[10]); r.set(e[0], e[1], e[2]); u.set(e[4], e[5], e[6]);
    const bearing = Math.atan2(f.z, f.x);
    let half = 0, all = Math.abs(Math.asin(Math.max(-1, Math.min(1, f.y)))) + Math.atan(tv) > 1.4; // the zenith or nadir in view: every bearing is
    for (const a of [-1, 1]) for (const c of [-1, 1]) {
      const x = f.x + r.x * th * a + u.x * tv * c, z = f.z + r.z * th * a + u.z * tv * c;
      let d = Math.abs(Math.atan2(z, x) - bearing); if (d > Math.PI) d = TAU - d;
      half = Math.max(half, d);
    }
    for (const T of tiers) {
      if (!T.n) continue;
      const moved = Math.hypot(camera.position.x - T.x, camera.position.z - T.z), pad = Math.asin(Math.min(1, (moved + 20) / T.minR));
      const h = half + pad, full = all || h * 2 + MARGIN * 2 >= TAU - SEC * 2;
      const lo = bearing - h + Math.PI, hi = bearing + h + Math.PI; // in sector space: 0..TAU from -PI
      if (T.to >= 0 && (T.full ? full : (lo >= T.from && hi <= T.to) || (lo + TAU >= T.from && hi + TAU <= T.to) || (lo - TAU >= T.from && hi - TAU <= T.to))) continue;
      T.full = full; T.from = lo - MARGIN; T.to = hi + MARGIN;
      const a = T.b.instanceMatrix.array; let c = 0;
      const put = (s0, s1) => { const i0 = T.start[s0], i1 = T.start[s1]; a.set(T.sorted.subarray(i0 * 16, i1 * 16), c * 16); c += i1 - i0; };
      if (full) put(0, SECTORS);
      else {
        const s0 = Math.floor(T.from / SEC), s1 = Math.ceil(T.to / SEC); // may run off either end: wrap
        const w0 = ((s0 % SECTORS) + SECTORS) % SECTORS, len = Math.min(SECTORS, s1 - s0), w1 = w0 + len;
        if (w1 <= SECTORS) put(w0, w1); else { put(w0, SECTORS); put(0, w1 - SECTORS); }
      }
      T.b.count = c; T.b.instanceMatrix.clearUpdateRanges?.(); T.b.instanceMatrix.addUpdateRange?.(0, c * 16); T.b.instanceMatrix.needsUpdate = true;
    }
  };
  return { set, update };
}
