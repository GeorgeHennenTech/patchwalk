"""Where the Studio and the synth are used outside their own tracks.

Run:  python3 -I appuse.py
For every track: lessons done in the Studio (does: daw) and on the synth
(does: synth), and how many of them never require a Studio (DAW track) or
synth (SYNTH track) lesson first, directly or through other lessons.
"""
import collections
import functools
import glob
import json
import re
import sys

sys.setrecursionlimit(20000)
L, U = {}, {}
for f in sorted(glob.glob("tracks/*.json")):
    for u in json.load(open(f))["units"]:
        U[u["id"]] = [l["id"] for l in u["lessons"]]
        for l in u["lessons"]:
            L[l["id"]] = l
track = lambda i: i.split(".")[0]


@functools.lru_cache(None)
def before(i):
    s = set()
    for r in L[i]["requires"]:
        for x in U.get(r, [r] if r in L else []):
            if x not in s:
                s.add(x)
                s |= before(x)
    return frozenset(s)


rows = collections.defaultdict(lambda: [0, 0, 0, 0])
how = collections.Counter()
PIECES = {"C-EQ", "C-MIXER", "C-GRID", "C-ROLL", "C-COMP", "C-ARRANGE", "C-MASTER"}
for i, l in L.items():
    t, pieces = track(i), set(re.findall(r"C-[A-Z]+", l["interaction"]))
    if l["does"] == "daw" and t != "DAW":
        rows[t][0] += 1
        rows[t][1] += not any(track(x) == "DAW" for x in before(i))
        how["whole Studio" if "C-STUDIO" in pieces else "one piece of it" if pieces & PIECES else "neither named"] += 1
    if l["does"] == "synth" and t not in ("SYNTH", "SERUM"):
        rows[t][2] += 1
        rows[t][3] += not any(track(x) == "SYNTH" for x in before(i))
print(f"{'track':9}{'Studio':>7}{'no Studio lesson first':>24}{'synth':>7}{'no synth lesson first':>23}")
for t, v in sorted(rows.items()):
    print(f"{t:9}{v[0]:>7}{v[1]:>24}{v[2]:>7}{v[3]:>23}")
print(f"{'total':9}" + "".join(f"{sum(v[k] for v in rows.values()):>{w}}" for k, w in enumerate((7, 24, 7, 23))))
print("Studio lessons outside DAW, by what the plan opens:", dict(how))
