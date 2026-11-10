// Parametric trees for the Stanford map, tuned by hand in treelab.html (presets: foliage-presets.js).
//   branchTree: a real branching skeleton (one continuous tapered tube per branch, parallel-transport frames,
//     gnarl / rise / droop bending each segment) with leaf-cluster cards in clumps along the outer twigs, so the
//     crown is layered rounded masses with branches showing through instead of one leaf ball on a pole. Crowns,
//     bark, impostors and the far canopy share one light model (FOLIAGE_GLSL below).
//   palmTree: the Canary Island date palm of Palm Drive.
// Both return { group, leaves, trunkR, size: [height, crown radius] }; group.children = [wood, fill?, leaves?],
// the shape forest() (stanford.js) instances and bakes impostors from.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { styleMat, segGeo, at, rng, U, FOG, SHADOW, CAMFADE, TOON } from './kit.js';

// ---------------------------------------------------------------- broadleaf shading (crowns, impostors, far canopy)
// One light model for every tier, so a tree keeps its colours from the full mesh to the impostor to the far blob:
//   treeTint: each tree its own hue, value and saturation (broad ranges: groves get depth),
//   treeLod: the LOD crossfade. Each tree hands over inside its own narrow slice of the band, with complementary
//     interleaved-gradient noise on the two tiers (no holes, no Bayer screen-door),
//   foliageLight: albedo -> cool shade / mid / warm lit in four soft value bands along the puffy crown normal, darker
//     toward the crown's heart (ao), with a restrained glow when you look through the crown at the sun.
// Hosts include CAMFADE, SHADOW and TOON first and declare uLightDir and uSunTint.
export const FOLIAGE_GLSL = /* glsl */`
float fHash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float fIgn(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
vec3 treeTint(vec3 c, vec2 o){
  float h = fHash(o), h2 = fract(h * 7.31), h3 = fract(h * 23.71);
  c *= mix(vec3(1.12, 1.0, 0.78), vec3(0.86, 0.98, 1.10), h) * mix(0.74, 1.10, h2);
  return mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, mix(0.74, 1.06, h3));
}
void treeLod(vec3 o, vec3 band){ // band: x..y metres from the character, z = +1 dissolve out beyond it, -1 dissolve in
  if (band.z == 0.0) return;
  float w = (band.y - band.x) * 0.3, a = band.x + (band.y - band.x - w) * fHash(o.xz + 3.7);
  float k = smoothstep(a, a + w, distance(o.xz, uFocus.xz)), b = fIgn(gl_FragCoord.xy);
  if (band.z > 0.0 ? b < k : b >= k) discard;
}
vec3 foliageLight(vec3 alb, vec3 kS, vec3 kL, vec3 n, float sh, float ao, vec3 V){
  const vec3 Y = vec3(0.2126, 0.7152, 0.0722);
  float w = (dot(n, uLightDir) * 0.5 + 0.5) * mix(0.62, 1.0, sh) * mix(0.7, 1.0, ao);
  float t = w * 4.0, q = mix(w, (floor(t) + smoothstep(0.3, 0.7, fract(t))) * 0.25, 0.7);
  vec3 sun = mix(vec3(dot(uSunTint, Y)), uSunTint, 0.55) * 1.1; // leaves take the sun's colour only part-way: gold, never orange
  vec3 shade = alb * kS * (uFill / vec3(0.40, 0.50, 0.62)) * vec3(0.95, 1.24, 0.9), mid = alb * mix(vec3(1.0), sun, 0.5) * vec3(0.98, 1.07, 0.94), lit = alb * kL * sun * vec3(1.04, 1.1, 0.98);
  vec3 c = mix(shade, mid, smoothstep(0.18, 0.42, q));
  c = mix(c, lit, smoothstep(0.56, 0.94, q));
  c += lit * 0.3 * pow(max(dot(V, uLightDir), 0.0), 5.0) * sh * min(uShadowOn, 1.0) * (0.4 + 0.6 * ao); // sun through the leaves
  return c;
}`;

// Leaf-cluster cards. Each card is a small bough: a lumpy clump of many little leaves over a dark heart, so a crown
// built from a few hundred cards reads as foliage masses with a leafy fringe, not as single giant leaves.
// Red = leaf tone (dark gaps .. light outer leaves), alpha = silhouette. Styles follow the campus trees:
//   'oak' small stiff ovals (coast live oak, most broadleaf trees), 'fine' slim little leaves (olive, shrubs),
//   'euc' long hanging sickles (eucalyptus), 'needle' short sprays along twigs (cedar, redwood, cypress).
const crownTex = new Map(), STYLES = ['oak', 'fine', 'euc', 'needle'];
export function crownTexture(style) {
  if (!STYLES.includes(style)) style = 'oak';
  if (crownTex.has(style)) return crownTex.get(style);
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d'), rnd = rng(STYLES.indexOf(style) * 97 + 5);
  const lobes = [[S / 2, S / 2, S * 0.2]], nl = style === 'euc' ? 4 : 6;
  for (let i = 0; i < nl; i++) {
    const a = (i + rnd() * 0.7) / nl * Math.PI * 2, d = S * (0.12 + 0.07 * rnd()) * (style === 'euc' ? 0.7 : 1);
    lobes.push([S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d * (style === 'euc' ? 0.6 : 0.92) - (style === 'euc' ? S * 0.1 : 0), S * (0.15 + 0.04 * rnd())]);
  }
  const heart = { oak: 0.74, fine: 0.62, euc: 0.4, needle: 0.6 }[style];
  x.fillStyle = 'rgb(62,62,62)';
  for (const [lx, ly, lr] of lobes) { x.beginPath(); x.arc(lx, ly, lr * heart, 0, 7); x.fill(); }
  const leaves = [], N = { oak: 170, fine: 210, euc: 64, needle: 230 }[style];
  for (let i = 0; i < N; i++) {
    const [lx, ly, lr] = lobes[Math.floor(rnd() * lobes.length)], a = rnd() * Math.PI * 2, e = Math.sqrt(rnd()), d = lr * e;
    const px = lx + Math.cos(a) * d, py = ly + Math.sin(a) * d, out = Math.atan2(py - S / 2, px - S / 2);
    let len, wid, ang;
    if (style === 'oak') { len = S * (0.066 + 0.034 * rnd()); wid = len * 0.52; ang = out + (rnd() - 0.5) * 1.8; }
    else if (style === 'fine') { len = S * (0.07 + 0.035 * rnd()); wid = len * 0.24; ang = out + (rnd() - 0.5) * 1.5; }
    else if (style === 'euc') { len = S * (0.17 + 0.09 * rnd()); wid = len * 0.15; ang = Math.PI / 2 + (rnd() - 0.5) * 1.0; }
    else { len = S * (0.05 + 0.03 * rnd()); wid = len * 0.2; ang = out + (rnd() - 0.5) * 1.1; }
    leaves.push([px, py, ang, len, wid, 112 + 88 * e + 34 * (1 - py / S) + rnd() * 34, rnd() - 0.5]);
  }
  leaves.sort((a, b) => a[5] - b[5]); // darker inner leaves first, the light outer ones over them
  for (const [px, py, ang, len, wid, v, bend] of leaves) {
    x.save(); x.translate(px, py); x.rotate(ang);
    const g = x.createLinearGradient(0, 0, len, 0), v0 = Math.max(0, v - 46) | 0, v1 = Math.min(255, v + 12) | 0;
    g.addColorStop(0, `rgb(${v0},${v0},${v0})`); g.addColorStop(1, `rgb(${v1},${v1},${v1})`);
    x.fillStyle = g; x.beginPath(); x.moveTo(0, 0);
    const k = style === 'euc' ? bend * len * 0.5 : 0; // sickle curve
    x.quadraticCurveTo(len * 0.45, -wid + k, len, k * 0.6); x.quadraticCurveTo(len * 0.5, wid + k, 0, 0); x.fill();
    x.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4;
  crownTex.set(style, t);
  return t;
}

// Camera-facing leaf cards (geometry: position = card centre, normal = the crown's soft shading normal, aCorner, uv,
// aRand, aAO = 0 at the crown's heart .. 1 on its surface). size = card half-width (m); aspect > 1 makes cards wider
// than tall; spin < 1 keeps them near level (painted light side up). puff: each card bulges like a small cushion.
// leaf = [shade, mid, lit]: mid is the albedo, the other two set the species' shade and lit tints (foliageLight).
// uBake (impostor atlas, stanford.js bakeImpostors): 1 writes the unlit albedo, 2 the normal (length = ao).
export function crownMaterial({ size, leaf, baseY, topY, sway = 0, aspect = 1, spin = 1, tex = 'oak', puff = 0.55 }) {
  const [s, m, l] = leaf.map(h => new THREE.Color(h)), ratio = (a, b) => new THREE.Vector3(a.r / Math.max(b.r, 0.02), a.g / Math.max(b.g, 0.02), a.b / Math.max(b.b, 0.02));
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      ...U, uMap: { value: crownTexture(tex) }, uLeaf: { value: size }, uLeafMid: { value: m }, uKS: { value: ratio(s, m) }, uKL: { value: ratio(l, m) },
      uBaseY: { value: baseY }, uTopY: { value: topY }, uFadeFar: { value: 0 }, uLodFade: { value: new THREE.Vector3() }, uTint: { value: 1 }, uSway: { value: sway },
      uAspect: { value: aspect }, uSpin: { value: spin }, uPuff: { value: puff }, uBake: { value: 0 },
    },
    vertexShader: /* glsl */`
    uniform float uTime, uLeaf, uSway, uAspect, uSpin, uPuff, uBake; uniform vec3 uFocus; attribute vec2 aCorner; attribute float aRand, aAO;
    varying vec3 vWorld, vN, vOrigin, vBulge; varying vec2 vUv; varying float vRand, vLY, vAO;
    void main(){
      vLY = position.y; vAO = aAO;
      mat4 M = modelMatrix;
      #ifdef USE_INSTANCING
      M = modelMatrix * instanceMatrix;
      #endif
      vec4 wc = M * vec4(position, 1.0);
      float k = uSway * max(wc.y - M[3].y, 0.) * 0.02; // kit.js VS: cards stay on their branches
      wc.x += sin(uTime * 1.4 + M[3].x * 0.3 + wc.y * 0.15) * k; wc.z += cos(uTime * 1.1 + M[3].z * 0.3) * k * 0.7;
      vWorld = wc.xyz; vOrigin = M[3].xyz; vN = normalize(mat3(M) * normal); vUv = uv; vRand = aRand;
      vec4 mv = viewMatrix * wc;
      float a = (aRand - 0.5) * 6.2831 * uSpin + sin(uTime * 1.7 + aRand * 20.0) * 0.06 * min(uSway, 1.0), fade = 1.0;
      if (uBake < 0.5) { // whole cards shrink away near the lens and around the camera-to-character sightline (never a slab in view)
        vec3 ab = uFocus - cameraPosition; float t = dot(wc.xyz - cameraPosition, ab) / max(dot(ab, ab), 1e-4);
        fade = smoothstep(1.2, 3.8, distance(wc.xyz, cameraPosition));
        if (t > 0.0 && t < 1.0) { float r = mix(4.2, 1.8, t); fade *= smoothstep(r * 0.55, r, distance(wc.xyz, cameraPosition + ab * t)); }
        fade *= max(smoothstep(2.2, 3.4, distance(wc.xz, uFocus.xz)), smoothstep(uFocus.y + 1.6, uFocus.y + 2.8, wc.y)); // head-room pocket
      }
      vec2 c = mat2(cos(a), -sin(a), sin(a), cos(a)) * (aCorner * vec2(sqrt(uAspect), 1.0 / sqrt(uAspect)));
      mv.xy += c * uLeaf * length(M[0].xyz) * fade * (0.8 + 0.4 * fract(aRand * 7.0));
      vBulge = (vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * c.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * c.y) * uPuff;
      gl_Position = projectionMatrix * mv;
    }`,
    fragmentShader: /* glsl */`${FOG}${SHADOW}${CAMFADE}
    uniform vec3 uLightDir, uShadeColor, uSunTint;
    ${TOON}${FOLIAGE_GLSL}
    uniform sampler2D uMap; uniform vec3 uLeafMid, uKS, uKL; uniform float uBaseY, uTopY, uTint, uBake;
    varying vec3 vWorld, vN, vOrigin, vBulge; varying vec2 vUv; varying float vRand, vLY, vAO;
    void main(){
      vec4 tx = texture2D(uMap, vUv);
      vec3 n = normalize(vN + vBulge);
      float ao = clamp(vAO * (0.5 + 0.62 * tx.r), 0.0, 1.0);
      if (uBake > 1.5) { if (length(vUv - 0.5) > 0.5) discard; gl_FragColor = vec4(0.5 + 0.5 * n * (0.35 + 0.65 * ao), 1.0); return; } // whole discs: the normal map is dilated past the leaf edges
      float dist = distance(vWorld, cameraPosition);
      if (tx.a < (uBake > 0.5 ? 0.5 : mix(0.5, 0.3, smoothstep(30.0, 150.0, dist)))) discard; // far cards keep their coverage as the mips blur the leaves
      vec3 alb = uLeafMid * (0.62 + 0.5 * tx.r) * mix(0.74, 1.0, ao) * mix(0.88, 1.06, clamp((vLY - uBaseY) / (uTopY - uBaseY), 0., 1.));
      alb *= mix(vec3(1.07, 1.02, 0.86), vec3(0.93, 1.0, 1.08), fract(vRand * 13.7)); // bough to bough
      if (uBake > 0.5) { gl_FragColor = vec4(alb, 1.0); return; }
      treeLod(vOrigin, uLodFade); // no camFade: near the lens and the character whole cards shrink away (vertex shader), so leaves never screen-door
      if (uTint > 0.) alb = mix(alb, treeTint(alb, vOrigin.xz), uTint);
      vec3 col = foliageLight(alb, uKS, uKL, n, shadowAt(vWorld + uLightDir * 1.6 + n * 0.8), ao, normalize(vWorld - cameraPosition));
      gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
    }`,
  });
}

// Trunk and limbs: bark plates, a foot sunk into contact shade, limbs darkening as they enter the crown.
export function barkMaterial({ bark, topY, crownY, sway = 0 }) {
  return new THREE.ShaderMaterial({
    uniforms: { ...U, uBark0: { value: new THREE.Color(bark[0]) }, uBark1: { value: new THREE.Color(bark[1]) }, uTopY: { value: topY }, uCrownY: { value: crownY },
      uSway: { value: sway }, uLodFade: { value: new THREE.Vector3() }, uTint: { value: 1 }, uBake: { value: 0 } },
    vertexShader: /* glsl */`
    uniform float uTime, uSway;
    varying vec3 vWorld, vN, vOrigin; varying vec2 vUv; varying float vLY;
    void main(){ vUv = uv; vLY = position.y;
      mat4 m = modelMatrix;
      #ifdef USE_INSTANCING
      m = modelMatrix * instanceMatrix;
      #endif
      vec4 wp = m * vec4(position, 1.0);
      float k = uSway * max(wp.y - m[3].y, 0.) * 0.02;
      wp.x += sin(uTime * 1.4 + m[3].x * 0.3 + wp.y * 0.15) * k; wp.z += cos(uTime * 1.1 + m[3].z * 0.3) * k * 0.7;
      vOrigin = m[3].xyz; vWorld = wp.xyz; vN = normalize(mat3(m) * normal); gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: /* glsl */`${FOG}${SHADOW}${CAMFADE}
    uniform vec3 uLightDir, uShadeColor, uSunTint, uBark0, uBark1; uniform float uShade, uTopY, uCrownY, uTint, uBake;
    ${TOON}${FOLIAGE_GLSL}
    varying vec3 vWorld, vN, vOrigin; varying vec2 vUv; varying float vLY;
    void main(){
      vec3 n = normalize(vN);
      if (uBake > 1.5) { gl_FragColor = vec4(0.5 + 0.5 * n, 0.0); return; }
      vec3 col = mix(uBark0, uBark1, smoothstep(0.0, 0.5, vLY / uTopY));
      col *= 0.88 + 0.2 * smoothstep(0.3, 0.7, fract(vUv.x * 4.0 + sin(vUv.y * 1.9) * 0.3)); // bark plates
      col *= mix(0.45, 1.0, smoothstep(0.15, 1.5, vLY)); // the foot stands in contact shade
      col *= mix(1.0, 0.58, smoothstep(uCrownY - 0.8, uCrownY + 1.6, vLY)); // limbs go dark inside the crown
      if (uBake > 0.5) { gl_FragColor = vec4(col, 1.0); return; }
      camFade(vWorld); treeLod(vOrigin, uLodFade);
      col *= mix(1.0, 0.86 + 0.26 * fHash(vOrigin.xz + 1.3), uTint);
      col = toonShade(col, n, dot(n, uLightDir), shadowAt(vWorld + n * 0.08), uShade * 0.85);
      gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
    }`,
  });
}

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
//   shell (0 cards fill each clump .. 1 cards sit on its surface), leafTex ('oak' | 'fine' | 'euc' | 'needle'),
//   softness (0 = each clump shades as its own cloud, 1 = the whole crown as one ball), puff (card cushion),
//   radial (tube sides), sway, leaf [shade, mid, lit], bark [dark, light], tall (far blob spans the height: spires).
export function branchTree(seed, P) {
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
  // Shading normals: part the whole crown's dome (softness), part the pad's own cushion, tipped up a little so tops
  // catch the sun and undersides fall into shade. aAO: 0 at the crown's heart, 1 at its surface.
  const CP = [], CN = [], CC = [], CU = [], CR = [], CA = [], CI = [], d = new V3(), side = new V3(), on = new V3(), shell = P.shell ?? 0;
  const mid = new V3(cc.x, (top + lo) / 2, cc.z), rx = Math.max(crownR, 0.5), ry = Math.max((top - lo) / 2, 0.5), heart = new V3(cc.x, lo + (top - lo) * 0.3, cc.z);
  let q = 0;
  for (const { c, r: cr, t } of clumps) {
    side.set(-t.z, 0, t.x);
    const n = Math.round(10 * P.density * cr * cr + 4);
    for (let j = 0; j < n; j++) {
      do d.set(rr(-1, 1), rr(-1, 1), rr(-1, 1)); while (d.lengthSq() > 1 || d.lengthSq() < 0.03);
      d.normalize(); if (d.y < 0) d.y *= 0.55; // rounder on top, flatter underneath
      const f = rr(0.5 + 0.38 * shell, 1 + 0.06 * shell), k = cr * f, p = c.clone().addScaledVector(t, d.x * stretch * k).addScaledVector(side, d.z * k); p.y += d.y * flat * k;
      on.copy(t).multiplyScalar(d.x / stretch).addScaledVector(side, d.z); on.y = d.y / flat; on.normalize(); // the pad's own surface normal: lit tops, shaded undersides
      const nrm = p.clone().sub(heart).normalize().multiplyScalar(P.softness).addScaledVector(on, 1 - P.softness); nrm.y += 0.18; nrm.normalize();
      const rel = Math.min(1, Math.hypot((p.x - mid.x) / rx, (p.y - mid.y) / ry, (p.z - mid.z) / rx)), ao = Math.min(1, (0.3 + 0.9 * rel * rel) * (0.72 + 0.28 * f));
      const ra = r();
      for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { CP.push(p.x, p.y, p.z); CN.push(nrm.x, nrm.y, nrm.z); CC.push(x, y); CU.push((x + 1) / 2, (y + 1) / 2); CR.push(ra); CA.push(ao); }
      CI.push(q, q + 1, q + 2, q, q + 2, q + 3); q += 4;
    }
  }

  const g = new THREE.Group(), sway = P.sway ?? 1;
  const woodGeo = toGeo(wood), bark = new THREE.Mesh(woodGeo, barkMaterial({ bark: P.bark, topY: Math.max(top, 1), crownY: clumps.length ? lo + (top - lo) * 0.25 : 1e3, sway }));
  g.add(bark);
  // Shadow-only canopy: the leaf cards turn to face the camera, so they can't cast into the sun's depth map; a
  // low blob per clump does instead. Layer 1: only the shadow camera draws it (kit.js renderShadows). The wood rides
  // along in it, so a tree is one draw call in the shadow pass (userData.noCast: forest() keeps the bark out of it).
  if (clumps.length && P.shadow !== 0) {
    const k = 0.8 * (P.shadow ?? 1); bark.userData.noCast = true;
    const caster = new THREE.Mesh(mergeGeometries([woodGeo.toNonIndexed()].concat(clumps.map(({ c, r: cr, t }) => at(new THREE.IcosahedronGeometry(1, 0), c.x, c.y, c.z, cr * k * stretch, cr * k * flat, cr * k, Math.atan2(-t.z, t.x))))),
      styleMat('#000', '#000', 0, 1));
    caster.layers.set(1); caster.userData.shadowOnly = true; g.add(caster);
  }
  let leaves = null;
  if (CP.length) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(CP, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(CN, 3));
    geo.setAttribute('aCorner', new THREE.Float32BufferAttribute(CC, 2)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(CU, 2));
    geo.setAttribute('aRand', new THREE.Float32BufferAttribute(CR, 1)); geo.setAttribute('aAO', new THREE.Float32BufferAttribute(CA, 1)); geo.setIndex(CI);
    leaves = new THREE.Mesh(geo, crownMaterial({ size: P.leafSize, leaf: P.leaf, baseY: lo, topY: top, sway, aspect: P.cardAspect ?? 1, spin: P.cardSpin ?? 1, tex: P.leafTex, puff: P.puff ?? 0.55 }));
    leaves.frustumCulled = false; g.add(leaves);
  }
  return { group: g, leaves, trunkR: P.trunkR * (1 + P.flare * 0.5), size: [top, Math.max(crownR, 0.5)], leaf: P.leaf, tall: !!P.tall };
}


// Canary Island date palm (Phoenix canariensis, Palm Drive), after the botany: a stout trunk tiled with spiral
// diamond leaf-base scars, a "pineapple" knob of pruned frond stubs under the crown, and a dense round crown of
// ~50-150 pinnate fronds 4-6 m long, set on a golden-angle spiral: the youngest stand up out of the top, the oldest
// arch out and droop below the knob. Each frond is a bent rachis carrying stiff leaflets that stand up in a V (and
// in two planes), drawn as alpha cards painted with leaflets; the lowest leaflets are short spines. Orange date
// stalks hang from among the frond bases.
// P: height (clear trunk), trunkR, flare, lean, relief, knob, knobH, fronds, frondLen, frondW, rise, spread, droop,
//    fold, planes, spines, leaflets, fruit, sway, bark [2], frond [2], fruitCol [2].
const leafletTex = new Map();
function leafletTexture(n) { // u: 0 at the rachis -> 1 at the leaflet tips; v: frond base -> tip. White on clear.
  n = Math.round(n);
  if (leafletTex.has(n)) return leafletTex.get(n);
  const W = 64, H = 1024, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'), rnd = rng(n * 31 + 7);
  x.fillStyle = '#fff'; x.fillRect(0, 0, W * 0.05, H); // the rachis
  for (let i = 0; i < n; i++) {
    const v = H * (1 - (i + 0.2 + rnd() * 0.5) / n), len = W * (0.78 + rnd() * 0.22), slant = H * (0.55 + rnd() * 0.3) / n * 2.4;
    const w = H / n * (0.42 + rnd() * 0.12); // leaflets slant toward the tip (up the texture is down the frond)
    x.beginPath(); x.moveTo(0, v + w * 0.5); x.lineTo(0, v - w * 0.5);
    x.quadraticCurveTo(len * 0.5, v - slant * 0.5 - w * 0.35, len, v - slant); x.quadraticCurveTo(len * 0.45, v - slant * 0.45 + w * 0.3, 0, v + w * 0.5);
    x.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; // flipY: canvas top = frond tip
  leafletTex.set(n, t);
  return t;
}

export function palmTree(seed, P) {
  const r = rng(seed * 7919 + 13), H = P.height * (0.95 + r() * 0.1), tr = P.trunkR, knobH = P.knobH ?? 1.6;
  const leanX = (r() - 0.5) * 2, leanZ = (r() - 0.5) * 2, lean = P.lean ?? 0;
  const axis = y => new V3(leanX * lean * H * (y / H) ** 2, y, leanZ * lean * H * (y / H) ** 2); // gently curved trunk
  // trunk + knob radius: tapering trunk, flared foot, swelling into the knob of frond stubs, closing over the crown
  const top = H + knobH;
  const rad = y => {
    if (y <= H) return tr * (1 - 0.12 * y / H) * (1 + (P.flare ?? 0.3) * Math.exp(-Math.max(0, y) / 0.7));
    const k = (y - H) / knobH;
    return tr * 0.88 * (1 + ((P.knob ?? 1.5) - 1) * Math.sin(Math.PI * Math.min(1, k * 0.85 + 0.1)) ** 0.8) * (1 - 0.55 * k ** 3);
  };
  // diamond leaf-base scars: a lattice of low pyramids, flat-shaded (faceted), bigger and deeper on the knob
  const WP = [], K = Math.max(8, Math.round(2 * Math.PI * tr / 0.36)), dA = 2 * Math.PI / K;
  const pt = (a, y, out) => { const p = axis(y), rr = rad(y) * out; return [p.x + Math.cos(a) * rr, y, p.z + Math.sin(a) * rr]; };
  for (let m = 0, y = -0.3; y < top; m++) {
    const onKnob = y > H - 0.2, rowH = onKnob ? 0.5 : 0.56, rel = (P.relief ?? 0.6) * (onKnob ? 0.45 : 0.22) * (y < 2 ? 0.5 : 1), gr = 1 - rel * 0.25; // bulge, groove
    for (let k = 0; k < K; k++) {
      const ac = (k + 0.5 * (m % 2)) * dA, ctr = pt(ac, y, 1 + rel), T = pt(ac, Math.min(top, y + rowH / 2), gr), B = pt(ac, y - rowH / 2, gr);
      const L = pt(ac - dA / 2, y, gr), R = pt(ac + dA / 2, y, gr);
      WP.push(...ctr, ...T, ...R, ...ctr, ...R, ...B, ...ctr, ...B, ...L, ...ctr, ...L, ...T);
    }
    y += rowH / 2;
  }
  const trunkGeo = new THREE.BufferGeometry(); trunkGeo.setAttribute('position', new THREE.Float32BufferAttribute(WP, 3));
  trunkGeo.computeVertexNormals();
  const TU = new Float32Array(WP.length / 3 * 2); for (let v = 0; v < TU.length / 2; v += 3) TU[v * 2] = 0.5; // u: 0.5 at each bulge, 0 in the grooves
  trunkGeo.setAttribute('uv', new THREE.BufferAttribute(TU, 2));

  // crown: fronds on a golden-angle spiral, youngest (age 0) upright at the top, oldest drooping low and outward
  const FP = [], FU = [], FI = [], nf = Math.round(P.fronds), segs = 8, planes = Math.round(P.planes ?? 1), sp = P.spines ?? 0.18;
  const head = axis(H), up = new V3(0, 1, 0);
  let reach = 0, low = top;
  const p = new V3(), d = new V3(), side = new V3(), nrm = new V3(), e = new V3();
  for (let i = 0; i < nf; i++) {
    const age = nf > 1 ? i / (nf - 1) : 0.5, az = i * 2.39996 + r() * 0.2;
    const hz = new V3(Math.cos(az), 0, Math.sin(az));
    const by = H + knobH * (0.92 - 0.75 * Math.sqrt(age)), br = rad(by) * (0.15 + 0.8 * Math.sqrt(age));
    p.set(head.x + hz.x * br, by, head.z + hz.z * br);
    const elev = THREE.MathUtils.lerp(P.rise ?? 1.25, -(P.spread ?? 0.35), age ** 0.8) + (r() - 0.5) * 0.18;
    d.copy(hz).multiplyScalar(Math.cos(elev)).setY(Math.sin(elev));
    const L = P.frondLen * (0.7 + 0.35 * age) * (0.9 + r() * 0.2), ds = L / segs, bend = (P.droop ?? 1) * (0.35 + 0.9 * age) * (0.85 + r() * 0.3);
    const fold = (P.fold ?? 0.5) + (r() - 0.5) * 0.15, roll = (r() - 0.5) * 0.3;
    const rows = []; // per step: point, side, normal, half width
    for (let s = 0; s <= segs; s++) {
      const t = s / segs, q = Math.min(1, Math.max(0, (t - sp) / (1 - sp)));
      const env = t < sp ? 0.1 + 0.15 * t / sp : 0.22 + 0.78 * Math.sin(Math.PI * (0.12 + 0.88 * q)) ** 0.7; // spines, full mid-frond, narrow tip
      side.crossVectors(d, up); if (side.lengthSq() < 1e-4) side.copy(hz).cross(up); side.normalize();
      nrm.crossVectors(side, d).normalize();
      side.applyAxisAngle(d, roll * t); nrm.applyAxisAngle(d, roll * t);
      rows.push([p.clone(), side.clone(), nrm.clone(), P.frondW * env]);
      reach = Math.max(reach, Math.hypot(p.x - head.x, p.z - head.z) + P.frondW * env * 0.5); low = Math.min(low, p.y);
      p.addScaledVector(d, ds); d.y -= bend * ds / L * 1.6; d.normalize(); // stiff rachis arching over under its weight
    }
    for (let pl = 0; pl < planes; pl++) for (const sgn of [-1, 1]) {
      const f = fold - pl * 0.55, wk = pl ? 0.85 : 1, base = FP.length / 3;
      for (let s = 0; s <= segs; s++) {
        const [c, sd, nn, w] = rows[s];
        e.copy(sd).multiplyScalar(sgn * Math.cos(f)).addScaledVector(nn, Math.sin(f)).multiplyScalar(w * wk).add(c);
        FP.push(c.x, c.y, c.z, e.x, e.y, e.z); FU.push(0, s / segs, 1, s / segs);
        if (s) { const q0 = base + (s - 1) * 2; FI.push(q0, q0 + 2, q0 + 1, q0 + 1, q0 + 2, q0 + 3); }
      }
    }
  }
  const frondGeo = new THREE.BufferGeometry();
  frondGeo.setAttribute('position', new THREE.Float32BufferAttribute(FP, 3)); frondGeo.setAttribute('uv', new THREE.Float32BufferAttribute(FU, 2));
  frondGeo.setIndex(FI); frondGeo.computeVertexNormals();

  // date stalks: orange, branching strands hanging out from among the lower frond bases
  const fruit = [];
  for (let i = 0, n = Math.round(P.fruit ?? 6); i < n; i++) {
    const az = r() * Math.PI * 2, hz = new V3(Math.cos(az), 0, Math.sin(az)), y = H + knobH * (0.25 + r() * 0.3);
    const a = axis(y).addScaledVector(hz, rad(y) * 0.95), b = a.clone().addScaledVector(hz, 0.7 + r() * 0.4).setY(y + 0.15);
    fruit.push(segGeo(a, b, 0.05, 0.035, 4));
    for (let k = 0; k < 7; k++) {
      const c = b.clone().add(new V3((r() - 0.5) * 0.5, -0.05, (r() - 0.5) * 0.5)), o = c.clone().addScaledVector(hz, 0.25 + r() * 0.3).setY(c.y - 0.9 - r() * 0.8);
      fruit.push(segGeo(b, c, 0.025, 0.02, 3), segGeo(c, o, 0.02, 0.012, 3));
    }
  }

  const g = new THREE.Group();
  g.add(new THREE.Mesh(trunkGeo, styleMat(P.bark[0], P.bark[1], 0, top, { local: true, camFade: true, shadeScale: 0.75, stripes: 1 }) /* stripes: dark grooves */));
  // leaflets: thin and translucent, so they shade only lightly; lower (older) fronds take the darker colour
  g.add(new THREE.Mesh(frondGeo, styleMat(P.frond[0], P.frond[1], low + 1, top + 1.5, { side: THREE.DoubleSide, local: true, sway: P.sway ?? 0.8, camFade: true, tintVar: 0.6, shadeScale: 0.45, map: leafletTexture(P.leaflets ?? 60) })));
  if (fruit.length) { const fc = P.fruitCol ?? ['#a8501c', '#f09a3a']; g.add(new THREE.Mesh(mergeGeometries(fruit), styleMat(fc[0], fc[1], H - 1, H + knobH, { local: true, camFade: true, shadeScale: 0.6 }))); }
  return { group: g, leaves: null, trunkR: tr * (1 + (P.flare ?? 0.3)), size: [top + 1.5, reach] };
}

export const makeTree = (P, seed, opts) => (P.kind === 'palm' ? palmTree(seed, P) : branchTree(seed, P, opts));
