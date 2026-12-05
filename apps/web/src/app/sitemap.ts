import type { MetadataRoute } from "next";
import { getAppBaseUrl } from "@/config/env";
import { loadStoreItems } from "@/storefront/catalog";
import { categoryTiles } from "@/storefront/filter";
import { liveLandingPages, upcomingDrops } from "@/storefront/landing";
import { landingHref } from "@/landing/pages";
import { productHref } from "@/storefront/types";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = getAppBaseUrl();
  if (!base) return [];
  const [items, live, drops] = await Promise.all([loadStoreItems().catch(() => []), liveLandingPages(), upcomingDrops()]);
  const collections = [...live, ...drops];
  return [
    { url: base, changeFrequency: "daily", priority: 1 },
    { url: `${base}/shop`, changeFrequency: "daily", priority: 0.9 },
    { url: `${base}/help`, changeFrequency: "monthly", priority: 0.3 },
    ...(collections.length ? [{ url: `${base}/collections`, changeFrequency: "weekly" as const, priority: 0.7 }] : []),
    ...collections.map((page) => ({ url: `${base}${landingHref(page.slug)}`, lastModified: page.updatedAt, changeFrequency: "weekly" as const, priority: 0.8 })),
    ...categoryTiles(items).map((category) => ({ url: `${base}/shop?category=${encodeURIComponent(category.value)}`, changeFrequency: "daily" as const, priority: 0.7 })),
    ...items.map((item) => ({ url: `${base}${productHref(item.sku)}`, changeFrequency: "weekly" as const, priority: 0.6 })),
  ];
}
