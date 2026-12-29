"""Check the syllabus and build the readable views.

Run:  python3 -I build.py
Reads tracks/*.json, checks ids and prerequisites, writes:
  SYLLABUS.md            every track, unit and lesson in one readable file
  Patchwalk Syllabus.html a browsable page (search, prerequisites as links, "unlocks")
  CHECK.txt              problems found (missing prerequisites, loops, duplicates)
To add literature later: add or change lessons in a track file, then run this again.
"""
import glob, html, json, os, re, sys
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
ORDER = ["ACOU", "HEAR", "MIND", "EAR", "PIANO", "THEORY", "RHYTHM", "SYNTH", "SERUM", "METHODS", "MODEL", "GRAIN", "DESIGN",
         "PROC", "DSP", "M4L", "DAW", "SAMPLE", "FX", "RIFT", "ARRANGE", "MIX", "VOCAL", "MASTER", "ROOM", "GENRE", "DECON", "STUDIO", "HISTORY", "BUSINESS"]
# nav headings: the first track of each group starts a heading
GROUPS = {"ACOU": "Sound and ears", "PIANO": "Notes, chords and rhythm", "SYNTH": "Making sounds",
          "DAW": "Making tracks", "ROOM": "Rooms and systems",
          "GENRE": "Genres: history, sounds and writing", "BUSINESS": "Releasing"}
LATER = [("PROJECT", "Putting it together", "Milestone projects that pull tracks together.")]

tracks = []
for path in glob.glob(os.path.join(HERE, "tracks", "*.json")):
    with open(path) as f:
        tracks.append(json.load(f))
tracks.sort(key=lambda t: ORDER.index(t["track"]) if t["track"] in ORDER else 99)

problems, lessons, units = [], {}, {}
for t in tracks:
    for u in t["units"]:
        if u["id"] in units:
            problems.append(f"duplicate unit {u['id']}")
        if not u["id"].startswith(t["track"] + "."):
            problems.append(f"unit {u['id']} is in track {t['track']}")
        units[u["id"]] = [l["id"] for l in u["lessons"]]
        for l in u["lessons"]:
            if l["id"] in lessons:
                problems.append(f"duplicate lesson {l['id']}")
            if not l["id"].startswith(u["id"] + "."):
                problems.append(f"lesson {l['id']} is in unit {u['id']}")
            lessons[l["id"]] = (t, u, l)

def expand(req):
    if req in lessons:
        return [req]
    if req in units:
        return units[req]
    return None

deps = {}
for lid, (t, u, l) in lessons.items():
    out = []
    for r in l.get("requires", []):
        e = expand(r)
        if e is None:
            problems.append(f"{lid} requires {r}, which does not exist")
        else:
            out += [x for x in e if x != lid]
    deps[lid] = out

# loops
WHITE, GREY, BLACK = 0, 1, 2
state = defaultdict(int)
sys.setrecursionlimit(100000)
def visit(n, stack):
    state[n] = GREY
    for d in deps.get(n, []):
        if state[d] == GREY:
            problems.append("loop: " + " -> ".join(stack[stack.index(d):] + [d]) if d in stack else f"loop at {d}")
        elif state[d] == WHITE:
            visit(d, stack + [d])
    state[n] = BLACK
for n in deps:
    if state[n] == WHITE:
        visit(n, [n])

unlocks = defaultdict(list)
for lid, ds in deps.items():
    for d in set(ds):
        unlocks[d].append(lid)
starts = [lid for lid in lessons if not lessons[lid][2].get("requires")]

# times
def hm(m):
    h, r = divmod(int(m), 60)
    return f"{h} h {r} min" if h and r else (f"{h} h" if h else f"{r} min")
for lid, (_, _, l) in lessons.items():
    if not isinstance(l.get("minutes"), int):
        problems.append(f"no time estimate: {lid} (run estimate.py)")
umin = {u["id"]: sum(l.get("minutes", 0) for l in u["lessons"]) for t in tracks for u in t["units"]}
tmin = {t["track"]: sum(umin[u["id"]] for u in t["units"]) for t in tracks}
allmin = sum(tmin.values())

# counts
total = len(lessons)
status = defaultdict(int)
for _, _, l in lessons.values():
    status[l.get("status", "?")] += 1

# ---------- markdown ----------
md = ["# Patchwalk syllabus", "",
      f"{total} lessons in {len(tracks)} tracks. {len(starts)} lessons need nothing first (places to start). "
      f"Sourced: {status['sourced']}, partly: {status['partly']}, needs a source: {status['needs-source']}.", "",
      "Each lesson lists what must be understood first. The course is a map, not a line.", "",
      f"Estimated time, one focused pass through every lesson: about {round(allmin/60):,} hours. "
      "Lessons you perform (piano, tapping) also need daily practice on top. Times come from estimate.py.", ""]
md.append("| Track | Units | Lessons | Time |")
md.append("|---|---|---|---|")
for t in tracks:
    md.append(f"| {t['track']} · {t['title']} | {len(t['units'])} | {sum(len(u['lessons']) for u in t['units'])} | {round(tmin[t['track']]/60)} h |")
for code, title, note in LATER:
    md.append(f"| {code} · {title} | – | later | – |")
for t in tracks:
    md += ["", f"## {t['track']} · {t['title']}", "", f"*About {round(tmin[t['track']]/60)} hours.* " + t.get("summary", "")]
    for u in t["units"]:
        md += ["", f"### {u['id']} {u['title']} ({hm(umin[u['id']])})", "", u.get("summary", ""), ""]
        if u.get("interactive"):
            md += [f"*Interactive:* {u['interactive']}", ""]
        for l in u["lessons"]:
            req = ", ".join(l.get("requires", [])) or "nothing (a place to start)"
            tm = f" ({l['minutes']} min" + (f", {l['practice']})" if l.get("practice") else ")") if l.get("minutes") else ""
            md.append(f"- **{l['id']} {l['title']}**{tm} — {l['teaches']}  ")
            md.append(f"  *First:* {req}. *Does:* {l.get('does','')}. *Status:* {l.get('status','')}"
                      + (" · built" if l.get("built") else "") + "  ")
            if l.get("interaction"):
                md.append(f"  *Interaction:* {l['interaction']}  ")
            if l.get("app"):
                md.append(f"  *In Patchwalk today:* {l['app']}  ")
            if l.get("preset"):
                md.append(f"  *Preset:* {l['preset']}  ")
            if l.get("sources"):
                md.append(f"  *Sources:* {'; '.join(l['sources'])}")
    if t.get("gaps"):
        md += ["", f"**Gaps in {t['track']}:**", ""] + [f"- {g}" for g in t["gaps"]]
with open(os.path.join(HERE, "SYLLABUS.md"), "w") as f:
    f.write("\n".join(md) + "\n")

with open(os.path.join(HERE, "CHECK.txt"), "w") as f:
    f.write(f"{total} lessons, {len(units)} units, {len(tracks)} tracks\n")
    f.write(f"{len(problems)} problems\n" + "\n".join(problems) + "\n")

# ---------- html ----------
components = dict(re.findall(r"^\| (C-[A-Z]+) \| ([^|]+?) \|", open(os.path.join(HERE, "COMPONENTS.md")).read(), re.M))
data = {"tracks": tracks, "unlocks": unlocks, "later": LATER, "groups": GROUPS, "components": components,
        "counts": {"total": total, "starts": len(starts), "minutes": allmin, **status}}
page = open(os.path.join(HERE, "viewer.html")).read().replace("/*DATA*/null", json.dumps(data))
with open(os.path.join(HERE, "Patchwalk Syllabus.html"), "w") as f:
    f.write(page)

print(f"{total} lessons, {len(tracks)} tracks, {len(problems)} problems (see CHECK.txt)")
