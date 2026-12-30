import { describe, expect, it } from "vitest";
import { nextCopySku } from "./copy-sku";
import { adjustTotals, filterInventory, inventoryTotals, type InventoryRow } from "./inventory";
import { parseInventoryParams } from "./product-list";

const row = (variantId: string, stockQty: number, extra: Partial<InventoryRow> = {}): InventoryRow => ({
  variantId,
  productId: "p",
  name: "Lawn Suit",
  sku: "K12",
  color: "maroon",
  status: "active",
  sizeLabel: "M",
  pricePkr: 100,
  stockQty,
  setAside: 0,
  ...extra,
});

const rows = [row("a", 0), row("b", 2), row("c", 3, { sku: "K13", name: "Abaya", color: null }), row("d", 10)];

describe("inventory", () => {
  it("adds up units, value, low and sold-out sizes", () => {
    expect(inventoryTotals(rows)).toEqual({ sizes: 4, units: 15, valuePkr: 1500, low: 1, out: 1 });
  });

  it("follows one change the same as counting again", () => {
    for (const [from, to] of [[0, 1], [2, 3], [3, 2], [2, 0], [10, 0]] as const) {
      const index = rows.findIndex((item) => item.stockQty === from);
      const next = rows.map((item, position) => (position === index ? { ...item, stockQty: to } : item));
      expect(adjustTotals(inventoryTotals(rows), 100, from, to)).toEqual(inventoryTotals(next));
    }
  });

  it("filters by level and text", () => {
    const ids = (raw: Record<string, string>) => filterInventory(rows, parseInventoryParams(raw)).map((item) => item.variantId);
    expect(ids({})).toEqual(["a", "b", "c", "d"]);
    expect(ids({ stock: "low" })).toEqual(["b"]);
    expect(ids({ stock: "out" })).toEqual(["a"]);
    expect(ids({ q: "abaya" })).toEqual(["c"]);
  });
});

describe("nextCopySku", () => {
  it("finds the next free code", () => {
    expect(nextCopySku("K12", new Set(["K12"]))).toBe("K12-COPY");
    expect(nextCopySku("K12", new Set(["K12", "K12-COPY", "K12-COPY-2"]))).toBe("K12-COPY-3");
    // A copy of a copy doesn't pile up.
    expect(nextCopySku("K12-COPY-2", new Set(["K12-COPY", "K12-COPY-2"]))).toBe("K12-COPY-3");
    expect(nextCopySku("A".repeat(64), new Set()).length).toBeLessThanOrEqual(64);
  });
});
