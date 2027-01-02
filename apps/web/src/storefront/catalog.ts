import "server-only";
import { cache } from "react";
import { withFacts } from "@/catalog/facts";
import { isMissingSchema } from "@/catalog/repository";
import { hasUnknownSizes, isInStock } from "@/catalog/search";
import { createSupabaseServiceClient, productImagePublicUrl } from "@/lib/supabase/service";
import { loadHolds, withoutHeld, type Holds } from "@/orders/holds";
import { DEFAULT_SHOP_SETTINGS, type ShopSettings } from "@/shop/settings";
import { loadShopSettings } from "@/shop/settings-store";
import { isOnSale, type StoreItem } from "./filter";
import { drawingOf, type Drawing } from "./garments";
import { recordedSizes, sizePicker } from "./sizes";
import { productHref, type StoreProduct } from "./types";

// The live catalog for the store. Customers are anonymous and the tables are closed to them (RLS), so it is read with
// the service role here and only active products, without stock counts, leave the server.

// PostgREST answers at most 1,000 rows per request.
const PAGE = 1_000;
const MAX_PRODUCTS = 10_000;
// Every instance keeps a copy this long.
const CACHE_MS = 20_000;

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
  product_images: { id: string; storage_path: string; sort_order: number; ai_description: string | null; sample?: unknown }[];
};

const BASE_COLUMNS =
  "id, sku, name, description, category, color, material, style_tags, aliases, price_pkr, created_at, product_variants(size_label, normalized_size, stock_qty), product_images(id, storage_path, sort_order, ai_description, sample:ai_attributes->sample)";
const STORE_COLUMNS = `${BASE_COLUMNS}, compare_at_price_pkr, featured, style_group`;

let cached: { items: StoreItem[]; at: number } | undefined;
let loading: Promise<StoreItem[]> | undefined;

// After an admin edit, this instance shows it at once; others within CACHE_MS.
export function forgetStoreCatalog(): void {
  cached = undefined;
}

function toItem(row: Row, holds: Holds): StoreItem {
  // A "photo coming soon" picture (photos/store.ts) is for the WhatsApp bot. The site draws the garment instead.
  const images = row.product_images.filter((image) => image.sample !== true).sort((a, b) => a.sort_order - b.sort_order || a.id.localeCompare(b.id));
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
    variants: withoutHeld(row.id, row.product_variants.map((variant) => ({ size: variant.size_label, normalizedSize: variant.normalized_size, stockQty: variant.stock_qty })), holds),
    imagePaths: images.map((image) => image.storage_path),
    aiText: images.map((image) => image.ai_description ?? "").join(" ").trim(),
  };
}

async function fetchItems(columns: string): Promise<StoreItem[]> {
  const client = createSupabaseServiceClient();
  // Pieces that somebody has paid for are no longer for sale.
  const holding = loadHolds(client);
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
    const holds = await holding;
    items.push(...data.map((row) => toItem(row, holds)));
    if (data.length < PAGE) break;
  }
  return items;
}

// What the shop's own lines say of each piece (/admin/facts) belongs to it here too.
let told: { items: StoreItem[]; lines: ShopSettings["productFacts"]; result: StoreItem[] } | undefined;

// Every published product.
export async function loadStoreItems(options: { fresh?: boolean } = {}): Promise<StoreItem[]> {
  const [items, { productFacts }] = await Promise.all([loadAllItems(options.fresh ?? false), getShop()]);
  if (told?.items !== items || told.lines !== productFacts) told = { items, lines: productFacts, result: [...withFacts(items, productFacts)] };
  return told.result;
}

// Without them, for the page that writes them.
export const loadPlainItems = (): Promise<StoreItem[]> => loadAllItems(false);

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
    facts: [...(item.facts ?? [])],
    tags: item.styleTags,
    pricePkr: item.pricePkr,
    wasPkr: isOnSale(item) ? item.compareAtPricePkr : null,
    featured: item.featured,
    styleGroup: item.styleGroup,
    createdAt: item.createdAt,
    images: item.imagePaths.map(productImagePublicUrl),
    drawing: drawingOf(item),
    sizes: recordedSizes(item),
    sizesUnknown: hasUnknownSizes(item),
    needsSize: sizePicker(item) !== null,
    inStock: isInStock(item),
  };
}

export type Colorway = { href: string; color: string; image: string | null; drawing: Drawing; current: boolean; inStock: boolean };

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
      drawing: drawingOf(other),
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
