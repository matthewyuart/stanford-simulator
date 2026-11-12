// Same picture, less work? node tools/cdp_profile.mjs --evalfile tools/ref_probe.js
// Performance changes that keep a way back to the plain version are drawn both ways with the clock stopped, at six
// views: the two frames must match byte for byte (`differingBytes`; `frameToFrameNoise` is the same variant drawn
// twice, which must be 0 for the comparison to mean anything), and each way is timed (throughput ms/frame, best of 6
// interleaved rounds). The ways back:
//   a shader define (TURF_REF, ...: any `#ifdef X_REF` in a material's shaders)
//   groundLast   the terrain drawn after everything else opaque (renderOrder), not first
// window.__refOnly = ['TURF_REF'] limits the run.
(async () => {
  const T = window.triton, S = window.stanford, R = T.renderer, gl = R.getContext(), out = {};
  await (S.solid?.whenReady ?? 0);
  T.setQuality('high'); await T.snap('perf-ref-warm', 30);
  const realNow = performance.now.bind(performance); let frozen = null; performance.now = () => frozen ?? realNow(); // animation clocks stop while frames are compared
  const mats = new Set(); T.scene.traverse(x => { for (const m of [x.material].flat()) if (m) mats.add(m); });
  const variants = {};
  for (const m of mats) for (const [, d] of ((m.fragmentShader ?? '') + (m.vertexShader ?? '')).matchAll(/#ifn?def (\w+_REF)\b/g)) (variants[d] ??= { mats: new Set() }).mats.add(m);
  for (const [d, v] of Object.entries(variants)) v.set = ref => { for (const m of v.mats) { m.defines = { ...(m.defines ?? {}) }; if (ref) m.defines[d] = 1; else delete m.defines[d]; m.needsUpdate = true; } };
  const ground = [S.layers.ground].flat().filter(Boolean), order = ground.map(m => m.renderOrder);
  if (order.some(o => o !== 0)) { const gm = ground[0].material, df = gm.depthFunc; variants.groundLast = { set: ref => { ground.forEach((m, i) => { m.renderOrder = ref ? 0 : order[i]; }); gm.depthFunc = ref ? 3 : df; } }; } // 3: LessEqualDepth
  const names = Object.keys(variants).filter(n => !window.__refOnly || window.__refOnly.includes(n));
  const W = R.domElement.width, H = R.domElement.height, grab = () => { T.step(2); const b = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, b); return b; };
  const px = new Uint8Array(4), sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const once = (n = 16) => { T.step(2); sync(); const a = realNow(); T.step(n); sync(); return (realNow() - a) / n; };
  const d = [S.ovalC[0] - S.churchM[0], S.ovalC[1] - S.churchM[1]], spawn = S.pos.clone();
  const stand = (x, z, yaw) => { S.pos.set(x, S.heightAt(x, z), z); T.freeCam = null; T.look(yaw, 0.18, 0, 1); };
  const fly = (p, a) => { T.freeCam = { pos: [p[0], S.heightAt(p[0], p[2]) + p[1], p[2]], at: [a[0], S.heightAt(a[0], a[2]) + a[1], a[2]] }; };
  const views = { spawn: () => stand(spawn.x, spawn.z, Math.atan2(d[0], d[1])), tree: () => stand(150, -470, 2.4), quad: () => stand(0, -40, Math.atan2(-S.churchM[0], -(S.churchM[1] + 40))),
    palm: () => { stand(130, -560, 0); fly([130, 6, -560], [160, 8, -700]); }, aerial: () => { stand(98, -650, 0); fly([98, 120, -650], [60, 0, -250]); },
    hills: () => { stand(-600, 1500, 0); fly([-600, 3, 1500], [-700, 0, 1800]); } };
  for (const [vn, go] of Object.entries(views)) {
    go(); T.step(150); frozen = realNow(); T.step(20);
    const row = out[vn] = {};
    for (const n of names) {
      const v = variants[n];
      v.set(true); T.step(3); const a = grab(), a2 = grab(); v.set(false); T.step(3); const b = grab();
      let diff = 0, self = 0, max = 0; for (let i = 0; i < a.length; i++) { if (a[i] !== b[i]) { diff++; max = Math.max(max, Math.abs(a[i] - b[i])); } if (a[i] !== a2[i]) self++; }
      let tr = 1e9, tn = 1e9;
      for (let r = 0; r < 6; r++) { v.set(true); T.step(2); tr = Math.min(tr, once()); v.set(false); T.step(2); tn = Math.min(tn, once()); }
      row[n] = { differingBytes: diff, maxStep: max, frameToFrameNoise: self, refMs: +tr.toFixed(1), nowMs: +tn.toFixed(1) };
    }
    frozen = null;
  }
  T.freeCam = null; performance.now = realNow; out.gl = gl.getError();
  return out;
})()
