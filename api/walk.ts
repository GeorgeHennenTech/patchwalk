// "Walk me through it": plans a step-by-step walkthrough for a how-to question and writes its steps one at a
// time, each from the library passages found for that step. The browser asks for the outline first, then for
// each step as the learner reaches it, so a step that is never opened is never paid for. Same password and
// who-pays rules as the rest of the guide.
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { accountOf, isOwner, payer, tokenOf } from "../src/store/accounts.js";
import { listWalks, openWalk, removeWalk, saveDraw, savePlan, saveStep } from "../src/store/walks.js";
import { gate } from "../src/lesson/auth.js";
import { kvFromEnv } from "../src/store/kv.js";
import { ownKey, recallShared, rememberShared, walkKey } from "../src/store/shared.js";
import { search, type Index } from "../src/library/search.js";
import { CARDS_SYSTEM, CardsModelSchema, cleanCards, makePlan, PLAIN_SYSTEM, PLAN_SYSTEM, PlanModelSchema, withPref, STEP_SYSTEM, stepForDrawing, stepPrompt, stepSearch, WalkRequestSchema, writeStep, type Plan, type PlanCall, type StepBody, type StepCall } from "../src/library/walk.js";
import { streamed, type Finished } from "../src/library/stream.js";
import { cleanDrawing, DRAW_SYSTEM, DrawModelSchema, type Drawing } from "../src/library/draw.js";
import { TRY_SYSTEM, TryModelSchema } from "../src/library/tryit.js";
import { libraryVersion, loadLibrary } from "./_library.js";

const MODEL = "claude-opus-5-5";
/** Passages read to plan the outline, and passages given to each step. */
const PLAN_PASSAGES = 10, STEP_PASSAGES = 5;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const titleOf = (p: { source: string; page?: number; section: string }) => (p.page ? `${p.source}, page ${p.page} (${p.section})` : `${p.source}: ${p.section}`);

export async function POST(request: Request): Promise<Response> {
  const access = gate(request.headers.get("authorization"), { APP_PASSWORD: process.env.APP_PASSWORD, VERCEL: process.env.VERCEL });
  if (access === "locked") return json(503, { error: "locked", message: "This site is locked: APP_PASSWORD is not set on the server." });
  if (access === "denied") return json(401, { error: "unauthorized", message: "Password required." });
  const raw = await request.text();
  if (raw.length > 24_000) return json(413, { error: "too-large", message: "Request is too long." });
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return json(400, { error: "bad-json", message: "Request body is not JSON." }); }
  const parsed = WalkRequestSchema.safeParse(body);
  if (!parsed.success) return json(400, { error: "bad-request", message: "Ask a how-to question between 3 and 600 characters." });
  const req = parsed.data;
  const kv = kvFromEnv();

  // The shared library: reading it costs nothing, so it needs only a signed-in person, not a key.
  if (req.kind === "list" || req.kind === "open" || req.kind === "remove") {
    if (!kv) return json(200, req.kind === "list" ? { walks: [], database: false } : { error: "no-database", message: "This site has no database, so there is no shared library." });
    try {
      const me = await accountOf(kv, tokenOf(request.headers));
      if (!me) return json(401, { error: "signed-out", message: "Sign in first (reload the page)." });
      const owner = isOwner(me, process.env.OWNER_EMAIL);
      if (req.kind === "list") return json(200, { walks: await listWalks(kv), database: true, owner });
      if (req.kind === "open") { const walk = await openWalk(kv, req.id); return walk ? json(200, walk) : json(404, { error: "gone", message: "That walkthrough is no longer in the library." }); }
      if (!owner) return json(403, { error: "owner-only", message: "Only the owner can remove a walkthrough from the library." });
      await removeWalk(kv, req.id);
      return json(200, { walks: await listWalks(kv), database: true, owner });
    } catch (e) { console.error(e); return json(502, { error: "database", message: "The site's database could not be reached. Try again." }); }
  }

  // A walkthrough made before the shared library existed, still held in someone's browser, is added to it
  // here. Nothing the browser sends is trusted as content: the outline must match the one this site made
  // for that question, and each step's words and drawing are taken from the site's own memory. No paid call.
  if (req.kind === "share") {
    if (!kv) return json(200, { shared: false, reason: "no-database" });
    try {
      const me = await accountOf(kv, tokenOf(request.headers));
      if (!me) return json(401, { error: "signed-out", message: "Sign in first (reload the page)." });
      loadLibrary();
      const known = await recallShared<Plan>(kv, walkKey(libraryVersion, req.question, "plan"));
      const matches = !!known?.covered && known.tool === req.tool && known.steps.length === req.steps.length && known.steps.every((s, i) => s.title === req.steps[i]!.title && s.find === req.steps[i]!.find && s.kind === req.steps[i]!.kind);
      if (!matches) return json(200, { shared: false, reason: "not-remembered" });
      const id = await savePlan(kv, req.question, known!, me.name);
      const had = await openWalk(kv, id);
      let written = 0;
      for (let i = 0; i < known!.steps.length; i++) {
        const step = known!.steps[i]!;
        if (had?.steps[i]?.body) { written++; continue; }
        const body = await recallShared<StepBody>(kv, walkKey(libraryVersion, req.question, `step ${i} of ${known!.steps.length}: ${step.title} | ${step.find} | ${step.kind} | ${known!.tool}`));
        if (!body || !Array.isArray(body.blocks) || !body.blocks.length) continue;
        if (await saveStep(kv, id, i, step, body)) written++;
        const drawing = await recallShared<Drawing>(kv, walkKey(libraryVersion, req.question, `draw: ${step.title} | ${stepForDrawing(body)}`));
        if (drawing && typeof drawing.kind === "string") await saveDraw(kv, id, step.title, drawing);
      }
      return json(200, { shared: true, id, written });
    } catch (e) { console.error(e); return json(502, { error: "database", message: "The site's database could not be reached. Try again." }); }
  }

  const own = ownKey(request.headers);
  // Only the owner's account may spend the site's key; anyone else must send a key of their own.
  const pays = await payer(kv, request.headers, own, process.env);
  if (!pays.ok) return json(pays.status, pays.body);
  if (req.kind === "step" && req.index >= req.steps.length) return json(400, { error: "bad-request", message: "That step is not in the walkthrough." });
  // Whatever is made is also put in the shared library, under the name of whoever asked. A database that fails here never stops the answer.
  const share = async <T,>(work: (store: NonNullable<typeof kv>) => Promise<T>): Promise<T | undefined> => { if (!kv) return undefined; try { return await work(kv); } catch (e) { console.error(e); return undefined; } };
  const asker = async () => (kv ? (await accountOf(kv, tokenOf(request.headers)))?.name ?? "someone" : "someone");

  let index: Index;
  try { index = loadLibrary(); } catch (e) { console.error(e); return json(500, { error: "no-library", message: "The library could not be loaded on the server." }); }
  const client = pays.key ? new Anthropic({ apiKey: pays.key }) : new Anthropic();

  try {
    if (req.kind === "plan") {
      // an outline already made for this question, by anyone using the site, is given again with no new call
      const key = walkKey(libraryVersion, req.question, "plan");
      if (!req.fresh) { const known = await recallShared<Plan>(kv, key); if (known?.covered) return json(200, { ...withPref(known, req.tools), remembered: true, id: await share(async (store) => savePlan(store, req.question, known, await asker())) }); }
      const call: PlanCall = async ({ question, passages }) => {
        const response = await client.messages.parse({
          model: MODEL,
          max_tokens: 4000,
          system: PLAN_SYSTEM,
          output_config: { effort: "medium", format: zodOutputFormat(PlanModelSchema) },
          messages: [{ role: "user", content: `Passages found in the library:\n\n${passages.map((p, i) => `[${i + 1}] ${titleOf(p)}\n${p.text}`).join("\n\n")}\n\nThe learner's question: ${question}` }],
        });
        if (response.stop_reason === "refusal") throw new Error("The model declined to plan this.");
        return response.parsed_output ?? undefined;
      };
      const made = await makePlan(req.question, search(index, req.question, PLAN_PASSAGES, { perPage: 1 }), call);
      // what is remembered and shared is the plan as planned; the learner's own tools narrow only their copy
      const plan = withPref(made, req.tools);
      if (made.covered) await rememberShared(kv, key, made);
      return json(200, plan.covered ? { ...plan, id: await share(async (store) => savePlan(store, req.question, made, await asker())) } : plan);
    }

    if (req.kind === "try") {
      // one call that only names settings of the practice synth for this step; the browser checks every one before loading it.
      // The catalogue is part of the key, so settings named for a doctored list are never given to an honest browser.
      const key = walkKey(libraryVersion, req.question, `try: ${req.step} | ${req.text} | ${req.catalogue}`);
      if (!req.fresh) { const known = await recallShared<Record<string, unknown>>(kv, key); if (known && typeof known.fits === "boolean") return json(200, { ...known, remembered: true }); }
      const response = await client.messages.parse({
        model: MODEL,
        max_tokens: 3000,
        system: TRY_SYSTEM,
        output_config: { effort: "medium", format: zodOutputFormat(TryModelSchema) },
        messages: [{ role: "user", content: `The practice synthesizer's settings:\n${req.catalogue}\n\nThe learner asked: ${req.question}\n\nThe step: ${req.step}\n\nThe step as written:\n${req.text}` }],
      });
      if (response.stop_reason === "refusal") return json(502, { error: "upstream", message: "The guide declined to set this up." });
      if (!response.parsed_output) return json(502, { error: "upstream", message: "The guide's reply could not be read. Try again." });
      await rememberShared(kv, key, response.parsed_output);
      return json(200, response.parsed_output);
    }

    if (req.kind === "cards") {
      const key = walkKey(libraryVersion, req.question, `cards: ${req.text}`);
      if (!req.fresh) { const known = await recallShared<{ cards: unknown[] }>(kv, key); if (known && Array.isArray(known.cards) && known.cards.length) return json(200, { ...known, remembered: true }); }
      const response = await client.messages.parse({
        model: MODEL,
        max_tokens: 3000,
        system: CARDS_SYSTEM,
        output_config: { effort: "medium", format: zodOutputFormat(CardsModelSchema) },
        messages: [{ role: "user", content: `The learner asked: ${req.question}\n\nThe walkthrough as written:\n\n${req.text}` }],
      });
      if (response.stop_reason === "refusal") return json(502, { error: "upstream", message: "The guide declined to write cards for this." });
      const cards = cleanCards(response.parsed_output, (req.text.match(/^Step \d+:/gm) ?? []).length);
      if (!cards.length) return json(502, { error: "upstream", message: "The guide's reply could not be read. Try again." });
      await rememberShared(kv, key, { cards });
      return json(200, { cards });
    }

    if (req.kind === "plain") {
      // a few highlighted words in everyday terms. The guide's own comparison, never a book's, and the page says so. Not kept.
      const response = await client.messages.create({
        model: MODEL,
        max_tokens: 600,
        system: PLAIN_SYSTEM,
        output_config: { effort: "low" },
        messages: [{ role: "user", content: `The subject: ${req.about || "sound and music-making"}\n\nThe highlighted words: ${req.words}` }],
      });
      if (response.stop_reason === "refusal") return json(502, { error: "upstream", message: "The guide declined to explain this." });
      const text = response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").replace(/[*#_`]/g, "").trim().slice(0, 900);
      if (!text) return json(502, { error: "upstream", message: "The guide's reply could not be read. Try again." });
      return json(200, { text });
    }

    if (req.kind === "draw") {
      // one call that only chooses a drawing and its settings; the app draws it. A drawing already chosen for this step is given again.
      const key = walkKey(libraryVersion, req.question, `draw: ${req.step} | ${req.text}`);
      if (!req.fresh) { const known = await recallShared<Drawing>(kv, key); if (known && typeof known.kind === "string") { if (req.id) await share((store) => saveDraw(store, req.id!, req.step, known)); return json(200, { ...known, remembered: true }); } }
      const response = await client.messages.parse({
        model: MODEL,
        max_tokens: 3000,
        system: DRAW_SYSTEM,
        output_config: { effort: "medium", format: zodOutputFormat(DrawModelSchema) },
        messages: [{ role: "user", content: `The learner asked: ${req.question}\n\nThe step: ${req.step}\n\nThe step as written:\n${req.text}` }],
      });
      if (response.stop_reason === "refusal") return json(502, { error: "upstream", message: "The guide declined to choose a drawing." });
      if (!response.parsed_output) return json(502, { error: "upstream", message: "The guide's reply could not be read. Try again." });
      const drawing = cleanDrawing(response.parsed_output);
      await rememberShared(kv, key, drawing);
      if (req.id) await share((store) => saveDraw(store, req.id!, req.step, drawing));
      return json(200, drawing);
    }

    const step = req.steps[req.index]!;
    const stepReq = req;
    // a step written towards the learner's own goal is theirs alone: it has its own place in memory and is not put in the shared library
    const goal = req.goal?.trim() || undefined;
    const key = walkKey(libraryVersion, req.question, `step ${req.index} of ${req.steps.length}: ${step.title} | ${step.find} | ${step.kind} | ${req.tool}${goal ? ` | goal: ${goal}` : ""}`);
    if (!req.fresh) { const known = await recallShared<StepBody>(kv, key); if (known && Array.isArray(known.blocks) && known.blocks.length) { if (req.id && !goal) await share((store) => saveStep(store, req.id!, req.index, step, known)); return json(200, { ...known, remembered: true }); } }
    const call: StepCall = async ({ prompt, passages, onText }) => {
      const writing = client.messages.stream({
        model: MODEL,
        max_tokens: 8000,
        system: [{ type: "text", text: STEP_SYSTEM, cache_control: { type: "ephemeral" } }],
        output_config: { effort: "medium" },
        messages: [{
          role: "user",
          content: [
            ...passages.map((p) => ({ type: "document" as const, source: { type: "text" as const, media_type: "text/plain" as const, data: p.text }, title: titleOf(p), citations: { enabled: true } })),
            { type: "text" as const, text: prompt },
          ],
        }],
      });
      if (onText) writing.on("text", onText);
      const response = await writing.finalMessage();
      if (response.stop_reason === "refusal") throw new Error("The model declined to write this step.");
      return response.content.flatMap((block) =>
        block.type === "text"
          ? [{ text: block.text, citations: (block.citations ?? []).flatMap((c) => ("document_index" in c ? [{ passageIndex: c.document_index, quote: c.cited_text }] : [])) }]
          : [],
      );
    };
    // The paid work for a step, the same whether its words are sent as they are written or all at once.
    const work = async (onText?: (delta: string) => void): Promise<Finished> => {
      try {
        const { query, only } = stepSearch(stepReq.question, stepReq, stepReq.index);
        const written = await writeStep(stepPrompt(stepReq.question, stepReq, stepReq.index, goal), search(index, query, STEP_PASSAGES, { only, perPage: 2 }), call, onText);
        if (written.blocks.length) await rememberShared(kv, key, written);
        if (written.blocks.length && stepReq.id && !goal) await share((store) => saveStep(store, stepReq.id!, stepReq.index, step, written));
        return { status: 200, body: written };
      } catch (e) { return failure(e); }
    };
    if (stepReq.stream) return streamed(work);
    const done = await work();
    return json(done.status, done.body);
  } catch (e) {
    const f = failure(e);
    return json(f.status, f.body);
  }
}

/** What to tell the asker when the call to Claude fails. */
function failure(e: unknown): Finished {
  if (e instanceof Anthropic.AuthenticationError) return { status: 503, body: { error: "not-configured", message: "The server's API key was rejected." } };
  if (e instanceof Anthropic.RateLimitError) return { status: 429, body: { error: "rate-limited", message: "The guide is busy. Try again shortly." } };
  if (e instanceof Anthropic.APIError) return { status: 502, body: { error: "upstream", message: `The Claude API returned an error (${e.status ?? "no status"}).` } };
  console.error(e);
  return { status: 502, body: { error: "upstream", message: e instanceof Error ? e.message : "The guide failed." } };
}
