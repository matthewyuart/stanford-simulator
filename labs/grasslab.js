// Grass lab: a rolling patch of the map's grass (both rings: the dense near tufts and the sparse far ring), built
// from foliage-presets.js, with sliders for every grass parameter. Lushness blends dry hill grass into watered
// lawn; "split" shows both side by side (dry west, lush east). Save to game writes the presets the map loads.
import * as THREE from 'three';
import { createApp, U, FOG, SHADOW, TOON } from '../src/kit.js';
import { field, grassLayer } from '../src/nature.js';
import { makeTree } from '../src/trees.js';
import { LAB_LOOK, loadPresets, orbitCam, labPanel, fileButtons, sceneControls } from './lab.js';

const V3 = THREE.Vector3;
const { presets, draft } = loadPresets();
const G = presets.grass;
const height = field('sin(x * 0.045) * 0.9 + cos(z * 0.038 + x * 0.01) * 0.7 + sin(z * 0.11) * 0.15');
const everywhere = { glsl: name => `float ${name}(vec2 p){ return 1.0; }\n` };
const LUSH_U = { uLabLush: { value: 1 }, uLabSplit: { value: 0 } };
const lushField = { uniforms: LUSH_U, glsl: name => `uniform float uLabLush, uLabSplit; float ${name}(vec2 p){ return mix(uLabLush, smoothstep(-3.0, 3.0, p.x), uLabSplit); }\n` };
const lab = { lush: 1, split: false, trees: true };
let scene, orbit = null, layers = [], groundMat, plant = null;

// ground painted like the map's: the same dry/lush root colours the blades start from
function ground() {
  const g = new THREE.PlaneGeometry(700, 700, 140, 140); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, height.js(p.getX(i), p.getZ(i)));
  g.computeVertexNormals();
  groundMat = new THREE.ShaderMaterial({
    uniforms: { ...U, ...LUSH_U, uLushA: { value: new THREE.Color() }, uLushB: { value: new THREE.Color() }, uDryA: { value: new THREE.Color() }, uDryB: { value: new THREE.Color() } },
    vertexShader: /* glsl */`varying vec3 vWorld, vN; void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz; vN = normal; gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: /* glsl */`${FOG}${SHADOW}
      uniform vec3 uLushA, uLushB, uDryA, uDryB, uLightDir, uShadeColor, uSunTint; uniform float uShade, uLabLush, uLabSplit;
      ${TOON}
      varying vec3 vWorld, vN;
      void main(){
        float l = mix(uLabLush, smoothstep(-3.0, 3.0, vWorld.x), uLabSplit);
        vec3 col = mix(mix(uDryA, uLushA, l), mix(uDryB, uLushB, l), 0.6);
        vec3 n = normalize(vN);
        col = toonShade(col, n, dot(n, uLightDir), shadowAt(vWorld + n * 0.05), uShade * 0.8);
        gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
      }`,
  });
  paintGround();
  return new THREE.Mesh(g, groundMat);
}
const paintGround = () => { const u = groundMat.uniforms; u.uLushA.value.set(G.lush[0]); u.uLushB.value.set(G.lush[1]); u.uDryA.value.set(G.dry[0]); u.uDryB.value.set(G.dry[1]); };

function rebuild() {
  for (const m of layers) { m.parent?.remove(m); m.geometry.dispose(); m.material.dispose(); }
  const turf = { height, mask: everywhere, lush: lushField };
  layers = [grassLayer(G, turf, 'near'), grassLayer(G, turf, 'far')];
  for (const m of layers) scene.add(m);
  paintGround();
}

const look = new V3(), nearAhead = new V3(), farAhead = new V3(), nearC = new V3();
createApp({
  ...LAB_LOOK, bounds: 300, start: { x: 0, z: 0, yaw: 0 },
  build(ctx) {
    scene = ctx.scene;
    const world = { colliders: [], solids: [], noCast: [], height: height.js };
    scene.add(ground());
    rebuild();
    const trees = new THREE.Group(); trees.name = 'context trees'; scene.add(trees);
    plant = () => { // (again after a tree preset changes: grasslab.replant())
      for (const t of [...trees.children]) { trees.remove(t); t.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } }); }
      world.colliders.length = 0;
      for (const [x, z, k, s] of [[-26, -30, 'oak', 0], [34, -22, 'oakSmall', 1], [-48, 18, 'oak', 1], [58, 30, 'eucalyptus', 0]]) {
        const P = presets.trees[k]; if (!P) continue;
        const t = makeTree(P, P.seeds[s % P.seeds.length]); t.group.position.set(x, height.js(x, z) - 0.2, z); trees.add(t.group);
        world.colliders.push({ x, z, r: t.trunkR + 0.3 });
      }
    };
    plant();
    world.trees = trees;
    world.update = (dt, t, st) => { // as on the map: the near ring sits 6 m ahead of the view, the far ring 30 m ahead
      const c = orbit && !orbit.st.walking ? orbit.st.target : st.pos;
      ctx.camera.getWorldDirection(look); look.y = 0; look.normalize();
      nearAhead.copy(look).multiplyScalar(6); farAhead.copy(look).multiplyScalar(30); nearC.copy(c).add(nearAhead);
      layers[0].userData.follow(c, nearAhead); layers[1].userData.follow(c, farAhead, nearC);
    };
    return world;
  },
});
const { renderer, world } = window.triton;
orbit = orbitCam(renderer.domElement, { target: new V3(0, 0.5, 0), dist: 9, pitch: 0.3, yaw: 2.2 });

// ---------------------------------------------------------------- sidebar
const ui = labPanel('Grass lab', 'The map’s grass on a rolling patch, built from foliage-presets.js. The student stands in it for scale; Walk to push through it.');
let saved = null;
const body = ui.box(), foot = ui.box();
const file = (ui.into(foot), fileButtons(ui, presets, () => G, () => { Object.assign(G, presets.grass); presets.grass = G; rebuild(); panel(); }));
ui.into(foot).section('Scene'); sceneControls(ui, orbit);
if (draft) ui.say('Restored your unsaved draft (Revert drops it).');
let pending = 0;
const changed = () => { file.touched(); clearTimeout(pending); pending = setTimeout(rebuild, 80); };

const SHARED = [
  ['Blade shape', [['taper', 0.2, 2.5, 0.01, 'width taper'], ['heightVar', 0, 1.6, 0.01, 'height spread'], ['spread', 0, 0.4, 0.005, 'tuft spread m'], ['splay', 0, 1.2, 0.01, 'splay rad'], ['curve', 0, 1.5, 0.01, 'tip curl'], ['lawn', 0.05, 1, 0.01, 'lawn height ×'], ['topDown', 0, 1, 0.01, 'face camera above'], ['clump', 0, 0.9, 0.01, 'bare cells']]],
  ['Colour + light', [['tip', 0, 0.6, 0.01, 'tip lighter'], ['tipNoise', 0, 1, 0.01, 'tip patches'], ['rootLift', 0, 1, 0.01, 'root = ground'], ['ao', 0, 0.7, 0.01, 'root shade'], ['hueVar', 0, 2, 0.01, 'patch hue'], ['bladeVar', 0, 1, 0.01, 'blade by blade'], ['facing', 0, 0.8, 0.01, 'sun-facing'], ['backlight', 0, 1.5, 0.01, 'backlight'], ['glow', 0, 2, 0.01, 'sun glow (bloom)'], ['sheen', 0, 1.2, 0.01, 'gust sheen'], ['gust', 0, 4, 0.05, 'gust speed']]],
];
const NEAR = [['cards', 0, 3, 1, 'tuft cards'], ['bladeH', 0.05, 1.5, 0.01, 'blade height'], ['bladeW', 0.01, 0.8, 0.002, 'blade width'], ['spacing', 0.15, 1.2, 0.01, 'tuft spacing'], ['blades', 1, 16, 1, 'blades / tuft'], ['lean', 0, 1.2, 0.01], ['segs', 1, 6, 1, 'segments'], ['radius', 4, 40, 1, 'ring radius'], ['push', 0, 3, 0.05, 'walk push'], ['edge', 0, 2, 0.05, 'edge fade m'], ['flowers', 0, 1, 0.01]];
const FAR = [['cards', 0, 3, 1, 'tuft cards'], ['bladeH', 0.05, 1.5, 0.01, 'blade height'], ['bladeW', 0.01, 1.0, 0.002, 'blade width'], ['spacing', 0.3, 2.5, 0.01, 'tuft spacing'], ['blades', 1, 10, 1, 'blades / tuft'], ['lean', 0, 1.2, 0.01], ['segs', 1, 4, 1, 'segments'], ['radius', 20, 90, 1, 'ring radius'], ['inner', 4, 40, 1, 'hole radius'], ['edge', 0, 3, 0.05, 'edge fade m']];

function panel() {
  ui.clear(body); ui.into(body);
  ui.section('Patch');
  ui.slider(lab, 'lush', { min: 0, max: 1, step: 0.01, label: 'dry ↔ lawn', onChange: () => { LUSH_U.uLabLush.value = lab.lush; } });
  ui.check(lab, 'split', { label: 'split: dry west / lawn east', onChange: () => { LUSH_U.uLabSplit.value = lab.split ? 1 : 0; } });
  ui.check(lab, 'trees', { label: 'context trees', onChange: () => { world.trees.visible = lab.trees; } });
  ui.check(G.shared, 'rootMatch', { label: 'roots match the ground', onChange: changed });
  for (const [name, rows] of SHARED) {
    ui.section(name);
    for (const [key, min, max, step, label] of rows) ui.slider(G.shared, key, { min, max, step, label, onChange: changed, base: saved?.grass.shared[key] });
  }
  ui.section('Near ring (dense tufts)');
  for (const [key, min, max, step, label = key] of NEAR) ui.slider(G.near, key, { min, max, step, label, onChange: changed, base: saved?.grass.near[key] });
  ui.section('Far ring (sparse)');
  for (const [key, min, max, step, label = key] of FAR) ui.slider(G.far, key, { min, max, step, label, onChange: changed, base: saved?.grass.far[key] });
  ui.section('Colours (also the map’s ground paint)');
  ui.colors(G.lush, 'lawn root/tip/sheen', changed);
  ui.colors(G.dry, 'dry root/tip/sheen', changed);
  ui.into(foot);
}
import('../src/foliage-presets.js').then(m => { saved = m.default; panel(); });
panel();
window.grasslab = { presets, rebuild, replant: () => plant(), orbit, layers: () => layers };
