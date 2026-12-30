// The "Map" tab: how what you have learned connects, drawn by code. One band per chapter; a box per lesson;
// a line from each lesson to the lessons it builds on; saved walkthroughs as diamonds joined to the lessons
// they are about. Finished is filled, ready-next is outlined, everything not reached is grey.
import { useContext, useMemo, useState, type KeyboardEvent } from "react";
import { BOX, buildMap, layout, linkPath, loadMet, metIds, noteMet, stateWords, summary, type MapNode } from "../course/conceptmap";
import { CHAPTER_ORDER, CHAPTERS, LESSONS } from "../course/lessons/index";
import { loadDone } from "../course/progress";
import { loadWalks } from "../guide/walk";
import { OpenLesson } from "./Answer";

const STATE_NAME = { done: "done", next: "ready next", gap: "not reached yet" } as const;
const place = (n: MapNode) => (n.kind === "walk" ? "Walkthrough" : `${n.chapter} · lesson ${n.number} of ${n.of}`);
const short = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

export default function ConceptMap() {
  const open = useContext(OpenLesson);
  // read once each time the tab is opened: finished lessons, saved walkthroughs, and when each was first met
  const map = useMemo(() => {
    const done = loadDone(), walks = loadWalks();
    let met = loadMet();
    try { met = noteMet(metIds(done, walks)); } catch { /* storage refused: the map still draws */ }
    return buildMap({ lessons: LESSONS, chapters: CHAPTERS, order: CHAPTER_ORDER, done, walks, met });
  }, []);
  const lay = useMemo(() => layout(map), [map]);
  const byId = useMemo(() => new Map(map.nodes.map((n) => [n.id, n])), [map]);
  const [at, setAt] = useState<string>();
  const node = at ? byId.get(at) : undefined;
  // the lines that touch the node being looked at, and the nodes at their other ends
  const lit = useMemo(() => {
    const ids = new Set<string>();
    if (at) for (const l of map.links) if (l.from === at || l.to === at) { ids.add(l.from); ids.add(l.to); }
    return ids;
  }, [at, map]);
  const leadsTo = node ? map.links.filter((l) => l.from === node.id).map((l) => byId.get(l.to)!).filter(Boolean) : [];

  const act = (n: MapNode) => { if (n.kind === "lesson") open(n.id); };
  const onKey = (n: MapNode) => (e: KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); act(n); } };
  const label = (n: MapNode) => `${n.title}. ${place(n)}. ${n.kind === "walk" ? stateWords(n) : STATE_NAME[n.state]}${n.fresh ? ". Added this week" : ""}`;

  return (
    <section className="panel cmap">
      <h2>Map</h2>
      <p className="cmap-sum" data-testid="cmap-summary">{summary(map.counts)}</p>
      <p className="hint">Every lesson you finish and every walkthrough you read is added here. A line joins a lesson to the lessons it builds on. Point at a box, or Tab to it, to see what it is; click a lesson to open it.</p>
      <ul className="cmap-key" aria-label="What the shapes mean">
        <li><span className="cmap-swatch done" /> done</li>
        <li><span className="cmap-swatch next" /> ready next</li>
        <li><span className="cmap-swatch gap" /> not reached yet</li>
        <li><span className="cmap-swatch walk" /> a walkthrough</li>
        <li><span className="cmap-swatch fresh" /> added this week</li>
      </ul>
      <div className="cmap-scroll">
        <svg className={`cmap-svg${at ? " looking" : ""}`} viewBox={`0 0 ${lay.width} ${lay.height}`} width={lay.width} height={lay.height} role="group" aria-label="Concept map of the lessons">
          {lay.bands.map((b, i) => (
            <g key={b.key}>
              <rect className={`cmap-band${i % 2 ? " odd" : ""}`} x={0} y={b.y} width={lay.width} height={b.height} />
              <text className="cmap-band-name" x={BOX.pad} y={b.y + BOX.pad + BOX.h / 2} dominantBaseline="middle">{short(b.name, 22)}</text>
            </g>
          ))}
          <g className="cmap-links" aria-hidden="true">
            {map.links.map((l) => {
              const a = lay.at[l.from], b = lay.at[l.to];
              if (!a || !b) return null;
              const from = byId.get(l.from), on = at !== undefined && (l.from === at || l.to === at);
              return <path key={`${l.from}>${l.to}`} className={`cmap-link ${l.kind}${from?.state === "done" ? " live" : ""}${on ? " on" : ""}`} d={linkPath(a, b)} />;
            })}
          </g>
          {map.nodes.map((n) => {
            const p = lay.at[n.id]!, cls = `cmap-node ${n.kind} ${n.state}${n.fresh ? " fresh" : ""}${at === n.id ? " at" : lit.has(n.id) ? " lit" : ""}`;
            return (
              <g key={n.id} className={cls} data-node={n.id} data-state={n.state} data-title={n.title} tabIndex={0} role={n.kind === "lesson" ? "button" : "img"} aria-label={label(n)}
                onMouseEnter={() => setAt(n.id)} onFocus={() => setAt(n.id)} onClick={() => act(n)} onKeyDown={onKey(n)}>
                {n.kind === "lesson"
                  ? <rect x={p.x - BOX.w / 2} y={p.y - BOX.h / 2} width={BOX.w} height={BOX.h} rx={5} />
                  : <path d={`M${p.x} ${p.y - BOX.h / 2 - 1} L${p.x + BOX.w / 2 - 2} ${p.y} L${p.x} ${p.y + BOX.h / 2 + 1} L${p.x - BOX.w / 2 + 2} ${p.y} Z`} />}
                <text x={p.x} y={p.y} textAnchor="middle" dominantBaseline="central">{n.state === "done" ? "✓" : n.number}</text>
                {n.fresh && <circle className="cmap-dot" cx={p.x + BOX.w / 2 - 1} cy={p.y - BOX.h / 2 + 1} r={3.5} />}
              </g>
            );
          })}
        </svg>
      </div>
      <div className="cmap-detail" aria-live="polite" data-testid="cmap-detail">
        {!node && <p className="muted">Point at a box to see what it is.</p>}
        {node && (
          <>
            <h3>{node.title}</h3>
            <p className="muted">{place(node)}{node.fresh ? " · added this week" : ""}</p>
            <p>{stateWords(node)}</p>
            {node.from.length > 0 && (
              <p>{node.kind === "walk" ? "About the same subject as: " : "Builds on: "}
                {node.from.map((id, i) => { const f = byId.get(id)!; return <span key={id}>{i > 0 && "; "}{f.state === "done" ? "✓ " : ""}{f.title} <span className="muted">({f.chapter})</span></span>; })}
              </p>
            )}
            {node.kind === "lesson" && node.from.length === 0 && <p className="muted">Builds on nothing: you can start here.</p>}
            {node.kind === "walk" && node.from.length === 0 && <p className="muted">No lesson matches its subject closely.</p>}
            {leadsTo.length > 0 && <p>Leads to: {leadsTo.slice(0, 6).map((f) => f.title).join("; ")}{leadsTo.length > 6 ? `; and ${leadsTo.length - 6} more` : ""}</p>}
            {node.kind === "lesson" && <p><button className="primary" onClick={() => act(node)}>Open this lesson</button></p>}
            {node.kind === "walk" && <p className="muted">Saved walkthroughs are opened from the Ask the guide tab.</p>}
          </>
        )}
      </div>
    </section>
  );
}
