import { describe, expect, it } from "vitest";
import { flagOf, isOrderTab, labelOf } from "./labels";
import { failedLine, proofLine, receivedLine, saysPaidLine, wishLine } from "./notes";
import { HELD, ON_DELIVERY, type OrderStatus } from "./order";
import { adminOrder, HOODIE } from "./test-order";

const NOW = new Date("2026-09-28T16:00:00Z");
const { details } = adminOrder();
const order = (status: OrderStatus, internalNote: string | null = null, cod = false, fingerprint: string | null = "abc") => ({ status, internalNote, cod, fingerprint, details, lines: [], deliveryFeePkr: 0 });
const PROOF = proofLine(null, "screenshot", "", NOW);

describe("labelOf", () => {
  it("is yellow for what waits for the team, and only for that", () => {
    const labels = [order("draft"), order("draft", null, false, `${HELD}abc`), { ...order("draft", PROOF), details: { ...details, address: null } }, order("placed", PROOF), order("placed", null, true), order("confirmed"), order("packed"), order("shipped"), order("delivered"), order("cancelled")].map(labelOf);
    expect(labels.map(({ text }) => text)).toEqual(["Not paid yet", "Check the size", "Details missing", "Check payment", "Cash on delivery", "To send", "To send", "On the way", "Delivered", "Cancelled"]);
    expect(labels.flatMap(({ text, variant }) => (variant === "default" ? [text] : []))).toEqual(["Check the size", "Details missing", "Check payment", "Cash on delivery"]);
  });

  it("waits for their word, and at the end for the courier's money, where they pay at the door", () => {
    expect(labelOf(order("draft", null, true, `${ON_DELIVERY}abc`))).toEqual({ text: "Not confirmed yet", variant: "outline" });
    const delivered = { ...order("delivered", null, true), lines: [HOODIE], deliveryFeePkr: 250 };
    expect(labelOf(delivered)).toEqual({ text: "Cash with the courier", variant: "secondary" });
    expect(labelOf({ ...delivered, internalNote: receivedLine(2_750, NOW) }).text).toBe("Delivered");
    expect(labelOf({ ...delivered, cod: false }).text).toBe("Delivered");
  });

  it("goes on to the payment once the team has filled in what was missing", () => {
    expect(labelOf(order("draft", PROOF))).toEqual({ text: "Check payment", variant: "default" });
  });

  it("asks for a look at the account when somebody pays who wanted to pay the courier", () => {
    const text = (...args: Parameters<typeof order>) => labelOf(order(...args)).text;
    for (const note of [PROOF, saysPaidLine("kar di hai")]) for (const status of ["placed", "confirmed", "packed"] as const) expect(text(status, note, true)).toBe("Check payment");
    // They have looked, and the courier collects the rest.
    expect(text("confirmed", [PROOF, receivedLine(500, NOW)].join("\n"), true)).toBe("To send");
    expect(text("confirmed", [PROOF, receivedLine(500, NOW), PROOF].join("\n"), true)).toBe("Check payment");
    // Paid in full: another screenshot changes nothing.
    expect(text("confirmed", PROOF)).toBe("To send");
  });
});

describe("flagOf", () => {
  it("shows what they want until the parcel is out", () => {
    const wants = wishLine("cancel", "cancel kar dein");
    for (const status of ["placed", "confirmed", "packed"] as const) expect(flagOf(order(status, wants))).toBe("Wants to cancel");
    for (const status of ["shipped", "delivered", "cancelled"] as const) expect(flagOf(order(status, wants))).toBeNull();
    expect(flagOf(order("placed", wishLine("refund", "paise wapas")))).toBe("Wants their money back");
    expect(flagOf(order("placed", wishLine("change", "size L kar dein")))).toBe("Wants to change it");
    expect(flagOf(order("placed", [wants, wishLine("keep", "nahi bhej dein")].join("\n")))).toBeNull();
    expect(flagOf(order("placed", PROOF))).toBeNull();
  });

  it("shows what they say about a payment nobody has seen", () => {
    const failed = failedLine({ isProof: true, amountPkr: 2_750, reference: "", paidTo: "", paidAt: "", paidOn: null, state: "failed" }, NOW);
    expect(flagOf(order("draft", saysPaidLine("kar di hai")))).toBe("Says they paid");
    expect(flagOf(order("draft", failed))).toBe("Their payment failed");
    expect(flagOf(order("draft", [failed, PROOF].join("\n")))).toBeNull();
    expect(flagOf(order("placed", saysPaidLine("kar di hai")))).toBeNull();
    expect(flagOf(order("draft"))).toBeNull();
    // The courier would collect it once more.
    expect([flagOf(order("shipped", PROOF, true)), flagOf(order("shipped", PROOF)), flagOf(order("shipped", null, true))]).toEqual(["Says they paid", null, null]);
  });
});

describe("isOrderTab", () => {
  it("takes only the tabs there are", () => {
    expect(["new", "send", "all"].every(isOrderTab)).toBe(true);
    for (const value of ["", "toString", "shipped", undefined, ["new"]]) expect(isOrderTab(value)).toBe(false);
  });
});
