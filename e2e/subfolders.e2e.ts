import { expect, test } from "@playwright/test";
import { watchErrors } from "./helpers";

test("a folder can be made inside a folder, and folding the outer one hides it", async ({ page }) => {
  const errors = watchErrors(page);
  const answers = ["Drums", "Kicks"];
  page.on("dialog", (d) => { void (d.type() === "prompt" ? d.accept(answers.shift() ?? "") : d.accept()); });
  await page.goto("/");
  await page.getByRole("tab", { name: "Studio" }).click();
  const daw = page.locator(".daw2");
  await daw.getByRole("tab", { name: "Samples", exact: true }).click();
  await daw.getByRole("button", { name: "New folder…" }).click();
  await daw.getByRole("button", { name: "New folder inside Drums" }).click();
  const names = () => page.evaluate(() => (JSON.parse(localStorage.getItem("patchwalk.samplefolders.v1")!) as { names: string[] }).names);
  await expect.poll(names).toEqual(["Drums", "Drums/Kicks"]);
  await expect(daw.locator(".br-folder .br-fname", { hasText: "Kicks" })).toHaveCount(1);
  await daw.locator(".br-folder .br-fname", { hasText: "Drums" }).click();
  await expect(daw.locator(".br-folder .br-fname", { hasText: "Kicks" })).toHaveCount(0);
  await page.reload();
  expect(await names()).toEqual(["Drums", "Drums/Kicks"]);
  expect(errors).toEqual([]);
});
