import { describe, expect, it } from "vitest";
import { aboutPicture, type IndexedImage } from "../src/library/captions";

const img = (file: string, page: number, w: number, h: number, caps: string[]): IndexedImage => ({ file, page, chapter: "Mixing", width: w, height: h, captions_on_page: caps });

const A = "ableton-live-11-manual";

describe("what a book says about a picture", () => {
  it("says nothing about a picture in a book whose captions were not checked", () => {
    const caps = ["This manual should answer any questions you have about using it.", "ADVANCED VIEW."];
    const images = [img("p005-1.webp", 5, 1396, 1164, caps), img("p005-2.webp", 5, 1400, 1186, caps)];
    expect(aboutPicture(images, "p005-2.webp", "rift-manual")).toEqual({ captioned: false, page: 5, chapter: "Mixing", onPage: [] });
    expect(aboutPicture(images, "p005-2.webp")!.captioned).toBe(false);
  });
  it("pairs captions with pictures in order when the page has as many of each", () => {
    const caps = ["Device Activator Switches.", "The Level Meters Between Devices in a Chain."];
    const images = [img("p311-1.webp", 311, 675, 151, caps), img("p311-2.webp", 311, 1254, 392, caps)];
    expect(aboutPicture(images, "p311-2.webp", A)).toEqual({ captioned: true, page: 311, chapter: "Mixing", caption: caps[1], onPage: [] });
    expect(aboutPicture(images, "p311-1.webp", A)!.caption).toBe(caps[0]);
  });
  it("leaves icons out of the count when that makes the numbers agree", () => {
    const caps = ["A.", "B."];
    const images = [img("p9-1.webp", 9, 40, 40, caps), img("p9-2.webp", 9, 800, 300, caps), img("p9-3.webp", 9, 800, 300, caps)];
    expect(aboutPicture(images, "p9-3.webp", A)!.caption).toBe("B.");
  });
  it("claims nothing when they cannot be paired: it lists the page's captions", () => {
    const caps = ["One.", "Two.", "Three."];
    const images = [img("p275-1.webp", 275, 242, 281, caps), img("p275-2.webp", 275, 1299, 304, caps), img("p275-3.webp", 275, 237, 219, caps), img("p275-4.webp", 275, 576, 245, caps)];
    const a = aboutPicture(images, "p275-2.webp", A)!;
    expect(a.caption).toBeUndefined(); expect(a.onPage).toEqual(caps);
    expect(aboutPicture(images, "nope.webp", A)).toBeUndefined();
  });
});
