import { expect, test } from "@playwright/test";
import { watchErrors } from "./helpers";

type T = { playing: boolean; trackLevel(id: string): number };
// Needs the kits' sound files in src/assets/kits; without them there is nothing to check.
test("a style's starting pattern brings that style's kit, and a second style changes it", async ({ page }) => {
  const errors = watchErrors(page);
  page.on("dialog", (d) => d.accept());
  await page.goto("/");
  await page.getByRole("tab", { name: "Studio" }).click();
  const daw = page.locator(".daw2");
  await daw.locator(".arr-row.k-drums .arr-clip").first().click();
  await daw.getByRole("tab", { name: "Clips", exact: true }).click();
  test.skip((await daw.getByText("Use each style's own kit").count()) === 0, "no kits on this copy of the site");
  const pads = () => page.evaluate(() => JSON.parse(localStorage.getItem("patchwalk.song.v1")!).tracks[0].pads as { voice: string; sample?: string }[]);
  const kick = async () => (await pads()).find((p) => p.voice === "kick")?.sample;
  await daw.getByText("Jungle: rolling", { exact: true }).dblclick();
  await expect.poll(kick, { timeout: 15000 }).toBeTruthy();
  const jungle = await kick();
  expect((await pads()).filter((p) => p.sample).length).toBeGreaterThanOrEqual(3);
  await daw.getByText("Funk: on the one", { exact: true }).dblclick();
  await expect.poll(kick, { timeout: 15000 }).not.toBe(jungle);
  // it sounds
  const id = await page.evaluate(() => JSON.parse(localStorage.getItem("patchwalk.song.v1")!).tracks[0].id as string);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("Escape"); await page.keyboard.press("Space");
  const level = await page.evaluate(async (track) => { const t = (window as unknown as { __patchwalkTransport: T }).__patchwalkTransport; let top = -200; for (let i = 0; i < 12; i++) { await new Promise((r) => setTimeout(r, 100)); top = Math.max(top, t.trackLevel(track)); } return top; }, id);
  expect(level).toBeGreaterThan(-40);
  await page.keyboard.press("Space");
  // switched off, a pattern leaves the rack alone
  await daw.getByText("Use each style's own kit").click();
  const funk = await kick();
  await daw.getByText("Dubstep: classic", { exact: true }).dblclick();
  await page.waitForTimeout(1500);
  expect(await kick()).toBe(funk);
  expect(errors).toEqual([]);
});
