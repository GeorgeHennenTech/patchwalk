// Browser side of "Ask the guide". Sends the question (and optionally what the learner is looking at).
import { loadPrefs } from "./prefs";
import type { Style } from "../library/answer";
import { guideHeaders } from "./me";
import { readStreamed } from "../library/stream";
import { answerText, MAX_HISTORY_ANSWER, MAX_HISTORY_TURNS, type AskResponse } from "../library/answer";

export type AskOutcome = { kind: "ok"; answer: AskResponse } | { kind: "unavailable"; message: string };

export interface Turn { question: string; outcome?: AskOutcome; /** The answer so far, while it is being written. Never kept. */ draft?: string; /** Shown from this device's memory, not asked again. */ remembered?: boolean }
/** The last few finished turns, as the plain text sent back with a follow-up question. */
export const historyOf = (turns: Turn[]) => turns.filter((t) => t.outcome?.kind === "ok").slice(-MAX_HISTORY_TURNS)
  .map((t) => ({ question: t.question, answer: answerText((t.outcome as { answer: AskResponse }).answer).slice(0, MAX_HISTORY_ANSWER) }));

export async function askGuide(question: string, context?: string, fetchImpl: typeof fetch = fetch, history?: { question: string; answer: string }[], fresh = false, /** given the words as they are written, to show a draft */ onText?: (delta: string) => void, /** the same question in another form */ style?: Style): Promise<AskOutcome> {
  const goal = loadPrefs().goal;
  let res: Response;
  try {
    res = await fetchImpl("/api/ask", { method: "POST", headers: guideHeaders(), body: JSON.stringify({ question, context, ...(history?.length ? { history } : {}), ...(fresh ? { fresh: true } : {}), ...(onText ? { stream: true } : {}), ...(goal ? { goal } : {}), ...(style ? { style } : {}) }) });
  } catch {
    return { kind: "unavailable", message: "Could not reach the guide." };
  }
  const end = await readStreamed(res, onText), body = end?.body as (AskResponse & { message?: string }) | undefined;
  if (!end || end.status < 200 || end.status >= 300 || !body) return { kind: "unavailable", message: body?.message ?? (end ? `The guide returned an error (${end.status}).` : "The guide's reply was cut off. Ask again.") };
  return { kind: "ok", answer: body };
}
