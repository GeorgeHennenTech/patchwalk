// Browser side of "Walk me through it": asks for a walkthrough's outline, then for each step as the learner
// reaches it, and keeps walkthroughs in this browser so one that was paid for is there next time, with the
// steps already read and the ticks already made.
import { guideHeaders } from "./me";
import { readStreamed } from "../library/stream";
import type { Drawing } from "../library/draw";
import type { Thread } from "./threads";
import { loadPrefs } from "./prefs";
import { cleanTry, type TrySet, type TrySpec } from "../library/tryit";
import { walkForCards, type Card } from "../library/walk";
import { MAX_DRAW_TEXT, SHARED_ID, stepForDrawing, type Plan, type PlanStep, type StepBody, type Tool } from "../library/walk";

export type WalkOutcome<T> = { kind: "ok"; value: T } | { kind: "unavailable"; message: string };

async function post<T>(body: unknown, fetchImpl: typeof fetch, onText?: (delta: string) => void): Promise<WalkOutcome<T>> {
  let res: Response;
  try { res = await fetchImpl("/api/walk", { method: "POST", headers: guideHeaders(), body: JSON.stringify(body) }); } catch { return { kind: "unavailable", message: "Could not reach the guide." }; }
  const end = await readStreamed(res, onText), data = end?.body as (T & { message?: string }) | undefined;
  if (!end || end.status < 200 || end.status >= 300 || !data) return { kind: "unavailable", message: data?.message ?? (end ? `The guide returned an error (${end.status}).` : "The guide's reply was cut off. Try again.") };
  return { kind: "ok", value: data };
}
export const planWalk = (question: string, fresh = false, fetchImpl: typeof fetch = fetch) => { const tools = loadPrefs().tools; return post<Plan>({ kind: "plan", question, ...(tools !== "both" ? { tools } : {}), ...(fresh ? { fresh: true } : {}) }, fetchImpl); };
export const walkStep = (walk: Pick<Walk, "question" | "title" | "tool" | "steps" | "own"> & { id?: string }, index: number, fresh = false, fetchImpl: typeof fetch = fetch, onText?: (delta: string) => void, goal = loadPrefs().goal) =>
  post<StepBody>({ ...(goal ? { goal } : {}), kind: "step", ...(onText ? { stream: true } : {}), question: walk.question, title: walk.title, tool: walk.tool, steps: walk.steps.map(({ title, find, kind }) => ({ title, find, kind })), index, ...(walk.own ? {} : shared(walk.id)), ...(fresh ? { fresh: true } : {}) }, fetchImpl, onText);
/**
 * The same step asked for twice at once (the page drew itself again, or the learner left and came straight
 * back) is one request, not two: a step is a paid call, so it must never be sent twice for nothing.
 */
const writing = new Map<string, { made: Promise<WalkOutcome<StepBody>>; draft: string; watching: Set<(draft: string) => void> }>();
/** `onDraft` is given the step so far each time more of it is written; whoever asks second sees the same draft. */
export function walkStepOnce(walk: Parameters<typeof walkStep>[0] & { id: string }, index: number, fetchImpl: typeof fetch = fetch, onDraft?: (draft: string) => void): Promise<WalkOutcome<StepBody>> {
  const key = `${walk.id}:${index}:${walk.steps[index]?.title ?? ""}`, going = writing.get(key);
  if (going) { if (onDraft) { going.watching.add(onDraft); if (going.draft) onDraft(going.draft); } return going.made; }
  const entry = { made: undefined as unknown as Promise<WalkOutcome<StepBody>>, draft: "", watching: new Set<(draft: string) => void>(onDraft ? [onDraft] : []) };
  entry.made = walkStep(walk, index, false, fetchImpl, (d) => { entry.draft += d; entry.watching.forEach((w) => w(entry.draft)); }).finally(() => writing.delete(key));
  writing.set(key, entry);
  return entry.made;
}
/** A walkthrough that is in the shared library says so, so what is written for it is kept there for everyone. */
const shared = (id: string | undefined) => (id && SHARED_ID.test(id) ? { id } : {});

/** Ask the guide to choose a drawing for a step that has been written. One paid call; the app does the drawing. */
export const drawStep = (question: string, step: string, body: StepBody, fresh = false, fetchImpl: typeof fetch = fetch, id?: string) =>
  post<Drawing>({ kind: "draw", question, step, text: stepForDrawing(body), ...shared(id), ...(fresh ? { fresh: true } : {}) }, fetchImpl);

/**
 * "Try it here": ask the guide to name practice-synth settings for a written step. One paid call. What comes
 * back is checked against the synth's own list (`specs`, `fresh`) before it is returned; nothing unchecked is kept.
 */
export async function tryStep(question: string, step: string, body: StepBody | string, catalogue: string, specs: Record<string, TrySpec | undefined>, fresh: Record<string, unknown>, again = false, fetchImpl: typeof fetch = fetch): Promise<WalkOutcome<TrySet>> {
  const out = await post<Record<string, unknown>>({ kind: "try", question, step, text: typeof body === "string" ? body.slice(0, MAX_DRAW_TEXT) : stepForDrawing(body), catalogue, ...(again ? { fresh: true } : {}) }, fetchImpl);
  if (out.kind === "unavailable") return out;
  return { kind: "ok", value: { ...cleanTry(out.value, specs, fresh), ...(out.value.remembered === true ? { remembered: true } : {}) } };
}
/** Flashcards from a walkthrough's written steps. One paid call. */
export const cardsFor = (walk: Pick<Walk, "question" | "steps">, again = false, fetchImpl: typeof fetch = fetch) =>
  post<{ cards: Card[]; remembered?: boolean }>({ kind: "cards", question: walk.question, text: walkForCards(walk.steps), ...(again ? { fresh: true } : {}) }, fetchImpl);
/** Highlighted words in everyday terms, for the margin. One small paid call; the guide's own comparison, never a book's. */
export const plainWords = (words: string, about: string, fetchImpl: typeof fetch = fetch) => post<{ text: string }>({ kind: "plain", words: words.slice(0, 600), about: about.slice(0, 200) }, fetchImpl);

/** A note in the margin: highlighted words explained in everyday terms. */
export interface MarginNote { id: string; step: number; quote: string; text: string }
export const MAX_MARGIN = 40;

/** One step of a saved walkthrough: the plan's step, what the guide wrote for it once opened, and the learner's tick. */
export interface WalkStep extends PlanStep { body?: StepBody; done?: boolean; /** The drawing chosen for this step, once asked for. */ draw?: Drawing; /** Settings for the practice synth, once asked for, already checked. */ try?: TrySet; /** The learner's own note on this step. */ note?: string }
export interface Walk { id: string; question: string; title: string; tool: Tool; steps: WalkStep[]; at: number; savedAt: string; /** The learner's own side threads: questions asked about highlighted words. Kept in this browser, never shared. */ threads?: Thread[]; /** Why it is worth knowing, in one line. */ why?: string; /** Written for this learner's own tools or goal, so its steps are not put in the shared library. */ own?: boolean; /** Margin notes: highlighted words in everyday terms. The learner's own. */ margin?: MarginNote[] }

const KEY = "patchwalk.walks.v1";
export const MAX_WALKS = 30;
type Store = Pick<Storage, "getItem" | "setItem">;
const valid = (w: unknown): w is Walk => !!w && typeof w === "object" && typeof (w as Walk).id === "string" && typeof (w as Walk).question === "string" && Array.isArray((w as Walk).steps);

export function loadWalks(storage: Pick<Storage, "getItem"> | undefined = globalThis.localStorage): Walk[] {
  try { const raw = JSON.parse(storage?.getItem(KEY) ?? "[]") as unknown; return Array.isArray(raw) ? raw.filter(valid) : []; } catch { return []; }
}
export function newWalk(question: string, plan: Plan, now = new Date()): Walk {
  // a walkthrough in the shared library keeps the library's id, so this browser's copy and the shared one are the same walkthrough
  return { id: plan.id ?? `w${now.getTime().toString(36)}${Math.random().toString(36).slice(2, 6)}`, question, title: plan.title, ...(plan.why ? { why: plan.why } : {}), tool: plan.tool, steps: plan.steps.map((s) => ({ ...s })), at: 0, savedAt: now.toISOString() };
}
/** Keep a walkthrough, newest first; one with the same id is replaced. Returns the new list (unchanged if the browser will not store it). */
export function saveWalk(walk: Walk, now = new Date(), storage: Store | undefined = globalThis.localStorage): Walk[] {
  const walks = [{ ...walk, savedAt: now.toISOString() }, ...loadWalks(storage).filter((w) => w.id !== walk.id)].slice(0, MAX_WALKS);
  try { storage?.setItem(KEY, JSON.stringify(walks)); } catch { /* not kept */ }
  return walks;
}
export function deleteWalk(id: string, storage: Store | undefined = globalThis.localStorage): Walk[] {
  const walks = loadWalks(storage).filter((w) => w.id !== id);
  try { storage?.setItem(KEY, JSON.stringify(walks)); } catch { /* not kept */ }
  return walks;
}
/** How many of a walkthrough's steps have been ticked. */
export const doneCount = (w: Walk) => w.steps.filter((s) => s.done).length;

/** One line of the shared library's list. */
export interface SharedSummary { id: string; question: string; title: string; tool: Tool; steps: number; written: number; drawn: number; by: string; at: string; updated: string }
export interface SharedList { walks: SharedSummary[]; /** false when the site has no database, so nothing can be shared */ database: boolean; owner?: boolean }
interface SharedDoc { id: string; question: string; title: string; tool: Tool; steps: WalkStep[]; by: string; at: string; updated: string }
export const listShared = (fetchImpl: typeof fetch = fetch) => post<SharedList>({ kind: "list" }, fetchImpl);
export const removeShared = (id: string, fetchImpl: typeof fetch = fetch) => post<SharedList>({ kind: "remove", id }, fetchImpl);
/**
 * Open a walkthrough from the shared library. Everything written for it comes along; if this browser already
 * has the same walkthrough, the place and the ticks are this browser's, and anything it holds that the
 * library does not is kept too.
 */
export async function openShared(id: string, mine: Walk[] = loadWalks(), fetchImpl: typeof fetch = fetch): Promise<WalkOutcome<Walk>> {
  const out = await post<SharedDoc>({ kind: "open", id }, fetchImpl);
  if (out.kind === "unavailable") return out;
  return { kind: "ok", value: joinShared(out.value, mine.find((w) => w.id === id)) };
}
export function joinShared(doc: SharedDoc, local?: Walk): Walk {
  const sameSteps = !!local && local.steps.length === doc.steps.length && local.steps.every((s, i) => s.title === doc.steps[i]!.title);
  return {
    id: doc.id, question: doc.question, title: doc.title, tool: doc.tool, savedAt: doc.updated,
    // side threads are the learner's own and hang off the steps, so they come along only while the steps are the same
    ...(sameSteps && local!.threads?.length ? { threads: local!.threads } : {}),
    ...(sameSteps && local!.margin?.length ? { margin: local!.margin } : {}),
    ...(local?.why ? { why: local.why } : {}),
    at: sameSteps ? Math.min(local!.at, doc.steps.length - 1) : 0,
    steps: doc.steps.map((s, i) => { const l = sameSteps ? local!.steps[i]! : undefined; return { title: s.title, find: s.find, kind: s.kind, ...(s.body ?? l?.body ? { body: s.body ?? l!.body } : {}), ...(s.draw ?? l?.draw ? { draw: s.draw ?? l!.draw } : {}), ...(l?.try ? { try: l.try } : {}), ...(l?.note ? { note: l.note } : {}), ...(l?.done ? { done: true } : {}) }; }),
  };
}

/**
 * Walkthroughs made before the shared library existed live only in the browser that made them. This offers
 * each of them to the library, once. The server takes the words from its own memory of what it wrote (it
 * never trusts a browser's copy), so nothing is paid for. One that is taken in gets the library's id, and
 * keeps this browser's place and ticks. Returns how many were added.
 */
export async function shareLocal(storage: Store | undefined = globalThis.localStorage, fetchImpl: typeof fetch = fetch): Promise<number> {
  let tried: string[] = [];
  try { tried = JSON.parse(storage?.getItem(TRIED) ?? "[]") as string[]; } catch { /* start again */ }
  let added = 0;
  for (const w of loadWalks(storage).filter((x) => !SHARED_ID.test(x.id) && !tried.includes(x.id))) {
    const out = await post<{ shared: boolean; id?: string; reason?: string }>({ kind: "share", question: w.question, title: w.title, tool: w.tool, steps: w.steps.map(({ title, find, kind }) => ({ title, find, kind })) }, fetchImpl);
    if (out.kind === "unavailable") continue;                 // signed out, or the database is down: try again another time
    if (out.value.reason === "no-database") return added;
    if (out.value.shared && out.value.id) {
      const walks = loadWalks(storage).filter((x) => x.id !== out.value.id).map((x) => (x.id === w.id ? { ...x, id: out.value.id! } : x));
      try { storage?.setItem(KEY, JSON.stringify(walks)); } catch { /* not kept */ }
      added++;
    } else tried.push(w.id);                                  // the site no longer remembers writing it: do not keep asking
  }
  try { storage?.setItem(TRIED, JSON.stringify(tried.slice(-100))); } catch { /* not kept */ }
  return added;
}
const TRIED = "patchwalk.walks.offered.v1";

/** Ways to order the walkthroughs kept in this browser. */
export const WALK_SORTS = [["recent", "Newest first"], ["title", "By name"], ["tool", "By tool"], ["left", "Unfinished first"], ["threads", "Most side questions"]] as const;
export type WalkSort = (typeof WALK_SORTS)[number][0];
/** The saved walkthroughs that match the words typed (title, question or tool), in the order asked for. */
export function sortWalks(walks: readonly Walk[], by: WalkSort, find = ""): Walk[] {
  const words = find.toLowerCase().split(/\s+/).filter(Boolean);
  const kept = walks.filter((w) => { const hay = `${w.title} ${w.question} ${w.tool}`.toLowerCase(); return words.every((x) => hay.includes(x)); });
  const share = (w: Walk) => (w.steps.length ? doneCount(w) / w.steps.length : 1), newest = (a: Walk, b: Walk) => b.savedAt.localeCompare(a.savedAt), name = (a: Walk, b: Walk) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" });
  const order: Record<WalkSort, (a: Walk, b: Walk) => number> = {
    recent: newest, title: name,
    tool: (a, b) => a.tool.localeCompare(b.tool) || name(a, b),
    left: (a, b) => share(a) - share(b) || newest(a, b),
    threads: (a, b) => (b.threads?.length ?? 0) - (a.threads?.length ?? 0) || newest(a, b),
  };
  return [...kept].sort(order[by]);
}
