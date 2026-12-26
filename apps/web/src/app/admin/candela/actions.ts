"use server";

import type { PostgrestError } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/auth/admin";
import { afterCatalogChange, readAllProducts } from "@/catalog/admin/catalog-data";
import type { ActionState } from "@/components/admin/form-status";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { planDrafts, type ShopProduct } from "@/pos/drafts";
import { readTillItems } from "@/pos/store";

function failed(error: PostgrestError): ActionState {
  console.error("Could not add the till's items", { code: error.code, message: error.message });
  return { error: "Not finished. Press again." };
}

// Adds the till's item with this code, or everything it has in stock that isn't here yet (null), and goes on to where
// photos and sizes are added: the product's page, or the list of drafts. Safe to press again: nothing is added twice.
export async function addFromCandela(code: string | null): Promise<ActionState> {
  await requireAdmin();
  const supabase = await createSupabaseServerClient();
  const [items, products] = await Promise.all([
    readTillItems(supabase),
    readAllProducts<ShopProduct>("id, sku, category, status, product_variants(normalized_size, variant_sku)"),
  ]);
  const { drafts, sizes, here } = planDrafts(items, products, code);

  if (drafts.length) {
    const { error } = await supabase.from("products").insert(drafts);
    if (error) return failed(error);
  }
  if (sizes.length) {
    // A size that was typed in without a code is there already, and gets its code and stock.
    const { error } = await supabase.from("product_variants").upsert(sizes, { onConflict: "product_id,normalized_size" });
    if (error) return failed(error);
  }

  const changed = [...new Set(sizes.map((size) => size.product_id))];
  if (changed.length) afterCatalogChange(changed);
  revalidatePath("/admin/candela");
  const [product] = changed.length ? changed : here;
  if (product && changed.length < 2) redirect(`/admin/products/${product}`);
  if (drafts.length) redirect("/admin/products?status=draft&sort=newest");
  return { message: changed.length ? `${changed.length} products have a new size.` : "Nothing left to add." };
}
