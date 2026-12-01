import { compareSizes, normalizeSize } from "../catalog/admin/validation";
import { extractFilters, hasProductIntent, searchCatalog, type CatalogItem } from "../catalog/search";
import { colorOf } from "../catalog/vocabulary";

// The shop page: what the address bar asks for, applied to the live catalog. Search understands the same English,
// Roman Urdu and Urdu words as the WhatsApp bot ("laal kameez"), because it uses the same search.

export type StoreItem = CatalogItem & {
  compareAtPricePkr: number | null;
  featured: boolean;
  styleGroup: string | null;
};

export const SORTS = {
  featured: "Featured",
  newest: "Newest",
  "price-asc": "Price: low to high",
  "price-desc": "Price: high to low",
} as const;
export type Sort = keyof typeof SORTS;

export type ShopQuery = {
  q: string;
  category: string;
  colors: string[];
  sizes: string[];
  min: number | null;
  max: number | null;
  sale: boolean;
  inStock: boolean;
  sort: Sort;
  page: number;
};

export type Facet = { value: string; label: string; count: number; selected: boolean };

export type ShopResult = {
  items: StoreItem[];
  total: number;
  page: number;
  pages: number;
  // True when nothing matched the search words and the closest items are shown instead.
  closest: boolean;
  facets: { categories: Facet[]; colors: Facet[]; sizes: Facet[]; priceMin: number; priceMax: number };
};

export const PAGE_SIZE = 24;

type Params = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined): string => (Array.isArray(value) ? (value[0] ?? "") : (value ?? "")).trim();

// "a,b" or a repeated parameter (a plain HTML form sends ?color=a&color=b).
function list(value: string | string[] | undefined): string[] {
  const parts = (Array.isArray(value) ? value : [value ?? ""]).flatMap((part) => part.split(","));
  return [...new Set(parts.map((part) => part.trim().toLowerCase()).filter(Boolean))].slice(0, 20);
}

function amount(value: string): number | null {
  const digits = value.replace(/[,\s]/g, "");
  return /^\d{1,9}$/.test(digits) ? Number(digits) : null;
}

export function parseShopQuery(params: Params): ShopQuery {
  const sort = first(params.sort);
  const page = Number(first(params.page));
  return {
    q: first(params.q).slice(0, 100),
    category: first(params.category).toLowerCase().slice(0, 80),
    colors: list(params.color),
    sizes: list(params.size).map(normalizeSize),
    min: amount(first(params.min)),
    max: amount(first(params.max)),
    sale: first(params.sale) === "1",
    inStock: first(params.stock) === "1",
    sort: sort in SORTS ? (sort as Sort) : "featured",
    page: Number.isInteger(page) && page > 0 ? Math.min(page, 1_000) : 1,
  };
}

// The address for a query, leaving out everything that is at its default. Changing a filter goes back to page 1.
export function shopHref(query: ShopQuery, change: Partial<ShopQuery> = {}): string {
  const next = { ...query, page: 1, ...change };
  const params = new URLSearchParams();
  if (next.q) params.set("q", next.q);
  if (next.category) params.set("category", next.category);
  if (next.colors.length) params.set("color", next.colors.join(","));
  if (next.sizes.length) params.set("size", next.sizes.join(","));
  if (next.min !== null) params.set("min", String(next.min));
  if (next.max !== null) params.set("max", String(next.max));
  if (next.sale) params.set("sale", "1");
  if (next.inStock) params.set("stock", "1");
  if (next.sort !== "featured") params.set("sort", next.sort);
  if (next.page > 1) params.set("page", String(next.page));
  const text = params.toString();
  return text ? `/shop?${text}` : "/shop";
}

export function hasFilters(query: ShopQuery): boolean {
  return Boolean(query.category || query.colors.length || query.sizes.length || query.min !== null || query.max !== null || query.sale || query.inStock);
}

export const isInStock = (item: CatalogItem): boolean => item.variants.some((variant) => variant.stockQty > 0);
export const isOnSale = (item: StoreItem): boolean => item.compareAtPricePkr !== null && item.compareAtPricePkr > item.pricePkr;

const colorValue = (item: CatalogItem): string | null => item.color?.trim().toLowerCase() || null;

// A colour filter means the shade as written ("navy blue") or its family word ("blue" also finds "Royal Blue").
function matchesColor(item: CatalogItem, wanted: readonly string[]): boolean {
  const own = colorValue(item);
  if (!own) return false;
  return wanted.some((value) => own === value || own.split(/[\s/,&-]+/).some((word) => word === value || (colorOf(word) ?? word) === (colorOf(value) ?? value)));
}

function searchItems(items: readonly StoreItem[], q: string): { items: StoreItem[]; closest: boolean } {
  const term = q.toLowerCase().replace(/\s+/g, " ").trim();
  if (!term) return { items: [...items], closest: false };
  const byId = new Map(items.map((item) => [item.id, item]));
  const direct = items.filter((item) => item.sku.toLowerCase() === term || item.name.toLowerCase().includes(term));
  const filters = extractFilters(q);
  if (!hasProductIntent(filters)) return { items: direct, closest: false };
  const result = searchCatalog(items, filters, Math.max(3, items.length));
  const matches = result.matches.map((hit) => byId.get(hit.product.id)!);
  const found = [...new Set([...direct, ...matches])];
  if (found.length) return { items: found, closest: false };
  return { items: result.alternatives.map((hit) => byId.get(hit.product.id)!), closest: result.alternatives.length > 0 };
}

type Part = "category" | "color" | "size" | "price" | "sale" | "stock";

function passes(item: StoreItem, query: ShopQuery, skip?: Part): boolean {
  if (skip !== "category" && query.category && item.category.toLowerCase() !== query.category) return false;
  if (skip !== "color" && query.colors.length && !matchesColor(item, query.colors)) return false;
  if (skip !== "size" && query.sizes.length && !item.variants.some((variant) => variant.stockQty > 0 && query.sizes.includes(normalizeSize(variant.normalizedSize)))) return false;
  if (skip !== "price" && query.min !== null && item.pricePkr < query.min) return false;
  if (skip !== "price" && query.max !== null && item.pricePkr > query.max) return false;
  if (skip !== "sale" && query.sale && !isOnSale(item)) return false;
  if (skip !== "stock" && query.inStock && !isInStock(item)) return false;
  return true;
}

function tally(items: readonly StoreItem[], values: (item: StoreItem) => Iterable<string>): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) for (const value of new Set(values(item))) counts.set(value, (counts.get(value) ?? 0) + 1);
  return counts;
}

function facets(counts: Map<string, number>, selected: readonly string[], order: (a: [string, number], b: [string, number]) => number): Facet[] {
  // A selected value stays visible at 0, so it can be switched off again.
  for (const value of selected) if (!counts.has(value)) counts.set(value, 0);
  return [...counts.entries()].sort(order).map(([value, count]) => ({ value, label: value, count, selected: selected.includes(value) }));
}

const byCount = (a: [string, number], b: [string, number]) => b[1] - a[1] || a[0].localeCompare(b[0]);

export function applyShopQuery(all: readonly StoreItem[], query: ShopQuery, pageSize = PAGE_SIZE): ShopResult {
  const searched = searchItems(all, query.q);
  const base = searched.items;
  const items = base.filter((item) => passes(item, query));

  // Sold-out items never push ones you can buy off the first page.
  const stockFirst = (a: StoreItem, b: StoreItem) => Number(isInStock(b)) - Number(isInStock(a));
  const newest = (a: StoreItem, b: StoreItem) => b.createdAt.localeCompare(a.createdAt) || a.sku.localeCompare(b.sku);
  if (query.sort === "newest") items.sort((a, b) => stockFirst(a, b) || newest(a, b));
  else if (query.sort === "price-asc") items.sort((a, b) => stockFirst(a, b) || a.pricePkr - b.pricePkr || newest(a, b));
  else if (query.sort === "price-desc") items.sort((a, b) => stockFirst(a, b) || b.pricePkr - a.pricePkr || newest(a, b));
  // A search keeps its best-match order.
  else if (!query.q) items.sort((a, b) => stockFirst(a, b) || Number(b.featured) - Number(a.featured) || newest(a, b));

  const pages = Math.max(1, Math.ceil(items.length / pageSize));
  const page = Math.min(query.page, pages);
  // Sizes as the owner writes them ("2-3Y"), not the squeezed form they're compared by ("23Y").
  const sizeLabels = new Map(base.flatMap((item) => item.variants.map((variant) => [normalizeSize(variant.normalizedSize), variant.size.trim()] as const)));
  const prices = base.filter((item) => passes(item, query, "price")).map((item) => item.pricePkr);

  return {
    items: items.slice((page - 1) * pageSize, page * pageSize),
    total: items.length,
    page,
    pages,
    closest: searched.closest,
    facets: {
      categories: facets(tally(base.filter((item) => passes(item, query, "category")), (item) => [item.category.toLowerCase()]), query.category ? [query.category] : [], byCount),
      colors: facets(
        tally(base.filter((item) => passes(item, query, "color")), (item) => {
          const color = colorValue(item);
          return color ? [color] : [];
        }),
        query.colors,
        byCount,
      ),
      sizes: facets(
        tally(base.filter((item) => passes(item, query, "size")), (item) => item.variants.filter((variant) => variant.stockQty > 0).map((variant) => normalizeSize(variant.normalizedSize))),
        query.sizes,
        (a, b) => compareSizes(a[0], b[0]),
      ).map((facet) => ({ ...facet, label: sizeLabels.get(facet.value) ?? facet.value })),
      priceMin: prices.length ? Math.min(...prices) : 0,
      priceMax: prices.length ? Math.max(...prices) : 0,
    },
  };
}

export type CategoryTile = { value: string; count: number; image: string | null; fromPkr: number };

// Categories with something to buy, biggest first, each with the photo of its newest (or featured) item.
export function categoryTiles(items: readonly StoreItem[]): CategoryTile[] {
  const groups = new Map<string, StoreItem[]>();
  for (const item of items) {
    if (!isInStock(item)) continue;
    const key = item.category.toLowerCase();
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return [...groups.entries()]
    .map(([value, members]) => {
      const cover = [...members].sort((a, b) => Number(b.featured) - Number(a.featured) || b.createdAt.localeCompare(a.createdAt)).find((item) => item.imagePaths.length);
      return { value, count: members.length, image: cover?.imagePaths[0] ?? null, fromPkr: Math.min(...members.map((item) => item.pricePkr)) };
    })
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
}

// Same design in other colours first, then the same category, closest in price.
export function relatedItems(all: readonly StoreItem[], item: StoreItem, limit = 4): StoreItem[] {
  return all
    .filter((other) => other.id !== item.id && isInStock(other) && !(item.styleGroup && other.styleGroup === item.styleGroup))
    .map((other) => ({
      other,
      score:
        (other.category.toLowerCase() === item.category.toLowerCase() ? 100 : 0) +
        other.styleTags.filter((tag) => item.styleTags.includes(tag)).length * 5 +
        (other.material && other.material.toLowerCase() === item.material?.toLowerCase() ? 5 : 0) -
        (Math.abs(other.pricePkr - item.pricePkr) / Math.max(1, item.pricePkr)) * 10,
    }))
    .sort((a, b) => b.score - a.score || a.other.sku.localeCompare(b.other.sku))
    .slice(0, limit)
    .map(({ other }) => other);
}
