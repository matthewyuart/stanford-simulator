// Player avatar for the Stanford map: a low-poly student in a hoodie with a backpack, and the bike they ride.
// Both are one SkinnedMesh each, sharing one small ShaderMaterial that does the project's painted sun/half-tone/shade
// split + shadow + fog, so the pair costs 2 draw calls (+2 in the shadow pass; +1 for the contact shadow under the
// feet). The student is built in code from a few faceted, flat-shaded pieces: rigid limbs that overlap at a ball
// in each joint (so a bent knee or elbow never opens a gap), a torso that bends with the spine.
//
// The motion is not invented here. Standing, walking, running, sprinting, the jump and the landing are keyframe
// tables measured from animation clips (see "motion data" below) and played back joint for joint; how they are
// mixed by speed and kept in step with the ground follows the same demo's animator.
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

// What a seed wears. Seed 11 is the player: the cardinal hoodie, blue jeans, white sneakers. Everyone else gets
// their own mix, so a campus of online players isn't a campus of clones.
function lookOf(seed) {
  if (seed === 11) return { skin: '#dba67c', hair: '#2a1f19', style: 0, hoodie: '#9a1a1f', pants: '#33568a', pack: '#39424e', shoe: '#f2f1ec' };
  const r = rng(seed * 7919 + 13), pick = a => a[Math.floor(r() * a.length)];
  return { skin: pick(SKINS), hair: pick(HAIRS), style: Math.floor(r() * 3), hoodie: pick(HOODIES), pants: pick(PANTS), pack: pick(PACKS), shoe: pick(SHOES) };
}

// ---------------------------------------------------------------- material (shared by rider + bike)
// aTex picks the surface: 0 cloth / metal / rubber, 2 skin, 3 hair.
const VS = /* glsl */`
#include <common>
#include <skinning_pars_vertex>
attribute vec3 aCol; attribute float aTex;
varying vec3 vWorld, vN, vCol; varying float vTex, vLY;
void main(){
  vCol = aCol; vTex = aTex; vLY = position.y;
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
uniform vec3 uLightDir, uShadeColor, uSunTint; uniform float uShade, uShadeScale;
varying vec3 vWorld, vN, vCol; varying float vTex, vLY;
void main(){
  vec3 col = vCol;
  if (distance(vWorld, cameraPosition) < 0.3) discard;        // camera pushed into the body: don't fill the lens
  col *= 0.93 + 0.07 * smoothstep(0.0, 1.75, vLY);             // soft head-to-toe gradient
  vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
  if (uShade > 0.) {
    // Painted in three mixes, as the world is: light, half-tone, shade. The shade keeps the cloth's hue (cardinal
    // stays red) with the cool sky borrowed into it; skin turns warm instead. Each facet takes one of them whole.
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
    // a rim of sun on the facets that turn toward it, and the sky's cool edge on the shade side
    float fr = 1.0 - max(dot(n, V), 0.0);
    float rim = smoothstep(0.58, 0.8, fr) * smoothstep(-0.25, 0.3, d) * sh;
    col += (sunlit * 0.3 + uSunTint * 0.04) * rim * (0.55 + 0.3 * hair + 0.2 * skin);
    col += uShadeColor * 0.09 * smoothstep(0.68, 0.92, fr) * (1.0 - t1) * uShade;
  }
  gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
}`;

let MAT = null;
function avatarMat() {
  if (MAT) return MAT;
  MAT = new THREE.ShaderMaterial({
    vertexShader: VS, fragmentShader: FS(), side: THREE.DoubleSide,
    uniforms: { ...U, uShadeScale: { value: 0.35 } },
  });
  return MAT;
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
const strip = (a, b, w, th) => { // a flat band from a to b, w wide (along x), th thick
  const d = new V3().subVectors(b, a), len = d.length();
  return new THREE.BoxGeometry(w, len, th).applyMatrix4(_m4.compose(new V3().addVectors(a, b).multiplyScalar(0.5), new Q().setFromUnitVectors(new V3(0, 1, 0), d.normalize()), new V3(1, 1, 1)));
};
const v = (x, y, z) => new V3(x, y, z);
const sgnPow = (c, p) => Math.sign(c) * Math.pow(Math.abs(c), p);

class Rig {
  constructor(flat = false) { this.parts = []; this.bones = []; this.at = []; this.flat = flat; }
  bone(name, parent, x, y, z) { // bind pose has identity rotations, so local = world - parent world
    const b = new THREE.Bone(); b.name = name;
    const p = parent ? this.at[this.bones.indexOf(parent)] : v(0, 0, 0);
    b.position.set(x - p.x, y - p.y, z - p.z); b.userData.rest = b.position.clone();
    parent?.add(b); this.bones.push(b); this.at.push(v(x, y, z));
    return b;
  }
  // a rigid part: every vertex follows one bone
  add(g, bone, col, tex = 0) {
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && (this.flat || k !== 'normal')) g.deleteAttribute(k);
    if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
    const n = g.attributes.position.count, c = new THREE.Color(col), bi = this.bones.indexOf(bone);
    const C = new Float32Array(n * 3), S = new Float32Array(n * 4), W = new Float32Array(n * 4), X = new Float32Array(n);
    for (let i = 0; i < n; i++) { C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b; S[i * 4] = bi; W[i * 4] = 1; X[i] = tex; }
    g.setAttribute('aCol', new THREE.BufferAttribute(C, 3)); g.setAttribute('skinIndex', new THREE.BufferAttribute(S, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4)); g.setAttribute('aTex', new THREE.BufferAttribute(X, 1));
    this.parts.push(g);
  }
  // A faceted prism through rings [y, rx, rz, cz, cx, colour, bone, bone2, t]: n sides, each ring an n-gon (a
  // superellipse: e = 2 round, higher = boxier) about (cx, y, cz); the ends are capped. A ring may name its own
  // colour and bone (or two bones and the second one's share: the torso bends with the spine that way).
  // m: an optional matrix for prisms that do not run along y.
  loft(n, rings, { e = 2, off = 0, bone = null, col = '#888', tex = 0, m = null } = {}) {
    const R = rings.length, N = R * n + 2, P = new Float32Array(N * 3), C = new Float32Array(N * 3), S = new Float32Array(N * 4), W = new Float32Array(N * 4), X = new Float32Array(N).fill(tex), idx = [], c = new THREE.Color(), pe = 2 / e, p = v();
    const put = (k, x, y, z, r) => {
      p.set(x, y, z); if (m) p.applyMatrix4(m);
      P[k * 3] = p.x; P[k * 3 + 1] = p.y; P[k * 3 + 2] = p.z; c.set(r[5] ?? col); C[k * 3] = c.r; C[k * 3 + 1] = c.g; C[k * 3 + 2] = c.b;
      const t = r[7] ? clamp(r[8] ?? 0.5, 0, 1) : 0; S[k * 4] = this.bones.indexOf(r[6] ?? bone); W[k * 4] = 1 - t;
      if (t > 0) { S[k * 4 + 1] = this.bones.indexOf(r[7]); W[k * 4 + 1] = t; }
    };
    rings.forEach((r, j) => { for (let i = 0; i < n; i++) { const a = (i + off) / n * 2 * PI; put(j * n + i, (r[4] ?? 0) + r[1] * sgnPow(Math.cos(a), pe), r[0], (r[3] ?? 0) + r[2] * sgnPow(Math.sin(a), pe), r); } });
    for (let j = 0; j < R - 1; j++) for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + (i + 1) % n, cc = a + n, d = b + n; idx.push(a, cc, b, b, cc, d); }
    const r0 = rings[0], r1 = rings[R - 1], k0 = R * n, k1 = k0 + 1;
    put(k0, r0[4] ?? 0, r0[0], r0[3] ?? 0, r0); put(k1, r1[4] ?? 0, r1[0], r1[3] ?? 0, r1);
    for (let i = 0; i < n; i++) { idx.push(k0, i, (i + 1) % n); idx.push(k1, (R - 1) * n + (i + 1) % n, (R - 1) * n + i); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aCol', new THREE.BufferAttribute(C, 3));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(S, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4)); g.setAttribute('aTex', new THREE.BufferAttribute(X, 1));
    g.setIndex(idx); this.parts.push(g);
  }
  build() {
    let g = mergeGeometries(this.parts);
    if (this.flat) { const f = g.toNonIndexed(); g.dispose(); g = f; g.computeVertexNormals(); } // one normal per facet
    const mesh = new THREE.SkinnedMesh(g, avatarMat());
    mesh.add(this.bones[0]); mesh.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton(this.bones));
    mesh.frustumCulled = false;
    for (const p of this.parts) p.dispose();
    return mesh;
  }
}

// ---------------------------------------------------------------- the student (1.74 m)
// Low-poly on purpose, with an adult's real proportions: head 23 cm tall and 15.5 wide (7.5 heads to the body),
// shoulders 42 cm, hips 33, hip joints at 0.90 m and the crotch at 0.80, arms to mid-thigh, sneakers 27 x 10 cm with
// the ankle 8 cm up. A close faceted cap of hair and two dot eyes (nothing else on the face), a boxy hoodie,
// straight jeans, mitten hands, a small backpack.
//
// The trunk and hips are the motion data's own skeleton (the oil-paint demo's "starter man") at 0.9 of its size;
// the legs are a person's (his ankle is 15 cm up), and the clips are fitted to them when the tables are made.
const POSE_BONES = ['hips', 'torso', 'head', 'uArmL', 'fArmL', 'uArmR', 'fArmR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR', 'chest', 'neck', 'handL', 'handR'];
const LEG = [0.40, 0.42], ARM = [0.28, 0.26];
const HIPS_Y = 0.95, HIPW = 0.08, HIPJ = 0.05, SPINE = 0.055, CHEST = 0.238, SHOULDER = [0.165, 0.177]; // bone offsets (IK walks this chain)
const FOOT_H = 0.08, BALL = [0.028, 0.125];        // ankle above the sole; the toes' hinge: height, and how far ahead of the ankle
const KNEE_Y = FOOT_H + LEG[1], HIP_Y = KNEE_Y + LEG[0], SHO_Y = HIPS_Y + SPINE + CHEST + SHOULDER[1], ELB_Y = SHO_Y - ARM[0], WR_Y = ELB_Y - ARM[1];

function buildStudent(seed, lo = false) {
  const L = lookOf(seed), R = new Rig(true), B = {};
  const { skin, hair } = L, N8 = lo ? 5 : 8, N6 = lo ? 4 : 6;
  B.root = R.bone('root', null, 0, 0, 0);
  B.hips = R.bone('hips', B.root, 0, HIPS_Y, 0);
  B.torso = R.bone('torso', B.hips, 0, HIPS_Y + SPINE, 0);
  B.chest = R.bone('chest', B.torso, 0, HIPS_Y + SPINE + CHEST, 0);
  B.neck = R.bone('neck', B.chest, 0, 1.46, 0);
  B.head = R.bone('head', B.neck, 0, 1.52, 0);
  B.hair = R.bone('hair', B.head, 0, 1.62, 0);
  B.hoodUp = R.bone('hoodUp', B.head, 0, 1.62, 0);
  B.hoodDown = R.bone('hoodDown', B.chest, 0, 1.44, -0.1);
  B.glider = R.bone('glider', B.root, 0, 1.96, 0.04);
  for (const [s, k] of [[1, 'L'], [-1, 'R']]) {
    B['uArm' + k] = R.bone('uArm' + k, B.chest, SHOULDER[0] * s, SHO_Y, 0);
    B['fArm' + k] = R.bone('fArm' + k, B['uArm' + k], SHOULDER[0] * s, ELB_Y, 0);
    B['hand' + k] = R.bone('hand' + k, B['fArm' + k], SHOULDER[0] * s, WR_Y, 0);
    B['thigh' + k] = R.bone('thigh' + k, B.hips, HIPW * s, HIP_Y, 0);
    B['shin' + k] = R.bone('shin' + k, B['thigh' + k], HIPW * s, KNEE_Y, 0);
    B['foot' + k] = R.bone('foot' + k, B['shin' + k], HIPW * s, FOOT_H, 0);
    B['toe' + k] = R.bone('toe' + k, B['foot' + k], HIPW * s, BALL[0], BALL[1]);
  }
  const X = THREE.BoxGeometry, ball = (r, x, y, z) => T(new THREE.IcosahedronGeometry(r, 0), x, y, z);
  const HD = L.hoodie, HDK = shade(HD, 0.78), PT = L.pants, CUFF = mixHex(PT, '#dfe6ee', 0.35);
  const PK = L.pack, PKD = shade(PK, 0.72), PKL = mixHex(PK, '#ffffff', 0.14);
  const SH = L.shoe, SOLE = lum(SH) > 0.6 ? '#cfc8b8' : '#efece4';

  // ---- jeans: the seat, then thigh and shin as rigid prisms that share a ball at the knee
  R.loft(N8, [[0.78, 0.07, 0.075], [0.83, 0.155, 0.1], [0.94, 0.16, 0.105]], { e: 3, bone: B.hips, col: PT });
  for (const [s, k] of [[1, 'L'], [-1, 'R']]) {
    const x = HIPW * s, th = B['thigh' + k], sh = B['shin' + k], ft = B['foot' + k], toe = B['toe' + k];
    R.loft(N6, [[KNEE_Y - 0.02, 0.055, 0.06, 0, x], [KNEE_Y + 0.05, 0.062, 0.068, 0, x], [HIP_Y - 0.08, 0.08, 0.088, 0, x], [HIP_Y + 0.02, 0.074, 0.082, 0, x], [HIP_Y + 0.06, 0.04, 0.045, 0, x]], { bone: th, col: PT, off: 0.5 });
    R.add(ball(0.064, x, KNEE_Y, 0.004), sh, PT);
    R.loft(N6, [[0.1, 0.04, 0.045, 0, x], [0.11, 0.049, 0.053, 0, x, CUFF], [0.15, 0.049, 0.053, 0, x, CUFF], [0.151, 0.044, 0.049, 0, x], [0.33, 0.056, 0.066, -0.006, x], [KNEE_Y - 0.03, 0.057, 0.062, 0, x], [KNEE_Y + 0.02, 0.05, 0.054, 0, x]], { bone: sh, col: PT, off: 0.5 });
    // sneakers (27 cm): a sole and a low upper; the toe box is its own piece and hinges at the ball of the foot, so
    // the heel can lift while the toes stay flat on the ground
    const along = new THREE.Matrix4().set(1, 0, 0, x, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1); // a prism along z: ring "y" is z, ring z is height
    const shoe = (sec, bone) => { // sections [z, half-width, top]; the sole below, the upper above
      R.loft(4, sec.map(([z, w]) => [z, w + 0.003, 0.0125, 0.0125]), { e: 6, off: 0.5, bone, col: SOLE, m: along });
      R.loft(N6, sec.map(([z, w, top]) => [z, w, (top - 0.022) / 2, 0.022 + (top - 0.022) / 2]), { e: 3, bone, col: SH, m: along });
    };
    shoe([[-0.07, 0.03, 0.06], [-0.055, 0.042, 0.108], [0.02, 0.046, 0.108], [0.06, 0.048, 0.076], [BALL[1] + 0.004, 0.05, 0.06]], ft);
    shoe([[BALL[1] - 0.025, 0.046, 0.052], [BALL[1], 0.05, 0.058], [0.175, 0.047, 0.05], [0.2, 0.034, 0.036]], toe);
  }

  // ---- hoodie: one prism from the hem to the collar, bending with the spine; a pocket; the hood lying on the back
  const hb = B.hips, tb = B.torso, cb = B.chest;
  R.loft(N8, [[0.865, 0.155, 0.104, 0.002, 0, HDK, hb], [0.875, 0.168, 0.114, 0.002, 0, HDK, hb], [0.915, 0.168, 0.114, 0.002, 0, HDK, hb], [0.916, 0.163, 0.111, 0.002, 0, HD, hb],
    [1.0, 0.158, 0.109, 0.002, 0, HD, hb, tb, 0.6], [1.12, 0.152, 0.106, 0, 0, HD, tb], [1.24, 0.154, 0.108, -0.002, 0, HD, tb, cb, 0.7], [1.37, 0.156, 0.104, -0.004, 0, HD, cb],
    [1.435, 0.12, 0.086, -0.006, 0, HD, cb], [1.475, 0.062, 0.06, -0.006, 0, HDK, cb]], { e: 3.2, off: 0.5, col: HD });
  if (!lo) R.add(T(new X(0.18, 0.1, 0.02), 0, 1.03, 0.104), tb, shade(HD, 0.9));                        // kangaroo pocket
  R.loft(N6, [[1.37, 0.08, 0.028, -0.108], [1.42, 0.112, 0.052, -0.115], [1.475, 0.092, 0.045, -0.095], [1.495, 0.045, 0.028, -0.08]], { bone: B.hoodDown, col: HD });
  // hood, up (only when toggled): a faceted shell over the head and the hair, the face left open
  if (!lo) R.loft(N8, [[1.49, 0.085, 0.055, -0.055], [1.57, 0.1, 0.086, -0.03], [1.66, 0.102, 0.109, -0.012], [1.725, 0.09, 0.099, -0.014], [1.77, 0.045, 0.055, -0.02]], { e: 2.4, off: 0.5, bone: B.hoodUp, col: HD });

  // ---- arms: sleeve prisms sharing a ball at the elbow, a round shoulder, a ribbed cuff, mitten hands
  for (const [s, k] of [[1, 'L'], [-1, 'R']]) {
    const x = SHOULDER[0] * s, uA = B['uArm' + k], fA = B['fArm' + k], hd = B['hand' + k];
    R.add(ball(0.058, x - 0.004 * s, SHO_Y - 0.006, 0), uA, HD);
    R.loft(N6, [[ELB_Y - 0.01, 0.043, 0.046, 0, x], [SHO_Y - 0.06, 0.05, 0.055, 0, x], [SHO_Y + 0.02, 0.044, 0.048, 0, x]], { bone: uA, col: HD, off: 0.5 });
    R.add(ball(0.049, x, ELB_Y, -0.002), fA, HD);
    R.loft(N6, [[WR_Y + 0.005, 0.034, 0.038, 0, x, HDK], [WR_Y + 0.012, 0.041, 0.045, 0, x, HDK], [WR_Y + 0.045, 0.041, 0.045, 0, x, HDK], [WR_Y + 0.046, 0.039, 0.043, 0, x], [ELB_Y - 0.02, 0.044, 0.048, 0, x], [ELB_Y + 0.02, 0.038, 0.042, 0, x]], { bone: fA, col: HD, off: 0.5 });
    R.loft(N6, [[WR_Y - 0.175, 0.012, 0.022, 0.004, x], [WR_Y - 0.14, 0.018, 0.04, 0.004, x], [WR_Y - 0.06, 0.02, 0.042, 0.002, x], [WR_Y + 0.012, 0.018, 0.028, 0, x]], { e: 3, bone: hd, col: skin, tex: 2 });
    if (!lo) R.add(T(new X(0.018, 0.05, 0.02), x - 0.004 * s, WR_Y - 0.07, 0.046, 1, 1, 1, -0.35), hd, skin, 2); // thumb
  }

  // ---- neck and head: a faceted head at life size; two dot eyes and nothing else on the face
  R.loft(N6, [[1.4, 0.05, 0.052, -0.004], [1.545, 0.046, 0.05, 0.004]], { bone: B.neck, col: shade(skin, 0.9), tex: 2 });
  R.loft(N8, [[1.512, 0.036, 0.04, 0.02], [1.545, 0.062, 0.075, 0.012], [1.6, 0.076, 0.093, 0.004], [1.665, 0.078, 0.097, 0], [1.715, 0.068, 0.086, -0.004], [1.74, 0.038, 0.046, -0.006]],
    { e: 2.5, off: 0.5, bone: B.head, col: skin, tex: 2 });
  if (!lo) for (const s of [1, -1]) R.add(T(new X(0.013, 0.018, 0.008), 0.029 * s, 1.635, 0.092), B.head, EYE);
  // hair: a close cap over the crown and the back of the head with a short slab of fringe; by style a longer back
  // or a ponytail
  const HR = hair, HRD = shade(hair, 0.85), hb2 = B.hair, low = L.style === 1 ? 1.54 : 1.585;
  R.loft(N8, [[low, 0.074, 0.045, -0.062, 0, HRD], [1.625, 0.084, 0.07, -0.036, 0, HRD], [1.675, 0.086, 0.102, -0.004], [1.725, 0.077, 0.094, -0.006], [1.76, 0.04, 0.05, -0.012]],
    { e: 2.5, off: 0.5, bone: hb2, col: HR, tex: 3 });
  R.add(T(new X(0.135, 0.035, 0.022), 0.006, 1.698, 0.089, 1, 1, 1, -0.2, 0, 0.08), hb2, HR, 3);       // fringe, swept a little to one side
  if (L.style === 2) R.loft(N6, [[1.53, 0.01, 0.01, -0.15], [1.58, 0.028, 0.026, -0.152], [1.66, 0.032, 0.03, -0.132], [1.7, 0.02, 0.02, -0.105]], { bone: hb2, col: HR, tex: 3 });

  // ---- backpack: a bevelled box with a front pocket; two straps over the shoulders
  R.loft(N8, [[1.03, 0.085, 0.045, -0.165], [1.06, 0.108, 0.06, -0.168], [1.3, 0.108, 0.06, -0.168], [1.355, 0.085, 0.045, -0.16]], { e: 4, off: 0.5, bone: cb, col: PK });
  R.add(T(new X(0.15, 0.11, 0.028), 0, 1.13, -0.235), cb, PKL);
  if (!lo) for (const s of [1, -1]) {
    const pts = [[0.095, 1.36, -0.118], [0.1, 1.452, -0.03], [0.102, 1.44, 0.055], [0.106, 1.36, 0.105], [0.118, 1.14, 0.111]];
    for (let i = 0; i < pts.length - 1; i++) R.add(strip(v(pts[i][0] * s, pts[i][1], pts[i][2]), v(pts[i + 1][0] * s, pts[i + 1][1], pts[i + 1][2]), 0.034, 0.012), cb, PKD);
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
  B.hoodUp.scale.setScalar(1e-4); B.glider.scale.setScalar(1e-4);
  castFromFeet(mesh);
  return { mesh, B, skin, hair, look: L, tris: mesh.geometry.attributes.position.count / 3 };
}

// The sun's depth map compares with a bias worth about 1.1 m along the light (kit.js komoSolid: 0.0008 of the sun
// camera's 1399 m range), so anything within that of the ground it stands on casts nothing: only the head and
// shoulders did, as a sliver a metre from the feet. In the depth pass alone the mesh is therefore drawn that far
// toward the sun (same place in the map, nearer in depth), which cancels the bias: a whole body-shaped shadow,
// attached at the feet. (The body's own lookup starts 0.55 m toward the sun, so it still never shades itself.)
function castFromFeet(mesh) {
  let saved = 0, sx = 0, sy = 0, sz = 0;
  mesh.onBeforeRender = (r, s, cam) => {
    if (cam !== window.triton?.sunMaps?.()?.cam) return;
    const e = mesh.matrixWorld.elements, L = U.uLightDir.value, d = (cam.far - cam.near) * (U.uShadowBias?.value ?? 0.0008) * 0.5;
    sx = e[12]; sy = e[13]; sz = e[14]; saved = 1; e[12] += L.x * d; e[13] += L.y * d; e[14] += L.z * d;
  };
  mesh.onAfterRender = () => { if (saved) { const e = mesh.matrixWorld.elements; e[12] = sx; e[13] = sy; e[14] = sz; saved = 0; } };
}

// ---------------------------------------------------------------- the bike (commuter / road hybrid)
// Bike-local frame: +z forward, origin on the ground midway between the tyre contacts.
const WR = 0.335, HUB = 0.51, SEAT = 0.185; // SEAT: the rider's hips bone above the saddle
function bikeGeom() {
  const RH = v(0, WR, -HUB), FH = v(0, WR, HUB), BBp = v(0, 0.28, -0.08);
  const seatDir = v(0, Math.sin(1.274), -Math.cos(1.274)); // 73 degree seat tube
  const ankleLow = v(0, BBp.y - 0.17 + 0.011 + FOOT_H, BBp.z - BALL[1] + 0.02); // ankle with the pedal at the bottom, the ball of the foot on it
  let s = 0.4, S;
  for (; s < 1; s += 0.005) { // saddle height: leg 96% straight at the bottom of the stroke
    S = BBp.clone().addScaledVector(seatDir, s).add(v(0, 0.035, 0));
    if (Math.hypot(S.y + SEAT - HIPJ - ankleLow.y, S.z + 0.03 - ankleLow.z) >= 0.96 * (LEG[0] + LEG[1])) break;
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
  const mesh = R.build(); castFromFeet(mesh);
  B.kickUp = new Q().setFromUnitVectors(kd, v(0.03, 0.12, -1).normalize());
  return { mesh, B, G, parkRoll: -th };
}

// ---------------------------------------------------------------- posing
const _E = new THREE.Euler();
const qe = (q, x, y, z, o = 'XYZ') => q.setFromEuler(_E.set(x, y, z, o));
// A pose: the POSE_BONES rotations, the hips' position, and the toes' bend L/R (radians, negative = toes up
// against the ground at push-off). x[2], x[3] are spare (they were the fingers' curl; the hands are mittens now).
const newPose = () => ({ q: POSE_BONES.map(() => new Q()), hp: v(0, HIPS_Y, 0), x: new Float32Array(4) });
function blendPose(out, a, b, w) {
  for (let i = 0; i < out.q.length; i++) out.q[i].copy(a.q[i]).slerp(b.q[i], w);
  for (let i = 0; i < 4; i++) out.x[i] = a.x[i] + (b.x[i] - a.x[i]) * w;
  out.hp.lerpVectors(a.hp, b.hp, w);
  return out;
}
const hands = P => { P.x[0] = P.x[1] = 0; };
const _ax = v(1, 0, 0);
function applyPose(B, bones, P) {
  for (let i = 0; i < bones.length; i++) bones[i].quaternion.copy(P.q[i]);
  B.hips.position.copy(P.hp);
  B.toeL.quaternion.setFromAxisAngle(_ax, P.x[0]); B.toeR.quaternion.setFromAxisAngle(_ax, P.x[1]);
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
function ik2(S, Tg, pole, L1, L2, Qp, qa, qb, zSign, wbOut, reach = 0.999) {
  _d.subVectors(Tg, S); let dist = _d.length(); _d.divideScalar(dist || 1);
  dist = clamp(dist, Math.abs(L1 - L2) + 0.03, (L1 + L2) * reach);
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

// Indices into POSE_BONES. Bones hang along local -Y and face +Z; +X rotation swings a limb back (or bends a knee),
// +Z raises the left arm outward (-Z the right one).
const HIPS = 0, SPN = 1, HEAD = 2, UA = 3, FA = 4, TH = 7, SH = 8, FT = 9, CHS = 13, NECK = 14, HAND = 15;
const ua = k => UA + k * 2, fa = k => FA + k * 2, th = k => TH + k * 3, sh = k => SH + k * 3, ft = k => FT + k * 3, hand = k => HAND + k;

// ---------------------------------------------------------------- motion data
// SOURCE. The tables below are clips of the "starter man" in blendi's oil-paint demo (https://patch.gg/blendi/oil-paint,
// commit f376c6e; code MIT, character and clips CC0 1.0): `Walk`, `Jump_Start`, `Jump_Loop`, `Jump_Land` from
// Quaternius' Universal Animation Library (CC0); `Run` and `AM_Idle` Patch's own (CC0). A small script read them out
// of public/figure/starter-man-clips.glb: for each key it poses the demo's skeleton and writes down, per POSE_BONES
// bone, the rotation that puts our segment along theirs (Euler XYZ, degrees, three per key), the hips' place (hp, mm)
// and the toes' bend (toe: L,R degrees). Trunk, hips and arms are theirs at 0.9 size. The legs are ours (an ankle
// 8 cm up, not their 15): each ankle is placed where it would ride inside their foot and the knee is solved as a pure
// hinge between hip and ankle, folding the way their knee points (so a knee can only fold backwards). Loops start
// at the left foot's strike. Baked in, as the demo's animator does at run time (src/figure/animator.js):
// applyPosture (upper spine opened 8.1 degrees), uprightTrunk (the Run's 20 degree lean held to 11), evenSpine.
//
// FITTED TO A PERSON'S GAIT when baked (nothing below is changed at run time):
//   Stride. Run: the starter man's own stride at full size, 3.67 m, so 5.5 m/s is 180 steps/min (his cadence).
//     Walk: the clip strolls (1.25 m strides, 90 steps/min, 0.94 m/s); its strides are lengthened to 1.40 m, so the
//     game's 1.6 m/s walk is 137 steps/min (a brisk walk; longer strides overreach these legs).
//   No slide. Through each stance the point of the sole that is on the ground (heel, then ball, then toe tip) is
//     moved back at exactly stride/cycle and not sideways (corrections up to 4.7 cm run, 17 cm walk, eased out
//     over the swing).
//   The Walk's knees. As keyed (by hand, by Quaternius) it carries them 15-25 degrees more bent than a person: 14-35
//     in stance, 88 in swing. Normal walking (table T3 of pmc.ncbi.nlm.nih.gov/articles/PMC555760; the same figures
//     as Winter's normative data): about 20 in loading, near straight in mid-stance, 60 in early swing, toe-off at
//     60-62% of the cycle. So: the swing foot is carried at a fifth of its clearance, the hips 1 cm higher with
//     0.8 of their bob and never further from a planted ankle than the leg reaches, and the trailing leg is let go
//     at 56-62% of the cycle instead of the clip's 69%. Result (left knee): 18-24 loading, 8 mid-stance, 30 as the
//     other heel strikes, straight at toe-off, 70 at the top of the swing; hips bob 5 cm (90.1 to 95.3).
//   The Run is as made, bar the stride: knee 32 at the strike, 24 mid-stance, 120 at the top of the swing; each
//     foot down 17% of the cycle, the rest flight. People: toe-off at 36-39% (Novacheck, "The biomechanics of
//     running", Gait & Posture 7, 1998), knee about 25 at the strike and 90 in swing (secondary summary,
//     taylorfrancis.com 9780203488300 ch. 34): so a light, quick runner's, with a high heel.
const IDLE = { n: 12, loop: true, T: 3.5, stride: 0, st: null,
  hp: [-32,950,-17, -8,951,-4, 33,947,15, 57,948,23, 53,945,25, 29,946,21, -2,947,9, -26,949,-10, -35,949,-18, -34,950,-18, -33,951,-17, -33,950,-17],
  toe: [-1,-4, -1,-4, -1,-5, -1,-26, -1,-4, -2,-2, -2,-2, -1,-2, -1,-3, -1,-3, -1,-3, -1,-3],
  hips: [1,-3,1, 1,-1,2, 2,3,2, 2,6,1, 2,5,2, 2,2,4, 2,0,3, 0,-5,2, 1,-6,2, 1,-5,1, 0,-4,1, 0,-4,1],
  torso: [-5,3,3, -5,3,2, -5,2,1, -4,0,0, -3,1,-2, -3,2,-4, -3,2,-4, -2,4,-2, -4,5,-1, -5,4,1, -5,3,2, -5,3,2],
  head: [-2,0,-1, -4,0,0, -4,0,-1, -4,0,1, -4,0,-3, -3,0,-1, -4,0,-2, -3,0,1, -5,0,-2, -3,0,-2, -2,0,-1, -2,0,-1],
  uArmL: [8,3,4, 6,1,4, 6,1,6, 5,1,6, 5,0,8, 5,1,9, 5,5,8, 5,5,7, 6,5,6, 7,4,5, 7,4,5, 8,3,4],
  fArmL: [0,0,0, 0,0,0, 0,0,0, 0,0,0, 0,0,0, 0,0,0, 0,0,0, 0,0,0, 0,0,0, -3,0,0, -3,0,0, -1,0,0],
  uArmR: [11,-8,-7, 10,-1,-7, 9,-3,-7, 8,-1,-6, 9,0,-5, 10,-4,-4, 10,-2,-4, 10,-8,-5, 10,-10,-6, 11,-8,-6, 11,-7,-7, 11,-8,-7],
  fArmR: [-16,0,0, -16,0,0, -16,0,0, -14,0,0, -15,0,0, -16,0,0, -17,0,0, -17,0,0, -15,0,0, -15,0,0, -16,0,0, -16,0,0],
  thighL: [-10.7,1.3,2.7, -10.4,0.2,-1.2, -11,3.1,-3.4, -11,-4.8,-5, -10.7,-7.1,-6.6, -10.1,0.5,-5.9, -10.7,1.1,-2.2, -9.5,2.8,0.9, -10.9,4.1,2.4, -11.3,4.6,2.9, -10.6,5.1,3.1, -10.6,4.3,2.9],
  shinL: [22.4,0,0, 21.9,0,0, 22.4,0,0, 22.5,0,0, 22.7,0,0, 22.3,0,0, 22.6,0,0, 22.5,0,0, 22.5,0,0, 22.5,0,0, 22.5,0,0, 22.5,0,0],
  footL: [-11.6,-0.4,-2.7, -11.9,1.3,-2.7, -13.1,-3.8,-1.8, -13.2,1.5,-0.8, -13.9,4.6,-0.9, -13,-0.5,-1.7, -12.6,-0.6,-2, -12.1,0.7,-2, -11.6,-0.2,-1.9, -11.4,-1.8,-2.3, -11.5,-3.1,-2.7, -11.6,-2.5,-2.6],
  thighR: [-11,7.4,0.3, -10.2,9.7,-2.9, -9.2,9.6,-5.7, -18.7,-3.3,-8.2, -9.5,-9,-10.1, -10.6,-6.1,-10.5, -10.7,-0.5,-5.7, -10.4,3,-2.3, -12,4.2,-0.9, -11.9,5.7,-0.2, -10.8,8.2,0.4, -10.9,8.7,0.4],
  shinR: [24.2,0,0, 24.5,0,0, 24.5,0,0, 41.3,0,0, 24.4,0,0, 24.7,0,0, 24.8,0,0, 24.6,0,0, 24.4,0,0, 24.2,0,0, 24.1,0,0, 24.3,0,0],
  footR: [-11.8,-6.7,-10.3, -12.3,-8.2,-10.9, -13.3,-10.1,-10.8, 0.8,-4.7,-7.1, -14.5,3.1,-1.9, -15.5,2.2,-1.2, -14.5,-1.8,-3.6, -12.9,-1.7,-4.6, -11.9,-2,-5.5, -11.8,-4.4,-6.7, -11.9,-7.3,-8.1, -11.9,-7.4,-9.2],
  chest: [-5,3,3, -5,3,2, -5,2,1, -4,0,0, -3,1,-2, -3,2,-4, -3,2,-4, -2,4,-2, -4,5,-1, -5,4,1, -5,3,2, -5,3,2],
  neck: [7,-1,1, 9,-1,2, 9,-1,2, 6,0,1, 7,0,2, 8,0,1, 8,0,2, 8,0,0, 11,0,1, 9,-1,2, 8,-1,2, 8,-1,2],
  handL: [-6,-2,4, 6,-1,3, 0,-2,4, -4,-2,4, 1,-2,4, 1,-2,3, -6,-3,0, -7,-2,0, -12,-2,-1, -10,-2,1, -6,-1,2, -6,-1,3],
  handR: [2,2,1, 5,-4,1, 4,-1,2, -1,0,1, 2,-1,0, 2,4,2, 3,0,-1, 5,3,0, 5,5,-1, 1,2,0, 1,2,1, 2,2,1],
};
const WALK = { n: 24, loop: true, T: 1, stride: 1.3, st: [0, 0.65, 0.5, 0.65],
  hp: [-24,904,-2, -16,903,-2, -5,907,-2, 8,915,-2, 18,926,-2, 23,935,-2, 27,941,-2, 31,943,-2, 34,938,-2, 36,930,-2, 36,920,-2, 34,910,-2, 32,904,-2, 24,903,-2, 12,907,-2, -1,915,-2, -11,926,-2, -16,935,-2, -21,941,-2, -24,943,-2, -27,938,-2, -28,930,-2, -28,920,-2, -27,910,-2],
  toe: [0,-15, 0,-17, 0,-13, 0,-4, 0,0, 0,0, -1,0, -3,0, -6,0, -10,0, -13,0, -17,0, -20,0, -25,0, -16,0, -1,-2, 0,-5, 0,-6, 0,-8, 0,-9, 0,-10, 0,-12, 0,-13, 0,-14],
  hips: [0,2,-2, 0,2,-2, 0,2,-2, 0,2,-2, 0,1,-1, 0,1,-1, 0,1,0, 0,0,0, 0,0,1, 0,0,1, 0,-1,1, 0,-1,2, 0,-1,2, 0,-2,2, 0,-2,2, 0,-2,2, 0,-1,1, 0,-1,1, 0,-1,0, 0,0,0, 0,0,-1, 0,1,-1, 0,1,-1, 0,1,-2],
  torso: [3,1,-1, 2,2,-1, 3,2,-1, 4,2,-1, 4,2,-1, 4,1,-1, 4,1,0, 4,1,0, 4,0,0, 3,0,0, 3,0,1, 3,-1,1, 2,-1,1, 2,-2,1, 3,-2,2, 4,-2,1, 4,-2,1, 4,-2,1, 4,-1,1, 4,-1,1, 4,-1,0, 3,-1,0, 3,0,0, 3,0,0],
  head: [6,0,2, 5,-1,2, 5,-2,2, 6,-2,2, 6,-2,1, 6,-1,1, 6,-1,0, 6,-1,0, 6,-1,-1, 6,0,-2, 6,0,-2, 6,0,-2, 6,1,-3, 5,1,-3, 5,2,-3, 4,2,-3, 6,2,-2, 6,2,-2, 7,1,-1, 7,1,-1, 7,1,0, 7,1,0, 7,0,1, 6,0,1],
  uArmL: [5,-2,8, 7,-4,9, 7,-6,10, 6,-5,9, 3,-4,7, 1,-4,6, -1,-3,5, -4,-2,4, -6,-1,3, -9,1,2, -11,2,1, -14,3,1, -16,4,1, -21,6,1, -23,8,1, -20,7,1, -14,6,1, -10,5,2, -7,4,2, -4,3,3, -2,2,4, 1,1,5, 2,0,6, 4,-1,7],
  fArmL: [-13,0,0, -13,0,0, -13,0,0, -12,0,0, -11,0,0, -11,0,0, -11,0,0, -11,0,0, -12,0,0, -12,0,0, -14,0,0, -15,0,0, -16,0,0, -16,0,0, -19,0,0, -23,0,0, -24,0,0, -19,0,0, -18,0,0, -16,0,0, -15,0,0, -14,0,0, -13,0,0, -13,0,0],
  uArmR: [-14,-3,-1, -20,-6,-1, -23,-8,-2, -20,-7,-2, -13,-5,-2, -10,-4,-3, -6,-3,-3, -3,-2,-4, -1,-1,-5, 2,0,-6, 3,1,-7, 5,2,-8, 6,3,-9, 7,4,-10, 8,5,-10, 7,5,-10, 4,5,-8, 3,4,-7, 1,3,-6, -1,3,-5, -4,2,-4, -6,1,-3, -9,-1,-2, -12,-2,-2],
  fArmR: [-15,0,0, -15,0,0, -18,0,0, -23,0,0, -24,0,0, -19,0,0, -17,0,0, -15,0,0, -14,0,0, -14,0,0, -13,0,0, -13,0,0, -12,0,0, -13,0,0, -13,0,0, -12,0,0, -11,0,0, -11,0,0, -11,0,0, -11,0,0, -11,0,0, -11,0,0, -13,0,0, -14,0,0],
  thighL: [-30.8,-0.5,3.2, -34.9,-2.4,2.6, -32.3,-1.5,2, -25.1,-0.5,0.9, -20,-0.2,-0.2, -14.2,-0.3,-0.9, -9,-0.6,-1.7, -5.3,-0.9,-2.5, -3.2,-0.9,-3.2, -1.8,-0.6,-3.8, 0.4,-0.3,-4.2, 3.7,-0.2,-4.5, 9.4,-0.3,-4.7, 17,-0.4,-4.4, 21.2,-0.3,-3.8, 7,0.2,-2.6, -3.1,0.2,-0.8, -9.7,0,0.2, -19.2,-0.5,1.3, -28,-1,2, -36.5,-1.7,2.5, -43.7,-2.1,2.9, -44.7,-2,3, -37.5,-1.2,3.2],
  shinL: [16.7,0,0, 35.7,0,0, 36.4,0,0, 27.2,0,0, 24.9,0,0, 21.3,0,0, 18.6,0,0, 18.7,0,0, 21.7,0,0, 26.3,0,0, 29.2,0,0, 30.1,0,0, 26.2,0,0, 17.9,0,0, 15.5,0,0, 43.6,0,0, 57.3,0,0, 62.3,0,0, 68.1,0,0, 72.3,0,0, 75.1,0,0, 72.4,0,0, 61.3,0,0, 36.7,0,0],
  footL: [6.5,-2.7,-1.4, -25.8,-0.9,-1.6, -21,-1.6,-0.7, -3,-1.5,0.6, -4.9,-0.9,1.2, -7.1,-0.4,1.5, -8.6,0.3,1.7, -10.5,1,1.7, -12.9,1.5,1.6, -15,1.6,1.2, -16.5,1.6,0.8, -16.6,1.6,0.1, -15.1,1.4,-0.6, -9.9,1,-1.9, -8,1.4,-1.4, -2,1.4,-0.7, 16.7,0.1,-1.4, 26.1,-0.7,-1.3, 34.1,-1.5,-1, 37.2,-2.1,-0.6, 32.8,-2.4,-0.6, 22.4,-2.6,-0.8, 13.1,-2.5,-1.1, 8.3,-2.5,-1.2],
  thighR: [14.6,0,4.1, 20.6,-0.3,3.9, 22.9,-0.2,3.1, 5.9,-0.5,1.6, -2.7,-0.2,0, -9.3,0,-0.9, -18.7,0.5,-1.9, -27.4,1.1,-2.7, -35.8,1.8,-3.2, -43,2.3,-3.5, -44.3,2.2,-3.7, -37.5,1.2,-3.9, -31,0.4,-3.9, -34.9,2,-3.3, -32.1,1.4,-2.6, -25.7,0.2,-1.5, -23,-0.3,-0.4, -18.6,-0.4,0.2, -14.2,-0.5,0.9, -10.2,-0.5,1.6, -6.6,-0.5,2.3, -3.2,-0.5,2.9, 0.9,-0.4,3.4, 6.4,-0.3,3.8],
  shinR: [17.1,0,0, 12.1,0,0, 13.1,0,0, 45.4,0,0, 56.9,0,0, 61.9,0,0, 67.8,0,0, 72,0,0, 75,0,0, 72.6,0,0, 61.8,0,0, 37.7,0,0, 17.7,0,0, 36.3,0,0, 36.6,0,0, 28.5,0,0, 30.5,0,0, 29.4,0,0, 28.4,0,0, 27.9,0,0, 28.4,0,0, 29.4,0,0, 28.9,0,0, 25.8,0,0],
  footR: [-16.3,-0.6,1.3, -16.1,-0.1,2.2, -10.3,-0.4,2.4, 0.8,-0.5,1.7, 16.8,0.7,1.2, 26.1,1.4,1, 33.9,2.1,0.7, 36.9,2.6,0.4, 32.3,3,0.6, 21.5,3,1.1, 12.2,2.8,1.5, 7.3,2.6,1.7, 5.7,2.7,1.8, -26.4,1.2,2.1, -21,1.9,1.2, -1.4,2.3,0, -3,1.8,-0.2, -4.9,1.3,-0.1, -6.6,0.8,0, -8.8,0.3,0.2, -11.4,-0.1,0.3, -14.2,-0.4,0.5, -16.6,-0.6,0.7, -17.7,-0.7,1],
  chest: [3,1,-1, 2,2,-1, 3,2,-1, 4,2,-1, 4,2,-1, 4,1,-1, 4,1,0, 4,1,0, 4,0,0, 3,0,0, 3,0,1, 3,-1,1, 2,-1,1, 2,-2,1, 3,-2,2, 4,-2,1, 4,-2,1, 4,-2,1, 4,-1,1, 4,-1,1, 4,-1,0, 3,-1,0, 3,0,0, 3,0,0],
  neck: [0,0,2, 0,-1,2, 0,-2,3, -1,-2,2, -1,-2,1, -1,-1,1, -1,-1,0, -1,-1,0, -1,0,0, -1,0,-1, 0,0,-1, 0,0,-2, 0,1,-2, 0,1,-3, 0,2,-3, -1,2,-3, -1,2,-2, -1,2,-2, -1,1,-1, -1,1,-1, -1,1,0, -1,1,0, 0,0,1, 0,0,1],
  handL: [6,0,0, 6,0,0, 6,0,0, 6,0,0, 5,0,0, 5,0,0, 5,0,0, 4,0,0, 4,0,0, 4,0,0, 4,0,0, 4,0,0, 4,0,0, 3,0,0, 5,0,0, 8,0,0, 9,0,0, 8,0,0, 8,0,0, 7,0,0, 7,0,0, 7,0,0, 6,0,0, 6,0,0],
  handR: [4,0,0, 3,0,0, 5,0,0, 8,0,0, 9,0,0, 8,0,0, 8,0,0, 7,0,0, 7,0,0, 7,0,0, 6,0,0, 6,0,0, 6,0,0, 6,0,0, 6,0,0, 6,0,0, 5,0,0, 5,0,0, 5,0,0, 5,0,0, 4,0,0, 4,0,0, 4,0,0, 4,0,0],
};
const JOG = { n: 20, loop: true, T: 0.667, stride: 1.86, st: [0, 0.188, 0.5, 0.183],
  hp: [-12,921,-2, -4,933,-7, 6,944,-11, 16,943,-12, 23,954,-10, 27,966,-9, 29,973,-7, 28,973,-3, 23,965,2, 17,950,5, 11,925,4, 4,932,0, -6,938,-4, -17,933,-6, -25,949,-8, -29,962,-9, -30,968,-9, -27,967,-6, -23,959,-2, -18,944,0],
  toe: [-12,9, -14,6, -16,3, -16,0, -13,-2, -7,-4, -1,-6, 5,-7, 9,-7, 11,-8, 12,-10, 11,-12, 10,-15, 7,-15, 4,-11, 2,-5, -1,2, -3,7, -6,10, -9,10],
  hips: [-2,-14,-1, -4,-7,-2, -5,2,-4, -3,9,-5, 0,15,-5, 3,19,-6, 4,21,-5, 4,19,-5, 3,15,-4, 2,10,-3, 0,5,-3, -2,0,-2, -4,-7,0, -3,-15,2, -1,-21,3, 1,-24,3, 3,-25,3, 3,-23,3, 2,-21,2, 0,-19,1],
  torso: [5,8,-4, 7,4,-2, 7,-1,0, 6,-7,2, 4,-11,3, 2,-15,4, 1,-17,4, 1,-16,5, 2,-14,5, 3,-11,4, 4,-7,4, 5,-3,2, 7,1,0, 6,7,-2, 5,11,-4, 3,14,-5, 2,15,-5, 1,15,-5, 2,14,-5, 4,12,-5],
  head: [-16,-1,-1, -17,-1,0, -17,-1,0, -15,-1,1, -13,-1,2, -11,-1,3, -10,-1,4, -10,-1,5, -10,-1,4, -11,-1,3, -13,-1,1, -15,-1,0, -16,-1,-2, -15,-1,-3, -13,-1,-4, -12,-1,-4, -11,-1,-3, -11,-1,-3, -12,-1,-2, -14,-1,-1],
  uArmL: [60,13,13, 46,10,15, 30,5,16, 16,1,16, 3,-3,16, -5,-5,16, -9,-6,15, -7,-7,16, 0,-8,15, 11,-8,15, 25,-7,15, 40,-4,15, 54,-1,14, 66,3,14, 75,7,14, 81,10,13, 84,11,13, 83,12,12, 79,13,12, 71,14,12],
  fArmL: [-93,0,0, -98,0,0, -101,0,0, -103,0,0, -104,0,0, -104,0,0, -104,0,0, -103,0,0, -102,0,0, -100,0,0, -99,0,0, -98,0,0, -95,0,0, -90,0,0, -86,0,0, -83,0,0, -82,0,0, -82,0,0, -84,0,0, -88,0,0],
  uArmR: [18,20,-19, 32,17,-19, 45,13,-19, 59,8,-19, 70,3,-20, 77,-1,-21, 81,-4,-21, 81,-6,-20, 77,-6,-20, 69,-5,-19, 58,-2,-19, 43,2,-19, 25,6,-18, 8,10,-17, -3,12,-16, -10,14,-15, -11,16,-15, -9,18,-16, -4,20,-17, 5,21,-18],
  fArmR: [-97,0,0, -95,0,0, -93,0,0, -89,0,0, -87,0,0, -85,0,0, -85,0,0, -85,0,0, -86,0,0, -88,0,0, -92,0,0, -96,0,0, -98,0,0, -99,0,0, -100,0,0, -100,0,0, -100,0,0, -100,0,0, -99,0,0, -98,0,0],
  thighL: [-21,3.1,3.1, -10.8,3.1,2.6, -5.8,3.9,4.6, -11.1,10.9,10.2, -20.1,14.2,16.8, -19.7,13.9,20.9, -5.6,3.5,15.3, 9.2,0,13.9, 12,0.2,12.7, 4.7,-0.5,9.7, -6.1,-0.6,6.1, -16.2,0.7,3.2, -26.4,2.4,1.8, -35.7,3.4,2.2, -41.2,3.7,3.2, -43.7,3.6,4.3, -43.1,3.3,5.2, -38.9,3.2,5.5, -32.7,3.4,5, -27.6,3.5,3.9],
  shinL: [35.6,0,0, 29.6,0,0, 30.8,0,0, 42.9,0,0, 59.9,0,0, 69.4,0,0, 65.9,0,0, 53.7,0,0, 52.8,0,0, 64.4,0,0, 78.4,0,0, 87.3,0,0, 92.9,0,0, 94.1,0,0, 88.2,0,0, 77.5,0,0, 64.1,0,0, 49.7,0,0, 38.8,0,0, 36.6,0,0],
  footL: [-14.6,9.6,-3.9, -12.7,3.2,-3.4, -10.7,-5.3,-2.3, -7,-19.8,3.1, 5,-27,16, 18.9,-23.5,27.4, 30.5,-10.9,19.4, 48.3,-5,13.8, 61.8,-1.3,11.2, 66.8,0.7,6.9, 65.2,0.3,1.9, 59.5,-1.1,-2.8, 49.2,-1.7,-7.2, 36.7,-0.4,-11, 24.4,3.5,-13.6, 13.7,8.8,-13.8, 5.2,13.4,-11.9, -1,16,-9, -6.1,16.1,-6.2, -11.9,13.8,-4.3],
  thighR: [-0.5,1.8,-6.2, -11.6,0.1,-1.4, -22.8,-2.4,1.4, -33.6,-4.3,1.6, -40.7,-5.3,0.6, -43.9,-5.5,-0.3, -43.5,-5.4,-0.8, -39.6,-5.2,-0.7, -33.6,-4.9,0, -27.1,-4.5,1.3, -20.8,-3.8,2.4, -11.5,-3,2.7, -5.6,-4.3,-0.1, -11.6,-17.8,-10.8, -16.7,-12,-13.7, -15.1,-12.9,-19.8, -0.6,-7.1,-19, 17.3,0.4,-15.5, 19.2,0.1,-14.6, 11.3,1.4,-11.2],
  shinR: [75.5,0,0, 85.4,0,0, 91.2,0,0, 92.2,0,0, 86.6,0,0, 75.9,0,0, 62.3,0,0, 48.4,0,0, 37.9,0,0, 33,0,0, 32.7,0,0, 30.1,0,0, 32.1,0,0, 46.6,0,0, 62,0,0, 69.1,0,0, 61.5,0,0, 44.9,0,0, 44.9,0,0, 59.1,0,0],
  footR: [63.2,-3.6,-6.8, 57.1,-2.9,-1.3, 47.3,-2.2,3.2, 35.6,-2.8,6.7, 24,-5.4,8.8, 13.8,-9.1,8.7, 6,-12,6.9, 0.6,-12.9,4.9, -3.3,-11.8,3.6, -6.7,-9.3,3, -9.8,-5.6,2.9, -10.5,-0.7,2.5, -10.4,7.3,1.3, -7,28.1,-7.3, 3.8,24.6,-17.1, 18.6,22.6,-29.1, 33.1,13.5,-26.6, 51.8,4.9,-16.8, 64.3,0.5,-15.8, 66.9,-2.7,-12.1],
  chest: [5,8,-4, 7,4,-2, 7,-1,0, 6,-7,2, 4,-11,3, 2,-15,4, 1,-17,4, 1,-16,5, 2,-14,5, 3,-11,4, 4,-7,4, 5,-3,2, 7,1,0, 6,7,-2, 5,11,-4, 3,14,-5, 2,15,-5, 1,15,-5, 2,14,-5, 4,12,-5],
  neck: [10,1,5, 10,1,4, 10,1,2, 11,1,0, 11,1,-2, 11,1,-4, 10,1,-6, 10,1,-6, 10,0,-6, 10,0,-5, 10,0,-4, 10,-1,-2, 9,-1,1, 10,-1,4, 11,-1,6, 12,0,7, 12,0,8, 12,1,8, 11,1,7, 11,1,6],
  handL: [-5,6,-1, -2,6,-3, 2,5,-6, 5,5,-9, 7,4,-11, 8,3,-10, 7,3,-9, 6,3,-10, 3,3,-11, 0,4,-13, -4,5,-13, -7,7,-12, -9,7,-10, -10,7,-7, -8,6,-4, -6,6,-2, -5,6,0, -5,6,1, -5,6,1, -6,6,1],
  handR: [4,-8,13, 1,-9,10, -1,-10,7, -3,-10,4, -5,-10,3, -7,-10,3, -9,-10,2, -10,-10,2, -10,-10,2, -9,-10,2, -8,-10,2, -5,-10,3, -2,-9,5, 0,-9,8, 0,-9,10, 1,-9,12, 2,-9,14, 5,-8,15, 7,-7,15, 6,-8,15],
};
const RUN = { n: 20, loop: true, T: 0.667, stride: 3.311, st: [0, 0.167, 0.5, 0.163],
  hp: [-11,916,-3, -2,936,-8, 8,944,-12, 17,943,-12, 24,956,-10, 28,967,-9, 29,974,-6, 27,972,-2, 22,963,3, 16,946,6, 10,920,4, 2,934,0, -8,936,-5, -19,932,-6, -26,951,-8, -30,964,-9, -30,968,-9, -27,966,-6, -22,957,-2, -17,941,0],
  toe: [-12,9, -15,6, -16,3, -16,0, -12,-3, -6,-5, 0,-6, 6,-7, 9,-7, 12,-8, 12,-10, 11,-13, 9,-15, 7,-15, 4,-11, 1,-4, -1,3, -4,8, -6,10, -9,10],
  hips: [-3,-13,-1, -5,-5,-2, -5,3,-4, -3,11,-5, 1,16,-5, 3,20,-6, 4,21,-5, 4,19,-5, 3,14,-4, 2,9,-3, 0,4,-3, -2,-1,-2, -4,-8,0, -3,-16,2, -1,-22,3, 1,-24,3, 3,-25,3, 3,-23,3, 2,-21,1, 0,-18,0],
  torso: [9,8,-4, 10,3,-2, 11,-2,0, 9,-7,3, 7,-12,4, 6,-15,5, 5,-17,5, 5,-16,5, 5,-14,5, 6,-11,5, 8,-7,4, 9,-2,2, 10,2,-1, 9,7,-3, 8,12,-5, 6,14,-6, 5,15,-6, 5,15,-6, 6,14,-6, 7,11,-5],
  head: [-16,-1,-1, -17,-1,0, -16,-1,0, -14,-1,1, -12,-1,2, -11,-1,4, -10,-1,4, -10,-1,5, -10,-1,4, -11,-1,3, -13,-1,1, -16,-1,-1, -16,-1,-3, -15,-1,-4, -13,-1,-4, -12,-1,-4, -11,-1,-3, -12,-1,-3, -12,-1,-2, -14,-1,-1],
  uArmL: [51,12,14, 37,9,16, 21,4,17, 7,0,17, -5,-3,17, -13,-5,17, -15,-6,17, -13,-7,17, -5,-7,17, 7,-7,16, 21,-6,15, 36,-3,15, 49,0,14, 61,4,14, 69,7,14, 75,9,13, 77,11,13, 76,12,13, 71,12,12, 63,13,12],
  fArmL: [-94,0,0, -99,0,0, -102,0,0, -103,0,0, -104,0,0, -104,0,0, -104,0,0, -103,0,0, -102,0,0, -100,0,0, -99,0,0, -98,0,0, -94,0,0, -89,0,0, -85,0,0, -82,0,0, -81,0,0, -82,0,0, -85,0,0, -89,0,0],
  uArmR: [13,19,-19, 27,16,-19, 41,12,-18, 54,7,-19, 65,3,-20, 72,0,-21, 75,-3,-21, 74,-5,-20, 69,-4,-20, 61,-3,-19, 49,0,-18, 33,3,-18, 15,7,-17, -1,10,-16, -12,12,-16, -17,14,-15, -18,16,-16, -15,18,-17, -9,20,-18, 0,20,-19],
  fArmR: [-97,0,0, -95,0,0, -92,0,0, -89,0,0, -86,0,0, -85,0,0, -85,0,0, -85,0,0, -86,0,0, -89,0,0, -93,0,0, -97,0,0, -99,0,0, -99,0,0, -100,0,0, -100,0,0, -100,0,0, -100,0,0, -99,0,0, -98,0,0],
  thighL: [-25.5,14.2,7.8, -11.3,12.7,5.7, 0.2,10.7,7, 5.3,8,9.9, 10.9,-0.3,11.4, 17.8,-6.6,12.1, 21.9,-9.3,12.2, 22.1,-9.9,11.4, 17.8,-8.6,9.7, 9.8,-5.9,7.6, -1.5,-1.9,6.2, -14.5,2.7,6.6, -28.5,6.7,9.1, -41.9,9.7,12.9, -53,11.4,16.7, -59.7,12.4,19.2, -61.5,13.4,19.9, -58.4,14.7,18.7, -50.9,15.9,15.8, -40.1,16,12],
  shinL: [33.7,0,0, 30.7,0,0, 28.7,0,0, 31.4,0,0, 39.9,0,0, 49.2,0,0, 60.8,0,0, 74.5,0,0, 89.1,0,0, 103.2,0,0, 114.4,0,0, 121.4,0,0, 121.9,0,0, 115.9,0,0, 105.1,0,0, 90.1,0,0, 73.9,0,0, 59.3,0,0, 47.8,0,0, 40.4,0,0],
  footL: [-8.7,-3.5,-3, -12.8,-8.2,-3.1, -13.9,-13.3,-2.8, -10.3,-16.8,-0.6, -3.6,-12.2,1.6, 4.9,-7.2,2, 13.1,-4.2,1.7, 19.5,-2.7,1, 23.6,-2,0.5, 25,-1.7,0.3, 24.6,-1.8,0.3, 22.1,-2.4,0.5, 19.6,-3,0.5, 16.8,-3.2,0.1, 13.5,-2.8,-0.5, 10.1,-1.9,-1.1, 6.4,-1.1,-1.6, 2.5,-0.6,-1.9, -1.4,-0.9,-2.1, -5.5,-1.9,-2.4],
  thighR: [4.8,7.4,-3.3, -8.9,1.4,-1.7, -23.7,-4.7,-2.6, -38.1,-9.4,-5.6, -50.2,-12,-9.3, -58.1,-13.2,-11.9, -60.6,-13.9,-12.6, -57.7,-14.7,-11.3, -50,-15.3,-8.2, -38.7,-14.8,-4.2, -23.4,-12.5,-0.4, -8.4,-8.9,0.9, 4.2,-4.9,-1.6, 10.4,-0.5,-6.3, 17.7,8.6,-9.1, 25.2,13.5,-11.3, 29.4,15.2,-12.3, 29.6,15.4,-11.8, 25.2,14.4,-9.7, 17,11.8,-6.5],
  shinR: [109.8,0,0, 117.5,0,0, 118.7,0,0, 113.7,0,0, 103.4,0,0, 89.4,0,0, 74.1,0,0, 60.1,0,0, 48.7,0,0, 40.6,0,0, 32.9,0,0, 29.4,0,0, 27.4,0,0, 30.5,0,0, 37.9,0,0, 45.8,0,0, 56.6,0,0, 69.6,0,0, 83.9,0,0, 98.2,0,0],
  footR: [24.1,-0.7,0.2, 20.7,-0.7,-0.1, 17.6,-0.5,-0.5, 14.4,-0.5,-0.7, 11.4,-0.7,-0.8, 8.6,-1,-0.8, 5.8,-1,-0.7, 2.9,-0.5,-0.5, 0,0.6,-0.1, -3.4,2.1,0.6, -6.5,4,1.4, -11.7,6.5,2.4, -14.3,9.4,2.6, -10.7,10.7,0.6, -3.5,4.9,-0.4, 6.1,1.5,0, 14.7,0.4,0.5, 21.1,0.2,0.8, 24.6,0,0.7, 25.2,-0.4,0.5],
  chest: [9,8,-4, 10,3,-2, 11,-2,0, 9,-7,3, 7,-12,4, 6,-15,5, 5,-17,5, 5,-16,5, 5,-14,5, 6,-11,5, 8,-7,4, 9,-2,2, 10,2,-1, 9,7,-3, 8,12,-5, 6,14,-6, 5,15,-6, 5,15,-6, 6,14,-6, 7,11,-5],
  neck: [8,1,5, 8,1,4, 8,1,2, 9,1,0, 9,1,-2, 9,1,-4, 8,1,-6, 8,1,-6, 8,0,-6, 8,0,-5, 8,0,-3, 7,0,-1, 7,-1,2, 8,-1,4, 9,-1,6, 10,0,7, 10,0,8, 9,0,7, 9,1,7, 8,1,6],
  handL: [-5,6,-1, -2,6,-3, 2,5,-6, 6,5,-10, 8,4,-11, 8,3,-10, 7,3,-9, 6,3,-10, 3,3,-11, -1,4,-13, -4,6,-13, -7,7,-12, -10,7,-9, -10,7,-6, -8,6,-4, -6,6,-1, -5,6,0, -5,6,1, -5,6,1, -6,6,1],
  handR: [4,-9,13, 1,-10,10, -2,-10,6, -4,-10,4, -5,-10,3, -7,-10,2, -9,-10,2, -10,-10,2, -10,-10,2, -9,-10,2, -7,-10,2, -5,-10,3, -2,-9,6, 0,-9,8, 0,-9,10, 1,-9,12, 3,-9,14, 5,-8,15, 7,-7,15, 6,-8,15],
};
const JUMP_UP = { n: 8, loop: false, T: 1.333, stride: 0, st: null,
  hp: [-14,563,-111, -34,918,-31, -39,925,-33, -37,923,-37, -34,919,-43, -32,915,-50, -30,913,-56, -29,911,-58],
  toe: [0,0, 0,0, 0,0, 0,0, 0,0, 0,0, 0,0, 0,0],
  hips: [6,-13,1, -25,-15,-9, -32,-17,-13, -31,-16,-12, -26,-14,-11, -21,-13,-9, -17,-12,-8, -15,-11,-8],
  torso: [25,1,1, 10,0,1, 30,-2,0, 31,-2,0, 28,-2,1, 24,-2,2, 20,-2,2, 18,-2,3],
  head: [-15,9,-2, 9,10,-3, 9,12,-8, 7,11,-8, 10,11,-8, 12,10,-8, 15,9,-7, 16,9,-7],
  uArmL: [-39,-5,25, 30,-13,32, -2,11,66, -25,19,77, -19,16,77, -9,13,75, 0,9,73, 5,8,72],
  fArmL: [-32,0,0, -51,0,0, -44,0,0, -33,0,0, -30,0,0, -29,0,0, -28,0,0, -28,0,0],
  uArmR: [-29,7,-37, 52,12,-55, -7,-12,-94, -23,-12,-101, -17,-13,-98, -8,-15,-92, 3,-15,-84, 9,-14,-80],
  fArmR: [-44,0,0, -69,0,0, -64,0,0, -54,0,0, -44,0,0, -36,0,0, -30,0,0, -28,0,0],
  thighL: [-79.4,-7.5,19, -25.4,5.9,33.2, -14.7,8.9,54.3, -17.4,13.7,50, -23.1,16.1,47.6, -28.9,16.8,46.6, -33.7,16.7,46.1, -35.8,16.4,45.9],
  shinL: [102.5,0,0, 108.1,0,0, 133.2,0,0, 124.6,0,0, 116.2,0,0, 110.7,0,0, 108,0,0, 107.3,0,0],
  footL: [-27.6,-8.6,-12.3, 8.1,-19.7,-10.2, -29.2,-33.3,-24.3, -32.6,-24.2,-24.6, -26.4,-21.7,-20.9, -24.5,-20.4,-19.1, -25.3,-19.6,-18.5, -26.1,-19.2,-18.4],
  thighR: [-59.7,-14.4,-44.5, -3.1,-37.5,-20.3, -51.1,-26.6,-35.5, -36.1,-31.1,-32.2, -20.1,-36.3,-24.5, -6.7,-39.4,-14.8, -0.6,-40.1,-8.4, 0,-40.1,-6.8],
  shinR: [108.9,0,0, 56,0,0, 113.7,0,0, 95.8,0,0, 73.2,0,0, 51.8,0,0, 39.4,0,0, 36.6,0,0],
  footR: [-58.2,13.3,16.1, 26.9,21.7,-7.9, -18.7,24.2,-3.2, -24,27.7,1.8, -6.4,27.3,-2.4, 14,23.8,-7, 23.4,21,-7.6, 25.1,20.1,-7.3],
  chest: [25,1,1, 10,0,1, 30,-2,0, 31,-2,0, 28,-2,1, 24,-2,2, 20,-2,2, 18,-2,3],
  neck: [-22,-1,-1, 7,2,-1, -7,5,0, -9,5,0, -8,4,-1, -5,4,-1, -3,3,-1, -2,3,-1],
  handL: [-12,0,-3, -11,27,0, -4,39,-6, -4,25,-7, -4,25,-7, -4,26,-7, -4,27,-7, -4,27,-7],
  handR: [-13,-1,5, -16,-30,-2, -14,-15,3, -10,3,-4, -11,2,-2, -12,-2,1, -13,-6,4, -14,-8,5],
};
const JUMP_AIR = { n: 8, loop: true, T: 2.5, stride: 0, st: null,
  hp: [-29,911,-58, -26,911,-58, -22,911,-57, -19,911,-56, -19,911,-56, -23,911,-57, -27,911,-57, -30,911,-58],
  toe: [0,0, 0,0, 0,0, 0,0, 0,0, 0,0, 0,0, 0,0],
  hips: [-15,-11,-8, -15,-13,-6, -15,-13,-3, -15,-12,0, -15,-10,0, -15,-8,-2, -15,-8,-5, -15,-9,-7],
  torso: [18,-2,3, 18,-3,2, 18,-3,2, 18,-3,1, 18,-3,1, 18,-3,2, 18,-2,2, 18,-2,3],
  head: [16,9,-7, 17,9,-8, 18,8,-9, 19,8,-10, 18,8,-9, 17,9,-8, 16,9,-7, 15,9,-7],
  uArmL: [5,8,72, 4,8,72, 4,8,72, 4,6,71, 3,4,71, 4,3,71, 4,4,72, 5,6,72],
  fArmL: [-28,0,0, -24,0,0, -20,0,0, -21,0,0, -24,0,0, -29,0,0, -32,0,0, -31,0,0],
  uArmR: [9,-14,-80, 8,-13,-80, 7,-14,-80, 7,-16,-79, 7,-17,-78, 8,-18,-78, 9,-17,-78, 9,-15,-79],
  fArmR: [-28,0,0, -30,0,0, -34,0,0, -38,0,0, -40,0,0, -38,0,0, -34,0,0, -30,0,0],
  thighL: [-35.8,16.4,45.9, -33.7,21.1,42.6, -31.4,25.6,38.6, -30.3,27.8,36.1, -31.9,26.3,37.4, -34.7,21.9,41.1, -36.7,16.9,45, -37,14.5,47],
  shinL: [107.3,0,0, 103,0,0, 98.5,0,0, 96.3,0,0, 98.5,0,0, 103.2,0,0, 107.6,0,0, 109.4,0,0],
  footL: [-26.1,-19.2,-18.4, -24.5,-17.3,-17.8, -22.4,-16.6,-16.4, -21.1,-17.5,-14.9, -21.7,-19.2,-14.3, -23.5,-21.1,-14.7, -25.4,-22,-16.2, -26.5,-21.3,-17.8],
  thighR: [0,-40.1,-6.8, -1.7,-39.4,-9.7, -8.3,-38.6,-16.5, -14.9,-37.1,-22.4, -17.7,-36.6,-24, -15.8,-38,-21, -10,-39.8,-15, -3.5,-40.6,-9],
  shinR: [36.6,0,0, 35.6,0,0, 41.2,0,0, 48.7,0,0, 53.7,0,0, 53.8,0,0, 49.1,0,0, 42.3,0,0],
  footR: [25.1,20.1,-7.3, 26.1,21,-8, 23.7,21.6,-8.1, 19.9,21.4,-7.2, 17,20.4,-6.1, 16.4,19.4,-5.4, 18.3,19,-5.5, 21.9,19.4,-6.4],
  chest: [18,-2,3, 18,-3,2, 18,-3,2, 18,-3,1, 18,-3,1, 18,-3,2, 18,-2,2, 18,-2,3],
  neck: [-2,3,-1, -2,3,-2, -2,3,-2, -2,2,-2, -2,3,-1, -2,3,-1, -2,3,-1, -2,3,-1],
  handL: [-4,27,-7, -4,27,-7, -4,27,-7, -4,27,-7, -4,27,-7, -4,27,-7, -4,27,-7, -4,27,-7],
  handR: [-14,-8,5, -14,-8,5, -14,-8,5, -14,-8,5, -14,-8,5, -14,-8,5, -14,-8,5, -14,-8,5],
};
const JUMP_LAND = { n: 10, loop: false, T: 0.95, stride: 0, st: null,
  hp: [-29,961,-45, -14,553,-111, -12,469,-110, -10,534,-106, -9,639,-100, -8,746,-92, -7,834,-83, -7,891,-73, -7,910,-64, -7,912,-56],
  toe: [-30,-26, 0,0, 0,0, 0,0, 0,0, 0,0, 0,0, 0,0, 0,0, 0,0],
  hips: [-4,-13,-6, 6,-13,1, 15,-13,3, 18,-13,4, 17,-13,4, 15,-13,3, 11,-13,3, 7,-13,2, 3,-13,1, 0,-13,0],
  torso: [14,-2,3, 16,1,1, 20,1,1, 24,1,1, 27,1,0, 27,1,1, 25,1,1, 22,1,1, 18,1,1, 13,0,1],
  head: [23,9,-9, 21,7,-6, 5,8,-5, 2,8,-5, 4,8,-5, 8,8,-5, 14,8,-6, 20,8,-6, 22,9,-5, 19,10,-4],
  uArmL: [1,9,71, -30,3,47, -47,0,31, -54,-10,22, -57,-16,18, -52,-18,17, -44,-19,17, -33,-19,17, -21,-18,17, -9,-18,17],
  fArmL: [-32,0,0, -22,0,0, -24,0,0, -35,0,0, -47,0,0, -51,0,0, -50,0,0, -47,0,0, -43,0,0, -39,0,0],
  uArmR: [6,-12,-75, -8,-15,-71, -24,-6,-61, -37,3,-47, -44,7,-38, -42,8,-34, -35,8,-32, -24,8,-30, -12,8,-29, 0,8,-28],
  fArmR: [-40,0,0, -42,0,0, -44,0,0, -44,0,0, -44,0,0, -44,0,0, -44,0,0, -44,0,0, -44,0,0, -44,0,0],
  thighL: [-35.6,26.7,30.6, -81.2,-8.2,18.8, -98.9,-14.2,16.3, -94.5,-10.3,16.9, -82.2,-4,17.7, -67.3,1.9,17.4, -51.4,7.2,16.2, -36.5,11.8,14.5, -29,14,14, -24.7,14.2,13.8],
  shinL: [34.2,0,0, 103.9,0,0, 115.5,0,0, 106.8,0,0, 90.9,0,0, 71.6,0,0, 51,0,0, 32,0,0, 26.2,0,0, 26.1,0,0],
  footL: [29.7,-28.4,12.7, -27.8,-8.6,-12.6, -28.8,-7.6,-18.9, -28,-6.8,-18.4, -24.8,-6.9,-15.6, -19.1,-7.4,-13.2, -11.7,-8.2,-11.3, -4.1,-9.6,-9.8, -2.3,-10.9,-8.6, -3,-10.9,-8],
  thighR: [-5.4,-43.9,-15.4, -60.2,-13.1,-43.5, -67.6,-1.2,-32, -67.9,-5.2,-31.5, -61.6,-12.2,-30.6, -51.1,-19.8,-28.9, -38.2,-27.4,-26.1, -24.7,-34.9,-22.4, -17.5,-40.4,-21.9, -14.4,-43.6,-23.5],
  shinR: [27.8,0,0, 110.5,0,0, 122.9,0,0, 113.4,0,0, 96.2,0,0, 75.9,0,0, 54.7,0,0, 34.9,0,0, 27,0,0, 25.8,0,0],
  footR: [7.1,19.9,4.4, -59,11.9,16.2, -64.5,-2.5,17.9, -59.3,-1.6,16, -51,-0.1,13.5, -41.3,2.2,12.1, -31.2,5.1,11.6, -22,8.8,11.8, -18.7,13,12.6, -18.7,16.3,13.5],
  chest: [14,-2,3, 16,1,1, 20,1,1, 24,1,1, 27,1,0, 27,1,1, 25,1,1, 22,1,1, 18,1,1, 13,0,1],
  neck: [2,3,-1, -13,-1,-1, -17,-1,-1, -22,-1,-1, -24,-1,-1, -24,-1,-1, -22,-1,-1, -19,-1,-1, -15,-1,-1, -10,-1,-2],
  handL: [-4,27,-7, -4,13,-8, -6,10,-7, -9,11,-5, -11,6,-3, -12,3,-2, -12,3,-2, -12,2,-2, -12,2,-3, -12,1,-3],
  handR: [-14,-8,5, -14,-4,5, -13,-1,5, -12,-4,2, -12,-10,0, -12,-11,-1, -12,-11,-1, -12,-9,0, -12,-7,1, -13,-5,3],
};
const CLIPS = [IDLE, WALK, JOG, RUN, JUMP_UP, JUMP_AIR, JUMP_LAND];
// The Walk's legs, smoothed. As re-fitted its knee track is lumpy (38, 18, 30, 14 degrees through one stance) and
// turns sharply at the strike and at toe-off, which shows as knees that click. A person's knee over a stride is a
// smooth two-humped wave, so each leg joint's track (and the pelvis) keeps only its first few harmonics over the
// cycle: the shape and timing of the step stay, the lumps and corners go.
{
  const lowpass = (a, n, comps, H) => {
    for (let c = 0; c < comps; c++) {
      const out = new Array(n).fill(0); let mean = 0; for (let i = 0; i < n; i++) mean += a[i * comps + c] / n;
      for (let h = 1; h <= H; h++) {
        let re = 0, im = 0; for (let i = 0; i < n; i++) { const w = 2 * PI * h * i / n; re += a[i * comps + c] * Math.cos(w); im += a[i * comps + c] * Math.sin(w); }
        for (let i = 0; i < n; i++) { const w = 2 * PI * h * i / n; out[i] += 2 / n * (re * Math.cos(w) + im * Math.sin(w)); }
      }
      for (let i = 0; i < n; i++) a[i * comps + c] = mean + out[i];
    }
  };
  for (const k of ['thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR']) lowpass(WALK[k], WALK.n, 3, 3);
  lowpass(WALK.hp, WALK.n, 3, 4);
  for (const k of ['shinL', 'shinR']) for (let i = 0; i < WALK.n; i++) WALK[k][i * 3] = Math.max(WALK[k][i * 3], 6); // never past straight
}
{ // tables -> quaternions (signs kept continuous along each bone's track), metres, radians
  const e = new THREE.Euler(), k = new Q(), D = PI / 180, NB = POSE_BONES.length;
  for (const c of CLIPS) {
    c.q = new Float32Array(c.n * NB * 4);
    POSE_BONES.forEach((name, b) => {
      const a = c[name]; let px = 0, py = 0, pz = 0, pw = 1;
      for (let i = 0; i < c.n; i++) {
        k.setFromEuler(e.set(a[i * 3] * D, a[i * 3 + 1] * D, a[i * 3 + 2] * D));
        if (i && k.x * px + k.y * py + k.z * pz + k.w * pw < 0) k.set(-k.x, -k.y, -k.z, -k.w);
        c.q.set([px = k.x, py = k.y, pz = k.z, pw = k.w], (i * NB + b) * 4);
      }
    });
    c.p = Float32Array.from(c.hp, x => x / 1000); c.t = Float32Array.from(c.toe, x => x * D);
  }
}
// A clip at u (0..1 through it; loops wrap, the others hold their ends): Catmull-Rom through the keys.
function sampleClip(c, u, P) {
  const n = c.n, NB = POSE_BONES.length, q = c.q, hp = c.p;
  const f = c.loop ? (u - Math.floor(u)) * n : clamp(u, 0, 1) * (n - 1), i1 = Math.min(Math.floor(f), c.loop ? n - 1 : n - 2), t = f - i1, t2 = t * t, t3 = t2 * t;
  const ix = j => c.loop ? ((j % n) + n) % n : clamp(j, 0, n - 1), i0 = ix(i1 - 1), i2 = ix(i1 + 1), i3 = ix(i1 + 2);
  const w0 = -0.5 * t3 + t2 - 0.5 * t, w1 = 1.5 * t3 - 2.5 * t2 + 1, w2 = -1.5 * t3 + 2 * t2 + 0.5 * t, w3 = 0.5 * t3 - 0.5 * t2;
  for (let b = 0; b < NB; b++) {
    const a = (i0 * NB + b) * 4, o = (i1 * NB + b) * 4, d = (i2 * NB + b) * 4, g = (i3 * NB + b) * 4;
    const s0 = q[a] * q[o] + q[a + 1] * q[o + 1] + q[a + 2] * q[o + 2] + q[a + 3] * q[o + 3] < 0 ? -w0 : w0, s2 = q[d] * q[o] + q[d + 1] * q[o + 1] + q[d + 2] * q[o + 2] + q[d + 3] * q[o + 3] < 0 ? -w2 : w2,
      s3 = q[g] * q[o] + q[g + 1] * q[o + 1] + q[g + 2] * q[o + 2] + q[g + 3] * q[o + 3] < 0 ? -w3 : w3;
    P.q[b].set(q[a] * s0 + q[o] * w1 + q[d] * s2 + q[g] * s3, q[a + 1] * s0 + q[o + 1] * w1 + q[d + 1] * s2 + q[g + 1] * s3, q[a + 2] * s0 + q[o + 2] * w1 + q[d + 2] * s2 + q[g + 2] * s3, q[a + 3] * s0 + q[o + 3] * w1 + q[d + 3] * s2 + q[g + 3] * s3).normalize();
  }
  P.hp.set(hp[i0 * 3] * w0 + hp[i1 * 3] * w1 + hp[i2 * 3] * w2 + hp[i3 * 3] * w3, hp[i0 * 3 + 1] * w0 + hp[i1 * 3 + 1] * w1 + hp[i2 * 3 + 1] * w2 + hp[i3 * 3 + 1] * w3, hp[i0 * 3 + 2] * w0 + hp[i1 * 3 + 2] * w1 + hp[i2 * 3 + 2] * w2 + hp[i3 * 3 + 2] * w3);
  P.x[0] = c.t[i1 * 2] + (c.t[i2 * 2] - c.t[i1 * 2]) * t; P.x[1] = c.t[i1 * 2 + 1] + (c.t[i2 * 2 + 1] - c.t[i1 * 2 + 1]) * t;
  return P;
}

// ---------------------------------------------------------------- gait: which clips, how fast, feet that don't slide
// The game's speeds are a person's: a brisk walk at 1.6 m/s, a run at 5.5 (Shift), slower when aiming or crouched.
//   speed      0      1.3     2.6     7.5
//   clip       Idle   Walk    Jog     Run        (120 steps/min walking, 169 jogging, 205 running)
// The default is a relaxed walk at 1.3 m/s (0.65 m steps); Shift runs at 7.5. The Jog (the Run clip at an easy jog's
// stride with a low heel) is what the body passes through between them. Which clips are mixed follows the speed with a
// short lag (a sixth of a second), so a sudden change of pace is a change of gait over a few steps and not in a frame;
// the phase still advances by the real distance covered.
//
// What the tables' making does about knees and feet (tools: the bake script; measured there and in the game):
//   - the leg is never straightened past 99.5% of its length and nears that softly, and the hips come down to meet a
//     planted foot first: the knee keeps 11 degrees or more and cannot snap straight when a stride asks for more
//     reach than the leg has;
//   - the Run's longer stride (4.39 m at 7.5 m/s, 205 steps/min; the clip's own is 3.31 m) is made by re-timing the
//     cycle (the same ground contact covered sooner, a longer flight), not by stretching the reach. Stretching it was
//     the knee pop: the foot's target ran out of reach at toe-off, the leg locked straight (0-4 degrees) and re-bent,
//     28 degrees in one 60 fps frame; it is 9 now, the clip's own rate;
//   - the Jog's shorter stride is scaled only near the ground, fading out over 0.7 m of foot height (10 a frame);
//   - the Walk: its 74% stance and hurried 26% swing are re-timed to a person's 65 / 35 (the double support played
//     faster), its strides shortened to what these legs reach (1.3 m), the hips set on one smooth 4 cm wave (lowest
//     in double support, highest over the standing leg), the swing foot carried at a fifth of its clearance, and the
//     arms made a relaxed stroll's: a small pendulum from the shoulder (about 18 degrees forward, 12 back), elbows
//     nearly straight (12-20 degrees), forearm and hand trailing the upper arm by 4% of the cycle.
// One running gait for every speed from the default up, and the Walk below it:
//   speed      0      1.3     2.6 ........ 4.8 ........ 9.75 ........ 16
//   clip       Idle   Walk    Jog  --------- (heel and lean rising) ---------  Run
//   steps/min         120     168          180          200           220
//   stride m          1.3     1.86         3.2          5.85          8.7     (flight share of the cycle: 61% .. 87%)
// Jog and Run are the same clip with the same foot contacts at the same phases (the Jog with a short stride, a low
// heel and less lean), so mixing them never averages two different knee shapes. That was the pop at 4.8 m/s and
// through walk <-> run: the Run table had been re-timed (stance 12% of the cycle against the Jog's 19%), and a
// cross-fade of the two slid the knee between two curves as the weight moved. Up to the Run's own stride (3.31 m,
// at 5.3 m/s) the mix is simply the one whose stride fits the speed. Past it the stride grows the way a runner's
// does: the contact with the ground stays the clip's own (0.55 m), covered at the body's speed, and the flight
// between contacts lengthens; 16 m/s is long flights between brief contacts. That re-timing is done on the phase
// itself: Lg.ph is the clip's phase, advanced at the rate the part it is in (stance or flight) needs, so it never
// jumps or runs backwards when the speed changes mid-stride.
// At the default speed the arms and trunk are the relaxed Walk's (in step: both loops start at the left foot's
// strike), giving way to the Run's driving arms with speed.
const CADENCE = [[2.6, 1.4], [4.8, 1.5], [9.75, 1.667], [16, 1.833]]; // strides per second (x120 = steps per minute)
const WALK_AT = 1.3, JOG_AT = 2.6, LOOPS = [IDLE, WALK, JOG, RUN];
function gaitOf(sp, G, dt = -1) {
  const w = G.w ?? (G.w = [0, 0, 0, 0]);
  const bl = G.bl = dt >= 0 && G.bl !== undefined ? damp(G.bl, sp, 6, dt) : sp; // the speed the mix is for: it follows the real one with a lag
  w[0] = w[1] = w[2] = w[3] = 0;
  const run = bl <= WALK_AT ? 0 : smooth(WALK_AT, JOG_AT, bl), walk = bl <= WALK_AT ? smooth(0, WALK_AT, bl) : 1 - run;
  let i = 0; while (i < CADENCE.length - 2 && bl > CADENCE[i + 1][0]) i++;
  const cad = lerp(CADENCE[i][1], CADENCE[i + 1][1], clamp((bl - CADENCE[i][0]) / (CADENCE[i + 1][0] - CADENCE[i][0]), 0, 1));
  const rs = Math.max(bl, JOG_AT) / cad, mv = walk + run;            // the running stride at this speed
  const h = clamp((rs - JOG.stride) / (RUN.stride - JOG.stride), 0, 1); // up to the Run's own stride (3.31 m, at 5.3 m/s): the mix of Jog and Run that has that stride
  w[0] = 1 - walk - run; w[1] = walk; w[2] = run * (1 - h); w[3] = run * h;
  const stride = mv > 0 ? (walk * WALK.stride + run * rs) / mv : WALK.stride;
  const s = RUN.st[1], k = Math.min(1, RUN.stride / rs);              // past it: stance as a share of the clip's own (a sprint: shorter, the flight longer)
  G.sp = sp; G.cyc = sp > 0.02 ? Math.min(sp / stride, 2.1) : 0; G.stride = stride; G.mv = smooth(0.15, 1.0, sp);
  G.k = mv > 0 ? (walk + run * k) / mv : 1; G.relax = 1 - smooth(JOG_AT, 6.5, bl); G.beta = lerp(WALK.st[1], s * k, mv > 0 ? run / mv : 0);
  return G;
}
// advance the clip phase: stance parts (the first RUN.st[1] after each strike, at 0 and 0.5) take k of their share of the cycle
function stepPhase(Lg, dt) {
  const G = Lg.G, s = RUN.st[1], u = Lg.ph, st = u < s || (u >= 0.5 && u < 0.5 + s);
  Lg.ph = (u + G.cyc * dt * (st ? 1 / G.k : (0.5 - s) / (0.5 - s * G.k))) % 1;
}
const makeLegs = () => ({ ph: 0, live: false, drop: 0, G: gaitOf(0, {}), feet: [0, 1].map(() => ({ w: v(), off: 0, a: v(), q: new Q(), lock: false, lw: v(), dl: v() })) });

// Standing, walking, running, sprinting: the clips mixed for this speed, at this phase (0..1). t: seconds, for the idle.
const _mixP = newPose(), _relP = newPose(), _G = {};
const RELAX = [[UA, 0.8], [FA, 0.8], [UA + 2, 0.8], [FA + 2, 0.8], [HAND, 0.8], [HAND + 1, 0.8], [SPN, 0.5], [CHS, 0.5], [NECK, 0.5], [HEAD, 0.5]];
function poseLoco(P, ph, sp, t, G = null) {
  if (!G) G = gaitOf(sp, _G);
  const w = G.w, u = ph - Math.floor(ph);
  let acc = 0, walked = false;
  for (let j = 0; j < 4; j++) {
    if (w[j] <= 0) continue;
    const dst = acc > 0 ? _mixP : P;
    sampleClip(LOOPS[j], j ? u : t / IDLE.T, dst);
    if (!j) dst.x[0] = dst.x[1] = 0;
    if (acc > 0) blendPose(P, P, _mixP, w[j] / (acc + w[j]));
    acc += w[j]; walked ||= j === 1;
  }
  const rl = G.relax * (w[2] + w[3]);                                // the running gait at an easy pace: the Walk's loose arms and upright trunk
  if (rl > 0.01) { sampleClip(WALK, u, _relP); for (const [b, k] of RELAX) P.q[b].slerp(_relP.q[b], rl * k); }
  return P;
}

// ---- legs on the ground. The clips already put the feet on a flat floor, so on flat ground nothing here runs.
// It only (1) brings the ankles back to where the gait had them when something else moved the hips (the charge
// crouch), (2) holds a standing figure's feet on their marks, and (3) fits each foot to the ground under it on
// slopes, steps and kerbs, the way the demo's placeFeet() does: a planted foot sits on its ground, a swinging one
// is only pushed up if it would go into it, and the hips come down for the lower foot; and (4), also as there,
// locks a foot whose ball is on the ground to the spot where it came down until it lifts, which takes out the
// few centimetres a stance drifts in the clips themselves and in a mix of two of them.
const PIN = [0, 1].map(() => ({ a: v(), q: new Q() }));
const _hj = v(), _bl = v(), _an = v(), _tw = new Q(), _sw = new Q(), _fw = new Q(), _pole = v(), _wl = new Q(), _rqi = new Q(), _wp = v(), _v1 = v();
function legFK(P, k, hipOut, ankOut, footOut) { // root space: hip joint, ankle, the foot's rotation; leaves the pole in _pole
  hipOut.set(k ? -HIPW : HIPW, -HIPJ, 0).applyQuaternion(P.q[HIPS]).add(P.hp);
  _tw.copy(P.q[HIPS]).multiply(P.q[th(k)]); _sw.copy(_tw).multiply(P.q[sh(k)]);
  ankOut.set(0, -LEG[0], 0).applyQuaternion(_tw).add(hipOut).add(_v1.set(0, -LEG[1], 0).applyQuaternion(_sw));
  footOut.copy(_sw).multiply(P.q[ft(k)]);
  _pole.set(0, 0, 1).applyQuaternion(_tw).add(_v1.set(0, 0, 1).applyQuaternion(_sw));
}
{ // the standing marks: where the idle clip keeps its feet
  const P = newPose(), a = v(), h = v(), q = new Q();
  for (let i = 0; i < IDLE.n; i++) { sampleClip(IDLE, i / IDLE.n, P); for (let k = 0; k < 2; k++) { legFK(P, k, h, a, q); PIN[k].a.addScaledVector(a, 1 / IDLE.n); if (!i) PIN[k].q.copy(q); } }
  for (let k = 0; k < 2; k++) { PIN[k].a.y = FOOT_H; _E.setFromQuaternion(PIN[k].q, 'YXZ'); PIN[k].q.setFromEuler(_E.set(0, _E.y, 0, 'YXZ')); }
}
// c: { rp, rq (root transform), py (the height the clips' floor is at), ground(x, z, y) | null }
// o: { pin (0..1 hold the feet on the standing marks), keep (0..1 bring the ankles back to Lg.feet[k].a / .q) }
function groundLegs(Lg, dt, c, P, o) {
  let lo = 0, any = o.pin > 1e-3 || o.keep > 1e-3;
  for (let k = 0; k < 2; k++) {
    const f = Lg.feet[k];
    legFK(P, k, _hj, _an, _fw);
    if (o.keep > 1e-3) { _an.lerp(f.a, o.keep); _fw.slerp(f.q, o.keep); }
    if (o.pin > 1e-3) { _an.lerp(PIN[k].a, o.pin); _fw.slerp(PIN[k].q, o.pin); }
    // the ball of the foot (the toes' hinge), in the world; on the ground when it is at its resting height
    _bl.set(0, BALL[0] - FOOT_H, BALL[1]).applyQuaternion(_fw).add(_an);
    const down = Lg.live && o.pin < 0.5 && _bl.y - BALL[0] < 0.012;
    _bl.applyQuaternion(c.rq).add(c.rp);
    if (down) {
      if (!f.lock) { f.lock = true; f.lw.copy(_bl).add(_v1.copy(f.dl).applyQuaternion(c.rq)); }
      _v1.subVectors(f.lw, _bl); _v1.y = 0;
      if (_v1.lengthSq() > 0.0225) { f.lw.lerp(_bl, Math.min(1, 12 * dt)); _v1.subVectors(f.lw, _bl); _v1.y = 0; } // out of reach: let the mark follow, never snap
      f.dl.copy(_v1).applyQuaternion(_rqi.copy(c.rq).invert());
    } else { f.lock = false; if (Lg.live) f.dl.multiplyScalar(Math.exp(-16 * dt)); else f.dl.set(0, 0, 0); }
    _an.add(f.dl); if (f.dl.lengthSq() > 1e-8) any = true;
    f.a.copy(_an); f.q.copy(_fw);
    _wp.copy(_an).applyQuaternion(c.rq).add(c.rp);
    let want = 0;
    if (c.ground) {
      const off = clamp(c.ground(_wp.x, _wp.z, c.py + 0.3) - c.py, -0.4, 0.4), lift = Math.max(0, _an.y - FOOT_H), planted = 1 - smooth(0.03, 0.14, lift);
      want = off * planted + Math.max(0, off - lift + 0.01) * (1 - planted);
    }
    f.off = Lg.live ? damp(f.off, want, 18, dt) : want;
    f.w.set(_wp.x, c.py + f.off, _wp.z);
    lo = Math.min(lo, f.off);
  }
  Lg.drop = Lg.live ? damp(Lg.drop, lo, 12, dt) : lo; Lg.live = true;
  if (!any && Math.abs(Lg.drop) < 1e-3 && Math.abs(Lg.feet[0].off) < 1e-3 && Math.abs(Lg.feet[1].off) < 1e-3) return;
  P.hp.y += Lg.drop;
  for (let k = 0; k < 2; k++) {
    const f = Lg.feet[k];
    legFK(P, k, _hj, _an, _fw); // for the hip joint and the pole (the way the knee already points)
    _an.copy(f.a); _an.y += f.off;
    ik2(_hj, _an, _pole, LEG[0], LEG[1], P.q[HIPS], P.q[th(k)], P.q[sh(k)], 1, _wl, 0.995); // as in the tables: never quite straight
    P.q[ft(k)].copy(_wl).invert().multiply(f.q);
  }
}

// ---------------------------------------------------------------- avatar + controller
const STAND = v(0.45, 0, 0.02);   // where you stand beside the bike (its left, kickstand side), bike-local
const FRONT = 0.3;                // the collision point (the app's `pos`) sits this far ahead of the bike's middle
const MOUNT_T = 0.45, DISMOUNT_T = 0.4;

// Another player (net.js): just the student, moved by speed through the same clips. Close by it is the full model;
// past ~25 m a version with a third of the triangles. One draw call either way (+1 in the shadow pass).
// No bike yet: a remote rider shows as a fast runner.
export function remoteStudent(scene, seed) {
  const hi = buildStudent(seed), lo = buildStudent(seed, true), group = new THREE.Group();
  const P = newPose(), Lg = makeLegs(), c = { rp: v(), rq: new Q(), py: 0, ground: null }, opt = { pin: 0, keep: 0 };
  const rigs = [hi, lo].map(st => ({ st, bones: POSE_BONES.map(n => st.B[n]) }));
  group.add(hi.mesh, lo.mesh); lo.mesh.visible = false; scene.add(group);
  let far = false, lx = 0, lz = 0, lyaw = 0, was = false, lean = 0;
  return {
    mesh: group, tris: [hi.tris, lo.tris],
    update(dt, t, x, y, z, yaw, speed) {
      const cam = window.triton?.camera, d = cam ? Math.hypot(cam.position.x - x, cam.position.y - y, cam.position.z - z) : 0;
      far = far ? d > 23 : d > 27; hi.mesh.visible = !far; lo.mesh.visible = far;
      const jump = Math.hypot(x - lx, z - lz) > 3 || !was; was = true; // a teleport, or back from the pool
      if (jump) Lg.live = false;
      const sp = jump ? 0 : speed, turn = dt > 0 && !jump ? wrapPi(yaw - lyaw) / dt : 0; lx = x; lz = z; lyaw = yaw;
      gaitOf(sp, Lg.G, jump ? -1 : dt); stepPhase(Lg, dt);
      poseLoco(P, Lg.ph, sp, t + seed, Lg.G);
      lean = damp(lean, clamp(-turn * sp * 0.035, -0.22, 0.22), 6, dt);
      c.rq.setFromEuler(_E.set(0, yaw, lean, 'YXZ')); c.rp.set(x, y, z); c.py = y;
      opt.pin = Lg.G.w[0]; groundLegs(Lg, dt, c, P, opt);
      const R = rigs[far ? 1 : 0];
      applyPose(R.st.B, R.bones, P);
      group.position.set(x, y, z); group.quaternion.copy(c.rq);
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
  const LEGB = [B.thighL, B.shinL, B.footL, B.thighR, B.shinR, B.footR], legEase = { live: false, q: LEGB.map(() => new Q()), h: v() };
  const RIDE = v(0, G.S.y + SEAT - HIPS_Y, G.S.z + 0.03);

  // state
  let mode = 'foot', m = 0, standW = 0, wantOff = false, pos = null, footFacing = 0;
  const bike = { x: 0, z: 0, y: 0, hf: 0, hr: 0, hopY: 0, hopV: 0, yaw: 0, pitch: 0, roll: bk.parkRoll, steer: 0.3, wheel: 0, crank: 0, kick: 1, v: 0, pedal: 0, stand: 0, pop: 1, coast: 0 };
  const startOff = v(), riderPos = v(), riderQ = new Q(), qF = new Q(), qY = new Q(), tmp = v(), tmp2 = v();
  let startYaw = 0, hit = 0;
  const loco = newPose(), stand = newPose(), ride = newPose(), out = newPose(), target = newPose(), from = newPose();
  const tiltQ = new Q(), localQ = new Q(), flipQ = new Q();
  let modeWas = '', modeT = 0, gl = 0, glV = 0, xf = 1, xfDur = 0.15, jumped = false, landT = 9, landK = 0, airFun = false, jumpPh = 0;
  const Lg = makeLegs(), legC = { rp: riderPos, rq: riderQ, py: 0, ground }, legO = { pin: 0, keep: 0 };
  const lastPos = v(), lastVel = v(), acc = v(); let fresh = true;
  let leanF = 0, rideBob = 0, rideBobV = 0, lastBikeY = 0, lastBikeVy = 0;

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
    body: st.mesh, bikeMesh: bk.mesh, blob: blob.mesh, bones: B, bikeBones: K, legs: Lg, tris: { body: st.tris, bike: bk.mesh.geometry.index.count / 3 },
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
      B.hoodUp.scale.setScalar(up ? 1 : 1e-4); B.hoodDown.scale.setScalar(up ? 1e-4 : 1); B.hair.scale.setScalar(up ? 1e-4 : 1); // the hood covers the hair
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
        const top = sprint ? 9 : 5.5, acc = sprint ? 2.8 : 2.2; // cruising 20 km/h, sprinting 32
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
        bike.pedal = thr && v0 > 0.1 && v0 < top + 0.3 ? 1 : 0; // above the speed it is pedalled to (a downhill, or easing off the sprint) it coasts
        bike.coast = damp(bike.coast, !bike.pedal && av > 1.5 ? 1 : 0, 3, dt); // freewheeling: sit up and let it roll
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
      // one turn of the cranks is `gear` turns of the wheel (2.1 m round): 2.2 cruising (71 rpm at 5.5 m/s), shifting
      // up to 3.0 for the sprint (86 rpm at 9 m/s); not pedalling, it freewheels
      bike.gear = damp(bike.gear ?? 2.2, bike.stand > 0.5 || Math.abs(bike.v) > 6.6 ? 3.0 : 2.2, 3, dt);
      if (bike.pedal) bike.crank += bike.v * dt / WR / bike.gear;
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
      if (cut) { Lg.live = false; lastVel.copy(vel); leanF = 0; rideBob = rideBobV = 0; lastBikeY = bike.y; lastBikeVy = 0; xf = 1; }
      fresh = false; lastPos.copy(pos);
      // the step clock: it advances by the ground covered over the stride (so the feet keep their places); the
      // wall run keeps a sprint's
      gaitOf(fm === 'wall' ? Math.max(sp, 9) : sp, Lg.G, cut ? -1 : dt);
      stepPhase(Lg, dt);
      if (fm !== modeWas) { // a change of state: cross-fade from the pose it was in (quick for the snappy moves)
        if (fm === 'air') { jumped = modeWas === 'ground' && (s.vy ?? 0) > 3; jumpPh = Lg.ph;
          airFun = modeWas === 'swing' || modeWas === 'zip' || modeWas === 'launch' || modeWas === 'wall' || modeWas === 'glide'; } // flung off a web or a wall: the spread fall
        if (fm === 'ground' && (modeWas === 'air' || modeWas === 'glide')) { landT = 0; landK = clamp(F.land ?? 0, 0, 1); }
        blendPose(from, out, out, 0); xf = modeWas === '' ? 1 : 0;
        xfDur = fm === 'zip' || fm === 'launch' || fm === 'roll' || F.flip > 0 ? 0.07 : fm === 'air' ? 0.1 : fm === 'ground' ? 0.12 : 0.18;
        modeWas = fm; modeT = 0;
      }
      modeT += dt; landT += dt;
      // leaning into acceleration, as the demo's animator does (leanInto): forward when setting off, back when stopping
      if (dt > 0) acc.set((vel.x - lastVel.x) / dt, 0, (vel.z - lastVel.z) / dt); lastVel.copy(vel);
      leanF = damp(leanF, fm === 'ground' ? clamp((acc.x * fx + acc.z * fz) * 0.012, -0.08, 0.1) : 0, 5, dt);

      // root: yaw + lean, then (on foot) a tilt toward the web, a roll off the wall, a flip, all about a pivot in the body
      let pivotH = 1.0;
      if (mode === 'foot') {
        _tq.identity(); // world-space tilt: hang off the web (the body lines up with the rope)
        if ((fm === 'swing' || fm === 'zip') && F.hook) { tmp.set(F.hook.x - pos.x, F.hook.y - pos.y - 1.4, F.hook.z - pos.z).normalize(); _tq.setFromUnitVectors(_y.set(0, 1, 0), tmp2.set(0, 1, 0).lerp(tmp, fm === 'zip' ? 0.15 : 0.7).normalize()); pivotH = fm === 'zip' ? 1.1 : 1.4; }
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
        poseLoco(loco, 0, 0, t);
        // through the legs and arms: the rider's weight lags the bike over bumps and kerbs
        const by = (bike.y - lastBikeY) / Math.max(dt, 1e-3), ba = clamp((by - lastBikeVy) / Math.max(dt, 1e-3), -60, 60); lastBikeY = bike.y; lastBikeVy = by;
        for (let n = Math.min(6, Math.ceil(dt * 90)), h = dt / Math.max(n, 1), i = 0; i < n; i++) { rideBobV += (-ba * 0.5 - rideBob * 220 - rideBobV * 16) * h; rideBob += rideBobV * h; }
        rideBob = clamp(rideBob, -0.06, 0.05);
        const ca = Math.cos(bike.crank), sa = Math.sin(bike.crank), BBp = G.BB;
        // the pedals' axles (bike-local -> rider-root space); poseRide puts the ball of each foot on its pedal
        _pL.set(0.12, BBp.y + 0.17 * ca, BBp.z + 0.17 * sa).sub(RIDE);
        _pR.set(-0.12, BBp.y - 0.17 * ca, BBp.z - 0.17 * sa).sub(RIDE);
        poseRide(ride, grip(1, _gA).sub(RIDE).add(_off.set(-0.015, 0.02, -0.05)), grip(-1, _gB).sub(RIDE).add(_off.set(0.015, 0.02, -0.05)), _pL, _pR, bike, rideBob, t);
      }

      let bump = 0;
      legO.pin = legO.keep = 0;
      if (mode === 'foot') {
        // the pose for what the body is doing. Cycles are played exactly as the clips have them (no smoothing: it
        // would lag the legs behind the ground); only a change of state is cross-faded.
        const ropeL = F.hook ? tmp.set(F.hook.x - pos.x, F.hook.y - pos.y - 1.4, F.hook.z - pos.z).applyQuaternion(_qh).normalize() : null;
        poseFoot(target, { fm, F, ph: Lg.ph, sp, t, vy: s.vy ?? 0, rope: ropeL, ledge: (F.ledgeY ?? 0) - pos.y, since: modeT, G: Lg.G, jumped, landT, landK, Lg, o: legO, airFun, jumpPh });
        standW = Math.max(0, standW - dt / 0.3);
        if (standW > 0) blendPose(target, target, stand, smooth(0, 1, standW));
        xf = Math.min(1, xf + dt / xfDur);
        if (xf < 1) blendPose(out, from, target, smooth(0, 1, xf)); else blendPose(out, target, target, 0);
      } else if (m < 0.45) {
        blendPose(out, loco, stand, smooth(0, 1, m / 0.45)); xf = 1;
      } else {
        const u = (m - 0.45) / 0.55;
        blendPose(out, stand, ride, smooth(0, 1, u));
        bump = Math.sin(PI * u);
        out.q[10].premultiply(qe(_qa, 1.15 * bump, 0, -0.45 * bump)); // right leg swings over the saddle
        out.q[11].multiply(qe(_qa, 0.9 * bump, 0, 0));
      }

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

      // ----- on the ground the feet are fitted to it (slopes, steps), and held on their marks when standing
      if (mode === 'foot' && fm === 'ground') {
        legC.py = pos.y; if (standW > 0) legO.pin = 0;
        groundLegs(Lg, dt, legC, out, legO);
      } else { Lg.live = false; Lg.drop = 0; Lg.feet[0].off = Lg.feet[1].off = 0; }

      applyPose(B, bones, out);
      // Legs eased in time. The gait tables carry a few places where a knee or ankle turns far in one frame (the foot
      // taking weight, the lock letting go): each reads as a knee that clicks. On the ground every leg joint and the
      // pelvis follow their pose through a short lag, a few hundredths of a stride, so such a step is spread over
      // three or four frames and ordinary motion is untouched. Off the ground (and on a cut) they follow at once.
      {
        const on = mode === 'foot' && fm === 'ground' && legEase.live, per = Lg.G.cyc > 0.05 ? 1 / Lg.G.cyc : 1.2;
        const a0 = on ? 1 - Math.exp(-dt / clamp(0.032 * per, 0.008, 0.04)) : 1, a = a0 + (1 - a0) * clamp(Lg.G.w[2] + Lg.G.w[3], 0, 1); // the walk only: a lag on a running leg is a foot that slides
        for (let i = 0; i < 6; i++) { const b = LEGB[i], q = legEase.q[i]; if (on) { q.slerp(b.quaternion, a); b.quaternion.copy(q); } else q.copy(b.quaternion); }
        if (on) { legEase.h.lerp(B.hips.position, a); B.hips.position.copy(legEase.h); } else legEase.h.copy(B.hips.position);
        legEase.live = mode === 'foot' && fm === 'ground';
      }
      // glider: pops open with a little overshoot, folds away fast
      gl = damp(gl, fm === 'glide' ? 1 : 0, fm === 'glide' ? 9 : 16, dt); glV = fm === 'glide' ? glV + dt : 0;
      B.glider.scale.setScalar(Math.max(1e-4, gl * (1 + 0.12 * Math.sin(Math.min(glV, 0.6) * 10) * Math.exp(-glV * 5))));

      st.mesh.position.copy(riderPos); st.mesh.quaternion.copy(riderQ);
      st.mesh.updateMatrixWorld(true);

      // contact shadows: under each foot while it is near the ground, and a faint wide one under the body
      {
        const day = 0.45 + 0.55 * Math.min(1, U.uShadowOn.value), gyB = ground(pos.x, pos.z, pos.y + 0.25), hB = Math.max(0, pos.y - gyB);
        const kB = mode === 'foot' ? 1 / (1 + hB * 1.2) : 0;
        blob.quad(0, pos.x, gyB + 0.03, pos.z, s.facing, 0.42 + hB * 0.15, 0.36 + hB * 0.15, 0.3 * day * kB * (1 - smooth(1.5, 6, hB)));
        for (let k = 0; k < 2; k++) {
          const fb = k ? B.footR : B.footL, e = fb.matrixWorld.elements, x = e[12] + e[8] * 0.07, z = e[14] + e[10] * 0.07, y = e[13];
          const gyF = ground(x, z, pos.y + 0.25), h = Math.max(0, y - FOOT_H - gyF);
          blob.quad(1 + k, x, gyF + 0.035, z, Math.atan2(e[8], e[10]), 0.16, 0.27, mode === 'foot' ? 0.62 * day * (1 - smooth(0.02, 0.3, h)) : 0);
          if (!Lg.live) Lg.feet[k].w.set(x, gyF, z);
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
const HANG_Y = 1.9; // feet below the ledge while hanging (kit.js HANG)

// ---------------------------------------------------------------- on-foot poses that are not in the motion data
// These are the game's own moves (charge jump, web-swing, zip, glide, ledge, roll): single held poses set by hand,
// as before. Where the feet are on the ground (the crouch) the legs are then solved onto the gait's footprints.

// Crouch c (0..1), the anticipation before a charged jump: hips drop, chest over the knees, arms swung back like
// a standing long jump.
function poseCrouch(P, c, t, armsBack = 1) {
  const sh_ = 0;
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
  qe(P.q[ua(o)], 0.7, 0, -so * 1.15); qe(P.q[fa(o)], -0.6, 0, 0); qe(P.q[hand(o)], 0.2, 0, 0);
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
const _rest = newPose(), _tuck = newPose(), _super = newPose(), _crouch = newPose(), _up = newPose(), _land = newPose();

// Airborne. An ordinary jump (on the spot, or in stride) is three hand-set poses mixed by the vertical speed, after
// the phases of a standing vertical jump as sports biomechanics describes it (propulsion: hips, knees and ankles
// extend together and the arms swing forward and up; flight; landing on the balls of the feet, then the heels, the
// knees giving) and Richard Williams' jump keys (stretch off the ground, gather over the top, reach for the ground):
//   rising: the push still in the body: legs long, toes pointed, arms swung forward to chest height, elbows bent;
//   over the top: the knees tuck a little (about 40 degrees), the arms come down in front;
//   coming down: the legs reach for the ground, toes first, the arms low and a little forward for balance.
// Jumping in stride keeps the stride's split: the leg that was swinging forward leads.
// The spread-armed fall (the Jump_Loop clip) is only for a long way down (more than 0.9 s in the air, or faster than
// 9 m/s) and for Fun mode's flights (`fun`: flung off a web or a wall, a charged jump, the double-jump flip).
// The hips keep their height over the feet's spot: the game's own physics carries the body up and down.
function poseAir(P, vy, t, since = 1, sp = 0, jumpPh = 0, fun = false) {
  const up = smooth(0.8, 4.5, vy), down = smooth(-1.2, -5, vy), top = 1 - up - down;
  const go = smooth(0.8, 3.5, sp), lead = jumpPh < 0.5 ? 1 : 0;     // lead: the leg that swings forward (the left foot was down: the right)
  P.hp.set(0, HIPS_Y - 0.02, 0); hands(P);
  const lean = 0.02 * up + 0.07 * top + 0.03 * down + 0.05 * go;
  qe(P.q[HIPS], lean, 0, 0); qe(P.q[SPN], 0.03 * top - 0.03 * up, 0, 0); qe(P.q[CHS], 0.04 * top, 0, 0);
  qe(P.q[NECK], -lean * 0.5, 0, 0); qe(P.q[HEAD], -lean * 0.5 + 0.08 * down, 0, 0); // the head level; looking at the ground on the way down
  for (let k = 0; k < 2; k++) {
    const sg = k ? -1 : 1, fw = (k === lead ? 1 : -1) * go;            // +1 the leading leg, -1 the trailing one
    qe(P.q[ua(k)], -0.55 * up - 0.28 * top - 0.1 * down + 0.35 * fw * (up + top), 0, sg * (0.1 + 0.06 * top + 0.2 * down));
    qe(P.q[fa(k)], -(1.5 * up + 1.15 * top + 0.6 * down), 0, 0);
    qe(P.q[hand(k)], 0.1, 0, 0);
    const thigh = 0.1 * up - 0.42 * top - 0.2 * down - 0.4 * fw * (1 - 0.5 * down), knee = 0.12 * up + 0.75 * top + 0.3 * down + (fw < 0 ? 0.45 * go * (up + top) : 0);
    qe(P.q[th(k)], thigh - lean, 0, sg * 0.03);
    qe(P.q[sh(k)], knee, 0, 0);
    qe(P.q[ft(k)], 0.65 * up + 0.2 * top + 0.4 * down, 0, 0);       // toes pointed off the ground, and reaching for it again
  }
  const far = Math.max(fun ? 1 : 0, smooth(0.9, 1.4, since), smooth(9, 13, -vy));
  if (far > 0.01) { sampleClip(JUMP_AIR, t / JUMP_AIR.T, _up); _up.hp.set(0, HIPS_Y - 0.03, 0); blendPose(P, P, _up, far); }
  return P;
}

// Everything on foot: picks and mixes the poses above for the mover's state (kit.js fx).
const LAND_T = JUMP_LAND.T / 1.45; // the landing clip, at the demo's rate
function poseFoot(P, { fm, F, ph, sp, t, vy, rope, ledge, since, G, jumped, landT, landK, Lg, o, airFun, jumpPh }) {
  if (fm === 'swing' && rope) return poseSwing(P, rope, F.hand > 0 ? 1 : 0, vy, t);
  if (fm === 'zip' && rope) return poseZipShoot(P, rope, t);
  if (fm === 'launch') return poseLaunch(P, F.launch ?? 0, F.hand > 0 ? 1 : 0, t);
  if (fm === 'roll') return poseRoll(P, F.roll ?? 0, t);
  if (fm === 'glide') return poseGlide(P, t);
  if (fm === 'hang') return poseHang(P, t, HANG_Y, F.shimmy ?? 0, 0);
  if (fm === 'climb') return poseHang(P, t, ledge, 0, F.climb ?? 0);
  if (fm === 'wall') {
    if (F.vert) { // running up a wall: the sprint, knees high, hands clawing upward
      poseLoco(P, ph, 9, t);
      for (let k = 0; k < 2; k++) { const s = Math.sin(ph * 2 * PI + (k ? PI : 0)); qe(P.q[ua(k)], -2.5 + 0.6 * s, 0, (k ? -1 : 1) * 0.25); qe(P.q[fa(k)], -0.5 - 0.4 * Math.max(0, s), 0, 0);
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
    poseAir(P, vy, t, since, sp, jumpPh, airFun || F.super > 0.25 || F.flip > 0);
    if (F.super > 0.25 && vy > -2) blendPose(P, P, poseSuper(_super), smooth(0.25, 0.6, F.super) * smooth(-2, 3, vy));
    if (F.flip > 0) blendPose(P, P, poseTuck(_tuck), Math.sin(PI * clamp(F.flip * 1.25, 0, 1)));
    return P;
  }
  // ground: the gait for this speed; the charge crouch over it (the feet stay on the gait's footprints); and after
  // a jump the landing clip, from its moment of contact, fading as it stands up (and hardly there at a run: a
  // runner lands into the next stride)
  poseLoco(P, ph, sp, t, G);
  o.pin = G.w[0];
  if (F.charge > 0) {
    const w = smooth(0, 0.25, F.charge);
    for (let k = 0; k < 2; k++) legFK(P, k, _hj, Lg.feet[k].a, Lg.feet[k].q);
    blendPose(P, P, poseCrouch(_crouch, F.charge, t, 1), w); o.keep = w;
  }
  if (landT < LAND_T) {
    // an ordinary landing: the knees give in proportion to how fast it came down (F.land at contact: 0.4 for a hop),
    // deepest a tenth of a second after the feet touch, standing again by 0.4 s; arms low and a little forward.
    // Only a heavy one (a drop of a few metres) plays the landing clip with its deep squat.
    const hard = smooth(0.6, 0.9, landK), run = 1 - 0.6 * smooth(1.5, 4.5, sp);
    const u = landT / 0.42, w = smooth(0, 0.22, u) * (1 - smooth(0.3, 1, u)) * run * (1 - hard);
    if (w > 0.01) {
      if (!(F.charge > 0)) for (let k = 0; k < 2; k++) legFK(P, k, _hj, Lg.feet[k].a, Lg.feet[k].q);
      blendPose(P, P, poseCrouch(_crouch, clamp(landK * 0.9, 0.12, 0.5), t, 0), w); o.keep = Math.max(o.keep, w);
    }
    if (hard > 0) { const uh = landT / LAND_T, wh = hard * (1 - smooth(0.5, 1, uh)) * (1 - smooth(1.5, 4.5, sp)); if (wh > 0.01) { blendPose(P, P, sampleClip(JUMP_LAND, uh, _land), wh); o.pin *= 1 - wh; } }
  }
  return P;
}

// Standing at the bike's left: left hand on the left grip, right hand on the saddle, turned toward it.
function poseStand(P, gripL, saddle) {
  P.hp.set(0, HIPS_Y - 0.012, 0); hands(P);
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
  P.hp.set(-rock * 0.25, HIPS_Y + 0.13 * sd + bob, 0.1 * sd - 0.02 * brake); hands(P, 1.15);
  const hp = 0.24 + 0.2 * sd - 0.07 * co, tp = 0.17 + 0.18 * sd - 0.06 * co + 0.05 * brake; // upright commuter; sprint drops forward
  qe(P.q[0], hp, 0, rock * 0.5);
  qe(P.q[1], tp, bike.steer * 0.15, -rock * 0.3);
  qe(P.q[CHS], 0, 0, 0); qe(P.q[NECK], 0, 0, 0); qe(P.q[HAND], 0.25, 0, 0); qe(P.q[HAND + 1], 0.25, 0, 0);
  qe(P.q[2], -(hp + tp) + 0.12 - bob * 1.5, bike.steer * 0.35 - bike.roll * 0.5 + co * 0.1 * Math.sin(t * 0.5), -bike.roll * 0.75, 'YXZ'); // head level, eyes through the corner
  const Qh = P.q[0];
  for (let k = 0; k < 2; k++) {
    const j = _j.set(k ? -HIPW : HIPW, -HIPJ, 0).applyQuaternion(Qh).add(P.hp);
    const a = bike.crank + (k ? PI : 0); // this pedal's angle: 0 at the top, forward at PI/2
    _wf.setFromEuler(_E.set(0.1 - 0.2 * Math.cos(a) + 0.1 * Math.sin(a) + 0.12 * sd, 0, 0)); // ankling
    // the ball of the foot sits on the pedal: the ankle is that far above and behind the axle, turned with the foot;
    // the knee's angle is whatever the crank's geometry then asks of the leg
    _tg.set(0, FOOT_H + 0.011, 0.02 - BALL[1]).applyQuaternion(_wf).add(k ? pR : pL);
    _tq.copy(Qh);
    ik2(j, _tg, POLE_KNEE, LEG[0], LEG[1], _tq, P.q[7 + k * 3], P.q[8 + k * 3], 1, _wl);
    P.q[9 + k * 3].copy(_wl).invert().multiply(_wf);
  }
  armsIK(P, gL, gR, POLE_EL_L, POLE_EL_R);
  return P;
}

// debug: both knees' flexion (degrees) of the bare gait pose at a speed and phase (no foot lock, no ground fit), and the cadence
const _dbgP = newPose();
export function debugKnee(sp, ph) { const G = gaitOf(sp, _G); poseLoco(_dbgP, ph, sp, 0, G); return [...[0, 1].map(k => 2 * Math.atan2(_dbgP.q[sh(k)].x, _dbgP.q[sh(k)].w) * 180 / PI), G.cyc]; }

// debug: the bare gait through a speed profile at a fixed dt (no foot lock, ground fit or easing): knees per update, deg
export function debugSim(speedAt, dt, n) { const Lg = makeLegs(), P = newPose(), out = [];
  for (let i = 0; i < n; i++) { const sp = speedAt(i * dt); gaitOf(sp, Lg.G, i ? dt : -1); stepPhase(Lg, dt); poseLoco(P, Lg.ph, sp, i * dt, Lg.G);
    out.push([2 * Math.atan2(P.q[sh(0)].x, P.q[sh(0)].w) * 180 / PI, 2 * Math.atan2(P.q[sh(1)].x, P.q[sh(1)].w) * 180 / PI, Lg.G.cyc * 120, Lg.G.stride]); }
  return out; }
