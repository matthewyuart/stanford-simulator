---
name: spot-fixes
description: Fix places in the Stanford map that look wrong, using parallel subagents and real reference photos. Use when the user lists spots ("pos x, y, z  ground g  yaw n: this is wrong") or names landmarks to fix or rebuild from how they look in real life.
---

# Spot fixes

The main session stays a dispatcher and reviewer. Subagents research photos and edit. The user walks the map, copies
positions from the debug HUD and says what's off; you turn that into fixes that match reality.

Read `AGENTS.md` first. This adds to its rules.

## 1. Read the list

Each item is usually `pos x, y, z  ground g  yaw n` plus a complaint, or just a landmark name.

- Coordinates are local metres: +x east, +z south, origin Main Quad courtyard.
- Identify the place from the map data (`data/building-index.json`, OSM), not from memory.
- A `y` well above `ground` usually means the player was mid-jump (charge jump reaches 12 m+), not on a surface. Check
  before calling it a bug: `stanford.solid.surfaceAt`, `walk.at`.
- Terse complaints: don't block on them. Have the agent reproduce the view and state its reading. If it finds nothing
  wrong, bring the question back to the user rather than guessing.

## 2. Group, then dispatch in parallel

One agent per cluster of spots that share a file region, about 8 at most, all launched in one message with
`run_in_background: true`. Group by code, not by geography:

| Cluster | Where the code lives |
|---|---|
| Main Quad | `src/landmarks-quad.js` |
| A campus landmark | its own builder in `src/landmarks-campus.js` |
| Wrong colours | `data/styles/*.json` (re-pack with `tools/pack_data.py`) |
| Racks, lamps, props | `streetProps()` and placement in `src/stanford.js` |
| Terrain and ground paint | grading and `paintGroundInto` in `src/stanford.js` |

Give each agent a short role prefix for its snapshots. If an agent dies on a network error, resume it with
`SendMessage` so it keeps its context, and tell it to re-Read files first.

## 3. The brief (every agent gets all of this)

- Read `AGENTS.md`. The user's complaint, close to verbatim, with positions and yaw.
- **Find real ground-level photos before modelling:** Wikimedia Commons, architect and contractor pages, ArchDaily,
  stanford.edu, Stanford Daily, Mapillary, Google Maps photos in the browser. Satellite and LiDAR give plan and heights
  only. Finishes, railings and details guessed from them have been wrong (a steel grating footbridge was first modelled
  as concrete with a pier).
- **Report honestly:** which photos were actually viewed and what each changed, what is inferred with no photo, gaps.
- **A failed image read is not a view:** an image read can return `[media removed: request limit]` instead of the picture.
  That image was not seen, so don't describe it, list it as viewed or build from it. Retry later, or say so. This applies
  to the main session's review too: an agent once invented details from photos it never saw, and reviews were written
  from snapshots that hadn't loaded.
- Reproduce the user's view first and save a before snapshot, then compare against the photos and iterate.
- Style and budgets from `AGENTS.md`: low-poly, flat colour plus gradients, ≤ 20k tris per building, no new draw calls
  or materials if possible.
- Done = matches photos from the user's view and at ground level, no console errors, GL error 0, bench before and after,
  a note in `docs/AGENTS-LOG.md`, no commit.

### Rules to repeat in the brief (each one cost us something)

- **Editing:** shared files take small exact `Edit` calls only, re-Read right before each. No scripted read-modify-write:
  it can silently overwrite another agent's edit. Never revert or `git checkout`.
- **Privacy:** never put the user's email in a web request, including curl `User-Agent` headers. Use a generic client name
  even if a site asks for contact details.
- **Logins:** no creating or using accounts. If an asset sits behind a login, report the link so the user can fetch it.
- **Third-party models:** `AGENTS.md` forbids importing them. Only if the user explicitly asks, and only with a licence
  that allows it (record source, author, licence). Downloads go in their own scratch directory and are never executed.
- **Servers:** own port with `python3 tools/serve.py <unusual port>`, in your own tab. Leave other ports alone. Don't
  assume any server is up. Stop your server when done.
- **Tabs:** close them when done. Stale game tabs keep using the GPU: leftovers took spawn from about 18 ms to 30 ms and
  made every other agent's bench meaningless.
  `preview_start` with a server name loads the game into the `seed` tab, so start your own server with `tools/serve.py`
  and use `tabs_create` plus `navigate` instead.
- **Viewport:** a hidden pane reports 0x0 and a false GL error 1286. On a loaded page, `resize_window` to 1276x900 first
  (it fails on a blank tab), then reload, and reset to the desktop preset at the end.
- **Benching:** frame times are noise while other agents run. Compare fresh loads, alternated, several runs each, and
  rely on draw calls and triangles when the ms overlap. For an A/B copy, note `tools/serve.py` serves its own repo root,
  so run the baseline's own copy of it or both sides are the same build.
- **Syntax:** check a `.mjs` copy with `node --check`, since a plain `.js` check can miss real errors.
- **Silent failures:** a landmark module that fails to parse only logs `console.warn`, so an errors-only console read looks
  clean. Confirm `campusStats` is present and lists your builder.

### Engine facts to pass on

- `separateCoplanar` pushes overlapping faces apart and can move a wall back by about 1 m. Keep overlays at least 9 cm
  proud of a wall, or tilt them more than about 3 degrees. It also causes doubled paving joints and glass losing to the
  wall behind it.
- Replacing an OSM building: add its id to `replaces` and the builder to `builders` in `src/landmarks-campus.js`.
- Paving instead of lawn: add the polygon to `PAVED` in `src/stanford.js`, which also removes the grass blades there.
- Trees in sunken or raised zones need `groundTop()`, and lamps may need filtering (see `seqNoLamp`).
- The map and the 2020 LiDAR predate recent buildings (CoDa, the 2025 GSE). Those need photos for heights too.

## 4. Review every result yourself

An agent's report is a claim. For each one:

- Read its after snapshots, including the user's exact view.
- Tell the user what changed and what is still off, plainly, with sources. Flag anything inferred or invented, like a
  position no source confirmed. Say so when a result missed what was asked (no ground photos, rack on the wrong side).
- If the result is weak, resume the same agent with `SendMessage` and name exactly what to fix.

## 5. Final check, with everything loaded together

After the last agent, with no other game tabs open:

```js
await triton.snap('x', 10);                       // viewport resized first
const gl = triton.renderer.getContext(); gl.getError();   // clear a stale error
for (const [x, z, yaw] of SPOTS) {
  stanford.pos.set(x, stanford.heightAt(x, z), z);
  triton.look(yaw, 0, 0);
  await triton.snap('final-' + x, 10);
  const b = await triton.bench(20);
  console.log(b.ms, b.calls, b.mtris, gl.getError());
}
```

Then confirm `campusStats` lists every builder, read the console, bench spawn, and close your tabs.

## 6. Commit

Agents don't commit. Commit when the user asks. Other sessions may share this tree, so check `git status` and `git log`
first and say what you're including.
