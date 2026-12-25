import { describe, expect, it } from "vitest";
import type { CatalogItem } from "../catalog/search";
import { normalizeSize } from "../catalog/admin/validation";
import { ageSize, choiceFor, fitsAge, guideBlocks, isSize, sizeName, sizePicker, sizesOffered, sizeToOpen } from "./sizes";

const GUIDE = `Shirts, t-shirts, hoodies and jackets (body measurements)
S: chest 35-37 in (89-94 cm), waist 28-31 in (71-79 cm), sleeve 32-33 in
M: chest 38-40 in (96.5-101.5 cm), waist 32-34 in (81-86 cm), sleeve 33-34 in
L: chest 41-43 in (104-109 cm), waist 35-37 in (89-94 cm), sleeve 34-35 in
XL: chest 44-46 in (112-117 cm), waist 38-40 in (96.5-101.5 cm), sleeve 35-36 in
XXL: chest 47-49 in (119-124.5 cm), waist 41-44 in (104-112 cm), sleeve 36-37 in`;

function picker(name: string, category: string, stock: Record<string, number>, guide = GUIDE) {
  const variants = Object.entries(stock).map(([size, stockQty]) => ({ size, normalizedSize: normalizeSize(size), stockQty }));
  const item: CatalogItem = { id: name, sku: "X1", name, category, description: "", color: null, material: null, styleTags: [], aliases: [], pricePkr: 1, createdAt: "", variants, imagePaths: [], aiText: "" };
  return sizePicker(item, guide);
}
const labels = (found: ReturnType<typeof picker>) => found?.choices.map((choice) => choice.label);

describe("the sizes to pick from", () => {
  it("are the recorded ones, smallest first, with what's sold out or nearly gone and the guide's chest", () => {
    expect(picker("BDG Hoodie", "hoodie", { XL: 9, S: 2, M: 0, L: 5, XXXL: 3 })).toEqual({
      kind: "letter",
      measure: "chest",
      choices: [
        { label: "S", value: "S", state: "low", inches: "35-37" },
        { label: "M", value: "M", state: "gone", inches: "38-40" },
        { label: "L", value: "L", state: "in", inches: "41-43" },
        { label: "XL", value: "XL", state: "in", inches: "44-46" },
        { label: "XXXL", value: "XXXL", state: "in", inches: null },
      ],
    });
    expect(picker("Levi's 511 Black Jeans", "jeans", { 32: 5, 30: 0, 40: 1 })).toMatchObject({ kind: "waist", measure: null, choices: [{ label: "30", state: "gone" }, { label: "32", state: "in" }, { label: "40", state: "low" }] });
    expect(picker("BDG Hoodie", "hoodie", { S: 5 }, "")).toMatchObject({ measure: null, choices: [{ label: "S", inches: null }] });
  });

  it("are the usual ones for its kind when none are recorded, for the team to check", () => {
    const hoodie = picker("Zara Hoodie", "hoodie", { "Ask us": 6 });
    expect(labels(hoodie)).toEqual(["S", "M", "L", "XL", "XXL", "XXXL"]);
    expect(hoodie?.choices.every((choice) => choice.state === "check")).toBe(true);
    expect(hoodie?.choices[2]?.inches).toBe("41-43");
    for (const category of ["jeans", "pants", "cargo trouser", "belt"]) expect(labels(picker("Export Mix", category, { "Ask us": 6 })), category).toEqual(["28", "30", "32", "34", "36", "38", "40", "42"]);
    // Joggers come in letters, with the guide's waist.
    expect(picker("Adidas Trouser", "trouser", { "Ask us": 6 })).toMatchObject({ kind: "letter", measure: "waist", choices: [{ label: "S", inches: "28-31" }, {}, { label: "L", inches: "35-37" }, {}, {}, { label: "XXXL", inches: null }] });
    expect(labels(picker("Kids Guess Jeans", "jeans", { "Ask us": 6 }))?.slice(0, 3)).toEqual(["1-2 years", "3-4 years", "5-6 years"]);
    expect(picker("Kids Guess Jeans", "jeans", { "Ask us": 6 })?.kind).toBe("age");
  });

  it("are found by a waist in inches for trousers that come in letters", () => {
    const trouser = picker("Adidas Trouser", "trouser", { "Ask us": 6 })!;
    expect(["28", "32", "34", "41", "50"].map((waist) => choiceFor(trouser, waist)?.label)).toEqual(["S", "M", "M", "XXL", undefined]);
    // Never for uppers, whose inches are the chest, nor between the waists jeans come in.
    expect(choiceFor(picker("Zara Hoodie", "hoodie", { "Ask us": 6 })!, "42")).toBeUndefined();
    expect(choiceFor(picker("Levi's Jeans", "jeans", { "Ask us": 6 })!, "33")).toBeUndefined();
  });

  it("are none for a piece that comes in one size", () => {
    expect(picker("Ralph Lauren Cap", "cap", { "Ask us": 6 })).toBeNull();
    expect(picker("Boss Socks", "socks", { "Ask us": 6 })).toBeNull();
    expect(picker("Silk Shawl", "shawl", { "Free Size": 3 })).toBeNull();
    expect(picker("Zara Hoodie", "hoodie", { "Ask us": 0 })).toBeNull();
  });

  it("leave a size recorded as sold out open when there are more pieces of unknown size", () => {
    const mixed = picker("BDG Hoodie", "hoodie", { S: 0, M: 5, "Ask us": 4 });
    expect(mixed?.choices.slice(0, 3).map((choice) => `${choice.label} ${choice.state}`)).toEqual(["S check", "M in", "L check"]);
  });

  it("are found by how a link or a customer writes them", () => {
    const hoodie = picker("Zara Hoodie", "hoodie", { "Ask us": 6 })!;
    expect(["l", "2XL", "large", " xl "].map((size) => choiceFor(hoodie, size)?.label)).toEqual(["L", "XXL", "L", "XL"]);
    expect(choiceFor(hoodie, "32")).toBeUndefined();
    expect(choiceFor(hoodie, "")).toBeUndefined();
    const kids = picker("Kids Guess Jeans", "jeans", { "Ask us": 6 })!;
    expect(["5-6-years", "5-6Y", "5-6 years"].map((size) => choiceFor(kids, size)?.value)).toEqual(["5-6-years", "5-6-years", "5-6-years"]);
    expect(choiceFor(picker("Kids Guess Jeans", "jeans", { "18 months": 1, "8Y": 2 })!, "18-months")?.label).toBe("18 months");
  });
});

describe("a child's age", () => {
  const piece = (name: string, stock: Record<string, number>): CatalogItem => ({
    id: name, sku: "X1", name, category: "jeans", description: "", color: null, material: null, styleTags: [], aliases: [], pricePkr: 1, createdAt: "", imagePaths: [], aiText: "",
    variants: Object.entries(stock).map(([size, stockQty]) => ({ size, normalizedSize: normalizeSize(size), stockQty })),
  });

  it("is the size that covers it, the larger one where two meet, and one that isn't sold out", () => {
    const usual = picker("Boys Jeans", "jeans", { "Ask us": 3 })!;
    for (const size of ["8", ageSize(8), "7-8Y", "7-8-years"]) expect(choiceFor(usual, size)?.label, size).toBe("7-8 years");
    // 1-2 years is not twelve.
    expect(choiceFor(usual, "12Y")?.label).toBe("11-12 years");
    expect(choiceFor(usual, "1-2Y")?.label).toBe("1-2 years");
    expect(choiceFor(usual, "17")).toBeUndefined();
    const recorded = picker("Kids Tee", "t-shirt", { "8-9Y": 3, "9-10Y": 3, "10-11Y": 0 })!;
    expect(choiceFor(recorded, "9")?.label).toBe("9-10Y");
    expect(choiceFor(recorded, "10")?.label).toBe("9-10Y");
    expect(choiceFor(recorded, "11")).toMatchObject({ label: "10-11Y", state: "gone" });
  });

  it("tells what comes in it, what doesn't, and what nobody recorded", () => {
    const jeans = piece("Ted Baker Jeans", { "8Y": 2, "10Y": 0, "12Y": 1 });
    expect([8, 10, 9, 12].map((age) => fitsAge(jeans, age))).toEqual([true, false, false, true]);
    expect(fitsAge(piece("Kids Tee", { "18 months": 2, "2-3Y": 1 }), 1)).toBe(true);
    expect(fitsAge(piece("Boys Jeans", { "Ask us": 3 }), 8)).toBeNull();
    // An infant's or a toddler's piece is none for a child of eight, and its page offers no such age.
    expect([3, 8].map((age) => fitsAge(piece("Toddler Jeans", { "Ask us": 3 }), age))).toEqual([null, false]);
    expect(labels(picker("Toddler Jeans", "jeans", { "Ask us": 3 }))).toEqual(["1-2 years", "3-4 years"]);
    // By letters, nobody can tell.
    expect(fitsAge(piece("Kids Jeans", { S: 3, M: 3 }), 8)).toBeNull();
  });
});

describe("the sizes a piece is found by", () => {
  const piece = (name: string, category: string, stock: Record<string, number>): CatalogItem => ({
    id: name, sku: "X1", name, category, description: "", color: null, material: null, styleTags: [], aliases: [], pricePkr: 1, createdAt: "", imagePaths: [], aiText: "",
    variants: Object.entries(stock).map(([size, stockQty]) => ({ size, normalizedSize: normalizeSize(size), stockQty })),
  });
  const offered = (item: CatalogItem) => [...sizesOffered(item)].map(([size, state]) => `${size} ${state}`);

  it("are those in stock, and the usual ones while nobody recorded them", () => {
    expect(offered(piece("BDG Hoodie", "hoodie", { M: 0, L: 5, "2XL": 1 }))).toEqual(["L in", "XXL in"]);
    expect(offered(piece("BDG Hoodie", "hoodie", { L: 5, "Ask us": 3 }))).toEqual(["S check", "M check", "L in", "XL check", "XXL check", "XXXL check"]);
    expect(offered(piece("Export Jeans", "jeans", { "Ask us": 3 }))[0]).toBe("28 check");
    expect(offered(piece("Boss Socks", "socks", { "Ask us": 3 }))).toEqual([]);
  });

  it("are a child's ages, each one a size covers", () => {
    expect(offered(piece("Kids Tee", "t-shirt", { "7-8Y": 2, "8-9Y": 0, "18 months": 1 })).sort()).toEqual(["1Y in", "7Y in", "8Y in"]);
    expect(offered(piece("Kids Tee", "t-shirt", { "Ask us": 2 }))).toHaveLength(16);
    // A child's piece in letters, or by the waist.
    expect(offered(piece("Kids Tee", "t-shirt", { S: 2 }))).toEqual(["S in"]);
    expect(offered(piece("Kids Jeans", "jeans", { 24: 2 }))).toEqual(["24 in"]);
  });

  it("open its page with that size picked, unless it's sold out there", () => {
    const hoodie = piece("BDG Hoodie", "hoodie", { M: 0, L: 5 });
    expect(["L", "M", "XL", null].map((size) => sizeToOpen(hoodie, size))).toEqual(["L", null, null, null]);
    expect(sizeToOpen(piece("Kids Tee", "t-shirt", { "7-8Y": 2 }), "8Y")).toBe("8Y");
    expect(sizeToOpen(piece("Boss Socks", "socks", { "Ask us": 3 }), "L")).toBeNull();
  });

  it("have names, and match however the shop wrote them", () => {
    expect(["L", "32", "8Y", "7/8Y"].map(sizeName)).toEqual(["Size L", "Size 32", "Age 8", "Age 7-8"]);
    expect([isSize("2XL", "XXL"), isSize("7-8Y", "8Y"), isSize("9-10Y", "8Y"), isSize("L", "XL")]).toEqual([true, true, false, false]);
  });
});

describe("guideBlocks", () => {
  it("makes a table of the sizes and keeps the line above it", () => {
    const [title, table, ...rest] = guideBlocks(GUIDE);
    expect(rest).toEqual([]);
    expect(title).toEqual({ text: "Shirts, t-shirts, hoodies and jackets (body measurements)" });
    expect(table).toMatchObject({ columns: ["Chest", "Waist", "Sleeve"] });
    const rows = "rows" in table! ? table.rows : [];
    expect(rows.map((row) => row.size)).toEqual(["S", "M", "L", "XL", "XXL"]);
    expect(rows[1]!.cells).toEqual([{ inches: "38-40", cm: "96.5-101.5" }, { inches: "32-34", cm: "81-86" }, { inches: "33-34", cm: null }]);
  });

  it("starts a new table where the measurements change", () => {
    const blocks = guideBlocks("Tops\nS: chest 35-37 in\nM: chest 38-40 in\n\nTrousers\r\n30: waist 30 inches, length 40 in\n32: waist 32 inches, length 41 in");
    expect(blocks.map((block) => ("rows" in block ? `${block.columns}: ${block.rows.map((row) => row.size)}` : block.text))).toEqual(["Tops", "Chest: S,M", "Trousers", "Waist,Length: 30,32"]);
  });

  it("shows anything else as it was written", () => {
    const note = "Note: measure over a t-shirt, not a jacket.\nS: small\nM: chest 38 in, runs loose";
    expect(guideBlocks(note)).toEqual([{ text: note }]);
    expect(guideBlocks(" \n")).toEqual([]);
  });
});
