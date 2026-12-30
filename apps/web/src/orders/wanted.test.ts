import { describe, expect, it } from "vitest";
import { productsIn } from "../catalog/words";
import { hoodie, item, kidsTee } from "../agent/test-chat";
import { countsBySize, isSizeOf, quantityOf, sizesIn, sizesSaid, wantedIn, wroteSize } from "./wanted";

const PIECES = ["BDG Hoodie", "Zara Hoodie", "Levi's 511 Black Jeans", "Black and White Polo", "3 Pcs Track Suit"].map((name) => ({ name }));
const read = (reason: string) => wantedIn(reason, (part) => productsIn(part, PIECES))?.map(({ piece, sizes, quantity }) => [piece.name, sizes.join("+"), quantity ?? 1].join(" | ")) ?? null;

describe("wantedIn", () => {
  it.each([
    ["Wants to order: BDG Hoodie, size L", ["BDG Hoodie | L | 1"]],
    ["Wants to order: BDG Hoodie, size L (check the size), in black (check the colour)", ["BDG Hoodie | L | 1"]],
    ["Wants to order: BDG Hoodie, size L; Zara Hoodie, size M, 2 pieces", ["BDG Hoodie | L | 1", "Zara Hoodie | M | 2"]],
    ["Wants to order: BDG Hoodie, size L and Levi's 511 Black Jeans, size 32", ["BDG Hoodie | L | 1", "Levi's 511 Black Jeans | 32 | 1"]],
    ["Wants to order: BDG Hoodie; size L; asks for a discount", ["BDG Hoodie | L | 1"]],
    ["Wants to order: BDG Hoodie, size L; BDG Hoodie, size M", ["BDG Hoodie | L | 1", "BDG Hoodie | M | 1"]],
    ["Wants to order: BDG Hoodie, sizes L and M", ["BDG Hoodie | L+M | 1"]],
    ["Wants to order: Levi's 511 Black Jeans, size 32, 2 pieces", ["Levi's 511 Black Jeans | 32 | 2"]],
    ["Wants to order: Levi's 511 Black Jeans, size 32, 10 pieces", ["Levi's 511 Black Jeans | 32 | 10"]],
    ["Wants to order: Black and White Polo, size M", ["Black and White Polo | M | 1"]],
    // Its name has the number.
    ["Wants to order: 3 Pcs Track Suit, size M", ["3 Pcs Track Suit | M | 1"]],
    ["Wants to order: BDG Hoodie, size 5-6 years", ["BDG Hoodie | 5-6 years | 1"]],
    ["Wants to order: BDG Hoodie", ["BDG Hoodie |  | 1"]],
    ["Wants to order something nice, size L", []],
  ])("%s", (reason, wanted) => expect(read(reason)).toEqual(wanted));

  it.each(["Wants to order: BDG Hoodie, size M or L", "Wants to order: Black and White Polo, size L and Zara Hoodie, size M"])("leaves open what can't be told: %s", (reason) => expect(read(reason)).toBeNull());
});

describe("the sizes in a text", () => {
  it("reads the ones named as a size, never a number of pieces or inches", () => {
    expect(sizesIn("size L, 2 pieces")).toEqual(["L"]);
    expect(sizesIn("size L, 42 in chest")).toEqual(["L"]);
    expect(sizesIn("size 32 and size 34")).toEqual(["32", "34"]);
    expect(sizesIn("in black")).toEqual([]);
  });

  it("counts the sizes a customer names", () => {
    expect(sizesSaid("L aur M dono order kar dein")).toEqual(["L", "M"]);
    expect(sizesSaid("size m order kar dein")).toEqual(["m"]);
    expect(sizesSaid("XL order kar dein, large nahi")).toEqual(["XL", "large"]);
    expect(sizesSaid("H&M wali hoodie L mein order kar dein")).toEqual(["L"]);
    expect(sizesSaid("main le lunga")).toEqual([]);
    expect(sizesSaid("32 aur 34 order kar dein")).toEqual([]);
    expect(sizesSaid("32 aur 34 order kar dein", true)).toEqual(["32", "34"]);
  });

  it("knows whether they ever wrote a size", () => {
    expect(wroteSize("L", ["order kar dein", "large mein"])).toBe(true);
    expect(wroteSize("L", ["ایل سائز"])).toBe(true);
    expect(wroteSize("XL", ["extra large chahiye"])).toBe(true);
    expect(wroteSize("S", ["it's nice"])).toBe(false);
    expect(wroteSize("7-8 years", ["8 saal ka hai"])).toBe(true);
    expect(wroteSize("7-8 years", ["2 saal ka hai"])).toBe(false);
    expect(wroteSize("32", ["chest 42"])).toBe(false);
  });

  it("takes no name for a number of pieces", () => {
    expect(quantityOf("3 piece suit order kar dein", { name: "3 Pcs Track Suit" })).toBeUndefined();
    expect(quantityOf("2 piece order kar dein", { name: "3 Pcs Track Suit" })).toBe(2);
  });
});

describe("a number in an order", () => {
  const shoes = item("77777777-7777-4777-8777-777777777777", "Runner Shoes", "shoes", ["7", "8", "9"]);
  const jordan = item("99999999-9999-4999-8999-999999999999", "Jordan 4 Tee", "t-shirt", ["M", "L"]);

  it("counts pieces, unless it is a size or part of the name", () => {
    expect(quantityOf("2 order kar dein", hoodie)).toBe(2);
    expect(quantityOf("2 order kar dein", shoes)).toBe(2);
    expect(quantityOf("8 order kar dein", shoes)).toBeUndefined();
    expect(quantityOf("8 piece order kar dein", shoes)).toBe(8);
    expect(quantityOf("jordan 4 order kar dein", jordan)).toBeUndefined();
    // The age of the child, perhaps.
    expect(quantityOf("2 order kar dein", kidsTee)).toBeUndefined();
    expect(quantityOf("2 piece order kar dein", kidsTee)).toBe(2);
    // After a numbered list.
    expect(quantityOf("2 order kar dein", hoodie, false)).toBeUndefined();
  });

  it("knows which numbers are a size", () => {
    expect([isSizeOf(shoes, 8), isSizeOf(shoes, 2), isSizeOf({ name: "Tee", variants: [{ size: "7-8 years", normalizedSize: "7-8 YEARS", stockQty: 1 }] }, 8), isSizeOf({ name: "Cap" }, 2)]).toEqual([true, false, true, false]);
  });

  it.each([
    ["2 L aur 1 M order kar dein", { L: 2, M: 1 }], ["L 2, XL 1", { L: 2, XL: 1 }], ["ek L aur ek M", { L: 1, M: 1 }], ["do L aur aik XL bhej dein", { L: 2, XL: 1 }], ["L ki 2 aur M ki 1", { L: 2, M: 1 }], ["2 l aur 1 m", { L: 2, M: 1 }], ["ایک ایل اور دو ایم", { L: 1, M: 2 }],
  ])("goes with its size: %s", (text, counts) => expect(Object.fromEntries(countsBySize(text)!.map(({ size, quantity }) => [size, quantity]))).toEqual(counts));

  it.each(["L aur M", "kar do L aur M", "2 L order kar dein", "L aur M 2 piece", "2 L, 1 M aur XL"])("can't be told apart by size: %s", (text) => expect(countsBySize(text)).toBeNull());
});
