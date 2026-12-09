// Where the peaks of a vowel sit: the measurements the vowel filters are built on.
//
// Two studies, both in the library, both read off the page and checked against the machine-read text:
//   1952  Peterson and Barney, "Control Methods Used in a Study of the Vowels", Table II (page 183):
//         76 speakers, ten vowels, the first three peaks for men, women and children, and how loud each
//         peak was (one set of levels, averaged over all speakers).
//   1995  Hillenbrand, Getty, Clark and Wheeler, "Acoustic Characteristics of American English Vowels",
//         Table V (page 3103): 139 speakers, twelve vowels, the first four peaks for men, women and children.
//         No peak levels. (The table also gives how long each vowel lasted; nothing uses that yet.)
// The two do not agree for several vowels, and the 1995 paper says so. Neither is "right": they are
// different speakers from different places and times, so both are offered and never mixed.

export const VOICES = ["man", "woman", "child"] as const;
export type Voice = (typeof VOICES)[number];
export const VOICE_NAMES: Record<Voice, string> = { man: "Man", woman: "Woman", child: "Child" };
export const VOWEL_STUDIES = ["1952", "1995"] as const;
export type VowelStudy = (typeof VOWEL_STUDIES)[number];
export const STUDY_NAMES: Record<VowelStudy, string> = { "1952": "1952 study", "1995": "1995 study" };
export const VOWEL_LINES = ["five", "all"] as const;
export type VowelLine = (typeof VOWEL_LINES)[number];
export const LINE_NAMES: Record<VowelLine, string> = { five: "A E I O U", all: "Every vowel" };

/** The vowels by the word each study had its speakers say (the same words in both, plus two in 1995). */
export const VOWEL_IDS = ["heed", "hid", "hayed", "head", "had", "hod", "hawed", "hoed", "hood", "who'd", "hud", "heard"] as const;
export type VowelId = (typeof VOWEL_IDS)[number];

type Peaks = Record<Voice, readonly number[]>;
const rows = (ids: readonly VowelId[], table: Record<Voice, number[][]>): Partial<Record<VowelId, Peaks>> =>
  Object.fromEntries(ids.map((id, i) => [id, { man: table.man.map((row) => row[i]!), woman: table.woman.map((row) => row[i]!), child: table.child.map((row) => row[i]!) }]));

const IDS_1952 = ["heed", "hid", "head", "had", "hod", "hawed", "hood", "who'd", "hud", "heard"] as const;
// Peterson and Barney, Table II. Each row is one peak across the ten vowels, in the table's order.
const P1952 = rows(IDS_1952, {
  man: [[270, 390, 530, 660, 730, 570, 440, 300, 640, 490], [2290, 1990, 1840, 1720, 1090, 840, 1020, 870, 1190, 1350], [3010, 2550, 2480, 2410, 2440, 2410, 2240, 2240, 2390, 1690]],
  woman: [[310, 430, 610, 860, 850, 590, 470, 370, 760, 500], [2790, 2480, 2330, 2050, 1220, 920, 1160, 950, 1400, 1640], [3310, 3070, 2990, 2850, 2810, 2710, 2680, 2670, 2780, 1960]],
  child: [[370, 530, 690, 1010, 1030, 680, 560, 430, 850, 560], [3200, 2730, 2610, 2320, 1370, 1060, 1410, 1170, 1590, 1820], [3730, 3600, 3570, 3320, 3170, 3180, 3310, 3260, 3360, 2160]],
});
/** Peterson and Barney, Table II, "Formant amplitudes (db)": the level of each of the three peaks, per vowel. */
const LEVELS_1952: Record<(typeof IDS_1952)[number], readonly [number, number, number]> = {
  heed: [-4, -24, -28], hid: [-3, -23, -27], head: [-2, -17, -24], had: [-1, -12, -22], hod: [-1, -5, -28],
  hawed: [0, -7, -34], hood: [-1, -12, -34], "who'd": [-3, -19, -43], hud: [-1, -10, -27], heard: [-5, -15, -20],
};

const IDS_1995 = VOWEL_IDS;
// Hillenbrand and others, Table V. Each row is one peak across the twelve vowels, in the table's order.
const P1995 = rows(IDS_1995, {
  man: [[342, 427, 476, 580, 588, 768, 652, 497, 469, 378, 623, 474], [2322, 2034, 2089, 1799, 1952, 1333, 997, 910, 1122, 997, 1200, 1379],
    [3000, 2684, 2691, 2605, 2601, 2522, 2538, 2459, 2434, 2343, 2550, 1710], [3657, 3618, 3649, 3677, 3624, 3687, 3486, 3384, 3400, 3357, 3557, 3334]],
  woman: [[437, 483, 536, 731, 669, 936, 781, 555, 519, 459, 753, 523], [2761, 2365, 2530, 2058, 2349, 1551, 1136, 1035, 1225, 1105, 1426, 1588],
    [3372, 3053, 3047, 2979, 2972, 2815, 2824, 2828, 2827, 2735, 2933, 1929], [4352, 4334, 4319, 4294, 4290, 4299, 3923, 3927, 4052, 4115, 4092, 3914]],
  child: [[452, 511, 564, 749, 717, 1002, 803, 597, 568, 494, 749, 586], [3081, 2552, 2656, 2267, 2501, 1688, 1210, 1137, 1490, 1345, 1546, 1719],
    [3702, 3403, 3323, 3310, 3289, 2950, 2982, 2987, 3072, 2988, 3145, 2143], [4572, 4575, 4422, 4671, 4409, 4307, 3919, 4167, 4328, 4276, 4320, 3788]],
});

const STUDIES: Record<VowelStudy, { ids: readonly VowelId[]; peaks: Partial<Record<VowelId, Peaks>> }> = {
  "1952": { ids: IDS_1952, peaks: P1952 }, "1995": { ids: IDS_1995, peaks: P1995 },
};
/** The vowels a study measured, in its table's order: round the mouth from "heed" to "who'd", then the two in the middle. */
export const vowelsOf = (study: VowelStudy): readonly VowelId[] => STUDIES[study].ids;
/** Where a vowel's peaks sit, in Hz: three for the 1952 study, four for the 1995 one. */
export function vowelPeaks(study: VowelStudy, voice: Voice, id: VowelId): readonly number[] {
  const found = STUDIES[study].peaks[id]?.[voice];
  if (!found) throw new Error(`the ${study} study did not measure "${id}"`);
  return found;
}

/** A E I O U as the vowels of "hod", "head", "heed", "hawed" and "who'd"; and the vowel pad's four corners. */
export const FIVE: readonly VowelId[] = ["hod", "head", "heed", "hawed", "who'd"];
export const PAD = { closedBack: "who'd", closedFront: "heed", openBack: "hod", openFront: "had" } as const satisfies Record<string, VowelId>;

/** Each peak after the third is this much under the one before it: nobody measured its level (ours). */
export const UPPER_PEAK_STEP_DB = 6;
/**
 * How loud each peak of the filter is, in dB against the first, for a vowel. The 1952 study measured the
 * level of each peak in the recorded voice. A filter's peaks are not the same thing as a sound's: what
 * comes out also depends on what goes in. These gains are set so that a SAW through the filter comes out
 * with the measured levels (a saw's harmonics fall by 6 dB each time the frequency doubles, so that much
 * is given back). The 1995 study measured no levels, so its vowels use the 1952 levels for the same word;
 * its two extra vowels borrow their neighbour's ("hayed" from "head", "hoed" from "hawed": ours).
 */
export function peakGainsDb(study: VowelStudy, voice: Voice, id: VowelId): number[] {
  const peaks = vowelPeaks(study, voice, id), from = id === "hayed" ? "head" : id === "hoed" ? "hawed" : id, levels = LEVELS_1952[from];
  const out: number[] = [];
  peaks.forEach((hz, k) => out.push(k < 3 ? levels[k]! - levels[0] + 20 * Math.log10(hz / peaks[0]!) : out[k - 1]! - UPPER_PEAK_STEP_DB));
  return out;
}
