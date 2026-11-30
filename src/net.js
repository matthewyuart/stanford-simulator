// Online: the other players, chat bubbles and notes pinned to places. Connects to the Cloudflare room (worker/index.js
// has the wire format and the HTTP API), sends this player's position and draws the others: each a student from
// player.js in their own look, walked by their speed, with a name tag. Off unless the page was built for the web
// (tools/build.mjs adds <meta name="mp">) and the worker answers, so the plain dev server stays single-player without a
// single failed request. To try it locally: npm run mp, then http://localhost:8787.
//
// Console / other modules: triton.net  { status, count, verified, room, others, notes, setLook(look), setName(name),
//   chat(), note(), reconnect() }. Chat needs a sign-in (X or a Stanford email; the room says which in welcome.can),
//   notes a Stanford one (triton.account, ui.js).
// Everything drawn here is DOM built with textContent: no remote string is ever parsed as markup.
import { remoteStudent } from './player.js';

const SEND_MS = 100, SEND_MID_MS = 200, SEND_FAR_MS = 1000, NEAR_M = 90, MID_M = 300, DELAY_MS = 160, // positions go out 10 times a second with someone close, 5 with someone in view range, once a second otherwise (incoming messages are what the room bills)
   SHOWN_DEFAULT = matchMedia('(pointer: coarse)').matches ? 12 : 24, POSE_FULL_M = 70, CROWD = 60, SHOW_RANGE = 260, // students drawn at once (the nearest); past POSE_FULL_M they are posed every other frame; with more than CROWD in the room everyone sends a little less often
   MODE = { air: 1, launch: 1, swing: 2, zip: 2, glide: 3, wall: 4, hang: 5, climb: 5 }, // how they are moving, in bits 1-3 of a position's flags (player.js remoteStudent poses from it)
   RECONNECT_MAX = 30000;
const SHARDS = ['campus', 'campus-2', 'campus-3', 'campus-4', 'campus-5', 'campus-6', 'campus-7', 'campus-8'];
const DEFAULT_LOOK = 'mh2a1f199a1a1f', LOOK = /^[mf][ht][0-9a-f]{12}$/;
const SAY_MAX = 120, NOTE_MAX = 140, BUBBLE_MS = 6000, HINT_MS = 3000, FADE_MS = 400;
const NOTE_RANGE = 60, NOTE_NEAR = 14, NOTES_SHOWN = 10, NOTES_POLL_MS = 60000, NOTES_POLL_PUSHED_MS = 300000;
const FALLBACK_PLACE = 'The Farm'; // areas.js: the name of anywhere without a name
const YAW = 65535 / (2 * Math.PI);
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
const idSet = k => { try { return new Set(JSON.parse(store.get(k) ?? '[]').filter(s => typeof s === 'string')); } catch { return new Set(); } };
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

// One font (inherited), one colour (--ink; opacity for quieter text), panels are blur + darken.
const GLASS = 'background: rgba(6,8,20,.42); backdrop-filter: blur(20px) saturate(1.15); -webkit-backdrop-filter: blur(20px) saturate(1.15); border: 1px solid rgba(246,238,242,.16);';
const CSS = `
.mp-hud { position: fixed; inset: 0; z-index: 5; pointer-events: none; overflow: hidden; color: var(--ink); font-size: 13px; line-height: 1.35; }
.mp-hud > * { position: absolute; left: 0; top: 0; will-change: transform; }
.mp-tag { font-size: 11px; letter-spacing: .08em; white-space: nowrap; text-shadow: 0 1px 3px rgba(14,18,70,.8); opacity: .72; }
.mp-tag.v { opacity: 1; }
.mp-bubble { box-sizing: border-box; max-width: min(260px, calc(100vw - 32px - var(--sl, 0px) - var(--sr, 0px))); padding: 7px 12px 8px; ${GLASS}
  border-radius: 16px 16px 16px 4px; overflow-wrap: anywhere; opacity: 1; transition: opacity ${FADE_MS}ms; }
.mp-bubble.out { opacity: 0; }
.mp-bubble.typing { pointer-events: auto; }
.mp-bubble input { display: block; width: min(234px, calc(100vw - 60px - var(--sl, 0px) - var(--sr, 0px))); margin: 0; padding: 0; border: 0; outline: 0; border-radius: 0;
  background: none; font: inherit; color: inherit; caret-color: currentColor; -webkit-appearance: none; appearance: none; }
.mp-bubble input::placeholder { color: inherit; opacity: .55; }
@media (pointer: coarse) { .mp-bubble input { font-size: 16px; } }
.mp-pin { display: block; box-sizing: border-box; width: 16px; height: 16px; ${GLASS} border-radius: 8px 8px 8px 2px; position: relative; }
.mp-pin::after { content: ''; position: absolute; left: 4px; right: 4px; top: 6px; height: 2px; border-radius: 1px; background: var(--ink); opacity: .85; }
.mp-note .mp-bubble, .mp-note.near .mp-pin { display: none; }
.mp-note.near .mp-bubble { display: block; }
.mp-by { font-size: 11px; opacity: .62; margin-top: 2px; }
.mp-act { pointer-events: auto; display: block; min-width: 44px; min-height: 44px; margin: 0 -12px -8px; padding: 0 12px; border: 0; background: none; font: inherit; font-size: 11px;
  letter-spacing: .08em; color: inherit; opacity: .62; cursor: pointer; text-align: left; text-decoration: underline; text-underline-offset: 3px; touch-action: manipulation; }
.mp-act:hover, .mp-act:focus-visible { opacity: 1; outline: 0; }
body.playing .mp-act { display: none; }
`;

export async function multiplayer(stanford, triton) {
  if (!document.querySelector('meta[name=mp]')) return;
  const up = await fetch('/api/mp/status').then(r => r.ok && r.json()).catch(() => null);
  if (!up?.ok) return;
  document.head.append(el('style', '', CSS));
  const layer = el('div', 'mp-hud'); document.body.append(layer);
  const inset = { l: 0, t: 0, r: 0, b: 0 }, probe = el('div');
  probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding:var(--st,0px) var(--sr,0px) var(--sb,0px) var(--sl,0px)';
  document.body.append(probe);
  const readInsets = () => { const c = getComputedStyle(probe); inset.l = parseFloat(c.paddingLeft) || 0; inset.t = parseFloat(c.paddingTop) || 0; inset.r = parseFloat(c.paddingRight) || 0; inset.b = parseFloat(c.paddingBottom) || 0; };
  readInsets(); addEventListener('resize', readInsets);

  const others = new Map(); // id -> { id, name, look, v, samples: [{ at, x, y, z, yaw, flags }], rig, tag, x, y, z, yaw, speed, say, sayAt, bubble }
  const pool = []; // student meshes are built once and reused
  let enabled = store.get('triton.mp') !== '0', name = store.get('triton.name') ?? '';
  let look = LOOK.test(store.get('triton.look') ?? '') ? store.get('triton.look') : DEFAULT_LOOK;
  let ws = null, myId = 0, myV = false, myCan = false, shard = 0, room = '', retry = 1000, retryTimer = 0, pingTimer = 0, status = 'Connecting…', again = false;
  const set = triton.settings;
  const handlers = new Map(); // message type -> [fn]: chat.js (campus chat) and tag.js listen here
  const emit = (t, m) => { for (const f of handlers.get(t) ?? []) { try { f(m); } catch (e) { console.warn(e); } } };

  const tell = s => { status = s; set.refresh(); };
  const countLine = () => others.size ? `${others.size + 1} people on campus` : 'Just you on campus right now';
  const hide = o => { if (o.rig) { o.rig.mesh.visible = false; pool.push(o.rig); o.rig = null; } if (o.tag) o.tag.style.display = 'none'; };
  const forget = o => { hide(o); o.tag?.remove(); o.bubble?.remove(); others.delete(o.id); };
  const clear = () => { for (const o of [...others.values()]) forget(o); };
  const add = p => {
    if (p.id === myId || others.has(p.id)) return;
    others.set(p.id, { id: p.id, name: String(p.name ?? ''), look: LOOK.test(p.look) ? p.look : DEFAULT_LOOK, v: !!p.v, samples: [], rig: null, tag: null, x: 0, y: 0, z: 0, yaw: 0, speed: 0, dist: 1e9, say: '', sayAt: 0, bubble: null });
  };

  // ---- connection: start in "campus"; a full room sends us to the next shard
  function connect() {
    clearTimeout(retryTimer);
    if (!enabled || ws) return;
    const url = `${location.origin.replace(/^http/, 'ws')}/api/mp/ws?room=${SHARDS[shard]}&name=${encodeURIComponent(name)}&look=${look}`;
    const sock = ws = new WebSocket(url); sock.binaryType = 'arraybuffer';
    sock.onopen = () => { retry = 1000; clearInterval(pingTimer); pingTimer = setInterval(() => ws?.readyState === 1 && ws.send('ping'), 30000); };
    sock.onmessage = e => { if (sock === ws) typeof e.data === 'string' ? onText(e.data) : onSnapshot(e.data); };
    sock.onclose = () => closed(sock, false);
  }
  function closed(sock, hop) { // hop: this room would not take us
    if (sock !== ws) return;
    sock.onclose = sock.onmessage = null; try { sock.close(); } catch {}
    ws = null; myId = 0; myV = false; myCan = false; clearInterval(pingTimer); clear(); emit('close', {});
    if (!enabled) return tell('Offline');
    if (again) { again = false; return connect(); }
    if (hop && ++shard < SHARDS.length) { retryTimer = setTimeout(connect, 200); return; }
    if (hop) shard = 0;
    tell(hop ? 'Campus is full, trying again soon' : 'Reconnecting…');
    retryTimer = setTimeout(connect, hop ? RECONNECT_MAX : retry); retry = Math.min(RECONNECT_MAX, retry * 2);
  }
  function reconnect() { // a new sign-in (or sign-out) only reaches the room on a fresh connection
    retry = 1000;
    if (ws) { again = true; const sock = ws; try { sock.close(); } catch {} setTimeout(() => closed(sock, false), 1500); } else connect();
  }
  function onText(raw) {
    if (raw === 'pong') return;
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'full') return closed(ws, true);
    if (m.t === 'err' && m.chat) return emit('err', m);
    if (m.t === 'err') {
      if (m.code === 'ip') return closed(ws, true); // too many from this network in that room: try the next
      if (m.code === 'signin' || m.code === 'stanford') hint('Sign in with X to chat');
      else if (m.code === 'blocked') hint('That was not sent');
      return;
    }
    if (m.t === 'welcome') {
      myId = m.id; myV = !!m.v; myCan = !!m.can; room = m.room || SHARDS[shard];
      for (const p of m.players ?? []) add(p);
      lastSent = 0; force = true; sentHere = false;
      if (performance.now() - notesAt > 20000) notesAt = 0; // pushes were missed while away
      emit('welcome', m);
    }
    else if (m.t === 'join') { add(m); if (!sentHere) force = true; } // the room already knows where we are otherwise
    else if (m.t === 'leave') { const o = others.get(m.id); if (o) forget(o); emit('leave', m); }
    else if (m.t === 'name') { const o = others.get(m.id); if (o) { o.name = String(m.name ?? ''); if (o.tag) o.tag.textContent = o.name; } return; }
    else if (m.t === 'look') { const o = others.get(m.id); if (o && LOOK.test(m.look)) { o.look = m.look; o.rig?.setLook?.(o.look); } return; }
    else if (m.t === 'say') { const o = others.get(m.id); if (o) heard(o, String(m.text ?? '').slice(0, SAY_MAX)); return; }
    else if (m.t === 'note') { if (validNote(m.note)) { notes = notes.filter(n => n.id !== m.note.id); notes.push(m.note); rankAt = 0; } return; }
    else if (m.t === 'unnote') { dropNote(m.id); return; }
    else return emit(m.t, m);
    tell(countLine());
  }
  function onSnapshot(buf) {
    const d = new DataView(buf), n = d.getUint16(2, true), at = performance.now();
    if (buf.byteLength < 4 + n * 17) return;
    for (let i = 0; i < n; i++) {
      const b = 4 + i * 17, o = others.get(d.getUint16(b, true)); if (!o) continue;
      const flags = d.getUint8(b + 4);
      if (flags & 0x80) { o.samples.length = 0; hide(o); continue; } // walked out of our range
      const last = o.samples[o.samples.length - 1]; // how often this player's positions arrive (they send less often when far from everyone): sets how far behind we draw them
      if (last && at - last.at < 1500) o.iv = (o.iv ?? SEND_MS) + (Math.min(SEND_FAR_MS, Math.max(SEND_MS, at - last.at)) - (o.iv ?? SEND_MS)) * 0.3;
      const s = { at, yaw: d.getUint16(b + 2, true) / YAW, flags, x: d.getFloat32(b + 5, true), y: d.getFloat32(b + 9, true), z: d.getFloat32(b + 13, true), vx: 0, vy: 0, vz: 0 };
      if (last && at - last.at < 600 && at > last.at) { const k = 1000 / (at - last.at); s.vx = (s.x - last.x) * k; s.vy = (s.y - last.y) * k; s.vz = (s.z - last.z) * k; } // m/s into this sample: the curve between samples bends through it
      o.samples.push(s);
      if (o.samples.length > 8) o.samples.shift();
    }
  }

  // ---- sending: only in the world (not on the title screen), only with someone to see it, only when something changed
  const out = new DataView(new ArrayBuffer(16)); out.setUint8(0, 1);
  let lastSent = 0, force = false, sentHere = false, lx = 1e9, ly = 0, lz = 0, lyaw = 0, nearest = 0; // nearest: metres to the closest player we have a position for (0 until known)
  function send(now) {
    const every = force ? SEND_MS : nearest < NEAR_M ? (others.size > CROWD ? SEND_MS * 1.5 : SEND_MS) : nearest < MID_M ? SEND_MID_MS : SEND_FAR_MS; // (a room takes about 1,000 messages a second)
    if (ws?.readyState !== 1 || !myId || triton.title || (!others.size && !force) || now - lastSent < every) return;
    const p = stanford.pos, pl = triton.player; if (!p || !pl) return;
    const yaw = pl.facing ?? 0;
    if (!force && Math.abs(p.x - lx) + Math.abs(p.y - ly) + Math.abs(p.z - lz) < 0.02 && Math.abs(yaw - lyaw) < 0.02) return;
    out.setUint8(1, (pl.riding ? 1 : 0) | (pl.riding ? 0 : (MODE[pl.mv?.mode] ?? 0) << 1)); out.setUint16(2, Math.round(((yaw % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) * YAW) & 65535, true);
    out.setFloat32(4, p.x, true); out.setFloat32(8, p.y, true); out.setFloat32(12, p.z, true);
    ws.send(out.buffer); lastSent = now; force = false; sentHere = true; lx = p.x; ly = p.y; lz = p.z; lyaw = yaw;
  }

  // ---- screen placement
  const proj = new (triton.camera.position.constructor)(), scr = { x: 0, y: 0 };
  function project(x, y, z) { // -> on screen? (scr holds the pixel)
    proj.set(x, y, z).project(triton.camera);
    if (!(proj.z < 1 && Math.abs(proj.x) < 1.1 && Math.abs(proj.y) < 1.1)) return false;
    scr.x = (proj.x + 1) / 2 * innerWidth; scr.y = (1 - proj.y) / 2 * innerHeight; return true;
  }
  function pin(e, dx, dy) { // the bubble's squared bottom-left corner next to scr, the whole bubble kept on screen (and above a phone's keyboard)
    if (e._dirty) { e._w = e.offsetWidth; e._h = e.offsetHeight; e._dirty = false; }
    const vv = window.visualViewport, bottom = vv ? vv.offsetTop + vv.height : innerHeight;
    const x = Math.max(inset.l + 8, Math.min(innerWidth - inset.r - 8 - e._w, scr.x + dx)), y = Math.max(inset.t + 8, Math.min(bottom - inset.b - 8 - e._h, scr.y - dy - e._h));
    e.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }
  const api = (method, path, body) => fetch(path, { method, credentials: 'same-origin', headers: method === 'GET' ? {} : { 'content-type': 'application/json' }, body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined })
    .then(r => r.json()).catch(() => ({ error: 'network' }));

  // ---- your own bubble: the chat / note input, what you just said, or a short hint
  const mine = el('div', 'mp-bubble out'), input = el('input'), said = el('span');
  input.type = 'text'; input.autocomplete = 'off'; input.spellcheck = false; input.enterKeyHint = 'send'; input.setAttribute('autocapitalize', 'sentences');
  mine.append(input, said); mine.style.display = 'none'; layer.append(mine);
  let mode = null, mineUntil = 0; // mode: 'chat' | 'note' while the input is open
  function showMine(text, ms) {
    input.style.display = 'none'; said.style.display = ''; said.textContent = text;
    mine.classList.remove('typing', 'out'); mine.style.display = ''; mine._dirty = true; mineUntil = performance.now() + ms;
  }
  const hideMine = () => { mineUntil = Math.min(mineUntil, performance.now()); };
  function hint(text, ms = HINT_MS) { if (!mode) showMine(text, ms); }
  function openInput(kind, placeholder, max) {
    mode = kind; input.value = ''; input.maxLength = max; input.placeholder = placeholder; input.setAttribute('aria-label', placeholder);
    input.style.display = ''; said.style.display = 'none';
    mine.classList.add('typing'); mine.classList.remove('out'); mine.style.display = ''; mine._dirty = true; mineUntil = Infinity;
    input.focus({ preventScroll: true });
  }
  function closeInput() { mode = null; mine.classList.remove('typing'); if (document.activeElement === input) input.blur(); }
  function commit() {
    const kind = mode, text = input.value.replace(/\s+/g, ' ').trim(); if (!kind) return;
    if (!text) return cancel();
    closeInput();
    if (kind === 'chat') { sayFinal(text); showMine(text, BUBBLE_MS); } else postNote(text);
  }
  function cancel() { const kind = mode; if (!kind) return; closeInput(); hideMine(); if (kind === 'chat' && lastSaid) sayFinal(''); }
  input.addEventListener('keydown', e => {
    e.stopPropagation(); // typing is not playing
    if (e.isComposing) return;
    if (e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); commit(); }
    else if (e.code === 'Escape') { e.preventDefault(); cancel(); }
  });
  input.addEventListener('input', () => { if (mode === 'chat') sayLive(input.value.replace(/\s+/g, ' ').trim().slice(0, SAY_MAX)); });
  input.addEventListener('blur', () => { if (mode) input.value.trim() ? commit() : cancel(); });
  for (const ev of ['mousedown', 'pointerdown', 'touchstart', 'click']) mine.addEventListener(ev, e => e.stopPropagation());
  document.addEventListener('pointerlockchange', () => { if (mode && !document.pointerLockElement) cancel(); }); // Esc while the pointer was captured

  // ---- chat. The room allows 4 says a second and 30 a minute: live typing spends at most 24 of those, slowing down
  // after the first 10, so the Enter that commits always gets through.
  const sayTimes = []; let sayTimer = 0, sayNext = null, sayMust = false, lastSay = 0, lastSaid = '';
  function sayFlush() {
    sayTimer = 0;
    const now = performance.now(), text = sayNext, must = sayMust; sayNext = null; sayMust = false;
    while (sayTimes.length && now - sayTimes[0] > 61000) sayTimes.shift();
    if (text === null || text === lastSaid || ws?.readyState !== 1 || (!must && sayTimes.length >= 24)) return;
    ws.send(JSON.stringify({ t: 'say', text })); sayTimes.push(now); lastSay = now; lastSaid = text;
  }
  function sayQueue(text, must) {
    sayNext = text; sayMust ||= must;
    const gap = must || sayTimes.length < 10 ? 270 : 1100;
    clearTimeout(sayTimer); sayTimer = setTimeout(sayFlush, Math.max(0, lastSay + gap - performance.now()));
  }
  const sayLive = text => sayQueue(text, false), sayFinal = text => sayQueue(text, true);
  function heard(o, text) {
    o.say = text; o.sayAt = performance.now();
    if (!text) { if (o.bubble) o.bubble.classList.add('out'); return; }
    if (!o.bubble) { o.bubble = el('div', 'mp-bubble'); layer.append(o.bubble); }
    o.bubble.textContent = text; o.bubble.classList.remove('out'); o.bubble.style.display = ''; o.bubble._dirty = true;
  }
  const isStanford = () => myCan; // may chat: signed in with X or a Stanford email (the room decides, worker OPEN_CHAT)
  const CHAT_OFF = true; // the kill switch (worker CHAT_OFF too)
  function chat() {
    if (triton.title || CHAT_OFF) return;
    if (mode === 'chat') return input.focus({ preventScroll: true });
    if (mode) cancel();
    if (!isStanford()) { hint('Sign in with X to chat'); triton.account?.open?.(); return; }
    if (!enabled) return hint('Turn on "Show other players" in Settings to chat');
    if (ws?.readyState !== 1) return hint('Connecting…');
    lastSaid = '';
    openInput('chat', 'Say something', SAY_MAX);
  }

  // ---- notes pinned to places. The list comes over HTTP (cached at the edge); the room pushes additions and removals,
  // so the poll is only a slow safety net (faster when the socket is down).
  let notes = [], notesAt = 0, notesBusy = false, rankAt = 0;
  const myNotes = idSet('triton.notes.mine'), reported = idSet('triton.notes.reported');
  const markers = new Map(); // note id -> { n, e, card, near, dist }
  const validNote = n => n && typeof n.id === 'string' && typeof n.text === 'string' && Number.isFinite(n.x) && Number.isFinite(n.y) && Number.isFinite(n.z);
  const remember = (key, s, id) => { s.add(id); store.set(key, JSON.stringify([...s].slice(-60))); };
  function dropNote(id) { notes = notes.filter(n => n.id !== id); const m = markers.get(id); if (m) { m.e.remove(); markers.delete(id); } }
  async function loadNotes() {
    if (notesBusy) return; notesBusy = true; notesAt = performance.now();
    const r = await api('GET', '/api/notes'); notesBusy = false;
    if (Array.isArray(r.notes)) { notes = r.notes.filter(validNote); rankAt = 0; }
  }
  const NOTE_ERRORS = { stanford: 'Sign in with a Stanford email to leave notes', 'sign in': 'Sign in with a Stanford email to leave notes', near: 'There is already a note right here', rate: 'One note every 30 seconds',
    quota: 'You have 20 notes out. Remove one first', blocked: 'That was not pinned', 'slow down': 'Slow down a little', network: 'Could not reach the server' };
  const placeHere = () => { // the named place you stand in, else the wider region, else the Farm: notes go anywhere
    const h = stanford.area?.here?.() ?? {}, n = [h.name, h.important, h.region].find(v => v && v !== FALLBACK_PLACE);
    return String(n ?? FALLBACK_PLACE).slice(0, 48);
  };
  function note() {
    if (triton.title) return;
    if (mode === 'note') return input.focus({ preventScroll: true });
    if (mode) cancel();
    if (!triton.account) return hint('Notes are locked for now'); // no sign-in, no notes (the worker refuses them too)
    const place = placeHere();
    openInput('note', `Leave a note at ${place}`, NOTE_MAX);
  }
  async function postNote(text) {
    const place = placeHere(), p = stanford.pos;
    if (!p) return;
    showMine(text, 10000);
    const r = await api('POST', '/api/notes', { text: text.slice(0, NOTE_MAX), x: p.x, y: p.y, z: p.z, place, name: name || 'Student' });
    if (!validNote(r.note)) return showMine(NOTE_ERRORS[r.error] ?? 'Could not leave the note', HINT_MS);
    remember('triton.notes.mine', myNotes, r.note.id);
    notes = notes.filter(n => n.id !== r.note.id); notes.push(r.note); rankAt = 0;
    showMine(`Pinned to ${place}`, 2200);
  }
  function marker(n) {
    const e = el('div', 'mp-note'), card = el('div', 'mp-bubble'), own = myNotes.has(n.id), act = el('button', 'mp-act', own ? 'remove' : 'report');
    card.append(el('div', '', n.text), el('div', 'mp-by', [n.name, n.place].filter(Boolean).join(' · ')), act);
    act.type = 'button'; act.setAttribute('aria-label', own ? 'Remove your note' : 'Report this note');
    for (const ev of ['mousedown', 'pointerdown', 'touchstart']) act.addEventListener(ev, ev2 => ev2.stopPropagation());
    act.addEventListener('click', ev => {
      ev.stopPropagation(); act.blur();
      if (own) api('DELETE', `/api/notes/${n.id}`);
      else {
        if (!triton.account?.user && !myV) { hint('Sign in to report a note'); triton.account?.open?.(); return; }
        remember('triton.notes.reported', reported, n.id); api('POST', `/api/notes/${n.id}/report`);
      }
      dropNote(n.id);
    });
    e.append(el('i', 'mp-pin'), card); layer.append(e);
    return { n, e, card, near: false, dist: 0 };
  }
  function rankNotes(me) { // which notes get a marker: the nearest few
    const close = [];
    for (const n of notes) { if (reported.has(n.id)) continue; const d = Math.hypot(n.x - me.x, n.z - me.z); if (d < NOTE_RANGE) close.push([d, n]); }
    close.sort((p, q) => p[0] - q[0]); close.length = Math.min(close.length, NOTES_SHOWN);
    const keep = new Set(close.map(c => c[1].id));
    for (const [id, m] of markers) if (!keep.has(id) || m.n !== close.find(c => c[1].id === id)[1]) { m.e.remove(); markers.delete(id); }
    for (const [, n] of close) if (!markers.has(n.id)) markers.set(n.id, marker(n));
  }

  // ---- each frame: the others a little behind real time, between the two samples around it; then bubbles and notes
  const angle = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k; let frameN = 0; let maxShown = SHOWN_DEFAULT;
  triton.onFrame((dt, t) => {
    const now = performance.now(); send(now); frameN++;
    const me = stanford.pos; if (!me) return;
    if (others.size) {
      const ranked = []; let closest = Infinity;
      for (const o of others.values()) {
        const S = o.samples, when = now - Math.max(DELAY_MS, (o.iv ?? SEND_MS) * 1.3);
        if (!S.length) { if (o.bubble) o.bubble.style.display = 'none'; continue; }
        while (S.length > 2 && S[1].at <= when) S.shift();
        const a = S[0], b = S[1] ?? a, k = b === a ? 1 : Math.min(1, Math.max(0, (when - a.at) / (b.at - a.at)));
        let nx, ny, nz;
        const T = (b.at - a.at) / 1000;
        if (b !== a && T < 0.6) { // a cubic through both samples and their velocities: a swing's arc stays an arc at 5-10 samples a second
          const k2 = k * k, k3 = k2 * k, h1 = 2 * k3 - 3 * k2 + 1, h2 = (k3 - 2 * k2 + k) * T, h3 = 3 * k2 - 2 * k3, h4 = (k3 - k2) * T;
          nx = h1 * a.x + h2 * a.vx + h3 * b.x + h4 * b.vx; ny = h1 * a.y + h2 * a.vy + h3 * b.y + h4 * b.vy; nz = h1 * a.z + h2 * a.vz + h3 * b.z + h4 * b.vz;
        } else { nx = a.x + (b.x - a.x) * k; ny = a.y + (b.y - a.y) * k; nz = a.z + (b.z - a.z) * k; }
        const sp = dt > 0 ? Math.hypot(nx - o.x, nz - o.z) / dt : 0;
        o.vy = (o.vy ?? 0) + ((dt > 0 ? Math.max(-40, Math.min(40, (ny - o.y) / dt)) : 0) - (o.vy ?? 0)) * Math.min(1, dt * 10);
        o.mode = ((k < 0.5 ? a : b).flags >> 1) & 7;
        o.speed += (Math.min(sp, 30) - o.speed) * Math.min(1, dt * 6);
        o.x = nx; o.y = ny; o.z = nz; o.yaw = angle(a.yaw, b.yaw, k);
        o.dist = Math.hypot(nx - me.x, nz - me.z); if (o.dist < closest) closest = o.dist;
        if (o.dist < SHOW_RANGE) ranked.push(o); else hide(o);
        if (o.bubble) { // what they are saying, above their name
          const age = now - o.sayAt;
          if (age > BUBBLE_MS + FADE_MS || !o.say && age > FADE_MS) { o.bubble.remove(); o.bubble = null; o.say = ''; }
          else {
            if (age > BUBBLE_MS) o.bubble.classList.add('out');
            const on = project(nx, ny + 2.05, nz); o.bubble.style.display = on ? '' : 'none';
            if (on) pin(o.bubble, 6, 20);
          }
        }
      }
      nearest = closest; // (Infinity: nobody within the room's view range has told us where they are)
      ranked.sort((p, q) => p.dist - q.dist);
      for (let i = 0; i < ranked.length; i++) if (i >= maxShown) hide(ranked[i]); else show(ranked[i], dt, t);
    }
    if (triton.title) return;
    if (mine.style.display !== 'none') {
      if (now > mineUntil + FADE_MS) mine.style.display = 'none';
      else {
        mine.classList.toggle('out', now > mineUntil);
        if (!project(me.x, me.y + 1.9, me.z)) { scr.x = innerWidth / 2 - 60; scr.y = innerHeight * 0.55; }
        pin(mine, 12, 4);
      }
    }
    if (!document.hidden && !notesBusy && (!notesAt || now - notesAt > (ws?.readyState === 1 ? NOTES_POLL_PUSHED_MS : NOTES_POLL_MS))) loadNotes();
    if (now - rankAt > 300) { rankAt = now; rankNotes(me); }
    for (const m of markers.values()) {
      const n = m.n, d = Math.hypot(n.x - me.x, n.z - me.z), on = project(n.x, n.y + 1.5, n.z);
      m.e.style.display = on ? '' : 'none'; if (!on) continue;
      const near = !mode && (m.near ? d < NOTE_NEAR + 2 : d < NOTE_NEAR); // folded to pins while you type
      if (near !== m.near) { m.near = near; m.e.classList.toggle('near', near); m.card._dirty = true; }
      if (!near) m.e.style.transform = `translate(${Math.round(scr.x - 8)}px, ${Math.round(scr.y - 16)}px)`;
      else { if (m.card._dirty) { m.e._dirty = true; m.card._dirty = false; } pin(m.e, 0, 0); }
    }
  });
  function show(o, dt, t) {
    if (!o.rig) {
      o.rig = pool.pop() ?? remoteStudent(triton.scene, o.id, o.look);
      o.rig.setLook?.(o.look); o.rig.mesh.visible = true; // a pooled rig still wears the last player's look
    }
    // Posing is the cost of a student: off screen they are only moved; far away they are posed every other frame.
    const seen = project(o.x, o.y + 2.05, o.z), far = o.dist > POSE_FULL_M;
    o.lag = (o.lag ?? 0) + dt;
    if (!seen && o.dist > 12) o.rig.mesh.position.set(o.x, o.y, o.z);
    else if (!far || ((frameN + o.id) & 1)) { o.rig.update(o.lag, t, o.x, o.y, o.z, o.yaw, o.speed, o.mode ?? 0, o.vy ?? 0); o.lag = 0; }
    else o.rig.mesh.position.set(o.x, o.y, o.z);
    if (!o.tag) { o.tag = el('div', 'mp-tag', o.name); layer.append(o.tag); }
    o.tag.classList.toggle('v', o.v);
    const on = o.dist < 90 && seen;
    o.tag.style.display = on ? '' : 'none';
    if (on) o.tag.style.transform = `translate(${scr.x}px, ${scr.y}px) translate(-50%, -100%)`;
  }

  // ---- keys: chat and note (rebindable in Settings > Controls). Capture phase, so the game never sees the key.
  addEventListener('keydown', e => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || triton.title || set.capturing || set.isOpen) return;
    if (e.target?.matches?.('input, textarea, select, [contenteditable]')) return;
    const act = e.code === (set.code?.('chat') ?? 'Slash') ? chat : e.code === (set.code?.('note') ?? 'KeyN') ? note : null;
    if (!act) return;
    e.preventDefault(); e.stopPropagation(); // and "/" doesn't open Firefox's quick find
    act();
  }, true);

  // ---- settings
  set.section('online', 'Online', [
    { type: 'toggle', label: 'Show other players', get: () => enabled, set: on => {
      enabled = on; store.set('triton.mp', on ? '1' : '0');
      if (on) { shard = 0; tell('Connecting…'); connect(); } else { clearTimeout(retryTimer); if (mode === 'chat') cancel(); if (ws) closed(ws, false); else tell('Offline'); }
    } },
    { type: 'note', get: () => status },
  ]);
  triton.net = {
    get others() { return others; }, get id() { return myId; }, get status() { return status; }, get room() { return room; }, get notes() { return notes; },
    get count() { return ws?.readyState === 1 && myId ? others.size + 1 : 0; }, // people in your room, you included; 0 offline
    get verified() { return myV; },
    get maxShown() { return maxShown; }, set maxShown(n) { maxShown = Math.max(0, Math.min(120, n | 0)); }, // students drawn at once (console, tests)
    setName(n) { name = String(n ?? '').trim().slice(0, 24); if (ws?.readyState === 1) ws.send(JSON.stringify({ t: 'name', name })); },
    setLook(l) { if (!LOOK.test(l) || l === look) return; look = l; if (ws?.readyState === 1) ws.send(JSON.stringify({ t: 'look', look })); },
    chat, note, reconnect,
    get name() { return name; }, get open() { return ws?.readyState === 1 && !!myId; },
    send(o) { if (ws?.readyState === 1 && myId) { ws.send(JSON.stringify(o)); return true; } return false; },
    on(t, f) { if (!handlers.has(t)) handlers.set(t, []); handlers.get(t).push(f); },
    get stanford() { return isStanford(); },
  };
  connect();
  if (!CHAT_OFF) import('./chat.js').then(m => m.campusChat(stanford, triton)).catch(e => console.warn('campus chat failed', e));
  import('./tag.js').then(m => m.tagGame(stanford, triton)).catch(e => console.warn('tag failed', e));
}
