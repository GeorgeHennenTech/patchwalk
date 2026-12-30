import { expect, test } from "@playwright/test";
import { watchErrors } from "./helpers";

// The map is built from what the browser remembers: with two lessons finished it shows them as done, a
// lesson that builds only on them as ready next, and the rest as gaps.
test("the Map tab shows finished lessons as done and what builds on them as next", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/");
  await page.getByRole("tab", { name: "Map" }).click();
  // Nothing finished yet: no node is done.
  await expect(page.locator(".cmap-node.done")).toHaveCount(0);
  const empty = await page.getByTestId("cmap-summary").innerText();
  expect(empty).toMatch(/^0 of \d+ lessons done/);

  // Mark as finished the first two lessons the map says are
  // ready with nothing done; some lesson that waited on them should then be ready.
  const pick = await page.evaluate(() => {
    const nodes = [...document.querySelectorAll<SVGGElement>(".cmap-node.lesson")].map((n) => ({ id: n.dataset.node!, state: n.dataset.state! }));
    return { ready: nodes.filter((n) => n.state === "next").slice(0, 2).map((n) => n.id), gaps: nodes.filter((n) => n.state === "gap").map((n) => n.id) };
  });
  expect(pick.ready.length).toBeGreaterThan(0);
  await page.evaluate((ids) => localStorage.setItem("patchwalk.play.done", JSON.stringify(ids)), pick.ready);
  await page.reload();
  await page.getByRole("tab", { name: "Map" }).click();

  for (const id of pick.ready) await expect(page.locator(`.cmap-node[data-node="${id}"]`)).toHaveAttribute("data-state", "done");
  await expect(page.locator(".cmap-node.done")).toHaveCount(pick.ready.length);
  await expect(page.getByTestId("cmap-summary")).toContainText(`${pick.ready.length} of `);
  await expect(page.getByTestId("cmap-summary")).toContainText("added this week");
  // something that was a gap is now ready, because what it builds on is done
  const opened = await page.evaluate((gaps) => gaps.filter((id) => document.querySelector(`.cmap-node[data-node="${id}"]`)?.getAttribute("data-state") === "next"), pick.gaps);
  expect(opened.length).toBeGreaterThan(0);
  // the first-met dates are kept as ids and dates only
  const met = await page.evaluate(() => JSON.parse(localStorage.getItem("patchwalk.map.v1") ?? "{}") as Record<string, string>);
  expect(Object.keys(met).sort()).toEqual([...pick.ready].sort());

  // keyboard: focus the newly ready lesson, read what it builds on, and open it with Enter
  const next = page.locator(`.cmap-node[data-node="${opened[0]}"]`);
  const title = await next.getAttribute("data-title");
  await next.focus();
  const detail = page.getByTestId("cmap-detail");
  await expect(detail.locator("h3")).toHaveText(title!);
  await expect(detail).toContainText("Builds on:");
  await expect(detail).toContainText("Ready: everything it builds on is done.");
  await expect(detail).not.toContainText(opened[0]!); // no lesson codes shown
  await page.keyboard.press("Enter");
  await expect(page.getByRole("tab", { name: "Lessons" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("heading", { name: title!, exact: true }).first()).toBeVisible();
  expect(errors).toEqual([]);
});
