import { expect, test } from "@playwright/test";
import { filterResponseDb } from "../src/synth/filter";
import { INITIAL, type SynthState } from "../src/synth/params";
import { openLesson, watchErrors } from "./helpers";

type E = { ctx: AudioContext; analyser: AnalyserNode; state: Record<string, unknown>; update(s: Record<string, unknown>): void; noteOn(n: number, v: number): void; noteOff(n: number): void };
const NOTE = 33, HZ = 55, COUNT = 80;

/** Hold a low saw and read the level of each of its first harmonics, averaged over several looks. */
async function harmonics(page: import("@playwright/test").Page, change: Record<string, unknown>) {
  return page.evaluate(async ({ change, NOTE, HZ, COUNT }) => {
    const e = (window as unknown as { __patchwalkEngine: E }).__patchwalkEngine, sr = e.ctx.sampleRate;
    e.update({ ...e.state, ...change });
    const an = e.ctx.createAnalyser(); an.fftSize = 32768; an.smoothingTimeConstant = 0; e.analyser.connect(an);
    e.noteOn(NOTE, 100);
    await new Promise((res) => setTimeout(res, 1500));
    const sum = new Float64Array(COUNT + 1), d = new Float32Array(an.frequencyBinCount), x = new Float32Array(an.fftSize);
    let power = 0;
    for (let look = 0; look < 6; look++) {
      an.getFloatFrequencyData(d);
      for (let n = 1; n <= COUNT; n++) {
        const k = Math.round((n * HZ * an.fftSize) / sr);
        let top = -Infinity; for (let i = k - 2; i <= k + 2; i++) top = Math.max(top, d[i]!);
        sum[n]! += 10 ** (top / 10);
      }
      an.getFloatTimeDomainData(x); power += x.reduce((s, v) => s + v * v, 0) / x.length;
      await new Promise((res) => setTimeout(res, 120));
    }
    e.noteOff(NOTE);
    await new Promise((res) => setTimeout(res, 400));
    return { db: Array.from(sum, (p) => 10 * Math.log10(p / 6 + 1e-20)), rms: 10 * Math.log10(power / 6 + 1e-20) };
  }, { change, NOTE, HZ, COUNT });
}

test("the vowel filter lets through what its drawn curve says", async ({ page }) => {
  test.setTimeout(120_000);
  const errors = watchErrors(page);
  await openLesson(page, "Wavetables");
  const base = { aOn: true, shape: "saw", table: "none", voices: 1, bOn: false, cOn: false, subOn: false, noiseOn: false, volumeDb: -24, randomPhase: 0, vowel: 0, vowelY: 50, formantShift: 0, vowelMix: 100, voiceType: "man", vowelStudy: "1952", vowelLine: "five", resonance: 0, growl: 0 };
  const dry = await harmonics(page, { ...base, filterOn: false });
  const cases: [string, Partial<SynthState>][] = [
    ["A", { filterType: "vowel", vowel: 0, resonance: 20 }],
    ["I", { filterType: "vowel", vowel: 50, resonance: 20 }],
    ["U sharp", { filterType: "vowel", vowel: 100, resonance: 60 }],
    ["E shifted up 7", { filterType: "vowel", vowel: 25, resonance: 20, formantShift: 7 }],
    ["pad middle, half mix", { filterType: "vowelpad", vowel: 50, vowelY: 50, resonance: 30, vowelMix: 50 }],
    ["woman, 1952, head", { filterType: "vowel", vowel: 25, resonance: 20, voiceType: "woman" }],
    ["child, 1995 (four peaks), heed", { filterType: "vowel", vowel: 50, resonance: 30, voiceType: "child", vowelStudy: "1995" }],
    ["man, 1995, every vowel, between two", { filterType: "vowel", vowel: 41, resonance: 20, vowelStudy: "1995", vowelLine: "all" }],
    ["pad, woman, 1995", { filterType: "vowelpad", vowel: 70, vowelY: 80, resonance: 20, voiceType: "woman", vowelStudy: "1995" }],
    ["throat, child, 1995", { filterType: "throat", vowel: 0, resonance: 20, voiceType: "child", vowelStudy: "1995" }],
    ["throat A", { filterType: "throat", vowel: 0, resonance: 20 }],
    ["throat I, sharp, shifted down 5", { filterType: "throat", vowel: 50, resonance: 50, formantShift: -5 }],
    ["throat O, mix 60", { filterType: "throat", vowel: 75, resonance: 20, vowelMix: 60 }],
  ];
  const report: Record<string, unknown> = {};
  for (const [name, set] of cases) {
    const wet = await harmonics(page, { ...base, filterOn: true, ...set });
    const s = { ...INITIAL, filterOn: true, ...set } as SynthState;
    let worst = 0, checked = 0;
    for (let n = 1; n <= COUNT; n++) {
      const want = filterResponseDb(s, n * HZ, NOTE), got = wet.db[n]! - dry.db[n]!;
      if (want < -45 || dry.db[n]! < -95) continue; // too quiet to read against the analyser's floor
      worst = Math.max(worst, Math.abs(got - want)); checked++;
    }
    report[name] = { worstDb: +worst.toFixed(2), checked, levelAgainstDry: +(wet.rms - dry.rms).toFixed(1) };
    expect(checked, name).toBeGreaterThan(30);
    expect(worst, name).toBeLessThan(1.5);
  }
  // Growl adds harmonics: a sine has none of its own, so anything at three times the note is the clip's.
  const sine = { ...base, shape: "sine", filterOn: true, filterType: "throat", vowel: 0, resonance: 20 };
  const clean = await harmonics(page, { ...sine, growl: 0 }), dirty = await harmonics(page, { ...sine, growl: 70 });
  report.growl = { thirdClean: +(clean.db[3]! - clean.db[1]!).toFixed(1), thirdGrowl: +(dirty.db[3]! - dirty.db[1]!).toFixed(1), level: +(dirty.rms - clean.rms).toFixed(1) };
  expect(clean.db[3]! - clean.db[1]!).toBeLessThan(-60);
  expect(dirty.db[3]! - dirty.db[1]!).toBeGreaterThan(-30);
  const saw = { ...base, filterOn: true, filterType: "throat", vowel: 0, resonance: 20 };
  const s0 = await harmonics(page, { ...saw, growl: 0 });
  const levels: number[] = [];
  for (const g of [35, 70, 100]) levels.push(+((await harmonics(page, { ...saw, growl: g })).rms - s0.rms).toFixed(1));
  report.growlLevelOnSaw = levels;
  console.log(JSON.stringify(report));
  // the whole synth shows the vowel knobs and hides the cutoff
  await page.evaluate(() => { const e = (window as unknown as { __patchwalkEngine: E }).__patchwalkEngine; e.update({ ...e.state, filterOn: false }); });
  expect(errors).toEqual([]);
});
