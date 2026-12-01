import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { CONFIG_BUCKET } from "@/shop/settings-store";
import { codeKey } from "../import/chat-export";
import { PRODUCT_IMAGES_BUCKET, batches, describeDatabaseError } from "./catalog-data";

// Deletes products for good, then their photo files. Sizes and photo rows go with the product; past orders keep the
// name, code and price they were placed with. Callers must requireAdmin first.
export async function deleteProducts(productIds: readonly string[]): Promise<{ deleted: string[]; error?: string }> {
  const supabase = await createSupabaseServerClient();
  const deleted: string[] = [];
  const files: string[] = [];
  let failure: string | undefined;

  for (const ids of batches(productIds)) {
    const { data: photos, error: photosError } = await supabase.from("product_images").select("product_id, storage_path").in("product_id", ids).returns<{ product_id: string; storage_path: string }[]>();
    if (photosError) {
      failure = describeDatabaseError(photosError, "Could not delete the products.");
      break;
    }
    const { data: gone, error } = await supabase.from("products").delete().in("id", ids).select("id, sku").returns<{ id: string; sku: string }[]>();
    if (error) {
      failure = describeDatabaseError(error, "Could not delete the products.");
      break;
    }
    const goneIds = new Set(gone.map((product) => product.id));
    deleted.push(...gone.map((product) => product.sku));
    files.push(...photos.filter((photo) => goneIds.has(photo.product_id)).map((photo) => photo.storage_path));
  }

  // The rows are gone either way; a file that stays behind only takes up space.
  const service = createSupabaseServiceClient();
  for (const paths of batches(files)) {
    const { error } = await service.storage.from(PRODUCT_IMAGES_BUCKET).remove(paths);
    if (error) console.error("Product image file removal failed", { files: paths.length, message: error.message });
  }
  // The bulk import remembers which photos a code had, so a product imported again later would come back without them.
  for (const skus of batches(deleted)) {
    const { error } = await service.storage.from(CONFIG_BUCKET).remove(skus.map((sku) => `catalog-imports/${codeKey(sku)}.json`));
    if (error) console.error("Import record removal failed", { products: skus.length, message: error.message });
  }
  return { deleted, ...(failure ? { error: failure } : deleted.length ? {} : { error: "Product not found." }) };
}
