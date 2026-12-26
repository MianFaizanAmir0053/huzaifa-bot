import { describe, expect, it } from "vitest";
import { asksForNumber, inPlace, onlyNumbers, picksFrom, pricedAt, withoutNumbers, withoutPlace } from "./places";
import { item } from "./test-chat";

const [first, second, third] = ["BDG Hoodie", "Gap Hoodie", "Nike Hoodie"].map((name, index) => ({ ...item(`${index + 1}`.repeat(8), name, "hoodie", ["M"]), pricePkr: 1000 * (index + 2) }));
const shown = [first!, second!, third!];
const names = (words: string, numbered: boolean) => inPlace(words, shown, numbered).map((product) => product.name.split(" ")[0]);

describe("which of the pieces just shown a message means", () => {
  it.each([
    ["pehli wali", ["BDG"]], ["doosri wali ki price?", ["Gap"]], ["third one please", ["Nike"]], ["last wali", ["Nike"]], ["pehli aur teesri", ["BDG", "Nike"]],
    ["دوسری والی", ["Gap"]], ["2 wali", ["Gap"]],
    // A time, not a place.
    ["pehli baar order kar raha hoon", []],
  ])("by its place, after any cards: %j", (words, meant) => {
    expect(names(words, false)).toEqual(meant);
    expect(names(words, true)).toEqual(meant);
  });

  it.each([
    ["2", ["Gap"]], ["2.", ["Gap"]], ["#3", ["Nike"]], ["no 2", ["Gap"]], ["number 2 ki price", ["Gap"]], ["option 1", ["BDG"]], ["1 aur 3", ["BDG", "Nike"]], ["1, 3 ki pic", ["BDG", "Nike"]],
    ["2 mein L hai?", ["Gap"]], ["2 L", ["Gap"]], ["3 size 32", ["Nike"]], ["2 ka colour?", ["Gap"]], ["۲", ["Gap"]], ["2 نمبر", ["Gap"]],
    // How many, a size, a time, a price, an age, or a place the list doesn't have.
    ["2 chahiye", []], ["mujhe 2 hoodies chahiye", []], ["size 2", []], ["2 din mein mil jayega?", []], ["1 ya 2 din mein?", []], ["2,500 ki hai?", []], ["42", []], ["2-3 saal", []], ["5", []],
  ])("by its number, only after a numbered list: %j", (words, meant) => {
    expect(names(words, true)).toEqual(meant);
    expect(names(words, false)).toEqual([]);
  });

  it("keeps the rest of the message for what they ask of it", () => {
    expect(withoutNumbers("2 mein L hai?")).toBe("L hai?");
    expect(withoutNumbers("1 aur 3 ki price")).toBe("ki price");
    expect(withoutNumbers("size 32 hai?")).toBe("size 32 hai?");
    expect(["2", "no 2", "1 aur 3", "2 L"].map(onlyNumbers)).toEqual([true, true, true, true]);
    expect(["2 ki price?", "L", "ok"].map(onlyNumbers)).toEqual([false, false, false]);
  });

  it("knows a piece by its price", () => {
    expect(pricedAt("3000 wali", shown)).toEqual([second]);
    expect(pricedAt("3,000 rs wali", shown)).toEqual([second]);
    for (const words of ["3000", "Rs 3,000", "3000/-", "3000 wli", "۳۰۰۰ والی"]) expect(pricedAt(words, shown), words).toEqual([second]);
    expect(pricedAt("3000 tak", shown)).toEqual([]);
  });
});

describe("the rest of a message that names a piece by its place", () => {
  it("has its size and the like, not the place", () => {
    for (const [words, rest] of [["doosri wali L mein", "wali L mein"], ["2", ""], ["2 L", "L"], ["no 2 mein XL hai?", "mein XL hai?"], ["دوسری والی L", "والی L"], ["hoodie L", "hoodie L"]] as const) expect(withoutPlace(words), words).toBe(rest);
  });
});

describe("a plain number", () => {
  it("picks from a list only where the list has one, and when it is all they say", () => {
    expect(picksFrom("2", 3)).toBe(true);
    expect(picksFrom("no 3 L", 3)).toBe(true);
    expect(picksFrom("8", 3)).toBe(false);
    expect(picksFrom("2 saal", 3)).toBe(false);
    expect(picksFrom("2", 0)).toBe(false);
  });

  it.each([
    ["Bachay ki age kya hai?", true], ["What age is it for?", true], ["Kitne pieces chahiye?", true], ["بچے کی عمر کیا ہے؟", true],
    // Which piece, first.
    ["Kaunsa pasand aya? Size ya bachay ki age bhi bata dein.", false], ["Which one do you like? Tell me the size or the child's age too.", false], ["کون سا پسند آیا؟ سائز یا بچے کی عمر بھی بتا دیں۔", false],
    ["Kaunsa size chahiye?", false], ["Kids collection dekhein: https://shop.example.pk/?age=kids", false],
  ])("answers %j: %s", (words, number) => {
    expect(asksForNumber(words)).toBe(number);
  });
});
