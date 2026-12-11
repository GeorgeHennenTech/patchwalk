"""Fill in a time estimate for every lesson that has none.

Run:  python3 -I estimate.py        (then python3 -I build.py)

Each lesson gets "minutes": one focused first pass through the lesson,
including its check. It is not the time to master the skill: lessons
you perform (piano, tapping rhythms) also get a "practice" note.

A lesson that already has "minutes" is left alone, so a hand-set time
is never overwritten. To redo one, delete its "minutes" and run again.
Add --redo to recompute every lesson (hand-set times are then lost).
"""
import glob
import json
import re
import sys

BASE = {"read": 8, "quiz": 6, "lab": 12, "synth": 15, "daw": 15, "piano": 15, "project": 60}

BIG_PROJECT = re.compile(r"capstone|milestone|full track|finish(ed)? (a|the|your) track|complete track|whole track|\bEP\b|album|release", re.I)
MID_PROJECT = re.compile(r"write|arrange|produce|compose|remake|recreate|rebuild|mix (a|the|your)|master (a|the|your)", re.I)
CHECKPOINT = re.compile(r"checkpoint", re.I)
PERFORM = {"C-PIANO", "C-TAP"}


def estimate(track, lesson):
    does = lesson.get("does", "read")
    title = lesson.get("title", "")
    text = lesson.get("interaction", "") or ""
    codes = set(re.findall(r"C-[A-Z]+", text))

    if does == "project":
        if BIG_PROJECT.search(title) or track == "STUDIO":
            m = 120
        elif MID_PROJECT.search(title):
            m = 90
        else:
            m = 60
        return m

    if CHECKPOINT.search(title):
        return 15

    m = BASE.get(does, 10)
    # longer descriptions usually mean more ideas in one lesson
    extra_chars = max(0, len(lesson.get("teaches", "")) - 150)
    m += min(6, 2 * (extra_chars // 120))
    # each extra interactive piece adds a step
    m += min(6, 3 * max(0, len(codes - {"C-QUIZ", "C-READ"}) - 1))
    # rebuilding a patch or recipe takes longer than turning one knob
    if codes & {"C-PATCH", "C-RECIPE"}:
        m += 5
    # blind listening tests run several rounds
    if codes & {"C-ABX", "C-MATCH", "C-EAR"}:
        m += 3
    # working on a whole arrangement or mix
    if codes & {"C-ARRANGE", "C-MIXER", "C-MASTER"}:
        m += 5
    return max(5, int(5 * round(m / 5)))


def practice(lesson):
    codes = set(re.findall(r"C-[A-Z]+", lesson.get("interaction", "") or ""))
    if lesson.get("does") == "piano" or codes & PERFORM:
        return "then about 10 minutes a day until it passes"
    return None


def main():
    redo = "--redo" in sys.argv
    changed = 0
    for path in sorted(glob.glob("tracks/*.json")):
        with open(path) as f:
            t = json.load(f)
        for u in t["units"]:
            for l in u["lessons"]:
                if redo or "minutes" not in l:
                    l["minutes"] = estimate(t["track"], l)
                    p = practice(l)
                    if p:
                        l["practice"] = p
                    else:
                        l.pop("practice", None)
                    changed += 1
        with open(path, "w") as f:
            json.dump(t, f, indent=1, ensure_ascii=False)
            f.write("\n")
    print(f"estimated {changed} lessons")


if __name__ == "__main__":
    main()
