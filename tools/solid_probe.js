// Checksums of the collision world, for comparing two builds: node tools/cdp_profile.mjs --evalfile tools/solid_probe.js
// Thousands of fixed pseudo-random queries against stanford.solid (floors, ceilings, wall tops, rays, wall pushes)
// and every collision line; the same numbers on both sides mean the same world to walk and swing through.
(async () => {
  const S = window.stanford, Q = S.solid; await (Q.whenReady ?? 0);
  let seed = 12345; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const o = { tris: Q.tris, segs: S.segs.length, surf: 0, surfHits: 0, ceil: 0, ceilHits: 0, wallTop: 0, topAlong: 0, ray: 0, rayHits: 0, push: 0, pushHits: 0, segSum: 0, segInf: 0 };
  const fin = v => Number.isFinite(v) ? v : 0;
  for (let i = 0; i < 40000; i++) {
    const x = (rnd() - 0.5) * 1800, z = (rnd() - 0.5) * 1800 - 200, g = S.heightAt(x, z);
    const s = Q.surfaceAt(x, z, g + 30); if (s > -Infinity) { o.surf += s; o.surfHits++; }
    const c = Q.ceilingAt(x, z, g + 0.5, g + 40); if (c !== null) { o.ceil += c; o.ceilHits++; }
    o.wallTop += fin(Q.wallTop(x, z, 2)); o.topAlong += fin(Q.topAlong(x, z, x + 3, z + 1, 0.3));
    const p = { x, y: g, z }; const before = p.x + p.z; Q.collideWalls(p, 0.45, g); if (p.x + p.z !== before) { o.push += p.x + p.z - before; o.pushHits++; }
  }
  for (let i = 0; i < 20000; i++) {
    const x = (rnd() - 0.5) * 1400, z = (rnd() - 0.5) * 1400 - 200, a = rnd() * 6.283, e = (rnd() - 0.4) * 0.8, d = { x: Math.cos(a) * Math.cos(e), y: Math.sin(e), z: Math.sin(a) * Math.cos(e) };
    const h = Q.raycast({ x, y: S.heightAt(x, z) + 1.5 + rnd() * 20, z }, d, 150); if (h) { o.ray += h.d + h.nx * 3 + h.ny * 5 + h.nz * 7 + (h.wall ? 1 : 0); o.rayHits++; }
  }
  for (const s of S.segs) { if (s[5] === Infinity) o.segInf++; else o.segSum += s[5]; o.segSum += s[0] + s[1] * 2 + s[2] * 3 + s[3] * 4 + s[4]; }
  for (const k of Object.keys(o)) if (typeof o[k] === 'number' && !Number.isInteger(o[k])) o[k] = +o[k].toFixed(3);
  o.measures = performance.getEntriesByType('measure').map(m => m.name.replace('load:', '') + ' ' + m.duration.toFixed(0)).join(', ');
  return o;
})()
