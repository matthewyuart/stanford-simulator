// Headless-Chrome load + runtime profiler for the Stanford map (its own browser; never touches the shared pane).
//   node tools/cdp_profile.mjs [--url http://localhost:5190/] [--runs 3] [--cpu] [--bench] [--hitch]
// Reports: transfer bytes per resource, time to first rendered frame, performance measures ('data:*', 'load:*'),
// optional CPU profile of the load grouped by function (--cpu), triton.bench() at 4 spots (--bench), and the
// main-thread cost of crossing a local ground tile (--hitch).
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : (process.argv[i + 1]?.startsWith('--') || i + 1 >= process.argv.length ? true : process.argv[i + 1]); };
const URL_ = arg('url', 'http://localhost:5190/'), RUNS = +arg('runs', 1);
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const W = +arg('w', 1276), H = +arg('h', 1598), DPR = +arg('dpr', 2), PORT = 9300 + Math.floor(Math.random() * 500);
const sleep = ms => new Promise(r => setTimeout(r, ms));

const dir = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'triton-cdp-'));
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${dir}`, `--window-size=${W},${H}`,
  `--force-device-scale-factor=${DPR}`, '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--no-first-run', '--no-default-browser-check',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', 'about:blank'], { stdio: 'ignore' });
let ws, id = 0; const pending = new Map(), listeners = [];
const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params, sessionId })); });
const cleanup = () => { try { chrome.kill('SIGKILL'); } catch {} try { rmSync(dir, { recursive: true, force: true }); } catch {} };
process.on('exit', cleanup);

for (let i = 0; i < 50; i++) { try { const v = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json(); ws = new WebSocket(v.webSocketDebuggerUrl); break; } catch { await sleep(200); } }
await new Promise(r => ws.addEventListener('open', r));
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); } else for (const l of listeners) l(m); });

async function page() {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => send(m, p, sessionId);
  await S('Page.enable'); await S('Runtime.enable'); await S('Network.enable', { maxTotalBufferSize: 1e8 });
  await S('Network.setCacheDisabled', { cacheDisabled: true });
  await S('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: DPR, mobile: false });
  const ev = async (expr, timeout = 120000) => {
    const r = await S('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, timeout });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  return { S, ev, sessionId, close: () => send('Target.closeTarget', { targetId }) };
}

// first-frame probe, installed before any page script runs
const PROBE = `(() => { const t = { }; window.__ttf = t;
  // createApp defines triton.bench last; the first renderer.render() after that is the first real frame
  const poll = () => { const T = window.triton;
    if (T?.bench && !t.app) { t.app = performance.now(); const r = T.renderer, render = r.render;
      r.render = function (...a) { const o = render.apply(this, a); if (!t.frame) { r.getContext().finish?.(); t.frame = performance.now(); } return o; }; }
    if (!t.frame) requestAnimationFrame(poll); };
  requestAnimationFrame(poll);
  addEventListener('error', e => (t.errors ??= []).push(String(e.message)));
  addEventListener('unhandledrejection', e => (t.errors ??= []).push(String(e.reason)));
})()`;

async function loadOnce(cpu) {
  const P = await page(), bytes = new Map(), errors = [];
  listeners.push(m => {
    if (m.sessionId !== P.sessionId) return;
    if (m.method === 'Network.loadingFinished') bytes.set(m.params.requestId, { ...bytes.get(m.params.requestId), bytes: m.params.encodedDataLength });
    if (m.method === 'Network.responseReceived') bytes.set(m.params.requestId, { ...bytes.get(m.params.requestId), url: m.params.response.url, status: m.params.response.status });
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0]);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map(a => a.value ?? a.description).join(' '));
  });
  await P.S('Page.addScriptToEvaluateOnNewDocument', { source: PROBE });
  const net = arg('net', false); // throttle: Mbps down, 20 ms RTT
  if (net) await P.S('Network.emulateNetworkConditions', { offline: false, latency: 20, downloadThroughput: net * 125000, uploadThroughput: 1250000 });
  if (arg('before', false)) { // serve the pre-optimisation page: CDN three.js, no preloads, raw data files
    await P.S('Fetch.enable', { patterns: [{ urlPattern: '*stanford.html*', requestStage: 'Request' }, { urlPattern: '*/loader.js*', requestStage: 'Request' }] });
    listeners.push(m => { if (m.sessionId === P.sessionId && m.method === 'Fetch.requestPaused') {
      const html = m.params.request.url.includes('stanford.html');
      P.S('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: html ? 'text/html' : 'text/javascript' }],
        body: Buffer.from(html ? BEFORE_HTML : BEFORE_LOADER).toString('base64') }); } });
  }
  if (arg('patch', false)) { // experiment without touching shared files: [{file, from, to}] applied to served JS
    const { readFileSync } = await import('node:fs'); const patches = JSON.parse(readFileSync(arg('patch'), 'utf8'));
    await P.S('Fetch.enable', { patterns: [...new Set(patches.map(p => p.file))].map(f => ({ urlPattern: '*/' + f + '*', requestStage: 'Request' })) });
    listeners.push(async m => { if (m.sessionId !== P.sessionId || m.method !== 'Fetch.requestPaused') return;
      const url = m.params.request.url, file = url.split('/').pop().split('?')[0]; 
      let src = await (await fetch(url)).text();
      for (const p of patches.filter(p => p.file === file)) { if (!src.includes(p.from)) console.log('PATCH MISS', file, p.from.slice(0, 60)); src = src.split(p.from).join(p.to); }
      P.S('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/javascript' }], body: Buffer.from(src).toString('base64') }); });
  }
  if (cpu) { await P.S('Profiler.enable'); await P.S('Profiler.setSamplingInterval', { interval: 200 }); await P.S('Profiler.start'); }
  if (arg('heapprof', false)) { await P.S('HeapProfiler.enable'); await P.S('HeapProfiler.startSampling', { samplingInterval: 32768 }); } // live JS-heap allocations by the function that made them
  await P.S('Page.navigate', { url: URL_ });
  if (arg('shotat', false)) { // screenshot of the loading screen N ms after navigation
    await sleep(+arg('shotat')); const { data } = await P.S('Page.captureScreenshot', { format: 'jpeg', quality: 70 });
    const { writeFileSync } = await import('node:fs'); writeFileSync(arg('shotout', 'loading.jpg'), Buffer.from(data, 'base64'));
  }
  const t = await P.ev(`new Promise(r => { const c = () => window.__ttf?.frame ? r(window.__ttf) : setTimeout(c, 50); c(); })`, 180000);
  let profile = null; if (cpu) profile = (await P.S('Profiler.stop')).profile;
  const measures = await P.ev(`performance.getEntriesByType('measure').map(m => [m.name, +m.startTime.toFixed(0), +m.duration.toFixed(1)])`);
  const gl = await P.ev(`(() => { const g = triton.renderer.getContext(), d = g.getExtension('WEBGL_debug_renderer_info'); return [g.getError(), d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : '?']; })()`);
  return { P, t, measures, bytes: [...bytes.values()].filter(b => b.url), errors: [...errors, ...(t.errors ?? [])], profile, gl };
}

function summarizeProfile(profile, top = 30) {
  const { nodes, samples, timeDeltas } = profile, byId = new Map(nodes.map(n => [n.id, n])), self = new Map(), parent = new Map();
  for (const n of nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  const dt = new Map(); samples.forEach((s, i) => dt.set(s, (dt.get(s) ?? 0) + (timeDeltas[i] ?? 0) / 1000));
  const key = n => `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber + 1}${/three\.module/.test(n.callFrame.url) ? ':' + n.callFrame.columnNumber : ''}`;
  const total = new Map();
  for (const [nid, ms] of dt) {
    const n = byId.get(nid); self.set(key(n), (self.get(key(n)) ?? 0) + ms);
    const seen = new Set(); let p = nid;
    while (p != null) { const k = key(byId.get(p)); if (!seen.has(k)) { total.set(k, (total.get(k) ?? 0) + ms); seen.add(k); } p = parent.get(p); }
  }
  const fmt = m => [...m].sort((a, b) => b[1] - a[1]).slice(0, top).map(([k, v]) => `${v.toFixed(0).padStart(6)} ms  ${k}`).join('\n');
  return `-- self time\n${fmt(self)}\n-- total (inclusive) time, project files\n${fmt(new Map([...total].filter(([k]) => /\.js:/.test(k) && !/three/.test(k))))}`;
}

const BEFORE_HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Triton · stanford</title>
<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,500;1,400&display=swap" rel="stylesheet">
<link rel="stylesheet" href="hud.css">
<script type="importmap">{"imports":{"three":"https://unpkg.com/three@0.160.0/build/three.module.js","three/addons/":"https://unpkg.com/three@0.160.0/examples/jsm/"}}<\/script>
</head><body>
<div id="reticle" class="reticle"></div>
<script type="module" src="stanford.js"><\/script>
</body></html>`;

// the old top-of-stanford.js loading block, verbatim, as a loader.js stand-in
const BEFORE_LOADER = `export async function loadWorld() {
const load = async (u, as, tries = 3) => {
  for (let i = 0; i < tries; i++) {
    try { const r = await fetch(u); return r.ok ? await r[as]() : null; } catch { await new Promise(res => setTimeout(res, 300 * (i + 1))); }
  }
  console.warn('failed to load', u); return null;
};
const json = u => load(u, 'json'), bin = u => load(u, 'arrayBuffer');
const [data, dtmMeta, dtmBuf, outMeta, outBuf, LIDAR, LIDAR_TREES] = await Promise.all([
  json('data/stanford.json'), json('data/lidar/dtm.json'), bin('data/lidar/dtm.bin'),
  json('data/lidar/dtm_outer.json'), bin('data/lidar/dtm_outer.bin'), json('data/lidar/buildings.json'), json('data/lidar/trees.json'),
]);
return { data, dtmMeta, dtmBuf, outMeta, outBuf, LIDAR, LIDAR_TREES }; }`;

const SPOTS = { spawn: null, engQuad: [37.4278, -122.1760], arboretum: [37.4350, -122.1665], dishFoothills: [37.4086, -122.1786] };

const out = [];
for (let run = 0; run < RUNS; run++) {
  const r = await loadOnce(arg('cpu', false) && run === 0);
  const tot = r.bytes.reduce((s, b) => s + (b.bytes ?? 0), 0);
  out.push({ firstFrame: +r.t.frame.toFixed(0), appCreated: +(r.t.app ?? 0).toFixed(0), transferKB: +(tot / 1024).toFixed(0) });
  if (run === 0) {
    console.log('GL', r.gl, 'errors', r.errors);
    console.log('resources (KB):'); for (const b of r.bytes.sort((a, b) => (b.bytes ?? 0) - (a.bytes ?? 0)).slice(0, 25)) console.log(String(((b.bytes ?? 0) / 1024).toFixed(1)).padStart(9), b.status, b.url.replace(/^https?:\/\/[^/]+\//, ''));
    console.log('measures:', r.measures);
    if (arg('frameprof', false)) { // CPU profile of N steady frames at the spawn view
      await r.P.ev(`triton.setQuality('high'), triton.snap('opt-fp', 20)`);
      await r.P.S('Profiler.enable'); await r.P.S('Profiler.setSamplingInterval', { interval: 100 }); await r.P.S('Profiler.start');
      const wall = await r.P.ev(`(() => { const t0 = performance.now(); triton.bench(60); return (performance.now() - t0) / 65; })()`);
      const { profile } = await r.P.S('Profiler.stop');
      console.log('frame wall ms', wall.toFixed(1)); console.log(summarizeProfile(profile, 25));
    }
    if (arg('hitchprof', false)) { // CPU profile of 10 ground-tile crossings (world.update only)
      await r.P.ev(`triton.snap('opt-hp', 3)`);
      await r.P.S('Profiler.enable'); await r.P.S('Profiler.setSamplingInterval', { interval: 100 }); await r.P.S('Profiler.start');
      const ms = await r.P.ev(`(() => { const S = stanford, st = { pos: S.pos, facing: 0, speed: 0 }, o = [];
        for (let i = 0; i < 10; i++) { S.pos.x += (i % 2 ? -70 : 70); S.pos.z += 70; const t0 = performance.now(); triton.world.update(1 / 60, 50 + i, st); o.push(+(performance.now() - t0).toFixed(1)); } return o; })()`);
      const { profile } = await r.P.S('Profiler.stop');
      console.log('update ms per crossing', ms); console.log(summarizeProfile(profile, 18));
    }
    if (arg('evalfile', false)) { // --evalprof: CPU profile of the evaluated script; --out file: write its JSON result there
      const { readFileSync, writeFileSync } = await import('node:fs'), prof = arg('evalprof', false);
      if (prof) { await r.P.S('Profiler.enable'); await r.P.S('Profiler.setSamplingInterval', { interval: 200 }); await r.P.S('Profiler.start'); }
      if (arg('set', false)) await r.P.ev(`(Object.assign(window, ${arg('set')}), 1)`); // --set '{"__passView":"quad"}': globals the script reads
      const res = JSON.stringify(await r.P.ev(readFileSync(arg('evalfile'), 'utf8'), 600000), null, 1);
      if (prof) console.log(summarizeProfile((await r.P.S('Profiler.stop')).profile, 40));
      if (arg('out', false)) writeFileSync(arg('out'), res); else console.log('evalfile:', res);
    }
    if (arg('eval', false)) console.log('eval:', JSON.stringify(await r.P.ev(arg('eval'))));
    if (arg('heapprof', false)) {
      await r.P.ev(`triton.snap('opt-heap', 3)`); await r.P.S('HeapProfiler.collectGarbage'); await sleep(300); await r.P.S('HeapProfiler.collectGarbage');
      const { profile } = await r.P.S('HeapProfiler.stopSampling'), self = new Map(), incl = new Map();
      const walk = (n, stack) => { const k = `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber + 1}`, st = stack.includes(k) ? stack : [...stack, k];
        let tot = n.selfSize; self.set(k, (self.get(k) ?? 0) + n.selfSize); for (const c of n.children ?? []) tot += walk(c, st); if (st !== stack) incl.set(k, (incl.get(k) ?? 0) + tot); return tot; };
      const total = walk(profile.head, []), fmt = m => [...m].sort((a, b) => b[1] - a[1]).slice(0, 28).map(([k, v]) => `${(v / 1e6).toFixed(1).padStart(7)} MB  ${k}`).join('\n');
      console.log(`live JS heap by allocating function (sampled), total ${(total / 1e6).toFixed(0)} MB\n-- self\n${fmt(self)}\n-- inclusive, project files\n${fmt(new Map([...incl].filter(([k]) => /\.js:/.test(k) && !/three/.test(k))))}`);
    }
    if (arg('heap', false)) { // JS heap after a forced GC, typed-array/ArrayBuffer memory, and GPU-side counts
      await r.P.ev(`triton.snap('opt-heap', 3)`); await r.P.S('HeapProfiler.enable'); await r.P.S('HeapProfiler.collectGarbage'); await sleep(500); await r.P.S('HeapProfiler.collectGarbage');
      const h = await r.P.S('Runtime.getHeapUsage');
      console.log('heap after GC (MB): used', (h.usedSize / 1e6).toFixed(0), 'total', (h.totalSize / 1e6).toFixed(0), 'embedderHeap', ((h.embedderHeapUsedSize ?? 0) / 1e6).toFixed(0), 'backingStorage(ArrayBuffers)', ((h.backingStorageSize ?? 0) / 1e6).toFixed(0));
      console.log('gpu:', JSON.stringify(await r.P.ev(`(() => { const R = triton.renderer, o = { ...R.info.memory, programs: R.info.programs.length }; let tex = 0, geo = 0; const seenT = new Set(), seenG = new Set();
        const T = t => { if (!t?.isTexture || seenT.has(t)) return; seenT.add(t); const i = t.image; if (!i?.width) return; const bpp = t.isDepthTexture ? 4 : t.type === 1009 ? 4 : t.type === 1016 ? 8 : t.type === 1015 ? 16 : 4; tex += i.width * i.height * (i.depth || 1) * bpp * (t.generateMipmaps ? 1.333 : 1) * (t.isCubeTexture ? 6 : 1); };
        triton.scene.traverse(m => { const g = m.geometry; if (g && !seenG.has(g)) { seenG.add(g); for (const a of Object.values(g.attributes)) geo += (a.data?.array ?? a.array)?.byteLength ?? 0; if (g.index) geo += g.index.array?.byteLength ?? 0; }
          for (const mt of [m.material].flat()) if (mt) { for (const v of Object.values(mt)) T(v); for (const u of Object.values(mt.uniforms ?? {})) [u.value].flat().forEach(T); } });
        for (const u of Object.values(triton.U)) [u.value].flat().forEach(T);
        o.sceneTextureMB = +(tex / 1e6).toFixed(1); o.sceneGeometryMB = +(geo / 1e6).toFixed(1); o.textures2 = seenT.size; return o; })()`)));
    }
    if (r.profile) console.log(summarizeProfile(r.profile));
    if (arg('bench', false)) {
      await r.P.ev(`triton.setQuality('high'), triton.snap('opt-bench-warm', 2)`);
      for (const [name, ll] of Object.entries(SPOTS)) {
        const res = await r.P.ev(`(async () => { ${ll ? `stanford.go(${ll[0]}, ${ll[1]});` : ''} await triton.snap('opt-${name}', 40); return triton.bench(60); })()`);
        const lay = await r.P.ev(`(() => { const L = stanford.layers, o = {}; const base = triton.bench(30).ms;
          for (const [k, v] of Object.entries(L)) { const a = [v].flat().filter(x => x && 'visible' in x); const was = a.map(x => x.visible); a.forEach(x => x.visible = false);
            o[k] = +(base - triton.bench(30).ms).toFixed(2); a.forEach((x, i) => x.visible = was[i]); } return o; })()`);
        console.log('bench', name, JSON.stringify(res), 'layer savings ms', JSON.stringify(lay));
      }
    }
    if (arg('hitch', false)) {
      const h = await r.P.ev(`(async () => { const o = []; for (let i = 0; i < 6; i++) { const p = stanford.pos; p.x += 60; await triton.snap('opt-hitch', 1);
        const t0 = performance.now(); triton.bench(1); o.push(+(performance.now() - t0).toFixed(1)); } return o; })()`);
      console.log('frame ms after each 60 m step (includes ground repaint when a tile is crossed):', h);
    }
  }
  await r.P.close();
}
const med = k => out.map(o => o[k]).sort((a, b) => a - b)[out.length >> 1];
console.log('runs:', out, 'median firstFrame', med('firstFrame'), 'transferKB', med('transferKB'));
cleanup(); process.exit(0);
