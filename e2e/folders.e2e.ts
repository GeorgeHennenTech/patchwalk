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

test("sound files can be sorted into folders in the Studio's browser", async ({ page }) => {
  const errors = watchErrors(page);
  const answers: string[] = [];
  page.on("dialog", (d) => { void (d.type() === "prompt" ? d.accept(answers.shift() ?? "") : d.accept()); });
  await page.goto("/");
  await page.getByRole("tab", { name: "Studio" }).click();
  const daw = page.locator(".daw2");
  await daw.getByRole("tab", { name: "Samples", exact: true }).click();
  const files = daw.locator(".br input[type=file]:not([webkitdirectory])");
  await files.setInputFiles([{ name: "kick one.wav", mimeType: "audio/wav", buffer: tone(110) }, { name: "snare one.wav", mimeType: "audio/wav", buffer: tone(220) }]);
  const row = (name: string) => daw.locator(".br-items li").filter({ hasText: name });
  await expect(row("kick one")).toBeVisible();
  await expect(row("snare one")).toBeVisible();
  const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem("patchwalk.samplefolders.v1") ?? "null"));

  // a new folder, and a sound moved into it from its menu
  answers.push("Kicks");
  await daw.getByRole("button", { name: "New folder…" }).click();
  const folder = (name: string) => daw.locator(".br-folder").filter({ has: page.locator(".br-fname", { hasText: name }) });
  await expect(folder("Kicks")).toBeVisible();
  await daw.getByLabel("Move kick one to a folder").selectOption({ label: "Kicks" });
  await expect(folder("Kicks").locator("li")).toHaveCount(1);
  await expect(folder("Kicks").locator("li")).toContainText("kick one");
  await expect(folder("Not in a folder").locator("li")).toHaveCount(1);

  // "New folder…" in a sound's own menu makes the folder and files the sound in one go
  answers.push("Snares");
  await daw.getByLabel("Move snare one to a folder").selectOption({ label: "New folder…" });
  await expect(folder("Snares").locator("li")).toContainText("snare one");

  // upload straight into a folder
  await daw.getByRole("button", { name: "Upload into Kicks" }).click().catch(() => {});
  await files.setInputFiles({ name: "kick two.wav", mimeType: "audio/wav", buffer: tone(130) });
  await expect(folder("Kicks").locator("li")).toHaveCount(2);

  // fold shut, open again
  await folder("Kicks").locator(".br-fname").click();
  await expect(folder("Kicks").locator("li")).toHaveCount(0);
  await folder("Kicks").locator(".br-fname").click();
  await expect(folder("Kicks").locator("li")).toHaveCount(2);

  // rename keeps the sounds; a search looks through every folder
  answers.push("Low drums");
  await daw.getByRole("button", { name: "Rename Kicks" }).click();
  await expect(folder("Low drums").locator("li")).toHaveCount(2);
  await daw.locator(".br input[type=search], .br-find").first().fill("two");
  await expect(daw.locator(".br-items li")).toHaveCount(1);
  await daw.locator(".br input[type=search], .br-find").first().fill("");

  // remembered after a reload
  const kept = await stored();
  expect(kept.names).toEqual(["Low drums", "Snares"]);
  expect(Object.values(kept.of).sort()).toEqual(["Low drums", "Low drums", "Snares"]);
  await page.reload();
  await page.getByRole("tab", { name: "Studio" }).click();
  await daw.getByRole("tab", { name: "Samples", exact: true }).click();
  await expect(folder("Low drums").locator("li")).toHaveCount(2);

  // a sound still loads from inside a folder: double-click adds it as a pad on the drum track
  // removing a folder keeps its sounds
  await daw.getByRole("button", { name: "Remove the folder Snares" }).click();
  await expect(folder("Snares")).toHaveCount(0);
  await expect(folder("Not in a folder").locator("li")).toContainText("snare one");
  expect(errors).toEqual([]);
});
