import type { CatalogItem } from "../catalog/search";
import { byStock } from "../catalog/search";
import type { ProductImageMimeType } from "../catalog/admin/validation";
import { searchItems } from "../storefront/filter";

const plain = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();

// Whether the typed text is this product's whole name or its code.
export const isExactly = (product: { name: string; sku: string }, typed: string): boolean => {
  const text = plain(typed);
  return text !== "" && (plain(product.name) === text || plain(product.sku) === text);
};

const wordsOf = (text: string): string[] => text.toLowerCase().replace(/['’]/g, "").match(/[\p{L}\p{N}]+/gu) ?? [];

// For a list that is on the phone already: every typed word is in the code, the name, the kind or the colour. The product
// whose exact name or code it is comes first.
export function matching<T extends { name: string; sku: string; category: string; color: string | null }>(products: readonly T[], typed: string): T[] {
  const wanted = wordsOf(typed);
  return products
    .filter(({ sku, name, category, color }) => {
      const words = wordsOf([sku, name, category, color].join(" "));
      // "tshirt" is in "T-Shirt" too.
      return wanted.every((word) => words.some((one) => one.includes(word)) || (word.length > 3 && words.join("").includes(word)));
    })
    .sort((a, b) => Number(isExactly(b, typed)) - Number(isExactly(a, typed)));
}

export type Picked<T> = { items: T[]; total: number; closest: boolean; corrected: string | null };

// Nothing typed: the products that still need a photo, most in stock first. Typed: the website's own search, with the
// product whose exact name or code it is on top.
export function pickProducts<T extends CatalogItem>(items: readonly T[], photos: ReadonlyMap<string, number>, q: string, limit: number): Picked<T> {
  if (!q.trim()) {
    const missing = items.filter((item) => !photos.get(item.id)).sort(byStock);
    return { items: missing.slice(0, limit), total: missing.length, closest: false, corrected: null };
  }
  const exact = items.filter((item) => isExactly(item, q));
  const found = searchItems(items, q);
  const rest = exact.length && found.closest ? [] : found.items.filter((item) => !exact.includes(item));
  const all = [...exact, ...rest];
  return { items: all.slice(0, limit), total: all.length, closest: !exact.length && found.closest, corrected: exact.length ? null : found.corrected };
}

// What the file really is, by its first bytes: the name and type a browser sends prove nothing.
export function imageTypeOf(bytes: Uint8Array): ProductImageMimeType | null {
  const starts = (at: number, ...expected: number[]) => expected.every((value, index) => bytes[at + index] === value);
  if (starts(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (starts(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (starts(0, 0x52, 0x49, 0x46, 0x46) && starts(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp";
  return null;
}
