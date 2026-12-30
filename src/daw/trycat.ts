// The Studio's effects described for the guide's "Try it here": one line per setting, with an id of the form
// "fx:<device>:<setting>". The guide only names ids from this list; code checks each one (library/tryit.ts)
// and `fxDevices` turns the checked settings into a chain of devices. Devices that only show the sound, and
// the "Listens to" menus (there is no other track here to listen to), are left out.
import type { TrySpec } from "../library/tryit";
import { DEVICES, newDevice, specOf, tidyParam, type Device, type ParamSpec } from "./devices";

export type FxValue = number | string | boolean;
const usable = DEVICES.filter((d) => !d.view && !d.midi);
const isSwitch = (p: ParamSpec) => p.choices?.length === 2 && p.choices[0] === "Off" && p.choices[1] === "On";
const isMenu = (p: ParamSpec) => !!p.choices && !isSwitch(p);
const all = usable.flatMap((d) => d.params.filter((p) => p.id !== "side").map((p) => ({ id: `fx:${d.kind}:${p.id}`, d, p })));

export const isFx = (id: string) => id.startsWith("fx:");
export const FX_TRY_SPECS: Record<string, TrySpec> = Object.fromEntries(all.map(({ id, p }) => [id, isSwitch(p) ? { kind: "toggle" } : isMenu(p) ? { kind: "choice", choices: p.choices } : { kind: "range", min: p.min, max: p.max }]));
/** Each setting as a new device has it: a number, a switch, or a menu's choice by name. */
export const FX_FRESH: Record<string, FxValue> = Object.fromEntries(all.map(({ id, p }) => [id, isSwitch(p) ? p.def === 1 : isMenu(p) ? p.choices![p.def] ?? p.choices![0]! : p.def]));

export function fxCatalogue(): string {
  return all.map(({ id, d, p }) => {
    const range = isSwitch(p) ? "on or off" : isMenu(p) ? `one of: ${p.choices!.join(", ")}` : `${p.min} to ${p.max}${p.unit ? ` ${p.unit}` : ""}`, was = FX_FRESH[id]!;
    return `${id} | Studio effect ${d.name}${d.like ? ` (in Ableton Live: ${d.like})` : ""}: ${p.group ? `${p.group} ` : ""}${p.label} | ${range} | fresh: ${typeof was === "boolean" ? (was ? "on" : "off") : String(was)}`;
  }).join("\n");
}

const parts = (id: string) => { const [, kind = "", param = ""] = id.split(":"); return { kind, param, spec: specOf(kind), p: specOf(kind)?.params.find((x) => x.id === param) }; };
export const fxKind = (id: string) => parts(id).kind;
export const fxDeviceName = (kind: string) => specOf(kind)?.name ?? kind;
export const fxName = (id: string) => { const { spec, p, kind } = parts(id); return p ? `${spec!.name}: ${p.group ? `${p.group} ` : ""}${p.label}` : kind; };
export function fxText(id: string, value: FxValue): string {
  const { p } = parts(id);
  if (typeof value === "boolean") return value ? "on" : "off";
  if (typeof value === "number") return `${Math.abs(value) >= 100 ? Math.round(value) : Math.round(value * 100) / 100}${p?.unit ? ` ${p.unit}` : ""}`;
  return value;
}
/** A checked value as the device stores it: a number. */
const stored = (p: ParamSpec, v: FxValue): number => tidyParam(p, typeof v === "boolean" ? (v ? 1 : 0) : typeof v === "string" ? Math.max(0, p.choices?.indexOf(v) ?? 0) : v);
/** A device's stored number as the checked value it would be. */
export function fxValueOf(id: string, devices: readonly Device[]): FxValue | undefined {
  const { kind, p } = parts(id), d = devices.find((x) => x.kind === kind);
  if (!p || !d) return undefined;
  const n = d.p[p.id] ?? p.def;
  return isSwitch(p) ? n === 1 : isMenu(p) ? p.choices![n] ?? p.choices![0]! : n;
}

/**
 * The chain a set of checked settings asks for. `kinds` is every device the step uses, in order: each is in
 * the chain, switched on only when `on` names it, so a step that adds an effect starts with it there but off.
 */
export function fxDevices(kinds: readonly string[], settings: Record<string, FxValue>, on: ReadonlySet<string>): Device[] {
  const out: Device[] = [];
  for (const kind of kinds) {
    const d = newDevice(kind, out.map((x) => x.id));
    if (!d) continue;
    for (const [id, v] of Object.entries(settings)) { const x = parts(id); if (x.kind === kind && x.p) d.p[x.p.id] = stored(x.p, v); }
    out.push({ ...d, on: on.has(kind) });
  }
  return out;
}
/** The devices named by these ids, in the order they first appear. */
export const fxKinds = (ids: readonly string[]): string[] => [...new Set(ids.filter(isFx).map(fxKind))].filter((k) => usable.some((d) => d.kind === k));

export type FxVerdict = "match" | "too low" | "too high" | "different";
/** How one effect setting on the learner's chain compares with the step's. A knob counts within 4% of its travel (in ratios for frequencies and times). */
export function fxCompare(id: string, devices: readonly Device[], want: FxValue): FxVerdict {
  const { kind, p } = parts(id), d = devices.find((x) => x.kind === kind), have = fxValueOf(id, devices);
  if (!p || !d || have === undefined || !d.on) return "different";
  if (typeof want !== "number" || typeof have !== "number") return have === want ? "match" : "different";
  const at = (v: number) => (p.log && p.min > 0 ? Math.log(v / p.min) / Math.log(p.max / p.min) : (v - p.min) / (p.max - p.min || 1));
  const gap = at(have) - at(want);
  return Math.abs(gap) <= 0.04 || Math.abs(have - want) <= p.step ? "match" : gap < 0 ? "too low" : "too high";
}
