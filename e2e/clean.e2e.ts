import { expect, test, type Page } from "@playwright/test";
import { openLesson, watchErrors } from "./helpers";

// The synth's output, measured on the real page: wave shapes come out as drawn, nothing leaves above the
// limiter's ceiling, wavetables are evened out in loudness, a swept wave glides instead of stepping, and
// the high-quality setting folds less back.

type E = { ctx: AudioContext; analyser: AnalyserNode; state: Record<string, unknown>; limited: boolean; update(s: Record<string, unknown>): void; noteOn(n: number, v: number): void; noteOff(n: number): void };
type Reading = { peak: number; rms: number; between: number; stray: number };

/** Play some notes with settings changed and read the output: peak, average, what lies between harmonics, and what is not on a harmonic at all. */
async function read(page: Page, change: Record<string, unknown>, notes = [45]): Promise<Reading> {
  return page.evaluate(async ({ change, notes }) => {
    const e = (window as unknown as { __patchwalkEngine: E }).__patchwalkEngine, sr = e.ctx.sampleRate;
    const plain = { aOn: true, bOn: false, cOn: false, subOn: false, noiseOn: false, filterOn: false, voices: 1, shape: "saw", table: "none", position: 0, warp: "none", warpAmount: 0, volumeDb: -12, envA: 5, envS: 100,
      lfo1Dest: "none", lfo2Dest: "none", lfo3Dest: "none", env2Dest: "none", matrix: [], fmAmount: 0, ringAmount: 0 };
    e.update({ ...e.state, ...plain, ...change });
    const an = e.ctx.createAnalyser(); an.fftSize = 32768; an.smoothingTimeConstant = 0; e.analyser.connect(an);
    for (const n of notes) e.noteOn(n, 127);
    await new Promise((r) => setTimeout(r, 1500));
    const x = new Float32Array(an.fftSize); an.getFloatTimeDomainData(x);
    const f = new Float32Array(an.frequencyBinCount); an.getFloatFrequencyData(f);
    for (const n of notes) e.noteOff(n);
    await new Promise((r) => setTimeout(r, 400));
    e.analyser.disconnect(an);
    let peak = 0, sum = 0; for (const v of x) { peak = Math.max(peak, Math.abs(v)); sum += v * v; }
    const db = (v: number) => 20 * Math.log10(v + 1e-12), hz = 440 * 2 ** ((notes[0]! - 69) / 12), bin = sr / an.fftSize;
    // half way between harmonics, 1 to 8 kHz: where the splatter of a stepped change shows
    let between = 0, count = 0;
    for (let k = Math.ceil(1000 / hz); (k + 0.5) * hz < 8000; k++) { between += 10 ** (f[Math.round(((k + 0.5) * hz) / bin)]! / 10); count++; }
    // everything under 16 kHz that is not within a few bins of a harmonic: where fold-back shows
    let stray = 0;
    for (let i = Math.ceil(200 / bin); i * bin < 16000; i++) { const near = Math.abs((i * bin) / hz - Math.round((i * bin) / hz)) * hz / bin; if (near > 6) stray += 10 ** (f[i]! / 10); }
    return { peak: db(peak), rms: db(Math.sqrt(sum / x.length)), between: 10 * Math.log10(between / Math.max(1, count) + 1e-30), stray: 10 * Math.log10(stray + 1e-30) };
  }, { change, notes });
}

/**
 * The cleanest of up to three readings of what lies between the harmonics. The page plays in real time, so on
 * a busy machine the audio can drop out for a moment, which spatters noise between the harmonics like the
 * fault being looked for. A stepped wave change spatters every reading; a dropout only some. Stops early once one passes.
 */
async function cleanest(page: Page, change: Record<string, unknown>, notes: number[], under: number): Promise<Reading> {
  let best: Reading | undefined;
  for (let i = 0; i < 3; i++) { const r = await read(page, change, notes); if (!best || r.between < best.between) best = r; if (best.between < under) break; }
  return best!;
}

test("waves keep their shape, the limiter holds, tables are evened out and sweeps glide", async ({ page }) => {
  test.setTimeout(120_000);
  const errors = watchErrors(page);
  await openLesson(page, "Wavetables");
  await expect.poll(() => page.evaluate(() => (window as unknown as { __patchwalkEngine: E }).__patchwalkEngine.limited)).toBe(true);   // the limiter is fetched, so it can arrive a moment after the page

  // 1. shapes: with everything switched off a saw and a square come out as drawn (their flat parts used to be bent)
  const sine = await read(page, { shape: "sine" }), saw = await read(page, { shape: "saw" }), square = await read(page, { shape: "square" });
  expect(sine.peak - sine.rms).toBeCloseTo(3.01, 1);
  expect(saw.peak - saw.rms).toBeLessThan(6.6);      // 4.8 for a perfect saw, plus the ripple of a wave made from harmonics
  expect(square.peak - square.rms).toBeLessThan(2);  // 0 for a perfect square, plus the same ripple
  expect(sine.peak).toBeCloseTo(-22.82, 0);          // and no level moved when the guard was replaced

  // 2. the limiter: six loud notes at once never pass the ceiling (they used to reach +6 dB, which clips)
  const loud = await read(page, { shape: "saw", volumeDb: 6 }, [45, 52, 57, 60, 64, 69]);
  expect(loud.peak).toBeLessThan(-0.9);
  expect(loud.peak).toBeGreaterThan(-1.6);

  // 3. loudness between tables: a pulse table matches a saw; a spike is brought up as far as its peak allows
  const pwm = await read(page, { table: "pwm", position: 50 }), blit = await read(page, { table: "blit", position: 100 });
  expect(Math.abs(pwm.rms - saw.rms)).toBeLessThan(1);
  expect(saw.rms - blit.rms).toBeLessThan(7);         // it was 15 dB quieter
  expect(blit.peak - saw.peak).toBeLessThan(9.6);     // and its peak is never more than 9 dB over a basic shape's

  // 4. a swept wave glides: far less lands between the harmonics than a stepped change leaves, and no spikes
  const sweep = await cleanest(page, { table: "pwm", position: 50, lfo1Dest: "position", lfo1Amount: 60, lfo1Rate: 2, lfo1Shape: "sine" }, [69], -114);
  expect(sweep.between).toBeLessThan(-114);           // -118 to -125 over several runs; it was -109
  const warp = await cleanest(page, { warp: "bend", warpAmount: 50, lfo1Dest: "warpAmount", lfo1Amount: 60, lfo1Rate: 2, lfo1Shape: "sine" }, [69], -122);
  expect(warp.between).toBeLessThan(-122);            // -124 to -138 over several runs; it was -119
  const bright = await read(page, { table: "tilt", position: 50, lfo1Dest: "position", lfo1Amount: 100, lfo1Rate: 8, lfo1Shape: "sine" });
  expect(bright.peak - saw.peak).toBeLessThan(10.5);
  console.log(JSON.stringify({ sine, saw, square, loud, pwm, blit, sweep, warp, bright }, (_, v) => (typeof v === "number" ? +v.toFixed(1) : v)));
  expect(errors).toEqual([]);
});

test("the high-quality setting runs at 96,000 a second and folds less back", async ({ page }) => {
  test.setTimeout(120_000);
  const fm = { shape: "sine", bShape: "sine", fmAmount: 100 };
  await openLesson(page, "Wavetables");
  const usual = await page.evaluate(() => (window as unknown as { __patchwalkEngine: E }).__patchwalkEngine.ctx.sampleRate);
  const before = await read(page, fm, [103]);
  // the switch sits beside Skin and Motion, and says a reload is needed
  const button = page.getByRole("button", { name: /^Quality:/ }).first();
  await expect(button).toHaveText("Quality: standard");
  await button.click();
  await expect(button).toHaveText("Quality: high (reload the page to apply)");
  expect(await page.evaluate(() => localStorage.getItem("patchwalk.quality.v1"))).toBe("high");
  await page.reload();
  await openLesson(page, "Wavetables");
  const rate = await page.evaluate(() => (window as unknown as { __patchwalkEngine: E }).__patchwalkEngine.ctx.sampleRate);
  expect(rate).toBe(96000);
  const after = await read(page, fm, [103]);
  console.log(JSON.stringify({ usual, before, after }, (_, v) => (typeof v === "number" ? +v.toFixed(1) : v)));
  expect(Math.abs(after.rms - before.rms)).toBeLessThan(3);
  expect(after.stray).toBeLessThan(before.stray - 30);   // measured: -38 dB at the usual rate, -108 at 96,000
  await page.evaluate(() => localStorage.removeItem("patchwalk.quality.v1"));
});
