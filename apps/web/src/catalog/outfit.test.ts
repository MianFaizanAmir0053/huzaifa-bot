import { describe, expect, it } from "vitest";
import { bestPicks, cheaperInstead, goesWith, roleOf, seasonAt } from "./outfit";
import type { CatalogItem } from "./search";

let next = 0;
// Alike in everything a test doesn't name, so that what it names decides.
const item = (category: string, over: Partial<CatalogItem> = {}): CatalogItem => {
  next += 1;
  return {
    id: `id-${next}`,
    sku: `K${next}`,
    name: `Zorvane ${category}`,
    description: "",
    category,
    color: null,
    material: null,
    styleTags: [],
    aliases: [],
    pricePkr: 2_000,
    createdAt: "2026-11-01T00:00:00Z",
    variants: [{ size: "M", normalizedSize: "M", stockQty: 4 }],
    imagePaths: [],
    aiText: "",
    ...over,
  };
};
const named = (who: string, category: string, over: Partial<CatalogItem> = {}) => item(category, { name: `${who} Zorvane ${category}`, ...over });
const soldOut = [{ size: "M", normalizedSize: "M", stockQty: 0 }];
const plenty = [{ size: "M", normalizedSize: "M", stockQty: 40 }];
const kinds = (list: readonly CatalogItem[]) => list.map(({ category }) => category);
const january = new Date("2027-01-15T12:00:00Z");
const june = new Date("2027-06-15T12:00:00Z");

describe("the role of a piece", () => {
  it.each([
    ["Jeans", "bottom"],
    ["Trouser", "bottom"],
    ["cargo shorts", "bottom"],
    ["T-Shirt", "top"],
    ["polo shirt", "top"],
    ["casual shirt", "top"],
    ["kurta", "top"],
    ["mock neck", "top"],
    ["hoodie", "layer"],
    ["sweatshirt", "layer"],
    ["zipper", "layer"],
    ["puffer jacket", "layer"],
    ["waistcoat", "layer"],
    ["fleece", "layer"],
    ["tracksuit", "set"],
    ["co-ord set", "set"],
    ["socks", "extra"],
    ["belt", "extra"],
    ["cap", "extra"],
    ["shoes", null],
    ["shawl", null],
    ["perfume", null],
    ["", null],
  ])("%s: %s", (category, role) => expect(roleOf({ category })).toBe(role));
});

describe("the season of a day", () => {
  it("is Pakistan's, and open in March and October", () => {
    expect(["01", "03", "06", "10", "11"].map((month) => seasonAt(new Date(`2027-${month}-15T12:00:00Z`)))).toEqual(["winter", null, "summer", null, "winter"]);
    // Already the first of November in Karachi.
    expect(seasonAt(new Date("2026-10-31T20:00:00Z"))).toBe("winter");
  });
});

describe("what goes with a piece", () => {
  const hoodie = item("hoodie");
  const among = (catalog: readonly CatalogItem[], options: Parameters<typeof goesWith>[2] = {}) => goesWith(hoodie, catalog, { limit: 6, now: january, ...options });

  it("is a bottom for a hoodie, then a top, and never another layer", () => {
    expect(kinds(among([item("jacket"), item("sweater"), item("casual shirt"), item("jeans"), item("hoodie")]))).toEqual(["jeans", "casual shirt"]);
  });

  it("is never sold out, nor one that may not be shown again", () => {
    const [gone, seen, trouser] = [item("jeans", { variants: soldOut }), item("cargo pants"), item("trouser")];
    expect(among([gone, seen, trouser], { exclude: new Set([seen.id]) })).toEqual([trouser]);
  });

  it("is for the same person", () => {
    const [mens, ladies, kids, boys, girls] = [item("jeans"), named("Ladies", "jeans"), named("Kids", "jeans"), named("Boys", "jeans"), named("Girls", "jeans")];
    const all = [girls, boys, kids, ladies, mens];
    const fitting = (piece: CatalogItem) => goesWith(piece, all, { limit: 6, now: january, kind: () => true });
    expect(fitting(hoodie)).toEqual([mens]);
    expect(fitting(named("Ladies", "hoodie"))).toEqual([ladies]);
    // The plain kids' ones also for a boy, never a girl's.
    expect(fitting(named("Boys", "hoodie"))).toEqual([boys, kids]);
    expect(fitting(named("Kids", "hoodie"))[0]).toBe(kids);
    expect(fitting(named("Kids", "hoodie"))).not.toContain(mens);
  });

  it("is for the same weather, whatever the time of year", () => {
    const pieces = [item("shorts"), item("t-shirt"), item("jeans")];
    for (const now of [january, june]) expect(kinds(goesWith(item("jacket"), pieces, { limit: 6, now }))).toEqual(["jeans"]);
  });

  it("comes in their size as far as that is known, what surely does first", () => {
    const [no, unknown, yes] = [item("jeans"), item("trouser"), item("cargo pants")];
    const comesIn = (piece: CatalogItem) => (piece === no ? false : piece === yes ? true : null);
    expect(among([no, unknown, yes], { comesIn })).toEqual([yes, unknown]);
  });

  it("is one of a kind, or several of the kind they name, each design in one colour", () => {
    const [black, blue, other, shirt] = [item("jeans", { color: "Black" }), item("jeans", { color: "Blue" }), item("jeans"), item("casual shirt")];
    const all = [black, blue, other, shirt];
    const kind = (piece: CatalogItem) => piece.category === "jeans";
    const styleOf = (piece: Pick<CatalogItem, "id">) => (piece.id === blue.id ? black.id : piece.id);
    expect(kinds(among(all))).toEqual(["jeans", "casual shirt"]);
    expect(among(all, { kind })).toHaveLength(3);
    const designs = among(all, { kind, styleOf });
    expect(designs).toHaveLength(2);
    expect(designs).toContain(other);
  });

  it("is one they can see before its equal without a photo", () => {
    const [unseen, seen] = [item("jeans"), item("jeans", { imagePaths: ["a.webp"] })];
    expect(among([unseen, seen])).toEqual([seen]);
  });

  it("may end with socks bought along the way, never with a dear belt, unless they ask for belts", () => {
    const belt = item("belt", { pricePkr: 4_000 });
    const pieces = [belt, item("socks", { pricePkr: 300 }), item("casual shirt"), item("jeans")];
    expect(kinds(among(pieces, { limit: 3 }))).toEqual(["jeans", "casual shirt", "socks"]);
    expect(kinds(among(pieces, { limit: 2 }))).toEqual(["jeans", "casual shirt"]);
    expect(kinds(among(pieces, { limit: 4 }))).not.toContain("belt");
    expect(among(pieces, { kind: (piece) => piece.category === "belt" })).toEqual([belt]);
  });

  it("is no winter piece in June only for being something else", () => {
    const pieces = [item("hoodie"), item("polo"), item("t-shirt")];
    expect(kinds(goesWith(item("jeans"), pieces, { now: new Date("2026-06-15T08:00:00Z") })).sort()).toEqual(["polo", "t-shirt"]);
  });

  it("is a plain kids' piece before a girls' or a boys' one, for a child nobody called either", () => {
    const [trouser, girls, plain] = [named("Kids", "trouser"), named("Girls", "sweatshirt", { imagePaths: ["a.webp"] }), named("Kids", "sweater")];
    expect(goesWith(trouser, [girls, plain], { now: january })[0]).toBe(plain);
    expect(goesWith(trouser, [girls], { now: january })).toEqual([girls]);
  });

  it("is never one marked (L): ladies' or large, nobody knows", () => {
    expect(kinds(among([item("jeans", { name: "Zorvane Jeans (L)" }), item("cargo pants", { name: "Zorvane Cargo (L)(2)" }), item("trouser")]))).toEqual(["trouser"]);
  });

  it("is nothing for a piece of no known kind", () => {
    expect(goesWith(item("shawl"), [item("jeans"), item("casual shirt")], { now: january })).toEqual([]);
  });
});

describe("the shop window", () => {
  it("shows one of each role, not the same thing three times", () => {
    const pieces = [item("jeans"), item("trouser"), item("cargo pants"), item("casual shirt"), item("waistcoat")];
    expect(new Set(bestPicks(pieces, { now: january }).map(roleOf))).toEqual(new Set(["bottom", "top", "layer"]));
  });

  it("is dressed for the time of year", () => {
    const pieces = [item("hoodie", { imagePaths: ["a.webp"] }), item("t-shirt"), item("jeans"), item("casual shirt")];
    expect(kinds(bestPicks(pieces, { now: january }))).toEqual(["hoodie", "jeans", "casual shirt"]);
    expect(kinds(bestPicks(pieces, { now: june }))).toEqual(["t-shirt", "jeans", "casual shirt"]);
  });

  it("has no socks while there are clothes", () => {
    const socks = item("socks", { imagePaths: ["a.webp"], variants: plenty });
    expect(kinds(bestPicks([socks, item("jeans"), item("trouser"), item("casual shirt")], { now: january }))).not.toContain("socks");
    expect(kinds(bestPicks([socks, item("jeans")], { now: january }))).toEqual(["jeans", "socks"]);
  });

  it("puts grown-ups' pieces before a child's, unless they shop for one", () => {
    const child = named("Kids", "hoodie", { imagePaths: ["a.webp"], variants: plenty });
    const pieces = [child, item("hoodie"), item("jeans"), item("casual shirt")];
    expect(bestPicks(pieces, { now: january })).not.toContain(child);
    expect(bestPicks(pieces, { now: january, leansTo: (piece) => piece === child })[0]).toBe(child);
    // Nor to fill a place while there is anything else to wear.
    expect(bestPicks([...pieces, item("waistcoat")], { now: january, limit: 4 })).not.toContain(child);
  });

  it("puts what can be seen first", () => {
    const seen = item("casual shirt", { imagePaths: ["a.webp"] });
    expect(bestPicks([item("jeans", { variants: plenty }), item("trouser"), seen], { now: january })[0]).toBe(seen);
  });
});

describe("cheaper instead", () => {
  it("is another piece for the same job, the dearest of the cheaper ones first", () => {
    const hoodie = item("hoodie", { pricePkr: 3_000 });
    const pieces = [item("sweatshirt", { pricePkr: 1_800 }), item("zipper", { pricePkr: 2_500 }), item("jacket", { pricePkr: 4_000 }), item("sweater", { pricePkr: 3_000 }), item("jeans", { pricePkr: 1_500 })];
    expect(kinds(cheaperInstead(hoodie, pieces))).toEqual(["zipper", "sweatshirt"]);
  });

  it("is no cap for a belt, and no shorts for jeans in January", () => {
    expect(cheaperInstead(item("belt", { pricePkr: 900 }), [item("cap", { pricePkr: 500 })], { now: january })).toEqual([]);
    expect(kinds(cheaperInstead(item("jeans", { pricePkr: 3_000 }), [item("shorts", { pricePkr: 900 }), item("trouser", { pricePkr: 1_500 })], { now: january }))).toEqual(["trouser"]);
  });

  it("names each design once", () => {
    const [black, blue, other] = [item("sweater", { color: "Black", pricePkr: 1_900 }), item("sweater", { color: "Blue", pricePkr: 1_800 }), item("sweatshirt", { pricePkr: 1_500 })];
    const styleOf = (piece: Pick<CatalogItem, "id">) => (piece.id === blue.id ? black.id : piece.id);
    expect(cheaperInstead(item("hoodie"), [blue, other, black], { styleOf })).toEqual([black, other]);
  });
});
