import type { CatalogItem } from "./search";
import { isUnknownSize } from "./admin/validation";
import { categoryOf, fold, normalizeText, tokenize } from "./vocabulary";

// Season and age, which the till doesn't record. Worked out from what it does: the name ("Mix Trouser (Win)", "Kids
// Guess Jeans"), the kind of clothing and the sizes. A style tag set on the product ("winter", "summer", "all year",
// "kids", "adult") always wins.

export const SEASONS = { winter: "Winter", summer: "Summer", all: "All year" } as const;
export type Season = keyof typeof SEASONS;
export const AGES = { adult: "Adults", kids: "Kids" } as const;
export type Age = keyof typeof AGES;

type Traits = { season: Season; age: Age };
type Described = Pick<CatalogItem, "name" | "category" | "styleTags" | "aliases" | "variants">;

export const KIDS: ReadonlySet<string> = new Set(["kids", "kid", "baby", "bachon", "children", "child", "infant", "infants", "junior", "juniors", "toddler", "toddlers", "toldder", "boy", "boys", "girl", "girls"]);

const words = (...list: string[]) => new Set(list.map(normalizeText));
const WINTER_NAMED = words("winter", "win", "wtr");
const SUMMER_NAMED = words("summer", "sum", "smr");
const WARM = new Set(["fleece", "wool", "woolen", "woollen", "sherpa", "fur", "furr", "puffer", "corduroy", "thermal", "quilted"].map(fold));
const WINTER_GARMENTS = new Set(["jacket", "hoodie", "zipper", "sweatshirt", "sweater"]);
const SUMMER_GARMENTS = new Set(["tshirt", "polo", "shorts"]);

// How customers ask for one: "winter jacket", "garmiyon ke liye", "garam kapray" (warm clothes).
const WINTER_ASKED = words("winter", "winters", "sardi", "sardiyon", "sardion", "sardiyan", "sardiyo", "thand", "garam", "سردی", "سردیوں", "گرم");
const SUMMER_ASKED = words("summer", "summers", "garmi", "garmiyon", "garmion", "garmiyan", "garmiyo", "گرمی", "گرمیوں");
export const seasonAsked = (token: string): "winter" | "summer" | undefined => (WINTER_ASKED.has(token) ? "winter" : SUMMER_ASKED.has(token) ? "summer" : undefined);

const hasAny = (tokens: readonly string[], wanted: ReadonlySet<string>) => tokens.some((token) => wanted.has(token));

function seasonFor(item: Described, name: readonly string[], tags: readonly string[]): Season {
  if (tags.some((tag) => /^all (?:year|season)s?$/.test(tag))) return "all";
  if (hasAny(tags, WINTER_NAMED)) return "winter";
  if (hasAny(tags, SUMMER_NAMED)) return "summer";
  if (hasAny(name, WINTER_NAMED)) return "winter";
  if (hasAny(name, SUMMER_NAMED)) return "summer";
  const category = tokenize(item.category);
  if ([...name, ...category].some((token) => WARM.has(fold(token)))) return "winter";
  const garment = category.map(categoryOf).filter(Boolean).at(-1) ?? "";
  if (WINTER_GARMENTS.has(garment)) return "winter";
  // FS and HS are the till's full and half sleeves.
  if (SUMMER_GARMENTS.has(garment)) return name.includes("fs") ? "all" : "summer";
  return garment === "shirt" && name.includes("hs") ? "summer" : "all";
}

// "8-9Y", "18 months".
const CHILD_SIZE = /\d\s*(?:y|yrs?|years?|m|months?)$/i;

function ageFor(item: Described, name: readonly string[], tags: readonly string[]): Age {
  if (tags.some((tag) => /^adults?$/.test(tag))) return "adult";
  if (hasAny(tags, KIDS) || hasAny(name, KIDS) || hasAny(tokenize(item.category), KIDS) || hasAny(item.aliases.flatMap(tokenize), KIDS)) return "kids";
  const sizes = item.variants.map((variant) => variant.size.trim()).filter((size) => !isUnknownSize(size));
  return sizes.length > 0 && sizes.every((size) => CHILD_SIZE.test(size)) ? "kids" : "adult";
}

const LADIES = /^(?:ladies|lady|wom[ae]ns?|female)$/;
type Wearer = "adults" | "ladies" | "kids" | "boys" | "girls";
export function wearerOf(item: Described): Wearer {
  const name = tokenize(item.name);
  if (traitsOf(item).age === "adult") return name.some((word) => LADIES.test(word)) ? "ladies" : "adults";
  return name.some((word) => /^boys?$/.test(word)) ? "boys" : name.some((word) => /^girls?$/.test(word)) ? "girls" : "kids";
}

// Could one person wear both? A "Kids" piece goes with a boys' or a girls' one, those two not with each other.
export function sameWearer(a: Described, b: Described): boolean {
  const [one, other] = [wearerOf(a), wearerOf(b)];
  const child = (wearer: Wearer) => wearer === "boys" || wearer === "girls";
  return one === other || (one === "kids" && child(other)) || (other === "kids" && child(one));
}

const cache = new WeakMap<Described, Traits>();

export function traitsOf(item: Described): Traits {
  const cached = cache.get(item);
  if (cached) return cached;
  const name = tokenize(item.name);
  const tags = item.styleTags.map(normalizeText);
  const traits: Traits = { season: seasonFor(item, name, tags), age: ageFor(item, name, tags) };
  cache.set(item, traits);
  return traits;
}
