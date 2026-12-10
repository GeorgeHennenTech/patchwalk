// Presets that come with the synth: whole sounds, in folders, loaded from the "Presets" bar under the synth.
// Every one is our own settings on our own synth. Where a preset follows a well-known kind of sound, its
// `about` says what it is aiming at and where our synth differs; nothing here is a copy of a maker's preset.
import { INITIAL, type SynthState } from "./params";
import { clean } from "./patches";

export interface Preset { folder: string; name: string; /** what it is and how to play it */ about: string; state: SynthState }

const make = (over: Partial<SynthState>): SynthState => clean({ ...INITIAL, ...over });

// The acid bass line: one oscillator, a steep resonant low-pass, an envelope that only falls, opening the
// filter on every note; one note at a time, a slide when notes overlap, and harder notes louder and brighter.
// That list of ingredients is general knowledge written from memory: no text in the library describes the
// instrument yet, so the numbers below are our own starting points, not measurements of one.
const ACID: Partial<SynthState> = {
  shape: "saw", volumeDb: -10,
  filterOn: true, filterType: "low", slope: "24", cutoff: 340, resonance: 74, drive: 22, keyTrack: 0,
  envA: 0, envD: 1600, envS: 82, envR: 45, envBend: "eased",
  env2A: 0, env2D: 230, env2S: 0, env2R: 60, env2Bend: "eased", env2Dest: "cutoff", env2Amount: 52,
  velDest: "cutoff", velAmount: 26,
  matrix: [{ source: "vel", dest: "noteLevel", amount: 85, way: "up" }],
  voiceMode: "mono", legato: "on", glide: 60, glideMode: "legato",
  macro1Name: "Cutoff", macro1Dest1: "cutoff", macro1Amt1: 45,
  macro2Name: "Resonance", macro2Dest1: "resonance", macro2Amt1: 24,
  macro3Name: "Env mod", macro3Dest1: "env2Amount", macro3Amt1: 40,
  macro4Name: "Decay", macro4Dest1: "env2D", macro4Amt1: 40,
};
const HOW = " One note at a time: overlap two notes to slide between them, and play harder for an accent (louder and brighter). The four macros are the knobs you ride: Cutoff, Resonance, Env mod, Decay.";

/** One macro's fields: its name and up to three places it pushes, each with an amount (percent of that knob's travel). */
const mac = (n: 1 | 2 | 3 | 4, name: string, ...slots: [string, number][]): Partial<SynthState> => ({
  [`macro${n}Name`]: name,
  ...Object.fromEntries([0, 1, 2].flatMap((i) => [[`macro${n}Dest${i + 1}`, slots[i]?.[0] ?? "none"], [`macro${n}Amt${i + 1}`, slots[i]?.[1] ?? 50]])),
} as Partial<SynthState>);
const MONO: Partial<SynthState> = { voiceMode: "mono", legato: "on", glide: 50, glideMode: "legato" };

const SUB: Partial<SynthState> = {
  shape: "sine", octave: -2, volumeDb: -8, envA: 4, envD: 300, envS: 100, envR: 90,
  distOn: true, distType: "soft", distDrive: 0, distMix: 100,
  ...mac(1, "Drive", ["distDrive", 60]), ...mac(2, "Glide", ["glide", 20]), ...mac(3, "Release", ["envR", 20]), ...mac(4, "Attack", ["envA", 4]),
};
const SUB_HOW = " The four macros: Drive (adds harmonics), Glide, Release, Attack.";
const REESE: Partial<SynthState> = {
  shape: "saw", octave: -1, bOn: true, bShape: "saw", bOctave: -1, bLevelDb: 0, volumeDb: -14,
  subOn: true, subOctave: -2, subLevelDb: -8, subFilter: false,
  filterOn: true, filterType: "low", slope: "24", cutoff: 900, resonance: 14,
  envA: 6, envR: 140, ...MONO,
  distOn: true, distType: "soft", distDrive: 0, distMix: 100,
  ...mac(1, "Detune", ["bFine", 10], ["fine", -10]), ...mac(2, "Cutoff", ["cutoff", 40]), ...mac(3, "Drive", ["distDrive", 60]), ...mac(4, "Width", ["aPan", -25], ["bPan", 25]),
};
const REESE_HOW = " A plain sine sub sits an octave below and skips the filter, so the low end stays steady. One note at a time; overlap two keys to slide. The four macros: Detune (how fast it beats), Cutoff, Drive, Width.";
const WOBBLE: Partial<SynthState> = {
  shape: "saw", octave: -1, voices: 3, detune: 16, spread: 40, volumeDb: -14,
  subOn: true, subOctave: -2, subLevelDb: -8, subFilter: false,
  filterOn: true, filterType: "low", slope: "24", cutoff: 160, resonance: 44, drive: 15,
  envA: 4, envR: 120, ...MONO,
  lfo1Dest: "cutoff", lfo1Shape: "sine", lfo1Sync: "beat", lfo1Div: "1/2", lfo1Amount: 62, lfo1Way: "up", lfo1Trig: "free",
  distOn: true, distType: "soft", distDrive: 0, distMix: 100,
  ...mac(1, "Depth", ["lfo1Amount", 30]), ...mac(2, "Cutoff", ["cutoff", 30]), ...mac(3, "Resonance", ["resonance", 40]), ...mac(4, "Drive", ["distDrive", 60]),
};
const WOB_HOW = " It follows the tempo. A plain sub underneath skips the filter. For another speed, change the LFO 1 length menu. The four macros: Depth, Cutoff, Resonance, Drive.";
const TALK: Partial<SynthState> = {
  table: "fm2", position: 30, octave: -1, volumeDb: -15,
  subOn: true, subOctave: -2, subLevelDb: -9, subFilter: false,
  filterOn: true, filterType: "throat", vowel: 40, resonance: 35, growl: 30, formantShift: -5, vowelMix: 100,
  envA: 4, envR: 120, ...MONO,
  lfo1Dest: "position", lfo1Shape: "triangle", lfo1Sync: "beat", lfo1Div: "1/2", lfo1Amount: 60, lfo1Trig: "free",
  lfo2Dest: "vowel", lfo2Shape: "sine", lfo2Sync: "beat", lfo2Div: "1/3", lfo2Amount: 70, lfo2Trig: "free",
  env2Dest: "formantShift", env2Amount: 25, env2A: 1, env2D: 180, env2S: 0,
  distOn: true, distType: "soft", distDrive: 35, distMix: 60,
  compOn: true, compThreshold: -18, compRatio: 4, compAttack: 10, compRelease: 120,
  ...mac(1, "Talk", ["lfo2Amount", 30], ["resonance", 25]), ...mac(2, "Vowel", ["vowel", 50]), ...mac(3, "Size", ["formantShift", -40]), ...mac(4, "Drive", ["distDrive", 50]),
};
const TALK_HOW = " One note at a time, with a plain sub underneath that skips the filter. It follows the tempo. The four macros: Talk (more movement, sharper peaks), Vowel, Size (a bigger throat), Drive.";
const YOI: Partial<SynthState> = {
  ...TALK, table: "none", shape: "saw", filterType: "vowel", growl: 0, resonance: 42, vowel: 8, formantShift: 0,
  lfo1Dest: "none", env2Dest: "none",
  lfo2Dest: "vowel", lfo2Shape: "saw", lfo2Sync: "beat", lfo2Div: "1", lfo2Amount: 85, lfo2Way: "up", lfo2Trig: "free",
  distDrive: 30,
  ...mac(1, "Yoi", ["lfo2Amount", 15], ["resonance", 25]), ...mac(2, "Vowel", ["vowel", 50]), ...mac(3, "Size", ["formantShift", -40]), ...mac(4, "Drive", ["distDrive", 50]),
};
const YOI_HOW = " One note at a time, with a plain sub underneath that skips the filter. It follows the tempo; for another speed, change the LFO 2 length menu. The four macros: Yoi (a wider, sharper sweep), Vowel (where it starts), Size (a bigger throat), Drive.";
const BOOM: Partial<SynthState> = {
  shape: "sine", octave: -2, volumeDb: -9, ...MONO, glide: 0,
  envA: 1, envD: 2600, envS: 0, envR: 400, envBend: "eased",
  env2Dest: "aPitchWide", env2Amount: 22, env2A: 1, env2D: 55, env2S: 0, env2Bend: "eased",
  distOn: true, distType: "soft", distDrive: 0, distMix: 100,
  ...mac(1, "Decay", ["envD", 40]), ...mac(2, "Drop", ["env2Amount", 20]), ...mac(3, "Drive", ["distDrive", 60]), ...mac(4, "Glide", ["glide", 15]),
};
const BOOM_HOW = " Play it low, one note at a time. The four macros: Decay (how long it rings), Drop (how far the pitch falls), Drive, Glide.";

export const PRESETS: Preset[] = [
  { folder: "Acid", name: "Acid: classic saw", about: "The buzzy one: a saw through a steep, resonant low-pass that every note snaps open." + HOW, state: make(ACID) },
  { folder: "Acid", name: "Acid: hollow square", about: "The same line on a square wave: hollower and woodier, with the squelch sitting higher." + HOW, state: make({ ...ACID, shape: "square", cutoff: 300, resonance: 78, env2Amount: 56 }) },
  { folder: "Acid", name: "Acid: squelch", about: "Filter nearly shut, resonance high, a short hard snap: wet and quacking." + HOW, state: make({ ...ACID, cutoff: 210, resonance: 88, env2Amount: 68, env2D: 140, velAmount: 34 }) },
  { folder: "Acid", name: "Acid: screamer", about: "The squelch pushed through distortion after the filter, so the resonance screams. Loud." + HOW, state: make({ ...ACID, cutoff: 420, resonance: 86, env2Amount: 60, env2D: 320, drive: 35, distOn: true, distType: "soft", distDrive: 62, distMix: 100, volumeDb: -15 }) },
  { folder: "Acid", name: "Acid: deep and dubby", about: "Low, round and slow to close, with echoes every half beat: for slow tempos." + HOW, state: make({ ...ACID, cutoff: 170, resonance: 58, env2Amount: 44, env2D: 620, envR: 120, delayOn: true, delaySync: "beat", delayDiv: "1/2", delayFeedback: 52, delayMix: 28 }) },
  { folder: "Acid", name: "Acid: rubber slides", about: "Every note slides into the next, and the filter follows the keys so high notes stay bright." + HOW, state: make({ ...ACID, glide: 130, glideMode: "always", keyTrack: 60, resonance: 70, env2D: 300 }) },

  // ---- Sub: the lowest octave, plain on purpose. Played around the middle of the keyboard they sit near 65 Hz. ----
  { folder: "Sub", name: "Sub: clean sine", about: "A plain sine two octaves down: the floor under another sound. Nothing to hear on small speakers, by design." + SUB_HOW, state: make({ ...SUB }) },
  { folder: "Sub", name: "Sub: with harmonics", about: "The same sine pushed gently into a soft clip, so a little of it reaches small speakers. The Drive macro sets how much." + SUB_HOW, state: make({ ...SUB, distDrive: 45, filterOn: true, filterType: "low", slope: "24", cutoff: 500, volumeDb: -10 }) },
  { folder: "Sub", name: "Sub: sliding", about: "One note at a time, and every note slides into the next. Overlap the keys for a smooth line." + SUB_HOW, state: make({ ...SUB, ...MONO, glide: 180, glideMode: "always" }) },
  { folder: "Sub", name: "Sub: triangle thump", about: "A triangle with a small, quick fall in pitch at the start of each note, so the note has a front edge." + SUB_HOW, state: make({ ...SUB, shape: "triangle", env2Dest: "aPitchWide", env2Amount: 8, env2A: 1, env2D: 40, env2S: 0 }) },

  // ---- Reese: two saws a few cents apart, beating against each other. ----
  { folder: "Reese", name: "Reese: gentle", about: "Two saws a few cents apart: a slow, dark churn." + REESE_HOW, state: make({ ...REESE, fine: -6, bFine: 6 }) },
  { folder: "Reese", name: "Reese: wide", about: "Further apart and pushed to the two sides, with a little chorus. The clean sub underneath stays in the middle." + REESE_HOW, state: make({ ...REESE, fine: -16, bFine: 16, aPan: -35, bPan: 35, chorusOn: true, chorusRate: 0.4, chorusDepth: 30, chorusMix: 25 }) },
  { folder: "Reese", name: "Reese: filtered and moving", about: "A slow LFO opens and closes the filter over about seven seconds, with some resonance, so held notes never sit still." + REESE_HOW, state: make({ ...REESE, cutoff: 600, resonance: 32, lfo1Dest: "cutoff", lfo1Rate: 0.15, lfo1Shape: "sine", lfo1Amount: 22, lfo1Trig: "free" }) },
  { folder: "Reese", name: "Reese: dirty", about: "The beating pair through a soft clip after the filter: thicker and angrier. Loud." + REESE_HOW, state: make({ ...REESE, cutoff: 1400, distDrive: 55, volumeDb: -14 }) },
  { folder: "Reese", name: "Reese: seven voices", about: "One saw as seven detuned voices spread across the two sides, in place of the pair: a wall instead of a churn." + REESE_HOW, state: make({ ...REESE, bOn: false, fine: 0, voices: 7, detune: 32, spread: 70, macro1Dest1: "detune", macro1Amt1: 30, macro1Dest2: "none", macro4Dest1: "spread", macro4Amt1: 30, macro4Dest2: "none" }) },

  // ---- Wobble: an LFO opening a low-pass, in time with the song. ----
  { folder: "Wobble", name: "Wobble: quarter notes", about: "One open-and-close of the filter every beat." + WOB_HOW, state: make({ ...WOBBLE, lfo1Div: "1" }) },
  { folder: "Wobble", name: "Wobble: eighths", about: "Two wobbles a beat." + WOB_HOW, state: make({ ...WOBBLE, lfo1Div: "1/2" }) },
  { folder: "Wobble", name: "Wobble: triplets", about: "Three wobbles a beat: the rolling one." + WOB_HOW, state: make({ ...WOBBLE, lfo1Div: "1/3" }) },
  { folder: "Wobble", name: "Wobble: sixteenth chop", about: "Four a beat with a falling saw shape, so each one snaps open and closes: more of a chop than a wobble." + WOB_HOW, state: make({ ...WOBBLE, lfo1Div: "1/4", lfo1Shape: "saw", resonance: 38 }) },
  { folder: "Wobble", name: "Wobble: free, with a speed macro", about: "Not tied to the tempo: the first macro, Speed, takes the wobble from slow to fast, so you can ride it through a phrase. The other macros: Depth, Cutoff, Resonance.", state: make({ ...WOBBLE, lfo1Sync: "hz", lfo1Rate: 2, ...mac(1, "Speed", ["lfo1Rate", 35]), ...mac(4, "Depth", ["lfo1Amount", 30]) }) },

  // ---- Talking and growl: the vowel filters, moved by two sources at different speeds. ----
  { folder: "Talking and growl", name: "Talk: two mouths", about: "A moving wavetable through the Throat filter. One LFO sweeps the wavetable every half beat, another moves the vowel three times a beat, and each note opens with a quick wow. The two speeds never line up for long, which is what makes it talk." + TALK_HOW, state: make({ ...TALK }) },
  { folder: "Talking and growl", name: "Growl: FM throat", about: "The second oscillator shakes the first (FM), an LFO moves how hard twice a beat, and the Throat filter with Growl up chews the result." + TALK_HOW, state: make({ ...TALK, table: "none", shape: "sine", fmAmount: 28, bShape: "sine", bOctave: 0, lfo1Dest: "fmAmount", lfo1Amount: 45, lfo1Div: "1/2", growl: 60, resonance: 30 }) },
  { folder: "Talking and growl", name: "Growl: folded", about: "A sine folded back on itself (the Fold warp), with an LFO moving the amount of folding, into the Throat filter." + TALK_HOW, state: make({ ...TALK, table: "none", shape: "sine", warp: "fold", warpAmount: 35, lfo1Dest: "warpAmount", lfo1Amount: 55, lfo1Div: "1/2", growl: 45 }) },
  { folder: "Talking and growl", name: "Talk: vowel pad on the wheel", about: "The Vowel pad filter with the mod wheel moving the vowel from the back of the mouth to the front, and a slow LFO opening and closing the mouth. Made to be played by hand: move the wheel." + TALK_HOW, state: make({ ...TALK, filterType: "vowelpad", growl: 0, vowel: 15, vowelY: 50, resonance: 35, wheelDest: "vowel", wheelAmount: 80, lfo1Dest: "vowelY", lfo1Sync: "hz", lfo1Rate: 0.6, lfo1Amount: 50, lfo2Dest: "none", env2Dest: "none" }) },
  { folder: "Talking and growl", name: "Growl: snarl", about: "The Circuit fold warp for grit, narrow vowel peaks that pick out single harmonics, and an LFO sliding all the peaks up and down three times a beat." + TALK_HOW, state: make({ ...TALK, table: "none", shape: "saw", warp: "diode", warpAmount: 45, filterType: "vowel", growl: 0, resonance: 68, vowel: 55, lfo1Dest: "none", lfo2Dest: "formantShift", lfo2Amount: 40, lfo2Div: "1/3", distDrive: 45 }) },

  // ---- Yoi: the vowel swept from one end to the other, per beat or per note. ----
  { folder: "Yoi", name: "Yoi: on the beat", about: "The Vowel filter swept from one end of A E I O U to the other once a beat, then snapping back: a yoi on every beat." + YOI_HOW, state: make({ ...YOI, lfo2Div: "1" }) },
  { folder: "Yoi", name: "Yoi: eighths", about: "The same sweep twice a beat: a faster, chattier yoi." + YOI_HOW, state: make({ ...YOI, lfo2Div: "1/2" }) },
  { folder: "Yoi", name: "Yoi: triplet roll", about: "Three sweeps a beat with a triangle shape, so the vowel goes there and back: a rolling yoi-oi-oi." + YOI_HOW, state: make({ ...YOI, lfo2Div: "1/3", lfo2Shape: "triangle", lfo2Way: "both", vowel: 50, lfo2Amount: 80 }) },
  { folder: "Yoi", name: "Yoi: one per note", about: "No LFO: an envelope sweeps the vowel once each time you press a key, so you place every yoi yourself. Play short notes for quick ones, and harder for a bigger sweep. The Yoi macro sets how far the sweep goes.", state: make({ ...YOI, lfo2Dest: "none", env2Dest: "vowel", env2Amount: 85, env2A: 1, env2D: 280, env2S: 0, velDest: "resonance", velAmount: 25, ...mac(1, "Yoi", ["env2Amount", 20], ["resonance", 20]), ...mac(4, "Length", ["env2D", 30]) }) },
  { folder: "Yoi", name: "Yoi: big throat", about: "The sweep through the Throat filter with Growl, and every note opens with the whole throat sliding down: heavier and lower in the mouth." + YOI_HOW, state: make({ ...YOI, filterType: "throat", growl: 35, formantShift: -6, resonance: 36, env2Dest: "formantShift", env2Amount: 30, env2A: 1, env2D: 200, env2S: 0, distDrive: 40 }) },
  { folder: "Yoi", name: "Yoi: high voice", about: "The sweep on a woman's measured vowels, with three detuned voices: a brighter, thinner yoi that sits above a bass." + YOI_HOW, state: make({ ...YOI, voiceType: "woman", voices: 3, detune: 14, spread: 50, lfo2Div: "1/2", resonance: 46 }) },
  { folder: "Yoi", name: "Yoi: by hand, on the wheel", about: "No LFO: the mod wheel moves the vowel, so you shape each yoi yourself while a note sounds. Push the wheel up and let it back. The Vowel macro does the same from the screen.", state: make({ ...YOI, lfo2Dest: "none", wheelDest: "vowel", wheelAmount: 90, ...mac(1, "Sharp", ["resonance", 40]) }) },

  // ---- 808-style: a long sine that starts high and falls onto its note. ----
  { folder: "808-style", name: "808-style: long boom", about: "A sine that starts high and falls onto its note in about a twentieth of a second, then rings for seconds." + BOOM_HOW, state: make({ ...BOOM }) },
  { folder: "808-style", name: "808-style: short punch", about: "The same hit ringing for about half a second: for busy lines." + BOOM_HOW, state: make({ ...BOOM, envD: 600, envR: 150 }) },
  { folder: "808-style", name: "808-style: sliding", about: "Every note slides into the next. Overlap the keys and the fall in pitch does not start again, so a line glides." + BOOM_HOW, state: make({ ...BOOM, glide: 140, glideMode: "always" }) },
  { folder: "808-style", name: "808-style: distorted", about: "Pushed into a soft clip, so harmonics carry it on small speakers. Loud." + BOOM_HOW, state: make({ ...BOOM, distDrive: 58, filterOn: true, filterType: "low", slope: "12", cutoff: 2200, volumeDb: -13 }) },
  { folder: "808-style", name: "808-style: knock", about: "A bigger, faster fall in pitch and a hard clip: more knock at the front, shorter ring." + BOOM_HOW, state: make({ ...BOOM, env2Amount: 42, env2D: 30, envD: 1100, distType: "hard", distDrive: 35, volumeDb: -13 }) },

  // ---- Dub and atmosphere ----
  { folder: "Dub and atmosphere", name: "Dub: chord stab", about: "A short, filtered stab made to be played as chords into echoes that repeat every half beat. Macros: Echo, Feedback, Cutoff, Space.", state: make({ shape: "saw", bOn: true, bShape: "square", bLevelDb: -8, bFine: 7, volumeDb: -14, filterOn: true, filterType: "low", slope: "12", cutoff: 700, resonance: 22, envA: 2, envD: 320, envS: 0, envR: 220, env2Dest: "cutoff", env2Amount: 38, env2A: 1, env2D: 260, env2S: 0, delayOn: true, delaySync: "beat", delayDiv: "1/2", delayFeedback: 58, delayMix: 38, reverbOn: true, reverbSize: 2.5, reverbMix: 18, ...mac(1, "Echo", ["delayMix", 40]), ...mac(2, "Feedback", ["delayFeedback", 30]), ...mac(3, "Cutoff", ["cutoff", 35]), ...mac(4, "Space", ["reverbMix", 40]) }) },
  { folder: "Dub and atmosphere", name: "Dub: siren", about: "A high tone whose pitch an LFO swings up and down, into echoes. Hold a note and ride the macros: Speed, Depth, Echo, Tone.", state: make({ shape: "square", octave: 1, volumeDb: -18, ...MONO, filterOn: true, filterType: "low", slope: "12", cutoff: 3000, envA: 5, envR: 200, lfo1Dest: "fine", lfo1Shape: "triangle", lfo1Rate: 4, lfo1Amount: 35, lfo1Trig: "free", delayOn: true, delaySync: "beat", delayDiv: "1/2", delayFeedback: 62, delayMix: 40, ...mac(1, "Speed", ["lfo1Rate", 40]), ...mac(2, "Depth", ["lfo1Amount", 40]), ...mac(3, "Echo", ["delayMix", 40]), ...mac(4, "Tone", ["cutoff", 30]) }) },
  { folder: "Dub and atmosphere", name: "Atmosphere: soft pad", about: "Two wavetables drifting at different slow speeds, a slow rise and a long tail, in a big room. Play chords and hold them. Macros: Brightness, Drift, Space, Attack.", state: make({ table: "tilt", position: 30, bOn: true, bTable: "organ", bPosition: 40, bLevelDb: -6, bFine: 5, voices: 3, detune: 14, spread: 60, volumeDb: -16, filterOn: true, filterType: "low", slope: "12", cutoff: 2400, envA: 900, envD: 1500, envS: 80, envR: 2200, lfo1Dest: "position", lfo1Rate: 0.07, lfo1Amount: 40, lfo1Trig: "free", lfo2Dest: "bPosition", lfo2Rate: 0.11, lfo2Shape: "sine", lfo2Amount: 40, lfo2Trig: "free", chorusOn: true, chorusRate: 0.3, chorusDepth: 40, chorusMix: 35, reverbOn: true, reverbSize: 4.5, reverbMix: 38, ...mac(1, "Brightness", ["cutoff", 35]), ...mac(2, "Drift", ["lfo1Amount", 40], ["lfo2Amount", 40]), ...mac(3, "Space", ["reverbMix", 40]), ...mac(4, "Attack", ["envA", 40]) }) },
  { folder: "Dub and atmosphere", name: "Atmosphere: choir-ish pad", about: "Five detuned saws through the Vowel pad filter set to a woman's voice, with the vowel drifting slowly: something like a choir holding a note. It is a filter, not a recording of singers. Macros: Vowel, Mouth, Space, Attack.", state: make({ shape: "saw", voices: 5, detune: 20, spread: 70, volumeDb: -15, filterOn: true, filterType: "vowelpad", voiceType: "woman", vowel: 30, vowelY: 70, resonance: 24, envA: 700, envD: 1500, envS: 85, envR: 1800, lfo1Dest: "vowel", lfo1Rate: 0.09, lfo1Amount: 28, lfo1Trig: "free", reverbOn: true, reverbSize: 5, reverbMix: 40, ...mac(1, "Vowel", ["vowel", 50]), ...mac(2, "Mouth", ["vowelY", -50]), ...mac(3, "Space", ["reverbMix", 40]), ...mac(4, "Attack", ["envA", 40]) }) },
  { folder: "Dub and atmosphere", name: "Atmosphere: drone", about: "Three oscillators an octave and a fifth apart, each moved by its own very slow LFO at speeds that do not line up, so a held note keeps changing for minutes. Hold one low note. Macros: Brightness, Movement, Space, Grit.", state: make({ table: "scatter", position: 40, octave: -1, bOn: true, bTable: "glass", bPosition: 30, bSemitone: 7, bLevelDb: -10, bPan: 40, cOn: true, cTable: "sinefold", cPosition: 20, cOctave: -2, cLevelDb: -6, cPan: -40, volumeDb: -17, filterOn: true, filterType: "low", slope: "12", cutoff: 1100, resonance: 18, envA: 2000, envD: 2000, envS: 100, envR: 4000, lfo1Dest: "position", lfo1Rate: 0.05, lfo1Amount: 60, lfo1Trig: "free", lfo2Dest: "cutoff", lfo2Rate: 0.083, lfo2Shape: "sine", lfo2Amount: 18, lfo2Trig: "free", lfo3Dest: "cPosition", lfo3Rate: 0.13, lfo3Shape: "triangle", lfo3Amount: 60, lfo3Trig: "free", reverbOn: true, reverbSize: 6, reverbMix: 42, distOn: true, distType: "soft", distDrive: 0, ...mac(1, "Brightness", ["cutoff", 35]), ...mac(2, "Movement", ["lfo1Amount", 40], ["lfo3Amount", 40]), ...mac(3, "Space", ["reverbMix", 40]), ...mac(4, "Grit", ["distDrive", 50]) }) },
  { folder: "Dub and atmosphere", name: "Atmosphere: water drops", about: "A very short burst of noise rings a sharp band-pass filter, which sounds like a drop; the key you press sets how high it is. Play single short notes, scattered, into the echoes. Macros: Ring, Size, Echo, Space.", state: make({ aOn: false, noiseOn: true, noiseType: "white", noiseLevelDb: 0, volumeDb: 0, compOn: true, compThreshold: 0, compRatio: 1, compMakeup: 18, filterOn: true, filterType: "band", slope: "24", cutoff: 1300, resonance: 90, keyDest: "cutoff", keyAmount: 40, envA: 1, envD: 70, envS: 0, envR: 70, env2Dest: "cutoff", env2Amount: 14, env2A: 1, env2D: 90, env2S: 0, delayOn: true, delaySync: "beat", delayDiv: "1/3", delayFeedback: 45, delayMix: 30, reverbOn: true, reverbSize: 3, reverbMix: 30, ...mac(1, "Ring", ["resonance", 10], ["envD", 4]), ...mac(2, "Size", ["cutoff", -25]), ...mac(3, "Echo", ["delayMix", 40]), ...mac(4, "Space", ["reverbMix", 40]) }) },
  { folder: "Dub and atmosphere", name: "Atmosphere: wind and sea", about: "Filtered noise with one slow LFO on the filter and a slower one on the level, so it swells and falls like wind or surf. Hold any key. Macros: Tone (dark to bright), Swell, Whistle, Space.", state: make({ aOn: false, noiseOn: true, noiseType: "pink", noiseLevelDb: -6, volumeDb: -12, filterOn: true, filterType: "low", slope: "24", cutoff: 500, resonance: 18, envA: 1500, envD: 1000, envS: 100, envR: 3000, lfo1Dest: "cutoff", lfo1Rate: 0.08, lfo1Amount: 40, lfo1Trig: "free", lfo2Dest: "noiseLevelDb", lfo2Rate: 0.05, lfo2Shape: "sine", lfo2Amount: 35, lfo2Trig: "free", reverbOn: true, reverbSize: 4, reverbMix: 30, ...mac(1, "Tone", ["cutoff", 35]), ...mac(2, "Swell", ["lfo1Amount", 40], ["lfo2Amount", 40]), ...mac(3, "Whistle", ["resonance", 60]), ...mac(4, "Space", ["reverbMix", 40]) }) },
];
/** The folders, in the order they are first met. */
export const PRESET_FOLDERS: string[] = [...new Set(PRESETS.map((p) => p.folder))];
