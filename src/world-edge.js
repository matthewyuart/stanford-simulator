// The world's edge: what the player sees past the mapped campus. The map data (buildings, roads) stops at about
// x -1200..1440, z -1400..1150, the LiDAR trees at the 2 m terrain (GI), the 10 m terrain (GO) at x -1920..1960,
// z -1610..3580. Past that there was nothing: bare gold ground, then a straight drop into haze.
//   apron:   the terrain carried on out to the far plane. It meets GO's rim at GO's own heights, stays on them as far
//            as the player can walk (kit's bounds), then eases into painted landscape: the bay plain falling north-east
//            to the marsh and the water, the foothills rising south-west toward the Santa Cruz ridge the sky paints.
//   scatter: coast live oaks on the Dish hills (clumped, thicker in the draws), street trees and low roofs on Palo
//            Alto's grid past El Camino, College Terrace and the faculty streets, parkland trees round the golf
//            course. All of it, apron included, is one static mesh in one material: one draw call, no textures.
// Built on the first frame rather than in build(): it needs the finished map (window.stanford: roads, buildings), and
// it must stay out of the landmark passes that rasterise every landmark triangle (walk overlay, coplanar sort).
import { U, FOG, TOON, rng } from './kit.js';

const GO = { x0: -1920, x1: 1960, z0: -1610, z1: 3580 };   // the 10 m terrain (data/lidar/dtm_outer.json)
const GI = { x0: -1400, x1: 1600, z0: -1600, z1: 1400 };   // the 2 m terrain: LiDAR trees stand all over it
const MAP = { x0: -1200, x1: 1440, z0: -1400, z1: 1150 };  // buildings and roads
const REACH = 2400;                                        // createApp bounds in stanford.js
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hash = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
const noise = (x, z) => { // value noise, 0..1
  const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};
const inRect = (R, x, z, pad = 0) => x > R.x0 - pad && x < R.x1 + pad && z > R.z0 - pad && z < R.z1 + pad;
const outside = (R, x, z) => Math.hypot(Math.max(R.x0 - x, 0, x - R.x1), Math.max(R.z0 - z, 0, z - R.z1)); // metres beyond a rectangle

// Real lines on the ground, from the map projection (origin 37.4274, -122.1702): El Camino Real runs south-east past
// the Palo Alto station (460, -1650) and Stanford Avenue (2270, 66); Junipero Serra Boulevard is the campus's
// south-west edge, through Campus Drive West (-1175, 873), Stanford Avenue (265, 1315) and Page Mill (1080, 1725).
const camino = x => -1650 + (x - 460) * 0.948;
const serra = x => x < 265 ? 1315 + (x - 265) * 0.307 : 1315 + (x - 265) * 0.503;
// 'hill' the Dish foothills and what lies past them, 'sub' streets of houses, 'park' trees only (the arboretum's far
// side, playing fields, the golf course).
function zone(x, z) {
  if (z > serra(x) + 30) return x < 1080 + (z - 1725) * 0.6 ? 'hill' : 'office'; // Stanford Research Park east of Page Mill
  if (z < camino(x) - 40) return 'sub';                                          // Palo Alto, Menlo Park
  if (x > MAP.x1 - 100) return z > -300 ? 'sub' : 'park';                        // Escondido, College Terrace / fields along El Camino
  if (x < MAP.x0 + 100) return z < -300 ? 'sub' : 'park';                        // Sand Hill / the golf course
  if (z > MAP.z1 - 100) return 'sub';                                            // faculty streets up to Junipero Serra
  return 'park';
}

export function worldEdge(ctx) {
  const { THREE, heightAt, scene, world, addSeg } = ctx;
  let done = false;
  return () => { if (done) return; done = true; try { make(); } catch (e) { console.error('world edge failed', e); } };

  function make() {
    const t0 = performance.now(), S = globalThis.stanford, data = S?.data;
    const H = (x, z) => heightAt(Math.min(GO.x1, Math.max(GO.x0, x)), Math.min(GO.z1, Math.max(GO.z0, z)));
    // Painted land past the terrain data. s runs up-country (south-west): the bay is at s = -6000, the Dish at 2150,
    // Interstate 280 about 3400, Skyline ridge past 9000.
    const upCountry = (x, z) => -0.55 * x + 0.835 * z;
    const painted = (x, z) => {
      const s = upCountry(x, z);
      const base = s < 0 ? Math.max(-27, s * 0.0052) : s < 1500 ? s * 0.017 : s < 3500 ? 25 + (s - 1500) * 0.045 : 115 + (s - 3500) * 0.085;
      const amp = 70 * smooth(700, 3200, s) + 80 * smooth(3200, 7000, s);
      const n = noise(x / 900 + 3.1, z / 900) * 0.6 + noise(x / 420, z / 420 + 9.7) * 0.4;
      return base + amp * (1 - Math.abs(2 * n - 1)) - amp * 0.4; // ridged: crests and draws
    };
    const ground = (x, z) => {
      const d = outside(GO, x, z); if (d <= 0) return H(x, z);
      const w = smooth(120, 1100, d) * smooth(REACH + 40, REACH + 700, Math.hypot(x, z)); // the player walks on H as far as kit lets them go
      return H(x, z) + (painted(x, z) - H(x, z)) * w;
    };

    // ---------------------------------------------------------------- colours
    const C = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
    const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    const GOLD = C('#c9b47a'), GOLD2 = C('#d6c088'), OAKMASS = C('#4a644a'), FOREST = C('#35504a'), TOWN = C('#5f7a5e'), PARK = C('#789460'),
      MARSH = C('#8a9f86'), WATER = C('#7fa9c4');
    const landColour = (x, z, y) => {
      const d = outside(GO, x, z), s = upCountry(x, z), zn = zone(x, z);
      let c = mix3(GOLD, GOLD2, noise(x / 300, z / 300));
      if (zn === 'hill') {
        const wood = smooth(0.5, 0.72, noise(x / 520 + 4, z / 520)) * 0.75 + smooth(3000, 6500, s) * 0.9; // oak woods thicken into forest up-country
        c = mix3(c, mix3(OAKMASS, FOREST, smooth(3200, 6000, s)), Math.min(1, wood) * smooth(150, 900, d));
      } else {
        const town = mix3(zn === 'park' ? PARK : TOWN, C('#4f6a56'), noise(x / 400 + 8, z / 400));
        c = mix3(c, town, smooth(60, 700, d) * 0.9);
        const bay = -s; // marsh, then open water
        c = mix3(c, MARSH, smooth(4300, 5200, bay)); c = mix3(c, WATER, smooth(5600, 5900, bay));
      }
      return c;
    };

    // ---------------------------------------------------------------- the apron
    const P = [], N = [], K = [], COL = [], IDX = [];
    {
      const D = [-40, 0, 60, 140, 240, 360, 500, 680, 900, 1150, 1400, 1700, 2000, 2300, 2650, 3000, 3400, 3800, 4200, 4600, 5000];
      const nu = Math.round((GO.x1 - GO.x0) / 80), nv = Math.round((GO.z1 - GO.z0) / 80), cols = 2 * (nu + nv);
      const ring = (d, k) => { // the rectangle grown by d; column k walks its perimeter clockwise from the north-west corner
        const x0 = GO.x0 - d, x1 = GO.x1 + d, z0 = GO.z0 - d, z1 = GO.z1 + d;
        if (k < nu) return [x0 + (x1 - x0) * k / nu, z0];
        if (k < nu + nv) return [x1, z0 + (z1 - z0) * (k - nu) / nv];
        if (k < 2 * nu + nv) return [x1 - (x1 - x0) * (k - nu - nv) / nu, z1];
        return [x0, z1 - (z1 - z0) * (k - 2 * nu - nv) / nv];
      };
      for (let r = 0; r < D.length; r++) for (let k = 0; k < cols; k++) {
        const [x, z] = ring(D[r], k);
        let y = ground(x, z);
        if (r === 0) y -= 5;                                   // tucked under the terrain's rim
        else if (r === 1) y -= 0.25;                           // and a hair under it where they meet (the rim's own 10 m facets win)
        P.push(x, y, z); COL.push(...landColour(x, z, y)); K.push(0);
      }
      for (let r = 0; r < D.length - 1; r++) for (let k = 0; k < cols; k++) {
        const a = r * cols + k, b = r * cols + (k + 1) % cols, c = a + cols, d = b + cols;
        IDX.push(a, b, c, b, d, c);
      }
    }
    const apronGeo = new THREE.BufferGeometry();
    apronGeo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    apronGeo.setAttribute('color', new THREE.Float32BufferAttribute(COL, 3));
    apronGeo.setAttribute('aK', new THREE.Float32BufferAttribute(K, 1));
    apronGeo.setIndex(IDX); apronGeo.computeVertexNormals();

    // ---------------------------------------------------------------- where the map already has something
    const CELL = 8, nx = Math.ceil((GO.x1 - GO.x0) / CELL), nz = Math.ceil((GO.z1 - GO.z0) / CELL), taken = new Uint8Array(nx * nz);
    const stamp = (x, z, r) => {
      const i0 = Math.max(0, Math.floor((x - r - GO.x0) / CELL)), i1 = Math.min(nx - 1, Math.floor((x + r - GO.x0) / CELL));
      const j0 = Math.max(0, Math.floor((z - r - GO.z0) / CELL)), j1 = Math.min(nz - 1, Math.floor((z + r - GO.z0) / CELL));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) taken[j * nx + i] = 1;
    };
    const free = (x, z, r = 0) => {
      if (!inRect(GO, x, z)) return true;
      for (const [dx, dz] of r ? [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]] : [[0, 0]]) {
        const i = Math.floor((x + dx - GO.x0) / CELL), j = Math.floor((z + dz - GO.z0) / CELL);
        if (i >= 0 && j >= 0 && i < nx && j < nz && taken[j * nx + i]) return false;
      }
      return true;
    };
    for (const rd of data?.roads ?? []) for (let i = 2; i + 3 < rd.length; i += 2) {
      const ax = rd[i] / 10, az = rd[i + 1] / 10, bx = rd[i + 2] / 10, bz = rd[i + 3] / 10, L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 6));
      if (inRect(MAP, ax, az, -60) && inRect(MAP, bx, bz, -60)) continue; // deep inside the map: nothing of ours goes there
      for (let k = 0; k <= n; k++) stamp(ax + (bx - ax) * k / n, az + (bz - az) * k / n, 9);
    }
    for (const b of data?.buildings ?? []) { const r = b.r[0]; for (let i = 0; i < r.length; i += 2) stamp(r[i] / 10, r[i + 1] / 10, 10); }

    // ---------------------------------------------------------------- scatter
    const BIN = { P: [], N: [], C: [] }, binOf = () => BIN; // one mesh: the owner's frame budget is draw calls first
    const ico = new THREE.IcosahedronGeometry(1, 0).toNonIndexed().attributes.position.array, octa = new THREE.OctahedronGeometry(1, 0).toNonIndexed().attributes.position.array;
    const r = rng(2026);
    let nTree = 0, nHouse = 0;
    const lump = (b, sphere, x, y, z, rx, ry, col, seed) => { // a canopy mass: lumpy ball, smooth normals, darker underneath
      for (let i = 0; i < sphere.length; i += 3) {
        const ux = sphere[i], uy = sphere[i + 1], uz = sphere[i + 2], k = 0.82 + 0.36 * hash(ux * 7.3 + seed, uy * 3.1 + uz * 5.7);
        b.P.push(x + ux * rx * k, y + uy * ry * k, z + uz * rx * k); b.N.push(ux, uy * 1.2 + 0.25, uz);
        const sh = uy < -0.25 ? 0.55 : uy < 0.35 ? 0.8 : 1.04; b.C.push(col[0] * sh, col[1] * sh, col[2] * sh); // three mixes: shade, half-tone, light
      }
    };
    const TRUNK = C('#5c4a3a');
    const trunk = (b, x, y0, y1, z, w) => {
      for (let k = 0; k < 3; k++) {
        const a0 = k * 2.094, a1 = a0 + 2.094, x0 = x + Math.cos(a0) * w, z0 = z + Math.sin(a0) * w, x1 = x + Math.cos(a1) * w, z1 = z + Math.sin(a1) * w, am = a0 + 1.047;
        b.P.push(x0, y0, z0, x1, y1, z1, x1, y0, z1, x0, y0, z0, x0, y1, z0, x1, y1, z1);
        for (let q = 0; q < 6; q++) { b.N.push(Math.cos(am), 0, Math.sin(am)); b.C.push(...TRUNK); }
      }
    };
    const LEAF = { oak: ['#465f40', '#4e6944', '#56703f'], street: ['#48654a', '#52704c', '#5a7650', '#44604e'], fir: ['#2c463e', '#335044'] }; // dark, cool masses: the darkest things in the frame
    const tree = (x, z, kind, far) => {
      const y = ground(x, z), b = binOf(x, z), pal = LEAF[kind], col = C(pal[Math.floor(r() * pal.length)]), seed = r() * 100;
      const near = !far, walk = Math.hypot(x, z) < REACH + 60;
      if (kind === 'fir') { // redwoods and deodars: a tall dark spire
        const h = 16 + r() * 12, w = 2.6 + r() * 1.4;
        for (let k = 0; k < 6; k++) {
          const a0 = k * 1.0472, a1 = a0 + 1.0472;
          b.P.push(x + Math.cos(a1) * w, y + 2.5, z + Math.sin(a1) * w, x + Math.cos(a0) * w, y + 2.5, z + Math.sin(a0) * w, x, y + h, z);
          b.N.push(Math.cos(a1), 0.3, Math.sin(a1), Math.cos(a0), 0.3, Math.sin(a0), Math.cos(a0 + 0.52), 0.6, Math.sin(a0 + 0.52));
          b.C.push(...mix3(col, [0, 0, 0], 0.25), ...mix3(col, [0, 0, 0], 0.25), ...col);
        }
        if (near) { trunk(b, x, y - 0.5, y + 3, z, 0.4); if (walk) addSeg(x, z, x, z, 0.45, y + 6); }
      } else {
        // a crown of three lumps over a short trunk: live oaks low and wide, street trees taller and rounder
        const oak = kind === 'oak', rx = (oak ? 4.4 + r() * 3.6 : 3.2 + r() * 2.4) * (far ? 1.5 : 1), ry = rx * (oak ? 0.6 : 0.85), h = oak ? ry * 2 + 1.3 + r() * 1.2 : ry * 2 + 1.8 + r() * 2.2;
        lump(b, near ? ico : octa, x, y + h - ry, z, rx, ry, col, seed);
        if (near) {
          const t = r() * 6.28, q = 0.62 + r() * 0.16, lo = [col[0] * 0.88, col[1] * 0.92, col[2] * 0.94];
          lump(b, octa, x + Math.cos(t) * rx * 0.75, y + h - ry * 1.3, z + Math.sin(t) * rx * 0.75, rx * q, ry * q, lo, seed + 3);
          trunk(b, x, y - 0.5, y + h - ry * 1.2, z, oak ? 0.55 : 0.32); if (walk) addSeg(x, z, x, z, oak ? 0.6 : 0.38, y + 3);
        }
      }
      nTree++;
    };
    const WALLS = ['#e6dcc4', '#d9c9a8', '#efe9dc', '#c9b08a', '#bcc2a8', '#c2ccd2', '#d8b8a0'].map(C), ROOFS = ['#8b6f5c', '#7a7570', '#9a5f48', '#6e665e', '#a08a70', '#b4573a'].map(C);
    const house = (x, z, rot, w, d, h, flat) => {
      const b = binOf(x, z), c = Math.cos(rot), s = Math.sin(rot), q = (u, v) => [x + u * c - v * s, z + u * s + v * c];
      const ring = [q(-w, -d), q(w, -d), q(w, d), q(-w, d)], g = Math.min(...ring.map(p => ground(p[0], p[1]))) - 0.4, top = Math.max(...ring.map(p => ground(p[0], p[1]))) + h;
      const wc = WALLS[Math.floor(r() * WALLS.length)], rc = flat ? C('#b9b3a6') : ROOFS[Math.floor(r() * ROOFS.length)];
      const quad = (a, b2, c2, d2, n, col) => { b.P.push(...a, ...b2, ...c2, ...a, ...c2, ...d2); for (let k = 0; k < 6; k++) { b.N.push(...n); b.C.push(...col); } };
      for (let k = 0; k < 4; k++) {
        const A = ring[k], B = ring[(k + 1) % 4], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
        quad([A[0], g, A[1]], [A[0], top, A[1]], [B[0], top, B[1]], [B[0], g, B[1]], [(B[1] - A[1]) / L, 0, -(B[0] - A[0]) / L], wc);
        if (Math.hypot(x, z) < REACH + 60) addSeg(A[0], A[1], B[0], B[1]);
      }
      if (flat) quad([ring[0][0], top, ring[0][1]], [ring[3][0], top, ring[3][1]], [ring[2][0], top, ring[2][1]], [ring[1][0], top, ring[1][1]], [0, 1, 0], rc);
      else { // hip roof with a ridge along the long side, eaves out 0.5 m
        const e = 0.5, rise = Math.min(w, d) * 0.5, E = [q(-w - e, -d - e), q(w + e, -d - e), q(w + e, d + e), q(-w - e, d + e)].map(p => [p[0], top - 0.1, p[1]]);
        const long = w > d, i = Math.max(0.5, Math.abs(w - d)), R0 = long ? q(-i, 0) : q(0, -i), R1 = long ? q(i, 0) : q(0, i), A = [R0[0], top + rise, R0[1]], B = [R1[0], top + rise, R1[1]];
        const face = (p0, p1, p2, p3) => { // p3 null: a hip triangle
          const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2], vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
          let n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; const l = Math.hypot(...n) || 1; n = n.map(v => v / l * (n[1] < 0 ? -1 : 1));
          b.P.push(...p0, ...p1, ...p2); if (p3) b.P.push(...p0, ...p2, ...p3);
          for (let k = 0; k < (p3 ? 6 : 3); k++) { b.N.push(...n); b.C.push(...rc); }
        };
        if (long) { face(E[0], E[1], B, A); face(E[2], E[3], A, B); face(E[1], E[2], B, null); face(E[3], E[0], A, null); }
        else { face(E[1], E[2], B, A); face(E[3], E[0], A, B); face(E[0], E[1], A, null); face(E[2], E[3], B, null); }
      }
      stamp(x, z, Math.max(w, d) + 2); nHouse++;
    };

    // houses: blocks of two rows of lots on a street grid turned to El Camino (43.5 degrees), out to where haze takes over
    const GRID = Math.atan(0.948), gc = Math.cos(GRID), gs = Math.sin(GRID), X0 = GO.x0 - 900, X1 = GO.x1 + 900, Z0 = GO.z0 - 900, Z1 = GO.z1 + 900;
    for (let v = -5200; v < 5200; v += 35) for (let u = -5200; u < 5200; u += 22) {
      const um = ((u % 132) + 132) % 132, row = ((Math.round(v / 35) % 2) + 2) % 2; if (um < 18) continue; // the cross street
      const x = u * gc - (v + (row ? -6 : 6)) * gs + (r() - 0.5) * 3, z = u * gs + (v + (row ? -6 : 6)) * gc + (r() - 0.5) * 3, keep = r(), big = r();
      if (x < X0 || x > X1 || z < Z0 || z > Z1 || inRect(MAP, x, z, 25)) continue;
      const zn = zone(x, z), d = outside(GO, x, z); if (zn !== 'sub' && zn !== 'office') continue;
      if (d > 40 || keep > (zn === 'office' ? 0.1 : 0.6) || !free(x, z, 9)) continue;
      if (Math.abs(ground(x + 8, z) - ground(x - 8, z)) + Math.abs(ground(x, z + 8) - ground(x, z - 8)) > 5) continue; // not on a bank
      if (zn === 'office') house(x, z, GRID, 18 + big * 16, 12 + r() * 10, 8 + r() * 5, true);
      else house(x, z, GRID + (r() - 0.5) * 0.06, 5.5 + big * 3.5, 4.2 + r() * 1.6, big > 0.7 ? 6.2 : 3.4 + r() * 0.8, false);
    }
    // trees: a jittered grid, each zone with its own kind and density
    for (let z = Z0; z < Z1; z += 30) for (let x = X0; x < X1; x += 30) {
      const px = x + r() * 30, pz = z + r() * 30, roll = r(), kindRoll = r();
      if (inRect(GI, px, pz, 4)) continue;
      const d = outside(GO, px, pz), zn = zone(px, pz), far = d > 60 || Math.hypot(px, pz) > REACH + 150;
      const thin = 1 - 0.85 * smooth(150, 800, d); // past the rim the paint takes over
      if (zn === 'hill') {
        const s = upCountry(px, pz), draw = (H(px + 50, pz) + H(px - 50, pz) + H(px, pz + 50) + H(px, pz - 50)) / 4 - H(px, pz); // > 0 in a draw
        const p = (0.05 + 0.55 * smooth(0.48, 0.68, noise(px / 240 + 2, pz / 240)) + 0.3 * smooth(1.0, 4, draw) + 0.25 * smooth(2800, 3600, s)) * thin;
        if (roll < p && free(px, pz, 6)) tree(px, pz, 'oak', far);
      } else {
        const p = (zn === 'park' ? 0.2 + 0.3 * smooth(0.45, 0.7, noise(px / 180, pz / 180 + 5)) : zn === 'office' ? 0.22 : 0.34) * thin;
        if (roll < p && free(px, pz, 4)) tree(px, pz, kindRoll < 0.13 ? 'fir' : 'street', far);
      }
    }

    // ---------------------------------------------------------------- material and meshes
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...U },
      vertexShader: /* glsl */`attribute vec3 color; attribute float aK; varying vec3 vWorld, vN, vCol; varying float vK;
        void main(){ vWorld = position; vN = normal; vCol = color; vK = aK; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */`${FOG}
        uniform vec3 uLightDir, uShadeColor, uSunTint; uniform float uShade;
        ${TOON}
        varying vec3 vWorld, vN, vCol; varying float vK;
        float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y); }
        void main(){
          vec3 col = vCol, n = normalize(vN);
          if (vK < 0.5) { // land: the ground paint's own drift and blotches, so the rim doesn't show
            vec2 p = vWorld.xz; float p120 = vn(p / 120.0), p45 = vn(p / 45.0 + 7.0);
            col *= mix(vec3(1.04, 1.0, 0.9), vec3(0.94, 1.0, 1.04), p120 * 0.7 + p45 * 0.3) * (0.93 + 0.12 * p45);
            float broad = vn(p / 310.0 + 3.0) + 0.25 * (p120 - 0.5); // broad touches in three values, soft-edged
            col *= 0.9 + 0.09 * smoothstep(0.36, 0.42, broad) + 0.09 * smoothstep(0.58, 0.64, broad);
          }
          col = toonShade(col, n, dot(n, uLightDir), 1.0, uShade);
          gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
        }`,
    });
    const ap = apronGeo.toNonIndexed(), n0 = ap.attributes.position.count, n1 = BIN.P.length / 3, geo = new THREE.BufferGeometry();
    const join = (name, a, b, size) => { const o = new Float32Array((n0 + n1) * size); o.set(a); o.set(b, n0 * size); geo.setAttribute(name, new THREE.BufferAttribute(o, size)); };
    join('position', ap.attributes.position.array, BIN.P, 3); join('normal', ap.attributes.normal.array, BIN.N, 3); join('color', ap.attributes.color.array, BIN.C, 3);
    join('aK', new Float32Array(n0), new Float32Array(n1).fill(1), 1);
    const mesh = new THREE.Mesh(geo, mat), meshes = [mesh], tris = (n0 + n1) / 3; // one draw call for all of it
    mesh.frustumCulled = false; mesh.name = 'world edge'; mesh.matrixAutoUpdate = false; scene.add(mesh); world.noCast?.push(mesh);
    if (S?.layers) S.layers.edge = meshes;
    globalThis.worldEdgeStats = { ms: Math.round(performance.now() - t0), meshes: meshes.length, tris: Math.round(tris), trees: nTree, houses: nHouse };
  }
}
