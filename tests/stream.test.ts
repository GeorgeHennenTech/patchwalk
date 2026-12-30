import { describe, expect, it } from "vitest";
import { draftShown, readStreamed, streamed, STREAM_TYPE } from "../src/library/stream";
import { answerQuestion, NOT_COVERED } from "../src/library/answer";
import { draftBlocks, writeStep } from "../src/library/walk";
import type { Hit } from "../src/library/search";

const hit: Hit = { score: 9, passage: { id: "book#1", source: "Book", section: "One", page: 1, text: "Cutoff sets where the filter starts." } };

describe("answers that appear as they are written", () => {
  it("sends the words in order and the finished body last", async () => {
    const res = streamed(async (send) => { send("Short "); send(""); send("answer"); return { status: 200, body: { covered: true } }; });
    expect(res.headers.get("content-type")).toBe(STREAM_TYPE);
    const got: string[] = [];
    expect(await readStreamed(res, (d) => got.push(d))).toEqual({ status: 200, body: { covered: true } });
    expect(got).toEqual(["Short ", "answer"]);
  });
  it("carries an error status in the last line, and turns a crash into a 502", async () => {
    expect(await readStreamed(streamed(async () => ({ status: 429, body: { message: "busy" } })))).toEqual({ status: 429, body: { message: "busy" } });
    const crashed = await readStreamed(streamed(async () => { throw new Error("boom"); }));
    expect(crashed?.status).toBe(502);
  });
  it("reads an ordinary JSON reply as it is", async () => {
    const plainRes = new Response(JSON.stringify({ message: "Password required." }), { status: 401, headers: { "content-type": "application/json" } });
    expect(await readStreamed(plainRes)).toEqual({ status: 401, body: { message: "Password required." } });
  });
  it("puts lines back together when they arrive in broken pieces", async () => {
    const whole = `{"t":"text","d":"one"}\n{"t":"text","d":"twö"}\n{"t":"done","status":200,"body":{"ok":true}}\n`, bytes = new TextEncoder().encode(whole);
    const body = new ReadableStream<Uint8Array>({ start(c) { for (let i = 0; i < bytes.length; i += 7) c.enqueue(bytes.slice(i, i + 7)); c.close(); } });
    const got: string[] = [];
    expect(await readStreamed(new Response(body, { headers: { "content-type": STREAM_TYPE } }), (d) => got.push(d))).toEqual({ status: 200, body: { ok: true } });
    expect(got).toEqual(["one", "twö"]);
  });
  it("treats a stream that stops before its last line as a failure", async () => {
    const body = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new TextEncoder().encode(`{"t":"text","d":"half"}\n`)); c.close(); } });
    expect(await readStreamed(new Response(body, { headers: { "content-type": STREAM_TYPE } }))).toBeUndefined();
  });
  it("never shows the 'not in the library' word, whole or in part", () => {
    for (let i = 1; i <= NOT_COVERED.length; i++) expect(draftShown(NOT_COVERED.slice(0, i), NOT_COVERED)).toBe("");
    expect(draftShown(` ${NOT_COVERED}\n`, NOT_COVERED)).toBe("");
    expect(draftShown("Not every filter", NOT_COVERED)).toBe("Not every filter");
    expect(draftShown("", NOT_COVERED)).toBe("");
  });
  it("hands the model's words on while the finished answer stays the same", async () => {
    const seen: string[] = [];
    const model = async ({ onText }: { onText?: (d: string) => void }) => { onText?.("Cutoff "); onText?.("sets it."); return [{ text: "Cutoff sets it.", citations: [{ passageIndex: 0, quote: "Cutoff sets where the filter starts." }] }]; };
    const watched = await answerQuestion({ question: "what is cutoff" }, [hit], model, (d) => seen.push(d));
    const unwatched = await answerQuestion({ question: "what is cutoff" }, [hit], model);
    expect(seen.join("")).toBe("Cutoff sets it.");
    expect(watched).toEqual(unwatched);
    expect(watched.sources[0]?.page).toBe(1);
  });
  it("does the same for a walkthrough step", async () => {
    const seen: string[] = [];
    const body = await writeStep("write it", [hit], async ({ onText }) => { onText?.("DO: Turn the cutoff."); return [{ text: "DO: Turn the cutoff.", citations: [] }]; }, (d) => seen.push(d));
    expect(seen).toEqual(["DO: Turn the cutoff."]);
    expect(body.blocks[0]?.kind).toBe("do");
  });
  it("lays a half-written step out under its labels, holding back a label still being typed", () => {
    expect(draftBlocks("DO: Turn the cutoff down.\n\nTEXT: The manual says the filter\n\nSYNTH")).toEqual([
      { kind: "do", text: "Turn the cutoff down." },
      { kind: "text", text: "The manual says the filter" },
    ]);
    expect(draftBlocks("RECIPE: 1. Open the filter.\n\n2. Turn CUTOFF.")).toEqual([{ kind: "recipe", text: "1. Open the filter." }, { kind: "recipe", text: "2. Turn CUTOFF." }]);
    expect(draftBlocks("DO")).toEqual([]);
  });
});
