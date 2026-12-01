import { describe, expect, it } from "vitest";
import { IMPORT_MAX_ROWS, assignPhotos, parseImportText, planImport, productFinder, toPreview, type ExistingProduct, type ImportFill, type ImportOptions } from "./import-plan";

const k12: ExistingProduct = {
  id: "id-12",
  sku: "K-12",
  status: "active",
  name: "Lawn Suit",
  category: "lawn suit",
  description: "Soft.\nThree piece.",
  color: "maroon",
  material: null,
  styleTags: ["printed"],
  aliases: [],
  pricePkr: 3500,
  compareAtPricePkr: 4000,
  featured: true,
  styleGroup: "K12",
  imageCount: 2,
  variants: [
    { sizeLabel: "Medium", normalizedSize: "M", stockQty: 3, variantSku: "K12-M" },
    { sizeLabel: "L", normalizedSize: "L", stockQty: 1, variantSku: null },
  ],
};

const ALL: ImportOptions = { updateExisting: true, replaceStock: true };
const KEEP_STOCK: ImportOptions = { updateExisting: true, replaceStock: false };

function plan(text: string, options = ALL, fills: Record<string, ImportFill> = {}, existing = [k12]) {
  const { rows } = parseImportText(text);
  return planImport(rows, productFinder(existing), new Map(existing.map((product) => [product.id, product])), options, fills);
}

const changes = (text: string, options = ALL) => plan(text, options)[0]!.changes.map((change) => `${change.label}: ${change.from} → ${change.to}`);

describe("parseImportText", () => {
  it("reads a CSV, spreadsheet cells, or WhatsApp lines", () => {
    expect(parseImportText("code,price\r\nK1,100\r\n").rows).toHaveLength(1);
    expect(parseImportText("Code\tPrice\nK1\t100").rows).toHaveLength(1);
    expect(parseImportText("[2:15 PM, 06/10/2026] Shop: salam\nK12 | 3500 | S2 M3, L1 | lawn").rows).toHaveLength(1);
  });

  it("explains what it can't read", () => {
    expect(() => parseImportText("  ")).toThrow("Choose a file");
    expect(() => parseImportText("name,price\nA,1")).toThrow("needs a code column");
    expect(() => parseImportText("code,price\n")).toThrow("No products found");
    expect(() => parseImportText(`PK${String.fromCharCode(3, 4)}xl/workbook`)).toThrow("Excel file");
    expect(() => parseImportText(`code,price\n${Array.from({ length: IMPORT_MAX_ROWS + 1 }, (_, index) => `A${index},100`).join("\n")}`)).toThrow("at most 500");
  });
});

describe("planImport for a new product", () => {
  it("creates it with everything in the row", () => {
    const [row] = plan("code,price,was_price,sizes,name,category,featured,colour_group\nN1,900,1200,S2,Kurta,Kurta,yes,n1");
    expect(row).toMatchObject({
      kind: "new",
      blank: ["colour"],
      product: { sku: "N1", pricePkr: 900, compareAtPricePkr: 1200, featured: true, styleGroup: "N1", category: "kurta" },
    });
    expect(row!.variants.map((variant) => [variant.normalizedSize, variant.stockQty])).toEqual([["S", 2]]);
  });

  it("has nothing to save without a name and category, unless the AI read them from the photo", () => {
    const fill: ImportFill = { name: "Red Kurta", category: "kurta", color: "red", material: null, description: null, styleTags: ["plain"] };
    const [bare] = plan("code,price\nN1,900");
    expect(bare).toMatchObject({ kind: "new", blank: ["name", "category", "colour"] });
    expect(bare!.product).toBeUndefined();
    expect(plan("code,price,name\nN1,900,My Kurta", ALL, { N1: fill })[0]).toMatchObject({
      blank: [],
      product: { name: "My Kurta", category: "kurta", color: "red", styleTags: ["plain"] },
    });
  });

  it("reports a was price that isn't higher or isn't a number", () => {
    expect(plan("code,price,was_price,name,category\nN1,900,900,A,b")[0]).toMatchObject({ kind: "error", error: expect.stringContaining("Was price must be higher") });
    expect(plan("code,price,was_price,name,category\nN1,900,lots,A,b")[0]).toMatchObject({ kind: "error", error: 'was price "lots" isn\'t a whole number of rupees' });
  });
});

describe("planImport for a product in the shop", () => {
  it("finds it by code however it's spaced, and leaves blank cells alone", () => {
    const [row] = plan("code,price,name,notes\nk12,3500,,");
    expect(row).toMatchObject({ kind: "unchanged", sku: "K-12", product: { name: "Lawn Suit", description: "Soft.\nThree piece.", compareAtPricePkr: 4000, featured: true, styleGroup: "K12" } });
  });

  it("lists what changes", () => {
    expect(changes('code,price,name,fabric,tags,featured\nK-12,3200,New Suit,lawn,"printed, summer",no')).toEqual([
      "Price: Rs 3,500 → Rs 3,200",
      "Name: Lawn Suit → New Suit",
      "Fabric: empty → lawn",
      "Tags: printed → printed, summer",
      "Featured: yes → no",
    ]);
  });

  it("doesn't see a change where only the line ends differ", () => {
    expect(changes('code,price,notes\r\nK-12,3500,"Soft.\r\nThree piece."\r\n')).toEqual([]);
  });

  it("drops a was price the new price has caught up with, and takes one off when asked", () => {
    expect(changes("code,price\nK-12,4000")).toEqual(["Price: Rs 3,500 → Rs 4,000", "Was price: Rs 4,000 → none"]);
    expect(changes("code,price,was_price,colour_group\nK-12,3500,none,none")).toEqual(["Was price: Rs 4,000 → none", "Colour group: K12 → empty"]);
  });

  it("replaces stock counts only when asked to, but always adds new sizes", () => {
    expect(changes("code,price,sizes\nK-12,3500,M9 L1 XL2")).toEqual(["Stock Medium: 3 → 9", "Size XL: new → 2"]);
    const [row] = plan("code,price,sizes\nK-12,3500,M9 L1 XL2", KEEP_STOCK);
    expect(row!.changes.map((change) => change.label)).toEqual(["Size XL"]);
    expect(row!.variants.map((variant) => variant.normalizedSize)).toEqual(["XL"]);
  });

  it("keeps a size's own label and code when replacing its count", () => {
    expect(plan("code,price,sizes\nK-12,3500,M9")[0]!.variants).toMatchObject([{ sizeLabel: "Medium", normalizedSize: "M", stockQty: 9, variantSku: "K12-M" }]);
  });

  it("skips it when updating is off", () => {
    const off = { updateExisting: false, replaceStock: true };
    expect(plan("code,price\nK-12,3200", off)[0]!.kind).toBe("skipped");
    expect(plan("code,price\nK-12,3500", off)[0]!.kind).toBe("unchanged");
  });

  it("refuses a second row for the same product, and carries on after a bad one", () => {
    const plans = plan("code,price,name,category\nK12,3200,,\nbad code!,1,,\nK-12,3300,,\nN1,10,A,b\nN 1,20,A,b");
    expect(plans.map((row) => row.kind)).toEqual(["update", "error", "error", "new", "error"]);
    expect(plans[2]!.error).toBe("is the same product as line 2");
  });

  it("prefers the exact code when two only differ in spacing", () => {
    const both = [k12, { ...k12, id: "id-plain", sku: "K12" }];
    const plans = plan("code,price\nK12,1\nK-12,1", ALL, {}, both);
    expect(plans.map((row) => row.existing?.id)).toEqual(["id-plain", "id-12"]);
  });
});

describe("toPreview", () => {
  it("shows a row without the product itself", () => {
    const { rows } = parseImportText("code,price,sizes\nk12,3200,M9");
    const preview = toPreview(plan("code,price,sizes\nk12,3200,M9")[0]!, rows[0]!);
    expect(preview).toMatchObject({ line: 2, code: "K12", sku: "K-12", kind: "update", price: "Rs 3,200", sizes: "M 9", hasPhotos: true });
    expect(preview).not.toHaveProperty("existing");
  });
});

describe("assignPhotos", () => {
  it("gives each photo to one code, the longest that fits", () => {
    const { byCode, unmatched } = assignPhotos(["K12", "K12-COPY", "K13"], ["K12-2.jpg", "K12-1.jpg", "K12-COPY.jpg", "family.jpg"]);
    expect([...byCode]).toEqual([
      ["K12", ["K12-1.jpg", "K12-2.jpg"]],
      ["K12-COPY", ["K12-COPY.jpg"]],
    ]);
    expect(unmatched).toEqual(["family.jpg"]);
  });
});
