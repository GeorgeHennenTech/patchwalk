// Checks that the guide's words appear as they are written, through the real endpoints and the real page,
// with a stand-in for Claude that writes slowly. Run: node scripts/checks/guide-stream.mjs
// (in the build session: PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers). No key and no paid call are involved.
import http from "node:http";
import { spawn } from "node:child_process";
import { chromium } from "playwright";

const ANSWER = ["Short answer: Drag the LFO's handle onto the knob.\n\n", "## How\n\n", "1. Find the LFO tab.\n", "2. Drag it onto ", "the knob you want to move.\n\n", "Side note: the depth can be changed afterwards.\n\n", "Go deeper: How do I change the depth? | What is a bipolar route?"];
const STEP = ["DO: Connect the LFO to the knob.\n\n", "TEXT: The manual says to drag ", "the LFO onto a control.\n\n", "RECIPE: 1. Click the LFO tab.\n", "2. Drag it to CUTOFF.\n\n", "SYNTH", "ESIS: The amount is my own choice."];
const GAP = 350;
let streams = 0;

// The stand-in: a streaming request gets its text in pieces, GAP ms apart, with one citation; anything else fails
// (the search's second look then falls back to the search's own order, as it is built to).
const fake = http.createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", async () => {
    const body = JSON.parse(raw || "{}");
    if (!body.stream) { res.writeHead(500, { "content-type": "application/json" }); res.end(JSON.stringify({ type: "error", error: { type: "api_error", message: "stand-in" } })); return; }
    streams++;
    const pieces = JSON.stringify(body.system ?? "").includes("ONE step") ? STEP : ANSWER;
    const doc = body.messages[0].content.find((c) => c.type === "document");
    const quote = doc.source.data.slice(0, 60);
    res.writeHead(200, { "content-type": "text/event-stream" });
    const ev = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
    ev("message_start", { message: { id: "msg_standin", type: "message", role: "assistant", model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } });
    ev("content_block_start", { index: 0, content_block: { type: "text", text: "", citations: [] } });
    ev("content_block_delta", { index: 0, delta: { type: "citations_delta", citation: { type: "char_location", cited_text: quote, document_index: 0, document_title: doc.title, start_char_index: 0, end_char_index: quote.length } } });
    for (const p of pieces) { await new Promise((r) => setTimeout(r, GAP)); ev("content_block_delta", { index: 0, delta: { type: "text_delta", text: p } }); }
    ev("content_block_stop", { index: 0 });
    ev("message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 9 } });
    ev("message_stop", {});
    res.end();
  });
});
await new Promise((r) => fake.listen(0, "127.0.0.1", r));
const PORT = 5197, env = { ...process.env, ANTHROPIC_BASE_URL: `http://127.0.0.1:${fake.address().port}`, ANTHROPIC_API_KEY: "stand-in", NO_PROXY: "127.0.0.1,localhost", no_proxy: "127.0.0.1,localhost", APP_PASSWORD: "", VERCEL: "", KV_REST_API_URL: "", UPSTASH_REDIS_REST_URL: "" };
const dev = spawn("node_modules/.bin/vite", ["--port", String(PORT), "--strictPort"], { env, stdio: "ignore", detached: true });
const fail = [];
const check = (ok, what) => { console.log(`${ok ? "ok  " : "FAIL"} ${what}`); if (!ok) fail.push(what); };
try {
  for (let i = 0; i < 80; i++) { try { if ((await fetch(`http://localhost:${PORT}/`)).ok) break; } catch { /* not up yet */ } await new Promise((r) => setTimeout(r, 250)); }
  const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 1400, height: 1100 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`http://localhost:${PORT}/`);
  await page.evaluate(() => localStorage.setItem("patchwalk.askmode.v1", "answer"));
  await page.reload();
  await page.getByRole("tab", { name: "Ask the guide" }).click();
  await page.getByLabel("Your question").fill("How do I assign an LFO to a knob in Serum?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();

  // watch the draft grow
  const lengths = [];
  let sawLabel = false, t0 = Date.now(), first;
  while (Date.now() - t0 < 20_000) {
    const d = page.locator(".turn .drafting");
    if (await d.count()) {
      const text = await d.locator(".answer-main").innerText();
      if (first === undefined) first = Date.now() - t0;
      lengths.push(text.length);
      if (/Short answer:|Go deeper:|##/.test(text)) sawLabel = true;
    } else if (await page.locator(".turn .sources-fold").count()) break;
    await page.waitForTimeout(120);
  }
  const grew = new Set(lengths).size;
  check(grew >= 4, `the answer's draft grew on screen in ${grew} different stages (first words after ${first} ms; the whole answer takes ${ANSWER.length * GAP} ms)`);
  check(!sawLabel, "the draft never showed the raw labels (Short answer:, ##, Go deeper:)");
  await page.locator(".turn .sources-fold").waitFor();
  check(await page.locator(".turn .drafting").count() === 0, "the draft went away when the answer was finished");
  check((await page.locator(".turn .answer-lead").innerText()).includes("Drag the LFO"), "the finished answer has its one-line lead");
  // the stand-in cites once for its whole reply, so the number lands on the last paragraph (the follow-up line); the source list is what shows it arrived
  check(await page.locator(".turn .sources li").count() === 1 && await page.locator(".turn .sources blockquote").count() === 1, "the finished answer lists its source with the quoted words");
  check(await page.locator(".turn .side-note").count() === 1, "the side note is set apart");
  check(await page.locator(".turn .answer-deeper button").count() === 2, "the follow-up questions are offered");

  // a walkthrough step
  const walk = { id: "w-check", question: "How do I assign an LFO to a knob in Serum?", title: "Assign an LFO", tool: "serum", at: 0, savedAt: new Date().toISOString(), steps: [{ title: "Assign the LFO to a knob", find: "assign LFO modulation drag knob", kind: "recipe" }] };
  await page.evaluate((w) => { localStorage.setItem("patchwalk.walks.v1", JSON.stringify([w])); localStorage.setItem("patchwalk.askmode.v1", "walk"); }, walk);
  await page.reload();
  await page.getByRole("tab", { name: "Ask the guide" }).click();
  await page.locator("details.saved-chats summary").click();
  await page.locator("details.saved-chats").getByRole("button", { name: "Assign an LFO", exact: true }).click();
  const stages = [];
  let rawLabel = false, half = false;
  t0 = Date.now();
  while (Date.now() - t0 < 20_000) {
    const d = page.locator(".walk-step .drafting");
    if (await d.count()) {
      const text = await d.innerText();
      stages.push(text.length);
      if (/\b(DO|TEXT|RECIPE|SYNTHESIS):/.test(text)) rawLabel = true;
      if (/SYNTH\s*$/m.test(text.replace(/Still writing[\s\S]*/, ""))) half = true;
    } else if (await page.locator(".walk-step [data-anchor=step]").count()) break;
    await page.waitForTimeout(120);
  }
  check(new Set(stages).size >= 4, `the step's draft grew on screen in ${new Set(stages).size} stages`);
  check(!rawLabel && !half, "the step's draft showed label names, never the raw or half-typed labels");
  await page.locator(".walk-step [data-anchor=step]").waitFor();
  check(await page.locator(".walk-step .walk-recipe").count() >= 1 && await page.locator(".walk-step .walk-synthesis").count() >= 1, "the finished step has its checked blocks");
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem("patchwalk.walks.v1"))[0].steps[0]);
  check(!!kept.body?.blocks?.length && !("draft" in kept), "the finished step was kept with the walkthrough, the draft was not");
  check(streams === 2, `two paid calls were made in all (${streams})`);
  check(errors.length === 0, `no page errors ${errors.join(" | ")}`);
  await browser.close();
} finally { try { process.kill(-dev.pid); } catch { dev.kill(); } fake.close(); }
console.log(fail.length ? `\n${fail.length} FAILED` : "\nall passed");
process.exit(fail.length ? 1 : 0);
