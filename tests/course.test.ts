import { describe, expect, it } from "vitest";
import { LESSONS } from "../src/course/lessons";
import type { Snapshot } from "../src/course/types";
import { harmonic, INITIAL, noteToHz, PARAMS, playedHz, dbToGain, type SynthState } from "../src/synth/params";
import { newTrack, snapshot, trackAllReleased, trackFlag, trackNoteOn, trackState } from "../src/synth/tracker";

const base = (over: Partial<Snapshot> = {}, state: Partial<SynthState> = {}, start: Partial<SynthState> = {}): Snapshot => ({
  state: { ...INITIAL, ...state }, start: { ...INITIAL, ...start }, audioRunning: true, held: [], played: { mouse: 0, keys: 0, midi: 0 },
  distinctNotes: 0, sequence: [], holdOn: false, heldSeconds: 0, longestHeld: 0, velocity: null, range: {}, changes: {}, flags: {}, lastNote: null, ...over,
});
const step = (id: string, n: number) => LESSONS.find((l) => l.id === id)!.steps[n]!;

describe("practice synth maths", () => {
  it("maps notes to frequency: A4 is 440 Hz and each octave doubles", () => {
    expect(noteToHz(69)).toBe(440);
    expect(noteToHz(57)).toBeCloseTo(220, 6);
    expect(playedHz({ ...INITIAL, octave: 1 }, 69)).toBeCloseTo(880, 6);
    expect(playedHz({ ...INITIAL, semitone: 12 }, 69)).toBeCloseTo(880, 6);
    expect(playedHz({ ...INITIAL, fine: 100 }, 69)).toBeCloseTo(noteToHz(70), 6);
    expect(playedHz({ ...INITIAL, freeHz: 300 }, 40)).toBe(300);
  });
  it("uses the textbook harmonic series for each shape", () => {
    expect([1, 2, 3].map((n) => harmonic("sine", n))).toEqual([1, 0, 0]);
    expect([1, 2, 3, 4].map((n) => harmonic("saw", n))).toEqual([1, 1 / 2, 1 / 3, 1 / 4]);
    expect([1, 2, 3, 4, 5].map((n) => harmonic("square", n))).toEqual([1, 0, 1 / 3, 0, 1 / 5]);
    expect([1, 2, 3, 5].map((n) => harmonic("triangle", n))).toEqual([1, 0, -1 / 9, 1 / 25]);
  });
  it("converts decibels to gain and treats the bottom of the range as silence", () => {
    expect(dbToGain(0)).toBe(1);
    expect(dbToGain(-6)).toBeCloseTo(0.501, 3);
    expect(dbToGain(-48)).toBe(0);
  });
  it("every lesson only reveals controls that exist, within their ranges", () => {
    const panels = new Set(["start", "keyboard", "hold", "scope", "spectrum", "spectrogram", "meter", "beat", "curve", "envelope", "envelope2", "matrix", "wheels", "ack", "fxOrder", "macro1Name", "macro2Name", "macro3Name", "macro4Name", ...Object.keys(PARAMS)]);
    for (const l of LESSONS) for (const s of l.steps) for (const p of s.show) expect(panels.has(p), `${l.id}: ${p}`).toBe(true);
  });
});

describe("tracking what the learner does", () => {
  it("counts changes, ranges, notes by input, and hold time", () => {
    let t = newTrack(INITIAL);
    t = trackState(t, INITIAL, { ...INITIAL, octave: -2 });
    t = trackState(t, { ...INITIAL, octave: -2 }, { ...INITIAL, octave: 1, shape: "sine" });
    t = trackNoteOn(t, "keys", 60, 10);
    t = trackNoteOn(t, "mouse", 60, 11);
    t = trackNoteOn(t, "mouse", 64, 12);
    t = trackFlag(t, "ack");
    const s = snapshot(t, { ...INITIAL, octave: 1, shape: "sine" }, { audioRunning: true, held: [60, 64], holdOn: true, now: 13.5 });
    expect(s.changes).toEqual({ octave: 2, shape: 1 });
    expect(s.range.octave).toEqual({ min: -2, max: 1 });
    expect(s.played).toEqual({ mouse: 2, keys: 1, midi: 0 });
    expect(s.distinctNotes).toBe(2);
    expect(s.heldSeconds).toBe(3.5);
    expect(s.flags.ack).toBe(true);
    expect(snapshot(trackAllReleased(t), INITIAL, { audioRunning: true, held: [], holdOn: false, now: 20 }).heldSeconds).toBe(0);
    expect(s.longestHeld).toBe(3.5);
    expect(snapshot(trackAllReleased(t, 14), INITIAL, { audioRunning: true, held: [], holdOn: false, now: 20 }).longestHeld).toBe(4);
  });
});

describe("playable lessons", () => {
  it("have unique ids, existing prerequisites, and no step that is already passed at the start", () => {
    const ids = LESSONS.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const l of LESSONS) {
      for (const b of l.buildsOn) expect(ids, `${l.id} builds on ${b}`).toContain(b);
      expect(l.steps.length + (l.rounds?.length ?? 0), l.id).toBeGreaterThanOrEqual(4);
      expect(l.recap.length).toBe(3);
      l.steps.forEach((s, i) => {
        const start = { ...INITIAL, ...l.initial };
        // a fresh step with audio off and nothing touched must not count as done
        expect(s.check(base({ audioRunning: false }, start, start)), `${l.id} step ${i + 1}`).toBe(false);
      });
    }
  });
  it("C0.1: each input is checked separately, and the remark reports what was done", () => {
    expect(step("C0.1", 0).check(base())).toBe(true);
    expect(step("C0.1", 1).check(base({ played: { mouse: 0, keys: 3, midi: 0 } }))).toBe(false);
    expect(step("C0.1", 2).check(base({ played: { mouse: 0, keys: 1, midi: 0 } }))).toBe(true);
    expect(step("C0.1", 3).check(base({ holdOn: true, held: [60] }))).toBe(true);
    const done = base({}, { volumeDb: -20 }, { volumeDb: -12 });
    expect(step("C0.1", 4).check(done)).toBe(true);
    expect(step("C0.1", 4).check({ ...done, holdOn: true })).toBe(false);
    expect(step("C0.1", 4).remark!(done)).toBe("You settled on -20 dB, 8 dB below where it started.");
  });
  it("C0.2: frequency targets have tolerances and the octave step needs a real doubling", () => {
    expect(step("C0.2", 1).check(base({}, { freeHz: 590 }, { freeHz: 300 }))).toBe(false);
    expect(step("C0.2", 1).check(base({}, { freeHz: 600 }, { freeHz: 300 }))).toBe(true);
    expect(step("C0.2", 2).check(base({}, { freeHz: 222 }))).toBe(true);
    expect(step("C0.2", 3).check(base({}, { freeHz: 446 }))).toBe(false);
    expect(step("C0.2", 4).remark!(base({}, { freeHz: 884 }))).toMatch(/^You landed on 884 Hz\./);
  });
  it("C0.3: decibel steps are measured from where each step began", () => {
    expect(step("C0.3", 1).check(base({}, { volumeDb: -12 }, { volumeDb: -6 }))).toBe(true);
    expect(step("C0.3", 1).check(base({}, { volumeDb: -9 }, { volumeDb: -6 }))).toBe(false);
    expect(step("C0.3", 3).check(base({}, { volumeDb: -6 }, { volumeDb: -18 }))).toBe(true);
    expect(step("C0.3", 4).check(base({ flags: { ack: true } }))).toBe(true);
  });
  it("C0.4 and C1.1: shape steps need the right shape, and switching is counted", () => {
    expect(step("C0.4", 0).check(base({ heldSeconds: 2.1, held: [60] }, { shape: "sine" }))).toBe(true);
    expect(step("C0.4", 3).check(base({ changes: { shape: 3 } }))).toBe(false);
    expect(step("C0.4", 3).check(base({ changes: { shape: 4 } }))).toBe(true);
    expect(step("C1.1", 2).check(base({}, { shape: "triangle" }))).toBe(false);
    expect(step("C1.1", 2).check(base({}, { shape: "square" }))).toBe(true);
    expect(step("C1.1", 4).check(base({ distinctNotes: 2, changes: { shape: 1 } }, { shape: "sine" }))).toBe(true);
  });
  it("C1.2: pitch steps check exact values, fine has a tolerance", () => {
    expect(step("C1.2", 0).check(base({}, { octave: -1 }))).toBe(true);
    expect(step("C1.2", 2).check(base({}, { octave: 0, semitone: 7 }))).toBe(true);
    expect(step("C1.2", 2).check(base({}, { octave: -2, semitone: 7 }))).toBe(false);
    expect(step("C1.2", 3).check(base({}, { fine: 20 }))).toBe(true);
    expect(step("C1.2", 3).check(base({}, { fine: 40 }))).toBe(false);
    expect(step("C1.2", 3).remark!(base({}, { fine: 18 }))).toMatch(/^You set 18 cents\./);
  });
});

import { guideContext, loadDone, saveDone, suggestNext } from "../src/course/progress";

describe("progress and the guide's context", () => {
  it("suggests the first unfinished lesson whose prerequisites are done", () => {
    expect(suggestNext(LESSONS, [])!.id).toBe("C0.1");
    expect(suggestNext(LESSONS, ["C0.1"])!.id).toBe("C0.2");
    expect(suggestNext(LESSONS, ["C0.1", "C0.2", "C0.3"])!.id).toBe("C0.4");
    // lessons can be taken out of order; the suggestion still respects what each builds on
    expect(suggestNext(LESSONS, ["C1.2"])!.id).toBe("C0.1");
    expect(suggestNext(LESSONS, LESSONS.map((l) => l.id))).toBeUndefined();
  });
  it("remembers progress, and survives missing or broken storage", () => {
    const mem: Record<string, string> = {};
    const store = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; } };
    saveDone(["C0.1", "C1.1"], store);
    expect(loadDone(store)).toEqual(["C0.1", "C1.1"]);
    expect(loadDone({ getItem: () => "{not json" })).toEqual([]);
    expect(loadDone({ getItem: () => { throw new Error("blocked"); } })).toEqual([]);
    expect(() => saveDone(["x"], { setItem: () => { throw new Error("full"); } })).not.toThrow();
  });
  it("tells the guide the lesson, step, settings and finished lessons, with the topic on the first line", () => {
    const l = LESSONS.find((x) => x.id === "C1.2")!;
    const text = guideContext(l, 1, "wave shape saw, volume -12 dB, octave -1, semitone 0, fine 0 cents", LESSONS, ["C0.1"]);
    expect(text.split("\n")[0]).toBe("Octave, semitone and fine");
    expect(text).toContain("step 2 of 5: Set Octave to -2.");
    expect(text).toContain("octave -1");
    expect(text).toContain("Lessons already finished: Playing the synth.");
    expect(text).toContain("not Serum");
    expect(text.length).toBeLessThan(2000);
  });
});

import { allMatch, compareSetting, compareToTarget } from "../src/course/match";

describe("hear it first, and match by ear", () => {
  it("every demo is a short, audible, in-order set of tones", () => {
    const withDemo = LESSONS.filter((l) => l.demo);
    expect(withDemo.length).toBeGreaterThanOrEqual(5);
    for (const l of withDemo) {
      const tones = l.demo!.tones;
      expect(tones.length, l.id).toBeGreaterThanOrEqual(2);
      for (const t of tones) {
        expect(!!t.patch || (!!t.shape && !!t.hz), `${l.id}: a tone needs a patch or a shape and frequency`).toBe(true);
        if (t.hz) { expect(t.hz).toBeGreaterThan(40); expect(t.hz).toBeLessThan(4000); }
        expect(t.gainDb ?? -8).toBeLessThanOrEqual(0);
      }
      expect(tones.at(-1)!.at + tones.at(-1)!.seconds, l.id).toBeLessThan(8);
      expect(tones.map((t) => t.at)).toEqual([...tones.map((t) => t.at)].sort((a, b) => a - b));
    }
    // the loudness demo really steps down by 6 dB each time
    expect(LESSONS.find((l) => l.id === "C0.3")!.demo!.tones.map((t) => t.gainDb)).toEqual([-6, -12, -18]);
  });
  it("says which way a setting is off without revealing the target", () => {
    expect(compareSetting("octave", { ...INITIAL, octave: 0 }, { octave: -1 })).toBe("too high");
    expect(compareSetting("octave", { ...INITIAL, octave: -2 }, { octave: -1 })).toBe("too low");
    expect(compareSetting("shape", { ...INITIAL, shape: "saw" }, { shape: "square" })).toBe("different");
    expect(compareSetting("fine", { ...INITIAL, fine: 8 }, { fine: 0 })).toBe("match"); // within a few cents
    expect(compareSetting("fine", { ...INITIAL, fine: 25 }, { fine: 0 })).toBe("too high");
    const v = compareToTarget({ ...INITIAL, shape: "square", octave: -1, semitone: 5 }, { shape: "square", octave: -1, semitone: 7 }, ["shape", "octave", "semitone"]);
    expect(v).toEqual({ shape: "match", octave: "match", semitone: "too low" });
    expect(allMatch(v)).toBe(false);
  });
  it("every round starts unsolved, is solvable, and only compares what it shows", () => {
    for (const l of LESSONS) for (const [i, r] of (l.rounds ?? []).entries()) {
      const start = { ...INITIAL, ...r.from };
      expect(allMatch(compareToTarget(start, r.target, r.match)), `${l.id} round ${i + 1} starts solved`).toBe(false);
      expect(allMatch(compareToTarget({ ...start, ...r.target }, r.target, r.match)), `${l.id} round ${i + 1}`).toBe(true);
      for (const k of r.match) expect(k in r.target, `${l.id} round ${i + 1} target has ${k}`).toBe(true);
    }
  });
});

import { beatHz, brightness, frameCount, harmonicsA, playedHzB, subHz, unisonOffsets, unisonPans } from "../src/synth/params";

describe("extended synth maths", () => {
  it("beat rate is the frequency difference between the two oscillators, and doubles an octave up", () => {
    const s = { ...INITIAL, bOn: true, fine: -5, bFine: 5 };
    const low = beatHz(s, 45), high = beatHz(s, 57);
    expect(low).toBeCloseTo(Math.abs(playedHz(s, 45) - playedHzB(s, 45)), 9);
    expect(high / low).toBeCloseTo(2, 6);
    expect(beatHz({ ...s, bOn: false }, 45)).toBe(0);
    expect(beatHz({ ...INITIAL, bOn: true }, 45)).toBe(0);
  });
  it("unison voices are spread evenly around the played pitch and across the stereo field", () => {
    expect(unisonOffsets(1, 40)).toEqual([0]);
    expect(unisonOffsets(3, 40)).toEqual([-20, 0, 20]);
    expect(unisonOffsets(5, 40).reduce((a, b) => a + b, 0)).toBeCloseTo(0, 9);
    expect(unisonPans(3, 100)).toEqual([-1, 0, 1]);
    expect(unisonPans(3, 50)).toEqual([-0.5, 0, 0.5]);
    expect(unisonPans(7, 0).every((p) => p === 0)).toBe(true);
  });
  it("the sub sits whole octaves below the key", () => {
    expect(subHz({ ...INITIAL, subOctave: -1 }, 69)).toBeCloseTo(220, 6);
    expect(subHz({ ...INITIAL, subOctave: -2 }, 69)).toBeCloseTo(110, 6);
  });
  it("wavetable position blends neighbouring frames, and the ends are the pure frames", () => {
    const at = (position: number) => harmonicsA({ shape: "saw", table: "basic", position });
    expect(frameCount("basic")).toBe(4);
    expect(Array.from(at(0)).slice(1, 4)).toEqual([1, 0, 0]); // sine
    expect(at(100)[2]).toBeCloseTo(0.5, 6); // saw: harmonic 2 at 1/2
    const mid = at(50); // halfway between triangle and square
    expect(mid[3]!).toBeCloseTo((-1 / 9 + 1 / 3) / 2, 6);
    expect(harmonicsA({ shape: "square", table: "none", position: 80 })[2]).toBe(0);
  });
  it("the bright table really gets brighter along its length", () => {
    const b = [0, 25, 50, 75, 100].map((position) => brightness(harmonicsA({ shape: "saw", table: "bright", position })));
    expect(b).toEqual([...b].sort((x, y) => x - y));
    expect(b[0]).toBe(0);
    expect(b[4]!).toBeGreaterThan(b[1]!);
  });
});

describe("chapter 1 lessons", () => {
  const st = (id: string, n: number) => LESSONS.find((l) => l.id === id)!.steps[n]!;
  it("chapters 0 and 1 come first, in chapter order, and every initial setting is a real setting", () => {
    expect(LESSONS.map((l) => l.id).slice(0, 18)).toEqual(["C0.1", "C0.2", "C0.3", "C0.4", "C1.1", "C1.2", "C1.M", "C1.3", "C1.4", "C1.5", "C1.6", "C1.7", "C1.8", "C1.9", "C1.10", "C1.11", "C1.12", "C1.C"]);
    for (const l of LESSONS) for (const k of Object.keys(l.initial ?? {})) expect(k in INITIAL, `${l.id}: ${k}`).toBe(true);
  });
  it("C1.3: sweeping means visiting both ends, and 'brightest' is judged from the harmonics", () => {
    expect(st("C1.3", 1).check(base({ range: { position: { min: 0, max: 60 } } }, { table: "basic" }))).toBe(false);
    expect(st("C1.3", 1).check(base({ range: { position: { min: 2, max: 100 } } }, { table: "basic" }))).toBe(true);
    expect(st("C1.3", 4).check(base({ changes: { position: 3 } }, { table: "bright", position: 100 }))).toBe(true);
    expect(st("C1.3", 4).check(base({ changes: { position: 3 } }, { table: "bright", position: 20 }))).toBe(false);
    expect(st("C1.3", 2).remark!(base({}, { table: "basic", position: 50 }))).toBe("You stopped at 50%. In this table that sits between triangle and square.");
  });
  it("C1.4: B must match A before it is moved, and the level remark reports the gap", () => {
    expect(st("C1.4", 1).check(base({}, { bOn: true, bShape: "square" }))).toBe(false);
    expect(st("C1.4", 1).check(base({}, { bOn: true }))).toBe(true);
    expect(st("C1.4", 3).check(base({}, { bOn: true, bLevelDb: -5 }))).toBe(false);
    expect(st("C1.4", 3).remark!(base({}, { bOn: true, bLevelDb: -9 }))).toMatch(/^You put B 9 dB under A\./);
    expect(st("C1.4", 4).check(base({}, { bOn: true, bSemitone: 7 }))).toBe(true);
  });
  it("C1.5: the beat-rate target depends on the key being held", () => {
    const tuned = { bOn: true, octave: -1, bOctave: -1, fine: -14, bFine: 14 };
    const rate = beatHz({ ...INITIAL, ...tuned }, 45);
    expect(rate).toBeGreaterThan(0.8);
    const s = base({ lastNote: 45 }, tuned);
    expect(st("C1.5", 2).check(s)).toBe(rate >= 3.5 && rate <= 4.5);
    expect(st("C1.5", 2).check(base({ lastNote: null }, tuned))).toBe(false);
    // a 10-cent gap is right for step 2, but only with A below B as instructed
    expect(st("C1.5", 1).check(base({}, { bOn: true, fine: -5, bFine: 5 }))).toBe(true);
    expect(st("C1.5", 1).check(base({}, { bOn: true, fine: 5, bFine: 15 }))).toBe(false);
    // step 4 must be done by changing key, not by changing the gap
    const wide = { bOn: true, octave: -1, bOctave: -1, fine: -30, bFine: 30 };
    expect(st("C1.5", 3).check(base({ lastNote: 69, played: { mouse: 1, keys: 0, midi: 0 } }, wide))).toBe(beatHz({ ...INITIAL, ...wide }, 69) >= 6.5);
    expect(st("C1.5", 3).check(base({ lastNote: 69, played: { mouse: 1, keys: 0, midi: 0 }, changes: { fine: 1 } }, wide))).toBe(false);
    expect(st("C1.5", 4).remark!(base({}, { bOn: true, fine: -30, bFine: 30 }))).toMatch(/past a quarter-tone/);
  });
  it("C1.6: 'push it too far, then back off' needs both halves", () => {
    expect(st("C1.6", 4).check(base({ range: { detune: { min: 10, max: 80 } } }, { voices: 7, detune: 80 }))).toBe(false);
    expect(st("C1.6", 4).check(base({ range: { detune: { min: 10, max: 80 } } }, { voices: 7, detune: 30 }))).toBe(true);
    expect(st("C1.6", 4).check(base({ range: { detune: { min: 10, max: 40 } } }, { voices: 7, detune: 20 }))).toBe(false);
  });
  it("C1.7 and C1.8: sub level, noise type and phase checks", () => {
    expect(st("C1.7", 2).check(base({ range: { subLevelDb: { min: -6, max: 0 } } }, { subOn: true, subLevelDb: -9 }))).toBe(true);
    expect(st("C1.7", 2).check(base({ range: { subLevelDb: { min: -6, max: -4 } } }, { subOn: true, subLevelDb: -9 }))).toBe(false);
    expect(st("C1.7", 3).check(base({}, { noiseOn: true, noiseType: "white", noiseLevelDb: -6 }))).toBe(false);
    const sq = { shape: "square" as const, bShape: "square" as const, bOn: true };
    expect(st("C1.8", 2).check(base({}, { ...sq, bPhase: 180 }))).toBe(true);
    expect(st("C1.8", 2).check(base({}, { ...sq, phase: 90, bPhase: 270 }))).toBe(true);
    expect(st("C1.8", 2).check(base({}, { ...sq, bPhase: 90 }))).toBe(false);
    expect(st("C1.8", 2).check(base({}, { ...sq, bPhase: 180, bFine: 5 }))).toBe(false); // must be the same pitch to cancel
    expect(st("C1.8", 2).check(base({}, { ...sq, bShape: "saw", bPhase: 180 }))).toBe(false);
  });
});

import { CHAPTER_2 } from "../src/course/lessons/chapter2";
import { driveCurve, effectiveCutoff, filterResponseDb, filterStages, isThrough, peakAboveBodyDb, resonanceQ, resonanceTrim } from "../src/synth/filter";

describe("filter maths", () => {
  const on = (over: Partial<SynthState> = {}): SynthState => ({ ...INITIAL, filterOn: true, cutoff: 1000, ...over });
  const at = (s: SynthState, f: number, note: number | null = null) => filterResponseDb(s, f, note);
  it("a switched-off filter lets everything through unchanged", () => {
    for (const f of [50, 1000, 15000]) expect(at({ ...INITIAL, cutoff: 300, resonance: 80 }, f)).toBeCloseTo(0, 9);
    expect(filterStages(INITIAL, 60).every(isThrough)).toBe(true);
    expect(resonanceTrim({ ...INITIAL, resonance: 100 })).toBe(1);
  });
  it("low-pass: flat below, 3 dB down at the cutoff, then 12 or 24 dB per octave", () => {
    expect(at(on(), 60)).toBeCloseTo(0, 1);
    expect(at(on(), 1000)).toBeCloseTo(-3, 1);
    expect(at(on(), 2000) - at(on(), 4000)).toBeGreaterThan(11.5);
    expect(at(on(), 2000) - at(on(), 4000)).toBeLessThan(13.5);
    const steep = on({ slope: "24" });
    expect(at(steep, 2000) - at(steep, 4000)).toBeGreaterThan(23);
    expect(at(steep, 2000) - at(steep, 4000)).toBeLessThan(27);
    expect(at(steep, 60)).toBeCloseTo(0, 1);
  });
  it("high-pass mirrors it, band-pass keeps a slice, notch removes one", () => {
    const high = on({ filterType: "high" });
    expect(at(high, 12000)).toBeCloseTo(0, 0);
    expect(at(high, 250) - at(high, 125)).toBeGreaterThan(11.5);
    const band = on({ filterType: "band" });
    expect(at(band, 1000)).toBeCloseTo(0, 6);
    expect(at(band, 100)).toBeLessThan(-12);
    expect(at(band, 10000)).toBeLessThan(-12);
    // more resonance, narrower slice
    expect(at(on({ filterType: "band", resonance: 70 }), 500)).toBeLessThan(at(band, 500) - 12);
    const notch = on({ filterType: "notch" });
    expect(at(notch, 1000)).toBeLessThan(-60);
    expect(at(notch, 100)).toBeGreaterThan(-1);
    expect(at(notch, 10000)).toBeGreaterThan(-1);
  });
  it("resonance raises a peak at the cutoff and turns the body down", () => {
    expect(resonanceQ(0)).toBeCloseTo(Math.SQRT1_2, 9);
    expect(resonanceQ(100)).toBeCloseTo(40, 9);
    const peaks = [0, 25, 50, 75, 100].map((resonance) => peakAboveBodyDb(on({ resonance })));
    expect(peaks).toEqual([...peaks].sort((a, b) => a - b));
    expect(peaks[0]!).toBeLessThan(0.5);
    expect(peaks[4]!).toBeGreaterThan(28);
    expect(at(on({ resonance: 100 }), 60)).toBeLessThan(at(on(), 60) - 12);
    expect(at(on({ resonance: 100 }), 1000)).toBeGreaterThan(10);
  });
  it("key tracking pivots on middle C and at 100% moves an octave per octave", () => {
    const s = on({ cutoff: 500, keyTrack: 100 });
    expect(effectiveCutoff(s, 60)).toBeCloseTo(500, 6);
    expect(effectiveCutoff(s, 72)).toBeCloseTo(1000, 6);
    expect(effectiveCutoff(s, 48)).toBeCloseTo(250, 6);
    expect(effectiveCutoff({ ...s, keyTrack: 50 }, 84)).toBeCloseTo(1000, 6);
    expect(effectiveCutoff({ ...s, keyTrack: 0 }, 84)).toBe(500);
    expect(effectiveCutoff(s, null)).toBe(500);
    expect(effectiveCutoff({ cutoff: 20000, keyTrack: 100 }, 96)).toBe(20000);
    // the curve moves with the key: the 3 dB point follows
    expect(filterResponseDb(s, 1000, 72)).toBeCloseTo(-3, 1);
  });
  it("drive at zero is a straight line; above zero it flattens peaks, symmetrically and within bounds", () => {
    const clean = driveCurve(0, 9);
    expect(Array.from(clean)).toEqual([-4, -3, -2, -1, 0, 1, 2, 3, 4]);
    const hot = driveCurve(80, 2049);
    expect(hot[1024]).toBe(0);
    for (let i = 0; i < 1024; i++) { expect(hot[i]!).toBeCloseTo(-hot[2048 - i]!, 6); expect(hot[i + 1]!).toBeGreaterThanOrEqual(hot[i]!); }
    // flattened: the top of the curve barely rises while the middle is steep
    expect(hot[2048]! - hot[1536]!).toBeLessThan(0.01);
    expect(hot[1040]! - hot[1024]!).toBeGreaterThan(0.1);
    expect(Math.max(...hot)).toBeLessThan(1);
  });
});

describe("chapter 2 lessons", () => {
  const st = (id: string, n: number) => LESSONS.find((l) => l.id === id)!.steps[n]!;
  it("the filter chapter follows chapter 1 and uses only real settings and cards that exist", async () => {
    expect(LESSONS.map((l) => l.id).slice(18, 28)).toEqual(["C2.1", "C2.2", "C2.3", "C2.4", "C2.5", "C2.6", "C2.7", "C2.8", "C2.9", "C2.C"]);
    const { readdirSync } = await import("node:fs");
    const cards = readdirSync("knowledge-cards").map((f) => f.replace(".md", ""));
    for (const l of CHAPTER_2) {
      for (const k of Object.keys(l.initial ?? {})) expect(k in INITIAL, `${l.id}: ${k}`).toBe(true);
      for (const c of l.cardIds) expect(cards, `${l.id}: card ${c}`).toContain(c);
    }
  });
  it("C2.1: the cutoff has to come down, the curve has to be dragged, and the remark counts harmonics", () => {
    expect(st("C2.1", 2).check(base({}, { filterOn: true, cutoff: 1000 }))).toBe(true);
    expect(st("C2.1", 2).check(base({}, { filterOn: false, cutoff: 1000 }))).toBe(false);
    expect(st("C2.1", 3).remark!(base({ lastNote: 57 }, { filterOn: true, cutoff: 230 }))).toMatch(/^At 230 Hz only the lowest harmonic of your note/);
    expect(st("C2.1", 3).remark!(base({ lastNote: 45 }, { filterOn: true, cutoff: 240 }))).toMatch(/only the lowest 2 harmonics/);
    const swept = { range: { cutoff: { min: 300, max: 1300 } } };
    expect(st("C2.1", 4).check(base(swept, { filterOn: true }))).toBe(false); // sliders alone do not count
    expect(st("C2.1", 4).check(base({ ...swept, flags: { curve: true } }, { filterOn: true }))).toBe(true);
    expect(st("C2.1", 4).check(base({ range: { cutoff: { min: 300, max: 1100 } }, flags: { curve: true } }, { filterOn: true }))).toBe(false);
  });
  it("C2.2: the remark reports the real height of the peak", () => {
    const s = base({}, { filterOn: true, cutoff: 1200, resonance: 90 });
    expect(st("C2.2", 3).check(s)).toBe(true);
    expect(st("C2.2", 3).remark!(s)).toContain(`about ${Math.round(peakAboveBodyDb(s.state))} dB above`);
    expect(st("C2.2", 4).check(base({ changes: { resonance: 5 } }, { filterOn: true, resonance: 30 }))).toBe(true);
    expect(st("C2.2", 4).check(base({ changes: { resonance: 5 } }, { filterOn: true, resonance: 70 }))).toBe(false);
  });
  it("C2.3 to C2.6: type, slope, drive and key-track steps check the setting they teach", () => {
    expect(st("C2.3", 2).check(base({}, { filterOn: true, filterType: "high", cutoff: 3500 }))).toBe(true);
    expect(st("C2.3", 2).check(base({}, { filterOn: true, filterType: "low", cutoff: 3500 }))).toBe(false);
    expect(st("C2.3", 5).check(base({ range: { cutoff: { min: 400, max: 1700 } } }, { filterOn: true, filterType: "notch" }))).toBe(true);
    expect(st("C2.4", 2).check(base({ changes: { slope: 4 } }))).toBe(true);
    expect(st("C2.4", 3).remark!(base({}, { slope: "24", cutoff: 1100 }, { cutoff: 600 }))).toMatch(/^You went from 600 Hz to 1\.10 kHz\./);
    expect(st("C2.5", 4).check(base({}, { bOn: true, bSemitone: 7, drive: 60 }))).toBe(true);
    expect(st("C2.5", 4).check(base({}, { bOn: true, bSemitone: 7, drive: 20 }))).toBe(false);
    const tracked = base({ distinctNotes: 2, lastNote: 72 }, { filterOn: true, cutoff: 700, keyTrack: 100 });
    expect(st("C2.6", 2).check(tracked)).toBe(true);
    expect(st("C2.6", 2).remark!(tracked)).toBe("On the last key you played the cutoff sat at 1.40 kHz, though the control still says 700 Hz.");
  });
  it("C2.7 starts as noise alone through the filter, and ends with the oscillator back", () => {
    const l = LESSONS.find((x) => x.id === "C2.7")!;
    expect(dbToGain(l.initial!.aLevelDb!)).toBe(0);
    expect(l.initial!.noiseOn).toBe(true);
    expect(st("C2.7", 4).check(base({}, { keyTrack: 100, cutoff: 262 }))).toBe(true);
    expect(st("C2.7", 5).check(base({ played: { mouse: 1, keys: 0, midi: 0 } }, { aLevelDb: -12 }))).toBe(true);
  });
  it("cutoff is matched by ear in octaves, not hertz", () => {
    expect(compareSetting("cutoff", { ...INITIAL, cutoff: 850 }, { cutoff: 700 })).toBe("match");
    expect(compareSetting("cutoff", { ...INITIAL, cutoff: 1000 }, { cutoff: 700 })).toBe("too high");
    expect(compareSetting("cutoff", { ...INITIAL, cutoff: 500 }, { cutoff: 700 })).toBe("too low");
    expect(compareSetting("slope", { ...INITIAL, slope: "12" }, { slope: "24" })).toBe("different");
  });
});

import { CHAPTERS, chapterOf, placeOf } from "../src/course/lessons";

describe("how lessons are labelled for the learner", () => {
  it("every lesson belongs to a named chapter and has a place in it", () => {
    for (const l of LESSONS) expect(CHAPTERS[chapterOf(l)], l.id).toBeTruthy();
    expect(placeOf(LESSONS.find((l) => l.id === "C0.1")!)).toEqual({ chapter: "Sound itself", number: 1, of: 4 });
    expect(placeOf(LESSONS.find((l) => l.id === "C2.5")!)).toEqual({ chapter: "Filters", number: 5, of: 10 });
    expect(placeOf(LESSONS.find((l) => l.id === "C1.C")!)).toEqual({ chapter: "Oscillators", number: 14, of: 14 });
  });
  it("no lesson text shown to the learner refers to another lesson by its code", () => {
    for (const l of LESSONS) {
      const shown = [l.title, l.outcome, ...l.idea, ...l.recap, l.inSerum ?? "", l.demo?.caption ?? "", ...l.steps.flatMap((s) => [s.do, s.hear, s.target])].join(" ");
      expect(shown, l.id).not.toMatch(/\bC\d\.[\dMC]\b/);
    }
  });
});

import { fromTravel, isBox, nudge, shortLabel, toTravel } from "../src/ui/synth/Controls";
import { FX_MODULES, MACRO_MODULES, MOD_MODULES, MODULES, wavePath } from "../src/ui/synth/Rack";

describe("knobs and the module rack", () => {
  it("a knob's travel covers its whole range, in octaves for wide-ranging settings, and snaps to steps", () => {
    const cutoff = PARAMS.cutoff!, res = PARAMS.resonance!, track = PARAMS.keyTrack!;
    expect(toTravel(cutoff, 20)).toBe(0);
    expect(toTravel(cutoff, 20000)).toBeCloseTo(1, 9);
    expect(toTravel(cutoff, 2000) - toTravel(cutoff, 1000)).toBeCloseTo(toTravel(cutoff, 400) - toTravel(cutoff, 200), 9);
    expect(fromTravel(res, 0.5)).toBe(50);
    expect(fromTravel(track, 0.52)).toBe(50); // steps of 5
    expect(fromTravel(res, 2)).toBe(100);
    expect(fromTravel(res, -1)).toBe(0);
    for (const v of [20, 262, 1000, 20000]) expect(fromTravel(cutoff, toTravel(cutoff, v))).toBe(v);
  });
  it("arrow keys move one exact step, ten with Shift, and never leave the range", () => {
    const res = PARAMS.resonance!, cutoff = PARAMS.cutoff!, oct = PARAMS.octave!;
    expect(nudge(res, 40, 1, false)).toBe(41);
    expect(nudge(res, 40, -1, true)).toBe(30);
    expect(nudge(res, 99, 1, true)).toBe(100);
    expect(nudge(oct, 3, 1, false)).toBe(3);
    expect(nudge(cutoff, 50, 1, false)).toBe(51); // never less than 1 Hz
    expect(nudge(cutoff, 5000, 1, false)).toBe(5050); // about 1% higher up
    expect(nudge(cutoff, 5000, -1, true)).toBe(4500);
  });
  it("every setting has a home: one module panel, or the main volume", () => {
    const groups = [...MODULES, ...MOD_MODULES, ...FX_MODULES, ...MACRO_MODULES].flatMap((m) => m.groups);
    expect(new Set(groups).size).toBe(groups.length);
    for (const spec of Object.values(PARAMS)) expect(spec.group === "Master" || groups.includes(spec.group), spec.label).toBe(true);
    for (const m of MODULES) if (m.toggle) expect(PARAMS[m.toggle]!.kind).toBe("toggle");
    expect(isBox("octave")).toBe(true);
    expect(isBox("cutoff")).toBe(false);
    expect(shortLabel("B level")).toBe("level");
    expect(shortLabel("Bright")).toBe("Bright");
  });
  it("the wave drawn on an oscillator panel comes from its harmonics and start phase", () => {
    const y = (path: string, i: number) => Number(path.split(" L")[i]!.split(" ")[1]);
    const sine = wavePath([0, 1], 0, undefined, 200, 64, 8);
    expect(y(sine, 2)).toBeLessThan(10); // a quarter of the way through, a sine is at its top (small y)
    expect(y(sine, 6)).toBeGreaterThan(54);
    const shifted = wavePath([0, 1], 0.5, undefined, 200, 64, 8);
    expect(y(shifted, 2)).toBeGreaterThan(54); // half a cycle later it is upside down
  });
});

import { adsr, envLevel, lfoValue, modDepth, routes, routesTo, SOURCES } from "../src/synth/mod";
import { ringSpan } from "../src/ui/synth/Controls";
import { envPath, lfoPath } from "../src/ui/synth/Rack";

describe("envelopes and LFOs", () => {
  it("the starting patch is unchanged by them: full sustain, nothing connected", () => {
    expect(adsr(INITIAL, 1).sustain).toBe(1);
    expect(routes(INITIAL)).toEqual([]);
  });
  it("an envelope rises over the attack, eases to the sustain level, and fades after the note is let go", () => {
    const e = { attack: 0.1, decay: 0.4, sustain: 0.25, release: 0.2 };
    expect(envLevel(e, 0, 2)).toBe(0);
    expect(envLevel(e, 0.05, 2)).toBeCloseTo(0.5, 9);
    expect(envLevel(e, 0.1, 2)).toBeCloseTo(1, 9);
    expect(envLevel(e, 0.5, 2)).toBeGreaterThan(0.25);
    expect(envLevel(e, 0.5, 2)).toBeLessThan(0.27); // effectively at sustain once the decay time has passed
    expect(envLevel(e, 1.5, 2)).toBeCloseTo(0.25, 3);
    expect(envLevel(e, 2.2, 2)).toBeLessThan(0.01);
    expect(envLevel({ ...e, sustain: 1 }, 1, 2)).toBe(1);
  });
  it("LFO shapes swing between -1 and 1 and repeat every cycle", () => {
    expect(lfoValue("sine", 0.25)).toBeCloseTo(1, 9);
    expect(lfoValue("triangle", 0.25)).toBeCloseTo(1, 9);
    expect(lfoValue("triangle", 0.75)).toBeCloseTo(-1, 9);
    expect(lfoValue("square", 0.2)).toBe(1);
    expect(lfoValue("square", 0.7)).toBe(-1);
    expect(lfoValue("saw", 0.25)).toBeCloseTo(0.5, 9);
    for (const shape of ["sine", "triangle", "saw", "square"] as const) expect(lfoValue(shape, 1.3)).toBeCloseTo(lfoValue(shape, 0.3), 9);
  });
  it("a connection is a source with a destination; the amount sets how far it moves it", () => {
    const s: SynthState = { ...INITIAL, lfo1Dest: "cutoff", lfo1Amount: 50, lfo3Dest: "cutoff", lfo3Amount: 0, env2Dest: "fine", env2Amount: -100 };
    expect(routes(s).map((r) => `${r.source.id}>${r.dest}`)).toEqual(["env2>fine", "lfo1>cutoff", "lfo3>cutoff"]);
    expect(routesTo(s, "cutoff").map((r) => r.source.id)).toEqual(["lfo1"]); // a zero amount draws no ring
    expect(modDepth("cutoff", 50)).toBe(3000); // 2.5 octaves, in cents
    expect(modDepth("fine", -100)).toBe(-1200);
    expect(modDepth("aLevelDb", 80)).toBeCloseTo(0.8, 9);
    expect(new Set(SOURCES.map((x) => x.color)).size).toBe(SOURCES.length);
  });
  it("a knob's ring shows the stretch its source sweeps: both ways for an LFO, one way for an envelope", () => {
    expect(ringSpan(0.5, 40, "lfo")).toEqual([0.3, 0.7]);
    expect(ringSpan(0.5, -40, "lfo")).toEqual([0.3, 0.7]);
    expect(ringSpan(0.5, 40, "env")).toEqual([0.5, 0.7]);
    expect(ringSpan(0.5, -40, "env")).toEqual([0.3, 0.5]);
    expect(ringSpan(0.9, 100, "lfo")).toEqual([0.4, 1]);
  });
  it("the envelope and LFO pictures are drawn from the settings", () => {
    const ys = (path: string) => path.split(/[ML]/).filter(Boolean).map((p) => Number(p.trim().split(" ")[1]));
    const env = ys(envPath({ attack: 0.2, decay: 0.2, sustain: 0.5, release: 0.3 }));
    expect(env[0]).toBe(59); // starts at the bottom
    expect(Math.min(...env)).toBeLessThan(8); // reaches the top
    expect(env.at(-1)!).toBeGreaterThan(55); // and returns
    const sq = ys(lfoPath("square"));
    expect(new Set(sq).size).toBe(2);
  });
});

import { relatedLessons } from "../src/course/related";
import { shiftOctave, KEY_OCTAVES } from "../src/synth/useSynth";

describe("the guide points to lessons, and the keyboard shifts octaves", () => {
  it("a question about a topic finds the lesson that teaches it", () => {
    const ids = (q: string) => relatedLessons(q, LESSONS).map((l) => l.id);
    expect(ids("What does resonance do on the filter?")[0]).toBe("C2.2");
    expect(ids("how does unison work")[0]).toBe("C1.6");
    expect(ids("why do detuned oscillators sound like they are moving?")).toContain("C1.5");
    expect(ids("what is key tracking")[0]).toBe("C2.6");
    expect(ids("How do I automate the tempo of my track?")).toEqual([]);
    expect(ids("the of and")).toEqual([]);
    expect(relatedLessons("filter cutoff resonance slope drive", LESSONS).length).toBeLessThanOrEqual(2);
  });
  it("Z and X move the computer keyboard an octave at a time, within limits", () => {
    expect(shiftOctave(0, 1)).toBe(1);
    expect(shiftOctave(0, -1)).toBe(-1);
    expect(shiftOctave(KEY_OCTAVES, 1)).toBe(KEY_OCTAVES);
    expect(shiftOctave(-KEY_OCTAVES, -1)).toBe(-KEY_OCTAVES);
  });
});

import { CHAPTER_3 } from "../src/course/lessons/chapter3";
import { envPoints } from "../src/ui/synth/Views";

describe("chapter 3 lessons", () => {
  const st = (id: string, n: number) => LESSONS.find((l) => l.id === id)!.steps[n]!;
  const hit = { played: { mouse: 2, keys: 0, midi: 0 } };
  it("the envelope chapter follows the filters and starts from real settings", () => {
    expect(LESSONS.map((l) => l.id).slice(36, 43)).toEqual(["C3.1", "C3.2", "C3.3", "C3.4", "C3.5", "C3.6", "C3.C"]);
    for (const l of CHAPTER_3) for (const k of Object.keys(l.initial ?? {})) expect(k in INITIAL, `${l.id}: ${k}`).toBe(true);
    expect(placeOf(LESSONS.find((l) => l.id === "C3.4")!)).toEqual({ chapter: "Envelopes", number: 4, of: 7 });
  });
  it("C3.1 and C3.2: each stage is checked by its own setting, and shapes by all four", () => {
    expect(st("C3.1", 1).check(base(hit, { envA: 500 }))).toBe(true);
    expect(st("C3.1", 1).check(base(hit, { envA: 50 }))).toBe(false);
    expect(st("C3.1", 2).check(base(hit, { envA: 5, envS: 0, envD: 300 }))).toBe(true);
    expect(st("C3.1", 3).check(base({ longestHeld: 2.2 }, { envS: 50 }))).toBe(true); // still counts after the key is let go
    expect(st("C3.1", 4).remark!(base(hit, { envA: 5, envD: 300, envS: 50, envR: 1000 }))).toBe("Your envelope now: attack 5 ms, decay 300 ms, sustain 50%, release 1.00 s. Three times and one level.");
    expect(st("C3.1", 5).check(base({ ...hit, flags: { envelope: true } }))).toBe(true);
    expect(st("C3.2", 1).check(base(hit, { envS: 0, envD: 300, envR: 200 }))).toBe(true);
    expect(st("C3.2", 1).check(base(hit, { envS: 60, envD: 300, envR: 200 }))).toBe(false);
    expect(st("C3.2", 2).check(base(hit, { envA: 600, envS: 80, envR: 1200 }))).toBe(true);
  });
  it("C3.4 to C3.6: the envelope has to be sent to the right place, and the remark does the arithmetic", () => {
    expect(st("C3.4", 1).check(base(hit, { env2Dest: "cutoff" }))).toBe(true);
    expect(st("C3.4", 1).check(base(hit, { env2Dest: "fine" }))).toBe(false);
    expect(st("C3.4", 5).check(base(hit, { cutoff: 2000, env2Amount: -40 }))).toBe(true);
    expect(st("C3.5", 1).remark!(base(hit, { env2Amount: 100, env2D: 60 }))).toBe("At 100% each note starts 12 semitones high and falls in 60 ms.");
    expect(st("C3.5", 3).check(base(hit, { bOn: true, env2Dest: "bFine", env2Amount: 60 }))).toBe(true);
    expect(st("C3.6", 1).check(base(hit, { filterType: "high" }))).toBe(true);
    expect(st("C3.6", 3).check(base(hit, { filterType: "band", cutoff: 1000, env2Amount: -30 }))).toBe(true);
  });
  it("times are matched by ear as ratios: within double or half", () => {
    expect(compareSetting("envA", { ...INITIAL, envA: 900 }, { envA: 500 })).toBe("match");
    expect(compareSetting("envA", { ...INITIAL, envA: 1200 }, { envA: 500 })).toBe("too high");
    expect(compareSetting("envR", { ...INITIAL, envR: 100 }, { envR: 1500 })).toBe("too low");
    expect(compareSetting("env2Amount", { ...INITIAL, env2Amount: 70 }, { env2Amount: 85 })).toBe("match");
    expect(compareSetting("env2Amount", { ...INITIAL, env2Amount: 60 }, { env2Amount: -60 })).toBe("too high");
  });
  it("the draggable envelope's points follow the settings in order: attack, decay and sustain, release", () => {
    const quick = envPoints({ ...INITIAL, envA: 1, envD: 1, envS: 100, envR: 1 }, 1);
    const slow = envPoints({ ...INITIAL, envA: 5000, envD: 5000, envS: 0, envR: 5000 }, 1);
    expect(slow.a.x).toBeGreaterThan(quick.a.x);
    expect(slow.d.y).toBe(slow.bottom); // no sustain: the middle point sits on the floor
    expect(quick.d.y).toBe(quick.top);
    for (const p of [quick, slow]) { expect(p.a.x).toBeLessThanOrEqual(p.d.x); expect(p.d.x).toBeLessThan(p.held.x); expect(p.held.x).toBeLessThanOrEqual(p.r.x); expect(p.r.x).toBeLessThanOrEqual(320); }
  });
});

import { CHAPTER_4 } from "../src/course/lessons/chapter4";

describe("chapter 4 lessons", () => {
  const st = (id: string, n: number) => LESSONS.find((l) => l.id === id)!.steps[n]!;
  it("the LFO chapter follows the envelopes and starts from real settings", () => {
    expect(LESSONS.map((l) => l.id).slice(43, 50)).toEqual(["C4.1", "C4.2", "C4.3", "C4.4", "C4.5", "C4.6", "C4.C"]);
    for (const l of CHAPTER_4) for (const k of Object.keys(l.initial ?? {})) expect(k in INITIAL, `${l.id}: ${k}`).toBe(true);
    expect(placeOf(LESSONS.find((l) => l.id === "C4.2")!).chapter).toBe("LFOs");
  });
  it("steps check where the LFO is sent as well as its settings, and remarks do the arithmetic", () => {
    expect(st("C4.1", 2).check(base({}, { lfo1Dest: "aLevelDb", lfo1Rate: 0.5 }))).toBe(true);
    expect(st("C4.1", 2).check(base({}, { lfo1Dest: "none", lfo1Rate: 0.5 }))).toBe(false);
    expect(st("C4.1", 4).check(base({ changes: { lfo1Shape: 3 } }, { lfo1Shape: "saw", lfo1Rate: 2 }))).toBe(true);
    expect(st("C4.1", 4).check(base({ changes: { lfo1Shape: 1 } }, { lfo1Shape: "saw", lfo1Rate: 2 }))).toBe(false);
    expect(st("C4.2", 2).remark!(base({}, { lfo1Dest: "cutoff", lfo1Amount: 60 }))).toBe("At 60% the cutoff swings about 3.0 octaves either side of where the knob is set.");
    expect(st("C4.3", 2).check(base({}, { lfo1Dest: "fine", lfo1Amount: 3 }))).toBe(true);
    expect(st("C4.3", 2).check(base({}, { lfo1Dest: "fine", lfo1Amount: 30 }))).toBe(false);
    expect(st("C4.3", 2).remark!(base({}, { lfo1Dest: "fine", lfo1Amount: 3 }))).toMatch(/^3% is about 36 cents each way/);
    expect(st("C4.3", 4).check(base({}, { lfo1Dest: "fine", lfo1Amount: 2, lfo2Dest: "aLevelDb" }))).toBe(true);
  });
  it("rates are matched as ratios and destinations exactly", () => {
    expect(compareSetting("lfo1Rate", { ...INITIAL, lfo1Rate: 4 }, { lfo1Rate: 6 })).toBe("match");
    expect(compareSetting("lfo1Rate", { ...INITIAL, lfo1Rate: 1 }, { lfo1Rate: 6 })).toBe("too low");
    expect(compareSetting("lfo1Dest", { ...INITIAL, lfo1Dest: "aLevelDb" }, { lfo1Dest: "fine" })).toBe("different");
  });
});

import { CHAPTER_5 } from "../src/course/lessons/chapter5";

describe("chapter 5: routes, direction, and modulating a modulator", () => {
  const st = (id: string, n: number) => LESSONS.find((l) => l.id === id)!.steps[n]!;
  it("the modulation chapter follows the LFOs and starts from real settings", () => {
    expect(LESSONS.map((l) => l.id).slice(51, 61)).toEqual(["C5.1", "C5.2", "C5.3", "C5.4", "C5.5", "C5.6", "C5.7", "C5.8", "C5.9", "C5.C"]);
    for (const l of CHAPTER_5) for (const k of Object.keys(l.initial ?? {})) expect(k in INITIAL, `${l.id}: ${k}`).toBe(true);
  });
  it("an LFO set to one way pushes one side only, like an envelope; both ways is the default", () => {
    const s: SynthState = { ...INITIAL, lfo1Dest: "fine", lfo1Amount: 20, lfo2Dest: "cutoff", lfo2Way: "up", env2Dest: "cutoff" };
    expect(routes(s).map((r) => [r.source.id, r.oneWay])).toEqual([["env2", true], ["lfo1", false], ["lfo2", true]]);
    expect(modDepth("lfo1Rate", 50)).toBe(1200); // one octave of speed, in cents
  });
  it("steps check the wiring, and remarks list or compute it", () => {
    expect(st("C5.1", 1).check(base({}, { lfo1Dest: "cutoff", lfo1Amount: 0 }))).toBe(true);
    const three = base({ played: { mouse: 1, keys: 0, midi: 0 } }, { lfo1Dest: "cutoff", lfo1Amount: 40, lfo3Dest: "cutoff", env2Dest: "cutoff" });
    expect(st("C5.1", 5).check(three)).toBe(true);
    expect(st("C5.1", 5).remark!(three)).toBe("Your routes: Env 2 to filter cutoff at 50%; LFO 1 to filter cutoff at 40%; LFO 3 to filter cutoff at 30%. Listed like that, it is what Serum calls the mod matrix.");
    expect(st("C5.2", 2).check(base({}, { lfo1Dest: "fine", lfo1Way: "up", lfo1Shape: "square", lfo1Rate: 2, lfo1Amount: 17 }))).toBe(true);
    expect(st("C5.2", 2).check(base({}, { lfo1Dest: "fine", lfo1Way: "both", lfo1Shape: "square", lfo1Rate: 2, lfo1Amount: 17 }))).toBe(false);
    expect(st("C5.2", 2).remark!(base({}, { lfo1Amount: 17 }))).toMatch(/^17% of 12 semitones is about 2\.0 semitones\./);
    const modmod = base({}, { lfo1Rate: 3, lfo2Dest: "lfo1Rate", lfo2Rate: 0.3, lfo2Amount: 50 });
    expect(st("C5.6", 1).check(base({}, { lfo2Dest: "lfo1Rate", lfo2Rate: 0.3, lfo2Amount: 60 }))).toBe(true);
    expect(st("C5.6", 1).remark!(modmod)).toContain("about 1.0 octaves either side of its setting: from roughly 1.5 to 6 wobbles a second");
  });
});

import { MACRO_CHAPTER } from "../src/course/lessons/macros";
import { applyMacros, macroSlots, slotsTo } from "../src/synth/macros";
import { keyValue, noteLevelBase, velocityValue } from "../src/synth/mod";
import { MACRO_DESTS } from "../src/synth/params";
import { clickVelocity, shiftVelocity } from "../src/synth/useSynth";
import { CHAPTER_ORDER } from "../src/course/lessons";

describe("macros", () => {
  const bite: SynthState = { ...INITIAL, filterOn: true, cutoff: 400, resonance: 10, macro1Dest1: "cutoff", macro1Amt1: 20, macro1Dest2: "resonance", macro1Amt2: 50 };
  it("a macro at zero changes nothing; turned up, it pushes each knob along its travel by its slot's amount", () => {
    expect(applyMacros(bite)).toBe(bite);
    const full = applyMacros({ ...bite, macro1: 100 });
    expect(full.cutoff / 400).toBeCloseTo(4, 1); // 20% of a ten-octave knob is two octaves
    expect(full.resonance).toBe(60);
    const half = applyMacros({ ...bite, macro1: 50 });
    expect(half.cutoff / 400).toBeCloseTo(2, 1);
    expect(half.resonance).toBe(35);
    expect(applyMacros({ ...bite, macro1: 100, macro1Amt1: -100 }).cutoff).toBe(20); // never past the end of the knob
    expect(half.macro1).toBe(50); // the macro itself and everything else are untouched
    expect(half.volumeDb).toBe(INITIAL.volumeDb);
  });
  it("two macros on one knob add, and a slot with no destination or no amount is ignored", () => {
    const two = applyMacros({ ...bite, macro1: 100, macro2: 100, macro2Dest1: "resonance", macro2Amt1: 20, macro3Dest1: "nonsense", macro3: 100 });
    expect(two.resonance).toBe(80);
    expect(macroSlots({ ...bite, macro3Dest1: "nonsense" }).map((m) => m.dest)).toEqual(["cutoff", "resonance"]);
    expect(slotsTo({ ...bite, macro1Amt1: 0 }, "cutoff")).toEqual([]);
    expect(slotsTo(bite, "cutoff")[0]!.name).toBe("Macro 1");
  });
  it("a macro can reach any continuous knob, but not whole-step boxes or other macros", () => {
    for (const id of ["cutoff", "position", "lfo1Rate", "lfo1Amount", "envA", "noiseLevelDb", "velAmount"]) expect(MACRO_DESTS, id).toContain(id);
    for (const id of ["octave", "voices", "macro1", "macro2Amt1", "shape", "filterOn", "freeHz"]) expect(MACRO_DESTS, id).not.toContain(id);
    expect(MACRO_DESTS[0]).toBe("none");
  });
  it("the macro chapter is listed after Modulation, and every recipe wires what it teaches", () => {
    expect(CHAPTER_ORDER.map((c) => CHAPTERS[c])).toEqual(["Sound itself", "Oscillators", "Filters", "Reading your tools", "Envelopes", "LFOs", "Mixed practice", "Modulation", "Macros", "Reshaping the wave", "Effects", "Playing a line", "Notes and chords", "Impacts"]);
    expect(new Set(LESSONS.map((l) => chapterOf(l))).size).toBe(CHAPTER_ORDER.length);
    expect(MACRO_CHAPTER.map((l) => l.id)).toEqual(["C5M.1", "C5M.2", "C5M.3", "C5M.4", "C5M.5", "C5M.6", "C5M.7", "C5M.8", "C5M.9", "C5M.10", "C5M.11", "C5M.12", "C5M.13", "C5M.14", "C5M.15", "C5M.16", "C5M.17", "C5M.18", "C5M.19", "C5M.20", "C5M.21", "C5M.22", "C5M.23", "C5M.24", "C5M.C"]);
    for (const l of MACRO_CHAPTER.slice(0, 7)) {
      // the finished macro, as the demo plays it, really changes the sound between zero and full
      const [zero, , top] = l.demo!.tones.map((t) => applyMacros({ ...INITIAL, ...t.patch }));
      expect(JSON.stringify(zero) === JSON.stringify({ ...top, macro1: 0 }), l.id).toBe(false);
      expect(l.steps.at(-3)!.do, l.id).toMatch(/^Give the macro a name/);
    }
  });
  it("a recipe's steps check the slot, the name, the sweep and the parked position, and the remark lists what moved", () => {
    const l = MACRO_CHAPTER[0]!, wired = { filterOn: true, cutoff: 400, resonance: 10, macro1Dest1: "cutoff", macro1Amt1: 35, macro1Dest2: "resonance", macro1Amt2: 45, macro1Name: "Bite" } as Partial<SynthState>;
    expect(l.steps[1]!.check(base({}, { macro1Dest1: "cutoff", macro1Amt1: 40 }))).toBe(true);
    expect(l.steps[1]!.check(base({}, { macro1Dest1: "resonance", macro1Amt1: 40 }))).toBe(false);
    expect(l.steps[3]!.check(base({}, { macro1Name: "Bite" }))).toBe(true);
    expect(l.steps[3]!.check(base({}, { macro1Name: "  " }))).toBe(false);
    expect(l.steps[4]!.check(base({ range: { macro1: { min: 0, max: 100 } } }, wired))).toBe(true);
    expect(l.steps[4]!.check(base({ range: { macro1: { min: 0, max: 60 } } }, wired))).toBe(false);
    const parked = base({ changes: { macro1: 4 } }, { ...wired, macro1: 50 });
    expect(l.steps[5]!.check(parked)).toBe(true);
    expect(l.steps[5]!.remark!(parked)).toMatch(/^“Bite” at 50% has moved Cutoff from 400 Hz to 1\.3\d kHz, Resonance from 10% to 33%\. One knob, 2 changes\.$/);
  });
});

describe("velocity and key position", () => {
  it("velocity runs 0 to 1, key position -1 to 1 around middle C", () => {
    expect(velocityValue(127)).toBe(1);
    expect(velocityValue(64)).toBeCloseTo(0.5, 2);
    expect(keyValue(60)).toBe(0);
    expect(keyValue(84)).toBe(1);
    expect(keyValue(36)).toBe(-1);
    expect(keyValue(120)).toBe(1);
  });
  it("velocity is a one-way source, and sent to Note level it turns soft notes down, not hard notes up", () => {
    const s: SynthState = { ...INITIAL, velDest: "noteLevel", velAmount: 60, keyDest: "cutoff" };
    expect(routes(s).map((r) => [r.source.id, r.oneWay])).toEqual([["vel", true], ["key", false]]);
    expect(noteLevelBase(s)).toBeCloseTo(0.4, 9); // softest possible note; a full-velocity note adds the 0.6 back
    expect(noteLevelBase(INITIAL)).toBe(1);
    expect(noteLevelBase({ ...s, velAmount: -60 })).toBe(1);
  });
  it("clicking lower on a key strikes harder, and C and V step the letter keys' velocity within limits", () => {
    expect(clickVelocity(0)).toBe(20);
    expect(clickVelocity(1)).toBe(127);
    expect(clickVelocity(0.5)).toBeGreaterThan(60);
    expect(shiftVelocity(100, 1)).toBe(120);
    expect(shiftVelocity(120, 1)).toBe(127);
    expect(shiftVelocity(127, -1)).toBe(120);
    expect(shiftVelocity(20, -1)).toBe(20);
  });
  it("C5.3 needs a soft and a hard note, with velocity sent where the step says", () => {
    const st = (n: number) => LESSONS.find((l) => l.id === "C5.3")!.steps[n]!;
    expect(st(0).check(base({ velocity: { min: 30, max: 120 } }))).toBe(true);
    expect(st(0).check(base({ velocity: { min: 90, max: 120 } }))).toBe(false);
    expect(st(1).check(base({ velocity: { min: 30, max: 120 } }, { velDest: "noteLevel" }))).toBe(true);
    expect(st(2).check(base({ velocity: { min: 30, max: 120 } }, { velDest: "noteLevel" }))).toBe(false);
    expect(st(4).check(base({ distinctNotes: 2 }, { keyDest: "noteLevel", keyAmount: -40 }))).toBe(true);
  });
});

import { fallShape } from "../src/synth/mod";

describe("envelope hold and fall", () => {
  it("hold keeps the level at the top before the decay starts", () => {
    const e = { attack: 0.1, hold: 0.2, decay: 0.4, sustain: 0, release: 0.2 };
    expect(envLevel(e, 0.1, 5)).toBeCloseTo(1, 9);
    expect(envLevel(e, 0.25, 5)).toBe(1);
    expect(envLevel(e, 0.3, 5)).toBeCloseTo(1, 9);
    expect(envLevel(e, 0.5, 5)).toBeLessThan(0.2);
  });
  it("the three falls take the same time but spend it differently, as the lesson's remark says", () => {
    expect(fallShape("straight", 0.25, 0.5)).toBeCloseTo(0.5, 9);
    expect(fallShape("eased", 0.25, 0.5)).toBeCloseTo(0.135, 2); // about an eighth
    expect(fallShape("sharp", 0.25, 0.5)).toBeCloseTo(0.011, 2); // about a hundredth
    expect(fallShape("straight", 0.6, 0.5)).toBe(0);
    for (const bend of ["straight", "eased", "sharp"] as const) expect(fallShape(bend, 0, 0.5)).toBe(1);
    expect(envLevel({ attack: 0.01, decay: 0.5, sustain: 0, release: 0.3, bend: "straight" }, 0.26, 5)).toBeCloseTo(0.5, 2);
  });
  it("the starting patch has no hold and the eased fall it always had", () => {
    expect(adsr(INITIAL, 1)).toMatchObject({ hold: 0, bend: "eased" });
    const st = (n: number) => LESSONS.find((l) => l.id === "C3.3")!.steps[n]!;
    expect(st(1).check(base({ played: { mouse: 2, keys: 0, midi: 0 } }, { envBend: "straight" }))).toBe(true);
    expect(st(3).check(base({ played: { mouse: 2, keys: 0, midi: 0 } }, { envBend: "sharp", envH: 200 }))).toBe(true);
    expect(st(4).remark!(base({}, { envBend: "sharp", envH: 200 }))).toBe("You chose a sharp fall with 200 ms of hold.");
  });
});

import { beatsOf, lfoCoefficients, lfoHz, lfoStartPhase } from "../src/synth/mod";

describe("LFO tempo sync, start mode and drawn shapes", () => {
  it("a synced LFO's speed comes from the tempo and the division, and ignores the Rate knob", () => {
    const s: SynthState = { ...INITIAL, bpm: 120, lfo1Rate: 7, lfo1Sync: "beat", lfo1Div: "1" };
    expect(lfoHz(s, "lfo1")).toBe(2);
    expect(lfoHz({ ...s, lfo1Div: "1/2" }, "lfo1")).toBe(4);
    expect(lfoHz({ ...s, lfo1Div: "4" }, "lfo1")).toBe(0.5);
    expect(lfoHz({ ...s, bpm: 90, lfo1Div: "1/3" }, "lfo1")).toBeCloseTo(4.5, 9);
    expect(lfoHz({ ...s, lfo1Sync: "hz" }, "lfo1")).toBe(7);
    expect(beatsOf("1/4")).toBe(0.25);
  });
  it("Restart always begins the shape; Free begins wherever the clock has got to", () => {
    const s: SynthState = { ...INITIAL, bpm: 60, lfo1Sync: "beat", lfo1Div: "1" };
    expect(lfoStartPhase(s, "lfo1", 12.75)).toBe(0);
    expect(lfoStartPhase({ ...s, lfo1Trig: "free" }, "lfo1", 12.75)).toBeCloseTo(0.75, 9);
    expect(lfoStartPhase({ ...s, lfo1Trig: "free" }, "lfo1", 13)).toBeCloseTo(0, 9); // on the beat
  });
  it("a drawn shape plays its steps in order, and its harmonics rebuild exactly that staircase", () => {
    const steps = [1, 1, -1, -1, 0.5, -1, 1, -1, 1, 1, -1, 0, 0.5, -0.5, 1, -1];
    expect(lfoValue("drawn", 0, steps)).toBe(1);
    expect(lfoValue("drawn", 2.5 / 16, steps)).toBe(-1);
    expect(lfoValue("drawn", 1 + 4.5 / 16, steps)).toBe(0.5);
    const c = lfoCoefficients("drawn", steps);
    const rebuilt = (x: number) => { let y = c.mean; for (let n = 1; n < c.sin.length; n++) y += c.sin[n]! * Math.sin(2 * Math.PI * n * x) + c.cos[n]! * Math.cos(2 * Math.PI * n * x); return y; };
    for (const k of [0, 2, 4, 11, 13]) expect(rebuilt((k + 0.5) / 16)).toBeCloseTo(steps[k]!, 1);
    expect(c.mean).toBeCloseTo(steps.reduce((a, b) => a + b, 0) / 16, 9);
    // the basic shapes rebuild too, at full height
    const sq = lfoCoefficients("square");
    let top = 0; for (let n = 1; n < sq.sin.length; n++) top += sq.sin[n]! * Math.sin(2 * Math.PI * n * 0.25);
    expect(top).toBeCloseTo(1, 2);
  });
  it("the new LFO lessons check sync, start mode, rise and the drawing", () => {
    const st = (id: string, n: number) => LESSONS.find((l) => l.id === id)!.steps[n]!;
    expect(st("C4.4", 1).check(base({}, { lfo1Sync: "beat", lfo1Div: "1" }))).toBe(true);
    expect(st("C4.4", 4).check(base({ range: { bpm: { min: 80, max: 160 } } }, { lfo1Div: "1" }))).toBe(true);
    expect(st("C4.4", 4).remark!(base({}, { bpm: 120 }))).toMatch(/^At 120 beats a minute, one beat lasts 0\.50 seconds, so the wobble is running at 2\.00 cycles a second\./);
    expect(st("C4.5", 1).check(base({ played: { mouse: 4, keys: 0, midi: 0 } }, { lfo1Trig: "free" }))).toBe(true);
    expect(st("C4.5", 3).check(base({ longestHeld: 2.5 }, { lfo1Rise: 1000 }))).toBe(true);
    const drawn = [1, 1, -1, -1, 1, -1, 1, -1, 0, 0, -1, 0, 0.5, -0.5, 0, -1];
    expect(st("C4.6", 3).check(base({}, { lfo1Shape: "drawn", lfo1Steps: drawn }))).toBe(true);
    expect(st("C4.6", 3).check(base({}, { lfo1Shape: "drawn", lfo1Steps: drawn.map(() => 0) }))).toBe(false);
    expect(st("C4.6", 3).remark!(base({}, { lfo1Shape: "drawn", lfo1Steps: drawn }))).toContain("x x . . x . x . . . . . . . . .");
  });
});

import { CHAPTER_6 } from "../src/course/lessons/chapter6";
import { fmIndex, lambertW, lockhartFold, lockhartPeak, foldGain, MOD_DESTS, spectrumA, stepCount, warpPhase, warpValue, WARPS } from "../src/synth/params";
describe("warp, FM and ring modulation", () => {
  const power = (s: Partial<SynthState>) => { const sp = spectrumA({ ...INITIAL, ...s }); return Array.from(sp.sin, (x, n) => x * x + sp.cos[n]! ** 2); };
  it("every warp mode leaves the wave alone at an amount of zero and stays inside the cycle", () => {
    for (const mode of WARPS) for (const p of [0, 0.1, 0.37, 0.5, 0.9]) {
      expect(warpPhase(mode, 0, p)).toBeCloseTo(p, 9);
      for (const amount of [25, 60, 100]) { const x = warpPhase(mode, amount, p); expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(1); }
    }
    expect(spectrumA({ ...INITIAL, warp: "sync", warpAmount: 0 }).cos.every((c) => c === 0)).toBe(true);
  });
  it("sync at full plays a sine four times in a cycle, and at a third exactly twice", () => {
    const full = power({ shape: "sine", warp: "sync", warpAmount: 100 });
    expect(full[4]! / full.reduce((a, b) => a + b, 0)).toBeGreaterThan(0.999);
    expect(warpPhase("sync", 100 / 3, 0.75)).toBeCloseTo(0.5, 6);
  });
  it("a fully mirrored saw is a triangle (odd harmonics only), and a squeezed square gains even ones", () => {
    const tri = power({ shape: "saw", warp: "mirror", warpAmount: 100 });
    expect(tri[2]! / tri[1]!).toBeLessThan(1e-6);
    expect(tri[3]! / tri[1]!).toBeGreaterThan(0.009); expect(tri[3]! / tri[1]!).toBeLessThan(0.014); // a triangle's third harmonic is a ninth of its first
    expect(power({ shape: "square" })[2]).toBe(0);
    const pulse = power({ shape: "square", warp: "pd", warpAmount: 50 });
    expect(pulse[2]! / pulse[1]!).toBeGreaterThan(0.05);
  });
  it("bending a sine adds harmonics without changing which is the lowest", () => {
    const bent = power({ shape: "sine", warp: "bend", warpAmount: 70 });
    expect(bent[1]).toBeGreaterThan(bent[2]!);
    expect(bent[2]).toBeGreaterThan(0.01);
  });
  it("FM amount is an index, reachable by sources and macros; ring amount by macros", () => {
    expect(fmIndex(0)).toBe(0); expect(fmIndex(30)).toBeCloseTo(2.4, 9);
    expect(MOD_DESTS).toContain("fmAmount");
    expect(modDepth("fmAmount", 100)).toBe(0.5);
    for (const id of ["warpAmount", "fmAmount", "ringAmount"]) expect(MACRO_DESTS).toContain(id);
  });
  it("the chapter follows the macros, and its steps check the setting they teach", () => {
    expect(CHAPTER_6.map((l) => l.id)).toEqual(["C6.1", "C6.2", "C6.3", "C6.4", "C6.5", "C6.C"]);
    expect(LESSONS.findIndex((l) => l.id === "C6.1")).toBeGreaterThan(LESSONS.findIndex((l) => l.id === "C5M.C"));
    const snap = (state: Partial<SynthState>, extra: Partial<Snapshot> = {}) => ({ ...snapshot(newTrack(INITIAL), { ...INITIAL, ...state }, { audioRunning: true, held: [57], holdOn: true, now: 0 }), ...extra }) as Snapshot;
    const fm = CHAPTER_6[3]!, ring = CHAPTER_6[4]!;
    expect(fm.steps[5]!.check(snap({ env2Dest: "fmAmount", env2Amount: 70 }, { played: { mouse: 1, keys: 0, midi: 0 } }))).toBe(true);
    expect(fm.steps[5]!.check(snap({ env2Dest: "cutoff", env2Amount: 70 }, { played: { mouse: 1, keys: 0, midi: 0 } }))).toBe(false);
    expect(ring.steps[1]!.remark!(snap({ ringAmount: 100, bSemitone: 7 }, { lastNote: 69 }))).toContain("1099 Hz");
    expect(CHAPTER_6[0]!.steps[3]!.remark!(snap({ shape: "saw", warp: "mirror", warpAmount: 100 }))).toContain("39%");
  });
});

import { IMPACT_CHAPTER } from "../src/course/lessons/impacts";
import { WIDE_SEMITONES } from "../src/synth/mod";
describe("impact lessons", () => {
  const snap = (state: Partial<SynthState>, extra: Partial<Snapshot> = {}) => ({ ...snapshot(newTrack(INITIAL), { ...INITIAL, ...state }, { audioRunning: true, held: [], holdOn: false, now: 0 }), ...extra }) as Snapshot;
  const played = { played: { mouse: 3, keys: 0, midi: 0 } };
  it("the wide pitch destination moves four octaves at 100%", () => {
    expect(WIDE_SEMITONES).toBe(48);
    expect(modDepth("aPitchWide", 100)).toBe(4800);
    expect(modDepth("aPitchWide", 25)).toBe(1200);
    expect(MOD_DESTS).toContain("aPitchWide");
  });
  it("the chapter comes last, is named Impacts, and makes no claim about a named artist", () => {
    expect(IMPACT_CHAPTER.map((l) => l.id)).toEqual(["CT.1", "CT.2", "CT.3", "CT.4", "CT.5", "CT.6", "CT.C"]);
    expect(placeOf(IMPACT_CHAPTER[1]!)).toEqual({ chapter: "Impacts", number: 2, of: 13 });
    for (const l of IMPACT_CHAPTER) expect([l.outcome, ...l.idea, ...l.recap, ...l.steps.flatMap((s) => [s.do, s.hear])].join(" ")).not.toMatch(/Tipper|brain/i);
  });
  it("a kick needs the envelope on the wide pitch destination, and the remark gives where the pitch starts and lands", () => {
    const kick = IMPACT_CHAPTER[1]!;
    expect(kick.steps[1]!.check(snap({ env2Dest: "aPitchWide", env2Amount: 50 }, played))).toBe(true);
    expect(kick.steps[1]!.check(snap({ env2Dest: "fine", env2Amount: 50 }, played))).toBe(false);
    expect(kick.steps[1]!.remark!(snap({ ...kick.initial, env2Dest: "aPitchWide", env2Amount: 50 }, { ...played, lastNote: 57 }))).toContain("about 220 Hz, falling to 55 Hz");
    expect(kick.steps[2]!.check(snap({ env2Dest: "aPitchWide", env2S: 0, env2D: 60, env2Bend: "sharp" }, played))).toBe(true);
    expect(kick.steps[2]!.check(snap({ env2Dest: "aPitchWide", env2S: 0, env2D: 400, env2Bend: "sharp" }, played))).toBe(false);
  });
});

import { CHAPTER_7 } from "../src/course/lessons/chapter7";
import { compAutoMakeupCancelDb, compReductionDb, crushLevels, delaySeconds, distCurve, distGain, distort, distTrim, echoesToSilence, FX_ORDER, reverbImpulse } from "../src/synth/fx";
describe("effects", () => {
  it("everything is off to begin with, and each effect has a switch", () => {
    for (const id of FX_ORDER) { expect(INITIAL[`${id}On`]).toBe(false); expect(PARAMS[`${id}On`]!.kind).toBe("toggle"); }
    expect(FX_MODULES.map((m) => m.name)).toEqual(["Distortion", "EQ", "Compressor", "Chorus", "Flanger", "Phaser", "Delay", "Reverb"]);
  });
  it("soft clip bends, hard clip cuts flat, fold turns back, crush rounds to steps; all stay within full level", () => {
    expect(distGain(0)).toBe(1); expect(distGain(100)).toBe(32);
    expect(distort("hard", 0, 0.5)).toBe(0.5);
    expect(distort("hard", 100, 0.5)).toBe(1);
    expect(distort("soft", 100, 0.5)).toBeGreaterThan(0.99);
    expect(distort("soft", 0, 0.1)).toBeCloseTo(Math.tanh(0.1), 9);
    // folded: 0.5 turned up 3 times is 1.5, which is turned back to 0.5
    expect(distort("fold", (2 / 31) * 100, 0.5)).toBeCloseTo(0.5, 6);
    expect(crushLevels(0)).toBe(64); expect(crushLevels(100)).toBe(2); // never one level: that would round a whole note to silence
    expect(distort("crush", 100, 0.4)).toBe(0.5); expect(distort("crush", 100, 0.6)).toBe(0.5); // two levels a side at the most crushed: a plain note is still heard
    for (const type of ["soft", "hard", "fold", "crush"] as const) {
      const c = distCurve(type, 70);
      expect(Math.max(...c)).toBeLessThanOrEqual(1); expect(Math.min(...c)).toBeGreaterThanOrEqual(-1);
      expect(c[(c.length - 1) / 2]).toBeCloseTo(0, 9);
      expect(c[10]).toBeCloseTo(-c[c.length - 11]!, 6); // the same both sides of zero
    }
    expect(distTrim("soft", 0)).toBe(1); expect(distTrim("soft", 100)).toBeLessThan(0.2); expect(distTrim("crush", 100)).toBe(1);
  });
  it("delay time is the knob, or a division of the beat; feedback sets how many echoes", () => {
    expect(delaySeconds({ delaySync: "ms", delayDiv: "1/2", delayTime: 300, bpm: 120 })).toBeCloseTo(0.3, 9);
    expect(delaySeconds({ delaySync: "beat", delayDiv: "1/2", delayTime: 300, bpm: 120 })).toBeCloseTo(0.25, 9);
    expect(delaySeconds({ delaySync: "beat", delayDiv: "1", delayTime: 300, bpm: 90 })).toBeCloseTo(2 / 3, 9);
    expect(echoesToSilence(0)).toBe(1); expect(echoesToSilence(50)).toBe(10); expect(echoesToSilence(75)).toBe(25);
  });
  it("the reverb's impulse falls 60 dB in about its size, is the same every time, and differs side to side", () => {
    const fall = (seconds: number, rate: number) => {
      const [l, r] = reverbImpulse(seconds, rate), n = l.length, left = new Float64Array(n + 1);
      for (let i = n - 1; i >= 0; i--) left[i] = left[i + 1]! + l[i]! ** 2 + r[i]! ** 2;
      const db = (i: number) => 10 * Math.log10(left[i]! / left[0]!);
      let a = 0, b = 0; for (let i = 0; i < n; i++) { if (!a && db(i) <= -5) a = i; if (db(i) <= -35) { b = i; break; } }
      return { seconds: ((b - a) / rate) * 2, energy: left[0]! };
    };
    for (const s of [1, 2, 4]) { const f = fall(s, 16000); expect(f.seconds / s).toBeGreaterThan(0.85); expect(f.seconds / s).toBeLessThan(1.15); expect(f.energy).toBeCloseTo(2 / 3, 2); }
    const [l, r] = reverbImpulse(1, 8000);
    let both = 0, el = 0, er = 0; for (let i = 0; i < l.length; i++) { both += l[i]! * r[i]!; el += l[i]! ** 2; er += r[i]! ** 2; }
    expect(Math.abs(both / Math.sqrt(el * er))).toBeLessThan(0.1);
    expect(reverbImpulse(1, 8000)[0][900]).toBe(l[900]);
  });
  it("the plate is the paper's network: its delay lengths, taps and defaults, and it rings without blowing up", async () => {
    const { Plate, PLATE, PLATE_INPUT, PLATE_TANK, PLATE_TAPS, PLATE_RATE, plateDecay } = await import("../src/synth/plate");
    expect(PLATE_RATE).toBe(29761);
    expect(PLATE_INPUT).toEqual([142, 107, 379, 277]);
    expect(PLATE_TANK).toEqual({ left: { mod: 672, delay1: 4453, allpass: 1800, delay2: 3720 }, right: { mod: 908, delay1: 4217, allpass: 2656, delay2: 3163 } });
    expect(PLATE).toMatchObject({ excursion: 16, decay: 0.5, decayDiffusion1: 0.7, decayDiffusion2: 0.5, inputDiffusion1: 0.75, inputDiffusion2: 0.625, bandwidth: 0.9995, damping: 0.0005 });
    expect(PLATE_TAPS.left.map(([, at]) => at)).toEqual([266, 2974, 1913, 1996, 1990, 187, 1066]);
    expect(PLATE_TAPS.right.map(([, at]) => at)).toEqual([353, 3627, 1228, 2673, 2111, 335, 121]);
    expect(plateDecay(2)).toBeGreaterThan(plateDecay(1));
    // with the paper's settings and its wobble on: steady noise in, a bounded sound out, and silence after it dies
    const p = new Plate(PLATE_RATE), out: [number, number] = [0, 0];
    let seed = 7, peak = 0; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2147483648 - 1; };
    for (let i = 0; i < PLATE_RATE; i++) { p.step(rnd(), rnd(), out); peak = Math.max(peak, Math.abs(out[0]), Math.abs(out[1])); }
    expect(peak).toBeGreaterThan(0.1); expect(peak).toBeLessThan(8);
    let late = 0; for (let i = 0; i < PLATE_RATE * 6; i++) { p.step(0, 0, out); if (i > PLATE_RATE * 5.5) late = Math.max(late, Math.abs(out[0])); }
    expect(late).toBeLessThan(peak / 1000);
  });
  it("the compressor's hidden boost is cancelled, so it only turns down until make-up is added", () => {
    expect(compAutoMakeupCancelDb(0, 4)).toBeCloseTo(0, 9);
    expect(compAutoMakeupCancelDb(-40, 20)).toBeCloseTo(-22.8, 6);
    expect(compAutoMakeupCancelDb(-40, 1)).toBeCloseTo(0, 9);
    expect(compReductionDb(16, 8)).toBe(14); expect(compReductionDb(-3, 8)).toBe(0);
  });
  it("the chapter sits between Reshaping the wave and Impacts, and its steps check the effect they teach", () => {
    expect(CHAPTER_7.map((l) => l.id)).toEqual(["C7.1", "C7.2", "C7.3", "C7.4", "C7.5", "C7.6", "C7.C"]);
    expect(CHAPTER_ORDER.indexOf("7")).toBe(CHAPTER_ORDER.indexOf("6") + 1);
    const snap = (state: Partial<SynthState>, extra: Partial<Snapshot> = {}) => ({ ...snapshot(newTrack(INITIAL), { ...INITIAL, ...state }, { audioRunning: true, held: [57], holdOn: true, now: 0 }), ...extra }) as Snapshot;
    expect(CHAPTER_7[0]!.steps[1]!.check(snap({ distOn: true }))).toBe(true);
    expect(CHAPTER_7[0]!.steps[1]!.check(snap({ distOn: false }))).toBe(false);
    expect(CHAPTER_7[4]!.steps[2]!.remark!(snap({ delayOn: true, delayFeedback: 75, delayTime: 300 }))).toContain("25 echoes, 7.5 seconds");
    expect(CHAPTER_7[2]!.steps[1]!.check(snap({ compOn: true, compThreshold: -40, compRatio: 8 }, { velocity: { min: 30, max: 120 } }))).toBe(true);
    expect(CHAPTER_7[2]!.steps[1]!.check(snap({ compOn: true, compThreshold: -40, compRatio: 8 }, { velocity: { min: 100, max: 120 } }))).toBe(false);
  });
});

import { routeLayout } from "../src/synth/mod";
import { MATRIX_MAX } from "../src/synth/params";
describe("the matrix", () => {
  const row = (source: "env2" | "lfo1" | "lfo2" | "vel" | "key", dest: SynthState["lfo1Dest"], amount = 30, way: "both" | "up" = "both") => ({ source, dest, amount, way });
  it("starts empty, and a row adds a second connection for the same source", () => {
    expect(INITIAL.matrix).toEqual([]);
    expect(MATRIX_MAX).toBe(8);
    const s = { ...INITIAL, lfo1Dest: "cutoff" as const, matrix: [row("lfo1", "fine", 5), row("lfo1", "none")] };
    expect(routes(s).map((r) => [r.key, r.source.id, r.dest, r.amount])).toEqual([["lfo1", "lfo1", "cutoff", 30], ["m0", "lfo1", "fine", 5]]);
    expect(routesTo(s, "fine").map((r) => r.key)).toEqual(["m0"]);
  });
  it("a row's direction follows its own switch for an LFO, and the source's nature otherwise", () => {
    const s = { ...INITIAL, matrix: [row("lfo1", "fine", 30, "up"), row("lfo1", "cutoff"), row("env2", "cutoff", 30, "both"), row("vel", "cutoff"), row("key", "cutoff")] };
    expect(routes(s).map((r) => r.oneWay)).toEqual([true, false, true, true, false]);
  });
  it("notes are rebuilt when a connection appears, moves or goes, but not when only an amount changes", () => {
    const a = { ...INITIAL, matrix: [row("lfo1", "fine", 5)] };
    expect(routeLayout({ ...a, matrix: [row("lfo1", "fine", 60)] })).toBe(routeLayout(a));
    expect(routeLayout({ ...a, matrix: [row("lfo1", "cutoff", 5)] })).not.toBe(routeLayout(a));
    expect(routeLayout({ ...a, matrix: [row("lfo2", "fine", 5)] })).not.toBe(routeLayout(a));
    expect(routeLayout({ ...a, matrix: [] })).not.toBe(routeLayout(a));
  });
  it("the matrix lesson checks the rows it asks for", () => {
    const lesson = LESSONS.find((l) => l.id === "C5.4")!;
    const snap = (state: Partial<SynthState>, extra: Partial<Snapshot> = {}) => ({ ...snapshot(newTrack(INITIAL), { ...INITIAL, ...lesson.initial, ...state }, { audioRunning: true, held: [45], holdOn: true, now: 0 }), ...extra }) as Snapshot;
    expect(lesson.steps[1]!.check(snap({ lfo1Amount: 50 }))).toBe(false); // must be changed in the matrix
    expect(lesson.steps[1]!.check(snap({ lfo1Amount: 50 }, { flags: { matrix: true } }))).toBe(true);
    expect(lesson.steps[2]!.check(snap({ matrix: [row("lfo1", "fine", 5)] }))).toBe(true);
    expect(lesson.steps[2]!.check(snap({ matrix: [row("lfo2", "fine", 5)] }))).toBe(false);
    expect(lesson.steps[2]!.remark!(snap({ matrix: [row("lfo1", "fine", 5)] }))).toContain("2 jobs");
    expect(lesson.steps[4]!.check(snap({ matrix: [row("lfo1", "aLevelDb", -50)] }))).toBe(true);
  });
});

import { slowModulate, sourceValue, withRouteAmount } from "../src/synth/mod";
import { FAST_DESTS, isSlowDest, SLOW_DESTS } from "../src/synth/params";
describe("any knob as a destination", () => {
  const note = (age: number, extra = {}) => ({ note: 60, velocity: 127, age, held: Infinity, startedAt: 0, ...extra });
  it("every continuous knob is a destination, except the few that cannot be", () => {
    for (const id of ["resonance", "warpAmount", "ringAmount", "position", "detune", "envA", "lfo2Rate", "lfo2Amount", "distDrive", "reverbMix", "delayTime", "eqMid"]) { expect(SLOW_DESTS, id).toContain(id); expect(MOD_DESTS).toContain(id); }
    for (const id of ["volumeDb", "bpm", "freeHz", "randomPhase", "reverbSize", "bendRange", "arpOctaves", "cutoff", "macro1"]) expect(SLOW_DESTS, id).not.toContain(id);
    // the number boxes are destinations too, moved in whole steps
    for (const id of ["octave", "semitone", "voices", "bOctave", "bSemitone", "bVoices", "cOctave", "cSemitone", "cVoices", "subOctave"]) expect(MOD_DESTS, id).toContain(id);
    for (const id of FAST_DESTS) expect(isSlowDest(id)).toBe(false);
    expect(new Set(MOD_DESTS).size).toBe(MOD_DESTS.length);
    expect(PARAMS.lfo1Dest!.choices).toBe(MOD_DESTS);
  });
  it("a source at full swing moves a slow knob by amount/200 of its travel, both ways or one way", () => {
    const s = { ...INITIAL, ringAmount: 50, lfo1Dest: "ringAmount", lfo1Amount: 100, lfo1Shape: "square" as const, lfo1Rate: 1 };
    expect(slowModulate(s, note(0.25)).ringAmount).toBeCloseTo(100, 6);
    expect(slowModulate(s, note(0.75)).ringAmount).toBeCloseTo(0, 6);
    const up = { ...s, ringAmount: 0, lfo1Way: "up" as const };
    expect(slowModulate(up, note(0.25)).ringAmount).toBeCloseTo(50, 6);
    expect(slowModulate(up, note(0.75)).ringAmount).toBeCloseTo(0, 6);
  });
  it("nothing moves without a note, without a slow connection, or at an amount of zero; the settings object is handed back untouched", () => {
    const s = { ...INITIAL, lfo1Dest: "ringAmount", lfo1Amount: 100 };
    expect(slowModulate(s, undefined)).toBe(s);
    expect(slowModulate(INITIAL, note(1))).toBe(INITIAL);
    expect(slowModulate({ ...INITIAL, lfo1Dest: "cutoff" }, note(1)).cutoff).toBe(INITIAL.cutoff); // a fast destination is left to the audio
    const zero = { ...s, lfo1Amount: 0 }; expect(slowModulate(zero, note(1))).toBe(zero);
  });
  it("envelope, velocity and key position work as slow sources, and two sources on one knob add", () => {
    const env = { ...INITIAL, eqMid: 0, env2Dest: "eqMid", env2Amount: 100, env2A: 100, env2D: 100, env2S: 0, env2H: 1000 };
    expect(slowModulate(env, note(0.5)).eqMid).toBeCloseTo(18, 6); // held at the top: half the travel of a -18..18 knob
    expect(slowModulate(env, note(0.05)).eqMid).toBeCloseTo(9, 6); // halfway up the attack
    expect(sourceValue(env, routes({ ...INITIAL, velDest: "resonance" })[0]!, note(0, { velocity: 64 }))).toBeCloseTo(64 / 127, 6);
    const two = { ...INITIAL, resonance: 0, velDest: "resonance", velAmount: 100, matrix: [{ source: "vel" as const, dest: "resonance", amount: 50, way: "both" as const }] };
    expect(slowModulate(two, note(0)).resonance).toBeCloseTo(75, 6);
    expect(slowModulate({ ...INITIAL, resonance: 50, keyDest: "resonance", keyAmount: 100 }, note(0, { note: 36 })).resonance).toBeCloseTo(0, 6);
  });
  it("an LFO's rise fades its slow movement in, and a wide-ranging knob moves in octaves", () => {
    const s = { ...INITIAL, ringAmount: 50, lfo1Dest: "ringAmount", lfo1Amount: 100, lfo1Shape: "square" as const, lfo1Rate: 1, lfo1Rise: 1000 };
    expect(slowModulate(s, note(0.25)).ringAmount).toBeCloseTo(62.5, 6);
    const rate = { ...INITIAL, lfo2Rate: 1, lfo3Dest: "lfo2Rate", lfo3Amount: 100, lfo3Shape: "square" as const, lfo3Rate: 1 };
    const moved = slowModulate(rate, note(0.25)).lfo2Rate;
    expect(moved).toBeGreaterThan(20); expect(moved).toBeLessThanOrEqual(30);
  });
  it("a connection's amount is set the same way from the knob's handle, wherever the connection lives", () => {
    const s = { ...INITIAL, lfo1Dest: "cutoff", matrix: [{ source: "lfo1" as const, dest: "fine", amount: 5, way: "both" as const }] };
    expect(withRouteAmount(s, "lfo1", 61.4)).toEqual({ lfo1Amount: 61 });
    expect(withRouteAmount(s, "lfo1", 400)).toEqual({ lfo1Amount: 100 });
    expect(withRouteAmount(s, "m0", -30)).toEqual({ matrix: [{ source: "lfo1", dest: "fine", amount: -30, way: "both" }] });
  });
  it("the two lessons check the handle and the new destinations", () => {
    const snap = (id: string, state: Partial<SynthState>, extra: Partial<Snapshot> = {}) => { const l = LESSONS.find((x) => x.id === id)!; return ({ ...snapshot(newTrack(INITIAL), { ...INITIAL, ...l.initial, ...state }, { audioRunning: true, held: [45], holdOn: true, now: 0 }), ...extra }) as Snapshot; };
    const depth = LESSONS.find((l) => l.id === "C5.5")!, any = LESSONS.find((l) => l.id === "C5.7")!;
    expect(depth.steps[1]!.check(snap("C5.5", { lfo1Amount: 60 }))).toBe(false); // must come from the handle
    expect(depth.steps[1]!.check(snap("C5.5", { lfo1Amount: 60 }, { flags: { depth: true } }))).toBe(true);
    expect(any.steps[1]!.check(snap("C5.7", { lfo1Dest: "resonance", lfo1Amount: 100 }))).toBe(true);
    expect(any.steps[3]!.check(snap("C5.7", { lfo3Dest: "lfo2Rate", lfo3Amount: 60 }))).toBe(true);
    expect(any.steps[3]!.check(snap("C5.7", { lfo3Dest: "lfo1Rate", lfo3Amount: 60 }))).toBe(false);
  });
});

import { connect, DRAGGABLE, DROP_AMOUNT } from "../src/synth/connect";
describe("dropping a source on a knob", () => {
  it("the first drop is the source's own connection, later drops add matrix rows, and the same knob twice is refused", () => {
    const first = connect(INITIAL, "lfo1", "cutoff");
    expect(first).toMatchObject({ ok: true, change: { lfo1Dest: "cutoff", lfo1Amount: 30 } });
    const s1 = { ...INITIAL, ...(first as { change: Partial<SynthState> }).change };
    expect(connect(s1, "lfo1", "cutoff")).toMatchObject({ ok: false });
    const second = connect(s1, "lfo1", "resonance");
    expect(second).toMatchObject({ ok: true, change: { matrix: [{ source: "lfo1", dest: "resonance", amount: DROP_AMOUNT, way: "both" }] } });
    const s2 = { ...s1, ...(second as { change: Partial<SynthState> }).change };
    expect(connect(s2, "lfo1", "resonance")).toMatchObject({ ok: false });
    expect(routes(s2).map((r) => [r.source.id, r.dest])).toEqual([["lfo1", "cutoff"], ["lfo1", "resonance"]]);
  });
  it("a source with an amount of zero is given one, a one-way LFO keeps its direction in a new row, and a full matrix refuses", () => {
    expect(connect({ ...INITIAL, env2Amount: 0 }, "env2", "distDrive")).toMatchObject({ ok: true, change: { env2Dest: "distDrive", env2Amount: DROP_AMOUNT } });
    const up = connect({ ...INITIAL, lfo2Dest: "cutoff", lfo2Way: "up" }, "lfo2", "fine") as { ok: true; change: Partial<SynthState> };
    expect(up.change.matrix![0]!.way).toBe("up");
    const full = { ...INITIAL, lfo1Dest: "cutoff", matrix: Array.from({ length: 8 }, () => ({ source: "lfo2" as const, dest: "fine", amount: 1, way: "both" as const })) };
    expect(connect(full, "lfo1", "resonance")).toMatchObject({ ok: false });
  });
  it("knobs that are not destinations refuse, for sources and for macros", () => {
    for (const knob of ["volumeDb", "bpm", "bendRange", "randomPhase", "reverbSize", "nonsense"]) expect(connect(INITIAL, "lfo1", knob).ok, knob).toBe(false);
    expect(connect(INITIAL, "macro1", "octave").ok).toBe(false);
    expect(connect(INITIAL, "ghost", "cutoff").ok).toBe(false);
  });
  it("a macro takes its next free slot, refuses a knob it already moves, and refuses when its slots are used up", () => {
    const a = connect(INITIAL, "macro2", "cutoff") as { ok: true; change: Record<string, unknown> };
    expect(a.change).toEqual({ macro2Dest1: "cutoff", macro2Amt1: 50 });
    const s1 = { ...INITIAL, ...a.change } as SynthState;
    expect(connect(s1, "macro2", "cutoff").ok).toBe(false);
    expect((connect(s1, "macro2", "reverbMix") as { change: Record<string, unknown> }).change).toMatchObject({ macro2Dest2: "reverbMix" });
    const used = { ...INITIAL, macro1Dest1: "cutoff", macro1Dest2: "drive", macro1Dest3: "resonance" } as SynthState;
    expect(connect(used, "macro1", "detune").ok).toBe(false);
    expect(DRAGGABLE).toEqual(["env2", "lfo1", "lfo2", "lfo3", "vel", "key", "wheel", "macro1", "macro2", "macro3", "macro4"]);
  });
});

describe("oscillator A's switch", () => {
  it("is on to begin with, is a switch on the Osc A panel, and no lesson starts with it off", () => {
    expect(INITIAL.aOn).toBe(true);
    expect(PARAMS.aOn).toMatchObject({ kind: "toggle", group: "Oscillator A" });
    expect(MODULES.find((m) => m.id === "a")!.toggle).toBe("aOn");
    for (const l of LESSONS) expect((l.initial as Partial<SynthState> | undefined)?.aOn, l.id).not.toBe(false);
  });
});

import { modulated } from "../src/synth/mod";
describe("what the screen shows of a source's movement", () => {
  const note = (age: number) => ({ note: 60, velocity: 100, age, held: Infinity, startedAt: 0 });
  it("a knob moved inside the audio is shown moving too, by the stretch its ring shows", () => {
    const s = { ...INITIAL, filterOn: true, cutoff: 632, lfo1Dest: "cutoff", lfo1Amount: 100, lfo1Shape: "square" as const, lfo1Rate: 1 };
    expect(slowModulate(s, note(0.25)).cutoff).toBe(632); // the audio moves it; the slow path leaves it alone
    const high = modulated(s, note(0.25), true).cutoff, low = modulated(s, note(0.75), true).cutoff;
    expect(Math.log2(high / 632)).toBeCloseTo(Math.log2(20000 / 20) / 2, 1); // half the knob's travel up: about five octaves
    expect(Math.log2(632 / low)).toBeCloseTo(Math.log2(20000 / 20) / 2, 1);
  });
  it("destinations that are not knobs are ignored, and nothing moves without a note", () => {
    const s = { ...INITIAL, lfo1Dest: "noteLevel", lfo1Amount: 100, env2Dest: "aPitchWide" };
    expect(modulated(s, note(0.25), true)).toBe(s);
    const t = { ...INITIAL, lfo1Dest: "cutoff", lfo1Amount: 100 };
    expect(modulated(t, undefined, true)).toBe(t);
  });
});

import { CHAPTER_8 } from "../src/course/lessons/chapter8";
describe("mono, legato and glide", () => {
  const snap = (state: Partial<SynthState>, extra: Partial<Snapshot> = {}) => ({ ...snapshot(newTrack(INITIAL), { ...INITIAL, ...state }, { audioRunning: true, held: [], holdOn: false, now: 0 }), ...extra }) as Snapshot;
  it("the starting patch plays chords and does not slide", () => {
    expect(INITIAL).toMatchObject({ voiceMode: "poly", legato: "off", glide: 0, glideMode: "always" });
    expect(MOD_DESTS).not.toContain("glide");
  });
  it("the chapter sits between Effects and Impacts", () => {
    expect(placeOf(CHAPTER_8[1]!)).toEqual({ chapter: "Playing a line", number: 2, of: 4 });
  });
  it("mono is checked by what sounds, legato and glide by their switches and the notes played", () => {
    const [mono, glide] = CHAPTER_8 as [typeof CHAPTER_8[0], typeof CHAPTER_8[0]];
    const played = { mouse: 0, keys: 6, midi: 0 };
    expect(mono.steps[1]!.check(snap({ voiceMode: "mono" }, { distinctNotes: 2, held: [60, 64] }))).toBe(false);
    expect(mono.steps[1]!.check(snap({ voiceMode: "mono" }, { distinctNotes: 2, held: [64] }))).toBe(true);
    expect(mono.steps[4]!.check(snap({ voiceMode: "mono", legato: "off" }, { played }))).toBe(false);
    expect(mono.steps[4]!.check(snap({ voiceMode: "mono", legato: "on" }, { played }))).toBe(true);
    expect(glide.steps[2]!.check(snap({ glide: 1000 }, { longestHeld: 0.5 }))).toBe(false);
    expect(glide.steps[2]!.check(snap({ glide: 1000 }, { longestHeld: 1.5 }))).toBe(true);
    expect(glide.steps[2]!.remark!(snap({ glide: 1000 }))).toContain("1.0 s");
    expect(glide.steps[4]!.check(snap({ voiceMode: "mono", legato: "on", glideMode: "always", glide: 200 }, { played }))).toBe(false);
    expect(glide.steps[4]!.check(snap({ voiceMode: "mono", legato: "on", glideMode: "legato", glide: 200 }, { played }))).toBe(true);
  });
});

import { midiMessage } from "../src/synth/useSynth";
describe("the wheels and a MIDI keyboard", () => {
  const snap = (state: Partial<SynthState>, extra: Partial<Snapshot> = {}) => ({ ...snapshot(newTrack(INITIAL), { ...INITIAL, ...state }, { audioRunning: true, held: [], holdOn: false, now: 0 }), ...extra }) as Snapshot;
  it("reads notes, the mod wheel and pitch bend from MIDI messages, and ignores the rest", () => {
    expect(midiMessage([0x90, 60, 100])).toEqual({ type: "on", note: 60, velocity: 100 });
    expect(midiMessage([0x93, 60, 0])).toEqual({ type: "off", note: 60 }); // a note-on at velocity 0 is a note-off, on any channel
    expect(midiMessage([0x80, 60, 64])).toEqual({ type: "off", note: 60 });
    expect(midiMessage([0xb0, 1, 127])).toEqual({ type: "wheel", value: 100 });
    expect(midiMessage([0xb0, 7, 127])).toBeNull();
    expect(midiMessage([0xe0, 0, 64])).toEqual({ type: "bend", value: 0 });
    expect(midiMessage([0xe0, 127, 127])).toEqual({ type: "bend", value: 1 });
    expect(midiMessage([0xe0, 0, 0])).toEqual({ type: "bend", value: -1 });
    expect(midiMessage([0xf8])).toBeNull();
  });
  it("the mod wheel is a one-way source that follows the wheel, and is not itself a destination", () => {
    const s = { ...INITIAL, wheelDest: "warpAmount", wheelAmount: 100, wheel: 100 };
    const r = routes(s).find((x) => x.source.id === "wheel")!;
    expect(r.oneWay).toBe(true);
    const n = { note: 60, velocity: 100, age: 1, held: Infinity, startedAt: 0 };
    expect(sourceValue(s, r, n)).toBe(1);
    expect(sourceValue({ ...s, wheel: 25 }, r, n)).toBe(0.25);
    expect(MOD_DESTS).not.toContain("wheel");
    expect(MOD_DESTS).not.toContain("bendRange");
    expect(INITIAL).toMatchObject({ wheel: 0, wheelDest: "none", bendRange: 2 });
  });
  it("the wheels lesson needs the bend pushed each way and the wheel swept and parked", () => {
    const l = CHAPTER_8[2]!;
    expect(l.steps[0]!.check(snap({}, { held: [60], flags: {} }))).toBe(false);
    expect(l.steps[0]!.check(snap({}, { held: [60], flags: { bentUp: true } }))).toBe(true);
    expect(l.steps[2]!.check(snap({ bendRange: 2 }, { flags: { bentUp: true } }))).toBe(false);
    expect(l.steps[2]!.check(snap({ bendRange: 12 }, { flags: { bentUp: true } }))).toBe(true);
    expect(l.steps[4]!.check(snap({ wheelDest: "cutoff", wheel: 100 }, { range: { wheel: { min: 0, max: 100 } } }))).toBe(false);
    expect(l.steps[4]!.check(snap({ wheelDest: "cutoff", wheel: 0 }, { range: { wheel: { min: 0, max: 100 } } }))).toBe(true);
    expect(l.steps[5]!.check(snap({ wheelDest: "lfo1Amount", wheelAmount: 5, wheel: 90 }))).toBe(true);
  });
});

import { auxValue } from "../src/synth/mod";
import type { MatrixRow } from "../src/synth/params";
describe("a row scaled by a second source", () => {
  const note = (over: Partial<{ velocity: number; note: number; age: number }> = {}) => ({ note: 60, velocity: 127, age: 1, held: Infinity, startedAt: 0, ...over });
  const withRow = (aux: MatrixRow["aux"], extra: Partial<SynthState> = {}): SynthState => ({ ...INITIAL, ...extra, matrix: [{ source: "vel", dest: "ringAmount", amount: 100, way: "both", aux }] });
  it("lets nothing through at the scaler's lowest and everything at its highest", () => {
    const r = (s: SynthState) => routes(s).find((x) => x.key === "m0")!;
    expect(auxValue(withRow(undefined), r(withRow(undefined)), note())).toBe(1);
    for (const [wheel, share] of [[0, 0], [50, 0.5], [100, 1]] as const) { const s = withRow("wheel", { wheel }); expect(auxValue(s, r(s), note())).toBe(share); }
    const v = withRow("vel");
    expect(auxValue(v, r(v), note({ velocity: 127 }))).toBe(1);
    expect(auxValue(v, r(v), note({ velocity: 32 }))).toBeCloseTo(0.25, 2);
    // key position runs from the bottom of its range to the top, and an LFO from its lowest point to its highest
    const k = withRow("key");
    expect([36, 60, 84].map((n) => auxValue(k, r(k), note({ note: n })))).toEqual([0, 0.5, 1]);
    const l = withRow("lfo1", { lfo1Shape: "square", lfo1Rate: 1 });
    expect(auxValue(l, r(l), note({ age: 0.25 }))).toBe(1);
    expect(auxValue(l, r(l), note({ age: 0.75 }))).toBe(0);
  });
  it("scales how far a slow destination is pushed, and changing the scaler rebuilds the note", () => {
    const full = slowModulate(withRow("wheel", { wheel: 100 }), note()).ringAmount, half = slowModulate(withRow("wheel", { wheel: 50 }), note()).ringAmount;
    expect(full).toBe(50);
    expect(half).toBe(25);
    expect(slowModulate(withRow("wheel", { wheel: 0 }), note()).ringAmount).toBe(0);
    expect(routeLayout(withRow("wheel"))).not.toBe(routeLayout(withRow("env2")));
    expect(routeLayout(withRow("wheel"))).not.toBe(routeLayout(withRow(undefined)));
  });
  it("the lesson checks which source is doing the scaling", () => {
    const snap = (state: Partial<SynthState>, extra: Partial<Snapshot> = {}) => ({ ...snapshot(newTrack(INITIAL), { ...INITIAL, ...state }, { audioRunning: true, held: [], holdOn: false, now: 0 }), ...extra }) as Snapshot;
    const l = CHAPTER_5.find((x) => x.id === "C5.9")!, row = (aux?: MatrixRow["aux"]) => ({ matrix: [{ source: "lfo1" as const, dest: "fine", amount: 6, way: "both" as const, aux }] });
    expect(l.steps[1]!.check(snap(row()))).toBe(false);
    expect(l.steps[1]!.check(snap(row("wheel")))).toBe(true);
    expect(l.steps[2]!.remark!(snap({ ...row("wheel"), wheel: 50 }))).toContain("about 3.0% is getting through");
    expect(l.steps[3]!.check(snap({ ...row("env2"), env2A: 1500 }, { longestHeld: 2.5 }))).toBe(true);
    expect(l.steps[4]!.check(snap(row("vel"), { velocity: { min: 40, max: 100 } }))).toBe(false);
    expect(l.steps[4]!.check(snap(row("vel"), { velocity: { min: 40, max: 127 } }))).toBe(true);
  });
});

import { DRIVER_PARTS, nameChoices, partAt, quizOrder } from "../src/soundsystems/driver";
describe("the loudspeaker cutaway", () => {
  const colours = [[255, 0, 0], [0, 255, 0], [0, 0, 255]] as const;
  it("reads which part a pixel of the map belongs to, and nothing for background or blurred edges", () => {
    expect(partAt(colours, 255, 0, 0)).toBe(0);
    expect(partAt(colours, 240, 20, 10)).toBe(0);
    expect(partAt(colours, 0, 0, 250)).toBe(2);
    expect(partAt(colours, 0, 0, 0)).toBe(-1);
    expect(partAt(colours, 128, 128, 0)).toBe(-1); // half way between two parts: an edge, not a part
  });
  it("asks every part once, and always offers the right name among four", () => {
    const names = DRIVER_PARTS.map((p) => p.name);
    expect([...quizOrder(names.length, 7)].sort((a, b) => a - b)).toEqual(names.map((_, i) => i));
    expect(quizOrder(names.length, 7)).not.toEqual(quizOrder(names.length, 8));
    for (let answer = 0; answer < names.length; answer++) {
      const choices = nameChoices(names, answer, 3);
      expect(choices).toHaveLength(4);
      expect(new Set(choices).size).toBe(4);
      expect(choices).toContain(names[answer]);
    }
  });
  it("every part has a name, a job and says whether it moves", () => {
    expect(DRIVER_PARTS).toHaveLength(11);
    for (const p of DRIVER_PARTS) { expect(p.job.length).toBeGreaterThan(20); expect(["with the cone", "flexes", "stays still"]).toContain(p.moves); }
    expect(DRIVER_PARTS.filter((p) => p.moves === "with the cone").map((p) => p.name)).toEqual(["Former", "Voice coil", "Cone", "Dust cap"]);
  });
});

import { aimedAt, ARENA_ARRAY, columnFacts, footprint, hang, MAX_ANGLE, reach, tilts, travelTime, VERO, zones } from "../src/soundsystems/vero";
describe("the Vero array", () => {
  it("is the guide's twelve-cabinet arena array, top to bottom", () => {
    expect(ARENA_ARRAY.map((c) => c.kind).join(" ")).toBe("V60 V60 V60 V60 V315 V315 V315 V90 V90 V315 V90 V90");
    expect(ARENA_ARRAY.filter((c) => c.kind === "V315")).toHaveLength(4); // one mid-bass for every two mid-highs
  });
  it("tips each cabinet by the angles above it added up, the top one level", () => {
    expect(tilts(ARENA_ARRAY)).toEqual([0, 2, 4, 7, 7, 7, 7, 8, 10, 11, 12, 17]);
  });
  it("a beam tipped further down lands nearer, and a level one never lands", () => {
    expect(reach(10, 0)).toBe(Infinity);
    expect(reach(10, 45)).toBeCloseTo(10, 5);
    expect(reach(10, 17)).toBeLessThan(reach(10, 7));
    // where the cabinets hang: each lower than the last, the column 12 cabinets tall, and curling back as it tips
    const at = hang(ARENA_ARRAY, 11);
    expect(at[0]!.height).toBeCloseTo(11 - 0.215, 3);
    for (let i = 1; i < at.length; i++) { expect(at[i]!.height).toBeLessThan(at[i - 1]!.height); expect(at[i]!.back).toBeGreaterThanOrEqual(at[i - 1]!.back); }
    expect(at[11]!.height).toBeGreaterThan(11 - 12 * 0.43);
    // a beam's patch of ground: nearer edge from its lower side, further from its upper; a level top edge never lands
    const f = footprint(10, 10, 6);
    expect(f.near).toBeCloseTo(10 / Math.tan((13 * Math.PI) / 180), 5);
    expect(f.far).toBeCloseTo(10 / Math.tan((7 * Math.PI) / 180), 5);
    expect(f.near).toBeLessThan(reach(10, 10)); expect(f.far).toBeGreaterThan(reach(10, 10));
    expect(footprint(10, 2, 6).far).toBe(Infinity);
    // who is pointed at a listener: narrow V60s far out, wide V90s nearer, never a V315; the nearer you stand, the lower the cabinet
    const far = aimedAt(ARENA_ARRAY, 11, 100)!, mid = aimedAt(ARENA_ARRAY, 11, 35)!, near = aimedAt(ARENA_ARRAY, 11, 20)!;
    expect(ARENA_ARRAY[far.index]!.kind).toBe("V60"); expect(ARENA_ARRAY[mid.index]!.kind).toBe("V90");
    expect(far.index).toBeLessThan(mid.index); expect(mid.index).toBeLessThanOrEqual(near.index);
    expect(far.inside).toBe(true); expect(aimedAt(ARENA_ARRAY, 11, 3)!.inside).toBe(false); // right under the column: outside every beam
    const z = zones(ARENA_ARRAY, 11);
    expect(z[0]!.from).toBe(2); expect(z[z.length - 1]!.to).toBeCloseTo(120, 5);
    for (let i = 1; i < z.length; i++) { expect(z[i]!.from).toBeCloseTo(z[i - 1]!.to, 5); expect(z[i]!.index).toBeLessThanOrEqual(z[i - 1]!.index); }
    for (const q of z) expect(VERO[ARENA_ARRAY[q.index]!.kind].beam).toBeDefined();
    expect(travelTime(343)).toBeCloseTo(1, 6);
  });
  it("the three flown cabinets are the same size, and only the mid-highs have a beam of their own", () => {
    expect(VERO.V60.size).toEqual(VERO.V90.size); expect(VERO.V90.size).toEqual(VERO.V315.size);
    expect(VERO.V60.beam).toEqual({ across: 60, upDown: 6 }); expect(VERO.V90.beam!.across).toBe(90); expect(VERO.V315.beam).toBeUndefined();
  });
});

import { BACK, channelArea, HORN_PARTS, memberAt, MOUTH, STAGES, stageAt, coneAt } from "../src/soundsystems/horn";
describe("the patented horn", () => {
  const along = (from: number, to: number) => Array.from({ length: 12 }, (_, i) => channelArea(from + ((to - from) * (i + 0.5)) / 12));
  const rising = (xs: number[]) => xs.every((x, i) => i === 0 || x > xs[i - 1]!), falling = (xs: number[]) => xs.every((x, i) => i === 0 || x < xs[i - 1]!);
  it("the room for the sound widens in the cone, narrows at the constriction, then widens slowly and then quickly, as the patent says", () => {
    const [first, second, throat, horn] = STAGES as [typeof STAGES[0], typeof STAGES[0], typeof STAGES[0], typeof STAGES[0]];
    expect(rising(along(first.from, first.to))).toBe(true);
    expect(falling(along(second.from + 0.3, second.to))).toBe(true);
    expect(rising(along(throat.from, throat.to))).toBe(true);
    expect(rising(along(horn.from, horn.to))).toBe(true);
    const rate = (s: typeof first) => (channelArea(s.to) - channelArea(s.from)) / (s.to - s.from);
    expect(rate(horn)).toBeGreaterThan(rate(throat) * 2);
  });
  it("the plug never touches the cone, ends at the start of the horn, and every point belongs to a stage", () => {
    for (let z = BACK; z <= 0; z += 0.2) expect(memberAt(z)).toBeLessThan(coneAt(z));
    expect(memberAt(10)).toBe(0); expect(memberAt(15)).toBe(0);
    expect(stageAt(BACK).id).toBe("first"); expect(stageAt(3).id).toBe("second"); expect(stageAt(8).id).toBe("throat"); expect(stageAt(MOUTH).id).toBe("horn");
    expect(Object.keys(HORN_PARTS)).toEqual(["member", "cone", "motor", "baffle", "housing"]);
  });
});

import { bandAt, frontGap, noteNear, OPENINGS, RES2, RES2_PARTS, spread } from "../src/soundsystems/res2";
describe("the Res 2 model", () => {
  it("sends each frequency to the part of the cabinet the maker's sheet gives it", () => {
    expect([30, 59, 60, 110, 249, 250, 1000, 18000, 19000].map(bandAt)).toEqual(["below", "below", "bass", "bass", "bass", "midhigh", "midhigh", "midhigh", "above"]);
    // every band that plays lights at least one part, and the parts named exist once each
    for (const band of ["bass", "midhigh"] as const) expect(RES2_PARTS.some((p) => p.lights.includes(band))).toBe(true);
    expect(new Set(RES2_PARTS.map((p) => p.id)).size).toBe(RES2_PARTS.length);
  });
  it("keeps the openings inside the front and in the drawing's order: mid horn, high horn, bass horn, from the top", () => {
    for (const o of Object.values(OPENINGS)) { expect(o.x0).toBeGreaterThan(0); expect(o.x1).toBeLessThan(RES2.front); expect(o.y0).toBeGreaterThan(0); expect(o.y1).toBeLessThan(RES2.height); expect(o.x1).toBeGreaterThan(o.x0); expect(o.y1).toBeGreaterThan(o.y0); }
    expect(OPENINGS.mid.y1).toBeLessThan(OPENINGS.high.y0); expect(OPENINGS.high.y1).toBeLessThan(OPENINGS.bass.y0);
    expect(RES2.back).toBeLessThan(RES2.front);
  });
  it("spreads by its stated angles, and names the note nearest a frequency", () => {
    const at10 = spread(10);
    expect(at10.wide).toBeCloseTo(2 * 10 * Math.tan((25 * Math.PI) / 180), 6);
    expect(at10.tall).toBeCloseTo(2 * 10 * Math.tan((12.5 * Math.PI) / 180), 6);
    expect(spread(20).wide).toBeCloseTo(2 * at10.wide, 6);
    expect([440, 110, 55, 261.63].map(noteNear)).toEqual(["A4", "A2", "A1", "C4"]);
    // wavefronts: one true wavelength apart; when that is too tight to draw, every nth one, never closer than 12 cm
    expect(frontGap(343)).toEqual({ wavelength: 1, every: 1, shown: 1 });
    expect(frontGap(110).wavelength).toBeCloseTo(3.118, 3);
    for (const hz of [60, 250, 1000, 4000, 9000, 18000]) { const g = frontGap(hz); expect(g.wavelength).toBeCloseTo(343 / hz, 9); expect(g.shown).toBeCloseTo(g.wavelength * g.every, 9); expect(g.shown).toBeGreaterThanOrEqual(0.12 - 1e-9); expect(Number.isInteger(g.every)).toBe(true); }
    expect(frontGap(9000).every).toBe(4);
  });
});

import { ago, focusOn, loadPlace, minutesLeft, savePlace, setFocus, stopNote, unitsIn } from "../src/course/focus";
describe("focus mode", () => {
  const store = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } }; };
  it("is off until switched on, and the choice is remembered", () => {
    const s = store();
    expect(focusOn(s)).toBe(false); setFocus(true, s); expect(focusOn(s)).toBe(true); setFocus(false, s); expect(focusOn(s)).toBe(false);
    expect(focusOn(undefined)).toBe(false);
  });
  it("remembers the place, settings and all, and forgets it when it no longer makes sense", () => {
    const s = store(), lesson = LESSONS.find((l) => l.steps.length >= 3)!;
    expect(loadPlace(LESSONS, [], s)).toBeUndefined();
    savePlace({ lessonId: lesson.id, stepIndex: 2, state: { cutoff: 900 }, at: 1000 }, s);
    expect(loadPlace(LESSONS, [], s)).toEqual({ lessonId: lesson.id, stepIndex: 2, state: { cutoff: 900 }, at: 1000 });
    expect(loadPlace(LESSONS, [lesson.id], s)).toBeUndefined(); // finished since
    savePlace({ lessonId: lesson.id, stepIndex: 99, state: {}, at: 1 }, s); expect(loadPlace(LESSONS, [], s)).toBeUndefined(); // no such step
    savePlace({ lessonId: "gone", stepIndex: 0, state: {}, at: 1 }, s); expect(loadPlace(LESSONS, [], s)).toBeUndefined();
    s.setItem("patchwalk.place.v1", "not json"); expect(loadPlace(LESSONS, [], s)).toBeUndefined();
    savePlace(undefined, s); expect(s.getItem("patchwalk.place.v1")).toBeNull();
  });
  it("counts time down as the lesson is worked through, never showing zero while something is left", () => {
    for (const l of LESSONS) {
      const all = unitsIn(l); if (!all) continue;
      expect(minutesLeft(l, 0)).toBe(Math.max(1, l.minutes));
      expect(minutesLeft(l, all)).toBe(0);
      expect(minutesLeft(l, all - 1)).toBeGreaterThanOrEqual(1);
      for (let u = 1; u <= all; u++) expect(minutesLeft(l, u)).toBeLessThanOrEqual(minutesLeft(l, u - 1));
    }
  });
  it("says how long ago in plain words, and suggests moving only after two lessons in a sitting", () => {
    const min = 60000;
    expect([0.5, 12, 60, 180, 26 * 60, 72 * 60].map((m) => ago(0, m * min))).toEqual(["a moment ago", "12 minutes ago", "an hour ago", "3 hours ago", "yesterday", "3 days ago"]);
    expect(stopNote(1).text).not.toMatch(/move|stand/i);
    expect(stopNote(2).text).toMatch(/move/);
    for (const n of [1, 2, 5]) expect(stopNote(n).text).not.toMatch(/streak|fail|behind/i); // nothing here punishes
  });
});

import { pointsHad, QUIZ, shuffled } from "../src/course/quiz";
import { afterReturn, dueAt, dueLessons, GAPS, loadRecall, missed, nextReturn, recallNote, saveRecall } from "../src/course/recall";
describe("end-of-lesson recall", () => {
  it("every lesson has a recap to recall against, and an outcome to nudge with", () => {
    for (const l of LESSONS) { expect(l.recap.length, l.id).toBeGreaterThan(0); expect(l.outcome.length, l.id).toBeGreaterThan(10); expect(new Set(l.recap).size, l.id).toBe(l.recap.length); }
  });
  it("keeps what was missed, per lesson, and survives a broken store", () => {
    const m = new Map<string, string>(), s = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } };
    expect(loadRecall(s)).toEqual({});
    saveRecall("C2.1", { at: 5, had: [true, false, undefined] }, s); saveRecall("C3.1", { at: 6, had: [false] }, s);
    expect(Object.keys(loadRecall(s))).toEqual(["C2.1", "C3.1"]);
    expect(missed(loadRecall(s)["C2.1"], ["a", "b", "c"])).toEqual(["b"]);
    expect(missed(undefined, ["a"])).toEqual([]);
    m.set("patchwalk.recall.v1", "nonsense"); expect(loadRecall(s)).toEqual({});
  });
  it("speaks kindly about how it went", () => {
    expect(recallNote([undefined, undefined])).toBe("");
    expect(recallNote([true, true, undefined])).toMatch(/Every point/);
    expect(recallNote([false, false])).toMatch(/normal/);
    expect(recallNote([true, false, true])).toMatch(/^2 of the 3 .* other is marked/);
    for (const h of [[false], [true, false], [false, false, false]]) expect(recallNote(h)).not.toMatch(/wrong|fail|only|score/i);
  });
  it("has sound questions for every lesson, as many as the lesson has things to remember (three to ten), each tied to a recap point", () => {
    expect(Object.keys(QUIZ).sort()).toEqual(LESSONS.map((l) => l.id).sort());
    const answers = [0, 0, 0, 0];
    for (const l of LESSONS) {
      const items = QUIZ[l.id]!;
      expect(items.length, l.id).toBeGreaterThanOrEqual(3); expect(items.length, l.id).toBeLessThanOrEqual(10);
      expect(new Set(items.map((i) => i.q)).size, l.id).toBe(items.length);
      for (const it of items) {
        expect(it.options.length, it.q).toBe(4); expect(new Set(it.options).size, it.q).toBe(4);
        expect([0, 1, 2, 3], it.q).toContain(it.answer); answers[it.answer]!++;
        expect(it.point, it.q).toBeGreaterThanOrEqual(0); expect(it.point, it.q).toBeLessThan(l.recap.length);
        expect(it.q.split(/\s+/).length, it.q).toBeLessThanOrEqual(28); expect(it.why.split(/\s+/).length, it.why).toBeLessThanOrEqual(34);
        for (const o of it.options) expect(o.split(/\s+/).length, o).toBeLessThanOrEqual(18);
        const all = [it.q, it.why, ...it.options].join(" ");
        expect(all, all).not.toMatch(/[—–]|\bC\d+M?\.\w|\bCT\.\w|all of the above|none of the above/i);
        expect(it.why, it.why).not.toMatch(/\b(wrong|incorrect|mistake|fail)/i);
      }
      // a lesson's questions cover as many of its recap points as they can
      expect(new Set(items.map((i) => i.point)).size, l.id).toBe(l.recap.length); // every recap point is asked about
    }
    const total = answers.reduce((a, b) => a + b, 0);
    for (const n of answers) expect(n / total).toBeLessThan(0.4); // the right answer is not always in the same place
  });
  it("mixes the options the same way for one go, and reads the recap points off the answers", () => {
    expect(shuffled(4, 12)).toEqual(shuffled(4, 12)); expect([...shuffled(4, 12)].sort()).toEqual([0, 1, 2, 3]);
    expect(new Set(Array.from({ length: 30 }, (_, i) => shuffled(4, i).join(""))).size).toBeGreaterThan(6);
    const items = [{ q: "a", options: [], answer: 1, why: "", point: 0 }, { q: "b", options: [], answer: 2, why: "", point: 0 }, { q: "c", options: [], answer: 0, why: "", point: 2 }];
    expect(pointsHad(items, [1, 2, 3], 3)).toEqual([true, undefined, false]);
    expect(pointsHad(items, [1, 0, 0], 3)).toEqual([false, undefined, true]);
  });
});

import { BANDS, bandNear, level, levelAt, levelColour, towards } from "../src/soundsystems/directivity";
describe("the Res 2's measured directivity", () => {
  it("holds twenty bands from 250 Hz to 20 kHz, the 8-inch file below the 1-inch file", () => {
    expect(BANDS.map((b) => b.hz)).toEqual([250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500, 16000, 20000]);
    expect(BANDS.filter((b) => b.driver === "8-inch").length).toBe(14); expect(BANDS.slice(14).every((b) => b.driver === "1-inch")).toBe(true);
  });
  it("is 0 dB straight ahead, and the level data gives back the beamwidths stored beside it", () => {
    const half = (band: number, phi: number) => { for (let a = 0; a <= 180; a += 0.25) if (level(band, a, phi) <= -6) return a; return 180; };
    BANDS.forEach((b, i) => {
      expect(Math.abs(level(i, 0, 0))).toBeLessThan(0.13);
      if (b.across < 300) expect(Math.abs(half(i, 90) + half(i, 270) - b.across)).toBeLessThan(2.5); // within a couple of degrees: the stored data is in quarter-decibel steps
      if (b.upDown < 300) expect(Math.abs(half(i, 0) + half(i, 180) - b.upDown)).toBeLessThan(2.5);
    });
    // the point of the engineer's view: the spread is not one angle. It narrows by more than half between 315 Hz and 2.5 kHz
    expect(BANDS[1]!.across).toBeGreaterThan(2 * BANDS[10]!.across);
  });
  it("finds the band for a frequency, turns a point into angles, and loses 6 dB for each doubling of distance", () => {
    expect([100, 250, 1100, 5600, 20000, 30000].map(bandNear)).toEqual([undefined, 0, 6, 13, 19, undefined]);
    expect(towards(0, 0, 3)).toEqual({ theta: 0, phi: 0 });
    expect(towards(2, 0, 0).theta).toBeCloseTo(90, 6); expect(towards(2, 0, 0).phi).toBeCloseTo(90, 6); expect(towards(0, 1, 0).phi).toBeCloseTo(0, 6);
    expect(levelAt(6, 0, 0, 2) - levelAt(6, 0, 0, 4)).toBeCloseTo(6.02, 1);
    expect(levelAt(6, 3, 0, 3)).toBeLessThan(levelAt(6, 0, 0, Math.hypot(3, 3))); // off to the side is quieter than the same distance straight ahead
    expect(levelColour(0)).toEqual([215, 25, 28]); expect(levelColour(-50)).toEqual([37, 52, 148]); expect(levelColour(-1)).toEqual(levelColour(0));
  });
});

import { WHY } from "../src/course/why";
describe("why this matters", () => {
  it("every lesson has one short line about what it lets you do, with no hype, names or codes", () => {
    expect(Object.keys(WHY).sort()).toEqual(LESSONS.map((l) => l.id).sort());
    const starts = new Set<string>();
    for (const l of LESSONS) {
      const line = WHY[l.id]!, words = line.split(/\s+/);
      expect(words.length, line).toBeGreaterThanOrEqual(12); expect(words.length, line).toBeLessThanOrEqual(28);
      expect(line.endsWith("."), line).toBe(true);
      expect(line, line).not.toMatch(/[—–]|\bC\d+M?\.\w|\bCT\.\w|serum|ableton|tipper|amazing|incredible|game-changing|secret|\bpro\b|professional|next level|unlock|brain/i);
      starts.add(words.slice(0, 3).join(" ").toLowerCase());
    }
    expect(starts.size).toBeGreaterThan(LESSONS.length - 6); // the openings vary
  });
});

describe("lessons coming back", () => {
  const DAY = 24 * 3600 * 1000;
  it("a finished lesson returns after two days, then further off each time it goes well, and soon again when something is missed", () => {
    const first = { at: 0, had: [true, false, true] };
    expect(dueAt(first)).toBe(2 * DAY);
    expect(dueLessons({ a: first }, ["a"], 1.9 * DAY)).toEqual([]); expect(dueLessons({ a: first }, ["a"], 2 * DAY)).toEqual(["a"]);
    let r = afterReturn(first, [true, true, true], 2 * DAY);
    expect(r).toMatchObject({ at: 2 * DAY, stage: 1 }); expect(dueAt(r)).toBe(9 * DAY); expect(nextReturn(r)).toBe("in a week");
    r = afterReturn(r, [true, undefined, true], 9 * DAY); expect(r.stage).toBe(2); expect(nextReturn(r)).toBe("in 3 weeks");
    r = afterReturn(r, [true, false, true], 30 * DAY); expect(r.stage).toBe(0); expect(nextReturn(r)).toBe("in 2 days"); // missed one: back soon, nothing worse
    let far: ReturnType<typeof afterReturn> = first; for (let i = 0; i < 12; i++) far = afterReturn(far, [true], 0); expect(far.stage).toBe(GAPS.length - 1); // never runs off the end
  });
  it("brings back only finished lessons that were quizzed, longest overdue first", () => {
    const log = { a: { at: 5 * DAY, had: [] }, b: { at: 0, had: [] }, c: { at: 0, had: [], stage: 3 } };
    expect(dueLessons(log, ["a", "b", "c", "never-quizzed"], 8 * DAY)).toEqual(["b", "a"]);
    expect(dueLessons(log, ["a"], 8 * DAY)).toEqual(["a"]); // b is not in the finished list
  });
});

describe("the mixed by-ear checkpoint", () => {
  const mixed = LESSONS.find((l) => l.id === "CX.1")!;
  it("draws its rounds from all four earlier checkpoints, never two of the same kind in a row", () => {
    const kind = (r: (typeof mixed.rounds & object)[number]) => (r.match.some((k) => k.startsWith("lfo")) ? "lfo" : r.match.some((k) => k.startsWith("env")) ? "env" : r.match.some((k) => ["cutoff", "resonance", "filterType", "slope", "drive"].includes(k)) ? "filter" : "osc");
    const kinds = mixed.rounds!.map(kind);
    expect(new Set(kinds)).toEqual(new Set(["osc", "filter", "env", "lfo"]));
    for (let i = 1; i < kinds.length; i++) expect(kinds[i]).not.toBe(kinds[i - 1]);
  });
  it("starts every round from a clean synth and shows controls from every part, so the round does not give itself away", () => {
    const touched = new Set(mixed.rounds!.flatMap((r) => Object.keys(r.from)));
    for (const r of mixed.rounds!) {
      for (const k of touched) expect(k in r.from, k).toBe(true); // nothing is left over from the round before
      for (const k of r.match) expect(r.controls).toContain(k);
      for (const part of [["voices", "detune"], ["cutoff", "resonance"], ["envA", "envS"], ["lfo1Rate", "lfo1Amount"]]) expect(part.some((k) => r.controls!.includes(k as never))).toBe(true);
      expect(r.controls!.length).toBeGreaterThan(r.match.length);
    }
  });
});

import { fxOrderOf, moveFx } from "../src/synth/fx";
describe("the order of the effects", () => {
  it("starts in the usual order, and one effect can be moved a place earlier or later", () => {
    expect(INITIAL.fxOrder).toEqual([...FX_ORDER]);
    expect(moveFx(INITIAL.fxOrder, "reverb", -1)).toEqual(["dist", "eq", "comp", "chorus", "flanger", "phaser", "reverb", "delay"]);
    expect(moveFx(INITIAL.fxOrder, "dist", 1)).toEqual(["eq", "dist", "comp", "chorus", "flanger", "phaser", "delay", "reverb"]);
    expect(moveFx(INITIAL.fxOrder, "dist", -1)).toEqual([...FX_ORDER]); expect(moveFx(INITIAL.fxOrder, "reverb", 1)).toEqual([...FX_ORDER]); // the ends stay put
    expect(INITIAL.fxOrder).toEqual([...FX_ORDER]); // moving makes a new list
  });
  it("always ends up with every effect exactly once, whatever was stored", () => {
    expect(fxOrderOf(undefined)).toEqual([...FX_ORDER]);
    expect(fxOrderOf(["reverb", "nonsense", "reverb", "dist"])).toEqual(["reverb", "dist", "eq", "comp", "chorus", "flanger", "phaser", "delay"]);
  });
});

import { clean, deletePatch, fromFile, loadPatches, MAX_PATCHES, savePatch, toFile } from "../src/synth/patches";
describe("saved patches", () => {
  const store = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } }; };
  it("saves under a name, replaces the same name, lists newest first and keeps to a limit", () => {
    const s = store();
    savePatch("Wobble", { ...INITIAL, cutoff: 500 }, 1, s); savePatch("Pad", { ...INITIAL, envA: 900 }, 2, s);
    expect(loadPatches(s).map((p) => p.name)).toEqual(["Pad", "Wobble"]);
    savePatch("wobble", { ...INITIAL, cutoff: 800 }, 3, s);
    expect(loadPatches(s).map((p) => [p.name, p.state.cutoff])).toEqual([["wobble", 800], ["Pad", 20000]]);
    expect(deletePatch("Pad", s).map((p) => p.name)).toEqual(["wobble"]);
    for (let i = 0; i < MAX_PATCHES + 5; i++) savePatch(`p${i}`, INITIAL, 10 + i, s);
    expect(loadPatches(s).length).toBe(MAX_PATCHES);
    expect(savePatch("   ", INITIAL, 99, store())[0]!.name).toBe("Untitled");
  });
  it("loads only settings the synth knows, each of the right kind, so an old or damaged patch cannot break it", () => {
    const got = clean({ cutoff: 640, shape: "square", voices: "seven", nonsense: 1, matrix: "no", fxOrder: ["reverb", "dist"], detune: Infinity });
    expect(got.cutoff).toBe(640); expect(got.shape).toBe("square");
    expect(got.voices).toBe(INITIAL.voices); expect(got.matrix).toEqual(INITIAL.matrix); expect(got.detune).toBe(INITIAL.detune);
    expect("nonsense" in got).toBe(false); expect(got.fxOrder).toEqual(fxOrderOf(["reverb", "dist"]));
    expect(Object.keys(clean(null)).sort()).toEqual(Object.keys(INITIAL).sort());
  });
  it("goes out to a file and comes back the same, and refuses a file that is not a patch", () => {
    const state = { ...INITIAL, cutoff: 1234, lfo1Dest: "cutoff" };
    expect(fromFile(toFile({ name: "Growl", savedAt: 5, state }))).toEqual({ name: "Growl", state });
    expect(fromFile("{}")).toBeUndefined(); expect(fromFile("not json")).toBeUndefined(); expect(fromFile(JSON.stringify({ patchwalkPatch: 1 }))).toBeUndefined();
  });
});

describe("building your own Vero column", () => {
  it("adds up a column's length and weight, and says where its lowest point is", () => {
    const f = columnFacts(ARENA_ARRAY, 11);
    expect(f.length).toBeCloseTo(12 * 0.43, 6);
    expect(f.weightKg).toBe(4 * 115 + 4 * 116 + 4 * 107);
    expect(f.bottom).toBeGreaterThan(11 - 12 * 0.43); expect(f.bottom).toBeLessThan(11 - 12 * 0.43 + 0.2); // a curved column ends a little higher than a straight one
    expect(columnFacts(ARENA_ARRAY, 4).bottom).toBeLessThan(0); // hung too low: the page says so
  });
  it("a bigger angle under a cabinet brings the sound of everything below it nearer", () => {
    const steeper = ARENA_ARRAY.map((c, i) => (i === 0 ? { ...c, angleBelow: 6 } : c));
    const before = hang(ARENA_ARRAY, 11), after = hang(steeper, 11);
    for (let i = 1; i < before.length; i++) expect(after[i]!.tilt).toBe(before[i]!.tilt + 4);
    expect(reach(after[8]!.height, after[8]!.tilt)).toBeLessThan(reach(before[8]!.height, before[8]!.tilt));
    expect(MAX_ANGLE.V60).toBe(6); expect(MAX_ANGLE.V90).toBe(12.5);
    // a column of V315s alone has nothing aimed at a listener; the page must cope
    expect(aimedAt([{ kind: "V315", angleBelow: 0 }, { kind: "V315", angleBelow: 0 }], 11, 30)).toBeUndefined();
    expect(zones([{ kind: "V315", angleBelow: 0 }], 11)).toEqual([]);
  });
});

import { BOX_IDS, MACRO_DESTS as MACRO_DESTS_B, spectrumB } from "../src/synth/params";
describe("oscillator B as a fuller oscillator", () => {
  it("warps exactly as oscillator A does, from its own settings", () => {
    const a = spectrumA({ shape: "saw", table: "none", position: 0, warp: "mirror", warpAmount: 100 });
    const b = spectrumB({ bShape: "saw", bTable: "none", bPosition: 0, bWarp: "mirror", bWarpAmount: 100 });
    expect(Array.from(b.sin)).toEqual(Array.from(a.sin)); expect(Array.from(b.cos)).toEqual(Array.from(a.cos));
    const plain = spectrumB({ bShape: "saw", bTable: "none", bPosition: 0, bWarp: "none", bWarpAmount: 80 });
    expect(Array.from(plain.cos).every((v) => v === 0)).toBe(true); // warp off: the plain wave, whatever the amount says
  });
  it("has its own unison: voices is a whole-number box, detune and warp amount are ordinary knobs a macro can reach", () => {
    expect(INITIAL).toMatchObject({ bWarp: "none", bWarpAmount: 0, bVoices: 1, bDetune: 0 });
    expect(BOX_IDS).toContain("bVoices");
    expect(MACRO_DESTS_B).toContain("bDetune"); expect(MACRO_DESTS_B).toContain("bWarpAmount"); expect(MACRO_DESTS_B).not.toContain("bVoices");
  });
});

describe("second filter, and the peak and shelf types", () => {
  const base: SynthState = { ...INITIAL, filterOn: true, cutoff: 1000, resonance: 50 };
  it("peak lifts a band and leaves the rest alone", () => {
    const s: SynthState = { ...base, filterType: "peak" };
    expect(filterResponseDb(s, 1000, null)).toBeCloseTo(12, 1);
    expect(Math.abs(filterResponseDb(s, 60, null))).toBeLessThan(0.3);
    expect(Math.abs(filterResponseDb(s, 12000, null))).toBeLessThan(0.3);
    expect(resonanceTrim(s)).toBe(1);
  });
  it("shelf turns the top down by a fixed amount", () => {
    const s: SynthState = { ...base, filterType: "shelf", resonance: 100 };
    expect(Math.abs(filterResponseDb(s, 40, null))).toBeLessThan(0.3);
    expect(filterResponseDb(s, 16000, null)).toBeCloseTo(-24, 0);
    expect(filterResponseDb(s, 1000, null)).toBeCloseTo(-12, 0);
  });
  it("filter 2 off changes nothing", () => {
    const s: SynthState = { ...base, filterType: "low" };
    for (const f of [100, 1000, 5000]) expect(filterResponseDb({ ...s, filterRoute: "parallel" }, f, null)).toBeCloseTo(filterResponseDb(s, f, null), 9);
  });
  it("one after the other, the two filters' cuts add up", () => {
    const one: SynthState = { ...base, resonance: 0, filterType: "low", cutoff: 2000 };
    const two: SynthState = { ...INITIAL, filter2On: true, filter2Type: "high", cutoff2: 300 };
    const both: SynthState = { ...one, filter2On: true, filter2Type: "high", cutoff2: 300 };
    for (const f of [100, 800, 6000]) expect(filterResponseDb(both, f, null)).toBeCloseTo(filterResponseDb(one, f, null) + filterResponseDb(two, f, null), 6);
    expect(filterResponseDb(both, 800, null)).toBeGreaterThan(-1.5); // a band is left in the middle
    expect(filterResponseDb(both, 60, null)).toBeLessThan(-20);
    expect(filterResponseDb(both, 12000, null)).toBeLessThan(-20);
  });
  it("side by side, each lets its own part through", () => {
    const s: SynthState = { ...base, resonance: 0, filterType: "low", cutoff: 200, filter2On: true, filter2Type: "high", cutoff2: 4000, filterRoute: "parallel" };
    expect(filterResponseDb(s, 50, null)).toBeGreaterThan(-1.5);   // the low-pass's part
    expect(filterResponseDb(s, 15000, null)).toBeGreaterThan(-1.5); // the high-pass's part
    expect(filterResponseDb(s, 900, null)).toBeLessThan(-15);       // the hole between them
    expect(filterResponseDb({ ...s, filterRoute: "series" }, 900, null)).toBeLessThan(-35);
  });
});

describe("warp: the circuit fold", () => {
  it("Lambert W is right, and the Lockhart stage passes small signals and turns large ones back", () => {
    for (const x of [1e-6, 0.3, 1, 10, 1e6, 1e30]) { const w = lambertW(x); expect((w * Math.exp(w)) / x).toBeCloseTo(1, 9); }
    expect(lockhartFold(0.1)).toBeCloseTo(0.1, 3);                       // well below the corner: unchanged
    expect(lockhartFold(-0.3)).toBeCloseTo(-lockhartFold(0.3), 12);      // the same either way up
    expect(lockhartFold(1.2)).toBeLessThan(lockhartFold(0.6));           // past the corner it comes back down
    const peak = lockhartPeak(1.5); expect(peak).toBeGreaterThan(0.4); expect(peak).toBeLessThan(0.75);
  });
  it("on a sine it adds odd harmonics only, more with more drive, and leaves the wave nearly alone at zero", () => {
    const sine = { shape: "sine", table: "none", position: 0 } as const, level = (sp: { sin: Float32Array; cos: Float32Array }, n: number) => Math.hypot(sp.sin[n]!, sp.cos[n]!);
    const none = spectrumA({ ...sine, warp: "diode", warpAmount: 0 }); expect(level(none, 3)).toBeLessThan(0.01);
    const some = spectrumA({ ...sine, warp: "diode", warpAmount: 50 }), lots = spectrumA({ ...sine, warp: "diode", warpAmount: 100 });
    expect(level(some, 3)).toBeGreaterThan(0.05); expect(level(some, 2)).toBeLessThan(1e-3); expect(level(lots, 5)).toBeGreaterThan(level(some, 5));
  });
});

describe("warp: flip, steps and fold", () => {
  const sine = { shape: "sine", table: "none", position: 0 } as const;
  const level = (sp: { sin: Float32Array; cos: Float32Array }, n: number) => Math.hypot(sp.sin[n]!, sp.cos[n]!);
  it("at zero none of them changes the wave", () => {
    for (const warp of ["flip", "steps", "fold"] as const) { const sp = spectrumA({ ...sine, warp, warpAmount: 0 }); expect(level(sp, 1)).toBeCloseTo(1, 6); expect(level(sp, 2)).toBeCloseTo(0, 6); }
  });
  it("flip turns the end of the cycle upside down: half way, a sine becomes a rectified sine with no first harmonic", () => {
    const sp = spectrumA({ ...sine, warp: "flip", warpAmount: 50 });
    expect(level(sp, 1)).toBeLessThan(0.01); expect(level(sp, 2)).toBeGreaterThan(0.3);
    const whole = spectrumA({ ...sine, warp: "flip", warpAmount: 100 }); // the whole wave upside down: same tone
    expect(level(whole, 1)).toBeCloseTo(1, 3); expect(level(whole, 2)).toBeLessThan(0.01);
  });
  it("steps cuts the cycle into fewer and fewer flat steps", () => {
    expect([0, 20, 60, 100].map(stepCount)).toEqual([64, 32, 8, 2]);
    expect(warpPhase("steps", 100, 0.3)).toBe(0.25); expect(warpPhase("steps", 100, 0.7)).toBe(0.75); // read at the middle of each step, so two steps of a sine are not both zero
    const sp = spectrumA({ ...sine, warp: "steps", warpAmount: 60 }); // eight steps: harmonics appear either side of 8
    expect(level(sp, 7)).toBeGreaterThan(0.1); expect(level(sp, 9)).toBeGreaterThan(0.08); expect(level(sp, 4)).toBeLessThan(0.01);
  });
  it("fold adds odd harmonics to a sine and keeps the wave inside its own peak", () => {
    const sp = spectrumA({ ...sine, warp: "fold", warpAmount: 50 });
    expect(level(sp, 3)).toBeGreaterThan(0.2); expect(level(sp, 2)).toBeLessThan(0.01);
    for (const y of [-1, -0.4, 0, 0.3, 1]) expect(Math.abs(warpValue("fold", 100, 0, y))).toBeLessThanOrEqual(1);
    expect(warpValue("fold", 0, 0, 0.3)).toBeCloseTo(0.3, 9); expect(foldGain(100)).toBe(5);
  });
});

import { EAR, type EarKind } from "../src/course/ear";
describe("blind ear checks", () => {
  it("every kind makes questions whose answer is one of the offered options, with sounds to play", () => {
    for (const kind of Object.keys(EAR) as EarKind[]) {
      const spec = EAR[kind], seen = new Set<string>();
      for (let i = 0; i < 60; i++) {
        const q = spec.make();
        expect(spec.options, kind).toContain(q.answer); seen.add(q.answer);
        expect(q.tones.length, kind).toBeGreaterThanOrEqual(1);
        for (const t of q.tones) expect(!!t.patch || !!t.shape, kind).toBe(true);
        expect(spec.label(q.answer).length).toBeGreaterThan(2);
      }
      expect(seen.size, kind).toBe(spec.options.length); // every answer comes up
    }
  });
  it("'which is brighter' really has the higher cutoff where it says, at least an octave apart", () => {
    for (let i = 0; i < 40; i++) {
      const q = EAR.brighter.make(), [a, b] = q.tones.map((t) => t.patch!.cutoff) as [number, number];
      expect(q.answer).toBe(b > a ? "second" : "first");
      expect(Math.abs(Math.log2(b / a))).toBeGreaterThanOrEqual(1);
    }
  });
  it("the filter-type and movement questions play what they say", () => {
    for (let i = 0; i < 20; i++) {
      const f = EAR.filterType.make(); expect(f.tones[1]!.patch!.filterType).toBe(f.answer); expect(f.tones[0]!.patch!.filterOn).toBe(false);
      const m = EAR.movement.make(); expect(m.tones[0]!.patch!.lfo1Dest).toBe(m.answer);
    }
  });
  it("'which fades in' and 'which is faster' are right about what they play", () => {
    for (let i = 0; i < 40; i++) {
      const a = EAR.attack.make(), [a1, a2] = a.tones.map((t) => t.patch!.envA) as [number, number];
      expect(a.answer).toBe(a2 > a1 ? "second" : "first"); expect(Math.max(a1, a2)).toBeGreaterThanOrEqual(250);
      const f = EAR.faster.make(), [f1, f2] = f.tones.map((t) => t.patch!.lfo1Rate) as [number, number];
      expect(f.answer).toBe(f2 > f1 ? "second" : "first"); expect(Math.max(f1, f2) / Math.min(f1, f2)).toBeGreaterThanOrEqual(1.45);
    }
  });
  it("lessons only ask for kinds that exist", () => { for (const l of LESSONS) if (l.earCheck) expect(Object.keys(EAR)).toContain(l.earCheck); });
});

import { lfoCoefficients as lfoCo, lfoValue as lfoV } from "../src/synth/mod";
describe("the smooth drawn LFO shape", () => {
  const steps = [1, 1, -1, -1, 0.5, -1, 1, -1, 1, 1, -1, 0, 0.5, -0.5, 1, -1];
  it("passes through each drawn value at the middle of its step and runs straight between them, round the end too", () => {
    steps.forEach((v, k) => expect(lfoV("curve", (k + 0.5) / 16, steps)).toBeCloseTo(v, 9));
    expect(lfoV("curve", 2 / 16, steps)).toBeCloseTo(0, 9);       // half way between +1 and -1
    expect(lfoV("curve", 0, steps)).toBeCloseTo(0, 9);            // between the last value (-1) and the first (+1)
    expect(lfoV("curve", 0.9999, steps)).toBeCloseTo(lfoV("curve", 0, steps), 2); // no jump where the cycle repeats
  });
  it("its harmonics rebuild the same shape, and its average is the drawn values' average", () => {
    const c = lfoCo("curve", steps), mean = steps.reduce((a, b) => a + b, 0) / 16;
    expect(c.mean).toBeCloseTo(mean, 9);
    for (const t of [0.03, 0.2, 0.41, 0.77]) {
      let y = c.mean;
      for (let n = 1; n < c.sin.length; n++) y += c.sin[n]! * Math.sin(2 * Math.PI * n * t) + c.cos[n]! * Math.cos(2 * Math.PI * n * t);
      expect(y).toBeCloseTo(lfoV("curve", t, steps), 1);
    }
  });
});

import { cosinesA, formantWave, pdSquareWave, tanhSaw, tanhSquare, magnitudesA, MOOG_FRAME_HZ, moogRise, pdWave, phaseShape, TABLE_NOTES, TABLES } from "../src/synth/params";
describe("wavetables built from published formulas", () => {
  const mags = (table: (typeof TABLES)[number], position: number) => magnitudesA({ shape: "sine", table, position });
  const strongest = (m: Float32Array) => { let top = 1; for (let n = 1; n < m.length; n++) if (m[n]! > m[top]!) top = n; return top; };
  it("the phase-distortion function is the papers': linear at d = 0.5, bent at d, and it always ends where it began", () => {
    for (const x of [0, 0.2, 0.5, 0.9]) expect(phaseShape(x, 0.5)).toBeCloseTo(x, 12);     // no distortion
    expect(phaseShape(0.1, 0.1)).toBeCloseTo(0.5, 12);                                      // half the sine is reached at d
    expect(phaseShape(0.55, 0.1)).toBeCloseTo(0.75, 12);                                    // equation 5, second piece
    expect(phaseShape(0.25, 0.25, 1)).toBeCloseTo(1, 12);                                   // vector form: v = 1 reaches the whole sine at d
    for (const d of [0.02, 0.3, 0.99]) { expect(pdWave(0, d)).toBeCloseTo(-1, 9); expect(pdWave(0.999999, d)).toBeCloseTo(-1, 3); }
  });
  it("Phase saw runs from a pure sine to a bright saw-like wave", () => {
    const start = mags("pdsaw", 0), end = mags("pdsaw", 100);
    expect(start[2]!).toBeLessThan(1e-6); expect(start[1]!).toBeGreaterThan(1.5);
    for (let n = 2; n <= 12; n++) expect(end[n]!).toBeGreaterThan(0.05);
    let last = 0; for (const p of [0, 25, 50, 75, 100]) { const b = brightness(mags("pdsaw", p)); expect(b).toBeGreaterThanOrEqual(last); last = b; }
    expect(cosinesA({ shape: "sine", table: "pdsaw", position: 60 }).some((v) => Math.abs(v) > 0.05)).toBe(true); // it needs cosine parts
    expect(cosinesA({ shape: "sine", table: "basic", position: 60 }).every((v) => v === 0)).toBe(true);
  });
  it("Analogue saw uses the fit to the recorded Minimoog Voyager: rounder for high notes, sharper for low", () => {
    expect(moogRise(220.62)).toBeCloseTo(0.9877, 3); expect(moogRise(2096)).toBeCloseTo(0.9473, 3);
    expect(MOOG_FRAME_HZ[0]).toBeGreaterThan(MOOG_FRAME_HZ[MOOG_FRAME_HZ.length - 1]!);
    expect(brightness(mags("moogsaw", 100))).toBeGreaterThan(brightness(mags("moogsaw", 0)));
  });
  it("Phase pulse narrows: its harmonics level out as the position rises", () => {
    const wide = mags("pdpulse", 0), narrow = mags("pdpulse", 100);
    expect(wide[4]!).toBeLessThan(0.01);                         // a sine in half the cycle: the paper's rectified shape
    expect(narrow[8]! / narrow[1]!).toBeGreaterThan(0.8);       // a narrow pulse has nearly equal harmonics
  });
  it("Formant puts one strong band on harmonic 2v - 1 and moves it smoothly", () => {
    expect(strongest(mags("formant", 0))).toBe(2); expect(strongest(mags("formant", 100))).toBe(12);
    let last = 0; for (let p = 0; p <= 100; p += 10) { const top = strongest(mags("formant", p)); expect(top).toBeGreaterThanOrEqual(last); last = top; }
    expect(formantWave(0.3, 2.25)).toBeCloseTo(0.5 * pdWave(0.3, 0.5, 2) + 0.5 * pdWave(0.3, 0.5, 2.5), 9); // equations 9 and 10
  });
  it("Phase square and Driven square have odd harmonics only, and grow brighter; Driven saw has the even ones back", () => {
    for (const t of ["pdsquare", "tanhsquare"] as const) {
      for (const p of [30, 70, 100]) { const m = mags(t, p); expect(m[2]!, t).toBeLessThan(1e-4); expect(m[4]!, t).toBeLessThan(1e-4); expect(m[3]!, t).toBeGreaterThan(0.02); }
      expect(brightness(mags(t, 100))).toBeGreaterThan(brightness(mags(t, 20)));
    }
    const sq = mags("tanhsquare", 100); expect(sq[3]! / sq[1]!).toBeCloseTo(1 / 3, 1); // close to a square's 1, 1/3, 1/5
    const saw = mags("tanhsaw", 100); expect(saw[2]!).toBeGreaterThan(0.2); expect(saw[3]!).toBeGreaterThan(0.1); expect(saw[4]!).toBeGreaterThan(0.08);
    expect(tanhSquare(0.25, 0.25)).toBeCloseTo(1, 9); expect(tanhSaw(0, 5)).toBeCloseTo(0, 9); expect(pdSquareWave(0.5, 0.2)).toBeCloseTo(1, 9);
  });
  it("every formula table says where it comes from, and no table is silent anywhere", () => {
    for (const t of ["pdsquare", "tanhsquare", "tanhsaw"] as const) expect(TABLE_NOTES[t]!).toMatch(/20(09|10)/);
    for (const t of ["pdsaw", "moogsaw", "pdpulse", "formant"] as const) expect(TABLE_NOTES[t]!).toMatch(/20(09|11)/);
    for (const t of TABLES) if (t !== "none") for (const p of [0, 33, 66, 100]) expect(Math.max(...mags(t, p)), `${t} ${p}`).toBeGreaterThan(0.1);
  });
});

describe("notes and chords: checks read what was played", () => {
  const snap = (extra: Partial<Snapshot>) => ({ ...snapshot(newTrack(INITIAL), INITIAL, { audioRunning: true, held: [], holdOn: false, now: 0 }), ...extra }) as Snapshot;
  const at = (id: string, n: number) => LESSONS.find((l) => l.id === id)!.steps[n]!;
  it("the tracker keeps the notes played in order", () => {
    let t = newTrack(INITIAL);
    for (const n of [60, 62, 60, 64]) t = trackNoteOn(t, "keys", n, 0);
    expect(t.sequence).toEqual([60, 62, 60, 64]); expect(t.notes).toEqual([60, 62, 64]);
  });
  it("wrong notes do not pass: a tone is not a semitone, major is not minor, a scale with a slip is not a scale", () => {
    expect(at("CN.1", 1).check(snap({ sequence: [60, 62] }))).toBe(false);
    expect(at("CN.2", 0).check(snap({ held: [60, 66] }))).toBe(false);
    expect(at("CN.3", 0).check(snap({ held: [60, 63, 67] }))).toBe(false); expect(at("CN.3", 1).check(snap({ held: [60, 64, 67] }))).toBe(false);
    expect(at("CN.3", 2).check(snap({ held: [60, 64, 67] }))).toBe(false);             // must not be on C
    expect(at("CN.4", 0).check(snap({ sequence: [60, 62, 64, 66, 67, 69, 71, 72] }))).toBe(false);
    expect(at("CN.5", 1).check(snap({ held: [62, 66, 69] }))).toBe(false);             // D major is not in the scale
  });
  it("a progression must be the right chords in the right order", () => {
    const run = at("CN.7", 4);
    expect(run.check(snap({ sequence: [60, 64, 67, 62, 67, 71, 60, 65, 69, 60, 64, 69] }))).toBe(false); // F before A minor
    expect(run.check(snap({ sequence: [60, 64, 67, 62, 67, 71] }))).toBe(false);                          // only two chords
    expect(at("CN.6", 1).check(snap({ held: [60, 64, 67] }))).toBe(false);                               // C at the bottom is not the inversion asked for
  });
  it("any octave and any starting note that fits is accepted", () => {
    expect(at("CN.2", 3).check(snap({ held: [43, 50] }))).toBe(true);                  // a fifth on G
    expect(at("CN.4", 0).check(snap({ sequence: [50, 52, 54, 55, 57, 59, 61, 62] }))).toBe(true); // D major, played with the mouse or a MIDI keyboard
    expect(at("CN.5", 3).check(snap({ held: [53, 57, 60] }))).toBe(true);              // F major an octave lower
  });
});

describe("the lessons added on 15 Nov can each be walked through", () => {
  // for every step: the settings a learner following the instruction would end up with, and what they did
  const played = { played: { mouse: 3, keys: 0, midi: 0 }, distinctNotes: 3, lastNote: 45 } as Partial<Snapshot>;
  const range = (id: string, min: number, max: number) => ({ range: { [id]: { min, max } } }) as Partial<Snapshot>;
  const from = (start: Partial<SynthState>) => ({ start: { ...INITIAL, ...start } }) as Partial<Snapshot>; // where the step began
  const WALKS: Record<string, [Partial<SynthState>, Partial<Snapshot>?][]> = {
    "CT.7": [[{}, played], [{ noiseOn: true, noiseLevelDb: -6 }, played], [{ env2Dest: "aPitchWide", env2Amount: 15 }, played], [{ envD: 100 }, played], [{ envD: 400 }, played]],
    "CT.8": [[{}, played], [{ envD: 3000, envR: 1200 }, played], [{ distOn: true, distDrive: 40 }, played], [{ env2Dest: "aPitchWide", env2Amount: 12 }, played], [{ reverbOn: true, reverbMix: 30, reverbSize: 3 }, played]],
    "CT.9": [[{}, played], [{ env2Dest: "cutoff", env2Amount: 70 }, played], [{ env2D: 80 }, played], [{ env2D: 700 }, played], [{ env2D: 100, resonance: 60 }, played]],
    "CT.10": [[{}, { held: [33] }], [{ distOn: true, distDrive: 60 }], [{ distType: "hard" }], [{ distMix: 45 }], [{ eqOn: true, eqHigh: -9 }]],
    "CT.11": [[{}, { longestHeld: 2.5 }], [{ env2Dest: "aPitchWide", env2A: 3000, env2S: 100, env2Amount: 30 }, { longestHeld: 3.5 }], [{ matrix: [{ source: "env2", dest: "cutoff", amount: 60, way: "up" }] }, { longestHeld: 3.5 }], [{ env2A: 6000 }, { longestHeld: 5.5 }], [{ reverbOn: true, reverbMix: 30 }, { longestHeld: 3.5 }]],
    "CN.1": [[{}, { sequence: [60] }], [{}, { sequence: [60, 61] }], [{}, { sequence: [60, 62] }], [{}, { sequence: [60, 72] }], [{}, { held: [60, 72], sequence: [60, 72] }]],
    "CN.2": [[{}, { held: [60, 67] }], [{}, { held: [60, 64] }], [{}, { held: [60, 63] }], [{}, { held: [62, 69] }], [{}, { held: [64, 67] }]],
    "CN.3": [[{}, { held: [60, 64, 67] }], [{}, { held: [60, 63, 67] }], [{}, { held: [65, 69, 72] }], [{}, { held: [62, 65, 69] }]],
    "CN.4": [[{}, { sequence: [60, 62, 64, 65, 67, 69, 71, 72] }], [{}, { sequence: [72, 71, 69, 67, 65, 64, 62, 60] }], [{}, { sequence: [60, 62, 63, 65, 67, 68, 70, 72] }], [{}, { sequence: [60, 62, 64, 65, 67, 60, 62, 63, 65, 67] }]],
    "CN.5": [[{}, { held: [60, 64, 67] }], [{}, { held: [62, 65, 69] }], [{}, { held: [64, 67, 71] }], [{}, { held: [65, 69, 72] }], [{}, { held: [48, 52, 55], sequence: [48, 52, 55] }]],
    "CN.6": [[{}, { held: [60, 64, 67] }], [{}, { held: [64, 67, 72] }], [{}, { held: [65, 69, 72] }], [{}, { held: [60, 65, 69] }]],
    "CN.7": [[{}, { held: [60, 64, 67] }], [{}, { held: [62, 67, 71] }], [{}, { held: [60, 64, 69] }], [{}, { held: [60, 65, 69] }], [{}, { sequence: [64, 60, 67, 62, 71, 67, 60, 69, 64, 69, 60, 65] }]],
    "CN.8": [[{}, { held: [60, 64, 67, 71] }], [{}, { held: [60, 64, 67, 70] }], [{}, { held: [62, 65, 69, 72] }], [{}, { held: [60, 64, 67, 69] }]],
    "C7.8": [[{ flangerOn: true }, { held: [45] }], [{ flangerDepth: 0 }], [{ flangerDepth: 70, flangerFeedback: 80 }], [{ flangerOn: false, phaserOn: true }], [{ phaserCentre: 2500 }, range("phaserCentre", 300, 2500)]],
    "C8.4": [[{ arpOn: "on" }, played], [{ arpMode: "down" }, played], [{ arpDiv: "4" }, played], [{ arpOctaves: 2 }, played], [{ arpGate: 25 }, played]],
    "CN.9": [[{}, { sequence: [60, 62, 64, 65, 67, 69, 71, 72] }], [{ semitone: 2 }, { sequence: [60, 62, 64, 65, 67, 69, 71, 72] }], [{ semitone: 7 }, { held: [60, 64, 67] }], [{ semitone: 0, octave: -1 }, { held: [60, 64, 67] }]],
    "C1.12": [[{}, { held: [45] }], [{ table: "pdsquare", position: 100 }, range("position", 0, 100)], [{ table: "tanhsquare", position: 100 }, range("position", 0, 100)], [{ table: "tanhsaw", position: 100 }]],
    "CN.10": [[{}, { sequence: [60, 62, 64, 65, 67] }], [{}, { sequence: [64, 67, 71, 62, 65] }], [{}, { sequence: [65, 69, 72, 64] }], [{}, { sequence: [60, 64, 67, 72, 67, 64, 60] }], [{}, { sequence: [60, 62, 64, 66, 67] }]],
    "CN.11": [[{}, { sequence: [64, 64, 65, 67, 67, 65, 64, 62] }], [{}, { sequence: [60, 60, 62, 64, 64, 62, 62] }], [{}, { sequence: [64, 64, 65, 67, 67, 65, 64, 62, 60, 60, 62, 64, 64, 62, 62] }], [{}, { sequence: [60, 64, 67, 65, 60, 69, 67, 62, 71, 64, 60, 67] }]],
    "CT.12": [[{ envS: 0, envD: 220 }, played], [{ envS: 100, envR: 30 }, played], [{ lfo1Dest: "cutoff", lfo1Amount: 60, lfo1Rate: 7 }, { longestHeld: 2.5 }], [{ drive: 60 }, { longestHeld: 2.5 }]],
    "C1.11": [[{ table: "pdsaw" }, { held: [45] }], [{ position: 100 }, range("position", 0, 100)], [{ table: "moogsaw", position: 100 }], [{ position: 0 }], [{ table: "pdpulse", position: 95 }, range("position", 5, 95)], [{ table: "formant", position: 95 }, range("position", 5, 95)]],
    "C6.6": [[{}, { held: [57] }], [{ warpAmount: 50 }], [{ warpAmount: 95 }, range("warpAmount", 5, 95)], [{ warp: "steps", warpAmount: 60 }], [{ warpAmount: 80 }], [{ warp: "flip", warpAmount: 50 }]],
    "C2.8": [[{}, { held: [45] }], [{ resonance: 70 }], [{ cutoff: 3500 }, range("cutoff", 300, 3500)], [{ filterType: "shelf", cutoff: 800, resonance: 100 }], [{}, { changes: { filterType: 2 } }]],
    "C2.9": [[{ filter2On: true }, { held: [45] }], [{ cutoff2: 600 }], [{ cutoff: 1200 }], [{ filterRoute: "parallel" }], [{ cutoff: 200, cutoff2: 4000 }], [{ filterRoute: "series" }]],
    "C7.7": [[{}, played], [{ fxOrder: ["comp", "chorus", "delay", "eq", "reverb", "dist"] }], [{}, played], [{ fxOrder: ["comp", "chorus", "delay", "eq", "dist", "reverb"], eqOn: true, eqHigh: -12 }, played], [{ fxOrder: ["comp", "chorus", "delay", "dist", "eq", "reverb"] }, played]],
    "CV.1": [[{}, { heldSeconds: 3, held: [57] }], [{ shape: "square" }, { held: [57] }], [{ shape: "saw" }, { held: [57] }], [{ volumeDb: -18 }, from({ volumeDb: -12 })]],
    "CV.2": [[{}, { held: [57] }], [{ volumeDb: -6 }, from({ volumeDb: 0 })], [{ volumeDb: -12 }, from({ volumeDb: -6 })], [{ volumeDb: -20 }], [{ volumeDb: -48 }]],
    "CV.3": [[{ octave: -2 }, played], [{ octave: 2 }, played], [{ octave: 0, volumeDb: -9 }, { ...played, ...from({ volumeDb: -12 }) }], [{ volumeDb: -15 }, { ...played, ...from({ volumeDb: -9 }) }]],
    "CV.4": [[{}, { heldSeconds: 3, held: [57] }], [{ bOn: true }, { held: [57] }], [{ bPhase: 180 }], [{ bPhase: 0, bSemitone: 7 }], [{ bSemitone: 0, bFine: 7 }, { lastNote: 57 }]],
    "CV.5": [[{}, { heldSeconds: 3, held: [57] }], [{ bPhase: 90 }, { held: [57] }], [{ bPhase: 180 }, { held: [57] }], [{ bPhase: 350 }, range("bPhase", 5, 350)]],
    "CV.6": [[{}, { heldSeconds: 4, held: [45] }], [{}, played], [{ cutoff: 5000 }, range("cutoff", 200, 5000)], [{ noiseOn: true, aOn: false }]],
    "CV.7": [[{}, { heldSeconds: 3, held: [57] }], [{ shape: "triangle" }, { held: [57] }], [{ shape: "square" }, { held: [57] }], [{ shape: "sine" }, { held: [57] }]],
    "CV.8": [[{}, { heldSeconds: 3, held: [45] }], [{ cutoff: 1600 }, range("cutoff", 100, 1600)], [{ cutoff: 165 }, { lastNote: 45 }], [{ slope: "24" }], [{ shape: "square", cutoff: 1600 }, range("cutoff", 100, 1600)]],
    "C1.10": [[{ aOn: false }, { held: [45] }], [{ bVoices: 3, bDetune: 25 }], [{ bDetune: 0 }], [{ bDetune: 20, bWarp: "sync", bWarpAmount: 60 }], [{ aOn: true }]],
  };
  it("each step passes with the settings its instruction asks for", () => {
    for (const [id, walk] of Object.entries(WALKS)) {
      const lesson = LESSONS.find((l) => l.id === id)!;
      expect(walk.length, id).toBe(lesson.steps.length);
      let state = { ...INITIAL, ...lesson.initial } as SynthState;
      walk.forEach(([change, extra], i) => {
        state = { ...state, ...change };
        const s = { ...snapshot(newTrack(INITIAL), state, { audioRunning: true, held: [], holdOn: false, now: 0 }), ...extra } as Snapshot;
        expect(lesson.steps[i]!.check(s), `${id} step ${i + 1}: ${lesson.steps[i]!.do}`).toBe(true);
        const said = lesson.steps[i]!.remark?.(s);
        if (said !== undefined) expect(said, id).not.toMatch(/NaN|undefined/);
      });
    }
  });
});

import { FLANGER_BASE, flangerNotchHz, phaserDb } from "../src/synth/fx";
describe("flanger and phaser", () => {
  it("the flanger's notches sit where half a cycle, one and a half, and so on fit in its delay", () => {
    expect(flangerNotchHz(FLANGER_BASE, 0)).toBeCloseTo(100, 6); expect(flangerNotchHz(FLANGER_BASE, 1)).toBeCloseTo(300, 6); expect(flangerNotchHz(0.0025, 0)).toBeCloseTo(200, 6);
    expect(INITIAL.flangerOn).toBe(false); expect(INITIAL.phaserOn).toBe(false);
  });
  it("a phaser at rest leaves the far ends alone and cuts deep notches in between, which move with its centre", () => {
    expect(phaserDb(800, 20)).toBeCloseTo(6, 0);                 // far below: the two paths add
    const dips = (centre: number) => { const out: number[] = []; let last = phaserDb(centre, 60), falling = false; for (let hz = 62; hz < 16000; hz *= 1.01) { const v = phaserDb(centre, hz); if (v > last && falling && last < -15) out.push(hz / 1.01); falling = v < last; last = v; } return out; };
    const at800 = dips(800), at1600 = dips(1600);
    expect(at800.length).toBe(4); expect(at1600.length).toBe(4);  // four stages give four notches
    expect(at1600[0]! / at800[0]!).toBeCloseTo(2, 1);             // an octave up, the notches are an octave up
    expect(at800[0]!).toBeLessThan(800); expect(at800[3]!).toBeGreaterThan(800);
  });
});

import { arpCycle, arpStepSeconds, nextArpTime } from "../src/synth/arp";
describe("the arpeggiator's rules", () => {
  it("orders the held keys up, down, up and down, or as they were pressed, over one to three octaves", () => {
    const keys = [64, 60, 67];
    expect(arpCycle(keys, "up", 1)).toEqual([60, 64, 67]); expect(arpCycle(keys, "down", 1)).toEqual([67, 64, 60]);
    expect(arpCycle(keys, "played", 1)).toEqual([64, 60, 67]); expect(arpCycle(keys, "updown", 1)).toEqual([60, 64, 67, 64]); // no repeated top or bottom
    expect(arpCycle(keys, "up", 2)).toEqual([60, 64, 67, 72, 76, 79]); expect(arpCycle(keys, "down", 2)[0]).toBe(79);
    expect(arpCycle([60, 60, 64], "up", 1)).toEqual([60, 64]); expect(arpCycle([], "up", 2)).toEqual([]); expect(arpCycle([60], "updown", 1)).toEqual([60]);
  });
  it("steps on the tempo clock's grid", () => {
    expect(arpStepSeconds(120, "2")).toBeCloseTo(0.25, 9); expect(arpStepSeconds(120, "4")).toBeCloseTo(0.125, 9); expect(arpStepSeconds(90, "3")).toBeCloseTo(60 / 90 / 3, 9);
    expect(nextArpTime(1.01, 0.25)).toBeCloseTo(1.25, 9); expect(nextArpTime(1.25, 0.25)).toBeCloseTo(1.25, 9);
    expect(INITIAL.arpOn).toBe("off");
  });
});

import { follow, ledgerLines, melody, played as scorePlayed, staffPlace, timing } from "../src/course/score";
describe("sheet music that follows along", () => {
  it("places notes on the treble staff: the bottom line is E, middle C needs a line of its own, sharps are marked", () => {
    expect(staffPlace(64)).toMatchObject({ step: 0, sharp: false, name: "E", key: "D" });
    expect(staffPlace(60)).toMatchObject({ step: -2, name: "C", key: "A" }); expect(ledgerLines(-2)).toEqual([-2]);
    expect(staffPlace(77).step).toBe(8); expect(ledgerLines(8)).toEqual([]); expect(ledgerLines(4)).toEqual([]);
    expect(staffPlace(66)).toMatchObject({ step: 1, sharp: true, name: "F♯", key: "T" }); expect(staffPlace(72).key).toBe("K");
    expect([64, 67, 71, 74, 77].map((n) => staffPlace(n).step)).toEqual([0, 2, 4, 6, 8]);   // the five lines
    expect([65, 69, 72, 76].map((n) => staffPlace(n).step)).toEqual([1, 3, 5, 7]);          // the four spaces
    expect(ledgerLines(12)).toEqual([10, 12]);
  });
  it("moves on when the right note is played, waits on a wrong one, and counts any octave", () => {
    const tune = melody([60, 62, 64]);
    expect(follow(tune, [])).toMatchObject({ at: 0, completed: 0, wrong: false });
    expect(follow(tune, [60])).toMatchObject({ at: 1, wrong: false });
    expect(follow(tune, [60, 65])).toMatchObject({ at: 1, wrong: true });      // waits
    expect(follow(tune, [60, 65, 74])).toMatchObject({ at: 2, wrong: false }); // D an octave up counts
    expect(follow(tune, [60, 62, 64])).toMatchObject({ at: 0, completed: 1 }); expect(scorePlayed(tune, [60, 62, 64])).toBe(true); expect(scorePlayed(tune, [60, 62])).toBe(false);
    expect(follow(tune, [60, 62, 64, 60])).toMatchObject({ at: 1, completed: 1 }); // and round again
  });
  it("a chord is passed by all its notes, in any order, and a stray note starts the chord again", () => {
    const chords = { items: [{ notes: [60, 64, 67], beats: 2 }, { notes: [65, 69, 72], beats: 2 }] };
    expect(follow(chords, [67, 60])).toMatchObject({ at: 0, part: [7, 0] });
    expect(follow(chords, [67, 60, 64])).toMatchObject({ at: 1, part: [] });
    expect(follow(chords, [60, 64, 62, 67])).toMatchObject({ at: 0, part: [7] });
    expect(scorePlayed(chords, [60, 64, 67, 72, 65, 69])).toBe(true);
    expect(timing(chords)).toEqual({ starts: [0, 2], total: 4 });
  });
});

import { levelsOf } from "../src/synth/engine";
describe("the level meter's two readings", () => {
  const wave = (f: (phase: number) => number, n = 4800) => Array.from({ length: n }, (_, i) => f((i * 10) / n % 1));
  it("a sine reads 3 dB between peak and average; a square reads none; the average never passes the peak", () => {
    const sine = levelsOf(wave((p) => 0.5 * Math.sin(2 * Math.PI * p)));
    expect(sine.peak).toBeCloseTo(-6.02, 1); expect(sine.peak - sine.rms).toBeCloseTo(3.01, 1);
    const square = levelsOf(wave((p) => (p < 0.5 ? 0.5 : -0.5))); expect(square.peak - square.rms).toBeCloseTo(0, 5);
    const spike = levelsOf(wave((p) => (p < 0.02 ? 1 : 0))); expect(spike.peak - spike.rms).toBeGreaterThan(15);
    expect(levelsOf(new Float32Array(64))).toEqual({ peak: -Infinity, rms: -Infinity });
  });
  it("the chapter on reading the tools sits after the filters and has its eight lessons", () => {
    expect(LESSONS.filter((l) => chapterOf(l) === "V").map((l) => l.id)).toEqual(["CV.1", "CV.2", "CV.3", "CV.4", "CV.5", "CV.6", "CV.7", "CV.8"]);
    expect(LESSONS[LESSONS.findIndex((l) => l.id === "CV.1") - 1]!.id).toBe("C2.C");
  });
});

import { cornerWave, fixedRandom, fmWave, GLASS_HARMONICS, ORGAN_STOPS, TABLE_GROUPS, tableName, VOWEL_BANDS } from "../src/synth/params";
describe("the wavetables added on 21 Nov 2026", () => {
  const mags = (table: (typeof TABLES)[number], position: number) => magnitudesA({ shape: "sine", table, position });
  const energy = (m: Float32Array) => m.reduce((a, v) => a + v * v, 0);
  it("the menu's groups hold every table exactly once, and every table has a name and sounds at every position", () => {
    const grouped = TABLE_GROUPS.flatMap(([, ids]) => ids);
    expect([...grouped].sort()).toEqual(TABLES.filter((t) => t !== "none").sort());
    expect(new Set(grouped).size).toBe(grouped.length); expect(TABLES.length).toBe(34);
    for (const t of TABLES) {
      expect(tableName(t).length).toBeGreaterThan(1);
      if (t === "none") continue;
      for (const p of [0, 17, 50, 83, 100]) { const m = mags(t, p); expect(m.every((v) => Number.isFinite(v)), `${t} ${p}`).toBe(true); expect(energy(m), `${t} ${p}`).toBeGreaterThan(0.05); expect(energy(m), `${t} ${p}`).toBeLessThan(20); }
    }
    for (const t of ["tilt", "oddeven", "ladder", "scatter", "pwm", "tricorner", "syncsaw", "bits", "rect", "power", "blit", "fm1", "fm2", "fm3", "sinefold", "vowels", "band", "gap", "stack", "organ", "comb", "glass", "grain"] as const) expect(TABLE_NOTES[t]!.length, t).toBeGreaterThan(40);
  });
  it("Hollow to full has no even harmonics at the start and a saw's at the end; Dark to bright brightens all the way", () => {
    const a = mags("oddeven", 0), b = mags("oddeven", 100);
    expect(a[2]!).toBe(0); expect(a[4]!).toBe(0); expect(a[3]! / a[1]!).toBeCloseTo(1 / 3, 6); expect(b[2]! / b[1]!).toBeCloseTo(0.5, 6);
    let last = -1; for (let p = 0; p <= 100; p += 10) { const br = brightness(mags("tilt", p)); expect(br).toBeGreaterThan(last); last = br; }
  });
  it("One harmonic at a time is exactly that, and Same sound, new shape keeps a saw's strengths while its picture changes", () => {
    for (const k of [1, 6, 16]) { const m = mags("ladder", ((k - 1) / 15) * 100); for (let n = 1; n <= 20; n++) expect(m[n]! > 0.01, `${k} ${n}`).toBe(n === k); }
    for (const frame of [0, 8, 32]) { const m = mags("scatter", (frame / 32) * 100); for (let n = 1; n <= 12; n++) expect(m[n]! * n).toBeCloseTo(1, 4); }
    const first = cosinesA({ shape: "sine", table: "scatter", position: 0 }), later = cosinesA({ shape: "sine", table: "scatter", position: 50 });
    expect(first.every((v) => Math.abs(v) < 1e-9)).toBe(true); expect(later.some((v) => Math.abs(v) > 0.1)).toBe(true);
  });
  it("Pulse width starts as a square; Triangle to saw goes from a triangle's harmonics to a saw's", () => {
    const sq = mags("pwm", 0); expect(sq[2]! / sq[1]!).toBeLessThan(0.01); expect(sq[3]! / sq[1]!).toBeCloseTo(1 / 3, 2);
    expect(mags("pwm", 60)[2]! / mags("pwm", 60)[1]!).toBeGreaterThan(0.3);
    const tri = mags("tricorner", 0), saw = mags("tricorner", 100);
    expect(tri[2]! / tri[1]!).toBeLessThan(0.001); expect(tri[3]! / tri[1]!).toBeCloseTo(1 / 9, 2);
    expect(saw[2]! / saw[1]!).toBeCloseTo(0.5, 1); expect(saw[5]! / saw[1]!).toBeCloseTo(0.2, 1);
    expect(cornerWave(0, 0.3)).toBe(-1); expect(cornerWave(0.3, 0.3)).toBeCloseTo(1, 9); expect(cornerWave(0.65, 0.3)).toBeCloseTo(0, 9);
  });
  it("the FM tables follow Chowning's rule for which harmonics a ratio gives", () => {
    expect(mags("fm1", 0)[2]!).toBeLessThan(1e-4);                                           // no shaking: a sine
    const one = mags("fm1", 60); expect(one[2]!).toBeGreaterThan(0.05); expect(one[3]!).toBeGreaterThan(0.05);
    const two = mags("fm2", 70); for (const n of [2, 4, 6, 8]) expect(two[n]!).toBeLessThan(1e-3); expect(two[3]!).toBeGreaterThan(0.05); expect(two[5]!).toBeGreaterThan(0.05);
    const three = mags("fm3", 70); for (const n of [3, 6, 9]) expect(three[n]!).toBeLessThan(1e-3); expect(three[2]!).toBeGreaterThan(0.05); expect(three[4]!).toBeGreaterThan(0.05);
    expect(fmWave(0.25, 1, 0)).toBeCloseTo(1, 12);
  });
  it("Impulse train has equal harmonics; Organ stops, Every nth harmonic and Glass hold the harmonics they name", () => {
    const b = mags("blit", 100); for (let n = 2; n <= 64; n++) expect(b[n]!).toBeCloseTo(b[1]!, 6);
    const b1 = mags("blit", 0); expect(b1[2]!).toBe(0);
    const o = mags("organ", 100); for (let n = 1; n <= 10; n++) expect(o[n]! > 0.01, `organ ${n}`).toBe(ORGAN_STOPS.includes(n));
    const c = mags("comb", (2 / 7) * 100); for (let n = 1; n <= 13; n++) expect(c[n]! > 1e-6, `comb ${n}`).toBe((n - 1) % 3 === 0);
    const g = mags("glass", 100); for (let n = 1; n <= 50; n++) expect(g[n]! > 1e-6, `glass ${n}`).toBe(GLASS_HARMONICS.includes(n));
  });
  it("Vowels lifts a band at each vowel's places, the stack adds the copies it names, and the random list never changes", () => {
    const a = mags("vowels", 0); expect(a[7]! * 7).toBeGreaterThan(a[3]! * 3 * 2);       // near harmonic 6.6, well above a plain saw's share
    expect(Object.keys(VOWEL_BANDS)).toEqual(["A", "E", "I", "O", "U"]);
    const s0 = mags("stack", 0), s1 = mags("stack", 100 / 3);
    expect(s0[2]! / s0[1]!).toBeCloseTo(0.5, 6); expect(s1[2]! / s1[1]!).toBeCloseTo(1, 6); // the octave copy doubles the second harmonic
    expect(fixedRandom(3, 42)).toEqual(fixedRandom(3, 42)); expect(fixedRandom(3, 42)).not.toEqual(fixedRandom(3, 43));
    expect(mags("grain", 0)).not.toEqual(mags("grain", 100));
  });
  it("Sync sweep and Folded sine start plain and gain harmonics; Staircase smooths as its steps grow", () => {
    expect(mags("syncsaw", 0)[2]! / mags("syncsaw", 0)[1]!).toBeCloseTo(0.5, 1);
    expect(brightness(mags("syncsaw", 100))).toBeGreaterThan(brightness(mags("syncsaw", 0)));
    expect(mags("sinefold", 0)[3]! / mags("sinefold", 0)[1]!).toBeLessThan(0.2); expect(brightness(mags("sinefold", 100))).toBeGreaterThan(0.5);
    expect(mags("bits", 0)[2]!).toBeLessThan(0.01);                                          // two levels: a square
    expect(mags("rect", 100)[1]!).toBeLessThan(0.01);                                        // both halves up: the first harmonic is gone
  });
});

describe("the synth keeps 512 harmonics", () => {
  const base = { shape: "saw" as const, table: "none" as const, position: 0, warp: "none" as const, warpAmount: 0 };
  it("a saw's harmonics run on as 1/n to the 512th", async () => {
    const { HARMONICS, harmonicsA } = await import("../src/synth/params");
    expect(HARMONICS).toBe(512);
    const h = harmonicsA(base);
    for (const n of [65, 200, 512]) expect(h[n]!).toBeCloseTo(1 / n, 9);
  });
  it("a drawn-out saw measures within 0.2 dB of 1/n right to the top, and a table drawn out and measured again comes back the same", async () => {
    const { magnitudesA, tableSamples } = await import("../src/synth/params");
    const { harmonicsOf } = await import("../src/synth/wtedit");
    const m = magnitudesA({ shape: "sine", table: "syncsaw", position: 0 });
    for (const n of [1, 64, 300, 512]) expect(Math.abs(20 * Math.log10(m[n]! * n))).toBeLessThan(0.2);
    const back = harmonicsOf(tableSamples("fm2")[6]!, 512), was = magnitudesA({ shape: "sine", table: "fm2", position: 50 });
    for (let n = 1; n <= 40; n++) expect(Math.hypot(back.sin[n]!, back.cos[n]!)).toBeCloseTo(was[n]!, 4);
  });
  it("warp still works: sync at full plays a sine four times as fast, and a warped saw has harmonics past the 64th", async () => {
    const { spectrumA } = await import("../src/synth/params");
    const s = spectrumA({ ...base, shape: "sine", warp: "sync", warpAmount: 100 });
    expect(Math.hypot(s.sin[4]!, s.cos[4]!)).toBeGreaterThan(0.99);
    expect(Math.hypot(s.sin[1]!, s.cos[1]!)).toBeLessThan(0.01);
    const w = spectrumA({ ...base, warp: "bend", warpAmount: 40 });
    expect(Math.hypot(w.sin[200]!, w.cos[200]!)).toBeGreaterThan(0.001);
    const t0 = performance.now();
    for (let a = 1; a <= 50; a++) spectrumA({ ...base, warp: "mirror", warpAmount: a });
    expect(performance.now() - t0).toBeLessThan(500);
  });
});
