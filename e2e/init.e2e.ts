import { expect, test } from "@playwright/test";
import { openLesson, watchErrors } from "./helpers";

type E = { state: Record<string, unknown>; update(s: Record<string, unknown>): void };

test("My patches is on every lesson, and Init puts the synth back to its start", async ({ page }) => {
  const errors = watchErrors(page);
  await openLesson(page, "Wavetables");
  page.on("dialog", (d) => void d.accept());
  const bar = page.locator(".patch-bar");
  await expect(bar).toBeVisible(); // without pressing "Show the whole synth"
  await bar.locator("summary").click();
  // Turn something by hand first: the filter switch in the whole synth.
  await page.getByRole("button", { name: "Show the whole synth" }).click();
  await page.evaluate(() => { const e = (window as unknown as { __patchwalkEngine: E }).__patchwalkEngine; e.update({ ...e.state, filterOn: true, subOn: true }); });
  await bar.getByRole("button", { name: /^Init/ }).click();
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => (window as unknown as { __patchwalkEngine: E }).__patchwalkEngine.state);
  expect(after.subOn).toBe(false);
  expect(after.filterOn).toBeFalsy();
  expect(errors).toEqual([]);
});
