// Does the game start? Opens the page in headless Chromium (software WebGL, so it runs on CI machines with no GPU),
// waits for the world to build and the title menu to appear, and fails on any script error.
//   node tools/boot_check.mjs [http://localhost:8787] [timeout seconds]
import { chromium } from 'playwright';
const base = (process.argv[2] ?? 'http://localhost:8787').replace(/\/$/, ''), limit = (+process.argv[3] || 240) * 1000, t0 = Date.now();
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
const errors = [], missing = [];
page.on('pageerror', e => errors.push(String(e.message ?? e)));
page.on('response', r => { if (r.status() >= 400 && new URL(r.url()).origin === base) missing.push(`${r.status()} ${new URL(r.url()).pathname}`); });
let ok = false, why = '';
try {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded', timeout: 30000 });
  // started: the app shell is up, the world has built (the player has a position) and the loader has handed over to the menu
  await page.waitForFunction(() => !!window.triton?.bench && !!window.stanford?.pos && !!window.triton?.ui, null, { timeout: limit, polling: 500 });
  const r = await page.evaluate(async () => { // then into the game itself for a few frames
    triton.ui.play(); for (let i = 0; i < 20; i++) await new Promise(f => requestAnimationFrame(f));
    const p = stanford.pos; return { inGame: document.body.classList.contains('in-game'), pos: [p.x, p.y, p.z].every(Number.isFinite), gl: triton.renderer.getContext().getError() };
  });
  ok = r.inGame && r.pos && r.gl === 0 && !errors.length; why = JSON.stringify(r);
} catch (e) { why = String(e.message ?? e).split('\n')[0]; }
await browser.close();
const secs = ((Date.now() - t0) / 1000).toFixed(0);
if (missing.length) console.log('missing files:', [...new Set(missing)].join(', '));
if (errors.length) console.log('script errors:\n  ' + errors.slice(0, 8).join('\n  '));
console.log(`${ok && !missing.length ? 'ok  ' : 'FAIL'} game starts in a browser (${secs} s) ${why}`);
process.exit(ok && !missing.length ? 0 : 1);
