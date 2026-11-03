// Every fountain on the Stanford map, built by fountains.js. The four modelled ones (on) match the hand-built pieces
// that used to live in landmarks-campus.js; the rest are OSM amenity=fountain sites (off until someone tunes them from
// photos). Tuned by hand in fountainlab.html, whose "Save to game" rewrites this file through tools/serve.py.
export default {
  "fountains": {
    "green": {
      "label": "Green Library forecourt",
      "on": true,
      "osm": null,
      "x": 172.92,
      "z": 37.27,
      "rot": 14.6,
      "basin": {
        "r": 3.3,
        "sides": 28,
        "h": 0.55,
        "lip": 0.3,
        "depth": 0.1,
        "stretch": 1
      },
      "tiers": [
        {
          "y": 2.1,
          "r": 2.1,
          "depth": 0.5,
          "foot": 0.57,
          "stem": 0.7
        }
      ],
      "spout": {
        "h": 0.7,
        "r": 0.25
      },
      "hub": {
        "r": 0,
        "h": 0
      },
      "jet": {
        "h": 0,
        "w": 0.08,
        "crown": 0
      },
      "ring": {
        "n": 0,
        "r": 1.5,
        "h": 1,
        "w": 0.05,
        "line": false
      },
      "plaza": {
        "r": 14
      },
      "seats": {
        "n": 2,
        "r": 13,
        "arc": 0.375,
        "rot": -22.5,
        "tube": 0.35,
        "h": 1.6
      },
      "claw": {
        "n": 0,
        "scale": 1,
        "spread": 1,
        "width": 1,
        "twist": 1.1,
        "curl": 1,
        "rock": 1
      },
      "col": {
        "stone": "#d8cfbd",
        "water": "#5f93a0",
        "tierWater": "#6fa4b0",
        "plaza": "#c9b8a0",
        "seat": "#d8cfbd",
        "jet": [
          "#d7e8ea",
          "#ffffff"
        ],
        "bronze": [
          "#3f5a48",
          "#7aa38c"
        ],
        "rock": "#3b4a3c"
      }
    },
    "oldUnion": {
      "label": "Old Union courtyard",
      "on": true,
      "osm": 340333961,
      "x": 16.59,
      "z": 254.06,
      "rot": 14.6,
      "basin": {
        "r": 5,
        "sides": 8,
        "h": 0.56,
        "lip": 0.4,
        "depth": 0.21,
        "stretch": 1
      },
      "tiers": [
        {
          "y": 1.75,
          "r": 1.9,
          "depth": 0.35,
          "foot": 0.21,
          "stem": 0.6
        },
        {
          "y": 2.75,
          "r": 0.9,
          "depth": 0.25,
          "foot": 0.22,
          "stem": 0.25
        }
      ],
      "spout": {
        "h": 0,
        "r": 0.2
      },
      "hub": {
        "r": 0,
        "h": 0
      },
      "jet": {
        "h": 1,
        "w": 0.1,
        "crown": 0
      },
      "ring": {
        "n": 0,
        "r": 1.5,
        "h": 1,
        "w": 0.05,
        "line": false
      },
      "plaza": {
        "r": 0
      },
      "seats": {
        "n": 0,
        "r": 10,
        "arc": 0.2,
        "rot": 0,
        "tube": 0.35,
        "h": 1.2
      },
      "claw": {
        "n": 0,
        "scale": 1,
        "spread": 1,
        "width": 1,
        "twist": 1.1,
        "curl": 1,
        "rock": 1
      },
      "col": {
        "stone": "#dcd2bd",
        "water": "#5f93a0",
        "tierWater": "#6fa4b0",
        "plaza": "#c9b8a0",
        "seat": "#d0c8b7",
        "jet": [
          "#e7f0f0",
          "#e7f0f0"
        ],
        "bronze": [
          "#3f5a48",
          "#7aa38c"
        ],
        "rock": "#3b4a3c"
      }
    },
    "claw": {
      "label": "The Claw (White Plaza)",
      "on": true,
      "osm": 6558649951,
      "x": 72,
      "z": 269,
      "rot": 0,
      "basin": {
        "r": 6.8,
        "sides": 40,
        "h": 0.45,
        "lip": 0.45,
        "depth": 0.15,
        "stretch": 1
      },
      "tiers": [],
      "spout": {
        "h": 0,
        "r": 0.2
      },
      "hub": {
        "r": 0,
        "h": 0
      },
      "jet": {
        "h": 0,
        "w": 0.08,
        "crown": 0
      },
      "ring": {
        "n": 0,
        "r": 1.5,
        "h": 1,
        "w": 0.05,
        "line": false
      },
      "plaza": {
        "r": 0
      },
      "seats": {
        "n": 4,
        "r": 10.5,
        "arc": 0.16,
        "rot": -16.2,
        "tube": 0.4,
        "h": 1.1
      },
      "claw": {
        "n": 7,
        "scale": 1,
        "spread": 1,
        "width": 1,
        "twist": 1.1,
        "curl": 1,
        "rock": 1
      },
      "col": {
        "stone": "#d3cbbb",
        "water": "#4f97a3",
        "tierWater": "#6fa4b0",
        "plaza": "#c9b8a0",
        "seat": "#cfc7b6",
        "jet": [
          "#d7e8ea",
          "#ffffff"
        ],
        "bronze": [
          "#3f5a48",
          "#7aa38c"
        ],
        "rock": "#3b4a3c"
      }
    },
    "memAud": {
      "label": "Memorial Auditorium plaza",
      "on": true,
      "osm": null,
      "x": 305,
      "z": -105,
      "rot": 0,
      "basin": {
        "r": 7.5,
        "sides": 36,
        "h": 0.5,
        "lip": 0.4,
        "depth": 0.08,
        "stretch": 1
      },
      "tiers": [],
      "spout": {
        "h": 0,
        "r": 0.2
      },
      "hub": {
        "r": 1.2,
        "h": 0.7
      },
      "jet": {
        "h": 6.5,
        "w": 0.12,
        "crown": 0.55
      },
      "ring": {
        "n": 8,
        "r": 2.6,
        "h": 2.2,
        "w": 0.07,
        "line": false
      },
      "plaza": {
        "r": 0
      },
      "seats": {
        "n": 0,
        "r": 10,
        "arc": 0.2,
        "rot": 0,
        "tube": 0.35,
        "h": 1.2
      },
      "claw": {
        "n": 0,
        "scale": 1,
        "spread": 1,
        "width": 1,
        "twist": 1.1,
        "curl": 1,
        "rock": 1
      },
      "col": {
        "stone": "#d3cbbb",
        "water": "#4f97a3",
        "tierWater": "#6fa4b0",
        "plaza": "#c9b8a0",
        "seat": "#d0c8b7",
        "jet": [
          "#d7e8ea",
          "#ffffff"
        ],
        "bronze": [
          "#3f5a48",
          "#7aa38c"
        ],
        "rock": "#3b4a3c"
      }
    },
    "quadSouth": {
      "label": "South of the Main Quad (Mech. Eng.)",
      "on": false,
      "osm": 5555953385,
      "x": -32.9,
      "z": 92.3,
      "rot": 0,
      "basin": {
        "r": 2.4,
        "sides": 24,
        "h": 0.5,
        "lip": 0.3,
        "depth": 0.12,
        "stretch": 1
      },
      "tiers": [],
      "spout": {
        "h": 0,
        "r": 0.2
      },
      "hub": {
        "r": 0,
        "h": 0
      },
      "jet": {
        "h": 1.4,
        "w": 0.08,
        "crown": 0
      },
      "ring": {
        "n": 0,
        "r": 1.5,
        "h": 1,
        "w": 0.05,
        "line": false
      },
      "plaza": {
        "r": 0
      },
      "seats": {
        "n": 0,
        "r": 10,
        "arc": 0.2,
        "rot": 0,
        "tube": 0.35,
        "h": 1.2
      },
      "claw": {
        "n": 0,
        "scale": 1,
        "spread": 1,
        "width": 1,
        "twist": 1.1,
        "curl": 1,
        "rock": 1
      },
      "col": {
        "stone": "#d6cdbb",
        "water": "#5f93a0",
        "tierWater": "#6fa4b0",
        "plaza": "#c9b8a0",
        "seat": "#d0c8b7",
        "jet": [
          "#d7e8ea",
          "#ffffff"
        ],
        "bronze": [
          "#3f5a48",
          "#7aa38c"
        ],
        "rock": "#3b4a3c"
      }
    },
    "engQuadA": {
      "label": "Engineering Quad, by Spilker",
      "on": false,
      "osm": 6334231655,
      "x": -291.5,
      "z": -126,
      "rot": 0,
      "basin": {
        "r": 2.4,
        "sides": 24,
        "h": 0.5,
        "lip": 0.3,
        "depth": 0.12,
        "stretch": 1
      },
      "tiers": [],
      "spout": {
        "h": 0,
        "r": 0.2
      },
      "hub": {
        "r": 0,
        "h": 0
      },
      "jet": {
        "h": 1.4,
        "w": 0.08,
        "crown": 0
      },
      "ring": {
        "n": 0,
        "r": 1.5,
        "h": 1,
        "w": 0.05,
        "line": false
      },
      "plaza": {
        "r": 0
      },
      "seats": {
        "n": 0,
        "r": 10,
        "arc": 0.2,
        "rot": 0,
        "tube": 0.35,
        "h": 1.2
      },
      "claw": {
        "n": 0,
        "scale": 1,
        "spread": 1,
        "width": 1,
        "twist": 1.1,
        "curl": 1,
        "rock": 1
      },
      "col": {
        "stone": "#d6cdbb",
        "water": "#5f93a0",
        "tierWater": "#6fa4b0",
        "plaza": "#c9b8a0",
        "seat": "#d0c8b7",
        "jet": [
          "#d7e8ea",
          "#ffffff"
        ],
        "bronze": [
          "#3f5a48",
          "#7aa38c"
        ],
        "rock": "#3b4a3c"
      }
    },
    "engQuadB": {
      "label": "Engineering Quad, by Huang",
      "on": false,
      "osm": 6334231656,
      "x": -312.7,
      "z": -46.5,
      "rot": 0,
      "basin": {
        "r": 2.4,
        "sides": 24,
        "h": 0.5,
        "lip": 0.3,
        "depth": 0.12,
        "stretch": 1
      },
      "tiers": [],
      "spout": {
        "h": 0,
        "r": 0.2
      },
      "hub": {
        "r": 0,
        "h": 0
      },
      "jet": {
        "h": 1.4,
        "w": 0.08,
        "crown": 0
      },
      "ring": {
        "n": 0,
        "r": 1.5,
        "h": 1,
        "w": 0.05,
        "line": false
      },
      "plaza": {
        "r": 0
      },
      "seats": {
        "n": 0,
        "r": 10,
        "arc": 0.2,
        "rot": 0,
        "tube": 0.35,
        "h": 1.2
      },
      "claw": {
        "n": 0,
        "scale": 1,
        "spread": 1,
        "width": 1,
        "twist": 1.1,
        "curl": 1,
        "rock": 1
      },
      "col": {
        "stone": "#d6cdbb",
        "water": "#5f93a0",
        "tierWater": "#6fa4b0",
        "plaza": "#c9b8a0",
        "seat": "#d0c8b7",
        "jet": [
          "#d7e8ea",
          "#ffffff"
        ],
        "bronze": [
          "#3f5a48",
          "#7aa38c"
        ],
        "rock": "#3b4a3c"
      }
    },
    "roble": {
      "label": "Roble Gym",
      "on": false,
      "osm": 12403478873,
      "x": -407.5,
      "z": 133,
      "rot": 0,
      "basin": {
        "r": 2.4,
        "sides": 24,
        "h": 0.5,
        "lip": 0.3,
        "depth": 0.12,
        "stretch": 1
      },
      "tiers": [],
      "spout": {
        "h": 0,
        "r": 0.2
      },
      "hub": {
        "r": 0,
        "h": 0
      },
      "jet": {
        "h": 1.4,
        "w": 0.08,
        "crown": 0
      },
      "ring": {
        "n": 0,
        "r": 1.5,
        "h": 1,
        "w": 0.05,
        "line": false
      },
      "plaza": {
        "r": 0
      },
      "seats": {
        "n": 0,
        "r": 10,
        "arc": 0.2,
        "rot": 0,
        "tube": 0.35,
        "h": 1.2
      },
      "claw": {
        "n": 0,
        "scale": 1,
        "spread": 1,
        "width": 1,
        "twist": 1.1,
        "curl": 1,
        "rock": 1
      },
      "col": {
        "stone": "#d6cdbb",
        "water": "#5f93a0",
        "tierWater": "#6fa4b0",
        "plaza": "#c9b8a0",
        "seat": "#d0c8b7",
        "jet": [
          "#d7e8ea",
          "#ffffff"
        ],
        "bronze": [
          "#3f5a48",
          "#7aa38c"
        ],
        "rock": "#3b4a3c"
      }
    },
    "ventura": {
      "label": "Ventura Hall",
      "on": false,
      "osm": 12403478872,
      "x": -780.7,
      "z": -315,
      "rot": 0,
      "basin": {
        "r": 2.4,
        "sides": 24,
        "h": 0.5,
        "lip": 0.3,
        "depth": 0.12,
        "stretch": 1
      },
      "tiers": [],
      "spout": {
        "h": 0,
        "r": 0.2
      },
      "hub": {
        "r": 0,
        "h": 0
      },
      "jet": {
        "h": 1.4,
        "w": 0.08,
        "crown": 0
      },
      "ring": {
        "n": 0,
        "r": 1.5,
        "h": 1,
        "w": 0.05,
        "line": false
      },
      "plaza": {
        "r": 0
      },
      "seats": {
        "n": 0,
        "r": 10,
        "arc": 0.2,
        "rot": 0,
        "tube": 0.35,
        "h": 1.2
      },
      "claw": {
        "n": 0,
        "scale": 1,
        "spread": 1,
        "width": 1,
        "twist": 1.1,
        "curl": 1,
        "rock": 1
      },
      "col": {
        "stone": "#d6cdbb",
        "water": "#5f93a0",
        "tierWater": "#6fa4b0",
        "plaza": "#c9b8a0",
        "seat": "#d0c8b7",
        "jet": [
          "#d7e8ea",
          "#ffffff"
        ],
        "bronze": [
          "#3f5a48",
          "#7aa38c"
        ],
        "rock": "#3b4a3c"
      }
    },
    "hospitalRow": {
      "label": "Hospital garden jet row",
      "on": false,
      "osm": 14078263381,
      "x": -538.45,
      "z": -675.7,
      "rot": 105,
      "basin": {
        "r": 1.2,
        "sides": 4,
        "h": 0.5,
        "lip": 0.25,
        "depth": 0.12,
        "stretch": 7.5
      },
      "tiers": [],
      "spout": {
        "h": 0,
        "r": 0.2
      },
      "hub": {
        "r": 0,
        "h": 0
      },
      "jet": {
        "h": 0,
        "w": 0.08,
        "crown": 0
      },
      "ring": {
        "n": 10,
        "r": 5.8,
        "h": 1.2,
        "w": 0.05,
        "line": true
      },
      "plaza": {
        "r": 0
      },
      "seats": {
        "n": 0,
        "r": 10,
        "arc": 0.2,
        "rot": 0,
        "tube": 0.35,
        "h": 1.2
      },
      "claw": {
        "n": 0,
        "scale": 1,
        "spread": 1,
        "width": 1,
        "twist": 1.1,
        "curl": 1,
        "rock": 1
      },
      "col": {
        "stone": "#d6cdbb",
        "water": "#5f93a0",
        "tierWater": "#6fa4b0",
        "plaza": "#c9b8a0",
        "seat": "#d0c8b7",
        "jet": [
          "#d7e8ea",
          "#ffffff"
        ],
        "bronze": [
          "#3f5a48",
          "#7aa38c"
        ],
        "rock": "#3b4a3c"
      }
    },
    "hospitalA": {
      "label": "Hospital garden, north",
      "on": false,
      "osm": 14078263103,
      "x": -526.4,
      "z": -666.4,
      "rot": 0,
      "basin": {
        "r": 2.4,
        "sides": 24,
        "h": 0.5,
        "lip": 0.3,
        "depth": 0.12,
        "stretch": 1
      },
      "tiers": [],
      "spout": {
        "h": 0,
        "r": 0.2
      },
      "hub": {
        "r": 0,
        "h": 0
      },
      "jet": {
        "h": 1.4,
        "w": 0.08,
        "crown": 0
      },
      "ring": {
        "n": 0,
        "r": 1.5,
        "h": 1,
        "w": 0.05,
        "line": false
      },
      "plaza": {
        "r": 0
      },
      "seats": {
        "n": 0,
        "r": 10,
        "arc": 0.2,
        "rot": 0,
        "tube": 0.35,
        "h": 1.2
      },
      "claw": {
        "n": 0,
        "scale": 1,
        "spread": 1,
        "width": 1,
        "twist": 1.1,
        "curl": 1,
        "rock": 1
      },
      "col": {
        "stone": "#d6cdbb",
        "water": "#5f93a0",
        "tierWater": "#6fa4b0",
        "plaza": "#c9b8a0",
        "seat": "#d0c8b7",
        "jet": [
          "#d7e8ea",
          "#ffffff"
        ],
        "bronze": [
          "#3f5a48",
          "#7aa38c"
        ],
        "rock": "#3b4a3c"
      }
    },
    "hospitalB": {
      "label": "Hospital garden, east",
      "on": false,
      "osm": 14078263104,
      "x": -520.2,
      "z": -673.8,
      "rot": 0,
      "basin": {
        "r": 2.4,
        "sides": 24,
        "h": 0.5,
        "lip": 0.3,
        "depth": 0.12,
        "stretch": 1
      },
      "tiers": [],
      "spout": {
        "h": 0,
        "r": 0.2
      },
      "hub": {
        "r": 0,
        "h": 0
      },
      "jet": {
        "h": 1.4,
        "w": 0.08,
        "crown": 0
      },
      "ring": {
        "n": 0,
        "r": 1.5,
        "h": 1,
        "w": 0.05,
        "line": false
      },
      "plaza": {
        "r": 0
      },
      "seats": {
        "n": 0,
        "r": 10,
        "arc": 0.2,
        "rot": 0,
        "tube": 0.35,
        "h": 1.2
      },
      "claw": {
        "n": 0,
        "scale": 1,
        "spread": 1,
        "width": 1,
        "twist": 1.1,
        "curl": 1,
        "rock": 1
      },
      "col": {
        "stone": "#d6cdbb",
        "water": "#5f93a0",
        "tierWater": "#6fa4b0",
        "plaza": "#c9b8a0",
        "seat": "#d0c8b7",
        "jet": [
          "#d7e8ea",
          "#ffffff"
        ],
        "bronze": [
          "#3f5a48",
          "#7aa38c"
        ],
        "rock": "#3b4a3c"
      }
    },
    "hospitalC": {
      "label": "Hospital garden, centre",
      "on": false,
      "osm": 14078263105,
      "x": -531.8,
      "z": -674.6,
      "rot": 0,
      "basin": {
        "r": 2.4,
        "sides": 24,
        "h": 0.5,
        "lip": 0.3,
        "depth": 0.12,
        "stretch": 1
      },
      "tiers": [],
      "spout": {
        "h": 0,
        "r": 0.2
      },
      "hub": {
        "r": 0,
        "h": 0
      },
      "jet": {
        "h": 1.4,
        "w": 0.08,
        "crown": 0
      },
      "ring": {
        "n": 0,
        "r": 1.5,
        "h": 1,
        "w": 0.05,
        "line": false
      },
      "plaza": {
        "r": 0
      },
      "seats": {
        "n": 0,
        "r": 10,
        "arc": 0.2,
        "rot": 0,
        "tube": 0.35,
        "h": 1.2
      },
      "claw": {
        "n": 0,
        "scale": 1,
        "spread": 1,
        "width": 1,
        "twist": 1.1,
        "curl": 1,
        "rock": 1
      },
      "col": {
        "stone": "#d6cdbb",
        "water": "#5f93a0",
        "tierWater": "#6fa4b0",
        "plaza": "#c9b8a0",
        "seat": "#d0c8b7",
        "jet": [
          "#d7e8ea",
          "#ffffff"
        ],
        "bronze": [
          "#3f5a48",
          "#7aa38c"
        ],
        "rock": "#3b4a3c"
      }
    },
    "pasteur": {
      "label": "Pasteur Drive (hospital)",
      "on": false,
      "osm": 14078263319,
      "x": -702,
      "z": -752.5,
      "rot": 0,
      "basin": {
        "r": 2.4,
        "sides": 24,
        "h": 0.5,
        "lip": 0.3,
        "depth": 0.12,
        "stretch": 1
      },
      "tiers": [],
      "spout": {
        "h": 0,
        "r": 0.2
      },
      "hub": {
        "r": 0,
        "h": 0
      },
      "jet": {
        "h": 1.4,
        "w": 0.08,
        "crown": 0
      },
      "ring": {
        "n": 0,
        "r": 1.5,
        "h": 1,
        "w": 0.05,
        "line": false
      },
      "plaza": {
        "r": 0
      },
      "seats": {
        "n": 0,
        "r": 10,
        "arc": 0.2,
        "rot": 0,
        "tube": 0.35,
        "h": 1.2
      },
      "claw": {
        "n": 0,
        "scale": 1,
        "spread": 1,
        "width": 1,
        "twist": 1.1,
        "curl": 1,
        "rock": 1
      },
      "col": {
        "stone": "#d6cdbb",
        "water": "#5f93a0",
        "tierWater": "#6fa4b0",
        "plaza": "#c9b8a0",
        "seat": "#d0c8b7",
        "jet": [
          "#d7e8ea",
          "#ffffff"
        ],
        "bronze": [
          "#3f5a48",
          "#7aa38c"
        ],
        "rock": "#3b4a3c"
      }
    },
    "branner": {
      "label": "Branner Fountain",
      "on": false,
      "osm": 14223751100,
      "x": 640.4,
      "z": 243,
      "rot": 0,
      "basin": {
        "r": 2.4,
        "sides": 24,
        "h": 0.5,
        "lip": 0.3,
        "depth": 0.12,
        "stretch": 1
      },
      "tiers": [],
      "spout": {
        "h": 0,
        "r": 0.2
      },
      "hub": {
        "r": 0,
        "h": 0
      },
      "jet": {
        "h": 1.4,
        "w": 0.08,
        "crown": 0
      },
      "ring": {
        "n": 0,
        "r": 1.5,
        "h": 1,
        "w": 0.05,
        "line": false
      },
      "plaza": {
        "r": 0
      },
      "seats": {
        "n": 0,
        "r": 10,
        "arc": 0.2,
        "rot": 0,
        "tube": 0.35,
        "h": 1.2
      },
      "claw": {
        "n": 0,
        "scale": 1,
        "spread": 1,
        "width": 1,
        "twist": 1.1,
        "curl": 1,
        "rock": 1
      },
      "col": {
        "stone": "#d6cdbb",
        "water": "#5f93a0",
        "tierWater": "#6fa4b0",
        "plaza": "#c9b8a0",
        "seat": "#d0c8b7",
        "jet": [
          "#d7e8ea",
          "#ffffff"
        ],
        "bronze": [
          "#3f5a48",
          "#7aa38c"
        ],
        "rock": "#3b4a3c"
      }
    }
  }
};
