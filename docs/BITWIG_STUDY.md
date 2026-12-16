# What Bitwig Studio does, how, and how much of it we should copy (16 Dec 2026)

Source: the *Bitwig Studio User Guide* 5.3 (696 pages), read for this study; page numbers are its printed pages. The modulation, Grid, operator, automation, stretching and device chapters were read in full. The browser, mixer, launcher, comping, controller, tablet and export chapters were only skimmed by their contents. Prices and versions come from bitwig.com on 16 Dec 2026. The current release is **6.1.10**, and 6.2 is in public beta, so the manual is one major version behind.

**How to read it.** A manual says what a device does, not how it was programmed. Lines marked **(manual)** are stated there. Lines marked **(inferred)** are the usual textbook way to get that behaviour, and Bitwig may do it differently.

## The short answer

- **Most of the sound can be matched.** Nearly every synth, effect and note tool in the manual is built from published methods that the DSP track already teaches.
- **The clever part is the design, not secret maths.** One modulation system reaches every knob, one curve editor is shared everywhere, and one patcher sits underneath several devices. Those ideas are worth borrowing.
- **What we can't match is what a browser can't do:** running other companies' plug-ins, hardware control voltage, low-delay recording through audio interfaces, and very large patches at high quality.
- **Don't buy it yet.** Finish the first DSP units and the grid first. Then use the 30-day trial, which has no limits, and decide (last section).

## 1. The engineering ideas that matter

### Modulation of anything by anything (p.434-462)
- **What it does (manual):** any device can hold modulators (LFOs, envelopes, followers, step sequencers, maths, random). Each can move any setting of that device or of anything inside it. Modulators can also sit on a track or the whole project. Each connection has its own amount and its own response curve, and another modulator can scale it. They run per voice or shared.
- **How (inferred):** every setting is a base value plus a sum: `value = knob + Σ amount × curve(source) × scaler`, worked out on the setting's 0-to-1 scale and then converted to Hz, dB or ms. Per-voice sources keep one state per voice. The targets have to accept a stream of values instead of one number.
- **Can we match it?** Yes. Our automation already stores everything on a 0-to-1 scale and knows every target by name (`targetsOf`), which is the hard half. Moving by code about 40 times a second is easy now. Audio-rate, per-voice movement needs the grid engine.
- **Verdict: build it.** This is the best idea in the manual for us.

### The Grid (p.473-510, modules p.628-675)
- **What it does (manual):** more than 180 modules joined by cables. Every signal is stereo and runs at **four times** the sample rate (p.506). Signals have kinds: logic (on at 0.5 and above), phase (0 up to 1, wrapped), pitch (0 is middle C, 0.1 is an octave) and untyped. Common note signals connect without a drawn cable. Some modules decide how long a voice stays alive. There are three versions: instrument, effect and notes.
- **Direct feedback is not allowed (p.503).** A loop has to go through a Long Delay module, whose shortest time is one audio block.
- **How (inferred):** the patch is sorted into a running order and worked out in blocks. That explains both the block-long feedback limit and how it stays fast. Running at 4× pushes most aliasing above hearing before the signal is filtered back down.
- **Can we match it?** The idea, yes. The size, no: a browser gives us one audio thread with about 2.7 ms per 128 samples. Stereo at 4× costs about eight times as much as mono at 1×.
- **Where ours can be better for learning:** one-sample feedback. Plucked strings, filters built from scratch and chaotic oscillators need it, and the DSP lessons build exactly those. You can also see the signal at every cable, with a guide to explain it.

### Voice stacking (p.463-468)
- **What it does (manual):** up to 16 copies of each note, with any setting spread across the copies.
- **How (inferred):** copy the voice and give copy *k* a number from -1 to 1 that acts as a modulator.
- **Can we match it?** Yes, as one more modulation source once modulation exists. The cost is copies × voices.

### Operators: notes with rules (p.354-366)
- **What it does (manual):** every note or sound event can have a chance, repeats with a curve, a condition ("only the first time", "only after the last one played") and a pattern over up to 8 loops.
- **How (inferred):** a small decision made as each event is handed to the player. A fixed seed makes "random" repeat.
- **Can we match it?** Fully. Chance is already in our piano roll. Repeats and "which loop" are small jobs and ideal for breakbeats.

### Automation (p.226-251)
- **What it does (manual):** recorded lines are thinned to the fewest points. A lane can add to or multiply the main line instead of replacing it. Automation inside a clip can loop at its own length.
- **Can we match it?** Fully. Clean recording, thinning and drawing were built with this study. Relative lanes and clip automation are next in line.

### One curve editor for everything (p.443-448)
- **What it does (manual):** the same drawn curve can be an LFO, an envelope, an oscillator, a distortion shape or a sequencer.
- **How (inferred):** one list of points with bends, read by whichever device uses it.
- **Can we match it?** Fully. Our automation lines already are such a list.

### Stretching sound (p.295-297)
- **What it does (manual):** several modes: grain-based, sliced at the hits, frequency-based, tape-style, and the bought-in Elastique modes.
- **Can we match it?** Mostly. We already use Signalsmith Stretch (free licence) and can add grain, slice and tape modes ourselves. Elastique comes from another company (zplane); ours will sound different on full songs stretched a long way.

### A crash-proof plug-in host (p.469-472)
- **What it does (manual):** other companies' plug-ins run in separate processes, so one crash doesn't stop the music.
- **Can we match it?** No. A web page can't load desktop plug-ins at all. This is the clearest reason to own a real DAW.

## 2. The devices, family by family

| Family | Likely method | How close we can get | Course |
|---|---|---|---|
| EQs and filters | Biquad and state-variable filters; ladder filters with saturation in the loop | Very close; most are built | Taught (DSP, FX) |
| Vowel filter | Three to five band-passes set to the resonances of each vowel | Very close; we have a vowel filter | Taught |
| Compressors, gate, limiter, transient tools | Level follower, curve, smoothed gain; look-ahead | Very close; most are built | Taught |
| "Character" compressors and Pultec-type EQ | Models of circuit parts; the manual gives no circuit | Similar, not the same | Teach the idea, not the model |
| Distortions and the 14 shapers | Lookup curves with anti-aliasing | Very close | Taught |
| Chorus, flanger, phaser and endless (barber-pole) versions | Moving short delays, all-pass chains, crossfaded copies | Very close; basic ones built | Taught; add barber-pole |
| Delays with blur, freeze and effects in the loop | Delay line with diffusion and level control in the feedback | Very close | Taught |
| Reverb | Diffusers and a feedback network, with effects in the tank | Close; a matter of tuning by ear | Taught |
| Convolution | FFT convolution with a recorded space (up to 45 s) | Same; the browser has it built in | Taught |
| Frequency shifter | A pair of all-pass chains 90° apart, then multiply | Same; built | Taught |
| Vocoder (8-80 bands) | Two filter banks, with level followers driving gains | Very close, not built | Taught; build it |
| Spectral splits (4 devices) | Short FFT, sort the bins into groups, turn each group back into sound | Close; adds delay and costs a lot of power | Worth lessons and building |
| FM-4, Phase-4 and Organ | Sine oscillators that move each other's phase; phase bending; added sines | Very close | Taught (SYNTH, DSP) |
| Polysynth and Polymer | Anti-aliased oscillators, filter, unison | Already covered by our synth | Taught |
| Sampler | Interpolated playback, grain and cycle modes, zones | Close; big multi-sample libraries are the gap | Taught |
| Drum synths (four sets) | Pitch-swept sines, filtered noise, metallic square clusters | Very close; many built | Taught |
| 22 note effects | Plain rules on notes, plus simple physics for the bouncing ones | Same | Build the odd ones (strum, bounce, humanize) |
| Containers (layers, selectors, mid/side, multiband, XY) | Routing | Same | Taught as mixing and racks |

## 3. What is not worth building or teaching

**Not possible or not sensible in a browser:** VST and CLAP plug-ins and their crash protection, control voltage to hardware, multi-channel audio interfaces, recording with very low delay, controller scripts, multi-screen layouts.

**Not worth lessons:**
- program housekeeping: browser, packages, dashboard, settings, project files, window layouts;
- tablet gestures and controller mapping;
- MIDI program, bank and song-select devices;
- hardware and CV devices, unless you buy a modular synth;
- older devices kept only so old projects open, and second versions of the same effect;
- a button-by-button Bitwig course. The company's help is free and always current, and ours would go out of date (the manual we have already has).

In plain terms: the sound, modulation, note and patching chapters are worth our time. The rest is learning one program's buttons.

**Already in the course:** one lesson on the Grid in the DSP track's unit on moving patches to other programs. That is enough for now. If you buy Bitwig, a short track (about 12-15 lessons: modulators, the three Grids, operators, voice stacking, moving your own patches over) would be worth adding then.

## 4. What to borrow, in order

1. **Modulators on any knob** (LFO, envelope follower, drawn curve, random) with an amount and a curve for each connection. Size M. **Built 16 Dec 2026** (`src/daw/modulate.ts`).
2. **Repeats and "which loop" on notes and drum hits.** S-M.
3. **Automation that adds to or scales another line**, and automation inside a clip. M.
4. **One curve editor** for automation, LFO shapes and distortion curves. M.
5. **Voice stacking as a modulation source.** M, after 1.
6. **Vocoder; barber-pole phaser; strum, bounce and humanize.** S-M each.
7. **Spectral splits.** L; needs the grid's FFT path.
8. **The grid** (GRID_PLAN.md). XL, and still the biggest prize.

Everything is written by us from the textbooks, with our own names and look. No Bitwig presets, pictures, sounds or device names go into the product.

## 5. When to stop and buy Bitwig

**Prices on bitwig.com, 16 Dec 2026:**

| Edition | Usual | Sale to 7 Jan 2027 | The Grid | Modulators |
|---|---|---|---|---|
| Essentials | $99 | $75 | no | 10 |
| Producer | $199 | $149 | no | 18 |
| Bitwig Studio | $399 | $299 | **yes** | 43 |
| Student or teacher (full version) | $269 | $199 | **yes** | 43 |

A licence includes 12 months of updates. The trial is the full program for 30 days. Not confirmed: the price of a later renewal (shown only when logged in).

**Only the full edition makes sense for you,** because the Grid is the reason to go.

**Don't buy to learn.** Until the first eight DSP units feel comfortable, Bitwig would add buttons, not understanding. The sale isn't a reason to hurry.

**Start the trial** when you can build, without a guide, a filter sweep, an FM bass and a feedback delay in our grid (or in Max for Live, if you get there first). Spend the 30 days rebuilding three of your own patches.

**Buy it when two or more of these are true:**
- a patch you like keeps running out of computer power in our grid;
- you want your patches in full songs next to plug-ins such as Rift;
- you want the whole song, not just one sound, moved by modulators;
- you want to play or record live, or connect hardware;
- during the trial you opened Bitwig on most days without being told to.

**Don't buy it if** you are settled in Ableton Live with Max for Live and happy there. Max can do nearly everything the Grid does, and single-sample feedback as well. Bitwig would then buy speed and comfort, not new sounds.

**After you buy:** Patchwalk stays the place for lessons, explanations, seeing signals and checking your work. Bitwig becomes the place where finished tracks get made.
