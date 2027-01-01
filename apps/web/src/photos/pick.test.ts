import { describe, expect, it } from "vitest";
import type { CatalogItem } from "../catalog/search";
import { imageTypeOf, isExactly, matching, pickProducts } from "./pick";

const item = (sku: string, name: string, stock: number, category = "jeans"): CatalogItem => ({
  id: sku,
  sku,
  name,
  description: "",
  category,
  color: null,
  material: null,
  styleTags: [],
  aliases: [],
  pricePkr: 4500,
  createdAt: "2026-12-23T00:00:00Z",
  variants: [{ size: "32", normalizedSize: "32", stockQty: stock }],
  imagePaths: [],
  aiText: "",
});

const items = [
  item("LE49", "Levi's 511 Mid Blue Jeans", 20),
  item("LE50", "Levi's 511 Black Jeans", 30),
  item("LE51", "Levi's 511 Black Jeans", 5),
  item("NIK01", "Nike Hoodie", 50, "hoodie"),
  item("NIK02", "Nike Fleece Hoodie", 60, "hoodie"),
];
const skus = (found: { items: CatalogItem[] }) => found.items.map((found) => found.sku);

describe("pickProducts", () => {
  it("starts with the products that need a photo, most in stock first", () => {
    const found = pickProducts(items, new Map([["NIK02", 1]]), " ", 2);
    expect(skus(found)).toEqual(["NIK01", "LE50"]);
    expect(found.total).toBe(4);
  });

  it("puts the exact name first, before a better stocked one", () => {
    expect(skus(pickProducts(items, new Map(), "nike  HOODIE", 30))[0]).toBe("NIK01");
  });

  it("finds a code, and shows only that product", () => {
    expect(skus(pickProducts(items, new Map(), "le49", 30))[0]).toBe("LE49");
  });

  it("lists every product that shares a name, so the worker can tell them apart by code", () => {
    expect(skus(pickProducts(items, new Map(), "Levi's 511 Black Jeans", 30)).slice(0, 2).sort()).toEqual(["LE50", "LE51"]);
  });

  it("still finds products that already have a photo when they are searched", () => {
    expect(skus(pickProducts(items, new Map([["LE49", 2]]), "levis mid blue", 30))).toContain("LE49");
  });
});

describe("isExactly", () => {
  it("ignores case and extra spaces, never matches an empty box", () => {
    expect(isExactly({ name: "Nike Hoodie", sku: "NIK01" }, " nike   hoodie ")).toBe(true);
    expect(isExactly({ name: "Nike Hoodie", sku: "NIK01" }, "nik01")).toBe(true);
    expect(isExactly({ name: "Nike Hoodie", sku: "NIK01" }, "nike")).toBe(false);
    expect(isExactly({ name: "", sku: "" }, " ")).toBe(false);
  });
});

describe("matching", () => {
  const shirt = { ...item("TS9", "Plain T-Shirt", 1, "t-shirt"), color: "Navy" };
  const all = [...items, shirt];
  const found = (typed: string) => matching(all, typed).map(({ sku }) => sku);

  it("looks for each word in the code, the name, the kind and the colour", () => {
    expect(found("")).toEqual(all.map(({ sku }) => sku));
    expect(found("le5")).toEqual(["LE50", "LE51"]);
    expect(found("hoodie nike")).toEqual(["NIK01", "NIK02"]);
    expect(found("navy")).toEqual(["TS9"]);
    expect(found("nike jeans")).toEqual([]);
  });

  it("doesn't mind how a word is written", () => {
    expect(found("LEVIS black")).toEqual(["LE50", "LE51"]);
    for (const typed of ["tshirt", "t shirt", "T-SHIRT"]) expect(found(typed), typed).toEqual(["TS9"]);
  });

  it("puts the one that was meant first", () => {
    const codes = [item("150", "Jeans", 1), item("50", "Jeans", 1), item("500", "Jeans", 1)];
    expect(matching(codes, "50").map(({ sku }) => sku)).toEqual(["50", "150", "500"]);
  });
});

describe("imageTypeOf", () => {
  it("goes by the content", () => {
    expect(imageTypeOf(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(imageTypeOf(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
    expect(imageTypeOf(new TextEncoder().encode("RIFF0000WEBPVP8 "))).toBe("image/webp");
    expect(imageTypeOf(new TextEncoder().encode("RIFF0000WAVEfmt "))).toBeNull();
    expect(imageTypeOf(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
    expect(imageTypeOf(new Uint8Array())).toBeNull();
  });
});
