import { describe, expect, it } from "vitest";
import { categoriesOf, filterProducts, matchesSearch, pageHref, paginate, parseInventoryParams, parseListParams, sortProducts, type AdminProductSummary } from "./product-list";

function product(sku: string, extra: Partial<AdminProductSummary> = {}): AdminProductSummary {
  return {
    id: sku,
    sku,
    name: `Product ${sku}`,
    category: "kurta",
    color: null,
    pricePkr: 1000,
    compareAtPricePkr: null,
    featured: false,
    styleGroup: null,
    status: "active",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    thumbnailUrl: null,
    sizeCount: 1,
    sizesInStock: 1,
    totalStock: 5,
    lowStock: false,
    ...extra,
  };
}

const skus = (products: readonly AdminProductSummary[]) => products.map((item) => item.sku);

describe("parseListParams", () => {
  it("reads the address", () => {
    expect(parseListParams({ q: " red kurta ", status: "draft", category: "kurta", stock: "low", sort: "price-high", page: "3" })).toEqual({
      q: "red kurta",
      status: "draft",
      category: "kurta",
      stock: "low",
      sort: "price-high",
      page: 3,
    });
  });

  it("falls back to the defaults for anything else", () => {
    const defaults = { q: "", status: "", category: "", stock: "all", sort: "updated", page: 1 };
    expect(parseListParams({})).toEqual(defaults);
    expect(parseListParams({ q: ["a", "b"], status: "gone", category: ["x"], stock: "some", sort: "random", page: "-2" })).toEqual(defaults);
    expect(parseListParams({ page: "1.5" }).page).toBe(1);
    expect(parseInventoryParams({ q: "k12", stock: "out", page: "x" })).toEqual({ q: "k12", stock: "out", page: 1 });
  });
});

describe("pageHref", () => {
  it("keeps the filters and leaves out defaults", () => {
    const params = parseListParams({ q: "a&b", stock: "out" });
    expect(pageHref("/admin/products", params, 2)).toBe("/admin/products?q=a%26b&stock=out&page=2");
    expect(pageHref("/admin/products", parseListParams({}), 1)).toBe("/admin/products");
  });
});

describe("matchesSearch", () => {
  it("finds every word, and a code however it's spaced", () => {
    expect(matchesSearch("red kurta", ["Kurta in deep RED", "K-12"])).toBe(true);
    expect(matchesSearch("blue kurta", ["Kurta in deep RED", "K-12"])).toBe(false);
    expect(matchesSearch("k 12", ["Lawn Suit", "K-12", null])).toBe(true);
    expect(matchesSearch("", [null])).toBe(true);
  });
});

describe("filterProducts", () => {
  const all = [
    product("A1", { status: "draft" }),
    product("A2", { totalStock: 0, sizesInStock: 0, lowStock: true, category: "abaya" }),
    product("A3", { lowStock: true, color: "maroon" }),
  ];
  const filter = (raw: Record<string, string>) => skus(filterProducts(all, parseListParams(raw)));

  it("filters by status, category, stock and text", () => {
    expect(filter({})).toEqual(["A1", "A2", "A3"]);
    expect(filter({ status: "draft" })).toEqual(["A1"]);
    expect(filter({ category: "abaya" })).toEqual(["A2"]);
    expect(filter({ stock: "low" })).toEqual(["A2", "A3"]);
    expect(filter({ stock: "out" })).toEqual(["A2"]);
    expect(filter({ q: "maroon" })).toEqual(["A3"]);
  });

  it("lists every category once", () => {
    expect(categoriesOf(all)).toEqual(["abaya", "kurta"]);
  });
});

describe("sortProducts", () => {
  const all = [
    product("B10", { pricePkr: 300, totalStock: 9, updatedAt: "2026-01-02", createdAt: "2026-01-03", name: "Beta" }),
    product("B2", { pricePkr: 300, totalStock: 1, updatedAt: "2026-01-03", createdAt: "2026-01-01", name: "alpha" }),
    product("B1", { pricePkr: 100, totalStock: 4, updatedAt: "2026-01-01", createdAt: "2026-01-02", name: "Gamma" }),
  ];

  it("sorts each way, by code when equal", () => {
    expect(skus(sortProducts(all, "updated"))).toEqual(["B2", "B10", "B1"]);
    expect(skus(sortProducts(all, "newest"))).toEqual(["B10", "B1", "B2"]);
    expect(skus(sortProducts(all, "name"))).toEqual(["B2", "B10", "B1"]);
    expect(skus(sortProducts(all, "price"))).toEqual(["B1", "B2", "B10"]);
    expect(skus(sortProducts(all, "price-high"))).toEqual(["B2", "B10", "B1"]);
    expect(skus(sortProducts(all, "stock"))).toEqual(["B2", "B1", "B10"]);
    expect(skus(sortProducts(all, "stock-high"))).toEqual(["B10", "B1", "B2"]);
  });
});

describe("paginate", () => {
  const items = Array.from({ length: 120 }, (_, index) => index);

  it("cuts a page and says which part it is", () => {
    expect(paginate(items, 3)).toMatchObject({ page: 3, pageCount: 3, total: 120, from: 101, to: 120 });
    expect(paginate(items, 2).items[0]).toBe(50);
  });

  it("shows the last page for one past the end, and one empty page for nothing", () => {
    expect(paginate(items, 99).page).toBe(3);
    expect(paginate([], 1)).toEqual({ items: [], page: 1, pageCount: 1, total: 0, from: 0, to: 0 });
  });
});
