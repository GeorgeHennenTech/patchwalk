# The full syllabus (10 Dec 2026)

The owner asked to plan the whole course before building more of it. This folder is that plan: **6,140 lessons in 30 tracks**, each with a short description, its prerequisites, its sources and pages, how well the library covers it, and how it works on screen. It replaces `docs/CURRICULUM.md` as the course map; the older plans (`CURRICULUM.md`, `COURSE_PLAN.md`, `SERUM_EXTRAS.md`, `PHYSICAL_MODELING.md`, `IMPACTS.md`, `BIOACOUSTICS.md`) were read into it and stay as background.

It was written in a local session on the owner's Mac from the library texts in their "Free Downloads" folder (about 60 documents) plus the Ableton Live 11 manual and the Serum 2 User Guide. **This folder is now the master copy**; the Mac copy is older.

## Files

| File | What it is |
|---|---|
| `tracks/*.json` | One file per track: the source of truth. Edit these. |
| `SKELETON.md` | The rules, the lesson format, and every track and unit. |
| `COMPONENTS.md` | The reusable interactive pieces (C-PIANO, C-RECIPE, C-ABX …) every lesson is built from, and the rules they follow. |
| `BERKLEE_COMPARISON.md` | What Berklee's electronic music degrees teach that the syllabus does not, and what only a college can give (11 Dec 2026). |
| `READING_LIST.md` | Checked books, dissertations and free docs for the newer tracks (ambient, games, scoring, the mind, DSP, Max, vocals, history, trap, AI) (11 Dec 2026). |
| `LITERATURE_NEEDED.md` | Every text the syllabus still lacks, ranked by how many lessons it would fix (11 Dec 2026). |
| `estimate.py` | `python3 -I estimate.py`: gives every lesson without one a `minutes` estimate (and a `practice` note for performed lessons). Hand-set times are kept; `--redo` recomputes all. |
| `build.py` | `python3 -I build.py`: checks ids, prerequisites and loops, writes `SYLLABUS.md`, `CHECK.txt` and `Patchwalk Syllabus.html` (not committed; rebuild it). |
| `APP_USE.md` | Where the Studio and the synth are used outside their own tracks, what is missing (922 Studio lessons require no Studio basics first) and a proposal (25 Dec 2026). `python3 -I appuse.py` prints the numbers. |
| `viewer.html` | The template for that page (search, prerequisite links, "unlocks", interactive plans). |
| `SYLLABUS.md` | Every lesson in one readable file. |

The owner's private copy of the page: https://claude.ai/artifact/U8jSMgWFAP8a5ABcCsgHUt (republish `Patchwalk Syllabus.html` as `index.html`).

## Lesson fields

`id` (never shown to the learner; stable, new lessons are appended), `title`, `teaches`, `does` (piano, synth, daw, lab, read, quiz, project), `requires` (lesson ids or whole-unit ids; the app can lock a lesson until they are done), `sources`, `status` (sourced, partly, needs-source), `interaction` (the pieces used, what the learner does, how code checks it). Units carry `interactive`. DAW and SERUM lessons carry `app` (matches, differs, not built yet, unknown: from `ABLETON_GAPS.md`, `STOCK_PLUGINS.md`, `SERUM_GAPS.md`), which doubles as a build list. DECON recipe lessons carry `preset: owner to supply`. M4L lessons carry `app: outside: done in Ableton Live Suite with Max for Live`; RIFT lessons carry `app: outside: done in Rift (Minimal Audio) inside Ableton Live`; DSP lessons that need the block patcher carry `app: not built yet`. Every lesson carries `minutes` (one focused first pass, including its check; rules in `estimate.py`, 5 to 120 minutes, about 1,960 hours in all); piano and tapping lessons also carry `practice`. `build.py` reports a lesson with no time as a problem.

## Tracks

Sound and ears: ACOU, HEAR, MIND (music and the mind: only what studies measured), EAR, ROOM · Notes and rhythm: PIANO (MIDI keyboard, beginner to expert), THEORY, RHYTHM · Making sounds: SYNTH, SERUM, METHODS, MODEL, GRAIN, DESIGN, PROC, DSP (patching sound from blocks), M4L (Max for Live: building devices, done in Live Suite), RIFT (the Rift distortion plugin, used in Live alongside the lessons) · Making tracks: DAW, SAMPLE, FX, ARRANGE, MIX, VOCAL (vocal production), MASTER · Genres: GENRE (history), DECON (rebuilding the owner's Serum presets step by step), STUDIO (genre studios, history to a finished track), HISTORY (music beyond electronic music) · BUSINESS.

## Known weak spots

- PIANO: about half its lessons need a piano method; suggested: Chang, *Fundamentals of Piano Practice* (free from the author), Faber or Alfred adult method, Levine, *The Jazz Piano Book*, Hewitt, *Music Theory for Computer Musicians*.
- DECON: 74 recipes wait for the owner's presets and the analyser's probe presets.
- Facts from the two AI-written "Research Report" documents are marked `partly` until checked.
- GENRE.14's title names an artist; the no-artist-names rule needs the owner's decision.
- 19 DAW/SERUM lessons have `app: unknown` (features the gap docs don't mention): check the app.
- Each track's `gaps` list says what texts would fill it.
