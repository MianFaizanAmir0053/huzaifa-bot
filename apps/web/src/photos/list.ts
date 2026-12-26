import "server-only";
import { createSupabaseServiceClient, productImagePublicUrl } from "@/lib/supabase/service";
import { loadStoreItems } from "@/storefront/catalog";
import { pickProducts } from "./pick";
import { countRealPhotos } from "./store";
import { MAX_PICKS, type PhotoPicks } from "./types";

export async function listPhotoProducts(q: string, limit: number): Promise<PhotoPicks> {
  const [items, photos] = await Promise.all([loadStoreItems(), countRealPhotos(createSupabaseServiceClient())]);
  const found = pickProducts(items, photos, q, Math.min(limit, MAX_PICKS));
  return {
    products: found.items.map((item) => ({
      id: item.id,
      sku: item.sku,
      name: item.name,
      category: item.category,
      color: item.color,
      pricePkr: item.pricePkr,
      photos: photos.get(item.id) ?? 0,
      image: photos.get(item.id) && item.imagePaths[0] ? productImagePublicUrl(item.imagePaths[0]) : null,
    })),
    total: found.total,
    closest: found.closest,
    corrected: found.corrected,
    done: items.filter((item) => photos.get(item.id)).length,
    all: items.length,
  };
}
