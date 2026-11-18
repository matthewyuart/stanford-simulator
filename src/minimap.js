// Minimap: a small round map in the top-left corner, painted once from the OSM data in the game's palette
// (lawns, golden fields, woods, water, paved plazas, paths and roads, soft building shapes), then every frame
// only a cropped, rotated blit of that image plus the player arrow (well under 0.1 ms).
// Rotates with the camera heading; M toggles north-up. Shows a bike badge where the bike is parked when
// window.triton.player?.bike exists (pinned to the rim when it is out of range).
// Its size follows the screen: 160 CSS px on a desktop, 132 on a tablet or small window, 108 on a phone (--mm and
// --mm-pad on <html>; hud.css places the place label and the area banner from them, safe-area insets included).
const W0 = 160;                       // CSS px at full size; the overlays (arrow, cone, N, bike) are drawn in these units
const sizeFor = () => { const m = Math.min(innerWidth, innerHeight); return m < 520 ? 108 : m < 800 ? 132 : W0; };
const RANGE = 180;                    // metres from the centre to the rim
const SMALL = Math.min(screen.width, screen.height) < 520 || (matchMedia?.('(pointer: coarse)').matches && navigator.maxTouchPoints > 0);
const R = { x0: -1300, z0: -1500, s: 2800 }, N = SMALL ? 1024 : 2048, K = N / R.s; // painted world rect -> 2048^2 image (1.37 m/px); half that on a phone (4 MB, not 16, and its map is drawn smaller)

const PAL = {
  field: '#d8c48e', wood: '#a99a6a', lawn: '#8fb466', pitch: '#82ad5c', garden: '#8fb466', stadium: '#d6cab2',
  water: '#7fb0bd', lakeBed: '#dcc690', paved: '#e6e0d2', road: '#a19c95', roadEdge: '#8c8780', path: '#f4eedf', steps: '#e9e1cf',
  bShadow: 'rgba(86, 62, 40, 0.28)', bFill: '#ead7b2', bEdge: 'rgba(150, 110, 70, 0.55)',
};

function paint(data) {
  const cv = document.createElement('canvas'); cv.width = cv.height = N;
  const c = cv.getContext('2d');
  c.setTransform(K, 0, 0, K, -R.x0 * K, -R.z0 * K); c.lineCap = 'round'; c.lineJoin = 'round';
  const pts = a => { const o = []; for (let i = 0; i < a.length; i += 2) o.push([a[i] / 10, a[i + 1] / 10]); return o; };
  const trace = rings => { c.beginPath(); for (const r of rings) { c.moveTo(...r[0]); for (const p of r.slice(1)) c.lineTo(...p); c.closePath(); } };
  const fill = (list, col) => { c.fillStyle = col; for (const a of list) { trace(a.r.map(pts)); c.fill('evenodd'); } };
  c.fillStyle = PAL.field; c.fillRect(R.x0, R.z0, R.s, R.s);
  const A = data.areas;
  fill(A.wood ?? [], PAL.wood);
  fill(A.grass ?? [], PAL.lawn); fill(A.garden ?? [], PAL.garden); fill(A.pitch ?? [], PAL.pitch); fill(A.stadium ?? [], PAL.stadium);
  const water = A.water ?? [];
  fill(water.filter(a => a.n === 'Lake Lagunita'), PAL.lakeBed); // drawn dry, as in the game
  fill(water.filter(a => a.n !== 'Lake Lagunita'), PAL.water);
  c.fillStyle = PAL.paved; for (const r of data.paved ?? []) { trace([pts(r)]); c.fill(); }
  const roads = (data.roads ?? []).map(r => ({ w: r[0], cls: r[1], p: pts(r.slice(2)) }));
  const stroke = (pick, col, extra = 0, min = 0) => {
    c.strokeStyle = col;
    for (const { w, cls, p } of roads) {
      if (!pick(cls)) continue;
      c.lineWidth = Math.max(min, w + extra); c.beginPath(); c.moveTo(...p[0]); for (const q of p.slice(1)) c.lineTo(...q); c.stroke();
    }
  };
  stroke(k => k === 1, PAL.roadEdge, 2.5, 5);
  stroke(k => k === 2, PAL.path, 0, 2.6); stroke(k => k === 0, PAL.path, 0, 2.6); stroke(k => k === 4, PAL.steps, 0, 2.6);
  stroke(k => k === 3, PAL.path, 0, 3.5); stroke(k => k === 1, PAL.road, 0, 3.5);
  // buildings: a soft drop shadow (south-east), a warm sandstone fill and a fine edge
  const B = (data.buildings ?? []).map(b => b.r.map(pts));
  c.save(); c.translate(2.2, 2.6); c.fillStyle = PAL.bShadow; for (const rings of B) { trace(rings); c.fill('evenodd'); } c.restore();
  c.fillStyle = PAL.bFill; for (const rings of B) { trace(rings); c.fill('evenodd'); }
  c.strokeStyle = PAL.bEdge; c.lineWidth = 1.1; for (const rings of B) { trace(rings); c.stroke(); }
  return cv;
}

export function minimap(stanford, triton) {
  const el = document.createElement('canvas');
  el.className = 'minimap';
  Object.assign(el.style, {
    position: 'fixed', left: 'calc(var(--mm-pad) + var(--sl, 0px))', top: 'calc(var(--mm-pad) + var(--st, 0px))', width: 'var(--mm)', height: 'var(--mm)', borderRadius: '50%', zIndex: 2,
    pointerEvents: 'none', opacity: '0.9', border: '1.5px solid rgba(255,255,255,.55)',
    boxShadow: '0 2px 14px rgba(14,18,70,.28), inset 0 0 0 1px rgba(14,18,70,.12)', background: 'rgba(14,18,70,.25)',
  });
  document.body.append(el);
  const ctx = el.getContext('2d');
  let map = null, northUp = false, last = '', cost = 0, n = 0;
  let W = 0, dpr = 1, S = 0, scale = 1, u = 1; // CSS size, pixel ratio, device size, device px per metre, overlay units
  const size = () => {
    const w = sizeFor(), d = Math.min(devicePixelRatio || 1, 2); if (w === W && d === dpr) return;
    W = w; dpr = d; S = Math.round(W * dpr); el.width = el.height = S; scale = S / 2 / RANGE; u = W / W0; last = '';
    const rs = document.documentElement.style; rs.setProperty('--mm', W + 'px'); rs.setProperty('--mm-pad', (W < W0 ? 10 : 18) + 'px');
  };
  size(); addEventListener('resize', size); window.visualViewport?.addEventListener('resize', size);
  try { northUp = localStorage.getItem('triton.minimap.north') === '1'; } catch {}
  addEventListener('keydown', e => {
    if (!triton.settings.is('minimap', e.code) || e.repeat || e.target?.tagName === 'INPUT') return;
    setNorth(!northUp);
  });
  const setNorth = v => { northUp = v; last = ''; try { localStorage.setItem('triton.minimap.north', v ? '1' : ''); } catch {} triton.settings.refresh(); };
  triton.settings.addRow('display', { type: 'toggle', label: 'Minimap north-up', get: () => northUp, set: setNorth });
  const t0 = performance.now(); map = paint(stanford.data); const paintMs = performance.now() - t0;

  const dir = { x: 0, y: 0, z: 0 };
  // the two gradients are the same every draw (they live in overlay units, about the map's middle): made once
  const vignette = ctx.createRadialGradient(0, 0, W0 * 0.3, 0, 0, W0 * 0.5); // soft toward the rim
  vignette.addColorStop(0, 'rgba(246,238,242,0)'); vignette.addColorStop(1, 'rgba(246,238,242,0.35)');
  const cone = ctx.createRadialGradient(0, 0, 4, 0, 0, 54);
  cone.addColorStop(0, 'rgba(255,250,236,.75)'); cone.addColorStop(1, 'rgba(255,250,236,0)');
  let px = NaN, pz = NaN, ph = NaN, pb = NaN; // what the last draw showed
  const draw = () => {
    const pos = stanford.pos, cam = triton.camera; if (!pos || !cam) return;
    const e = cam.matrixWorld.elements; dir.x = -e[8]; dir.z = -e[10];  // camera forward (no allocation)
    const heading = Math.atan2(dir.x, -dir.z);                          // compass: 0 = north, clockwise
    const bike = triton.player?.bike, bp = bike?.position ?? bike?.pos ?? bike;
    const showBike = bp && Number.isFinite(bp.x) && Number.isFinite(bp.z) && !(triton.player?.riding || triton.player?.onBike || triton.player?.mounted);
    // redrawn only when something on it has moved (a tenth of a metre, a twentieth of a degree); no strings built per frame
    const bk = showBike ? Math.round(bp.x * 10) * 1e5 + Math.round(bp.z * 10) : -1;
    if (last && Math.abs(pos.x - px) < 0.05 && Math.abs(pos.z - pz) < 0.05 && Math.abs(heading - ph) < 0.0009 && bk === pb) return;
    last = '1'; px = pos.x; pz = pos.z; ph = heading; pb = bk;
    const t = performance.now();
    const rot = northUp ? 0 : -heading;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, S, S);
    ctx.setTransform(scale * Math.cos(rot), scale * Math.sin(rot), -scale * Math.sin(rot), scale * Math.cos(rot), S / 2, S / 2);
    ctx.translate(-pos.x, -pos.z);
    const rr = RANGE * 1.45, sx = (pos.x - rr - R.x0) * K, sz = (pos.z - rr - R.z0) * K;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(map, sx, sz, 2 * rr * K, 2 * rr * K, pos.x - rr, pos.z - rr, 2 * rr, 2 * rr);
    // overlays in screen space
    ctx.setTransform(dpr * u, 0, 0, dpr * u, 0, 0); ctx.translate(W0 / 2, W0 / 2); // overlays: in the full-size map's units
    const W = W0;
    ctx.fillStyle = vignette; ctx.fillRect(-W / 2, -W / 2, W, W);
    if (showBike) {
      const dx = bp.x - pos.x, dz = bp.z - pos.z, cr = Math.cos(rot), sr = Math.sin(rot);
      let px = (dx * cr - dz * sr) * (W / 2 / RANGE), py = (dx * sr + dz * cr) * (W / 2 / RANGE);
      const d = Math.hypot(px, py), lim = W / 2 - 11; if (d > lim) { px *= lim / d; py *= lim / d; }
      ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.strokeStyle = 'rgba(14,18,70,.45)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(px, py, 7.5, 0, 7); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#8c1515'; ctx.lineWidth = 1.2; ctx.beginPath();
      ctx.arc(px - 3, py + 1.2, 2.1, 0, 7); ctx.moveTo(px + 5.1, py + 1.2); ctx.arc(px + 3, py + 1.2, 2.1, 0, 7);
      ctx.moveTo(px - 3, py + 1.2); ctx.lineTo(px - 0.6, py - 2); ctx.lineTo(px + 2.2, py - 2); ctx.lineTo(px + 3, py + 1.2);
      ctx.moveTo(px - 0.6, py - 2); ctx.lineTo(px + 0.4, py + 1.2); ctx.stroke();
    }
    // north marker riding the rim
    const nr = W / 2 - 9, na = rot - Math.PI / 2;
    ctx.font = `${u < 0.8 ? 13 : 11}px "Inter", system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(14,18,70,.5)'; ctx.beginPath(); ctx.arc(Math.cos(na) * nr, Math.sin(na) * nr, 7, 0, 7); ctx.fill();
    ctx.fillStyle = '#f6eef2'; ctx.fillText('N', Math.cos(na) * nr, Math.sin(na) * nr + 0.5);
    // view cone + arrow
    const ah = northUp ? heading : 0;
    ctx.rotate(ah);
    ctx.fillStyle = cone; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 54, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(6, 6); ctx.lineTo(0, 3); ctx.lineTo(-6, 6); ctx.closePath();
    ctx.fillStyle = '#fffaf2'; ctx.strokeStyle = 'rgba(140,21,21,.9)'; ctx.lineWidth = 1.6; ctx.lineJoin = 'round'; ctx.stroke(); ctx.fill();
    cost += performance.now() - t; n++;
  };
  const loop = () => { draw(); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  const api = {
    canvas: el, map, draw, paintMs,
    get northUp() { return northUp; }, set northUp(v) { northUp = !!v; last = ''; },
    get ms() { return n ? cost / n : 0; }, reset() { cost = 0; n = 0; },
    snap: async (name = 'sky-minimap') => { last = ''; draw(); const b = await new Promise(r => el.toBlob(r, 'image/png')); await fetch(`/__snap/${name}.png`, { method: 'POST', body: b }); return `.snaps/${name}.png`; },
  };
  triton.minimap = api;
  return api;
}
