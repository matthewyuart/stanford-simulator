# Stanford Simulator

A walkable, 1:1 stylised Stanford in the browser (Genshin Impact / Breath of the Wild look), built from USGS LiDAR
and OpenStreetMap. Three.js r160, plain ES modules, no build step.

Split out of [Triton](https://github.com/matthewyuart/triton), the exploration engine it grew up in. The engine files
(`kit.js`, `player.js`, `sky.js`, `nature.js`, `trees.js`, `fun.js`) are a copy taken at the split and now evolve here
on their own.

## Run it

```bash
python3 tools/serve.py 5190
```

Open http://localhost:5190/ (redirects to `stanford.html`).

`serve.py` takes a port. Each parallel agent should run its own server on its own port from its own clone or
worktree. Debug snapshots (`triton.snap(name)`) are written to `.snaps/`, which is git-ignored.

## Layout

| Path | What |
|---|---|
| `stanford.html`, `stanford.js` | the Stanford scene: terrain, ground paint, buildings, trees, props, world wiring |
| `kit.js` | app shell: renderer, shading (`toonShade`, `shadowAt`), input, movement, camera rig, jump, web-swing |
| `player.js` | the student and the bike: rig, poses, wheel contact |
| `landmarks-quad.js`, `landmarks-campus.js` | hand-modelled landmarks (Main Quad, Hoover Tower, Green Library, …) |
| `nature.js`, `sky.js`, `minimap.js`, `tiles3d.js` | grass and trees, sky and time of day, minimap, local-only Google 3D Tiles reference layer |
| `tools/` | data builders (`build_stanford.py`, `build_furniture.py`, `lidar_*.py`), `pack.py` (builds `dist/`), `serve.py` |
| `data/` | baked data; `data/pack/` is what the page loads |
| `AGENTS.md` | **rules for agents: read first** |
| `AGENTS-LOG.md` | change log; every change appends an entry |
| `data/styles/` | research and reference notes |

## Working in parallel

1. One task per branch: `git switch -c fix/<short-name>`.
2. Read `AGENTS.md`. Its file-ownership table keeps parallel agents out of each other's way. Keep edits small and
   local in the shared files (`kit.js`, `stanford.js`).
3. Run your own server on a free port, check in the browser (`triton.snap`, `triton.bench`,
   `renderer.getContext().getError()` must be 0), and add an `AGENTS-LOG.md` entry.
4. Open a PR against `main`. Don't commit `dist/` or `.snaps/`; `python3 tools/pack.py` rebuilds `dist/` locally.

## Data and licences

- Map data © OpenStreetMap contributors (ODbL).
- Elevation and trees: USGS 3DEP LiDAR (public domain).
- Vendored: three.js r160 (MIT), 3d-tiles-renderer 0.3.39 (Apache-2.0).
- The Google 3D Tiles layer is a local tuning aid only: it is never shipped, and nothing is derived from it.
- The raw LiDAR (~800 MB) is not in the repo. Re-fetch it with `tools/lidar_fetch.py` (see `tools/lidar_README.md`).
