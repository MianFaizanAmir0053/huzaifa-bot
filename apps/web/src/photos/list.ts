import "server-only";
import { createSupabaseServiceClient, productImagePublicUrl } from "@/lib/supabase/service";
import { getShop, loadStoreItems } from "@/storefront/catalog";
import { pickProducts } from "./pick";
import { lastPieces } from "./sizes";
import { countRealPhotos } from "./store";
import { MAX_PICKS, type PhotoPicks, type SizeProduct } from "./types";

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

// As it is now, not as the website last read it: pieces are sold all day.
export async function listSizeProducts(): Promise<SizeProduct[]> {
  const [items, shop] = await Promise.all([loadStoreItems({ fresh: true }), getShop()]);
  return lastPieces(items, shop.storefront.sizeGuide).map(({ item, sizes, noted }) => ({
    id: item.id,
    sku: item.sku,
    name: item.name,
    category: item.category,
    color: item.color,
    pricePkr: item.pricePkr,
    image: item.imagePaths[0] ? productImagePublicUrl(item.imagePaths[0]) : null,
    sizes,
    noted,
  }));
}
