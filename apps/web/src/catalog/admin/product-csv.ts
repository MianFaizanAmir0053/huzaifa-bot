import { parseSizes } from "../import/product-sheet";
import { compareSizes, normalizeSize } from "./validation";

// The products as a sheet the import reads back (src/catalog/import/product-sheet.ts).

export type CsvProduct = {
  sku: string;
  pricePkr: number;
  compareAtPricePkr: number | null;
  name: string;
  category: string;
  color: string | null;
  material: string | null;
  styleTags: string[];
  aliases: string[];
  description: string;
  featured: boolean;
  styleGroup: string | null;
  status: string;
  variants: { sizeLabel: string; normalizedSize: string; stockQty: number; variantSku: string | null }[];
};

export const PRODUCT_CSV_COLUMNS = ["code", "price", "was_price", "sizes", "name", "category", "colour", "fabric", "tags", "other_names", "notes", "featured", "colour_group", "status"] as const;

// A spreadsheet runs a cell starting with = + - @ (or a tab) as a formula: a ' in front keeps it text. The import
// takes that ' off again; text that already has one before such a character gets another, for the same reason.
export function csvCell(value: string | number): string {
  const text = String(value);
  const safe = /^[\s']*[=+\-@]/.test(text) || /^[\t\r]/.test(text) ? `'${text}` : text;
  return /[",;\t\r\n]/.test(safe) || safe !== safe.trim() ? `"${safe.replaceAll('"', '""')}"` : safe;
}

// The byte order mark makes Excel read it as UTF-8.
const BOM = String.fromCharCode(0xfeff);

export function toCsv(rows: readonly (readonly (string | number)[])[]): string {
  return `${BOM}${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}

// "S2 M3 32=1" (a lone "12-3" would become a date in a spreadsheet), or "2-3 years=4|S=1:K12-S|" when a size or its
// own code can't be written the short way.
export function sizesCell(variants: CsvProduct["variants"]): string {
  if (!variants.length) return "";
  const sorted = [...variants].sort((a, b) => compareSizes(a.normalizedSize, b.normalizedSize));
  if (sorted.every((variant) => !variant.variantSku)) {
    const short = sorted.map(({ normalizedSize: size, stockQty }) => `${size === "FREE" ? "Free " : /\d$/.test(size) ? `${size}=` : size}${stockQty}`).join(" ");
    const parsed = parseSizes(short);
    const read = parsed.ok ? parsed.sizes.map((size) => `${normalizeSize(size.size)}=${size.stock}`) : [];
    if (read.join() === sorted.map((variant) => `${variant.normalizedSize}=${variant.stockQty}`).join()) return short;
  }
  // "=" rather than ":" because a size such as "2-3" followed by ":4" would read as size 2, stock 3.
  return `${sorted.map((variant) => `${variant.sizeLabel.replaceAll("|", "/")}=${variant.stockQty}${variant.variantSku ? `:${variant.variantSku}` : ""}`).join("|")}|`;
}

export function productCsvRow(product: CsvProduct): (string | number)[] {
  return [
    product.sku,
    product.pricePkr || "",
    product.compareAtPricePkr ?? "",
    sizesCell(product.variants),
    product.name,
    product.category,
    product.color ?? "",
    product.material ?? "",
    product.styleTags.join(", "),
    product.aliases.join(", "),
    product.description,
    product.featured ? "yes" : "no",
    product.styleGroup ?? "",
    product.status,
  ];
}

export const productsCsv = (products: readonly CsvProduct[]): string => toCsv([PRODUCT_CSV_COLUMNS, ...products.map(productCsvRow)]);

// What "Download template" gives: the columns, with examples to overwrite.
export const templateCsv = (): string =>
  toCsv([
    PRODUCT_CSV_COLUMNS.filter((column) => column !== "status"),
    ["K12", 3500, 4200, "S2 M3 L1", "Maroon Lawn Suit", "lawn suit", "maroon", "lawn", "printed, summer", "shalwar kameez", "3 piece with dupatta", "yes", "K12"],
    ["K13", 2200, "", "Free 5", "Black Nida Abaya", "abaya", "black", "nida", "", "burqa", "", "", ""],
    ["K14", 1800, "", "32-2 34-1 36-1", "Cotton Trouser", "trouser", "white", "cotton", "", "", "", "", ""],
  ]);
