import { describe, expect, it } from "vitest";
import { filterKnobUsed, filterResponseDb, filterStages, formants, growlOf, isThrough, plainLevel, throat, vowelDry, vowelBlend, vowelLevelsDb, vowelLineOf, vowelPlaces, vowelWord } from "../src/synth/filter";
import { peakGainsDb, VOICES, vowelPeaks, vowelsOf, VOWEL_STUDIES } from "../src/synth/vowels";
import { INITIAL, type SynthState } from "../src/synth/params";

const on = (more: Partial<SynthState> = {}): SynthState => ({ ...INITIAL, filterOn: true, filterType: "vowel", resonance: 20, ...more });
const db = (s: SynthState, hz: number) => filterResponseDb(s, hz, null);
/** The loudest frequency near a place, searched in small steps. */
const peakNear = (s: SynthState, hz: number) => {
  let best = hz, top = -Infinity;
  for (let f = hz * 0.85; f <= hz * 1.15; f *= 1.002) { const v = db(s, f); if (v > top) { top = v; best = f; } }
  return best;
};

describe("vowel filter", () => {
  it("does nothing to the other types and nothing when the filter is off", () => {
    expect(plainLevel(INITIAL)).toBe(1);
    expect(vowelDry(INITIAL)).toBe(0);
    expect(formants(INITIAL).every((p) => p.gain === 0)).toBe(true);
    expect(formants({ ...INITIAL, filterOn: true, filterType: "low" }).every((p) => p.gain === 0)).toBe(true);
    expect(db({ ...INITIAL, filterType: "vowel" }, 1000)).toBeCloseTo(0, 6);
  });

  it("puts a peak at each of the vowel's three places", () => {
    for (const [i, name] of vowelLineOf(on()).entries()) {
      const s = on({ vowel: i * 25 });
      const places = vowelPlaces(s);
      for (const place of places) expect(Math.abs(1200 * Math.log2(peakNear(s, place) / place)), `${name} ${place}`).toBeLessThan(60);
    }
    expect(vowelPlaces(on({ vowel: 0 }))).toEqual([730, 1090, 2440]);
    expect(vowelPlaces(on({ vowel: 50 }))).toEqual([270, 2290, 3010]);
  });

  it("blends between neighbouring vowels by ratio", () => {
    const half = vowelPlaces(on({ vowel: 12.5 }));
    expect(half[0]).toBeCloseTo(Math.sqrt(730 * 530), 6);
  });

  it("the peaks do not follow the key", () => {
    const s = on({ keyTrack: 100 });
    expect(filterResponseDb(s, 730, 36)).toBeCloseTo(filterResponseDb(s, 730, 84), 9);
    expect(filterStages(s, 60).every(isThrough)).toBe(true);
  });

  it("peak shift moves all three by the same interval", () => {
    const base = formants(on()), up = formants(on({ formantShift: 12 })), down = formants(on({ formantShift: -12 }));
    base.forEach((p, i) => { expect(up[i]!.hz).toBeCloseTo(p.hz * 2, 6); expect(down[i]!.hz).toBeCloseTo(p.hz / 2, 6); expect(up[i]!.q).toBeCloseTo(p.q, 6); });
  });

  it("resonance sharpens the peaks: less gets through between them", () => {
    const between = (res: number) => db(on({ resonance: res }), 1600) - db(on({ resonance: res }), 730);
    expect(between(60)).toBeLessThan(between(20) - 6);
    expect(between(20)).toBeLessThan(between(0) - 2);
    expect(formants(on({ resonance: 100 }))[0]!.q).toBeCloseTo(formants(on({ resonance: 20 }))[0]!.q * 16, 6);
  });

  it("there is no hole between two peaks", () => {
    // without turning the middle peak over, the first two would cancel half way between them
    const s = on();
    for (let f = 730; f <= 1090; f += 10) expect(db(s, f)).toBeGreaterThan(-14);
  });

  it("mix at zero passes everything untouched", () => {
    for (const f of [100, 730, 3000, 9000]) expect(db(on({ vowelMix: 0 }), f)).toBeCloseTo(0, 6);
    expect(vowelDry(on({ vowelMix: 25 }))).toBeCloseTo(0.75, 9);
  });

  it("the vowel pad's corners are the four vowels", () => {
    const pad = (vowel: number, vowelY: number) => vowelPlaces(on({ filterType: "vowelpad", vowel, vowelY }));
    const same = (got: number[], want: number[]) => got.forEach((v, i) => expect(v).toBeCloseTo(want[i]!, 6));
    same(pad(0, 0), [300, 870, 2240]);
    same(pad(100, 0), [270, 2290, 3010]);
    same(pad(0, 100), [730, 1090, 2440]);
    same(pad(100, 100), [660, 1720, 2410]);
    // opening the mouth raises the first peak; moving forward raises the second
    expect(pad(50, 100)[0]!).toBeGreaterThan(pad(50, 0)[0]! * 2);
    expect(pad(100, 50)[1]!).toBeGreaterThan(pad(0, 50)[1]! * 1.8);
  });

  it("each type shows only the knobs it uses", () => {
    expect(filterKnobUsed("cutoff", "low")).toBe(true);
    expect(filterKnobUsed("vowel", "low")).toBe(false);
    expect(filterKnobUsed("cutoff", "vowel")).toBe(false);
    expect(filterKnobUsed("vowel", "vowel")).toBe(true);
    expect(filterKnobUsed("vowelY", "vowel")).toBe(false);
    expect(filterKnobUsed("vowelY", "vowelpad")).toBe(true);
    expect(filterKnobUsed("resonance", "vowel")).toBe(true);
  });

  describe("measured voices", () => {
    it("holds the tables as printed: spot checks against both papers", () => {
      // Peterson and Barney 1952, Table II
      expect(vowelPeaks("1952", "man", "heed")).toEqual([270, 2290, 3010]);
      expect(vowelPeaks("1952", "woman", "had")).toEqual([860, 2050, 2850]);
      expect(vowelPeaks("1952", "child", "heard")).toEqual([560, 1820, 2160]);
      expect(vowelPeaks("1952", "woman", "who'd")).toEqual([370, 950, 2670]);
      // Hillenbrand and others 1995, Table V
      expect(vowelPeaks("1995", "man", "heed")).toEqual([342, 2322, 3000, 3657]);
      expect(vowelPeaks("1995", "woman", "hod")).toEqual([936, 1551, 2815, 4299]);
      expect(vowelPeaks("1995", "child", "hoed")).toEqual([597, 1137, 2987, 4167]);
      expect(vowelPeaks("1995", "man", "heard")).toEqual([474, 1379, 1710, 3334]);
      expect(vowelsOf("1952")).toHaveLength(10);
      expect(vowelsOf("1995")).toHaveLength(12);
      expect(() => vowelPeaks("1952", "man", "hayed")).toThrow();
    });
    it("every vowel of every voice has rising peaks in a sane range", () => {
      for (const study of VOWEL_STUDIES) for (const voice of VOICES) for (const id of vowelsOf(study)) {
        const p = vowelPeaks(study, voice, id);
        expect(p).toHaveLength(study === "1952" ? 3 : 4);
        p.forEach((hz, k) => { expect(hz).toBeGreaterThan(k ? p[k - 1]! : 200); expect(hz).toBeLessThan(5000); });
        const g = peakGainsDb(study, voice, id);
        expect(g[0]).toBe(0);
        g.forEach((v) => { expect(v).toBeLessThanOrEqual(6); expect(v).toBeGreaterThan(-40); });
      }
    });
    it("a woman's and a child's peaks sit higher than a man's", () => {
      for (const study of VOWEL_STUDIES) {
        const first = (voiceType: SynthState["voiceType"]) => vowelPlaces(on({ vowelStudy: study, voiceType, vowel: 50 }));
        expect(first("woman")[1]!).toBeGreaterThan(first("man")[1]!);
        expect(first("child")[1]!).toBeGreaterThan(first("woman")[1]!);
      }
    });
    it("the 1995 study gives a fourth peak, the 1952 one leaves it silent", () => {
      expect(formants(on())).toHaveLength(4);
      expect(formants(on())[3]!.gain).toBe(0);
      const four = formants(on({ vowelStudy: "1995" }));
      expect(four[3]!.gain).not.toBe(0);
      expect(four[3]!.hz).toBeCloseTo(3687, 6);
      expect(vowelPlaces(on({ vowelStudy: "1995" }))).toHaveLength(4);
    });
    it("every vowel is on the knob when asked, in the table's order", () => {
      const all = on({ vowelLine: "all" });
      expect(vowelLineOf(all)).toEqual(vowelsOf("1952"));
      expect(vowelPlaces({ ...all, vowel: 0 })).toEqual([270, 2290, 3010]);
      vowelPlaces({ ...all, vowel: 100 }).forEach((v, i) => expect(v).toBeCloseTo([490, 1350, 1690][i]!, 6));
      // ten vowels: the knob at one ninth is the second
      vowelPlaces({ ...all, vowel: 100 / 9 }).forEach((v, i) => expect(v).toBeCloseTo([390, 1990, 2550][i]!, 4));
      expect(vowelLineOf(on({ vowelLine: "all", vowelStudy: "1995" }))).toHaveLength(12);
    });
    it("shares always add up to one, and the word names where the knob is", () => {
      for (const vowel of [0, 13, 50, 77, 100]) for (const filterType of ["vowel", "vowelpad"] as const)
        expect(vowelBlend(on({ filterType, vowel, vowelY: 30 })).reduce((sum, v) => sum + v.share, 0)).toBeCloseTo(1, 9);
      expect(vowelWord(on({ vowel: 25 }))).toBe('"head"');
      expect(vowelWord(on({ vowel: 37.5 }))).toBe('between "head" and "heed"');
      expect(vowelWord(on({ vowel: 37.5 }))).toContain("heed");
    });
    it("peak levels follow the measurement: a saw through the bank comes out with the measured levels", () => {
      // "hod", men: the second peak was measured 4 dB under the first and the third 27 dB under it.
      // A saw falls 6 dB each time the frequency doubles, so the filter gives that much back.
      const levels = vowelLevelsDb(on({ vowel: 0 }));
      const saw = (k: number) => levels[k]! - 20 * Math.log10(vowelPlaces(on({ vowel: 0 }))[k]! / 730);
      expect(saw(1)).toBeCloseTo(-4, 6);
      expect(saw(2)).toBeCloseTo(-27, 6);
      // "who'd" has a far weaker third peak than "heed"
      expect(vowelLevelsDb(on({ vowel: 100 }))[2]!).toBeLessThan(vowelLevelsDb(on({ vowel: 50 }))[2]! - 10);
    });
    it("the new settings show on the vowel types only", () => {
      for (const id of ["voiceType", "vowelStudy"] as const) {
        expect(filterKnobUsed(id, "vowel")).toBe(true); expect(filterKnobUsed(id, "vowelpad")).toBe(true);
        expect(filterKnobUsed(id, "throat")).toBe(true); expect(filterKnobUsed(id, "low")).toBe(false);
      }
      expect(filterKnobUsed("vowelLine", "vowel")).toBe(true);
      expect(filterKnobUsed("vowelLine", "vowelpad")).toBe(false);
      expect(filterKnobUsed("vowelLine", "low")).toBe(false);
    });
  });

  describe("throat: the peaks in a row", () => {
    const th = (more: Partial<SynthState> = {}) => on({ filterType: "throat", ...more });
    it("is silent on other types and takes over on its own", () => {
      expect(throat(on()).level).toBe(0);
      expect(throat(INITIAL).level).toBe(0);
      expect(throat(th()).level).toBeGreaterThan(0);
      expect(formants(th()).every((p) => p.gain === 0)).toBe(true);
      expect(plainLevel(th())).toBe(0);
    });
    it("passes what lies under the first peak, and lets the top fall away steeply", () => {
      const low = db(th(), 100), top = db(th(), 12000);
      // the body sits under the first peak by the peak's own height
      expect(db(th(), 730) - low).toBeGreaterThan(15);
      expect(top).toBeLessThan(low - 60);
      // the side-by-side bank does the opposite at the bottom: almost nothing under the first peak
      expect(db(on(), 100)).toBeLessThan(db(on(), 730) - 15);
    });
    it("has a peak at each of the three places, each lower than the last", () => {
      const s = th(), [a, b, c] = vowelPlaces(s);
      for (const place of [a!, b!, c!]) expect(Math.abs(1200 * Math.log2(peakNear(s, place) / place))).toBeLessThan(60);
      expect(db(s, a!)).toBeGreaterThan(db(s, b!));
      expect(db(s, b!)).toBeGreaterThan(db(s, c!));
    });
    it("keeps the first peak at the same height however sharp", () => {
      const top = (res: number) => db(th({ resonance: res }), 730);
      expect(Math.abs(top(20) - top(60))).toBeLessThan(1.5);
      expect(top(20)).toBeGreaterThan(3);
      expect(top(20)).toBeLessThan(14);
    });
    it("growl belongs to the throat type only", () => {
      expect(growlOf(th({ growl: 60 }))).toBe(60);
      expect(growlOf(on({ growl: 60 }))).toBe(0);
      expect(growlOf({ ...INITIAL, filterType: "throat", growl: 60 })).toBe(0);
      expect(filterKnobUsed("growl", "throat")).toBe(true);
      expect(filterKnobUsed("growl", "vowel")).toBe(false);
      expect(filterKnobUsed("cutoff", "throat")).toBe(false);
      expect(filterKnobUsed("vowelY", "throat")).toBe(false);
    });
  });
});
