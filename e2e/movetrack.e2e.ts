import { expect, test } from "@playwright/test";
import { watchErrors } from "./helpers";

test("a track can be moved up the list by dragging its grip or with the arrow keys", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/");
  await page.getByRole("tab", { name: "Studio" }).click();
  const daw = page.locator(".daw2");
  await daw.getByRole("button", { name: "+ Drum track" }).click();
  const names = () => daw.locator(".arr-row:has(.trk-grip) input.arr-name").evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
  const before = await names(), n = before.length;
  await daw.locator(".arr-row:has(.trk-grip) input.arr-name").nth(n - 1).fill("Mine");
  // Dragging: the last track's grip dropped on the first track's header.
  await page.evaluate(() => {
    const rows = [...document.querySelectorAll(".daw2 .arr-row")].filter((r) => r.querySelector(".trk-grip")), grip = rows.at(-1)!.querySelector(".trk-grip")!, side = rows[0]!.querySelector(".arr-side")!;
    const data = new DataTransfer(), fire = (el: Element, type: string) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data }));
    fire(grip, "dragstart"); fire(side, "dragover"); fire(side, "drop"); fire(grip, "dragend");
  });
  expect(await names()).toEqual(["Mine", ...before.slice(0, -1)]);
  // The keys: down one, then back up.
  await daw.locator(".arr-row .trk-grip").first().focus();
  await page.keyboard.press("ArrowDown");
  expect((await names())[1]).toBe("Mine");
  await daw.locator(".arr-row .trk-grip").nth(1).focus();
  await page.keyboard.press("ArrowUp");
  expect((await names())[0]).toBe("Mine");
  await page.waitForTimeout(700);
  await daw.locator(".arr-row .trk-grip").first().focus();
  await page.keyboard.press("ArrowDown");
  // Undo takes the last move back.
  await page.keyboard.press("Control+z");
  expect((await names())[0]).toBe("Mine");
  expect(errors).toEqual([]);
});
