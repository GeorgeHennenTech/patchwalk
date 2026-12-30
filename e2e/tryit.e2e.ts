import { expect, test } from "@playwright/test";
import { watchErrors } from "./helpers";

// The guide's server is stood in for: this checks the page and the real practice synth, not Claude.
const body = (text: string) => ({ covered: true, sources: [], blocks: [{ kind: "do", parts: [{ text, sources: [] }], sources: [] }, { kind: "mistake", parts: [{ text: "Leaving the filter switched off.", sources: [] }], sources: [] }] });
const walk = { id: "w1", question: "how do I darken a saw", title: "Darken a saw", why: "It lets you take the edge off a bright sound.", tool: "serum", at: 0, savedAt: "2026-12-30T00:00:00Z",
  steps: [{ title: "Close the filter", find: "x", kind: "idea", body: body("Switch the filter on and bring the cutoff down.") }, { title: "Do it in Serum 2", find: "x", kind: "recipe", body: body("Do the same there.") }] };
const tryReply = { fits: true, reason: "", title: "A closing filter", note: 57, listen: "The top of the sound goes away.",
  start: [{ id: "filterOn", value: "on" }, { id: "cutoff", value: "9000" }], target: [{ id: "cutoff", value: "400" }, { id: "nonsense", value: "1" }],
  mistake: [{ id: "filterOn", value: "off" }], mistakeNote: "Nothing changes: the filter is off.", push: [{ id: "cutoff", value: "30" }], pushNote: "Almost nothing is left." };

test("a walkthrough step is tried on the practice synth, ticks itself, and keeps notes, cards and margin notes", async ({ page }) => {
  const errors = watchErrors(page);
  const kinds: string[] = [];
  await page.route("**/api/walk", async (r) => {
    const b = r.request().postDataJSON() as { kind: string; catalogue?: string };
    kinds.push(b.kind);
    if (b.kind === "try") expect(b.catalogue).toContain("cutoff | Filter:");
    const reply = b.kind === "list" ? { walks: [], database: false } : b.kind === "try" ? tryReply : b.kind === "cards" ? { cards: [{ front: "What does closing the filter do?", back: "It takes the top off the sound.", step: 1 }] } : b.kind === "plain" ? { text: "Like turning down the treble on a radio." } : { shared: 0 };
    await r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(reply) });
  });
  await page.addInitScript(([w]) => { if (!localStorage.getItem("seeded")) { localStorage.setItem("patchwalk.walks.v1", w!); localStorage.setItem("patchwalk.askmode.v1", "walk"); localStorage.setItem("seeded", "1"); } }, [JSON.stringify([walk])]);
  await page.goto("/");
  await page.getByRole("tab", { name: "Ask the guide" }).click();
  await page.locator("details.saved-chats summary").click();
  await page.locator("details.saved-chats").getByRole("button", { name: "Darken a saw", exact: true }).click();
  await expect(page.getByText("Why this matters:")).toBeVisible();
  await expect(page.locator(".walk-mistake")).toContainText("Leaving the filter switched off.");

  // try it here: the settings are checked, the made-up one is dropped
  await page.getByRole("button", { name: "Try it here" }).click();
  const tryBox = page.locator("section.try");
  await expect(tryBox).toContainText("A closing filter");
  await expect(tryBox.locator(".try-list li")).toHaveCount(1);
  await expect(tryBox).toContainText("1 setting the guide named was left out");
  await expect(tryBox.locator(".try-path .lit")).toHaveCount(1);
  await tryBox.getByRole("button", { name: "Open the instrument" }).click();
  await tryBox.getByRole("button", { name: "Start audio" }).click();
  await expect(tryBox.locator(".try-status")).toContainText("0 of 1 settings are there");
  await tryBox.getByRole("button", { name: "set them for me" }).click();
  await expect(tryBox.locator(".try-status")).toContainText("Play a note");
  // a note with the settings there ticks the step, without moving on
  await page.keyboard.down("a"); await page.waitForTimeout(300); await page.keyboard.up("a");
  await expect(tryBox.locator(".try-status")).toContainText("this step is ticked");
  await expect(page.locator(".walk-track button").first()).toHaveText("✓");
  const engineCutoff = () => page.evaluate(() => (window as unknown as { __patchwalkEngine?: { state: { cutoff: number; filterOn: boolean } } }).__patchwalkEngine?.state);
  // before and after, the mistake and too far are loaded onto the real synth
  await tryBox.getByRole("radio", { name: "Before" }).click();
  await expect.poll(async () => (await engineCutoff())?.cutoff).toBe(9000);
  await tryBox.getByRole("radio", { name: "Too far" }).click();
  await expect.poll(async () => (await engineCutoff())?.cutoff).toBe(30);
  await tryBox.getByRole("radio", { name: "The mistake" }).click();
  await expect.poll(async () => (await engineCutoff())?.filterOn).toBe(false);
  await tryBox.getByRole("radio", { name: "Mine" }).click();
  await expect.poll(async () => (await engineCutoff())?.cutoff).toBe(400);
  // by ear: the values are hidden and the verdict is in words
  await tryBox.getByRole("button", { name: "Match it by ear" }).click();
  await expect(tryBox.locator(".try-list")).toHaveCount(0);
  await tryBox.getByRole("button", { name: "Check mine" }).click();
  await expect(tryBox.locator(".try-verdicts")).toContainText("too high");
  await tryBox.getByRole("button", { name: "Stop matching" }).click();
  // instrument only and back
  await tryBox.getByRole("button", { name: "Instrument only" }).click();
  await expect(page.locator("section.try.try-full .try-do")).toContainText("Close the filter");
  await page.keyboard.press("Escape");
  await expect(page.locator("section.try.try-full")).toHaveCount(0);
  // save the sound
  await tryBox.getByRole("button", { name: "Save this sound" }).click();
  await expect(tryBox).toContainText("Saved “A closing filter” to My patches.");

  // my notes, flashcards
  await page.locator(".walk-mynote summary").click();
  await page.getByLabel("My notes on this step").fill("Remember: filter on first.");
  await page.getByRole("button", { name: "Make flashcards" }).click();
  await expect(page.getByText("1 card added to your flashcards")).toBeVisible();
  const stored = await page.evaluate(() => ({ walks: JSON.parse(localStorage.getItem("patchwalk.walks.v1")!) as { steps: { note?: string; done?: boolean; try?: { fits: boolean } }[] }[], cards: JSON.parse(localStorage.getItem("patchwalk.cards.v1")!) as unknown[], patches: localStorage.getItem("patchwalk.patches.v1") ?? localStorage.getItem("patchwalk.synth.patches.v1") ?? "" }));
  expect(stored.walks[0]!.steps[0]!.note).toBe("Remember: filter on first.");
  expect(stored.walks[0]!.steps[0]!.done).toBe(true);
  expect(stored.walks[0]!.steps[0]!.try!.fits).toBe(true);
  expect(stored.cards).toHaveLength(1);

  // highlight words: "In everyday terms" puts a note in the margin, and one switch hides them all
  await page.evaluate(() => { const el = document.querySelector(".walk-block.walk-do .walk-words")!; const r = document.createRange(); r.selectNodeContents(el); const s = getSelection()!; s.removeAllRanges(); s.addRange(r); document.dispatchEvent(new Event("selectionchange")); });
  await page.locator(".walk-step").dispatchEvent("mouseup");
  await page.getByRole("button", { name: "In everyday terms" }).click();
  await expect(page.locator(".margin-note")).toContainText("Like turning down the treble on a radio.");
  await page.getByRole("button", { name: /Margin notes: shown/ }).click();
  await expect(page.locator(".margin-note")).toHaveCount(0);

  // a bare topic is asked back about, with no call
  const before = kinds.filter((k) => k === "plan").length;
  await page.getByLabel(/Start a new walkthrough/).fill("resonance");
  await page.getByRole("button", { name: "Start a new walkthrough" }).click();
  await expect(page.locator(".ask-back")).toContainText("could mean several things");
  expect(kinds.filter((k) => k === "plan").length).toBe(before);
  expect(errors).toEqual([]);
});

// A step about an effect: the practice synth plays through the Studio's own devices, measured on the real audio path.
const fxWalk = { ...walk, id: "w2", question: "how do I turn a sound down with an effect", title: "Turn it down", steps: [{ title: "Use a utility", find: "x", kind: "idea", body: body("Put a utility after the synth and bring its gain down.") }, walk.steps[1]] };
const fxReply = { fits: true, reason: "", title: "Quieter through an effect", note: 57, listen: "The note gets much quieter.",
  start: [], target: [{ id: "fx:utility:gain", value: "-24" }, { id: "fx:comp:threshold", value: "-30" }, { id: "fx:nope:gain", value: "3" }], mistake: [], mistakeNote: "", push: [], pushNote: "" };

test("a step about an effect is tried through the Studio's devices", async ({ page }) => {
  const errors = watchErrors(page);
  await page.route("**/api/walk", async (r) => {
    const b = r.request().postDataJSON() as { kind: string; catalogue?: string };
    if (b.kind === "try") expect(b.catalogue).toContain("fx:comp:threshold | Studio effect Compressor");
    await r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(b.kind === "list" ? { walks: [], database: false } : b.kind === "try" ? fxReply : {}) });
  });
  await page.addInitScript(([w]) => { localStorage.setItem("patchwalk.walks.v1", w!); localStorage.setItem("patchwalk.askmode.v1", "walk"); }, [JSON.stringify([fxWalk])]);
  await page.goto("/");
  await page.getByRole("tab", { name: "Ask the guide" }).click();
  await page.locator("details.saved-chats summary").click();
  await page.locator("details.saved-chats").getByRole("button", { name: "Turn it down", exact: true }).click();
  await page.getByRole("button", { name: "Try it here" }).click();
  const tryBox = page.locator("section.try");
  await expect(tryBox).toContainText("through the Studio’s Utility, Compressor");
  await expect(tryBox.locator(".try-list li")).toHaveCount(2);
  await expect(tryBox).toContainText("1 setting the guide named was left out");
  await tryBox.getByRole("button", { name: "Open the instrument" }).click();
  // the audio may already be running (the page was clicked); press the button only if it is offered
  const startAudio = tryBox.getByRole("button", { name: "Start audio" });
  if (await startAudio.count()) await startAudio.click();
  await expect(tryBox.locator(".chain .dev")).toHaveCount(2);
  await expect(tryBox.locator(".chain .dev.off")).toHaveCount(2);
  await expect(tryBox.locator(".try-status")).toContainText("0 of 2 settings are there");
  // listen at the end of the chain
  const level = () => page.evaluate(async () => {
    const chain = (window as unknown as { __patchwalkTryChain: { output: AudioNode & { context: AudioContext } } }).__patchwalkTryChain;
    const w = window as unknown as { __tap?: AnalyserNode };
    if (!w.__tap) { w.__tap = chain.output.context.createAnalyser(); w.__tap.fftSize = 8192; chain.output.connect(w.__tap); }
    await new Promise((r) => setTimeout(r, 900));
    const buf = new Float32Array(8192); w.__tap.getFloatTimeDomainData(buf);
    return 10 * Math.log10(buf.reduce((a, v) => a + v * v, 0) / buf.length + 1e-12);
  });
  await tryBox.getByRole("checkbox", { name: "Hold" }).check();
  await page.keyboard.down("a"); await page.waitForTimeout(150); await page.keyboard.up("a");
  const before = await level();
  expect(before).toBeGreaterThan(-40);
  await tryBox.getByRole("button", { name: "set them for me" }).click();
  await expect(tryBox.locator(".chain .dev.off")).toHaveCount(0);
  const after = await level();
  expect(after).toBeLessThan(before - 20);
  await expect(tryBox.locator(".try-status")).toContainText("this step is ticked");
  // back to the start: the effects are off again and the level returns
  await tryBox.getByRole("radio", { name: "Before" }).click();
  const again = await level();
  expect(Math.abs(again - before)).toBeLessThan(1.5);
  await tryBox.getByRole("button", { name: "Save the effects for the Studio" }).click();
  expect(await page.evaluate(() => Object.keys(localStorage).some((k) => (localStorage.getItem(k) ?? "").includes("Quieter through an effect") && k.includes("chain")))).toBe(true);
  expect(errors).toEqual([]);
});

test("an ordinary answer on the Ask tab can be tried on the practice synth", async ({ page }) => {
  const errors = watchErrors(page);
  let sent: { step?: string; text?: string } = {};
  await page.route("**/api/ask", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ covered: true, segments: [{ text: "Switch the filter on and bring the cutoff down to take the top off the sound.", sources: [1] }], sources: [{ n: 1, id: "b#1", source: "A book", section: "Filters", page: 1, quotes: ["The filter removes the top."], images: [] }] }) }));
  await page.route("**/api/walk", async (r) => { const b = r.request().postDataJSON() as { kind: string; step?: string; text?: string }; if (b.kind === "try") sent = b; await r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(b.kind === "try" ? tryReply : { walks: [], database: false }) }); });
  await page.goto("/");
  await page.getByRole("tab", { name: "Ask the guide" }).click();
  await page.getByLabel("Your question").fill("how do I make a saw wave sound darker");
  await page.keyboard.press("Enter");
  await expect(page.getByText("take the top off the sound")).toBeVisible();
  await page.getByRole("button", { name: "Try it here" }).click();
  const tryBox = page.locator("section.try");
  await expect(tryBox).toContainText("A closing filter");
  expect(sent.text).toContain("bring the cutoff down");
  await tryBox.getByRole("button", { name: "▶ After" }).click();
  await tryBox.getByRole("button", { name: "Open the instrument" }).click();
  // the live picture for a filter step is the filter's curve
  await expect(tryBox.locator("figure.view.curve canvas").first()).toBeVisible();
  await expect(tryBox.locator(".try-status")).toContainText("0 of 1 settings are there");
  expect(errors).toEqual([]);
});
