// Parametric trees for the Stanford map, tuned by hand in treelab.html (presets: foliage-presets.js).
//   branchTree: a real branching skeleton (one continuous tapered tube per branch, parallel-transport frames,
//     gnarl / rise / droop bending each segment) with leaf-card clumps scattered along the outer twigs, so the
//     crown is a loose cloud of clumps with branches showing through instead of one leaf ball on a pole.
//   palmTree: the Canary Island date palm of Palm Drive.
// Both return { group, leaves, trunkR, size: [height, crown radius] }; group.children = [wood, fill?, leaves?],
// the shape forest() (stanford.js) instances and bakes impostors from.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { styleMat, segGeo, at, rng } from './kit.js';
import { leafMaterial } from './nature.js';

const V3 = THREE.Vector3, DEG = Math.PI / 180;

// One continuous tube along pts (radii rads), rings of `radial` sides carried by parallel transport (no twist).
function tube(pts, rads, radial, out) {
  const n = pts.length, T = new V3(), nrm = new V3(), bin = new V3(), d = new V3();
  const base = out.P.length / 3;
  T.subVectors(pts[1], pts[0]).normalize();
  nrm.set(Math.abs(T.y) < 0.9 ? 0 : 1, Math.abs(T.y) < 0.9 ? 1 : 0, 0).cross(T).normalize();
  let v = 0;
  for (let i = 0; i < n; i++) {
    T.subVectors(pts[Math.min(i + 1, n - 1)], pts[Math.max(i - 1, 0)]).normalize();
    nrm.addScaledVector(T, -nrm.dot(T)).normalize(); bin.crossVectors(T, nrm);
    if (i) v += pts[i].distanceTo(pts[i - 1]);
    for (let j = 0; j <= radial; j++) {
      const a = j / radial * Math.PI * 2;
      d.copy(nrm).multiplyScalar(Math.cos(a)).addScaledVector(bin, Math.sin(a));
      out.P.push(pts[i].x + d.x * rads[i], pts[i].y + d.y * rads[i], pts[i].z + d.z * rads[i]);
      out.N.push(d.x, d.y, d.z); out.UV.push(j / radial, v);
    }
  }
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < radial; j++) {
    const a = base + i * (radial + 1) + j, b = a + radial + 1;
    out.I.push(a, b, a + 1, a + 1, b, b + 1);
  }
}
const toGeo = ({ P, N, UV, I }) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setIndex(I);
  return g;
};
// a direction tilted `tilt` from `axis`, turned `az` around it
function tilted(axis, tilt, az) {
  const ref = Math.abs(axis.y) < 0.95 ? new V3(0, 1, 0) : new V3(1, 0, 0);
  const u = new V3().crossVectors(axis, ref).normalize(), w = new V3().crossVectors(axis, u);
  return new V3().copy(axis).multiplyScalar(Math.cos(tilt)).addScaledVector(u, Math.sin(tilt) * Math.cos(az)).addScaledVector(w, Math.sin(tilt) * Math.sin(az)).normalize();
}

// P (all lengths in metres, angles in degrees):
//   height, trunkH (clear trunk to the first limb), trunkR, flare (root swell), lean, leader (0..1: how far the
//   trunk carries on above trunkH toward the top), limbs, limbAngle (from vertical), limbLen (x height),
//   crownTaper (upper limbs shorter), rise / droop (limbs curve up / sag toward their tips), gnarl (wobble),
//   levels (1-3 branch generations), twigs (children per branch), twigAngle, twigLen (x parent), childRad, tipRad,
//   clumpsPerM (leaf clumps per metre of outer twig), clumpR, leafSize (card half-width), density (cards per m²),
//   flatten (0 round clumps .. 1 flat pads), stretch (pads drawn out along their twig), cardAspect (leaf cards
//   wider than tall), cardSpin (0 cards stay level .. 1 any rotation),
//   shell (0 cards fill each clump .. 1 cards sit on its surface, over the fill), leafTex ('puff' | 'cluster'),
//   ramp (0 hard toon bands .. 1 smooth painterly gradient), fill (dark inner volume per clump, x clumpR; 0 = none), softness (0 = each clump shades as its own cloud,
//   1 = the whole crown as one ball), radial (tube sides), sway, leaf [shade, mid, lit], bark [dark, light].
export function branchTree(seed, P, { fadeFar = 0 } = {}) {
  const r = rng(seed * 7919 + 13), rr = (a, b) => a + (b - a) * r();
  const wood = { P: [], N: [], UV: [], I: [] }, clumps = [];
  const H = P.height, levels = Math.round(P.levels);

  // grows one branch, returns its polyline so children can sprout from it
  const grow = (o, dir, len, rad, level) => {
    const segs = Math.max(3, Math.min(level ? 7 : 10, Math.round(len / (level ? 0.8 : 1.1)) + 2));
    const pts = [o.clone()], rads = [rad * (level ? 1 : 1 + P.flare)], d = dir.clone(), wob = new V3();
    for (let i = 1; i <= segs; i++) {
      const t = i / segs;
      wob.set(rr(-1, 1), rr(-0.5, 0.5), rr(-1, 1)).multiplyScalar(P.gnarl * (level ? 0.32 : 0.12));
      d.add(wob);
      if (level) d.y += P.rise * 0.22 * (1 - t) - P.droop * 0.3 * t;
      d.normalize();
      pts.push(pts[i - 1].clone().addScaledVector(d, len / segs));
      rads.push(Math.max(0.012, rad * (1 - (1 - P.tipRad) * t)));
    }
    if (level === 0 && P.flare > 0) rads[1] = rad * (1 + P.flare * 0.35);
    tube(pts, rads, Math.max(3, Math.round(P.radial) - level), wood);
    return { pts, rads, len, level };
  };
  const sample = (b, t) => { // point and radius at fraction t along a branch
    const f = t * (b.pts.length - 1), i = Math.min(Math.floor(f), b.pts.length - 2), k = f - i;
    return [b.pts[i].clone().lerp(b.pts[i + 1], k), b.rads[i] + (b.rads[i + 1] - b.rads[i]) * k, b.pts[i + 1].clone().sub(b.pts[i]).normalize()];
  };
  const level = v => { const t = new V3(v.x, 0, v.z); return t.lengthSq() > 1e-4 ? t.normalize() : new V3(Math.cos(r() * 6.28), 0, Math.sin(r() * 6.28)); }; // a pad's long axis: its twig, flattened
  const addClumps = (b, from) => {
    const n = Math.max(1, Math.round(b.len * (1 - from) * P.clumpsPerM));
    for (let k = 0; k < n; k++) {
      const t = n === 1 ? 1 : from + (1 - from) * (k + rr(0.2, 0.8)) / n;
      const [p, , tan] = sample(b, Math.min(1, t));
      clumps.push({ c: p.add(new V3(rr(-1, 1), rr(-0.3, 0.6), rr(-1, 1)).multiplyScalar(P.clumpR * 0.35)), r: P.clumpR * rr(0.75, 1.2), t: level(tan) });
    }
  };
  const children = b => {
    if (b.level >= levels) { addClumps(b, 0.45); return; }
    const n = Math.round(P.twigs);
    for (let k = 0; k < n; k++) {
      const t = 0.3 + 0.62 * (k + rr(0.1, 0.9)) / Math.max(n, 1);
      const [p, rad, tan] = sample(b, t);
      const dir = tilted(tan, P.twigAngle * DEG * rr(0.75, 1.25), k * 2.4 + rr(-0.5, 0.5) + b.level);
      children(grow(p, dir, b.len * P.twigLen * (1 - 0.35 * t) * rr(0.8, 1.15), rad * P.childRad, b.level + 1));
    }
    clumps.push({ c: b.pts[b.pts.length - 1].clone(), r: P.clumpR * rr(0.8, 1.15), t: level(sample(b, 1)[2]) }); // the branch tip itself
  };

  // trunk, then limbs spiralling up it from trunkH to its top
  const leanDir = new V3(Math.cos(seed), 0, Math.sin(seed));
  const trunkLen = Math.max(P.trunkH + 0.3, P.trunkH + P.leader * (H - P.trunkH));
  const trunk = grow(new V3(0, -0.3, 0), new V3(0, 1, 0).addScaledVector(leanDir, P.lean).normalize(), trunkLen + 0.3, P.trunkR, 0);
  const nl = Math.round(P.limbs), az0 = rr(0, 6.28);
  for (let i = 0; i < nl; i++) {
    const f = nl > 1 ? i / (nl - 1) : 0, t = Math.min(0.97, (P.trunkH + 0.3 + f * (trunkLen - P.trunkH) * 0.92) / (trunkLen + 0.3));
    const [p, rad] = sample(trunk, t);
    const tilt = P.limbAngle * DEG * (1 - 0.35 * f) * rr(0.85, 1.15), az = az0 + i * 2.39996 + rr(-0.3, 0.3);
    const dir = new V3(Math.sin(tilt) * Math.cos(az), Math.cos(tilt), Math.sin(tilt) * Math.sin(az));
    children(grow(p, dir, P.limbLen * H * (1 - P.crownTaper * f) * rr(0.82, 1.15), rad * P.childRad, 1));
  }
  if (P.leader > 0.25 || nl === 0) addClumps(trunk, 0.85);

  // crown extents (for scaling to LiDAR sizes) and the leaf cards
  // Clumps are ellipsoid pads: `flatten` squashes them vertically, `stretch` draws them out along their twig.
  const flat = 1 - 0.8 * (P.flatten ?? 0), stretch = 1 + (P.stretch ?? 0);
  let top = 0, crownR = 0, lo = Infinity;
  const cc = new V3();
  for (const { c, r: cr } of clumps) { cc.add(c); top = Math.max(top, c.y + cr * flat); lo = Math.min(lo, c.y - cr * flat); crownR = Math.max(crownR, Math.hypot(c.x, c.z) + cr * stretch); }
  cc.divideScalar(Math.max(clumps.length, 1));
  const CP = [], CN = [], CC = [], CU = [], CR = [], CI = [], d = new V3(), fills = [], side = new V3(), on = new V3(), shell = P.shell ?? 0;
  let q = 0;
  for (const { c, r: cr, t } of clumps) {
    side.set(-t.z, 0, t.x);
    const n = Math.round(10 * P.density * cr * cr + 4);
    for (let k = 0; k < n; k++) {
      do d.set(rr(-1, 1), rr(-1, 1), rr(-1, 1)); while (d.lengthSq() > 1 || d.lengthSq() < 0.03);
      d.normalize(); if (d.y < 0) d.y *= 0.55; // rounder on top, flatter underneath
      const k = cr * rr(0.5 + 0.38 * shell, 1 + 0.06 * shell), p = c.clone().addScaledVector(t, d.x * stretch * k).addScaledVector(side, d.z * k); p.y += d.y * flat * k;
      on.copy(t).multiplyScalar(d.x / stretch).addScaledVector(side, d.z); on.y = d.y / flat; on.normalize(); // the pad's own surface normal: lit tops, shaded undersides
      const nrm = p.clone().sub(cc).normalize().multiplyScalar(P.softness).addScaledVector(on, 1 - P.softness).normalize();
      const ra = r();
      for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { CP.push(p.x, p.y, p.z); CN.push(nrm.x, nrm.y, nrm.z); CC.push(x, y); CU.push((x + 1) / 2, (y + 1) / 2); CR.push(ra); }
      CI.push(q, q + 1, q + 2, q, q + 2, q + 3); q += 4;
    }
    if (P.fill > 0) fills.push(at(new THREE.SphereGeometry(1, 7, 5), c.x, c.y, c.z, cr * P.fill * stretch, cr * P.fill * 0.78 * flat, cr * P.fill, Math.atan2(-t.z, t.x)));
  }

  const g = new THREE.Group(), sway = P.sway ?? 1;
  g.add(new THREE.Mesh(toGeo(wood), styleMat(P.bark[0], P.bark[1], 0, Math.max(top, 1), { local: true, camFade: true, sway, shadeScale: 0.85 })));
  // the fill is the crown's interior: under shell cards it should read as deep shade, not as a lit solid
  const inner = new THREE.Color(P.leaf[0]).lerp(new THREE.Color(P.leaf[1]), 0.6 - 0.45 * shell).getHexString();
  if (fills.length) g.add(new THREE.Mesh(mergeGeometries(fills), styleMat(P.leaf[0], '#' + inner, lo, top, { shadeScale: 0.7 - 0.4 * shell, local: true, camFade: true, tintVar: 1, sway })));
  let leaves = null;
  if (CP.length) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(CP, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(CN, 3));
    geo.setAttribute('aCorner', new THREE.Float32BufferAttribute(CC, 2)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(CU, 2));
    geo.setAttribute('aRand', new THREE.Float32BufferAttribute(CR, 1)); geo.setIndex(CI);
    leaves = new THREE.Mesh(geo, leafMaterial({ size: P.leafSize, leaf: P.leaf, baseY: lo, topY: top, fadeFar, sway, aspect: P.cardAspect ?? 1, spin: P.cardSpin ?? 1, tex: P.leafTex ?? 'puff', ramp: P.ramp ?? 0 }));
    leaves.frustumCulled = false; g.add(leaves);
  }
  return { group: g, leaves, trunkR: P.trunkR * (1 + P.flare * 0.5), size: [top, Math.max(crownR, 0.5)] };
}

// Canary Island date palm (Palm Drive): a thick, straight trunk with leaf-base scars and a crown of arching,
// feathery fronds (two rings: upper ones rise, lower ones droop), with a "pineapple" knob where crown meets trunk.
// P: height (trunk), trunkR, fronds, frondLen, frondW, rise, droop, knob, scars, bark [2], frond [2].
export function palmTree(seed, P) {
  const r = rng(seed * 7919 + 13), trunkH = P.height * (0.95 + r() * 0.1), tr = P.trunkR;
  const wood = [segGeo(new V3(0, -0.5, 0), new V3(0.15, trunkH, 0.08), tr, tr * 0.8, 10)];
  wood.push(at(new THREE.SphereGeometry(P.knob, 12, 9), 0.15, trunkH + 0.1, 0.08, 1, 1.15, 1));
  const ns = Math.round(P.scars);
  for (let k = 0; k < ns; k++) wood.push(at(new THREE.CylinderGeometry(tr * 1.05, tr * 1.02, 0.1, 10), 0.15 * k / ns, 1.8 + k * (trunkH - 3) / ns + r() * 0.6, 0.08 * k / ns));
  const fr = [], nf = Math.round(P.fronds);
  let reach = 0;
  for (let k = 0; k < nf; k++) {
    const ring = k % 2, a = k / nf * Math.PI * 2 + r() * 0.15, up = ring ? P.rise + r() * 0.2 : 0.15 - r() * 0.35;
    const L = P.frondLen * (ring ? 0.9 : 1.07) + r() * 1.4, segs = 10, FP = [], I = [];
    for (let s = 0; s <= segs; s++) {
      const t = s / segs, dist = t * L * Math.cos(up * (1 - t * 0.9)), y = trunkH + 0.6 + t * L * Math.sin(up) - t * t * P.droop * (ring ? 0.8 : 1.15);
      const w = P.frondW * Math.sin(Math.PI * Math.min(1, t * 1.15)) ** 0.6 * (s % 2 ? 1 : 0.62) + 0.05; // serrated: leaflets
      const cx = Math.cos(a) * dist, cz = Math.sin(a) * dist, sx = -Math.sin(a) * w, sz = Math.cos(a) * w, fold = 0.18 * w;
      FP.push(cx + sx, y - fold, cz + sz, cx, y + fold * 0.5, cz, cx - sx, y - fold, cz - sz); // V-folded frond
      if (s) { const q = (s - 1) * 3; I.push(q, q + 3, q + 1, q + 1, q + 3, q + 4, q + 1, q + 4, q + 2, q + 2, q + 4, q + 5); }
      reach = Math.max(reach, dist);
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(FP, 3)); geo.setIndex(I); geo.computeVertexNormals();
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(FP.length / 3 * 2), 2));
    fr.push(geo);
  }
  const g = new THREE.Group();
  g.add(new THREE.Mesh(mergeGeometries(wood), styleMat(P.bark[0], P.bark[1], 0, trunkH, { local: true, camFade: true, shadeScale: 0.65 })));
  // fronds are thin and translucent: they shade only lightly (no deep violet in backlight)
  if (fr.length) g.add(new THREE.Mesh(mergeGeometries(fr), styleMat(P.frond[0], P.frond[1], trunkH - 3, trunkH + 3.5, { side: THREE.DoubleSide, local: true, sway: P.sway ?? 0.8, camFade: true, tintVar: 0.6, shadeScale: 0.35 })));
  return { group: g, leaves: null, trunkR: tr, size: [trunkH + 3, reach] };
}

export const makeTree = (P, seed, opts) => (P.kind === 'palm' ? palmTree(seed, P) : branchTree(seed, P, opts));
