// Folders for the Studio's sound files. A folder is only a name: which folder a sound is in is kept
// beside the sounds, not inside them, so a sound's id (made from its bytes) and every pad, clip and
// song that uses it are untouched by filing. Kept in this browser.

export interface Folders {
  /** Folder names in the order they were made. A folder may be empty. */
  names: string[];
  /** Which folder each filed sound is in, by sound id. A sound not listed is loose. */
  of: Record<string, string>;
  /** Folders folded shut. */
  shut: string[];
}
/** A folder's name is its path: "JC/Kicks" is the folder Kicks inside the folder JC. Three levels at most. */
export const FOLDERS_MOST = 200, FOLDER_NAME_MOST = 40, FOLDER_DEPTH = 3;
export const NO_FOLDERS: Folders = { names: [], of: {}, shut: [] };

/** A typed folder name made safe: trimmed, one line, not too long. Empty when nothing usable is left. */
export const folderName = (raw: string): string => raw.split("/").map((p) => p.replace(/\s+/g, " ").trim().slice(0, FOLDER_NAME_MOST)).filter(Boolean).slice(0, FOLDER_DEPTH).join("/");
/** The last part of a folder's path (what is shown), the folder it is inside ("" at the top), and how deep it is (0 at the top). */
export const leafOf = (name: string): string => name.split("/").pop() ?? "";
export const parentOf = (name: string): string => name.split("/").slice(0, -1).join("/");
export const depthOf = (name: string): number => name.split("/").length - 1;
const under = (name: string, top: string) => name === top || name.startsWith(`${top}/`);
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const find = (f: Folders, name: string) => f.names.find((n) => same(n, name));

/** A new folder. Unchanged when the name is empty, already taken (whatever its capitals) or there are too many. */
export function addFolder(f: Folders, raw: string): Folders {
  const name = folderName(raw);
  if (!name || find(f, name)) return f;
  // the folders it sits inside are made too, and one already there keeps its own spelling
  let names = f.names, at = "";
  for (const p of name.split("/")) { const want = at ? `${at}/${p}` : p, have = names.find((n) => same(n, want)); if (have) at = have; else { names = [...names, want]; at = want; } }
  return names.length > FOLDERS_MOST ? f : { ...f, names };
}
/** A folder under a new name; its sounds stay in it. Unchanged when the new name is empty or taken by another. */
export function renameFolder(f: Folders, from: string, raw: string): Folders {
  const to = folderName(raw), old = find(f, from), taken = find(f, to);
  if (!old || !to || (taken && taken !== old) || to === old) return f;
  const re = (n: string) => (under(n, old) ? to + n.slice(old.length) : n); // the folders inside it move with it
  if (f.names.some((n) => under(n, old) && depthOf(re(n)) >= FOLDER_DEPTH)) return f;
  const moved: Folders = { names: f.names.map(re), of: Object.fromEntries(Object.entries(f.of).map(([id, n]) => [id, re(n)])), shut: f.shut.map(re) };
  // a folder renamed into another gets the folders it now sits inside, if they are not there
  const up = to.split("/").slice(0, -1).map((_, k, all) => all.slice(0, k + 1).join("/")).filter((a) => !moved.names.some((n) => same(n, a)));
  return up.length ? { ...moved, names: [...moved.names, ...up] } : moved;
}
/** A folder taken away. Its sounds are not deleted: they become loose. */
export function removeFolder(f: Folders, name: string): Folders {
  const old = find(f, name);
  if (!old) return f;
  return { names: f.names.filter((n) => !under(n, old)), of: Object.fromEntries(Object.entries(f.of).filter(([, n]) => !under(n, old))), shut: f.shut.filter((n) => !under(n, old)) };
}
/** Sounds put in a folder, which is made if it is not there; an empty name takes them out of their folders. */
export function fileSounds(f: Folders, ids: readonly string[], raw: string): Folders {
  const name = folderName(raw);
  if (!name) { const of = { ...f.of }; for (const id of ids) delete of[id]; return { ...f, of }; }
  const made = addFolder(f, name), to = find(made, name);
  if (!to) return f; // no room for another folder
  return { ...made, of: { ...made.of, ...Object.fromEntries(ids.map((id) => [id, to])) } };
}
export const toggleFolder = (f: Folders, name: string): Folders => ({ ...f, shut: f.shut.includes(name) ? f.shut.filter((n) => n !== name) : [...f.shut, name] });
export const folderOf = (f: Folders, id: string): string => f.of[id] ?? "";

/** The sounds sorted into their folders (in folder order, empty ones included) and the loose ones. */
export interface FolderRow<T> { name: string; /** the last part of the path */ label: string; depth: number; sounds: T[]; /** its own sounds and those of the folders inside it */ count: number; shut: boolean; /** a folder it sits inside is folded shut */ hidden: boolean }
export function grouped<T extends { id: string }>(f: Folders, sounds: readonly T[]): { folders: FolderRow<T>[]; loose: T[] } {
  const by = new Map<string, T[]>(f.names.map((n) => [n, []])), loose: T[] = [];
  for (const s of sounds) { const list = by.get(f.of[s.id] ?? ""); if (list) list.push(s); else loose.push(s); }
  // each folder straight after the folder it is inside, otherwise in the order they were made
  const order: string[] = [], walk = (top: string) => { for (const n of f.names) if (parentOf(n) === top) { order.push(n); walk(n); } };
  walk("");
  for (const n of f.names) if (!order.includes(n)) order.push(n);
  return { folders: order.map((name) => ({ name, label: leafOf(name), depth: depthOf(name), sounds: by.get(name)!, count: f.names.filter((n) => under(n, name)).reduce((sum, n) => sum + by.get(n)!.length, 0), shut: f.shut.includes(name), hidden: f.shut.some((x) => x !== name && under(name, x)) })), loose };
}

/** Stored data made safe: names tidied and unique, sounds only in folders that exist. `have` drops sounds that are gone. */
export function tidyFolders(raw: unknown, have?: ReadonlySet<string>): Folders {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  let out: Folders = NO_FOLDERS;
  for (const n of Array.isArray(r.names) ? r.names : []) if (typeof n === "string") out = addFolder(out, n);
  const of: Record<string, string> = {};
  for (const [id, n] of Object.entries(r.of && typeof r.of === "object" ? (r.of as Record<string, unknown>) : {})) {
    const to = typeof n === "string" ? find(out, folderName(n)) : undefined;
    if (to && (!have || have.has(id))) of[id] = to;
  }
  return { names: out.names, of, shut: (Array.isArray(r.shut) ? r.shut : []).filter((n): n is string => typeof n === "string" && out.names.includes(n)) };
}

// ---- Sorting by name ----
// A sound's name read as words: lower case, separators as spaces, letters and digits apart ("Kick_01" is "kick 01").
const words = (name: string): string => ` ${name.toLowerCase().replace(/([a-z])(\d)/g, "$1 $2").replace(/(\d)([a-z])/g, "$1 $2").replace(/[^a-z0-9]+/g, " ").trim()} `;
/** What kind of sound a name says it is, first match wins. Our own word lists; a name that says nothing gives "". */
const KIND_WORDS: [string, RegExp][] = [
  ["Loops", / (loops?|breaks?|breakbeat|bpm|groove|fill) /],
  ["Kicks", / (kick\w*|kik|kck|bd|bass ?drum) /],
  ["Snares", / (snare\w*|snr|sd|rim|rims|rimshot\w*) /],
  ["Claps", / (clap\w*|clp|snap|snaps) /],
  ["Hats", / (hat|hats|hh|chh|ohh|hi ?hat\w*|closed|open) /],
  ["Cymbals", / (cymbal\w*|crash\w*|ride|rides|splash|china) /],
  ["Toms", / (tom|toms) /],
  ["Percussion", / (perc\w*|conga\w*|bongo\w*|shaker\w*|tamb\w*|cowbell\w*|clave\w*|wood\w*|tabla|djembe|triangle|block|click|clicks|tick|ticks) /],
  ["Bass", / (bass\w*|sub|subs|reese|growl\w*|wobble\w*|808|neuro) /],
  ["Vocals", / (vox|vocal\w*|voice\w*|chant\w*|speech|spoken|talk) /],
  ["FX", / (fx|sfx|riser\w*|rise|impact\w*|sweep\w*|whoosh\w*|downlifter|uplifter|noise|glitch\w*|foley|texture\w*|atmos\w*|ambien\w*|drone\w*|zap|zaps|laser\w*|hit|hits|stutter\w*) /],
  ["Synths", / (synth\w*|lead|leads|pad|pads|pluck\w*|chord\w*|stab|stabs|arp|arps|keys|piano|bell|bells) /],
];
export const kindOf = (name: string): string => { const w = words(name); return KIND_WORDS.find(([, re]) => re.test(w))?.[0] ?? ""; };
/** Sample packs the owner files by their initials: the tag as it appears in a file's name or path. */
const PACK_WORDS: [string, RegExp][] = [["JC", / (jc|jade ?cicada) /], ["RL", / (rl|resonant ?language) /]];
export const packOf = (name: string): string => { const w = words(name); return PACK_WORDS.find(([, re]) => re.test(w))?.[0] ?? ""; };
/** The folder a sound's name (and, when given, the path it came from) suggests: "JC/Kicks" (Kicks inside JC), "Snares", "RL"; "" when it says nothing. */
export function guessFolder(name: string, path = ""): string {
  const pack = packOf(`${path} ${name}`), kind = kindOf(name) || kindOf(path.split("/").slice(0, -1).join(" "));
  return folderName(pack && kind ? `${pack}/${kind}` : pack || kind);
}
/** Every loose sound filed where its name suggests. Sounds already in a folder, and names that say nothing, are left alone. */
export function autoFile(f: Folders, sounds: readonly { id: string; name: string }[]): { folders: Folders; moved: number; left: number } {
  let out = f, moved = 0, left = 0;
  for (const s of sounds) {
    if (out.of[s.id]) continue;
    const to = guessFolder(s.name), next = to ? fileSounds(out, [s.id], to) : out;
    if (next === out) left++; else { out = next; moved++; }
  }
  return { folders: out, moved, left };
}
/** Does a file's path carry any of these words (whole words, any capitals)? No words means yes. */
export function pathHas(path: string, wanted: readonly string[]): boolean {
  const w = words(path), list = wanted.map((x) => words(x).trim()).filter(Boolean);
  return list.length === 0 || list.some((x) => w.includes(` ${x} `));
}

const KEY = "patchwalk.samplefolders.v1";
export function loadFolders(): Folders { try { return tidyFolders(JSON.parse(localStorage.getItem(KEY) ?? "null")); } catch { return NO_FOLDERS; } }
export function saveFolders(f: Folders): void { try { localStorage.setItem(KEY, JSON.stringify(f)); } catch { /* not remembered: the sounds themselves are unaffected */ } }
