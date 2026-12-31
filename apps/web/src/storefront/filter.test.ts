import { describe, expect, it } from "vitest";
import { applyShopQuery, categoryTiles, hasNewArrivals, parseShopQuery, priceSteps, relatedItems, shopHref, sortsFor, suggest, type StoreItem } from "./filter";
import { isPale, swatch } from "./colors";
import { productHref, shopCategoryHref, titleCase } from "./types";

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
  it("shows the item there is most of first, sold-out ones last", () => {
    expect(skus({})).toEqual(["RED", "ABAYA", "NAVY", "GONE"]);
    expect(skus({ sort: "featured" })).toEqual(["ABAYA", "NAVY", "RED", "GONE"]);
    expect(skus({ sort: "price-asc" })).toEqual(["RED", "NAVY", "ABAYA", "GONE"]);
  });

  it("shows pieces with a photo before those without, and a size known to be there before both", () => {
    const sizes = (size: string, stockQty: number) => [{ size, normalizedSize: size.toUpperCase(), stockQty }];
    const all = [
      item({ sku: "PLENTY", imagePaths: [], variants: sizes("L", 90) }),
      item({ sku: "SEEN", variants: sizes("Ask us", 2) }),
      item({ sku: "SEEN-GONE", variants: sizes("L", 0) }),
    ];
    const order = (params: Record<string, string>) => applyShopQuery(all, parseShopQuery(params)).items.map(({ sku }) => sku);
    expect(order({})).toEqual(["SEEN", "PLENTY", "SEEN-GONE"]);
    expect(order({ sort: "stock" })).toEqual(["PLENTY", "SEEN", "SEEN-GONE"]);
    expect(order({ size: "L" })).toEqual(["PLENTY", "SEEN"]);
    // In a search too, once they ask for it.
    expect(order({ q: "kurta", sort: "stock" })[0]).toBe("PLENTY");
    expect([shopHref(parseShopQuery({ category: "kurta" })), shopHref(parseShopQuery({ category: "kurta", sort: "stock" }))]).toEqual(["/?category=kurta", "/?category=kurta&sort=stock"]);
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

  it("takes no letter of a brand for a size", () => {
    const polo = item({ sku: "ARTIST", name: "M Artist Polo", category: "polo", variants: [{ size: "L", normalizedSize: "L", stockQty: 2 }] });
    const other = item({ sku: "PLAIN", name: "Export Polo", category: "polo" });
    const found = (q: string) => applyShopQuery([other, polo], parseShopQuery({ q })).items.map((entry) => entry.sku);
    expect(found("m artist polo")).toEqual(["ARTIST"]);
    expect(found("M Artist")).toEqual(["ARTIST"]);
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

  it("shows pieces whose colour nobody wrote down, not other clothes in that colour", () => {
    const plain = item({ sku: "PLAIN", name: "BDG Hoodie", category: "hoodie", color: null });
    const blue = item({ sku: "BLUE", name: "Lonsdale Hoodie", category: "hoodie", color: "blue" });
    const jeans = item({ sku: "JEANS", name: "Levi's 511 Black Jeans", category: "jeans", color: "black" });
    const search = (q: string, items = [plain, blue, jeans]) => {
      const { items: found, closest, colourToCheck } = applyShopQuery(items, parseShopQuery({ q }));
      return [found.map((entry) => entry.sku), closest, colourToCheck];
    };
    expect(search("black hoodie")).toEqual([["PLAIN"], true, "black"]);
    expect(search("bdg black")).toEqual([["PLAIN"], true, "black"]);
    // Known colours come first, and a hoodie known to be blue isn't black.
    expect(search("blue hoodie")).toEqual([["BLUE"], false, null]);
    expect(search("black hoodie", [blue, jeans])[2]).toBeNull();
    expect(search("black")).toEqual([["JEANS"], false, null]);
  });

  it("finds items whose sizes aren't recorded by the sizes they usually come in, after the ones known to be in stock", () => {
    const unknown = item({ sku: "ASK", variants: [{ size: "Ask us", normalizedSize: "ASKUS", stockQty: 50 }] });
    const search = (params: Record<string, string>) => {
      const { items, total, sizesToCheck } = applyShopQuery([...shop, unknown], parseShopQuery(params));
      return [items.map((entry) => entry.sku), total, sizesToCheck];
    };
    expect(search({ category: "kurta" })).toEqual([["ASK", "RED", "NAVY", "GONE"], 4, 0]);
    expect(search({ category: "kurta", size: "M" })).toEqual([["RED", "ASK"], 2, 1]);
    // By price they stay in the order of the prices.
    expect(search({ category: "kurta", size: "S", sort: "price-asc" })).toEqual([["ASK", "NAVY"], 2, 1]);
    // Nobody makes a kurta for a 54 inch waist, and an abaya in 54 isn't one in M.
    expect(search({ size: "54" })).toEqual([["ABAYA"], 1, 0]);
    expect(search({ size: "M", category: "abaya" })).toEqual([[], 0, 0]);
  });

  it("lists letters, waists and children's ages apart, never what isn't a size", () => {
    const sized = (category: string, sizes: string[], name = "Export Mix") => item({ name, category, variants: sizes.map((size) => ({ size, normalizedSize: size.toUpperCase(), stockQty: 3 })) });
    const all = [sized("hoodie", ["L", "S"]), sized("jeans", ["34", "32"]), sized("jeans", ["7-8Y"], "Kids Jeans"), sized("jeans", ["8Y"], "Boys Jeans"), sized("t-shirt", ["Ask us"])];
    const groups = applyShopQuery(all, parseShopQuery({ size: "l" })).facets.sizes;
    expect(groups.map((group) => [group.kind, group.sizes.map((size) => `${size.label} ${size.count}`)])).toEqual([
      ["letter", ["S 2", "M 1", "L 2", "XL 1", "XXL 1", "XXXL 1"]],
      ["waist", ["32 1", "34 1"]],
      ["age", ["7 1", "8 2"]],
    ]);
    expect(groups.flatMap((group) => group.sizes).filter((size) => size.selected).map((size) => size.value)).toEqual(["L"]);
    expect(applyShopQuery(all, parseShopQuery({ size: "8Y" })).items.map((entry) => entry.name).sort()).toEqual(["Boys Jeans", "Kids Jeans"]);
  });

  it("knows the one size they're after, from the filter or the search", () => {
    expect([run({ size: "2xl" }).size, run({ size: "m,l" }).size, run({ q: "kurta m" }).size, run({ q: "kurta" }).size, run({}).size]).toEqual(["XXL", null, "M", null, null]);
    expect([run({ q: "kurta m", size: "s" }).size, run({ q: "kurta m", size: "s,l" }).size]).toEqual(["S", null]);
    expect([suggest(shop, "kurta m").size, suggest(shop, "kurta").size]).toEqual(["M", null]);
  });

  it("reads a child's age in a search, and says how many sizes the shop has to check", () => {
    const sized = (name: string, sizes: string[]) => item({ sku: name, name, category: "jeans", variants: sizes.map((size) => ({ size, normalizedSize: size === "Ask us" ? "ASKUS" : size.toUpperCase(), stockQty: 3 })) });
    const all = [sized("Export Jeans", ["Ask us"]), sized("Levis Jeans", ["32"]), sized("Kids Kiabi Jeans", ["Ask us"]), sized("Toddler Jeans", ["Ask us"]), sized("Kids Guess Jeans", ["7-8Y"]), sized("Kids Diesel Jeans", ["12Y"])];
    const search = (q: string) => {
      const { items, size, sizesToCheck, closest } = applyShopQuery(all, parseShopQuery({ q }));
      return [items.map((entry) => entry.name), size, sizesToCheck, closest];
    };
    for (const q of ["kids 8y", "kids jeans 8 years", "8 saal", "age 8", "kids jeans 8", "jeans 7-8Y"]) expect(search(q), q).toEqual([["Kids Guess Jeans", "Kids Kiabi Jeans"], "8Y", 1, false]);
    // A number of pieces is nobody's age, nor is a waist.
    for (const q of ["2 kids jeans", "kids 3 piece"]) expect(search(q)[1], q).toBeNull();
    expect(search("jeans 32")).toEqual([["Levis Jeans", "Export Jeans"], "32", 1, false]);
    expect(search("jeans")[2]).toBe(0);
  });

  it("shows one card per design and counts every colour of it", () => {
    const levis = ["Black", "Blue", "Grey"].map((color, index) => item({ sku: color.toUpperCase(), name: "Levi's 501 Jeans", category: "jeans", color, styleGroup: "LEVIS-501", variants: [{ size: "32", normalizedSize: "32", stockQty: 9 - index }] }));
    const all = [...levis, item({ sku: "TEE", category: "t-shirt", color: null, variants: [{ size: "M", normalizedSize: "M", stockQty: 1 }] })];
    const find = (params: Record<string, string>) => {
      const { items, total, shown } = applyShopQuery(all, parseShopQuery(params));
      return [items.map((entry) => entry.sku), total, shown];
    };
    expect(find({})).toEqual([["BLACK", "TEE"], 4, 4]);
    // The card is the first colour that fits.
    expect(find({ color: "grey" })).toEqual([["GREY"], 1, 1]);
    // Pieces of a group whose colour nobody wrote down can't be told apart by a dot.
    expect(applyShopQuery(levis.map((entry) => ({ ...entry, color: null })), parseShopQuery({})).items).toHaveLength(3);
  });

  it("makes the list longer with every page", () => {
    const many = Array.from({ length: 5 }, (_, index) => item({ sku: `N${index}`, variants: [{ size: "M", normalizedSize: "M", stockQty: 9 - index }] }));
    const page = (number: string) => {
      const { items, shown, total, page: at, pages } = applyShopQuery(many, parseShopQuery({ page: number }), 2);
      return [items.map((entry) => entry.sku).join(" "), shown, total, at, pages];
    };
    expect(page("1")).toEqual(["N0 N1", 2, 5, 1, 3]);
    expect(page("2")).toEqual(["N0 N1 N2 N3", 4, 5, 2, 3]);
    expect(page("99")).toEqual(["N0 N1 N2 N3 N4", 5, 5, 3, 3]);
  });

  it("offers a few round prices, and only orders and filters that change something", () => {
    expect(priceSteps([400, 1_900, 2_400, 2_600, 3_000, 3_100, 3_900, 17_000])).toEqual([2_500, 3_000, 4_000]);
    expect(priceSteps([10_400, 12_300, 14_600, 20_000])).toEqual([12_000, 15_000]);
    // One price, or none.
    expect([priceSteps([3_000, 3_000]), priceSteps([])]).toEqual([[], []]);
    const { prices } = run({ max: "4000" }).facets;
    expect(prices.map(({ label, count, selected }) => [label, count, selected])).toEqual([["Up to Rs 3,000", 2, false], ["Up to Rs 4,000", 3, true]]);
    expect(run({}).facets).toMatchObject({ soldOut: 1 });
    expect(run({ category: "abaya" }).facets).toMatchObject({ soldOut: 0 });

    const sameDay = shop.map((entry) => ({ ...entry, featured: false, createdAt: "2026-02-01T10:00:00Z" }));
    expect([hasNewArrivals(sameDay), hasNewArrivals([...sameDay, item({ createdAt: "2026-02-09T10:00:00Z" })]), hasNewArrivals([])]).toEqual([false, true, false]);
    expect(sortsFor(shop, "photos")).toEqual(["photos", "stock", "featured", "newest", "price-asc", "price-desc"]);
    expect(sortsFor(sameDay, "photos")).toEqual(["photos", "stock", "price-asc", "price-desc"]);
    expect(sortsFor(sameDay, "newest")).toContain("newest");
  });

  it("ignores junk in the address", () => {
    expect(parseShopQuery({ page: "-4", sort: "drop table", min: "abc", size: "" })).toMatchObject({ page: 1, sort: "photos", min: null, sizes: [] });
    expect(run({ page: "99" }).page).toBe(1);
  });

  it("writes addresses that read back the same and drop the page on a change", () => {
    const query = parseShopQuery({ q: "red kurta", category: "kurta", color: "red,navy blue", size: "M", min: "100", sale: "1", sort: "newest", page: "3" });
    const back = parseShopQuery(Object.fromEntries(new URL(`http://x${shopHref(query, { page: 3 })}`).searchParams));
    expect(back).toEqual(query);
    expect(shopHref(query, { sale: false })).not.toContain("page");
    expect(shopHref(parseShopQuery({}))).toBe("/?view=all");
    expect(shopHref(parseShopQuery({ category: "jeans" }))).toBe("/?category=jeans");
    // Category links elsewhere (header, footer, sitemap, product pages) match the catalog's own, so a page has one address.
    expect(shopCategoryHref("Men's Suit")).toBe("/?category=men%27s+suit");
    expect(shopCategoryHref("Lawn Suit")).toBe(shopHref(parseShopQuery({ category: "lawn suit" })));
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

  it("suggests a design once, not in each of its colours", () => {
    const jeans = ["Black", "Blue", "Grey"].map((color) => item({ name: `Levi's 501 ${color} Jeans`, category: "jeans", color, styleGroup: "LEVIS-501" }));
    const other = item({ name: "Export Jeans", category: "jeans", color: null });
    expect(relatedItems([...jeans, other], item({ category: "jeans" })).filter(({ styleGroup }) => styleGroup)).toHaveLength(1);
  });
});

describe("related items of a child's piece", () => {
  it("are for the same child", () => {
    const [boys, kids, girls, mens] = ["Boys Jacket", "Kids Jacket", "Girls Jacket", "Zara Jacket"].map((name) => item({ name, category: "jacket", color: null }));
    const names = (of: StoreItem) => relatedItems([boys!, kids!, girls!, mens!], of).map(({ name }) => name).sort();
    expect(names(boys!)).toEqual(["Kids Jacket"]);
    expect(names(mens!)).toEqual([]);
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

  it("formats links and titles", () => {
    expect(productHref("K12-MAR")).toBe("/product/k12-mar");
    expect(titleCase("men's suit")).toBe("Men's Suit");
  });
});
