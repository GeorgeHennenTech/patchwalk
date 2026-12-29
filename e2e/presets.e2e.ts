import { expect, test } from "@playwright/test";
import { openLesson, watchErrors } from "./helpers";

type E = { ctx: AudioContext; analyser: AnalyserNode; state: Record<string, unknown>; noteOn(n: number, v: number): void; noteOff(n: number): void; voices: unknown[] };

test("an acid preset loads from the Presets bar, plays one note at a time, snaps shut and answers to how hard it is played", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/");
  await openLesson(page, "Wavetables");
  await page.locator(".preset-bar > summary").click();
  await page.evaluate(() => document.querySelectorAll<HTMLDetailsElement>(".preset-folder").forEach((d) => { d.open = true; }));
  await page.locator(".preset-bar li", { hasText: "Acid: classic saw" }).getByRole("button", { name: "Load" }).click();
  const got = await page.evaluate(async () => {
    const e = (window as unknown as { __patchwalkEngine: E }).__patchwalkEngine, a = e.analyser; a.smoothingTimeConstant = 0; a.fftSize = 4096;
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms)), td = new Float32Array(a.fftSize), fd = new Float32Array(a.frequencyBinCount);
    const rms = () => { a.getFloatTimeDomainData(td); let s = 0; for (const x of td) s += x * x; return 10 * Math.log10(s / td.length + 1e-12); };
    /** Level of everything from 1.5 kHz up, in dB: how open the filter is. */
    const top = () => { a.getFloatFrequencyData(fd); const hz = e.ctx.sampleRate / a.fftSize; let s = 0; for (let i = Math.round(1500 / hz); i < fd.length; i++) s += 10 ** (fd[i]! / 10); return 10 * Math.log10(s + 1e-12); };
    const hit = async (v: number) => { e.noteOn(45, v); await wait(60); const early = top(); await wait(90); const level = rms(); await wait(650); const late = top(); e.noteOff(45); await wait(400); return { early, late, level }; };
    // Real time: on a busy machine a reading can come too late to see the filter open, so the clearest of up to three pairs is used.
    let soft = await hit(40), hard = await hit(127);
    for (let i = 0; i < 2 && hard.early - hard.late <= 8; i++) { const s = await hit(40), h = await hit(127); if (h.early - h.late > hard.early - hard.late) { soft = s; hard = h; } }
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

test("every preset makes sound without errors, and one from each folder does what it says", async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watchErrors(page);
  await page.goto("/");
  await openLesson(page, "Wavetables");
  await page.locator(".preset-bar > summary").click();
  await page.evaluate(() => document.querySelectorAll<HTMLDetailsElement>(".preset-folder").forEach((d) => { d.open = true; }));
  const load = (name: string) => page.locator(".preset-bar li", { hasText: name }).getByRole("button", { name: "Load" }).click();
  const names = await page.locator(".preset-bar li strong").allTextContents();
  expect(names.length).toBeGreaterThanOrEqual(44);

  // every one: a note is heard, and nothing passes full level
  const quiet: string[] = [];
  for (const name of names) {
    await load(name);
    const r = await page.evaluate(async () => {
      const e = (window as unknown as { __patchwalkEngine: E }).__patchwalkEngine, a = e.analyser; a.fftSize = 4096;
      const td = new Float32Array(a.fftSize), wait = (ms: number) => new Promise((x) => setTimeout(x, ms));
      e.noteOn(55, 110); let loud = -200, peak = 0;
      for (let i = 0; i < 9; i++) { await wait(100); a.getFloatTimeDomainData(td); let s = 0; for (const x of td) { s += x * x; peak = Math.max(peak, Math.abs(x)); } loud = Math.max(loud, 10 * Math.log10(s / td.length + 1e-20)); }
      e.noteOff(55); await wait(250);
      return { loud, peak };
    });
    if (r.loud < -60 || r.peak > 1) quiet.push(`${name}: ${r.loud.toFixed(1)} dB, peak ${r.peak.toFixed(2)}`);
  }
  expect(quiet).toEqual([]);

  /** Tools for the closer looks. */
  const look = (name: string, code: string) => load(name).then(() => page.evaluate(`(async () => {
    const e = window.__patchwalkEngine, a = e.analyser; a.smoothingTimeConstant = 0;
    const wait = (ms) => new Promise((x) => setTimeout(x, ms));
    const crossings = () => { a.fftSize = 2048; const td = new Float32Array(2048); a.getFloatTimeDomainData(td); let n = 0; for (let i = 1; i < td.length; i++) if (td[i - 1] < 0 && td[i] >= 0) n++; return n * e.ctx.sampleRate / 2048; };
    const band = (from, to) => { a.fftSize = 4096; const fd = new Float32Array(a.frequencyBinCount); a.getFloatFrequencyData(fd); const hz = e.ctx.sampleRate / a.fftSize; let s = 0; for (let i = Math.round(from / hz); i < Math.min(fd.length, Math.round(to / hz)); i++) s += 10 ** (fd[i] / 10); return 10 * Math.log10(s + 1e-20); };
    const swing = async (from, to, ms) => { let lo = 0, hi = -300; const end = performance.now() + ms; while (performance.now() < end) { const v = band(from, to); lo = Math.min(lo, v); hi = Math.max(hi, v); await wait(25); } return hi - lo; };
    ${code}
  })()`)) as Promise<Record<string, number>>;

  // Sub: the middle C key sounds two octaves down, near 65 Hz.
  const sub = await look("Sub: clean sine", `e.noteOn(60, 100); await wait(500); const hz = crossings(); e.noteOff(60); await wait(200); return { hz };`);
  // Reese: the pair beats, so the level above the sub swells and falls.
  const reese = await look("Reese: wide", `e.noteOn(60, 100); await wait(300); const move = await swing(200, 3000, 2500); e.noteOff(60); await wait(200); return { move };`);
  // Wobble: the filter opens and closes.
  const wob = await look("Wobble: eighths", `e.noteOn(60, 100); await wait(200); const move = await swing(400, 6000, 1500); e.noteOff(60); await wait(200); return { move };`);
  // Talking: the sound above the sub keeps changing.
  const talk = await look("Talk: two mouths", `e.noteOn(60, 100); await wait(200); const move = await swing(1500, 4000, 1500); e.noteOff(60); await wait(200); return { move };`);
  // Yoi: the vowel sweep moves the sound above the sub a long way, on the beat and once per note.
  const yoi = await look("Yoi: eighths", `e.noteOn(60, 100); await wait(200); const move = await swing(600, 3500, 1500); e.noteOff(60); await wait(200); return { move };`);
  const yoi1 = await look("Yoi: one per note", `e.noteOn(60, 110); await wait(40); const a1 = band(1500, 3500); await wait(700); const a2 = band(1500, 3500); e.noteOff(60); await wait(200); return { move: Math.abs(a1 - a2) };`);
  // 808-style: it starts high and lands on its note.
  // The drop is over in a moment, so on a busy machine a reading can come too late to see it: the clearest of up to three is used.
  const boomOnce = () => look("808-style: long boom", `e.noteOn(72, 110); await wait(25); const early = crossings(); await wait(400); const late = crossings(); e.noteOff(72); await wait(300); return { early, late };`);
  let boom = await boomOnce(); for (let i = 0; i < 2 && !(boom.early! > boom.late! * 1.15); i++) boom = await boomOnce();
  // Water drops: a short ring that dies away.
  const drop = await look("Atmosphere: water drops", `const rms = () => { a.fftSize = 2048; const td = new Float32Array(2048); a.getFloatTimeDomainData(td); let x = 0; for (const v of td) x += v * v; return 10 * Math.log10(x / td.length + 1e-20); }; e.noteOn(60, 110); let start = -200; for (let i = 0; i < 8; i++) { await wait(20); start = Math.max(start, rms()); } e.noteOff(60); await wait(3500); const end = rms(); return { start, end };`);
  console.log(JSON.stringify({ sub, reese, wob, talk, yoi, yoi1, boom, drop }));
  expect(yoi.move).toBeGreaterThan(6); expect(yoi1.move).toBeGreaterThan(3);
  expect(sub.hz).toBeGreaterThan(45); expect(sub.hz).toBeLessThan(90);
  expect(reese.move).toBeGreaterThan(3);
  expect(wob.move).toBeGreaterThan(8);
  expect(talk.move).toBeGreaterThan(4);
  expect(boom.early!).toBeGreaterThan(boom.late! * 1.15);
  expect(boom.late!).toBeGreaterThan(100); expect(boom.late!).toBeLessThan(170);
  expect(drop.start! - drop.end!).toBeGreaterThan(10);
  expect(errors).toEqual([]);
});
