import { describe, expect, it } from "vitest";
import { asksSize } from "./fit";
import { claimsOrderPlaced } from "./order-claims";
import { ASKS_SIZE_REASON, asksOnlyStock, leavesStockOpen, leftToConfirm, pieceInStock, piecesLeft, soldOutAnswer, stockForOwner, stockLine, withoutStockCheck, withoutTeam } from "./stock";
import { hoodie, item, plainHoodie } from "./test-chat";

const cap = item("66666666-6666-4666-8666-666666666666", "NY Cap", "cap", ["Free size"]);
const soldOut = { ...hoodie, variants: hoodie.variants.map((variant) => ({ ...variant, stockQty: 0 })) };
const lastOne = { ...plainHoodie, variants: plainHoodie.variants.map((variant) => ({ ...variant, stockQty: 1 })) };
// Two of its pieces were written down as L; nobody looked at the other three.
const partly = { ...hoodie, variants: [{ ...hoodie.variants[0]!, size: "L", stockQty: 2 }, { ...plainHoodie.variants[0]!, stockQty: 3 }] };

describe("in stock, said to a buyer", () => {
  it("names the size only where it is recorded, and says what is still open", () => {
    expect(stockLine({ product: hoodie, sizes: ["L"] }, "roman_ur", true)).toBe("✅ *BDG Hoodie*: L size stock mein hai (abhi check kiya hai).");
    expect(stockLine({ product: hoodie, sizes: ["L", "M"] }, "en", true)).toBe("✅ *BDG Hoodie*: sizes L and M are in stock (just checked).");
    expect(stockLine({ product: plainHoodie, sizes: ["L"] }, "roman_ur", true)).toBe("✅ *Zara Hoodie* stock mein hai (abhi check kiya hai). Bas L size confirm karna baqi hai.");
    expect(stockLine({ product: plainHoodie, sizes: ["L"] }, "en", false)).toBe("✅ *Zara Hoodie* is in stock. Only size L is left to confirm.");
    expect(stockLine({ product: plainHoodie, sizes: ["L"] }, "ur", true)).toBe("✅ *Zara Hoodie* اسٹاک میں ہے (ابھی چیک کیا ہے)۔ بس L سائز کنفرم کرنا باقی ہے۔");
    expect(stockLine({ product: cap, sizes: [] }, "en", true)).toBe("✅ *NY Cap* is in stock (just checked).");
  });

  it("names a colour that nobody recorded, too", () => {
    expect(stockLine({ product: plainHoodie, sizes: ["L"], colour: "black" }, "roman_ur", true)).toBe("✅ *Zara Hoodie* stock mein hai (abhi check kiya hai). Bas L size aur colour (black) confirm karna baqi hai.");
    expect(stockLine({ product: hoodie, sizes: ["L"], colour: "black" }, "en", true)).toBe("✅ *BDG Hoodie*: size L is in stock (just checked). Only the colour (black) is left to confirm.");
    expect(stockLine({ product: hoodie, sizes: ["L", "XXL"], colour: "black" }, "ur", false)).toBe("✅ *BDG Hoodie*: L سائز اسٹاک میں ہے۔ XXL سائز اسٹاک میں نہیں ہے۔ بس رنگ (black) کنفرم کرنا باقی ہے۔");
    expect(stockLine({ product: soldOut, sizes: ["L"], colour: "black" }, "en", true)).toBe("*BDG Hoodie* isn't in stock (just checked).");
    expect([leftToConfirm(["L"], "en", "black"), leftToConfirm(["L", "M"], "roman_ur", "black"), leftToConfirm([], "ur")]).toEqual([
      "Only size L and the colour (black) are left to confirm.",
      "Bas aap ke sizes aur colour (black) confirm karna baqi hain.",
      "",
    ]);
  });

  it("says as plainly what isn't there", () => {
    expect(stockLine({ product: soldOut, sizes: ["L"] }, "roman_ur", true)).toBe("*BDG Hoodie* stock mein nahi hai (abhi check kiya hai).");
    expect(stockLine({ product: hoodie, sizes: ["XXL"] }, "en", true)).toBe("*BDG Hoodie*: size XXL isn't in stock (just checked).");
    expect(stockLine({ product: hoodie, sizes: ["XXL"] }, "ur", false)).toBe("*BDG Hoodie*: XXL سائز اسٹاک میں نہیں ہے۔");
    expect(stockLine({ product: hoodie, sizes: ["L", "XXL"] }, "roman_ur", true)).toBe("✅ *BDG Hoodie*: L size stock mein hai (abhi check kiya hai). XXL size stock mein nahi hai.");
    expect(stockLine({ product: hoodie, sizes: ["L", "XXL"] }, "en", true)).toBe("✅ *BDG Hoodie*: size L is in stock (just checked). Size XXL isn't in stock.");
  });

  it("says how many there are when they want more", () => {
    expect(stockLine({ product: hoodie, sizes: ["L"], quantity: 3 }, "en", true)).toBe("✅ *BDG Hoodie*: size L is in stock (just checked).");
    expect(stockLine({ product: hoodie, sizes: ["L"], quantity: 5 }, "en", true)).toBe("*BDG Hoodie*, size L: only 3 pieces are in stock (just checked).");
    expect(stockLine({ product: lastOne, sizes: ["L"], quantity: 2 }, "roman_ur", true)).toBe("*Zara Hoodie*: sirf 1 piece stock mein hai (abhi check kiya hai). Bas L size confirm karna baqi hai.");
    expect(stockLine({ product: lastOne, sizes: [], quantity: 2 }, "ur", true)).toBe("*Zara Hoodie*: صرف 1 پیس اسٹاک میں ہے (ابھی چیک کیا ہے)۔");
    expect(stockLine({ product: partly, sizes: ["L"], quantity: 4 }, "en", true)).toBe("✅ *BDG Hoodie*: size L is in stock (just checked).");
    expect(stockLine({ product: partly, sizes: ["L"], quantity: 6 }, "en", true)).toBe("*BDG Hoodie*, size L: only 5 pieces are in stock (just checked).");
  });

  it("answers an order for nothing that is left", () => {
    expect(soldOutAnswer([soldOut], "roman_ur", true, true)).toBe("Sorry, *BDG Hoodie* stock mein nahi hai (abhi check kiya hai).");
    expect(soldOutAnswer([soldOut], "en", false, false)).toBe("Sorry, *BDG Hoodie* isn't in stock. Should I show you something else?");
  });

  it("tells the owner how many to look for", () => {
    expect([stockForOwner(hoodie, "L"), stockForOwner(hoodie), stockForOwner(plainHoodie, "L"), stockForOwner(soldOut, "L")]).toEqual(["3 in size L", "12", "3", "0"]);
    expect([piecesLeft(hoodie, "L"), piecesLeft(hoodie, "XXL"), piecesLeft(soldOut)]).toEqual([3, 12, 0]);
  });

  it("reads neither as a question about their size nor as an order that went through", () => {
    for (const language of ["en", "roman_ur", "ur"] as const) {
      const wishes = [{ product: hoodie, sizes: ["L", "XXL"] }, { product: plainHoodie, sizes: ["L"] }, { product: lastOne, sizes: ["L"], quantity: 2 }, { product: soldOut, sizes: [] }];
      const lines = [...wishes.map((wish) => stockLine(wish, language, true)), soldOutAnswer([soldOut], language, true, false), pieceInStock("L", language, true), pieceInStock(null, language, false), leftToConfirm(["L"], language), leftToConfirm(["L", "M"], language, "black")];
      expect(asksSize(lines), language).toBe(false);
      expect(claimsOrderPlaced(lines), language).toBe(false);
      expect(leavesStockOpen(lines), language).toBe(false);
    }
    expect(leftToConfirm(["L", "L"], "en")).toBe("Only size L is left to confirm.");
  });
});

describe("why the team is called in for a size", () => {
  it("is told apart from an exchange, the chart and a piece that may come back", () => {
    for (const reason of ["Asks to check size L of Zara Hoodie", "Asks if size L of Zara Hoodie is available", "Asks about sizes of Zara Hoodie"]) expect(ASKS_SIZE_REASON.test(reason), reason).toBe(true);
    for (const reason of ["Wants to order: Zara Hoodie, size L (check the size)", "Asks to exchange size L for M", "Asks about the size chart", "Asks when size L is back in stock", "Asks if size L is restocked", "Asks if Zara Hoodie comes in black", "Complains: wrong size sent"]) expect(ASKS_SIZE_REASON.test(reason), reason).toBe(false);
  });
});

describe("the team called in for the stock alone", () => {
  it("is told apart from any other question", () => {
    const pieces = [hoodie, plainHoodie];
    for (const reason of ["Asks if Zara Hoodie is available", "Asks to check the stock of BDG hoodies", "Wants to know whether this is still in stock", "Asks about availability of 3 pieces (Zara Hoodie, 44444)"]) expect(asksOnlyStock(reason, pieces), reason).toBe(true);
    for (const reason of [
      "Asks if size L of Zara Hoodie is available", "Asks if Zara Hoodie is available in black", "Asks when Zara Hoodie is back in stock", "Asks for restock of Zara Hoodie", "Asks about delivery and availability of Zara Hoodie",
      "Asks if the Nike Hoodie is available", "Asks about the fabric of Zara Hoodie", "Wants 50 pieces, asks if wholesale stock is available",
    ]) {
      expect(asksOnlyStock(reason, pieces), reason).toBe(false);
    }
  });
});

describe("what the model says about the stock", () => {
  it("is noticed when somebody still has to look", () => {
    for (const said of [
      "Team stock check kar ke isi chat mein aap se confirm karegi.",
      "Main team se stock confirm karwa ke batata hoon.",
      "Team aap ke liye availability check karegi.",
      "Hamari team stock mein check karke aap ko bata degi.",
      "Ye available hai ya nahi, team check kar legi.",
      "Team check karegi ke ye stock mein hai ya nahi.",
      "Team L size ki availability check kar ke batayegi.",
      "Stock ka pata kar ke batate hain.",
      "Availability ke liye team se confirm karna hoga.",
      "Main team se stock pooch kar batata hoon.",
      "I'll ask the team whether it's available.",
      "Our team will check if it's in stock and confirm it here.",
      "Let me check the availability with the team.",
      "I'll confirm whether this one is available.",
      "The team will verify stock and get back to you.",
      "ہماری ٹیم اسٹاک چیک کر کے آپ سے کنفرم کر لے گی۔",
      "ٹیم دستیابی چیک کر کے جواب دے گی۔",
    ]) {
      expect(leavesStockOpen([said]), said).toBe(true);
      expect(leavesStockOpen(["Ji zaroor! " + said + " Shukriya."]), said).toBe(true);
    }
  });

  it("is left alone when it says that the piece is in stock, or speaks of something else", () => {
    for (const said of [
      "Ye stock mein hai, team isi chat mein order confirm karegi.",
      "Ji, stock mein hai! Team aap ka order confirm kar legi.",
      "Stock mein hai. Confirm karna ho to bata dein.",
      "Maine stock check kiya hai, ye available hai.",
      "Stock check kar liya hai, L size available hai.",
      "It's in stock, our team will confirm your order here.",
      "Our team will confirm your order with you, it's in stock.",
      "Our team will confirm the order once it's in stock again.",
      "I checked: it's in stock.",
      "You can check the available sizes on its page.",
      "Feel free to ask if you want to know what else is in stock.",
      "Aap website par stock check kar sakte hain.",
      "Team fabric check kar ke batayegi.",
      "Team payment check kar ke yahin batayegi.",
      "Stock mein hai, bas L size team se confirm karna hoga.",
      "L size team check karke yahin batayegi.",
      "یہ اسٹاک میں ہے، ٹیم آرڈر کنفرم کر لے گی۔",
      "Abhi stock mein nahi hai.",
    ]) {
      expect(leavesStockOpen([said]), said).toBe(false);
      expect(withoutStockCheck([said]), said).toEqual([said]);
    }
  });

  it("goes on without it where the sentence says more, and goes whole where it doesn't", () => {
    for (const [said, left] of [
      ["Ji zaroor! Team stock check kar ke isi chat mein aap se order confirm karegi.", "Ji zaroor! Team isi chat mein aap se order confirm karegi."],
      ["Hamari team stock mein check karke aap ka order confirm kar degi.", "Hamari team aap ka order confirm kar degi."],
      ["Sure! Our team will check the stock and confirm your order here.", "Sure! Our team will confirm your order here."],
      ["Our team will check if it's in stock and confirm your order here.", "Our team will confirm your order here."],
      ["ہماری ٹیم اسٹاک چیک کر کے اسی چیٹ میں آپ سے آرڈر کنفرم کر لے گی۔", "ہماری ٹیم اسی چیٹ میں آپ سے آرڈر کنفرم کر لے گی۔"],
      ["Ji zaroor! Team check karegi ke ye stock mein hai ya nahi.", "Ji zaroor!"],
      ["Good choice! Let me check the availability. Our team will confirm your order here.", "Good choice! Our team will confirm your order here."],
    ] as const) {
      expect(withoutStockCheck([said]), said).toEqual([left]);
    }
    expect(withoutStockCheck(["Team stock check karegi.", "Aur kuch chahiye?"])).toEqual(["Aur kuch chahiye?"]);
  });

  it("goes whole when nobody is called in, with all else the team would do", () => {
    expect(withoutStockCheck(["Ji! Team stock check kar ke isi chat mein batayegi. Aur kuch chahiye?"], false)).toEqual(["Ji! Aur kuch chahiye?"]);
    expect(withoutTeam(["Ji! Main team se pooch kar batata hoon.", "Aur kuch chahiye?", "ٹیم بتا دے گی۔"])).toEqual(["Ji!", "Aur kuch chahiye?"]);
  });
});
