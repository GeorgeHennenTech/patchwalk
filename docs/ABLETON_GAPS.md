# What Ableton Live does that the Studio does not (17 Nov 2026)

Made by reading the Ableton Live 11 Reference Manual in the library (pages 49 to 690 and 811 to 856; the Push
hardware chapters and licensing were left out) against the Studio as it stood that day. Page numbers are the
manual's. Sizes are guesses: S = hours, M = a day, L = several days, XL = a week or more. Tick an item off
here when it is built. Everything built stays our own device or feature doing the same job.

## Lessons (owner, 17 Nov 2026)
The owner wants lessons on every one of these features: "this ableton course will be extensive". Nothing is
written yet and the lesson engine does not know the Studio. Plan it as its own course (how a DAW works, the
arrangement, clips and the piano roll, drums and the rack, mixing, each device, automation, recording,
sidechain, returns, exporting), each lesson done in the Studio and ending with the same thing in Ableton
Live, cited from the manual. Every feature ticked below needs a lesson.

## Suggested order

### 1. Quick wins (each S, together about two sessions)
- [x] Tap tempo (p.176)
- [x] Note tools in the piano roll: transpose, double and halve speed, reverse, invert, legato (p.172)
- [x] Duplicate loop: double a clip's length and contents (p.161, 200)
- [x] Scale mode: choose root and scale, in-scale rows highlighted, Fold to the key (p.163, 197-199). Plain Fold (rows with notes only) not built.
- [x] Note chance: a probability per note, in a lane under velocity (17 Nov); randomize velocity ("Random loud", 18 Nov) (p.205-209)
- [x] Hear a note as you click or move it (p.194)
- [x] Count-in when Record starts the song (17 Nov); a choice of none, 1, 2 or 4 bars, and an Overdub switch: off, recording replaces what the clip held (18 Nov) (p.290, 296)
- [x] Click a bar number to play from there; Shift+Space plays on from the bar where it stopped (p.115-116)
- [x] Locators: name a bar by right-clicking its number, click to play from it (17 Nov); jump to the one before and after (18 Nov) (p.117-119)
- [x] Browser: search box, hear a drum or sample before loading it (17 Nov); hear a saved break, a saved clip or a starting pattern before loading it, rendered alone twice through (11 Dec 2026) (p.76-78)
- [ ] Shortcuts: F1-F8 track on/off (17 Nov); A automation, Ctrl/Cmd+Alt+T return track (built earlier); Ctrl/Cmd+Up/Down halve or double the loop, Ctrl/Cmd+I insert silence, Ctrl/Cmd+Shift+E export MIDI (11 Dec 2026). Not yet: H and W fit (p.845-856)
- [x] Note Echo note effect (p.676)
- [x] Sidechain on Gate and Glue compressor (17 Nov); Auto filter and Multiband (18 Nov)
      (p.393, 442, 445, 467)
- [x] Utility: bass mono, left-only / right-only / swapped, DC filter; Saturator: soft clip and colour (18 Nov) (p.489, 509-510)
- [x] Effects on the master (p.281)

### 1b. Quick wins, round 2 (built 15 Dec 2026)
- [x] Follow switch; W fits the width (H, fit to height, not built: rows have one height)
- [x] Grid keys Cmd+1-4, and Alt+1-4 where the browser keeps Cmd+number for tabs (p.128, 854)
- [x] Clip names and colours, track colours, by right-click (p.156)
- [x] Capture, Cmd+Shift+C: synth tracks only, at the song's tempo; drums not captured (p.299)
- [x] Quantize amount (p.203); velocity ramps by Shift+drag (p.204). Fold was already there
- [x] Hear a rack, and the first 8 bars of a saved song (p.77)
- [x] Cut time and paste time, Cmd+Shift+X and V (p.128)
- [x] Solo on return tracks (p.284)
- [x] Limits: 16 effects a track, 16 automation lanes, 1,024 points a lane
- [x] Audio clips: reverse, fade in and out
- [ ] Synth knobs moving on screen while automated (p.355)
- [ ] A CPU load meter (p.820)

### 1c. Automation against Live 11 (compared 15 Dec 2026)
Level with Live: curves, Lock Envelopes, automation that follows clips, lanes on returns and the master, override and back. Upgrades, in suggested order (all twelve built 16 Dec 2026):
- [x] 1. Recording writes over the old line instead of mixing with it (p.356). S
- [x] 2. Thin recorded points; a Simplify command (p.363-364). S
- [x] 3. Smooth automation in exported files: it now moves once per sixteenth. S
- [x] 4. Draw mode in lanes: grid-wide steps, Alt for freehand (p.359-360). S-M
- [x] 5. Shapes fit the loop bar; inverse saw and ADSR; ramps that join the line beside them (p.364-365). S
- [x] 6. Typed values, re-enable one lane, an Automation Arm button (p.353-361). S
- [x] 7. Select part of a lane: copy, paste to another control, move, stretch, flip, reverse (p.361-366). M
- [x] 8. LFO, envelope follower and shaper devices that move any knob (p.667-670): modulators, a list under each chain. Not yet: rates faster than 1/16, a free rate in Hz, moving knobs of another track. M
- [x] 9. Points finer than a sixteenth (p.361): down to a twenty-fourth of one. The sound itself is still moved in small steps about 40 times a second, or once a sixteenth in an export unless the line moves. M
- [x] 10. Automate switches, menus, drum pads and note effects (p.353, 358). Left out on purpose: which track a device listens to, the synth's wavetable and where its LFOs are sent. M
- [x] 11. Tempo automation (p.366). L
- [x] 12. Clip envelopes with their own loop length (p.367-378). Ours set the value; Live's "modulation" kind, which pushes a setting from where it is, is not built (modulators do that job). L

### 2. The biggest limits today (M to L each)
- [x] Grid sizes with triplets, notes off the sixteenth grid, Quantize (built 17 Nov; not yet: snap off, a quantize amount in the page, Ctrl/Cmd+1 to 4)
      (p.128, 200-203)
- [x] Clips of any length placed anywhere, split anywhere (built 18 Nov: clips start and end on any beat, Ctrl/Cmd+E cuts at the time marker; not yet: off the beat) (p.123, 128-130)
- [x] A sampler instrument: one sound played across the keys, held, looping and one-shot (built 17 Nov; not yet: a filter and LFO of its own, loop crossfade, warp, slicing) (Simpler, p.608-622)
- [x] Slice a sound onto pads in 4, 8 or 16 equal slices, with a clip that replays them (built 17 Nov; not yet: slicing at the hits themselves, 32 slices) (p.229-232, 613-614, 621)
- [ ] Knobs on the built-in drums: Decay and Tone as well as Tune (built 17 Nov); not yet: click and drive per drum, a filter and saturator per pad
      (p.558-560, 657-665)
- [x] Automation that moves with its clip, with a lock switch (p.365)
- [x] Automation: record knob moves, lanes on returns and the master, ready-made shapes, curved segments (Alt-drag), automated controls marked, and "Back to automation" after touching one (all built by 18 Nov; not yet: marks on the synth's own knobs) (p.353-365)
- [x] Loop brace you drag (middle moves it, ends resize it, snapping to beats), with start and length fields; insert silence, delete time and duplicate time on the loop's stretch (11 Dec 2026). Not yet: cut time and paste time (p.121-129)

### 3. Bigger pieces
- [ ] Device presets and hot-swap (p.312-314)
- [ ] Groove pool: timing, random and velocity amounts per clip, and commit (p.235-240)
- [x] An LFO device and an envelope follower that move any knob on a track (built 16 Dec 2026 as modulators) (p.667-669)
- [ ] Macro knobs over a track's chain, with randomize and stored variations; then parallel chains (p.332-350)
- [ ] Group tracks (p.278-280)
- [ ] MIDI map mode: click a control, move a hardware knob (p.684-686)
- [ ] Step recording and loop overdub; Capture what was just played (p.292-300)
- [ ] Session View: clip slots, scenes, quantized launching (p.136-148, 241-251). L to XL.
- [ ] Audio tracks: sound files on the timeline, played at their own speed or re-pitched to tempo
      (p.54-55, 178-189). XL; true time-stretching may not be feasible in a browser.
- [ ] Export: selected stretch only, single tracks (stems), normalize (p.86-89)
- [ ] A four-oscillator FM synth (Operator, p.561-582)

### 4. Deeper versions of devices we have
Compressor: RMS mode, sidechain EQ with listen, transfer-curve display (p.407-411). Reverb: size, freeze,
stereo, early reflections (p.484-487). Auto filter: 24 dB slope, drive, stepped synced cutoff (p.392-394).
Beat repeat: repeat-now button, pitch and pitch decay, filter (p.397). Delay: freeze and LFO (p.419). Echo:
separate left and right times, built-in reverb (p.424-428). Chorus: ensemble and vibrato (p.403-404). Phaser
and flanger: doubler, synced LFO, notches (p.475-476). Multiband: per-band solo and thresholds (p.465-466).
Arpeggiator: more styles, retrigger, velocity decay (p.518-521). Scale: editable map (p.525). Velocity:
clip, gate and fixed modes (p.526). Synth: a sound file as a wavetable, random-per-note source, split filter
routing, more unison modes (p.638-648).

### 5. Devices with no counterpart yet
Grain delay (M, p.446), convolution reverb with your own impulse file (S-M, p.450), vocoder (M-L, p.512),
Dynamic Tube (S, p.423), Corpus (L, p.412), Looper (L, needs audio in, p.457), Spectral Resonator and
Spectral Time (XL, p.495-503), Collision and Electric (L each, p.540-556), Sampler (XL, p.583), Tension (XL).

### Not possible or not worth it in a browser
Ableton Link (a page cannot join a local network session), external hardware effects and instruments,
cue/pre-listen outputs, MIDI timecode, video, MPE editing (the synth has no per-note inputs).

---

# Checked again on 25 Nov 2026: what is still missing

A helper re-read this file and the manual's section list (pages 49-690 and 811-856) against the code. Everything
ticked above is confirmed built. Sizes: S = hours, M = a day or two, L = many days. Pages are the manual's.
Fixed the same day and so not listed: fader range in dB, a mix readout, automating sends, phrygian and other scales.

## Arrangement and editing
- Songs longer than 32 bars, more than 8 tracks, duplicating and reordering tracks (51, 113). M
- A loop brace to drag, with start and length fields (121, 848). M
- Cut, paste, duplicate, delete and insert time (128). M
- Clips off the beat; drum clips over 4 bars; snap off; grid shortcuts (123, 128, 854). M
- Start offset and a loop inside a clip, so a short clip repeats when stretched (157-161). M
- Clip name and colour, track colour (156). S
- Linked-track editing (132). M
- Follow and scroll options, fit to height and width, scrubbing (113, 158, 852). S

## Session View and launching
- Clip slots, scenes, launch quantize, stop buttons (135-148). L
- Launch modes, legato, follow actions, clip nudge (241-251). M after the above
- Recording a Session performance into the arrangement (145). M

## Audio
- Audio tracks and audio clips on the timeline (54, 165). L
- Warp markers, warp modes, quantizing audio (177-190). L (stretching exists only for drum pads)
- Clip gain, pitch, reverse, crop, fades and crossfades (123, 166-171). M
- Recording from a microphone or input; monitoring; arming (254, 287-289). L
- Resampling the Studio's own output to a track (259). M
- Comping with take lanes (301-305). L
- Audio to MIDI (232-233). L
- Slicing at the hits themselves; 32 slices (229). M

## MIDI editing and tools
- Fold to rows that hold notes, without a key (197). S
- Stretch notes with markers; crop a clip; deactivate notes (210-211). S each
- Multi-clip editing and focus mode (211-215). M
- Velocity ramps by drawing, velocity range, note-off velocity (204-207). S
- Quantize amount and settings on the page; record quantization (203, 296). S
- Step recording; Capture what was just played (293, 299). M
- Note effects on live keys and in the exported MIDI file (our own limit). M
- MPE per-note editing (217-227). L

## Mixing and routing
- Group tracks (278). M
- Track-to-track routing, before or after effects (259-263). M
- Sends before the fader; returns sending to returns; more than two returns (280). S-M
- Solo on returns; solo-in-place (284). S
- Track delay (286) and delay compensation (328): our limiter and pitch shift make a track late and nothing corrects it. M
- Crossfader (281). S
- Track freeze and flatten (822); would also ease the slow export. M
- A CPU load meter (820). S

## Automation and modulation
- Synth knobs moving on screen while automated, and marked. S
- Stretch and skew a selection of points; simplify (362-363). S-M
- Clip envelopes: modulation that lives in the clip (367-378). L
- LFO, Envelope Follower and Shaper devices that move any knob (667-669). M

## Instruments
- Sampler: its own filter, envelopes, LFO, loop crossfade, warp (615-620). M
- A multisample instrument with key and velocity zones (583-608). L
- An FM synth with four operators (561-582). L
- A drum sampler with per-slot filter and drive (558-560); per-pad filter and drive on our rack. M
- The drum synth set with their own knobs (657-665). M
- Collision, Electric, Tension (540-556, 623-636): physical models, on hold by the owner's decision. L each
- Wavetable: a sound file as a table inside the Studio, a random-per-note source, more unison modes (638-648). M

## Audio effects
No counterpart yet: Grain Delay (446, M), Dynamic Tube (423, S), Hybrid Reverb with your own impulse (448, M),
Vocoder (512, M-L), Corpus (412, L), Looper (457, L), Spectral Resonator (495, L), Spectral Time (499, L),
Align Delay (666, S).
Controls ours lack: Compressor RMS and expand modes, sidechain EQ and listen, curve display (405-410, M); Glue and
Gate sidechain EQ (442-445, S); Limiter lookahead and stereo link (456, S); EQ Eight mid/side and left/right,
oversampling (429-431, M); Reverb size, early reflections, diffusion, chorus, freeze, width (483-487, M); Auto
filter 24 dB slope, more circuits, drive, stepped sweep (392-394, M); Beat repeat pitch, filter, variation (396);
Delay freeze and modes (418); Echo's own reverb, gate, noise, stereo modes (424-428, M); Chorus ensemble and
vibrato (403, S); Phaser-flanger doubler, notches, envelope follower (474-477, M); Multiband per-band solo and
timings (465, M); Shifter LFO, follower, ring mode, delay (490-493, M); Saturator drawable curve (488, S); Redux
jitter and filter (478, S); Spectrum and Tuner options (503-508, S).

## MIDI effects
- Arpeggiator: more styles, retrigger, repeats, velocity decay, transposition steps (517-520). M
- Chord velocity per note (521); Note length on release (522); Random and Pitch extras (523-524); Scale's
  editable map (525); Velocity modes and curve (526). S each
- Envelope MIDI, Expression Control, Shaper MIDI (671-677). M

## Racks, macros, groups
- Instrument and effect racks with parallel chains (332-337). L
- Macro knobs over a chain, randomize, stored variations (346-349). M
- Key, velocity and chain-select zones (338-341). M
- Drum rack: per-pad effect chains, sends inside the rack, the pad overview (342-345). M
- Our limits of 8 effects a track and 4 automation lanes. S

## Browser, files, export
- Device presets, default presets, hot-swap (79, 312-314). M
- Hearing a break, sound, rack or song before loading (77). S
- Collections and tags (68-71). S
- Saving a clip with its devices; template songs; merging one song into another (92-97). S-M each
- Export of a selection or loop only, single tracks (stems), normalize, sample rate and bit depth, dither,
  compressed formats (85-90). M
- MIDI import of a whole multi-track file. S

## Tempo, time signature, groove
- Time signatures other than 4/4, and changes along the song (119, 161). L
- Tempo nudge (177). S
- A groove pool: timing, random and velocity amounts per clip, commit, extract (235-240). M
- Metronome sound and rhythm settings (295). S

## Controllers and mapping
- MIDI map mode (684-686). M; key map mode (689). S; takeover modes (683). S

## Cannot be done in a browser, or out of scope
Push hardware; Link and clock sync; VST and Audio Unit plug-ins; External Instrument and Effect, cue output, audio
and MIDI port setup; Max for Live programming; video; Ableton's cloud, packs and project files; Ableton's own file
formats (only MIDI files move both ways); Ctrl/Cmd+T (the browser keeps it).

## The helper's next ten
1. Audio tracks with audio clips and warping. 2. Session View with scenes. 3. Longer songs, more tracks, a loop
brace and the time commands. 4. Device presets and hot-swap. 5. Racks with macro knobs. 6. Group tracks and delay
compensation. 7. Export of a selection and of stems, with normalize. 8. Groove pool. 9. Sampler filter, envelopes
and LFO; slicing at the hits. 10. LFO and envelope-follower devices, with tempo automation.

**26 Nov 2026:** audio tracks are built as a first version (item 1 of the next ten): clips of sound files, warp by
speed, gain, transpose, start point, and a keep-pitch stretch made once. Still missing from that item: warp markers
and warp modes, clip fades, reverse, recording audio, dragging files from the computer onto a lane.
