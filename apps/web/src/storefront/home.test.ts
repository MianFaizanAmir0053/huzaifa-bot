import { describe, expect, it } from "vitest";
import type { StoreItem } from "./filter";
import { homeOf, seasonNow } from "./home";
import { categoryName } from "./types";

let next = 0;
function item(over: Partial<StoreItem> = {}): StoreItem {
  next += 1;
  return {
    id: `id-${next}`, sku: `K${next}`, name: "Zara Hoodie", description: "", category: "hoodie", color: null, material: null, styleTags: [], aliases: [],
    pricePkr: 2_000, compareAtPricePkr: null, featured: false, styleGroup: null, createdAt: "2026-01-01T00:00:00Z",
    variants: [{ size: "L", normalizedSize: "L", stockQty: 5 }], imagePaths: [], aiText: "", ...over,
  };
}
const many = (count: number, over: Partial<StoreItem> = {}) => Array.from({ length: count }, () => item(over));
const winter = new Date(2026, 11, 31);
const summer = new Date(2026, 5, 1);

describe("home page", () => {
  it("knows the season", () => {
    expect([0, 1, 2, 5, 8, 9, 11].map((month) => seasonNow(new Date(2026, month, 15)))).toEqual(["winter", "winter", "summer", "summer", "summer", "winter", "winter"]);
  });

  it("opens with featured pieces, then photos that suit the season, and never with what's sold out", () => {
    const featured = item({ featured: true, name: "Mix Belt", category: "belt", imagePaths: ["d"] });
    const noPhoto = item({ featured: true, name: "Mix Jeans", category: "jeans" });
    const photo = item({ imagePaths: ["a"] });
    const tee = item({ imagePaths: ["b"], name: "Zara T Shirt", category: "t-shirt" });
    const gone = item({ imagePaths: ["c"], featured: true, variants: [{ size: "L", normalizedSize: "L", stockQty: 0 }] });
    const rest = ["jeans", "trouser", "shirt", "socks", "sweater", "zipper"].flatMap((category) => many(6, { category, name: `Mix ${category}` }));
    const all = [...rest, tee, photo, gone, noPhoto, featured];
    const { hero, rail } = homeOf(all, winter);
    expect(hero).toEqual([featured, photo, tee]);
    expect(homeOf([...all], summer).hero).toEqual([featured, tee, photo]);
    // Featured without a photo: first among its own kind instead.
    expect(rail.find(({ value }) => value === "jeans")!.pieces[0]).toBe(noPhoto);
    expect(homeOf(rest, winter).hero).toEqual([]);
  });

  it("shows a piece in one place while there are others, and one colour per design", () => {
    const all = [...many(14, { imagePaths: ["a"] }), ...many(4, { styleGroup: "G", color: "Red" })];
    const { hero, doors, shelves, rail } = homeOf(all, winter);
    const shown = [...hero, ...doors.flatMap(({ pictures }) => pictures.map((picture) => picture.item)), ...shelves.flatMap(({ pieces }) => pieces)];
    expect([hero.length, doors.length, shelves.length, rail.length]).toEqual([3, 1, 1, 0]);
    expect(new Set(shown).size).toBe(shown.length);
    expect(shown.filter(({ styleGroup }) => styleGroup === "G").length).toBeLessThanOrEqual(1);
  });

  it("opens the doors of the kinds with photos first, and never those of the other season before them", () => {
    const all = [
      ...many(20, { category: "trouser", name: "Mix Trouser" }), ...many(30, { category: "t-shirt", name: "Mix T Shirt" }), ...many(12, { category: "sweater", name: "Mix Sweater" }),
      item({ category: "sweater", name: "Xuan Sweater", imagePaths: ["front", "back", "side"], pricePkr: 1_500 }), ...many(4, { category: "belt", name: "Mix Belt" }),
    ];
    const { doors, types } = homeOf([...all, item({ imagePaths: ["a"] }), item({ category: "shirt", imagePaths: ["b"] }), item({ category: "jeans", imagePaths: ["c"] })], winter);
    expect(doors.map(({ value, count, fromPkr, href }) => [value, count, fromPkr, href])).toEqual([
      ["sweater", 13, 1_500, "/?category=sweater"], ["trouser", 20, 2_000, "/?category=trouser"], ["t-shirt", 30, 2_000, "/?category=t-shirt"],
    ]);
    // A kind of four pieces is only in the menu.
    expect(types.map(({ value }) => value)).toEqual(["trouser", "sweater", "t-shirt"]);
  });

  it("shows two photos of a piece that stands alone, and the sizes its kind comes in", () => {
    const alone = item({ category: "sweater", name: "Xuan Sweater", imagePaths: ["front", "back", "side"] });
    // These three open the page.
    const opening = ["belt", "cap", "socks"].map((category) => item({ category, name: `Mix ${category}`, imagePaths: [category], featured: true }));
    const sizes = [{ size: "M", normalizedSize: "M", stockQty: 1 }, { size: "L", normalizedSize: "L", stockQty: 1 }];
    const [door] = homeOf([...opening, alone, ...many(12, { category: "sweater", name: "Mix Sweater", variants: sizes })], winter).doors;
    expect(door!.pictures).toEqual([{ item: alone, path: "front" }, { item: alone, path: "back" }]);
    expect(door!.sizes).toEqual([{ label: "M", href: "/?category=sweater&size=M" }, { label: "L", href: "/?category=sweater&size=L" }]);
  });

  it("gives a kind with photos a row of its own and hangs the others on the rail", () => {
    const all = [...many(9), ...many(4, { category: "jeans", name: "Mix Jeans" }), ...many(10, { category: "jeans", name: "Mix Jeans", imagePaths: ["a"] }), ...many(6, { category: "trouser", name: "Mix Trouser" })];
    const { shelves, rail } = homeOf(all, winter);
    expect(shelves.map(({ value, count }) => [value, count])).toEqual([["jeans", 14]]);
    expect(shelves[0]!.pieces[0]!.imagePaths).toEqual(["a"]);
    expect(rail.map(({ value, pieces }) => [value, pieces.length])).toEqual([["hoodie", 9], ["trouser", 6]]);
  });

  it("hangs the few puffer jackets with the jackets, but not a hoodie filed under jackets", () => {
    const puffer = item({ category: "puffer jacket", name: "Nautica Puffer Jacket", variants: [{ size: "L", normalizedSize: "L", stockQty: 50 }] });
    const hoodie = item({ category: "jacket", name: "Blend Hoodie", variants: [{ size: "L", normalizedSize: "L", stockQty: 90 }] });
    const all = [...many(3, { name: "Zara Hoodie", imagePaths: ["a"] }), ...many(9, { category: "jacket", name: "Mix Jacket" }), hoodie, puffer];
    const { pieces } = homeOf(all, winter).rail.find(({ value }) => value === "jacket")!;
    expect(pieces).toContain(puffer);
    expect(pieces).not.toContain(hoodie);
  });

  it("offers brands and sizes with something in them, counted like the page they open", () => {
    const all = [...many(6), ...many(2, { name: "Nike Hoodie" }), ...many(3, { variants: [{ size: "M", normalizedSize: "M", stockQty: 1 }] })];
    const { brands, sizes } = homeOf(all, winter);
    expect(brands.map(({ name, count, fromPkr, href }) => [name, count, fromPkr, href])).toEqual([["Zara", 9, 2_000, "/?q=zara"]]);
    expect(sizes.map(({ kind, sizes: list }) => [kind, list.map(({ value, total, inStock, pieces }) => [value, total, inStock, pieces.length])])).toEqual([["letter", [["M", 3, 3, 3], ["L", 8, 8, 4]]]]);
  });

  it("knows a brand however the till writes it, and shows each with a photo or what it is here for most", () => {
    const photo = item({ name: "Zara Hoodie", imagePaths: ["a"] });
    const all = [
      ...many(4, { name: "Levi's 511 Jeans", category: "jeans" }), item({ name: "Levis Polo Shirt", category: "polo shirt" }),
      ...many(3, { name: "Pull & Bear Jeans", category: "jeans" }), item({ name: "Pull&Bear Hoodie" }),
      ...many(2, { name: "Zara Trouser", category: "trouser" }), photo, ...many(2, { name: "Nike Hoodie" }),
    ];
    const { brands } = homeOf(all, winter);
    expect(brands.map(({ name, count }) => [name, count])).toEqual([["Levi’s", 5], ["Pull & Bear", 4], ["Zara", 3]]);
    // Not jeans twice.
    expect(brands.map(({ cover }) => cover.category)).toEqual(["jeans", "hoodie", "hoodie"]);
    expect(brands[2]!.cover).toBe(photo);
  });

  it("has nothing to show for an empty shop, and no season with only a few pieces", () => {
    expect(homeOf([], winter)).toMatchObject({ season: null, kids: null, hero: [], doors: [], types: [], shelves: [], rail: [], brands: [], sizes: [] });
    expect(homeOf(many(3), winter).season).toBeNull();
    expect(homeOf(many(12), winter).season).toMatchObject({ value: "winter", count: 12, href: "/?season=winter" });
  });

  it("names kinds of clothing in the plural", () => {
    expect(["hoodie", "T-Shirt", "polo shirt", "jeans", "shorts", "kameez", "co-ord set"].map(categoryName)).toEqual(["Hoodies", "T-shirts", "Polo shirts", "Jeans", "Shorts", "Kameez", "Co-ord sets"]);
  });
});
