// Editing time and the loop brace, as in Live: insert silence, delete time, halve and double the loop,
// and hearing a starting pattern from the browser before loading it.
import { expect, test } from "@playwright/test";
import { watchErrors } from "./helpers";

type Clip = { id: string; start: number; bars: number };
const song = (page: import("@playwright/test").Page) => page.evaluate(() => JSON.parse(localStorage.getItem("patchwalk.song.v1")!) as { bars: number; tracks: { kind: string; clips: Clip[] }[] });

test("insert silence and delete time move what follows; the loop halves and doubles; a pattern can be heard", async ({ page }) => {
  const errors = watchErrors(page);
  page.on("dialog", (d) => d.accept());
  await page.setViewportSize({ width: 1500, height: 1000 });
  await page.goto("/");
  await page.getByRole("tab", { name: "Studio" }).click();
  const daw = page.locator(".daw2");
  await daw.getByRole("tab", { name: "Songs", exact: true }).click();
  await page.getByText("Stitch Glitch (demo)").dblclick();
  await expect.poll(async () => (await song(page)).tracks.length).toBeGreaterThan(1);

  // loop the last clip on the first synth track
  const before = await song(page), synth = before.tracks.findIndex((t) => t.kind === "synth"), last = before.tracks[synth]!.clips.slice().sort((a, b) => b.start - a.start)[0]!;
  const clips = daw.locator(".arr-row.k-synth").first().locator(".arr-clip");
  const n = await clips.count();
  for (let i = 0; i < n; i++) { await clips.nth(i).click(); await page.keyboard.press("Control+l"); const v = Number(await daw.locator(".tb-loopnums input").first().inputValue()) - 1; if (v === last.start) break; }
  await expect(daw.locator(".tb-loopnums input").nth(1)).toHaveValue(String(last.bars));

  // halve, then double back
  await page.keyboard.press("Control+ArrowDown");
  await expect(daw.locator(".tb-loopnums input").nth(1)).toHaveValue(String(last.bars / 2));
  await page.keyboard.press("Control+ArrowUp");
  await expect(daw.locator(".tb-loopnums input").nth(1)).toHaveValue(String(last.bars));

  // insert silence: the clip moves one loop length later; delete time brings it back
  const startOf = async () => (await song(page)).tracks[synth]!.clips.find((c) => c.id === last.id)!.start;
  await page.keyboard.press("Control+i");
  await expect.poll(startOf).toBe(last.start + last.bars);
  await page.keyboard.press("Control+Shift+Backspace");
  await expect.poll(startOf).toBe(last.start);

  // a starting pattern is heard from the browser without loading it
  const was = JSON.stringify(await song(page));
  await daw.getByRole("tab", { name: "Clips", exact: true }).click();
  await daw.getByRole("button", { name: /^Hear / }).first().click();
  await page.waitForTimeout(1500);
  expect(JSON.stringify(await song(page))).toBe(was);

  expect(errors).toEqual([]);
});
