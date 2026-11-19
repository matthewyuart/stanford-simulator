// Campus chat: one conversation for everyone online, in the bottom-left corner. Loaded by net.js once the room answers.
//   - Closed, the corner shows the last few lines for a few seconds as they arrive, and a small "Campus chat" pill with
//     an unread count. Enter (rebindable in Settings > Controls) or a click / tap on the pill opens it.
//   - Open: the recent lines (the room hands over the last 30 on joining), a line to type in, Enter sends, Esc or an
//     empty Enter closes. Reading is for everyone; writing needs a Stanford sign-in (ui.js account), checked again by
//     the room. The server stars out swearing and refuses slurs (worker/index.js mask / foul).
// Everything is DOM built with textContent: no remote string is ever parsed as markup.
// Console: triton.campusChat { open(), close(), lines }.

const MAX_LINES = 80, PEEK_MS = 9000, G_MAX = 160;
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

const CSS = `
.gc { position: fixed; left: calc(18px + var(--sl)); bottom: calc(18px + var(--sb)); z-index: 5; width: min(340px, calc(100vw - 36px - var(--sl) - var(--sr)));
  color: var(--ink); font-size: 13px; line-height: 1.35; pointer-events: none; display: flex; flex-direction: column; gap: 6px; }
body:not(.in-game) .gc { visibility: hidden; }
.gc-log { display: flex; flex-direction: column; gap: 3px; max-height: min(34vh, 300px); overflow-y: auto; overscroll-behavior: contain; scrollbar-width: none; padding: 2px 0; }
.gc-log::-webkit-scrollbar { display: none; }
.gc-line { overflow-wrap: anywhere; text-shadow: 0 1px 3px rgb(6 8 20 / .85); transition: opacity .6s; }
.gc-line b { font-weight: 300; opacity: .62; margin-right: 6px; }
.gc-line.me b { opacity: .9; }
.gc-line.sys { font-style: italic; opacity: .7; }
.gc:not(.open) .gc-line { display: none; }
.gc:not(.open) .gc-line.peek { display: block; }
.gc:not(.open) .gc-line.peek.fade { opacity: 0; }
.gc.open { pointer-events: auto; padding: 12px 14px; background: var(--glass); backdrop-filter: var(--blur); -webkit-backdrop-filter: var(--blur); border: 1px solid var(--line); border-radius: 14px; }
.gc.open .gc-line { text-shadow: none; }
.gc-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.gc-pill { pointer-events: auto; appearance: none; font: inherit; color: var(--ink); cursor: pointer; display: inline-flex; align-items: center; gap: 8px;
  padding: 6px 12px; min-height: 32px; border-radius: 999px; background: var(--glass); backdrop-filter: var(--blur); -webkit-backdrop-filter: var(--blur); border: 1px solid var(--line);
  font-size: 11px; letter-spacing: .2em; text-transform: uppercase; opacity: .8; transition: opacity .2s, background .2s; }
.gc-pill:hover { opacity: 1; background: rgb(246 238 242 / .1); }
.gc-pill kbd { font: inherit; font-size: 10px; letter-spacing: .04em; padding: 1px 6px; border: 1px solid rgb(246 238 242 / .4); border-radius: 5px; text-transform: none; }
.gc-pill i { font-style: normal; font-variant-numeric: tabular-nums; letter-spacing: 0; padding: 0 6px; border-radius: 999px; background: rgb(246 238 242 / .2); }
.gc-pill i:empty { display: none; }
body.playing .gc-pill { opacity: .55; }
.gc.open .gc-pill { background: none; border-color: transparent; backdrop-filter: none; -webkit-backdrop-filter: none; padding: 0; min-height: 0; opacity: .62; }
.gc-x { appearance: none; font: inherit; color: var(--ink); background: none; border: 0; cursor: pointer; opacity: .62; font-size: 11px; letter-spacing: .14em; text-transform: uppercase; padding: 4px 0; }
.gc-x:hover { opacity: 1; }
.gc:not(.open) .gc-x, .gc:not(.open) .gc-in, .gc:not(.open) .gc-help { display: none; }
.gc-in { width: 100%; min-height: 38px; padding: 0 12px; font: inherit; font-size: 14px; color: var(--ink); background: rgb(246 238 242 / .06); border: 1px solid var(--line); border-radius: 10px; outline: none; }
.gc-in::placeholder { color: var(--ink); opacity: .45; }
.gc-in:focus { border-color: rgb(246 238 242 / .45); background: rgb(246 238 242 / .1); }
button.gc-in { cursor: pointer; text-align: left; }
.gc-help { font-size: 11px; opacity: .55; letter-spacing: .02em; }
@media (pointer: coarse) {
  .gc { left: auto; right: calc(12px + var(--sr)); bottom: auto; top: calc(66px + var(--st)); width: min(300px, calc(100vw - 24px - var(--sl) - var(--sr))); align-items: flex-end; }
  .gc.open { align-items: stretch; }
  .gc-in { font-size: 16px; }
  .gc-pill kbd { display: none; }
}
`;

export function campusChat(stanford, triton) {
  const net = triton.net, set = triton.settings;
  document.head.append(el('style', '', CSS));
  const box = el('div', 'gc'), head = el('div', 'gc-head'), pill = el('button', 'gc-pill'), x = el('button', 'gc-x', 'close');
  const log = el('div', 'gc-log'), help = el('div', 'gc-help');
  const pillName = el('span', '', 'Campus chat'), key = el('kbd'), unread = el('i');
  pill.type = x.type = 'button'; pill.append(pillName, key, unread); head.append(pill, x);
  const input = el('input', 'gc-in'); input.type = 'text'; input.maxLength = G_MAX; input.placeholder = 'Say something to all of campus'; input.autocomplete = 'off'; input.spellcheck = false; input.enterKeyHint = 'send';
  input.setAttribute('aria-label', 'Campus chat message');
  const signIn = el('button', 'gc-in', 'Sign in with a Stanford email to chat'); signIn.type = 'button';
  box.append(log, head, input, signIn, help); document.body.append(box);
  for (const ev of ['mousedown', 'pointerdown', 'touchstart', 'click', 'wheel']) box.addEventListener(ev, e => e.stopPropagation(), { passive: true });

  let open = false, unseen = 0, seen = new Set();
  const label = a => set.label?.(a) ?? '';
  const refresh = () => {
    key.textContent = label('globalchat');
    unread.textContent = unseen ? String(Math.min(unseen, 99)) : '';
    const can = net.stanford;
    input.style.display = open && can ? '' : 'none'; signIn.style.display = open && !can ? '' : 'none';
    help.textContent = `${label('chat')} talk nearby · ${label('note')} leave a note here · ${label('tag')} challenge someone to tag`;
  };

  function line(m, peek) {
    const sys = !m.name;
    const e = el('div', 'gc-line' + (sys ? ' sys' : ''));
    if (!sys) { e.append(el('b', '', String(m.name).slice(0, 24))); if (m.id === net.id && m.room === net.room) e.classList.add('me'); }
    e.append(document.createTextNode(String(m.text ?? '').slice(0, G_MAX)));
    const stick = log.scrollHeight - log.scrollTop - log.clientHeight < 24;
    log.append(e); while (log.children.length > MAX_LINES) log.firstChild.remove();
    if (stick || !open) log.scrollTop = log.scrollHeight;
    if (peek && !open) {
      e.classList.add('peek');
      setTimeout(() => e.classList.add('fade'), PEEK_MS);
      setTimeout(() => e.classList.remove('peek', 'fade'), PEEK_MS + 700);
    }
  }
  const sys = (text, peek = true) => line({ text }, peek);
  const keyOf = m => `${m.room}:${m.id}:${m.at}`;
  net.on('welcome', m => { // the room's recent lines; skip the ones already shown before a reconnect
    for (const g of Array.isArray(m.chat) ? m.chat : []) { const k = keyOf(g); if (!seen.has(k)) { seen.add(k); line(g, false); } }
  });
  net.on('g', m => {
    const k = keyOf(m); if (seen.has(k)) return; seen.add(k);
    if (seen.size > 400) seen = new Set([...seen].slice(-200));
    line(m, true);
    if (!open && !(m.id === net.id && m.room === net.room)) { unseen++; refresh(); }
  });
  net.on('err', m => {
    if (m.chat !== 'g') return;
    sys(m.code === 'slow' ? 'Slow down a little' : m.code === 'blocked' ? 'That was not sent' : 'Sign in with a Stanford email to chat');
  });

  function show(v) {
    if (v && triton.title) return;
    open = v; box.classList.toggle('open', v);
    if (v) { unseen = 0; log.scrollTop = log.scrollHeight; }
    refresh();
    if (v && net.stanford) input.focus({ preventScroll: true });
    else if (!v && document.activeElement === input) input.blur();
  }
  function send() {
    const text = input.value.replace(/\s+/g, ' ').trim();
    if (!text) return show(false);
    if (!net.open) return sys('Not connected. Trying again…');
    if (!net.verified) { net.reconnect(); sys('Connecting your sign-in, try again in a moment'); return; } // signed in after joining
    net.send({ t: 'g', text: text.slice(0, G_MAX) }); input.value = '';
  }
  input.addEventListener('keydown', e => {
    e.stopPropagation(); // typing is not playing
    if (e.isComposing) return;
    if (e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); send(); }
    else if (e.code === 'Escape') { e.preventDefault(); input.value = ''; show(false); }
  });
  input.addEventListener('keyup', e => e.stopPropagation());
  input.addEventListener('blur', () => { if (open && !input.value.trim()) setTimeout(() => { if (document.activeElement !== input && !box.matches(':hover')) show(false); }, 120); });
  pill.addEventListener('click', () => show(!open));
  x.addEventListener('click', () => show(false));
  signIn.addEventListener('click', () => { show(false); document.exitPointerLock?.(); triton.account?.open?.(); });

  addEventListener('keydown', e => { // capture phase, like net.js: the game never sees the key
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || triton.title || set.capturing || set.isOpen) return;
    if (e.target?.matches?.('input, textarea, select, [contenteditable]')) return;
    if (e.code !== (set.code?.('globalchat') ?? 'Enter') && !(e.code === 'NumpadEnter' && set.code?.('globalchat') === 'Enter')) return;
    if (!document.body.classList.contains('in-game')) return;
    e.preventDefault(); e.stopPropagation();
    show(!open || !net.stanford ? true : open);
    if (open && net.stanford) input.focus({ preventScroll: true });
  }, true);
  net.on('close', () => refresh());
  refresh();
  setInterval(refresh, 2000); // a sign-in in the account panel changes what the box offers
  triton.campusChat = { open: () => show(true), close: () => show(false), get lines() { return [...log.children].map(e => e.textContent); } };
}
