import { expect, test } from "@playwright/test";
import { watchErrors } from "./helpers";

type Saved = { tracks: { kind: string; clips: { notes?: { note: number; start: number; length: number }[] }[] }[] };

test("right-click in the piano roll copies, pastes where clicked, and deletes", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/");
  await page.getByRole("tab", { name: "Studio" }).click();
  const daw = page.locator(".daw2");
  const notes = () => page.evaluate(() => (JSON.parse(localStorage.getItem("patchwalk.song.v1")!) as Saved).tracks.find((t) => t.kind === "synth")!.clips[0]!.notes!);
  await daw.locator(".arr-row.k-synth").first().locator(".arr-clip").first().dblclick();
  const first = daw.locator(".roll-note").first();
  await expect(first).toBeVisible();
  const before = await notes();

  // right-click a note: it is selected, and Copy takes it
  await first.scrollIntoViewIfNeeded(); await first.click({ button: "right", force: true });
  const menu = daw.getByRole("menu", { name: "Notes" });
  await expect(menu).toBeVisible();
  await expect(daw.locator(".roll-note.picked")).toHaveCount(1);
  await menu.getByRole("menuitem", { name: /Copy/ }).click();
  await expect(menu).toHaveCount(0);

  // right-click an empty place further along the same row: Paste here puts a copy there
  const box = (await first.boundingBox())!, area = (await daw.locator(".roll-area").boundingBox())!;
  const x = area.x + area.width - 60;
  await page.mouse.click(x, box.y + box.height / 2, { button: "right" });
  await menu.getByRole("menuitem", { name: /Paste here/ }).click();
  await expect.poll(async () => (await notes()).length).toBe(before.length + 1);
  const after = await notes(), made = after.find((n) => !before.some((b) => b.note === n.note && b.start === n.start))!;
  expect(made.start).toBeGreaterThan(before.reduce((m, n) => Math.min(m, n.start), 99));

  // Esc shuts the menu; Delete from the menu removes the pasted note (it is the selection)
  await page.mouse.click(x, box.y + box.height / 2, { button: "right" });
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await page.mouse.click(x + 3, box.y + box.height / 2, { button: "right" });
  await expect(daw.locator(".roll-note.picked")).toHaveCount(1);
  await menu.getByRole("menuitem", { name: /Delete/ }).click();
  await expect.poll(async () => (await notes()).length).toBe(before.length);
  expect(errors).toEqual([]);
});
