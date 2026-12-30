import { describe, expect, it } from "vitest";
import type { CatalogItem } from "../catalog/search";
import { deliveryFeeFor, fromRow, fullAddress, lineFor, missingDetails, needsSizeCheck, NO_DETAILS, noteWith, orderFingerprint, toRows, wishesIn, withLines, type OrderLine, type SavedLine } from "./order";

const item = (id: string, category: string, name: string, sizes: [string, number][]): CatalogItem => ({
  id, sku: id.toUpperCase(), name, description: "", category, color: null, material: null, styleTags: [], aliases: [], pricePkr: 2_500, createdAt: "", imagePaths: [], aiText: "",
  variants: sizes.map(([size, stockQty]) => ({ size, normalizedSize: size.replace(/\s+/g, "").toUpperCase(), stockQty })),
});
const hoodie = item("h1", "Hoodies", "BDG Hoodie", [["M", 1], ["L", 4], ["XL", 0]]);
const unrecorded = item("h2", "Hoodies", "Broolykn Hoodie", [["Ask us", 7]]);
const jeans = item("j1", "Jeans", "Zara Jeans", [["32", 2], ["34", 0]]);
const cap = item("c1", "Caps", "Nike Cap", [["Ask us", 3]]);
const kids = item("k1", "Kids Shirts", "Kids Shirt", [["5-6 years", 2]]);

const line = (productId: string, size: string | null, variant: string, quantity = 1): OrderLine => ({ productId, size, variant, quantity });

describe("lineFor", () => {
  it("takes the recorded size when it's in stock", () => {
    expect(lineFor(hoodie, "l", 2)).toEqual(line("h1", "L", "L", 2));
    expect(lineFor(jeans, "32")).toEqual(line("j1", "32", "32"));
    expect(lineFor(kids, "6Y")).toEqual(line("k1", "5-6 years", "5-6YEARS"));
  });

  it("takes a piece whose sizes aren't recorded in the size asked for, for the team to check", () => {
    const wanted = lineFor(unrecorded, "M", 2)!;
    expect(wanted).toEqual(line("h2", "M", "ASKUS", 2));
    expect(needsSizeCheck(wanted)).toBe(true);
    expect(needsSizeCheck(lineFor(hoodie, "L")!)).toBe(false);
  });

  it("has none for a size that's gone, or still to be asked", () => {
    expect(lineFor(hoodie, "XL")).toBeNull();
    expect(lineFor(jeans, "34")).toBeNull();
    expect(lineFor(hoodie, null)).toBeNull();
    expect(lineFor(unrecorded, null)).toBeNull();
  });

  it("needs no size for a piece that comes in one", () => {
    expect(lineFor(cap, null)).toEqual(line("c1", null, "ASKUS"));
    expect(needsSizeCheck(lineFor(cap, null)!)).toBe(false);
  });

  it("orders no more than there are", () => {
    expect(lineFor(hoodie, "M", 3)?.quantity).toBe(1);
    expect(lineFor(item("x", "Caps", "Cap", [["Free size", 0]]), null)).toBeNull();
  });
});

describe("withLines", () => {
  it("adds another piece, and changes one that's in the order already", () => {
    const first = [line("h1", "M", "M")];
    expect(withLines(first, [line("j1", "32", "32")])).toEqual([line("h1", "M", "M"), line("j1", "32", "32")]);
    expect(withLines(first, [line("h1", "L", "L")])).toEqual([line("h1", "L", "L")]);
    expect(withLines(first, [line("h1", "L", "L")], true)).toEqual([line("h1", "M", "M"), line("h1", "L", "L")]);
    expect(withLines([], [line("h1", "M", "M"), line("h1", "L", "L")])).toHaveLength(2);
  });
});

describe("rows of the table", () => {
  it("keeps the sizes of pieces that share a row", () => {
    const lines = [line("h2", "M", "ASKUS", 2), line("h2", "L", "ASKUS"), line("h1", "L", "L", 2), line("c1", null, "ASKUS", 2)];
    const rows = toRows(lines);
    expect(rows).toEqual([
      { productId: "h2", variant: "ASKUS", quantity: 3, label: "M, M, L" },
      { productId: "h1", variant: "L", quantity: 2, label: "L" },
      { productId: "c1", variant: "ASKUS", quantity: 2, label: null },
    ]);
    expect(rows.flatMap((row) => fromRow({ ...row, label: row.label ?? "Ask us" }))).toEqual(lines);
  });
});

describe("what it costs and what's missing", () => {
  it("knows the delivery charge", () => {
    expect(deliveryFeeFor(4_000, { deliveryFeePkr: 250, freeDeliveryFromPkr: 5_000 })).toBe(250);
    expect(deliveryFeeFor(5_000, { deliveryFeePkr: 250, freeDeliveryFromPkr: 5_000 })).toBe(0);
    expect(deliveryFeeFor(4_000, { deliveryFeePkr: null, freeDeliveryFromPkr: null })).toBeNull();
  });

  it("asks for what isn't there, and names the city once", () => {
    expect(missingDetails({ ...NO_DETAILS, phone: "923001234567", name: "Ali" })).toEqual(["address", "city"]);
    expect(fullAddress({ address: "House 5, Gulberg, lahore", city: "Lahore" })).toBe("House 5, Gulberg, lahore");
    expect(fullAddress({ address: "House 5, Gulberg", city: "Lahore" })).toBe("House 5, Gulberg, Lahore");
  });

  it("marks what the customer was told", () => {
    const saved: SavedLine = { ...line("h1", "L", "L"), name: "BDG Hoodie", sku: "H1", pricePkr: 2_500 };
    const details = { ...NO_DETAILS, name: "Ali" };
    const mark = orderFingerprint([saved], details, 250);
    expect(orderFingerprint([{ ...saved }], { ...details }, 250)).toBe(mark);
    expect(orderFingerprint([{ ...saved, pricePkr: 2_600 }], details, 250)).not.toBe(mark);
    expect(orderFingerprint([saved], { ...details, name: "Sara" }, 250)).not.toBe(mark);
  });
});

describe("the order's note", () => {
  it("holds their chest, a colour nobody recorded and their own words, and keeps what isn't told anew", () => {
    const first = noteWith(null, { chest: 42 });
    expect(first).toBe("Chest 42 in");
    const second = noteWith(first, { colour: "black" });
    expect(second).toBe("Chest 42 in; Colour: black");
    const third = noteWith(second, { words: "shaam ko bhejna; gate par call karna" });
    expect(third).toBe("Chest 42 in; Colour: black; shaam ko bhejna; gate par call karna");
    expect(wishesIn(third)).toEqual({ chest: 42, colour: "black", words: "shaam ko bhejna; gate par call karna" });
    expect(noteWith(third, { chest: 40.5 })).toBe("Chest 40.5 in; Colour: black; shaam ko bhejna; gate par call karna");
    expect(noteWith("shaam ko bhejna", { colour: "red; black" })).toBe("Colour: red, black; shaam ko bhejna");
  });

  it("is nothing while they told nothing", () => {
    expect(noteWith(null, {})).toBeNull();
    expect(wishesIn(null)).toEqual({ chest: undefined, colour: undefined, words: undefined });
  });
});
