// Where a frame's time goes: node tools/cdp_profile.mjs --evalfile tools/pass_probe.js
// At window.__passView ('spawn' | 'tree' | 'quad' | 'aerial', default 'tree'), quality window.__benchQuality ('high'):
//   passes   every renderer.render() of a frame, timed finish-to-finish (gl.finish() around each, so GPU time lands on
//            the pass that caused it), median of 15 frames: target size, draw calls, triangles, ms; and the CPU-only
//            time of the frame outside rendering
//   layers   frame ms saved by hiding each stanford.layers entry (two interleaved rounds)
(async () => {
  const T = window.triton, S = window.stanford, R = T.renderer, gl = R.getContext(), view = window.__passView ?? 'tree';
  await (S.solid?.whenReady ?? 0);
  T.setQuality(window.__benchQuality ?? 'high'); await T.snap('perf-pass-warm', 30);
  const d = [S.ovalC[0] - S.churchM[0], S.ovalC[1] - S.churchM[1]];
  const stand = (x, z, yaw) => { S.pos.set(x, S.heightAt(x, z), z); T.freeCam = null; T.look(yaw, 0.18, 0, 1); };
  if (view === 'tree') stand(150, -470, 2.4);
  else if (view === 'quad') stand(0, -40, Math.atan2(-(S.churchM[0] - 0), -(S.churchM[1] + 40)));
  else if (view === 'aerial') { stand(98, -650, 0); T.freeCam = { pos: [98, S.heightAt(98, -650) + 120, -650], at: [60, S.heightAt(60, -250), -250] }; }
  else stand(S.pos.x, S.pos.z, Math.atan2(d[0], d[1]));
  T.step(90);
  const med = a => a.slice().sort((x, y) => x - y)[a.length >> 1];
  // passes (EXT_disjoint_timer_query_webgl2: real GPU time per pass)
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'), render = R.render, rows = new Map(), pending = [];
  let seq = 0;
  R.info.autoReset = false;
  R.render = function (scene, cam) {
    const c0 = R.info.render.calls, t0 = R.info.render.triangles, q = ext && gl.createQuery();
    if (q) gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
    render.call(this, scene, cam);
    if (q) gl.endQuery(ext.TIME_ELAPSED_EXT);
    const rt = R.getRenderTarget(), key = `${String(seq++).padStart(2, '0')} ${rt ? rt.width + 'x' + rt.height : 'canvas'}${scene.overrideMaterial ? ' depth' : ''}${cam.isOrthographicCamera ? ' ortho' : ''} ${scene.children.length + ' roots'}`;
    const r = rows.get(key) ?? rows.set(key, { ms: [], calls: 0, tris: 0, n: 0 }).get(key); r.n++; r.calls = R.info.render.calls - c0; r.tris = R.info.render.triangles - t0;
    if (q) pending.push([q, r]);
  };
  const NF = 12, px = new Uint8Array(4);
  for (let i = 0; i < NF; i++) { seq = 0; R.info.reset(); T.step(1); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }
  R.render = render; R.info.autoReset = true;
  for (let tries = 0; tries < 200 && pending.some(([q]) => !gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)); tries++) await new Promise(r => setTimeout(r, 10));
  for (const [q, r] of pending) { if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) r.ms.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q); }
  const passes = [...rows].map(([k, r]) => `${k}: ${r.ms.length ? med(r.ms).toFixed(2) : '?'} ms, ${r.calls} calls, ${(r.tris / 1000).toFixed(0)}k tris${r.n < NF ? ` (${r.n}/${NF} frames)` : ''}`);
  const gpuSum = +[...rows.values()].reduce((a, r) => a + (r.ms.length ? med(r.ms) * r.n / NF : 0), 0).toFixed(2);
  // layers
  const bench = () => Math.min(T.bench(25).ms, T.bench(25).ms), layers = {}, base = [];
  for (let round = 0; round < 2; round++) for (const [k, v] of Object.entries(S.layers)) {
    const objs = [v].flat().filter(x => x && 'visible' in x), was = objs.map(x => x.visible);
    const b = bench(); base.push(b); objs.forEach(x => { x.visible = false; }); const t = bench(); objs.forEach((x, i) => { x.visible = was[i]; });
    layers[k] = Math.max(layers[k] ?? -99, +(b - t).toFixed(2));
  }
  T.freeCam = null;
  return { view, gpuSum, passes, base: +med(base).toFixed(2), layers: Object.fromEntries(Object.entries(layers).sort((a, b) => b[1] - a[1])), gl: gl.getError() };
})()
