// Parametric trees for the Stanford map, tuned by hand in treelab.html (presets: foliage-presets.js).
//   branchTree: a real branching skeleton (one continuous tapered tube per branch, parallel-transport frames,
//     gnarl / rise / droop bending each segment) with leaf-card clumps scattered along the outer twigs, so the
//     crown is a loose cloud of clumps with branches showing through instead of one leaf ball on a pole.
//   palmTree: the Canary Island date palm of Palm Drive.
// Both return { group, leaves, trunkR, size: [height, crown radius] }; group.children = [wood, fill?, leaves?],
// the shape forest() (stanford.js) instances and bakes impostors from.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { styleMat, at, rng, U, FOG, SHADOW, CAMFADE, TOON } from './kit.js';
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
  // Shadow-only canopy: the leaf cards turn to face the camera, so they can't cast into the sun's depth map; a
  // low blob per clump does instead. Layer 1: only the shadow camera draws it (kit.js renderShadows).
  if (clumps.length && P.shadow !== 0) {
    const k = 0.8 * (P.shadow ?? 1);
    const caster = new THREE.Mesh(mergeGeometries(clumps.map(({ c, r: cr, t }) => at(new THREE.IcosahedronGeometry(1, 0), c.x, c.y, c.z, cr * k * stretch, cr * k * flat, cr * k, Math.atan2(-t.z, t.x)))),
      styleMat('#000', '#000', 0, 1));
    caster.layers.set(1); caster.userData.shadowOnly = true; g.add(caster);
  }
  let leaves = null;
  if (CP.length) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(CP, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(CN, 3));
    geo.setAttribute('aCorner', new THREE.Float32BufferAttribute(CC, 2)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(CU, 2));
    geo.setAttribute('aRand', new THREE.Float32BufferAttribute(CR, 1)); geo.setIndex(CI);
    leaves = new THREE.Mesh(geo, leafMaterial({ size: P.leafSize, leaf: P.leaf, baseY: lo, topY: top, fadeFar, sway, aspect: P.cardAspect ?? 1, spin: P.cardSpin ?? 1, tex: P.leafTex ?? 'puff', ramp: P.ramp ?? 0, glow: P.glow ?? 0 }));
    leaves.frustumCulled = false; g.add(leaves);
  }
  return { group: g, leaves, trunkR: P.trunkR * (1 + P.flare * 0.5), size: [top, Math.max(crownR, 0.5)] };
}

// ---------------------------------------------------------------- palm
// Canary Island date palm (Phoenix canariensis), the palm of Palm Drive, built the way a stylised game's foliage
// artist would: read as a mass first, detail second.
//   trunk: a stout grey-brown column, flared at the foot, with the leaf-base scars as a small painted diamond
//     texture (no relief), swelling under the crown into the orange-brown "pineapple" of pruned frond bases, which
//     carries a few rows of cut stubs for its knobbly outline.
//   crown: ~110 fronds on a golden-angle spiral, the youngest upright in the middle, the oldest arching out and
//     hanging below the pineapple, so the outline is a full weeping dome. Each frond is one broad card, V-folded
//     along its midrib and bent along its arc, painted with overlapping leaflets (solid toward the midrib, a
//     feathered edge). Normals lean toward the crown's own sphere, so the crown shades as one lit-above,
//     shaded-below volume; a dark core fills its middle.
//   orange date stalks hang from among the lowest fronds.
// Two meshes (wood, fronds), two materials shared by every instance.
// P: height (clear trunk), trunkR, flare, lean, knob (pineapple width x trunk), knobH, fronds, frondLen, frondW,
//    rise (youngest fronds' angle above horizontal, rad), spread (oldest fronds' angle below it), droop (arch),
//    fold (V), fruit, sway, frond [shade, mid, lit], rachis, bark [dark, light], boss [dark, light], fruitCol [2].
// opts.height overrides P.height (the map builds a short, a medium and a tall palm from the one preset).
const palmTex = {};
function frondTexture() { // R: painted value, G: midrib, A: silhouette. u across the frond (0.5 = midrib), v base -> tip
  if (palmTex.frond) return palmTex.frond;
  const W = 256, H = 1024, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d', { willReadFrequently: true }), rnd = rng(77), cx = W / 2, N = 40, half = W / 2 - 3;
  const ss = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let i = N - 1; i >= 0; i--) for (const sgn of [-1, 1]) { // tip first: leaflets nearer the base lie over the next
    const t = 0.04 + 0.83 * (i + (sgn > 0 ? 0.5 : 0) + rnd() * 0.3) / N, y0 = t * H;
    const env = (0.3 + 0.7 * ss(0.04, 0.3, t)) * (1 - 0.62 * ss(0.5, 0.87, t)) * (0.88 + rnd() * 0.12); // short spines at the base, long mid-frond, shorter to the tip
    const th = (72 - 50 * (t / 0.87) ** 1.5 + (rnd() - 0.5) * 8) * DEG, lat = half * env, along = Math.min(lat / Math.tan(th), H * 0.995 - y0); // leaflets sweep toward the tip
    const wb = H * 0.83 / N * (t < 0.12 ? 0.6 : 1.22), tx = cx + sgn * lat, ty = y0 + along, v = Math.round(255 * (0.58 + rnd() * 0.42));
    const g = x.createLinearGradient(cx, y0, tx, ty); g.addColorStop(0, `rgb(${Math.round(v * 0.62)},0,0)`); g.addColorStop(0.55, `rgb(${v},0,0)`); g.addColorStop(1, `rgb(${Math.min(255, v + 30)},0,0)`);
    x.fillStyle = g; x.beginPath(); x.moveTo(cx, y0 - wb * 0.5);
    x.quadraticCurveTo(cx + sgn * lat * 0.55, y0 + along * 0.5 - wb * 0.62, tx, ty);
    x.quadraticCurveTo(cx + sgn * lat * 0.5, y0 + along * 0.5 + wb * 0.5, cx, y0 + wb * 0.6); x.fill();
  }
  x.fillStyle = 'rgb(255,255,0)'; x.beginPath(); x.moveTo(cx - 7, 0); x.lineTo(cx + 7, 0); x.lineTo(cx + 1.2, H * 0.97); x.lineTo(cx - 1.2, H * 0.97); x.fill(); // the midrib
  const d = x.getImageData(0, 0, W, H).data;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 8) { d[i] = 190; d[i + 1] = 0; } // no dark fringe in the mips
  const t = new THREE.DataTexture(new Uint8Array(d.buffer), W, H, THREE.RGBAFormat);
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  return (palmTex.frond = t);
}
function barkTexture() { // one tile = two leaf-base scars across, two rows: lit upper face, dark groove under each
  if (palmTex.bark) return palmTex.bark;
  const S = 64, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d'), rnd = rng(5);
  x.fillStyle = 'rgb(70,70,70)'; x.fillRect(0, 0, S, S);
  for (const [cx, cy] of [[0, 0], [S, 0], [0, S], [S, S], [S / 2, S / 2]]) {
    const hw = S / 2 - 2.5, hh = S / 2 - 3.5, g = x.createLinearGradient(0, cy - hh, 0, cy + hh);
    g.addColorStop(0, 'rgb(235,235,235)'); g.addColorStop(0.55, 'rgb(180,180,180)'); g.addColorStop(1, 'rgb(120,120,120)');
    x.fillStyle = g; x.beginPath(); x.moveTo(cx - hw, cy - 2); x.quadraticCurveTo(cx, cy - hh * 1.5, cx + hw, cy - 2); x.quadraticCurveTo(cx, cy + hh * 1.9, cx - hw, cy - 2); x.fill();
  }
  for (let i = 0; i < 26; i++) { x.fillStyle = `rgba(${rnd() < 0.5 ? 40 : 250},0,0,0.1)`; x.fillRect(rnd() * S, rnd() * S, 2 + rnd() * 7, 1.5); } // fibre flecks
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4;
  return (palmTex.bark = t);
}
const PALM_VS = /* glsl */`
uniform float uTime, uSway; uniform vec2 uWind;
attribute vec4 aF; attribute vec3 aCol;
varying vec3 vWorld, vN, vOrigin, vCol; varying vec2 vUv; varying vec4 vF;
void main(){
  mat4 M = modelMatrix;
  #ifdef USE_INSTANCING
  M = modelMatrix * instanceMatrix;
  #endif
  vec4 wc = M * vec4(position, 1.0);
  #ifdef FROND
  // each frond bobs and swings from its base, tips most (aF.z = 0 at the base .. 1 at the tip, aF.w = its phase)
  float ph = aF.w * 6.2831 + M[3].x * 0.37 + M[3].z * 0.23, w = aF.z * uSway * length(M[1].xyz), ws = clamp(length(uWind), 0.3, 1.5);
  wc.y += (sin(uTime * 1.25 + ph) * 0.2 + sin(uTime * 2.7 + ph * 2.3) * 0.05) * w * ws;
  wc.xz += normalize(uWind + 1e-4) * (sin(uTime * 0.9 + ph * 0.5) * 0.16 + 0.08) * w * ws + vec2(cos(ph * 5.0), sin(ph * 5.0)) * sin(uTime * 1.6 + ph) * 0.07 * w;
  #endif
  vWorld = wc.xyz; vOrigin = M[3].xyz; vN = normalize(mat3(M) * normal); vUv = uv; vF = aF; vCol = aCol;
  gl_Position = projectionMatrix * viewMatrix * wc;
}`;
const PALM_TINT = /* glsl */`
  float th = fract(sin(dot(vOrigin.xz, vec2(12.9898, 78.233))) * 43758.5453); // each palm its own hue (as the other trees)
  col *= mix(vec3(1.0), mix(vec3(1.06, 1.03, 0.86), vec3(0.88, 0.98, 1.05), th) * (0.92 + 0.14 * fract(th * 7.3)), uTint);`;
const FROND_FS = /* glsl */`${FOG}${SHADOW}${CAMFADE}
uniform sampler2D uMap; uniform vec3 uLeafShade, uLeafMid, uLeafLit, uRachis, uLightDir, uSunTint; uniform float uTint;
varying vec3 vWorld, vN, vOrigin; varying vec2 vUv; varying vec4 vF;
void main(){
  vec4 tx = texture2D(uMap, vUv); if (tx.a < 0.38) discard;
  camFade(vWorld); lodFade(vOrigin);
  vec3 n = normalize(vN);
  float under = gl_FrontFacing ? 0.0 : 1.0, sh = shadowAt(vWorld + n * 0.35), d = dot(n, uLightDir), day = min(uShadowOn, 1.0);
  // three toon bands across the crown's volume, broken up by the painted leaflets; vF.x: this frond's own value,
  // vF.y: depth inside the crown
  float l = (d * 0.5 + 0.5) * mix(0.74, 1.0, sh) + (tx.r - 0.72) * 0.42 + vF.x - vF.y * 0.26 - under * 0.14;
  vec3 col = mix(uLeafShade, uLeafMid, smoothstep(0.38, 0.52, l));
  col = mix(col, uLeafLit * uSunTint, smoothstep(0.70, 0.84, l));
  col *= 0.84 + 0.24 * tx.r; // the painted leaflets still show inside a band
  col = mix(col, uRachis * mix(0.55, 1.0, sh * smoothstep(-0.1, 0.3, d)), tx.g * 0.65); // the pale midrib
  // seen from underneath, sunlit leaflets glow yellow-green
  col = mix(col, uLeafLit * uSunTint * vec3(1.08, 1.0, 0.62), under * 0.42 * sh * day * smoothstep(0.0, 0.5, d) * (1.0 - tx.g));
  ${PALM_TINT}
  col += uLeafLit * 0.3 * pow(max(dot(normalize(vWorld - cameraPosition), uLightDir), 0.0), 5.0) * sh * day; // backlit rim
  gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
}`;
const PALM_WOOD_FS = /* glsl */`${FOG}${SHADOW}${CAMFADE}
uniform vec3 uLightDir, uShadeColor, uSunTint; uniform float uShade, uShadeScale, uTint;
${TOON}
uniform sampler2D uMap; uniform vec2 uTile;
varying vec3 vWorld, vN, vOrigin, vCol; varying vec2 vUv; varying vec4 vF;
void main(){
  camFade(vWorld); lodFade(vOrigin);
  vec3 col = vCol * mix(1.0, 0.5 + 0.72 * texture2D(uMap, vUv * uTile).r, vF.x); // vF.x: how much of the scar pattern shows
  vec3 n = normalize(vN);
  col = toonShade(col, n, dot(n, uLightDir), shadowAt(vWorld + n * 0.08), uShade * uShadeScale);
  gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
}`;
const palmFrondMat = P => new THREE.ShaderMaterial({
  side: THREE.DoubleSide, defines: { FROND: 1 }, vertexShader: PALM_VS, fragmentShader: FROND_FS,
  uniforms: { ...U, uMap: { value: frondTexture() }, uSway: { value: P.sway ?? 1 }, uTint: { value: 0.6 }, uLodFade: { value: new V3() },
    uLeafShade: { value: new THREE.Color(P.frond[0]) }, uLeafMid: { value: new THREE.Color(P.frond[1]) }, uLeafLit: { value: new THREE.Color(P.frond[2]) }, uRachis: { value: new THREE.Color(P.rachis ?? '#b9c26a') } },
});
const palmWoodMat = (P, tile) => new THREE.ShaderMaterial({
  vertexShader: PALM_VS, fragmentShader: PALM_WOOD_FS,
  uniforms: { ...U, uMap: { value: barkTexture() }, uSway: { value: 0 }, uTint: { value: 0 }, uLodFade: { value: new V3() }, uShadeScale: { value: 0.8 }, uTile: { value: tile } },
});

export function palmTree(seed, P, { height } = {}) {
  const r = rng(seed * 7919 + 13), rr = (a, b) => a + (b - a) * r(), lerp = THREE.MathUtils.lerp, ss = THREE.MathUtils.smoothstep;
  const H = height ?? P.height, tr = P.trunkR, knobH = P.knobH ?? 1.7, knob = P.knob ?? 1.7, flare = P.flare ?? 0.35, top0 = H + knobH;
  const la = r() * 6.283, lean = (P.lean ?? 0) * H;
  const axis = y => { const k = Math.max(0, y / H) ** 2 * lean; return new V3(Math.cos(la) * k, y, Math.sin(la) * k); }; // a gently curved trunk
  const rad = y => {
    if (y <= H) return tr * (1 + flare * Math.exp(-Math.max(0, y) / 0.9)) * (1 + 0.1 * ss(y, H - 2.5, H));
    const k = (y - H) / knobH;
    return tr * (1.1 + (knob - 1.1) * ss(k, 0, 0.42)) * (1 - 0.3 * ss(k, 0.7, 1));
  };
  const col = h => new THREE.Color(h), bark = P.bark.map(col), boss = (P.boss ?? ['#6f4a2c', '#a8743f']).map(col), fruitC = (P.fruitCol ?? ['#c8641e', '#eda03c']).map(col);

  // ---- wood: trunk + pineapple (one tube), stubs, the crown's dark core, date stalks
  const W = { P: [], N: [], UV: [], I: [] }, WC = [], WF = [];
  const paint = (c, mix = 0) => { for (let i = WC.length / 3, n = W.P.length / 3; i < n; i++) { WC.push(c.r, c.g, c.b); WF.push(mix, 0, 0, 0); } };
  const RAD = 10, ys = [-0.4, 0.1, 0.4, 0.8, 1.4, 2.4];
  for (let n = Math.max(1, Math.round((H - 2.4) / 2.4)), i = 1; i <= n; i++) ys.push(2.4 + (H - 2.4) * i / n);
  const nTrunk = ys.length;
  for (const k of [0.14, 0.3, 0.48, 0.7, 0.88, 1]) ys.push(H + knobH * k);
  tube(ys.map(axis), ys.map(rad), RAD, W);
  const tmp = new THREE.Color();
  ys.forEach((y, i) => { // colour per ring: dark damp foot, weathered grey-brown column, warm orange-brown pineapple (shaded up under the fronds)
    if (i < nTrunk) tmp.copy(bark[0]).lerp(bark[1], 0.35 + 0.65 * ss(y, 0, 1.6)).multiplyScalar(i === nTrunk - 1 ? 0.86 : 0.94 + 0.12 * r());
    else { const k = (y - H) / knobH; tmp.copy(boss[1]).lerp(boss[0], 0.7 * ss(k, 0.25, 1)); }
    for (let j = 0; j <= RAD; j++) { WC.push(tmp.r, tmp.g, tmp.b); WF.push(1, 0, 0, 0); }
  });
  const face = (pts, hint, c, mix = 0) => { // a flat polygon facing `hint`
    const n = new V3().subVectors(pts[1], pts[0]).cross(new V3().subVectors(pts[2], pts[0])).normalize();
    if (n.dot(hint) < 0) { pts = pts.slice().reverse(); n.negate(); }
    const b = W.P.length / 3;
    for (const p of pts) { W.P.push(p.x, p.y, p.z); W.N.push(n.x, n.y, n.z); W.UV.push(0, 0); }
    for (let i = 1; i < pts.length - 1; i++) W.I.push(b, b + i, b + i + 1);
    paint(c, mix);
  };
  const up = new V3(0, 1, 0), stubLit = boss[1].clone().lerp(col('#d9b27a'), 0.45), stubDark = boss[0].clone().lerp(boss[1], 0.35);
  for (let row = 0; row < 4; row++) { // cut frond bases: wedges standing out and up from the pineapple
    const k = 0.14 + row * 0.2, y = H + knobH * k, n = 11, c = axis(y), R = rad(y) * 0.96, s = 0.85 + row * 0.1;
    for (let j = 0; j < n; j++) {
      const a = (j + 0.5 * (row % 2) + rr(-0.06, 0.06)) / n * 6.283, out = new V3(Math.cos(a), 0, Math.sin(a)), tan = new V3(-out.z, 0, out.x);
      const o = c.clone().addScaledVector(out, R), q = (u, v, w) => o.clone().addScaledVector(tan, u * s).addScaledVector(up, v * s).addScaledVector(out, w * s);
      const bl = q(-0.15, -0.14, 0), br = q(0.15, -0.14, 0), tl = q(-0.13, 0.12, 0), trr = q(0.13, 0.12, 0), eL = q(-0.09, 0.24, 0.15), eR = q(0.09, 0.24, 0.15);
      face([bl, br, eR, eL], out.clone().sub(up), stubDark, 0.6); face([tl, eL, eR, trr], up, stubLit);
      face([bl, eL, tl], tan.clone().negate(), boss[0]); face([br, trr, eR], tan, boss[0]);
    }
  }
  const head = axis(top0 - 0.1), core = col(P.frond[0]).multiplyScalar(0.62), coreTop = col(P.frond[1]).lerp(col(P.frond[2]), 0.5);
  { const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position, b = W.P.length / 3, cr = (P.frondLen ?? 5) * 0.17; // the crown's dark core, sitting on the pineapple
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); W.P.push(head.x + x * cr, head.y + 0.95 * cr + y * cr, head.z + z * cr); W.N.push(x, y, z); W.UV.push(0, 0); W.I.push(b + i);
      tmp.copy(core).lerp(coreTop, ss(y, -0.2, 0.8)); WC.push(tmp.r, tmp.g, tmp.b); WF.push(0, 0, 0, 0); } // from above it is the crown's sunlit heart
    g.dispose(); }
  for (let i = 0, n = Math.round(P.fruit ?? 5); i < n; i++) { // date stalks: an arching stem ending in a spray of hanging strands
    const a = (i + rr(0.1, 0.9)) / n * 6.283, out = new V3(Math.cos(a), 0, Math.sin(a)), tan = new V3(-out.z, 0, out.x), y = H + knobH * rr(0.72, 0.9);
    const p0 = axis(y).addScaledVector(out, rad(y) * 0.8), p1 = p0.clone().addScaledVector(out, 0.75).addScaledVector(up, 0.3), p2 = p1.clone().addScaledVector(out, 0.6).addScaledVector(up, -0.2);
    tube([p0, p1, p2], [0.06, 0.05, 0.04], 3, W); paint(fruitC[1]);
    for (let k = 0; k < 8; k++) {
      const s0 = p1.clone().lerp(p2, rr(0.4, 1)), e = p2.clone().addScaledVector(tan, rr(-0.5, 0.5)).addScaledVector(out, rr(-0.1, 0.5)).addScaledVector(up, -rr(0.6, 1.1));
      const m = s0.clone().lerp(e, 0.45).addScaledVector(up, 0.28).addScaledVector(out, 0.12);
      tube([s0, m, e], [0.026, 0.024, 0.016], 3, W); paint(fruitC[k % 2].clone().lerp(fruitC[1], r() * 0.4));
    }
  }
  const woodGeo = toGeo(W);
  woodGeo.setAttribute('aCol', new THREE.Float32BufferAttribute(WC, 3)); woodGeo.setAttribute('aF', new THREE.Float32BufferAttribute(WF, 4));

  // ---- fronds
  const FP = [], FN = [], FU = [], FF = [], FI = [], nf = Math.round(P.fronds), SEG = 6;
  const p = new V3(), d = new V3(), side = new V3(), nrm = new V3(), e = new V3(), hn = new V3(), vn = new V3(), hz = new V3();
  let reach = 0, low = top0, top = top0;
  for (let i = 0; i < nf; i++) {
    const age = (i + 0.5) / nf, az = i * 2.39996 + rr(-0.2, 0.2), swirl = rr(-0.3, 0.3);
    hz.set(Math.cos(az), 0, Math.sin(az));
    const by = H + knobH * (1 - 0.3 * age), br = rad(by) * (0.2 + 0.7 * age);
    p.copy(axis(by)).addScaledVector(hz, br);
    const elev0 = lerp(P.rise ?? 1.4, -(P.spread ?? 0.3), age) + rr(-0.1, 0.1), arch = (P.droop ?? 1) * lerp(0.35, 1.2, age) * rr(0.85, 1.15);
    const L = P.frondLen * (0.7 + 0.3 * ss(age, 0, 0.35)) * rr(0.92, 1.08), roll = rr(-0.35, 0.35), fold = (P.fold ?? 0.45) * rr(0.8, 1.2);
    const tint = rr(-0.05, 0.05) + 0.07 - 0.15 * age, phase = r(), base = FP.length / 3;
    for (let s = 0, t0 = 0; s <= SEG; s++) {
      const t = 1 - (1 - s / SEG) ** 1.25, el = elev0 - arch * t ** 1.5, ya = az + swirl * t * t; // more steps toward the tip, where it bends
      d.set(Math.cos(ya) * Math.cos(el), Math.sin(el), Math.sin(ya) * Math.cos(el));
      if (s) p.addScaledVector(d, L * (t - t0)); t0 = t;
      side.set(-Math.sin(ya), 0, Math.cos(ya)); nrm.crossVectors(side, d).normalize(); if (nrm.dot(up) < 0 && el > -1.5) nrm.negate();
      side.crossVectors(d, nrm).normalize();
      side.applyAxisAngle(d, roll * (0.3 + 0.7 * t)); nrm.applyAxisAngle(d, roll * (0.3 + 0.7 * t));
      const w = P.frondW * 0.5 * (0.45 + 0.55 * ss(t, 0, 0.3) - 0.3 * ss(t, 0.72, 1)), f = fold * (1 - 0.4 * t);
      for (const sgn of [-1, 1]) {
        e.copy(side).multiplyScalar(sgn * Math.cos(f)).addScaledVector(nrm, Math.sin(f)).multiplyScalar(w).add(p);
        hn.copy(nrm).multiplyScalar(Math.cos(f)).addScaledVector(side, -sgn * Math.sin(f)); // this half's own face
        for (const [q, u] of [[p, 0.5], [e, 0.5 + sgn * 0.5]]) {
          vn.subVectors(q, head).normalize().multiplyScalar(0.7).addScaledVector(hn, 0.75).addScaledVector(up, 0.1).normalize(); // mostly the crown's sphere
          FP.push(q.x, q.y, q.z); FN.push(vn.x, vn.y, vn.z); FU.push(u, t);
          FF.push(tint, (1 - ss(t, 0.05, 0.5)) * (0.55 + 0.45 * age), t * t * (0.6 + 0.4 * age), phase);
        }
        reach = Math.max(reach, Math.hypot(e.x - head.x, e.z - head.z)); low = Math.min(low, e.y); top = Math.max(top, e.y);
      }
      if (s) { const a = base + (s - 1) * 4, b = a + 4; FI.push(a, a + 1, b, a + 1, b + 1, b, a + 2, b + 2, a + 3, a + 3, b + 2, b + 3); }
    }
  }
  const frondGeo = new THREE.BufferGeometry();
  frondGeo.setAttribute('position', new THREE.Float32BufferAttribute(FP, 3)); frondGeo.setAttribute('normal', new THREE.Float32BufferAttribute(FN, 3));
  frondGeo.setAttribute('uv', new THREE.Float32BufferAttribute(FU, 2)); frondGeo.setAttribute('aF', new THREE.Float32BufferAttribute(FF, 4));
  frondGeo.setAttribute('aCol', new THREE.Float32BufferAttribute(new Float32Array(FP.length), 3)); frondGeo.setIndex(FI);

  const g = new THREE.Group();
  g.add(new THREE.Mesh(woodGeo, palmWoodMat(P, new THREE.Vector2(Math.max(3, Math.round(2 * Math.PI * tr / 0.5)), 1 / 0.38))));
  g.add(new THREE.Mesh(frondGeo, palmFrondMat(P)));
  return { group: g, leaves: null, trunkR: tr * (1 + flare * 0.6), size: [top, reach], low };
}

export const makeTree = (P, seed, opts) => (P.kind === 'palm' ? palmTree(seed, P, opts) : branchTree(seed, P, opts));
