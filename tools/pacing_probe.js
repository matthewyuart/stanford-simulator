// Real frame pacing in a visible tab: paste into the console (or evaluate) once the map has loaded.
// 20 s of requestAnimationFrame deltas while the player walks (10 s) then sprints (10 s) south from the spawn in a slow
// arc, at whatever quality the page is on (Auto by default, so the governor is part of what is measured).
// Returns p50 / p95 / p99 / max, the number of frames over 20 ms and over 34 ms, and what the governor did.
// Works on old builds. The tab must be the one on screen: a hidden tab's rAF is throttled.
(async () => {
  const T = window.triton, keys = T.player.keys, d = [], gov = [];
  document.hasFocus = () => true; // the frame cap drops to 15 fps without focus (kit.js capMs); scripted input has none
  const poke = setInterval(() => dispatchEvent(new MouseEvent('mousemove')), 1000); // and to 30 fps when idle
  const fps = document.querySelector('.fps'), state = () => (fps?.textContent ?? '').split('·').slice(2).join('·').trim();
  let last = 0, t0 = 0, yaw0 = null, on = true, lastState = '';
  const yawOf = () => { const c = T.camera, p = T.player.pos; return Math.atan2(c.position.x - p.x, c.position.z - p.z); };
  await new Promise(done => {
    const tick = now => {
      if (!t0) { t0 = now; yaw0 = yawOf(); keys.KeyW = true; }
      else d.push(now - last);
      last = now;
      const t = (now - t0) / 1000;
      keys.ShiftLeft = t > 10;
      T.look(yaw0 + 0.6 * Math.sin(t * 0.5), 0.18);
      const s = state(); if (s !== lastState) { gov.push(t.toFixed(1) + 's ' + s); lastState = s; }
      if (t < 20) requestAnimationFrame(tick); else done();
    };
    requestAnimationFrame(tick);
  });
  keys.KeyW = keys.ShiftLeft = false; clearInterval(poke);
  const s = d.slice().sort((a, b) => a - b), q = p => +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(1);
  return JSON.stringify({ frames: d.length, p50: q(0.5), p95: q(0.95), p99: q(0.99), max: q(1), over20: d.filter(x => x > 20).length, over34: d.filter(x => x > 34).length,
    canvas: T.renderer.domElement.width + 'x' + T.renderer.domElement.height, visible: document.visibilityState, governor: gov.slice(0, 12), moved: T.player.pos.toArray().map(v => +v.toFixed(0)) });
})()
