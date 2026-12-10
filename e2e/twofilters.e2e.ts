import { expect, test } from "@playwright/test";
import { openLesson, watchErrors } from "./helpers";

test("each filter panel draws its own filter, and filter 2's picture follows its type", async ({ page }) => {
  const errors = watchErrors(page);
  await openLesson(page, "Wavetables");
  await page.getByRole("button", { name: "Show the whole synth" }).click();
  const one = page.locator('canvas[data-which="1"]'), two = page.locator('canvas[data-which="2"]');
  await expect(one).toBeVisible();
  await expect(two).toBeVisible();
  // switch both on from their panels
  for (const name of ["Filter", "Filter 2"]) await page.getByRole("switch", { name, exact: true }).or(page.getByRole("checkbox", { name, exact: true })).first().click();
  await page.waitForTimeout(300);
  const pic = (c: typeof one) => c.evaluate((el) => (el as HTMLCanvasElement).toDataURL());
  const a = await pic(one), b = await pic(two);
  expect(a).not.toBe(b);
  await page.getByRole("radiogroup", { name: "Filter 2 type" }).getByRole("radio", { name: "Notch" }).click({ force: true }); // filter 2 is the later panel
  await page.waitForTimeout(300);
  expect(await pic(two)).not.toBe(b);
  expect(errors).toEqual([]);
});
