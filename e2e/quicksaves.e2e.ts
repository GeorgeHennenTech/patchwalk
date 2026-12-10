import { expect, test } from "@playwright/test";
import { watchErrors } from "./helpers";

/** A short tone as a WAV file; each pitch gives different bytes, so a different stored sound. */
function tone(hz: number): Buffer {
  const rate = 22050, n = 5512, wav = Buffer.alloc(44 + n * 2);
  wav.write("RIFF", 0); wav.writeUInt32LE(36 + n * 2, 4); wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) wav.writeInt16LE(Math.round(9000 * Math.sin((2 * Math.PI * hz * i) / rate)), 44 + i * 2);
  return wav;
}
type Saved = { tracks: { id: string; kind: string; pads?: { name: string; sample?: string }[]; devices: { kind: string; p: Record<string, number> }[] }[] };

test("hot-swap, a clip saved with its sounds, favorites, saved chains, templates and pad lights", async ({ page }) => {
  const errors = watchErrors(page);
  const answers: string[] = [];
  page.on("dialog", (d) => { void (d.type() === "prompt" ? d.accept(answers.shift() ?? "") : d.accept()); });
  await page.goto("/");
  await page.getByRole("tab", { name: "Studio" }).click();
  const daw = page.locator(".daw2");
  const song = () => page.evaluate(() => JSON.parse(localStorage.getItem("patchwalk.song.v1")!) as Saved);
  const pads = async () => (await song()).tracks[0]!.pads!;
  const cat = (name: string) => daw.getByRole("tab", { name, exact: true }).click();
  await daw.locator(".arr-row.k-drums .arr-clip").first().click();
  await cat("Samples");
  await daw.locator(".br input[type=file]:not([webkitdirectory])").setInputFiles([{ name: "my kick.wav", mimeType: "audio/wav", buffer: tone(110) }, { name: "other kick.wav", mimeType: "audio/wav", buffer: tone(140) }]);
  await expect(daw.locator(".br-items li")).toHaveCount(2);
  const count = (await pads()).length;

  // Hot-Swap: the selected pad takes the sound; no pad is added
  await daw.getByRole("tab", { name: "Device", exact: true }).click();
  await daw.locator(".rack-pads .pad").first().dispatchEvent("mousedown");
  await daw.getByRole("button", { name: "Hot-Swap", exact: true }).click();
  await daw.locator(".br-items").getByText("my kick", { exact: true }).dblclick();
  await expect.poll(async () => (await pads())[0]!.name).toBe("my kick");
  expect((await pads()).length).toBe(count);
  const mine = (await pads())[0]!.sample;

  // the clip saved with its sounds brings them back
  await daw.getByRole("tab", { name: "Clip", exact: true }).click();
  await daw.getByPlaceholder("Name to save under").first().fill("Mine");
  await daw.getByRole("button", { name: "Save this clip with its sounds" }).click();
  await daw.getByRole("tab", { name: "Device", exact: true }).click();
  await cat("Samples");
  await daw.locator(".br-items").getByText("other kick", { exact: true }).dblclick();
  await expect.poll(async () => (await pads())[0]!.sample).not.toBe(mine);
  await daw.getByRole("button", { name: "Hot-Swap", exact: true }).click();
  await cat("Clips");
  await daw.locator(".br-items").getByText("Mine", { exact: true }).dblclick();
  await expect.poll(async () => (await pads())[0]!.sample).toBe(mine);

  // favorites
  const rows = daw.locator(".br-items li");
  const all = await rows.count();
  await daw.getByRole("button", { name: "Favorite Mine", exact: true }).click();
  await daw.getByRole("button", { name: "★ Favorites only" }).click();
  await expect(rows).toHaveCount(1);
  await daw.getByRole("button", { name: "★ Favorites only" }).click();
  await expect(rows).toHaveCount(all);

  // a saved chain goes onto another track with its effects
  await cat("Audio Effects");
  await daw.locator(".br-items").getByText("Utility", { exact: true }).dblclick();
  await daw.locator(".br-items").getByText("Reverb", { exact: true }).dblclick();
  answers.push("My chain");
  await daw.getByRole("button", { name: "Save this track's chain…" }).click();
  await daw.locator(".arr-row.k-synth input.arr-name").first().click();
  const before = (await song()).tracks.find((t) => t.kind === "synth")!.devices.length;
  await daw.locator(".br-items").getByText("My chain", { exact: true }).dblclick();
  await expect.poll(async () => (await song()).tracks.find((t) => t.kind === "synth")!.devices.length).toBe(before + 2);

  // a template
  await cat("Templates");
  answers.push("My start");
  await daw.getByRole("button", { name: "Save this song as a template…" }).click();
  await expect(daw.locator(".br-items").getByText("My start", { exact: true })).toBeVisible();

  // pads light while the song plays
  await daw.locator(".arr-row.k-drums .arr-clip").first().click();
  await daw.getByRole("tab", { name: "Device", exact: true }).click();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("Escape"); await page.keyboard.press("Space");
  await expect(daw.locator(".rack-pads .pad.lit").first()).toBeVisible({ timeout: 8000 });
  await page.keyboard.press("Space");
  expect(errors).toEqual([]);
});
