# LiDAR bake: real building heights, bare-earth terrain, trees

## Source
- **USGS 3DEP lidar point cloud, project `CA_SantaClaraCounty_2020`** (public domain), read as Entwine Point Tiles from
  the public AWS bucket: `https://s3-us-west-2.amazonaws.com/usgs-lidar-public/CA_SantaClaraCounty_2020/ept.json`
  (170 G points county-wide; QL1-class density, classified).
- **Acquisition dates:** the points over Stanford have GPS times from **13–14 April 2020**. Anything built or demolished
  after that is not reflected.
- **Classes used:** 2 = ground (DTM), 6 = building (roofs), 3/4/5 = low/medium/high vegetation (trees),
  1 = unclassified (fallback roofs only). 7 and 18 (noise) and withheld points are dropped.
- **Coverage:** the tiles cover the whole old-DEM bbox (37.395–37.442 N, 122.192–122.148 W) with no empty 10 m cells,
  including the strip north of San Francisquito Creek (San Mateo County). Other datasets checked and not needed:
  `ARRA-CA_SanFranCoast_2010` (older, sparser), `CA_AlamedaCo_2_2021` (only touches the far north edge),
  `USGS_LPC_CA_WestCoastElNinoUTM10_2016` (coastal only).
- **Density:** we fetch EPT octree depth ≤ 9 (859 nodes, 346 MB of LAZ), which gives **~1.6 pts/m²** over 20 km².
  The full resolution is depth 11. Note that EPT samples in 3D, so tall buildings and trees also keep many facade or
  trunk returns, which `lidar_buildings.py` strips out.

## CRS handling
- The EPT is stored in **EPSG:3857** (Web Mercator, WGS84) horizontally. Each point goes through inverse spherical Mercator
  to lat/lon, then through the same equirectangular projection as `tools/build_stanford.py`
  (`LAT0, LON0 = 37.42740, -122.17020`, `x = (lon-LON0)*111320*cos(LAT0)`, `z = -(lat-LAT0)*110574`).
  The code is in `lidar_common.py`.
- The source LAS was NAD83(2011) / CA zone 3 (US ft). Entwine reprojected it to 3857 without a NAD83→WGS84 datum shift
  (about 1 m). A cross-correlation of building-class returns against the OSM footprints finds a best offset of
  ≤ 1 m (dx ≈ −1..0, dz ≈ 0), so **no shift is applied**.
- **Vertical:** Z is **metres, NAVD88 (GEOID18) orthometric height**. Entwine converted it from the source US survey
  feet (the source bounds and the EPT bounds agree in metres).

## Outputs (`data/lidar/`)
| file | content |
|---|---|
| `dtm.bin` + `dtm.json` | Bare-earth grid, **2 m**, x −1400..1600, z −1600..1400 (1501×1501). Float32 LE, row-major, rows along +z: `v[j*nx+i]` is at `(x0+i*d, z0+j*d)`. Absolute NAVD88 m. 75.8 % of cells are measured directly (mean of ground returns, with 3 m spikes removed against a 5×5 median). The rest (under buildings and dense canopy) is linearly interpolated (Delaunay). |
| `dtm_outer.bin` + `.json` | The same at **10 m** over the whole old-DEM bbox (x −1920..1950, z −1610..3580), for far terrain. |
| `buildings.json` | `{osm id: {ground, h_eave, h_max, h_median, roof, ridge_deg, pitch_deg, n_pts, cover, src}}` for all 1,124 buildings. Field definitions are in the header of `lidar_buildings.py`. |
| `trees.json` | `[[x, z, height_m, crown_radius_m], ...]`: 32,748 trees ≥ 4 m inside the 2 m DTM extent. |
| `groves.json` | Closed-canopy patches ≥ 1 ha: centroid, bbox, area, cover, p90 top height, tree count. |

**Datum vs the old scene.** At the world origin (Main Quad courtyard) the LiDAR ground is **27.38 m** NAVD88.
The old `stanford.json` `ground` is 32.22 m, so the new terrain is 4.84 m lower there. Over the whole 2 m extent,
new − old has a mean of −2.2 m, a median of −2.4 m, an RMS of 3.8 m and a 5th–95th percentile range of −6.6 to +2.8 m.
The old 60 m DEM was smooth and biased high. To keep "origin ground = 0" in the scene, subtract
`dtm.json.origin_ground` (27.38) from the DTM values and from `buildings[*].ground`.

### buildings.json notes
- `ground` is the median DTM elevation along the footprint outline. `h_*` are measured above that ground. Use
  `ground + h_max` for the absolute top.
- Roof returns are the class-6 points inside the outer ring and outside any inner rings, cut to the "roof skin":
  each point must be within 1.2 m of the highest return in its 1.5 m cell. Points near the outline that sit more than
  3 m below the local 3×3 top are dropped as facade returns. If a footprint has fewer than 3 class-6 points, class-1
  points more than 2 m above ground are used instead (`src: "class1"`, 25 buildings). 17 buildings have no returns
  (`src: "none"`, all heights null): Clark Auditorium and small sheds or structures under canopy.
- `roof` comes from PCA normals of 2.5 m neighbourhoods. The result is `flat` when ≥ 65 % of planar points slope less
  than 12°. It is `pitched` when ≥ 50 % slope 15–60° and the slope azimuths cluster into 2 directions (gable) or
  4 directions (hip). Anything else is `complex`. The counts are 545 pitched, 322 flat, 226 complex.
- `ridge_deg` is the compass bearing of the ridge line in [0,180): 0 means a N–S ridge, 90 an E–W ridge.
  Most campus roofs read ~15° or ~105°, which is the rotated campus grid.
- `cover` is roof returns per m² of footprint, typically 0.5–0.9. A value **< 0.25** means low confidence: below-grade
  structures (OSM `building=stadium` with `height=0`, the loading dock), or the stadium, whose footprint is mostly the open bowl.

### Big groves (from `groves.json`, canopy ≥ 4 m over ≥ 60 % of each 20 m cell)
- **Stanford Arboretum**, north of the Main Quad on both sides of Palm Drive. It splits into several patches:
  6.5 ha around (−14, −972) with p90 tops of 33 m, 4.1 ha around (515, −763) east toward Bing and the stadium with
  42 m tops (tall eucalyptus), and 2.5 ha at (668, −1233) by El Camino with 42 m tops.
- **San Francisquito Creek riparian corridor** along the NW edge: 6.0 ha at (−1120, −1082) with 38 m tops, and
  2.3 ha at (−699, −1516).
- **Oak woodland south of the Row / Lagunita foothills**: 8.5 ha at (−131, 1014) with 29 m tops. The largest single patch.
- **Golf course and driving range west of Junipero Serra**: 7.3 ha at (−1023, 666). The lowest canopy (18 m), mainly oaks.
- West campus near AOERC: 4.0 ha at (−704, 89), 32 m tops.
- **Stadium eucalyptus ring**: 2.7 ha around the bowl at (785, −849).

## Re-running
Run from the project root. Use Python ≥ 3.11 with `pip3 install --user "laspy[lazrs]" numpy scipy matplotlib`.
`-P` keeps the cwd off `sys.path`, which matters because the downloaded data is untrusted.
```
python3 -P tools/lidar_fetch.py            # resumable; skips finished nodes, re-fetches .part files (~2 min, 346 MB)
python3 -P tools/lidar_fetch.py --dry      # just list the nodes/points it would fetch
python3 -P tools/lidar_points.py           # LAZ -> data/lidar/raw/points.npz (world x,z, NAVD88 h, class, returns)
python3 -P tools/lidar_dtm.py              # -> dtm.bin/json, dtm_outer.bin/json (+ prints old-vs-new comparison)
python3 -P tools/lidar_buildings.py        # -> buildings.json
python3 -P tools/lidar_trees.py            # -> trees.json, groves.json
```
`lidar_fetch.py` defaults to depth 9 everywhere, which is what the shipped bake used. `--core-depth 10` gives about
4.9 pts/m² inside the 2 m extent, but it is about 850 MB. If you use it, re-run the remaining steps afterwards.
`--box x0,z0,x1,z1` fetches one small box at full depth into `raw/ept/laz_hi/` for spot checks. That box data is not
used by the bake.
`data/lidar/raw/` (about 820 MB including the 490 MB `points.npz` cache) is git-ignored and can be deleted after baking.
