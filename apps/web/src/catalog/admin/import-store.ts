import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { SheetRowResult } from "../import/product-sheet";
import { batches, describeDatabaseError, readAllProducts, readStoreFields, writeWithStoreFields } from "./catalog-data";
import { productFinder, type ExistingProduct, type ImportOptions, type RowPlan } from "./import-plan";

// Reading and saving for the import page. Callers must requireAdmin first.

// The shop's products for these rows: how to find one by code, and the products themselves for the rows from `offset`
// on (all of them by default).
export async function loadImportTargets(rows: readonly SheetRowResult[], offset = 0, count = rows.length): Promise<{ findId: (code: string) => string | undefined; existing: Map<string, ExistingProduct> }> {
  type Row = {
    id: string;
    sku: string;
    status: string;
    name: string;
    category: string;
    description: string;
    color: string | null;
    material: string | null;
    style_tags: string[];
    aliases: string[];
    price_pkr: number;
    product_images: { count: number }[];
    product_variants: { size_label: string; normalized_size: string; stock_qty: number; variant_sku: string | null }[];
  };
  const findId = productFinder(await readAllProducts<{ id: string; sku: string }>("id, sku"));
  const ids = new Set(rows.slice(offset, offset + count).flatMap((result) => (result.ok ? findId(result.row.sku) ?? [] : [])));
  const found = await Promise.all(
    batches([...ids]).map((batch) =>
      readAllProducts<Row>(
        "id, sku, status, name, category, description, color, material, style_tags, aliases, price_pkr, product_images(count), product_variants(size_label, normalized_size, stock_qty, variant_sku)",
        { column: "id", in: batch },
      ),
    ),
  );
  const existing = found.flat().map(
    (row): ExistingProduct => ({
      id: row.id,
      sku: row.sku,
      status: row.status,
      name: row.name,
      category: row.category,
      description: row.description,
      color: row.color,
      material: row.material,
      styleTags: row.style_tags,
      aliases: row.aliases,
      pricePkr: row.price_pkr,
      ...readStoreFields(row),
      imageCount: row.product_images[0]?.count ?? 0,
      variants: row.product_variants.map((variant) => ({
        sizeLabel: variant.size_label,
        normalizedSize: variant.normalized_size,
        stockQty: variant.stock_qty,
        variantSku: variant.variant_sku,
      })),
    }),
  );
  return { findId, existing: new Map(existing.map((product) => [product.id, product])) };
}

// Creates or updates one planned row. An error after the product itself was saved still gives its id.
export async function saveImportRow(plan: RowPlan, options: ImportOptions): Promise<{ productId: string | null; error?: string }> {
  const product = plan.product;
  if (!product) return { productId: null, error: "Nothing to save." };
  const supabase = await createSupabaseServerClient();
  const values = {
    name: product.name,
    category: product.category,
    description: product.description,
    color: product.color,
    material: product.material,
    style_tags: product.styleTags,
    aliases: product.aliases,
    price_pkr: product.pricePkr,
  };
  const existing = plan.existing;
  const saved = await writeWithStoreFields(product, (storeColumns) =>
    existing
      ? supabase.from("products").update({ ...values, ...storeColumns }).eq("id", existing.id).select("id").single<{ id: string }>()
      : supabase.from("products").insert({ sku: product.sku, status: "draft", ...values, ...storeColumns }).select("id").single<{ id: string }>(),
  );
  if (!saved.ok) return { productId: existing?.id ?? null, error: saved.error };
  const { data, error } = saved.result;
  if (error) return { productId: existing?.id ?? null, error: describeDatabaseError(error, existing ? "Could not save the product." : "Could not create the product.") };

  const known = new Set(existing?.variants.map((variant) => variant.normalizedSize));
  const added = plan.variants.filter((variant) => !known.has(variant.normalizedSize));
  if (added.length) {
    const { error: sizesError } = await supabase.from("product_variants").insert(
      added.map((variant) => ({ product_id: data.id, size_label: variant.sizeLabel, normalized_size: variant.normalizedSize, stock_qty: variant.stockQty, variant_sku: variant.variantSku })),
    );
    if (sizesError) return { productId: data.id, error: `saved, but not its sizes: ${describeDatabaseError(sizesError, "the database refused them.")}` };
  }
  for (const variant of plan.variants.filter((item) => known.has(item.normalizedSize))) {
    const { error: sizeError } = await supabase
      .from("product_variants")
      // Without "Replace stock counts" the count isn't written at all: an order may be changing it right now.
      .update({ variant_sku: variant.variantSku, ...(options.replaceStock ? { stock_qty: variant.stockQty } : {}) })
      .eq("product_id", data.id)
      .eq("normalized_size", variant.normalizedSize);
    if (sizeError) return { productId: data.id, error: `saved, but not size ${variant.sizeLabel}: ${describeDatabaseError(sizeError, "the database refused it.")}` };
  }
  return { productId: data.id };
}
