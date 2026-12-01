import { z } from "zod";
import { codeKey } from "../import/chat-export";
import { cleanPrice, fillFromSuggestion, matchPhotos, parseProductLines, parseProductSheet, type SheetRow, type SheetRowResult } from "../import/product-sheet";
import { isYes, parseProductFields, type ProductFormValues, type VariantInput } from "./validation";

// The admin's import page: what each row of a sheet would do to the shop, worked out the same way for the preview and
// for the import itself. Blank cells never change a product; the CLI (scripts/import-catalog.ts) reads the same sheets.

export const IMPORT_MAX_ROWS = 500;
// Server actions take 1 MB in all, so the sheet itself has to stay a little under.
export const IMPORT_MAX_BYTES = 1_000_000;

export const ImportOptionsSchema = z.object({ updateExisting: z.boolean(), replaceStock: z.boolean() });
export type ImportOptions = z.output<typeof ImportOptionsSchema>;

// What the AI read from a row's photo, sent back with the import. It only fills blanks and goes through the same
// checks as the sheet, so it can do nothing the sheet couldn't.
export const ImportFillSchema = z.object({
  name: z.string().max(160).nullable(),
  category: z.string().max(80).nullable(),
  color: z.string().max(60).nullable(),
  material: z.string().max(80).nullable(),
  description: z.string().max(4000).nullable(),
  styleTags: z.array(z.string().max(60)).max(20),
});
export type ImportFill = z.output<typeof ImportFillSchema>;

export type ExistingProduct = {
  id: string;
  sku: string;
  status: string;
  name: string;
  category: string;
  description: string;
  color: string | null;
  material: string | null;
  styleTags: string[];
  aliases: string[];
  pricePkr: number;
  compareAtPricePkr: number | null;
  featured: boolean;
  styleGroup: string | null;
  imageCount: number;
  variants: { sizeLabel: string; normalizedSize: string; stockQty: number; variantSku: string | null }[];
};

export type Change = { label: string; from: string; to: string };

export type RowPlan = {
  line: number;
  // The shop's spelling of the code when the product exists, else the sheet's.
  sku: string;
  kind: "new" | "update" | "unchanged" | "skipped" | "error";
  name: string;
  error?: string;
  changes: Change[];
  // Of a new product: what the sheet left blank and a photo could fill. Without a name and a category it can't be made.
  blank: ("name" | "category" | "colour")[];
  existing: ExistingProduct | null;
  // What to save; absent for an error, and for a new row still without a name or category.
  product?: ProductFormValues;
  variants: VariantInput[];
};

// A CSV (or cells copied from a spreadsheet) when it has a header with a code and a price, else "K12 | 3500 | S2 M3"
// lines. Line ends are made one kind first, so text that only went through a form isn't seen as changed.
export function parseImportText(raw: string): { rows: SheetRowResult[]; ignoredColumns: string[] } {
  const text = raw.replace(/\r\n?/g, "\n");
  if (!text.trim()) throw new Error("Choose a file or paste some products first.");
  if (text.startsWith("PK") && text.charCodeAt(2) === 3) throw new Error("That's an Excel file. In Excel, use Save As and choose CSV UTF-8, then import that file.");
  let parsed: { rows: SheetRowResult[]; ignoredColumns: string[] };
  try {
    parsed = parseProductSheet(text);
  } catch (error) {
    const lines = parseProductLines(text);
    if (!lines.rows.length) throw error;
    parsed = { rows: lines.rows, ignoredColumns: [] };
  }
  if (!parsed.rows.length) throw new Error("No products found under the column names.");
  if (parsed.rows.length > IMPORT_MAX_ROWS) throw new Error(`That's ${parsed.rows.length} products; import at most ${IMPORT_MAX_ROWS} at a time.`);
  return parsed;
}

const rs = (amount: number | null) => (amount === null ? "none" : `Rs ${amount.toLocaleString("en-PK")}`);
const list = (values: readonly string[]) => values.join(", ");
const short = (text: string) => (text.length > 60 ? `${text.slice(0, 59)}…` : text) || "empty";
const sameText = (text: string | null) => (text ?? "").replace(/\r\n?/g, "\n").trim();

// "none", "no", "-" or "0" takes a was price or colour group off a product; a blank cell leaves it.
const isNone = (value: string) => /^(?:none|no|-|0)$/i.test(value.trim());

function planError(line: number, sku: string, error: string, existing: ExistingProduct | null = null): RowPlan {
  return { line, sku, kind: "error", name: existing?.name ?? "", error, changes: [], blank: [], existing, variants: [] };
}

export function planRow(row: SheetRow, existing: ExistingProduct | null, options: ImportOptions, fill?: ImportFill): RowPlan {
  const wasText = row.store?.wasPrice.trim() ?? "";
  const wasPrice = !wasText ? null : isNone(wasText) ? "" : cleanPrice(wasText);
  if (wasText && wasPrice === null) return planError(row.line, row.sku, `was price "${wasText}" isn't a whole number of rupees`, existing);
  const groupText = row.store?.styleGroup.trim() ?? "";
  const styleGroup = !groupText ? null : isNone(groupText) ? "" : groupText;
  const featured = row.store?.featured.trim() ? isYes(row.store.featured) : null;

  if (existing) return planUpdate(row, existing, options, { wasPrice, styleGroup, featured });

  const fields = fill ? fillFromSuggestion(row.fields, { ...fill, isProduct: true }).fields : row.fields;
  const blank = [!fields.name && "name", !fields.category && "category", !fields.color && "colour"].filter((field) => field !== false) as RowPlan["blank"];
  const plan: RowPlan = { line: row.line, sku: row.sku, kind: "new", name: fields.name, changes: [], blank, existing: null, variants: row.variants };
  if (!fields.name || !fields.category) return plan;
  const parsed = parseProductFields({ sku: row.sku, ...fields, compareAtPricePkr: wasPrice ?? "", styleGroup: styleGroup ?? "", featured: featured ? "yes" : "" });
  if (!parsed.success) return planError(row.line, row.sku, parsed.error.issues[0]?.message ?? "something in this row can't be saved");
  return { ...plan, product: parsed.data };
}

type StoreCells = { wasPrice: string | null; styleGroup: string | null; featured: boolean | null };

function planUpdate(row: SheetRow, existing: ExistingProduct, options: ImportOptions, store: StoreCells): RowPlan {
  const price = Number(row.fields.pricePkr);
  // A was price that a new price has caught up with is no longer a discount.
  const keptWas = existing.compareAtPricePkr !== null && existing.compareAtPricePkr > price ? String(existing.compareAtPricePkr) : "";
  const parsed = parseProductFields({
    sku: existing.sku,
    name: row.fields.name || existing.name,
    category: row.fields.category || existing.category,
    description: row.fields.description || existing.description,
    color: row.fields.color || existing.color || "",
    material: row.fields.material || existing.material || "",
    styleTags: row.fields.styleTags || list(existing.styleTags),
    aliases: row.fields.aliases || list(existing.aliases),
    pricePkr: row.fields.pricePkr,
    compareAtPricePkr: store.wasPrice ?? keptWas,
    styleGroup: store.styleGroup ?? existing.styleGroup ?? "",
    featured: (store.featured ?? existing.featured) ? "yes" : "",
  });
  if (!parsed.success) return planError(row.line, existing.sku, parsed.error.issues[0]?.message ?? "something in this row can't be saved", existing);
  const next = parsed.data;
  // Whatever the sheet doesn't give stays exactly as saved, however it was written.
  if (store.styleGroup === null || next.styleGroup === existing.styleGroup?.toUpperCase()) next.styleGroup = existing.styleGroup;
  if (!row.fields.styleTags) next.styleTags = existing.styleTags;
  if (!row.fields.aliases) next.aliases = existing.aliases;

  const changes: Change[] = [];
  const compare = (label: string, from: string, to: string) => {
    if (from !== to) changes.push({ label, from: short(from), to: short(to) });
  };
  compare("Price", rs(existing.pricePkr), rs(next.pricePkr));
  compare("Was price", rs(existing.compareAtPricePkr), rs(next.compareAtPricePkr));
  compare("Name", existing.name, next.name);
  compare("Category", existing.category, next.category);
  compare("Colour", existing.color ?? "", next.color ?? "");
  compare("Fabric", existing.material ?? "", next.material ?? "");
  compare("Tags", list(existing.styleTags), list(next.styleTags));
  compare("Other names", list(existing.aliases), list(next.aliases));
  compare("Notes", sameText(existing.description), sameText(next.description));
  compare("Featured", existing.featured ? "yes" : "no", next.featured ? "yes" : "no");
  compare("Colour group", existing.styleGroup ?? "", next.styleGroup ?? "");
  if (sameText(existing.description) === sameText(next.description)) next.description = existing.description;

  // New sizes are added with the sheet's count; counts the shop already keeps change only when asked to. Sizes the
  // sheet doesn't mention stay.
  const variants: VariantInput[] = [];
  for (const variant of row.variants) {
    const current = existing.variants.find((saved) => saved.normalizedSize === variant.normalizedSize);
    if (!current) {
      changes.push({ label: `Size ${variant.sizeLabel}`, from: "new", to: String(variant.stockQty) });
      variants.push(variant);
      continue;
    }
    const stockQty = options.replaceStock ? variant.stockQty : current.stockQty;
    const variantSku = variant.variantSku ?? current.variantSku;
    if (stockQty !== current.stockQty) changes.push({ label: `Stock ${current.sizeLabel}`, from: String(current.stockQty), to: String(stockQty) });
    if (variantSku !== current.variantSku) changes.push({ label: `Code of ${current.sizeLabel}`, from: short(current.variantSku ?? ""), to: short(variantSku ?? "") });
    if (stockQty !== current.stockQty || variantSku !== current.variantSku) variants.push({ ...variant, sizeLabel: current.sizeLabel, stockQty, variantSku });
  }

  const kind = !changes.length ? "unchanged" : options.updateExisting ? "update" : "skipped";
  return { line: row.line, sku: existing.sku, kind, name: next.name, changes, blank: [], existing, product: next, variants };
}

// Finds the shop's product for a code: the same code, else one that only differs in spacing or dashes ("K 12" is K12).
export function productFinder(products: readonly { id: string; sku: string }[]): (code: string) => string | undefined {
  const bySku = new Map(products.map((product) => [product.sku, product.id]));
  const byKey = new Map<string, string>();
  for (const product of products) if (!byKey.has(codeKey(product.sku))) byKey.set(codeKey(product.sku), product.id);
  return (code) => bySku.get(code) ?? byKey.get(codeKey(code));
}

// Every row in order. Two rows can mean one product ("K12" and "K 12"): the second is refused, since it would undo the
// first. `existing` may hold only some products (the import saves a few rows at a time); the other rows' plans are unused.
export function planImport(
  rows: readonly SheetRowResult[],
  findId: (code: string) => string | undefined,
  existing: ReadonlyMap<string, ExistingProduct>,
  options: ImportOptions,
  fills: Readonly<Record<string, ImportFill>> = {},
): RowPlan[] {
  const lineOf = new Map<string, number>();
  return rows.map((result) => {
    if (!result.ok) return planError(result.line, result.sku, result.error);
    const { sku, line } = result.row;
    const id = findId(sku);
    const key = id ?? (codeKey(sku) || sku);
    const earlier = lineOf.get(key);
    if (earlier) return planError(line, sku, `is the same product as line ${earlier}`);
    lineOf.set(key, line);
    return planRow(result.row, (id && existing.get(id)) || null, options, fills[sku]);
  });
}

// Which of the chosen photos belong to which code. A photo two codes could claim ("K12-COPY.jpg" for K12 and K12-COPY)
// goes to the longer one.
export function assignPhotos(codes: readonly string[], fileNames: readonly string[]): { byCode: Map<string, string[]>; unmatched: string[] } {
  const owner = new Map<string, string>();
  const matches = new Map(codes.map((code) => [code, matchPhotos(code, fileNames)]));
  for (const [code, files] of matches) {
    for (const file of files) if (code.length > (owner.get(file)?.length ?? 0)) owner.set(file, code);
  }
  const byCode = new Map<string, string[]>();
  for (const [code, files] of matches) {
    const own = files.filter((file) => owner.get(file) === code);
    if (own.length) byCode.set(code, own);
  }
  return { byCode, unmatched: fileNames.filter((file) => !owner.has(file)) };
}

// What crosses to the browser for the preview.
export type RowPreview = Pick<RowPlan, "line" | "sku" | "kind" | "name" | "error" | "changes" | "blank"> & {
  // The code as the sheet has it: what photos and AI readings are matched by.
  code: string;
  price: string;
  sizes: string;
  hasPhotos: boolean;
};

export function toPreview(plan: RowPlan, result: SheetRowResult): RowPreview {
  const row = result.ok ? result.row : null;
  return {
    line: plan.line,
    sku: plan.sku,
    code: row?.sku ?? plan.sku,
    kind: plan.kind,
    name: plan.name,
    ...(plan.error ? { error: plan.error } : {}),
    changes: plan.changes,
    blank: plan.blank,
    price: row ? rs(Number(row.fields.pricePkr)) : "",
    sizes: row ? row.variants.map((variant) => `${variant.sizeLabel} ${variant.stockQty}`).join(", ") : "",
    hasPhotos: Boolean(plan.existing?.imageCount),
  };
}
