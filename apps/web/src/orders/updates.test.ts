import type { Language } from "@huzaifa/contracts";
import { describe, expect, it } from "vitest";
import { asksSize } from "../agent/fit";
import { readCards } from "../agent/memory";
import { hidePrivate } from "./accounts";
import { receivedLine } from "./notes";
import { asksDetails, asksForPayment, speaksOfOrder } from "./texts";
import { nextComesTheParcel, onItsWay, updateFor, withNewSize, type Told, type Update } from "./updates";

const LANGUAGES: Language[] = ["en", "roman_ur", "ur"];
const UPDATES: Update[] = ["confirmed", "shipped", "delivered", "cancelled"];
const paid: Told = {
  number: 1018, status: "confirmed", cod: false, tracking: "TCS 77012345678", deliveryFeePkr: 250, internalNote: null,
  lines: [{ productId: "h", size: "L", variant: "L", quantity: 1, name: "BDG Hoodie", sku: "BDG01", pricePkr: 2_500 }],
};
const cash: Told = { ...paid, cod: true };
const partly: Told = { ...cash, internalNote: receivedLine(500, new Date("2026-09-28T16:00:00Z")) };

describe("what the customer hears from the team's steps", () => {
  it("names the order, and never reads as a question for the size, the payment or their address", () => {
    for (const language of LANGUAGES) {
      for (const order of [paid, cash, partly, { ...cash, deliveryFeePkr: null, tracking: null }, { ...partly, deliveryFeePkr: null }]) {
        for (const text of [...UPDATES.map((update) => updateFor(update, order, language, "Ye piece bik gaya hai")), withNewSize(1018, "BDG Hoodie", "XL", language)]) {
          expect(speaksOfOrder(text, 1018), text).toBe(true);
          expect(asksSize([text]), text).toBe(false);
          expect(asksForPayment(text), text).toBe(false);
          expect(asksDetails(text), text).toBe(false);
          expect(readCards(text).cards, text).toEqual([]);
          // The bot reads it again in the chat's history.
          expect(hidePrivate(text), text).toBe(text);
          expect(text, text).not.toMatch(/undefined|null|NaN/);
        }
      }
    }
  });

  it("says that the payment came, and what comes next", () => {
    expect(updateFor("confirmed", paid, "roman_ur")).toBe("Aap ke order #1018 ki payment mil gayi hai, shukriya! ✅\n\nAgle working hours mein dispatch karke tracking ID isi chat mein bhej denge.");
    expect(nextComesTheParcel(paid, "en")).toContain("We've received your payment for order #1018");
  });

  it("says what they pay the courier", () => {
    expect(updateFor("confirmed", cash, "en")).toContain("Your order #1018 is confirmed ✅ You pay the courier Rs 2,750 when it arrives.");
    expect(updateFor("confirmed", { ...cash, deliveryFeePkr: null }, "roman_ur")).toContain("Parcel milne par courier ko Rs 2,500 aur delivery charge dene honge.");
    expect(updateFor("confirmed", paid, "en")).not.toContain("courier");
  });

  it("thanks them for a part of it, and says what is left for the courier", () => {
    expect(updateFor("confirmed", partly, "en")).toContain("We've received Rs 500 for order #1018, thank you! ✅ You pay the courier the remaining Rs 2,250 when it arrives.");
    expect(updateFor("confirmed", partly, "roman_ur")).toContain("Aap ke order #1018 ke Rs 500 mil gaye hain, shukriya! ✅ Parcel milne par courier ko baqi Rs 2,250 dene honge.");
    expect(onItsWay(partly, "roman_ur")).toContain("Parcel milne par courier ko baqi Rs 2,250 dene honge.");
    // The team looked, and nothing had come.
    expect(updateFor("confirmed", { ...cash, internalNote: receivedLine(0, new Date("2026-09-28T16:00:00Z")) }, "en")).toBe(updateFor("confirmed", cash, "en"));
  });

  it("doesn't promise a parcel that is on its way already", () => {
    for (const language of LANGUAGES) {
      for (const order of [paid, cash, partly]) {
        const out = nextComesTheParcel({ ...order, status: "shipped" }, language);
        expect(nextComesTheParcel(order, language)).toMatch(new RegExp(`^${out.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\n\n.`));
        expect(out).not.toContain("\n");
      }
    }
  });

  it("names the piece and its new size", () => {
    expect(LANGUAGES.map((language) => withNewSize(1018, "BDG Hoodie", "XL", language))).toEqual([
      "Done: BDG Hoodie in your order #1018 now comes in size XL.",
      "Ho gaya: aap ke order #1018 mein BDG Hoodie ab size XL mein aayega.",
      "ہو گیا: آپ کے آرڈر #1018 میں BDG Hoodie اب سائز XL میں آئے گا۔",
    ]);
  });

  it("gives the courier and the tracking ID as the team typed them", () => {
    expect(updateFor("shipped", paid, "roman_ur")).toBe("Aap ka order #1018 dispatch ho gaya hai 🚚\nCourier aur tracking ID: TCS 77012345678");
    expect(onItsWay(cash, "en")).toBe("Your order #1018 is on its way 🚚\nCourier and tracking ID: TCS 77012345678\nYou pay the courier Rs 2,750 when it arrives.");
    expect(onItsWay({ ...paid, tracking: null }, "en")).toBe("Your order #1018 is on its way 🚚");
  });

  it("gives the owner's reason for cancelling, and promises no money back", () => {
    expect(updateFor("cancelled", paid, "roman_ur", "  Ye piece\nbik gaya hai. ")).toBe("Aap ka order #1018 cancel kar diya gaya hai.\nYe piece bik gaya hai.\nKoi sawal ho to yahan likh dein.");
    for (const language of LANGUAGES) expect(updateFor("cancelled", paid, language)).not.toMatch(/refund|wapas|money|واپس/i);
  });
});
