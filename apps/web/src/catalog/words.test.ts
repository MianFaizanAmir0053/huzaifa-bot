import { describe, expect, it } from "vitest";
import { searchItems, suggest, type StoreItem } from "../storefront/filter";
import { extractFilters, searchCatalog } from "./search";
import { editDistance } from "./words";

// Names as the shop's till writes them, misspellings and brackets included. The last column is pieces in stock.
const SHELF: [sku: string, name: string, category: string, stock: number, size?: string, color?: string][] = [
  ["MIX02", "Mix Hoodies/Zipper", "hoodie", 190, "L"],
  ["BDG01", "BDG Hoodie", "hoodie", 60, "M"],
  ["NIK01", "Nike Hoodie", "hoodie", 10],
  ["NIK02", "Nike Cargo Trouser", "trouser", 12],
  ["ADI01", "Addidas T-Shirt", "t-shirt", 9],
  ["ADI02", "Adidas Puffer Jacket", "jacket", 40],
  ["THEN04", "The Northface Puffer Jacket", "jacket", 115],
  ["NOR01", "North Face (HS) Jacket", "jacket", 20],
  ["VI01", "Vingino Denim Jacket", "jacket", 35],
  ["ZARA05", "Zara Soft Shell Lather Jacket", "jacket", 5],
  ["LE49", "Levi's 511 Mid Blue Jeans", "jeans", 223, "32", "Mid Blue"],
  ["LE20", "Levi's 501 Black Jeans", "jeans", 30, "34", "Black"],
  ["GUE01", "Guess Jeans Kids", "jeans", 15],
  ["TOM01", "Tommy Sweat Shirt", "sweatshirt", 135],
  ["TOM02", "Tommy Hilfiger Jeans", "jeans", 22],
  ["ELL01", "Ellesse Sweat (Shirt)", "sweatshirt", 7],
  ["CAS01", "Casual Shirt", "casual shirt", 50],
  ["CHA01", "Chaps Polo Shirt", "polo shirt", 96],
  ["SFE01", "Sfera Rubgy Polo", "rugby shirt", 44],
  ["MIL01", "Milano Jersey Trouser", "trouser", 33],
  ["GI01", "Girl Sweater", "sweater", 6],
  ["RAL01", "Ralph Lauren Sweater (H.s)", "sweater", 8],
  ["DG01", "D&G Sherpa Hoodie", "hoodie", 3],
  ["ZA05", "Zara Tracksuit", "tracksuit", 24],
];

const items: StoreItem[] = SHELF.map(([sku, name, category, stockQty, size = "Ask us", color]) => ({
  id: sku,
  sku,
  name,
  description: "",
  category,
  color: color ?? null,
  material: null,
  styleTags: [],
  aliases: [],
  pricePkr: 3000,
  compareAtPricePkr: null,
  featured: false,
  styleGroup: null,
  createdAt: "2026-12-23T00:00:00Z",
  variants: [{ size, normalizedSize: size === "Ask us" ? "ASKUS" : size, stockQty }],
  imagePaths: [],
  aiText: "",
}));

const site = (q: string) => searchItems(items, q);
const skus = (q: string) => site(q).items.map((item) => item.sku);
const bot = (text: string) => searchCatalog(items, extractFilters(text), 3).matches.map((hit) => hit.product.sku);

describe("the website's search", () => {
  it("finds a category by its name, most in stock first, without look-alikes", () => {
    expect(skus("hoodie")).toEqual(["MIX02", "BDG01", "NIK01", "DG01"]);
    expect(skus("Hoodies")).toEqual(skus("hoodie"));
    // Not every name with "shirt" in it.
    expect(skus("shirt")).toEqual(["CAS01", "SFE01"]);
    expect(skus("t shirt")).toEqual(["ADI01"]);
    expect(skus("sweat shirt")).toEqual(["TOM01", "ELL01"]);
    // Jersey is the trouser's fabric.
    expect(skus("sweater")).toEqual(["RAL01", "GI01"]);
  });

  it("needs every word: a brand with a category isn't the whole category", () => {
    expect(skus("nike hoodie")).toEqual(["NIK01"]);
    expect(skus("puffer jacket")).toEqual(["THEN04", "ADI02"]);
    expect(skus("kids jeans")).toEqual(["GUE01"]);
    expect(skus("jeans jacket")).toEqual(["VI01"]);
    expect(skus("black jeans")).toEqual(["LE20"]);
  });

  it("reads model numbers and product codes", () => {
    expect(skus("levis 501")).toEqual(["LE20"]);
    expect(skus("511")).toEqual(["LE49"]);
    expect(skus("LE49")).toEqual(["LE49"]);
    expect(skus("le 49")).toEqual(["LE49"]);
  });

  it("knows a brand however it's written", () => {
    expect(new Set(skus("north face"))).toEqual(new Set(["THEN04", "NOR01"]));
    expect(skus("northface")).toHaveLength(2);
    expect(skus("tommy hilfiger")).toEqual(["TOM02", "TOM01"]);
    expect(skus("d&g")).toEqual(["DG01"]);
    // Not the "H" in "(H.s)".
    expect(skus("h&m")).toEqual([]);
    expect(new Set(skus("adidas"))).toEqual(new Set(["ADI02", "ADI01"]));
  });

  it("reads typos and says how it read them", () => {
    expect(site("hodie")).toMatchObject({ corrected: "hoodie", closest: false });
    expect(skus("hodie")).toEqual(skus("hoodie"));
    expect(site("nkie hoodei")).toMatchObject({ corrected: "nike hoodie" });
    expect(skus("nkie hoodei")).toEqual(["NIK01"]);
    expect(skus("jaket")).toEqual(skus("jacket"));
    // The till's typos too.
    expect(skus("leather jacket")).toEqual(["ZARA05"]);
    expect(skus("rugby")).toEqual(["SFE01"]);
    expect(site("hoodie").corrected).toBeNull();
  });

  it("finds what someone is still typing", () => {
    expect(skus("ho")).toEqual(skus("hoodie"));
    expect(skus("track")).toEqual(["ZA05"]);
    expect(skus("lev")).toEqual(["LE49", "LE20"]);
  });

  it("puts a size on record before one to check, and leaves out one that's gone", () => {
    expect(skus("hoodie l")).toEqual(["MIX02", "NIK01", "DG01"]);
    expect(skus("levis jeans 32")).toEqual(["LE49"]);
  });

  it("lets a filler word help but not hide the rest", () => {
    expect(skus("new hoodie")).toEqual(skus("hoodie"));
    expect(skus("mix hoodie")[0]).toBe("MIX02");
    expect(skus("mix hoodie")).toHaveLength(4);
  });

  it("shows the closest when nothing has it all, and nothing for a brand it doesn't have", () => {
    expect(site("gucci hoodie")).toMatchObject({ closest: true });
    expect(new Set(skus("gucci hoodie"))).toEqual(new Set(skus("hoodie")));
    expect(site("gucci")).toEqual({ items: [], closest: false, corrected: null });
  });

  it("takes shop talk for a whole shelf", () => {
    expect(skus("upper")).toContain("TOM01");
    expect(skus("upper")).not.toContain("CAS01");
    expect(skus("lower")).toContain("NIK02");
  });

  it("suggests categories and products", () => {
    const found = suggest(items, "nike", 1);
    expect(found.categories.map((category) => category.value).sort()).toEqual(["hoodie", "trouser"]);
    expect(found).toMatchObject({ total: 2, closest: false });
    expect(found.items).toHaveLength(1);
  });
});

describe("the bot's search", () => {
  it("matches the brand, model or age group, and offers the rest as alternatives", () => {
    const result = searchCatalog(items, extractFilters("nike hoodie hai?"), 3);
    expect(result.matches.map((hit) => hit.product.sku)).toEqual(["NIK01"]);
    expect(result.alternatives.map((hit) => hit.product.sku)).toContain("MIX02");
    expect(bot("Levi's 501 hai?")).toEqual(["LE20"]);
    expect(bot("kids jeans dikhao")).toEqual(["GUE01"]);
    expect(bot("tommy hilfiger hai kya")).toEqual(["TOM01", "TOM02"]);
  });

  it("tells the bot which words none of the matches has", () => {
    expect(searchCatalog(items, extractFilters("gucci ki hoodie hai?"), 3).unmatchedWords).toEqual(["gucci"]);
    // Zara has a jacket and a tracksuit here, but no jeans.
    expect(searchCatalog(items, extractFilters("zara jeans"), 3).unmatchedWords).toEqual(["zara"]);
    expect(searchCatalog(items, extractFilters("nike hoodie hai?"), 3).unmatchedWords).toEqual([]);
  });

  it("reads a mistyped garment, and chat words don't hide anything", () => {
    expect(bot("jaket dikhao")).toEqual(["THEN04", "ADI02", "VI01"]);
    expect(bot("shadi ke liye hoodie chahiye")).toEqual(["MIX02", "BDG01", "NIK01"]);
    expect(bot("new hoodie dikhao")).toEqual(["MIX02", "BDG01", "NIK01"]);
  });

  it("reads a waist size next to trousers only", () => {
    expect(extractFilters("jeans 32 hai?").size).toBe("32");
    expect(extractFilters("32 hoodie").size).toBeUndefined();
    expect(extractFilters("jeans under 400").text ?? "").not.toContain("400");
  });
});

it("counts letters added, dropped, changed or swapped", () => {
  expect(editDistance("jaket", "jacket")).toBe(1);
  expect(editDistance("nkie", "nike")).toBe(1);
  expect(editDistance("gucci", "puma", 2)).toBe(3);
});
