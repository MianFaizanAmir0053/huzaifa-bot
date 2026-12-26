import { describe, expect, it } from "vitest";
import { claimsOrderPlaced } from "./order-claims";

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
      "آپ کا آرڈر ہو گیا",
      "آپ کا آرڈر لگ گیا ہے",
    ]) {
      expect(claimsOrderPlaced([text]), text).toBe(true);
    }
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
