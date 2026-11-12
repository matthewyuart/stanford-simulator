# Triton style handoff: how to make anything look and move like Stanford Simulator

Read this before you model, shade, light, animate or tune anything. It is the whole look in one place, with the exact
numbers from the code. If this file and the code disagree, the code wins: fix this file. Every claim names its source.

The look in one line: **a real place at 1:1, drawn as clean low-poly shapes in flat colour and gentle gradients, lit
by one designed two-tone sun, painted only where Genshin Impact or Breath of the Wild would paint, finished like film.
Characters are chunky low-poly people who move like real people (measured gaits, planted feet) and like a superhero
when they leave the ground.**

---

## 0. The five rules that decide every argument

1. **Real first, then stylised.** Massing, proportions, rooflines, materials, colours, openings, trees and ground are
   taken from the real thing (LiDAR heights, OSM footprints, photos), then simplified. Never invent what you could
   measure. Never stylise away what makes a place recognisable.
2. **Colour, not texture.** Every colour is a function of the material's flat albedo, height (gradient), the sun
   (two-tone), distance (fog) and time of day. No photo textures, ever.
3. **Shade keeps hue.** Shadow is the surface's own colour multiplied darker and cooler. It is never a lerp toward a
   grey or lavender (cardinal stays red, sandstone stays buff, grass stays green).
4. **Clean silhouettes, painterly interiors.** Edges and shadow edges are crisp. Break-up (brush dabs, leaf dabs, grass
   tufts) lives inside surfaces, never as a screen-space overlay, never as outlines.
5. **Light and fast.** The frame is ~9-10 ms at the spawn view on High (dpr 2). Your addition costs ≤ 0.5 ms. One
   landmark is ≤ 20k triangles in ≤ 3 draw calls. Shared materials only.

---

## 1. Palette

### 1.1 Campus materials (data/styles/core-landmarks.md, AGENTS.md)

| Material | Hex | Notes |
|---|---|---|
| Quad sandstone (walls) | `#cdb085` | range for sandstone `#d3b68a` … `#e8d4ad` |
| Sandstone tops / trim | `#d8bf96` | copings, cornices, arch rings |
| Plinth | `#b39466` | the darker base course |
| Arcade shadow (deep recess) | `#6f6150` | the inside of an arcade reads near this |
| Shaded stone (dorms) | `#b7a177` | |
| Red clay tile, Quad (weathered) | `#ad5538` | |
| Red clay tile, newer | `#b4573a` | the default roof |
| Cardinal red | `#8c1515` | Stanford's colour: banners, hoodies, accents |
| Mosaic gold / blue (MemChu) | `#c9a54a` / `#2f4f7a` | |
| Hoover Tower stucco / dome | `#ddcba5` / `#b8603f` | |
| Window glass | `#2a3234` | dark, slightly green-grey, never black or sky-blue |
| Modern dark cladding | `#2b3338` | gyms, newer science buildings |
| Ground | golden dry grass in summer, coast live oak greens; never neon |

### 1.2 The character (src/player.js "palette", buildStudent)

| Part | Hex |
|---|---|
| Hoodie (body / dark / light) | `#9a1a1f` / `#7a1418` / `#a82227` (cardinal family; avatar `HOOD #8c1515`) |
| Jeans (body / dark) | `#33568a` / `#284673` |
| White (lettering, sneakers) | `#f3efe6` shoes `#f2f1ec`, soles `#cfcabf` |
| Backpack | `#2d3540` / `#20262e` |
| Eyes | `#2a201c` (two dots, nothing else on the face) |
| Skins | `#f2cba8 #e3b08a #c98d66 #9a6342 #f5d9c0 #6e4630` |
| Hair | `#1d1817 #33251c #4f3523 #7a5634 #1a1a1d #a9773f` |
| Bike frames | mostly `#26292e`; a few `#2f4a3c #2b3e63 #d8d0bc #8c1515` |

### 1.3 Time of day (src/sky.js `KEYS`; the sky agent owns it)

Lighting is a table of keyframes by clock hour, interpolated. Don't add your own light; read these uniforms.

| Key | skyTop | skyMid | horizon | sun tint | deep (open-shade multiplier) | burn |
|---|---|---|---|---|---|---|
| 9:00 crisp morning | `#2c80b8` | `#3c9ccb` | `#a2dce6` | `#fff6e6` | 0.17, 0.265, 0.47 | 1.6 |
| 13:00 noon | `#267ab6` | `#3094c8` | `#94d6e4` | `#fffaf0` | 0.16, 0.26, 0.50 | 1.6 |
| 17:30 golden afternoon | `#2c7cb4` | `#3c98c6` | `#aad6dc` | `#fff0d6` | 0.17, 0.255, 0.48 | 1.7 |
| 19:24 golden hour | `#3a6ea6` | `#82a6c6` | `#ffdaa6` | `#ffb878` | 0.31, 0.34, 0.50 | 2.0 |
| 20:27 sunset | `#44538e` | `#cf8b78` | `#fcb069` | `#ffa070` | 0.44, 0.45, 0.62 | 0.8 |
| night | `#060c2a` | `#0d1b4e` | `#1f2d62` | `#c4d4ff` (moon) | 0.65, 0.69, 0.81 | 0 |

Rules baked into those numbers:
- Day skies are cerulean (final image zenith ~`#3e87b0`, mid ~`#4a96bb`), lighter and hazier only near the horizon.
- Cloud shadow sides are the sky blue lightened, **never lavender**. Sunset is orange-to-peach into muted blue,
  **not pink or purple**.
- Golden hour: sunlit wall ~`#c89951` against shade ~`#6b6c77`.
- Night is deep blue with warm stone and orange lamps carrying the picture (complementary colours), never black.

---

## 2. Lighting and shading (src/kit.js `TOON`, `SHADOW`, `FOG`)

### 2.1 The light model (scene-referred, linear; the film post expects exactly this)

```
sunlit      = albedo * uSunTint                     // exposure anchor: the tone curve leaves it alone
open shade  = albedo * uDeep                        // the sky's blue fill, 2 to 2.5 stops under the sun by day
sun fleck   = albedo * uSunTint * (1 + uSunBurn)    // HDR > 1: the film shoulder rolls it off, halation glows it
```

Use `toonShade(col, n, dot(n, uLightDir), shadowAt(vWorld + n * 0.08), s)` from `TOON`. It does all of this:

- **Terminator:** `smoothstep(-0.05, 0.12, dot(n, L))`. A plain, tight edge. Cast-shadow edges are clean: shade goes
  straight to light (`smoothstep(0.25, 0.75, L)`), no rim, no half-tone band, no halo.
- **Faces turned away vs cast shadow:** a face turned from the sun sees the whole sky and the sunlit ground, so it is
  lighter and warmer than cast shadow (shaded sandstone stays buff, not grey-blue): `mix(uDeep, uFill, 0.8)`.
- **Walls step down** as they turn from the sun (lit side to 0.8, shade side to 0.78) so two faces of a box differ.
  Ground and roofs stay at full lit.
- **Warm ground bounce** on down-facing surfaces and walls (`uBounce`, ~0.30, 0.22, 0.12 by day).
- **Shade cap:** shadow is never lighter than the lit surface. It's held to ≤ 60% of lit luminance while the sun
  dominates (matters at dusk and by moonlight).
- **Golden hour:** what faces the low sun is multiplied by up to `(1.26, 1.06, 0.82)`. That's walls and roof slopes,
  not the ground.
- **The brush (`uBrushTex`):** one read of a world-pinned, sheared, mip-mapped noise stretched into strokes. It's
  quiet on architecture (×0.45), stronger on ground and foliage. Light and shade drift warm or cool in opposite
  directions from dab to dab. It melts with distance, so nothing shimmers.

Measured target (data/styles/look-research.md §1): a cast shadow on grass is about **0.40-0.45× in red and
0.55-0.6× in blue** of the lit colour. Form shade on stone is about **0.78× with a small blue lift**.

### 2.2 Shadows

- One orthographic sun depth map (4096² on High; quality tiers use 2048 or 1024), with the box laid where the view
  looks. The camera moves in texel-locked steps (5.6 m), and the map fades toward its rim (`uKomoR`), so no shadow
  ends in a line.
- A 3×3 tent filter up close and one hardware tap past 70 m.
- The player gets their own 6.4 m, 512² map every frame, so people, bikes and benches cast real shapes.
- Tree crowns are **not** in the depth map. They go into the canopy map (`uCanopyMap`), which gives soft crown
  shade, plus komorebi sun flecks on High.
- Depth bias is computed per frame from sun height and texel size. **Don't hard-code a bias.**
- The depth map is reused while nothing that affects it changed. If you add a mover that must cast every frame,
  draw it like the player's char map, or set `triton.shadowReuse = false` to compare.

### 2.3 Atmosphere (`FOG`, look-research §2)

- The fog colour is the sky's horizon colour in that view direction (`uHorizon` plus a sun-side glow), so terrain
  and the sky dome meet seamlessly all round.
- Exponential distance fog plus analytic height fog, capped (`max` ~0.9) so far silhouettes survive, with slight
  desaturation (0.15-0.22 by day).
  - Noon: `fog: [0.0002, 0.00007, 1/35, 0.9, 0.22]`. That's ~15% haze at 300 m and ~42% at 1 km: a tree 300 m away
    is already visibly bluer.
- Every material must end with `applyFogE(col, emission, vWorld)` (or `applyFog`). Anything unfogged pops out.

### 2.4 Night

- Emissive windows, lanterns and lamps go in as **emission after the grade** (`applyFogE` second argument), so they
  stay warm while the grade darkens and desaturates lit surfaces.
- Lamp pools come from the baked lamp map (`uLampTex`). Lawns and leaves take less lamp light than stone.
- Low light takes colour before brightness: foliage, dry grass and tile sink further (`leaf` key).

---

## 3. Post: the film chain (src/kit.js `LitePipeline`, `FilmGlow`)

Two full-resolution passes plus six tiny ones, about what a film camera and print do:

1. **Glow:** a soft-kneed highlight pyramid at 1/8 and 1/16 resolution, used twice:
   - as **diffusion**: bright bleeds into dark at edges, and flat areas keep their exposure;
   - as **halation**: the spill past a burning edge, tinted red-orange `(1.0, 0.42, 0.16)`.
2. **Curve:**
   - exposure 1.07;
   - a per-channel print shoulder from **0.62**, so colour pales toward white as it burns;
   - a slightly lifted cool toe, warm gain, and a touch of midtone saturation.
3. **Lens:** a gentle vignette (`smoothstep(0.35, 0.95, r)`), and fine grain stepping at 24 fps, strongest in the
   midtones.

Don'ts:
- **no outlines**: neither game outlines the environment;
- **no posterize**: it bands the sky and the ground;
- **no screen-space paint filter**;
- **no strong bloom**: BotW's is threshold 1.0, intensity 0.125;
- **no chromatic aberration, no lens dirt**.

The painterly break-up belongs in materials, not post.

---

## 4. Geometry and modelling

### 4.1 Buildings

- **Footprints** come from OSM (`data/stanford.json`). **Heights** come from LiDAR: `eave` = the median height
  0.5-2.5 m inside the edge, `ridge` = the 98th percentile (`data/styles/*.json`, `*-landmarks.md`). Real sites get a
  level pad, so arcades and windows line up with the ground.
- Use the **`addBuilding(rings, height, style({...}), {...})`** path:
  - it gives batched chunks, the shared facade shader (windows, floors, base course, eaves) and collision;
  - `style({ wall, roof, trim, glass, win, floorH, base, eave })`, e.g. dorms:
    `style({ wall, roof: '#b4573a', trim, glass: '#2a3234', win, floorH: 3.05, base: { h: 0.4, col: '#a18e74' }, eave: 0.8 })`.
- Hand-built landmark parts (arcades, towers, domes) use **`styleMat(bottom, top, y0, y1, opts)`**:
  - it's a two-colour vertical gradient (darker at the bottom, lighter at the top) between y0 and y1, with TOON,
    SHADOW and FOG built in;
  - make a few and share them across a landmark; merge the geometry (`mergeGeometries`).
- **Low-poly but true:**
  - arches are real arches (8-12 segments), roofs have their real pitch and overhang, and arcades have depth, so
    their shadow does the work;
  - flat-shaded facets are fine;
  - round things get 8-16 sides; never a 64-segment cylinder.
- **Detail budget:** model what reads at 20-60 m (bays, cornices, tile rows, window rhythm). Paint, don't model,
  anything smaller (stone courses, tile ridges) with a small flat procedural or canvas texture.
- **Stanford identity:**
  - buff sandstone, red tile hip roofs with deep eaves;
  - round Romanesque arches on the Quad, Mission Revival elsewhere;
  - palms on Palm Drive, coast live oaks and golden grass in the hills.

### 4.2 Trees (src/trees.js, src/foliage-presets.js, data/styles/genshin-trees.md, foliage-research.md)

- A real branching skeleton (tapered tubes), with leaf-cluster **cards** in clumps on the outer twigs. Crowns read as
  layered rounded masses with branches showing through, **not one leaf ball on a pole**.
- One light model for every tier (full mesh → impostor → far blob):
  - per-tree hue, value and saturation variation, cool blue-greens to a few warmer ones, **never yellow**;
  - three painted mixes (cool dark shade, half-tone, light), darker toward the crown's heart;
  - a brighter yellow rim where thin leaves are backlit.
- Trees cluster in groves; they're not evenly spaced. Lift the canopy above head height near paths.
- Leaf cards near the camera shrink and dither out. The camera never collides with foliage.
- Tune trees in `labs/treelab.html` (local only), then copy the preset into `foliage-presets.js`.

### 4.3 Grass and ground (src/nature.js)

- **Upright tufts in clumps** (~0.6 m Voronoi cells sharing height, colour and facing), with **visible ground between
  them**. Never a uniform leaning carpet.
- Blade roots take the ground's colour, and only the tips carry their own, so the edge where grass ends disappears.
- Distance: thin, then hand off to the painted ground. The ground has variation at three scales: macro patches, clump
  dabs and the brush.
- Wind is calm and layered (slow gusts over small flutter). Never a uniform sine wave.
- Noise comes from the shared lattice (`U.uNoiseTex`, `vnoise`, `lhash`). **Don't write `sin()` hashes in hot
  fragment shaders**: they were the single largest GPU cost.

### 4.4 Water (src/water.js, fountain-presets.js)

One water system for every fountain, pool and pond: flat stylised colour, sky-reflection gradient, and simple foam
and splash shapes. Use it rather than a new water material.

---

## 5. Characters

### 5.1 Build (src/player.js `buildStudent`)

- **Proportions:**
  - ~1.74 m, head 1/7.5 of height, hips at 0.95 m;
  - legs 0.41 + 0.41 m, arms 0.28 + 0.25 m, shoulders ±0.19 m.
- **Shapes:**
  - low-poly on purpose: 8-sided cylinders, boxes, few-sided spheres, flat-shaded facets;
  - a boxy hoodie (depth/width 0.64) with ribbed hem, kangaroo pocket, hood down and a white block-S chest letter
    (a decal);
  - straight jeans, chunky white sneakers, short hair.
- **Face:** two dark eye dots. No mouth, no brows, no nose, no outline.
- **One SkinnedMesh with rigid skinning** (every part follows one bone) and one small shared ShaderMaterial: 1 draw
  call for the rider, 1 for the bike, plus their shadow passes.
- **Shading:**
  - the same two-tone split as the world, but shade keeps the cloth's hue (`mix(col * 0.62, uShadeColor, s)`, capped
    at 60% of lit luminance);
  - a soft head-to-toe value gradient: ×0.9 at the feet to ×1.0 at the head.
- **Variety by seed:** the skin and hair lists above. Cardinal stays the identity colour.

### 5.2 Rig conventions (memorise these; every pose depends on them)

- Bones: `hips, torso, chest, neck, head, uArmL/R, fArmL/R, handL/R, thighL/R, shinL/R, footL/R` (`POSE_BONES`).
- Bones hang along local **-Y** and face **+Z**.
- **+X rotation swings a limb back** (or bends a knee; shins bend with +X, forearms with -X).
- **+Z raises the LEFT arm outward; -Z raises the right one.** For anything symmetric, use `sg = k ? -1 : 1` with
  k = 0 left, 1 right.
- Poses are `qe(P.q[bone], x, y, z)` Euler radians. Helpers: `ua(k) fa(k) hand(k) th(k) sh(k) ft(k)`.
- Combine poses with `blendPose(out, a, b, w)`. Never snap: everything eases (`damp`, `smooth`).
- Arms and legs reaching for something use the IK helpers (`armIK`, `ik2`) with the existing pole vectors.

### 5.3 Locomotion: real gait data, planted feet (src/player.js "motion data", "gait")

- **The clips are real:** Quaternius' Universal Animation Library and Patch's starter-man clips (all CC0), baked bone
  for bone into tables (`IDLE WALK JOG RUN JUMP_*`). The walk is CMU mocap 07_12, retargeted. Never hand-key a walk
  cycle with sines.
- **Fitted to human gait data:**
  - walk: knee ~20° at loading, near straight mid-stance, 60-70° in swing, toe-off at 60-62% of the cycle, hips bob
    ~4-5 cm (lowest in double support);
  - run: toe-off at 36-39% (Novacheck 1998), knee ~25-32° at strike and 90-120° in swing.
- **Stride-matched, no foot slide:**
  - the phase advances by distance covered (`strideClock`: speed / stride), never by time;
  - the stance foot moves back at exactly stride/cycle;
  - the knee never straightens past 99.5% of the leg and never pops (≤ ~9° per frame).
- **Cadence** (`CADENCE`, strides/s; ×120 = steps/min):

  | Speed (m/s) | Strides/s | Steps/min |
  |---|---|---|
  | 2.6 | 1.4 | 168 |
  | 4.8 | 1.5 | 180 |
  | 9.75 | 1.667 | 200 |
  | 16 | 1.833 | 220 |

  - Past the run's own stride (3.31 m), speed comes from **longer flight**, not a longer reach.
- **Blending:** clips mix by speed with a ~1/6 s lag, so a change of pace takes a few steps. Jog and Run are the same
  clip with the same contacts, so cross-fades never average two knee shapes.
- **Default pace (4.8 m/s) is a calm, contained jog:**
  - arms close with a small swing, elbows ~70° (`_calmFore`);
  - knees lift and kick back less (above 0.35 rad scaled by 0.6);
  - the thighs are untouched, so stride and planted feet are unchanged.
- **Speeds** (src/stanford.js createApp config):

  | Mode | Default | Shift | Bike top |
  |---|---|---|---|
  | Normal | 4.8 | 9.5 | 9.5 (13 sprinting) |
  | Fun | 4.8 | 12 | |

### 5.4 Air and superhero moves (fun mode): Spider-Man PS4 as the reference

The references are in `docs/media/spidey-poses*.png`. User-approved rules:

- **Swing** (`poseSwing`):
  - the web hand reaches straight up the rope (IK); the free arm is **out and back for balance, never folded in**;
  - the leg opposite the web arm is **stretched back**, the other bent forward;
  - **never both legs forward**;
  - legs trail on the drop and tuck through the bottom of the arc.
- **Flight poses** (`poseFlight`): each flight picks one variant, with the blend rising with speed
  (`smooth(9, 13, …)`):
  - **Frog tuck:**
    - hunched over (hips 0.3, spine 0.45, chest 0.35);
    - knees spread ~110-120° apart (thigh X -1.75, abduction ±0.95, shin 2.2);
    - **straight arms swept back behind the chest** (upper arm X 1.02, Z ±1.2, forearm 0).
  - **Leap:** lead knee tucked high, the other leg long behind, arms flung wide. Falling, it opens into a
    **spread-eagle**.
  - **Reach:** lead arm overhead, trailing leg far back (thigh 0.65). Falling, it becomes a brace.
- **No head-down dives.** Spider-Man flips, then stays upright.
- **Flips** turn the root about the body's middle over ~0.5 s: front, back, cartwheel or flat 360, at random after a
  swing release (70%), a double jump, or a wall kick.
- **Zip (straight web shot):** arms shot out along the web, then a yank down and back. The launch flies at the point;
  45% of launches use the frog tuck between the yank and the landing.
- **Fun-mode momentum:** nothing kills speed.
  - Rolls exit faster than they enter: carry = roll speed × 1.15, capped at 32 m/s.
  - Landings keep your speed.
  - A boost holds for 4 s, then eases off exponentially. Its timer restarts only when a boost adds speed.

### 5.5 Animation dos and don'ts

**Do:**
- start from real data (mocap, CC0 clips, gait papers, game references);
- match the feet to the ground;
- ease every transition;
- make poses readable in silhouette from the camera's usual 4.6 m;
- judge in motion at real play conditions (fullscreen Chrome, dpr 2, 60 fps), at all hours of the day.

**Don't:**
- invent a walk from sines;
- let the step clock run on time (it caused a 290 steps/min shuffle);
- let a knee snap straight;
- cross-fade two clips with different contact timing;
- let arms swing across the body or flap at the default pace;
- fold the free arm in during a swing, or put both legs forward;
- dive head-down;
- put a face on the character.

---

## 6. Camera (src/kit.js `RIGS`)

| Rig | FOV | Distance | Use |
|---|---|---|---|
| Explore (default) | 55° vertical | 4.6 m | play |
| Cinematic | 30° | 9 m | trailers, stills |
| Poster | 13° | 21 m | flattened, graphic compositions |
| Ultrawide | 100° horizontal (clamped 44-75° vertical) | 5.2 m | wide monitors |

- The rig sits over one shoulder, and the character turns toward where they walk.
- The camera pulls in when solids are in the way. It collides only with `world.solids`, never foliage.
- The lens widens a little when sprinting, and the far corners get a slight speed blur (4 taps, only past r 0.38).
- Foliage between the camera and the character dissolves (`uFocus`, `CAMFADE`).

---

## 7. Performance rules (part of the style)

- **Budget:** the frame is ~9-10 ms (spawn, High, 1276×1598 at dpr 2). An addition costs ≤ 0.5 ms; one landmark is
  ≤ 20k triangles in ≤ 3 draw calls.
- **Materials:** use the `addBuilding` path and shared `styleMat`s. A new ShaderMaterial per building is not
  acceptable. Spread `U` into custom materials so palette, fog and time-of-day stay global.
- **Repeats:** instance them (props, trees, lamps) and merge static geometry.
- **Shaders:**
  - no per-pixel `sin()` hashes; use `U.uNoiseTex` with `texelFetch`;
  - no full-screen passes beyond the film chain;
  - no per-frame CPU work that scales with the map.
- **LOD:** full → impostor → far blob for trees; dither crossfades (interleaved-gradient noise), never pops; ranges
  from `LOD.*` and quality `detail`.
- **Measuring:**
  - before and after any change: `triton.bench(n)` (GPU-synced ms, draw calls, triangles);
  - `triton.renderer.getContext().getError()` must be 0, with no console errors;
  - `tools/cdp_profile.mjs` gives per-layer GPU cost in headless Chrome.

---

## 8. Workflow to get the exact look

1. **Research:**
   - collect real photos (Wikimedia Commons, stanford.edu, Mapillary, Google Earth in the browser) and the LiDAR/OSM
     numbers;
   - write them into `data/styles/` (the research agent's format, `SCHEMA.md`).
2. **Block out** at 1:1 from the measured footprint and heights. Check the massing against a photo from the same
   spot (`stanford.go(lat, lon)`, `triton.look(yaw, pitch, rig, zoom)`, `triton.freeCam`).
3. **Colour:**
   - flat albedos from the palette above, with a vertical gradient (`styleMat` bottom → top, bottom ~5-10% darker);
   - no other variation until the shapes read.
4. **Light:** check the result at 9:00, 13:00, 19:24 (golden hour), 20:27 (sunset) and night. The shade must keep
   hue, and the lit faces of a box must differ.
5. **Detail:** model what reads at 20-60 m and paint the rest flat. Add brush and leaf variation only inside
   surfaces.
6. **Compare** snapshot against photo (`await triton.snap('<role>-<name>', 30)` → `.snaps/`) and iterate. Judge in
   motion too.
7. **Budget:** run `triton.bench` before and after, check for console errors, and log it in `docs/AGENTS-LOG.md`.

### Snapshot checklist (all must pass)

- [ ] Recognisable as the real place from the usual camera (massing, roofline, colour, openings).
- [ ] Shade keeps the surface's hue; no lavender or grey walls; cast shadow darker than form shade.
- [ ] No outlines, no posterised bands, no photo texture, no shimmer in motion.
- [ ] Distant things fade into the horizon colour; no unfogged material.
- [ ] Silhouettes crisp; detail sized to read at 20-60 m.
- [ ] Night: warm emissive windows and lamps against a deep blue, never black.
- [ ] Characters: feet planted, no knee pops, poses read in silhouette.
- [ ] ≤ 0.5 ms added, ≤ 20k triangles / ≤ 3 draws per landmark, `getError() === 0`.

---

## 9. Don'ts, in one list

- Photo textures, normal maps, PBR materials (`MeshStandardMaterial`), environment maps, specular highlights.
- Outlines, cel bands of more than two tones on architecture, posterize, screen-space paint filters, strong bloom,
  chromatic aberration.
- Shade as a lerp toward a fixed colour; pure black or grey shadows; lavender stone; neon greens; yellow trees; pink
  or purple sunsets; a black night.
- Uniform carpets of grass; lollipop trees; evenly spaced trees; camera collision with foliage.
- High-poly geometry, per-building shader materials, unmerged repeats, `sin()` hashes in hot shaders.
- Invented proportions where real data exists; importing third-party models or maps (reference them visually only).
- Hand-keyed sine walks, time-driven step clocks, foot sliding, head-down dives, faces beyond two eye dots.
- New UI panels (player controls go in Settings; tuning goes in `labs/`, which never ships).

---

## 10. Where things live

| What | File |
|---|---|
| Palettes, shared uniforms `U`, `TOON`, `SHADOW`, `FOG`, `styleMat`, camera rigs, film chain, shadow maps, movement | `src/kit.js` |
| Time of day keyframes, sky dome, lamps | `src/sky.js` |
| Character, bike, every pose and clip | `src/player.js` |
| Grass, ground noise | `src/nature.js` |
| Trees and their light model / presets | `src/trees.js`, `src/foliage-presets.js` |
| Water | `src/water.js`, `src/fountain-presets.js` |
| Buildings, world assembly, speeds config | `src/stanford.js` (+ `landmarks-quad.js`, `landmarks-campus.js`, `dorms.js` …) |
| Research: look, foliage, trees, landmark measurements | `data/styles/look-research.md`, `foliage-research.md`, `genshin-trees.md`, `core-landmarks.md`, `*.json` |
| Ownership, budgets, process | `AGENTS.md`, `.claude/skills/spot-fixes/SKILL.md` |
| Pose references | `docs/media/spidey-poses*.png` |
