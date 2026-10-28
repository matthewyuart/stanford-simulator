// Practice scene 2 — futuristic white ruins on rolling snow, saturated gradient sky, deep blue shadows.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createApp, styleMat, rng, at, segGeo } from './kit.js';
import { field, terrain, birds, footprints } from './nature.js';

const height = field(`sin(x*0.045)*2.6 + cos(z*0.037 + x*0.012)*2.2 + sin((x + z)*0.09)*0.6 + cos(x*0.13 - z*0.05)*0.3`);
const STONE = ['#d6dbe4', '#f6f7f9'];
const CORAL = '#ec7c66';

// An arcade outline with arches cut from the bottom edge, extruded into a wall.
function arcadeGeo(n, W, H, D) {
  const p = W * 0.36, o = W - p, s = H * 0.55, sh = new THREE.Shape();
  sh.moveTo(-p / 2, 0);
  for (let i = 0; i < n; i++) {
    const x0 = i * W + p / 2, x1 = (i + 1) * W - p / 2;
    sh.lineTo(x0, 0); sh.lineTo(x0, s); sh.absarc((x0 + x1) / 2, s, o / 2, Math.PI, 0, true); sh.lineTo(x1, 0);
  }
  sh.lineTo(n * W + p / 2, 0); sh.lineTo(n * W + p / 2, H); sh.lineTo(-p / 2, H); sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: D, bevelEnabled: false, curveSegments: 16 });
  g.translate(-n * W / 2, 0, -D / 2);
  return { geo: g, piers: Array.from({ length: n + 1 }, (_, k) => k * W - n * W / 2), p };
}

createApp({
  floor: 'none', shade: 0.62, grain: 0, poster: 9, bloom: 0.04, diffusion: 0.12, fogNear: 60, fogFar: 620, fogPow: 1.6,
  rig: 1, zoom: 1.8, panel: true, bounds: 150, start: { x: 4, z: 46, yaw: 0 }, robe: ['#2f2934', '#efe9e4'],
  sun: { dir: [0.62, 0.58, 0.5], extent: 110 },
  palette: { skyTop: '#1b60c8', skyMid: '#4b93e6', horizon: '#c2dbf1', floor: '#ffffff', shade: '#5d7fcc', sun: '#fffaf1' },
  build({ scene }) {
    const r = rng(5);
    const world = { colliders: [], solids: [], noCast: [], height: height.js };
    scene.add(terrain(height, ['#dfe6f2', '#ffffff'], { y0: -5, y1: 5 }));
    const stone = styleMat(...STONE, -4, 40), painted = styleMat(...STONE, -4, 40, { paint: CORAL });

    const add = (geo, x, z, rot, mat, sink = 1.5) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, height.js(x, z) - sink, z); m.rotation.y = rot; scene.add(m); world.solids.push(m);
      return m;
    };
    const arcade = (x, z, rot, n, W, H, D, mat, upper = false) => {
      const { geo, piers, p } = arcadeGeo(n, W, H, D);
      const m = add(geo, x, z, rot, mat);
      for (const lx of piers) world.colliders.push({ x: x + Math.cos(rot) * lx, z: z - Math.sin(rot) * lx, rot, hw: p / 2 + 0.2, hd: D / 2 + 0.2 });
      if (upper) { // a lighter second storey, partly collapsed
        const up = arcadeGeo(n * 2 - 1, W / 2, H * 0.5, D * 0.8);
        const u = new THREE.Mesh(up.geo, mat); u.position.set(0, H, 0); m.add(u);
      }
      return m;
    };

    // Aqueduct-like arcades and a great broken arch.
    arcade(-6, -10, 0.15, 4, 9, 14, 3, painted, true);
    arcade(26, -34, -0.6, 3, 10, 16, 3.2, stone, true);
    arcade(-34, -40, 0.9, 5, 8, 12, 2.6, stone);
    arcade(10, -70, 0.05, 2, 16, 26, 4, painted);
    arcade(-52, 6, 1.4, 3, 9, 13, 3, painted, true);
    arcade(44, 4, -1.2, 2, 11, 15, 3, stone);

    // Monolithic pillars with capitals; some snapped and leaning.
    for (let i = 0; i < 22; i++) {
      const a = r() * 6.28, d = 12 + r() * 80, x = Math.cos(a) * d, z = Math.sin(a) * d - 15;
      if (Math.hypot(x - 4, z - 46) < 10) continue;
      const w = 2 + r() * 2, h = 8 + r() * 24, broken = r() < 0.35;
      const geo = mergeGeometries([at(new THREE.BoxGeometry(w, h, w), 0, h / 2, 0), at(new THREE.BoxGeometry(w * 1.5, 1.2, w * 1.5), 0, h, 0),
        at(new THREE.BoxGeometry(w * 1.3, 1, w * 1.3), 0, 0.5, 0)]);
      const m = add(geo, x, z, r() * 1.5, r() < 0.4 ? painted : stone, broken ? 0.5 : 1.5);
      if (broken) m.rotation.set((r() - 0.5) * 0.5, m.rotation.y, (r() - 0.5) * 0.5);
      world.colliders.push({ x, z, r: w * 0.75 });
    }
    // Fallen blocks half-buried in drifts.
    for (let i = 0; i < 26; i++) {
      const a = r() * 6.28, d = 8 + r() * 90, x = Math.cos(a) * d, z = Math.sin(a) * d - 10;
      const s = 1 + r() * 3;
      const m = add(new THREE.BoxGeometry(s * (1 + r()), s, s * (1 + r() * 2)), x, z, r() * 6.28, stone, s * 0.35);
      m.rotation.set((r() - 0.5) * 0.6, m.rotation.y, (r() - 0.5) * 0.6);
      world.colliders.push({ x, z, r: s * 0.9 });
    }

    // Thin dark stakes strung with sagging cable.
    const wire = [];
    let prev = null;
    for (let i = 0; i < 9; i++) {
      const x = 18 + i * 4.5 + r(), z = 20 - i * 2.2, y = height.js(x, z), h = 2.4 + r() * 1.2;
      const top = new THREE.Vector3(x, y + h, z);
      wire.push(segGeo(new THREE.Vector3(x, y - 0.5, z), top, 0.07, 0.05, 5));
      if (prev) {
        const curve = new THREE.QuadraticBezierCurve3(prev, prev.clone().lerp(top, 0.5).add(new THREE.Vector3(0, -1.2, 0)), top);
        wire.push(new THREE.TubeGeometry(curve, 12, 0.025, 4));
      }
      prev = top;
    }
    scene.add(new THREE.Mesh(mergeGeometries(wire), styleMat('#24222e', '#3a3646', 0, 10)));

    // The one warm accent: a hovering yellow pod on long thin legs.
    const pod = new THREE.Group();
    const shell = new THREE.Mesh(at(new THREE.CapsuleGeometry(1.1, 2.6, 6, 16), 0, 0, 0, 1, 1, 0.75).rotateZ(Math.PI / 2), styleMat('#e8a52c', '#ffd468', -1.2, 1.2, { shadeScale: 0.8 }));
    pod.add(shell);
    const legs = [];
    for (let k = 0; k < 3; k++) {
      const a = k / 3 * Math.PI * 2;
      legs.push(segGeo(new THREE.Vector3(0, -0.6, 0), new THREE.Vector3(Math.cos(a) * 3.5, -9.5, Math.sin(a) * 3.5), 0.05, 0.03, 4));
    }
    pod.add(new THREE.Mesh(mergeGeometries(legs), styleMat('#2a2832', '#46424f', -10, 0)));
    const px = -16, pz = -22, py = height.js(px, pz) + 9;
    pod.position.set(px, py, pz); pod.rotation.y = 0.5; scene.add(pod);

    scene.add(birds({ count: 48, center: [0, -20], spread: 70, y: [14, 42], radius: [10, 40] }));
    const prints = footprints(height, { color: '#7f9bd9' });
    scene.add(prints); world.noCast.push(prints);

    world.update = (dt, t, st) => {
      prints.userData.update(dt, t, st);
      pod.position.y = py + Math.sin(t * 0.8) * 0.4; pod.rotation.z = Math.sin(t * 0.6) * 0.04;
    };
    return world;
  },
});
