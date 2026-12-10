import { expect, test } from "@playwright/test";
import { openLesson, watchErrors } from "./helpers";

type E = { ctx: AudioContext; analyser: AnalyserNode; state: Record<string, unknown>; noteOn(n: number, v: number): void; noteOff(n: number): void; voices: unknown[] };

test("an acid preset loads from the Presets bar, plays one note at a time, snaps shut and answers to how hard it is played", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/");
  await openLesson(page, "Wavetables");
  await page.locator(".preset-bar > summary").click();
  await page.locator(".preset-bar li", { hasText: "Acid: classic saw" }).getByRole("button", { name: "Load" }).click();
  const got = await page.evaluate(async () => {
    const e = (window as unknown as { __patchwalkEngine: E }).__patchwalkEngine, a = e.analyser; a.smoothingTimeConstant = 0; a.fftSize = 4096;
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms)), td = new Float32Array(a.fftSize), fd = new Float32Array(a.frequencyBinCount);
    const rms = () => { a.getFloatTimeDomainData(td); let s = 0; for (const x of td) s += x * x; return 10 * Math.log10(s / td.length + 1e-12); };
    /** Level of everything from 1.5 kHz up, in dB: how open the filter is. */
    const top = () => { a.getFloatFrequencyData(fd); const hz = e.ctx.sampleRate / a.fftSize; let s = 0; for (let i = Math.round(1500 / hz); i < fd.length; i++) s += 10 ** (fd[i]! / 10); return 10 * Math.log10(s + 1e-12); };
    const hit = async (v: number) => { e.noteOn(45, v); await wait(60); const early = top(); await wait(90); const level = rms(); await wait(650); const late = top(); e.noteOff(45); await wait(400); return { early, late, level }; };
    const soft = await hit(40), hard = await hit(127);
    e.noteOn(45, 100); e.noteOn(52, 100); await wait(80); const voices = e.voices.length; e.noteOff(52); e.noteOff(45);
    return { soft, hard, voices, mode: e.state.voiceMode, dest: e.state.env2Dest, macro: e.state.macro1Name };
  });
  console.log(JSON.stringify(got));
  expect(got.mode).toBe("mono"); expect(got.dest).toBe("cutoff"); expect(got.macro).toBe("Cutoff");
  expect(got.voices).toBe(1);                                  // one note at a time
  expect(got.hard.early - got.hard.late).toBeGreaterThan(8);    // the filter snaps open and falls shut
  expect(got.hard.level - got.soft.level).toBeGreaterThan(3);   // a harder note is louder
  expect(got.hard.early - got.soft.early).toBeGreaterThan(3);   // and brighter
  expect(errors).toEqual([]);
});
