import { KNOWN_WORDS, categoryOf, canonicalToken, colorOf, coloursSaid, fabricOf, fold, isStopWord, normalizeText, sameFamily, tokenize, CATEGORY_FAMILIES, COLOR_FAMILIES } from "./vocabulary";
import { addLooks, clausesOf, lookWord, looksSaid, noLooks, readLooks, stateIn, wordsSaid, type Look, type Looks } from "./looks";
import type { CatalogItem } from "./search";
import { KIDS, seasonAsked, traitsOf } from "./traits";

// How well one word a customer typed fits one product. The website's search box (storefront/filter.ts) and the bot's
// search (catalog/search.ts) both read words here, so "nike hoodie", "levis 501" and "kids jeans" mean the same in both.

// One brand, as shops and customers write it. The till writes "R Lauren" and "U Armour"; customers write "ck".
const BRANDS: Record<string, readonly string[]> = {
  tommy: ["tommy hilfiger", "tommy", "hilfiger"],
  calvinklein: ["calvin klein", "calvi klein", "calvin", "ck"],
  ralphlauren: ["ralph lauren", "ralp lauren", "ralph laure", "r lauren", "ralph", "lauren", "rl"],
  hugoboss: ["hugo boss", "hugo", "boss"],
  underarmour: ["under armour", "under armor", "u armour", "u armor", "armour", "armor"],
  northface: ["north face", "northface", "tnf"],
  louisvuitton: ["louis vuitton", "vuitton", "lv"],
  dolcegabbana: ["dolce gabbana", "dolce and gabbana", "d and g", "dg"],
  armani: ["emporio armani", "giorgio armani", "armani exchange", "armani"],
  pullbear: ["pull and bear", "pull bear", "pullbear"],
  jackjones: ["jack and jones", "jack jones", "jackjones"],
  primark: ["primark", "primemark"],
  hoodrich: ["hood rich", "hoodrich"],
  jordan: ["jordan", "joardran"],
  cruyff: ["cruyff", "gruyff", "ruyff"],
  fredperry: ["fred perry", "fread perry"],
  levis: ["levi s", "levis", "levi", "levys", "livis"],
  // The colour or the fabric in these names says nothing about the piece.
  cottonon: ["cotton on"],
  denimtears: ["denim tears"],
  wamdenim: ["wam denim"],
  greencoast: ["green coast"],
  blackhawk: ["black hawk", "black hawks"],
  mrblue: ["mr blue"],
};
// Brands that are one word, which the search reads like any other word of a name ("Addidas"). Known as brands all the same,
// so that a piece of one is surely not of another.
const ONE_WORD_BRANDS = new Set("nike adidas puma gucci zara reebok lacoste champion guess diesel mango bershka versace prada burberry balenciaga converse vans fila umbro timberland superdry columbia patagonia carhartt dickies wrangler ellesse kappa asics supreme stussy moncler givenchy fendi hermes chanel oakley cortefiel sfera uniqlo gap".split(" "));
const BRAND_PHRASES = new Map(Object.entries(BRANDS).flatMap(([brand, names]) => names.map((name) => [name, brand] as const)));
const LONGEST_BRAND = 3;

// Who it's for. Most of the catalog is menswear that doesn't say so.
const WOMEN = new Set(["ladies", "lady", "women", "woman", "womens", "female"]);
const MEN = new Set(["men", "mens", "man", "gents", "gent", "male", "mardana"]);
const KIDS_ASKED = new Set([...[...KIDS].filter((word) => !/^(?:boy|girl)/.test(word)), "childs", "childrens", "bacchon", "bachiyon"]);
const ADULTS_ASKED = new Set(["adult", "adults", "baron", "barron"]);
const BOYS = new Set(["boy", "boys"]);
const GIRLS = new Set(["girl", "girls"]);
// Said once and meant for everything in the message: "hoodie aur trouser dikhao ladies ke liye", "sardi ki shirt aur jeans".
export const saidForAll = (token: string): boolean => WOMEN.has(token) || MEN.has(token) || Boolean(seasonAsked(token));
const isAudience = (token: string) => KIDS.has(token) || KIDS_ASKED.has(token) || ADULTS_ASKED.has(token) || WOMEN.has(token) || MEN.has(token);

// Words any shop puts in any name: they put a product higher, but never rule one out.
const GENERIC = new Set(["new", "style", "look", "wear", "brand", "branded", "original", "best", "nice", "mix", "imported", "import", "imp", "export", "design", "piece", "item", "quality", "set", "product", "cloth", "collection", "latest", "wal", "sale", "kapra", "kapre", "kapray", "kapde", "kapday", "clothes", "clothing", "garment", "garments"].map(fold));

// Shop talk for a whole shelf: "upper" is anything warm worn on top, "lower" anything for the legs.
const SHELVES: Record<string, readonly string[]> = { upper: ["zipper", "hoodie", "sweatshirt", "sweater", "jacket"], lower: ["shalwar", "jeans", "shorts"] };
const shelfOf = (token: string) => (fold(token) in SHELVES ? fold(token) : undefined);

// Close enough to be read as this colour, though the bot would name the shade: "blue" finds navy and sky blue.
const SHADES: Record<string, readonly string[]> = { blue: ["navy", "skyblue"], green: ["olive"] };

// "Jersey" is a sweater on its own, but a fabric in "Jersey Trouser".
const LOOSE_GARMENTS = new Set(["jersey", "top", "tops"]);

const squeeze = (word: string) => word.replace(/(.)\1+/g, "$1");
const squash = (code: string) => code.toLowerCase().replace(/[^a-z0-9]/g, "");

type Words = {
  name: string;
  raw: Set<string>;
  title: Set<string>;
  joined: Set<string>;
  squeezed: Set<string>;
  extra: Set<string>;
  brands: Set<string>;
  colours: Set<string>;
  // The garment its category label names, and those its name does.
  label: string | undefined;
  garments: Set<string>;
  // Only what the shop wrote: in the name, in its fabric, or in a line of /admin/facts. Not what the AI saw in a photo.
  fabrics: Set<string>;
  looks: Looks;
  sku: string;
};

const cache = new WeakMap<CatalogItem, Words>();

const pairs = (tokens: readonly string[]) => tokens.slice(1).map((token, index) => tokens[index]! + token);

function brandsIn(tokens: readonly string[]): Set<string> {
  const found = new Set<string>();
  for (let at = 0; at < tokens.length; at += 1) {
    const hit = brandAt(tokens, at);
    if (hit) found.add(hit.brand);
  }
  return found;
}

function brandAt(tokens: readonly string[], at: number): { brand: string; length: number } | null {
  for (let length = Math.min(LONGEST_BRAND, tokens.length - at); length > 0; length -= 1) {
    const brand = BRAND_PHRASES.get(tokens.slice(at, at + length).join(" "));
    if (brand) return { brand, length };
  }
  return null;
}

// The places in a text that a brand's name takes: "green coast" in "green coast hoodie".
export function brandPlaces(tokens: readonly string[]): Set<number> {
  const places = new Set<number>();
  for (let at = 0; at < tokens.length; at += 1) {
    const { length } = brandAt(tokens, at) ?? { length: 0 };
    for (let word = 0; word < length; word += 1) places.add(at + word);
  }
  return places;
}

// The garment a category label names: the last one, as in "polo shirt" or "puffer jacket".
const garmentIn = (label: string) => tokenize(label).map(categoryOf).filter(Boolean).at(-1);

// What kinds of garment a product is, from its category and its name.
export function garmentsOf(item: Pick<CatalogItem, "category" | "name" | "aliases" | "styleTags">): Set<string> {
  const labelled = Boolean(garmentIn(item.category));
  const named = [item.name, ...item.aliases, ...item.styleTags].flatMap(tokenize).filter((token) => !labelled || !LOOSE_GARMENTS.has(token));
  return new Set([...tokenize(item.category), ...named].map(categoryOf).filter((value): value is string => Boolean(value)));
}

// A shirt or a zipper may have anything; a hoodie and a polo shirt have it by what they are. "Polo" is a brand too: a "US Polo
// Sweat Shirt" and a "Polo Cotton Trouser" say nothing of a collar, a "Rugby Polo" and a "(Polo) Shirt" do.
function looksByKind(item: CatalogItem, name: readonly string[], garments: ReadonlySet<string>): Looks {
  const label = garmentIn(item.category);
  const namesPolo = name.some((token, at) => categoryOf(token) === "polo" && (at === name.length - 1 || categoryOf(name[at + 1]!) === "shirt"));
  const has: Look[] = [];
  if (label === "polo" || (namesPolo && (!label || label === "shirt"))) has.push("collar");
  if (garments.has("hoodie")) has.push("hood");
  return { has: new Set(has), hasNot: new Set() };
}

// How it is cut, the surest first: what the shop wrote of it, its name, then what every piece of its kind has.
function looksFor(item: CatalogItem, name: readonly string[], garments: ReadonlySet<string>): Looks {
  const ofBrand = brandPlaces(name);
  const inName = noLooks();
  for (const { look, not } of readLooks(name.map((token, at) => (ofBrand.has(at) ? "" : token)), true).values()) (not ? inName.hasNot : inName.has).add(look);
  // The till's own letters for full and half sleeves.
  if (name.includes("fs")) inName.has.add("fullsleeves");
  // A jacket with them may have none at all.
  if (name.includes("hs")) {
    if (garmentIn(item.category) === "jacket") inName.hasNot.add("fullsleeves");
    else inName.has.add("halfsleeves");
  }
  return [...(item.facts ?? []).map(looksSaid), inName, ...[item.category, item.description, ...item.styleTags, ...item.aliases].map(looksSaid), looksByKind(item, name, garments)].reduce(addLooks, noLooks());
}

export function wordsOf(item: CatalogItem): Words {
  const cached = cache.get(item);
  if (cached) return cached;
  const name = tokenize(item.name);
  const ofBrand = brandPlaces(name);
  const category = tokenize(item.category);
  const facts = item.facts ?? [];
  const titleTokens = [...name, ...category, ...item.aliases.flatMap(tokenize)];
  const extraTokens = [item.name, item.description, item.category, item.color ?? "", item.material ?? "", ...item.styleTags, ...item.aliases, item.aiText].flatMap(tokenize).concat(facts.flatMap(wordsSaid)).filter((token) => !isStopWord(token));
  const garments = garmentsOf(item);
  const words: Words = {
    name: ` ${name.join(" ")} `,
    raw: new Set(titleTokens),
    title: new Set(titleTokens.map(fold)),
    joined: new Set([...pairs(name), ...pairs(category)].map(fold)),
    squeezed: new Set(titleTokens.map((token) => squeeze(fold(token)))),
    // Jeans are denim too: "denim" finds them, though "jeans" is a kind of garment of its own.
    extra: new Set(extraTokens.flatMap((token) => [canonicalToken(token), fabricOf(token) ?? canonicalToken(token)])),
    brands: brandsIn(name),
    colours: new Set([...name.filter((_, at) => !ofBrand.has(at)), ...[item.color ?? "", ...item.styleTags, ...item.aliases, item.aiText].flatMap(tokenize)].map(colorOf).concat(item.color ? [] : facts.flatMap(clausesOf).flatMap(coloursSaid)).filter((value): value is string => Boolean(value))),
    label: garmentIn(item.category),
    garments,
    fabrics: new Set([...titleTokens.filter((_, at) => !ofBrand.has(at)), ...[item.material ?? "", item.description, ...item.styleTags, ...facts].flatMap(wordsSaid)].flatMap((token) => fabricOf(token) ?? [])),
    looks: looksFor(item, name, garments),
    sku: squash(item.sku),
  };
  cache.set(item, words);
  return words;
}

export const looksOf = (item: CatalogItem): Looks => wordsOf(item).looks;

// Whether a piece is of this fabric: false only when the shop wrote which one it is, undefined when nobody did.
export function isOfFabric(item: CatalogItem, fabric: string): boolean | undefined {
  if (wordsOf(item).fabrics.has(fabric)) return true;
  return item.material?.trim() || item.facts?.some((fact) => wordsSaid(fact).some(fabricOf)) ? false : undefined;
}

// Whether it is of this brand. A name without any brand ("Casual Shirt") leaves it open.
export function isOfBrand(item: CatalogItem, brand: string): boolean | undefined {
  const brands = brandsNamed(nameWords(item.name)).map((named) => named.brand);
  return brands.includes(brand) ? true : brands.length ? false : undefined;
}

// The brands a text names, as written there.
export function brandsNamed(tokens: readonly string[]): { brand: string; typed: string }[] {
  const found: { brand: string; typed: string }[] = [];
  for (let at = 0; at < tokens.length; at += 1) {
    const word = squeeze(tokens[at]!);
    const hit = brandAt(tokens, at) ?? (ONE_WORD_BRANDS.has(word) ? { brand: word, length: 1 } : null);
    if (!hit) continue;
    found.push({ brand: hit.brand, typed: tokens.slice(at, at + hit.length).join(" ") });
    at += hit.length - 1;
  }
  return found;
}

// How many letters to add, drop, change or swap to get from one word to the other; anything over `limit` is limit + 1.
export function editDistance(a: string, b: string, limit = 2): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let older: number[] = [];
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const same = a[i - 1] === b[j - 1];
      let cost = Math.min(previous[j]! + 1, row[j - 1]! + 1, previous[j - 1]! + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cost = Math.min(cost, older[j - 2]! + 1);
      row.push(cost);
    }
    if (Math.min(...row) > limit) return limit + 1;
    older = previous;
    previous = row;
  }
  return Math.min(previous[b.length]!, limit + 1);
}

const isGarmentOrColour = (word: string) => Boolean(categoryOf(word) ?? colorOf(word));

// The till's own misspellings: "Rubgy" for rugby, "Lather" for leather. A changed letter is more often another word
// ("plain", "plaid"), so only a missing, extra or swapped one counts.
function misspelt(word: string, own: string): boolean {
  if (word.length < 5 || own.length < 5 || word[0] !== own[0] || isGarmentOrColour(own) || /\d/.test(word + own)) return false;
  if (editDistance(word, own, 1) !== 1) return false;
  return word.length !== own.length || [...word].sort().join("") === [...own].sort().join("");
}

export type Term =
  | { kind: "word"; value: string; parts?: [string, string] }
  | { kind: "brand"; value: string; typed: string }
  | { kind: "category"; value: string; typed: string }
  | { kind: "color"; value: string }
  // A neck, sleeves, a zip or a fit (looks.ts), or that it must not have one.
  | { kind: "look"; value: string; look: Look; not: boolean; typed: string }
  | { kind: "shelf"; value: string }
  | { kind: "audience"; value: "kids" | "adult" | "women" | "men" | "boys" | "girls" }
  // `alone`: no garment was named, so only pieces made for that season fit. "Winter jeans" also means all-year jeans.
  | { kind: "season"; value: "winter" | "summer"; alone: boolean };

// `partial`: the start or middle of a word counts ("hood", "track"), for a search box. In a chat sentence it doesn't.
// `asWritten`: no typo is put right.
export type WordOptions = { partial?: boolean; minPrefix?: number; asWritten?: boolean };

function wordScore(words: Words, word: string, { partial = false, minPrefix = 3, asWritten = false }: WordOptions): number {
  const folded = fold(word);
  const code = squash(word);
  if (code.length > 2 && words.sku === code) return 5;
  if (words.title.has(folded)) return 4;
  if (words.joined.has(folded)) return 3.8;
  if (/^\d+$/.test(word)) return 0;
  if (words.squeezed.has(squeeze(folded))) return 3.5;
  if (partial) {
    if (code.length > 2 && /\d/.test(code) && words.sku.startsWith(code)) return 3;
    if (word.length >= minPrefix && [...words.raw].some((own) => own.startsWith(word))) return 2.5;
    if (word.length >= 4 && [...words.raw].some((own) => own.includes(word))) return 2;
  }
  if (!asWritten && [...words.raw].some((own) => misspelt(word, own))) return 2;
  return words.extra.has(canonicalToken(word)) || words.extra.has(fabricOf(word) ?? "") ? 1.5 : 0;
}

const hasAny = (words: Words, wanted: ReadonlySet<string>) => [...words.raw].some((word) => wanted.has(word));

// 0 when the product doesn't fit the word at all; higher is a better fit.
export function termScore(item: CatalogItem, term: Term, options: WordOptions = {}): number {
  const words = wordsOf(item);
  switch (term.kind) {
    case "word": {
      const whole = wordScore(words, term.value, options);
      return term.parts ? Math.max(whole, Math.min(wordScore(words, term.parts[0], options), wordScore(words, term.parts[1], options))) : whole;
    }
    case "brand":
      return !words.brands.has(term.value) ? 0 : words.name.includes(` ${term.typed} `) ? 4 : 3.4;
    case "category": {
      const literal = words.title.has(fold(term.typed));
      if (words.label === term.value) return literal ? 4 : 3.2;
      return words.garments.has(term.value) && (literal || !words.label) ? 3 : 0;
    }
    case "color":
      return words.colours.has(term.value) ? 4 : SHADES[term.value]?.some((shade) => words.colours.has(shade)) ? 3 : 0;
    case "look":
      return stateIn(words.looks, term.look) === !term.not ? 4 : 0;
    case "shelf":
      return SHELVES[term.value]?.includes(words.label ?? "") ? 4 : 0;
    case "audience":
      if (term.value === "kids") return traitsOf(item).age === "kids" ? 4 : 0;
      if (term.value === "adult") return traitsOf(item).age === "adult" ? 3 : 0;
      if (term.value === "women") return hasAny(words, WOMEN) ? 4 : hasAny(words, GIRLS) ? 2 : 0;
      // "Kids Guess Jeans" may be for either, "Girl Sweater" is for one; "girls" may be young women too.
      if (term.value === "boys" || term.value === "girls") {
        const [theirs, others] = term.value === "boys" ? [BOYS, GIRLS] : [GIRLS, BOYS];
        if (hasAny(words, theirs)) return 4;
        if (traitsOf(item).age === "kids") return hasAny(words, others) ? 0 : 3;
        return term.value === "girls" && hasAny(words, WOMEN) ? 2 : 0;
      }
      return traitsOf(item).age === "kids" || hasAny(words, WOMEN) ? 0 : 3;
    case "season": {
      const { season } = traitsOf(item);
      return season === term.value ? 4 : season === "all" && !term.alone ? 1 : 0;
    }
  }
}

// A related garment or shade, for "we don't have that, but this is close".
export function termIsNear(item: CatalogItem, term: Term): boolean {
  const words = wordsOf(item);
  if (term.kind === "category") return [...words.garments].some((garment) => sameFamily(CATEGORY_FAMILIES, term.value, garment));
  if (term.kind === "color") return [...words.colours].some((colour) => sameFamily(COLOR_FAMILIES, term.value, colour));
  return false;
}

// The words of a name stand together in a text, in any order: "Levi's 511 Jeans (Smoke Grey)" is the "Levi's 511 (Smoke
// Grey) Jeans", not the "Levi's 511 Jeans".
export const nameWords = (text: string): string[] => tokenize(text).map(fold);
export function namedAt(said: readonly string[], name: readonly string[]): number {
  const wanted = [...name].sort().join(" ");
  return wanted.length < 3 ? -1 : said.findIndex((_, at) => said.slice(at, at + name.length).sort().join(" ") === wanted);
}

// The different pieces a text names, in its order: the longest names are read first, so "Adidas/Nike Hoodie" isn't a
// "Nike Hoodie" too, and a name that several colours share counts once.
export function productsIn<T extends Pick<CatalogItem, "name">>(text: string, products: Iterable<T>): T[] {
  const rest = nameWords(text);
  const found: { product: T; at: number }[] = [];
  const named = [...products].map((product) => ({ product, name: nameWords(product.name) }));
  for (const { product, name } of named.sort((a, b) => b.name.join(" ").length - a.name.join(" ").length)) {
    const first = namedAt(rest, name);
    if (first < 0) continue;
    for (let at = first; at >= 0; at = namedAt(rest, name)) rest.fill("", at, at + name.length);
    found.push({ product, at: first });
  }
  return found.sort((a, b) => a.at - b.at).map(({ product }) => product);
}

// Who it's for: "ladies", "kids", "girls".
export const isAudienceTerm = (term: Term): boolean => term.kind === "audience";

export const isGenericTerm = (term: Term): boolean => term.kind === "word" && GENERIC.has(fold(term.value));

type Vocabulary = { counts: Map<string, number>; joined: Set<string>; brands: Set<string> };
const vocabularies = new WeakMap<readonly CatalogItem[], Vocabulary>();

function vocabularyOf(items: readonly CatalogItem[]): Vocabulary {
  const cached = vocabularies.get(items);
  if (cached) return cached;
  const vocabulary: Vocabulary = { counts: new Map(), joined: new Set(), brands: new Set() };
  for (const item of items) {
    const words = wordsOf(item);
    for (const word of words.raw) vocabulary.counts.set(word, (vocabulary.counts.get(word) ?? 0) + 1);
    vocabulary.joined.add(words.sku);
    for (const word of words.raw) vocabulary.joined.add(word);
    for (const brand of words.brands) vocabulary.brands.add(brand);
  }
  vocabularies.set(items, vocabulary);
  return vocabulary;
}

// The word they meant ("jaket", "trouzer"): the closest one in the catalog or in the shop's own vocabulary.
function corrected(word: string, vocabulary: Vocabulary): string | null {
  if (word.length < 4 || !/^[a-z]+$/.test(word)) return null;
  const limit = word.length >= 7 ? 2 : 1;
  let best: { word: string; distance: number; count: number } | null = null;
  const consider = (candidate: string, count: number) => {
    if (candidate.length < 4 || candidate[0] !== word[0]) return;
    const distance = squeeze(candidate) === squeeze(word) ? 0 : editDistance(word, candidate, limit);
    if (distance > limit) return;
    if (!best || distance < best.distance || (distance === best.distance && count > best.count)) best = { word: candidate, distance, count };
  };
  for (const [candidate, count] of vocabulary.counts) consider(candidate, count);
  for (const candidate of [...KNOWN_WORDS, "winter", "summer"]) if (!vocabulary.counts.has(candidate)) consider(candidate, 0);
  return (best as { word: string } | null)?.word ?? null;
}

export type ReadWords = {
  terms: Term[];
  // Words nothing in the catalog has, even after reading typos. They are in `terms` too.
  unknown: Term[];
  // The text with typos put right, or null when there were none.
  corrected: string | null;
};

// The product words in a text, in order. Sizes, budgets and small talk are not product words; `skip` leaves out more.
export function readWords(items: readonly CatalogItem[], text: string, options: WordOptions & { skip?: (token: string) => boolean; garmentNamed?: boolean } = {}): ReadWords {
  const vocabulary = vocabularyOf(items);
  const isKnown = (term: Term) => items.some((item) => termScore(item, term, options) > 0);
  const brandHere = (tokens: readonly string[], at: number) => {
    const hit = brandAt(tokens, at);
    return hit && vocabulary.brands.has(hit.brand) ? hit : null;
  };
  // Two words written apart that the catalog writes together ("hood rich", "le 49").
  const togetherAt = (tokens: readonly string[], at: number) => {
    const [a, b] = [tokens[at], tokens[at + 1]];
    if (!a || !b || a.length + b.length < 4 || categoryOf(a) || categoryOf(b)) return null;
    return vocabulary.joined.has(a + b) ? ([a, b] as [string, string]) : null;
  };

  // A brand's name is no look of a piece: "Hood Rich".
  const looksAt = (tokens: readonly string[]) => {
    const ofBrand = brandPlaces(tokens);
    return readLooks(tokens.map((token, at) => (ofBrand.has(at) ? "" : token)));
  };

  const typed = tokenize(text);
  const typedLooks = looksAt(typed);
  let changed = false;
  const tokens: string[] = [];
  for (let at = 0; at < typed.length; at += 1) {
    const token = typed[at]!;
    const look = typedLooks.get(at);
    if (look) {
      tokens.push(...typed.slice(at, at + look.length));
      at += look.length - 1;
      continue;
    }
    const brand = brandHere(typed, at);
    const span = brand?.length ?? (togetherAt(typed, at) ? 2 : 1);
    const plain = span === 1 && !brand && !options.skip?.(token) && !isStopWord(token) && !isGarmentOrColour(token) && !shelfOf(token) && !isAudience(token) && !seasonAsked(token) && !GENERIC.has(fold(token));
    // "Hodie" is the garment itself, not a word in a name that happens to look like it.
    const garment = plain && !vocabulary.counts.has(token) ? KNOWN_WORDS.find((word) => categoryOf(word) && word.length > 3 && vocabulary.counts.has(word) && squeeze(word) === squeeze(token)) : undefined;
    const fix = options.asWritten ? null : garment ?? (plain && !isKnown({ kind: "word", value: token }) ? corrected(token, vocabulary) : null);
    if (fix) changed = true;
    tokens.push(...(fix ? [fix] : typed.slice(at, at + span)));
    at += span - 1;
  }

  const named = options.garmentNamed || tokens.some((token) => Boolean(shelfOf(token)) || (categoryOf(token) ?? "kids") !== "kids");
  const terms: Term[] = [];
  const looks = looksAt(tokens);
  for (let at = 0; at < tokens.length; at += 1) {
    const token = tokens[at]!;
    const said = looks.get(at);
    if (said) {
      const { look, not, length } = said;
      terms.push({ kind: "look", value: lookWord(look, not), look, not, typed: tokens.slice(at, at + length).join(" ") });
      at += length - 1;
      continue;
    }
    if (options.skip?.(token)) continue;
    const brand = brandHere(tokens, at);
    const together = brand ? null : togetherAt(tokens, at);
    const garment = categoryOf(token);
    const colour = colorOf(token);
    if (brand) {
      terms.push({ kind: "brand", value: brand.brand, typed: tokens.slice(at, at + brand.length).join(" ") });
      at += brand.length - 1;
    } else if (together) {
      terms.push({ kind: "word", value: together.join(""), parts: together });
      at += 1;
    } else if (KIDS_ASKED.has(token)) terms.push({ kind: "audience", value: "kids" });
    else if (ADULTS_ASKED.has(token)) terms.push({ kind: "audience", value: "adult" });
    else if (seasonAsked(token)) terms.push({ kind: "season", value: seasonAsked(token)!, alone: !named });
    else if (BOYS.has(token)) terms.push({ kind: "audience", value: "boys" });
    else if (GIRLS.has(token)) terms.push({ kind: "audience", value: "girls" });
    else if (WOMEN.has(token)) terms.push({ kind: "audience", value: "women" });
    else if (MEN.has(token)) terms.push({ kind: "audience", value: "men" });
    else if (isStopWord(token)) continue;
    else if (shelfOf(token)) terms.push({ kind: "shelf", value: shelfOf(token)! });
    else if (garment) terms.push({ kind: "category", value: garment, typed: token });
    else if (colour) terms.push({ kind: "color", value: colour });
    else terms.push({ kind: "word", value: token });
  }
  const seen = new Set<string>();
  const distinct = terms.filter((term) => {
    const key = `${term.kind}:${term.value}`;
    return !seen.has(key) && Boolean(seen.add(key));
  });
  return { terms: distinct, unknown: distinct.filter((term) => !isKnown(term)), corrected: changed ? tokens.join(" ") : null };
}

// The whole text, as typed, in the product's name.
export const nameHas = (item: CatalogItem, text: string): boolean => wordsOf(item).name.includes(` ${normalizeText(text)} `);
