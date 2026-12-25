import type { CatalogItem } from "./search";

// Product codes in a customer's message. The website's "Chat on WhatsApp" button writes "code HZ101-MAR" and the
// product's page link; customers write "#K12", "sku k-12" or just "hz101 mar". Codes are compared without case, spaces,
// hyphens, underscores or dots, so "hz101-mar", "HZ101 MAR" and "HZ101_MAR" are one code, as are "K 12" and "K-12".

type CodedProduct = Pick<CatalogItem, "id" | "sku">;
type Run = { text: string; start: number; end: number };

// Urdu and Arabic keyboards may write ۱۲ or ١٢ for 12 (one character each, so positions don't move).
export const asciiDigits = (text: string) => text.replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 0xf));

export function codeKey(code: string): string {
  return asciiDigits(code).toUpperCase().replace(/[^A-Z0-9]/g, "");
}

// "code K12", "Code: K12", "Code No. K12", "kod K12", "sku K12", "کوڈ K12", "#K12". The code must follow right after.
const CODE_WORD = /(?<![\p{L}\p{N}])(?:code|kod|sku)(?![\p{L}])(?:\s*(?:no|number|nambar|num)(?![\p{L}])\.?)?\s*[:#=.-]?\s*|کوڈ\s*(?:نمبر\s*)?[:#=.-]?\s*|#\s*/giu;
// A product page on the website: /product/<code in lower case>.
const PAGE_PATH = /\/product\/([A-Za-z0-9._~%-]+)/gi;
// What may stand between the parts of one code: "HZ101 MAR", "HZ101-MAR", "HZ101 - MAR", "K.12"; not ". " (a full stop).
const JOINER = /^(?:[ \t]{1,2}|[ \t]?[-_][ \t]?|\.)$/;
const MAX_PARTS = 4;
// "order #1024", "order no 1024", "آرڈر 1024": an order's number, never a product code.
const ORDER_BEFORE = /(?:\border|\bparcel|آرڈر|پارسل)\s*(?:no\.?|number|nambar|num|نمبر)?\s*[:#]?\s*$/iu;
// A message that is just a number ("4500", "4500?").
const WHOLE_NUMBER = /^\s*\d+\s*[?!]*\s*$/;

// Parts written apart with only spaces join where letters meet digits ("K 12", "HZ101 MAR"), never digit to digit
// ("size 32 2") or word to word.
function joinable(text: string, left: Run, right: Run): boolean {
  const gap = text.slice(left.end, right.start);
  if (!JOINER.test(gap)) return false;
  return /\S/.test(gap) || /\d$/.test(left.text) !== /^\d/.test(right.text);
}

// Whether a code may be read where it's written. On its own, without "code" or "#" before it, a code must contain a
// digit (a plain "abaya" is a word, even if some product's code is ABAYA) and three characters. Shops whose till gives
// plain item numbers (2001, 4500) have all-digit codes, but in a sentence a number is far more often a budget, a price or
// an order number ("3000 ka hai?", "mera budget 4500 hai", "parcel 1024"): one counts only after code, sku or #, in a
// product page link, or as the whole message. Digits joined to more digits by a comma or a dot are an amount ("3,500",
// "4.5"), never a code.
function codeAllowed(text: string, raw: string, key: string, start: number, end: number, bare: boolean): boolean {
  const number = /^\d+$/.test(key);
  const inAmount = /[.,]/.test(raw) || /\d[.,]$/.test(text.slice(Math.max(0, start - 2), start)) || /^[.,]\d/.test(text.slice(end, end + 2));
  if (number && inAmount) return false;
  if (!bare) return true;
  if (!/\d/.test(key) || key.length < 3) return false;
  return !number || WHOLE_NUMBER.test(text);
}

// The catalog products a message names by code, in the order they appear, each once, at most `limit`. Codes that
// aren't in the catalog (an archived product) are ignored: the rest of the message is searched as usual.
export function productsByCode<T extends CodedProduct>(text: string, catalog: readonly T[], limit = 3): T[] {
  if (!text.trim() || catalog.length === 0) return [];
  const byKey = new Map<string, T[]>();
  for (const product of catalog) {
    const key = codeKey(product.sku);
    if (key) byKey.set(key, [...(byKey.get(key) ?? []), product]);
  }
  const source = asciiDigits(text);
  const runs: Run[] = [...source.matchAll(/[A-Za-z0-9]+/g)].map((match) => ({ text: match[0], start: match.index, end: match.index + match[0].length }));
  // "K-12" written exactly as a product's code picks that product when another one's code is "K12".
  const exactOr = (products: T[], raw: string) => {
    const exact = products.filter((product) => product.sku.toUpperCase() === raw.toUpperCase());
    return exact.length ? exact : products;
  };

  // The longest code starting at runs[from], and the index of its last part.
  const longest = (from: number, bare: boolean): { last: number; products: T[] } | null => {
    for (let last = Math.min(runs.length - 1, from + MAX_PARTS - 1); last >= from; last -= 1) {
      let together = true;
      for (let at = from; at < last && together; at += 1) together = joinable(source, runs[at]!, runs[at + 1]!);
      if (!together) continue;
      const raw = source.slice(runs[from]!.start, runs[last]!.end);
      const key = codeKey(raw);
      const products = byKey.get(key);
      if (!products || !codeAllowed(source, raw, key, runs[from]!.start, runs[last]!.end, bare)) continue;
      return { last, products: exactOr(products, raw) };
    }
    return null;
  };

  const found: { at: number; products: T[] }[] = [];
  for (const match of source.matchAll(CODE_WORD)) {
    const end = match.index + match[0].length;
    const from = runs.findIndex((run) => run.start === end);
    if (from === -1) continue;
    if (match[0].startsWith("#") && ORDER_BEFORE.test(source.slice(Math.max(0, match.index - 24), match.index))) continue;
    const hit = longest(from, false);
    if (hit) found.push({ at: match.index, products: hit.products });
  }
  for (const match of source.matchAll(PAGE_PATH)) {
    let code = match[1]!;
    try {
      code = decodeURIComponent(code);
    } catch {
      // A broken %-escape: compare it as written.
    }
    const products = byKey.get(codeKey(code));
    if (products) found.push({ at: match.index, products: exactOr(products, code.replace(/\.+$/, "")) });
  }
  for (let from = 0; from < runs.length; ) {
    const hit = longest(from, true);
    if (hit) found.push({ at: runs[from]!.start, products: hit.products });
    from = hit ? hit.last + 1 : from + 1;
  }

  const result: T[] = [];
  for (const entry of found.sort((a, b) => a.at - b.at)) {
    for (const product of entry.products) {
      if (result.length < limit && !result.some((kept) => kept.id === product.id)) result.push(product);
    }
  }
  return result;
}
