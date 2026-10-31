# Core campus landmarks: modelling notes

This file goes with `data/styles/core.json`. It describes the central-campus landmarks in enough detail to model them in the flat-colour, crisp-geometry Triton style.

## How the numbers were obtained

- **Heights.** Every height below was measured. The source is USGS 3DEP lidar (`CA_SantaClaraCounty_2020`, the public EPT tiles already in `data/lidar/raw`). For each building I took the points classified as building (class 6) that fall inside its OSM footprint, and measured them against the local ground (class-2 points within 25 m). The points were also clipped to sub-rectangles for the Main Quad parts. Density is about 2 points/m², so expect ±0.5 m on roofs and ±1-2 m on thin spires and finials.
  - `eave` is the median height in a band 0.5 to 2.5 m inside the footprint edge.
  - `ridge` is the 98th percentile.
- **Plan dimensions.** These come from the OSM footprints in `data/stanford.json`.
- **Historical facts.** These come from Wikipedia, stanford.edu (architectplanning, quake06), hoover.org and Stanford Magazine. The full source list is at the end.
- **Confidence.** Anything marked *(est.)* is a visual estimate, not a measurement. Arch counts are estimates derived from the measured length divided by an estimated bay pitch.

**Colour key.** These are the hex values used throughout:

| Material | Hex |
|---|---|
| Quad sandstone | `#cdb085` |
| Sandstone tops/trim | `#d8bf96` |
| Plinth | `#b39466` |
| Arcade shadow | `#6f6150` |
| Red clay tile, Quad (weathered) | `#ad5538` |
| Red clay tile, newer | `#b4573a` |
| Mosaic gold | `#c9a54a` |
| Mosaic blue | `#2f4f7a` |
| Hoover Tower stucco | `#ddcba5` |
| Hoover dome | `#b8603f` |

---

## 1. Main Quad (OSM `r35820`): one footprint, about 26 buildings

### 1.1 Frame and orientation

The whole Quad is one OSM multipolygon: an outer ring of 288 × 246 m with 7 holes. It must be modelled as parts. Use a **quad frame**:

- **Origin.** The centre of the Inner Quad courtyard, at world `(x, z) = (-5.55, -9.5)`.
- **+N ("quad north").** Points down Palm Drive toward the Oval, at bearing N15°E.
  - In world terms this is `(+0.2571, -0.9664)` per metre of N.
- **+E ("quad east").** Points 15° south of true east.
  - In world terms this is `(+0.9664, +0.2571)` per metre of E.
- **Conversion to world coordinates:**
  - `x = -5.55 + 0.9664·E + 0.2571·N`
  - `z = -9.5 + 0.2571·E - 0.9664·N`
- **Facing.** Memorial Church is at the south (−N) end of the axis and faces quad-north toward the Oval. The Oval lies beyond N = +127.

### 1.2 Plan

The plan below is in the quad frame, with N up and 1 character ≈ 6 m. Hatched blocks are roofs, blank areas are open.

```
 N=+127 ┌──────────────────────┐▄  ▄┌──────────────────────┐   ← Oval (Jane Stanford Way)
        │ FRONT RANGE  W       │ ▀▀ │       FRONT RANGE  E │   3 storeys, eave 13, ridge 21
 N=+99  │  ┌──┐  ┌──┐          │ MC │          ┌──┐  ┌──┐  │   ▄▄ = Memorial Arch stumps
        │  └──┘  └──┘  NW yard │ MC │ NE yard  └──┘  └──┘  │   MC = Memorial Court (40 m wide, open)
 N=+45  │ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─┴─┬┬─┴─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ │   inner north range (main gate on axis)
 N=+37  │ ┌┐  ┌──────────────────────────────────────┐  ┌┐ │
        │ ││  │                                      │  ││ │   ┌┐ = light wells
 N=+8   │ ═══▓│        INNER QUAD COURTYARD          │▓═══ │   ═══ W / E gate passages; ▓ gatehouses (17 m)
 N=-6   │ ┌┐  │       176.7 × 73.2 m, 8 round beds   │  ┌┐ │
        │ └┘  └────────────┐ facade ┌───────────────┘  └┘ │
 N=-43  │ ──── south range ─┤▒▒▒▒▒▒▒├─ south range ────────│
 N=-59  ├──────────┐        │ NAVE   │         ┌──────────┤
        │ SW block │     ╔══╧════════╧══╗      │ SE block │   2 storeys, eave 11, ridge 17
        │ (Geology │     ║   CROSSING   ║      │ (Engin.  │
        │  Corner) │     ╚══╗ (28.6m) ╔══╝      │  Corner) │
 N=-117 └──────────┘        ╰─ apse ─╯         └──────────┘
       E=-146                 E=0                       E=+142
```

### 1.3 Parts

Heights are lidar-measured unless marked *(est.)*. The same table is in `core.json → parts`.

| Part | E range (m) | N range (m) | Floors | Eave | Ridge |
|---|---|---|---|---|---|
| Inner Quad courtyard (open) | −88.5…88.5 | −36.6…36.6 | – | – | – |
| Inner north range (Memorial Court side) | −95…95 | 37…47 | 1 | 6.0 | 10.8 |
| Inner E/W ranges | ±(88…111) | −43…44 | 1 | 6.2 | 11.0 |
| Outer E/W side ranges | ±(119…146) | −43…44 | 1 | 6.5 | 11.5 |
| Light wells (4 holes, 8 × 21 m) | ±(111…119) | ±(14…37) | – | – | – |
| E/W gate passages (14 m wide, open) | ±(96…146) | −6…8 | – | – | – |
| Gatehouses over the passages | ±(94…102) | −6…8 | 2 | ~12.5 | 15.7–17.7 |
| Front range (two halves either side of Memorial Court) | −146…−20, 18…142 | 99…127 | 3 | ~13 | 21.2 |
| Rear wings of the front range | ±(42…66), ±(86…110) | 79…99 | 2 | ~12 | ~17.5 |
| Memorial Court (open) | −20…20 | 44…118 | – | – | – |
| Memorial Court side arcades | ±(20…27) | 44…118 | 1 | ~5.5 | 7–8 (max 10.5) |
| Memorial Arch stumps | ±(6…14) | 116…127 | – | ~8 | ~10 |
| Inner south range (flanking the church) | ±(25…134) | −59…−43 | 1 | 6.0 | 11.5–12 |
| SE / SW back blocks | ±(68…142) | −117…−59 | 2 | ~11 | 16.7–17.1 |
| Memorial Church | see §2 | | | | |

Named buildings inside this footprint, located in the quad frame:

- **History Corner** (Bldg 200, Lane History Corner): the NE corner of the front range.
- **Building 160** (Wallenberg Hall, 1900): the east half of the front range.
- **Building 420** (formerly Jordan Hall): its west counterpart.
- **Margaret Jacks Hall** (Bldg 460): the west front range.
- **Math Corner** (Bldg 380): NW.
- **Geology Corner** (Bldg 320, Braun): SW.
- **Engineering Corner** (Oregon courtyard): SE.
- **Language Corner** (Bldg 260, Pigott Hall): on the east side, between History Corner and the SE.
- **Cornerstone building** (Bldg 60): in the Inner Quad.

The numbering runs clockwise from Memorial Court: Inner Quad 1–110, Outer Quad 120–460. The Wikipedia article gives the corner names in this order: History, Engineering, Geology, Math.

### 1.4 What it looks like

**Walls.**
- Rock-faced, warm buff sandstone `#cdb085` from Greystone Quarry, San Jose.
- Large coursed blocks, about 0.6 m tall *(est.)*.
- Smooth dressed stone (lighter, `#d8bf96`) at arch voussoirs, sills, string courses and the cornice.
- A slightly darker plinth, about 0.9 m tall *(est.)*.
- Walls are thick (0.6–0.9 m), so windows sit deep: show a 0.4 m reveal.

**Roofs.**
- Hipped red clay tile (Italian imbrex/tegula), weathered `#ad5538`.
- Measured pitch is about 27°. Overhang is about 1 m.
- The ranges read as long, continuous tile ridges.
- There are no dormers on the 1-storey ranges.

**Inner Quad arcade.** This is the most important repeated element. A continuous arcade runs round all four sides of the courtyard. Its arches are round, on short, thick columns with individually carved Romanesque capitals: no two capitals are alike.

| Arcade dimension | Value *(est.)* |
|---|---|
| Bay pitch | ≈ 4.2 m |
| Clear span | ≈ 3.4 m |
| Column diameter | ≈ 0.8 m |
| Springing height | ≈ 2.6 m |
| Arch crown | ≈ 4.3 m |
| Arcade depth (walkway) | ≈ 3.8 m |
| Ceiling | dark timber, under the main roof's lean-to extension |

That gives about 40–42 arches per long side and about 16–17 per short side, so roughly 115 round arches round the courtyard. The central bays are wider: the main gateway on the north axis and the gate passages on the E/W axis. On the south side the arcade is interrupted by the church facade on axis.

For rendering, draw the arcade as a solid face with semicircular openings in deep shadow `#6f6150`. Windows behind the arches are invisible.

**Windows on the outer faces of the ranges.**
- Small round-headed or square deep-set windows, about 1.1 × 2.0 m.
- Spaced about 4.2 m apart, in step with the arcade bays.
- On the 3-storey front range: arched ground-floor windows, square upper windows, and a heavy cornice.

**Courtyard.** Pale paving `#d9cdb4` with 8 large raised circular planters (grass, palms and shrubs). Arrange them as two rows of four along the long axis, each about 12–15 m in diameter *(est.)*.

**Memorial Court.**
- An open forecourt 40 m wide and 74 m deep.
- Lined on both sides by 1-storey arcades (ridge about 7–8 m) whose arches face the court.
- At its south end is the main gateway through the inner north range, aligned on the church facade.
- Bronze Rodin "Burghers of Calais" group stands in the court (small; optional).

**Memorial Arch remnant.**
- The original arch stood at the mouth of Memorial Court and was about 100 ft (30.5 m) tall. It carried a 12-ft frieze, "Progress of Civilization in America".
- The 1906 earthquake destroyed the top and the frieze, and the arch was never rebuilt.
- The top was dismantled and the **two bases were capped with red tile roofs**. These survive as the two stubby sandstone blocks in the footprint at E ±(6…14), N 116…127.

| Arch stump dimension | Value |
|---|---|
| Plan, each stump | 8 × 11 m |
| Body height | ≈ 8 m |
| Tile cap top | ≈ 10 m (low hip) |
| Gap between the stumps | ≈ 12 m |

A dedication plaque is on the west stump. This pair of stumps framing the opening is the first thing you see from the Oval. Model them as solid masonry with a low hip tile cap, not as an arch.

### 1.5 Recognisability

From the Oval (looking quad-south):

1. A long, low, horizontal band of buff stone and red tile, about 290 m wide.
2. The ridge line is level at about 21 m, broken only by the central notch of Memorial Court.
3. The two tile-capped arch stumps flank that notch.
4. Down the 40 m-wide court, 165 m away, the **gold mosaic gable of Memorial Church** rises above the 10.8 m roofs of the inner range.
5. Hoover Tower rises behind the east half of the front range, to the left of the axis.

Walking inside, the defining read is the repeated round arches with deep shadow, the warm buff rock-faced stone, and terracotta roofs against the sky. Window glass is almost never visible.

Elevation of the front range from the Oval, schematic and not to scale horizontally:

```
 21m ______/‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾\_______        _______/‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾\______
 13m |  ▯  ▯  ▯  ▯  ▯  ▯  ▯  ▯  ▯  ▯  ▯ |  ⌂    ⌂  | ▯  ▯  ▯  ▯  ▯  ▯  ▯  ▯  ▯  ▯  ▯ |
     |  ▯  ▯  ▯  ▯  ▯  ▯  ▯  ▯  ▯  ▯  ▯ | ▐█▌  ▐█▌ | ▯  ▯  ▯  ▯  ▯  ▯  ▯  ▯  ▯  ▯  ▯ |
  0m |  ∩  ∩  ∩  ∩  ∩  ∩  ∩  ∩  ∩  ∩  ∩ | ▐█▌  ▐█▌ | ∩  ∩  ∩  ∩  ∩  ∩  ∩  ∩  ∩  ∩  ∩ |
      E=-146                       E=-20  stumps  E=18                             E=142
                                         (10 m)   (view through to the church mosaic)
```

---

## 2. Memorial Church (inside `r35820`)

| Item | Value |
|---|---|
| Built | 1898–1903 (Shepley, Rutan & Coolidge; Jane Stanford). Rebuilt 1908–13 after the 1906 quake; restored 1989–92. |
| Plan | Latin cross, 58 m long (190 ft) × 46 m across the transepts (150 ft). Matches OSM: facade N −37 to apse N −96, transepts E −27…+25. |
| Nave + aisles width | ≈ 26 m (E −13…+13) |
| Nave eave / ridge | ≈ 16.5 m / 21.5 m (lidar, max 22.8) |
| Facade gable apex | ≈ 22.5 m; Celtic cross to ≈ 25.5 m (lidar 24–27 m cell) |
| Crossing | Square, ≈ 24 m (E ±12, N −66…−84). Hipped red-tile roof with a skylit oculus. Apex **28.6 m**, the highest point of the whole Quad. |
| Transepts | End in semicircular apses. Ridge ≈ 20.5 m. |
| Chancel | Semicircular apse, ridge ≈ 18.5 m, with the 1902 round room behind it. |
| Walls | The same rock-faced buff sandstone as the Quad, with heavier carving at the facade. |
| Roof | Red clay imbrex/tegula tile (30,000 new tiles were laid in 1992). |
| Lost elements | The original crossing tower and its 80-ft spire fell in 1906 and were not rebuilt, so the crossing has **no tower**. Model only the hipped crossing roof, which rises about 7 m above the nave ridge. |

### 2.1 Facade (faces quad-north onto the Inner Quad, centred on E = 0)

The facade has two storeys plus a gable:

1. **Ground storey, 0 to about 7 m.**
   - **Three round-arched doorways.** The centre doorway is slightly larger: about 4.5 m clear and 6.5 m high *(est.)*. The side doorways are about 3.5 m.
   - **Dark wood doors**, set in a porch whose arches line up with the Inner Quad arcade.
   - Above the arches, small mosaics of Love, Faith, Hope and Charity sit in a carved vine ("tree of life").
2. **Upper storey, about 7 to 12.5 m.**
   - A **large central round-headed window**, the "Lilies of the Field" organ-loft window that replaced the 1903 rose window.
   - It is flanked on each side by **a triplet of tall narrow windows**.
   - The stone around them is carved with stylised flora.
3. **Gable, about 12.5 to 22.5 m.** The **mosaic** fills it.
   - Size: 84 ft (25.6 m) wide at the base, which is essentially the full facade width, and 30 ft (9.1 m) high.
   - Shape: pentagonal, with short vertical sides and the top following the gable rake.
   - Content: about 47 figures around Christ, with palms, on a **gold ground**.
   - Palette: gold `#c9a54a`, deep blue `#2f4f7a`, white and red robes `#e9e2d0` / `#a3352b`, green landscape `#4f6b3a`.
   - A **Celtic cross** stands on the apex.
4. **Flanking round turrets** with tile caps sit at the facade corners. Their exact height is not established: model them at about 3.5 m in diameter and about 19 m tall, at low confidence.

Facade elevation, 26 m wide, schematic:

```
                    ✠           25.5  Celtic cross
                   /█\
                  /███\         22.5  gable apex
                 /█████\
                /███████\              ███ = gold-ground mosaic (25.6 m × 9.1 m)
          ( ) |█████████████| ( ) 16.5  eave / turret caps ≈19
          | | |█████████████| | |
          | | |█████████████| | | 12.5  mosaic base
          | | | ‖‖‖  ╭─╮  ‖‖‖ | | |       triplet windows + central round-head window
          | | | ‖‖‖  │ │  ‖‖‖ | | |  7
          | | |  ╭╮  ╭──╮  ╭╮ | | |       3 arched doors (centre larger)
          | | |  ││  │  │  ││ | | |
         ─┴─┴─┴──┴┴──┴──┴──┴┴─┴─┴─┴─  0   Inner Quad paving, in line with the south arcade
```

**Instantly recognisable** by the glittering gold-and-blue mosaic gable at the end of the Quad axis. In flat-colour rendering it reads as a gold trapezoid with darker figure blobs. Also distinctive: the absence of any tower, and the low hipped crossing roof poking up behind the ridge.

**Inside** (optional): a timber hammer-beam ceiling, mosaic murals (15 per side), and a shallow painted dome on pendentives with 4 mosaic angels.

---

## 3. Hoover Tower (OSM `w232805688`)

| Item | Value |
|---|---|
| Built | 1939–41, Arthur Brown Jr. (who also designed Coit Tower). Modelled on the New Cathedral tower at Salamanca; described as Art Deco or Depression-era. |
| Total height | **87 m (285 ft)** to the finial. Lidar max 84.5 m: the sparse points miss the ball. |
| Observation deck | **76 m (250 ft)**. Elevator floor "14", surrounding the carillon. |
| Carillon | 48 bells (35 original from the 1939 World's Fair Belgian pavilion). |
| Floors | 9 library-stack floors and 3 office floors, plus mezzanines (the staff elevator has 21 stops). |
| Material and colour | Concrete encased in cement stucco pigmented to match the Quad sandstone. In practice paler and creamier than the Quad: `#ddcba5`, with trim `#e8dbbd`. |
| Finial | A 300-lb concrete ball, knocked off by lightning in 1970 and 2020. |

### 3.1 Massing (lidar slices, rotated 15° onto the tower axis)

| Level (m) | Plan | What it is |
|---|---|---|
| 0–60 | **17.0 × 16.6 m square** (identical at 25, 45 and 55 m) | Sheer shaft. Each face has recessed vertical window strips (stack windows, about 0.9 × 2.4 m slits stacked in bands). Otherwise almost blank: "fortress-like". |
| 60–62 | Ledge / cornice | Top of the shaft, where the first setback begins. |
| 62–72 | ≈ 15.5 × 15 m | Belfry stage, stepped back, more ornate (carving, corner piers). Tall round-arched openings on each face *(est. 3 per face; low confidence)* house the bells. |
| 72–78 | ≈ 10–13 m, octagonal, stepped | The "stepped-back octagonal portion": the observation-deck level at 76 m, with a parapet ring around the base of the dome. |
| 78–84 | ≈ 9 m → 3 m | Dome, red-orange tile `#b8603f` *(medium confidence)*. |
| 84–87 | ≈ 2 m | Lantern and concrete ball finial. |

**Podium.**
- The tower stands in the south half of a 36 × 42 m podium (the OSM footprint).
- The podium wraps the shaft on three sides at **7–10 m** (2 storeys).
- A taller **13–15 m entrance and lobby block** sits on the north side.
- The shaft centre is at world ≈ `(285.0, −23.6)`.
- Neighbours:
  - Lou Henry Hoover Building (1967) to the east.
  - Herbert Hoover Memorial Building (1978) to the east and south-east.
  - Traitel Building (2017) to the west.
  - Stanford Art Gallery (1917) to the north-west.
  - Memorial Auditorium about 120 m to the north.

Elevation, one face:

```
          o         87   ball finial
          ╽         84   lantern
         ╭─╮
        ╭───╮       78   tile dome (red-orange)
       ▐▀▀▀▀▀▌      76   observation deck (octagonal parapet)
      ┌┴─────┴┐     72
      │ ∩ ∩ ∩ │          belfry: arched openings, carillon (13th–14th floor)
      │ ║ ║ ║ │
     ┌┴───────┴┐    60-62 cornice / setback
     │  ┃   ┃  │
     │  ┃   ┃  │         17 m square shaft, pale buff stucco,
     │  ┃   ┃  │         recessed vertical window strips
     │  ┃   ┃  │
     │  ┃   ┃  │
 ┌───┤  ┃   ┃  ├────┐ 13-15 north entrance block
 │   │  ┃   ┃  │    │ 7-10  2-storey podium (36 × 42 m)
─┴───┴─────────┴────┴─ 0
```

**Recognisable from anywhere on campus.** It is the only tall thing: 3–4× the height of everything else (the next tallest are Memorial Church's crossing at 28.6 m and Memorial Auditorium at 27 m). Its silhouette is a pale square shaft with a small, darker red dome. Within about 300 m the strong vertical window channels and the stepped belfry read clearly. From the Oval it stands about 300 m to the ESE, above and to the left of the Quad's east front range.

---

## 4. Other landmark-worthy buildings

### Green Library: Bing Wing (`w232805680`) and East Wing (`w232805660`)

**Bing Wing.**
- Built 1919 by Bakewell & Brown; restored 1999.
- Main front on **Lasuen Mall facing west toward the Quad**.
- Lidar: the tallest block is on the west side (ridge 22–25.7 m), the main body has a ridge of about 20 m and an eave of about 17 m, and lower 8 m perimeter wings surround it.
- Walls: sandstone-coloured `#d8bf92` with cast-stone trim and a rusticated base.
- **Tall round-arched reading-room windows** (about 2.6 × 5.5 m *(est.)*) on the main floor.
- A central entrance pavilion with an arched portal.
- Red tile hips.
- Reads as "a Quad building scaled up 2×".

**East Wing.**
- Built 1980; four floors.
- Eave about 12 m, ridge about 17 m.
- Plainer precast in the same colour family, with a tile hip.

### Memorial Auditorium (OSM name "Memorial Hall", `w232805722`)

- Built 1937.
- Two masses:
  - a huge gabled hall (ridge **27 m**) to the north;
  - an 18–21 m front block to the south.
- Lower 7–12 m lobby wings.
- Smooth buff stucco `#e0cca4` with a red tile gable.
- The front has a tall arched entrance loggia *(est.)*.
- It is the second-tallest roof in the core zone, so its big plain gable is visible from Hoover Tower plaza.

### Old Union complex (`w30775809` Old Union, `w30775802` Clubhouse, `w30775803` Nitery)

- Built 1915–22.
- Cream stucco `#e6d6b4` with red tile hips:
  - Old Union: eave about 13 m, ridge about 16 m, with a small tower or chimney element to about 19 m.
  - Clubhouse: ridge about 10 m.
  - Nitery: ridge about 11 m.
- An arcaded courtyard with a fountain.
- Arched ground-floor openings.
- Frames White Plaza together with Tresidder (low 1962 union, ridge about 11.6 m, very low 15° roof) and the Bookstore.

### Science & Engineering Quad (Huang `w81794792`, Spilker `w81794794`; 2010, BOORA Architects)

- Sandstone-toned precast `#d8c193` with red tile hips (eave about 16–17 m, ridge 19–22 m) and arch-lined arcades along the quad.
- **Huang** has a **4-storey octagonal rotunda** at its SE corner (lidar about 22.7 m), which is the visual anchor of the quad.

### Gates Computer Science (`w232841885`; 1996, Robert A.M. Stern with Fong & Chan)

- Buff stucco `#dcc59b` with cast-stone trim and a rusticated base.
- Steep red tile hips: **ridge 25 m**, the tallest of the engineering buildings.
- A 1-storey arcade (about 10 m) along the edge.

### CoDa: Computing & Data Science (`w1434557267`; 2025, LMN Architects)

- The only building in the core zone with a **terracotta-fin facade**: dense vertical red-orange fins `#c47a55` over glass.
- Tile roof on parts of the building.
- In flat style, model it as vertical stripes at about 1.5 m pitch.

### Traitel Building (`w545210038`; 2017, William Rawn Associates with CAW)

- **Pale cream limestone** `#e4dac6`, noticeably whiter than its neighbours.
- Deep-inset windows.
- Ground-floor openings in the rhythm of the Main Quad arcade.
- Red clay roof.

---

## 5. Unnamed core buildings

All 18 unnamed buildings get per-id entries in `core.json`, flagged `"unnamed": true`, with lidar heights. There are too few to justify a separate archetype file.

| Pattern | Height | Roof | Buildings |
|---|---|---|---|
| Engineering yard sheds on Panama / Escondido Mall | eave 5–6.5 m | tile hip to 10–12 m | most |
| High-bay engineering lab (`w341941035`) | eave 11.4 m | tile hip to 19 m | 1 |
| Toilets and sheds | 2.5–4 m | | rest |

**Possibly no longer standing.** `w232805683` and `w981628183` have **no building lidar returns** in 2020.

---

## 6. Index issues found

- **Main Quad (`r35820`) is one merged footprint.** It covers about 26 numbered buildings plus Memorial Church, the Memorial Court arcades and the arch stumps.
  - Its `building:levels=5` tag is wrong: the real range is 1–3 storeys.
  - The index's flat 12.5 m height misses both the 6 m arcade ranges and the 28.6 m church crossing.
  - Memorial Church, History Corner, Language Corner, Margaret Jacks Hall and Building 160 have **no separate OSM ids**. They are described as parts above.
- **Two requested buildings are not in the core zone.** Encina Hall (`w232841906`/`915`/`954`) and the School of Law (`w232805735`) are in `south_east`.
- **"Cubberly Education Building"** is misspelled; the correct name is **Cubberley**.
- **"Memorial Hall"** is Memorial Auditorium.
- **Green Library has no single OSM id.** It is split into the "Bing Wing" (original 1919 building) and the "East Wing" (1980).
- **The Hoover Tower footprint includes the podium.** The shaft itself is only 17 × 17 m.
- **Mixed-height footprints that may be merged parts:**
  - "Moore Material Research" and "Physics and Astrophysics" each pair a low 8 m wing with a 20 m block.
  - "Packard" pairs a 9 m perimeter with a 17 m centre.
- **Index heights are badly off in several places** (the formula estimate is compared with lidar):

| Building | Index estimate | Lidar |
|---|---|---|
| Memorial Hall | 19 | 27 |
| Gilbert Hall | 16.6 | ridge 25.8 |
| Spilker | 12.9 | ridge 21.9 |
| Green Earth Sciences | 12.9 | ridge 18 |
| Mechanical Engineering TSG / Administration (tagged 1 level) | 5.3 | ridge ≈ 11 |
| Bookstore | 9.1 | ridge 11 |
| Press | 5.3 | 4.2 |

---

## Sources

- Wikipedia:
  - [Main Quad (Stanford University)](https://en.wikipedia.org/wiki/Main_Quad_(Stanford_University))
  - [Stanford Memorial Church](https://en.wikipedia.org/wiki/Stanford_Memorial_Church)
  - [Hoover Tower](https://en.wikipedia.org/wiki/Hoover_Tower)
  - [Cecil H. Green Library](https://en.wikipedia.org/wiki/Cecil_H._Green_Library)
  - [Lathrop Library](https://en.wikipedia.org/wiki/Lathrop_Library)
  - [Gates Computer Science Building](https://en.wikipedia.org/wiki/Gates_Computer_Science_Building,_Stanford)
  - [Stanford Fire Truck House](https://en.wikipedia.org/wiki/Stanford_Fire_Truck_House)
- Stanford pages:
  - [Hoover Tower (architectplanning)](https://architectplanning.stanford.edu/hoover-tower)
  - [quake06: earthquake impacts](https://quake06.stanford.edu/3-earthquake-impacts-prestige)
  - [quake06: campus structures](https://quake06.stanford.edu/campus-structures)
  - [quake06: repairing monuments](https://quake06.stanford.edu/4-repair-monuments)
  - [Stanford Magazine: Hoover Tower](https://stanfordmag.org/contents/what-you-don-t-know-about-hoover-tower)
  - [Huang Center dedication](https://engineering.stanford.edu/news/huang-center-dedicated-lauded-stanfords-engineering-anchor)
  - [Gates building (CS department)](https://www.cs.stanford.edu/about/gates-computer-science-building)
  - [GSB library history](https://gsb.stanford.edu/library/about/history)
- Other pages:
  - [Hoover Institution: Hoover Tower](https://www.hoover.org/node/90407)
  - [Stanford Daily on the Traitel Building](https://stanforddaily.com/2018/01/08/new-hoover-building-showcases-stanfords-architectural-vision/)
  - [CAW Architects: Traitel](https://archinect.com/cawarchitects/project/hoover-traitel-building-stanford-university)
  - [World-Architects: CoDa](https://world-architects.com/en/projects/view/computing-and-data-science-coda-stanford-university)
  - [VoiceMap Stanford tour: Memorial Court](https://voicemap.me/tour/palo-alto-california/art-and-architecture-in-silicon-valley-a-stanford-university-tour/sites/memorial-court)
- Data: [USGS 3DEP lidar, CA_SantaClaraCounty_2020 EPT](https://s3-us-west-2.amazonaws.com/usgs-lidar-public/CA_SantaClaraCounty_2020/ept.json) and OpenStreetMap footprints (ODbL).
