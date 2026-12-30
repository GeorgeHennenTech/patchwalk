// What the guide is told about the learner: what they are working towards (answers lean towards it until it
// is cleared) and which tools they use (a walkthrough's recipe is written for those). Kept in this browser.
import { useState } from "react";
import { loadPrefs, savePrefs, TOOL_PREF_NAMES } from "../guide/prefs";
import { PREFS, type ToolPref } from "../library/walk";

export function GuideSettings() {
  const [prefs, setPrefs] = useState(() => loadPrefs());
  const [goal, setGoal] = useState(prefs.goal);
  const keep = (change: Parameters<typeof savePrefs>[0]) => setPrefs(savePrefs(change));
  return (
    <details className="guide-settings" open={!!prefs.goal}>
      <summary>{prefs.goal ? <>Working towards: <b>{prefs.goal}</b></> : "Tell the guide what you are working on"} · {TOOL_PREF_NAMES[prefs.tools]}</summary>
      <form onSubmit={(e) => { e.preventDefault(); keep({ goal }); }}>
        <label>What I am working towards
          <input value={goal} onChange={(e) => setGoal(e.target.value)} maxLength={200} placeholder="For example: a wobble bass for a 140 bpm track" />
        </label>
        <button className="primary" disabled={goal.trim() === prefs.goal}>Set</button>
        {prefs.goal && <button type="button" onClick={() => { setGoal(""); keep({ goal: "" }); }}>Clear</button>}
      </form>
      <p className="muted">While a goal is set, every answer and every walkthrough step says what it means for that goal, and is asked afresh for you (nothing is taken from the shared memory, and such steps are not put in the shared library).</p>
      <label>My tools <select value={prefs.tools} onChange={(e) => keep({ tools: e.target.value as ToolPref })}>{PREFS.map((p) => <option key={p} value={p}>{TOOL_PREF_NAMES[p]}</option>)}</select></label>
      <span className="muted"> A walkthrough that would end in both ends in yours.</span>
    </details>
  );
}
