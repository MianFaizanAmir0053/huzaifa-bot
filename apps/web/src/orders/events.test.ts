import { describe, expect, it } from "vitest";
import { historyOf, type OrderEvent } from "./events";
import { receivedLine, settledLine } from "./notes";
import { adminOrder, at } from "./test-order";

const event = (kind: string, time: string, detail: Record<string, unknown> = {}): OrderEvent => ({ kind, detail, at: at(time) });
const titles = (...args: Parameters<typeof historyOf>) => historyOf(...args).map(({ title }) => title);

describe("historyOf", () => {
  it("knows the steps from the order itself, the oldest first", () => {
    const order = adminOrder({ status: "delivered", confirmedAt: "2026-09-28T16:30:40.000Z", shippedAt: at("17:00"), deliveredAt: at("19:00"), internalNote: receivedLine(2_750, new Date(at("16:30"))) });
    expect(titles(order, [])).toEqual(["Started in the chat", "Ordered", "Payment received", "Dispatched", "Delivered"]);
    expect(titles({ ...order, internalNote: null, conversationId: null }, []).slice(0, 3)).toEqual(["Started", "Ordered", "Confirmed"]);
    // The database's own lines about the same steps come twice otherwise.
    expect(titles(order, ["placed", "confirmed", "shipped", "delivered"].map((kind) => event(kind, "16:30")))).toHaveLength(5);
  });

  it("says why it was cancelled, once", () => {
    const order = adminOrder({ status: "cancelled", cancelledAt: at("17:00"), cancelReason: "None left" });
    const history = historyOf(order, [event("cancelled", "17:00", { from: "placed", reason: "None left" })]);
    expect(history.filter(({ title }) => title === "Cancelled")).toEqual([{ at: at("17:00"), title: "Cancelled", lines: ["None left"] }]);
  });

  it("doesn't call an order the customer dropped in the chat one they placed", () => {
    // The trigger calls whatever takes an order out of the chat "placed".
    const dropped = adminOrder({ status: "cancelled", placedAt: null, cancelledAt: at("16:10") });
    expect(titles(dropped, [event("placed", "16:10")])).toEqual(["Started in the chat", "Cancelled"]);
  });

  it("tells each time what had arrived in the account", () => {
    const looks = [receivedLine(500, new Date(at("16:30"))), receivedLine(2_750, new Date(at("18:00")))].join("\n");
    const order = adminOrder({ status: "confirmed", cod: true, confirmedAt: at("16:30"), internalNote: looks });
    expect(historyOf(order, []).slice(2)).toEqual([
      { at: at("16:30"), title: "Payment received", lines: ["Rs 500"] },
      { at: at("18:00"), title: "Payment received", lines: ["Rs 2,750 in all"] },
    ]);
    // They looked, and nothing had come.
    expect(titles({ ...order, internalNote: receivedLine(0, new Date(at("16:30"))) }, []).slice(2)).toEqual(["Confirmed"]);
  });

  it("shows what was settled with them", () => {
    const order = adminOrder({ internalNote: settledLine("BDG Hoodie: size XL instead of L", new Date(at("16:20"))) });
    expect(historyOf(order, []).at(-1)).toEqual({ at: at("16:20"), title: "BDG Hoodie: size XL instead of L", lines: [] });
  });

  it("shows that it was taken up again after it was cancelled", () => {
    const order = adminOrder({ status: "placed", internalNote: settledLine("Taken up again", new Date(at("16:40"))) });
    const events = [event("cancelled", "16:30", { from: "placed", reason: "By mistake" }), event("placed", "16:40", { from: "cancelled" })];
    expect(titles(order, events)).toEqual(["Started in the chat", "Ordered", "Cancelled", "Taken up again"]);
  });

  it("adds what was changed, the tracking ID and what the customer was told", () => {
    const order = adminOrder({ status: "shipped", shippedAt: at("17:00"), tracking: "TCS 123" });
    const events = [
      event("details", "16:05", { changes: { phone: { from: null, to: "920000000001" }, address: { from: "House 5", to: "House 6" }, delivery_fee_pkr: { from: null, to: 0 }, payment_method: { from: "cod", to: "bank_transfer" }, secret: { from: 1, to: 2 } } }),
      event("tracking", "17:00", { number: "TCS 123" }),
      event("customer_told", "17:01", { update: "shipped", sent: true }),
      event("customer_told", "17:02", { update: "shipped", sent: false, error: "WhatsApp isn't connected." }),
      event("note", "17:03", { text: "ours" }),
      event("something_new", "17:04"),
    ];
    const [details, tracking, told, notTold] = historyOf(order, events).filter(({ title }) => !["Started in the chat", "Ordered", "Dispatched"].includes(title));
    expect(details).toMatchObject({ title: "Details changed", lines: ["Phone: none → +920000000001", "Address: House 5 → House 6", "Delivery: not set → free", "Payment: cash on delivery → bank transfer"] });
    expect(tracking).toMatchObject({ title: "Courier and tracking ID", lines: ["TCS 123"] });
    expect(told).toMatchObject({ title: "Told on WhatsApp: it's on its way", lines: [] });
    expect(notTold).toMatchObject({ title: "Not told on WhatsApp: it's on its way", lines: ["WhatsApp isn't connected."] });
    expect(historyOf(order, events)).toHaveLength(7);
    expect(titles(order, [event("customer_told", "16:01", { update: "billed", sent: true }), event("customer_told", "16:02", { update: "changed", sent: true })])).toEqual(expect.arrayContaining(["Told on WhatsApp: your account numbers", "Told on WhatsApp: the new size"]));
    // Nobody knows whether that one has arrived.
    expect(titles(order, [event("customer_told", "16:01", { update: "billed", sent: false, error: "The gateway didn't answer; the message may or may not have been sent. Check WhatsApp before resending." })])).toContain("Perhaps told on WhatsApp: your account numbers");
  });

  it("gets along with events it can't make sense of", () => {
    expect(titles(adminOrder(), [event("details", "16:05"), event("details", "16:05", { changes: { secret: { from: 1, to: 2 } } }), event("customer_told", "16:06")])).toEqual(["Started in the chat", "Ordered", "Not told on WhatsApp: an update"]);
  });
});
