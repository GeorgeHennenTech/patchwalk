import { expect, test } from "@playwright/test";
import { openLesson, watchErrors } from "./helpers";

type E = { ctx: AudioContext; analyser: AnalyserNode; state: Record<string, unknown>; update(s: Record<string, unknown>): void; noteOn(n: number, v: number): void; noteOff(n: number): void };

/** Play note 57 (220 Hz) with some settings changed, and read the loudest frequency and the level on each side. */
async function hear(page: import("@playwright/test").Page, change: Record<string, unknown>) {
  return page.evaluate(async (change) => {
    const e = (window as unknown as { __patchwalkEngine: E }).__patchwalkEngine, sr = e.ctx.sampleRate;
    e.update({ ...e.state, ...change });
    const an = e.ctx.createAnalyser(); an.fftSize = 16384; an.smoothingTimeConstant = 0; e.analyser.connect(an);
    const split = e.ctx.createChannelSplitter(2), l = e.ctx.createAnalyser(), r = e.ctx.createAnalyser();
    l.fftSize = r.fftSize = 4096; e.analyser.connect(split); split.connect(l, 0); split.connect(r, 1);
    e.noteOn(57, 100);
    await new Promise((res) => setTimeout(res, 1200));
    const d = new Float32Array(an.frequencyBinCount); an.getFloatFrequencyData(d);
    const rms = (a: AnalyserNode) => { const x = new Float32Array(a.fftSize); a.getFloatTimeDomainData(x); return 20 * Math.log10(Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length) + 1e-9); };
    const left = rms(l), right = rms(r);
    e.noteOff(57);
    await new Promise((res) => setTimeout(res, 400));
    let k = 1; for (let i = 2; i < d.length; i++) if (d[i]! > d[k]!) k = i;
    return { peakHz: (k * sr) / an.fftSize, left, right };
  }, change);
}

test("Osc C sounds at its own pitch, and C, the sub and the noise each pan", async ({ page }) => {
  const errors = watchErrors(page);
  await openLesson(page, "Wavetables");
  const off = { aOn: false, bOn: false, subOn: false, noiseOn: false, filterOn: false };
  const c = await hear(page, { ...off, cOn: true, cShape: "sine", cOctave: 1, cPan: 0 });
  expect(Math.abs(c.peakHz - 440)).toBeLessThan(4);
  expect(Math.abs(c.left - c.right)).toBeLessThan(1);
  const cLeft = await hear(page, { ...off, cOn: true, cShape: "sine", cOctave: 0, cSemitone: 7, cPan: -100 });
  expect(Math.abs(cLeft.peakHz - 329.6)).toBeLessThan(4);
  expect(cLeft.left - cLeft.right).toBeGreaterThan(30);
  const sub = await hear(page, { ...off, cOn: false, subOn: true, subPan: 100 });
  expect(sub.right - sub.left).toBeGreaterThan(30);
  const noise = await hear(page, { ...off, noiseOn: true, noiseLevelDb: -12, noisePan: -100 });
  expect(noise.left - noise.right).toBeGreaterThan(30);
  console.log(JSON.stringify({ c, cLeft, sub, noise }));
  // the panel is in the whole synth, between Osc B and the noise
  await page.getByRole("button", { name: /Show the whole synth/i }).first().click();
  await expect(page.getByText("Osc C", { exact: true }).first()).toBeVisible();
  expect(errors).toEqual([]);
});
