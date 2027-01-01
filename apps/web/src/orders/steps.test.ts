import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { courierOwes, proofLine, receivedLine, receivedPkr, settledLine, theirWish, wishLine } from "./notes";
import { HELD, toRows, type SavedLine, type SavedOrder } from "./order";
import { accept, cancel, changeDetails, changeSize, changeTracking, collect, deliver, dispatch, MOVED_ON, saveTeamNote, settle, sizeIsThere, sizeStillOpen, takeUpAgain, trackingFrom, withReceipt } from "./steps";
import { adminOrder, at, CAP, HOODIE } from "./test-order";

type Row = Record<string, unknown>;
const NOW = new Date(at("18:00"));
const DOWN = { code: "08006", message: "connection failure" };

// As much of the database as the steps use: an update changes the rows that every condition holds for.
function database(order: SavedOrder, { sizes = [] as Row[], down = [] as string[], rpc = vi.fn<(name: string, values: Row) => Promise<{ error: { code: string; message: string } | null }>>(async () => ({ error: null })) } = {}) {
  const row: Row = { id: order.id, status: order.status, updated_at: order.updatedAt, summary_fingerprint: order.fingerprint, internal_note: order.internalNote };
  const items: Row[] = toRows(order.lines).map(({ productId, variant, label }) => ({ order_id: order.id, product_id: productId, normalized_size: variant, size_label: label }));
  const tables: Record<string, Row[]> = { orders: [row], order_items: items, product_variants: sizes };
  const updates: Row[] = [];
  const from = (table: string) => {
    const conditions: ((candidate: Row) => boolean)[] = [];
    let values: Row | null = null;
    const answer = () => {
      if (down.includes(table)) return { data: null, error: DOWN };
      const found = tables[table]!.filter((candidate) => conditions.every((holds) => holds(candidate)));
      if (values && found.length) updates.push(values);
      for (const one of found) if (values) Object.assign(one, values);
      return { data: found, error: null };
    };
    const query: Row = {
      select: () => query,
      returns: () => query,
      update: (changed: Row) => ((values = changed), query),
      eq: (column: string, value: unknown) => (conditions.push((candidate) => candidate[column] === value), query),
      in: (column: string, allowed: unknown[]) => (conditions.push((candidate) => allowed.includes(candidate[column])), query),
      maybeSingle: async () => {
        const { data, error } = answer();
        return { data: data?.[0] ?? null, error };
      },
      then: (done: (value: unknown) => void) => done(answer()),
    };
    return query;
  };
  return { client: { from, rpc } as unknown as SupabaseClient, row, items, updates, rpc };
}

const SIZES = [
  { id: "v1", product_id: HOODIE.productId, size_label: "L", normalized_size: "L" },
  { id: "v2", product_id: HOODIE.productId, size_label: "M", normalized_size: "M" },
  { id: "v3", product_id: CAP.productId, size_label: "Free size", normalized_size: "FREE" },
];

beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));
afterEach(() => vi.restoreAllMocks());

describe("collect", () => {
  it("notes the courier's money once, for a parcel that was paid at the door", async () => {
    const order = adminOrder({ status: "delivered", cod: true });
    const { client, row } = database(order);
    expect(await collect(client, order, NOW)).toEqual({});
    const now = { ...order, internalNote: row.internal_note as string };
    expect(receivedPkr(now)).toBe(2_750);
    expect(courierOwes(now)).toBe(false);
    expect(row).not.toHaveProperty("payment_method");
    expect(await collect(client, now, NOW)).toEqual({ error: MOVED_ON });
    for (const more of [{ status: "shipped" as const, cod: true }, { status: "delivered" as const, cod: false }]) {
      const other = adminOrder(more);
      expect(await collect(database(other).client, other, NOW)).toEqual({ error: MOVED_ON });
    }
  });
});

describe("sizeIsThere", () => {
  const held = adminOrder({ status: "draft", placedAt: null, fingerprint: `${HELD}abc` });

  it("lets them pay like anybody else, once", async () => {
    const { client, row } = database(held);
    expect(await sizeIsThere(client, held)).toEqual({});
    expect(row.summary_fingerprint).toBe("abc");
    expect(await sizeIsThere(client, held)).toEqual({ error: MOVED_ON });
  });

  it("can be taken back when the accounts couldn't be sent", async () => {
    const { client, row } = database(held);
    await sizeIsThere(client, held);
    expect(await sizeStillOpen(client, held)).toEqual({});
    expect(row.summary_fingerprint).toBe(held.fingerprint);
  });

  it("leaves an order alone that has changed since, or can't be reached", async () => {
    const { client, row, updates } = database(held);
    row.summary_fingerprint = `${HELD}other pieces`;
    expect(await sizeIsThere(client, held)).toEqual({ error: MOVED_ON });
    expect(updates).toEqual([]);
    expect((await sizeIsThere(database(held, { down: ["orders"] }).client, held)).error).toBe("Could not save that. Try again.");
  });
});

describe("accept", () => {
  const confirmed = { status: "confirmed", confirmed_at: NOW.toISOString() };
  const PROOF = proofLine(null, "screenshot", "", new Date(at("16:00")));

  it("confirms an order whose payment has come", async () => {
    const order = adminOrder({ internalNote: PROOF });
    const { client, updates } = database(order);
    expect(await accept(client, order, 2_750, NOW)).toEqual({});
    expect(updates).toEqual([{ ...confirmed, payment_method: "bank_transfer", internal_note: `${PROOF}\nPayment received, 2026-09-28 23:00: Rs 2,750` }]);
  });

  it("takes one that is still open in the chat through both steps", async () => {
    const order = adminOrder({ status: "draft", placedAt: null, cod: true });
    const { client, updates } = database(order);
    expect(await accept(client, order, 0, NOW)).toEqual({});
    expect(updates).toEqual([{ status: "placed", placed_at: NOW.toISOString(), payment_method: "cod", internal_note: null }, confirmed]);
  });

  it("goes by what has arrived, not by what they had asked for", async () => {
    // They wanted to pay the courier, and have sent a part of it, or all of it. Or the other way round.
    for (const [cod, received, method] of [[true, 500, "cod"], [true, 2_750, "bank_transfer"], [true, 3_000, "bank_transfer"], [false, 500, "cod"], [false, 0, "cod"]] as const) {
      const order = adminOrder({ cod, internalNote: PROOF });
      const { client, row } = database(order);
      expect(await accept(client, order, received, NOW)).toEqual({});
      expect(row).toMatchObject({ status: "confirmed", payment_method: method, internal_note: `${PROOF}\n${receivedLine(received, NOW)}` });
    }
  });

  it("writes down what comes later without taking the order back", async () => {
    const order = adminOrder({ status: "packed", cod: true, internalNote: receivedLine(500, new Date(at("16:00"))) });
    for (const status of ["confirmed", "packed", "shipped"] as const) {
      const { client, updates, row } = database({ ...order, status });
      expect(await accept(client, { ...order, status }, 2_750, NOW)).toEqual({});
      expect(updates).toEqual([{ payment_method: "bank_transfer", internal_note: `${order.internalNote}\n${receivedLine(2_750, NOW)}` }]);
      expect(row.status).toBe(status);
    }
    const over = adminOrder({ status: "delivered" });
    expect((await accept(database(over).client, over, 0, NOW)).error).toContain("moved on");
  });

  it("leaves no line where there is nothing to say", () => {
    const received = (order: SavedOrder, amount: number) => withReceipt(order, amount, NOW).internalNote;
    expect(received(adminOrder({ cod: true }), 0)).toBeNull();
    const before = receivedLine(500, new Date(at("16:00")));
    expect(received(adminOrder({ cod: true, internalNote: before }), 500)).toBe(before);
    // They have looked, and there is still no more than that.
    expect(received(adminOrder({ cod: true, internalNote: `${before}\n${PROOF}` }), 500)).toBe(`${before}\n${PROOF}\n${receivedLine(500, NOW)}`);
  });

  it("doesn't overwrite what the bot noted in the same moment", async () => {
    for (const status of ["draft", "placed", "confirmed"] as const) {
      const order = adminOrder({ status });
      const { client, updates } = database({ ...order, updatedAt: at("16:01") });
      expect(await accept(client, order, 2_750, NOW)).toEqual({ error: MOVED_ON });
      expect(updates).toEqual([]);
    }
  });

  it("asks for what the courier needs first", async () => {
    const order = adminOrder({ status: "draft", placedAt: null, details: { name: "Ayesha", phone: "920000000001", address: null, city: null, note: null } });
    const { client, updates } = database(order);
    expect(await accept(client, order, 2_750, NOW)).toEqual({ error: "The address and city are still missing. Write that under Send to first, or the parcel can't go out." });
    expect(updates).toEqual([]);
  });

  it("happens once, however often it's pressed", async () => {
    const order = adminOrder();
    const { client, updates } = database(order);
    await accept(client, order, 2_750, NOW);
    expect((await accept(client, order, 2_750, NOW)).error).toContain("moved on");
    expect(updates).toHaveLength(1);
  });

  it("says so when nothing was saved", async () => {
    const order = adminOrder();
    expect(await accept(database(order, { down: ["orders"] }).client, order, 2_750, NOW)).toEqual({ error: "Could not save that. Try again." });
  });
});

describe("dispatch", () => {
  const order = adminOrder({ status: "confirmed", lines: [HOODIE, { ...HOODIE, size: "XL", variant: "XL" }, CAP] });
  const both = { ...order, lines: [HOODIE, CAP] };

  it("saves the tracking ID with the step, and takes the pieces off the count", async () => {
    const { client, updates, rpc } = database(both, { sizes: SIZES });
    expect(await dispatch(client, both, "TCS 123", NOW)).toEqual({});
    expect(updates).toEqual([{ status: "shipped", shipped_at: NOW.toISOString(), tracking_number: "TCS 123" }]);
    expect(rpc.mock.calls).toEqual([["adjust_variant_stock", { p_variant_id: "v1", p_delta: -1 }], ["adjust_variant_stock", { p_variant_id: "v3", p_delta: -2 }]]);
  });

  it("says so when a size has left the catalog since: there is no count to lower", async () => {
    const { client, rpc } = database(order, { sizes: SIZES });
    expect(await dispatch(client, order, "TCS 123", NOW)).toEqual({ remark: "The catalog no longer has the size of BDG Hoodie (XL), so no stock was lowered for it: please check it under Inventory." });
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it("takes a piece whose size was recorded only later off that size", async () => {
    const early = { ...order, lines: [{ ...HOODIE, variant: "ASKUS" }, { ...HOODIE, size: "M", variant: "ASKUS", quantity: 2 }, HOODIE] };
    const { client, rpc } = database(early, { sizes: SIZES });
    expect(await dispatch(client, early, "TCS 123", NOW)).toEqual({});
    // Both of its L, the one asked for before and the one after, are one count.
    expect(rpc.mock.calls).toEqual([["adjust_variant_stock", { p_variant_id: "v1", p_delta: -2 }], ["adjust_variant_stock", { p_variant_id: "v2", p_delta: -2 }]]);
  });

  it("takes the last piece off the size that was noted for it, not off the empty place beside it", async () => {
    const noted = [{ id: "v0", product_id: HOODIE.productId, size_label: "Ask us", normalized_size: "ASKUS", stock_qty: 0 }, { ...SIZES[0]!, stock_qty: 1 }];
    for (const line of [HOODIE, { ...HOODIE, variant: "ASKUS" }, { ...HOODIE, size: null, variant: "ASKUS" }]) {
      const { client, rpc } = database({ ...order, lines: [line] }, { sizes: noted });
      expect(await dispatch(client, { ...order, lines: [line] }, "TCS 123", NOW)).toEqual({});
      expect(rpc.mock.calls).toEqual([["adjust_variant_stock", { p_variant_id: "v1", p_delta: -1 }]]);
    }
  });

  it("leaves the count alone when the order wasn't there to send", async () => {
    for (const status of ["placed", "shipped", "cancelled"] as const) {
      const { client, rpc } = database({ ...order, status }, { sizes: SIZES });
      expect((await dispatch(client, order, "TCS 123", NOW)).error).toContain("moved on");
      expect(rpc).not.toHaveBeenCalled();
    }
  });

  it("names the pieces whose count it couldn't lower, as the parcel is out all the same", async () => {
    const rpc = vi.fn(async (_name: string, values: Row) => ({ error: values.p_variant_id === "v3" ? DOWN : null }));
    expect(await dispatch(database(both, { sizes: SIZES, rpc }).client, both, "TCS 123", NOW)).toEqual({ remark: "The stock of NY Cap couldn't be lowered: please change it under Inventory." });
    expect(await dispatch(database(both, { down: ["product_variants"] }).client, both, "TCS 123", NOW)).toEqual({ remark: "The stock of BDG Hoodie (L) and NY Cap couldn't be lowered: please change it under Inventory." });
  });

  it("gets along with a product that was deleted", async () => {
    const gone = { ...order, lines: [{ ...HOODIE, productId: "" }] };
    const { client, rpc } = database(gone, { sizes: SIZES });
    expect(await dispatch(client, gone, "TCS 123", NOW)).toEqual({});
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("after it was sent", () => {
  const order = adminOrder({ status: "shipped", tracking: "TCS 12" });

  it("corrects the tracking ID, and marks it as delivered", async () => {
    const { client, updates } = database(order);
    expect(await changeTracking(client, order.id, "TCS 123")).toEqual({});
    expect(await deliver(client, order.id, NOW)).toEqual({});
    expect(updates).toEqual([{ tracking_number: "TCS 123" }, { status: "delivered", delivered_at: NOW.toISOString() }]);
    expect((await changeTracking(client, order.id, "TCS 1234")).error).toContain("moved on");
  });
});

describe("cancel", () => {
  it("closes one that is still in the shop, with the reason", async () => {
    for (const status of ["draft", "placed", "confirmed", "packed"] as const) {
      const order = adminOrder({ status });
      const { client, updates, rpc } = database(order);
      expect(await cancel(client, order, "None left", NOW), status).toEqual({});
      expect(updates).toEqual([{ status: "cancelled", cancelled_at: NOW.toISOString(), cancel_reason: "None left" }]);
      // Its pieces were only set aside: the count was never lowered.
      expect(rpc).not.toHaveBeenCalled();
    }
  });

  it("puts the pieces of a parcel that came back into the count again", async () => {
    const order = adminOrder({ status: "shipped", lines: [{ ...HOODIE, variant: "ASKUS" }, CAP] });
    const { client, updates, rpc } = database(order, { sizes: SIZES });
    expect(await cancel(client, order, "Nobody was at home", NOW)).toEqual({});
    expect(updates).toEqual([{ status: "cancelled", cancelled_at: NOW.toISOString(), cancel_reason: "Nobody was at home" }]);
    // Also where the size was recorded only after it was ordered.
    expect(rpc.mock.calls).toEqual([["adjust_variant_stock", { p_variant_id: "v1", p_delta: 1 }], ["adjust_variant_stock", { p_variant_id: "v3", p_delta: 2 }]]);
    // Once, and with a word when it didn't work.
    expect((await cancel(client, order, "", NOW)).error).toContain("moved on");
    expect(rpc).toHaveBeenCalledTimes(2);
    const refused = vi.fn(async () => ({ error: DOWN }));
    expect(await cancel(database(order, { sizes: SIZES, rpc: refused }).client, order, "", NOW)).toEqual({ remark: "The stock of BDG Hoodie (L) and NY Cap couldn't be raised: please change it under Inventory." });
  });

  it("doesn't touch what was delivered or cancelled", async () => {
    for (const status of ["delivered", "cancelled"] as const) {
      const order = adminOrder({ status });
      expect((await cancel(database(order).client, order, "", NOW)).error).toContain("moved on");
    }
  });
});

describe("takeUpAgain", () => {
  const cancelled = adminOrder({ status: "cancelled", cancelledAt: at("17:00"), cancelReason: "By mistake" });

  it("puts a cancelled order back to where its payment is checked", async () => {
    const order = { ...cancelled, internalNote: "Ali ko de diya" };
    const { client, updates } = database(order);
    expect(await takeUpAgain(client, order, NOW)).toEqual({});
    // Neither how they pay nor when they ordered changes with it.
    expect(updates).toEqual([
      { status: "placed", cancelled_at: null, cancel_reason: null, confirmed_at: null, packed_at: null, shipped_at: null, tracking_number: null, internal_note: `Ali ko de diya\n${settledLine("Taken up again", NOW)}` },
    ]);
  });

  it("goes back to the chat with one that nobody had paid", async () => {
    const order = { ...cancelled, placedAt: null };
    const { client, row } = database(order);
    expect(await takeUpAgain(client, order, NOW)).toEqual({});
    expect(row).toMatchObject({ status: "draft", cancelled_at: null });
  });

  it("says so when they have another one open by now", async () => {
    const taken = { from: () => taken, update: () => taken, eq: () => taken, in: () => taken, select: async () => ({ data: null, error: { code: "23505", message: "duplicate key value" } }) };
    expect(await takeUpAgain(taken as unknown as SupabaseClient, cancelled, NOW)).toEqual({ error: "They have a newer order in the chat that is still open. Finish or cancel that one first." });
  });
});

describe("the details and the note", () => {
  it("saves a corrected address", async () => {
    const order = adminOrder();
    const { client, updates } = database(order);
    expect(await changeDetails(client, order.id, { name: "Ayesha", phone: "920000000002", address: "House 6", city: "Karachi", note: null })).toEqual({});
    expect(updates).toEqual([{ customer_name: "Ayesha", phone: "920000000002", address: "House 6", city: "Karachi", customer_note: null }]);
  });

  it("keeps what the bot has noted from the chat", async () => {
    const chat = [proofLine(null, "screenshot", "", NOW), wishLine("change", "L kar dein")].join("\n");
    const order = adminOrder({ internalNote: `${chat}\nold words` });
    const { client, updates } = database(order);
    expect(await saveTeamNote(client, order, "  Rang check karna  ")).toEqual({});
    expect(await saveTeamNote(client, order, "")).toEqual({});
    expect(updates).toEqual([{ internal_note: `${chat}\nRang check karna` }, { internal_note: chat }]);
    const empty = database(adminOrder());
    expect(await saveTeamNote(empty.client, adminOrder(), " ")).toEqual({});
    expect(empty.updates).toEqual([{ internal_note: null }]);
  });

  it("doesn't overwrite what the bot noted in the same moment", async () => {
    const { client, updates } = database(adminOrder({ updatedAt: at("16:01") }));
    expect((await saveTeamNote(client, adminOrder(), "ours")).error).toContain("Save the note once more");
    expect(updates).toEqual([]);
  });
});

describe("settle", () => {
  it("notes that what they asked for has its answer", async () => {
    const wants = wishLine("cancel", "cancel kar dein");
    for (const status of ["draft", "placed", "confirmed", "packed"] as const) {
      const order = adminOrder({ status, internalNote: `${wants}\nours` });
      const { client, row } = database(order);
      expect(await settle(client, order, NOW)).toEqual({});
      expect(row).toMatchObject({ status, internal_note: `${wants}\nours\n${settledLine("Answered what they asked for", NOW)}` });
      expect(theirWish({ internalNote: row.internal_note as string })).toBeUndefined();
    }
  });

  it("doesn't call something settled that they wrote in the same moment", async () => {
    const order = adminOrder({ internalNote: wishLine("change", "XL kar dein") });
    const { client, updates } = database({ ...order, updatedAt: at("17:59") });
    expect(await settle(client, order, NOW)).toEqual({ error: MOVED_ON });
    expect(updates).toEqual([]);
  });
});

describe("changeSize", () => {
  const XL = { size: "XL", variant: "XL" };
  const unknown = (size: string, quantity = 1): SavedLine => ({ ...HOODIE, size, variant: "ASKUS", quantity });
  const changing = async (lines: SavedLine[], piece: number, to: typeof XL, more: Partial<Parameters<typeof adminOrder>[0]> & { down?: string[] } = {}) => {
    const { down, ...rest } = more;
    const order = adminOrder({ lines, ...rest });
    const { client, row, items } = database(order, { down });
    return { outcome: await changeSize(client, order, piece, to, NOW), items: items.map(({ product_id, normalized_size, size_label }) => [product_id === HOODIE.productId ? "hoodie" : "cap", normalized_size, size_label]), note: row.internal_note };
  };

  it("changes the piece, and writes it in the history", async () => {
    const wants = wishLine("change", "XL kar dein");
    for (const status of ["placed", "confirmed", "packed"] as const) {
      const { outcome, items, note } = await changing([HOODIE, CAP], 0, XL, { status, internalNote: wants });
      expect(outcome).toEqual({});
      expect(items).toEqual([["hoodie", "XL", "XL"], ["cap", "FREE", null]]);
      expect(note).toBe(`${wants}\n${settledLine("BDG Hoodie: size XL instead of L", NOW)}`);
      expect(theirWish({ internalNote: note as string })).toBeUndefined();
    }
  });

  it("changes a size that isn't recorded, also to one that is", async () => {
    expect((await changing([unknown("M")], 0, { size: "L", variant: "ASKUS" })).items).toEqual([["hoodie", "ASKUS", "L"]]);
    expect((await changing([unknown("M")], 0, XL)).items).toEqual([["hoodie", "XL", "XL"]]);
    expect((await changing([HOODIE], 0, { size: "M", variant: "ASKUS" })).items).toEqual([["hoodie", "ASKUS", "M"]]);
    // Several of them share a row: only this one gets another size.
    expect((await changing([unknown("M", 2), unknown("L")], 1, { size: "XL", variant: "ASKUS" })).items).toEqual([["hoodie", "ASKUS", "M, M, XL"]]);
  });

  it("leaves pieces alone that share a row with others", async () => {
    // One of them would have to leave it, or join another one.
    for (const [lines, piece, to] of [
      [[unknown("M"), unknown("L")], 0, XL],
      [[HOODIE, { ...HOODIE, ...XL }], 0, XL],
    ] as [SavedLine[], number, typeof XL][]) {
      const { outcome, items, note } = await changing(lines, piece, to);
      expect(outcome.error).toContain("more than one size");
      expect(items).toEqual(toRows(lines).map(({ variant, label }) => ["hoodie", variant, label]));
      expect(note).toBeNull();
    }
    // Two sizes of it, and neither is in the way.
    expect((await changing([HOODIE, { ...HOODIE, ...XL }], 0, { size: "M", variant: "M" })).items).toEqual([["hoodie", "M", "M"], ["hoodie", "XL", "XL"]]);
  });

  it("is too late once the parcel is out, and too early while they order", async () => {
    for (const status of ["draft", "shipped", "delivered", "cancelled"] as const) {
      const { outcome, items } = await changing([HOODIE], 0, XL, { status });
      expect(outcome).toEqual({ error: MOVED_ON });
      expect(items).toEqual([["hoodie", "L", "L"]]);
    }
    expect((await changing([HOODIE], 1, XL)).outcome).toEqual({ error: MOVED_ON });
  });

  it("says when only a part of it could be saved", async () => {
    const nothing = await changing([HOODIE], 0, XL, { down: ["order_items"] });
    expect(nothing).toEqual({ outcome: { error: "Could not save that. Try again." }, items: [["hoodie", "L", "L"]], note: null });
    const noHistory = await changing([HOODIE], 0, XL, { down: ["orders"] });
    expect(noHistory).toEqual({ outcome: { remark: "Only the order's history doesn't show it." }, items: [["hoodie", "XL", "XL"]], note: null });
  });
});

describe("trackingFrom", () => {
  it("takes the courier and the ID on one line", () => {
    expect(trackingFrom("  TCS \n 1234567890 ")).toBe("TCS 1234567890");
    expect(trackingFrom(" \n ")).toBeNull();
    expect(trackingFrom("x".repeat(200))).toHaveLength(100);
  });
});
