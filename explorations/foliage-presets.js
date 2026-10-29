// Tree and grass presets for the Stanford map. Tuned by hand in treelab.html and grasslab.html, whose "Save to
// game" button rewrites this file through the dev server (tools/serve.py). stanford.js reads it at load.
export default {
  "trees": {
    "oak": {
      "label": "Coast live oak", "kind": "branch", "seeds": [629, 59],
      "height": 12.3, "trunkH": 5.1, "trunkR": 0.49, "flare": 1, "lean": 0, "leader": 0.57,
      "limbs": 5, "limbAngle": 26, "limbLen": 0.4, "crownTaper": 0, "rise": 0.01, "droop": 1.22, "gnarl": 0.77,
      "levels": 2, "twigs": 4, "twigAngle": 55, "twigLen": 0.5, "childRad": 0.31, "tipRad": 0.3,
      "clumpsPerM": 0, "clumpR": 1.95, "leafSize": 0.99, "density": 0.98, "flatten": 0, "stretch": 0.23, "cardAspect": 1.35, "cardSpin": 1, "leafTex": "cluster", "ramp": 0.37, "shell": 0, "fill": 0, "softness": 0.6,
      "radial": 6, "sway": 0.78,
      "glow": 0.5,
      "leaf": ["#225a3a", "#4f9236", "#c8ea62"], "bark": ["#3d342a", "#6d604c"]
    },
    "oakSmall": {
      "label": "Young oak", "kind": "branch", "seeds": [5, 11],
      "height": 7.6, "trunkH": 3.4, "trunkR": 0.26, "flare": 0.38, "lean": 0, "leader": 0.4,
      "limbs": 8, "limbAngle": 50, "limbLen": 0.5, "crownTaper": 0.4, "rise": 0.25, "droop": 0.25, "gnarl": 0.5,
      "levels": 2, "twigs": 3, "twigAngle": 40, "twigLen": 0.55, "childRad": 0.62, "tipRad": 0.3,
      "clumpsPerM": 0, "clumpR": 1.4, "leafSize": 0.57, "density": 0.7, "flatten": 0.28, "leafTex": "cluster", "ramp": 0.49, "shell": 0.7, "fill": 0, "softness": 0.85,
      "radial": 6, "sway": 0.7,
      "glow": 0.45,
      "leaf": ["#265c3a", "#579a3a", "#cdec6a"], "bark": ["#3d342a", "#6d604c"]
    },
    "eucalyptus": {
      "label": "Eucalyptus", "kind": "branch", "seeds": [2],
      "height": 21, "trunkH": 6.7, "trunkR": 0.56, "flare": 0.25, "lean": 0.03, "leader": 0.9,
      "limbs": 7, "limbAngle": 27, "limbLen": 0.28, "crownTaper": 0.29, "rise": 0.3, "droop": 0.6, "gnarl": 0.4,
      "levels": 2, "twigs": 2, "twigAngle": 38, "twigLen": 0.55, "childRad": 0.6, "tipRad": 0.3,
      "clumpsPerM": 0, "clumpR": 2.7, "leafSize": 0.81, "density": 0.58, "flatten": 0, "cardSpin": 0.26, "leafTex": "cluster", "ramp": 0.63, "shell": 0, "fill": 0, "softness": 0.52,
      "radial": 6, "sway": 0.8,
      "glow": 0.4,
      "leaf": ["#2e6250", "#6aa27c", "#bce0a0"], "bark": ["#8a8070", "#ddd5c4"]
    },
    "palm": {
      "label": "Canary date palm", "kind": "palm", "seeds": [1, 6],
      "height": 13, "trunkR": 0.5, "flare": 0.3, "lean": 0.03, "relief": 0.6, "knob": 1.55, "knobH": 1.7,
      "fronds": 90, "frondLen": 5.2, "frondW": 0.95, "rise": 1.25, "spread": 0.35, "droop": 1.0,
      "fold": 0.55, "planes": 1, "spines": 0.18, "leaflets": 60, "fruit": 6, "sway": 0.8,
      "frond": ["#3e6c2c", "#b2d45e"], "bark": ["#6e5d4a", "#b39672"], "fruitCol": ["#a8501c", "#f09a3a"]
    },
    "shrub": {
      "label": "Toyon shrub", "kind": "branch", "seeds": [4],
      "height": 1.5, "trunkH": 0, "trunkR": 0.07, "flare": 0, "lean": 0.1, "leader": 0.4,
      "limbs": 8, "limbAngle": 34, "limbLen": 0.6, "crownTaper": 0.3, "rise": 0.3, "droop": 0.15, "gnarl": 0.4,
      "levels": 2, "twigs": 2, "twigAngle": 40, "twigLen": 0.5, "childRad": 0.7, "tipRad": 0.4,
      "clumpsPerM": 1.94, "clumpR": 0.5, "leafSize": 0.27, "density": 2.93, "flatten": 0.44, "stretch": 0.2, "cardAspect": 1.45, "cardSpin": 1, "leafTex": "cluster", "ramp": 1, "shell": 1, "fill": 0, "softness": 1,
      "radial": 4, "sway": 0.6,
      "glow": 0.35,
      "leaf": ["#225638", "#4e9036", "#b8de60"], "bark": ["#3d342a", "#6d604c"]
    },
    "shrubOlive": {
      "label": "Coyote brush", "kind": "branch", "seeds": [9],
      "height": 1.7, "trunkH": 0, "trunkR": 0.06, "flare": 0, "lean": 0.1, "leader": 0.3,
      "limbs": 5, "limbAngle": 52, "limbLen": 0.6, "crownTaper": 0.3, "rise": 0.3, "droop": 0.15, "gnarl": 0.45,
      "levels": 1, "twigs": 2, "twigAngle": 40, "twigLen": 0.5, "childRad": 0.7, "tipRad": 0.4,
      "clumpsPerM": 0.9, "clumpR": 0.65, "leafSize": 0.28, "density": 2.4, "flatten": 0.3, "stretch": 0.2, "cardAspect": 1.1, "cardSpin": 1, "leafTex": "cluster", "ramp": 1, "shell": 1, "fill": 0, "softness": 0.7,
      "radial": 4, "sway": 0.6,
      "glow": 0.35,
      "leaf": ["#34563a", "#76923f", "#cad276"], "bark": ["#3d342a", "#6d604c"]
    }
  },
  "grass": {
    "lush": ["#2a7a44", "#a2e04e", "#d6f07e"], "dry": ["#94783a", "#e6c464", "#fff2b4"],
    "shared": {
      "rootMatch": false, "gust": 0.8, "sheen": 0.35, "lawn": 0.8, "topDown": 1, "clump": 0.12,
      "taper": 1.1, "heightVar": 1.0, "spread": 0.06, "splay": 0.05, "curve": 0.15, "ao": 0.12, "rootLift": 0.85, "tip": 0.4, "hueVar": 1, "bladeVar": 0.8, "facing": 0.4, "backlight": 0.25, "glow": 0.5, "tipNoise": 0.2 },
    "near": { "segs": 3, "spacing": 0.22, "blades": 1, "radius": 18, "bladeH": 0.6, "bladeW": 0.38, "lean": 0.03, "push": 1.4, "edge": 0.6, "flowers": 0.35, "cards": 2 },
    "far": { "segs": 2, "spacing": 0.55, "blades": 1, "radius": 46, "inner": 14, "bladeH": 0.6, "bladeW": 0.65, "lean": 0.15, "edge": 1.0, "cards": 2 }
  }
};
