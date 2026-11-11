// Fast-travel hitch probe: node tools/cdp_profile.mjs --evalfile tools/run_probe.js
// Moves the player 1 m a frame along a 1.5 km line across campus (Palm Drive -> Main Quad -> the south-west), times every
// frame to a gl.finish(), and for each frame over 20 ms says what happened in it: main-thread time in world.update /
// beforeRender / the render, bytes of vertex buffers and textures uploaded, shaders linked.
// window.__runProbe = { quality, from, to, step } overrides the defaults.
(async () => {
  const T = window.triton, S = window.stanford, R = T.renderer, gl = R.getContext(), cfg = window.__runProbe ?? {};
  await (S.solid.whenReady ?? 0);
  T.setQuality(cfg.quality ?? 'high'); await T.snap('perf-run-warm', 20);
  const [x0, z0] = cfg.from ?? [150, -750], [x1, z1] = cfg.to ?? [-250, 700], L = Math.hypot(x1 - x0, z1 - z0), n = Math.round(L / (cfg.step ?? 1));
  T.look(Math.atan2(-(x1 - x0), -(z1 - z0)), 0.12);
  // GL upload accounting
  const up = { buf: 0, tex: 0, link: 0 }, wrap = (name, fn) => { const o = gl[name]; gl[name] = function (...a) { fn(a); return o.apply(this, a); }; return () => { gl[name] = o; }; };
  const size = d => d == null ? 0 : typeof d === 'number' ? d : d.byteLength ?? (d.width && d.height ? d.width * d.height * 4 : 0);
  const undo = [wrap('bufferData', a => { up.buf += size(a[1]); }), wrap('bufferSubData', a => { up.buf += size(a[2]); }),
    wrap('texImage2D', a => { up.tex += size(a[a.length - 1]) || (a.length >= 9 ? a[3] * a[4] * 4 : 0); }), wrap('texSubImage2D', a => { up.tex += size(a[a.length - 1]); }),
    wrap('texStorage2D', a => { up.tex += a[3] * a[4] * 4; }), wrap('linkProgram', () => { up.link++; }), wrap('shaderSource', a => { srcs.push(a[1]); })];
  const srcs = [], brief = t => `[${(t.match(/#define \w+( [\w.]+)?/g) ?? []).map(d => d.slice(8)).filter(d => !/^(GAMMA|SHADER_NAME|varying|attribute|texture|gl_)/.test(d)).join(',')}] ...${t.replace(/\s+/g, ' ').slice(-260)}`;
  const W = T.world, tm = { update: 0, before: 0 }, wu = W.update, wb = W.beforeRender;
  W.update = (...a) => { const t = performance.now(); wu(...a); tm.update += performance.now() - t; };
  if (wb) W.beforeRender = (...a) => { const t = performance.now(); wb(...a); tm.before += performance.now() - t; };
  S.pos.set(x0, S.heightAt(x0, z0), z0); T.step(30); gl.finish();
  const ms = [], slow = [], links = [];
  for (let i = 1; i <= n; i++) {
    const x = x0 + (x1 - x0) * i / n, z = z0 + (z1 - z0) * i / n; S.pos.set(x, S.heightAt(x, z), z);
    up.buf = up.tex = up.link = 0; tm.update = tm.before = 0;
    const t0 = performance.now(); T.step(1); const t1 = performance.now(); gl.finish(); const t2 = performance.now(), d = t2 - t0;
    ms.push(d);
    if (up.link) { links.push({ at: i, ms: +d.toFixed(0), shaders: srcs.slice(-2 * up.link).map(brief) }); }
    if (0) for (const p of R.info.programs.slice(-up.link)) { // which material got a program mid-run (a synchronous compile)
      let who = p.name; T.scene.traverse(o => { for (const m of [o.material].flat()) if (m && R.properties.get(m).currentProgram === p) who = `${p.name} on ${o.type} "${o.name || o.parent?.name || ''}" ${o.isInstancedMesh ? 'instanced ' : ''}${o.isSkinnedMesh ? 'skinned ' : ''}defines ${JSON.stringify(m.defines ?? {})} frag ${(m.fragmentShader ?? '').replace(/\s+/g, ' ').slice(0, 90)}`; });
      links.push({ at: i, ms: +d.toFixed(0), who });
    }
    if (d > 20) slow.push({ at: i, ms: +d.toFixed(1), cpu: +(t1 - t0).toFixed(1), update: +tm.update.toFixed(1), before: +tm.before.toFixed(1), bufMB: +(up.buf / 1e6).toFixed(2), texMB: +(up.tex / 1e6).toFixed(1), link: up.link });
  }
  for (const u of undo) u(); W.update = wu; if (wb) W.beforeRender = wb;
  const s = ms.slice().sort((a, b) => a - b), q = p => +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(1);
  return { frames: n, median: q(0.5), p95: q(0.95), p99: q(0.99), worst: q(1), over20: slow.length, over50: slow.filter(f => f.ms > 50).length, sumOver20: +slow.reduce((a, f) => a + f.ms, 0).toFixed(0),
    slowest: slow.slice().sort((a, b) => b.ms - a.ms).slice(0, 25), links, paint: S.paintTimes ? JSON.stringify(S.paintTimes).slice(0, 600) : undefined, err: gl.getError() };
})()
