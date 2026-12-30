import { expect, test } from "@playwright/test";
import { openLesson, watchErrors } from "./helpers";

// The guide's server is stood in for: this checks the page, not Claude.
const reply = { covered: true, segments: [{ text: "Resonance lifts the frequencies around the cutoff.", sources: [1] }], sources: [{ n: 1, id: "serum-2-user-guide#136", source: "Serum 2 User Guide", section: "Filter", page: 136, quotes: ["RES sets the resonance."], images: [] }] };

test("right-click a knob for 'Explain this'; the Studio's own menus and Shift+right-click are left alone", async ({ page }) => {
  const errors = watchErrors(page);
  const asked: { question: string; context?: string; history?: unknown[]; stream?: boolean }[] = [];
  await page.route("**/api/ask", async (r) => { asked.push(r.request().postDataJSON() as (typeof asked)[number]); await r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(reply) }); });
  await openLesson(page, "Wavetables");
  await page.getByRole("button", { name: "Show the whole synth" }).click();
  const knob = page.locator('.synth [role="slider"][aria-label="Resonance"]').first();
  await knob.scrollIntoViewIfNeeded();
  const ours = page.getByRole("menu", { name: "Explain" });

  // Shift+right-click: neither our menu nor a question
  await knob.click({ button: "right", modifiers: ["Shift"] });
  await expect(ours).toHaveCount(0);

  // right-click: the menu names the knob; Escape shuts it and asks nothing
  await knob.click({ button: "right" });
  await expect(ours.getByRole("menuitem")).toHaveText("Explain this: Resonance");
  await page.keyboard.press("Escape");
  await expect(ours).toHaveCount(0);
  expect(asked.length).toBe(0);

  // choosing it asks the guide once and shows the answer with its source
  await knob.click({ button: "right" });
  await ours.getByRole("menuitem").click();
  const panel = page.getByRole("dialog", { name: "Explain this: Resonance" });
  await expect(panel.getByText("Resonance lifts the frequencies around the cutoff.")).toBeVisible();
  await expect(panel.getByText("Where this comes from (1 source)")).toBeVisible();
  expect(asked.length).toBe(1);
  expect(asked[0]!.question).toBe('What does "Resonance" do, in the Filter panel of the practice synth?');
  expect(asked[0]!.context!.split("\n")[0]).toBe("Resonance (Filter)");
  expect(asked[0]!.stream).toBe(true);
  expect(Object.keys(asked[0]!).sort()).toEqual(["context", "question", "stream"]);

  // a follow-up continues the thread
  await panel.getByLabel("Ask a follow-up about this").fill("and at full?");
  await panel.getByRole("button", { name: "Ask" }).click();
  await expect.poll(() => asked.length).toBe(2);
  expect(JSON.stringify(asked[1]!.history)).toContain("Resonance lifts the frequencies");
  await expect(panel.getByText("You asked:")).toBeVisible();

  // the keyboard way in: the context-menu key on a focused control
  await knob.focus();
  await page.keyboard.press("ContextMenu");
  await expect(ours.getByRole("menuitem")).toHaveText("Explain this: Resonance");
  await page.keyboard.press("Escape");
  await expect(ours).toHaveCount(0);
  await expect(knob).toBeFocused();

  await panel.getByRole("button", { name: "Close the explanation" }).click();
  await expect(panel).toHaveCount(0);

  // the Studio's piano roll keeps its own right-click menu
  await page.getByRole("tab", { name: "Studio" }).click();
  const daw = page.locator(".daw2");
  await daw.locator(".arr-row.k-synth").first().locator(".arr-clip").first().dblclick();
  const note = daw.locator(".roll-note").first();
  await expect(note).toBeVisible();
  await note.scrollIntoViewIfNeeded(); await note.click({ button: "right", force: true });
  await expect(daw.getByRole("menu", { name: "Notes" })).toBeVisible();
  await expect(ours).toHaveCount(0);
  await page.keyboard.press("Escape");
  expect(asked.length).toBe(2);
  expect(errors).toEqual([]);
});
