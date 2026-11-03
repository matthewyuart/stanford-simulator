// Shared bits of the foliage labs (treelab.html, grasslab.html): the Stanford look for createApp, an orbit camera
// that drives triton.freeCam (with a Walk mode that hands control back to the game's own camera), and a sidebar of
// sliders bound straight onto the preset objects, with Save to game (tools/serve.py rewrites foliage-presets.js),
// Copy JSON and Revert. Unsaved edits survive a reload as a local draft.
import * as THREE from 'three';
import SAVED from './foliage-presets.js';

const V3 = THREE.Vector3;
// where a lab's presets live: the module the map imports, the dev server's save route, the localStorage draft key
export const FOLIAGE = { file: 'foliage-presets.js', url: '/__foliage', draft: 'triton.foliageDraft', saved: SAVED, valid: d => d?.trees && d?.grass };

// the map's createApp look (stanford.js), minus the map
export const LAB_LOOK = {
  floor: 'none', shade: 0.58, shadeModel: 1, grain: 0, poster: 48, bloom: 0.35, bloomThreshold: 0.8, bloomLite: true, diffusion: 0.16, vignette: 0.12,
  grade: { lift: [0, 0.005, 0.02], gain: [0.02, 0.008, 0], sat: 1.05 },
  fogNear: 200, fogFar: 4000, fogPow: 1.5, rig: 1, zoom: 1.8, panel: false, avatar: 'student', wind: [0.8, 0.5],
  sun: { dir: [-0.5, 0.55, -0.5], extent: 150 }, tod: { hour: 15.5 },
  palette: { skyTop: '#3b78cc', skyMid: '#8db6e4', horizon: '#efe0c9', floor: '#ffffff', shade: '#7f86bd', sun: '#fff0d6' },
};

// the working copy of every preset: the saved file, or the draft left by the last session
export function loadPresets(store = FOLIAGE) {
  try { const d = JSON.parse(localStorage.getItem(store.draft)); if (store.valid(d)) return { presets: fillMissing(d, store.saved), draft: true }; } catch {}
  return { presets: structuredClone(store.saved), draft: false };
}
// keys added to the presets since the draft was saved take the saved values (else new sliders start blank)
const fillMissing = (d, s) => { for (const k in s) if (d[k] === undefined) d[k] = structuredClone(s[k]); else if (d[k] && typeof d[k] === 'object' && !Array.isArray(d[k])) fillMissing(d[k], s[k]); return d; };
const keepDraft = (store, p) => { try { localStorage.setItem(store.draft, JSON.stringify(p)); } catch {} };
const dropDraft = store => { try { localStorage.removeItem(store.draft); } catch {} };

// ---------------------------------------------------------------- orbit camera
// Drag to orbit, shift- or right-drag to pan, wheel to zoom. Orbit mode keeps the game's own mouse handlers off the
// canvas (no pointer lock); Walk locks the pointer and plays as normal until Esc.
export function orbitCam(canvas, { target = new V3(), dist = 30, yaw = 0.6, pitch = 0.25 } = {}) {
  const st = { target: target.clone(), goal: target.clone(), dist, goalDist: dist, yaw, pitch, walking: false };
  const cam = { pos: [0, 0, 0], at: [0, 0, 0] };
  let drag = null;
  const mine = e => e.target === canvas && !st.walking;
  addEventListener('mousedown', e => { if (!mine(e)) return; e.stopPropagation(); drag = { x: e.clientX, y: e.clientY, pan: e.button === 2 || e.shiftKey }; }, true);
  addEventListener('mousemove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
    if (drag.pan) {
      const k = st.dist * 0.0015, s = Math.sin(st.yaw), c = Math.cos(st.yaw);
      st.goal.x -= (c * dx - s * dy) * k; st.goal.z -= (-s * dx - c * dy) * k;
    } else { st.yaw -= dx * 0.005; st.pitch = Math.min(1.45, Math.max(-0.05, st.pitch + dy * 0.004)); }
  });
  addEventListener('mouseup', () => { drag = null; });
  addEventListener('wheel', e => { if (!mine(e)) return; e.stopPropagation(); st.goalDist = Math.min(400, Math.max(1.5, st.goalDist * (1 + e.deltaY * 0.0012))); }, { capture: true, passive: true });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement !== canvas && st.walking) st.walking = false; });

  let last = performance.now();
  const tick = () => {
    const now = performance.now(), k = 1 - Math.exp(-Math.min(0.1, (now - last) / 1000) * 8); last = now;
    st.target.lerp(st.goal, k); st.dist += (st.goalDist - st.dist) * k;
    const cp = Math.cos(st.pitch);
    cam.pos[0] = st.target.x + Math.sin(st.yaw) * cp * st.dist; cam.pos[1] = st.target.y + Math.sin(st.pitch) * st.dist + 0.3; cam.pos[2] = st.target.z + Math.cos(st.yaw) * cp * st.dist;
    cam.at[0] = st.target.x; cam.at[1] = st.target.y; cam.at[2] = st.target.z;
    if (window.triton) window.triton.freeCam = st.walking ? null : cam;
    requestAnimationFrame(tick);
  };
  tick();
  return {
    st, cam,
    focus(p, d = null) { st.goal.copy(p); if (d) st.goalDist = d; },
    walk() { st.walking = true; window.triton.freeCam = null; try { canvas.requestPointerLock()?.catch?.(() => { st.walking = false; }); } catch { st.walking = false; } },
  };
}

// ---------------------------------------------------------------- sidebar
const CSS = `
.lab { position: fixed; top: 0; right: 0; bottom: 0; width: 318px; z-index: 5; overflow-y: auto; padding: 14px 14px 40px;
  background: rgba(16, 22, 40, .78); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px); border-left: 1px solid rgba(255,255,255,.1);
  font: 12px/1.35 system-ui, -apple-system, sans-serif; color: #e9edf2; }
.lab h1 { font: 500 15px/1.2 system-ui, sans-serif; letter-spacing: .02em; margin: 0 0 2px; }
.lab .sub { color: #9aa6b4; margin-bottom: 10px; }
.lab h2 { font: 600 10.5px/1 system-ui, sans-serif; letter-spacing: .12em; text-transform: uppercase; color: #9aa6b4; margin: 14px 0 6px; padding-top: 10px; border-top: 1px solid rgba(255,255,255,.08); }
.lab .row { display: grid; grid-template-columns: 92px 1fr 52px; align-items: center; gap: 8px; margin: 3px 0; }
.lab .row span { color: #c9d1db; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lab .row.changed span { color: #ffd27a; }
.lab input[type=range] { width: 100%; accent-color: #8fc45a; margin: 0; }
.lab input[type=number] { width: 52px; background: rgba(255,255,255,.07); border: 1px solid rgba(255,255,255,.12); color: #e9edf2; border-radius: 4px; padding: 2px 4px; font: 11px system-ui; }
.lab input[type=color] { width: 30px; height: 20px; border: 0; padding: 0; background: none; }
.lab .colors { display: flex; gap: 6px; align-items: center; margin: 4px 0; }
.lab .colors span { width: 86px; color: #c9d1db; }
.lab .btns { display: flex; flex-wrap: wrap; gap: 6px; margin: 6px 0; }
.lab button { background: rgba(255,255,255,.08); color: #e9edf2; border: 1px solid rgba(255,255,255,.14); border-radius: 5px; padding: 5px 9px; font: 12px system-ui; cursor: pointer; }
.lab button:hover { background: rgba(255,255,255,.16); }
.lab button.on { background: #5e8f36; border-color: #8fc45a; }
.lab button.primary { background: #3d6fb8; border-color: #6a9be0; }
.lab .status { min-height: 16px; color: #ffd27a; margin: 4px 0; }
.lab .stats { color: #9aa6b4; font: 11px ui-monospace, monospace; white-space: pre; }
.lab label.chk { display: flex; gap: 6px; align-items: center; color: #c9d1db; margin: 4px 0; }
.labhint { position: fixed; left: 14px; bottom: 12px; z-index: 5; font: 12px system-ui, sans-serif; color: rgba(255,255,255,.8); text-shadow: 0 1px 2px rgba(0,0,0,.5); pointer-events: none; }
@media (max-width: 760px) { .lab { width: 100%; top: auto; height: 46vh; } }`;

export function labPanel(title, sub) {
  const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
  const el = document.createElement('div'); el.className = 'lab'; document.body.append(el);
  el.innerHTML = `<h1>${title}</h1><div class="sub">${sub}</div>`;
  for (const ev of ['keydown', 'keyup']) el.addEventListener(ev, e => e.stopPropagation()); // typing in a box never walks the student
  const hint = document.createElement('div'); hint.className = 'labhint';
  hint.textContent = 'drag: orbit · shift/right-drag: pan · wheel: zoom'; document.body.append(hint);
  let host = el;
  const api = {
    el,
    clear(node) { node.innerHTML = ''; },
    into(node) { host = node ?? el; return api; },
    box() { const d = document.createElement('div'); host.append(d); return d; },
    section(name) { const h = document.createElement('h2'); h.textContent = name; host.append(h); return api; },
    // slider bound to obj[key]; `base` (optional) is the saved value, for highlighting what changed
    slider(obj, key, { min, max, step = 0.01, label = key, onChange, base }) {
      const row = document.createElement('div'); row.className = 'row';
      row.innerHTML = `<span title="${key}">${label}</span><input type="range" min="${min}" max="${max}" step="${step}"><input type="number" min="${min}" max="${max}" step="${step}">`;
      const [range, num] = row.querySelectorAll('input');
      const show = () => { range.value = obj[key]; num.value = +(+obj[key]).toFixed(3); row.classList.toggle('changed', base !== undefined && Math.abs(base - obj[key]) > 1e-9); };
      const set = v => { if (!Number.isFinite(v)) return; obj[key] = v; show(); onChange?.(key); };
      range.addEventListener('input', () => set(+range.value)); num.addEventListener('change', () => set(+num.value));
      show(); host.append(row); return api;
    },
    check(obj, key, { label = key, onChange }) {
      const l = document.createElement('label'); l.className = 'chk';
      l.innerHTML = `<input type="checkbox"> ${label}`;
      const c = l.querySelector('input'); c.checked = !!obj[key];
      c.addEventListener('change', () => { obj[key] = c.checked; onChange?.(key); });
      host.append(l); return api;
    },
    colors(arr, label, onChange) {
      const row = document.createElement('div'); row.className = 'colors'; row.innerHTML = `<span>${label}</span>`;
      arr.forEach((v, i) => {
        const c = document.createElement('input'); c.type = 'color'; c.value = v;
        c.addEventListener('input', () => { arr[i] = c.value; onChange?.(); }); row.append(c);
      });
      host.append(row); return api;
    },
    buttons(list) { // [[label, fn, cls?]]
      const row = document.createElement('div'); row.className = 'btns';
      const out = list.map(([label, fn, cls]) => { const b = document.createElement('button'); b.textContent = label; if (cls) b.className = cls; b.addEventListener('click', () => fn(b)); row.append(b); return b; });
      host.append(row); return out;
    },
    status: (() => { const s = document.createElement('div'); s.className = 'status'; return s; })(),
    say(t) { api.status.textContent = t; },
  };
  return api;
}

// Save / Copy / Revert row; `presets` is the whole working object; `section()` returns the part Copy copies
export function fileButtons(ui, presets, section, onRevert, store = FOLIAGE) {
  ui.buttons([
    ['Save to game', async () => {
      try {
        const r = await fetch(store.url, { method: 'POST', body: JSON.stringify(presets) });
        if (!r.ok) throw new Error(r.status);
        dropDraft(store); ui.say(`Saved to ${store.file}. Reload the map to see it.`);
      } catch (e) { ui.say(`Save failed (${e.message}). Start the dev server with tools/serve.py, or use Copy JSON.`); }
    }, 'primary'],
    ['Copy JSON', async () => {
      try { await navigator.clipboard.writeText(JSON.stringify(section(), null, 2)); ui.say('Copied this preset as JSON.'); }
      catch { ui.say('Clipboard blocked by the browser.'); }
    }],
    ['Revert', async () => {
      const fresh = (await import(`./${store.file}?t=${Date.now()}`)).default;
      for (const k of Object.keys(presets)) delete presets[k];
      Object.assign(presets, structuredClone(fresh)); dropDraft(store); onRevert(); ui.say('Reverted to the saved presets.');
    }],
  ]);
  ui.el.append(ui.status);
  return { touched() { keepDraft(store, presets); } };
}

// time-of-day slider (sky.js clock) and a Walk button
export function sceneControls(ui, orbit) {
  const day = { hour: window.triton?.tod?.hour ?? 15.5 };
  ui.slider(day, 'hour', { min: 5, max: 21, step: 0.25, label: 'time of day', onChange: () => window.triton.tod?.set(day.hour) });
  const wind = { strength: 1 }, w0 = window.triton.U.uWind.value.clone();
  ui.slider(wind, 'strength', { min: 0, max: 4, step: 0.05, label: 'wind', onChange: () => window.triton.U.uWind.value.copy(w0).multiplyScalar(wind.strength) });
  ui.buttons([['Walk (Esc to orbit)', () => orbit.walk()]]);
}

export function disposeGroup(g) {
  g?.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
  g?.parent?.remove(g);
}
