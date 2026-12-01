import { describe, expect, it } from "vitest";
import { applyShopQuery, categoryTiles, parseShopQuery, relatedItems, shopHref, type StoreItem } from "./filter";
import { isPale, swatch } from "./colors";
import { discountPercent, productHref, titleCase } from "./types";

let next = 0;
function item(over: Partial<StoreItem> = {}): StoreItem {
  next += 1;
  return {
    id: `id-${next}`,
    sku: `K${next}`,
    name: "Lawn Kurta",
    description: "",
    category: "kurta",
    color: "Red",
    material: "lawn",
    styleTags: [],
    aliases: [],
    pricePkr: 3_000,
    compareAtPricePkr: null,
    featured: false,
    styleGroup: null,
    createdAt: `2026-01-${String(next).padStart(2, "0")}T00:00:00Z`,
    variants: [{ size: "M", normalizedSize: "M", stockQty: 5 }],
    imagePaths: [`p/${next}.webp`],
    aiText: "",
    ...over,
  };
}

const shop = [
  item({ sku: "RED", color: "Red", pricePkr: 3_000 }),
  item({ sku: "NAVY", color: "Navy Blue", pricePkr: 4_000, variants: [{ size: "S", normalizedSize: "S", stockQty: 1 }, { size: "M", normalizedSize: "M", stockQty: 0 }] }),
  item({ sku: "ABAYA", name: "Nida Abaya", category: "abaya", color: "Black", pricePkr: 6_500, compareAtPricePkr: 8_000, variants: [{ size: "54", normalizedSize: "54", stockQty: 2 }] }),
  item({ sku: "GONE", name: "Old Kurta", color: "Green", variants: [{ size: "M", normalizedSize: "M", stockQty: 0 }], featured: true }),
];
const run = (params: Record<string, string | string[]>) => applyShopQuery(shop, parseShopQuery(params));
const skus = (params: Record<string, string | string[]>) => run(params).items.map((entry) => entry.sku);

describe("shop filters", () => {
  it("shows what can be bought first, even when a sold-out item is featured", () => {
    expect(skus({})).toEqual(["ABAYA", "NAVY", "RED", "GONE"]);
    expect(skus({ sort: "price-asc" })).toEqual(["RED", "NAVY", "ABAYA", "GONE"]);
  });

  it("filters by category, colour family, size in stock, price, sale and stock", () => {
    expect(skus({ category: "Abaya" })).toEqual(["ABAYA"]);
    expect(skus({ color: "navy blue" })).toEqual(["NAVY"]);
    expect(skus({ color: ["red", "black"] }).sort()).toEqual(["ABAYA", "RED"]);
    // Navy has no M left, so it isn't offered under M.
    expect(skus({ size: "m" })).toEqual(["RED"]);
    expect(skus({ min: "3,500", max: "5000" })).toEqual(["NAVY"]);
    expect(skus({ sale: "1" })).toEqual(["ABAYA"]);
    expect(skus({ stock: "1" })).not.toContain("GONE");
  });

  it("counts each filter as if it alone were changed", () => {
    const { facets } = run({ category: "kurta", color: "red" });
    expect(facets.categories.map((facet) => [facet.value, facet.count, facet.selected])).toEqual([["kurta", 1, true]]);
    expect(facets.colors.find((facet) => facet.value === "navy blue")?.count).toBe(1);
  });

  it("understands Roman Urdu and product codes, and falls back to the closest items", () => {
    expect(skus({ q: "laal kurta" })[0]).toBe("RED");
    expect(skus({ q: "abaya" })).toEqual(["ABAYA"]);
    const none = run({ q: "maroon kurta" });
    expect(none.closest).toBe(true);
    expect(none.items.map((entry) => entry.sku)).toContain("RED");
  });

  it("ignores junk in the address", () => {
    expect(parseShopQuery({ page: "-4", sort: "drop table", min: "abc", size: "" })).toMatchObject({ page: 1, sort: "featured", min: null, sizes: [] });
    expect(run({ page: "99" }).page).toBe(1);
  });

  it("writes addresses that read back the same and drop the page on a change", () => {
    const query = parseShopQuery({ q: "red kurta", category: "kurta", color: "red,navy blue", size: "M", min: "100", sale: "1", sort: "newest", page: "3" });
    const back = parseShopQuery(Object.fromEntries(new URL(`http://x${shopHref(query, { page: 3 })}`).searchParams));
    expect(back).toEqual(query);
    expect(shopHref(query, { sale: false })).not.toContain("page");
    expect(shopHref(parseShopQuery({}))).toBe("/shop");
  });
});

describe("home page and related items", () => {
  it("leaves sold-out categories out", () => {
    expect(categoryTiles([shop[2]!, shop[3]!]).map((tile) => tile.value)).toEqual(["abaya"]);
    expect(categoryTiles(shop)[0]).toMatchObject({ value: "kurta", count: 2, fromPkr: 3_000 });
  });

  it("suggests the same category first, never other colours of the same design", () => {
    const a = item({ sku: "A", styleGroup: "G" });
    const b = item({ sku: "B", styleGroup: "G" });
    expect(relatedItems([a, b, ...shop], a).map((entry) => entry.sku)).not.toContain("B");
    expect(relatedItems([a, b, ...shop], a)[0]!.category).toBe("kurta");
  });
});

describe("display helpers", () => {
  it("finds a swatch by name, shade or family", () => {
    expect(swatch("Bottle Green")).toBe("#1f4a3a");
    expect(swatch("Maroon and Gold")).toBe(swatch("maroon"));
    expect(swatch("light green")).toBe(swatch("green"));
    expect(swatch("zzz")).toContain("conic-gradient");
    expect([isPale("ivory"), isPale("navy")]).toEqual([true, false]);
  });

  it("formats links, titles and discounts", () => {
    expect(productHref("K12-MAR")).toBe("/product/k12-mar");
    expect(titleCase("men's suit")).toBe("Men's Suit");
    expect(discountPercent({ pricePkr: 3_450, wasPkr: 4_200 })).toBe(18);
    expect(discountPercent({ pricePkr: 3_450, wasPkr: null })).toBe(0);
  });
});
