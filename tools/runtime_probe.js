// Runtime probe for tools/cdp_profile.mjs --evalfile tools/runtime_probe.js
// For 4 spots: GPU-synced frame ms (median of 3 benches), per-pass draw calls/triangles, per-layer cost (layer hidden,
// interleaved with base runs), shadow-pass contents, and the main-thread cost of a ground-tile repaint.
(async () => {
  const T = window.triton, S = window.stanford, R = T.renderer;
  T.setQuality('high');
  const SPOTS = { spawn: null, engQuad: [37.4278, -122.1760], arboretum: [37.4350, -122.1665], dishFoothills: [37.4086, -122.1786] };
  const spawn = S.pos.clone();
  const med = a => a.slice().sort((x, y) => x - y)[a.length >> 1];
  const bench = (n = 40) => med([T.bench(n).ms, T.bench(n).ms, T.bench(n).ms]);
  // per-pass breakdown of one frame
  const passes = () => {
    const out = [], render = R.render;
    R.info.autoReset = false;
    R.render = function (scene, cam) {
      const c0 = R.info.render.calls, t0 = R.info.render.triangles;
      render.call(this, scene, cam);
      const tgt = R.getRenderTarget();
      const name = scene.overrideMaterial ? 'shadow' : cam.isOrthographicCamera && !tgt ? 'post' : tgt && cam.isPerspectiveCamera ? 'scene' : cam.isOrthographicCamera ? 'post' : 'scene';
      out.push([name, R.info.render.calls - c0, R.info.render.triangles - t0]);
    };
    T.bench(1); R.render = render; R.info.autoReset = true;
    const agg = {}; for (const [n, c, t] of out.slice(-out.length / 6 | 0 || 0)) { (agg[n] ??= [0, 0, 0]); agg[n][0]++; agg[n][1] += c; agg[n][2] += t; }
    return Object.fromEntries(Object.entries(agg).map(([k, [n, c, t]]) => [k, { renders: n, calls: c, ktris: Math.round(t / 1000) }]));
  };
  const shadowCasters = () => { // what the shadow pass draws (visible, not in noCast), grouped by layer
    const no = new Set(T.world.noCast), L = S.layers, layerOf = new Map();
    for (const [k, v] of Object.entries(L)) for (const o of [v].flat()) o && layerOf.set(o, k);
    const agg = {};
    T.scene.traverseVisible(o => {
      if (!(o.isMesh || o.isInstancedMesh) || no.has(o)) return;
      let p = o, k = null; while (p && !k) { k = layerOf.get(p); p = p.parent; }
      const g = o.geometry, tris = (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1);
      const a = agg[k ?? 'other'] ??= { meshes: 0, ktris: 0 }; a.meshes++; a.ktris += tris / 1000;
    });
    for (const a of Object.values(agg)) a.ktris = Math.round(a.ktris);
    return agg;
  };
  const layerCost = () => {
    const o = {};
    for (const [k, v] of Object.entries(S.layers)) {
      const objs = [v].flat().filter(x => x && 'visible' in x), was = objs.map(x => x.visible);
      const b0 = bench(20); objs.forEach(x => x.visible = false); const t = bench(20); objs.forEach((x, i) => x.visible = was[i]); const b1 = bench(20);
      o[k] = +(((b0 + b1) / 2) - t).toFixed(1);
    }
    return o;
  };
  const res = {};
  for (const [name, ll] of Object.entries(SPOTS)) {
    if (ll) S.go(...ll); else S.pos.copy(spawn);
    await T.snap('opt-' + name, 60);
    res[name] = { ms: bench(40), ...T.bench(10), passes: passes(), shadowCasters: shadowCasters(), layerCost: layerCost() };
    delete res[name].px; delete res[name].p90; delete res[name].fps;
  }
  // ground tile hitch: main-thread time of world.update when the 256 m window repaints vs when it doesn't
  S.pos.copy(spawn); await T.snap('opt-hitch0', 3);
  const st = { pos: S.pos, facing: 0, speed: 0 }, upd = [], still = [];
  for (let i = 0; i < 6; i++) {
    S.pos.x += 70; const t0 = performance.now(); T.world.update(1 / 60, 100 + i, st); upd.push(+(performance.now() - t0).toFixed(1));
    const t1 = performance.now(); T.world.update(1 / 60, 100 + i, st); still.push(+(performance.now() - t1).toFixed(1));
  }
  // texture upload of the repainted window happens in the next render: GPU-synced frame right after a crossing
  const steady = T.bench(20).ms, after = []; // bench(1) renders 6 frames: subtract 5 steady ones
  for (let i = 0; i < 4; i++) { S.pos.x -= 70; T.world.update(1 / 60, 200 + i, st); const t0 = performance.now(); T.bench(1); after.push(+(performance.now() - t0 - 5 * steady).toFixed(1)); }
  res.hitch = { updateMsCrossing: upd, updateMsNoCrossing: still, firstFrameAfterCrossingMs: after, frameSteadyMs: steady };
  S.pos.copy(spawn);
  return res;
})()
