# Triton: overnight agent rules (read fully before touching anything)

Several agents work on the Stanford map (`index.html`, code in `src/`) at the same time. The main session integrates.

Fixing a list of wrong spots or landmarks? Follow the workflow in `.claude/skills/spot-fixes/SKILL.md` (`/spot-fixes`).

## Goals
1. **Real Stanford:** buildings and places should look like the ones people walk through every day: massing,
   arcades, rooflines, materials, colours, openings, trees and ground. Cross-reference real photos (Wikimedia
   Commons, stanford.edu, news, Mapillary, Google Earth viewed in the browser) against in-game snapshots, and iterate.
2. **Genshin Impact / Breath of the Wild look and feel:** stylised, painterly-clean, readable, atmospheric.
3. **Light and fast:** no quality loss, but stay inside the frame budget (below).

## File ownership: edit only your files and regions
All paths below are in `src/` unless they say otherwise.
| Owner | Files / regions |
|---|---|
| player+bike agent | `player.js`; in `kit.js` only `figure()` and the `// ---- input` + `// ---- character + camera rig state` sections inside `createApp` (movement, camera rig) |
| sky/TOD/minimap agent | `sky.js`, `minimap.js`; in `kit.js` the palettes, `U`, `applyPalette`, `mixPalette`, `skyDome`, `FOG`, `// ---- time of day`; in `stanford.js` `buildingMat()` (night windows), `propMat()`/`PROTOS.lamp` (lamp glow), the `createApp({...})` palette/sun config, and the impostor `bakeImpostors()` hook |
| quad landmark agent | `landmarks-quad.js` only |
| campus landmark agent | `landmarks-campus.js` only |
| UI agent | `settings.js` (the one in-game panel: every player-facing control goes here), `ui.js` (title screen and flyover, character editor, account panel), `hud.css` (the brand tokens: one font, one text colour `--ink`, `.glass` panels), the title markup in `index.html` |
| touch agent | `touch.js` (touch controls), the `/* ---- mobile */` block at the end of `hud.css` |
| online agent | `net.js`, `worker/`, `wrangler.jsonc`, `tools/mp_smoke.mjs` |
| optimisation agent | `tools/`, `data/` formats, `loader.js`, the data-loading block at the very top of `stanford.js` (from `const load = async` to the `]);` of that `Promise.all`), the `index.html` loading UI |
| research agent | docs in `data/styles/` only |

If you need a change outside your area, write it into `docs/AGENTS-REQUESTS.md` as `- [your role] file:fn: what and why`;
the main session applies it. When you must edit a shared file (kit.js, stanford.js), use the Edit tool with small
exact replacements, and re-Read right before editing: others edit those files too. Never rewrite a whole shared file.

## What ships, what doesn't
- `labs/` (tree, grass and fountain labs, the sky tuner, Google 3D Tiles) is **local only**. `tools/build.mjs` writes `dist/` from an
  explicit list and fails if lab code gets in. Never import `labs/` from `src/` except the guarded `labs/dev.js` line in `stanford.js`.
- Tuning controls belong in `labs/`, player controls in Settings (`settings.js`). No other panels on the map.
- Every piece of UI follows `hud.css`: inherit the font, text in `var(--ink)` only (opacity for hierarchy), panels are `.glass` (blur + darken), no coloured fills or accents.

## Running and looking
- `python3 tools/serve.py <port>` serves the repo (no-cache, this machine only). Use a free port and leave other agents' servers alone.
  The map is at `/`, the labs at `/labs/treelab.html`, `/labs/grasslab.html`, `/labs/fountainlab.html`.
- `npm run mp` serves the built site with the multiplayer worker at http://localhost:8787; `npm run mp:test` checks the room.
- Use the built-in browser tools (`mcp__Claude_Browser__*`), but **open your own tab** with `tabs_create` and pass
  its `tabId` on every call. Never drive the `seed` tab or other agents' tabs.
- The pane is often hidden, so rAF is throttled. Step frames yourself:
  - `await triton.snap('<role>-<name>', 30)` renders 30 frames and saves `.snaps/<role>-<name>.png`,
    which you can Read.
  - Prefix snap names with your role.
- Console handles:
  - `stanford.pos.set(x, y, z)`: move the player; use `stanford.heightAt(x, z)` for y.
  - `stanford.go(lat, lon)`: move to real coordinates.
  - `triton.look(yaw, pitch, rig, zoom)`: aim the camera. rig 0 = Explore (default), 1 = Cinematic, 2 = Poster, 3 = Ultrawide.
  - `triton.freeCam = { pos:[x,y,z], at:[x,y,z] }`: free camera; set it back to `null` afterwards.
  - `triton.bench(n)`: GPU-synced ms per frame, draw calls and triangles.
  - `triton.setQuality('high')`.
  - `stanford.layers`: scene layers, for profiling.
- After the page loads, call `await triton.snap('x', 2)` before the first `stanford.pos` use.
- The page opens on the title screen (`triton.title` is truthy, the camera is flying, the player is parked under a landmark). To test the game itself: `triton.ui.play()` then `triton.step(40)`.
- Wait about 15 s after `navigate` for the world to build.
- Coordinates are local metres: +x east, +z south, origin = Main Quad courtyard. `stanford.proj(lat, lon)` gives [x, z].
- Check the console after loading (`read_console_messages`, onlyErrors). Run `triton.renderer.getContext().getError()`
  and it must be 0. Syntax-check JS with `node -e` (see the existing pattern) before loading.

## Budgets (High, spawn view, the pane's 1276x1598 at dpr 2)
- The whole frame is at ~9-10 ms now. Your addition must cost ≤ 0.5 ms unless the main session agrees.
- Merge geometry and instance repeats. One landmark building should be ≤ 20k triangles, merged into ≤ 3 draw calls.
- Prefer the `addBuilding` path (batched chunks, facade shader) and shared materials. A new
  ShaderMaterial per building is not acceptable.

## Art direction
- Flat colour plus gradients, crisp silhouettes, two-tone sun/shade lighting with the cool sky-borrowed shade colour
  (`uShadeColor`), soft distance fog to the horizon colour.
- No photo textures. Small procedural or canvas textures are fine where Genshin/BotW would paint detail
  (stone courses, roof tile rows), but keep them flat and graphic.
- Stanford palette: buff sandstone (#d3b68a … #e8d4ad), red clay tile (#b4573a), cardinal red (#8c1515),
  golden dry grass, coast live oak greens.
- Reference third-party 3D models, Minecraft maps, Google Earth etc. **only visually**. Do not import their files
  into the project (licences, and they wouldn't match the style). Model it yourself.

## Shipping
A push to `main` deploys to stanfordsimulator.com if `npm run check` passes on GitHub (`.github/workflows/deploy.yml`), and rolls
back by itself if the live site is unhealthy afterwards. Run `npm run check` before you push. Setup and the rules: `START.md`.

## Done means
Your feature works in a snapshot, adds no console errors, shows no regression at the spawn view (`triton.bench`
before and after, reported), and you leave a short note in `docs/AGENTS-LOG.md`
(`## <role> <time>: what changed, where, numbers, known gaps`).
