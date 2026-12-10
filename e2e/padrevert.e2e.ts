import { expect, test } from "@playwright/test";
import { watchErrors } from "./helpers";

type Saved = { name: string; tracks: { kind: string; pads?: { name: string; sample?: string }[]; clips: unknown[] }[] };

function tone(hz: number): Buffer {
  const rate = 22050, n = 5512, wav = Buffer.alloc(44 + n * 2);
  wav.write("RIFF", 0); wav.writeUInt32LE(36 + n * 2, 4); wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) wav.writeInt16LE(Math.round(9000 * Math.sin((2 * Math.PI * hz * i) / rate)), 44 + i * 2);
  return wav;
}

test("in Device view a sample fills the selected pad, and Revert goes back to the last save", async ({ page }) => {
  const errors = watchErrors(page);
  page.on("dialog", (d) => void d.accept());
  await page.goto("/");
  await page.getByRole("tab", { name: "Studio" }).click();
  const daw = page.locator(".daw2");
  const song = () => page.evaluate(() => JSON.parse(localStorage.getItem("patchwalk.song.v1")!) as Saved);
  const drums = async () => (await song()).tracks.find((t) => t.kind === "drums")!;
  await daw.locator(".arr-row.k-drums .arr-clip").first().click();
  await daw.getByRole("tab", { name: "Samples", exact: true }).click();
  await daw.locator(".br input[type=file]:not([webkitdirectory])").setInputFiles([{ name: "my snare.wav", mimeType: "audio/wav", buffer: tone(210) }]);
  const row = daw.locator(".br-items li", { hasText: "my snare" }).first();
  await expect(row).toBeVisible({ timeout: 8000 });
  const before = (await drums()).pads!.length;

  // Device view, second pad selected: the double-click fills it and adds no pad
  await daw.getByRole("tab", { name: "Device", exact: true }).click();
  await daw.locator(".rack-pads .pad").nth(1).dispatchEvent("mousedown");
  await daw.locator(".br-items").getByText("my snare", { exact: true }).dblclick();
  await page.waitForTimeout(500);
  const after = await drums();
  expect(after.pads!.length).toBe(before);
  const filled = after.pads!.filter((p) => p.sample);
  expect(filled.length).toBe(1);
  expect(filled[0]!.name).toContain("my snare");
  await expect(daw.locator(".daw-status")).toContainText(/Pad \d+ now plays/);

  // Revert: nothing to go back to until the song is saved
  await daw.getByRole("button", { name: "Revert…" }).click();
  const box = daw.getByRole("dialog", { name: "Revert" });
  await expect(box).toContainText("never been saved");
  await expect(box.getByRole("button", { name: "Revert", exact: true })).toBeDisabled();
  await box.getByRole("button", { name: "Cancel" }).click();

  // save, wreck it, revert
  await page.keyboard.press("Control+s");
  await page.waitForTimeout(300);
  const kept = (await song()).tracks.map((t) => t.clips.length);
  await daw.getByRole("button", { name: "Clear…" }).click();
  const clear = daw.getByRole("dialog", { name: "Clear" });
  await clear.getByLabel("Type confirm").fill("confirm");
  await clear.getByRole("button", { name: "Clear", exact: true }).click();
  await page.waitForTimeout(300);
  expect((await song()).tracks.map((t) => t.clips.length)).not.toEqual(kept);

  await daw.getByRole("button", { name: "Revert…" }).click();
  const go = box.getByRole("button", { name: "Revert", exact: true });
  await expect(go).toBeDisabled();
  await box.getByLabel("Type confirm").fill("confirm");
  await go.click();
  await page.waitForTimeout(400);
  const back = await song();
  expect(back.tracks.map((t) => t.clips.length)).toEqual(kept);
  expect(back.tracks.find((t) => t.kind === "drums")!.pads!.filter((p) => p.sample).length).toBe(1);
  expect(errors).toEqual([]);
});
