// Sound quality: how many times a second the sound is worked out.
//
// "Standard" is whatever the computer's sound output uses (usually 44,100 or 48,000 a second). "High" asks
// for 96,000. Anything that makes new high frequencies (FM, ring modulation, drive, growl, distortion) can
// make ones too high to hold, and those come back lower down as harsh tones that do not belong to the note.
// At 96,000 there is twice the room before that happens. It costs about twice the processor.

const KEY = "patchwalk.quality.v1";
export type Quality = "standard" | "high";
export const HIGH_RATE = 96000;

export function quality(): Quality {
  try { return localStorage.getItem(KEY) === "high" ? "high" : "standard"; } catch { return "standard"; }
}
export function setQuality(q: Quality): void {
  try { localStorage.setItem(KEY, q); } catch { /* not remembered */ }
}

/** The audio context for sound that goes to the speakers, at the chosen quality. A computer that refuses 96,000 gets its usual rate. */
export function newContext(): AudioContext {
  if (quality() === "high") { try { return new AudioContext({ sampleRate: HIGH_RATE }); } catch { /* the usual rate, then */ } }
  return new AudioContext();
}
