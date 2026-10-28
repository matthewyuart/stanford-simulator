# Individual trees from the LiDAR vegetation canopy height model (CHM).
#   python3 -P tools/lidar_trees.py   (needs data/lidar/raw/points.npz and data/lidar/dtm.bin)
# -> data/lidar/trees.json   [[x, z, height_m, crown_radius_m], ...]  (world metres, height above DTM)
# -> data/lidar/groves.json  contiguous closed-canopy patches >= 1 ha (centroid, area, heights, tree count)
# Method: vegetation returns (class 3/4/5) normalised by the DTM -> 1 m max-height CHM -> pit fill + light
# Gaussian smoothing -> local maxima >= MIN_H with a height-dependent suppression radius (taller trees own wider
# crowns) -> crown radius = median distance along 8 rays to where the CHM drops below 55% of the peak or starts
# rising into a neighbouring crown.
import os, sys, json
import numpy as np
from scipy.ndimage import map_coordinates, grey_closing, gaussian_filter, maximum_filter, label, find_objects
from scipy.spatial import cKDTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lidar_common import RAW, LIDAR, DATA, CORE_XZ, world_to_ll

MIN_H = 4.0
dm = json.load(open(os.path.join(LIDAR, 'dtm.json')))
E = np.fromfile(os.path.join(LIDAR, 'dtm.bin'), '<f4').reshape(dm['nz'], dm['nx'])
P = np.load(os.path.join(RAW, 'points.npz'))
v = (P['c'] >= 3) & (P['c'] <= 5)
X, Z = P['x'][v], P['z'][v]
x0, z0, x1, z1 = CORE_XZ; D = 1.0
m = (X >= x0) & (X < x1) & (Z >= z0) & (Z < z1); X, Z = X[m], Z[m]
Hn = P['h'][v][m] - map_coordinates(E, [(Z - dm['z0']) / dm['d'], (X - dm['x0']) / dm['d']], order=1, mode='nearest')
nx, nz = int((x1 - x0) / D), int((z1 - z0) / D)
chm = np.zeros(nz * nx, 'f4')
np.maximum.at(chm, ((Z - z0) // D).astype(np.int64) * nx + ((X - x0) // D).astype(np.int64), np.clip(Hn, 0, 90))
chm = chm.reshape(nz, nx)
chm = grey_closing(chm, 3)                 # fill 1-cell pits/gaps from the ~1.6 pt/m2 sampling
chm = gaussian_filter(chm, 0.8)
print(f'{len(X):,} vegetation returns; canopy >= {MIN_H} m covers {(chm >= MIN_H).mean() * 100:.1f}% of core area')

pk = (chm == maximum_filter(chm, 3)) & (chm >= MIN_H)
pj, pi = np.nonzero(pk); ph = chm[pj, pi]
o = np.argsort(-ph); pj, pi, ph = pj[o], pi[o], ph[o]
rad = np.clip(1.5 + 0.11 * ph, 2.0, 7.0)
pts = np.c_[pi, pj] * D; kd = cKDTree(pts); taken = np.zeros(len(ph), bool); alive = np.ones(len(ph), bool)
for k in range(len(ph)):                   # greedy NMS, tallest first
    if not alive[k]: continue
    taken[k] = True
    for q in kd.query_ball_point(pts[k], rad[k]):
        if q != k: alive[q] = False
pj, pi, ph = pj[taken], pi[taken], ph[taken]

steps = np.arange(1, 31) * 0.5             # up to 15 m
ang = np.arange(8) * np.pi / 4
rj = pj[:, None, None] + (np.sin(ang)[None, :, None] * steps[None, None, :]) / D
ri = pi[:, None, None] + (np.cos(ang)[None, :, None] * steps[None, None, :]) / D
prof = map_coordinates(chm, [rj.ravel(), ri.ravel()], order=1, mode='constant', cval=0).reshape(rj.shape)
runmin = np.minimum.accumulate(prof, axis=2)
stop = (prof < 0.55 * ph[:, None, None]) | (prof > runmin + 0.6)
first = np.where(stop.any(2), stop.argmax(2), len(steps) - 1)
crown = np.median(steps[first], axis=1)
nn = cKDTree(np.c_[pi, pj] * D).query(np.c_[pi, pj] * D, 2)[0][:, 1]
crown = np.clip(np.minimum(crown, 0.75 * nn + 0.5), 1.0, 15.0)   # don't let neighbouring crowns swallow each other

tx, tz = x0 + (pi + 0.5) * D, z0 + (pj + 0.5) * D
trees = [[round(float(a), 1), round(float(b), 1), round(float(h), 1), round(float(r), 1)] for a, b, h, r in zip(tx, tz, ph, crown)]
json.dump(trees, open(os.path.join(LIDAR, 'trees.json'), 'w'), separators=(',', ':'))
print(f'{len(trees):,} trees; height p10/50/90/max {np.percentile(ph, [10, 50, 90]).round(1)} {ph.max():.1f} m; '
      f'crown radius p10/50/90 {np.percentile(crown, [10, 50, 90]).round(1)} m')

# Groves: closed canopy (>= 60% of a 20 m cell above MIN_H), connected, >= 1 ha
C = 20; cz, cx = nz // C, nx // C
cov = (chm[:cz * C, :cx * C] >= MIN_H).reshape(cz, C, cx, C).mean((1, 3))
hgt = chm[:cz * C, :cx * C].reshape(cz, C, cx, C).max((1, 3))
lab, n = label(cov >= 0.6)
groves = []
for g, sl in enumerate(find_objects(lab), 1):
    mm = lab == g; a = mm.sum() * C * C
    if a < 10000: continue
    jj, ii = np.nonzero(mm); gx = x0 + (ii.mean() + 0.5) * C; gz = z0 + (jj.mean() + 0.5) * C
    inside = mm[np.clip(((tz - z0) // C).astype(int), 0, cz - 1), np.clip(((tx - x0) // C).astype(int), 0, cx - 1)]
    lat, lon = world_to_ll(gx, gz)
    groves.append({'x': round(gx), 'z': round(gz), 'lat': round(float(lat), 5), 'lon': round(float(lon), 5), 'area_ha': round(a / 1e4, 1),
                   'bbox': [round(x0 + sl[1].start * C), round(z0 + sl[0].start * C), round(x0 + sl[1].stop * C), round(z0 + sl[0].stop * C)],
                   'canopy_cover': round(float(cov[mm].mean()), 2), 'top_height_p90': round(float(np.percentile(hgt[mm], 90)), 1),
                   'n_trees': int(inside.sum())})
groves.sort(key=lambda g: -g['area_ha'])
json.dump(groves, open(os.path.join(LIDAR, 'groves.json'), 'w'), indent=1)
for g in groves[:15]: print(g)
