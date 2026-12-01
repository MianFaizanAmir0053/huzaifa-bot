import { describe, expect, it } from "vitest";
import { describeOrderError, mergeLines, parseCartJson, parseCheckout, quoteCart } from "./checkout";
import type { StoreItem } from "./filter";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

const product = (id: string, pricePkr: number, variants: StoreItem["variants"]): StoreItem => ({
  id,
  sku: id.slice(0, 4),
  name: "Kurta",
  description: "",
  category: "kurta",
  color: "Red",
  material: null,
  styleTags: [],
  aliases: [],
  pricePkr,
  compareAtPricePkr: null,
  featured: false,
  styleGroup: null,
  createdAt: "2026-01-01T00:00:00Z",
  variants,
  imagePaths: ["a.webp"],
  aiText: "",
});

const items = new Map([
  [A, product(A, 3_000, [{ size: "M", normalizedSize: "M", stockQty: 3 }, { size: "L", normalizedSize: "L", stockQty: 0 }])],
  [B, product(B, 2_000, [{ size: "2-3Y", normalizedSize: "23Y", stockQty: 50 }])],
]);
const quote = (lines: { productId: string; size: string; quantity: number }[], pricing = { deliveryFeePkr: 250 as number | null, freeDeliveryFromPkr: 8_000 as number | null }) =>
  quoteCart({ lines, items, pricing, imageUrl: (path) => `/${path}` });

describe("bag quote", () => {
  it("prices from the catalog and adds delivery below the free threshold", () => {
    const result = quote([{ productId: A, size: "m", quantity: 2 }]);
    expect(result).toMatchObject({ itemsTotalPkr: 6_000, deliveryFeePkr: 250, totalPkr: 6_250 });
    expect(result.lines[0]).toMatchObject({ size: "M", unitPricePkr: 3_000, problem: null });
  });

  it("gives free delivery from the threshold and leaves an unknown charge open", () => {
    expect(quote([{ productId: A, size: "M", quantity: 3 }])).toMatchObject({ itemsTotalPkr: 9_000, deliveryFeePkr: 0, totalPkr: 9_000 });
    expect(quote([{ productId: A, size: "M", quantity: 1 }], { deliveryFeePkr: null, freeDeliveryFromPkr: null })).toMatchObject({ deliveryFeePkr: null, totalPkr: 3_000 });
  });

  it("flags what is sold out, cut short or gone, and never charges for it", () => {
    const result = quote([
      { productId: A, size: "L", quantity: 1 },
      { productId: A, size: "M", quantity: 9 },
      { productId: "33333333-3333-4333-8333-333333333333", size: "M", quantity: 1 },
      { productId: A, size: "XXL", quantity: 1 },
    ]);
    expect(result.removed).toBe(2);
    expect(result.lines.map((line) => [line.size, line.problem, line.quantity])).toEqual([
      ["L", "sold_out", 1],
      ["M", "reduced", 3],
    ]);
    expect(result.itemsTotalPkr).toBe(9_000);
  });

  it("matches sizes however they were written", () => {
    expect(quote([{ productId: B, size: "2-3y", quantity: 1 }]).lines[0]).toMatchObject({ size: "23Y", sizeLabel: "2-3Y" });
  });

  it("merges repeated lines and caps the quantity", () => {
    expect(mergeLines([{ productId: A, size: "M", quantity: 6 }, { productId: A, size: "m ", quantity: 6 }])).toEqual([{ productId: A, size: "M", quantity: 10 }]);
  });
});

describe("checkout form", () => {
  const form = (over: Record<string, string> = {}) => {
    const data = new FormData();
    for (const [key, value] of Object.entries({ name: "Ayesha  Khan", phone: "0300 1234567", email: "", address: "House 5, Street 2", city: "Lahore", note: "", payment: "cod", ...over })) data.set(key, value);
    return parseCheckout(data);
  };

  it("tidies a good form", () => {
    expect(form({ email: "A@B.com" })).toEqual({ ok: true, details: { name: "Ayesha Khan", phone: "923001234567", email: "a@b.com", address: "House 5, Street 2", city: "Lahore", note: null, payment: "cod" } });
  });

  it("names every field that needs fixing", () => {
    const result = form({ name: " ", phone: "12345", email: "nope", address: "x", city: "", payment: "card" });
    expect(result.ok).toBe(false);
    expect(Object.keys((result as { errors: object }).errors).sort()).toEqual(["address", "city", "email", "name", "payment", "phone"]);
  });

  it("rejects bags that aren't bags", () => {
    expect(parseCartJson("not json")).toBeNull();
    expect(parseCartJson(JSON.stringify([{ productId: A, size: "M", quantity: 0 }]))).toBeNull();
    expect(parseCartJson(JSON.stringify([{ productId: "1; drop", size: "M", quantity: 1 }]))).toBeNull();
    expect(parseCartJson(JSON.stringify([{ productId: A, size: "M", quantity: 1, price: 1 }]))).toEqual([{ productId: A, size: "M", quantity: 1 }]);
  });

  it("explains database refusals", () => {
    expect(describeOrderError("out_of_stock: Kurta (M)")).toMatchObject({ refreshCart: true, text: expect.stringContaining("Kurta (M)") });
    expect(describeOrderError("price_changed").refreshCart).toBe(true);
    expect(describeOrderError("anything else").text).toContain("try again");
  });
});
