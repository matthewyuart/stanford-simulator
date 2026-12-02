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
  entryPoints: [at('src/stanford.js'), at('src/world.js')], outdir: at('dist/assets'), absWorkingDir: ROOT, bundle: true, splitting: true, format: 'esm', target: 'es2022',
  minify: true, legalComments: 'none', metafile: true, entryNames: '[name]-[hash]', chunkNames: '[name]-[hash]', plugins: [resolver], logLevel: 'warning',
});
const outputs = Object.entries(js.metafile.outputs).filter(([f]) => f.endsWith('.js')).map(([f, m]) => ({ url: path.relative(at('dist'), at(f)), entry: !!m.entryPoint, from: m.entryPoint, imports: m.imports.filter(i => !i.external && i.kind === 'import-statement').map(i => path.relative(at('dist'), at(i.path))) }));
const worldEntry = outputs.find(o => o.from === 'src/world.js'), worldOnly = new Set([worldEntry.url]); // the globe page (world/index.html) and nothing the game needs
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
  ...outputs.filter(o => !/^assets\/dev-/.test(o.url) && !worldOnly.has(o.url)).map(o => `<link rel="modulepreload" href="${o.url}">`), // dev-*: the empty local-only stub
  `<script type="module" src="${entry}"></script>`,
].join('\n'));
html = html.replace(/href="(data\/pack\/[^"]+)"/g, `href="$1?v=${dataV}"`);
fs.writeFileSync(at('dist/index.html'), html);
fs.mkdirSync(at('dist/og'), { recursive: true }); // link previews: og:image / og:video in index.html (cut from exports/title-shots)
for (const f of ['preview.jpg', 'preview.mp4']) fs.copyFileSync(at('og', f), at('dist/og', f));

// ---- the campus world (stanfordsimulator.com/world): its page, the land outlines, the campus registry, the downloadable skill
const landB = fs.readFileSync(at('data/world/land-50m.json')), landV = hash(landB);
fs.mkdirSync(at('dist/data/world'), { recursive: true }); fs.mkdirSync(at('dist/world')); fs.mkdirSync(at('dist/skill'));
fs.writeFileSync(at('dist/data/world/land-50m.json'), landB);
const reg = JSON.parse(fs.readFileSync(at('data/world/campuses.json'), 'utf8'));
if (!Array.isArray(reg.campuses) || reg.campuses.some(c => !c.id || !c.university || !Number.isFinite(c.lat) || !Number.isFinite(c.lon))) throw new Error('data/world/campuses.json: every campus needs id, university, lat, lon');
fs.writeFileSync(at('dist/data/world/campuses.json'), JSON.stringify(reg));
const worldPreload = (o => [o.url, ...o.imports])(worldEntry);
let whtml = fs.readFileSync(at('world/index.html'), 'utf8').replace(/<!-- dev:start[\s\S]*?<!-- dev:end -->/, [
  `<link rel="stylesheet" href="/${cssUrl}">`,
  `<script>globalThis.__worldV=${JSON.stringify(landV)}</script>`,
  ...worldPreload.slice(1).map(u => `<link rel="modulepreload" href="/${u}">`),
  `<script type="module" src="/${worldEntry.url}"></script>`,
].join('\n'));
fs.writeFileSync(at('dist/world/index.html'), whtml);
{ // the downloadable skills (stored zips, no compression library needed), plus their SKILL.md to read online:
  //   campus-simulator.zip  skill/campus-simulator/ + the landmark workflow as references/landmarks.md
  //   campus-landmarks.zip  skill/campus-landmarks/ on its own (one source: both zips read the same file)
  const walk = p => fs.readdirSync(p, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(p, e.name)) : [path.join(p, e.name)]);
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = b => { let c = ~0; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (~c) >>> 0; };
  const zip = entries => { // [[name, Buffer]]
    const parts = [], dir = []; let off = 0;
    for (const [n, data] of entries) {
      const name = Buffer.from(n), c = crc(data);
      const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(0x21, 10); h.writeUInt16LE(0x5b81, 12);
      h.writeUInt32LE(c, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(name.length, 26);
      const d = Buffer.alloc(46); d.writeUInt32LE(0x02014b50, 0); d.writeUInt16LE(20, 4); d.writeUInt16LE(20, 6); d.writeUInt16LE(0x0800, 8); d.writeUInt16LE(0x21, 12); d.writeUInt16LE(0x5b81, 14);
      d.writeUInt32LE(c, 16); d.writeUInt32LE(data.length, 20); d.writeUInt32LE(data.length, 24); d.writeUInt16LE(name.length, 28); d.writeUInt32LE(off, 42);
      parts.push(h, name, data); dir.push(d, name); off += 30 + name.length + data.length;
    }
    const cd = Buffer.concat(dir), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
    return Buffer.concat([...parts, cd, end]);
  };
  const folder = (dir, as) => walk(dir).sort().map(f => [as + '/' + path.relative(dir, f).split(path.sep).join('/'), fs.readFileSync(f)]);
  const SIM = at('skill/campus-simulator'), LM = at('skill/campus-landmarks'), lm = fs.readFileSync(path.join(LM, 'SKILL.md'));
  fs.writeFileSync(at('dist/skill/campus-simulator.zip'), zip([...folder(SIM, 'campus-simulator'), ['campus-simulator/references/landmarks.md', lm]]));
  fs.writeFileSync(at('dist/skill/campus-landmarks.zip'), zip(folder(LM, 'campus-landmarks')));
  fs.copyFileSync(path.join(SIM, 'SKILL.md'), at('dist/skill/SKILL.md'));
  fs.writeFileSync(at('dist/skill/campus-landmarks.md'), lm);
  // campus-toolkit.zip: toolkit/ (the runnable starter: data script, engine, example landmark), minus local output
  const TK = at('toolkit'), skip = /(^|\/)(\.snaps|__pycache__|node_modules|\.DS_Store)(\/|$)|^data\/(?!sample\.json$)/;
  if (fs.existsSync(path.join(TK, 'README.md'))) fs.writeFileSync(at('dist/skill/campus-toolkit.zip'), zip(folder(TK, 'campus-toolkit').filter(([n]) => !skip.test(n.slice('campus-toolkit/'.length)))));
}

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
/data/world/campuses.json
  Cache-Control: public, max-age=300
/skill/*
  Cache-Control: public, max-age=300
/og/*
  Cache-Control: public, max-age=86400
`);
fs.writeFileSync(at('dist/_redirects'), [ // short links to share: stanfordsimulator.com/skill downloads the skill
  '/stanford.html / 301', '/skill /skill/campus-simulator.zip 302', '/skill/ /skill/campus-simulator.zip 302', '/landmarks /skill/campus-landmarks.zip 302', '/toolkit /skill/campus-toolkit.zip 302', '',
].join('\n'));
fs.writeFileSync(at('dist/robots.txt'), 'User-agent: *\nAllow: /\n');

// ---- nothing local-only leaves this machine
const files = (d => { const walk = p => fs.readdirSync(p, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(p, e.name)) : [path.join(p, e.name)]); return walk(d).map(f => path.relative(d, f)); })(OUT);
const ALLOWED = /^(index\.html|world\/index\.html|data\/world\/(land-50m|campuses)\.json|skill\/(campus-simulator\.zip|campus-landmarks\.zip|campus-toolkit\.zip|campus-landmarks\.md|SKILL\.md)|_headers|_redirects|robots\.txt|og\/preview\.(jpg|mp4)|assets\/[\w.-]+-[\w]+\.(js|css)|data\/pack\/[\w.-]+)$/;
const BANNED = /grasslab|treelab|fountainlab|GoogleCloudAuth|tiles3d|3d-tiles|__foliage|__fountains|skyPanel/;
const bad = files.filter(f => !ALLOWED.test(f) || (/\.(js|css|html)$/.test(f) && BANNED.test(fs.readFileSync(path.join(OUT, f), 'utf8'))));
if (bad.length) { console.error('LOCAL-ONLY CONTENT IN dist/:', bad); fs.rmSync(OUT, { recursive: true, force: true }); process.exit(1); }

// ---- budget
let raw = 0, wire = 0; const rows = [];
for (const f of files) {
  const b = fs.readFileSync(path.join(OUT, f)), text = /\.(js|css|html)$/.test(f), w = text ? brotliCompressSync(b).length : b.length;
  raw += b.length; if (!f.startsWith('_') && !f.startsWith('og/') && f !== 'robots.txt') wire += w; rows.push([w, f]);
}
rows.sort((a, b) => b[0] - a[0]);
for (const [w, f] of rows.slice(0, 12)) console.log(`${(w / 1024).toFixed(0).padStart(7)} KB  ${f}`);
console.log(`${files.length} files in dist/, ${(wire / 1e6).toFixed(2)} MB over the wire (brotli for text; data/pack is already gzip), data v=${dataV}`);
