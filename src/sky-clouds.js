// Volumetric clouds, baked. A cumulus deck (and a cirrus sheet above it) is ray-marched into a lat-long panorama
// that the sky dome reads with one texture lookup per pixel, the way Petalwake (github.com/jjcm/petalwake) does it.
// Memory: one RGBA8 panorama at rest (4096x1280 = 21 MB on High, 3072x960 = 12 MB on Medium, 2048x640 = 5 MB on
// Low); the second exists only while a new bake is drawn and faded in.
//
// Unlike a fixed-afternoon sky, ours runs a 24 h clock, so the panorama holds no colour, only what the light did:
//   R  sunlit amount (transmittance toward the sun or moon, with a multiple-scattering floor and a powder term)
//   G  height in the deck (lavender bases .. bright tops)
//   B  how much of the cloud is this side of the haze (far towers sink into the horizon colour)
//   A  opacity
// all premultiplied by opacity. The dome colours it from the time-of-day palette, so only the sun moving (or the
// cover changing) needs a new bake. A bake is sliced into strips over ~1 s of frames into a spare target and then
// cross-faded in, so there is never a hitch or a pop; a jump in time bakes in a few frames instead.
//
// The deck sits on a deliberately small planet (R = 520 km), so it curves down to the horizon and distant towers
// stack up into a bank behind the foothills. Shapes: the shared cover field (clouds.js, also the ground shadows),
// a per-cell tower height, flat bases, and inverted-Worley billows eroded by finer Worley from a small tileable 3D
// noise texture (generated once on the GPU). 8-bit targets throughout: no float-buffer extension needed.
import * as THREE from 'three';
import { CLOUD_COVER } from './clouds.js';

const TRI = new THREE.BufferGeometry();
TRI.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const VS = /* glsl */`varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// Tileable 3D noise. R: billows (Worley 3 + 6 cells, a little value noise), G: erosion detail (Worley 16, value 24 + 48).
const NOISE3_FS = /* glsl */`precision highp float; varying vec2 vUv; uniform float uZ;
vec3 h33(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float h13(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float worley(vec3 u, float P){ vec3 p = u * P, i = floor(p), f = fract(p); float d = 1.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 g = vec3(float(x), float(y), float(z)), r = g + h33(mod(i + g, P) + P * 7.3) - f; d = min(d, dot(r, r)); }
  return 1.0 - min(sqrt(d), 1.0); }
float vnoise(vec3 u, float P){ vec3 p = u * P, i = floor(p), f = fract(p), w = f * f * (3.0 - 2.0 * f);
  #define H(a, b, c) h13(mod(i + vec3(a, b, c), P) + P * 3.1)
  return mix(mix(mix(H(0, 0, 0), H(1, 0, 0), w.x), mix(H(0, 1, 0), H(1, 1, 0), w.x), w.y),
             mix(mix(H(0, 0, 1), H(1, 0, 1), w.x), mix(H(0, 1, 1), H(1, 1, 1), w.x), w.y), w.z); }
void main(){ vec3 u = vec3(vUv, uZ);
  float shape = worley(u, 3.0) * 0.62 + worley(u, 6.0) * 0.26 + vnoise(u, 12.0) * 0.12;
  float det = worley(u, 16.0) * 0.6 + (vnoise(u, 24.0) * 0.6 + vnoise(u, 48.0) * 0.4) * 0.4;
  gl_FragColor = vec4(shape, det, worley(u, 6.0), 1.0); }`;

const BAKE_FS = /* glsl */`precision highp float; precision highp sampler3D;
varying vec2 vUv;
uniform sampler3D uNoise3; uniform sampler2D uCloudTex; uniform vec3 uKey; uniform float uCloudCover, uJitter, uWeight;
${CLOUD_COVER}
const float RP = 520000.0, H0 = 1200.0, H1 = 7100.0, SIGMA = 0.25; // (dense: a cloud's edge is its surface, found exactly, not a fringe the steps would band)
float rm(float v, float a, float b){ return clamp((v - a) / (b - a), 0.0, 1.0); }
// det: how much of the erosion detail to cut (the view march: all of it close by, none far off, where a crumb would
// be thinner than a step and comb; the light march: none)
// Cumulus congestus: broad-based heaps, about as wide as tall or wider, a flat base and a top built of stacked
// round billows. Each cover cell is a dome (height ~ sqrt of how far inside the cell you are), and the round 3D
// billows (inverted Worley: spheres, at two sizes) push the cell's own outline in and out before the dome is taken,
// so they swell the sides as well as the top: cauliflower all the way round, no cliffs, cones or spires. The billows
// only act near and inside a cell, so nothing floats off as a speck. Nothing forms within a few km of the map's
// middle: a cloud straight overhead is only a grey underside filling the sky.
float density(vec3 p, float alt, float det, out float hf){
  hf = (alt - H0) / (H1 - H0);
  if (hf <= 0.0 || hf >= 1.0) return 0.0;
  vec2 w = cloudField(p.xz, 2.0);                                     // (a smoothed field: no small stray cells)
  float L = length(p.xz), far = smoothstep(9000.0, 26000.0, L);       // a fuller, taller bank toward the horizon
  float e = cloudRaw(w.x, uCloudCover, far * 0.06) - 0.35;
  e = min(e, 1.2) - 1.6 * (1.0 - smoothstep(4500.0, 11000.0, L));   // (the clearing: seen from under, a cumulus is all grey base)
  if (e <= -0.08) return 0.0;
  float tall = mix(0.3, 0.72, smoothstep(0.36, 0.56, textureLod(uCloudTex, p.xz / 37000.0 + 0.21, 1.0).a)); // whole masses heap high or stay low
  if (hf > tall * 1.6) return 0.0;
  vec3 q = p / 5600.0;
  vec4 n = texture(uNoise3, q), n2 = texture(uNoise3, q * 3.1 + 0.31);
  e += ((n.r - 0.52) * 0.75 + (n2.r - 0.5) * 0.32) * smoothstep(-0.08, 0.2, e);
  if (e <= 0.0) return 0.0;
  float top = tall * (1.0 + 0.15 * far) * sqrt(min(e / 1.3, 1.0));   // (height follows width: a narrow cell cannot be a spire)
  float base = (1.0 - hf / max(top, 0.02)) * 1.5;
  if (base <= 0.0) return 0.0;
  base = min(base, 1.0) * smoothstep(0.0, 0.03, hf);
  if (det > 0.0) base = rm(base, (n.g * 0.6 + n2.g * 0.4) * 0.2 * det, 1.0);
  base *= smoothstep(0.0, 0.3, base);                                 // crumbs at the edge thin out to nothing instead of standing alone
  return base * mix(0.8, 1.3, hf);
}
float shellFar(vec3 ro, vec3 rd, float r){ float b = dot(ro, rd), h = b * b - (dot(ro, ro) - r * r); return h < 0.0 ? -1.0 : -b + sqrt(h); }
void main(){
  float az = (vUv.x - 0.5) * 6.2831853, el = pow(vUv.y, 1.3333333) * 1.5707963;   // texel -> direction (CLOUD_PANO inverts it)
  vec3 rd = vec3(cos(az) * cos(el), sin(el), sin(az) * cos(el));
  vec3 C = vec3(0.0, -RP, 0.0), ro = vec3(0.0, 40.0, 0.0);
  vec3 acc = vec3(0.0); float T = 1.0;
  float t0 = shellFar(ro - C, rd, RP + H0), t1 = shellFar(ro - C, rd, RP + H1);
  if (t0 > 0.0 && t1 > t0) {
    t1 = min(t1, t0 + 46000.0);
    // Samples sit on fixed shells around the eye, the same for every ray (their spacing grows with distance at a
    // constant ratio: near towers are cut finely, far ones, small on the dome, coarsely). Neighbouring rays then
    // sample at the same depths, so a silhouette that grazes between two shells is trimmed along a smooth line
    // instead of row by row (combing) or texel by texel (dither).
    const float TMIN = 1150.0, GK = pow(64000.0 / TMIN, 1.0 / float(STEPS));
    float t = TMIN * pow(GK, uJitter), dt; // (no per-texel jitter: it dithers thin edges into dots)
    bool inside = false;
    for (int i = 0; i < STEPS; i++, t += dt) { dt = t * (GK - 1.0);
      if (t < t0) continue;
      if (t > t1) break;
      float det = 1.0 - smoothstep(5000.0, 16000.0, t);
      vec3 p = ro + rd * t; float hf, ts = t, alt0 = length(p - C) - RP, d = density(p, alt0, det, hf);
      if (d <= 0.002) inside = false;
      else {
        if (!inside) { // entering a cloud: find its surface between the last sample and this one and take this sample
          inside = true; // just under it, so the cloud's edge and the light on its skin are exact, not a step deep
          float ta = max(t - dt / GK, t0), tb = t, hm;
          for (int k = 0; k < 4; k++) { float tm = 0.5 * (ta + tb); vec3 pm = ro + rd * tm; if (density(pm, length(pm - C) - RP, det, hm) > 0.002) tb = tm; else ta = tm; }
          ts = tb + min(dt, 160.0) * 0.5; p = ro + rd * ts; alt0 = length(p - C) - RP; d = max(density(p, length(p - C) - RP, det, hf), 0.003);
        }
        float od = 0.0, ls = 85.0, h2; vec3 lp = p;
        for (int j = 0; j < 6; j++) { lp += uKey * ls; od += density(lp, length(lp - C) - RP, 0.0, h2) * ls; ls *= 1.75; }
        od *= 0.014; float beer = max(exp(-od), 0.42 * exp(-od * 0.12));
        beer = max(beer, 0.62 * (1.0 - smoothstep(0.0, 0.5, density(p + vec3(0.0, 300.0, 0.0), alt0 + 300.0, 0.0, h2)))); // open sky above: the top of a billow on a shaded face is a half-tone, so the face keeps its form // a soft terminator a few hundred metres deep, and a floor: never grey 
        float a = 1.0 - exp(-d * SIGMA * dt), w = T * a * exp(-ts * 0.6e-5);
        acc += w * vec3(beer, min(hf * 2.2, 1.0), 1.0); // bases sit in their own shade
        T *= 1.0 - a;
        if (T < 0.012) break;
      }
    }
  }
  float hz = smoothstep(0.0, 0.03, rd.y);                                 // meet the haze cleanly at the horizon line
  gl_FragColor = vec4(acc, 1.0 - T) * hz * uWeight;
}`;

// The dome's lookup. uPanoMix: x, y = weights of the two panoramas (one is 0 except during a cross-fade),
// z = the drift turn / 2 pi.
export const CLOUD_PANO = /* glsl */`
uniform sampler2D uPanoA, uPanoB; uniform vec3 uPanoMix;
// The panorama is a third of the screen's resolution: read through a cubic B-spline (4 bilinear taps), so the painted
// edge the dome cuts from it is a smooth curve, not texel stairs. (No mips: no seam at the azimuth wrap.)
vec4 pano4(sampler2D t, vec2 uv){
  vec2 sz = vec2(textureSize(t, 0)), st = uv * sz - 0.5, f = fract(st), i = st - f, f2 = f * f, f3 = f2 * f;
  vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0, w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0, w3 = f3 / 6.0, w2 = 1.0 - w0 - w1 - w3;
  vec2 g0 = w0 + w1, g1 = w2 + w3, h0 = (i - 0.5 + w1 / g0) / sz, h1 = (i + 1.5 + w3 / g1) / sz;
  return g0.y * (g0.x * texture(t, vec2(h0.x, h0.y)) + g1.x * texture(t, vec2(h1.x, h0.y))) + g1.y * (g0.x * texture(t, vec2(h0.x, h1.y)) + g1.x * texture(t, vec2(h1.x, h1.y)));
}
vec4 cloudPano(vec3 d){
  vec2 uv = vec2(atan(d.z, d.x) * 0.15915494 + 0.5 - uPanoMix.z, pow(asin(clamp(d.y, 0.0, 1.0)) * 0.63661977, 0.75)); // v = elevation^0.75: more rows low down, still ~10 texels a degree overhead
  vec4 c = vec4(0.0);
  if (uPanoMix.x > 0.0) c += uPanoMix.x * pano4(uPanoA, uv);
  if (uPanoMix.y > 0.0) c += uPanoMix.y * pano4(uPanoB, uv);
  return c;
}`;

// noiseTex: the uniform holding sky.js's 2D noise. Returns { uniforms, update(renderer, key, cover, turn, dt), finish() }.
export function createCloudBaker(noiseTex, tier = () => 2) { // tier: 0 Low, 1 Medium, 2 High (kit.js QUALITY)
  const N3 = 96, STRIPS = 40; // (40 divides every panorama height)
  const panoRT = () => {
    // no mips: the panorama is coarser than the screen everywhere (and a lat-long map only gets more oversampled toward the zenith)
    const rt = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, generateMipmaps: false });
    rt.texture.wrapS = THREE.RepeatWrapping; rt.texture.wrapT = THREE.ClampToEdgeWrapping;
    return rt;
  };
  const rts = [panoRT(), panoRT()];
  const uniforms = { uPanoA: { value: rts[0].texture }, uPanoB: { value: rts[1].texture }, uPanoMix: { value: new THREE.Vector3(0, 0, 0) } };
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(TRI, null);
  quad.frustumCulled = false; scene.add(quad);
  let noise3 = null, mat = null, lastRenderer = null;
  let front = -1, state = 'idle', job = null, fade = 0, fadeLen = 0; // front: the panorama on show (-1: none yet)
  const baked = { key: new THREE.Vector3(), cover: -1 }, key = new THREE.Vector3();

  const init = renderer => {
    const rt3 = new THREE.WebGL3DRenderTarget(N3, N3, N3, { depthBuffer: false });
    Object.assign(rt3.texture, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, wrapR: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
    const m = new THREE.ShaderMaterial({ uniforms: { uZ: { value: 0 } }, vertexShader: VS, fragmentShader: NOISE3_FS, depthTest: false, depthWrite: false });
    quad.material = m;
    for (let z = 0; z < N3; z++) { m.uniforms.uZ.value = (z + 0.5) / N3; renderer.setRenderTarget(rt3, z); renderer.render(scene, cam); }
    m.dispose(); noise3 = rt3.texture;
    mat = new THREE.ShaderMaterial({
      defines: { STEPS: 224 }, vertexShader: VS, fragmentShader: BAKE_FS, depthTest: false, depthWrite: false,
      uniforms: { uNoise3: { value: noise3 }, uCloudTex: noiseTex, uKey: { value: new THREE.Vector3(0, 1, 0) }, uCloudCover: { value: 0.5 }, uJitter: { value: 0 }, uWeight: { value: 1 } },
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.ZeroFactor,
    });
  };

  // Nested inside the frame's own render (like a Reflector), so everything it touches is put back.
  const guard = (renderer, fn) => {
    const rt = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel(), xr = renderer.xr.enabled, sh = renderer.shadowMap.autoUpdate, ac = renderer.autoClear;
    renderer.xr.enabled = false; renderer.shadowMap.autoUpdate = false; renderer.autoClear = false;
    try { fn(); } finally { renderer.xr.enabled = xr; renderer.shadowMap.autoUpdate = sh; renderer.autoClear = ac; renderer.setRenderTarget(rt, face, mip); }
  };

  const start = (renderer, cover, quick) => {
    const q = renderer.capabilities.maxTextureSize < 4096 ? 0 : tier(), low = q < 1;        // the panorama follows the quality preset
    const W = [2048, 3072, 4096][q], H = W * 5 / 16, back = front === 0 ? 1 : 0, rt = rts[back];
    if (rt.width !== W) rt.setSize(W, H);
    // shells from 1.65 to 64 km; a ray only evaluates the ones inside the deck (about 45% of them), so this is close to what the old two marches of 64 cost
    const steps = [112, 160, 224][q]; if (mat.defines.STEPS !== steps) { mat.defines.STEPS = steps; mat.needsUpdate = true; }
    job = { rt, back, H, passes: 1, cursor: 0, quick, key: key.clone(), cover };
    job.total = job.passes * STRIPS;
    mat.uniforms.uKey.value.copy(key); mat.uniforms.uCloudCover.value = cover;
    state = 'bake';
  };
  const strips = (renderer, n) => {
    const { rt, H, passes } = job, sh = H / STRIPS;
    quad.material = mat; rt.scissorTest = true;
    for (let i = 0; i < n && job.cursor < job.total; i++, job.cursor++) {
      const pass = Math.floor(job.cursor / STRIPS), strip = job.cursor % STRIPS;
      mat.uniforms.uJitter.value = (pass + 0.5) / passes; mat.uniforms.uWeight.value = 1 / passes;
      mat.blendDst = mat.blendDstAlpha = pass ? THREE.OneFactor : THREE.ZeroFactor; // the first pass overwrites, the rest accumulate
      rt.scissor.set(0, strip * sh, rt.width, sh);
      renderer.setRenderTarget(rt); renderer.render(scene, cam);
    }
    rt.scissorTest = false;
    if (job.cursor < job.total) return;
    baked.key.copy(job.key); baked.cover = job.cover;
    fadeLen = job.quick ? 0 : 0.9; fade = 0; state = 'fade';
  };
  const show = () => { const m = uniforms.uPanoMix.value, k = fadeLen > 0 ? Math.min(fade / fadeLen, 1) : 1, s = k * k * (3 - 2 * k);
    if (state === 'fade') { m.x = job.back === 0 ? s : front < 0 ? 0 : 1 - s; m.y = job.back === 1 ? s : front < 0 ? 0 : 1 - s; }
    else { m.x = front === 0 ? 1 : 0; m.y = front === 1 ? 1 : 0; } };

  // keyDir: the light on the clouds (world); turn: the drift angle (rad); dt: real seconds since the last call
  const update = (renderer, keyDir, cover, turn, dt, sync = false) => {
    lastRenderer = renderer;
    const c = Math.cos(turn), s = Math.sin(turn);
    key.set(keyDir.x * c + keyDir.z * s, keyDir.y, keyDir.z * c - keyDir.x * s).normalize(); // into the cloud frame
    uniforms.uPanoMix.value.z = turn / (2 * Math.PI);
    for (let guardN = 0; guardN < 8; guardN++) {
      if (state === 'idle') {
        const moved = baked.cover < 0 ? 9 : baked.key.angleTo(key), dc = Math.abs(cover - baked.cover);
        if (moved < 0.07 && dc < 0.03) break;
        guard(renderer, () => { if (!mat) init(renderer); start(renderer, cover, front < 0 ? false : moved > 0.4 || dc > 0.15); });
        if (front < 0) job.first = true;
      }
      if (state === 'bake') {
        guard(renderer, () => strips(renderer, sync ? 1e9 : job.quick || job.first ? 4 : 1));
        if (state === 'bake') break;
      }
      if (state === 'fade') {
        fade += sync ? 1e9 : dt;
        if (fade >= fadeLen) { front = job.back; state = 'idle'; job = null; rts[1 - front].dispose(); if (sync) continue; } // the old panorama's memory goes back until the next bake
      }
      break;
    }
    show();
  };
  return { uniforms, update, get busy() { return state !== 'idle'; }, get renderer() { return lastRenderer; },
    get target() { return front < 0 ? null : rts[front]; }, get noise3() { return noise3; }, get mat() { return mat; }, rebake() { baked.cover = -1; } }; // (debug handles)
}
