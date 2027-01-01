import { afterEach, describe, expect, it, vi } from "vitest";
import { item } from "../agent/test-chat";
import { aheadOf, forOrder, holdsOf, loadHolds, setAsideOf, sizeIn, withoutHeld, type HoldingOrder } from "./holds";
import { settledLine } from "./notes";
import type { OrderStatus } from "./order";

const NOW = new Date("2026-09-28T16:00:00Z");
const hoodie = item("11111111-1111-4111-8111-111111111111", "BDG Hoodie", "hoodie", ["M", "L"]);
const cap = item("66666666-6666-4666-8666-666666666666", "NY Cap", "cap", ["Free size"]);
const ago = (hours: number) => new Date(NOW.getTime() - hours * 60 * 60_000).toISOString();

const holding = (number: number, status: OrderStatus, hours: number, more: Partial<HoldingOrder> = {}): HoldingOrder => ({
  id: `o${number}`, number, status, internalNote: null, placedAt: status === "draft" ? null : ago(hours), updatedAt: ago(hours), lines: [{ productId: hoodie.id, size: "L", variant: "L", quantity: 1 }], ...more,
});
// What is left of each size of the hoodie, of which the till counts `counted`.
const left = (orders: HoldingOrder[], counted = 3) => {
  const variants = withoutHeld(hoodie.id, hoodie.variants.map((variant) => ({ ...variant, stockQty: counted })), holdsOf(orders, NOW));
  return Object.fromEntries(variants.map(({ size, stockQty }) => [size, stockQty]));
};
const PROOF = "Payment proof, 2026-09-28 20:00: Rs 2,750";

describe("pieces set aside for orders", () => {
  it("are taken off what can be sold from the payment until the parcel leaves", () => {
    for (const status of ["placed", "confirmed", "packed"] as const) expect(left([holding(1, status, 1)]), status).toEqual({ M: 3, L: 2 });
    for (const status of ["draft", "shipped", "delivered", "cancelled"] as const) expect(left([holding(1, status, 1)]), status).toEqual({ M: 3, L: 3 });
  });

  it("count as soon as the proof is there, though the address isn't yet", () => {
    expect(left([holding(1, "draft", 1, { internalNote: PROOF })])).toEqual({ M: 3, L: 2 });
    expect(left([holding(1, "draft", 1, { internalNote: "Wants to change: L kar dein" })])).toEqual({ M: 3, L: 3 });
  });

  it("never go below nothing, and let go of an order nobody has touched for two weeks", () => {
    expect(left([holding(1, "placed", 2), holding(2, "placed", 1)], 1)).toEqual({ M: 1, L: 0 });
    expect(left([holding(1, "placed", 13 * 24)], 1)).toEqual({ M: 1, L: 0 });
    expect(left([holding(1, "placed", 15 * 24)], 1)).toEqual({ M: 1, L: 1 });
  });

  it("are those of the size, also where the till writes it another way, and of all pieces of an order", () => {
    const both = holding(1, "placed", 1, { lines: [{ productId: hoodie.id, size: "l", variant: "l", quantity: 2 }, { productId: cap.id, size: null, variant: "FREE SIZE", quantity: 1 }, { productId: "", size: "M", variant: "M", quantity: 1 }] });
    expect(left([both])).toEqual({ M: 3, L: 1 });
    expect(withoutHeld(cap.id, cap.variants, holdsOf([both], NOW))[0]!.stockQty).toBe(2);
    expect([...setAsideOf(hoodie.id, hoodie.variants, holdsOf([both], NOW))]).toEqual([["M", 0], ["L", 2]]);
  });
});

describe("a piece that was ordered before the shop had recorded its sizes", () => {
  const unknown = (size: string | null, quantity = 1) => ({ productId: hoodie.id, size, variant: "ASKUS", quantity });

  it("is taken from the size they asked for once that is there", () => {
    const order = holding(1, "placed", 1, { lines: [unknown("M", 2), unknown("L")] });
    expect(left([order])).toEqual({ M: 1, L: 2 });
    const before = withoutHeld(hoodie.id, [{ size: "Ask us", normalizedSize: "ASKUS", stockQty: 5 }], holdsOf([order], NOW));
    expect(before).toEqual([{ size: "Ask us", normalizedSize: "ASKUS", stockQty: 2, setAside: { counted: 5, orders: [{ id: "o1", number: 1, quantity: 3 }] } }]);
    // It is still theirs, and nobody else's.
    const product = { ...hoodie, variants: withoutHeld(hoodie.id, [{ size: "L", normalizedSize: "L", stockQty: 1 }], holdsOf([holding(1, "placed", 1, { lines: [unknown("L")] })], NOW)) };
    expect([product, forOrder(product, "o1"), forOrder(product, "o2")].map(({ variants }) => variants[0]!.stockQty)).toEqual([0, 1, 0]);
  });

  it("finds its size however the two are written, and no other", () => {
    const sizes = [{ size: "Medium", normalizedSize: "M" }, { size: "Extra Large", normalizedSize: "XL" }];
    expect(sizeIn(sizes, { size: "XL", variant: "ASKUS" })?.normalizedSize).toBe("XL");
    expect(sizeIn(sizes, { size: "S", variant: "ASKUS" })).toBeUndefined();
    // One that was recorded then and is gone now isn't any of the others.
    expect(sizeIn(sizes, { size: "L", variant: "L" })).toBeUndefined();
    // It came without a size to pick.
    expect(sizeIn([{ size: "Free size", normalizedSize: "FREE" }], { size: null, variant: "ASKUS" })?.normalizedSize).toBe("FREE");
    expect(sizeIn(sizes, { size: null, variant: "ASKUS" })).toBeUndefined();
  });
});

describe("a last piece whose size was noted", () => {
  const ASK_US = { size: "Ask us", normalizedSize: "ASKUS" };
  const L = { size: "L", normalizedSize: "L" };
  const noted = (left = 1) => [{ ...ASK_US, stockQty: 0 }, { ...L, stockQty: left }];
  const ordered = (size: string | null, variant: string) => holdsOf([holding(1, "placed", 1, { lines: [{ productId: hoodie.id, size, variant, quantity: 1 }] })], NOW);
  const none = holdsOf([], NOW);

  it("is the only size there is, in stock or sold", () => {
    expect(withoutHeld(hoodie.id, noted(), none)).toEqual([{ ...L, stockQty: 1, last: true }]);
    expect(withoutHeld(hoodie.id, noted(0), none)).toEqual([{ ...L, stockQty: 0, last: true }]);
    // Nothing of the sort: one size, sizes that are all known, and more pieces of unknown size.
    for (const sizes of [[{ ...L, stockQty: 1 }], [{ ...ASK_US, stockQty: 0 }], [{ ...L, stockQty: 1 }, { size: "M", normalizedSize: "M", stockQty: 0 }], [{ ...ASK_US, stockQty: 2 }, { ...L, stockQty: 1 }]]) {
      expect(withoutHeld(hoodie.id, sizes, none)).toEqual(sizes);
    }
  });

  it("is set aside for who ordered it, also before its size was known", () => {
    for (const holds of [ordered("L", "L"), ordered("L", "ASKUS"), ordered(null, "ASKUS")]) {
      const variants = withoutHeld(hoodie.id, noted(), holds);
      expect(variants).toEqual([{ ...L, stockQty: 0, last: true, setAside: { counted: 1, orders: [{ id: "o1", number: 1, quantity: 1 }] } }]);
      expect(forOrder({ ...hoodie, variants }, "o1").variants).toEqual([{ ...L, stockQty: 1, last: true }]);
    }
    // They asked for another size than it turned out to have.
    expect(withoutHeld(hoodie.id, noted(), ordered("M", "ASKUS"))[0]!.stockQty).toBe(1);
  });

  it("stays theirs among new pieces of unknown size", () => {
    expect(withoutHeld(hoodie.id, [{ ...ASK_US, stockQty: 4 }], ordered("L", "L"))).toMatchObject([{ size: "Ask us", stockQty: 3, setAside: { counted: 4 } }]);
  });
});

describe("the last piece, as an order sees it", () => {
  const product = (orders: HoldingOrder[], counted: number) => ({ ...hoodie, variants: withoutHeld(hoodie.id, hoodie.variants.map((variant) => ({ ...variant, stockQty: counted })), holdsOf(orders, NOW)) });
  const seenBy = (id: string, orders: HoldingOrder[], counted: number) => forOrder(product(orders, counted), id).variants.find(({ size }) => size === "L")!.stockQty;

  it("is theirs who paid first", () => {
    const orders = [holding(2, "placed", 1), holding(1, "confirmed", 5)];
    expect(seenBy("o1", orders, 1)).toBe(1);
    expect(seenBy("o2", orders, 1)).toBe(0);
    expect(seenBy("o3", orders, 1)).toBe(0);
    const [L, M] = ["L", "M"].map((size) => ({ size, variant: size })) as [{ size: string; variant: string }, { size: string; variant: string }];
    expect(aheadOf(product(orders, 1), L, "o2")).toEqual([1]);
    expect(aheadOf(product(orders, 1), L, "o1")).toEqual([]);
    // Somebody who hasn't paid comes after both.
    expect(aheadOf(product(orders, 1), L, "o3")).toEqual([1, 2]);
    expect(aheadOf(product(orders, 1), M, "o3")).toEqual([]);
  });

  it("goes by when the payment came, not by when the address did or the team did something", () => {
    // Paid five hours ago, and sent the address only now. The other one ordered with everything two hours ago.
    const early = holding(1, "placed", 0, { internalNote: "Payment proof, 2026-09-28 16:00: Rs 2,750" });
    expect(seenBy("o1", [early, holding(2, "placed", 2)], 1)).toBe(1);
    expect(seenBy("o1", [{ ...early, status: "draft", placedAt: null }, holding(2, "placed", 2)], 1)).toBe(1);
    expect(seenBy("o2", [early, holding(2, "placed", 2)], 1)).toBe(0);
    // Cancelled and taken up again: somebody has paid for it in between.
    const again = { ...early, internalNote: `${early.internalNote}\n${settledLine("Taken up again", new Date(NOW.getTime() - 60 * 60_000))}` };
    expect([seenBy("o1", [again, holding(2, "placed", 2)], 1), seenBy("o2", [again, holding(2, "placed", 2)], 1)]).toEqual([0, 1]);
  });

  it("comes with what anybody can still buy", () => {
    const two = holding(1, "placed", 1, { lines: [{ productId: hoodie.id, size: "L", variant: "L", quantity: 2 }] });
    expect(seenBy("o1", [two], 5)).toBe(5);
    expect(seenBy("o1", [two], 1)).toBe(1);
    expect(seenBy("other", [two], 5)).toBe(3);
  });

  it("changes nothing where nothing is set aside", () => {
    const plain = product([], 1);
    expect(forOrder(plain, "o1")).toBe(plain);
    expect(plain.variants.every((variant) => variant.setAside === undefined)).toBe(true);
  });
});

describe("loadHolds", () => {
  afterEach(() => vi.restoreAllMocks());
  const client = (answer: object, asked: unknown[][] = []) => {
    const query: Record<string, (...args: unknown[]) => unknown> = { then: ((done: (value: object) => void) => done(answer)) as never };
    for (const step of ["from", "select", "or", "gte", "order", "limit", "returns"]) query[step] = (...args) => (asked.push([step, ...args]), query);
    return query as unknown as Parameters<typeof loadHolds>[0];
  };

  it("reads the orders that hold something", async () => {
    const asked: unknown[][] = [];
    const row = { id: "o1", order_number: 1, status: "placed", internal_note: null, placed_at: ago(1), updated_at: ago(1), order_items: [{ product_id: hoodie.id, size_label: "L", normalized_size: "L", quantity: 1 }, { product_id: hoodie.id, size_label: "M, M, L", normalized_size: "ASKUS", quantity: 3 }, { product_id: null, size_label: "L", normalized_size: "L", quantity: 1 }] };
    const holds = await loadHolds(client({ data: [row], error: null }, asked), NOW);
    expect(withoutHeld(hoodie.id, hoodie.variants, holds).map(({ stockQty }) => stockQty)).toEqual([1, 1]);
    expect(asked).toContainEqual(["gte", "updated_at", ago(14 * 24)]);
  });

  it("leaves the shop open when they can't be read", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const holds = await loadHolds(client({ data: null, error: { message: "timeout" } }), NOW);
    expect(withoutHeld(hoodie.id, hoodie.variants, holds)).toEqual(hoodie.variants);
    expect(log).toHaveBeenCalledOnce();
  });
});
