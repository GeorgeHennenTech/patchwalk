// Flashcards made from walkthroughs: one card at a time, the answer hidden until asked for. A card that was
// known comes back after a longer gap; one that was not comes back straight away. Nothing is scored.
import { useState } from "react";
import { afterAnswer, dueCards, loadCards, removeWalkCards, replaceCards, type Flash } from "../guide/cards";
import { schedulePush } from "../guide/sync";

export function Flashcards() {
  const [cards, setCards] = useState<Flash[]>(() => loadCards());
  const [shown, setShown] = useState(false), [all, setAll] = useState(false);
  // cards made while this is on screen are picked up when it is opened
  const refresh = () => setCards(loadCards());
  if (!cards.length) return <details className="flash" onToggle={refresh}><summary>Flashcards (none yet)</summary><p className="muted">Open a walkthrough and choose “Make flashcards” under a step.</p></details>;
  const due = all ? cards : dueCards(cards), card = due[0];
  const put = (next: Flash[]) => { setCards(replaceCards(next)); setShown(false); schedulePush(); };
  const answer = (knew: boolean) => { if (card) put(cards.map((c) => (c.id === card.id ? afterAnswer(c, knew) : c)).sort((a, b) => (a.due < b.due ? -1 : 1))); };
  const walks = [...new Map(cards.map((c) => [c.walkId, c.walk])).entries()];
  return (
    <details className="flash" onToggle={refresh}>
      <summary>Flashcards ({cards.length}; {dueCards(cards).length} to look at now)</summary>
      {card ? (
        <div className="flash-card">
          <p className="muted">{card.walk} · step {card.step}</p>
          <p className="flash-front">{card.front}</p>
          {shown ? <p className="flash-back">{card.back}</p> : <button className="primary" onClick={() => setShown(true)}>Show the answer</button>}
          {shown && <p className="flash-row"><button onClick={() => answer(true)}>I knew it</button><button onClick={() => answer(false)}>Not yet</button></p>}
        </div>
      ) : <p className="note">Nothing is due. The cards you knew come back after a few days. <button className="link" onClick={() => setAll(true)}>Go through all of them anyway</button></p>}
      {all && <p><button className="link" onClick={() => setAll(false)}>Only the ones that are due</button></p>}
      <details className="flash-manage"><summary>Remove cards</summary>
        <ul>{walks.map(([id, title]) => <li key={id}>{title} ({cards.filter((c) => c.walkId === id).length}) <button className="link danger" onClick={() => put(removeWalkCards(cards, id))}>Remove</button></li>)}</ul>
      </details>
    </details>
  );
}
