# Genshin / BotW trees: placement and shape

How Genshin Impact (main reference) and Breath of the Wild place and shape trees, turned into numbers for the stylised Stanford scene. Researched October 2026. This complements `foliage-research.md` in this folder, which covers rendering, wind and the near-camera fade.

**Source reality check.** Neither HoYoverse nor Nintendo has published a talk about tree placement or proportions.
- miHoYo's only public rendering talk, Unity Dojo 2021 by Zhenzhong Yi on the console renderer, has no vegetation content. It covers lighting, shadows and volumetric fog [1].
- No Zhihu, Bilibili or ArtStation breakdown of Genshin's actual trees turned up. Searches returned only "Genshin-style" asset packs and generic stylised-tree tutorials.
- The best Genshin data comes from a frame-capture teardown on Habr [2].
- For BotW, the CEDEC 2017 field level design talk is the primary source on readability and placement [3][4].

Tags: **[C]** primary or capture data · **[S]** secondary · **[E]** my estimate from memory of the game's look, with a ~1.6 m player as scale. Every [E] value is ±30% and should be checked in-game.

## 1. Spacing and clustering

| Setting | Spacing (trunk to trunk) | Grouping | Notes |
|---|---|---|---|
| Open meadow (Windrise, Starfell plains) | 20-40 m between trees or groups [E] | Single trees and loose 2-3 groups on rises and slope breaks [E] | 75-90% of the ground is open grass and flowers [E] |
| Village edge / grove (Springvale) | 6-12 m inside a group, 25-50 m between groups [E] | Clusters of 3-6, often along a slope or path edge [E] | Canopies just touch or overlap 10-20% inside a group [E] |
| Forest (Whispering Woods) | 6-10 m [E] | Continuous canopy broken by clearings 15-30 m across around ruins and paths [E] | 50-70% canopy cover. The floor is grass, not a shrub layer [E] |
| Liyue (Stone Gate, Mt. Hulao) | Very sparse: 1-3 trees per outcrop or ledge [E] | Pines and maple-like trees perched on cliffs, read as silhouettes against rock [E] | Rock forms do the job that tree masses do in Mondstadt [E] |

- **Hero trees stand alone.** The Windwail tree at Windrise (roughly 40-60 m [E]) sits on a rise with open lawn all around and nothing tall within about 40 m [E]. BotW does the same thing with landmarks. Its rule is that "some goal is always visible", and it uses size as the main lever of "pull" (引力): bigger and more prominent draws stronger [4].
- **BotW triangle rule.** Terrain is built from triangles at three scales: large for landmarks, medium for route-splitting and occluding scenery, small for local play prompts. Square shapes hide things: items are hidden "behind square trees" (四角い木の裏) [4]. Triangles let things behind them come into view gradually, while rectangles reveal them suddenly [3]. Summaries add that triangles "simply block whatever's behind", so the screen is rarely crowded, and usually only a couple of appealing places are visible at once [5].
- **Undergrowth is light.** Under Mondstadt trees the ground is mostly grass, flowers and a few round bushes at trunk bases and forest edges. There is no continuous shrub layer [E]. Bushes and canopies are separate meshes of about **1,300-3,500 triangles each** [C, 2].

## 2. Trunk height and canopy lift

Values are for broadleaf trees: the Mondstadt "oak/linden" types and Liyue maples [E].
- **Total height:** typical trees 8-14 m (5-9 character heights). Large grove trees reach 15-20 m [E].
- **Clear trunk:** about **30-40% of total height**. The canopy bottom sits at about **3-5 m**, which is 2-3 character heights. You can walk and glide under almost every tree without clipping leaves [E].
- **Lower trees hang lower.** Small orchard or apple-type trees of 5-7 m drop their canopy bottom to about 2-2.5 m, at head height. They sit at path edges, not where you walk [E].
- **Pines** (Dragonspine edges, Liyue cliffs) keep a long bare trunk, 40-55% of height, with flat layered tops [E].
- **BotW** trees are similar in feel but a little stockier. Broadleaf canopy bottoms are around 2.5-4 m for a ~1.7 m Link [E].

## 3. Canopy and trunk proportions

- **Canopy width to canopy height:** about **1.1-1.4** for broadleaf trees, a wide dome or "cloud" [E]. Pines run 0.5-0.8 [E].
- **Canopy depth:** about **55-70% of total height** [E].
- **Canopy width to total height:** about 0.7-0.9 [E].
- **Trunk:** diameter about **1/15-1/20 of height**, so 0.5-0.8 m on a 10 m tree. Flared roots at the base, 1.3-1.6x the trunk diameter. 2-4 main limbs fork just below the canopy and vanish into it [E; see also foliage-research.md §2.2].
- **Foliage clumps:**
  - **4-8 large rounded clumps** per tree, each about 0.3-0.45x the canopy width [E].
  - Large trees build them from static geometry plus several kinds of sprite cards [C, 2].
  - Clump shading uses smoothed or spherical normals. Canopy ambient is stored in a G-buffer channel [C, 2]. Clustered normals beat one global sphere normal [S, 6].
- **Silhouette:**
  - Scalloped outer edge. One bump per clump [E].
  - **Sky shows through 1-3 gaps** between clumps near the top and sides [E].
  - The underside is flat-ish and dark, which reads as a clear horizontal "ceiling" over the trunk [E].
  - Several clumps visibly lit, plus a dark core, is what gives the tree its read.

## 4. Density control in the engine

- **Distant trees are sprites, instanced in a single batch** [C, 2]. LODs are used heavily on bushes, canopies, trunks, rocks and buildings [C, 2].
- **Grass:**
  - Groups of 48-114 triangles, 2-4 triangles per blade, up to 32 groups per draw call [C, 2].
  - Bending comes from a noise texture plus a top-down character-position texture [C, 2].
  - No motion blur on vegetation [C, 2].
- **Near camera:** foliage between the camera and the player dithers out rather than blocking the view [S/E; foliage-research.md §4].
- **Readability:**
  - **Genshin:** no published statement. In practice, open lawns dominate and trees frame views rather than fill them [E].
  - **BotW:** stated goals are that some target is always visible and that terrain is "a collection of symbols". Pull objects are placed so you can see them from tower tops, and placement was iterated by walking the ground, not by debug travel [4]. Density was judged against real-world spacing such as convenience stores and mailboxes [4].

## 5. Apply to our scene (Stanford parks, quads, Oval, arboretum)

| # | Parameter | Recommendation |
|---|---|---|
| a | **Minimum spacing** | Any two trunks ≥ **0.6 × the larger canopy diameter**, about **5 m** for an 8 m canopy (Poisson-disc). Lone lawn trees: ≥ **15 m** to the nearest neighbour. Groups: ≥ **25 m** between group centres. |
| b | **Clusters and clearings** | Groups of **3-5** (allow 2-7, weighted toward 3). At least **one lone hero tree** per large lawn, with a **≥ 30 m** clear radius. Keep **≥ 65%** of a lawn or park canopy-free. Arboretum or forest: **50-70%** cover with **15-30 m** clearings. |
| c | **Clear trunk** | Canopy bottom at about **35%** of total height (range 30-40%) and at least **3.2 m** (2 × 1.6 m). Use **≥ 3.5 m** wherever the player or camera walks under. Small ornamental trees may drop to 2.2 m, but only off paths. |
| d | **Canopy width : height** | About **1.25** for broadleaf/oak (range 1.1-1.4). Canopy depth about **0.6** of total height. **4-7 clumps** with 1-3 sky gaps. Trunk diameter about height/18. Pines: 0.6. |
| e | **Shrubs per tree** | **0** on mown lawns and the Oval. **About 1** per tree in parks, as round bushes at the trunk base or the group's edge. **2-3** along grove and forest edges. Never a continuous shrub layer under a canopy that people walk beneath. |

Stanford-specific caveats:
- Palm Drive palms and the Main Quad's formal rows follow the real site layout, not Genshin's clustering. Use the rules above for informal lawns, the Arboretum and Lake Lagunita edges.
- Coast live oaks are naturally wider than tall, so width:height of 1.3-1.6 is faithful there.

## Sources

1. miHoYo, Zhenzhong Yi, Unity Dojo 2021, Genshin console rendering slides. No vegetation content: https://docswell.com/s/UnityJapan/KWRPQ5-210617-unity-dojo20211mihoyozhenzhongyi
2. Anfin3D (P. Kornev), "Разбор рендеринга в Unity, часть вторая: посмотрим на Genshin Impact", Habr, Jan 2025. RenderDoc/Ninja Ripper capture: https://habr.com/en/articles/874866 (an unsourced English rehash is at https://parsers.vc/news/250124-the-art-of-game-rendering--a-deep-dive-into)
3. Denfaminicogamer on the CEDEC 2017 BotW "field triangle" rule: https://news.denfaminicogamer.jp/kikakuthetower/171016
4. Famitsu report on the CEDEC 2017 BotW field level design talk (引力, triangles, square trees, density, Kyoto scale): https://www.famitsu.com/news/201708/31140870.html
5. Kotaku on the triangle rule (scales, gradual reveal): https://kotaku.com/breath-of-the-wilds-biggest-design-secret-lots-of-tria-1819113140 · GMTK summary: https://gmtk.substack.com/p/how-nintendo-solved-zeldas-open-world
6. NextPCG SpeedTree smooth-normal baker (clustered vs spherical normals): https://devcopilot.notion.site/NextPCG-SpeedTree-Smooth-Normal-Baker-c633d36bddc7423d8dc2a0c1e5e60086
7. GDC 2017 BotW "Change and Constant" session page (Vault-gated, no foliage content in the public coverage): https://gdcvault.com/play/1024562/Change-and-Constant-Breaking-Conventions
8. Related internal note: `explorations/data/styles/foliage-research.md` (rendering, wind, near-camera fade, impostor tier).

Not found despite searching: a Genshin GDC or Unite talk on vegetation, Zhihu or Bilibili 原神 植被 breakdowns with numbers, and ripped Genshin tree meshes with dimensions. The Genshin Impact Fandom wiki blocked screenshot access, so every [E] value comes from memory of the game's look, not from measurement.
