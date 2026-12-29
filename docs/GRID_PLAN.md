# The grid: a patcher for building sound from small blocks (plan, 11 Dec 2026; named 15 Dec)

The owner asked for Patchwalk's own version of Bitwig's Grid, the way the Studio follows Ableton and the synth follows Serum. This is the plan. Nothing is built yet.

**Name: "the grid"** (owner's choice, 15 Dec 2026). Bitwig's product is called "The Grid", so the name is fine for this private app; if Patchwalk is ever sold, rename it before release (the same reason there is no "Serum" in our names). Our code, module names and look stay our own.

## What it is

A screen where you place small modules (an oscillator, a filter, a delay, a bit of maths) and join them with cables. Every module does one simple job. The sound is worked out one sample at a time, so any loop, including feedback, behaves the way the DSP books describe.

It is used in three places:

1. **Studio instrument.** A synth track can play a grid patch instead of the synth, the same way it can play the sampler today (`SynthTrack.sampler`; the grid adds `SynthTrack.grid`).
2. **Studio effect.** A "Grid FX" device in any track's device chain, with the track's sound coming in.
3. **Lesson patcher (C-PATCH).** The 172 DSP lessons, the Max for Live course's patching basics and the procedural-audio (PROC) lessons open a patch, ask you to build or change it, and check the result.

**Ideas taken from Bitwig's Grid, in our own code and with our own names and look:**
- every signal is a plain number per sample;
- cable colours by kind of signal;
- patches are polyphonic by default;
- oscillators are driven by a phase signal you can bend;
- common note signals (gate, pitch, phase) connect by themselves, without a drawn cable;
- a module can decide how long a voice stays alive (an envelope, the held note, or the sound falling silent).

**Where ours differs (corrected 16 Dec 2026 from the manual, see BITWIG_STUDY.md):**
- **Feedback.** Bitwig does not allow a direct feedback cable. A loop must pass through a delay of at least one audio block (p.503-504). Ours cuts each loop with a delay of one sample and marks the cable, because the DSP lessons (plucked strings, hand-built filters, chaos) need it. This is our own choice, not an idea of theirs, and it is the main reason the engine works sample by sample.
- **Sample rate and stereo.** Bitwig runs every Grid signal in stereo at four times the sample rate (p.505-506). For us that would cost about eight times as much. Suggested: run at the normal rate with anti-aliased oscillators and shapers, let one patch switch to 2x or 4x, and carry stereo only where a patch uses it. P0 must measure 1x, 2x and 4x, mono and stereo, before the engine design is fixed.

**Not taken:** Bitwig's module names, pictures, presets or exact module set.

## How it fits the code we have

- **The pattern already exists.** `src/daw/dsp.ts` holds sample-by-sample effects as plain TypeScript, `tests/dsp.test.ts` tests that exact code, and `dsp.worklet.ts` runs it on the audio thread. The grid follows the same pattern in a new folder `src/blocks/`:
  - `patch.ts`: the patch file (modules, settings, positions, cables), checked with zod and versioned.
  - `modules.ts`: each module's inputs, outputs, settings and its per-sample step.
  - `compile.ts`: turns a patch into a fixed running order. Each loop is cut by a one-sample delay, and the cable that was cut is reported so the screen can mark it.
  - `engine.ts`: runs the order for each voice, 128 samples at a time, with no allocation while running.
  - `grid.worklet.ts`: the audio-thread wrapper, like `dsp.worklet.ts`.
- **Voices.** Each held note gets its own copy of the per-voice part of the patch (1 to 16 voices). Modules marked "shared" (a global LFO, an effect at the end) run once. Note input comes from the Studio's MIDI path (`src/daw/midi.ts`) and the existing keyboard handling.
- **Speed.** A worklet gets about 2.7 ms for every 128 samples. The first step (P0) measures how many modules times voices fit, at 1x, 2x and 4x the sample rate. If running the list one module at a time is too slow, the compiler writes the patch out as one generated function (no content security rules block this today). A WebAssembly engine is a later option, written by us.
- **Hearing safety.** These are always on and cannot be switched off:
  - the Studio's look-ahead limiter at the output (`GUARD_CEILING_DB`, -1 dB);
  - a DC blocker;
  - a NaN/infinity catch that silences the voice and points at the module that broke;
  - a runaway check on feedback loops that ducks the level and warns.
- **No GPL code.** We write every module ourselves from the textbooks (Puckette, Dattorro, Välimäki and Huovilainen, Esqueda, Smith). VCV Rack is GPL, and we only read about it.

## The first module set (about 45 modules)

| Group | Modules |
|---|---|
| In and out | Note in (pitch, gate, velocity, pressure, mod wheel, bend), Audio in (effect mode), Out, Macro knobs 1 to 8 (seen by Studio automation) |
| Phase | Phasor, Phase reset/sync, Phase bend |
| Oscillators from phase | Sine, Saw, Pulse (anti-aliased), Triangle, Wavetable (reads Patchwalk's own tables), Noise (white, pink) |
| Maths | Add, Multiply, Divide, Constant, Scale, Mix, Crossfade, Abs, Min/Max |
| Shaping | Clip (soft and hard), Fold, Rectify, Curve (draw a transfer curve), Quantize, Bit crush, Rate crush |
| Modulation | ADSR, AD, LFO, Slew, Sample and hold, Random, Clock, Counter, Divider, Step sequencer, Compare, Logic (and/or/not) |
| Delay | One-sample delay, Delay line (interpolated, tempo sync), Comb, All-pass |
| Filters | One-pole low/high, State-variable (low, band, high, notch), Ladder-style low-pass with drive |
| Dynamics | Envelope follower, VCA |
| Pitch | Note to frequency, Glide, Transpose |
| Seeing it | Scope, Spectrum, Meter, Value readout, Comment |

**Later sets:**
- **Space:** a plate reverb module built from our existing Dattorro plate, and a feedback-delay-network reverb.
- **Pitch and time:** two-delay-line pitch shifter, a grain player on a recorded buffer.
- **Spectral:** FFT in and out, freeze, blur, spectral filter. These run in frames, so they need their own path in the engine.
- **Physical models:** string, tube and modal bank, reusing the MODEL code.
- **A sampler.**
- **Notes mode:** modules that make notes instead of sound (chance gate, scale quantizer, chord, arpeggiator, evenly spread rhythm, Markov melody), run as a note effect in front of any instrument. This is the Max-for-Live-style toolkit the M4L course's MIDI unit can use inside Patchwalk.

## The screen

- **The canvas.** Modules are boxes with their knobs on them. You drag a cable from an output to an input, coloured by kind:
  - audio;
  - pitch;
  - gate;
  - phase;
  - control.

  A cable cut for feedback is drawn dashed.
- **A browser on the side.** Modules are listed by group, with search and a one-line "what it does" for each. A longer explanation comes from the guide and the library.
- **Probing a signal.** Click any cable to see its signal on a scope and its spectrum. This is the main teaching tool: you see every step of the sound.
- **Macro knobs.** Eight knobs along the top, mapped to any module setting. They show up in the Studio as the device's automatable controls.
- **Housekeeping:**
  - undo and redo;
  - copy and paste groups of modules;
  - save as a preset into the same folders as synth presets;
  - load a patch from a lesson.
- **A narrow-screen mode** that pans and zooms the canvas.

Diagrams are drawn by code, as in the rest of the app.

## How lessons check a patch (C-PATCH)

1. **Read the patch.** Does it have the modules and connections the lesson asks for? This is the same file the screen saves.
2. **Render it offline** with the same engine code (no browser needed, as `tests/dsp.test.ts` does), then measure:
   - pitch;
   - spectrum and harmonics;
   - aliasing above a threshold;
   - level and DC;
   - decay time;
   - whether the output repeats;
   - how it compares with a target sound.
3. **Report in plain words** which module or cable to look at, never the lesson code.

## Steps

| Step | What gets built | Done when | Unlocks |
|---|---|---|---|
| P0 | Engine spike: patch format, compiler, 6 modules, worklet, speed test | We know how many modules × voices fit, and whether to generate code | Nothing yet |
| P1 | Core engine and about 25 modules, with tests for every module against textbook results (pitch, filter curves, delay times) | `npm run check` passes and every module has a measured test | Lesson renderer |
| P2 | The canvas editor: place, cable, knobs, probes, undo, save | A patch can be built by hand and heard from the keyboard | DSP.1, DSP.2 |
| P3 | In the Studio: the grid as an instrument, Grid FX, macros and automation, presets | A Studio song plays a grid track and a Grid FX effect, saved and exported | DSP.3-8 hands-on |
| P4 | The rest of the first module set and the safety layer finished | All about 45 modules, runaway and NaN guards tested | DSP.9-10, 13-15 |
| P5 | C-PATCH lesson checks, and the first DSP units written as real lessons | DSP units 1-3 playable end to end | The DSP track opens |
| P6 | Later sets: space, pitch and time, spectral, physical models, notes mode | Each set with its tests | DSP.11-12, DSP.16, M4L patching basics, PROC lessons in the browser |

**Size:** about the same as the synth. Each step is one to three build sessions. P0 is first because its speed test decides the engine design.

## Decisions for the owner

1. ~~The name~~: decided, "the grid" (15 Dec 2026).
2. **What comes first after P2:** the Studio instrument (P3) or the lessons (P5). The plan puts the Studio first, so you can make sounds with it straight away.
3. **The voice limit:** 16 is suggested, with fewer on slow computers.
4. **Should the M4L course's MIDI unit move into Patchwalk once notes mode exists?** It is done in Live Suite today.
