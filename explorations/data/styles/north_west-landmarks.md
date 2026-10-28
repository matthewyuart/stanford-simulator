# North/West landmarks: modeller notes

Coordinates are local metres (+x east, +z south, origin = Main Quad courtyard), the same frame as
`data/building-index.json`. "Bearing" is a compass bearing of a long axis (0 = N–S, 90 = E–W).
**Heights** come from USGS 3DEP 2020 LiDAR returns (class 6, building) inside each OSM footprint, measured above
local bare earth with the same method as `tools/lidar_buildings.py`, written to scratch output only. **Plans and
materials** come from the cited sources. Anything marked *(est.)* is a judgement call from published descriptions.
Colours are flat daylight swatches.

Palette used throughout:

| token | hex | use |
|---|---|---|
| Stanford red tile | `#b4573a` | clay roofs |
| sandstone / ochre stucco | `#d6b98e` | Bing drum, warm stucco |
| buff concrete (museum) | `#e0d2b4` | Cantor 1894 block |
| tan GFRC | `#cdb894` | Anderson box |
| limestone | `#dccdb0` | Clark Center outer walls |
| Stone-1959 white | `#efece4` | old hospital and med-school grilles |
| roof white | `#efede6` / `#f2f1ec` | thin white roof planes |
| glass (daylight) | `#5b7387` | curtain walls |

---

## 1. Bing Concert Hall (OSM `w205182889`), Ennead / Richard Olcott, 2013

**Footprint:** about 96 × 80 m overall, long axis E–W, centroid (363, −532). Address 327 Lasuen St.

**Mass model (three pieces):**

1. **Elliptical drum.** Centre about **(362, −516)**, which is ~16 m north of the footprint centroid. Axes are
   **54 m (E–W) × 40 m (N–S)**.
   - Walls are vertical and finished in **ochre stucco `#d6b98e`**, with a slightly lighter band at the top
     (`#e0c7a0`). Reviewers describe the stucco as referring to the campus sandstone.
   - The rim sits at **18–20.5 m** and rises highest toward the **west** end.
   - Inside the rim the roof is a shallow dish at **15–18 m**. Model it as a lightly curved cap set 2 m below the rim.
   - The hall has no straight lines and no front or back. Keep the ellipse smooth, with a 48–64-segment polygon.
2. **Lobby ring and colonnade.** One storey with a roof at **6.5–7.5 m**. It wraps the drum and fills the rest of
   the footprint.
   - The walls are a continuous **19 ft (5.8 m) glass and aluminium curtain wall**: glass `#5f7a8f`, light mullions
     `#e6e3dc` every ~1.5 m.
   - Above it is a **thin white flat roof plane** (`#efede6`, ~0.5 m fascia) that overhangs by 3–4 m.
   - The overhang rests on **slender white columns** spaced ~6 m apart. Ennead calls this a contemporary take on the
     Stanford colonnade.
   - Light wells sit between the lobby and the drum.
3. **Back-of-house and studio.** A shoulder about **9–12 m** high wraps the north flank of the drum. The
   **Bing Studio** is a smaller box about 8–10 m high at the NW corner, centred near (339, −559).

**Reads as:** an ochre oval drum floating on a band of glass, under a razor-thin white roof edge.

Sources: [Wikipedia](https://en.wikipedia.org/wiki/Bing_Concert_Hall) ·
[Ennead](https://www.ennead.com/work/bing) ·
[ENR](https://enr.com/articles/10635-curvaceous-concert-venue-ups-ante-on-acoustics) ·
[Architect's Newspaper](https://www.archpaper.com/2013/04/greeks-and-geeks/). Confidence: medium. The drum
geometry is high confidence from LiDAR. The colours are medium.

---

## 2. Cantor Arts Center, historic facade (OSM `r12236339`)

**History:** the 1894 Leland Stanford Jr. Museum, designed by Percy & Hamilton with Ernest Ransome's early
reinforced concrete and modelled on the National Archaeological Museum in Athens. The 1906 earthquake destroyed most
of the later wings. The 1999 Polshek (Ennead) wing sits at the back.

**Footprint:** 113 × 70 m, long axis bearing ~28°. It has an **inner courtyard** about 29 × 23 m centred near
(−60, −597).

**Historic front block:** the east side, with the facade facing **east** toward Lomita Dr.

- The block is **~85 m long × ~36 m deep**, with a cornice at **~16 m** (LiDAR band above 15 m: 85 × 37 m, bearing 16°).
- A **central entrance pavilion** about **26 × 23 m**, centred near (−40, −619), rises to **~19 m**.
- The rest of the complex, including the 1999 wing, sits at **~13 m**.

**Facade (east elevation), modeller kit:**

- **Plinth:** 1.6 m high in `#cbbb98`, with a broad flight of steps up to the entrance (est. 8–10 steps,
  12–15 m wide).
- **Walls:** buff scored concrete `#e0d2b4`, made to imitate dressed stone. Apart from the entrance they are almost
  **windowless (blind)**, because the galleries are top-lit.
- **Entrance:** a recessed temple-front portico at the centre with **Ionic columns** (Architectural Record calls the
  building "heavy Greek Revival … with Ionic columns"). Use **4 columns *(est.)***, ~0.9 m in diameter and ~8 m tall,
  carrying a deep entablature and an attic band with the inscription.
- **Mosaics:** 13 Salviati panels in strong reds, golds and blues. Render them as flat colour panels:
  - **4 rectangular panels** on the wall face, 2 on each side of the entrance (est. 3 × 5 m each).
  - **3 smaller panels** over the doors.
  - **2 large panels** filling the **gables of the end pavilions**.
- **Cornice:** a heavy band ~1.8 m tall in `#ece3cf`, with a flat roof behind a parapet.
- **End pavilions:** slightly projecting (est. 1 m), with low pediment-like gables.

**1999 wing:** a plain buff-stucco box with a glass lobby linking it to the old building. Keep it quiet.

Sources: [Wikipedia](https://en.wikipedia.org/wiki/Cantor_Arts_Center) ·
[Stanford 1906 quake history](https://quake06.stanford.edu/1-opportunity-and-rebirth) ·
[Salviati mosaics](https://salviatimosaics.blogspot.com/2014/06/leland-stanford-jr-museum.html) ·
[Architectural Record (Anderson review)](https://architecturalrecord.com/articles/7526-anderson-collection-at-stanford-university).
Confidence: block sizes high (LiDAR). Column count and panel sizes low to medium.

---

## 3. James H. Clark Center (OSM `w158630340`), Foster + Partners with MBT, 2003

**Size and footprint:** 245,000 sq ft over **3 tall storeys** (~5 m floor-to-floor). The footprint is 136 × 74 m,
long axis ~N–S (bearing 10–16°), centroid (−368, −449).

**Plan:**

- **Three curved lab wings** (west, east and south) form a horseshoe around a **pear-shaped courtyard ~350 ft
  (107 m) long** that opens to the north.
- Each wing is ~18–20 m deep.
- At the centre of the courtyard is a **round plaza** that roofs the sunken Clark Auditorium (`w158630338`). LiDAR
  shows nothing above grade there, so model it as a paved disc about 20 m across.

**Heights (LiDAR):** the main roof is at **15–17 m**. A raised **spine along each wing** reaches **18–20 m**. Model it as
a 6–8 m wide clerestory or mechanical strip.

**Outer facades:** **limestone-toned** walls (`#dccdb0`) with regular tall glazing. The flat roof oversails by 2.5–3 m.

**Courtyard facades (the signature):**

- The courtyard walls are **undulating glass and steel**.
- **Continuous cantilevered balconies** run along every upper floor (levels 2 and 3), replacing internal corridors.
  They follow the curve of each wing.
  - **Depth:** ~2.5–3 m *(est.)*.
  - **Slab edge:** 0.35 m.
  - **Railing:** 1.1 m of glass or fine steel.
- A published review describes the balconies as **red**. Use a terracotta-red slab edge and soffit (`#b5523b`) on a
  pale building. This is the key colour cue.
- External stairs link the balconies.
- At ground level, a glass-fronted café in the south wing spills tables into the courtyard.

Sources: [Arquitectura Viva](https://arquitecturaviva.com/works/centro-clark-0) ·
[Bio-X](https://biox.stanford.edu/about/clark-center) ·
[UChicago review (balconies "red", 350 ft courtyard)](https://www.journals.uchicago.edu/doi/10.1086/595773).
Confidence: plan and heights high. The balcony colour is medium; verify it on a photo.

---

## 4. David Packard Electrical Engineering Building (OSM `w232841933`)

> **Index note:** this building is in the **`core`** zone, not `north_west`. It is described here because it was
> requested; its style entry belongs in `core.json`.

**Footprint:** 78 × 48 m, long axis ~E–W (bearing 107–112°), centroid (−332, −212). It sits on the Science &
Engineering Quad between Gates (RAMSA) and the Allen Center.

**Mass (LiDAR):**

- The main roof is at **13–14.5 m**: **3 storeys** above a basement.
- A central raised volume about **59 × 28 m**, offset slightly east (centroid −314, −200), reaches **15–17.5 m**. This
  is the roof over the **skylit full-height atrium**.

**Signature elements (Waymarking / Stanford descriptions):**

- **East "prow":** a dramatic entry stair tower at the east end. Model it as a glazed, wedge-shaped prism ~10 m
  wide that rises 2–3 m above the main roof *(est.)*.
- **Integrated arcade** along the south (Quad) front, plus **freestanding arcades** stepping south into the Quad.
  Use square piers ~0.8 m wide at ~4.5 m spacing, ~4 m high, under a flat trabeated beam rather than arches.
- **Café** at the ground floor opening onto the plaza, with Maya Lin's *Waterwork* fountain.

**Colours and materials *(est.)*:** contemporaries saw it as "very modern-looking" next to the tile-roofed campus.

- Walls: buff stucco `#dcc8a2`.
- Large areas of curtain wall: glass `#5b7387`, grey-green mullions.
- Arcade piers: buff.
- Roof: low and flat behind a parapet. Show a red tile edge only if photos confirm one.

Sources: [Waymarking](https://www.waymarking.com/waymarks/WMTGY7_Packard_Electrical_Engineering_Stanford_University_Palo_Alto_CA) ·
[Stanford Magazine](https://stanfordmag.org/contents/stone-after-stone).
Confidence: massing high (LiDAR). The architect was not found in free sources. Materials are low confidence.

---

## 5. Anderson Collection at Stanford (OSM `w493811440`), Ennead / Richard Olcott, 2014

**Size and footprint:** 33,500 sq ft. The footprint is **61 × 34 m**, long axis ~E–W (bearing 101–104°), with a
subtle **bow-tie** plan: pinch the long sides ~1.5 m at mid-length. It stands about 40 ft (12 m) from the Cantor
(just north of it), centroid (−55, −705).

**Three stacked horizontal bars:**

1. **Ground floor:** fully **glazed** from 0 to ~4.5 m. The glass is set back, so the bar above reads as cantilevered.
2. **Central box:** **neutral tan** (`#cdb894`) **folded GFRC panels laid like horizontal shingles**, with four
   panel shapes in a non-repeating pattern. Draw this as horizontal 0.6 m courses with alternating light and shadow
   stripes (`#cdb894` / `#bda884`). The box runs from 4.5 to **~10 m** (LiDAR plateau 9.7–9.9 m).
   - **Recessed window bands framed in zinc** (`#7d8287`) run along each long side.
   - Above the entry, zinc panels are mixed in among the windows.
3. **Clerestory:** a **7 ft (2.1 m) clerestory band** on top, about **58 × 26 m** and slightly narrower than the box.
   It has louvres and frosted glass and reaches **12.0–12.6 m**. The roof is **flat and white** (`#f2f1ec`).

**Reads as:** a calm tan box with stripy shadows, hovering on glass. It is deliberately quieter than the Cantor.

Sources: [Architectural Record](https://architecturalrecord.com/articles/7526-anderson-collection-at-stanford-university) ·
[Anderson Collection](https://anderson.stanford.edu/in-the-news/anderson-collection-at-stanford-to-open-september-21/).
Confidence: high.

---

## 6. Knight Management Center (GSB), Boora Architects, 2011

> **Index note:** every Knight Management Center building is in the **`south_east`** zone. The OSM ids are:
> Bass Center `w131641541`, Zambrano Hall `w131641543`, Gunn Building `w131641545`, Faculty Building West
> `w131641546`, Faculty Building East `w131641547`, North Building `w666427563`. A second footprint `w182325610`,
> also named "John A. & Cynthia Fry Gunn Building", sits at (417, −198) and is probably mislabelled. This section
> is for the south_east author or the renderer.

**Programme and layout:**

- **Eight buildings** (360,000 sq ft, 12.5 acres, LEED Platinum) of **narrow three-storey bars**. They are kept
  narrow in plan for daylight and cross-ventilation, and arranged so the buildings shade one another.
- The bars sit round **four outdoor rooms**: Town Square, Faculty Courtyard, Community Court Green and Academic Walk.
- Stanford traditions carried over: **red tile roofs and deeply recessed windows**.

**Heights (LiDAR):**

| building | plan (m) | roof (m) |
|---|---|---|
| Bass Center | 50 × 24 | 22–23.6, flat throughout; reads as the tall block, probably with a deep roof canopy |
| Zambrano Hall (CEMEX Auditorium) | ~40 × 36 | ~14, top 15–16 |
| Gunn, Faculty West, Faculty East, North | each ~50–80 m long | 13–16, top ~16–18 |
| low pavilions (e.g. Arbuckle Dining) | about 640–684 x, −110 to −80 z | 3–9 |

**Model as:**

- **Walls:** pale limestone / buff precast `#dccdb0`. Use deep window reveals: 0.4 m set-back glass `#5b7387`.
- **Sunshades:** thin horizontal metal sunshades over south glazing (`#9a9c9a`).
- **Roofs:** **low-pitched red tile hips** (`#b4573a`, ~18°) with wide 1.5 m overhangs on the main bars. Flat
  **PV-covered** roofs or canopies elsewhere (solar provides ~12% of energy).
- **Courtyards:** generous, ringed by slender-column colonnades *(est.)*.

Sources: [GSB opening](https://www.gsb.stanford.edu/experience/news-history/stanford-graduate-school-business-opens-its-new-home) ·
[PWP landscape](https://pwp-la.squarespace.com/projects/knight-center-standford-business-school) ·
[Tradeline](https://www.tradelineinc.com/news/2008-9/stanford-breaks-ground-knight-management-center).
Confidence: layout and heights high. Facade colours low to medium.

---

## 7. Stanford Hospital

### 7a. New hospital, 500 Pasteur Dr (OSM `w891732466`), Rafael Viñoly Architects, opened Nov 2019

**Programme:** 824,000 sq ft, 368 rooms, Level-1 trauma centre. The footprint is 197 × 152 m, bearing ~46–60°,
centroid (−598, −795).

**Organising idea:**

- A **120 × 120 ft (36.6 m) module** laid out in a **checkerboard**, so hospital blocks alternate with open courtyards.
- The building is deliberately horizontal rather than a classic base-and-tower.
- **Roof gardens** sit on the 2nd and 3rd floors. The "Garden Level" (3rd floor) holds the public functions.

**Mass (LiDAR):**

- **Podium:** about **176 × 148 m**, roof at **12–17 m** (2–3 floors). Use a **solid warm-buff base** `#d3c3a2`.
- **Bed-tower cluster:** about **116 × 115 m**, centred at **(−604, −787)**, rising to **40–47 m**.
  - It reads as **3–4 tower arms** of patient rooms around a central notch (a garden at ~18–20 m near (−602, −788)).
  - Patient rooms sit on the perimeter of the towers and are expressed as **glassy volumes above solid bases**:
    floor-to-ceiling windows, glass `#5b7790`, light frames `#dcdcd6`, spandrels `#e8e3d6`.
  - An isolated return at **~58 m** marks a lift core or helipad structure.
- **Ground floor:** a glazed atrium and entry plaza.

Sources: [Viñoly](https://vinoly.com/works/new-stanford-hospital/) ·
[PCAD](https://pcad.lib.washington.edu/building/20464) ·
[STRUCTURE mag](https://www.structuremag.org/wp-content/uploads/2022/02/292203-SF-Hospital.pdf).
Confidence: massing high. Facade materials medium-low.

### 7b. 1959 hospital, 300 Pasteur Dr (OSM `r1753562`), Edward Durell Stone

**Footprint:** a large complex of **284 × 211 m** with two internal courtyards (~42 × 38 m and ~42 × 29 m).

**Heights (LiDAR):** mostly **15–22 m**, a flat roof (3–4 floors). The tallest parts (≥ 21 m) cluster at the
south end near (−442, −823).

**Signature look:**

- **White precast concrete pierced-grille screens** (`#efece4`) in a repeating circle/quatrefoil lattice across
  whole facades. Draw them as a fine lattice texture made of geometry, or a 1.5 m-module grid of light cells over
  darker glass.
- **Thin flat roof slabs** project ~1.5 m over the walls.
- **Slender white colonnades** around landscaped courts with fountains.

The same vocabulary covers the 1959 med-school buildings: Grant, Alway, Lane, Edwards and Boswell
(`r4721020`, `r4720978`, `r4721017`, `r4721018`, `r4721019`).

### 7c. Lucile Packard Children's Hospital, 2017 building (OSM `w130100416`), Perkins+Will with HGA

**Programme:** 521,000 sq ft. The footprint is 147 × 129 m.

**Heights (LiDAR):** roofs at **8–15 m**. The highest block is **~98 × 78 m** at **18–20 m**.

**Facade:**

- A **double-skin unitized curtain wall** in **30 ft (9.1 m) units** with operable shades between the glass layers.
  Use bands of light glass with pale-yellow, green and blue accent fins.
- A **circular skylight** over the central atrium.
- Garden courts link it to the 1991 building (`w689417360`, buff stucco, 5–6 floors, top 36 m).

Sources: [RDH](https://www.rdh.com/our-case-studies/lucile-packard-childrens-hospital-stanford/).

---

## 8. Extra recognisable items in this zone

- **Stanford Stadium (`r18564360`).** The 2006 bowl sits inside the 1921 earth berm.
  - LiDAR classifies only the **west press box** as building: **~62 × 17 m**, centred near (743, −730), roof at
    18–21 m, top ~26–30 m. Model it as a glass-fronted box on the west rim.
  - The rest is raked concrete tiers.
  - The OSM `height=0` tag is wrong.
- **Palo Alto High School Tower Building (`w30721676`).** This is the surviving wing of Allison & Allison's 1918
  "Mission + Italian Renaissance" school.
  - The wing is 67 × 32 m, with roofs at 10–12.7 m under red tile.
  - The **campanile** is **~7.5 × 7 m** in plan at (1121, −980) and **~23 m** tall. Give it an arched belfry and a
    red tile pyramidal cap.
- **Stanford Mausoleum (`w232715721`).** The 1889 Egyptian-revival granite tomb has a 14 × 8 m footprint and stands
  6.5–7.8 m high.
  - It has battered walls, a cavetto cornice and bronze doors.
  - Two pairs of sphinxes guard it.
  - It sits in an oak/redwood grove of the Arboretum.
- **Stanford Barn (`w232715627`).** Leland Stanford's 1888 red-brick winery with arched openings and steep 31°
  gable roofs.
