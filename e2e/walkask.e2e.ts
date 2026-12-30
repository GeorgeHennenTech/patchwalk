import { expect, test } from "@playwright/test";
import { watchErrors } from "./helpers";

// The guide's server is stood in for: this checks the page, not Claude.
const source = { n: 1, id: "ableton-live-11-manual#275", source: "Ableton Live 11 Reference Manual", section: "Automation", page: 275, quotes: ["Automation is drawn as a line."], images: [{ book: "ableton-live-11-manual", file: "p275-1.webp", width: 600, height: 300 }] };
const body = { covered: true, sources: [source], blocks: [{ kind: "do", parts: [{ text: "Step 2: Open the automation lane and draw the tempo line.", sources: [1] }], sources: [1] }] };
const mk = (id: string, title: string, tool: string, savedAt: string) => ({ id, question: `how do I ${title}`, title, tool, at: 1, savedAt, steps: [{ title: "Find the control", find: "x", kind: "idea", body, done: true }, { title: "Draw the tempo line", find: "x", kind: "recipe", body }] });

test("saved walkthroughs sort and search, a question on a step stays on the step, and a picture shows the book's caption", async ({ page }) => {
  const errors = watchErrors(page);
  const asked: { question: string; context?: string }[] = [];
  let plans = 0;
  await page.route("**/api/walk", async (r) => { const b = r.request().postDataJSON() as { kind: string }; if (b.kind === "plan") plans++; await r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(b.kind === "list" ? { walks: [], database: false } : { shared: 0 }) }); });
  await page.route("**/api/ask", async (r) => { asked.push(r.request().postDataJSON() as { question: string; context?: string }); await r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ covered: true, segments: [{ text: "The line sets the tempo at each bar.", sources: [1] }], sources: [{ ...source, images: [] }] }) }); });
  await page.route("**/api/image?**", async (r) => {
    if (r.request().url().includes("about=")) await r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ captioned: true, page: 275, caption: "The tempo automation lane.", onPage: [] }) });
    else await r.fulfill({ status: 200, contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="300"><rect width="600" height="300" fill="#888"/></svg>' });
  });
  await page.addInitScript(([walks]) => { if (!localStorage.getItem("seeded")) { localStorage.setItem("patchwalk.walks.v1", walks!); localStorage.setItem("patchwalk.askmode.v1", "walk"); localStorage.setItem("seeded", "1"); } },
    [JSON.stringify([mk("w1", "Sidechain a bass", "ableton", "2026-12-01T00:00:00Z"), mk("w2", "Automate the tempo", "ableton", "2026-12-05T00:00:00Z"), mk("w3", "Assign an LFO", "serum", "2026-12-03T00:00:00Z")])]);
  await page.goto("/");
  await page.getByRole("tab", { name: "Ask the guide" }).click();

  // the saved list: order and search
  const saved = page.locator("details.saved-chats");
  await saved.locator("summary").click();
  const titles = () => saved.locator("li > button.link:not(.danger)").allTextContents();
  expect(await titles()).toEqual(["Automate the tempo", "Assign an LFO", "Sidechain a bass"]);
  await saved.getByLabel("Order").selectOption("title");
  expect(await titles()).toEqual(["Assign an LFO", "Automate the tempo", "Sidechain a bass"]);
  await saved.getByLabel("Search your walkthroughs").fill("tempo");
  expect(await titles()).toEqual(["Automate the tempo"]);

  // open it on step 2 and ask about the step: no new walkthrough is planned
  await saved.getByRole("button", { name: "Automate the tempo", exact: true }).click();
  await expect(page.getByText("Step 2: Open the automation lane")).toBeVisible();
  await expect(page.getByText("This box starts a new walkthrough.")).toBeVisible();
  await page.getByLabel("Ask about this step").fill("what does the line do between two points?");
  await page.locator(".step-ask").getByRole("button", { name: "Ask" }).click();
  await expect(page.getByText("The line sets the tempo at each bar.")).toBeVisible();
  await expect(page.getByText("Step 2: Open the automation lane")).toBeVisible();
  expect(plans).toBe(0);
  expect(asked.length).toBe(1);
  expect(asked[0]!.context ?? "").toContain("Draw the tempo line");

  // a follow-up in the same thread carries the first exchange
  await page.getByPlaceholder("Ask a follow-up in this thread").fill("and after the last point?");
  await page.locator(".thread .thread-ask").getByRole("button", { name: "Ask" }).click();
  await expect.poll(() => asked.length).toBe(2);
  expect(JSON.stringify(asked[1])).toContain("what does the line do between two points?");

  // the picture carries the book's caption, and the thread is kept with the walkthrough
  await expect(page.locator(".source-image .book-caption").first()).toContainText("The tempo automation lane.");
  const kept = await page.evaluate(() => (JSON.parse(localStorage.getItem("patchwalk.walks.v1")!) as { id: string; threads?: { step: number; turns: unknown[] }[] }[]).find((w) => w.id === "w2")!.threads);
  expect(kept!.length).toBe(1);
  expect(kept![0]!.step).toBe(1);
  expect(errors).toEqual([]);
});
