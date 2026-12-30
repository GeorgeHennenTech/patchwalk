// "Try it here" under an ordinary answer on the Ask tab: the same panel a walkthrough step gets. One paid
// call in which the guide only names settings (of the practice synth and the Studio's effects); code checks
// each before anything is loaded. The panel is fetched only when asked for, and is not kept with the chat.
import { lazy, Suspense, useState } from "react";
import { tryStep } from "../guide/walk";
import type { TrySet } from "../library/tryit";
import { fxCatalogue, FX_FRESH, FX_TRY_SPECS } from "../daw/trycat";
import { synthCatalogue, TRY_SPECS } from "../synth/catalogue";
import { INITIAL } from "../synth/params";

const TryIt = lazy(() => import("./TryIt").then((m) => ({ default: m.TryIt })));

export function TryAnswer({ question, text }: { question: string; text: string }) {
  const [set, setSet] = useState<TrySet>(), [busy, setBusy] = useState(false), [note, setNote] = useState<string>(), [round, setRound] = useState(0);
  if (text.trim().length < 10 || question.trim().length < 3) return null;
  const go = async (again: boolean) => {
    if (busy) return;
    setBusy(true); setNote(undefined);
    const out = await tryStep(question, question.slice(0, 160), text, `${synthCatalogue()}\n${fxCatalogue()}`, { ...TRY_SPECS, ...FX_TRY_SPECS }, { ...(INITIAL as unknown as Record<string, unknown>), ...FX_FRESH }, again);
    setBusy(false);
    if (out.kind === "unavailable") { setNote(out.message); return; }
    setSet(out.value); setRound((n) => n + 1);
  };
  return (
    <div className="try-answer">
      {!set && <p className="try-row"><button onClick={() => void go(false)} disabled={busy} title="The guide names the settings this answer is about; the app checks them and sets up the practice synth so you can hear it and do it. One paid request.">{busy ? "Setting it up…" : "Try it here"}</button> <span className="muted">Hear this answer and do it on the practice synth.</span></p>}
      {note && <p className="banner">{note}</p>}
      {set && (
        <Suspense fallback={<p className="muted">Opening…</p>}>
          <TryIt key={round} set={set} stepTitle={question} doText="" last={false} done={false} onDone={() => undefined} />
          <p className="try-row"><button className="link" onClick={() => void go(true)} disabled={busy}>{busy ? "Setting it up…" : "Set it up again"}</button></p>
        </Suspense>
      )}
    </div>
  );
}
