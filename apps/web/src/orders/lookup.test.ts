import { describe, expect, it } from "vitest";
import { asksAboutOrder, orderClues, ordersOnFile, pickOrder, renderOrderStatus, toFoundOrders, type FoundOrder, type OrderLookupRow } from "./lookup";

const NOW = new Date("2026-12-05T12:00:00Z");

const row = (partial: Partial<OrderLookupRow> & Pick<OrderLookupRow, "order_number">): OrderLookupRow => ({
  status: "placed",
  conversation_id: null,
  phone: null,
  placed_at: "2026-12-01T10:00:00Z",
  created_at: "2026-12-01T09:50:00Z",
  items_total_pkr: 4850,
  delivery_fee_pkr: 0,
  cancel_reason: null,
  channel: "web",
  payment_method: "cod",
  access_token: "5d6adda3-5f39-441a-8c19-9d99ca9465f2",
  tracking_number: null,
  order_items: [{ product_name: "Woven Wool Shawl", size_label: "Free", quantity: 1, line_number: 1 }],
  ...partial,
});

const shawl: FoundOrder = {
  number: 1639,
  status: "shipped",
  channel: "web",
  placedAt: "2026-12-05T08:00:00Z",
  items: [{ name: "Woven Wool Shawl", size: "Free", quantity: 1 }],
  itemsTotalPkr: 4850,
  deliveryFeePkr: 0,
  payment: "cod",
  trackingNumber: "TCS 7712345678",
  cancelReason: null,
  accessToken: "5d6adda3-5f39-441a-8c19-9d99ca9465f2",
  match: "phone",
};

describe("orderClues", () => {
  it("finds order numbers and phone numbers, in any way they're written", () => {
    expect(orderClues(["mera order #1639 hai, number 0300-1234567"])).toEqual({ numbers: [1639], named: [1639], phones: ["923001234567"] });
    expect(orderClues(["آرڈر نمبر ۱۶۳۹"]).named).toEqual([1639]);
    expect(orderClues(["order no. 1641 please", "+92 321 7654321"])).toEqual({ numbers: [1641], named: [1641], phones: ["923217654321"] });
  });

  it("keeps an order number written right before the phone", () => {
    expect(orderClues(["1639 03001234567"])).toEqual({ numbers: [1639], named: [], phones: ["923001234567"] });
  });

  it("reads numbers next to punctuation", () => {
    expect(orderClues(["Website se order kiya tha, number 1639, phone 0300-1234567"])).toEqual({ numbers: [1639], named: [], phones: ["923001234567"] });
    expect(orderClues(["order no.1639."])).toEqual({ numbers: [1639], named: [1639], phones: [] });
  });

  it("leaves out long codes and parts of amounts", () => {
    expect(orderClues(["tracking 7712345678, paid 4,850"])).toEqual({ numbers: [], named: [], phones: [] });
  });
});

describe("toFoundOrders", () => {
  const query = { conversationId: "c-1", whatsappPhone: "923001234567", numbers: [1650, 1500], phones: ["923217654321"] };

  it("labels how each order matched, named ones first, then newest first, and drops drafts and strangers", () => {
    const found = toFoundOrders(
      [
        row({ order_number: 1601, conversation_id: "c-1", channel: "whatsapp", phone: "923339999999", placed_at: "2026-11-20T10:00:00Z" }),
        row({ order_number: 1639, phone: "923001234567", placed_at: "2026-12-05T08:00:00Z", tracking_number: " TCS 7712345678 " }),
        row({ order_number: 1650, phone: "923217654321", placed_at: "2026-12-03T08:00:00Z" }),
        row({ order_number: 1660, phone: "923217654321", status: "draft" }),
        row({ order_number: 1500, phone: "923449999999" }),
      ],
      query,
      NOW,
    );
    expect(found.map((order) => [order.number, order.match])).toEqual([
      [1650, "given"],
      [1639, "phone"],
      [1601, "chat"],
    ]);
    expect(found[1]).toMatchObject({ channel: "web", trackingNumber: "TCS 7712345678", payment: "cod", items: [{ name: "Woven Wool Shawl", size: "Free", quantity: 1 }] });
  });

  it("keeps an order they named even when they have many newer ones", () => {
    const recent = Array.from({ length: 8 }, (_, index) => row({ order_number: 1700 + index, phone: "923001234567", placed_at: `2026-11-${10 + index}T10:00:00Z` }));
    const named = row({ order_number: 1500, phone: "923217654321", placed_at: "2026-08-01T10:00:00Z" });
    const found = toFoundOrders([...recent, named], query, NOW);
    expect(found).toHaveLength(5);
    expect(found.map((order) => order.number)).toEqual([1500, 1707, 1706, 1705, 1704]);
  });

  it("lists an order found by both lookups once", () => {
    const both = row({ order_number: 1650, phone: "923217654321", placed_at: "2026-12-03T08:00:00Z" });
    expect(toFoundOrders([both, { ...both }], query, NOW).map((order) => [order.number, order.match])).toEqual([[1650, "given"]]);
  });

  it("brings up old orders only when the customer names them", () => {
    const old = "2026-08-01T10:00:00Z";
    const found = toFoundOrders(
      [row({ order_number: 1200, phone: "923001234567", placed_at: old }), row({ order_number: 1500, phone: "923217654321", placed_at: old })],
      query,
      NOW,
    );
    expect(found.map((order) => order.number)).toEqual([1500]);
  });

  it("works before the storefront and packing migrations", () => {
    const [order] = toFoundOrders([row({ order_number: 1601, conversation_id: "c-1", channel: undefined, payment_method: undefined, access_token: undefined, tracking_number: undefined })], query, NOW);
    expect(order).toMatchObject({ channel: "whatsapp", payment: null, accessToken: null, trackingNumber: null });
  });
});

describe("ordersOnFile", () => {
  it("lists the orders the model may talk about", () => {
    expect(ordersOnFile([shawl], [], NOW)).toBe("- #1639 · website order · placed 5 Dec · shipped (tracking number on file) · Woven Wool Shawl (Free) ×1");
  });

  it("says when a number they gave matches nothing, without saying whether it exists", () => {
    const text = ordersOnFile([], [1638], NOW);
    expect(text).toContain("None for this chat or their WhatsApp number.");
    expect(text).toContain("They mentioned order #1638");
    expect(text).toContain("Ask for the phone number used when ordering");
  });
});

describe("renderOrderStatus", () => {
  it("writes the status, tracking, items, total and link", () => {
    expect(renderOrderStatus(shawl, "en", "https://shop.example.com/", NOW)).toBe(
      [
        "📦 Order #1639 · 5 Dec",
        "Status: On its way with the courier 🚚",
        "Courier tracking: TCS 7712345678",
        "• Woven Wool Shawl (Free) × 1",
        "Total: Rs 4,850, cash on delivery",
        "Full details: https://shop.example.com/order/5d6adda3-5f39-441a-8c19-9d99ca9465f2",
      ].join("\n"),
    );
  });

  it("speaks Roman Urdu and Urdu", () => {
    expect(renderOrderStatus(shawl, "roman_ur", undefined, NOW)).toContain("Status: Courier ke paas hai, raaste mein 🚚");
    const urdu = renderOrderStatus({ ...shawl, status: "delivered" }, "ur", undefined, NOW);
    expect(urdu).toContain("📦 آرڈر #1639");
    expect(urdu).toContain("اسٹیٹس: پہنچ گیا ✅");
    expect(urdu).toContain("کل رقم: Rs 4,850، کیش آن ڈیلیوری");
  });

  it("leaves out what isn't known and says why an order was cancelled", () => {
    const text = renderOrderStatus(
      { ...shawl, status: "cancelled", cancelReason: "Out of stock", deliveryFeePkr: null, payment: null, accessToken: null, items: Array.from({ length: 6 }, (_, index) => ({ name: `Item ${index + 1}`, size: "M", quantity: 1 })) },
      "en",
      "https://shop.example.com",
      NOW,
    );
    expect(text).toContain("Status: Cancelled\nReason: Out of stock");
    expect(text).not.toContain("tracking");
    expect(text).toContain("• Item 4 (M) × 1\n+2 more");
    expect(text).toContain("Items: Rs 4,850");
    expect(text).not.toContain("Full details");
  });
});

describe("asksAboutOrder", () => {
  it("knows a question about an order's status", () => {
    for (const text of ["mera order kahan hai?", "Order status?", "where is my order", "track my parcel", "میرا آرڈر کہاں ہے", "order kab aayega", "parcel abhi tak nahi aaya", "maine order kiya tha, kab tak aayega?"]) {
      expect(asksAboutOrder(text), text).toBe(true);
    }
  });

  it("isn't fooled by wanting to order", () => {
    for (const text of ["order karna hai", "L size order kar do", "delivery charges kitne hain?", "hi", "L size order karna hai, delivery kab tak hogi?", "I want to order this, when will it be delivered?"]) {
      expect(asksAboutOrder(text), text).toBe(false);
    }
  });
});

describe("pickOrder", () => {
  it("takes the order they named, otherwise the newest", () => {
    const older = { ...shawl, number: 1601 };
    expect(pickOrder([shawl, older], [1601])?.number).toBe(1601);
    expect(pickOrder([shawl, older], [])?.number).toBe(1639);
    expect(pickOrder([], [])).toBeNull();
  });
});
