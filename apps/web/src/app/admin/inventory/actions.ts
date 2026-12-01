"use server";

import { z } from "zod";
import { requireAdmin } from "@/auth/admin";
import { describeDatabaseError, migrationNeeded } from "@/catalog/admin/catalog-data";
import { isMissingSchema } from "@/catalog/repository";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { forgetStoreCatalog } from "@/storefront/catalog";

const AdjustSchema = z.object({
  variantId: z.uuid(),
  delta: z.number().int().min(-999_999).max(999_999).refine((delta) => delta !== 0),
});

export type StockResult = { ok: true; stock: number } | { ok: false; error: string };

// Changes one size's stock by a difference, so an order confirmed since the page opened isn't overwritten. Answers
// with the count the database now has. The page isn't revalidated: a size that no longer fits the filter would vanish
// from under the owner's finger, and the page keeps its own totals. Admin pages are never cached, so others are fresh.
export async function adjustStock(input: { variantId: string; delta: number }): Promise<StockResult> {
  await requireAdmin();
  const parsed = AdjustSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Enter a whole number, 0 or more." };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("adjust_variant_stock", { p_variant_id: parsed.data.variantId, p_delta: parsed.data.delta });
  if (error) {
    if (isMissingSchema(error)) return { ok: false, error: migrationNeeded("Quick stock changes need") };
    if (error.code === "P0002") return { ok: false, error: "This size was removed. Reload the page." };
    return { ok: false, error: describeDatabaseError(error, "Could not change the stock. Try again.") };
  }
  forgetStoreCatalog();
  return { ok: true, stock: Number(data) };
}
