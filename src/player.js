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

// The block S with the redwood: a white collegiate S, the tree cut out of it (the cardinal shows through), on a
// transparent square (alpha-tested in the shader)
function letterTex() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = 'bold 250px Georgia, "Times New Roman", serif';
  x.setTransform(1.12, 0, 0, 1, 128, 140); x.fillText('S', 0, 0); x.setTransform(1, 0, 0, 1, 0, 0);
  x.globalCompositeOperation = 'destination-out';
  x.beginPath(); // the tree: a trunk and four tiers, narrow at the top
  x.rect(118, 150, 20, 66);
  for (const [top, bot, w] of [[30, 92, 40], [62, 126, 58], [94, 160, 74], [126, 190, 88]]) { x.moveTo(128, top); x.lineTo(128 - w / 2, bot); x.lineTo(128 + w / 2, bot); x.closePath(); }
  x.fill();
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

const shade = (hex, k) => '#' + new THREE.Color(hex).multiplyScalar(k).getHexString();
class Rig {
  constructor(flat = false) { this.parts = []; this.bones = []; this.at = []; this.flat = flat; } // flat: faceted low-poly normals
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
    if (this.flat) { if (g.index) g = g.toNonIndexed(); g.computeVertexNormals(); }
    if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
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

// ---------------------------------------------------------------- the student (~1.74 m, real proportions: head 1/7.5)
// After the turnaround sheet: boxy cardinal hoodie with the white block-S-and-tree, hood down, kangaroo pocket,
// straight blue jeans, chunky white sneakers, short dark hair. Low-poly on purpose: few sides, flat-shaded facets.
const POSE_BONES = ['hips', 'torso', 'head', 'uArmL', 'fArmL', 'uArmR', 'fArmR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR', 'chest', 'neck', 'handL', 'handR'];
const LEG = [0.41, 0.41], ARM = [0.28, 0.25];
const HIPS_Y = 0.95, SPINE = 0.05, CHEST = 0.2, SHOULDER = [0.19, 0.21]; // bone offsets (IK walks this chain)

function buildStudent(seed) {
  const r = rng(seed), skin = seed === 11 ? '#dba67c' : SKINS[Math.floor(r() * SKINS.length)], hair = seed === 11 ? '#2a1f19' : HAIRS[Math.floor(r() * HAIRS.length)];
  const R = new Rig(true), B = {};
  B.root = R.bone('root', null, 0, 0, 0);
  B.hips = R.bone('hips', B.root, 0, HIPS_Y, 0);
  B.torso = R.bone('torso', B.hips, 0, HIPS_Y + SPINE, 0);
  B.chest = R.bone('chest', B.torso, 0, HIPS_Y + SPINE + CHEST, 0);
  B.neck = R.bone('neck', B.chest, 0, 1.44, 0);
  B.head = R.bone('head', B.neck, 0, 1.51, 0);
  B.hoodUp = R.bone('hoodUp', B.head, 0, 1.51, 0);
  B.hoodDown = R.bone('hoodDown', B.chest, 0, 1.43, -0.07);
  B.glider = R.bone('glider', B.root, 0, 1.96, 0.04);
  for (const [s, k] of [[1, 'L'], [-1, 'R']]) {
    B['uArm' + k] = R.bone('uArm' + k, B.chest, SHOULDER[0] * s, 1.41, 0);
    B['fArm' + k] = R.bone('fArm' + k, B['uArm' + k], SHOULDER[0] * s, 1.13, 0);
    B['hand' + k] = R.bone('hand' + k, B['fArm' + k], SHOULDER[0] * s, 0.88, 0);
    B['thigh' + k] = R.bone('thigh' + k, B.hips, 0.095 * s, 0.9, 0);
    B['shin' + k] = R.bone('shin' + k, B['thigh' + k], 0.095 * s, 0.49, 0);
    B['foot' + k] = R.bone('foot' + k, B['shin' + k], 0.095 * s, 0.08, 0);
  }
  const C = THREE.CylinderGeometry, S = THREE.SphereGeometry, X = THREE.BoxGeometry;
  const HOODIE = '#9a1a1f', HOODIE_DK = '#7a1418', HOODIE_LT = '#a82227', DENIM = '#33568a', DENIM_DK = '#284673', LIP = shade(skin, 0.82);
  const ZK = 0.64; // hoodie depth / width
  const rH = y => y < 1.2 ? 0.176 + 0.006 * (y - 0.92) / 0.28 : 0.182 + 0.012 * Math.min(1, (y - 1.2) / 0.16); // hoodie radius by height

  // jeans seat + waist (hips)
  R.add(T(new C(0.158, 0.148, 0.16, 8), 0, 0.905, 0, 1, 1, 0.7), B.hips, DENIM);
  R.add(T(new C(0.12, 0.09, 0.06, 8), 0, 0.82, 0.0, 1, 1, 0.75), B.hips, DENIM_DK); // crotch
  // hoodie: lower body (spine), upper body + shoulder slope (chest), ribbed hem, kangaroo pocket
  R.add(T(new C(rH(1.2), rH(0.95), 0.27, 8), 0, 1.075, 0, 1, 1, ZK), B.torso, HOODIE);
  R.add(T(new C(rH(0.95) - 0.004, rH(0.95) - 0.006, 0.055, 8), 0, 0.925, 0, 1, 1, ZK + 0.01), B.torso, HOODIE_DK);
  R.add(T(new X(0.24, 0.11, 0.012), 0, 1.03, rH(1.03) * ZK + 0.001, 1, 1, 1, -0.04), B.torso, HOODIE_DK);
  R.add(T(new X(0.2, 0.012, 0.014), 0, 1.088, rH(1.09) * ZK + 0.003, 1, 1, 1, -0.04), B.torso, HOODIE_LT);
  R.add(T(new C(rH(1.36), rH(1.2), 0.18, 8), 0, 1.28, 0, 1, 1, ZK), B.chest, HOODIE);
  R.add(T(new C(0.09, rH(1.36), 0.09, 8), 0, 1.405, 0, 1, 1, ZK + 0.04), B.chest, HOODIE);
  // the block S with the tree: a curved decal on the chest, alpha-tested
  { const y = 1.265, rr = rH(y) + 0.006; R.add(T(new C(rr, rr, 0.2, 8, 1, true, -0.55, 1.1), 0, y, 0, 1, 1, ZK), B.chest, WHITE, 1); }
  // hood, down: a thick collar roll and the flap lying on the upper back
  R.add(T(new THREE.TorusGeometry(0.1, 0.05, 5, 8, PI * 1.2).rotateX(-PI / 2).rotateY(-0.1 * PI), 0, 1.44, 0.0, 1, 1.1, 0.95), B.hoodDown, HOODIE);
  R.add(T(new S(0.13, 7, 5), 0, 1.36, -0.13, 1.05, 0.75, 0.42), B.hoodDown, HOODIE_DK);
  R.add(T(new S(0.115, 7, 5), 0, 1.365, -0.125, 0.98, 0.7, 0.4), B.hoodDown, HOODIE);
  // hood, up (only when toggled)
  R.add(T(new S(0.13, 10, 8, PI / 2 + 0.95, 2 * PI - 1.9, 0, 0.72 * PI), 0, 1.63, -0.01, 1, 1.08, 1.05), B.hoodUp, HOODIE);
  // neck, head (skull + jaw + nose + ears), face, hair
  R.add(T(new C(0.046, 0.052, 0.11, 6), 0, 1.485, 0.0), B.neck, skin);
  R.add(T(new S(0.098, 8, 6), 0, 1.625, 0.0, 0.9, 1.06, 1.0), B.head, skin);
  R.add(T(new C(0.078, 0.046, 0.085, 6), 0, 1.55, 0.016, 1, 1, 1.05), B.head, skin);
  R.add(T(new THREE.ConeGeometry(0.016, 0.04, 4).rotateX(PI / 2 + 0.35), 0, 1.6, 0.098), B.head, shade(skin, 0.95));
  for (const s of [1, -1]) {
    R.add(T(new S(0.022, 5, 4), 0.088 * s, 1.61, -0.005, 0.5, 1, 0.8), B.head, shade(skin, 0.93));
    R.add(T(new X(0.022, 0.012, 0.01), 0.034 * s, 1.622, 0.088), B.head, EYE);          // eyes
    R.add(T(new X(0.032, 0.008, 0.012), 0.035 * s, 1.648, 0.09, 1, 1, 1, 0, 0, -0.1 * s), B.head, hair); // brows, a touch raised inside: friendly
    R.add(T(new X(0.01, 0.035, 0.022), 0.085 * s, 1.625, 0.018), B.head, hair);        // sideburns
  }
  R.add(T(new X(0.03, 0.006, 0.01), 0, 1.565, 0.086), B.head, LIP);
  R.add(T(new S(0.106, 8, 5, 0, 2 * PI, 0, 0.5 * PI).rotateX(-0.55), 0, 1.632, -0.012, 0.95, 1.05, 1.06), B.head, hair); // cap, hairline up off the brow
  R.add(T(new S(0.1, 7, 5, PI * 0.9, PI * 1.2, PI * 0.3, PI * 0.42), 0, 1.62, -0.012, 0.95, 1.0, 1.06), B.head, hair); // back and sides
  for (const [x, y, z, sx, sy, sz, ry] of [[-0.04, 1.712, 0.05, 0.07, 0.035, 0.07, 0.3], [0.03, 1.718, 0.045, 0.08, 0.04, 0.08, -0.2], [0.0, 1.725, 0.0, 0.1, 0.04, 0.1, 0.5], [0.06, 1.69, 0.07, 0.05, 0.03, 0.05, 0.2], [-0.065, 1.69, 0.068, 0.045, 0.03, 0.05, -0.3]])
    R.add(T(new X(1, 1, 1), x, y, z, sx, sy, sz, 0.25, ry, 0), B.head, hair); // chunky tufts on top, swept forward
  // arms: sleeves, elbows, cuffs, hands (palm, curled fingers, thumb)
  for (const [s, k] of [[1, 'L'], [-1, 'R']]) {
    const x = SHOULDER[0] * s, uA = B['uArm' + k], fA = B['fArm' + k], hd = B['hand' + k];
    R.add(T(new S(0.066, 6, 4), x * 0.97, 1.385, 0), uA, HOODIE);
    R.add(seg(v(x, 1.4, 0), v(x, 1.135, 0), 0.07, 0.06, 6), uA, HOODIE);
    R.add(T(new S(0.06, 6, 4), x, 1.13, 0), fA, HOODIE);
    R.add(seg(v(x, 1.13, 0), v(x, 0.925, 0), 0.06, 0.055, 6), fA, HOODIE);
    R.add(seg(v(x, 0.93, 0), v(x, 0.885, 0), 0.054, 0.052, 6), fA, HOODIE_DK);
    R.add(T(new X(0.03, 0.075, 0.072), x, 0.84, 0.004), hd, skin);
    R.add(T(new X(0.028, 0.055, 0.066), x - 0.002 * s, 0.79, 0.012, 1, 1, 1, 0.35, 0, 0), hd, skin);
    R.add(T(new X(0.022, 0.045, 0.022), x + 0.004 * s, 0.835, 0.045, 1, 1, 1, -0.4, 0, 0), hd, skin);
    // legs: straight jeans, knee, hem over the sneaker; sneakers: chunky upper, toe cap, collar, light sole
    const lx = 0.095 * s, th = B['thigh' + k], sh = B['shin' + k], ft = B['foot' + k];
    R.add(seg(v(lx, 0.95, 0), v(lx, 0.49, 0), 0.088, 0.07, 7), th, DENIM);
    R.add(T(new S(0.068, 6, 4), lx, 0.49, 0), sh, DENIM);
    R.add(seg(v(lx, 0.49, 0), v(lx, 0.12, 0), 0.068, 0.068, 7), sh, DENIM);
    R.add(seg(v(lx, 0.14, 0), v(lx, 0.1, 0), 0.071, 0.072, 7), sh, DENIM_DK);
    R.add(T(new X(0.108, 0.085, 0.2), lx, 0.065, 0.012), ft, SHOE);
    R.add(T(new C(0.054, 0.054, 0.108, 6, 1).rotateZ(PI / 2), lx, 0.06, 0.12, 1, 0.75, 1), ft, SHOE);
    R.add(T(new X(0.07, 0.03, 0.09), lx, 0.105, 0.045, 1, 1, 1, -0.25), ft, '#e4e2dc'); // tongue / laces
    R.add(T(new X(0.118, 0.028, 0.29), lx, 0.014, 0.038), ft, SOLE);
  }
  // paraglider (fun mode): cardinal and white cells over a light frame, folded away unless gliding
  { const gy = 1.96, Rr = 1.5, n = 9;
    for (let i = 0; i < n; i++) {
      const a = (i - (n - 1) / 2) * 0.17, x = Math.sin(a) * Rr, y = gy + 0.9 + Math.cos(a) * Rr - Rr;
      R.add(T(new X(0.27, 0.05, 0.85), x, y, -0.05, 1, 1, 1, 0.08, 0, -a), B.glider, i % 2 ? WHITE : HOOD);
    }
    const ex = Math.sin(0.68) * Rr, ey = gy + 0.9 + Math.cos(0.68) * Rr - Rr;
    for (const s of [1, -1]) for (const z of [0.25, -0.3]) R.add(seg(v(ex * s * 0.97, ey, z), v(0.24 * s, gy + 0.04, 0.06), 0.006, 0.006, 3), B.glider, '#e8e2d6');
    R.add(seg(v(-0.3, gy + 0.03, 0.06), v(0.3, gy + 0.03, 0.06), 0.014, 0.014, 5), B.glider, '#3a3d44');
  }
  const mesh = R.build();
  B.hoodUp.scale.setScalar(1e-4); B.glider.scale.setScalar(1e-4);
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

// Another player (net.js): just the student, walked by speed. Reuses the rig and poseLoco, so one more costs 1 draw call
// (+1 in the shadow pass). No bike yet: a remote rider shows as a fast runner.
export function remoteStudent(scene, seed) {
  const st = buildStudent(seed), bones = POSE_BONES.map(n => st.B[n]), P = newPose();
  let phase = 0;
  scene.add(st.mesh);
  return {
    mesh: st.mesh,
    update(dt, t, x, y, z, yaw, speed) {
      phase += dt * 2 * PI * Math.min(3.2, 0.9 + speed * 0.28);
      poseLoco(P, phase, speed, t);
      for (let i = 0; i < bones.length; i++) bones[i].quaternion.copy(P.q[i]);
      st.B.hips.position.copy(P.hp);
      st.mesh.position.set(x, y, z); st.mesh.rotation.y = yaw;
    },
  };
}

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
  const loco = newPose(), stand = newPose(), ride = newPose(), out = newPose(), target = newPose();
  const tiltQ = new Q(), localQ = new Q(), flipQ = new Q();
  let modeWas = '', modeT = 0, gl = 0, glV = 0;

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
      const vel = s.vel, sp = mode === 'foot' ? Math.hypot(vel.x, vel.z) : 0, F = s.fx ?? {}, fm = mode === 'foot' ? F.mode ?? (s.air ? 'air' : 'ground') : 'bike';
      const fx = Math.sin(s.facing), fz = Math.cos(s.facing), along = sp > 0.05 ? (vel.x * fx + vel.z * fz) / sp : 1;
      const cad = sp < 0.05 ? 0 : Math.min(fm === 'wall' ? 4.2 : 3.8, 1.0 + 0.3 * sp);
      phase += dt * 2 * PI * cad * (along < -0.3 && fm === 'ground' ? -1 : 1);
      if (fm !== modeWas) { modeWas = fm; modeT = 0; } modeT += dt;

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
        riderQ.setFromEuler(_E.set(0, s.facing, s.lean * 0.6, 'YXZ')).premultiply(tiltQ).multiply(localQ).multiply(flipQ);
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
        const ca = Math.cos(bike.crank), sa = Math.sin(bike.crank), BBp = G.BB;
        // pedal axle (bike-local), then ankle = a little above and behind the ball of the foot
        _pL.set(0.12, BBp.y + 0.17 * ca, BBp.z + 0.17 * sa).add(_off.set(0, 0.07, -0.06)).sub(RIDE);
        _pR.set(-0.12, BBp.y - 0.17 * ca, BBp.z - 0.17 * sa).add(_off.set(0, 0.07, -0.06)).sub(RIDE);
        poseRide(ride, grip(1, _gA).sub(RIDE).add(_off.set(-0.015, 0.02, -0.05)), grip(-1, _gB).sub(RIDE).add(_off.set(0.015, 0.02, -0.05)), _pL, _pR, bike);
      }

      let bump = 0;
      if (mode === 'foot') {
        // the pose for what the body is doing, then eased toward (fast, so cycles keep their snap; slower right after a change)
        const ropeL = F.hook ? tmp.set(F.hook.x - pos.x, F.hook.y - pos.y - 1.45, F.hook.z - pos.z).applyQuaternion(_qh).normalize() : null;
        poseFoot(target, { fm, F, ph: phase, sp, t, vy: s.vy ?? 0, rope: ropeL, ledge: (F.ledgeY ?? 0) - pos.y });
        standW = Math.max(0, standW - dt / 0.3);
        if (standW > 0) blendPose(target, target, stand, smooth(0, 1, standW));
        const rate = F.flip > 0 || fm === 'zip' || fm === 'launch' || fm === 'roll' ? 30 : modeT < 0.25 ? 11 : 24; // the web-zip snaps
        blendPose(out, out, target, 1 - Math.exp(-rate * dt));
      } else if (m < 0.45) {
        blendPose(out, loco, stand, smooth(0, 1, m / 0.45));
      } else {
        const u = (m - 0.45) / 0.55;
        blendPose(out, stand, ride, smooth(0, 1, u));
        bump = Math.sin(PI * u);
        out.q[10].premultiply(qe(_qa, 1.15 * bump, 0, -0.45 * bump)); // right leg swings over the saddle
        out.q[11].multiply(qe(_qa, 0.9 * bump, 0, 0));
      }
      for (let i = 0; i < bones.length; i++) bones[i].quaternion.copy(out.q[i]);
      B.hips.position.copy(out.hp);
      // glider: pops open with a little overshoot, folds away fast
      gl = damp(gl, fm === 'glide' ? 1 : 0, fm === 'glide' ? 9 : 16, dt); glV = fm === 'glide' ? glV + dt : 0;
      B.glider.scale.setScalar(Math.max(1e-4, gl * (1 + 0.12 * Math.sin(Math.min(glV, 0.6) * 10) * Math.exp(-glV * 5))));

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
      st.mesh.position.copy(riderPos); st.mesh.quaternion.copy(riderQ);
      st.mesh.updateMatrixWorld(true);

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
const _gA = v(), _gB = v(), _pL = v(), _pR = v(), _off = v(), _qa = new Q(), _qh = new Q(), _qt = new Q(), _j = v(), _tq = new Q(), _wl = new Q(), _wf = new Q();
const POLE_KNEE = v(0, 0, 1), POLE_EL_L = v(0.55, -0.35, -0.75).normalize(), POLE_EL_R = v(-0.55, -0.35, -0.75).normalize();
const POLE_HANG_L = v(0.8, -0.2, -0.4).normalize(), POLE_HANG_R = v(-0.8, -0.2, -0.4).normalize(), _sh = v(), _tg = v(), _tg2 = v();

// ---------------------------------------------------------------- on-foot poses
// Indices into POSE_BONES. Bones hang along local -Y and face +Z; +X rotation swings a limb back (or bends a knee),
// +Z raises the left arm outward (-Z the right one).
const HIPS = 0, SPN = 1, HEAD = 2, UA = 3, FA = 4, TH = 7, SH = 8, FT = 9, CHS = 13, NECK = 14, HAND = 15;
const ua = k => UA + k * 2, fa = k => FA + k * 2, th = k => TH + k * 3, sh = k => SH + k * 3, ft = k => FT + k * 3, hand = k => HAND + k;
const HANG_Y = 1.9; // feet below the ledge while hanging (kit.js HANG)

// Walk / jog / run / sprint by speed (phase advances by cadence); idle: breathing, weight on one leg, looking around.
function poseLoco(P, ph, sp, t) {
  const mv = Math.min(1, sp / 1.4), r = smooth(2.6, 6.5, sp) * mv, sx = smooth(8, 15, sp), idle = 1 - mv;
  const s = Math.sin(ph), c = Math.cos(ph), br = Math.sin(t * 1.9), sw = Math.sin(t * 0.45);
  const lean = mv * 0.04 + 0.15 * r + 0.18 * sx;
  P.hp.set(idle * sw * 0.014, HIPS_Y + mv * (0.018 + 0.032 * r) * Math.cos(2 * ph) - 0.045 * r - 0.03 * sx + br * 0.003 * idle, 0);
  qe(P.q[HIPS], lean * 0.35, -s * (0.15 - 0.06 * r) * mv, s * 0.05 * mv * (1 - r) + idle * (0.035 + sw * 0.02));
  qe(P.q[SPN], lean * 0.4, s * 0.1 * mv, -s * 0.03 * mv - idle * 0.03);
  qe(P.q[CHS], lean * 0.25 + br * 0.02 * idle, s * 0.17 * mv, 0); // chest counter-rotates the hips
  qe(P.q[NECK], -lean * 0.4, -s * 0.07 * mv, 0);
  const look = (Math.sin(t * 0.37) * 0.3 + Math.sin(t * 0.13 + 1) * 0.2) * idle;
  qe(P.q[HEAD], -lean * 0.55 - br * 0.012 * idle + 0.04 * mv * Math.cos(2 * ph), -s * 0.05 * mv + look, idle * Math.sin(t * 0.21) * 0.05);
  const Aa = mv * (0.3 + 0.55 * r + 0.3 * sx), A = mv * (0.36 + 0.34 * r + 0.22 * sx);
  for (let k = 0; k < 2; k++) {
    const sg = k ? -1 : 1, ps = k ? -s : s, pc = k ? -c : c;
    // arms swing against the legs; elbows go from loose (walk) to ~90 degrees (run), fists at a run
    qe(P.q[ua(k)], ps * Aa + 0.05 * r - 0.03 * idle, 0, sg * (0.1 + 0.06 * r + 0.015 * br * idle));
    qe(P.q[fa(k)], -(0.15 + 1.2 * r + 0.15 * sx) - Math.max(0, -ps) * 0.35 * mv * (1 - 0.5 * r), 0, 0);
    qe(P.q[hand(k)], 0.08 + 0.2 * r, 0, sg * 0.06);
    // legs: thigh swing, knee flex through the swing phase (a high kick-back at a sprint), toes off at push-off
    const rest = idle * (k ? 0.12 : 0), thA = -ps * A - 0.08 * r, kn = mv * (0.06 + 0.2 * r + (0.5 + 1.1 * r + 0.45 * sx) * Math.max(0, pc));
    qe(P.q[th(k)], thA - lean * 0.35 - rest * 0.4, 0, sg * (0.03 + idle * 0.025));
    qe(P.q[sh(k)], kn + rest, 0, 0);
    qe(P.q[ft(k)], -(thA + kn) * 0.8 + mv * 0.3 * Math.max(0, -pc) * (1 - Math.max(0, pc)) + rest * 0.3 + lean * 0.3, 0, 0);
  }
  return P;
}

// Crouch c (0..1): hips drop, knees out, chest over the knees; arms swung back like a standing long jump.
function poseCrouch(P, c, t, armsBack = 1) {
  const sh_ = smooth(0.85, 1, c) * 0.02 * Math.sin(t * 47); // full charge: trembling with stored power
  P.hp.set(sh_, HIPS_Y - 0.36 * c, -0.05 * c);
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

// Airborne: a running-jump split on the way up, arms out reaching for balance at the top, legs reaching for the
// ground on the way down, windmilling on a long drop.
function poseAir(P, vy, t) {
  const up = smooth(-1.5, 4, vy), fall = smooth(-5, -15, vy), fl = Math.sin(t * 9) * 0.35 * fall;
  P.hp.set(0, HIPS_Y, 0);
  qe(P.q[HIPS], 0.06 - 0.1 * fall, 0, 0); qe(P.q[SPN], 0.1 * up, 0, 0); qe(P.q[CHS], 0.06 * up - 0.08 * fall, 0, 0);
  qe(P.q[NECK], -0.05, 0, 0); qe(P.q[HEAD], -0.12 * up + 0.25 * fall, 0, 0);
  for (let k = 0; k < 2; k++) {
    const sg = k ? -1 : 1;
    qe(P.q[ua(k)], (k ? -1.35 : 0.55) * up + (1 - up) * (-0.4 + sg * fl), 0, sg * (0.25 + 0.75 * (1 - up) + 0.35 * fall));
    qe(P.q[fa(k)], -0.45 - 0.5 * up * (k ? 1 : 0.4), 0, 0);
    qe(P.q[hand(k)], 0.1, 0, 0);
    qe(P.q[th(k)], up * (k ? 0.4 : -1.2) + (1 - up) * (k ? -0.15 : -0.5) - 0.1 * fall * sg * Math.sin(t * 7), 0, sg * 0.06);
    qe(P.q[sh(k)], up * (k ? 0.7 : 1.5) + (1 - up) * (k ? 0.25 : 0.55), 0, 0);
    qe(P.q[ft(k)], 0.15 + 0.2 * up, 0, 0);
  }
  return P;
}

// Double jump: tucked into a ball (the root does the somersault).
function poseTuck(P) {
  P.hp.set(0, HIPS_Y + 0.05, 0);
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
  P.hp.set(0, HIPS_Y, 0);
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
  P.hp.set(0, HIPS_Y, 0);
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
  P.hp.set(0, HIPS_Y, 0);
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
  P.hp.set(0, HIPS_Y, 0);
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
  P.hp.set(0, HIPS_Y, 0);
  qe(P.q[HIPS], 0.05, 0, sw * 0.2); qe(P.q[SPN], 0.02, 0, 0); qe(P.q[CHS], -0.06, 0, 0); qe(P.q[NECK], 0, 0, 0); qe(P.q[HEAD], 0.05, 0, 0);
  for (let k = 0; k < 2; k++) { const sg = k ? -1 : 1; qe(P.q[th(k)], -0.3 + sw * sg, 0, -sg * 0.02); qe(P.q[sh(k)], 0.4 - sw * sg * 0.5, 0, 0); qe(P.q[ft(k)], 0.45, 0, 0); qe(P.q[hand(k)], 0.0, 0, 0); }
  armIK(P, 0, _tg.set(0.24, 1.96, 0.1), POLE_EL_L); armIK(P, 1, _tg2.set(-0.24, 1.96, 0.1), POLE_EL_R);
  return P;
}

// Hanging off a ledge (both hands on the edge, looking up, legs dangling), shimmying, or climbing up over it.
function poseHang(P, t, ledge, shimmy, climb) {
  const sw = Math.sin(t * 1.7) * 0.08, step = Math.sin(shimmy * 7);
  const lift = climb > 0 ? Math.sin(PI * clamp((climb - 0.15) / 0.75, 0, 1)) : 0, fw = smooth(0.4, 1, climb), done = smooth(0.75, 1, climb);
  P.hp.set(0, HIPS_Y, 0);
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
function poseFoot(P, { fm, F, ph, sp, t, vy, rope, ledge }) {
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
    qe(P.q[ua(n)], -0.2, 0, sg * 1.35); qe(P.q[fa(n)], -0.25, 0, 0); qe(P.q[hand(n)], -0.4, 0, sg * 0.6);
    qe(P.q[HEAD], -0.15, (F.wallSide ?? 1) * -0.25, 0);
    return P;
  }
  if (fm === 'air') {
    poseAir(P, vy, t);
    if (F.super > 0.25 && vy > -2) blendPose(P, P, poseSuper(_super), smooth(0.25, 0.6, F.super) * smooth(-2, 3, vy));
    if (F.flip > 0) blendPose(P, P, poseTuck(_tuck), Math.sin(PI * clamp(F.flip * 1.25, 0, 1)));
    return P;
  }
  // ground: locomotion, the charge crouch, and a squash on landing (a heavy one after a big fall)
  poseLoco(P, ph, sp, t);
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
  P.hp.set(0, 0.95, 0);
  qe(P.q[0], 0.04, -0.15, 0); qe(P.q[1], 0.14, -0.32, 0); qe(P.q[2], -0.12, 0.2, 0);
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
