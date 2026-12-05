import "server-only";
import { isMissingSchema } from "@/catalog/repository";
import { createSupabaseServiceClient, productImagePublicUrl } from "@/lib/supabase/service";
import { isUpcomingDrop, unreleasedProductIds } from "@/landing/drops";
import { pageItems, pageState, toLandingPage, type LandingPage, type LandingPageRow } from "@/landing/pages";
import { readLandingRows } from "@/landing/read";
import { isInStock, type StoreItem } from "./filter";

// Landing pages for the store, read with the service role (customers can't read the table). Drafts and scheduled
// pages are in this list too: every caller decides what a visitor may see with pageState().

const CACHE_MS = 20_000;
const MAX_PAGES = 500;

let cached: { pages: LandingPage[]; at: number } | undefined;
let loading: Promise<LandingPage[]> | undefined;

// After an admin edit, this instance shows it at once; others within CACHE_MS.
export function forgetLandingPages(): void {
  cached = undefined;
}

async function fetchPages(): Promise<LandingPage[]> {
  const client = createSupabaseServiceClient();
  const { data, error } = await readLandingRows((columns) =>
    client
      .from("landing_pages")
      .select(columns)
      .order("published_at", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false })
      .limit(MAX_PAGES)
      .returns<LandingPageRow[]>(),
  );
  if (error) {
    // Until the landing pages migration is applied the store simply has none.
    if (isMissingSchema(error)) return [];
    throw new Error(`Could not load landing pages: ${error.message}`);
  }
  return (data ?? []).map(toLandingPage);
}

export async function loadLandingPages(): Promise<LandingPage[]> {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.pages;
  loading ??= fetchPages()
    .then((pages) => {
      cached = { pages, at: Date.now() };
      return pages;
    })
    .finally(() => {
      loading = undefined;
    });
  try {
    return await loading;
  } catch (error) {
    // A short database hiccup shows the last known pages rather than an error.
    if (cached) return cached.pages;
    throw error;
  }
}

// Live pages, featured first, then the newest. Never throws: a page list must not take the store down.
export async function liveLandingPages(now = Date.now()): Promise<LandingPage[]> {
  try {
    const pages = await loadLandingPages();
    return pages.filter((page) => pageState(page, now) === "live").sort((a, b) => Number(b.featured) - Number(a.featured));
  } catch (error) {
    console.error("Landing pages unavailable", error instanceof Error ? error.message : error);
    return [];
  }
}

// Drops scheduled for later, the soonest first: their links show a countdown. Never throws, like the above.
export async function upcomingDrops(now = Date.now()): Promise<LandingPage[]> {
  try {
    const pages = await loadLandingPages();
    return pages
      .filter((page) => isUpcomingDrop(page, now))
      .sort((a, b) => new Date(a.publishedAt!).getTime() - new Date(b.publishedAt!).getTime());
  } catch (error) {
    console.error("Landing pages unavailable", error instanceof Error ? error.message : error);
    return [];
  }
}

// Products the store must not show yet: they wait for a drop to open. When the pages can't be read at all, nothing
// is hidden rather than the store going down; ordering one is still refused by the database.
export async function hiddenProductIds(now = Date.now()): Promise<Set<string>> {
  try {
    return unreleasedProductIds(await loadLandingPages(), now);
  } catch (error) {
    console.error("Drops unavailable; hiding nothing", error instanceof Error ? error.message : error);
    return new Set();
  }
}

export async function findLandingPage(slug: string): Promise<LandingPage | null> {
  const pages = await loadLandingPages();
  return pages.find((page) => page.slug === slug) ?? null;
}

// The picture for a page's card and link previews: its cover photo, else the first photo of its first product.
export function landingImage(page: LandingPage, items: readonly StoreItem[]): string | null {
  if (page.heroImagePath) return productImagePublicUrl(page.heroImagePath);
  const first = pageItems(page.productIds, items, isInStock).find((item) => item.imagePaths.length);
  return first ? productImagePublicUrl(first.imagePaths[0]!) : null;
}
