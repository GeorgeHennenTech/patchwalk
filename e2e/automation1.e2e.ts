// Automation upgrades in a real browser: drawing a line in Draw mode, Simplify, shapes over the loop, and
// recording a fader over an old line.
import { expect, test } from "@playwright/test";
import { watchErrors } from "./helpers";

type Lane = { target: string; points: { at: number; v: number }[] };
const lanes = (page: import("@playwright/test").Page) => page.evaluate(() => (JSON.parse(localStorage.getItem("patchwalk.song.v1")!) as { tracks: { auto: Lane[] }[] }).tracks[0]!.auto);

test("a line is drawn, simplified, shaped to the loop, and recorded over", async ({ page }) => {
  const errors = watchErrors(page);
  await page.setViewportSize({ width: 1500, height: 1000 });
  await page.goto("/");
  await page.getByRole("tab", { name: "Studio" }).click();
  const daw = page.locator(".daw2");
  await daw.locator(".arr-clip").first().click();
  await daw.locator(".arr-row .trk-auto").first().click();
  const area = daw.locator(".auto-area").first(), draw = daw.getByRole("button", { name: "✎ Draw" });
  await expect(area).toBeVisible();

  // draw freely: many places on the way, few points at the end
  await draw.click();
  await expect(area).toHaveClass(/pencil/);
  const box = (await area.boundingBox())!;
  await page.keyboard.down("Alt");
  await page.mouse.move(box.x + box.width * 0.1, box.y + box.height - 6); await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.8, box.y + 6, { steps: 25 }); await page.mouse.up();
  await page.keyboard.up("Alt");
  await expect.poll(async () => (await lanes(page))[0]?.points.length ?? 0).toBeGreaterThan(1);
  const ends = async () => { const p = (await lanes(page))[0]!.points; return p[p.length - 1]!.v - p[0]!.v; };
  await expect.poll(ends).toBeGreaterThan(0.5);
  const drawn = (await lanes(page))[0]!.points;
  expect(drawn.length).toBeLessThan(15);
  await draw.click();

  // a shape goes over the loop, and Clear empties the lane
  const shape = daw.locator(".auto-shape").first();
  await shape.selectOption("clear");
  await expect.poll(async () => (await lanes(page))[0]!.points.length).toBe(0);
  await daw.locator(".arr-clip").first().click(); await page.keyboard.press("Control+l");
  await expect(shape.locator("optgroup").first()).toHaveAttribute("label", /the loop/);
  await shape.selectOption("Sine");
  await expect.poll(async () => (await lanes(page))[0]!.points.length).toBeGreaterThan(4);
  const before = (await lanes(page))[0]!.points.length;
  await shape.selectOption("simplify");
  await expect.poll(async () => (await lanes(page))[0]!.points.length).toBeLessThanOrEqual(before);
  const old = JSON.stringify((await lanes(page))[0]!.points);

  // hold the fader while the song records: the lane changes, and the line is in force again afterwards
  await daw.getByRole("button", { name: "Record", exact: true }).click();
  const level = daw.locator(".arr-level").first(), l = (await level.boundingBox())!;
  await page.waitForTimeout(3500);   // a bar of clicks comes first
  await page.mouse.move(l.x + l.width * 0.5, l.y + l.height / 2); await page.mouse.down();
  for (const f of [0.3, 0.6, 0.2, 0.7]) { await page.mouse.move(l.x + l.width * f, l.y + l.height / 2, { steps: 4 }); await page.waitForTimeout(250); }
  await page.mouse.up();
  await expect.poll(async () => JSON.stringify((await lanes(page))[0]!.points)).not.toBe(old);
  await expect(daw.getByRole("button", { name: /Re-enable automation/ })).toHaveCount(0);
  expect(errors).toEqual([]);
});
