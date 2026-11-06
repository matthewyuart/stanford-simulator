// Verifies loader.js's pack decode against the raw files.   node tools/verify_pack.mjs [http://localhost:5173/]
import { loadWorld, loadRaw } from '../src/loader.js';
const base = (process.argv[2] ?? 'http://localhost:5173/') + 'data/';
let t = performance.now(); const P = await loadWorld({ base }); const tp = performance.now() - t;
t = performance.now(); const R = await loadRaw(base); const tr = performance.now() - t;
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const maxdiff = (a, b) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return a.length === b.length ? m : Infinity; };
const res = {
  source: P.source, packMs: tp.toFixed(0), rawMs: tr.toFixed(0),
  data: eq(P.data, R.data), dtmMeta: eq(P.dtmMeta, R.dtmMeta), outMeta: eq(P.outMeta, R.outMeta),
  dtmMaxErr_m: maxdiff(new Float32Array(P.dtmBuf), new Float32Array(R.dtmBuf)), outMaxErr_m: maxdiff(new Float32Array(P.outBuf), new Float32Array(R.outBuf)),
  lidar: eq(P.LIDAR, R.LIDAR), trees: eq(P.LIDAR_TREES, R.LIDAR_TREES), roofIdx: eq(P.ROOFS.idx, R.ROOFS.idx),
  roofPosErr_m: 0, roofNErr: 0, styleIds: eq([...P.STYLES.keys()], [...R.STYLES.keys()]), styleFieldsUsed: true,
};
const f = P.ROOFS.f, g = R.ROOFS.f;
for (let i = 0; i < g.length; i++) { const d = Math.abs(f[i] - g[i]); if (i % 6 < 3) res.roofPosErr_m = Math.max(res.roofPosErr_m, d); else res.roofNErr = Math.max(res.roofNErr, d); }
if (f.length !== g.length) res.roofPosErr_m = Infinity;
// every field the renderer reads must survive the prose strip
const pick = e => e && [e.height_m, e.floors, e.roof, e.walls, e.base, e.cornice, e.windows, e.arcade, e.parts, e.parts_frame, e.landmark, e.name, e.id, e.ids];
for (const [id, e] of R.STYLES) if (!eq(pick(e), pick(P.STYLES.get(id)))) { res.styleFieldsUsed = false; console.log('style mismatch', id); break; }
console.log(res);
const ok = res.data && res.dtmMeta && res.outMeta && res.dtmMaxErr_m <= 0.0051 && res.outMaxErr_m <= 0.0051 && res.lidar && res.trees && res.roofIdx && res.roofPosErr_m <= 0.0051 && res.roofNErr < 1e-3 && res.styleIds && res.styleFieldsUsed && P.source === 'pack';
console.log(ok ? 'PACK OK' : 'PACK MISMATCH'); process.exit(ok ? 0 : 1);
