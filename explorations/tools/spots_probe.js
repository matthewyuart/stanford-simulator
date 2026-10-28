// tools/cdp_profile.mjs --evalfile tools/spots_probe.js : min-of-5 GPU-synced frame ms at 4 spots (High), with the
// cost of bloom and of the diffusion pass, and draw calls / triangles per pass.
(async () => {
  const T = window.triton, S = window.stanford, R = T.renderer; T.setQuality('high');
  const SPOTS = { spawn: null, engQuad: [37.4278, -122.1760], arboretum: [37.4350, -122.1665], dishFoothills: [37.4086, -122.1786] };
  const spawn = S.pos.clone(), best = () => Math.min(...[0, 1, 2, 3, 4].map(() => T.bench(20).ms));
  const { bloom, diffusion } = T.passes, out = {};
  for (const [name, ll] of Object.entries(SPOTS)) {
    if (ll) S.go(...ll); else S.pos.copy(spawn);
    await T.snap('opt-' + name, 60);
    const b = T.bench(10), base = best();
    const bs = bloom.strength; bloom.strength = 0; const noBloom = best(); bloom.strength = bs;
    const da = diffusion.uniforms.uAmount.value; diffusion.uniforms.uAmount.value = 0; const noDiff = best(); diffusion.uniforms.uAmount.value = da;
    out[name] = { ms: base, calls: b.calls, mtris: b.mtris, bloomMs: +(base - noBloom).toFixed(1), diffusionMs: +(base - noDiff).toFixed(1) };
  }
  S.pos.copy(spawn);
  return out;
})()
