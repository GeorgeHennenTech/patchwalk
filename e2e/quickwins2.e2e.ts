// Studio quick wins, round 2, in a real browser: naming and colouring a clip, the grid keys, the Follow
// switch, cut and paste time, and Capture from the computer keyboard.
import { expect, test } from "@playwright/test";
import { watchErrors } from "./helpers";

type Clip = { id: string; start: number; bars: number; name?: string; color?: number; notes?: unknown[] };
const song = (page: import("@playwright/test").Page) => page.evaluate(() => JSON.parse(localStorage.getItem("patchwalk.song.v1")!) as { bars: number; tracks: { kind: string; clips: Clip[] }[] });

test("clips take names and colours, the grid has keys, and time is cut and pasted", async ({ page }) => {
  const errors = watchErrors(page);
  page.on("dialog", (d) => (d.type() === "prompt" ? d.accept("Opening") : d.accept()));
  await page.setViewportSize({ width: 1500, height: 1000 });
  await page.goto("/");
  await page.getByRole("tab", { name: "Studio" }).click();
  const daw = page.locator(".daw2");
  await daw.getByRole("tab", { name: "Songs", exact: true }).click();
  await page.getByText("Stitch Glitch (demo)").dblclick();
  await expect.poll(async () => (await song(page)).tracks.length).toBeGreaterThan(1);
  const at = (await song(page)).tracks.findIndex((t) => t.kind === "synth"), first = daw.locator(".arr-row.k-synth").first().locator(".arr-clip").first();

  await first.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Rename clip" }).click();
  await expect(first.locator(".arr-clip-name")).toHaveText("Opening");
  await first.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Colour 4", exact: true }).click();
  await expect.poll(async () => (await song(page)).tracks[at]!.clips.find((c) => c.name === "Opening")?.color).toBe(3);

  const grid = daw.getByLabel("Grid", { exact: true });
  await first.click();
  await grid.selectOption({ label: "1/16" });
  await grid.evaluate((el) => (el as HTMLElement).blur());
  await page.keyboard.press("Alt+Digit1"); await expect(grid.locator("option:checked")).toHaveText("1/32");
  await page.keyboard.press("Alt+Digit2"); await expect(grid.locator("option:checked")).toHaveText("1/16");
  await page.keyboard.press("Alt+Digit3"); await expect(grid.locator("option:checked")).toHaveText("1/16 triplet");
  await page.keyboard.press("Alt+Digit4"); await expect(grid.locator("option:checked")).toHaveText("Off (no snap)");
  await page.keyboard.press("Alt+Digit4"); await expect(grid.locator("option:checked")).toHaveText("1/16 triplet");

  const follow = daw.getByRole("button", { name: "Follow", exact: true });
  await expect(follow).toHaveAttribute("aria-pressed", "true"); await follow.click(); await expect(follow).toHaveAttribute("aria-pressed", "false");

  // cut the named clip's stretch out, and put it back
  const places = async () => (await song(page)).tracks[at]!.clips.map((c) => c.start).sort((a, b) => a - b), before = await places();
  await first.click(); await page.keyboard.press("Control+l"); await page.keyboard.press("Control+Shift+X");
  await expect.poll(async () => (await song(page)).tracks[at]!.clips.some((c) => c.name === "Opening")).toBe(false);
  await page.keyboard.press("Control+Shift+V");
  await expect.poll(places).toEqual(before);
  expect(errors).toEqual([]);
});
