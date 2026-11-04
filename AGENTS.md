# Triton: overnight agent rules (read fully before touching anything)

Several agents work on the Stanford map (`stanford.html`) at the same time. The main session integrates.

Fixing a list of wrong spots or landmarks? Follow the workflow in `.claude/skills/spot-fixes/SKILL.md` (`/spot-fixes`).

## Goals
1. **Real Stanford:** buildings and places should look like the ones people walk through every day: massing,
   arcades, rooflines, materials, colours, openings, trees and ground. Cross-reference real photos (Wikimedia
   Commons, stanford.edu, news, Mapillary, Google Earth viewed in the browser) against in-game snapshots, and iterate.
2. **Genshin Impact / Breath of the Wild look and feel:** stylised, painterly-clean, readable, atmospheric.
3. **Light and fast:** no quality loss, but stay inside the frame budget (below).

## File ownership: edit only your files and regions
| Owner | Files / regions |
|---|---|
| player+bike agent | `player.js` (new); in `kit.js` only `figure()` and the `// ---- input` + `// ---- character + camera rig state` sections inside `createApp` (movement, camera rig) |
| sky/TOD/minimap agent | `sky.js`, `minimap.js` (new); in `kit.js` the palettes, `U`, `applyPalette`, `mixPalette`, `skyDome`, `FOG`, `// ---- time of day`; in `stanford.js` `buildingMat()` (night windows), `propMat()`/`PROTOS.lamp` (lamp glow), the `createApp({...})` palette/sun config, and the impostor `bakeImpostors()` hook |
| quad landmark agent | `landmarks-quad.js` only |
| campus landmark agent | `landmarks-campus.js` only |
| optimisation agent | `tools/`, `data/` formats, `loader.js` (new), the data-loading block at the very top of `stanford.js` (from `const load = async` to the `]);` of that `Promise.all`), `stanford.html`/`index.html` loading UI |
| research agent | docs in `data/styles/` only |

If you need a change outside your area, write it into `AGENTS-REQUESTS.md` as `- [your role] file:fn: what and why`;
the main session applies it. When you must edit a shared file (kit.js, stanford.js), use the Edit tool with small
exact replacements, and re-Read right before editing: others edit those files too. Never rewrite a whole shared file.

## Running and looking
- The dev server is already running at http://localhost:5173 (no-cache). **Never stop or restart it.**
  - Working from your own clone or worktree (see the repo README)? Start your own server on a free port with
    `python3 tools/serve.py <port>`, and leave 5173 and everyone else's ports alone.
- Use the built-in browser tools (`mcp__Claude_Browser__*`), but **open your own tab** with `tabs_create` and pass
  its `tabId` on every call. Never drive the `seed` tab or other agents' tabs.
- The pane is often hidden, so rAF is throttled. Step frames yourself:
  - `await triton.snap('<role>-<name>', 30)` renders 30 frames and saves `.snaps/<role>-<name>.png`,
    which you can Read.
  - Prefix snap names with your role.
- Console handles:
  - `stanford.pos.set(x, y, z)`: move the player; use `stanford.heightAt(x, z)` for y.
  - `stanford.go(lat, lon)`: move to real coordinates.
  - `triton.look(yaw, pitch, rig, zoom)`: aim the camera. rig 0 = Explore, 1 = Cinematic.
  - `triton.freeCam = { pos:[x,y,z], at:[x,y,z] }`: free camera; set it back to `null` afterwards.
  - `triton.bench(n)`: GPU-synced ms per frame, draw calls and triangles.
  - `triton.setQuality('high')`.
  - `stanford.layers`: scene layers, for profiling.
- After the page loads, call `await triton.snap('x', 2)` before the first `stanford.pos` use.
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

## Done means
Your feature works in a snapshot, adds no console errors, shows no regression at the spawn view (`triton.bench`
before and after, reported), and you leave a short note in `AGENTS-LOG.md`
(`## <role> <time>: what changed, where, numbers, known gaps`).
