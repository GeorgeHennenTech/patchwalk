import { expect, test } from "@playwright/test";
import { openLesson, watchErrors } from "./helpers";

type Slot = { on?: GainNode };
type E = { ctx: AudioContext; analyser: AnalyserNode; state: Record<string, unknown>; update(s: Record<string, unknown>): void; noteOn(n: number, v: number): void; noteOff(n: number): void; voices: { startedAt: number; a: Slot[] }[] };

test("an LFO moves octave, semitone and the number of voices in whole steps without restarting the note", async ({ page }) => {
  test.setTimeout(120_000);
  const errors = watchErrors(page);
  await openLesson(page, "Wavetables");
  await page.getByRole("button", { name: /Show the whole synth/ }).click();
  const got = await page.evaluate(async () => {
    const e = (window as unknown as { __patchwalkEngine: E }).__patchwalkEngine, sr = e.ctx.sampleRate;
    const an = e.ctx.createAnalyser(); an.fftSize = 16384; an.smoothingTimeConstant = 0; e.analyser.connect(an);
    const d = new Float32Array(an.frequencyBinCount);
    const peak = () => { an.getFloatFrequencyData(d); let k = 1; for (let i = 2; i < d.length; i++) if (d[i]! > d[k]!) k = i; return (k * sr) / an.fftSize; };
    // how loud the outermost detuned voices are (half the detune either side of the note) against the note itself
    const side = () => { an.getFloatFrequencyData(d); const at = (hz: number) => { const k = Math.round((hz * an.fftSize) / sr); return Math.max(d[k - 1]!, d[k]!, d[k + 1]!); }; return Math.max(at(440 * 2 ** (50 / 1200)), at(440 * 2 ** (-50 / 1200))) - at(440); };
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const base = { aOn: true, shape: "sine", table: "none", voices: 1, detune: 0, warp: "off", bOn: false, cOn: false, subOn: false, noiseOn: false, filterOn: false, volumeDb: -24, randomPhase: 0,
      lfo1Shape: "square", lfo1Sync: "hz", lfo1Rate: 0.5, lfo1Trig: "retrig", lfo1Way: "both", lfo1Rise: 0, octave: 0, semitone: 0 };
    const run = async (change: Record<string, unknown>) => {
      e.update({ ...e.state, ...base, ...change });
      e.noteOn(69, 100);
      const began = e.voices[0]!.startedAt;
      await wait(600); const first = peak(), open1 = side();
      await wait(1000); const second = peak(), open2 = side();
      const same = e.voices.length === 1 && e.voices[0]!.startedAt === began, built = e.voices[0]!.a.length;
      e.noteOff(69); await wait(300);
      return { first, second, same, built, open1, open2 };
    };
    return {
      octave: await run({ lfo1Dest: "octave", lfo1Amount: 34 }),
      semitone: await run({ lfo1Dest: "semitone", lfo1Amount: 58 }),
      voices: await run({ lfo1Dest: "voices", lfo1Amount: 100, voices: 4, detune: 100 }),
      still: await run({ lfo1Dest: "none", lfo1Amount: 0, voices: 3 }),
    };
  });
  console.log(JSON.stringify(got));
  // an octave up, then an octave down, on a 440 Hz note
  expect(got.octave.first / 880).toBeCloseTo(1, 1);
  expect(got.octave.second / 220).toBeCloseTo(1, 1);
  expect(got.octave.same).toBe(true);
  // seven semitones up (a fifth: 659 Hz), then seven down (294 Hz)
  expect(Math.abs(got.semitone.first - 659.3)).toBeLessThan(6);
  expect(Math.abs(got.semitone.second - 293.7)).toBeLessThan(6);
  // every voice the box allows is built; seven sound, then one; the note never starts again
  expect(got.voices.built).toBe(7);
  expect(got.voices.open1).toBeGreaterThan(-12);   // seven voices: the outer ones are heard
  expect(got.voices.open2).toBeLessThan(-25);      // one voice: nothing out there
  expect(got.voices.same).toBe(true);
  // with nothing connected a note is built with just the voices set, as before
  expect(got.still.built).toBe(3);
  // the boxes are in the destination menu
  await expect(page.locator('select option[value="octave"]').first()).toBeAttached();
  await expect(page.locator('select option[value="voices"]').first()).toBeAttached();
  expect(errors).toEqual([]);
});
