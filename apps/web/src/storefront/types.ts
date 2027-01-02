import type { Drawing } from "./garments";

// What the store shows customers. Exact stock counts never leave the server: a size is in stock, nearly gone or sold out.

export type StoreSize = { size: string; normalized: string; inStock: boolean; low: boolean };

export type StoreProduct = {
  id: string;
  sku: string;
  href: string;
  name: string;
  description: string;
  category: string;
  color: string | null;
  material: string | null;
  // The shop's own lines on it: "Round neck, no collar".
  facts: string[];
  tags: string[];
  pricePkr: number;
  // The struck-through price; null unless it's a real discount.
  wasPkr: number | null;
  featured: boolean;
  styleGroup: string | null;
  createdAt: string;
  // Real photos only; the page shows the drawing until there is one.
  images: string[];
  drawing: Drawing;
  sizes: StoreSize[];
  // There's stock whose sizes the shop hasn't recorded: the team checks the size a customer picks.
  sizesUnknown: boolean;
  // A size is picked before ordering (sizes.ts); not for a cap, socks or anything else that comes in one size.
  needsSize: boolean;
  inStock: boolean;
};

export function productHref(sku: string): string {
  return `/product/${encodeURIComponent(sku.toLowerCase())}`;
}

// Every product, unfiltered. The plain front page is the home page (home.ts).
export const EVERYTHING = "/?view=all";

// The catalog showing one category, written exactly like the catalog's own filter links and canonical address
// (/?category=lawn+suit), so each category page has one address.
export function shopCategoryHref(category: string): string {
  return `/?${new URLSearchParams({ category: category.toLowerCase() })}`;
}

export function formatRs(amount: number): string {
  return `Rs ${Math.round(amount).toLocaleString("en-PK")}`;
}

export function titleCase(value: string): string {
  return value.replace(/(^|[\s-])(\p{L})/gu, (_, gap: string, letter: string) => gap + letter.toUpperCase());
}

// Kinds of clothing as a heading names them: "hoodie" is Hoodies, "polo shirt" Polo shirts. Other words stay as the shop
// writes them ("Kameez").
const COUNTED = /(?:shirt|hoodie|jacket|coat|blazer|trouser|tracksuit|suit|jogger|short|pant|zipper|sweater|cardigan|boxer|belt|cap|sock|chino|tee|polo|set)$/;
export function categoryName(category: string): string {
  const name = category.trim().toLowerCase();
  return name.charAt(0).toUpperCase() + name.slice(1) + (COUNTED.test(name) ? "s" : "");
}

// What /api/search answers the search box with while someone types.
export type SearchSuggestions = {
  categories: { label: string; count: number; href: string }[];
  products: { sku: string; name: string; href: string; pricePkr: number; inStock: boolean; image: string | null; drawing: Drawing }[];
  total: number;
  closest: boolean;
  colourToCheck: string | null;
  corrected: string | null;
};
