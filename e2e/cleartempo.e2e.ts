import { expect, test } from "@playwright/test";
import { watchErrors } from "./helpers";

type Saved = { bpm: number; tracks: { id: string; name: string; clips: unknown[]; devices: unknown[] }[] };

test("a pattern sets the tempo only when asked, and Clear needs the word confirm", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/");
  await page.getByRole("tab", { name: "Studio" }).click();
  const daw = page.locator(".daw2");
  const song = () => page.evaluate(() => JSON.parse(localStorage.getItem("patchwalk.song.v1")!) as Saved);
  await daw.locator(".arr-row.k-drums .arr-clip").first().click();
  await daw.getByRole("tab", { name: "Clips", exact: true }).click();
  const start = (await song()).bpm;

  // the example song has other music in it: a pattern leaves the tempo alone
  const jungle = daw.locator(".br-items li", { hasText: "Jungle:" }).first();
  await jungle.dblclick();
  await page.waitForTimeout(400);
  expect((await song()).bpm).toBe(start);

  // with the box ticked the song takes the pattern's tempo
  await daw.getByLabel(/Set the song's tempo to the pattern's/).check();
  await jungle.dblclick();
  await page.waitForTimeout(400);
  const fast = (await song()).bpm;
  expect(fast).not.toBe(start);
  expect(fast).toBeGreaterThan(150);

  // Clear: the button stays off until the word is typed
  const filled = await song();
  await daw.getByRole("button", { name: "Clear…" }).click();
  const box = daw.getByRole("dialog", { name: "Clear" });
  const go = box.getByRole("button", { name: "Clear", exact: true });
  await expect(go).toBeDisabled();
  await box.getByLabel("Type confirm").fill("confir");
  await expect(go).toBeDisabled();
  await box.getByRole("button", { name: "Cancel" }).click();
  await expect(box).toHaveCount(0);
  expect((await song()).tracks.map((t) => t.clips.length)).toEqual(filled.tracks.map((t) => t.clips.length));

  // only the selected track
  await daw.locator(".arr-row.k-drums .arr-clip").first().click();
  await daw.getByRole("button", { name: "Clear…" }).click();
  await box.getByLabel(/Only the selected track/).check();
  await box.getByLabel("Type confirm").fill("Confirm");
  await go.click();
  await page.waitForTimeout(400);
  let now = await song();
  expect(now.tracks[0]!.clips.length).toBe(0);
  expect(now.tracks.length).toBe(filled.tracks.length);
  expect(now.tracks.slice(1).map((t) => t.clips.length)).toEqual(filled.tracks.slice(1).map((t) => t.clips.length));

  // undo brings it back
  await page.waitForTimeout(700);
  await page.keyboard.press("Control+z");
  await page.waitForTimeout(400);
  expect((await song()).tracks[0]!.clips.length).toBe(filled.tracks[0]!.clips.length);

  // the whole song
  await daw.getByRole("button", { name: "Clear…" }).click();
  await box.getByLabel("Type confirm").fill("confirm");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(400);
  now = await song();
  expect(now.tracks.reduce((n, t) => n + t.clips.length, 0)).toBe(0);
  expect(errors).toEqual([]);
});
