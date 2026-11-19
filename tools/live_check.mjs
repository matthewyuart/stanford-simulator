// Is the live site healthy? Run right after a deploy; the deploy workflow rolls back if this fails.
//   node tools/live_check.mjs [https://stanfordsimulator.com]
const base = (process.argv[2] ?? 'https://stanfordsimulator.com').replace(/\/$/, '');
const get = (p, ms = 20000) => fetch(base + p, { signal: AbortSignal.timeout(ms), headers: { 'cache-control': 'no-cache' } });
async function once() {
  const out = [];
  const page = await get('/'); const html = await page.text();
  if (!page.ok || !html.includes('<title>Stanford Simulator</title>')) out.push(`page ${page.status}`);
  const refs = [...new Set([...html.matchAll(/(?:src|href)="((?:assets|data)\/[^"]+)"/g)].map(m => m[1]))];
  if (refs.length < 6) out.push(`page links only ${refs.length} files`);
  const man = await get('/data/pack/manifest.json').then(r => r.json()).catch(() => null);
  if (!man?.files) out.push('no data manifest');
  const all = [...refs, ...Object.keys(man?.files ?? {}).map(f => 'data/pack/' + f)];
  const res = await Promise.all(all.map(f => get('/' + f).then(async r => { const n = (await r.arrayBuffer()).byteLength; return r.ok && n > 50 ? null : `${f} ${r.status} ${n}B`; }, e => `${f} ${e.name}`)));
  out.push(...res.filter(Boolean));
  const st = await get('/api/mp/status').then(r => r.json()).catch(() => null); if (st?.ok !== true) out.push('api status');
  const hop = await get('/api/hop?mode=regular').then(r => r.json()).catch(() => null); if (!Array.isArray(hop?.times)) out.push('leaderboard');
  const welcome = await new Promise(res => { // the multiplayer room answers
    const ws = new WebSocket(base.replace(/^http/, 'ws') + '/api/mp/ws?room=campus&name=Deploy%20check'), t = setTimeout(() => { ws.close(); res(false); }, 15000);
    ws.onmessage = e => { if (typeof e.data === 'string' && e.data.includes('"welcome"')) { clearTimeout(t); ws.close(); res(true); } };
    ws.onerror = () => { clearTimeout(t); res(false); };
  });
  if (!welcome) out.push('multiplayer room');
  return { out, files: all.length };
}
let last;
for (let i = 1; i <= 4; i++) { // a new version takes a few seconds to reach every Cloudflare location
  try { last = await once(); } catch (e) { last = { out: [String(e.message ?? e)], files: 0 }; }
  if (!last.out.length) { console.log(`ok   ${base} is healthy: page, ${last.files} files, api, leaderboard, multiplayer room`); process.exit(0); }
  console.log(`try ${i}: ${last.out.join('; ')}`); await new Promise(r => setTimeout(r, 15000));
}
console.log(`FAIL ${base} is not healthy`); process.exit(1);
