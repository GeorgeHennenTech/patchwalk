// What the guide is told about the learner, kept in this browser: what they are working towards right now
// (answers lean towards it until it is cleared) and which tools they use (a walkthrough's recipe is written
// for those). Neither is sent anywhere but with a question to the guide.
import { PREFS, type ToolPref } from "../library/walk";

export interface GuidePrefs { goal: string; tools: ToolPref; /** margin notes folded away */ notesShut: boolean }
const KEY = "patchwalk.guideprefs.v1";
const FRESH: GuidePrefs = { goal: "", tools: "both", notesShut: false };
type Store = Pick<Storage, "getItem" | "setItem">;
const local = (): Store | undefined => { try { return globalThis.localStorage; } catch { return undefined; } };

export function loadPrefs(storage: Pick<Storage, "getItem"> | undefined = local()): GuidePrefs {
  try {
    const v = JSON.parse(storage?.getItem(KEY) ?? "{}") as Partial<GuidePrefs>;
    return { goal: typeof v.goal === "string" ? v.goal.trim().slice(0, 200) : "", tools: PREFS.includes(v.tools as ToolPref) ? (v.tools as ToolPref) : "both", notesShut: v.notesShut === true };
  } catch { return { ...FRESH }; }
}
export function savePrefs(change: Partial<GuidePrefs>, storage: Store | undefined = local()): GuidePrefs {
  const next = { ...loadPrefs(storage), ...change };
  next.goal = next.goal.trim().slice(0, 200);
  try { storage?.setItem(KEY, JSON.stringify(next)); } catch { /* not remembered */ }
  return next;
}
export const TOOL_PREF_NAMES: Record<ToolPref, string> = { both: "Serum 2 and Ableton Live", serum: "Serum 2 only", ableton: "Ableton Live only" };

/**
 * A question too short to answer well. The guide is not asked: the page offers ways to finish the question
 * instead, each a full question the learner can pick. Decided by code, so it costs nothing.
 */
export function vague(question: string): string[] | undefined {
  const q = question.trim().replace(/[?.!]+$/, ""), words = q.split(/\s+/).filter(Boolean);
  if (!q || words.length > 3) return undefined;
  if (/^(how|why|what|when|where|which|who|can|does|do|is|are|should)\b/i.test(q) && words.length > 2) return undefined;
  const topic = q.replace(/^(a|an|the)\s+/i, "");
  return [`What is ${topic}, and what does it do to a sound?`, `How do I set up ${topic}, step by step?`, `When would I use ${topic}, and when not?`, `What goes wrong with ${topic} most often?`];
}
