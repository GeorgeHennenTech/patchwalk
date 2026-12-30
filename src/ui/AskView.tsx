import { loadPrefs, vague } from "../guide/prefs";
import { STYLES, type Style } from "../library/answer";
import { GuideSettings } from "./GuideSettings";
import { useState } from "react";
import { askGuide, historyOf, type Turn } from "../guide/ask";
import { ANSWERS, recall, remember, sameQuestionKey } from "../guide/cache";
import { deleteChat, loadChats, saveChat, type SavedChat } from "../guide/chats";
import type { AskResponse } from "../library/answer";
import { Answer, Draft } from "./Answer";
import { WalkView } from "./Walkthrough";

const MODE = "patchwalk.askmode.v1";

const EXAMPLES = ["What does the FAT knob do on the filter?", "How do I assign an LFO to a knob?", "What is the difference between FREE and RETRIG?", "Why do detuned oscillators sound like they are moving?", "How do I warp an audio clip in Live?"];

/**
 * A conversation with the guide. Each question is answered from the library; a follow-up is sent with the
 * last few turns so "and what about its rate?" is understood. Conversations can be saved in this browser
 * and opened again later.
 */
export function AskView() {
  const [question, setQuestion] = useState("");
  const [mode, setModeState] = useState<"answer" | "walk">(() => { try { return globalThis.localStorage?.getItem(MODE) === "walk" ? "walk" : "answer"; } catch { return "answer"; } });
  const setMode = (m: "answer" | "walk") => { setModeState(m); try { globalThis.localStorage?.setItem(MODE, m); } catch { /* not kept */ } };
  const [turns, setTurns] = useState<Turn[]>([]);
  const [chatId, setChatId] = useState<string>();
  const [saved, setSaved] = useState<SavedChat[]>(() => loadChats());
  const [note, setNote] = useState<string>();
  const busy = turns.some((t) => !t.outcome);
  const [ways, setWays] = useState<{ typed: string; ways: string[] }>();

  /**
   * Ask a question. The first question of a chat that has been answered before on this device is shown from
   * memory with no new call (a follow-up depends on the conversation, so it is always asked). `again` is the
   * position of a turn to ask afresh.
   */
  async function ask(q: string, again?: number, style?: Style, sure = false) {
    const text = q.trim();
    if (text.length < 3 || busy) return;
    // an opening question too short to answer well: offer ways to finish it before any call is paid for
    const open = again === undefined && turns.length === 0 && !sure ? vague(text) : undefined;
    setWays(open ? { typed: text, ways: open } : undefined);
    if (open) return;
    const goal = loadPrefs().goal;
    setQuestion(""); setNote(undefined);
    const before = again === undefined ? turns : turns.slice(0, again);
    const history = historyOf(before), key = sameQuestionKey(text);
    const known = again === undefined && history.length === 0 && !goal ? recall<AskResponse>(ANSWERS, key) : undefined;
    if (known) { setTurns([...before, { question: text, outcome: { kind: "ok", answer: known }, remembered: true }]); return; }
    setTurns([...before, { question: text }]);
    // the words are shown as they are written; the finished answer, with its sources, replaces them
    const at = before.length;
    const outcome = await askGuide(text, undefined, fetch, history, again !== undefined, (d) => setTurns((t) => t.map((turn, i) => (i === at && !turn.outcome ? { ...turn, draft: (turn.draft ?? "") + d } : turn))), style);
    if (outcome.kind === "ok" && outcome.answer.covered && history.length === 0 && !goal && !style) remember(ANSWERS, key, outcome.answer);
    const remembered = outcome.kind === "ok" && outcome.answer.remembered === true;
    setTurns((t) => t.map((turn, i) => (i === before.length && !turn.outcome ? { question: turn.question, outcome, remembered } : turn)));
  }
  function save() {
    const done = saveChat({ id: chatId, turns });
    if (!done) { setNote("This browser would not store the chat (private windows often refuse)."); return; }
    setChatId(done.id); setSaved(done.chats); setNote("Saved in this browser. Find it under Saved chats.");
  }
  const fresh = () => { setTurns([]); setChatId(undefined); setNote(undefined); };
  const open = (c: SavedChat) => { setTurns(c.turns); setChatId(c.id); setNote(undefined); };

  return (
    <section className="panel ask">
      <h2>Ask the guide</h2>
      <p className="seg ask-mode" role="group" aria-label="What kind of help">
        <button className={mode === "answer" ? "on" : ""} aria-pressed={mode === "answer"} onClick={() => setMode("answer")}>Answer a question</button>
        <button className={mode === "walk" ? "on" : ""} aria-pressed={mode === "walk"} onClick={() => setMode("walk")}>Walk me through it</button>
      </p>
      <GuideSettings />
      {mode === "walk" ? <WalkView question={question} setQuestion={setQuestion} /> : <>
      <p className="muted">
        Answers come from the library: the manuals, books and papers taken in so far, and this app’s knowledge cards. Every claim shows the page it came from, with that page’s pictures.
        If the library does not cover something, the guide says so instead of guessing. Ask a follow-up to go deeper: the guide remembers the conversation. Each question is one paid Claude call.
      </p>
      {saved.length > 0 && (
        <details className="saved-chats">
          <summary>Saved chats ({saved.length})</summary>
          <ul>
            {saved.map((c) => (
              <li key={c.id}>
                <button className="link" onClick={() => open(c)}>{c.title}</button>
                <span className="muted"> · {c.turns.length} question{c.turns.length === 1 ? "" : "s"} · {new Date(c.savedAt).toLocaleDateString()}</span>
                <button className="link danger" aria-label={`Delete saved chat: ${c.title}`} onClick={() => { setSaved(deleteChat(c.id)); if (c.id === chatId) setChatId(undefined); }}>Delete</button>
              </li>
            ))}
          </ul>
        </details>
      )}
      {turns.length === 0 && (
        <div className="examples">
          {EXAMPLES.map((e) => <button key={e} className="link" onClick={() => void ask(e)}>{e}</button>)}
        </div>
      )}
      {turns.map((t, i) => (
        <article key={i} className="step turn">
          <h4>{t.question}</h4>
          {!t.outcome && <Draft text={t.draft} />}
          {t.remembered && <p className="note">This question has been answered before, so this is the answer from then and no new call was made. <button className="link" disabled={busy} onClick={() => void ask(t.question, i)}>Ask again fresh</button></p>}
          {t.outcome && <Answer tryable outcome={t.outcome} question={t.question} onAsk={busy || i !== turns.length - 1 ? undefined : (q) => void ask(q)} />}
          {t.outcome?.kind === "ok" && t.outcome.answer.covered && i === turns.length - 1 && !busy && (
            <p className="depth-dial" role="group" aria-label="The same answer another way">The same question, answered: {STYLES.map((st) => <button key={st} onClick={() => void ask(t.question, i, st)}>{{ shorter: "Shorter", simpler: "Simpler", deeper: "Deeper" }[st]}</button>)} <span className="muted">One paid call each.</span></p>
          )}
        </article>
      ))}
      {ways && (
        <div className="ask-back" role="group" aria-label="Which do you mean?">
          <p><b>“{ways.typed}” could mean several things.</b> Pick one, so the answer is about what you want (nothing has been asked yet):</p>
          {ways.ways.map((w) => <button key={w} onClick={() => void ask(w, undefined, undefined, true)}>{w}</button>)}
          <button className="link" onClick={() => void ask(ways.typed, undefined, undefined, true)}>Ask it as I typed it</button>
        </div>
      )}
      <form onSubmit={(e) => { e.preventDefault(); void ask(question); }}>
        <input value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={600} placeholder={turns.length ? "Ask a follow-up, or something new" : "Ask about synthesis, Serum 2, Ableton Live or Rift"} aria-label="Your question" />
        <button className="primary" disabled={busy || question.trim().length < 3}>{busy ? "Thinking…" : turns.length ? "Ask a follow-up" : "Ask"}</button>
      </form>
      {turns.length > 0 && (
        <p className="chat-actions">
          <button className="link" disabled={busy || !turns.some((t) => t.outcome)} onClick={save}>{chatId ? "Save again" : "Save this chat"}</button>
          <button className="link" disabled={busy} onClick={fresh}>Start a new chat</button>
          {note && <span className="muted" role="status"> {note}</span>}
        </p>
      )}
      </>}
    </section>
  );
}
