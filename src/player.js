// Player avatar for the Stanford map: a student in a hoodie with a backpack, and the bike they ride.
// Both are one SkinnedMesh each, sharing one small ShaderMaterial that does the project's painted sun/half-tone/shade
// split + shadow + fog, so the pair costs 2 draw calls (+2 in the shadow pass; +1 for the contact shadow under the
// feet). The student is modelled in code from lofted surfaces with smooth skinning (elbows, knees, spine and
// fingers bend without cracks); hair locks, hood, drawstrings, backpack and hem hang off small spring bones.
// Everything is posed procedurally every frame: the legs by IK onto feet that stay planted in the world.
//
// NOTE: kit.js imports this module and this module imports kit.js (a cycle), so nothing from kit may be
// touched at module top level; only inside functions.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { U, SHADOW, FOG, rng } from './kit.js';

const V3 = THREE.Vector3, Q = THREE.Quaternion, PI = Math.PI;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
const dampAngle = (a, b, rate, dt) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * (1 - Math.exp(-rate * dt));
const wrapPi = a => Math.atan2(Math.sin(a), Math.cos(a));

// ---------------------------------------------------------------- palette
const HOOD = '#8c1515', WHITE = '#f3efe6', EYE = '#2a201c';
const SKINS = ['#f2cba8', '#e3b08a', '#c98d66', '#9a6342', '#f5d9c0', '#6e4630'];
const HAIRS = ['#1d1817', '#33251c', '#4f3523', '#7a5634', '#1a1a1d', '#a9773f', '#2b2320', '#5a2f22'];
const HOODIES = ['#9a1a1f', '#2f4a3c', '#27375a', '#d9cfb8', '#6e7480', '#c08a2e', '#5d7fa3', '#3a3a40', '#7b4a6a', '#c5694a'];
const PANTS = ['#33568a', '#2b3a55', '#8a7a5e', '#3b3d42', '#5f6b52', '#51463d'];
const PACKS = ['#39424e', '#4a5d3f', '#8a5a34', '#27375a', '#b9a37a', '#5a2a2e'];
const SHOES = ['#f2f1ec', '#2f3035', '#c9402f', '#e9dfc8', '#3d5a80'];
const FRAMES = ['#26292e', '#26292e', '#2f4a3c', '#2b3e63', '#d8d0bc', '#8c1515']; // mostly dark; a few campus colours
const TYRE = '#1f2023', RIM = '#b7bcc3', SPOKE = '#8f959d', STEEL = '#a7adb5', BLACK = '#232225', CHAIN = '#4b4e53';
const shade = (hex, k) => '#' + new THREE.Color(hex).multiplyScalar(k).getHexString();
const mixHex = (a, b, t) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString();
const lum = hex => { const c = new THREE.Color(hex); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; };

// What a seed wears. Seed 11 is the player: the cardinal hoodie. Everyone else gets their own mix, so a campus of
// online players isn't a campus of clones.
function lookOf(seed) {
  if (seed === 11) return { skin: '#dba67c', hair: '#2a1f19', style: 0, hoodie: '#9a1a1f', pants: '#33568a', pack: '#39424e', shoe: '#f2f1ec', logo: true };
  const r = rng(seed * 7919 + 13), pick = a => a[Math.floor(r() * a.length)];
  return { skin: pick(SKINS), hair: pick(HAIRS), style: Math.floor(r() * 3), hoodie: pick(HOODIES), pants: pick(PANTS), pack: pick(PACKS), shoe: pick(SHOES), logo: r() < 0.6 };
}

// ---------------------------------------------------------------- material (shared by rider + bike)
// aTex picks the surface: 0 cloth / metal / rubber, 1 a decal from uMap (the chest letter, the face), 2 skin, 3 hair.
const VS = /* glsl */`
#include <common>
#include <skinning_pars_vertex>
attribute vec3 aCol; attribute float aTex;
varying vec3 vWorld, vN, vCol; varying vec2 vUv; varying float vTex, vLY;
void main(){
  vUv = uv; vCol = aCol; vTex = aTex; vLY = position.y;
  #include <skinbase_vertex>
  vec3 objectNormal = normal;
  #include <skinnormal_vertex>
  vec3 transformed = position;
  #include <skinning_vertex>
  vec4 wp = modelMatrix * vec4(transformed, 1.0);
  vWorld = wp.xyz; vN = normalize(mat3(modelMatrix) * objectNormal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const FS = () => /* glsl */`${FOG}${SHADOW}
uniform vec3 uLightDir, uShadeColor, uSunTint; uniform float uShade, uShadeScale; uniform sampler2D uMap;
varying vec3 vWorld, vN, vCol; varying vec2 vUv; varying float vTex, vLY;
void main(){
  vec3 col = vCol;
  if (vTex > 0.5 && vTex < 1.5) { vec4 tx = texture2D(uMap, vUv); if (tx.a < 0.5) discard; col *= tx.rgb; } // chest lettering, face
  if (distance(vWorld, cameraPosition) < 0.3) discard;        // camera pushed into the body: don't fill the lens
  col *= 0.93 + 0.07 * smoothstep(0.0, 1.75, vLY);             // soft head-to-toe gradient
  vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
  if (uShade > 0.) {
    // Painted in three mixes, as the world is: light, half-tone, shade. The shade keeps the cloth's hue (cardinal
    // stays red) with the cool sky borrowed into it; skin turns warm instead, and wraps the terminator softly.
    float skin = step(1.5, vTex) * step(vTex, 2.5), hair = step(2.5, vTex);
    vec3 V = normalize(cameraPosition - vWorld);
    float d = dot(n, uLightDir);
    // The shadow map's texels are far wider than an arm, so the body's own shadow on itself would be blocks. It is
    // sampled a little way toward the sun instead: past the body, so what lands on the back is the world's shadow
    // (walls, canopies, sun flecks through the leaves) and the form itself is shaded by the terminator above.
    float sh = shadowAt(vWorld + uLightDir * 0.55 + n * 0.04);
    float t1 = smoothstep(-0.03 - 0.22 * skin, 0.07, d), t2 = smoothstep(0.38, 0.52, d);
    float k = sh * t1 * mix(0.6, 1.0, t2);
    vec3 sunlit = col * uSunTint;
    vec3 shd = mix(col * 0.62, uShadeColor, uShade * uShadeScale);
    shd = mix(shd, col * vec3(0.80, 0.60, 0.58), skin * 0.65);
    shd = mix(shd, col * 0.5 + uShadeColor * 0.06, hair * 0.7);
    const vec3 Y = vec3(0.2126, 0.7152, 0.0722); // dark cloth must not lift toward the sky colour: cap at 60% of lit
    shd *= min(1.0, mix(1.0, 0.6, smoothstep(0.15, 0.45, dot(uSunTint, Y))) * dot(sunlit, Y) / max(dot(shd, Y), 1e-4));
    col = mix(shd, sunlit, k);
    // a rim of sun along the edges that turn toward it (stronger in hair), and the sky's cool edge on the shade side
    float fr = 1.0 - max(dot(n, V), 0.0);
    float rim = smoothstep(0.58, 0.8, fr) * smoothstep(-0.25, 0.3, d) * sh;
    col += (sunlit * 0.45 + uSunTint * 0.06) * rim * (0.55 + 0.5 * hair + 0.2 * skin);
    col += uShadeColor * 0.09 * smoothstep(0.68, 0.92, fr) * (1.0 - t1) * uShade;
    if (hair > 0.5) { // a soft band of sheen where the hair turns between the sun and the eye
      float hs = dot(n, normalize(uLightDir + V));
      col += sunlit * 0.22 * smoothstep(0.86, 0.93, hs) * (1.0 - smoothstep(0.965, 0.995, hs)) * sh * t1;
    }
  }
  gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
}`;

let MAT = null;
function avatarMat() {
  if (MAT) return MAT;
  MAT = new THREE.ShaderMaterial({
    vertexShader: VS, fragmentShader: FS(), side: THREE.DoubleSide,
    uniforms: { ...U, uMap: { value: decalTex() }, uShadeScale: { value: 0.35 } },
  });
  return MAT;
}

// The decal sheet (alpha-tested in the shader). Left half: the block S with the redwood, a white collegiate S with
// the tree cut out of it (the hoodie shows through). Right half: the face, eyes and mouth as a film character has
// them (dark irises with a catch-light under a strong upper lid, a small soft mouth).
function decalTex() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = 'bold 250px Georgia, "Times New Roman", serif';
  x.setTransform(1.12, 0, 0, 1, 128, 140); x.fillText('S', 0, 0); x.setTransform(1, 0, 0, 1, 0, 0);
  x.globalCompositeOperation = 'destination-out';
  x.beginPath(); // the tree: a trunk and four tiers, narrow at the top
  x.rect(118, 150, 20, 66);
  for (const [top, bot, w] of [[30, 92, 40], [62, 126, 58], [94, 160, 74], [126, 190, 88]]) { x.moveTo(128, top); x.lineTo(128 - w / 2, bot); x.lineTo(128 + w / 2, bot); x.closePath(); }
  x.fill();
  x.globalCompositeOperation = 'source-over';
  const ell = (cx, cy, rx, ry, col) => { x.fillStyle = col; x.beginPath(); x.ellipse(cx, cy, rx, ry, 0, 0, 2 * PI); x.fill(); };
  for (const s of [-1, 1]) { // s: -1 the eye on the left of the sheet
    const cx = 384 + s * 64, cy = 96;
    x.save(); x.beginPath(); x.ellipse(cx, cy, 31, 27, 0, 0, 2 * PI); x.clip();   // everything inside the eye's almond
    ell(cx, cy, 31, 27, '#fbf6ee');                       // white of the eye
    ell(cx - s * 3, cy + 1, 20.5, 24, '#33241c');         // iris
    ell(cx - s * 3, cy + 9, 15, 13, '#7a5338');           // lighter lower iris
    ell(cx - s * 3, cy, 9.5, 12, '#150e0b');              // pupil
    ell(cx - s * 3 - 8, cy - 9, 6.5, 7, '#ffffff');       // catch-light
    ell(cx - s * 3 + 7, cy + 11, 3, 3, '#f3e9dc');
    x.fillStyle = 'rgba(40,24,18,0.28)'; x.fillRect(cx - 34, cy - 30, 68, 13); // the lid's shadow on the eye
    x.restore();
    x.strokeStyle = '#1d1512'; x.lineWidth = 8; x.lineCap = 'round'; // upper lid: a firm line, flicked out at the corner
    x.beginPath(); x.moveTo(cx - s * 33, cy - 3); x.quadraticCurveTo(cx - s * 18, cy - 31, cx, cy - 28.5); x.quadraticCurveTo(cx + s * 22, cy - 27, cx + s * 33, cy - 6); x.stroke();
    x.lineWidth = 5; x.beginPath(); x.moveTo(cx + s * 32, cy - 7); x.lineTo(cx + s * 39, cy - 13); x.stroke();
    x.strokeStyle = 'rgba(60,36,28,0.9)'; x.lineWidth = 2.5; x.beginPath(); x.moveTo(cx - 16, cy + 27.5); x.quadraticCurveTo(cx, cy + 30, cx + 16, cy + 27.5); x.stroke(); // lower lid, barely there
  }
  x.strokeStyle = '#8a4638'; x.lineWidth = 4.5; x.lineCap = 'round'; // mouth: a small easy curve
  x.beginPath(); x.moveTo(384 - 14, 203); x.quadraticCurveTo(384, 211, 384 + 14, 203); x.stroke();
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4;
  return t;
}

// ---------------------------------------------------------------- geometry builder
const _m4 = new THREE.Matrix4(), _e = new THREE.Euler(), _q = new Q();
const T = (g, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) =>
  g.applyMatrix4(_m4.compose(new V3(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), new V3(sx, sy, sz)));
const seg = (a, b, r1, r2, radial = 8) => { // cylinder from a (radius r1) to b (radius r2)
  const d = new V3().subVectors(b, a), len = d.length();
  const g = new THREE.CylinderGeometry(r2, r1, len, radial, 1);
  return g.applyMatrix4(_m4.compose(new V3().addVectors(a, b).multiplyScalar(0.5), new Q().setFromUnitVectors(new V3(0, 1, 0), d.normalize()), new V3(1, 1, 1)));
};
const v = (x, y, z) => new V3(x, y, z);
const FWD = v(0, 0, 1), UP = v(0, 1, 0), _t = v();
const sgnPow = (c, p) => Math.sign(c) * Math.pow(Math.abs(c), p);

class Rig {
  constructor() { this.parts = []; this.bones = []; this.at = []; }
  bone(name, parent, x, y, z) { // bind pose has identity rotations, so local = world - parent world
    const b = new THREE.Bone(); b.name = name;
    const p = parent ? this.at[this.bones.indexOf(parent)] : v(0, 0, 0);
    b.position.set(x - p.x, y - p.y, z - p.z); b.userData.rest = b.position.clone();
    parent?.add(b); this.bones.push(b); this.at.push(v(x, y, z));
    return b;
  }
  // a rigid part: every vertex follows one bone
  add(g, bone, col, tex = 0) {
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
    const n = g.attributes.position.count, c = new THREE.Color(col), bi = this.bones.indexOf(bone);
    const C = new Float32Array(n * 3), S = new Float32Array(n * 4), W = new Float32Array(n * 4), X = new Float32Array(n);
    for (let i = 0; i < n; i++) { C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b; S[i * 4] = bi; W[i * 4] = 1; X[i] = tex; }
    g.setAttribute('aCol', new THREE.BufferAttribute(C, 3)); g.setAttribute('skinIndex', new THREE.BufferAttribute(S, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4)); g.setAttribute('aTex', new THREE.BufferAttribute(X, 1));
    this.parts.push(g);
  }
  // A smooth surface on an (nu x nv) grid. f(u, v, o) fills o.p (position), o.c (colour), o.a (bone), and optionally
  // o.b + o.t (a second bone and its weight: the smooth joints), o.tu / o.tv (decal uv). wrap: closed in u.
  surf(nu, nv, f, { wrap = false, mat = 0 } = {}) {
    const cols = wrap ? nu : nu + 1, n = cols * (nv + 1);
    const P = new Float32Array(n * 3), C = new Float32Array(n * 3), SI = new Float32Array(n * 4), SW = new Float32Array(n * 4), X = new Float32Array(n).fill(mat), UV = new Float32Array(n * 2), idx = [];
    const o = { p: v(), c: new THREE.Color(), a: null, b: null, t: 0, tu: 0, tv: 0 };
    for (let j = 0; j <= nv; j++) for (let i = 0; i < cols; i++) {
      o.b = null; o.t = 0; o.tu = i / nu; o.tv = j / nv;
      f(i / nu, j / nv, o);
      const k = j * cols + i;
      P[k * 3] = o.p.x; P[k * 3 + 1] = o.p.y; P[k * 3 + 2] = o.p.z; C[k * 3] = o.c.r; C[k * 3 + 1] = o.c.g; C[k * 3 + 2] = o.c.b;
      UV[k * 2] = o.tu; UV[k * 2 + 1] = o.tv;
      const t = o.b ? clamp(o.t, 0, 1) : 0;
      SI[k * 4] = this.bones.indexOf(o.a); SW[k * 4] = 1 - t;
      if (t > 0) { SI[k * 4 + 1] = this.bones.indexOf(o.b); SW[k * 4 + 1] = t; }
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * cols + i, b = j * cols + (i + 1) % cols, c = a + cols, d = b + cols; idx.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.BufferAttribute(UV, 2));
    g.setAttribute('aCol', new THREE.BufferAttribute(C, 3)); g.setAttribute('skinIndex', new THREE.BufferAttribute(SI, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(SW, 4)); g.setAttribute('aTex', new THREE.BufferAttribute(X, 1));
    g.setIndex(idx); g.computeVertexNormals();
    this.parts.push(g);
  }
  // A lofted tube through keys [x, y, z, rx, rz, colour] (Catmull-Rom between them, `sub` rings per span), with a
  // superellipse cross-section (e = 2 round, higher = boxier). rz lies toward `hint` (a vector, or p => vector).
  // wf(centre, o, s, angle) sets the ring's bones; paint(o, s, angle) may retouch the colour. caps: 1 start, 2 end.
  tube(keys, n, wf, { sub = 2, e = 2, hint = FWD, mat = 0, caps = 3, paint = null } = {}) {
    const K = keys.length, m = (K - 1) * sub, rows = [];
    const cr = (i, t, c) => { const a = keys[Math.max(0, i - 1)][c], b = keys[i][c], d = keys[Math.min(K - 1, i + 1)][c], g = keys[Math.min(K - 1, i + 2)][c];
      return 0.5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - g) * t * t + (3 * b - a - 3 * d + g) * t * t * t); };
    for (let j = 0; j <= m; j++) {
      const f = Math.min(j / sub, K - 1), i = Math.min(K - 2, Math.floor(f)), t = f - i;
      rows.push({ p: v(cr(i, t, 0), cr(i, t, 1), cr(i, t, 2)), rx: Math.max(0, cr(i, t, 3)), rz: Math.max(0, cr(i, t, 4)), c: keys[t > 0.999 ? i + 1 : i][5] ?? keys[0][5], s: j / m });
    }
    for (let j = 0; j <= m; j++) { // frames: X across, Z toward the hint
      const r = rows[j], t = _t.subVectors(rows[Math.min(m, j + 1)].p, rows[Math.max(0, j - 1)].p).normalize(), h = typeof hint === 'function' ? hint(r.p) : hint;
      r.Z = h.clone().addScaledVector(t, -h.dot(t)).normalize(); r.X = new V3().crossVectors(t, r.Z);
    }
    if (caps & 1) rows.unshift({ ...rows[0], rx: 0, rz: 0 });
    if (caps & 2) rows.push({ ...rows[rows.length - 1], rx: 0, rz: 0 });
    const M = rows.length - 1, pe = 2 / e;
    this.surf(n, M, (u, vv, o) => {
      const r = rows[Math.round(vv * M)], a = u * 2 * PI;
      o.p.copy(r.p).addScaledVector(r.X, sgnPow(Math.cos(a), pe) * r.rx).addScaledVector(r.Z, sgnPow(Math.sin(a), pe) * r.rz);
      o.c.set(r.c); wf(r.p, o, r.s, a); paint?.(o, r.s, a);
    }, { wrap: true, mat });
  }
  // an ellipsoid (centre c, radii r), optionally reshaped by warp(dir, p); one bone unless wf says otherwise
  blob(c, r, nu, nv, bone, col, { mat = 0, warp = null, wf = null } = {}) {
    const d = v();
    this.surf(nu, nv, (u, vv, o) => {
      const a = u * 2 * PI, ph = vv * PI; d.set(Math.sin(ph) * Math.cos(a), Math.cos(ph), Math.sin(ph) * Math.sin(a));
      o.p.set(c[0] + d.x * r[0], c[1] + d.y * r[1], c[2] + d.z * r[2]); o.c.set(col); o.a = bone;
      warp?.(d, o); wf?.(d, o);
    }, { wrap: true, mat });
  }
  build() {
    const mesh = new THREE.SkinnedMesh(mergeGeometries(this.parts), avatarMat());
    mesh.add(this.bones[0]); mesh.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton(this.bones));
    mesh.frustumCulled = false;
    for (const g of this.parts) g.dispose();
    return mesh;
  }
}

// ---------------------------------------------------------------- the student (~1.76 m)
// A film character rather than a mannequin: a slightly large head with layered hair, a boxy hoodie with the hood
// resting on a backpack, straight trousers with turned cuffs, chunky sneakers. Seen from behind most of the time,
// so the silhouette from there (hair, hood, pack, sleeves) gets the detail.
const POSE_BONES = ['hips', 'torso', 'head', 'uArmL', 'fArmL', 'uArmR', 'fArmR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR', 'chest', 'neck', 'handL', 'handR'];
const LEG = [0.41, 0.41], ARM = [0.28, 0.25];
const HIPS_Y = 0.95, SPINE = 0.05, CHEST = 0.2, SHOULDER = [0.19, 0.21]; // bone offsets (IK walks this chain)
const LID = 0.065; // the top of the eye, as a pitch on the head
const HC = [0, 1.648, 0.004], HR = [0.09, 0.126, 0.097, 0.106]; // head centre; half-width, half-height, depth to the face, to the back
// A point on the head: yaw 0 = the face (+z), yaw > 0 toward the character's left (+x); pit up from the equator;
// k scales out from the centre (1 = skin, > 1 hair and hood).
function headPt(yaw, pit, k, out) {
  const cp = Math.cos(pit), dx = Math.sin(yaw) * cp, dy = Math.sin(pit), dz = Math.cos(yaw) * cp;
  let x = dx * HR[0], y = dy * HR[1], z = dz * (dz > 0 ? HR[2] : HR[3]);
  if (dy < 0) { // the jaw narrows to a small chin; the back of the skull tucks in to the neck
    const t = -dy; x *= 1 - 0.36 * Math.pow(t, 1.7);
    z *= dz > 0 ? 1 - 0.14 * t * t : 1 - 0.5 * Math.pow(t, 1.6);
    if (dz > 0) z += 0.007 * t * dz;
  }
  return out.set(HC[0] + x * k, HC[1] + y * k, HC[2] + z * k);
}
// the hoodie body: [y, half-width, half-depth, centre z]
const TORSO = [[0.885, 0.146, 0.106, 0.004], [0.897, 0.160, 0.117, 0.004], [0.936, 0.162, 0.119, 0.004], [0.948, 0.169, 0.125, 0.005], [1.02, 0.166, 0.123, 0.006],
  [1.12, 0.159, 0.117, 0.004], [1.22, 0.161, 0.117, 0.002], [1.31, 0.167, 0.117, 0], [1.375, 0.172, 0.112, -0.004], [1.412, 0.168, 0.104, -0.007], [1.44, 0.128, 0.088, -0.009], [1.466, 0.08, 0.072, -0.010]];
const TORSO_E = 2.4;
function torsoAt(y) {
  let i = 0; while (i < TORSO.length - 2 && y > TORSO[i + 1][0]) i++;
  const a = TORSO[i], b = TORSO[i + 1], t = clamp((y - a[0]) / (b[0] - a[0]), 0, 1);
  return [lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t)];
}
function torsoPt(y, a, off, out) { // a point on the hoodie at height y, angle a (PI/2 = front), lifted off the cloth by `off`
  const [rx, rz, zc] = torsoAt(y), pe = 2 / TORSO_E;
  return out.set(sgnPow(Math.cos(a), pe) * (rx + off), y, zc + sgnPow(Math.sin(a), pe) * (rz + off));
}

function buildStudent(seed, lo = false) {
  const L = lookOf(seed), R = new Rig(), B = {};
  const nn = k => lo ? Math.max(4, Math.round(k * 0.5)) : k, SUB = lo ? 1 : 2;
  const { skin, hair } = L;
  B.root = R.bone('root', null, 0, 0, 0);
  B.hips = R.bone('hips', B.root, 0, HIPS_Y, 0);
  B.hem = R.bone('hem', B.hips, 0, 0.99, 0);
  B.torso = R.bone('torso', B.hips, 0, HIPS_Y + SPINE, 0);
  B.chest = R.bone('chest', B.torso, 0, HIPS_Y + SPINE + CHEST, 0);
  B.neck = R.bone('neck', B.chest, 0, 1.44, 0);
  B.head = R.bone('head', B.neck, 0, 1.51, 0);
  B.lid = R.bone('lid', B.head, 0, HC[1] + HR[1] * Math.sin(LID) * 1.024, 0.09);
  B.hairF = R.bone('hairF', B.head, 0, 1.75, 0.05);
  B.hairT = R.bone('hairT', B.head, 0, 1.765, -0.03);
  B.hairB = R.bone('hairB', B.head, 0, L.style === 2 ? 1.72 : 1.68, -0.095);
  B.hoodUp = R.bone('hoodUp', B.head, 0, 1.51, 0);
  B.hoodDown = R.bone('hoodDown', B.chest, 0, 1.44, -0.085);
  B.strL = R.bone('strL', B.chest, 0.038, 1.415, 0.098);
  B.strR = R.bone('strR', B.chest, -0.038, 1.415, 0.098);
  B.pack = R.bone('pack', B.chest, 0, 1.36, -0.13);
  B.charm = R.bone('charm', B.pack, -0.085, 1.3, -0.262);
  B.glider = R.bone('glider', B.root, 0, 1.96, 0.04);
  for (const [s, k] of [[1, 'L'], [-1, 'R']]) {
    B['uArm' + k] = R.bone('uArm' + k, B.chest, SHOULDER[0] * s, 1.41, 0);
    B['fArm' + k] = R.bone('fArm' + k, B['uArm' + k], SHOULDER[0] * s, 1.13, 0);
    B['hand' + k] = R.bone('hand' + k, B['fArm' + k], SHOULDER[0] * s, 0.88, 0);
    B['fing' + k] = R.bone('fing' + k, B['hand' + k], SHOULDER[0] * s, 0.81, 0.004);
    B['thigh' + k] = R.bone('thigh' + k, B.hips, 0.095 * s, 0.9, 0);
    B['shin' + k] = R.bone('shin' + k, B['thigh' + k], 0.095 * s, 0.49, 0);
    B['foot' + k] = R.bone('foot' + k, B['shin' + k], 0.095 * s, 0.08, 0);
    B['toe' + k] = R.bone('toe' + k, B['foot' + k], 0.095 * s, 0.026, 0.115);
  }
  const X = THREE.BoxGeometry, _p = v(), col = new THREE.Color();
  const HD = L.hoodie, HDK = shade(HD, 0.76), HLT = mixHex(HD, '#ffffff', 0.1), PT = L.pants, PDK = shade(PT, 0.78), CUFF = mixHex(PT, '#dfe6ee', 0.42);
  const PK = L.pack, PKD = shade(PK, 0.72), PKL = mixHex(PK, '#ffffff', 0.12), LEATHER = '#8a5a34';
  const SH = L.shoe, SOLE = lum(SH) > 0.6 ? '#d9d2c2' : '#efece4', RUBBER = lum(SH) > 0.6 ? '#fbfaf6' : '#f1eee6', LACE = lum(SH) > 0.6 ? '#cfc9bb' : '#f4f1ea';
  const BLUSH = mixHex(skin, '#e2705f', 0.32), SKD = mixHex(skin, '#a4503f', 0.16);
  const one = bone => (p, o) => { o.a = bone; };

  // ---- trousers: seat, then each leg as one tube bending at the knee; turned cuffs; socks
  R.tube([[0, 1.0, 0, 0.138, 0.1, PT], [0, 0.93, 0.004, 0.153, 0.111, PT], [0, 0.875, 0.004, 0.146, 0.107, PT], [0, 0.84, 0.004, 0.085, 0.08, PDK], [0, 0.825, 0.004, 0.03, 0.04, PDK]],
    nn(14), one(B.hips), { e: 2.3, sub: SUB });
  for (const [s, k] of [[1, 'L'], [-1, 'R']]) {
    const lx = 0.095 * s, th = B['thigh' + k], sh = B['shin' + k], ft = B['foot' + k], toe = B['toe' + k];
    R.tube([[lx, 0.955, 0, 0.05, 0.05, PT], [lx, 0.92, 0, 0.081, 0.086, PT], [lx, 0.84, 0.002, 0.085, 0.09, PT], [lx, 0.7, 0.004, 0.078, 0.082, PT], [lx, 0.57, 0.004, 0.068, 0.071, PT],
      [lx, 0.49, 0.005, 0.064, 0.066, PT], [lx, 0.41, 0.001, 0.062, 0.064, PT], [lx, 0.3, -0.005, 0.062, 0.067, PT], [lx, 0.18, -0.002, 0.057, 0.061, PT], [lx, 0.113, 0, 0.058, 0.063, PT],
      [lx, 0.111, 0, 0.0625, 0.0675, CUFF], [lx, 0.083, 0, 0.0625, 0.0675, CUFF], [lx, 0.079, 0, 0.04, 0.045, PDK]],
      nn(10), (p, o) => { if (p.y > 0.44) { o.a = th; o.b = sh; o.t = 1 - smooth(0.45, 0.535, p.y); } else o.a = sh; },
      { sub: SUB, paint: (o, s_, a) => { if (o.p.y > 0.2 && o.p.y < 0.8) o.c.multiplyScalar(1 - 0.1 * Math.max(0, -Math.sin(a)) - 0.07 * smooth(0.06, 0, Math.abs(o.p.y - 0.47))); } }); // darker behind, a crease at the knee
    if (!lo) R.tube([[lx, 0.135, 0, 0.04, 0.043, '#eceae4'], [lx, 0.07, 0, 0.038, 0.041, '#eceae4']], 6, (p, o) => { o.a = sh; o.b = ft; o.t = smooth(0.12, 0.08, p.y); }, { sub: 1, caps: 0 });
    // sneakers: a domed upper on a flat sole, rubber toe cap, laces; the toes bend on their own bone
    const SK = [[-0.089, 0.02, 0.05], [-0.076, 0.036, 0.084], [-0.04, 0.042, 0.104], [0.0, 0.044, 0.104], [0.04, 0.046, 0.086], [0.09, 0.049, 0.063], [0.135, 0.049, 0.053], [0.137, 0.049, 0.053], [0.178, 0.041, 0.045], [0.203, 0.02, 0.033]];
    const skAt = z => { let i = 0; while (i < SK.length - 2 && z > SK[i + 1][0]) i++; const a = SK[i], b = SK[i + 1], t = clamp((z - a[0]) / (b[0] - a[0]), 0, 1); return [lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; };
    const wToe = (z, o) => { o.a = ft; o.b = toe; o.t = smooth(0.095, 0.135, z); };
    const nv = lo ? 5 : 12;
    R.surf(nn(8), nv, (u, vv, o) => {
      const z = lerp(-0.089, 0.203, vv < 0.5 ? vv * vv * 2 : 1 - (1 - vv) * (1 - vv) * 2), [w, h] = skAt(z), a = PI * u;
      o.p.set(lx + sgnPow(Math.cos(a), 0.75) * w, 0.022 + (h - 0.022) * Math.pow(Math.max(0, Math.sin(a)), 0.8), z);
      o.c.set(z > 0.136 ? RUBBER : z < -0.06 ? shade(SH, 0.8) : SH);
      if (z > -0.05 && z < 0.03 && Math.sin(a) > 0.86) o.c.set('#2b2a2d'); // the opening
      wToe(z, o);
    });
    R.tube(SK.filter((_, i) => i !== 7 && !(lo && (i === 1 || i === 4))).map(([z, w]) => [lx, 0.014, z, w + 0.0045, 0.0145, SOLE]), lo ? 4 : 10, (p, o) => wToe(p.z, o), { e: 3.2, hint: UP, sub: 1 });
    if (!lo) {
      for (let i = 0; i < 4; i++) { const z = 0.03 + i * 0.022, [w, h] = skAt(z); R.add(T(new X(w * 1.25, 0.006, 0.007), lx, h + 0.001, z, 1, 1, 1, 0.32), ft, LACE); }
      R.add(T(new X(0.016, 0.024, 0.005), lx, 0.074, -0.0835, 1, 1, 1, 0.14), ft, shade(SH, 0.72)); // heel tab
    }
  }

  // ---- hoodie body: ribbed hem, a little blouse over it, shoulders sloping to the collar
  const wTorso = (y, o) => { if (y < 1.07) { o.a = B.hem; o.b = B.torso; o.t = smooth(0.925, 1.03, y); } else { o.a = B.torso; o.b = B.chest; o.t = smooth(1.12, 1.26, y); } };
  R.tube(TORSO.map(([y, rx, rz, zc]) => [0, y, zc, rx, rz, y < 0.94 ? HDK : HD]), nn(16), (p, o) => wTorso(p.y, o),
    { e: TORSO_E, sub: SUB, caps: 1, paint: (o, s_, a) => { // painted folds: under the arms, under the hood, a soft crease at the waist
      const y = o.p.y, side = smooth(0.75, 1, Math.abs(Math.cos(a)));
      o.c.multiplyScalar(1 - 0.12 * side * smooth(1.0, 1.25, y) * smooth(1.42, 1.3, y) - 0.1 * smooth(1.38, 1.45, y) - 0.05 * smooth(0.05, 0, Math.abs(y - 1.11)));
    } });
  if (!lo) { // kangaroo pocket: a raised panel, narrower at the top, shaded at the hand openings
    R.surf(8, 3, (u, vv, o) => {
      const y = lerp(1.092, 0.957, vv), hw = lerp(0.52, 0.84, vv), a = PI / 2 + (0.5 - u) * 2 * hw;
      torsoPt(y, a, 0.007 * Math.sin(PI * clamp(u * 1.0, 0.03, 0.97)) + 0.002, o.p); o.c.set(HD).multiplyScalar(vv > 0.2 && (u < 0.1 || u > 0.9) ? 0.6 : 0.95 + 0.05 * vv); wTorso(y, o);
    });
  }
  if (L.logo) R.surf(lo ? 3 : 6, lo ? 2 : 4, (u, vv, o) => { // the block S with the tree, on the chest
    const y = lerp(1.378, 1.19, vv); torsoPt(y, PI / 2 + (0.5 - u) * 1.24, 0.004, o.p);
    o.c.set(lum(HD) > 0.45 ? HOOD : WHITE); o.tu = u * 0.5; o.tv = 1 - vv; wTorso(y, o);
  }, { mat: 1 });
  // collar: the hood's thick roll round the neck, open in a V at the front
  { const keys = []; for (let i = 0; i <= 8; i++) { const ph = lerp(-2.35, 2.35, i / 8), e = smooth(1.1, 2.35, Math.abs(ph)); keys.push([Math.sin(ph) * (0.092 - 0.022 * e), 1.478 - 0.062 * e, -Math.cos(ph) * 0.082 * (1 - 0.3 * e) - 0.012 + 0.03 * e, lerp(0.036, 0.016, e), lerp(0.036, 0.02, e), HD]); }
    R.tube(keys, nn(8), one(B.chest), { hint: UP, sub: SUB, paint: (o, s_, a) => { if (Math.hypot(o.p.x, o.p.z + 0.01) < 0.07) o.c.set(HDK); } }); }
  // hood, down: a soft pouch lying on the upper back and the top of the pack; its mouth is dark
  R.blob([0, 1.392, -0.13], [0.128, 0.094, 0.052], nn(12), nn(8), B.chest, HD, { warp: (d, o) => {
    o.p.x *= 1 - 0.42 * Math.max(0, -d.y) ** 2; o.p.z += 0.042 * d.y - 0.01 * d.y * d.y;
    if (d.y > 0.35 && d.z > -0.55) { o.c.set(HDK).multiplyScalar(0.72); o.p.y -= 0.03 * smooth(0.35, 1, d.y); }
    else o.c.multiplyScalar(1 - 0.12 * smooth(-0.2, -0.9, d.y) + 0.04 * Math.max(0, -d.z));
    o.b = B.hoodDown; o.t = smooth(0.7, -0.6, d.y);
  } });
  if (!lo) { // hood, up (only when toggled): a shell round the head with the face open
    const E = 0.66;
    R.surf(nn(14), nn(8), (u, vv, o) => {
      const yaw = lerp(E, 2 * PI - E, u), pit = lerp(PI / 2, -0.98, vv), edge = Math.min(u, 1 - u);
      headPt(yaw, pit, 1.19 - 0.06 * smooth(0.12, 0, edge) + 0.16 * smooth(-0.45, -0.98, pit), o.p);
      o.c.set(edge < 0.04 ? HDK : HD); o.a = B.hoodUp;
    });
  }
  if (!lo) for (const [s, bn] of [[1, B.strL], [-1, B.strR]]) { // drawstrings, with dark tips
    const x = 0.038 * s;
    R.tube([[x, 1.415, 0.098, 0.0042, 0.0042, WHITE], [x * 1.1, 1.37, 0.124, 0.0042, 0.0042, WHITE], [x * 1.15, 1.3, 0.129, 0.0042, 0.0042, WHITE], [x * 1.15, 1.275 + 0.012 * s, 0.129, 0.0042, 0.0042, WHITE],
      [x * 1.15, 1.273 + 0.012 * s, 0.129, 0.006, 0.006, HDK], [x * 1.15, 1.255 + 0.012 * s, 0.129, 0.006, 0.006, HDK]], 4, one(bn), { sub: 1 });
  }

  // ---- arms: one sleeve from a round shoulder to a ribbed cuff, bending at the elbow; hands with a thumb and
  // four fingers as one mitt that curls (fing bone) to make a fist or close on a handlebar
  for (const [s, k] of [[1, 'L'], [-1, 'R']]) {
    const x = SHOULDER[0] * s, uA = B['uArm' + k], fA = B['fArm' + k], hd = B['hand' + k], fg = B['fing' + k];
    R.tube([[x * 0.8, 1.412, 0, 0.018, 0.024, HD], [x * 0.93, 1.398, 0, 0.044, 0.052, HD], [x, 1.355, 0, 0.058, 0.062, HD], [x, 1.3, 0, 0.059, 0.062, HD], [x, 1.2, 0, 0.055, 0.057, HD], [x, 1.13, -0.004, 0.053, 0.055, HD],
      [x, 1.06, 0, 0.052, 0.054, HD], [x, 0.97, 0, 0.049, 0.051, HD], [x, 0.926, 0, 0.051, 0.053, HD], [x, 0.923, 0, 0.052, 0.054, HDK], [x, 0.887, 0, 0.047, 0.049, HDK], [x, 0.88, 0, 0.03, 0.032, HDK]],
      nn(10), (p, o) => { if (p.y > 1.08) { o.a = uA; o.b = fA; o.t = 1 - smooth(1.09, 1.172, p.y); } else o.a = fA; },
      { sub: SUB, paint: (o, s_, a) => { const y = o.p.y; o.c.multiplyScalar(1 - 0.1 * smooth(0.05, 0, Math.abs(y - 1.125)) - 0.08 * smooth(0.95, 0.925, y) * smooth(0.9, 0.925, y) - 0.1 * Math.max(0, -Math.cos(a) * s) * smooth(1.42, 1.2, y)); } });
    R.tube([[x, 0.89, 0, 0.019, 0.023, skin], [x, 0.868, 0.002, 0.019, 0.031, skin], [x, 0.836, 0.004, 0.0185, 0.036, skin], [x, 0.81, 0.004, 0.0175, 0.036, skin],
      [x - 0.004 * s, 0.783, 0.006, 0.0155, 0.034, skin], [x - 0.01 * s, 0.76, 0.008, 0.013, 0.029, skin], [x - 0.015 * s, 0.746, 0.008, 0.008, 0.018, SKD]],
      nn(8), (p, o) => { if (p.y > 0.795) { o.a = hd; o.b = fg; o.t = 1 - smooth(0.797, 0.823, p.y); } else o.a = fg; }, { e: 2.6, sub: SUB, mat: 2 });
    if (!lo) R.tube([[x - 0.004 * s, 0.87, 0.024, 0.0105, 0.0115, skin], [x - 0.01 * s, 0.842, 0.045, 0.01, 0.0105, skin], [x - 0.015 * s, 0.816, 0.052, 0.0065, 0.0075, SKD]], nn(6), one(hd), { sub: 1, mat: 2 });
  }

  // ---- neck, head, face
  R.tube([[0, 1.42, -0.006, 0.05, 0.05, skin], [0, 1.47, -0.002, 0.046, 0.047, skin], [0, 1.53, 0.003, 0.045, 0.047, skin], [0, 1.57, 0.005, 0.043, 0.045, skin]],
    nn(10), (p, o) => { if (p.y < 1.475) { o.a = B.chest; o.b = B.neck; o.t = smooth(1.43, 1.475, p.y); } else { o.a = B.neck; o.b = B.head; o.t = smooth(1.49, 1.545, p.y); } },
    { sub: SUB, caps: 0, mat: 2, paint: o => { o.c.multiplyScalar(0.9); } });
  R.surf(nn(22), nn(14), (u, vv, o) => {
    const yaw = u * 2 * PI, pit = PI / 2 - vv * PI; headPt(yaw, pit, 1, o.p); o.a = B.head;
    const fy = wrapPi(yaw), cheek = Math.exp(-((Math.abs(fy) - 0.66) ** 2) / 0.07 - ((pit + 0.3) ** 2) / 0.035);
    o.c.set(skin).lerp(col.set(BLUSH), 0.55 * cheek).multiplyScalar(1 - 0.12 * smooth(-0.85, -1.3, pit));
  }, { wrap: true, mat: 2 });
  R.blob([0, 1.622, 0.0965], [0.006, 0.0075, 0.009], lo ? 4 : 6, lo ? 3 : 4, B.head, skin, { mat: 2, warp: (d, o) => { o.c.multiplyScalar(d.y < -0.3 ? 0.86 : 1); o.p.z += 0.004 * d.y; } });
  for (const s of [1, -1]) {
    R.blob([0.0855 * s, 1.634, -0.004], [0.011, 0.028, 0.019], lo ? 4 : 6, lo ? 3 : 4, B.head, mixHex(skin, BLUSH, 0.3), { mat: 2, warp: (d, o) => { o.p.x += 0.008 * s * Math.max(0, -d.z); } });
    const brow = lum(hair) > 0.25 ? shade(hair, 0.7) : shade(hair, 1.25);
    R.surf(3, 1, (u, vv, o) => { // brows: a little raised inside, friendly
      headPt(s * lerp(0.14, 0.62, u), 0.135 - 0.06 * u * u + 0.04 * u + (0.5 - vv) * 0.036 * (1 - 0.6 * u * u), 1.02, o.p); o.c.set(brow); o.a = B.head;
    });
    if (!lo) R.surf(3, 2, (u, vv, o) => { // eyelids: folded away on their bone until a blink
      headPt(s * lerp(0.15, 0.62, u), lerp(LID, -0.235, vv) + 0.03 * Math.sin(PI * u) * vv, 1.024, o.p); o.c.set(vv > 0.9 ? EYE : shade(skin, 0.96)); o.a = B.lid;
    }, { mat: 2 });
  }
  R.surf(lo ? 4 : 8, lo ? 4 : 7, (u, vv, o) => { // the face decal
    headPt((u - 0.5) * 1.5, lerp(0.22, -0.66, vv), 1.013, o.p); o.c.set('#ffffff'); o.a = B.head; o.tu = 0.5 + u * 0.5; o.tv = 1 - vv;
  }, { mat: 1 });

  // ---- hair: a close shell (the depth under the locks), then layered locks, each a flat tapered tube lying on the
  // head and lifting off it toward the tip. Tips follow a spring bone (fringe, top, back), so the hair lags and settles.
  const hairDk = shade(hair, 0.9), hr = rng(seed * 31 + 7);
  const inHair = (fy, pit) => { const A = Math.abs(fy); return A < 1.0 ? pit > 0.5 : A < 1.45 ? pit > lerp(0.5, -0.1, (A - 1.0) / 0.45) : A < 1.95 ? pit > 0.13 : pit > -0.8; };
  R.surf(nn(22), nn(12), (u, vv, o) => {
    const yaw = u * 2 * PI, pit = PI / 2 - vv * 2.5, fy = wrapPi(yaw), on = inHair(fy, pit);
    headPt(yaw, pit, on ? 1.07 + 0.03 * smooth(1.2, 2.2, Math.abs(fy)) : 0.9, o.p); o.c.set(hairDk); o.a = B.head;
  }, { wrap: true, mat: 3 });
  const lock = (bone, y0, p0, y1, p1, w, { k0 = 1.07, k1 = 1.14, flick = 0.03, drop = 0, th = 0.27, tone = 1 } = {}) => {
    const keys = [], m = lo ? 2 : 4, c = shade(hair, tone * (0.84 + 0.4 * hr())), tip = v();
    for (let i = 0; i <= m; i++) {
      const s = i / m, wd = w * (0.6 + 0.4 * Math.sin(PI * Math.min(1, s * 1.5 + 0.1))) * (1 - 0.88 * s * s * s);
      headPt(lerp(y0, y1, s), lerp(p0, p1, s), lerp(k0, k1, Math.sin(s * PI / 2)) + flick * s * s * s, _p);
      keys.push([_p.x, _p.y, _p.z, wd, wd * th, c]);
    }
    if (drop > 0) { tip.set(keys[m][0], keys[m][1], keys[m][2]); const n0 = keys[m]; n0[3] = w * 0.8; n0[4] = w * 0.8 * th;
      keys.push([tip.x * 1.03, tip.y - drop * 0.6, tip.z * 1.03 - 0.004, w * 0.62, w * 0.62 * th, c], [tip.x * 1.1, tip.y - drop, tip.z * 1.1 - 0.008, w * 0.12, w * 0.12 * th, c]); }
    R.tube(keys, lo ? 3 : 6, (p, o, s) => { o.a = B.head; o.b = bone; o.t = smooth(0.1, 1, s) * 0.92; },
      { sub: 1, mat: 3, caps: lo ? 0 : 3, hint: p => _p.set(p.x - HC[0], p.y - HC[1], p.z - HC[2]).normalize().clone(), paint: (o, s) => { o.c.multiplyScalar(0.84 + 0.36 * s); } });
  };
  const long = L.style === 1, dr = long ? 0.085 : 0;
  // fringe, swept a little to one side; the locks in front of the ears
  for (const [y0, p0, y1, p1, w] of [[-0.8, 1.0, -1.0, 0.14, 0.034], [-0.42, 1.06, -0.66, 0.2, 0.037], [-0.1, 1.1, -0.3, 0.25, 0.038], [0.2, 1.1, 0.06, 0.21, 0.036], [0.5, 1.06, 0.44, 0.26, 0.035], [0.82, 1.0, 0.88, 0.17, 0.033]])
    lock(B.hairF, y0, p0, y1, p1 - (long ? 0.05 : 0), w, { k0: 1.08, k1: 1.13, flick: 0.035, tone: 1.06 });
  for (const s of [1, -1]) {
    lock(B.hairF, 1.25 * s, 0.78, 1.17 * s, -0.3, 0.027, { k1: 1.1, flick: 0.02, drop: dr });
    lock(B.hairB, 1.62 * s, 0.82, 1.78 * s, -0.02, 0.032, { k1: 1.13, drop: dr * 0.8 });
  }
  // the crown: big overlapping tufts falling back and to the sides, and two strays for the silhouette
  for (const [y0, p0, y1, p1] of [[2.2, 1.25, 2.0, 0.5], [2.85, 1.3, 2.8, 0.45], [-2.8, 1.3, -2.95, 0.45], [-2.2, 1.25, -2.1, 0.5], [1.45, 1.2, 1.55, 0.48], [-1.45, 1.2, -1.6, 0.48], [0.4, 1.42, 1.0, 0.75], [-0.6, 1.4, -1.1, 0.72]].slice(0, lo ? 6 : 8))
    lock(B.hairT, y0, p0, y1, p1, 0.047, { k0: 1.09, k1: 1.19, flick: 0.025 });
  if (!lo) lock(B.hairT, -2.6, 1.34, -3.0, 0.95, 0.024, { k0: 1.1, k1: 1.24, flick: 0.05 }); // one stray at the crown
  // the back: three staggered rows, each lying over the one below; the last flicks out at the nape (or hangs to the collar)
  for (let row = 0; row < 3; row++) {
    const n = lo ? 4 : 7, p0 = [0.72, 0.3, -0.12][row], p1 = [-0.18, -0.56, -0.9][row];
    for (let i = 0; i < n; i++) {
      const y0 = 1.78 + (i + (row % 2) * 0.5) * (2 * PI - 3.56) / (n - 0.5), j = (hr() - 0.5) * 0.12;
      lock(B.hairB, y0, p0 + j, y0 + 0.05 * Math.sign(PI - y0) + j, p1 + j * 0.5, lo ? 0.06 : 0.041, { k0: 1.1 - row * 0.012, k1: 1.165 - row * 0.022, flick: row === 2 ? (long ? 0.01 : 0.085) : 0.03, drop: row === 2 ? dr : 0, tone: 1.02 - row * 0.05 });
    }
  }
  if (L.style === 2) { // a ponytail, tied high
    const c = shade(hair, 1.02);
    R.tube([[0, 1.705, -0.092, 0.024, 0.024, c], [0, 1.7, -0.125, 0.034, 0.03, c], [0, 1.64, -0.158, 0.036, 0.03, c], [0, 1.56, -0.166, 0.03, 0.026, c], [0, 1.49, -0.156, 0.02, 0.018, c], [0, 1.455, -0.146, 0.006, 0.006, c]],
      nn(8), (p, o, s) => { o.a = B.head; o.b = B.hairB; o.t = smooth(0.05, 0.5, s); }, { sub: SUB, mat: 3, hint: UP, paint: (o, s) => { o.c.multiplyScalar(0.9 + 0.16 * s); } });
    R.add(T(new THREE.TorusGeometry(0.024, 0.008, 4, 8), 0, 1.703, -0.106, 1, 1, 1, 0.2), B.head, mixHex(HD, '#ffffff', 0.25));
  }

  // ---- backpack: a rounded bag with a front pocket, base panel, top handle, side bottle; straps over the shoulders
  const packC = -0.19;
  R.tube([[0, 0.99, packC, 0.1, 0.045, LEATHER], [0, 1.005, packC, 0.126, 0.063, LEATHER], [0, 1.05, packC, 0.134, 0.07, LEATHER], [0, 1.052, packC, 0.135, 0.071, PK], [0, 1.2, packC, 0.135, 0.071, PK], [0, 1.3, packC + 0.003, 0.128, 0.066, PK],
    [0, 1.352, packC + 0.008, 0.106, 0.053, PK], [0, 1.372, packC + 0.012, 0.07, 0.032, PK]], nn(14), one(B.pack), { e: 3.4, sub: SUB,
    paint: (o, s_, a) => { o.c.multiplyScalar(1 - 0.1 * smooth(1.34, 1.38, o.p.y) + (o.p.y > 1.06 ? 0.05 * Math.max(0, -Math.sin(a)) : 0)); } });
  R.tube([[0, 1.035, -0.248, 0.07, 0.012, PKL], [0, 1.05, -0.25, 0.098, 0.024, PKL], [0, 1.16, -0.25, 0.098, 0.024, PKL], [0, 1.19, -0.248, 0.085, 0.014, PKL]], nn(10), one(B.pack), { e: 3.2, sub: 1 });
  if (!lo) {
    R.add(T(new X(0.15, 0.007, 0.008), 0, 1.178, -0.2685), B.pack, PKD);                                  // pocket zip
    R.add(T(new X(0.012, 0.022, 0.006), 0.06, 1.168, -0.273), B.pack, STEEL);
    R.add(T(new THREE.TorusGeometry(0.11, 0.0045, 4, 10, PI).rotateX(-0.42), 0, 1.262, -0.228, 1, 0.55, 1), B.pack, PKD); // main zip, an arc over the top
    R.add(T(new THREE.TorusGeometry(0.03, 0.007, 4, 8, PI), 0, 1.372, -0.165, 1, 1, 1), B.pack, PKD);      // top handle
    R.blob([0.134, 1.085, packC], [0.028, 0.05, 0.045], 6, 4, B.pack, PKD);                                // side pockets, a bottle in one
    R.blob([-0.134, 1.085, packC], [0.028, 0.05, 0.045], 6, 4, B.pack, PKD);
    R.add(seg(v(0.142, 1.09, packC), v(0.145, 1.2, packC), 0.027, 0.027, 8), B.pack, '#6fa7a0');
    R.add(seg(v(0.145, 1.2, packC), v(0.145, 1.225, packC), 0.018, 0.016, 8), B.pack, '#e9e4d6');
    // a charm on a short cord: a little cardinal redwood
    R.add(seg(v(-0.085, 1.3, -0.262), v(-0.085, 1.255, -0.266), 0.0025, 0.0025, 3), B.charm, '#e8e2d6');
    R.add(T(new THREE.ConeGeometry(0.017, 0.045, 5), -0.085, 1.235, -0.267), B.charm, HOOD);
    R.add(T(new THREE.CylinderGeometry(0.005, 0.005, 0.012, 4), -0.085, 1.208, -0.267), B.charm, '#6b4a33');
  }
  for (const s of [1, -1]) { // straps: off the top of the bag, over the shoulder, down the chest, back under the arm
    const pts = [[0.07, 1.345, -0.128], [0.1, 1.44, -0.07], [0.112, 1.462, 0.0], [0.115, 1.425, 0.07], [0.118, 1.34, 0.118], [0.125, 1.24, 0.121], [0.15, 1.15, 0.075], [0.165, 1.09, -0.02], [0.14, 1.05, -0.125]];
    R.tube(pts.map(([x, y, z]) => [x * s, y, z, 0.019, 0.006, PKD]), lo ? 3 : 6, (p, o) => { if (p.z < -0.09) o.a = B.pack; else wTorso(p.y, o); },
      { sub: SUB, e: 3, hint: p => v(0, p.y - 1.3, p.z).normalize() }); // flat against the body: its thickness points out from the chest
    if (!lo) R.add(T(new X(0.044, 0.02, 0.012), 0.123 * s, 1.25, 0.127), B.chest, '#23262b'); // strap adjuster
  }

  // ---- paraglider (fun mode): cardinal and white cells over a light frame, folded away unless gliding
  if (!lo) { const gy = 1.96, Rr = 1.5, n = 9;
    for (let i = 0; i < n; i++) {
      const a = (i - (n - 1) / 2) * 0.17, x = Math.sin(a) * Rr, y = gy + 0.9 + Math.cos(a) * Rr - Rr;
      R.add(T(new X(0.27, 0.05, 0.85), x, y, -0.05, 1, 1, 1, 0.08, 0, -a), B.glider, i % 2 ? WHITE : HOOD);
    }
    const ex = Math.sin(0.68) * Rr, ey = gy + 0.9 + Math.cos(0.68) * Rr - Rr;
    for (const s of [1, -1]) for (const z of [0.25, -0.3]) R.add(seg(v(ex * s * 0.97, ey, z), v(0.24 * s, gy + 0.04, 0.06), 0.006, 0.006, 3), B.glider, '#e8e2d6');
    R.add(seg(v(-0.3, gy + 0.03, 0.06), v(0.3, gy + 0.03, 0.06), 0.014, 0.014, 5), B.glider, '#3a3d44');
  }
  const mesh = R.build();
  B.hoodUp.scale.setScalar(1e-4); B.glider.scale.setScalar(1e-4); B.lid.scale.setScalar(1e-3);
  return { mesh, B, skin, hair, look: L, tris: mesh.geometry.index.count / 3 };
}

// ---------------------------------------------------------------- the bike (commuter / road hybrid)
// Bike-local frame: +z forward, origin on the ground midway between the tyre contacts.
const WR = 0.335, HUB = 0.51;
function bikeGeom() {
  const RH = v(0, WR, -HUB), FH = v(0, WR, HUB), BBp = v(0, 0.28, -0.08);
  const seatDir = v(0, Math.sin(1.274), -Math.cos(1.274)); // 73 degree seat tube
  const ankleLow = v(0, BBp.y - 0.17 + 0.075, BBp.z - 0.06); // ankle with the pedal at the bottom
  let s = 0.4, S;
  for (; s < 1; s += 0.005) { // saddle height: leg 96% straight at the bottom of the stroke
    S = BBp.clone().addScaledVector(seatDir, s).add(v(0, 0.035, 0));
    if (Math.hypot(S.y + 0.06 - ankleLow.y, S.z + 0.03 - ankleLow.z) >= 0.96 * (LEG[0] + LEG[1])) break;
  }
  const ST = BBp.clone().addScaledVector(seatDir, 0.5); // seat tube top
  const axis = v(0, Math.sin(1.274), -Math.cos(1.274)); // steering axis (also 73 deg)
  const HB = v(0, 0.63, 0.43), HT = HB.clone().addScaledVector(axis, 0.16);
  const barY = S.y + 0.1, barZ = 0.31;
  return { RH, FH, BB: BBp, S, ST, axis, HB, HT, barY, barZ, gripX: 0.255 };
}

function buildBike(color) {
  const G = bikeGeom(), { RH, FH, BB, S, ST, axis, HB, HT, barY, barZ } = G;
  const R = new Rig(), B = {};
  B.root = R.bone('frame', null, 0, 0, 0);
  B.fork = R.bone('fork', B.root, HB.x, HB.y, HB.z);
  B.fWheel = R.bone('fWheel', B.fork, FH.x, FH.y, FH.z);
  B.rWheel = R.bone('rWheel', B.root, RH.x, RH.y, RH.z);
  B.crank = R.bone('crank', B.root, BB.x, BB.y, BB.z);
  B.pedalL = R.bone('pedalL', B.crank, 0.13, BB.y + 0.17, BB.z);
  B.pedalR = R.bone('pedalR', B.crank, -0.13, BB.y - 0.17, BB.z);
  const KP = v(0.06, 0.29, -0.17);
  B.kick = R.bone('kick', B.root, KP.x, KP.y, KP.z);
  const add = (g, b, c) => R.add(g, b, c);
  const P = (p, x = 0, y = 0, z = 0) => v(p.x + x, p.y + y, p.z + z);
  // frame
  add(seg(ST, HT, 0.019, 0.019, 7), B.root, color);
  add(seg(BB, HB, 0.024, 0.021, 7), B.root, color);
  add(seg(BB, P(ST, 0, 0.02, -0.006), 0.02, 0.019, 7), B.root, color);
  add(seg(HB.clone().addScaledVector(axis, -0.02), HT.clone().addScaledVector(axis, 0.02), 0.027, 0.027, 8), B.root, color);
  for (const s of [1, -1]) {
    add(seg(P(ST, 0.018 * s), P(RH, 0.05 * s), 0.011, 0.01, 5), B.root, color);
    add(seg(P(BB, 0.035 * s), P(RH, 0.055 * s), 0.013, 0.011, 5), B.root, color);
  }
  add(seg(BB.clone().add(v(-0.09, 0, 0)), BB.clone().add(v(0.09, 0, 0)), 0.03, 0.03, 8), B.root, color); // BB shell
  // seat post + saddle
  add(seg(ST, P(S, 0, -0.03, 0.01), 0.013, 0.013, 6), B.root, STEEL);
  add(T(new THREE.SphereGeometry(0.07, 10, 5), S.x, S.y, S.z - 0.025, 1, 0.38, 1.05), B.root, BLACK);
  add(T(new THREE.BoxGeometry(0.045, 0.03, 0.12), S.x, S.y + 0.003, S.z + 0.075), B.root, BLACK);
  // fork, stem, flat bar, grips, headlight
  for (const s of [1, -1]) add(seg(P(HB, 0.032 * s), P(FH, 0.048 * s), 0.014, 0.011, 6), B.fork, color);
  add(seg(P(HB, 0.04, 0, 0), P(HB, -0.04, 0, 0), 0.018, 0.018, 6), B.fork, color);
  const stemTop = HT.clone().addScaledVector(axis, 0.07);
  add(seg(HT, stemTop, 0.016, 0.016, 6), B.fork, BLACK);
  add(seg(stemTop, v(0, barY, barZ), 0.015, 0.015, 6), B.fork, BLACK);
  add(seg(v(-0.3, barY, barZ), v(0.3, barY, barZ), 0.011, 0.011, 6), B.fork, STEEL);
  for (const s of [1, -1]) add(seg(v(0.2 * s, barY, barZ), v(0.305 * s, barY, barZ), 0.017, 0.017, 6), B.fork, BLACK);
  add(T(new THREE.CylinderGeometry(0.026, 0.02, 0.05, 8).rotateX(PI / 2), 0, HT.y - 0.03, HT.z + 0.045), B.fork, '#efeadb');
  { // front wire basket (the campus commuter signature): rims, uprights, a solid floor, two stays to the hub
    const W = 0.17, z0 = HT.z + 0.07, z1 = z0 + 0.25, y0 = HT.y - 0.055, y1 = y0 + 0.19, wr = 0.0045;
    const rect = y => { for (const [a, b] of [[[-W, z0], [W, z0]], [[W, z0], [W, z1]], [[W, z1], [-W, z1]], [[-W, z1], [-W, z0]]]) add(seg(v(a[0], y, a[1]), v(b[0], y, b[1]), wr * 1.4, wr * 1.4, 4), B.fork, BLACK); };
    rect(y0); rect(y1); rect((y0 + y1) / 2);
    for (const x of [-W, -W / 3, W / 3, W]) for (const z of [z0, z1]) add(seg(v(x, y0, z), v(x, y1, z), wr, wr, 3), B.fork, BLACK);
    for (const z of [z0 + 0.08, z0 + 0.16]) for (const x of [-W, W]) add(seg(v(x, y0, z), v(x, y1, z), wr, wr, 3), B.fork, BLACK);
    add(T(new THREE.BoxGeometry(2 * W, 0.006, z1 - z0), 0, y0, (z0 + z1) / 2), B.fork, BLACK);
    for (const x of [-1, 1]) add(seg(v(0.05 * x, FH.y + 0.01, FH.z), v(0.1 * x, y0, z0 + 0.12), 0.006, 0.006, 4), B.fork, BLACK);
    add(seg(HT.clone().addScaledVector(axis, 0.02), v(0, y0, z0), 0.008, 0.008, 4), B.fork, BLACK);
  }
  // wheels: tyre, rim, hub, 16 spokes
  const wheel = (hub, bone) => {
    add(T(new THREE.TorusGeometry(WR - 0.021, 0.021, 6, 30).rotateY(PI / 2), hub.x, hub.y, hub.z), bone, TYRE);
    add(T(new THREE.TorusGeometry(WR - 0.04, 0.009, 4, 30).rotateY(PI / 2), hub.x, hub.y, hub.z), bone, RIM);
    add(seg(P(hub, -0.05), P(hub, 0.05), 0.019, 0.019, 8), bone, STEEL);
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * 2 * PI, sd = i % 2 ? 1 : -1;
      add(seg(P(hub, 0.03 * sd, Math.sin(a) * 0.02, Math.cos(a) * 0.02), P(hub, 0, Math.sin(a + 0.25 * sd) * (WR - 0.045), Math.cos(a + 0.25 * sd) * (WR - 0.045)), 0.0028, 0.0028, 3), bone, SPOKE);
    }
  };
  wheel(FH, B.fWheel); wheel(RH, B.rWheel);
  add(T(new THREE.CylinderGeometry(0.042, 0.042, 0.008, 12).rotateZ(PI / 2), RH.x - 0.06, RH.y, RH.z), B.rWheel, STEEL);
  // fenders (strips over each wheel) + rear reflector
  const fender = (hub, bone, a0, arc) => add(T(new THREE.TorusGeometry(WR + 0.03, 0.012, 4, 14, arc).scale(1, 1, 2.4).rotateZ(a0).rotateY(PI / 2), hub.x, hub.y, hub.z), bone, BLACK);
  fender(RH, B.root, -0.25, 2.1); fender(FH, B.fork, 0.75, 1.9);
  add(T(new THREE.BoxGeometry(0.045, 0.03, 0.012), 0, RH.y + Math.sin(0.5) * (WR + 0.035), RH.z - Math.cos(0.5) * (WR + 0.035), 1, 1, 1, -1.0), B.root, '#c3201c');
  // drivetrain: chainring, chain, cranks, pedals
  add(T(new THREE.CylinderGeometry(0.095, 0.095, 0.008, 18).rotateZ(PI / 2), BB.x - 0.065, BB.y, BB.z), B.crank, STEEL);
  for (const s of [1, -1]) add(seg(P(BB, -0.066, 0.095 * s), P(RH, -0.062, 0.042 * s), 0.005, 0.005, 4), B.root, CHAIN);
  add(seg(P(BB, -0.085), P(BB, -0.085, -0.17), 0.013, 0.011, 6), B.crank, STEEL);
  add(seg(P(BB, 0.085), P(BB, 0.085, 0.17), 0.013, 0.011, 6), B.crank, STEEL);
  add(T(new THREE.BoxGeometry(0.085, 0.022, 0.07), 0.15, BB.y + 0.17, BB.z), B.pedalL, BLACK);
  add(T(new THREE.BoxGeometry(0.085, 0.022, 0.07), -0.15, BB.y - 0.17, BB.z), B.pedalR, BLACK);
  // kickstand (left side): built pointing down; the bone swings it up along the chainstay
  const kd = v(0.22, -1, -0.12).normalize(), th = 0.12, tn = Math.tan(th);
  const KL = (KP.x * tn - KP.y) / (kd.y - kd.x * tn); // reaches the ground with the bike leaned 0.12 rad onto it
  add(seg(KP, KP.clone().addScaledVector(kd, KL), 0.011, 0.009, 5), B.kick, STEEL);
  add(T(new THREE.BoxGeometry(0.03, 0.012, 0.05), KP.x + kd.x * KL, KP.y + kd.y * KL + 0.004, KP.z + kd.z * KL), B.kick, STEEL);
  const mesh = R.build();
  B.kickUp = new Q().setFromUnitVectors(kd, v(0.03, 0.12, -1).normalize());
  return { mesh, B, G, parkRoll: -th };
}

// ---------------------------------------------------------------- posing
const _E = new THREE.Euler();
const qe = (q, x, y, z, o = 'XYZ') => q.setFromEuler(_E.set(x, y, z, o));
// A pose: the POSE_BONES rotations, the hips' position, and four extras: toe bend L/R (radians, negative = toes
// up against the ground at push-off) and finger curl L/R (0 open hand .. 1 fist).
const newPose = () => ({ q: POSE_BONES.map(() => new Q()), hp: v(0, 0.95, 0), x: new Float32Array([0, 0, 0.3, 0.3]) });
function blendPose(out, a, b, w) {
  for (let i = 0; i < out.q.length; i++) out.q[i].copy(a.q[i]).slerp(b.q[i], w);
  for (let i = 0; i < 4; i++) out.x[i] = a.x[i] + (b.x[i] - a.x[i]) * w;
  out.hp.lerpVectors(a.hp, b.hp, w);
  return out;
}
const hands = (P, l, r = l) => { P.x[0] = P.x[1] = 0; P.x[2] = l; P.x[3] = r; };
const _ax = v(1, 0, 0), _az = v(0, 0, 1);
function applyPose(B, bones, P) {
  for (let i = 0; i < bones.length; i++) bones[i].quaternion.copy(P.q[i]);
  B.hips.position.copy(P.hp);
  B.toeL.quaternion.setFromAxisAngle(_ax, P.x[0]); B.toeR.quaternion.setFromAxisAngle(_ax, P.x[1]);
  B.fingL.quaternion.setFromAxisAngle(_az, -1.5 * P.x[2]); B.fingR.quaternion.setFromAxisAngle(_az, 1.5 * P.x[3]);
}

// Two-bone IK. S joint and T target in rider-root space, Qp the parent's root-space rotation. Bones hang along
// their local -Y; their +Z faces `zDir` (knees forward, elbows back => pass the negated pole).
const _d = v(), _p = v(), _ue = v(), _ul = v(), _x = v(), _y = v(), _z = v(), _mm = new THREE.Matrix4(), _wa = new Q(), _wb = new Q(), _zp = v();
function boneWorld(out, dir, zDir) {
  _y.copy(dir).negate(); _z.copy(zDir).addScaledVector(_y, -zDir.dot(_y));
  if (_z.lengthSq() < 1e-8) _z.set(0, 0, 1).addScaledVector(_y, -_y.z);
  _z.normalize(); _x.crossVectors(_y, _z);
  return out.setFromRotationMatrix(_mm.makeBasis(_x, _y, _z));
}
function ik2(S, Tg, pole, L1, L2, Qp, qa, qb, zSign, wbOut) {
  _d.subVectors(Tg, S); let dist = _d.length(); _d.divideScalar(dist || 1);
  dist = clamp(dist, Math.abs(L1 - L2) + 0.03, (L1 + L2) * 0.999);
  const ca = clamp((L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist), -1, 1), sa = Math.sqrt(1 - ca * ca);
  _p.copy(pole).addScaledVector(_d, -pole.dot(_d)).normalize();
  _ue.copy(_d).multiplyScalar(ca).addScaledVector(_p, sa);
  _ul.copy(_d).multiplyScalar(dist).addScaledVector(_ue, -L1).normalize();
  _zp.copy(_p).multiplyScalar(zSign);
  boneWorld(_wa, _ue, _zp); boneWorld(_wb, _ul, _zp);
  qa.copy(Qp).invert().multiply(_wa);
  qb.copy(_wa).invert().multiply(_wb);
  if (wbOut) wbOut.copy(_wb);
}

// ---------------------------------------------------------------- secondary motion: spring bones
// Each is a point on a stick: the point chases where the rigid pose would put it (a damped spring, plus a pull
// toward straight down and a drag against the way it is being carried), and the bone turns to point at it. Hair
// locks, the hood, the drawstrings, the backpack and its charm, the hoodie's hem. Sub-stepped, clamped to a cone,
// and reset after a teleport, so it is the same at 30 or 144 fps and can't blow up at any speed.
//                bone       tip (bone-local)      k    c   down  cone  drag
const SPRINGS = [['hem',      [0, -0.1, 0],        500, 22, 0.3,  0.1,  0.0012],
                 ['hairF',    [0, -0.07, 0.05],    800, 30, 0.1,  0.28, 0.0022],
                 ['hairT',    [0, 0.03, -0.08],    800, 30, 0.15, 0.22, 0.0018],
                 ['hairB',    [0, -0.09, -0.03],   600, 24, 0.25, 0.32, 0.0026],
                 ['hoodDown', [0, -0.1, -0.05],    420, 20, 0.2,  0.3,  0.002],
                 ['strL',     [0, -0.15, 0.02],    120, 6,  0.85, 0.9,  0.004],
                 ['strR',     [0, -0.15, 0.02],    120, 6,  0.85, 0.9,  0.004],
                 ['pack',     [0, -0.3, 0],        500, 26, 0,    0.07, 0],
                 ['charm',    [0, -0.08, 0],       90,  4,  1,    1.2,  0.005]];
function makeSprings(B, style) {
  return SPRINGS.map(([name, tip, k, c, g, cone, drag]) => {
    if (name === 'hairB' && style === 2) { tip = [0, -0.2, -0.06]; k = 150; c = 8; g = 0.5; cone = 0.75; drag = 0.006; } // the ponytail swings
    const t = v(...tip);
    return { bone: B[name], tip: t, dir: t.clone().normalize(), len: t.length(), k, c, g, cone, drag, p: v(), vel: v(), last: v(), sv: v(), live: false };
  });
}
const _sa = v(), _st = v(), _sd = v(), _sv = v(), _sr = v(), _sc = v(), _sm = new THREE.Matrix4(), _down = v(0, -1, 0);
function stepSprings(S, dt, reset = false) {
  for (const s of S) {
    const b = s.bone, par = b.parent;
    par.updateWorldMatrix(false, false);
    _sa.copy(b.position).applyMatrix4(par.matrixWorld);                       // the bone's joint
    _sr.copy(s.dir).transformDirection(par.matrixWorld);                      // where it points at rest
    _sd.copy(_sr).lerp(_down, s.g).normalize();
    _st.copy(_sa).addScaledVector(_sd, s.len);                                // where the tip wants to be
    // simulated in the carrier's frame: the point's offset from where it wants to be, pushed by the carrier's
    // acceleration (so a steady run leaves it alone, and a start, a stop or a footfall swings it)
    if (!s.live || reset) { s.p.set(0, 0, 0); s.vel.set(0, 0, 0); s.last.copy(_st); s.sv.set(0, 0, 0); s.live = true; }
    if (dt > 0) {
      _sv.subVectors(_st, s.last).divideScalar(dt); s.last.copy(_st);         // how fast it is being carried
      if (_sv.lengthSq() > 900) _sv.setLength(30);
      _sc.subVectors(_sv, s.sv).divideScalar(dt); s.sv.copy(_sv); if (_sc.lengthSq() > 3600) _sc.setLength(60);
      const n = Math.min(6, Math.ceil(dt * 90)), h = dt / n;
      for (let i = 0; i < n; i++) {
        s.vel.x += (-(s.p.x + _sv.x * s.drag) * s.k - s.vel.x * s.c - _sc.x) * h;
        s.vel.y += (-(s.p.y + _sv.y * s.drag) * s.k - s.vel.y * s.c - _sc.y) * h;
        s.vel.z += (-(s.p.z + _sv.z * s.drag) * s.k - s.vel.z * s.c - _sc.z) * h;
        s.p.addScaledVector(s.vel, h);
      }
    }
    // back onto the stick's sphere and inside its cone about the rest direction
    _sd.addVectors(_st, s.p).sub(_sa); if (_sd.lengthSq() < 1e-10) _sd.copy(_sr); _sd.normalize();
    const cs = _sd.dot(_sr), cm = Math.cos(s.cone);
    if (cs < cm) { _sd.addScaledVector(_sr, -cs).normalize().multiplyScalar(Math.sin(s.cone)).addScaledVector(_sr, cm); s.vel.multiplyScalar(0.7); }
    s.p.copy(_sa).addScaledVector(_sd, s.len).sub(_st);
    _sd.transformDirection(_sm.copy(par.matrixWorld).invert());
    b.quaternion.setFromUnitVectors(s.dir, _sd);
    b.updateWorldMatrix(false, false);
  }
}

// ---------------------------------------------------------------- gait: feet that stay where they are put
// The legs are not played back from a cycle: each foot is either planted at a point of the world (and stays on it
// while the body travels over it, rolling from heel to toe) or swinging to its next one. A gait clock says when
// to lift; stride and cadence come from the speed, so a planted foot never has to slide. Standing still, a foot
// steps only when the body has turned or drifted too far from it (turning on the spot, settling after a stop).
const FOOT_H = 0.08, HEEL = 0.075, BALL = 0.115, LEGLEN = LEG[0] + LEG[1], TOE_OUT = 0.1;
const cadence = sp => 0.75 + 0.19 * Math.pow(sp, 0.75); // full cycles (two steps) per second
function gaitOf(sp, G) {
  const r = smooth(2.2, 5, sp), sx = smooth(8, 15, sp), T = 1 / cadence(sp);
  const S = Math.min(sp * T * lerp(0.62, 0.36, r), 0.78 + 0.16 * r + 0.1 * sx); // ground covered by one stance
  G.sp = sp; G.r = r; G.sx = sx; G.mv = smooth(0.15, 1.0, sp); G.T = T; G.S = S;
  G.beta = sp > 0.05 ? clamp(S / (sp * T), 0.1, 0.68) : 0.62; // share of the cycle a foot is down
  return G;
}
const makeLegs = () => ({ ph: 0, on: false, w: 0, live: false, cool: 0, G: gaitOf(0, {}), slide: 0,
  feet: [0, 1].map(() => ({ st: 0, w: v(), yaw: 0, u: 1, dur: 0.25, lift: 0.05, from: v(), fromYaw: 0, fromPitch: 0, a: v(), yawW: 0, pitch: 0, toe: 0, far: false })) });
// the ankle over a sole whose flat reference point is (fx, fy, fz): toes up pivots on the heel, heel up on the ball
function ankleOf(fx, fy, fz, yaw, th, out) {
  const s = Math.sin(th), c = Math.cos(th);
  const af = th >= 0 ? -HEEL + HEEL * c - FOOT_H * s : BALL - BALL * c - FOOT_H * s, au = th >= 0 ? HEEL * s + FOOT_H * c : -BALL * s + FOOT_H * c;
  return out.set(fx + Math.sin(yaw) * af, fy + au, fz + Math.cos(yaw) * af);
}
const _rqi = new Q(), _la = v(), _lb = v(), _hj = [v(), v()], _qw = new Q(), _qk = new Q(), _qs = new Q(), _qfk = new Q(), _pole = v(), _wl = new Q();
// c: { px, py, pz (the feet's spot in the world), facing, vx, vz, sp, rp, rq (root transform), ground(x, z, y) | null }
function solveLegs(Lg, dt, c, P) {
  const G = Lg.G, cf = Math.cos(c.facing), sf = Math.sin(c.facing), sp = c.sp;
  const gy = (x, z) => c.ground ? c.ground(x, z, c.py + 0.25) : c.py;
  const lvx = c.vx * cf - c.vz * sf, lvz = c.vx * sf + c.vz * cf;
  const dx = sp > 0.2 ? lvx / sp : 0, dz = sp > 0.2 ? lvz / sp : 1, fwdK = Math.max(0, dz), S = G.S * (1 - 0.4 * Math.abs(dx));
  const on = sp > 0.35, r = G.r, beta = G.beta;
  const spot = (k, ox, oz, out) => { // a point in the feet's frame (x left, z ahead) -> world, on the ground
    const bx = (k ? -1 : 1) * (0.088 - 0.04 * r * G.mv) + ox;
    out.x = c.px + bx * cf + oz * sf; out.z = c.pz - bx * sf + oz * cf; out.y = gy(out.x, out.z); return out;
  };
  _rqi.copy(c.rq).invert();
  if (!Lg.live) { // just landed / spawned: both feet down where they are
    for (let k = 0; k < 2; k++) { const f = Lg.feet[k]; spot(k, 0, 0, f.w); f.st = 0; f.yaw = c.facing + (k ? -1 : 1) * TOE_OUT; f.pitch = 0; f.u = 1; f.far = false;
      ankleOf(f.w.x, f.w.y, f.w.z, f.yaw, 0, f.a).sub(c.rp).applyQuaternion(_rqi); }
    Lg.live = true; Lg.w = 0; Lg.on = false; Lg.cool = 0;
  }
  if (on && !Lg.on) { // setting off: the foot that is further behind goes first
    const z0 = (Lg.feet[0].w.x - c.px) * (sf * dz + cf * dx) + (Lg.feet[0].w.z - c.pz) * (cf * dz - sf * dx), z1 = (Lg.feet[1].w.x - c.px) * (sf * dz + cf * dx) + (Lg.feet[1].w.z - c.pz) * (cf * dz - sf * dx);
    Lg.ph = z0 <= z1 ? beta : beta + 0.5;
  }
  Lg.on = on; Lg.cool -= dt;
  const thS = (on ? lerp(0.3, 0.06, r) * fwdK * G.mv : 0), thOff = lerp(0.72, 0.98, r) * fwdK * G.mv; // heel-strike and toe-off angles
  const FO = lerp(0.36, 0.345, r); // how much of the stance lies ahead of the body: a runner lands closer under it
  const lift = (f, phi, err) => { // a planted foot lets go and starts its swing from where it is
    f.st = 1; f.u = on && !f.far ? clamp((phi - beta) / (1 - beta), 0, 0.5) : 0; f.dur = on ? Math.max(0.09, (1 - beta) * G.T) : 0.22;
    f.lift = on ? lerp(0.05, 0.27, r) * G.mv + 0.14 * G.sx : 0.04 + 0.05 * Math.min(1, err * 2);
    f.from.copy(f.a); f.fromYaw = wrapPi(f.yaw - c.facing); f.fromPitch = f.pitch; f.far = false;
  };
  let drop = 0;
  for (let k = 0; k < 2; k++) {
    const f = Lg.feet[k], sg = k ? -1 : 1, o = Lg.feet[1 - k], phi = (Lg.ph + k * 0.5) % 1;
    if (f.st === 0) { // planted: should it lift?
      spot(k, 0, 0, _la);
      const err = Math.hypot(f.w.x - _la.x, f.w.z - _la.z), yerr = Math.abs(wrapPi(f.yaw - c.facing - sg * TOE_OUT));
      const go = on ? (phi >= beta && phi < beta + (1 - beta) * 0.75) || f.far || err > 1.2
        : err > 0.6 || ((err > 0.13 || yerr > 0.5) && o.st === 0 && Lg.cool <= 0);
      if (go) lift(f, phi, err);
    }
    if (f.st === 1) { // swinging to where it will next be needed: a stance's reach ahead along the way we move
      f.u += dt / f.dur;
      spot(k, on ? dx * S * FO : 0, on ? dz * S * FO : 0, _la);
      const yawW = c.facing + sg * TOE_OUT;
      ankleOf(_la.x, _la.y, _la.z, yawW, thS, _lb).sub(c.rp).applyQuaternion(_rqi);
      const u = Math.min(1, f.u), e = u * u * (3 - 2 * u);
      f.a.lerpVectors(f.from, _lb, e); f.a.y += f.lift * Math.sin(PI * Math.pow(u, 0.8));
      f.yawW = c.facing + lerp(f.fromYaw, sg * TOE_OUT, e);
      f.pitch = lerp(f.fromPitch, thS, smooth(0.3, 0.95, u)) - (on ? (0.12 + 0.3 * r) * Math.sin(PI * u) * fwdK : 0);
      f.toe = damp(f.toe, 0, 30, dt);
      if (f.u >= 1) { f.st = 0; f.w.copy(_la); f.yaw = yawW; f.pitch = thS; Lg.cool = 0.1; }
    } else { // planted: the sole stays on its spot; the foot rolls over it through the stance
      const us = on ? clamp(phi < beta + (1 - beta) * 0.75 ? phi / beta : 0, 0, 1) : 0.3;
      const th = on ? thS * (1 - smooth(0, 0.25, us)) - thOff * Math.pow(smooth(0.5 - 0.12 * r, 1, us), 1.3) : 0;
      f.pitch = on ? th : damp(f.pitch, 0, 14, dt);
      f.w.y = gy(f.w.x, f.w.z);
      let slope = 0;
      if (c.ground) { const fx = Math.sin(f.yaw), fz = Math.cos(f.yaw); slope = clamp(Math.atan2(gy(f.w.x + fx * 0.12, f.w.z + fz * 0.12) - gy(f.w.x - fx * 0.07, f.w.z - fz * 0.07), 0.19), -0.5, 0.5); }
      ankleOf(f.w.x, f.w.y, f.w.z, f.yaw, f.pitch, f.a).sub(c.rp).applyQuaternion(_rqi);
      f.yawW = f.yaw; f.toe = Math.min(0, f.pitch); f.pitch += slope;
    }
    // the hips come down as far as a planted leg needs; a leg stretched past its reach lifts early
    _hj[k].set(sg * 0.095, -0.05, 0).applyQuaternion(P.q[HIPS]).add(P.hp);
    if (f.st === 0) {
      const hx = f.a.x - _hj[k].x, hz = f.a.z - _hj[k].z, h2 = hx * hx + hz * hz, Lm = LEGLEN * 0.997;
      const need = _hj[k].y - f.a.y - Math.sqrt(Math.max(0, Lm * Lm - h2));
      if (h2 > Lm * Lm * 0.9 || need > 0.14) { f.far = true; lift(f, phi, 0); f.pitch -= 0; } // out of reach: it leaves the ground now, not a frame late
      else drop = Math.max(drop, need);
    }
  }
  P.hp.y -= drop;
  Lg.w = Math.min(1, Lg.w + dt / 0.12);
  const crouch = clamp((HIPS_Y - P.hp.y - 0.1) / 0.3, 0, 1);
  for (let k = 0; k < 2; k++) {
    const f = Lg.feet[k], sg = k ? -1 : 1, yl = wrapPi(f.yawW - c.facing);
    _hj[k].y -= drop;
    _pole.set(Math.sin(yl) * 0.7 + sg * (0.1 + 0.55 * crouch), 0, 1);
    ik2(_hj[k], f.a, _pole, LEG[0], LEG[1], P.q[HIPS], _qk, _qs, 1, _wl);
    _qw.setFromEuler(_E.set(-f.pitch, f.yawW, 0, 'YXZ')).premultiply(_rqi);    // the foot, in the world -> root space
    _qfk.copy(_wl).invert().multiply(_qw);
    P.q[th(k)].slerp(_qk, Lg.w); P.q[sh(k)].slerp(_qs, Lg.w); P.q[ft(k)].slerp(_qfk, Lg.w);
    P.x[k] = f.toe * Lg.w;
  }
}

// ---------------------------------------------------------------- avatar + controller
const STAND = v(0.45, 0, 0.02);   // where you stand beside the bike (its left, kickstand side), bike-local
const FRONT = 0.3;                // the collision point (the app's `pos`) sits this far ahead of the bike's middle
const MOUNT_T = 0.45, DISMOUNT_T = 0.4;

const setLid = (b, c) => { if (c > 0.02) b.scale.set(1, c, 1); else b.scale.setScalar(1e-3); }; // open: folded away inside the head
// Blink now and then; returns the lid's closure 0..1
function blinker(seed) {
  let next = 1 + (seed % 7) * 0.4, t = 0;
  return dt => { t += dt; if (t > next + 0.2) { t = 0; next = 2.2 + ((next * 7.31) % 3.6); } const u = t - next; return u < 0 ? 0 : u < 0.06 ? u / 0.06 : u < 0.1 ? 1 : Math.max(0, 1 - (u - 0.1) / 0.1); };
}

// Another player (net.js): just the student, walked by speed, with the same gait and springs. Close by it is the
// full model; past ~25 m a version with a fifth of the triangles. One draw call either way (+1 in the shadow pass).
// No bike yet: a remote rider shows as a fast runner.
export function remoteStudent(scene, seed) {
  const hi = buildStudent(seed), lo = buildStudent(seed, true), group = new THREE.Group();
  const P = newPose(), Lg = makeLegs(), springs = makeSprings(hi.B, hi.look.style), blink = blinker(seed), c = { rp: v(), rq: new Q(), ground: null };
  const rigs = [hi, lo].map(st => ({ st, bones: POSE_BONES.map(n => st.B[n]) }));
  group.add(hi.mesh, lo.mesh); lo.mesh.visible = false; scene.add(group);
  let far = false, lx = 0, lz = 0, lyaw = 0, was = false;
  return {
    mesh: group, tris: [hi.tris, lo.tris],
    update(dt, t, x, y, z, yaw, speed) {
      const cam = window.triton?.camera, d = cam ? Math.hypot(cam.position.x - x, cam.position.y - y, cam.position.z - z) : 0;
      far = far ? d > 23 : d > 27; hi.mesh.visible = !far; lo.mesh.visible = far;
      const jump = Math.hypot(x - lx, z - lz) > 3 || !was; was = true; // a teleport, or back from the pool
      if (jump) Lg.live = false;
      const sp = jump ? 0 : speed, turn = dt > 0 && !jump ? wrapPi(yaw - lyaw) / dt : 0; lx = x; lz = z; lyaw = yaw;
      gaitOf(sp, Lg.G); Lg.ph = (Lg.ph + dt / Lg.G.T * smooth(0.1, 0.5, sp)) % 1;
      poseLoco(P, Lg.ph * 2 * PI, sp, t + seed, Lg.G);
      const lean = clamp(-turn * sp * 0.012, -0.2, 0.2) * 0.6;
      c.px = x; c.py = y; c.pz = z; c.facing = yaw; c.vx = Math.sin(yaw) * sp; c.vz = Math.cos(yaw) * sp; c.sp = sp;
      c.rq.setFromEuler(_E.set(0, yaw, lean, 'YXZ')); c.rp.set(x, y, z);
      solveLegs(Lg, dt, c, P);
      const R = rigs[far ? 1 : 0];
      applyPose(R.st.B, R.bones, P);
      setLid(R.st.B.lid, blink(dt));
      group.position.set(x, y, z); group.quaternion.copy(c.rq);
      if (!far) { group.updateMatrixWorld(true); stepSprings(springs, dt, jump); }
    },
  };
}

// The soft shadow where the body meets the ground: one under each foot (gone as the foot lifts) and a wide faint one
// under the body. The sun's shadow map is far too coarse to hold a character to the ground on its own.
function contactShadow() {
  const g = new THREE.BufferGeometry(), P = new Float32Array(36), A = new Float32Array(12), UV = new Float32Array(24);
  for (let q = 0; q < 3; q++) UV.set([-1, -1, 1, -1, 1, 1, -1, 1], q * 8);
  g.setAttribute('position', new THREE.BufferAttribute(P, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('uv', new THREE.BufferAttribute(UV, 2));
  g.setAttribute('aA', new THREE.BufferAttribute(A, 1).setUsage(THREE.DynamicDrawUsage)); g.setIndex([0, 2, 1, 0, 3, 2, 4, 6, 5, 4, 7, 6, 8, 10, 9, 8, 11, 10]);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    uniforms: { uShadeColor: U.uShadeColor },
    side: THREE.DoubleSide,
    vertexShader: `attribute float aA; varying vec2 vUv; varying float vA; void main(){ vUv = uv; vA = aA; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 uShadeColor; varying vec2 vUv; varying float vA; void main(){ float d = dot(vUv, vUv); float a = 1.0 - smoothstep(0.05, 1.0, d); gl_FragColor = vec4(uShadeColor * 0.1, a * vA); }` }));
  m.frustumCulled = false; m.renderOrder = 2;
  const quad = (i, x, y, z, yaw, rx, rz, a) => {
    const c = Math.cos(yaw), s = Math.sin(yaw), o = i * 12;
    for (let k = 0; k < 4; k++) { const ux = (k === 0 || k === 3 ? -1 : 1) * rx, uz = (k < 2 ? -1 : 1) * rz; P[o + k * 3] = x + ux * c + uz * s; P[o + k * 3 + 1] = y; P[o + k * 3 + 2] = z - ux * s + uz * c; A[i * 4 + k] = a; }
  };
  return { mesh: m, quad, done() { g.attributes.position.needsUpdate = true; g.attributes.aA.needsUpdate = true; } };
}

export function createAvatar({ scene, ground, spotFree = () => true, seed = 11, bikeColor = null, hood = false }) {
  const st = buildStudent(seed), bk = buildBike(bikeColor ?? FRAMES[0]);
  const { B } = st, K = bk.B, G = bk.G;
  scene.add(st.mesh, bk.mesh);
  const blob = contactShadow(); scene.add(blob.mesh);
  const bones = POSE_BONES.map(n => B[n]);
  const RIDE = v(0, G.S.y - 0.84, G.S.z + 0.03);

  // state
  let mode = 'foot', m = 0, standW = 0, wantOff = false, pos = null, footFacing = 0;
  const bike = { x: 0, z: 0, y: 0, hf: 0, hr: 0, hopY: 0, hopV: 0, yaw: 0, pitch: 0, roll: bk.parkRoll, steer: 0.3, wheel: 0, crank: 0, kick: 1, v: 0, pedal: 0, stand: 0, pop: 1, coast: 0 };
  const startOff = v(), riderPos = v(), riderQ = new Q(), qF = new Q(), qY = new Q(), tmp = v(), tmp2 = v();
  let startYaw = 0, phase = 0, hit = 0;
  const loco = newPose(), stand = newPose(), ride = newPose(), out = newPose(), target = newPose(), fin = newPose();
  const tiltQ = new Q(), localQ = new Q(), flipQ = new Q();
  let modeWas = '', modeT = 0, gl = 0, glV = 0;
  // life: gait, springs, lean, squash and stretch, where the head looks, blinking, fidgets
  const Lg = makeLegs(), springs = makeSprings(B, st.look.style), blink = blinker(seed), legC = { rp: riderPos, rq: riderQ, ground };
  const lastPos = v(), lastVel = v(), acc = v(); let fresh = true, hoodIsUp = false;
  let leanF = 0, leanFV = 0, sq = 0, sqV = 0, lookY = 0, lookP = 0, glance = 0, glanceT = 3, idleT = 0, fidget = -1, fidT = 0, fidNext = 7, rideBob = 0, rideBobV = 0, lastBikeY = 0, lastBikeVy = 0, fidSeed = seed;
  const fidArm = newPose();

  // HUD hint ("E  ride" / "B  call bike")
  const hint = document.createElement('div');
  hint.style.cssText = 'position:fixed;left:50%;bottom:64px;transform:translateX(-50%);z-index:2;pointer-events:none;font:13px/1 "Inter",system-ui,sans-serif;letter-spacing:.28em;text-transform:uppercase;color:rgba(255,255,255,.9);text-shadow:0 1px 3px rgba(20,20,60,.55);transition:opacity .2s;opacity:0';
  document.body.append(hint);
  let hintText = '';
  const setHint = s => { if (s !== hintText) { hintText = s; if (s) hint.innerHTML = s; hint.style.opacity = s ? '1' : '0'; } };

  const fwdOf = (yaw, out) => out.set(Math.sin(yaw), 0, Math.cos(yaw));
  // Wheel contacts follow the ground: each tyre sits as low as it can without any point of its rim profile
  // going under the ground ahead of or behind its hub (so curbs, steps and hollows push it up, never through).
  const PROFILE = [-0.3, -0.22, -0.12, 0, 0.12, 0.22, 0.3];
  const contact = (x, z, fx, fz, ref) => { // ref: the wheel's current contact height (steps up at most a stair)
    let hub = -1e9;
    for (const s of PROFILE) hub = Math.max(hub, ground(x + fx * s, z + fz * s, ref) + Math.sqrt(WR * WR - s * s));
    return hub - WR;
  };
  const heights = () => {
    const fx = Math.sin(bike.yaw), fz = Math.cos(bike.yaw);
    return [contact(bike.x + fx * HUB, bike.z + fz * HUB, fx, fz, bike.hf), contact(bike.x - fx * HUB, bike.z - fz * HUB, fx, fz, bike.hr)];
  };
  const TYRE = Array.from({ length: 36 }, (_, i) => Math.PI * 2 * i / 36); // the whole tyre: kerbs and step risers meet its front, not just its bottom
  const pose = () => { // y and pitch that put both hubs WR over their contacts, then lift by any tyre point still inside
    const p = Math.asin(Math.max(-0.6, Math.min(0.6, (bike.hf - bike.hr) / (2 * HUB))));
    bike.pitch = p; bike.y = (bike.hf + bike.hr) / 2 + WR * (1 - Math.cos(p));
    // exact check in the bike's frame (yaw, pitch, roll as the mesh is posed): tyre points vs the ground below them
    const cy = Math.cos(bike.yaw), sy = Math.sin(bike.yaw), cp = Math.cos(p), sp = Math.sin(p), cr = Math.cos(bike.roll), sr = Math.sin(bike.roll);
    let lift = 0;
    for (const hz of [HUB, -HUB]) for (const a of TYRE) {
      const ly = WR + WR * Math.sin(a), lz = hz + WR * Math.cos(a);
      const x = -ly * sr, y = ly * cr * cp + lz * sp, z = -ly * cr * sp + lz * cp;
      lift = Math.max(lift, ground(bike.x + x * cy + z * sy, bike.z - x * sy + z * cy, hz > 0 ? bike.hf : bike.hr) - (bike.y + y));
    }
    bike.y += lift + 0.02;
  };
  const park = (x, z, yaw) => {
    bike.x = x; bike.z = z; bike.yaw = yaw; bike.v = 0;
    bike.hf = bike.hr = pos ? pos.y : ground(x, z); // parked beside you: on whatever you stand on
    [bike.hf, bike.hr] = heights(); pose();
  };
  const toBikeLocal = (p, out) => { // yaw-only bike frame
    const dx = p.x - bike.x, dz = p.z - bike.z, c = Math.cos(bike.yaw), s = Math.sin(bike.yaw);
    return out.set(dx * c - dz * s, p.y - bike.y, dx * s + dz * c);
  };
  const dist = () => pos ? Math.hypot(pos.x - bike.x, pos.z - bike.z) : 99;

  const api = {
    body: st.mesh, bikeMesh: bk.mesh, blob: blob.mesh, bones: B, bikeBones: K, legs: Lg, springs, tris: { body: st.tris, bike: bk.mesh.geometry.index.count / 3 },
    get riding() { return mode !== 'foot'; },
    get mode() { return mode; },
    get busy() { return mode !== 'foot'; },
    get speed() { return Math.abs(bike.v); },
    get yaw() { return bike.yaw; },
    get rideAmount() { return mode === 'foot' ? 0 : smooth(0.45, 1, m); },
    get bike() { return bike; },
    // for the camera: the step clock (two footfalls per cycle) and how much of a walk it is (0 standing or riding)
    get gait() { return { phase: Lg.ph, beta: Lg.G.beta, amount: mode === 'foot' && Lg.live ? Lg.G.mv : 0 }; },
    attach(p, facing) { pos = p; footFacing = facing; },
    hood(up = true) {
      hoodIsUp = !!up; B.hoodUp.scale.setScalar(up ? 1 : 1e-4); B.hoodDown.scale.setScalar(up ? 1e-4 : 1);
      B.hairT.scale.setScalar(up ? 1e-4 : 1); B.hairB.scale.setScalar(up ? 1e-4 : 1); // the hood covers the crown and the back
    },
    mount() {
      if (mode !== 'foot' || !pos || dist() > 2.0) return false;
      mode = 'mount'; m = 0; wantOff = false;
      toBikeLocal(riderPos.copy(pos), startOff); startYaw = Math.atan2(Math.sin(footFacing - bike.yaw), Math.cos(footFacing - bike.yaw));
      fwdOf(bike.yaw, tmp); pos.set(bike.x + tmp.x * FRONT, bike.y, bike.z + tmp.z * FRONT);
      return true;
    },
    dismount() {
      if (mode !== 'ride') return false;
      if (Math.abs(bike.v) > 1.2) { wantOff = true; return true; } // brake to a stop first
      mode = 'dismount'; m = 1; wantOff = false; bike.v = 0;
      return true;
    },
    toggle() { return mode === 'foot' ? api.mount() : api.dismount(); },
    hop() { if (mode === 'ride' && bike.hopY === 0 && bike.hopV === 0) bike.hopV = 4.3; }, // ~0.42 m clear of the ground
    // B: the bike arrives parked beside you (the nearest free spot: right side first, ready to mount)
    whistle(instant = false) {
      if (mode !== 'foot' || !pos) return false;
      const f = footFacing, c0 = Math.cos(f), s0 = Math.sin(f), tries = [];
      // [right, forward] offsets in the player's frame + bike yaw: right side first (you stand at its kickstand
      // side, ready to mount), then left (turned round so the kickstand side still faces you), behind, ahead
      for (const k of [1, 1.6, 2.4]) tries.push([STAND.x * k, 0, 0], [-STAND.x * k, 0, PI], [0, -1.5 * k, PI / 2], [0, 1.7 * k, PI / 2]);
      for (const [rt, fw, dy] of tries) {
        const yaw = f + dy, x = pos.x - c0 * rt + s0 * fw, z = pos.z + s0 * rt + c0 * fw;
        const fx = Math.sin(yaw) * HUB, fz = Math.cos(yaw) * HUB;
        if (spotFree(x, z, pos) && spotFree(x + fx, z + fz, pos) && spotFree(x - fx, z - fz, pos)) {
          const hf = ground(x + fx, z + fz), hr = ground(x - fx, z - fz);
          if (Math.abs(hf - hr) > 0.45) continue;
          park(x, z, yaw); bike.kick = 1; bike.roll = bk.parkRoll; bike.steer = 0.3; bike.pop = instant ? 1 : 0;
          return true;
        }
      }
      park(pos.x, pos.z, f); bike.pop = instant ? 1 : 0; // nowhere free: drop it right here
      return true;
    },
    // keep the walking player out of the parked bike (a capsule between the hubs)
    pushOut(p) {
      if (mode !== 'foot') return;
      fwdOf(bike.yaw, tmp);
      const t = clamp((p.x - bike.x) * tmp.x + (p.z - bike.z) * tmp.z, -HUB - 0.1, HUB + 0.1);
      const dx = p.x - (bike.x + tmp.x * t), dz = p.z - (bike.z + tmp.z * t), d = Math.hypot(dx, dz), R = 0.42;
      if (d < R && d > 1e-4) { p.x += dx / d * (R - d); p.z += dz / d * (R - d); }
    },

    // Riding input + physics; moves `pos` (x, z, y). Called instead of walking while busy.
    ride(dt, held) { // held: { forward, back, left, right, sprint }, resolved from Settings by kit.js
      fwdOf(bike.yaw, tmp);
      if (mode === 'mount' || mode === 'dismount') {
        bike.v = damp(bike.v, 0, 10, dt);
      } else {
        const thr = !wantOff && held.forward, brk = wantOff || held.back;
        const steerIn = (held.left ? 1 : 0) - (held.right ? 1 : 0);
        const sprint = thr && held.sprint;
        const top = sprint ? 11 : 8, acc = sprint ? 3.2 : 2.3;
        let v0 = bike.v;
        if (thr && v0 < top) v0 = Math.min(top, v0 + acc * dt * (1 - 0.55 * Math.max(0, v0) / top));
        else if (thr && v0 > top) v0 = Math.max(top, v0 - 1.2 * dt);
        if (brk) v0 = v0 > 0 ? Math.max(0, v0 - 6.5 * dt) : Math.max(-1.3, v0 - 1.6 * dt * (wantOff ? 0 : 1));
        if (!thr && !brk) v0 -= Math.sign(v0) * Math.min(Math.abs(v0), (0.12 + 0.004 * v0 * v0) * dt); // coast
        v0 -= 9.81 * Math.sin(bike.pitch) * 0.55 * dt; // slopes
        bike.v = v0;
        const av = Math.abs(v0);
        const w = steerIn * 2.4 / (1 + 0.28 * av) * Math.min(1, av / 1.2) * Math.sign(v0 || 1);
        bike.yaw += w * dt;
        bike.stand = damp(bike.stand, sprint ? 1 : 0, 5, dt);
        const rollT = clamp(-v0 * w / 9.81 * 1.15, -0.436, 0.436) + bike.stand * 0.07 * Math.sin(bike.crank);
        bike.roll = damp(bike.roll, rollT, 5, dt);
        bike.steer = damp(bike.steer, clamp(av > 0.4 ? Math.atan(w * 2 * HUB / Math.max(av, 1)) + steerIn * 0.05 : steerIn * 0.45, -0.6, 0.6), 10, dt);
        bike.pedal = thr && v0 > 0.1 ? 1 : 0;
        bike.coast = damp(bike.coast, !thr && av > 1.5 ? 1 : 0, 3, dt); // freewheeling: sit up and let it roll
        bike.brake = brk && av > 0.5 ? 1 : 0;
        if (wantOff && av < 1.2) api.dismount();
        api._sprint = sprint;
      }
      fwdOf(bike.yaw, tmp);
      bike.x += tmp.x * bike.v * dt; bike.z += tmp.z * bike.v * dt;
      pos.set(bike.x + tmp.x * FRONT, bike.y, bike.z + tmp.z * FRONT);
      return { sprint: !!api._sprint && mode === 'ride' };
    },

    // After the world's collision pushed `pos` around: carry the bike with it, bounce off hard hits, settle on the
    // ground, then pose bike + rider. `s`: { pos, prePos, vel, facing, lean, speed, sprint, look, lookPitch }
    update(dt, t, s) {
      pos = s.pos;
      if (mode === 'ride') {
        fwdOf(bike.yaw, tmp);
        const cx = pos.x - s.prePos.x, cz = pos.z - s.prePos.z, back = -(cx * tmp.x + cz * tmp.z);
        if (back > 1e-4 && bike.v > 0) { // pushed back by a wall or trunk
          const frac = back / Math.max(bike.v * dt, 1e-4);
          if (frac > 0.5 && bike.v > 2.5) { bike.v = -0.22 * bike.v; hit = 1; } // hard hit: stop and bounce
          else bike.v *= 1 - Math.min(1, frac) * (bike.v < 2.5 ? 1 : 0.6);
        }
        bike.x = pos.x - tmp.x * FRONT; bike.z = pos.z - tmp.z * FRONT;
        // wheels rise at once and settle smoothly: the damping can lag going down, never into the ground
        const [hf, hr] = heights(); bike.hf = Math.max(hf, damp(bike.hf, hf, 14, dt)); bike.hr = Math.max(hr, damp(bike.hr, hr, 14, dt));
        pose();
        if (bike.hopV > 0 || bike.hopY > 0) { // bunny hop: the whole bike leaves the ground, nose a little high
          bike.hopV -= 22 * dt; bike.hopY = Math.max(0, bike.hopY + bike.hopV * dt); if (bike.hopY === 0) bike.hopV = 0;
          bike.y += bike.hopY; bike.pitch += bike.hopY * 0.35;
        }
        pos.y = bike.y;
      } else if (mode !== 'foot') { // mounting / dismounting: the bike stays put, pos sits on its nose
        fwdOf(bike.yaw, tmp); pos.set(bike.x + tmp.x * FRONT, bike.y, bike.z + tmp.z * FRONT);
      }
      hit = Math.max(0, hit - dt * 3);

      // transitions
      if (mode === 'mount') { m = Math.min(1, m + dt / MOUNT_T); if (m >= 1) mode = 'ride'; }
      if (mode === 'dismount') {
        m = Math.max(0.45, m - dt * 0.55 / DISMOUNT_T);
        if (m <= 0.45) { // standing beside the parked bike: hand control back to walking
          mode = 'foot'; standW = 1; bike.v = 0; bike.stand = 0;
          qY.setFromAxisAngle(_y.set(0, 1, 0), bike.yaw); tmp2.copy(STAND).applyQuaternion(qY);
          pos.set(bike.x + tmp2.x, ground(bike.x + tmp2.x, bike.z + tmp2.z, bike.y), bike.z + tmp2.z);
          s.vel?.set(0, 0, 0); footFacing = bike.yaw;
        }
      }
      if (mode === 'foot') footFacing = s.facing;
      const onBike = mode === 'foot' ? 0 : smooth(0.45, 1, m);
      bike.kick = mode === 'foot' ? damp(bike.kick, 1, 12, dt) : 1 - smooth(0.6, 0.95, m);
      if (mode !== 'ride') {
        bike.roll = damp(bike.roll, bk.parkRoll * bike.kick, 10, dt);
        bike.steer = damp(bike.steer, 0.3 * bike.kick, 8, dt);
        bike.pedal = 0; bike.coast = 0; if (mode === 'foot') bike.v = 0;
      }

      // wheels + crank (freewheel: when coasting the cranks settle level)
      bike.wheel += bike.v * dt / WR;
      if (bike.pedal) bike.crank += bike.v * dt / WR / 2.8;
      else if (mode !== 'mount') { const level = Math.round((bike.crank - PI / 2) / PI) * PI + PI / 2; bike.crank = damp(bike.crank, level, 4, dt); }
      bike.pop = Math.min(1, bike.pop + dt / 0.35);

      // bike transform + bones
      const bm = bk.mesh;
      bm.position.set(bike.x, bike.y, bike.z);
      bm.rotation.set(-bike.pitch, bike.yaw, bike.roll, 'YXZ');
      const pp = bike.pop, ps = pp >= 1 ? 1 : 1 + Math.sin(pp * PI) * 0.15 - (1 - pp) * (1 - pp) * 0.9;
      bm.scale.setScalar(ps);
      K.fork.quaternion.setFromAxisAngle(G.axis, bike.steer);
      K.fWheel.quaternion.setFromAxisAngle(_x.set(1, 0, 0), bike.wheel);
      K.rWheel.quaternion.setFromAxisAngle(_x, bike.wheel);
      K.crank.quaternion.setFromAxisAngle(_x, bike.crank);
      K.pedalL.quaternion.setFromAxisAngle(_x, -bike.crank); K.pedalR.quaternion.copy(K.pedalL.quaternion);
      K.kick.quaternion.identity().slerp(K.kickUp, 1 - bike.kick);

      // ----- rider
      const vel = s.vel, sp = mode === 'foot' ? Math.hypot(vel.x, vel.z) : 0, F = s.fx ?? {}, fm = mode === 'foot' ? F.mode ?? (s.air ? 'air' : 'ground') : 'bike';
      const fx = Math.sin(s.facing), fz = Math.cos(s.facing);
      // a cut (spawn, teleport): nothing may swing or lurch across it
      const cut = fresh || Math.hypot(pos.x - lastPos.x, pos.y - lastPos.y, pos.z - lastPos.z) > Math.max(3, (sp + Math.abs(bike.v) + Math.abs(s.vy ?? 0)) * dt * 4);
      if (cut) { Lg.live = false; lastVel.copy(vel); leanF = leanFV = sq = sqV = 0; rideBob = rideBobV = 0; lastBikeY = bike.y; lastBikeVy = 0; }
      fresh = false; lastPos.copy(pos);
      // the step clock: cadence from speed (so stride matches the ground covered); the wall run keeps its sprint
      gaitOf(fm === 'wall' ? Math.max(sp, 9) : sp, Lg.G);
      Lg.ph = (Lg.ph + dt / Lg.G.T * (fm === 'wall' ? 1.5 : smooth(0.1, 0.5, sp))) % 1;
      phase = Lg.ph * 2 * PI;
      if (fm !== modeWas) { // a spring of squash and stretch on take-off and landing
        if (fm === 'air' && modeWas === 'ground' && (s.vy ?? 0) > 2) sqV += 1.5;
        if (fm === 'ground' && (modeWas === 'air' || modeWas === 'glide')) sqV -= 1.2 + 2.2 * (F.land ?? 0);
        modeWas = fm; modeT = 0;
      }
      modeT += dt;
      // leaning into acceleration (forward when setting off, back when stopping, with a little overshoot), and
      // the squash spring; both in fixed sub-steps so they behave the same at any frame rate
      if (dt > 0) acc.set((vel.x - lastVel.x) / dt, 0, (vel.z - lastVel.z) / dt); lastVel.copy(vel);
      const accF = fm === 'ground' ? clamp((acc.x * fx + acc.z * fz) * 0.008, -0.13, 0.15) : 0;
      for (let n = Math.min(6, Math.ceil(dt * 90)), h = dt / Math.max(n, 1), i = 0; i < n; i++) {
        leanFV += ((accF - leanF) * 70 - leanFV * 9) * h; leanF += leanFV * h;
        sqV += (-sq * 300 - sqV * 14) * h; sq += sqV * h;
      }
      leanF = clamp(leanF, -0.3, 0.3); sq = clamp(sq, -0.13, 0.1);
      B.root.scale.set(1 - sq * 0.5, 1 + sq, 1 - sq * 0.5);

      // root: yaw + lean, then (on foot) a tilt toward the web, a roll off the wall, a flip, all about a pivot in the body
      let pivotH = 1.0;
      if (mode === 'foot') {
        _tq.identity(); // world-space tilt: hang off the web (the body lines up with the rope)
        if ((fm === 'swing' || fm === 'zip') && F.hook) { tmp.set(F.hook.x - pos.x, F.hook.y - pos.y - 1.45, F.hook.z - pos.z).normalize(); _tq.setFromUnitVectors(_y.set(0, 1, 0), tmp2.set(0, 1, 0).lerp(tmp, fm === 'zip' ? 0.15 : 0.7).normalize()); pivotH = fm === 'zip' ? 1.1 : 1.45; }
        else if (fm === 'launch') { // diving along the flight, coming upright to land
          tmp.set(vel.x, s.vy ?? 0, vel.z).normalize(); _tq.setFromUnitVectors(_y.set(0, 1, 0), tmp2.set(0, 1, 0).lerp(tmp, 0.6 * (1 - smooth(0.7, 1, F.launch ?? 0))).normalize());
        }
        tiltQ.slerp(_tq, 1 - Math.exp(-(fm === 'launch' ? 16 : 10) * dt));
        // body-local: roll the feet onto the wall, pitch into the glide
        const roll = fm === 'wall' && !F.vert ? (F.wallSide ?? 0) * 0.62 : 0, pitch = fm === 'glide' ? 0.14 : fm === 'wall' && F.vert ? -0.12 : 0;
        localQ.slerp(_qa.setFromEuler(_E.set(pitch, 0, roll)), 1 - Math.exp(-12 * dt));
        // somersaults: the double-jump flip, and the landing roll (forward, about the tucked body's middle, low down)
        const rollA = fm === 'roll' ? 2 * PI * smooth(0.1, 0.8, F.roll ?? 0) : 0;
        if (fm === 'roll') pivotH = 0.45;
        flipQ.setFromAxisAngle(_x.set(1, 0, 0), F.flip > 0 ? 2 * PI * smooth(0, 1, F.flip) : rollA);
        riderQ.setFromEuler(_E.set(leanF, s.facing, s.lean * 0.6, 'YXZ')).premultiply(tiltQ).multiply(localQ).multiply(flipQ);
        riderPos.set(0, pivotH, 0).applyQuaternion(riderQ).negate().add(pos); riderPos.y += pivotH;
        if (fm === 'hang' || fm === 'climb') riderPos.addScaledVector(_off.set(fx, 0, fz), 0.2 * (fm === 'hang' ? 1 : 1 - smooth(0.5, 1, F.climb))); // chest to the wall
        _qh.copy(riderQ).invert();
      }

      // bike points in rider-root space for the stand / ride poses
      const grip = (sx, o) => { // grip (steered) in bike-local
        o.set(G.gripX * sx, G.barY, G.barZ).sub(G.HB).applyAxisAngle(G.axis, bike.steer).add(G.HB); return o;
      };
      if (mode !== 'foot' || standW > 0) {
        poseStand(stand, grip(1, _gA).sub(STAND).add(_off.set(-0.02, 0.02, -0.05)), _gB.set(0, G.S.y + 0.03, G.S.z - 0.02).sub(STAND));
      }
      if (mode !== 'foot') {
        poseLoco(loco, phase, 0, t);
        // through the legs and arms: the rider's weight lags the bike over bumps and kerbs
        const by = (bike.y - lastBikeY) / Math.max(dt, 1e-3), ba = clamp((by - lastBikeVy) / Math.max(dt, 1e-3), -60, 60); lastBikeY = bike.y; lastBikeVy = by;
        for (let n = Math.min(6, Math.ceil(dt * 90)), h = dt / Math.max(n, 1), i = 0; i < n; i++) { rideBobV += (-ba * 0.5 - rideBob * 220 - rideBobV * 16) * h; rideBob += rideBobV * h; }
        rideBob = clamp(rideBob, -0.06, 0.05);
        const ca = Math.cos(bike.crank), sa = Math.sin(bike.crank), BBp = G.BB;
        // pedal axle (bike-local), then ankle = a little above and behind the ball of the foot
        _pL.set(0.12, BBp.y + 0.17 * ca, BBp.z + 0.17 * sa).add(_off.set(0, 0.07, -0.06)).sub(RIDE);
        _pR.set(-0.12, BBp.y - 0.17 * ca, BBp.z - 0.17 * sa).add(_off.set(0, 0.07, -0.06)).sub(RIDE);
        poseRide(ride, grip(1, _gA).sub(RIDE).add(_off.set(-0.015, 0.02, -0.05)), grip(-1, _gB).sub(RIDE).add(_off.set(0.015, 0.02, -0.05)), _pL, _pR, bike, rideBob, t);
      }

      let bump = 0;
      if (mode === 'foot') {
        // the pose for what the body is doing, then eased toward (fast, so cycles keep their snap; slower right after a change)
        const ropeL = F.hook ? tmp.set(F.hook.x - pos.x, F.hook.y - pos.y - 1.45, F.hook.z - pos.z).applyQuaternion(_qh).normalize() : null;
        poseFoot(target, { fm, F, ph: phase, sp, t, vy: s.vy ?? 0, rope: ropeL, ledge: (F.ledgeY ?? 0) - pos.y, since: modeT, G: Lg.G });
        standW = Math.max(0, standW - dt / 0.3);
        if (standW > 0) blendPose(target, target, stand, smooth(0, 1, standW));
        const rate = F.flip > 0 || fm === 'zip' || fm === 'launch' || fm === 'roll' ? 30 : modeT < 0.25 ? 11 : 24; // the web-zip snaps
        blendPose(out, out, target, cut ? 1 : 1 - Math.exp(-rate * dt));
      } else if (m < 0.45) {
        blendPose(out, loco, stand, smooth(0, 1, m / 0.45));
      } else {
        const u = (m - 0.45) / 0.55;
        blendPose(out, stand, ride, smooth(0, 1, u));
        bump = Math.sin(PI * u);
        out.q[10].premultiply(qe(_qa, 1.15 * bump, 0, -0.45 * bump)); // right leg swings over the saddle
        out.q[11].multiply(qe(_qa, 0.9 * bump, 0, 0));
      }
      blendPose(fin, out, out, 0);

      // rider root transform
      if (mode !== 'foot') {
        // frame = bike yaw, plus its pitch/roll once seated; offset from where you stood -> beside -> saddle
        qF.setFromEuler(_E.set(-bike.pitch * onBike, bike.yaw, bike.roll * onBike, 'YXZ'));
        let yawOff = 0;
        if (m < 0.45) { const u = smooth(0, 1, m / 0.45); tmp2.lerpVectors(startOff, STAND, u); yawOff = startYaw * (1 - u); }
        else { const u = smooth(0, 1, (m - 0.45) / 0.55); tmp2.lerpVectors(STAND, RIDE, u); tmp2.y += 0.1 * bump; }
        riderPos.copy(tmp2).applyQuaternion(qF).add(_off.set(bike.x, bike.y, bike.z));
        riderQ.copy(qF).multiply(qY.setFromAxisAngle(_y.set(0, 1, 0), yawOff));
        tiltQ.identity(); localQ.identity();
      }

      // ----- on the ground the legs are solved onto planted feet (standing, walking, running, crouching, landing)
      const planted = mode === 'foot' && fm === 'ground';
      if (planted) {
        legC.px = pos.x; legC.py = pos.y; legC.pz = pos.z; legC.facing = s.facing; legC.vx = vel.x; legC.vz = vel.z; legC.sp = sp;
        solveLegs(Lg, dt, legC, fin);
      } else { Lg.live = false; Lg.w = 0; }

      // ----- where the head looks: standing, toward what the camera looks at (or at the camera, when it comes round
      // to the front), with a glance aside now and then; moving, into the turn. Then the idle fidgets.
      const calm = planted && sp < 0.3 && !(F.charge > 0) && standW <= 0;
      idleT = calm ? idleT + dt : 0;
      let ly = 0, lp = 0;
      if (planted && s.look !== undefined) {
        if (calm) {
          let rel = wrapPi(s.look - s.facing); if (Math.abs(rel) > 2.1) rel = wrapPi(rel + PI); // the camera is in front: meet it
          glanceT -= dt; if (glanceT < 0) { fidSeed = (fidSeed * 9301 + 49297) % 233280; const r = fidSeed / 233280; glance = glance ? 0 : (r - 0.5) * 1.5; glanceT = glance ? 1.2 + r * 1.6 : 3 + r * 5; }
          ly = clamp(rel * 0.8 + glance, -1.15, 1.15); lp = clamp(-(s.lookPitch ?? 0) * 0.35, -0.3, 0.25);
        } else if (sp > 0.5) ly = clamp(wrapPi(Math.atan2(vel.x, vel.z) - s.facing) * 0.7, -0.6, 0.6);
      }
      lookY = damp(lookY, ly, calm ? 3.2 : 7, dt); lookP = damp(lookP, lp, 3.2, dt);
      if (Math.abs(lookY) + Math.abs(lookP) > 1e-3) {
        fin.q[CHS].multiply(qe(_qa, 0, lookY * 0.18, 0)); fin.q[NECK].multiply(qe(_qa, lookP * 0.4, lookY * 0.3, 0)); fin.q[HEAD].multiply(qe(_qa, lookP * 0.6, lookY * 0.52, 0));
      }
      if (calm && fidget < 0 && idleT > fidNext) { fidSeed = (fidSeed * 9301 + 49297) % 233280; fidget = fidSeed % 3; fidT = 0; }
      if (fidget >= 0) {
        const D = [1.9, 2.6, 2.8][fidget]; fidT += dt * (calm ? 1 : 4);
        const u = fidT / D, e = smooth(0, 0.28, u) * smooth(1, 0.72, u);
        if (u >= 1) { fidget = -1; fidNext = idleT + 6 + (fidSeed % 80) / 10; }
        else poseFidget(fin, fidArm, fidget, e, u, t);
      }

      applyPose(B, bones, fin);
      setLid(B.lid, blink(dt));
      // glider: pops open with a little overshoot, folds away fast
      gl = damp(gl, fm === 'glide' ? 1 : 0, fm === 'glide' ? 9 : 16, dt); glV = fm === 'glide' ? glV + dt : 0;
      B.glider.scale.setScalar(Math.max(1e-4, gl * (1 + 0.12 * Math.sin(Math.min(glV, 0.6) * 10) * Math.exp(-glV * 5))));

      st.mesh.position.copy(riderPos); st.mesh.quaternion.copy(riderQ);
      st.mesh.updateMatrixWorld(true);
      stepSprings(springs, dt, cut);

      // contact shadows: under each foot while it is near the ground, and a faint wide one under the body
      {
        const day = 0.45 + 0.55 * Math.min(1, U.uShadowOn.value), gyB = ground(pos.x, pos.z, pos.y + 0.25), hB = Math.max(0, pos.y - gyB);
        const kB = mode === 'foot' ? 1 / (1 + hB * 1.2) : 0;
        blob.quad(0, pos.x, gyB + 0.03, pos.z, s.facing, 0.42 + hB * 0.15, 0.36 + hB * 0.15, 0.3 * day * kB * (1 - smooth(1.5, 6, hB)));
        for (let k = 0; k < 2; k++) {
          const fb = k ? B.footR : B.footL, e = fb.matrixWorld.elements, x = e[12] + e[8] * 0.05, z = e[14] + e[10] * 0.05, y = e[13];
          const gyF = ground(x, z, pos.y + 0.25), h = Math.max(0, y - FOOT_H - gyF);
          blob.quad(1 + k, x, gyF + 0.035, z, Math.atan2(e[8], e[10]), 0.15, 0.25, mode === 'foot' ? 0.62 * day * (1 - smooth(0.02, 0.3, h)) : 0);
        }
        blob.done();
      }

      // hint
      const near = mode === 'foot' && dist() <= 2.0;
      const key = a => window.triton.settings?.label(a) ?? '';
      setHint(mode === 'ride' ? (Math.abs(bike.v) < 0.5 ? `<b>${key('ride')}</b> &nbsp;get off` : '') : near ? `<b>${key('ride')}</b> &nbsp;ride` : mode === 'foot' && dist() > 25 ? `<b>${key('bike')}</b> &nbsp;call your bike` : '');
    },
    // the character's chest, for the foliage camera fade
    chest(out) { return out.copy(B.hips.position).add(_off.set(0, 0.32, 0.04)).applyQuaternion(riderQ).add(riderPos); },
    // the palm of a hand in world space (side > 0: right), for the web's end
    hand(out, side = 1) { return (side > 0 ? B.handR : B.handL).localToWorld(out.set(0, -0.06, 0.01)); },
    get hit() { return hit; },
  };
  st.mesh.userData.avatar = api;
  api.hood(hood);
  return api;
}
const _gA = v(), _gB = v(), _pL = v(), _pR = v(), _off = v(), _qa = new Q(), _qh = new Q(), _qt = new Q(), _j = v(), _tq = new Q(), _wf = new Q();
const POLE_KNEE = v(0, 0, 1), POLE_EL_L = v(0.55, -0.35, -0.75).normalize(), POLE_EL_R = v(-0.55, -0.35, -0.75).normalize();
const POLE_HANG_L = v(0.8, -0.2, -0.4).normalize(), POLE_HANG_R = v(-0.8, -0.2, -0.4).normalize(), _sh = v(), _tg = v(), _tg2 = v();

// ---------------------------------------------------------------- on-foot poses
// Indices into POSE_BONES. Bones hang along local -Y and face +Z; +X rotation swings a limb back (or bends a knee),
// +Z raises the left arm outward (-Z the right one).
const HIPS = 0, SPN = 1, HEAD = 2, UA = 3, FA = 4, TH = 7, SH = 8, FT = 9, CHS = 13, NECK = 14, HAND = 15;
const ua = k => UA + k * 2, fa = k => FA + k * 2, th = k => TH + k * 3, sh = k => SH + k * 3, ft = k => FT + k * 3, hand = k => HAND + k;
const HANG_Y = 1.9; // feet below the ledge while hanging (kit.js HANG)

// Walk / jog / run / sprint by speed. ph is the step clock in radians: the left foot strikes at 0, the right at PI.
// The body's part of the gait: the hips ride up over each planted leg in a walk and sink into it in a run, sway
// toward it and turn with the swinging leg; the shoulders turn the other way and the arms swing against the legs
// with the elbows a beat behind; the head stays level and looks ahead. Idle: breathing, the weight drifting from
// one leg to the other. The leg angles written here are only the fallback (wall run, far-off players' first frame):
// on the ground solveLegs replaces them with planted feet.
const _G = {};
function poseLoco(P, ph, sp, t, G = null) {
  if (!G) G = gaitOf(sp, _G);
  const { r, sx, mv, beta } = G, idle = 1 - mv;
  const c1 = Math.cos(ph), mid = ph - PI * beta, bob = Math.cos(2 * mid), sway = Math.cos(mid); // mid: 0 when the left leg is under the body
  const br = Math.sin(t * 1.7), wsh = Math.sin(t * 0.31 + 1.3 * Math.sin(t * 0.113));              // breath; idle weight shift
  const lean = mv * 0.03 + 0.11 * r + 0.14 * sx;
  P.hp.set(mv * sway * lerp(0.02, 0.006, r) + idle * wsh * 0.03,
    HIPS_Y - mv * (0.008 + 0.06 * r + 0.03 * sx) + mv * lerp(0.012, -0.04, r) * bob - idle * 0.004 * Math.abs(wsh) + br * 0.002 * idle, mv * 0.01);
  const pyaw = -mv * lerp(0.1, 0.17, r) * c1, proll = mv * lerp(0.05, 0.03, r) * sway + idle * wsh * 0.045;
  qe(P.q[HIPS], lean * 0.35, pyaw, proll);
  qe(P.q[SPN], lean * 0.4, -pyaw * 0.9, -proll * 0.6);
  qe(P.q[CHS], lean * 0.25 + br * 0.018 * idle, -pyaw, -proll * 0.4);
  qe(P.q[NECK], -lean * 0.4, pyaw * 0.5, 0);
  qe(P.q[HEAD], -lean * 0.5 - br * 0.01 * idle + 0.03 * mv * bob, pyaw * 0.4, 0);
  const Aa = mv * (0.34 + 0.42 * r + 0.3 * sx), pho = ph + PI / 2 + 0.3, s = Math.sin(pho), c = Math.cos(pho);
  const A = mv * (0.36 + 0.34 * r + 0.22 * sx);
  for (let k = 0; k < 2; k++) {
    const sg = k ? -1 : 1, ck = k ? -c1 : c1, fw = (k ? 1 : -1) * Math.cos(ph - 0.5); // fw: this arm is forward (lagged: the elbow follows)
    qe(P.q[ua(k)], ck * Aa + 0.08 * r - 0.03 * idle, -sg * 0.2 * r, sg * (0.1 + 0.05 * r + 0.012 * br * idle));
    qe(P.q[fa(k)], -(lerp(0.18, 1.25, r) + 0.1 * sx + mv * 0.3 * (0.5 + 0.5 * fw) + 0.06 * idle), 0, 0);
    qe(P.q[hand(k)], 0.08 + 0.15 * r, 0, sg * 0.05);
    P.x[2 + k] = lerp(0.32, 0.9, r);
    const ps = k ? -s : s, pc = k ? -c : c;
    const rest = idle * (k ? 0.12 : 0), thA = -ps * A - 0.08 * r, kn = mv * (0.06 + 0.2 * r + (0.5 + 1.1 * r + 0.45 * sx) * Math.max(0, pc));
    qe(P.q[th(k)], thA - lean * 0.35 - rest * 0.4, 0, sg * (0.03 + idle * 0.025));
    qe(P.q[sh(k)], kn + rest, 0, 0);
    qe(P.q[ft(k)], -(thA + kn) * 0.8 + mv * 0.3 * Math.max(0, -pc) * (1 - Math.max(0, pc)) + rest * 0.3 + lean * 0.3, 0, 0);
    P.x[k] = 0;
  }
  return P;
}

// Idle fidgets, laid over the standing pose by e (0..1): 0 hitching the pack strap with a shrug, 1 a look at the
// wrist, 2 rolling the neck and shoulders loose.
function poseFidget(P, A, kind, e, u, t) {
  blendPose(A, P, P, 0);
  if (kind === 0) {
    armIK(A, 1, _tg.set(-0.12, 1.33 + 0.02 * Math.sin(u * 22), 0.16), POLE_EL_R);
    P.q[ua(1)].slerp(A.q[ua(1)], e); P.q[fa(1)].slerp(A.q[fa(1)], e); P.x[3] = lerp(P.x[3], 0.9, e);
    P.q[CHS].multiply(qe(_qa, -0.05 * e, 0.06 * e, 0.04 * e)); P.q[ua(0)].multiply(qe(_qa, 0, 0, 0.1 * e * Math.sin(u * PI)));
  } else if (kind === 1) {
    armIK(A, 0, _tg.set(0.05, 1.2, 0.27), POLE_EL_L);
    P.q[ua(0)].slerp(A.q[ua(0)], e); P.q[fa(0)].slerp(A.q[fa(0)], e); P.q[hand(0)].multiply(qe(_qa, 0, -0.9 * e, 0)); P.x[2] = lerp(P.x[2], 0.7, e);
    P.q[NECK].multiply(qe(_qa, 0.22 * e, 0.12 * e, 0)); P.q[HEAD].multiply(qe(_qa, 0.3 * e, 0.16 * e, 0));
  } else {
    const w = Math.sin(u * 2 * PI);
    P.q[NECK].multiply(qe(_qa, -0.12 * e, 0, 0.26 * e * w)); P.q[HEAD].multiply(qe(_qa, -0.06 * e, 0, 0.14 * e * w));
    P.q[CHS].multiply(qe(_qa, -0.09 * e, 0, 0));
    for (let k = 0; k < 2; k++) { const sg = k ? -1 : 1; P.q[ua(k)].multiply(qe(_qa, 0.3 * e, 0, sg * 0.14 * e)); P.q[fa(k)].multiply(qe(_qa, -0.2 * e, 0, 0)); }
  }
}

// Crouch c (0..1): hips drop, knees out, chest over the knees; arms swung back like a standing long jump.
function poseCrouch(P, c, t, armsBack = 1) {
  const sh_ = smooth(0.85, 1, c) * 0.02 * Math.sin(t * 47); // full charge: trembling with stored power
  P.hp.set(sh_, HIPS_Y - 0.36 * c, -0.05 * c); hands(P, 0.3 + 0.5 * c);
  qe(P.q[HIPS], 0.5 * c, 0, 0); qe(P.q[SPN], 0.25 * c, 0, 0); qe(P.q[CHS], 0.12 * c, 0, sh_ * 2); qe(P.q[NECK], -0.3 * c, 0, 0); qe(P.q[HEAD], -0.5 * c, 0, 0);
  for (let k = 0; k < 2; k++) {
    const sg = k ? -1 : 1;
    qe(P.q[ua(k)], armsBack * (0.95 * c) - (1 - armsBack) * 0.7 * c, 0, sg * (0.18 * c));
    qe(P.q[fa(k)], -0.25 - 0.3 * (1 - armsBack) * c, 0, 0);
    qe(P.q[hand(k)], 0.3 * c, 0, 0);
    qe(P.q[th(k)], -1.35 * c, 0, sg * 0.14 * c);
    qe(P.q[sh(k)], 2.1 * c, 0, 0);
    qe(P.q[ft(k)], -0.25 * c, 0, -sg * 0.1 * c);
  }
  return P;
}

// Airborne. Leaving the ground: the push, legs driven straight and toes pointed, arms thrown up (the stretch). Then
// a running-jump split on the way up, arms out for balance over the top with the knees gathered, legs reaching for
// the ground on the way down, windmilling on a long drop.
function poseAir(P, vy, t, since = 1) {
  const up = smooth(-1.5, 4, vy), fall = smooth(-5, -15, vy), fl = Math.sin(t * 9) * 0.35 * fall;
  const push = (1 - smooth(0.03, 0.2, since)) * smooth(2, 5, vy), apex = 1 - smooth(0, 3.2, Math.abs(vy)), reach = smooth(-1.5, -6, vy) * (1 - fall);
  P.hp.set(0, HIPS_Y, 0); hands(P, 0.25 + 0.3 * up);
  qe(P.q[HIPS], 0.06 - 0.1 * fall - 0.1 * push + 0.08 * apex, 0, 0); qe(P.q[SPN], 0.1 * up - 0.08 * push, 0, 0); qe(P.q[CHS], 0.06 * up - 0.08 * fall - 0.1 * push, 0, 0);
  qe(P.q[NECK], -0.05, 0, 0); qe(P.q[HEAD], -0.12 * up + 0.25 * fall + 0.14 * reach, 0, 0);
  for (let k = 0; k < 2; k++) {
    const sg = k ? -1 : 1;
    qe(P.q[ua(k)], (k ? -1.35 : 0.55) * up * (1 - 0.5 * apex) + (1 - up) * (-0.4 + sg * fl) - 0.35 * apex, 0, sg * (0.25 + 0.75 * (1 - up) + 0.35 * fall + 0.45 * apex));
    qe(P.q[fa(k)], -0.45 - 0.5 * up * (k ? 1 : 0.4), 0, 0);
    qe(P.q[hand(k)], 0.1, 0, 0);
    qe(P.q[th(k)], up * (k ? 0.4 : -1.2) + (1 - up) * (k ? -0.15 : -0.5) - 0.1 * fall * sg * Math.sin(t * 7) - 0.35 * apex + 0.2 * reach, 0, sg * 0.06);
    qe(P.q[sh(k)], up * (k ? 0.7 : 1.5) + (1 - up) * (k ? 0.25 : 0.55) + 0.5 * apex - 0.3 * reach, 0, 0);
    qe(P.q[ft(k)], 0.15 + 0.2 * up - 0.3 * reach, 0, 0);
  }
  if (push > 0.01) { // the stretch: one long line from the toes to the fingertips
    for (let k = 0; k < 2; k++) {
      const sg = k ? -1 : 1;
      P.q[th(k)].slerp(qe(_qa, 0.22 + (k ? 0.12 : 0), 0, sg * 0.03), push); P.q[sh(k)].slerp(qe(_qa, 0.1, 0, 0), push); P.q[ft(k)].slerp(qe(_qa, 0.75, 0, 0), push);
      P.q[ua(k)].slerp(qe(_qa, -2.3 + (k ? 0.5 : 0), 0, sg * 0.3), push * 0.8); P.q[fa(k)].slerp(qe(_qa, -0.35, 0, 0), push * 0.8);
    }
  }
  return P;
}

// Double jump: tucked into a ball (the root does the somersault).
function poseTuck(P) {
  P.hp.set(0, HIPS_Y + 0.05, 0); hands(P, 0.8);
  qe(P.q[HIPS], 0.45, 0, 0); qe(P.q[SPN], 0.35, 0, 0); qe(P.q[CHS], 0.25, 0, 0); qe(P.q[NECK], 0.15, 0, 0); qe(P.q[HEAD], 0.2, 0, 0);
  for (let k = 0; k < 2; k++) {
    const sg = k ? -1 : 1;
    qe(P.q[ua(k)], -0.75, 0, sg * 0.3); qe(P.q[fa(k)], -1.7, 0, 0); qe(P.q[hand(k)], 0.4, 0, 0);
    qe(P.q[th(k)], -2.0, 0, sg * 0.12); qe(P.q[sh(k)], 2.3, 0, 0); qe(P.q[ft(k)], 0.3, 0, 0);
  }
  return P;
}

// Landing roll (u 0..1): absorb the hit in a deep crouch, tuck into a ball for the somersault (the root turns it,
// about a pivot low in the body, so the ball is what touches the ground), then unfold and stand up out of it.
function poseRoll(P, u, t) {
  const tuck = Math.sin(PI * clamp((u - 0.05) / 0.8, 0, 1)), rise = smooth(0.75, 1, u);
  poseCrouch(P, (1 - rise) * (1 - 0.4 * tuck), t, 0);
  blendPose(P, P, poseTuck(_tuck), tuck);
  P.hp.y -= 0.42 * tuck; // the ball sits low: the roll's pivot is the middle of it
  return P;
}

// Charge-jump launch: the superhero take-off, right fist punched at the sky, left arm along the body, legs together.
function poseSuper(P) {
  P.hp.set(0, HIPS_Y, 0); hands(P, 0.6, 1);
  qe(P.q[HIPS], -0.05, 0, 0); qe(P.q[SPN], -0.08, 0, 0); qe(P.q[CHS], -0.1, 0.15, 0); qe(P.q[NECK], -0.15, 0, 0); qe(P.q[HEAD], -0.3, 0, 0);
  qe(P.q[ua(1)], -3.0, 0, -0.15); qe(P.q[fa(1)], -0.05, 0, 0); qe(P.q[hand(1)], 0.5, 0, 0);
  qe(P.q[ua(0)], 0.25, 0, 0.12); qe(P.q[fa(0)], -0.2, 0, 0); qe(P.q[hand(0)], 0.3, 0, 0);
  for (let k = 0; k < 2; k++) { const sg = k ? -1 : 1; qe(P.q[th(k)], 0.12 + (k ? 0.08 : 0), 0, -sg * 0.02); qe(P.q[sh(k)], 0.12 + (k ? 0.35 : 0), 0, 0); qe(P.q[ft(k)], 0.55, 0, 0); }
  return P;
}

// Swinging: the web hand reaches straight up the rope (IK), the other arm out behind for balance; legs trail on
// the drop, tuck up through the bottom of the arc and as you climb out of it.
function poseSwing(P, rope, k, vy, t) {
  const u = clamp(vy / 9, -1, 1), climb = Math.max(0, u), drop = Math.max(0, -u);
  P.hp.set(0, HIPS_Y, 0); hands(P, 0.2); P.x[2 + k] = 1;
  qe(P.q[HIPS], -0.15 + 0.45 * climb, 0, 0); qe(P.q[SPN], -0.05 + 0.15 * climb, 0, 0); qe(P.q[CHS], -0.12, k ? 0.2 : -0.2, 0);
  qe(P.q[NECK], -0.1, 0, 0); qe(P.q[HEAD], -0.25 - 0.15 * drop, 0, 0);
  const o = 1 - k, so = o ? -1 : 1; // the free arm
  qe(P.q[ua(o)], 0.7 + 0.2 * Math.sin(t * 3), 0, -so * 1.15); qe(P.q[fa(o)], -0.6, 0, 0); qe(P.q[hand(o)], 0.2, 0, 0);
  for (let j = 0; j < 2; j++) {
    const sg = j ? -1 : 1, lead = j === k ? 1 : 0;
    qe(P.q[th(j)], 0.25 * drop - (0.55 + 0.35 * lead) * climb - 0.25, 0, sg * (0.08 + 0.1 * drop));
    qe(P.q[sh(j)], 0.35 + (1.1 + 0.4 * lead) * climb + 0.25 * drop, 0, 0);
    qe(P.q[ft(j)], 0.45, 0, 0);
  }
  shoulderOf(P, k, _sh); armIK(P, k, _tg.copy(_sh).addScaledVector(rope, 0.6), k ? POLE_EL_R : POLE_EL_L);
  qe(P.q[hand(k)], -0.2, 0, 0);
  return P;
}

// Web-zip, part 1: both arms shot straight out along the web while it flies, knees up, braced for the yank.
function poseZipShoot(P, rope, t) {
  P.hp.set(0, HIPS_Y, 0); hands(P, 0.9);
  qe(P.q[HIPS], 0.05, 0, 0); qe(P.q[SPN], -0.05, 0, 0); qe(P.q[CHS], -0.12, 0, 0); qe(P.q[NECK], -0.1, 0, 0); qe(P.q[HEAD], -0.2, 0, 0);
  for (let j = 0; j < 2; j++) {
    const sg = j ? -1 : 1;
    qe(P.q[th(j)], -0.55 - 0.15 * j, 0, sg * 0.1); qe(P.q[sh(j)], 0.9 + 0.2 * j, 0, 0); qe(P.q[ft(j)], 0.3, 0, 0);
    qe(P.q[hand(j)], 0.1, 0, 0);
    shoulderOf(P, j, _sh); armIK(P, j, (j ? _tg2 : _tg).copy(_sh).addScaledVector(rope, 0.7).add(_off.set(sg * 0.03, 0, 0)), j ? POLE_EL_R : POLE_EL_L);
  }
  return P;
}

// Web-zip, part 2 (the launch): a sharp yank of both arms down and back, then flying at the point in the dynamic
// leap after the reference sheet: one knee tucked high, the other leg trailing long, arms flung wide, chest open;
// the legs come through to land at the end. k: 0 launched .. 1 at the point. w: the web hand's side leads.
function poseLaunch(P, k, w, t) {
  const yank = 1 - smooth(0.0, 0.22, k), land = smooth(0.78, 1, k), fly = 1 - yank;
  P.hp.set(0, HIPS_Y, 0); hands(P, 0.9 * yank + 0.1);
  qe(P.q[HIPS], 0.15 * fly - 0.2 * land, (w ? 0.15 : -0.15) * fly, 0); qe(P.q[SPN], 0.25 * yank - 0.1 * fly, 0, 0);
  qe(P.q[CHS], 0.2 * yank - 0.18 * fly, (w ? -0.25 : 0.25) * fly, 0); qe(P.q[NECK], -0.1, 0, 0); qe(P.q[HEAD], -0.3 * fly, 0, 0);
  for (let j = 0; j < 2; j++) {
    const sg = j ? -1 : 1, lead = j === w ? 1 : 0, flap = Math.sin(t * 7 + j) * 0.06 * fly;
    // arms: yanked down and back to the hips, then flung wide (elbows soft, hands open)
    qe(P.q[ua(j)], 0.95 * yank + (-0.35 - 0.25 * lead + flap) * fly, 0, sg * (0.25 * yank + (1.25 + 0.2 * lead) * fly));
    qe(P.q[fa(j)], -0.1 * yank - (0.45 + 0.35 * (1 - lead)) * fly, 0, 0);
    qe(P.q[hand(j)], 0.4 * yank - 0.15 * fly, 0, -sg * 0.2 * fly);
    // legs: the lead knee tucked high, the other leg stretched out behind; both come forward to land
    const thL = lead ? -1.35 : 0.4, knL = lead ? 1.8 : 0.45;
    qe(P.q[th(j)], (thL * (1 - land) - 0.85 * land) * fly - 0.6 * yank, 0, sg * (0.18 * fly));
    qe(P.q[sh(j)], (knL * (1 - land) + 1.1 * land) * fly + 0.9 * yank, 0, 0);
    qe(P.q[ft(j)], 0.45 * (1 - land), 0, 0);
  }
  return P;
}

// Gliding: both hands on the bar overhead, legs together and swaying under you.
function poseGlide(P, t) {
  const sw = Math.sin(t * 2.2) * 0.12;
  P.hp.set(0, HIPS_Y, 0); hands(P, 1.1);
  qe(P.q[HIPS], 0.05, 0, sw * 0.2); qe(P.q[SPN], 0.02, 0, 0); qe(P.q[CHS], -0.06, 0, 0); qe(P.q[NECK], 0, 0, 0); qe(P.q[HEAD], 0.05, 0, 0);
  for (let k = 0; k < 2; k++) { const sg = k ? -1 : 1; qe(P.q[th(k)], -0.3 + sw * sg, 0, -sg * 0.02); qe(P.q[sh(k)], 0.4 - sw * sg * 0.5, 0, 0); qe(P.q[ft(k)], 0.45, 0, 0); qe(P.q[hand(k)], 0.0, 0, 0); }
  armIK(P, 0, _tg.set(0.24, 1.96, 0.1), POLE_EL_L); armIK(P, 1, _tg2.set(-0.24, 1.96, 0.1), POLE_EL_R);
  return P;
}

// Hanging off a ledge (both hands on the edge, looking up, legs dangling), shimmying, or climbing up over it.
function poseHang(P, t, ledge, shimmy, climb) {
  const sw = Math.sin(t * 1.7) * 0.08, step = Math.sin(shimmy * 7);
  const lift = climb > 0 ? Math.sin(PI * clamp((climb - 0.15) / 0.75, 0, 1)) : 0, fw = smooth(0.4, 1, climb), done = smooth(0.75, 1, climb);
  P.hp.set(0, HIPS_Y, 0); hands(P, 0.75);
  qe(P.q[HIPS], -0.05 + 0.6 * lift, 0, step * 0.05); qe(P.q[SPN], 0.05 + 0.3 * lift, 0, 0); qe(P.q[CHS], -0.08 + 0.2 * lift, 0, 0);
  qe(P.q[NECK], -0.15 * (1 - lift), 0, 0); qe(P.q[HEAD], -0.35 * (1 - lift) + 0.1 * lift, 0, 0);
  for (let k = 0; k < 2; k++) {
    const sg = k ? -1 : 1;
    // climbing: right knee comes up onto the edge, the left leg pushes off the wall
    qe(P.q[th(k)], -0.12 + sw + step * sg * 0.25 + lift * (k ? -1.6 : 0.25), 0, sg * 0.05);
    qe(P.q[sh(k)], 0.3 + Math.max(0, step * sg) * 0.4 + lift * (k ? 2.1 : 0.5), 0, 0);
    qe(P.q[ft(k)], 0.35, 0, 0);
    qe(P.q[hand(k)], 0.6, 0, 0);
  }
  // hands stay on the edge as the body rises past it (they push down at the end), then let go
  const hy = ledge - 0.04, hz = 0.44 - 0.2 * (1 - smooth(0.5, 1, climb)) - 0.8 * fw; // the edge, seen from the (moving) root
  armIK(P, 0, _tg.set(0.22 + step * 0.05, hy, hz), POLE_HANG_L); armIK(P, 1, _tg2.set(-0.22 + step * 0.05, hy, hz), POLE_HANG_R);
  if (done > 0) blendPose(P, P, poseLoco(_rest, 0, 0, t), done);
  return P;
}
const _rest = newPose(), _tuck = newPose(), _super = newPose(), _crouch = newPose();

// Everything on foot: picks and mixes the poses above for the mover's state (kit.js fx).
function poseFoot(P, { fm, F, ph, sp, t, vy, rope, ledge, since, G }) {
  if (fm === 'swing' && rope) return poseSwing(P, rope, F.hand > 0 ? 1 : 0, vy, t);
  if (fm === 'zip' && rope) return poseZipShoot(P, rope, t);
  if (fm === 'launch') return poseLaunch(P, F.launch ?? 0, F.hand > 0 ? 1 : 0, t);
  if (fm === 'roll') return poseRoll(P, F.roll ?? 0, t);
  if (fm === 'glide') return poseGlide(P, t);
  if (fm === 'hang') return poseHang(P, t, HANG_Y, F.shimmy ?? 0, 0);
  if (fm === 'climb') return poseHang(P, t, ledge, 0, F.climb ?? 0);
  if (fm === 'wall') {
    if (F.vert) { // running up a wall: knees high, hands clawing upward
      poseLoco(P, ph * 1.15, 9, t);
      for (let k = 0; k < 2; k++) { const s = Math.sin(ph + (k ? PI : 0)); qe(P.q[ua(k)], -2.5 + 0.6 * s, 0, (k ? -1 : 1) * 0.25); qe(P.q[fa(k)], -0.5 - 0.4 * Math.max(0, s), 0, 0);
        P.q[th(k)].premultiply(qe(_qa, -0.45, 0, 0)); }
      qe(P.q[HEAD], -0.45, 0, 0); qe(P.q[NECK], -0.15, 0, 0);
      return P;
    }
    // along a wall: a sprint with the wall-side hand trailing along it
    poseLoco(P, ph, Math.max(sp, 10), t);
    const n = (F.wallSide ?? 1) > 0 ? 0 : 1, sg = n ? -1 : 1;
    qe(P.q[ua(n)], -0.2, 0, sg * 1.35); qe(P.q[fa(n)], -0.25, 0, 0); qe(P.q[hand(n)], -0.4, 0, sg * 0.6); P.x[2 + n] = 0;
    qe(P.q[HEAD], -0.15, (F.wallSide ?? 1) * -0.25, 0);
    return P;
  }
  if (fm === 'air') {
    poseAir(P, vy, t, since);
    if (F.super > 0.25 && vy > -2) blendPose(P, P, poseSuper(_super), smooth(0.25, 0.6, F.super) * smooth(-2, 3, vy));
    if (F.flip > 0) blendPose(P, P, poseTuck(_tuck), Math.sin(PI * clamp(F.flip * 1.25, 0, 1)));
    return P;
  }
  // ground: locomotion, the charge crouch, and a squash on landing (a heavy one after a big fall)
  poseLoco(P, ph, sp, t, G);
  if (F.charge > 0) blendPose(P, P, poseCrouch(_crouch, F.charge, t, 1), smooth(0, 0.25, F.charge));
  if (F.land > 0.02) {
    const L = F.land, hero = L > 0.55;
    poseCrouch(_crouch, Math.min(1, L * (hero ? 1.1 : 0.7)), t, 0);
    if (hero) { qe(_crouch.q[ua(1)], -0.25, 0, -0.35); qe(_crouch.q[fa(1)], -0.1, 0, 0); qe(_crouch.q[th(1)], -0.2, 0, -0.1); qe(_crouch.q[sh(1)], 2.4, 0, 0); qe(_crouch.q[ua(0)], 0.6, 0, 0.7); } // superhero landing: knee and fist down
    blendPose(P, P, _crouch, smooth(0, 0.35, L) * (1 - smooth(0.6, 1, sp / 6)));
  }
  return P;
}

// Standing at the bike's left: left hand on the left grip, right hand on the saddle, turned toward it.
function poseStand(P, gripL, saddle) {
  P.hp.set(0, 0.95, 0); hands(P, 1.0, 0.5);
  qe(P.q[0], 0.04, -0.15, 0); qe(P.q[1], 0.14, -0.32, 0); qe(P.q[2], -0.12, 0.2, 0);
  qe(P.q[CHS], 0, 0, 0); qe(P.q[NECK], 0, 0, 0); qe(P.q[HAND], 0, 0, 0); qe(P.q[HAND + 1], 0, 0, 0);
  for (let k = 0; k < 2; k++) { const sg = k ? -1 : 1; qe(P.q[7 + k * 3], -0.04, 0, sg * 0.04); qe(P.q[8 + k * 3], 0.06, 0, 0); qe(P.q[9 + k * 3], -0.02, 0, 0); }
  armsIK(P, gripL, saddle, POLE_EL_L, POLE_EL_R);
  return P;
}
// Shoulder k (0 left, 1 right) in rider-root space, walking hips -> spine -> chest; leaves the upper arm's parent
// rotation in _qt for ik2.
function shoulderOf(P, k, out) {
  _qt.copy(P.q[HIPS]).multiply(P.q[SPN]);
  out.set(0, SPINE, 0).applyQuaternion(P.q[HIPS]).add(P.hp).add(_j.set(0, CHEST, 0).applyQuaternion(_qt));
  _qt.multiply(P.q[CHS]);
  return out.add(_j.set(k ? -SHOULDER[0] : SHOULDER[0], SHOULDER[1], 0).applyQuaternion(_qt));
}
function armIK(P, k, target, pole) {
  shoulderOf(P, k, _sh);
  ik2(_sh, target, pole, ARM[0], ARM[1], _qt, P.q[ua(k)], P.q[fa(k)], -1);
}
function armsIK(P, tL, tR, poleL, poleR) { armIK(P, 0, tL, poleL); armIK(P, 1, tR, poleR); }

// On the bike: hands closed on the grips, feet on the pedals (IK) with the ankles working through the stroke (heel
// dropped over the top, toes pointed through the bottom). Seated and upright when cruising, sitting taller when
// freewheeling, out of the saddle and rocking the bike when sprinting; the body leans with the bike while the
// head stays level and looks into the turn; the weight rides the bumps a beat behind the frame.
function poseRide(P, gL, gR, pL, pR, bike, bob = 0, t = 0) {
  const sd = bike.stand, rock = sd * 0.12 * Math.sin(bike.crank), co = bike.coast ?? 0, brake = bike.brake ? 1 : 0;
  P.hp.set(-rock * 0.25, 0.95 + 0.13 * sd + bob, 0.1 * sd - 0.02 * brake); hands(P, 1.15);
  const hp = 0.24 + 0.2 * sd - 0.07 * co, tp = 0.17 + 0.18 * sd - 0.06 * co + 0.05 * brake; // upright commuter; sprint drops forward
  qe(P.q[0], hp, 0, rock * 0.5);
  qe(P.q[1], tp, bike.steer * 0.15, -rock * 0.3);
  qe(P.q[CHS], 0, 0, 0); qe(P.q[NECK], 0, 0, 0); qe(P.q[HAND], 0.25, 0, 0); qe(P.q[HAND + 1], 0.25, 0, 0);
  qe(P.q[2], -(hp + tp) + 0.12 - bob * 1.5, bike.steer * 0.35 - bike.roll * 0.5 + co * 0.1 * Math.sin(t * 0.5), -bike.roll * 0.75, 'YXZ'); // head level, eyes through the corner
  const Qh = P.q[0];
  for (let k = 0; k < 2; k++) {
    const j = _j.set(k ? -0.095 : 0.095, -0.05, 0).applyQuaternion(Qh).add(P.hp);
    _tq.copy(Qh);
    ik2(j, k ? pR : pL, POLE_KNEE, LEG[0], LEG[1], _tq, P.q[7 + k * 3], P.q[8 + k * 3], 1, _wl);
    const a = bike.crank + (k ? PI : 0); // this pedal's angle: 0 at the top, forward at PI/2
    _wf.setFromEuler(_E.set(0.1 - 0.2 * Math.cos(a) + 0.1 * Math.sin(a) + 0.12 * sd, 0, 0)); // ankling
    P.q[9 + k * 3].copy(_wl).invert().multiply(_wf);
  }
  armsIK(P, gL, gR, POLE_EL_L, POLE_EL_R);
  return P;
}
