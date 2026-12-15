// Campus World: stanfordsimulator.com/world (world/index.html). A painted globe with every campus simulator people have
// built, each a pin that flies the camera there and opens a card with the creator and the link.
//
// Data: data/world/campuses.json (the registry; tools/add_campus.mjs adds to it) and data/world/land-50m.json (Natural
// Earth land outlines via world-atlas, public domain, TopoJSON). The land is drawn once into an equirectangular canvas
// (red = land, green = a blurred copy for the coastal shallows) and the globe shader paints it: ocean deep to shallow,
// land by latitude (oak green, golden dry grass, tundra, snow) with a little noise, the game's two-tone light (sun side
// warm, shade side pulled toward a cool sky colour) and a soft limb. On top: a cloud shell, a screen-facing atmosphere
// glow, stars. Pins are HTML (crisp text), grouped when they overlap on screen (Boston: MIT and Harvard).
//
// Controls: drag to spin (inertia), wheel or pinch to zoom, click a name. ?c=<id> opens on a campus.
import * as THREE from 'three';

// The Google Form behind the + button (responses go to a sheet; the add-campus skill reads it).
const FORM_URL = 'https://docs.google.com/forms/d/e/1FAIpQLSeDLKyQHkLXD91OIkpyRB8-pYQuWwplEx5YjddrNbyVTb9isA/viewform';

const D2R = Math.PI / 180, R2D = 180 / Math.PI;
const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
// lat/lon -> point on the sphere, matching THREE.SphereGeometry's uv layout (u = (lon + 180) / 360, v = 1 at the north pole)
const toVec = (lat, lon, r = 1, out = new THREE.Vector3()) => {
  const phi = (lon + 180) * D2R, th = (90 - lat) * D2R;
  return out.set(-Math.cos(phi) * Math.sin(th) * r, Math.cos(th) * r, Math.sin(phi) * Math.sin(th) * r);
};
const short = c => c.short || c.university.replace(/^University of /, '').replace(/ University$/, '');
const safeUrl = u => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : null; } catch { return null; } };
const safeHandle = h => String(h || '').replace(/^@/, '').match(/^\w{1,15}$/)?.[0] ?? '';

// ---------------------------------------------------------------- land texture
function topoRings(topo) { // TopoJSON (quantized, delta-encoded arcs) -> polygons of [lon, lat] rings
  const [sx, sy] = topo.transform.scale, [tx, ty] = topo.transform.translate;
  const arcs = topo.arcs.map(a => { let x = 0, y = 0; return a.map(([dx, dy]) => [(x += dx) * sx + tx, (y += dy) * sy + ty]); });
  const ring = ids => { const out = []; for (const i of ids) { const a = i < 0 ? arcs[~i].slice().reverse() : arcs[i]; out.push(...(out.length ? a.slice(1) : a)); } return out; };
  const polys = [];
  for (const g of topo.objects.land.geometries) {
    if (g.type === 'Polygon') polys.push(g.arcs.map(ring));
    else if (g.type === 'MultiPolygon') for (const p of g.arcs) polys.push(p.map(ring));
  }
  return polys;
}
function landTexture(topo, renderer) {
  const W = Math.min(renderer.capabilities.maxTextureSize, 4096), H = W / 2;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  const polys = topoRings(topo);
  // rings that cross the antimeridian are unwrapped (continuous longitude) and drawn three times, 360 degrees apart; a ring
  // that goes all the way round a pole (Antarctica) is closed along that pole
  const unwrap = r => {
    const out = []; let off = 0, prev = r[0][0];
    for (const [lon, lat] of r) { if (lon - prev > 180) off -= 360; else if (prev - lon > 180) off += 360; prev = lon; out.push([lon + off, lat]); }
    if (Math.abs(off) > 180) { const pole = out.reduce((s, p) => s + p[1], 0) < 0 ? -90 : 90, [l0] = out[0], [l1] = out[out.length - 1]; out.push([l1, pole], [l0, pole]); }
    return out;
  };
  const rings = polys.flatMap(p => p.map(unwrap));
  const draw = (c, w, h, style) => {
    c.fillStyle = style;
    for (const shift of [-360, 0, 360]) {
      c.beginPath();
      for (const r of rings) r.forEach(([lon, lat], i) => { const x = (lon + shift + 180) / 360 * w, y = (90 - lat) / 180 * h; i ? c.lineTo(x, y) : c.moveTo(x, y); });
      c.fill('evenodd');
    }
  };
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  draw(ctx, W, H, '#f00');
  // the shallows: land drawn small and stretched back up (bilinear) twice, so it works without canvas filters (Safari)
  const blur = (w) => { const s = document.createElement('canvas'); s.width = w; s.height = w / 2; const c = s.getContext('2d'); c.fillStyle = '#000'; c.fillRect(0, 0, w, w / 2); draw(c, w, w / 2, '#0f0'); return s; };
  ctx.globalCompositeOperation = 'lighter'; ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.globalAlpha = 0.55; ctx.drawImage(blur(512), 0, 0, W, H);
  ctx.globalAlpha = 0.45; ctx.drawImage(blur(160), 0, 0, W, H);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.NoColorSpace; tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}

// ---------------------------------------------------------------- shaders
const NOISE = /* glsl */`
float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vnoise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + 11.7; a *= 0.5; } return s; }
`;
const LIGHT = /* glsl */`
uniform vec3 uSun, uShade, uWarm, uHaze;
// the game's two-tone light: lit side tinted warm, shade side pulled toward the cool sky colour, a warm band at the terminator
vec3 light(vec3 col, vec3 n, vec3 v) {
  float d = dot(n, uSun), lit = smoothstep(-0.12, 0.28, d);
  vec3 c = mix(mix(col, uShade, 0.5) * 0.72, col * vec3(1.06, 1.02, 0.96), lit);
  c += uWarm * exp(-d * d * 30.0) * 0.16;
  float f = pow(1.0 - max(dot(n, v), 0.0), 2.6);
  return mix(c, uHaze * (0.55 + 0.45 * lit), f * 0.55);
}
`;
const GLOBE_VS = /* glsl */`
varying vec2 vUv; varying vec3 vN, vP, vW;
void main() { vUv = uv; vP = position; vN = normalize((modelMatrix * vec4(normal, 0.0)).xyz); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }
`;
const GLOBE_FS = /* glsl */`
uniform sampler2D uLand; uniform float uZoom;
varying vec2 vUv; varying vec3 vN, vP, vW;
${NOISE}${LIGHT}
void main() {
  vec4 m = texture2D(uLand, vUv);
  vec3 p = normalize(vP);
  float alat = abs(asin(clamp(p.y, -1.0, 1.0))) * 57.2958;
  float n = fbm(p * 7.0), n2 = fbm(p * 26.0 + 3.0);
  float edge = min(fwidth(m.r) * 1.2, 0.2) + 0.02;
  float land = smoothstep(0.5 - edge, 0.5 + edge, m.r);
  float near = clamp(m.g * 1.15, 0.0, 1.0);
  // ocean: sky blue, brighter teal shallows hugging the coast, a pale foam line
  vec3 ocean = mix(vec3(0.14, 0.42, 0.76), vec3(0.24, 0.58, 0.88), smoothstep(0.0, 0.35, near) + n * 0.12);
  ocean = mix(ocean, vec3(0.42, 0.80, 0.92), smoothstep(0.45, 0.95, near));
  ocean = mix(ocean, vec3(0.80, 0.86, 0.95), smoothstep(62.0, 80.0, alat) * 0.35);
  // land: coast live oak greens, golden dry grass in the subtropics, tundra, snow; noise breaks the bands up
  vec3 oak = vec3(0.30, 0.47, 0.26), meadow = vec3(0.49, 0.62, 0.32), gold = vec3(0.85, 0.70, 0.42), sand = vec3(0.91, 0.80, 0.58);
  vec3 col = mix(oak, meadow, smoothstep(0.35, 0.7, n2));
  float dry = smoothstep(11.0, 21.0, alat + n * 10.0) * (1.0 - smoothstep(33.0, 43.0, alat + n * 10.0));
  col = mix(col, mix(gold, sand, n2), clamp(dry * (0.6 + n), 0.0, 1.0));
  col = mix(col, vec3(0.58, 0.60, 0.45), smoothstep(52.0, 62.0, alat + n * 8.0));
  col = mix(col, vec3(0.93, 0.95, 0.98), smoothstep(67.0, 76.0, alat + n * 8.0));
  col *= 0.92 + 0.16 * n2;
  vec3 c = mix(ocean, col, land);
  float coast = smoothstep(0.5, 0.0, abs(m.r - 0.45) * 3.0) * (1.0 - land);
  c = mix(c, vec3(0.93, 0.92, 0.86), coast * 0.45);
  vec3 v = normalize(cameraPosition - vW);
  c = light(c, normalize(vN), v);
  gl_FragColor = vec4(c, 1.0);
}
`;
const CLOUD_FS = /* glsl */`
uniform float uTime, uAlpha;
varying vec2 vUv; varying vec3 vN, vP, vW;
${NOISE}${LIGHT}
void main() {
  vec3 p = normalize(vP);
  float a = uTime * 0.004; mat2 r = mat2(cos(a), -sin(a), sin(a), cos(a)); p.xz = r * p.xz;
  float alat = abs(p.y);
  float c = fbm(p * vec3(3.0, 5.5, 3.0) + vec3(0.0, 0.0, uTime * 0.01));
  float band = 0.56 + 0.1 * smoothstep(0.75, 0.97, alat);
  float k = smoothstep(band, band + 0.16, c);
  vec3 v = normalize(cameraPosition - vW);
  vec3 col = light(vec3(0.98, 0.96, 0.97), normalize(vN), v);
  gl_FragColor = vec4(col, k * 0.82 * uAlpha);
}
`;
// atmosphere: a camera-facing plane through the centre; rs is the globe's silhouette radius on that plane
const HALO_VS = /* glsl */`varying vec2 vQ; void main() { vQ = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const HALO_FS = /* glsl */`
uniform float uRs; uniform vec2 uSun2; uniform vec3 uInner, uOuter;
varying vec2 vQ;
void main() {
  float r = length(vQ) / uRs;
  float side = 0.45 + 0.55 * max(dot(normalize(vQ), uSun2), 0.0);
  float outer = r > 1.0 ? exp(-(r - 1.0) * 26.0) * 0.55 : 0.0;
  float wide = r > 1.0 ? exp(-(r - 1.0) * 6.0) * 0.12 : 0.0;
  float inner = r <= 1.0 ? pow(r, 12.0) * 0.3 : 0.0;
  vec3 c = uInner * (outer + inner) * side + uOuter * wide * side;
  gl_FragColor = vec4(c, max(c.r, max(c.g, c.b)));
}
`;

// ---------------------------------------------------------------- page
// light added onto what is behind it without touching alpha (the canvas is transparent over the page's night gradient;
// THREE.AdditiveBlending would make the glow's square opaque there). Shaders write
// alpha = brightest channel, so the canvas stays valid premultiplied colour and the glow shows over the page
const ADD = { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor };
const canvas = $('globe');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setClearColor(0x000000, 0);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, 1, 0.002, 200);

const shared = {
  uSun: { value: new THREE.Vector3(1, 0, 0) }, uShade: { value: new THREE.Color('#3b5f9e') }, uWarm: { value: new THREE.Color('#ff9a6a') },
  uHaze: { value: new THREE.Color('#c2e2ff') },
};
const globeMat = new THREE.ShaderMaterial({ vertexShader: GLOBE_VS, fragmentShader: GLOBE_FS, uniforms: { ...shared, uLand: { value: null }, uZoom: { value: 0 } } });
globeMat.extensions = { derivatives: true };
const globe = new THREE.Mesh(new THREE.SphereGeometry(1, 192, 128), globeMat);
scene.add(globe);
const cloudMat = new THREE.ShaderMaterial({ vertexShader: GLOBE_VS, fragmentShader: CLOUD_FS, uniforms: { ...shared, uTime: { value: 0 }, uAlpha: { value: 1 } }, transparent: true, depthWrite: false });
const clouds = new THREE.Mesh(new THREE.SphereGeometry(1.012, 128, 96), cloudMat);
clouds.renderOrder = 1; scene.add(clouds);
const haloMat = new THREE.ShaderMaterial({ vertexShader: HALO_VS, fragmentShader: HALO_FS, transparent: true, depthWrite: false, depthTest: false, ...ADD,
  uniforms: { uRs: { value: 1 }, uSun2: { value: new THREE.Vector2(-0.7, 0.7) }, uInner: { value: new THREE.Color('#ffd884') }, uOuter: { value: new THREE.Color('#ffb24e') } } });
const halo = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), haloMat);
halo.renderOrder = 2; scene.add(halo);
{ // stars
  const n = 1800, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    v.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1); if (v.lengthSq() > 1 || v.lengthSq() < 0.01) { i--; continue; }
    v.normalize().multiplyScalar(80).toArray(pos, i * 3);
    const b = 0.25 + Math.pow(Math.random(), 3) * 0.75; col[i * 3] = b; col[i * 3 + 1] = b * 0.97; col[i * 3 + 2] = b;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  scene.add(new THREE.Points(g, new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false })));
}
// beacons: a thin warm light standing on each campus (instanced, so hundreds cost one draw)
const BEAM_H = 0.05; let beams = null;
const beamGeo = new THREE.CylinderGeometry(0.0016, 0.0016, 1, 6, 1, true).translate(0, 0.5, 0);
const beamMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, ...ADD,
  vertexShader: `varying float vY; varying vec3 vC; void main() { vY = uv.y; vC = vec3(1.0, 0.86, 0.66);
#ifdef USE_INSTANCING_COLOR
  vC = mix(vC, instanceColor, 0.65);
#endif
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
  fragmentShader: `varying float vY; varying vec3 vC; void main() { vec3 c = vC * (1.0 - vY) * 0.9; gl_FragColor = vec4(c, max(c.r, max(c.g, c.b))); }` });

// ---------------------------------------------------------------- camera rig
const cam = { lat: 34, lon: -98, dist: 7.5, vLat: 0, vLon: 0, tLat: 34, tLon: -98, zT: 7.5 };
let fly = null, lastInput = performance.now(), moved = false;
const MIN_D = 1.025, MAX_D = 7.5;
const fitDist = () => { // the globe fills ~70 % of the shorter side
  const vf = camera.fov * D2R, hf = 2 * Math.atan(Math.tan(vf / 2) * camera.aspect), f = Math.min(vf, hf);
  return Math.min(MAX_D, 1 / Math.sin(f * 0.35));
};
// the opening view: zoomed in on North America, where most campuses are. Close enough that the land fills the screen,
// far enough that both coasts (Stanford to Boston, about 30 degrees of arc either side) and the Gulf stay in view.
const homeDist = () => {
  const vf = camera.fov * D2R / 2, free = (innerWidth - listCover()) / innerHeight, hf = Math.atan(Math.tan(vf) * free); // the width beside the open list
  const fit = (theta, half) => Math.cos(theta) + Math.sin(theta) / Math.tan(half); // distance at which an arc of theta fills that half-angle
  return Math.min(MAX_D, Math.max(1.6, fit(30 * D2R, hf * 0.92), fit(15 * D2R, vf * 0.85)));
};
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
function flyTo(lat, lon, dist, ms = 1800) {
  lastInput = performance.now();
  const dl = ((lon - cam.lon) % 360 + 540) % 360 - 180;
  const a = toVec(cam.lat, cam.lon), b = toVec(lat, lon), ang = Math.acos(Math.min(1, Math.max(-1, a.dot(b)))) * R2D;
  fly = { from: { lat: cam.lat, lon: cam.lon, dist: cam.dist }, to: { lat, lon: cam.lon + dl, dist }, t: 0, ms: ms * (0.6 + Math.min(1, ang / 90) * 0.5), hop: Math.min(1.4, ang / 70) * 0.6 };
  cam.vLat = cam.vLon = 0;
}

// ---------------------------------------------------------------- input
// The camera chases targets (t*) instead of jumping to them, so a 60 Hz mouse, a 120 Hz trackpad and a wheel's coarse
// steps all come out as one smooth motion. Let go mid-drag and the globe keeps gliding on low friction (ice, not mud).
// Drags and the wheel work everywhere over the globe, names included; only the panels keep their own scrolling.
const FOLLOW = 26, ZOOM_FOLLOW = 9, GLIDE = 1.6, CARRY = 0.5, VMAX = 160; // 1/s, 1/s, 1/s friction, share of drag speed kept, deg/s
const pointers = new Map(); let pinch = 0, dragged = false, lastMove = 0;
const spin = () => 0.0042 * (cam.dist - 0.985) * (35 / camera.fov) * (900 / Math.max(innerHeight, 300)) * 0.6 * R2D; // deg per pixel
const settle = () => { if (fly) { fly = null; cam.tLat = cam.lat; cam.tLon = cam.lon; cam.zT = cam.dist; } };
const panelAt = t => t?.closest?.('.w-list, .w-sheet, .w-card, .w-top, .w-veil');
addEventListener('pointerdown', e => {
  if (e.button > 0 || panelAt(e.target)) return;
  if (e.isPrimary) pointers.clear(); // a new first finger or mouse press: any pointer we never saw lifted is gone
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: e.timeStamp });
  if (pointers.size === 1) dragged = false;
  settle(); cam.vLat = cam.vLon = 0; touch();
});
addEventListener('pointermove', e => {
  const p = pointers.get(e.pointerId); if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y, dts = Math.max(1e-3, (e.timeStamp - p.t) / 1000);
  p.x = e.clientX; p.y = e.clientY; p.t = e.timeStamp;
  if (Math.hypot(p.x - p.x0, p.y - p.y0) > 6) dragged = true;
  if (!dragged) return;
  canvas.style.cursor = 'grabbing';
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinch) zoomBy(pinch / d); pinch = d; return;
  }
  const k = spin(), dLon = -dx * k / Math.max(0.2, Math.cos(cam.tLat * D2R)), dLat = dy * k;
  cam.tLon += dLon; cam.tLat = Math.max(-80, Math.min(80, cam.tLat + dLat));
  // release velocity: a short exponential average of the drag speed, so one jittery event does not fling the globe
  const a = 1 - Math.exp(-dts / 0.045);
  cam.vLon += (Math.max(-VMAX, Math.min(VMAX, dLon / dts)) - cam.vLon) * a; cam.vLat += (Math.max(-VMAX, Math.min(VMAX, dLat / dts)) - cam.vLat) * a;
  lastMove = e.timeStamp; touch();
});
const release = e => {
  const p = pointers.get(e.pointerId); if (!p) return;
  pointers.delete(e.pointerId); pinch = 0; canvas.style.cursor = '';
  if (e.timeStamp - lastMove > 80) cam.vLat = cam.vLon = 0; // held still before letting go: stay put
  else { cam.vLon *= CARRY; cam.vLat *= CARRY; }
  if (!dragged && e.type === 'pointerup' && e.target === canvas) pickAt(e.clientX, e.clientY);
};
addEventListener('pointerup', release); addEventListener('pointercancel', release);
addEventListener('blur', () => { pointers.clear(); pinch = 0; canvas.style.cursor = ''; });
addEventListener('click', e => { if (dragged && e.target.closest?.('.pins')) { e.stopPropagation(); e.preventDefault(); } }, true); // a drag that began on a name is not a click
const zoomBy = f => { settle(); cam.zT = Math.max(MIN_D, Math.min(MAX_D, 1 + (cam.zT - 1) * f)); touch(); };
addEventListener('wheel', e => {
  if (panelAt(e.target)) return; // the list scrolls itself
  e.preventDefault();
  const px = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1);
  zoomBy(Math.exp(Math.max(-0.5, Math.min(0.5, px * (e.ctrlKey ? 0.01 : 0.0022))))); // ctrlKey: a trackpad pinch
}, { passive: false });
for (const ev of ['gesturestart', 'gesturechange']) addEventListener(ev, e => e.preventDefault()); // Safari's own page pinch
function touch() { lastInput = performance.now(); if (!moved) { moved = true; document.body.classList.add('moved'); } }
const followCamera = (dt, now) => {
  if (!pointers.size) { // glide
    const f = Math.exp(-dt * GLIDE); cam.vLon *= f; cam.vLat *= f;
    cam.tLon += cam.vLon * dt; cam.tLat += cam.vLat * dt;
    if (Math.abs(cam.tLat) > 80) { cam.tLat = Math.sign(cam.tLat) * 80; cam.vLat = 0; }
    if (!picked && !fly && cam.dist > LOD_FAR && now - lastInput > 8000) cam.tLon += dt * 1.6 * Math.min(1, (now - lastInput - 8000) / 3000); // idle drift, only when zoomed out
  }
  const k = 1 - Math.exp(-dt * FOLLOW), kz = 1 - Math.exp(-dt * ZOOM_FOLLOW);
  cam.lon += (cam.tLon - cam.lon) * k; cam.lat += (cam.tLat - cam.lat) * k; cam.dist += (cam.zT - cam.dist) * kz;
};

// ---------------------------------------------------------------- campuses, pins, list, card
let campuses = [], picked = null;
const pinsEl = $('pins'), ulEl = $('list-ul'), card = $('card');
let groups = []; const pinEls = new Map(); // member ids -> its pin element
const proj = new THREE.Vector3(), camDir = new THREE.Vector3(), nrm = new THREE.Vector3();

// regions: the list's groups and the far-out bubbles, from each school's `where` (state, or region + country)
const REGIONS = ['West', 'Texas', 'South', 'Midwest', 'Northeast', 'Canada', 'Europe', 'Asia', 'Oceania', 'Elsewhere'];
const STATE_REGION = {
  West: ['California', 'Washington', 'Oregon', 'Nevada', 'Arizona', 'Utah', 'Colorado', 'Hawaii', 'Alaska', 'Idaho', 'Montana', 'Wyoming', 'New Mexico'],
  Texas: ['Texas', 'Oklahoma'],
  South: ['Louisiana', 'Alabama', 'Georgia', 'Florida', 'South Carolina', 'North Carolina', 'Tennessee', 'Virginia', 'Washington, D.C.', 'Mississippi', 'Arkansas', 'Kentucky', 'West Virginia', 'Maryland', 'Delaware'],
  Midwest: ['Illinois', 'Michigan', 'Wisconsin', 'Ohio', 'Indiana', 'Minnesota', 'Iowa', 'Missouri', 'Kansas', 'Nebraska', 'North Dakota', 'South Dakota'],
  Northeast: ['Massachusetts', 'New York', 'New Jersey', 'Pennsylvania', 'Connecticut', 'Rhode Island', 'New Hampshire', 'Vermont', 'Maine'],
};
const EUROPE = /\b(UK|England|Scotland|Wales|Ireland|France|Germany|Spain|Italy|Netherlands|Switzerland|Sweden|Denmark|Norway|Finland|Portugal|Austria|Belgium|Poland|Greece|Turkey|Czechia|Hungary|Romania)\b/;
const ASIA = /\b(India|China|Japan|Korea|Singapore|Taiwan|Hong Kong|Vietnam|Thailand|Malaysia|Indonesia|Philippines|Pakistan|Bangladesh|UAE|Israel)\b/;
function regionOf(c) {
  const w = c.where || '';
  for (const [r, states] of Object.entries(STATE_REGION)) if (states.includes(w)) return r;
  if (/Canada\b/.test(w)) return 'Canada';
  if (/\b(Australia|New Zealand)\b/.test(w)) return 'Oceania'; // before Europe: "New South Wales" contains Wales
  if (EUROPE.test(w)) return 'Europe';
  if (ASIA.test(w)) return 'Asia';
  if (c.lon < -100 && c.lat > 25 && c.lat < 50) return 'West'; // no `where`: a rough guess from the position
  return 'Elsewhere';
}
// a badge's letters: an explicit `abbr`, a short name of up to 4 letters, or the initials of the full name
const abbr = c => {
  if (c.abbr) return c.abbr;
  const s = short(c); if (s.length <= 4) return s.toUpperCase();
  return c.university.split(/[\s–-]+/).filter(w => !/^(of|the|at|and|in)$/i.test(w)).map(w => w[0]).join('').toUpperCase().slice(0, 4);
};
const lum = h => { const n = parseInt(h.slice(1), 16), f = v => { v /= 255; return v <= 0.04 ? v / 12.9 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(n >> 16) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255); };
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
function paint(c) { // --c1 fill, --c2 ring, --ct badge text (the second colour if it reads on the first, else white or near-black)
  const [c1, c2] = Array.isArray(c.colors) && c.colors.every(x => /^#[0-9a-f]{6}$/i.test(x)) ? c.colors : ['#f6eef2', '#9aa3b8'];
  const ct = contrast(c1, c2) >= 3 ? c2 : contrast(c1, '#ffffff') >= contrast(c1, '#111111') ? '#ffffff' : '#111111';
  return { c1, c2: c2.toLowerCase() === c1.toLowerCase() ? '#ffffff' : c2, ct };
}

const sims = list => list.reduce((n, c) => n + c.versions.length, 0);
const norm = s => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
const haystack = c => norm(`${c.university} ${short(c)} ${abbr(c)} ${c.where || ''} ${c.region} ${c.versions.map(v => `${v.creator} ${v.handle} ${(v.with ?? []).join(' ')}`).join(' ')}`);
let listHits = [], cursor = -1; // the rows the search shows, in order; the keyboard's highlighted one
function renderList(q = $('find').value) {
  ulEl.textContent = ''; listHits = [];
  const f = norm(q.trim()), words = f.split(/\s+/).filter(Boolean);
  const who = v => [v.creator, v.handle && '@' + v.handle, ...(v.with ?? []).map(h => '@' + h)].filter(Boolean).join(' ');
  const only = $('list-region').value, sort = $('list-sort').value;
  const match = c => (!only || c.region === only) && words.every(w => c._hay.includes(w));
  const newest = c => c.versions.reduce((m, v) => Math.max(m, v._n), 0);
  // By region: grouped under region headers. A–Z and Newest: one flat list.
  const sections = sort === 'region' ? REGIONS.map(r => [r, campuses.filter(c => c.region === r && match(c))])
    : [[null, campuses.filter(match).sort(sort === 'az' ? (a, b) => a.university.localeCompare(b.university) : (a, b) => newest(b) - newest(a))]];
  for (const [r, rows] of sections) {
    if (!rows.length) continue;
    if (r) { const h = el('li', 'rh'), hb = el('button'); hb.dataset.region = r; hb.append(el('span', '', r), el('span', '', String(sims(rows)))); h.append(hb); ulEl.append(h); }
    for (const c of rows) {
      const li = el('li'), b = el('button'); b.dataset.id = c.id; if (picked === c) b.classList.add('on');
      const { c1, c2 } = paint(c), dot = el('i'); dot.style.setProperty('--c1', c1); dot.style.setProperty('--c2', c2);
      const sub = c.home ? 'You are here' : c.versions.length > 1 ? `${c.versions.length} versions · ${c.versions.map(v => v.creator || '@' + v.handle).join(', ')}` : who(c.versions[0]);
      b.append(dot, el('b', '', c.university), el('small', '', [c.where, sub].filter(Boolean).join(' · ')));
      li.append(b); ulEl.append(li); listHits.push(c);
    }
  }
  if (!listHits.length) ulEl.append(el('li', 'empty', 'No campus matches. Know one? Press + to add it.'));
  cursor = words.length && listHits.length ? 0 : -1; markCursor();
}
function markCursor() {
  ulEl.querySelectorAll('li.cur').forEach(li => li.classList.remove('cur'));
  const c = listHits[cursor]; if (!c) return;
  const li = ulEl.querySelector(`[data-id="${CSS.escape(c.id)}"]`)?.parentElement; li?.classList.add('cur'); li?.scrollIntoView({ block: 'nearest' });
}
function flyToRegion(r) { // fit the region's schools in view
  const ms = campuses.filter(c => c.region === r); if (!ms.length) return;
  const v = new THREE.Vector3(); for (const c of ms) v.add(toVec(c.lat, c.lon));
  v.normalize(); let spread = 0; for (const c of ms) spread = Math.max(spread, Math.acos(Math.min(1, toVec(c.lat, c.lon).dot(v))));
  const lat = Math.asin(v.y) * R2D, lon = Math.atan2(v.z, -v.x) * R2D - 180;
  const vf = camera.fov * D2R / 2, hf = Math.atan(Math.tan(vf) * (innerWidth - listCover()) / innerHeight), half = Math.min(vf, hf) * 0.8, t = Math.max(spread + 2 * D2R, 3 * D2R);
  flyTo(lat, ((lon + 540) % 360) - 180, Math.max(1.16, Math.min(LOD_FAR - 0.05, Math.cos(t) + Math.sin(t) / Math.tan(half))));
}
function pick(c, { fly: doFly = true } = {}) {
  picked = c; document.body.classList.toggle('picked', !!c);
  for (const b of document.querySelectorAll('[data-id]')) b.classList.toggle('on', !!c && b.dataset.id === c.id);
  if (!c) { card.classList.add('hidden'); history.replaceState(null, '', location.pathname); return; }
  if (doFly) flyTo(c.lat - (innerWidth < 760 ? 1.2 : 0), c.lon, Math.min(cam.dist, innerWidth < 760 ? 2.1 : 1.55));
  history.replaceState(null, '', `${location.pathname}?c=${encodeURIComponent(c.id)}`);
  card.textContent = '';
  // one school can have several simulators by different people: each is a version with its own credit and Visit button
  const many = c.versions.length > 1, foot = el('div', 'foot' + (many ? ' stack' : '')), credits = [];
  c.versions.forEach((v, i) => {
    const url = safeUrl(v.url), handle = safeHandle(v.handle);
    const by = el('p'); by.append(many ? `Version ${i + 1}. ` : '', v.home ? 'Where it started. ' : '', 'Made by ');
    const page = safeUrl(v.link); // a creator can have their name link to a page of theirs (LinkedIn, a portfolio)
    if (v.creator && page) { const a = el('a', '', v.creator); a.href = page; a.target = '_blank'; a.rel = 'noopener noreferrer'; by.append(a, handle ? ' ' : ''); }
    else if (v.creator) by.append(v.creator + (handle ? ' ' : ''));
    if (handle) { const a = el('a', '', '@' + handle); a.href = `https://x.com/${handle}`; a.target = '_blank'; a.rel = 'noopener noreferrer'; by.append(a); }
    if (!v.creator && !handle) by.append('someone');
    for (const h of (v.with ?? []).map(safeHandle).filter(Boolean)) { // co-creators, by X handle
      const a = el('a', '', '@' + h); a.href = `https://x.com/${h}`; a.target = '_blank'; a.rel = 'noopener noreferrer'; by.append(' and ', a);
    }
    by.append('.');
    credits.push(by, el('div', 'host', url ? new URL(url).host + (new URL(url).pathname.length > 1 ? new URL(url).pathname.replace(/\/$/, '') : '') : ''));
    const go = el('a', 'btn solid', v.home ? 'Play' : many ? `Visit version ${i + 1}` : 'Visit');
    if (v.home) go.href = '/'; else if (url) { go.href = url; go.target = '_blank'; go.rel = 'noopener noreferrer'; }
    foot.append(go);
  });
  const close = el('button', 'btn', 'Close'); close.dataset.close = '';
  if (many) foot.append(close); else foot.prepend(close);
  card.append(el('div', 'label', many ? `${c.versions.length} campus simulators` : 'Campus simulator'), el('h2', '', c.university), ...credits, foot);
  card.classList.remove('hidden');
}
ulEl.addEventListener('click', e => {
  const r = e.target.closest('[data-region]'); if (r) { pick(null); flyToRegion(r.dataset.region); return; }
  const b = e.target.closest('[data-id]'); if (b) pick(campuses.find(c => c.id === b.dataset.id));
});
pinsEl.addEventListener('click', e => { const b = e.target.closest('[data-id]'); if (b) pick(campuses.find(c => c.id === b.dataset.id)); });
card.addEventListener('click', e => { if (e.target.closest('[data-close]')) pick(null); });
// search: filters the list as you type (school, state, region, creator); arrows move, Enter flies there, / jumps here
const find = $('find');
const fitPlaceholder = () => { find.placeholder = innerWidth < 760 ? 'Search' : 'Search a school, state or creator'; };
fitPlaceholder(); addEventListener('resize', fitPlaceholder);
find.addEventListener('input', () => { if (find.value && $('list').classList.contains('shut')) setList(true); renderList(); });
find.addEventListener('keydown', e => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (listHits.length) { cursor = (cursor + (e.key === 'ArrowDown' ? 1 : -1) + listHits.length) % listHits.length; markCursor(); } }
  else if (e.key === 'Enter') { const c = listHits[Math.max(0, cursor)]; if (c) { pick(c); find.blur(); } }
  else if (e.key === 'Escape') { if (find.value) { find.value = ''; renderList(); } else find.blur(); e.stopPropagation(); }
});
addEventListener('keydown', e => { if (e.key === '/' && document.activeElement !== find && !e.metaKey && !e.ctrlKey) { e.preventDefault(); find.focus(); find.select(); } });
const setList = open => { $('list').classList.toggle('shut', !open); $('list-head').setAttribute('aria-expanded', String(open)); resize(); };
$('list-head').addEventListener('click', () => setList($('list').classList.contains('shut')));
$('list-region').addEventListener('change', e => { setList(true); renderList(); pick(null); if (e.target.value) flyToRegion(e.target.value); else flyTo(39, -99, homeDist(), 1600); });
$('list-sort').addEventListener('change', () => { setList(true); renderList(); });

function pickAt(x, y) { // a click on the globe near a school picks it; elsewhere it lets go of the picked campus
  const best = nearest(x, y, 22);
  if (best) pick(best); else if (picked) pick(null);
}
function nearest(x, y, r) { let best = null, bd = r; for (const c of campuses) { const d = Math.hypot(c._sx - x, c._sy - y); if (c._vis && d < bd) { bd = d; best = c; } } return best; }
let hovered = null;
addEventListener('pointermove', e => {
  if (pointers.size || e.target !== canvas) { if (hovered && e.target !== canvas) hovered = null; return; }
  hovered = nearest(e.clientX, e.clientY, 14); canvas.style.cursor = hovered ? 'pointer' : '';
});

// Levels of detail (by camera distance from the centre; the globe's radius is 1):
//   far   (> LOD_FAR)   coloured dots and a bubble per region with its count; names only for the hovered and picked school
//   mid                 dots and names wherever they fit without overlapping
//   close (< LOD_CLOSE) each dot grows into a badge in the school's colours with its letters, names beside
const LOD_FAR = 1.8, LOD_CLOSE = 1.3;
// a name's real on-screen width (10px Inter Light, uppercase, .2em tracking, 4px padding each side), measured once
const measure = document.createElement('canvas').getContext('2d'), widths = new Map();
function labelWidth(c) {
  const t = short(c).toUpperCase(); let w = widths.get(t);
  if (w == null) { measure.font = '300 10px Inter, system-ui, sans-serif'; w = Math.ceil(measure.measureText(t).width + t.length * 2 + 10); widths.set(t, w); }
  return w;
}
document.fonts?.ready.then(() => widths.clear()); // re-measure once Inter has loaded
const marksEl = $('marks'), regionsEl = $('regions'), markEls = new Map(), regionEls = new Map();
const uiBlocks = [...document.querySelectorAll('.w-top > *, .w-list, .w-card')];
const topBand = () => $('find').getBoundingClientRect().bottom + 10; // names and bubbles stay below the top row
function layoutPins() {
  const w = innerWidth, h = innerHeight, cp = camera.position, d = cam.dist;
  const lod = d > LOD_FAR ? 0 : d > LOD_CLOSE ? 1 : 2;
  for (const c of campuses) {
    toVec(c.lat, c.lon, 1, nrm);
    const facing = nrm.dot(proj.copy(cp).sub(nrm).normalize());
    proj.copy(nrm).multiplyScalar(1 + BEAM_H * 0.15).project(camera);
    c._sx = (proj.x * 0.5 + 0.5) * w; c._sy = (-proj.y * 0.5 + 0.5) * h;
    c._vis = facing > 0.02 && proj.z < 1; c._a = Math.min(1, (facing - 0.02) * 6);
  }
  // markers
  for (const c of campuses) {
    let m = markEls.get(c.id);
    if (!m) {
      m = el('div', 'mk'); const i = el('i', '', abbr(c)), p = paint(c);
      m.style.setProperty('--c1', p.c1); m.style.setProperty('--c2', p.c2); m.style.setProperty('--ct', p.ct);
      if (abbr(c).length > 4) m.classList.add('long');
      m.append(i); marksEl.append(m); markEls.set(c.id, m);
    }
    m.style.transform = `translate3d(${c._sx.toFixed(1)}px, ${c._sy.toFixed(1)}px, 0)`;
    m.style.opacity = c._vis ? c._a.toFixed(2) : '0';
    m.classList.toggle('big', lod === 2); m.classList.toggle('on', picked === c || hovered === c);
  }
  // region bubbles (far only), at the centre of their schools, skipped when two would overlap
  const shown = [], band = topBand();
  for (const r of REGIONS) {
    const ms = campuses.filter(c => c.region === r); let e = regionEls.get(r);
    if (!ms.length) { e?.classList.add('off'); continue; }
    if (!e) { e = el('div', 'rg'); e.append(r, el('b', '', String(sims(ms)))); e.addEventListener('click', () => { pick(null); flyToRegion(r); }); regionsEl.append(e); regionEls.set(r, e); }
    const v = new THREE.Vector3(); for (const c of ms) v.add(toVec(c.lat, c.lon)); v.normalize();
    const facing = v.dot(proj.copy(cp).sub(v).normalize()); proj.copy(v).project(camera);
    const x = (proj.x * 0.5 + 0.5) * w, y = (-proj.y * 0.5 + 0.5) * h, bw = e.offsetWidth || 120, bh = e.offsetHeight || 38;
    const box = { x0: x - bw / 2 - 4, x1: x + bw / 2 + 4, y0: y - bh - 18, y1: y - 10 };
    const ok = lod === 0 && facing > 0.15 && box.y0 > band && !shown.some(o => box.x0 < o.x1 && box.x1 > o.x0 && box.y0 < o.y1 && box.y1 > o.y0);
    if (ok) shown.push(box);
    e.classList.toggle('off', !ok); e.style.transform = `translate3d(${(box.x0 + 4).toFixed(1)}px, ${(box.y0 + 4).toFixed(1)}px, 0)`;
  }
  // names: far shows only the hovered and picked school; mid and close place every name that fits
  const LINE = 16, gap = lod === 2 ? 21 : 9, wOf = labelWidth;
  const want = campuses.filter(c => c._vis && (lod > 0 || c === picked || c === hovered))
    .sort((a, b) => (b === hovered) - (a === hovered) || (b === picked) - (a === picked) || (b.home ? 1 : 0) - (a.home ? 1 : 0) || b.versions.length - a.versions.length);
  const out = [];
  for (const c of want) {
    const g = out.find(g => Math.hypot(g.x - c._sx, g.y - c._sy) < (lod === 2 ? 30 : 12));
    if (g) g.members.push(c); else out.push({ x: c._sx, y: c._sy, members: [c] });
  }
  const r0 = lod === 2 ? 18 : 7;
  const placed = campuses.filter(c => c._vis).map(c => ({ x0: c._sx - r0, x1: c._sx + r0, y0: c._sy - r0, y1: c._sy + r0 })); // every marker is an obstacle
  for (const b of shown) placed.push(b);
  placed.push({ x0: -1e5, x1: 1e5, y0: -1e5, y1: band });
  for (const e of uiBlocks) { if (e.classList.contains('hidden')) continue; const r = e.getBoundingClientRect(); if (r.width) placed.push({ x0: r.left - 6, x1: r.right + 6, y0: r.top - 6, y1: r.bottom + 6 }); } // names keep clear of the panels
  const free = r => placed.every(p => r.x1 < p.x0 || r.x0 > p.x1 || r.y1 < p.y0 || r.y0 > p.y1);
  for (const g of out) {
    const gw = Math.max(...g.members.map(wOf)), gh = LINE * g.members.length; g.spot = null;
    const forced = g.members.includes(hovered) || g.members.includes(picked);
    for (const [dx, dy, side] of [[gap, -9, 'r'], [-gap - gw, -9, 'l'], [-gw / 2, -gap - 6 - gh, 'u'], [-gw / 2, gap, 'd']]) {
      const r = { x0: g.x + dx, x1: g.x + dx + gw, y0: g.y + dy, y1: g.y + dy + gh };
      if (free(r) || (forced && side === 'd')) { placed.push(r); g.spot = side; g.dx = dx; g.dy = dy; break; }
    }
  }
  const live = new Set();
  for (const g of out) {
    const key = g.members.map(c => c.id).sort().join('+'); live.add(key);
    let el2 = pinEls.get(key);
    if (!el2) {
      el2 = el('div', 'pin'); const names = el('span');
      for (const c of [...g.members].sort((a, b) => short(a).localeCompare(short(b)))) { const b = el('button', '', short(c)); b.dataset.id = c.id; names.append(b); }
      el2.append(names); pinsEl.append(el2); pinEls.set(key, el2);
    }
    for (const b of el2.querySelectorAll('button')) b.classList.toggle('on', (!!picked && b.dataset.id === picked.id) || (!!hovered && b.dataset.id === hovered.id));
    g.el = el2;
  }
  for (const [k, e] of pinEls) if (!live.has(k)) { e.remove(); pinEls.delete(k); }
  groups = out;
  for (const g of groups) {
    g.el.style.transform = `translate3d(${g.x.toFixed(1)}px, ${g.y.toFixed(1)}px, 0)`; g.el.style.opacity = Math.max(...g.members.map(c => c._a)).toFixed(2);
    const n = g.el.lastChild; n.style.visibility = g.spot ? '' : 'hidden';
    if (g.spot) n.style.transform = `translate(${g.dx.toFixed(1)}px, ${g.dy.toFixed(1)}px)`; n.style.textAlign = g.spot === 'l' ? 'right' : g.spot === 'r' ? 'left' : 'center';
  }
}

// ---------------------------------------------------------------- sheets
const veil = $('veil'), sheets = { make: $('sheet-make'), add: $('sheet-add') };
const openSheet = which => { veil.classList.toggle('hidden', !which); for (const [k, s] of Object.entries(sheets)) s.classList.toggle('hidden', k !== which); };
$('make').addEventListener('click', () => openSheet('make'));
$('add').addEventListener('click', () => openSheet('add'));
veil.addEventListener('click', () => openSheet(null));
for (const s of Object.values(sheets)) s.addEventListener('click', e => { if (e.target.closest('[data-close]')) openSheet(null); else if (e.target.closest('[data-make]')) openSheet('make'); });
const form = $('form');
if (FORM_URL) form.href = FORM_URL; else { form.removeAttribute('target'); form.textContent = 'Form opens soon'; form.setAttribute('aria-disabled', 'true'); form.classList.add('quiet'); form.addEventListener('click', e => e.preventDefault()); }
addEventListener('keydown', e => { if (e.key === 'Escape') { if (!veil.classList.contains('hidden')) openSheet(null); else if (picked) pick(null); } });

// ---------------------------------------------------------------- frame
const right = new THREE.Vector3(), upV = new THREE.Vector3(), sun = new THREE.Vector3();
function listCover() { const list = $('list'); return innerWidth >= 760 && !list.classList.contains('shut') ? list.getBoundingClientRect().right : 0; }
function resize() {
  const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h;
  // the open campus list covers the left side on wide screens: centre the globe in the space to its right
  offTarget = listCover() / 2; // eased in frame(), so the globe glides aside when the list opens
  applyOffset();
}
// the globe's sideways shift for the open list, eased on a smooth curve instead of jumping
let offTarget = 0, offNow = 0;
function applyOffset() {
  const w = innerWidth, h = innerHeight;
  if (Math.abs(offNow) > 0.25) camera.setViewOffset(w, h, -offNow, 0, w, h); else camera.clearViewOffset();
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();
let t0 = performance.now(), time = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - t0) / 1000); t0 = now; time += dt;
  if (fly) {
    fly.t = Math.min(1, fly.t + dt * 1000 / fly.ms); const e = ease(fly.t);
    cam.lat = fly.from.lat + (fly.to.lat - fly.from.lat) * e; cam.lon = fly.from.lon + (fly.to.lon - fly.from.lon) * e;
    cam.dist = fly.from.dist + (fly.to.dist - fly.from.dist) * e + Math.sin(Math.PI * e) * fly.hop * (fly.from.dist + fly.to.dist) * 0.5;
    cam.tLat = cam.lat; cam.tLon = cam.lon; cam.zT = cam.dist;
    if (fly.t >= 1) fly = null;
  } else followCamera(dt, now);
  if (offNow !== offTarget) { offNow += (offTarget - offNow) * (1 - Math.exp(-dt * 7)); if (Math.abs(offTarget - offNow) < 0.3) offNow = offTarget; applyOffset(); }
  toVec(cam.lat, cam.lon, cam.dist, camera.position);
  camera.up.set(0, 1, 0); camera.lookAt(0, 0, 0);
  camera.near = Math.max(0.0005, (cam.dist - 1) * 0.2); camera.updateProjectionMatrix();
  // the sun stays up and to the left of the view, so the globe is always nicely lit with the terminator on the lower right
  right.setFromMatrixColumn(camera.matrixWorld, 0); upV.setFromMatrixColumn(camera.matrixWorld, 1);
  sun.copy(camera.position).normalize().multiplyScalar(0.7).addScaledVector(right, -0.5).addScaledVector(upV, 0.45).normalize();
  shared.uSun.value.copy(sun);
  cloudMat.uniforms.uTime.value = time; cloudMat.uniforms.uAlpha.value = Math.min(1, Math.max(0, (cam.dist - 1.12) / 0.5));
  // halo: faces the camera, sized to the silhouette
  const rs = 1 / Math.sqrt(1 - 1 / (cam.dist * cam.dist));
  halo.quaternion.copy(camera.quaternion); halo.scale.setScalar(rs * 2.2); haloMat.uniforms.uRs.value = rs / (rs * 2.2);
  haloMat.uniforms.uSun2.value.set(-0.5, 0.45).normalize();
  halo.visible = cam.dist > 1.08;
  if (beams) beams.visible = cam.dist > LOD_FAR; // the light beams read from afar; up close they look like streaks
  renderer.render(scene, camera);
  layoutPins();
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- boot
const v = new URL(import.meta.url).searchParams.get('v') ?? '';
const [topo, reg] = await Promise.all([
  fetch('/data/world/land-50m.json' + (globalThis.__worldV ? `?v=${globalThis.__worldV}` : '')).then(r => r.json()),
  fetch('/data/world/campuses.json', { cache: 'no-cache' }).then(r => r.json()),
]);
void v;
// entries that share `school` (or an id) are versions of one school: one pin, one list row, one card
const entries = (reg.campuses ?? []).filter(c => c && c.id && c.university && Number.isFinite(c.lat) && Number.isFinite(c.lon));
const bySchool = new Map();
entries.forEach((e, i) => { e._n = i; });
for (const e of entries) {
  const k = e.school || e.id, s = bySchool.get(k);
  if (s) { s.versions.push(e); if (e.home) s.home = true; }
  else bySchool.set(k, { id: k, university: e.university, short: e.short, abbr: e.abbr, where: e.where, colors: e.colors, lat: e.lat, lon: e.lon, home: !!e.home, versions: [e] });
}
campuses = [...bySchool.values()].map(c => Object.assign(c, { region: regionOf(c) })).map(c => Object.assign(c, { _hay: haystack(c) }))
  .sort((a, b) => (b.home ? 1 : 0) - (a.home ? 1 : 0) || a.university.localeCompare(b.university));
globeMat.uniforms.uLand.value = landTexture(topo, renderer);
{
  const m = new THREE.InstancedMesh(beamGeo, beamMat, Math.max(1, campuses.length)), o = new THREE.Object3D(), up0 = new THREE.Vector3(0, 1, 0);
  campuses.forEach((c, i) => { toVec(c.lat, c.lon, 0.999, o.position); o.quaternion.setFromUnitVectors(up0, o.position.clone().normalize()); o.scale.set(c.home ? 1.6 : 1, BEAM_H * (c.home ? 1.4 : 1), c.home ? 1.6 : 1); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, new THREE.Color(paint(c).c1)); });
  m.count = campuses.length; m.renderOrder = 3; scene.add(m); beams = m;
}
$('list-n').textContent = String(sims(campuses)); // every count on the page counts simulators (a school with two versions counts two)
for (const r of REGIONS) { const n = sims(campuses.filter(c => c.region === r)); if (n) $('list-region').append(Object.assign(el('option', '', `${r} · ${n}`), { value: r })); }
renderList();
const startId = new URLSearchParams(location.search).get('c'), start = campuses.find(c => c.id === startId || c.versions.some(v => v.id === startId));
cam.dist = cam.zT = MAX_D;
requestAnimationFrame(t => { t0 = t; frame(t); canvas.classList.add('on'); $('w-boot')?.classList.add('done'); setTimeout(() => $('w-boot')?.remove(), 1500);
  if (start) pick(start); else flyTo(39, -99, homeDist(), 2600); });
globalThis.world = { campuses, pick: id => pick(campuses.find(c => c.id === id)), flyTo, cam, renderer }; // console handle
