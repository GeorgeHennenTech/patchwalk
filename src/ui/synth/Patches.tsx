import { INITIAL } from "../../synth/params";
// Save the sound on the practice synth under a name, bring one back, or move one between browsers as a file.
import { useRef, useState } from "react";
import { deletePatch, fromFile, loadPatches, savePatch, toFile, type Patch } from "../../synth/patches";
import type { Synth } from "../../synth/useSynth";
import { PRESETS, PRESET_FOLDERS, type Preset } from "../../synth/presets";

export function PatchBar({ synth }: { synth: Synth }) {
  const [list, setList] = useState<Patch[]>(() => loadPatches());
  const [name, setName] = useState(""), [note, setNote] = useState<string>();
  const file = useRef<HTMLInputElement>(null);
  const save = () => { const tidy = name.trim().slice(0, 40) || "Untitled", kept = savePatch(name, synth.state, Date.now()); setList(kept); setNote(kept.some((p) => p.name === tidy) ? `Saved “${tidy}”.` : "That could not be saved: this browser\u2019s storage is full or switched off. Download the patch as a file instead."); };
  const load = (p: Patch) => { synth.reset(p.state); setName(p.name); setNote(`Loaded “${p.name}”.`); };
  const download = (p: Patch) => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([toFile(p)], { type: "application/json" })); a.download = `${p.name.replace(/[^\w-]+/g, "_")}.patchwalk.json`; a.click(); URL.revokeObjectURL(a.href); };
  const open = async (f: File | undefined) => {
    if (!f) return;
    const got = fromFile(await f.text());
    if (!got) { setNote("That file is not a Patchwalk patch."); return; }
    synth.reset(got.state); setName(got.name); setNote(`Opened “${got.name}” from the file. Save it to keep it here.`);
  };
  const preset = (p: Preset) => { synth.reset({ ...p.state, bpm: synth.state.bpm }); setName(""); setNote(`Loaded the preset “${p.name}”. Change it freely; save it under My patches to keep your version.`); };
  return (
    <>
    <details className="preset-bar">
      <summary>Presets ({PRESETS.length}): ready-made sounds to load</summary>
      {PRESET_FOLDERS.map((f) => (
        <details key={f} className="preset-folder" open={PRESET_FOLDERS.length === 1}>
          <summary>{f} ({PRESETS.filter((p) => p.folder === f).length})</summary>
          <ul>{PRESETS.filter((p) => p.folder === f).map((p) => <li key={p.name}><button className="link" onClick={() => preset(p)} title={p.about}>Load</button> <strong>{p.name}</strong> <span className="muted">{p.about}</span></li>)}</ul>
        </details>
      ))}
      <p className="muted">Our own settings on this synth, not copies of any instrument or of anyone's preset. Loading one replaces the sound that is on the synth now (the tempo is kept).</p>
    </details>
    <details className="patch-bar">
      <summary>My patches ({list.length}): save, load, or Init (start from scratch)</summary>
      <form onSubmit={(e) => { e.preventDefault(); save(); }}>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Name this sound" aria-label="Name for this patch" />
        <button className="primary">Save</button>
        <button type="button" onClick={() => file.current?.click()}>Open a file…</button>
        <button type="button" title="Put every knob, switch, connection and macro back to where a new synth starts: one plain saw, nothing connected. Save your sound first if you want to keep it." onClick={() => { if (!window.confirm("Start from scratch? Every setting goes back to a plain starting sound. Saved patches are not touched.")) return; synth.reset({ ...INITIAL, bpm: synth.state.bpm }); setName(""); setNote("Back to the starting sound. Nothing is connected."); }}>Init (start from scratch)</button>
        <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => { void open(e.target.files?.[0]); e.target.value = ""; }} />
      </form>
      {note && <p className="muted" role="status">{note}</p>}
      {list.length > 0 && (
        <ul>
          {list.map((p) => (
            <li key={p.name}><strong>{p.name}</strong> <span className="muted">{new Date(p.savedAt).toLocaleDateString()}</span>
              <button className="link" onClick={() => load(p)}>Load</button> <button className="link" onClick={() => download(p)}>Download</button> <button className="link" onClick={() => { if (window.confirm(`Delete “${p.name}”?`)) setList(deletePatch(p.name)); }}>Delete</button></li>
          ))}
        </ul>
      )}
      <p className="muted">Kept in this browser only. Download a patch to move it to another computer. These are sounds on this practice synth, not Serum presets.</p>
    </details>
    </>
  );
}
