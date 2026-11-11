// Tree lab: every tree type of the Stanford map on one lawn, generated from foliage-presets.js, with sliders for
// the selected one. Edits rebuild that tree live; Save to game writes the presets the map loads.
import * as THREE from 'three';
import { createApp, styleMat } from '../src/kit.js';
import { field, terrain, grassLayer } from '../src/nature.js';
import { makeTree } from '../src/trees.js';
import { LAB_LOOK, loadPresets, orbitCam, labPanel, fileButtons, sceneControls, disposeGroup } from './lab.js';

const V3 = THREE.Vector3;
const { presets, draft } = loadPresets();
const flat = field('0.0'), everywhere = { glsl: name => `float ${name}(vec2 p){ return 1.0; }\n` };
const SPACING = 30;
const slots = new Map(); // species -> { pos, group, info, crown }
// Komorebi: the crowns cast through the canopy map (kit.js SHADOW), drawn from a scene of their own, as on the map.
const canopy = new THREE.Scene(); canopy.userData.version = 0;
const dropCrown = s => { if (s.crown) { canopy.remove(s.crown); s.crown.geometry.dispose(); s.crown = null; canopy.userData.version++; } };
let scene, orbit = null, studentAt = null, sel = Object.keys(presets.trees)[0], variant = 0;
const showAll = { on: true };

createApp({
  ...LAB_LOOK, bounds: 400, start: { x: 0, z: 18, yaw: 0 },
  build(ctx) {
    scene = ctx.scene;
    const world = { colliders: [], solids: [], noCast: [], height: flat.js };
    scene.add(terrain(flat, [presets.grass.lush[0], presets.grass.lush[1]], { size: 900, seg: 8, y0: -1, y1: 1 }));
    const near = grassLayer(presets.grass, { height: flat, mask: everywhere }, 'near');
    scene.add(near); world.noCast.push(near);
    world.update = (dt, t, st) => {
      if (studentAt) { st.pos.copy(studentAt); studentAt = null; }
      near.userData.follow(orbit ? orbit.st.target : st.pos);
    };
    world.canopyScene = canopy;
    return world;
  },
});
const { U, renderer } = window.triton;
const canvas = renderer.domElement;
orbit = orbitCam(canvas, { dist: 34, pitch: 0.22 });

// in orbit mode the game's camera-clearing foliage fades would cut holes around the student: aim them behind the lens
scene.onBeforeRender = (r, s, cam) => { if (window.triton.freeCam) U.uFocus.value.copy(cam.position).multiplyScalar(2).sub(orbit.st.target); };

const layout = () => { // species on a ring, so the camera (outside it, facing in) never looks through another tree
  const keys = Object.keys(presets.trees), R = SPACING * keys.length / (2 * Math.PI);
  for (const k of slots.keys()) if (!presets.trees[k]) { disposeGroup(slots.get(k).group); dropCrown(slots.get(k)); slots.delete(k); }
  keys.forEach((k, i) => { if (!slots.has(k)) slots.set(k, {}); const a = i / keys.length * Math.PI * 2; Object.assign(slots.get(k), { a, pos: new V3(Math.sin(a) * R, 0, Math.cos(a) * R) }); });
};
function build(k) {
  const s = slots.get(k), P = presets.trees[k];
  disposeGroup(s.group); dropCrown(s);
  const seed = P.seeds[Math.min(k === sel ? variant : 0, P.seeds.length - 1)];
  const t = makeTree(P, seed);
  t.group.position.copy(s.pos); scene.add(t.group);
  const crown = t.group.children.find(m => m.userData.canopy);
  if (crown) { t.group.remove(crown); crown.position.copy(s.pos); crown.visible = showAll.on || k === sel; canopy.add(crown); s.crown = crown; canopy.userData.version++; }
  let tris = 0; t.group.traverse(o => { if (o.isMesh) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; });
  s.group = t.group; s.info = { ...t, tris, seed };
  t.group.visible = showAll.on || k === sel;
}
function select(k) {
  sel = k; variant = 0; layout();
  for (const key of slots.keys()) build(key);
  const s = slots.get(k), [h, cr] = s.info.size;
  const yaw = s.a + 0.35, d = Math.max(9, h * 2.6 + cr), right = new V3(Math.cos(yaw), 0, -Math.sin(yaw));
  orbit.st.yaw = yaw; orbit.st.pitch = 0.12;
  orbit.focus(s.pos.clone().setY(h * 0.48).addScaledVector(right, d * 0.14), d); // a little right of the tree: the sidebar covers the right edge
  studentAt = s.pos.clone().addScaledVector(right, -(cr + 1.5)); // the student stands at the canopy edge, for scale (and shadows)
  panel();
}

// ---------------------------------------------------------------- sidebar
const ui = labPanel('Tree lab', 'Every tree type on the map, built from foliage-presets.js. Pick one and tune it.');
const top = ui.box(), body = ui.box(), foot = ui.box();
const file = (ui.into(foot), fileButtons(ui, presets, () => presets.trees[sel], () => { layout(); select(presets.trees[sel] ? sel : Object.keys(presets.trees)[0]); }));
ui.into(foot).section('Scene'); sceneControls(ui, orbit);
ui.check(showAll, 'on', { label: 'show every tree type', onChange: () => { for (const [k, s] of slots) { s.group.visible = showAll.on || k === sel; if (s.crown) s.crown.visible = s.group.visible; } canopy.userData.version++; } });
if (draft) ui.say('Restored your unsaved draft (Revert drops it).');

const BRANCH = [
  ['Trunk', [['height', 1, 30, 0.1], ['trunkH', 0, 12, 0.1, 'clear trunk'], ['trunkR', 0.02, 1.2, 0.01, 'trunk radius'], ['flare', 0, 1], ['lean', 0, 0.5], ['leader', 0, 1, 0.01, 'leader']]],
  ['Limbs', [['limbs', 0, 14, 1], ['limbAngle', 0, 95, 1, 'angle °'], ['limbLen', 0.05, 1, 0.01, 'length ×h'], ['crownTaper', 0, 1, 0.01, 'top taper'], ['rise', 0, 1.5], ['droop', 0, 1.5], ['gnarl', 0, 1.5]]],
  ['Branches', [['levels', 1, 3, 1, 'generations'], ['twigs', 0, 6, 1, 'per branch'], ['twigAngle', 0, 95, 1, 'angle °'], ['twigLen', 0.1, 1, 0.01, 'length ×'], ['childRad', 0.2, 1, 0.01, 'thickness ×'], ['tipRad', 0.05, 1, 0.01, 'tip thickness'], ['radial', 3, 10, 1, 'sides']]],
  ['Leaves', [['clumpsPerM', 0, 3, 0.01, 'clumps / m'], ['clumpR', 0.2, 4, 0.05, 'clump radius'], ['flatten', 0, 1, 0.01, 'flatten'], ['stretch', 0, 2, 0.01, 'stretch'], ['leafSize', 0.1, 2.5, 0.01, 'card size'], ['density', 0, 3, 0.01, 'cards / m²'], ['cardAspect', 1, 4, 0.05, 'card width ×'], ['cardSpin', 0, 1, 0.01, 'card tilt'], ['softness', 0, 1, 0.01, 'one-volume'], ['shell', 0, 1, 0.01, 'on surface'], ['puff', 0, 1.5, 0.01, 'card cushion'], ['sway', 0, 2]]],
];
const PALM = [
  ['Trunk', [['height', 3, 20, 0.1, 'clear trunk'], ['heightShort', 3, 20, 0.1, 'map: short palm'], ['heightTall', 3, 20, 0.1, 'map: tall palm'], ['trunkR', 0.1, 1.2, 0.01, 'trunk radius'], ['flare', 0, 1], ['lean', 0, 0.2]]],
  ['Crown', [['knob', 1, 2.5, 0.01, 'pineapple width \u00d7'], ['knobH', 0.3, 4, 0.05, 'pineapple height'], ['fronds', 6, 180, 1, 'fronds'], ['fruit', 0, 12, 1, 'date stalks']]],
  ['Fronds', [['frondLen', 1, 8, 0.1, 'length'], ['frondW', 0.3, 2.5, 0.01, 'width'], ['rise', 0, 1.57, 0.01, 'young angle'], ['spread', -0.5, 1.4, 0.01, 'old droop angle'], ['droop', 0, 3, 0.01, 'arch'],
    ['fold', 0, 1.3, 0.01, 'V fold'], ['sway', 0, 2]]],
];
let saved = null; // the saved preset, for highlighting edited sliders
import('../src/foliage-presets.js').then(m => { saved = m.default; panel(); });
let pending = 0;
const changed = () => { file.touched(); clearTimeout(pending); pending = setTimeout(() => { build(sel); stats(); }, 60); };
let statsEl = null;
const stats = () => {
  const i = slots.get(sel)?.info; if (!i || !statsEl) return;
  statsEl.textContent = `seed ${i.seed} · ${Math.round(i.tris).toLocaleString()} tris\nheight ${i.size[0].toFixed(1)} m · crown radius ${i.size[1].toFixed(1)} m`;
};

function panel() {
  ui.clear(top); ui.into(top);
  ui.buttons(Object.keys(presets.trees).map(k => [presets.trees[k].label ?? k, () => select(k), k === sel ? 'on' : ''])); // species picker
  const P = presets.trees[sel], base = saved?.trees?.[sel];
  ui.buttons([...P.seeds.map((s, i) => [`variant ${i + 1}`, () => { variant = i; build(sel); stats(); panel(); }, i === variant ? 'on' : '']),
    ['new seed', () => { P.seeds[variant] = Math.floor(Math.random() * 999); changed(); setTimeout(panel, 80); }],
    ['+ variant', () => { P.seeds.push(Math.floor(Math.random() * 999)); variant = P.seeds.length - 1; changed(); setTimeout(panel, 80); }]]);
  statsEl = ui.box(); statsEl.className = 'stats'; stats();
  ui.clear(body); ui.into(body);
  for (const [name, rows] of P.kind === 'palm' ? PALM : BRANCH) {
    ui.section(name);
    for (const [key, min, max, step = 0.01, label = key] of rows) ui.slider(P, key, { min, max, step, label, onChange: changed, base: base?.[key] });
  }
  if (P.kind !== 'palm') ui.buttons([['oak', 'oak leaves'], ['fine', 'fine leaves'], ['euc', 'hanging sickles'], ['needle', 'needle sprays']].map(([k, label]) => // leaf-cluster card (trees.js crownTexture)
    [label, () => { P.leafTex = k; changed(); setTimeout(panel, 80); }, (P.leafTex ?? 'oak') === k || (k === 'oak' && !['fine', 'euc', 'needle'].includes(P.leafTex)) ? 'on' : '']));
  ui.section('Colours');
  if (P.leaf) ui.colors(P.leaf, 'leaf shade/mid/lit', changed);
  if (P.frond) ui.colors(P.frond, 'frond shade/mid/lit', changed);
  if (P.boss) ui.colors(P.boss, 'pineapple dark/light', changed);
  if (P.fruitCol) ui.colors(P.fruitCol, 'dates dark/light', changed);
  ui.colors(P.bark, 'bark dark/light', changed);
  ui.into(foot);
}

layout();
for (const k of slots.keys()) build(k);
select(sel);
window.treelab = { presets, slots, select, build, orbit };
