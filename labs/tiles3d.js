// Google Photorealistic 3D Tiles as a reference layer: G cycles off -> overlay -> tiles only -> off.
// Streamed live through Google's Map Tiles API with your own key (asked for once, kept in this browser's
// localStorage), so our model can be compared against the real campus while tuning it. Google's terms: their logo
// and data attributions stay on screen while the layer is on, and the meshes are never stored, traced or used to
// place anything in our world. Placement data comes from open sources (LiDAR, OSM) only.
import * as THREE from 'three';
import { TilesRenderer } from '../vendor/3d-tiles-renderer/three/TilesRenderer.js';
import { GoogleCloudAuthPlugin } from '../vendor/3d-tiles-renderer/three/plugins/GoogleCloudAuthPlugin.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

const KEY = 'triton.googleTilesKey', USE = 'triton.googleTilesSessions';
// Google bills one event per session (one root tileset request, good for 3 hours of tiles); the first 1,000 a month
// are free. This browser stops itself at 25 a day / 900 a calendar month. The hard guarantee is the quota you set in
// Google Cloud (Map Tiles API -> Quotas -> root tileset requests per day), which Google enforces for every caller.
const DAY_CAP = 25, MONTH_CAP = 900;
const GEOID = -32.4; // GEOID18 undulation at Stanford (m): WGS84 ellipsoid height = NAVD88 height + GEOID
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };

export function googleTiles(stanford, triton) {
  const { scene, camera, renderer, world } = triton;
  let tiles = null, mode = 0, hidden = [];
  // Our map is a flat local projection (stanford.proj); fit the tiles to it rather than the other way round:
  // true WGS84 metres per degree at the origin vs the projection's, as a horizontal scale on the layer.
  const [lat0, lon0] = stanford.data.origin, d = 1e-3, rad = Math.PI / 180;
  const a = 6378137, e2 = 6.69437999014e-3, s = Math.sin(lat0 * rad), w = Math.sqrt(1 - e2 * s * s);
  const trueX = a / w * Math.cos(lat0 * rad) * rad, trueZ = a * (1 - e2) / (w * w * w) * rad;
  const projX = (stanford.proj(lat0, lon0 + d)[0] - stanford.proj(lat0, lon0)[0]) / d, projZ = -(stanford.proj(lat0 + d, lon0)[1] - stanford.proj(lat0, lon0)[1]) / d;
  const frame = new THREE.Group(); frame.name = 'googleTiles';
  frame.rotation.y = Math.PI / 2;                    // setLatLonToYUp gives X north, Z east -> ours: X east, Z south
  frame.scale.set(projZ / trueZ, 1, projX / trueX);  // scale acts before the rotation: local X is north, Z is east
  const root = new THREE.Group(); root.add(frame); root.visible = false; scene.add(root);
  root.position.y = -(stanford.originGround + GEOID); // our y = 0 is the Main Quad's ground (NAVD88)

  const badge = document.createElement('div');
  badge.style.cssText = 'position:fixed;left:12px;bottom:10px;z-index:3;max-width:60vw;font:500 11px/1.35 system-ui,sans-serif;color:#fff;text-shadow:0 1px 2px rgba(0,0,0,.7);pointer-events:none;display:none';
  document.body.append(badge);
  const label = document.createElement('div');
  label.style.cssText = 'position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:3;font:600 12px/1 system-ui,sans-serif;letter-spacing:.08em;color:#fff;background:rgba(20,24,40,.55);padding:6px 10px;border-radius:6px;pointer-events:none;display:none';
  document.body.append(label);

  const start = key => {
    tiles = new TilesRenderer();
    tiles.registerPlugin(new GoogleCloudAuthPlugin({ apiToken: key, autoRefreshToken: false })); // no silent extra sessions
    const draco = new DRACOLoader().setDecoderPath('../vendor/three/addons/libs/draco/gltf/');
    const gltf = new GLTFLoader(tiles.manager); gltf.setDRACOLoader(draco);
    tiles.manager.addHandler(/\.gltf$/, gltf);
    tiles.setLatLonToYUp(lat0 * rad, lon0 * rad);
    tiles.setCamera(camera); tiles.setResolutionFromRenderer(camera, renderer);
    tiles.addEventListener?.('load-error', e => console.warn('google tiles: load error', e?.error ?? e));
    frame.add(tiles.group);
  };
  const ourLayers = () => [...new Set([...Object.values(stanford.layers).flat(), ...world.solids, ...world.noCast])].filter(o => o && o.isObject3D && o !== root);
  const setMode = m => {
    if (m > 0 && !tiles) {
      const now = new Date(), day = now.toISOString().slice(0, 10), month = day.slice(0, 7);
      let u; try { u = JSON.parse(store.get(USE)) ?? {}; } catch { u = {}; }
      if (u.month !== month) u = { month, n: 0, day, d: 0 };
      if (u.day !== day) { u.day = day; u.d = 0; }
      if (u.d >= DAY_CAP || u.n >= MONTH_CAP) { label.textContent = `GOOGLE 3D TILES: FREE-TIER CAP REACHED (${u.d}/${DAY_CAP} today, ${u.n}/${MONTH_CAP} this month)`; label.style.display = 'block'; setTimeout(() => { if (!mode) label.style.display = 'none'; }, 4000); return; }
      let key = store.get(KEY);
      if (!key) { key = (prompt('Google Map Tiles API key (Map Tiles API enabled). Stored only in this browser.') || '').trim(); if (!key) return; store.set(KEY, key); }
      u.d++; u.n++; store.set(USE, JSON.stringify(u));
      start(key);
    }
    mode = m; root.visible = m > 0;
    for (const o of hidden) o.visible = true; hidden = [];
    if (m === 2) for (const o of ourLayers()) if (o.visible) { o.visible = false; hidden.push(o); }
    badge.style.display = label.style.display = m > 0 ? 'block' : 'none';
    label.textContent = ['', 'GOOGLE 3D TILES · OVERLAY  (G)', 'GOOGLE 3D TILES ONLY  (G)'][m];
  };
  addEventListener('keydown', e => { if (e.code === 'KeyG' && !e.repeat && !e.metaKey && !e.ctrlKey) setMode((mode + 1) % 3); });

  let lastAttr = '';
  const prev = world.update;
  world.update = (...args) => {
    prev?.(...args);
    if (!tiles || mode === 0) return;
    camera.updateMatrixWorld(); tiles.setResolutionFromRenderer(camera, renderer); tiles.update();
    const attr = (tiles.getAttributions?.() ?? []).filter(x => x.type === 'string').map(x => x.value).join(' · ');
    if (attr !== lastAttr) { lastAttr = attr; badge.innerHTML = '<b style="font:700 14px/1 system-ui;letter-spacing:-.01em">Google</b><br>' + (attr ? attr.replace(/[<>&]/g, '') : 'Map data ©Google'); }
  };
  triton.googleTiles = { setMode, get mode() { return mode; }, usage: () => store.get(USE), get tiles() { return tiles; }, root, forgetKey: () => { try { localStorage.removeItem(KEY); } catch { /* */ } } };
}
