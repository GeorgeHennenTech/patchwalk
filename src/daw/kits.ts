// Built-in drum kits: sound files that ship with the site (bought for it by the owner; see docs/THIRD_PARTY.md),
// one folder a kit under src/assets/kits/, each with a kit.json that says which file plays which drum.
// A sound file is only fetched when its kit is loaded.
import type { Voice } from "./drums";

export interface KitSlot { file: string; /** the sound's own file name where it was bought */ splice?: string; pack?: string; uuid?: string; seconds?: number }
export interface DrumKit { id: string; name: string; slots: Partial<Record<Voice, KitSlot>> }

const manifests = import.meta.glob<DrumKit>("../assets/kits/*/kit.json", { eager: true, import: "default" });
const files = import.meta.glob<string>("../assets/kits/*/*.wav", { query: "?url", import: "default" });

/** Every built-in kit, by name. */
export const KITS: DrumKit[] = Object.values(manifests).filter((k) => k && typeof k.id === "string" && k.slots).sort((a, b) => a.name.localeCompare(b.name));
/** The address of one of a kit's sound files, or nothing when the file is not there. */
export const kitFile = async (kit: DrumKit, slot: KitSlot): Promise<string | undefined> => files[`../assets/kits/${kit.id}/${slot.file}`]?.();
/** The slots of a kit in the order a rack keeps its pads. */
export const kitSlots = (kit: DrumKit): [Voice, KitSlot][] => (Object.entries(kit.slots) as [Voice, KitSlot][]).filter(([, s]) => s && typeof s.file === "string");

/** Which kit suits a starting pattern, read from the style at the front of its name ("Jungle: amen shape" is the jungle kit). Our own pairing. */
const STYLE_KITS: [string, string][] = [
  ["boom bap", "boom-bap"], ["trip-hop", "trip-hop"], ["breaks", "breakbeat"], ["breakbeat", "breakbeat"], ["big beat", "big-beat"],
  ["jungle", "jungle"], ["drum and bass", "jungle"], ["liquid dnb", "liquid-dnb"], ["halftime dnb", "halftime-dnb"], ["half-time", "halftime-dnb"],
  ["glitch", "glitch-hop"], ["dubstep", "dubstep"], ["uk garage", "uk-garage"], ["two-step garage", "uk-garage"], ["uk funky", "uk-garage"],
  ["footwork", "footwork"], ["juke", "footwork"], ["club pop", "club-pop"], ["psydub", "psydub"], ["reggae", "dub-reggae"], ["dub", "dub-reggae"],
  ["eastern", "eastern"], ["electro", "electro"], ["funk", "funk"], ["jazz", "jazz"],
];
export const kitIdFor = (patternName: string): string | undefined => { const head = patternName.split(":")[0]!.trim().toLowerCase(); return STYLE_KITS.find(([style]) => head === style || head.startsWith(`${style} `) || (style === "glitch" && head.startsWith("glitch")))?.[1]; };
export const kitFor = (patternName: string): DrumKit | undefined => { const id = kitIdFor(patternName); return id ? KITS.find((k) => k.id === id) : undefined; };
