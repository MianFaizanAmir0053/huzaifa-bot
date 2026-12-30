import { describe, expect, it } from "vitest";
import { GUIDE, hoodie, item, jeans, plainHoodie } from "../agent/test-chat";
import type { CatalogItem } from "../catalog/search";
import { adminOrderFrom, goesOut, otherSizes, parcelLabel, pieceHint, piecesOf, totalOf, whatsappLink, type AdminOrderRow } from "./admin-order";
import { holdsOf, withoutHeld, type HoldingOrder } from "./holds";
import { receivedLine } from "./notes";
import { adminOrder, at, CAP, HOODIE } from "./test-order";

const row = (more: Partial<AdminOrderRow> = {}): AdminOrderRow => ({
  id: "o1", order_number: 1001, status: "draft", customer_name: null, phone: null, address: null, city: null, customer_note: null, delivery_fee_pkr: null, summary_fingerprint: null, internal_note: null, payment_method: null,
  placed_at: null, confirmed_at: null, packed_at: null, shipped_at: null, delivered_at: null, tracking_number: null, updated_at: at("16:00"), order_items: [], conversation_id: "c1", created_at: at("15:50"), cancelled_at: null, cancel_reason: null,
  contacts: { whatsapp_chat_id: "920000000001@c.us", display_name: "Ayesha 🌸", customer_name: null, phone_number: null, preferred_language: null },
  ...more,
});

describe("adminOrderFrom", () => {
  it("names the customer by the order, then by what they told before, then by WhatsApp", () => {
    const contact = row().contacts!;
    expect(adminOrderFrom(row()).customer).toBe("Ayesha 🌸");
    expect(adminOrderFrom(row({ contacts: { ...contact, customer_name: "Ayesha" } })).customer).toBe("Ayesha");
    expect(adminOrderFrom(row({ customer_name: "Ayesha Khan" })).customer).toBe("Ayesha Khan");
    expect(adminOrderFrom(row({ contacts: null })).customer).toBe("Customer");
  });

  it("finds the number to write to", () => {
    const contact = row().contacts!;
    expect(adminOrderFrom(row()).whatsapp).toBe("920000000001");
    // A chat with a hidden number: the one the gateway has found out, or else the one for the courier.
    const hidden = { ...contact, whatsapp_chat_id: "123456789@lid" };
    expect(adminOrderFrom(row({ contacts: { ...hidden, phone_number: "920000000002" }, phone: "920000000003" })).whatsapp).toBe("920000000002");
    expect(adminOrderFrom(row({ contacts: hidden, phone: "920000000003" })).whatsapp).toBe("920000000003");
    expect(adminOrderFrom(row({ contacts: hidden })).whatsapp).toBeNull();
  });

  it("writes to them in their language", () => {
    const contact = row().contacts!;
    expect(["en", "ur", "roman_ur", "", null].map((preferred_language) => adminOrderFrom(row({ contacts: { ...contact, preferred_language } })).language)).toEqual(["en", "ur", "roman_ur", "roman_ur", "roman_ur"]);
  });
});

describe("an order in a few words", () => {
  it("names its pieces and its total", () => {
    const order = adminOrder({ lines: [HOODIE, CAP] });
    expect(piecesOf(order)).toBe("BDG Hoodie (L), 2 × NY Cap");
    expect(totalOf(order)).toBe("Rs 4,350");
    expect(totalOf({ ...order, deliveryFeePkr: null })).toBe("Rs 4,100 plus delivery");
  });

  it("is ready for the courier's form", () => {
    expect(parcelLabel(adminOrder({ status: "confirmed" }))).toBe("Ayesha Khan\n+920000000001\nHouse 5, Street 2, Gulberg, Lahore\nOrder #1001: BDG Hoodie (L)\nPaid");
    const last = (more: Parameters<typeof adminOrder>[0]) => parcelLabel(adminOrder({ cod: true, ...more })).split("\n").at(-1);
    expect(last({})).toBe("Cash on delivery: Rs 2,750");
    const partly = receivedLine(500, new Date(at("16:00")));
    expect(last({ internalNote: partly })).toBe("Cash on delivery: Rs 2,250");
    expect(last({ internalNote: partly, deliveryFeePkr: null })).toBe("Cash on delivery: Rs 2,000 plus delivery");
  });

  it("never calls an order paid that the team hasn't taken", () => {
    for (const status of ["draft", "placed", "cancelled"] as const) {
      expect(goesOut({ status }), status).toBe(false);
      expect(parcelLabel(adminOrder({ status })).split("\n").at(-1), status).toBe("Not paid yet");
    }
    for (const status of ["confirmed", "packed", "shipped", "delivered"] as const) expect(goesOut({ status }), status).toBe(true);
  });
});

describe("whatsappLink", () => {
  it("holds the whole message", () => {
    const link = whatsappLink({ whatsapp: "920000000001" }, "Order #1001 & tracking: TCS 12?\nShukriya")!;
    expect(link.startsWith("https://wa.me/920000000001?text=")).toBe(true);
    expect(new URL(link).searchParams.get("text")).toBe("Order #1001 & tracking: TCS 12?\nShukriya");
    expect(whatsappLink({ whatsapp: null }, "hi")).toBeNull();
  });
});

describe("pieceHint", () => {
  const NOW = new Date(at("18:00"));
  const holding = (number: number, more: Partial<HoldingOrder> = {}): HoldingOrder => ({ id: `o${number}`, number, status: "placed", internalNote: null, placedAt: at(`1${number}:00`), updatedAt: at("17:00"), lines: [{ productId: HOODIE.productId, size: "L", variant: "L", quantity: 1 }], ...more });
  const counted = (stockQty: number, size = "L") => [{ size, normalizedSize: size, stockQty }];
  const mine = { id: "o2", status: "placed", internalNote: null } as const;
  const hint = (line: typeof HOODIE, stock: ReturnType<typeof counted>, ...orders: HoldingOrder[]) => pieceHint(line, mine, { variants: withoutHeld(line.productId, stock, holdsOf(orders, NOW)) });

  it("says nothing about a piece that is there for them", () => {
    expect(hint(HOODIE, counted(1), holding(2))).toBeNull();
    expect(hint(HOODIE, counted(2), holding(1), holding(2))).toBeNull();
    // Not paid yet, so nothing is set aside for them.
    expect(hint(HOODIE, counted(1))).toBeNull();
  });

  it("names the order that came first for the last one", () => {
    expect(hint(HOODIE, counted(1), holding(1), holding(2))).toBe("Order #1 came first for it.");
    // Those who came later don't matter.
    expect(hint(HOODIE, counted(1), holding(2), holding(3))).toBeNull();
    // With more pieces it takes more orders to use them up.
    expect(hint(HOODIE, counted(2), holding(1, { placedAt: at("9:00") }), holding(1, { id: "o0", number: 7 }), holding(2))).toBe("Orders #1 and #7 came first for it.");
    // They haven't paid yet, and somebody else has.
    expect(pieceHint(HOODIE, { ...mine, status: "draft" }, { variants: withoutHeld(HOODIE.productId, counted(1), holdsOf([holding(3)], NOW)) })).toBe("Order #3 came first for it.");
  });

  it("doesn't put others first when this order has waited so long that nothing is kept for it any more", () => {
    expect(hint(HOODIE, counted(1), holding(2, { placedAt: "2026-09-01T10:00:00Z", updatedAt: "2026-09-01T10:00:00Z" }), holding(3))).toBe("None left by our records.");
  });

  it("says when there are none, or not enough", () => {
    expect(hint(HOODIE, counted(0), holding(2))).toBe("None left by our records.");
    expect(hint({ ...HOODIE, quantity: 3 }, counted(2), holding(2, { lines: [{ productId: HOODIE.productId, size: "L", variant: "L", quantity: 3 }] }))).toBe("Only 2 left by our records.");
  });

  it("asks to look on the shelf for a size nobody has recorded", () => {
    const line = { ...HOODIE, variant: "ASKUS" };
    expect(hint(line, [{ size: "Ask us", normalizedSize: "ASKUS", stockQty: 2 }])).toBe("Its size isn't recorded: please check the shelf.");
    // By now it is, and they have it or they don't.
    const held = holding(2, { lines: [{ productId: line.productId, size: "L", variant: "ASKUS", quantity: 1 }] });
    expect([hint(line, counted(1), held), hint(line, counted(0), held)]).toEqual([null, "None left by our records."]);
    expect(hint(line, counted(1), holding(1), held)).toBe("Order #1 came first for it.");
  });

  it("knows a piece that has left the catalog", () => {
    expect(pieceHint(CAP, mine, undefined)).toBe("No longer in the catalog.");
    expect(hint(HOODIE, counted(4, "M"))).toBe("This size is no longer in the catalog.");
    expect(hint({ ...HOODIE, variant: "ASKUS" }, counted(4, "M"))).toBe("This size is no longer in the catalog.");
  });
});

describe("otherSizes", () => {
  const NOW = new Date(at("18:00"));
  const lineOf = (product: CatalogItem, size: string | null, variant: string, quantity = 1) => ({ ...HOODIE, productId: product.id, name: product.name, size, variant, quantity });
  // `o2` is the order that this is about.
  const others = (product: CatalogItem, line: ReturnType<typeof lineOf>, ...held: [order: string, size: string, variant: string, quantity: number][]) => {
    const orders = [["o2", line.size, line.variant, line.quantity] as const, ...held].map(([id, size, variant, quantity], index): HoldingOrder => ({ id, number: index + 1, status: "placed", internalNote: null, placedAt: at(`1${index}:00`), updatedAt: at("17:00"), lines: [{ productId: product.id, size, variant, quantity }] }));
    return otherSizes(line, "o2", { ...product, variants: withoutHeld(product.id, product.variants, holdsOf(orders, NOW)) }, GUIDE).map(({ size, variant, check }) => `${size} ${variant}${check ? " check" : ""}`);
  };

  it("offers the sizes that are there, as many as they ordered", () => {
    expect(others(hoodie, lineOf(hoodie, "L", "L"))).toEqual(["S S", "M M", "XL XL"]);
    expect(others(jeans, lineOf(jeans, "32", "32", 3))).toEqual(["30 30", "34 34"]);
    // There are three of each.
    expect(others(hoodie, lineOf(hoodie, "L", "L", 4))).toEqual([]);
    // Others have ordered all of M, and two of S.
    expect(others(hoodie, lineOf(hoodie, "L", "L", 2), ["o3", "M", "M", 3], ["o4", "S", "S", 2])).toEqual(["XL XL"]);
  });

  it("offers every usual size of a piece whose sizes nobody has recorded, to look for on the shelf", () => {
    const last = { ...plainHoodie, variants: [{ ...plainHoodie.variants[0]!, stockQty: 1 }] };
    const variant = last.variants[0]!.normalizedSize;
    const all = ["XS", "S", "L", "XL", "XXL", "XXXL"].map((size) => `${size} ${variant} check`);
    // The last one is set aside for this very order.
    expect(others(last, lineOf(last, "M", variant))).toEqual(all);
    // They wrote it in another way.
    expect(others(last, lineOf(last, "medium", variant))).toEqual(all);
  });

  it("has none for a piece that comes in one size, or that is gone", () => {
    const cap = item(CAP.productId, "NY Cap", "cap", ["Free size"]);
    expect(others(cap, lineOf(cap, null, cap.variants[0]!.normalizedSize))).toEqual([]);
    expect(others({ ...hoodie, variants: [] }, lineOf(hoodie, "L", "L"))).toEqual([]);
  });
});
