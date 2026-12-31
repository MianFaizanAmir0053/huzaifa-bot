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
    const featured = item({ featured: true, name: "Mix Belt", category: "belt" });
    const photo = item({ imagePaths: ["a"] });
    const tee = item({ imagePaths: ["b"], name: "Zara T Shirt", category: "t-shirt" });
    const gone = item({ imagePaths: ["c"], featured: true, variants: [{ size: "L", normalizedSize: "L", stockQty: 0 }] });
    // Six bigger kinds, so the photos aren't taken as the covers of their categories.
    const rest = ["jeans", "trouser", "shirt", "socks", "sweater", "zipper"].flatMap((category) => many(6, { category, name: `Mix ${category}` }));
    const all = [...rest, tee, photo, gone, featured];
    expect(homeOf(all, winter).hero.slice(0, 3)).toEqual([featured, photo, tee]);
    expect(homeOf([...all], summer).hero.slice(0, 3)).toEqual([featured, tee, photo]);
  });

  it("shows a piece in one place while there are others, and one colour per design", () => {
    const all = [...many(14, { imagePaths: ["a"] }), ...many(4, { styleGroup: "G", color: "Red" })];
    const { hero, row, categories } = homeOf(all, winter);
    const shown = [...hero, ...row!.pieces, categories[0]!.cover!];
    expect(hero).toHaveLength(4);
    expect(new Set(shown).size).toBe(shown.length);
    expect(shown.filter(({ styleGroup }) => styleGroup === "G").length).toBeLessThanOrEqual(1);
  });

  it("doesn't let a hoodie filed under jackets stand for jackets", () => {
    const puffer = item({ category: "puffer jacket", name: "Nautica Puffer Jacket", imagePaths: ["p"] });
    const all = [...many(9, { category: "jacket", name: "Mix Jacket" }), item({ category: "jacket", name: "Blend Hoodie", imagePaths: ["h"] }), puffer];
    expect(homeOf(all, winter).categories.find(({ value }) => value === "jacket")!.cover).toBe(puffer);
  });

  it("offers brands and sizes with something in them, counted like the page they open", () => {
    const all = [...many(6), ...many(2, { name: "Nike Hoodie" }), ...many(3, { variants: [{ size: "M", normalizedSize: "M", stockQty: 1 }] })];
    const { brands, sizes } = homeOf(all, winter);
    expect(brands.map(({ name, count, href }) => [name, count, href])).toEqual([["Zara", 9, "/?q=zara"]]);
    expect(sizes.map(({ kind, sizes: list }) => [kind, list.map(({ value, total, inStock, pieces }) => [value, total, inStock, pieces.length])])).toEqual([["letter", [["M", 3, 3, 3], ["L", 8, 8, 3]]]]);
  });

  it("has nothing to show for an empty shop, and no season with only a few pieces", () => {
    expect(homeOf([], winter)).toMatchObject({ season: null, kids: null, hero: [], row: null, categories: [], brands: [], sizes: [] });
    expect(homeOf(many(3), winter).season).toBeNull();
    expect(homeOf(many(12), winter).season).toMatchObject({ value: "winter", count: 12, href: "/?season=winter" });
  });

  it("names kinds of clothing in the plural", () => {
    expect(["hoodie", "T-Shirt", "polo shirt", "jeans", "shorts", "kameez", "co-ord set"].map(categoryName)).toEqual(["Hoodies", "T-shirts", "Polo shirts", "Jeans", "Shorts", "Kameez", "Co-ord sets"]);
  });
});
