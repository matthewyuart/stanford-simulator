# Triton

A walkable, 1:1 stylised Stanford in the browser (Genshin Impact / Breath of the Wild look), built from USGS LiDAR
and OpenStreetMap. Three.js r160, plain ES modules, no build step.

## Run it

```bash
python3 explorations/tools/serve.py 5173
```

Open http://localhost:5173/stanford.html.

`serve.py` takes a port. Each parallel agent should run its own server on its own port (5174, 5175, …) from its own
clone or worktree. Debug snapshots (`triton.snap(name)`) are written to `explorations/.snaps/`, which is git-ignored.

## Layout

| Path | What |
|---|---|
| `explorations/stanford.html`, `stanford.js` | the Stanford scene: terrain, ground paint, buildings, trees, props, world wiring |
| `explorations/kit.js` | app shell: renderer, shading (`toonShade`, `shadowAt`), input, movement, camera rig, jump, web-swing |
| `explorations/player.js` | the student and the bike: rig, poses, wheel contact |
| `explorations/landmarks-quad.js`, `landmarks-campus.js` | hand-modelled landmarks (Main Quad, Hoover Tower, Green Library, …) |
| `explorations/nature.js`, `sky.js`, `minimap.js`, `tiles3d.js` | grass and trees, sky and time of day, minimap, local-only Google 3D Tiles reference layer |
| `explorations/tools/` | data builders (`build_stanford.py`, `build_furniture.py`, `lidar_*.py`), `pack.py` (builds `dist/`), `serve.py` |
| `explorations/data/` | baked data; `data/pack/` is what the page loads |
| `explorations/AGENTS.md` | **rules for agents: read first** |
| `explorations/AGENTS-LOG.md` | change log; every change appends an entry |
| `explorations/data/styles/` | research and reference notes |

## Working in parallel

1. One task per branch: `git switch -c fix/<short-name>`.
2. Read `explorations/AGENTS.md`. Its file-ownership table keeps parallel agents out of each other's way. Keep
   edits small and local in the shared files (`kit.js`, `stanford.js`).
3. Run your own server on a free port, check in the browser (`triton.snap`, `triton.bench`,
   `renderer.getContext().getError()` must be 0), and add an `AGENTS-LOG.md` entry.
4. Open a PR against `main`. Don't commit `dist/` or `.snaps/`; `python3 explorations/tools/pack.py` rebuilds
   `dist/` locally.

## Data and licences

- Map data © OpenStreetMap contributors (ODbL).
- Elevation and trees: USGS 3DEP LiDAR (public domain).
- Vendored: three.js r160 (MIT), 3d-tiles-renderer 0.3.39 (Apache-2.0).
- The Google 3D Tiles layer is a local tuning aid only: it is never shipped, and nothing is derived from it.
- The raw LiDAR (~800 MB) is not in the repo. Re-fetch it with `explorations/tools/lidar_fetch.py`
  (see `explorations/tools/lidar_README.md`).
