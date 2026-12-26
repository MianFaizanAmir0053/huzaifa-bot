import { z } from "zod";

// The products page's filters, sorting and pages. The whole (light) list is filtered here rather than in the
// database, because stock is a sum over sizes, which PostgREST can't filter or sort by.

export type ProductStatus = "draft" | "active" | "archived";
export const PRODUCT_STATUSES: ProductStatus[] = ["draft", "active", "archived"];

// A size with this many pieces or fewer needs restocking (the store calls it nearly gone).
export const LOW_STOCK = 2;
export const PAGE_SIZE = 50;

export type AdminProductSummary = {
  id: string;
  sku: string;
  name: string;
  category: string;
  color: string | null;
  pricePkr: number;
  compareAtPricePkr: number | null;
  featured: boolean;
  styleGroup: string | null;
  status: ProductStatus;
  createdAt: string;
  updatedAt: string;
  thumbnailUrl: string | null;
  sizeCount: number;
  sizesInStock: number;
  totalStock: number;
  // Some size has LOW_STOCK pieces or fewer.
  lowStock: boolean;
};

export const STOCK_FILTERS = { all: "Any stock", low: `Low (${LOW_STOCK} or fewer in a size)`, out: "Sold out" } as const;
export const PRODUCT_SORTS = {
  updated: "Last edited",
  newest: "Newest",
  name: "Name",
  price: "Price: low to high",
  "price-high": "Price: high to low",
  stock: "Stock: least first",
  "stock-high": "Stock: most first",
} as const;

export type StockFilter = keyof typeof STOCK_FILTERS;
export type ProductSort = keyof typeof PRODUCT_SORTS;

// Anything unreadable in the address falls back to the default instead of failing the page.
const pageNumber = z.coerce.number().int().min(1).max(10_000).catch(1);
const searchText = z.string().trim().catch("").transform((value) => value.slice(0, 80));
const stockFilter = z.enum(Object.keys(STOCK_FILTERS) as [StockFilter, ...StockFilter[]]).catch("all");

const ListParamsSchema = z.object({
  q: searchText,
  status: z.enum(["draft", "active", "archived"]).or(z.literal("")).catch(""),
  category: z.string().trim().max(80).catch(""),
  stock: stockFilter,
  sort: z.enum(Object.keys(PRODUCT_SORTS) as [ProductSort, ...ProductSort[]]).catch("updated"),
  page: pageNumber,
});
export type ListParams = z.output<typeof ListParamsSchema>;

export type RawParams = Record<string, string | string[] | undefined>;

export const parseListParams = (raw: RawParams): ListParams => ListParamsSchema.parse({ ...raw });

const InventoryParamsSchema = z.object({ q: searchText, stock: stockFilter, page: pageNumber });
export type InventoryParams = z.output<typeof InventoryParamsSchema>;

export const parseInventoryParams = (raw: RawParams): InventoryParams => InventoryParamsSchema.parse({ ...raw });

export type PageParams = Record<string, string | number | undefined>;

// The address of a page of results, without the parts that are at their default.
export function pageHref(path: string, params: PageParams, page: number): string {
  const search = new URLSearchParams();
  const parts: PageParams = { ...params, page };
  for (const [key, value] of Object.entries(parts)) {
    if (!value || (key === "page" && value === 1) || (key === "stock" && value === "all") || (key === "sort" && value === "updated")) continue;
    search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `${path}?${query}` : path;
}

const compact = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

// Every word typed is somewhere in the text; a code is found however it's spaced ("k 12" finds K-12).
export function matchesSearch(query: string, texts: readonly (string | null)[]): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const haystack = texts.filter(Boolean).join(" ").toLowerCase();
  if (words.every((word) => haystack.includes(word))) return true;
  const wanted = compact(query);
  return wanted.length > 1 && texts.some((text) => text !== null && compact(text).includes(wanted));
}

export function filterProducts(products: readonly AdminProductSummary[], params: ListParams): AdminProductSummary[] {
  return products.filter(
    (product) =>
      (!params.status || product.status === params.status) &&
      (!params.category || product.category === params.category) &&
      (params.stock === "all" || (params.stock === "out" ? product.totalStock === 0 : product.lowStock)) &&
      matchesSearch(params.q, [product.name, product.sku, product.category, product.color, product.styleGroup]),
  );
}

const newerFirst = (a: string, b: string) => (a < b ? 1 : a > b ? -1 : 0);

export function sortProducts(products: readonly AdminProductSummary[], sort: ProductSort): AdminProductSummary[] {
  const order: Record<ProductSort, (a: AdminProductSummary, b: AdminProductSummary) => number> = {
    updated: (a, b) => newerFirst(a.updatedAt, b.updatedAt),
    newest: (a, b) => newerFirst(a.createdAt, b.createdAt),
    name: (a, b) => a.name.localeCompare(b.name, "en", { numeric: true, sensitivity: "base" }),
    price: (a, b) => a.pricePkr - b.pricePkr,
    "price-high": (a, b) => b.pricePkr - a.pricePkr,
    stock: (a, b) => a.totalStock - b.totalStock,
    "stock-high": (a, b) => b.totalStock - a.totalStock,
  };
  return [...products].sort((a, b) => order[sort](a, b) || a.sku.localeCompare(b.sku, "en", { numeric: true }));
}

export type Page<T> = { items: T[]; page: number; pageCount: number; total: number; from: number; to: number };

// A page past the end shows the last one (the list shrank since the link was made).
export function paginate<T>(items: readonly T[], page: number, size = PAGE_SIZE): Page<T> {
  const pageCount = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(Math.max(1, page), pageCount);
  const start = (current - 1) * size;
  const slice = items.slice(start, start + size);
  return { items: slice, page: current, pageCount, total: items.length, from: slice.length ? start + 1 : 0, to: start + slice.length };
}

export function categoriesOf(products: readonly { category: string }[]): string[] {
  return [...new Set(products.map((product) => product.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, "en"));
}
