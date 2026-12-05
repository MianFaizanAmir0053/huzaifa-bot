import { describe, expect, it } from "vitest";
import { formatPrice } from "../agent/compose";
import { describeOrderEvent, formatEventTime, hasRebuiltSteps, type OrderEvent } from "./history";

const event = (kind: string, detail: Record<string, unknown> = {}, actor: OrderEvent["actor"] = "admin", actorEmail: string | null = "owner@shop.test"): OrderEvent => ({
  id: 1,
  kind,
  actor,
  actorEmail,
  detail,
  at: "2026-12-05T13:42:00Z",
});

describe("describeOrderEvent", () => {
  it("says where the customer placed the order", () => {
    expect(describeOrderEvent(event("placed", { channel: "web" }, "customer", null))).toEqual({ title: "Placed on the online store", by: "Customer", lines: [] });
    expect(describeOrderEvent(event("placed", { channel: "whatsapp" }, "customer", null)).title).toBe("Placed on WhatsApp");
  });

  it("names who moved the order on", () => {
    expect(describeOrderEvent(event("confirmed", { from: "placed" }))).toEqual({ title: "Confirmed, items taken out of stock", by: "owner@shop.test", lines: [] });
    expect(describeOrderEvent(event("packed", { from: "confirmed" }, "admin", null)).by).toBe("Admin");
    expect(describeOrderEvent(event("shipped", { from: "packed" }, "system", null)).by).toBe("System");
  });

  it("leaves out who did steps rebuilt from the order's times", () => {
    const rebuilt = event("shipped", { from_times: true }, "system", null);
    expect(describeOrderEvent(rebuilt)).toEqual({ title: "Shipped", by: null, lines: [] });
    expect(hasRebuiltSteps([event("placed"), rebuilt])).toBe(true);
    expect(hasRebuiltSteps([event("placed")])).toBe(false);
  });

  it("gives the reason and says when stock went back on cancelling", () => {
    expect(describeOrderEvent(event("cancelled", { from: "packed", reason: "Customer changed their mind" })).lines).toEqual([
      "Reason: Customer changed their mind",
      "Its items went back into stock.",
    ]);
    expect(describeOrderEvent(event("cancelled", { from: "placed" })).lines).toEqual([]);
  });

  it("lists changed details the way the owner reads them", () => {
    const text = describeOrderEvent(
      event("details", {
        changes: {
          phone: { from: "923001234567", to: "923007654321" },
          payment_method: { from: "cod", to: "bank_transfer" },
          delivery_fee_pkr: { from: null, to: 250 },
          customer_note: { from: "Ring twice", to: null },
          address: { from: "House 1", to: `House ${"9".repeat(300)}` },
        },
      }),
    );
    expect(text.title).toBe("Details changed");
    expect(text.lines[0]).toBe("Phone: 0300 1234567 → 0300 7654321");
    expect(text.lines[1]).toBe("Payment: Cash on delivery → Bank transfer");
    expect(text.lines[2]).toBe(`Delivery: to confirm → ${formatPrice(250)}`);
    expect(text.lines[3]).toBe("Customer note: Ring twice → none");
    expect(text.lines[4]!.length).toBeLessThan(200);
    expect(text.lines[4]!.endsWith("…")).toBe(true);
    expect(describeOrderEvent(event("details", { changes: { delivery_fee_pkr: { from: 250, to: 0 } } })).lines).toEqual([`Delivery: ${formatPrice(250)} → free`]);
  });

  it("words notes, tracking numbers and influencer credit", () => {
    expect(describeOrderEvent(event("note", { text: "Fragile, pack well" }))).toMatchObject({ title: "Internal note changed", lines: ["Fragile, pack well"] });
    expect(describeOrderEvent(event("note", {})).title).toBe("Internal note cleared");
    expect(describeOrderEvent(event("tracking", { number: "TCS 1234567890" })).title).toBe("Tracking number TCS 1234567890");
    expect(describeOrderEvent(event("tracking", {})).title).toBe("Tracking number removed");
    expect(describeOrderEvent(event("credit", { influencer_id: "a1", name: "Ayesha" }))).toMatchObject({ title: "Credited to Ayesha", by: "owner@shop.test" });
    expect(describeOrderEvent(event("credit", { influencer_id: "a1", name: "Ayesha" }, "system", null)).by).toBe("Automatically, from their link");
    expect(describeOrderEvent(event("credit", {})).title).toBe("Influencer credit removed");
  });

  it("says whether the customer was told", () => {
    expect(describeOrderEvent(event("customer_told", { update: "shipped", sent: true }))).toEqual({ title: "Customer told on WhatsApp: order on its way", by: "owner@shop.test", lines: [] });
    expect(describeOrderEvent(event("customer_told", { update: "packed", sent: false, error: "WhatsApp isn't connected right now. Nothing was sent." }))).toEqual({
      title: "WhatsApp message not sent: order packed",
      by: "owner@shop.test",
      lines: ["WhatsApp isn't connected right now. Nothing was sent."],
    });
  });

  it("still reads a kind it doesn't know", () => {
    expect(describeOrderEvent(event("price_fixed")).title).toBe("Price fixed");
  });
});

describe("formatEventTime", () => {
  it("shows Pakistan time", () => {
    // 13:42 UTC is 6:42 pm in Pakistan.
    expect(formatEventTime("2026-12-05T13:42:00Z")).toMatch(/5 Dec.*6:42\s?pm/i);
  });
});
