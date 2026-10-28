# Resumable fetch of USGS 3DEP Entwine Point Tile (EPT) nodes covering Stanford (depth 9 ~ 1.6 pts/m2; max depth 11).
#   python3 -P tools/lidar_fetch.py [--dry] [--core-depth 10] [--outer-depth 9]
# Every node lands as data/lidar/raw/ept/laz/<D-X-Y-Z>.laz (written to .part then renamed), so an
# interrupted run simply resumes: finished files are skipped, partial ones are re-fetched.
import json, os, sys, time, argparse, urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lidar_common import EPT, RAW, OUTER_LL, CORE_XZ, ll_to_merc, world_to_merc

ap = argparse.ArgumentParser()
ap.add_argument('--dry', action='store_true')
ap.add_argument('--core-depth', type=int, default=9)
ap.add_argument('--outer-depth', type=int, default=9)
ap.add_argument('--workers', type=int, default=12)
ap.add_argument('--box', help='x0,z0,x1,z1 world metres: fetch only this small box at full depth into laz_hi/ (landmark checks)')
ap.add_argument('--box-depth', type=int, default=16)
a = ap.parse_args()

EDIR = os.path.join(RAW, 'ept'); HDIR = os.path.join(EDIR, 'hierarchy'); LDIR = os.path.join(EDIR, 'laz_hi' if a.box else 'laz')
for d in (HDIR, LDIR): os.makedirs(d, exist_ok=True)

def get(url, path, tries=6):
    if os.path.exists(path) and os.path.getsize(path) > 0: return path
    part = path + '.part'
    for k in range(tries):
        try:
            with urllib.request.urlopen(url, timeout=60) as r, open(part, 'wb') as f:
                n = int(r.headers.get('Content-Length', -1))
                while True:
                    b = r.read(1 << 16)
                    if not b: break
                    f.write(b)
            if n >= 0 and os.path.getsize(part) != n: raise IOError(f'short read {os.path.getsize(part)}/{n}')
            os.replace(part, path); return path
        except Exception as e:
            print(f'  retry {k + 1}/{tries} {url}: {e}', flush=True); time.sleep(2 * (k + 1))
    raise RuntimeError(f'failed {url}')

meta = json.load(open(get(f'{EPT}/ept.json', os.path.join(EDIR, 'ept.json'))))
B = meta['bounds']; W = B[3] - B[0]

def rect(key):
    D, X, Y, _ = map(int, key.split('-')); s = W / 2 ** D
    return B[0] + X * s, B[1] + Y * s, B[0] + (X + 1) * s, B[1] + (Y + 1) * s

la0, lo0, la1, lo1 = OUTER_LL
ox0, oy0 = ll_to_merc(la0, lo0); ox1, oy1 = ll_to_merc(la1, lo1)
cx0, cy1 = world_to_merc(CORE_XZ[0], CORE_XZ[1]); cx1, cy0 = world_to_merc(CORE_XZ[2], CORE_XZ[3])
hit = lambda r, x0, y0, x1, y1: r[0] < x1 and r[2] > x0 and r[1] < y1 and r[3] > y0
if a.box:
    bx0, bz0, bx1, bz1 = map(float, a.box.split(','))
    hx0, hy1 = world_to_merc(bx0, bz0); hx1, hy0 = world_to_merc(bx1, bz1)
def wanted(key):
    D = int(key.split('-')[0]); r = rect(key)
    if a.box: return D <= a.box_depth and hit(r, hx0, hy0, hx1, hy1)
    return (D <= a.core_depth and hit(r, cx0, cy0, cx1, cy1)) or (D <= a.outer_depth and hit(r, ox0, oy0, ox1, oy1))

# Walk the hierarchy, descending into sub-hierarchy files (count == -1) only where needed.
nodes = {}; todo = ['0-0-0-0']
while todo:
    k = todo.pop()
    h = json.load(open(get(f'{EPT}/ept-hierarchy/{k}.json', os.path.join(HDIR, f'{k}.json'))))
    for key, n in h.items():
        if not wanted(key): continue
        if n == -1: todo.append(key)
        elif n > 0: nodes[key] = n

by = {}
for k, n in nodes.items(): d = int(k.split('-')[0]); by.setdefault(d, [0, 0]); by[d][0] += 1; by[d][1] += n
for d in sorted(by): print(f'depth {d:2d}: {by[d][0]:5d} nodes {by[d][1]:11,d} pts')
print(f'total {len(nodes)} nodes, {sum(nodes.values()):,} pts')
json.dump(nodes, open(os.path.join(EDIR, 'selected_nodes_box.json' if a.box else 'selected_nodes.json'), 'w'))
if a.dry: sys.exit()

done = 0; t0 = time.time()
with ThreadPoolExecutor(a.workers) as ex:
    fs = [ex.submit(get, f'{EPT}/ept-data/{k}.laz', os.path.join(LDIR, f'{k}.laz')) for k in nodes]
    for f in as_completed(fs):
        f.result(); done += 1
        if done % 100 == 0 or done == len(fs): print(f'{done}/{len(fs)} nodes  {time.time() - t0:.0f}s', flush=True)
mb = sum(os.path.getsize(os.path.join(LDIR, f)) for f in os.listdir(LDIR) if f.endswith('.laz')) / 1e6
print(f'done: {mb:.0f} MB in {LDIR}')
