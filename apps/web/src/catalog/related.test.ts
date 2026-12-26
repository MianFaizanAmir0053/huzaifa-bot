import { describe, expect, it } from "vitest";
import { relatedProducts } from "./related";
import type { CatalogItem } from "./search";

const item = (sku: string, over: Partial<CatalogItem> = {}): CatalogItem => ({
  id: `id-${sku}`,
  sku,
  name: "Booti Lawn Kurta",
  description: "",
  category: "kurta",
  color: null,
  material: "lawn",
  styleTags: [],
  aliases: [],
  pricePkr: 3_450,
  createdAt: "2026-11-01T00:00:00Z",
  variants: [{ size: "M", normalizedSize: "M", stockQty: 4 }],
  imagePaths: [],
  aiText: "",
  styleGroup: null,
  ...over,
});
const soldOut = [{ size: "M", normalizedSize: "M", stockQty: 0 }];

const maroon = item("HZ101-MAR", { color: "Maroon", styleGroup: "HZ101", styleTags: ["printed", "summer"] });
const teal = item("HZ101-TEA", { color: "Teal", styleGroup: "HZ101", styleTags: ["printed", "summer"] });
const navy = item("HZ101-NAV", { color: "Navy", styleGroup: "HZ101", styleTags: ["printed", "summer"] });
const ajrak = item("HZ102-NAV", { name: "Ajrak Cotton Kurta", color: "Navy", material: "cotton", pricePkr: 4_250, styleTags: ["casual"] });
const pricey = item("HZ103-BLK", { name: "Silk Kurta", color: "Black", material: "silk", pricePkr: 9_900 });
const suit = item("HZ201-PIN", { name: "Three-Piece Lawn Suit", category: "lawn suit", color: "Pink", pricePkr: 8_950, styleTags: ["3 piece"] });
const tagged = item("HZ301-OLV", { name: "Summer Shawl", category: "shawl", color: "Olive", material: "wool", pricePkr: 4_600, styleTags: ["summer"] });
const waistcoat = item("HZ403-MAR", { name: "Jamawar Waistcoat", category: "waistcoat", color: "Maroon", material: "jamawar", pricePkr: 3_400 });
const catalog = [maroon, teal, navy, ajrak, pricey, suit, tagged, waistcoat];
const skus = (list: CatalogItem[]) => list.map((entry) => entry.sku);

describe("related products", () => {
  it("puts one other colour of the same design first, then the closest matches like the website", () => {
    expect(skus(relatedProducts(maroon, catalog))).toEqual(["HZ101-NAV", "HZ102-NAV", "HZ103-BLK"]);
  });

  it("ranks by category, then shared style tags and fabric, then closeness in price", () => {
    expect(skus(relatedProducts(maroon, catalog, new Set(), 6))).toEqual(["HZ101-NAV", "HZ102-NAV", "HZ103-BLK", "HZ301-OLV", "HZ201-PIN"]);
  });

  it("never suggests a piece that shares nothing with the product, however close its price", () => {
    expect(skus(relatedProducts(maroon, catalog, new Set(), 10))).not.toContain("HZ403-MAR");
  });

  it("leaves out the product itself, the excluded ones and what's sold out", () => {
    const list = [...catalog.map((entry) => (entry.sku === "HZ102-NAV" ? { ...entry, variants: soldOut } : entry))];
    const found = skus(relatedProducts(maroon, list, new Set([navy.id, pricey.id])));
    expect(found).toEqual(["HZ101-TEA", "HZ301-OLV", "HZ201-PIN"]);
    expect(found).not.toContain("HZ101-MAR");
  });

  it("tells the colours of one design by their codes without colour groups (before the storefront migration)", () => {
    const plain = catalog.map((entry) => ({ ...entry, styleGroup: undefined }));
    expect(skus(relatedProducts(plain[0]!, plain))).toEqual(["HZ101-NAV", "HZ102-NAV", "HZ103-BLK"]);
    expect(relatedProducts(maroon, catalog, new Set(), 0)).toEqual([]);
  });

  it("suggests one colour of each other design", () => {
    const red = item("HZ104-RED", { name: "Chikankari Kurta", color: "Red", pricePkr: 3_500 });
    const blue = item("HZ104-BLU", { name: "Chikankari Kurta", color: "Blue", pricePkr: 3_500 });
    const found = skus(relatedProducts(maroon, [...catalog, red, blue], new Set([navy.id, teal.id])));
    expect(found).toEqual(["HZ104-BLU", "HZ102-NAV", "HZ103-BLK"]);
  });
});

describe("related to a child's piece", () => {
  const jacket = (sku: string, name: string) => item(sku, { name, category: "jacket", material: null });
  const [boys, kids, girls, mens] = [jacket("BO04", "Boys Leather Jacket"), jacket("NS01", "Nsr Jacket Kids"), jacket("GI01", "Girls Jacket"), jacket("ZA01", "Zara Jacket")];
  const from = (product: CatalogItem) => relatedProducts(product, [boys, kids, girls, mens], new Set(), 4).map(({ sku }) => sku);
  it("is only what that child could wear, and never is a child's piece related to an adult's", () => {
    expect(from(boys)).toEqual(["NS01"]);
    expect(from(kids).sort()).toEqual(["BO04", "GI01"]);
    expect(from(mens)).toEqual([]);
  });
});
