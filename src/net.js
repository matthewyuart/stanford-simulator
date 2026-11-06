// Online players. Connects to the Cloudflare room (worker/index.js has the wire format), sends this player's position
// and draws the others: each a student from player.js, walked by their speed, with a name tag. Off unless the page was
// built for the web (tools/build.mjs adds <meta name="mp">) and the worker answers, so the plain dev server stays
// single-player without a single failed request. To try it locally: npm run mp, then http://localhost:8787.
import { remoteStudent } from './player.js';

const SEND_MS = 100, DELAY_MS = 160, MAX_SHOWN = 12, SHOW_RANGE = 260, RECONNECT_MAX = 30000;
const YAW = 65535 / (2 * Math.PI);
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
const CSS = `.mp-tag { position: fixed; left: 0; top: 0; z-index: 2; pointer-events: none; font-size: 11px; letter-spacing: .08em; color: #fff; white-space: nowrap; text-shadow: 0 1px 3px rgba(14,18,70,.8); will-change: transform; }`;

export async function multiplayer(stanford, triton) {
  if (!document.querySelector('meta[name=mp]')) return;
  const up = await fetch('/api/mp/status').then(r => r.ok && r.json()).catch(() => null);
  if (!up?.ok) return;
  document.head.append(Object.assign(document.createElement('style'), { textContent: CSS }));

  const others = new Map(); // id -> { id, name, samples: [{ at, x, y, z, yaw, flags }], rig, tag, x, y, z, yaw, speed }
  const pool = []; // student meshes are built once and reused
  let enabled = store.get('triton.mp') !== '0', name = store.get('triton.name') ?? '';
  let ws = null, myId = 0, retry = 1000, retryTimer = 0, pingTimer = 0, status = 'Connecting…', roomFull = false;
  const set = triton.settings;

  const say = s => { status = s; set.refresh(); };
  const countLine = () => others.size ? `${others.size + 1} people on campus` : 'Just you on campus right now';
  const forget = o => { if (o.rig) { o.rig.mesh.visible = false; pool.push(o.rig); o.rig = null; } o.tag?.remove(); others.delete(o.id); };
  const clear = () => { for (const o of [...others.values()]) forget(o); };
  const add = (id, n) => { if (id !== myId && !others.has(id)) others.set(id, { id, name: n, samples: [], rig: null, tag: null, x: 0, y: 0, z: 0, yaw: 0, speed: 0 }); };

  function connect() {
    clearTimeout(retryTimer);
    if (!enabled || ws) return;
    const url = `${location.origin.replace(/^http/, 'ws')}/api/mp/ws?room=campus&name=${encodeURIComponent(name)}`;
    ws = new WebSocket(url); ws.binaryType = 'arraybuffer';
    ws.onopen = () => { retry = 1000; roomFull = false; clearInterval(pingTimer); pingTimer = setInterval(() => ws?.readyState === 1 && ws.send('ping'), 30000); };
    ws.onmessage = e => typeof e.data === 'string' ? onText(e.data) : onSnapshot(e.data);
    ws.onclose = e => {
      ws = null; clearInterval(pingTimer); clear();
      if (!enabled) return say('Offline');
      roomFull ||= e.code === 4001;
      say(roomFull ? 'Campus is full, trying again soon' : 'Reconnecting…');
      retryTimer = setTimeout(connect, roomFull ? RECONNECT_MAX : retry); retry = Math.min(RECONNECT_MAX, retry * 2);
    };
  }
  function onText(raw) {
    if (raw === 'pong') return;
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.t === 'full') { roomFull = true; return; }
    if (m.t === 'welcome') { myId = m.id; for (const p of m.players) add(p.id, p.name); lastSent = 0; force = true; }
    else if (m.t === 'join') { add(m.id, m.name); force = true; } // they need to see us, even if we're standing still
    else if (m.t === 'leave') { const o = others.get(m.id); if (o) forget(o); }
    else if (m.t === 'name') { const o = others.get(m.id); if (o) { o.name = m.name; if (o.tag) o.tag.textContent = m.name; } }
    say(countLine());
  }
  function onSnapshot(buf) {
    const d = new DataView(buf), n = d.getUint16(2, true), at = performance.now();
    for (let i = 0; i < n; i++) {
      const b = 4 + i * 17, o = others.get(d.getUint16(b, true)); if (!o) continue;
      o.samples.push({ at, yaw: d.getUint16(b + 2, true) / YAW, flags: d.getUint8(b + 4), x: d.getFloat32(b + 5, true), y: d.getFloat32(b + 9, true), z: d.getFloat32(b + 13, true) });
      if (o.samples.length > 8) o.samples.shift();
    }
  }

  // ---- sending: only with someone to see it, and only when something changed
  const out = new DataView(new ArrayBuffer(16)); out.setUint8(0, 1);
  let lastSent = 0, force = false, lx = 1e9, ly = 0, lz = 0, lyaw = 0;
  function send(now) {
    if (ws?.readyState !== 1 || (!others.size && !force) || now - lastSent < SEND_MS) return;
    const p = stanford.pos, pl = triton.player; if (!p || !pl) return;
    const yaw = pl.facing ?? 0;
    if (!force && Math.abs(p.x - lx) + Math.abs(p.y - ly) + Math.abs(p.z - lz) < 0.02 && Math.abs(yaw - lyaw) < 0.02) return;
    out.setUint8(1, pl.riding ? 1 : 0); out.setUint16(2, Math.round(((yaw % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) * YAW), true);
    out.setFloat32(4, p.x, true); out.setFloat32(8, p.y, true); out.setFloat32(12, p.z, true);
    ws.send(out.buffer); lastSent = now; force = false; lx = p.x; ly = p.y; lz = p.z; lyaw = yaw;
  }

  // ---- drawing: a little behind real time, between the two samples around it
  const v = { x: 0, y: 0, z: 0 };
  const angle = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
  triton.onFrame((dt, t) => {
    const now = performance.now(); send(now);
    if (!others.size) return;
    const when = now - DELAY_MS, me = stanford.pos, ranked = [];
    for (const o of others.values()) {
      const S = o.samples; if (!S.length) continue;
      while (S.length > 2 && S[1].at <= when) S.shift();
      const a = S[0], b = S[1] ?? a, k = b === a ? 1 : Math.min(1, Math.max(0, (when - a.at) / (b.at - a.at)));
      const nx = a.x + (b.x - a.x) * k, ny = a.y + (b.y - a.y) * k, nz = a.z + (b.z - a.z) * k;
      const sp = dt > 0 ? Math.hypot(nx - o.x, nz - o.z) / dt : 0;
      o.speed += (Math.min(sp, 20) - o.speed) * Math.min(1, dt * 6);
      o.x = nx; o.y = ny; o.z = nz; o.yaw = angle(a.yaw, b.yaw, k);
      o.dist = Math.hypot(nx - me.x, nz - me.z);
      if (o.dist < SHOW_RANGE) ranked.push(o); else hide(o);
    }
    ranked.sort((p, q) => p.dist - q.dist);
    ranked.forEach((o, i) => { if (i >= MAX_SHOWN) hide(o); else show(o, dt, t); });
  });
  const hide = o => { if (o.rig) { o.rig.mesh.visible = false; pool.push(o.rig); o.rig = null; } if (o.tag) o.tag.style.display = 'none'; };
  const proj = new (triton.camera.position.constructor)();
  function show(o, dt, t) {
    if (!o.rig) { o.rig = pool.pop() ?? remoteStudent(triton.scene, o.id); o.rig.mesh.visible = true; }
    o.rig.update(dt, t, o.x, o.y, o.z, o.yaw, o.speed);
    if (!o.tag) { o.tag = document.createElement('div'); o.tag.className = 'mp-tag'; o.tag.textContent = o.name; document.body.append(o.tag); }
    proj.set(o.x, o.y + 2.05, o.z).project(triton.camera);
    const on = proj.z < 1 && Math.abs(proj.x) < 1.1 && Math.abs(proj.y) < 1.1 && o.dist < 90;
    o.tag.style.display = on ? '' : 'none';
    if (on) o.tag.style.transform = `translate(${(proj.x + 1) / 2 * innerWidth}px, ${(1 - proj.y) / 2 * innerHeight}px) translate(-50%, -100%)`;
  }

  // ---- settings
  set.section('online', 'Online', [
    { type: 'toggle', label: 'Show other players', get: () => enabled, set: on => {
      enabled = on; store.set('triton.mp', on ? '1' : '0');
      if (on) { say('Connecting…'); connect(); } else { ws?.close(); say('Offline'); }
    } },
    { type: 'text', label: 'Your name', max: 24, placeholder: 'Student', get: () => name, set: n => {
      name = n.trim().slice(0, 24); store.set('triton.name', name);
      if (ws?.readyState === 1) ws.send(JSON.stringify({ t: 'name', name }));
    } },
    { type: 'note', get: () => status },
  ]);
  triton.net = { get others() { return others; }, get id() { return myId; }, get status() { return status; } }; // console handle
  connect();
}
