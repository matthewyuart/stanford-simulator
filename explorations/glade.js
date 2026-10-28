// Practice scene 1 — a sunlit meadow glade with a black mirror pond, ringed by hazy brutalist towers.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createApp, styleMat, rng, at, makeMirror } from './kit.js';
import { field, terrain, grass, fluffyTree } from './nature.js';

const POND = { x: 4, z: -6, r: 13, level: -0.25 };
const height = field(`0.4 + sin(x*0.07)*0.3 + cos(z*0.06 + x*0.02)*0.25 - 1.8*smoothstep(13.0, 8.0, length2(x - 4.0, z + 6.0))`);
const meadow = field(`smoothstep(12.5, 14.5, length2(x - 4.0, z + 6.0)) * smoothstep(47.0, 41.0, length2(x, z))`);

const LEAF = ['#2a5222', '#6fae2e', '#cdee6c'];
const CONCRETE = ['#4f5a4c', '#a8aa98'];

function tower(r, w, d, h) {
  const parts = [at(new THREE.BoxGeometry(w, h, d), 0, h / 2, 0)];
  for (let y = 6 + r() * 4; y < h - 2; y += 7 + r() * 5) parts.push(at(new THREE.BoxGeometry(w + 0.7, 0.55, d + 0.7), 0, y, 0));
  for (let k = 0; k < 2; k++) { // vertical fins break up the big faces
    const fx = (r() - 0.5) * w * 0.7;
    parts.push(at(new THREE.BoxGeometry(0.9, h * (0.6 + r() * 0.4), d + 1.2), fx, h * 0.3, 0));
  }
  if (r() < 0.5) parts.push(at(new THREE.BoxGeometry(w * 0.5, h * 0.25, d * 0.5), (r() - 0.5) * w * 0.3, h + h * 0.12, 0));
  return mergeGeometries(parts);
}

createApp({
  floor: 'none', shade: 0.72, grain: 0, poster: 9, bloom: 0.08, diffusion: 0.24, fogNear: 25, fogFar: 320, fogPow: 1.25,
  rig: 1, zoom: 1.8, panel: true, bounds: 46, start: { x: 0, z: 20, yaw: 0 },
  sun: { dir: [0.3, 0.88, 0.36], extent: 120 }, wind: [1.0, 0.4],
  palette: { skyTop: '#86adc2', skyMid: '#cddfd4', horizon: '#e2ead6', floor: '#0c1712', shade: '#2d4340', sun: '#fff3d4' },
  build({ scene }) {
    const r = rng(11);
    const world = { colliders: [], solids: [], noCast: [], height: height.js };
    scene.add(terrain(height, ['#2c4c20', '#4f7d2c'], { y0: -1.5, y1: 1 }));

    const pond = makeMirror(new THREE.CircleGeometry(POND.r, 64), { ripple: 1, blur: 0.002, reflect: 0.88 });
    pond.position.set(POND.x, POND.level, POND.z); scene.add(pond); world.noCast.push(pond);
    const pads = [];
    for (let i = 0; i < 70; i++) {
      const a = 2.2 + r() * 2.0, d = 4 + r() * 8;
      const g = new THREE.CircleGeometry(0.35 + r() * 0.55, 14, 0.4, Math.PI * 1.85); g.rotateX(-Math.PI / 2);
      pads.push(at(g, POND.x + Math.cos(a) * d, POND.level + 0.03, POND.z + Math.sin(a) * d, 1, 1, 1, r() * 6.28));
    }
    scene.add(new THREE.Mesh(mergeGeometries(pads), styleMat('#7ab83a', '#b6e25a', POND.level, POND.level + 0.1)));
    for (const [a0, len, rad] of [[0.3, 1.6, 6], [3.6, 1.2, 9.5]]) { // curved concrete stepping slabs
      const sh = new THREE.Shape(); sh.absarc(0, 0, rad + 0.9, a0, a0 + len, false); sh.absarc(0, 0, rad - 0.9, a0 + len, a0, true);
      const g = new THREE.ExtrudeGeometry(sh, { depth: 0.35, bevelEnabled: false }); g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, styleMat('#3e453d', '#5d6458', 0, 0.4)); m.position.set(POND.x, POND.level - 0.2, POND.z); scene.add(m);
    }

    const g = grass({ height, mask: meadow, colors: ['#2c5a1e', '#9fd448', '#ecf7a2'], count: 120000, radius: 42, bladeH: 0.5 });
    scene.add(g); world.noCast.push(g);

    // Brutalist ring: inner towers are walls of the glade, outer rings dissolve into haze.
    const concrete = styleMat(...CONCRETE, 0, 110, { stripes: 14 });
    const inner = [];
    for (const [n, r0, r1, h0, h1] of [[13, 52, 62, 28, 66], [18, 100, 140, 50, 120], [24, 170, 260, 60, 150]]) {
      for (let i = 0; i < n; i++) {
        const a = (i + r() * 0.4) / n * Math.PI * 2, rad = r0 + r() * (r1 - r0);
        const w = 12 + r() * 12, d = 10 + r() * 10, h = h0 + r() * (h1 - h0);
        const m = new THREE.Mesh(tower(r, w, d, h), concrete);
        const x = Math.cos(a) * rad, z = Math.sin(a) * rad, rot = -a + Math.PI / 2;
        m.position.set(x, -0.5, z); m.rotation.y = rot; scene.add(m);
        if (r0 < 60) { inner.push(m); world.solids.push(m); world.colliders.push({ x, z, rot, hw: w / 2 + 1, hd: d / 2 + 1 }); }
      }
    }
    for (let i = 0; i < inner.length; i += 3) { // sky bridges between neighbouring towers
      const a = inner[i].position, b = inner[(i + 1) % inner.length].position, len = a.distanceTo(b);
      const m = new THREE.Mesh(new THREE.BoxGeometry(len, 3.2, 5), concrete);
      m.position.copy(a).lerp(b, 0.5).setY(18 + r() * 26); m.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x); scene.add(m);
    }

    // Terraced concrete planters along the edge, overflowing with shrubs.
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * Math.PI * 2 + 0.3, rad = 40 + r() * 3, x = Math.cos(a) * rad, z = Math.sin(a) * rad, rot = -a + Math.PI / 2;
      const m = new THREE.Mesh(new THREE.BoxGeometry(10, 1.6, 2.2), styleMat(...CONCRETE, 0, 30, { stripes: 6 }));
      m.position.set(x, height.js(x, z) + 0.5, z); m.rotation.y = rot; scene.add(m); world.solids.push(m);
      world.colliders.push({ x, z, rot, hw: 5, hd: 1.1 });
      for (let k = -1; k <= 1; k++) {
        const b = fluffyTree(r, { trunkH: 0, R: 1.6 + r() * 0.8, clusters: 3, leaf: LEAF, density: 1.2 });
        b.group.position.set(x + Math.cos(rot) * k * 3.2, m.position.y + 0.9, z - Math.sin(rot) * k * 3.2);
        scene.add(b.group); world.noCast.push(b.leaves);
      }
    }

    // Big maples around the pond, smaller shrubs scattered in the meadow.
    for (const [x, z, R, th] of [[-15, -14, 6.5, 6.5], [19, 9, 5.5, 5.5], [-9, 17, 6, 6], [24, -20, 7, 7], [-27, 3, 5, 5], [7, 27, 4.5, 4.5], [-22, -30, 6, 6.5], [30, 24, 5, 5]]) {
      const t = fluffyTree(r, { trunkH: th, R, clusters: 7, leaf: LEAF, trunk: ['#3a3a30', '#6b6a58'] });
      t.group.position.set(x, height.js(x, z), z); t.group.rotation.y = r() * 6.28; scene.add(t.group);
      world.noCast.push(t.leaves); world.colliders.push({ x, z, r: t.trunkR + 0.3 });
    }
    for (let i = 0; i < 16; i++) {
      const a = r() * 6.28, d = 16 + r() * 22, x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (Math.hypot(x - POND.x, z - POND.z) < 15) continue;
      const b = fluffyTree(r, { trunkH: 0, R: 1.4 + r() * 1.2, clusters: 3, leaf: LEAF });
      b.group.position.set(x, height.js(x, z) - 0.2, z); scene.add(b.group); world.noCast.push(b.leaves);
    }

    world.update = (dt, t, st) => g.userData.follow(st.pos);
    // Let the player wade into the pond rather than walk on its floor.
    world.height = (x, z) => Math.max(height.js(x, z), POND.level - 0.35);
    return world;
  },
});
