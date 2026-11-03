// Painted sky + time of day for Triton (Genshin / BotW feel).
//
// Sky: one dome shader. Gradient (horizon -> mid -> top) with an aerial-perspective haze strip, sunset/sunrise
// colour bands strongest on the sun's side (and a faint Belt of Venus opposite), a soft sun disc with a layered
// halo, a phase-lit moon, rotating stars, a cumulus layer with toon two-tone shading and bright rims, a cirrus
// streak layer and a band of cloud heads sitting on the horizon. All noise comes from one small tileable texture
// baked at startup, so the whole sky is ~6 texture reads per pixel.
//
// The horizon colour is shared with the FOG chunk in kit.js: `fogColor(dir)` (uHorizon plus a sun-side glow that
// depends only on the horizontal view direction) is exactly what the sky shows at and below the horizon, so
// distant terrain melts into the sky whichever way you look.
//
// Time of day: a 0-24 h clock (PDT, 21 June, 37.43 N). The sun follows the real solar arc; the palette is keyframed
// (night, blue hour, dawn, sunrise, morning, noon, golden afternoon, golden hour, sunset, dusk) and drives the
// light direction and tint, shade colour, sky, clouds, fog colour and density, shadow strength, a night grade and
// uNight (0 day .. 1 night) for lit windows, lanterns and stars.
import * as THREE from 'three';

const D2R = Math.PI / 180;
const LAT = 37.43 * D2R;          // Stanford
const DEC = 23.44 * D2R;          // 21 June (summer solstice)
const SOLAR_NOON = 13.17;         // clock time (PDT) of solar noon at 122.17 W
const MOON_LAG = 165 * D2R, MOON_DEC = -14 * D2R; // a waxing gibbous moon, up from early evening to dawn

// Direction to a body (unit vector, +x east, +y up, +z south) from its hour angle and declination.
function horizontal(H, dec, out = new THREE.Vector3()) {
  const sa = Math.sin(LAT) * Math.sin(dec) + Math.cos(LAT) * Math.cos(dec) * Math.cos(H);
  const east = -Math.cos(dec) * Math.sin(H);
  const north = Math.sin(dec) * Math.cos(LAT) - Math.cos(dec) * Math.sin(LAT) * Math.cos(H);
  return out.set(east, sa, -north).normalize();
}
export const sunDir = (hour, out) => horizontal((hour - SOLAR_NOON) * 15 * D2R, DEC, out);
export const moonDir = (hour, out) => horizontal((hour - SOLAR_NOON) * 15 * D2R - MOON_LAG, MOON_DEC, out);

// ---------------------------------------------------------------- keyframes
// Colours are sRGB hex; numbers interpolate linearly, colours in linear space, eased between keys.
// sun: light tint on lit faces; shade/shadeAmt: shade colour (legacy model) and shade strength; fill/bounce: linear
// multipliers for the hue-preserving shade model (cool sky fill in shadow, warm ground bounce on down faces);
// glow: the sun-side horizon glow (fog + sky); band/bandAmt: the sunset band above the horizon;
// fog: [distance density 1/m, height-fog density, height falloff 1/m, max, desaturation] (look-research §2.4: noon
// gives ~15 % haze at 300 m, ~42 % at 1 km); shadow: sun-shadow strength; cshadow: cloud-shadow darkening;
// grade/gradeMul/desat: the night exposure grade on lit surfaces (emissive windows and lanterns bypass it);
// cover: cloud cover; halo: sun halo strength; bloom: extra bloom; stars.
const K = (h, o) => ({ h, ...o });
const NIGHT = { // readable blue (Genshin night paving ~#5683ae, sky indigo, never black)
  skyTop: '#16264e', skyMid: '#24406e', horizon: '#3a5a80', band: '#3a5a80', bandAmt: 0, glow: '#000000',
  sun: '#c4d4ff', shade: '#3a4a92', shadeAmt: 0.55, fill: [0.36, 0.44, 0.66], bounce: [0.05, 0.06, 0.09],
  cloudLit: '#3e5890', cloudShade: '#1c2c58', rim: '#5d78b6', cover: 0.3,
  fog: [0.0006, 0.0005, 1 / 30, 0.85, 0.35], shadow: 0, cshadow: 0, grade: 1, gradeMul: '#c2d0f2', desat: 0.35, halo: 0, bloom: 0.04, stars: 1,
};
const BLUE_DEEP = {
  skyTop: '#1a2a62', skyMid: '#30489a', horizon: '#5a6cae', band: '#7c70b0', bandAmt: 0.3, glow: '#140e26',
  sun: '#c0c8f4', shade: '#3c4a96', shadeAmt: 0.55, fill: [0.36, 0.42, 0.64], bounce: [0.08, 0.07, 0.09],
  cloudLit: '#5a6aac', cloudShade: '#252f6e', rim: '#a094cc', cover: 0.36,
  fog: [0.0007, 0.0008, 1 / 28, 0.88, 0.3], shadow: 0, cshadow: 0, grade: 0.85, gradeMul: '#ccd2ee', desat: 0.26, halo: 0.2, bloom: 0.03, stars: 0.7,
};
const KEYS = [
  K(0, NIGHT),
  K(3.9, NIGHT),
  K(4.65, BLUE_DEEP),
  K(5.3, { // morning blue hour: lavender sky, rosy horizon
    skyTop: '#22357e', skyMid: '#5a6cb4', horizon: '#c0a4c6', band: '#e6a2b2', bandAmt: 0.5, glow: '#3c2030',
    sun: '#d4b4d4', shade: '#4a559c', shadeAmt: 0.56, fill: [0.38, 0.42, 0.62], bounce: [0.14, 0.11, 0.12],
    cloudLit: '#bca2c8', cloudShade: '#4c5194', rim: '#ffc0b8', cover: 0.44,
    fog: [0.0012, 0.002, 1 / 22, 0.92, 0.3], shadow: 0, cshadow: 0, grade: 0.5, gradeMul: '#d4d4f0', desat: 0.18, halo: 0.4, bloom: 0.02, stars: 0.25 }),
  K(5.9, { // sunrise: peach horizon, pink band, first light, the marine layer in the valley
    skyTop: '#3a5aac', skyMid: '#97a2d8', horizon: '#ffc6a0', band: '#ff9e88', bandAmt: 0.7, glow: '#ff9440',
    sun: '#ffb27c', shade: '#6468b0', shadeAmt: 0.6, fill: [0.42, 0.46, 0.64], bounce: [0.30, 0.22, 0.16],
    cloudLit: '#ffd0b4', cloudShade: '#8a80b8', rim: '#fff0c8', cover: 0.45,
    fog: [0.001, 0.0016, 1 / 20, 0.94, 0.28], shadow: 0.35, cshadow: 0.08, grade: 0.12, gradeMul: '#e0dcf4', desat: 0.08, halo: 1, bloom: 0, stars: 0 }),
  K(6.5, { // low morning sun, misty
    skyTop: '#4574c4', skyMid: '#a6b9e2', horizon: '#ffdcb8', band: '#ffc29c', bandAmt: 0.4, glow: '#ff9c58',
    sun: '#ffcc98', shade: '#7078b8', shadeAmt: 0.6, fill: [0.42, 0.47, 0.63], bounce: [0.32, 0.23, 0.14],
    cloudLit: '#fff0dc', cloudShade: '#9a9cc8', rim: '#fff4d0', cover: 0.46,
    fog: [0.0008, 0.0011, 1 / 22, 0.92, 0.25], shadow: 0.8, cshadow: 0.15, grade: 0, gradeMul: '#ffffff', desat: 0, halo: 1, bloom: 0, stars: 0 }),
  K(9, { // crisp morning
    skyTop: '#3a7ed8', skyMid: '#98c4f0', horizon: '#e2ecf2', band: '#ffffff', bandAmt: 0, glow: '#3a3226',
    sun: '#fff6e6', shade: '#7a8ac6', shadeAmt: 0.58, fill: [0.42, 0.50, 0.60], bounce: [0.30, 0.22, 0.12],
    cloudLit: '#ffffff', cloudShade: '#a8b8de', rim: '#ffffff', cover: 0.5,
    fog: [0.0006, 0.0004, 1 / 30, 0.9, 0.22], shadow: 1, cshadow: 0.28, grade: 0, gradeMul: '#ffffff', desat: 0, halo: 0.8, bloom: 0, stars: 0 }),
  K(13, { // noon: deep blue zenith, white cumulus
    skyTop: '#1c6cd0', skyMid: '#4aa4ea', horizon: '#c6ecf6', band: '#ffffff', bandAmt: 0, glow: '#262420',
    sun: '#fffaf0', shade: '#7c8cca', shadeAmt: 0.56, fill: [0.40, 0.52, 0.62], bounce: [0.30, 0.22, 0.12],
    cloudLit: '#ffffff', cloudShade: '#a6cdee', rim: '#ffffff', cover: 0.55,
    fog: [0.00055, 0.0002, 1 / 35, 0.9, 0.22], shadow: 1, cshadow: 0.3, grade: 0, gradeMul: '#ffffff', desat: 0, halo: 0.7, bloom: 0, stars: 0 }),
  K(17.5, { // golden afternoon: the original Stanford palette
    skyTop: '#2a6ccc', skyMid: '#62a8e6', horizon: '#e6ecdc', band: '#ffd6ae', bandAmt: 0.12, glow: '#3c2a12',
    sun: '#fff0d6', shade: '#7f86bd', shadeAmt: 0.58, fill: [0.40, 0.48, 0.62], bounce: [0.34, 0.24, 0.12],
    cloudLit: '#fff8ec', cloudShade: '#aec4e6', rim: '#fff2d8', cover: 0.5,
    fog: [0.00055, 0.00025, 1 / 32, 0.9, 0.18], shadow: 1, cshadow: 0.28, grade: 0, gradeMul: '#ffffff', desat: 0, halo: 0.85, bloom: 0, stars: 0 }),
  K(19.4, { // golden hour: warmer bounce, bluer fill
    skyTop: '#4466ba', skyMid: '#a4acd8', horizon: '#ffd4a2', band: '#ffb27c', bandAmt: 0.5, glow: '#ff9840',
    sun: '#ffc286', shade: '#7270b2', shadeAmt: 0.6, fill: [0.36, 0.42, 0.64], bounce: [0.42, 0.26, 0.10],
    cloudLit: '#ffdcb8', cloudShade: '#9a90c2', rim: '#ffe6b0', cover: 0.5,
    fog: [0.0007, 0.0004, 1 / 30, 0.92, 0.15], shadow: 0.9, cshadow: 0.2, grade: 0, gradeMul: '#ffffff', desat: 0, halo: 1, bloom: 0, stars: 0 }),
  K(20.45, { // sunset: orange horizon, coral band, violet zenith
    skyTop: '#2e4496', skyMid: '#8a7fbc', horizon: '#ffa46c', band: '#ff7c6c', bandAmt: 0.85, glow: '#ff7228',
    sun: '#ff9058', shade: '#5c5aa4', shadeAmt: 0.62, fill: [0.38, 0.38, 0.62], bounce: [0.40, 0.22, 0.10],
    cloudLit: '#ffa486', cloudShade: '#6a5ea2', rim: '#ffd090', cover: 0.5,
    fog: [0.0009, 0.0008, 1 / 30, 0.92, 0.15], shadow: 0.25, cshadow: 0.05, grade: 0.1, gradeMul: '#ece0f0', desat: 0.05, halo: 1, bloom: 0, stars: 0 }),
  K(21.05, { // dusk: afterglow under a deepening blue
    skyTop: '#1b2a72', skyMid: '#4c4e9e', horizon: '#d08c92', band: '#c47a9c', bandAmt: 0.6, glow: '#5a2418',
    sun: '#c098b4', shade: '#424892', shadeAmt: 0.56, fill: [0.36, 0.36, 0.58], bounce: [0.20, 0.14, 0.10],
    cloudLit: '#c88ca4', cloudShade: '#3d4088', rim: '#ff9e80', cover: 0.45,
    fog: [0.0008, 0.0008, 1 / 30, 0.9, 0.25], shadow: 0, cshadow: 0, grade: 0.45, gradeMul: '#d6d2ee', desat: 0.15, halo: 0.5, bloom: 0.02, stars: 0.2 }),
  K(21.7, BLUE_DEEP),
  K(22.6, NIGHT),
  K(24, NIGHT),
];
const COLOR_KEYS = ['skyTop', 'skyMid', 'horizon', 'band', 'glow', 'sun', 'shade', 'cloudLit', 'cloudShade', 'rim', 'gradeMul'];
const LIN = KEYS.map(k => {
  const o = { ...k };
  for (const c of COLOR_KEYS) o[c] = new THREE.Color(k[c]);
  for (const c of ['fill', 'bounce']) o[c] = new THREE.Color().setRGB(...k[c]); // already linear multipliers
  o.fog = k.fog.slice();
  return o;
});

export function paletteAt(hour, out = {}) {
  hour = ((hour % 24) + 24) % 24;
  let i = 0; while (i < LIN.length - 2 && LIN[i + 1].h <= hour) i++;
  const a = LIN[i], b = LIN[i + 1], t0 = (hour - a.h) / Math.max(b.h - a.h, 1e-6), t = t0 * t0 * (3 - 2 * t0);
  for (const k in a) {
    if (k === 'h') continue;
    if (a[k].isColor) (out[k] ??= new THREE.Color()).copy(a[k]).lerp(b[k], t);
    else if (Array.isArray(a[k])) out[k] = a[k].map((v, j) => v + (b[k][j] - v) * t);
    else out[k] = a[k] + (b[k] - a[k]) * t;
  }
  return out;
}

// ---------------------------------------------------------------- noise texture
// 256^2 tileable RGBA: R = billowy Perlin-Worley (cumulus heads), G = value fbm (erosion detail),
// B = fine Worley (cauliflower edges), A = smooth low fbm (coverage / cirrus / horizon bank).
function noiseTexture(N = 256) {
  let s = 1337; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const lattice = P => Float32Array.from({ length: P * P }, rnd);
  const vnoise = (L, P, x, y) => { // x, y in [0, P)
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const g = (i, j) => L[((j % P + P) % P) * P + ((i % P + P) % P)];
    const a = g(xi, yi), b = g(xi + 1, yi), c = g(xi, yi + 1), d = g(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  const fbm = (Ls, P0, x, y, oct, gain = 0.5) => { let f = 0, amp = 0.5, w = 0; for (let o = 0; o < oct; o++) { const P = P0 << o; f += amp * vnoise(Ls[o], P, x * P, y * P); w += amp; amp *= gain; } return f / w; };
  const cellPts = P => Float32Array.from({ length: P * P * 2 }, rnd);
  const worley = (pts, P, x, y) => { // x, y in [0,1): distance to the nearest feature point (wrapping), ~0..1
    const gx = x * P, gy = y * P, ix = Math.floor(gx), iy = Math.floor(gy); let d = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const cx = ix + i, cy = iy + j, k = (((cy % P) + P) % P) * P + (((cx % P) + P) % P);
      const dx = cx + pts[2 * k] - gx, dy = cy + pts[2 * k + 1] - gy; d = Math.min(d, dx * dx + dy * dy);
    }
    return Math.sqrt(d);
  };
  const L4 = [4, 8, 16, 32, 64].map(lattice), L8 = [8, 16, 32, 64, 128].map(lattice), L3 = [3, 6, 12, 24].map(lattice);
  const W5 = cellPts(5), W10 = cellPts(10), W14 = cellPts(14), W28 = cellPts(28);
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, k = (y * N + x) * 4;
    const pf = fbm(L4, 4, u, v, 4);
    const w = 1 - Math.min(1, worley(W5, 5, u, v) * 1.25) * 0.65 - Math.min(1, worley(W10, 10, u, v) * 1.3) * 0.35;
    const pw = Math.min(1, Math.max(0, w * 0.62 + pf * 0.55 - 0.08));
    const g = fbm(L8, 8, u, v, 5);
    const b = 1 - Math.min(1, worley(W14, 14, u, v) * 1.2) * 0.6 - Math.min(1, worley(W28, 28, u, v) * 1.3) * 0.4;
    const a = fbm(L3, 3, u, v, 4);
    data[k] = pw * 255; data[k + 1] = g * 255; data[k + 2] = Math.max(0, b) * 255; data[k + 3] = a * 255;
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

// ---------------------------------------------------------------- sky dome
// FOG (kit.js) supplies fogColor(), so the sky's horizon is exactly the fog colour.
export function createSky(U, FOG) {
  const uniforms = {
    ...U,
    uNoise: { value: (U.uCloudTex.value = noiseTexture()) }, // shared with the cloud shadows (kit SHADOW)
    uMoonDir: { value: new THREE.Vector3(0, 1, 0) }, uKeyDir: { value: new THREE.Vector3(0, 1, 0) },
    uBandCol: { value: new THREE.Color() }, uBandAmt: { value: 0 },
    uCloudLit: { value: new THREE.Color() }, uCloudShade: { value: new THREE.Color() }, uRimCol: { value: new THREE.Color() },
    uHalo: { value: 1 }, uStars: { value: 0 }, uSunCol: { value: new THREE.Color() },
    uStarRot: { value: new THREE.Matrix3() }, uSunVis: { value: 1 },
  };
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms,
    vertexShader: /* glsl */`varying vec3 vWorld;
      void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp; gl_Position.z = gl_Position.w * 0.9999995; }`, // on the far plane
    fragmentShader: /* glsl */`${FOG}
    uniform vec3 uSkyTop, uSkyMid, uShadeColor, uSunTint, uMoonDir, uKeyDir, uBandCol, uCloudLit, uCloudShade, uRimCol, uSunCol;
    uniform float uBandAmt, uCloudCover, uCloudH, uHalo, uStars, uNight, uTime, uSunVis;
    uniform sampler2D uNoise; uniform mat3 uStarRot; uniform vec2 uCloudDrift;
    varying vec3 vWorld;
    float hash13(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
    void main(){
      vec3 v = normalize(vWorld - cameraPosition);
      float h = v.y, hp = max(h, 0.0);
      float cs = dot(v, uSunDir), cm = dot(v, uMoonDir);
      vec2 vh = normalize(v.xz + 1e-5), sh = normalize(uSunDir.xz + 1e-5);
      float side = clamp(dot(vh, sh) * 0.5 + 0.5, 0.0, 1.0);                      // 1 toward the sun's azimuth, 0 opposite

      // gradient: horizon -> mid -> top, the horizon side lifted toward the sun
      vec3 c = mix(uHorizon, uSkyMid, smoothstep(0.0, 0.3, pow(hp, 0.75)));
      c = mix(c, uSkyTop, smoothstep(0.12, 0.85, hp));
      // sunset / sunrise band: a soft stripe above the horizon, strongest under the sun, faint opposite
      float bq = (hp - 0.1) / 0.1, band = exp(-bq * bq) * mix(0.3, 1.0, pow(side, 1.5));
      c = mix(c, uBandCol, uBandAmt * band);
      // sun-side scattering glow (the same term the fog uses, carried up into the sky)
      c += uFogGlow * pow(max(cs, 0.0), 3.0) * (1.0 - smoothstep(0.0, 0.55, hp)) * 0.7;

      // stars (rotating about the celestial pole) and a faint milky way
      if (uStars > 0.001 && h > 0.0) {
        vec3 sv = uStarRot * v, sp = sv * 150.0, cell = floor(sp);
        float r = hash13(cell);
        float st = 0.0;
        if (r > 0.93) {
          vec3 o = vec3(hash13(cell + 7.1), hash13(cell + 3.7), hash13(cell + 1.3)) * 0.6 + 0.2;
          float d = length(fract(sp) - o), mag = (r - 0.93) / 0.07;
          float tw = 0.75 + 0.25 * sin(uTime * (1.5 + 3.0 * r) + r * 80.0);
          st = (1.0 - smoothstep(0.0, 0.08 + 0.1 * mag, d)) * (0.35 + 1.4 * mag * mag) * tw;
        }
        float mw = textureLod(uNoise, sv.xz * 0.6 + 0.3, 1.0).g * textureLod(uNoise, sv.xy * 1.7, 1.0).a;
        float gq = dot(sv, normalize(vec3(0.3, 0.2, 0.93))) / 0.18, galaxy = exp(-gq * gq) * smoothstep(0.35, 0.8, mw);
        float vis = uStars * smoothstep(0.0, 0.25, h);
        c += (vec3(0.85, 0.9, 1.0) * st + vec3(0.1, 0.12, 0.2) * galaxy) * vis;
      }

      // moon: a sphere lit by the real sun direction (so the phase is right), with painted maria and a soft halo
      float mr = 0.032;
      vec3 mR = normalize(cross(uMoonDir, vec3(0.0, 1.0, 0.0)) + 1e-5), mU = cross(mR, uMoonDir);
      vec2 mp = vec2(dot(v, mR), dot(v, mU)) / mr;
      float md = length(mp), mVis = smoothstep(-0.02, 0.04, uMoonDir.y) * step(0.0, cm);
      float mAA = fwidth(md) * 1.5;
      if (md < 1.0 + mAA && mVis > 0.0) {
        vec3 n = mR * mp.x + mU * mp.y - uMoonDir * sqrt(max(1.0 - md * md, 0.0));
        float lit = smoothstep(-0.04, 0.12, dot(n, uSunDir));
        float maria = smoothstep(0.5, 0.62, textureLod(uNoise, mp * 0.22 + 0.4, 0.0).a);
        vec3 moon = mix(vec3(1.0, 0.98, 0.9), vec3(0.78, 0.8, 0.86), maria * 0.8) * mix(1.25, 0.55, 1.0 - uNight);
        vec3 dark = c + vec3(0.012, 0.016, 0.03) * uNight;
        float a = (1.0 - smoothstep(1.0 - mAA, 1.0 + mAA, md)) * mVis * mix(0.5, 1.0, uNight);
        c = mix(c, mix(dark, moon, lit), a);
      }
      c += vec3(0.5, 0.58, 0.85) * (pow(max(cm, 0.0), 900.0) * 0.35 + pow(max(cm, 0.0), 60.0) * 0.06) * uNight * mVis;

      // sun disc (crisp edge, hot core)
      float sAA = fwidth(cs) * 1.5, cr = 0.99982;                       // cos(1.1 deg)
      float disc = smoothstep(cr - sAA, cr + sAA, cs);
      c = mix(c, uSunCol * 4.0, disc * uSunVis);                    // HDR: the diffusion bloom picks it up

      // cumulus layer: a curved cloud deck projected over the dome, eroded billows with toon two-tone light
      vec2 drift = uCloudDrift;
      float hc = max(h, 0.0);
      vec2 p = v.xz / (hc * 0.9 + 0.1);
      vec2 uv = p * 0.11 + cameraPosition.xz * (0.11 / uCloudH) + drift; // world-anchored: walking moves under them
      float base = texture2D(uNoise, uv).r, detail = texture2D(uNoise, uv * 3.3 + drift * 1.7 + 0.37).b;
      float cov = texture2D(uNoise, uv * 0.21 + 0.61).a;
      float d = base - (1.0 - detail) * 0.2 * (1.0 - smoothstep(0.3, 0.6, base)); // erode the rims, keep the cores
      float th = mix(0.55, 0.2, clamp(uCloudCover * (0.2 + 1.6 * cov), 0.0, 1.0));
      float aa = fwidth(d) * 1.5 + 0.005;
      float m = smoothstep(th - aa, th + aa, d);
      // light: density falling off toward the light = the lit flank (a fixed overhead bias keeps noon readable)
      vec2 toKey = normalize(uKeyDir.xz + vec2(0.0, 1e-3)) * mix(0.05, 0.025, uKeyDir.y);
      float d2 = texture2D(uNoise, uv + toKey).r;
      float thick = smoothstep(th, th + 0.3, d);
      float L = 0.5 + (base - d2) * 4.0 + (0.35 - thick) * 0.3 + uKeyDir.y * 0.08;
      float lit = smoothstep(0.42, 0.5, L);
      vec3 cc = mix(uCloudShade, uCloudLit, lit) * (1.0 - 0.08 * thick);
      cc = mix(cc, mix(uCloudShade, uHorizon, 0.35), (1.0 - lit) * (1.0 - smoothstep(0.0, 0.25, hc)) * 0.6); // far bellies pick up haze
      float edge = 1.0 - smoothstep(th, th + 0.06, d);
      float toward = pow(max(dot(v, uKeyDir), 0.0), 4.0);
      cc += uRimCol * edge * (0.18 + 1.1 * toward) * m;
      m *= smoothstep(0.015, 0.16, hc);

      // cirrus: thin high streaks that catch the sunset band
      vec2 pc = v.xz / (hc * 0.75 + 0.25);
      vec2 q = vec2(pc.x * 0.8 + pc.y * 0.6, pc.y * 0.8 - pc.x * 0.6);
      float ci = texture2D(uNoise, vec2(q.x * 0.035, q.y * 0.32) + drift * 0.6).g * texture2D(uNoise, q * 0.05 + 0.2).a;
      ci = smoothstep(0.26, 0.42, ci) * smoothstep(0.03, 0.25, hc) * 0.4 * (0.4 + uCloudCover);
      c = mix(c, mix(uCloudLit, uBandCol, uBandAmt * 0.6) * (0.92 + 0.12 * toward), ci);

      // cloud heads on the horizon: a billowy silhouette, top-lit toward the sun, sinking into the haze
      // (only the low band can hold the bank or the mountains: everything below runs for h < 0.2 only, with
      // texture gradients taken outside the branch)
      float az = atan(v.x, v.z) / 6.2831853, bAA = fwidth(h) * 1.5;
      vec2 gx = vec2(dFdx(az), 0.0), gy = vec2(dFdy(az), 0.0);
      #define AZTEX(k, y) textureGrad(uNoise, vec2(az * k, y), gx * k, gy * k)
      if (h < 0.2) {
        float prof = 0.012 + 0.05 * pow(AZTEX(1.3, 0.37).r, 2.2) + 0.022 * AZTEX(5.0, 0.71).b; // low, irregular cloud heads (not a sawtooth)
        prof *= 0.6 + 0.8 * uCloudCover;
        float bank = 1.0 - smoothstep(prof - bAA, prof + bAA, h);
        float btop = smoothstep(prof - 0.045, prof, h);
        vec3 bc = mix(mix(uCloudShade, uCloudLit, 0.35 + 0.45 * side), uCloudLit, btop * (0.5 + 0.5 * side));
        bc = mix(bc, uHorizon, 0.4) + uRimCol * btop * pow(side, 6.0) * 0.25;
        c = mix(c, bc, bank * smoothstep(-0.01, 0.01, h) * 0.75);
      }

      c = mix(c, cc, m);
      // halo over everything (clouds included): a tight bright ring and a broad warm bloom
      float hg = 0.0336 / pow(1.5776 - 1.52 * cs, 1.5);             // Henyey-Greenstein, g = 0.76, / 4 pi
      c += uSunCol * (pow(max(cs, 0.0), 1400.0) * 1.2 + hg * 0.12 + pow(max(cs, 0.0), 10.0) * 0.06) * uHalo * uSunVis;

      // aerial perspective: the last degrees above the horizon (and everything below) are the fog colour
      vec3 fc = fogColor(v);
      c = mix(fc, c, smoothstep(0.0, 0.07, h));

      // Santa Cruz Mountains: the long ridge (Black Mountain, Windy Hill, Skyline, Kings Mountain) 8-15 km off
      // from SSE round to WNW, ~3-4 deg up; faint East Bay hills toward the NE. Their own aerial perspective:
      // a desaturated blue from the palette, paling to the fog colour at the base, so terrain melts into them.
      float A = 180.0 - az * 360.0, mAAh = fwidth(h) * 1.2;          // compass azimuth, degrees
      if (h < 0.1) {
      float n1 = AZTEX(6.0, 0.13).a, n2 = AZTEX(17.0, 0.58).r;
      float env = smoothstep(128.0, 165.0, A) * (1.0 - smoothstep(292.0, 318.0, A));
      float ridge = env * (0.026 + 0.034 * n1 + 0.012 * n2) * (0.85 + 0.35 * exp(-(A - 228.0) * (A - 228.0) / 2500.0));
      float bay = exp(-(A - 75.0) * (A - 75.0) / 1764.0) * (0.007 + 0.011 * AZTEX(9.0, 0.83).a);
      float far = step(ridge, bay);                                 // 1 where the East Bay hills are the outline
      float mprof = max(ridge, bay);
      if (mprof > 0.002 && h < mprof + 0.01) {
        float hill = 1.0 - smoothstep(mprof - mAAh, mprof + mAAh, h);
        vec3 rc = mix(uSkyMid, uShadeColor, 0.45);
        rc = mix(rc, vec3(dot(rc, vec3(0.2126, 0.7152, 0.0722))), 0.3);
        float back = pow(side, 3.0) * (1.0 - smoothstep(0.05, 0.4, uSunDir.y)); // sun low behind the ridge: silhouette
        rc *= mix(1.0, 0.72, back);
        rc += uSunTint * 0.06 * (1.0 - side) * step(0.0, uSunDir.y);
        float woods = smoothstep(0.56, 0.62, textureLod(uNoise, vec2(az * 40.0, h * 22.0 + 0.3), 1.0).g) * smoothstep(0.3, 0.7, h / mprof);
        rc *= 1.0 - 0.12 * woods * (1.0 - far);
        float k = pow(clamp(h / mprof, 0.0, 1.0), 0.65) * mix(0.78, 0.3, far);
        c = mix(c, mix(fc, rc, k), hill);
      }
      }
      gl_FragColor = vec4(c, 1.0);
    }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1200, 48, 24), mat);
  // Drawn after the opaque scene at the far plane, so early-z skips every pixel the world already covers:
  // only visible sky is shaded (at the spawn view ~5% of the screen).
  mesh.renderOrder = 1000; mesh.frustumCulled = false; mesh.userData.isSky = true;
  return { mesh, uniforms };
}

// ---------------------------------------------------------------- tweaks
// Live art-direction sliders applied after the keyframes, so they hold at every hour. Neutral defaults; the
// current set persists in localStorage (triton.sky), and "Copy" puts the non-default values on the clipboard.
// [key, label, min, max, step, default]
export const TWEAK_ROWS = [
  ['skyBright', 'Sky bright', 0.5, 1.5, 0.01, 1],
  ['skySat', 'Sky sat', 0, 2, 0.01, 1],
  ['skyHue', 'Sky hue', -40, 40, 1, 0],
  ['horizon', 'Horizon', 0.6, 1.4, 0.01, 1],
  ['band', 'Sunset band', 0, 2, 0.01, 1],
  ['glow', 'Sun glow', 0, 2, 0.01, 1],
  ['halo', 'Sun halo', 0, 2, 0.01, 1],
  ['sunWarm', 'Sun warmth', -1, 1, 0.01, 0],
  ['sunBright', 'Sun bright', 0.6, 1.4, 0.01, 1],
  ['shade', 'Shade', 0.5, 1.5, 0.01, 1],
  ['clouds', 'Clouds', -0.5, 0.5, 0.01, 0],
  ['cloudBright', 'Cloud bright', 0.6, 1.4, 0.01, 1],
  ['haze', 'Haze', 0, 3, 0.01, 1],
  ['stars', 'Stars', 0, 2, 0.01, 1],
];
const TWEAK = Object.fromEntries(TWEAK_ROWS.map(r => [r[0], r[5]]));
const loadTweak = () => { try { return JSON.parse(localStorage.getItem('triton.sky')) ?? {}; } catch { return {}; } };
const saveTweak = tw => { try { localStorage.setItem('triton.sky', JSON.stringify(tw)); } catch {} };
const WARM = new THREE.Color('#ffa860'), COOL = new THREE.Color('#b8d0ff'), hsl = {};
const sat = (c, s) => { const l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; return c.setRGB(Math.max(0, l + (c.r - l) * s), Math.max(0, l + (c.g - l) * s), Math.max(0, l + (c.b - l) * s)); };
function tweakPalette(P, t) {
  for (const k of ['skyTop', 'skyMid']) { P[k].multiplyScalar(t.skyBright); if (t.skyHue) P[k].offsetHSL(t.skyHue / 360, 0, 0); }
  for (const k of ['skyTop', 'skyMid', 'horizon', 'band']) sat(P[k], t.skySat);
  P.horizon.multiplyScalar(t.horizon);
  P.bandAmt *= t.band; P.glow.multiplyScalar(t.glow); P.halo *= t.halo;
  if (t.sunWarm) P.sun.lerp(t.sunWarm > 0 ? WARM : COOL, Math.abs(t.sunWarm) * 0.6);
  P.sun.multiplyScalar(t.sunBright);
  P.shadeAmt = Math.min(1, P.shadeAmt * t.shade);
  P.cover = THREE.MathUtils.clamp(P.cover + t.clouds, 0, 1);
  for (const k of ['cloudLit', 'cloudShade', 'rim']) P[k].multiplyScalar(t.cloudBright);
  P.fog[0] *= t.haze; P.fog[1] *= t.haze;
  P.stars *= t.stars;
}

// The sky panel: one slider per tweak (with its value), Reset and Copy. Returns the element (starts hidden).
export function skyPanel(day) {
  const el = document.createElement('div'); el.className = 'tune sky hidden';
  const inputs = {};
  const fmt = (v, step) => step >= 1 ? String(Math.round(v)) : v.toFixed(2);
  for (const [k, label, min, max, step, def] of TWEAK_ROWS) {
    const row = document.createElement('label');
    row.innerHTML = `<span>${label}</span><input type="range" min="${min}" max="${max}" step="${step}"><b></b>`;
    const inp = row.querySelector('input'), out = row.querySelector('b');
    const show = () => { inp.value = day.tweak[k]; out.textContent = fmt(day.tweak[k], step); };
    inp.addEventListener('input', () => { day.tweak[k] = +inp.value; out.textContent = fmt(+inp.value, step); day.retweak(); });
    row.addEventListener('dblclick', () => { day.tweak[k] = def; show(); day.retweak(); }); // double-click: reset one
    inputs[k] = show; show(); el.append(row);
  }
  const btns = document.createElement('div'); btns.className = 'btns';
  const reset = Object.assign(document.createElement('button'), { textContent: 'Reset' });
  reset.onclick = () => { Object.assign(day.tweak, TWEAK); for (const f of Object.values(inputs)) f(); day.retweak(); };
  const copy = Object.assign(document.createElement('button'), { textContent: 'Copy' });
  copy.onclick = () => {
    const diff = Object.fromEntries(Object.entries(day.tweak).filter(([k, v]) => v !== TWEAK[k]));
    navigator.clipboard?.writeText(JSON.stringify(diff)).then(() => { copy.textContent = 'Copied'; setTimeout(() => copy.textContent = 'Copy', 1200); }, () => {});
  };
  btns.append(reset, copy); el.append(btns);
  document.body.append(el);
  return el;
}

// ---------------------------------------------------------------- time of day controller
// base: the scene's fog range ({ near, far }) at multiplier 1. hooks: relight() re-bakes lighting-dependent
// caches (tree impostors), bloom() returns the bloom pass (night adds a little).
// azimuth: optional art-direction turn of the whole sun/moon arc, degrees clockwise (0 = true astronomy).
export function timeOfDay({ U, sky, base, hour = 17.5, azimuth = 0, relight = null, bloom = null }) {
  const turn = new THREE.Matrix4().makeRotationY(-azimuth * D2R);
  const P = {}, sun = new THREE.Vector3(), moon = new THREE.Vector3(), key = new THREE.Vector3(), light = new THREE.Vector3();
  const m4 = new THREE.Matrix4(), rx = new THREE.Matrix4().makeRotationX(Math.PI / 2 - LAT);
  let bloomAdd = 0, bakedDir = null, bakedSun = null, lastBake = -1e9, bakeTimer = 0, listeners = [];
  const st = { hour, clock: false, rate: 1 / 60 }; // clock: game hours per real second (1/60 = one game minute per second)
  const tw = { ...TWEAK, ...loadTweak() }; // art-direction offsets on top of the keyframes (skyPanel)

  const relightNow = () => {
    clearTimeout(bakeTimer); bakeTimer = 0; lastBake = performance.now();
    bakedDir = U.uLightDir.value.clone(); bakedSun = U.uSunTint.value.clone();
    relight?.();
  };
  const maybeRelight = () => { // > ~8 deg of light travel (or a big tint change): re-bake, at most every 0.5 s
    if (!relight) return;
    if (!bakedDir) { bakedDir = U.uLightDir.value.clone(); bakedSun = U.uSunTint.value.clone(); return; } // the load-time bake
    const moved = bakedDir.angleTo(U.uLightDir.value) > 8 * D2R;
    const tint = Math.abs(bakedSun.r - U.uSunTint.value.r) + Math.abs(bakedSun.g - U.uSunTint.value.g) + Math.abs(bakedSun.b - U.uSunTint.value.b) > 0.12;
    if (!moved && !tint) return;
    const wait = 500 - (performance.now() - lastBake);
    if (wait <= 0 && !bakeTimer) bakeTimer = setTimeout(relightNow, 0); // never inside a render
    else if (!bakeTimer) bakeTimer = setTimeout(relightNow, wait);
  };

  const apply = () => {
    const h = ((st.hour % 24) + 24) % 24;
    paletteAt(h, P); tweakPalette(P, tw);
    sunDir(h, sun).applyMatrix4(turn); moonDir(h, moon).applyMatrix4(turn);
    const sunAlt = Math.asin(sun.y) / D2R;
    // uNight: 0 in daylight, 1 once the sun is 8 deg under
    const night = THREE.MathUtils.smoothstep(-sunAlt, -4, 8);
    // light: the sun (held at least 9 deg up, so shadows stay readable) by day, the moon (>= 28 deg) by night,
    // swapped through twilight while the shadows are off and the contrast is lowest.
    const lift = (d, minAlt) => { const a = Math.max(Math.asin(d.y), minAlt * D2R), f = Math.hypot(d.x, d.z) || 1; return new THREE.Vector3(d.x / f * Math.cos(a), Math.sin(a), d.z / f * Math.cos(a)); };
    const sw = THREE.MathUtils.smoothstep(-sunAlt, 0.5, 6);
    light.copy(lift(sun, 9)).lerp(lift(moon, 28), sw).normalize();
    key.copy(sw > 0.5 ? moon : sun); // what lights the clouds
    U.uLightDir.value.copy(light);
    U.uSunDir.value.copy(sun);
    U.uSkyTop.value.copy(P.skyTop); U.uSkyMid.value.copy(P.skyMid); U.uHorizon.value.copy(P.horizon);
    U.uSunTint.value.copy(P.sun); U.uShadeColor.value.copy(P.shade); U.uShade.value = P.shadeAmt;
    U.uFogGlow.value.copy(P.glow).multiplyScalar(THREE.MathUtils.smoothstep(sunAlt, -6, 2) * 0.9);
    U.uFogExp.value.set(P.fog[0], P.fog[1], P.fog[2], base.hfogBase ?? -5); U.uFogMisc.value.set(P.fog[3], P.fog[4]);
    U.uFill?.value.copy(P.fill); U.uBounce?.value.copy(P.bounce);
    U.uCloudCover.value = P.cover; U.uCloudSun.value.copy(light);
    U.uCloudShadow.value = P.cshadow * THREE.MathUtils.smoothstep(sunAlt, 3, 12);
    U.uShadowOn.value = P.shadow;
    U.uNight.value = night;
    U.uGradeAmt.value = P.grade; U.uGradeMul.value.copy(P.gradeMul); U.uGradeDesat.value = P.desat;
    if (sky) {
      const s = sky.uniforms;
      s.uMoonDir.value.copy(moon); s.uKeyDir.value.copy(key);
      s.uBandCol.value.copy(P.band); s.uBandAmt.value = P.bandAmt;
      s.uCloudLit.value.copy(P.cloudLit); s.uCloudShade.value.copy(P.cloudShade); s.uRimCol.value.copy(P.rim);
      s.uHalo.value = P.halo; s.uStars.value = Math.max(P.stars, night * night);
      s.uSunCol.value.copy(P.sun).lerp(new THREE.Color(1, 1, 1), 0.35);
      s.uSunVis.value = THREE.MathUtils.smoothstep(sunAlt, -3, 1);
      m4.makeRotationY(h / 24 * Math.PI * 2 * 1.0027).multiply(rx); s.uStarRot.value.setFromMatrix4(m4);
    }
    const b = bloom?.();
    if (b) { b.strength = Math.max(0, b.strength - bloomAdd + P.bloom); bloomAdd = P.bloom; }
    maybeRelight();
    for (const f of listeners) f(st.hour);
  };

  let lastT = performance.now();
  const tick = () => { // per rendered frame: the slow clock, and re-asserting shadow strength (a quality switch resets it)
    const now = performance.now(), dt = Math.min((now - lastT) / 1000, 0.25); lastT = now;
    U.uCloudDrift.value.copy(U.uWind.value).multiplyScalar(U.uTime.value * 0.0016);
    if (st.clock) { st.hour = (st.hour + dt * st.rate) % 24; apply(); }
    else U.uShadowOn.value = P.shadow;
  };
  if (sky) sky.mesh.onBeforeRender = tick;

  const api = {
    get hour() { return st.hour; },
    set(h) { st.hour = ((h % 24) + 24) % 24; apply(); },
    step(dh) { api.set(st.hour + dh); },
    get clock() { return st.clock; },
    set clock(on) { st.clock = !!on; lastT = performance.now(); },
    set rate(r) { st.rate = r; },
    onChange(f) { listeners.push(f); },
    tweak: tw, retweak: () => { saveTweak(tw); apply(); },
    relight: relightNow,
    palette: P, sunDir: sun, moonDir: moon,
    label: h => { const m = Math.round((((h % 24) + 24) % 24) * 60) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; },
  };
  apply();
  return api;
}
