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
        "depth": 0.07,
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
      "label": "Tanner Fountain (Hoover Tower / Memorial Auditorium)",
      "on": true,
      "osm": null,
      "x": 305.6,
      "z": -104.6,
      "rot": 14.6,
      "level": -2.42,
      "basin": {
        "r": 6.5,
        "sides": 40,
        "h": 0.75,
        "lip": 0.6,
        "depth": 0.1,
        "stretch": 1
      },
      "tiers": [],
      "spout": {
        "h": 0,
        "r": 0.2
      },
      "hub": {
        "r": 2.4,
        "h": 1.05
      },
      "jet": {
        "h": 0,
        "w": 0.12,
        "crown": 0
      },
      "ring": {
        "n": 5,
        "r": 1.75,
        "h": 8.6,
        "w": 0.62,
        "line": false,
        "kind": "plume",
        "hs": [1, 0.72, 0.9, 0.62, 0.84]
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
        "stone": "#d6cfbf",
        "wall": ["#7d7768", "#c4bca9", 0, 0.75],
        "water": "#2a68b8",
        "tierWater": "#6fa4b0",
        "plaza": "#c9b8a0",
        "seat": "#d0c8b7",
        "jet": [
          "#dcebf0",
          "#ffffff"
        ],
        "bronze": [
          "#3f5a48",
          "#7aa38c"
        ],
        "rock": "#3b4a3c"
      }
    },
    "terman": {
      "label": "Terman Fountain (Terman Park)",
      "on": true,
      "osm": null,
      "x": -285.6,
      "z": 162.9,
      "rot": 14.6,
      "level": 2.02,
      "basin": {
        "r": 5.728,
        "sides": 4,
        "h": 0.35,
        "lip": 0.636,
        "depth": 0.05,
        "stretch": 4.826,
        "ripple": {
          "deep": "#2b4a68",
          "mid": "#477392",
          "hi": "#8cb9d4",
          "foam": "#e4f4ff",
          "glint": "#c6e2f2",
          "glints": 150
        }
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
        "w": 0.12,
        "crown": 0
      },
      "ring": {
        "n": 4,
        "r": 15,
        "h": 1.75,
        "w": 0.42,
        "line": true,
        "kind": "bubbler",
        "hs": [1, 0.86, 0.96, 0.9]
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
        "stone": "#a2a8ac",
        "water": "#477392",
        "tierWater": "#6fa4b0",
        "plaza": "#c9b8a0",
        "seat": "#d0c8b7",
        "jet": [
          "#c6e2f4",
          "#eef8ff"
        ],
        "bronze": [
          "#3f5a48",
          "#7aa38c"
        ],
        "rock": "#3b4a3c"
      }
    },
    "redHoop": {
      "label": "Red Hoop Fountain (Green Library east entrance, by Coupa)",
      "on": true,
      "osm": null,
      "x": 247.3,
      "z": 110.8,
      "rot": 14.6,
      "level": -0.6,
      "basin": {
        "r": 4.808,
        "sides": 4,
        "h": 0,
        "lip": 0.495,
        "depth": 0.12,
        "wade": 0.3,
        "stretch": 1,
        "ripple": {
          "deep": "#1d3446",
          "mid": "#2c4d63",
          "hi": "#7c9fb2",
          "foam": "#f2f7f8",
          "glint": "#b9d3e0",
          "glints": 120,
          "fine": 0.2
        }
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
        "w": 0.1,
        "crown": 0
      },
      "ring": {
        "n": 0,
        "r": 0,
        "h": 0,
        "w": 0.1,
        "line": false
      },
      "hoop": {
        "r": 3,
        "y": 2.95,
        "tube": 0.15,
        "legs": [-90, -125],
        "strands": 160,
        "w": 0.022,
        "spots": 30,
        "foam": 0.3
      },
      "terrace": {
        "rise": 0.18,
        "n": [6, 4, 2, 6],
        "tread": [0.65, 0.45, 0.78, 0.76],
        "apron": {
          "w": [2.5, 2.5, 2.5, 2.5],
          "col": ["#86ad55", "#c9c1af", "#86ad55", "#86ad55"]
        }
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
        "stone": "#d3ccbc",
        "water": "#2c4d63",
        "tierWater": "#6fa4b0",
        "plaza": "#c9b8a0",
        "seat": "#d0c8b7",
        "step": "#c9c1af",
        "hoop": "#c43a2c",
        "curtain": [
          "#9dbccb",
          "#eef5f7"
        ],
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
