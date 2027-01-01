import type { SupabaseClient } from "@supabase/supabase-js";
import { planArrivals } from "./drafts";
import { readShopProducts, readTillItems, saveProductPlan, type PosSync } from "./store";

// New stock in the till goes on sale on the website by itself, with the report that brings it: with the till's name, price,
// stock and group. Photos follow later. A product that was archived here stays away, because its code is still known;
// one that was deleted comes back while the till has it in stock.

// What the report's answer then says, and the products that are new here or have a new size. Never throws: the report
// itself is saved, and the next one tries this again. `failed`: for the admin to show until then.
export async function addArrivals(supabase: SupabaseClient, sync: PosSync): Promise<{ sync: PosSync; productIds: string[]; failed?: boolean }> {
  try {
    if (!(await somethingToAdd(supabase, sync.unmatched))) return { sync, productIds: [] };
    const [items, products] = await Promise.all([readTillItems(supabase), readShopProducts(supabase)]);
    const plan = planArrivals(items, products);
    const error = await saveProductPlan(supabase, plan);
    if (error) throw new Error(`Could not save them: ${error.message}`);

    const added = new Set(plan.sizes.map((size) => size.variant_sku));
    const { count, inStock, items: named } = sync.unmatched;
    const unmatched = { count: count - added.size, inStock: inStock - added.size, items: named.filter(({ code }) => !added.has(code)) };
    return { sync: { ...sync, unmatched }, productIds: [...new Set(plan.sizes.map((size) => size.product_id))] };
  } catch (error) {
    console.error("The till's new items are not on the website yet", { inStock: sync.unmatched.inStock, error });
    return { sync, productIds: [], failed: true };
  }
}

// Reading the whole catalog with every report would be much, so first a look at what the answer names. Some codes stay on
// that list until a person sees to them: without a name or a price in the till, or with a product here that has the code
// but whose sizes follow others, or that somebody is still making.
async function somethingToAdd(supabase: SupabaseClient, { inStock, items }: PosSync["unmatched"]): Promise<boolean> {
  // The answer names only the first ones.
  if (inStock > items.length) return true;
  const codes = items.filter(({ name, price }) => name !== "" && price !== null).map(({ code }) => code);
  if (!codes.length) return false;
  const { data, error } = await supabase
    .from("products")
    .select("sku, status, product_variants(count)")
    .in("sku", codes)
    .returns<{ sku: string; status: string; product_variants: { count: number }[] }[]>();
  if (error) throw new Error(`Could not look for their codes: ${error.message}`);
  const unfinished = data.filter((product) => product.status === "active" && !product.product_variants[0]?.count);
  return unfinished.length > 0 || data.length < codes.length;
}
