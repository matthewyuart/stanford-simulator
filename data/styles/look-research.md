# Look research: how Genshin Impact and Zelda BotW/TotK look, and how to get there in Triton

Research for the Triton walkable Stanford (Three.js, WebGL2). This covers terrain and ground, atmosphere, sky and time of day, lighting, buildings, tree colour, post-processing and water. Grass geometry, tree construction and the foliage camera are already in `foliage-research.md`; this doc does not repeat them.

Researched October 2026. Every claim carries one tag, as in `foliage-research.md`:

- **[C] Confirmed.** Primary source: a developer talk or slides, official docs, or datamined game files.
- **[S] Secondary.** A credible third party: a frame capture, a talk write-up, or a reimplementation. Numbers may be paraphrased.
- **[O] Observed / inferred.** My reading of reference frames, or an engineering inference. Hex values marked [O] are pixel averages sampled from official or wiki screenshots (method below). They are estimates: screenshots are compressed, tone-mapped and sometimes taken in photo mode.

**Method.** I loaded official screenshots (Nintendo store gallery, Zelda Wiki and Genshin Wiki in-game captures) into a canvas in the built-in browser and averaged small pixel patches. I also took a snap of our own spawn view (`.snaps/research-look-spawn.png`) and sampled it the same way. I could not play videos in the pane, so the YouTube talks and technical-artist videos listed in Sources were researched through their slides, write-ups and repos, not watched.

---

## TL;DR

1. **Our shade is the biggest gap, and it is a formula problem, not a palette problem.** We compute shade as `mix(col, uShadeColor, 0.58)`, a lerp toward a fixed lavender. In the spawn snap this makes cast shadows on grass **lighter** than the lit grass in red and blue (lit `#6d8c37`, shadow `#7d8e9c`: ratio 1.15 / 1.01 / 2.84), and turns shaded sandstone walls lavender (`#8b8ca9`). In both references a cast shadow keeps the surface's hue. It drops to about **0.40-0.45x in red and 0.55-0.6x in blue** (grass: Genshin 0.43/0.55/0.55, BotW 0.40/0.42/0.59). Form shade on stone, where a face turns away from the sun, is gentler at about **0.78x with a small blue lift**. Fix: **multiply the albedo by a cool tint** (hemispheric sky fill plus warm ground bounce) instead of lerping toward a colour. See §4.4. Cost about 0 ms.
2. **We have almost no aerial perspective inside the campus.** `fogNear 200, fogFar 4000, fogPow 1.5` gives 0.4 % fog at 300 m and 10 % at 1 km. In the references a tree 300 m away is already visibly blue (Genshin Windrise) and far ridges sit within a few percent of the horizon colour (BotW Hyrule Field: far mountains `#d8f4e5` against horizon `#d2fff8`). BotW's datamined example palette has a **linear distance fog from 0 to 300 m**, a separate **height ("field") fog** and a **physically based Rayleigh/Mie sky** [C]. Fix: exponential distance fog plus analytic height fog, a sun-facing inscatter lobe and slight desaturation (§2.4). Cost about 0.05 ms.
3. **The ground needs variation at three scales.** Genshin blends up to **8 terrain layers per area and adds "custom tint functions"** for colour variation without extra layers. Its rock **blends 3 textures and changes look at near, mid and far range** [C, GDC 2021]. BotW stores **two material IDs plus a blend weight per terrain vertex** from about 80 painted materials, plus a per-vertex grass colour [C, datamine]. Our ground is one flat colour per land-cover class plus faint noise.
4. **Sky and time of day: both games are lighter and more chromatic than our palettes.** Genshin noon has a saturated zenith (`#2f7fc4`) and a pale cyan horizon (`#7bc3f0`-`#cfe6f2`). BotW noon is paler and greener (zenith `#92c2ca`, horizon `#c6e5e1`). **Night is never near-black**: Genshin night paving is `#5683ae` under moonlight; BotW's night sky is teal (`#1f4e3e`-`#2a5548`). Our night `skyTop #05082e` is far darker than either. Keyframe tables are in §3.
5. **Post: BotW's bloom is weak and half-resolution, and neither game posterizes or adds grain.** BotW's datamined outdoor bloom is threshold **1.0**, intensity **0.125** and clamp **2.0**, built from 1/8- and 1/16-resolution layers [C]. That maps directly onto our existing 1/8-resolution diffusion pass. Neither game outlines the environment [O]. Our `poster: 9` bands the sky and the ground gradients, which the references never do.

---

## 0. What we have now (code plus spawn snap)

Sources: `kit.js` (palettes, `FOG`, `STYLE_FS`, `skyDome`, `PostShader`, `DiffusionPass`) and `stanford.js` (`LIGHT`, `groundMat`, `createApp` config). The snap was taken at the spawn view on 2026-10-28. The bench was noisy at that moment (40.9 ms with several agent tabs rendering; see the main log), so I report no timings from it.

| Item | Current | Gap vs references |
|---|---|---|
| Shade | `mix(mix(col, uShadeColor, uShade), col*uSunTint, lit)` with `uShade 0.58` and `shade #7f86bd`. Terminator `smoothstep(-0.02, 0.06, N·L)`. | Hue is lost, and shadows are lighter than lit areas in R and B. Walls in shade read lavender (`#8b8ca9`), grass shadow reads grey-blue (`#7d8e9c`). |
| Fog | `mix(col, uHorizon, pow(clamp((d-200)/3800), 1.5))` | About 0 % at 300 m. No height fog, no sun-facing colour, no desaturation. |
| Sky | 3-stop vertical gradient (horizon, mid, top) | No sun disc, sun halo or clouds in the shader. The horizon colour is the same toward and away from the sun. |
| Palettes | dawn / dusk / night only, with day set in the `createApp` palette | No keyframed sun colour, fill colour or fog colour. Night is near-black. |
| Ground | Canvas-painted land cover. Grass areas use blade colours with 20 m hue noise, 100 m and 11 m value noise, and gust bands. | No brush-stroke texture at walking distance (0.1-1 m). Paths have hard edges. No distance-dependent detail. Lit grass `#6d8c37` is duller and darker than Genshin `#86bb5e` or BotW `#8bb750`-`#aadb73`. |
| Post | UnrealBloom 0.05, 1/8 diffusion 0.2, posterize 9, grain 0, vignette 0.35, `NoToneMapping` | Posterize bands the gradients. No highlight values above 1 (sun, lamps) to drive bloom. |
| Water | Lagunita is now a dry painted basin (see the main log entry at 01:40). The Claw fountain uses a `styleMat` disc. | No depth colour, fresnel or foam. |

---

## 1. Terrain and ground

### 1.1 How the games build ground

- **BotW [C, datamine]:**
  - Terrain is a procedurally meshed heightmap grid. LOD gets finer near the camera (CEDEC 2024 TotK talk recap).
  - Each terrain area has a `.mate` file: a 256 x 256 grid with **4 bytes per vertex: `material0`, `material1` and a `blendWeight`**. So every vertex blends exactly two materials, and the GPU interpolates the blend across the triangle.
  - Materials come from a table of about 80 painted textures (`Terrain.Tex1.bfres`). Examples: `Plant_GreenGrassField_A`, `Rock_NoisyRock_A`, `Sand_BrownSoilAndGrass_A`, `Sand_SandBeige_A`, `Snow_SnowPowder_A`. Each has a u/v scale. The material also drives footstep sound, movement speed, sinking and footprints.
  - `grass.extm` adds a grass height and RGB per vertex (see `foliage-research.md`).
- **BotW frame order [S, RenderDoc on Cemu]:** a player/NPC **trail texture** for grass bending is drawn first, then a depth pre-pass for distant objects (mountains, trees), then a deferred G-buffer pass. Separate "cliff wrapper" meshes (岩壁包裹物) are drawn over the heightfield, then the terrain, then cascaded shadow maps and a **screen-space shadow pass**. Textures are packed into array textures.
- **Genshin [C, GDC 2021 via Famitsu]:**
  - Terrain covers each area and can **blend up to 8 layers**. **Custom tint functions** add colour variation without adding layers.
  - Grass meshes store **one colour each**, tinted freely by artists.
  - **Rock material uses a low filter and blends three textures. Its look varies with distance: near, mid and far.**
  - All cliffs are climbable meshes.
- **Genshin [S, frame-capture write-ups]:**
  - An unofficial analysis infers scene shadows from **lightmaps at three ranges**: high-resolution near, low-resolution mid, and baked into vertex colour far. Grass gets no lightmap and darkens through light probes placed along shadow edges. Character shadows on grass come from a **projector**.
  - A mobile capture (Zhihu, Pixel 4) reports terrain information stored in **5 textures**.

  Treat both as plausible but unverified.

### 1.2 What the ground looks like (reference frames)

**Genshin, Mondstadt meadows (Galesong Hill, Windrise, Mondstadt overview) [O]:**
- **Lit grass** is a bright yellow-green, `#7fb150`-`#8bc068`, and very even in hue.
- **Value mottling** of about ±6 % runs at two scales:
  - Large soft patches tens of metres across, visibly lighter or darker.
  - A fine "grass stroke" texture: short vertical dashes 5-20 cm long with pink and white flower flecks. It is only legible within about 15 m.
- **Distance shift:** between 30 m and 300 m the ground gets lighter and bluer. At 300 m it is roughly `#84b9a2`, a mix toward the sky.
- **Under-tree cast shadow** is a darker, more saturated, slightly cooler green: `#396734`, or `#225c3b` at the core. It has a crisp edge with a small penumbra.

**Genshin dirt paths [O]:**
- Pale tan, `#d4c28a` / `#cfbd81` (Galesong), 1.5-3 m wide, wandering with soft irregular edges.
- At the edge, grass strokes overlap onto the path over 20-40 cm, so you never see a hard polygon edge.
- Small pebbles and darker tan specks sit along the edges. Path value is about 1.15x the lit grass.

**BotW Hyrule Field / Kakariko / Forest of Spirits [O]:**
- **Lit grass:** `#aadb73` (Kakariko, noon) to `#8bb750` (field, mid-distance). Within about 20 m the ground is covered by geometric grass, so the ground texture shows mostly in gaps and on slopes.
- **Rock:** large rocks have **painted textures with big brushed facets**: blue-grey bodies with warm ochre/rust patches, light top edges catching the sky, and cooler, bluer undersides (Hyrule Field reveal shot).
- **Cliffs:** horizontal strata painted into the texture. Gerudo canyon is salmon-pink: lit `#c69a85`, shade about `#9a6e60`.
- **BotW frames are much hazier than Genshin's.** By 100-200 m colours are already lifted toward the fog colour (mint, cream or olive depending on time).

### 1.3 Paths, cliffs, rock: colour rules distilled [O]

| Surface | Genshin | BotW | Rule for us |
|---|---|---|---|
| Dirt / DG path | `#d4c28a`, value about 1.15x grass, low saturation | Warm tan-grey, close to grass value, often half-covered by grass | **Value step, not a hue jump.** Soft 20-40 cm feathered edge with noise. |
| Rock lit / form shade | `#d8d0be` / `#a6a198` (0.77x, slightly cool) | Blue-grey with ochre patches. Top faces pick up sky blue. | Warm-grey albedo. Shade ≈ 0.78x with a +5 % blue lift. Top faces get +8 % sky tint. |
| Cliff face | Light warm grey `#e0d7c5`, large flat facets, dark crevice lines | Strata lines, warm hue per region | Large facets (2-6 m) plus a few dark crevice strokes. Never noisy. |
| Cast shadow on grass | 0.43 / 0.55 / 0.55 of lit | 0.40 / 0.42 / 0.59 of lit | **Multiply** by about (0.42, 0.50, 0.58) at noon. |
| Paving / hard ground in cast shadow | Deep slate blue (`#33627f` from `#8ea19d`: 0.36 / 0.61 / 0.81) | — | Hard light surfaces take a stronger blue shift than grass. |

### 1.4 Macro variation and texture scale by distance

Both games avoid flat colour with a stack of variation at different scales. The shader recipe is in §1.5.

| Scale | Feature size | Genshin [O] | BotW [O] | Visible from |
|---|---|---|---|---|
| Macro tint | 50-200 m | Warm/cool drifts and yellow patches (the "custom tint functions" [C]) | Per-vertex grass RGB (`grass.extm`) [C] | Everywhere; the main far-field read |
| Meso value | 5-20 m | Soft ±6 % blotches, darker in hollows | Clumps, wear patches, flowers | 10-300 m |
| Micro stroke | 0.05-0.5 m | Short vertical dash strokes, flower flecks | Painted brush texture on terrain and rock | < 15-25 m |

**Texture scale by distance** is explicit in Genshin's rock [C: "near, mid, far"] and standard practice for terrain. The near layer tiles at about 1-2 m and the far layer at about 8-16 m, crossfaded by distance so tiling never shows. Our ground canvas is already sharp near and coarse far (4096 global plus a local window). What is missing is a procedural micro layer near the camera and a macro tint far away.

### 1.5 Ground shader recipe for us

Add this to `groundMat` in `stanford.js` (owned by the main session or the sky agent). It costs about 10-20 ALU per fragment plus one extra small texture fetch.

```glsl
// 1) macro tint: 2 octaves of value noise at ~120 m and ~45 m, warm<->cool, +-6% value
float m1 = vnoise(vWorld.xz / 120.0), m2 = vnoise(vWorld.xz / 45.0 + 7.3);
col *= mix(vec3(1.05, 1.02, 0.88), vec3(0.93, 1.0, 1.04), m1) * (0.95 + 0.10 * m2);

// 2) meso: soft blotches at ~12 m, darker in hollows (use heightAt curvature if available)
col *= 0.96 + 0.08 * smoothstep(0.3, 0.7, vnoise(vWorld.xz / 12.0));

// 3) micro "brush stroke": a 256x256 tileable canvas texture of short vertical dashes,
//    sampled in world space at two scales, faded out with distance (only near the camera)
float d = distance(vWorld, cameraPosition);
float near = 1.0 - smoothstep(12.0, 35.0, d);
float s1 = texture2D(uStroke, vWorld.xz / 1.6).r, s2 = texture2D(uStroke, vWorld.xz / 6.0 + 0.37).r;
float stroke = mix(s2, s1, near);                       // texture scale switches by distance
col *= 1.0 + (stroke - 0.5) * mix(0.03, 0.10, near) * grassMask;

// 4) aerial lift happens in fog (section 2), not here
```

- **Stroke texture:** draw about 400 dashes on a 256² canvas. Each dash is 1 x 6-14 px, ±15° from vertical in the "up" direction, ±10 % value, with about 2 % in flower colours (`#f4d7e6`, `#fff6d8`). Make it tileable by wrapping. The texture sits flat on the ground, so the "vertical" dashes read as strokes pointing away from the viewer, which is what Genshin's ground texture looks like at a glance [O].
- **Path edges:** in `paintGroundInto`, stroke paths twice: first at the full width in a 50 % mix of path and verge colour, then at 0.8x width in the path colour. In the shader, warp the path mask lookup by `0.25 m * (vnoise(xz*2.5)-0.5)` so edges wobble. Also let the grass stroke texture bleed 30 cm over the path (`grassMask = smoothstep(0.35, 0.65, mask + 0.15*stroke)`).
- **Do not** add photo detail or normal maps. Every layer above is a colour multiply, which keeps the look flat and graphic.

---

## 2. Atmosphere

### 2.1 BotW: datamined environment parameters [C]

`WorldMgr/normal.bwinfo` holds 207 `EnvPalette` entries (interpolated by time and weather) plus static settings. The example values below are from one palette entry on ZeldaMods. Colours are stored as floats. The hex values assume they are linear, with gamma-space hex in brackets.

| Group | Parameter (example value) | Meaning / implication |
|---|---|---|
| Distance fog | `FogColor` (0.213, 0.263, 0.139) ≈ `#7f8c68` [`#364323`], **`FogStart 0`, `FogEnd 300`** | Linear fog from the camera to 300 m in this palette. Olive in this example; the fog colour changes per palette. |
| Height / "field" fog | `YFogColor` (0.189, 0.455, 0.263, **a 0.3**) ≈ `#78b48c`, `YFogStart 20`, `YFogEnd 160` (static) | A second fog layer with 30 % max opacity, active between about 20 and 160 units. That is the low banks around the Great Plateau and in valleys. |
| Scatter fog | `SfParam_near -50`, `SfParam_attenuation 30`, `SfParam_far 30000`, `SfParam_density 0.85`, `SfParam_horizontal 2.5` | A long-range scattering term out to 30 km. This is what washes far mountains toward the horizon colour. |
| Sky model | `SkyRParam_rayleigh_amplifier 1.0`, `mie_symmetricalProperty 0.6` (static 0.8), `mie_amplifier 128`, `mie_scatteringCoeff 0.0018`, `rayleigh_baseHeigh 15`, `mie_baseHeight 1` | A physically inspired Rayleigh + Mie sky. The Mie anisotropy **g ≈ 0.6-0.8** produces the bright, wide glow around the sun. |
| Sun / sky | `BgDifColor` (1.0, 0.842, 0.6) x **2.0** ≈ `#ffeccb`; `SkySunColor` (0.296, 0.632, 1.0, a 12) ≈ `#94d0ff` | A warm key light at intensity 2 and a blue sky term at intensity 12. |
| Clouds | 3 layers at heights **6500-8000 units**. Per layer: `ColorBase`, `ColorHilight` (1, 0.835, 0.392), `ColorShadow`, `ColorBackLight` (1, 0.623, 0.177) plus `BacklightPower`. `Density 0.3-0.52`, `AlphaThreshold 0.65-0.88`, `TexBlendRatio` | 2D noise cloud layers, thresholded, with base, highlight, shadow and backlight colours. That is a 4-colour toon cloud. |
| God rays | `VolumeMaskColor` (1, 0.764, 0.423, a 0.6) ≈ `#ffe2ae` | Volumetric light-shaft tint, warm. |
| Bloom | `BloomThreshhold 1.0`, `BloomIntencity 0.125`, `BloomClampedLuminance 2.0`. Layers: 1/8 res weight 0.5, 1/16 res weight 1.0; 1/32 and 1/64 disabled. | Subtle bloom, only above 1.0, at half and quarter of a 1/4-res chain. Indoors: threshold 0.95, intensity 0.26. |
| Exposure | `Exposure 0.0`, `AmbientIntencity 1.0` | An HDR pipeline with tonemapping. |
| DOF | `DefaultDist 3000`, `DefaultF 22`, `DefaultBlur 0.7`; lock-on f/2.5 | A faint far blur beyond about 3 km. Strong DOF only when locking on. |
| Indoor | `IndoorFogStart 1`, `IndoorFogEnd 12`, `IndoorFogRatio 0.175` | Short, weak fog indoors. |

**BotW frame order [S]:** deferred shading, with cel shading applied late by a material-ID pass. **Terrain is not cel-shaded; characters and actors are** (Jasper's video on the cel-shading glitch, via SetSideB). Global illumination comes from a light probe near Link that adds coloured bounce [S, forum analysis]. Light shafts are a 2D Mie scattering effect masked by shadows [S].

### 2.2 Genshin [C/S]

- **Console talk (Unity Dojo 2021, notes) [C]:**
  - Far render distance target **800 m** with stable shadows.
  - **8 shadow cascades** (5 updated per frame), Poisson soft shadows computed only in penumbra pixels (1.3-1.7 ms).
  - Volumetric fog ray-marched in froxels aligned with the light clusters, with **fog parameters stored in textures and streamed with the world**. God rays in a **separate pass** because froxel fog made them muddy.
  - Ambient from 3-band SH probes, with shadow SH baked every few hours of game time and interpolated by time of day.
  - Final tone curve baked into a **colour-grading LUT**; the HDR path replaced the ACES SDR pipeline.
- **PC/console settings [C, game menu]:** Volumetric Fog (needs Shadow Quality ≥ Medium), Reflections, Bloom, Motion Blur, Subsurface Scattering, Global Illumination (newer versions), Anti-Aliasing (FSR2, SMAA). There is **no setting for DOF, film grain or outlines**.
- **Frame capture [S]:** a **128 x 128 sky-colour texture** is rendered each frame from current lighting and **feeds both fog and water reflections**. A second 128² texture holds faint noise clouds.
- **Unofficial analysis [S]:** fog is distance + height fog with **atmospheric scattering**, plus particle fog cards for local wisps. The **cloud sea is made of particle cards** (inherited from Honkai 3rd).

### 2.3 What the haze looks like [O]

| Frame | Distance cue | Colours |
|---|---|---|
| Genshin Mondstadt overview (clear noon) | Mountains about 2-3 km away are mid-blue and keep a silhouette | Zenith `#1e6bb4`, horizon `#7bc3f0`, far mountain `#6da5bc`/`#78b8e0`. Haze at 2 km ≈ 70-80 %. |
| Genshin Windrise | The big tree about 300 m out is clearly blued | Canopy underside `#38797d`, versus `#246249` for a near tree. About 25-35 % haze at 300 m. |
| Genshin Starfell Valley | Mondstadt city about 1.5 km away in pale blue-white haze, a brighter band low over the lake | City `#7fb3d5`, lake band `#90d7fb`. A height-fog band sits over water and low ground. |
| Genshin Inazuma overview | Islands disappear into pale cyan; far peaks are flat silhouettes | Fog `#a4d0e5`-`#8cbce3`, far mountains `#8dbee4` |
| BotW Hyrule Field reveal | Far range ≈ horizon colour; strong sun-side glare | Horizon `#d2fff8`, far mountains `#d8f4e5`, mid hills `#b5ccb4`. The fog is mint-cyan, not blue. |
| BotW Great Plateau | **A low fog bank around the plateau base**: a visible white layer with a top surface | Exactly what `YFog` with start/end heights produces |
| BotW Gerudo canyon | Canyon floor filled with mint fog `#c8d8c0`; salmon rock fades into it within about 50 m | Very strong height fog in low ground |
| BotW Lake Hylia (late day) | Everything washed olive-yellow; sky `#889e8a`, horizon `#c3c699` | Fog colour follows the sun and time of day; olive matches `FogColor` above |

**Sun-facing glow.** In every daytime frame that looks toward the sun (BotW Hyrule Field, Forest of Spirits, Genshin Sunrise), the horizon toward the sun is a **near-white warm cream** (`#fef8d3`, `#fce6ad`) and away from the sun it is cooler and darker (`#dbd9ca`). That is the Mie lobe.

**How far you see.** Genshin targets 800 m for full scene rendering [C], with lower LODs beyond that. BotW draws terrain to the edge of the map, about 10 km+, with objects on size-based quadtree layers so big things persist longer [C, CEDEC 2024]. In both games the distant LOD is hidden by **fog that pushes far terrain to within 5-15 % of the horizon colour**. Silhouettes stay readable, but there is no texture or shading detail left to pop [O].

### 2.4 Fog recipe for us (replace `FOG` in `kit.js`, owned by the sky agent)

```glsl
uniform vec3 uFogAway, uFogSun;        // horizon colour away from / toward the sun
uniform float uFogDensity;            // distance extinction, 1/m
uniform float uHFogDensity, uHFogFalloff, uHFogBase; // height fog
uniform float uFogMax, uSunGlow, uFogDesat;
float fogF(vec3 wp){
  vec3 rd = wp - cameraPosition; float d = length(rd); rd /= max(d, 1e-3);
  float fd = 1.0 - exp(-d * uFogDensity);
  float ry = abs(rd.y) < 1e-3 ? 1e-3 : rd.y, b = uHFogFalloff;
  float fh = uHFogDensity * exp(-b * (cameraPosition.y - uHFogBase)) * (1.0 - exp(-d * ry * b)) / (ry * b); // iq analytic height fog
  return clamp(1.0 - (1.0 - fd) * exp(-fh), 0.0, uFogMax);
}
vec3 applyFog(vec3 c, vec3 wp){
  float f = fogF(wp);
  vec3 rd = normalize(wp - cameraPosition);
  float mu = max(dot(rd, uLightDir), 0.0);
  vec3 fc = mix(uFogAway, uFogSun, pow(mu, 8.0) * uSunGlow);        // sun-side warmth (Mie-like)
  float g = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(c, vec3(g), f * uFogDesat);                                // aerial desaturation
  return mix(c, fc, f);
}
```

Starting values for Stanford, in metres. Campus ground is about 20-60 m above the height-grid origin; the foothills rise 100-200 m above it.

| Param | Clear noon | Golden hour | Morning marine layer / dawn | Night |
|---|---|---|---|---|
| `uFogDensity` | 0.00055 (50 % at 1.26 km) | 0.0008 (50 % at 870 m) | 0.0014 (50 % at 500 m) | 0.0006 |
| `uHFogDensity` / `uHFogFalloff` | 0.0004 / 1/35 | 0.0006 / 1/30 | 0.0025 / 1/20 (valley banks) | 0.0005 / 1/30 |
| `uHFogBase` | Campus floor (Lagunita bed / Quad level) | same | same | same |
| `uFogMax` | 0.9 | 0.92 | 0.95 | 0.85 |
| `uSunGlow` | 0.6 | 1.0 | 0.8 | 0.15 (moon) |
| `uFogDesat` | 0.25 | 0.15 | 0.3 | 0.35 |

- These values give about 15 % haze at 300 m and about 45 % at 1 km on a clear noon, between Genshin and BotW. The Dish and the foothills at 2-4 km sit about 65-85 % into the haze but keep their gold-and-oak silhouette, which is what `streetscape-notes.md` asks for.
- **Fog and sky must share colours.** Feed `uFogAway` from the sky's horizon colour on the side away from the sun and `uFogSun` from the side toward it, so far terrain dissolves into the sky behind it. Genshin does this by rendering a 128² sky-colour texture each frame [S]. A cheap equivalent is to evaluate the sky function for `rd` with `rd.y` clamped to 0.02.
- **Cost:** about 20 ALU per fragment more than now, one `exp` pair and one `pow`. That is < 0.05 ms at our resolution. It touches every material that includes `FOG`, but it is one shared chunk.

---

## 3. Sky, sun, clouds and time-of-day palettes

### 3.1 How they build the sky

- **BotW [C]:** an analytic Rayleigh + Mie sky (§2.1), a sun with `SunScale 1800` and a moon with `MoonScale 2400` (billboards at about 23 km), and **three 2D cloud layers at 6.5-8 km**. Each layer is noise thresholded by `AlphaThreshold 0.65-0.88` and coloured with base, highlight, shadow and backlight colours. Rain and storms switch palettes.
- **Genshin [C]:** clouds move and change size and colour by weather and time of day. **Artists draw cloud silhouettes and keyframe their growth**. A tool interpolates the keyframes and **converts them into gradient maps**. Lighting uses **two maps per cloud: a base lighting map and a rim highlight map**, which keeps clouds right across the 24-hour cycle. The night sky (Milky Way, stars) is built from several noise textures plus a twinkle LUT [S, frame capture].
- **What the clouds look like [O]:** Genshin's clouds are **puffy cumulus with flat bottoms, a bright warm-white lit rim, and slightly blue-grey shaded faces only about 8 % darker than the lit side** (lit `#c9d9ec`, shade `#b9d0e9`). They are soft-edged and placed low near the horizon like painted flats. BotW's clouds are wispier and more cirrus-like, with strong backlit gold rims at golden hour.

### 3.2 Keyframe colours sampled from frames [O]

Columns: zenith / horizon toward the sun / horizon away from the sun / sun / lit ground / cast shadow on ground / far-terrain fog.

**Genshin:**

| Time | Zenith | Horizon (sun side) | Horizon (away) | Sun / key | Lit grass | Shadow on grass | Far haze |
|---|---|---|---|---|---|---|---|
| Sunrise (Sunrise.png) | `#338fd0` | `#fef8d3` | `#dbd9ca` | Disc `#fffffb` with a huge soft halo | `#97c563` | `#406c45` | Cloud sea `#d3d3c4` |
| Noon (Mondstadt, Windrise, Dawn Winery) | `#2a70b1`-`#3b8cc7` | `#7bc3f0` | `#79beef` | White-warm | `#84b668`-`#8bc068` | `#396734` | `#6da5bc`-`#78b8e0` |
| Dusk (Dusk.png login) | `#9d778d` (mauve) | `#fcddc1` | `#9a7989` | Peach | Stone lit `#a48371` | Stone shade `#706168` | Low fog `#d5b8a7` |
| Night (Mondstadt market) | (blue-indigo) | — | — | Moonlight, cool | Paving lit `#5683ae`, grass `#1a4b3d` | Paving `#2b2d42`, roofs `#2d3b52` | `#2c5d81` |

**BotW:**

| Time | Zenith | Horizon (sun side) | Horizon (away) | Sun / key | Lit grass | Shadow on grass | Far haze |
|---|---|---|---|---|---|---|---|
| Morning (Lake Kolomo) | `#96c4ca` | — | `#bbdac6` | Pale | Mid grass `#97b595` | — | Far rocks `#b7cfc0` |
| Noon (Hyrule Field, Kakariko) | `#b5d9dd` (sun side) | `#fffffb` glare | `#d2fff8` | `BgDif` `#ffeccb` x2 [C] | `#aadb73` / `#8bb750` | `#445d44` | `#d8f4e5` |
| Golden hour (Forest of Spirits sunset) | `#feebad` | `#fce6ad` | — | Gold | `#a4b22a` | `#7c7e26` (warm olive) | Mesa `#b7a175` |
| Late afternoon overcast (Lake Hylia) | `#889e8a` | `#c3c699` | — | Diffuse | Water `#5b7156` | — | Hills `#7e8c71` |
| Night (Guardian screenshot, Zora's Domain) | `#1a252b`-`#27554c` (teal) | — | — | Moon `#e0f0f0` | — | — | Rocks `#151e22`; lit stone `#204965` |

The same view of the Forest of Spirits by day and at sunset is the clearest time-of-day pair:

| Point | Day | Sunset |
|---|---|---|
| Sky | `#92c2ca` | `#feebad` |
| Grass, lit | `#39731e`-`#56884b` | `#a4b22a` |
| Grass, shadow | `#39732a` | `#7c7e26` |
| Cliff, shade | `#3d5957` | `#5b5d44` |

At golden hour BotW **lifts and warms the shadows** (the shadow/lit ratio goes from about 0.45 to about 0.75) because the fog and ambient turn gold. Genshin keeps shadows cooler and more violet at dusk.

### 3.3 Recommended Triton keyframes (Stanford, California light)

Use these as a starting point for the sky/TOD agent. `shadeMul` is the multiplier for **cast shadow on upward-facing ground** (§4.4). `fill` is the hemispheric sky-fill colour and `bounce` is the ground-bounce colour. Blend between keyframes as now.

| Key | skyTop | skyMid | horizon (away) | horizon (sun) | sun (key) | fill (sky) | bounce (ground) | shadeMul | fog away / sun |
|---|---|---|---|---|---|---|---|---|---|
| dawn | `#4f86c8` | `#9cbfe0` | `#d9d6d0` | `#fde8c8` | `#ffe2b8` | `#8aa0c8` | `#b8a890` | (0.50, 0.53, 0.66) | `#cfd6dc` / `#f6e2c6` |
| noon | `#3b86cc` | `#7ab9e6` | `#cfe6f2` | `#eef6f4` | `#fff4e2` | `#6c80a0` (≈0.42/0.50/0.62) | `#b0a080` | (0.42, 0.50, 0.60) | `#c4dcea` / `#e8f0ec` |
| golden | `#6f9cc8` | `#d8c8b0` | `#e8d0b0` | `#ffe6a8` | `#ffcf8a` | `#8c8aa8` | `#c8a070` | (0.55, 0.52, 0.64) | `#d8c8b8` / `#ffe0a8` |
| dusk | `#4a4e8c` | `#9a7c9c` | `#c8a8b4` | `#fcd2b0` | `#ffb48a` | `#6a6490` | `#9a7c70` | (0.48, 0.44, 0.62) | `#a898ac` / `#f0c0a8` |
| night | `#16264e` | `#24406e` | `#3a5a80` | `#4a6a8c` | `#a8c0e8` (moon) | `#3a4f78` | `#2a3040` | (0.55, 0.62, 0.85) of the moonlit value | `#2c4a6a` / `#3a5a7a` |

- **Night is a cool, readable blue, not black.** Genshin's night sits around `#2c3b55`-`#5683ae` for lit ground [O]. Warm windows and lamps (`#ffb060`-`#ffd27a`, values > 1 so they bloom) are the contrast. Our current `night.skyTop #05082e` is about 3 stops too dark.
- **California noon is less cyan than BotW and less saturated than Genshin's Mondstadt.** Over gold hills, a slightly warm horizon (`#cfe6f2` going toward `#efe0c9` near the ground) reads right. Our current noon `horizon #efe0c9` is fine **as the bottom 2-3° band** but too cream as the main horizon colour.
- **The sun disc and halo are part of the palette.** Disc: `smoothstep(0.99955, 0.9998, mu)`, about 1.2° across, colour `sun x 6` (HDR, so it blooms). Halo: Henyey-Greenstein with g = 0.76 times 0.12 x `sun`, plus a wide `pow(mu, 4) x 0.25` glow at the horizon.

### 3.4 Sky shader sketch (replace `skyDome` fragment, owned by the sky agent)

```glsl
vec3 sky(vec3 rd){
  float h = max(rd.y, 0.0), mu = dot(rd, uLightDir);
  vec3 hz = mix(uHorizonAway, uHorizonSun, pow(mu * 0.5 + 0.5, 6.0));             // horizon colour by sun direction
  vec3 c = mix(hz, uSkyMid, smoothstep(0.0, 0.25, h));
  c = mix(c, uSkyTop, smoothstep(0.15, 0.7, h));
  c = mix(c, uHorizonBand, exp(-h * 30.0) * 0.5);                                 // thin bright band at 0-2 deg
  float g = 0.76, hg = (1.0 - g*g) / pow(1.0 + g*g - 2.0*g*mu, 1.5) * 0.0796;    // HG phase / (4 pi)
  c += uSunCol * (hg * 0.12 + pow(max(mu, 0.0), 4.0) * 0.25 * exp(-h * 4.0));
  c += uSunCol * 6.0 * smoothstep(0.99955, 0.9998, mu);                           // disc (HDR)
  // clouds: a flat layer (project rd onto a plane); 2 octaves fbm, thresholded like BotW's AlphaThreshold
  if (rd.y > 0.01) {
    vec2 uv = rd.xz / rd.y * 0.4 + uWind * uTime * 0.002;
    float n = fbm(uv), a = smoothstep(0.55, 0.75, n) * smoothstep(0.01, 0.12, rd.y);
    float lit = smoothstep(0.55, 0.9, n + 0.25 * dot(normalize(vec3(uv, 1.0)), uLightDir)); // fake top-light
    vec3 cc = mix(uCloudShade, uCloudLit, lit) + uCloudBack * pow(max(mu, 0.0), 6.0) * (1.0 - a); // backlit rim
    c = mix(c, cc, a);
  }
  return c;
}
```

Cloud colours to start from: lit `#f4f8ff`, shade `#c4d2e6` (noon) or `#d4a3b9` (dusk), backlight = sun colour. For Genshin-style puffy cumulus, add **3-6 painted cumulus sprites on a ring at 2-6° elevation**, with flat bottoms and lit rims, each drawn on a 512² canvas. That matches the "artist-drawn silhouettes" approach [C]. Cost: the sky covers a lot of pixels, but the fbm is only 2 octaves, so < 0.1 ms.

---

## 4. Lighting model

### 4.1 Genshin

- **Environment shading is "PBR-based stylized rendering"** in a deferred pipeline [C, console talk]: G-buffer, clustered lights, SH ambient probes, Poisson soft shadows, HBAO plus AO volumes, SSR. **Characters are rendered separately (forward)** with the toon ramp, so artists can control the NPR look [C, GDC 2021].
- **Characters [S, community shaders]:**
  - A lightmap texture with R = specular/metal mask, **G = hand-painted shadow threshold**, B = specular threshold and A = material ID.
  - A ramp texture with day and night rows.
  - A face shadow from an SDF/gradient map.
  - Inverted-hull outlines (pass 2 with a normal offset [S]).
  - A screen-space depth rim.

  This is not what we need for buildings. It is relevant only to the player figure.
- **Trees [C, GDC 2021]:** "specular adjustment makes leaf shadows more anime-like", **"a minimum light intensity for tree shadows keeps trees from becoming too dark"**, and leaf orientation is fixed with a dot-product adjustment. In other words: clamp tree shade to a floor and keep it in the canopy's own hue.
- **What scene shading looks like [O]:**
  - Lit faces are flat with only a slight N·L gradient.
  - The terminator on buildings and rock is soft over about 10-20° of normal angle, not razor-sharp.
  - Form shade is about 0.78x with a cool lift.
  - Cast shadows are darker (about 0.45x) and clearly blue on light paving.
  - There is **no outline** on environment geometry.
  - Contact darkening is strong under trees and at wall bases (HBAO plus AO volumes [C]).
- **Cloud shadows [S]:** every non-effect material samples a **scrolling world-XZ noise** to darken the ground. It is not tied to the actual clouds.

### 4.2 BotW

- **Deferred, with a material-ID pass that applies cel shading to actors and characters. The terrain is not cel-shaded** [S, Jasper]. Lighting is computed at runtime; nothing is baked [S].
- **Actors (Link, NPCs) [S, community recreations]:**
  - **Two light bands** with a soft but short transition.
  - A **rim light on the lit side only**, `(1 - N·V) x N·L`.
  - A small specular highlight.
  - Shadow colour taken from ambient.

  Roystan's BotW-referenced toon shader uses `smoothstep(0, 0.01, N·L)`, ambient (0.4, 0.4, 0.4), specular glossiness 32 thresholded at 0.005-0.01, and rim amount 0.716 with threshold 0.1 [S]. The Unite 2019 recreation adds a "side shine" specular and a backlight rim [S].
- **Environment [O]:** terrain and buildings get **soft Lambert-like shading with heavy, coloured ambient**. That is why BotW looks painterly rather than cel-shaded. The sun side of rock gets a warm key, the shade side gets sky-blue fill, and the ground in shadow keeps its hue (0.40 / 0.42 / 0.59). At golden hour the whole frame, shadows included, is pulled toward gold by fog and ambient.
- **GI [S]:** a single probe around Link gathers nearby colours for bounce (convincing in tight colourful places, weak in open fields). **Reflections [S]:** SSR only in shrines; outdoors, a reflection capture rendered over several frames. The ground "area light" from glowing objects is SSR picking up only bright pixels.
- **Specular [O]:** almost none on terrain and stone. Wet surfaces in rain get a broad sheen. Metal and water get fresnel sky reflections.

### 4.3 What both share (the target for Triton)

1. **Flat lit faces**, with at most 10-15 % N·L gradient.
2. **A soft but short terminator**: `smoothstep(-0.05, 0.12, N·L)`.
3. **Shade multiplies the albedo** by a cool fill. It never lerps toward a fixed colour.
4. **Cast shadow is darker than form shade** (0.45x versus 0.78x on stone).
5. **Ambient is hemispheric:** blue from above, warm bounce from below. That is why the undersides of eaves and arcade ceilings are warm in both games.
6. **Contact darkening** at wall bases, under trees and in arcades.
7. **Rim/backlight** only on foliage and characters, not on buildings.
8. **No outlines on the world.**

### 4.4 Lighting recipe for us (replace `LIGHT` in stanford.js and the shade block in `STYLE_FS`)

```glsl
uniform vec3 uSunTint, uFill, uBounce;   // per keyframe (section 3.3)
uniform float uFormLift;                // 0.45: how far form shade is lifted from cast shade toward albedo
vec3 light(vec3 albedo, vec3 n, float open){
  float ndl = dot(n, uLightDir);
  float sh = shadowAt(vWorld + n * 0.12) * (1.0 - open);          // cast shadow 0..1
  float face = smoothstep(-0.05, 0.12, ndl);                      // form terminator
  vec3 amb = mix(uBounce, uFill, n.y * 0.5 + 0.5);                // hemispheric ambient (multiplier)
  vec3 castShade = albedo * amb;                                  // facing the sun but occluded
  vec3 formShade = albedo * mix(amb, vec3(1.0), uFormLift);       // turned away from the sun
  vec3 shade = mix(castShade, formShade, 1.0 - face);
  float l = dot(shade, vec3(0.299, 0.587, 0.114));
  shade = mix(vec3(l), shade, 1.12);                              // +12% saturation in shade
  vec3 lit = albedo * uSunTint * (0.88 + 0.12 * max(ndl, 0.0));   // near-flat lit face
  return mix(shade, lit, face * sh);
}
```

- **Form versus cast shade:** a face turned away from the sun gets `formShade`, lifted 45 % from the ambient toward the albedo. A face that points at the sun but sits in a cast shadow gets the darker `castShade`. On stone that gives about 0.75-0.78x versus about 0.45-0.57x, matching the Genshin samples (§1.3). The shadow map already returns 0 on back faces, so you don't need to special-case them.
- **Starting values (noon):**
  - `uFill = (0.44, 0.52, 0.64)` × 1.0, `uBounce = (0.70, 0.62, 0.50)`.
  - Vertical walls in cast shadow get about (0.57, 0.57, 0.57), neutral, because the warm bounce cancels the cool fill. Walls turned away from the sun get about 0.76x. Sandstone `#d3b68a` facing away from the sun becomes about `#a08a69`, so buff arcades in shade stay buff, never lavender.
  - Ground in cast shadow gets about (0.44, 0.52, 0.64). Sandstone paving `#d3b68a` in cast shadow becomes about `#5d5f58`, and lawn `#86bb5e` becomes `#3b613c`, matching the Genshin and BotW grass shadows. Arcade ceilings, facing down, pick up the warm bounce: `#d3b68a` x (0.7, 0.62, 0.5) = `#94714f`.
  - Add `uFormLift` (0.45) next to `uFill` and `uBounce` in `U`. Drop `uShade` and `uShadeColor` once every material uses `light()`, or keep `uShadeColor` as the source that `uFill` is derived from.
- **Trees:** use the same function, but floor the shade at 0.55x (Genshin's minimum tree light [C]). Add backlight `pow(max(dot(-V, L), 0), 4) * 0.35 * sunTint * (1 - face)` and a sky rim `pow(1 - N·V, 3) * 0.15 * uFill` on canopy cards.
- **Contact AO (cheap, no SSAO):**
  - For walls, `ao = mix(0.72, 1.0, smoothstep(0.0, 1.2, heightAboveGround))`.
  - For arcade interiors, a constant 0.85 on faces whose normal points down or that sit inside the arcade depth.
  - For ground, the existing `uShadows` blob list, or a darkened ring under each tree baked into the ground canvas: radius 0.6 x crown, 0.8x at the centre.
  - All three multiply into `shade` and `lit` alike.
- **Cloud shadows:** `sh *= mix(1.0, 0.7, smoothstep(0.55, 0.7, vnoise(vWorld.xz / 180.0 + uWind * uTime * 0.004)))`. Cost: one noise lookup. Leave it off at night and dawn.
- **Terminator width:** our current `smoothstep(-0.02, 0.06)` is near-binary. Widen it to `(-0.05, 0.12)` so round things (palms, tree blobs, domes) show form, while flat walls stay two-tone.

---

## 5. Buildings and props

### 5.1 What the references do [O unless tagged]

- **Edge highlights and bevels (Genshin):**
  - Stone buildings (Favonius Cathedral, Mondstadt walls, Liyue terraces) have **bevelled or chamfered edges that catch a 1-3 px light line** on top and sun-facing edges.
  - Corners are rounded in the mesh, with weighted normals, so the light line is geometric, not painted. Stone blocks are outlined by slightly darker mortar.
  - **Tops of walls and ledges are lighter** (+8-15 %) than faces: sky-lit top surfaces.
- **Edge wear (BotW):** edges are **painted lighter** in the texture: worn plaster and chipped stone. Wall bases are darker and greener (moss and dirt), 0.3-1.0 m high. Hateno's plaster walls are cream with a soft vertical gradient.
- **Roofs:**
  - Genshin Mondstadt: coral tile `#d98f78` lit, with **tile courses as clear horizontal stripes** about every 0.3 m and a darker shadow line under each course. The eave edge is a darker band, and cast shadow under the eave is strong.
  - Liyue: dark teal-green glazed tile with bright ridges.
  - BotW Hateno: terracotta, muted and hazy, with visible course stripes. Kakariko: thatch-like with painted strokes.
- **Stone and wood simplification:**
  - Genshin stone: a 2-3 value pattern (block, mortar, occasional darker block) at block scale 0.4-1.0 m.
  - Wood: a flat colour with a few grain strokes and darker plank gaps.
  - No micro-normal detail; specular only on metal and glass.
- **Texel density:** neither studio has published texel density. From screenshots [O], Genshin props resolve detail down to about 1-2 cm near the camera (roughly 512 px/m). BotW is softer (Switch/Wii U, low texture filtering per Digital Foundry [S]), about 128-256 px/m. For us the useful number is **pattern frequency, not texels**, because our patterns are procedural:

| Pattern | Real Stanford size | Draw at |
|---|---|---|
| Clay barrel-tile courses (Mission tile) | About 0.28-0.3 m exposure per course, 0.2-0.25 m barrel pitch | Course stripe every 0.3 m with a 25 % dark band. Barrel ridges at 0.22 m pitch, shaded with a smooth sine, not a texture. |
| Sandstone ashlar | Courses about 0.45-0.6 m, blocks 0.8-1.5 m | Mortar line 2-3 cm, 0.85x value. Every 5th-9th block ±6 % value. |
| Rusticated arcade piers / voussoirs | Rough-faced blocks | Per-block ±10 % value plus a light top edge |
| Wall base / plinth | 0.6-1.2 m | 0.8x value band with a light top edge |

### 5.2 Recipe for our facade shader (stanford.js `FACADE_VS/FS`, owned by the main session)

1. **Light edge line on convex edges:** in the facade UV (`vWall` already carries the along-wall and vertical coordinates), add `+12 % value` within 4 cm of a wall's end (corners) and of the top. Faces lit by the sun get the full amount, shaded faces 40 %. This reads as Genshin's bevel line without geometry.
2. **Sky-lit top surfaces:** for any normal with `n.y > 0.7` (cornices, sills, parapet tops), add `+10 %` and a slight sky tint (`mix(col, col*uFill*1.6, 0.15)`).
3. **Vertical gradient:** walls 6 % lighter at the top than at the base (BotW plaster, Genshin stone). Multiply by `0.94 + 0.06 * smoothstep(0.0, wallH, v)`.
4. **Base grime band:** 0.88x over the bottom 0.6 m, feathered over 0.3 m, slightly greener on north faces.
5. **Roof tile courses:** a stripe every 0.3 m measured down-slope. The bottom 25 % of each course is 0.82x (the shadow under the overlapping tile), and the top 10 % is 1.06x (the lit lip). Barrel ridges come from `0.92 + 0.08 * sin(2π x / 0.22)` across the slope. A darker 0.4 m eave band. Our `#b4573a` lit, and in shade use the §4.4 multiply. Don't paint in a darker red.
6. **Cast shadow under eaves and in arcades:** keep these from the shadow map; they are the single strongest "Genshin" cue on our buildings. Arcade ceilings take the warm bounce (§4.4).

Cost: a few ALU in one shared material. < 0.1 ms.

---

## 6. Trees: canopy colour (geometry is in `foliage-research.md`)

### 6.1 What the canopies look like [O]

- **Genshin (Windrise, Mondstadt woods):**
  - Canopies are built from **many small scalloped clumps**, each with a crisp, cauliflower-like silhouette.
  - The leaf cards carry a stylized leaf-cluster texture: rounded leaf tips, about 6-12 leaves per card, flat colour with darker interior gaps. They are not photographic leaves. From mid-distance they read as soft "brush dabs".
  - **The colour ramp goes from top-lit clumps (pale yellow-green, `#c8e8a0`-`#d8f0a0`) through mid green to a cool teal underside** (`#2a6460`-`#3d7d7c`; Windrise at about 300 m, blued by haze). Near broadleaf trees: lit about `#57a671`, shaded `#246249`. Conifers: teal-blue `#1e4d54`-`#36776f`, deliberately a different hue from the yellow-green grass.
- **BotW (Forest of Spirits):**
  - The leaf cards show **actual leaf shapes**: clusters of 5-15 pointed leaves with lit upper surfaces.
  - The canopy top is yellow-green (`#bca655` at golden hour), the underside a dark desaturated blue-green.
  - Trunks are painted with mossy green streaks, and low mist sprites drift between trunks.
  - At distance, forests become **light, hazy, uniform blobs** (Great Plateau).

### 6.2 Ramp recipe

Per leaf-card fragment: `t = clamp(dot(nCluster, L) * 0.5 + 0.5, 0, 1)` (half-Lambert on the cluster sphere normal, per `foliage-research.md`), then a 3-stop ramp:

| Stop | t | Genshin-style oak | BotW-style oak | Coast live oak (Stanford: darker, olive) |
|---|---|---|---|---|
| Underside / core | 0.0-0.35 | `#2a6058` | `#34502e` | `#2f4a2c` |
| Mid | 0.5 | `#4f9a5a` | `#5e8a3a` | `#55703a` |
| Lit top | 0.85-1.0 | `#c6e49a` | `#a8c060` | `#9fb46a` |

- Multiply by the per-instance hue jitter we already have (`uTintVar`).
- **Floor the shade** at the underside stop. Never go below it, even in a cast shadow (Genshin's "minimum light intensity" [C]). Apply the cast shadow as `mix(ramp, rampUnderside, 0.6 * (1 - sh))` rather than a multiply, so canopies under building shadows stay green.
- **Backlight:** see §4.4. **Sky rim:** `pow(1 - N·V, 3) * 0.15 * uFill`.
- **Do the ramp in vertex colour, not a texture.** We already have cluster normals per card, so computing `t` in the vertex shader and passing a colour is cheapest. The per-fragment leaf texture adds only the dark gaps (alpha-cut plus a 0.85x interior-gap darkening).

---

## 7. Post-processing

| | Genshin | BotW | Triton now | Recommend |
|---|---|---|---|---|
| Tonemap | HDR pipeline. The SDR path was ACES-like; a final tone curve with SDR-style hue shift is baked into a grading **LUT** [C] | HDR with `Exposure` and bloom clamp 2.0 [C] | `NoToneMapping`, colours authored in display space | Keep display-space albedos. Render the sun disc, lamps and windows above 1.0. Apply a **highlight-only shoulder**: `c = c <= 0.8 ? c : 0.8 + (1 - 0.8) * (1 - exp(-(c - 0.8) / 0.2))` per channel, so palette colours below 0.8 stay exact. |
| Bloom | Wide, soft bloom on sun, sky near the sun, bright clouds and elemental effects [O]. On/off setting [C] | **Threshold 1.0, intensity 0.125, clamp 2.0, 1/8 + 1/16 res layers** [C]. Indoors 0.95 / 0.26 | UnrealBloom 0.05 (5-mip chain) plus diffusion 0.2 at 1/8 | Drop UnrealBloom. Make DiffusionPass a **thresholded** bloom: prefilter `max(c - 0.9, 0) * 1.5` clamped to 2, blur at 1/8 and 1/16, add 0.12-0.15. Keep a separate very weak unthresholded "haze glow" (0.05-0.08) if the Pro-Mist feel is wanted. |
| Colour grade | LUT with hue shift [C]. Saturated but clean; shadows cool; whites slightly warm [O] | Per-palette `FeatureColor` multipliers. Strong time-of-day casts (gold, olive, mint) [C/O] | None | A tiny 3-way grade in the post pass: lift shadows +0.02 blue, gain whites +0.02 red, +5 % saturation in the mids. Keyed per time of day. |
| Outline | Characters only (inverted hull) [S]; no environment outlines [O] | None on environment; rim light on actors [O/S] | None | Keep it that way. A thin outline is acceptable only on the player figure. |
| DOF | Cutscenes and photo mode [O]; no setting [C] | Far DOF at 3 km, f/22, blur 0.7 (very subtle); f/2.5 on lock-on [C] | None | Skip. Optionally a cheap far blur in the Poster rig only. |
| Film grain | None [O, no setting] | None [O] | 0 | Keep at 0. |
| Posterize | None [O] | None [O] | 9 levels | **Remove (0) or raise to ≥ 32.** It bands the sky and the fog gradient, the two places both games are smoothest. |
| Vignette | None in gameplay [O] | Very subtle at most [O] | 0.35 | Reduce to 0.1-0.15. |
| AA | FSR2 / SMAA; TAA earlier [C] | FXAA-like post AA, dynamic resolution [S] | MSAA (antialias: true) | Fine. |
| Lens flare / glare | Strong sun bloom halo [O] | Lens flare ghosts when facing the sun (Hyrule Field, Lurelin frames) [O] | None | Optional: 3 ghost discs along the sun-to-centre line. Low priority. |

---

## 8. Water: Lake Lagunita and fountains

### 8.1 References

- **Genshin [C/S/O]:**
  - SSR (1.4 ms on PS4 Pro) [C], plus a 128² sky-colour texture for reflections [S].
  - Refraction and **caustics** through a grab pass, and **soft depth-faded edges** where water meets ground or effects [S].
  - Colours [O]:
    - Shallow over sand: turquoise `#71c7be` / `#4fc0c0`.
    - Deep: saturated blue `#3d8bc0` / `#2f9bc4` (Mondstadt lake, Liyue harbour).
    - Shorelines: a pale sand fringe 1-3 m wide, then shallow turquoise 5-20 m wide, then deep blue. That gives three clean bands from above.
    - Small sparkle highlights. Waves are a gentle normal pattern, not displacement.
- **BotW [S/O]:** water colour comes mostly from **reflected sky and fog** plus a depth tint. Reflections come from a capture updated over several frames outdoors; SSR is used in shrines. Colours [O]:
  - Lurelin sea: `#609e88` mid, `#2d594f` near, with bright ripple streaks toward the sun.
  - Lake Kolomo morning: `#87ad9a`-`#96b19c`, pale and hazy.
  - Lake Hylia late day: olive `#5b7156`-`#748458`.
  - Dense small wave normals; fresnel takes the far water almost entirely to sky colour.

### 8.2 Stanford specifics

- **Lake Lagunita is seasonal and usually dry.** It fills only in wet winters. The main session has made it a dry basin (log 01:40). If a wet-season variant is wanted, use the cheap water below. **Do not bring back the `Reflector`**: it re-renders the scene at half resolution, likely the most expensive single pass we had.
- **The Claw (White Plaza)** is a 13.5 m round pool with 65 jets, dark bronze talons and a shallow basin. Its colour is set by the basin floor (light concrete), so it should read as **pale aqua `#9fd6d6` with the floor visible**, plus a ring of white jet spray. The red-dyed version in Big Game week is a fun palette swap.

### 8.3 Cheap stylized water recipe (no extra scene pass)

```glsl
// inputs: depth below surface d (from a baked basin-depth texture or analytic bowl), view dir V, normal N
vec3 n = normalize(vec3(0, 1, 0) + vec3(noiseGrad(xz * 0.8 + t * 0.05) + noiseGrad(xz * 2.3 - t * 0.08) * 0.5, 0).xzy * 0.08);
float f = 0.02 + 0.98 * pow(1.0 - max(dot(n, V), 0.0), 5.0);           // Schlick fresnel
vec3 body = mix(uShallow, uDeep, 1.0 - exp(-d / 1.2));                  // depth colour, e-fold 1.2 m
vec3 refl = sky(reflect(-V, n));                                         // same sky function as the dome
vec3 col = mix(body, refl, clamp(f * 0.9, 0.0, 0.85));
float foam = 1.0 - smoothstep(0.0, 0.25, d);                             // shore band, 25 cm depth
foam *= step(0.45, noise(xz * 3.0 + t * 0.1));                           // broken, Genshin/Wind Waker style
col = mix(col, vec3(0.95, 0.98, 1.0), foam * 0.8);
float spark = pow(max(dot(reflect(-uLightDir, n), V), 0.0), 400.0);
col += uSunTint * step(0.5, spark) * 1.5;                                // thresholded sparkles, HDR so they bloom
col = applyFog(col, vWorld);
```

| Param | Genshin-like | BotW-like | Stanford (Lagunita wet / Claw) |
|---|---|---|---|
| `uShallow` | `#6fc7c0` | `#87ad9a` | `#7cc0b8` / `#a6dcd8` |
| `uDeep` | `#2f8cbf` | `#3d6a5a` | `#3e7f98` / n/a (shallow pool) |
| Fresnel cap | 0.6 | 0.85 | 0.75 |
| Foam band | 0.25 m depth, white | Thinner, often absent | 0.15 m / jets ring |

The depth for Lagunita can come from the carved height grid (`lakeLevel - heightAt(x, z)`) baked into a small R8 texture once. For the Claw, depth is a constant 0.35 m with `d → 0` over the last 0.3 m at the rim. Cost: < 0.1 ms, and it replaces the Reflector's extra scene render.

---

## 9. Prioritised implementation list (12 items)

The frame was about 9-10 ms at the spawn view before this work. The ms values below are estimates at High (1276 x 1598 CSS px at dpr 2) on an M-series GPU. "Owner" follows AGENTS.md: items marked sky are in the sky/TOD agent's regions, items marked main are in stanford.js regions the main session controls.

| # | Item | What to change | Effort | Payoff | ms |
|---|---|---|---|---|---|
| 1 | **Hue-preserving shade** (§4.4) | Replace `mix(col, uShadeColor, s)` in `LIGHT` (stanford.js), `STYLE_FS` (kit.js) and the facade/ground shaders with the multiplicative hemispheric fill/bounce model. Widen the terminator to `(-0.05, 0.12)`. Add `uFill`, `uBounce` and `uFormLift` uniforms to `U`. | S: 1-2 h, one shared chunk plus 3 call sites. Owner: main + sky (U) | **Very high.** Fixes lavender walls and grey-blue grass shadows across the whole frame. It is the single biggest difference from both games. | ~0 |
| 2 | **Aerial perspective fog** (§2.4) | New `FOG` chunk: exponential distance fog, analytic height fog, sun/away colours, desaturation, `uFogMax`. Re-tune per keyframe. Drop `fogNear 200` / `fogPow 1.5`. | S: 1-2 h. Owner: sky | **Very high.** Gives depth and scale (the Quad at 150 m, Hoover at 600 m, the foothills at 3 km) and hides far LOD. | +0.03-0.05 |
| 3 | **Re-keyed TOD palettes** (§3.3) | Add noon and golden keys. Add `sun`, `fill`, `bounce`, `fogAway`, `fogSun` and cloud colours per key. Brighten night to readable blue. | S: 1 h (data). Owner: sky | High. The right colours make #1 and #2 read correctly at every hour. | 0 |
| 4 | **Sky dome: sun disc, Mie halo, sun-side horizon, clouds** (§3.4) | New sky fragment with an HG halo (g 0.76), HDR disc, sun-azimuth horizon colour, a thin horizon band, a 2-octave cloud layer with lit/shade/backlight colours, plus 3-6 painted cumulus sprites. | M: half a day. Owner: sky | High. The sky is about 30-50 % of most frames. | +0.05-0.1 |
| 5 | **Ground variation at three scales** (§1.5) | Macro tint (120 m and 45 m), meso blotches (12 m), 256² stroke texture at 1.6 m / 6 m crossfaded by distance, with the grass mask bleeding over paths. | M: half a day. Owner: main (`groundMat`) | High. Removes the flat green carpet and gives Genshin's "painted ground" read at walking distance. | +0.1-0.2 |
| 6 | **Thresholded bloom, tonemap shoulder, no posterize** (§7) | Replace UnrealBloom with the diffusion pass in threshold mode (0.9, 1/8 + 1/16, intensity 0.12-0.15). Render the sun, lamps, windows and water sparkle > 1. Add the highlight shoulder and a mini 3-way grade. Set `poster: 0` and `vignette: 0.12`. | S-M: 2-3 h. Owner: main (cfg) + kit post | Medium-high. Smooth gradients and glowing highlights; removes banding. | **−0.2 to −0.5** (UnrealBloom's full mip chain removed) |
| 7 | **Canopy ramp, shade floor, backlight** (§6.2, §4.4) | 3-stop vertex-colour ramp on cluster normals. Shade floor at the underside stop. Backlight and sky rim on leaf cards. Coast live oak colours. | S-M: 2-3 h. Owner: main (`nature.js` via request) | Medium-high. Trees are the second most common object, and they currently go grey-violet in shade. | +0.05 |
| 8 | **Contact AO fakes** (§4.4) | Wall-base gradient (0.72 → 1 over 1.2 m), arcade interior 0.85, tree-base darkening rings baked into the ground canvas. | S: 2 h. Owner: main | Medium. Grounds buildings and trees; the Quad arcades gain depth. | ~0.02 |
| 9 | **Facade edge light, top-lit ledges, vertical gradient, roof tile courses** (§5.2) | Corner/top edge +12 %, `n.y > 0.7` faces +10 % sky tint, 6 % vertical gradient, base grime band, 0.3 m tile courses with barrel ridges. | M: half a day. Owner: main (facade shader) | Medium. Reads as Genshin's bevelled stone and coral tile rows on the Quad and the red roofs. | +0.05-0.1 |
| 10 | **Soft path edges and path/verge colour** (§1.3, §1.5) | Double-stroke paths in the paint canvas (verge mix at full width), noise-warped mask lookup in the shader, path value about 1.15x the grass. | S: 1-2 h. Owner: main (`paintGroundInto`, `groundMat`) | Medium. DG paths and lawn edges stop looking like vector shapes. | ~0.01 |
| 11 | **Cloud shadows** (§4.4) | Scrolling world-XZ noise at about 180 m scale, 0.7x darkening, in the shared light function. Daytime only. | S: 1 h. Owner: main + sky | Medium. Large-scale motion and variation across lawns and hills, very "BotW field". | ~0.02 |
| 12 | **Cheap stylized water for the Claw (and a wet Lagunita option)** (§8.3) | Depth colour, sky-function fresnel reflection, broken shore foam, thresholded sparkles. No Reflector. | M: half a day. Owner: main | Low-medium (small area, but a landmark). | +0.02 at the Claw; saves a full scene pass if Lagunita is wet |

**Total added cost:** about +0.3-0.5 ms for items 1-5 and 7-12, offset by about −0.2-0.5 ms from item 6. That is roughly neutral, inside the 0.5 ms per-feature rule.

**Order of work:** 1 → 3 → 2 → 4 → 6 → 5 → 7 → 8 → 10 → 11 → 9 → 12. Items 1-3 should land together, because the new fill and fog colours come from the palette.

---

## 10. Open questions to check before tuning

1. **Linear or gamma in the datamined BotW colours?** I assumed linear. If gamma, `FogColor` is a dark olive `#364323`. That doesn't change the recipe, only the hex values.
2. **Genshin far-field shading:** is it baked (lightmap/vertex colour) or fully dynamic on console? The talk implies dynamic plus baked shadow SH; the unofficial analysis implies baked lightmaps. Either way, the far look is flat colour plus fog.
3. **Grain and posterize are art-direction choices** in AGENTS.md / `createApp`. The references use neither. Confirm with the main session before removing them.
4. **Spawn bench:** re-take `triton.bench` after items 1 + 2 + 6 land, when no other agent tab is rendering. Mine read 40.9 ms with other tabs active, so it isn't a valid baseline.

---

## Key reference frames (all sampled for the hex values above)

**Genshin Impact** (Genshin Impact Wiki, in-game captures)
- Mondstadt overview, clear noon, saturated sky, blue far haze, cliffs capped by grass, deep blue lake: https://static.wikia.nocookie.net/gensin-impact/images/b/b9/Mondstadt.png
- Galesong Hill, walking-distance ground, grass stroke texture, tan dirt path, warm-grey rock lit/shade, foreground DOF: https://static.wikia.nocookie.net/gensin-impact/images/4/4e/Galesong_Hill.png
- Starfell Valley, the city at about 1.5 km in haze, a height-fog band over the lake, cumulus with flat bottoms: https://static.wikia.nocookie.net/gensin-impact/images/5/5c/Starfell_Valley.png
- Brightcrown Mountains, faceted grey cliff shelves with grass tops, turquoise water: https://static.wikia.nocookie.net/gensin-impact/images/b/bc/Brightcrown_Mountains.png
- Windrise, open meadow with wandering dirt paths, the big tree at about 300 m showing canopy ramp and haze: https://genshin-impact.fandom.com/wiki/File:Windrise.png
- Mondstadt City (aerial), coral tile roofs with course stripes, slate-blue cast shadows on paving, shallow/deep water bands: https://genshin-impact.fandom.com/wiki/File:Mondstadt_City.png
- Mondstadt Market District at night, readable blue night, warm windows: https://genshin-impact.fandom.com/wiki/File:Mondstadt_Market_District_(Night).png
- Favonius Cathedral exterior, bevelled stone, copper-green spires, cumulus ring at the horizon: https://genshin-impact.fandom.com/wiki/File:Favonius_Cathedral_Exterior.png
- Dawn Winery, noon palette, red roofs, golden trees, cliffs and snow peak in haze: https://genshin-impact.fandom.com/wiki/File:Dawn_Winery.png
- Liyue Harbor and Inazuma City, water bands, heavy cyan island haze: https://genshin-impact.fandom.com/wiki/File:Liyue_Harbor.png, https://genshin-impact.fandom.com/wiki/File:Inazuma_City.png
- Sunrise (player capture), sun halo, cream sun-side horizon, cast shadow on grass: https://genshin-impact.fandom.com/wiki/File:Sunrise.png
- Dusk (login screen), mauve sky, peach-rimmed clouds, violet stone shade, warm low fog: https://genshin-impact.fandom.com/wiki/File:Dusk.png

**Zelda: Breath of the Wild**
- Nintendo store gallery: Hyrule Field on horseback (pale haze, mint far cliffs), Zelda in a backlit forest (strong aerial perspective at 20-40 m), Gerudo canyon (salmon strata in mint height fog), Guardian at night (teal night sky): https://www.nintendo.com/us/store/products/the-legend-of-zelda-breath-of-the-wild-switch/
- Forest of Spirits, the same view by day and at sunset (best TOD pair; canopy leaf-shape cards, mist sprites): https://zelda.fandom.com/wiki/File:BotW_Forest_of_Spirits_Daytime.png, https://zelda.fandom.com/wiki/File:BotW_Forest_of_Spirits_Sunset.png
- Hyrule Field reveal, painted rock with blue-grey and ochre facets, sun-side glare: https://zelda.fandom.com/wiki/File:BotW_Hyrule_Field.png
- Kakariko Village, noon grass lit/shadow pair, thatch roofs, cliffs: https://zelda.fandom.com/wiki/File:BotW_Kakariko_Village.png
- Hateno Village, plaster and terracotta houses in haze: https://zelda.fandom.com/wiki/File:BotW_Hateno_Village.png
- Great Plateau, the low fog bank at the plateau base (height fog): https://zelda.fandom.com/wiki/File:BotW_Great_Plateau.png
- Lake Hylia (olive late-day water), Lake Kolomo (pale morning water), Lurelin (turquoise sea, lens flare): https://zelda.fandom.com/wiki/File:BotW_Lake_Hylia.png, https://zelda.fandom.com/wiki/File:BotW_Lake_Kolomo.png, https://zelda.fandom.com/wiki/File:BotW_Lurelin_Village.png
- Zora's Domain at night, emissive accents in a dark teal night: https://zelda.fandom.com/wiki/File:BotW_Zora%27s_Domain_Night.png

**Triton**
- Spawn snap used for the gap measurements: `explorations/.snaps/research-look-spawn.png`

---

## Sources

**Genshin Impact**
- Haoyu Cai, "'Genshin Impact': Crafting an Anime-Style Open World", GDC 2021: https://www.gdcvault.com/play/1027539/-Genshin-Impact-Crafting-an (video: https://www.youtube.com/watch?v=-JFyAdI_rO8)
- Famitsu's report on that talk (terrain 8-layer blend and tint, rock near/mid/far, trees' minimum light, artist-keyframed clouds to gradient maps, base plus rim cloud lighting maps): https://www.famitsu.com/news/202107/23228135.html
- Zhenzhong Yi (miHoYo), "From Mobile to Console: Genshin Impact's rendering technology on Console", Unity Dojo 2021: https://docswell.com/s/UnityJapan/KWRPQ5-210617-unity-dojo20211mihoyozhenzhongyi
- Notes on that talk (8 cascades, Poisson penumbra mask, HBAO / AO volume / capsule AO, froxel fog, god-ray pass, SH probes, SSR 1.4 ms, LUT tone curve): https://nugglet.github.io/posts/2022/12/console_graphics_rendering_pipeline_genshin_impact
- parsers.vc frame capture (128² sky-colour texture for fog and water, G-buffer layout, outlines on characters): https://parsers.vc/news/250124-the-art-of-game-rendering--a-deep-dive-into
- Unofficial analysis (CSDN mirror of a 163.com article: lightmaps at 3 ranges, probes for grass, projector shadows, world-XZ cloud-shadow noise, particle cloud sea, distance + height fog with scattering): https://blog.csdn.net/wubaohu1314/article/details/120594832
- Zhihu, Genshin water capture (terrain uses 5 textures): https://zhuanlan.zhihu.com/p/686118391
- Genshin Impact Wiki, Settings (Volumetric Fog, Bloom, Reflections, GI, no DOF/grain): https://genshin-impact.fandom.com/wiki/Settings
- HoyoToon wiki, Genshin shader lightmap channels: https://github.com/Melioli/HoyoToon/wiki/Using-the-Genshin-Shader
- Digital Foundry PS5 coverage (draw distance, shadows; secondary): https://multiplayer.it/articoli/genshin-impact-ps5-analisi-digital-foundry-evidenzia-problemi-frame-rate.html
- Unity blog, Genshin on PS5 (LOD strategy): https://blog.unity.com/de/games/explore-the-immersive-world-of-genshin-impact-with-next-gen-performance-on-playstationr5

**Breath of the Wild / Tears of the Kingdom**
- ZeldaMods, `normal.bwinfo` (EnvPalette fog, YFog, Rayleigh/Mie sky, clouds, bloom, DOF, indoor palette): https://zeldamods.org/wiki/Normal.bwinfo
- ZeldaMods, MATE (two materials plus blend weight per terrain vertex; material list): https://zeldamods.org/wiki/MATE
- ZeldaMods, TSCB (terrain tiles and material table with u/v scale): https://zeldamods.org/wiki/TSCB
- ZeldaMods, Grass.extm: https://zeldamods.org/wiki/Grass.extm
- CEDEC 2017 session "レイヤーで描く『ゼルダの伝説 ブレス オブ ザ ワイルド』の世界" (Doda / Takizawa; near/mid/far plus time-and-space layers; materials not published): https://cedec.cesa.or.jp/2017/session/VA/s58eed7182c81b.html
- Nintendo Dream report on the CEDEC 2017 BotW sessions (layered shade and fog; Takizawa's home landscape as reference): https://www.ndw.jp/post-1121/
- Denfaminicogamer on the eight CEDEC 2017 talks: https://news.denfaminicogamer.jp/kikakuthetower/171016
- GDC 2017 art-style coverage ("an art style that makes it easy to lie", "refreshing and full-flavoured"): https://www.thumbsticks.com/gdc17-designing-zelda-breath-of-the-wild/
- Takizawa on the painterly style: https://nintendoeverything.com/art-director-on-why-zeldas-art-style-constantly-changes-and-how-breath-of-the-wilds-look-was-made/
- CEDEC 2024 TotK seamless-world talk (heightmap terrain LOD, morphing LODs, 32 m chunks, size-based object draw distance): https://gamemakers.jp/article/2024_09_04_78145/
- RenderDoc capture of BotW on Cemu (trail texture, far depth pre-pass, deferred G-buffer, cliff wrappers, CSM, screen-space shadow pass): https://blog.csdn.net/tangyin025/article/details/123011942
- Jasper, "The Glitch that Broke Link's Cel Shading" (material-ID cel shading, terrain not cel-shaded), summarised by SetSideB: https://www.youtube.com/watch?v=By7qcgaqGI4, https://setsideb.com/?p=3303
- Guardhei, "Several Graphic Discoveries in Breath of the Wild" (rim, SSR in shrines, reflection capture outdoors, SSR fake area lights): https://guardhei.github.io/2019/10/breath-of-the-wild-graphics-discoveries/
- ResetEra technical-analysis thread (probe GI, 2D Mie light shafts): https://www.resetera.com/threads/zelda-breath-of-the-wild-the-technical-analysis.8197/
- Digital Foundry via Nintendo Life (dynamic resolution): https://www.nintendolife.com/news/2017/03/zelda_breath_of_the_wild_uses_dynamic_resolution_scaling_to_maintain_performance
- Digital Foundry Switch 2 edition (AO, texture filtering, shadow flicker): https://nintendoeverything.com/zelda-breath-of-the-wild-and-tears-of-the-kingdom-nintendo-switch-2-frame-rate-resolution/
- Cel shading removed on Cemu (shows how much the actor shading carries the look): https://www.tweaktown.com/news/65156/breath-wild-looks-dead-without-cel-shading/index.html

**Technical-artist recreations and techniques**
- Erik Roystan Ross, Toon Shader (BotW-referenced bands, rim, specular parameters): https://roystan.net/articles/toon-shader/
- Erik Roystan Ross, Toon Water (depth gradient, foam by depth and normal, noise cutoff 0.777): https://roystan.net/articles/toon-water/
- Ciro Continisio, "Stylized shading with Shader Graph", Unite Copenhagen 2019 (BotW look: ramp, backlight rim, side shine): https://www.slideshare.net/slideshow/learn-how-to-do-stylized-shading-with-shader-graph-unite-copenhagen-2019/179584810
- Daniel Ilett, BotW-style cel shading in Shader Graph (video and repo): https://www.youtube.com/watch?v=lUmRJRrZfGc, https://github.com/unitycoder/shaders-botw-cel-shading
- Wade Evencline, BotW art style in Unity (two bands, rim on lit side): https://wadeevencline.blogspot.com/2022/04/zelda-breath-of-wild-art-style-in-unity.html
- Inigo Quilez, "Better Fog" (sun-coloured fog, analytic height fog integral): https://iquilezles.org/articles/fog/
- Unreal Engine, Exponential Height Fog (density, falloff, directional inscattering): https://dev.epicgames.com/documentation/en-us/unreal-engine/exponential-height-fog-in-unreal-engine
- Sébastien Hillaire, "A Scalable and Production Ready Sky and Atmosphere Rendering Technique", EGSR 2020: https://sebh.github.io/publications/egsr2020.pdf
- Not reviewed in this pass (videos could not be played in the pane): Acerola, Ben Cloward and MinionsArt stylized shader videos. The recipes above don't depend on them.

**Stanford**
- Lake Lagunita (seasonal lake): https://en.wikipedia.org/wiki/Lake_Lagunita
- `data/styles/streetscape-notes.md` (gold-versus-green rule, The Claw dimensions, soft DG path edges)
