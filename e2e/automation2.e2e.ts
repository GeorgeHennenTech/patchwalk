// The second half of the automation upgrades in a real browser: part of a line selected, moved, stretched and
// copied; and modulators: an LFO linked to a knob by clicking it, a drawn curve, and a follower of the drums.
import { expect, test, type Page } from "@playwright/test";
import { watchErrors } from "./helpers";

type Saved = { tracks: { id: string; kind: string; auto: { target: string; points: { at: number; v: number }[] }[]; devices: { id: string; p: Record<string, number> }[]; mods?: { kind: string; source: string; on: boolean; links: { target: string; amount: number }[]; points: unknown[] }[] }[] };
const saved = (page: Page): Promise<Saved> => page.evaluate(() => JSON.parse(localStorage.getItem("patchwalk.song.v1")!) as Saved);

test("part of a line is selected, moved, stretched, duplicated and deleted", async ({ page }) => {
  const errors = watchErrors(page);
  await page.setViewportSize({ width: 1500, height: 1000 });
  await page.goto("/");
  await page.getByRole("tab", { name: "Studio" }).click();
  const daw = page.locator(".daw2"), points = async () => (await saved(page)).tracks[0]!.auto[0]?.points ?? [];
  await daw.locator(".arr-clip").first().click();
  await daw.locator(".arr-row .trk-auto").first().click();
  const area = daw.locator(".auto-area").first(), sel = daw.locator(".auto-sel");
  await expect(area).toBeVisible();
  const box = (await area.boundingBox())!, mid = box.y + box.height / 2, x = (f: number) => box.x + box.width * f;
  // three points: low, high, low
  for (const [f, h] of [[0.05, 0.85], [0.15, 0.15], [0.25, 0.85]] as const) { await page.mouse.click(x(f), box.y + box.height * h); }
  await expect.poll(async () => (await points()).length).toBe(3);
  // Shift and drag selects; nothing is drawn by it
  await page.keyboard.down("Shift"); await page.mouse.move(x(0.03), mid); await page.mouse.down(); await page.mouse.move(x(0.27), mid, { steps: 6 }); await page.mouse.up(); await page.keyboard.up("Shift");
  await expect(sel).toBeVisible(); await expect(sel).toBeFocused();
  expect((await points()).length).toBe(3);
  const peak = async () => (await points()).reduce((a, p) => (p.v > a.v ? p : a)), was = (await peak()).at;
  // dragged along, it takes the line with it
  await page.mouse.move(x(0.1), mid); await page.mouse.down(); await page.mouse.move(x(0.4), mid, { steps: 8 }); await page.mouse.up();
  await expect.poll(async () => (await peak()).at).toBeGreaterThan(was + 4);
  // its right end stretches it
  const moved = (await peak()).at, r = (await sel.boundingBox())!;
  await page.mouse.move(r.x + r.width, mid); await page.mouse.down(); await page.mouse.move(r.x + r.width + box.width * 0.15, mid, { steps: 6 }); await page.mouse.up();
  await expect.poll(async () => (await peak()).at).toBeGreaterThan(moved);
  await expect.poll(async () => (await sel.boundingBox())!.width).toBeGreaterThan(r.width + 20);
  // copied with the keys, put back by undo-able deletes, and the Shape menu knows about it
  const count = (await points()).length;
  await page.keyboard.press("Control+c"); await page.keyboard.press("Delete");
  await expect.poll(async () => (await points()).length).toBeLessThan(count);
  await page.keyboard.press("Control+v");
  await expect.poll(async () => (await peak()).v).toBeGreaterThan(0.6);
  expect((await saved(page)).tracks[0]!.auto.length).toBe(1);
  await expect(daw.locator(".auto-shape").first().locator("optgroup").first()).toHaveAttribute("label", "The selected part");
  await daw.locator(".auto-shape").first().selectOption("part:flip");
  await expect.poll(async () => { const p = await points(), s = p.filter((q) => q.v < 0.4); return s.length; }).toBeGreaterThan(0);
  if (process.env.SHOTS) await page.screenshot({ path: "shots/lane.png" });
  await sel.press("Escape"); await expect(sel).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("an LFO, a curve and a follower move knobs while the song plays, and the knobs stay where they were set", async ({ page }) => {
  const errors = watchErrors(page);
  await page.setViewportSize({ width: 1500, height: 1100 });
  await page.goto("/");
  await page.getByRole("tab", { name: "Studio" }).click();
  const daw = page.locator(".daw2");
  await daw.locator(".arr-clip").first().click();
  await daw.getByRole("tab", { name: "Device", exact: true }).click();
  await expect(daw.locator(".mods")).toBeVisible();
  await daw.getByLabel("Add an effect", { exact: true }).first().selectOption("delay");
  const mods = daw.locator(".mods"), knob = daw.locator(".chain.audio .dev-knob").first();
  await expect(knob).toBeVisible();
  await mods.getByRole("button", { name: "+ LFO" }).click();
  await mods.getByRole("button", { name: "Link a knob" }).click();
  await expect(knob).toHaveClass(/picking/);
  await knob.locator(".knob").click();
  await expect(knob).not.toHaveClass(/picking/);
  await expect(knob.locator(".knob-mod")).toBeVisible();
  const first = async () => (await saved(page)).tracks.find((t) => t.mods?.length);
  await expect.poll(async () => (await first())?.mods?.[0]?.links.length).toBe(1);
  const set = JSON.stringify((await first())!.devices);
  // a curve with a ready-made shape, linked from the list; a follower that listens to another track
  await mods.getByRole("button", { name: "+ Curve" }).click();
  await mods.getByLabel("Draw a shape as the curve of Curve 2").selectOption("Sine");
  await mods.getByLabel("Link Curve 2 to a setting").selectOption("level");
  await mods.getByRole("button", { name: "+ Follower" }).click();
  await mods.getByLabel("Follower 3 listens to").selectOption({ index: 1 });
  await mods.getByLabel("Link Follower 3 to a setting").selectOption("pan");
  await expect.poll(async () => (await first())?.mods?.map((m) => m.links.length)).toEqual([1, 1, 1]);
  expect((await first())!.mods![1]!.points.length).toBeGreaterThan(4);
  // playing: the dot on the knob moves, the follower hears the other track, and nothing is written to the song
  await daw.getByRole("button", { name: "▶ Play" }).click();
  const dot = knob.locator(".knob-moved");
  await expect(dot).toHaveCSS("opacity", "1");
  const places = new Set<string | null>(); for (let i = 0; i < 12; i++) { places.add(await dot.getAttribute("cx")); await page.waitForTimeout(90); }
  expect(places.size).toBeGreaterThan(4);
  const heard = mods.getByLabel("Follower 3", { exact: true }).locator(".mod-now span");
  await expect.poll(async () => heard.evaluate((e) => parseFloat((e as HTMLElement).style.width) || 0), { timeout: 15000, intervals: [30] }).toBeGreaterThan(2);
  if (process.env.SHOTS) await page.screenshot({ path: "shots/mods.png" });
  expect(JSON.stringify((await first())!.devices)).toBe(set);
  await daw.getByRole("button", { name: "■ Stop" }).click();
  await expect(dot).toHaveCSS("opacity", "0");
  // off, and gone
  await mods.getByRole("button", { name: "LFO 1 on" }).click();
  await expect(knob.locator(".knob-mod")).toHaveCount(0);
  await mods.getByRole("button", { name: "Remove LFO 1" }).click();
  await expect.poll(async () => (await first())?.mods?.length).toBe(2);
  expect(errors).toEqual([]);
});

test("an exported file carries the modulation: an LFO on the master, and a follower that hears the drums", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/");
  await page.getByRole("tab", { name: "Studio" }).click();
  await expect.poll(async () => page.evaluate(() => !!localStorage.getItem("patchwalk.song.v1") || !!document.querySelector(".daw2 .arr-clip"))).toBe(true);
  const r = await page.evaluate(async () => {
    const at = (p: string) => import(/* @vite-ignore */ p);
    const S = await at("/src/daw/song.ts"), M = await at("/src/daw/modulate.ts"), R = await at("/src/daw/render.ts");
    // four on the floor on the drums, two bars, nothing else
    let song = S.addClip(S.newSong(), "t1", 0).song ?? S.addClip(S.newSong(), "t1", 0); song = { ...song, bars: 2 };
    song.tracks[0].clips = [{ id: "c1", start: 0, bars: 1, hits: song.tracks[0].pads.map((_: unknown, i: number) => Array.from({ length: 16 }, (_x, k) => (i === 0 && k % 4 === 0 ? 2 : 0))) }];
    const energy = async (s: unknown) => { const { wav } = await R.renderSong(s, () => undefined), ctx = new OfflineAudioContext(2, 1, 44100), d = (await ctx.decodeAudioData(wav.buffer)).getChannelData(0), part = (a: number, b: number) => { let e = 0; for (let i = Math.round(a * 44100); i < b * 44100; i++) e += d[i]! ** 2; return Math.sqrt(e); }; return [part(0.1, 0.9), part(1.1, 1.9)]; };
    const lfo = { ...M.addMod([], "lfo")[0], shape: 4, rate: 16, links: [{ target: "level", amount: 0.5 }] }, follow = { ...M.addMod([], "follow")[0], source: "t1", gain: 12, fall: 1000, links: [{ target: "level", amount: -0.7 }] };
    return { plain: await energy(song), lfo: await energy(S.setMods(song, "master", [lfo])), follow: await energy(S.setMods(song, "master", [follow])) };
  });
  expect(r.plain[0]).toBeGreaterThan(1);
  expect(r.lfo[0]! / r.plain[0]!).toBeGreaterThan(1.05); expect(r.lfo[1]! / r.plain[1]!).toBeLessThan(0.6);
  expect(r.follow[0]! / r.plain[0]!).toBeLessThan(0.7);
  expect(errors).toEqual([]);
});
