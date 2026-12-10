// What a manual itself says about a picture. The picture index of each book lists the captions printed on a
// picture's page, not which caption belongs to which picture, so a caption is paired with a picture only when
// the page has exactly as many captions as pictures (then they go in order); otherwise the page's captions are
// given as a list and nothing is claimed about which is which. No imports: the picture endpoint loads this.

export interface IndexedImage { file: string; page: number; chapter?: string; width: number; height: number; captions_on_page?: string[] }
export interface PictureAbout { page: number; chapter?: string; /** this picture's own caption, when the page's captions pair off with its pictures */ caption?: string; /** every caption printed on the page, when they cannot be paired */ onPage: string[] }

/** Pictures smaller than this are treated as icons everywhere in the app and are not counted. */
const isIcon = (i: IndexedImage) => i.width < 300 || i.height < 120;
const order = (file: string) => Number(/-(\d+)\.webp$/.exec(file)?.[1] ?? 0);

export function aboutPicture(images: readonly IndexedImage[], file: string): PictureAbout | undefined {
  const me = images.find((i) => i.file === file);
  if (!me) return undefined;
  const captions = (me.captions_on_page ?? []).map((c) => c.replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, 8);
  const page = images.filter((i) => i.page === me.page).sort((a, b) => order(a.file) - order(b.file));
  const base = { page: me.page, ...(me.chapter ? { chapter: me.chapter } : {}) };
  for (const set of [page, page.filter((i) => !isIcon(i))]) {
    const at = set.findIndex((i) => i.file === file);
    if (at >= 0 && set.length === captions.length) return { ...base, caption: captions[at]!, onPage: [] };
  }
  return { ...base, onPage: captions };
}
