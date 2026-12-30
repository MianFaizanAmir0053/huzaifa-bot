import { describe, expect, it } from "vitest";
import { readReport, sizesSold } from "./report";

// As store_analytics answers, with the parts the page leaves out.
const answer = {
  totals: { sales: 9_500, delivery: 500, orders: 3, units: 4, customers: 2, deliveredSales: 0, webOrders: 1, cancelled: 1, visitors: 0 },
  daily: [
    { day: "2026-12-01", orders: 0, web: 0, whatsapp: 0, visitors: 0 },
    { day: "2026-12-02", orders: 3, web: 2_000, whatsapp: 7_500, visitors: 0 },
  ],
  statuses: { placed: 2, confirmed: 1, cancelled: 1 },
  channels: { whatsapp: { orders: 2, sales: 7_500 } },
  topProducts: [{ id: null, name: "Zara Hoodie", sku: "K12", units: 2, sales: 5_500 }],
  categories: [{ label: "deleted products", units: 2, sales: 5_500 }],
  sizes: [{ label: "ASK US", units: 1 }, { label: "M, L", units: 2 }],
  cities: [{ label: "Lahore", orders: 2, sales: 7_500 }],
  funnel: { visit: 0, view_product: 0, add_to_cart: 0, begin_checkout: 0, purchase: 0 },
  topViewed: [],
  inventory: { units: 120, value: 300_000, lowSizes: 4, outSizes: 7 },
};

describe("readReport", () => {
  it("keeps what the page shows, and adds up a day's sales", () => {
    const report = readReport(answer);
    expect(report.totals).toEqual({ sales: 9_500, orders: 3, units: 4, customers: 2, cancelled: 1 });
    expect(report.daily).toEqual([
      { day: "2026-12-01", orders: 0, sales: 0 },
      { day: "2026-12-02", orders: 3, sales: 9_500 },
    ]);
    for (const part of ["funnel", "sizes"]) expect(report).not.toHaveProperty(part);
  });

  it("doesn't take something else for a report", () => {
    expect(() => readReport(null)).toThrow();
    expect(() => readReport({ totals: {} })).toThrow();
  });
});

describe("sizesSold", () => {
  it("counts each piece of a line for its own size", () => {
    expect(sizesSold([{ label: "M", units: 5 }, { label: "M, M, L", units: 6 }, { label: "XL", units: 1 }])).toEqual([
      { label: "M", units: 9 },
      { label: "L", units: 2 },
      { label: "XL", units: 1 },
    ]);
  });

  it("knows one size by its other names, however the shop wrote it", () => {
    expect(sizesSold([{ label: "xxl", units: 3 }, { label: "2XL", units: 2 }, { label: "5-6 YEARS", units: 3 }, { label: "5-6 years", units: 1 }, { label: "Free Size", units: 2 }, { label: "xl", units: 1 }, { label: "Ask us", units: 1 }])).toEqual([
      { label: "XXL", units: 5 },
      { label: "5-6 years", units: 4 },
      { label: "Free size", units: 2 },
      { label: "XL", units: 1 },
      { label: "Not recorded", units: 1 },
    ]);
  });

  it("leaves a label alone that has a comma of its own", () => {
    expect(sizesSold([{ label: "2-3 YEARS, TALL", units: 1 }])).toEqual([{ label: "2-3 years, tall", units: 1 }]);
    expect(sizesSold([])).toEqual([]);
  });
});
