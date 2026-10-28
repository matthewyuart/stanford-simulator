# Per-building heights + roof form from LiDAR returns inside each OSM footprint.
#   python3 -P tools/lidar_buildings.py   (needs data/lidar/raw/points.npz and data/lidar/dtm.bin)
# -> data/lidar/buildings.json  { "<osm id>": {ground, h_eave, h_max, h_median, roof, ridge_deg, pitch_deg, n_pts, src} }
#   ground   absolute DTM elevation (NAVD88 m) = median of the bare-earth grid sampled along the footprint outline
#   h_*      metres above that ground, from the roof skin only (facade returns removed, see top_surface);
#            h_max = highest roof return, h_median = median roof return,
#            h_eave = 15th percentile of roof returns within 2.5 m of the outline (inside)
#   roof     flat | pitched | complex from per-point local plane normals (PCA of 2.5 m neighbourhoods)
#   ridge_deg  compass bearing of the dominant ridge line in [0,180) (0 = N-S ridge, 90 = E-W), pitched only
#   cover    roof returns per m2 of footprint (typ. 0.5-0.9); < 0.25 means low confidence (below-grade, under canopy, or post-2020)
#   src      'class6' (LiDAR building class) | 'class1' (unclassified fallback) | 'none' (no usable returns)
import os, sys, json
import numpy as np
from matplotlib.path import Path
from scipy.spatial import cKDTree
from scipy.ndimage import map_coordinates, maximum_filter
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lidar_common import RAW, LIDAR, DATA

dm = json.load(open(os.path.join(LIDAR, 'dtm.json')))
E = np.fromfile(os.path.join(LIDAR, 'dtm.bin'), '<f4').reshape(dm['nz'], dm['nx'])
def dtm(x, z):
    return map_coordinates(E, [(np.asarray(z) - dm['z0']) / dm['d'], (np.asarray(x) - dm['x0']) / dm['d']], order=1, mode='nearest')

P = np.load(os.path.join(RAW, 'points.npz'))
keep = P['c'] != 2
X, Z, H, C = P['x'][keep], P['z'][keep], P['h'][keep], P['c'][keep]
tree2 = cKDTree(np.c_[X, Z])
print(f'{len(X):,} non-ground points indexed')

def densify(r, step=1.0):
    out = []
    for a, b in zip(r, np.roll(r, -1, 0)):
        n = max(1, int(np.ceil(np.hypot(*(b - a)) / step)))
        out.append(a + (b - a) * np.arange(n)[:, None] / n)
    return np.vstack(out)

def area(r):
    return 0.5 * abs(np.dot(r[:, 0], np.roll(r[:, 1], 1)) - np.dot(r[:, 1], np.roll(r[:, 0], 1)))

def edge_dist(p, r):
    a = r; b = np.roll(r, -1, 0); ab = b - a; L2 = np.maximum((ab ** 2).sum(1), 1e-9)
    t = np.clip(((p[:, None, :] - a[None]) * ab[None]).sum(2) / L2[None], 0, 1)
    q = a[None] + t[..., None] * ab[None]
    return np.sqrt(((p[:, None, :] - q) ** 2).sum(2)).min(1)

def roof_form(p3, ring):
    """p3: (n,3) x, z, h roof points.  Returns roof, ridge_deg, pitch_deg."""
    n = len(p3)
    if n < 8:
        return ('flat' if n < 3 or np.ptp(p3[:, 2]) < 1.0 else 'complex'), None, None
    kd = cKDTree(p3[:, :2]); nb = kd.query_ball_point(p3[:, :2], 2.5)
    slope = np.full(n, np.nan); az = np.full(n, np.nan)
    for i, idx in enumerate(nb):
        if len(idx) < 5: continue
        q = p3[idx]; q = q - q.mean(0)
        w, v = np.linalg.eigh(q.T @ q)
        nrm = v[:, 0]
        if w[0] / max(w.sum(), 1e-9) > 0.05: continue   # not locally planar (edge, wall, vegetation-like)
        nrm = nrm if nrm[2] >= 0 else -nrm
        slope[i] = np.degrees(np.arccos(min(1.0, nrm[2])))
        az[i] = np.arctan2(nrm[1], nrm[0])               # downslope axis in world x/z plane
    ok = ~np.isnan(slope)
    if ok.sum() < max(5, 0.3 * n):
        return 'complex', None, None
    s = slope[ok]; a = az[ok]
    f_flat = (s < 12).mean(); sl = (s >= 15) & (s <= 60); f_sl = sl.mean()
    if f_flat >= 0.65:
        return 'flat', None, None
    if f_sl >= 0.5:
        th = a[sl]
        R2 = abs(np.exp(2j * th).mean()); R4 = abs(np.exp(4j * th).mean())
        if max(R2, R4) > 0.45:
            if R2 >= R4:
                ax = np.angle(np.exp(2j * th).mean()) / 2 + np.pi / 2      # gable: ridge perpendicular to slope axis
            else:                                                          # hip: pick the axis along the long side
                base = np.angle(np.exp(4j * th).mean()) / 4
                c = ring - ring.mean(0); _, _, vt = np.linalg.svd(c, full_matrices=False); long = np.arctan2(vt[0, 1], vt[0, 0])
                cand = [base, base + np.pi / 2]
                ax = min(cand, key=lambda t: abs(np.sin(t - long)))
            dx, dz = np.cos(ax), np.sin(ax)
            bearing = float(np.degrees(np.arctan2(dx, -dz)) % 180)
            return 'pitched', round(bearing, 1), round(float(np.median(s[sl])), 1)
    return 'complex', None, None

def top_surface(p3, ed, cell=1.5):
    """EPT keeps a 3D sample, so tall buildings carry many facade returns. Keep only the roof skin:
    points within 1.2 m of the highest return in their 1.5 m cell, and (near the outline) not >3 m
    below the highest return of the 3x3 neighbourhood (an edge cell that only caught wall returns)."""
    i = np.floor(p3[:, 0] / cell).astype(np.int64); j = np.floor(p3[:, 1] / cell).astype(np.int64)
    i -= i.min(); j -= j.min(); nx, nz = i.max() + 1, j.max() + 1
    top = np.full((nz, nx), -np.inf); np.maximum.at(top, (j, i), p3[:, 2])
    t3 = maximum_filter(top, 3, mode='constant', cval=-np.inf)
    return (p3[:, 2] >= top[j, i] - 1.2) & ((ed > 1.5) | (p3[:, 2] >= t3[j, i] - 3.0))

bl = json.load(open(os.path.join(DATA, 'stanford.json')))['buildings']
out = {}
for k, b in enumerate(bl):
    rings = [np.array(r, float).reshape(-1, 2) / 10 for r in b['r']]
    outer = rings[0]
    g = float(np.median(dtm(*densify(outer).T)))
    c = outer.mean(0); rad = np.sqrt(((outer - c) ** 2).sum(1)).max() + 1
    idx = np.array(tree2.query_ball_point(c, rad), int)
    rec = {'ground': round(g, 2), 'h_eave': None, 'h_max': None, 'h_median': None, 'roof': None, 'ridge_deg': None,
           'pitch_deg': None, 'n_pts': 0, 'cover': 0.0, 'src': 'none'}
    if len(idx):
        pts = np.c_[X[idx], Z[idx]]
        ins = Path(outer).contains_points(pts)
        for hole in rings[1:]: ins &= ~Path(hole).contains_points(pts)
        idx = idx[ins]
        sel = idx[C[idx] == 6]; src = 'class6'
        if len(sel) < 3:
            alt = idx[(C[idx] == 1) & (H[idx] > g + 2.0)]
            if len(alt) >= 3: sel, src = alt, 'class1'
        if len(sel) >= 1:
            p3 = np.c_[X[sel], Z[sel], H[sel]]
            ed = edge_dist(p3[:, :2], outer)
            ts = top_surface(p3, ed); p3, ed = p3[ts], ed[ts]
            rel = p3[:, 2] - g
            near = rel[ed < 2.5] if (ed < 2.5).sum() >= 5 else rel
            roof, ridge, pitch = roof_form(p3, outer)
            rec.update(h_eave=round(float(np.percentile(near, 15)), 2), h_max=round(float(rel.max()), 2),
                       h_median=round(float(np.median(rel)), 2), roof=roof, ridge_deg=ridge, pitch_deg=pitch,
                       n_pts=int(len(p3)), cover=round(len(p3) / max(area(outer), 1.0), 2), src=src)
    out[b['id']] = rec
    if k % 200 == 0: print(f'{k}/{len(bl)}', flush=True)

json.dump(out, open(os.path.join(LIDAR, 'buildings.json'), 'w'), separators=(',', ':'))
v = list(out.values())
from collections import Counter
print('src', Counter(r['src'] for r in v), 'roof', Counter(r['roof'] for r in v))
for i, name in [('w232805688', 'Hoover Tower'), ('r35820', 'Main Quad'), ('w688574367', 'EVGR A'), ('w688574371', 'EVGR B'),
                ('w688574375', 'EVGR C'), ('w688574382', 'EVGR D'), ('r18564360', 'Stanford Stadium'), ('w232841885', 'Gates')]:
    print(name, out[i])
