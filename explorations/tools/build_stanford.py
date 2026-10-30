# Bakes OpenStreetMap + elevation data into the compact 1:1 world file the Stanford scene loads.
#   python3 tools/build_stanford.py   (reads data/stanford-osm.json + data/stanford-dem.json, and data/osm-paved.json
#   for parking lots when present)
# Output: data/stanford.json (vector features, meters) and data/stanford-height.bin (Uint16 cm grid).
import json, math, os, struct
import numpy as np
from scipy.interpolate import RectBivariateSpline
from scipy.ndimage import gaussian_filter

LAT0, LON0 = 37.42740, -122.17020  # Main Quad courtyard = world origin
KX = 111320 * math.cos(math.radians(LAT0)); KZ = 110574
proj = lambda lat, lon: ((lon - LON0) * KX, -(lat - LAT0) * KZ)  # +x east, -z north

osm = json.load(open('data/stanford-osm.json'))['elements']
nodes = {e['id']: proj(e['lat'], e['lon']) for e in osm if e['type'] == 'node' and 'lat' in e}
ways = {e['id']: e for e in osm if e['type'] == 'way'}

def rdp(pts, eps):
    if len(pts) < 3: return pts
    a, b = np.array(pts[0]), np.array(pts[-1]); ab = b - a; L = np.hypot(*ab)
    d = [abs(ab[0] * (p[1] - a[1]) - ab[1] * (p[0] - a[0])) / L if L > 1e-9 else np.hypot(*(np.array(p) - a)) for p in pts[1:-1]]
    i = int(np.argmax(d)) + 1
    if d[i - 1] > eps: return rdp(pts[:i + 1], eps)[:-1] + rdp(pts[i:], eps)
    return [pts[0], pts[-1]]

def ring(ids, eps=0.6):
    pts = [nodes[i] for i in ids if i in nodes]
    if len(pts) < 4: return None
    if pts[0] == pts[-1]: pts = pts[:-1]
    # simplify as a closed loop: split at the point farthest from the first
    far = max(range(len(pts)), key=lambda k: math.dist(pts[0], pts[k]))
    s = rdp(pts[:far + 1], eps)[:-1] + rdp(pts[far:] + [pts[0]], eps)[:-1]
    return s if len(s) >= 3 else None

def area(r): return 0.5 * abs(sum(r[i][0] * r[i - 1][1] - r[i - 1][0] * r[i][1] for i in range(len(r))))

def join(wids):  # stitch multipolygon member ways into closed rings
    segs = [list(ways[w]['nodes']) for w in wids if w in ways]; out = []
    while segs:
        cur = segs.pop(0)
        while cur[0] != cur[-1]:
            for k, s in enumerate(segs):
                if s[0] == cur[-1]: cur += s[1:]
                elif s[-1] == cur[-1]: cur += s[::-1][1:]
                elif s[-1] == cur[0]: cur = s + cur[1:]
                elif s[0] == cur[0]: cur = s[::-1] + cur[1:]
                else: continue
                segs.pop(k); break
            else: break
        if cur[0] == cur[-1]: out.append(cur)
    return out

def polys(e):  # -> list of [outer, *holes] in node-id form
    if e['type'] == 'way': return [[e['nodes']]] if e['nodes'][0] == e['nodes'][-1] else []
    outer = join([m['ref'] for m in e['members'] if m['type'] == 'way' and m.get('role') != 'inner'])
    inner = join([m['ref'] for m in e['members'] if m['type'] == 'way' and m.get('role') == 'inner'])
    return [[o] + inner for o in outer[:1]] + [[o] for o in outer[1:]]

q = lambda v: round(v * 10)  # decimeters keep the file small
flat = lambda r: [c for p in r for c in (q(p[0]), q(p[1]))]

HOUSE = {'house', 'detached', 'residential', 'semidetached_house', 'terrace', 'bungalow'}
CONCRETE = {'garage', 'garages', 'parking', 'carport', 'service', 'industrial', 'warehouse', 'shed', 'hut', 'storage_tank'}
def kind_height(t, a):
    b = t.get('building', 'yes'); amen = t.get('amenity', '')
    kind = 1 if b in HOUSE else 2 if b == 'hospital' or amen == 'hospital' else 3 if b in CONCRETE else 0
    h = None
    try: h = float(t['height'].split()[0]) if 'height' in t else None
    except ValueError: pass
    if not h:
        lv = t.get('building:levels')
        try: h = float(lv) * 3.8 + 1.5 if lv else None
        except ValueError: h = None
    if not h:
        if kind == 1: h = 7.0
        elif b in ('shed', 'hut', 'carport', 'roof', 'kiosk'): h = 3.5
        elif kind == 3: h = 9.0
        else: h = min(9 + math.sqrt(a) / 6, 19)
    return kind, h

buildings = []
for e in osm:
    t = e.get('tags', {})
    if 'building' not in t or e['type'] == 'node' or t['building'] in ('roof', 'construction'): continue
    for p in polys(e):
        rs = [ring(r) for r in p]
        if not rs[0]: continue
        rs = [rs[0]] + [r for r in rs[1:] if r and area(r) > 20]
        a = area(rs[0])
        if a < 12: continue
        kind, h = kind_height(t, a)
        name = t.get('name', '')
        if name == 'Main Quad': kind, h = 4, 12.5
        if name == 'Hoover Tower': kind = 5
        buildings.append({'id': f"{e['type'][0]}{e['id']}", 'k': kind, 'h': round(h, 1), 'n': name, 'r': [flat(r) for r in rs]})

WIDTH = {'primary': 14, 'primary_link': 8, 'secondary': 10, 'tertiary': 8, 'residential': 7, 'unclassified': 6, 'living_street': 5,
         'service': 4.5, 'pedestrian': 6, 'footway': 2.4, 'cycleway': 3, 'path': 1.8, 'steps': 2.5, 'track': 3, 'bridleway': 2}
CAR = {'primary', 'primary_link', 'secondary', 'tertiary', 'residential', 'unclassified', 'living_street', 'service'}
roads, paved = [], []
for w in ways.values():
    t = w.get('tags', {}); hw = t.get('highway')
    if hw not in WIDTH or t.get('indoor') == 'yes' or t.get('tunnel'): continue
    if t.get('area') == 'yes':
        r = ring(w['nodes']); r and paved.append(flat(r)); continue
    pts = rdp([nodes[i] for i in w['nodes'] if i in nodes], 0.4)
    # surface class: 0 concrete walk, 1 asphalt road, 2 decomposed-granite path, 3 asphalt mall, 4 steps
    mall = 'Mall' in t.get('name', '') or hw == 'pedestrian'
    cls = 3 if mall else 1 if hw in CAR else 2 if hw in ('path', 'track', 'bridleway') or t.get('surface') in ('fine_gravel', 'gravel', 'dirt', 'ground', 'compacted') else 4 if hw == 'steps' else 0
    if len(pts) >= 2: roads.append([WIDTH[hw], cls] + flat(pts))

areas = {'grass': [], 'wood': [], 'water': [], 'pitch': [], 'stadium': [], 'garden': []}
for e in osm:
    t = e.get('tags', {})
    if e['type'] == 'node' or 'building' in t and t.get('leisure') != 'stadium': continue
    cls = ('water' if t.get('natural') == 'water' else
           'wood' if t.get('natural') in ('wood', 'scrub') or t.get('landuse') == 'forest' else
           'grass' if t.get('landuse') in ('grass', 'meadow') or t.get('leisure') == 'park' or t.get('natural') == 'grassland' else
           'garden' if t.get('leisure') == 'garden' else
           'pitch' if t.get('leisure') in ('pitch', 'track') else
           'stadium' if t.get('leisure') == 'stadium' else None)
    if not cls: continue
    for p in polys(e):
        rs = [ring(r, 1.0) for r in p]
        if rs[0]: areas[cls].append({'n': t.get('name', ''), 'r': [flat(r) for r in rs if r]})

# Palm Drive: twin rows of Canary Island palms both sides of the avenue, every ~14 m.
palms = []
for w in ways.values():
    t = w.get('tags', {})
    if t.get('name') != 'Palm Drive' or t.get('highway') not in ('secondary', 'tertiary', 'unclassified'): continue
    pts = [nodes[i] for i in w['nodes'] if i in nodes]
    carry = 0.0
    for (ax, az), (bx, bz) in zip(pts, pts[1:]):
        L = math.hypot(bx - ax, bz - az)
        if L < 1e-6: continue
        nx_, nz_ = -(bz - az) / L, (bx - ax) / L; s_ = carry
        while s_ < L:
            px, pz = ax + (bx - ax) * s_ / L, az + (bz - az) * s_ / L
            for off in (-9.5, 9.5): palms += [q(px + nx_ * off), q(pz + nz_ * off)]  # rows ~18-19 m apart
            s_ += 12.3  # measured spacing along each row
        carry = s_ - L

trees = [c for e in osm if e['type'] == 'node' and e.get('tags', {}).get('natural') == 'tree' for c in (q(nodes[e['id']][0]), q(nodes[e['id']][1]))]

# Parking lots: surface car parks from a separate Overpass dump (data/osm-paved.json: amenity=parking ways and
# relations, which the main extract leaves out), so they paint as asphalt instead of lawn. Underground and
# multi-storey parking are buildings or out of sight.
lots = []
if os.path.exists('data/osm-paved.json'):
    pv = json.load(open('data/osm-paved.json'))['elements']
    nodes.update({e['id']: proj(e['lat'], e['lon']) for e in pv if e['type'] == 'node' and 'lat' in e})
    ways.update({e['id']: e for e in pv if e['type'] == 'way'})
    for e in pv:
        t = e.get('tags', {})
        if e['type'] == 'node' or t.get('amenity') != 'parking' or t.get('parking') in ('underground', 'multi-storey', 'rooftop'): continue
        for p in polys(e):
            r = ring(p[0], 0.4)
            if r and area(r) > 20: lots.append(flat(r))

# Elevation: smooth the ~60 m DEM, resample to a 10 m grid in world meters.
dem = json.load(open('data/stanford-dem.json'))
E = np.array(dem['elev'], float).reshape(dem['ny'], dem['nx'])
lats = np.linspace(*dem['lat'], dem['ny']); lons = np.linspace(*dem['lon'], dem['nx'])
spl = RectBivariateSpline(lats, lons, gaussian_filter(E, 0.7), kx=3, ky=3)
x0, z1 = proj(dem['lat'][0], dem['lon'][0]); x1, z0 = proj(dem['lat'][1], dem['lon'][1])
D = 10.0; nx = int((x1 - x0) / D); nz = int((z1 - z0) / D)
X = x0 + np.arange(nx) * D; Z = z0 + np.arange(nz) * D
LAT = LAT0 - Z / KZ; LON = LON0 + X / KX
H = spl(LAT[::-1], LON)[::-1]  # rows follow +z (south)
H0 = float(spl(LAT0, LON0)[0, 0]); H -= H0  # origin ground = 0
lo = float(H.min()) - 1
with open('data/stanford-height.bin', 'wb') as f: f.write(((H - lo) * 100).round().astype('<u2').tobytes())

json.dump({'origin': [LAT0, LON0], 'ground': round(H0, 2),
           'height': {'x0': round(x0, 2), 'z0': round(z0, 2), 'd': D, 'nx': nx, 'nz': nz, 'lo': round(lo, 2)},
           'buildings': buildings, 'roads': roads, 'paved': paved, 'lots': lots, 'areas': areas, 'trees': trees, 'palms': palms},
          open('data/stanford.json', 'w'), separators=(',', ':'))
print(f'{len(buildings)} buildings, {len(roads)} roads, {len(paved)} plazas, {len(lots)} parking lots, {len(trees)//2} trees, {len(palms)//2} palms, '
      + ', '.join(f'{k} {len(v)}' for k, v in areas.items()), f'| grid {nx}x{nz} heights {H.min():.1f}..{H.max():.1f} m')
