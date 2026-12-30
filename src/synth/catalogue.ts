// The practice synth described for the guide: every setting's id, name, panel and range or choices, as one
// line each. "Try it here" sends this with a step so the guide can name settings, and uses the same list to
// check whatever comes back. Macro slots and names are left out: a step is set on the knobs themselves.
import { INITIAL, PARAMS, type ParamSpec, type SynthState } from "./params";

const usable = (p: ParamSpec) => !p.group.startsWith("Macro") && p.id !== "freeHz" && (INITIAL as unknown as Record<string, unknown>)[p.id] !== undefined && typeof (INITIAL as unknown as Record<string, unknown>)[p.id] !== "object";
export const TRY_SPECS: Record<string, ParamSpec> = Object.fromEntries(Object.values(PARAMS).filter(usable).map((p) => [p.id, p]));

export function synthCatalogue(): string {
  return Object.values(TRY_SPECS).map((p) => {
    const was = (INITIAL as unknown as Record<string, unknown>)[p.id];
    const range = typeof was === "boolean" ? "on or off" : typeof was === "number" ? `${p.min ?? ""} to ${p.max ?? ""}${p.unit ? ` ${p.unit}` : ""}` : `one of: ${(p.choices ?? []).join(", ")}`;
    return `${p.id} | ${p.group}: ${p.label} | ${range} | fresh: ${typeof was === "boolean" ? (was ? "on" : "off") : String(was)}`;
  }).join("\n");
}

/** A setting's value in words, as the learner sees it. */
export function settingText(id: string, value: number | string | boolean): string {
  const p = TRY_SPECS[id];
  if (typeof value === "boolean") return value ? "on" : "off";
  if (typeof value === "number") return `${Math.abs(value) >= 100 ? Math.round(value) : Math.round(value * 100) / 100}${p?.unit ? ` ${p.unit}` : ""}`;
  return p?.names?.[value] ?? value;
}
export const settingName = (id: string) => { const p = TRY_SPECS[id]; return p ? `${p.group}: ${p.label}` : id; };
export const groupOf = (id: string) => TRY_SPECS[id]?.group;
export type Settings = Partial<SynthState>;
