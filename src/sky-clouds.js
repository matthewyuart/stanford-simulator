// Volumetric clouds, baked. A cumulus deck (and a cirrus sheet above it) is ray-marched into a lat-long panorama
// that the sky dome reads with one texture lookup per pixel, the way Petalwake (github.com/jjcm/petalwake) does it.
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
const float RP = 520000.0, H0 = 1800.0, H1 = 5000.0, SIGMA = 0.045;
float rm(float v, float a, float b){ return clamp((v - a) / (b - a), 0.0, 1.0); }
// fine: with the erosion detail (the view march); the light march skips it
// A cumulus has one flat face, its base. Above it the cloud is a dome over its cover cell (highest where the cover
// field peaks, sinking to nothing at the cell's edge), and the dome's height is pushed up and down by the billow
// noise, so the top and sides are stacked round lobes with a turret or two, never a plane.
float density(vec3 p, float alt, bool fine, out float hf){
  hf = (alt - H0) / (H1 - H0);
  if (hf <= 0.0 || hf >= 1.0) return 0.0;
  vec2 w = cloudField(p.xz, 2.0);                                     // (a smoothed field: no small stray cells)
  float far = smoothstep(12000.0, 30000.0, length(p.xz));             // a fuller bank toward the horizon
  float r = cloudRaw(w.x, uCloudCover, far * 0.07) - 0.6;            // thin cover makes nothing: every cloud a deliberate shape
  if (r <= 0.0) return 0.0;
  vec3 q = p / 6900.0; q.y *= 1.25;
  vec4 n = texture(uNoise3, q), n2 = texture(uNoise3, q * 3.7 + 0.31);   // inverted Worley at two scales (and a finer pair inside each)
  float billow = n.r * 0.6 + n.b * 0.2 + n2.r * 0.2;
  float top = mix(0.36, 0.95, pow(w.y, 0.9)) * (1.0 + 0.25 * far) * sqrt(min(r / 0.9, 1.0)) * (0.5 + 1.0 * billow); // each cell to its own height
  if (top < 0.13) return 0.0;                                          // too shallow to be a cloud: no stray puffs
  float prof = smoothstep(0.0, 0.04, hf) * smoothstep(1.05, 0.12, hf / top);
  float base = rm(billow, 1.0 - prof * 0.93, 1.0);
  if (base <= 0.0) return 0.0;
  if (fine) base = rm(base, (n.g * 0.6 + n2.g * 0.4) * 0.5, 1.0);
  base *= smoothstep(0.0, 0.3, base);                                 // crumbs at the edge thin out to nothing instead of standing alone
  return base * mix(0.75, 1.25, hf);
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
    float dt = (t1 - t0) / float(STEPS);
    float t = t0 + dt * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uJitter);
    for (int i = 0; i < STEPS; i++) {
      vec3 p = ro + rd * t; float hf, d = density(p, length(p - C) - RP, true, hf);
      if (d > 0.002) {
        float od = 0.0, ls = 70.0, h2; vec3 lp = p;
        for (int j = 0; j < 6; j++) { lp += uKey * ls; od += density(lp, length(lp - C) - RP, false, h2) * ls; ls *= 1.75; }
        od *= 0.009; float beer = max(exp(-od), 0.28 * exp(-od * 0.15)); // a soft terminator a few hundred metres deep, and a floor: never grey 
        float a = 1.0 - exp(-d * SIGMA * dt), w = T * a * exp(-t * 2.6e-5);
        acc += w * vec3(beer, min(hf * 2.2, 1.0), 1.0); // bases sit in their own shade
        T *= 1.0 - a;
        if (T < 0.012) break;
      }
      t += dt;
    }
  }
  float hz = smoothstep(0.0, 0.03, rd.y);                                 // meet the haze cleanly at the horizon line
  gl_FragColor = vec4(acc, 1.0 - T) * hz * uWeight;
}`;

// The dome's lookup. uPanoMix: x, y = weights of the two panoramas (one is 0 except during a cross-fade),
// z = the drift turn / 2 pi.
export const CLOUD_PANO = /* glsl */`
uniform sampler2D uPanoA, uPanoB; uniform vec3 uPanoMix;
vec4 cloudPano(vec3 d){
  vec2 uv = vec2(atan(d.z, d.x) * 0.15915494 + 0.5 - uPanoMix.z, pow(asin(clamp(d.y, 0.0, 1.0)) * 0.63661977, 0.75)); // v = elevation^0.75: more rows low down, still ~10 texels a degree overhead
  vec2 dx = dFdx(uv), dy = dFdy(uv); dx.x -= floor(dx.x + 0.5); dy.x -= floor(dy.x + 0.5); // no seam at the azimuth wrap
  vec4 c = vec4(0.0);
  if (uPanoMix.x > 0.0) c += uPanoMix.x * textureGrad(uPanoA, uv, dx, dy);
  if (uPanoMix.y > 0.0) c += uPanoMix.y * textureGrad(uPanoB, uv, dx, dy);
  return c;
}`;

// noiseTex: the uniform holding sky.js's 2D noise. Returns { uniforms, update(renderer, key, cover, turn, dt), finish() }.
export function createCloudBaker(noiseTex, tier = () => 2) { // tier: 0 Low, 1 Medium, 2 High (kit.js QUALITY)
  const N3 = 96, STRIPS = 32;
  const panoRT = () => {
    const rt = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: false });
    rt.texture.wrapS = THREE.RepeatWrapping; rt.texture.wrapT = THREE.ClampToEdgeWrapping; rt.texture.anisotropy = 4;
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
      defines: { STEPS: 64 }, vertexShader: VS, fragmentShader: BAKE_FS, depthTest: false, depthWrite: false,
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
    const steps = low ? 40 : 64; if (mat.defines.STEPS !== steps) { mat.defines.STEPS = steps; mat.needsUpdate = true; }
    job = { rt, back, H, passes: 2, cursor: 0, quick, key: key.clone(), cover };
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
      if (job.cursor === job.total - 1) rt.texture.generateMipmaps = true;             // mips once, as the last strip lands
      renderer.setRenderTarget(rt); renderer.render(scene, cam);
    }
    rt.scissorTest = false;
    if (job.cursor < job.total) return;
    renderer.setRenderTarget(null); rt.texture.generateMipmaps = false;                 // (leaving the target builds the mips)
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
        if (fade >= fadeLen) { front = job.back; state = 'idle'; job = null; if (sync) continue; }
      }
      break;
    }
    show();
  };
  return { uniforms, update, get busy() { return state !== 'idle'; }, get renderer() { return lastRenderer; },
    get target() { return front < 0 ? null : rts[front]; }, get noise3() { return noise3; }, rebake() { baked.cover = -1; } }; // (debug handles)
}
