import { describe, expect, it } from "vitest";
import { claimsOrderPlaced, promisesAccount } from "./order-claims";

describe("promisesAccount", () => {
  it("catches an account that won't follow", () => {
    for (const text of [
      "Sure! Here is our bank account for the payment 👇",
      "Ye raha hamara account number:",
      "Account details neeche hain 👇",
      "Main aap ko account bhej raha hoon",
      "I'll send you the account details now.",
      "Bank details below",
      "یہ رہا ہمارا اکاؤنٹ",
    ])
      expect(promisesAccount([text]), text).toBe(true);
  });

  it("leaves alone when it comes", () => {
    for (const text of [
      "Once you give your address, the system sends the account details here.",
      "Address ke baad account yahin mil jayega.",
      "Which account did you send it from?",
      "Here is the BDG Hoodie 👇",
      "Payment bank transfer se hoti hai.",
      "Easypaisa bhi chalta hai.",
    ])
      expect(promisesAccount([text]), text).toBe(false);
  });
});

describe("claimsOrderPlaced", () => {
  it("catches claims in every usual wording", () => {
    for (const text of [
      "Your order has been placed!",
      "Your order has been successfully placed!",
      "Order successfully placed ✅",
      "I've placed your order",
      "Order confirm ho gaya ✅",
      "order book kar diya hai",
      "Aap ka order ho gaya hai",
      "order place ho chuka hai",
      "order lag gaya hai",
      "Done! Aapka order confirm hai",
      "S size order note kar liya hai.",
      "Order note le li hai, team isay jald process karay gi.",
      "Order le liya hai",
      "I've noted your order",
      "Your order has been noted.",
      "آپ کا آرڈر ہو گیا",
      "آپ کا آرڈر لگ گیا ہے",
    ]) {
      expect(claimsOrderPlaced([text]), text).toBe(true);
    }
  });

  it("knows an order that the team has confirmed or sent, by its number", () => {
    for (const text of ["Aap ka order #1018 confirm ho gaya hai", "Your order #1018 has been confirmed and is on its way", "آپ کا آرڈر #1018 کنفرم ہو گیا ہے"]) {
      expect(claimsOrderPlaced([text]), text).toBe(true);
      expect(claimsOrderPlaced([text], "1018"), text).toBe(false);
      expect(claimsOrderPlaced([text], "101"), text).toBe(true);
    }
    expect(claimsOrderPlaced(["Order #1018 dispatch ho gaya hai. Naya order bhi confirm ho gaya hai."], "1018")).toBe(true);
  });

  it("leaves questions, requests and future steps alone", () => {
    for (const text of [
      "Order confirm kar dein?",
      "Should I place the order?",
      "Order ke liye naam bata dein",
      "Once you confirm, your order will be placed.",
      "Confirm karte hi order place ho jayega.",
      "Place karne ke liye confirm likh dein.",
      "Ye raha aap ka order summary 👇",
      "Order kar lein?",
      "Order kar len jab size pata ho",
      "Aap yahan se order kar lein: ",
    ]) {
      expect(claimsOrderPlaced([text]), text).toBe(false);
    }
  });

  it("lets the bot say the team will confirm the order", () => {
    for (const text of ["Team aap se isi chat mein order confirm karegi.", "Our team will confirm your order with you here.", "ٹیم آپ سے یہیں آرڈر کنفرم کرے گی۔"]) {
      expect(claimsOrderPlaced([text]), text).toBe(false);
    }
  });
});
