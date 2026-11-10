// The Oval's flower garden and lawn edge. Plan from OSM's walks (inner ring, the four radial cross-walks and the two main
// walks all fall symmetric about one centre and the Oval's long axis), checked against the Commons drone view ("Stanford
// University view of the Oval Arial View", undated, beds unplanted): a central bed in a box hedge, a ring walk, and four
// rounded crescent beds. The two side crescents have the main walks' bulge outside them, the two end ones just lawn behind
// a thin curb. Planting from ground photos: QT Luong's terragalleria usca37401 and the 2012 avcr8teur blog photo for the
// centre (white flowers, apparently begonias, with a broad red S reading from the Palm Drive side, top toward the Quad,
// as the 2007 Commons aerial also shows), "Stanford University (2018) - 08" and "view of the Oval" for the crescents (red,
// white along the outer edge and tips). Beds are seasonal: "Stanford University Oval 1" and the drone view show them bare.
//
// Frame: u along the long axis toward the Quad, v across it (a viewer facing the Quad has +v on their right), origin at
// the bed's centre. Three pieces: a canvas painted once and stamped into the ground paint (paving, soil, curbs, colour that
// carries the beds at a distance), one mesh of flower carpet, and hedges/curbs in the chunks.
const DEG = 105.12, A = DEG * Math.PI / 180, UX = Math.cos(A), UZ = Math.sin(A), VX = -UZ, VZ = UX;
export const OVAL_C = [64.3, -269.8];
const toWorld = (u, v) => [OVAL_C[0] + u * UX + v * VX, OVAL_C[1] + u * UZ + v * VZ];

const CROSS = 45.8 * Math.PI / 180, CROSS_W = 1.35; // radial cross-walks at +-45.8 degrees off the axis, half width (m)
const RING = [8.25, 6.75], RING_W = 1.2;            // inner ring walk: centreline semi-axes (OSM), half width
const HEDGE = [RING[0] - RING_W, RING[1] - RING_W], HEDGE_W = 0.95, CURB_W = 0.3; // box hedge just inside the ring walk, then a concrete curb
const BED = [HEDGE[0] - HEDGE_W - CURB_W, HEDGE[1] - HEDGE_W - CURB_W];
const ellR = (a, b, th) => 1 / Math.hypot(Math.cos(th) / a, Math.sin(th) / b);
const pol = (th, r) => [r * Math.cos(th), r * Math.sin(th)];
const ellipse = (a, b, n = 72) => Array.from({ length: n }, (_, i) => { const t = i / n * Math.PI * 2; return [a * Math.cos(t), b * Math.sin(t)]; });
const chaikin = (ring, passes = 2) => { for (let k = 0; k < passes; k++) ring = ring.flatMap((p, i) => { const q = ring[(i + 1) % ring.length]; return [[p[0] * 0.75 + q[0] * 0.25, p[1] * 0.75 + q[1] * 0.25], [p[0] * 0.25 + q[0] * 0.75, p[1] * 0.25 + q[1] * 0.75]]; }); return ring; };
const inPoly = (r, x, y) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
const segDist = (x, y, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t); };
const edgeDist = (r, x, y) => { let d = 1e9; for (let i = 0; i < r.length; i++) d = Math.min(d, segDist(x, y, r[i], r[(i + 1) % r.length])); return d; };

// Boundaries as curves: the main walks' bulge (centreline v = 16 - .0235 u^2 from OSM) and the end beds' curb.
const sideOuter = u => 14.8 - 0.0235 * u * u, endOuter = v => 16.5 - 0.028 * v * v;
const radial = (th, inside) => { let r = 6; while (r < 30 && inside(r * Math.cos(th), Math.abs(r * Math.sin(th)))) r += 0.02; return r; };
function crescent(th0, half, side) { // sector centred on th0, stopped short of the cross-walks either side
  const ri = th => ellR(RING[0] + RING_W + 0.12, RING[1] + RING_W + (side ? 0.75 : 0.12), th); // the side beds give the three benches a place on the ring's edge
  const ro = th => radial(th, side ? (u, v) => v < sideOuter(u) : (u, v) => Math.abs(u) < endOuter(v));
  const inner = [], outer = [], N = 26;
  for (let i = 0; i <= N; i++) {
    const t = i / N * 2 - 1, th = th0 + t * half;
    const pinch = (r) => Math.asin(Math.min(0.99, CROSS_W / r)) * Math.sign(t) * Math.pow(Math.abs(t), 6); // parallel to the cross-walk, not radial
    inner.push(pol(th - pinch(ri(th)), ri(th) + 0)); outer.push(pol(th - pinch(ro(th)), ro(th)));
  }
  const ring = chaikin([...inner, ...outer.reverse()], 2), n = ring.length, W = 13; // well-rounded tips, as the drone view shows them
  return ring.map((_, i) => { let x = 0, y = 0; for (let k = -W; k <= W; k++) { const p = ring[(i + k + n) % n]; x += p[0]; y += p[1]; } return [x / (2 * W + 1), y / (2 * W + 1)]; });
}
const BEDS = [crescent(0, CROSS, false), crescent(Math.PI / 2, Math.PI / 2 - CROSS, true), crescent(Math.PI, CROSS, false), crescent(-Math.PI / 2, Math.PI / 2 - CROSS, true)];
const OUTLINE_UV = chaikin(Array.from({ length: 96 }, (_, i) => {
  const th = i / 96 * Math.PI * 2, sec = Math.abs(Math.sin(th)) > Math.sin(CROSS);
  return pol(th, radial(th, sec ? (u, v) => v < sideOuter(u) + 2.4 : (u, v) => Math.abs(u) < endOuter(v) + 0.2));
}), 1);
export const OVAL_GARDEN = OUTLINE_UV.filter((_, i) => i % 2 === 0).map(p => toWorld(p[0], p[1])); // goes in PAVED: no turf or blades inside

// The S: a spine in (v, u), reading from the Palm Drive side. Fat and blocky, with a short near-level middle bar (2007
// aerial, terragalleria), not a calligraphic diagonal. Band width and curve are read by eye, nothing is measured.
const S_BAND = 1.9, S_CURVES = [[[3.0, 2.3], [3.0, 4.5], [-3.0, 4.5], [-3.0, 2.2]], [[-3.0, 2.2], [-3.0, 0.8], [-1.8, 0.35], [0, 0]], [[0, 0], [1.8, -0.35], [3.0, -0.8], [3.0, -2.2]], [[3.0, -2.2], [3.0, -4.5], [-3.0, -4.5], [-3.0, -2.3]]];

function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// Crescent colours: red, white along the outer edge and at the tips. The inner edge facing the ring walk stays red
// (blog photo looking across the far bed; 2018 photo looking in from outside). Fringe width is by eye.
const ARCS = [[0, CROSS, false], [Math.PI / 2, Math.PI / 2 - CROSS, true], [Math.PI, CROSS, false], [-Math.PI / 2, Math.PI / 2 - CROSS, true]];
function bedColours(c, path, red, white) { BEDS.forEach((ring, k) => { const [th0, half, side] = ARCS[k];
  c.save(); path(ring); c.clip(); c.fillStyle = red; c.fill(); c.strokeStyle = white; c.lineWidth = 2.1; c.stroke();
  c.beginPath(); for (let i = 0; i <= 24; i++) { const th = th0 + (i / 12 - 1) * half * 0.72, r = ellR(RING[0] + RING_W + 0.12, RING[1] + RING_W + (side ? 0.75 : 0.12), th), [u, v] = pol(th, r); if (i) c.lineTo(v, u); else c.moveTo(v, u); }
  c.strokeStyle = red; c.lineCap = 'round'; c.lineWidth = 4; c.stroke(); c.restore(); }); }
const WALK = '#a19d95'; // grey concrete, cooler than the campus default (Stanford University Oval 2, Stanford University (2018) - 08)

// ---- the ground: painted once, stamped into every repaint of the ground tiles
const GS = 46, GK = 16; let groundCanvas = null;
function gardenCanvas() {
  if (groundCanvas || typeof document === 'undefined') return groundCanvas;
  const cv = document.createElement('canvas'); cv.width = cv.height = GS * GK;
  const c = cv.getContext('2d'), r = rng(1980); c.setTransform(GK, 0, 0, GK, GS * GK / 2, GS * GK / 2); // (x, y) = (v, u) in metres
  const path = ring => { c.beginPath(); ring.forEach(([u, v], i) => i ? c.lineTo(v, u) : c.moveTo(v, u)); c.closePath(); };
  path(OUTLINE_UV); c.fillStyle = WALK; c.fill(); c.save(); c.clip();
  // concrete: a slight drift and the odd joint across the ring walk
  for (let i = 0; i < 500; i++) { c.fillStyle = r() < 0.5 ? 'rgba(90,80,66,0.05)' : 'rgba(255,248,232,0.05)'; const s = 0.4 + r() * 1.4; c.fillRect((r() - 0.5) * GS, (r() - 0.5) * GS, s, s); }
  c.restore();
  // the beds' colours under the carpet, carrying them beyond its range; dark soil at the edge, where the carpet's cut is uneven (blog photo)
  bedColours(c, path, '#8f2226', '#dcdcc4');
  for (const ring of BEDS) { c.save(); path(ring); c.clip(); c.strokeStyle = '#463a2a'; c.lineWidth = 0.8; c.stroke(); c.restore(); path(ring); c.strokeStyle = '#c4bdae'; c.lineWidth = 0.14; c.stroke(); } // and a thin concrete edging
  const hedge = ellipse(HEDGE[0], HEDGE[1]), curb = ellipse(BED[0] + CURB_W, BED[1] + CURB_W), bed = ellipse(BED[0], BED[1]), planted = ellipse(BED[0] - 0.75, BED[1] - 0.75);
  path(hedge); c.fillStyle = '#35592c'; c.fill(); path(curb); c.fillStyle = '#bdb6a6'; c.fill();
  path(bed); c.fillStyle = '#42582e'; c.fill(); // low ground cover over dark soil around the planting (blog photos)
  path(planted); c.fillStyle = '#dcdcc4'; c.fill();
  c.save(); path(planted); c.clip(); c.lineCap = 'butt'; c.lineJoin = 'round'; c.lineWidth = S_BAND; c.strokeStyle = '#8f2226';
  c.beginPath(); c.moveTo(S_CURVES[0][0][0], S_CURVES[0][0][1]); for (const [, b, cc, d] of S_CURVES) c.bezierCurveTo(b[0], b[1], cc[0], cc[1], d[0], d[1]); c.stroke();
  c.restore();
  return (groundCanvas = cv);
}
// Main walks as OSM has them, recoloured with the transverse joints of the photos. Ends stop where the Oval's lawn does.
const MAIN_WALKS = [[[85.1, -396.8], [55.4, -285.3]], [[48.9, -261.7], [29.0, -188.6]], [[52.4, -178.1], [73.2, -255.0]], [[79.6, -278.9], [109.8, -390.5]]];
export function paintOvalGarden(c, fine) {
  c.save(); c.lineCap = 'butt'; c.strokeStyle = WALK; c.lineWidth = 2.45;
  for (const [a, b] of MAIN_WALKS) { c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); }
  if (fine) { c.strokeStyle = 'rgba(92,82,68,0.5)'; c.lineWidth = 0.05; c.beginPath();
    for (const [a, b] of MAIN_WALKS) { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), tx = (b[0] - a[0]) / L, tz = (b[1] - a[1]) / L;
      for (let s = 2.8; s < L; s += 2.8) { const x = a[0] + tx * s, z = a[1] + tz * s; c.moveTo(x - tz * 1.2, z + tx * 1.2); c.lineTo(x + tz * 1.2, z - tx * 1.2); } }
    c.stroke(); }
  const cv = gardenCanvas();
  if (cv) { c.translate(OVAL_C[0], OVAL_C[1]); c.transform(VX, VZ, UX, UZ, 0, 0); c.drawImage(cv, -GS / 2, -GS / 2, GS, GS); }
  c.restore();
}

// ---- the flowers: one mesh, one draw call. A low lumpy height field for massed bedding (terragalleria usca37401), clipped
// to each bed's outline and easing to the ground there. Relief only: colour comes per fragment from the mask at the world
// position, and the blooms are procedural (propMat FLOWERS in stanford.js), so red/white edges and the S are independent of
// the mesh. aCol: unused, broad tone, how far up the lumps. Lump size and height are by eye.
const CROWN = 0.12, crownAt = (u, v) => { const q = (u / BED[0]) ** 2 + (v / BED[1]) ** 2; return q >= 1 ? 0 : CROWN * (1 - q); };
function maskCanvas() { // G: flowers grow here. R: they are red. Same (v, u) frame as gardenCanvas.
  const cv = document.createElement('canvas'); cv.width = cv.height = 512;
  const c = cv.getContext('2d'), k = 512 / GS; c.fillStyle = '#000'; c.fillRect(0, 0, 512, 512); c.setTransform(k, 0, 0, k, 256, 256);
  const path = ring => { c.beginPath(); ring.forEach(([u, v], i) => i ? c.lineTo(v, u) : c.moveTo(v, u)); c.closePath(); };
  bedColours(c, path, '#ff0', '#0f0');
  const planted = ellipse(BED[0] - 0.3, BED[1] - 0.3); path(planted); c.fillStyle = '#0f0'; c.fill();
  c.save(); path(planted); c.clip(); c.lineCap = 'butt'; c.lineWidth = S_BAND; c.strokeStyle = '#ff0';
  c.beginPath(); c.moveTo(S_CURVES[0][0][0], S_CURVES[0][0][1]); for (const [, b, cc, d] of S_CURVES) c.bezierCurveTo(b[0], b[1], cc[0], cc[1], d[0], d[1]); c.stroke(); c.restore();
  return cv;
}
export function ovalFlowers({ THREE, heightAt, mat }) {
  const P = [], No = [], Co = [], Ix = [], RINGS = [...BEDS, ellipse(BED[0] - 0.3, BED[1] - 0.3)];
  const BOX = RINGS.map(ring => [Math.min(...ring.map(p => p[0])) - 1, Math.max(...ring.map(p => p[0])) + 1, Math.min(...ring.map(p => p[1])) - 1, Math.max(...ring.map(p => p[1])) + 1]);
  const sdf = (u, v) => { let s = -1e9; RINGS.forEach((ring, k) => { const b = BOX[k]; if (u < b[0] || u > b[1] || v < b[2] || v > b[3]) return; const d = edgeDist(ring, u, v); s = Math.max(s, inPoly(ring, u, v) ? d : -d); }); return s; };
  const cv = maskCanvas(), mask = cv.getContext('2d').getImageData(0, 0, 512, 512).data;
  const inMask = (u, v) => { const x = Math.floor((v / GS + 0.5) * 512), y = Math.floor((u / GS + 0.5) * 512); return x >= 0 && y >= 0 && x < 512 && y < 512 && mask[(y * 512 + x) * 4 + 1] > 40; };
  const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  const vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, a = f * f * (3 - 2 * f), b = g * g * (3 - 2 * g); return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b; };
  const sst = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  // the height field: ground, plus soft lumps that ease down to nothing at the bed's edge
  const STEP = 0.25, H = 20, N = Math.round(2 * H / STEP), W = N + 1, at = (i, j) => j * W + i, on = new Uint8Array(W * W), D = new Float32Array(W * W), Gr = new Float32Array(W * W), Y = new Float32Array(W * W), Up = new Float32Array(W * W), Tn = new Float32Array(W * W), id = new Int32Array(W * W).fill(-1);
  const uOf = j => -H + j * STEP, vOf = i => -H + i * STEP;
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const u = uOf(j), v = vOf(i), s = 0.45;
    if (!(inMask(u, v) || inMask(u - s, v - s) || inMask(u + s, v - s) || inMask(u - s, v + s) || inMask(u + s, v + s))) continue;
    const k = at(i, j), d = sdf(u, v), [x, z] = toWorld(u, v), n = vn(u * 1.9, v * 1.9) * 0.65 + vn(u * 0.8 + 7, v * 0.8 + 3) * 0.35;
    on[k] = 1; D[k] = d; Gr[k] = heightAt(x, z) + 0.02 + crownAt(u, v); Y[k] = Gr[k] + sst(0, 0.38, d) * (0.05 + 0.09 * n); Up[k] = (0.45 + 0.55 * n) * (0.6 + 0.4 * sst(0, 0.25, d)); Tn[k] = vn(u * 0.55 + 20, v * 0.55); }
  const vertAt = (i, j) => { const k = at(i, j); if (id[k] >= 0) return id[k];
    const yy = (a, b) => (on[at(a, b)] ? Y[at(a, b)] : Y[k]), du = (yy(i, Math.min(N, j + 1)) - yy(i, Math.max(0, j - 1))) / (2 * STEP), dv = (yy(Math.min(N, i + 1), j) - yy(Math.max(0, i - 1), j)) / (2 * STEP);
    const gx = du * UX + dv * VX, gz = du * UZ + dv * VZ, l = Math.hypot(gx, 1, gz), [x, z] = toWorld(uOf(j), vOf(i));
    P.push(x, Y[k], z); No.push(-gx / l, 1 / l, -gz / l); Co.push(0, Tn[k], Up[k]); return (id[k] = P.length / 3 - 1); };
  // triangles of the grid clipped to the bed's outline (d = 0), so the edge is the outline's own smooth curve and nothing overhangs
  const edgeVert = (a, b) => { const ka = at(a[0], a[1]), kb = at(b[0], b[1]), t = D[ka] / (D[ka] - D[kb]), ia = vertAt(a[0], a[1]), ib = vertAt(b[0], b[1]), m3 = (A, o) => [0, 1, 2].map(c => A[ia * 3 + c] * (1 - t) + A[ib * 3 + c] * t);
    const [x, , z] = m3(P); P.push(x, Gr[ka] * (1 - t) + Gr[kb] * t, z); No.push(...m3(No)); Co.push(...m3(Co)); return P.length / 3 - 1; };
  const tri = q => { const ds = q.map(c => D[at(c[0], c[1])]); if (ds.every(d => d < 0)) return; const poly = [];
    q.forEach((c, n) => { const e = q[(n + 1) % 3], d0 = ds[n], d1 = ds[(n + 1) % 3]; if (d0 >= 0) poly.push(vertAt(c[0], c[1])); if ((d0 >= 0) !== (d1 >= 0)) poly.push(edgeVert(c, e)); });
    for (let n = 1; n < poly.length - 1; n++) Ix.push(poly[0], poly[n], poly[n + 1]); };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = [i, j], b = [i + 1, j], c = [i + 1, j + 1], e = [i, j + 1]; // a, a+v, a+u+v wind upward
    if (![a, b, c, e].every(q => on[at(q[0], q[1])])) continue; tri([a, b, c]); tri([a, c, e]); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(No, 3)); geo.setAttribute('aCol', new THREE.Float32BufferAttribute(Co, 3)); geo.setAttribute('aEmit', new THREE.Float32BufferAttribute(new Float32Array(P.length / 3), 1)); geo.setIndex(Ix);
  const tex = new THREE.CanvasTexture(cv); tex.flipY = false; tex.generateMipmaps = false; tex.minFilter = tex.magFilter = THREE.LinearFilter;
  mat.uniforms.uOvalMask = { value: tex }; mat.uniforms.uOvalFrame = { value: new THREE.Vector4(OVAL_C[0], OVAL_C[1], UX, UZ) };
  const m = new THREE.Mesh(geo, mat); geo.computeBoundingSphere(); m.userData.type = 'flower'; m.castShadow = false;
  return m;
}

// ---- hedges and curbs, flat colour in the shared chunks (called from landmarks-campus.js)
// The lawn's OSM outline; the low border runs just inside it, down both long sides and doubled across the Palm Drive end (photos).
const LAWN = [[98, -397], [88, -398], [79, -394], [55, -368], [41, -346], [32, -327], [24, -309], [13, -274], [10, -244], [10, -230], [11, -218], [14, -210], [17, -204], [22, -200], [48, -190], [70, -189], [81, -194], [88, -202], [105, -232], [114, -258], [121, -296], [122, -310], [122, -339], [121, -352], [119, -367], [112, -388], [104, -395]];
export function ovalHedges({ THREE, frame, heightAt, begin, put }) {
  begin('ovalGarden');
  const g0 = heightAt(OVAL_C[0], OVAL_C[1]), F = frame(OVAL_C[0], OVAL_C[1], DEG, g0), r = rng(1980);
  const gy = (u, v) => heightAt(...toWorld(u, v)) - g0;
  // a closed or open strip: [outerPts, innerPts, top(i)], top and two sides
  const strip = (O, I, top, closed) => { const pos = [], n = O.length, E = closed ? n : n - 1;
    const pt = (p, y) => [p[0], y, p[1]], tri = (a, b, c) => pos.push(...a, ...b, ...c);
    for (let i = 0; i < E; i++) { const j = (i + 1) % n, oa = O[i], ob = O[j], ia = I[i], ib = I[j];
      const ya = gy(oa[0], oa[1]) - 0.05, yb = gy(ob[0], ob[1]) - 0.05, ta = ya + top(i), tb = yb + top(j);
      const A0 = pt(oa, ya), B0 = pt(ob, yb), A1 = pt([oa[0] * 0.8 + ia[0] * 0.2, oa[1] * 0.8 + ia[1] * 0.2], ta), B1 = pt([ob[0] * 0.8 + ib[0] * 0.2, ob[1] * 0.8 + ib[1] * 0.2], tb);
      const C1 = pt([oa[0] * 0.2 + ia[0] * 0.8, oa[1] * 0.2 + ia[1] * 0.8], ta), D1 = pt([ob[0] * 0.2 + ib[0] * 0.8, ob[1] * 0.2 + ib[1] * 0.8], tb), C0 = pt(ia, ya), D0 = pt(ib, yb);
      tri(A0, A1, B1); tri(A0, B1, B0); tri(A1, C1, D1); tri(A1, D1, B1); tri(C1, C0, D0); tri(C1, D0, D1);
      if (!closed && i === 0) { tri(A0, C0, C1); tri(A0, C1, A1); } // end caps
      if (!closed && i === E - 1) { tri(B0, B1, D1); tri(B0, D1, D0); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g; };
  // box hedge round the centre, clipped: near-vertical sides, a flat top with a crisp edge, mottled along its length, the top paler than the shaded sides. Tones by eye.
  { const n = 84, O = ellipse(HEDGE[0], HEDGE[1], n), I = ellipse(HEDGE[0] - HEDGE_W, HEDGE[1] - HEDGE_W, n), pos = [], col = [];
    const hex = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; }, sideLo = hex('#26452a'), sideHi = hex('#44702f'), topA = hex('#4f7f35'), topB = hex('#6c9743');
    const mix = (a, b, t) => a.map((x, k) => x + (b[k] - x) * t), blotch = Array.from({ length: n }, () => r()), low = i => 0.5 + 0.5 * Math.sin(i * 0.61 + 1.3) * Math.cos(i * 0.23);
    const across = (i, t) => { const k = (i % n + n) % n; return [O[k][0] + (I[k][0] - O[k][0]) * t, O[k][1] + (I[k][1] - O[k][1]) * t]; };
    const topY = i => { const k = (i % n + n) % n, q = O[k]; return gy(q[0], q[1]) + 0.27 + (blotch[k] - 0.5) * 0.02; }, baseY = i => { const q = O[(i % n + n) % n]; return gy(q[0], q[1]) - 0.05; };
    const tone = (i, row) => { const k = (i % n + n) % n; return mix(topA, topB, Math.min(1, low(k + row * 5) * 0.4 + blotch[(k + row * 17) % n] * 0.6)); }; // one flat tone per patch of the top: shear marks, not a smooth gradient
    const quad = (a, b, c, d, ca, cb, cc, cd) => { for (const [p, q] of [[a, ca], [b, cb], [c, cc], [a, ca], [c, cc], [d, cd]]) { pos.push(...p); col.push(...q); } };
    const P3 = (p, y) => [p[0], y, p[1]];
    for (let i = 0; i < n; i++) { const j = i + 1, ya = topY(i), yb = topY(j), side = i => mix(sideHi, topA, blotch[(i % n + n) % n] * 0.35);
      // ellipse() runs +u toward +v, so these wind outward and up; batter 4 cm over the height
      quad(P3(across(i, 0), baseY(i)), P3(across(i, 0.05), ya), P3(across(j, 0.05), yb), P3(across(j, 0), baseY(j)), sideLo, side(i), side(j), sideLo);
      quad(P3(across(i, 0.05), ya), P3(across(i, 0.5), ya), P3(across(j, 0.5), yb), P3(across(j, 0.05), yb), tone(i, 0), tone(i, 0), tone(i, 0), tone(i, 0));
      quad(P3(across(i, 0.5), ya), P3(across(i, 0.95), ya), P3(across(j, 0.95), yb), P3(across(j, 0.5), yb), tone(i, 1), tone(i, 1), tone(i, 1), tone(i, 1));
      quad(P3(across(i, 0.95), ya), P3(across(i, 1), baseY(i)), P3(across(j, 1), baseY(j)), P3(across(j, 0.95), yb), side(i), sideLo, sideLo, side(j)); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); put(F, g, '#3f6a2c', true); }
  put(F, strip(ellipse(BED[0] + CURB_W, BED[1] + CURB_W, 72), ellipse(BED[0], BED[1], 72), () => 0.14, true), '#c2baa8');
  // the Carolyn Craig Franklin plaque on the curb, Palm Drive side (blog photos): 3:2, grey with a bronze edge. Size by eye. Tilted 6 degrees toward the walk, or separateCoplanar shuffles it with the curb's top.
  put(F, new THREE.BoxGeometry(0.26, 0.04, 0.42).rotateZ(6 * Math.PI / 180).translate(-(BED[0] + CURB_W / 2), gy(-BED[0], 0) + 0.105, 0), '#6e6f6b');
  // the border round the lawn: gaps where the main walks and their branches cross, none at the Quad end (open lawn to the kerb)
  const dense = []; for (let i = 0; i < LAWN.length; i++) { const a = LAWN[i], b = LAWN[(i + 1) % LAWN.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 3.5)); for (let k = 0; k < n; k++) dense.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); }
  const smooth = chaikin(dense, 1).filter((_, i) => i % 2 === 0);
  const toUV = ([x, z]) => { const dx = x - OVAL_C[0], dz = z - OVAL_C[1]; return [dx * UX + dz * UZ, dx * VX + dz * VZ]; };
  const CX = 71, CZ = -296, GAPS = [[85.1, -396.8], [109.8, -390.5], [113.2, -394], [29, -188.6], [52.4, -178.1]];
  let O = [], I = [], Hs = [];
  // A clipped shrub border, not a prism: a rounded (superellipse) section every 1.3 m, each station a little fatter, thinner
  // or taller than the last so the outline wanders, rounded noses at the gaps, smooth normals, and a painted
  // base-to-crown gradient with a tone per station (shear patches). Lumpiness by eye; no photo measured.
  const shrub = (O, I, hs) => { const st = [], R = 7, pos = [], col = [], idx = [];
    const hex = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; }, LO = hex('#33472c'), MID = hex('#55703c'), HI = hex('#8fa461');
    const mix = (a, b, t) => a.map((x, k) => x + (b[k] - x) * t);
    for (let i = 0; i < O.length - 1; i++) { const m = Math.max(1, Math.round(Math.hypot(O[i + 1][0] - O[i][0], O[i + 1][1] - O[i][1]) / 1.3));
      for (let k = 0; k < m; k++) { const t = k / m; st.push([mix(O[i], O[i + 1], t), mix(I[i], I[i + 1], t), hs[i] + (hs[i + 1] - hs[i]) * t]); } }
    st.push([O[O.length - 1], I[I.length - 1], hs[hs.length - 1]]);
    const n = st.length;
    st.forEach(([o, q, h], s) => { const e = Math.min(s, n - 1 - s), end = e === 0 ? 0.4 : e === 1 ? 0.84 : 1;
      const lump = 0.84 + 0.22 * r() + 0.07 * Math.sin(s * 0.9), wob = (r() - 0.5) * 0.3, fat = 0.9 + 0.2 * r(), tone = r();
      const cx = (o[0] + q[0]) / 2, cz = (o[1] + q[1]) / 2, hx = (o[0] - q[0]) / 2 * fat * end, hz = (o[1] - q[1]) / 2 * fat * end, y0 = gy(cx, cz) - 0.08;
      for (let k = 0; k < R; k++) { const a = Math.PI * k / (R - 1), c = Math.cos(a), t = Math.pow(Math.max(Math.sin(a), 0), 0.42), w = Math.sign(c) * Math.pow(Math.abs(c), 0.38) + wob * t;
        pos.push(cx + hx * w, y0 + t * h * 1.12 * lump * (0.45 + 0.55 * end), cz + hz * w);
        col.push(...mix(mix(LO, MID, Math.min(1, t * 1.5)), HI, Math.max(0, t - 0.5) * 2 * (0.45 + 0.55 * tone))); } });
    for (let s = 0; s < n - 1; s++) for (let k = 0; k < R - 1; k++) { const a = s * R + k, b = a + 1, c = a + R, d = c + 1; idx.push(a, b, c, b, d, c); }
    for (let k = 1; k < R - 1; k++) idx.push(0, k + 1, k, (n - 1) * R, (n - 1) * R + k, (n - 1) * R + k + 1); // close the noses
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
    if (g.attributes.normal.getY((R - 1) / 2 + R) < 0) { for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; } g.setIndex(idx); g.computeVertexNormals(); }
    return g.toNonIndexed(); };
  const flush = () => { if (O.length > 1) put(F, shrub(O, I, Hs), '#55703c', true); O = []; I = []; Hs = []; }; // olive, not lawn green (May 2011 photos, "view of the Oval"); the real shrubs are flecked with white blossom // olive, not lawn green (May 2011 photos, "view of the Oval"); the real shrubs are flecked with white blossom
  smooth.forEach((p, i) => { const dx = CX - p[0], dz = CZ - p[1], L = Math.hypot(dx, dz), keep = p[1] < -215 && !GAPS.some(g => Math.hypot(g[0] - p[0], g[1] - p[1]) < 3.2);
    if (!keep) { flush(); return; }
    const end = Math.min(1, Math.max(0, (-362 - p[1]) / 16)), inB = 1.7 + end * 1.8, H = 0.56 + end * 0.34; // deeper and taller across the Palm Drive end
    O.push(toUV([p[0] + dx / L * 0.3, p[1] + dz / L * 0.3])); I.push(toUV([p[0] + dx / L * inB, p[1] + dz / L * inB])); Hs.push(H * (0.84 + 0.16 * Math.sin(i * 1.3 + 0.6) + r() * 0.06)); });
  flush();
}
