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

export const PRESETS: Preset[] = [
  { folder: "Acid", name: "Acid: classic saw", about: "The buzzy one: a saw through a steep, resonant low-pass that every note snaps open." + HOW, state: make(ACID) },
  { folder: "Acid", name: "Acid: hollow square", about: "The same line on a square wave: hollower and woodier, with the squelch sitting higher." + HOW, state: make({ ...ACID, shape: "square", cutoff: 300, resonance: 78, env2Amount: 56 }) },
  { folder: "Acid", name: "Acid: squelch", about: "Filter nearly shut, resonance high, a short hard snap: wet and quacking." + HOW, state: make({ ...ACID, cutoff: 210, resonance: 88, env2Amount: 68, env2D: 140, velAmount: 34 }) },
  { folder: "Acid", name: "Acid: screamer", about: "The squelch pushed through distortion after the filter, so the resonance screams. Loud." + HOW, state: make({ ...ACID, cutoff: 420, resonance: 86, env2Amount: 60, env2D: 320, drive: 35, distOn: true, distType: "soft", distDrive: 62, distMix: 100, volumeDb: -15 }) },
  { folder: "Acid", name: "Acid: deep and dubby", about: "Low, round and slow to close, with echoes every half beat: for slow tempos." + HOW, state: make({ ...ACID, cutoff: 170, resonance: 58, env2Amount: 44, env2D: 620, envR: 120, delayOn: true, delaySync: "beat", delayDiv: "1/2", delayFeedback: 52, delayMix: 28 }) },
  { folder: "Acid", name: "Acid: rubber slides", about: "Every note slides into the next, and the filter follows the keys so high notes stay bright." + HOW, state: make({ ...ACID, glide: 130, glideMode: "always", keyTrack: 60, resonance: 70, env2D: 300 }) },
];
/** The folders, in the order they are first met. */
export const PRESET_FOLDERS: string[] = [...new Set(PRESETS.map((p) => p.folder))];
