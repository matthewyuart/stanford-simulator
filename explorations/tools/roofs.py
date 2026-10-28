#!/usr/bin/env python3
"""
Roof mesh generator for the Stanford map.  Re-run with:  python3 tools/roofs.py

Reads  data/stanford.json            (buildings, rings in decimetres, +x east, +z south)
       data/roofs-spec.json          (optional per-building overrides:
                                      {"<osm id>": {"shape", "pitch_deg", "overhang_m"}})
Writes data/stanford-roofs.bin       Float32 LE, per vertex (x, y, z, nx, ny, nz); 3 vertices
                                      per triangle; x/z world metres, y metres ABOVE THE WALL TOP
       data/stanford-roofs.json      {"<osm id>": [firstVertex, vertexCount, shape, peak_m], "meta": {...}}
       data/roofs-preview-*.png      matplotlib previews (Main Quad, residential area)

Roofs come from our own straight skeleton (tools/skeleton.py).
"""
import json
import math
import os
import sys
import time
from collections import Counter, defaultdict

import numpy as np
import pyclipper
import shapely
from shapely.geometry import Polygon

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from skeleton import (SkeletonError, face_polygons, orient, ring_area,  # noqa: E402
                      simplify_ring, skeleton)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")

CAP_H = 7.0                 # max roof rise above the eave line; flat top above that
MANSARD_H = 3.0             # height of the steep mansard band
MANSARD_PITCH = 70.0
DOME_BANDS = 8
MITER_LIMIT = 2.5           # x overhang
AREA_TOL = 0.02
# simplification ladder: (merge angle deg, min edge m). First one is the spec'd one.
LADDER = [(2.0, 0.3), (1.0, 0.15), (4.0, 0.6), (6.0, 1.0)]
SHAPE_ALIASES = {"flat_parapet": "flat", "sawtooth": "flat", "barrel": "gable"}
SHAPES = {"hip", "gable", "pyramidal", "flat", "mansard", "dome"}


class RoofError(Exception):
    pass


# --------------------------------------------------------------------------- polygons

def rings_m(b):
    return [np.array(r, float).reshape(-1, 2) / 10.0 for r in b["r"]]


def prep_rings(rings, ang, minlen):
    """Simplify + orient. Returns (outer CCW, [holes CW])."""
    outer = simplify_ring(orient(rings[0], True), ang, minlen)
    if outer is None or ring_area(outer) < 1.0:
        raise RoofError("outer ring degenerate after simplification")
    holes = []
    for h in rings[1:]:
        hh = simplify_ring(orient(h, False), ang, minlen)
        if hh is None or abs(ring_area(hh)) < 1.0:
            continue
        holes.append(hh)
    pg = Polygon(outer, holes)
    if not pg.is_valid:
        raise RoofError("simplified polygon invalid")
    return outer, holes


def clip_offset(outer, holes, d):
    """Uniform outward offset with mitred joins (pyclipper)."""
    S = 1000.0
    pco = pyclipper.PyclipperOffset(MITER_LIMIT, 0.25)
    paths = [np.round(r * S).astype(np.int64).tolist() for r in [outer] + list(holes)]
    pco.AddPaths(paths, pyclipper.JT_MITER, pyclipper.ET_CLOSEDPOLYGON)
    res = pco.Execute(d * S)
    rs = [np.array(p, float) / S for p in res]
    outs = [r for r in rs if ring_area(r) > 0]
    hls = [r for r in rs if ring_area(r) < 0]
    if not outs:
        raise RoofError("offset vanished")
    outs.sort(key=ring_area)
    o = outs[-1]
    if len(outs) > 1 and ring_area(outs[-2]) > 0.5:
        raise RoofError("offset produced several outers")
    po = Polygon(o)
    hls = [h for h in hls if po.contains(Polygon(h).representative_point())]
    return o, hls


def mitre_offset_ring(r, dists):
    """Offset every edge of ring r outward (to the right of the CCW/CW-oriented ring,
    i.e. away from the interior) by dists[i] and intersect neighbouring lines."""
    n = len(r)
    d = np.roll(r, -1, 0) - r
    d /= np.hypot(d[:, 0], d[:, 1])[:, None]
    nrm = np.c_[-d[:, 1], d[:, 0]]           # inward
    base = r - nrm * np.asarray(dists)[:, None]
    out = np.empty_like(r)
    for i in range(n):
        j = i - 1
        den = d[j, 0] * d[i, 1] - d[j, 1] * d[i, 0]
        if abs(den) < 1e-9:
            out[i] = base[i]
            continue
        w = base[i] - base[j]
        s = (w[0] * d[i, 1] - w[1] * d[i, 0]) / den
        out[i] = base[j] + s * d[j]
    nd = np.roll(out, -1, 0) - out
    if np.any(np.einsum("ij,ij->i", nd, d) <= 0):
        raise RoofError("per-edge offset flipped an edge")
    return out


# --------------------------------------------------------------------------- triangles

def triangulate(g):
    """shapely (Multi)Polygon -> (k, 3, 2) array of triangles."""
    if g.is_empty:
        return np.zeros((0, 3, 2))
    tris = shapely.constrained_delaunay_triangles(g)
    out = []
    for t in getattr(tris, "geoms", []):
        c = np.asarray(t.exterior.coords)[:3]
        if len(c) == 3:
            out.append(c)
    return np.array(out).reshape(-1, 3, 2)


class Mesh:
    def __init__(self):
        self.tris = []      # (3, 3) xyz
        self.nrm = []       # (3,)
        self.plan = []      # bool: contributes to projected area

    def add(self, tri_xyz, n, plan=True):
        n = np.asarray(n, float)
        n = n / np.linalg.norm(n)
        for t in tri_xyz:
            a, b, c = t
            cr = np.cross(b - a, c - a)
            if np.linalg.norm(cr) < 2e-6:          # < 1 mm^2 sliver
                continue
            if cr @ n < 0:
                t = t[[0, 2, 1]]
            self.tris.append(t)
            self.nrm.append(n)
            self.plan.append(plan)


def plane_normal(N2, k):
    """Normal of the surface y = k * (N . (x,z)) + c, oriented up and away from the
    interior (N is the inward plan normal of the face's edge)."""
    return np.array([-k * N2[0], 1.0, -k * N2[1]])


def lift_plan(tri2, yfun):
    xs, zs = tri2[..., 0], tri2[..., 1]
    return np.stack([xs, yfun(xs, zs), zs], -1)


def add_top(mesh, loops, y):
    if not loops:
        return
    outs = [Polygon(r) for r in loops if ring_area(r) > 0]
    hls = [Polygon(r) for r in loops if ring_area(r) < 0]
    if not outs:
        return
    g = shapely.union_all(outs)
    if hls:
        g = g.difference(shapely.union_all(hls))
    g = g.simplify(1e-4, preserve_topology=True)
    t2 = triangulate(g)
    mesh.add(lift_plan(t2, lambda x, z: np.full_like(x, y)), [0, 1, 0])


# --------------------------------------------------------------------------- roof types

def skeleton_roof(outer, holes, tanp, off, cap_h, weights=None, profile=None):
    """Hip-family roof on an already offset polygon.  Height of a point swept at
    time t: y = t*tanp - off*tanp (linear) or profile(t) (piecewise, banded)."""
    t_cap = cap_h / tanp + off
    S = skeleton(outer, holes, weights=weights, t_max=t_cap)
    fp = face_polygons(S)
    mesh = Mesh()
    y0 = -off * tanp
    for e, (kind, g) in fp.items():
        N2, D2, C0 = S.N[e], S.D[e], S.C0[e]
        if kind == "vert":
            t2 = triangulate(g)                      # (u, t)
            if not len(t2):
                continue
            u, tt = t2[..., 0], t2[..., 1]
            x = u * D2[0] + C0 * N2[0]
            z = u * D2[1] + C0 * N2[1]
            y = tt * tanp + y0
            mesh.add(np.stack([x, y, z], -1), [-N2[0], 0.0, -N2[1]], plan=False)
            continue
        W = S.W[e]
        if profile is None:
            t2 = triangulate(g)
            yf = (lambda N2, C0, W: lambda x, z: ((N2[0] * x + N2[1] * z - C0) / W) * tanp + y0)(N2, C0, W)
            mesh.add(lift_plan(t2, yf), plane_normal(N2, tanp / W))
        else:
            tk, hk = profile
            for i in range(len(tk) - 1):
                ta, tb = tk[i], tk[i + 1]
                if ta >= S.t_end + 1e-9:
                    break
                big = 1e4
                o = C0 * N2
                strip = Polygon([o - big * D2 + ta * N2, o + big * D2 + ta * N2,
                                 o + big * D2 + tb * N2, o - big * D2 + tb * N2])
                band = g.intersection(strip)
                band = band if band.geom_type in ("Polygon", "MultiPolygon") else \
                    shapely.union_all([p for p in getattr(band, "geoms", []) if p.geom_type == "Polygon"])
                if band.is_empty or band.area < 1e-8:
                    continue
                k = (hk[i + 1] - hk[i]) / (tb - ta)
                yf = (lambda N2, C0, ta, h0, k: lambda x, z: h0 + k * (N2[0] * x + N2[1] * z - C0 - ta))(
                    N2, C0, ta, hk[i], k)
                mesh.add(lift_plan(triangulate(band), yf), plane_normal(N2, k))
    if S.top:
        ytop = (S.t_end * tanp + y0) if profile is None else float(np.interp(S.t_end, *profile))
        add_top(mesh, S.top, ytop)
    return mesh, S


def _cr(a, b):
    return a[0] * b[1] - a[1] * b[0]


def gable_edges(outer, holes):
    """Edges whose hip face is a triangle with convex endpoints -> gable ends."""
    S = skeleton(outer, holes)
    fp = face_polygons(S)
    n = len(outer)
    cand = []
    for e in range(n):                       # only outer-ring edges
        if e not in fp:
            continue
        kind, g = fp[e]
        if g.geom_type != "Polygon" or len(g.exterior.coords) - 1 != 3:
            continue
        a, b, c = outer[e - 1], outer[e], outer[(e + 1) % n]
        d = outer[(e + 2) % n]
        conv1 = _cr(b - a, c - b) > 0
        conv2 = _cr(c - b, d - c) > 0
        if conv1 and conv2:
            cand.append(e)
    if n == 4 and len(cand) == 4:            # square-ish: pick the shorter opposite pair
        L = np.hypot(*(np.roll(outer, -1, 0) - outer).T)
        cand = [0, 2] if L[0] + L[2] < L[1] + L[3] else [1, 3]
    keep = set(cand)
    for e in sorted(cand, key=lambda e: -np.hypot(*(outer[(e + 1) % n] - outer[e]))):
        if ((e - 1) % n in keep or (e + 1) % n in keep) and e in keep and len(keep) > 1:
            keep.discard(e)
    return sorted(keep)


def build(rings, shape, pitch, off, ang, minlen):
    """Returns (mesh, ref_polygon, info)."""
    tanp = math.tan(math.radians(pitch))
    outer, holes = prep_rings(rings, ang, minlen)
    info = {"simp_area": Polygon(outer, holes).area}
    if shape == "pyramidal" and not holes:
        o, _ = clip_offset(outer, [], off)
        o = simplify_ring(o, ang, minlen)
        ref = Polygon(o)
        c = np.array(ref.centroid.coords[0])
        nxt = np.roll(o, -1, 0)
        d = nxt - o
        cr = d[:, 0] * (c - o)[:, 1] - d[:, 1] * (c - o)[:, 0]
        dist = cr / np.hypot(d[:, 0], d[:, 1])
        if np.all(dist > 0.05):
            y0 = -off * tanp
            yap = float(dist.min()) * tanp + y0
            mesh = Mesh()
            f = 1.0 if yap <= CAP_H else (CAP_H - y0) / (yap - y0)
            top = o + (c - o) * f if f < 1 else np.repeat(c[None], len(o), 0)
            ytop = y0 + f * (yap - y0)
            for i in range(len(o)):
                j = (i + 1) % len(o)
                A = np.array([o[i, 0], y0, o[i, 1]])
                B = np.array([o[j, 0], y0, o[j, 1]])
                Ta = np.array([top[i, 0], ytop, top[i, 1]])
                Tb = np.array([top[j, 0], ytop, top[j, 1]])
                n = np.cross(Tb - A, B - A) if f < 1 else np.cross(Ta - A, B - A)
                if n[1] < 0:
                    n = -n
                tris = [np.array([A, B, Tb])] + ([np.array([A, Tb, Ta])] if f < 1 else [])
                mesh.add(np.array(tris), n)
            if f < 1:
                add_top(mesh, [top], ytop)
            info["shape"] = "pyramidal"
            return mesh, ref, info
        shape = "hip"                         # not star-shaped from the centroid
    if shape == "gable":
        try:
            ge = gable_edges(outer, holes)
            if ge:
                dists = [0.0 if i in ge else off for i in range(len(outer))]
                o = mitre_offset_ring(outer, dists)
                hs = [mitre_offset_ring(h, [off] * len(h)) for h in holes]
                ref = Polygon(o, hs)
                if not ref.is_valid:
                    raise RoofError("gable offset invalid")
                w = [0.0 if i in ge else 1.0 for i in range(len(o))] + [1.0] * sum(len(h) for h in hs)
                mesh, S = skeleton_roof(o, hs, tanp, off, CAP_H, weights=w)
                info["shape"] = "gable"
                info["gable_edges"] = len(ge)
                return mesh, ref, info
        except (SkeletonError, RoofError, ValueError, shapely.errors.GEOSException) as ex:
            info["gable_fail"] = str(ex)
        shape = "hip"
    o, hs = clip_offset(outer, holes, off)
    o = simplify_ring(o, ang, minlen)
    hs = [h for h in (simplify_ring(h, ang, minlen) for h in hs) if h is not None]
    if o is None:
        raise RoofError("offset ring degenerate")
    ref = Polygon(o, hs)
    if not ref.is_valid:
        raise RoofError("offset polygon invalid")
    if shape == "mansard":
        mesh, S = skeleton_roof(o, hs, tanp, off, min(MANSARD_H, CAP_H))
    elif shape == "dome":
        S0 = skeleton(o, hs)
        D = S0.t_end
        hd = min(D, CAP_H)
        th = np.linspace(0, math.pi / 2, DOME_BANDS + 1)
        y0 = -off * tanp
        tk = D * (1 - np.cos(th))
        hk = y0 + (hd - y0) * np.sin(th)
        mesh, S = skeleton_roof(o, hs, tanp, off, 1e6, profile=(tk, hk))
    else:
        mesh, S = skeleton_roof(o, hs, tanp, off, CAP_H)
        shape = "hip"
    info["shape"] = shape
    info["capped"] = bool(S.top)
    return mesh, ref, info


# --------------------------------------------------------------------------- validation

def validate(mesh, ref_area, raw_area):
    """ref_area: offset polygon the skeleton ran on; raw_area: offset of the raw
    (unsimplified) footprint."""
    if not mesh.tris:
        raise RoofError("empty mesh")
    T = np.array(mesh.tris)
    Nn = np.array(mesh.nrm)
    if not (np.isfinite(T).all() and np.isfinite(Nn).all()):
        raise RoofError("NaN/inf")
    if (Nn[:, 1] < -1e-9).any():
        raise RoofError("downward normal")
    plan = np.array(mesh.plan)
    P = T[plan][:, :, [0, 2]]
    a2 = 0.5 * np.abs((P[:, 1, 0] - P[:, 0, 0]) * (P[:, 2, 1] - P[:, 0, 1]) -
                      (P[:, 1, 1] - P[:, 0, 1]) * (P[:, 2, 0] - P[:, 0, 0]))
    tot = float(a2.sum())
    if abs(tot - ref_area) > AREA_TOL * ref_area:
        raise RoofError(f"area mismatch vs skeleton input {tot:.2f}/{ref_area:.2f}")
    if abs(tot - raw_area) > AREA_TOL * raw_area:
        raise RoofError(f"area mismatch vs offset footprint {tot:.2f}/{raw_area:.2f}")
    uni = shapely.union_all([Polygon(p) for p, a in zip(P, a2) if a > 1e-10], grid_size=1e-4).area
    if abs(uni - tot) > 0.01 * tot:
        raise RoofError(f"overlapping faces {uni:.2f}/{tot:.2f}")
    # continuity: coincident vertices of sloped faces must agree in height
    V = T[plan].reshape(-1, 3)
    key = np.round(V[:, [0, 2]] / 0.002).astype(np.int64)
    order = np.lexsort((key[:, 1], key[:, 0]))
    ks, ys = key[order], V[order, 1]
    brk = np.r_[True, np.any(ks[1:] != ks[:-1], 1)]
    gid = np.cumsum(brk) - 1
    ymax = np.full(gid[-1] + 1, -np.inf)
    ymin = np.full(gid[-1] + 1, np.inf)
    np.maximum.at(ymax, gid, ys)
    np.minimum.at(ymin, gid, ys)
    spread = float((ymax - ymin).max())
    if spread > 0.05:
        raise RoofError(f"discontinuous roof (height jump {spread:.2f} m)")
    return tot


# --------------------------------------------------------------------------- main

def resolve(b, spec):
    k = b["k"]
    rings = rings_m(b)
    if k in (2, 3):
        shape, pitch = "flat", 22.0
    elif k == 1:
        shape, pitch = "hip", 26.0
        pg = Polygon(rings[0])
        if pg.is_valid and len(rings) == 1:
            mrr = pg.minimum_rotated_rectangle
            c = np.asarray(mrr.exterior.coords)[:4]
            s1, s2 = np.hypot(*(c[1] - c[0])), np.hypot(*(c[2] - c[1]))
            if pg.area / max(mrr.area, 1e-9) > 0.85 and max(s1, s2) / max(min(s1, s2), 1e-9) > 2.2:
                shape = "gable"
    else:
        shape, pitch = "hip", 22.0
    sp = spec.get(b["id"], {})
    if "shape" in sp:
        shape = SHAPE_ALIASES.get(sp["shape"], sp["shape"])
        if shape not in SHAPES:
            shape = "hip"
        if shape == "mansard":
            pitch = MANSARD_PITCH
    if sp.get("pitch_deg") is not None:
        pitch = float(sp["pitch_deg"])
    if shape == "mansard" and pitch < 45:
        pitch = MANSARD_PITCH
    pitch = min(max(pitch, 3.0), 80.0)
    off = {"mansard": 0.3, "dome": 0.0}.get(shape, 0.6)
    if sp.get("overhang_m") is not None:
        off = max(0.0, float(sp["overhang_m"]))
    return shape, pitch, off, bool(sp)


def main():
    t0 = time.time()
    src = json.load(open(os.path.join(DATA, "stanford.json")))
    spec_path = os.path.join(DATA, "roofs-spec.json")
    spec = {}
    if os.path.exists(spec_path):
        spec = json.load(open(spec_path))
        spec = {k: v for k, v in spec.items() if isinstance(v, dict)}
        print(f"using {len(spec)} overrides from roofs-spec.json")
    results = [None] * len(src["buildings"])     # per building part: (V, shape, peak)
    fallbacks = {}                               # "id" or "id#part" -> reason
    flat_rule = []
    shapes = Counter()
    notes = Counter()
    seen = Counter()
    for bi, b in enumerate(src["buildings"]):
        part = seen[b["id"]]
        seen[b["id"]] += 1
        tag = b["id"] if part == 0 else f"{b['id']}#{part}"
        shape, pitch, off, overridden = resolve(b, spec)
        if shape == "flat":
            flat_rule.append(tag)
            continue
        rings = rings_m(b)
        try:
            raw = Polygon(orient(rings[0], True), [orient(h, False) for h in rings[1:]])
            raw_fp_area = raw.area if raw.is_valid else shapely.make_valid(raw).area
            raw_area = clip_offset_area(rings, off)
        except Exception as ex:                 # noqa: BLE001
            fallbacks[tag] = f"bad footprint: {ex}"
            continue
        last = None
        mesh = None
        tries = [(shape, a, m) for a, m in LADDER]
        if shape != "hip":                       # last resort before flat: plain hip
            tries += [("hip", a, m) for a, m in LADDER]
        for li, (shp, ang, ml) in enumerate(tries):
            try:
                mesh, ref, info = build(rings, shp, pitch, off, ang, ml)
                if info["shape"] == "gable":     # gable ends carry no overhang
                    exp = ref.area + (raw_fp_area - info["simp_area"])
                else:
                    exp = raw_area
                validate(mesh, ref.area, exp)
                break
            except (SkeletonError, RoofError, ValueError, shapely.errors.GEOSException) as ex:
                last = f"{type(ex).__name__}: {ex}"
                mesh = None
        if mesh is None:
            fallbacks[tag] = last
            continue
        if li:
            notes[f"retry {tries[li][0]} {tries[li][1]}deg/{tries[li][2]}m"] += 1
        if "gable_fail" in info:
            notes["gable->hip"] += 1
        if info.get("capped"):
            notes["capped at 7 m"] += 1
        T = np.array(mesh.tris)
        Nn = np.repeat(np.array(mesh.nrm)[:, None, :], 3, 1)
        V = np.concatenate([T, Nn], -1).reshape(-1, 6)
        results[bi] = (V, info["shape"], float(T[..., 1].max()))
        shapes[info["shape"]] += 1
    # assemble: all parts of one OSM id are contiguous
    order = {}
    for bi, b in enumerate(src["buildings"]):
        order.setdefault(b["id"], []).append(bi)
    verts, index, by_index = [], {}, [None] * len(src["buildings"])
    nv = 0
    for bid, bis in order.items():
        first = nv
        sh, pk = None, -1e9
        for bi in bis:
            r = results[bi]
            if r is None:
                continue
            V, s_, p_ = r
            by_index[bi] = [nv, len(V)]
            verts.append(V)
            nv += len(V)
            sh = sh or s_
            pk = max(pk, p_)
        if nv > first:
            index[bid] = [first, nv - first, sh, round(pk, 2)]
    allv = np.concatenate(verts).astype("<f4")
    # re-check winding on the float32-rounded coordinates (thin slivers can flip)
    T32 = allv.reshape(-1, 3, 6)
    cr = np.cross((T32[:, 1, :3] - T32[:, 0, :3]).astype(float), (T32[:, 2, :3] - T32[:, 0, :3]).astype(float))
    flip = (cr * T32[:, 0, 3:]).sum(1) < 0
    T32[flip] = T32[flip][:, [0, 2, 1]]
    assert np.isfinite(allv).all()
    assert (allv[:, 4] >= 0).all()
    ntri = len(allv) // 3
    assert ntri < 400_000, ntri
    allv.tofile(os.path.join(DATA, "stanford-roofs.bin"))
    attempted = len(src["buildings"]) - len(flat_rule)
    nsucc = sum(r is not None for r in results)
    multi = {k: len(v) for k, v in order.items() if len(v) > 1}
    meta = {
        "format": "Float32 LE; per vertex x,y,z,nx,ny,nz (stride 24 bytes); 3 vertices per triangle; "
                  "x/z world metres (+x east, +z south), y metres above wall top (eave line = 0); "
                  "entries: [firstVertex, vertexCount, shape, peak_m]; CCW winding seen from outside",
        "buildings": len(src["buildings"]),
        "flat_by_rule": len(flat_rule),
        "attempted": attempted,
        "successes": nsucc,
        "fallbacks": len(fallbacks),
        "fallback_rate": round(len(fallbacks) / max(attempted, 1), 4),
        "fallback_ids": sorted(fallbacks),
        "fallback_reasons": fallbacks,
        "shapes": dict(shapes),
        "notes": dict(notes),
        "triangles": ntri,
        "vertices": int(len(allv)),
        "cap_m": CAP_H,
        "overrides": len(spec),
        "multipart_ids": multi,
        "by_index": by_index,
        "generated": time.strftime("%Y-%m-%d %H:%M:%S"),
    }
    out = dict(index)
    out["meta"] = meta
    with open(os.path.join(DATA, "stanford-roofs.json"), "w") as f:
        json.dump(out, f, separators=(",", ":"))
    print(f"building parts {len(src['buildings'])} ({len(order)} ids), flat by rule {len(flat_rule)}, "
          f"attempted {attempted}")
    print(f"successes {nsucc}, fallbacks {len(fallbacks)} ({100 * meta['fallback_rate']:.2f}%)")
    for k, v in sorted(fallbacks.items()):
        print(f"  fallback {k}: {v}")
    print(f"shapes {dict(shapes)}  notes {dict(notes)}")
    print(f"triangles {ntri}, bin {allv.nbytes / 1e6:.2f} MB, {time.time() - t0:.1f}s")
    if "--no-preview" not in sys.argv:
        previews(src, by_index, allv)


def clip_offset_area(rings, off):
    o = orient(rings[0], True)
    hs = [orient(h, False) for h in rings[1:]]
    if off <= 0:
        return Polygon(o, hs).area
    oo, hh = clip_offset(o, hs, off)
    return Polygon(oo, hh).area


# --------------------------------------------------------------------------- previews

def previews(src, by_index, allv):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.collections import PolyCollection
    from mpl_toolkits.mplot3d.art3d import Poly3DCollection

    bl = src["buildings"]
    light = np.array([-0.75, 0.45, -0.35])
    light /= np.linalg.norm(light)

    def roof_tris(bi):
        f, c = by_index[bi]
        v = allv[f:f + c].reshape(-1, 3, 6)
        return v[..., :3].astype(float), v[:, 0, 3:].astype(float)

    def shade(n, base):
        s = np.clip(n @ light, 0, 1) * 0.8 + 0.25
        return np.clip(np.asarray(base)[None, :] * s[:, None], 0, 1)

    def draw(ids, name, title, elev=35, azim=-60, box=None):
        fig = plt.figure(figsize=(16, 8), dpi=110)
        ax1 = fig.add_subplot(1, 2, 1)
        ax2 = fig.add_subplot(1, 2, 2, projection="3d")
        polys2, cols2, polys3, cols3 = [], [], [], []
        allpts = []
        for bi in ids:
            b = bl[bi]
            rings = rings_m(b)
            h = float(b.get("h", 8))
            for r in rings:
                ax1.fill(r[:, 0], r[:, 1], facecolor="none", edgecolor="#555", lw=0.6)
                rr = np.vstack([r, r[:1]])
                for i in range(len(r)):
                    a, c = rr[i], rr[i + 1]
                    polys3.append([[a[0], a[1], 0], [c[0], c[1], 0], [c[0], c[1], h], [a[0], a[1], h]])
                    d = c - a
                    nn = np.array([d[1], 0, -d[0]]) / (np.hypot(*d) + 1e-9)
                    cols3.append(shade(nn[None], [0.88, 0.80, 0.64])[0])
            allpts.append(rings[0])
            if by_index[bi] is None:
                ax1.fill(rings[0][:, 0], rings[0][:, 1], facecolor="#bbb", edgecolor="#555", lw=0.6)
                continue
            T, Nn = roof_tris(bi)
            col = shade(Nn, [0.75, 0.33, 0.22])
            for t, c in zip(T, col):
                polys2.append(t[:, [0, 2]])
                cols2.append(c)
                polys3.append(np.c_[t[:, 0], t[:, 2], t[:, 1] + h])
                cols3.append(c)
        pc = PolyCollection(polys2, facecolors=cols2, edgecolors=np.array(cols2) * 0.8, linewidths=0.2)
        ax1.add_collection(pc)
        P = np.vstack(allpts)
        lo, hi = P.min(0) - 5, P.max(0) + 5
        if box is not None:
            lo, hi = np.array(box[:2], float), np.array(box[2:], float)
        ax1.set_xlim(lo[0], hi[0])
        ax1.set_ylim(hi[1], lo[1])           # +z south -> down
        ax1.set_aspect("equal")
        ax1.set_title(title + " - top down (north up)")
        ax1.set_xlabel("x east (m)")
        ax1.set_ylabel("z south (m)")
        pc3 = Poly3DCollection(polys3, facecolors=cols3, edgecolors="none")
        ax2.add_collection3d(pc3)
        span = (hi - lo).max()
        mid = (hi + lo) / 2
        ax2.set_xlim(mid[0] - span / 2, mid[0] + span / 2)
        ax2.set_ylim(mid[1] - span / 2, mid[1] + span / 2)
        ax2.set_zlim(0, span / 3)
        ax2.set_box_aspect((1, 1, 1 / 3))
        ax2.invert_yaxis()
        ax2.view_init(elev=elev, azim=azim)
        ax2.set_title(title + " - oblique")
        ax2.set_axis_off()
        fig.tight_layout()
        p = os.path.join(DATA, f"roofs-preview-{name}.png")
        fig.savefig(p)
        plt.close(fig)
        print("wrote", p)

    cent = np.array([rings_m(b)[0].mean(0) for b in bl])

    def near(c, r):
        return [i for i in range(len(bl)) if np.hypot(*(cent[i] - c)) < r]

    # Main Quad + immediate neighbours
    mqi = [i for i, b in enumerate(bl) if b["id"] == "r35820"]
    if mqi:
        c = cent[mqi[0]]
        draw(near(c, 150), "mainquad", "Main Quad r35820 (+neighbours)")
        draw(mqi, "mainquad-only", "Main Quad r35820", elev=50, azim=-70)
        draw(mqi, "mainquad-zoom", "Main Quad r35820 (NW quarter)", elev=40, azim=-50,
             box=(c[0] - 175, c[1] - 165, c[0] + 5, c[1] + 15))
    # residential: densest cluster of houses (kind 1)
    hi_ = [i for i, b in enumerate(bl) if b["k"] == 1]
    if hi_:
        cs = cent[hi_]
        best = max(range(len(cs)), key=lambda i: (np.hypot(*(cs - cs[i]).T) < 120).sum())
        c = cs[best]
        draw(near(c, 120), "residential", f"Residential area around ({c[0]:.0f}, {c[1]:.0f})")
    if mqi:
        c = cent[mqi[0]] + np.array([250.0, 0.0])
        draw(near(c, 130), "campus", f"Campus block around ({c[0]:.0f}, {c[1]:.0f})")


if __name__ == "__main__":
    main()
