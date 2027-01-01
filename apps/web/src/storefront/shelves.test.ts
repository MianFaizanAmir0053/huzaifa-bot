import { describe, expect, it } from "vitest";
import { relatedItems, type StoreItem } from "./filter";
import { shelvesOf } from "./shelves";

let next = 0;
function item(category: string, over: Partial<StoreItem> = {}): StoreItem {
  next += 1;
  return {
    id: `id-${next}`, sku: `K${next}`, name: `Zorvane ${category}`, description: "", category, color: null, material: null, styleTags: [], aliases: [],
    pricePkr: 2_000, compareAtPricePkr: null, featured: false, styleGroup: null, createdAt: "2026-01-01T00:00:00Z",
    variants: [{ size: "L", normalizedSize: "L", stockQty: 5 }], imagePaths: [], aiText: "", ...over,
  };
}
const january = new Date("2027-01-15T12:00:00Z");
const ids = (list: readonly StoreItem[]) => list.map(({ id }) => id).sort();

describe("the two rows under a product", () => {
  it("shows what is worn with it, and none of that again among the pieces like it", () => {
    const [hoodie, jeans, shirt, other] = [item("hoodie"), item("jeans"), item("casual shirt"), item("hoodie")];
    const all = [hoodie, other, jeans, shirt];
    // They would be there: the second row takes any piece for the same person.
    expect(ids(relatedItems(all, hoodie, 10))).toEqual(ids([other, jeans, shirt]));
    expect(shelvesOf(all, hoodie, january)).toEqual({ wornWith: [jeans, shirt], related: [other] });
  });

  it("counts the colours of a design as one piece, by the owner's colour group or by their codes", () => {
    const hoodie = item("hoodie");
    const jeans = ["Black", "Blue"].map((color) => item("jeans", { color, styleGroup: "STRAIGHT" }));
    const shirts = ["BLA", "IVO"].map((code) => item("casual shirt", { sku: `ZV501-${code}` }));
    const { wornWith, related } = shelvesOf([hoodie, ...jeans, ...shirts], hoodie, january);
    expect(wornWith.map(({ category }) => category)).toEqual(["jeans", "casual shirt"]);
    expect(related).toEqual([]);
  });

  it("shows six at most, and fills the second row up with the next closest", () => {
    const hoodie = item("hoodie");
    const worn = ["jeans", "trouser", "cargo pants", "casual shirt", "kurta", "mock neck", "socks", "belt"].map((category) => item(category));
    const alike = Array.from({ length: 14 }, () => item("hoodie"));
    const { wornWith, related } = shelvesOf([hoodie, ...worn, ...alike], hoodie, january);
    expect(wornWith).toHaveLength(6);
    expect(related).toHaveLength(10);
    expect(new Set(related.map(({ category }) => category))).toEqual(new Set(["hoodie"]));
  });

  it("puts pieces with a photo first in the second row", () => {
    const [hoodie, near, seen] = [item("hoodie"), item("hoodie"), item("hoodie", { pricePkr: 2_600, imagePaths: ["a"] })];
    expect(shelvesOf([hoodie, near, seen], hoodie, january).related).toEqual([seen, near]);
  });

  it("has nothing to wear with a piece of no known kind, and the second row as ever", () => {
    const [shawl, other, jeans] = [item("shawl"), item("shawl"), item("jeans")];
    expect(shelvesOf([shawl, other, jeans], shawl, january)).toEqual({ wornWith: [], related: [other, jeans] });
    expect(shelvesOf([shawl], shawl, january)).toEqual({ wornWith: [], related: [] });
  });
});
