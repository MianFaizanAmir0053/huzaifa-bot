import { NextResponse, type NextRequest } from "next/server";
import { loadStoreItems, toStoreProduct } from "@/storefront/catalog";
import { suggest } from "@/storefront/filter";
import { sizeToOpen } from "@/storefront/sizes";
import { shopCategoryHref, type SearchSuggestions } from "@/storefront/types";

// What the website's search box shows while typing. Only what the public catalog already shows.
export async function GET(request: NextRequest) {
  const q = (request.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 100);
  if (q.length < 2) return NextResponse.json({ categories: [], products: [], total: 0, closest: false, colourToCheck: null, corrected: null } satisfies SearchSuggestions);
  try {
    const found = suggest(await loadStoreItems(), q);
    const body: SearchSuggestions = {
      categories: found.categories.map(({ value, count }) => ({ label: value, count, href: `${shopCategoryHref(value)}&q=${encodeURIComponent(q)}` })),
      products: found.items.map((item) => {
        const { sku, name, href, pricePkr, inStock, images, drawing } = toStoreProduct(item);
        const size = sizeToOpen(item, found.size);
        return { sku, name, href: size ? `${href}?size=${encodeURIComponent(size)}` : href, pricePkr, inStock, image: images[0] ?? null, drawing };
      }),
      total: found.total,
      closest: found.closest,
      colourToCheck: found.colourToCheck,
      corrected: found.corrected,
    };
    return NextResponse.json(body, { headers: { "Cache-Control": "public, max-age=20" } });
  } catch (error) {
    console.error("Search suggestions failed", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Search is unavailable" }, { status: 503 });
  }
}
