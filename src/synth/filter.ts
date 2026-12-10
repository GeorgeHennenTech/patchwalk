// The practice synth's filter, as pure maths. The audio engine builds its filter from `filterStages`, and the
// filter-curve drawing is computed from the same stages, so what is drawn is what is heard.
import type { SynthState } from "./params";
import { FIVE, PAD, peakGainsDb, vowelPeaks, vowelsOf, type VowelId, type VowelStudy } from "./vowels";

/** The types that work on one cutoff. Filter 1 also has the vowel types (further down). */
export type FilterType = SynthState["filter2Type"];
/** The vowel family: three peaks placed for a vowel, in place of one cutoff. */
export const isVowel = (type: SynthState["filterType"]): type is "vowel" | "vowelpad" | "throat" => type === "vowel" || type === "vowelpad" || type === "throat";
/** The two of them whose peaks sit side by side (Throat's are one after another). */
const isBank = (type: SynthState["filterType"]) => type === "vowel" || type === "vowelpad";

/** Key tracking pivots on middle C: that key always gets exactly the set cutoff. */
export const KEYTRACK_NOTE = 60;
const FLAT_Q = Math.SQRT1_2; // no peak and no sag at the cutoff
const MAX_Q = 40;

/** Resonance (0..100%) as the filter's Q: from flat to a tall, narrow peak. */
export const resonanceQ = (resonance: number) => FLAT_Q * (MAX_Q / FLAT_Q) ** (Math.min(100, Math.max(0, resonance)) / 100);

/** The cutoff actually used for a key, after key tracking. `note` null means "no key yet": the set cutoff. */
export function effectiveCutoff(s: Pick<SynthState, "cutoff" | "keyTrack">, note: number | null, sampleRate = 48000): number {
  const follow = note === null ? 1 : 2 ** (((note - KEYTRACK_NOTE) / 12) * (s.keyTrack / 100));
  return Math.min(Math.min(20000, sampleRate * 0.45), Math.max(20, s.cutoff * follow));
}

/**
 * Level trim that goes with resonance on the low-pass and high-pass types: as the peak grows, the rest is
 * turned down, so a resonant sweep does not simply get louder. This is why high resonance "thins the body".
 */
export function resonanceTrim(s: Pick<SynthState, "filterOn" | "filterType" | "resonance">): number {
  if (!s.filterOn || (s.filterType !== "low" && s.filterType !== "high")) return 1;
  return (resonanceQ(s.resonance) / FLAT_Q) ** -0.5;
}

export interface Stage {
  type: "lowpass" | "highpass" | "bandpass" | "notch" | "allpass" | "peaking" | "highshelf";
  hz: number;
  /** Plain (linear) Q. */
  q: number;
  /** Peak and shelf only: how far the band is lifted (peak) or the top is turned down (shelf), in dB. */
  gainDb?: number;
}

const NODE_TYPE = { low: "lowpass", high: "highpass", band: "bandpass", notch: "notch", peak: "peaking", shelf: "highshelf" } as const;
/** The peak type is a bump this wide (Q); its height comes from the resonance knob. */
const PEAK_Q = 3;
/** Peak and shelf: the resonance knob sets the size, up to this many dB (a lift for peak, a cut for shelf). */
export const SHAPE_MAX_DB = 24;

/** One stage for a type, cutoff and resonance. For peak and shelf the resonance knob is "how much". */
function stageFor(kind: FilterType, hz: number, resonance: number, q = resonanceQ(resonance)): Stage {
  const amount = (Math.min(100, Math.max(0, resonance)) / 100) * SHAPE_MAX_DB;
  if (kind === "peak") return { type: "peaking", hz, q: PEAK_Q, gainDb: amount };
  if (kind === "shelf") return { type: "highshelf", hz, q: FLAT_Q, gainDb: -amount };
  return { type: NODE_TYPE[kind], hz, q };
}

/**
 * A stage that changes nothing at all: a peak of no height. (An all-pass stage also keeps every level, but
 * it shifts each harmonic's timing by a different amount, which bent the flat parts of a saw or square
 * even with the filter switched off.)
 */
export const throughStage = (hz: number): Stage => ({ type: "peaking", hz, q: FLAT_Q, gainDb: 0 });
export const isThrough = (stage: Stage) => stage.type === "allpass" || (stage.type === "peaking" && !stage.gainDb);

/**
 * The filter as two stages in a row. Each stage is 12 dB per octave. The gentle slope uses one and leaves the
 * other as a pass-everything stage; the steep slope uses both. A switched-off filter is two pass-everything stages.
 */
export function filterStages(s: SynthState, note: number | null, sampleRate = 48000): [Stage, Stage] {
  const hz = effectiveCutoff(s, note, sampleRate);
  const through = throughStage(hz);
  if (!s.filterOn || isVowel(s.filterType)) return [through, through];
  const stage = stageFor(s.filterType, hz, s.resonance);
  if (s.slope === "12") return [stage, through];
  // Steep: for low-pass and high-pass the first stage stays flat and the second carries the resonance.
  // A peak or a shelf is a size, not a slope: one stage carries all of it, or "steep" would double it.
  const first = s.filterType === "low" || s.filterType === "high" ? stageFor(s.filterType, hz, s.resonance, FLAT_Q) : s.filterType === "peak" || s.filterType === "shelf" ? through : stage;
  return [first, stage];
}

/** The second filter: one stage, its own type, cutoff and resonance. Pass-everything when it is off. */
export function filter2Stage(s: SynthState, sampleRate = 48000): Stage {
  const hz = Math.min(Math.min(20000, sampleRate * 0.45), Math.max(20, s.cutoff2));
  return s.filter2On ? stageFor(s.filter2Type, hz, s.resonance2) : throughStage(hz);
}

// ---- Vowel types: a bank of peaks side by side ------------------------------------------------------------
//
// A vowel is told apart mostly by where its first peaks ("formants") sit. The places, and how loud each peak
// is, are measurements from two studies in the library (see `vowels.ts`, where they were checked against the
// pages). The learner chooses the study, the voice (man, woman, child) and how many vowels the knob walks.
// Our own choices, not from a source: how wide each peak is, that neighbouring peaks are turned over, the
// make-up level, and the level of a fourth peak.
/** Each peak's width in Hz with Resonance at 20% (ours). */
const PEAK_WIDTH = [70, 100, 150, 200];
/** Neighbouring peaks are turned over in turn, so that they do not cancel in the gaps between them (ours). */
const PEAK_SIGN = [1, -1, 1, -1];
/** Louder by this much, because a few narrow peaks let far less through than the whole sound (ours). */
const VOWEL_MAKEUP = 4;
/** The bank always has this many peaks; a vowel measured with fewer leaves the rest silent. */
export const PEAKS = 4;

type VowelSettings = Pick<SynthState, "filterType" | "vowel" | "vowelY"> & Partial<Pick<SynthState, "voiceType" | "vowelStudy" | "vowelLine">>;
const studyOf = (s: VowelSettings): VowelStudy => s.vowelStudy ?? "1952";
/** The line the Vowel knob walks: A E I O U, or every vowel the chosen study measured, in its table's order. */
export const vowelLineOf = (s: VowelSettings): readonly VowelId[] => (s.vowelLine === "all" ? vowelsOf(studyOf(s)) : FIVE);
/** Which measured vowels the settings sit between, and how much of each (the shares add up to 1). */
export function vowelBlend(s: VowelSettings): { id: VowelId; share: number }[] {
  const x = Math.min(100, Math.max(0, s.vowel)) / 100;
  if (s.filterType === "vowelpad") {
    // Back to front along the bottom of each pair; closed mouth ("who'd", "heed") to open mouth ("hod", "had").
    const y = Math.min(100, Math.max(0, s.vowelY)) / 100;
    return [{ id: PAD.closedBack, share: (1 - x) * (1 - y) }, { id: PAD.closedFront, share: x * (1 - y) }, { id: PAD.openBack, share: (1 - x) * y }, { id: PAD.openFront, share: x * y }];
  }
  const line = vowelLineOf(s), at = x * (line.length - 1), i = Math.min(line.length - 2, Math.floor(at));
  return [{ id: line[i]!, share: 1 - (at - i) }, { id: line[i + 1]!, share: at - i }];
}
/** The vowel the settings are on ("head"), or the two they are between ("between head and heed"). */
export function vowelWord(s: VowelSettings): string {
  const [a, b] = vowelBlend(s).filter((v) => v.share > 0.005).sort((p, q) => q.share - p.share);
  return !a ? "" : !b || a.share >= 0.8 ? `"${a.id}"` : `between "${a.id}" and "${b.id}"`;
}
/** The peak places for the settings, before the shift: three or four. Places are blended as ratios (musical distance). */
export function vowelPlaces(s: VowelSettings): number[] {
  const study = studyOf(s), voice = s.voiceType ?? "man", blend = vowelBlend(s);
  const count = vowelPeaks(study, voice, blend[0]!.id).length;
  // exactly on a measured vowel: the table's own numbers, with no rounding from the blend
  const whole = blend.find((v) => v.share > 1 - 1e-9);
  if (whole) return [...vowelPeaks(study, voice, whole.id)];
  return Array.from({ length: count }, (_, k) => Math.exp(blend.reduce((sum, v) => sum + v.share * Math.log(vowelPeaks(study, voice, v.id)[k]!), 0)));
}
/** Each peak's level for the settings, in dB against the first (see `peakGainsDb`), blended like the places. */
export function vowelLevelsDb(s: VowelSettings): number[] {
  const study = studyOf(s), voice = s.voiceType ?? "man", blend = vowelBlend(s);
  const count = vowelPeaks(study, voice, blend[0]!.id).length;
  return Array.from({ length: count }, (_, k) => blend.reduce((sum, v) => sum + v.share * peakGainsDb(study, voice, v.id)[k]!, 0));
}

/** Resonance on a vowel type is sharpness: 0% gives peaks twice as wide as at 20%, 100% sixteen times narrower. */
const sharpness = (resonance: number) => 2 ** (1 - Math.min(100, Math.max(0, resonance)) / 20);

export interface Formant { hz: number; q: number; /** Level, negative when the peak is turned over. */ gain: number }
/**
 * The bank of peaks: always four, each a band-pass. With the filter off, or on another type, their levels
 * are zero, and so is the fourth's when the vowel was measured with three. Key tracking does not apply: the
 * peaks stay put whatever the note, which is what makes a vowel.
 */
export function formants(s: SynthState, sampleRate = 48000): Formant[] {
  const on = s.filterOn && isBank(s.filterType), shift = 2 ** (s.formantShift / 12), wide = sharpness(s.resonance);
  const mix = Math.min(100, Math.max(0, s.vowelMix)) / 100, places = vowelPlaces(s), levels = vowelLevelsDb(s);
  return Array.from({ length: PEAKS }, (_, i) => {
    const hz = Math.min(sampleRate * 0.45, Math.max(40, (places[i] ?? places[places.length - 1]! * 1.4) * shift));
    // the width moves with the shift, so a shifted vowel keeps its shape
    return { hz, q: hz / (PEAK_WIDTH[i]! * shift * wide), gain: on && i < places.length ? PEAK_SIGN[i]! * 10 ** (levels[i]! / 20) * VOWEL_MAKEUP * mix : 0 };
  });
}
// ---- Throat: the same three peaks one after another ------------------------------------------------------
//
// Each peak is a resonant low-pass and the sound goes through all three in a row, the arrangement a "cascade"
// formant synthesiser uses. Unlike the side-by-side bank, everything under the first peak passes, each
// peak's height comes out of the chain by itself, and the top falls away steeply. Between the stages sits a
// soft clip (Growl), so a peak made by one stage is bent before the next stage shapes it again. The
// arrangement is the standard one; the widths, the level and the clip are our own.
/** The first peak is brought down to this height above the body, whatever the sharpness (ours). */
const THROAT_PEAK = 2;
/** The three stages of the Throat type, and the level the sound goes in at. Level 0 on every other type. */
export function throat(s: SynthState, sampleRate = 48000): { stages: [Stage, Stage, Stage]; level: number } {
  const on = s.filterOn && s.filterType === "throat", shift = 2 ** (s.formantShift / 12), wide = sharpness(s.resonance);
  const mix = Math.min(100, Math.max(0, s.vowelMix)) / 100;
  const stages = vowelPlaces(s).slice(0, 3).map((place, i): Stage => {
    const hz = Math.min(sampleRate * 0.45, Math.max(40, place * shift));
    return { type: "lowpass", hz, q: Math.max(FLAT_Q, hz / (PEAK_WIDTH[i]! * shift * wide)) };
  }) as [Stage, Stage, Stage];
  return { stages, level: on ? (THROAT_PEAK / stages[0].q) * mix : 0 };
}
/** Growl pushes the sound up to this many dB into the clip (ours). */
const GROWL_MAX_DB = 54;
/** How much of that push is taken back afterwards, so that turning Growl up changes the tone more than the level (ours, set by measuring). */
const GROWL_BACK = 0.85;
/**
 * The clip between the Throat's stages, as a curve for inputs from -DRIVE_RANGE to +DRIVE_RANGE. A straight
 * line at 0. Each of the two clips takes half the push, since the sound meets both.
 */
export function growlCurve(growl: number, points = 2049): Float32Array<ArrayBuffer> {
  const out = new Float32Array(points);
  const gain = 10 ** (((Math.min(100, Math.max(0, growl)) / 100) * GROWL_MAX_DB) / 2 / 20);
  for (let i = 0; i < points; i++) {
    const u = ((i / (points - 1)) * 2 - 1) * DRIVE_RANGE;
    out[i] = growl <= 0 ? u : Math.tanh(gain * u) / gain ** GROWL_BACK;
  }
  return out;
}
/** Growl as a setting of the clip between the stages: 0 when the type is not Throat or the filter is off. */
export const growlOf = (s: SynthState) => (s.filterOn && s.filterType === "throat" ? Math.min(100, Math.max(0, s.growl)) : 0);

/** Vowel types: how much of the untouched sound passes beside the peaks. Zero on every other type. */
export const vowelDry = (s: SynthState) => (s.filterOn && isVowel(s.filterType) ? 1 - Math.min(100, Math.max(0, s.vowelMix)) / 100 : 0);
/** How much the ordinary two stages pass: everything, except on a vowel type, where the peaks take over. */
export const plainLevel = (s: SynthState) => (s.filterOn && isVowel(s.filterType) ? 0 : 1);

/**
 * Whether a filter control does anything on the chosen type: the vowel knobs only on a vowel type, and on a
 * vowel type no cutoff, slope or key tracking (the peaks do not follow one cutoff or the key).
 */
export function filterKnobUsed(id: string, type: SynthState["filterType"]): boolean {
  if (id === "vowel" || id === "formantShift" || id === "vowelMix" || id === "voiceType" || id === "vowelStudy") return isVowel(type);
  if (id === "vowelLine") return type === "vowel" || type === "throat";
  if (id === "growl") return type === "throat";
  if (id === "vowelY") return type === "vowelpad";
  if (id === "cutoff" || id === "slope" || id === "keyTrack") return !isVowel(type);
  return true;
}

/** True when the two filters sit side by side (each hears the sources, and their outputs are added). */
export const sideBySide = (s: Pick<SynthState, "filter2On" | "filterRoute">) => s.filter2On && s.filterRoute === "parallel";

type Three = [number, number, number];
/** A stage's coefficients: the standard two-pole filter formulas, as the browser uses. */
function coefficients(stage: Stage, sampleRate: number): { b: Three; a: Three } {
  const w0 = (2 * Math.PI * stage.hz) / sampleRate, cos = Math.cos(w0), sin = Math.sin(w0), alpha = sin / (2 * stage.q);
  const a: Three = [1 + alpha, -2 * cos, 1 - alpha];
  switch (stage.type) {
    case "lowpass": return { b: [(1 - cos) / 2, 1 - cos, (1 - cos) / 2], a };
    case "highpass": return { b: [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2], a };
    case "bandpass": return { b: [alpha, 0, -alpha], a };
    case "notch": return { b: [1, -2 * cos, 1], a };
    case "allpass": return { b: [1 - alpha, -2 * cos, 1 + alpha], a };
    case "peaking": {
      const A = 10 ** ((stage.gainDb ?? 0) / 40);
      return { b: [1 + alpha * A, -2 * cos, 1 - alpha * A], a: [1 + alpha / A, -2 * cos, 1 - alpha / A] };
    }
    case "highshelf": {
      const A = 10 ** ((stage.gainDb ?? 0) / 40), k = 2 * Math.sqrt(A) * (sin / 2) * Math.SQRT2;
      return {
        b: [A * (A + 1 + (A - 1) * cos + k), -2 * A * (A - 1 + (A + 1) * cos), A * (A + 1 + (A - 1) * cos - k)],
        a: [A + 1 - (A - 1) * cos + k, 2 * (A - 1 - (A + 1) * cos), A + 1 - (A - 1) * cos - k],
      };
    }
  }
}

/** What one stage does to a sine at frequency `f`: size and turn, as a complex number [real, imaginary]. */
export function stageResponse(stage: Stage, f: number, sampleRate = 48000): [number, number] {
  const { b, a } = coefficients(stage, sampleRate), w = (2 * Math.PI * f) / sampleRate;
  const at = (k: Three): [number, number] => [k[0] + k[1] * Math.cos(w) + k[2] * Math.cos(2 * w), -(k[1] * Math.sin(w) + k[2] * Math.sin(2 * w))];
  const [nr, ni] = at(b), [dr, di] = at(a), d = dr * dr + di * di;
  return [(nr * dr + ni * di) / d, (ni * dr - nr * di) / d];
}

const toDb = (power: number) => (power > 1e-12 ? 10 * Math.log10(power) : -120);

/** How much one stage lets through at frequency `f`, in dB. */
export function stageDb(stage: Stage, f: number, sampleRate = 48000): number {
  if (isThrough(stage)) return 0;
  const [re, im] = stageResponse(stage, f, sampleRate);
  return toDb(re * re + im * im);
}

/**
 * How much the whole filter section lets through at frequency `f` for a key, in dB. 0 everywhere when both
 * filters are off. One after the other, the two filters' effects add up (in dB). Side by side, their outputs
 * are added as waves, so where one is turned round against the other they can partly cancel.
 */
export function filterResponseDb(s: SynthState, f: number, note: number | null, sampleRate = 48000): number {
  const [one, two] = filterStages(s, note, sampleRate), three = filter2Stage(s, sampleRate), trim = resonanceTrim(s);
  const mul = (x: [number, number], y: [number, number]): [number, number] => [x[0] * y[0] - x[1] * y[1], x[0] * y[1] + x[1] * y[0]];
  // Filter 1: the two stages in a row, or on a vowel type the peaks (and any untouched sound) added together.
  let first: [number, number];
  if (plainLevel(s) === 1) {
    const both = mul(stageResponse(one, f, sampleRate), stageResponse(two, f, sampleRate));
    first = [trim * both[0], trim * both[1]];
  } else {
    first = [vowelDry(s), 0];
    if (s.filterType === "throat") {
      // one after another: the three stages multiply (drawn without the growl, which bends the wave)
      const t = throat(s, sampleRate);
      const all = t.stages.map((st) => stageResponse(st, f, sampleRate)).reduce(mul);
      first = [first[0] + t.level * all[0], first[1] + t.level * all[1]];
    }
    for (const p of formants(s, sampleRate)) {
      const [re, im] = stageResponse({ type: "bandpass", hz: p.hz, q: p.q }, f, sampleRate);
      first = [first[0] + p.gain * re, first[1] + p.gain * im];
    }
  }
  const second = stageResponse(three, f, sampleRate);
  const [re, im] = sideBySide(s) ? [first[0] + second[0], first[1] + second[1]] : isThrough(three) ? first : mul(first, second);
  return toDb(re * re + im * im);
}

/** Height of the resonant peak above the level well inside the pass band, in dB (low-pass and high-pass). */
export function peakAboveBodyDb(s: SynthState, sampleRate = 48000): number {
  const hz = effectiveCutoff(s, null, sampleRate);
  const body = s.filterType === "high" ? Math.min(sampleRate * 0.45, hz * 16) : hz / 16;
  let peak = -Infinity;
  for (let i = -12; i <= 12; i++) peak = Math.max(peak, filterResponseDb(s, hz * 2 ** (i / 48), null, sampleRate));
  return peak - filterResponseDb(s, body, null, sampleRate);
}

/** The drive stage sits before the filter and works on signals up to this size either way. */
export const DRIVE_RANGE = 4;
const DRIVE_MAX_DB = 30;

/**
 * Drive (0..100%) as a transfer curve for a wave-shaper covering inputs from -DRIVE_RANGE to +DRIVE_RANGE.
 * At 0 it is a straight line (no change). Above that the signal is pushed into a soft clip, which flattens
 * the wave's peaks and so adds harmonics.
 */
export function driveCurve(drive: number, points = 2049): Float32Array<ArrayBuffer> {
  const out = new Float32Array(points);
  const gain = 10 ** (((Math.min(100, Math.max(0, drive)) / 100) * DRIVE_MAX_DB) / 20);
  for (let i = 0; i < points; i++) {
    const u = ((i / (points - 1)) * 2 - 1) * DRIVE_RANGE;
    out[i] = drive <= 0 ? u : Math.tanh(gain * u) / gain ** 0.3;
  }
  return out;
}
