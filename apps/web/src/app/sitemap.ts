import type { MetadataRoute } from "next";
import { getAppBaseUrl } from "@/config/env";
import { loadStoreItems } from "@/storefront/catalog";
import { categoryTiles } from "@/storefront/filter";
import { productHref } from "@/storefront/types";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = getAppBaseUrl();
  if (!base) return [];
  const items = await loadStoreItems().catch(() => []);
  return [
    { url: base, changeFrequency: "daily", priority: 1 },
    { url: `${base}/shop`, changeFrequency: "daily", priority: 0.9 },
    { url: `${base}/help`, changeFrequency: "monthly", priority: 0.3 },
    ...categoryTiles(items).map((category) => ({ url: `${base}/shop?category=${encodeURIComponent(category.value)}`, changeFrequency: "daily" as const, priority: 0.7 })),
    ...items.map((item) => ({ url: `${base}${productHref(item.sku)}`, changeFrequency: "weekly" as const, priority: 0.6 })),
  ];
}
