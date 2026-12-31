import { describe, expect, it } from "vitest";
import { applyShopQuery, hasFilters, parseShopQuery, searchItems, shopHref, type StoreItem } from "../storefront/filter";
import { extractFilters, searchCatalog } from "./search";
import { sameWearer, traitsOf } from "./traits";

const item = (name: string, category: string, extra: Partial<StoreItem> & { sizes?: string[] } = {}): StoreItem => ({
  id: name,
  sku: name.replace(/\W/g, "").slice(0, 8),
  name,
  description: "",
  category,
  color: null,
  material: null,
  styleTags: [],
  aliases: [],
  pricePkr: 2000,
  createdAt: "2026-12-01T00:00:00Z",
  variants: (extra.sizes ?? ["Ask us"]).map((size) => ({ size, normalizedSize: size, stockQty: 3 })),
  imagePaths: [],
  aiText: "",
  compareAtPricePkr: null,
  featured: false,
  styleGroup: null,
  ...extra,
});

describe("season", () => {
  it.each([
    ["Nike Hoodie", "hoodie", "winter"],
    ["Adidas Zipper", "zipper", "winter"],
    ["Puffer Jacket", "puffer jacket", "winter"],
    ["Boys Fleece Denim", "jeans", "winter"],
    ["Mix Trouser (Win)(2)", "trouser", "winter"],
    ["Corduroy Pant", "pants", "winter"],
    ["Mix Trouser (Sum)", "trouser", "summer"],
    ["Armani Tracksuit (Sum)", "tracksuit", "summer"],
    ["Nike Tracksuit", "tracksuit", "all"],
    ["Lacoste T Shirt", "t-shirt", "summer"],
    ["Springfield T Shirt (FS)", "t-shirt", "all"],
    ["Tendency Casual Shirt (HS)", "casual shirt", "summer"],
    ["Zara Denim Jacket (HS)", "jacket", "winter"],
    ["Urban Polo", "polo shirt", "summer"],
    ["Guess Jeans", "jeans", "all"],
    ["Plain Leather Belt", "belt", "all"],
  ])("%s", (name, category, season) => expect(traitsOf(item(name, category)).season).toBe(season));

  it("goes by the owner's tag first", () => {
    expect(traitsOf(item("Thin Hoodie", "hoodie", { styleTags: ["Summer"] })).season).toBe("summer");
    expect(traitsOf(item("Light Zipper", "zipper", { styleTags: ["all year"] })).season).toBe("all");
  });
});

describe("age", () => {
  it("reads the name, then the sizes, then the owner's tag above both", () => {
    expect(traitsOf(item("Kids Guess Jeans", "jeans")).age).toBe("kids");
    expect(traitsOf(item("Girl Sweater", "sweater")).age).toBe("kids");
    expect(traitsOf(item("Guess Jeans", "jeans", { sizes: ["8-9Y", "18 months"] })).age).toBe("kids");
    expect(traitsOf(item("Guess Jeans", "jeans", { sizes: ["32", "M"] })).age).toBe("adult");
    expect(traitsOf(item("Guess Jeans", "jeans")).age).toBe("adult");
    expect(traitsOf(item("Urban Boy Polo", "polo shirt", { styleTags: ["adult"] })).age).toBe("adult");
    expect(traitsOf(item("Guess Jeans", "jeans", { styleTags: ["kids"] })).age).toBe("kids");
  });
});

const shop = [item("Nike Hoodie", "hoodie"), item("Kids Zara Hoodie", "hoodie"), item("Zara Jacket", "jacket"), item("Kids Marvel T Shirt", "t-shirt"), item("Lacoste T Shirt", "t-shirt"), item("Guess Jeans", "jeans"), item("Boys Fleece Denim", "jeans"), item("Kids Stooker Jeans", "jeans")];
const names = (items: readonly { name: string }[]) => items.map((entry) => entry.name).sort();

describe("the website's filters", () => {
  it("filters by season and age together, and counts what each choice would show", () => {
    const query = parseShopQuery({ season: "winter", age: "kids" });
    const result = applyShopQuery(shop, query);
    expect(names(result.items)).toEqual(["Boys Fleece Denim", "Kids Zara Hoodie"]);
    expect(result.facets.seasons.map((facet) => [facet.label, facet.count, facet.selected])).toEqual([["Winter", 2, true], ["Summer", 1, false], ["All year", 1, false]]);
    expect(result.facets.ages.map((facet) => [facet.label, facet.count, facet.selected])).toEqual([["Adults", 2, false], ["Kids", 2, true]]);
    expect(hasFilters(query)).toBe(true);
  });

  it("keeps them in the address, and drops values it doesn't know", () => {
    expect(shopHref(parseShopQuery({ season: "winter,all", age: "kids" }))).toBe("/?season=winter%2Call&age=kids");
    expect(shopHref(parseShopQuery({ season: "monsoon,toString", age: "constructor" }))).toBe("/?view=all");
  });
});

describe("asking in words", () => {
  it.each([
    ["winter", ["Boys Fleece Denim", "Kids Zara Hoodie", "Nike Hoodie", "Zara Jacket"]],
    ["kids winter", ["Boys Fleece Denim", "Kids Zara Hoodie"]],
    ["summer kids", ["Kids Marvel T Shirt"]],
    ["adult hoodie", ["Nike Hoodie"]],
    ["child t shirt", ["Kids Marvel T Shirt"]],
    ["bachon ke garam kapray", ["Boys Fleece Denim", "Kids Zara Hoodie"]],
    ["winter collection", ["Boys Fleece Denim", "Kids Zara Hoodie", "Nike Hoodie", "Zara Jacket"]],
    ["wintr hoodie", ["Kids Zara Hoodie", "Nike Hoodie"]],
    ["garmiyon", ["Kids Marvel T Shirt", "Lacoste T Shirt"]],
  ])("the search box: %s", (q, expected) => {
    const found = searchItems(shop, q);
    expect(found.closest).toBe(false);
    expect(names(found.items)).toEqual(expected);
  });

  it("counts all-year clothing when a garment is named, the warm one first", () => {
    expect(searchItems(shop, "winter jeans").items.map((entry) => entry.name)).toEqual(["Boys Fleece Denim", "Guess Jeans", "Kids Stooker Jeans"]);
  });

  it("doesn't pass a winter jacket off as a summer one", () => expect(searchItems(shop, "summer jacket").closest).toBe(true));

  it.each([
    ["bachon ke liye winter hoodie hai?", ["Kids Zara Hoodie"]],
    ["bachon ke liye garam kapray dikhao", ["Boys Fleece Denim", "Kids Zara Hoodie"]],
    ["sardiyon ke liye kuch dikhao", ["Boys Fleece Denim", "Kids Zara Hoodie", "Nike Hoodie", "Zara Jacket"]],
    ["summer t shirt for kids", ["Kids Marvel T Shirt"]],
  ])("the bot: %s", (text, expected) => expect(names(searchCatalog(shop, extractFilters(text), 9).matches.map((hit) => hit.product))).toEqual(expected));

  it("tells the bot when none is made for that season", () => {
    const result = searchCatalog(shop, extractFilters("summer jacket"), 9);
    expect(result.unmatchedWords).toContain("summer");
  });
});

describe("who can wear both", () => {
  const [kids, boys, girls, ladies, mens] = ["Kids Jacket", "Boys Sweater", "Girl Sweater", "Ladies Cardigan", "Zara Hoodie"].map((name) => item(name, "sweater"));
  it("is one person: a child's piece never goes with an adult's, nor a boy's with a girl's", () => {
    for (const [a, b, both] of [[kids, boys, true], [kids, girls, true], [boys, girls, false], [mens, kids, false], [mens, ladies, false], [ladies, girls, false], [mens, item("Nike Hoodie", "hoodie"), true]] as const) {
      expect(sameWearer(a!, b!), `${a!.name} + ${b!.name}`).toBe(both);
      expect(sameWearer(b!, a!)).toBe(both);
    }
  });
});
