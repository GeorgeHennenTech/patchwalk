import { describe, expect, it } from "vitest";
import { filter2Stage, filterStages, isThrough, stageResponse, throughStage } from "../src/synth/filter";
import { heard, INITIAL, spectrumA, TABLES, TRIM_DOWN_DB, TRIM_UP_DB, waveOf, waveTrim } from "../src/synth/params";
import { LimiterDsp } from "../src/daw/dsp";

describe("a stage that changes nothing", () => {
  it("passes every frequency at the same level and with no shift in timing", () => {
    for (const f of [30, 110, 440, 3000, 15000]) {
      const [re, im] = stageResponse(throughStage(1000), f, 48000);
      expect(re).toBeCloseTo(1, 9);
      expect(im).toBeCloseTo(0, 9);   // an all-pass stage keeps the level too, but not this: it shifts timing
    }
  });
  it("is what a switched-off filter is made of", () => {
    expect(filterStages(INITIAL, 60).every(isThrough)).toBe(true);
    expect(isThrough(filter2Stage(INITIAL))).toBe(true);
    expect(isThrough({ type: "peaking", hz: 1000, q: 1, gainDb: 6 })).toBe(false);
  });
});

describe("even loudness between waves", () => {
  const a = (change: Partial<typeof INITIAL>) => waveOf({ ...INITIAL, ...change }, "a");
  it("never touches a basic shape with no warp", () => {
    for (const shape of ["sine", "saw", "square", "triangle"] as const) expect(waveTrim(a({ shape }))).toBe(1);
    expect(waveTrim(a({ shape: "square", warp: "bend", warpAmount: 0 }))).toBe(1);
  });
  it("stays inside its limits for every table at every position", () => {
    for (const table of TABLES) for (const position of [0, 25, 50, 75, 100]) for (const limit of [512, 200, 20]) {
      const g = 20 * Math.log10(waveTrim(a({ table, position }), limit)), now = heard(spectrumA(a({ table, position })), limit);
      expect(Number.isFinite(g)).toBe(true);
      expect(g).toBeGreaterThanOrEqual(-TRIM_DOWN_DB - 1e-6);
      // the played peak never ends up more than the limit above a basic shape's
      expect(g + 20 * Math.log10(Math.max(now.peak, 1e-9))).toBeLessThanOrEqual(TRIM_UP_DB + 1e-6);
    }
  });
  it("brings a pulse table to a saw's level and lifts a spike as far as its peak allows", () => {
    const saw = heard(spectrumA(a({ shape: "saw" }))).rms;
    const pulse = a({ table: "pwm", position: 50 });
    expect(20 * Math.log10((heard(spectrumA(pulse)).rms * waveTrim(pulse)) / saw)).toBeCloseTo(0, 1);
    expect(20 * Math.log10(waveTrim(a({ table: "blit", position: 100 })))).toBeCloseTo(TRIM_UP_DB, 1);
  });
  it("reads oscillators B and C through their own settings", () => {
    const s = { ...INITIAL, bTable: "blit" as const, bPosition: 100, cTable: "pwm" as const, cPosition: 50 };
    expect(waveTrim(waveOf(s, "b"))).toBeGreaterThan(2);
    expect(waveTrim(waveOf(s, "a"))).toBe(1);
    expect(waveTrim(waveOf(s, "c"))).not.toBe(1);
  });
});

describe("the limiter, with its quicker search", () => {
  it("never lets a sample past the ceiling and leaves quiet sound exactly alone", () => {
    const sr = 48000, dsp = new LimiterDsp(sr); dsp.set({ gain: 0, ceiling: -1, release: 120 });
    const ceiling = 10 ** (-1 / 20), n = 128 * 400, lag = dsp.lag;
    const inL = new Float32Array(n), outL = new Float32Array(n), outR = new Float32Array(n);
    // quiet, then bursts well over full level at awkward moments, then quiet again
    for (let i = 0; i < n; i++) { const loud = (i > 6000 && i < 9000) || (i > 20000 && i < 20040) || i === 30000 ? 3 : 0.2; inL[i] = loud * Math.sin(i * 0.21) * (i % 977 === 0 ? 1.5 : 1); }
    for (let i = 0; i < n; i += 128) dsp.run(inL.subarray(i, i + 128), inL.subarray(i, i + 128), outL.subarray(i, i + 128), outR.subarray(i, i + 128));
    let top = 0; for (const v of outL) top = Math.max(top, Math.abs(v));
    expect(top).toBeLessThanOrEqual(ceiling + 1e-6);
    // long before anything loud, the sound comes out as it went in (only late by the look-ahead)
    for (let i = 1000; i < 4000; i++) expect(outL[i]).toBeCloseTo(inL[i - lag]!, 6);
    // and it is nearly back to that once the loud part is well past (the release eases back, it never snaps)
    for (let i = n - 2000; i < n; i++) { const was = inL[i - lag]!; if (Math.abs(was) > 0.05) { expect(outL[i]! / was).toBeGreaterThan(0.95); expect(outL[i]! / was).toBeLessThanOrEqual(1 + 1e-6); } }
  });
});
