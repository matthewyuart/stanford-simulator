// Where the clouds are. One coverage function shared by the volumetric cloud bake (sky-clouds.js) and the cloud
// shadows on the ground (kit.js SHADOW), so the shadows on the lawns belong to the clouds overhead.
//
// The cloud field lives in its own frame, which turns slowly about the vertical axis through the map origin (the
// drift): uCloudDrift = (cos, sin) of that angle. Hosts declare uCloudTex (the tileable noise from sky.js: R billowy
// Perlin-Worley, G value fbm, B fine Worley, A smooth low fbm), uCloudCover and uCloudDrift.
export const CLOUD_COVER = /* glsl */`
// p: cloud-frame metres. x: raw cover field (~0.3 .. 0.8), y: an independent ~3 km noise (how high each cell towers)
vec2 cloudField(vec2 p, float lod){
  vec2 q = p / 26000.0;
  vec4 a = textureLod(uCloudTex, q, lod);
  vec4 b = textureLod(uCloudTex, vec2(q.x * 0.31 - q.y * 0.19, q.x * 0.19 + q.y * 0.31) + 0.37, lod); // a second, turned scale hides the tile
  return vec2(a.a * 0.58 + b.a * 0.46 + (a.r - 0.45) * 0.3, a.g);
}
// cover 0..1 from the field; bias > 0 lets more through (the bank toward the horizon)
float cloudCov(float m, float cover, float bias){ float t = mix(0.62, 0.36, cover) - bias; return smoothstep(t, t + 0.15, m); }`;

export const WEATHER = /* glsl */`${CLOUD_COVER}
vec2 cloudWeather(vec2 p, float lod){
  vec2 f = cloudField(vec2(p.x * uCloudDrift.x + p.y * uCloudDrift.y, p.y * uCloudDrift.x - p.x * uCloudDrift.y), lod);
  return vec2(cloudCov(f.x, uCloudCover, 0.0), f.y);
}`;
