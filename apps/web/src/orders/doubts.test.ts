import { describe, expect, it } from "vitest";
import { doubtsAbout, isOurs } from "./doubts";
import type { Proof } from "./proof";

const ACCOUNTS = "Meezan Bank\nTitle: Made Up Person\nAccount: 0000-1111-2222-3344\nEasypaisa: 0300 0004567";

describe("isOurs", () => {
  it("knows the shop's accounts by a name or the last digits, however much an app hides", () => {
    for (const paidTo of ["MADE UP PERSON", "Made U***", "PERSON M.", "Meezan ****3344", "0000111122223344", "+92 300 0004567", "Easypaisa 0300****567 made", "Somebody Else ****4567"]) expect(isOurs(paidTo, ACCOUNTS), paidTo).toBe(true);
  });

  it("says no to another name or number", () => {
    for (const paidTo of ["Sana Traders", "0321-9998888", "Sana, Meezan Bank ****9999"]) expect(isOurs(paidTo, ACCOUNTS), paidTo).toBe(false);
  });

  it("says nothing where there is nothing to compare", () => {
    for (const paidTo of ["Easypaisa", "Meezan Bank Limited", "Muhammad", "میڈ اپ"]) expect(isOurs(paidTo, ACCOUNTS), paidTo).toBeNull();
    expect(isOurs("Sana Traders", "Easypaisa 0300 0004567")).toBeNull();
    expect(isOurs("****9999", "Title: Made Up Person")).toBeNull();
  });
});

describe("doubtsAbout", () => {
  const PROOF: Proof = { isProof: true, amountPkr: 2_750, reference: "TX12345", paidTo: "Made Up Person", paidAt: "28 Sep, 8:55 PM", paidOn: "2026-09-28", state: "completed" };
  const about = (proof: Partial<Proof> = {}, usedFor: number[] = []) => doubtsAbout({ ...PROOF, ...proof }, { reference: { ...PROOF, ...proof }.reference, accounts: ACCOUNTS, madeAt: "2026-09-27T20:00:00Z", now: new Date("2026-09-28T16:00:00Z"), usedFor });

  it("has none about a payment of today to the shop, or one that says little", () => {
    expect(about()).toEqual([]);
    expect(about({ paidOn: null, paidTo: null })).toEqual([]);
  });

  it("says when nobody can tell whether it was used before", () => {
    expect(about({ reference: null })).toEqual(["No transaction ID can be read on it, so it may have been used before."]);
    expect(doubtsAbout(null, { reference: null, accounts: ACCOUNTS, madeAt: "", now: new Date(), usedFor: [] })).toEqual([]);
  });

  it("names the orders that were paid with it already", () => {
    expect(about({}, [1001])).toEqual(["Its transaction ID TX12345 stands on the payment for order #1001 already."]);
    expect(about({}, [1001, 1007])[0]).toContain("orders #1001 and #1007");
  });

  it("sees money that went to somebody else", () => {
    expect(about({ paidTo: "Sana Traders" })).toEqual(["It says the money went to Sana Traders, which doesn't look like your account."]);
  });

  it("sees a payment from before the order, by the day in Pakistan, and one from the future", () => {
    // Opened at 1 in the morning of the 28th there.
    expect(about({ paidOn: "2026-09-27" })).toEqual(["It is from 27 September 2026, before this order was made."]);
    expect(about({ paidOn: "2026-09-29" })).toEqual([]);
    expect(about({ paidOn: "2026-10-05" })).toEqual(["It is dated 5 October 2026, which hasn't come yet."]);
  });
});
