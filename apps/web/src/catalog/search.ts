import { compareSizes, isUnknownSize, normalizeSize, sizeKey } from "./admin/validation";
import {
  CATEGORY_FAMILIES,
  COLOR_FAMILIES,
  canonicalToken,
  categoryOf,
  colorOf,
  fabricOf,
  isStopWord,
  latinSizes,
  sameFamily,
  tokenize,
} from "./vocabulary";
import { readLooks } from "./looks";
import { traitsOf } from "./traits";
import { brandPlaces, garmentsOf, isAudienceTerm, isGenericTerm, readWords, saidForAll, termScore, wordsOf, type Term } from "./words";

// One active product with everything the agent may talk about. Loaded fresh per turn, so prices and
// stock are never older than the message being answered.
export type CatalogItem = {
  id: string;
  sku: string;
  name: string;
  description: string;
  category: string;
  color: string | null;
  material: string | null;
  styleTags: string[];
  aliases: string[];
  pricePkr: number;
  createdAt: string;
  // `stockQty`: how many can still be sold. `setAside`: what the till counts, and the orders that hold some of them
  // (orders/holds.ts). `last`: the size that was noted for what is left, all others are gone (catalog/last-piece.ts).
  variants: { size: string; normalizedSize: string; stockQty: number; last?: true; setAside?: { counted: number; orders: readonly { id: string; number: number; quantity: number }[] } }[];
  imagePaths: string[];
  aiText: string;
  // What the shop's own lines say of it (catalog/facts.ts): "Round neck, no collar".
  facts?: readonly string[];
  // Colour group (products.style_group): the other colours of the same design share it. Null for a design in one colour,
  // undefined while the storefront migration that adds it isn't applied.
  styleGroup?: string | null;
};

export type SearchFilters = {
  text?: string;
  category?: string;
  color?: string;
  // "Brown, green ya black": any of them will do. Only with `color`, the first one.
  moreColors?: string[];
  size?: string;
  maxPrice?: number;
};

export const coloursOf = (filters: SearchFilters): string[] => (filters.color ? [filters.color, ...(filters.moreColors ?? [])] : []);
// "brown, green or black"
export const oneOf = (names: readonly string[]): string => names.join(", ").replace(/, ([^,]*)$/, " or $1");

export type MatchKind = "exact" | "near" | "none";

export type SearchHit = {
  product: CatalogItem;
  score: number;
  category: MatchKind | null;
  // "unknown": the shop hasn't recorded its colour, so it may well come in the one asked for.
  color: MatchKind | "unknown" | null;
  // null when no size was asked for, or the shop hasn't recorded this product's sizes.
  sizeInStock: boolean | null;
  withinBudget: boolean | null;
  // Free-text words shared with the product.
  wordOverlap: number;
  // Of those, the ones that say which product (a brand, a model, a fabric), not "new" or "style". A neck or sleeves count
  // half: "fleece with a collar" is fleece first.
  tellingWords: number;
};

export type SearchResult = {
  filters: SearchFilters;
  // Every requested attribute satisfied exactly (right garment, right colour, within budget).
  matches: SearchHit[];
  // Closest other items, for "we don't have that, but here's something close".
  alternatives: SearchHit[];
  // Words none of the matches has: a brand the shop doesn't sell ("gucci") or not in this garment, or just chat.
  unmatchedWords: string[];
  // Several pieces asked for in one message (searchEach): the search for each, with the customer's word for it.
  kinds?: { asked: string; result: SearchResult }[];
};

type Profile = { colors: Set<string>; categories: Set<string> };

const profiles = new WeakMap<CatalogItem, Profile>();

function profileOf(item: CatalogItem): Profile {
  const cached = profiles.get(item);
  if (cached) return cached;
  const profile: Profile = { colors: wordsOf(item).colours, categories: garmentsOf(item) };
  // The admin's own category label counts even when it isn't in our vocabulary ("co-ords", "kaftan").
  for (const token of tokenize(item.category)) profile.categories.add(categoryOf(token) ?? canonicalToken(token));
  // ...and as a whole label, so a multi-word category ("co-ords") matches its own name.
  profile.categories.add(tokenize(item.category).map(canonicalToken).join(" "));
  // "Boys Sweater" and "8-9Y" are for kids too, though they don't say so.
  if (traitsOf(item).age === "kids") profile.categories.add("kids");
  profiles.set(item, profile);
  return profile;
}

export const hasUnknownColour = (item: CatalogItem): boolean => profileOf(item).colors.size === 0;

type Stocked = Pick<CatalogItem, "variants">;

export const totalStock = (item: Stocked): number => item.variants.reduce((sum, variant) => sum + Math.max(0, variant.stockQty), 0);
export const isInStock = (item: Stocked): boolean => totalStock(item) > 0;
// Most pieces first.
export const byStock = (a: Stocked, b: Stocked): number => totalStock(b) - totalStock(a);

// Some of its stock has no size recorded: any size asked for may be there, so it's for the team to check.
export const hasUnknownSizes = (item: Stocked): boolean => item.variants.some((variant) => variant.stockQty > 0 && isUnknownSize(variant.normalizedSize));

// The sizes known to be in stock. Empty doesn't mean sold out (isInStock): the sizes may just not be recorded.
export function inStockSizes(item: Stocked): string[] {
  return item.variants
    .filter((variant) => variant.stockQty > 0 && !isUnknownSize(variant.normalizedSize))
    .sort((a, b) => compareSizes(sizeKey(a.size), sizeKey(b.size)))
    .map((variant) => variant.size);
}

export function hasSizeInStock(item: CatalogItem, size: string): boolean {
  const wanted = sizeKey(size);
  return item.variants.some((variant) => sizeKey(variant.size) === wanted && variant.stockQty > 0);
}

function matchKind(wanted: string | undefined, have: Set<string>, families: readonly (readonly string[])[]): MatchKind | null {
  if (!wanted) return null;
  if (have.has(wanted)) return "exact";
  for (const value of have) if (sameFamily(families, wanted, value)) return "near";
  return "none";
}

function normalizeConcept(value: string | undefined, resolve: (token: string) => string | undefined): string | undefined {
  if (!value?.trim()) return undefined;
  const tokens = tokenize(value);
  for (const token of tokens) {
    const concept = resolve(token);
    if (concept) return concept;
  }
  return tokens.map(canonicalToken).join(" ") || undefined;
}

// `terms`: the free-text words, read against the whole catalog (readWords).
export function scoreProduct(item: CatalogItem, filters: SearchFilters, terms: readonly Term[] = [], comesIn?: SearchOptions["comesIn"]): SearchHit {
  const profile = profileOf(item);
  const category = matchKind(normalizeConcept(filters.category, categoryOf), profile.categories, CATEGORY_FAMILIES);
  const shades = coloursOf(filters).map((colour) => matchKind(normalizeConcept(colour, colorOf), profile.colors, COLOR_FAMILIES));
  const color = shades[0] && hasUnknownColour(item) ? "unknown" : (shades.find((kind) => kind === "exact") ?? shades.find((kind) => kind === "near") ?? shades[0] ?? null);
  const inTheirs = comesIn?.(item);
  const known = inTheirs !== undefined ? inTheirs : filters.size ? hasSizeInStock(item, filters.size) || (hasUnknownSizes(item) ? null : false) : undefined;
  const sizeInStock = known ?? null;
  const withinBudget = filters.maxPrice && filters.maxPrice > 0 ? item.pricePkr <= filters.maxPrice : null;
  const shared = terms.filter((term) => termScore(item, term) > 0);
  const overlap = shared.length;

  let score = 0;
  if (category === "exact") score += 3;
  else if (category === "near") score += 1.2;
  if (color === "exact") score += 3;
  else if (color === "near") score += 1.2;
  else if (color === "unknown") score += 0.3;
  if (sizeInStock === true) score += 1.5;
  // It may well be there: after the ones that surely have it, before the ones that surely don't.
  else if (known === null) score += 0.7;
  if (withinBudget === true) score += 1;
  else if (withinBudget === false) score -= 2;
  score += Math.min(overlap, 4) * 0.8;
  // "Winter trouser": the fleece one before the all-year ones. "Ladies sweater": theirs before the girls' one.
  if (shared.some((term) => (term.kind === "season" && termScore(item, term) > 1) || (term.kind === "audience" && termScore(item, term) > 3))) score += 0.5;
  score += isInStock(item) ? 0.5 : -1;

  return { product: item, score, category, color, sizeInStock, withinBudget, wordOverlap: overlap, tellingWords: shared.reduce((sum, term) => sum + (isGenericTerm(term) ? 0 : term.kind === "look" ? 0.5 : 1), 0) };
}

function isMatch(hit: SearchHit, filters: SearchFilters): boolean {
  const asked = [filters.category, filters.color].filter((value) => value?.trim()).length;
  // A related garment (kurta for "shirt") or colour (maroon for "red") is an honest alternative, not a match.
  if (hit.category === "near" || hit.category === "none" || hit.color === "near" || hit.color === "none") return false;
  if (hit.withinBudget === false) return false;
  // Free-text only: needs real word overlap, not just "it's in stock".
  if (asked === 0) return hit.score >= 1.3;
  return true;
}

// The bot passes styleOf (catalog/styles.ts) to get one colour per design, the best-fitting one: three colours of one
// trouser would fill every slot with the same piece. The website lists every colour.
// `comesIn`: whether a piece comes in the size they gave for its kind, here or earlier (null: not recorded, undefined: they
// gave none); it goes before the size asked for here. `leansTo`: pieces for the one they were shopping for just now, which
// go before others as good.
export type SearchOptions = { styleOf?: (item: CatalogItem) => string; comesIn?: (item: CatalogItem) => boolean | null | undefined; leansTo?: (item: CatalogItem) => boolean };

// The first item for each key, in order.
export function firstOfEach<T>(items: readonly T[], keyOf: (item: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = keyOf(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// Free text read against the catalog: which words it has, and a mistyped garment ("jaket") as the garment asked for.
function readText(items: readonly CatalogItem[], filters: SearchFilters): { filters: SearchFilters; terms: Term[]; unknownWords: string[] } {
  if (!filters.text?.trim()) return { filters, terms: [], unknownWords: [] };
  const { terms, unknown, corrected } = readWords(items, filters.text, { garmentNamed: Boolean(filters.category?.trim()) && filters.category !== "kids" });
  const known = terms.filter((term) => !unknown.includes(term));
  const garment = corrected && !filters.category ? known.findLast((term) => term.kind === "category") : undefined;
  const unknownWords = unknown.filter((term) => !isGenericTerm(term)).map((term) => (term.kind === "look" ? term.typed : term.value));
  if (!garment) return { filters, terms: known, unknownWords };
  return { filters: { ...filters, category: garment.value }, terms: known.filter((term) => term !== garment), unknownWords };
}

// "Shirt" is what many call anything worn on top: when they name a fabric, a neck or sleeves ("fleece shirts"), these count
// as shirts too, as far as they have it.
const CALLED_SHIRT = ["tshirt", "polo", "sweatshirt"];
const saysHow = (term: Term): boolean => term.kind === "look" || (term.kind === "word" && Boolean(fabricOf(term.value)));

// Equally good matches: what adults wear before kids' pieces, which would have been asked for, then the one the shop has
// most of.
export function searchCatalog(items: readonly CatalogItem[], asked: SearchFilters, limit = 5, options: SearchOptions = {}): SearchResult {
  const { filters, terms, unknownWords } = readText(items, asked);
  const { styleOf, leansTo } = options;
  const forKids = ({ product }: SearchHit) => Number(traitsOf(product).age === "kids");
  const scored = items
    .map((item) => {
      const hit = scoreProduct(item, filters, terms, options.comesIn);
      return leansTo?.(item) ? { ...hit, score: hit.score + 0.4 } : hit;
    })
    .sort((a, b) => b.score - a.score || forKids(a) - forKids(b) || byStock(a.product, b.product) || a.product.name.localeCompare(b.product.name));
  const hits = styleOf ? firstOfEach(scored, (hit) => styleOf(hit.product)) : scored;
  const how = normalizeConcept(filters.category, categoryOf) === "shirt" ? terms.filter(saysHow) : [];
  const calledShirt = (hit: SearchHit) => CALLED_SHIRT.some((kind) => profileOf(hit.product).categories.has(kind)) && how.some((term) => termScore(hit.product, term) > 0) && isMatch({ ...hit, category: null }, filters);
  const possible = hits.filter((hit) => isMatch(hit, filters) || calledShirt(hit));
  // Pieces whose colour isn't recorded only when none is known to have it; a kind must be named, or they'd be anything.
  const sure = possible.filter((hit) => hit.color !== "unknown");
  const fitting = sure.length || !filters.category?.trim() ? sure : possible;
  // "Nike hoodie", "Levi's 501", "kids jeans": when some have the word, the others are alternatives, not matches.
  const telling = Math.max(0, ...fitting.map((hit) => hit.tellingWords));
  const closest = fitting.filter((hit) => hit.tellingWords === telling);
  // One that is known not to come in their size only when no other does or may.
  const inSize = closest.filter((hit) => hit.sizeInStock !== false);
  const matches = (inSize.length ? inSize : closest).slice(0, limit);
  const matchIds = new Set(matches.map((hit) => hit.product.id));
  // Alternatives must share something real with the request (a colour or garment family, or words);
  // "in stock" or "cheap" alone doesn't make shoes a close alternative to a red kurta.
  const askedForLooks = Boolean(filters.category?.trim() || filters.color?.trim() || filters.text?.trim());
  const related = (hit: SearchHit) =>
    hit.category === "exact" ||
    hit.category === "near" ||
    hit.color === "exact" ||
    hit.color === "near" ||
    hit.wordOverlap > 0 ||
    (!askedForLooks && (hit.withinBudget === true || hit.sizeInStock === true));
  const alternatives = hits
    .filter((hit) => !matchIds.has(hit.product.id) && related(hit) && isInStock(hit.product))
    .slice(0, Math.max(0, Math.min(3, limit)));
  const missed = terms.filter((term) => !isGenericTerm(term) && !matches.some((hit) => termScore(hit.product, term) > 0));
  const unmatchedWords = [...unknownWords, ...missed.map((term) => ("typed" in term ? term.typed : term.value))];
  // "Ladies shirt", and no shirt is for ladies: what else there is for them, never men's shirts.
  const whoFor = missed.find(isAudienceTerm);
  if (whoFor) return { filters, matches: [], alternatives: hits.filter((hit) => termScore(hit.product, whoFor) > 0 && isInStock(hit.product)).slice(0, 3), unmatchedWords };
  return { filters, matches, alternatives, unmatchedWords };
}

// One search per piece asked for (separateAsks), the best of each in turn, so three cards show every kind.
export function searchEach(items: readonly CatalogItem[], asks: readonly Ask[], limit = 4, options: SearchOptions = {}): SearchResult {
  const kinds = asks.map(({ asked, filters }) => ({ asked, result: searchCatalog(items, filters, limit, options) }));
  const inTurn = (lists: SearchHit[][]) => firstOfEach(Array.from({ length: limit }, (_, index) => lists.flatMap((list) => list[index] ?? [])).flat(), (hit) => hit.product.id);
  return {
    filters: {},
    matches: inTurn(kinds.map(({ result }) => result.matches)),
    alternatives: inTurn(kinds.map(({ result }) => (result.matches.length ? [] : result.alternatives))).slice(0, 3),
    unmatchedWords: [...new Set(kinds.flatMap(({ result }) => result.unmatchedWords))],
    kinds,
  };
}

export type CatalogOverview = {
  totalProducts: number;
  categories: { name: string; count: number }[];
  // Most stock first.
  top: CatalogItem[];
};

export function browseCatalog(items: readonly CatalogItem[], category?: string, limit = 5, options: SearchOptions = {}): CatalogOverview & { inCategory: CatalogItem[] } {
  const available = items.filter(isInStock);
  const counts = new Map<string, number>();
  for (const item of available) counts.set(item.category, (counts.get(item.category) ?? 0) + 1);
  // One colour stands for a design, the one there is most of.
  const mostStocked = [...available].sort((a, b) => byStock(a, b) || b.createdAt.localeCompare(a.createdAt));
  const top = (options.styleOf ? firstOfEach(mostStocked, options.styleOf) : mostStocked).slice(0, limit);
  const inCategory = category ? searchCatalog(available, { category }, limit, options).matches.map((hit) => hit.product) : [];
  return {
    totalProducts: available.length,
    categories: [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count })),
    top,
    inCategory,
  };
}

// Products the text names by their own name ("Cotton Shalwar hai?"), not just by kind and colour ("black shalwar"): a
// name of two or more words, written whole and in order. A one-word name ("Abaya") is the kind of item. Colours of one
// design share their name; when the rest of the text names colours, only those colours count.
export function productsNamedIn<T extends Pick<CatalogItem, "id" | "name" | "color">>(text: string, catalog: readonly T[]): T[] {
  const words = tokenize(text);
  const namedAt = (name: string[]) => words.findIndex((_, start) => name.every((word, offset) => words[start + offset] === word));
  const found: { product: T; rest: string[] }[] = [];
  for (const product of catalog) {
    const name = tokenize(product.name);
    if (name.length < 2) continue;
    const at = namedAt(name);
    if (at >= 0) found.push({ product, rest: [...words.slice(0, at), ...words.slice(at + name.length)] });
  }
  const colours = (tokens: readonly string[]) => new Set(tokens.map((token) => colorOf(token) ?? token));
  return found
    .filter(({ product, rest }) => {
      const asked = new Set([...rest].map(colorOf).filter((colour): colour is string => Boolean(colour)));
      if (asked.size === 0) return true;
      // Only a colour that one of this name's products has picks among them; another colour picks nothing out.
      const sameName = found.filter((entry) => entry.product.name === product.name);
      const anyHas = sameName.some((entry) => [...colours(tokenize(entry.product.color ?? ""))].some((colour) => asked.has(colour)));
      return !anyHas || [...colours(tokenize(product.color ?? ""))].some((colour) => asked.has(colour));
    })
    .map(({ product }) => product);
}

// A budget needs a qualifier ("under 3000", "3000 tak", "Rs 3000 se kam"); a bare "Rs 100" or "100%" is not one.
const PRICE_PATTERN =
  /\b(?:under|below|less than|max|upto|up to|within|budget)\s*(?:of\s*)?(?:rs\.?|pkr)?\s*(\d[\d,]{2,})|\b(?:rs\.?|pkr)\s*(\d[\d,]{2,})\s*(?:tak|se kam|ke andar|ke under|under|max)\b|\b(\d[\d,]{2,})\s*(?:rs|pkr|rupees?|rupay|rupaye)?\s*(?:tak|se kam|ke andar|ke under|under|max)\b/i;

// Size mentions, most explicit first. A lone lowercase "m" is Roman Urdu for "in" ("Lahore m delivery"),
// so single letters count only in capitals ("L hai?") or next to the word "size".
const SIZE_PATTERNS = [
  /\bsize(?!s\b)\s*[:\-]?\s*(xxs|xs|s|m|l|xl|xxl|xxxl|\d{1,2})\b/i,
  /\b(xxs|xs|s|m|l|xl|xxl|xxxl)\s*size\b/i,
  /(?<![\p{L}\p{N}'’])(xxs|xs|xl|xxl|xxxl|small|medium|large|extra large|free size)(?![\p{L}\p{N}'’])/iu,
  /(?<![\p{L}\p{N}'’])(S|M|L)(?![\p{L}\p{N}'’])/u,
  /\b(\d{2})\s*(?:no|number)\b/i,
];

// Letters that belong to a name, not to a size: "H&M hoodie", "S.Oliver shirt", "M Artist polo", "F/S jacket" (sleeves).
const NAME_LETTERS =
  /(?<![\p{L}\p{N}])(?:h\s*(?:&|and|n)\s*m|m&s(?!\s*sizes?\b)|m\s+artist|s\.?\s?oliver|l\.?\s?l\.?\s?bean|\p{L}&\p{L}{2,}|\p{L}(?:\.\p{L})+|[fhls]\/s|m-?65)(?![\p{L}\p{N}])/giu;
export const withoutNameLetters = (text: string): string => text.replace(NAME_LETTERS, " ");

function findSize(text: string): string | undefined {
  const said = withoutNameLetters(text);
  for (const pattern of SIZE_PATTERNS) {
    const value = said.match(pattern)?.[1];
    if (value) return value;
  }
  return undefined;
}

// "Ye fit aayega?", "will it fit me?": a question about their size. "Slim fit" is a word in names.
const ASKS_FIT = /\bfit(?:ting)?\s+(?:aa?y?e?g?\w*|ho\w*|rah\w*|nahi\w*|me|you)\b|\b(?:will|would|does|do)\s+(?:it|this|that|they|these)\s+fit\b/giu;

// The kind of piece a message asks for, in its own word: "trouser", not "shalwar", which the search calls both.
export const garmentSaid = (text: string, category: string | undefined): string | undefined => (tokenize(text).findLast((token) => categoryOf(token) === category) ?? category)?.replace(/^tshirt/, "t-shirt");

// Deterministic first pass over the customer's words: no AI needed to know "laal kameez M" means
// colour=red, category=shirt, size=M. The agent can refine with its own search if this misses.
export function extractFilters(message: string): SearchFilters {
  // "3,000" is one number.
  const text = latinSizes(message).replace(/(\d),(?=\d{3}(?!\d))/g, "$1").replace(ASKS_FIT, " ");
  const tokens = tokenize(text);
  const filters: SearchFilters = {};
  // "Green Coast hoodie" names a brand, not a colour.
  const ofBrand = brandPlaces(tokens);
  // "Round neck", "half zipper": one wish each, whatever its words mean alone.
  const looks = readLooks(tokens.map((token, at) => (ofBrand.has(at) ? "" : token)));
  const ofLook = new Set([...looks].flatMap(([at, { length }]) => Array.from({ length }, (_, word) => at + word)));
  const colours = new Set<string>();
  for (const [at, token] of tokens.entries()) {
    const colour = ofBrand.has(at) || ofLook.has(at) ? undefined : colorOf(token);
    if (colour) colours.add(colour);
    // The garment is usually the last noun ("dress shirt", "lawn ka jora", "red kurta").
    const garment = categoryOf(token);
    // "Jackets for kids" asks for jackets.
    if (garment && !((garment === "kids" || ofLook.has(at)) && filters.category)) filters.category = garment;
  }
  const [first, ...others] = colours;
  if (first) filters.color = first;
  if (others.length) filters.moreColors = others;
  const sizeValue = findSize(text);
  if (sizeValue) filters.size = normalizeSize(sizeValue);
  const price = text.match(PRICE_PATTERN);
  const priceValue = price?.[1] ?? price?.[2] ?? price?.[3];
  if (priceValue) filters.maxPrice = Number(priceValue.replace(/,/g, ""));
  // "Jeans 32", "511 mein 32 hai?": trousers go by waist. Three digits are a model ("Levi's 501").
  const isModel = (token: string) => /^[1-9]\d{2}$/.test(token) && Number(token) !== filters.maxPrice;
  const byWaist = ["jeans", "shalwar", "shorts"].includes(filters.category ?? "") || (!filters.category && tokens.some(isModel));
  const waist = byWaist ? tokens.find((token) => /^(?:2[6-9]|3\d|4[0-6])$/.test(token)) : undefined;
  if (waist) filters.size ??= normalizeSize(waist);
  const isWord = (token: string, at: number) => !isStopWord(token) && (ofBrand.has(at) || !colorOf(token)) && !categoryOf(token) && (!/^\d+$/.test(token) || isModel(token));
  const words = tokens.flatMap((token, at) => {
    const said = looks.get(at);
    return said ? tokens.slice(at, at + said.length) : !ofLook.has(at) && isWord(token, at) ? [token] : [];
  });
  // "Kids jeans", "jeans jacket": the last word is the garment, the first says which kind.
  if (filters.category !== "kids" && tokens.some((token) => categoryOf(token) === "kids")) words.push("kids");
  if (filters.category !== "jeans" && filters.category !== "kids" && tokens.some((token) => categoryOf(token) === "jeans")) words.push("denim");
  if (words.length) filters.text = words.join(" ");
  // Fabric words are useful free text too ("lawn", "khaddar").
  if (!filters.text) {
    const fabrics = tokens.filter((token) => fabricOf(token));
    if (fabrics.length) filters.text = fabrics.join(" ");
  }
  return filters;
}

export function hasProductIntent(filters: SearchFilters): boolean {
  return Boolean(filters.category || filters.color || filters.size || filters.maxPrice || filters.text);
}

export type Ask = { asked: string; filters: SearchFilters };

const BETWEEN_ASKS = /\s+(?:aur|or|and|ya|plus|with|sath|saath|اور|یا)\s+|\s+[&+]\s+|[\n;،]|,(?!\d)|\.(?=\s)/giu;

const WHERE_TO_SEND = /\b(?:address|house|street|block|road|plot|sector|phase|flat|floor|gali|makan|mohalla|city|phone|number|name|naam)\b|\d{7,}/i;

// The parts of a message that name a piece, by its kind, colour or words: "red aur black" has two, "bdg wali, L" one.
export const namedParts = (text: string): SearchFilters[] =>
  text.split(BETWEEN_ASKS).flatMap((part) => {
    const filters = extractFilters(part);
    return filters.category || filters.color || (filters.text && !WHERE_TO_SEND.test(part)) ? [filters] : [];
  });

// "Hoodie aur jeans dikhao", "nike hoodie aur adidas hoodie": each piece asked for, when one message names several.
// Empty when it names one ("red aur black hoodie", "kurta shalwar").
// "Trouser 34 socks", "shirt L jeans 32": a size ends the piece it belongs to.
const SIZE_THEN = /(?<=\s(?:\d{2}|x{0,3}[sl]|m|[2-5]xl))\s+(?=(\p{L}{3,}))/giu;
export const namesKind = (text: string): boolean => tokenize(text).some((token) => categoryOf(token));
const apartAfterSize = (text: string): string => text.replace(SIZE_THEN, (gap: string, next: string, at: number) => (namesKind(next) && namesKind(text.slice(0, at)) ? ", " : gap));

export function separateAsks(text: string): Ask[] {
  const asks = apartAfterSize(text).split(BETWEEN_ASKS).flatMap((part): Ask[] => {
    const filters = extractFilters(part);
    const asked = tokenize(part).findLast((token) => categoryOf(token) === filters.category);
    return asked && filters.category && filters.category !== "kids" ? [{ asked, filters }] : [];
  });
  const different = firstOfEach(asks, ({ filters }) => [filters.category, filters.color, filters.text].join("|"));
  if (different.length < 2) return [];
  // Said once and meant for all of them: the budget, who it's for and the season.
  const { maxPrice } = extractFilters(text);
  const tokens = tokenize(text);
  const said = new Set(tokens.filter(saidForAll));
  const forAll = [...(said.size === 1 ? said : []), ...(tokens.some((token) => categoryOf(token) === "kids") ? ["kids"] : [])];
  return different.slice(0, 3).map(({ asked, filters }) => {
    const own = filters.text?.split(" ") ?? [];
    const words = [...own, ...forAll.filter((word) => !own.includes(word))].join(" ");
    return { asked, filters: { ...filters, ...(words ? { text: words } : {}), ...(maxPrice ? { maxPrice: filters.maxPrice ?? maxPrice } : {}) } };
  });
}
