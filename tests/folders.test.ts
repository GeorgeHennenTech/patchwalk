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

import { autoFile, guessFolder, kindOf, packOf, pathHas, NO_FOLDERS as EMPTY } from "../src/daw/folders";

describe("sorting sounds by name", () => {
  it("reads the kind of sound from its name", () => {
    expect(kindOf("Kick_01")).toBe("Kicks");
    expect(kindOf("JC-Snare tight 3")).toBe("Snares");
    expect(kindOf("closed hat 12")).toBe("Hats");
    expect(kindOf("808 long")).toBe("Bass");
    expect(kindOf("Bass Drum 2")).toBe("Kicks");
    expect(kindOf("drum loop 140bpm kick")).toBe("Loops");
    expect(kindOf("riser04")).toBe("FX");
    expect(kindOf("thing 7")).toBe("");
    expect(kindOf("tomorrow")).toBe("");
  });
  it("reads the pack's initials from the name or the path", () => {
    expect(packOf("JC_Kick_01")).toBe("JC");
    expect(packOf("Resonant Language - perc")).toBe("RL");
    expect(packOf("project clap")).toBe("");
    expect(guessFolder("Kick 01", "Music/Jade Cicada/Drums/Kick 01.wav")).toBe("JC/Kicks");
    expect(guessFolder("weird 01", "Music/RL pack/Snares/weird 01.wav")).toBe("RL/Snares");
    expect(guessFolder("weird 01", "Music/RL pack/stuff/weird 01.wav")).toBe("RL");
    expect(guessFolder("weird 01")).toBe("");
  });
  it("files only the loose sounds whose names say something", () => {
    const sounds = [{ id: "a", name: "kick 1" }, { id: "b", name: "RL snare" }, { id: "c", name: "mystery" }, { id: "d", name: "hat" }];
    const start = { ...EMPTY, names: ["Mine"], of: { d: "Mine" } };
    const r = autoFile(start, sounds);
    expect(r.moved).toBe(2);
    expect(r.left).toBe(1);
    expect(r.folders.of).toEqual({ d: "Mine", a: "Kicks", b: "RL/Snares" });
    expect(r.folders.names).toEqual(["Mine", "Kicks", "RL", "RL/Snares"]);
    expect(autoFile(r.folders, sounds).moved).toBe(0);
  });
  it("matches whole words of a path", () => {
    expect(pathHas("Music/JC Vol 2/kick.wav", ["jc", "rl"])).toBe(true);
    expect(pathHas("Music/Project/kick.wav", ["jc", "rl"])).toBe(false);
    expect(pathHas("Music/girl/kick.wav", ["rl"])).toBe(false);
    expect(pathHas("anything", [])).toBe(true);
  });
});

describe("folders inside folders", () => {
  it("makes the folders a path sits inside, keeps their spelling, and stops at three levels", () => {
    let f = addFolder(EMPTY, "jc");
    f = addFolder(f, "JC / Kicks ");
    expect(f.names).toEqual(["jc", "jc/Kicks"]);
    f = addFolder(f, "A/B/C/D");
    expect(f.names).toEqual(["jc", "jc/Kicks", "A", "A/B", "A/B/C"]);
  });
  it("lists each folder after the one it is inside, counts what is inside, and hides what a shut folder holds", () => {
    let f = addFolder(addFolder(addFolder(EMPTY, "Drums"), "Bass"), "Drums/Kicks");
    f = fileSounds(fileSounds(f, ["a"], "Drums/Kicks"), ["b"], "Drums");
    const g = grouped(toggleFolder(f, "Drums"), [{ id: "a" }, { id: "b" }, { id: "c" }]);
    expect(g.folders.map((x) => [x.name, x.label, x.depth, x.count, x.hidden])).toEqual([["Drums", "Drums", 0, 2, false], ["Drums/Kicks", "Kicks", 1, 1, true], ["Bass", "Bass", 0, 0, false]]);
    expect(g.loose.map((x) => x.id)).toEqual(["c"]);
  });
  it("renames and removes a folder together with the folders inside it", () => {
    let f = fileSounds(fileSounds(EMPTY, ["a"], "Drums/Kicks"), ["b"], "Drums");
    const r = renameFolder(f, "Drums", "Kit");
    expect(r.names).toEqual(["Kit", "Kit/Kicks"]);
    expect(r.of).toEqual({ a: "Kit/Kicks", b: "Kit" });
    f = removeFolder(r, "Kit");
    expect(f.names).toEqual([]);
    expect(f.of).toEqual({});
    expect(tidyFolders({ names: ["X/Y"], of: { a: "x/y" }, shut: ["X"] })).toEqual({ names: ["X", "X/Y"], of: { a: "X/Y" }, shut: ["X"] });
  });
});
