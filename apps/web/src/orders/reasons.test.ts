import { describe, expect, it } from "vitest";
import { isAnswered, isDeskReason, REASON } from "./reasons";

describe("isDeskReason", () => {
  it("tells what the desk calls the team in for from what others do", () => {
    for (const reason of Object.values(REASON)) expect(isDeskReason(reason(1001))).toBe(true);
    for (const reason of ["Wants to order: BDG Hoodie, size M", "Complaint about order #1001"]) expect(isDeskReason(reason)).toBe(false);
  });
});

describe("isAnswered", () => {
  it("settles a payment, a question and cash on delivery once they are told how the order goes on", () => {
    for (const reason of [REASON.paid, REASON.claimed, REASON.cod, REASON.size, REASON.again, REASON.keep]) expect(isAnswered(reason(1001), 1001, "confirmed")).toBe(true);
    expect(isAnswered(REASON.again(1001), 1001, "shipped")).toBe(true);
    // The size is there, and they were sent the accounts.
    expect(isAnswered(REASON.size(1001), 1001, "billed")).toBe(true);
  });

  it("leaves what only a person can answer", () => {
    for (const update of ["confirmed", "shipped", "delivered"] as const) {
      expect(isAnswered(REASON.cancel(1001), 1001, update)).toBe(false);
      expect(isAnswered(REASON.change(1001), 1001, update)).toBe(false);
    }
    expect(isAnswered(REASON.cancel(1001), 1001, "cancelled")).toBe(true);
    expect(isAnswered(REASON.change(1001), 1001, "cancelled")).toBe(true);
    for (const update of ["confirmed", "shipped", "delivered", "cancelled"] as const) expect(isAnswered(REASON.refund(1001), 1001, update)).toBe(false);
  });

  it("knows that a wish to change it is answered by a new size, and any other by the team", () => {
    const answered = (by: "changed" | "settled") => (Object.keys(REASON) as (keyof typeof REASON)[]).filter((kind) => isAnswered(REASON[kind](1001), 1001, by)).sort();
    expect(answered("changed")).toEqual(["again", "change", "keep"]);
    expect(answered("settled")).toEqual(["again", "cancel", "change", "keep", "refund"]);
  });

  it("goes by the order it is about", () => {
    expect(isAnswered(REASON.paid(1001), 100, "confirmed")).toBe(false);
    expect(isAnswered(REASON.paid(1001), 1, "confirmed")).toBe(false);
    expect(isAnswered("Wants to order: BDG Hoodie, size M", 1001, "confirmed")).toBe(false);
  });
});
