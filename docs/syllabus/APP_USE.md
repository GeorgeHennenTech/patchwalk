# Where the Studio and the synth are used outside their own tracks (25 Dec 2026)

The owner asked how, when and where the Studio (the DAW) and the synth come into lessons outside the DAW and SYNTH tracks. Every lesson already says where it happens (`does`), so this is measured, not guessed: `python3 -I appuse.py` prints the table.

## What the plan says today

| | Lessons | Of those, with no basics lesson required first |
|---|---|---|
| Done in the Studio, outside the DAW track | 1,096 in 20 tracks | **922** |
| Done on the synth, outside SYNTH and SERUM | 736 in 18 tracks | 67 |

Biggest users of the Studio: RHYTHM 148, MIX 135, FX 123, ARRANGE 117, M4L 117, STUDIO 114, VOCAL 103, SAMPLE 62, MASTER 39. Biggest users of the synth: DESIGN 204, DSP 114, METHODS 92, DECON 90, STUDIO 65, MODEL 50.

## Findings

1. **The synth is wired in properly.** Outside lessons name the synth units they need (envelopes, filters and LFOs most of all), so the learner always meets a control in SYNTH before another track uses it. 67 lessons slip through (MODEL 31, THEORY 11, FX 9, a few others) and need a `requires` line.
2. **The Studio is not wired in at all.** 922 lessons ask the learner to work in the Studio without requiring a single Studio lesson first. Whole tracks (RHYTHM, MIX, FX, ARRANGE, MASTER, SAMPLE) never point at the DAW track. Nothing in the plan says when the learner learns to make a clip, add a device or use the mixer.
3. **The DAW track cannot be that requirement as it stands.** It is 478 lessons in the order of Ableton's manual, and it opens with preferences and reading. Nobody should have to finish it before programming a drum beat.
4. **"Done in the Studio" means three different things.** Of the 1,096: 250 open the whole Studio, about 600 open one piece of it inside the lesson (drum grid 238, arrangement 93, compressor 67, piano roll 55, EQ 55, mixer 48), and 242 name neither.
5. **The lesson pages cannot open the Studio yet.** Lessons run on the synth today. A Studio lesson needs a prepared project, a checklist beside it and code that reads the song to check the step. This is the build behind items 2 to 4.

## Proposal (owner to decide)

**Three levels of use, the same for both apps.** A lesson uses the smallest that teaches the point.

| Level | Studio | Synth |
|---|---|---|
| 1. One piece in the lesson page | The drum grid, piano roll, EQ, compressor or mixer alone | The synth with only the needed modules lit (already the rule) |
| 2. The whole app with a prepared project | The Studio opens with the lesson's song and a checklist | The whole synth with a starting patch |
| 3. Your own work | Your own song, checked for what code can check | Your own patch, used on a Studio track |

**A short "Studio basics" on-ramp in four stages**, about 30 lessons in all, drawn from DAW lessons that exist. Each outside unit requires only the stage it needs:

| Stage | Covers | Needed before |
|---|---|---|
| A | Play, stop, tempo, make a clip, the drum grid, the piano roll | RHYTHM, THEORY, PIANO, GENRE |
| B | Tracks, the browser, adding a device, the mixer, sends | FX, MIX, MASTER, DESIGN |
| C | Arranging clips in time, loop, automation, export | ARRANGE, STUDIO, HISTORY, BUSINESS |
| D | Audio tracks, samples, warping, recording | SAMPLE, VOCAL, GRAIN |

**The DAW track then becomes the reference**: one lesson per feature, taken when wanted or when another lesson points at it, not a wall in front of everything else.

**The synth meets the Studio in one place:** a short unit on putting a synth patch on a Studio track, so sound-design lessons can end with "now use it in a beat".

## What it would take

- Syllabus: write the on-ramp, add `requires` to the first Studio lesson of every unit that uses it, mark each Studio lesson with its level. A few hours.
- App: the Studio lesson runner (prepared project, checklist, checks that read the song), and the single pieces as panels a lesson page can show. This is the larger build and should come before any Studio lesson is written.
