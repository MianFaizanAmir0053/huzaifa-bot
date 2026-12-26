import { describe, expect, it } from "vitest";
import type { CatalogItem } from "../catalog/search";
import { normalizeSize } from "../catalog/admin/validation";
import { fitsText } from "./chat";
import { ageSize, chartOf, chestSizes, choiceFor, fitsAge, guideBlocks, guideFor, isSize, sizeName, sizePicker, sizesOffered, sizeToOpen } from "./sizes";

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
const measured = (found: ReturnType<typeof picker>) => found?.choices.map((choice) => `${choice.label}: ${fitsText(choice.measures)}`);

const measures = (chest: string, waist: string, sleeve: string) => [{ name: "Chest", inches: chest }, { name: "Waist", inches: waist }, { name: "Sleeve", inches: sleeve }];

describe("the sizes to pick from", () => {
  it("are the recorded ones, smallest first, with what's sold out or nearly gone and what the guide says they measure", () => {
    expect(picker("BDG Hoodie", "hoodie", { XL: 9, S: 2, M: 0, L: 5, XXXL: 3 })).toEqual({
      kind: "letter",
      measure: "chest",
      columns: ["Chest", "Waist", "Sleeve"],
      choices: [
        { label: "S", value: "S", state: "low", measures: measures("35-37", "28-31", "32-33") },
        { label: "M", value: "M", state: "gone", measures: measures("38-40", "32-34", "33-34") },
        { label: "L", value: "L", state: "in", measures: measures("41-43", "35-37", "34-35") },
        { label: "XL", value: "XL", state: "in", measures: measures("44-46", "38-40", "35-36") },
        { label: "XXXL", value: "XXXL", state: "in", measures: [] },
      ],
    });
    expect(picker("Levi's 511 Black Jeans", "jeans", { 32: 5, 30: 0, 40: 1 })).toMatchObject({ kind: "waist", measure: "waist", columns: [], choices: [{ label: "30", state: "gone" }, { label: "32", state: "in" }, { label: "40", state: "low" }] });
    expect(picker("BDG Hoodie", "hoodie", { S: 5 }, "")).toMatchObject({ measure: null, columns: [], choices: [{ label: "S", measures: [] }] });
  });

  it("are the usual ones for its kind when none are recorded, for the team to check", () => {
    const hoodie = picker("Zara Hoodie", "hoodie", { "Ask us": 6 });
    expect(labels(hoodie)).toEqual(["S", "M", "L", "XL", "XXL", "XXXL"]);
    // Also the guide's own.
    expect(labels(picker("Zara Hoodie", "hoodie", { "Ask us": 6 }, `XS: chest 32-34 in\n${GUIDE}`))?.[0]).toBe("XS");
    expect(hoodie?.choices.every((choice) => choice.state === "check")).toBe(true);
    expect(measured(hoodie)?.[2]).toBe("L: chest 41-43 in, waist 35-37 in, sleeve 34-35 in");
    for (const category of ["jeans", "pants", "cargo trouser", "belt"]) expect(labels(picker("Export Mix", category, { "Ask us": 6 })), category).toEqual(["28", "30", "32", "34", "36", "38", "40", "42"]);
    // Joggers come in letters, with the guide's waist.
    expect(picker("Adidas Trouser", "trouser", { "Ask us": 6 })).toMatchObject({ kind: "letter", measure: "waist", columns: ["Waist"] });
    expect(measured(picker("Adidas Trouser", "trouser", { "Ask us": 6 }))).toEqual(["S: waist 28-31 in", "M: waist 32-34 in", "L: waist 35-37 in", "XL: waist 38-40 in", "XXL: waist 41-44 in", "XXXL: "]);
    expect(labels(picker("Kids Guess Jeans", "jeans", { "Ask us": 6 }))?.slice(0, 3)).toEqual(["1-2 years", "3-4 years", "5-6 years"]);
    expect(picker("Kids Guess Jeans", "jeans", { "Ask us": 6 })?.kind).toBe("age");
  });

  it("measure what the shop's own chart for trousers says, once there is one", () => {
    const own = `${GUIDE}\n\nJeans and trousers\n32: waist 32, hip 40, length 41\n34: waist 34 in, hip 42 in, length 41 in\n44: waist 44, hip 52, length 42\nM: waist 31-33 in, hip 39-41 in, length 40 in`;
    const jeans = picker("Levi's 511 Jeans", "jeans", { "Ask us": 3 }, own);
    expect(jeans).toMatchObject({ measure: "waist", columns: ["Waist", "Hip", "Length"] });
    expect(labels(jeans)).toEqual(["28", "30", "32", "34", "36", "38", "40", "42", "44"]);
    expect(measured(jeans)?.slice(1, 4)).toEqual(["30: waist 30 in", "32: waist 32 in, hip 40 in, length 41 in", "34: waist 34 in, hip 42 in, length 41 in"]);
    expect(measured(picker("Adidas Trouser", "trouser", { M: 6, L: 2 }, own))).toEqual(["M: waist 31-33 in, hip 39-41 in, length 40 in", "L: "]);
    // Uppers keep theirs, and a cap has none.
    expect(measured(picker("BDG Hoodie", "hoodie", { M: 6 }, own))).toEqual(["M: chest 38-40 in, waist 32-34 in, sleeve 33-34 in"]);
    expect(measured(picker("NY Cap", "cap", { M: 6 }, own))).toEqual(["M: "]);
  });

  it("measure what the guide says of a child's age, never an adult's size", () => {
    const own = `${GUIDE}\nKids\n7-8 years: chest 26-27 in, length 20 in`;
    expect(measured(picker("Kids Tee", "t-shirt", { "7-8Y": 2, "9-10Y": 2 }, own))).toEqual(["7-8Y: chest 26-27 in, length 20 in", "9-10Y: "]);
    expect(measured(picker("Kids Tee", "t-shirt", { S: 2 }))).toEqual(["S: "]);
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

describe("the chart a size is picked from", () => {
  const piece = (name: string, category: string, size: string): CatalogItem => ({
    id: name, sku: "X1", name, category, description: "", color: null, material: null, styleTags: [], aliases: [], pricePkr: 1, createdAt: "", imagePaths: [], aiText: "",
    variants: [{ size, normalizedSize: normalizeSize(size), stockQty: 2 }],
  });
  const sizesIn = (chart: ReturnType<typeof chartOf>) => chart && `${chart.columns}: ${chart.rows.map(({ size }) => size)}`;

  it("has every size of the guide, for uppers and for trousers in letters", () => {
    expect(sizesIn(chartOf(piece("BDG Hoodie", "hoodie", "L"), GUIDE))).toBe("Chest,Waist,Sleeve: S,M,L,XL,XXL");
    expect(sizesIn(chartOf(piece("Adidas Trouser", "trouser", "L"), GUIDE))).toBe("Waist: S,M,L,XL,XXL");
  });

  // The shop's own guide: shirts go by the chest alone, trousers have a chart of their own.
  const TWO = `Shirts and hoodies\nS: chest 35-37 in (89-94 cm)\nM: chest 38-40 in (96.5-101.5 cm)\n\nTrousers and shorts\nS: waist 28-31 in\nM: waist 32-34 in`;
  const hoodie = piece("BDG Hoodie", "hoodie", "M");
  const trouser = piece("Adidas Trouser", "trouser", "M");

  it("has one measurement when the guide does: the chest of a shirt, the waist of a trouser", () => {
    expect(sizesIn(chartOf(hoodie, TWO))).toBe("Chest: S,M");
    expect(sizesIn(chartOf(trouser, TWO))).toBe("Waist: S,M");
    expect(sizePicker(hoodie, TWO)).toMatchObject({ measure: "chest", columns: ["Chest"], choices: [{ label: "M", measures: [{ name: "Chest", inches: "38-40" }] }] });
    expect(choiceFor(sizePicker(trouser, TWO)!, "33")?.label).toBe("M");
  });

  it("is all a piece's page shows of the guide, with its heading and the shop's other words", () => {
    const shown = (items: CatalogItem[], guide: string) => guideFor(items, guide).map((block) => ("rows" in block ? `[${block.columns}]` : block.text));
    expect(shown([hoodie], TWO)).toEqual(["Shirts and hoodies", "[Chest]"]);
    expect(shown([trouser], TWO)).toEqual(["Trousers and shorts", "[Waist]"]);
    expect(shown([hoodie, trouser], TWO)).toEqual(["Shirts and hoodies", "[Chest]", "Trousers and shorts", "[Waist]"]);
    expect(shown([hoodie], TWO.replace("\n\nTrousers", "\nMeasure over a t-shirt.\n\nTrousers"))).toEqual(["Shirts and hoodies", "[Chest]", "Measure over a t-shirt."]);
    // Jeans by number and a cap have no chart in it.
    expect(shown([piece("Levi's 511 Jeans", "jeans", "32"), piece("NY Cap", "cap", "Free size")], TWO)).toEqual([]);
    expect(shown([hoodie], "All our kurtas are true to size.")).toEqual(["All our kurtas are true to size."]);
    expect(shown([hoodie], "")).toEqual([]);
  });

  it("gives the size for a chest, and whether the piece comes in it", () => {
    expect(chestSizes(sizePicker(hoodie, TWO)!, TWO)).toEqual([{ size: "S", min: 35, max: 37, value: null }, { size: "M", min: 38, max: 40, value: "M" }]);
    for (const item of [trouser, piece("Kids Hoodie", "hoodie", "8Y")]) expect(chestSizes(sizePicker(item, TWO)!, TWO), item.name).toEqual([]);
    expect(chestSizes(sizePicker(hoodie, "")!, "")).toEqual([]);
  });

  it("is none for jeans by number, a child's piece, a cap, or a shop without a guide", () => {
    for (const [item, guide] of [[piece("Levi's 511 Jeans", "jeans", "32"), GUIDE], [piece("Kids Hoodie", "hoodie", "8Y"), GUIDE], [piece("NY Cap", "cap", "Free size"), GUIDE], [piece("BDG Hoodie", "hoodie", "L"), "All true to size."]] as const) {
      expect(chartOf(item, guide), item.name).toBeNull();
    }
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

  it("takes a size's plain numbers for inches", () => {
    expect(guideBlocks("32: waist 32, hip 40\nM – chest 40\nL: chest: 41–43, waist 104")).toEqual([
      { columns: ["Waist", "Hip"], rows: [{ size: "32", cells: [{ inches: "32", cm: null }, { inches: "40", cm: null }] }] },
      { text: "M – chest 40\nL: chest: 41–43, waist 104" },
    ]);
    expect(guideBlocks("Delivery: days 3")).toEqual([{ text: "Delivery: days 3" }]);
  });

  it("shows anything else as it was written", () => {
    const note = "Note: measure over a t-shirt, not a jacket.\nS: small\nM: chest 38 in, runs loose";
    expect(guideBlocks(note)).toEqual([{ text: note }]);
    expect(guideBlocks(" \n")).toEqual([]);
  });
});
