import { describe, expect, it } from "vitest";
import { DEFAULT_SHOP_SETTINGS } from "../shop/settings";
import { hideAccounts, hidePrivate, isAccountsMessage } from "./accounts";
import type { SavedOrder } from "./order";
import { orderSummary, whereToPay } from "./texts";

const ACCOUNTS = "Test Bank\nAccount: 0000-TEST-0000";
const order = { number: 1001, lines: [{ productId: "a", name: "BDG Hoodie", sku: "11111", size: "M", variant: "M", quantity: 1, pricePkr: 2_500 }], deliveryFeePkr: 250 } as unknown as SavedOrder;
const status = { open: true, nowLabel: "", hoursLabel: DEFAULT_SHOP_SETTINGS.shopName, nextOpenLabel: null };

describe("hidePrivate", () => {
  it.each(["en", "roman_ur", "ur"] as const)("never leaves an account number in the chat the model reads (%s)", (language) => {
    const message = whereToPay(order, ACCOUNTS, language, status);
    expect(message).toContain("0000-TEST-0000");
    for (const sent of [message, message.replace(/\*/g, ""), `Maazrat, jawab mein der ho gayi.\n\n${message}`, `${message}\n\n(Main shop ka automated assistant hoon)`]) {
      expect(isAccountsMessage(sent)).toBe(true);
      expect(hidePrivate(sent)).not.toContain("TEST");
    }
  });

  it.each(["en", "roman_ur", "ur"] as const)("keeps what they ordered and not where they live (%s)", (language) => {
    const details = { name: "Ali Raza", phone: "+923001234567", address: "House 5, Street 2, Gulberg", city: "Lahore", note: "Chest 42 in" };
    const summary = orderSummary({ ...order, details } as SavedOrder, language);
    for (const secret of ["Ali Raza", "1234567", "House 5", "Lahore"]) {
      expect(summary).toContain(secret);
      for (const sent of [summary, summary.replace(/\*/g, ""), `Shukriya!\n\n${summary}`]) expect(hidePrivate(sent)).not.toContain(secret);
    }
    for (const kept of ["#1001", "BDG Hoodie (11111)", "Rs 2,750", "Chest 42 in", "[their name, phone number and address]"]) expect(hidePrivate(summary)).toContain(kept);
  });

  it("leaves every other message alone", () => {
    for (const text of ["Payment ke liye account bhej dein", "BDG Hoodie: Rs 2,500", "Address: Shop 5, Main Bazaar", ""]) expect(hidePrivate(text)).toBe(text);
  });
});

describe("hideAccounts", () => {
  it.each([
    ["Account: Meezan Bank 0123-0456789-01, title Shop. Total 2750", "Account: Meezan Bank [account number], title Shop. Total 2750"],
    ["Easypaisa 0300 1234567", "Easypaisa [account number]"],
    ["PK36 MEZN 0001 2301 0456 7891", "[account number]"],
    ["payment yahan kar dein 01230456789", "payment yahan kar dein [account number]"],
  ])("hides an account somebody typed: %s", (text, read) => expect(hideAccounts(text)).toBe(read));

  it.each(["Tracking ID 772345678901", "TCS 772345678901, payment account mein aa gayi", "772345678901 TCS se bheja hai", "call kar lein 0300 1234567", "order #1001 kal niklega, total 2750"])(
    "keeps a tracking number, and whatever is no account: %s",
    (text) => expect(hideAccounts(text)).toBe(text),
  );
});
