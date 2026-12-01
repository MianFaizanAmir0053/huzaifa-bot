import { describe, expect, it } from "vitest";
import { parseSizes } from "../import/product-sheet";
import { parseImportText, planImport, productFinder, type ExistingProduct } from "./import-plan";
import { PRODUCT_CSV_COLUMNS, csvCell, productsCsv, sizesCell, templateCsv, type CsvProduct } from "./product-csv";
import { normalizeSize } from "./validation";

const variant = (sizeLabel: string, stockQty: number, variantSku: string | null = null) => ({ sizeLabel, normalizedSize: normalizeSize(sizeLabel), stockQty, variantSku });

describe("csvCell", () => {
  it("keeps a spreadsheet from running a cell as a formula", () => {
    expect(csvCell("=1+1")).toBe("'=1+1");
    expect(csvCell("+92 300")).toBe("'+92 300");
    expect(csvCell("-5")).toBe("'-5");
    expect(csvCell("@cmd")).toBe("'@cmd");
    expect(csvCell("  =1")).toBe("'  =1");
    expect(csvCell("\tx")).toBe("\"'\tx\"");
    expect(csvCell("'=x")).toBe("''=x");
    expect(csvCell("it's 5-10")).toBe("it's 5-10");
  });

  it("quotes separators, quotes and line breaks", () => {
    expect(csvCell('a "b", c')).toBe('"a ""b"", c"');
    expect(csvCell("a\nb")).toBe('"a\nb"');
    expect(csvCell(3500)).toBe("3500");
  });
});

describe("sizesCell", () => {
  const read = (cell: string) => {
    const parsed = parseSizes(cell);
    return parsed.ok ? parsed.sizes.map((size) => [normalizeSize(size.size), size.stock, size.variantSku ?? null]) : parsed.error;
  };

  it("writes sizes the short way, smallest first", () => {
    expect(sizesCell([variant("L", 1), variant("Small", 2), variant("M", 0)])).toBe("S2 M0 L1");
    expect(sizesCell([variant("Free size", 5)])).toBe("Free 5");
    expect(sizesCell([variant("34", 1), variant("32", 2)])).toBe("32=2 34=1");
    expect(sizesCell([])).toBe("");
  });

  it("writes anything the import reads back as the same sizes", () => {
    for (const variants of [
      [variant("S", 2), variant("XXL", 3)],
      [variant("32", 2), variant("34", 0), variant("M", 1)],
      [variant("2-3", 4)],
      [variant("2-3 years", 4), variant("4-5 years", 1, "K12-45")],
      [variant("S", 1, "K12-S")],
      [variant("8", 3)],
      [variant("2XL", 7)],
      [variant("A:3", 2, "X1")],
    ]) {
      const expected = [...variants].map((item) => [item.normalizedSize, item.stockQty, item.variantSku]);
      const cell = sizesCell(variants);
      expect(new Set(JSON.stringify((read(cell) as unknown[]).map(String).sort())), cell).toEqual(new Set(JSON.stringify(expected.map(String).sort())));
    }
  });
});

describe("the export", () => {
  const product: CsvProduct = {
    sku: "K12",
    pricePkr: 3500,
    compareAtPricePkr: 4200,
    name: "=Maroon, \"Lawn\" Suit",
    category: "lawn suit",
    color: "maroon",
    material: "lawn",
    styleTags: ["printed", "summer"],
    aliases: ["shalwar kameez"],
    description: "- 3 piece\r\nwith dupatta",
    featured: true,
    styleGroup: "K12",
    status: "active",
    variants: [variant("S", 2), variant("2-3 years", 4, "K12-23")],
  };

  it("has the columns the import knows, and status", () => {
    const { rows, ignoredColumns } = parseImportText(productsCsv([product]));
    expect(ignoredColumns).toEqual(["status"]);
    expect(rows[0]).toMatchObject({ ok: true, row: { sku: "K12", fields: { name: "=Maroon, \"Lawn\" Suit" }, store: { wasPrice: "4200", featured: "yes", styleGroup: "K12" } } });
    expect(PRODUCT_CSV_COLUMNS).toHaveLength(14);
  });

  it("changes nothing when imported straight back, even replacing stock", () => {
    const existing: ExistingProduct = { ...product, id: "id-1", imageCount: 1 };
    const plain: CsvProduct = { ...product, sku: "K13", compareAtPricePkr: null, color: null, material: null, styleTags: [], aliases: [], description: "", featured: false, styleGroup: null, name: "Abaya", variants: [variant("FREE", 5)] };
    const { rows } = parseImportText(productsCsv([product, plain]));
    const other: ExistingProduct = { ...plain, id: "id-2", imageCount: 0 };
    const plans = planImport(rows, productFinder([existing, other]), new Map([["id-1", existing], ["id-2", other]]), { updateExisting: true, replaceStock: true });
    expect(plans.map((plan) => [plan.kind, plan.error, plan.changes])).toEqual([
      ["unchanged", undefined, []],
      ["unchanged", undefined, []],
    ]);
  });

  it("gives a template the import reads", () => {
    const { rows, ignoredColumns } = parseImportText(templateCsv());
    expect(ignoredColumns).toEqual([]);
    expect(rows.map((row) => row.ok && row.row.sku)).toEqual(["K12", "K13", "K14"]);
  });
});
