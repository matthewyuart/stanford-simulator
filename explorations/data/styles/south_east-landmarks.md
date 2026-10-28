# South/East campus landmarks: modelling notes

Coordinates are in the project's local frame: metres, +x east, +z south, origin at Main Quad. I got them by fitting a
linear lat/lon → x/z transform to `building-index.json` (residual well under 1 m) and running it over OSM geometry in
`stanford-osm.json`. Footprint sizes are minimum-area oriented boxes of those OSM polygons. Where I quote LiDAR, it is the project's
USGS 3DEP 2020 bake in `data/lidar/buildings.json` (heights above local ground). Other heights are estimates and are
marked (est).

The campus grid is rotated in this frame. Palm Drive, Main Quad and most athletics buildings sit at about 47.8° (or
−132.2°, which is the same line) from +x, so long axes run NW–SE in true compass terms.

> **Zone note:** Stanford Stadium, Avery Aquatic Center and Frost Amphitheater lie north-east of Main Quad (z < −240).
> In `building-index.json` they are in the **north_west** zone, not south_east. Frost is not a building in the index
> at all. I describe them here because the brief asked for them. Maples Pavilion is in this zone.

---

## 1. Stanford Stadium (2006 rebuild): `r18564360` (index zone: north_west)

**Position:** outer footprint centroid (782, −768). The field/pitch polygon (`w1356169600`) is centred at (797, −789),
measures 129.9 × 69.0 m (playing field `w175928719`: 110 × 48.8 m) and runs along 47.8°, i.e. NW–SE.
The outer footprint is 201 × 178 m oriented the same way, with an area of about 31,300 m², which matches OSM.

**What it is:** a rectangular, two-deck concrete and steel stadium (Hoover & Associates; ~50,424 seats; no running
track) rebuilt in 2006 inside the landscaped earthen oval of the 1921 stadium. From outside you mostly see a **grassy,
planted berm** with stairs up to the concourse. The steel upper decks rise above that berm on the sidelines.

**Section (est):**

| element | elevation rel. surrounding grade |
|---|---|
| playing surface (natural grass, `#4f8a3a`, white lines) | **−8.8 m** (documented: 29 ft below grade) |
| lower bowl: continuous ring of concrete rakes, buff concrete `#d8cdb4` | from −8.0 up to ≈ +1 m |
| lower/mid concourse ring, top of earthen berm | ≈ +1 to +6 m (est) |
| sideline upper decks: steel beams on concrete columns, aluminium risers | rear rim ≈ **+18.5 m** (LiDAR median of roof-class returns 18.6 m) |
| press box: 3 levels on top of one sideline upper deck (west side, est), 7 suites, rooftop club | roof ≈ **+30 m** (LiDAR max 30.1 m) |
| end zones: lower bowl only (22 rows), with Daktronics video boards on frames | board top ≈ +15 m (est) |

**Seating:** 43 rows on the sides, 22 on the ends and 30 below the skybox. Upper-deck treads are a uniform 30 in
(0.76 m), so use 0.76 m treads with a ~0.45–0.5 m rise. The upper decks hold about 29,000 seats on silver aluminium
bleachers (`#b9bdbf`). The lower bowl has cardinal seats (`#8c1d26`; colour is medium-confidence).

**Materials and colours:** unpainted steel and silver railings ("industrial chic"), with grey steel at `#8e9396`. Columns
are concrete (`#cfc8ba`). Berm faces are lawn or shrubs (`#5f7f45`), ringed with tall eucalyptus and pines (`#3f5a3a`).
The north end has plain unornamented arches. A ribbon board circles the fascia, and there are twin HD boards at the ends.

**Modelling recipe:**
1. Cut a rounded-rectangle pit of 130 × 69 m to −8.8 m for the field.
2. Loft the lower bowl as stepped terraces out to an oval of about 185 × 160 m.
3. Wrap it in a grass berm torus whose outer toe meets the 201 × 178 m footprint.
4. Add two straight steel-truss upper decks, each about 120 m long and 30 m deep (est), on the long sides only.
5. Add a 3-storey glass-and-metal press-box bar, about 100 × 12 m (est), on the west deck.

Sources: https://en.wikipedia.org/wiki/Stanford_Stadium · https://newballpark.org/2006/09/24/how-to-build-a-nice-stadium-on-the-cheap/ · OSM geometry. Confidence: **medium** (heights low).

---

## 2. Frost Amphitheater: no index entry (OSM shows a stage roof `w31705901` and lawn `leisure=bleachers` polygons)

**Position:** Wikipedia gives 37.43056, −122.16583, which maps to (386, −349). That sits next to Bing Concert Hall
(356, −523) and the Alumni Center.

**What it is:** a sunken, tree-ringed **grass bowl** (1937, landscape architect Leslie Kiler; capacity about 8,000;
the site with its trees covers roughly 20 acres). It was renovated in 2019 by Fisher Dachs and others. The renovation
added a permanent **stage canopy**, a back-of-house building screened behind the stage wall, a tunnel through the
berm, and two **wood-clad** restroom buildings.

**Layout (from OSM):** the axis runs N–S in the local frame. The **stage is at the south end** and the audience bowl
rises to the north.

| part | OSM | box | centre |
|---|---|---|---|
| stage canopy / roof | `w31705901` (`building=roof`) | 35.9 × 25.3 m | (375, −340) |
| back-of-house pavilions (1 storey) | `w1302912205`, `w1302912206` | 4 × 9 m, 6 × 10 m | (368, −316), (386, −317) |
| lower lawn terraces (front) | `w1302912257` | 59 × 26 m | (374, −368) |
| main lawn bowl | `w1302912256` | 58 × 73 m | (372, −405) |
| rear lawn lip | `w1302912259` | ≈ 31 × 13 m | (397, −465) |

**Section (est):** the stage deck sits about 1.2 m above the front lawn. The front lawn is about −4 m below
surrounding grade. Lawn terraces rise in 8–10 broad grass steps (each about 0.5 m high and 4–6 m deep) to the rim at
about +2 m. The bowl's oval rim is about 120 m (N–S) × 100 m (E–W).

The stage canopy is a thin, flat, dark roof plane (`#3d3f42`) about 12–14 m above the stage, on slender columns. The
stage back wall is a solid buff concrete or plaster wall (`#d5cbb6`), about 8 m high. Restrooms are cedar-clad boxes
(`#9a7454`).

**Landscape:** bright lawn (`#6c9a45`) with a few paved ADA cross-aisles (`#cfc7b6`). Dense tall trees, mainly
redwood, eucalyptus and pine (`#35503a`, height 25–35 m), ring the whole rim. Leave the bowl open to the sky. The
**ring of trees is the identity**.

Sources: https://en.wikipedia.org/wiki/Frost_Amphitheater · https://fisherdachs.com/portfolio/stanford-university-frost-amphitheater/ · https://sfcv.org/music-news/frost-amphitheater-returns-as-a-fully-refurbished-concert-venue · OSM. Confidence: **medium** for plan, **low** for heights.

---

## 3. Maples Pavilion: `w232715640` (south_east)

**Position:** centroid (857, −236). Oriented box **101.4 × 80.7 m** at 47.8°, area 7,210 m².

**What it is:** John Carl Warnecke's 1969 basketball arena (7,233 seats), renovated in 2004 for about $26–30M with a
new covered concourse, a centre-hung scoreboard and a new lower bowl. The roof is a **steel space frame anchored at
the four corners**, which gives column-free sightlines. The seating rakes are **reinforced-concrete cantilevers**, and
the outside expresses them as stepped shelter. The **upper walls are clad in Cor-Ten steel** weathered to rust; the
1969 AISC award cited this as an abstract nod to the red tile roofs.

**Massing** (LiDAR: flat roof, median 13.9 m, max 16.1 m):
- **Plinth:** 0 to 6 m. Pale board-formed concrete (`#cfc8ba`). Each long face steps outward in 2–3 ledges, about
  1.5 m each, following the seating rakes underneath. These ledges shelter the entrances. The 2004 glazed concourse
  storefront (`#6f8798`, dark mullions) is tucked under the ledges.
- **Cor-Ten band:** 6 m to the roof edge at about 14 m. Flat panels in rust (`#8b4a2b`), darker toward the top (`#7a3f25`), with no
  windows. A slight vertical panel seam every 3 m reads well.
- **Corners:** make the four corners about 0.5 m proud as solid piers, since the roof frame lands there.
- **Roof:** flat at about 14 m, about 1 m fascia, light grey membrane (`#8d8a84`), with HVAC boxes and a slight crown to about 16 m.

Neighbours are Arrillaga Gym (`w232715629`, NE side) and the Ford Center and Burnham Pavilion to the west.

Sources: https://en.wikipedia.org/wiki/Maples_Pavilion · https://pcad.lib.washington.edu/building/6833 · https://gostanford.com/news/2003/08/08/athletics-news-234. Confidence: **medium**.

---

## 4. Avery Aquatic Center (index: `w232715573` "Avery Competition Pool", zone north_west)

**Position:** centroid (807, −426). OSM polygon is 73.6 × 64.9 m at −132.4° (the same grid). The Arrillaga Family
Sports Center (`w232715571`, 100 × 63 m, centroid (760, −323)) is the locker and office building to its NW. Taube
Tennis (707, −360) is to the west.

> **Index issue:** `w232715573` is tagged `building=yes` with `est_height_m` of 18.2. **It is an outdoor pool deck and
> should be extruded to 0 m** (water at about −0.1 m, deck at 0, coping +0.1).

**What it is:** an outdoor complex from 1972 (deGuerre Pools), later expanded. It has four basins:

| basin | size | depth | notes |
|---|---|---|---|
| **Avery Stadium Pool** (competition) | ≈ 37 × 20.3 m | 3.4–4.3 m (11–14 ft) | 1 m and 3 m springboards at the south end |
| **Maas Diving Center** | 25 × 17 m | 5.5 m (18 ft) | **concrete dive tower**: platforms at 1, 3, 5, 7.5 (or 6) and 10 m |
| **Belardi Pool** (training) | 50 m × 25 yd (or 25 m) | | |
| **Baker Recreation Pool** | 50 m × 25 yd | 1.4–2.6 m | |

**Model:**
- Water `#3e9fcf`, with dark lane lines `#1f4e7a` every 2.5 m along the long axis.
- Deck pale concrete `#dcd6c9`, with a cardinal-red accent band `#8c1d26` at the coping (est).
- Grandstand: aluminium bleachers (`#b9bdbf`) along one long side of the stadium pool, about 12 rows, about 6 m high,
  under a slim shade canopy (est).
- **Dive tower:** a board-formed concrete frame, 10.5 m high (LiDAR max inside the polygon is 12.3 m, which fits a 10 m platform with rails or canopy). Platforms are about 2.5 m wide and stagger back toward
  the top, with stairs up the rear and blue (`#2f6da0`) non-slip platform faces. Place it at the diving well's
  deep-end edge.
- Scoreboard pylons at the pool ends (est).

Sources: https://gostanford.com/facilities/avery-aquatic-center · https://www.swimmersguide.com/locations/5866 · OSM. Confidence: **medium** for basins, **low** for the stand.

---

## 5. Roble Hall: `w232805733` (south_east)

**Position:** centroid (−388, 353). Oriented box **106.5 × 45 m**, 2,870 m². It is on the NE shore of Lake Lagunita.

**What it is:** George W. Kelham's 1917–18 women's dormitory (Beaux-Arts with Spanish/Mediterranean detail) and the
oldest Stanford dorm still in use. It is built of hollow clay tile with a stucco skin. It was seismically retrofitted
in 1987–89 and survived Loma Prieta. Kelham planned two H-plans side by side, but **only one H was built**. The wings
are A, B and Centre, plus a later semi-attached C wing.

**Massing (est):**
- Three storeys over a raised base. Eave at about 12.5 m.
- **Red clay tile hip roofs** (`#b4573a`), pitch about 26°, overhang 0.8 m, with separate hips on each bar of the H.
- Walls of warm cream-buff stucco (`#e5d4b2`), slightly paler toward the top (`#ecdec3`). A rusticated-looking base
  band about 1.2 m high (`#cdb894`). A thin cream cornice band (`#efe4cc`).
- Regular punched windows: about 1.0 × 1.8 m at 2.6 m spacing, dark sash with white frames.
- **Arched central entrance** in the cross-bar of the H, with a small balustraded terrace.
- **Ivy** (`#4f6b3a`) climbs much of the lower walls on the courtyard and lake sides. Paint irregular dark-green
  patches up to the second floor.

Sources: https://en.wikipedia.org/wiki/Roble_Hall · https://pcad.lib.washington.edu/building/16153/ · Stanford Report centennial (2018). Confidence: **medium**.

---

## 6. Florence Moore Hall ("FloMo"): `r3126352` (south_east)

**Position:** centroid (−137, 594). Outer multipolygon **156 × 107 m** with an inner courtyard of about 35 × 33 m
centred at (−140, 577). It sits on a gentle hillside SE of Lake Lagunita.

> **Index issue:** OSM tags this as `building=retail`. It is a dormitory.

**What it is:** Milton Pflueger's 1956 women's dorm. It has **seven three-storey houses** (Alondra, Cardenal, Faisan,
Gavilan, Loro, Mirlo and Paloma, all Spanish bird names) organised around a central **dining hall and courtyard**. The
houses connect at ground level through the dining hall. Catwalks between upper floors were removed in 2013. Rooms are
known for wall-to-wall windows.

**Massing (est):**
- Seven slab houses, each about 40–55 × 13–15 m, arranged in a loose pinwheel around the central single-storey dining
  pavilion (flat or low roof, glazed, about 5 m).
- Each house: three storeys, roof at about 10–11 m. LiDAR reads the complex as **flat-roofed** (max 11.0 m), so use a
  flat roof with a thin, slightly projecting fascia rather than tile. Walls are smooth cream stucco (`#ece4d2`).
- Fenestration is **horizontal: near-continuous window bands per floor** (ribbon windows, 1.6 m tall) with thin
  stucco spandrels. That banding is what separates FloMo from the punched-window Mission dorms.
- Open stair towers at the slab ends. Lawn terraces step down the slope between houses.

Sources: https://en.wikipedia.org/wiki/Florence_Moore_Hall · https://en.wikipedia.org/wiki/Stanford_University_student_housing. Confidence: **medium** (roof form from LiDAR).

---

## 7. Other distinctive south/east housing

### Schwab Residential Center + Jack McDonald Hall (GSB): `r17859516`, `w561917008`
Outer footprint 104.5 × 115.5 m centred at (736, 100), with an inner courtyard of 23 × 23 m at (731, 81). Jack McDonald
Hall (opened 2016 as Highland Hall) is at (579, 52). Unnamed `w1302742384` and `w561917009` look like further wings.

Schwab is a **Ricardo Legorreta** design (1997–98, with The Steinberg Group). It has 3–4 storeys, about 12–13 m to the eave. LiDAR shows **~26° pitched
roofs** (max 16.6–17.4 m), so cap the blocks with hips; red tile is assumed. Stucco blocks are each painted one saturated
colour:
- terracotta-orange `#c96a3f`
- magenta-pink `#c2457a`
- ochre-yellow `#e0a53a`
- violet `#6c4f8f`
- cobalt-blue `#2f5d9a` on courtyard walls

Windows are small, deep, square holes. There are tall blank wall planes, slotted towers and pergolas, five courtyards
(one with **36 palms in a grid**) and a fountain pool with a waterfall. Use the colour change between blocks; it is the
whole identity. Confidence: **medium** (colours from photos and descriptions, not a published palette).

### Escondido Village Graduate Residences (EVGR A–D): `w688574367`, `w688574371`, `w688574375`, `w688574382`
These are four precast-concrete buildings from 2020 (KSH Architects; Clark Pacific precast). Footprints are about
111 × 132 m (A), 134 × 87 m (B), 131 × 88 m (C) and 88 × 106 m (D). Each building is split into 4–5 seismically
separate structures, and the wings step **10 / 8 / 6 storeys**.

LiDAR (April 2020) shows **hipped roofs at about 31°** whose ridges reach about 41 m, which matches the OSM height of
41 m. Use a 10-storey eave at about 30.5 m plus a hip roof; red tile is assumed.

Facade: warm-beige precast `#ddcfb6` with a strict square window grid and a darker two-storey base (`#b9a383`) with
glazed lounges. Between B and C there is a 3-storey steel amenity pavilion (EVGR Pub, `w1434714696`).

### Lucie Stern Hall and Wilbur Hall (1948–55, Spencer & Ambrose, design principal Alton Lee)
- **Stern** (`r22862`): 143 × 112 m. Eight rectangular halls around enclosed courtyards.
- **Wilbur** (houses `w30775913` and others): eight 3-storey houses around a central dining pavilion (unnamed
  `w31711622`, 2,849 m²).

Both are the stripped-modern break from sandstone and arches. Use long, plain **cream stucco** slabs with horizontal window bands and open stair towers at the slab ends.
LiDAR splits the roofs:
- **Stern:** flat roofs, top about 10.9 m.
- **Wilbur houses:** low red-tile gables at about 18°, ridge about 10.4 m, eave about 7.5–8 m.
Confidence: **medium**.

### Encina Hall: `w232841906` W, `w232841915` Centre, `w232841954` E
This is one ~150 m east–west building. The centre block is 61 × 42 m and the two wings are mirror images of about
46 × 18 m. It dates from 1891 (Shepley, Rutan & Coolidge, modelled on a hotel at Lake Silvaplana). It is **four storeys
of rusticated buff sandstone** (`#d4b98a`) with a red clay tile hip roof (about 31°) and small dormers. LiDAR puts the
eave at about 14–15 m and the ridge at about 20 m.

### The Knoll: `w232805659`
Louis C. Mullgardt's 1917–18 former president's house, now CCRMA. Footprint 56 × 32 m. Three storeys of cream stucco
under red tile, in a Spanish Baroque/Gothic manner, with **wings at obtuse angles** wrapping the hilltop and an ornate
carved central entry.

### William H. Neukom Building (Law): `w166892958`
Ennead (2011). Footprint 65 × 58 m. Four 3-storey wings **pinwheel** around an elevated faculty garden. Walls are honed
warm **French limestone** (`#e3d6bb`). There are glass bridges between the wings, a **drum rotunda** at the entry
(about 14 m diameter, est) and a vine-covered wood-and-steel trellis with an oculus.

### Denning House (Knight-Hennessy): `w936563698`
Ennead (2018). Footprint 54.5 × 27 m. Two storeys of **cypress board cladding** (`#b39470`) with a fully glazed upper
floor under a thin, deep-overhang flat roof, set in a live-oak grove at the lake edge. It has a sloping boardwalk
entry.

---

## 8. Lake Lagunita (landscape): `w1357657104`

Centroid (−528, 589). Oriented box 443 × 366 m. Polygon area is about 117,500 m² by my shoelace calculation.

It is a **seasonal dry lake**:
- Most of the year it is a tan or golden grass basin (`#c8b27a` in summer, `#8fa35a` in winter) with vernal-pool
  patches.
- It only holds shallow water (up to about 1 m; `#6f8f9a`) after wet winters such as January 2023.
- The diversion dam was removed in 2019.

Model a basin about 1.5–2 m deep with gently sloping banks. A 1.4 km perimeter path (`#d8c9a6`) runs around it, lined
with oaks and eucalyptus. Roble is on its NE shore, Denning House and the Lomita houses are on its east side, and FloMo
is to the SE.

Sources: https://en.wikipedia.org/wiki/Lake_Lagunita · OSM.
