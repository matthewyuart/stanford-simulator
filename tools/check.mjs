// The safety net: everything that must hold before a change goes live. `npm run check` (CI runs the same thing).
//   1. every source file parses          2. the public build succeeds and is complete
//   3. the worker runs locally: page, files, multiplayer room, chat, leaderboard (tools/mp_smoke.mjs)
//   4. the game starts in a real (headless) browser with no script errors (tools/boot_check.mjs)
//   node tools/check.mjs [--fast]   (--fast: steps 1 and 2 only, a few seconds)
import { spawn, spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import net from 'node:net';
const fast = process.argv.includes('--fast'), t0 = Date.now();
let failed = 0;
const step = (name, ok, extra = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${extra ? '  ' + extra : ''}`); if (!ok) failed++; return ok; };
const run = (cmd, args, opts = {}) => spawnSync(cmd, args, { encoding: 'utf8', ...opts });
const tail = (s, n = 25) => String(s ?? '').trim().split('\n').slice(-n).join('\n');

// 1. syntax
const files = [...readdirSync('src').filter(f => f.endsWith('.js')).map(f => 'src/' + f), ...readdirSync('worker').filter(f => f.endsWith('.js')).map(f => 'worker/' + f),
  ...readdirSync('tools').filter(f => f.endsWith('.mjs')).map(f => 'tools/' + f)];
const bad = files.map(f => [f, run(process.execPath, ['--check', f])]).filter(([, r]) => r.status !== 0);
step(`${files.length} source files parse`, !bad.length, bad.map(([f, r]) => `\n${f}\n${tail(r.stderr, 6)}`).join(''));

// 2. build
const b = run(process.execPath, ['tools/build.mjs']);
if (step('public build', b.status === 0, b.status === 0 ? '' : '\n' + tail(b.stdout + b.stderr))) {
  const html = existsSync('dist/index.html') ? readFileSync('dist/index.html', 'utf8') : '';
  const refs = [...html.matchAll(/(?:src|href)="((?:assets|data)\/[^"]+)"/g)].map(m => m[1].split('?')[0]);
  const gone = refs.filter(r => !existsSync('dist/' + r));
  step(`page links ${refs.length} files, all built`, refs.length > 5 && !gone.length, gone.join(', '));
  let pack = []; try { pack = Object.keys(JSON.parse(readFileSync('dist/data/pack/manifest.json', 'utf8')).files ?? {}); } catch {}
  const data = readdirSync('dist/data/pack'), empty = data.filter(f => statSync('dist/data/pack/' + f).size < 50);
  step(`campus data present (${data.length} files)`, data.length >= 6 && !empty.length && pack.every(f => data.includes(f)), empty.join(', '));
  step('no lab or dev code in the build', !/labs\//.test(html) && !readdirSync('dist').includes('labs'));
}

// 3 + 4. the real thing, locally
if (!fast && !failed) {
  const port = await new Promise(res => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
  const base = `http://localhost:${port}`;
  const dev = spawn('npx', ['wrangler', 'dev', '--port', String(port), '--host', `localhost:${port}`, '--upstream-protocol', 'http', '--inspector-port', '0',
    '--persist-to', '.wrangler/check-state', '--var', 'DEV_AUTH:1', '--var', 'SESSION_SECRET:check-only-not-a-real-secret-0123456789'],
    { stdio: ['ignore', 'pipe', 'pipe'], detached: true, env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' } });
  let log = ''; dev.stdout.on('data', d => { log += d; }); dev.stderr.on('data', d => { log += d; });
  const stop = () => { try { process.kill(-dev.pid, 'SIGTERM'); } catch {} };
  process.on('exit', stop); process.on('SIGINT', () => { stop(); process.exit(130); });
  let up = false;
  for (let i = 0; i < 90 && !up && dev.exitCode == null; i++) { await new Promise(r => setTimeout(r, 1000)); up = await fetch(base + '/api/mp/status').then(r => r.ok, () => false); }
  if (step('worker starts locally', up, up ? '' : '\n' + tail(log))) {
    const s = run(process.execPath, ['tools/mp_smoke.mjs', base], { timeout: 180000 });
    const fails = String(s.stdout).split('\n').filter(l => l.startsWith('FAIL'));
    step('multiplayer, chat, limits and leaderboard', s.status === 0, s.status === 0 ? '' : '\n' + (fails.join('\n') || tail(s.stdout + s.stderr)));
    const slow = !!process.env.CI; // GitHub's machines: two cores, no GPU. There the game is opened phone-sized (smaller textures), with more time
    const g = run(process.execPath, ['tools/boot_check.mjs', base, slow ? '720' : '300', ...(slow ? ['--phone'] : [])], { timeout: slow ? 900000 : 400000, stdio: ['ignore', 'inherit', 'inherit'] });
    step('game starts in a browser', g.status === 0, g.status === 0 ? '' : `(exit ${g.status ?? g.signal})`);
  }
  stop();
}
console.log(`\n${failed ? `${failed} check${failed > 1 ? 's' : ''} failed: do not deploy` : 'all checks passed'} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
process.exit(failed ? 1 : 0);
