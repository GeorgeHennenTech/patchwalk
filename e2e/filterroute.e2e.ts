import { expect, test } from "@playwright/test";
import { openLesson, watchErrors } from "./helpers";

type E = { ctx: AudioContext; analyser: AnalyserNode; state: Record<string, unknown>; update(s: Record<string, unknown>): void; noteOn(n: number, v: number): void; noteOff(n: number): void };

/** Hold a 110 Hz note and read the level at a few harmonics. `during` changes settings while it sounds. */
async function read(page: import("@playwright/test").Page, change: Record<string, unknown>, during?: Record<string, unknown>) {
  return page.evaluate(async ({ change, during }) => {
    const e = (window as unknown as { __patchwalkEngine: E }).__patchwalkEngine, sr = e.ctx.sampleRate;
    e.update({ ...e.state, ...change });
    const an = e.ctx.createAnalyser(); an.fftSize = 32768; an.smoothingTimeConstant = 0; e.analyser.connect(an);
    e.noteOn(45, 100);
    await new Promise((r) => setTimeout(r, 700));
    const voice = (e as unknown as { voices: { startedAt: number }[] }).voices[0]!.startedAt;
    if (during) e.update({ ...e.state, ...during });
    await new Promise((r) => setTimeout(r, 900));
    const d = new Float32Array(an.frequencyBinCount), at = (hz: number) => { const k = Math.round((hz * an.fftSize) / sr); let top = -Infinity; for (let i = k - 2; i <= k + 2; i++) top = Math.max(top, d[i]!); return top; };
    const sum = { h1: 0, h20: 0, sub: 0 };
    for (let i = 0; i < 5; i++) { an.getFloatFrequencyData(d); sum.h1 += at(110) / 5; sum.h20 += at(2200) / 5; sum.sub += at(55) / 5; await new Promise((r) => setTimeout(r, 100)); }
    const now = (e as unknown as { voices: { startedAt: number }[] }).voices, sounding = now.length === 1 && now[0]!.startedAt === voice ? 1 : 0;
    e.noteOff(45);
    await new Promise((r) => setTimeout(r, 300));
    return { ...sum, sounding };
  }, { change, during });
}

test("a source switched out of the filter is heard unfiltered while the rest stay filtered", async ({ page }) => {
  test.setTimeout(120_000);
  const errors = watchErrors(page);
  await openLesson(page, "Wavetables");
  await page.getByRole("button", { name: /Show the whole synth/ }).click();
  const base = { aOn: true, shape: "saw", table: "none", voices: 1, warp: "off", bOn: false, cOn: false, subOn: true, subLevelDb: 0, noiseOn: false, volumeDb: -24, randomPhase: 0, filter2On: false, drive: 0, keyTrack: 0, fmAmount: 0, ringAmount: 0,
    aFilter: true, bFilter: true, cFilter: true, subFilter: true, noiseFilter: true };
  const open = await read(page, { ...base, filterOn: false });
  const shut = await read(page, { ...base, filterOn: true, filterType: "low", slope: "24", cutoff: 150, resonance: 0 });
  const past = await read(page, { ...base, filterOn: true, filterType: "low", slope: "24", cutoff: 150, resonance: 0, aFilter: false });
  const high = await read(page, { ...base, filterOn: true, filterType: "high", slope: "24", cutoff: 2000, resonance: 0, subFilter: false });
  const live = await read(page, { ...base, filterOn: true, filterType: "low", slope: "24", cutoff: 150, resonance: 0 }, { aFilter: false });
  console.log(JSON.stringify({ open, shut, past, high, live }));
  // the closed filter takes the saw's twentieth harmonic far down; out of the filter it is back where it was
  expect(open.h20 - shut.h20).toBeGreaterThan(40);
  expect(Math.abs(past.h20 - open.h20)).toBeLessThan(0.5);
  expect(Math.abs(past.h1 - open.h1)).toBeLessThan(0.5);
  // a sub kept out of a high-pass keeps its level; the saw's bottom is still filtered away
  expect(Math.abs(high.sub - open.sub)).toBeLessThan(0.5);
  expect(open.h1 - high.h1).toBeGreaterThan(30);
  // switching while the note sounds does not restart it, and ends in the same place
  expect(live.sounding).toBe(1);
  expect(Math.abs(live.h20 - past.h20)).toBeLessThan(0.5);
  // the switch is on the panel
  await expect(page.getByLabel("A through the filter")).toBeVisible();
  await expect(page.getByLabel("Sub through the filter")).toBeVisible();
  expect(errors).toEqual([]);
});
