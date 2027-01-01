import type { Language } from "@huzaifa/contracts";
import { describe, expect, it } from "vitest";
import { ASKS_CHEST_TOO, asksSize } from "../agent/fit";
import { readCards } from "../agent/memory";
import { orderInStock } from "../agent/stock";
import { isSuggestionMessage } from "../agent/suggestions";
import type { ShopStatus } from "../shop/settings";
import { hidePrivate, isAccountsMessage } from "./accounts";
import type { SavedOrder } from "./order";
import {
  anotherProof, asksDetails, askForProof, cashOnDelivery, chestNoted, chestSaysOther, chestWanted, detailsKept, dontPay, fewerPieces, howToCancel, noSuchSize, notCancelled, onePieceSoFar, orderCancelled, orderForOwner, orderOneMore, orderOpening, orderSummary, paidBefore, passedOn, paymentReminder,
  proofFailed, proofForPast, proofReceived, sentAfterPayment, sizeCheckFirst, sizeFound, speaksOfOrder, stillMissing, takenOut, thanksForProof, waitingForPayment, whereToPay, whichSize, wholeAddress, withTheTeam,
} from "./texts";

const LANGUAGES: Language[] = ["en", "roman_ur", "ur"];
const OPEN: ShopStatus = { open: true, nowLabel: "mon 16:00", hoursLabel: "11am to 10pm", nextOpenLabel: null };
const CLOSED: ShopStatus = { open: false, nowLabel: "mon 23:00", hoursLabel: "11am to 10pm", nextOpenLabel: "tomorrow at 11am" };
const ACCOUNTS = "Test Bank\nTitle: Made Up Shop\nAccount: 0000-TEST-0000";

const order: SavedOrder = {
  id: "o1", number: 1001, status: "draft", deliveryFeePkr: 250, fingerprint: null, cod: false, internalNote: null, createdAt: "", updatedAt: "", placedAt: null, movedAt: null, tracking: null,
  lines: [
    { productId: "h2", size: "M", variant: "ASKUS", quantity: 1, name: "Broolykn Hoodie", sku: "BROO01", pricePkr: 6_650, fits: "chest 38-40 in" },
    { productId: "j1", size: "32", variant: "32", quantity: 2, name: "Zara Jeans", sku: "ZAR01", pricePkr: 2_500 },
  ],
  details: { name: "Ali Raza", phone: "923001234567", address: "House 5, Street 2, Gulberg", city: "Lahore", note: null },
};

const everyText = (language: Language, status: ShopStatus): string[] => [
  orderOpening(order.lines, ["name", "address", "city"], language, { usesChatNumber: true, chestToo: true, stock: orderInStock(2, language, true) }),
  detailsKept(language),
  stillMissing(1001, ["address"], language),
  stillMissing(1001, ["city"], language, true),
  orderSummary(order, language, [], orderInStock(1, language, false)),
  orderSummary({ ...order, deliveryFeePkr: null }, language, [chestWanted[language], chestSaysOther(42, "L", order.lines[0]!, language)]),
  chestNoted(1001, 42, language),
  whereToPay(order, ACCOUNTS, language, status),
  whereToPay({ ...order, deliveryFeePkr: null }, ACCOUNTS, language, status),
  sizeFound(order, ACCOUNTS, language, status),
  ...(["screenshot", "file", "details"] as const).flatMap((kind) => [thanksForProof(language, kind), proofReceived(1001, language, status, kind), proofForPast(1001, language, kind)]),
  anotherProof(1001, language),
  paidBefore(language),
  dontPay(1001, language),
  sentAfterPayment(1001, language),
  howToCancel(1001, language),
  notCancelled(1001, language),
  orderOneMore[language],
  proofFailed(language),
  askForProof(language),
  waitingForPayment(language),
  paymentReminder(1001, language),
  orderCancelled(1001, language),
  cashOnDelivery(1001, language, status),
  sizeCheckFirst(language, status),
  takenOut(order.lines[0]!, language),
  fewerPieces(order.lines[1]!, language),
  onePieceSoFar(order.lines[0]!, language),
  orderOpening(order.lines, ["name", "address", "city"], language, { cash: true }),
  wholeAddress(language),
  withTheTeam(1001, language, status),
  ...(["cancel", "change", "keep", "refund", "cancel_refund", "paid"] as const).map((wants) => passedOn(1001, wants, language, status)),
  passedOn(1001, "change", language, status, true),
];

describe("the messages of an order", () => {
  it("never read as a question about the size, a product card or a list of suggestions", () => {
    for (const language of LANGUAGES) {
      for (const text of [...everyText(language, OPEN), ...everyText(language, CLOSED)]) {
        expect(asksSize([text]), text).toBe(false);
        expect(readCards(text).cards, text).toEqual([]);
        expect(isSuggestionMessage(text), text).toBe(false);
        expect(text, text).not.toMatch(/undefined|null|NaN/);
      }
    }
  });

  it("shows the whole order before anyone pays", () => {
    expect(orderSummary(order, "roman_ur")).toBe(
      [
        "*Aap ka order #1001*",
        "1. Broolykn Hoodie (BROO01), size M (chest 38-40 in) × 1 = Rs 6,650",
        "2. Zara Jeans (ZAR01), size 32 × 2 = Rs 5,000",
        "Delivery: Rs 250",
        "*Total: Rs 11,900*",
        "",
        "Naam: Ali Raza",
        "Phone: 0300 1234567",
        "Address: House 5, Street 2, Gulberg, Lahore",
        "",
        "Broolykn Hoodie ka size M team bhejne se pehle check karegi.",
        "Kuch theek karna ho to yahan likh dein.",
      ].join("\n"),
    );
    expect(orderSummary({ ...order, deliveryFeePkr: null }, "en")).toContain("Delivery: our team will tell you the charge\n*Total: Rs 11,650 + delivery*");
    expect(orderSummary({ ...order, deliveryFeePkr: 0 }, "en")).toContain("Delivery: free\n*Total: Rs 11,650*");
  });

  it("sends the owner's accounts as they were typed, and says when the parcel goes out", () => {
    const open = whereToPay(order, ACCOUNTS, "roman_ur", OPEN);
    expect(open).toContain(`*Payment ke liye account:*\n${ACCOUNTS}\n`);
    expect(open).toContain("*Rs 11,900* bhej kar payment ka screenshot isi chat mein bhej dein.");
    expect(open).toContain("tracking ID isi chat mein bhej degi");
    expect(whereToPay(order, ACCOUNTS, "roman_ur", CLOSED)).toContain("Shop abhi band hai (timing 11am to 10pm). Agle working hours mein (kal 11am ke baad) team payment check karke");
    expect(whereToPay(order, ACCOUNTS, "en", CLOSED)).toContain("In our next working hours (tomorrow at 11am) our team will check the payment");
  });

  it("asks for the city with the address, not twice", () => {
    expect(stillMissing(1001, ["name", "address", "city"], "en")).toBe("Got it 👍 To send your order I still need:\n• Your name\n• Your full address (house, street, area, city)");
    expect(stillMissing(1001, ["city"], "roman_ur", true)).toBe("Aap ke order #1001 ke liye bas ye reh gaya hai:\n• Aap ka sheher");
  });

  it("is known again as speaking of the order", () => {
    expect(speaksOfOrder(orderSummary(order, "en"), 1001)).toBe(true);
    expect(speaksOfOrder(whereToPay(order, ACCOUNTS, "ur", OPEN), 1001)).toBe(true);
    expect(speaksOfOrder("Ji hai, order kar dein?", 1001)).toBe(false);
  });

  it("asks for a size that can be had, as a question about this order", () => {
    for (const language of LANGUAGES) {
      for (const text of [noSuchSize(1001, "BDG Hoodie", "XXL", ["M", "L"], language), whichSize(1001, "BDG Hoodie", ["M", "L"], language)]) {
        expect(asksSize([text]), text).toBe(true);
        expect(speaksOfOrder(text, 1001), text).toBe(true);
      }
    }
  });

  it("asks for the chest in the words that say it was asked, and knows a question for the address again", () => {
    for (const language of LANGUAGES) {
      const opening = orderOpening(order.lines, ["name", "address", "city"], language, { chestToo: true });
      expect(ASKS_CHEST_TOO.test(opening), opening).toBe(true);
      expect(ASKS_CHEST_TOO.test(orderOpening(order.lines, ["name"], language))).toBe(false);
      expect(ASKS_CHEST_TOO.test(chestWanted[language]), chestWanted[language]).toBe(true);
      expect(asksDetails(opening)).toBe(true);
      expect(asksDetails(stillMissing(1001, ["city"], language, true))).toBe(true);
      expect(asksDetails(whereToPay(order, ACCOUNTS, language, OPEN))).toBe(false);
    }
  });
});

describe("the accounts in the chat's history", () => {
  it("are hidden from the model, however the message is quoted", () => {
    for (const language of LANGUAGES) {
      const text = whereToPay(order, ACCOUNTS, language, OPEN);
      expect(isAccountsMessage(text)).toBe(true);
      expect(isAccountsMessage(text.replace(/\*/g, ""))).toBe(true);
      expect(hidePrivate(text)).not.toContain("TEST");
      // Also when they only get them after a look for their size.
      const later = sizeFound(order, ACCOUNTS, language, OPEN);
      expect(later.endsWith(text)).toBe(true);
      expect(isAccountsMessage(later)).toBe(true);
      expect(hidePrivate(later)).not.toContain("TEST");
    }
    expect(hidePrivate("Ji hai")).toBe("Ji hai");
  });
});

describe("orderForOwner", () => {
  it("has everything the team needs to send it", () => {
    expect(orderForOwner(order, { chatId: "923001112223@c.us" }, "🛒 New order #1001, waiting for payment", ["The bot sent them your accounts."])).toBe(
      [
        "🛒 New order #1001, waiting for payment",
        "Name: Ali Raza",
        "WhatsApp: +923001112223 (https://wa.me/923001112223)",
        "Phone: 0300 1234567",
        "Address: House 5, Street 2, Gulberg, Lahore",
        "1. Broolykn Hoodie (BROO01), size M (chest 38-40 in) × 1 = Rs 6,650 (size not recorded, please check the shelf)",
        "2. Zara Jeans (ZAR01), size 32 × 2 = Rs 5,000",
        "Pieces Rs 11,650, delivery Rs 250, total Rs 11,900",
        "The bot sent them your accounts.",
      ].join("\n"),
    );
  });
});
