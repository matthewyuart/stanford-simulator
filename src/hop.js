// Fountain hopping: a speedrun across Stanford's five big fountains.
//   - Once the game is on, each of the five basins wears a soft golden band of light (one merged mesh, one material, one draw call).
//     Splashing into one flashes it green, like a captured zone, with a ring sweeping out over the water, then it
//     settles back to gold.
//   - The fountains look plain until you hop one. While you stand in it, "Start fountain hopping speedrun" shows (H, or
//     click / tap the prompt; only from inside a fountain) and the course lights up gold. The run starts with that
//     fountain already checked off. Outlines are drawn by your own client only: nobody else sees them. A list of the five sits under the minimap with the clock; arcs round the middle of
//     the screen point at the fountains still to hop (the nearest one strongest, with its distance), and a marker sits
//     over it once it is in view.
//   - Hop all five and the clock stops: the leaderboard opens and asks for a name. Post time sends it to /api/hop
//     (worker/index.js: no sign-in, one best time per device, names with swearing or slurs are refused). Always as a
//     copy, and when the server is not there, the board on this device (localStorage) keeps your best runs.
//   - Two boards: Regular, and Fun (a run is Fun if fun mode was on at any moment of it, triton.settings.on).
//   - Hold H (or the x on the list) to give up a run.
// Console: triton.hop = { start(k), cancel(), hop(k), state, fountains }.
import * as THREE from 'three';
import FOUNTAINS from './fountain-presets.js';

const LIST = [ // preset key -> the name on the list, in a sensible walking order
  ['claw', 'White Memorial Fountain'], ['redHoop', 'Red Hoop Fountain'], ['memAud', 'Tanner Fountain'],
  ['oldUnion', 'Old Union Fountain'], ['terman', 'Terman Fountain'],
];
const KEY = 'KeyH', HOLD = 1.1, LOCAL = m => `triton.hop.times.${m}`; // m: 'regular' | 'fun' (two boards)
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
const fmt = (ms, cs = true) => { const s = Math.max(0, ms) / 1000, m = Math.floor(s / 60), r = s - m * 60;
  return `${m}:${(cs ? r.toFixed(2) : r.toFixed(1)).padStart(cs ? 5 : 4, '0')}`; };

// ---------------------------------------------------------------- the golden outlines (one mesh)
const VS = /* glsl */`
attribute vec4 aA; attribute vec2 aDir; // aA: fountain, t (0 foot .. 1 top; ring: inner .. outer), kind (0 band, 1 ring), ring radius
uniform float uTime, uCap[5], uLvl[5];
varying float vT, vKind, vCap, vLvl, vRing; varying vec3 vWorld;
void main(){
  int id = int(aA.x + 0.5); float age = uTime - uCap[id];
  float cap = age < 0.0 || age > 3.2 ? 0.0 : min(age / 0.12, 1.0) * (1.0 - smoothstep(1.4, 3.2, age));
  float burst = age < 0.0 || age > 1.2 ? 0.0 : sin(min(age / 1.2, 1.0) * 3.14159);
  vec3 p = position;
  if (aA.z < 0.5) p.y += aA.y * (0.7 + 0.7 * cap + 1.2 * burst);
  else { float r = aA.w * (1.0 + 1.6 * (1.0 - exp(-age * 2.4))) + aA.y * (0.35 + 0.5 * cap); p.xz += aDir * r; }
  vT = aA.y; vKind = aA.z; vCap = cap; vLvl = uLvl[id]; vRing = age < 0.0 || age > 1.8 ? 0.0 : 1.0 - age / 1.8;
  vWorld = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const FS = /* glsl */`
uniform float uTime; varying float vT, vKind, vCap, vLvl, vRing; varying vec3 vWorld;
void main(){
  vec3 gold = vec3(1.0, 0.74, 0.18), green = vec3(0.3, 1.0, 0.45), col = mix(gold, green, vCap);
  float fade = 1.0 - smoothstep(240.0, 420.0, distance(cameraPosition, vWorld));
  float a;
  if (vKind < 0.5) {
    float band = pow(1.0 - vT, 2.0) * (0.34 + 0.05 * sin(vT * 18.0 - uTime * 2.6)), foot = 1.0 - smoothstep(0.03, 0.09, vT);
    a = min(1.0, (band + foot * 0.7) * max(vLvl, vCap * 1.3));
  } else a = (1.0 - abs(vT * 2.0 - 1.0)) * vRing * 0.7;
  gl_FragColor = vec4(col * (0.95 + 0.45 * vCap), a * fade); // under 1 at rest, so the bloom pass leaves it alone; only the capture flash blooms
}`;

function outlineMesh(fountains) {
  const pos = [], A = [], D = [], idx = [];
  const quad = (a, b, c, d) => idx.push(a, b, c, a, c, d);
  fountains.forEach((f, id) => {
    for (const b of f.bodies) { // a band standing on the rim of each basin
      const L = f.lip, pts = [];
      if (b.shape === 'rect') for (const [u, v] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) pts.push([u * (b.hu + L), v * (b.hv + L)]);
      else { const R = b.r + L / Math.cos(Math.PI / b.n); for (let i = 0; i < b.n; i++) { const a = b.a0 + i / b.n * 2 * Math.PI; pts.push([R * Math.sin(a), R * Math.cos(a)]); } }
      const y = b.y + f.rim, n = pts.length, o = pos.length / 3;
      for (const [u, v] of pts) { const x = b.x + u * b.c - v * b.s, z = b.z + u * b.s + v * b.c;
        pos.push(x, y, z, x, y, z); A.push(id, 0, 0, 0, id, 1, 0, 0); D.push(0, 0, 0, 0); }
      for (let i = 0; i < n; i++) { const j = (i + 1) % n; quad(o + 2 * i, o + 2 * j, o + 2 * j + 1, o + 2 * i + 1); }
    }
    const S = 64, o = pos.length / 3; // the capture ring, swept out from the centre
    for (let i = 0; i < S; i++) { const a = i / S * 2 * Math.PI, dx = Math.cos(a), dz = Math.sin(a);
      pos.push(f.x, f.y + 0.06, f.z, f.x, f.y + 0.06, f.z); A.push(id, 0, 1, f.reach, id, 1, 1, f.reach); D.push(dx, dz, dx, dz); }
    for (let i = 0; i < S; i++) { const j = (i + 1) % S; quad(o + 2 * i, o + 2 * j, o + 2 * j + 1, o + 2 * i + 1); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aA', new THREE.Float32BufferAttribute(A, 4)); g.setAttribute('aDir', new THREE.Float32BufferAttribute(D, 2));
  g.setIndex(idx);
  const uniforms = { uTime: { value: 0 }, uCap: { value: new Array(5).fill(-1e4) }, uLvl: { value: new Array(5).fill(0) } };
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms, transparent: true, depthWrite: false,
    side: THREE.DoubleSide }));
  mesh.frustumCulled = false; mesh.renderOrder = 4; mesh.name = 'fountain hop outlines';
  return { mesh, uniforms };
}

// ---------------------------------------------------------------- styles (hud.css tokens: ink only, glass panels)
const CSS = `
.hop-list { position: fixed; left: calc(var(--mm-pad, 18px) + var(--sl, 0px)); top: calc(var(--mm-pad, 18px) + var(--st, 0px) + var(--mm, 160px) + 52px);
  z-index: 2; width: max(var(--mm, 160px), 212px); padding: 12px 14px 10px; font-size: 12px; pointer-events: none; transition: opacity .3s, transform .3s var(--ease); }
.hop-list.off { opacity: 0; transform: translateY(-6px); }
.hop-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
.hop-head .label { font-size: 10px; white-space: nowrap; }
.hop-clock { font-size: 20px; font-variant-numeric: tabular-nums; letter-spacing: .02em; }
.hop-row { display: grid; grid-template-columns: 16px 1fr auto; align-items: center; gap: 8px; padding: 4px 0; border-top: 1px solid var(--hair); opacity: .66; transition: opacity .3s; }
.hop-row.done { opacity: .9; } .hop-row.next { opacity: 1; }
.hop-row i { width: 12px; height: 12px; border-radius: 50%; border: 1px solid var(--ink); display: grid; place-items: center; font-style: normal; font-size: 9px; line-height: 1; }
.hop-row.done i { background: var(--ink); color: rgb(6 8 20 / .9); }
.hop-row.done span { text-decoration: line-through; text-decoration-color: rgb(246 238 242 / .45); }
.hop-row em { font-style: normal; font-variant-numeric: tabular-nums; opacity: .72; font-size: 11px; }
.hop-foot { margin-top: 6px; display: flex; justify-content: space-between; align-items: center; font-size: 10px; opacity: .5; letter-spacing: .06em; }
.hop-x { pointer-events: auto; appearance: none; font: inherit; color: var(--ink); background: none; border: 0; padding: 4px 2px; cursor: pointer; font-size: 10px; letter-spacing: .14em; text-transform: uppercase; }
.hop-hold { height: 2px; margin-top: 6px; background: var(--ink); transform-origin: left; transform: scaleX(0); opacity: .7; }
.hop-prompt { position: fixed; left: 50%; bottom: calc(15vh + var(--sb, 0px)); z-index: 5; transform: translate(-50%, 8px); opacity: 0; pointer-events: none;
  display: flex; align-items: center; gap: 14px; padding: 12px 14px 12px 22px; border-radius: 999px; cursor: pointer; transition: opacity .25s, transform .3s var(--ease); white-space: nowrap; }
.hop-prompt.on { opacity: 1; transform: translate(-50%, 0); pointer-events: auto; }
.hop-prompt b { font-weight: 300; font-size: 13px; letter-spacing: .2em; text-transform: uppercase; }
.hop-prompt small { display: block; font-size: 11px; opacity: .62; margin-top: 2px; letter-spacing: .04em; }
.hop-prompt kbd, .hop-board kbd { font: inherit; font-size: 11px; min-width: 26px; height: 26px; display: inline-grid; place-items: center; border: 1px solid rgb(246 238 242 / .45); border-radius: 7px; padding: 0 6px; }
.hop-flash { position: fixed; left: 0; right: 0; top: 30vh; z-index: 2; text-align: center; pointer-events: none; opacity: 0; color: var(--ink);
  text-shadow: 0 1px 12px rgb(6 8 20 / .45); }
.hop-flash.show { animation: hop-flash 2.4s ease-out both; }
.hop-flash b { display: block; font-weight: 300; font-size: clamp(18px, 2.4vw, 28px); letter-spacing: .18em; text-transform: uppercase; }
.hop-flash span { display: block; margin-top: 6px; font-size: 13px; letter-spacing: .12em; opacity: .75; font-variant-numeric: tabular-nums; }
@keyframes hop-flash { 0% { opacity: 0; transform: scale(.96); } 10% { opacity: 1; transform: none; } 75% { opacity: 1; } 100% { opacity: 0; } }
.hop-arrows { position: fixed; inset: 0; z-index: 2; pointer-events: none; width: 100%; height: 100%; overflow: visible; }
.hop-arrows path { fill: none; stroke: var(--ink); stroke-linecap: round; stroke-linejoin: round; }
.hop-arrows text { fill: var(--ink); font-size: 12px; letter-spacing: .08em; text-anchor: middle; dominant-baseline: middle; font-variant-numeric: tabular-nums; }
.hop-arrows g { filter: drop-shadow(0 1px 3px rgb(6 8 20 / .55)); }
.hop-board { position: fixed; left: 50%; top: 50%; z-index: 6; width: min(380px, calc(100vw - 32px)); max-height: calc(100vh - 48px); overflow: auto; padding: 22px 22px 18px;
  transform: translate(-50%, -48%); opacity: 0; pointer-events: none; transition: opacity .3s, transform .35s var(--ease); text-align: center; }
.hop-board.on { opacity: 1; transform: translate(-50%, -50%); pointer-events: auto; }
.hop-board h2 { margin: 6px 0 14px; font-weight: 300; font-size: 40px; font-variant-numeric: tabular-nums; letter-spacing: .02em; }
.hop-board .sub { font-size: 12px; opacity: .7; margin-bottom: 14px; }
.hop-board ol { list-style: none; margin: 0 0 14px; padding: 0; text-align: left; font-size: 13px; }
.hop-board li { display: grid; grid-template-columns: 26px 1fr auto; gap: 8px; padding: 7px 4px; border-top: 1px solid var(--hair); opacity: .72; }
.hop-board li.me { opacity: 1; background: rgb(246 238 242 / .07); border-radius: 8px; }
.hop-board li b { font-weight: 300; opacity: .6; font-variant-numeric: tabular-nums; } .hop-board li em { font-style: normal; font-variant-numeric: tabular-nums; }
.hop-board li span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hop-board .note { font-size: 11px; opacity: .55; margin: -6px 0 14px; }
.hop-name { margin: 0 0 14px; } .hop-name-row { display: flex; gap: 8px; margin-bottom: 8px; } .hop-name .field { flex: 1 1 0; min-width: 0; } .hop-name .btn { flex: none; } .hop-name .note { margin: 0; }
.hop-tabs { display: flex; gap: 6px; justify-content: center; margin: 0 0 12px; } .hop-tabs .btn { min-height: 34px; padding: 0 14px; font-size: 10px; }
.hop-board .btns { display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; }
body:not(.in-game) :is(.hop-list, .hop-prompt, .hop-flash, .hop-arrows, .hop-board) { visibility: hidden !important; }
@media (max-width: 560px) { .hop-list { width: var(--mm, 108px); min-width: 150px; padding: 9px 10px 8px; font-size: 11px; } .hop-clock { font-size: 16px; }
  .hop-prompt { bottom: calc(190px + var(--sb, 0px)); } .hop-prompt b { font-size: 11px; letter-spacing: .14em; } }
`;

export function fountainHop(stanford, triton) {
  const water = stanford.water; if (!water) return;
  // ---- the five fountains, and which water bodies belong to each
  const fountains = [];
  for (const [key, name] of LIST) {
    const P = FOUNTAINS.fountains[key]; if (!P?.on) continue;
    const span = (P.basin?.r ?? 4) * Math.max(1, P.basin?.stretch ?? 1) + 3;
    const bodies = water.bodies.filter(b => !b.decor && Math.hypot(b.x - P.x, b.z - P.z) < span);
    if (!bodies.length) continue;
    const y = Math.min(...bodies.map(b => b.y)), reach = Math.max(...bodies.map(b => b.reach + Math.hypot(b.x - P.x, b.z - P.z)));
    fountains.push({ key, name, x: P.x, z: P.z, y, reach, bodies, lip: P.basin?.lip ?? 0.3, rim: Math.max(0.02, P.basin?.depth ?? 0.1) });
  }
  if (!fountains.length) return;
  const N = fountains.length, byBody = new Map();
  fountains.forEach((f, i) => { f.i = i; for (const b of f.bodies) byBody.set(b, f); });
  const { mesh, uniforms } = outlineMesh(fountains);
  triton.scene.add(mesh); triton.world?.noCast?.push(mesh);

  // ---- DOM
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const style = el('style'); style.textContent = CSS; document.head.append(style);
  const list = el('div', 'hop-list glass off'), head = el('div', 'hop-head'), clock = el('div', 'hop-clock', '0:00.0');
  const modeTag = el('div', 'label', 'Fountain hop'); head.append(modeTag, clock);
  const rows = fountains.map(f => { const r = el('div', 'hop-row'), i = el('i'), em = el('em'); r.append(i, el('span', '', f.name), em); return { r, i, em }; });
  const foot = el('div', 'hop-foot'), giveUp = el('button', 'hop-x', '× give up'), hold = el('div', 'hop-hold');
  foot.append(el('span', '', 'Hold H to give up'), giveUp);
  list.append(head, ...rows.map(r => r.r), foot, hold);
  const prompt = el('div', 'hop-prompt glass'), promptText = el('div');
  const promptB = el('b', '', 'Start fountain hopping speedrun'), promptS = el('small');
  promptText.append(promptB, promptS); prompt.append(promptText, el('kbd', '', 'H'));
  const flash = el('div', 'hop-flash'), flashB = el('b'), flashS = el('span'); flash.append(flashB, flashS);
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'); svg.setAttribute('class', 'hop-arrows');
  const arrows = fountains.map(() => {
    const g = document.createElementNS(NS, 'g'), arc = document.createElementNS(NS, 'path'), chev = document.createElementNS(NS, 'path');
    g.append(arc, chev); svg.append(g); return { g, arc, chev };
  });
  const tag = document.createElementNS(NS, 'text'), mark = document.createElementNS(NS, 'g'), markP = document.createElementNS(NS, 'path'), markT = document.createElementNS(NS, 'text');
  markP.setAttribute('d', 'M0 -9 L7 0 L0 9 L-7 0 Z'); markP.setAttribute('stroke-width', '1.6'); markT.setAttribute('y', '-20');
  mark.append(markP, markT); svg.append(tag, mark);
  const board = el('div', 'hop-board glass');
  document.body.append(list, prompt, flash, svg, board);

  // ---- state
  const S = { run: null, prompt: null, inside: null, holdT: 0, held: false, best: null, boardOpen: false, last: null, posted: false };
  const now = () => performance.now();
  const P2 = new THREE.Vector3();

  const showFlash = (b, s) => { flashB.textContent = b; flashS.textContent = s; flash.classList.remove('show'); void flash.offsetWidth; flash.classList.add('show'); };
  const capture = f => { uniforms.uCap.value[f.i] = uniforms.uTime.value; };

  function hop(f) {
    capture(f);
    const R = S.run;
    if (!R) { if (!S.boardOpen) { S.prompt = { f }; promptS.textContent = `${f.name} hopped. Hop all ${N} as fast as you can.`; prompt.classList.add('on'); } return; }
    if (R.done.has(f.key)) return;
    const t = now() - R.t0; R.done.set(f.key, t);
    if (R.done.size >= N) return finish(t);
    showFlash(f.name, `${R.done.size} / ${N}   ·   ${fmt(t)}`);
    renderList();
  }
  function start() { // only from inside a fountain: the one you stand in is the one checked off
    const f = S.inside; if (!f || S.run || S.boardOpen) return;
    S.run = { t0: now(), done: new Map([[f.key, 0]]), first: f.key, fun: !!triton.settings?.on }; S.prompt = null; prompt.classList.remove('on');
    modeTag.textContent = S.run.fun ? 'Fountain hop · fun' : 'Fountain hop'; list.classList.remove('off'); showFlash('Fountain hop', `Go!   ${N - 1} to go`); renderList();
  }
  function cancel() {
    if (!S.run) return;
    S.run = null; list.classList.add('off'); hideArrows(); showFlash('Run abandoned', 'Hop any fountain to try again');
  }
  function renderList() {
    const R = S.run; if (!R) return;
    rows.forEach((row, i) => { const f = fountains[i], t = R.done.get(f.key), done = t != null;
      row.r.classList.toggle('done', done); row.r.classList.toggle('next', !done && S.nearest === f); row.i.textContent = done ? '✓' : '';
      row.em.textContent = done ? (f.key === R.first ? 'start' : fmt(t, false)) : (f.dist != null ? `${Math.round(f.dist)} m` : ''); });
  }

  // ---- the leaderboard
  const online = !!document.querySelector('meta[name=mp]');
  const myName = () => (store.get('triton.name') ?? '').trim(); // never the sign-in email: a leaderboard name is public
  const local = m => { try { const a = JSON.parse(store.get(LOCAL(m)) ?? '[]'); return Array.isArray(a) ? a.filter(e => Number.isFinite(e?.ms)) : []; } catch { return []; } };
  async function remote(method, body, mode) {
    if (!online) return null;
    try { const r = await fetch(`/api/hop?mode=${mode}`, method === 'GET' ? { headers: { accept: 'application/json' } } : { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      if (!r.ok) { if (method !== 'GET') { const j = await r.json().catch(() => null); return { error: j?.error || 'failed' }; } return null; }
      const j = await r.json(); return Array.isArray(j?.times) ? j.times : null; } catch { return method === 'GET' ? null : { error: 'offline' }; }
  }
  async function finish(ms) {
    const R = S.run; S.run = null; list.classList.add('off'); hideArrows();
    const mode = R.fun ? 'fun' : 'regular', entry = { name: myName() || 'You', ms: Math.round(ms), at: Date.now(), me: true };
    const mine = local(mode); const prevBest = mine.length ? Math.min(...mine.map(e => e.ms)) : Infinity;
    mine.push({ name: entry.name, ms: entry.ms, at: entry.at }); mine.sort((a, b) => a.ms - b.ms); store.set(LOCAL(mode), JSON.stringify(mine.slice(0, 20)));
    S.last = { ...entry, mode, best: entry.ms < prevBest, prevBest, route: [...R.done.keys()] }; S.posted = false; S.view = mode;
    showFlash('All fountains hopped', fmt(ms));
    openBoard();
  }
  const device = () => { let d = store.get('triton.hop.dev'); // a random id for this browser: the board keeps one best time per device
    if (!/^[0-9a-f]{32}$/.test(d ?? '')) { d = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join(''); store.set('triton.hop.dev', d); } return d; };
  const NAME_ERR = { name: 'That name is not allowed. Pick another.', time: 'That time could not be posted.', 'slow down': 'Too many tries. Wait a minute.', offline: 'Could not reach the board. Try again.' };
  async function post(name) { // the name typed on the board; the server checks it for swearing and slurs before it is listed
    const L = S.last; if (!L || S.posted || S.posting) return;
    name = String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, 24);
    if (!name) { S.nameErr = 'Enter a name to post your time.'; return renderBoard(S.times, false); }
    S.posting = true; S.nameErr = ''; renderBoard(S.times, false);
    const r = await remote('POST', { ms: L.ms, name, dev: device(), mode: L.mode }, L.mode);
    S.posting = false;
    if (!Array.isArray(r)) { S.nameErr = NAME_ERR[r?.error] ?? 'Could not post. Try again.'; S.draft = name; if (S.boardOpen) renderBoard(S.times, false); return; }
    S.posted = true; L.name = name; S.draft = null;
    if (!(store.get('triton.name') ?? '').trim()) store.set('triton.name', name);
    const mine = local(L.mode), e = mine.find(e => e.at === L.at); if (e) { e.name = name; store.set(LOCAL(L.mode), JSON.stringify(mine)); }
    if (S.boardOpen) { S.view = L.mode; renderBoard(r, false); }
  }
  async function openBoard() {
    S.boardOpen = true; S.prompt = null; prompt.classList.remove('on');
    if (document.pointerLockElement) document.exitPointerLock();
    const view = S.view ??= 'regular';
    renderBoard(null, true);
    const times = await remote('GET', null, view);
    if (S.boardOpen && S.view === view) renderBoard(times, false);
  }
  function closeBoard() {
    if (!S.boardOpen) return; S.boardOpen = false; board.classList.remove('on');
    if (!triton.title) triton.requestLock?.();
  }
  function renderBoard(times, loading) {
    const L = S.last; board.textContent = ''; S.times = times;
    const V = S.view, lab = el('div', 'label', 'Fountain hop');
    const tabs = el('div', 'hop-tabs');
    for (const [m, t] of [['regular', 'Regular'], ['fun', 'Fun mode']]) { const b = el('button', 'btn' + (m === V ? ' solid' : ' quiet'), t); b.onclick = () => { if (S.view !== m) { S.view = m; openBoard(); } }; tabs.append(b); }
    const big = el('h2', '', L ? fmt(L.ms) : '–');
    const isGlobal = !!times;
    let rowsData = isGlobal ? times.map(e => ({ name: String(e.name ?? '').slice(0, 24) || 'Anonymous', ms: +e.ms, me: L && S.posted && L.mode === V && +e.ms === L.ms && String(e.name) === L.name }))
      : local(V).map(e => ({ ...e, me: L && e.at === L.at }));
    rowsData = rowsData.filter(e => Number.isFinite(e.ms)).sort((a, b) => a.ms - b.ms);
    const ol = el('ol'); let shownMe = false;
    rowsData.slice(0, 10).forEach((e, i) => { const li = el('li', e.me ? 'me' : ''); if (e.me) shownMe = true;
      li.append(el('b', '', String(i + 1)), el('span', '', e.name), el('em', '', fmt(e.ms))); ol.append(li); });
    if (L && !shownMe) { const rank = rowsData.findIndex(e => e.me); if (rank >= 0) { const li = el('li', 'me'); li.append(el('b', '', String(rank + 1)), el('span', '', rowsData[rank].name), el('em', '', fmt(rowsData[rank].ms))); ol.append(li); } }
    const btns = el('div', 'btns');
    let form = null;
    if (online && L && !S.posted && L.mode === V) { // name your run: it goes on the campus board once the server accepts the name
      form = el('form', 'hop-name'); const inp = el('input', 'field'), go = el('button', 'btn solid', S.posting ? 'Posting' : 'Post time'), msg = el('div', 'note', S.nameErr || 'Enter a name to put this run on the campus board.');
      inp.type = 'text'; inp.maxLength = 24; inp.placeholder = 'Your name'; inp.autocomplete = 'off'; inp.spellcheck = false; inp.value = S.draft ?? myName(); inp.disabled = go.disabled = !!S.posting;
      inp.oninput = () => { S.draft = inp.value; }; go.type = 'submit';
      form.onsubmit = e => { e.preventDefault(); post(inp.value); };
      const line = el('div', 'hop-name-row'); line.append(inp, go); form.append(line, msg);
      if (!loading && !S.posting) setTimeout(() => { if (S.boardOpen && document.activeElement?.tagName !== 'INPUT') inp.focus({ preventScroll: true }); }, 60);
    }
    const done = el('button', 'btn solid', 'Done'); done.onclick = closeBoard; btns.append(done);
    if (!rowsData.length && !loading) ol.append(el('li', '', 'No runs yet'));
    board.append(lab, big, ...(form ? [form] : []), tabs, ol, btns);
    board.classList.add('on');
  }

  // ---- input: H starts from the prompt; held during a run, gives up
  const typing = e => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName ?? '') || e.target?.isContentEditable;
  addEventListener('keydown', e => {
    if (typing(e) && !(S.boardOpen && e.code === 'Escape')) return;
    if (S.boardOpen && (e.code === 'Escape' || e.code === 'Enter')) { e.preventDefault(); e.stopImmediatePropagation(); closeBoard(); return; }
    if (e.code !== KEY || e.repeat || triton.title) return;
    if (!S.run) { start(); return; }
    if (S.run) { S.held = true; S.holdT = 0; }
  }, true);
  addEventListener('keyup', e => { if (e.code === KEY) S.held = false; });
  addEventListener('blur', () => { S.held = false; });
  prompt.addEventListener('click', () => start());
  giveUp.addEventListener('click', cancel);

  // ---- direction arcs (like hit markers, but pointing where to go)
  let W = 0, H = 0, RAD = 0;
  const resize = () => { W = innerWidth; H = innerHeight; RAD = Math.min(W, H) * 0.3; svg.setAttribute('viewBox', `${-W / 2} ${-H / 2} ${W} ${H}`);
    const a = 0.3, p = (r, t) => `${(r * Math.sin(t)).toFixed(1)} ${(-r * Math.cos(t)).toFixed(1)}`;
    for (const A of arrows) { A.arc.setAttribute('d', `M${p(RAD, -a)} A${RAD} ${RAD} 0 0 1 ${p(RAD, a)}`);
      A.chev.setAttribute('d', `M${p(RAD + 6, -0.06)} L${p(RAD + 16, 0)} L${p(RAD + 6, 0.06)}`); } };
  resize(); addEventListener('resize', resize);
  const hideArrows = () => { for (const A of arrows) A.g.style.display = 'none'; tag.style.display = 'none'; mark.style.display = 'none'; };
  hideArrows();

  let tick = 0;
  function update(dt) {
    const U = uniforms; U.uTime.value += dt;
    const R = S.run, pl = triton.player;
    // plain fountains until you hop one: the course lights up (gold) while the start prompt is up and through a run.
    // (Your own client draws it: other players never see your outlines or flashes.)
    let lit = false; const k = 1 - Math.exp(-5 * dt);
    for (const f of fountains) { const L = U.uLvl.value, want = R ? (R.done.has(f.key) ? 0.15 : S.nearest === f ? 1 : 0.5) : S.prompt ? 0.5 : 0;
      L[f.i] += (want - L[f.i]) * k; if (L[f.i] > 0.01 || U.uTime.value - U.uCap.value[f.i] < 3.3) lit = true; }
    mesh.visible = lit;
    if (triton.title || !pl?.pos) { S.inside = null; return; }
    // a hop: into a basin's water (as water.js counts it)
    const p = pl.pos, b = water.at(p.x, p.z), f = b && p.y < b.y - 0.03 && pl.mv?.mode !== 'climb' ? byBody.get(b) ?? null : null;
    if (f && f !== S.inside) hop(f);
    S.inside = f;
    if (S.prompt && !f) { S.prompt = null; prompt.classList.remove('on'); } // out of the water: no start (H only counts in a fountain)
    if (!R) return;
    if (!R.fun && triton.settings?.on) { R.fun = true; modeTag.textContent = 'Fountain hop · fun'; }
    // the clock, the hold-to-give-up bar
    const t = now() - R.t0, txt = fmt(t, false); if (clock.textContent !== txt) clock.textContent = txt;
    if (S.held) { S.holdT += dt; if (S.holdT >= HOLD) { S.held = false; hold.style.transform = 'scaleX(0)'; return cancel(); } }
    else S.holdT = Math.max(0, S.holdT - dt * 3);
    hold.style.transform = `scaleX(${(S.holdT / HOLD).toFixed(3)})`;
    // distances, the nearest remaining fountain
    let near = null;
    for (const f of fountains) { f.dist = Math.hypot(f.x - p.x, f.z - p.z); if (!R.done.has(f.key) && (!near || f.dist < near.dist)) near = f; }
    const changed = near !== S.nearest; S.nearest = near;
    if (changed || (tick += dt) > 0.25) { tick = 0; renderList(); }
    // arcs round the middle of the screen, and a marker over the nearest once it is in view
    const cam = triton.camera; cam.getWorldDirection(P2); const fx = P2.x, fz = P2.z, fl = Math.hypot(fx, fz) || 1;
    let markOn = false;
    fountains.forEach((f, i) => {
      const A = arrows[i];
      if (R.done.has(f.key)) { A.g.style.display = 'none'; return; }
      const dx = f.x - cam.position.x, dz = f.z - cam.position.z, ang = Math.atan2((dx * -fz + dz * fx) / fl, (dx * fx + dz * fz) / fl);
      const isNear = f === near;
      P2.set(f.x, f.y + 2.2, f.z).project(cam);
      const inView = P2.z < 1 && Math.abs(P2.x) < 0.88 && Math.abs(P2.y) < 0.82;
      const op = isNear ? (inView ? 0.25 : 0.95) : (inView ? 0.12 : 0.38);
      A.g.style.display = ''; A.g.setAttribute('transform', `rotate(${(ang * 180 / Math.PI).toFixed(1)})`); A.g.style.opacity = op;
      A.arc.setAttribute('stroke-width', isNear ? 4 : 2.5); A.chev.setAttribute('stroke-width', isNear ? 3 : 2);
      if (isNear) {
        const d = `${Math.round(f.dist)} m`;
        if (inView) { markOn = true; mark.setAttribute('transform', `translate(${(P2.x * W / 2).toFixed(1)} ${(-P2.y * H / 2).toFixed(1)})`); if (markT.textContent !== d) markT.textContent = d; }
        const r = RAD + 34; tag.setAttribute('x', (r * Math.sin(ang)).toFixed(1)); tag.setAttribute('y', (-r * Math.cos(ang)).toFixed(1));
        tag.style.display = inView ? 'none' : ''; tag.style.opacity = 0.9; if (tag.textContent !== d) tag.textContent = d;
      }
    });
    mark.style.display = markOn ? '' : 'none';
  }
  triton.onFrame(dt => update(dt));
  triton.hop = { fountains, state: S, start: k => { S.inside = fountains.find(f => f.key === k) ?? fountains[0]; start(); }, cancel, hop: k => hop(fountains.find(f => f.key === k)), board: openBoard, close: closeBoard, mesh };
}
