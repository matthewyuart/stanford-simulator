// Fountain lab: every fountain on the Stanford map (fountain-presets.js) on one paved lawn, built by the same
// fountains.js the map uses, with sliders for the selected one. Edits rebuild it live; Save to game writes the
// presets landmarks-campus.js loads. Fountains switched off are still shown here (marked "off") so they can be tuned
// before going on the map.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createApp, styleMat } from '../src/kit.js';
import { field, terrain, grassLayer } from '../src/nature.js';
import { fountainParts } from '../src/fountains.js';
import { createWater, clearWater, addFountain } from '../src/water.js';
import FOLIAGE from '../src/foliage-presets.js';
import SAVED from '../src/fountain-presets.js';
import { LAB_LOOK, loadPresets, orbitCam, labPanel, fileButtons, sceneControls, disposeGroup } from './lab.js';

const V3 = THREE.Vector3;
const STORE = { file: 'fountain-presets.js', url: '/__fountains', draft: 'triton.fountainDraft', saved: SAVED, valid: d => d?.fountains };
const { presets, draft } = loadPresets(STORE);
const FS = presets.fountains;
const flat = field('0.0');
// lawn everywhere but inside each fountain's reach (x, z, r per slot), so grass never grows through water or paving
const HOLES = Array.from({ length: 32 }, () => new THREE.Vector3(0, 0, -1));
const lawn = { uniforms: { uHoles: { value: HOLES } }, glsl: name => `uniform vec3 uHoles[32]; float ${name}(vec2 p){ for (int i = 0; i < 32; i++) if (length(p - uHoles[i].xy) < uHoles[i].z) return 0.0; return 1.0; }\n` };
const slots = new Map(); // key -> { pos, a, group, info }
let scene, orbit = null, studentAt = null, sel = Object.keys(FS)[0];

createApp({
  ...LAB_LOOK, bounds: 400, start: { x: 0, z: 18, yaw: 0 },
  build(ctx) {
    scene = ctx.scene;
    const world = { colliders: [], solids: [], noCast: [], height: flat.js };
    scene.add(terrain(flat, [FOLIAGE.grass.lush[0], FOLIAGE.grass.lush[1]], { size: 900, seg: 8, y0: -1, y1: 1 }));
    const near = grassLayer(FOLIAGE.grass, { height: flat, mask: lawn }, 'near');
    scene.add(near); world.noCast.push(near);
    world.update = (dt, t, st) => {
      if (studentAt) { st.pos.copy(studentAt); studentAt = null; }
      near.userData.follow(orbit ? orbit.st.target : st.pos);
    };
    return world;
  },
});
const { U } = window.triton;
orbit = orbitCam(window.triton.renderer.domElement, { dist: 30, pitch: 0.3 });
scene.onBeforeRender = (r, s, cam) => { if (window.triton.freeCam) U.uFocus.value.copy(cam.position).multiplyScalar(2).sub(orbit.st.target); };

// how far a fountain reaches from its centre (plaza, seats, basin, jets, sculpture), for spacing and framing
const reach = P => Math.max(P.basin.r + P.basin.lip, (P.basin.r + P.basin.lip) * (P.basin.stretch ?? 1), P.plaza.r, P.seats.n ? P.seats.r + P.seats.tube : 0, P.ring.n ? P.ring.r : 0, P.claw.n ? 2.6 * P.claw.spread : 0, 2);
const height = P => Math.max(P.basin.h, ...P.tiers.map(t => t.y), 0) + P.spout.h + P.jet.h;
const layout = () => { // on a ring, each taking an arc as wide as it is, the camera outside looking in
  const keys = Object.keys(FS), w = keys.map(k => 2 * reach(FS[k]) + 10), R = Math.max(30, w.reduce((a, b) => a + b, 0) / (2 * Math.PI));
  for (const k of slots.keys()) if (!FS[k]) { disposeGroup(slots.get(k).group); slots.delete(k); }
  let s = 0;
  keys.forEach((k, i) => {
    const a = (s + w[i] / 2) / R; s += w[i];
    if (!slots.has(k)) slots.set(k, {});
    Object.assign(slots.get(k), { a, pos: new V3(Math.sin(a) * R, 0, Math.cos(a) * R) });
  });
};
// the water and jets of every fountain shown (src/water.js, as on the map), rebuilt once after any of them changes
let wet = null, wetQueued = false;
const wetLater = () => { if (wetQueued) return; wetQueued = true; queueMicrotask(() => { wetQueued = false; wet?.dispose(); clearWater();
  for (const s of slots.values()) if (s.info && s.group) addFountain(s.info, s.group.matrixWorld);
  wet = createWater({ scene }); }); };
window.triton.onFrame(dt => wet?.update(dt, null, null));
// the map pushes these parts into its building chunks; here each colour is a mesh with the map's flat style
function build(k) {
  const s = slots.get(k), P = FS[k];
  disposeGroup(s.group);
  const f = fountainParts(THREE, P), g = new THREE.Group();
  for (const [gs, col] of f.parts) {
    const geo = mergeGeometries(gs.map(x => { x = x.index ? x.toNonIndexed() : x; for (const a of Object.keys(x.attributes)) if (a !== 'position' && a !== 'normal') x.deleteAttribute(a); return x; }));
    const [c0, c1, y0, y1] = Array.isArray(col) ? col : [col, col, 0, 1];
    g.add(new THREE.Mesh(geo, styleMat(c0, c1, y0, y1, { side: THREE.DoubleSide })));
  }
  g.position.copy(s.pos); g.rotation.y = -P.rot * Math.PI / 180;
  scene.add(g);
  s.group = g; s.info = f; g.updateMatrixWorld(true); wetLater();
  const i = [...slots.keys()].indexOf(k); if (i < HOLES.length) HOLES[i].set(s.pos.x, s.pos.z, reach(P) + 0.6);
}
function select(k) {
  sel = k; layout();
  for (const key of slots.keys()) build(key);
  const s = slots.get(k), P = FS[k], r = reach(P), h = height(P);
  const yaw = s.a + 0.35, d = Math.max(12, r * 2.4 + h), right = new V3(Math.cos(yaw), 0, -Math.sin(yaw));
  orbit.st.yaw = yaw; orbit.st.pitch = 0.32;
  orbit.focus(s.pos.clone().setY(Math.min(h, 4) * 0.4).addScaledVector(right, d * 0.14), d);
  studentAt = s.pos.clone().addScaledVector(right, -(r + 1.5)); // the student stands at the edge, for scale
  panel();
}

// ---------------------------------------------------------------- sidebar
const ui = labPanel('Fountain lab', 'Every fountain on the map, built from fountain-presets.js. Pick one and tune it.');
const top = ui.box(), body = ui.box(), foot = ui.box();
const file = (ui.into(foot), fileButtons(ui, presets, () => FS[sel], () => { layout(); select(FS[sel] ? sel : Object.keys(FS)[0]); }, STORE));
ui.into(foot).section('Scene'); sceneControls(ui, orbit);
if (draft) ui.say('Restored your unsaved draft (Revert drops it).');

const BLOCKS = [
  ['basin', 'Basin', [['r', 0, 12, 0.05, 'radius'], ['sides', 3, 48, 1], ['h', 0, 1.5, 0.01, 'rim height'], ['lip', 0, 1.2, 0.01, 'rim width'], ['depth', 0, 0.5, 0.01, 'water below rim'], ['stretch', 1, 12, 0.05, 'stretch (trough)']]],
  ['hub', 'Centre hub', [['r', 0, 3, 0.05, 'radius'], ['h', 0, 2, 0.01, 'height']]],
  ['spout', 'Spout / finial', [['h', 0, 2, 0.01, 'height'], ['r', 0.05, 0.6, 0.01, 'radius']]],
  ['jet', 'Centre jet', [['h', 0, 12, 0.05, 'height'], ['w', 0.02, 0.4, 0.005, 'width'], ['crown', 0, 2, 0.01, 'spray crown']]],
  ['ring', 'Ring of jets', [['n', 0, 72, 1, 'jets'], ['r', 0, 10, 0.05, 'radius'], ['h', 0, 12, 0.05, 'height'], ['w', 0.01, 1, 0.005, 'width']]],
  ['plaza', 'Plaza', [['r', 0, 24, 0.1, 'paving radius']]],
  ['seats', 'Seat walls', [['n', 0, 8, 1, 'walls'], ['r', 2, 24, 0.1, 'radius'], ['arc', 0.02, 0.5, 0.005, 'arc (of circle)'], ['rot', -180, 180, 0.5, 'rotation °'], ['tube', 0.1, 0.8, 0.01, 'thickness'], ['h', 0.5, 3, 0.01, 'height ×']]],
  ['claw', 'Sculpture (Claw)', [['n', 0, 7, 1, 'blades'], ['scale', 0.3, 2, 0.01, 'height ×'], ['spread', 0.3, 2, 0.01, 'reach ×'], ['width', 0.3, 2, 0.01, 'width ×'], ['twist', 0, 3, 0.01], ['curl', 0, 2, 0.01, 'hook curl'], ['rock', 0.3, 2, 0.01, 'rock base ×']]],
];
const TIER = [['y', 0.3, 6, 0.01, 'bowl top'], ['r', 0.1, 4, 0.01, 'bowl radius'], ['depth', 0.05, 1, 0.01, 'bowl depth'], ['foot', 0.05, 1, 0.01, 'bowl foot ×'], ['stem', 0.05, 1.2, 0.01, 'stem radius']];
const COLS = [['stone', 'stone'], ['water', 'water'], ['tierWater', 'bowl water'], ['plaza', 'paving'], ['seat', 'seat walls']];

let saved = null; // the saved presets, for highlighting edited sliders
import(`../src/fountain-presets.js?t=${Date.now()}`).then(m => { saved = m.default; panel(); });
let pending = 0;
const changed = () => { file.touched(); clearTimeout(pending); pending = setTimeout(() => { build(sel); stats(); }, 60); };
let statsEl = null;
const stats = () => {
  const s = slots.get(sel), P = FS[sel]; if (!s?.info || !statsEl) return;
  statsEl.textContent = `${Math.round(s.info.tris).toLocaleString()} tris · reach ${reach(P).toFixed(1)} m · top ${height(P).toFixed(1)} m\nmap (${P.x.toFixed(1)}, ${P.z.toFixed(1)})${P.osm ? ` · OSM node ${P.osm}` : ''}`;
};
// one colour swatch bound to obj[key] (ui.colors binds arrays)
const swatch = (obj, key, label) => {
  const row = ui.box(); row.className = 'colors'; row.innerHTML = `<span>${label}</span>`;
  const c = document.createElement('input'); c.type = 'color'; c.value = obj[key];
  c.addEventListener('input', () => { obj[key] = c.value; changed(); }); row.append(c);
};

function panel() {
  ui.clear(top); ui.into(top);
  ui.buttons(Object.keys(FS).map(k => [FS[k].label + (FS[k].on ? '' : ' (off)'), () => select(k), k === sel ? 'on' : '']));
  statsEl = ui.box(); statsEl.className = 'stats'; stats();
  const P = FS[sel], base = saved?.fountains?.[sel];
  ui.clear(body); ui.into(body);
  ui.section('On the map');
  ui.check(P, 'on', { label: 'build on the map', onChange: () => { file.touched(); panel(); } });
  ui.slider(P, 'x', { min: -1500, max: 1500, step: 0.1, label: 'x (east)', onChange: () => { file.touched(); stats(); }, base: base?.x });
  ui.slider(P, 'z', { min: -1500, max: 1500, step: 0.1, label: 'z (south)', onChange: () => { file.touched(); stats(); }, base: base?.z });
  ui.slider(P, 'rot', { min: -180, max: 180, step: 0.1, label: 'rotation °', onChange: changed, base: base?.rot });
  for (const [key, name, rows] of BLOCKS) {
    ui.section(name);
    for (const [k, min, max, step = 0.01, label = k] of rows) ui.slider(P[key], k, { min, max, step, label, onChange: changed, base: base?.[key]?.[k] });
    if (key === 'ring') ui.check(P.ring, 'line', { label: 'in a line (along rotation)', onChange: changed });
  }
  ui.section('Tiers');
  P.tiers.forEach((T, i) => {
    ui.buttons([[`tier ${i + 1}: remove`, () => { P.tiers.splice(i, 1); changed(); setTimeout(panel, 80); }]]);
    for (const [k, min, max, step, label] of TIER) ui.slider(T, k, { min, max, step, label, onChange: changed, base: base?.tiers?.[i]?.[k] });
  });
  ui.buttons([['+ tier', () => {
    const last = P.tiers[P.tiers.length - 1];
    P.tiers.push(last ? { y: last.y + 0.9, r: Math.max(0.3, last.r * 0.5), depth: 0.25, foot: 0.25, stem: Math.max(0.1, last.stem * 0.5) } : { y: 1.6, r: 1.6, depth: 0.4, foot: 0.3, stem: 0.5 });
    changed(); setTimeout(panel, 80);
  }]]);
  ui.section('Colours');
  for (const [k, label] of COLS) swatch(P.col, k, label);
  ui.colors(P.col.jet, 'jets base/top', changed);
  ui.colors(P.col.bronze, 'bronze dark/light', changed);
  swatch(P.col, 'rock', 'sculpture base');
  ui.into(foot);
}

layout();
for (const k of slots.keys()) build(k);
select(sel);
window.fountainlab = { presets, slots, select, build, orbit };
