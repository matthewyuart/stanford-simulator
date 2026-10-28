#!/usr/bin/env python3
"""Apply optimisation patches (exact string replacements, each must match once):  python3 tools/patches/apply.py 1 2 3
Each patch file is [{file, from, to}]. Measure first with:  node tools/cdp_profile.mjs --patch tools/patches/<n>-*.json"""
import glob, json, os, sys
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
for n in sys.argv[1:]:
    for p in glob.glob(os.path.join(os.path.dirname(os.path.abspath(__file__)), f'{n}-*.json')):
        for e in json.load(open(p)):
            f = os.path.join(ROOT, e['file']); s = open(f).read(); c = s.count(e['from'])
            if c != 1: print(f'SKIP {os.path.basename(p)}: {c} matches in {e["file"]} (file changed?)'); continue
            open(f, 'w').write(s.replace(e['from'], e['to'])); print(f'applied {os.path.basename(p)} -> {e["file"]}')
