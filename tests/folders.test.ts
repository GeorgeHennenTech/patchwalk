import { describe, expect, it } from "vitest";
import { addFolder, fileSounds, folderName, folderOf, FOLDERS_MOST, grouped, NO_FOLDERS, removeFolder, renameFolder, tidyFolders, toggleFolder } from "../src/daw/folders";

const sounds = [{ id: "h1", name: "Kick" }, { id: "h2", name: "Snare" }, { id: "h3", name: "Vox" }];

describe("sample folders", () => {
  it("makes folders, refusing empty and repeated names", () => {
    let f = addFolder(NO_FOLDERS, "  Kicks  ");
    expect(f.names).toEqual(["Kicks"]);
    expect(addFolder(f, "kicks")).toBe(f);
    expect(addFolder(f, "   ")).toBe(f);
    for (let i = 0; i < FOLDERS_MOST + 5; i++) f = addFolder(f, `F${i}`);
    expect(f.names).toHaveLength(FOLDERS_MOST);
    expect(folderName("a\n  b")).toBe("a b");
    expect(folderName("x".repeat(90))).toHaveLength(40);
  });
  it("files sounds, making the folder if needed, and takes them out again", () => {
    let f = fileSounds(NO_FOLDERS, ["h1", "h2"], "Drums");
    expect(f.names).toEqual(["Drums"]);
    expect(folderOf(f, "h1")).toBe("Drums");
    f = fileSounds(f, ["h2"], "drums"); // same folder whatever the capitals
    expect(f.names).toEqual(["Drums"]);
    f = fileSounds(f, ["h1"], "");
    expect(folderOf(f, "h1")).toBe("");
    expect(folderOf(f, "h2")).toBe("Drums");
  });
  it("groups sounds by folder, empty folders included, the rest loose", () => {
    const f = toggleFolder(addFolder(fileSounds(NO_FOLDERS, ["h2"], "Drums"), "Empty"), "Empty");
    const g = grouped(f, sounds);
    expect(g.folders.map((x) => [x.name, x.sounds.map((s) => s.id), x.shut])).toEqual([["Drums", ["h2"], false], ["Empty", [], true]]);
    expect(g.loose.map((s) => s.id)).toEqual(["h1", "h3"]);
  });
  it("renames a folder with its sounds, and refuses a name another folder has", () => {
    const f = addFolder(fileSounds(NO_FOLDERS, ["h1"], "Drums"), "Vocals");
    const r = renameFolder(toggleFolder(f, "Drums"), "Drums", "Hits");
    expect(r.names).toEqual(["Hits", "Vocals"]);
    expect(folderOf(r, "h1")).toBe("Hits");
    expect(r.shut).toEqual(["Hits"]);
    expect(renameFolder(f, "Drums", "vocals")).toBe(f);
    expect(renameFolder(f, "Drums", "DRUMS").names[0]).toBe("DRUMS");
    expect(renameFolder(f, "Nope", "X")).toBe(f);
  });
  it("removing a folder keeps its sounds, loose", () => {
    const f = removeFolder(fileSounds(NO_FOLDERS, ["h1", "h2"], "Drums"), "Drums");
    expect(f).toEqual({ names: [], of: {}, shut: [] });
    expect(grouped(f, sounds).loose).toHaveLength(3);
  });
  it("makes stored data safe", () => {
    expect(tidyFolders(null)).toEqual(NO_FOLDERS);
    expect(tidyFolders("x")).toEqual(NO_FOLDERS);
    const t = tidyFolders({ names: ["A", "a", 5, " B "], of: { h1: "A", h2: "Gone", h9: "B", h3: 4 }, shut: ["B", "Gone", 1] }, new Set(["h1", "h2", "h3"]));
    expect(t).toEqual({ names: ["A", "B"], of: { h1: "A" }, shut: ["B"] });
  });
});
