// Stanford world data loader. Fetches the compact pack (data/pack/, written by tools/pack_data.py) and decodes it
// into exactly the structures stanford.js builds from the raw files:
//   data (stanford.json), dtmMeta/dtmBuf + outMeta/outBuf (meta JSON + ArrayBuffer of absolute float32 heights),
//   LIDAR (buildings.json), LIDAR_TREES ([[x, z, h, crown]]), ROOFS ({ idx, f: Float32Array }), STYLES (Map id -> entry).
// Pack files are gzip and are inflated here with DecompressionStream, so they transfer compressed from any static
// host. `?rawdata` in the page URL (or a missing pack) loads the original files instead.
// Progress: onProgress(fraction 0..1) as bytes arrive. performance marks/measures are prefixed 'data:'.

const V = globalThis.__dataV ? `?v=${globalThis.__dataV}` : ''; // the deployed page sets this (tools/build.mjs), so data files can be cached forever
const FILES = ['world.json.gz', 'dtm.tpk.gz', 'dtm_outer.tpk.gz', 'trees.tpk.gz', 'roofs.tpk.gz'], BOOT = 'boot.tpk.gz';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const mark = (n, start) => { try { start ? performance.measure(n, start) : performance.mark(n); } catch {} };

// fetch with retries (a dropped connection is retried rather than silently skipped); streams bytes to onBytes
async function fetchBytes(url, onBytes, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url);
      if (!r.ok) return null;
      const reader = r.body.getReader(), parts = [];
      let n = 0, first = true, gz = false;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (first) { gz = value[0] === 0x1f && value[1] === 0x8b; first = false; } // a host may already have decoded it
        parts.push(value); n += value.length; onBytes?.(value.length);
      }
      const blob = new Blob(parts);
      return gz ? await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : await blob.arrayBuffer();
    } catch (e) { if (i === tries - 1) { console.warn('failed to load', url, e); return null; } await sleep(300 * (i + 1)); }
  }
  return null;
}

// .tpk container: 'TPK1' | u32 header length | JSON {meta, arrays} | 8-aligned typed arrays (optionally byte-shuffled)
const TYPED = { i8: Int8Array, u8: Uint8Array, i16: Int16Array, u16: Uint16Array, i32: Int32Array, u32: Uint32Array, f32: Float32Array, f64: Float64Array };
function readTpk(buf) {
  const u8 = new Uint8Array(buf), dv = new DataView(buf);
  if (String.fromCharCode(...u8.subarray(0, 4)) !== 'TPK1') throw new Error('not a TPK1 pack');
  const hl = dv.getUint32(4, true), head = JSON.parse(new TextDecoder().decode(u8.subarray(8, 8 + hl))), base = 8 + hl, A = {};
  for (const a of head.arrays) {
    const T = TYPED[a.type], sz = T.BYTES_PER_ELEMENT, src = u8.subarray(base + a.off, base + a.off + a.n * sz);
    if (a.shuffle) { // byte planes back to interleaved little-endian elements
      const out = new Uint8Array(a.n * sz);
      for (let b = 0; b < sz; b++) { const p = src.subarray(b * a.n, (b + 1) * a.n); for (let i = 0, o = b; i < a.n; i++, o += sz) out[o] = p[i]; }
      A[a.name] = new T(out.buffer);
    } else A[a.name] = new T(buf.slice(base + a.off, base + a.off + a.n * sz));
  }
  return { meta: head.meta, A };
}

// ground grid: integer cm, MED (LOCO-I) predictor, int8 residuals with int32 escapes -> absolute float32 metres
function decodeGrid(buf) {
  const { meta, A: { r, esc } } = readTpk(buf), { nx, nz } = meta, N = nx * nz, Q = new Int32Array(N), F = new Float32Array(N);
  let e = 0;
  for (let j = 0, k = 0; j < nz; j++) for (let i = 0; i < nx; i++, k++) {
    let p;
    if (j === 0) p = i === 0 ? 0 : Q[k - 1];
    else if (i === 0) p = Q[k - nx];
    else {
      const a = Q[k - 1], b = Q[k - nx], c = Q[k - nx - 1], mx = a > b ? a : b, mn = a > b ? b : a;
      p = c >= mx ? mn : c <= mn ? mx : a + b - c;
    }
    const v = r[k] === -128 ? esc[e++] : r[k];
    Q[k] = p + v; F[k] = Q[k] / 100;
  }
  const { enc, q, max_err_m, ...m } = meta;
  return { meta: m, buf: F.buffer };
}

function decodeTrees(buf) {
  const { meta: { n }, A: { x, z, dh, c } } = readTpk(buf), out = new Array(n);
  for (let i = 0, h = 0; i < n; i++) { h += dh[i]; out[i] = [x[i] + 0.5, z[i] + 0.5, h / 10, c[i] / 10]; }
  return out;
}

function decodeRoofs(buf) {
  const { meta: { nv }, A: { bnv, bnu, bnn, vx, vy, vz, ix, nt, ni } } = readTpk(buf), f = new Float32Array(nv * 6);
  let vo = 0, io = 0, no = 0, nio = 0, o = 0;
  const V = new Float64Array(3 * 65536), Nt = new Float64Array(3 * 256);
  for (let b = 0; b < bnv.length; b++) {
    let px = 0, py = 0, pz = 0;
    for (let u = 0; u < bnu[b]; u++, vo++) { px += vx[vo]; py += vy[vo]; pz += vz[vo]; V[u * 3] = px / 100; V[u * 3 + 1] = py / 100; V[u * 3 + 2] = pz / 100; }
    for (let t = 0; t < bnn[b]; t++, no++) { // 16-bit octahedral normals
      let X = nt[no * 2] / 65535 * 2 - 1, Z = nt[no * 2 + 1] / 65535 * 2 - 1; const Y = 1 - Math.abs(X) - Math.abs(Z), s = Math.max(-Y, 0);
      X += X >= 0 ? -s : s; Z += Z >= 0 ? -s : s; const L = Math.hypot(X, Y, Z);
      Nt[t * 3] = X / L; Nt[t * 3 + 1] = Y / L; Nt[t * 3 + 2] = Z / L;
    }
    for (let k = 0, m = 0; k < bnv[b]; k++, o++) {
      const h = ix[io++], vi = h === 0 ? m++ : m - h, ti = ni[nio + ((k / 3) | 0)];
      f[o * 6] = V[vi * 3]; f[o * 6 + 1] = V[vi * 3 + 1]; f[o * 6 + 2] = V[vi * 3 + 2];
      f[o * 6 + 3] = Nt[ti * 3]; f[o * 6 + 4] = Nt[ti * 3 + 1]; f[o * 6 + 5] = Nt[ti * 3 + 2];
    }
    nio += bnv[b] / 3;
  }
  return f;
}

const undelta = a => { for (let i = 1; i < a.length; i++) a[i] += a[i - 1]; return a; };

function stylesMap(s) { const M = new Map(); for (const [id, i] of s.ids) M.set(id, s.list[i]); return M; }

// On a dev server the raw sources sit next to the pack and other tools keep re-baking them: if any source is newer
// than the pack, load the raw files (correct, just bigger) and say so. Deployed builds don't ship the sources.
async function stale(base, man) {
  const dev = typeof location === 'undefined' || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  if (!dev || !man.sources) return false;
  const newer = (await Promise.all(Object.entries(man.sources).map(async ([src, t]) => {
    const r = await fetch(base + src, { method: 'HEAD', cache: 'no-cache' }).catch(() => null), lm = r?.ok && Date.parse(r.headers.get('last-modified'));
    return lm && lm / 1000 > t + 1 ? src : null;
  }))).filter(Boolean);
  if (newer.length) console.warn(`data/pack is older than ${newer.join(', ')}: loading raw data. Run python3 tools/pack_data.py`);
  return newer.length > 0;
}

async function loadPack(base, onProgress) {
  // the pack files start downloading at once (stanford.html preloads them too); manifest and staleness check run alongside
  let got = 0, total = 0; const tick = n => { got += n; if (total) onProgress?.(Math.min(1, got / total)); };
  mark('data:fetch-start');
  const files = FILES.map(f => fetchBytes(base + 'pack/' + f + V, tick));
  const man = await fetch(base + 'pack/manifest.json' + V, { cache: V ? 'default' : 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null);
  if (!man || await stale(base, man)) return null;
  // boot.tpk.gz (tools/bake_boot.mjs): answers worked out ahead of time. Optional: only fetched when the manifest lists it.
  const boot = man.files[BOOT] ? fetchBytes(base + 'pack/' + BOOT + V, tick) : null;
  total = [...FILES, BOOT].reduce((s, f) => s + (man.files[f]?.bytes ?? 0), 0); tick(0);
  const bufs = await Promise.all(files);
  mark('data:fetch', 'data:fetch-start');
  if (bufs.some(b => !b)) return null;
  mark('data:decode-start');
  const [world, dtm, outer, trees, roofs] = bufs, W = JSON.parse(new TextDecoder().decode(world));
  const GI = decodeGrid(dtm), GO = decodeGrid(outer);
  const out = {
    data: W.data, dtmMeta: GI.meta, dtmBuf: GI.buf, outMeta: GO.meta, outBuf: GO.buf, LIDAR: W.lidar,
    LIDAR_TREES: decodeTrees(trees), ROOFS: { idx: W.roofIdx, f: decodeRoofs(roofs) }, STYLES: stylesMap(W.styles), source: 'pack',
  };
  try { const b = boot && await boot; if (b) { const { meta, A } = readTpk(b); out.BOOT = { coplanar: { sig: meta.coplanar, src: undelta(A.src), tri: undelta(A.tri), len: A.len, ref: A.ref, dist: A.dist } }; } } catch (e) { console.warn('boot bake unreadable', e); }
  mark('data:decode', 'data:decode-start');
  return out;
}

// The original files, decoded the way stanford.js always did (for ?rawdata, a missing pack, and pack verification).
export async function loadRaw(base = 'data/', onProgress) {
  const n = 13; let k = 0; const step = () => onProgress?.(++k / n);
  const get = async (u, as) => { const r = await fetch(base + u).catch(() => null); const v = r?.ok ? await r[as]() : null; step(); return v; };
  const json = u => get(u, 'json'), bin = u => get(u, 'arrayBuffer');
  mark('data:fetch-start');
  const Z = ['core', 'north_west', 'south_east'];
  const [data, dtmMeta, dtmBuf, outMeta, outBuf, LIDAR, LIDAR_TREES, ridx, rbin, ...st] = await Promise.all([
    json('stanford.json'), json('lidar/dtm.json'), bin('lidar/dtm.bin'), json('lidar/dtm_outer.json'), bin('lidar/dtm_outer.bin'),
    json('lidar/buildings.json'), json('lidar/trees.json'), json('stanford-roofs.json'), bin('stanford-roofs.bin'),
    ...Z.map(f => json(`styles/${f}.json`)), ...Z.map(f => json(`styles/${f}-archetypes.json`)),
  ]);
  mark('data:fetch', 'data:fetch-start');
  const STYLES = new Map();
  for (const list of st.slice(0, 3)) for (const e of Array.isArray(list) ? list : []) for (const id of e.ids ?? [e.id]) if (id) STYLES.set(id, e);
  for (const doc of st.slice(3)) for (const a of doc?.archetypes ?? (Array.isArray(doc) ? doc : [])) for (const [id, m] of Object.entries(a.members ?? {})) {
    if (STYLES.has(id)) continue;
    const v = a.variants?.find(v => v.key === m.variant);
    STYLES.set(id, v ? { ...a, ...v.style } : a);
  }
  return { data, dtmMeta, dtmBuf, outMeta, outBuf, LIDAR, LIDAR_TREES, ROOFS: ridx && rbin ? { idx: ridx, f: new Float32Array(rbin) } : null, STYLES, source: 'raw' };
}

export async function loadWorld({ base = 'data/', onProgress } = {}) {
  const raw = typeof location !== 'undefined' && new URLSearchParams(location.search).has('rawdata');
  const P = raw ? null : await loadPack(base, onProgress).catch(e => { console.warn('pack failed, loading raw data', e); return null; });
  return P ?? loadRaw(base, onProgress);
}
