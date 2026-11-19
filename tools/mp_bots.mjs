// Load test: fills a room with players who web-swing in arcs around a point, and measures what one of them receives.
//   node tools/mp_bots.mjs [--url http://localhost:8787] [--n 100] [--secs 20] [--room campus] [--x 51 --z -193] [--spread 120]
// Against a local worker (npm run mp) the bots each claim their own address (?devip=, DEV_AUTH only); a deployed room
// allows 8 sockets an address, so from one machine it takes at most 8. Open the game in a browser in the same room to
// see them and to measure frames (triton.bench) with a crowd on screen.
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const base = arg('url', 'http://localhost:8787').replace(/\/$/, ''), N = +arg('n', 100), SECS = +arg('secs', 20), room = arg('room', 'campus');
const CX = +arg('x', 51), CZ = +arg('z', -193), SPREAD = +arg('spread', 120), HZ = +arg('hz', 10);
const run = Date.now().toString(36), wait = ms => new Promise(r => setTimeout(r, ms));
const LOOKS = ['mh2a1f199a1a1f', 'ft7a5634d9a93a', 'mt0f0e102b3e63', 'fhd9b56a2f6b4f', 'mhb9b4ae1f2126', 'ft8a3b22f3efe6'];
const bots = [];
let sent = 0, got = 0, bytes = 0, entries = 0, refused = 0;
const gaps = []; // ms between snapshots at the probe (bot 0)
for (let i = 0; i < N; i++) {
  const ws = new WebSocket(`${base.replace(/^http/, 'ws')}/api/mp/ws?room=${room}&name=Bot%20${i + 1}&look=${LOOKS[i % LOOKS.length]}&devip=bot-${run}-${i}`);
  ws.binaryType = 'arraybuffer';
  const b = { ws, i, id: 0, ph: Math.random() * 6.28, r: 15 + Math.random() * SPREAD, w: (0.25 + Math.random() * 0.35) * (i % 2 ? 1 : -1), cx: CX + (Math.random() - 0.5) * 40, cz: CZ + (Math.random() - 0.5) * 40, last: 0 };
  ws.onmessage = e => {
    if (typeof e.data === 'string') { const m = JSON.parse(e.data === 'pong' ? '{}' : e.data); if (m.t === 'welcome') b.id = m.id; else if (m.t === 'full' || m.t === 'err') refused++; return; }
    if (b.i) return;
    const now = performance.now(); if (b.last) gaps.push(now - b.last); b.last = now;
    got++; bytes += e.data.byteLength; entries += new DataView(e.data).getUint16(2, true);
  };
  bots.push(b);
  if (i % 10 === 9) await wait(120);
}
await wait(1500);
const live = () => bots.filter(b => b.ws.readyState === 1 && b.id).length;
console.log(`${live()} of ${N} bots in ${room} at ${base}${refused ? ` (${refused} refused)` : ''}`);
const buf = new DataView(new ArrayBuffer(16)); buf.setUint8(0, 1);
const t0 = performance.now();
const timer = setInterval(() => {
  const t = (performance.now() - t0) / 1000;
  for (const b of bots) {
    if (b.ws.readyState !== 1 || !b.id) continue;
    const a = b.ph + t * b.w * (20 / Math.max(15, b.r)) * 4, x = b.cx + Math.cos(a) * b.r, z = b.cz + Math.sin(a) * b.r;
    const swing = Math.sin(t * 1.3 + b.ph), y = 14 + 10 * Math.cos(t * 1.3 + b.ph); // up and down a web's arc, 4-24 m up
    const yaw = Math.atan2(-Math.sin(a) * b.w, Math.cos(a) * b.w);
    buf.setUint8(1, (swing > -0.3 ? 2 : 1) << 1); buf.setUint16(2, Math.round(((yaw % 6.2832) + 6.2832) % 6.2832 * 65535 / 6.2832) & 65535, true);
    buf.setFloat32(4, x, true); buf.setFloat32(8, y, true); buf.setFloat32(12, z, true);
    b.ws.send(buf.buffer); sent++;
  }
}, 1000 / HZ);
await wait(SECS * 1000); clearInterval(timer);
const secs = (performance.now() - t0) / 1000; gaps.sort((a, b) => a - b);
const q = f => gaps.length ? gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * f))].toFixed(0) : '-';
console.log(`sent ${(sent / secs).toFixed(0)} positions/s into the room (${(sent / secs / 20).toFixed(0)} billed requests/s)`);
console.log(`one player received ${(got / secs).toFixed(1)} updates/s, ${(entries / secs).toFixed(0)} positions/s, ${(bytes / secs / 1024).toFixed(1)} KB/s`);
console.log(`gap between updates: median ${q(0.5)} ms, p95 ${q(0.95)} ms, p99 ${q(0.99)} ms, worst ${q(1)} ms; still connected ${live()} of ${N}`);
for (const b of bots) b.ws.close();
await wait(300); process.exit(0);
