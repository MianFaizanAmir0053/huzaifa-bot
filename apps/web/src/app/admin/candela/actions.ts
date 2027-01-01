"use server";

import type { PostgrestError } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/auth/admin";
import { afterCatalogChange } from "@/catalog/admin/catalog-data";
import type { ActionState } from "@/components/admin/form-status";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { planDrafts } from "@/pos/drafts";
import { readShopProducts, readTillItems, saveProductPlan } from "@/pos/store";

function failed(error: PostgrestError): ActionState {
  console.error("Could not add the till's items", { code: error.code, message: error.message });
  return { error: "Not finished. Press again." };
}

// Adds the till's item with this code, or everything it has in stock that isn't here yet (null), as drafts, and goes on to
// where they are completed: the product's page, or the list of drafts. Safe to press again: nothing is added twice. What
// lacks nothing doesn't wait for this: it goes on sale by itself (pos/arrivals.ts).
export async function addFromCandela(code: string | null): Promise<ActionState> {
  await requireAdmin();
  const supabase = await createSupabaseServerClient();
  const [items, products] = await Promise.all([readTillItems(supabase), readShopProducts(supabase)]);
  const plan = planDrafts(items, products, code);
  const error = await saveProductPlan(supabase, plan);
  if (error) return failed(error);

  const { products: drafts, sizes, here } = plan;
  const changed = [...new Set(sizes.map((size) => size.product_id))];
  if (changed.length) afterCatalogChange(changed);
  revalidatePath("/admin/candela");
  const [product] = changed.length ? changed : here;
  if (product && changed.length < 2) redirect(`/admin/products/${product}`);
  if (drafts.length) redirect("/admin/products?status=draft&sort=newest");
  return { message: changed.length ? `${changed.length} products have a new size.` : "Nothing left to add." };
}
