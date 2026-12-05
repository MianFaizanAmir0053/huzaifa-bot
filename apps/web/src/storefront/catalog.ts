import "server-only";
import { cache } from "react";
import { compareSizes } from "@/catalog/admin/validation";
import { isMissingSchema } from "@/catalog/repository";
import { createSupabaseServiceClient, productImagePublicUrl } from "@/lib/supabase/service";
import { DEFAULT_SHOP_SETTINGS, type ShopSettings } from "@/shop/settings";
import { loadShopSettings } from "@/shop/settings-store";
import { isInStock, isOnSale, type StoreItem } from "./filter";
import { hiddenProductIds } from "./landing";
import { productHref, type StoreProduct } from "./types";

// The live catalog for the store. Customers are anonymous and the tables are closed to them (RLS), so it is read with
// the service role here and only active products, without stock counts, leave the server.

// PostgREST answers at most 1,000 rows per request.
const PAGE = 1_000;
const MAX_PRODUCTS = 10_000;
// Every instance keeps a copy this long; checkout always reads fresh stock and prices.
const CACHE_MS = 20_000;
// Sizes with this many pieces or fewer are shown as nearly gone.
const LOW_STOCK = 2;

type Row = {
  id: string;
  sku: string;
  name: string;
  description: string;
  category: string;
  color: string | null;
  material: string | null;
  style_tags: string[] | null;
  aliases: string[] | null;
  price_pkr: number;
  compare_at_price_pkr?: number | null;
  featured?: boolean;
  style_group?: string | null;
  created_at: string;
  product_variants: { size_label: string; normalized_size: string; stock_qty: number }[];
  product_images: { id: string; storage_path: string; sort_order: number; ai_description: string | null }[];
};

const BASE_COLUMNS =
  "id, sku, name, description, category, color, material, style_tags, aliases, price_pkr, created_at, product_variants(size_label, normalized_size, stock_qty), product_images(id, storage_path, sort_order, ai_description)";
const STORE_COLUMNS = `${BASE_COLUMNS}, compare_at_price_pkr, featured, style_group`;

let cached: { items: StoreItem[]; at: number } | undefined;
let loading: Promise<StoreItem[]> | undefined;

// After an admin edit, this instance shows it at once; others within CACHE_MS.
export function forgetStoreCatalog(): void {
  cached = undefined;
}

function toItem(row: Row): StoreItem {
  const images = [...row.product_images].sort((a, b) => a.sort_order - b.sort_order || a.id.localeCompare(b.id));
  return {
    id: row.id,
    sku: row.sku,
    name: row.name,
    description: row.description,
    category: row.category,
    color: row.color,
    material: row.material,
    styleTags: row.style_tags ?? [],
    aliases: row.aliases ?? [],
    pricePkr: row.price_pkr,
    compareAtPricePkr: row.compare_at_price_pkr ?? null,
    featured: row.featured ?? false,
    styleGroup: row.style_group ?? null,
    createdAt: row.created_at,
    variants: row.product_variants.map((variant) => ({ size: variant.size_label, normalizedSize: variant.normalized_size, stockQty: variant.stock_qty })),
    imagePaths: images.map((image) => image.storage_path),
    aiText: images.map((image) => image.ai_description ?? "").join(" ").trim(),
  };
}

async function fetchItems(columns: string): Promise<StoreItem[]> {
  const client = createSupabaseServiceClient();
  const items: StoreItem[] = [];
  for (let from = 0; from < MAX_PRODUCTS; from += PAGE) {
    const { data, error } = await client
      .from("products")
      .select(columns)
      .eq("status", "active")
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, from + PAGE - 1)
      .returns<Row[]>();
    if (error) {
      // Before the storefront migration there are no sale prices, colours or featured items yet.
      if (columns !== BASE_COLUMNS && isMissingSchema(error)) return fetchItems(BASE_COLUMNS);
      throw new Error(`Could not load the catalog: ${error.message}`);
    }
    items.push(...data.map(toItem));
    if (data.length < PAGE) break;
  }
  return items;
}

// Everything for sale, without the pieces waiting for a drop to open. That is worked out on every call, so a drop
// opens on the minute; `withUnreleased` keeps them, for an admin's preview.
export async function loadStoreItems(options: { fresh?: boolean; withUnreleased?: boolean } = {}): Promise<StoreItem[]> {
  const [items, hidden] = await Promise.all([loadAllItems(options.fresh ?? false), options.withUnreleased ? null : hiddenProductIds()]);
  return hidden?.size ? items.filter((item) => !hidden.has(item.id)) : items;
}

async function loadAllItems(fresh: boolean): Promise<StoreItem[]> {
  if (fresh) {
    const items = await fetchItems(STORE_COLUMNS);
    cached = { items, at: Date.now() };
    return items;
  }
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.items;
  loading ??= fetchItems(STORE_COLUMNS)
    .then((items) => {
      cached = { items, at: Date.now() };
      return items;
    })
    .finally(() => {
      loading = undefined;
    });
  try {
    return await loading;
  } catch (error) {
    // A short database hiccup shows the last known catalog rather than an error page.
    if (cached) return cached.items;
    throw error;
  }
}

export function toStoreProduct(item: StoreItem): StoreProduct {
  return {
    id: item.id,
    sku: item.sku,
    href: productHref(item.sku),
    name: item.name,
    description: item.description,
    category: item.category,
    color: item.color,
    material: item.material,
    tags: item.styleTags,
    pricePkr: item.pricePkr,
    wasPkr: isOnSale(item) ? item.compareAtPricePkr : null,
    featured: item.featured,
    styleGroup: item.styleGroup,
    createdAt: item.createdAt,
    images: item.imagePaths.map(productImagePublicUrl),
    sizes: [...item.variants]
      .sort((a, b) => compareSizes(a.normalizedSize, b.normalizedSize))
      .map((variant) => ({ size: variant.size, normalized: variant.normalizedSize, inStock: variant.stockQty > 0, low: variant.stockQty > 0 && variant.stockQty <= LOW_STOCK })),
    inStock: isInStock(item),
  };
}

export type Colorway = { href: string; color: string; image: string | null; current: boolean; inStock: boolean };

// The same design in its other colours (including this one), or nothing when there is only one.
export function colorwaysOf(all: readonly StoreItem[], item: StoreItem): Colorway[] {
  if (!item.styleGroup) return [];
  const group = all.filter((other) => other.styleGroup === item.styleGroup && other.color);
  if (group.length < 2) return [];
  return [...group]
    .sort((a, b) => a.sku.localeCompare(b.sku, "en", { numeric: true }))
    .map((other) => ({
      href: productHref(other.sku),
      color: other.color ?? other.name,
      image: other.imagePaths[0] ? productImagePublicUrl(other.imagePaths[0]) : null,
      current: other.id === item.id,
      inStock: isInStock(other),
    }));
}

// Once per request. A settings outage must not take the whole store down.
export const getShop = cache(async (): Promise<ShopSettings> => {
  try {
    return await loadShopSettings(createSupabaseServiceClient());
  } catch (error) {
    console.error("Shop settings unavailable", error instanceof Error ? error.message : error);
    return DEFAULT_SHOP_SETTINGS;
  }
});
