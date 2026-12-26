// Minimap: a small round map in the top-left corner, painted once from the OSM data in the game's palette
// (lawns, golden fields, woods, water, paved plazas, paths and roads, soft building shapes), then every frame
// only a cropped, rotated blit of that image plus the player arrow (well under 0.1 ms).
// Rotates with the camera heading; Y toggles north-up. Shows a bike badge where the bike is parked when
// window.triton.player?.bike exists (pinned to the rim when it is out of range).
// A click or tap on it, or the map key (M), opens the full map: the same painted image, north-up, in a glass panel.
// A tap there drops a marker (a pin, also shown here until you come within 15 m of it); Teleport or Enter goes to it.
// While it is open window.triton.title is 'map', so the game takes no input (kit.js, touch.js, net.js).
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
    pointerEvents: 'auto', cursor: 'pointer', touchAction: 'none', opacity: '0.9', border: '1.5px solid rgba(255,255,255,.55)',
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
    if (!triton.settings.is('minimap', e.code) || e.repeat || e.target?.matches?.('input,textarea') || triton.title === 'map') return;
    if (triton.settings.is('map', e.code)) return; // an older saved binding still has both on one key: the map wins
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
  let marker = null; // { x, z }: the pin dropped on the full map
  const pin = (c, x, y, k) => { // a map pin, its tip at x, y (ink with a dark edge, as on the full map)
    c.beginPath(); c.moveTo(x, y); c.bezierCurveTo(x - 1.5 * k, y - 4 * k, x - 4.5 * k, y - 5.5 * k, x - 4.5 * k, y - 8.5 * k);
    c.arc(x, y - 8.5 * k, 4.5 * k, Math.PI, 0); c.bezierCurveTo(x + 4.5 * k, y - 5.5 * k, x + 1.5 * k, y - 4 * k, x, y); c.closePath();
    c.fillStyle = '#f6eef2'; c.strokeStyle = 'rgba(6,8,20,.7)'; c.lineWidth = 1.2; c.lineJoin = 'round'; c.fill(); c.stroke();
    c.fillStyle = 'rgba(6,8,20,.7)'; c.beginPath(); c.arc(x, y - 8.5 * k, 1.5 * k, 0, 7); c.fill();
  };
  const draw = () => {
    const pos = stanford.pos, cam = triton.camera; if (!pos || !cam) return;
    const e = cam.matrixWorld.elements; dir.x = -e[8]; dir.z = -e[10];  // camera forward (no allocation)
    const heading = Math.atan2(dir.x, -dir.z);                          // compass: 0 = north, clockwise
    const bike = triton.player?.bike, bp = bike?.position ?? bike?.pos ?? bike;
    const showBike = bp && Number.isFinite(bp.x) && Number.isFinite(bp.z) && !(triton.player?.riding || triton.player?.onBike || triton.player?.mounted);
    // redrawn only when something on it has moved (a tenth of a metre, a twentieth of a degree); no strings built per frame
    const bk = showBike ? Math.round(bp.x * 10) * 1e5 + Math.round(bp.z * 10) : -1;
    if (marker && Math.hypot(marker.x - pos.x, marker.z - pos.z) < 15) { marker = null; last = ''; } // reached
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
    if (marker) {
      const dx = marker.x - pos.x, dz = marker.z - pos.z, cr = Math.cos(rot), sr = Math.sin(rot);
      let mx = (dx * cr - dz * sr) * (W / 2 / RANGE), my = (dx * sr + dz * cr) * (W / 2 / RANGE);
      const d = Math.hypot(mx, my), lim = W / 2 - 11, out = d > lim; if (out) { mx *= lim / d; my *= lim / d; }
      pin(ctx, mx, my + (out ? 6 : 0), 1);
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
  fullMap();
  triton.minimap = api;
  return api;

  // ---- the full map (opened from the minimap or the map key)
  function fullMap() {
    const style = document.createElement('style');
    style.textContent = `
.bigmap-back { position: fixed; inset: 0; z-index: 9; display: grid; place-items: center; touch-action: none;
  padding: calc(10px + var(--st)) calc(10px + var(--sr)) calc(10px + var(--sb)) calc(10px + var(--sl)); }
.bigmap-back.hidden { display: none; }
.bigmap { display: flex; flex-direction: column; gap: 10px; padding: 10px; }
.bigmap.side { flex-direction: row; }
.bigmap canvas { display: block; border-radius: 8px; cursor: crosshair; touch-action: none; }
.bigmap-foot { display: grid; gap: 8px; align-content: end; }
.bigmap.side .bigmap-foot { width: 160px; }
.bigmap-name { min-height: 20px; font-size: 14px; line-height: 20px; text-align: center; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bigmap.side .bigmap-name { white-space: normal; }
.bigmap-name.hint { opacity: .6; }
.bigmap-btns { display: flex; gap: 8px; }
.bigmap.side .bigmap-btns { flex-direction: column; }
.bigmap-btns .btn { flex: 1 1 0; padding: 0 10px; }`;
    document.head.append(style);
    const back = document.createElement('div'); back.className = 'bigmap-back hidden';
    back.innerHTML = `<div class="bigmap glass" role="dialog" aria-label="Campus map"><canvas></canvas>
      <div class="bigmap-foot"><div class="bigmap-name hint"></div>
      <div class="bigmap-btns"><button class="btn solid" data-go disabled>Teleport</button><button class="btn" data-close>Close</button></div></div></div>`;
    document.body.append(back);
    const panel = back.firstChild, cv = panel.querySelector('canvas'), c = cv.getContext('2d'), foot = panel.querySelector('.bigmap-foot');
    const nameEl = panel.querySelector('.bigmap-name'), goBtn = panel.querySelector('[data-go]');
    const HINT = 'Tap the map to drop a marker', LIMIT = 2350, ZMAX = 8;
    const isTouch = () => matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
    let open = false, timer = 0, dirty = true, sig = NaN;
    let P = 0, bd = 1, z = 1, ox = 0, oy = 0; // map side (CSS px), pixel ratio, zoom, the image's top-left (CSS px)

    const clampView = () => { z = Math.min(ZMAX, Math.max(1, z)); ox = Math.min(0, Math.max(P - P * z, ox)); oy = Math.min(0, Math.max(P - P * z, oy)); dirty = true; };
    const layout = () => {
      const cs = getComputedStyle(back), f = v => parseFloat(v) || 0;
      const aw = back.clientWidth - f(cs.paddingLeft) - f(cs.paddingRight) - 22, ah = back.clientHeight - f(cs.paddingTop) - f(cs.paddingBottom) - 22; // (the panel's own padding and border)
      const side = aw > ah * 1.25 && ah < 560; // a phone on its side: the buttons go beside the map
      panel.classList.toggle('side', side);
      const p = Math.max(120, Math.floor(Math.min(0.86 * Math.min(innerWidth, innerHeight), side ? Math.min(ah, aw - 170) : Math.min(aw, ah - 82))));
      const d = Math.min(devicePixelRatio || 1, 2);
      if (p !== P || d !== bd) { const k = P ? p / P : 1; P = p; bd = d; ox *= k; oy *= k; cv.width = cv.height = Math.round(P * bd); cv.style.width = cv.style.height = P + 'px'; }
      foot.style.width = side ? '' : P + 'px';
      clampView();
    };
    const toPx = (x, zz) => [ox + (x - R.x0) / R.s * P * z, oy + (zz - R.z0) / R.s * P * z];
    const paintMap = () => {
      dirty = false;
      c.setTransform(bd, 0, 0, bd, 0, 0); c.clearRect(0, 0, P, P);
      c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
      c.drawImage(map, ox, oy, P * z, P * z);
      for (const o of triton.net?.others?.values?.() ?? []) { // the others: small dots
        if (!o.samples?.length) continue;
        const [x, y] = toPx(o.x, o.z); if (x < -4 || y < -4 || x > P + 4 || y > P + 4) continue;
        c.beginPath(); c.arc(x, y, 3.5, 0, 7); c.fillStyle = '#f6eef2'; c.strokeStyle = 'rgba(6,8,20,.7)'; c.lineWidth = 1.2; c.fill(); c.stroke();
      }
      if (marker) { const [x, y] = toPx(marker.x, marker.z); pin(c, x, y, 1.5); }
      const pos = stanford.pos, e = triton.camera?.matrixWorld.elements;
      if (pos && e) { // the player: the minimap's arrow, pointing where the camera looks
        const [x, y] = toPx(pos.x, pos.z);
        c.save(); c.translate(x, y); c.rotate(Math.atan2(-e[8], e[10])); c.scale(1.25, 1.25);
        c.beginPath(); c.moveTo(0, -8); c.lineTo(6, 6); c.lineTo(0, 3); c.lineTo(-6, 6); c.closePath();
        c.fillStyle = '#fffaf2'; c.strokeStyle = 'rgba(140,21,21,.9)'; c.lineWidth = 1.6; c.lineJoin = 'round'; c.stroke(); c.fill(); c.restore();
      }
    };
    const tick = () => { // 10 Hz while open: repaint only when the view, the marker or somebody's position changed
      const pos = stanford.pos, e = triton.camera?.matrixWorld.elements;
      let s = pos ? Math.round(pos.x * 2) * 7 + Math.round(pos.z * 2) * 13 + Math.round(Math.atan2(-(e?.[8] ?? 0), e?.[10] ?? 1) * 50) : 0;
      for (const o of triton.net?.others?.values?.() ?? []) if (o.samples?.length) s += Math.round(o.x) * 3 + Math.round(o.z) * 5 + 1;
      if (s !== sig || dirty) { sig = s; paintMap(); }
    };
    const locked = () => !!triton.hop?.state?.run;
    const showName = () => {
      const n = marker && (stanford.area?.at?.(marker.x, marker.z)?.name || 'Marker');
      const lock = locked(); // a fountain hop run is on foot: no teleporting until it ends
      nameEl.textContent = lock ? 'No teleporting during a fountain hop' : n || HINT; nameEl.classList.toggle('hint', lock || !n); goBtn.disabled = lock || !marker;
    };
    const mark = (cx, cy) => { // a tap at canvas CSS px -> world metres
      const lim = v => Math.min(LIMIT, Math.max(-LIMIT, v));
      marker = { x: lim(R.x0 + (cx - ox) / (P * z) * R.s), z: lim(R.z0 + (cy - oy) / (P * z) * R.s) };
      last = ''; dirty = true; showName(); paintMap();
    };
    const zoomAt = (cx, cy, f) => { const nz = Math.min(ZMAX, Math.max(1, z * f)); ox = cx - (cx - ox) * nz / z; oy = cy - (cy - oy) * nz / z; z = nz; clampView(); paintMap(); };

    // a standable spot at or beside x, z: outside every building's footprint (courtyards are outside), clear of walls, posts and trunks
    let foots = null;
    const inRing = (r, x, y) => { let ins = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { if ((r[i + 1] > y) !== (r[j + 1] > y) && x < (r[j] - r[i]) * (y - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) ins = !ins; } return ins; };
    const inside = (x, zz) => {
      foots ??= (stanford.data.buildings ?? []).map(b => { // rings in decimetres, with a box round the outer one
        let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; const o = b.r[0];
        for (let i = 0; i < o.length; i += 2) { x0 = Math.min(x0, o[i]); x1 = Math.max(x1, o[i]); z0 = Math.min(z0, o[i + 1]); z1 = Math.max(z1, o[i + 1]); }
        return { r: b.r, x0, z0, x1, z1 };
      });
      const X = x * 10, Z = zz * 10;
      return foots.some(b => X >= b.x0 && X <= b.x1 && Z >= b.z0 && Z <= b.z1 && b.r.reduce((n, r) => n + inRing(r, X, Z), 0) % 2 === 1);
    };
    // Walkable height at (x, z): lift out of lowered DTM pits (SEQ / Huang, Shriram, Kresge, CoDa, Red Hoop) onto the slab above.
    const surfaceY = (x, zz) => {
      const g = stanford.drawnHeightAt ? stanford.drawnHeightAt(x, zz) : stanford.heightAt(x, zz);
      let y = Math.max(g, triton.world?.height?.(x, zz, g) ?? g);
      for (let i = 0; i < 6; i++) {
        const c = triton.world?.ceiling?.(x, zz, y + 0.05, y + 6.5);
        if (c == null || c - g > 7.5) break;
        const next = Math.max(c, triton.world?.height?.(x, zz, c) ?? c);
        if (next <= y + 0.02) break;
        y = next;
      }
      return y;
    };
    const standable = p => { // open dry ground (never deep water or trapped under a low slab) that walls do not push you off
      if (Math.abs(p.x) > LIMIT || Math.abs(p.z) > LIMIT || inside(p.x, p.z) || stanford.water?.at?.(p.x, p.z)?.deep) return false;
      const x = p.x, zz = p.z; p.y = surfaceY(x, zz);
      if (triton.world?.ceiling?.(x, zz, p.y + 0.05, p.y + 1.8) != null) return false;
      stanford.collide?.(p, 0.45);
      return Math.hypot(p.x - x, p.z - zz) < 1 && !inside(p.x, p.z) && !stanford.water?.at?.(p.x, p.z)?.deep;
    };
    const findSpot = p => { // p itself, else the nearest clear spot on rings round it (2 m apart, out to 200 m)
      const x = p.x, zz = p.z;
      if (standable(p)) return true;
      for (let r = 2; r <= 200; r += 2) for (let i = 0, n = Math.max(8, Math.round(r * 1.5)); i < n; i++) {
        const a = i / n * Math.PI * 2; p.x = x + Math.sin(a) * r; p.z = zz + Math.cos(a) * r;
        if (standable(p)) return true;
      }
      p.x = x; p.z = zz; return false;
    };
    const teleport = () => {
      const pos = stanford.pos, pl = triton.player; if (!marker || !pos || locked()) return;
      const p = pos.clone(); p.set(marker.x, 0, marker.z);
      findSpot(p); // (pushed out of buildings, walls, deep water, low slabs, posts and trunks)
      const y = surfaceY(p.x, p.z);
      const dx = p.x - pos.x, dz = p.z - pos.z, bike = pl?.bike;
      if (pl?.riding && bike) { bike.x += dx; bike.z += dz; bike.y = bike.hf = bike.hr = y; bike.v = 0; } // on the bike: it comes along
      pos.set(p.x, y, p.z);
      pl?.vel?.set(0, 0, 0); if (pl) { pl.vy = 0; if (pl.mv?.mode === 'swim') pl.mv.mode = 'ground'; }
      marker = null; last = ''; dirty = true; // arrived
    };

    const openMap = () => {
      if (open || triton.title || !document.body.classList.contains('in-game') || triton.settings.capturing) return false;
      if (triton.settings.isOpen) triton.settings.show(false);
      open = true; triton.title = 'map'; // before the pointer is released: settings.js then leaves its pause panel shut
      if (document.pointerLockElement) document.exitPointerLock();
      back.classList.remove('hidden'); z = 1; ox = oy = 0; layout(); showName(); sig = NaN; paintMap();
      timer = setInterval(tick, 100);
      return true;
    };
    const closeMap = (resume = true) => {
      if (!open) return;
      open = false; clearInterval(timer); back.classList.add('hidden'); P_.clear();
      if (triton.title === 'map') triton.title = false;
      last = '';
      if (resume && !isTouch() && !triton.title) triton.requestLock?.();
    };

    // the minimap opens it; its events never reach the game underneath
    for (const ev of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend']) el.addEventListener(ev, e => e.stopPropagation(), { passive: true });
    el.addEventListener('click', e => { e.stopPropagation(); openMap(); });
    addEventListener('keydown', e => {
      if (open) {
        const enter = e.code === 'Enter' || e.code === 'NumpadEnter';
        if (!enter && e.code !== 'Escape' && !triton.settings.is('map', e.code)) return;
        e.preventDefault(); e.stopPropagation(); // (not also the chat's Enter, the pause panel's Esc)
        if (e.repeat) return;
        if (enter) { if (!marker || locked()) return; teleport(); }
        closeMap();
        return;
      }
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || !triton.settings.is('map', e.code) || e.target?.matches?.('input,textarea,select')) return;
      if (openMap()) e.stopPropagation();
    }, true);
    let downOn = null;
    back.addEventListener('pointerdown', e => { downOn = e.target; });
    back.addEventListener('click', e => {
      if (e.target === back && downOn === back) closeMap();
      else if (e.target.closest?.('[data-close]')) closeMap();
      else if (e.target.closest?.('[data-go]') && marker && !locked()) { teleport(); closeMap(); }
    });
    for (const ev of ['mousedown', 'touchstart', 'wheel']) back.addEventListener(ev, e => e.stopPropagation(), { passive: true });
    back.addEventListener('contextmenu', e => e.preventDefault());

    // the map itself: a tap marks (under 6 px of movement, one finger), a drag pans, the wheel or a pinch zooms
    const P_ = new Map(); let tap = false, pinch = 0;
    const at = e => { const b = cv.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    cv.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      try { cv.setPointerCapture(e.pointerId); } catch {}
      const [x, y] = at(e); P_.set(e.pointerId, { x, y, sx: x, sy: y });
      tap = P_.size === 1;
      if (P_.size === 2) { const [a, b] = [...P_.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); }
    });
    cv.addEventListener('pointermove', e => {
      const q = P_.get(e.pointerId); if (!q) return;
      const [x, y] = at(e), dx = x - q.x, dy = y - q.y;
      if (tap && Math.hypot(x - q.sx, y - q.sy) < 6) return; // still a tap
      tap = false; q.x = x; q.y = y;
      if (P_.size === 1) { ox += dx; oy += dy; clampView(); paintMap(); }
      else if (P_.size === 2) {
        const [a, b] = [...P_.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
        ox += dx / 2; oy += dy / 2;
        if (pinch > 0 && d > 0) zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, d / pinch); else { clampView(); paintMap(); }
        pinch = d;
      }
    });
    const up = e => {
      const q = P_.get(e.pointerId); if (!q) return;
      P_.delete(e.pointerId);
      if (tap && e.type === 'pointerup' && P_.size === 0) mark(q.sx, q.sy);
      tap = false; pinch = 0;
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', e => { e.preventDefault(); const [x, y] = at(e); zoomAt(x, y, Math.exp(-e.deltaY * 0.0022)); }, { passive: false });
    const refit = () => { if (open) { layout(); paintMap(); } };
    addEventListener('resize', refit); window.visualViewport?.addEventListener('resize', refit);

    Object.assign(api, { open: openMap, close: closeMap, teleport, big: cv });
    Object.defineProperties(api, { isOpen: { get: () => open },
      marker: { get: () => marker, set(v) { marker = v && Number.isFinite(v.x) && Number.isFinite(v.z) ? { x: v.x, z: v.z } : null; last = ''; dirty = true; if (open) { showName(); paintMap(); } } } });
  }
}
