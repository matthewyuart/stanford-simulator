// Stanford University at 1:1. Every building footprint, path, lawn, wood and mapped tree comes from
// OpenStreetMap, laid on real elevation and simplified into the Triton paper style. Landmarks the map
// can't describe (Hoover Tower's belfry, Memorial Church's mosaic, the Dish) are modelled by hand.
// Data: tools/build_stanford.py (OSM -> data/stanford.json), tools/lidar_*.py (USGS 3DEP LiDAR -> ground grids,
// measured building heights, trees), tools/roofs.py (straight-skeleton roofs), research in data/styles/.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createApp, styleMat, rng, at, segGeo, U, FOG, SHADOW, CAMFADE, TOON, makeMirror } from './kit.js';
import { grassLayer, birds, NOISE } from './nature.js';
import { makeTree, FOLIAGE_GLSL } from './trees.js';
import { bakeNightLights } from './sky.js';
import { splitChunks, mergeLoTiles, outerTerrain, blobSectors } from './far-lod.js';
import FOLIAGE from './foliage-presets.js'; // tree + grass tuning (treelab.html, grasslab.html)
import FOUNTAINS from './fountain-presets.js'; // the Red Hoop's levels, for the ground under it

const V3 = THREE.Vector3, V2 = THREE.Vector2;
// Data: loader.js fetches the compact pack (data/pack/, tools/pack_data.py; ~2 MB) and decodes it into the same
// structures the raw files gave (`?rawdata` loads the raw files). PACK.ROOFS / PACK.STYLES are the roof bake and
// research styles. window.__tritonLoad (stanford.html) is the loading bar.
import { loadWorld } from './loader.js';
import { isMobile } from './touch.js';
import { createWater, addWaterQuad } from './water.js'; // every fountain basin, pool and pond: surfaces, jets, splashes
import { swimPose } from './swim.js';
import { stadGround, stadInside, STAD_PAVED, STAD_PAINT, stadShrubs } from './stadium.js';
import { OVAL_C, OVAL_GARDEN, paintOvalGarden, ovalFlowers } from './oval-garden.js';
import { KMC_PAVED, KMC_LUSH, KMC_PALMS, KMC_LAMPS, KMC_BOX, kmcZone, kmcCutRoads, paintKnightCenter } from './knight-center.js';
const PACK = await loadWorld({ onProgress: f => window.__tritonLoad?.progress(f) });
const { data, dtmMeta, dtmBuf, outMeta, outBuf, LIDAR, LIDAR_TREES } = PACK;
const [LAT0, LON0] = data.origin, KX = 111320 * Math.cos(LAT0 * Math.PI / 180), KZ = 110574;
const proj = (lat, lon) => [(lon - LON0) * KX, -(lat - LAT0) * KZ];
const pts = a => { const o = []; for (let i = 0; i < a.length; i += 2) o.push([a[i] / 10, a[i + 1] / 10]); return o; };
const signedArea = r => { let s = 0; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
const ccw = r => signedArea(r) < 0 ? r.slice().reverse() : r;
const centroid = r => r.reduce((s, p) => [s[0] + p[0] / r.length, s[1] + p[1] / r.length], [0, 0]);
const inRing = (r, x, z) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, zi] = r[i], [xj, zj] = r[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };

// ---------------------------------------------------------------- terrain height (CPU + GPU, same bilinear)
// LiDAR bare earth: a 2 m grid over campus, a 10 m grid out to the foothills. Heights are re-zeroed so the
// Main Quad courtyard is y = 0.
const heightGrid = (m, buf) => { const F = new Float32Array(buf); for (let i = 0; i < F.length; i++) F[i] -= m.origin_ground; return { ...m, F, x1: m.x0 + (m.nx - 1) * m.d, z1: m.z0 + (m.nz - 1) * m.d }; };
const GI = heightGrid(dtmMeta, dtmBuf), GO = heightGrid(outMeta, outBuf);
const within = (G, x, z, pad = 0) => x >= G.x0 + pad && z >= G.z0 + pad && x <= G.x1 - pad && z <= G.z1 - pad;
const sample = (G, x, z) => {
  const gx = Math.min(Math.max((x - G.x0) / G.d, 0), G.nx - 1.001), gz = Math.min(Math.max((z - G.z0) / G.d, 0), G.nz - 1.001);
  const i = gx | 0, j = gz | 0, fx = gx - i, fz = gz - j, k = j * G.nx + i, F = G.F;
  const a = F[k] + (F[k + 1] - F[k]) * fx, b = F[k + G.nx] + (F[k + G.nx + 1] - F[k + G.nx]) * fx;
  return a + (b - a) * fz;
};
const heightAt = (x, z) => within(GI, x, z) ? sample(GI, x, z) : sample(GO, x, z);
// Height of the ground as drawn. The terrain meshes are triangles over a coarser lattice than the bilinear grid
// (4 m tiles on campus, 10 m outside), so between vertices the drawn surface can sit above heightAt in hollows;
// the player and the bike's wheels stand on this, with the same split diagonal as the meshes.
const TERRAIN_TILE = 300, TERRAIN_STEP = 4;
const latticeAt = (x0, z0, d, x, z) => {
  const gx = (x - x0) / d, gz = (z - z0) / d, i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j;
  const X = x0 + i * d, Z = z0 + j * d, h10 = heightAt(X + d, Z), h01 = heightAt(X, Z + d);
  if (fx + fz <= 1) { const h00 = heightAt(X, Z); return h00 + (h10 - h00) * fx + (h01 - h00) * fz; }
  const h11 = heightAt(X + d, Z + d); return h11 + (h01 - h11) * (1 - fx) + (h10 - h11) * (1 - fz);
};
const TILE_X1 = GI.x0 + TERRAIN_TILE * Math.ceil((GI.x1 - 1 - GI.x0) / TERRAIN_TILE), TILE_Z1 = GI.z0 + TERRAIN_TILE * Math.ceil((GI.z1 - 1 - GI.z0) / TERRAIN_TILE);
const drawnHeightAt = (x, z) => {
  const tiles = x >= GI.x0 && z >= GI.z0 && x <= TILE_X1 && z <= TILE_Z1, tile = tiles ? latticeAt(GI.x0, GI.z0, TERRAIN_STEP, x, z) : -1e9;
  return within(GI, x, z, 12) ? tile : Math.max(tile, latticeAt(GO.x0, GO.z0, 10, x, z));
};
const cells = (G, x0, z0, x1, z1, fn) => { // visit grid nodes inside a world-space box
  const i0 = Math.max(0, Math.floor((x0 - G.x0) / G.d)), i1 = Math.min(G.nx - 1, Math.ceil((x1 - G.x0) / G.d));
  const j0 = Math.max(0, Math.floor((z0 - G.z0) / G.d)), j1 = Math.min(G.nz - 1, Math.ceil((z1 - G.z0) / G.d));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fn(G.x0 + i * G.d, G.z0 + j * G.d, j * G.nx + i);
};
const bbox = r => [Math.min(...r.map(p => p[0])), Math.min(...r.map(p => p[1])), Math.max(...r.map(p => p[0])), Math.max(...r.map(p => p[1]))];

// Landmark frames, measured from the data so they sit exactly where the map says.
const B = data.buildings.map(b => ({ ...b, rings: b.r.map(pts) }));
const quad = B.find(b => b.n === 'Main Quad');
const court = quad.rings.slice(1).reduce((m, r) => Math.abs(signedArea(r)) > Math.abs(signedArea(m)) ? r : m);
const courtC = centroid(court);
const courtEdges = court.map((a, i) => [a, court[(i + 1) % court.length]]);
const southEdge = courtEdges.reduce((m, e) => (e[0][1] + e[1][1]) > (m[0][1] + m[1][1]) ? e : m);
const churchM = [(southEdge[0][0] + southEdge[1][0]) / 2, (southEdge[0][1] + southEdge[1][1]) / 2];
const longEdge = courtEdges.reduce((m, e) => Math.hypot(e[1][0] - e[0][0], e[1][1] - e[0][1]) > Math.hypot(m[1][0] - m[0][0], m[1][1] - m[0][1]) ? e : m);
const AXIS = Math.atan2(longEdge[1][1] - longEdge[0][1], longEdge[1][0] - longEdge[0][0]); // campus grid angle
const courtLen = Math.hypot(longEdge[1][0] - longEdge[0][0], longEdge[1][1] - longEdge[0][1]);
const courtWid = Math.abs(signedArea(court)) / courtLen;
const oval = pts(data.areas.grass.find(a => a.n === 'The Oval').r[0]), ovalC = centroid(oval);
const lake = data.areas.water.find(a => a.n === 'Lake Lagunita');
const lakeRing = lake ? pts(lake.r[0]) : null;
const DISH = proj(37.40864, -122.17895);

const segDist = (px, pz, r) => {
  let best = Infinity;
  for (let i = 0; i < r.length; i++) {
    const [ax, az] = r[i], [bx, bz] = r[(i + 1) % r.length], ex = bx - ax, ez = bz - az, L2 = ex * ex + ez * ez;
    const t = L2 ? Math.min(1, Math.max(0, ((px - ax) * ex + (pz - az) * ez) / L2)) : 0;
    best = Math.min(best, Math.hypot(px - ax - ex * t, pz - az - ez * t));
  }
  return best;
};
// Carve Lake Lagunita's basin into the height grid: a shallow dry bowl.
let lakeLevel = 0;
if (lakeRing) {
  lakeLevel = Math.min(...lakeRing.map(([x, z]) => heightAt(x, z))) - 0.25;
  const [x0, z0, x1, z1] = bbox(lakeRing);
  cells(GI, x0, z0, x1, z1, (x, z, k) => { if (inRing(lakeRing, x, z)) GI.F[k] = Math.min(GI.F[k], lakeLevel - 0.6 - 0.6 * Math.min(1, segDist(x, z, lakeRing) / 40)); });
}

// Grade a level pad under every building (plus a 6 m ramp), the way real sites are built: floors are
// level, so windows and arcades line up with the ground they stand on.
const RAMP = 6;
// Same result as the cell-by-cell inRing/segDist version (bit-identical), ~12x faster: per grid row the ring's
// even-odd crossings are computed once, and only edges within RAMP of the row are measured for the ramp.
function gradePad(G, r, g, ramp) {
  const n = r.length, ax = new Float64Array(n), az = new Float64Array(n), ex = new Float64Array(n), ez = new Float64Array(n), L2 = new Float64Array(n);
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < n; i++) {
    const a = r[i], b = r[(i + 1) % n]; ax[i] = a[0]; az[i] = a[1]; ex[i] = b[0] - a[0]; ez[i] = b[1] - a[1]; L2[i] = ex[i] * ex[i] + ez[i] * ez[i];
    x0 = Math.min(x0, a[0]); z0 = Math.min(z0, a[1]); x1 = Math.max(x1, a[0]); z1 = Math.max(z1, a[1]);
  }
  const i0 = Math.max(0, Math.floor((x0 - ramp - G.x0) / G.d)), i1 = Math.min(G.nx - 1, Math.ceil((x1 + ramp - G.x0) / G.d));
  const j0 = Math.max(0, Math.floor((z0 - ramp - G.z0) / G.d)), j1 = Math.min(G.nz - 1, Math.ceil((z1 + ramp - G.z0) / G.d));
  const cross = new Float64Array(n), near = new Int32Array(n), F = G.F;
  for (let j = j0; j <= j1; j++) {
    const z = G.z0 + j * G.d;
    let nc = 0, nn = 0;
    for (let i = 0, k = n - 1; i < n; k = i++) { // same arithmetic as inRing (edge i -> previous vertex k)
      const xi = r[i][0], zi = r[i][1], xj = r[k][0], zj = r[k][1];
      if ((zi > z) !== (zj > z)) cross[nc++] = (xj - xi) * (z - zi) / (zj - zi) + xi;
      if (Math.min(az[i], az[i] + ez[i]) - ramp <= z && Math.max(az[i], az[i] + ez[i]) + ramp >= z) near[nn++] = i;
    }
    for (let i = i0, k = j * G.nx + i0; i <= i1; i++, k++) {
      const x = G.x0 + i * G.d;
      let inside = false; for (let c = 0; c < nc; c++) if (x < cross[c]) inside = !inside;
      let t = 0;
      if (!inside) {
        let best = Infinity, bx = 0, bz = 0;
        for (let q = 0; q < nn; q++) {
          const e = near[q], u = L2[e] ? Math.min(1, Math.max(0, ((x - ax[e]) * ex[e] + (z - az[e]) * ez[e]) / L2[e])) : 0;
          const dx = x - ax[e] - ex[e] * u, dz = z - az[e] - ez[e] * u, d2 = dx * dx + dz * dz;
          if (d2 < best) { best = d2; bx = dx; bz = dz; }
        }
        t = best === Infinity ? 1 : Math.min(1, Math.hypot(bx, bz) / ramp);
      }
      F[k] = g + (F[k] - g) * t * t * (3 - 2 * t);
    }
  }
}
for (const b of [...B].sort((p, q) => Math.abs(signedArea(q.rings[0])) - Math.abs(signedArea(p.rings[0])))) {
  const r = b.rings[0], L = LIDAR?.[b.id];
  b.g = L ? L.ground - GI.origin_ground : r.reduce((a, [x, z]) => a + heightAt(x, z), 0) / r.length;
  if (b.id !== 'r18564360' && b.id !== 'w1357063452') gradePad(GI, r, b.g, RAMP); // not the stadium (its sunken bowl is real ground) or the press box bridge (on legs)
}
// FloMo's OSM ring gets one pad at 14.5, but LiDAR has its three north wings on ground ~11.15 (raw DTM 11.1-11.2 along Paloma's north side); landmarks-campus.js floMo() FLO_N.
{ const c = Math.cos(14.6 * Math.PI / 180), s = Math.sin(14.6 * Math.PI / 180), P = ([u, v]) => [-139 + u * c - v * s, 593 + u * s + v * c];
  for (const q of [[[-39.2, -12.5], [-80.5, -24.3], [-76.8, -37.4], [-36.6, -25.9]], [[-24.6, -27.5], [10.4, -50.8], [18.1, -39.3], [-16.9, -16]], [[18.5, -31.6], [52.0, -53.8], [59.3, -42.7], [23.2, -18.8]]]) gradePad(GI, q.map(P), 11.15, RAMP);
  gradePad(GI, [[-5.5, -6], [5.5, -6], [5.5, -2], [-5.5, -2]].map(([u, v]) => [-132.2 + u * 0.9453 + v * 0.326, 554.4 - u * 0.326 + v * 0.9453]), 11.15, RAMP); } // the entrance block's stoop
cells(GI, 650, -930, 950, -640, (x, z, k) => { GI.F[k] = stadGround(x, z, GI.F[k]); }); // the ground stays under the stadium's laid decks (stadium.js)
// Stanford Bookstore (landmarks-campus.js bookstore()): the terrace is the building's own level; four steps drop 0.72 m to the
// paver apron facing White Plaza, so the apron is graded below the pad's ramp. Frame: u east along the south-of-west front, v south.
const BOOK_XY = (u, v) => [104.9 + u * 0.96682 - v * 0.25545, 263.3 + u * 0.25545 + v * 0.96682];
gradePad(GI, [[-12, -6], [-0.2, -6], [-0.2, 35], [-12, 35]].map(p => BOOK_XY(...p)), (B.find(b => b.id === 'w232805686')?.g ?? 3.91) - 0.72, 3);
{ // Main Quad front (landmarks-quad.js): the terrace ends in a retaining wall at quad-frame N 130.6; below it the
  // Oval-side apron is graded level with the Oval so the front steps land on it instead of a 6 m ramp off the pad.
  const q = (E, N) => [-5.55 + 0.9664 * E + 0.2571 * N, -9.5 + 0.2571 * E - 0.9664 * N], o = q(0, 146);
  gradePad(GI, [q(-146, 130.6), q(146, 130.6), q(146, 139), q(-146, 139)], heightAt(o[0], o[1]), 3);
}
// Two fountain sites graded level (landmarks-campus.js termanPark, tannerIsland draw the rest): Terman Park's sunken
// decomposed-granite terrace, in a frame along its pool (Esri imagery, LiDAR bowl floor), and the raised island inside
// Tanner Fountain's ring road, its retaining wall a few steps above the road (photos).
const TERMAN_XY = (u, v) => [-285.6 + 0.96771 * u - 0.25207 * v, 162.9 + 0.25207 * u + 0.96771 * v];
const TERMAN_DG = [[-31, -14], [14, -16], [22.5, -10], [22.5, 7], [-31, 7.5]].map(p => TERMAN_XY(...p));
const TERMAN_LAWN = [[-52, -30], [34, -30], [38, 26], [-52, 30]].map(p => TERMAN_XY(...p)); // irrigated, not the dry grass around it
// The Red Hoop Fountain's sunken pool and seat steps by Green Library's east entrance (fountain-presets.js redHoop): the
// notch the OSM lawn leaves for it, paved so no grass grows through the steps
const RED_HOOP = [[-7.8, -5.35], [5.7, -5.35], [5.7, 8.4], [-7.8, 8.4]].map(([u, v]) => [247.3 + 0.96771 * u - 0.25207 * v, 110.8 + 0.25207 * u + 0.96771 * v]);
const TANNER_RING = Array.from({ length: 36 }, (_, i) => [305.6 + 17 * Math.cos(i * Math.PI / 18), -104.6 + 17 * Math.sin(i * Math.PI / 18)]);
const inTanner = (x, z) => Math.hypot(x - 305.6, z + 104.6) < 17.6;
gradePad(GI, TERMAN_DG, 2.02, 2.5);
{ // The ground under the Red Hoop's pit. The drawn ground is triangles over a 4 m lattice, too coarse to follow the treads,
  // so the lattice nodes round it are lowered just as far as every triangle needs to pass under the laid steps, coping and
  // water (the levels fountains.js builds from the preset), a few cm below; nodes the pit doesn't need keep the natural
  // grade, so the lawn and plaza meet the top steps. The 2 m nodes between follow the triangles (heightAt = drawn there).
  const P = FOUNTAINS.fountains.redHoop, B = P.basin, T = P.terrace, c = Math.cos(P.rot * Math.PI / 180), s = Math.sin(P.rot * Math.PI / 180);
  const W = (u, v) => [P.x + u * c - v * s, P.z + u * s + v * c], c0 = (B.r + B.lip) * Math.SQRT1_2, hw = B.r * Math.SQRT1_2;
  const N = Math.max(...T.n), ext = (k, i) => c0 + Math.min(i, T.n[k]) * T.tread[k], fin = [0, 1, 2, 3].map(k => ext(k, N));
  const Aw = T.apron?.w ?? [0, 0, 0, 0], ty = k => P.level + B.h + T.n[k] * T.rise - 0.01;
  const laid = (u, v) => { // the top surface, frame-local u, v: aprons (east, north and south own the corners), water, coping, treads
    if (u > fin[1]) return ty(1); if (v < -fin[2]) return ty(2); if (v > fin[3]) return ty(3); if (u < -fin[0]) return ty(0);
    if (Math.abs(u) <= hw && Math.abs(v) <= hw) return P.level + B.h - B.depth;
    for (let i = 0; i <= N; i++) if (u >= -ext(0, i) && u <= ext(1, i) && v >= -ext(2, i) && v <= ext(3, i)) return P.level + B.h + i * T.rise;
    return P.level + B.h + N * T.rise;
  };
  const D = TERRAIN_STEP, st = D / GI.d, S = [];
  for (let u = -fin[0] - Aw[0]; u <= fin[1] + Aw[1] + 1e-6; u += 0.2) for (let v = -fin[2] - Aw[2]; v <= fin[3] + Aw[3] + 1e-6; v += 0.2) {
    const [x, z] = W(u, v), gx = (x - GI.x0) / D, gz = (z - GI.z0) / D, I = Math.floor(gx), J = Math.floor(gz), fx = gx - I, fz = gz - J;
    const k = (i, j) => (j * st) * GI.nx + i * st;
    S.push(fx + fz <= 1 ? [k(I, J), k(I + 1, J), k(I, J + 1), 1 - fx - fz, fx, fz, laid(u, v) - 0.06] : [k(I + 1, J + 1), k(I, J + 1), k(I + 1, J), fx + fz - 1, 1 - fx, 1 - fz, laid(u, v) - 0.06]);
  }
  const F = GI.F, touched = new Set(), fk = new Map(), top = k => P.level + B.h + T.n[k] * T.rise;
  { // first the ring of lattice nodes just outside the steps is levelled with the top step on its side (the lowest, at a corner), so lawn and plaza meet it flush
    const [x0, z0, x1, z1] = bbox([W(-fin[0] - D, -fin[2] - D), W(fin[1] + D, -fin[2] - D), W(fin[1] + D, fin[3] + D), W(-fin[0] - D, fin[3] + D)]);
    for (let J = Math.ceil((z0 - GI.z0) / D); J <= Math.floor((z1 - GI.z0) / D); J++) for (let I = Math.ceil((x0 - GI.x0) / D); I <= Math.floor((x1 - GI.x0) / D); I++) {
      const dx = GI.x0 + I * D - P.x, dz = GI.z0 + J * D - P.z, u = dx * c + dz * s, v = -dx * s + dz * c, o = [-u - fin[0], u - fin[1], -v - fin[2], v - fin[3]];
      if (Math.max(...o) <= 0 || Math.max(...o) > D) continue;
      F[J * st * GI.nx + I * st] = Math.min(...[0, 1, 2, 3].filter(k => o[k] > 0).map(top)) - 0.08;
    }
  }
  const f = k => { // nodes outside the steps give way 20x less, so the lawn and plaza dip as little as they can
    if (!fk.has(k)) { const dx = GI.x0 + (k % GI.nx) * GI.d - P.x, dz = GI.z0 + Math.floor(k / GI.nx) * GI.d - P.z, u = dx * c + dz * s, v = -dx * s + dz * c; fk.set(k, u >= -fin[0] && u <= fin[1] && v >= -fin[2] && v <= fin[3] ? 1 : 0.05); }
    return fk.get(k);
  };
  for (let pass = 0; pass < 200; pass++) { // lower the three nodes of any triangle that rises above a sample, in proportion to their weights
    let worst = 0;
    for (const [a, b, d, wa, wb, wd, y] of S) {
      const e = F[a] * wa + F[b] * wb + F[d] * wd - y; if (e <= 0) continue;
      const fa = f(a) * wa, fb = f(b) * wb, fd = f(d) * wd, n = wa * fa + wb * fb + wd * fd;
      F[a] -= e * fa / n; F[b] -= e * fb / n; F[d] -= e * fd / n; touched.add(a).add(b).add(d); worst = Math.max(worst, e);
    }
    if (worst < 0.002) break;
  }
  const [x0, z0, x1, z1] = bbox([W(-fin[0] - D, -fin[2] - D), W(fin[1] + D, -fin[2] - D), W(fin[1] + D, fin[3] + D), W(-fin[0] - D, fin[3] + D)]), mid = [];
  if (touched.size) cells(GI, x0, z0, x1, z1, (x, z, k) => { if ((k % GI.nx) % st || Math.floor(k / GI.nx) % st) mid.push([k, latticeAt(GI.x0, GI.z0, D, x, z)]); });
  for (const [k, h] of mid) F[k] = h;
}
// water agent. The mapped ponds (four-cornered water outlines: the hospital garden's pool, a small one by the stadium): dug level,
// 0.4 m under their lowest bank, so water.js can lay a flat surface in them and you wade on the real ground.
const PONDS = data.areas.water.map(a => pts(a.r[0])).filter(r => r.length === 4).map(r => ({ r, y: Math.min(...r.map(p => heightAt(p[0], p[1]))) }));
for (const p of PONDS) gradePad(within(GI, ...p.r[0]) ? GI : GO, p.r, p.y - 0.4, 1.5);
// Avery Aquatic Center: only the competition pool's U of stands is mapped (w232715573, not extruded). Its pool lies in the court
// between them: 25 yd x 37 m as built, laid 2 m inside the mapped court (u across from the court's west corner, v out toward
// its open end). The court is levelled as the deck; the pool is water.js. The centre's other three pools are not in the data.
const AVERY_XY = (u, v) => [796.5 + u * 0.7607 + v * 0.6494, -417.5 - u * 0.6494 + v * 0.7607];
const AVERY_DECK = [AVERY_XY(0, 0), AVERY_XY(26.9, 0), AVERY_XY(26.9, 43.5), AVERY_XY(0, 43.5)], AVERY_POOL = [[2, 2.5], [24.9, 2.5], [24.9, 39.5], [2, 39.5]].map(p => AVERY_XY(...p));
const AVERY_Y = heightAt(...AVERY_XY(13.45, 21));
// Expand the flat grade pad by 2.5 m past the deck so 4 m terrain triangles never tilt up through the pool rim/water.
gradePad(within(GI, ...AVERY_DECK[0]) ? GI : GO, [AVERY_XY(-2.5, -2.5), AVERY_XY(29.4, -2.5), AVERY_XY(29.4, 46), AVERY_XY(-2.5, 46)], AVERY_Y, 6); // (LiDAR has the deck 2 m below the stands around it: the ramp is their slope)
// rec agent. AOERC ("Farrillaga", arrillaga-gyms.js; u east along the south front, v south): the sunken pool deck at 5.6 (LiDAR), retaining
// walls north and south with the ground kept up right behind them, a level paved front at 10.2. ACSR likewise: its south plaza at -5.75.
const uvRect = (XY, u0, u1, v0, v1) => [XY(u0, v0), XY(u1, v0), XY(u1, v1), XY(u0, v1)];
const AOERC_XY = (u, v) => [-645.85 + u * 0.96858 - v * 0.24869, 72.3 + u * 0.24869 + v * 0.96858];
const ACSR_XY = (u, v) => [566 + u * 0.96656 - v * 0.25647, -285.3 + u * 0.25647 + v * 0.96656];
const AOERC_DECK = uvRect(AOERC_XY, 31, 64, -31.2, 30.6), AOERC_YARD = uvRect(AOERC_XY, 31, 66, -34.5, 34.5);
const AOERC_PLAZA = [[-36, 31], [33, 31], [33, 36.5], [5, 36.5], [3.2, 58], [-3.2, 58], [-5, 36.5], [-36, 36.5]].map(p => AOERC_XY(...p));
const AOERC_DIRT = uvRect(AOERC_XY, 22, 70, 33.2, 48); // bare mulch under the oaks south of the pool (Esri)
const AOERC_LAWNS = [uvRect(AOERC_XY, 64, 84, -26, 19), uvRect(AOERC_XY, -44, 0, 36.5, 60), uvRect(AOERC_XY, 0, 22, 36.5, 56)]; // irrigated: east bank (photos), south front (facility photo)
const ACSR_PLAZA = uvRect(ACSR_XY, -38, 36, 30, 43.5);
const GYM_PALMS = [[-18.4, 38], [-6.3, 38.5], [6.1, 38.5], [19, 39]].map(p => AOERC_XY(...p)).concat([[-23, 35.5], [-7, 35], [7, 35], [21, 35.5]].map(p => ACSR_XY(...p)));
const AOERC_LAMPS = [[-9.5, 37], [12, 37]].map(p => AOERC_XY(...p)); // either side of the walk (facility photo)
const GYM_TREES = [[-27, 45], [-15, 45.5], [13, 45.5], [25, 45], [-30, 55], [-26, 68], [27, 58], [24, 72]].map(p => ACSR_XY(...p)).concat([[30, 42], [44, 45], [60, 42]].map(p => AOERC_XY(...p))); // slim deciduous trees round the ACSR lawn (photosphere, leafless in March; species and exact spots unknown); young trees in the mulch south of the pool (Esri: a line of crowns there; exact spots by eye)
gradePad(GI, uvRect(AOERC_XY, -34, 33, 31.15, 36.5), 10.2, 3);
gradePad(GI, AOERC_DECK, 5.6, 6);
// Grade the outer north/south banks behind the retaining-wall cap slabs first, then flatten the deck + wall pocket so
// 4 m terrain triangles never poke through the retaining walls or rise above the AOERC pool surface.
gradePad(GI, uvRect(AOERC_XY, 31, 68, -40, -36), 8.4, 1);
gradePad(GI, uvRect(AOERC_XY, 31, 68, 35.5, 42), 9.66, 2);
gradePad(GI, uvRect(AOERC_XY, 29, 64.5, -34.8, 34.4), 5.6, 0.5);
gradePad(GI, ACSR_PLAZA, -5.75, 2);
gradePad(GI, TANNER_RING.map(([x, z]) => [305.6 + (x - 305.6) * 15 / 17, -104.6 + (z + 104.6) * 15 / 17]), -2.45, 2.2); // falls away under the wall and stairs at the rim
// Tresidder Union's grounds (landmarks-campus.js tresidder draws what stands on them; plan from Esri imagery and OSM). W is the
// west courtyard (outdoor dining, The Arbor), E the raised concrete terrace and walk along the east front, both level with the
// ground floor; N and S are the concrete plazas beyond it, DG and BED the decomposed granite and planting ground.
const TRES = {
  W: [[-117, 320], [-93, 320], [-90, 333], [-68, 336], [-66, 368], [-97, 369], [-99, 362], [-110, 352], [-118, 340]],
  E: [[-34, 297], [-27, 299], [-25, 312], [-25, 329.5], [-27, 329.5], [-27, 336.5], [-23.5, 337], [-23, 349], [-30, 356], [-34.5, 362], [-34.5, 382], [-42, 384], [-50, 384], [-50, 297]],
  N: [[-34, 290], [-17, 288], [-14, 292], [-9, 298], [-4, 303], [-6.5, 317], [-10, 335], [-12, 349], [-23, 349], [-23.5, 337], [-27, 336.5], [-27, 329.5], [-25, 329.5], [-25, 312], [-27, 299], [-34, 297]],
  S: [[-38, 383.5], [-19, 384], [-14, 390], [-12, 400], [-19, 405], [-38, 404]],
  DG: [[-41, 351], [-34.5, 351], [-34.5, 382], [-41, 382]],
  BED: [[[-30, 356], [-30, 384], [-34.5, 383.5], [-34.5, 362]], [[-60.5, 388.7], [-38, 388], [-38, 404], [-48, 408], [-60, 408]]],
  CIRCLE: [-30, 342, 6.3], ARC: [-84, 357, 7],
};
{ const g = B.find(b => b.id === 'w26252222')?.g; if (g != null) { gradePad(GI, TRES.W, g, 3); gradePad(GI, TRES.E, g, 1.5); } }
// Science & Engineering Quad levels (landmarks-campus.js engQuadGround draws the stone on top): the Huang sunken
// court east of the rotunda (floor -2, six planted terraces and a stair up to the east lawn) and the service-road
// cut + loading dock south of Huang that the footbridge crosses. Levels are given in the SEQ frame (origin
// (-360,-170), 14.6 deg, u along Huang, v south). Each grid node takes the lowest level within 5.7 m (one drawn
// 4 m lattice triangle), so the drawn ground never rises through the slabs, steps and walls laid over it.
const SEQ_FRAME = (u, v) => [-360 + u * 0.96771 - v * 0.25207, -170 + u * 0.25207 + v * 0.96771];
const SEQ_EG = v => v <= 104 ? 2.65 : 2.65 + (v - 104) * 0.02535; // the east promenade and Huang's east garden, rising gently south to the bridge
// Two more sunken courts in the same frame (sunken-courts.js draws them): Shriram's, and Kresge Plaza in front of Green Earth Sciences.
// Floors from the LiDAR (both 5.4 m below the plaza). pit: u0, u1, v0, v1 of the drop. ring: Kresge's wall and tiers round it.
const SEQ_PITS = {
  shriram: { r: [-100, -55.5, 24, 58], flat: 3.4, P: 3.45, FL: -2, pit: [-84.4, -65.5, 29, 47.9], stair: [-70.4, -67.9], VT: 49.6, VM: 41.6, VL: 39.6, VF: 37.5, YM: 3.45 - 4.29 },
  kresge: { r: [58, 108, 178.5, 212], flat: 4.4, P: v => 4.5 + Math.min(1, Math.max(0, (v - 178.5) / 1.5)) * 0.2 + Math.max(0, v - 204.2) * 0.04, FL: -0.75, pit: [74.8, 92.9, 184, 203.6], ring: [70.9, 95.9, 180.1, 204.1],
    flights: { u0: 75, u1: 92.8, l0: 83.1, l1: 84.7, v0: 204.1, v1: 207.6, top: 4.77 } }, // two flights down from the plaza along the building's front to a landing at floor level, the stair's upper ends and rails from the photos, the foot and the gap into the pit inferred
};
const SHRIRAM_L = (u, v) => { const { P, FL, pit: [a, b, c, d], stair: [s0, s1], VT, VM, VL, VF, YM } = SEQ_PITS.shriram, st = u >= s0 && u <= s1;
  if (st && v >= VM && v <= VT) return YM + (v - VM) / (VT - VM) * (P - YM);
  if (st && v >= VL && v < VM) return YM;
  if (st && v >= VF && v < VL) return FL + (v - VF) / (VL - VF) * (YM - FL);
  return u >= a && u <= b && v >= c && v <= d ? FL : P; };
const KRESGE_L = (u, v) => { const { P, FL, pit: [a, b, c, d], ring: [e, f, g, h] } = SEQ_PITS.kresge;
  const { u0, u1, l0, l1, v0, v1, top } = SEQ_PITS.kresge.flights;
  if (u >= u0 && u <= u1 && v >= v0 - 0.5 && v <= v1) { if (u >= l0 && u <= l1) return FL; if (v >= v0) return u < l0 ? FL + (l0 - u) / (l0 - u0) * (top - FL) : FL + (u - l1) / (u1 - l1) * (top - FL); }
  return u >= a && u <= b && v >= c && v <= d ? FL : u >= e && u <= f && v >= g && v <= h ? P(v) - 0.65 : P(v); };
const SEQ_SUNK = [
  { r: [15, 97, 57, 126], L: (u, v) => { // Huang court
    const FL = -2, TE = 2.65, RS = (TE - FL) / 30, SG = 28 / 6, LAND = SG - 5 * 0.33;
    if (u >= 78 || (u >= 76 && v > 101)) return SEQ_EG(v);
    if (v < 69 || (u < 34 && v < 71.4)) return 3.4 - 0.02 * (u - 40);
    if (v > 101) return u < 59 || v <= 107 ? 2.15 : v <= 112.3 ? 2.15 + (v - 107) / 5.3 * (SEQ_EG(112.3) - 2.15) : SEQ_EG(v); // colonnade walk, ramp up into the garden
    if ((u < 34 && v > 97.9) || u < 30) return 2.15;
    if (u < 50) return FL;
    const k = Math.min(5, Math.floor((u - 50) / SG));
    if (v < 74.5) return FL + (k + 1) * 5 * RS + 0.25; // planted beds stepping up the north wall
    if (v < 79.5) { const f = u - 50 - k * SG; return FL + k * 5 * RS + (f < LAND ? 0 : Math.min(5, Math.floor((f - LAND) / 0.33) + 1) * RS); } // six flights of five risers
    return FL + (Math.min(8, Math.floor((u - 50) / (28 / 9))) + 1) * (TE - FL) / 9; // grassy tiers
  } },
  { r: [60, 110, 126, 180], L: (u, v) => { // road cut and dock under the bridge
    if (v < 139.5) return SEQ_EG(v);
    if (u < 72 && v < 155) return 0.15 - (u - 60) * 0.0875;
    if (u >= 97 && v < 150) return -0.9 + (u - 97) * 0.092; // the road climbing out past the dock
    if (u >= 97 && v < 167) return 4; // planted bank east of the dock
    if (u >= 72 && v < 167) return -0.9;
    return 4.5;
  } },
  { r: SEQ_PITS.shriram.r, flat: SEQ_PITS.shriram.flat, L: SHRIRAM_L },
  { r: SEQ_PITS.kresge.r, flat: SEQ_PITS.kresge.flat, L: KRESGE_L },
];
for (const { r: [u0, u1, v0, v1], L, flat } of SEQ_SUNK) {
  const cs = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(p => SEQ_FRAME(...p)), [x0, z0, x1, z1] = bbox(cs), R = 5.7, out = [];
  cells(GI, x0, z0, x1, z1, (x, z, k) => {
    const dx = x + 360, dz = z + 170, u = dx * 0.96771 + dz * 0.25207, v = -dx * 0.25207 + dz * 0.96771;
    if (u < u0 || u > u1 || v < v0 || v > v1) return;
    let m = Infinity;
    for (let a = -R; a <= R; a += 0.5) for (let b = -R; b <= R; b += 0.5) {
      const p = u + a, q = v + b; if (a * a + b * b > R * R || p < u0 || p > u1 || q < v0 || q > v1) continue;
      m = Math.min(m, L(p, q));
    }
    out.push([k, m - (flat != null && m >= flat ? 0.16 : 0.3)]); // well under the paving's bed, or they z-fight from afar; plaza nodes clear of a drop stay level, so the paving's outer edge meets the ground outside
  });
  for (const [k, h] of out) GI.F[k] = h;
}
const seqNoLamp = (x, z) => { const dx = x + 360, dz = z + 170, u = dx * 0.96771 + dz * 0.25207, v = -dx * 0.25207 + dz * 0.96771; return (u >= 15 && u < 78 && v >= 62 && v <= 112) || (u >= 55 && u <= 112 && v >= 138 && v <= 169) || seqPit(x, z); };
const seqPit = (x, z) => { const dx = x + 360, dz = z + 170, u = dx * 0.96771 + dz * 0.25207, v = -dx * 0.25207 + dz * 0.96771; return (u >= -86 && u <= -64 && v >= 24 && v <= 50) || (u >= 70.5 && u <= 96.3 && v >= 179.7 && v <= 208); }; // Shriram's and Kresge's drops with their rims: no props, no lamps
const seqPitZone = (x, z) => { const dx = x + 360, dz = z + 170, u = dx * 0.96771 + dz * 0.25207, v = -dx * 0.25207 + dz * 0.96771; return [SEQ_PITS.shriram.r, SEQ_PITS.kresge.r].some(r => u >= r[0] && u <= r[1] && v >= r[2] && v <= r[3]); }; // their plazas too: no scanned or mapped trees (planted by hand below, from Esri and the photos)
// Shriram's plaza beyond the laid zone (Bora, Hargreaves: cream pavers out to the round lawn and the palm rows) and its oval garden mound.
const SHRIRAM_APRON = [[-100, 58], [-60.5, 58], [-60.5, 46], [-44, 46], [-44, 74], [-100, 74]].map(p => SEQ_FRAME(...p));
const GES_PASS = [[78.2, 212], [87.8, 212], [87.8, 247.4], [78.2, 247.4]].map(p => SEQ_FRAME(...p)); // the walk through Green Earth's gateway (green-earth.js)
const SHRIRAM_OVAL = Array.from({ length: 28 }, (_, i) => SEQ_FRAME(-52 + 8.3 * Math.cos(i / 28 * Math.PI * 2), 38.2 + 7.8 * Math.sin(i / 28 * Math.PI * 2)));
const seqZone = (x, z) => { const dx = x + 360, dz = z + 170, u = dx * 0.96771 + dz * 0.25207, v = -dx * 0.25207 + dz * 0.96771; return SEQ_SUNK.some(({ r }) => u >= r[0] && u <= r[1] && v >= r[2] && v <= r[3]); };
// CoDa's sunken south court (landmarks-campus.js coda() draws all of it; LMN's Level 1 and basement plans, Damonte photos,
// Esri imagery for the walls). Frame: u north, v east, y up from the building's ground. Brick floor FL, one long stair
// down from the west, planted tiers curving round the stadium's south lobe, a planted wedge under the long ramp on the
// south side. Same pattern as SEQ_SUNK: lattice lowered under the laid levels, far LOD tucked under, paved paint.
const CODA_P = (u, v) => [-140 + u * 0.2521 + v * 0.9677, -280 - u * 0.9677 + v * 0.2521];
const CODA_UV = (x, z) => { const dx = x + 140, dz = z + 280; return [dx * 0.2521 - dz * 0.9677, dx * 0.9677 + dz * 0.2521]; };
const CODA = (() => {
  const b = B.find(b => b.id === 'w1434557267'); if (!b) return null;
  const g = b.g, FL = -3.8, ST = 0.45, r = [-42.4, 6, -45.2, 12.6], C = [-2.7, -22.3], Y = [FL, -2.75, -1.6, -0.5], PI = Math.PI;
  const A0 = PI - 0.09, A1 = 1.22 * PI, W = [0, 2.2, 4.8, 7.6], SD = 1.8, V0 = -33, V1 = -20.4; // stair half-width, top and foot
  // the ground as it was, kept before the lattice is lowered, so what's laid at the edge meets the lawn outside
  const N = [Math.ceil((r[1] - r[0]) / 2) + 1, Math.ceil((r[3] - r[2]) / 2) + 1], T = new Float32Array(N[0] * N[1]);
  for (let j = 0; j < N[1]; j++) for (let i = 0; i < N[0]; i++) T[j * N[0] + i] = heightAt(...CODA_P(r[0] + i * 2, r[2] + j * 2)) - g;
  const nat = (u, v) => { const a = Math.min(N[0] - 1.001, Math.max(0, (u - r[0]) / 2)), c = Math.min(N[1] - 1.001, Math.max(0, (v - r[2]) / 2)), i = Math.floor(a), j = Math.floor(c), f = a - i, k = c - j, q = (x, y) => T[y * N[0] + x];
    return (q(i, j) * (1 - f) + q(i + 1, j) * f) * (1 - k) + (q(i, j + 1) * (1 - f) + q(i + 1, j + 1) * f) * k; };
  const uw = v => -33 - 0.093 * (v + 2), uc = v => -25.6 + 0.087 * (v + 20), uB = v => -27.4 - (v + 20.4) * 0.1326; // ramp wall, stair axis, brick's south edge
  const rc = a => { const ca = Math.cos(a), sa = Math.sin(a), d = ca - 0.087 * sa; return Math.min(d < 0 ? -21.3 / d : 99, sa < 0 ? 17.2 / -sa : 99); }; // clipped by the stair and the west edge
  const e0 = a => a < PI + 0.25 ? 21.2 + (18.4 - 21.2) * (a - A0) / (PI + 0.25 - A0) : 18.4, e = (a, i) => Math.min(e0(a) + W[i], rc(a));
  const pol = (a, R) => [C[0] + R * Math.cos(a), C[1] + R * Math.sin(a)];
  const stairY = v => { const s = Math.min(1, Math.max(0, (V1 - v) / (V1 - V0))); return FL + (ST - FL) * s; };
  const top = [uc(V0) + SD, V0], aTop = Math.atan2(top[1] - C[1], top[0] - C[0]) + 2 * PI, arc = (f, a0, a1, st = 0.06) => { const n = Math.max(1, Math.round(Math.abs(a1 - a0) / st)), o = []; for (let k = 0; k <= n; k++) { const a = a0 + (a1 - a0) * k / n; o.push(f(a)); } return o; };
  const outer = arc(a => pol(a, e(a, 3)), aTop, A1);
  const inner = [pol(A1, 12), [0, -25]];
  const PIT = [[0, 3.2], [-26.4, 3.2], [-26.4, 6.8], [uw(6.8), 6.8], [uw(V0), V0], [uc(V0) - SD, V0], top, ...outer, ...inner];
  const HOLE = [[0, 3.2], [-26.4, 3.2], [-26.4, 6.8], [uw(6.8) - 3, 6.8], [uw(-44.7) - 3, -44.7], [uc(-44.7) + SD, -44.7], top, ...outer, ...inner];
  const BRICK = [[-0.2, 3.15], [-26.4, 3.15], [-26.4, 6.75], [uB(6.75), 6.75], [uB(V1), V1], [uc(V1) + SD, V1], ...arc(a => pol(a, e0(a)), A0, A1), pol(A1, 12), [-0.2, -12]];
  const yEdge = v => v <= V1 ? Math.max(FL + 0.45, stairY(v) - 0.5) : FL + 0.45, uE = v => v <= V1 ? uc(v) - SD : uB(v);
  const yWall = v => v <= V0 ? ST : v <= -27 ? ST + (v - V0) / 6 * (-0.6 - ST) : v <= V1 ? -0.6 + (v + 27) / 6.6 * -1.3 : -1.9;
  const inP = (R, u, v) => { let c = false; for (let i = 0, j = R.length - 1; i < R.length; j = i++) if ((R[i][1] > v) !== (R[j][1] > v) && u < (R[j][0] - R[i][0]) * (v - R[i][1]) / (R[j][1] - R[i][1]) + R[i][0]) c = !c; return c; };
  const inZone = (u, v) => u >= r[0] && u <= r[1] && v >= r[2] && v <= r[3];
  // the laid level at (u, v), frame-local
  const L = (u, v) => {
    if (!inP(HOLE, u, v)) return nat(u, v);
    if (!inP(PIT, u, v)) return nat(u, v) - 0.03; // ramp and its apron
    if (v >= V0 && v <= V1 && Math.abs(u - uc(v)) <= SD + 0.3) return stairY(v);
    if (Math.hypot(u + 6, v + 2) < 2.4) return FL + 0.42; // the island bed by the Hive
    if (inP(BRICK, u, v)) return FL;
    const R = Math.hypot(u - C[0], v - C[1]), a = (Math.atan2(v - C[1], u - C[0]) + 2 * PI) % (2 * PI);
    if (a >= A0 && a <= A1 && u > uE(Math.min(v, V1)) && R < 40) return R < e(a, 1) ? Y[1] : R < e(a, 2) ? Y[2] : Y[3];
    const ue = uE(v), t = Math.min(1, Math.max(0, (ue - u) / Math.max(0.1, ue - uw(v)))); return yEdge(v) + (yWall(v) - yEdge(v)) * t; // the wedge under the ramp
  };
  const hole = (x, z) => { const [u, v] = CODA_UV(x, z); return inZone(u, v) && inP(HOLE, u, v); };
  return { g, FL, ST, r, C, Y, A0, A1, V0, V1, SD, nat, uw, uc, uB, uE, e, e0, pol, stairY, yEdge, yWall, arc, aTop, PIT, HOLE, BRICK, L, inP, inZone, hole, zone: (x, z) => inZone(...CODA_UV(x, z)) };
})();
if (CODA) { // each node takes the lowest level within one drawn lattice triangle, as in SEQ_SUNK
  const [u0, u1, v0, v1] = CODA.r, [x0, z0, x1, z1] = bbox([[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(p => CODA_P(...p))), R = 5.7, out = [];
  cells(GI, x0, z0, x1, z1, (x, z, k) => {
    const [u, v] = CODA_UV(x, z); if (u < u0 || u > u1 || v < v0 || v > v1) return;
    let m = Infinity, deep = false;
    for (let a = -R; a <= R; a += 0.5) for (let b = -R; b <= R; b += 0.5) {
      const p = u + a, q = v + b; if (a * a + b * b > R * R || p < u0 || p > u1 || q < v0 || q > v1) continue;
      if (CODA.inP(CODA.HOLE, p, q)) { deep = true; m = Math.min(m, CODA.L(p, q)); }
    }
    if (deep) out.push([k, CODA.g + Math.min(m, CODA.nat(u, v)) - 0.3]);
    else if (u > u0 + 6 && u < u1 - 6 && v > v0 + 6 && v < v1 - 6) out.push([k, CODA.g + CODA.nat(u, v) - 0.5]); // under the beds too: their long triangles cut corners off any rise in the old ground
  });
  for (const [k, h] of out) GI.F[k] = h;
}
// Lathrop's sunken walk along the west front (lathrop(); LiDAR: level with the building, 1.3 m below the plaza). The building pad's
// ramp and the stair's LiDAR bump stood up through it. Frame: u east, v south, origin (254, -200).
{ const b = B.find(b => b.id === 'w232805685'); if (b) cells(GI, 200, -250, 262, -150, (x, z, k) => {
  const dx = x - 254, dz = z + 200, u = dx * 0.96771 + dz * 0.25207, v = -dx * 0.25207 + dz * 0.96771;
  if (u > -33.5 && u < -14 && v > -13 && v < 29) GI.F[k] = b.g - 0.3;
}); }
// What people and props stand on inside those zones: the laid level, not the lowered ground beneath the stone.
const groundTop = (x, z) => {
  if (CODA?.zone(x, z)) { const [u, v] = CODA_UV(x, z); return CODA.g + CODA.L(u, v); }
  const dx = x + 360, dz = z + 170, u = dx * 0.96771 + dz * 0.25207, v = -dx * 0.25207 + dz * 0.96771;
  for (const { r, L } of SEQ_SUNK) if (u >= r[0] && u <= r[1] && v >= r[2] && v <= r[3]) return L(u, v);
  return heightAt(x, z);
};

const tex = G => { const t = new THREE.DataTexture(G.F, G.nx, G.nz, THREE.RedFormat, THREE.FloatType); t.needsUpdate = true; return t; };
const heightField = {
  js: heightAt,
  uniforms: {
    uHgtI: { value: tex(GI) }, uRectI: { value: new THREE.Vector4(GI.x0, GI.z0, GI.d, 0) }, uNI: { value: new V2(GI.nx, GI.nz) },
    uHgtO: { value: tex(GO) }, uRectO: { value: new THREE.Vector4(GO.x0, GO.z0, GO.d, 0) }, uNO: { value: new V2(GO.nx, GO.nz) },
  },
  glsl: name => /* glsl */`uniform sampler2D uHgtI, uHgtO; uniform vec4 uRectI, uRectO; uniform vec2 uNI, uNO;
  float hgtSample(sampler2D T, vec4 R, vec2 N, vec2 p){
    vec2 g = clamp((p - R.xy) / R.z, vec2(0.0), N - 1.001); ivec2 i = ivec2(floor(g)); vec2 f = g - vec2(i);
    float a = texelFetch(T, i, 0).r, b = texelFetch(T, i + ivec2(1, 0), 0).r;
    float c = texelFetch(T, i + ivec2(0, 1), 0).r, d = texelFetch(T, i + ivec2(1, 1), 0).r;
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }
  float ${name}(vec2 p){
    vec2 g = (p - uRectI.xy) / uRectI.z;
    return all(greaterThanEqual(g, vec2(0.0))) && all(lessThanEqual(g, uNI - 1.0)) ? hgtSample(uHgtI, uRectI, uNI, p) : hgtSample(uHgtO, uRectO, uNO, p); }\n`,
};

// ---------------------------------------------------------------- ground paint (OSM land cover rasterised)
const GX0 = -1200, GZ0 = -1400, GS = 2600; // painted rectangle; beyond it the hills are open field
// Surface palette from the streetscape research (data/styles/streetscape.json): only watered showpiece
// lawns stay green; everything unirrigated is California gold; oaks stand in leaf litter, never lawn.
const FIELD = '#a89c7c', LAWN = '#8f8c66', LITTER = '#94805c', WOODS = '#9c8e6c', MULCH = '#6b4a32';
const SURF = ['#cdc6b8', '#62666f', '#c0ae8e', '#6a6966', '#c9c2b4']; // concrete walk, road, DG path, mall, steps
// FIELD and LAWN are what lies under the grass (bare tan dirt, damp olive soil): the turf itself is drawn by groundMat
// in the blades' own colours, so these only show where the turf thins out (path edges, bare patches in the dry fields).
// Edges are not left to magnified paint. A mask texture carries, beside the paint: R = turf presence, a soft ramp
// (painted at half resolution) that falls to 0.5 at the edge of anything that isn't grass, so blades shorten into an
// edge and a noise threshold (nature.js turfCover, shared with the blades) leaves a narrow strip of soil; B = surface
// class as a staircase (0 ground, 0.5 paved, 1 asphalt) that groundMat thresholds with screen-space antialiasing, so
// walk, curb and carriageway edges stay vector-crisp at any magnification; G (campus texture only) = irrigated vs dry,
// painted coarse so lawns grade into the dry fields over a few metres (nature.js lushWarp).
const SHOULDER = 'rgba(150,128,92,0.6)', PATH_VERGE = 'rgba(140,116,80,0.4)', EDGE_LINE = 'rgba(96,86,54,0.18)';
const CLS_PAVED = '#000080', CLS_ASPHALT = '#0000ff', ASPHALT = '#62666f';
const cullOf = R => R === GLOBAL ? null : [R.x0 - 40, R.z0 - 40, R.x0 + R.s + 40, R.z0 + (R.h ?? R.s) + 40]; // R.h: a strip of a window
const CURB = '#d6d0c3', SAND_CURB = '#c9ad84';
// Inner Quad surfaces (photos: Commons "Stanford University Quad Memorial Church.JPG", "Stanford University Main Quad -
// 7 June 2009.jpg"): the court is one even field of rose-beige unit pavers, edged in pale stone against the arcades,
// with a pale stone disc in front of the church and eight kerbed planted circles; the arcade walks are big square tiles
// set on the diagonal, cream alternating with grey-mauve. The paint only carries flat fallbacks; groundMat draws all of
// it from the court's rectangle (joints, bands, tiles and kerbs stay crisp underfoot and fade to flat tone far away).
const QUAD_PAVE = '#a39487', QUAD_BAND = '#cdbfa6', QUAD_TILES = ['#d2c9ba', '#9f8f8a'], QUAD_TILE_M = 0.62, ARCADE_W = 4.3;
const QUAD_PLANTER_R = 8.7, QUAD_KERB = 0.55, QUAD_DISC = [17, 6.5]; // m: lawn radius, kerb width; the disc's distance from the church edge, its radius
const CORE = [60, -120], CORE_R = [620, 900]; // the developed campus, where buildings get irrigated planting
const GLOBAL = { x0: GX0, z0: GZ0, s: GS };
function canvas(N, R = GLOBAL) {
  const cv = document.createElement('canvas'); cv.width = cv.height = N;
  const c = cv.getContext('2d'); frameCanvas(c, N, R);
  return [cv, c];
}
const frameCanvas = (c, N, R) => { c.setTransform(N / R.s, 0, 0, N / R.s, -R.x0 * N / R.s, -R.z0 * N / R.s); c.lineCap = 'round'; c.lineJoin = 'round'; };
const trace = (c, rings) => { c.beginPath(); for (const r of rings) { c.moveTo(...r[0]); for (const p of r.slice(1)) c.lineTo(...p); c.closePath(); } };
// Every painted feature carries its bounding box so a painter can skip whatever lies outside its window.
let CULL = null; // the rect being painted, with a margin; null = paint everything
const inView = box => !CULL || (box[0] < CULL[2] && box[2] > CULL[0] && box[1] < CULL[3] && box[3] > CULL[1]);
const boxed = list => list.map(a => { const rings = a.r.map(pts); return { rings, box: bbox(rings[0]) }; });
const AREAS = Object.fromEntries(Object.entries(data.areas).map(([k, list]) => [k, boxed(list)]));
const LAG_FRONT = [[-650, 146], [-440, 201], [-447, 232], [-650, 190]]; // Lagunita Court's watered front along Santa Teresa St (R&DE _DSC0446), not the dry grass beyond the road
for (const r of [TERMAN_LAWN, TANNER_RING, LAG_FRONT, ...AOERC_LAWNS]) AREAS.grass.push({ rings: [r], box: bbox(r) });
// Lake Lagunita is a seasonal lake: from late spring to the winter rains it is a dry golden basin of
// grass and cracked clay, which is how most visitors see it. It is drawn dry (no mirror pass needed).
const LAKE_BED = AREAS.water.filter((a, i) => data.areas.water[i].n === 'Lake Lagunita');
AREAS.water = AREAS.water.filter(a => !LAKE_BED.includes(a));
const AVERY_AREA = { rings: [AVERY_DECK], box: bbox(AVERY_DECK) }; AREAS.water.push(AVERY_AREA); // no grass or shrubs on the pool deck
const ROADS = data.roads.map(r => { const p = pts(r.slice(2)); return { w: r[0], cls: r[1], p, box: bbox(p) }; });
for (const [i, back, fwd, bl, br, pl, pr] of data.lanes ?? []) ROADS[i].lanes = { back, fwd, bl, br, pl, pr }; // car-road cross-sections (tools/roadwidth.py)
kmcCutRoads(ROADS, bbox); // the Knight Center's walks are painted from its plan (knight-center.js)
const fillAreas = (c, list, col) => { c.fillStyle = col; for (const a of list) if (inView(a.box)) { trace(c, a.rings); c.fill('evenodd'); } };
const strokeRoads = (c, pick, colFn, extra = 0) => { // pick(cls, road); extra: metres, or a function of the road
  for (const r of ROADS) {
    const { w, cls, p, box } = r;
    if (!pick(cls, r) || !inView(box)) continue;
    c.strokeStyle = colFn(cls); c.lineWidth = w + (typeof extra === 'function' ? extra(r) : extra);
    c.beginPath(); c.moveTo(...p[0]); for (const q of p.slice(1)) c.lineTo(...q); c.stroke();
  }
};
const discs = (c, list, col) => { c.fillStyle = col; for (const [x, z, r] of list) if (inView([x - r, z - r, x + r, z + r])) { c.beginPath(); c.arc(x, z, r, 0, 7); c.fill(); } };
// The Inner Quad's eight planted circles are mapped as gardens; fall back to a measured layout.
const PLANTERS = (() => {
  const mapped = data.areas.garden.map(a => pts(a.r[0])).filter(r => inRing(court, ...centroid(r))).map(centroid);
  if (mapped.length >= 6) return mapped;
  const out = [], t = [Math.cos(AXIS), Math.sin(AXIS)], n = [-t[1], t[0]];
  for (const u of [-0.36, -0.13, 0.13, 0.36]) for (const v of [-0.22, 0.22])
    out.push([courtC[0] + t[0] * u * courtLen + n[0] * v * courtWid, courtC[1] + t[1] * u * courtLen + n[1] * v * courtWid]);
  return out;
})();
const stadium = data.areas.stadium.find(a => a.n === 'Stanford Stadium');
let STADIUM_RINGS = null; // set once AREAS exists (the bowl replaces the painted stadium footprint)
// OSM street furniture and individually mapped trees, baked by tools/build_furniture.py (missing: the scene goes without)
const FURN = await fetch('data/pack/furniture.json' + (globalThis.__dataV ? `?v=${globalThis.__dataV}` : '')).then(r => r.ok ? r.json() : null).catch(() => null);
// Mapped trees pin the scan: a LiDAR tree within 4 m of one is kept whatever the thinning says (and is a palm if the
// map says so); mapped trees the scan missed are planted from the map.
// No tree grows indoors: a trunk inside a building footprint (not in one of its courtyard holes) is a scan or map
// error (crowns overhanging a roof, an old tree since built over), so it is dropped (20 m hash of footprint boxes).
const INDOOR = (() => {
  const g = new Map(), K = (i, j) => i * 100003 + j;
  for (const b of B) { const [x0, z0, x1, z1] = bbox(b.rings[0]); for (let i = Math.floor(x0 / 20); i <= Math.floor(x1 / 20); i++) for (let j = Math.floor(z0 / 20); j <= Math.floor(z1 / 20); j++) { const k = K(i, j); g.has(k) ? g.get(k).push(b) : g.set(k, [b]); } }
  return (x, z) => (g.get(K(Math.floor(x / 20), Math.floor(z / 20))) ?? []).some(b => inRing(b.rings[0], x, z) && !b.rings.slice(1).some(h => inRing(h, x, z)));
})();
// The 2025 Graduate School of Education complex (landmarks-campus.js gse*): the Raikes building and a 13,500 sf
// concrete courtyard stand where the 2020 scan and the map still have a lawn. Frame: u toward Meyer Green, v toward
// Barnum/Raikes, world origin. The old trees, racks and furniture on the site are gone; GSE_BEDS are the mulch beds.
const GSE_XY = (u, v) => [u * 0.96771 - v * 0.25207, u * 0.25207 + v * 0.96771];
const GSE_COURT = [[157, 105], [157, 127], [150, 127], [150, 143], [165.6, 143], [165.6, 172.5], [216.5, 172.5], [216.5, 131], [221, 131], [221, 105], [204.8, 105], [204.8, 89.9], [181, 89.9], [181, 105]].map(p => GSE_XY(...p));
const inGse = (x, z) => inRing(GSE_COURT, x, z);
// Lathrop's decks (lathrop()): LiDAR trees here would stand up through the slab. The ginkgos in the open sunken walk stay.
const inLathropDeck = (x, z) => { const dx = x - 254, dz = z + 200, u = dx * 0.96771 + dz * 0.25207, v = -dx * 0.25207 + dz * 0.96771; return (u > -27.2 && u < -14 && v > -8 && v < 27) || (u > 10 && u < 31.5 && v > -8 && v < 24) || (u > 24 && u < 29.5 && v > -51 && v <= -8) || (u > -36.5 && u < -30.5 && v > -5 && v < 21); };
const GSE_BEDS = [[205.5, 218.5, 106.5, 115.5], [205.5, 218.5, 124.5, 127.8], [170.5, 180, 106.5, 115.5], [170.5, 180, 124.5, 127.8], [161.5, 168, 107, 115.5], [161.5, 168, 124.5, 130.5],
  [183, 187.8, 106, 112.5], [189.5, 195.5, 106, 112.5], [197.2, 202, 106, 112.5], [183, 188, 116, 128.5], [197, 202, 116, 128.5]];
// png agent. Papua New Guinea Sculpture Garden (OSM way 26249820; pngGarden() in landmarks-campus.js) and the grove it shares
// with Windhover. Inside PNG_GROVE every scanned crown stays: the aerial shows a closed canopy, and the scan's positions and
// heights match it crown for crown. The tallest ones at the pole clearing are the deodars of the photos (PNG_CEDAR).
const PNG_GARDEN = [[-332, 229.7], [-354.7, 312.6], [-314.5, 343.5], [-291.8, 347.3], [-281.1, 311.1], [-277.6, 286.5], [-268.5, 256.1], [-271.5, 245.5]];
const PNG_GROVE = [[-392, 222], [-330, 222], [-266, 240], [-266, 262], [-276, 320], [-290, 350], [-316, 348], [-356, 320], [-392, 312]];
const PNG_CEDAR = (x, z, h) => h >= 20 && x > -315 && x < -285 && z > 275 && z < 315;
const PNG_PLAZA = [[-312, 283], [-303, 277], [-292, 277], [-285, 283], [-284, 292], [-289, 299], [-297, 305], [-308, 306], [-315, 298]];
const PNG_PATHS = [[[-272, 250], [-279, 262], [-287, 272], [-292, 279]], [[-302, 304], [-303, 315], [-297, 328], [-295, 345]], [[-311, 299], [-322, 303], [-340, 297]], [[-303, 315], [-315, 320], [-327, 327]]];
// Windhover's building, deck, walls and pool: no scanned crown belongs inside (its frame, see WINDHOVER_XY).
const WH_CLEAR = [[-34, -8.8], [33, -8.8], [33, 7.2], [-34, 7.2]].map(([u, v]) => [-369.25 + u * 0.23 + v * 0.9732, 266 - u * 0.9732 + v * 0.23]);
const OSM_TREES = (FURN?.trees ?? []).map(([x, z, kind]) => [x / 10, z / 10, kind]).filter(([x, z]) => !inRing(AOERC_YARD, x, z) && !inLathropDeck(x, z) && !INDOOR(x, z) && !inGse(x, z) && !CODA?.zone(x, z) && !seqPitZone(x, z) &&!inTanner(x, z) && !inRing(TERMAN_DG, x, z) && !inRing(WH_CLEAR, x, z));
// (651.5, 174.5): trunk 0.8 m from Branner's dining wing and 2.6 m from its stem, with a 9.4 m crown through both walls. Esri has this canopy spreading away from the wall, and the scan's neighbour at 637.5, 171.5 stands for it. Spot fix: a general crown-in-building rule would take 938-1,922 of 26,053 trees.
const SCAN_TREES = (LIDAR_TREES ?? []).filter(([x, z]) => !(Math.abs(x - 651.5) < 1 && Math.abs(z - 174.5) < 1) && !inRing(AOERC_YARD, x, z) && !INDOOR(x, z) && !inLathropDeck(x, z) &&!stadInside(x, z) &&!inGse(x, z) && !CODA?.zone(x, z) && !seqPitZone(x, z) &&!inTanner(x, z) && !inRing(TERMAN_DG, x, z) && !inRing(WH_CLEAR, x, z));
const PINNED = new Map(), OSM_ONLY = [];
{
  const g = new Map(), K = (x, z) => Math.floor(x / 5) * 100003 + Math.floor(z / 5);
  for (const t of SCAN_TREES) { const k = K(t[0], t[1]); g.has(k) ? g.get(k).push(t) : g.set(k, [t]); }
  for (const o of OSM_TREES) {
    let best = null, bd = 4;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const t of g.get(K(o[0] + i * 5, o[1] + j * 5)) ?? []) { const d = Math.hypot(t[0] - o[0], t[1] - o[1]); if (d < bd) { bd = d; best = t; } }
    if (best) PINNED.set(best, Math.max(PINNED.get(best) ?? 0, o[2])); else OSM_ONLY.push(o);
  }
}
// Arrillaga Dining (landmarks-campus.js afdc()), u along the building to the east, v to the south. The four scanned
// trees on its west front are the date palms in the photos and Street View; the bike racks stand on the plaza beside them.
const AFDC_XY = (u, v) => [539 + u * 0.96771 - v * 0.25207, 219 + u * 0.25207 + v * 0.96771];
const AFDC_PALMS = [[-29.3, -4.2], [-29.7, 3.6], [-26.5, 10], [-27.1, 17.1]].map(p => AFDC_XY(...p));
// Trees, thinned the way Genshin plants a park (data/styles/genshin-trees.md): the scan keeps every crown it found and
// those crowns overlap (median neighbour gap 0.75 of the two radii), which reads as a wall of green. Larger trees win:
// any trunk closer than 1.6x a kept neighbour's crown radius goes, and inside groves (8+ trees within 20 m) a slow
// noise opens 15-30 m clearings. Trees on Palm Drive and in the Inner Quad circles always stay.
const TREES = (() => {
  const all = SCAN_TREES, K = (i, j) => i * 100003 + j, put = (g, x, z, v) => { const k = K(Math.floor(x / 10), Math.floor(z / 10)); g.has(k) ? g.get(k).push(v) : g.set(k, [v]); };
  const around = (g, x, z, r, fn) => { const n = Math.ceil(r / 10), ci = Math.floor(x / 10), cj = Math.floor(z / 10); for (let i = ci - n; i <= ci + n; i++) for (let j = cj - n; j <= cj + n; j++) for (const v of g.get(K(i, j)) ?? []) if (fn(v)) return true; return false; };
  const palms = new Map(); for (const [x, z] of [...pts(data.palms), ...PLANTERS, ...AFDC_PALMS, ...KMC_PALMS, ...GYM_PALMS]) put(palms, x, z, [x, z]);
  const every = new Map(); for (const t of all) put(every, t[0], t[1], t);
  const lattice = (i, j) => { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }, sm = t => t * t * (3 - 2 * t);
  const noise = (x, z) => { const u = x / 48, v = z / 48, i = Math.floor(u), j = Math.floor(v), fx = sm(u - i), fz = sm(v - j);
    return (lattice(i, j) * (1 - fx) + lattice(i + 1, j) * fx) * (1 - fz) + (lattice(i, j + 1) * (1 - fx) + lattice(i + 1, j + 1) * fx) * fz; };
  const kept = new Map(), out = [];
  for (const t of all.slice().sort((a, b) => b[3] - a[3])) {
    const [x, z] = t;
    if (!PINNED.has(t) && !inRing(PNG_GROVE, x, z) && !around(palms, x, z, 7.5, p => Math.hypot(p[0] - x, p[1] - z) < 7.5)) {
      let n = 0; around(every, x, z, 20, u => (n += Math.hypot(u[0] - x, u[1] - z) < 20) >= 8);
      if (n >= 8 && noise(x, z) < 0.32) continue;
      if (around(kept, x, z, 20, u => Math.hypot(u[0] - x, u[1] - z) < 1.6 * Math.max(u[3], 1.5))) continue;
    }
    put(kept, x, z, t); out.push(t);
  }
  return out;
})();
const LITTER_DISCS = TREES.filter(t => t[3] > 2.5).map(([x, z, , cr]) => [x, z, cr * 0.72]);
let DRY_LITTER = LITTER_DISCS; // narrowed by groundPaint: trees on watered lawn stand in the grass (their shadow is the tint), only trees on dry ground get litter
const litter = () => DRY_LITTER;
const apron = b => Math.hypot(b.rings[0][0][0] - CORE[0], b.rings[0][0][1] - CORE[1]) < 520 ? 70 : 24; // lawn band width (m)
const nearCore = b => Math.hypot(b.rings[0][0][0] - CORE[0], b.rings[0][0][1] - CORE[1]) < CORE_R[1];

// LiDAR trunks in a 10 m hash, for keeping props clear of trees
const TREE_GRID = (() => {
  const g = new Map(), key = (i, j) => i * 100000 + j;
  for (const t of TREES) { const k = key(Math.floor(t[0] / 10), Math.floor(t[1] / 10)); if (!g.has(k)) g.set(k, []); g.get(k).push(t); }
  return { near: (x, z, r) => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const t of g.get(key(Math.floor(x / 10) + i, Math.floor(z / 10) + j)) ?? []) if (Math.hypot(t[0] - x, t[1] - z) < r + Math.min(1, t[3] * 0.1)) return true; return false; } };
})();
// Bike-rack pads: rows parallel to an academic building's long wall, 5 m out, one row per ~1500 m2. A pad has to
// sit on the apron beside the wall: never on a carriageway, mall, path or steps (WAY_GRID), inside another building
// or under a trunk. The wall midpoint is tried first, then slid along the wall in 3 m steps, then the next-longest
// walls; a building with no clear spot gets no rack (racks used to land on service roads and Lasuen Mall).
const WAY_GRID = (() => { // every mapped way, by 10 m cell: [ax, az, bx, bz, half-width + clearance]
  const g = new Map(), key = (i, j) => i * 100000 + j, CLEAR = [0.3, 0.6, 0.2, 0.6, 0.3]; // footway, car road, path, mall, steps
  for (const { w, cls, p } of ROADS) for (let i = 0; i + 1 < p.length; i++) {
    const [ax, az] = p[i], [bx, bz] = p[i + 1], s = [ax, az, bx, bz, w / 2 + (CLEAR[cls] ?? 0.3), cls];
    for (let ci = Math.floor((Math.min(ax, bx) - 6) / 10); ci <= Math.floor((Math.max(ax, bx) + 6) / 10); ci++)
      for (let cj = Math.floor((Math.min(az, bz) - 6) / 10); cj <= Math.floor((Math.max(az, bz) + 6) / 10); cj++) { const k = key(ci, cj); g.has(k) ? g.get(k).push(s) : g.set(k, [s]); }
  }
  // nearest way whose band covers (x, z): { d (signed overlap, > 0 = inside), px, pz (closest point on its centreline) }
  const hit = (x, z, carOnly = false) => {
    let best = null;
    for (const [ax, az, bx, bz, hw, cls] of g.get(key(Math.floor(x / 10), Math.floor(z / 10))) ?? []) {
      if (carOnly && cls !== 1 && cls !== 3) continue;
      const ex = bx - ax, ez = bz - az, L2 = ex * ex + ez * ez, t = L2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / L2)) : 0;
      const px = ax + ex * t, pz = az + ez * t, o = hw - Math.hypot(x - px, z - pz);
      if (o > 0 && (!best || o > best.o)) best = { o, px, pz, hw };
    }
    return best;
  };
  return { hit };
})();
const BLD_BOX = B.map(b => ({ b, box: bbox(b.rings[0]) }));
const inBuilding = (x, z) => BLD_BOX.some(({ b, box }) => x > box[0] && x < box[2] && z > box[1] && z < box[3] && inRing(b.rings[0], x, z) && !b.rings.slice(1).some(h => inRing(h, x, z)));
const rackRowClear = (x, z, tx, tz, nx, nz) => {
  if (inGse(x, z) || CODA?.zone(x, z)) return false;
  if (TREE_GRID.near(x, z, 3.5) || TREE_GRID.near(x + tx * 5, z + tz * 5, 3) || TREE_GRID.near(x - tx * 5, z - tz * 5, 3)) return false; // never under a trunk
  for (let u = -6; u <= 6; u += 1.5) for (const v of [-1.5, 0, 1.5]) {
    const px = x + tx * u + nx * v, pz = z + tz * u + nz * v;
    if (WAY_GRID.hit(px, pz) || inBuilding(px, pz)) return false;
  }
  return true;
};
const RACK_PADS = [];
// Braun: Commons StanfordBraunMusicCenter.jpg, from the south plaza facing the portal, has the bike row to the right of the passage on
// paving, and OSM maps its hoops along the walk leaving that corner (84-90, 417-421). Esri shows paving there and no rack on the north side,
// so the wall-midpoint pad is off. The concrete apron joins the passage to the rack; its exact outline is inferred.
const BRAUN_APRON = [[70, 416], [70.1, 414.5], [81.5, 412.9], [84.3, 413.1], [93.7, 420.7], [92.2, 424.2], [78, 416.2], [71, 418]];
for (const b of B) {
  if (b.k !== 0 || !nearCore(b) || b.id === 'w333374283' || b.id === 'w232805686' || b.id === 'r12460152') continue; // Arrillaga's, the Bookstore's and Braun's racks are placed from photos, below
  const ring = ccw(b.rings[0]), area = Math.abs(signedArea(ring)); if (area < 600) continue;
  const rows = Math.min(4, Math.max(1, Math.round(area / 1500)));
  const edges = ring.map((p, i) => [i, Math.hypot(ring[(i + 1) % ring.length][0] - p[0], ring[(i + 1) % ring.length][1] - p[1])]).filter(e => e[1] >= 14).sort((a, b) => b[1] - a[1]).slice(0, 4);
  place: for (const [ei, L] of edges) {
    const [ax, az] = ring[ei], [bx, bz] = ring[(ei + 1) % ring.length], tx = (bx - ax) / L, tz = (bz - az) / L, nx = tz, nz = -tx;
    for (let k = 0, s = 0; Math.abs(s) <= L / 2 - 6; k++, s = (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 3) {
      const ok = [];
      for (let r = 0; r < rows; r++) {
        const d = 5 + r * 2.2, x = (ax + bx) / 2 + tx * s + nx * d, z = (az + bz) / 2 + tz * s + nz * d;
        if (!rackRowClear(x, z, tx, tz, nx, nz)) break;
        ok.push({ x, z, tx, tz, nx, nz });
      }
      if (ok.length) { RACK_PADS.push(...ok); break place; } // the first row fits: keep the rows that do
    }
  }
}
for (const [u, v] of [[-37, 18], [-34, 20], [-31, 18.5], [-31, -15.5]]) { const [x, z] = AFDC_XY(u, v); RACK_PADS.push({ x, z, tx: -0.25207, tz: 0.96771, nx: 0.96771, nz: 0.25207 }); } // rows run north-south
for (const v of [41.6, 44.2]) { const [x, z] = BOOK_XY(-7, v); RACK_PADS.push({ x, z, tx: 0.96682, tz: 0.25545, nx: 0.25545, nz: -0.96682 }); } // Bookstore: past the south hedge, not at the foot of the steps (Commons May 2022 panorama; exact rows inferred)
RACK_PADS.push({ x: 87.6, z: 418.6, tx: 0.778, tz: 0.628, nx: 0.628, nz: -0.778 }); // Braun: the mapped hoop line, 1 m further off the walk so parked bikes stay off it
// Hewlett/Packard: traced from Esri imagery (13.33 px/m, HPX) and Street View (Apr 2011 pano in the plaza, 2017 photosphere at
// the user's spot). Grey concrete pavers between the two buildings, through a bollard gap in the planter wall; bare dirt under
// the oak grove north of Hewlett, with the bike racks on concrete pads. The lawn west of the gap is real and stays.
const HPX = (px, py) => [-295 + px / 13.33, -270 + py / 13.33];
const HP_PLAZA = [[70, 640], [150, 612], [392, 668], [395, 606], [448, 606], [452, 690], [500, 800], [560, 855], [700, 765], [1075, 835], [1090, 1000], [1060, 1320], [520, 1320], [300, 1150], [0, 1000], [0, 880]].map(p => HPX(...p));
const HP_DIRT = [[370, 400], [470, 372], [610, 405], [740, 345], [835, 400], [1095, 455], [1095, 835], [1075, 835], [700, 765], [560, 855], [500, 800], [452, 690], [448, 606], [395, 606], [392, 668], [340, 560]].map(p => HPX(...p));
{ // rows parallel to Hewlett's north planter wall (px 700,765 to 1075,835), the concrete pads in stanford's usual 12 x 3 m
  const tx = 0.981, tz = 0.196, nx = tz, nz = -tx;
  for (const [px, py] of [[800, 738], [970, 772], [812, 684], [982, 718]]) {
    const [x, z] = HPX(px, py);
    if (!TREE_GRID.near(x, z, 2) && !RACK_PADS.some(p => Math.hypot(p.x - x, p.z - z) < 7)) RACK_PADS.push({ x, z, tx, tz, nx, nz });
  }
}
for (let i = RACK_PADS.length - 1; i >= 0; i--) { // no racks in the Traitel court or on its entry walk (Rawn photos); frame as in TRAITEL_R
  const dx = RACK_PADS[i].x - 170, dz = RACK_PADS[i].z + 6.4, u = dx * 0.96638 + dz * 0.25713, v = -dx * 0.25713 + dz * 0.96638;
  if (u > -12 && u < 78 && v > -58 && v < -28) RACK_PADS.splice(i, 1);
}
for (let i = RACK_PADS.length - 1; i >= 0; i--) if (kmcZone(RACK_PADS[i].x, RACK_PADS[i].z)) RACK_PADS.splice(i, 1); // none in the Knight Center's courts (photos)
const PAD_RINGS = RACK_PADS.map(({ x, z, tx, tz, nx, nz }) => [[-6, -1.5], [6, -1.5], [6, 1.5], [-6, 1.5]].map(([u, v]) => [x + tx * u + nx * v, z + tz * u + nz * v]));
const padRings = () => PAD_RINGS;
const BLD = B.map(b => ({ b, box: bbox(b.rings[0]) }));
// Science & Engineering Quad plaza: real paving between the Spilker and Huang arcades, with round planters under
// its trees (polygon, rotunda hole and LiDAR trees from the campus agent's survey; see campus-refs.md).
const SEQ_PLAZA = [[-395.0, -146.6], [-300.2, -121.9], [-318.0, -53.6], [-412.8, -78.4]];
const SEQ_HOLE = [[-357.3, -95.4], [-344.0, -91.7], [-338.4, -82.3], [-341.1, -72.1], [-351.1, -66.3], [-363.4, -69.9], [-369.5, -80.0], [-366.7, -90.1]];
const SEQ_TREES = [[-328.5, -120.5, 8.2], [-380.5, -131.5, 4.0], [-383.5, -101.5, 3.2], [-375.5, -136.5, 4.2], [-315.5, -100.5, 4.5], [-340.5, -109.5, 3.0], [-316.5, -68.5, 5.2],
  [-398.5, -89.5, 3.2], [-308.5, -97.5, 3.2], [-329.5, -105.5, 3.8], [-318.5, -62.5, 4.8], [-397.5, -107.5, 4.2], [-382.5, -76.5, 2.8], [-327.5, -86.5, 2.5], [-322.5, -109.5, 2.5],
  [-312.5, -82.5, 4.0], [-389.5, -96.5, 2.5], [-332.5, -65.5, 2.8], [-322.5, -84.5, 3.0], [-324.5, -58.5, 5.2], [-332.5, -61.5, 3.5], [-380.5, -120.5, 2.2]]
  .map(([x, z, c]) => [x, z, Math.max(1.6, 0.55 * c)]);
// Stern/Wilbur (stern agent; Esri imagery + Stanford Daily 2012): the concrete pad round the two OSM basketball
// pitches (with the bench strip east of them), the round sand volleyball pit north of it, and the paved court
// between the Wilbur houses (concrete with tree pits, not lawn).
const COURT_A = 14.5 * Math.PI / 180, COURT_C = [499.2, 323.7];
const courtXY = (u, v) => [COURT_C[0] + u * Math.cos(COURT_A) - v * Math.sin(COURT_A), COURT_C[1] + u * Math.sin(COURT_A) + v * Math.cos(COURT_A)];
const COURT_PAD = [[-16.5, -15.5], [23, -15.5], [23, 15.5], [-16.5, 15.5]].map(p => courtXY(...p));
const WILBUR_PLAZA = [[536.7, 345.7], [571.3, 315.4], [601.7, 329.6], [600.7, 350.5], [593.1, 352.4], [588.4, 377.0], [569.4, 377.0], [551.4, 373.2], [543.8, 375.1], [536.7, 361.8]];
// The other three entry courts between Wilbur's house pairs, and FloMo's dining court (the hole in its OSM ring; pavers, R&DE photo).
const WILBUR_COURTS = [[636.5, 327, 17, 11], [693, 396, 12, 16], [610, 429, 17, 11], [616.6, 398.4, 33, 6]].map(([x, z, a, b]) => { const c = Math.cos(14.6 * Math.PI / 180), s = Math.sin(14.6 * Math.PI / 180); return [[-a, -b], [a, -b], [a, b], [-a, b]].map(([u, v]) => [x + u * c - v * s, z + u * s + v * c]); });
const FLOMO_ENTRY = [[-3.6, -22], [3.6, -22], [3.6, -2.2], [-3.6, -2.2]].map(([u, v]) => [-132.2 + u * 0.9453 + v * 0.326, 554.4 - u * 0.326 + v * 0.9453]); // paver walk to the entrance block (ResEd 2019)
const FLOMO_COURT = [[-152.2, 571.3], [-151.1, 573.9], [-146.8, 572.1], [-147.0, 571.2], [-126.0, 563.9], [-121.5, 574.3], [-121.9, 581.1], [-123.6, 581.1], [-124.8, 599.1], [-155.9, 595.5], [-153.9, 571.7]];
// Concrete landings at the Stern pergola entries (midpoint x, z, outward normal, along-edge shift; landmarks-campus.js stern() SHIFT).
const STERN_ENTRIES = [[447.5, 264.8, 0.26, -0.97, 1.8], [435.5, 317.6, -0.24, 0.97, 0], [389.1, 249.8, 0.26, -0.97, 7], [377.9, 261.5, -0.26, 0.97, 5], [449, 282.3, -0.26, 0.97, -2], [460.3, 305.8, 0.96, 0.26, 7], [356.1, 278, -0.96, -0.26, 0], [409, 369.6, 0.96, 0.26, 0]]
  .map(([x, z, ox, oz, su]) => { const c = [x - oz * su, z + ox * su]; return [[-2.6, -0.2], [2.6, -0.2], [2.6, 5.4], [-2.6, 5.4]].map(([t, d]) => [c[0] - oz * t + ox * d, c[1] + ox * t + oz * d]); });
// CoDa (landmarks-campus.js coda()): the court south of the Hive and the plaza across the north end, not lawn. Frame: u north, v east.
const CODA_XY = (u, v) => [-140 + u * 0.2521 + v * 0.9677, -280 - u * 0.9677 + v * 0.2521];
const CODA_PADS = [[[CODA?.r[0] ?? -28, CODA?.r[2] ?? -14.5], [CODA?.r[1] ?? 1, CODA?.r[2] ?? -14.5], [CODA?.r[1] ?? 1, CODA?.r[3] ?? 4], [CODA?.r[0] ?? -28, CODA?.r[3] ?? 4]], [[35, -38], [52, -38], [52, 38], [35, 38]]].map(r => r.map(p => CODA_XY(...p)));
const COUPA_PATIO = [[273.8, 124.6], [298.9, 131.3], [294.8, 146.8], [269.7, 140.0]]; // coupa agent: concrete patio round the Green Library kiosk
// Cantor grounds, traced on the Esri aerial and OSM (cantor agent). Rodin garden: pale decomposed granite with a round
// concrete terrace before the Gates of Hell; the concrete slab Serra's Sequence stands on; the paved forecourt at the steps.
const CANTOR_XY = (u, v) => [-40 + u * 0.96771 - v * 0.25207, -619 + u * 0.25207 + v * 0.96771];
const RODIN_DG = [[-62, -560.5], [-49.5, -565], [-38, -563.5], [-31, -556], [-28.5, -540], [-36, -510], [-41, -508], [-70, -516.5], [-59.5, -555]];
const RODIN_TERRACE_C = [-53.6, -555.6], RODIN_TERRACE = Array.from({ length: 28 }, (_, i) => [RODIN_TERRACE_C[0] + Math.cos(i / 28 * 6.2832) * 6.2, RODIN_TERRACE_C[1] + Math.sin(i / 28 * 6.2832) * 6.2]);
const RODIN_APRON = [[-63.4, -559.6], [-46.8, -563.9], [-45.8, -560.1], [-62.4, -555.8]];
const SEQ_SLAB = [[-69, -666], [-58, -664], [-53.8, -663.5], [-49.2, -656.4], [-46, -656], [-50.7, -640.2], [-60, -639.2], [-73, -648]];
const CANTOR_FORECOURT = [[13, -14], [33, -14], [33, 14], [13, 14]].map(p => CANTOR_XY(...p));
const CANTOR_ART = (x, z) => (x > -115 && x < -8 && z > -670 && z < -500) || Math.hypot(x - 399.2, z - 227.2) < 3; // Rodin garden, OY/YO and Sequence are modelled in landmarks-campus.js; the Sieve of Eratosthenes in santa-teresa.js
const RODIN_STONE_BENCH = (x, z) => Math.hypot(x - RODIN_TERRACE_C[0], z - RODIN_TERRACE_C[1]) < 7; // its benches are the stone ovals in rodin()
// Arrillaga Dining: the concrete and paver plaza from Arguello Way's east edge to the west front, the south patio with
// the walk down to the sidewalk (aerial, Street View, SW corner photo), the service yard east (aerial only).
const AFDC_PLAZA = [[-32.5, -24], [-20, -24], [-20, 26], [-27, 29], [-40.2, 29], [-40.2, 23.4], [-39, 7.5], [-34.5, -10]].map(p => AFDC_XY(...p));
const AFDC_PATIO = [[-27, 22], [20, 22], [20, 28.5], [-19, 28.5], [-19, 37.5], [-26, 37.5]].map(p => AFDC_XY(...p));
const AFDC_YARD = [[20.4, -9], [36, -9], [36, -2], [36, 5.6], [20.4, 5.6]].map(p => AFDC_XY(...p));
const AFDC_BEDS = [[-31, -25.7, -8.5, -3], [-31, -21.7, 3, 9.5]]; // u0, u1, v0, v1: mulch and shrubs either side of the entrance walk
// roble agent. Windhover (landmarks-campus.js windhover(): u north, v east): no lawn or blades under the mulch, DG and pool.
const WINDHOVER_XY = (u, v) => [-369.25 + u * 0.23 + v * 0.9732, 266 - u * 0.9732 + v * 0.23];
const WINDHOVER_PADS = [[[-34, 7.2], [42, 7.2], [42, 32], [-34, 32]], [[-34, -12.2], [36, -12.2], [36, 7.2], [-34, 7.2]]].map(r => r.map(p => WINDHOVER_XY(...p)));
// Roble's front walk and plaza (s along the facade, d out from the door; roble()).
const ROBLE_XY = (s, d) => [-371.85 + 0.873 * s + 0.489 * d, 346.5 + 0.489 * s - 0.873 * d];
const ROBLE_PADS = [[[-1.8, 0], [1.8, 0], [1.8, 18], [-1.8, 18]], [[-10, 17.4], [10, 17.4], [10, 27], [-10, 27]]].map(r => r.map(p => ROBLE_XY(...p)));
// Lathrop's west plaza and east walks (lathrop()); Littlefield's aprons and the Lasuen Mall passage (littlefield()). Both frames 14.6 deg.
const FRAME_XY = (cx, cz) => ([u, v]) => [cx + u * 0.96771 - v * 0.25207, cz + u * 0.25207 + v * 0.96771];
const LATHROP_PADS = [[-49, -31, -14, 31], [-31, -14, -14, 32], [10, 41, -12, 26]].map(([a, c, d, e]) => [[a, d], [c, d], [c, e], [a, e]].map(FRAME_XY(254, -200)));
const LITTLE_PADS = [[-6.5, 6.5, -23, -15.3], [-3.3, 3.3, -15.3, -2.2], [-3, 3, -2.2, 3], [21.9, 25.9, 26.4, 61.6]].map(([a, c, d, e]) => [[a, d], [c, d], [c, e], [a, e]].map(FRAME_XY(235, -324)));
// Bookstore: grey-taupe interlocking pavers from Lasuen Mall's edge to the steps and round the front (Commons May 2022, Sept 2023 photos); the concrete link walk to the post office.
const BOOK_APRON = [[-13.2, -12], [4.4, -12], [4.4, 41.5], [24, 41.5], [24, 52], [-13.2, 52]].map(p => BOOK_XY(...p));
const BOOK_LINK = [[24, 39], [36, 39], [36, 58], [24, 58]].map(p => BOOK_XY(...p));
const BOOK_BEDS = [[-11, -2.6, -11.4, -1.2], [-11.4, -0.9, 33.6, 39.6]]; // u0, u1, v0, v1: hedge and pine beds off the ends of the steps
const BOOK_PITS = [[-9.8, 19.9, 2.6, 2.1], [-8.6, 9.1, 2.2, 1.9]]; // u, v, ru, rv: mulched tree pits in the pavers (the two trees in the photos)
function paintPngGarden(c, fine) { // before the roads, so the bike path and Lomita's walk stay on top. Leaf litter under the grove, reddish packed dirt on the clearing and its paths (2016 photosphere, inspiredimperfection 2017 photos).
  if (!inView(bbox(PNG_GARDEN))) return;
  c.save(); trace(c, [PNG_GARDEN]); c.clip();
  c.fillStyle = '#655442'; trace(c, [PNG_GARDEN]); c.fill();
  c.lineCap = c.lineJoin = 'round'; c.strokeStyle = '#857058'; c.lineWidth = 2.8; for (const p of PNG_PATHS) { c.beginPath(); c.moveTo(...p[0]); for (const q of p.slice(1)) c.lineTo(...q); c.stroke(); }
  c.fillStyle = '#967a5e'; trace(c, [PNG_PLAZA]); c.fill();
  if (fine) { let s = 1994; const r = () => (s = Math.imul(s, 1664525) + 1013904223 | 0, (s >>> 0) / 4294967296), cols = ['#6e5c48', '#5a4a3a', '#73624c', '#5f4f3e', '#7a6a52'];
    for (let i = 0; i < 2600; i++) { const x = -356 + r() * 90, z = 228 + r() * 120, pl = inRing(PNG_PLAZA, x, z); if (pl && r() < 0.8) continue; c.fillStyle = cols[Math.floor(r() * 5)]; c.beginPath(); c.ellipse(x, z, 0.1 + r() * 0.28, 0.06 + r() * 0.16, r() * 3, 0, 6.3); c.fill(); } }
  c.restore();
}
// Traitel Building (traitel in landmarks-campus.js): entry walk, its mulch beds, the court. Frame origin at the building's SW corner.
const TRAITEL_C = Math.cos(14.9 * Math.PI / 180), TRAITEL_S = Math.sin(14.9 * Math.PI / 180);
const TRAITEL_R = (u0, u1, v0, v1) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(([u, v]) => [170 + u * TRAITEL_C - v * TRAITEL_S, -6.4 + u * TRAITEL_S + v * TRAITEL_C]);
const TRAITEL_WALK = TRAITEL_R(-10, 25, -35, -30.2), TRAITEL_COURT = TRAITEL_R(38.8, 76, -56, -28.6), TRAITEL_BEDS = [TRAITEL_R(0, 25, -30.2, -28.6), TRAITEL_R(-7, 20.4, -38.5, -35)];
function paintTraitel(c, fine) { // pale concrete in large slabs, a mulch bed on each side of the walk with a white gravel edge
  if (!inView(bbox(TRAITEL_COURT)) && !inView(bbox(TRAITEL_WALK))) return;
  c.fillStyle = '#6a4b35'; for (const r of TRAITEL_BEDS) { trace(c, [r]); c.fill(); }
  c.fillStyle = '#d8d2c4'; trace(c, [TRAITEL_WALK]); c.fill(); trace(c, [TRAITEL_COURT]); c.fill();
  c.save(); c.transform(TRAITEL_C, TRAITEL_S, -TRAITEL_S, TRAITEL_C, 170, -6.4);
  c.fillStyle = '#e6e2d8'; c.fillRect(-7, -35.45, 27.4, 0.45);
  if (fine) { c.strokeStyle = 'rgba(120,112,98,0.32)'; c.lineWidth = 0.05; c.beginPath();
    for (let u = -10; u <= 25; u += 1.8) { c.moveTo(u, -35); c.lineTo(u, -30.2); } for (let v = -35; v <= -30.2; v += 1.2) { c.moveTo(-10, v); c.lineTo(25, v); }
    for (let u = 38.8; u <= 76; u += 2.4) { c.moveTo(u, -56); c.lineTo(u, -28.6); } for (let v = -56; v <= -28.6; v += 1.2) { c.moveTo(38.8, v); c.lineTo(76, v); }
    c.stroke(); }
  c.restore();
}
const DINK_PLAZA = [[-30, 332], [-20, 314], [-5, 318], [12, 318], [14, 331], [17.5, 340], [14, 352], [3, 353], [3, 388], [-30, 388]];
const DINK_BED = [[14, 331], [12, 318], [30, 322], [32, 349], [14, 352], [17.5, 340]]; // the mulched planting east of the stage (Street View 2011; outline from the aerial, approximate) // asphalt in front of Dinkelspiel's steps and round its outdoor stage, north to the lawn (Street View 2011, Esri aerial)
const DINK_BLOCK = (x, z) => x > -6 && x < 14 && z > 322 && z < 333; // OSM's "benches" here are the plaza's poster blocks (Street View 2011, Esri): dinkStage() in santa-teresa.js
function paintDinkPlaza(c) { // dark asphalt with brick strips: fanning off the stage and into Dinkelspiel's steps (photos show the pattern, the strip positions are approximate)
  if (!inView(bbox(DINK_PLAZA))) return;
  c.fillStyle = '#6b5a45'; trace(c, [DINK_BED]); c.fill();
  c.save(); trace(c, [DINK_PLAZA]); c.clip(); c.fillStyle = '#6d6c69'; trace(c, [DINK_PLAZA]); c.fill();
  c.strokeStyle = '#7f6355'; c.lineWidth = 1.7; c.lineCap = 'butt'; c.beginPath(); // the mortar under the pavers in santa-teresa.js dinkelspiel(): keep the lines the same
  for (const a of [-168, -140, -112, -84]) { const t = a * Math.PI / 180; c.moveTo(6.6 + Math.cos(t) * 11, 340.9 + Math.sin(t) * 11); c.lineTo(6.6 + Math.cos(t) * 32, 340.9 + Math.sin(t) * 32); }
  for (const d of [-30, -15, 0, 15, 30]) { c.moveTo(-3.2, 370.5 + d * 0.33); c.lineTo(-34, 370.5 + d); } // five, fanning from the foot of the steps (Street View 2011; the Stanford Jazz Workshop photo has them reach the bottom step)
  c.stroke(); c.restore();
}
const CLAW_PLAZA = Array.from({ length: 48 }, (_, i) => [72 + 11.8 * Math.cos(i / 48 * 2 * Math.PI), 269 + 11.8 * Math.sin(i / 48 * 2 * Math.PI)]); // White Plaza's fountain stands in paving, out past its ring of seat walls (fountain-presets.js claw)
const PAVED = [CLAW_PLAZA, DINK_PLAZA, DINK_BED, AOERC_DECK, AOERC_PLAZA, AOERC_DIRT, ACSR_PLAZA, ...LATHROP_PADS, ...LITTLE_PADS, ...STAD_PAVED, ...KMC_PAVED,TRAITEL_WALK, TRAITEL_COURT, ...TRAITEL_BEDS, GES_PASS, SHRIRAM_APRON, SHRIRAM_OVAL, OVAL_GARDEN, PNG_GARDEN,HP_PLAZA,HP_DIRT, BOOK_APRON, BOOK_LINK, ...WINDHOVER_PADS,...ROBLE_PADS, ...data.paved.map(pts).map(r => (r.osm = true, r)), ...PAD_RINGS, BRAUN_APRON, SEQ_PLAZA, ...SEQ_SUNK.map(z => z.r).map(([u0, u1, v0, v1]) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(p => SEQ_FRAME(...p))), COURT_PAD, WILBUR_PLAZA, ...WILBUR_COURTS, FLOMO_COURT, FLOMO_ENTRY, COUPA_PATIO, ...CODA_PADS, ...STERN_ENTRIES, GSE_COURT, AFDC_PLAZA, AFDC_PATIO, AFDC_YARD, RODIN_DG, RODIN_TERRACE, RODIN_APRON, SEQ_SLAB, CANTOR_FORECOURT, TERMAN_DG, RED_HOOP, TRES.W, TRES.E, TRES.N, TRES.S, ...TRES.BED].map(r => ({ r, box: bbox(r), osm: !!r.osm }));
const PAVED_OVER = PAVED.filter(a => !a.osm); // laid by hand, and painted over the mapped roads
function paintBookstoreApron(c, fine) { // after the roads: interlocking pavers in a staggered bond, darker patches of wear, mulch beds and tree pits
  if (!inView(bbox(BOOK_APRON)) && !inView(bbox(BOOK_LINK))) return;
  c.fillStyle = '#c9c2b4'; trace(c, [BOOK_LINK]); c.fill();
  c.save(); trace(c, [BOOK_APRON]); c.clip(); c.fillStyle = '#8f8c8a'; trace(c, [BOOK_APRON]); c.fill();
  c.transform(0.96682, 0.25545, -0.25545, 0.96682, 104.9, 263.3); // draw in (u, v)
  for (let k = 0; k < 60; k++) { const u = -13 + hashOf(k + 0.17) * 36, v = -12 + hashOf(k + 0.53) * 64, r = 1 + hashOf(k + 0.91) * 2.4; c.fillStyle = k % 2 ? 'rgba(92,86,80,0.07)' : 'rgba(190,180,164,0.08)'; c.beginPath(); c.ellipse(u, v, r * 1.4, r, 0, 0, 7); c.fill(); }
  if (fine) { // rows of paired blocks, each row half a block along: reads as the hexagonal interlock at walking distance
    const W = 0.72, H = 0.42; c.strokeStyle = 'rgba(56,52,50,0.26)'; c.lineWidth = 0.05; c.beginPath();
    for (let j = 0, v = -12; v < 52; j++, v += H) { c.moveTo(-13.2, v); c.lineTo(24, v); for (let u = -13.2 + (j % 2) * W / 2; u < 24; u += W) { c.moveTo(u, v); c.lineTo(u, v + H); } }
    c.stroke();
  }
  c.fillStyle = '#6a5541'; for (const [u0, u1, v0, v1] of BOOK_BEDS) { c.beginPath(); c.roundRect(u0, v0, u1 - u0, v1 - v0, 1.2); c.fill(); }
  for (const [u, v, a, b] of BOOK_PITS) { c.beginPath(); c.ellipse(u, v, a, b, 0, 0, 7); c.fill(); }
  c.restore();
}
function paintTresidder(c, fine) { // after the roads: the map's walks don't show through. Warm exposed-aggregate concrete with saw-cut joints, DG and mulch.
  if (!inView([-120, 286, -2, 410])) return;
  const CONC = '#aeb2b4', MULCH = '#77624a', DG = '#cdb085', fill = (r, col) => { c.fillStyle = col; trace(c, [r]); c.fill(); };
  TRES.BED.forEach((r, i) => fill(r, i ? MULCH : '#6d6c69')); // the first runs Dinkelspiel's asphalt on from the plaza's west edge to Tresidder's hedge and DG (it was a mulch band over the plaza's west end)
  for (const r of [TRES.W, TRES.E, TRES.N, TRES.S]) {
    fill(r, CONC);
    if (!fine) continue;
    c.save(); trace(c, [r]); c.clip(); c.strokeStyle = 'rgba(112,104,92,0.2)'; c.lineWidth = 0.05; c.translate(-60, 340); c.rotate(14.6 * Math.PI / 180); c.beginPath();
    for (let k = -96; k <= 96; k += 3) { c.moveTo(-100, k); c.lineTo(100, k); c.moveTo(k, -100); c.lineTo(k, 100); }
    c.stroke(); c.restore();
  }
  fill(TRES.DG, DG);
  const [cx, cz, cr] = TRES.CIRCLE, [ax, az, ar] = TRES.ARC;
  discs(c, [[cx, cz, cr]], DG); discs(c, [[ax, az, ar]], '#9c8565');
  // no tree pits painted: a dark disc on the paving read as a hole whenever the near-camera fade hid its trunk
}
const RODIN_GRAVEL = '#cfcbc0'; // decomposed granite: groundMat keys its gravel grain on exactly this paint colour
function paintCantorGround(c, fine) {
  const joints = (ring, x0, x1, z0, z1, sp, col = 'rgba(112,106,96,0.26)') => { // saw-cut joints on the campus grid (fine tiles only)
    if (!fine) return;
    c.save(); trace(c, [ring]); c.clip(); c.transform(0.96771, 0.25207, -0.25207, 0.96771, 0, 0); c.strokeStyle = col; c.lineWidth = 0.15; c.beginPath(); // over a fine texel wide, or the joints wobble
    for (let u = x0; u <= x1; u += sp) { c.moveTo(u, z0); c.lineTo(u, z1); }
    for (let v = z0; v <= z1; v += sp) { c.moveTo(x0, v); c.lineTo(x1, v); }
    c.stroke(); c.restore();
  };
  if (inView(bbox(RODIN_DG))) {
    c.fillStyle = RODIN_GRAVEL; trace(c, [RODIN_DG]); c.fill();
    c.fillStyle = '#dedcd6'; trace(c, [RODIN_APRON]); c.fill(); trace(c, [RODIN_TERRACE]); c.fill();
    c.strokeStyle = '#bdb9ae'; c.lineWidth = 0.22; trace(c, [RODIN_TERRACE]); c.stroke(); // the terrace's raised rim
  }
  if (inView(bbox(SEQ_SLAB))) { c.fillStyle = '#c9c8c4'; trace(c, [SEQ_SLAB]); c.fill(); joints(SEQ_SLAB, -242, -200, -634, -600, 4.2); }
  if (inView(bbox(TERMAN_DG))) { c.fillStyle = '#dcc196'; trace(c, [TERMAN_DG]); c.fill(); } // warm decomposed granite (photos)
  if (inView(bbox(CANTOR_FORECOURT))) { c.fillStyle = '#d6d0c6'; trace(c, [CANTOR_FORECOURT]); c.fill(); joints(CANTOR_FORECOURT, -186, -158, -608, -570, 3.6); }
}
function paintArrillagaGyms(c, fine) { // AOERC: concrete pool deck, stamped tan pavers on the front (facility photo), bare mulch south of the pool. ACSR: pink concrete with a brick edge (photosphere).
  const joints = (x0, x1, y0, y1, sp, col, w) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); for (let u = x0; u <= x1; u += sp) { c.moveTo(u, y0); c.lineTo(u, y1); } for (let v = y0; v <= y1; v += sp) { c.moveTo(x0, v); c.lineTo(x1, v); } c.stroke(); };
  if (inView(bbox(AOERC_DIRT))) { c.save(); trace(c, [AOERC_DIRT]); c.clip(); c.fillStyle = '#95836a'; trace(c, [AOERC_DIRT]); c.fill(); c.transform(0.96858, 0.24869, -0.24869, 0.96858, -645.85, 72.3); for (let k = 0; k < 60; k++) { c.fillStyle = k % 2 ? 'rgba(92,76,52,0.16)' : 'rgba(176,160,128,0.14)'; c.beginPath(); c.ellipse(22 + hashOf(k + 0.21) * 48, 33 + hashOf(k + 0.63) * 15, 1 + hashOf(k + 0.87) * 3.5, 0.6 + hashOf(k + 0.37) * 1.8, hashOf(k) * 3, 0, 7); c.fill(); } c.restore(); }
  if (inView(bbox(AOERC_DECK))) { c.save(); trace(c, [AOERC_DECK]); c.clip(); c.fillStyle = '#d4c9b6'; trace(c, [AOERC_DECK]); c.fill(); c.transform(0.96858, 0.24869, -0.24869, 0.96858, -645.85, 72.3); if (fine) joints(31, 64, -32, 31, 3, 'rgba(110,100,84,0.3)', 0.05); c.restore(); }
  if (inView(bbox(AOERC_PLAZA))) { c.save(); trace(c, [AOERC_PLAZA]); c.clip(); c.fillStyle = '#c0aa8e'; trace(c, [AOERC_PLAZA]); c.fill(); c.transform(0.96858, 0.24869, -0.24869, 0.96858, -645.85, 72.3); if (fine) joints(-36, 33, 31, 58, 0.9, 'rgba(92,74,56,0.3)', 0.05); c.restore(); }
  if (inView(bbox(ACSR_PLAZA))) { c.save(); trace(c, [ACSR_PLAZA]); c.clip(); c.fillStyle = '#ddc6ae'; trace(c, [ACSR_PLAZA]); c.fill(); c.transform(0.96656, 0.25647, -0.25647, 0.96656, 566, -285.3); c.fillStyle = '#9b6f58'; c.fillRect(-38, 42.7, 74, 0.8); if (fine) joints(-38, 36, 30, 42.6, 2.4, 'rgba(120,96,78,0.28)', 0.05); c.restore(); }
}
function paintAfdcPlaza(c, fine) { // Arrillaga Dining: pale concrete slabs on the walks, taupe unit pavers under the bike racks, mulch beds
  if (!inView(bbox(AFDC_PLAZA)) && !inView(bbox(AFDC_PATIO))) return;
  const joints = (x0, x1, y0, y1, sp, col, w) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); for (let u = x0; u <= x1; u += sp) { c.moveTo(u, y0); c.lineTo(u, y1); } for (let v = y0; v <= y1; v += sp) { c.moveTo(x0, v); c.lineTo(x1, v); } c.stroke(); };
  c.save(); trace(c, [AFDC_PATIO]); c.clip(); c.fillStyle = '#d6cebd'; trace(c, [AFDC_PATIO]); c.fill();
  c.transform(0.96771, 0.25207, -0.25207, 0.96771, 539, 219);
  if (fine) joints(-27, 20, 22, 38, 1.8, 'rgba(120,112,98,0.34)', 0.05);
  c.restore();
  c.save(); trace(c, [AFDC_PLAZA]); c.clip(); c.fillStyle = '#d6cebd'; trace(c, [AFDC_PLAZA]); c.fill();
  c.transform(0.96771, 0.25207, -0.25207, 0.96771, 539, 219);
  if (fine) joints(-41, -19, -25, 30, 1.8, 'rgba(120,112,98,0.34)', 0.05);
  const pavers = [[-37, -23.5, 9.7, 26.8], [-32, -26, -23.6, -8.8]];
  for (const [u0, u1, v0, v1] of pavers) {
    c.fillStyle = '#c4bbaa'; c.fillRect(u0 - 0.35, v0 - 0.35, u1 - u0 + 0.7, v1 - v0 + 0.7);
    c.fillStyle = '#a9937c'; c.fillRect(u0, v0, u1 - u0, v1 - v0);
    if (fine) { c.save(); c.beginPath(); c.rect(u0, v0, u1 - u0, v1 - v0); c.clip(); joints(u0, u1, v0, v1, 0.6, 'rgba(86,70,56,0.22)', 0.035); c.restore(); }
  }
  for (const [u0, u1, v0, v1] of AFDC_BEDS) { c.fillStyle = '#b9b2a3'; c.fillRect(u0 - 0.14, v0 - 0.14, u1 - u0 + 0.28, v1 - v0 + 0.28); c.fillStyle = MULCH; c.fillRect(u0, v0, u1 - u0, v1 - v0); }
  c.fillStyle = MULCH; for (const [u, v] of [[-26.5, 10], [-27.1, 17.1]]) { c.beginPath(); c.arc(u, v, 1.3, 0, 7); c.fill(); }
  c.restore();
}
function paintGseCourt(c, fine) { // pale broom-finished concrete with saw-cut joints (fine tiles only: they blur to wide bands on the coarse one), mulched planting beds with a thin curb
  if (!inView(bbox(GSE_COURT))) return;
  c.save(); trace(c, [GSE_COURT]); c.clip(); c.fillStyle = '#e4e8e8'; trace(c, [GSE_COURT]); c.fill();
  c.transform(0.96771, 0.25207, -0.25207, 0.96771, 0, 0); // draw in (u, v)
  if (fine) {
    c.strokeStyle = 'rgba(120,114,104,0.32)'; c.lineWidth = 0.05; c.beginPath();
    for (let u = 148; u <= 222; u += 2.4) { c.moveTo(u, 88); c.lineTo(u, 174); }
    for (let v = 88; v <= 174; v += 2.4) { c.moveTo(148, v); c.lineTo(222, v); }
    c.stroke();
  }
  for (const [u0, u1, v0, v1] of GSE_BEDS) { c.fillStyle = '#b9b2a3'; c.fillRect(u0 - 0.14, v0 - 0.14, u1 - u0 + 0.28, v1 - v0 + 0.28); c.fillStyle = '#65503a'; c.fillRect(u0, v0, u1 - u0, v1 - v0); }
  c.restore();
}
// FloMo paving. The sun tint warms the ground a lot, so these paints are greyer than the photos. Joints on fine tiles only.
function paintFloMoPaving(c, fine) {
  if (inView(bbox(FLOMO_ENTRY))) { // ResEd Paloma 2019: grey-rose interlocking pavers between pale concrete bands
    c.save(); trace(c, [FLOMO_ENTRY]); c.clip(); c.fillStyle = '#9c9490'; trace(c, [FLOMO_ENTRY]); c.fill();
    c.transform(0.9453, -0.326, 0.326, 0.9453, -132.2, 554.4); // draw in the entrance block's (u, v)
    for (let k = 0; k < 24; k++) { const u = -3 + hashOf(k + 0.21) * 6, v = -22 + hashOf(k + 0.63) * 20, r = 0.6 + hashOf(k + 0.87) * 1.3; c.fillStyle = k % 2 ? 'rgba(84,72,70,0.08)' : 'rgba(186,176,168,0.09)'; c.beginPath(); c.ellipse(u, v, r * 1.5, r, 0, 0, 7); c.fill(); }
    if (fine) { const W = 0.52, H = 0.3; c.strokeStyle = 'rgba(60,50,48,0.3)'; c.lineWidth = 0.04; c.beginPath();
      for (let j = 0, v = -22; v < -2; j++, v += H) { c.moveTo(-3.6, v); c.lineTo(3.6, v); for (let u = -3.6 + (j % 2) * W / 2; u < 3.6; u += W) { c.moveTo(u, v); c.lineTo(u, v + H); } }
      c.stroke(); }
    c.fillStyle = '#b5b0a6'; c.fillRect(-3.6, -22, 0.55, 20); c.fillRect(3.05, -22, 0.55, 20); c.restore();
  }
  if (inView(bbox(FLOMO_COURT))) { // R&DE court photo: random flagstones, 0.5-1.3 m, mixed grey, taupe and buff
    c.save(); trace(c, [FLOMO_COURT]); c.clip(); c.fillStyle = '#a09a92'; trace(c, [FLOMO_COURT]); c.fill();
    c.translate(-139, 582); c.rotate(14.6 * Math.PI / 180);
    if (fine) { const tones = ['#a09a92', '#97938e', '#a9a194', '#8f8c88', '#aea699', '#9d968b']; let id = 0; c.strokeStyle = 'rgba(58,52,46,0.55)'; c.lineWidth = 0.07;
      for (let v = -34; v < 34;) { const H = [0.5, 0.75, 1][Math.floor(hashOf(++id + 0.11) * 3)];
        for (let u = -34 + hashOf(id + 0.31); u < 34;) { const W = 0.5 + hashOf(++id + 0.47) * 0.8; c.fillStyle = tones[Math.floor(hashOf(id + 0.73) * tones.length)]; c.fillRect(u, v, W, H); c.strokeRect(u, v, W, H); u += W; }
        v += H; } }
    c.restore();
  }
}
function paintSternCourts(c) {
  if (inView(bbox(WILBUR_PLAZA))) { // Wilbur court: square paving joints, mulched tree pits
    c.save(); trace(c, [WILBUR_PLAZA]); c.clip(); c.strokeStyle = 'rgba(140,132,118,0.3)'; c.lineWidth = 0.06;
    c.translate(560, 345); c.rotate(14.6 * Math.PI / 180); c.beginPath();
    for (let k = -60; k <= 60; k += 1.5) { c.moveTo(-60, k); c.lineTo(60, k); c.moveTo(k, -60); c.lineTo(k, 60); }
    c.stroke(); c.restore();
    const pits = TREES.filter(t => inRing(WILBUR_PLAZA, t[0], t[1])).map(t => [t[0], t[1], 1.3]);
    discs(c, pits.map(([x, z, r]) => [x, z, r + 0.15]), '#b9b1a1'); discs(c, pits, '#6b5a45');
  }
  // Wilbur's entry courts (R&DE house photos, ResEd 2022): pale concrete quartered by brick-red bands; FloMo's court: buff pavers
  for (const r of [WILBUR_PLAZA, ...WILBUR_COURTS]) if (inView(bbox(r))) {
    const n = r.length, cx = r.reduce((a, p) => a + p[0], 0) / n, cz = r.reduce((a, p) => a + p[1], 0) / n;
    c.save(); trace(c, [r]); c.clip(); c.fillStyle = '#bdb9ac'; trace(c, [r]); c.fill();
    c.translate(cx, cz); c.rotate(14.6 * Math.PI / 180); c.strokeStyle = '#a2573f'; c.lineWidth = 0.42; c.beginPath();
    for (let k = -48; k <= 48; k += 12) { c.moveTo(k - 30, -30); c.lineTo(k + 30, 30); c.moveTo(k + 30, -30); c.lineTo(k - 30, 30); }
    c.stroke(); c.restore();
  }
  if (!inView(bbox(COURT_PAD))) return;
  const vb = AREAS.pitch.find(a => a.box[0] < 505 && a.box[2] > 505 && a.box[1] < 289 && a.box[3] > 289);
  if (vb) { // sand pit, a raked darker rim, taped courts (two side by side, one net line)
    fillAreas(c, [vb], '#e8dab6'); c.strokeStyle = '#d2bc8c'; c.lineWidth = 1.2; trace(c, vb.rings); c.stroke();
    c.save(); c.translate(504.8, 286.8); c.rotate(20 * Math.PI / 180); c.strokeStyle = '#f6f1e4'; c.lineWidth = 0.08;
    for (const u of [-5.5, 5.5]) c.strokeRect(u - 4, -8, 8, 16);
    c.restore();
  }
  c.save(); c.translate(...COURT_C); c.rotate(COURT_A);
  c.fillStyle = '#b4b4aa'; c.fillRect(-16.5, -15.5, 39.5, 31); // concrete pad
  for (const v0 of [-7.45, 7.45]) {
    c.fillStyle = '#7a8f86'; c.fillRect(-12.75, v0 - 6.7, 25.5, 13.4);
    c.strokeStyle = '#f4f1e8'; c.lineWidth = 0.1; c.strokeRect(-12.75, v0 - 6.7, 25.5, 13.4);
    c.beginPath(); c.moveTo(0, v0 - 6.7); c.lineTo(0, v0 + 6.7); c.stroke();
    c.beginPath(); c.arc(0, v0, 1.8, 0, 7); c.stroke();
    for (const s of [-1, 1]) {
      const hu = s * 11.15, a = Math.asin(6 / 6.75), cu = s * (11.15 - 6.75 * Math.cos(a));
      c.strokeRect(s > 0 ? 6.95 : -12.75, v0 - 2.45, 5.8, 4.9);
      c.beginPath(); c.arc(s * 6.95, v0, 1.8, 0, 7); c.stroke();
      c.beginPath(); c.arc(hu, v0, 6.75, s > 0 ? Math.PI - a : -a, s > 0 ? Math.PI + a : a); c.stroke();
      c.beginPath(); for (const dv of [-6, 6]) { c.moveTo(s * 12.75, v0 + dv); c.lineTo(cu, v0 + dv); } c.stroke();
    }
  }
  c.restore();
}
// surface car parks (OSM amenity=parking): asphalt with a concrete curb, never lawn
const LOTS = (data.lots ?? []).map(a => { const r = pts(a); return { r, box: bbox(r) }; }), LOT = '#62666f';

// ---------------------------------------------------------------- curbs
// Central-campus streets and car parks are edged the way the real ones are: a 0.35 m concrete gutter pan inside the
// carriageway, a ~13 cm concrete curb, then lawn or sidewalk straight behind it (no dirt verge). Out past the developed
// core (Junipero Serra, the foothill and farm roads) roads keep their dusty shoulders. The curb is real geometry: the
// outline of the union of curbed carriageways and lots (so it rounds every corner and driveway the way the paint
// does), traced with marching squares in 48 m tiles around the player and broken where a footpath, crosswalk, mall or
// uncurbed road crosses it (the curb ramp).
const inCore = box => Math.hypot((box[0] + box[2]) / 2 - CORE[0], (box[1] + box[3]) / 2 - CORE[1]) < CORE_R[1];
for (const r of ROADS) r.curb = r.cls === 1 && inCore(r.box);
for (const l of LOTS) l.curb = inCore(l.box);
const GUTTER = '#bcb7ac', GUTTER_W = 0.35, CURB_COL = '#d9d3c6';
const CROSSERS = (() => { // everything that may cross a curb line, in a 10 m hash: [ax, az, bx, bz, half width]
  const g = new Map(), K = (i, j) => i * 100003 + j;
  for (const r of ROADS) {
    if (r.curb) continue;
    for (let k = 0; k + 1 < r.p.length; k++) {
      const [ax, az] = r.p[k], [bx, bz] = r.p[k + 1], s = [ax, az, bx, bz, r.w / 2];
      for (let i = Math.floor(Math.min(ax, bx) / 10) - 1; i <= Math.floor(Math.max(ax, bx) / 10) + 1; i++)
        for (let j = Math.floor(Math.min(az, bz) / 10) - 1; j <= Math.floor(Math.max(az, bz) / 10) + 1; j++) { const key = K(i, j); g.has(key) ? g.get(key).push(s) : g.set(key, [s]); }
    }
  }
  // a crossing: within the crosser's half width (+0.6 m of ramp flare) and running across the curb, not along it
  return (x, z, tx, tz) => {
    for (const [ax, az, bx, bz, hw] of g.get(K(Math.floor(x / 10), Math.floor(z / 10))) ?? []) {
      const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz; if (L2 < 1e-6) continue;
      const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
      if (Math.hypot(ax + dx * u - x, az + dz * u - z) < hw + 0.6 && Math.abs(dx * tx + dz * tz) < 0.75 * Math.sqrt(L2)) return true;
    }
    return false;
  };
})();
function curbLayer(heightFn) {
  const T = 48, RES = 0.2, PAD = 2, N = Math.round((T + 2 * PAD) / RES), RAD = 150; // tile (m), raster (m/px), build radius (m)
  const cv = document.createElement('canvas'); cv.width = cv.height = N;
  const c = cv.getContext('2d', { willReadFrequently: true });
  const simplify = (p, tol) => { // Douglas-Peucker
    if (p.length < 3) return p;
    const keep = new Uint8Array(p.length); keep[0] = keep[p.length - 1] = 1;
    const st = [[0, p.length - 1]];
    while (st.length) {
      const [a, b] = st.pop(), [ax, az] = p[a], dx = p[b][0] - ax, dz = p[b][1] - az, L = Math.hypot(dx, dz) || 1e-9;
      let m = -1, md = tol;
      for (let i = a + 1; i < b; i++) { const d = Math.abs((p[i][0] - ax) * dz - (p[i][1] - az) * dx) / L; if (d > md) { md = d; m = i; } }
      if (m > 0) { keep[m] = 1; st.push([a, m], [m, b]); }
    }
    return p.filter((_, i) => keep[i]);
  };
  const build = (ti, tj) => {
    const x0 = ti * T - PAD, z0 = tj * T - PAD;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, N, N);
    c.setTransform(1 / RES, 0, 0, 1 / RES, -x0 / RES, -z0 / RES); c.lineCap = c.lineJoin = 'round';
    CULL = [x0 - 10, z0 - 10, x0 + N * RES + 10, z0 + N * RES + 10];
    c.fillStyle = '#000'; for (const l of LOTS) if (l.curb && inView(l.box)) { trace(c, [l.r]); c.fill(); }
    strokeRoads(c, (k, r) => r.curb, () => '#000');
    CULL = null;
    const A = c.getImageData(0, 0, N, N).data, v = (i, j) => A[(j * N + i) * 4 + 3] / 255;
    // marching squares over pixel centres; edge keys: 2k = edge to the right of pixel k, 2k+1 = edge below it
    const P = new Map(), adj = new Map(), cx = i => x0 + (i + 0.5) * RES, cz = j => z0 + (j + 0.5) * RES;
    const edgePt = (key, i, j) => {
      if (!P.has(key)) {
        const h = !(key & 1), a = v(i, j), b = h ? v(i + 1, j) : v(i, j + 1), t = Math.max(0, Math.min(1, (0.5 - a) / (b - a || 1e-6)));
        P.set(key, h ? [cx(i) + t * RES, cz(j)] : [cx(i), cz(j) + t * RES]);
      }
      return key;
    };
    const seg = (a, b) => { (adj.get(a) ?? adj.set(a, []).get(a)).push(b); (adj.get(b) ?? adj.set(b, []).get(b)).push(a); };
    const lo = Math.round(PAD / RES) - 1, hi = lo + Math.round(T / RES); // cells whose centre lies in this tile
    for (let j = lo; j < hi; j++) for (let i = lo; i < hi; i++) {
      const a = v(i, j), b = v(i + 1, j), d = v(i + 1, j + 1), e = v(i, j + 1);
      const code = (a > 0.5) | (b > 0.5) << 1 | (d > 0.5) << 2 | (e > 0.5) << 3;
      if (code === 0 || code === 15) continue;
      const k = j * N + i, top = () => edgePt(2 * k, i, j), bot = () => edgePt(2 * (k + N), i, j + 1), lef = () => edgePt(2 * k + 1, i, j), rig = () => edgePt(2 * (k + 1) + 1, i + 1, j);
      const mid = (a + b + d + e) / 4 > 0.5;
      switch (code) {
        case 1: case 14: seg(lef(), top()); break;
        case 2: case 13: seg(top(), rig()); break;
        case 3: case 12: seg(lef(), rig()); break;
        case 4: case 11: seg(rig(), bot()); break;
        case 6: case 9: seg(top(), bot()); break;
        case 7: case 8: seg(lef(), bot()); break;
        case 5: if (mid) { seg(top(), rig()); seg(bot(), lef()); } else { seg(lef(), top()); seg(rig(), bot()); } break;
        case 10: if (mid) { seg(lef(), top()); seg(rig(), bot()); } else { seg(top(), rig()); seg(bot(), lef()); } break;
      }
    }
    // chain the segments into polylines (open ones from their ends first, then closed loops)
    const seen = new Set(), chains = [];
    const walk = s => { const out = [s]; seen.add(s); let prev = -1, cur = s;
      for (;;) { const nx = (adj.get(cur) ?? []).find(n => n !== prev && !seen.has(n)); if (nx === undefined) break; out.push(nx); seen.add(nx); prev = cur; cur = nx; }
      if (out.length > 2 && (adj.get(cur) ?? []).includes(s)) out.push(s); return out; };
    for (const [k, n] of adj) if (n.length === 1 && !seen.has(k)) chains.push(walk(k));
    for (const k of adj.keys()) if (!seen.has(k)) chains.push(walk(k));
    // the field rises toward the carriageway: its gradient points from the curb into the road
    const f = (x, z) => { const gx = (x - x0) / RES - 0.5, gz = (z - z0) / RES - 0.5, i = Math.max(0, Math.min(N - 2, gx | 0)), j = Math.max(0, Math.min(N - 2, gz | 0)), u = gx - i, w = gz - j;
      return (v(i, j) * (1 - u) + v(i + 1, j) * u) * (1 - w) + (v(i, j + 1) * (1 - u) + v(i + 1, j + 1) * u) * w; };
    const pos = [], nrm = [];
    // cross-section, from the road outward (offset m, height m): face foot, face top (slight batter), back of the top, back foot
    const SEC = [[0, -0.06], [0.025, 0.13], [0.17, 0.14], [0.34, -0.04]];
    for (const ch of chains) {
      const p = ch.map(k => P.get(k)); if (p.length < 3) continue;
      const tan = i => { const a = p[Math.max(0, i - 2)], b = p[Math.min(p.length - 1, i + 2)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; };
      // runs between crossings
      const runs = []; let run = [];
      for (let i = 0; i < p.length; i++) {
        const [tx, tz] = tan(i);
        if (CROSSERS(p[i][0], p[i][1], tx, tz)) { if (run.length > 1) runs.push(run); run = []; } else run.push(p[i]);
      }
      if (run.length > 1) runs.push(run);
      for (const r0 of runs) {
        const r = simplify(r0, 0.04); if (r.length < 2) continue;
        let sg = 0; // which side is the road (one sign for the whole run)
        for (let i = 0; i + 1 < r.length; i++) { const mx = (r[i][0] + r[i + 1][0]) / 2, mz = (r[i][1] + r[i + 1][1]) / 2, dx = r[i + 1][0] - r[i][0], dz = r[i + 1][1] - r[i][1], l = Math.hypot(dx, dz) || 1;
          sg += f(mx - dz / l * 0.3, mz + dx / l * 0.3) - f(mx + dz / l * 0.3, mz - dx / l * 0.3); }
        const o = sg > 0 ? 1 : -1; // outward normal = o * (dz, -dx)
        const ring = r.map((q, i) => {
          const a = r[Math.max(0, i - 1)], b = r[Math.min(r.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
          const ox = o * dz / l, oz = -o * dx / l, g = heightFn(q[0], q[1]);
          return SEC.map(([d, y]) => [q[0] + ox * d, g + y, q[1] + oz * d, ox, oz]);
        });
        for (let i = 0; i + 1 < ring.length; i++) for (let s = 0; s < 3; s++) {
          const A0 = ring[i][s], A1 = ring[i][s + 1], B0 = ring[i + 1][s], B1 = ring[i + 1][s + 1];
          const n = q => s === 0 ? [-q[3], 0.15, -q[4]] : s === 1 ? [0, 1, 0] : [q[3] * 0.7, 1, q[4] * 0.7];
          for (const q of [A0, B0, B1, A0, B1, A1]) { pos.push(q[0], q[1], q[2]); const m = n(q), l = Math.hypot(...m); nrm.push(m[0] / l, m[1] / l, m[2] / l); }
        }
      }
    }
    return { pos: new Float32Array(pos), nrm: new Float32Array(nrm) };
  };
  const mat = styleMat(CURB_COL, CURB_COL, 0, 1, { side: THREE.DoubleSide }), mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  const tiles = new Map(); let lastI = 1e9, lastJ = 1e9;
  const merge = () => {
    let n = 0; for (const t of tiles.values()) n += t.pos.length;
    const P = new Float32Array(n), Nn = new Float32Array(n); let o = 0;
    for (const t of tiles.values()) { P.set(t.pos, o); Nn.set(t.nrm, o); o += t.pos.length; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Nn, 3));
    g.computeBoundingSphere(); mesh.geometry.dispose(); mesh.geometry = g;
  };
  let want = [];
  // one tile per call while moving (each is ~2 ms of canvas + tracing); everything at once on the first call
  const update = (pos, all = false) => {
    const ci = Math.floor(pos.x / T), cj = Math.floor(pos.z / T);
    if (ci !== lastI || cj !== lastJ) {
      lastI = ci; lastJ = cj; const n = Math.ceil(RAD / T) + 1; want = [];
      for (let i = ci - n; i <= ci + n; i++) for (let j = cj - n; j <= cj + n; j++) {
        const d = Math.hypot((i + 0.5) * T - pos.x, (j + 0.5) * T - pos.z); if (d < RAD + T * 0.7) want.push([d, i, j]);
      }
      want.sort((a, b) => a[0] - b[0]);
      let gone = false; for (const k of [...tiles.keys()]) { const [i, j] = k.split(',').map(Number); if (Math.hypot((i + 0.5) * T - pos.x, (j + 0.5) * T - pos.z) > RAD + T * 1.5) { tiles.delete(k); gone = true; } }
      if (gone) merge();
    }
    let built = false;
    for (const [, i, j] of want) { const k = `${i},${j}`; if (tiles.has(k)) continue; tiles.set(k, build(i, j)); built = true; if (!all) break; }
    if (built) merge();
  };
  return { mesh, update };
}

// Lane markings on car roads are real geometry (thin strips draped on the road), not paint: a 12 cm line cannot live
// in a 12-25 cm texel. Laid out from each road's OSM cross-section (tools/roadwidth.py): kerb to kerb are parking, bike
// lane, the backward lanes, the forward lanes, bike lane, parking. Two-way roads get a double yellow centre line, lanes
// running the same way a dashed white divider, bike lanes a solid white line. Lanes share whatever width is left once
// bike lanes and parking are taken. The shader keeps a line at least a pixel wide (and fades it by as much), so it
// neither aliases nor shimmers at distance, and antialiases its own edges.
const offsetLine = (p, d) => p.map((q, i) => {
  const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
  return [q[0] - dz / l * d, q[1] + dx / l * d];
});
function laneMarkings(heightFn) {
  const CELL = 800, STEP = 5, cells = new Map();
  const cell = (x, z) => { const k = Math.floor(x / CELL) * 100003 + Math.floor(z / CELL); let c = cells.get(k); if (!c) cells.set(k, c = { P: [], N: [], C: [], I: [] }); return c; };
  const quad = (ax, az, bx, bz, hw, col) => { // one strip segment: both ends carry the across direction and half width
    const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz); if (l < 1e-3) return;
    const c = cell((ax + bx) / 2, (az + bz) / 2), i0 = c.P.length / 3, nx = -dz / l, nz = dx / l;
    for (const [x, z] of [[ax, az], [bx, bz]]) { const y = heightFn(x, z) + 0.03; for (const sgn of [-1, 1]) { c.P.push(x, y, z); c.N.push(nx, nz, hw, sgn); c.C.push(col); } }
    c.I.push(i0, i0 + 1, i0 + 2, i0 + 1, i0 + 3, i0 + 2);
  };
  const line = (p, hw, col, dash = null) => { // walk the polyline in STEP pieces (so it follows the ground); dash = [on, off] m
    let s = 0;
    for (let k = 0; k + 1 < p.length; k++) {
      const [ax, az] = p[k], [bx, bz] = p[k + 1], L = Math.hypot(bx - ax, bz - az); if (L < 1e-3) continue;
      for (let t = 0; t < L;) {
        let e = Math.min(L, t + STEP), on = true;
        if (dash) { const ph = (s + t) % (dash[0] + dash[1]); on = ph < dash[0]; e = Math.min(e, t + (on ? dash[0] - ph : dash[0] + dash[1] - ph) + 1e-4); }
        if (on) quad(ax + (bx - ax) * t / L, az + (bz - az) * t / L, ax + (bx - ax) * e / L, az + (bz - az) * e / L, hw, col);
        t = e;
      }
      s += L;
    }
  };
  for (const { w, cls, p, lanes: L } of ROADS) {
    if (cls !== 1 || !L) continue;
    const n = L.back + L.fwd, half = w / 2 - 0.3; // 0.3 m gutter each side
    if (!n) continue;
    let x = -half + (L.pl ? 2.2 : 0) + (L.bl ? 1.7 : 0);
    const lw = (half - (L.pr ? 2.2 : 0) - (L.br ? 1.7 : 0) - x) / n;
    if (lw < 2.4) continue; // squeezed by a mapped sidewalk: paint nothing rather than lanes that don't fit
    if (L.bl) line(offsetLine(p, x), 0.07, 0);
    for (let k = 1; k < n; k++) {
      x += lw;
      if (k === L.back) { line(offsetLine(p, x - 0.13), 0.065, 1); line(offsetLine(p, x + 0.13), 0.065, 1); } // double yellow
      else line(offsetLine(p, x), 0.075, 0, [3, 9]);
    }
    if (L.br) line(offsetLine(p, x + lw), 0.07, 0);
  }
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    uniforms: { ...U },
    vertexShader: /* glsl */`attribute vec4 aAcross; attribute float aKind; varying vec3 vWorld; varying float vSide, vAlpha, vKind;
      void main(){ vec3 wp = position; float d = distance(wp, cameraPosition), hw = max(aAcross.z, d * 0.0007); // never thinner than about a pixel
        wp.xz += aAcross.xy * aAcross.w * hw; wp.y += d * 0.0004; vWorld = wp; vSide = aAcross.w; vKind = aKind;
        vAlpha = aAcross.z / hw * (1.0 - smoothstep(380.0, 520.0, d)); gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0); }`,
    fragmentShader: /* glsl */`${FOG}${SHADOW}
      uniform vec3 uLightDir, uShadeColor, uSunTint; uniform float uShade;
      varying vec3 vWorld; varying float vSide, vAlpha, vKind;
      ${LIGHT}
      ${NOISE}
      void main(){
        float a = vAlpha * (1.0 - smoothstep(1.0 - 1.5 * fwidth(vSide), 1.0, abs(vSide)));
        float wear = vnoise(vWorld.xz * 0.9) * 0.6 + vnoise(vWorld.xz * 3.7 + 4.0) * 0.4; // road paint scuffs thin in soft patches
        a *= mix(0.72, 0.97, smoothstep(0.3, 0.6, wear));
        vec3 col = vKind > 0.5 ? vec3(0.86, 0.64, 0.17) : vec3(0.9, 0.89, 0.84);
        gl_FragColor = vec4(applyFog(light(col, vec3(0.0, 1.0, 0.0), 0.0), vWorld), a);
      }`,
  });
  const group = new THREE.Group(); group.name = 'lane markings';
  for (const c of cells.values()) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(c.P, 3)); g.setAttribute('aAcross', new THREE.Float32BufferAttribute(c.N, 4)); g.setAttribute('aKind', new THREE.Float32BufferAttribute(c.C, 1));
    g.setIndex(c.I); g.computeBoundingSphere(); g.boundingSphere.radius += 2;
    const m = new THREE.Mesh(g, mat); m.renderOrder = 1; group.add(m);
  }
  group.userData.update = pos => { for (const m of group.children) { const b = m.geometry.boundingSphere; m.visible = Math.hypot(b.center.x - pos.x, b.center.z - pos.z) < b.radius + 540; } }; // lines fade out by 520 m
  return group;
}

const GREEN_FORECOURT = [[272.2, 105.8], [276.4, 89.8], [262.2, 86.1], [259.2, 97.4], [253.8, 96], [251.5, 104.9], [254.5, 105.6], [251.5, 120.6], [246.5, 119.1], [244.8, 125.5], [250.5, 127], [247, 140.4], [251.9, 141.8], [250.7, 145.9], [256.6, 147.5], [257.6, 143.3], [262.6, 144.5], [272.8, 106]]; // OSM's paved area between the Green Library wings
function paintGroundInto(c, R) {
  CULL = cullOf(R);
  c.fillStyle = FIELD; c.fillRect(R.x0, R.z0, R.s, R.s);
  fillAreas(c, AREAS.wood, WOODS);
  // planted, watered grounds: central campus is irrigated lawn out to ~35 m around its buildings (the dry
  // gold is the open land beyond: Lake Lag, the Arboretum edges, the foothills)
  c.strokeStyle = LAWN; for (const { b, box } of BLD) if (inView(box) && nearCore(b) && b.k !== 3) { c.lineWidth = apron(b); trace(c, [b.rings[0]]); c.stroke(); }
  fillAreas(c, AREAS.grass, LAWN); fillAreas(c, AREAS.garden, LAWN);
  fillAreas(c, AREAS.pitch, '#5f9a46'); fillAreas(c, AREAS.stadium.filter(a => a.rings !== STADIUM_RINGS), '#c8baa0');
  discs(c, litter(), LITTER);
  fillAreas(c, AREAS.water, '#a9c6c4'); fillAreas(c, [AVERY_AREA], '#d4c9b6'); fillAreas(c, [{ rings: [[[1.5, 2], [25.4, 2], [25.4, 40], [1.5, 40]].map(p => AVERY_XY(...p))], box: AVERY_AREA.box }], '#ece9e0'); // a pond's pale floor (the water over it is water.js); Avery's concrete deck and cream coping
  fillAreas(c, LAKE_BED, '#b3a487'); // dry lake bed: bleached grass over clay
  c.strokeStyle = 'rgba(40,30,20,0.16)'; c.lineWidth = 3.2; for (const { b, box } of BLD) if (inView(box)) { trace(c, [b.rings[0]]); c.stroke(); } // contact AO
  c.fillStyle = '#c2ad86'; for (const { b, box } of BLD) if (inView(box)) { trace(c, b.rings); c.fill('evenodd'); }
  c.fillStyle = SURF[0]; for (const { r, box } of PAVED) if (inView(box)) { trace(c, [r]); c.fill(); }
  for (const { r, col } of STAD_PAINT) if (inView(bbox(r))) { c.fillStyle = col; trace(c, [r]); c.fill(); }
  paintPngGarden(c, R !== GLOBAL);
  if (inView(bbox(SHRIRAM_APRON))) { // Shriram's plaza, the same cream running bond sunken-courts.js lays by the court; the oval garden's mulch
    c.save(); trace(c, [SHRIRAM_APRON]); c.clip(); c.fillStyle = '#ddd4c0'; trace(c, [SHRIRAM_APRON]); c.fill();
    if (R !== GLOBAL) { c.translate(-360, -170); c.transform(0.96771, 0.25207, -0.25207, 0.96771, 0, 0); c.strokeStyle = 'rgba(150,138,116,0.4)'; c.lineWidth = 0.04; c.beginPath();
      for (let v = 46, row = 0; v <= 74; v += 0.8, row++) { c.moveTo(-100, v); c.lineTo(-44, v); for (let u = -100 - (row % 2 ? 0.8 : 0); u <= -44; u += 1.6) { c.moveTo(u, v); c.lineTo(u, v + 0.8); } } c.stroke(); }
    c.restore(); }
  if (inView(bbox(SHRIRAM_OVAL))) { c.fillStyle = '#6b5a45'; trace(c, [SHRIRAM_OVAL]); c.fill(); }
  if (CODA && inView(bbox(CODA_PADS[0]))) { c.fillStyle = '#77614a'; trace(c, [CODA_PADS[0]]); c.fill(); } // mulch, the colour of coda()'s beds, wherever the old ground shows between their vertices
  if (inView(bbox(HP_DIRT))) { // dusty taupe soil under the racks and olives (Commons "Stanford Packard Electrical Engineering"), mottled, with a concrete edge; the rack pads back on top; walks are stroked over it below
    c.save(); trace(c, [HP_DIRT]); c.clip(); c.fillStyle = '#a2937e'; trace(c, [HP_DIRT]); c.fill();
    const [x0, z0, x1, z1] = bbox(HP_DIRT); for (let k = 0; k < 70; k++) { c.fillStyle = k % 2 ? 'rgba(104,88,66,0.08)' : 'rgba(190,178,154,0.08)'; c.beginPath(); c.ellipse(x0 + hashOf(k + 0.21) * (x1 - x0), z0 + hashOf(k + 0.63) * (z1 - z0), 1 + hashOf(k + 0.87) * 3.5, 0.6 + hashOf(k + 0.37) * 1.8, hashOf(k) * 3, 0, 7); c.fill(); }
    c.strokeStyle = '#c4bdae'; c.lineWidth = 0.5; trace(c, [HP_DIRT]); c.stroke(); c.restore();
    c.fillStyle = SURF[0]; for (const r of PAD_RINGS) if (inView(bbox(r))) { trace(c, [r]); c.fill(); } }
  strokeRoads(c, (k, r) => k === 1 && !r.curb, () => SHOULDER, 3.4); // dirt shoulder the grass thins into (uncurbed roads)
  strokeRoads(c, k => k === 1, () => CURB, r => r.curb ? 0.7 : 0.8); // curbed: the concrete under the curb and its back
  c.strokeStyle = CURB; c.lineWidth = 0.7; c.fillStyle = LOT; for (const { r, box } of LOTS) if (inView(box)) { trace(c, [r]); c.stroke(); c.fill(); } // after the roads' shoulders and curbs, which otherwise paint a brown band and a pale stripe across a car park
  strokeRoads(c, k => k === 2, () => PATH_VERGE, 2.0); // worn verge: gravel paths bleed into the grass
  strokeRoads(c, k => k === 0 || k === 3, () => EDGE_LINE, 0.35); // concrete walks: lawn cut to the edge, a thin soil line
  if (inView(bbox(GREEN_FORECOURT))) { c.fillStyle = SURF[0]; trace(c, [GREEN_FORECOURT]); c.fill(); } // ...but no lawn to cut on the Green Library forecourt: the mapped walks crossing it would show as two dark streaks
  for (const k of [2, 0, 4, 3]) strokeRoads(c, cls => cls === k, () => SURF[k]);
  if (R !== GLOBAL && R.s <= 256) { // concrete walks, underfoot only: a faint expansion joint every 3 m
    const jg = c.createRadialGradient(R.x0 + R.s / 2, R.z0 + R.s / 2, 50, R.x0 + R.s / 2, R.z0 + R.s / 2, 100); jg.addColorStop(0, 'rgba(96,88,74,0.3)'); jg.addColorStop(1, 'rgba(96,88,74,0)');
    c.beginPath(); c.lineCap = 'butt'; c.strokeStyle = jg; c.lineWidth = 0.05;
    for (const { w, cls, p, box } of ROADS) { if (cls !== 0 || !inView(box)) continue; let s = 1.5, left = p.reduce((a, q, i) => i ? a + Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0, 0) - 1.5 * w, done = 0; if (left < 3) continue; s = 1.5 * w;
      for (let k = 0; k + 1 < p.length; k++) { const [ax, az] = p[k], [bx, bz] = p[k + 1], L = Math.hypot(bx - ax, bz - az); if (L < 1e-3) continue; const tx = (bx - ax) / L, tz = (bz - az) / L;
        for (; s < L; s += 3) { if (done + s > left) break; const x = ax + tx * s, z = az + tz * s; c.moveTo(x - tz * w / 2, z + tx * w / 2); c.lineTo(x + tz * w / 2, z - tx * w / 2); } s -= L; done += L; } }
    c.stroke(); c.lineCap = 'round'; }
  strokeRoads(c, (k, r) => r.curb, () => GUTTER); // gutter pans, then the asphalt between them
  strokeRoads(c, k => k === 1, () => SURF[1], r => r.curb ? -2 * GUTTER_W : 0);
  paintSternCourts(c);
  paintFloMoPaving(c, R !== GLOBAL);
  if (inView(bbox(HP_PLAZA))) { // Hewlett/Packard plaza: mauve-grey brick pavers (Commons "Stanford University EE Building", "March 2012 18"), joints on the fine tiles only
    c.save(); trace(c, [HP_PLAZA]); c.clip(); c.fillStyle = '#a8968b'; trace(c, [HP_PLAZA]); c.fill();
    if (R !== GLOBAL) { c.transform(0.96771, 0.25207, -0.25207, 0.96771, 0, 0); const [x0, z0, x1, z1] = bbox(HP_PLAZA), S = Math.hypot(x1 - x0, z1 - z0); c.strokeStyle = 'rgba(92,86,76,0.28)'; c.lineWidth = 0.04; c.beginPath();
      const cu = (x0 + x1) / 2 * 0.96771 + (z0 + z1) / 2 * 0.25207, cv = -(x0 + x1) / 2 * 0.25207 + (z0 + z1) / 2 * 0.96771;
      for (let a = -S; a <= S; a += 1.2) { c.moveTo(cu + a, cv - S); c.lineTo(cu + a, cv + S); c.moveTo(cu - S, cv + a); c.lineTo(cu + S, cv + a); } c.stroke(); }
    c.restore();
  }
  paintDinkPlaza(c);
  paintTresidder(c, R !== GLOBAL);
  if (inView(bbox(oval))) paintOvalGarden(c, R !== GLOBAL);
  paintGseCourt(c, R !== GLOBAL);
  paintCantorGround(c, R !== GLOBAL);
  paintAfdcPlaza(c, R !== GLOBAL);
  paintArrillagaGyms(c, R !== GLOBAL);
  paintTraitel(c, R !== GLOBAL);
  paintBookstoreApron(c, R !== GLOBAL);
  if (inView(KMC_BOX)) paintKnightCenter(c, R !== GLOBAL, LAWN);
  if (inView(bbox(SEQ_PLAZA))) { // SEQ paving joints and tree planters
    c.save(); trace(c, [SEQ_PLAZA]); c.clip(); c.strokeStyle = 'rgba(150,142,128,0.35)'; c.lineWidth = 0.06;
    const [ax, az] = SEQ_PLAZA[0], [bx, bz] = SEQ_PLAZA[1], L = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / L, tz = (bz - az) / L;
    for (let k = -120; k <= 120; k += 1.2) for (const [ux, uz] of [[tx, tz], [-tz, tx]]) {
      c.beginPath(); c.moveTo(ax + ux * -200 + uz * k * -1 + 0, az + uz * -200 + ux * k); c.lineTo(ax + ux * 200 - uz * k, az + uz * 200 + ux * k); c.stroke();
    }
    c.restore();
    const pits = SEQ_TREES.map(([x, z, r]) => [x, z, Math.min(r * 0.4, 1.5)]); // tree pits, not the crowns' footprints (one crown is 8 m: a brown blob across the plaza)
    discs(c, pits.map(([x, z, r]) => [x, z, r + 0.18]), '#bdb5a6'); discs(c, pits, '#6b5a45');
  }
  if (inView(bbox(court))) { // Inner Quad
    c.strokeStyle = '#b8aca1'; c.lineWidth = 2 * ARCADE_W; trace(c, [court]); c.stroke(); // arcade walks (outer half), court, planters: flat; groundMat draws the paving
    c.fillStyle = QUAD_PAVE; trace(c, [court]); c.fill();
    discs(c, PLANTERS.map(p => [...p, QUAD_PLANTER_R + QUAD_KERB]), SAND_CURB); discs(c, PLANTERS.map(p => [...p, QUAD_PLANTER_R]), LAWN);
  }
  CULL = null;
}
// Blades root on the terrain, so they poke up through anything low built over it (fountains, flower beds, steps,
// plinths, porches). Low up-facing triangles of the built geometry are collected here, in 64 m cells, and painted out.
const GRASS_CLEAR = 1.15; // m above the ground: blades reach about this high
let NO_GRASS = [];
function collectNoGrass(srcs) {
  const cells = new Map(), C = 64;
  for (const { P } of srcs) for (let i = 0; i + 8 < P.length; i += 9) {
    const ax = P[i], ay = P[i + 1], az = P[i + 2], bx = P[i + 3], by = P[i + 4], bz = P[i + 5], cx = P[i + 6], cy = P[i + 7], cz = P[i + 8];
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, L = Math.hypot(nx, ny, nz);
    if (L < 1e-6 || Math.abs(ny) < 0.6 * L) continue; // walls don't cover anything
    const da = ay - drawnHeightAt(ax, az), db = by - drawnHeightAt(bx, bz), dc = cy - drawnHeightAt(cx, cz);
    if (Math.max(da, db, dc) < -0.02 || Math.min(da, db, dc) > GRASS_CLEAR) continue; // buried, or clear of the blades
    const mx = (ax + bx + cx) / 3, mz = (az + bz + cz) / 3, k = Math.floor(mx / C) * 100003 + Math.floor(mz / C);
    let e = cells.get(k); if (!e) cells.set(k, e = { path: new Path2D(), box: [Infinity, Infinity, -Infinity, -Infinity] });
    e.path.moveTo(ax, az); // one winding throughout, or overlapping triangles would cancel out in the fill
    if (ny > 0) { e.path.lineTo(bx, bz); e.path.lineTo(cx, cz); } else { e.path.lineTo(cx, cz); e.path.lineTo(bx, bz); }
    e.path.closePath();
    const b = e.box; b[0] = Math.min(b[0], ax, bx, cx); b[1] = Math.min(b[1], az, bz, cz); b[2] = Math.max(b[2], ax, bx, cx); b[3] = Math.max(b[3], az, bz, cz);
  }
  for (const e of cells.values()) e.box = [e.box[0] - 1, e.box[1] - 1, e.box[2] + 1, e.box[3] + 1];
  NO_GRASS = [...cells.values()];
}
function stampNoGrass(p) {
  p.save(); p.fillStyle = p.strokeStyle = '#000'; p.lineWidth = 0.5; p.lineJoin = 'round'; // the margin: blades lean
  for (const { path, box } of NO_GRASS) if (inView(box)) { p.fill(path); p.stroke(path); }
  p.restore();
}
// Turf presence (white = grass may grow), painted at half the mask's resolution: the upscale is the soft ramp.
function paintPresenceInto(p, R) {
  CULL = cullOf(R);
  p.fillStyle = '#fff'; p.fillRect(R.x0, R.z0, R.s, R.s);
  for (const k of ['water', 'pitch', 'stadium']) fillAreas(p, AREAS[k], '#000');
  for (const [x, z, r0] of litter()) { const r = r0 * 0.85; if (inView([x - r, z - r, x + r, z + r])) p.drawImage(litterSprite(), x - r, z - r, 2 * r, 2 * r); } // soft: the grass thins out toward the trunk, no hard-edged brown disc
  p.fillStyle = '#000'; p.strokeStyle = '#000'; p.lineWidth = 2;
  for (const { b, box } of BLD) if (inView(box)) { trace(p, b.rings); p.fill('evenodd'); p.stroke(); }
  trace(p, [court]); p.fill();
  discs(p, PLANTERS.map(q => [...q, 8.7]), '#fff');
  p.fillStyle = '#000'; for (const { r, box } of [...PAVED, ...LOTS]) if (inView(box)) { trace(p, [r]); p.fill(); }
  p.globalCompositeOperation = 'darken'; // verges: the turf thins out over a couple of metres beside uncurbed roads and dirt paths (never lifts a black)
  for (const [extra, v] of [[2.0, '#c4c4c4'], [1.0, '#888888']]) strokeRoads(p, (k, r) => k === 1 && !r.curb, () => v, extra);
  for (const [extra, v] of [[1.6, '#c4c4c4'], [0.8, '#8c8c8c']]) strokeRoads(p, k => k === 2, () => v, extra);
  p.globalCompositeOperation = 'source-over';
  strokeRoads(p, () => true, () => '#000', r => r.curb ? 0.75 : r.cls === 1 || r.cls === 2 ? 0.3 : 0.1); // curbed: lawn starts behind the curb
  p.lineWidth = 0.75; for (const { r, box, curb } of LOTS) if (curb && inView(box)) { trace(p, [r]); p.stroke(); }
  stampNoGrass(p);
  CULL = null;
}
// Surface class, in the blue channel: ground 0, paved 0.5, asphalt 1. Mirrors what paintGroundInto lays down.
function paintClassInto(k, R) {
  CULL = cullOf(R);
  k.fillStyle = '#000'; k.fillRect(R.x0, R.z0, R.s, R.s);
  k.fillStyle = CLS_PAVED; for (const { r, box } of PAVED) if (inView(box)) { trace(k, [r]); k.fill(); }
  strokeRoads(k, c => c === 1, () => CLS_PAVED, r => r.curb ? 0.7 : 0.24); // the curb and its back; uncurbed: a worn margin
  k.strokeStyle = CLS_PAVED; k.lineWidth = 0.7; for (const { r, box } of LOTS) if (inView(box)) { trace(k, [r]); k.stroke(); }
  strokeRoads(k, c => c !== 1, () => CLS_PAVED);
  if (inView(bbox(GREEN_FORECOURT))) { k.fillStyle = CLS_PAVED; trace(k, [GREEN_FORECOURT]); k.fill(); }
  strokeRoads(k, c => c === 1, () => CLS_ASPHALT, r => r.curb ? -2 * GUTTER_W : -0.1);
  k.fillStyle = CLS_ASPHALT; for (const { r, box } of LOTS) if (inView(box)) { trace(k, [r]); k.fill(); }
  k.fillStyle = CLS_PAVED; for (const { r, box } of PAVED_OVER) if (inView(box)) { trace(k, [r]); k.fill(); } // paving painted over the roads
  if (inView(bbox(court))) { k.strokeStyle = k.fillStyle = CLS_PAVED; k.lineWidth = 2 * ARCADE_W; trace(k, [court]); k.stroke(); k.fill(); discs(k, PLANTERS.map(q => [...q, 8.7]), '#000'); }
  CULL = null;
}
function paintLushInto(l, R) { // irrigated (white) vs dry (black)
  l.fillStyle = '#000'; l.fillRect(R.x0, R.z0, R.s, R.s);
  l.strokeStyle = '#fff'; for (const { b, box } of BLD) if (inView(box) && nearCore(b) && b.k !== 3) { l.lineWidth = apron(b); trace(l, [b.rings[0]]); l.stroke(); }
  for (const k of ['grass', 'garden']) fillAreas(l, AREAS[k], '#fff');
  discs(l, PLANTERS.map(q => [...q, 8.7]), '#fff');
  l.fillStyle = '#fff'; for (const r of KMC_LUSH) { trace(l, [r]); l.fill(); }
}
const litterSprite = (() => { let cv = null; return () => { if (cv) return cv; cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d'), f = g.createRadialGradient(32, 32, 0, 32, 32, 32); f.addColorStop(0, '#000'); f.addColorStop(0.4, '#000'); f.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = f; g.fillRect(0, 0, 64, 64); return cv; }; })();
function splitLitter() { // a tree whose litter would touch watered lawn stands in the grass instead
  const N = 1024, [, c] = canvas(N); paintLushInto(c, GLOBAL);
  const d = c.getImageData(0, 0, N, N).data, lush = (x, z) => { const i = Math.floor((x - GX0) / GS * N), j = Math.floor((z - GZ0) / GS * N); return i >= 0 && j >= 0 && i < N && j < N && d[(j * N + i) * 4] > 128; };
  DRY_LITTER = LITTER_DISCS.filter(([x, z, r]) => !lush(x, z) && !lush(x + r, z) && !lush(x - r, z) && !lush(x, z + r) && !lush(x, z - r));
}
// presence (a half-resolution canvas) -> the class canvas' red channel; lush (coarser still) -> its green
const tintCanvas = (c, col) => { c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'multiply'; c.fillStyle = col; c.fillRect(0, 0, c.canvas.width, c.canvas.height); c.restore(); };
const addChannel = (k, src, R) => { k.save(); k.globalCompositeOperation = 'lighter'; k.imageSmoothingEnabled = true; k.imageSmoothingQuality = 'high'; k.drawImage(src.canvas, R.x0, R.z0, R.s, R.s); k.restore(); };

// The whole campus is painted once at 0.63 m/px; a 256 m window around the player is repainted at 12.5 cm/px as you
// travel for the fine paving patterns underfoot, and a 1 km window at 25 cm/px carries paint and mask out to the
// middle distance. The 1 km window is repainted in strips over several frames (a whole 4096 px canvas in one frame is
// a visible hitch) and swapped in at once.
// Phones (SMALL): every painted layer at half the size in each direction. Four 4096 px canvases and their textures are
// ~600 MB between them, more than a phone browser gives one page (iOS Safari reloads it: "a problem repeatedly occurred").
const SMALL = isMobile(), PAINT_N = SMALL ? 2048 : 4096, HARD_N = SMALL ? 1024 : 2048;
const GMASK_N = PAINT_N, LOCAL_N = SMALL ? 1024 : 2048, MID_N = PAINT_N, MID_MN = PAINT_N, MID_STRIPS = 4; // texture sizes (px)
function groundPaint() {
  splitLitter();
  const [gc, g] = canvas(PAINT_N); paintGroundInto(g, GLOBAL);
  const gTex = new THREE.CanvasTexture(gc); gTex.colorSpace = THREE.SRGBColorSpace; gTex.flipY = false; gTex.anisotropy = 8;
  const MN = GMASK_N, [mkc, mk] = canvas(MN), [, mp] = canvas(MN / 2), LUN = 512, [, ml] = canvas(LUN); // 5 m/px: the lawn-to-dry gradient
  paintLushInto(ml, GLOBAL);
  const lBuf = ml.getImageData(0, 0, LUN, LUN).data; tintCanvas(ml, '#0f0');
  const mTex = new THREE.CanvasTexture(mkc); mTex.flipY = false; mTex.magFilter = THREE.LinearFilter; mTex.minFilter = THREE.LinearMipmapLinearFilter; mTex.generateMipmaps = true; // mips: no far shimmer
  const packGlobal = () => { paintClassInto(mk, GLOBAL); addChannel(mk, mp, GLOBAL); addChannel(mk, ml, GLOBAL); mTex.needsUpdate = true; };
  paintPresenceInto(mp, GLOBAL); tintCanvas(mp, '#f00'); packGlobal();
  // hard surfaces (buildings, roads, paving, water) for placing shrubs: 1.3 m/px is plenty
  const HN = HARD_N, [, hc] = canvas(HN); hc.fillStyle = '#fff'; hc.fillRect(GX0, GZ0, GS, GS); hc.fillStyle = hc.strokeStyle = '#000'; hc.lineWidth = 1.5;
  fillAreas(hc, AREAS.water, '#000'); fillAreas(hc, AREAS.pitch, '#000');
  for (const { b } of BLD) { trace(hc, b.rings); hc.fill('evenodd'); hc.stroke(); }
  hc.fillStyle = '#000'; for (const { r } of [...PAVED, ...LOTS]) { trace(hc, [r]); hc.fill(); }
  strokeRoads(hc, () => true, () => '#000', 1.5);
  const hBuf = hc.getImageData(0, 0, HN, HN).data;
  const px = (x, z, N) => { const i = Math.floor((x - GX0) / GS * N), j = Math.floor((z - GZ0) / GS * N); return i < 0 || j < 0 || i >= N || j >= N ? -1 : j * N + i; };
  const soft = (x, z) => { const k = px(x, z, HN); return k < 0 || hBuf[k * 4] > 128; };
  const lushAt = (x, z) => { const k = px(x, z, LUN); return k < 0 ? 0 : lBuf[k * 4] / 255; };

  const LS = 256, LN = LOCAL_N, rectL = new V3(1e6, 1e6, LS);
  const [lgc, lg] = canvas(LN);
  const lgTex = new THREE.CanvasTexture(lgc); lgTex.colorSpace = THREE.SRGBColorSpace; lgTex.flipY = false; lgTex.anisotropy = 8;
  const MS = 1024, rectM = new V3(1e6, 1e6, MS);
  const [mgc, mg] = canvas(MID_N), [mmc, mmk] = canvas(MID_MN), [, mmp] = canvas(MID_MN / 2);
  const mgTex = new THREE.CanvasTexture(mgc); mgTex.colorSpace = THREE.SRGBColorSpace; mgTex.flipY = false; mgTex.anisotropy = 8;
  const mmTex = new THREE.CanvasTexture(mmc); mmTex.flipY = false; mmTex.anisotropy = 8; mmTex.minFilter = THREE.LinearMipmapLinearFilter;
  let mx = 1e9, mz = 1e9, midJob = null;
  const strip = (c, N, R, i, paint, n = MID_STRIPS) => { // paint one horizontal strip of a window: clipped, and culled to it
    const S = { x0: R.x0, z0: R.z0 + R.s * i / n, s: R.s, h: R.s / n };
    frameCanvas(c, N, R); c.save(); c.beginPath(); c.rect(S.x0, S.z0, S.s, S.h); c.clip(); paint(c, S); c.restore();
  };
  const T = stanfordPaintTimes;
  const midStep = () => { // colour strips, then mask strips, then the upload, each in its own frame
    const R = midJob, i = R.step++, t0 = performance.now();
    if (i < MID_STRIPS) strip(mg, MID_N, R, i, paintGroundInto);
    else if (i < 2 * MID_STRIPS) { strip(mmk, MID_MN, R, i - MID_STRIPS, paintClassInto); strip(mmp, MID_MN / 2, R, i - MID_STRIPS, paintPresenceInto); }
    else if (i === 2 * MID_STRIPS) { tintCanvas(mmp, '#f00'); frameCanvas(mmk, MID_MN, R); addChannel(mmk, mmp, R); mgTex.needsUpdate = true; }
    else { mmTex.needsUpdate = true; rectM.set(R.x0, R.z0, MS); midJob = null; }
    T.mid = Math.max(T.mid, performance.now() - t0);
  };
  let cx = 1e9, cz = 1e9, localJob = null;
  const localStep = () => { // the local window: two strips, two frames
    const R = localJob, i = R.step++, t0 = performance.now();
    strip(lg, LN, R, i, paintGroundInto, 2);
    if (i === 1) { lgTex.needsUpdate = true; rectL.set(R.x0, R.z0, LS); localJob = null; }
    T.local = Math.max(T.local, performance.now() - t0);
  };
  const update = pos => { // one paint step a frame at most; the first call paints everything
    if (localJob) return localStep();
    if (midJob) return midStep();
    if (Math.hypot(pos.x - cx, pos.z - cz) >= 56) {
      cx = Math.round(pos.x / 32) * 32; cz = Math.round(pos.z / 32) * 32; localJob = { x0: cx - LS / 2, z0: cz - LS / 2, s: LS, step: 0 };
      if (rectL.x > 1e5) while (localJob) localStep(); else return;
    }
    if (Math.hypot(pos.x - mx, pos.z - mz) > 200) { mx = Math.round(pos.x / 64) * 64; mz = Math.round(pos.z / 64) * 64; midJob = { x0: mx - MS / 2, z0: mz - MS / 2, s: MS, step: 0 }; if (rectM.x > 1e5) while (midJob) midStep(); }
  };
  // the campus mask is painted before the landmarks exist; the windows repaint later, so only this one needs redoing
  const noGrass = srcs => { collectNoGrass(srcs); stampNoGrass(mp); packGlobal(); };
  return { gTex, mTex, lgTex, rectL, mgTex, mmTex, rectM, update, soft, lushAt, noGrass };
}
const stanfordPaintTimes = { mid: 0, local: 0 }; // worst repaint step (ms), for profiling: stanford.paintTimes

// ---------------------------------------------------------------- materials
const PAINT_VS = /* glsl */`
attribute vec3 aCol; attribute vec4 aWall; attribute vec2 aSpan;
varying vec3 vWorld, vN, vCol; varying vec4 vWall; varying vec2 vSpan;
void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz; vN = normalize(mat3(modelMatrix) * normal);
  vCol = aCol; vWall = aWall; vSpan = aSpan; gl_Position = projectionMatrix * viewMatrix * wp; }`;
const LIGHT = /* glsl */`${TOON}
vec3 light(vec3 col, vec3 n, float open){
  return toonShade(col, n, dot(n, uLightDir), shadowAtN(vWorld, n) * (1.0 - open), uShade);
}`;
// Buildings: everything is vertex data, one material for the whole campus. Each wall vertex carries its
// facade "grammar" (window type/size/rhythm, floor height, ground-floor treatment, trim and glass colours),
// so a fragment shader draws windows, frames, arcades and storefronts with no textures and no extra geometry.
const FACADE_VS = /* glsl */`
attribute vec3 aCol, aTrim, aGlass; attribute vec4 aWall, aWin, aWin2; attribute vec2 aGround;
varying vec3 vWorld, vN, vCol, vTrim, vGlass; varying vec4 vWall, vWin, vWin2; varying vec2 vGround;
void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz; vN = normalize(mat3(modelMatrix) * normal);
  vCol = aCol; vTrim = aTrim; vGlass = aGlass; vWall = aWall; vWin = aWin; vWin2 = aWin2; vGround = aGround;
  gl_Position = projectionMatrix * viewMatrix * wp; }`;
function buildingMat() {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { ...U },
    vertexShader: FACADE_VS,
    fragmentShader: /* glsl */`${FOG}${SHADOW}
    uniform vec3 uLightDir, uShadeColor, uSunTint, uSkyMid; uniform float uShade, uNight;
    varying vec3 vWorld, vN, vCol, vTrim, vGlass; varying vec4 vWall, vWin, vWin2; varying vec2 vGround;
    ${LIGHT}${HEDGE_GLSL}
    float box(vec2 p, vec2 h){ vec2 q = step(abs(p), h); return q.x * q.y; }
    #ifdef DETAIL_FADE
    uniform vec2 uDetailFar; // far-lod.js: the small parts' meshes dither out with distance
    float detailBayer(vec2 p){ ivec2 q = ivec2(mod(p, 4.0)); int b[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5); return (float(b[q.x + q.y * 4]) + 0.5) / 16.0; }
    #endif
    void main(){
      #ifdef DETAIL_FADE
      if (smoothstep(uDetailFar.x, uDetailFar.y, distance(vWorld, cameraPosition)) > detailBayer(gl_FragCoord.xy)) discard;
      #endif
      vec3 col = vCol, n = normalize(vN), em = vec3(0.0); float open = 0.0, drop = 0.0;
      float type = vWin.x, gmode = vGround.x, gfl = floor(vGround.y * 0.1 + 0.001), corn = vGround.y - gfl * 10.0; // gfl (facadeOf): 1 not stone, 2 flat roof, 3 both
      // Sandstone walls (keyed on the buff hue, so plaster, concrete, timber and planting stay plain): ashlar in
      // staggered courses, a flat tone per block and a crisp joint line, faded out before it can shimmer.
      float stone = step(abs(n.y), 0.35) * step(0.3, col.r) * smoothstep(1.45, 1.7, col.r / max(col.b, 0.01)) * step(col.r * 0.58, col.g) * step(col.g, col.r) * step(abs(gfl - 2.0), 0.5 + 1.5 * step(gfl, 0.5));
      if (stone > 0.0) {
        vec2 hn = normalize(n.xz + 1e-5); float su = dot(vWorld.xz, vec2(-hn.y, hn.x)), cy = vWorld.y / 0.42, row = floor(cy);
        float bu = su / 1.2 + 0.5 * mod(row, 2.0) + fract(row * 0.37) * 0.3, fwv = fwidth(vWorld.y), fwu = fwidth(su);
        float kd = (1.0 - smoothstep(0.035, 0.11, max(fwv, fwu))) * (1.0 - smoothstep(40.0, 115.0, distance(vWorld, cameraPosition))) * stone, flatF = step(fwidth(n.x) + fwidth(n.z), 0.01);
        float bh = fract(sin(dot(vec2(floor(bu), row), vec2(12.9898, 78.233))) * 43758.5453);
        float dy = (0.5 - abs(fract(cy) - 0.5)) * 0.42, dx = (0.5 - abs(fract(bu) - 0.5)) * 1.2;
        float joint = max(1.0 - smoothstep(0.011, 0.011 + fwv, dy), flatF * (1.0 - smoothstep(0.011, 0.011 + fwu, dx)));
        float lip = (1.0 - smoothstep(0.03, 0.05 + fwv, (1.0 - fract(cy)) * 0.42)) * (1.0 - joint); // the block's top arris catches light
        col *= mix(1.0, (0.975 + 0.05 * bh * flatF + 0.035 * step(0.86, bh) * flatF) * (1.0 - 0.15 * joint) * (1.0 + 0.045 * lip), kd);
      }
      if (type > 0.5 || gmode > 0.5) {
        float u = vWall.x, v = vWall.y, top = vWall.z, span = vWall.w;
        float ww = vWin.y, wh = vWin.z, sp = vWin.w, sill = vWin2.x, fh = vWin2.y, aspan = vWin2.z, spring = vWin2.w;
        float detail = 1.0 - smoothstep(0.25, 1.0, max(fwidth(u), fwidth(v)));
        float inSpan = step(0.0, u) * step(u, span);
        float cx = (fract(u / sp) - 0.5) * sp;
        float first = gmode > 0.5 && gmode < 3.5 ? fh : 0.0;            // ground floor drawn by its own rule
        if (gmode > 0.5 && gmode < 1.5) first = max(fh, spring + aspan * 0.5 + 0.7);
        float fl = floor(max(v, 0.0) / fh), fy = v - fl * fh;
        float glass = 0.0, frameM = 0.0, recess = 0.0, arch = 0.0;
        float wu = dot(vWorld.xz, vec2(-n.z, n.x)), uDir = dFdx(u) * dFdx(wu) + dFdy(u) * dFdy(wu) < 0.0 ? -1.0 : 1.0; // which way u runs on this face (courtyard rings run backwards)
        float sunU = dot(uLightDir.xz, vec2(-n.z, n.x)) * uDir, sgnU = sunU < 0.0 ? -1.0 : 1.0, revW = 0.05 + 0.16 * min(abs(sunU) * 1.5, 1.0); // the jamb on the sun's side shades the glass beside it
        if (v > first + 0.2 && v > 0.6 && v < top - corn - 0.35) {
          if (type < 1.5 || (type > 4.5 && type < 5.5)) {                 // punched (or gridded) windows
            vec2 p = vec2(cx, fy - sill - wh * 0.5);
            float i = box(p, vec2(ww * 0.5, wh * 0.5)), o = box(p, vec2(ww * 0.5 + 0.1, wh * 0.5 + 0.1));
            if (type > 4.5) i *= (1.0 - box(p, vec2(0.04, wh))) * (1.0 - box(p, vec2(ww, 0.04)));
            float lit = i * step(ww * 0.5 - 0.07, -p.x * sgnU) * step(type, 1.5);
            float sl = box(p + vec2(0.0, wh * 0.5 + 0.17), vec2(ww * 0.5 + 0.2, 0.07));
            glass = i * (1.0 - lit) * inSpan; frameM = max(o - i + lit, sl) * inSpan; recess = i * max(step(wh * 0.5 - 0.22, p.y), step(ww * 0.5 - revW, p.x * sgnU));
            drop = box(p + vec2(0.0, wh * 0.5 + 0.31), vec2(ww * 0.5 + 0.2, 0.07)) * inSpan;
          } else if (type < 2.5) {                                        // round-arched windows
            float r = ww * 0.5, yb = fy - sill, yc = wh - r;
            float i = max(box(vec2(cx, yb - yc * 0.5), vec2(r, yc * 0.5)), step(length(vec2(cx, yb - yc)), r) * step(yc, yb));
            float o = max(box(vec2(cx, yb - yc * 0.5), vec2(r + 0.12, yc * 0.5 + 0.12)), step(length(vec2(cx, yb - yc)), r + 0.12) * step(yc, yb));
            float sl = box(vec2(cx, yb + 0.17), vec2(r + 0.22, 0.07));
            glass = i * inSpan; frameM = max(o - i, sl) * inSpan; recess = i * max(step(yc + r * 0.35, yb), step(r - revW, cx * sgnU));
            drop = box(vec2(cx, yb + 0.31), vec2(r + 0.22, 0.07)) * inSpan;
          } else if (type < 3.5) {                                        // ribbon windows, mullion at each bay
            float yb = fy - sill, i = step(0.0, yb) * step(yb, wh) * inSpan;
            frameM = max(step(abs(cx), 0.06), step(abs(yb - wh), 0.08) + step(abs(yb), 0.08)) * i;
            glass = i - frameM; recess = i * step(wh - 0.25, yb);
          } else if (type < 4.5) {                                        // curtain wall: glass with slab + mullion lines
            float slab = step(fy, 0.5), mull = max(step(abs(cx), 0.05), step(abs(fract(u / (sp * 0.5)) - 0.5) * sp * 0.5, 0.025));
            glass = (1.0 - slab) * (1.0 - mull); frameM = (1.0 - glass) * 0.7;
          } else {                                                        // slits
            vec2 p = vec2(cx, fy - sill - wh * 0.5); glass = box(p, vec2(ww * 0.22, wh * 0.5)) * inSpan;
          }
        }
        if (gmode > 0.5 && gmode < 1.5 && aspan > 0.0) {                  // Romanesque arcade on piers
          float ax = (fract(u / aspan) - 0.5) * aspan, hw = aspan * 0.5 - 0.6;
          arch = step(abs(ax), hw) * step(v, spring + sqrt(max(hw * hw - ax * ax, 0.0))) * step(-1.0, v);
          float hr = hw + 0.4, ring = step(abs(ax), hr) * step(v, spring + sqrt(max(hr * hr - ax * ax, 0.0))) * step(spring, v);
          frameM = max(frameM, (ring - arch * step(spring, v)) * 0.55);
        } else if (gmode > 1.5 && gmode < 3.5) {                          // storefront / full-height glass
          float g = step(0.3, v) * step(v, first - 0.45) * inSpan;
          float m = step(abs(cx), gmode < 2.5 ? 0.1 : 0.05);
          glass = max(glass, g * (1.0 - m)); frameM = max(frameM, g * m);
        }
        float avg = type > 3.5 && type < 4.5 ? 0.75 : 0.2;
        glass = mix(avg * step(0.8, v) * step(v, top - corn), glass, detail);
        arch = mix(gmode > 0.5 && gmode < 1.5 ? 0.45 * step(v, spring + 1.0) : 0.0, arch, detail);
        frameM *= detail; recess *= detail; drop *= detail * (1.0 - frameM);
        if (uNight > 0.0) { // night: a seeded subset of windows lights up, one by one through dusk; shops and arcades glow
          float wid = floor(u / sp) + fl * 37.0 + dot(vCol, vec3(113.0, 271.0, 397.0)) * 7.0 + floor(atan(n.z, n.x) * 2.0 + 4.0) * 11.0;
          float r = fract(sin(wid * 12.9898) * 43758.5453), r2 = fract(r * 91.7);
          float shop = gmode > 1.5 && gmode < 3.5 && v < first ? 1.0 : 0.0;
          float on = step(r, uNight * mix(0.42, 0.8, shop));
          vec3 wc = mix(vec3(1.0, 0.6, 0.25), vec3(1.0, 0.85, 0.58), r2);
          wc = mix(wc, vec3(0.72, 0.84, 1.0), step(0.94, r2));      // the odd cool screen-lit room
          em = wc * glass * mix(0.4 * uNight, on, detail) * 0.72 * smoothstep(0.0, 0.3, uNight);
          em += vec3(1.0, 0.58, 0.26) * arch * 0.13 * uNight * smoothstep(-0.5, spring + 1.0, v);
        }
        if (uGold > 0.0 && glass > 0.0) em += vec3(1.0, 0.64, 0.28) * glass * uGold * 0.9 * pow(max(dot(n, uLightDir), 0.0), 2.0) * shadowAt(vWorld + n * 0.12); // windows catching the low sun
        vec3 gl = mix(vGlass, uSkyMid, 0.18 + 0.3 * clamp(fy / max(fh, 1.0), 0.0, 1.0));
        float fres = 1.0 - abs(dot(normalize(cameraPosition - vWorld), n)); fres *= fres * fres;
        float streak = step(abs(fract((cx + fy * 0.7) * 0.37 + floor(u / sp) * 0.31) - 0.5), 0.085) * detail;   // a painted diagonal glint of sky
        gl = (mix(gl, uSkyMid * 1.1, 0.5 * fres) + uSkyMid * 0.09 * streak) * (1.0 - 0.4 * recess);
        col = mix(col, vTrim, frameM) * (1.0 - 0.2 * drop);
        col = mix(col, gl, glass);
        col = mix(col, mix(uShadeColor * 0.5, vCol * uFill * 0.42, uShadeModel), arch); // deep arcade shadow
        open = max(glass * 0.5, arch * 0.92);
      }
      if (abs(n.y) < 0.5) {
        col *= mix(0.8, 1.0, smoothstep(-0.2, 1.3, vWall.y)); // contact darkening at wall bases (fake AO)
        if (vWall.z > 0.01) { // walls that know their height: shade gathering under the eave, a lift toward the top, warm light off the ground low down
          float up = clamp(vWall.y / vWall.z, 0.0, 1.0);
          col *= mix(gfl > 1.5 ? 1.0 : 0.84, 1.0, smoothstep(0.0, 1.0, vWall.z - vWall.y)) * (0.97 + 0.06 * up);
          col *= 1.0 + vec3(0.075, 0.045, 0.0) * (1.0 - smoothstep(0.4, 3.4, vWall.y)) * step(0.6, vWall.y + 0.6);
        }
      }
      if (n.y > 0.25 && n.y < 0.985 && col.r > col.g * 1.3) { // clay barrel-tile roofs: ridges run downslope, courses along the contour
        vec2 dn = normalize(n.xz + 1e-5), across = vec2(-dn.y, dn.x);
        float tu = dot(vWorld.xz, across) / 0.24, tv = vWorld.y / 0.11;
        float k = 1.0 - smoothstep(0.35, 0.9, max(fwidth(tu), fwidth(tv)));
        float barrel = 0.5 + 0.5 * cos(tu * 6.2831853), course = smoothstep(0.82, 1.0, fract(tv));
        float th = fract(sin(dot(floor(vec2(tu, tv)), vec2(12.9898, 78.233))) * 43758.5453);            // each tile its own firing
        float k4 = (1.0 - smoothstep(0.35, 0.9, fwidth(tv) * 0.25)) * (1.0 - k);                          // further off: every fourth course still reads
        col *= mix(0.97, (0.84 + 0.2 * barrel - 0.1 * course) * (0.94 + 0.12 * th + 0.07 * step(0.9, th)), k) * (1.0 - 0.07 * k4 * smoothstep(0.7, 1.0, fract(tv * 0.25)));
      }
      if (type < 0.5 && gmode < 0.5) col = hedgeLook(col, n, vWorld); // clipped hedges (vegetation section)
      gl_FragColor = vec4(applyFogE(light(col, n, open), em, vWorld), 1.0);
    }`,
  });
}
// Grass blade colours, shared by the blades and the ground beneath them so gaps never show "floor".
const LUSH = FOLIAGE.grass.lush, DRY = FOLIAGE.grass.dry; // shared by the grass blades and the ground paint under them
// GLSL: blend weight of the high-res local window (fades out over its outer 8%).
const LOCAL_W = /* glsl */`float localW(vec2 u){ vec2 e = min(u, 1.0 - u); return smoothstep(0.0, 0.08, min(e.x, e.y)); }`;
// GLSL: smooth reconstruction of the painted ground up close. Plain bilinear turns each texel into a visible
// facet once it covers 20+ px (saw-tooth path and lawn edges); a cubic B-spline (4 taps, for the thresholded
// masks: smooth curved borders that stay crisp) and Catmull-Rom (9 taps, for colour: keeps it sharp) do not.
const CUBIC = /* glsl */`
vec4 cubicW(float v){ vec4 n = vec4(1.0, 2.0, 3.0, 4.0) - v, s = n * n * n; float x = s.x, y = s.y - 4.0 * s.x, z = s.z - 4.0 * s.y + 6.0 * s.x; return vec4(x, y, z, 6.0 - x - y - z) / 6.0; }
vec4 texBspline(sampler2D t, vec2 uv, float N){
  uv = uv * N - 0.5; vec2 f = fract(uv); uv -= f;
  vec4 xc = cubicW(f.x), yc = cubicW(f.y), c = uv.xxyy + vec2(-0.5, 1.5).xyxy, s = vec4(xc.xz + xc.yw, yc.xz + yc.yw);
  vec4 o = (c + vec4(xc.yw, yc.yw) / s) / N; float sx = s.x / (s.x + s.y), sy = s.z / (s.z + s.w);
  return mix(mix(texture2D(t, o.yw), texture2D(t, o.xw), sx), mix(texture2D(t, o.yz), texture2D(t, o.xz), sx), sy); }
vec4 texCatrom(sampler2D t, vec2 uv, float N){
  vec2 sp = uv * N, tp = floor(sp - 0.5) + 0.5, f = sp - tp;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2, a = (tp - 1.0) / N, b = (tp + w2 / w12) / N, d = (tp + 2.0) / N;
  vec4 r = (texture2D(t, vec2(a.x, a.y)) * w0.x + texture2D(t, vec2(b.x, a.y)) * w12.x + texture2D(t, vec2(d.x, a.y)) * w3.x) * w0.y
         + (texture2D(t, vec2(a.x, b.y)) * w0.x + texture2D(t, vec2(b.x, b.y)) * w12.x + texture2D(t, vec2(d.x, b.y)) * w3.x) * w12.y
         + (texture2D(t, vec2(a.x, d.y)) * w0.x + texture2D(t, vec2(b.x, d.y)) * w12.x + texture2D(t, vec2(d.x, d.y)) * w3.x) * w3.y;
  return clamp(r, 0.0, 1.0); }`;
function groundMat(gp, turfFar) {
  const C = hex => ({ value: new THREE.Color(hex) }), G = FOLIAGE.grass;
  return new THREE.ShaderMaterial({
    uniforms: { ...U, uGround: { value: gp.gTex }, uMaskTex: { value: gp.mTex }, uGroundL: { value: gp.lgTex }, uRectL: { value: gp.rectL },
      uGroundM: { value: gp.mgTex }, uMaskM: { value: gp.mmTex }, uRectM: { value: gp.rectM },
      uRect: { value: new THREE.Vector3(GX0, GZ0, GS) }, uField: C(FIELD), uAsphalt: C(ASPHALT),
      uQuad: { value: new THREE.Vector4(courtC[0], courtC[1], Math.cos(AXIS), Math.sin(AXIS)) }, uQuadHalf: { value: new THREE.Vector2(courtLen / 2, courtWid / 2) },
      uQuadPl: { value: Array.from({ length: 8 }, (_, i) => new THREE.Vector2(...(PLANTERS[i] ?? [1e6, 1e6]))) },
      uQuadCol: { value: [QUAD_PAVE, QUAD_BAND, QUAD_TILES[0], QUAD_TILES[1], SAND_CURB].map(h => new THREE.Color(h)) }, uTurfFar: turfFar, uGustK: { value: new THREE.Vector2(G.shared.gust, G.shared.sheen) },
      uLushA: C(LUSH[0]), uLushB: C(LUSH[1]), uLushS: C(LUSH[2]), uDryA: C(DRY[0]), uDryB: C(DRY[1]), uDryS: C(DRY[2]) },
    vertexShader: /* glsl */`varying vec3 vWorld, vN;
      void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz; vN = normal; gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: /* glsl */`${FOG}${SHADOW}
    uniform vec3 uLightDir, uShadeColor, uSunTint, uField, uAsphalt, uLushA, uLushB, uLushS, uDryA, uDryB, uDryS; uniform float uShade, uTime;
    uniform vec4 uQuad; uniform vec2 uQuadHalf, uQuadPl[8]; uniform vec3 uQuadCol[5];
    uniform sampler2D uGround, uMaskTex, uGroundL, uGroundM, uMaskM; uniform vec3 uRect, uRectL, uRectM, uTurfFar; uniform vec2 uWind, uGustK;
    varying vec3 vWorld, vN;
    ${LIGHT}
    ${LOCAL_W}
    ${CUBIC}
    ${NOISE}
    void main(){
      vec2 p = vWorld.xz, uv = (p - uRect.xy) / uRect.z;
      bool inside = all(greaterThan(uv, vec2(0.0))) && all(lessThan(uv, vec2(1.0)));
      float cd = distance(vWorld, cameraPosition);
      // paint: the campus texture, the 1 km window over it, the sharp local window over that (B-spline where texels
      // get big on screen: no texel stairs). mask: campus (lush in G), the 1 km window's presence and class over it.
      vec3 col = inside ? texture2D(uGround, uv).rgb : uField;
      vec4 mg = inside ? texture2D(uMaskTex, uv) : vec4(1.0, 0.0, 0.0, 1.0);
      vec2 mk = mg.rb;
      vec2 um = (p - uRectM.xy) / uRectM.z, ul = (p - uRectL.xy) / uRectL.z; float wm = localW(um), wl = localW(ul);
      if (wm > 0.0) {
        mk = mix(mk, (cd < 140.0 ? texBspline(uMaskM, um, ${MID_MN}.0) : texture2D(uMaskM, um)).rb, wm);
        if (wl < 1.0) col = mix(col, cd < 200.0 ? texBspline(uGroundM, um, ${MID_N}.0).rgb : texture2D(uGroundM, um).rgb, wm);
      }
      if (wl > 0.0) col = mix(col, cd < 70.0 ? texBspline(uGroundL, ul, ${LOCAL_N}.0).rgb : texture2D(uGroundL, ul).rgb, wl);
      // Decomposed granite (the Rodin garden, keyed on its paint colour): crisp fine aggregate with scattered darker pebbles.
      float dg = smoothstep(0.035, 0.015, distance(col, vec3(0.623, 0.597, 0.527)));
      if (dg > 0.0 && cd < 70.0) {
        float fade = 1.0 - smoothstep(25.0, 70.0, cd), peb = smoothstep(0.66, 0.74, vnoise(p * 19.0 + 5.0)) * smoothstep(0.42, 0.58, vnoise(p * 61.0));
        col *= 1.0 + dg * fade * ((vnoise(p * 37.0) - 0.5) * 0.26 + (vnoise(p * 83.0 + 2.3) - 0.5) * 0.2 - 0.24 * peb);
      }
      // The Inner Quad, drawn from its rectangle (u along the long arcades, v toward the church): rose-beige pavers in
      // running bond, a pale stone edge and a pale disc before the church, kerbed planted circles, diagonal arcade tiles.
      vec2 qd = p - uQuad.xy, qu = vec2(dot(qd, uQuad.zw), dot(qd, vec2(-uQuad.w, uQuad.z)));
      float qe = max(abs(qu.x) - uQuadHalf.x, abs(qu.y) - uQuadHalf.y); // m outside the court's edge
      if (qe < ${ARCADE_W.toFixed(1)}) {
        float aa = max(fwidth(qe), 1e-3);
        vec2 t = vec2(qu.x + qu.y, qu.x - qu.y) * ${(0.70711 / QUAD_TILE_M).toFixed(4)}, tw = max(fwidth(t), 1e-4), tf = abs(fract(t * 0.5) - 0.5) * 2.0 - 0.5;
        vec2 sq = clamp(tf / tw, -0.5, 0.5); float tfade = 1.0 - smoothstep(0.3, 0.8, max(tw.x, tw.y));
        vec3 tile = mix(uQuadCol[2], uQuadCol[3], mix(0.5, 0.5 - 2.0 * sq.x * sq.y, tfade));
        vec2 b = qu / vec2(0.4, 0.2), bw = fwidth(b); b.x += 0.5 * mod(floor(b.y), 2.0);
        vec2 bf = fract(b), jd = min(bf, 1.0 - bf) * vec2(0.4, 0.2); float jw = max(bw.x * 0.4, bw.y * 0.2), pfade = 1.0 - smoothstep(0.2, 0.55, max(bw.x, bw.y));
        float joint = 1.0 - smoothstep(0.003, 0.006 + jw, min(jd.x, jd.y));
        vec3 pv = uQuadCol[0] * (1.0 + pfade * ((nhash(floor(b)) - 0.5) * 0.1 - 0.2 * joint));
        float edge = smoothstep(-1.5 - aa, -1.5 + aa, qe), dd = length(qu - vec2(0.0, uQuadHalf.y - ${QUAD_DISC[0].toFixed(1)})) - ${QUAD_DISC[1].toFixed(1)};
        pv = mix(pv, uQuadCol[1] * (1.0 - 0.07 * pfade * joint), max(edge, 1.0 - smoothstep(-aa, aa, dd)));
        pv *= 1.0 - 0.1 * (smoothstep(-1.5 - 0.06 - aa, -1.5 - aa, qe) * (1.0 - edge) + smoothstep(0.06 + aa, aa, dd) * step(0.0, dd)); // a dark joint line round the pale stone
        float pd = 1e6; for (int i = 0; i < 8; i++) pd = min(pd, distance(p, uQuadPl[i]));
        pd -= ${(QUAD_PLANTER_R + QUAD_KERB).toFixed(2)}; pv = mix(pv, uQuadCol[4], 1.0 - smoothstep(-aa, aa, pd)); pv *= 1.0 - 0.14 * smoothstep(0.1 + aa, aa, pd) * step(0.0, pd); // kerbs, and their contact line
        col = mix(mix(pv, tile, smoothstep(-aa, aa, qe)), col, smoothstep(${(ARCADE_W - 0.3).toFixed(1)}, ${ARCADE_W.toFixed(1)}, qe));
      }
      float p120 = vnoise(p / 120.0), p45 = vnoise(p / 45.0 + 7.0), p12 = vnoise(p / 12.0 + 3.0);
      col *= mix(vec3(1.04, 1.0, 0.9), vec3(0.94, 1.0, 1.04), p120 * 0.7 + p45 * 0.3);   // paint: warm/cool tint drift
      col *= 0.92 + 0.1 * p45 + 0.06 * p12;                                              // and value blotches
      // Surface class, thresholded with a pixel of antialiasing: these edges are vector-crisp however close you stand.
      float aw = clamp(fwidth(mk.y) * 0.8, 0.003, 0.2);
      float paved = smoothstep(0.25 - aw, 0.25 + aw, mk.y), asph = smoothstep(0.75 - aw, 0.75 + aw, mk.y);
      // Turf, in the grass dabs' own colours (nature.js).
      vec2 wd = normalize(uWind), mow;
      float detail = 1.0 - smoothstep(70.0, 180.0, cd);
      // (Per pixel this shader is the frame's largest cost, and most of it is turf noise: each term below is skipped where its
      // weight is exactly 0, so the picture is the same to the bit. TURF_REF: the plain version, for checking that.)
      #ifdef TURF_REF
      float lush = lushWarpRef(p, mg.g, detail * smoothstep(0.72, 0.97, mk.x)), te = turfCover(p, mk.x, lush) * (1.0 - paved), bn = turfBareN(p);
      #else
      float lush = 0.0, te = 0.0, bn = 0.0;
      if (paved < 1.0) { lush = lushWarp(p, mg.g, detail * smoothstep(0.72, 0.97, mk.x)); if (lush < 1.0) bn = turfBareN(p); te = turfCoverB(p, mk.x, lush, bn) * (1.0 - paved); }
      #endif
      // paved walks: calm, with a faintly darker edge. Bare dirt patches: a darker rim inside their outline, a few pebbles.
      col *= 1.0 - 0.09 * paved * smoothstep(0.47, 0.3, mk.y);
      if (lush < 1.0 && paved < 1.0) { float peb = smoothstep(0.8, 0.84, vnoise(p * 6.3 + 1.0)) * smoothstep(60.0, 20.0, cd);
        col *= 1.0 - smoothstep(0.66, 0.68, bn) * (1.0 - lush) * (0.14 * smoothstep(0.72, 0.68, bn) + 0.16 * peb); }
      if (te > 0.0) {
        // one paint with the dabs (nature.js grass): the half-tone mix in its patch and clump tint, lighter inside a gust
        float near = 1.0 - smoothstep(22.0, 55.0, cd); vec3 clump = near > 0.0 ? turfClump(p) : vec3(0.5), tint = turfTint(p, lush, clump, near > 0.0 ? near * turfClumpK(length(gClumpTo)) : 0.0, mow);
        vec3 turf = turfColor(mix(uDryB, uLushB, lush), mix(uDryS, uLushS, lush), tint, gustAt(p, wd, uTime * uGustK.x), uGustK.y);
        if (near > 0.0) turf = mix(turf, mix(uDryA, uLushA, lush) * tint, mix(0.6, 0.4, lush) * near * turfHeart(lush, mow, clump)); // the shaded heart of a tuft, between its dabs
        #ifdef TURF_REF
        turf *= 1.0 + mix(0.1, 0.04, lush) * (1.0 - smoothstep(30.0, 85.0, cd)) * (1.0 - 0.5 * mow.x) * turfBrush(p, wd); // brushed along the wind
        turf *= 1.0 - 0.16 * turfRim(p, lush) - 0.22 * lush * smoothstep(0.04, 0.22, mk.y); // darker toward a dirt patch; lawn: a trimmed, darker edge a few cm wide
        #else
        if (cd < 85.0) turf *= 1.0 + mix(0.1, 0.04, lush) * (1.0 - smoothstep(30.0, 85.0, cd)) * (1.0 - 0.5 * mow.x) * turfBrush(p, wd); // brushed along the wind
        turf *= 1.0 - 0.16 * (lush < 1.0 ? smoothstep(0.6, 0.66, bn) * (1.0 - lush) : 0.0) - 0.22 * lush * smoothstep(0.04, 0.22, mk.y); // (turfRim) darker toward a dirt patch; lawn: a trimmed, darker edge a few cm wide
        #endif
        col = mix(col, turf, te);
      }
      // Asphalt is a material, not paint: one calm grey with broad soft wear and a paler, worn margin along its edge.
      if (asph > 0.0) {
        float wear = vnoise(p * 0.055 + 11.0) * 0.55 + vnoise(p * 0.21 + 4.0) * 0.45;
        vec3 ac = uAsphalt * (0.93 + 0.14 * wear) * (1.0 + 0.1 * smoothstep(1.0, 0.8, mk.y));
        col = mix(col, ac, asph);
      }
      // steep ground (a cut beside a sunken road, a terrace edge): a concrete retaining wall in courses, not a
      // grass slope with paths smeared down it
      float wall = smoothstep(0.86, 0.72, abs(normalize(cross(dFdx(vWorld), dFdy(vWorld))).y)); // the facet's own slope (vertex normals are smoothed)
      if (wall > 0.0) {
        float course = smoothstep(0.0, 0.04, abs(fract(vWorld.y / 0.6) - 0.5) - 0.44);
        col = mix(col, vec3(0.42, 0.39, 0.33) * (0.92 + 0.1 * vnoise(p * 2.5 + vWorld.y)) * (1.0 - 0.22 * course), wall);
      }
      gl_FragColor = vec4(applyFog(light(col, normalize(vN), 0.0), vWorld), 1.0);
    }`,
  });
}

// ---------------------------------------------------------------- building geometry
// Walls are one quad per footprint edge; plinths and cornices are thin offset bands so they catch light;
// roofs come from the baked straight-skeleton meshes (or an eave slab / parapet). Everything is batched
// into 250 m chunks (one draw call each) so they frustum-cull and camera raycasts stay cheap.
const CH = 250, chunks = new Map();
const ATTRS = { P: 3, N: 3, C: 3, T: 3, Q: 3, W: 4, F: 4, G: 4, D: 2 };
const chunk = (x, z) => {
  const k = `${Math.floor(x / CH)},${Math.floor(z / CH)}`;
  if (!chunks.has(k)) chunks.set(k, Object.fromEntries(Object.keys(ATTRS).map(a => [a, []])));
  return chunks.get(k);
};
const col3 = hex => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const PLAIN = { trim: [0, 0, 0], glass: [0, 0, 0], F: [0, 0, 0, 1], G: [0, 3.9, 0, 0], D: [0, 0] };
function tri(ch, verts, n, col, wall = [0, 0, 0, 0], fx = PLAIN) {
  for (const [v, w] of verts) {
    ch.P.push(...v); ch.N.push(...n); ch.C.push(...col); ch.T.push(...fx.trim); ch.Q.push(...fx.glass);
    ch.W.push(w?.[0] ?? wall[0], w?.[1] ?? wall[1], wall[2], wall[3]); ch.F.push(...fx.F); ch.G.push(...fx.G); ch.D.push(...fx.D);
  }
}
function offsetRing(r, d, sign) { // miter offset of a CCW ring, away from the solid
  return r.map((p, i) => {
    const a = r[(i - 1 + r.length) % r.length], b = r[(i + 1) % r.length];
    const e1 = [p[0] - a[0], p[1] - a[1]], e2 = [b[0] - p[0], b[1] - p[1]];
    const l1 = Math.hypot(...e1) || 1, l2 = Math.hypot(...e2) || 1;
    const n1 = [sign * e1[1] / l1, -sign * e1[0] / l1], n2 = [sign * e2[1] / l2, -sign * e2[0] / l2];
    let m = [n1[0] + n2[0], n1[1] + n2[1]]; const ml = Math.hypot(...m) || 1; m = [m[0] / ml, m[1] / ml];
    const k = d / Math.max(0.4, m[0] * n1[0] + m[1] * n1[1]);
    return [p[0] + m[0] * k, p[1] + m[1] * k];
  });
}
// fx: facade attributes from a style (or PLAIN). Window bays are centred on each wall edge.
function walls(ch, r, sign, y0, y1, ground, col, fx = PLAIN) {
  const sp = fx.F[3] || 1;
  for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 0.05) continue;
    const n = [sign * (b[1] - a[1]) / L, 0, -sign * (b[0] - a[0]) / L];
    const count = Math.max(0, Math.floor((L - 1.0) / sp)), o = (L - count * sp) / 2;
    const v0 = y0 - ground, v1 = y1 - ground;
    const A0 = [[a[0], y0, a[1]], [-o, v0]], B0 = [[b[0], y0, b[1]], [L - o, v0]], B1 = [[b[0], y1, b[1]], [L - o, v1]], A1 = [[a[0], y1, a[1]], [-o, v1]];
    const e = count >= 1 || fx === PLAIN ? fx : { ...fx, F: [0, 0, 0, sp], D: [fx.D[0] === 1 ? 0 : fx.D[0], fx.D[1]] };
    tri(ch, [A0, B0, B1, A0, B1, A1], n, col, [0, 0, v1, count * sp], e);
  }
}
function cap(ch, rings, y, col) {
  const contour = rings[0].map(p => new V2(p[0], p[1])), holes = rings.slice(1).map(r => r.map(p => new V2(p[0], p[1])));
  const all = [contour, ...holes].flat();
  for (const f of THREE.ShapeUtils.triangulateShape(contour, holes)) tri(ch, f.map(i => [[all[i].x, y, all[i].y]]), [0, 1, 0], col);
}

// Overlapping pieces (OSM building parts, landmark massing over a footprint, neighbours sharing a party wall, a
// landmark's own layered parts) put faces on the same plane or a few cm apart, and those z-fight into flickering
// patches of the other face's colour and windows; from a few hundred metres the 24-bit depth buffer can't tell
// faces under ~5 cm apart. So overlapping same-facing faces closer than D end up D apart: the one behind (on the
// same plane: the earlier-built one) steps back, past wherever the faces over it end up; over a `fixed` face the
// face in front steps out instead. Faces back to back in two-sided sources both step out, to D apart. Facing is
// the stored normal where there is one (roof and cap winding is not consistent). Sources: { P, N } flat world-space
// triangle lists; `L` + `inv` (inverse of the mesh's linear transform) when P is a world copy of local positions L.
// Returns the sources it moved. `log` (an array) receives every step taken: source, triangle, the triangle whose
// normal it moved along (-1: its own), signed distance.
function separateCoplanar(srcs, D = 0.08, log = null) {
  const W = 0.09, tris = [], buckets = new Map(), keys = new Set(); // keys: plane buckets holding a movable face
  const STEP = 1024, KEY = (kn, kd, cz) => (kn * 262144 + kd + 131072) * STEP + cz + 512; // numeric: kd + 1 is key + STEP
  const order = srcs.map((s, c) => c).sort((a, b) => !!srcs[a].fixed - !!srcs[b].fixed); // movable first
  order.forEach(c => { const { P, N, fixed } = srcs[c];
    for (let o = 0; o < P.length; o += 9) {
      const ux = P[o + 3] - P[o], uy = P[o + 4] - P[o + 1], uz = P[o + 5] - P[o + 2], vx = P[o + 6] - P[o], vy = P[o + 7] - P[o + 1], vz = P[o + 8] - P[o + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const a = Math.hypot(nx, ny, nz);
      if (a < 0.002) continue; // (arch and trim pieces run small)
      if (P[o] > -70.5 && P[o] < -50 && P[o + 2] > -663 && P[o + 2] < -642) continue; // Serra's Sequence: its near-coplanar neighbouring plates were being pushed apart into slits; nothing else stands on that slab
      if (P[o] > -56 && P[o] < -48.8 && P[o + 2] > -564.6 && P[o + 2] < -560.4) continue; // Rodin's Gates and their wall: hundreds of overlapping relief faces in one colour, which it would scatter into spikes
      nx /= a; ny /= a; nz /= a;
      const flip = nx < -1e-4 || (nx < 1e-4 && (ny < -1e-4 || (ny < 1e-4 && nz < 0)));
      if (flip) { nx = -nx; ny = -ny; nz = -nz; } // unsigned plane
      const pd = nx * P[o] + ny * P[o + 1] + nz * P[o + 2], z0 = Math.min(P[o + 2], P[o + 5], P[o + 8]), z1 = Math.max(P[o + 2], P[o + 5], P[o + 8]);
      // bucket: normal, plane offset, and the 32 m z-strips it spans (one bucket per height across the map is slow)
      const c0 = Math.floor(z0 / 32), c1 = Math.floor(z1 / 32); if (c1 - c0 > 64) continue; // a sliver spanning the map
      const k0 = KEY((Math.round(nx * 40) + 40) * 6561 + (Math.round(ny * 40) + 40) * 81 + Math.round(nz * 40) + 40, Math.floor(pd / W), c0);
      if (fixed) { // only where a movable face could meet it
        let near = false;
        for (let k = k0; k <= k0 + c1 - c0 && !near; k++) near = keys.has(k - STEP) || keys.has(k) || keys.has(k + STEP);
        if (!near) continue;
      }
      // in-plane 2D corners: drop the dominant axis
      const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz), i0 = ax >= ay && ax >= az ? 1 : 0, i1 = ax >= ay && ax >= az ? 2 : ay >= az ? 2 : 1;
      const t = { c, o, nx, ny, nz, pd, s: N ? Math.sign(N[o] * nx + N[o + 1] * ny + N[o + 2] * nz) || 1 : flip ? -1 : 1, out: 0, fwd: 0,
        q: [P[o + i0], P[o + i1], P[o + 3 + i0], P[o + 3 + i1], P[o + 6 + i0], P[o + 6 + i1]],
        x0: Math.min(P[o], P[o + 3], P[o + 6]), x1: Math.max(P[o], P[o + 3], P[o + 6]), y0: Math.min(P[o + 1], P[o + 4], P[o + 7]),
        y1: Math.max(P[o + 1], P[o + 4], P[o + 7]), z0, z1 };
      tris.push(t);
      for (let k = k0; k <= k0 + c1 - c0; k++) { if (!fixed) keys.add(k); (buckets.get(k) ?? buckets.set(k, []).get(k)).push(t); }
    }
  });
  // a run of consecutive coplanar triangles (a wall quad, a roof cap) is one face: it never covers itself, and it
  // moves as one, or its seams open into lines
  const same = (p, q) => p.c === q.c && q.o === p.o + 9 && p.s === q.s && Math.abs(p.pd - q.pd) < 0.005 && p.nx * q.nx + p.ny * q.ny + p.nz * q.nz > 0.9999;
  const runs = [];
  tris.forEach((t, i) => { if (!i || !same(tris[i - 1], t)) runs.push([]); t.run = runs.length; runs.at(-1).push(t); });
  const apart = (A, B) => { // separating axis on A's edges: overlap thinner than 5 cm counts as apart
    for (let e = 0; e < 6; e += 2) {
      const f = (e + 2) % 6, ex = A[f] - A[e], ey = A[f + 1] - A[e + 1], l = Math.hypot(ex, ey) || 1, nx = -ey / l, ny = ex / l;
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for (let v = 0; v < 6; v += 2) { const pa = A[v] * nx + A[v + 1] * ny, pb = B[v] * nx + B[v + 1] * ny; a0 = Math.min(a0, pa); a1 = Math.max(a1, pa); b0 = Math.min(b0, pb); b1 = Math.max(b1, pb); }
      if (a1 <= b0 + 0.05 || b1 <= a0 + 0.05) return true;
    }
    return false;
  };
  const overlap = (p, q) => { // in-plane bounding boxes overlap by more than a sliver, then the triangles themselves
    const ox = Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0), oy = Math.min(p.y1, q.y1) - Math.max(p.y0, q.y0), oz = Math.min(p.z1, q.z1) - Math.max(p.z0, q.z0);
    const ax = Math.abs(p.nx), ay = Math.abs(p.ny), az = Math.abs(p.nz);
    const box = ax >= ay && ax >= az ? oy > 0.05 && oz > 0.05 : ay >= az ? ox > 0.05 && oz > 0.05 : ox > 0.05 && oy > 0.05;
    return box && !apart(p.q, q.q) && !apart(q.q, p.q);
  };
  // Landmark meshes (`rigid`) are closed one-sided shells: a face of one moved on its own opens a slit you can see
  // the sky through. So they move by whole connected pieces (triangles welded by shared corners), never by face.
  for (const src of srcs) if (src.rigid && !src.comp) {
    const P = src.P, n = P.length / 9, par = new Int32Array(n).map((_, i) => i), at = new Map();
    const find = i => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
    for (let t = 0; t < n; t++) for (let v = 0; v < 9; v += 3) {
      const k = `${Math.round(P[t * 9 + v] * 500)},${Math.round(P[t * 9 + v + 1] * 500)},${Math.round(P[t * 9 + v + 2] * 500)}`, u = at.get(k);
      if (u === undefined) at.set(k, t); else { const a = find(u), b = find(t); if (a !== b) par[a] = b; }
    }
    src.comp = new Int32Array(n); src.area = new Float64Array(n);
    for (let t = 0, o = 0; t < n; t++, o += 9) {
      const r = src.comp[t] = find(t), ux = P[o + 3] - P[o], uy = P[o + 4] - P[o + 1], uz = P[o + 5] - P[o + 2], vx = P[o + 6] - P[o], vy = P[o + 7] - P[o + 1], vz = P[o + 8] - P[o + 2];
      src.area[r] += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
    }
  }
  const shifts = new Map(); // "source:piece" -> the largest step asked of it (along a face's facing)
  const shift = (t, k) => { const id = `${t.c}:${srcs[t.c].comp[t.o / 9]}`, e = shifts.get(id); if (!e || Math.abs(k) > Math.abs(e.k)) shifts.set(id, { t, k }); };
  const under = new Map(); // run -> [run in front of it, how far it must step back to be D behind that one's plane, ...]
  const later = (p, q) => p.c < q.c || (p.c === q.c && p.o < q.o); // q was built after p
  for (const [k, L] of buckets) { // pairs within a bucket and with the next plane-offset bucket (sweep along x)
    const cz = k % STEP - 512, next = buckets.get(k + STEP) ?? [], inNext = new Set(next);
    const all = L.concat(next).sort((p, q) => p.x0 - q.x0);
    for (let i = 0; i < all.length; i++) {
      const p = all[i];
      for (let m = i + 1; m < all.length && all[m].x0 <= p.x1; m++) {
        const q = all[m], fp = srcs[p.c].fixed, fq = srcs[q.c].fixed;
        if ((inNext.has(p) && inNext.has(q)) || p.run === q.run || (fp && fq)) continue; // next bucket's pair, one face, or two fixed
        if (Math.max(Math.floor(p.z0 / 32), Math.floor(q.z0 / 32)) !== cz) continue; // counted in the strip both first share
        if (Math.abs(p.pd - q.pd) >= D - 0.003 || p.nx * q.nx + p.ny * q.ny + p.nz * q.nz < 0.999 || !overlap(p, q)) continue;
        if (p.s !== q.s) { // back to back: only two-sided faces show each other's back; both step out to D apart
          if (srcs[p.c].double && srcs[q.c].double && !srcs[p.c].rigid && !srcs[q.c].rigid) { const g = p.s * (p.pd - q.pd); p.out = Math.max(p.out, (D - g) / 2); q.out = Math.max(q.out, (D - g) / 2); } // g < 0: they face into each other
          continue;
        }
        const g = p.s * (q.pd - p.pd); // how far q stands in front of p
        const [back, front] = fp ? [p, q] : fq ? [q, p] : Math.abs(g) < 0.005 ? (later(p, q) ? [p, q] : [q, p]) : g > 0 ? [p, q] : [q, p];
        const need = D - back.s * (front.pd - back.pd), sb = srcs[back.c], sf = srcs[front.c];
        if (sb.rigid && sf.rigid && !sb.fixed && !sf.fixed) { // two landmark pieces: the smaller one moves, whole
          if (back.c === front.c && sb.comp[back.o / 9] === sf.comp[front.o / 9]) continue; // one piece overlapping itself
          if (sb.area[sb.comp[back.o / 9]] <= sf.area[sf.comp[front.o / 9]]) shift(back, -need); else shift(front, need);
        } else if (sb.fixed || sb.rigid) { // the one behind is a landmark piece (or can't move): the one in front steps out
          if (!sf.rigid) front.fwd = Math.max(front.fwd, need); else if (!sf.fixed) shift(front, need); else if (!sb.fixed) shift(back, -need);
        } else (under.get(back.run) ?? under.set(back.run, []).get(back.run)).push(front.run, need);
      }
    }
  }
  // A run steps back far enough to sit D behind where each face over it ends up (which may itself step back, so a
  // stack of three coplanar faces becomes three layers, not two that land on the same plane again)
  const backBy = new Map();
  const stepBack = r => {
    if (backBy.has(r)) return backBy.get(r);
    backBy.set(r, 0); // a cycle (faces covering each other) stops here
    const e = under.get(r); let k = 0;
    if (e) for (let i = 0; i < e.length; i += 2) k = Math.max(k, e[i + 1] + stepBack(e[i]));
    k = Math.min(k, 4 * D); backBy.set(r, k); return k;
  };
  const moved = new Set();
  for (const run of runs) {
    const r = run[0].run, k = under.has(r) ? -stepBack(r) : Math.max(...run.map(t => Math.max(t.out, t.fwd))); // metres along the face's facing
    if (k) for (const t of run) {
      const src = srcs[t.c]; if (src.fixed) continue;
      const P = src.P, s = t.s * k, mx = t.nx * s, my = t.ny * s, mz = t.nz * s;
      for (let v = 0; v < 9; v += 3) { P[t.o + v] += mx; P[t.o + v + 1] += my; P[t.o + v + 2] += mz; }
      if (src.L) { // the same step in the mesh's own frame
        const e = src.inv, lx = e[0] * mx + e[3] * my + e[6] * mz, ly = e[1] * mx + e[4] * my + e[7] * mz, lz = e[2] * mx + e[5] * my + e[8] * mz;
        for (let v = 0; v < 9; v += 3) { src.L[t.o + v] += lx; src.L[t.o + v + 1] += ly; src.L[t.o + v + 2] += lz; }
      }
      if (log) log.push(t.c, t.o / 9, -1, s);
      moved.add(src);
    }
  }
  for (const { t, k } of shifts.values()) {
    const src = srcs[t.c], P = src.P, piece = src.comp[t.o / 9], s = t.s * k, mx = t.nx * s, my = t.ny * s, mz = t.nz * s;
    const e = src.inv, lx = e && e[0] * mx + e[3] * my + e[6] * mz, ly = e && e[1] * mx + e[4] * my + e[7] * mz, lz = e && e[2] * mx + e[5] * my + e[8] * mz;
    for (let i = 0; i < src.comp.length; i++) if (src.comp[i] === piece) { for (let v = i * 9; v < i * 9 + 9; v += 3) {
      P[v] += mx; P[v + 1] += my; P[v + 2] += mz;
      if (src.L) { src.L[v] += lx; src.L[v + 1] += ly; src.L[v + 2] += lz; }
    } if (log) log.push(t.c, i, t.o / 9, s); }
    moved.add(src);
  }
  return moved;
}
// separateCoplanar is seconds of work with one answer for a given set of faces, so tools/bake_boot.mjs records the
// answer (data/pack/boot.tpk.gz): the steps it took, as runs of triangles sharing a step, under a hash of everything
// it read. Same hash at load: the steps are replayed (the same float adds in the same order, so the same bits).
// Anything else (a landmark edited since, another engine's maths): it runs as before and says the bake is stale.
function coplanarSig(srcs) {
  let h1 = 0x811c9dc5 | 0, h2 = 0x1b873593 | 0;
  const word = w => { h1 = Math.imul(h1 ^ w, 0x01000193); h2 = Math.imul(h2 + w | 0, 0x85ebca6b) ^ (h2 >>> 13); };
  const arr = a => { const f = a instanceof Float32Array ? a : new Float32Array(a), u = new Uint32Array(f.buffer, f.byteOffset, f.length); word(u.length);
    let x = h1, y = h2; for (let i = 0; i < u.length; i++) { const w = u[i]; x = Math.imul(x ^ w, 0x01000193); y = Math.imul(y + w | 0, 0x85ebca6b) ^ (y >>> 13); } h1 = x; h2 = y; }; // (word(), in locals: 12 M words)
  word(srcs.length);
  for (const s of srcs) { word((s.fixed ? 1 : 0) | (s.rigid ? 2 : 0) | (s.double ? 4 : 0) | (s.N ? 8 : 0) | (s.L ? 16 : 0)); arr(s.P); if (s.N) arr(s.N); if (s.inv) arr(s.inv); }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0') + '-2';
}
function coplanarRuns(log, passEnds) { // [source, triangle, normal's triangle, distance, ...] -> runs of consecutive triangles of a source taking the same step
  const src = [], tri = [], len = [], ref = [], dist = [], passes = [];
  for (let i = 0, pass = 0; i < log.length; i += 4) {
    while (i >= passEnds[pass]) { passes.push(src.length); pass++; }
    const k = src.length - 1;
    if (k >= (passes.at(-1) ?? 0) && src[k] === log[i] && tri[k] + len[k] === log[i + 1] && ref[k] === log[i + 2] && dist[k] === log[i + 3]) len[k]++;
    else { src.push(log[i]); tri.push(log[i + 1]); len.push(1); ref.push(log[i + 2]); dist.push(log[i + 3]); }
  }
  return { src: new Int32Array(src), tri: new Int32Array(tri), len: new Int32Array(len), ref: new Int32Array(ref), dist: new Float64Array(dist) };
}
function replayCoplanar(srcs, { src, tri, len, ref, dist }) {
  const moved = new Set(), n = [0, 0, 0];
  const normal = (P, o) => { // the unsigned plane normal, exactly as separateCoplanar takes it
    const ux = P[o + 3] - P[o], uy = P[o + 4] - P[o + 1], uz = P[o + 5] - P[o + 2], vx = P[o + 6] - P[o], vy = P[o + 7] - P[o + 1], vz = P[o + 8] - P[o + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const a = Math.hypot(nx, ny, nz);
    nx /= a; ny /= a; nz /= a;
    if (nx < -1e-4 || (nx < 1e-4 && (ny < -1e-4 || (ny < 1e-4 && nz < 0)))) { nx = -nx; ny = -ny; nz = -nz; }
    n[0] = nx; n[1] = ny; n[2] = nz;
  };
  let pc = -1, pr = -1, pd = 0; // the last piece's source, normal triangle and distance: its later runs take the same step
  for (let k = 0; k < src.length; k++) {
    const s = srcs[src[k]], P = s.P, e = s.inv, d = dist[k], own = ref[k] < 0;
    if (!own && !(src[k] === pc && ref[k] === pr && d === pd)) { normal(P, ref[k] * 9); pc = src[k]; pr = ref[k]; pd = d; }
    for (let v = tri[k] * 9, v1 = v + len[k] * 9; v < v1; v += 9) {
      if (own) normal(P, v);
      const mx = n[0] * d, my = n[1] * d, mz = n[2] * d;
      for (let q = v; q < v + 9; q += 3) { P[q] += mx; P[q + 1] += my; P[q + 2] += mz; }
      if (s.L) {
        const lx = e[0] * mx + e[3] * my + e[6] * mz, ly = e[1] * mx + e[4] * my + e[7] * mz, lz = e[2] * mx + e[5] * my + e[8] * mz;
        for (let q = v; q < v + 9; q += 3) { s.L[q] += lx; s.L[q + 1] += ly; s.L[q + 2] += lz; }
      }
    }
    if (own) pc = -1;
    moved.add(s);
  }
  return moved;
}

// Where two roofs meet over a wall (party walls, abutting wings, a cornice under a neighbour's eave), the wall top
// stood a few cm above both roof surfaces and showed as a pale line along the valley. A wall quad (as walls() emits
// them) with roof on both sides is cut down, column by column, to just under the higher of the two. A wall that
// rises well above both (a tower, a taller wing, a parapet with its own cap) has its own roof there and keeps it.
// `roofs`: extra world-space triangle lists (landmark meshes) that count as roof but are not cut.
function tuckWallTops(chs, roofs = []) {
  const G = 5, grid = new Map(), cell = (i, j) => (i + 32768) * 65536 + j + 32768;
  for (const P of [...chs.map(ch => ch.P), ...roofs]) {
    for (let o = 0; o < P.length; o += 9) {
      const ux = P[o + 3] - P[o], uy = P[o + 4] - P[o + 1], uz = P[o + 5] - P[o + 2], vx = P[o + 6] - P[o], vy = P[o + 7] - P[o + 1], vz = P[o + 8] - P[o + 2];
      const ny = uz * vx - ux * vz, a = Math.hypot(uy * vz - uz * vy, ny, ux * vy - uy * vx);
      if (a < 0.01 || Math.abs(ny) < 0.15 * a) continue; // walls and slivers are not roofs
      const t = [P[o], P[o + 1], P[o + 2], P[o + 3], P[o + 4], P[o + 5], P[o + 6], P[o + 7], P[o + 8]];
      const d = (t[5] - t[8]) * (t[0] - t[6]) + (t[6] - t[3]) * (t[2] - t[8]); if (Math.abs(d) < 1e-9) continue;
      t.push(Math.min(t[0], t[3], t[6]), Math.max(t[0], t[3], t[6]), Math.min(t[2], t[5], t[8]), Math.max(t[2], t[5], t[8]), 1 / d); // bbox, 1/det
      const i0 = Math.floor(t[9] / G), i1 = Math.floor(t[10] / G), j0 = Math.floor(t[11] / G), j1 = Math.floor(t[12] / G);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = cell(i, j); (grid.get(k) ?? grid.set(k, []).get(k)).push(t); }
    }
  }
  const roofTop = (x, z) => { // highest roof surface over (x, z), or -Infinity
    let top = -Infinity;
    const L = grid.get(cell(Math.floor(x / G), Math.floor(z / G))); if (!L) return top;
    for (let i = 0; i < L.length; i++) {
      const t = L[i]; if (x < t[9] - 1e-3 || x > t[10] + 1e-3 || z < t[11] - 1e-3 || z > t[12] + 1e-3) continue;
      const w0 = ((t[5] - t[8]) * (x - t[6]) + (t[6] - t[3]) * (z - t[8])) * t[13], w1 = ((t[8] - t[2]) * (x - t[6]) + (t[0] - t[6]) * (z - t[8])) * t[13], w2 = 1 - w0 - w1;
      if (w0 >= -1e-4 && w1 >= -1e-4 && w2 >= -1e-4) top = Math.max(top, w0 * t[1] + w1 * t[4] + w2 * t[7]);
    }
    return top;
  };
  const eq = (P, a, b) => Math.abs(P[a] - P[b]) < 1e-4;
  for (const ch of chs) {
    const P = ch.P, W = ch.W, n0 = P.length;
    for (let o = 0; o + 18 <= n0; o += 9) {
      // walls() quad: [A0, B0, B1] [A0, B1, A1], A0/B0 on the bottom, B1/A1 straight above them
      if (!eq(P, o, o + 9) || !eq(P, o + 1, o + 10) || !eq(P, o + 2, o + 11) || !eq(P, o + 6, o + 12) || !eq(P, o + 7, o + 13) || !eq(P, o + 8, o + 14)) continue;
      const A0 = o, B0 = o + 3, B1 = o + 6, A1 = o + 15;
      if (!eq(P, A0 + 1, B0 + 1) || !eq(P, B1 + 1, A1 + 1) || !eq(P, A0, A1) || !eq(P, A0 + 2, A1 + 2) || !eq(P, B0, B1) || !eq(P, B0 + 2, B1 + 2)) continue;
      const y0 = P[A0 + 1], y1 = P[A1 + 1], ax = P[A0], az = P[A0 + 2], bx = P[B0], bz = P[B0 + 2], L = Math.hypot(bx - ax, bz - az);
      const nx = ch.N[o], nz = ch.N[o + 2], nl = Math.hypot(nx, nz);
      if (y1 - y0 < 0.05 || L < 0.3 || nl < 0.5 || Math.abs(ch.N[o + 1]) > 0.1) { o += 9; continue; }
      const ex = nx / nl * 0.06, ez = nz / nl * 0.06, mx = (ax + bx) / 2, mz = (az + bz) / 2;
      if (roofTop(mx - ex, mz - ez) === -Infinity || roofTop(mx + ex, mz + ez) === -Infinity) { o += 9; continue; } // open air on a side
      const m = Math.max(2, Math.ceil(L / 2) + 1), h = [];
      let cut = false;
      for (let i = 0; i < m; i++) {
        const t = i / (m - 1), px = ax + (bx - ax) * t, pz = az + (bz - az) * t;
        const hi = roofTop(px - ex, pz - ez), ho = roofTop(px + ex, pz + ez), c = Math.max(hi, ho) - 0.03;
        const y = hi > -Infinity && ho > -Infinity && c < y1 - 0.005 && y1 - c < 2.5 ? Math.max(y0, c) : y1;
        h.push(y); if (y < y1) cut = true;
      }
      if (!cut) { o += 9; continue; }
      const a1 = h[0], b1 = h[m - 1];
      if (h.every((y, i) => a1 + (b1 - a1) * i / (m - 1) <= y + 0.005)) { // straight cut: lower the two top corners
        const vA = W[A1 / 3 * 4 + 1] - (y1 - a1), vB = W[B1 / 3 * 4 + 1] - (y1 - b1);
        P[A1 + 1] = a1; W[A1 / 3 * 4 + 1] = vA;
        for (const B of [B1, o + 12]) { P[B + 1] = b1; W[B / 3 * 4 + 1] = vB; }
        o += 9; continue;
      }
      // re-emit the quad as columns under the cut line, then collapse the original two triangles
      const ground = P[A0 + 1] - W[A0 / 3 * 4 + 1], uA = W[A0 / 3 * 4], uB = W[B0 / 3 * 4], v = A0 / 3;
      const vert = (t, y) => {
        for (const [k, n] of Object.entries(ATTRS)) for (let j = 0; j < n; j++) ch[k].push(ch[k][v * n + j]);
        const pi = ch.P.length - 3, wi = ch.W.length - 4;
        ch.P[pi] = ax + (bx - ax) * t; ch.P[pi + 1] = y; ch.P[pi + 2] = az + (bz - az) * t;
        ch.W[wi] = uA + (uB - uA) * t; ch.W[wi + 1] = y - ground;
      };
      for (let i = 0; i + 1 < m; i++) {
        if (h[i] - y0 < 0.01 && h[i + 1] - y0 < 0.01) continue;
        const t0 = i / (m - 1), t1 = (i + 1) / (m - 1);
        vert(t0, y0); vert(t1, y0); vert(t1, h[i + 1]); vert(t0, y0); vert(t1, h[i + 1]); vert(t0, h[i]);
      }
      for (let k = 3; k < 18; k++) P[o + k] = P[o + (k % 3)];
      o += 9;
    }
  }
}

// ---------------------------------------------------------------- building styles
// Research descriptors (data/styles/*.json, see SCHEMA.md) override a deterministic per-building default
// drawn from Stanford's palette, so even unresearched buildings differ from their neighbours.
const WIN_TYPES = { none: 0, punched: 1, arched: 2, ribbon: 3, curtain_wall: 4, grid: 5, slit: 6 };
const GROUND_MODES = { same: 0, arcade: 1, storefront: 2, glass: 3, none: 4 };
const hashOf = id => { let h = 2166136261; for (const c of String(id)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0) / 4294967296; };
const pick = (r, list) => list[Math.floor(r * list.length) % list.length];
const shade = (hex, k) => '#' + new THREE.Color(hex).multiplyScalar(k).getHexString();
function defaultStyle(b) {
  const r = hashOf(b.id ?? b.n), r2 = hashOf((b.id ?? '') + 'w'), r3 = hashOf((b.id ?? '') + 'r');
  const S = { roofShape: 'hip', eave: 0.7, base: null, cornice: null, ground: 'same', arcade: null, floors: null };
  if (b.k === 1) Object.assign(S, { // faculty / row houses
    wall: pick(r, ['#efe6d6', '#e8dcc6', '#dfe2dc', '#f1e6d2', '#d9cbb3', '#e9d9c0', '#cfd6d2']), roof: pick(r3, ['#6f625c', '#7a5a4a', '#a14d36', '#5e6366', '#8a5a3e']),
    trim: '#f6f1e6', glass: '#4f5a6e', win: { type: 'punched', w: 1.2, h: 1.4, sp: pick(r2, [2.8, 3.2, 3.6]), sill: 0.9 }, floorH: 3.0, eave: 0.6, roofShape: r2 < 0.3 ? 'gable' : 'hip' });
  else if (b.k === 2) Object.assign(S, { // hospital: white, banded glass
    wall: pick(r, ['#ecebe6', '#e4e2da', '#f2f0ea']), roof: '#c6c2ba', trim: '#d8d8d2', glass: '#5c6f88', roofShape: 'flat',
    win: r2 < 0.5 ? { type: 'ribbon', w: 1.5, h: 1.6, sp: 3.0, sill: 1.0 } : { type: 'curtain_wall', w: 1.5, h: 3, sp: 3.0, sill: 0 }, floorH: 4.2, ground: 'glass' });
  else if (b.k === 3) Object.assign(S, { // garages, utilities
    wall: pick(r, ['#bdb7ab', '#c8c2b5', '#b0ab9f']), roof: '#a49e94', trim: '#d2ccbf', glass: '#4d5566', roofShape: 'flat', eave: 0.2,
    win: r2 < 0.5 ? { type: 'ribbon', w: 1, h: 0.9, sp: 4, sill: 1.6 } : { type: 'none', w: 1, h: 1, sp: 4, sill: 1 }, floorH: 3.2 });
  else { // academic / residential sandstone-and-tile, the Stanford default
    const modern = r2 > 0.78, sand = pick(r, ['#d3b68a', '#dcc59c', '#e3d0ad', '#cfae84', '#d8bf98', '#e6d6b6']);
    Object.assign(S, {
      wall: sand, roof: pick(r3, ['#b4573a', '#a94c33', '#bf6343', '#ad5236']), trim: pick(r3, ['#efe4cc', '#e9dcc0', '#f2e9d6']), glass: pick(r2, ['#4f5d78', '#56617c', '#4a5a70']),
      win: modern ? { type: 'ribbon', w: 1.6, h: 1.7, sp: 3.2, sill: 0.9 }
        : r < 0.3 ? { type: 'arched', w: 1.3, h: 2.3, sp: pick(r2, [3.6, 4.0, 4.4]), sill: 0.9 }
        : { type: 'punched', w: pick(r3, [1.1, 1.3, 1.5]), h: pick(r, [1.7, 2.0, 2.2]), sp: pick(r2, [2.9, 3.3, 3.8]), sill: 0.9 },
      floorH: 3.9, base: { h: 0.9, col: shade(sand, 0.88) }, cornice: { h: 0.5, col: '#efe4cc' },
      ground: modern && r3 < 0.5 ? 'glass' : 'same',
    });
  }
  if (b.k === 4) Object.assign(S, { // Main Quad: rusticated sandstone arcades, arched upper windows
    wall: '#d1ae7e', roof: '#b04f33', trim: '#e2c89a', base: { h: 1.0, col: '#c09a6c' }, cornice: { h: 0.6, col: '#e2c89a' },
    win: { type: 'arched', w: 1.2, h: 2.3, sp: 4.6, sill: 1.0 }, floorH: 4.4, ground: 'arcade', arcade: { span: 4.6, spring: 3.0 } });
  return S;
}
function mergeResearch(S, R) {
  if (!R) return S;
  const o = { ...S, win: { ...S.win } };
  if (R.walls?.color) o.wall = R.walls.color;
  if (R.walls?.material) o.mat = R.walls.material;
  if (R.roof?.color) o.roof = R.roof.color;
  if (R.roof?.shape) o.roofShape = R.roof.shape;
  if (R.roof?.overhang_m != null) o.eave = R.roof.overhang_m;
  if (R.base !== undefined) o.base = R.base ? { h: R.base.height_m ?? 1, col: R.base.color ?? shade(o.wall, 0.88) } : null;
  if (R.cornice !== undefined) o.cornice = R.cornice ? { h: R.cornice.height_m ?? 0.5, col: R.cornice.color ?? o.trim } : null;
  const W = R.windows;
  if (W) {
    if (W.type) o.win.type = W.type;
    if (W.width_m) o.win.w = W.width_m; if (W.height_m) o.win.h = W.height_m; if (W.spacing_m) o.win.sp = W.spacing_m; if (W.sill_m != null) o.win.sill = W.sill_m;
    if (W.color) o.glass = W.color; if (W.frame) o.trim = W.frame;
    if (W.ground_floor) o.ground = W.ground_floor;
  }
  if (R.arcade) { o.arcade = { span: R.arcade.span_m ?? 4.6, spring: R.arcade.spring_m ?? 3.0 }; if (!W?.ground_floor) o.ground = 'arcade'; }
  if (R.floors) o.floors = R.floors;
  return o;
}
function facadeOf(S, h) {
  const fh = S.floors ? Math.max(2.6, (h - (S.cornice?.h ?? 0)) / S.floors) : S.floorH;
  const w = S.win, arc = S.arcade ?? { span: 0, spring: 0 };
  return {
    trim: col3(S.trim), glass: col3(S.glass),
    F: [WIN_TYPES[w.type] ?? 1, w.w, Math.min(w.h, fh - 0.8), Math.max(w.sp, w.w + 0.4)],
    G: [Math.min(w.sill, fh - w.h - 0.2), fh, arc.span, arc.spring],
    D: [GROUND_MODES[S.ground] ?? 0, Math.min(S.cornice?.h ?? 0, 9) + 10 * ((S.mat && S.mat !== 'sandstone' && S.mat !== 'stone' ? 1 : 0) + (S.roofShape?.startsWith('flat') ? 2 : 0))], // + flags for the shader: researched as not stone (no coursing), flat roof (no eave shade)
  };
}

// Optional baked roofs (tools/roofs.py): per-id triangle ranges with y relative to the wall top.
// Baked roofs (tools/roofs.py) and research styles (data/styles/) come decoded from loader.js.
const { ROOFS, STYLES } = PACK;

function addBuilding(rings, h, S, { id = null, idx = null, base = null, ground = null, roof = null } = {}) {
  const [cx, cz] = centroid(rings[0]), ch = chunk(cx, cz);
  const gs = rings[0].map(([x, z]) => heightAt(x, z));
  const g = ground ?? gs.reduce((a, b) => a + b, 0) / gs.length, y0 = base ?? Math.min(...gs) - 1, y1 = g + h;
  const outer = ccw(rings[0]), holes = rings.slice(1).map(ccw);
  const wc = col3(S.wall), rc = col3(S.roof), fx = facadeOf(S, h);
  walls(ch, outer, 1, y0, y1, g, wc, fx);
  for (const hr of holes) walls(ch, hr, -1, y0, y1, g, wc, fx);
  if (S.base && h > 3) { // plinth band
    const bc = col3(S.base.col), top = Math.min(g + S.base.h, y1 - 1);
    walls(ch, offsetRing(outer, 0.14, 1), 1, y0, top, g, bc);
    for (const hr of holes) walls(ch, offsetRing(hr, 0.14, -1), -1, y0, top, g, bc);
  }
  if (S.cornice && h > 4) { // cornice band just under the eave
    const cc = col3(S.cornice.col);
    walls(ch, offsetRing(outer, 0.2, 1), 1, y1 - S.cornice.h, y1, g, cc);
    for (const hr of holes) walls(ch, offsetRing(hr, 0.2, -1), -1, y1 - S.cornice.h, y1, g, cc);
  }
  const baked = roof !== 'none' && !S.roofShape?.startsWith('flat') && (idx != null ? ROOFS?.idx.meta?.by_index?.[idx] : id && ROOFS?.idx[id]);
  if (roof === 'none') {}
  else if (baked) {
    const [first, count] = baked, f = ROOFS.f;
    for (let v = first; v < first + count; v += 3) {
      const tv = [0, 1, 2].map(k => { const o = (v + k) * 6; return [[f[o], y1 + f[o + 1], f[o + 2]]]; });
      const o = v * 6; tri(ch, tv, [f[o + 3], f[o + 4], f[o + 5]], rc);
    }
  } else if (roof?.hip) { // hand-modelled rectangular part: hipped (or gabled) tile roof with an eave
    hipRect(ch, offsetRing(outer, 0.6, 1), y1 - 0.25, roof.hip, rc, roof.gable);
  } else if (S.roofShape?.startsWith('flat') || roof === 'flat') { // parapet + flat membrane
    walls(ch, outer, 1, y1, y1 + 0.9, g, wc);
    walls(ch, offsetRing(outer, -0.35, 1), -1, y1 + 0.2, y1 + 0.9, g, wc);
    cap(ch, [outer, ...holes.map(r => r.slice().reverse())], y1 + 0.2, rc);
  } else {
    const ev = S.eave ?? 0.7, eo = offsetRing(outer, ev, 1), eh = holes.map(hr => offsetRing(hr, ev, -1));
    walls(ch, eo, 1, y1 - 0.35, y1 + 0.5, g, rc);
    for (const r of eh) walls(ch, r, -1, y1 - 0.35, y1 + 0.5, g, rc);
    cap(ch, [eo, ...eh.map(r => r.slice().reverse())], y1 + 0.5, rc);
  }
  // (walls and roofs collide through the solid index, built from the drawn triangles once the world is up)
  return y1;
}

// ---------------------------------------------------------------- collisions (spatial hash of wall edges + trunks)
// Hand-placed lines and posts (landmark outlines, trunks, props). `top`: the height they stop blocking at, so you
// can stand on a roof or swing over a tree; landmark lines without one get it from the drawn walls beside them.
const CELL = 16, grid = new Map(), cellKey = (i, j) => (i + 4096) * 8192 + (j + 4096), segs = [];
function addSeg(ax, az, bx, bz, r = 0, top = Infinity) {
  const s = [ax, az, bx, bz, r, top]; segs.push(s);
  const i0 = Math.floor((Math.min(ax, bx) - r - 1) / CELL), i1 = Math.floor((Math.max(ax, bx) + r + 1) / CELL);
  const j0 = Math.floor((Math.min(az, bz) - r - 1) / CELL), j1 = Math.floor((Math.max(az, bz) + r + 1) / CELL);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const k = cellKey(i, j); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(s);
  }
}
const STEP_UP = 0.55, BODY_H = 1.75, push = { x: 0, z: 0, n: 0 };
// Pushes pos (feet; y used when it has one) out of lines, posts and the drawn walls. Returns the total push
// (push.x, push.z; push.n = how many contacts), which the mover turns into wall normals.
function collide(pos, rad = 0.45) {
  push.x = push.z = 0; push.n = 0;
  const y = Number.isFinite(pos.y) ? pos.y : -1e9;
  for (let pass = 0; pass < 2; pass++) {
    for (const [ax, az, bx, bz, r, top] of grid.get(cellKey(Math.floor(pos.x / CELL), Math.floor(pos.z / CELL))) ?? []) {
      if (top < y + STEP_UP) continue;
      const ex = bx - ax, ez = bz - az, L2 = ex * ex + ez * ez;
      const t = L2 > 0 ? Math.min(1, Math.max(0, ((pos.x - ax) * ex + (pos.z - az) * ez) / L2)) : 0;
      const dx = pos.x - (ax + ex * t), dz = pos.z - (az + ez * t), d = Math.hypot(dx, dz), m = rad + r;
      if (d < m && d > 1e-5) { const k = (m - d) / d; pos.x += dx * k; pos.z += dz * k; push.x += dx * k; push.z += dz * k; push.n++; }
    }
    SOLID?.collideWalls(pos, rad, y);
  }
  return push;
}

// ---------------------------------------------------------------- solid index (every drawn building triangle)
// Steep triangles are walls: height-aware collision (you step over anything under STEP_UP, walk under anything
// above your head, and a wall only blocks the part of it that's really there). Flat-ish ones are roofs, ledges and
// stairs you can stand on (and hit your head on). Both answer rays, so a web always lands on real geometry.
let SOLID = null;
// The index as flat typed arrays, from plain triangle lists. No references outside itself: it also runs in a worker,
// from its own source text. jobs: [{ P: positions (xyz), I: index | null, M: 16 matrix elements | null }].
// Returns { n, V (9 floats a triangle, world space), KIND (0 nothing, 1 wall, 2 surface), SRC (job of each triangle),
// WI (triangle -> wall record, -1), WALL (10 floats a wall: A.x, A.z, B.x, B.z, then (t along AB, y) of each corner),
// wall / surf: 4 m cells as { keys, start, ids } (cell s holds ids[start[s] .. start[s + 1]]) }.
function solidBuild(jobs) {
  const C = 4;
  let cap = 0; for (const j of jobs) cap += Math.floor((j.I ? j.I.length : j.P.length / 3) / 3);
  const V = new Float32Array(cap * 9), KIND = new Int8Array(cap), SRC = jobs.length < 65536 ? new Uint16Array(cap) : new Uint32Array(cap), WI = new Int32Array(cap).fill(-1);
  let WALL = new Float32Array(Math.max(1024, cap * 6)), nw = 0, n = 0;
  const cK = [new Float64Array(1 << 18), new Float64Array(1 << 18)], cI = [new Uint32Array(1 << 18), new Uint32Array(1 << 18)], cN = [0, 0];
  const q = new Float64Array(9);
  for (let ji = 0; ji < jobs.length; ji++) {
    const { P, I, M: e } = jobs[ji], cnt = I ? I.length : P.length / 3;
    for (let t = 0; t + 2 < cnt; t += 3) {
      for (let c = 0; c < 3; c++) {
        const v = (I ? I[t + c] : t + c) * 3, x = P[v], y = P[v + 1], z = P[v + 2];
        if (e) { const w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]); q[c * 3] = (e[0] * x + e[4] * y + e[8] * z + e[12]) * w; q[c * 3 + 1] = (e[1] * x + e[5] * y + e[9] * z + e[13]) * w; q[c * 3 + 2] = (e[2] * x + e[6] * y + e[10] * z + e[14]) * w; }
        else { q[c * 3] = x; q[c * 3 + 1] = y; q[c * 3 + 2] = z; }
      }
      const ax = q[0], ay = q[1], az = q[2], bx = q[3], by = q[4], bz = q[5], cx = q[6], cy = q[7], cz = q[8];
      const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, L = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (L < 1e-6) continue;
      const id = n++, wall = Math.abs(ny / L) < 0.35; // flat-ish faces are floors whichever way they're wound (many roofs come out clockwise)
      V.set(q, id * 9); KIND[id] = wall ? 1 : 2; SRC[id] = ji;
      const pad = wall ? 0.7 : 0;
      const i0 = Math.floor((Math.min(ax, bx, cx) - pad) / C), i1 = Math.floor((Math.max(ax, bx, cx) + pad) / C);
      const j0 = Math.floor((Math.min(az, bz, cz) - pad) / C), j1 = Math.floor((Math.max(az, bz, cz) + pad) / C);
      if ((i1 - i0 + 1) * (j1 - j0 + 1) > 4000) continue; // degenerate sliver spanning the map
      if (wall) { // as a vertical segment AB (its two xz-farthest corners) + the triangle in (t along AB, y)
        const d01 = Math.hypot(ax - bx, az - bz), d02 = Math.hypot(ax - cx, az - cz), d12 = Math.hypot(bx - cx, bz - cz);
        const s = d01 >= d02 && d01 >= d12 ? 0 : d02 >= d12 ? 1 : 2; // AB = ab, ac or bc
        const Ax = s === 2 ? bx : ax, Az = s === 2 ? bz : az, Bx = s === 0 ? bx : cx, Bz = s === 0 ? bz : cz, ex = Bx - Ax, ez = Bz - Az, L2 = ex * ex + ez * ez;
        if (L2 < 1e-4) KIND[id] = 0; // a sliver seen edge-on: nothing to collide with
        else {
          if ((nw + 1) * 10 > WALL.length) { const g = new Float32Array(WALL.length * 2); g.set(WALL); WALL = g; }
          const o = nw * 10; WI[id] = nw++;
          WALL[o] = Ax; WALL[o + 1] = Az; WALL[o + 2] = Bx; WALL[o + 3] = Bz;
          for (let c = 0; c < 3; c++) { WALL[o + 4 + c * 2] = ((q[c * 3] - Ax) * ex + (q[c * 3 + 2] - Az) * ez) / L2; WALL[o + 5 + c * 2] = q[c * 3 + 1]; }
        }
      }
      const w = wall ? 0 : 1, need = cN[w] + (i1 - i0 + 1) * (j1 - j0 + 1);
      if (need > cK[w].length) { const len = Math.max(need, cK[w].length * 2), k = new Float64Array(len), d = new Uint32Array(len); k.set(cK[w]); d.set(cI[w]); cK[w] = k; cI[w] = d; }
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { cK[w][cN[w]] = (i + 8192) * 16384 + (j + 8192); cI[w][cN[w]++] = id; }
    }
  }
  const csr = w => { // (cell, id) pairs -> cells, ids in the order they were added
    const m = new Map(), N = cN[w], K = cK[w], slot = new Uint32Array(N); let nc = 0;
    for (let i = 0; i < N; i++) { let s = m.get(K[i]); if (s === undefined) m.set(K[i], s = nc++); slot[i] = s; }
    const start = new Uint32Array(nc + 1); for (let i = 0; i < N; i++) start[slot[i] + 1]++;
    for (let s = 0; s < nc; s++) start[s + 1] += start[s];
    const ids = new Uint32Array(N), next = start.slice(0, nc), keys = new Float64Array(nc);
    for (let i = 0; i < N; i++) ids[next[slot[i]]++] = cI[w][i];
    for (const [k, s] of m) keys[s] = k;
    return { keys, start, ids };
  };
  return { n, V, KIND, SRC, WI, WALL: WALL.slice(0, nw * 10), wall: csr(0), surf: csr(1) };
}
// The queries over solidBuild's arrays (also self-contained: the worker answers topAlong for the collision lines).
function solidQueries(D, push, STEP_UP, BODY_H) {
  const C = 4, K = (i, j) => (i + 8192) * 16384 + (j + 8192), { V, KIND, SRC, WI, WALL: W } = D;
  const stamp = new Uint32Array(D.n); let mark = 0;
  const cells = c => { const m = new Map(); for (let s = 0; s < c.keys.length; s++) m.set(c.keys[s], s); return m; };
  const wM = cells(D.wall), wS = D.wall.start, wL = D.wall.ids, sM = cells(D.surf), sS = D.surf.start, sL = D.surf.ids;
  // vertical extent of the wall at o (in WALL) at parameter t along its AB
  const span = (o, t, out) => {
    let lo = Infinity, hi = -Infinity;
    for (let e = 0; e < 3; e++) {
      const t0 = W[o + 4 + e * 2], y0 = W[o + 5 + e * 2], t1 = W[o + 4 + ((e + 1) % 3) * 2], y1 = W[o + 5 + ((e + 1) % 3) * 2];
      if ((t < Math.min(t0, t1) - 1e-3) || (t > Math.max(t0, t1) + 1e-3)) continue;
      const y = Math.abs(t1 - t0) < 1e-6 ? null : y0 + (y1 - y0) * (t - t0) / (t1 - t0);
      if (y === null) { lo = Math.min(lo, y0, y1); hi = Math.max(hi, y0, y1); } else { lo = Math.min(lo, y); hi = Math.max(hi, y); }
    }
    out[0] = lo; out[1] = hi; return out;
  };
  const sp = [0, 0];
  const surf = (id, x, z) => { // height of triangle id over (x, z), or NaN
    const o = id * 9, ax = V[o], az = V[o + 2], bx = V[o + 3] - ax, bz = V[o + 5] - az, cx = V[o + 6] - ax, cz = V[o + 8] - az;
    const det = bx * cz - cx * bz; if (Math.abs(det) < 1e-9) return NaN;
    const px = x - ax, pz = z - az, u = (px * cz - cx * pz) / det, v = (bx * pz - px * bz) / det;
    if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) return NaN;
    return V[o + 1] + (V[o + 4] - V[o + 1]) * u + (V[o + 7] - V[o + 1]) * v;
  };
  const cellOf = (x, z) => K(Math.floor(x / C), Math.floor(z / C));
  // distance between 2D segments ab and cd
  const segPt = (px, pz, sx, sz, ex, ez) => { const vx = ex - sx, vz = ez - sz, L2 = vx * vx + vz * vz, t = L2 > 0 ? Math.min(1, Math.max(0, ((px - sx) * vx + (pz - sz) * vz) / L2)) : 0; return Math.hypot(px - sx - vx * t, pz - sz - vz * t); };
  const side = (px, pz, qx, qz, rx, rz) => Math.sign((qx - px) * (rz - pz) - (qz - pz) * (rx - px));
  const segSegDist = (ax, az, bx, bz, cx, cz, dx, dz) => {
    if (side(ax, az, bx, bz, cx, cz) * side(ax, az, bx, bz, dx, dz) < 0 && side(cx, cz, dx, dz, ax, az) * side(cx, cz, dx, dz, bx, bz) < 0) return 0;
    return Math.min(segPt(ax, az, cx, cz, dx, dz), segPt(bx, bz, cx, cz, dx, dz), segPt(cx, cz, ax, az, bx, bz), segPt(dx, dz, ax, az, bx, bz));
  };
  return {
    tris: D.n, tri: id => [...V.subarray(id * 9, id * 9 + 9)], srcOf: id => SRC[id],
    collideWalls(pos, rad, y) {
      const c = wM.get(cellOf(pos.x, pos.z)); if (c === undefined) return;
      for (let p = wS[c], p1 = wS[c + 1]; p < p1; p++) {
        const id = wL[p]; if (KIND[id] !== 1) continue;
        const w = WI[id] * 10, ax = W[w], az = W[w + 1], ex = W[w + 2] - ax, ez = W[w + 3] - az, L2 = ex * ex + ez * ez;
        const t = Math.min(1, Math.max(0, ((pos.x - ax) * ex + (pos.z - az) * ez) / L2));
        const dx = pos.x - (ax + ex * t), dz = pos.z - (az + ez * t), d = Math.hypot(dx, dz);
        if (d >= rad || d < 1e-5) continue;
        span(w, t, sp); if (sp[1] < y + STEP_UP || sp[0] > y + BODY_H) continue; // under your step, or over your head
        const k = (rad - d) / d; pos.x += dx * k; pos.z += dz * k; push.x += dx * k; push.z += dz * k; push.n++;
      }
    },
    // highest roof/ledge/stair at (x, z) no more than a step above y
    surfaceAt(x, z, y) {
      let best = -Infinity; const c = sM.get(cellOf(x, z)); if (c === undefined) return best;
      for (let p = sS[c], p1 = sS[c + 1]; p < p1; p++) {
        const id = sL[p]; if (KIND[id] !== 2) continue;
        const h = surf(id, x, z); if (h <= y + STEP_UP && h > best) best = h;
      }
      return best;
    },
    // lowest surface strictly between y0 and y1 (a roof or ceiling above your head), or null
    ceilingAt(x, z, y0, y1) {
      let best = null; const c = sM.get(cellOf(x, z)); if (c === undefined) return best;
      for (let p = sS[c], p1 = sS[c + 1]; p < p1; p++) {
        const h = surf(sL[p], x, z); if (h > y0 && h <= y1 && (best === null || h < best)) best = h;
      }
      return best;
    },
    // tallest wall top within r of (x, z) (for landmark collision lines without a height)
    wallTop(x, z, r) {
      let top = -Infinity; const c = wM.get(cellOf(x, z)); if (c === undefined) return top;
      for (let p = wS[c], p1 = wS[c + 1]; p < p1; p++) {
        const id = wL[p]; if (KIND[id] !== 1) continue;
        const w = WI[id] * 10, ax = W[w], az = W[w + 1], ex = W[w + 2] - ax, ez = W[w + 3] - az, L2 = ex * ex + ez * ez;
        const t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / L2));
        if (Math.hypot(x - ax - ex * t, z - az - ez * t) < r) top = Math.max(top, span(w, t, sp)[1]);
      }
      return top;
    },
    // tallest drawn geometry on a collision line (a 2D segment with radius r): wall triangles passing within
    // r + 0.25 of it, and roofs/ledges over its ends and middle; -Infinity when nothing is drawn there
    topAlong(ax, az, bx, bz, r) {
      let top = -Infinity; mark++;
      const m = r + 0.25, i0 = Math.floor((Math.min(ax, bx) - m) / C), i1 = Math.floor((Math.max(ax, bx) + m) / C);
      const j0 = Math.floor((Math.min(az, bz) - m) / C), j1 = Math.floor((Math.max(az, bz) + m) / C);
      const mx = (ax + bx) / 2, mz = (az + bz) / 2;
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const k = K(i, j), cw = wM.get(k), cs = sM.get(k);
        if (cw !== undefined) for (let p = wS[cw], p1 = wS[cw + 1]; p < p1; p++) {
          const id = wL[p]; if (KIND[id] !== 1 || stamp[id] === mark) continue; stamp[id] = mark;
          const w = WI[id] * 10;
          if (segSegDist(ax, az, bx, bz, W[w], W[w + 1], W[w + 2], W[w + 3]) < m) top = Math.max(top, W[w + 5], W[w + 7], W[w + 9]);
        }
        if (cs !== undefined) for (let p = sS[cs], p1 = sS[cs + 1]; p < p1; p++) {
          const id = sL[p]; if (KIND[id] !== 2) continue;
          let h = surf(id, ax, az); if (h > top) top = h;
          h = surf(id, bx, bz); if (h > top) top = h;
          h = surf(id, mx, mz); if (h > top) top = h;
        }
      }
      return top;
    },
    // first triangle hit along a ray (2D DDA over the cells): { x, y, z, nx, ny, nz, d } or null
    raycast(o, dir, far, only = null) { // only: a mask over the sources (non-zero: test it), or null for all
      const hx = Math.hypot(dir.x, dir.z);
      let i = Math.floor(o.x / C), j = Math.floor(o.z / C);
      const si = dir.x > 0 ? 1 : -1, sj = dir.z > 0 ? 1 : -1;
      const tdx = Math.abs(dir.x) > 1e-9 ? C / Math.abs(dir.x) : Infinity, tdz = Math.abs(dir.z) > 1e-9 ? C / Math.abs(dir.z) : Infinity;
      let tx = Math.abs(dir.x) > 1e-9 ? ((dir.x > 0 ? (i + 1) * C - o.x : o.x - i * C) / Math.abs(dir.x)) : Infinity;
      let tz = Math.abs(dir.z) > 1e-9 ? ((dir.z > 0 ? (j + 1) * C - o.z : o.z - j * C) / Math.abs(dir.z)) : Infinity;
      let best = far, hit = -1; mark++;
      for (let guard = 0; guard < 400; guard++) {
        const k = K(i, j);
        for (let w = 0; w < 2; w++) {
          const c = (w ? sM : wM).get(k); if (c === undefined) continue;
          const S = w ? sS : wS, L = w ? sL : wL;
          for (let p = S[c], p1 = S[c + 1]; p < p1; p++) {
            const id = L[p];
            if (stamp[id] === mark || KIND[id] === 0 || (only && !only[SRC[id]])) continue; stamp[id] = mark;
            const q = id * 9; // Möller-Trumbore, both sides
            const e1x = V[q + 3] - V[q], e1y = V[q + 4] - V[q + 1], e1z = V[q + 5] - V[q + 2], e2x = V[q + 6] - V[q], e2y = V[q + 7] - V[q + 1], e2z = V[q + 8] - V[q + 2];
            const px = dir.y * e2z - dir.z * e2y, py = dir.z * e2x - dir.x * e2z, pz = dir.x * e2y - dir.y * e2x, det = e1x * px + e1y * py + e1z * pz;
            if (Math.abs(det) < 1e-9) continue;
            const inv = 1 / det, sx = o.x - V[q], sy = o.y - V[q + 1], sz = o.z - V[q + 2], u = (sx * px + sy * py + sz * pz) * inv;
            if (u < 0 || u > 1) continue;
            const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = (dir.x * qx + dir.y * qy + dir.z * qz) * inv;
            if (v < 0 || u + v > 1) continue;
            const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
            if (t > 0.05 && t < best) { best = t; hit = id; }
          }
        }
        const tNext = Math.min(tx, tz);
        if (hit >= 0 && best <= tNext) break;
        if (tNext > far || (hx < 1e-9 && guard > 0)) break;
        if (tx < tz) { tx += tdx; i += si; } else { tz += tdz; j += sj; }
      }
      if (hit < 0) return null;
      const q = hit * 9, e1x = V[q + 3] - V[q], e1y = V[q + 4] - V[q + 1], e1z = V[q + 5] - V[q + 2], e2x = V[q + 6] - V[q], e2y = V[q + 7] - V[q + 1], e2z = V[q + 8] - V[q + 2];
      let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x; const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      nx /= l; ny /= l; nz /= l; if (nx * dir.x + ny * dir.y + nz * dir.z > 0) { nx = -nx; ny = -ny; nz = -nz; }
      return { x: o.x + dir.x * best, y: o.y + dir.y * best, z: o.z + dir.z * best, nx, ny, nz, d: best, wall: KIND[hit] === 1, id: hit };
    },
  };
}
// Built off the main thread (about half a second of work, and nothing near the spawn needs it for the first frame):
// until the worker answers, every query finds nothing. probes: Float64Array of (ax, az, bx, bz, r) lines whose
// topAlong the worker also answers; onReady(tops) runs once the index is live. No worker: built right here.
// `?solidsync` in the page URL builds it here too (for comparing).
function solidIndex(meshes, probes = new Float64Array(0), onReady = null, near = null) {
  const jobs = [], srcs = [], I4 = new THREE.Matrix4();
  for (const root of meshes) root.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || !o.geometry?.attributes?.position) return;
    o.updateWorldMatrix(true, false); // parents too: a group placed but not yet rendered (the Dish)
    const pa = o.geometry.attributes.position, I = o.geometry.index;
    let P = pa.array;
    if (pa.isInterleavedBufferAttribute || pa.itemSize !== 3 || pa.normalized) { P = new Float32Array(pa.count * 3); for (let i = 0; i < pa.count; i++) { P[i * 3] = pa.getX(i); P[i * 3 + 1] = pa.getY(i); P[i * 3 + 2] = pa.getZ(i); } }
    jobs.push({ P, I: I ? I.array : null, M: o.matrixWorld.equals(I4) ? null : o.matrixWorld.elements.slice() }); srcs.push(o);
  });
  let Q = null, Qs = srcs, masks = new WeakMap(); // Qs: the meshes Q's source numbers refer to
  const maskOf = only => { let m = masks.get(only); if (!m) { m = new Uint8Array(Qs.length); Qs.forEach((o, i) => { if (only.has(o)) m[i] = 1; }); masks.set(only, m); } return m; };
  let live; const whenReady = new Promise(r => { live = r; });
  const S = {
    get tris() { return Q ? Q.tris : 0; }, ready: false, whenReady,
    tri: id => Q.tri(id), src: id => Qs[Q.srcOf(id)],
    collideWalls(pos, rad, y) { if (Q) Q.collideWalls(pos, rad, y); },
    surfaceAt: (x, z, y) => Q ? Q.surfaceAt(x, z, y) : -Infinity,
    ceilingAt: (x, z, y0, y1) => Q ? Q.ceilingAt(x, z, y0, y1) : null,
    wallTop: (x, z, r) => Q ? Q.wallTop(x, z, r) : -Infinity,
    topAlong: (ax, az, bx, bz, r) => Q ? Q.topAlong(ax, az, bx, bz, r) : -Infinity,
    raycast: (o, dir, far, only = null) => Q ? Q.raycast(o, dir, far, only && maskOf(only)) : null, // only: a Set of source meshes to test (null: all)
  };
  const finish = (D, tops) => { const t0 = performance.now(); Q = solidQueries(D, push, STEP_UP, BODY_H); Qs = srcs; masks = new WeakMap(); S.ready = true; onReady?.(tops); performance.measure('load:solidReady', { start: t0, end: performance.now() }); live(S); };
  const local = () => { const D = solidBuild(jobs), q = solidQueries(D, { x: 0, z: 0, n: 0 }, 0, 0), tops = new Float64Array(probes.length / 5); for (let i = 0; i < tops.length; i++) tops[i] = q.topAlong(probes[i * 5], probes[i * 5 + 1], probes[i * 5 + 2], probes[i * 5 + 3], probes[i * 5 + 4]); finish(D, tops); };
  if (new URLSearchParams(location.search).has('solidsync')) { local(); return S; }
  // Until the worker answers (about a second, most of it after the first frame) the player must not walk through what
  // stands around them: the same index over just the triangles that reach into the square of side 2 near.r around
  // near (the spawn), built here in a few ms.
  if (near) {
    const t0 = performance.now(), lj = [], ls = [], c = new V3(), x0 = near.x - near.r, x1 = near.x + near.r, z0 = near.z - near.r, z1 = near.z + near.r, q = new Float64Array(9);
    jobs.forEach(({ P, I, M: e }, ji) => {
      const o = srcs[ji], g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
      c.copy(g.boundingSphere.center).applyMatrix4(o.matrixWorld); const rr = g.boundingSphere.radius * (e ? o.matrixWorld.getMaxScaleOnAxis() : 1);
      if (c.x + rr < x0 || c.x - rr > x1 || c.z + rr < z0 || c.z - rr > z1) return;
      const out = [], cnt = I ? I.length : P.length / 3;
      for (let t = 0; t + 2 < cnt; t += 3) {
        for (let k = 0; k < 3; k++) { // (the same arithmetic as solidBuild)
          const v = (I ? I[t + k] : t + k) * 3, x = P[v], y = P[v + 1], z = P[v + 2];
          if (e) { const w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]); q[k * 3] = (e[0] * x + e[4] * y + e[8] * z + e[12]) * w; q[k * 3 + 1] = (e[1] * x + e[5] * y + e[9] * z + e[13]) * w; q[k * 3 + 2] = (e[2] * x + e[6] * y + e[10] * z + e[14]) * w; }
          else { q[k * 3] = x; q[k * 3 + 1] = y; q[k * 3 + 2] = z; }
        }
        if (Math.max(q[0], q[3], q[6]) < x0 || Math.min(q[0], q[3], q[6]) > x1 || Math.max(q[2], q[5], q[8]) < z0 || Math.min(q[2], q[5], q[8]) > z1) continue;
        out.push(q[0], q[1], q[2], q[3], q[4], q[5], q[6], q[7], q[8]);
      }
      if (out.length) { lj.push({ P: new Float64Array(out), I: null, M: null }); ls.push(o); }
    });
    Q = solidQueries(solidBuild(lj), push, STEP_UP, BODY_H); Qs = ls;
    performance.measure('load:solidNear', { start: t0, end: performance.now(), detail: { tris: Q.tris } });
  }
  try {
    const url = URL.createObjectURL(new Blob([`const B = (${solidBuild}), Q = (${solidQueries});
      onmessage = e => { const D = B(e.data.jobs), q = Q(D, { x: 0, z: 0, n: 0 }, 0, 0), p = e.data.probes, tops = new Float64Array(p.length / 5);
        for (let i = 0; i < tops.length; i++) tops[i] = q.topAlong(p[i * 5], p[i * 5 + 1], p[i * 5 + 2], p[i * 5 + 3], p[i * 5 + 4]);
        postMessage({ D, tops }, [D.V, D.KIND, D.SRC, D.WI, D.WALL, D.wall.keys, D.wall.start, D.wall.ids, D.surf.keys, D.surf.start, D.surf.ids, tops].map(a => a.buffer)); };`], { type: 'text/javascript' }));
    const w = new Worker(url), t0 = performance.now(); let done = false;
    const end = () => { done = true; w.terminate(); URL.revokeObjectURL(url); };
    w.onmessage = e => { if (done) return; end(); performance.measure('load:solidWorker', { start: t0, end: performance.now() }); finish(e.data.D, e.data.tops); };
    w.onerror = e => { if (done) return; end(); console.warn('solid index worker failed, building here', e.message); local(); };
    w.postMessage({ jobs, probes });
  } catch (e) { local(); }
  return S;
}

// ---------------------------------------------------------------- landmarks
function frame(origin, along, y) { // local basis: x along the facade, z out of it
  const t = new V3(Math.cos(along), 0, Math.sin(along)), up = new V3(0, 1, 0), n = new V3().crossVectors(t, up);
  return new THREE.Matrix4().makeBasis(t, up, n).setPosition(origin[0], y, origin[1]);
}
const rect = (c, w, d, ang) => [[-w, -d], [w, -d], [w, d], [-w, d]].map(([u, v]) => [c[0] + u * Math.cos(ang) - v * Math.sin(ang), c[1] + u * Math.sin(ang) + v * Math.cos(ang)]);

// Hip roof over a 4-corner ring: ridge along the long axis, inset by half the short side (or full length = gable).
function hipRect(ch, r, y, rise, col, gable = false) {
  const [a, b, c, d] = r, len = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1]);
  const [p0, p1, p2, p3] = len(a, b) >= len(b, c) ? [a, b, c, d] : [b, c, d, a]; // p0-p1 is a long side
  const L = len(p0, p1), W = len(p1, p2), k = gable ? 0 : Math.min(0.5, (W / 2) / L);
  const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], m0 = mid(p0, p3), m1 = mid(p1, p2);
  const r0 = [m0[0] + (m1[0] - m0[0]) * k, m0[1] + (m1[1] - m0[1]) * k], r1 = [m1[0] + (m0[0] - m1[0]) * k, m1[1] + (m0[1] - m1[1]) * k];
  const V = (p, h) => [p[0], y + h, p[1]];
  const face = p3 => {
    const [A, B, C] = p3.map(p => new V3(...p)), n = new V3().crossVectors(B.clone().sub(A), C.clone().sub(A)).normalize();
    if (n.y < 0) n.negate();
    tri(ch, p3.map(p => [p]), n.toArray(), col);
  };
  face([V(p0, 0), V(p1, 0), V(r1, rise)]); face([V(p0, 0), V(r1, rise), V(r0, rise)]);
  face([V(p2, 0), V(p3, 0), V(r0, rise)]); face([V(p2, 0), V(r0, rise), V(r1, rise)]);
  face([V(p1, 0), V(p2, 0), V(r1, rise)]); face([V(p3, 0), V(p0, 0), V(r0, rise)]);
}

// The Main Quad's own frame (from data/styles/core.json parts_frame): E = quad-east, N = toward the Oval.
const Q = (E, N) => [-5.55 + 0.9664 * E + 0.2571 * N, -9.5 + 0.2571 * E - 0.9664 * N];
const qRect = (E0, E1, N0, N1) => [Q(E0, N0), Q(E1, N0), Q(E1, N1), Q(E0, N1)];
function theDish(scene) {
  // The Dish (1961): a 46 m lattice bowl with a four-strut feed, tipped on an elevation arc over a splayed four-legged steel
  // tower. From Commons "2019 10 16 stanford-dish-sunrise-walk 083.jpg": pale grey steel, daylight through the back truss.
  const [x, z] = DISH, g = heightAt(x, z), R = 23, F = 19, TH = 21, LIFT = 2.6, parts = [];
  const bar = (a, b, r = 0.2) => parts.push(segGeo(a, b, r, r, 4));
  const SG = [[1, 1], [1, -1], [-1, -1], [-1, 1]], leg = (k, t) => new V3(SG[k][0] * (9.5 - 6 * t), -1 + (TH + 1) * t, SG[k][1] * (9.5 - 6 * t));
  for (let k = 0; k < 4; k++) {
    parts.push(segGeo(leg(k, 0), leg(k, 1), 0.5, 0.36, 5));
    for (let l = 0; l < 3; l++) { const t0 = l / 3, t1 = (l + 1) / 3, n = (k + 1) % 4; bar(leg(k, t1), leg(n, t1), 0.22); bar(leg(k, t0), leg(n, t1)); bar(leg(n, t0), leg(k, t1)); }
    addSeg(x + SG[k][0] * 9.2, z + SG[k][1] * 9.2, x + SG[k][0] * 9.2, z + SG[k][1] * 9.2, 0.7);
  }
  parts.push(at(new THREE.BoxGeometry(8.4, 1.4, 8.4), 0, TH, 0), at(new THREE.BoxGeometry(5, 2.6, 4), 0, 1.3, 0)); // bearing platform, drive house
  const tilt = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.75, 0.6, 0, 'YXZ')).setPosition(0, TH + 2.2, 0), from = parts.length;
  const sy = r => r * r / (4 * F) + LIFT, P = (r, a, y) => new V3(Math.cos(a) * r, y, Math.sin(a) * r);
  parts.push(new THREE.LatheGeometry([0, 0.2, 0.4, 0.6, 0.8, 1].map(t => new THREE.Vector2(Math.max(t * R, 0.01), sy(t * R))), 32)); // the reflector
  for (let k = 0; k < 16; k++) { // back truss: a straight lower chord under each rib, tied to the skin
    const a = k * Math.PI / 8, hub = P(1.6, a, 0.2), rim = P(R, a, sy(R) - 0.2);
    bar(hub, rim, 0.18);
    for (const t of [0.3, 0.62]) bar(hub.clone().lerp(rim, t), P(R * (t + 0.12), a, sy(R * (t + 0.12)) - 0.1), 0.14);
  }
  for (const t of [0.34, 0.68, 1]) parts.push(new THREE.TorusGeometry(R * t, t === 1 ? 0.32 : 0.2, 4, 32).rotateX(Math.PI / 2).translate(0, sy(R * t) - 0.25, 0));
  parts.push(new THREE.TorusGeometry(9, 0.5, 4, 18, Math.PI).rotateZ(Math.PI).rotateY(Math.PI / 2).translate(0, 1.2, 0)); // elevation arc
  parts.push(at(new THREE.CylinderGeometry(1.6, 2.2, LIFT, 8), 0, LIFT / 2, 0));
  for (let k = 0; k < 4; k++) bar(P(R * 0.62, k * Math.PI / 2 + 0.4, sy(R * 0.62)), new V3(0, F + LIFT, 0), 0.2); // feed struts
  parts.push(at(new THREE.CylinderGeometry(0.9, 1.1, 2.4, 8), 0, F + LIFT - 0.6, 0));
  for (let k = from; k < parts.length; k++) parts[k].applyMatrix4(tilt);
  const m = new THREE.Mesh(mergeGeometries(parts).translate(x, g, z), styleMat('#a4aeb8', '#f1f4f6', g, g + 44, { side: THREE.DoubleSide }));
  scene.add(m);
}

// ---------------------------------------------------------------- vegetation

// Trees draw in three tiers, re-picked every 25 m of travel, each handing over with a dithered crossfade:
//   full Genshin canopies (instanced cards) within LOD.full,
//   8-view baked impostors (one billboard each, the two nearest views blended) out to LOD.imp,
//   one cheap canopy blob each, sized from the LiDAR crown, out to LOD.far.
// Shrub sets (`bush`) only draw up close, within LOD.bush.
const stanfordDebugLayers = {}; // named scene layers, for profiling from the console
// Clipped hedges are plain green boxes in the landmark chunks (buildingMat). There they are painted like the trees, in
// leaf dabs: the face is cut into small soft-edged dabs (the nearest of a jittered grid, pinned to the world, elongated
// like privet leaves), each one flat tone out of three (shade, half-tone, light), a little warmer or cooler than its
// neighbours, laid over a slightly darker ground that shows between them: larger, with clear light dabs, on the clipped
// top; small and quiet on the sides. Each dab also tips
// the normal its own way, so the sun/shade edge runs round a corner as a ragged line of whole dabs. Past ~35 m the dabs
// melt into the plain colour (no shimmer).
const HEDGE_GLSL = /* glsl */`
vec3 hedgeLook(vec3 col, inout vec3 n, vec3 wp){
  if (col.r > col.g * 0.8 || col.b > col.g * 0.4) return col; // leaf greens only: painted greens (sage, teal) carry more blue
  float d = distance(wp, cameraPosition), k = 1.0 - smoothstep(30.0, 80.0, d), top = smoothstep(0.45, 0.8, n.y);
  // tops: fewer, larger dabs (about 20 cm); sides: smaller and much quieter
  vec2 q = mix(vec2(wp.x * 0.8 + wp.z * 0.6, wp.y * 1.2 + (wp.x - wp.z) * 0.25) * 7.5, wp.xz * 4.6, top), g = q - 0.5, id = floor(g), f = g - id;
  float best = 9.0; vec3 hb = vec3(0.5);
  for (int i = 0; i < 4; i++) { vec2 o = vec2(float(i & 1), float(i >> 1)); vec3 h = komoHash(id + o + 7.0);
    vec2 dv = o + (h.xy - 0.5) * 0.8 - f; float a = h.z * 6.2831; dv = vec2(dv.x * cos(a) - dv.y * sin(a), (dv.x * sin(a) + dv.y * cos(a)) * 1.6); // each dab a leaf-shaped touch at its own angle
    float dd = dot(dv, dv) / (0.5 + 0.9 * h.x);
    if (dd < best) { best = dd; hb = h; } }
  float dab = 1.0 - smoothstep(0.24, 0.3, best), tone = fract(hb.z * 5.3 + hb.x);
  // three flat mixes: the ground tone between dabs, half-tone dabs, and on the top a share of clear light dabs
  float v = mix(1.0, mix(1.07, 1.0 + 0.34 * top, step(mix(0.82, 0.5, top), tone)), dab);
  n = normalize(n + (hb - 0.5) * 0.35 * k * dab * top + vec3(0.0, 0.3, 0.0)); // (the sides keep their plain normal: one calm tone in shade)
  col *= mix(1.0, v * mix(0.93, 0.9, top), k) * mix(vec3(1.0), mix(vec3(1.05, 1.0, 0.9), vec3(0.94, 1.0, 1.08), hb.y), k * dab) * mix(0.88, 1.1, top);
  return col * vec3(0.9, 0.98, 0.96);
}`;
const SUN_EXTENT = 150; // half-width of the sun's shadow box (createApp's sun.extent)
const LOD = { full: 220, imp: 650, far: 1500, bush: 130, props: 1 }, PALM_K = 1.4, BAND = 0.8, IMP_BAND = 0.88, LEAF_R = 340;
const MAX_INST = 2500, MAX_IMP = 40000, MAX_FAR = 18000, MAX_BUSH = 6000;

// ---- impostor atlas: each prototype rendered from 8 azimuths (horizontal, orthographic) into one row
const IMP_VIEWS = 8, IMP_CELL = SMALL ? 128 : 256; // (phones: a quarter of the atlas; far trees are a few pixels tall there)
// Trees whose materials can write a G-buffer (trees.js crownMaterial / barkMaterial: uBake) are baked unlit: albedo
// into the colour atlas, the soft crown normal (its length carries the ambient occlusion) and a leaf/bark flag into a
// half-size second atlas. Their impostors are lit when drawn, with the same light model as the full trees, so they
// turn with their tree, follow the time of day for free and never need re-baking. Anything else (the palm) is
// baked lit, as before, and re-baked (rebake) when the time of day moves the sun: the night grade, fog and sun
// shadows are switched off while baking (impostors get them at draw time).
function bakeImpostors(renderer, protos, atlas = null, only = null) { // only: re-bake just that row (spreads the cost)
  const baked = protos.map((p, i) => ({ p, i })).filter(({ p }) => !p.bush);
  if (!atlas) {
    const rt = new THREE.WebGLRenderTarget(IMP_VIEWS * IMP_CELL, baked.length * IMP_CELL, { type: THREE.HalfFloatType });
    const rtN = new THREE.WebGLRenderTarget(IMP_VIEWS * IMP_CELL / 2, baked.length * IMP_CELL / 2);
    for (const t of [rt, rtN]) { t.texture.generateMipmaps = true; t.texture.minFilter = THREE.LinearMipmapLinearFilter; t.texture.magFilter = THREE.LinearFilter; }
    atlas = { tex: rt.texture, texN: rtN.texture, rows: baked.length, info: new Map(), rt, rtN };
  }
  const { rt, rtN, info } = atlas;
  const saved = ['uGradeAmt', 'uLampAmt', 'uFogNear', 'uFogFar', 'uShadowOn', 'uCloudShadow'].map(k => [k, U[k].value]), fogX = U.uFogExp.value.x;
  U.uGradeAmt.value = 0; U.uLampAmt.value = 0; U.uFogNear.value = 1e6; U.uFogFar.value = 2e6; U.uShadowOn.value = 0; U.uCloudShadow.value = 0; U.uFogExp.value.x = 0;
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
  const prevClear = renderer.getClearColor(new THREE.Color()), prevAlpha = renderer.getClearAlpha(), prevFocus = U.uFocus.value.clone();
  const flat = new THREE.Color().setRGB(0.5, 0.5, 0.5);
  if (only === null) { renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.setRenderTarget(rtN); renderer.setClearColor(flat, 1); renderer.clear(); }
  baked.forEach(({ p, i }, row) => {
    if (only !== null && row !== only) return;
    const drawn = p.group.children.filter(m => m.layers.mask & 1), gbuf = drawn.every(m => m.material.uniforms.uBake);
    const box = new THREE.Box3().setFromObject(p.group), leaf = (p.leaves?.material.uniforms.uLeaf.value ?? 0) * Math.sqrt(p.leaves?.material.uniforms.uAspect?.value ?? 1); // elliptical cards reach wider
    const R = Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z) + leaf, y0 = Math.min(box.min.y, 0) - 0.3, H = box.max.y + leaf - y0;
    const pad = 1.06, D = R * 2 + 30;
    const tints = p.group.children.map(m => m.material.uniforms).map(u => [u, u.uTint?.value, u.uTintVar?.value, u.uLodFade?.value.clone()]);
    for (const [u] of tints) { if (u.uTint) u.uTint.value = 0; if (u.uTintVar) u.uTintVar.value = 0; if (u.uLodFade) u.uLodFade.value.set(0, 0, 0); }
    scene.add(p.group);
    for (const [target, mode, k] of gbuf ? [[rt, 1, 1], [rtN, 2, 0.5]] : [[rt, 0, 1]]) {
      if (gbuf) for (const m of drawn) m.material.uniforms.uBake.value = mode;
      renderer.setClearColor(...(mode === 2 ? [flat, 1] : [0x000000, 0]));
      for (let v = 0; v < IMP_VIEWS; v++) {
        const th = v / IMP_VIEWS * Math.PI * 2;
        cam.left = -R * pad; cam.right = R * pad; cam.bottom = y0; cam.top = y0 + H * pad; cam.updateProjectionMatrix();
        cam.position.set(Math.sin(th) * D, 0, Math.cos(th) * D); cam.lookAt(0, 0, 0);
        U.uFocus.value.copy(cam.position).multiplyScalar(3); // "character" behind the lens: no camera-clearing fades
        target.viewport.set(v * IMP_CELL * k, row * IMP_CELL * k, IMP_CELL * k, IMP_CELL * k); target.scissor.copy(target.viewport); target.scissorTest = true;
        renderer.setRenderTarget(target); if (only !== null) renderer.clear(); renderer.render(scene, cam);
      }
      target.scissorTest = false; target.viewport.set(0, 0, target.width, target.height);
    }
    if (gbuf) for (const m of drawn) m.material.uniforms.uBake.value = 0;
    scene.remove(p.group);
    for (const [u, t, tv, lf] of tints) { if (u.uTint) u.uTint.value = t; if (u.uTintVar) u.uTintVar.value = tv; if (lf) u.uLodFade.value.copy(lf); }
    info.set(i, { row, R: R * pad, y0, H: H * pad, gbuf });
  });
  renderer.setRenderTarget(null); renderer.setClearColor(prevClear, prevAlpha); U.uFocus.value.copy(prevFocus);
  for (const [k, v] of saved) U[k].value = v; U.uFogExp.value.x = fogX;
  return atlas;
}
// One camera-facing (around Y) quad per tree; blends the two baked views nearest the viewing azimuth (in the tree's
// own frame, so the impostor shows the side of the tree you are looking at), lights it like the full tree, applies
// the per-tree hue, and crossfades in/out over the full->impostor and impostor->blob bands.
// Every species shares the one mesh (one draw call): the instance carries its atlas row in the unused corner of its
// matrix (m[3]), and the row looks up its cell size, light tints and crossfade bands.
function impostorMat(atlas, protos) {
  const rows = [...atlas.info.entries()].sort((a, b) => a[1].row - b[1].row), one = new V3(1, 1, 1), N = rows.length;
  const lu = rows.map(([k]) => protos[k].leaves?.material.uniforms);
  return new THREE.ShaderMaterial({
    uniforms: { ...U, uAtlas: { value: atlas.tex }, uAtlasN: { value: atlas.texN }, uRows: { value: atlas.rows }, uDimA: { value: rows.map(([, f]) => new V3(f.R, f.y0, f.H)) },
      uBandA: { value: rows.map(() => new THREE.Vector4()) }, uGbufA: { value: rows.map(([, f]) => f.gbuf ? 1 : 0) }, uKSA: { value: lu.map(u => u?.uKS?.value ?? one) }, uKLA: { value: lu.map(u => u?.uKL?.value ?? one) } },
    vertexShader: /* glsl */`
      uniform vec3 uDimA[${N}], uKSA[${N}], uKLA[${N}]; uniform vec4 uBandA[${N}]; uniform float uGbufA[${N}];
      varying vec2 vUv; varying float vF, uRow, uGbuf; varying vec3 vWorld, vOrigin, vC0, vC2, uKS, uKL; varying vec4 uBand;
      void main(){
        int row = int(instanceMatrix[0].w + 0.5); vec3 uDim = uDimA[row];
        uRow = float(row); uGbuf = uGbufA[row]; uKS = uKSA[row]; uKL = uKLA[row]; uBand = uBandA[row];
        vec3 o = instanceMatrix[3].xyz; float sxz = length(instanceMatrix[0].xyz), sy = length(instanceMatrix[1].xyz);
        vec2 dh = normalize(cameraPosition.xz - o.xz + 1e-4);
        vec3 wp = o + vec3(dh.y, 0.0, -dh.x) * position.x * uDim.x * sxz + vec3(0.0, (uDim.y + position.y * uDim.z) * sy, 0.0);
        vC0 = uGbuf > 0.5 ? instanceMatrix[0].xyz / sxz : vec3(1.0, 0.0, 0.0); vC2 = uGbuf > 0.5 ? normalize(instanceMatrix[2].xyz) : vec3(0.0, 0.0, 1.0);
        vec3 d3 = vec3(dh.x, 0.0, dh.y);
        vF = mod(atan(dot(vC0, d3), dot(vC2, d3)) / (6.2831853 / ${IMP_VIEWS}.0) + ${IMP_VIEWS}.0, ${IMP_VIEWS}.0);
        vUv = vec2(position.x * 0.5 + 0.5, position.y); vWorld = wp; vOrigin = o;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }`,
    fragmentShader: /* glsl */`${FOG}${SHADOW}${CAMFADE}
      uniform vec3 uLightDir, uShadeColor, uSunTint; uniform float uShade;
      ${TOON}${FOLIAGE_GLSL}
      uniform sampler2D uAtlas, uAtlasN; uniform float uRows;
      varying vec2 vUv; varying float vF, uRow, uGbuf; varying vec3 vWorld, vOrigin, vC0, vC2, uKS, uKL; varying vec4 uBand;
      vec2 cell(float i){ return vec2((mod(i, ${IMP_VIEWS}.0) + clamp(vUv.x, 0.004, 0.996)) / ${IMP_VIEWS}.0, (uRow + clamp(vUv.y, 0.004, 0.996)) / uRows); }
      void main(){
        float i0 = floor(vF), t = vF - i0; vec2 u0 = cell(i0), u1 = cell(i0 + 1.0);
        vec4 c = mix(texture2D(uAtlas, u0), texture2D(uAtlas, u1), t);
        if (c.a < 0.4) discard;
        treeLod(vOrigin, vec3(uBand.xy, -1.0)); treeLod(vOrigin, vec3(uBand.zw, 1.0)); // in from full trees, out to blobs
        vec3 col = c.rgb / c.a;
        if (uGbuf > 0.5) {
          vec4 g = mix(texture2D(uAtlasN, u0), texture2D(uAtlasN, u1), t);
          vec3 nl = g.rgb * 2.0 - 1.0, n = normalize(vC0 * nl.x + vec3(0.0, nl.y, 0.0) + vC2 * nl.z + 1e-5);
          float sh = cloudShadow(vWorld);
          vec3 leaf = foliageLight(treeTint(col, vOrigin.xz), uKS, uKL, n, sh, clamp((length(nl) - 0.35) / 0.65, 0.0, 1.0), normalize(vWorld - cameraPosition));
          vec3 bark = toonShade(col * (0.86 + 0.26 * fHash(vOrigin.xz + 1.3)), n, dot(n, uLightDir), sh, uShade * 0.85);
          col = mix(bark, leaf, smoothstep(0.25, 0.75, g.a));
        } else {
          float th = fract(sin(dot(vOrigin.xz, vec2(12.9898, 78.233))) * 43758.5453);
          col *= mix(vec3(1.06, 1.03, 0.86), vec3(0.88, 0.98, 1.05), th) * (0.92 + 0.14 * fract(th * 7.3));
        }
        gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
      }`,
  });
}
// Far canopy: one lumpy ellipsoid per tree, painted as a crown (light top, dark base, soft clumps) by the same light
// model. Its colour is the species' leaf colour, packed into the unused corner of the instance matrix (m[3]).
function blobMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { ...U, uLodFade: { value: new THREE.Vector3() } },
    vertexShader: /* glsl */`
      varying vec3 vWorld, vN, vOrigin, vAlb, vLocal;
      void main(){
        mat4 M = instanceMatrix; float code = M[0].w; M[0].w = 0.0;
        vAlb = vec3(floor(code / 65536.0), mod(floor(code / 256.0), 256.0), mod(code, 256.0)) / 255.0;
        float h = fract(sin(dot(position, vec3(12.9898, 78.233, 37.719)) + M[3].x * 0.37 + M[3].z * 0.11) * 43758.5453);
        vec3 p = position * (0.84 + 0.3 * h); // lumps: no two crowns the same ball
        vec3 s2 = vec3(dot(M[0].xyz, M[0].xyz), dot(M[1].xyz, M[1].xyz), dot(M[2].xyz, M[2].xyz));
        vN = normalize(M[0].xyz * normal.x / s2.x + M[1].xyz * normal.y / s2.y + M[2].xyz * normal.z / s2.z);
        vec4 wp = modelMatrix * M * vec4(p, 1.0); vOrigin = M[3].xyz; vWorld = wp.xyz; vLocal = position;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */`${FOG}${SHADOW}${CAMFADE}
      uniform vec3 uLightDir, uShadeColor, uSunTint;
      ${TOON}${FOLIAGE_GLSL}
      varying vec3 vWorld, vN, vOrigin, vAlb, vLocal;
      void main(){
        treeLod(vOrigin, uLodFade);
        { vec3 d = vLocal * 9.0 + vOrigin.xzx; float lf = sin(d.x + sin(d.y * 1.3)) * sin(d.y * 1.2 + 1.7) * sin(d.z * 1.1 + sin(d.x)); // the outline breaks into leaf clumps
          if (abs(dot(normalize(vN), normalize(vWorld - cameraPosition))) < 0.34 + 0.3 * lf) discard; }
        vec3 q = vLocal * 3.3 + vOrigin.xzx * 0.13;
        float nz = sin(q.x + sin(q.y * 1.3)) * sin(q.y + sin(q.z * 1.7)) * sin(q.z + sin(q.x * 1.1)); // soft clumps
        vec3 n = normalize(vN + vec3(0.0, 0.2 + 0.45 * nz, 0.0));
        float ao = smoothstep(-1.1, 0.25, vLocal.y) * (0.72 + 0.28 * nz);
        vec3 alb = treeTint(vAlb, vOrigin.xz) * (0.9 + 0.14 * nz);
        vec3 col = foliageLight(alb, vec3(0.58, 0.7, 0.92), vec3(1.45, 1.3, 1.05), n, cloudShadow(vWorld), ao, normalize(vWorld - cameraPosition));
        gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
      }`,
  });
}

function forest(scene, protos, noCast, renderer) {
  const atlas = bakeImpostors(renderer, protos);
  const prelit = new Set([...atlas.info.values()].filter(inf => !inf.gbuf).map(inf => inf.row));
  atlas.rebake = (row = null) => { if (row === null ? prelit.size : prelit.has(row)) bakeImpostors(renderer, protos, atlas, row); }; // time of day: only the rows baked lit (the palm)
  const quad = new THREE.PlaneGeometry(2, 1).translate(0, 0.5, 0);
  const canopy = new THREE.Scene(); canopy.userData.version = 0; canopy.matrixAutoUpdate = false; // komorebi: the crowns' blobs, drawn only into the canopy map (kit.js renderShadows)
  const sets = protos.map(({ group, leaves, always, bush, size, leaf, tall }, k) => {
    const cap = bush ? MAX_BUSH : MAX_INST;
    const parts = group.children.map(m => {
      const im = new THREE.InstancedMesh(m.geometry, m.material, cap);
      im.frustumCulled = false; im.count = 0; im.isLeaves = m === leaves; (m.userData.canopy ? canopy : scene).add(im);
      im.layers.mask = m.layers.mask; im.caster = !!m.userData.shadowOnly; // shadow-only casters (trees.js) stay on layer 1
      if (im.isLeaves) im.renderOrder = 2; // alpha-tested cards after all plain opaques (cheaper on tile GPUs)
      (stanfordDebugLayers[bush ? 'bushes' : im.isLeaves ? 'leaves' : 'treeBodies'] ??= []).push(im);
      if (im.isLeaves || bush || m.userData.noCast) noCast.push(im);
      return im;
    });
    const imp = atlas.info.get(k) ?? null; // its row in the impostor atlas
    const lc = new THREE.Color(leaf?.[1] ?? '#4f7a3c'), code = Math.round(lc.r * 255) * 65536 + Math.round(lc.g * 255) * 256 + Math.round(lc.b * 255); // far blob colour
    // drawn: what the camera sees, filled by view (cull). casters: the shadow-only parts, filled by place (castAround).
    const drawn = parts.filter(im => !im.caster), casters = parts.filter(im => im.caster);
    return { items: [], always, bush, parts, drawn, casters, imp, size, code, tall, cast: drawn.some(im => !noCast.includes(im)), shown: new Int32Array(cap).fill(-1), near: [] };
  });
  // Canopy blobs with smooth sphere normals: rounder (80 faces) out to MID_R, 20 faces beyond, where they are a
  // few pixels across. Both share one material, so the near/far switch is invisible.
  const blobMat = blobMaterial();
  const blobMesh = detail => {
    const g = new THREE.IcosahedronGeometry(1, detail), bp = g.attributes.position, bn = g.attributes.normal;
    for (let i = 0; i < bp.count; i++) { const l = Math.hypot(bp.getX(i), bp.getY(i), bp.getZ(i)); bn.setXYZ(i, bp.getX(i) / l, bp.getY(i) / l, bp.getZ(i) / l); }
    const m = new THREE.InstancedMesh(g, blobMat, MAX_FAR); m.frustumCulled = false; m.count = 0; scene.add(m); noCast.push(m); return m;
  };
  const blobs = [blobMesh(1), blobMesh(0)], blobCull = blobSectors(THREE, blobs, MAX_FAR);
  stanfordDebugLayers.blobs = blobs;
  const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new V3(), p = new V3();
  const plant = (k, x, z, sxz, sy, rot, h = 1, crown = 1) => {
    const y = groundTop(x, z) - 0.2;
    const m = mtx.compose(p.set(x, y, z), q.setFromEuler(e.set(0, rot, 0)), sc.set(sxz, sy, sxz)).toArray();
    const vr = sets[k].tall ? h * 0.42 : Math.min(crown * 0.85, h * 0.33), bm = sets[k].bush ? null : mtx.compose(p.set(x, y + h - vr, z), q.setFromEuler(e.set(0, rot, 0)), sc.set(crown, vr, crown)).toArray(); // blob spans the canopy, not the trunk
    if (bm) bm[3] = sets[k].code;
    const S = sets[k], H = S.size[0] * sy * 0.5, it = { x, z, m, bm, cy: y + H, r: Math.hypot(H, S.size[1] * sxz) + 1 }; S.items.push(it);
    const key = (Math.floor(x / 100) + 500) * 1000 + Math.floor(z / 100) + 500; (S.cells ??= new Map()).has(key) ? S.cells.get(key).push(it) : S.cells.set(key, [it]);
  };
  // Two cadences: full trees/shrubs re-pick every 25 m (they only touch nearby grid cells). Impostors and blobs
  // span hundreds of metres, so they re-pick every 120 m, and that work is spread over a few frames (one tree
  // set per frame, into back buffers, swapped in together) so no single frame hitches.
  let last = null, lastFar = null, farJob = null;
  const cellsAround = (s, pos, R, fn) => {
    const ci = Math.floor(pos.x / 100), cj = Math.floor(pos.z / 100), cr = Math.ceil(R / 100);
    for (let i = ci - cr; i <= ci + cr; i++) for (let j = cj - cr; j <= cj + cr; j++)
      for (const it of s.cells?.get((i + 500) * 1000 + j + 500) ?? []) fn(it, Math.hypot(it.x - pos.x, it.z - pos.z));
  };
  const fullR = s => s.bush ? LOD.bush : s.always ? LOD.full * PALM_K : LOD.full; // palms: tall, so their full detail reaches further
  const impR = s => s.always ? LOD.far : LOD.imp; // palms stay impostors (trunk and crown) all the way out: a canopy blob would be a ball in the air
  const impSets = sets.filter(s => s.imp);
  const impMesh = new THREE.InstancedMesh(quad, impostorMat(atlas, protos), MAX_IMP), impBack = new Float32Array(MAX_IMP * 16);
  impMesh.frustumCulled = false; impMesh.count = 0; impMesh.renderOrder = 1; scene.add(impMesh); noCast.push(impMesh); stanfordDebugLayers.impostors = [impMesh];
  const blobBack = blobs.map(b => new Float32Array(b.instanceMatrix.array.length));
  const farStep = () => { // impostors one set per call, then blobs one set per call, then swap everything in
    const { pos, k } = farJob, K = impSets.length;
    if (k < K) {
      const s = impSets[k]; let ni = farJob.ni ?? 0;
      cellsAround(s, pos, impR(s) + 130, (it, d) => {
        if (d >= fullR(s) * BAND - 130 && d < impR(s) + 130 && ni < MAX_IMP) { impBack.set(it.m, 16 * ni); impBack[16 * ni++ + 3] = s.imp.row; } // overlap band, padded for travel
      });
      farJob.ni = ni; farJob.k++; return;
    }
    const nb = farJob.nb ??= [0, 0];
    if (k < 2 * K) {
      if (!impSets[k - K].always) cellsAround(impSets[k - K], pos, LOD.far, (it, d) => {
        if (d >= LOD.imp * IMP_BAND - 130 && d < LOD.far) { const t = d < LOD.imp * 1.25 ? 0 : 1; if (nb[t] < MAX_FAR) blobBack[t].set(it.bm, 16 * nb[t]++); }
      });
      farJob.k++; return;
    }
    { const n = farJob.ni ?? 0, a = impMesh.instanceMatrix;
      a.array.set(impBack.subarray(0, n * 16)); impMesh.count = n; a.clearUpdateRanges?.(); a.addUpdateRange?.(0, n * 16); a.needsUpdate = true; }
    for (const s of sets) {
      if (s.imp) impMesh.material.uniforms.uBandA.value[s.imp.row].set(fullR(s) * BAND, fullR(s), impR(s) * (s.always ? 0.95 : IMP_BAND), impR(s));
      for (const im of s.parts) im.material.uniforms.uLodFade.value.set(fullR(s) * BAND, fullR(s), 1); // full trees (and shrubs) dissolve out
    }
    blobs.forEach((b, t) => blobCull.set(t, blobBack[t], nb[t], pos, t ? LOD.imp * 1.25 : LOD.imp * IMP_BAND - 130)); // cull() puts the ones in view in the buffer
    blobMat.uniforms.uLodFade.value.set(LOD.imp * IMP_BAND, LOD.imp, -1); // blobs dissolve in as impostors leave
    farJob = null;
  };
  const refresh = (pos, force = false) => {
    if (farJob && !force) farStep();
    if (force || !lastFar || Math.hypot(pos.x - lastFar.x, pos.z - lastFar.z) >= 120) {
      lastFar = { x: pos.x, z: pos.z }; farJob = { pos: { x: pos.x, z: pos.z }, k: 0 };
      if (force) while (farJob) farStep(); // forced (load, quality change): do it all now
    }
    if (!force && last && Math.hypot(pos.x - last.x, pos.z - last.z) < 25) return;
    last = { x: pos.x, z: pos.z };
    for (const s of sets) {
      const near = [], R = fullR(s) + 25; // padded for the 25 m of travel before the next pick
      cellsAround(s, pos, R, (it, d) => { if (d < R) near.push([d, it]); });
      near.sort((a, b) => a[0] - b[0]);
      s.near = near.slice(0, s.bush ? MAX_BUSH : MAX_INST).map(e => e[1]); s.shown.fill(-1);
      // Instance buffers sized to this pick, not to the cap: cull() rewrites them whenever the view moves, and three sends the whole
      // buffer each time (2500-6000 slots a part, ~5 MB a frame across the sets: the 0.1-2 s frames of a fast ride were these uploads).
      const slots = Math.max(8, s.near.length);
      for (const im of s.parts) if (im.instanceMatrix.count !== slots) { im.dispose(); im.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(slots * 16), 16); im.count = 0; }
    }
    cullAt = null; castAt = null; // re-cull against the camera, and re-pick the casters, next frame
  };
  // Shadow casters (trunks and limbs into the sun's depth map, crowns into the canopy map) are every near tree that can
  // reach the sun's shadow box (pos: its middle, kit.js renderShadows), whichever of them the view is drawing: re-picked
  // after the box has moved 20 m or the light has turned (canopy.userData.version tells kit.js to redraw the canopy map).
  let castAt = null;
  const castAround = pos => {
    const L = U.uLightDir.value;
    if (castAt && Math.hypot(pos.x - castAt.x, pos.z - castAt.z) < 20 && Math.abs(L.x - castAt.lx) + Math.abs(L.y - castAt.ly) + Math.abs(L.z - castAt.lz) < 0.02) return;
    castAt = { x: pos.x, z: pos.z, lx: L.x, ly: L.y, lz: L.z };
    // The shadow map's box, in the sun camera's axes (kit.js renderShadows), wider by the travel before the next pick.
    const lh = Math.hypot(L.x, L.z), ll = L.length() || 1, rx = lh ? L.z / lh : 1, rz = lh ? -L.x / lh : 0, ux = -rz * L.y / ll, uy = (rz * L.x - rx * L.z) / ll, uz = rx * L.y / ll;
    for (const s of sets) {
      if (!s.casters.length) continue;
      let n = 0;
      if (U.uShadowOn.value > 0.01 && L.y > 0) for (const it of s.near) {
        const dx = it.x - pos.x, dz = it.z - pos.z, lim = SUN_EXTENT + it.r + 32;
        if (Math.abs(dx * rx + dz * rz) > lim || Math.abs(dx * ux + it.cy * uy + dz * uz) > lim) continue;
        for (const im of s.casters) im.instanceMatrix.array.set(it.m, n * 16);
        n++;
      }
      for (const im of s.casters) { im.count = n; const a = im.instanceMatrix; a.clearUpdateRanges?.(); a.addUpdateRange?.(0, n * 16); a.needsUpdate = true; }
    }
    canopy.userData.version++;
  };
  // Every frame, just before drawing: only the near trees inside the view (or, for trees that cast, whose shadow
  // can reach into it) go into the instance buffers, so the camera and shadow passes skip everything behind you.
  const frustum = new THREE.Frustum(), pm = new THREE.Matrix4(), sph = new THREE.Sphere(), shp = new THREE.Sphere();
  let cullAt = null, cullX = 0, cullZ = 0, cullL = 0;
  const cull = (camera, pos, sunAt) => {
    camera.updateMatrixWorld();
    blobCull.update(camera); castAround(sunAt ?? pos);
    pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const e = pm.elements, L = U.uLightDir.value, keyL = L.x + L.y * 3 + L.z * 7;
    if (cullAt && cullX === pos.x && cullZ === pos.z && cullL === keyL && e.every((v, i) => Math.abs(v - cullAt[i]) < 1e-5)) return; // nothing moved
    cullAt = e.slice(); cullX = pos.x; cullZ = pos.z; cullL = keyL;
    frustum.setFromProjectionMatrix(pm);
    const lh = Math.hypot(L.x, L.z), sx = -L.x / (lh || 1), sz = -L.z / (lh || 1);
    const slope = Math.min(4, lh / Math.max(0.05, L.y)), shadows = U.uShadowOn.value > 0.01 && L.y > 0; // shadow length per metre of height
    // The shadow map's box, in the sun camera's axes (kit.js renderShadows): trees outside it can't write to it.
    const ll = L.length() || 1, rx = lh ? L.z / lh : 1, rz = lh ? -L.x / lh : 0, ux = -rz * L.y / ll, uy = (rz * L.x - rx * L.z) / ll, uz = rx * L.y / ll;
    const inSun = it => { const dx = it.x - pos.x, dz = it.z - pos.z, lim = SUN_EXTENT + it.r + 4; return Math.abs(dx * rx + dz * rz) < lim && Math.abs(dx * ux + it.cy * uy + dz * uz) < lim; };
    for (const s of sets) {
      let n = 0, dirty = false;
      // Those in the shadow map's box first: the shadow pass draws only that many (shadowPass below).
      for (let pass = s.cast && shadows ? 0 : 1; pass < 2; pass++) { if (pass) s.nCast = n;
      for (let i = 0; i < s.near.length; i++) {
        const it = s.near[i];
        if (s.cast && shadows && inSun(it) === (pass === 1)) continue;
        let vis = frustum.intersectsSphere(sph.set(p.set(it.x, it.cy, it.z), it.r));
        if (!vis && s.cast && shadows && Math.hypot(it.x - pos.x, it.z - pos.z) < 140) { // its shadow: a sphere stretched along the light
          const len = Math.min(120, (it.cy + it.r - heightAt(it.x, it.z)) * slope) * 0.5;
          vis = frustum.intersectsSphere(shp.set(p.set(it.x + sx * len, it.cy, it.z + sz * len), it.r + len));
        }
        if (!vis) continue;
        if (s.shown[n] !== i) { s.shown[n] = i; dirty = true; for (const im of s.drawn) im.instanceMatrix.array.set(it.m, n * 16); }
        n++;
      } }
      s.nAll = n;
      if (n !== s.drawn[0].count) dirty = true;
      if (dirty) for (const im of s.drawn) { im.count = n; im.instanceMatrix.needsUpdate = true; }
      if (s.cast && (dirty || s.nCast !== s.wasCast)) { s.wasCast = s.nCast; canopy.userData.version++; } // (a set whose drawn parts cast themselves: none today)
    }
  };
  const shadowPass = on => { for (const s of sets) if (s.cast && s.nAll !== undefined) for (const im of s.drawn) im.count = on ? s.nCast : s.nAll; };
  const leafMats = protos.filter(p => !p.bush).map(p => p.leaves?.material).filter(Boolean);
  return { plant, refresh, cull, shadowPass, frustum, sets, leafMats, atlas, canopy };
}

// ---------------------------------------------------------------- street furniture
// Props are tiny vertex-coloured prototypes (dimensions from data/styles/streetscape.json), instanced per
// 150 m cell so only the cells around the player draw. Bike frames take a per-instance colour.
function propMat(defines = {}) {
  return new THREE.ShaderMaterial({
    defines, uniforms: { ...U },
    vertexShader: /* glsl */`attribute vec3 aCol; attribute float aEmit; varying vec3 vWorld, vN, vCol; varying float vEmit;
      void main(){ mat4 m = modelMatrix; vEmit = aEmit;
        #ifdef USE_INSTANCING
        m = modelMatrix * instanceMatrix;
        #endif
        vec4 wp = m * vec4(position, 1.0); vWorld = wp.xyz; vN = normalize(mat3(m) * normal); vCol = aCol;
        #ifdef USE_INSTANCING_COLOR
        if (aCol.r < 0.0) vCol = instanceColor * -aCol; // -1: the instance colour as is; other negatives tint it (the Oval's flower clumps go leafy at the rim)
        #endif
        gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: /* glsl */`${FOG}${SHADOW}
      uniform vec3 uLightDir, uShadeColor, uSunTint; uniform float uShade, uNight; varying vec3 vWorld, vN, vCol; varying float vEmit;
      ${LIGHT}
      #ifdef FLOWERS
      ${NOISE}
      uniform sampler2D uOvalMask; uniform vec4 uOvalFrame;
      vec2 ovalUV(vec2 p){ vec2 d = p - uOvalFrame.xy; return vec2(dot(d, vec2(-uOvalFrame.w, uOvalFrame.z)), dot(d, uOvalFrame.zw)) / 46.0 + 0.5; }
      float ovalRed(vec2 p){ vec4 m = texture2D(uOvalMask, ovalUV(p)); return smoothstep(0.42, 0.58, m.r / max(m.g, 0.04)); } // r / g: the bed's own edge doesn't fade to white
      vec4 bloomLayer(vec2 p, float s, float seed, vec2 rot){ // scattered round blooms, each layer on its own turned grid; each takes its colour from the mask at its own centre, so colour edges are made of whole flowers; soft-shaded so they read as round, not as flat chips
        vec2 q = vec2(rot.x * p.x - rot.y * p.y, rot.y * p.x + rot.x * p.y) * s + seed, i = floor(q), f = fract(q) - 0.5, j = (vec2(nhash(i + seed), nhash(i + seed + 7.3)) - 0.5) * 0.7; float rn = nhash(i + seed + 3.1), R = 0.3 + 0.18 * rn, l = length(f - j);
        vec2 ctr = (j - f) / s; float red = step(0.5, ovalRed(p + vec2(rot.x * ctr.x + rot.y * ctr.y, -rot.y * ctr.x + rot.x * ctr.y))); // relative to p: far from the origin an absolute round trip drifts by up to a metre
        return vec4(mix(vec3(0.92, 0.95, 0.9) * (0.86 + 0.2 * rn), vec3(0.3, 0.02, 0.022) * (0.78 + 0.5 * rn), red) * (1.1 - 0.42 * l / R), smoothstep(R + 0.06, R - 0.04, l) * step(0.05, nhash(i + seed + 11.7))); }
      vec3 blooms(){ // the Oval's bedding plants (oval-garden.js): colour by world position from the mask; vCol.g broad tone, vCol.b how far up the lumps. Clusters of flowers over dark leaves, settling to their average colour further off
        vec2 p = vWorld.xz;
        float red = ovalRed(p), tone = vCol.g, soft = 0.92 + 0.16 * vnoise(p * 2.6), cd = distance(vWorld, cameraPosition), near = 1.0 - smoothstep(12.0, 38.0, cd);
        float clump = smoothstep(0.26, 0.56, 0.6 * vnoise(p * 3.6) + 0.4 * vnoise(p * 8.5)), up = smoothstep(0.12, 0.62, vCol.b * (0.62 + 0.38 * clump));
        vec3 col = mix(vec3(0.7, 0.74, 0.63) * (0.9 + 0.2 * tone), mix(vec3(0.2, 0.012, 0.018), vec3(0.3, 0.03, 0.02), tone) * (0.88 + 0.24 * tone), red); // brick to crimson, not fire-engine red
        vec3 leaf = mix(vec3(0.1, 0.17, 0.08), vec3(0.07, 0.018, 0.014), red); // between the clusters
        if (near > 0.0) { vec3 c = leaf * mix(0.8, 1.3, clump);
          vec4 a = bloomLayer(p, 17.0, 0.0, vec2(0.87, 0.5)); c = mix(c, a.rgb, a.a); a = bloomLayer(p, 24.0, 19.0, vec2(0.34, 0.94)); c = mix(c, a.rgb, a.a); a = bloomLayer(p, 33.0, 41.0, vec2(-0.57, 0.82)); c = mix(c, a.rgb, a.a);
          col = mix(col, c * (0.9 + 0.2 * tone), near); }
        return mix(leaf, col, 0.35 + 0.65 * up) * soft; }
      #endif
      void main(){ // lanterns (aEmit) glow warm at night, bright enough for a touch of bloom
        vec3 e = vEmit * smoothstep(0.05, 0.5, uNight) * mix(vec3(2.4, 1.55, 0.7), vec3(2.6, 1.3, 0.42), uLampWarm) * (0.85 + 0.15 * normalize(vN).y);
        #ifdef FLOWERS
        gl_FragColor = vec4(applyFogE(light(blooms(), normalize(vN), 0.0), vec3(0.0), vWorld), 1.0); return;
        #endif
        gl_FragColor = vec4(applyFogE(light(vCol, normalize(vN), 0.0), e, vWorld), 1.0); }`,
  });
}
const PROP_MAT = propMat();
function proto(parts) { // [[geometry, hex | null (instance colour), emissive?], ...] -> one geometry with aCol, aEmit
  return mergeGeometries(parts.map(([g, hex, emit = 0]) => {
    g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (!['position', 'normal'].includes(k)) g.deleteAttribute(k);
    const c = hex ? col3(hex) : [-1, -1, -1], n = g.attributes.position.count;
    g.setAttribute('aCol', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => c).flat(), 3));
    g.setAttribute('aEmit', new THREE.Float32BufferAttribute(new Float32Array(n).fill(emit), 1));
    return g;
  }));
}
const DARK = '#2f2b26', STEEL = '#9a9fa3';
const plate = (r, n, spin) => new THREE.CylinderGeometry(r, r, 0.02, n).rotateY(spin).rotateX(Math.PI / 2); // flat sign facing +z
const PROTOS = {
  lamp: proto([[at(new THREE.CylinderGeometry(0.16, 0.16, 0.45, 8), 0, 0.22, 0), DARK], [at(new THREE.CylinderGeometry(0.05, 0.06, 3.3, 6), 0, 2.1, 0), DARK],
    [at(new THREE.CylinderGeometry(0.1, 0.1, 0.12, 8), 0, 3.81, 0), DARK], [at(new THREE.CylinderGeometry(0.25, 0.18, 0.55, 4, 1, false, Math.PI / 4), 0, 4.15, 0), '#f3ead2', 1],
    [at(new THREE.ConeGeometry(0.32, 0.3, 4, 1, false, Math.PI / 4), 0, 4.57, 0), DARK]]),
  bike: proto([[at(new THREE.TorusGeometry(0.34, 0.03, 4, 14), -0.52, 0.34, 0), '#1d1d1d'], [at(new THREE.TorusGeometry(0.34, 0.03, 4, 14), 0.52, 0.34, 0), '#1d1d1d'],
    [segGeo(new V3(-0.52, 0.34, 0), new V3(0.05, 0.36, 0), 0.025, 0.025, 4), null], [segGeo(new V3(0.05, 0.36, 0), new V3(-0.12, 0.9, 0), 0.025, 0.025, 4), null],
    [segGeo(new V3(-0.12, 0.88, 0), new V3(0.42, 0.88, 0), 0.025, 0.025, 4), null], [segGeo(new V3(0.42, 0.95, 0), new V3(0.52, 0.34, 0), 0.025, 0.025, 4), null],
    [segGeo(new V3(0.05, 0.36, 0), new V3(0.44, 0.86, 0), 0.025, 0.025, 4), null],
    [at(new THREE.BoxGeometry(0.06, 0.05, 0.55), 0.44, 1.0, 0), '#1d1d1d'], [at(new THREE.BoxGeometry(0.25, 0.05, 0.12), -0.14, 0.94, 0), '#1d1d1d']]),
  rack: proto([[at(new THREE.BoxGeometry(10, 0.05, 0.06), 0, 0.03, -0.25), '#a6a9a8'], [at(new THREE.BoxGeometry(10, 0.05, 0.06), 0, 0.03, 0.25), '#a6a9a8'],
    ...Array.from({ length: 13 }, (_, i) => [[-0.22, 0.22].map(dz => at(new THREE.BoxGeometry(0.045, 0.85, 0.045), -4.5 + i * 0.75, 0.43, dz)), at(new THREE.BoxGeometry(0.045, 0.045, 0.49), -4.5 + i * 0.75, 0.85, 0)]).flat(2).map(g => [g, '#a6a9a8'])]),
  bench: proto([[at(new THREE.BoxGeometry(1.8, 0.06, 0.45), 0, 0.44, 0), '#9a7552'], [at(new THREE.BoxGeometry(1.8, 0.4, 0.05), 0, 0.72, -0.24), '#9a7552'],
    [at(new THREE.BoxGeometry(0.06, 0.8, 0.6), -0.85, 0.4, -0.03), DARK], [at(new THREE.BoxGeometry(0.06, 0.8, 0.6), 0.85, 0.4, -0.03), DARK]]),
  burgher: proto([[at(new THREE.CylinderGeometry(0.26, 0.34, 1.7, 7), 0, 0.85, 0), '#3e3528'], [at(new THREE.SphereGeometry(0.15, 8, 6), 0, 1.86, 0.03), '#3e3528'],
    [at(new THREE.BoxGeometry(0.7, 0.12, 0.6), 0, 0.06, 0), '#4a4034']]),
  // street furniture mapped in OSM (tools/build_furniture.py): faces +z, origin on the ground
  stop: proto([[at(new THREE.CylinderGeometry(0.035, 0.035, 2.4, 6), 0, 1.2, 0), STEEL],
    [at(plate(0.4, 8, Math.PI / 8), 0, 2.15, -0.01), '#f4f1ea'], [at(plate(0.37, 8, Math.PI / 8), 0, 2.15, 0.006), '#b8262c'],
    ...[-0.135, -0.045, 0.045, 0.135].map(x => [at(new THREE.BoxGeometry(0.065, 0.13, 0.01), x, 2.15, 0.024), '#f4f1ea'])]), // S T O P, as four letter blocks
  yield: proto([[at(new THREE.CylinderGeometry(0.035, 0.035, 2.3, 6), 0, 1.15, 0), STEEL],
    [at(plate(0.5, 3, Math.PI / 2), 0, 2.05, -0.005), '#b8262c'], [at(plate(0.3, 3, Math.PI / 2), 0, 2.07, 0.012), '#f4f1ea']]),
  signal: proto([[at(new THREE.CylinderGeometry(0.08, 0.1, 3.4, 8), 0, 1.7, 0), '#43474a'], [at(new THREE.BoxGeometry(0.34, 0.95, 0.24), 0, 3.0, 0.05), '#2c2f31'],
    ...[['#d8352a', 3.28], ['#e2a52a', 3.0], ['#3fae6a', 2.72]].map(([c, y]) => [at(plate(0.09, 10, 0), 0, y, 0.18), c, 0.6])]),
  picnic: proto([[at(new THREE.BoxGeometry(1.8, 0.05, 0.76), 0, 0.75, 0), '#94704c'], ...[-0.62, 0.62].map(z => [at(new THREE.BoxGeometry(1.8, 0.045, 0.28), 0, 0.45, z), '#94704c']),
    ...[-0.7, 0.7].flatMap(x => [[at(new THREE.BoxGeometry(0.06, 0.06, 1.55), x, 0.4, 0), '#7d5d3e'], [at(new THREE.BoxGeometry(0.06, 0.78, 0.06), x, 0.38, -0.2), '#7d5d3e'], [at(new THREE.BoxGeometry(0.06, 0.78, 0.06), x, 0.38, 0.2), '#7d5d3e']])]),
  bollard: proto([[at(new THREE.CylinderGeometry(0.1, 0.11, 0.9, 8), 0, 0.45, 0), '#55595c'], [at(new THREE.SphereGeometry(0.1, 8, 4, 0, 6.3, 0, 1.6), 0, 0.9, 0), '#55595c']]),
  hoop: proto([[at(new THREE.BoxGeometry(0.045, 0.82, 0.045), -0.3, 0.41, 0), STEEL], [at(new THREE.BoxGeometry(0.045, 0.82, 0.045), 0.3, 0.41, 0), STEEL],
    [at(new THREE.BoxGeometry(0.645, 0.045, 0.045), 0, 0.82, 0), STEEL]]),
  busstop: proto([[at(new THREE.CylinderGeometry(0.04, 0.04, 2.7, 6), 0, 1.35, 0), STEEL], [at(new THREE.BoxGeometry(0.46, 0.34, 0.03), 0, 2.45, 0), '#8c1515'],
    [at(new THREE.BoxGeometry(0.4, 0.06, 0.035), 0, 2.5, 0), '#f4f1ea']]),
  shelter: proto([[at(new THREE.BoxGeometry(3.2, 0.08, 1.5), 0, 2.45, 0), '#4b4f52'], [at(new THREE.BoxGeometry(3.2, 1.9, 0.04), 0, 1.35, -0.7), '#a9c3cf'],
    ...[-1.55, 1.55].map(x => [at(new THREE.BoxGeometry(0.07, 2.45, 0.07), x, 1.22, -0.7), '#4b4f52']), [at(new THREE.BoxGeometry(2.2, 0.05, 0.35), 0, 0.46, -0.48), '#94704c']]),
  bin: proto([[at(new THREE.CylinderGeometry(0.27, 0.25, 0.92, 10), 0, 0.46, 0), '#3e4a42'], [at(new THREE.CylinderGeometry(0.3, 0.3, 0.08, 10), 0, 0.96, 0), '#2f3833']]),
  hydrant: proto([[at(new THREE.CylinderGeometry(0.13, 0.15, 0.62, 8), 0, 0.31, 0), '#c9a227'], [at(new THREE.SphereGeometry(0.14, 8, 4, 0, 6.3, 0, 1.6), 0, 0.62, 0), '#c9a227'],
    [at(new THREE.CylinderGeometry(0.06, 0.06, 0.42, 6).rotateZ(Math.PI / 2), 0, 0.42, 0), '#c9a227']]),
  bluephone: proto([[at(new THREE.BoxGeometry(0.32, 2.5, 0.32), 0, 1.25, 0), '#1f4fa8'], [at(new THREE.BoxGeometry(0.26, 0.4, 0.04), 0, 1.35, 0.17), '#e9ecef'],
    [at(new THREE.CylinderGeometry(0.14, 0.14, 0.32, 8), 0, 2.66, 0), '#7fb6ff', 1], [at(new THREE.ConeGeometry(0.2, 0.12, 8), 0, 2.88, 0), '#1f4fa8']]),
  infoboard: proto([...[-0.65, 0.65].map(x => [at(new THREE.BoxGeometry(0.08, 1.8, 0.08), x, 0.9, 0), '#3d3a33']), [at(new THREE.BoxGeometry(1.3, 0.9, 0.06), 0, 1.35, 0), '#2f4a3a'],
    [at(new THREE.BoxGeometry(1.15, 0.75, 0.01), 0, 1.35, 0.035), '#e9e2cf']]),
  postbox: proto([[at(new THREE.BoxGeometry(0.5, 0.95, 0.5), 0, 0.6, 0), '#24467e'], [at(new THREE.CylinderGeometry(0.25, 0.25, 0.5, 10, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2), 0, 1.07, 0), '#24467e'],
    ...[-0.2, 0.2].map(x => [at(new THREE.BoxGeometry(0.05, 0.14, 0.4), x, 0.07, 0), '#1d2d4d'])]),
  drinking: proto([[at(new THREE.CylinderGeometry(0.16, 0.2, 0.85, 8), 0, 0.42, 0), '#9a9890'], [at(new THREE.CylinderGeometry(0.24, 0.16, 0.1, 10), 0, 0.88, 0), '#b9b7ae']]),
  sculpture: proto([[at(new THREE.BoxGeometry(1.3, 0.8, 1.3), 0, 0.4, 0), '#c7b08a'], [at(new THREE.IcosahedronGeometry(0.62, 0), 0, 1.45, 0, 0.8, 1.2, 0.7), '#5b4a36'],
    [at(new THREE.IcosahedronGeometry(0.35, 0), 0.25, 2.15, 0.1), '#5b4a36']]),
};
const BIKE_COLS = ['#2b2b2b', '#e9e7e1', '#8c1515', '#2f5d8c', '#6f7a72', '#c8c3b5', '#3b5f3f', '#b8862f'].map(h => new THREE.Color(h));
function streetProps(scene) {
  const nightLights = [];
  const PC = 150, cellsMap = new Map(), r = rng(77), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new V3(1, 1, 1), p = new V3();
  const put = (type, x, z, rot, y = null, col = null) => {
    if (inGse(x, z)) return; // the GSE courtyard has its own furniture (landmarks-campus.js gseCourt)
    if (seqPit(x, z)) return; // so have the sunken courts (sunken-courts.js)
    if (inRing(TRES.W, x, z) || inRing(TRES.E, x, z)) return; // so have Tresidder's courtyard and terrace (tresidder)
    if (stadInside(x, z)) return; // the stadium's own poles and rails only
    if (inTanner(x, z) || inRing(TERMAN_DG, x, z) || (type === 'lamp' && inRing(TERMAN_LAWN, x, z))) return; // no generic street props on the fountain island or the Terman terrace, and only the park's own globe lamps in its bowl (landmarks-campus.js)
    if (type === 'lamp' && (inRing(CANTOR_FORECOURT, x, z) || inRing(SEQ_SLAB, x, z))) return; // photos: the Cantor's forecourt lamps stand out by the wings, none on Sequence's slab
    if (type === 'lamp' && CODA?.hole(x, z)) return; // nor on CoDa's stair, tiers or ramp
    if (inRing(AOERC_YARD, x, z) || (type === 'lamp' && inRing(AOERC_PLAZA, x, z))) return; // the pool yard has its own furniture; no lamps in the entry walk
    if (type === 'lamp' && inRing(BRAUN_APRON, x, z)) return; // one stood in the rack row
    if (type === 'lamp' && seqNoLamp(x, z)) return; // photos: none in the Huang court, on the tiers or down in the road cut and dock
    if (type === 'lamp') nightLights.push([x, y ?? groundTop(x, z), z, 17, 8, 0.6]);
    const k = `${Math.floor(x / PC)},${Math.floor(z / PC)}`;
    if (!cellsMap.has(k)) cellsMap.set(k, { cx: (Math.floor(x / PC) + 0.5) * PC, cz: (Math.floor(z / PC) + 0.5) * PC, items: {} });
    const it = cellsMap.get(k).items; (it[type] ??= []).push([m.compose(p.set(x, y ?? groundTop(x, z), z), q.setFromEuler(e.set(0, rot, 0)), one).toArray(), col]);
  };
  const inCore = (x, z) => Math.hypot(x - CORE[0], z - CORE[1]) < CORE_R[1];
  // lanterns along malls, and along walks only where they run between buildings (open lawns like the Oval
  // have few), ~34 m apart on alternating sides
  const nearBld = new Set(), NB = 20;
  for (const { box } of BLD) for (let i = Math.floor((box[0] - 22) / NB); i <= Math.floor((box[2] + 22) / NB); i++)
    for (let j = Math.floor((box[1] - 22) / NB); j <= Math.floor((box[3] + 22) / NB); j++) nearBld.add(i * 100000 + j);
  const besideBuilding = (x, z) => nearBld.has(Math.floor(x / NB) * 100000 + Math.floor(z / NB));
  const mappedLamps = (FURN?.items ?? []).filter(i => FURN.types[i[0]] === 'lamp').map(i => [i[1] / 10, i[2] / 10]);
  const nearMappedLamp = (x, z) => mappedLamps.some(([lx, lz]) => Math.abs(lx - x) < 18 && Math.abs(lz - z) < 18);
  for (const rd of data.roads) {
    const [w, cls] = rd; if (cls !== 0 && cls !== 3) continue;
    const P = pts(rd.slice(2)); let carry = 10, side = 1;
    for (let i = 0; i + 1 < P.length; i++) {
      const [ax, az] = P[i], [bx, bz] = P[i + 1], L = Math.hypot(bx - ax, bz - az); if (L < 0.1) continue;
      for (let t = carry; t < L; t += 34) {
        const x = ax + (bx - ax) * t / L, z = az + (bz - az) * t / L, o = w / 2 + 0.7;
        const lx = x - (bz - az) / L * o * side, lz = z + (bx - ax) / L * o * side; side = -side;
        if (inCore(lx, lz) && !inRing(quad.rings[0], lx, lz) && (cls === 3 || besideBuilding(lx, lz)) && !nearMappedLamp(lx, lz) && !kmcZone(lx, lz)) put('lamp', lx, lz, 0);
      }
      carry = (carry - L) % 34; if (carry < 0) carry += 34;
    }
  }
  for (const [x, z] of KMC_LAMPS) put('lamp', x, z, 0);
  for (const [x, z] of AOERC_LAMPS) put('lamp', x, z, 0);
  // bike racks on their concrete pads, bikes parked nose-in from both sides
  for (const { x, z, tx, tz, nx, nz } of RACK_PADS) {
    const rot = -Math.atan2(tz, tx);
    put('rack', x, z, rot); addSeg(x - tx * 5, z - tz * 5, x + tx * 5, z + tz * 5, 0.6, heightAt(x, z) + 1.1);
    for (let i = 0; i < 13; i++) for (const s of [-1, 1]) if (r() < 0.82) {
      const u = -4.5 + i * 0.75 + (s > 0 ? 0.37 : 0);
      put('bike', x + tx * u + nx * s * 0.75, z + tz * u + nz * s * 0.75, rot + Math.PI / 2 + (r() - 0.5) * 0.12, null, pick(r(), BIKE_COLS));
    }
  }
  // benches around the Oval, backs to the planting, facing the lawn
  const ring = ccw(oval); let acc = 0;
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length], L = Math.hypot(bx - ax, bz - az);
    for (let t = (30 - acc) % 30; t < L; t += 30) {
      const ez = az + (bz - az) * t / L, off = ez < -215 ? 2.9 + Math.min(1, Math.max(0, (-362 - ez) / 16)) * 1.8 : 2.5; // clear of the border hedge (oval-garden.js: 1.7 m deep, 3.5 m across the Palm Drive end)
      const x = ax + (bx - ax) * t / L - (bz - az) / L * off, z = ez + (bx - ax) / L * off;
      if (!(FURN?.items ?? []).some(i => FURN.types[i[0]] === 'bench' && Math.hypot(i[1] / 10 - x, i[2] / 10 - z) < 8)) put('bench', x, z, Math.atan2(ovalC[0] - x, ovalC[1] - z)); // a mapped bench wins
    }
    acc = (acc + L) % 30;
  }
  // Everything OSM maps (tools/build_furniture.py): 1,700 benches, picnic tables, stop signs, signals, lamps, bins,
  // bollards, bike hoops, bus stops, hydrants, blue-light phones, boards and sculptures, where they really stand.
  if (FURN) {
    const SOLID = { picnic: 0.9, sculpture: 0.95, shelter: 0, infoboard: 0.5, bluephone: 0.25, postbox: 0.3 }, TALL = { picnic: 0.8, sculpture: 3, infoboard: 2.2, bluephone: 2.8, postbox: 1.3 };
    for (const [ti, xd, zd, mr, size] of FURN.items) {
      const type = FURN.types[ti], x = xd / 10, z = zd / 10, rot = mr / 1000;
      if (inGse(x, z)) continue;
      if ((type === 'sculpture' && CANTOR_ART(x, z)) || (type === 'bench' && (RODIN_STONE_BENCH(x, z) || DINK_BLOCK(x, z)))) continue;
      if (type === 'sculpture' && Math.hypot(x - 209.2, z + 203.1) < 7) continue; // the bronze in front of Lathrop is modelled in lathrop()
      if (type === 'hoops' && inRing(BRAUN_APRON, x, z)) continue; // Braun's mapped line is the RACK_PADS row now, with its bikes
      if (type === 'hoops' && inRing(BOOK_APRON, x, z)) continue; // mapped across the foot of the Bookstore steps; photos show the racks past the south hedge (RACK_PADS)
      if (type === 'hoops') { // one hoop per two bikes, 0.75 m apart along the rack line
        const n = Math.max(1, Math.round(size / 2)), tx = Math.cos(rot), tz = -Math.sin(rot);
        // a mapped rack whose line (plus parked bikes, 1 m either side) reaches a carriageway or mall is nudged onto the kerbside
        let hx = x, hz = z;
        for (let it = 0; it < 4; it++) {
          let worst = null;
          for (let k = 0; k < n; k++) for (const v of [-1, 0, 1]) {
            const u = (k - (n - 1) / 2) * 0.75, px = hx + tx * u - tz * v, pz = hz + tz * u + tx * v, h = WAY_GRID.hit(px, pz, true);
            if (h && (!worst || h.o > worst.o)) worst = { ...h, qx: px, qz: pz };
          }
          if (!worst) break;
          let dx = worst.qx - worst.px, dz = worst.qz - worst.pz, L = Math.hypot(dx, dz);
          if (L < 0.05) { dx = -tz; dz = tx; L = 1; } // dead on the centreline: step off across the rack
          hx += dx / L * (worst.o + 0.3); hz += dz / L * (worst.o + 0.3);
        }
        for (let k = 0; k < n; k++) { const u = (k - (n - 1) / 2) * 0.75; put('hoop', hx + tx * u, hz + tz * u, rot + Math.PI / 2); }
        continue;
      }
      if (type === 'busstop' && size) { put('shelter', x, z, rot); const c = Math.cos(rot), s = Math.sin(rot); addSeg(x - c * 1.6 - s * 0.7, z + s * 1.6 - c * 0.7, x + c * 1.6 - s * 0.7, z - s * 1.6 - c * 0.7, 0.2, heightAt(x, z) + 2.8); }
      put(type, x, z, rot);
      if (SOLID[type]) addSeg(x, z, x, z, SOLID[type], heightAt(x, z) + TALL[type]);
    }
  }
  // the Burghers of Calais: six figures at street level among Memorial Court's beds
  // (the Burghers of Calais are modelled in landmarks-quad.js)

  const cells = [];
  for (const cell of cellsMap.values()) {
    const g = new THREE.Group(); g.visible = false; scene.add(g); cells.push({ ...cell, g }); (stanfordDebugLayers.props ??= []).push(g);
    for (const [type, list] of Object.entries(cell.items)) {
      const im = new THREE.InstancedMesh(PROTOS[type], PROP_MAT, list.length);
      list.forEach(([mm, col], i) => { im.instanceMatrix.array.set(mm, i * 16); if (col) im.setColorAt(i, col); });
      if (type === 'bike' && !im.instanceColor) im.setColorAt(0, BIKE_COLS[0]);
      im.computeBoundingSphere(); im.userData.type = type; g.add(im);
    }
  }
  { // the Oval's flower clumps: one instanced mesh of their own, drawn in range like any other prop (ground paint carries them beyond)
    const g = new THREE.Group(), [cx, cz] = OVAL_C; g.visible = false; g.add(ovalFlowers({ THREE, heightAt: drawnHeightAt, mat: propMat({ FLOWERS: 1 }) })); scene.add(g);
    cells.push({ cx, cz, g, items: {} }); (stanfordDebugLayers.props ??= []).push(g);
  }
  // Floodlit at night (photos): the church front and Hoover Tower; a low wash around the Quad's arcades.
  const flood = (lat, lon, r, reach, amt) => { const [x, z] = proj(lat, lon); nightLights.push([x, groundTop(x, z), z, r, reach, amt]); };
  flood(37.42685, -122.17036, 58, 46, 0.85); flood(37.42760, -122.16680, 34, 96, 1);
  flood(37.42745, -122.17036, 120, 9, 0.14);
  for (const m of LANDMARKS) if (m.nightLights) nightLights.push(...m.nightLights); // lights the landmark modules hang themselves (Tresidder's string lights)
  bakeNightLights(U, nightLights);
  const RANGE = { flower: 260, lamp: 340, burgher: 300,bench: 220, rack: 170, bike: 150, signal: 300, sculpture: 300, shelter: 240, stop: 200, yield: 200, busstop: 200,
    bluephone: 220, picnic: 200, infoboard: 160, postbox: 140, bin: 130, hoop: 130, hydrant: 120, bollard: 120, drinking: 110 };
  const update = pos => {
    for (const c of cells) {
      const d = Math.hypot(c.cx - pos.x, c.cz - pos.z) - PC * 0.7; // nearest-edge distance of the cell, roughly
      c.g.visible = d < 340 * LOD.props;
      if (c.g.visible) for (const im of c.g.children) im.visible = d < RANGE[im.userData.type] * LOD.props;
    }
  };
  // Sun's depth pass: skip props whose shadow can't land in the view (the box takes in everything behind you too).
  const off = [], sph = new THREE.Sphere();
  update.shadowPass = (on, frustum, reach) => {
    if (!on) { for (const im of off) im.visible = true; off.length = 0; return; }
    for (const c of cells) if (c.g.visible) for (const im of c.g.children) {
      if (!im.visible) continue;
      sph.copy(im.boundingSphere ?? im.geometry.boundingSphere); sph.radius += reach;
      if (im.userData.type === 'flower' || !frustum.intersectsSphere(sph)) { im.visible = false; off.push(im); } // flower clumps are too low to cast (oval-garden.js)
    }
  };
  return update;
}

// Hand-built outdoor landmarks the research located precisely.
function outdoorLandmarks(scene) {
  // (the Claw is modelled in landmarks-campus.js; the Oval's flower garden in oval-garden.js)
}

// ---------------------------------------------------------------- walkable overlay
// Landmark pieces drawn above the terrain (steps, plazas, arcade floors, fountain rims, decks, the Oval's flower bed)
// are not in the height grid, so feet and the bike's wheels sank through them. Their upward-facing triangles are
// rasterised once into a sparse 0.5 m grid of surface heights; a query takes the highest surface no more than a
// step (0.55 m) above the asker's current height, so stairs climb, plaza edges drop, and roofs overhead are ignored.
function walkOverlay(roots) {
  const C = 0.5, cells = new Map(), K = (i, j) => i * 1000003 + j, STEP = 0.55;
  const a = new V3(), b = new V3(), c = new V3(), e1 = new V3(), e2 = new V3(), nm = new V3();
  for (const root of roots) root.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || !o.geometry?.attributes?.position) return;
    o.updateWorldMatrix(true, false);
    const P = o.geometry.attributes.position, I = o.geometry.index, n = I ? I.count : P.count, M = o.matrixWorld;
    for (let t = 0; t + 2 < n; t += 3) {
      a.fromBufferAttribute(P, I ? I.getX(t) : t).applyMatrix4(M); b.fromBufferAttribute(P, I ? I.getX(t + 1) : t + 1).applyMatrix4(M);
      c.fromBufferAttribute(P, I ? I.getX(t + 2) : t + 2).applyMatrix4(M);
      nm.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a)); const L = nm.length();
      if (L < 1e-8 || Math.abs(nm.y) < 0.6 * L) continue; // tops (and undersides) only, no walls
      const det = e1.x * e2.z - e2.x * e1.z; if (Math.abs(det) < 1e-9) continue;
      const i0 = Math.floor(Math.min(a.x, b.x, c.x) / C), i1 = Math.floor(Math.max(a.x, b.x, c.x) / C);
      const j0 = Math.floor(Math.min(a.z, b.z, c.z) / C), j1 = Math.floor(Math.max(a.z, b.z, c.z) / C);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const px = (i + 0.5) * C - a.x, pz = (j + 0.5) * C - a.z, u = (px * e2.z - e2.x * pz) / det, v = (e1.x * pz - px * e1.z) / det;
        if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue;
        const y = a.y + e1.y * u + e2.y * v, dh = y - drawnHeightAt((i + 0.5) * C, (j + 0.5) * C);
        if (dh < 0.03 || dh > 8) continue;
        const k = K(i, j), l = cells.get(k);
        if (!l) cells.set(k, [y]);
        else { const m = l.findIndex(h => Math.abs(h - y) < 0.08); if (m >= 0) l[m] = Math.max(l[m], y); else if (l.length < 6) l.push(y); }
      }
    }
  });
  return { cells: cells.size, at(x, z, y) {
    const l = cells.get(K(Math.floor(x / C), Math.floor(z / C))); if (!l) return -Infinity;
    let best = -Infinity; for (const h of l) if (h <= y + STEP && h > best) best = h; return best;
  } };
}

// ---------------------------------------------------------------- landmark modules
const LANDMARKS = (await Promise.all([['landmarks-quad', import('./landmarks-quad.js')], ['landmarks-campus', import('./landmarks-campus.js')], ['stadium', import('./stadium.js')]].map(([n, load]) =>
  load.then(m => ({ name: n, ...m })).catch(e => { console.warn('landmark module missing', n, e.message); return null; })))).filter(Boolean);

// ---------------------------------------------------------------- the app
const start = (() => { // the front of the Oval, at its Main Quad end, looking down the axis to the church
  const d = [ovalC[0] - churchM[0], ovalC[1] - churchM[1]], L = Math.hypot(...d);
  const p = [ovalC[0] - d[0] / L * 100, ovalC[1] - d[1] / L * 100];
  return { x: p[0], z: p[1], yaw: Math.atan2(d[0], d[1]) };
})();

createApp({
  // the film chain (kit.js LitePipeline): bloom = halation, diffusion = mist, glowKnee = [start, full, everything's share]
  floor: 'none', shade: 0.58, shadeModel: 1, grain: 0.02, bloom: 1, glowKnee: [0.35, 1.1, 0.04], bloomLite: true, diffusion: 0.24, vignette: 0.18, exposure: 1.07,
  grade: { lift: [0.002, 0.007, 0.02], gain: [0.02, 0.008, 0], sat: 1.05 }, // print shoulder + cool toe, warm gain, mid saturation
  fogNear: 200, fogFar: 4000, fogPow: 1.5,
  rig: 0, zoom: 1, pauseMenu: true, bounds: 2400, start, walkSpeed: 4.8, sprintSpeed: 9.5, funWalk: 4.8, funSprint: 12, avatar: 'student', wind: [0.8, 0.5],
  sun: { dir: [-0.5, 0.55, -0.5], extent: SUN_EXTENT, size: 4096 }, // 7 cm texels on High (Q.shadow caps it per tier): eave shadows on walls stay clean-edged
  tod: { hour: 15.5 }, // sky.js: the sun/palette follow a 0-24 h clock (real arc, 21 June); 15:30 = clear, warm afternoon
  palette: { skyTop: '#3b78cc', skyMid: '#8db6e4', horizon: '#efe0c9', floor: '#ffffff', shade: '#7f86bd', sun: '#fff0d6' },
  build({ scene, camera, renderer }) {
    const r = rng(1891);
    const world = { colliders: [], solids: [], noCast: [], height: drawnHeightAt };
    let tStage = performance.now(); { const d = performance.getEntriesByName('data:decode').at(-1); performance.measure('load:prep', { start: d ? d.startTime + d.duration : 0, end: tStage }); } // boot stages: performance.getEntriesByType('measure')
    const stage = n => { const t = performance.now(); performance.measure('load:' + n, { start: tStage, end: t }); tStage = t; };

    // ground
    // ground: 300 m tiles over the LiDAR campus grid, each with a 4 m and a 16 m mesh (skirted so LOD seams
    // never gap), swapped by distance; the 10 m foothills mesh is tucked underneath.
    const TILE = TERRAIN_TILE;
    const tileGeo = (x0, z0, approx) => {
      const n = Math.round(TILE / approx), step = TILE / n, N = n + 3; // whole cells only (+ skirt ring)
      const P = new Float32Array(N * N * 3), Nn = new Float32Array(N * N * 3), I = [];
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const ci = Math.min(n, Math.max(0, i - 1)), cj = Math.min(n, Math.max(0, j - 1)), x = x0 + ci * step, z = z0 + cj * step;
        const skirt = i === 0 || j === 0 || i === N - 1 || j === N - 1, k = (j * N + i) * 3;
        P[k] = x; P[k + 1] = (approx > TERRAIN_STEP && CODA?.hole(x, z) ? Math.min(heightAt(x, z), CODA.g + CODA.FL - 1) : approx > TERRAIN_STEP && seqZone(x, z) ? Math.min(heightAt(x, z), -3) : heightAt(x, z)) - (skirt ? 4 : 0); P[k + 2] = z; // far LOD: tucked under the SEQ stone
        const e = 2, nx = heightAt(x - e, z) - heightAt(x + e, z), nz = heightAt(x, z - e) - heightAt(x, z + e), l = Math.hypot(nx, 2 * e, nz);
        Nn[k] = nx / l; Nn[k + 1] = 2 * e / l; Nn[k + 2] = nz / l;
      }
      for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) { const a = j * N + i; I.push(a, a + N, a + 1, a + 1, a + N, a + N + 1); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Nn, 3)); g.setIndex(I);
      g.computeBoundingSphere(); return g;
    };
    const terrainMesh = (G, step, sink) => {
      const nx = Math.round((G.x1 - G.x0) / step), nz = Math.round((G.z1 - G.z0) / step);
      const geo = new THREE.PlaneGeometry(nx * step, nz * step, nx, nz); geo.rotateX(-Math.PI / 2);
      geo.translate(G.x0 + nx * step / 2, 0, G.z0 + nz * step / 2);
      const gp = geo.attributes.position;
      for (let i = 0; i < gp.count; i++) { const x = gp.getX(i), z = gp.getZ(i); gp.setY(i, heightAt(x, z) - (sink && within(GI, x, z, 12) ? 3 : 0)); }
      geo.computeVertexNormals();
      return geo;
    };
    STADIUM_RINGS = AREAS.stadium[data.areas.stadium.indexOf(stadium)]?.rings ?? null;
    const turfFar = { value: new V3(0, 0, 1e6) }; // nature.js turfFar: where the outer blade ring is
    stage('misc'); const gp = groundPaint(), gm = groundMat(gp, turfFar), mask = { tex: gp.mTex }; stage('groundPaint');
    stanfordDebugLayers.ground = [];
    const outer = outerTerrain({ THREE, scene, material: gm, geo: terrainMesh(GO, 10, true), hidden: (x, z) => within(GI, x, z, 30) }); // under the campus tiles: dropped, it never shows
    world.noCast.push(...outer.meshes); stanfordDebugLayers.ground.push(...outer.meshes);
    const curbs = curbLayer(drawnHeightAt); scene.add(curbs.mesh); world.noCast.push(curbs.mesh); stanfordDebugLayers.curbs = [curbs.mesh];
    const lanes = laneMarkings(drawnHeightAt); scene.add(lanes); world.noCast.push(...lanes.children); stanfordDebugLayers.lanes = lanes.children;
    const tiles = [];
    for (let z0 = GI.z0; z0 < GI.z1 - 1; z0 += TILE) for (let x0 = GI.x0; x0 < GI.x1 - 1; x0 += TILE) {
      const hi = new THREE.Mesh(tileGeo(x0, z0, TERRAIN_STEP), gm);
      hi.visible = false; scene.add(hi); world.noCast.push(hi); stanfordDebugLayers.ground.push(hi);
      tiles.push({ x0, z0, cx: x0 + TILE / 2, cz: z0 + TILE / 2, hi, lo: tileGeo(x0, z0, 16) });
    }
    const loTiles = mergeLoTiles({ THREE, scene, material: gm, tiles, size: TILE }); // far tiles: a draw call per block, not per tile
    world.noCast.push(...loTiles.meshes); stanfordDebugLayers.ground.push(...loTiles.meshes);
    // The terrain's shader is the dearest per pixel in the frame, and three draws opaque things in material order, which put it
    // first: every wall, trunk, leaf card and person in front of it was shaded on top of ground already paid for. Drawn after
    // the other opaque things (leaf cards are 2), the depth test throws those pixels out before they are shaded.
    // Drawn first it lost every depth tie (things laid exactly on it were drawn over it); drawn last it must still lose them.
    for (const m of stanfordDebugLayers.ground) m.renderOrder = 3;
    gm.depthFunc = THREE.LessDepth;
    const terrainLOD = pos => { for (const t of tiles) { const near = Math.hypot(t.cx - pos.x, t.cz - pos.z) < 480; t.hi.visible = near; loTiles.setFar(t, !near); } loTiles.flush(); };

    stage('terrain');
    // buildings from the map, plus the landmarks it can't describe
    B.forEach((b, idx) => b.idx = idx);
    // Landmark modules (landmarks-*.js) model buildings by hand. Each exports `replaces` (OSM ids whose footprints
    // it takes over; those are not extruded) and `build(ctx)` (may return { solids, update(dt, t, st) }).
    const ctx = { CODA, SEQ_PITS, HPX, THREE,scene, U, FOG, SHADOW, CAMFADE, styleMat, mergeGeometries, at, segGeo, heightAt, proj, pts, centroid, signedArea, ccw, inRing,
      bbox, rect, Q, qRect, AXIS, quad, court, courtC, courtLen, courtWid, churchM, B, LIDAR, STYLES, defaultStyle, mergeResearch, addBuilding, offsetRing,
      addSeg, hashOf, col3, world, camera, rng, chunk, tri, walls, cap, hipRect, facadeOf, PLAIN };
    const replaced = new Set(LANDMARKS.flatMap(m => m.replaces ?? []));
    // Footprints that aren't buildings to extrude (research flags): the stadium (drawn as a bowl), Avery's
    // outdoor competition pool, and a co-op mapped twice.
    const SKIP = new Set(['r18564360', 'w232715573', 'r10248811']);
    for (const b of B) {
      if (SKIP.has(b.id) || replaced.has(b.id)) continue;
      const R = STYLES.get(b.id), L = LIDAR?.[b.id];
      const measured = L && L.n_pts > 15 ? (L.roof === 'pitched' ? Math.max(L.h_eave, 3) : L.h_median) : null;
      const S = mergeResearch(defaultStyle(b), R);
      if (L && !R?.roof?.shape) S.roofShape = L.roof === 'flat' ? 'flat' : S.roofShape === 'flat' && L.roof === 'pitched' ? 'hip' : S.roofShape;
      addBuilding(b.rings, b.k === 4 ? (R?.height_m ?? b.h) : measured ?? R?.height_m ?? b.h, S, { id: b.id, idx: b.idx, ground: b.g, base: b.g - 1.5 });
    }
    stage('buildings');
    const lmUpdates = [], lmFrom = scene.children.length; // everything added from here to the building chunks is walkable-checked
    for (const m of LANDMARKS) {
      try { const r = m.build(ctx); if (r?.solids) world.solids.push(...r.solids); if (r?.update) lmUpdates.push(r.update); }
      catch (e) { console.error('landmark module failed', m.name, e); }
    }
    theDish(scene); stage('landmarks');
    const lmRoots = scene.children.slice(lmFrom);
    const mat = buildingMat();
    // landmark meshes: their roofs count for tucking chunk walls
    const I4 = new THREE.Matrix4(), lmRoofs = [];
    for (const r of lmRoots) {
      r.updateMatrixWorld(true);
      r.traverse(o => {
        if (!o.isMesh || o.isInstancedMesh || !o.geometry.attributes.position) return;
        const g = o.geometry, flat = !g.index && g.attributes.normal && o.matrixWorld.equals(I4);
        lmRoofs.push(flat ? g.attributes.position.array : (g.index ? g.toNonIndexed() : g.clone()).applyMatrix4(o.matrixWorld).attributes.position.array);
      });
    }
    tuckWallTops([...chunks.values()], lmRoofs);
    for (const ch of chunks.values()) {
      const g = new THREE.BufferGeometry();
      const names = { P: 'position', N: 'normal', C: 'aCol', T: 'aTrim', Q: 'aGlass', W: 'aWall', F: 'aWin', G: 'aWin2', D: 'aGround' };
      for (const [k, n] of Object.entries(ATTRS)) g.setAttribute(names[k], new THREE.Float32BufferAttribute(ch[k], n));
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mat); scene.add(m); world.solids.push(m); (stanfordDebugLayers.buildings ??= []).push(m);
    }


    // trees: every tree the LiDAR saw (position, height, crown), with Palm Drive's and the inner quad's
    // palms snapped onto their real trunks. Each type is a branching tree generated from foliage-presets.js
    // (tuned in treelab.html); planting scales it to the scanned height and crown. Slots: 0 coast live oak, 4 valley oak,
    // 1 young oak, 5 plane / street tree, 2 eucalyptus, 3 palm, 6/7 undergrowth shrubs (toyon / coyote brush), 8 deodar,
    // 9 redwood / cypress, 10 olive.
    const T = FOLIAGE.trees, proto = (k, v = 0, o = {}) => ({ ...makeTree(T[k], T[k].seeds[v % T[k].seeds.length], { fadeFar: o.bush ? 160 : LEAF_R }), ...o });
    const protos = [proto('oak'), proto('oakSmall'), proto('eucalyptus'), proto('palm', 0, { always: true }), proto('valleyOak'), proto('plane'),
      proto('shrub', 0, { bush: true }), proto('shrubOlive', 0, { bush: true }), proto('cedar'), proto('redwood'), proto('olive')]; // 8: deodars at the sculpture garden
    // Palms: the crown is the same at every age and only the trunk grows, so the one preset is built at three trunk
    // heights (11 short, 3 medium, 12 tall); each palm takes the nearest and is scaled whole, by at most a fifth.
    protos.push(...[T.palm.heightShort, T.palm.heightTall].map((height, i) => ({ ...makeTree(T.palm, T.palm.seeds[(i + 1) % T.palm.seeds.length], { height }), always: true })));
    const PALM_H = 1.15; // scanned palm heights read low (the scan catches few of the thin top fronds): Palm Drive's trunks are taller than the raw numbers
    const palmFor = h => { const k = [11, 3, 12].reduce((a, b) => Math.abs(protos[b].size[0] - h) < Math.abs(protos[a].size[0] - h) ? b : a); return [k, Math.min(1.2, Math.max(0.8, h / protos[k].size[0]))]; };
    // The scan gives each tree a height and a crown, not a species: the shape picks the kind (wide and low: live oak; tall
    // and slim: eucalyptus or a conifer spire), and a slow noise over the map decides between look-alikes, so species
    // come in groves and rows the way they were planted, not as salt and pepper.
    const lat = (i, j) => hashOf(i * 127.1 + j * 311.7 + 0.37), sm = t => t * t * (3 - 2 * t);
    const grove = (x, z, S) => { const u = x / S, v = z / S, i = Math.floor(u), j = Math.floor(v), a = sm(u - i), b = sm(v - j);
      return (lat(i, j) * (1 - a) + lat(i + 1, j) * a) * (1 - b) + (lat(i, j + 1) * (1 - a) + lat(i + 1, j + 1) * a) * b; };
    const speciesOf = (x, z, h, crown, i) => {
      const slim = crown / h, g = grove(x, z, 170), g2 = grove(x + 900, z - 400, 90), u = hashOf(i + 0.5);
      if (h > 21 && slim < 0.3) return g < 0.62 ? 2 : 9; // the tall ones: eucalyptus groves, redwood groves
      if (h > 13 && slim < 0.2) return g < 0.4 ? 2 : 9; // slim spires: cypress, incense cedar, young redwoods
      if (crown > 5) return slim > 0.62 || g2 + (u - 0.5) * 0.3 < 0.5 ? 0 : 4; // big crowns: live oak, the taller ones valley oak in places
      if (h < 6.5 && crown > 2 && g2 > 0.62) return 10; // low and round: olives
      return g2 + (u - 0.5) * 0.35 < 0.5 ? 1 : 5;
    };
    stage('tuck+chunks');
    const trees = forest(scene, protos, world.noCast, renderer); stage('forest');
    const lidarTrees = TREES;
    const cellOf = (x, z) => `${Math.floor(x / 10)},${Math.floor(z / 10)}`, byCell = new Map();
    lidarTrees.forEach((t, i) => { const k = cellOf(t[0], t[1]); if (!byCell.has(k)) byCell.set(k, []); byCell.get(k).push(i); });
    // Palm Drive (and the Inner Quad circles) are palms: every scanned tree within 7 m of a palm-row point
    // becomes a palm; rows with no scanned tree nearby get a planted one.
    const palmAt = new Set();
    for (const [i, [tx, tz]] of GYM_TREES.entries()) { trees.plant(i % 2 ? 1 : 5, tx, tz, 0.7, 1.05, i * 1.9, 9, 3); addSeg(tx, tz, tx, tz, 0.3, heightAt(tx, tz) + 4); }
    for (const [px, pz] of [...pts(data.palms), ...PLANTERS, ...AFDC_PALMS, ...KMC_PALMS, ...GYM_PALMS]) {
      let found = false;
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const i of byCell.get(cellOf(px + dx * 10, pz + dz * 10)) ?? [])
        if (Math.hypot(lidarTrees[i][0] - px, lidarTrees[i][1] - pz) < 7) { palmAt.add(i); found = true; }
      if (!found && !OSM_TREES.some(o => Math.hypot(o[0] - px, o[1] - pz) < 7)) { const [pk, ps] = palmFor(14.5 + 3 * hashOf(px * 7 + pz)); trees.plant(pk, px, pz, ps, ps, r() * 6.28, 17, 5); addSeg(px, pz, px, pz, 0.6, heightAt(px, pz) + 10); } // the map's own palm wins
    }
    lidarTrees.forEach(([x, z, h, crown], i) => {
      const v = hashOf(i + 0.5) < 0.5, k = palmAt.has(i) || PINNED.get(lidarTrees[i]) === 2 ? 3 : PNG_CEDAR(x, z, h) ? 8 : speciesOf(x, z, h, crown, i), [ph, pc] = protos[k].size;
      const sxz = Math.min(3, Math.max(0.4, k === 3 ? 1 : crown / pc)), sy = Math.min(3, Math.max(0.4, h / ph));
      if (k === 3) { const [pk, ps] = palmFor(h * PALM_H); trees.plant(pk, x, z, ps, ps, hashOf(i) * 6.28, h, Math.max(crown, 1.5)); }
      else trees.plant(k, x, z, sxz, sy, hashOf(i) * 6.28, h, Math.max(crown, 1.5));
      addSeg(x, z, x, z, Math.min(1.2, 0.3 + crown * 0.06), heightAt(x, z) + h * 0.45); // trunk only: swing through the crown
      // undergrowth: none on mown lawns, 0-2 at the canopy edge elsewhere (no continuous shrub layer under trees)
      if (k === 3 || crown < 2.5) return;
      const lawn = gp.lushAt(x, z) > 0.5, u = hashOf(i + 0.3), n = lawn ? 0 : u < 0.35 ? 0 : u < 0.8 ? 1 : 2;
      for (let j = 0; j < n; j++) {
        const a = hashOf(i * 7 + j) * 6.28, dd = crown * (0.45 + 0.45 * hashOf(i * 13 + j)), bx = x + Math.cos(a) * dd, bz = z + Math.sin(a) * dd;
        if (!gp.soft(bx, bz)) continue;
        const s = 0.7 + 0.7 * hashOf(i * 3 + j);
        trees.plant(hashOf(i * 5 + j) < 0.6 ? 6 : 7, bx, bz, s * 1.2, s, a);
      }
    });

    // mapped trees the scan missed (often palms, whose narrow crowns the crown finder skips): typical sizes per kind
    OSM_ONLY.forEach(([x, z, kind], i) => {
      const [k, h, crown] = kind === 2 ? [3, 13, 4] : kind === 1 ? [2, 14, 3.2] : [hashOf(i + 0.7) < 0.5 ? 1 : 5, 8, 3.6], [ph, pc] = protos[k].size;
      if (k === 3) { const [pk, ps] = palmFor(h); trees.plant(pk, x, z, ps, ps, hashOf(i + 0.2) * 6.28, h, crown); }
      else trees.plant(k, x, z, crown / pc, h / ph, hashOf(i + 0.2) * 6.28, h, crown);
      addSeg(x, z, x, z, k === 3 ? 0.6 : 0.5, heightAt(x, z) + h * 0.45);
    });
    for (const [x, z, s, a] of stadShrubs(hashOf)) trees.plant(hashOf(x) < 0.6 ? 6 : 7, x, z, s * 1.2, s, a); // the clipped shrubs on the stadium's berm

    // GSE courtyard (McCarthy 2025 photos, ed.stanford.edu site plan): columnar young ginkgos at the Forum and on the
    // Raikes terrace, young live oaks in the beds along the walk, low silver shrubs in every bed.
    { const [ph, pc] = protos[1].size, young = (u, v, h, cr, k = 1) => { const [x, z] = GSE_XY(u, v); trees.plant(k, x, z, cr / pc, h / ph, hashOf(u * 3 + v) * 6.28, h, cr); addSeg(x, z, x, z, 0.15, heightAt(x, z) + 2.4); };
      for (const [u, v] of [[184.6, 107.7], [186.3, 110.9], [192.5, 109.4], [198.6, 107.7], [200.4, 110.9]]) young(u, v, 7.8, 1.5, 5);
      for (const u of [186, 192.5, 199]) for (const v of [136, 141.5]) young(u, v, 8.2, 1.5, 5);
      for (const [u, v] of [[185.5, 119], [185.5, 125.5], [199.5, 119], [199.5, 125.5], [208.5, 111], [215, 111], [208.5, 126.2], [215, 126.2], [173, 111], [178, 111], [173, 126.2], [178, 126.2], [164.7, 111], [164.7, 127.5]]) young(u, v, 6.4 + hashOf(u + v) * 1.2, 2.5, u > 190 ? 1 : 5);
      for (const [u0, u1, v0, v1] of GSE_BEDS) for (let u = u0 + 1; u < u1 - 0.5; u += 2.1) for (const v of [v0 + 0.8, v1 - 0.8]) { const [x, z] = GSE_XY(u, v), s = 0.42 + hashOf(u * v) * 0.2; trees.plant(hashOf(u + v * 3) < 0.5 ? 6 : 7, x, z, s * 1.2, s, hashOf(u - v) * 6.28); }
    }

    // Arrillaga Dining: shrubs in the beds by the entrance walk, the hedge along the south side of the bike plaza and the plantings on the patio
    { const shrub = (u, v, s) => { const [x, z] = AFDC_XY(u, v); trees.plant(hashOf(u * 3 + v) < 0.6 ? 6 : 7, x, z, s * 1.2, s, hashOf(u + v * 7) * 6.28); };
      for (const [u0, u1, v0, v1] of AFDC_BEDS) for (let u = u0 + 0.9; u < u1 - 0.3; u += 2) for (let v = v0 + 0.9; v < v1 - 0.3; v += 2) shrub(u, v, 0.42 + hashOf(u * v) * 0.2);
      for (let u = -38.5; u < -27; u += 1.6) shrub(u, 28.1, 0.62 + hashOf(u) * 0.12);
      for (let u = -16; u < 19; u += 1.9) shrub(u, 28.1, 0.42 + hashOf(u * 2) * 0.2);
    }

    // The grove round Windhover and the sculpture garden. The scan keeps its crowns here (PNG_GROVE); these fill the gaps it
    // missed in the closed canopy (positions read off Esri z20, sizes from their scanned neighbours). West of Windhover the
    // young ginkgos stay slim, and the courtyard tree stays small and quiet.
    { const oak = (x, z, h, cr) => { const v = hashOf(x * 3 + z) < 0.5, k = cr > 5 ? (v ? 0 : 4) : (v ? 1 : 5), [ph, pc] = protos[k].size; trees.plant(k, x, z, cr / pc, h / ph, hashOf(x + z * 7) * 6.28, h, cr); addSeg(x, z, x, z, 0.3 + cr * 0.05, heightAt(x, z) + h * 0.45); };
      for (const [x, z, h, cr] of [[-311, 243, 12, 5.5], [-306, 262, 13, 5], [-283, 252, 11, 5], [-278, 262, 10.5, 4.5], [-284, 262, 13, 4], [-284, 275, 12, 4.5], [-318, 282, 13, 6], [-329, 281, 12, 5], [-322, 293, 14, 5.5], [-336, 322, 11, 5.5],
        [-345, 272, 12, 5.5], [-341, 296, 12, 5.5], [-346, 310, 12, 5], [-368, 311, 11, 4.5], [-357, 243, 8.5, 4], [-342, 246, 9, 4.5], [-358, 283, 11, 4.5],
        [-288, 319, 13, 5.5], [-284, 306, 12, 5], [-286, 338, 12, 5], [-276, 300, 10, 4], [-318, 262, 12, 5], [-326, 240, 12, 5], [-305, 238, 10, 5], [-333, 303, 12, 5]]) oak(x, z, h, cr);
      const WH = (u, v) => [-369.25 + u * 0.23 + v * 0.9732, 266 - u * 0.9732 + v * 0.23];
      for (const u of [-5.5, 3.5, 9, 14, 20]) { const [x, z] = WH(u, -8.6); oak(x, z, 6.2 + hashOf(u) * 1.2, 1.5); }
      { const [x, z] = WH(13.2, -0.25); oak(x, z, 4.6, 1.6); }
      for (let i = 0; i < 170; i++) { const x = -356 + hashOf(i * 3 + 0.1) * 90, z = 228 + hashOf(i * 3 + 0.2) * 120; // understory, off the clearing and its paths
        if (!inRing(PNG_GARDEN, x, z) || inRing(PNG_PLAZA, x, z) || PNG_PATHS.some(p => p.some((a, j) => j && Math.hypot(x - (a[0] + p[j - 1][0]) / 2, z - (a[1] + p[j - 1][1]) / 2) < Math.hypot(a[0] - p[j - 1][0], a[1] - p[j - 1][1]) / 2 + 1.5))) continue;
        const s = 0.32 + hashOf(i * 3 + 0.3) * 0.32; trees.plant(hashOf(i) < 0.6 ? 6 : 7, x, z, s * 1.2, s, hashOf(i * 7) * 6.28); }
    }

    // Huang's east garden: a grid of olives on decomposed granite; shrubs on alternate court terraces, the road-edge
    // hedge and the bank beside the dock (Esri imagery)
    // Terman Park's young planted trees, along the walk above the terrace and on the south-west lawn (photos; placed by eye from Esri imagery)
    { const [ph, pc] = protos[1].size;
      for (const [u, v] of [[-22, -17.8], [-12, -17], [-2, -16.4], [8, -15.9], [-26, -27.5], [-15, -26.5], [-4, -25.5], [7, -24.5], [-27, 14], [-33, 19], [-24, 21], [-34, 9]]) {
        const [x, z] = TERMAN_XY(u, v), h = 5 + hashOf(u * 3 + v) * 1.4, cr = 1.9;
        trees.plant(1, x, z, cr / pc, h / ph, hashOf(u + v) * 6.28, h, cr); addSeg(x, z, x, z, 0.2, groundTop(x, z) + 2.4);
      } }
    { const [ph, pc] = protos[1].size, shrub = (u, v, s) => { const [x, z] = SEQ_FRAME(u, v); trees.plant(hashOf(u * 3 + v) < 0.6 ? 6 : 7, x, z, s * 1.2, s, hashOf(u + v * 7) * 6.28); };
      for (const u of [63, 68.5, 74, 90, 94.5]) for (const v of [115, 120.5, 126, 131.5, 136]) { const [x, z] = SEQ_FRAME(u, v), h = 4.2 + hashOf(u * v) * 1.2, cr = 2.1;
        trees.plant(1, x, z, cr / pc, h / ph, hashOf(u + v) * 6.28, h, cr); addSeg(x, z, x, z, 0.3, groundTop(x, z) + 2.4); }
      for (const [u, v] of [[58, 94], [66, 96], [72, 92.5]]) { const [x, z] = SEQ_FRAME(u, v); trees.plant(1, x, z, 3 / pc, 7.5 / ph, u, 7.5, 3); addSeg(x, z, x, z, 0.3, groundTop(x, z) + 4); } // the grove south of the grass tiers
      for (let u = 52; u < 77; u += 2.9) for (const v of [92, 95.5, 99]) shrub(u + (v % 2), v, 0.9);
      for (let u = 55; u < 77; u += 7) { const [x, z] = SEQ_FRAME(u, 72); trees.plant(1, x, z, 1.9 / pc, 5.2 / ph, u, 5.2, 1.9); addSeg(x, z, x, z, 0.25, groundTop(x, z) + 3); } // young trees in the north beds
      if (CODA) { // CoDa's court: young trees at the stair foot, on the tiers and by the Hive, shrubs in the mulch (Damonte N79, N70; e-architect 11, 12)
        const { pol, e, e0, A1 } = CODA, PIa = Math.PI;
        const young = (u, v, h, cr) => { const [x, z] = CODA_P(u, v); trees.plant(1, x, z, cr / pc, h / ph, u * 7.1, h, cr); addSeg(x, z, x, z, 0.25, groundTop(x, z) + 2.6); };
        const bush = (u, v, s) => { const [x, z] = CODA_P(u, v); trees.plant(hashOf(u * 3 + v) < 0.6 ? 6 : 7, x, z, s * 1.2, s, hashOf(u + v * 7) * 6.28); };
        young(-6, -2, 6.2, 2.1);
        for (const [a, off, h] of [[0.42, 1.1, 5.4], [0.5, 3.5, 6], [0.62, 6.2, 6.6]]) { const A = PIa + a; if (e0(A) + off < e(A, 3)) young(...pol(A, e0(A) + off), h, 2); }
        young(-29.2, -14, 5.2, 1.9); young(-30.6, -3, 4.8, 1.8);
        for (let a = PIa + 0.2; a < A1 - 0.03; a += 0.075) for (const off of [1.1, 3.5, 6.2]) if (e0(a) + off < e(a, 3) - 0.3) bush(...pol(a, e0(a) + off + (hashOf(a * 11 + off) - 0.5) * 0.8), 0.65 + hashOf(a + off) * 0.45);
        for (let v = -18; v < 6; v += 2.7) bush(CODA.uB(v) - 1.2, v, 0.75);
        for (let v = -42; v < 5; v += 8.5) bush(-38.4 - hashOf(v) * 3, v, 0.45 + hashOf(v * 3) * 0.25); // the bank south of the ramp: low drought planting (N70), so the dip reads from the lawn
        for (let u = -14; u < 5; u += 3.2) bush(u, -41.5 + hashOf(u) * 1.6, 0.8); // and the bed west of the lobe
      }
      for (let u = 36; u < 77; u += 2.4) shrub(u, 68.1, 0.5); // clipped row behind the wall-top rail
      for (let v = 158; v < 165; v += 3) for (let u = 62; u < 70; u += 3) shrub(u, v, 1.1);
      for (let v = 153.5; v < 165; v += 3.2) for (let u = 100; u < 108.5; u += 3.2) shrub(u, v, 1.1);
      for (let u = 61; u < 109; u += 2.8) if (u < 79 || u > 88) shrub(u, 137.4, 0.85);
      { // the sunken courts' planting, trunks read from Esri z20. Shriram: slim young trees (Bora 03; species not known). Kresge: tall deciduous trees rising past the rail (Commons March 2012), species not known
        const yt = (u, v, h, cr) => { const [x, z] = SEQ_FRAME(u, v); trees.plant(1, x, z, cr / pc, h / ph, u * 7.1, h, cr); addSeg(x, z, x, z, 0.25, groundTop(x, z) + 3); };
        for (const [u, v, h, cr] of [[-79.6, 35.7, 10.5, 2.5], [-73.4, 37.2, 9, 2.4], [-79.6, 43.9, 9.5, 2.4], [-74.6, 44.3, 10.5, 2.5], [-80.8, 31.25, 11.5, 2.6], [-71.2, 31.25, 11, 2.5]]) yt(u, v, h, cr);
        for (const [u, v, h, cr] of [[77.1, 192.5, 11, 3.4], [77.1, 197.5, 8, 2.6], [84.3, 199.3, 13, 4], [88.2, 197.1, 10, 3.4], [88.9, 187.5, 12, 3.6]]) yt(u, v, h, cr);
        for (let i = 0; i < 14; i++) shrub(75.8 + hashOf(i * 2.1) * 16, 185 + hashOf(i * 5.3) * 17.6, 0.6 + hashOf(i * 9.1) * 0.5);
        for (let a = 0; a < 6.28; a += 0.3) for (const R of [0.9, 0.55]) if (-52 + 7.6 * R * Math.cos(a + R) > -54.8) shrub(-52 + 7.6 * R * Math.cos(a + R), 38.2 + 7 * R * Math.sin(a + R), 0.75 + hashOf(a * 5 + R) * 0.5); // Shriram's oval garden, sage and lavender in the photos (Bora 03)
        yt(-53, 37, 7.5, 2.8);
      }
    }

    stage('plant');
    // grass everywhere the map says is open ground: green on irrigated lawns, gold on the hills
    const maskU = { uMaskTex: { value: gp.mTex }, uMaskRect: { value: new V3(GX0, GZ0, GS) }, uMaskM: { value: gp.mmTex }, uRectM: { value: gp.rectM } };
    const maskField = { // presence: the campus mask, the 1 km window over it; the sample's lush is kept for lushField
      uniforms: maskU,
      glsl: name => /* glsl */`uniform sampler2D uMaskTex, uMaskM; uniform vec3 uMaskRect, uRectM;
        ${LOCAL_W}
        float gLushRaw;
        float ${name}(vec2 p){ // no blades on steep cuts (drawn as retaining walls); terrainH is the height field's, emitted first
          vec2 uv = (p - uMaskRect.xy) / uMaskRect.z, um = (p - uRectM.xy) / uRectM.z; float wm = localW(um);
          vec4 m = any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0))) ? vec4(1.0, 0.0, 0.0, 1.0) : texture2D(uMaskTex, uv);
          gLushRaw = m.g; if (wm > 0.0) m.r = mix(m.r, texture2D(uMaskM, um).r, wm);
          if (m.r < 0.5) return 0.0; // paving, water, buildings: nothing more to work out
          float h = terrainH(p); gTurfGrad = vec2(terrainH(p + vec2(0.6, 0.0)) - h, terrainH(p + vec2(0.0, 0.6)) - h) / 0.6; // (nature.js: the dabs are lit as this slope is)
          return m.r * smoothstep(0.95, 0.6, length(gTurfGrad)); }\n`,
    };
    const lushField = { glsl: name => `float ${name}(vec2 p){ return gLushRaw; }\n` };
    const turf = { height: heightField, mask: maskField, lush: lushField };
    // Grass shape, light and density live in foliage-presets.js (tuned in grasslab.html): opaque brush dabs in the
    // ground's own paint, grouped in clumps, mown lawns vs dry fields. A dense near ring, and a sparse ring of larger
    // dabs around it that carries the field out.
    const blades = grassLayer(FOLIAGE.grass, turf, 'near'), far = grassLayer(FOLIAGE.grass, turf, 'far');
    scene.add(blades, far); world.noCast.push(blades, far);
    stanfordDebugLayers.grass = [blades, far];
    const GRASS_AHEAD = [FOLIAGE.grass.near.radius * 0.45, FOLIAGE.grass.far.radius * 0.62]; // the rings sit ahead of the view: few dabs behind the camera

    stage('grass');
    const propsUpdate = streetProps(scene);
    const odFrom = scene.children.length; outdoorLandmarks(scene); stage('props');
    // Every material exists by now: hand the shaders to the driver, which compiles them on its own threads while the rest of the
    // world is built here (kit.js waits for them before the first frame). Into a render target, as the scene is drawn (kit.js).
    { const rt = new THREE.WebGLRenderTarget(1, 1); renderer.setRenderTarget(rt); renderer.compile(scene, camera); renderer.setRenderTarget(null); rt.dispose(); stage('compileStart'); }
    { // flat surfaces: building chunks, then every landmark mesh (they win ties)
      const t0 = performance.now(), srcs = stanfordDebugLayers.buildings.map(m => ({ P: m.geometry.attributes.position.array, N: m.geometry.attributes.normal.array, double: true, geo: m.geometry }));
      const meshes = [], uses = new Map();
      for (const r of [...lmRoots, ...scene.children.slice(odFrom)]) r.traverse(o => {
        if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || !o.geometry?.attributes?.position) return;
        meshes.push(o); uses.set(o.geometry, (uses.get(o.geometry) ?? 0) + 1);
      });
      const worldSrc = (o, extra) => {
        o.updateWorldMatrix(true, false);
        const g = o.geometry, pa = g.attributes.position, na = g.attributes.normal, M = o.matrixWorld;
        if (M.equals(I4)) return { P: pa.array, N: na?.array, geo: g, ...extra };
        const P = new Float32Array(pa.array), N = na ? new Float32Array(na.array) : null, v = new V3(), nm = new THREE.Matrix3().getNormalMatrix(M);
        for (let i = 0; i < P.length; i += 3) {
          v.fromArray(P, i).applyMatrix4(M).toArray(P, i);
          if (N) v.fromArray(N, i).applyMatrix3(nm).toArray(N, i);
        }
        return { P, N, L: pa.array, inv: new THREE.Matrix3().setFromMatrix4(M).invert().elements, geo: g, ...extra };
      };
      for (const o of meshes) {
        const mats = [o.material].flat(), g = o.geometry, pa = g.attributes.position;
        if (mats.some(m => m.transparent || !m.depthWrite) || g.morphAttributes.position || pa.isInterleavedBufferAttribute || pa.itemSize !== 3) continue;
        const shared = uses.get(g) > 1; // one geometry drawn in several places: it covers, but can't move for all of them
        if (g.index && !shared) { o.geometry = g.toNonIndexed(); g.dispose(); }
        if (o.geometry.index) continue;
        srcs.push(worldSrc(o, { fixed: shared, rigid: true, double: mats.some(m => m.side === THREE.DoubleSide) }));
      }
      // again on the moved faces: a face stepped back can land a few cm in front of the next one behind it
      const t1 = performance.now(), sig = coplanarSig(srcs), bake = PACK.BOOT?.coplanar, baking = new URLSearchParams(location.search).has('bake');
      let moved = new Set();
      if (bake && bake.sig === sig && !baking) moved = replayCoplanar(srcs, bake);
      else {
        const log = [], ends = [];
        for (let pass = 0; pass < 3; pass++) { const m = separateCoplanar(srcs, 0.08, log); ends.push(log.length); if (!m.size) break; for (const s of m) moved.add(s); }
        if (baking) window.__bootBake = { sig, ...coplanarRuns(log, ends) }; // tools/bake_boot.mjs collects this
        else if (PACK.source === 'pack') console.info(`[boot] ${bake ? 'data/pack/boot.tpk.gz is stale' : 'no data/pack/boot.tpk.gz'}: the building faces were separated the slow way. Run node tools/bake_boot.mjs`);
      }
      for (const s of moved) { s.geo.attributes.position.needsUpdate = true; s.geo.computeBoundingSphere(); s.geo.boundingBox = null; }
      if (/[?&]bake/.test(location.search)) window.__bootAfter = coplanarSig(srcs); // ?bake and ?bakecheck: what the faces came to (the bake tool compares the two)
      performance.measure('load:separateCoplanar', { start: t0, end: performance.now(), detail: { prep: t1 - t0, baked: !!(bake && bake.sig === sig && !baking) } });
      const t2 = performance.now(); gp.noGrass(srcs); performance.measure('load:noGrass', { start: t2, end: performance.now() });
    }
    tStage = performance.now(); const walk = walkOverlay([...lmRoots, ...scene.children.slice(odFrom)]); stage('walkOverlay');
    // feet and wheels pass their current height (y): they stand on landmark surfaces within a step of it
    // every drawn building triangle: walls collide by height, roofs/ledges/stairs are walkable, rays find real geometry
    // Lines and posts placed without a height (landmark outlines, columns, piers) stop as high as what's drawn on
    // them, a piece at a time: left at Infinity they were invisible walls all the way up into the sky. Nothing
    // drawn there (a hedge or rail drawn elsewhere): waist height. (Answered with the index, by its worker.)
    const openSegs = segs.filter(s => s[5] === Infinity), probes = [];
    const pieces = (s, fn) => { const [ax, az, bx, bz, r] = s, n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 4));
      for (let k = n - 1; k >= 0; k--) fn(ax + (bx - ax) * k / n, az + (bz - az) * k / n, ax + (bx - ax) * (k + 1) / n, az + (bz - az) * (k + 1) / n, r, k); };
    for (const s of openSegs) pieces(s, (x0, z0, x1, z1, r) => probes.push(x0, z0, x1, z1, r));
    SOLID = solidIndex([...world.solids.filter(m => m.material === mat), ...lmRoots], new Float64Array(probes), tops => {
      let i = 0;
      for (const s of openSegs) pieces(s, (x0, z0, x1, z1, r, k) => {
        let top = tops[i++];
        if (top === -Infinity) top = heightAt((x0 + x1) / 2, (z0 + z1) / 2) + 1.2;
        if (k) addSeg(x0, z0, x1, z1, r, top); else { s[2] = x1; s[3] = z1; s[5] = top; }
      });
    }, { x: start.x, z: start.z, r: 80 });
    stage('solidIndex');
    // Water (water.js). The landmark modules have registered their fountains and pools; the mapped ponds join them
    // (PONDS; the Claw's outline is its preset). Where a body is drawn over level terrain (dig: the Avery Recreation
    // Pool) its floor is the ground you stand on: the mover swims there.
    for (const p of PONDS) addWaterQuad(p.r, { y: p.y - 0.04, depth: 0.36, floor: '#a9c6c4' });
    addWaterQuad(AVERY_POOL, { y: AVERY_Y + 0.04, depth: 2.1, kind: 1, dig: true, floor: '#e9f3f1', lanes: { w: 22.9 / 9, along: 'u', half: 0.13 } });
    const water = createWater({ scene, noCast: world.noCast });
    world.water = (x, z) => water.at(x, z); // kit.js: { y: surface, depth, deep } or null
    const groundAt = (x, z) => { const b = water.at(x, z); return b?.dig ? b.bottom : drawnHeightAt(x, z); };
    world.height = (x, z, y) => {
      if (y === undefined) { const b = water.at(x, z), g = drawnHeightAt(x, z); return b?.dig ? Math.max(g, b.y) : g; }
      return Math.max(groundAt(x, z), walk.at(x, z, y), SOLID.surfaceAt(x, z, y));
    };
    world.ceiling = (x, z, y0, y1) => SOLID.ceilingAt(x, z, y0, y1);
    world.raycast = (o, d, far) => SOLID.raycast(o, d, far);
    // web anchors on trees: one point at the very top of each real tree (not shrubs), in a 20 m hash
    const TOPS = new Map(), TK = (i, j) => i * 100003 + j;
    for (const st of trees.sets) if (!st.bush) for (const it of st.items) {
      const top = it.bm[13] + it.bm[5], k = TK(Math.floor(it.x / 20), Math.floor(it.z / 20));
      if (top - heightAt(it.x, it.z) < 6) continue;
      (TOPS.get(k) ?? TOPS.set(k, []).get(k)).push([it.x, top, it.z]);
    }
    world.treeTops = (x, z, r) => {
      const out = [], n = Math.ceil(r / 20), ci = Math.floor(x / 20), cj = Math.floor(z / 20);
      for (let i = ci - n; i <= ci + n; i++) for (let j = cj - n; j <= cj + n; j++) for (const t of TOPS.get(TK(i, j)) ?? []) out.push(t);
      return out;
    };
    scene.add(birds({ count: 40, center: [courtC[0], courtC[1]], spread: 500, y: [30, 75], radius: [20, 70] }));

    let curbsReady = false; // the first update builds every tile in range at once
    world.collide = collide; // player.js: checks the called bike's parking spot against walls and trunks
    const look = new V3(), nearAhead = new V3(), farAhead = new V3(), nearC = new V3(), feet = [];
    world.update = (dt, t, st) => {
      stanfordDebug.pos = st.pos;
      if (!st.swept) collide(st.pos);
      camera.getWorldDirection(look); look.y = 0; look.normalize();
      nearAhead.copy(look).multiplyScalar(GRASS_AHEAD[0]); farAhead.copy(look).multiplyScalar(GRASS_AHEAD[1]); nearC.copy(st.pos).add(nearAhead);
      blades.userData.follow(st.pos, nearAhead); far.userData.follow(st.pos, farAhead, nearC);
      { // what presses the grass: the shoes (on foot), the bike's two wheels (ridden or parked)
        const pl = window.triton.player, bk = pl?.bike; feet.length = 0;
        if (!pl?.riding) { const lf = pl?.avatar?.legs?.feet; if (lf?.[0]?.w && Math.hypot(lf[0].w.x - st.pos.x, lf[0].w.z - st.pos.z) < 1.5) feet.push([(lf[0].w.x + lf[1].w.x) / 2, (lf[0].w.z + lf[1].w.z) / 2], [lf[0].w.x, lf[0].w.z], [lf[1].w.x, lf[1].w.z]); else feet.push([st.pos.x, st.pos.z]); } // player.js plants the feet at world points
        if (bk && bk.pop > 0.5) { const fx = Math.sin(bk.yaw) * 0.53, fz = Math.cos(bk.yaw) * 0.53; feet.push([bk.x + fx, bk.z + fz], [bk.x - fx, bk.z - fz]); }
        blades.userData.tread(dt, feet);
      }
      trees.refresh(st.pos); propsUpdate(st.pos); terrainLOD(st.pos); gp.update(st.pos); lanes.userData.update(st.pos); curbs.update(st.pos, !curbsReady); curbsReady = true;
      for (const u of lmUpdates) u(dt, t, st);
      warmDraws();
    };
    // First-draw stalls. A compiled program still costs the driver a pipeline build the first time it draws in a given
    // target (measured: about a second in a frame, on a busy GPU, when the first coloured bike came into view, and again
    // for its shadow). So after the first frames every kind of thing in the scene (material x plain / instanced /
    // coloured instances / skinned x vertex layout) is drawn once, three vertices into one scissored pixel of the same
    // targets, a few kinds a frame: the stalls happen in the first seconds, a few ms at a time, not mid-ride.
    // `?nowarm` in the URL turns it off (for comparing).
    const warm = { main: null, depth: null, queue: null, kinds: null, frame: 0, off: new URLSearchParams(location.search).has('nowarm') };
    scene.onBeforeRender = (r, s, cam, rt) => { // where the scene really goes: the post chain's target, and the sun's depth target with its material
      if (s !== scene || !rt) return;
      if (scene.overrideMaterial) { warm.depth ??= { cam, rt, mat: scene.overrideMaterial }; warm.shadowTex = U.uShadowMap.value; } else if (cam === camera) warm.main ??= { cam, rt };
    };
    const kindOf = o => (o.isInstancedMesh ? 1 : 0) | (o.instanceColor ? 2 : 0) | (o.isSkinnedMesh ? 4 : 0);
    const standIn = o => { // the same object, drawn as one triangle (one instance), wherever the camera looks
      const p = Object.create(o), g = Object.create(o.geometry); g.drawRange = { start: 0, count: 3 };
      p.geometry = g; p.visible = true; p.frustumCulled = false; p.children = []; if (o.isInstancedMesh) p.count = 1;
      return p;
    };
    const drawOnce = (W, list, mat) => {
      const st = Object.create(scene), rt0 = renderer.getRenderTarget(), ac = renderer.autoClear; st.children = list; st.overrideMaterial = mat;
      W.rt.scissor.set(0, 0, 1, 1); W.rt.scissorTest = true; renderer.autoClear = false;
      renderer.setRenderTarget(W.rt); renderer.render(st, W.cam);
      W.rt.scissorTest = false; W.rt.scissor.set(0, 0, W.rt.width, W.rt.height); renderer.autoClear = ac; renderer.setRenderTarget(rt0);
    };
    const warmDraws = () => {
      if (warm.off || !warm.main || ++warm.frame < 4) return;
      if (warm.depth && U.uShadowMap.value !== warm.shadowTex) return; // a new shadow map (the tier changed) that nothing has been drawn into yet: sampling it is an error
      if (!warm.queue) { // one object for each kind: the one with the fewest vertices (its buffers go up with it)
        const by = new Map(), kinds = new Map();
        scene.traverse(o => {
          if (!o.isMesh || !o.geometry?.attributes?.position || !o.material) return;
          const k = kindOf(o), key = [o.material].flat().map(m => m.uuid).join() + ':' + k + ':' + Object.keys(o.geometry.attributes).sort().join(), n = o.geometry.attributes.position.count, e = by.get(key);
          if (!e || n < e.n) by.set(key, { o, n });
          const d = kinds.get(k); if (!d || n < d.n) kinds.set(k, { o, n });
        });
        warm.queue = [...by.values()].map(e => e.o); warm.kinds = [...kinds.values()].map(e => e.o);
      }
      if (warm.kinds && warm.depth) { drawOnce(warm.depth, warm.kinds.map(standIn), warm.depth.mat); warm.kinds = null; return; }
      if (warm.queue.length) drawOnce(warm.main, warm.queue.splice(0, 3).map(standIn), null);
      else if (!warm.kinds) { warm.off = true; scene.onBeforeRender = () => {}; }
    };
    // Everything that reads the chunks whole (tucking, coplanar, grass, collision) is done: split them for drawing (far-lod.js).
    // Camera collision: the chunks through the grid index (brute-force rays over them cost ~1.7 ms a frame), landmark proxies as before.
    const chunkSolids = new Set(stanfordDebugLayers.buildings), otherSolids = world.solids.filter(m => !chunkSolids.has(m));
    world.cameraRay = ray => Math.min(SOLID.raycast(ray.ray.origin, ray.ray.direction, ray.far, chunkSolids)?.d ?? Infinity, ray.intersectObjects(otherSolids, true)[0]?.distance ?? Infinity);
    const tSplit = performance.now(), split = splitChunks({ THREE, scene, meshes: stanfordDebugLayers.buildings, mat });
    stanfordDebugLayers.buildings = split.drawn; chunks.clear(); performance.measure('load:splitChunks', { start: tSplit, end: performance.now() });
    world.beforeRender = (cam, pos) => { trees.cull(cam, pos, world.sunCentre); split.update(cam); }; // kit.js: once per frame, after the camera is placed
    world.canopyScene = trees.canopy; // kit.js renderShadows: the crowns' canopy map (komorebi)
    // kit.js renderShadows, around the sun's depth pass: every prop near the middle of the shadow map casts (only the
    // flower clumps stay out), whichever way the camera looks, so no shadow depends on the view direction.
    const allProps = { intersectsSphere: sph => { const c = world.sunCentre; return !c || Math.hypot(sph.center.x - c.x, sph.center.z - c.z) < sph.radius + 90; } }; // (street furniture throws thin shadows: past 90 m from the middle of the view they are not worth drawing)
    world.shadowPass = on => { trees.shadowPass(on); propsUpdate.shadowPass(on, allProps, 0); };
    // Quality detail (0.45 low .. 1 high): grass density, full-tree and far-blob ranges, prop draw distances.
    world.setDetail = k => {
      blades.userData.density(k < 0.5 ? 0.45 : 0.4 + 0.6 * k); far.userData.density(k < 0.5 ? 0.25 : 0.2 + 0.8 * k);
      LOD.full = 220 * (0.55 + 0.45 * k); LOD.imp = 650 * (0.6 + 0.4 * k); LOD.far = 1500 * (0.55 + 0.45 * k); LOD.bush = 130 * (0.5 + 0.5 * k); LOD.props = 0.5 + 0.5 * k;
      for (const m of trees.leafMats) m.uniforms.uFadeFar.value = LOD.full * 1.06;
      if (stanfordDebug.pos) trees.refresh(stanfordDebug.pos, true);
      water.setLow(k < 0.5); // Low: flat colour and the foam line
    };
    world.relight = () => { for (let i = 0; i < trees.atlas.rows; i++) setTimeout(() => trees.atlas.rebake(i), i * 20); }; // time of day: impostors re-baked a row at a time when the sun moves
    const stanfordDebug = window.stanford = { water, solid: SOLID, segs, collide, layers: stanfordDebugLayers, paintTimes: stanfordPaintTimes, data, heightAt, drawnHeightAt, walk, originGround: GI.origin_ground, chunks, trees, curbs, proj, pos: null, courtC, churchM, DISH, ovalC,
      go(lat, lon) { const [x, z] = proj(lat, lon); this.pos.set(x, heightAt(x, z), z); } };
    return world;
  },
});
// water: each frame, after the avatar is posed and the camera placed: splashes and rings, the swim stroke (swim.js), the camera kept above the surface
window.triton.onFrame((dt, t) => { const T = window.triton, w = window.stanford.water; swimPose(T.player, w, dt); w.update(dt, T, T.camera); });
// minimap (minimap.js): painted once from the OSM data, top-left; M toggles north-up
import('./minimap.js').then(m => m.minimap(window.stanford, window.triton)).catch(e => console.warn('minimap failed', e));
// areas (areas.js): every spot has a name; entering an important place shows a title banner. Console: stanford.area
import('./areas.js').then(m => m.areas(window.stanford, window.triton)).catch(e => console.warn('areas failed', e));
// Phones: once the world is drawn and the collision index is built, the copies of the static geometry kept on the JS side
// (~190 MB) are let go: the GPU has them. Kept: what is still read later (camera-collision proxies in world.solids, skinned
// and dynamic meshes, per-instance data).
if (SMALL) {
  // three.js runs an attribute's onUpload after it puts the data on the GPU; asking for one more upload (a few geometries
  // a tick, so no frame carries them all) is how an already-drawn mesh gets there. Never-drawn meshes drop theirs when first drawn.
  const drop = function () { this.array = null; };
  const free = () => {
    const T = window.triton, keep = new Set(), todo = [];
    for (const m of T.world.solids) m.traverse?.(o => { if (o.geometry) keep.add(o.geometry); });
    T.scene.traverse(o => {
      const g = o.geometry; if (!g || keep.has(g) || o.isSkinnedMesh || o.isPoints || o.isLine || g.userData.keep || g.morphAttributes?.position) return;
      keep.add(g);
      if (!g.boundingSphere) g.computeBoundingSphere(); if (!g.boundingBox) g.computeBoundingBox();
      const list = [...Object.values(g.attributes), g.index].filter(a => a && a.array && a.array.byteLength >= 200e3 && !a.isInterleavedBufferAttribute && !a.isInstancedBufferAttribute && a.usage === THREE.StaticDrawUsage); // big and static only: small pools (splashes, bands) are rewritten as they go
      if (list.length) todo.push(list);
    });
    let bytes = 0;
    const step = setInterval(() => {
      for (const list of todo.splice(0, 12)) for (const a of list) { if (!a.array) continue; bytes += a.array.byteLength; a.onUpload(drop); a.needsUpdate = true; }
      if (!todo.length) { clearInterval(step); window.stanford.freedMB = Math.round(bytes / 1048576); }
    }, 120);
  };
  let tries = 0;
  const wait = setInterval(() => {
    const ready = window.triton?.bench && performance.getEntriesByName('load:solidReady').length;
    if (ready || ++tries > 60) { clearInterval(wait); if (ready) setTimeout(free, 4000); }
  }, 2000);
}
// the title screen, character editor and account panel (ui.js); if it cannot load, index.html drops the title after a few seconds and the game plays
import('./ui.js').then(m => m.ui(window.stanford, window.triton)).catch(e => console.warn('ui failed', e));
// online players (net.js): stays silent unless the page is served with the Cloudflare worker (see README)
import('./net.js').then(m => m.multiplayer(window.stanford, window.triton)).catch(e => console.warn('multiplayer failed', e));
// fountain hopping (hop.js): golden outlines on the five big fountains, the speedrun, its leaderboard. Console: triton.hop
import('./hop.js').then(m => m.fountainHop(window.stanford, window.triton)).catch(e => console.warn('fountain hop failed', e));
// local-only tools (labs/dev.js: Google 3D Tiles reference layer, sky tuner): never in the public build (tools/build.mjs stubs labs/)
if (['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) import('../labs/dev.js').then(m => m.devTools(window.stanford, window.triton)).catch(e => console.warn('dev tools failed', e));
