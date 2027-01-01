"use server";

import { z } from "zod";
import { requireAdmin } from "@/auth/admin";
import { PriceChangeSchema, changedPrice, describePriceChange, type PriceChange } from "@/catalog/admin/bulk-price";
import { afterCatalogChange, batches, describeDatabaseError, migrationNeeded, readAllProducts, readStoreFields, type StoreFields } from "@/catalog/admin/catalog-data";
import { deleteProducts } from "@/catalog/admin/product-removal";
import { getPublishBlockers } from "@/catalog/admin/validation";
import { isMissingSchema } from "@/catalog/repository";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { ActionState } from "./actions";

const ids = z.array(z.uuid()).min(1, "Select some products first.").max(500, "Select at most 500 products at a time.");

const BulkSchema = z.discriminatedUnion("action", [
  z.object({ action: z.enum(["publish", "draft", "archive", "feature", "unfeature"]), ids }),
  z.object({ action: z.literal("price"), ids, change: PriceChangeSchema }),
  z.object({ action: z.literal("delete"), ids, confirm: z.string().trim().regex(/^delete$/i, "Type DELETE to confirm.") }),
]);
export type BulkInput = z.input<typeof BulkSchema>;

// `details`: one line per product that was left out, and why.
export type BulkResult = ActionState & { details?: string[] };

type BulkProduct = StoreFields & { id: string; sku: string; name: string; category: string; pricePkr: number; status: string; hasPhoto: boolean; variantCount: number };

async function loadProducts(productIds: readonly string[]): Promise<BulkProduct[]> {
  type Row = { id: string; sku: string; name: string; category: string; price_pkr: number; status: string; product_images: { sample: unknown }[]; product_variants: { count: number }[] };
  const products: BulkProduct[] = [];
  for (const batch of batches(productIds)) {
    const rows = await readAllProducts<Row>("id, sku, name, category, price_pkr, status, product_images(sample:ai_attributes->sample), product_variants(count)", { column: "id", in: batch });
    products.push(
      ...rows.map((row) => ({
        id: row.id,
        sku: row.sku,
        name: row.name,
        category: row.category,
        pricePkr: row.price_pkr,
        status: row.status,
        ...readStoreFields(row),
        // A sample picture ("photo coming soon") isn't a photo of the product.
        hasPhoto: row.product_images.some((image) => image.sample !== true),
        variantCount: row.product_variants[0]?.count ?? 0,
      })),
    );
  }
  return products;
}

const products = (count: number) => `${count} product${count === 1 ? "" : "s"}`;

// The same values for all of them; the error that stopped it, or null.
async function updateAll(productIds: readonly string[], values: Record<string, unknown>): Promise<string | null> {
  const supabase = await createSupabaseServerClient();
  for (const batch of batches(productIds)) {
    const { error } = await supabase.from("products").update(values).in("id", batch);
    if (error) return isMissingSchema(error) ? migrationNeeded("Featured products need") : describeDatabaseError(error, "Could not change the products.");
  }
  return null;
}

async function publish(productIds: readonly string[]): Promise<BulkResult> {
  const ready: string[] = [];
  const details: string[] = [];
  let withoutPhoto = 0;
  for (const product of await loadProducts(productIds)) {
    const blockers = getPublishBlockers(product);
    if (blockers.length) {
      details.push(`${product.sku}: ${blockers.join(" ")}`);
      continue;
    }
    ready.push(product.id);
    if (!product.hasPhoto) withoutPhoto += 1;
  }
  const error = ready.length ? await updateAll(ready, { status: "active" }) : null;
  if (error) return { error };
  if (!ready.length) return { error: `Nothing published: ${products(details.length)} still need something.`, details };
  const noPhoto = withoutPhoto ? ` ${withoutPhoto} ${withoutPhoto === 1 ? "has" : "have"} no photo yet: customers see a drawing until one is added.` : "";
  return { message: `Published ${products(ready.length)}.${noPhoto}${details.length ? ` ${products(details.length)} skipped:` : ""}`, details };
}

// Prices differ, so each product is saved on its own, and only if its price is still the one the change was worked
// out from: a price edited meanwhile isn't overwritten.
async function changePrices(productIds: readonly string[], change: PriceChange): Promise<BulkResult> {
  const supabase = await createSupabaseServerClient();
  const details: string[] = [];
  let changed = 0;
  const save = async (product: BulkProduct) => {
    const next = changedPrice(product.pricePkr, change);
    if (next === null) return void details.push(`${product.sku}: left alone (no price yet, or nothing would remain).`);
    if (next === product.pricePkr) return;
    // A was price the new price has caught up with is no longer a discount.
    const endsSale = product.compareAtPricePkr !== null && product.compareAtPricePkr <= next;
    const { data, error } = await supabase
      .from("products")
      .update({ price_pkr: next, ...(endsSale ? { compare_at_price_pkr: null } : {}) })
      .eq("id", product.id)
      .eq("price_pkr", product.pricePkr)
      .select("id");
    if (error) details.push(`${product.sku}: ${describeDatabaseError(error, "could not be saved.")}`);
    else if (!data.length) details.push(`${product.sku}: its price was edited meanwhile, so it was left alone.`);
    else {
      changed += 1;
      if (endsSale) details.push(`${product.sku}: its was price was removed (no longer higher than the price).`);
    }
  };
  for (const group of batches(await loadProducts(productIds), 10)) await Promise.all(group.map(save));
  return { [changed || !details.length ? "message" : "error"]: `Changed the price of ${products(changed)} (${describePriceChange(change)}).`, details };
}

export async function bulkUpdateProducts(input: BulkInput): Promise<BulkResult> {
  await requireAdmin();
  const parsed = BulkSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the selection." };
  const request = parsed.data;
  const productIds = [...new Set(request.ids)];

  let result: BulkResult;
  try {
    if (request.action === "publish") result = await publish(productIds);
    else if (request.action === "price") result = await changePrices(productIds, request.change);
    else if (request.action === "delete") {
      const { deleted, error } = await deleteProducts(productIds);
      result = error ? { error: deleted.length ? `Deleted ${products(deleted.length)}, then stopped: ${error}` : error } : { message: `Deleted ${products(deleted.length)} for good.` };
    } else {
      const change = { draft: { status: "draft" }, archive: { status: "archived" }, feature: { featured: true }, unfeature: { featured: false } }[request.action];
      const done = { draft: "Moved to draft:", archive: "Archived:", feature: "Featured on the store home page:", unfeature: "No longer featured:" }[request.action];
      const error = await updateAll(productIds, change);
      result = error ? { error } : { message: `${done} ${products(productIds.length)}.` };
    }
  } catch (error) {
    console.error("Bulk product change failed", { action: request.action, message: error instanceof Error ? error.message : String(error) });
    result = { error: "Could not change the products. Try again." };
  }
  afterCatalogChange(request.action === "delete" ? [] : productIds);
  return result;
}
