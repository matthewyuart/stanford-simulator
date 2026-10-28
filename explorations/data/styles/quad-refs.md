# Main Quad, Memorial Church, Hoover Tower: photo references

These are the references the quad landmark agent used for `landmarks-quad.js`. They were viewed only, never copied
into the project. Commons file names are given so the photos can be found again at
`https://commons.wikimedia.org/wiki/File:<name>`.

## Plan and heights (measured)

- **OSM `r35820`**, re-expressed in the quad frame. The outer ring, the court hole, the four light wells and the two
  front yards give the plan of every range. The corner coordinates are used directly in `landmarks-quad.js`.
- **USGS 3DEP 2020 LiDAR** class-6 returns, rasterised in the quad frame (98th percentile = ridge, edge band = eave).
  Per-part results:

| Part | Eave (m) | Ridge (m) |
|---|---|---|
| Inner north strip (E ±11..88, N 36.6..44.5) | ~6.2 | 9.6-10.2 |
| North blocks behind it | 6.2-6.5 | 11.4-12.0 |
| Main gate pavilion | 6.6 | 10.7 |
| Memorial Court side ranges | 6.0 | 9.1-10.2 |
| Front range: 1-storey link by the stumps (E ±14..27) | 6.5 | 10.8 |
| Front range: 2-storey (E ±27..57) | ~11 | 17-19 |
| Front range: big block, Bldg 160 (E) and Jordan Hall (W) (E ±57..110) | ~13 | 21.2 |
| Front range: corner (E ±110..142) and corner wing | ~11 | 16.5-17 |
| Inner and outer side ranges | 6.2-6.5 | 11.2-12.1 |
| Gatehouses over the E/W passages | 14.7 | 17.7 |
| South strip and blocks | 6.2-7 | 9-12 |
| SE/SW back blocks | ~11 | 16.4-17.1 |
| Church nave / crossing / transept | 16.5 | 21.4 / 27.6 / 21.3 |
| Hoover Tower dome returns | | 84.5 (centre at world 285.0, -23.6) |

## Photos

| Commons file | What it shows | Used for |
|---|---|---|
| `Stanford_Oval_May_2011_panorama.jpg` (10800 px) | The whole front from the Oval | Front silhouette: the stumps flanking the court mouth, the 1-storey 3-arch links, the 2-storey blocks, the big Jordan Hall / Bldg 160 blocks, the corner blocks. Through the court: the gabled main-gate pavilion with the church mosaic above it. |
| `Stanford University Main Quad May 2011 001.jpg` | East front looking east, Hoover behind | Continuous ground-floor arcade on the Oval face; upper floor of grouped windows with transoms; deep eaves with a dark soffit; low-pitch hips. |
| `Stanford University Main Quad May 2011 002.jpg`, `005.jpg` | West front, Jordan Hall | 5.5-6 m arch bays on the big block; groups of 4 tall windows plus a transom row; string course; statues of Agassiz and Humboldt; a balustrade with urns at the lawn edge. |
| `Stanford University Main Quad May 2011 006.jpg` | A gatehouse tower | Square tower with one big arch (about 7 m span, crown about 8 m), a string course, a blind-arcade frieze of about 15 small arches under a hipped tile cap. Arcade roofs at 6 m either side. |
| `GENERAL VIEW OF WEST ARCADE ... HABS CAL,43-STANF,10-7.tif` | Inner Quad west arcade | Round arches on single round columns with carved capitals and square plinths; rock-faced voussoirs; a gabled pavilion with a big corner arch; rosettes in the spandrels. |
| `LONG VIEW WITHIN SOUTH ARCADE ... HABS CAL,43-STANF,10-20.tif` | Walking under the arcade | Walkway about 4 m deep; flat boarded timber ceiling with transverse beams at about 5.2 m; smooth dressed intrados; columns about 0.55 m across; back wall of rock-faced stone with deep-set windows. |
| `Stanford University Memorial Court - side view 2014-05-19.JPG` | Memorial Court side arcade | Arch pitch about 3.8 m, spring about 2.9 m; hip roof with eave about 6 m continuous over the arcade; prominent voussoir rings. |
| `Memorial Court Stanford.jpg` | Memorial Court looking south | Main-gate pavilion: gable to the court, a big central arch and two smaller side arches, a medallion. Side arcades turn the corner. The church crossing roof and cross are behind. |
| `Memorial Court, Stanford University.jpg` (pre-1906 postcard) | The court before the quake | Confirms the pavilion, the side arcades and the exposed rafters under the eaves. |
| `Stanford Memorial Church facade - Stanford University, Palo Alto, California.jpg` | The church front, straight on | Three portals in line with the south arcade (centre larger); porch cornice at about 7.5 m; the organ-loft round-headed window flanked by triplets; the gable mosaic from about 12.5 m to the apex; a Celtic cross; the arcade roofs meeting the facade; a round turret behind each corner. |
| `Stanford University Main Quad - 7 June 2009.jpg` (aerial) | The whole Quad from the north | Separate hip-roofed blocks joined by the continuous inner arcade; the church cross plan with its hipped crossing and apsidal transepts; round raised planters with palms; pale buff court paving. |
| `Hoover Tower Stanford November 2012 001.jpg` | The tower from the Quad, and its top in detail | Shaft faces divided into 3 bays by vertical strips; paired small arched windows under arch recesses near the top of the shaft; a belfry with 2 tall arched openings per face and stepped corner piers; a chamfered attic; a tiled dome (about 0.54 × its width high); an octagonal lantern with slit openings, an ogee cap and a ball. |
| `Hoover Tower east face.JPG` | The shaft from the base | Vertical channels, small square windows, and the arched entrance in the podium. |
| `Hoover Tower, Stanford, California 01.jpg`, `Hoover Tower 2023 01.jpg`, `Hoover Tower 2023 02.jpg` | Shaft and belfry, close and from the Oval | Very few openings: per face, 3 shallow recessed bays with arched heads (a pair of round-headed windows in each head), one column of about 6 small slits up the centre bay, and 2 small squares over the centre arch. Slightly battered shaft on a base block with a sloped water table. Belfry: a chamfered square with one tall grilled arch per main face between fluted piers, a medallion above, a narrower arch on each chamfer, and stepped pinnacles at the shaft corners in front of the chamfers. Greyer buff than the Quad sandstone. |

## Known differences

- The court paving in the aerial photo is pale buff/pink. The ground paint (in stanford.js, not this module) uses
  terracotta.
- The Burghers of Calais are stanford.js props, not this module.

## Hoover Tower: measured sources (refinement pass 2)

- **USGS 3DEP 2020 LiDAR, full EPT density**: `python3 -P tools/lidar_fetch.py --box 252,-55,314,7`, then decoded into the
  tower frame (campus grid, centred on the dome returns at world 285.0, −23.6). Ground at the tower is 25.53 m NAVD88.
  - Podium: wings 6.67 m over ±19 m (square on the shaft, about 1.2 m east of the OSM outline); terrace block 9.85 m over
    ±13 m; base block 13.9 m over ±9.7 m.
  - Entrance block: 11.8 m, ±6.9 m. Frontispiece ±4.9 m out to z −23.2. Raised pavilion ±4.3 m, eave 13.6 m, peak 15.3 m.
  - Shaft: ±8.4 m. Cornice ledge 56.4–56.8 m. Belfry plinth 58.5–59.8 m.
  - Belfry: walls at 7.25 m with fluted piers out to 7.95 m between ±1.25 and ±3.5 m along each face; corners chamfered
    on x + z = 10.75; top 67.0–68.0 m.
  - Pinnacles: centred at (±6.6, ±6.6), about 2.2 m square, peak 63.7 m.
  - Drum: octagonal, apothem 6.95 m, top 69.8 m.
  - Dome: about r 6.3 m, crown 77.85 m.
  - Lantern: r 1.65 m, cap tip 84.5 m.
- **Bakewell & Brown, "Hoover War Library" elevation**, 1/16" = 1'-0", in the sheet "[Hoover Tower in Comparison to Other
  Towers]" (`https://purl.stanford.edu/rg068rv5406`, IIIF full res 600 dpi = 37.5 px/ft). It is a pre-1941 scheme: the
  belfry has three arches per face and pineapple finials, unlike the built tower. Its EL 193 and EL 222 marks match the
  LiDAR belfry floor and cornice.
  - Used for: shaft 54.1 ft wide at EL 60–100, narrowing to 52.9 ft at EL 180; bays 9.35 ft wide at ±15.3 ft; arch crowns
    175 ft; string course 168.6–169.5 ft; paired windows 156.4–166.4 ft; square and slit heights.
  - Entrance portal: archivolt r 12.4 ft; opening 13 ft wide; impost 19.8 ft, scaled ×0.9 to the LiDAR parapet;
    columns at ±7.7 ft.
- **Ernest J. Kump Associates, "Hoover Tower Grille Work" M145**, 3/4" = 1'-0", 1965 (`https://purl.stanford.edu/xy932ms3040`):
  - Belfry arch opening: 8'-0" wide, 19'-2" from sill to crown. The scale is checked against the 6 ft figure on the sheet.
  - Plan: the fluted pier masses either side of the arch, and the grille set in a curved recess.
