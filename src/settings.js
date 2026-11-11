// Settings: the one panel in the game. The gear (top right) or Esc opens it. Tabs: Controls (every key, rebindable),
// Abilities (fun mode: web swing, wall run, double jump, glider, ledge grab, charge jump), Display, and whatever else
// registers a section (net.js adds Online). Choices live in localStorage ('triton.fun', kept from the old fun panel).
// kit.js reads keys and abilities every frame through the returned object.

const ABILITIES = [
  { id: 'web', name: 'Web swing', hint: 'hold to swing from the building ahead (left click works too)' },
  { id: 'wallrun', name: 'Wall run', hint: 'hold beside a wall in the air; jump to kick off' },
  { id: 'doublejump', name: 'Double jump', hint: 'jump again in the air' },
  { id: 'glide', name: 'Glider', hint: 'press in the air to open or stow' },
  { id: 'ledge', name: 'Ledge grab', hint: 'catch edges automatically; jump climbs up' },
  { id: 'charge', name: 'Charge jump', hint: 'hold on the ground, release to launch' },
];
const ACTIONS = [
  { id: 'forward', group: 'Move', name: 'Forward', def: 'KeyW', alt: 'ArrowUp' },
  { id: 'back', group: 'Move', name: 'Back', def: 'KeyS', alt: 'ArrowDown' },
  { id: 'left', group: 'Move', name: 'Left', def: 'KeyA', alt: 'ArrowLeft' },
  { id: 'right', group: 'Move', name: 'Right', def: 'KeyD', alt: 'ArrowRight' },
  { id: 'sprint', group: 'Move', name: 'Sprint', def: 'ShiftLeft' },
  { id: 'jump', group: 'Move', name: 'Jump / climb', def: 'Space' },
  { id: 'ride', group: 'Bike', name: 'Get on / off', def: 'KeyE' },
  { id: 'bike', group: 'Bike', name: 'Call bike', def: 'KeyB' },
  { id: 'view', group: 'Camera', name: 'Next view', def: 'KeyF' },
  { id: 'shoulder', group: 'Camera', name: 'Swap shoulder', def: 'KeyQ' },
  { id: 'firstperson', group: 'Camera', name: 'First person', def: 'KeyV' },
  { id: 'earlier', group: 'World', name: 'Time earlier', def: 'Comma' },
  { id: 'later', group: 'World', name: 'Time later', def: 'Period' },
  { id: 'minimap', group: 'World', name: 'Minimap north-up', def: 'KeyM' },
  { id: 'fps', group: 'World', name: 'Show FPS', def: 'Backquote' },
  { id: 'web', group: 'Abilities', name: 'Web swing', def: 'KeyR' },
  { id: 'wallrun', group: 'Abilities', name: 'Wall run', def: 'ShiftLeft' },
  { id: 'glide', group: 'Abilities', name: 'Glider', def: 'KeyX' },
  { id: 'charge', group: 'Abilities', name: 'Charge jump', def: 'KeyC' },
  { id: 'drop', group: 'Abilities', name: 'Let go of ledge', def: 'KeyC' },
];
const GROUPS = ['Move', 'Bike', 'Camera', 'World', 'Abilities'];
// pairs that share a key on purpose: they only ever act in different situations
const FRIENDS = new Set(['sprint+wallrun', 'wallrun+sprint', 'charge+drop', 'drop+charge']);

const label = code => !code ? '—' : code.startsWith('Key') ? code.slice(3) : code.startsWith('Digit') ? code.slice(5)
  : code.startsWith('Mouse') ? ['Left click', 'Middle click', 'Right click'][+code.slice(5)] ?? code
  : ({ Space: 'Space', ShiftLeft: 'L Shift', ShiftRight: 'R Shift', ControlLeft: 'L Ctrl', ControlRight: 'R Ctrl', AltLeft: 'L Alt', AltRight: 'R Alt',
    MetaLeft: 'L Cmd', MetaRight: 'R Cmd', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Tab: 'Tab', CapsLock: 'Caps', Comma: ',', Period: '.', Backquote: '`', Slash: '/', Semicolon: ';', Quote: "'", Enter: 'Enter' })[code] ?? code;

const CSS = `
.fun-gear { position: fixed; top: 12px; right: 12px; z-index: 6; width: 38px; height: 38px; display: grid; place-items: center; cursor: pointer;
  border-radius: 50%; border: 1px solid rgba(255,255,255,.28); background: rgba(14,18,70,.38); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);
  color: var(--ink, #fff); transition: transform .35s cubic-bezier(.3,1.6,.5,1), background .2s; padding: 0; }
.fun-gear:hover { background: rgba(140,21,21,.55); transform: rotate(60deg); }
.fun-gear.on { border-color: #ffb199; box-shadow: 0 0 0 3px rgba(255,90,42,.28); }
.fun-gear svg { width: 20px; height: 20px; }
.fun-gear i { position: absolute; right: -2px; top: -2px; width: 10px; height: 10px; border-radius: 50%; background: #ff5a2a; display: none; }
.fun-gear.on i { display: block; }
.fun-panel { position: fixed; top: 60px; right: 12px; z-index: 6; width: min(360px, calc(100vw - 24px)); max-height: calc(100vh - 80px); overflow: auto;
  padding: 16px 18px 14px; color: var(--ink, #fff); background: rgba(14,18,70,.62); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
  border: 1px solid rgba(255,255,255,.14); font-family: 'Inter', system-ui, sans-serif; transform-origin: top right;
  transition: opacity .18s, transform .18s; }
.fun-panel.hidden { opacity: 0; transform: scale(.96); pointer-events: none; }
.fun-panel h2 { margin: 0 0 12px; font-size: 12px; font-weight: 500; letter-spacing: .32em; text-transform: uppercase; color: var(--dim, #ccc); }
.fun-panel h3 { margin: 14px 0 6px; font-size: 11px; font-weight: 500; letter-spacing: .3em; text-transform: uppercase; color: var(--dim, #ccc); }
.fun-master { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 12px; border: 1px solid rgba(255,255,255,.16); cursor: pointer; }
.fun-master b { font-size: 20px; font-weight: 500; letter-spacing: .12em; text-transform: uppercase; }
.fun-master span { display: block; font-size: 14px; font-style: italic; color: var(--dim, #ccc); }
.fun-sw { position: relative; flex: none; width: 40px; height: 22px; border-radius: 11px; background: rgba(255,255,255,.18); transition: background .2s; }
.fun-sw::after { content: ''; position: absolute; left: 3px; top: 3px; width: 16px; height: 16px; border-radius: 50%; background: #fff; transition: transform .2s; }
.fun-sw.on { background: #c2361f; } .fun-sw.on::after { transform: translateX(18px); }
.fun-row { display: grid; grid-template-columns: auto 1fr; align-items: center; gap: 10px; padding: 6px 0; border-top: 1px solid rgba(255,255,255,.07); cursor: pointer; }
.fun-row b { font-size: 16px; font-weight: 500; } .fun-row span { display: block; font-size: 13px; font-style: italic; color: var(--dim, #ccc); line-height: 1.2; }
.fun-row .fun-sw { width: 32px; height: 18px; } .fun-row .fun-sw::after { width: 12px; height: 12px; } .fun-row .fun-sw.on::after { transform: translateX(14px); }
.fun-off .fun-row, .fun-off .fun-keys { opacity: .45; }
.fun-keys { display: grid; grid-template-columns: 1fr auto; gap: 6px 12px; align-items: center; font-size: 15px; }
.fun-key { min-width: 86px; padding: 4px 10px; font: 12px/1.2 'Inter', system-ui, sans-serif; letter-spacing: .06em; color: #fff; text-align: center;
  background: rgba(255,255,255,.08); border: 1px solid rgba(255,255,255,.3); border-radius: 3px; cursor: pointer; }
.fun-key:hover { background: rgba(255,90,42,.3); }
.fun-key.wait { background: #c2361f; border-color: #ffb199; animation: funPulse .8s infinite alternate; }
.fun-key.warn { border-color: #ffcf6b; }
@keyframes funPulse { to { background: #8c1515; } }
.fun-note { min-height: 16px; margin-top: 8px; font-size: 13px; font-style: italic; color: #ffcf6b; }
.fun-foot { display: flex; justify-content: space-between; align-items: center; margin-top: 10px; }
.fun-foot button { padding: 5px 12px; font: inherit; font-size: 11px; letter-spacing: .28em; text-transform: uppercase; color: var(--ink, #fff);
  background: none; border: 1px solid rgba(255,255,255,.35); cursor: pointer; }
.fun-foot button:hover { background: rgba(255,90,42,.35); }
.fps { top: 58px !important; }
body.playing .fun-gear { opacity: 0; pointer-events: none; }
.set-tabs { display: flex; gap: 14px; margin: 0 0 12px; border-bottom: 1px solid rgba(255,255,255,.14); }
.set-tabs button { padding: 0 0 7px; font: inherit; font-size: 11px; letter-spacing: .24em; text-transform: uppercase; color: var(--dim, #ccc); background: none; border: 0;
  border-bottom: 1px solid transparent; margin-bottom: -1px; cursor: pointer; }
.set-tabs button:hover { color: #fff; } .set-tabs button.on { color: #fff; border-color: #fff; }
.set-rows { display: grid; gap: 10px; font-size: 14px; }
.set-row { display: grid; grid-template-columns: 136px 1fr; align-items: center; gap: 12px; }
.set-row input[type=range] { width: 100%; accent-color: #ff5a2a; }
.set-row select, .set-row input[type=text] { width: 100%; padding: 4px 8px; font: inherit; font-size: 13px; color: #fff; background: rgba(255,255,255,.08); border: 1px solid rgba(255,255,255,.3); border-radius: 3px; }
.set-row select option { color: #111; }
.set-row .fun-sw { cursor: pointer; justify-self: start; }
.set-row b { font-weight: 300; font-size: 12px; color: var(--dim, #ccc); font-variant-numeric: tabular-nums; }
.set-range { display: grid; grid-template-columns: 1fr 42px; gap: 8px; align-items: center; }
.set-note { font-size: 13px; font-style: italic; color: var(--dim, #ccc); line-height: 1.35; }
.fun-keys h4 { grid-column: 1 / -1; margin: 8px 0 0; font-size: 10px; font-weight: 300; letter-spacing: .3em; text-transform: uppercase; color: var(--dim, #ccc); }
.fun-keys h4:first-child { margin-top: 0; }
/* web aim zone: [ ] in the middle of the screen; webs only fly to what's inside it */
.fun-zone { position: fixed; left: 50%; top: 50%; z-index: 2; pointer-events: none; transform: translate(-50%, -50%); opacity: 0; transition: opacity .2s; }
.fun-zone.on { opacity: .55; } .fun-zone.armed { opacity: .95; } .fun-zone.cool { opacity: .3; }
.fun-zone i { position: absolute; top: 0; bottom: 0; width: 18px; border: 2px solid #fff; filter: drop-shadow(0 1px 2px rgba(20,20,60,.5)); transition: transform .15s; }
.fun-zone i:first-child { left: 0; border-right: 0; } .fun-zone i:nth-child(2) { right: 0; border-left: 0; }
.fun-zone.armed i:first-child { transform: translateX(6px); } .fun-zone.armed i:nth-child(2) { transform: translateX(-6px); }
.fun-zone b { position: absolute; left: 50%; top: 50%; width: 4px; height: 4px; margin: -2px; border-radius: 50%; background: #fff; opacity: .8; }
.fun-mark { position: fixed; z-index: 2; width: 16px; height: 16px; margin: -8px 0 0 -8px; pointer-events: none; border: 2px solid #fff; transform: rotate(45deg) scale(.6);
  opacity: 0; transition: opacity .12s, transform .12s; filter: drop-shadow(0 1px 2px rgba(20,20,60,.6)); }
.fun-mark.on { opacity: 1; transform: rotate(45deg) scale(1); } .fun-mark.zip { border-radius: 50%; transform: scale(1); }
`;

export function createSettings({ pauseMenu = false, resume = () => {} } = {}) {
  const store = { get() { try { return JSON.parse(localStorage.getItem('triton.fun')) ?? {}; } catch { return {}; } },
    set(v) { try { localStorage.setItem('triton.fun', JSON.stringify(v)); } catch {} } };
  const saved = store.get();
  const S = {
    on: !!saved.on,
    abilities: Object.fromEntries(ABILITIES.map(a => [a.id, saved.abilities?.[a.id] ?? true])),
    keys: Object.fromEntries(ACTIONS.map(a => [a.id, saved.keys?.[a.id] ?? a.def])),
    camMotion: Number.isFinite(saved.camMotion) ? saved.camMotion : null, // how much the camera moves like an operated one (1 = default); null: not chosen
  };
  // until the player chooses, the system's "reduce motion" preference decides (off for those who asked for less)
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const save = () => store.set(S);
  const ALT = Object.fromEntries(ACTIONS.filter(a => a.alt).map(a => [a.id, a.alt]));

  const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
  const gear = document.createElement('button');
  gear.className = 'fun-gear'; gear.title = 'Settings (Esc)'; gear.setAttribute('aria-label', 'Settings');
  gear.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.54V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.1-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.54-1H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.55-1.1 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h.08a1.7 1.7 0 0 0 1-1.54V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.08a1.7 1.7 0 0 0 1.54 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.55 1z"/></svg><i></i>';
  const panel = document.createElement('div');
  panel.className = 'fun-panel hidden';
  document.body.append(gear, panel);

  // extra tabs: { id: { title, rows } }. A row is { type: 'select' | 'range' | 'toggle' | 'text' | 'note', label, get, set, ... }
  const sections = {}; let tab = 'controls', note = '', capture = null;
  const clashOf = id => { // the other actions on this action's key, friends excepted
    const c = S.keys[id];
    return ACTIONS.filter(a => a.id !== id && (S.keys[a.id] === c || a.alt === c) && !FRIENDS.has(`${id}+${a.id}`)).map(a => a.name.toLowerCase());
  };
  const controlsHTML = () => `<div class="fun-keys">${GROUPS.map(g => `<h4>${g}</h4>${ACTIONS.filter(a => a.group === g).map(a => {
    const clash = clashOf(a.id);
    return `<span>${a.name}</span><button class="fun-key ${capture === a.id ? 'wait' : ''} ${clash.length ? 'warn' : ''}" data-key="${a.id}" title="${clash.length ? 'also: ' + clash.join(', ') : ''}">${capture === a.id ? 'press a key…' : label(S.keys[a.id])}</button>`;
  }).join('')}`).join('')}</div>`;
  const abilitiesHTML = () => `<div class="fun-master" data-master><div><b>Fun mode</b><span>traversal toys, each with its own switch</span></div><div class="fun-sw ${S.on ? 'on' : ''}"></div></div>
    <div style="margin-top:8px">${ABILITIES.map(a => `<div class="fun-row" data-ab="${a.id}"><div class="fun-sw ${S.abilities[a.id] ? 'on' : ''}"></div><div><b>${a.name}</b><span>${a.hint}</span></div></div>`).join('')}</div>`;
  const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const rowHTML = (r, i) => {
    if (r.type === 'note') return `<div class="set-note" data-note="${i}">${esc(r.get())}</div>`;
    const v = r.get();
    const ctl = r.type === 'select' ? `<select data-i="${i}">${r.options.map(([o, n]) => `<option value="${esc(o)}" ${String(o) === String(v) ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`
      : r.type === 'range' ? `<div class="set-range"><input type="range" data-i="${i}" min="${r.min}" max="${r.max}" step="${r.step}" value="${v}"><b>${esc(r.fmt ? r.fmt(v) : v)}</b></div>`
      : r.type === 'text' ? `<input type="text" data-i="${i}" maxlength="${r.max ?? 24}" spellcheck="false" autocomplete="off" value="${esc(v)}" placeholder="${esc(r.placeholder ?? '')}">`
      : `<div class="fun-sw ${v ? 'on' : ''}" data-i="${i}" role="switch" aria-checked="${!!v}"></div>`;
    return `<label class="set-row"><span>${esc(r.label)}</span>${ctl}</label>`;
  };
  const render = () => {
    gear.classList.toggle('on', S.on);
    panel.classList.toggle('fun-off', !S.on && tab === 'abilities');
    const tabs = [['controls', 'Controls'], ['abilities', 'Abilities'], ...Object.entries(sections).map(([id, s]) => [id, s.title])];
    const body = tab === 'controls' ? controlsHTML() : tab === 'abilities' ? abilitiesHTML() : `<div class="set-rows">${sections[tab].rows.map(rowHTML).join('')}</div>`;
    panel.innerHTML = `<h2>Settings</h2><div class="set-tabs">${tabs.map(([id, n]) => `<button data-tab="${id}" class="${id === tab ? 'on' : ''}">${n}</button>`).join('')}</div>${body}
      <div class="fun-note">${note}</div>
      <div class="fun-foot">${tab === 'controls' ? '<button data-reset>Reset keys</button>' : '<span></span>'}<button data-close>${pauseMenu ? 'Resume' : 'Close'}</button></div>`;
  };
  panel.addEventListener('click', e => {
    const row = e.target.closest('.fun-sw[data-i]');
    if (row) { e.preventDefault(); const r = sections[tab].rows[+row.dataset.i]; r.set(!r.get()); render(); return; }
    const t = e.target.closest('[data-master],[data-ab],[data-key],[data-reset],[data-close],[data-tab]'); if (!t) return;
    if (t.dataset.tab) { tab = t.dataset.tab; capture = null; note = ''; render(); return; }
    if (t.dataset.master !== undefined) S.on = !S.on;
    else if (t.dataset.ab) S.abilities[t.dataset.ab] = !S.abilities[t.dataset.ab];
    else if (t.dataset.key) { capture = capture === t.dataset.key ? null : t.dataset.key; note = ''; }
    else if (t.dataset.reset !== undefined) { for (const a of ACTIONS) S.keys[a.id] = a.def; capture = null; note = 'keys reset'; }
    else if (t.dataset.close !== undefined) { close(); return; }
    save(); render();
  });
  const onField = e => {
    const el = e.target; if (el.dataset?.i === undefined || !sections[tab]) return;
    const r = sections[tab].rows[+el.dataset.i]; if (!r || r.type === 'toggle') return;
    if (e.type === 'input' && r.type === 'text') return; // names commit on change, not per letter
    const v = r.type === 'range' ? +el.value : el.value; r.set(v);
    if (r.type === 'range') el.parentElement.querySelector('b').textContent = r.fmt ? r.fmt(v) : v;
  };
  panel.addEventListener('input', onField); panel.addEventListener('change', onField);
  const bind = code => {
    const a = capture; capture = null;
    if (code !== 'Escape') {
      S.keys[a] = code;
      const clash = clashOf(a);
      note = clash.length ? `${label(code)} also does: ${clash.join(', ')}` : '';
      save();
    }
    render();
  };
  // capture phase on window runs before the game's own key handlers, so a key being bound never also acts
  addEventListener('keydown', e => { if (!capture) return; e.preventDefault(); e.stopImmediatePropagation(); bind(e.code); }, true);
  addEventListener('mousedown', e => { if (!capture || e.target.closest?.('.fun-key')) return; e.preventDefault(); e.stopImmediatePropagation(); bind('Mouse' + e.button); }, true);

  let isOpen = false, openedAt = 0;
  const open = v => {
    isOpen = v; capture = null; note = ''; openedAt = performance.now();
    panel.classList.toggle('hidden', !v);
    if (v && document.pointerLockElement) document.exitPointerLock();
    render();
  };
  const close = () => { open(false); if (pauseMenu) resume(); };
  gear.addEventListener('click', e => { e.stopPropagation(); isOpen ? close() : open(true); });
  gear.addEventListener('mousedown', e => e.stopPropagation());
  panel.addEventListener('mousedown', e => e.stopPropagation());
  // Esc: the browser releases the pointer first, which opens the panel; a second Esc goes back to the game
  addEventListener('keydown', e => { if (e.code === 'Escape' && isOpen && !capture && performance.now() - openedAt > 200 && !e.target?.matches?.('input[type=text]')) close(); });
  document.addEventListener('pointerlockchange', () => {
    const on = !!document.pointerLockElement;
    document.body.classList.toggle('playing', on);
    if (on && isOpen) open(false); else if (!on && pauseMenu && !isOpen) open(true);
  });
  render();

  // the web aim zone (fractions of the screen) and the marker on the point a web would take right now
  const ZONE = { w: 0.34, h: 0.3 };
  const zone = document.createElement('div'); zone.className = 'fun-zone'; zone.innerHTML = '<i></i><i></i><b></b>';
  const mark = document.createElement('div'); mark.className = 'fun-mark';
  document.body.append(zone, mark);
  const sizeZone = () => { zone.style.width = `${Math.max(180, innerWidth * ZONE.w)}px`; zone.style.height = `${Math.max(140, innerHeight * ZONE.h)}px`; };
  sizeZone(); addEventListener('resize', sizeZone);

  return {
    // zone half-extents in NDC (the drawn brackets, which have a minimum pixel size)
    zoneNDC() { const r = zone.getBoundingClientRect(); return { x: r.width / innerWidth, y: r.height / innerHeight }; },
    aimHUD(show, target, cooling = false) { // target: { x, y } in pixels (+ zip), or null; cooling: the next web isn't ready
      zone.classList.toggle('on', show); zone.classList.toggle('armed', show && !!target && !cooling); zone.classList.toggle('cool', show && cooling);
      mark.classList.toggle('on', show && !!target); mark.classList.toggle('zip', !!target?.zip);
      if (show && target) { mark.style.left = `${target.x}px`; mark.style.top = `${target.y}px`; }
    },
    get on() { return S.on; },
    set on(v) { S.on = !!v; save(); render(); },
    get isOpen() { return isOpen; },
    get camMotion() { return S.camMotion ?? (calm?.matches ? 0 : 1); },
    set camMotion(v) { S.camMotion = Math.min(1.5, Math.max(0, +v || 0)); save(); },
    get capturing() { return !!capture; },
    has(ability) { return S.on && !!S.abilities[ability]; },
    code(action) { return S.keys[action]; },
    label(action) { return label(S.keys[action]); },
    down(action, keys) { // held? arrows always work as well as the bound keys; either Shift sprints while Sprint is on Shift
      const c = S.keys[action];
      return !!(keys[c] || keys[ALT[action]] || (action === 'sprint' && c === 'ShiftLeft' && keys.ShiftRight));
    },
    is(action, code) { return S.keys[action] === code; },
    show: open, toggle: () => (isOpen ? close() : open(true)),
    // a tab of generic rows (Display from kit.js, Online from net.js); addRow appends to one; refresh redraws if open
    section(id, title, rows) { sections[id] = { title, rows }; if (isOpen) render(); },
    addRow(id, row) { sections[id]?.rows.push(row); if (isOpen) render(); },
    refresh() { if (isOpen && !panel.contains(document.activeElement)) render(); },
    settings: S,
  };
}
