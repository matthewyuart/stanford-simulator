// Painted clouds, built the way the reference paintings are: every cloud is two flat shapes, a shadow shape and a bright
// shape, on top of the sky gradient. No volume and no lighting model.
//
// The shapes (traced from the references):
// - Long, flat, torn strands, wider than tall everywhere you look, so they are laid out around the horizon (azimuth and a
//   perspective height) rather than on a flat plane, which would make them point at you when seen end on. They tighten
//   into thin bands toward the horizon. Overhead, where azimuth pinches to a point, they cross-fade to plane coordinates.
// - The shadow shape is the whole cloud. The bright shape is the same cloud on the side facing the light: wherever
//   stepping toward the sun leaves the cloud. A low sun lights the lower edge, a high sun the top.
// - Some loose bright strands hang just outside the shadow shapes, as in the sunsets.
//
// CLOUD_PAINT needs uNoise and uKeyDir (sky.js). WEATHER is the coarse cover for shadows on the ground (kit.js SHADOW).
export const WEATHER = /* glsl */`
vec2 cloudWeather(vec2 p, float lod){
  vec2 q = (p + uCloudDrift) / 23000.0;
  vec4 a = textureLod(uCloudTex, q, lod);
  vec4 b = textureLod(uCloudTex, q * 5.0 + (a.gr - 0.5) * 0.6 + 0.37, lod);
  float m = a.a * 0.72 + b.r * 0.5 - 0.1, t = mix(0.8, 0.32, uCloudCover);
  return vec2(smoothstep(t - 0.05, t + 0.16, m), b.a);
}`;

export const CLOUD_PAINT = /* glsl */`
float cloudLayers(vec2 big, vec2 mass, vec2 tear, float lod){
  vec4 a = textureLod(uNoise, big, lod);
  vec2 w = a.gr - 0.5;                                                  // the big clumps bend everything below them
  float b = textureLod(uNoise, mass + w * 0.28, lod).r;
  float t = textureLod(uNoise, tear + w * 0.5 + b * 0.09, lod).g;
  return a.a * 0.88 + b * 0.38 + (t - 0.5) * 0.14 - 0.12;
}
float cloudField(vec3 d, float lod){
  float h = max(d.y, 0.0), f = 1.0 / (h + 0.2), az = atan(d.x, d.z) / 6.2831853 + uCloudDrift.x / 90000.0;
  float m = h > 0.8 ? 0.0 : cloudLayers(vec2(az * 2.0, f * 0.16), vec2(az * 5.0, f * 0.7), vec2(az * 24.0, f * 3.0), lod);
  if (h > 0.55) {
    vec2 p = d.xz * f * 0.5 + uCloudDrift / 30000.0;
    m = mix(m, cloudLayers(p * 0.2, p * vec2(0.7, 1.7), p * vec2(3.2, 8.0), lod), smoothstep(0.55, 0.8, h));
  }
  return m;
}
// x: the shadow shape, y: the bright shape (inside it or loose beside it)
vec2 cloudShapes(vec3 v, float cover){
  float h = max(v.y, 0.0), lod = clamp(log2(fwidth(1.0 / (h + 0.2)) * 1100.0), 0.0, 3.0);
  float th = mix(0.86, 0.36, cover);
  float m = cloudField(v, lod), s = smoothstep(th, th + 0.04, m);
  // toward the light: the bright shape widens as the sun climbs, from a sunset rim to a cumulus with a shaded belly
  float up = smoothstep(0.0, 0.7, uKeyDir.y), reach = mix(0.02, 0.05, up) * (0.4 + h);
  float tb = 0.02 + 0.12 * up, b = 0.0, loose = 0.0;
  if (s > 0.0) b = s * (1.0 - smoothstep(th + tb, th + tb + 0.05, cloudField(normalize(v + uKeyDir * reach), lod)));
  if (s < 1.0 && up < 1.0) loose = smoothstep(th + 0.06, th + 0.09, cloudField(normalize(v + vec3(0.03, -0.02 - 0.06 * h, 0.02)), lod));
  return vec2(s, max(b, loose * (1.0 - s) * (1.0 - up)));
}`;
