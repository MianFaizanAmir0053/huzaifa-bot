import type { MetadataRoute } from "next";
import { getAppBaseUrl } from "@/config/env";
import { getShop, loadStoreItems } from "@/storefront/catalog";
import { categoryTiles } from "@/storefront/filter";
import { pagesOf } from "@/storefront/pages";
import { productHref, shopCategoryHref } from "@/storefront/types";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = getAppBaseUrl();
  if (!base) return [];
  const [shop, items] = await Promise.all([getShop(), loadStoreItems().catch(() => [])]);
  return [
    { url: base, changeFrequency: "daily", priority: 1 },
    { url: `${base}/brands`, changeFrequency: "daily", priority: 0.6 },
    ...pagesOf(shop).map(({ href }) => ({ url: `${base}${href}`, changeFrequency: "monthly" as const, priority: 0.3 })),
    ...categoryTiles(items).map((category) => ({ url: `${base}${shopCategoryHref(category.value)}`, changeFrequency: "daily" as const, priority: 0.7 })),
    ...items.map((item) => ({ url: `${base}${productHref(item.sku)}`, changeFrequency: "weekly" as const, priority: 0.6 })),
  ];
}
