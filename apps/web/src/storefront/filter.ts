import { isKidsWord, readAge } from "../agent/fit";
import { compareSizes, normalizeSize, sizeKey } from "../catalog/admin/validation";
import { byStock, extractFilters, firstOfEach, hasSizeInStock, hasUnknownColour, hasUnknownSizes, isInStock, withoutNameLetters, type CatalogItem } from "../catalog/search";
import { AGES, sameWearer, SEASONS, traitsOf, type Age, type Season } from "../catalog/traits";
import { colorOf, tokenize } from "../catalog/vocabulary";
import { isGenericTerm, nameHas, readWords, termIsNear, termScore, type Term } from "../catalog/words";
import { ageSize, sizesOffered } from "./sizes";
import { EVERYTHING, formatRs } from "./types";

// The shop page: what the address bar asks for, applied to the live catalog. Search understands the same English,
// Roman Urdu and Urdu words as the WhatsApp bot ("laal kameez"), because it uses the same search.

export type StoreItem = CatalogItem & {
  compareAtPricePkr: number | null;
  featured: boolean;
  styleGroup: string | null;
};

export const SORTS = {
  photos: "Photos first",
  stock: "Most in stock",
  featured: "Featured",
  newest: "Newest",
  "price-asc": "Price: low to high",
  "price-desc": "Price: high to low",
} as const;
export type Sort = keyof typeof SORTS;
export const DEFAULT_SORT: Sort = "photos";

export type ShopQuery = {
  q: string;
  category: string;
  colors: string[];
  sizes: string[];
  seasons: Season[];
  age: Age | "";
  min: number | null;
  max: number | null;
  sale: boolean;
  inStock: boolean;
  sort: Sort;
  page: number;
};

export type Facet = { value: string; label: string; count: number; selected: boolean };

// Letters, a waist in inches or a child's age: three scales, never mixed in one list.
export type SizeGroup = { kind: "letter" | "waist" | "age"; sizes: Facet[] };

export type ShopResult = {
  // One card per design, the first of its colours that fits, from the top of the list to the end of this page.
  items: StoreItem[];
  // Everything that fits, each colour counted, as in the filters. `shown`: how many of them the cards so far stand for.
  total: number;
  shown: number;
  page: number;
  pages: number;
  // The one size asked for, in the filter or the search ("nike hoodie L"): its cards open with that size picked.
  size: string | null;
  // True when nothing matched the search words and the closest items are shown instead.
  closest: boolean;
  // The colour searched for, when the items shown fit but nobody wrote their colour down: the shop can check it.
  colourToCheck: string | null;
  // The search as it was read when a word was mistyped ("nike hoodie" for "nike hodie").
  corrected: string | null;
  // With a size asked for: how many of the items aren't known to be in stock in it, so the shop checks. They're last.
  sizesToCheck: number;
  facets: {
    categories: Facet[];
    colors: Facet[];
    sizes: SizeGroup[];
    seasons: Facet[];
    ages: Facet[];
    // A few round prices: "Up to Rs 2,500".
    prices: Facet[];
    priceMin: number;
    priceMax: number;
    // How many are sold out: a filter that changes nothing isn't offered.
    soldOut: number;
  };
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
  const age = first(params.age).toLowerCase();
  return {
    q: first(params.q).slice(0, 100),
    category: first(params.category).toLowerCase().slice(0, 80),
    colors: list(params.color),
    sizes: [...new Set(list(params.size).map(sizeKey))],
    seasons: list(params.season).filter((value): value is Season => Object.hasOwn(SEASONS, value)),
    age: Object.hasOwn(AGES, age) ? (age as Age) : "",
    min: amount(first(params.min)),
    max: amount(first(params.max)),
    sale: first(params.sale) === "1",
    inStock: first(params.stock) === "1",
    sort: sort in SORTS ? (sort as Sort) : DEFAULT_SORT,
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
  if (next.seasons.length) params.set("season", next.seasons.join(","));
  if (next.age) params.set("age", next.age);
  if (next.min !== null) params.set("min", String(next.min));
  if (next.max !== null) params.set("max", String(next.max));
  if (next.sale) params.set("sale", "1");
  if (next.inStock) params.set("stock", "1");
  if (next.sort !== DEFAULT_SORT) params.set("sort", next.sort);
  if (next.page > 1) params.set("page", String(next.page));
  const text = params.toString();
  return text ? `/?${text}` : EVERYTHING;
}

export function hasFilters(query: ShopQuery): boolean {
  return Boolean(query.category || query.colors.length || query.sizes.length || query.seasons.length || query.age || query.min !== null || query.max !== null || query.sale || query.inStock);
}

export const isOnSale = (item: StoreItem): boolean => item.compareAtPricePkr !== null && item.compareAtPricePkr > item.pricePkr;

const colorValue = (item: CatalogItem): string | null => item.color?.trim().toLowerCase() || null;

// A colour filter means the shade as written ("navy blue") or its family word ("blue" also finds "Royal Blue").
function matchesColor(item: CatalogItem, wanted: readonly string[]): boolean {
  const own = colorValue(item);
  if (!own) return false;
  return wanted.some((value) => own === value || own.split(/[\s/,&-]+/).some((word) => word === value || (colorOf(word) ?? word) === (colorOf(value) ?? value)));
}

type Searched<T> = { items: T[]; closest: boolean; colourToCheck?: string; corrected: string | null };

const LETTER_SIZE = /^(?:s|m|l)$/i;

// A child's age in a search: "kids 10 years", "10y", "boys jeans 8", but not "kids 3 piece" or "2 kids".
function ageIn(q: string): number | undefined {
  const words = tokenize(q);
  const isAge = (word: string, next = "") => /^(?:[1-9]|1[0-7])$/.test(word) && !/^(?:pieces?|pcs?|packs?|pairs?)$/.test(next) && !isKidsWord(next);
  return readAge(q) ?? (words.some(isKidsWord) ? Number(words.find((word, at) => isAge(word, words[at + 1]))) || undefined : undefined);
}

// The size in a search: "tracksuit xl", "jacket l", "jeans 32", "kids 10y". A number that's in a product's name is that
// name's.
function sizeIn(items: readonly CatalogItem[], q: string): string | undefined {
  const age = ageIn(q);
  if (age) return ageSize(age);
  const words = withoutNameLetters(q).trim().split(/\s+/);
  const letter = words.length > 1 ? words.find((word) => LETTER_SIZE.test(word)) : undefined;
  const size = extractFilters(q).size ?? (letter ? normalizeSize(letter) : undefined);
  if (size && !/^\d+$/.test(size)) return size;
  const number = size ?? tokenize(q).find((token) => /^\d{2}$/.test(token));
  return number && items.some((item) => item.variants.some((variant) => normalizeSize(variant.normalizedSize) === number)) ? number : undefined;
}

// Every word has to fit: "nike hoodie" is Nike's hoodies, not every hoodie. Best fit first, then most in stock.
// When nothing has all of them, the items that have the most, marked as the closest.
export function searchItems<T extends CatalogItem>(items: readonly T[], q: string): Searched<T> {
  if (!q.trim()) return { items: [...items], closest: false, corrected: null };
  const { maxPrice } = extractFilters(q);
  const size = sizeIn(items, q);
  const options = { partial: true, minPrefix: tokenize(q).length === 1 ? 2 : 3 };
  const isAge = size !== undefined && size.endsWith("Y");
  const skip = (token: string) => token === String(maxPrice ?? "") || (size !== undefined && normalizeSize(token) === size) || (isAge && /^\d{1,2}y?$/.test(token));
  const read = readWords(items, q, { ...options, skip });
  const { corrected } = read;
  // Only small talk ("on", "free"): look for it as written.
  const terms: Term[] = read.terms.length || size || maxPrice ? read.terms : tokenize(q).map((value) => ({ kind: "word", value }));

  // The last garment is the one they want; an earlier one describes it ("jeans jacket", "polo sweater").
  const garment = terms.findLast((term) => term.kind === "category");
  const optional = (term: Term) => (term.kind === "category" && term !== garment) || isGenericTerm(term);
  // "New", "branded": higher when a name has it, but never a reason to hide the rest, unless it's all they typed.
  const mild = terms.map((term) => isGenericTerm(term) && terms.some((other) => !isGenericTerm(other)));
  const score = (item: T, term: Term) => Math.max(termScore(item, term, options), term !== garment && term.kind === "category" && term.value === "jeans" ? termScore(item, { kind: "word", value: "denim" }) : 0);
  const phrase = corrected ?? q;
  const wholePhrase = tokenize(phrase).length > 1 && !(terms.length === 1 && terms[0]!.kind === "category");
  const forKids = terms.some((term) => term.kind === "audience" && ["kids", "boys", "girls"].includes(term.value));
  // In stock in the size (1), still to be checked (0), or not in it (-1). A piece whose sizes aren't recorded may have
  // it, but a child's has no 32 inch waist.
  const fitsSize = (item: T): number => {
    if (!size) return 0;
    if (isAge) return ["check", "in"].indexOf(comesInSize(item, [size]) ?? "");
    if (hasSizeInStock(item, size)) return 1;
    return hasUnknownSizes(item) && (forKids || traitsOf(item).age !== "kids") ? 0 : -1;
  };

  const rated = items.map((item) => ({
    item,
    scores: terms.map((term) => score(item, term)),
    affordable: !maxPrice || item.pricePkr <= maxPrice,
    size: fitsSize(item),
    named: wholePhrase && nameHas(item, phrase) ? 1 : 0,
  }));
  type Rated = (typeof rated)[number];
  const total = (entry: Rated) => entry.scores.reduce((sum, value) => sum + value, 0) + entry.named;
  const ranked = (list: Rated[], rank: (entry: Rated) => number) => list.sort((x, y) => rank(y) - rank(x) || y.size - x.size || byStock(x.item, y.item)).map((entry) => entry.item);

  const fits = rated.filter((entry) => entry.affordable && entry.size >= 0);
  const all = fits.filter((entry) => entry.scores.every((value, index) => value > 0 || mild[index]));
  if (all.length) return { items: ranked(all, total), closest: false, corrected };
  const needed = terms.map((term) => !optional(term));
  const enough = needed.some(Boolean) ? fits.filter((entry) => entry.scores.every((value, index) => value > 0 || !needed[index])) : [];
  if (enough.length) return { items: ranked(enough, total), closest: false, corrected };

  // "Black hoodie", and no hoodie is known to be black: the ones whose colour nobody wrote down, not black jeans.
  const shade = terms.find((term) => term.kind === "color");
  const unsure = shade && terms.some((term, index) => needed[index] && term.kind !== "color")
    ? fits.filter((entry) => hasUnknownColour(entry.item) && entry.scores.every((value, index) => value > 0 || !needed[index] || terms[index]!.kind === "color"))
    : [];
  if (unsure.length) return { items: ranked(unsure, total), closest: true, colourToCheck: shade!.value, corrected };

  const share = (entry: Rated) =>
    entry.scores.reduce((sum, value, index) => sum + (value > 0 ? (needed[index] ? 1 : 0.2) : termIsNear(entry.item, terms[index]!) ? 0.4 : 0), 0);
  const best = Math.max(0, ...rated.map(share));
  if (best === 0) return { items: [], closest: false, corrected };
  const close = rated.filter((entry) => share(entry) > best - 0.2);
  return { items: ranked(close, (entry) => (entry.affordable ? 100 : 0) + total(entry)), closest: true, corrected };
}

// `size`: the one in the search, as in ShopResult.
export type Suggestions = { categories: { value: string; count: number }[]; items: StoreItem[]; total: number; size: string | null; closest: boolean; colourToCheck: string | null; corrected: string | null };

const searchedSize = (items: readonly StoreItem[], q: string): string | null => {
  const size = q ? sizeIn(items, q) : undefined;
  return size ? sizeKey(size) : null;
};

// What the search box shows while typing: the categories the matches are in, and the best few of them.
export function suggest(items: readonly StoreItem[], q: string, limit = 6): Suggestions {
  const found = searchItems(items, q);
  const categories = found.closest ? [] : [...tally(found.items, (item) => [item.category.toLowerCase()])].sort(byCount).slice(0, 4);
  return { categories: categories.map(([value, count]) => ({ value, count })), items: found.items.slice(0, limit), total: found.items.length, size: searchedSize(items, q), closest: found.closest, colourToCheck: found.colourToCheck ?? null, corrected: found.corrected };
}

// Whether a piece comes in one of the sizes: in stock, or usual for such a piece and still to be checked.
function comesInSize(item: CatalogItem, sizes: readonly string[]): "in" | "check" | null {
  const offered = sizesOffered(item);
  return sizes.some((size) => offered.get(size) === "in") ? "in" : sizes.some((size) => offered.has(size)) ? "check" : null;
}

type Part = "category" | "color" | "size" | "season" | "age" | "price" | "sale" | "stock";

function passes(item: StoreItem, query: ShopQuery, skip?: Part): boolean {
  if (skip !== "category" && query.category && item.category.toLowerCase() !== query.category) return false;
  if (skip !== "color" && query.colors.length && !matchesColor(item, query.colors)) return false;
  if (skip !== "size" && query.sizes.length && !comesInSize(item, query.sizes)) return false;
  if (skip !== "season" && query.seasons.length && !query.seasons.includes(traitsOf(item).season)) return false;
  if (skip !== "age" && query.age && traitsOf(item).age !== query.age) return false;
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

// Values with names of their own, always in the same order.
const named = (counts: Map<string, number>, selected: readonly string[], labels: Record<string, string>): Facet[] => {
  const order = Object.keys(labels);
  return facets(counts, selected, (a, b) => order.indexOf(a[0]) - order.indexOf(b[0])).map((facet) => ({ ...facet, label: labels[facet.value]! }));
};

const byCount = (a: [string, number], b: [string, number]) => b[1] - a[1] || a[0].localeCompare(b[0]);

const sizeKind = (size: string): SizeGroup["kind"] => (/^\d+Y$/.test(size) ? "age" : /^\d/.test(size) ? "waist" : "letter");

function sizeGroups(counts: Map<string, number>, selected: readonly string[]): SizeGroup[] {
  const sizes = facets(counts, selected, (a, b) => compareSizes(a[0], b[0])).map((facet) => ({ ...facet, label: sizeKind(facet.value) === "age" ? facet.value.slice(0, -1) : facet.value.replace("/", "-") }));
  return (["letter", "waist", "age"] as const).map((kind) => ({ kind, sizes: sizes.filter((facet) => sizeKind(facet.value) === kind) })).filter((group) => group.sizes.length);
}

// Round prices to tap instead of typing one: about a quarter, half and three quarters of the items cost no more.
export function priceSteps(prices: readonly number[]): number[] {
  const sorted = [...prices].sort((a, b) => a - b);
  const steps = [0.25, 0.5, 0.75].map((share) => {
    const price = sorted[Math.floor(share * sorted.length)] ?? 0;
    const unit = price >= 10_000 ? 1_000 : 500;
    return Math.round(price / unit) * unit;
  });
  return [...new Set(steps)].filter((step) => step >= sorted[0]! && step < sorted.at(-1)!);
}

// "Newest" means something once some pieces came in after the rest: not when the whole catalog was loaded in one day.
export function hasNewArrivals(items: readonly StoreItem[]): boolean {
  const days = items.map((item) => item.createdAt.slice(0, 10));
  const latest = days.reduce((last, day) => (day > last ? day : last), "");
  return days.filter((day) => day === latest).length * 2 < days.length;
}

// The orders worth offering, always with the one that's on.
export function sortsFor(items: readonly StoreItem[], current: Sort): Sort[] {
  const pointless = new Set<Sort>([...(items.some((item) => item.featured) ? [] : (["featured"] as const)), ...(hasNewArrivals(items) ? [] : (["newest"] as const))]);
  return (Object.keys(SORTS) as Sort[]).filter((sort) => sort === current || !pointless.has(sort));
}

// One card per design: the first of its colours stands for it, and the card shows the others as dots
// (catalog.ts colorwaysOf). `count`: how many of the items that is.
function designsOf(items: readonly StoreItem[]): { item: StoreItem; count: number }[] {
  const designs = new Map<string, { item: StoreItem; count: number }>();
  for (const item of items) {
    const key = item.styleGroup && item.color ? `group ${item.styleGroup}` : item.id;
    const design = designs.get(key);
    if (design) design.count += 1;
    else designs.set(key, { item, count: 1 });
  }
  return [...designs.values()];
}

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
  else if (query.sort === "featured") items.sort((a, b) => stockFirst(a, b) || Number(b.featured) - Number(a.featured) || newest(a, b));
  else if (query.sort === "stock") items.sort((a, b) => byStock(a, b) || newest(a, b));
  // Most pieces have no photo yet: what can be seen comes first. A search keeps its best-match order.
  else if (!query.q) items.sort((a, b) => stockFirst(a, b) || Number(b.imagePaths.length > 0) - Number(a.imagePaths.length > 0) || byStock(a, b) || newest(a, b));
  // What's known to be in stock in their size comes before what has to be checked, unless they sorted by price or date.
  if (query.sizes.length && ["photos", "stock", "featured"].includes(query.sort)) {
    const known = (item: StoreItem) => Number(comesInSize(item, query.sizes) === "in");
    items.sort((a, b) => known(b) - known(a));
  }

  const designs = designsOf(items);
  const pages = Math.max(1, Math.ceil(designs.length / pageSize));
  const page = Math.min(query.page, pages);
  const cards = designs.slice(0, page * pageSize);
  const prices = base.filter((item) => passes(item, query, "price")).map((item) => item.pricePkr);
  const size = query.sizes.length === 1 ? query.sizes[0]! : query.sizes.length ? null : searchedSize(all, query.q);
  const sizesAsked = query.sizes.length ? query.sizes : size && !searched.closest ? [size] : [];

  return {
    items: cards.map(({ item }) => item),
    total: items.length,
    shown: cards.reduce((sum, { count }) => sum + count, 0),
    page,
    pages,
    size,
    closest: searched.closest,
    colourToCheck: searched.colourToCheck ?? null,
    corrected: searched.corrected,
    sizesToCheck: sizesAsked.length ? items.filter((item) => comesInSize(item, sizesAsked) !== "in").length : 0,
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
      sizes: sizeGroups(tally(base.filter((item) => passes(item, query, "size")), (item) => sizesOffered(item).keys()), query.sizes),
      seasons: named(tally(base.filter((item) => passes(item, query, "season")), (item) => [traitsOf(item).season]), query.seasons, SEASONS),
      ages: named(tally(base.filter((item) => passes(item, query, "age")), (item) => [traitsOf(item).age]), query.age ? [query.age] : [], AGES),
      prices: priceSteps(prices).map((step) => ({ value: String(step), label: `Up to ${formatRs(step)}`, count: prices.filter((price) => price <= step).length, selected: query.max === step && query.min === null })),
      priceMin: prices.length ? Math.min(...prices) : 0,
      priceMax: prices.length ? Math.max(...prices) : 0,
      soldOut: base.filter((item) => !isInStock(item) && passes(item, query, "stock")).length,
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

// What relatedItems compares: the website's items, or the bot's catalog items (whose colour group may be unknown).
type Relatable = Pick<CatalogItem, "id" | "sku" | "name" | "aliases" | "category" | "styleTags" | "material" | "pricePkr" | "variants"> & { styleGroup?: string | null };

// Pieces for the same wearer, one colour per design: the same category first, then the closest in price. The WhatsApp
// bot's suggestions after a product card rank the same way (catalog/related.ts).
export function relatedItems<T extends Relatable>(all: readonly T[], item: Relatable, limit = 4): T[] {
  const ranked = all
    .filter((other) => other.id !== item.id && isInStock(other) && sameWearer(item, other) && !(item.styleGroup && other.styleGroup === item.styleGroup))
    .map((other) => ({
      other,
      score:
        (other.category.toLowerCase() === item.category.toLowerCase() ? 100 : 0) +
        other.styleTags.filter((tag) => item.styleTags.includes(tag)).length * 5 +
        (other.material && other.material.toLowerCase() === item.material?.toLowerCase() ? 5 : 0) -
        (Math.abs(other.pricePkr - item.pricePkr) / Math.max(1, item.pricePkr)) * 10,
    }))
    .sort((a, b) => b.score - a.score || byStock(a.other, b.other) || a.other.sku.localeCompare(b.other.sku))
    .map(({ other }) => other);
  return firstOfEach(ranked, (other) => other.styleGroup || other.id).slice(0, limit);
}
