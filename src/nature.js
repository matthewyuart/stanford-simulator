// Nature kit for the sunlit practice scenes: terrain, wind grass, fluffy trees,
// birds and footprints. Everything shares the kit's fog, sun and shadow uniforms.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { U, FOG, SHADOW, CAMFADE, TOON, segGeo, at, styleMat } from './kit.js';

const V3 = THREE.Vector3;

// A scalar field written once as an expression and compiled for both JS and GLSL,
// so terrain height and grass masks agree on the CPU (walking) and GPU (blades).
// Use float literals (2.0, not 2) so the GLSL side compiles.
const GLSL_LIB = 'float length2(float x, float z){ return length(vec2(x, z)); }\n';
// Shared value noise for patchy foliage (same function in the grass, the ground under it, and JS if needed).
export const NOISE = /* glsl */`
float nhash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(nhash(i), nhash(i + vec2(1, 0)), f.x), mix(nhash(i + vec2(0, 1)), nhash(i + vec2(1, 1)), f.x), f.y); }
// Voronoi clump cells ~2.6 m: x = distance to the cell's seed (0 centre .. ~1 border), y/z = cell randoms.
vec3 clumpCell(vec2 p){
  vec2 q = p / 2.6, i = floor(q), f = fract(q); float best = 9.0; vec2 id = vec2(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 o = vec2(x, y), s = o + vec2(nhash(i + o), nhash(i + o + 31.7)) * 0.8 + 0.1; float d = length(s - f);
    if (d < best) { best = d; id = i + o; } }
  return vec3(best / 0.85, nhash(id + 5.3), nhash(id + 71.1));
}
float grassPatch(vec2 p){ return vnoise(p * 0.21) * 0.6 + vnoise(p * 0.73 + 17.0) * 0.4; } // where clumps grow (~3-5 m tufts)
// The Oval's lawn is mown short in stripes along its length (Commons, Stanford Oval May 2011). x = inside, y = stripe hue.
vec2 ovalMow(vec2 p, float lush){ vec2 d = p - vec2(71.3, -295.9); float u = abs(dot(d, vec2(-0.261, 0.965))), v = dot(d, vec2(0.965, 0.261));
  float w = smoothstep(116.0, 112.0, u) * smoothstep(66.0, 62.0, abs(v)) * smoothstep(0.7, 0.95, lush);
  return vec2(w, smoothstep(-0.14, 0.14, sin(v * 1.5708))); }
// ---- turf: one description of the grass, shared by the blades (vertex shader) and the ground under and beyond them
// (stanford.js groundMat), so a blade's root is exactly the ground's colour and the far field is the blades' average.
// Irrigated lawn -> dry field. The change is carried by tufts, not by a gradient: the coarse lush mask (0..1, metres
// wide) only sets what share of 0.3-2 m clumps is green, and each clump is one or the other with a defined edge, so
// green tufts stand out in the straw and straw tufts in the green. detail (1 near .. 0 far) fades the clump field out
// where it would alias; the blades pass 1.
vec2 turfRot(vec2 p){ return vec2(p.x * 0.8 - p.y * 0.6, p.x * 0.6 + p.y * 0.8); } // off the noise lattice's axes: no boxy outlines
float lushWarp(vec2 p, float l, float detail){
  float n = vnoise(p * 0.085 + 3.0) * 0.6 + vnoise(p * 0.33 + 11.0) * 0.4;
  float lw = smoothstep(0.2, 0.8, l + (n - 0.5) * 0.4);
  vec2 q = turfRot(p); float thr = 0.5 + (vnoise(q * 0.9 + 5.0) * 0.5 + vnoise(q.yx * 2.7 + 2.0) * 0.5 - 0.5) * 0.9 * detail, w = 0.05 + 0.25 * (1.0 - detail);
  return smoothstep(-w, w, lw - thr); }
// Bare dirt patches out in the dry fields: a thresholded noise, so they have a drawn, slightly irregular outline.
float turfBareN(vec2 p){ vec2 q = turfRot(p); return vnoise(p * 0.05 + 20.0) * 0.5 + vnoise(q * 0.19 + 7.0) * 0.32 + vnoise(q.yx * 0.83 + 3.0) * 0.18; }
float turfRim(vec2 p, float lush){ return smoothstep(0.6, 0.66, turfBareN(p)) * (1.0 - lush); } // 0..1 over the last ~20 cm before a patch
// Turf cover (0 bare .. 1 grass) from the presence ramp m (0.5 at the edge of whatever the grass meets). Mown lawn runs
// clean up to a walk or curb; dry grass thins out raggedly; the bare patches are cut out of the dry fields.
float turfCover(vec2 p, float m, float lush){
  float n = vnoise(p * 0.7) * 0.5 + vnoise(p * 2.3 + 5.0) * 0.32 + vnoise(p * 6.1 + 9.0) * 0.18;
  float thr = mix(0.5, 0.22, lush), bare = smoothstep(0.66, 0.68, turfBareN(p)) * (1.0 - lush);
  return smoothstep(thr - 0.05, thr + 0.05, m + (n - 0.5) * mix(0.22, 0.0, lush)) * (1.0 - bare); }
// Colour drift: large soft patches of value and warm/cool hue (never per-blade noise), broader still in the dry fields
// (straw, greyer straw, a little green left in the hollows); the Oval mown deeper, in stripes.
vec3 turfTint(vec2 p, float lush, out vec2 mow){
  mow = ovalMow(p, lush);
  float a = vnoise(p * 0.026 + 3.0), b = vnoise(p * 0.1 + 31.0), c = vnoise(p * 0.016 + 50.0), dry = 1.0 - lush;
  vec3 t = mix(vec3(1.045, 1.0, 0.92), vec3(0.95, 1.0, 1.035), a) * (0.94 + 0.12 * (a * 0.6 + b * 0.4));
  t *= mix(vec3(1.0), mix(vec3(1.05, 1.0, 0.93), vec3(0.9, 0.97, 0.92), smoothstep(0.3, 0.75, c * 0.65 + b * 0.35)), dry);
  return t * mix(vec3(1.0), vec3(0.84, 0.93, 0.93) * (0.95 + 0.1 * mow.y), mow.x); }
// Wind: broad bands of lighter grass sweeping downwind.
float gustAt(vec2 p, vec2 wd, float t){
  float g = sin(dot(p, wd) * 0.16 - t + sin(dot(p, vec2(-wd.y, wd.x)) * 0.05) * 2.5) * 0.5 + 0.5; return g * g * g; }
// Beyond the blades the ground wears their average colour; under them, their root colour. far: xy = centre of the
// outer blade ring, z = its radius. The same value shades the blade roots, so there is no ring where blades end.
float turfFar(vec2 p, vec3 far, float camDist){
  return max(smoothstep(far.z * 0.6, far.z * 0.97, distance(p, far.xy)), smoothstep(28.0, 60.0, camDist)); }
// (seen side-on a field shows mostly tips; from above, mostly the depths between the blades)
vec3 turfCanopy(vec3 root, vec3 tip, vec3 sheen, float gust, float sheenAmt, vec3 wp, vec3 cam){
  float k = mix(0.5, 0.18, smoothstep(0.15, 0.75, abs(normalize(wp - cam).y)));
  return mix(mix(root, tip, k), sheen, gust * sheenAmt * k); }
`;
export function field(expr) {
  const js = new Function('x', 'z', `const {sin,cos,exp,sqrt,min,max,abs,pow,floor}=Math;
    const clamp=(v,a,b)=>min(max(v,a),b), mix=(a,b,t)=>a+(b-a)*t, length2=(x,z)=>Math.hypot(x,z);
    const smoothstep=(a,b,v)=>{const t=clamp((v-a)/(b-a),0,1);return t*t*(3-2*t);};
    return ${expr};`);
  return { js, glsl: name => `float ${name}(vec2 p){ float x = p.x, z = p.y; return ${expr}; }\n` };
}

export function terrain(h, colors, { size = 800, seg = 240, y0 = -2, y1 = 10 } = {}) {
  const g = new THREE.PlaneGeometry(size, size, seg, seg); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, h.js(p.getX(i), p.getZ(i)));
  g.computeVertexNormals();
  return new THREE.Mesh(g, styleMat(colors[0], colors[1], y0, y1));
}

// ---------------------------------------------------------------- grass
// One tile of instanced blades that wraps around the player, so the field is
// endless at a fixed cost. Rolling gust fronts bend blades and brighten their
// tips, which reads as wind ripples moving across the meadow.
// Optional `lush` field (0..1) blends from `dry` colors to `colors`; fields may carry their own uniforms.
// `lean` lays blades over toward the ground (radians at the tip) so short grass reads as a carpet;
// `inner` hollows the tile so a coarse far ring can sit around a dense near one.
// `clump` (0..1) is the share of Voronoi clump cells left bare (BotW/Genshin read as clumps, not carpet);
// `push` bends blades away from the character (uFocus); `flowers` is the share of blades inside flower
// patches that carry a head. `tufts: { spacing, blades }` plants blades in fanned tufts on a jittered grid
// (Genshin's grass is tufts, not single blades); `lawn` scales height where lush (mown lawns vs meadow);
// `gust`/`sheen` set wind speed (blade ripples move at gust / 0.16 m/s) and how much the gust brightens tips.
// Colour (the BotW/Genshin recipe: calm): colors/dry = [root, tip, sheen]. A blade's root is the ground's own colour
// at that spot (turfTint, shared with the map's ground shader), it grades to the tip colour, and wind bands lay the
// sheen colour over the tips. Variation lives in large soft patches; `bladeVar` adds only a little blade-by-blade.
// Blade shape and light (grasslab.html tunes these): `taper` = width falloff exponent, `heightVar` = height spread,
// `spread` = tuft root radius (m), `splay` = blades lean out of their tuft (rad), `curve` = extra arc toward the tip,
// `ao` = darker roots, `facing` = blades turned to the sun read lighter, `backlight` = tips glow when you look toward
// the sun, `glow` pushes sunlit tips into HDR for the bloom pass.
// `cards` > 0 swaps each blade for that many crossed cards carrying a painted tuft of ~12 blades (the FluffyGrass
// technique, github.com/thebenezer/FluffyGrass): dense, soft coverage for few triangles; bladeW is then the card
// width. `topDown` (0..1) turns blades toward the camera and lays them back when seen from above, so they cover the
// ground. Blades shorten to nothing where the mask falls toward an edge and at the rim of the tile.
// `turfFar` (a shared { value: Vector3 } uniform: xy = centre, z = radius of the outermost ring) tells roots how the
// ground is shaded there (turfFar).
export function grass({ height, mask, colors, lush = null, dry = null, count = 90000, radius = 40, bladeH = 0.8, bladeW = 0.12, lean = 0, inner = 0, segs = 4,
  clump = 0, push = 0, flowers = 0, tufts = null, lawn = 1, gust = 2.0, sheen = 0.75,
  taper = 0.8, heightVar = 0.9, spread = 0.09, splay = 0, curve = 0, ao = 0, facing = 0, backlight = 0,
  cards = 0, bladeVar = 0, glow = 0, topDown = 0, turfFar = null }) {
  const pos = [], uv = [], idx = [], cross = [];
  cards = Math.round(cards);
  if (cards > 0) for (let c = 0; c < cards; c++) { // crossed vertical cards, each `segs` rows tall so they can bend
    const b = pos.length / 3;
    for (let i = 0; i <= segs; i++) { const y = i / segs; pos.push(-0.5, y, 0, 0.5, y, 0); uv.push(0, y, 1, y); cross.push(c * Math.PI / cards, c * Math.PI / cards); }
    for (let i = 0; i < segs; i++) { const a = b + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  } else {
    for (let i = 0; i < segs; i++) { const y = i / segs, w = (1 - y) ** taper * 0.5; pos.push(-w, y, 0, w, y, 0); uv.push(0, y, 1, y); cross.push(0, 0); }
    pos.push(0, 1, 0); uv.push(0.5, 1); cross.push(0);
    for (let i = 0; i < segs - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    idx.push((segs - 1) * 2, (segs - 1) * 2 + 1, segs * 2);
  }
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('aCross', new THREE.Float32BufferAttribute(cross, 1));
  geo.setIndex(idx);
  if (tufts) count = Math.round(2 * radius / tufts.spacing) ** 2 * tufts.blades; // exactly one tuft per grid cell
  const off = new Float32Array(count * 2), rnd = new Float32Array(count * 4);
  if (tufts) { // jittered grid of tufts; blades of a tuft fan out from one root and share its keep/height rank (w)
    const n = Math.round(2 * radius / tufts.spacing), s = tufts.spacing; let i = 0;
    const cells = Array.from({ length: n * n }, (_, k) => k); // shuffled, so dropping the tail (lower quality) thins evenly
    for (let k = cells.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [cells[k], cells[j]] = [cells[j], cells[k]]; }
    for (const cell of cells) {
      if (i >= count) break;
      const gx = cell % n, gy = Math.floor(cell / n);
      const cx = -radius + (gx + 0.15 + Math.random() * 0.7) * s, cz = -radius + (gy + 0.15 + Math.random() * 0.7) * s;
      const face = Math.random(), tw = Math.random(), th = Math.random();
      for (let b = 0; b < tufts.blades && i < count; b++, i++) {
        const fan = (face + b / tufts.blades) % 1, a = fan * 6.2831 + Math.PI / 2, d = (0.3 + 0.7 * Math.random()) * spread; // root sits on the side the blade leans to
        off[i * 2] = cx + Math.cos(a) * d; off[i * 2 + 1] = cz + Math.sin(a) * d;
        rnd.set([fan, Math.min(0.999, th * 0.6 + Math.random() * 0.4), Math.random(), tw], i * 4);
      }
    }
  } else for (let i = 0; i < count; i++) {
    off[i * 2] = (Math.random() * 2 - 1) * radius; off[i * 2 + 1] = (Math.random() * 2 - 1) * radius;
    for (let k = 0; k < 4; k++) rnd[i * 4 + k] = Math.random();
  }
  geo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(off, 2));
  geo.setAttribute('aRand', new THREE.InstancedBufferAttribute(rnd, 4));
  geo.instanceCount = count;

  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      ...U, ...height.uniforms, ...mask.uniforms, ...lush?.uniforms, uCenter: { value: new V3() }, uHole: { value: new V3() }, uRadius: { value: radius }, uLean: { value: lean }, uInner: { value: inner }, uClump: { value: clump }, uPush: { value: push }, uFlowers: { value: flowers }, uLawn: { value: lawn }, uGust: { value: gust }, uSheenAmt: { value: sheen }, uTufted: { value: tufts ? 1 : 0 }, uBladeH: { value: bladeH }, uBladeW: { value: bladeW },
      uHeightVar: { value: heightVar }, uSplay: { value: splay }, uCurve: { value: curve }, uAO: { value: ao }, uFacing: { value: facing }, uBacklight: { value: backlight },
      uCards: { value: cards }, uTuft: { value: cards > 0 ? tuftTexture() : null }, uBladeVar: { value: bladeVar }, uGlow: { value: glow }, uTopDown: { value: topDown }, uTurfFar: turfFar ?? { value: new V3(0, 0, 1e6) },
      uBase: { value: new THREE.Color(colors[0]) }, uTip: { value: new THREE.Color(colors[1]) }, uSheen: { value: new THREE.Color(colors[2]) },
      uDryBase: { value: new THREE.Color((dry ?? colors)[0]) }, uDryTip: { value: new THREE.Color((dry ?? colors)[1]) }, uDrySheen: { value: new THREE.Color((dry ?? colors)[2]) },
    },
    vertexShader: /* glsl */`
    uniform float uTime, uRadius, uBladeH, uBladeW, uLean, uInner, uClump, uPush, uFlowers, uLawn, uGust, uTufted, uHeightVar, uSplay, uCurve, uTopDown, uSheenAmt; uniform vec3 uCenter, uHole, uFocus, uLightDir, uTurfFar, uBase, uTip, uSheen, uDryBase, uDryTip, uDrySheen; uniform vec2 uWind;
    attribute vec2 aOffset; attribute vec4 aRand; attribute float aCross;
    varying vec3 vWorld, vRoot, vTipC; varying float vH, vGust, vRand, vLush, vFlower, vFace, vU, vSteep;
    ${GLSL_LIB}${NOISE}${height.glsl('terrainH')}${mask.glsl('grassMask')}${lush ? lush.glsl('grassLush') : 'float grassLush(vec2 p){ return 1.0; }\n'}
    void main(){
      float span = 2.0 * uRadius;
      vec2 wxz = aOffset + span * floor((uCenter.xz - aOffset) / span + 0.5);
      float d = length(wxz - uCenter.xz);
      float m = grassMask(wxz), lu = lushWarp(wxz, grassLush(wxz), smoothstep(0.72, 0.97, m)); // (no stray clumps of the other kind right on an edge) // (mask first: the map's lush field reuses its sample)
      // height: full in open turf, shrinking to nothing into an edge (the presence ramp) and at the rim of the tile
      float h = uBladeH * (1.0 + uHeightVar * (aRand.y - 0.5)) * turfCover(wxz, m, lu) * smoothstep(0.54, 0.92, m) * (1.0 - 0.6 * turfRim(wxz, lu)) * (1.0 - smoothstep(uRadius * 0.62, uRadius * 0.98, d));
      if (uInner > 0.) h *= smoothstep(uInner * 0.85, uInner * 1.15, length(wxz - uHole.xz));
      vec2 mow; vec3 tint = turfTint(wxz, lu, mow); h *= 1.0 - 0.55 * mow.x;
      if (uClump > 0. && uTufted > 0.5 && h > 0.) { // Voronoi clump cells 1.5-4 m: some full, some bare, feathered edges
        vec3 c = clumpCell(wxz);
        float mown = smoothstep(0.5, 0.9, lu); // watered lawns are mown even: no bare cells
        float full = max(step(uClump, c.y), mown), edge = mix(1.0 - smoothstep(0.55, 0.98, c.x), 1.0, mown);
        float keep = mix(0.03, 1.0, full * edge);
        h *= step(aRand.w, keep) * mix(0.75, 1.2, c.z);
      } else if (uClump > 0. && h > 0.) { // keep a blade only where the patch field is high enough for its random rank
        float tuft = smoothstep(uClump - 0.15, uClump + 0.15, grassPatch(wxz)), keep = 0.3 + 0.7 * tuft; // clearings keep sparse short grass
        h *= step(fract(aRand.x * 13.7) * 0.999, keep) * mix(0.5, 1.12, tuft);
      }
      h *= mix(1.0, uLawn, lu); // mown lawns are short, meadows long
      float camD = distance(vec3(wxz.x, uFocus.y, wxz.y), cameraPosition);
      h *= smoothstep(0.5, 1.8, camD + max(cameraPosition.y - uFocus.y, 0.0)); // no giant blades in the lens
      vec2 wd = normalize(uWind); float ws = length(uWind);
      float g = gustAt(wxz, wd, uTime * uGust);
      // root = the ground's colour here (stanford.js groundMat paints the same turf), tip = the tip colour in the same tint
      vec3 sheenC = mix(uDrySheen, uSheen, lu); vTipC = mix(uDryTip, uTip, lu) * tint;
      vRoot = mix(uDryBase, uBase, lu) * tint; vec3 rp = vec3(wxz.x, terrainH(wxz), wxz.y); vRoot = mix(vRoot, turfCanopy(vRoot, vTipC, sheenC, g, uSheenAmt, rp, cameraPosition), turfFar(wxz, uTurfFar, distance(rp, cameraPosition)));
      float bend = ws * (0.2 + 0.85 * g) + sin(uTime * 4.0 + aRand.x * 30.0) * 0.06;
      float y = position.y, ang = aRand.x * 6.2831 + aCross; vU = uv.x;
      vec2 side = vec2(cos(ang), sin(ang));
      vec3 wp = vec3(wxz.x, terrainH(wxz), wxz.y);
      // Seen from above (the usual third-person view) blades turn to face the camera and lie back away from it, so
      // the painted tufts cover the ground instead of reading as thin crossed slivers (camera-facing grass, as in
      // ColinLeung-NiloCat/UnityURP-MobileDrawMeshInstancedIndirectExample). Side-on views keep their random yaw.
      vec3 toCam = cameraPosition - wp; float camH = length(toCam.xz);
      vec2 cf = -vec2(viewMatrix[0][2], viewMatrix[2][2]); // camera forward, xz
      vec2 fromCam = camH > 0.4 ? -toCam.xz / camH : normalize(cf + 1e-4); // ground direction from the camera to the root
      float steep = uTopDown * smoothstep(0.3, 0.8, toCam.y / max(length(toCam), 1e-3));
      vec2 faceSide = vec2(-fromCam.y, fromCam.x);
      if (uLean > 0.) { // lying blades: lean away from a random heading, mostly downwind, curling at the tip
        vec2 ld = normalize(mix(vec2(cos(ang * 1.7), sin(ang * 1.7)), wd, 0.35));
        side = vec2(-ld.y, ld.x); side = vec2(side.x * cos(aCross) - side.y * sin(aCross), side.x * sin(aCross) + side.y * cos(aCross));
        side = normalize(mix(side, faceSide * (dot(side, faceSide) < 0. ? -1. : 1.), steep * 0.8));
        float th = uLean * (0.65 + 0.35 * aRand.w) * (0.45 + 0.55 * y) + bend * 0.35 * y;
        wp.xz += side * position.x * uBladeW * (0.7 + 0.6 * aRand.z);
        wp.xz += ld * h * y * sin(th);
        wp.y += h * y * cos(th);
      } else {
        side = normalize(mix(side, faceSide * (dot(side, faceSide) < 0. ? -1. : 1.), steep * 0.8));
        wp.xz += side * position.x * uBladeW * (0.7 + 0.6 * aRand.z);
        wp.xz += (wd * bend + side.yx * (aRand.w - 0.5) * 0.5) * y * y * h;
        wp.y += y * h * (1.0 - 0.3 * bend * y);
      }
      if (uSplay + uCurve > 0.) { // fan out of the tuft and arc over toward the tip, across the blade's flat side
        float th = (uSplay + uCurve * y) * (0.6 + 0.8 * aRand.w);
        wp.xz += vec2(-side.y, side.x) * h * y * sin(th) * 0.9; wp.y -= h * y * (1.0 - cos(th)) * 0.9;
      }
      float lay = steep * (0.3 + 0.6 * fract(aRand.w * 7.3)); // lie back (radians), tip away from the camera
      wp.xz += fromCam * h * y * sin(lay); wp.y -= h * y * (1.0 - cos(lay));
      if (m > 0.52 && m < 0.93 && h > 0. && aRand.x > 0.45) { // beside an edge some blades lean out over it (down the presence ramp)
        vec2 dm = vec2(grassMask(wxz + vec2(0.35, 0.0)), grassMask(wxz + vec2(0.0, 0.35))) - m; float dl = length(dm);
        if (dl > 0.02) { float k = smoothstep(0.93, 0.7, m) * 0.6; wp.xz -= dm / dl * h * y * k; wp.y -= h * y * k * 0.3; } }
      vSteep = steep;
      vFace = dot(vec2(-side.y, side.x), normalize(uLightDir.xz + 1e-4));
      if (uPush > 0.) { // walk-through: blades lean out of the character's way and flatten a little
        vec2 away = wp.xz - uFocus.xz; float dd = length(away), k = (1.0 - smoothstep(0.3, uPush, dd)) * step(abs(uFocus.y - 1.2 - wp.y), 1.5);
        wp.xz += away / max(dd, 1e-3) * k * y * h * 0.9; wp.y -= k * y * h * 0.45;
      }
      vLush = lu;
      vFlower = step(1.0 - uFlowers, fract(aRand.z * 37.0)) * step(0.5, vLush) * step(0.74, vnoise(wxz * 0.5 + 9.0)); // flowers grow in patches
      vWorld = wp; vH = y; vGust = g; vRand = aRand.z;
      gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
    }`,
    fragmentShader: /* glsl */`${FOG}${SHADOW}
    uniform vec3 uSheen, uDrySheen, uShadeColor, uSunTint, uLightDir; uniform float uShade, uSheenAmt, uAO, uFacing, uBacklight, uCards, uBladeVar, uGlow; uniform sampler2D uTuft;
    ${TOON}
    varying vec3 vWorld, vRoot, vTipC; varying float vH, vGust, vRand, vLush, vFlower, vFace, vU, vSteep;
    void main(){
      float bv = vRand; // per-blade random: the painted blade's own (green channel) on tuft cards
      if (uCards > 0.5) { // painted tuft: blades thin out in the mips, so the cut-off eases with distance to keep coverage
        float cut = mix(0.5, 0.22, smoothstep(6.0, 30.0, distance(vWorld, cameraPosition)));
        vec4 tt = texture2D(uTuft, vec2(vU, vH)); if (tt.r < cut) discard;
        bv = fract(tt.g / max(tt.r, 0.01) + vRand); }
      // one calm gradient: the ground's colour at the root to the tip colour, the wind's sheen laid over the tips
      vec3 sheenC = mix(uDrySheen, uSheen, vLush);
      vec3 col = mix(vRoot, vTipC, smoothstep(0.08, 0.95, vH));
      col = mix(col, sheenC, vGust * vH * vH * uSheenAmt);
      float up = smoothstep(0.1, 0.6, vH); // nothing varies at the root: it must stay the ground's colour
      col *= 1.0 + up * (uBladeVar * (bv - 0.5) * (1.0 - 0.6 * vSteep) + uFacing * (abs(vFace) - 0.5)) - uAO * (1.0 - vSteep) * smoothstep(0.5, 0.0, vH);
      col += sheenC * uBacklight * pow(max(dot(normalize(vWorld - cameraPosition), uLightDir), 0.0), 5.0) * vH * vH; // translucent tips against the sun
      if (vFlower > 0.5 && vH > 0.82) col = vRand > 0.5 ? vec3(0.97, 0.95, 0.88) : vec3(0.98, 0.84, 0.36);
      float lit = shadowAt(vWorld + vec3(0.0, 0.05, 0.0));
      col = toonShade(col, vec3(0.0, 1.0, 0.0), uLightDir.y, lit, uShade); // lit exactly as the ground is
      if (uGlow > 0.) { // sunlit tips pushed past 1.0 so the bloom pass haloes them, strongest looking toward the sun
        float fwd = pow(max(dot(normalize(vWorld - cameraPosition), uLightDir), 0.0), 2.0);
        col *= 1.0 + uGlow * min(uShadowOn, 1.0) * lit * smoothstep(0.45, 1.0, vH) * (0.35 + 0.65 * fwd) * (0.6 + 0.4 * bv); }
      gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
    }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  // follow(p): centre the tile on p. `ahead` pushes it along the view so few blades sit behind the camera;
  // `hole` is where an inner ring (a denser tile) is centred, when this tile is the coarse outer one.
  mesh.userData.follow = (p, ahead = null, hole = null) => {
    mat.uniforms.uCenter.value.copy(p); if (ahead) mat.uniforms.uCenter.value.add(ahead);
    mat.uniforms.uHole.value.copy(hole ?? mat.uniforms.uCenter.value);
  };
  mesh.userData.density = k => { geo.instanceCount = Math.max(1, Math.round(count * k)); };
  return mesh;
}

// ---------------------------------------------------------------- fluffy trees
let leafTex = null;
// Leaf-clump card, painted the Genshin way: a rounded clump outline built from many small pointed
// leaves (almond shapes fanned outward), each lit on its upper-outer edge and darker toward the clump's
// heart. Red = shading term the canopy shader reads; alpha = silhouette (scalloped leaf tips).
export function leafTexture() {
  if (leafTex) return leafTex;
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d'), rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  const leaf = (px, py, ang, len, wid, v) => {
    x.save(); x.translate(px, py); x.rotate(ang);
    x.fillStyle = `rgb(${v},${v},${v})`;
    x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(len * 0.5, -wid, len, 0); x.quadraticCurveTo(len * 0.5, wid, 0, 0); x.fill();
    x.fillStyle = `rgb(${Math.min(255, v + 40)},${Math.min(255, v + 40)},${Math.min(255, v + 40)})`; // lit upper edge
    x.beginPath(); x.moveTo(len * 0.15, -wid * 0.15); x.quadraticCurveTo(len * 0.5, -wid * 0.95, len * 0.95, -wid * 0.05); x.quadraticCurveTo(len * 0.5, -wid * 0.45, len * 0.15, -wid * 0.15); x.fill();
    x.restore();
  };
  // inner fill so the clump never shows holes at its heart
  x.fillStyle = 'rgb(140,140,140)'; x.beginPath(); x.arc(S / 2, S / 2, S * 0.3, 0, 7); x.fill();
  for (let i = 0; i < 150; i++) { // back to front: inner, darker leaves first; rim leaves last and brightest
    const t = i / 150, a = rnd() * Math.PI * 2, d = S * (0.06 + 0.3 * Math.sqrt(t) * (0.75 + 0.25 * rnd()));
    const px = S / 2 + Math.cos(a) * d, py = S / 2 + Math.sin(a) * d * 0.92;
    const up = Math.max(0, -Math.sin(a)) * 30; // top of the clump catches more light
    leaf(px, py, a + (rnd() - 0.5) * (1.8 - t), S * (0.08 + 0.05 * rnd()), S * (0.032 + 0.016 * rnd()), (150 + 60 * t + up + rnd() * 25) | 0); // gentle core-to-rim ramp
  }
  leafTex = new THREE.CanvasTexture(c);
  leafTex.generateMipmaps = true; leafTex.minFilter = THREE.LinearMipmapLinearFilter; leafTex.anisotropy = 4;
  return leafTex;
}

// Leaf-cluster card (the fluffy anime-tree look, after github.com/leoawen/fluffytree-threejs): a loose spray of
// small pointed leaves with gaps between them, so a canopy built from many small cards gets a crisp, leafy fringe
// instead of round puffs. Red = per-leaf shading term (lit tips, darker bases); alpha = silhouette.
let clusterTex = null;
export function clusterTexture() {
  if (clusterTex) return clusterTex;
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d'), rnd = (() => { let s = 11; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  const leaf = (px, py, ang, len, wid, v) => {
    x.save(); x.translate(px, py); x.rotate(ang);
    const g = x.createLinearGradient(0, 0, len, 0); g.addColorStop(0, `rgb(${v - 50},${v - 50},${v - 50})`); g.addColorStop(1, `rgb(${v + 25},${v + 25},${v + 25})`);
    x.fillStyle = g; x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(len * 0.45, -wid, len, 0); x.quadraticCurveTo(len * 0.45, wid, 0, 0); x.fill();
    x.restore();
  };
  for (let i = 0; i < 26; i++) { // leaves fanned around the spray's centre, upper ones lighter
    const a = rnd() * Math.PI * 2, d = S * (0.04 + 0.16 * rnd());
    const px = S / 2 + Math.cos(a) * d, py = S / 2 + Math.sin(a) * d, up = Math.max(0, -Math.sin(a)) * 40;
    leaf(px, py, a + (rnd() - 0.5) * 0.9, S * (0.2 + 0.1 * rnd()), S * (0.045 + 0.02 * rnd()), (165 + up + rnd() * 30) | 0);
  }
  clusterTex = new THREE.CanvasTexture(c);
  clusterTex.generateMipmaps = true; clusterTex.minFilter = THREE.LinearMipmapLinearFilter; clusterTex.anisotropy = 4;
  return clusterTex;
}

// Genshin/BotW-style canopy: camera-facing leaf cards scattered on cluster
// surfaces with normals borrowed from the cluster spheres, so the canopy
// shades like a few big soft volumes (shadow / mid / lit) instead of noise.
// Dark inner spheres fill the gaps and cast the canopy's shadow.
export function fluffyTree(r, { trunkH = 5, R = 4, clusters = 6, leaf, trunk = ['#3b3328', '#6a5a48'], leafSize = 1, density = 1, sphereSeg = [14, 10], fadeFar = 0 } = {}) {
  const g = new THREE.Group();
  const centers = [{ c: new V3(0, trunkH + R * 0.35, 0), r: R * 0.75 }];
  for (let i = 0; i < clusters; i++) {
    const a = r() * Math.PI * 2, el = r() * 0.9;
    centers.push({
      c: new V3(Math.cos(a) * R * 0.75 * Math.cos(el), trunkH + R * 0.2 + Math.sin(el) * R * 0.6, Math.sin(a) * R * 0.75 * Math.cos(el)),
      r: R * (0.42 + r() * 0.25),
    });
  }
  if (trunkH > 0) {
    const top = new V3(0, trunkH, 0), mid = new V3((r() - 0.5) * R * 0.15, trunkH * 0.55, (r() - 0.5) * R * 0.15);
    const wood = [segGeo(new V3(), mid, R * 0.11, R * 0.09), segGeo(mid, top, R * 0.09, R * 0.07),
      at(new THREE.SphereGeometry(R * 0.09, 8, 6), mid.x, mid.y, mid.z)];
    for (const { c } of centers.slice(1)) wood.push(segGeo(top.clone().lerp(mid, r() * 0.5), c.clone().lerp(top, 0.3), R * 0.06, R * 0.025, 5));
    g.add(new THREE.Mesh(mergeGeometries(wood), styleMat(trunk[0], trunk[1], 0, trunkH + R, { local: true, camFade: true })));
  }
  const inner = centers.map(({ c, r: cr }) => at(new THREE.SphereGeometry(1, ...sphereSeg), c.x, c.y, c.z, cr * 0.82, cr * 0.72, cr * 0.82));
  g.add(new THREE.Mesh(mergeGeometries(inner), styleMat(leaf[0], leaf[1], trunkH - R * 0.3, trunkH + R * 1.4, { shadeScale: 0.7, local: true, camFade: true, tintVar: 1 })));

  const P = [], N = [], C = [], UV = [], RA = [], I = [];
  const tc = new V3(0, trunkH + R * 0.3, 0), d = new V3();
  let q = 0;
  for (const { c, r: cr } of centers) {
    const n = Math.round(44 * density * (cr / 2) ** 2 + 14);
    for (let k = 0; k < n; k++) {
      do d.set(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1); while (d.lengthSq() > 1 || d.lengthSq() < 0.02);
      d.normalize();
      const p = c.clone().addScaledVector(d, cr * (0.72 + r() * 0.3));
      const nrm = p.clone().sub(tc).normalize().lerp(d, 0.55).normalize();
      const rr = r();
      for (const [cx, cy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        P.push(p.x, p.y, p.z); N.push(nrm.x, nrm.y, nrm.z); C.push(cx, cy); UV.push((cx + 1) / 2, (cy + 1) / 2); RA.push(rr);
      }
      I.push(q, q + 1, q + 2, q, q + 2, q + 3); q += 4;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  geo.setAttribute('aCorner', new THREE.Float32BufferAttribute(C, 2));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
  geo.setAttribute('aRand', new THREE.Float32BufferAttribute(RA, 1));
  geo.setIndex(I);
  const leaves = new THREE.Mesh(geo, leafMaterial({ size: R * 0.26 * leafSize, leaf, baseY: trunkH - R * 0.3, topY: trunkH + R * 1.4, fadeFar }));
  leaves.frustumCulled = false;
  g.add(leaves);
  return { group: g, leaves, trunkR: trunkH > 0 ? R * 0.14 : R * 0.6 };
}

// Camera-facing leaf cards (geometry: position = card centre, normal = shading normal, aCorner, uv, aRand).
// size = card half-width (m). sway > 0 moves cards exactly like styleMat({ sway }) moves wood, so leaves stay on
// their branches; 0 keeps the older canopy wobble.
// aspect > 1 makes each card an ellipse wider than tall; spin < 1 keeps cards near level (1 = any rotation).
// tex: 'puff' (round painted clumps) or 'cluster' (sprays of small leaves). ramp: 0 = three hard toon bands,
// 1 = one smooth shadow -> mid -> lit gradient across the crown, darkened in cast shadow (fluffytree-threejs).
export function leafMaterial({ size, leaf, baseY, topY, fadeFar = 0, sway = 0, aspect = 1, spin = 1, tex = 'puff', ramp = 0, glow = 0 }) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      ...U, uMap: { value: tex === 'cluster' ? clusterTexture() : leafTexture() }, uLeaf: { value: size }, uRamp: { value: ramp },
      uLeafShade: { value: new THREE.Color(leaf[0]) }, uLeafMid: { value: new THREE.Color(leaf[1]) }, uLeafLit: { value: new THREE.Color(leaf[2]) },
      uBaseY: { value: baseY }, uTopY: { value: topY }, uFadeFar: { value: fadeFar }, uLodFade: { value: new THREE.Vector3() }, uTint: { value: 1 }, uSway: { value: sway }, uAspect: { value: aspect }, uSpin: { value: spin }, uGlow: { value: glow },
    },
    vertexShader: /* glsl */`
    uniform float uTime, uLeaf, uFadeFar, uSway, uAspect, uSpin; uniform vec3 uFocus; attribute vec2 aCorner; attribute float aRand;
    varying vec3 vWorld, vN, vOrigin; varying vec2 vUv; varying float vRand, vLY;
    void main(){
      vLY = position.y;
      mat4 M = modelMatrix;
      #ifdef USE_INSTANCING
      M = modelMatrix * instanceMatrix;
      #endif
      vec4 wc = M * vec4(position, 1.0);
      if (uSway > 0.) { float k = uSway * max(wc.y - M[3].y, 0.) * 0.02; // kit.js VS
        wc.x += sin(uTime * 1.4 + M[3].x * 0.3 + wc.y * 0.15) * k; wc.z += cos(uTime * 1.1 + M[3].z * 0.3) * k * 0.7; }
      else { float k = max(wc.y - M[3].y, 0.) * 0.012;
        wc.x += sin(uTime * 1.3 + M[3].x + wc.y * 0.2) * k; wc.z += cos(uTime * 1.0 + M[3].z) * k * 0.6; }
      vWorld = wc.xyz; vOrigin = M[3].xyz; vN = normalize(mat3(M) * normal); vUv = uv; vRand = aRand;
      vec4 mv = viewMatrix * wc;
      float a = (aRand - 0.5) * 6.2831 * uSpin + sin(uTime * 2.0 + aRand * 20.0) * 0.08;
      float fade = uFadeFar > 0. ? 1.0 - smoothstep(uFadeFar * 0.7, uFadeFar, -mv.z) : 1.0; // far canopies fall back to their fill spheres
      // whole cards shrink away near the lens and around the camera-to-character sightline (never a slab in view)
      vec3 ab = uFocus - cameraPosition; float t = dot(wc.xyz - cameraPosition, ab) / max(dot(ab, ab), 1e-4);
      fade *= smoothstep(1.2, 3.8, distance(wc.xyz, cameraPosition));
      if (t > 0.0 && t < 1.0) { float r = mix(4.2, 1.8, t); fade *= smoothstep(r * 0.55, r, distance(wc.xyz, cameraPosition + ab * t)); }
      fade *= max(smoothstep(2.2, 3.4, distance(wc.xz, uFocus.xz)), smoothstep(uFocus.y + 1.6, uFocus.y + 2.8, wc.y)); // head-room pocket
      mv.xy += mat2(cos(a), -sin(a), sin(a), cos(a)) * (aCorner * vec2(sqrt(uAspect), 1.0 / sqrt(uAspect))) * uLeaf * length(M[0].xyz) * fade * (0.8 + 0.4 * fract(aRand * 7.0));
      gl_Position = projectionMatrix * mv;
    }`,
    fragmentShader: /* glsl */`${FOG}${SHADOW}${CAMFADE}
    uniform sampler2D uMap; uniform vec3 uLeafShade, uLeafMid, uLeafLit, uLightDir, uSunTint; uniform float uBaseY, uTopY, uTint, uRamp, uGlow;
    varying vec3 vWorld, vN, vOrigin; varying vec2 vUv; varying float vRand, vLY;
    void main(){
      vec4 tx = texture2D(uMap, vUv); if (tx.a < 0.5) discard;
      camFade(vWorld); lodFade(vOrigin);
      vec3 n = normalize(vN);
      float sh = shadowAt(vWorld + n * 0.6);
      float l = (dot(n, uLightDir) * 0.5 + 0.5) * mix(0.72, 1.0, sh) + (vRand - 0.5) * 0.16 + (tx.r - 0.7) * 0.3;
      vec3 col = mix(uLeafShade, uLeafMid, smoothstep(0.2, 0.34, l));
      col = mix(col, uLeafLit * uSunTint, smoothstep(0.52, 0.64, l));
      if (uRamp > 0.) {
        float d = dot(n, uLightDir) + (tx.r - 0.7) * 0.55 + (vRand - 0.5) * 0.14;
        vec3 soft = mix(uLeafShade, uLeafMid, smoothstep(-0.75, 0.3, d));
        soft = mix(soft, uLeafLit * uSunTint, smoothstep(0.2, 1.0, d));
        soft = mix(soft * mix(vec3(0.62, 0.7, 0.86), vec3(1.0), 0.25), soft, sh); // cast shadow: darker and cooler
        col = mix(col, soft, uRamp);
      }
      col *= mix(0.82, 1.04, clamp((vLY - uBaseY) / (uTopY - uBaseY), 0., 1.));
      float th = fract(sin(dot(vOrigin.xz, vec2(12.9898, 78.233))) * 43758.5453); // each tree its own hue
      col *= mix(vec3(1.0), mix(vec3(1.06, 1.03, 0.86), vec3(0.88, 0.98, 1.05), th) * (0.92 + 0.14 * fract(th * 7.3)), uTint);
      float back = pow(max(dot(normalize(vWorld - cameraPosition), uLightDir), 0.0), 6.0);
      float day = min(uShadowOn, 1.0); // the glow is sunlight's: none by moonlight
      col += uLeafLit * (0.5 + uGlow * day) * back * sh; // backlit glow
      // sunlit leaves pushed past 1.0, so the bloom pass haloes the bright side of the crown
      if (uGlow > 0.) col *= 1.0 + uGlow * day * sh * smoothstep(0.35, 0.9, dot(n, uLightDir) + (tx.r - 0.7) * 0.5);
      gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
    }`,
  });
}

// ---------------------------------------------------------------- birds
export function birds({ count = 40, center = [0, 0], spread = 40, y = [12, 40], radius = [12, 45], color = '#ffffff' } = {}) {
  const pos = [-0.05, 0, 0.22, 0.05, 0, 0.22, 0, 0, -0.25,
    0.03, 0, 0.12, 0.03, 0, -0.12, 0.62, 0, -0.1,
    -0.03, 0, 0.12, -0.62, 0, -0.1, -0.03, 0, -0.12];
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const path = new Float32Array(count * 4), move = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    path.set([center[0] + (Math.random() - 0.5) * spread, center[1] + (Math.random() - 0.5) * spread,
      radius[0] + Math.random() * (radius[1] - radius[0]), y[0] + Math.random() * (y[1] - y[0])], i * 4);
    move.set([Math.random() * 6.28, (Math.random() < 0.5 ? -1 : 1) * (6 + Math.random() * 5), 1 + Math.random() * 3, 1.2 + Math.random() * 0.6], i * 4);
  }
  geo.setAttribute('aPath', new THREE.InstancedBufferAttribute(path, 4));
  geo.setAttribute('aMove', new THREE.InstancedBufferAttribute(move, 4));
  geo.instanceCount = count;
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { ...U, uCol: { value: new THREE.Color(color) } },
    vertexShader: /* glsl */`
    uniform float uTime; attribute vec4 aPath, aMove; varying vec3 vWorld; varying float vShade;
    void main(){
      float a = aMove.x + uTime * aMove.y / aPath.z;
      vec3 c = vec3(aPath.x + cos(a) * aPath.z, aPath.w + sin(uTime * 0.4 + aMove.x) * aMove.z, aPath.y + sin(a) * aPath.z);
      vec3 fwd = vec3(-sin(a), 0.0, cos(a)) * sign(aMove.y);
      vec3 right = normalize(cross(fwd, vec3(0.0, 1.0, 0.0)));
      float flap = sin(uTime * 9.0 + aMove.x * 5.0);
      vec3 p = position * aMove.w;
      p.y += abs(position.x) * flap * 0.9 * aMove.w;
      vec3 wp = c + right * p.x + vec3(0.0, p.y, 0.0) + fwd * p.z;
      vWorld = wp; vShade = 0.86 + 0.14 * flap;
      gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
    }`,
    fragmentShader: /* glsl */`${FOG}
    uniform vec3 uCol; varying vec3 vWorld; varying float vShade;
    void main(){ gl_FragColor = vec4(applyFog(uCol * vShade, vWorld), 1.0); }`,
  }));
  mesh.frustumCulled = false;
  return mesh;
}

// ---------------------------------------------------------------- footprints
// Ring buffer of oval prints dropped every stride; they fade out over `life` seconds.
export function footprints(height, { max = 500, life = 60, color = '#6f8fd0', stride = 0.72 } = {}) {
  const geo = new THREE.PlaneGeometry(0.2, 0.34); geo.rotateX(-Math.PI / 2);
  const birth = new THREE.InstancedBufferAttribute(new Float32Array(max).fill(-1e5), 1);
  geo.setAttribute('aBirth', birth);
  const mesh = new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    uniforms: { ...U, uLife: { value: life }, uPrint: { value: new THREE.Color(color) } },
    vertexShader: /* glsl */`
    uniform float uTime; attribute float aBirth; varying vec2 vUv; varying float vAge; varying vec3 vWorld;
    void main(){ vUv = uv; vAge = uTime - aBirth; vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
      vWorld = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: /* glsl */`${FOG}
    uniform vec3 uPrint; uniform float uLife; varying vec2 vUv; varying float vAge; varying vec3 vWorld;
    void main(){
      vec2 q = (vUv - 0.5) * vec2(2.0, 2.0);
      float a = 1.0 - smoothstep(0.75, 1.0, length(q));
      float fade = 1.0 - clamp(vAge / uLife, 0.0, 1.0);
      vec3 col = mix(uPrint, uPrint * 0.8, smoothstep(-0.6, 0.6, q.y));
      gl_FragColor = vec4(applyFog(col, vWorld), a * fade * 0.8);
    }`,
  }), max);
  mesh.frustumCulled = false;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new V3(1, 1, 1), p = new V3();
  let i = 0, acc = 0, foot = 1;
  mesh.userData.update = (dt, t, st) => {
    if (st.speed < 0.5) return;
    acc += st.speed * dt;
    if (acc < stride) return;
    acc = 0; foot = -foot;
    const f = st.facing, side = 0.13 * foot;
    p.set(st.pos.x + Math.cos(f) * side, 0, st.pos.z - Math.sin(f) * side);
    p.y = height.js(p.x, p.z) + 0.05;
    m.compose(p, q.setFromEuler(e.set(0, f, 0)), one);
    mesh.setMatrixAt(i, m); birth.setX(i, t);
    i = (i + 1) % max;
    mesh.instanceMatrix.needsUpdate = true; birth.needsUpdate = true;
  };
  return mesh;
}

// A tuft of ~11 tapered, curving blades fanned from the bottom edge. Red = coverage (white on black); green = a
// random value per blade, so the shader can shade each painted blade on its own (bladeVar).
let tuftTex = null;
export function tuftTexture() {
  if (tuftTex) return tuftTex;
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d'), rnd = (() => { let s = 5; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  x.fillStyle = '#000'; x.fillRect(0, 0, S, S);
  const N = 11, order = Array.from({ length: N }, (_, i) => i).sort(() => rnd() - 0.5); // painted in random order: blades overlap
  for (const i of order) {
    const f = (i + rnd() * 0.6) / N - 0.5, rx = S * (0.5 + f * 0.6), h = S * (0.55 + 0.43 * rnd() * (1 - Math.abs(f) * 0.8)) - 4;
    const w = S * (0.03 + 0.018 * rnd()), lean = f * S * 0.5 + (rnd() - 0.5) * S * 0.14, tx = Math.min(S - 3, Math.max(3, rx + lean)), ty = S - h;
    x.fillStyle = `rgb(255, ${Math.round(rnd() * 255)}, 0)`;
    x.beginPath(); x.moveTo(rx - w, S); // left edge up to the tip, right edge back down: a tapered, gently bowed blade
    x.quadraticCurveTo(rx - w + lean * 0.25, S - h * 0.55, tx, ty);
    x.quadraticCurveTo(rx + w + lean * 0.3, S - h * 0.5, rx + w, S); x.fill();
  }
  tuftTex = new THREE.CanvasTexture(c);
  tuftTex.generateMipmaps = true; tuftTex.minFilter = THREE.LinearMipmapLinearFilter; tuftTex.wrapS = tuftTex.wrapT = THREE.ClampToEdgeWrapping;
  return tuftTex;
}

// One layer ('near' | 'far') of a grass preset (foliage-presets.js) on a turf ({ height, mask, lush? }).
export function grassLayer(G, turf, layer) {
  const { spacing, blades, ...L } = G[layer];
  return grass({ colors: G.lush, dry: G.dry, ...turf, ...G.shared, ...L, tufts: { spacing, blades } });
}
