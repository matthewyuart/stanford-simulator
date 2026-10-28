// Practice scene 3 — a white cathedral at golden hour above a field of rippling purple grass.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createApp, styleMat, rng, at } from './kit.js';
import { field, terrain, grass, fluffyTree } from './nature.js';

const CZ = -75; // cathedral centre on the plateau
const height = field(`6.0*smoothstep(62.0, 34.0, length2(x, z + 75.0))
  + (sin(x*0.04)*0.9 + cos(z*0.05 + x*0.02)*0.8) * smoothstep(34.0, 54.0, length2(x, z + 75.0))`);
const meadow = field(`max(smoothstep(31.0, 33.0, abs(x)), smoothstep(33.0, 35.0, abs(z + 75.0)))`);
const B = 6.05; // plaza level

const LEAF = ['#3a2850', '#7e5c9a', '#cfa9e2'];

// Faceted prisms and cones: flat faces are what catch the peach light vs. lavender shade.
const prism = (r, h, n = 8) => new THREE.CylinderGeometry(r, r, h, n, 1, false, Math.PI / n);
const cone = (r, h, n = 8) => new THREE.ConeGeometry(r, h, n, 1, false, Math.PI / n);

function spireTower(parts, x, z, tiers, spireR, spireH) {
  let y = 0;
  for (const [r, h] of tiers) {
    parts.push(at(prism(r, h), x, y + h / 2, z));
    for (let k = 0; k < 8; k++) { // pinnacles crown every tier
      const a = (k + 0.5) * Math.PI / 4, pr = r * 0.13;
      parts.push(at(cone(pr, pr * 7, 4), x + Math.cos(a) * r * 0.86, y + h + pr * 3.5, z + Math.sin(a) * r * 0.86));
    }
    y += h;
  }
  parts.push(at(cone(spireR, spireH), x, y + spireH / 2, z));
  return y + spireH;
}

function squareTower(parts, x, z, r, h) {
  parts.push(at(prism(r, h, 4), x, h / 2, z));
  parts.push(at(cone(r * 0.75, r * 2.6, 4), x, h + r * 1.3, z));
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) parts.push(at(cone(0.45, 4, 4), x + sx * r * 0.6, h + 2, z + sz * r * 0.6));
}

createApp({
  floor: 'none', shade: 0.6, grain: 0, poster: 9, bloom: 0.06, diffusion: 0.26, fogNear: 50, fogFar: 520, fogPow: 1.3,
  rig: 1, zoom: 1.8, panel: true, bounds: 150, start: { x: 10, z: 32, yaw: 0.08 }, wind: [0.9, -0.5],
  sun: { dir: [0.8, 0.24, 0.3], extent: 140 },
  palette: { skyTop: '#6884b3', skyMid: '#98abcb', horizon: '#dcd3db', floor: '#ffffff', shade: '#9a8fc2', sun: '#ffc3a8' },
  build({ scene }) {
    const r = rng(21);
    const world = { colliders: [], solids: [], noCast: [], platforms: [], height: height.js };
    scene.add(terrain(height, ['#3a2b50', '#5a4474'], { y0: 0, y1: 7 }));

    const white = styleMat('#e4dde9', '#fbf8f6', B, B + 95);
    const plaza = new THREE.Mesh(new THREE.BoxGeometry(64, 8, 70), white);
    plaza.position.set(0, B - 4, CZ); scene.add(plaza); world.solids.push(plaza);
    world.platforms.push({ x: 0, z: CZ, rot: 0, hw: 32, hd: 35, h: B });

    const parts = [];
    parts.push(at(new THREE.BoxGeometry(24, 18, 40), 0, 9, -8));        // nave
    parts.push(at(new THREE.BoxGeometry(38, 10, 16), 0, 5, -6));        // transept wings
    spireTower(parts, 0, 12, [[7.5, 30], [5.6, 10], [4, 8]], 3.2, 30);  // main front spire
    const rearTop = spireTower(parts, -4, -26, [[6, 24], [4.4, 8], [3.2, 7]], 2.6, 24);
    squareTower(parts, -10.5, 15, 4.2, 26); squareTower(parts, 10.5, 15, 4.2, 26);
    for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) parts.push(at(cone(0.9, 7, 4), sx * 12, 21.5, -8 + sz * 19));
    const cathedral = new THREE.Mesh(mergeGeometries(parts), white);
    cathedral.position.set(0, B, CZ); scene.add(cathedral); world.solids.push(cathedral);

    const glass = [];
    const ap = 7.5 * Math.cos(Math.PI / 8);
    for (let k = -2; k <= 2; k++) glass.push(at(new THREE.BoxGeometry(0.9, 17, 0.3), k * 1.3, 15, 12 + ap));
    for (const sx of [-10.5, 10.5]) for (let k = -1; k <= 1; k++) glass.push(at(new THREE.BoxGeometry(0.7, 12, 0.3), sx + k * 1.1, 14, 15 + 4.2 * Math.SQRT1_2 + 0.1));
    for (const side of [-1, 1]) for (let k = 0; k < 6; k++) glass.push(at(new THREE.BoxGeometry(0.3, 10, 1.4), side * 12.1, 11, -24 + k * 6));
    const win = new THREE.Mesh(mergeGeometries(glass), styleMat('#7d89ab', '#aeb7cf', B, B + 30, { shadeScale: 0.4 }));
    win.position.copy(cathedral.position); scene.add(win);
    const angel = new THREE.Mesh(at(new THREE.CapsuleGeometry(0.25, 0.9, 4, 8), 0, 81.5, 12), styleMat('#c8913a', '#f5d27a', B + 78, B + 84));
    angel.position.copy(cathedral.position); scene.add(angel);
    world.colliders.push({ x: 0, z: CZ - 8, rot: 0, hw: 13, hd: 21 }, { x: 0, z: CZ - 6, rot: 0, hw: 20, hd: 9 },
      { x: 0, z: CZ + 12, r: 8 }, { x: -10.5, z: CZ + 15, r: 4.5 }, { x: 10.5, z: CZ + 15, r: 4.5 }, { x: -4, z: CZ - 26, r: 6.5 });

    // Low white terrace walls and planters stepping down toward the field.
    const wall = styleMat('#e8e2ec', '#faf7f5', 0, 12);
    for (const [x, z, w, rot] of [[-20, -32, 22, 0], [20, -32, 22, 0], [-38, -55, 26, 1.57], [38, -55, 26, 1.57], [-10, 4, 16, 0.2], [24, 10, 12, -0.3]]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 2.2, 1.8), wall);
      m.position.set(x, height.js(x, z) + 0.6, z); m.rotation.y = rot; scene.add(m); world.solids.push(m);
      world.colliders.push({ x, z, rot, hw: w / 2, hd: 0.9 });
      for (let k = 0; k < Math.floor(w / 4); k++) {
        const b = fluffyTree(r, { trunkH: 0, R: 1.3 + r() * 0.8, clusters: 3, leaf: LEAF });
        const lx = -w / 2 + 2 + k * 4;
        b.group.position.set(x + Math.cos(rot) * lx, m.position.y + 1.2, z - Math.sin(rot) * lx); scene.add(b.group); world.noCast.push(b.leaves);
      }
    }

    // Purple trees framing the approach.
    for (const [x, z, R, th] of [[-40, -60, 5.5, 6], [40, -48, 6, 6.5], [-28, -18, 5, 5], [26, -14, 4.5, 5], [-56, -98, 6.5, 7],
      [50, -102, 6, 6], [-30, 4, 4.5, 4.5], [38, 18, 5, 5.5], [-46, 30, 6, 6], [-24, 62, 5, 5]]) {
      const t = fluffyTree(r, { trunkH: th, R, clusters: 7, leaf: LEAF, trunk: ['#2a2032', '#4a3a52'] });
      t.group.position.set(x, height.js(x, z), z); t.group.rotation.y = r() * 6.28; scene.add(t.group);
      world.noCast.push(t.leaves); world.colliders.push({ x, z, r: t.trunkR + 0.3 });
    }

    const g = grass({ height, mask: meadow, colors: ['#36284c', '#9c7cba', '#f4cde0'], count: 120000, radius: 42, bladeH: 0.55 });
    scene.add(g); world.noCast.push(g);
    world.update = (dt, t, st) => g.userData.follow(st.pos);
    return world;
  },
});
