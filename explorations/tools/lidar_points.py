# Decode the fetched EPT nodes into one compact point cache in world metres.
#   python3 -P tools/lidar_points.py   -> data/lidar/raw/points.npz
# Keeps points inside the old-DEM bbox, drops noise (class 7, 18) and withheld points.
# Horizontal: EPT stores EPSG:3857 -> inverse Mercator -> lat/lon -> the build_stanford.py projection.
# Vertical: Z is metres, NAVD88 (GEOID18) orthometric, as in the source LAS (US ft converted by Entwine).
import os, sys, json, glob
import numpy as np, laspy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lidar_common import RAW, merc_to_world, outer_world

files = sorted(glob.glob(os.path.join(RAW, 'ept', 'laz', '*.laz')))
sel = json.load(open(os.path.join(RAW, 'ept', 'selected_nodes.json')))
missing = [k for k in sel if not os.path.exists(os.path.join(RAW, 'ept', 'laz', f'{k}.laz'))]
if missing: sys.exit(f'{len(missing)} selected nodes not downloaded yet; re-run tools/lidar_fetch.py')
x0, z0, x1, z1 = outer_world()
cols = {k: [] for k in ('x', 'z', 'h', 'c', 'rn', 'nr')}; tmin, tmax = np.inf, -np.inf
for i, f in enumerate(files):
    las = laspy.read(f)
    x, z = merc_to_world(np.asarray(las.x), np.asarray(las.y))
    c = np.asarray(las.classification)
    m = (x >= x0) & (x <= x1) & (z >= z0) & (z <= z1) & (c != 7) & (c != 18) & ~np.asarray(las.withheld, bool)
    if not m.any(): continue
    cols['x'].append(x[m].astype('f4')); cols['z'].append(z[m].astype('f4')); cols['h'].append(np.asarray(las.z)[m].astype('f4'))
    cols['c'].append(c[m].astype('u1')); cols['rn'].append(np.asarray(las.return_number)[m].astype('u1'))
    cols['nr'].append(np.asarray(las.number_of_returns)[m].astype('u1'))
    t = np.asarray(las.gps_time)[m]; tmin = min(tmin, t.min()); tmax = max(tmax, t.max())
    if i % 100 == 0: print(f'{i}/{len(files)}', flush=True)
out = {k: np.concatenate(v) for k, v in cols.items()}
np.savez(os.path.join(RAW, 'points.npz'), gps=np.array([tmin, tmax]), **out)
n = len(out['x']); area = (x1 - x0) * (z1 - z0)
print(f'{n:,} pts, {n / area:.2f} pts/m2 over {area / 1e6:.1f} km2; classes', dict(zip(*np.unique(out['c'], return_counts=True))))
# Adjusted standard GPS time = GPS seconds - 1e9; GPS epoch 1980-01-06 (18 leap s ignored for a date)
import datetime as dt
d = lambda t: (dt.datetime(1980, 1, 6) + dt.timedelta(seconds=float(t) + 1e9)).date()
print('acquired', d(tmin), '..', d(tmax))
