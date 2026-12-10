import { expect, test } from "@playwright/test";
import { watchErrors } from "./helpers";

type Saved = { tracks: { id: string; kind: string; name: string; clips: { start: number; bars: number; hits?: Record<string, number[]> }[] }[] };

test("several clips are copied and pasted onto another track, by keys and by right-click; a track is duplicated", async ({ page }) => {
  const errors = watchErrors(page);
  page.on("dialog", (d) => { void d.accept(); });
  await page.goto("/");
  await page.getByRole("tab", { name: "Studio" }).click();
  const daw = page.locator(".daw2");
  const song = () => page.evaluate(() => JSON.parse(localStorage.getItem("patchwalk.song.v1")!) as Saved);
  const drums = async () => (await song()).tracks.filter((t) => t.kind === "drums");
  const hits = (c: Saved["tracks"][number]["clips"][number]) => Object.values(c.hits ?? {}).flat().filter(Boolean).length;
  const shape = (cs: Saved["tracks"][number]["clips"]) => { const s = [...cs].sort((a, b) => a.start - b.start), at = s[0]?.start ?? 0; return s.map((c) => [c.start - at, c.bars, hits(c)]); };
  const first = (await drums())[0]!, n = first.clips.length;
  expect(n).toBeGreaterThan(1);

  // Select every clip on the first drum track: click one, Shift-click the rest.
  const clips = daw.locator(".arr-row.k-drums").first().locator(".arr-clip");
  await clips.nth(0).click();
  for (let i = 1; i < n; i++) await clips.nth(i).click({ modifiers: ["Shift"] });
  await page.keyboard.press("Control+c");
  await expect(daw.locator(".daw-status")).toContainText(`Copied ${n} clips`);

  // A new drum track below; click its first bar, paste with the keys.
  await daw.getByRole("button", { name: "+ Drum track" }).click();
  const lane = daw.locator(".arr-row.k-drums .arr-bars").last();
  const box = (await lane.boundingBox())!;
  await page.mouse.click(box.x + 3, box.y + box.height / 2);
  await page.keyboard.press("Control+v");
  await expect.poll(async () => (await drums()).at(-1)!.clips.length).toBe(n);
  expect(shape((await drums()).at(-1)!.clips)).toEqual(shape(first.clips));

  // Undo, then the same by right-click: Copy on the selection, Paste here on the empty track.
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await drums()).at(-1)!.clips.length).toBe(0);
  await clips.nth(0).click();
  for (let i = 1; i < n; i++) await clips.nth(i).click({ modifiers: ["Shift"] });
  await clips.nth(1).click({ button: "right" });
  await daw.getByRole("menuitem", { name: new RegExp(`Copy ${n} clips`) }).click();
  await page.mouse.click(box.x + 3, box.y + box.height / 2, { button: "right" });
  await daw.getByRole("menuitem", { name: /Paste here/ }).click();
  await expect.poll(async () => (await drums()).at(-1)!.clips.length).toBe(n);
  expect(shape((await drums()).at(-1)!.clips)).toEqual(shape(first.clips));

  // Right-click a track's controls: Duplicate track puts a copy straight under it.
  const before = await song();
  await daw.locator(".arr-row.k-drums .arr-side").first().click({ button: "right", position: { x: 4, y: 4 } });
  await daw.getByRole("menuitem", { name: /Duplicate track/ }).click();
  await expect.poll(async () => (await song()).tracks.length).toBe(before.tracks.length + 1);
  const after = await song(), i = after.tracks.findIndex((t) => t.id === first.id);
  expect(after.tracks[i + 1]!.name).toBe(first.name);
  expect(shape(after.tracks[i + 1]!.clips)).toEqual(shape(first.clips));
  expect(errors).toEqual([]);
});
