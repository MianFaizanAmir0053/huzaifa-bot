import { describe, expect, it } from "vitest";
import { PriceChangeSchema, changedPrice, describePriceChange, previewPriceChange } from "./bulk-price";

describe("changedPrice", () => {
  it("changes by a percentage, rounded to the nearest 10", () => {
    expect(changedPrice(3500, { mode: "percent", value: 10 })).toBe(3850);
    expect(changedPrice(3499, { mode: "percent", value: -10 })).toBe(3150);
    // Exactly halfway goes up, however floating point would have put it.
    expect(changedPrice(4500, { mode: "percent", value: 15 })).toBe(5180);
    expect(changedPrice(1150, { mode: "percent", value: -30 })).toBe(810);
  });

  it("changes by an amount, rounded to the nearest 10", () => {
    expect(changedPrice(3500, { mode: "amount", value: -200 })).toBe(3300);
    expect(changedPrice(3499, { mode: "amount", value: 200 })).toBe(3700);
  });

  it("leaves a product without a price, or whose price would be used up, alone", () => {
    expect(changedPrice(0, { mode: "percent", value: 10 })).toBeNull();
    expect(changedPrice(200, { mode: "amount", value: -200 })).toBeNull();
    expect(changedPrice(200, { mode: "amount", value: -198 })).toBeNull();
    expect(changedPrice(999_999_990, { mode: "percent", value: 10 })).toBeNull();
  });
});

describe("PriceChangeSchema", () => {
  it("refuses no change, fractions and extremes", () => {
    const ok = (mode: string, value: number) => PriceChangeSchema.safeParse({ mode, value }).success;
    expect(ok("percent", -90)).toBe(true);
    expect(ok("percent", -91)).toBe(false);
    expect(ok("percent", 0)).toBe(false);
    expect(ok("amount", 1.5)).toBe(false);
    expect(ok("amount", -2_000_000)).toBe(false);
    expect(ok("other", 5)).toBe(false);
  });
});

describe("previewPriceChange", () => {
  it("shows examples and what stays", () => {
    const products = ["A", "B", "C", "D"].map((sku) => ({ sku, pricePkr: 1000 }));
    expect(previewPriceChange([...products, { sku: "E", pricePkr: 0 }], { mode: "percent", value: -10 })).toEqual({
      text: "-10%, rounded to the nearest 10: A Rs 1,000 → Rs 900, B Rs 1,000 → Rs 900, C Rs 1,000 → Rs 900 and 1 more. 1 left alone (no price yet, or nothing would remain).",
      changing: 4,
    });
    expect(previewPriceChange([{ sku: "A", pricePkr: 1000 }], { mode: "amount", value: 2 })).toEqual({ text: "+Rs 2, rounded to the nearest 10: no price changes.", changing: 0 });
    expect(describePriceChange({ mode: "amount", value: -1500 })).toBe("-Rs 1,500");
  });
});
