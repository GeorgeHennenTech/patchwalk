import { expect, test } from "@playwright/test";
import { openLesson, watchErrors } from "./helpers";

test("an LFO's speed is the Hz knob or a list of note lengths, never both", async ({ page }) => {
  const errors = watchErrors(page);
  await openLesson(page, "Wavetables");
  await page.getByRole("button", { name: "Show the whole synth" }).click();
  const rate = page.getByRole("slider", { name: /LFO 1 rate/i }), every = page.getByRole("combobox", { name: /LFO 1 repeats every/i });
  await expect(rate).toBeVisible();
  await expect(every).toHaveCount(0);
  await page.getByRole("radiogroup", { name: /LFO 1 speed in/i }).getByRole("radio", { name: "Beats" }).click({ force: true });
  await expect(rate).toHaveCount(0);
  await expect(every).toBeVisible();
  expect(await every.locator("option").count()).toBe(19);
  await every.selectOption("3/4"); // a dotted eighth note
  const got = await page.evaluate(() => { const e = (window as unknown as { __patchwalkEngine: { state: { lfo1Div: string; lfo1Sync: string } } }).__patchwalkEngine.state; return [e.lfo1Sync, e.lfo1Div]; });
  expect(got).toEqual(["beat", "3/4"]);
  expect(errors).toEqual([]);
});
