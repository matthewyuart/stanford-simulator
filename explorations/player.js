// Player avatar for the Stanford map: a student in a cardinal hoodie, and the bike they ride.
// Both are one SkinnedMesh each (rigid skinning: every part follows a single pivot bone), sharing one small
// ShaderMaterial that does the project's two-tone sun/shade + shadow + fog, so the pair costs 2 draw calls
// (+2 in the shadow pass). Bones are the pivots (hips, torso, head, arms, legs; fork, wheels, crank, pedals,
// kickstand), posed procedurally every frame.
//
// NOTE: kit.js imports this module and this module imports kit.js (a cycle), so nothing from kit may be
// touched at module top level; only inside functions.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { U, SHADOW, FOG, rng } from './kit.js';

const V3 = THREE.Vector3, Q = THREE.Quaternion, PI = Math.PI;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
const dampAngle = (a, b, rate, dt) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * (1 - Math.exp(-rate * dt));

// ---------------------------------------------------------------- palette
const HOOD = '#8c1515', HOOD_DK = '#6e0f0f', WHITE = '#f3efe6';
const JEANS = '#46679a', JEANS_DK = '#37547f', SHOE = '#f2f1ec', SOLE = '#cfcabf';
const PACK = '#2d3540', PACK_DK = '#20262e', EYE = '#2a201c';
const SKINS = ['#f2cba8', '#e3b08a', '#c98d66', '#9a6342', '#f5d9c0', '#6e4630'];
const HAIRS = ['#1d1817', '#33251c', '#4f3523', '#7a5634', '#1a1a1d', '#a9773f'];
const FRAMES = ['#26292e', '#26292e', '#2f4a3c', '#2b3e63', '#d8d0bc', '#8c1515']; // mostly dark; a few campus colours
const TYRE = '#1f2023', RIM = '#b7bcc3', SPOKE = '#8f959d', STEEL = '#a7adb5', BLACK = '#232225', CHAIN = '#4b4e53';

// ---------------------------------------------------------------- material (shared by rider + bike)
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
  if (vTex > 0.5 && texture2D(uMap, vUv).a < 0.5) discard;   // chest lettering decal
  if (distance(vWorld, cameraPosition) < 0.3) discard;        // camera pushed into the body: don't fill the lens
  vec3 col = vCol * (0.9 + 0.1 * smoothstep(0.0, 1.75, vLY));  // soft head-to-toe gradient
  vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
  if (uShade > 0.) { // same two-tone split as the world, but the shade keeps the cloth's hue (cardinal stays red)
    float lit = smoothstep(-0.02, 0.06, dot(n, uLightDir)) * shadowAt(vWorld + n * 0.12);
    vec3 sunlit = col * uSunTint, shade = mix(col * 0.62, uShadeColor, uShade * uShadeScale);
    const vec3 Y = vec3(0.2126, 0.7152, 0.0722); // dark cloth must not lift toward the sky colour: cap at 60% of lit
    shade *= min(1.0, mix(1.0, 0.6, smoothstep(0.15, 0.45, dot(uSunTint, Y))) * dot(sunlit, Y) / max(dot(shade, Y), 1e-4));
    col = mix(shade, sunlit, lit);
  }
  gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
}`;

let MAT = null;
function avatarMat() {
  if (MAT) return MAT;
  MAT = new THREE.ShaderMaterial({
    vertexShader: VS, fragmentShader: FS(), side: THREE.DoubleSide,
    uniforms: { ...U, uMap: { value: letterTex() }, uShadeScale: { value: 0.35 } },
  });
  return MAT;
}

// "STANFORD" in white collegiate serif capitals, on a transparent strip (alpha-tested in the shader)
function letterTex() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = 'bold 104px Georgia, "Times New Roman", serif';
  const w = x.measureText('STANFORD').width;
  x.setTransform(470 / w, 0, 0, 1, 256, 70); x.fillText('STANFORD', 0, 0);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4;
  return t;
}

// ---------------------------------------------------------------- geometry builder (rigid skinning)
const _m4 = new THREE.Matrix4(), _e = new THREE.Euler(), _q = new Q();
const T = (g, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) =>
  g.applyMatrix4(_m4.compose(new V3(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), new V3(sx, sy, sz)));
const seg = (a, b, r1, r2, radial = 8) => { // cylinder from a (radius r1) to b (radius r2)
  const d = new V3().subVectors(b, a), len = d.length();
  const g = new THREE.CylinderGeometry(r2, r1, len, radial, 1);
  return g.applyMatrix4(_m4.compose(new V3().addVectors(a, b).multiplyScalar(0.5), new Q().setFromUnitVectors(new V3(0, 1, 0), d.normalize()), new V3(1, 1, 1)));
};
const v = (x, y, z) => new V3(x, y, z);

class Rig {
  constructor() { this.parts = []; this.bones = []; this.at = []; }
  bone(name, parent, x, y, z) { // bind pose has identity rotations, so local = world - parent world
    const b = new THREE.Bone(); b.name = name;
    const p = parent ? this.at[this.bones.indexOf(parent)] : v(0, 0, 0);
    b.position.set(x - p.x, y - p.y, z - p.z); b.userData.rest = b.position.clone();
    parent?.add(b); this.bones.push(b); this.at.push(v(x, y, z));
    return b;
  }
  add(g, bone, col, tex = 0) {
    if (typeof tex === 'function') { g = tex(g); tex = 0; }
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    if (!g.index) g = g.toNonIndexed().setIndex([...Array(g.attributes.position.count).keys()]);
    const n = g.attributes.position.count, c = new THREE.Color(col), bi = this.bones.indexOf(bone);
    const C = new Float32Array(n * 3), S = new Float32Array(n * 4), W = new Float32Array(n * 4), X = new Float32Array(n);
    for (let i = 0; i < n; i++) { C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b; S[i * 4] = bi; W[i * 4] = 1; X[i] = tex; }
    g.setAttribute('aCol', new THREE.BufferAttribute(C, 3)); g.setAttribute('skinIndex', new THREE.BufferAttribute(S, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4)); g.setAttribute('aTex', new THREE.BufferAttribute(X, 1));
    this.parts.push(g);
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

// ---------------------------------------------------------------- the student (~1.73 m, Genshin-ish proportions)
const HEAD_K = 1.1, HS = g => g.translate(0, -1.5, 0).scale(HEAD_K, HEAD_K, HEAD_K).translate(0, 1.48, 0); // Genshin-ish bigger head
const POSE_BONES = ['hips', 'torso', 'head', 'uArmL', 'fArmL', 'uArmR', 'fArmR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'];
const LEG = [0.41, 0.41], ARM = [0.28, 0.25];

function buildStudent(seed) {
  const r = rng(seed), skin = SKINS[Math.floor(r() * SKINS.length)], hair = HAIRS[Math.floor(r() * HAIRS.length)];
  const R = new Rig(), B = {};
  B.root = R.bone('root', null, 0, 0, 0);
  B.hips = R.bone('hips', B.root, 0, 0.95, 0);
  B.torso = R.bone('torso', B.hips, 0, 1.0, 0);
  B.head = R.bone('head', B.torso, 0, 1.47, 0);
  B.hoodUp = R.bone('hoodUp', B.head, 0, 1.47, 0);
  B.hoodDown = R.bone('hoodDown', B.torso, 0, 1.44, -0.06);
  for (const [s, k] of [[1, 'L'], [-1, 'R']]) {
    B['uArm' + k] = R.bone('uArm' + k, B.torso, 0.19 * s, 1.41, 0);
    B['fArm' + k] = R.bone('fArm' + k, B['uArm' + k], 0.19 * s, 1.13, 0);
    B['thigh' + k] = R.bone('thigh' + k, B.hips, 0.095 * s, 0.9, 0);
    B['shin' + k] = R.bone('shin' + k, B['thigh' + k], 0.095 * s, 0.49, 0);
    B['foot' + k] = R.bone('foot' + k, B['shin' + k], 0.095 * s, 0.08, 0);
  }
  const C = THREE.CylinderGeometry, S = THREE.SphereGeometry, X = THREE.BoxGeometry;
  const rT = y => 0.166 + 0.018 * (y - 0.93) / 0.5; // hoodie radius at height y (elliptical, depth x0.62)

  // hips + jeans seat
  R.add(T(new C(0.15, 0.14, 0.17, 10), 0, 0.905, 0, 1, 1, 0.72), B.hips, JEANS);
  // hoodie body, rounded shoulders, ribbed hem, kangaroo pocket
  R.add(T(new C(0.184, 0.166, 0.5, 12), 0, 1.18, 0, 1, 1, 0.62), B.torso, HOOD);
  R.add(T(new S(0.184, 12, 5, 0, 2 * PI, 0, PI / 2), 0, 1.43, 0, 1, 0.42, 0.62), B.torso, HOOD);
  R.add(T(new C(0.173, 0.171, 0.055, 12), 0, 0.945, 0, 1, 1, 0.64), B.torso, HOOD_DK);
  R.add(T(new X(0.24, 0.115, 0.014), 0, 1.03, rT(1.03) * 0.62 + 0.001, 1, 1, 1, -0.02), B.torso, '#7c1212');
  // STANFORD across the chest: a curved strip hugging the hoodie, alpha-tested lettering
  { const y = 1.235, rr = rT(y) + 0.005;
    R.add(T(new C(rr, rr, 0.06, 14, 1, true, -0.62, 1.24), 0, y, 0, 1, 1, 0.62), B.torso, WHITE, 1); }
  // drawstrings + aglets
  for (const s of [1, -1]) {
    R.add(seg(v(0.035 * s, 1.415, rT(1.415) * 0.62 + 0.004), v(0.042 * s, 1.33, rT(1.33) * 0.62 + 0.011), 0.0055, 0.0055, 5), B.torso, WHITE);
    R.add(seg(v(0.042 * s, 1.335, rT(1.33) * 0.62 + 0.011), v(0.043 * s, 1.31, rT(1.31) * 0.62 + 0.012), 0.007, 0.007, 5), B.torso, '#c9c4b8');
  }
  // hood, down: a soft roll round the back of the neck + the flap lying on the upper back
  R.add(T(new THREE.TorusGeometry(0.105, 0.045, 6, 12, PI).rotateX(-PI / 2), 0, 1.45, -0.005, 1, 1.15, 1), B.hoodDown, HOOD);
  R.add(T(new S(0.12, 10, 6), 0, 1.385, -0.122, 1.05, 0.72, 0.36), B.hoodDown, HOOD);
  // hood, up: a shell around the head, open at the face (hidden unless toggled)
  R.add(T(new S(0.15, 14, 10, PI / 2 + 0.95, 2 * PI - 1.9, 0, 0.72 * PI), 0, 1.622, -0.008, 1, 1.06, 1.05), B.hoodUp, HOOD, HS);
  R.add(T(new C(0.12, 0.15, 0.1, 12, 1, true, 0.95, 2 * PI - 1.9), 0, 1.5, -0.01, 1, 1, 0.9), B.hoodUp, HOOD, HS);
  // backpack (short, sits below the hood flap) + straps
  R.add(T(new X(0.27, 0.27, 0.12), 0, 1.16, -0.178), B.torso, PACK);
  R.add(T(new C(0.06, 0.06, 0.27, 8).rotateZ(PI / 2), 0, 1.29, -0.178, 1, 1, 1), B.torso, PACK);
  R.add(T(new X(0.2, 0.11, 0.03), 0, 1.08, -0.245), B.torso, PACK_DK);
  for (const s of [1, -1]) {
    R.add(seg(v(0.09 * s, 1.33, -0.13), v(0.11 * s, 1.445, -0.01), 0.016, 0.016, 5), B.torso, PACK_DK);
    R.add(seg(v(0.11 * s, 1.445, -0.01), v(0.135 * s, 1.17, 0.078), 0.016, 0.016, 5), B.torso, PACK_DK);
  }
  // neck, head, hair, face
  R.add(T(new C(0.047, 0.052, 0.1, 8), 0, 1.49, 0), B.head, skin, HS);
  R.add(T(new S(0.112, 14, 10), 0, 1.615, 0.008, 0.98, 1.08, 1), B.head, skin, HS);
  R.add(T(new S(0.124, 14, 8, 0, 2 * PI, 0, 0.58 * PI).rotateX(-0.5), 0, 1.63, -0.006, 1.02, 1.0, 1.05), B.head, hair, HS);
  for (let i = 0; i < 7; i++) { const a = PI * (0.25 + i * 0.25), r0 = 0.118; // chunky locks round the back
    R.add(T(new THREE.ConeGeometry(0.04, 0.1, 5), Math.sin(a) * r0 * 0.95, 1.6 - 0.025 * Math.abs(Math.cos(a)), Math.cos(a) * r0 * 0.95 - 0.01, 1, 1, 0.6, PI + Math.cos(a) * 0.35, a, 0), B.head, hair, HS); }
  for (const [x, y, z, sx] of [[-0.055, 1.676, 0.082, 1.2], [0.0, 1.684, 0.094, 1.35], [0.058, 1.674, 0.08, 1.15]])
    R.add(T(new S(0.042, 8, 5), x, y, z, sx, 0.62, 0.55, 0.25), B.head, hair, HS);
  for (const s of [1, -1]) {
    R.add(T(new S(0.016, 8, 6), 0.038 * s, 1.61, 0.112, 0.85, 1.3, 0.5), B.head, EYE, HS);
    R.add(T(new S(0.024, 6, 5), 0.108 * s, 1.605, 0.0, 0.6, 1, 0.9), B.head, skin, HS);
  }
  // arms: sleeves, cuffs, hands
  for (const [s, k] of [[1, 'L'], [-1, 'R']]) {
    const x = 0.19 * s, uA = B['uArm' + k], fA = B['fArm' + k];
    R.add(T(new S(0.067, 10, 8), x, 1.395, 0), uA, HOOD);
    R.add(seg(v(x, 1.4, 0), v(x, 1.135, 0), 0.067, 0.058, 10), uA, HOOD);
    R.add(T(new S(0.058, 8, 6), x, 1.13, 0), fA, HOOD);
    R.add(seg(v(x, 1.13, 0), v(x, 0.905, 0), 0.057, 0.05, 10), fA, HOOD);
    R.add(T(new C(0.05, 0.05, 0.045, 10), x, 0.893, 0), fA, HOOD_DK);
    R.add(T(new S(0.046, 8, 6), x, 0.828, 0.004, 0.75, 1.35, 1.05), fA, skin);
    // legs: jeans, knee, hem, sneakers
    const lx = 0.095 * s, th = B['thigh' + k], sh = B['shin' + k], ft = B['foot' + k];
    R.add(seg(v(lx, 0.94, 0), v(lx, 0.49, 0), 0.088, 0.066, 10), th, JEANS);
    R.add(T(new S(0.065, 8, 6), lx, 0.49, 0), sh, JEANS);
    R.add(seg(v(lx, 0.49, 0), v(lx, 0.12, 0), 0.062, 0.057, 10), sh, JEANS);
    R.add(T(new C(0.06, 0.063, 0.035, 10), lx, 0.118, 0), sh, JEANS_DK);
    R.add(T(new C(0.05, 0.054, 0.05, 8), lx, 0.095, -0.01), ft, SHOE);
    R.add(T(new X(0.098, 0.07, 0.22), lx, 0.058, 0.035), ft, SHOE);
    R.add(T(new S(0.05, 8, 6, 0, 2 * PI, 0, PI / 2), lx, 0.03, 0.14, 0.98, 1.1, 1.3), ft, SHOE);
    R.add(T(new X(0.106, 0.026, 0.275), lx, 0.012, 0.05), ft, SOLE);
  }
  const mesh = R.build();
  B.hoodUp.scale.setScalar(1e-4);
  return { mesh, B, skin, hair };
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
const newPose = () => ({ q: POSE_BONES.map(() => new Q()), hp: v(0, 0.95, 0) });
function blendPose(out, a, b, w) {
  for (let i = 0; i < out.q.length; i++) out.q[i].copy(a.q[i]).slerp(b.q[i], w);
  out.hp.lerpVectors(a.hp, b.hp, w);
  return out;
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

// ---------------------------------------------------------------- avatar + controller
const STAND = v(0.45, 0, 0.02);   // where you stand beside the bike (its left, kickstand side), bike-local
const FRONT = 0.3;                // the collision point (the app's `pos`) sits this far ahead of the bike's middle
const MOUNT_T = 0.45, DISMOUNT_T = 0.4;

export function createAvatar({ scene, ground, spotFree = () => true, seed = 11, bikeColor = null, hood = false }) {
  const st = buildStudent(seed), bk = buildBike(bikeColor ?? FRAMES[0]);
  const { B } = st, K = bk.B, G = bk.G;
  scene.add(st.mesh, bk.mesh);
  const bones = POSE_BONES.map(n => B[n]);
  const RIDE = v(0, G.S.y - 0.84, G.S.z + 0.03);

  // state
  let mode = 'foot', m = 0, standW = 0, wantOff = false, pos = null, footFacing = 0;
  const bike = { x: 0, z: 0, y: 0, hf: 0, hr: 0, hopY: 0, hopV: 0, yaw: 0, pitch: 0, roll: bk.parkRoll, steer: 0.3, wheel: 0, crank: 0, kick: 1, v: 0, pedal: 0, stand: 0, pop: 1 };
  const startOff = v(), riderPos = v(), riderQ = new Q(), qF = new Q(), qY = new Q(), tmp = v(), tmp2 = v();
  let startYaw = 0, phase = 0, hit = 0;
  const loco = newPose(), stand = newPose(), ride = newPose(), out = newPose(), mid = newPose(), airP = newPose();
  let airW = 0;

  // HUD hint ("E  ride" / "B  call bike")
  const hint = document.createElement('div');
  hint.style.cssText = 'position:fixed;left:50%;bottom:64px;transform:translateX(-50%);z-index:2;pointer-events:none;font:500 13px/1 "Cormorant Garamond",Georgia,serif;letter-spacing:.28em;text-transform:uppercase;color:rgba(255,255,255,.9);text-shadow:0 1px 3px rgba(20,20,60,.55);transition:opacity .2s;opacity:0';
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
    body: st.mesh, bikeMesh: bk.mesh, bones: B, bikeBones: K,
    get riding() { return mode !== 'foot'; },
    get mode() { return mode; },
    get busy() { return mode !== 'foot'; },
    get speed() { return Math.abs(bike.v); },
    get yaw() { return bike.yaw; },
    get rideAmount() { return mode === 'foot' ? 0 : smooth(0.45, 1, m); },
    get bike() { return bike; },
    attach(p, facing) { pos = p; footFacing = facing; },
    hood(up = true) { B.hoodUp.scale.setScalar(up ? 1 : 1e-4); B.hoodDown.scale.setScalar(up ? 1e-4 : 1); },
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
    ride(dt, keys) {
      fwdOf(bike.yaw, tmp);
      if (mode === 'mount' || mode === 'dismount') {
        bike.v = damp(bike.v, 0, 10, dt);
      } else {
        const thr = !wantOff && (keys.KeyW || keys.ArrowUp), brk = wantOff || keys.KeyS || keys.ArrowDown;
        const steerIn = (keys.KeyA || keys.ArrowLeft ? 1 : 0) - (keys.KeyD || keys.ArrowRight ? 1 : 0);
        const sprint = thr && (keys.ShiftLeft || keys.ShiftRight);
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
        if (wantOff && av < 1.2) api.dismount();
        api._sprint = sprint;
      }
      fwdOf(bike.yaw, tmp);
      bike.x += tmp.x * bike.v * dt; bike.z += tmp.z * bike.v * dt;
      pos.set(bike.x + tmp.x * FRONT, bike.y, bike.z + tmp.z * FRONT);
      return { sprint: !!api._sprint && mode === 'ride' };
    },

    // After the world's collision pushed `pos` around: carry the bike with it, bounce off hard hits, settle on the
    // ground, then pose bike + rider. `s`: { pos, prePos, vel, facing, lean, speed, sprint }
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
        bike.pedal = 0; if (mode === 'foot') bike.v = 0;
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
      const vel = s.vel, sp = mode === 'foot' ? Math.hypot(vel.x, vel.z) : 0;
      const fx = Math.sin(s.facing), fz = Math.cos(s.facing), along = sp > 0.05 ? (vel.x * fx + vel.z * fz) / sp : 1;
      const cad = sp < 0.05 ? 0 : Math.min(3.4, 1.0 + 0.32 * sp);
      phase += dt * 2 * PI * cad * (along < -0.3 ? -1 : 1);
      poseLoco(loco, phase, sp, t, s.sprint);

      // bike points in rider-root space for the stand / ride poses
      const grip = (sx, o) => { // grip (steered) in bike-local
        o.set(G.gripX * sx, G.barY, G.barZ).sub(G.HB).applyAxisAngle(G.axis, bike.steer).add(G.HB); return o;
      };
      if (mode !== 'foot' || standW > 0) {
        poseStand(stand, grip(1, _gA).sub(STAND).add(_off.set(-0.02, 0.02, -0.05)), _gB.set(0, G.S.y + 0.03, G.S.z - 0.02).sub(STAND));
      }
      if (mode !== 'foot') {
        const ca = Math.cos(bike.crank), sa = Math.sin(bike.crank), BBp = G.BB;
        // pedal axle (bike-local), then ankle = a little above and behind the ball of the foot
        _pL.set(0.12, BBp.y + 0.17 * ca, BBp.z + 0.17 * sa).add(_off.set(0, 0.07, -0.06)).sub(RIDE);
        _pR.set(-0.12, BBp.y - 0.17 * ca, BBp.z - 0.17 * sa).add(_off.set(0, 0.07, -0.06)).sub(RIDE);
        poseRide(ride, grip(1, _gA).sub(RIDE).add(_off.set(-0.015, 0.02, -0.05)), grip(-1, _gB).sub(RIDE).add(_off.set(0.015, 0.02, -0.05)), _pL, _pR, bike);
      }

      let bump = 0;
      if (mode === 'foot') {
        standW = Math.max(0, standW - dt / 0.3);
        if (standW > 0) blendPose(out, loco, stand, smooth(0, 1, standW)); else blendPose(out, loco, loco, 0);
      } else if (m < 0.45) {
        blendPose(out, loco, stand, smooth(0, 1, m / 0.45));
      } else {
        const u = (m - 0.45) / 0.55;
        blendPose(out, stand, ride, smooth(0, 1, u));
        bump = Math.sin(PI * u);
        out.q[10].premultiply(qe(_qa, 1.15 * bump, 0, -0.45 * bump)); // right leg swings over the saddle
        out.q[11].multiply(qe(_qa, 0.9 * bump, 0, 0));
      }
      airW = damp(airW, mode === 'foot' ? s.air ?? 0 : 0, 14, dt);
      if (airW > 0.01) blendPose(out, out, poseAir(airP, s.vy ?? 0), airW);
      for (let i = 0; i < bones.length; i++) bones[i].quaternion.copy(out.q[i]);
      B.hips.position.copy(out.hp);

      // rider root transform
      if (mode === 'foot') {
        riderPos.copy(pos);
        riderQ.setFromEuler(_E.set(0, s.facing, s.lean * 0.6, 'YXZ'));
      } else {
        // frame = bike yaw, plus its pitch/roll once seated; offset from where you stood -> beside -> saddle
        qF.setFromEuler(_E.set(-bike.pitch * onBike, bike.yaw, bike.roll * onBike, 'YXZ'));
        let yawOff = 0;
        if (m < 0.45) { const u = smooth(0, 1, m / 0.45); tmp2.lerpVectors(startOff, STAND, u); yawOff = startYaw * (1 - u); }
        else { const u = smooth(0, 1, (m - 0.45) / 0.55); tmp2.lerpVectors(STAND, RIDE, u); tmp2.y += 0.1 * bump; }
        riderPos.copy(tmp2).applyQuaternion(qF).add(_off.set(bike.x, bike.y, bike.z));
        riderQ.copy(qF).multiply(qY.setFromAxisAngle(_y.set(0, 1, 0), yawOff));
      }
      st.mesh.position.copy(riderPos); st.mesh.quaternion.copy(riderQ);

      // hint
      const near = mode === 'foot' && dist() <= 2.0;
      setHint(mode === 'ride' ? (Math.abs(bike.v) < 0.5 ? '<b>E</b> &nbsp;get off' : '') : near ? '<b>E</b> &nbsp;ride' : mode === 'foot' && dist() > 25 ? '<b>B</b> &nbsp;call your bike' : '');
    },
    // the character's chest, for the foliage camera fade
    chest(out) { return out.copy(B.hips.position).add(_off.set(0, 0.32, 0.04)).applyQuaternion(riderQ).add(riderPos); },
    get hit() { return hit; },
  };
  st.mesh.userData.avatar = api;
  api.hood(hood);
  return api;
}
const _gA = v(), _gB = v(), _pL = v(), _pR = v(), _off = v(), _qa = new Q(), _qh = new Q(), _qt = new Q(), _j = v(), _tq = new Q(), _wl = new Q(), _wf = new Q();
const POLE_KNEE = v(0, 0, 1), POLE_EL_L = v(0.55, -0.35, -0.75).normalize(), POLE_EL_R = v(-0.55, -0.35, -0.75).normalize();

// Walk / run cycle by speed (phase advances by cadence), idle breathing when still.
function poseLoco(P, ph, sp, t) {
  const mv = Math.min(1, sp / 1.6), r = smooth(2.5, 7, sp) * mv, idle = 1 - mv;
  const s = Math.sin(ph), c = Math.cos(ph), br = Math.sin(t * 1.8);
  const A = mv * (0.42 + 0.36 * r), Aa = mv * (0.32 + 0.5 * r), lean = mv * 0.05 + 0.2 * r;
  P.hp.set(0, 0.95 + mv * (0.016 + 0.03 * r) * Math.cos(2 * ph) - 0.035 * r + br * 0.003 * idle, 0);
  qe(P.q[0], lean * 0.4, -s * 0.12 * mv, 0);
  qe(P.q[1], lean * 0.6 + br * 0.014 * idle, s * 0.24 * mv, 0);
  qe(P.q[2], -lean * 0.85 - br * 0.008 * idle, -s * 0.1 * mv + Math.sin(t * 0.37) * 0.12 * idle, 0);
  for (let k = 0; k < 2; k++) {
    const sg = k ? -1 : 1, ps = k ? -s : s, pc = k ? -c : c;
    qe(P.q[3 + k * 2], ps * Aa + 0.03 * r, 0, sg * (0.09 + 0.06 * r + br * 0.012 * idle));
    qe(P.q[4 + k * 2], -(0.14 + 1.0 * r) - Math.max(0, -ps) * 0.35 * mv, 0, 0);
    const th = -ps * A - 0.1 * r, kn = mv * (0.06 + 0.22 * r + (0.45 + 1.05 * r) * Math.max(0, pc));
    qe(P.q[7 + k * 3], th - lean * 0.4, 0, sg * 0.025);
    qe(P.q[8 + k * 3], kn, 0, 0);
    qe(P.q[9 + k * 3], -(th + kn) * 0.8 + mv * 0.25 * Math.max(0, -pc) * (1 - Math.max(0, pc)), 0, 0);
  }
  return P;
}

// In the air: knees tucked on the way up, legs reaching for the ground on the way down, arms out for balance.
function poseAir(P, vy) {
  const up = smooth(-2, 3, vy); // 1 rising, 0 falling
  P.hp.set(0, 0.95, 0);
  qe(P.q[0], 0.06, 0, 0); qe(P.q[1], 0.1 * up, 0, 0); qe(P.q[2], -0.08, 0, 0);
  for (let k = 0; k < 2; k++) {
    const sg = k ? -1 : 1, lead = k ? 0.25 : -0.25;
    qe(P.q[3 + k * 2], -0.35 + lead * 0.6, 0, sg * (0.45 + 0.2 * up));
    qe(P.q[4 + k * 2], -0.5, 0, 0);
    qe(P.q[7 + k * 3], -(0.55 + lead) * (0.4 + 0.6 * up) - 0.15, 0, sg * 0.05);
    qe(P.q[8 + k * 3], 0.35 + 0.85 * up, 0, 0);
    qe(P.q[9 + k * 3], -0.15 * up, 0, 0);
  }
  return P;
}

// Standing at the bike's left: left hand on the left grip, right hand on the saddle, turned toward it.
function poseStand(P, gripL, saddle) {
  P.hp.set(0, 0.95, 0);
  qe(P.q[0], 0.04, -0.15, 0); qe(P.q[1], 0.14, -0.32, 0); qe(P.q[2], -0.12, 0.2, 0);
  for (let k = 0; k < 2; k++) { const sg = k ? -1 : 1; qe(P.q[7 + k * 3], -0.04, 0, sg * 0.04); qe(P.q[8 + k * 3], 0.06, 0, 0); qe(P.q[9 + k * 3], -0.02, 0, 0); }
  armsIK(P, gripL, saddle, POLE_EL_L, POLE_EL_R);
  return P;
}
function armsIK(P, tL, tR, poleL, poleR) {
  _qt.copy(P.q[0]).multiply(P.q[1]);
  const pivot = _j.set(0, 0.05, 0).applyQuaternion(P.q[0]).add(P.hp);
  for (let k = 0; k < 2; k++) {
    const sh = _off.set(k ? -0.2 : 0.2, 0.41, 0).applyQuaternion(_qt).add(pivot);
    ik2(sh, k ? tR : tL, k ? poleR : poleL, ARM[0], ARM[1], _qt, P.q[3 + k * 2], P.q[4 + k * 2], -1);
  }
}

// Seated, hands on the bars, feet on the pedals (IK), standing on the pedals when sprinting.
function poseRide(P, gL, gR, pL, pR, bike) {
  const sd = bike.stand, rock = sd * 0.12 * Math.sin(bike.crank);
  P.hp.set(0, 0.95 + 0.13 * sd, 0.1 * sd);
  const hp = 0.24 + 0.2 * sd, tp = 0.17 + 0.18 * sd; // upright commuter; sprint drops forward
  qe(P.q[0], hp, 0, rock * 0.5);
  qe(P.q[1], tp, bike.steer * 0.15, -rock * 0.3);
  qe(P.q[2], -(hp + tp) + 0.12, bike.steer * 0.35, 0);
  const Qh = P.q[0];
  for (let k = 0; k < 2; k++) {
    const j = _j.set(k ? -0.095 : 0.095, -0.05, 0).applyQuaternion(Qh).add(P.hp);
    _tq.copy(Qh);
    ik2(j, k ? pR : pL, POLE_KNEE, LEG[0], LEG[1], _tq, P.q[7 + k * 3], P.q[8 + k * 3], 1, _wl);
    _wf.setFromEuler(_E.set(0.12 + 0.12 * Math.sin(bike.crank + (k ? PI : 0)), 0, 0)); // ankling
    P.q[9 + k * 3].copy(_wl).invert().multiply(_wf);
  }
  armsIK(P, gL, gR, POLE_EL_L, POLE_EL_R);
  return P;
}
