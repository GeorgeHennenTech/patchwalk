import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { watchErrors } from "./helpers";

function tone(hz: number): Buffer {
  const rate = 22050, n = 2205, wav = Buffer.alloc(44 + n * 2);
  wav.write("RIFF", 0); wav.writeUInt32LE(36 + n * 2, 4); wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) wav.writeInt16LE(Math.round(9000 * Math.sin((2 * Math.PI * hz * i) / rate)), 44 + i * 2);
  return wav;
}
type Folders = { names: string[]; of: Record<string, string> };

test("the browser resizes, loose sounds sort by name, and a folder from the computer is taken in sorted", async ({ page }) => {
  const errors = watchErrors(page);
  const answers: string[] = [];
  page.on("dialog", (d) => { void (d.type() === "prompt" ? d.accept(answers.shift() ?? "") : d.accept()); });
  await page.goto("/");
  await page.getByRole("tab", { name: "Studio" }).click();
  const daw = page.locator(".daw2"), br = daw.locator(".br");
  const folders = () => page.evaluate(() => JSON.parse(localStorage.getItem("patchwalk.samplefolders.v1") ?? "{\"names\":[],\"of\":{}}") as Folders);

  // resize: keys, then a drag, then a reload
  const w0 = (await br.boundingBox())!.width;
  const grip = daw.locator(".br-grip-w");
  await grip.focus();
  for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowRight");
  expect((await br.boundingBox())!.width).toBeCloseTo(w0 + 80, 0);
  const g = (await grip.boundingBox())!;
  await page.mouse.move(g.x + 3, g.y + 40); await page.mouse.down(); await page.mouse.move(g.x + 103, g.y + 40, { steps: 5 }); await page.mouse.up();
  expect((await br.boundingBox())!.width).toBeCloseTo(w0 + 180, 0);

  // loose sounds sort by name
  await daw.getByRole("tab", { name: "Samples", exact: true }).click();
  await daw.locator(".br input[type=file]:not([webkitdirectory])").setInputFiles([
    { name: "my kick 1.wav", mimeType: "audio/wav", buffer: tone(100) }, { name: "tight snare.wav", mimeType: "audio/wav", buffer: tone(200) }, { name: "mystery.wav", mimeType: "audio/wav", buffer: tone(300) }]);
  await expect(daw.locator(".br-items li")).toHaveCount(3);
  await daw.getByRole("button", { name: "Sort loose sounds by name" }).click();
  await expect.poll(async () => (await folders()).names).toEqual(["Kicks", "Snares"]);
  expect(Object.values((await folders()).of).sort()).toEqual(["Kicks", "Snares"]);

  // a folder from the computer: only the JC and RL files, sorted, and one already here is not added twice
  const root = mkdtempSync(join(tmpdir(), "pw-music-"));
  for (const d of ["Jade Cicada/Drums", "RL pack/Bass", "Other"]) mkdirSync(join(root, d), { recursive: true });
  writeFileSync(join(root, "Jade Cicada/Drums/Kick 01.wav"), tone(410));
  writeFileSync(join(root, "Jade Cicada/Drums/odd one.wav"), tone(420));
  writeFileSync(join(root, "RL pack/Bass/growl 3.wav"), tone(430));
  writeFileSync(join(root, "RL pack/Bass/same kick.wav"), tone(100)); // the bytes of "my kick 1"
  writeFileSync(join(root, "Other/clap.wav"), tone(440));
  writeFileSync(join(root, "Other/notes.txt"), "not a sound");
  answers.push("JC, Jade Cicada, RL");
  await daw.locator(".br input[webkitdirectory]").setInputFiles(root);
  await expect(daw.locator(".daw-status")).toContainText("Took in 3 new sounds; 1 you already had", { timeout: 20000 });
  const f = await folders();
  expect(f.names).toEqual(["Kicks", "Snares", "JC", "JC/Kicks", "RL", "RL/Bass"]);
  expect(Object.keys(f.of).length).toBe(5); // two from before, three new; the repeated kick stays in "Kicks"
  await page.reload();
  await page.getByRole("tab", { name: "Studio" }).click();
  expect((await page.locator(".daw2 .br").boundingBox())!.width).toBeCloseTo(w0 + 180, 0);
  expect(errors).toEqual([]);
});
