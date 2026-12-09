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
export const FOLDERS_MOST = 60, FOLDER_NAME_MOST = 40;
export const NO_FOLDERS: Folders = { names: [], of: {}, shut: [] };

/** A typed folder name made safe: trimmed, one line, not too long. Empty when nothing usable is left. */
export const folderName = (raw: string): string => raw.replace(/\s+/g, " ").trim().slice(0, FOLDER_NAME_MOST);
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const find = (f: Folders, name: string) => f.names.find((n) => same(n, name));

/** A new folder. Unchanged when the name is empty, already taken (whatever its capitals) or there are too many. */
export function addFolder(f: Folders, raw: string): Folders {
  const name = folderName(raw);
  return !name || find(f, name) || f.names.length >= FOLDERS_MOST ? f : { ...f, names: [...f.names, name] };
}
/** A folder under a new name; its sounds stay in it. Unchanged when the new name is empty or taken by another. */
export function renameFolder(f: Folders, from: string, raw: string): Folders {
  const to = folderName(raw), old = find(f, from), taken = find(f, to);
  if (!old || !to || (taken && taken !== old) || to === old) return f;
  return { names: f.names.map((n) => (n === old ? to : n)), of: Object.fromEntries(Object.entries(f.of).map(([id, n]) => [id, n === old ? to : n])), shut: f.shut.map((n) => (n === old ? to : n)) };
}
/** A folder taken away. Its sounds are not deleted: they become loose. */
export function removeFolder(f: Folders, name: string): Folders {
  const old = find(f, name);
  if (!old) return f;
  return { names: f.names.filter((n) => n !== old), of: Object.fromEntries(Object.entries(f.of).filter(([, n]) => n !== old)), shut: f.shut.filter((n) => n !== old) };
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
export function grouped<T extends { id: string }>(f: Folders, sounds: readonly T[]): { folders: { name: string; sounds: T[]; shut: boolean }[]; loose: T[] } {
  const by = new Map<string, T[]>(f.names.map((n) => [n, []])), loose: T[] = [];
  for (const s of sounds) { const list = by.get(f.of[s.id] ?? ""); if (list) list.push(s); else loose.push(s); }
  return { folders: f.names.map((name) => ({ name, sounds: by.get(name)!, shut: f.shut.includes(name) })), loose };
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

const KEY = "patchwalk.samplefolders.v1";
export function loadFolders(): Folders { try { return tidyFolders(JSON.parse(localStorage.getItem(KEY) ?? "null")); } catch { return NO_FOLDERS; } }
export function saveFolders(f: Folders): void { try { localStorage.setItem(KEY, JSON.stringify(f)); } catch { /* not remembered: the sounds themselves are unaffected */ } }
