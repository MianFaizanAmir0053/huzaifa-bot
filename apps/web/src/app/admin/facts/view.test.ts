import { describe, expect, it } from "vitest";
import type { ProductFact } from "../../../catalog/facts";
import type { CatalogItem } from "../../../catalog/search";
import { EMPTY, leaveOut, missingText, sameLine, takeIn, type Draft } from "./types";
import { findPieces, previewOf, savedLines, searchableIn, tidied, trialOf, withDraft } from "./view";

const item = (sku: string, name: string, category: string): CatalogItem => ({
  id: `id-${sku}`, sku, name, category, description: "", color: null, material: null, styleTags: [], aliases: [], pricePkr: 2500,
  createdAt: "2026-12-01T00:00:00Z", variants: [{ size: "M", normalizedSize: "M", stockQty: 3 }], imagePaths: [], aiText: "",
});
const many = Array.from({ length: 20 }, (_, at) => item(`SW${at + 1}`, `Plain Sweatshirt ${at + 1}`, "sweatshirt"));
const vNeck = item("SV1", "Zebra V Neck Sweatshirt", "sweatshirt");
const shirt = item("SH1", "Check Shirt", "shirt");
const items = [shirt, vNeck, ...many];

const draft = (more: Partial<Draft>): Draft => ({ ...EMPTY, ...more });
const line = (more: Partial<ProductFact>): ProductFact => ({ id: "a", covers: "", fact: "Fleece", also: [], except: [], ...more });
const skus = (pieces: { sku: string }[]) => pieces.map(({ sku }) => sku);

describe("the preview of a line", () => {
  it("counts every piece and sends the first twelve by name until all are asked for", () => {
    const first = previewOf(items, [], draft({ covers: "sweatshirts" }));
    expect(first.total).toBe(21);
    expect(skus(first.pieces)).toEqual(many.slice(0, 12).map(({ sku }) => sku));
    expect(first.pieces[0]).toEqual({ sku: "SW1", name: "Plain Sweatshirt 1", kind: "sweatshirt", byHand: false });
    expect(previewOf(items, [], draft({ covers: "sweatshirts" }), true).pieces).toHaveLength(21);
  });

  it("always sends the pieces left out and those picked by hand", () => {
    const { total, pieces } = previewOf(items, [], draft({ covers: "sweatshirts", also: ["sh1"], except: ["SW20"] }));
    expect(total).toBe(22);
    expect(pieces.find(({ sku }) => sku === "SH1")?.byHand).toBe(true);
    expect(skus(pieces)).toContain("SW20");
  });

  it("says what a piece takes when its own name or a narrower line says otherwise", () => {
    const narrow = line({ id: "narrow", covers: "SW3", fact: "V neck" });
    const { otherwise, pieces } = previewOf(items, [narrow], draft({ covers: "sweatshirts", fact: " Fleece, round neck " }), true);
    const takes = Object.fromEntries(pieces.map((piece) => [piece.sku, piece.takes]));
    expect(takes).toMatchObject({ SV1: "Fleece", SW3: "Fleece", SW1: undefined });
    expect(otherwise).toBe(2);
    const neckOnly = previewOf(items, [], draft({ covers: "sweatshirts", fact: "Round neck" }), true);
    expect(neckOnly.pieces.find(({ sku }) => sku === "SV1")?.takes).toBe("");
  });

  it("sends a piece that says otherwise though it isn't among the first", () => {
    const { pieces } = previewOf(items, [], draft({ covers: "sweatshirts", fact: "Round neck" }));
    expect(skus(pieces)).toEqual([...many.slice(0, 12).map(({ sku }) => sku), "SV1"]);
  });

  it("compares a changed line with the others, not with its own older text", () => {
    const old = line({ covers: "sweatshirts", fact: "Hood" });
    expect(previewOf(items, [old], draft({ id: "a", covers: "sweatshirts", fact: "Round neck" })).otherwise).toBe(1);
  });

  it("names the word that no product has", () => {
    const { total, missing } = previewOf(items, [], draft({ covers: "fleece" }));
    expect(total).toBe(0);
    expect(missingText(missing[0]!)).toContain("the word “fleece”");
  });
});

describe("a fact", () => {
  it("is shown as what the bot can search by", () => {
    expect(searchableIn("Fleece, round neck, no collar")).toEqual(["fleece", "round neck", "no collar"]);
    expect(searchableIn("Made in Turkey")).toEqual([]);
  });
});

describe("the saved lines", () => {
  it("count their products and name the groups that find nothing", () => {
    expect(savedLines(items, [line({ covers: "shirts, sherwani" }), line({ id: "b", covers: "sherwani" })]).map(({ count, missing }) => [count, missing])).toEqual([
      [1, ["sherwani"]],
      [0, ["sherwani"]],
    ]);
  });

  it("have the line being written in place of its saved text, once it is complete", () => {
    const saved = [line({}), line({ id: "b" })];
    expect(withDraft(saved, draft({ id: "a", fact: "Cotton" })).map(({ fact }) => fact)).toEqual(["Cotton", "Fleece"]);
    expect(withDraft(saved, draft({ fact: "Cotton" }))).toHaveLength(3);
    expect(withDraft(saved, draft({ fact: "C" }))).toBe(saved);
  });
});

describe("pieces picked by hand", () => {
  it("are taken in, left out and taken back", () => {
    const picked = takeIn(EMPTY, "SH1", false);
    expect(picked.also).toEqual(["SH1"]);
    expect(takeIn(picked, "sh1", false).also).toEqual(["SH1"]);
    const left = leaveOut(picked, "SH1");
    expect(left.except).toEqual(["SH1"]);
    expect(sameLine(takeIn(left, "SH1", false), picked)).toBe(true);
    expect(takeIn(EMPTY, "SW1", true).also).toEqual([]);
  });

  it("leave nothing behind in a saved line once they are left out", () => {
    expect(tidied(items, line({ covers: "sweatshirts", also: ["SH1", "sh1"], except: ["sh1", "SW1"] }))).toMatchObject({ also: [], except: ["SW1"] });
  });

  it("are found by name, with those the line names already marked", () => {
    const { pieces } = findPieces(items, "check shirt", "shirts");
    expect(pieces[0]).toEqual({ sku: "SH1", name: "Check Shirt", kind: "shirt", named: true });
    expect(findPieces(items, " ", "").pieces).toEqual([]);
    expect(findPieces(items, "sweatshirt", "").pieces.length).toBeLessThanOrEqual(8);
  });
});

describe("a tried question", () => {
  it("is answered with the lines, and without a product's stock or price", () => {
    const { question, pieces } = trialOf(items, [line({ covers: "sweatshirts", fact: "Fleece, round neck" })], "fleece sweatshirt");
    expect(question).toBe("fleece sweatshirt");
    expect(pieces[0]?.has).toContain("fleece");
    expect(Object.keys(pieces[0]!).sort()).toEqual(["category", "facts", "has", "hasNot", "name", "sku", "unknown"]);
  });
});
