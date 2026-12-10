import { expect, test } from "@playwright/test";
import { watchErrors } from "./helpers";

type Saved = { bars: number; tracks: { id: string; kind: string; clips: { start: number; bars: number; hits?: Record<string, number[]> }[] }[] };

test("clips are saved under a name and dragged from the browser onto a track", async ({ page }) => {
  const errors = watchErrors(page);
  const answers: string[] = ["My part"];
  page.on("dialog", (d) => { void (d.type() === "prompt" ? d.accept(answers.shift() ?? "") : d.accept()); });
  await page.goto("/");
  await page.getByRole("tab", { name: "Studio" }).click();
  const daw = page.locator(".daw2");
  const song = () => page.evaluate(() => JSON.parse(localStorage.getItem("patchwalk.song.v1")!) as Saved);
  const first = (await song()).tracks.find((t) => t.kind === "drums")!, wrote = first.clips.length;
  const hitsOf = (c: Saved["tracks"][number]["clips"][number]) => Object.values(c.hits ?? {}).flat().filter(Boolean).length;
  expect(wrote).toBeGreaterThan(0);

  // Save every clip on the drum track together.
  await daw.locator(".arr-row.k-drums .arr-clip").first().click();
  await daw.getByRole("button", { name: wrote > 1 ? /Save all \d+ clips on this track/ : "Save to Your clips…" }).click();
  const row = daw.locator(".br-items li", { hasText: "My part" });
  await expect(row).toHaveCount(1);

  // A new drum track; drag the saved part onto its lane.
  await daw.getByRole("button", { name: "+ Drum track" }).click();
  await page.evaluate(() => {
    const from = [...document.querySelectorAll(".daw2 .br-items li button")].find((b) => b.textContent === "My part")!, lanes = document.querySelectorAll(".daw2 .arr-row.k-drums .arr-bars"), lane = lanes[lanes.length - 1]!;
    const r = lane.getBoundingClientRect(), data = new DataTransfer(), fire = (el: Element, type: string) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data, clientX: r.left + 2, clientY: r.top + 4 }));
    fire(from, "dragstart"); fire(lane, "dragover"); fire(lane, "drop"); fire(from, "dragend");
  });
  await expect.poll(async () => (await song()).tracks.filter((t) => t.kind === "drums").at(-1)!.clips.length).toBe(wrote);
  const after = await song(), made = after.tracks.filter((t) => t.kind === "drums").at(-1)!;
  const sort = (cs: Saved["tracks"][number]["clips"]) => [...cs].sort((a, b) => a.start - b.start);
  const start = sort(first.clips)[0]!.start;
  expect(sort(made.clips).map((c) => [c.start, c.bars, hitsOf(c)])).toEqual(sort(first.clips).map((c) => [c.start - start, c.bars, hitsOf(c)]));

  // A drop on a synth track is refused, with the reason.
  await page.evaluate(() => {
    const from = [...document.querySelectorAll(".daw2 .br-items li button")].find((b) => b.textContent === "My part")!, lane = document.querySelector(".daw2 .arr-row.k-synth .arr-bars")!;
    const r = lane.getBoundingClientRect(), data = new DataTransfer(), fire = (el: Element, type: string) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data, clientX: r.left + 2, clientY: r.top + 4 }));
    fire(from, "dragstart"); fire(lane, "dragover"); fire(lane, "drop");
  });
  await expect(daw).toContainText("it goes on a drum track");

  // Undo takes the drop back; the saved part is still there after a reload.
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await song()).tracks.filter((t) => t.kind === "drums").at(-1)!.clips.length).toBe(0);
  await page.reload();
  await page.getByRole("tab", { name: "Studio" }).click();
  await daw.getByRole("tab", { name: "Clips", exact: true }).click();
  await expect(daw.locator(".br-items li", { hasText: "My part" })).toHaveCount(1);
  expect(errors).toEqual([]);
});
