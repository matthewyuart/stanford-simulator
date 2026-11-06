# Campus landmarks outside the Main Quad: modelling references

Owner: campus landmark agent (`landmarks-campus.js`). Coordinates are local metres (+x east, +z south, origin = Main
Quad courtyard). Most buildings sit on the rotated campus grid, so each landmark is modelled in a **frame** whose
`u` axis runs along 14.6° from +x (the grid) and `v` across it (+v ≈ south). Heights are above the building's graded
ground.

**Method.** Massing comes from the USGS 3DEP 2020 LiDAR point cache (`data/lidar/raw/points.npz`, classes 1 and 6),
rendered as rotated top-down height maps (DSM, 0.5–1 m cells) per building with the OSM outline overlaid. These were
throw-away scratch images, not project data. Facade details, colours and proportions come from the photos listed
below, viewed in the browser, plus Google Maps satellite for roof colour and plan. Nothing was downloaded into the
project.

---

## 1. Green Library and Meyer Green

> **Rebuilt 2026-11-05** in `src/green-library.js`. Its bay layout and heights come from HABS CA-2613 sheets 15 and 16 (measured
> elevations, on Commons), which supersede the massing and East Wing notes below where they differ. Bars: eave 16, ridge ~20.
> North side is reading-room arches, south side is book-stack groups.

### Bing Wing (`w232805680`; Bakewell & Brown, 1919)
**Photos**
- Commons "Stanford University Green Library Bing Wing.jpg": the west front, seen frontally.
- Commons "Cecil H. Green Library´s Bing Wing … 01.jpg": oblique, with Hoover Tower to the left.
- Commons "Bing Wing, Green Library facade 1.jpg": the entrance bay in close-up.

**LiDAR massing (frame origin (245, 70); the west front is at u ≈ −57)**
- **Front pavilion:** u −57…−20, v −29…+2, so 31 m wide and 37 m deep. Eave ~20.5 m, tile hip ridge 25.7 m.
- **Flanking wings:** v −42…−29 and v +2…+17, eave ~15.5 m, each with its own tile hip.
- **"Transept" bars:** north v −37…−29.5 (~17.5 m) and south v +3…+10.5 (~17 m).
- **Rotunda:** a domed drum at (u −13, v −12), r ≈ 5 m, top ≈ 25 m.
- **Body:** eave ~13.4 m, low tile hip.

**West front (the recognisable face)**
- **Bays:** 3 bays between rusticated piers. Corner piers are 2.4 m, the piers between bays 2.0 m, and each bay 7.4 m.
- **Ground floor:** a recessed loggia 5.9 m high. Each bay has a free column at its centre plus engaged columns at
  the piers, and paired oak doors at the back.
- **Above the loggia:** two blind arches and a carved medallion, then a sill cornice.
- **Main windows:** a two-storey round-arched window about 5.4 × 8 m, with a light glazing grid of 3 lights and a
  transom.
- **Attic:** a gallery of about 7 small arches per bay.
- **Eave:** deep, with a dark soffit line.
- **Colours:** sandstone `#d9bf91`, trim `#eadbb8`, tile `#b4573a`.
- **Forecourt:** a round plaza with a two-tier basin fountain on the pavilion axis (~20 m out), ringed by curved
  stone seat walls.

### East Wing (`w232805660`; 1980)
**Photos:** Commons "Green Library Stanford University.jpg" and "Stanford University (2018) - 38.jpg".

- **Material:** pale buff precast `#dccfb3`.
- **Windows:** deep bands of dark ribbon windows; the upper floors are cantilevered and stepped.
- **Ground floor:** glazed, with the "CECIL H. GREEN LIBRARY" lettering over the entry.
- **Roof:** a thin tile hip over a recessed top floor.
- **LiDAR:** eave 12.45 m, ridge 17.6 m.

### Meyer Green
- A 2.45-acre domed lawn south of the East Wing.
- It is painted from OSM by the ground system. The photos show a round stone-rimmed seating disc at its north edge,
  which is **not yet modelled**.

---

## 2. White Plaza

### Old Union (`w30775809`; 1915–22)
**Photos:** Commons "Old Union Stanford April 2013.jpg" (dusk) and "Stanford University (2018) - 31.jpg" (day).

**Massing (frame origin (−2, 258); LiDAR)**
- **Main bar:** north–south, u −28…−16, v −35…+2. Eave 11 m, ridge ~14 m.
- **East wing:** u −16…+1, v −15…−2. It ends in a **gable on the courtyard**, 13 m wide.
- **Twin towers:** square, 4.4 m, at the gable corners. Each has a shaft, an arched belfry, an octagonal drum and a
  tile dome, up to ~19.5–20.5 m.

**Gable facade**
- Three bays of windows on each floor.
- An ornate central entrance: pilasters, a balcony and an entablature.
- An oculus in the gable.
- A round-arched ground floor.

**Courtyard**
- One-storey round-arched arcades, ~4.8 m high under tile lean-tos, along the west and south sides.
- An octagonal basin with a two-tier fountain on the gable axis, ~16 m out.
- Canary palms (from the tree system).

**Colours:** cream stucco `#e7d6ad`.

### The Clock Tower (`w232805683` is its pergola footprint)
**Sources**
- Commons "Clock tower at Stanford University.JPG".
- Wikipedia: 1983, a Kimball gift, the 1901 Seth Thomas clock and chimes from MemChu's lost steeple, at Lasuen ×
  Escondido Malls.

**LiDAR**
- The tower is ~3.6 m square and 14.6 m tall, centred at (118.5, 158.4).
- A 3.5 m pergola runs ~17 m south along its east side, with a short stub to the west.

**Form**
- A buff concrete shaft.
- A dark glass-walled mechanism room at the foot.
- Clock dials of ~1.6 m on all 4 faces, just under an open belfry with the bells in shadow.
- A thin projecting cap.

### Tresidder Memorial Union (`w26252222`; 1962)
**Sources**
- Commons "Tresidder Memorial Union outside.jpg": the CoHo walk, looking north along the east front.
- Commons "Tressider Memorial Union.jpg", "Stanford Jazz Workshop 20220715 - 1.jpg": the bend, the spiral stair, mustard walls.
- Commons "Stanford Campus Bike Shop outdoor service during the pandemic.jpg", "Tresidder Union Stanford April 2013.jpg": south and north ends.
- tresidder.stanford.edu "2023.06.stanfordstudentspaces-8": stone circle, steps, pots. CAW Architects "Outdoor Dining" (red tables, since replaced).
- Yelp photo QlMuMH-fOFx5Pu_Z8tvkPw: west court, court stair, string lights, heaters. Stanford Campus Tour image, Foursquare photo, studentaffairs "tresidder-union_1": terrace, low walls, steps.
- Stanford Daily 2022-10-16 (photo and text), Stanford Report: The Arbor. PCAD: architects, patio.
- Esri imagery: plan, roof shapes, umbrella positions. It shows white umbrellas; ground photos agree.

**Description**
- Low and two-storey: LiDAR eave 8.75 m, max 12.2 m.
- Shallow **red tile gables** on dark outriggers: a bent spine, a north wing, a hipped south wing round a mechanical well.
- An external upper gallery with steel pickets and ochre posts oversails the ground floor on folded cream soffits.
- Glass that peaks between concrete piers, mustard plaster, red banners with a white head.
- "The Arbor" here is the student bar in Tresidder's west courtyard, not the Arboretum.
- The red market umbrellas in "Stanford University red umbrellas.jpg" are at Florence Moore, per the Commons description, not Tresidder.

### Stanford Bookstore (`w232805686`)
- Buff stucco with storefront glass.
- A low tile hip: LiDAR eave ~6.5 m (median 6.4), max 10.9 m.
- An entry canopy on the White Plaza (west) side.
- No good photo was found on Commons. The form is inferred from the LiDAR and the satellite roof colour.

### The Claw (White Memorial Fountain)
**Photo:** Commons "Stanford University (2018) - 33.jpg".

- Flat **blade-like fins**, not tubes: welded bronze with **verdigris green** patina (`#3f5a48` → `#7aa38c`).
- The fins spiral up from a gnarled base. The tallest is hooked at ~4.9 m.
- They stand in a 13.6 m round pool with a low pale concrete rim.
- Four curved concrete benches stand outside the pool.

---

## 3. Memorial Auditorium and Cubberley

### Memorial Auditorium ("Memorial Hall" `w232805722`; 1937)
**Photo:** Commons "Stanford Memorial Auditorium.jpg", the south front with the fountain.

**LiDAR (frame origin (325, −172))**
- **Fly tower:** u −15…14, v −35…−15. Eave ~21.5 m, hip peak **27 m**.
- **Auditorium and central front block:** ~17–18 m.
- **Side lobby wings:** ~12.5 m.
- **Backstage wings:** ~9 m.

**Front**
- One **great round-arched portal** (~8 m wide, ~11 m high) in a projecting frame under a small tile gable.
- Lower wings with tile hips and small tile-roofed porches either side.
- Buff stucco `#e0cca4`.

**Plaza fountain:** at (305, −105). A round basin r 7.5 m, a high central jet and a ring of small jets.

### Cubberley (`w232805663`; 1938)
**Photo:** behind the Clock Tower in the clock photo.

- Three storeys of buff stucco on an E plan, with tile hips.
- LiDAR: eave 11.5 m. A raised west entrance block (~17.8 m) faces Lasuen Mall and carries a three-arch entry.

---

## 4. Science and Engineering Quad (frame origin (−360, −170))

**Sources:** Commons "Jen-Hsun Huang Engineering Center in 2016.jpg" and "… Center 1.jpg", plus Google satellite.

### Huang Engineering Center and Spilker
- **Huang bar:** u −12.6…58.9, v 107.8…138.6. Eave 16.7 m, tile hip ridge 23.8 m.
- **Spilker:** u −11.8…59.2, v −6.5…24.4. Same heights.
- **Material:** sandstone-tone precast `#d8c193`.
- **Quad faces:** an arcaded ground floor and a top-floor loggia of round arches.

### Huang rotunda (Coupa)
- **Plan:** an elongated octagon from the OSM ring, about 29 × 26 m, flat-roofed at ~17 m.
- **Walls:** pale **limestone ashlar** `#e6dfcf`.
- **Wide faces:** glass bays with bronze frames, a **corten-red balcony** slab at level 2, and a **big arched
  loggia** with a railing on the top floor.

### Quad edges
- Freestanding stone-pier arcades with pale fabric canopies: LiDAR strips ~4–5 m high at v 27–31 and v 102–106.
- The quad itself is paved with round tree planters (satellite). The ground paint currently shows lawn.

### Neighbours
- **Gates:** buff stucco `#dcc59b`, steep tile hip (ridge 25 m), rusticated base, arcaded ground floor.
- **Packard:** 14 m flat, curtain wall, a raised central atrium volume, and a trabeated pier arcade on the south.
- **Y2E2:** sandstone with grid windows, glazed ground floor and tile hip.
- **Allen and Shriram:** left to the generic pipeline.

---

## 5. Arts district

### Bing Concert Hall (`w205182889`; Ennead 2013)
**Photo:** Commons "Bing concert hall at Stanford University.JPG".

**Drum**
- LiDAR: an ellipse 56 × 36 m centred (362, −515), aligned with the world axes.
- The rim is at 19–21 m and **highest to the west**.
- **Photo:** the drum is **several overlapping curved shells with vertical stepped seams**, pale ochre (`#cdb489` →
  `#e2cfa8`), with a paler top band.

**Lobby**
- One storey, about 7 m, of glass curtain wall with thin light mullions.
- A **thin pale roof plane** oversails ~3 m on slender white posts.

**Other parts:** a back-of-house shoulder on the north (~10.5 m) and the Bing Studio box at the north-west (~8.6 m).

### Cantor Arts Center (`r12236339`; 1894 Leland Stanford Jr. Museum)
**Photo:** Commons "Iris & B. Gerald Cantor Center for Visual Arts, Stanford, California - 20060728.jpg".

**Front (frame origin (−40, −619); the east front at u ≈ 9.5–12.7)**
- **Central pavilion:** 25.6 m wide, projecting 3.2 m.
- **Portico:** **4 Ionic columns in antis** (Ø ~1.1 m, ~12 m) on a 1.7 m podium with a broad flight of steps and two
  white statues on the cheek plinths.
- **Above the columns:** a deep entablature with the inscription "LELAND STANFORD JUNIOR MUSEUM", a cornice, then a
  stepped attic to ~20 m.
- **Wings:** blind buff walls `#d9c69c` with slit windows and colourful Salviati mosaic panels, cornice ~14–15 m.
- **End pavilions:** project ~1.5 m.

### Rodin Sculpture Garden
- **Gates of Hell** at (−32, −555), facing west: a bronze frame 4 × 6.35 m with the Thinker in the tympanum and the
  Three Shades on top.
- About 18 bronzes on low stone plinths are laid out west of the Gates. Their positions are deterministic, not
  surveyed.

---

## 6. Clark Center (`w158630340`; Foster + Partners 2003)
**Photo:** Commons "Stanford Clark Center with round plaza.jpg".

**Plan**
- A horseshoe of three curved wings around a **pear-shaped courtyard** open to the north. The OSM neck between the
  plaza and the north court is only ~7 m.
- Roof ~17 m (LiDAR).

**Walls**
- **Outer walls:** limestone `#dccdb0` with tall windows.
- **Courtyard side:** undulating glass with **continuous balconies at both upper levels**. They have
  **terracotta-red slab edges and soffits** (confirmed on the photo) and light railings.
- **Roof and stairs:** slender red posts carry the oversailing roof, which has a red fascia. There are red external
  stairs (not modelled).

**Round plaza** over the sunken auditorium: a paved disc, a glazed ring and two curved limestone seat walls.

---

## 7. Second wave (campus landmark agent 2)

**Method additions.** Two throw-away scratch tools (not in the project): a rotated DSM renderer that subtracts the
DTM (`data/lidar/dtm.bin`) from the class 1/6 returns, so heights are above local ground even on slopes, and a
footprint decomposer that rasterises an OSM ring in a frame, extracts the largest rectangles greedily and measures
LiDAR eave (p20) and top (p97) per rectangle. Its output is pasted as `{ c, deg, rects: [[u0,u1,v0,v1,eave,top]], rest }`
tables (WILBUR, STERN, LAGCT in the module) and built by `massing()`.

### Lathrop Library (`w232805685`; former GSB South, 1966)
- **Photos:** Commons "Lathrop Library 1.jpg" (east side), "Lathrop Library 2.jpg" (west stair); Google Maps place photos
  (west front on axis with the bronze; glass wedge skylight in the lower court).
- **Look:** warm buff concrete; a mid block of two window bands (groups of four between piers, small slots in the
  spandrels) lifted on mushroom columns over a canted soffit; lower wings with one band over a heavy parapet; deep cream
  eaves on rafters; black-framed glazing below; steel rails with planters on the deck; chevron steps, a landing and a
  central flight; pipe-tile wall on the brick walk.
- **Levels (LiDAR, above the building's ground):** lower court and sunken walk 0; west plaza +1.3; landing +2.26; decks +4.4.
- **Plan (LiDAR + Esri z20, frame (254, −200), 14.6°):** north wing u −27.5…24.5, v −52.7…−7.5, eave 12.7, tile ring to a flat
  membrane at 16, terrace east of it to u 29; mid block u −21.8…10.5, v −7.5…26.3, eave 15.4, plateau 20, light well
  u −9…−2, v −4…21; south wing u −28.1…29.9, v 23.8…53.9, two open courts; open skylight court u 13…22, v −3…19, deck ring round it.
  OSM's footprint wrongly closes the court (its east wall is at u 15).
- **Inferred:** breezeway width (v 4…12), east stair position, passage under the deck from photo 1's view only, north and south
  elevations, court floors. The bronze's identity and exact form are not sourced.

### Littlefield passage (Lasuen Mall; OSM way 694397329, `tunnel=building_passage`)
- **Photos:** Google Maps place photos (arch on axis; north and courtyard faces; pergola), Commons "No Golf Carts, Littlefield Center".
- **Look:** cream cast stone, stepped arch rings with "LITTLEFIELD MANAGEMENT CENTER", barrel vault, columns on plinths, potted
  agaves, dark paver mats on cream stone, three-part window over the arch with brown spandrels; bollards with a white band.
- **Sizes are estimated from the photos against the LiDAR eave:** inner arch width 5.4 m, crown 6.2 m. A sign in the photos says
  "NO BIKES"; OSM tags the way `bicycle=yes`.

### Littlefield Center (`w232805717`)
- **Photo:** Commons "No Golf Carts, Littlefield Center, Stanford University.jpg" (massive square buff columns).
- **LiDAR (frame (235, −324)):** a U open to the south, eave ~15; corner pavilions at both north corners to ~23–24 (pyramid hips).

### Law School (`w232805735`; Crown Quadrangle, 1975)
- **Photo:** Commons "Stanford Law School building.jpg": heavy board-marked concrete piers proud of deep,
  full-height glazed bays, a thick fascia, red tile hip.
- **LiDAR (frame (215, 370)):** west block u −62.6…−34.1 eave ~15; connector u −34…−3, v −9.6…4.8 eave ~8.6;
  east block u −3…55.4 eave ~17, hip to ~23.

### Arrillaga Family Dining Commons (`w333374283`; 2014)
- **Photos:** Commons "Arrillaga Family Dining Commons summer event.jpg", "Power outage (…) - 1.jpg".
- **Look:** two tall storeys of warm beige stucco `#e1cfad` with tan pilasters `#c7a983`, a glazed entrance under a deep
  portico (palms either side), a second-floor terrace with red umbrellas.
- **LiDAR (frame (539, 219)):** eave ~10.4; two hipped bars north and south to ~14.5 with a lower terrace between.

### Florence Moore Hall (`r3126352`; 1956)
- **Photos:** Commons "Stanford Florence Moore Hall 01.jpg" (entrance: peach stucco, tan pilaster strips, iron
  balcony over an open breezeway, low tile hip) and "… 02.jpg" (dark timber decks and stairs in the court).
- **LiDAR:** seven three-storey wings (eave ~8.5–9, ridge ~11.5) radiate from a one-storey commons (~4.5) round a court.
  The wings are quads taken straight from the OSM ring (frame (−139, 593), 14.6°).

### Wilbur (8 houses + dining) and Stern (`r22862`)
- **Photos:** Commons "Wilbur Hall Stanford University.jpg", "Stanford Wilbur May 2011.jpg", "Stern Hall Stanford University.jpg".
- **Wilbur LiDAR:** each house is a three-storey slab (eave ~8.6, shallow tile hip to ~10.4) plus a one-storey lounge
  wing (~4–6); the central dining hall ~5.5–8.
- **Stern:** mostly two storeys (~6.6) with three-storey bars on the east and west ends (~8.2); the rebuilt east bars
  have terracotta-red cladding (photo). Flat roofs.

### Roble Hall (`w232805733`; 1918) and Lagunita Court (1934 / 2016)
- **Roble photos:** Commons "View of Roble Hall.jpg", "Roble Hall at Stanford University on August 16 2022.jpg": tan
  stucco under a blanket of ivy, white sashes, a central round-arched doorway with a balcony. LiDAR eave ~11.8, ridge ~15.5
  (frame 29.1°).
- **Ivy technique:** overlay quads 4 cm proud of each wall that carry the same facade-shader window layout
  (u from the parent edge's first bay), so windows show through the leaves; heights random-walk bay to bay, with
  leafy scallops on top.
- **Lagunita Court photos:** Commons "Lagunita Court Stanford January 2013.jpg", "Lagunita Court - panoramio.jpg":
  two-storey yellow-cream stucco `#ecd6a6`, tile gables, arched windows with iron balconettes and green awnings
  (Ujamaa), brick-edged garden courts. LiDAR bars eave ~7.5–8.6, ridges ~10–12.

### The Row (40 houses, ids in `ROW_IDS`)
- **Sources:** `south_east.json` and `south_east-archetypes.json` (row_house variants: brown shingle, stucco + tile,
  white Tudor/Colonial, 1970s timber); Commons HABS "Dunn-Bacon House, 565 Mayfield Avenue"; Commons
  "Student groups--fraternities and sororities, Kappa Alpha Theta, Phi chapter.jpg".
- **Rules:** the style kind follows the research (wood → Craftsman or 1970s, red tile → Spanish, pale + grey roof →
  Colonial/Tudor), and about 1 in 5 is re-rolled for variety; wall, roof, trim and door colours are seeded per id.
  Eave from LiDAR (`h_eave`, or `h_max − 3.4` for complex roofs), clamped 4.6–9.6.
- **Every house** gets a porch on the edge facing its street (Mayfield Ave, Campus Drive East, Santa Ynez, Lagunita Dr
  polylines in the module): white columns with a balustrade or pediment (Colonial), tapered posts on stone piers under
  a gable (Craftsman), a steep entry hood plus half-timbering (Tudor), a three-arch loggia plus iron balconette
  (Spanish), or a thin canopy (1970s). It also gets a front door, a cross gable on the street front, and a chimney on
  a side edge.

### Café patios
- **Photo:** Commons "Stanford University red umbrellas.jpg": deep red market umbrellas over teak tables.
- **Placement:** round the Coupa kiosk by Green Library (285, 132), on the plaza side of Tresidder (around (−28, 335)),
  in FloMo's court, and on the AFDC terrace.

### First-wave fixes
- **Allen and Shriram:** Shriram follows Commons "Shriram Center, Stanford University.jpg": pale limestone ashlar with
  coursing lines, a round-arched ground-floor arcade, red-brown frames and a deep dark eave. Allen is buff stucco
  with a tile hip and an arcaded base.
- **Huang rotunda:** warmer ashlar coursing every 1.25 m, a darker plinth, proud corner piers with a gradient (Commons
  "Jen-Hsun Huang Engineering Center 1.jpg").
- **Bing lobby:** panes 3.3 m wide with 0.15 m mullions.
- **Clark:** red external stairs at both courtyard arms, two flights each (0 → 5.3 → 10.6).
- **Fountains on slopes:** basins sit on the lowest terrain under their rim.

## Not done or uncertain
- **Encina:** there are no dormers.
- **Row houses:** no photo was matched per house; the kinds are inferred. Bay windows and dormers are not modelled.
- **Lathrop:** the light well and the deep recess of the pilotis are approximate.
- **Stern:** no good exterior photo; the cladding split is a guess.
- **SEQ ground:** the paving is a request to the main session (AGENTS-REQUESTS), not a mesh.
- **Bookstore:** no photo was verified.
- **Cantor:** the 1999 wing is a quiet extrusion only.
