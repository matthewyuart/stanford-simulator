# Building style descriptors (Stanford map)

Research agents write one JSON file per zone: `data/styles/<zone>.json` = an array of entries.
The renderer (stanford.js) turns each entry into simplified geometry + facade shading in the Triton
style (flat colors, crisp shapes, no textures). Describe what a person *sees*, simplified to what reads
at walking distance. Prefer specific, measured values; give your best estimate when unsure and mark it.

```jsonc
{
  "id": "w123456",            // OSM id from data/building-index.json (required; one entry may list "ids": [...] for multi-part buildings)
  "name": "Green Library (Bing Wing)",
  "height_m": 18,             // eave/parapet height above ground (not including roof)
  "floors": 3,
  "roof": {
    "shape": "hip",           // hip | gable | flat | flat_parapet | mansard | dome | barrel | sawtooth | pyramidal
    "color": "#b4573a",       // red clay tile ≈ #b4573a; use real observed colors
    "pitch_deg": 25,          // for hip/gable/mansard
    "overhang_m": 0.8,
    "ridge_axis": "long"      // gable/hip ridge along the footprint's long or short side
  },
  "walls": { "color": "#d9bf93", "color_top": "#e8d4ad", "material": "sandstone|stucco|brick|concrete|glass|metal|wood" },
  "base": { "height_m": 1.2, "color": "#c4a879" },           // plinth / rusticated base band, or null
  "cornice": { "height_m": 0.6, "color": "#e9dcc0" },          // band under the eave, or null
  "windows": {
    "type": "punched",        // punched | arched | ribbon | curtain_wall | grid | slit | none
    "width_m": 1.2, "height_m": 2.0, "spacing_m": 3.4,
    "sill_m": 1.0,            // height above each floor line
    "color": "#56617c", "frame": "#e9e2d0",
    "ground_floor": "arcade"  // same | arcade | storefront | glass | none
  },
  "arcade": { "span_m": 4.6, "pier_m": 1.1, "spring_m": 3.0, "depth_m": 3.5, "where": "courtyard|street|all" },  // or null
  "accents": [ "red tile roof", "rusticated sandstone", "ivy" ],   // short phrases, for the renderer author
  "landmark": false,           // true if it deserves bespoke hand-modelling (towers, domes, mosaics)
  "landmark_notes": "",        // what makes it recognisable, with dimensions if known
  "confidence": "high|medium|low",
  "sources": [ "https://..." ]
}
```

Rules:
- Only use freely-viewable sources (Wikipedia/Wikimedia Commons, stanford.edu, architect sites, news,
  OSM, Mapillary). Do not copy data out of Google/Apple map products.
- Colors: pick a hex that matches the real material in daylight, slightly simplified.
- Unnamed buildings: describe them as *archetypes* in `data/styles/<zone>-archetypes.json` (e.g. "Row
  house, 2 floors, stucco, hip roof") with a rule to match them (by OSM building tag, size, area), rather
  than one entry each.
