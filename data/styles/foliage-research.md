# Foliage research: Genshin Impact and Zelda BotW/TotK grass and trees

Research for the Triton walkable world (Three.js, WebGL2). Goal: make our grass and trees look and behave closer to Genshin Impact and Breath of the Wild / Tears of the Kingdom, within about 2-3 ms for all foliage at 1080p on an M-series MacBook.

Researched October 2026. Neither miHoYo/HoYoverse nor Nintendo has published a foliage-rendering talk, so much of what follows comes from reference games with published talks (Ghost of Tsushima, Horizon Zero Dawn, The Witcher 3, Crysis) and from datamining. Every claim carries one tag:

- **[C] Confirmed.** Primary source: developer talk or slides, official docs, or datamined game files or decompiled code.
- **[S] Secondary.** A credible third party: frame-capture write-ups, reimplementations that cite a talk, or reputable tutorials. Numbers may be paraphrased or wrong.
- **[O] Observed / inferred.** My reading of how the games look and play, or an engineering inference. No public source found. Check in-game before relying on it.

---

## TL;DR

1. **Our grass is a carpet, and the numbers show it.** The near tile scatters 160,000 blades uniformly over a 44 x 44 m square, which is about 83 blades/m² before clump thinning. The blades also lean 0.5 rad, so they lie down and overlap into fur. Genshin and BotW grass reads as **upright tufts with visible ground between them** [O]. The reference systems get their natural look from **clumps**: blades in a clump share height, colour and facing (Ghost of Tsushima [C/S]).
2. **The root must be the ground's colour.** BotW stores a **per-terrain-vertex grass height and RGB colour map** (`grass.extm`) [C, datamine]. The Witcher 3 calls the same idea a "pigment map" [C]. Blades emerge from the terrain colour and only the tips carry their own colour, so the edge where grass ends disappears.
3. **Distance: thin, then hand off to a painted ground.** Ghost of Tsushima drops 3 of every 4 blades at the LOD transition, then replaces far grass with an artist-authored ground texture [S]. TotK grass pops in fairly close (Kotaku) [S]. The painted terrain carries the look from mid-distance on [O].
4. **The camera does not collide with foliage in these games, and it shouldn't in ours.** Industry practice is for the camera to collide only with terrain and large solids, with foliage on an ignore-camera channel (UE, Cinemachine "Transparent Layers") [C]. Things near the lens are dithered out [S/O]. Our camera already ignores trees: `kit.js` only raycasts `world.solids`. The "collision" the user sees is visual: **leaf cards up to ~4-5 m wide, on canopies that reach down to head height, fill the frame**. Fix it with card size, canopy clearance and a per-card near-camera shrink-and-dither, not physics.
5. **Trees:** our approach (camera-facing cards on cluster spheres with sphere normals, ramp shading and dark fill) matches the community consensus for the Genshin look [S]. The open issues are card scale, variation per instance, and a mid-distance impostor between full trees and blobs.

---

## 0. What we have now (measured from the code)

Sources: `explorations/nature.js` (`grass`, `fluffyTree`), `explorations/stanford.js:1052-1053` (grass setup), `stanford.js:728` (tree LOD), `kit.js:85-100` (CAMFADE), `kit.js:866-873` (camera rig).

| Item | Current value | Notes |
|---|---|---|
| Near grass tile | 160,000 blades, offsets uniform in a 44 x 44 m square (`radius: 22`) | **~83 blades/m² raw**. Clump keep is `0.3 + 0.7*tuft`, so roughly 50-65/m² survive on average, and 0.3 of the density survives even in "clearings". |
| Near blade shape | h = 0.42 x (0.55-1.45) = 0.23-0.61 m, w = 0.075 m, 3 segs, `lean: 0.5` rad | Leaning blades overlap the blades around them. Coverage is about 1.5-2 m² of blade per m² of ground, which is an opaque mat. |
| Far ring | 70,000 blades, 17-64 m, w = 0.16 m, `lean: 0.55` | About 6/m² of wide, flat-lying blades. Reads as fur at mid-distance. |
| Placement noise | White noise (`Math.random`) | White noise makes random clots and holes at every scale. The references use jittered grids plus clump cells. |
| Blade colour | Uniform `uBase` to `uTip` (lush/dry), x0.88-1.12 random, patch hue noise at 1/0.05 = 20 m | The root does not sample the terrain colour, so the field edge shows. |
| Gust bands | Wavelength 2π/0.16 ≈ 39 m, phase speed 2.0/0.16 = 12.5 m/s, sheen mix up to 0.75 | Very fast and very bright. It reads as a flashing band, not a breeze. |
| Flowers | 1.2 % of blades, uniformly sprinkled | The references cluster flowers in patches. |
| Leaf card size | Half-size `uLeaf = R*0.26*leafSize`. For R = 6.5 and leafSize 1.45, cards are **~4.9 m across** before instance scale. | This is the main cause of "the view fills with leaves". |
| Canopy bottom | Clusters reach `trunkH - ~0.47R`, plus card radius. On the R = 6.5 / trunkH 4 oak, leaves reach about 0-1.5 m above the ground in model space. | Camera pivot is at 1.55 m and the boom is 4.6 m, so the camera often sits inside the canopy. |
| Camera fade | Per fragment: `smoothstep(1.5, 6.0, dist)` plus a cone toward the player | Per-fragment dither on a 5 m camera-facing card leaves big opaque slabs a few metres out. |
| Camera collision | Ray against `world.solids` (buildings), terrain clamp +0.4 m | Trees and grass are already ignored. That is correct. |
| Tree LOD | Full trees to 320 m (leaf cards fade 240-340 m), blobs to 1500 m, dithered crossfade band 0.8-1.0 x 320 m | The crossfade is good. There is no impostor in between. |

---

## 1. Grass

### 1.1 Geometry: blades or clumps?

- **Genshin [S]:** A frame-capture write-up (parsers.vc, using Ninja Ripper) reports **48-114 triangles per grass instance depending on LOD**. It also reports **instancing of up to 32 grass groups per draw call**, with placement and bending done in the vertex shader from pseudo-random values and noise. The article says "per blade", but 48-114 triangles cannot be one blade. They must be one **tuft/clump mesh** of roughly 8-15 blades at about 4-9 triangles each [O]. Genshin's grass looks like separate tufts on a green-painted ground [O].
- **BotW/TotK:** No capture or talk found. The datamined terrain format proves that grass is driven by a **per-terrain-tile map of grass height plus RGB colour**: `grass.extm` holds 4 bytes per grid vertex (blade height, R, G, B), and TSCB area entries flag which tiles have grass [C, ZeldaMods]. The blades look like opaque geometric strips, not alpha cards. They are sharp-edged and taper to a point, and they cluster in tufts [O]. An Unreal forum analysis reaches the same conclusion (low-poly geometry, not alpha cards, because of Switch/Wii U overdraw) [S, speculation].
- **Ghost of Tsushima (reference) [S, from the GDC 2021 talk via several write-ups]:**
  - Each blade is a **cubic Bezier** with 4 control points, generated on the GPU in a compute shader.
  - **15 vertices near and 7 far.**
  - **Short blades fold their spare vertices into a second blade**, doubling apparent density at no extra cost.
  - Blades almost edge-on to the camera are **rotated slightly toward the view** so they don't vanish into lines.
  - Normals are **curved** to fake roundness.
  - Grass cards were tried first and dropped because of overdraw.
- **Browser references [C, code]:** SimonDev's Three.js port of the GoT approach (`Quick_Grass`) uses:
  - 3,072 blades per 10 x 10 m patch, which is about **31 blades/m²**.
  - Blades 1.5 m tall and 0.1 m wide.
  - 6 segments near and 1 far.
  - LOD at 15 m and maximum distance 100 m.

  That is tall GoT-style grass at well under half our blade density.

**Takeaway:** we can keep geometric blades (good for TBDR, no alpha test) but **instance tufts, not single blades**. Each instance is one tuft of 5-12 blades fanned from one root.

### 1.2 Density, height and variation

- **Clumping is what makes it look natural.** In GoT, blades take their height, colour, facing and bend from their nearest **Voronoi clump point**. Per-clump artist parameters include `pullToCentre`, `pointInSameDirection`, base height and random height, width, tilt and bend [S: Cain Rademan's GoT reimplementation; Stylized Station thread; 2Retr0 Godot port].
- GoT types grass per tile through painted textures (height, terrain material, grass type), with per-type parameters for height, width, tilt and colour [S].
- Horizon Zero Dawn places all vegetation by **density maps** combined from painted and generated world data [C, HZD GDC 2017 slides]:
  - `Placement_Trees` and `Placement_Undergrowth` at 1 m resolution.
  - `Variance_Foliage_Color` at 1 m.
  - Roads, water and objects as masks.
  - "Clearing" = an inverted tree mask.
  - Points come from a dithered, footprint-scaled pattern.
  - 100,000+ objects, 500+ asset types, ~0.25 ms average GPU. Three people built the nature assets and one person built the ecotopes.
- **Genshin and BotW typical values:** none published. My estimates from footage [O]:

| | Genshin | BotW/TotK |
|---|---|---|
| Grass height | Mostly **ankle to shin, 0.15-0.4 m** | Knee-high meadows, 0.3-0.6 m, plus some **waist-high "tall grass" patches** (0.8-1.0 m) |
| Layout | Tufts with ground visible between them. Large areas have no 3D grass, only green terrain. | Grass covers more of Hyrule Field, but it is still lumpy, with dense cores and thin edges. |

  Neither game shows the even fur of a uniform blade scatter.

### 1.3 Colour

- **Root = terrain.**
  - BotW stores grass RGB per terrain vertex alongside blade height [C, `grass.extm`]. The Material Index table lists `Blade_Green` and `Blade_Yellow` as grass materials [C].
  - The Witcher 3 colours grass from the ground with a **pigment map** [C, GDC 2014 talk; the slides have a "Pigment Map" section].
  - GoT blends the terrain colour toward the grass top colour at distance, so the far field and the blades agree [S].
- **Gradient:** both games run from a darker, desaturated root (close to the ground colour) to a lighter, warmer tip [O]. GoT combines a length gradient, a clump colour and an albedo texture [S].
- **Patch hue:** HZD has a `Variance_Foliage_Color` map at 1 m [C]. In Genshin and BotW you see broad warm and cool drifts tens of metres across, plus yellow and dry streaks [O].

### 1.4 Wind

- **GoT [S]:**
  - Wind strength and bend come from a scrolling 2D Perlin texture.
  - A sine "bob" is blended in.
  - Every blade's phase differs because the animation is procedural.
  - The wind model ("Blowing from the West", GDC 2021) is mostly one global vector toward the objective, prioritising "volume over accuracy" [S, Game Developer].
- **HZD [S, transcript notes]:** one global wind field computed per frame in cascaded 3D textures, sampled by all vegetation shaders.
- **Crysis [C, GPU Gems 3 ch. 16]:** main bending plus detail bending. Detail waves use summed triangle waves at **1.975, 0.793, 0.375 and 0.193 Hz**, with per-vertex phase and stiffness stored in vertex colour.
- **Genshin/BotW [O]:**
  - Both show slow, broad **brightness waves rolling across meadows**, which is our "gust sheen" idea.
  - The brightening is a few tens of percent at most, not a near-white flash.
  - Waves move at walking-to-jogging speed, not 12 m/s.
  - In Genshin, Anemo abilities visibly flatten grass in a radial burst.

### 1.5 Player and camera interaction

- **BotW/TotK [C, gameplay]:**
  - Grass is a gameplay material. Fire spreads through it and **burning grass makes an updraft you can paraglide on** [Zelda Wiki].
  - Grass can be cut, and cutting can drop items. Tall grass hides Link [O, well known in play].
  - The chemistry engine treats trees and grass as "materials" that elements act on [C, GDC 2017 "Breaking Conventions" coverage].
- **Genshin [C, wiki]:**
  - Grass ignites with 2 units of Pyro, holds 4.8 units of "wood", burns away in about 12 s and spreads to neighbouring grass.
  - Burnt grass is **charred and later respawns**.
  - Characters push grass aside as they walk [O].
- **Implementation in the references:**
  - A trample or trail texture, or a short list of pusher spheres sampled in the vertex shader [S, community BotW recreation; RDR2 trail map 4096² over 48 m via csarko.sh].
  - HZD scales grass down and **pushes it away from the camera** so it never pops through the lens when looking down [S].

### 1.6 Distance and LOD

- **GoT [S]:**
  - **Far tiles are twice the size of near tiles with the same blade count.**
  - **3 of 4 blades are dropped** going into the far LOD.
  - The high LOD morphs toward the low LOD near the switch to avoid popping.
  - Five culling stages (distance, frustum, occlusion, type, height).
  - **Far grass is removed and an artist-authored texture is drawn on the ground instead.**
- **AMD GPUOpen (reference) [C]:** 32 blades per patch, falling as `lerp(32, 2, t)` with distance, **width scaled up by the same ratio** to keep coverage.
- **TotK [S, Kotaku]:** foliage "can sometimes jarringly pop in and out", and far landscape features lack detail until you get close. Its grass draw distance is short, and the painterly ground texture does the far work [O].
- **Genshin [O]:** grass is drawn only out to a short distance, roughly a few tens of metres. Beyond that, the green terrain texture is all you see, and it already looks like grass because its colour matches the tips.

### 1.7 Avoiding the "carpet"

Synthesis [C/S where tagged, rest O]:

1. **Clumps with shared parameters** (GoT [S]).
2. **Coverage below 100 %.** Ground shows between tufts, and clearings come from a noise threshold and painted masks (HZD "Clearing" = inverse tree mask [C]).
3. **Blades stand up** and splay outward from the tuft centre. Lying blades are what make fur.
4. **Height variation tied to clumps and patches,** not per-blade white noise.
5. **The root matches the ground,** so the base of the field does not read as a separate layer.
6. **Colour variation at three scales:** blade (small), clump (medium), patch (large).

### 1.8 Flowers and small plants

- **GoT [S]:** spider lilies and pampas grass are placed per tile like grass, but they are **hand-modelled meshes**, not procedural blades.
- **HZD [C]:** each ecotope mixes several asset types with relative weights, for example in the forest ecotope Carex grass 6.0, Payson's sedge 6.0, fern 1.0.
- **Genshin/BotW [O]:**
  - Flowers grow in **patches** (a few metres across, 5-20 heads) among the grass, not as a uniform sprinkle.
  - Collectible flowers are separate interactive objects (BotW Silent Princess; Genshin Cecilia, Windwheel Aster), often slightly emissive or saturated so they read.
  - Small broadleaf plants (clover, ferns, bushes) cluster at path edges, rock bases and tree roots.

---

## 2. Trees

### 2.1 Canopy construction

- **Genshin [S]:**
  - The frame-capture write-up reports bushes and canopies at **1,300-3,500 triangles per object**, and says large leafy trees "**combine static geometry with sprites**". That matches our "fill volumes plus leaf cards" design.
  - No official breakdown exists. The Unity Dojo 2021 console-rendering talk (Zhenzhong Yi) covers shadows, AO, lighting, fog, IBL and SSR, not vegetation [C, slides].
- **Community consensus for the Genshin/BotW stylized canopy [S]:**
  - Alpha-cut leaf cards assembled into a canopy silhouette.
  - **Normals transferred from a proxy sphere or blob** (Blender Normal Edit / Data Transfer). One tutorial recommends **mix ≈ 0.8, not 1.0**, to keep some breakup.
  - Toon ramp or stepped lighting.
  - Translucency or backlight colour.
  - Rim/fresnel.
  - Per-instance hue adjustment.

  Sources: 80.lv nature breakdown; Roblox devforum guide; Polycount; Godot Shaders "stylized fluffy tree leaves".
- **Pure sphere normals cause blotchy shading** (a flat dark area beside a flat lit area). The fix is **clustered smooth normals**, one smoothing centre per leaf cluster [S, NextPCG SpeedTree normal-baker notes]. This is what our "normals borrowed from the cluster spheres, lerped 0.55 toward card direction" already does.
- **HZD (reference) [S]:**
  - `abs()` on normals so leaves never face away from the light.
  - Grass normals blended with a canopy-style normal.
  - Translucency set by texture, with fixed diffusion.
  - Signed-distance-style alpha textures so cards hold their shape in the mip chain.
  - Separate cheap, non-animated shadow proxies.
- **BotW/TotK [O]:**
  - Canopies are a few large painterly clumps.
  - Shading is soft: two or three values, not hard cel bands.
  - Strong atmospheric haze desaturates and lightens trees with distance.
  - Card edges are visible at the silhouette but the interior reads as a mass.

### 2.2 Trunks and branches

[O] In both games trunks are simple tapered cylinders, slightly curved, with few visible branches: 2-4 main limbs disappearing into the canopy masses. Bark is painted flat colour with a soft vertical gradient. Genshin keeps tall, clean trunks under many of its broadleaf trees, so the character walks under the canopy with clearance. Our `fluffyTree` trunks are in the same style. The problem is canopy height, not trunk style.

### 2.3 LOD, impostors and transitions

- **HZD [S]:** speed models were used as LOD 3. **Billboards (cross planes) at LOD 4-5.** A fixed shadow LOD per cascade removes shadow popping.
- **Dithered crossfade** is the standard way to hide LOD swaps: draw both LODs during the band with complementary screen-space dither. With TAA the pattern resolves to a blend. Without TAA it reads as a screen door, and overdraw rises during the band [S, Unreal docs and answers].
- **TotK [S]:** visible foliage pop-in. **Genshin [O]:** distant forests become simplified lumps or cards with strong haze. Exact methods unknown.
- **Ours:** full trees with a dithered crossfade to blobs at 256-320 m is already the right shape. An impostor tier (a camera-facing quad with a pre-rendered canopy, or an 8-16-view atlas) between ~150 m and ~600 m would keep the leafy silhouette that blobs lose.

### 2.4 Wind

- **Crysis [C, GPU Gems 3]:** main bend scaled by height, plus per-vertex detail flutter driven by vertex colours (edge stiffness, per-leaf phase, branch weight).
- **HZD [S]:** trunk motion from a height gradient. Branch stiffness stored as distance from the trunk. Per-leaf index and phase in vertex channels. About 5 artist parameters. Plants reuse the tree shader at smaller scale.
- **BotW [C]:** wind is part of the gameplay system. Fujibayashi's 2D prototype could already "shake trees with the wind". Visual specifics are unpublished.
- **Genshin [O]:** whole canopies sway slowly, about 0.2-0.5 Hz, with small leaf-card flutter on top. Motion is gentle.

### 2.5 Placement and randomisation

- **BotW [C, datamine]:**
  - Trees are **individual actors placed in map-unit files with explicit transforms**, for example `Obj_TreeWhiteBirch_A_02` with Translate and Rotate.
  - They have their own physics layer (`EntityTree`) and floor codes `TopBroadleafTree` and `TopConiferousTree`, so you can stand on canopies.
  - A separate `AutoPlacement` system spawns creatures and materials at runtime, including on tree locators (`CreateFromOnTreeLocator`).

  Forests are authored data, possibly placed with tools, not runtime-procedural [O].
- **HZD [C]:** fully procedural at runtime from density maps (described above).
- **Genshin [O]:** hand-dressed. Trees are placed with clear art intent: framing views and clearings, with groves of a single species per region.
- **Variation [O, plus general practice]:** random yaw; uniform scale about ±15-20 %; a few canopy layouts per species; per-instance hue and value jitter; species mixed by region. Shrubs and undergrowth at forest edges. HZD's ecotope weights are a good model [C].

---

## 3. Performance: how they keep it cheap

| Technique | Source |
|---|---|
| GPU generation of blades per tile (compute), with layered culling | GoT [S] |
| ~83,000 blades on screen at ~2.5 ms (PS4) | GoT [S, unverified figure] |
| 15 / 7 vertex LODs; spare vertices fold into a second blade | GoT [S] |
| All nature placed by GPU density maps: 100k+ objects, ~0.25 ms average GPU, ~10 µs per GENERATE dispatch | HZD [C] |
| Vegetation about 10 % of frame time; separate shadow proxies; fixed shadow LOD per cascade | HZD [S] |
| Grass instancing with up to 32 groups per draw; vertex-shader placement | Genshin [S] |
| Shadow pass cut from 2-2.6 ms to 1.3-1.7 ms by penumbra masking; 8 cascades, 5 updated per frame | Genshin console [C, Unity Dojo] |
| Chunked instance buffers, GPU frustum culling, distance LOD | Acerola's grass repo [C, code] |
| Three.js: ~3k blades per 10 m patch, high/low geometry per patch, LOD at 15 m, maximum 100 m | SimonDev Quick_Grass [C, code] |
| Browser meadow (Babylon, WebGL2): ~1M clutter triangles is cheap; **fill rate is the real cost**, 4-6M fragment invocations ≈ 2-5 ms on integrated GPUs; dithered opaque materials cost 10-20 ms there | csarko.sh [S, author's own measurements] |

**WebGL2-specific [C/O]:**

- There are no compute shaders, but GoT's idea still works in the vertex shader. Hash `gl_InstanceID` and a tile seed into a position, clump ID, height and colour. We already do this with `aOffset`/`aRand`.
- For culling, do it per tile on the CPU: frustum-test 8-16 m tiles and draw only the visible ones with `instanceCount` per tile, or with offsets into one buffer.
- **Apple GPUs are TBDR.** Apple advises drawing opaque first, then alpha-tested, then translucent, and not interleaving them, because hidden-surface removal works best on opaque-without-discard draws [C, WWDC20 "Optimize Metal Performance for Apple silicon Macs"]. Browsers on macOS run WebGL on Metal through ANGLE, so this applies to us [O].
- Implications for us:
  - Grass must stay discard-free (it already is).
  - Leaf cards, which do `discard`, should render **after** all other opaques: give them a higher `renderOrder` than terrain, buildings, trunks, fill spheres and grass.
  - Card overlap (overdraw) is the leaf budget, not the triangle count.

---

## 4. Third-person camera and foliage

### 4.1 What the games do

- **BotW [C, decomp]:**
  - The physics layer list has a dedicated **`SensorCamera`** layer.
  - Ground-hit categories include **`Camera` and `CameraBody`**.
  - Trees have their own **`EntityTree`** layer.

  So camera collision is filtered per layer. The layer table that says whether the camera hits trees is game data, which I did not find.

  Observed in play [O]:
  - The camera is pushed in by terrain, cliffs and buildings.
  - It passes through grass and small props, and through or close to tree canopies.
  - Link and nearby objects dither out when the camera presses against them.
- **Genshin [O, partly S]:**
  - The camera pulls in against terrain and architecture.
  - It does not collide with foliage.
  - The **player character dithers out when the camera comes very close**. A commercial Blender shader is sold explicitly as imitating "Genshin Impact when the camera comes close to the player" [S].
  - I found no source on whether Genshin fades tree canopies near the lens. My recollection is that leaves near the lens get clipped by the near plane or dissolve rather than push the camera.
- **Other AAA examples:**
  - HZD scales and pushes grass away from the camera [S].
  - Monster Hunter Wilds fades objects that overlap the camera; a popular mod removes the effect, which shows it is there [S].
  - "Witcher 3-like per-instance tree fading" is a known pattern: a sphere mask around the camera plus a vertical falloff so the trunk and canopy don't hollow out oddly [S, UE forum].

### 4.2 General industry practice [C where cited]

1. **Collision layers.** The camera boom collides with **terrain plus large static solids** (buildings, cliffs, big rocks). Foliage, grass, small props, characters and other thin occluders go on an ignore-camera channel.
   - Unreal: set foliage to Ignore on the Camera trace channel [S, UE forums].
   - Cinemachine Deoccluder: **Collide Against** layers, **Transparent Layers** ("will never obstruct the view of the target"), **Ignore Tag**, **Minimum Occlusion Time**, **Minimum Distance From Target**, **Camera Radius** [C, Unity docs].
2. **Shape cast, not ray.** Sweep a small sphere along the boom (Godot SpringArm sweeps the camera's near-plane pyramid and calls a plain raycast "inaccurate") [C, Godot docs].
3. **Snap in fast, ease out slowly.** Use a minimum occlusion time so thin poles don't make the camera pump.
4. **Fade what the camera ignores.** Things inside a near sphere (about 0.5-3 m) or inside the camera-to-player cylinder are dissolved with screen-door dither. That keeps them in the opaque pass, with no sorting or blending. Fade **per object or per card**, not per fragment, so the result reads as whole leaves vanishing rather than a hole cut through a surface [O; Isabel Grayce camera-based dither fade, UE tree-fade thread].
5. **Fade the player when the camera gets too close.**

### 4.3 Applied to us

- Keep the raycast ignoring foliage. It is already right.
- Make the raycast a sphere-cast with radius 0.2-0.3 m against terrain plus `world.solids`.
- The leaf problem is visual. Fix it with leaf-card size, canopy clearance, and **per-card shrink-and-dither** based on the distance from the card centre to the camera, plus the existing cylinder test (see change 5 below).

---

## 5. Prioritised changes (most impact first)

Budget target: **grass ≤ 1.2 ms, leaves ≤ 0.8 ms, trunks + fill + blobs/impostors ≤ 0.5 ms** at 1080p on M1/M2 (WebGL2). Parameter suggestions are starting points to tune by eye.

### 1. Upright tufts instead of leaning single blades
This addresses "freakishly dense".
- **Instance:** a tuft of **5-9 blades** (near LOD: 3 segments each, about 5 triangles; tuft ≈ 35-45 triangles, in Genshin's reported 48-114 range).
- **Fan:** blades splay outward from the tuft centre by **10-35°**, with random yaw per blade and a curve toward the tips.
- **Lean:** set `lean` to **0-0.15** (from 0.5-0.55).
- **Blade size:**

  | Area | Height (m) |
  |---|---|
  | Lawns (Oval, quads) | 0.12-0.25 |
  | Meadows ("ears", arboretum edges) | 0.3-0.6 |
  | Rare tall patches (BotW hide grass) | 0.7-1.0 |

  Width 0.04-0.07 m at the base.
- **Spacing:** jittered grid at **0.35-0.5 m** spacing (4-8 tufts/m²) in dense cores. That gives **30-60 blades/m² in cores only**, not everywhere.
- **Height variation:** comes from the tuft and clump (±25 %) plus a little per blade (±10 %).

### 2. Clump field and coverage below 100 %
- Voronoi clump cells **1.5-4 m** across. Each cell sets its height multiplier (0.6-1.3), hue offset, dominant facing, and keep/kill.
- Patch noise threshold so that **40-60 % of meadow area has tufts**. Clearings keep **0-1 tufts/m²**, not 30 % density.
- Add painted or derived masks: paths, building aprons, under dense canopy (thin to ~20 %), along tree driplines.
- Replace white-noise offsets with a jittered grid or blue noise.

### 3. Roots take the terrain colour (pigment map)
- Sample the same ground colour the terrain shader uses at the blade root (BotW `grass.extm`, Witcher 3 pigment map).
- Gradient: **0-25 % of height = exact terrain colour**, then up to a tip colour that is terrain colour at **+12-20 % lightness, hue +8-15° toward yellow, slightly more saturated**.
- Per clump: ±4 % value. Per patch: hue noise with **20-40 m** wavelength, ±8° hue. Dry/yellow streaks from the `dry` field.
- This, more than density, is what lets the ground take over at distance (change 4).

### 4. Distance LOD: thin, widen, shrink, hand off
- **0-15 m:** full tufts.
- **15-30 m:** keep **1 in 4** tufts (stable hash, not instance order). Use a lower-LOD tuft (3-4 blades, 1 segment) with blades **~1.6-2x wider** to keep coverage.
- **30-45 m:** shrink height to 0 over the last **8-10 m**. No alpha, no pop.
- **Beyond:** terrain only. Paint the terrain in the **blade mid-tone** with a subtle brush-stroke or noise breakup, so the hand-off is invisible.
- Set the far ring to **18-45 m** (from 17-64 m) and its blades to ~0.1 m wide upright tufts (from 0.16 m lying blades).

### 5. Near-camera leaves: size, clearance, per-card fade
This addresses "camera collides with foliage".
- **Card size:** full width **0.8-1.5 m** in world space, about **0.2-0.3x the cluster radius** (from about 0.75R, roughly 3.5-5 m). To keep the same fill, raise card count about 2-3x but put cards on the **outer shell only** (radius 0.85-1.05 of the cluster sphere). Interior gaps are already covered by the dark fill spheres.
- **Clearance:** for trees the player can walk under, keep the lowest leaf at **≥ 3.0-3.5 m** (camera pivot 1.55 m + 4.6 m boom + pitch). Drop or shift clusters whose bottom sits below that. Bushes stay low but are short enough to see over.
- **Per-card fade in the vertex shader**, using the card **centre**:
  - `nearK = smoothstep(1.0, 3.5, viewDepth)`
  - `cylK = smoothstep(r*0.5, r, distToCameraPlayerSegment)` with r = 1.2-1.8 m
  - `k = min(nearK, cylK)`
  - Scale the card by `mix(0.35, 1.0, k)` and pass `k` to the fragment shader for Bayer dither.
- Keep the fragment cone for trunks and fill spheres, but narrow it to the segment between camera and player.

### 6. Calmer, layered wind
- **Gust fronts:**
  - Wavelength **10-25 m** (from 39 m).
  - Speed **3-6 m/s** (from 12.5 m/s), slightly curved with low-frequency noise.
  - Tip bend **15-30°** at peak.
  - Sheen mix **0.2-0.35** (from 0.75), tinted toward warm light. Apply it on the upper 60 % of the blade only.
- **Flutter:** per blade, **1.5-3 Hz**, ±3-6° at the tip, random phase. Crysis-style summed triangle waves are cheap.
- **Trees:** canopy sway **0.2-0.5 Hz**, amplitude ∝ height above the trunk base, with up to 0.5 m at the canopy top for a 12 m tree. Leaf-card flutter: ±0.05-0.1 rad rotation at 1-2 Hz (we have 0.08 rad at ~0.3 Hz).
- **Shared wind:** drive grass, trees and particles from one uniform (direction plus a low-res 2D gust texture), as HZD and GoT do.

### 7. Variation per tree instance
- **Scale:** uniform ±15 %, extra Y ±10 %.
- **Yaw:** random.
- **Hue and value:** hue ±4-6°, value ±6-10%, in the instance colour or a per-instance attribute read by the ramp.
- **Layouts:** 3-4 canopy layouts per species (oaks have 4 now; add 2 for eucalyptus).
- **Placement order:** keep LiDAR positions. Add **shrubs and undergrowth** (instanced bush blobs plus fern and small-plant cards) within 2-6 m of trunks and along forest edges, weighted like HZD ecotopes: per 10 trees, about 6-10 shrubs and 20-40 small plants.

### 8. Impostor tier between full trees and blobs
- **Full trees:** to **~150-200 m**. Leaf cards fade 120-200 m.
- **Impostor:** **~150-600 m**. One camera-facing quad per tree with an 8-direction pre-rendered canopy atlas (512² per species). Keep the ramp colours plus a fog/haze tint.
- **Blobs:** beyond 600 m.
- **Crossfade:** dithered, band **10-15 %** of the switch distance (we use 20 %). Narrower bands mean less double-drawing.
- **Cost model:** frees about 40-60 % of leaf-card fill at the current 320 m full radius.

### 9. Flower and small-plant patches
- Separate instanced mesh: 2-4 triangle heads on a thin stem, **0.05-0.15 m above local grass tips**.
- **Patches** 1-3 m radius, 5-20 heads, about 1 patch per 100-300 m² of lush ground, 2-3 colours per region from a palette. Remove `flowers: 0.012` per-blade heads.
- Small broadleaf plants (clover, low ferns) as a third instanced mesh at path edges and tree roots, ~0.5-1 per m² in those bands only.

### 10. Draw order and culling for TBDR
- `renderOrder`: terrain, buildings, trunks, fill spheres, grass (opaque, no discard) **before** leaf cards (discard), then transparent.
- Split each grass tile into **8-12 m sub-tiles** with CPU frustum tests (draw only visible sub-tiles). Today `frustumCulled = false` draws the full 44 m square, much of it behind the camera even with `ahead`.
- **Vertex budget:** keep grass vertices **≤ 1.0-1.5 M per frame** (today about 160k x 7 + 70k x 5 ≈ 1.5 M, partly spent on zero-height blades). After changes 1, 2 and 4 a typical view needs **~8-20k visible tufts ≈ 0.3-0.8 M vertices**.
- **Leaf fill budget:** aim for **≤ 2-3x average overdraw** of card pixels over canopy area. Shrinking cards (change 5) and adding the impostor tier (change 8) are the main levers.
- Optional: MSAA plus `alphaToCoverage` on leaf materials smooths card edges more cheaply than blending. Measure it, because MSAA has its own cost on Apple GPUs.

---

## 6. Open questions to verify in-game (quick checks)

- Genshin: walk under a large Mondstadt tree and pull the camera into the canopy. Do leaves dissolve, clip, or push the camera? Does the trunk push the camera?
- BotW/TotK: same test in a forest such as the Great Plateau or Faron. Does the camera collide with trunks? Does a tree between camera and Link dither?
- Both: note grass height against the character (Link is about 1.6 m tall in game; the Genshin traveller about 1.6 m), and the distance where 3D grass ends. Use these to calibrate changes 1 and 4.

---

## Sources

**Genshin Impact**
- parsers.vc, "The Art of Game Rendering: A Deep Dive into Genshin Impact's Techniques" (frame capture; grass 48-114 tris/LOD, 32 groups per draw, canopies 1,300-3,500 tris): https://parsers.vc/news/250124-the-art-of-game-rendering--a-deep-dive-into
- Zhenzhong Yi (miHoYo), "From Mobile to Console: Genshin Impact's rendering technology on Console", Unity Dojo 2021 slides: https://docswell.com/s/UnityJapan/KWRPQ5-210617-unity-dojo20211mihoyozhenzhongyi
- Haoyu Cai, "'Genshin Impact': Crafting an Anime Style Open World", GDC 2021: https://gdcvault.com/play/1027538/-Genshin-Impact-Crafting-an
- Genshin Impact Wiki, Grass (burning, respawn): https://genshin-impact.fandom.com/wiki/Grass
- Dither shader imitating Genshin near-camera fade (secondary evidence): https://lopai.gumroad.com/l/dithershader

**Breath of the Wild / Tears of the Kingdom**
- ZeldaMods, Grass.extm (grass height plus RGB per terrain vertex): https://zeldamods.org/wiki/Grass.extm
- ZeldaMods, TSCB (terrain tiles and LOD; per-tile grass/water flags): https://zeldamods.org/wiki/TSCB
- zeldaret/botw decompilation, `physDefines.h` (ContactLayer: EntityTree, SensorCamera; GroundHit: Camera, CameraBody): https://github.com/zeldaret/botw/blob/master/src/KingSystem/Physics/physDefines.h
- zeldaret/botw, `AutoPlacement.cpp` (runtime auto-placement, tree locators): https://github.com/zeldaret/botw/blob/master/src/Game/AutoPlacement/AutoPlacement.cpp
- BotW map-unit dump showing tree actors with transforms: https://gist.github.com/zephenryus/b3cefc58d5341c4ced17a54ca623317e
- GDC 2017 "Breaking Conventions" coverage (chemistry engine, wind prototype): https://www.thumbsticks.com/gdc-17-breath-of-the-wild-science-lies and https://www.tomsguide.com/us/zelda-breath-wild-design,news-24586.html
- Famitsu, CEDEC 2017 BotW field/level-design session: https://www.famitsu.com/news/201708/31140870.html
- Takizawa/Aonuma on the painterly style: https://nintendoeverything.com/art-director-on-why-zeldas-art-style-constantly-changes-and-how-breath-of-the-wilds-look-was-made/
- Kotaku on TotK foliage pop-in: https://kotaku.com/zelda-tears-kingdom-botw-2-graphics-improvements-1850108255
- Zelda Wiki, Updraft (burning grass): https://zeldawiki.wiki/wiki/Updraft
- Unreal forum, BotW grass style analysis (speculative): https://forums.unrealengine.com/t/botw-grass-style/437647

**Reference games and techniques**
- Eric Wohllaib, "Procedural Grass in 'Ghost of Tsushima'", GDC 2021: https://gdcvault.com/play/1027214/Advanced-Graphics-Summit-Procedural-Grass
- Stylized Station thread summarising the GoT grass talk: https://threadreaderapp.com/thread/1688939411575119872
- Tiger Abrodi, GoT grass notes (83k blades / 2.5 ms, 3-of-4 drop, LOD morph): https://tigerabrodi.blog/what-we-can-learn-from-grass-in-ghost-of-tsushima-renders
- Cain Rademan, Unity GoT grass reimplementation (Voronoi clumps, parameters): https://cainrademan.github.io/Unity-Grass/
- 2Retr0, GodotGrass (view-space thickening, clumping, wind): https://github.com/2Retr0/GodotGrass
- Bill Rockenbeck, "Blowing from the West: Simulating Wind in 'Ghost of Tsushima'", GDC 2021: https://gdcvault.com/play/1027350/Blowing-from-the-West-Simulating and https://gamedeveloper.com/design/using-vorticles-to-simulate-wind-in-i-ghost-of-tsushima-i-
- Jaap van Muijden, "GPU-Based Procedural Placement in Horizon Zero Dawn", GDC 2017 slides: https://www.guerrilla-games.com/media/News/Files/GDC2017_VanMuijden_GPUBasedProceduralPlacementInHorizonZeroDawn.pdf
- Gilbert Sanders, "Between Tech and Art: The Vegetation of Horizon Zero Dawn", GDC 2018: https://gdcvault.com/play/1025066/Between-Tech-and-Art-The (transcript notes: https://www.cnblogs.com/cainiao001/p/10635721.html)
- Marcin Gollent, "Landscape Creation and Rendering in REDengine 3", GDC 2014 (pigment map): https://www.gdcvault.com/play/1020394/Landscape-Creation-and-Rendering-in
- GPU Gems 3, ch. 16, "Vegetation Procedural Animation and Shading in Crysis": https://developer.nvidia.com/gpugems/gpugems3/part-iii-rendering/chapter-16-vegetation-procedural-animation-and-shading-crysis
- AMD GPUOpen, procedural grass with mesh shaders: https://gpuopen.com/learn/mesh_shaders/mesh_shaders-procedural_grass_rendering/
- SimonDev, Quick_Grass (Three.js, GoT-based; constants in `src/base/render/grass-component.js`): https://github.com/simondevyoutube/Quick_Grass
- Acerola (Garrett Gunnell), Grass repo and videos: https://github.com/GarrettGunnell/Grass, https://www.youtube.com/watch?v=Y0Ko0kvwfgA, https://youtu.be/jw00MbIJcrk
- Daniel Ilett, "Six Grass Rendering Techniques in Unity": https://danielilett.com/2022-12-05-tut6-2-six-grass-techniques/
- Roystan, Grass Shader tutorial: https://roystan.net/articles/grass-shader/
- Cyrus Sarkosh, browser meadow notes (WebGL2 costs; verified vs unverified citations): https://csarko.sh/research/grass-and-trail-realism

**Stylized trees**
- 80.lv, grasslands, trees and mountains breakdown (billboard cards, baked spherical normals, hue variation): https://80.lv/articles/how-to-create-grasslands-trees-and-mountains-for-a-nature-environment
- Roblox devforum, stylized trees (sphere normal transfer): https://devforum.roblox.com/t/trying-to-make-stylized-trees-correctly/1359589
- NextPCG SpeedTree smooth normal baker (clustered normals vs sphere-normal blotchiness): https://devcopilot.notion.site/NextPCG-SpeedTree-Smooth-Normal-Baker-c633d36bddc7423d8dc2a0c1e5e60086
- Godot Shaders, stylized fluffy tree leaves: https://godotshaders.com/shader/stylized-fluffy-tree-leaves/

**Camera and rendering practice**
- Unity Cinemachine Deoccluder (Collide Against, Transparent Layers, Minimum Occlusion Time): https://docs.unity3d.com/Packages/com.unity.cinemachine@3.1/manual/CinemachineDeoccluder.html
- Godot SpringArm3D (shape sweep vs raycast): https://docs.godotengine.org/en/stable/tutorials/3d/spring_arm.html
- Unreal forum, camera vs foliage ("ignore Camera trace"): https://forums.unrealengine.com/t/third-person-camera-collision-translucent-behind-objects/288569
- Unreal forum, Witcher 3-like per-instance tree fading: https://forums.unrealengine.com/t/witcher-3-like-per-instance-tree-fading/88742
- Monster Hunter Wilds near-camera transparency mod: https://www.nexusmods.com/monsterhunterwilds/mods/1047
- Apple WWDC20, "Optimize Metal Performance for Apple silicon Macs" (draw order, HSR): https://developer.apple.com/videos/play/wwdc2020/10632/
