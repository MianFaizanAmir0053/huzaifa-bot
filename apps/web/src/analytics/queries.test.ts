import { beforeEach, describe, expect, it, vi } from "vitest";
import { listCustomers, loadReports } from "./queries";
import { parseRange } from "./ranges";

const client = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }));
const readAllProducts = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("../lib/supabase/server", () => ({ createSupabaseServerClient: async () => client }));
vi.mock("../catalog/admin/catalog-data", () => ({ readAllProducts }));

type Failure = { code: string; message: string };

// The orders table, which answers at most 1,000 rows at once. Tells what it was asked for.
function ordersAre(all: object[] | ((columns: string) => object[]), error: Failure | null = null) {
  const asked: unknown[][] = [];
  client.from.mockImplementation(() => {
    let rows: object[] = [];
    const query: Record<string, (...given: never[]) => unknown> = {
      select: (columns: string) => ((rows = Array.isArray(all) ? all : all(columns)), query),
      gte: (...filter: string[]) => (asked.push(["from", ...filter]), query),
      lt: (...filter: string[]) => (asked.push(["before", ...filter]), query),
      order: () => query,
      range: (from: number, to: number) => {
        asked.push(["rows", from, to]);
        return { returns: async () => ({ data: error ? null : rows.slice(from, Math.min(to + 1, from + 1_000)), error }) };
      },
    };
    return query;
  });
  return asked;
}

const report = {
  totals: { sales: 0, orders: 0, units: 0, customers: 0, cancelled: 0 },
  daily: [],
  statuses: {},
  topProducts: [],
  categories: [],
  sizes: [],
  cities: [],
  inventory: { units: 0, value: 0, lowSizes: 0, outSizes: 0 },
};
const range = parseRange({ range: "7" }, new Date("2026-12-28T10:00:00Z"));

beforeEach(() => {
  client.rpc.mockReset().mockResolvedValue({ data: report, error: null });
  readAllProducts.mockReset().mockResolvedValue([]);
});

describe("listCustomers", () => {
  it("reads on after the first 1,000 orders", async () => {
    const asked = ordersAre(
      Array.from({ length: 2_000 }, (_, index) => ({ phone: String(923_000_000_000 + index), customer_name: null, address: null, city: null, status: "placed", items_total_pkr: 1, placed_at: null, created_at: "2026-12-01T10:00:00Z" })),
    );
    expect(await listCustomers()).toHaveLength(2_000);
    expect(asked).toEqual([["rows", 0, 999], ["rows", 1_000, 1_999], ["rows", 2_000, 2_999]]);
  });

  it("doesn't go on with half of them", async () => {
    ordersAre([], { code: "57014", message: "statement timeout" });
    await expect(listCustomers()).rejects.toThrow("Could not load orders: statement timeout");
  });
});

describe("loadReports", () => {
  it("asks for the period, the one before it and the orders started in it", async () => {
    const asked = ordersAre((columns) =>
      columns.includes("order_items")
        ? []
        : [
            { status: "draft", summary_fingerprint: null, placed_at: null, shipped_at: null, delivered_at: null },
            { status: "placed", summary_fingerprint: "x", placed_at: "2026-12-27T10:00:00Z", shipped_at: null, delivered_at: null },
          ],
    );
    expect(await loadReports(range)).toMatchObject({ current: { totals: { orders: 0 } }, steps: { started: 2, billed: 1, paid: 1, dispatched: 0 }, sizes: [] });
    expect(client.rpc.mock.calls).toEqual([
      ["store_analytics", { p_from: "2026-12-21T19:00:00.000Z", p_to: "2026-12-28T19:00:00.000Z" }],
      ["store_analytics", { p_from: "2026-12-14T19:00:00.000Z", p_to: "2026-12-21T19:00:00.000Z" }],
    ]);
    const inPeriod = (when: string) => [["from", when, "2026-12-21T19:00:00.000Z"], ["before", when, "2026-12-28T19:00:00.000Z"]];
    expect(asked).toHaveLength(6);
    expect(asked).toEqual(expect.arrayContaining([...inPeriod("created_at"), ...inPeriod("placed_at"), ["rows", 0, 999]]));
  });

  it("counts every size that was sold, however many different ones there are", async () => {
    const items = (...sizes: [size_label: string, quantity: number][]) => sizes.map(([size_label, quantity]) => ({ size_label, quantity }));
    // Ten labels, each of them once, and M only among others.
    const mixed = ["S", "L", "XL", "XXL", "30", "32", "34", "36"].map((size) => ({ status: "placed", order_items: items([`M, ${size}`, 2]) }));
    ordersAre((columns) => (columns.includes("order_items") ? [...mixed, { status: "delivered", order_items: items(["XL", 3], ["Ask us", 1]) }, { status: "cancelled", order_items: items(["S", 5]) }, { status: "draft", order_items: items(["S", 5]) }] : []));
    const { sizes } = (await loadReports(range))!;
    expect(sizes.slice(0, 2)).toEqual([{ label: "M", units: 8 }, { label: "XL", units: 4 }]);
    expect(sizes).toHaveLength(10);
    expect(sizes).toContainEqual({ label: "S", units: 1 });
  });

  it("doesn't take the empty place beside a noted size for one that is sold out", async () => {
    ordersAre([]);
    client.rpc.mockResolvedValue({ data: { ...report, inventory: { units: 2, value: 2, lowSizes: 1, outSizes: 4 } }, error: null });
    const size = (normalized_size: string, stock_qty: number) => ({ normalized_size, stock_qty });
    // One noted, one sold since it was, and one that is sold out without anybody knowing its size.
    readAllProducts.mockResolvedValue([[size("ASKUS", 0), size("L", 1)], [size("M", 0), size("ASKUS", 0)], [size("ASKUS", 0)]].map((product_variants) => ({ product_variants })));
    expect((await loadReports(range))!.current.inventory).toEqual({ units: 2, value: 2, lowSizes: 1, outSizes: 2 });
  });

  it("knows a database without the function from one that failed", async () => {
    ordersAre([]);
    client.rpc.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "Could not find the function public.store_analytics(p_from, p_to) in the schema cache" } });
    expect(await loadReports(range)).toBeNull();
    client.rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "not allowed" } });
    await expect(loadReports(range)).rejects.toThrow("Could not load analytics: not allowed");
  });
});
