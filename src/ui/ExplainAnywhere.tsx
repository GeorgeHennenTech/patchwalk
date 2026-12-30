import { useCallback, useEffect, useRef, useState } from "react";
import { askGuide, historyOf, type Turn } from "../guide/ask";
import { describeTarget, type Target } from "../guide/explain";
import { Answer, Draft } from "./Answer";

interface Menu { x: number; y: number; target: Target; /** opened from the keyboard: focus goes back here when it shuts */ from?: HTMLElement }

/** The words selected on the page, when the selection touches what was right-clicked. */
function selectionAt(el: Element): string {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return "";
  try { return sel.getRangeAt(0).intersectsNode(el) ? sel.toString() : ""; } catch { return ""; }
}

/**
 * "Explain this" anywhere in the app. A right-click on a knob, device, button or selected words that has a
 * name offers one item, which asks the guide about it in a small panel at the bottom right. It stays out of
 * the way of menus the app already has (those have dealt with the click before it gets here), of text
 * boxes, links and pictures, and Shift+right-click always gives the browser's own menu. Only the thing's
 * name, where it is and the question are sent. One paid call per question, as for any guide question.
 */
export function ExplainAnywhere() {
  const [menu, setMenu] = useState<Menu>();
  const [target, setTarget] = useState<Target>();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [follow, setFollow] = useState("");
  // which panel a reply belongs to: one that arrives after the panel was shut or replaced is dropped
  const run = useRef(0);
  const keyAt = useRef(0);
  const item = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const busy = turns.some((t) => !t.outcome);

  const shut = useCallback((refocus = false) => setMenu((m) => { if (refocus) m?.from?.focus(); return undefined; }), []);

  useEffect(() => {
    const onMenu = (e: MouseEvent) => {
      // straight after the context-menu key we have already answered: keep the browser's menu away
      if (performance.now() - keyAt.current < 600) { e.preventDefault(); return; }
      if (e.defaultPrevented || e.shiftKey || !(e.target instanceof Element)) return;
      const found = describeTarget(e.target, selectionAt(e.target));
      if (!found) { setMenu(undefined); return; }
      e.preventDefault();
      setMenu({ x: e.clientX, y: e.clientY, target: found });
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || !(e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey))) return;
      const el = document.activeElement;
      if (!(el instanceof HTMLElement) || el === document.body) return;
      const found = describeTarget(el, selectionAt(el));
      if (!found) return;
      e.preventDefault();
      keyAt.current = performance.now();
      const r = el.getBoundingClientRect();
      setMenu({ x: r.left + Math.min(r.width / 2, 40), y: r.bottom, target: found, from: el });
    };
    document.addEventListener("contextmenu", onMenu);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("contextmenu", onMenu); document.removeEventListener("keydown", onKey); };
  }, []);

  // an open menu shuts on Escape, a press anywhere else, scrolling, or the window changing
  useEffect(() => {
    if (!menu) return;
    item.current?.focus({ preventScroll: true });
    const away = (e: Event) => { if (!(e.target instanceof Node) || !item.current?.parentElement?.contains(e.target)) shut(); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" || e.key === "Tab") { if (e.key === "Escape") e.preventDefault(); shut(true); } };
    const gone = () => shut();
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("keydown", key, true);
    window.addEventListener("scroll", gone, true);
    window.addEventListener("resize", gone);
    window.addEventListener("blur", gone);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      document.removeEventListener("keydown", key, true);
      window.removeEventListener("scroll", gone, true);
      window.removeEventListener("resize", gone);
      window.removeEventListener("blur", gone);
    };
  }, [menu, shut]);

  /** Ask the guide in the panel: the first question about a thing, or a follow-up in the same thread. */
  async function ask(about: Target, question: string, before: Turn[], id: number) {
    const text = question.trim();
    if (text.length < 3) return;
    const at = before.length;
    setTurns([...before, { question: text }]);
    const mine = () => run.current === id;
    const outcome = await askGuide(text, about.context, fetch, historyOf(before), false, (d) => { if (mine()) setTurns((t) => t.map((turn, i) => (i === at && !turn.outcome ? { ...turn, draft: (turn.draft ?? "") + d } : turn))); });
    if (mine()) setTurns((t) => t.map((turn, i) => (i === at && !turn.outcome ? { question: turn.question, outcome } : turn)));
  }
  function choose(m: Menu) {
    setMenu(undefined);
    const id = ++run.current;
    setTarget(m.target); setFollow("");
    void ask(m.target, m.target.question, [], id);
    window.setTimeout(() => panel.current?.focus({ preventScroll: true }), 0);
  }
  const close = () => { run.current++; setTarget(undefined); setTurns([]); };

  return (
    <>
      {menu && (
        <div className="explain-menu" role="menu" aria-label="Explain" style={{ left: Math.max(4, Math.min(menu.x, window.innerWidth - 300)), top: Math.max(4, Math.min(menu.y, window.innerHeight - 70)) }}>
          <button ref={item} role="menuitem" onClick={() => choose(menu)}>Explain this: <b>{menu.target.label}</b></button>
          <p>Asks the guide. Shift+right-click gives the browser’s menu.</p>
        </div>
      )}
      {target && (
        <aside ref={panel} className="explain-panel" role="dialog" aria-label={`Explain this: ${target.label}`} tabIndex={-1} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } }}>
          <header>
            <div><strong>{target.label}</strong><span className="explain-where">in {target.where}</span></div>
            <button className="explain-close" aria-label="Close the explanation" onClick={close}>×</button>
          </header>
          <div className="explain-turns">
            {turns.map((t, i) => (
              <article key={i} className="explain-turn">
                {i > 0 && <p className="muted"><strong>You asked:</strong> {t.question}</p>}
                {t.outcome ? <Answer outcome={t.outcome} question={t.question} onAsk={busy || i !== turns.length - 1 ? undefined : (q) => void ask(target, q, turns, run.current)} /> : <Draft text={t.draft} />}
              </article>
            ))}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); if (busy) return; const q = follow; setFollow(""); void ask(target, q, turns, run.current); }}>
            <input value={follow} onChange={(e) => setFollow(e.target.value)} maxLength={600} placeholder="Ask a follow-up about this" aria-label="Ask a follow-up about this" />
            <button className="primary" disabled={busy || follow.trim().length < 3}>{busy ? "Thinking…" : "Ask"}</button>
          </form>
          <p className="explain-note">Answered from the library, like the Ask tab. Each question is one paid call.</p>
        </aside>
      )}
    </>
  );
}
