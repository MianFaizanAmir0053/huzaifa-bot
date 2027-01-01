import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GUIDE, item } from "../agent/test-chat";
import type { CatalogItem } from "../catalog/search";
import { withoutHeld } from "../orders/holds";
import { lastPieces, noteSize, reopenRestocked, undoSize } from "./sizes";
import { PhotoError } from "./types";

type Row = Record<string, unknown> & { id: string };
type Size = [label: string, count: number, code?: string | null];

const SKU = "HD-1";
const NORMAL: Record<string, string> = { "Ask us": "ASKUS", Medium: "M" };
const sizeRow = ([label, count, code = null]: Size, index: number): Row => ({ id: `v${index}`, product_id: "p1", size_label: label, normalized_size: NORMAL[label] ?? label.toUpperCase(), stock_qty: count, variant_sku: code });
const orderOf = (size: string, variant: string): Row => ({
  id: "o1", order_number: 1001, status: "placed", internal_note: null, placed_at: new Date().toISOString(), updated_at: new Date().toISOString(),
  order_items: [{ product_id: "p1", size_label: size, normalized_size: variant, quantity: 1 }],
});

// As much of the database as this needs. `during`: what happens in the shop right before one of our changes.
function shopWith(sizes: Size[], { orders = [] as Row[], status = "active", during = (() => {}) as (step: string, report: (till: number) => void) => void, failing = "" } = {}) {
  const tables: Record<string, Row[]> = { products: [{ id: "p1", sku: SKU, status }], product_variants: sizes.map(sizeRow), orders };
  let next = 1;
  const rows = () => tables.product_variants!;
  // What a report of the till does to a product with one code (sync_pos_items): only "none left" is true of several sizes.
  const report = (till: number) => {
    if (rows().length === 1 || till < 1) for (const row of rows()) row.stock_qty = till;
  };
  const from = (table: string) => {
    const tests: ((row: Row) => boolean)[] = [];
    let step = "select";
    let values: Record<string, unknown> = {};
    const run = (): { data: Row[] | null; error: { code: string; message: string } | null } => {
      if (step !== "select") during(step, report);
      if (step === failing) return { data: null, error: { code: "08006", message: "connection failure" } };
      const found = tables[table]!.filter((row) => tests.every((test) => test(row)));
      if (step === "insert") {
        if (rows().some((row) => row.normalized_size === values.normalized_size)) return { data: null, error: { code: "23505", message: "duplicate key value" } };
        const added = { id: `new${next++}`, ...values };
        rows().push(added);
        return { data: [added], error: null };
      }
      if (step === "update") for (const row of found) Object.assign(row, values);
      if (step === "delete") tables[table] = tables[table]!.filter((row) => !found.includes(row));
      return { data: found, error: null };
    };
    const one = async () => {
      const { data, error } = run();
      return { data: data?.[0] ?? null, error };
    };
    const query = {
      select: () => query, returns: () => query, or: () => query, gte: () => query, order: () => query, limit: () => query,
      eq: (column: string, value: unknown) => (tests.push((row) => row[column] === value), query),
      in: (column: string, allowed: unknown[]) => (tests.push((row) => allowed.includes(row[column])), query),
      insert: (added: Record<string, unknown>) => ((step = "insert"), (values = added), query),
      update: (changed: Record<string, unknown>) => ((step = "update"), (values = changed), query),
      delete: () => ((step = "delete"), query),
      single: one, maybeSingle: one,
      then: (done: (value: unknown) => unknown, fail: (reason: unknown) => unknown) => new Promise((resolve) => resolve(run())).then(done, fail),
    };
    return query;
  };
  return { client: { from } as unknown as SupabaseClient, report, sizes: () => rows().map((row): Size => [String(row.size_label), Number(row.stock_qty), row.variant_sku as string | null]) };
}

const ONE: Size[] = [["Ask us", 1, SKU]];
const NOTED: Size[] = [["Ask us", 0, SKU], ["L", 1]];
const refusal = async (work: Promise<unknown>): Promise<string> => {
  const reason = await work.then(() => null, (error: unknown) => error);
  expect(reason).toBeInstanceOf(PhotoError);
  return (reason as PhotoError).message;
};

afterEach(() => vi.restoreAllMocks());

describe("noting the size of the last piece", () => {
  it("gives the piece to that size and keeps the till's code with the empty place", async () => {
    for (const code of [SKU, SKU.toLowerCase(), null]) {
      const shop = shopWith([["Ask us", 1, code]]);
      expect(await noteSize(shop.client, "p1", "L")).toBe("L");
      expect(shop.sizes()).toEqual([["Ask us", 0, code], ["L", 1, null]]);
    }
  });

  it("writes letter sizes one way, and everything else as it is on the label", async () => {
    for (const [typed, saved] of [[" xl ", "XL"], ["Extra large", "XL"], ["2XL", "XXL"], ["4xl", "4XL"], ["5-6  years", "5-6 years"], ["32", "32"], ["Free size", "Free size"]] as const) {
      const shop = shopWith(ONE);
      expect(await noteSize(shop.client, "p1", typed), typed).toBe(saved);
      expect(shop.sizes()[1]![0]).toBe(saved);
    }
  });

  it("refuses what is no size", async () => {
    const shop = shopWith(ONE);
    for (const typed of ["", "  ", "-", "ask us", "x".repeat(31)]) expect(await refusal(noteSize(shop.client, "p1", typed)), typed).toBe("Type the size as it is on the label.");
    expect(shop.sizes()).toEqual(ONE);
  });

  it("is only for a single piece whose size nobody knows", async () => {
    const others: Size[][] = [[["Ask us", 2, SKU]], [["Ask us", 0, SKU]], [["Ask us", 1, "OTHER-CODE"]], [["M", 1, SKU]], NOTED, [["Ask us", 1, SKU], ["L", 1]], [["Ask us", 1, SKU], ["L", 0]], []];
    for (const sizes of others) {
      const shop = shopWith(sizes);
      expect(await refusal(noteSize(shop.client, "p1", "M")), JSON.stringify(sizes)).toMatch(/^This changed in the meantime/);
      expect(shop.sizes()).toEqual(sizes.map(([label, count, code = null]) => [label, count, code]));
    }
    expect(await refusal(noteSize(shopWith(ONE, { status: "archived" }).client, "p1", "L"))).toBe("That product isn't in the shop any more.");
  });

  it("leaves a piece alone that a customer has ordered", async () => {
    const shop = shopWith(ONE, { orders: [orderOf("M", "ASKUS")] });
    expect(await refusal(noteSize(shop.client, "p1", "L"))).toBe("A customer has ordered this piece. Tell the shop owner its size.");
    expect(shop.sizes()).toEqual(ONE);
  });

  it("leaves nothing behind when the piece is sold in that moment, or new ones come", async () => {
    // Sold before the size is there, and right after it.
    for (const moment of ["insert", "update"]) {
      let sold = false;
      const shop = shopWith(ONE, { during: (step, report) => { if (step === moment && !sold) { sold = true; report(0); } } });
      expect(await refusal(noteSize(shop.client, "p1", "L")), moment).toMatch(/^This changed in the meantime/);
      expect(shop.sizes(), moment).toEqual([["Ask us", 0, SKU]]);
    }
    const shop = shopWith(ONE, { during: (step, report) => { if (step === "insert") report(4); } });
    expect(await refusal(noteSize(shop.client, "p1", "L"))).toMatch(/^This changed in the meantime/);
    expect(shop.sizes()).toEqual([["Ask us", 4, SKU]]);
  });

  it("keeps the first of two sizes that are noted at once", async () => {
    const shop = shopWith(ONE);
    const both = await Promise.allSettled([noteSize(shop.client, "p1", "L"), noteSize(shop.client, "p1", "M")]);
    expect(both.map(({ status }) => status).sort()).toEqual(["fulfilled", "rejected"]);
    const sizes = shop.sizes();
    expect(sizes).toHaveLength(2);
    expect(sizes[1]).toEqual([both[0]!.status === "fulfilled" ? "L" : "M", 1, null]);
  });

  it("takes the size away again when the piece can't be given to it", async () => {
    const shop = shopWith(ONE, { failing: "update" });
    await expect(noteSize(shop.client, "p1", "L")).rejects.toThrow("Could not change the count: connection failure");
    expect(shop.sizes()).toEqual(ONE);
  });
});

describe("undoing a noted size", () => {
  it("makes the size unknown again", async () => {
    const shop = shopWith(NOTED);
    await undoSize(shop.client, "p1", "L");
    expect(shop.sizes()).toEqual(ONE);
    // Corrected.
    await noteSize(shop.client, "p1", "M");
    expect(shop.sizes()).toEqual([["Ask us", 0, SKU], ["M", 1, null]]);
  });

  it("sends the worker to the owner once a customer has ordered it", async () => {
    const shop = shopWith(NOTED, { orders: [orderOf("L", "L")] });
    expect(await refusal(undoSize(shop.client, "p1", "L"))).toBe("A customer has ordered this piece in size L. Ask the shop owner to change it.");
    expect(shop.sizes()).toEqual([["Ask us", 0, SKU], ["L", 1, null]]);
  });

  it("has nothing to do when the piece is sold, or noted in another size since", async () => {
    const sold = shopWith([["Ask us", 0, SKU], ["L", 0]]);
    expect(await refusal(undoSize(sold.client, "p1", "L"))).toBe("This piece has been sold, so there is nothing to undo.");
    expect(sold.sizes()).toEqual([["Ask us", 0, SKU], ["L", 0, null]]);
    for (const sizes of [[["Ask us", 0, SKU], ["M", 1]], ONE, [["Ask us", 0, SKU], ["L", 1], ["M", 0]], [["Ask us", 0, SKU], ["L", 1, "HD-1-L"]]] as Size[][]) {
      const shop = shopWith(sizes);
      expect(await refusal(undoSize(shop.client, "p1", "L")), JSON.stringify(sizes)).toMatch(/^This changed in the meantime/);
      expect(shop.sizes()).toEqual(sizes.map(([label, count, code = null]) => [label, count, code]));
    }
  });

  it("doesn't bring back a piece that is sold in that moment", async () => {
    const shop = shopWith(NOTED, { during: (step, report) => { if (step === "delete") report(0); } });
    expect(await refusal(undoSize(shop.client, "p1", "L"))).toBe("This piece has been sold, so there is nothing to undo.");
    expect(shop.sizes()).toEqual([["Ask us", 0, SKU], ["L", 0, null]]);
  });
});

describe("new pieces of a product with a noted size", () => {
  const till = (pieces: number) => new Map([["p1", pieces]]);

  it("are all of unknown size, also when the noted one was sold before", async () => {
    for (const left of [1, 0]) {
      const shop = shopWith([["Ask us", 0, SKU], ["L", left]]);
      expect(await reopenRestocked(shop.client, till(4))).toEqual(["p1"]);
      expect(shop.sizes()).toEqual([["Ask us", 4, SKU]]);
    }
  });

  it("change nothing about sizes that the shop typed in itself", async () => {
    const own: Size[][] = [[["Ask us", 0, SKU], ["L", 2]], [["Ask us", 0, SKU], ["L", 1], ["M", 0]], [["Ask us", 0, SKU], ["L", 1, "HD-1-L"]], [["M", 0], ["L", 1]], [["Ask us", 1, SKU], ["L", 0]], [["L", 1]]];
    for (const sizes of own) {
      const shop = shopWith(sizes);
      expect(await reopenRestocked(shop.client, till(4)), JSON.stringify(sizes)).toEqual([]);
      expect(shop.sizes()).toEqual(sizes.map(([label, count, code = null]) => [label, count, code]));
    }
    // No more than there were.
    expect(await reopenRestocked(shopWith(NOTED).client, till(1))).toEqual([]);
  });

  it("wait for the next report when the last one is sold in that moment", async () => {
    const shop = shopWith(NOTED, { during: (step, report) => { if (step === "delete") report(0); } });
    expect(await reopenRestocked(shop.client, till(4))).toEqual([]);
    expect(shop.sizes()).toEqual([["Ask us", 0, SKU], ["L", 0, null]]);
  });

  it("asks for many products a few at a time", async () => {
    const asked: number[] = [];
    const client = { from: () => ({ select: () => ({ in: (_: string, ids: string[]) => (asked.push(ids.length), { returns: async () => ({ data: [], error: null }) }) }) }) } as unknown as SupabaseClient;
    expect(await reopenRestocked(client, new Map(Array.from({ length: 120 }, (_, index) => [`p${index}`, 5])))).toEqual([]);
    expect(asked).toEqual([50, 50, 20]);
  });

  it("make the whole round: noted, sold, and new ones without a size", async () => {
    const shop = shopWith(ONE);
    await noteSize(shop.client, "p1", "L");
    shop.report(1);
    expect(shop.sizes()).toEqual([["Ask us", 0, SKU], ["L", 1, null]]);
    shop.report(0);
    expect(shop.sizes()).toEqual([["Ask us", 0, SKU], ["L", 0, null]]);
    shop.report(3);
    await reopenRestocked(shop.client, till(3));
    expect(shop.sizes()).toEqual([["Ask us", 3, SKU]]);
  });
});

describe("the products on the Sizes tab", () => {
  const product = (id: string, name: string, category: string, sizes: Size[], ordered = false): CatalogItem => {
    const piece = item(id, name, category, []);
    const rows = sizes.map(([label, count]) => ({ size: label, normalizedSize: NORMAL[label] ?? label.toUpperCase(), stockQty: count }));
    const holds = ordered ? new Map([[piece.id, [{ id: "o1", number: 1, quantity: 1, size: "L", variant: rows.find((row) => row.stockQty)!.normalizedSize }]]]) : new Map();
    return { ...piece, variants: withoutHeld(piece.id, rows, holds) };
  };
  const listed = (...items: CatalogItem[]) => lastPieces(items, GUIDE).map(({ item: { name }, noted }) => (noted ? `${name}: ${noted}` : name));

  it("have one piece left and no size, or had it noted", () => {
    const hoodie = product("a", "Zip Hoodie", "hoodie", ONE);
    const noted = product("b", "Plain Hoodie", "hoodie", NOTED);
    const rest = [
      product("c", "Two left", "hoodie", [["Ask us", 2]]), product("d", "Sold out", "hoodie", [["Ask us", 0]]), product("e", "Sold since", "hoodie", [["Ask us", 0], ["L", 0]]),
      product("f", "Sizes known", "hoodie", [["M", 1], ["L", 0]]), product("g", "One size known", "hoodie", [["L", 1]]), product("h", "More of the size", "hoodie", [["Ask us", 0], ["L", 2]]),
      product("i", "NY Cap", "cap", ONE), product("j", "Ordered", "hoodie", ONE, true),
    ];
    expect(listed(hoodie, ...rest, noted, product("k", "Jeans", "jeans", ONE))).toEqual(["Plain Hoodie: L", "Zip Hoodie", "Jeans"]);
    // Still on the list, so that the worker hears why it can't be undone.
    expect(listed(product("l", "Ordered since", "hoodie", NOTED, true))).toEqual(["Ordered since: L"]);
  });

  it("offer the sizes that such a piece comes in, also once it is noted", () => {
    const sizes = (category: string, rows: Size[], name = "Piece") => lastPieces([product("a", name, category, rows)], "")[0]!.sizes;
    expect(sizes("hoodie", ONE)).toEqual(["S", "M", "L", "XL", "XXL", "XXXL"]);
    expect(sizes("hoodie", NOTED)).toEqual(["S", "M", "L", "XL", "XXL", "XXXL"]);
    expect(sizes("jeans", ONE)).toEqual(["28", "30", "32", "34", "36", "38", "40", "42"]);
    expect(sizes("t-shirt", ONE, "Kids T Shirt")[2]).toBe("5-6 years");
  });
});
