// Tag: challenge someone nearby, then chase or run for three minutes. Loaded by net.js once the room answers; the room
// (worker/index.js tagMsg / tagTick) judges every tag from the positions it already has, so a client can't fake one.
//   - Walk up to someone (within 25 m, roughly in front of you): "T  Challenge Ann to tag". T (rebindable in Settings >
//     Controls) or a click / tap sends it. In a game already, the same prompt invites them into yours (up to 8).
//   - Challenged: a card at the top. T accepts, or let it run out.
//   - The game: 5 s countdown, then whoever is "it" tags by touching (2.2 m). The new "it" can't tag straight back for
//     3 s. A marker hangs over whoever you're after, and points from the screen edge when they're off it. Least time
//     spent "it" wins. Everyone plays in the challenger's mode (Fun mode on or off) and gets their own back after.
//   - Hold T to leave a game.
// Console: triton.tag { state, challenge(id), accept(), leave() }.

const ASK_RANGE = 25, HOLD = 1.1, ASK_MS = 20000;
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const fmt = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const fmt1 = ms => (Math.max(0, ms) / 1000).toFixed(1) + ' s';

const CSS = `
.tg-prompt { position: fixed; left: 50%; bottom: calc(15vh + 64px + var(--sb)); z-index: 5; transform: translate(-50%, 8px); opacity: 0; pointer-events: none;
  display: flex; align-items: center; gap: 12px; padding: 10px 20px 10px 12px; border-radius: 999px; cursor: pointer; white-space: nowrap; font-size: 13px; letter-spacing: .06em;
  transition: opacity .25s, transform .3s var(--ease); }
.tg-prompt.on { opacity: 1; transform: translate(-50%, 0); pointer-events: auto; }
.tg kbd { font: inherit; font-size: 11px; min-width: 26px; height: 26px; display: inline-grid; place-items: center; border: 1px solid rgb(246 238 242 / .45); border-radius: 7px; padding: 0 6px; letter-spacing: .04em; }
.tg-ask { position: fixed; left: 50%; top: calc(64px + var(--st)); z-index: 6; width: min(340px, calc(100vw - 32px)); padding: 16px 18px 14px; text-align: center;
  transform: translate(-50%, -8px); opacity: 0; pointer-events: none; transition: opacity .25s, transform .3s var(--ease); }
.tg-ask.on { opacity: 1; transform: translate(-50%, 0); pointer-events: auto; }
.tg-ask b { display: block; font-weight: 300; font-size: 15px; letter-spacing: .04em; }
.tg-ask small { display: block; margin-top: 3px; font-size: 12px; opacity: .62; }
.tg-ask .row { display: flex; justify-content: center; gap: 8px; margin-top: 12px; }
.tg-ask .btn { min-height: 36px; padding: 0 14px; font-size: 11px; letter-spacing: .2em; text-indent: .2em; gap: 8px; grid-auto-flow: column; }
.tg-bar { height: 2px; margin-top: 12px; background: var(--ink); opacity: .5; transform-origin: left; }
.tg-hud { position: fixed; left: 50%; top: calc(64px + var(--st)); z-index: 2; transform: translateX(-50%); text-align: center; pointer-events: none; opacity: 0; transition: opacity .3s;
  text-shadow: 0 1px 10px rgb(6 8 20 / .55); white-space: nowrap; }
.tg-hud.on { opacity: 1; }
.tg-hud b { display: block; font-weight: 300; font-size: clamp(18px, 2.2vw, 26px); letter-spacing: .22em; padding-left: .22em; text-transform: uppercase; }
.tg-hud span { display: block; margin-top: 4px; font-size: 12px; letter-spacing: .1em; opacity: .78; font-variant-numeric: tabular-nums; }
.tg-hud small { display: block; margin-top: 6px; font-size: 10px; letter-spacing: .14em; text-transform: uppercase; opacity: .5; }
.tg-leave { pointer-events: auto; appearance: none; font: inherit; color: var(--ink); background: none; border: 0; cursor: pointer; font-size: 10px; letter-spacing: .14em; text-transform: uppercase;
  opacity: .62; padding: 8px; text-decoration: underline; text-underline-offset: 3px; }
body.playing .tg-leave { display: none; }
.tg-hold { height: 2px; width: 120px; margin: 6px auto 0; background: var(--ink); transform-origin: left; transform: scaleX(0); opacity: .7; }
.tg-flash { position: fixed; left: 0; right: 0; top: 30vh; z-index: 2; text-align: center; pointer-events: none; opacity: 0; color: var(--ink); text-shadow: 0 1px 12px rgb(6 8 20 / .5); }
.tg-flash.show { animation: tg-flash 1.8s ease-out both; }
.tg-flash b { display: block; font-weight: 300; font-size: clamp(22px, 3vw, 40px); letter-spacing: .2em; padding-left: .2em; text-transform: uppercase; }
.tg-flash span { display: block; margin-top: 6px; font-size: 13px; letter-spacing: .1em; opacity: .75; }
@keyframes tg-flash { 0% { opacity: 0; transform: scale(.94); } 12% { opacity: 1; transform: none; } 70% { opacity: 1; } 100% { opacity: 0; } }
.tg-marks { position: fixed; inset: 0; z-index: 2; pointer-events: none; overflow: hidden; }
.tg-mark { position: absolute; left: 0; top: 0; display: grid; justify-items: center; gap: 2px; will-change: transform; filter: drop-shadow(0 1px 3px rgb(6 8 20 / .7)); }
.tg-mark svg { width: 22px; height: 22px; overflow: visible; }
.tg-mark path { fill: none; stroke: var(--ink); stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
.tg-mark span { font-size: 11px; letter-spacing: .1em; white-space: nowrap; font-variant-numeric: tabular-nums; }
.tg-mark.it span::before { content: 'IT · '; letter-spacing: .16em; }
.tg-mark.edge span { display: none; }
.tg-board { position: fixed; left: 50%; top: 50%; z-index: 6; width: min(340px, calc(100vw - 32px)); padding: 22px 22px 18px; text-align: center;
  transform: translate(-50%, -48%); opacity: 0; pointer-events: none; transition: opacity .3s, transform .35s var(--ease); }
.tg-board.on { opacity: 1; transform: translate(-50%, -50%); pointer-events: auto; }
.tg-board h2 { margin: 2px 0 4px; font-weight: 300; font-size: 26px; letter-spacing: .12em; text-transform: uppercase; }
.tg-board .sub { font-size: 12px; opacity: .62; margin-bottom: 14px; }
.tg-board ol { list-style: none; margin: 0 0 14px; padding: 0; text-align: left; font-size: 13px; }
.tg-board li { display: grid; grid-template-columns: 22px 1fr auto; gap: 8px; padding: 7px 4px; border-top: 1px solid var(--hair); opacity: .72; font-variant-numeric: tabular-nums; }
.tg-board li.me { opacity: 1; background: rgb(246 238 242 / .07); border-radius: 8px; }
body:not(.in-game) :is(.tg-prompt, .tg-hud, .tg-marks, .tg-flash) { visibility: hidden; }
`;

export function tagGame(stanford, triton) {
  const net = triton.net, set = triton.settings;
  document.head.append(el('style', '', CSS));

  // ---- DOM
  const prompt = el('div', 'tg tg-prompt glass'), pKey = el('kbd'), pText = el('span'); prompt.append(pKey, pText);
  const ask = el('div', 'tg tg-ask glass'), askB = el('b'), askS = el('small'), askRow = el('div', 'row'), askBar = el('div', 'tg-bar');
  const yes = el('button', 'btn solid'), yKey = el('kbd'), no = el('button', 'btn quiet', 'Not now');
  yes.type = no.type = 'button'; yes.append(yKey, document.createTextNode('Accept')); askRow.append(yes, no); ask.append(askB, askS, askRow, askBar);
  const hud = el('div', 'tg tg-hud'), hudB = el('b'), hudS = el('span'), hudHelp = el('small'), hold = el('div', 'tg-hold'), leaveBtn = el('button', 'tg-leave', 'leave game');
  leaveBtn.type = 'button'; hud.append(hudB, hudS, hudHelp, hold, leaveBtn);
  const flash = el('div', 'tg-flash'), flashB = el('b'), flashS = el('span'); flash.append(flashB, flashS);
  const marks = el('div', 'tg-marks');
  const board = el('div', 'tg tg-board glass'), boardH = el('h2', '', 'Tag over'), boardS = el('div', 'sub'), boardL = el('ol'), boardBtn = el('button', 'btn solid', 'Done');
  boardBtn.type = 'button'; board.append(boardH, boardS, boardL, boardBtn);
  document.body.append(marks, prompt, ask, hud, flash, board);
  for (const e of [prompt, ask, hud, board]) for (const ev of ['mousedown', 'pointerdown', 'touchstart']) e.addEventListener(ev, x => x.stopPropagation(), { passive: true });

  // ---- state
  let game = null; // { id, fun, it, players: [{id,name}], start, end (performance.now() times), immune }
  let invite = null; // { from, name, fun, n, until }
  let target = null, sentTo = new Map(), prevFun = null, holdT = 0, holding = false, boardUntil = 0;
  const nameOf = id => id === net.id ? 'You' : game?.players.find(p => p.id === id)?.name ?? net.others.get(id)?.name ?? 'Someone';
  const kl = () => set.label?.('tag') ?? 'T';
  function say(big, small = '') { flashB.textContent = big; flashS.textContent = small; flash.classList.remove('show'); void flash.offsetWidth; flash.classList.add('show'); }

  // ---- messages from the room
  net.on('tagask', m => {
    invite = { from: m.from, name: String(m.name ?? 'Someone').slice(0, 24), fun: !!m.fun, n: m.n | 0, until: performance.now() + ASK_MS };
    askB.textContent = m.n > 1 ? `${invite.name} invites you to their tag game` : `${invite.name} challenges you to tag`;
    askS.textContent = `${invite.fun ? 'Fun mode' : 'Regular moves'} · 3 minutes · least time "it" wins`;
    yKey.textContent = kl(); ask.classList.add('on');
  });
  net.on('tagsent', m => { const o = net.others.get(m.to); say('Challenge sent', o ? `Waiting for ${o.name}` : ''); });
  net.on('tagno', m => { const o = net.others.get(m.id); say('Not now', o ? `${o.name} passed` : ''); });
  net.on('tag', m => {
    const g = m.g, now = performance.now(); if (!g) return;
    const fresh = !game || game.id !== g.id;
    game = { id: g.id, fun: !!g.fun, it: g.it, players: Array.isArray(g.players) ? g.players.map(p => ({ id: p.id, name: String(p.name ?? '').slice(0, 24) })) : [],
      start: now + g.start, end: now + g.left, immune: now + (g.immune || 0) };
    if (fresh) {
      invite = null; ask.classList.remove('on'); board.classList.remove('on');
      if (prevFun === null) { prevFun = set.on; if (set.on !== game.fun) set.on = game.fun; } // everyone plays the challenger's way
      if (g.start > 0) say(game.it === net.id ? "You're it" : `${nameOf(game.it)} is it`, game.it === net.id ? 'Count to five, then chase' : 'Run!');
      else say('You joined the game', game.it === net.id ? "You're it" : `${nameOf(game.it)} is it`);
    }
  });
  net.on('tagged', m => {
    if (!game) return;
    if (m.it === net.id) say("Tagged! You're it", `by ${nameOf(m.by)}`);
    else if (m.by === net.id) say(`You tagged ${nameOf(m.it)}`, 'Run!');
    else say(`${nameOf(m.it)} is it`, `tagged by ${nameOf(m.by)}`);
  });
  net.on('tagend', m => end(m));
  net.on('close', () => { if (game) end({ results: [], left: true }); invite = null; ask.classList.remove('on'); });

  function end(m) {
    const was = game; game = null;
    if (prevFun !== null) { set.on = prevFun; prevFun = null; }
    hud.classList.remove('on'); clearMarks();
    if (!was || m.left || !Array.isArray(m.results) || !m.results.length) { if (was) say('You left the game'); return; }
    boardL.replaceChildren();
    m.results.forEach((r, i) => {
      const li = el('li', r.id === net.id ? 'me' : ''); li.append(el('span', '', String(i + 1)), el('span', '', r.id === net.id ? 'You' : String(r.name ?? '').slice(0, 24)), el('span', '', fmt1(r.ms)));
      boardL.append(li);
    });
    const win = m.results[0];
    boardH.textContent = win?.id === net.id ? 'You win' : 'Tag over';
    boardS.textContent = 'Time spent "it", least wins';
    board.classList.add('on'); boardUntil = performance.now() + 12000;
  }
  const closeBoard = () => { board.classList.remove('on'); boardUntil = 0; };
  boardBtn.addEventListener('click', closeBoard);

  // ---- actions
  function challenge(id) {
    if (!net.open) return say('Not connected');
    const now = performance.now();
    if (now - (sentTo.get(id) ?? -1e9) < 4000) return;
    sentTo.set(id, now);
    net.send({ t: 'tagask', to: id, fun: !!set.on });
  }
  function accept() { if (!invite) return; net.send({ t: 'tagyes', from: invite.from }); invite = null; ask.classList.remove('on'); }
  function decline() { if (!invite) return; net.send({ t: 'tagno', from: invite.from }); invite = null; ask.classList.remove('on'); }
  function leave() { if (game) net.send({ t: 'tagquit' }); }
  yes.addEventListener('click', accept); no.addEventListener('click', decline);
  prompt.addEventListener('click', () => { if (target) challenge(target.id); });
  leaveBtn.addEventListener('click', leave);

  addEventListener('keydown', e => {
    if (e.code !== set.code?.('tag') || e.ctrlKey || e.metaKey || e.altKey || triton.title || set.capturing || set.isOpen) return;
    if (e.target?.matches?.('input, textarea, select, [contenteditable]')) return;
    e.preventDefault(); e.stopPropagation();
    if (e.repeat) return;
    if (board.classList.contains('on')) return closeBoard();
    if (invite) return accept();
    if (target && (!game || game.players.length < 8)) return challenge(target.id);
    if (game) { holding = true; holdT = 0; }
  }, true);
  addEventListener('keyup', e => { if (e.code === set.code?.('tag')) holding = false; }, true);

  // ---- markers over the people that matter right now
  const V = new (triton.camera.position.constructor)(), pool = new Map(); // id -> element
  function clearMarks() { for (const e of pool.values()) e.remove(); pool.clear(); }
  function mark(id, x, y, z, it, dist) {
    let e = pool.get(id);
    if (!e) {
      e = el('div', 'tg-mark'); e.innerHTML = '<svg viewBox="-11 -11 22 22"><path d="M-7 -4 L0 4 L7 -4"/></svg>'; e.append(el('span'));
      marks.append(e); pool.set(id, e);
    }
    e.classList.toggle('it', it);
    e.lastChild.textContent = `${nameOf(id)} ${Math.round(dist)} m`;
    V.set(x, y + 2.6, z).project(triton.camera);
    const W = innerWidth, H = innerHeight, behind = V.z > 1;
    let sx = (V.x + 1) / 2 * W, sy = (1 - V.y) / 2 * H;
    const on = !behind && sx > 20 && sx < W - 20 && sy > 60 && sy < H - 40;
    e.classList.toggle('edge', !on);
    let rot = 0;
    if (!on) { // clamp to the screen's edge, chevron pointing the way
      let dx = sx - W / 2, dy = sy - H / 2; if (behind) { dx = -dx; dy = -dy; }
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) dy = 1;
      const k = Math.min((W / 2 - 36) / Math.abs(dx || 1e-6), (H / 2 - 48) / Math.abs(dy || 1e-6));
      sx = W / 2 + dx * k; sy = H / 2 + dy * k; rot = Math.atan2(dy, dx) * 180 / Math.PI - 90;
    }
    e.style.transform = `translate(${Math.round(sx)}px, ${Math.round(sy)}px) translate(-50%, -50%)` + (rot ? ` rotate(${rot.toFixed(1)}deg)` : '');
  }

  // ---- each frame
  let scanAt = 0;
  triton.onFrame(dt => {
    const now = performance.now(), me = stanford.pos;
    if (invite) {
      const k = (invite.until - now) / ASK_MS; askBar.style.transform = `scaleX(${Math.max(0, k)})`;
      if (k <= 0) { invite = null; ask.classList.remove('on'); }
    }
    if (boardUntil && now > boardUntil) closeBoard();
    if (!me || triton.title) { prompt.classList.remove('on'); return; }

    // who could I challenge? the nearest player in front of me, within reach
    if (now - scanAt > 150) {
      scanAt = now; target = null;
      if (net.open && !invite && (!game || game.players.length < 8)) {
        let best = 1e9;
        for (const o of net.others.values()) {
          if (!o.samples?.length || o.dist > ASK_RANGE || game?.players.some(p => p.id === o.id)) continue;
          const dx = o.x - me.x, dz = o.z - me.z, d = Math.hypot(dx, dz);
          V.set(o.x, o.y + 1, o.z).project(triton.camera); // on screen, or close enough not to matter
          const seen = V.z < 1 && Math.abs(V.x) < 0.9 && Math.abs(V.y) < 0.95;
          if (!seen && d > 4) continue;
          if (d < best) { best = d; target = o; }
        }
      }
      if (target) { pKey.textContent = kl(); pText.textContent = game ? `Invite ${target.name} to your tag game` : `Challenge ${target.name} to tag`; }
      prompt.classList.toggle('on', !!target);
    }

    if (!game) { hud.classList.remove('on'); return; }
    if (now > game.end + 8000) return end({ left: true }); // the room went quiet: give up on it
    const imIt = game.it === net.id, started = now >= game.start;
    hud.classList.add('on');
    hudB.textContent = !started ? String(Math.ceil((game.start - now) / 1000)) : imIt ? "You're it" : 'Run';
    hudS.textContent = `${imIt ? 'Tag someone' : `${nameOf(game.it)} is it`} · ${fmt(started ? game.end - now : game.end - game.start)}${now < game.immune ? ' · no tag-backs' : ''}`;
    hudHelp.textContent = `hold ${kl()} to leave · ${game.players.length} playing`;
    if (holding) { holdT += dt; if (holdT >= HOLD) { holding = false; holdT = 0; leave(); } } else holdT = Math.max(0, holdT - dt * 3);
    hold.style.transform = `scaleX(${Math.min(1, holdT / HOLD)})`;

    // markers: the runners when I'm it, "it" when I'm running
    const want = new Set();
    for (const p of game.players) {
      if (p.id === net.id || (!imIt && p.id !== game.it)) continue;
      const o = net.others.get(p.id); if (!o?.samples?.length) continue;
      want.add(p.id); mark(p.id, o.x, o.y, o.z, p.id === game.it, Math.hypot(o.x - me.x, o.z - me.z));
    }
    for (const [id, e] of pool) if (!want.has(id)) { e.remove(); pool.delete(id); }
  });

  triton.tag = { get state() { return { game, invite, target: target?.id ?? 0 }; }, challenge, accept, leave };
}
