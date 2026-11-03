#!/usr/bin/env python3
"""
Deployable build of the Stanford simulator, no npm:   python3 tools/pack.py [--out dist] [--no-repack]

1. re-packs the Stanford data if any source is newer than data/pack (tools/pack_data.py)
2. copies the site: *.html, *.js, *.css at the top level, vendor/ (pinned three.js), data/pack/
   and nothing else: no raw/debug data (data/lidar, data/lidar/raw, .snaps, stanford-osm.json, raw DEM, roof
   previews, research docs), no tools/, no agent notes
3. writes .gz (zopfli if installed, else zlib 9) and .br (if the brotli module is installed) siblings for text files,
   for hosts that serve precompressed files. data/pack/*.gz are already gzip and are inflated by loader.js.
4. prints the transfer budget
"""
import glob, gzip, json, os, shutil, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, sys.argv[sys.argv.index('--out') + 1]) if '--out' in sys.argv else os.path.join(ROOT, 'dist')
TEXT = ('.html', '.js', '.css', '.json', '.svg', '.txt')

def gz(b):
    try:
        import zopfli.gzip
        return zopfli.gzip.compress(b, numiterations=15)
    except ImportError:
        return gzip.compress(b, 9, mtime=0)

def br(b):
    try:
        import brotli
        return brotli.compress(b, quality=11)
    except ImportError:
        return None

def stale():
    man = os.path.join(ROOT, 'data', 'pack', 'manifest.json')
    if not os.path.exists(man): return True
    m = json.load(open(man))
    return any(os.path.exists(os.path.join(ROOT, 'data', s)) and os.path.getmtime(os.path.join(ROOT, 'data', s)) > t + 1 for s, t in m.get('sources', {}).items())

def main():
    if '--no-repack' not in sys.argv and stale():
        print('data/pack is stale: re-packing'); subprocess.run([sys.executable, os.path.join(ROOT, 'tools', 'pack_data.py')], check=True)
    if os.path.exists(OUT): shutil.rmtree(OUT)
    files = [f for f in os.listdir(ROOT) if f.endswith(('.html', '.js', '.css')) and os.path.isfile(os.path.join(ROOT, f))]
    files += [os.path.relpath(p, ROOT) for d in ('vendor', 'data/pack') for p in glob.glob(os.path.join(ROOT, d, '**', '*'), recursive=True) if os.path.isfile(p)]
    # The Google 3D Tiles reference layer is a local tuning aid only: the shared site never ships it (no key, no
    # requests to Google, nothing billed), and stanford.js only imports it on localhost.
    LOCAL_ONLY = ('tiles3d.js', 'vendor/3d-tiles-renderer/', 'vendor/three/addons/libs/draco/', 'vendor/three/addons/loaders/')
    files = [f for f in files if not f.replace(os.sep, '/').startswith(LOCAL_ONLY)]
    rows = []
    for f in sorted(files):
        src, dst = os.path.join(ROOT, f), os.path.join(OUT, f)
        os.makedirs(os.path.dirname(dst), exist_ok=True); shutil.copy2(src, dst)
        raw = open(src, 'rb').read(); z = b = None
        if f.endswith(TEXT):
            z = gz(raw); open(dst + '.gz', 'wb').write(z)
            b = br(raw)
            if b: open(dst + '.br', 'wb').write(b)
        rows.append((f, len(raw), len(z) if z else len(raw), len(b) if b else (len(z) if z else len(raw))))
    stanford = [r for r in rows if r[0] in ('stanford.html', 'stanford.js', 'kit.js', 'nature.js', 'trees.js', 'foliage-presets.js', 'fountains.js', 'fountain-presets.js', 'loader.js', 'sky.js', 'clouds.js', 'player.js', 'minimap.js',
                                           'landmarks-quad.js', 'landmarks-campus.js', 'hud.css', 'fun.js', 'fonts.css') or r[0].startswith(('vendor/', 'data/pack/'))]
    tot = lambda rs, i: sum(r[i] for r in rs) / 1e6
    print(f'{len(rows)} files -> {os.path.relpath(OUT, ROOT)}/')
    print(f'stanford page: raw {tot(stanford, 1):.2f} MB, gzip {tot(stanford, 2):.2f} MB, brotli {tot(stanford, 3):.2f} MB (data/pack is gzip in both)')
    print(f'  of which three.js {tot([r for r in stanford if r[0].startswith("vendor/")], 2):.2f} MB gz, data {tot([r for r in stanford if r[0].startswith("data/")], 2):.2f} MB')

if __name__ == '__main__':
    main()
