import { byStock, isInStock, totalStock, type CatalogItem } from "./search";
import { KIDS, sameWearer, traitsOf, wearerOf, type Season } from "./traits";
import { categoryOf, colorOf, fabricOf, isStopWord, tokenize } from "./vocabulary";

// What a good salesperson brings to the counter next: not more of the same, but what is worn with the piece in hand, and
// for someone who is only looking, a varied choice of the best there is. Worked out from what the shop records: the kind
// of garment, who wears it, its season, price, photos and stock. Nothing here knows what sells well, so no customer may
// be told that something does.

export type Role = "bottom" | "top" | "layer" | "set" | "extra";

// By the category words of the vocabulary ("shalwar" is any pair of trousers).
const ROLES: Partial<Record<string, Role>> = {
  jeans: "bottom", shalwar: "bottom", shorts: "bottom",
  tshirt: "top", polo: "top", shirt: "top", kurta: "top",
  hoodie: "layer", sweatshirt: "layer", sweater: "layer", zipper: "layer", jacket: "layer", waistcoat: "layer",
  tracksuit: "set", suit: "set",
  socks: "extra", belt: "extra", cap: "extra",
};
// The categories the vocabulary has no word for.
const ROLES_BY_NAME: readonly (readonly [RegExp, Role])[] = [[/\bco-?\s?ords?\b/i, "set"], [/\b(?:mock|turtle|high)\s*neck\b/i, "top"], [/\bfleece\b/i, "layer"]];

export function roleOf(item: Pick<CatalogItem, "category">): Role | null {
  const kind = tokenize(item.category).map(categoryOf).filter(Boolean).at(-1);
  return (kind && ROLES[kind]) || ROLES_BY_NAME.find(([pattern]) => pattern.test(item.category))?.[1] || null;
}

// How well one kind goes with another. What isn't listed isn't worn together, or is the same thing twice.
const PAIRS: Record<Role, Partial<Record<Role, number>>> = {
  bottom: { top: 30, layer: 30, extra: 10 },
  top: { bottom: 32, layer: 24, extra: 6 },
  layer: { bottom: 32, top: 24, extra: 6 },
  set: { top: 26, layer: 20, extra: 12 },
  extra: { bottom: 24, top: 24, layer: 24 },
};

const MONTH = new Intl.DateTimeFormat("en-US", { month: "numeric", timeZone: "Asia/Karachi" });
// Pakistan's: nobody is sure what to wear in March and October.
export function seasonAt(now: Date): Season | null {
  const month = Number(MONTH.format(now));
  return month >= 11 || month <= 2 ? "winter" : month >= 4 && month <= 9 ? "summer" : null;
}

const clash = (one: Season, other: Season) => one !== "all" && other !== "all" && one !== other;
const seasonPoints = (season: Season, current: Season | null) => (season === "all" ? 6 : current === null ? 4 : season === current ? 10 : -20);

// A cheaper piece is easily added to the one in hand; one that costs twice as much is a decision of its own. Socks or a
// belt are bought along the way, or not at all.
const ALONG_THE_WAY = 0.6;
function pricePoints(piece: CatalogItem, other: CatalogItem, role: Role): number {
  const ratio = other.pricePkr / Math.max(1, piece.pricePkr);
  if (role === "extra") return ratio <= ALONG_THE_WAY ? 16 : -10;
  return ratio <= 0.25 ? 8 : ratio <= 1.1 ? 16 : Math.max(0, (16 * (2.2 - ratio)) / 1.1);
}

// People buy what they can see.
const photoPoints = (item: CatalogItem, points: number) => (item.imagePaths.length ? points : 0);
const stockPoints = (item: CatalogItem) => Math.min(totalStock(item), 8) * 1.5;

// "Guess Jeans Kids" and "Guess T Shirt": the first word that says neither what it is nor who it's for.
function brandOf(item: CatalogItem): string | undefined {
  return tokenize(item.name).find((word) => word.length > 2 && !/\d/.test(word) && !categoryOf(word) && !colorOf(word) && !fabricOf(word) && !KIDS.has(word) && !isStopWord(word));
}

const NEUTRAL = new Set(["black", "white", "offwhite", "grey", "navy"]);
function colourPoints(piece: CatalogItem, other: CatalogItem): number {
  const [one, two] = [piece, other].map(({ color }) => tokenize(color ?? "").map(colorOf).filter(Boolean));
  if (!one!.length || !two!.length) return 0;
  return [...one!, ...two!].some((colour) => NEUTRAL.has(colour!)) ? 4 : one!.some((colour) => two!.includes(colour)) ? 2 : -6;
}

export type PickOptions = {
  limit?: number;
  // Never picked: what they saw just now, what they have ordered or turned down.
  exclude?: ReadonlySet<string>;
  // Colours of one design count as one piece (catalog/styles.ts).
  styleOf?: (item: CatalogItem) => string;
  // Whether a piece comes in their size: true, false, or null while that isn't recorded.
  comesIn?: (item: CatalogItem) => boolean | null | undefined;
  // They named the kind ("is ke saath konsi pant?"): several of that one.
  kind?: (item: CatalogItem) => boolean;
  now?: Date;
};

// "… (L)": ladies' or large? Nobody wrote it down, so nobody is offered it unasked.
const UNCLEAR = /\(\s*\p{L}\s*\)\s*(?:\(\s*\d+\s*\)\s*)?$/u;
const canBeOffered = (item: CatalogItem) => isInStock(item) && !UNCLEAR.test(item.name);

type Scored<T> = { item: T; score: number; role: Role | null };
const bestFirst = <T extends CatalogItem>(scored: readonly Scored<T>[]) =>
  [...scored].sort((a, b) => b.score - a.score || byStock(a.item, b.item) || a.item.sku.localeCompare(b.item.sku, "en", { numeric: true }));

// The best one, then the best of another role, then of another category: two pairs of jeans are no outfit. But no belt
// comes before a shirt only for being something else. `groups`: the next one only fills up what the one before leaves
// open.
const MUCH_WORSE = 25;
function varied<T extends CatalogItem>(groups: readonly (readonly Scored<T>[])[], limit: number, styleOf: (item: CatalogItem) => string, oneKind = false): T[] {
  const chosen: Scored<T>[] = [];
  const isNew = ({ item }: Scored<T>) => !chosen.some((one) => (!oneKind && one.item.category.toLowerCase() === item.category.toLowerCase()) || styleOf(one.item) === styleOf(item));
  for (const ranked of groups.map(bestFirst)) {
    while (chosen.length < limit) {
      const best = ranked.find(isNew);
      if (!best) break;
      chosen.push(ranked.find((one) => isNew(one) && one.score > best.score - MUCH_WORSE && !chosen.some(({ role }) => role === one.role)) ?? best);
    }
  }
  return chosen.map(({ item }) => item);
}

// What goes with a piece, best first: each worn with it, by the same person, in the same weather, and there in their size
// as far as that is recorded.
export function goesWith<T extends CatalogItem>(piece: CatalogItem, catalog: readonly T[], options: PickOptions = {}): T[] {
  const { limit = 2, exclude = new Set<string>(), styleOf = (item) => item.id, comesIn = () => undefined, kind, now = new Date() } = options;
  const role = roleOf(piece);
  if (!role) return [];
  const current = seasonAt(now);
  const { season } = traitsOf(piece);
  const brand = brandOf(piece);
  const scored = catalog.flatMap((item): Scored<T>[] => {
    const theirs = roleOf(item);
    const pair = theirs && PAIRS[role][theirs];
    if (!pair || (kind && !kind(item)) || item.id === piece.id || exclude.has(item.id) || !canBeOffered(item) || !sameWearer(piece, item) || comesIn(item) === false) return [];
    const other = traitsOf(item).season;
    if (clash(season, other) || (theirs === "extra" && !kind && item.pricePkr > piece.pricePkr * ALONG_THE_WAY)) return [];
    const shared = item.styleTags.filter((tag) => piece.styleTags.includes(tag)).length;
    const score =
      pair + seasonPoints(other, current) + photoPoints(item, 20) + stockPoints(item) + pricePoints(piece, item, theirs) + colourPoints(piece, item) +
      (brand && brandOf(item) === brand ? 12 : 0) + (comesIn(item) ? 12 : 0) + Math.min(shared, 2) * 3;
    return [{ item, score, role: theirs }];
  });
  // A girls' sweater only after the plain kids' ones, for a child nobody called a girl.
  return varied([scored.filter(({ item }) => wearerOf(item) === wearerOf(piece)), scored], limit, styleOf, Boolean(kind));
}

// The shop window, for who asks to be shown something and hasn't said what: one of a kind, in season, well stocked, those
// with a photo first; children's pieces, clothes for another season, socks and belts only when there is little else.
// `leansTo`: who they shop for, when they said so.
export function bestPicks<T extends CatalogItem>(catalog: readonly T[], options: PickOptions & { leansTo?: (item: CatalogItem) => boolean } = {}): T[] {
  const { limit = 3, exclude = new Set<string>(), styleOf = (item) => item.id, comesIn = () => undefined, leansTo = () => false, now = new Date() } = options;
  const current = seasonAt(now);
  const scored = catalog.flatMap((item): Scored<T>[] => {
    if (exclude.has(item.id) || !canBeOffered(item) || comesIn(item) === false) return [];
    const { season, age } = traitsOf(item);
    const wanted = leansTo(item);
    const role = roleOf(item);
    const score = photoPoints(item, 30) + seasonPoints(season, current) + stockPoints(item) + (wanted ? 60 : age === "kids" ? -60 : 0) + (comesIn(item) ? 12 : 0) + (role ? 8 : 0);
    return [{ item, score, role }];
  });
  const clothes = scored.filter(({ item, role }) => role !== "extra" && (traitsOf(item).age !== "kids" || leansTo(item)));
  const forNow = ({ item }: Scored<T>) => current === null || !clash(traitsOf(item).season, current);
  return varied([clothes.filter(forNow), clothes, scored], limit, styleOf);
}

// For "mehnga hai" when nothing of its kind costs less: another kind that does the same job, a sweatshirt for a hoodie.
// The dearest of them first, as it comes closest to what they liked. A cap does no belt's job, nor shorts that of jeans
// in January.
export function cheaperInstead<T extends CatalogItem>(piece: CatalogItem, catalog: readonly T[], options: PickOptions = {}): T[] {
  const { limit = 3, exclude = new Set<string>(), styleOf = (item) => item.id, comesIn = () => undefined, now = new Date() } = options;
  const role = roleOf(piece);
  const { season: its } = traitsOf(piece);
  const season = its === "all" ? (seasonAt(now) ?? "all") : its;
  const fitting = catalog.filter(
    (item) =>
      role !== null && role !== "extra" && roleOf(item) === role && item.pricePkr < piece.pricePkr && !exclude.has(item.id) && item.id !== piece.id &&
      canBeOffered(item) && sameWearer(piece, item) && comesIn(item) !== false && !clash(season, traitsOf(item).season),
  );
  const seen = new Set<string>();
  return fitting
    .sort((a, b) => b.pricePkr - a.pricePkr || byStock(a, b) || a.sku.localeCompare(b.sku, "en", { numeric: true }))
    .filter((item) => !seen.has(styleOf(item)) && seen.add(styleOf(item)))
    .slice(0, limit);
}
