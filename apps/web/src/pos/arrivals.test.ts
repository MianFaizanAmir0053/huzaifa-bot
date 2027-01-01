import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { addArrivals } from "./arrivals";
import type { ProductPlan, ShopProduct, TillItem } from "./drafts";

const item = (code: string, name: string, more: Partial<TillItem> = {}): TillItem => ({ code, name, category: "JEANS", quantity: 5, customer_price: 2700, ...more });

const product = (sku: string, codes: string[], status = "active"): ShopProduct => ({
  id: `id of ${sku}`,
  sku,
  category: "jeans",
  status,
  product_variants: codes.map((code, index) => ({ normalized_size: `${30 + 2 * index}`, variant_sku: code })),
});

// A till and a website that keeps what it is given. `report`: the shop PC's next report comes in. `reads`: what that one
// asked the database for. `broken`: the table that can't be written to.
function shop(items: TillItem[], products: ShopProduct[] = []) {
  const reads: string[] = [];
  const state = { broken: "" };
  const written = (table: string, write: () => void) => {
    if (state.broken === table) return { error: { code: "08006", message: "connection failure" } };
    write();
    return { error: null };
  };
  const client = {
    from: (table: "pos_items" | "products" | "product_variants") => ({
      select: () => ({
        in: (_column: string, codes: string[]) => ({
          returns: async () => {
            reads.push(`look for ${codes.join(", ")}`);
            const found = products.filter(({ sku }) => codes.includes(sku));
            return { data: found.map(({ sku, status, product_variants: sizes }) => ({ sku, status, product_variants: [{ count: sizes.length }] })), error: null };
          },
        }),
        order: () => ({
          range: (from: number, to: number) => ({
            returns: async () => {
              reads.push(`all ${table}`);
              return { data: structuredClone((table === "products" ? products : items).slice(from, to + 1)), error: null };
            },
          }),
        }),
      }),
      insert: async (rows: ProductPlan["products"]) => written(table, () => products.push(...rows.map((row) => ({ ...row, product_variants: [] })))),
      upsert: async (rows: ProductPlan["sizes"]) => written(table, () => rows.forEach((row) => products.find(({ id }) => id === row.product_id)!.product_variants.push(row))),
    }),
  } as unknown as SupabaseClient;

  const report = () => {
    reads.length = 0;
    const followed = new Set(products.flatMap((here) => here.product_variants.map((size) => size.variant_sku)));
    const missing = items.filter(({ code }) => !followed.has(code));
    const inStock = missing.filter(({ quantity }) => quantity >= 1);
    const named = inStock.slice(0, 50).map(({ code, name, quantity, customer_price: price }) => ({ code, name, till: quantity, price }));
    const none = { count: 0, items: [] };
    return addArrivals(client, {
      saved: 0, older: 0, stockChanged: 0, priceChanged: 0, items: items.length,
      unmatched: { count: missing.length, inStock: inStock.length, items: named }, stockDiffers: none, priceDiffers: none,
    });
  };
  return { report, products, reads, state };
}

describe("addArrivals", () => {
  afterEach(() => vi.restoreAllMocks());

  it("puts new stock on sale with the report that brings it, and answers what is left", async () => {
    const { report, products } = shop([item("A1", "CARROT JEANS"), item("A2", "MOM JEANS", { quantity: 0 }), item("A3", "SLIM JEANS", { customer_price: null })]);
    const { sync, productIds } = await report();
    expect(products).toMatchObject([{ sku: "A1", name: "Carrot Jeans", category: "jeans", price_pkr: 2700, status: "active", product_variants: [{ size_label: "Ask us", stock_qty: 5, variant_sku: "A1" }] }]);
    expect(productIds).toEqual([products[0]!.id]);
    expect(sync.unmatched).toEqual({ count: 2, inStock: 1, items: [{ code: "A3", name: "SLIM JEANS", till: 5, price: null }] });
  });

  it("asks the database for nothing while nothing is new", async () => {
    const { report, reads } = shop([item("A1", "CARROT JEANS"), item("A2", "MOM JEANS", { quantity: 0 })], [product("A1", ["A1"])]);
    expect((await report()).productIds).toEqual([]);
    expect(reads).toEqual([]);
  });

  it("doesn't read the whole catalog with every report for what waits for a person", async () => {
    const items = [item("A1", "CARROT JEANS"), item("A2", "MOM JEANS"), item("A3", "SLIM JEANS", { customer_price: null }), item("A4", "")];
    // One whose sizes follow other codes, and one that somebody is making.
    const { report, products, reads } = shop(items, [product("A1", ["X1", "X2"]), product("A2", [], "draft")]);
    const before = structuredClone(products);
    const { sync, productIds } = await report();
    expect({ productIds, inStock: sync.unmatched.inStock, products }).toEqual({ productIds: [], inStock: 4, products: before });
    expect(reads).toEqual(["look for A1, A2"]);
  });

  it("adds all of them when there are more than the answer names", async () => {
    const { report, products } = shop(Array.from({ length: 60 }, (_, index) => item(`A${index}`, `JEANS NUMBER ${index}`)));
    const { sync, productIds } = await report();
    expect([products.length, productIds.length, sync.unmatched]).toEqual([60, 60, { count: 0, inStock: 0, items: [] }]);
  });

  it("finishes with the next report what was cut off, and has saved the report anyway", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { report, products, state } = shop([item("A1", "HOODIE M"), item("A2", "HOODIE L")]);
    state.broken = "product_variants";
    const first = await report();
    expect([first.productIds, first.failed, first.sync.unmatched.inStock, products.length, log.mock.calls.length]).toEqual([[], true, 2, 1, 1]);

    state.broken = "";
    const second = await report();
    expect([second.productIds, second.failed, second.sync.unmatched.inStock]).toEqual([[products[0]!.id], undefined, 0]);
    expect(products).toMatchObject([{ sku: "A1", product_variants: [{ size_label: "M", variant_sku: "A1" }, { size_label: "L", variant_sku: "A2" }] }]);
  });

  it("leaves an archived product away, and brings a deleted one back", async () => {
    const { report, products } = shop([item("A1", "CARROT JEANS")], [product("A1", ["A1"], "archived")]);
    expect((await report()).productIds).toEqual([]);
    products.length = 0;
    await report();
    expect(products).toMatchObject([{ sku: "A1", status: "active" }]);
  });
});
