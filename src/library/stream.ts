// Answers that appear as they are written. A reply that streams is a run of lines, each one JSON: any number
// of {"t":"text","d":"…"} (the next few words), then one {"t":"done","status":…,"body":…} carrying exactly
// what the same request would have returned without streaming. The words that arrive first are a draft for
// the eye only: what is kept, cited and stored is always the finished body, checked by code as before.
export type StreamLine = { t: "text"; d: string } | { t: "done"; status: number; body: unknown };
export const STREAM_TYPE = "application/x-ndjson";
export interface Finished { status: number; body: unknown }

/** Server side: runs the work, sending its words as they come and its result last. A crash becomes a 502. */
export function streamed(work: (send: (delta: string) => void) => Promise<Finished>): Response {
  const enc = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      const put = (line: StreamLine) => { if (!open) return; try { controller.enqueue(enc.encode(JSON.stringify(line) + "\n")); } catch { open = false; } };
      let end: Finished;
      try { end = await work((d) => { if (d) put({ t: "text", d }); }); }
      catch (e) { console.error(e); end = { status: 502, body: { error: "upstream", message: "The guide failed." } }; }
      put({ t: "done", ...end });
      try { controller.close(); } catch { /* the reader went away */ }
    },
  });
  return new Response(body, { status: 200, headers: { "content-type": STREAM_TYPE, "cache-control": "no-store, no-transform", "x-accel-buffering": "no" } });
}

/**
 * Browser side: reads a reply that may or may not be streamed. An ordinary JSON reply (an error, or an
 * answer given from memory) comes back as it is. A stream that ends without its last line is a failure.
 */
export async function readStreamed(res: Response, onText?: (delta: string) => void): Promise<Finished | undefined> {
  if (!(res.headers.get("content-type") ?? "").includes(STREAM_TYPE) || !res.body) {
    const body: unknown = await res.json().catch(() => undefined);
    return body === undefined ? undefined : { status: res.status, body };
  }
  const reader = res.body.getReader(), dec = new TextDecoder();
  let kept = "", end: Finished | undefined;
  const take = (line: string) => {
    if (!line.trim()) return;
    let l: StreamLine;
    try { l = JSON.parse(line) as StreamLine; } catch { return; }
    if (l.t === "text" && typeof l.d === "string") onText?.(l.d);
    else if (l.t === "done" && typeof l.status === "number") end = { status: l.status, body: l.body };
  };
  for (;;) {
    let chunk: ReadableStreamReadResult<Uint8Array>;
    try { chunk = await reader.read(); } catch { return undefined; }
    if (chunk.done) break;
    kept += dec.decode(chunk.value, { stream: true });
    const lines = kept.split("\n");
    kept = lines.pop() ?? "";
    lines.forEach(take);
  }
  take(kept + dec.decode());
  return end;
}

/**
 * What to show of a draft so far. The guide answers "not in the library" with one fixed word, which must
 * never flash on screen: while the draft could still turn out to be that word, nothing is shown.
 */
export function draftShown(draft: string, notCovered: string): string {
  const t = draft.trim();
  return !t || notCovered.startsWith(t) || t.includes(notCovered) ? "" : draft;
}
