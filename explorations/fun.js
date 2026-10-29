// Fun mode: a gear in the top-right corner opens a panel that turns on the traversal toys (web swing, wall run,
// double jump, glider, ledge grab, charge jump), each with its own switch and a key you can rebind to anything.
// Settings live in localStorage ('triton.fun'). kit.js reads them every frame through the returned object.

const ABILITIES = [
  { id: 'web', name: 'Web swing', hint: 'hold to swing from the building ahead (left click works too)' },
  { id: 'wallrun', name: 'Wall run', hint: 'hold beside a wall in the air; jump to kick off' },
  { id: 'doublejump', name: 'Double jump', hint: 'jump again in the air' },
  { id: 'glide', name: 'Glider', hint: 'press in the air to open or stow' },
  { id: 'ledge', name: 'Ledge grab', hint: 'catch edges automatically; jump climbs up' },
  { id: 'charge', name: 'Charge jump', hint: 'hold on the ground, release to launch' },
];
const ACTIONS = [
  { id: 'jump', name: 'Jump / climb', def: 'Space' },
  { id: 'web', name: 'Web swing', def: 'KeyR' },
  { id: 'wallrun', name: 'Wall run', def: 'ShiftLeft' },
  { id: 'glide', name: 'Glider', def: 'KeyX' },
  { id: 'charge', name: 'Charge jump', def: 'KeyC' },
  { id: 'drop', name: 'Let go of ledge', def: 'KeyC' },
];
// keys the base game already uses, so a rebinding can say what else it will trigger
const RESERVED = { KeyW: 'move', KeyA: 'move', KeyS: 'move', KeyD: 'move', KeyE: 'ride', KeyB: 'call bike', KeyF: 'camera', KeyQ: 'shoulder',
  KeyV: 'first person', KeyP: 'copy position', KeyM: 'minimap', KeyG: '3D tiles', Comma: 'time', Period: 'time', Backquote: 'fps' };
const SPRINT = new Set(['ShiftLeft', 'ShiftRight']);

const label = code => !code ? '—' : code.startsWith('Key') ? code.slice(3) : code.startsWith('Digit') ? code.slice(5)
  : code.startsWith('Mouse') ? ['Left click', 'Middle click', 'Right click'][+code.slice(5)] ?? code
  : ({ Space: 'Space', ShiftLeft: 'L Shift', ShiftRight: 'R Shift', ControlLeft: 'L Ctrl', ControlRight: 'R Ctrl', AltLeft: 'L Alt', AltRight: 'R Alt',
    MetaLeft: 'L Cmd', MetaRight: 'R Cmd', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Tab: 'Tab', CapsLock: 'Caps' })[code] ?? code;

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
  border: 1px solid rgba(255,255,255,.14); font-family: 'Cormorant Garamond', Georgia, serif; transform-origin: top right;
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
.fun-key { min-width: 86px; padding: 4px 10px; font: 500 12px/1.2 ui-monospace, Menlo, monospace; letter-spacing: .04em; color: #fff; text-align: center;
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

export function funSettings() {
  const store = { get() { try { return JSON.parse(localStorage.getItem('triton.fun')) ?? {}; } catch { return {}; } },
    set(v) { try { localStorage.setItem('triton.fun', JSON.stringify(v)); } catch {} } };
  const saved = store.get();
  const S = {
    on: !!saved.on,
    abilities: Object.fromEntries(ABILITIES.map(a => [a.id, saved.abilities?.[a.id] ?? true])),
    keys: Object.fromEntries(ACTIONS.map(a => [a.id, saved.keys?.[a.id] ?? a.def])),
  };
  const save = () => store.set(S);

  const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
  const gear = document.createElement('button');
  gear.className = 'fun-gear'; gear.title = 'Settings · Fun mode'; gear.setAttribute('aria-label', 'Settings');
  gear.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.1-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.55-1.1 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34H9a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87V9a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.55 1z"/></svg><i></i>';
  const panel = document.createElement('div');
  panel.className = 'fun-panel hidden';
  document.body.append(gear, panel);

  let capture = null; // action id waiting for a key
  const render = () => {
    panel.classList.toggle('fun-off', !S.on);
    gear.classList.toggle('on', S.on);
    panel.innerHTML = `<h2>Settings</h2>
      <div class="fun-master" data-master><div><b>Fun mode</b><span>web swing, wall run, double jump, glider, ledge grab, charge jump</span></div><div class="fun-sw ${S.on ? 'on' : ''}"></div></div>
      <h3>Abilities</h3>
      ${ABILITIES.map(a => `<div class="fun-row" data-ab="${a.id}"><div class="fun-sw ${S.abilities[a.id] ? 'on' : ''}"></div><div><b>${a.name}</b><span>${a.hint}</span></div></div>`).join('')}
      <h3>Keys <span style="text-transform:none;letter-spacing:0;font-style:italic">· click, then press any key or mouse button</span></h3>
      <div class="fun-keys">${ACTIONS.map(a => {
        const c = S.keys[a.id], clash = RESERVED[c];
        return `<span>${a.name}</span><button class="fun-key ${capture === a.id ? 'wait' : ''} ${clash ? 'warn' : ''}" data-key="${a.id}" title="${clash ? 'also: ' + clash : ''}">${capture === a.id ? 'press a key…' : label(c)}</button>`;
      }).join('')}</div>
      <div class="fun-note">${note}</div>
      <div class="fun-foot"><button data-reset>Reset keys</button><button data-close>Close</button></div>`;
  };
  let note = '';
  panel.addEventListener('click', e => {
    const t = e.target.closest('[data-master],[data-ab],[data-key],[data-reset],[data-close]'); if (!t) return;
    if (t.dataset.master !== undefined) S.on = !S.on;
    else if (t.dataset.ab) S.abilities[t.dataset.ab] = !S.abilities[t.dataset.ab];
    else if (t.dataset.key) { capture = capture === t.dataset.key ? null : t.dataset.key; note = ''; }
    else if (t.dataset.reset !== undefined) { for (const a of ACTIONS) S.keys[a.id] = a.def; capture = null; note = 'keys reset'; }
    else if (t.dataset.close !== undefined) { open(false); return; }
    save(); render();
  });
  const bind = code => {
    const a = capture; capture = null;
    if (code !== 'Escape') {
      S.keys[a] = code;
      note = RESERVED[code] ? `${label(code)} also does: ${RESERVED[code]}` : SPRINT.has(code) && a !== 'wallrun' ? `${label(code)} also sprints` : '';
      save();
    }
    render();
  };
  // capture phase on window runs before the game's own key handlers, so a key being bound never also acts
  addEventListener('keydown', e => { if (!capture) return; e.preventDefault(); e.stopImmediatePropagation(); bind(e.code); }, true);
  addEventListener('mousedown', e => { if (!capture || e.target.closest?.('.fun-key')) return; e.preventDefault(); e.stopImmediatePropagation(); bind('Mouse' + e.button); }, true);

  let isOpen = false;
  const open = v => {
    isOpen = v; capture = null; note = '';
    panel.classList.toggle('hidden', !v);
    if (v && document.pointerLockElement) document.exitPointerLock();
    render();
  };
  gear.addEventListener('click', e => { e.stopPropagation(); open(!isOpen); });
  gear.addEventListener('mousedown', e => e.stopPropagation());
  panel.addEventListener('mousedown', e => e.stopPropagation());
  document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement && isOpen) open(false); });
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
    get capturing() { return !!capture; },
    has(ability) { return S.on && !!S.abilities[ability]; },
    code(action) { return S.keys[action]; },
    down(action, keys) { return !!keys[S.keys[action]]; },
    is(action, code) { return S.keys[action] === code; },
    show: open, toggle: () => open(!isOpen),
    settings: S,
  };
}
