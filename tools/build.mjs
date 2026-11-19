#!/usr/bin/env node
// Public build: node tools/build.mjs [--no-repack]   writes dist/, which is what Cloudflare (or any static host) serves.
//   1. re-packs data/pack if a source is newer (tools/pack_data.py)
//   2. bundles src/ with esbuild: minified, code-split, content-hashed, so assets can be cached forever
//   3. writes the page, caching and security headers
//   4. refuses to finish if anything local-only reached dist/
// Nothing is copied by default: dist/ holds exactly what this script writes. Labs and tools/ are never in it, and
// src/stanford.js's import of labs/dev.js is replaced by an empty stub.
import { build, transform } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { brotliCompressSync } from 'node:zlib';

const ROOT = path.resolve(import.meta.dirname, '..'), OUT = path.join(ROOT, 'dist');
const at = (...p) => path.join(ROOT, ...p), hash = b => createHash('sha256').update(b).digest('hex').slice(0, 10);

// ---- data
const manifest = () => JSON.parse(fs.readFileSync(at('data/pack/manifest.json'), 'utf8'));
const newer = Object.entries(manifest().sources ?? {}).filter(([s, t]) => fs.existsSync(at('data', s)) && fs.statSync(at('data', s)).mtimeMs / 1000 > t + 1).map(([s]) => s);
// file times mean nothing on a fresh clone (GitHub, a new contributor): there every source looks newer. The committed pack
// belongs to the committed sources, so only a source that differs from the last commit makes the pack stale.
const edited = () => { try { return execFileSync('git', ['status', '--porcelain', '--', ...newer.map(s => 'data/' + s)], { cwd: ROOT, encoding: 'utf8' }).trim() !== ''; } catch { return true; } };
const stale = newer.length > 0 && edited();
if (stale && !process.argv.includes('--no-repack')) {
  console.log('data/pack is stale: re-packing');
  execFileSync('python3', [at('tools/pack_data.py')], { stdio: 'inherit', cwd: ROOT });
}
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(at('dist/data/pack'), { recursive: true }); fs.mkdirSync(at('dist/assets'));
const dataHash = createHash('sha256');
for (const f of fs.readdirSync(at('data/pack')).sort()) {
  let b = fs.readFileSync(at('data/pack', f));
  if (f === 'manifest.json') { const m = JSON.parse(b); delete m.sources; delete m.generated; b = Buffer.from(JSON.stringify(m)); } // no build paths or times in public
  dataHash.update(f).update(b);
  fs.writeFileSync(at('dist/data/pack', f), b);
}
const dataV = dataHash.digest('hex').slice(0, 10);

// ---- code
const resolver = {
  name: 'stanford',
  setup(b) {
    b.onResolve({ filter: /^three$/ }, () => ({ path: at('vendor/three/three.module.min.js') }));
    b.onResolve({ filter: /^three\/(addons|examples\/jsm)\// }, a => ({ path: at('vendor/three/addons', a.path.replace(/^three\/(addons|examples\/jsm)\//, '')) }));
    b.onResolve({ filter: /labs\// }, a => ({ path: a.path, namespace: 'local-only' })); // the public build never contains labs/
    b.onLoad({ filter: /.*/, namespace: 'local-only' }, () => ({ contents: 'export const devTools = () => {};', loader: 'js' }));
  },
};
const js = await build({
  entryPoints: [at('src/stanford.js')], outdir: at('dist/assets'), absWorkingDir: ROOT, bundle: true, splitting: true, format: 'esm', target: 'es2022',
  minify: true, legalComments: 'none', metafile: true, entryNames: '[name]-[hash]', chunkNames: '[name]-[hash]', plugins: [resolver], logLevel: 'warning',
});
const outputs = Object.entries(js.metafile.outputs).filter(([f]) => f.endsWith('.js')).map(([f, m]) => ({ url: path.relative(at('dist'), at(f)), entry: !!m.entryPoint }));
const entry = path.relative(at('dist'), at(Object.entries(js.metafile.outputs).find(([, m]) => m.entryPoint === 'src/stanford.js')[0])); // the page's script (dynamic-import chunks are entry points too)

const css = (await transform(fs.readFileSync(at('src/fonts.css'), 'utf8') + fs.readFileSync(at('src/hud.css'), 'utf8'), { loader: 'css', minify: true })).code;
const cssUrl = `assets/app-${hash(css)}.css`;
fs.writeFileSync(at('dist', cssUrl), css);

// ---- page
let html = fs.readFileSync(at('index.html'), 'utf8');
html = html.replace(/<!-- dev:start[\s\S]*?<!-- dev:end -->/, [
  '<meta name="mp" content="1">', // src/net.js: this page may have the multiplayer worker behind it
  `<link rel="stylesheet" href="${cssUrl}">`,
  `<script>globalThis.__dataV=${JSON.stringify(dataV)}</script>`,
  ...outputs.filter(o => !/^assets\/dev-/.test(o.url)).map(o => `<link rel="modulepreload" href="${o.url}">`), // dev-*: the empty local-only stub
  `<script type="module" src="${entry}"></script>`,
].join('\n'));
html = html.replace(/href="(data\/pack\/[^"]+)"/g, `href="$1?v=${dataV}"`);
fs.writeFileSync(at('dist/index.html'), html);

// ---- hosting rules (Cloudflare reads these; Vercel ignores them)
fs.writeFileSync(at('dist/_headers'), `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  X-Frame-Options: SAMEORIGIN
  Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self' https://api.open-meteo.com; worker-src 'self' blob:; base-uri 'none'; form-action 'none'
/assets/*
  Cache-Control: public, max-age=31536000, immutable
/data/pack/*
  Cache-Control: public, max-age=31536000, immutable
`);
fs.writeFileSync(at('dist/_redirects'), '/stanford.html / 301\n');
fs.writeFileSync(at('dist/robots.txt'), 'User-agent: *\nAllow: /\n');

// ---- nothing local-only leaves this machine
const files = (d => { const walk = p => fs.readdirSync(p, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(p, e.name)) : [path.join(p, e.name)]); return walk(d).map(f => path.relative(d, f)); })(OUT);
const ALLOWED = /^(index\.html|_headers|_redirects|robots\.txt|assets\/[\w.-]+-[\w]+\.(js|css)|data\/pack\/[\w.-]+)$/;
const BANNED = /grasslab|treelab|fountainlab|GoogleCloudAuth|tiles3d|3d-tiles|__foliage|__fountains|skyPanel/;
const bad = files.filter(f => !ALLOWED.test(f) || (/\.(js|css|html)$/.test(f) && BANNED.test(fs.readFileSync(path.join(OUT, f), 'utf8'))));
if (bad.length) { console.error('LOCAL-ONLY CONTENT IN dist/:', bad); fs.rmSync(OUT, { recursive: true, force: true }); process.exit(1); }

// ---- budget
let raw = 0, wire = 0; const rows = [];
for (const f of files) {
  const b = fs.readFileSync(path.join(OUT, f)), text = /\.(js|css|html)$/.test(f), w = text ? brotliCompressSync(b).length : b.length;
  raw += b.length; if (!f.startsWith('_') && f !== 'robots.txt') wire += w; rows.push([w, f]);
}
rows.sort((a, b) => b[0] - a[0]);
for (const [w, f] of rows.slice(0, 12)) console.log(`${(w / 1024).toFixed(0).padStart(7)} KB  ${f}`);
console.log(`${files.length} files in dist/, ${(wire / 1e6).toFixed(2)} MB over the wire (brotli for text; data/pack is already gzip), data v=${dataV}`);
