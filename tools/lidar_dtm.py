# Bare-earth DTM from LiDAR ground returns (class 2).
#   python3 -P tools/lidar_dtm.py
# -> data/lidar/dtm.bin + dtm.json         2 m grid over CORE_XZ (every building, the requested extent + 100 m)
# -> data/lidar/dtm_outer.bin + .json      10 m grid over the whole old-DEM bbox (for far terrain / horizon)
# Float32 LE, row-major, rows along +z: value[j*nx+i] is the elevation at (x0 + i*d, z0 + j*d).
# Absolute elevations, metres, NAVD88 (GEOID18).
import os, sys, json
import numpy as np
from scipy.interpolate import griddata
from scipy.ndimage import median_filter, distance_transform_edt
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lidar_common import RAW, LIDAR, DATA, CORE_XZ, outer_world

P = np.load(os.path.join(RAW, 'points.npz'))
g = P['c'] == 2; GX, GZ, GH = P['x'][g], P['z'][g], P['h'][g]
print(f'{g.sum():,} ground points')

def bake(x0, z0, x1, z1, d, name, spike=3.0):
    nx = int(round((x1 - x0) / d)) + 1; nz = int(round((z1 - z0) / d)) + 1
    i = np.rint((GX - x0) / d).astype(np.int64); j = np.rint((GZ - z0) / d).astype(np.int64)
    m = (i >= 0) & (i < nx) & (j >= 0) & (j < nz); k = j[m] * nx + i[m]
    cnt = np.bincount(k, minlength=nx * nz); s = np.bincount(k, GH[m], minlength=nx * nz)
    E = np.full(nx * nz, np.nan, 'f8'); E[cnt > 0] = s[cnt > 0] / cnt[cnt > 0]
    E = E.reshape(nz, nx); known = ~np.isnan(E)
    # knock out isolated spikes (stray mis-classified returns) before filling
    near = distance_transform_edt(~known, return_distances=False, return_indices=True)
    med = median_filter(E[near[0], near[1]], 5)  # nearest-filled so holes don't bias the median
    bad = known & (np.abs(E - med) > spike); E[bad] = np.nan; known &= ~bad
    jj, ii = np.nonzero(known); hj, hi = np.nonzero(~known)
    print(f'{name}: {nx}x{nz} @ {d} m, {known.mean() * 100:.1f}% cells measured, {bad.sum()} spikes removed; filling {len(hj):,}')
    if len(hj):
        v = griddata((ii, jj), E[known], (hi, hj), method='linear')
        nn = np.isnan(v)
        if nn.any(): v[nn] = griddata((ii, jj), E[known], (hi[nn], hj[nn]), method='nearest')
        E[hj, hi] = v
    E = E.astype('<f4')
    E.tofile(os.path.join(LIDAR, f'{name}.bin'))
    meas = known.reshape(-1)
    meta = {'x0': x0, 'z0': z0, 'd': d, 'nx': nx, 'nz': nz, 'format': 'float32 little-endian, row-major, rows along +z; value[j*nx+i] at (x0+i*d, z0+j*d)',
            'min': round(float(E.min()), 2), 'max': round(float(E.max()), 2), 'measured_frac': round(float(meas.mean()), 3)}
    return E, meta

old = json.load(open(os.path.join(DATA, 'stanford.json')))
datum = ('Absolute orthometric elevation in metres, NAVD88 (GEOID18), from USGS 3DEP CA_SantaClaraCounty_2020 ground returns '
         '(class 2). World coords use the build_stanford.py projection (LAT0,LON0 = 37.42740,-122.17020).')
E, meta = bake(*CORE_XZ[:2], *CORE_XZ[2:], 2.0, 'dtm')
x0, z0, d, nx = meta['x0'], meta['z0'], meta['d'], meta['nx']
g0 = float(E[int(round(-z0 / d)), int(round(-x0 / d))])
meta.update(datum=datum, origin_ground=round(g0, 2),
            note=f'Elevation at world origin (Main Quad courtyard) is {g0:.2f} m; old stanford.json ground was {old["ground"]} m '
                 f'(old DEM), so new_absolute - old_absolute at the origin = {g0 - old["ground"]:+.2f} m. To use as scene heights '
                 f'relative to the origin, subtract origin_ground.')
json.dump(meta, open(os.path.join(LIDAR, 'dtm.json'), 'w'), indent=1)

ox0, oz0, ox1, oz1 = outer_world()
ox0, oz0 = np.ceil(ox0 / 10) * 10, np.ceil(oz0 / 10) * 10; ox1, oz1 = np.floor(ox1 / 10) * 10, np.floor(oz1 / 10) * 10
EO, mo = bake(float(ox0), float(oz0), float(ox1), float(oz1), 10.0, 'dtm_outer', spike=10.0)
mo.update(datum=datum, origin_ground=round(g0, 2), note='10 m version over the whole old-DEM bbox; same datum as dtm.bin. '
          'Cells beyond the Santa Clara County survey edge (north of San Francisquito Creek) are extrapolated (see measured_frac).')
json.dump(mo, open(os.path.join(LIDAR, 'dtm_outer.json'), 'w'), indent=1)

# Compare with the old baked 10 m grid
h = old['height']; Ho = np.fromfile(os.path.join(DATA, 'stanford-height.bin'), '<u2').reshape(h['nz'], h['nx']) / 100 + h['lo'] + old['ground']
X = h['x0'] + np.arange(h['nx']) * h['d']; Z = h['z0'] + np.arange(h['nz']) * h['d']
ii = np.rint((X - x0) / d).astype(int); jj = np.rint((Z - z0) / d).astype(int)
mi = (ii >= 0) & (ii < nx); mj = (jj >= 0) & (jj < meta['nz'])
diff = E[np.ix_(jj[mj], ii[mi])] - Ho[np.ix_(mj, mi)]
print(f'origin ground: lidar {g0:.2f} m vs old {old["ground"]} m;  new-old over core: mean {diff.mean():+.2f}, '
      f'median {np.median(diff):+.2f}, rms {np.sqrt((diff ** 2).mean()):.2f}, p5..p95 {np.percentile(diff, 5):+.1f}..{np.percentile(diff, 95):+.1f} m')
print(f'core range {E.min():.1f}..{E.max():.1f} m')
