// Flashcards made from walkthroughs. Kept in this browser and, for a signed-in person, with their account.
// A card comes round again after a gap that grows each time it is known and shrinks when it is not; nothing
// is counted against anyone.
import type { Card } from "../library/walk";

export interface Flash extends Card { id: string; walk: string; walkId: string; /** 0 to 4: how many times in a row it was known */ box: number; /** ISO date it is next due */ due: string; /** ISO date it was last changed */ seen: string }
const KEY = "patchwalk.cards.v1";
export const MAX_FLASH = 400;
/** Days until a card returns, by how many times in a row it was known. */
export const CARD_GAPS = [0, 1, 3, 7, 21];
type Store = Pick<Storage, "getItem" | "setItem">;
const local = (): Store | undefined => { try { return globalThis.localStorage; } catch { return undefined; } };
const ok = (c: unknown): c is Flash => !!c && typeof c === "object" && typeof (c as Flash).id === "string" && typeof (c as Flash).front === "string" && typeof (c as Flash).back === "string" && typeof (c as Flash).due === "string";

export function loadCards(storage: Pick<Storage, "getItem"> | undefined = local()): Flash[] {
  try { const v = JSON.parse(storage?.getItem(KEY) ?? "[]") as unknown; return Array.isArray(v) ? v.filter(ok) : []; } catch { return []; }
}
export function replaceCards(cards: Flash[], storage: Store | undefined = local()): Flash[] {
  const kept = cards.filter(ok).slice(0, MAX_FLASH);
  try { storage?.setItem(KEY, JSON.stringify(kept)); } catch { /* not kept */ }
  return kept;
}
const idOf = (walkId: string, front: string) => { let h = 0; for (const ch of front) h = (h * 31 + ch.charCodeAt(0)) | 0; return `${walkId}:${(h >>> 0).toString(36)}`; };
/** Add a walkthrough's cards. A card already held (same walkthrough, same question) keeps its progress. */
export function addCards(walk: { id: string; title: string }, cards: Card[], now = new Date(), storage: Store | undefined = local()): Flash[] {
  const had = loadCards(storage), ids = new Set(had.map((c) => c.id)), stamp = now.toISOString();
  const fresh = cards.map((c) => ({ ...c, id: idOf(walk.id, c.front), walk: walk.title, walkId: walk.id, box: 0, due: stamp, seen: stamp })).filter((c) => !ids.has(c.id));
  return replaceCards([...fresh, ...had], storage);
}
/** The card after an answer: known moves it on a box and further away; not known brings it back to the start, due now. */
export function afterAnswer(card: Flash, knew: boolean, now = new Date()): Flash {
  const box = knew ? Math.min(CARD_GAPS.length - 1, card.box + 1) : 0;
  return { ...card, box, due: new Date(now.getTime() + CARD_GAPS[box]! * 86400000).toISOString(), seen: now.toISOString() };
}
export const dueCards = (cards: Flash[], now = new Date()) => cards.filter((c) => c.due <= now.toISOString());
export const removeWalkCards = (cards: Flash[], walkId: string) => cards.filter((c) => c.walkId !== walkId);
/** Two copies joined: each card once, the copy changed most recently. */
export function mergeCards(a: Flash[], b: Flash[]): Flash[] {
  const by = new Map<string, Flash>();
  for (const c of [...a, ...b].filter(ok)) { const had = by.get(c.id); if (!had || had.seen < c.seen) by.set(c.id, c); }
  return [...by.values()].sort((x, y) => (x.seen < y.seen ? 1 : -1)).slice(0, MAX_FLASH);
}
