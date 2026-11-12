// Boot/memory probe for tools/cdp_profile.mjs --evalfile tools/perf_probe.js: boot stage measures and the sizes of
// the big retained structures (geometry arrays, textures, canvases).
(async () => {
  const S = window.stanford, T = window.triton, o = {};
  o.solidTris = S.solid.tris; o.segs = S.segs.length;
  let geo = 0, n = 0; const big = [], seen = new Set();
  T.scene.traverse(m => { const g = m.geometry; if (!g || seen.has(g)) return; seen.add(g); let b = 0; for (const a of Object.values(g.attributes)) b += (a.data?.array ?? a.array)?.byteLength ?? 0; if (g.index) b += g.index.array?.byteLength ?? 0; geo += b; n++; big.push([b, m.name || m.type, m.material?.type, g.attributes.position?.count]); });
  big.sort((a, b) => b[0] - a[0]); o.geoMB = +(geo / 1e6).toFixed(1); o.geos = n; o.bigGeo = big.slice(0, 14).map(b => [(b[0] / 1e6).toFixed(1), b[1], b[2], b[3]].join(' '));
  const texs = new Map(), T_ = (t, where) => { if (!t?.isTexture || texs.has(t)) return; const i = t.image; if (!i?.width) return; const bpp = t.type === 1016 ? 8 : t.type === 1015 ? 16 : 4; texs.set(t, [+(i.width * i.height * (i.depth || 1) * bpp * (t.generateMipmaps && t.minFilter > 1006 ? 1.333 : 1) / 1e6).toFixed(1), i.width + 'x' + i.height, where, typeof HTMLCanvasElement !== 'undefined' && i instanceof HTMLCanvasElement ? 'canvas' : i.data ? 'data' : 'rt/img']); };
  T.scene.traverse(m => { for (const mt of [m.material].flat()) if (mt) { for (const [k, v] of Object.entries(mt)) T_(v, k); for (const [k, u] of Object.entries(mt.uniforms ?? {})) [u?.value].flat().forEach(v => T_(v, k)); } });
  for (const [k, u] of Object.entries(T.U)) [u?.value].flat().forEach(v => T_(v, k));
  for (const p of Object.values(T.passes)) for (const [k, u] of Object.entries(p.uniforms ?? p.material?.uniforms ?? {})) [u?.value].flat().forEach(v => T_(v, k));
  o.tex = [...texs.values()].sort((a, b) => b[0] - a[0]).map(t => t.join(' ')); o.texMB = +[...texs.values()].reduce((s, t) => s + t[0], 0).toFixed(0);
  o.canvases = [...document.querySelectorAll('canvas')].map(c => c.width + 'x' + c.height);
  o.info = { ...T.renderer.info.memory, programs: T.renderer.info.programs.length };
  o.measures = performance.getEntriesByType('measure').map(m => m.name.replace('load:', '') + ' ' + m.duration.toFixed(0)).join(', ');
  return o;
})()
