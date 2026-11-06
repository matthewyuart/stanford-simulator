// Multiplayer smoke test against a running worker: `npm run mp` in one terminal, then `npm run mp:test`.
//   node tools/mp_smoke.mjs [http://localhost:8787]
import http from 'node:http';
const base = (process.argv[2] ?? 'http://localhost:8787').replace(/\/$/, ''), wsUrl = base.replace(/^http/, 'ws') + '/api/mp/ws?room=smoke-' + Date.now();
const wait = ms => new Promise(r => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} ${extra}`); if (!ok) failed++; };

const state = (x, y, z, yaw = 1000, flags = 0) => { const d = new DataView(new ArrayBuffer(16)); d.setUint8(0, 1); d.setUint8(1, flags); d.setUint16(2, yaw, true); d.setFloat32(4, x, true); d.setFloat32(8, y, true); d.setFloat32(12, z, true); return d.buffer; };
function connect(name) {
  const ws = new WebSocket(`${wsUrl}&name=${encodeURIComponent(name)}`), c = { ws, text: [], snaps: [], closed: null };
  ws.binaryType = 'arraybuffer';
  ws.onmessage = e => {
    if (typeof e.data === 'string') { if (e.data !== 'pong') c.text.push(JSON.parse(e.data)); else c.pong = true; return; }
    const d = new DataView(e.data), n = d.getUint16(2, true);
    for (let i = 0; i < n; i++) { const o = 4 + i * 17; c.snaps.push({ id: d.getUint16(o, true), yaw: d.getUint16(o + 2, true), flags: d.getUint8(o + 4), x: d.getFloat32(o + 5, true), y: d.getFloat32(o + 9, true), z: d.getFloat32(o + 13, true) }); }
  };
  ws.onclose = e => { c.closed = e.code; };
  return new Promise((res, rej) => { ws.onopen = () => res(c); ws.onerror = () => rej(new Error('connect failed: ' + wsUrl)); });
}

const status = await fetch(base + '/api/mp/status').then(r => r.json()).catch(() => null);
check('status endpoint', status?.ok === true);
const a = await connect('Ann'); await wait(200);
check('welcome with empty roster', a.text[0]?.t === 'welcome' && a.text[0].players.length === 0);
a.ws.send('ping'); await wait(200); check('ping answered', a.pong === true);
const b = await connect('<b>Bob</b>'); await wait(300);
check('roster lists Ann', b.text[0]?.players?.[0]?.name === 'Ann');
check('join announced, name cleaned', a.text.some(m => m.t === 'join' && m.name === 'bBob/b'), JSON.stringify(a.text.at(-1)));
a.ws.send(state(12.5, 30, -4)); await wait(300);
const s = b.snaps.at(-1);
check('position relayed', s && s.x === 12.5 && s.y === 30 && s.z === -4 && s.yaw === 1000);
const before = b.snaps.length;
a.ws.send(state(NaN, 0, 0)); a.ws.send(state(99999, 0, 0)); a.ws.send(new ArrayBuffer(5)); await wait(300);
check('bad positions rejected', b.snaps.length === before);
await wait(350); check('no traffic when nobody moves', b.snaps.length === before);
a.ws.send(JSON.stringify({ t: 'name', name: 'Annie' })); await wait(200);
check('rename announced', b.text.some(m => m.t === 'name' && m.name === 'Annie'));
for (let i = 0; i < 100; i++) a.ws.send(state(i, 0, 0)); await wait(400);
check('survives a burst', a.ws.readyState === 1);
const foreign = await new Promise(res => { // a raw request: fetch() and WebSocket won't let a script choose its Origin
  http.get(base + '/api/mp/ws', { headers: { connection: 'upgrade', upgrade: 'websocket', origin: 'https://evil.example', 'sec-websocket-version': '13', 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==' } }, r => res(r.statusCode)).on('upgrade', () => res(101)).on('error', () => res(0));
});
check('other sites refused', foreign === 403, String(foreign));
const fill = []; for (let i = 0; i < 30; i++) fill.push(await connect('p' + i)); await wait(300);
check('32 fit', fill.every(c => c.ws.readyState === 1));
const over = await connect('over'); await wait(300);
check('33rd told the room is full', over.text[0]?.t === 'full' && over.ws.readyState >= 2, `close=${over.closed} state=${over.ws.readyState}`);
b.ws.close(); await wait(300);
check('leave announced', a.text.some(m => m.t === 'leave'));
for (const c of [a, ...fill]) c.ws.close();
console.log(failed ? `${failed} failed` : 'all passed'); process.exit(failed ? 1 : 0);
