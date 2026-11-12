#!/usr/bin/env node
// Bakes the slow, single-answer parts of the map's boot into data/pack/boot.tpk.gz.
//   node tools/bake_boot.mjs [--url http://localhost:5190/]      (a dev server must be serving this checkout: npm run dev)
// Today that is separateCoplanar (stanford.js): 2-5 s of pushing z-fighting building faces apart, replayed at load in
// a few ms. The bake carries a hash of every face it read; the page replays it only when its own hash matches, and
// otherwise works the answer out as before and logs that the bake is stale. So re-run this after anything that
// changes building or landmark geometry (landmark modules, styles, roofs, OSM data), and before a public build.
// Loads the page with ?bake in its own headless Chrome, reads window.__bootBake, writes the file and its manifest entry.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const ROOT = path.resolve(import.meta.dirname, '..'), OUT = path.join(ROOT, 'data/pack');
const URL_ = arg('url', 'http://localhost:5190/'), CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9300 + Math.floor(Math.random() * 500), sleep = ms => new Promise(r => setTimeout(r, ms));
const dir = fs.mkdtempSync(path.join(process.env.TMPDIR ?? tmpdir(), 'triton-bake-'));
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${dir}`, '--window-size=800,600', '--ignore-gpu-blocklist', '--no-first-run',
  '--no-default-browser-check', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', 'about:blank'], { stdio: 'ignore' });
const cleanup = () => { try { chrome.kill('SIGKILL'); } catch {} try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} };
process.on('exit', cleanup);
let ws, id = 0; const pending = new Map();
for (let i = 0; i < 150 && !ws; i++) { try { const v = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json(); ws = new WebSocket(v.webSocketDebuggerUrl); } catch { await sleep(200); } }
if (!ws) { console.error('could not start Chrome (set CHROME=/path/to/chrome)'); process.exit(1); }
await new Promise(r => ws.addEventListener('open', r));
ws.addEventListener('message', e => { const m = JSON.parse(e.data), p = pending.get(m.id); if (p) { pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); } });
const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params, sessionId })); });
const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
const S = (m, p) => send(m, p, sessionId);
await S('Page.enable'); await S('Runtime.enable'); await S('Network.setCacheDisabled', { cacheDisabled: true });
const u = new URL(URL_); u.searchParams.set('bake', '1');
await S('Page.navigate', { url: u.href });
const r = await S('Runtime.evaluate', { awaitPromise: true, returnByValue: true, timeout: 300000, expression: `new Promise((res, rej) => { const t0 = Date.now(), c = () => {
  const b = window.__bootBake;
  if (b && window.stanford) return res(JSON.stringify({ sig: b.sig, after: window.__bootAfter, src: [...b.src], tri: [...b.tri], len: [...b.len], ref: [...b.ref], dist: [...b.dist], ms: performance.getEntriesByName('load:separateCoplanar')[0]?.duration, data: performance.getEntriesByName('data:decode').length ? 'pack' : 'raw' }));
  Date.now() - t0 > 280000 ? rej(new Error('the page never finished building')) : setTimeout(c, 100); }; c(); })` });
if (r.exceptionDetails) { console.error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); process.exit(1); }
const B = JSON.parse(r.result.value);
if (B.data !== 'pack') { console.error('the page loaded the raw data files (data/pack is older than its sources): run python3 tools/pack_data.py first, the bake must match the pack'); process.exit(1); }

// .tpk (see tools/pack_data.py): 'TPK1' | u32 header length | JSON header | 8-aligned little-endian arrays
// src and tri are stored as differences from the run before, and every array as byte planes: both for gzip
const T = { i32: Int32Array, f64: Float64Array }, head = [], blobs = []; let off = 0;
const delta = a => a.map((v, i) => i ? v - a[i - 1] : v);
for (const [name, type, vals] of [['src', 'i32', delta(B.src)], ['tri', 'i32', delta(B.tri)], ['len', 'i32', B.len], ['ref', 'i32', B.ref], ['dist', 'f64', B.dist]]) {
  const a = new T[type](vals), sz = a.BYTES_PER_ELEMENT, u = new Uint8Array(a.buffer), b = Buffer.alloc(u.length), pad = (8 - b.length % 8) % 8;
  for (let i = 0; i < a.length; i++) for (let k = 0; k < sz; k++) b[k * a.length + i] = u[i * sz + k];
  head.push({ name, type, n: a.length, off, shuffle: true }); blobs.push(b, Buffer.alloc(pad)); off += b.length + pad;
}
let h = Buffer.from(JSON.stringify({ meta: { v: 1, coplanar: B.sig }, arrays: head }));
h = Buffer.concat([h, Buffer.alloc((8 - (8 + h.length) % 8) % 8, ' ')]);
const len = Buffer.alloc(4); len.writeUInt32LE(h.length);
const raw = Buffer.concat([Buffer.from('TPK1'), len, h, ...blobs]), z = gzipSync(raw, { level: 9 });
fs.writeFileSync(path.join(OUT, 'boot.tpk.gz'), z);
const mp = path.join(OUT, 'manifest.json'), man = JSON.parse(fs.readFileSync(mp, 'utf8'));
man.files['boot.tpk.gz'] = { bytes: z.length, raw: raw.length };
fs.writeFileSync(mp, JSON.stringify(man, null, 1));
console.log(`boot.tpk.gz: ${B.src.length} runs over ${B.len.reduce((a, b) => a + b, 0)} triangles, ${(z.length / 1024).toFixed(1)} KB gz (${(raw.length / 1024).toFixed(0)} KB raw), hash ${B.sig}; separateCoplanar took ${B.ms?.toFixed(0)} ms here`);
// and once more, replaying it: the faces must come out bit for bit where the slow way put them
const u2 = new URL(URL_); u2.searchParams.set('bakecheck', '1');
await S('Page.navigate', { url: u2.href });
const c = await S('Runtime.evaluate', { awaitPromise: true, returnByValue: true, timeout: 300000, expression: `new Promise((res, rej) => { const t0 = Date.now(), c = () => {
  if (window.__bootAfter && window.stanford) { const m = performance.getEntriesByName('load:separateCoplanar')[0]; return res(JSON.stringify({ after: window.__bootAfter, baked: m?.detail?.baked, ms: m?.duration })); }
  Date.now() - t0 > 280000 ? rej(new Error('the page never finished building')) : setTimeout(c, 100); }; c(); })` });
const C = JSON.parse(c.result.value), ok = C.after === B.after && C.baked;
console.log(ok ? `replayed in ${C.ms.toFixed(0)} ms (with gathering the faces and hashing them): identical` : `REPLAY MISMATCH: baked ${C.baked}, faces ${C.after} vs ${B.after}`);
cleanup(); process.exit(ok ? 0 : 1);
