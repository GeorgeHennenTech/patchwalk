import { expect, test, type Page } from "@playwright/test";
import { openLesson, watchErrors } from "./helpers";

const held = (page: Page) => page.evaluate(() => (window as unknown as { __patchwalkEngine: { held: number[] } }).__patchwalkEngine.held);

test("no way of leaving a note stuck that the bug hunt found still works", async ({ page }) => {
  const errors = watchErrors(page);
  await openLesson(page, "Wavetables");
  await page.getByRole("button", { name: "Show the whole synth" }).click();
  // a letter key down, the window loses focus: the note is let go
  await page.keyboard.down("a"); await page.waitForTimeout(150);
  expect(await held(page)).toEqual([60]);
  await page.evaluate(() => window.dispatchEvent(new Event("blur"))); await page.waitForTimeout(150);
  expect(await held(page)).toEqual([]);
  await page.keyboard.up("a");
  // two notes an octave apart, then X: both move up, none is lost
  await page.keyboard.down("a"); await page.keyboard.down("k"); await page.waitForTimeout(150);
  expect((await held(page)).sort()).toEqual([60, 72]);
  await page.keyboard.press("x"); await page.waitForTimeout(150);
  expect((await held(page)).sort()).toEqual([72, 84]);
  await page.keyboard.up("a"); await page.keyboard.up("k"); await page.waitForTimeout(150);
  expect(await held(page)).toEqual([]);
  await page.keyboard.press("z");
  // a key held with the mouse while X moves it: letting go of the mouse lets go of the moved note
  const key = page.locator(".keys button.key.white").nth(3);
  await key.scrollIntoViewIfNeeded();
  await key.dispatchEvent("pointerdown", { clientX: 5, clientY: 5 }); await page.waitForTimeout(150);
  const first = await held(page);
  expect(first.length).toBe(1);
  await page.keyboard.press("x"); await page.waitForTimeout(100);
  expect(await held(page)).toEqual([first[0]! + 12]);
  await page.evaluate(() => window.dispatchEvent(new PointerEvent("pointerup"))); await page.waitForTimeout(150);
  expect(await held(page)).toEqual([]);
  await page.keyboard.press("z");
  // the arpeggiator switched on while a key is down: letting the key go ends the note
  await page.getByRole("tab", { name: /Voice/ }).first().click();
  await page.keyboard.down("a"); await page.waitForTimeout(150);
  expect(await held(page)).toEqual([60]);
  await page.evaluate(() => { const b = [...document.querySelectorAll("[role=radiogroup]")].find((g) => /arpeggiator/i.test(g.getAttribute("aria-label") ?? "")); (b?.querySelector("input[value=on], [role=radio]:last-child") as HTMLElement | null)?.click(); });
  expect(await page.evaluate(() => (window as unknown as { __patchwalkEngine: { state: { arpOn: string } } }).__patchwalkEngine.state.arpOn)).toBe("on");
  await page.keyboard.up("a"); await page.waitForTimeout(300);
  expect(await held(page)).toEqual([]);
  expect(errors).toEqual([]);
});
