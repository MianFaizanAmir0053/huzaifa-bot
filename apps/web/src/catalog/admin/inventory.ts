import { LOW_STOCK, matchesSearch, type InventoryParams } from "./product-list";

// One size of one product, as the inventory page lists it.
export type InventoryRow = {
  variantId: string;
  productId: string;
  name: string;
  sku: string;
  color: string | null;
  status: "draft" | "active";
  sizeLabel: string;
  pricePkr: number;
  // As the till counts them, with those that are set aside for an order (orders/holds.ts).
  stockQty: number;
  setAside: number;
};

export type InventoryTotals = { sizes: number; units: number; valuePkr: number; low: number; out: number };

const isLow = (stock: number) => stock > 0 && stock <= LOW_STOCK;

export const stockLevel = (stock: number): "out" | "low" | "ok" => (stock === 0 ? "out" : isLow(stock) ? "low" : "ok");

export function inventoryTotals(rows: readonly InventoryRow[]): InventoryTotals {
  const totals: InventoryTotals = { sizes: rows.length, units: 0, valuePkr: 0, low: 0, out: 0 };
  for (const row of rows) {
    totals.units += row.stockQty;
    totals.valuePkr += row.stockQty * row.pricePkr;
    if (isLow(row.stockQty)) totals.low += 1;
    if (row.stockQty === 0) totals.out += 1;
  }
  return totals;
}

// The totals after one size went from one count to another, so the page needn't load everything again.
export function adjustTotals(totals: InventoryTotals, pricePkr: number, from: number, to: number): InventoryTotals {
  return {
    sizes: totals.sizes,
    units: totals.units + to - from,
    valuePkr: totals.valuePkr + (to - from) * pricePkr,
    low: totals.low + Number(isLow(to)) - Number(isLow(from)),
    out: totals.out + Number(to === 0) - Number(from === 0),
  };
}

// Low here is 1 to LOW_STOCK pieces of this size; sold-out sizes have their own filter.
export function filterInventory(rows: readonly InventoryRow[], params: InventoryParams): InventoryRow[] {
  return rows.filter(
    (row) =>
      (params.stock === "all" || stockLevel(row.stockQty) === params.stock) && matchesSearch(params.q, [row.name, row.sku, row.color, row.sizeLabel]),
  );
}
