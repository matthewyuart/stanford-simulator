// Regression snapshots for tools/cdp_profile.mjs --evalfile tools/snap_probe.js: spawn, Palm Drive and an aerial
// (.snaps/perf-spawn.png, perf-palm.png, perf-aerial.png in the served checkout), plus the checks every change must pass:
// GL error 0, a wall that pushes back, a web-swing ray that lands on a building.
(async () => {
  const T = window.triton, S = window.stanford, o = {};
  await (S.solid.whenReady ?? 0);
  T.setQuality('high'); await T.snap('perf-spawn', 40);
  const cam = async (name, pos, at) => { const h = S.heightAt(pos[0], pos[2]), g = S.heightAt(at[0], at[2]); T.freeCam = { pos: [pos[0], h + pos[1], pos[2]], at: [at[0], g + at[1], at[2]] }; await T.snap(name, 40); };
  await cam('perf-palm', [130, 6, -560], [160, 8, -700]);
  await cam('perf-aerial', [98, 120, -650], [60, 0, -250]);
  T.freeCam = null;
  // collisions: walk a point north from the Quad's court into the arcade wall; rays from above the Oval toward the Quad
  const ray = T.world.raycast({ x: S.courtC[0], y: S.heightAt(...S.courtC) + 30, z: S.courtC[1] - 300 }, { x: 0, y: -0.08, z: 0.9968 }, 600);
  o.ray = ray && { d: +ray.d.toFixed(3), wall: ray.wall, y: +ray.y.toFixed(2) };
  let pushes = 0; const p = { x: S.courtC[0], y: S.heightAt(...S.courtC), z: S.courtC[1] };
  for (let i = 0; i < 400; i++) { p.z -= 0.25; p.y = S.heightAt(p.x, p.z); const r = S.collide(p); if (r.n) pushes++; }
  o.wall = { pushes, stoppedAt: +p.z.toFixed(2), from: +S.courtC[1].toFixed(2) };
  o.solid = { tris: S.solid.tris, segs: S.segs.length, openSegs: S.segs.filter(s => s[5] === Infinity).length };
  o.gl = T.renderer.getContext().getError();
  o.measures = performance.getEntriesByType('measure').map(m => m.name.replace('load:', '') + ' ' + m.duration.toFixed(0)).join(', ');
  return o;
})()
