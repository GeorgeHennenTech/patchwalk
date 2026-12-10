# Patchwalk interactive pieces

Every lesson is built from a small set of reusable interactive pieces. A lesson's `interaction` line names the pieces it uses (by the codes below) and says what the learner does and how the app checks it. Each unit's `interactive` paragraph describes the unit's main interactive.

## Rules for every piece

- **Drawn by code.** Every diagram is SVG or canvas drawn from numbers. No image generators. Diagrams move with the sound where possible.
- **Code decides the facts.** Scores, measurements and "right or wrong" come from code (signal analysis, timing, note matching). The AI tutor only explains what the code found.
- **Short steps, instant feedback.** One new control at a time, a visible goal, a result within seconds, a progress bar. Designed with the ADHD notes in `docs/LEARNING_RESEARCH.md`.
- **Honest about limits.** When code can't judge something (does this mix feel good?), the lesson says so and asks the learner to judge, with a reference to compare against.
- **Locking.** A lesson opens when everything in its `requires` is done. A "test out" check lets the learner skip a lesson by passing its check first.
- **Presets stay in the browser.** Preset files are read in the browser and never uploaded.

## Sound and hearing

| Code | Piece | How it works |
|---|---|---|
| C-SCOPE | Oscilloscope | Live waveform of whatever is playing; freeze, zoom, compare two traces. |
| C-SPECTRUM | Spectrum analyser | Live frequency view; peaks labelled with note name and Hz; hold and compare. |
| C-SPECTRO | Spectrogram | Scrolling time-frequency picture; click a spot to hear just that band. |
| C-WAVESIM | Wave simulation | Strings, air columns, plates and air particles; change size, tension or material and hear and see the modes. |
| C-ROOM | Room lab | Top-down room with speakers and a listener; drag them, see reflections, room modes and reverb time, hear the result. |
| C-EAR | Ear model | Animated ear and basilar membrane; a tone lights up its place; masking and critical bands shown as overlapping regions. |
| C-ABX | Listening tests | A/B, ABX, same-or-different and "which is louder/brighter"; staircase tests find the learner's own threshold. |
| C-MATCH | Sound match | Hear a target, turn the knobs to match it; code measures how close (spectrum, envelope, pitch). |
| C-METER | Meters | Peak, RMS, LUFS (short-term, integrated), true peak, stereo correlation, with history. |

## Notes and rhythm

| Code | Piece | How it works |
|---|---|---|
| C-PIANO | Piano play-along | MIDI keyboard through Web MIDI (on-screen and computer-key fallback). Falling notes or staff view, wait mode (song waits for the right note), tempo slider that speeds up as you get it right, hands separate or together, finger numbers, pedal. Scores pitch, timing (ms early/late), evenness and velocity. |
| C-STAFF | Notation | Renders and reads notation: sight-reading drills, note naming, rhythm reading, write-the-answer on a staff. |
| C-ROLL | Piano roll | Draw, play and edit notes; the same editor as the built-in DAW. |
| C-CHORD | Chord builder | Pick root and quality or play it on the MIDI keyboard; shows notes, intervals, name, voicing and voice-leading lines to the next chord. |
| C-CIRCLE | Key maps | Circle of fifths and pitch-space grid; play a progression and watch the path. |
| C-GRID | Drum grid | Step sequencer with swing, shuffle, per-step timing nudge and velocity; loads genre patterns and kits. |
| C-TAP | Tap and play-back | Tap or play a rhythm on keys or pads; code scores timing against the beat and shows early/late per hit. |
| C-VOICE | Sing-back | Microphone pitch tracker: sing or hum a note, interval or melody; code shows your pitch line against the target and scores it in cents. Audio stays in the browser. |
| C-TIMELINE | History map | Timeline, map and family tree of genres, places, instruments and machines; click to hear a short example and jump to the matching lessons. |

## Making sounds

| Code | Piece | How it works |
|---|---|---|
| C-RACK | Synth rack | The built-in synth with only the modules a lesson needs unlocked; the rest is dimmed. |
| C-CURVE | Draggable curves | Drag envelopes, filter responses, LFO shapes and waveshaper curves; hear and see the change at once. |
| C-FLOW | Signal flow | Live block diagram of a patch; signal pulses along the wires; click a block to solo or bypass it. |
| C-MODEL | Physical models | Mass-spring, string and tube models with draggable strike point, damping and size. |
| C-GRAIN | Granular cloud | Grains drawn as dots on the source wave; change size, density, position and spray. |
| C-PATCH | Patch builder | Boxes-and-wires builder for procedural audio (Pure Data style); patches run in the browser. |
| C-RECIPE | Preset rebuild stepper | Loads a preset, starts from a plain sine or saw, then adds one decision at a time in a set order. Each step: what changed, why it matters, before and after, and a match score against the original. |

## Making tracks

| Code | Piece | How it works |
|---|---|---|
| C-ARRANGE | Arrangement view | Song sections on a timeline with an energy curve; lay a reference track's sections beside yours. |
| C-MIXER | Mixer | Faders, pan, sends, groups and meters for a multitrack session. |
| C-EQ | EQ | EQ with live spectrum behind it; "find the boost" and "cut the mud" games. |
| C-COMP | Dynamics | Compressor and limiter with transfer curve, gain-reduction meter and level-over-time picture. |
| C-MASTER | Master chain | Mastering chain with loudness targets and a preview of how streaming services turn it down. |
| C-STUDIO | Built-in DAW | The full Studio tab with a lesson project loaded and a checklist beside it. |

## Learning tools

| Code | Piece | How it works |
|---|---|---|
| C-QUIZ | Quick check | Multiple choice, put-in-order, label-the-diagram, and "what changed?" by ear. |
| C-READ | Reading card | Short text with a code-drawn figure and the source and page. |
| C-PROJECT | Project brief | A goal, a checklist and the checks code can run (tempo, key, sections, loudness, clipping); says plainly what only the learner can judge. |
| C-REVIEW | Review queue | Spaced review of earlier lessons' checks, mixed in at the start of a session. |
