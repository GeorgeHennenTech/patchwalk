// The last of the automation work in a real browser: a typed value, a switch that jumps, a joined ramp, one lane
// switched on again, the arm button, a tempo that moves, and a line that belongs to a clip.
import { expect, test, type Page } from "@playwright/test";
import { watchErrors } from "./helpers";

type Line = { target: string; loop?: number; points: { at: number; v: number; c?: number }[] };
type Saved = { bpm: number; masterAuto?: Line[]; tracks: { level: number; auto: Line[]; clips: { env?: Line[] }[] }[] };
const saved = (page: Page): Promise<Saved> => page.evaluate(() => JSON.parse(localStorage.getItem("patchwalk.song.v1")!) as Saved);
const open = async (page: Page) => { await page.setViewportSize({ width: 1500, height: 1100 }); await page.goto("/"); await page.getByRole("tab", { name: "Studio" }).click(); const daw = page.locator(".daw2"); await daw.locator(".arr-clip").first().click(); return daw; };

test("values are typed, switches jump, ramps join, and one lane is switched on again by itself", async ({ page }) => {
  const errors = watchErrors(page), daw = await open(page), lane = async () => (await saved(page)).tracks[0]!.auto;
  await daw.getByRole("tab", { name: "Device", exact: true }).click();
  await daw.getByLabel("Add an effect", { exact: true }).first().selectOption("autofilter");
  await daw.locator(".arr-row .trk-auto").first().click();
  const area = daw.locator(".auto-area").first(), target = daw.locator(".auto-target").first(), shape = daw.locator(".auto-shape").first(); await expect(area).toBeVisible();
  const box = (await area.boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.2, box.y + box.height / 2);
  await expect.poll(async () => (await lane())[0]?.points.length).toBe(1);
  await daw.locator(".auto-pt").first().click({ button: "right" });
  const typed = daw.locator(".auto-type"); await expect(typed).toBeFocused();
  await typed.fill("nonsense"); await typed.press("Enter"); await expect(typed).toHaveClass(/bad/);
  await typed.fill("25"); await typed.press("Enter"); await expect(typed).toHaveCount(0);
  await expect.poll(async () => (await lane())[0]!.points[0]!.v).toBeCloseTo(0.25, 3);
  // a ramp that starts where the line is
  await shape.selectOption("join:up");
  await expect.poll(async () => Math.max(...(await lane())[0]!.points.map((p) => p.v))).toBe(1);
  expect((await lane())[0]!.points[0]!.v).toBeCloseTo(0.25, 2);
  // the same line given to a switch: every point sits on "off" or "on" and holds
  await target.selectOption("d:d1:on");
  await expect.poll(async () => (await lane())[0]!.points.every((p) => p.c === 2 && (p.v === 0 || p.v === 1))).toBe(true);
  await expect(daw.locator(".chain.audio .dev header .knob-auto").first()).toHaveClass(/on/);
  // back to the level; moving the fader by hand switches this lane off, and its own button switches it on
  await target.selectOption("level");
  const fader = daw.locator(".arr-level").first(); await fader.focus(); await page.keyboard.press("ArrowLeft");
  const again = daw.getByRole("button", { name: /^Re-enable this lane/ }); await expect(again).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: "shots/lane3.png" });
  await again.click(); await expect(again).toHaveCount(0); await expect(daw.locator(".tb-back")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("the tempo follows its line while the song plays, and Record leaves knobs alone when the arm is off", async ({ page }) => {
  const errors = watchErrors(page), daw = await open(page);
  await daw.getByLabel("Automation for Master").click();
  await daw.getByLabel("What this lane on Master moves").selectOption("tempo");
  await daw.getByLabel("Draw a shape on this lane of Master").selectOption("Ramp up");
  await expect.poll(async () => (await saved(page)).masterAuto?.[0]?.points.length ?? 0).toBeGreaterThan(1);
  const tempo = daw.getByLabel("Tempo", { exact: true }), was = (await saved(page)).bpm; await expect(tempo).toHaveValue(String(was));
  const arm = daw.getByRole("button", { name: "Automation arm" }); await expect(arm).toHaveAttribute("aria-pressed", "true"); await arm.click(); await expect(arm).toHaveAttribute("aria-pressed", "false");
  await daw.getByLabel("Count-in").selectOption("0");
  await daw.getByRole("button", { name: "Record", exact: true }).click();
  await expect.poll(async () => Number(await tempo.inputValue()), { timeout: 15000 }).toBeLessThan(was - 10);   // the ramp starts at the slowest tempo
  const early = Number(await tempo.inputValue()); await expect.poll(async () => Number(await tempo.inputValue()), { timeout: 15000 }).toBeGreaterThan(early);
  const lanes = JSON.stringify((await saved(page)).tracks.map((t) => t.auto));
  await daw.locator(".arr-level").first().focus(); await page.keyboard.press("ArrowLeft"); await page.waitForTimeout(500);
  expect(JSON.stringify((await saved(page)).tracks.map((t) => t.auto))).toBe(lanes);
  if (process.env.SHOTS) await page.screenshot({ path: "shots/tempo.png" });
  await daw.getByRole("button", { name: "■ Stop" }).click();
  await expect(tempo).toHaveValue(String(was));
  expect((await saved(page)).bpm).toBe(was);
  expect(errors).toEqual([]);
});

test("a clip has a line of its own, with its own length, and takes it along when it is duplicated", async ({ page }) => {
  const errors = watchErrors(page), daw = await open(page), lines = daw.getByRole("region", { name: "Clip automation" });
  await daw.getByRole("tab", { name: "Clip", exact: true }).click();
  await daw.getByRole("button", { name: "Go to clip automation" }).click(); await expect(lines).toBeInViewport();
  await lines.getByLabel("Add a clip line").selectOption("pan");
  await lines.getByLabel("Length of clip line 1").selectOption("12");
  await lines.getByLabel("Draw a shape on clip line 1").selectOption("Sine");
  const envs = async () => (await saved(page)).tracks[0]!.clips.flatMap((c) => c.env ?? []);
  await expect.poll(async () => (await envs())[0]?.points.length ?? 0).toBeGreaterThan(3);
  expect((await envs())[0]).toMatchObject({ target: "pan", loop: 12 });
  await daw.getByRole("button", { name: "▶ Play" }).click();
  const pan = daw.locator(".arr-pan").first(), seen = new Set<string>();
  await expect(lines.locator(".auto-now")).toBeVisible({ timeout: 15000 });
  for (let i = 0; i < 12; i++) { seen.add(await pan.inputValue()); await page.waitForTimeout(90); }
  expect(seen.size).toBeGreaterThan(3);
  if (process.env.SHOTS) { await lines.scrollIntoViewIfNeeded(); await page.screenshot({ path: "shots/clipline.png" }); }
  await daw.getByRole("button", { name: "■ Stop" }).click();
  await daw.getByRole("button", { name: "Duplicate clip" }).click();
  await expect.poll(async () => (await envs()).length).toBe(2);
  await lines.getByLabel("Remove clip line 1").click();
  await expect.poll(async () => (await envs()).length).toBe(1);
  expect(errors).toEqual([]);
});
