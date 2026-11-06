# Stanford Simulator

A walkable, 1:1 stylised Stanford in the browser (Genshin Impact / Breath of the Wild look), built from USGS LiDAR
and OpenStreetMap. Three.js r160 and plain ES modules: the source runs as-is in development, and esbuild bundles it for the web.

Split out of [Triton](https://github.com/matthewyuart/triton), the exploration engine it grew up in.

## Run it

```bash
python3 tools/serve.py 5190
```

Open http://localhost:5190/. The server only answers on this machine. No install needed.

| Page | Where |
|---|---|
| The map | http://localhost:5190/ |
| Tree, grass and fountain labs (local only) | http://localhost:5190/labs/treelab.html, `grasslab.html`, `fountainlab.html` |
| Sky tuner (local only) | `triton.skyPanel()` in the console on the map |
| Google 3D Tiles reference (local only) | press G on the map |

Debug snapshots (`triton.snap(name)`) are written to `.snaps/`, which is git-ignored.

## Layout

| Path | What |
|---|---|
| `index.html` | the page: loading screen, then `src/stanford.js` |
| `src/stanford.js` | the Stanford scene: terrain, ground paint, buildings, trees, props, world wiring |
| `src/kit.js` | app shell: renderer, shading, input, movement, camera rigs, jump, web-swing |
| `src/settings.js` | the one panel: keybinds, abilities, display, online |
| `src/player.js` | the student and the bike: rig, poses, wheel contact |
| `src/landmarks-*.js`, `src/row-*.js`, `src/png-garden.js`, `src/fountains.js` | hand-modelled landmarks |
| `src/nature.js`, `trees.js`, `sky.js`, `clouds.js`, `minimap.js`, `areas.js` | grass and trees, sky and time of day, minimap, place names |
| `src/net.js`, `worker/` | multiplayer: the browser client and the Cloudflare room |
| `labs/` | local-only tuning tools. Never in the public build |
| `tools/` | `serve.py` (dev server), `build.mjs` (public build), `mp_smoke.mjs` (multiplayer test), data builders |
| `data/` | baked data; `data/pack/` is what the page loads |
| `AGENTS.md`, `docs/` | rules for agents (read first), change log, requests |

## Building and deploying

The public site is `dist/`, written by `tools/build.mjs`: bundled, minified, content-hashed, about 2.5 MB over the wire and
about 20 requests. It holds only what the script writes, and the build fails if lab code or dev tools reach it.

```bash
npm install
```

```bash
npm run mp
```

That builds and serves the real thing on Cloudflare's local runtime at http://localhost:8787 (no account needed). Open two
windows to see each other. `npm run mp:test` checks the room while it runs.

To publish, once, on an account you own:

```bash
npx wrangler login
```

```bash
npm run deploy
```

Static files and the multiplayer room deploy together as one Worker. `vercel.json` still builds the same `dist/` (single-player: Vercel has no room
behind it), so the existing project keeps working until you switch over.

## Multiplayer

`worker/index.js` is one Durable Object per room, holding up to 32 players. Clients send their position 10 times a second, only
while moving and only with someone else in the room; the room sends one batched update per tick, and only for players who moved. Connecting,
names and the on/off switch live in Settings > Online. There are no accounts, and positions are not stored.

What it does not do yet: more than one room per 32 players (the 33rd waits and retries), server-side movement checks (clients are
trusted, within the map bounds), showing remote players' bikes (riders look like fast runners), moderation of names beyond stripping markup.

What it costs, from [Cloudflare's pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) (Nov 2026). Incoming messages bill at 20:1,
outgoing ones are free, and static files are free:

| | Free plan | $5/month plan |
|---|---|---|
| Player-hours of movement included (at 10 messages/s) | about 55 a day | about 555 a month, then $0.27 per 1,000 more |
| Room time awake included (128 MB) | about 28 hours a day | about 868 hours a month (one room all month is 720), then about $0.006 per hour |

Over a Free plan limit, rooms stop working until the 00:00 UTC reset; the game itself keeps running single-player.

## Data and licences

- Map data © OpenStreetMap contributors (ODbL).
- Elevation and trees: USGS 3DEP LiDAR (public domain).
- Vendored: three.js r160 (MIT), 3d-tiles-renderer 0.3.39 (Apache-2.0, local only).
- The Google 3D Tiles layer is a local tuning aid only: it is never shipped, and nothing is derived from it.
- The raw LiDAR (~800 MB) is not in the repo. Re-fetch it with `tools/lidar_fetch.py` (see `tools/lidar_README.md`).
