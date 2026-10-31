"""
Straight skeleton (optionally weighted) by kinetic wavefront propagation.

Own implementation, in the spirit of Felkel & Obdrzalek (1998): every polygon edge
moves inward at speed w_e (w_e = 1 for an ordinary straight skeleton, 0 for an edge
that should stay put, e.g. a gable end).  The wavefront is kept as a set of
circular doubly linked vertex lists (one per wavefront component, the "SLAV").
The simulation repeatedly finds the earliest of

  * edge events   - a wavefront edge shrinks to zero length, its two vertices merge;
  * split events  - a reflex vertex runs into a non-adjacent wavefront edge (of the
                    same loop -> the loop splits in two; of another loop, e.g. a
                    hole -> the two loops merge into one),

advances all vertices to that time and applies the event.  Instead of a priority
queue with invalidation the candidate events are recomputed (vectorised) after
every event, which is O(n^2) per event but very robust and fast enough for building
footprints (n < ~300).  Degenerate "spikes" (a vertex whose two edges became
antiparallel - a wavefront arm collapsing onto a ridge) are zipped immediately.

While propagating, each wavefront edge sweeps a planar trapezoid per time step; the
union of the trapezoids of one input edge is that edge's skeleton face.  The
propagation can be stopped at t_max, in which case the remaining wavefront is the
offset polygon at distance t_max (used for flat-topped capped roofs).

Coordinates are 2-D (x, z).  Outer rings must be counter-clockwise (positive
shoelace area in the (x, z) plane) and holes clockwise, so the interior is always
on the LEFT of every directed edge.  `orient()` does that for you.

Run `python3 tools/skeleton.py` for the self-tests.
"""
import math

import numpy as np

__all__ = ["SkeletonError", "Skeleton", "skeleton", "simplify_ring", "orient",
           "ring_area", "face_polygons"]


class SkeletonError(Exception):
    pass


# --------------------------------------------------------------------------- helpers

def ring_area(r):
    r = np.asarray(r, float)
    x, z = r[:, 0], r[:, 1]
    return 0.5 * float(np.dot(x, np.roll(z, -1)) - np.dot(np.roll(x, -1), z))


def orient(ring, ccw=True):
    r = np.asarray(ring, float)
    a = ring_area(r)
    if (a > 0) != ccw:
        r = r[::-1].copy()
    return r


def _cross(a, b):
    return a[0] * b[1] - a[1] * b[0]


def simplify_ring(ring, angle_deg=2.0, min_len=0.3, max_shift=None):
    """Remove near-collinear vertices (turn < angle_deg), spikes, duplicate points and
    edges shorter than min_len.  A short edge is removed by extending its two
    neighbours to their intersection when that point is close by, otherwise by
    collapsing the edge to its midpoint.  Orientation is preserved."""
    pts = [np.asarray(p, float) for p in ring]
    ang = math.radians(angle_deg)
    if max_shift is None:
        max_shift = max(1.0, 3 * min_len)
    for _ in range(10 * len(pts) + 50):
        n = len(pts)
        if n < 3:
            return None
        changed = False
        # 1) duplicates, collinear vertices and spikes
        for i in range(n):
            a, b, c = pts[i - 1], pts[i], pts[(i + 1) % n]
            d1, d2 = b - a, c - b
            l1, l2 = math.hypot(*d1), math.hypot(*d2)
            if l1 < 1e-7 or l2 < 1e-7:
                del pts[i]
                changed = True
                break
            turn = math.atan2(_cross(d1, d2), float(np.dot(d1, d2)))
            if abs(turn) < ang or math.pi - abs(turn) < ang:
                del pts[i]
                changed = True
                break
        if changed:
            continue
        # 2) shortest edge
        lens = [math.hypot(*(pts[(i + 1) % n] - pts[i])) for i in range(n)]
        i = int(np.argmin(lens))
        if lens[i] >= min_len or n <= 3:
            break
        a, b = pts[i], pts[(i + 1) % n]
        pa, nb = pts[i - 1], pts[(i + 2) % n]
        d1, d2 = a - pa, nb - b
        den = _cross(d1, d2)
        mid = 0.5 * (a + b)
        newp = mid
        if abs(den) > 1e-9 * (math.hypot(*d1) * math.hypot(*d2)):
            s = _cross(b - pa, d2) / den
            x = pa + s * d1
            if math.hypot(*(x - mid)) < max_shift and 0 < s:
                newp = x
        j = (i + 1) % n
        if j > i:
            pts[i] = newp
            del pts[j]
        else:            # edge wraps around (i = n-1, j = 0)
            pts[j] = newp
            del pts[i]
    if len(pts) < 3:
        return None
    return np.array(pts)


# --------------------------------------------------------------------------- core

class _V:
    __slots__ = ("p", "vel", "prev", "next", "eid", "alive", "spike")

    def __init__(self, p, eid):
        self.p = np.asarray(p, float)
        self.eid = eid          # id of the edge from this vertex to self.next
        self.prev = self.next = None
        self.vel = None
        self.alive = True
        self.spike = False


class Skeleton:
    """Result of `skeleton()`.

    N, D, W, C0  per input edge: inward unit normal, unit direction, weight and line
                 offset; at time t the edge lies on  N . x = C0 + W t.
    faces[eid]   list of swept trapezoids, each a (4, 3) array of (x, z, t).
    top          remaining wavefront loops at t_max (list of (k, 2) arrays, outer CCW,
                 holes CW); empty if the wavefront vanished before t_max.
    t_end        time at which propagation stopped (max skeleton time if top == []).
    nodes        (x, z, t) of every event (skeleton nodes), for debugging/plots.
    edge_ring    (ring index, index in ring) for every eid.
    """

    def __init__(self):
        self.faces = {}
        self.top = []
        self.t_end = 0.0
        self.nodes = []


def skeleton(outer, holes=(), weights=None, t_max=None, max_events=None):
    """Compute the (weighted) straight skeleton of a polygon with holes.

    outer: (n, 2) CCW ring, holes: iterable of (m, 2) CW rings (not closed).
    weights: optional sequence of edge speeds in eid order (outer edges first, then
             each hole's edges); default 1.
    t_max: stop the wavefront at this time (offset distance)."""
    rings = [np.asarray(outer, float)] + [np.asarray(h, float) for h in holes]
    if ring_area(rings[0]) <= 0:
        raise SkeletonError("outer ring must be CCW")
    for h in rings[1:]:
        if ring_area(h) >= 0:
            raise SkeletonError("holes must be CW")

    Ns, Ds, C0s, ring_of = [], [], [], []
    verts = []
    eid = 0
    for ri, r in enumerate(rings):
        n = len(r)
        if n < 3:
            raise SkeletonError("ring with < 3 vertices")
        vs = []
        for i in range(n):
            d = r[(i + 1) % n] - r[i]
            L = math.hypot(*d)
            if L < 1e-9:
                raise SkeletonError("zero-length edge")
            d = d / L
            nrm = np.array([-d[1], d[0]])
            Ns.append(nrm)
            Ds.append(d)
            C0s.append(float(nrm @ r[i]))
            ring_of.append((ri, i))
            vs.append(_V(r[i], eid))
            eid += 1
        for i in range(n):
            vs[i].next = vs[(i + 1) % n]
            vs[(i + 1) % n].prev = vs[i]
        verts.extend(vs)

    S = Skeleton()
    S.N = np.array(Ns)
    S.D = np.array(Ds)
    S.C0 = np.array(C0s)
    S.W = np.ones(eid) if weights is None else np.asarray(weights, float).copy()
    if len(S.W) != eid:
        raise SkeletonError("weights length mismatch")
    S.edge_ring = ring_of
    N, D, W = S.N, S.D, S.W
    faces = {e: [] for e in range(eid)}
    S.faces = faces

    def velocity(v):
        ea, eb = v.prev.eid, v.eid
        na, nb = N[ea], N[eb]
        wa, wb = W[ea], W[eb]
        det = na[0] * nb[1] - na[1] * nb[0]
        dot = na[0] * nb[0] + na[1] * nb[1]
        v.spike = False
        if abs(det) < 1e-7:
            if dot > 0:
                v.vel = 0.5 * (wa + wb) * na
            else:
                v.vel = np.zeros(2)
                v.spike = True
            return
        v.vel = np.array([(wa * nb[1] - wb * na[1]) / det,
                          (na[0] * wb - nb[0] * wa) / det])

    for v in verts:
        velocity(v)

    alive = dict.fromkeys(verts)        # insertion-ordered -> deterministic
    t = 0.0
    n0 = len(verts)
    if max_events is None:
        max_events = 20 * n0 + 200
    TOL = 1e-7

    def kill(v):
        v.alive = False
        alive.pop(v, None)

    def new_vertex(p, prev, nxt, e):
        w = _V(p, e)
        w.prev, w.next = prev, nxt
        prev.next = w
        nxt.prev = w
        alive[w] = None
        return w

    def loops():
        seen = set()
        out = []
        for v in list(alive):
            if v in seen:
                continue
            lp = []
            u = v
            guard = 0
            while u not in seen:
                seen.add(u)
                lp.append(u)
                u = u.next
                guard += 1
                if guard > 10 * n0 + 100 or not u.alive:
                    raise SkeletonError("broken wavefront loop")
            if u is not v:
                raise SkeletonError("wavefront loop not closed")
            out.append(lp)
        return out

    def cleanup():
        """Zip spikes, drop degenerate loops.  Repeats until stable."""
        for _ in range(10 * n0 + 100):
            changed = False
            for lp in loops():
                if len(lp) < 3:
                    for u in lp:
                        kill(u)
                    changed = True
                    continue
                P = np.array([u.p for u in lp])
                area = ring_area(P)
                per = float(np.sum(np.hypot(*(np.roll(P, -1, 0) - P).T)))
                if abs(area) < 1e-9 + 1e-9 * per * per:
                    if area >= 0 or abs(area) < 1e-9:
                        for u in lp:
                            kill(u)
                        changed = True
                        continue
                for v in lp:
                    if not v.spike:
                        continue
                    a, b = v.prev, v.next
                    la = math.hypot(*(v.p - a.p))
                    lb = math.hypot(*(v.p - b.p))
                    if a is b:
                        for u in lp:
                            kill(u)
                    elif abs(la - lb) < 1e-6:
                        if a.prev is b:            # triangle collapsed onto a segment
                            for u in (a, b, v):
                                kill(u)
                        else:
                            m = new_vertex(a.p.copy(), a.prev, b.next, b.eid)
                            for u in (a, b, v):
                                kill(u)
                            velocity(m)
                            S.nodes.append((m.p[0], m.p[1], t))
                    elif la < lb:                   # a lies between v and b
                        a.next, b.prev = b, a
                        a.eid = v.eid
                        kill(v)
                        velocity(a)
                    else:                           # b lies between v and a
                        a.next, b.prev = b, a
                        kill(v)
                        velocity(b)
                    changed = True
                    break
                if changed:
                    break
            if not changed:
                return
        raise SkeletonError("cleanup did not converge")

    cleanup()
    events = 0
    while alive:
        events += 1
        if events > max_events:
            raise SkeletonError("too many events")
        vl = list(alive)
        idx = {v: i for i, v in enumerate(vl)}
        n = len(vl)
        P = np.array([v.p for v in vl])
        V = np.array([v.vel for v in vl])
        E = np.array([v.eid for v in vl])
        nxt = np.array([idx[v.next] for v in vl])
        prv = np.array([idx[v.prev] for v in vl])
        De = D[E]
        # ---- edge events
        L = np.einsum("ij,ij->i", De, P[nxt] - P)
        dL = np.einsum("ij,ij->i", De, V[nxt] - V)
        with np.errstate(divide="ignore", invalid="ignore"):
            se = np.where(dL < -1e-12, -L / dL, np.inf)
        se = np.where((L < -TOL) & (dL <= 1e-12), 0.0, se)
        se = np.maximum(se, 0.0)
        ie = int(np.argmin(se)) if n else -1
        s_edge = se[ie] if n else np.inf
        # ---- split events (reflex vertices vs all non-adjacent edges)
        Din = D[E[prv]]
        refl = np.where(Din[:, 0] * De[:, 1] - Din[:, 1] * De[:, 0] < -1e-10)[0]
        s_split = np.inf
        split = None
        if len(refl):
            Pr, Vr = P[refl], V[refl]                      # (R, 2)
            Nj, Cj, Wj = N[E], S.C0[E], W[E]               # (n,)
            dist = Pr @ Nj.T - (Cj + Wj * t)[None, :]     # (R, n)
            rate = Vr @ Nj.T - Wj[None, :]
            with np.errstate(divide="ignore", invalid="ignore"):
                s = np.where((rate < -1e-12) & (dist > -TOL), dist / -rate, np.inf)
            s = np.maximum(s, 0.0)
            ar = np.arange(len(refl))
            s[ar, refl] = np.inf
            s[ar, prv[refl]] = np.inf
            s[~np.isfinite(s)] = np.inf
            fin = np.isfinite(s)
            if fin.any():
                ss = np.where(fin, s, 0.0)
                X = Pr[:, None, :] + Vr[:, None, :] * ss[:, :, None]
                A = P[None, :, :] + V[None, :, :] * ss[:, :, None]
                B = P[nxt][None, :, :] + V[nxt][None, :, :] * ss[:, :, None]
                u = np.einsum("rjk,jk->rj", X - A, De)
                Lj = np.einsum("rjk,jk->rj", B - A, De)
                ok = fin & (u >= -1e-6) & (u <= Lj + 1e-6) & (Lj > -1e-6)
                s = np.where(ok, s, np.inf)
                k = int(np.argmin(s))
                r_i, j_i = divmod(k, n)
                if np.isfinite(s[r_i, j_i]):
                    s_split = s[r_i, j_i]
                    split = (refl[r_i], j_i)
        s_ev = min(s_edge, s_split)
        if not np.isfinite(s_ev):
            raise SkeletonError("wavefront stuck: no further events")
        if t_max is not None and t + s_ev >= t_max:
            ds = t_max - t
            _sweep(vl, P, V, nxt, E, ds, t, faces)
            for v, p in zip(vl, P + V * ds):
                v.p = p
            t = t_max
            S.top = [np.array([u.p for u in lp]) for lp in loops()]
            S.t_end = t
            return S
        _sweep(vl, P, V, nxt, E, s_ev, t, faces)
        Pn = P + V * s_ev
        for v, p in zip(vl, Pn):
            v.p = p
        t += s_ev
        if s_edge <= s_split + 1e-10:
            u = vl[ie]
            w = u.next
            if u.prev is w:                       # 2-vertex loop
                kill(u)
                kill(w)
            else:
                m = new_vertex(0.5 * (u.p + w.p), u.prev, w.next, w.eid)
                kill(u)
                kill(w)
                velocity(m)
                S.nodes.append((m.p[0], m.p[1], t))
        else:
            r, a = vl[split[0]], vl[split[1]]
            b = a.next
            X = r.p.copy()
            rp, rn = r.prev, r.next
            r1 = _V(X, a.eid)
            r2 = _V(X.copy(), r.eid)
            r1.prev, r1.next = rp, b
            rp.next = r1
            b.prev = r1
            r2.prev, r2.next = a, rn
            a.next = r2
            rn.prev = r2
            kill(r)
            alive[r1] = None
            alive[r2] = None
            velocity(r1)
            velocity(r2)
            S.nodes.append((X[0], X[1], t))
        cleanup()
    S.t_end = t
    return S


def _sweep(vl, P, V, nxt, E, ds, t, faces):
    if ds <= 0:
        return
    Q = P + V * ds
    for i in range(len(vl)):
        j = nxt[i]
        faces[int(E[i])].append(np.array([[P[i, 0], P[i, 1], t],
                                          [P[j, 0], P[j, 1], t],
                                          [Q[j, 0], Q[j, 1], t + ds],
                                          [Q[i, 0], Q[i, 1], t + ds]]))


# --------------------------------------------------------------------------- faces

def face_polygons(S, grid=1e-5, simplify_tol=1e-4):
    """Union the swept trapezoids into one shapely geometry per input edge.

    Returns {eid: (kind, geom)}: kind 'plan' -> geom in (x, z) for edges with W > 0;
    kind 'vert' -> geom in (u, t) with u = D . x, for W == 0 (vertical faces)."""
    import shapely
    from shapely.geometry import Polygon
    out = {}
    for e, quads in S.faces.items():
        if not quads:
            continue
        vert = S.W[e] <= 0
        polys = []
        for q in quads:
            if vert:
                c = np.c_[q[:, :2] @ S.D[e], q[:, 2]]
            else:
                c = q[:, :2]
            if abs(ring_area(c)) < 1e-12:
                continue
            pg = Polygon(c)
            if not pg.is_valid:
                pg = shapely.make_valid(pg)
            polys.append(pg)
        if not polys:
            continue
        g = shapely.union_all(polys, grid_size=grid)
        g = g.simplify(simplify_tol, preserve_topology=True)
        if g.is_empty or g.area < 1e-9:
            continue
        out[e] = ("vert" if vert else "plan", g)
    return out


# --------------------------------------------------------------------------- tests

def _check(name, outer, holes=(), expect_t=None, expect_faces=None, t_max=None, weights=None):
    import shapely
    from shapely.geometry import Polygon
    outer = orient(outer, True)
    holes = [orient(h, False) for h in holes]
    S = skeleton(outer, holes, weights=weights, t_max=t_max)
    fp = face_polygons(S)
    poly = Polygon(outer, holes)
    plan = [g for k, g in fp.values() if k == "plan"]
    top_area = 0.0
    if S.top:
        tops = [Polygon(r) for r in S.top if ring_area(r) > 0]
        hls = [Polygon(r) for r in S.top if ring_area(r) < 0]
        tg = shapely.union_all(tops)
        if hls:
            tg = tg.difference(shapely.union_all(hls))
        top_area = tg.area
        plan.append(tg)
    tot = sum(g.area for g in plan)
    uni = shapely.union_all(plan).area
    ok = abs(tot - poly.area) < 1e-4 * poly.area and abs(uni - poly.area) < 1e-4 * poly.area
    msg = (f"{name:28s} area {poly.area:9.3f} faces {tot:9.3f} union {uni:9.3f} "
           f"t_end {S.t_end:7.3f} nfaces {len(fp)} events {len(S.nodes)}")
    if expect_t is not None:
        ok &= abs(S.t_end - expect_t) < 1e-6
    if expect_faces is not None:
        ok &= len(fp) == expect_faces
    print(("PASS " if ok else "FAIL ") + msg + (f" top {top_area:.3f}" if t_max else ""))
    return ok, S, fp


def _tests():
    R = np.array
    allok = True
    cases = [
        ("square 10", R([[0, 0], [10, 0], [10, 10], [0, 10]]), (), 5.0),
        ("rect 10x20", R([[0, 0], [20, 0], [20, 10], [0, 10]]), (), 5.0),
        ("rect rotated 33deg", None, (), 4.0),
        ("L shape", R([[0, 0], [20, 0], [20, 8], [8, 8], [8, 20], [0, 20]]), (), 4.0),
        ("T shape", R([[0, 0], [30, 0], [30, 8], [19, 8], [19, 25], [11, 25], [11, 8], [0, 8]]), (), 4.0),
        ("U shape", R([[0, 0], [30, 0], [30, 20], [22, 20], [22, 8], [8, 8], [8, 20], [0, 20]]), (), 4.0),
        ("plus / cross", R([[10, 0], [20, 0], [20, 10], [30, 10], [30, 20], [20, 20], [20, 30],
                            [10, 30], [10, 20], [0, 20], [0, 10], [10, 10]]), (), None),
        ("H shape", R([[0, 0], [8, 0], [8, 10], [22, 10], [22, 0], [30, 0], [30, 30], [22, 30],
                       [22, 18], [8, 18], [8, 30], [0, 30]]), (), 4.0),
        ("irregular", R([[0, 0], [17, 2], [21, 11], [13, 9], [12, 19], [3, 15], [5, 8]]), (), None),
        ("square ring (hole)", R([[0, 0], [30, 0], [30, 30], [0, 30]]),
         (R([[10, 10], [20, 10], [20, 20], [10, 20]]),), 5.0),
        ("rect w/ 2 holes", R([[0, 0], [50, 0], [50, 20], [0, 20]]),
         (R([[5, 5], [15, 5], [15, 15], [5, 15]]), R([[30, 6], [44, 6], [44, 14], [30, 14]])), None),
        ("offset hole", R([[0, 0], [40, 0], [40, 30], [0, 30]]),
         (R([[6, 7], [19, 5], [21, 20], [9, 23]]),), None),
    ]
    th = math.radians(33)
    rot = R([[math.cos(th), -math.sin(th)], [math.sin(th), math.cos(th)]])
    cases[2] = ("rect rotated 33deg", (R([[0, 0], [25, 0], [25, 8], [0, 8]]) + [3, 4]) @ rot.T, (), 4.0)
    for name, o, h, et in cases:
        ok, S, fp = _check(name, o, h, expect_t=et)
        allok &= ok
    # rectangle: ridge length 10 at t = 5 -> hip faces: 2 triangles + 2 trapezoids
    ok, S, fp = _check("rect faces", R([[0, 0], [20, 0], [20, 10], [0, 10]]))
    tri = sorted(len(g.exterior.coords) - 1 for k, g in fp.values())
    ok2 = tri == [3, 3, 4, 4]
    print(("PASS " if ok2 else "FAIL ") + f"rect face vertex counts {tri}")
    allok &= ok and ok2
    # capped (offset polygon remains)
    ok, S, fp = _check("U capped t=2", cases[5][1], t_max=2.0)
    allok &= ok and len(S.top) == 1
    ok, S, fp = _check("ring capped t=3", cases[9][1], cases[9][2], t_max=3.0)
    allok &= ok and len(S.top) == 2
    # weighted: gable rectangle (short edges weight 0)
    ok, S, fp = _check("gable rect", R([[0, 0], [20, 0], [20, 10], [0, 10]]), weights=[1, 0, 1, 0],
                       expect_t=5.0)
    kinds = sorted(k for k, g in fp.values())
    ok2 = kinds == ["plan", "plan", "vert", "vert"] and all(
        abs(g.area - 20 * 10 / 2) < 1e-6 for k, g in fp.values() if k == "plan")
    print(("PASS " if ok2 else "FAIL ") + f"gable faces {kinds}")
    allok &= ok and ok2
    # random star-ish polygons
    rng = np.random.default_rng(1)
    nfail = 0
    for k in range(40):
        m = rng.integers(5, 25)
        ang = np.sort(rng.uniform(0, 2 * np.pi, m))
        rad = rng.uniform(5, 20, m)
        o = np.c_[rad * np.cos(ang), rad * np.sin(ang)]
        o = simplify_ring(o, 2.0, 0.3)
        try:
            ok, S, fp = _check(f"random {k}", o)
        except SkeletonError as ex:
            print("FAIL random", k, ex)
            ok = False
        nfail += not ok
    print(f"random polygons: {40 - nfail}/40 ok")
    allok &= nfail <= 1
    print("ALL OK" if allok else "SOME FAILED")
    return allok


if __name__ == "__main__":
    import sys
    sys.exit(0 if _tests() else 1)
