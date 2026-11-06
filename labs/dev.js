// Local-only tools for the map, loaded by src/stanford.js on localhost and stubbed out of the public build:
//   G cycles the Google 3D Tiles reference layer (tiles3d.js); console: triton.skyPanel() opens the sky tuner.
import { TWEAK_ROWS, TWEAK } from '../src/sky.js';
import { googleTiles } from './tiles3d.js';

const CSS = `.tune { position: fixed; right: 24px; bottom: 24px; z-index: 3; display: grid; gap: 6px; padding: 16px 18px; min-width: 260px; max-height: calc(100vh - 48px); overflow-y: auto;
  background: rgba(14, 18, 70, .42); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px); border: 1px solid rgba(255,255,255,.12); }
.tune label { display: grid; grid-template-columns: 116px 1fr 34px; align-items: center; gap: 12px; font-size: 12px; letter-spacing: .14em; text-transform: uppercase; color: var(--dim); }
.tune input { width: 100%; accent-color: #ff5a2a; }
.tune b { font-weight: 400; font-size: 11px; letter-spacing: 0; text-align: right; font-variant-numeric: tabular-nums; color: var(--ink); }
.tune .btns { display: flex; gap: 8px; }
.tune button { margin-top: 4px; padding: 6px 14px; font: inherit; font-size: 12px; letter-spacing: .3em; text-transform: uppercase; color: var(--ink); background: none; border: 1px solid rgba(255,255,255,.4); cursor: pointer; }`;

// One slider per sky tweak (with its value), Reset and Copy. Calling it again closes it.
function skyPanel(day) {
  const open = document.querySelector('.tune'); if (open) return void open.remove();
  if (!document.getElementById('tune-css')) document.head.append(Object.assign(document.createElement('style'), { id: 'tune-css', textContent: CSS }));
  const el = document.createElement('div'); el.className = 'tune';
  const inputs = {};
  const fmt = (v, step) => step >= 1 ? String(Math.round(v)) : v.toFixed(2);
  for (const [k, label, min, max, step, def] of TWEAK_ROWS) {
    const row = document.createElement('label');
    row.innerHTML = `<span>${label}</span><input type="range" min="${min}" max="${max}" step="${step}"><b></b>`;
    const inp = row.querySelector('input'), out = row.querySelector('b');
    const show = () => { inp.value = day.tweak[k]; out.textContent = fmt(day.tweak[k], step); };
    inp.addEventListener('input', () => { day.tweak[k] = +inp.value; out.textContent = fmt(+inp.value, step); day.retweak(); });
    row.addEventListener('dblclick', () => { day.tweak[k] = def; show(); day.retweak(); }); // double-click: reset one
    inputs[k] = show; show(); el.append(row);
  }
  const btns = document.createElement('div'); btns.className = 'btns';
  const reset = Object.assign(document.createElement('button'), { textContent: 'Reset' });
  reset.onclick = () => { Object.assign(day.tweak, TWEAK); for (const f of Object.values(inputs)) f(); day.retweak(); };
  const copy = Object.assign(document.createElement('button'), { textContent: 'Copy' });
  copy.onclick = () => {
    const diff = Object.fromEntries(Object.entries(day.tweak).filter(([k, v]) => v !== TWEAK[k]));
    navigator.clipboard?.writeText(JSON.stringify(diff)).then(() => { copy.textContent = 'Copied'; setTimeout(() => copy.textContent = 'Copy', 1200); }, () => {});
  };
  btns.append(reset, copy); el.append(btns);
  document.body.append(el);
}

export function devTools(stanford, triton) {
  triton.skyPanel = () => skyPanel(triton.tod);
  googleTiles(stanford, triton);
}
