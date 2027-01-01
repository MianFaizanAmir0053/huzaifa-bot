import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { describeDatabaseError, migrationNeeded, readStoreFields, readWithStoreColumns, writeWithStoreFields, type StoreColumns } from "./catalog-data";
import { copySkuBase, nextCopySku } from "./copy-sku";
import { notedIn } from "../last-piece";
import { isMissingSchema } from "../repository";

type CopyRow = StoreColumns & {
  sku: string;
  name: string;
  description: string;
  category: string;
  color: string | null;
  material: string | null;
  style_tags: string[];
  aliases: string[];
  price_pkr: number;
  product_variants: { size_label: string; normalized_size: string; stock_qty: number; variant_sku: string | null }[];
};

// Copies a product into a new draft: every field and size, but no photos, no stock and no size codes (those are
// unique). The size that was noted for a last piece is only that piece's, so it isn't copied. Never featured: that is for
// the owner to choose. Callers must requireAdmin first.
export async function copyProduct(productId: string, mode: "copy" | "color"): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const supabase = await createSupabaseServerClient();
  const { data: source, error: sourceError } = await readWithStoreColumns(
    "sku, name, description, category, color, material, style_tags, aliases, price_pkr, product_variants(size_label, normalized_size, stock_qty, variant_sku)",
    (columns) => supabase.from("products").select(columns).eq("id", productId).maybeSingle<CopyRow>(),
  );
  if (sourceError || !source) return { ok: false, error: "Product not found." };

  const store = readStoreFields(source);
  let styleGroup = store.styleGroup;
  if (mode === "color" && !styleGroup) {
    styleGroup = source.sku.toUpperCase();
    const { error } = await supabase.from("products").update({ style_group: styleGroup }).eq("id", productId);
    if (error) return { ok: false, error: isMissingSchema(error) ? migrationNeeded("Linking colours needs") : describeDatabaseError(error, "Could not link the colours.") };
  }

  const taken = new Set([source.sku]);
  // "_" matches any character here, so this may find a few codes too many: harmless.
  const { data: similar } = await supabase.from("products").select("sku").like("sku", `${copySkuBase(source.sku)}%`).limit(1_000).returns<{ sku: string }[]>();
  for (const { sku } of similar ?? []) taken.add(sku);

  // Another tab could take the code in between: try the next one.
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const sku = nextCopySku(source.sku, taken);
    const saved = await writeWithStoreFields({ compareAtPricePkr: store.compareAtPricePkr, featured: false, styleGroup }, (storeColumns) =>
      supabase
        .from("products")
        .insert({
          sku,
          name: source.name,
          description: source.description,
          category: source.category,
          color: mode === "color" ? null : source.color,
          material: source.material,
          style_tags: source.style_tags,
          aliases: source.aliases,
          price_pkr: source.price_pkr,
          status: "draft",
          ...storeColumns,
        })
        .select("id")
        .single<{ id: string }>(),
    );
    if (!saved.ok) return { ok: false, error: saved.error };
    const { data: created, error } = saved.result;
    if (error) {
      if (error.code === "23505") {
        taken.add(sku);
        continue;
      }
      return { ok: false, error: describeDatabaseError(error, "Could not copy the product.") };
    }

    const lastPiece = notedIn(source.product_variants);
    const sizes = lastPiece ? [lastPiece.unknown] : source.product_variants;
    if (sizes.length) {
      const { error: sizesError } = await supabase
        .from("product_variants")
        .insert(sizes.map((variant) => ({ product_id: created.id, size_label: variant.size_label, normalized_size: variant.normalized_size, stock_qty: 0 })));
      // The draft is still worth opening; its sizes can be added there.
      if (sizesError) console.error("Copying sizes failed", { productId, code: sizesError.code, message: sizesError.message });
    }
    return { ok: true, id: created.id };
  }
  return { ok: false, error: "Could not find a free code for the copy. Try again." };
}
