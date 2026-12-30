import { describe, expect, it } from "vitest";
import { asksBesides, decidesToOrder, looseNumbersIn, plainlyOrders, quantityIn, withoutCount } from "./words";

describe("decidesToOrder", () => {
  it.each([
    "order kar dein", "M order kr do", "ye final kardo", "L size mein book kar dein please", "mujhe ye order karna hai", "ye wali le lunga", "le loon gi", "yeh lena hai", "2 piece mangwane hain, order kardein",
    "I'll take it", "I want to order this in L", "place an order", "order this please", "Confirm my order", "آرڈر کر دیں", "یہ لینا ہے", "L size order karna hai, delivery kab tak?", "nahi, L wali order kar dein",
    "order", "Order.", "L order", "order size 32", "ji order", "آرڈر",
    "L mein bhijwa dein", "M bhej do", "ye wali bhijwa dein", "bdg hoodie bhijwa dein", "2 piece bhej dein", "2 hoodies bhej dein", "size 32 bhej dein", "please send it in L", "Ok send me M size", "L parcel kar dein", "ye L mein bhijwani hai",
    "L size bhejdo", "یہ بھجوا دیں", "L سائز بھیج دیں",
  ])("is a decision: %s", (text) => expect(decidesToOrder(text)).toBe(true));

  it.each([
    "order kitne din mein aata hai?", "order kaise karna hai?", "how do I order this?", "mera order kahan hai?", "nahi lena hai", "order mat karna", "agar order kar dun to kab milega?", "L hai?", "price?", "baad mein order karunga",
    "bulk order ka rate?", "آرڈر کیسے کرنا ہے؟", "hoodie dikhao", "order?", "in order to see", "sale ga kab?", "order status", "kya order kar sakta hoon",
    "pic bhej dein", "L mein pics bhej dein", "link bhej do", "account number bhejo", "ye bhej dein", "bhej dein", "hoodies bhej do", "L mein hoodies bhej dein", "L mein koi bhej dein", "ye wali ki photo bhijwa dein", "size chart send karein",
    "send pics of L", "send me the details", "House 32 mein bhej dein", "jab L aaye to bhej dein", "payment bhej di hai", "2 pics bhej dein", "do you deliver in Lahore?", "2 hoodies ki pics bhej dein", "L ki تصویر بھیج دیں",
  ])("only asks, or isn't one: %s", (text) => expect(decidesToOrder(text)).toBe(false));
});

describe("plainlyOrders", () => {
  it.each(["L order kar dein, delivery kab tak?", "ye le lunga. exchange ho sakta hai?", "L mein bhijwa dein\ndelivery kitne din?", "order"])("orders, whatever else they ask: %s", (text) => expect(plainlyOrders(text)).toBe(true));
  it.each(["L order kar dun to kab milega?", "order kar dein?", "L order kar dein lekin pehle pic dikhayein", "delivery kab tak?"])("isn't sure yet: %s", (text) => expect(plainlyOrders(text)).toBe(false));
});

describe("asksBesides", () => {
  it.each(["L order kar dein, delivery kab tak?", "le lunga lekin kuch kam karein", "order karna hai, exchange ho sakta hai", "کیا یہ اصلی ہے"])("asks something too: %s", (text) => expect(asksBesides(text)).toBe(true));
  it.each(["L order kar dein", "ye final kar dein bhai", "I'll take it in M please", "آرڈر کر دیں", "2 piece, L aur M"])("nothing else: %s", (text) => expect(asksBesides(text)).toBe(false));
});

describe("quantityIn", () => {
  it.each([
    ["2 piece order kar dein", 2], ["do pcs chahiye", 2], ["L x3", 3], ["3x L", 3], ["2 hoodies bhej dein", 2], ["qty: 4", 4], ["ایک پیس", 1], ["teen piece", 3], ["۲ پیس", 2],
  ])("%s", (text, number) => expect(quantityIn(text)).toBe(number));
  it.each([
    ["2 order kar dein", 2], ["bdg hoodie L 2 order kar dein", 2], ["bdg hoodie L order kar dein 2", 2], ["2 L order kar dein", 2], ["mujhe do chahiye L order kar dein", 2], ["do order kar do", 2], ["teen order kar dein L", 3], ["3 le lunga", 3],
    ["L ki 2 bhej dein", 2], ["L size mein 2 bhijwa dein", 2], ["L size 2 chahiye", 2], ["32 waist 2 order kar dein", 2], ["2 order kar dein 32 size", 2], ["I want to order 2 in L", 2], ["order 2 in size L please", 2], ["I'll take 2", 2],
    ["mujhe 2 bdg hoodies L size mein order karni hain", 2], ["do caps order kar dein", 2], ["2 hoodie order kar dein", 2], ["دو آرڈر کر دیں", 2], ["۳ چاہیے", 3], ["12 order kar dein", 12], ["ek L order kar dein", 1],
  ])("counts a bare number: %s", (text, number) => {
    expect(quantityIn(text)).toBe(number);
    expect(quantityIn(text, false)).toBeUndefined();
  });

  it.each([
    "2xl order kar dein", "2 xl order kar dein", "order kar do", "ye L order kar do", "bhej do order", "kar do caps wala order", "32 jeans", "size 40", "size 32 order kar dein", "32 order kar dein", "size 8 order kar dein", "L kar do", "chest 42 order kar dein",
    "no 2 order kar dein", "number 3 wali order kar dein", "2 wali order kar dein", "pehle do order kar dein", "mujhe 2 din mein chahiye", "10 baje bhej dein", "House 5 order kar dein", "phase 5 bhej dein", "order 1001 cancel kar dein", "Rs 5 kam kar dein", "levis 511 order kar dein",
  ])("says no number: %s", (text) => expect(quantityIn(text)).toBeUndefined());

  it("still counts pieces said with their word", () => expect(quantityIn("order kar do piece ache hain")).toBe(2));

  it("knows more than ten as well, which are for the team", () => {
    const counted: [string, number][] = [["mujhe 20 bdg hoodies chahiye L size order karni hain", 20], ["order 12 bdg hoodies L", 12], ["order 2 bdg hoodies L", 2], ["50 t shirts chahiye", 50], ["ny cap 50 order kar dein", 50]];
    for (const [text, number] of counted) expect(quantityIn(text), text).toBe(number);
    const none = ["32 jeans chahiye", "14 August shirts", "12 saal ke bachay ki shirts", "42 chest hoodies", "50 percent off shirts", "2025 hoodies", "size 16 shirts", "24 hours mein hoodie mil jaye gi?"];
    for (const text of none) expect(quantityIn(text), text).toBeUndefined();
  });
});

describe("withoutCount", () => {
  it.each([["32 waist 2 order kar dein", "32 waist order kar dein"], ["2 order kar dein 32 size", "order kar dein 32 size"], ["L order kar dein", "L order kar dein"], ["2 bdg hoodies order kar dein", "bdg hoodies order kar dein"]])("%s", (text, left) => expect(withoutCount(text)).toBe(left));
});

describe("looseNumbersIn", () => {
  it.each([["ek mere liye ek bhai ke liye L order kar dein", [2]], ["2no order kar dein L size", [2]], ["dono order kar dein", [2]], ["3 mere office ke liye", [3]]])("%s", (text, numbers) => expect(looseNumbersIn(text)).toEqual(numbers));
  it.each(["L order kar dein", "order kar dein, 2 din mein chahiye", "3 baje tak bhej dein", "ek L order kar dein", "no 2 order kar dein", "size 8 order kar dein", "House 5 Street 2 order kar dein", "2 xl order kar dein", "2500 wali order kar dein"])("none in: %s", (text) =>
    expect(looseNumbersIn(text)).toEqual([]));
});
