#!/usr/bin/env python3
"""
Compact web pack for the Stanford map.   python3 tools/pack_data.py [--fast]

Re-run whenever any source below changes (research styles, LiDAR, roofs, OSM). loader.js decodes the pack back
into exactly the in-memory structures stanford.js used to build from the raw files (verified by --check).

Reads  data/stanford.json, data/lidar/{dtm,dtm_outer}.{json,bin}, data/lidar/buildings.json, data/lidar/trees.json,
       data/stanford-roofs.{json,bin}, data/styles/{core,north_west,south_east}[-archetypes].json
Writes data/pack/world.json.gz    OSM vectors + LiDAR building stats + roof index + styles (prose stripped)
       data/pack/dtm.tpk.gz       2 m ground grid   } heights in integer cm, LOCO-I/MED predicted, residuals as
       data/pack/dtm_outer.tpk.gz 10 m ground grid  } int8 with int32 escapes (max error 5 mm)
       data/pack/trees.tpk.gz     LiDAR trees: int16 x/z (exact), delta height and crown in decimetres (exact)
       data/pack/roofs.tpk.gz     roof triangles: per-building indexed vertices in cm, per-building normal
                                   tables (16-bit octahedral; stored, not recomputed: sliver triangles carry
                                   their roof plane's normal, which a cross product can't recover)
       data/pack/manifest.json    file list with byte sizes (the loading bar's denominator)

Every file is gzip (zopfli unless --fast) and decoded in the browser with DecompressionStream, so the transfer is
the compressed size on any static host, with no server configuration.

.tpk container: 'TPK1' | u32 header length | JSON header {meta, arrays:[{name,type,n,off,shuffle}]} | 8-aligned
arrays. shuffle = the array's bytes are stored as byte planes (all low bytes, then the next...), which gzip likes.
"""
import gzip, io, json, os, sys, time, zlib
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'data')
OUT = os.path.join(DATA, 'pack')
FAST = '--fast' in sys.argv

def J(p):
    with open(os.path.join(DATA, p)) as f: return json.load(f)

def gz(raw):
    if FAST: return gzip.compress(raw, 9, mtime=0)
    import zopfli.gzip
    return zopfli.gzip.compress(raw, numiterations=15)

TYPES = {'i8': np.int8, 'u8': np.uint8, 'i16': np.int16, 'u16': np.uint16, 'i32': np.int32, 'u32': np.uint32, 'f32': np.float32}

def tpk(meta, arrays):
    """arrays: list of (name, ndarray, type, shuffle)"""
    head, blobs, off = [], [], 0
    for name, a, t, sh in arrays:
        a = np.ascontiguousarray(np.asarray(a).astype(TYPES[t]).astype(np.dtype(TYPES[t]).newbyteorder('<')))
        b = a.tobytes()
        if sh and a.itemsize > 1: b = np.frombuffer(b, np.uint8).reshape(-1, a.itemsize).T.tobytes()
        head.append({'name': name, 'type': t, 'n': int(a.size), 'off': off, 'shuffle': bool(sh and a.itemsize > 1)})
        pad = (-len(b)) % 8; blobs.append(b + b'\0' * pad); off += len(b) + pad
    h = json.dumps({'meta': meta, 'arrays': head}, separators=(',', ':')).encode()
    h += b' ' * ((-(8 + len(h))) % 8)
    return b'TPK1' + np.uint32(len(h)).tobytes() + h + b''.join(blobs)

# ------------------------------------------------------------------ ground grids
def med_residual(Q):
    a = np.zeros_like(Q); a[:, 1:] = Q[:, :-1]          # left
    b = np.zeros_like(Q); b[1:] = Q[:-1]                # up
    c = np.zeros_like(Q); c[1:, 1:] = Q[:-1, :-1]       # up-left
    pred = np.where(c >= np.maximum(a, b), np.minimum(a, b), np.where(c <= np.minimum(a, b), np.maximum(a, b), a + b - c))
    pred[0, 1:] = Q[0, :-1]; pred[1:, 0] = Q[:-1, 0]; pred[0, 0] = 0
    return Q - pred

def pack_grid(name):
    meta = J(f'lidar/{name}.json')
    F = np.fromfile(os.path.join(DATA, 'lidar', f'{name}.bin'), '<f4')
    assert F.size == meta['nx'] * meta['nz'] and np.isfinite(F).all()
    Q = np.round(F.astype(np.float64) * 100).astype(np.int64).reshape(meta['nz'], meta['nx'])
    R = med_residual(Q).ravel()
    small = np.abs(R) <= 127
    r = np.where(small, R, -128); esc = R[~small]
    assert np.abs(esc).max(initial=0) < 2**31
    err = np.abs(Q.ravel() / 100 - F).max()
    return tpk({**meta, 'enc': 'cm-med-i8', 'q': 0.01, 'max_err_m': round(float(err), 5)},
               [('r', r, 'i8', False), ('esc', esc, 'i32', True)])

# ------------------------------------------------------------------ trees
def pack_trees():
    T = J('lidar/trees.json'); A = np.array(T, np.float64)
    x, z = np.round(A[:, 0] - 0.5).astype(np.int64), np.round(A[:, 1] - 0.5).astype(np.int64)
    h, c = np.round(A[:, 2] * 10).astype(np.int64), np.round(A[:, 3] * 10).astype(np.int64)
    assert np.all(x + 0.5 == A[:, 0]) and np.all(z + 0.5 == A[:, 1]), 'tree x/z are no longer on the half-metre grid'
    assert np.all(h / 10 == A[:, 2]) and np.all(c / 10 == A[:, 3]), 'tree h/crown are no longer whole decimetres'
    assert max(np.abs(x).max(), np.abs(z).max(), h.max(), c.max()) < 32767
    dh = np.diff(h, prepend=0)                           # trees are sorted tallest first: deltas are ~0
    return tpk({'n': len(T), 'enc': 'x,z = int + 0.5 m; h, crown in dm'},
               [('x', x, 'i16', True), ('z', z, 'i16', True), ('dh', dh, 'i16', True), ('c', c, 'u8' if c.max() < 256 else 'u16', True)])

# ------------------------------------------------------------------ roofs
def octa(n):
    n = n / np.abs(n).sum(1, keepdims=True)
    x, y = n[:, 0], n[:, 2]
    neg = n[:, 1] < 0
    ox = np.where(neg, (1 - np.abs(y)) * np.where(x >= 0, 1, -1), x)
    oy = np.where(neg, (1 - np.abs(x)) * np.where(y >= 0, 1, -1), y)
    return np.round((np.stack([ox, oy], 1) * 0.5 + 0.5) * 65535).astype(np.int64)

def pack_roofs():
    idx = J('stanford-roofs.json')
    f = np.fromfile(os.path.join(DATA, 'stanford-roofs.bin'), '<f4').reshape(-1, 6)
    nv = len(f); assert nv % 3 == 0
    cuts = {0, nv}
    for k, v in idx.items():
        if k != 'meta': cuts |= {v[0], v[0] + v[1]}
    for v in idx.get('meta', {}).get('by_index', []) or []:
        if v: cuts |= {v[0], v[0] + v[1]}
    cuts = sorted(cuts); assert all(c % 3 == 0 for c in cuts)
    P = np.round(f[:, :3].astype(np.float64) * 100).astype(np.int64)
    N = f[0::3, 3:].astype(np.float64)
    assert np.abs(f[:, 3:].reshape(-1, 3, 3) - f[0::3, 3:][:, None]).max() == 0, 'roof normals vary within a triangle'
    NO = octa(N)
    blk_nv, blk_nu, blk_nn, VD, IDX, NT, NI = [], [], [], [], [], [], []
    for a, b in zip(cuts[:-1], cuts[1:]):
        Pr = P[a:b]
        u, first, inv = np.unique(Pr, axis=0, return_index=True, return_inverse=True)
        order = np.argsort(first); rank = np.empty_like(order); rank[order] = np.arange(len(order))
        V = u[order]; I = rank[inv.ravel()]
        d = V.copy(); d[1:] -= V[:-1]; VD.append(d)
        hw, m = [], 0                                   # index stream: 0 = next new vertex, k = back-reference
        for i in I:
            if i == m: hw.append(0); m += 1
            else: hw.append(m - i)
        IDX.append(hw)
        no = NO[a // 3:b // 3]
        un, nfirst, ninv = np.unique(no, axis=0, return_index=True, return_inverse=True)
        norder = np.argsort(nfirst); nrank = np.empty_like(norder); nrank[norder] = np.arange(len(norder))
        NT.append(un[norder]); NI.append(nrank[ninv.ravel()])
        blk_nv.append(b - a); blk_nu.append(len(V)); blk_nn.append(len(un))
    VD = np.concatenate(VD); IDX = np.concatenate([np.array(x, np.int64) for x in IDX])
    NT = np.concatenate(NT); NI = np.concatenate(NI)
    assert VD[:, [0, 2]].__abs__().max() < 2**31 and IDX.max() < 65536 and NI.max() < 256
    # verify by decoding
    dec = decode_roofs_py(blk_nv, blk_nu, blk_nn, VD, IDX, NT, NI)
    perr = np.abs(dec[:, :3] - f[:, :3]).max(); nerr = np.abs(dec[:, 3:] - f[:, 3:]).max()
    assert perr < 0.0051 and nerr < 1e-3, (perr, nerr)
    return tpk({'nv': nv, 'enc': 'blocks of indexed cm vertices + octa16 normal tables', 'max_pos_err_m': round(float(perr), 5), 'max_n_err': float(nerr)},
               [('bnv', blk_nv, 'u32', True), ('bnu', blk_nu, 'u16', True), ('bnn', blk_nn, 'u8', False),
                ('vx', VD[:, 0], 'i32', True), ('vy', VD[:, 1], 'i32', True), ('vz', VD[:, 2], 'i32', True),
                ('ix', IDX, 'u16', True), ('nt', NT.ravel(), 'u16', True), ('ni', NI, 'u8', False)])

def unocta(o):
    x = o[:, 0] / 65535 * 2 - 1; z = o[:, 1] / 65535 * 2 - 1; y = 1 - np.abs(x) - np.abs(z)
    t = np.maximum(-y, 0); x = x + np.where(x >= 0, -t, t); z = z + np.where(z >= 0, -t, t)
    n = np.stack([x, y, z], 1); return n / np.linalg.norm(n, axis=1, keepdims=True)

def decode_roofs_py(bnv, bnu, bnn, VD, IDX, NT, NI):
    out = np.zeros((sum(bnv), 6)); vo = io_ = no = ni = o = 0
    for nv, nu, nn in zip(bnv, bnu, bnn):
        V = np.cumsum(VD[vo:vo + nu], 0) / 100; vo += nu
        m, I = 0, []
        for h in IDX[io_:io_ + nv]:
            if h == 0: I.append(m); m += 1
            else: I.append(m - h)
        io_ += nv
        T = unocta(NT[no:no + nn]); no += nn
        n = T[NI[ni:ni + nv // 3]]; ni += nv // 3
        out[o:o + nv, :3] = V[I]; out[o:o + nv, 3:] = np.repeat(n, 3, 0); o += nv
    return out

# ------------------------------------------------------------------ styles (same merge as stanford.js, prose stripped)
DROP = {'accents', 'landmark_notes', 'sources', 'confidence', 'lidar', 'height_confidence', 'architect', 'year', 'match',
        'match_text', 'description', 'members', 'variants', 'count', 'priority', 'how_to_use', 'name_source',
        'height_m_lidar_median', 'elevation_m', 'notes', 'note', 'variant_rule', 'match_notes'}

def styles():
    S = {}
    for z in ['core', 'north_west', 'south_east']:
        p = os.path.join(DATA, 'styles', f'{z}.json')
        L = json.load(open(p)) if os.path.exists(p) else []
        for e in L if isinstance(L, list) else []:
            for i in (e['ids'] if e.get('ids') is not None else [e.get('id')]):
                if i: S[i] = e
    for z in ['core', 'north_west', 'south_east']:
        p = os.path.join(DATA, 'styles', f'{z}-archetypes.json')
        doc = json.load(open(p)) if os.path.exists(p) else None
        A = (doc.get('archetypes') if isinstance(doc, dict) else None)
        if A is None: A = doc if isinstance(doc, list) else []
        for a in A:
            for i, m in (a.get('members') or {}).items():
                if i in S: continue
                mv = m.get('variant') if isinstance(m, dict) else None
                v = next((v for v in a.get('variants') or [] if v.get('key') == mv), None)
                S[i] = {**a, **v['style']} if v else a
    objs, slot, ids = [], {}, []
    for i, e in S.items():                              # identical entries (archetype variants) are stored once
        o = {k: v for k, v in e.items() if k not in DROP}; key = json.dumps(o, sort_keys=True)
        if key not in slot: slot[key] = len(objs); objs.append(o)
        ids.append([i, slot[key]])
    return {'list': objs, 'ids': ids}

SOURCES = ['stanford.json', 'lidar/dtm.json', 'lidar/dtm.bin', 'lidar/dtm_outer.json', 'lidar/dtm_outer.bin', 'lidar/buildings.json',
           'lidar/trees.json', 'stanford-roofs.json', 'stanford-roofs.bin'] + \
          [f'styles/{z}{s}.json' for z in ['core', 'north_west', 'south_east'] for s in ['', '-archetypes']]

def main():
    os.makedirs(OUT, exist_ok=True)
    t0 = time.time(); files = {}
    world = {'v': 1, 'data': J('stanford.json'), 'lidar': J('lidar/buildings.json'), 'roofIdx': J('stanford-roofs.json'), 'styles': styles()}
    files['world.json.gz'] = json.dumps(world, separators=(',', ':')).encode()
    files['dtm.tpk.gz'] = pack_grid('dtm')
    files['dtm_outer.tpk.gz'] = pack_grid('dtm_outer')
    files['trees.tpk.gz'] = pack_trees()
    files['roofs.tpk.gz'] = pack_roofs()
    man = {'v': 1, 'generated': time.strftime('%Y-%m-%d %H:%M:%S'), 'files': {}, 'sources': {}}
    for src in SOURCES:  # loader.js (on localhost) falls back to the raw files when one of these is newer than the pack
        p = os.path.join(DATA, src)
        if os.path.exists(p): man['sources'][src] = int(os.path.getmtime(p))
    for name, raw in files.items():
        z = gz(raw)
        with open(os.path.join(OUT, name), 'wb') as f: f.write(z)
        man['files'][name] = {'bytes': len(z), 'raw': len(raw)}
        print(f'{name:20s} raw {len(raw)/1e3:9.1f} kB  gz {len(z)/1e3:8.1f} kB')
    boot = os.path.join(OUT, 'boot.tpk.gz')  # tools/bake_boot.mjs: kept (it carries its own hash of what it was baked from)
    if os.path.exists(boot): man['files']['boot.tpk.gz'] = {'bytes': os.path.getsize(boot), 'raw': len(gzip.decompress(open(boot, 'rb').read()))}
    with open(os.path.join(OUT, 'manifest.json'), 'w') as f: json.dump(man, f, indent=1)
    print(f'total gz {sum(v["bytes"] for v in man["files"].values())/1e3:.1f} kB in {time.time()-t0:.1f}s')

if __name__ == '__main__':
    main()
