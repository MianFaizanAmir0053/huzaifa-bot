import { garmentsOf, wordsOf } from "../catalog/words";
import { byStock, firstOfEach, isInStock } from "../catalog/search";
import { traitsOf } from "../catalog/traits";
import { applyShopQuery, categoryTiles, parseShopQuery, searchItems, shopHref, type SizeGroup, type StoreItem } from "./filter";
import { sizesOffered } from "./sizes";
import { formatRs, shopCategoryHref } from "./types";

// What the home page shows, worked out from the catalog as it is today: pieces marked "Featured" in the admin first, then
// those with a photo that suit the season. Nothing here is written by hand, so it never shows what's gone.

type InSeason = "winter" | "summer";

// In Pakistan: October to February, and the rest of the year.
export const seasonNow = (now: Date): InSeason => (now.getMonth() >= 9 || now.getMonth() <= 1 ? "winter" : "summer");

// Brands people come in asking for, as the search understands them. Only those with enough pieces are shown.
const BRANDS = [
  ["Zara", "zara"], ["Ralph Lauren", "ralph lauren"], ["Adidas", "adidas"], ["Ellesse", "ellesse"], ["Levi’s", "levis"], ["Nike", "nike"],
  ["Nautica", "nautica"], ["Tommy Hilfiger", "tommy hilfiger"], ["Lacoste", "lacoste"], ["Guess", "guess"], ["Hugo Boss", "hugo boss"], ["Armani", "armani"], ["The North Face", "north face"],
  ["Pull & Bear", "pull bear"], ["Calvin Klein", "calvin klein"], ["Payper", "payper"], ["Helvetica", "helvetica"], ["Mustang", "mustang"], ["Lonsdale", "lonsdale"],
  ["Under Armour", "under armour"], ["Puma", "puma"], ["Jack & Jones", "jack jones"], ["Wrangler", "wrangler"], ["Hummel", "hummel"], ["Cruyff", "cruyff"], ["Hoodrich", "hoodrich"], ["Russell", "russell"],
] as const;
const MANY_BRANDS = 18;
const BRAND_MIN = 3;

const SEASON_MIN = 12;
const SIZE_MIN = 3;
const SIZE_PIECES = 4;

// Kinds with fewer pieces than this are only in the menu.
const TYPE_MIN = 5;
// The large slides at the top, after the season's own.
const MANY_DOORS = 5;
const DOOR_MIN = 10;
const DOOR_PICTURES = 2;
const DOOR_SIZES = 6;
// A kind with this many photos gets a row of its own; the others share the rail.
const SHELF_PHOTOS = 4;
const MANY_SHELVES = 4;
const SHELF_PIECES = 12;
const MANY_RAILS = 8;
const RAIL_PIECES = 10;

// A kind of clothing. `fromPkr`: what the cheapest piece in stock costs.
export type HomeType = { value: string; count: number; fromPkr: number; href: string };
export type HomeDoor = HomeType & { pictures: { item: StoreItem; path: string }[]; sizes: { label: string; href: string }[] };
export type HomeShelf = HomeType & { pieces: StoreItem[] };
// `cover`: the piece that stands for the brand.
export type HomeBrand = { name: string; count: number; fromPkr: number; href: string; cover: StoreItem };
export const countLine = ({ count, fromPkr }: Pick<HomeType, "count" | "fromPkr">): string => `${count.toLocaleString("en")} pieces, from ${formatRs(fromPkr)}`;
export type HomeSize = { value: string; label: string; href: string; total: number; inStock: number; pieces: StoreItem[] };
export type Home = {
  // Null when there is too little for the time of year to open the page with it.
  season: { value: InSeason; count: number; href: string; cover: StoreItem | null } | null;
  kids: { count: number; href: string } | null;
  hero: StoreItem[];
  doors: HomeDoor[];
  types: HomeType[];
  shelves: HomeShelf[];
  rail: HomeShelf[];
  brands: HomeBrand[];
  sizes: { kind: SizeGroup["kind"]; sizes: HomeSize[] }[];
};

const EMPTY = parseShopQuery({});
const hasPhoto = (item: StoreItem) => item.imagePaths.length > 0;
const isKids = (item: StoreItem) => traitsOf(item).age === "kids";
const kindOf = (item: StoreItem) => item.category.toLowerCase();
// The best of each kind of clothing first, then the others.
const mixed = (list: readonly StoreItem[]): StoreItem[] => [...new Set([...firstOfEach(list, kindOf), ...list])];

// The sizes most of these come in, each with the pieces of this kind that come in it.
function sizesOf(all: readonly StoreItem[], category: string): { label: string; href: string }[] {
  const pieces = (group: SizeGroup) => group.sizes.reduce((sum, { count }) => sum + count, 0);
  const [group] = applyShopQuery(all, { ...EMPTY, category }).facets.sizes.filter(({ kind }) => kind !== "age").sort((a, b) => pieces(b) - pieces(a));
  const usual = new Set([...(group?.sizes ?? [])].sort((a, b) => b.count - a.count).slice(0, DOOR_SIZES));
  return (group?.sizes ?? []).filter((size) => usual.has(size)).map(({ value, label }) => ({ label, href: shopHref({ ...EMPTY, category, sizes: [value] }) }));
}

function build(all: readonly StoreItem[], now: Date): Home {
  const time = seasonNow(now);
  const fits = (item: StoreItem) => Number(traitsOf(item).season === time);
  const best = (a: StoreItem, b: StoreItem) =>
    Number(b.featured) - Number(a.featured) || Number(hasPhoto(b)) - Number(hasPhoto(a)) || fits(b) - fits(a) || Number(isKids(a)) - Number(isKids(b)) || byStock(a, b) || a.sku.localeCompare(b.sku);
  // One colour per design.
  const pieces = firstOfEach(all.filter(isInStock).sort(best), (item) => item.styleGroup || item.id);
  // A piece shows up once on the page while there are others to show.
  const used = new Set<StoreItem>();
  const take = (list: readonly StoreItem[], count: number): StoreItem[] => {
    const taken = list.filter((item) => !used.has(item)).slice(0, count);
    for (const item of taken) used.add(item);
    return taken;
  };

  // Different kinds of clothing first. Only with photos: the page opens with them.
  const hero = take(mixed(pieces.filter((item) => !isKids(item) && hasPhoto(item))), 3);

  const tiles = categoryTiles(all).filter(({ count }) => count >= TYPE_MIN);
  const named = new Set(tiles.map(({ value }) => value));
  const kinds = tiles.map(({ value, count, fromPkr }) => {
    // The few puffer jackets, too few for a place of their own, are shown with the jackets. A hoodie filed under jackets
    // isn't.
    const own = pieces.filter((item) => (kindOf(item) === value || (!named.has(kindOf(item)) && ` ${kindOf(item)} `.includes(` ${value} `))) && garmentsOf(item).size <= 1);
    const grown = own.filter((item) => !isKids(item));
    return {
      type: { value, count, fromPkr, href: shopCategoryHref(value) },
      // Children's pieces only where there is nothing else.
      own: grown.length ? grown : own,
      photos: grown.filter(hasPhoto).length,
      // Shorts in winter.
      offSeason: own.filter((item) => ![time, "all"].includes(traitsOf(item).season)).length * 2 > own.length,
    };
  }).sort((a, b) => Number(a.offSeason) - Number(b.offSeason));

  const doors = kinds
    .filter(({ type }) => type.count >= DOOR_MIN)
    .sort((a, b) => Number(a.offSeason) - Number(b.offSeason) || Number(b.photos > 0) - Number(a.photos > 0))
    .slice(0, MANY_DOORS)
    .map(({ type, own }): HomeDoor => {
      const covers = take(own.filter(hasPhoto), DOOR_PICTURES);
      // One piece alone shows its second photo too.
      const pictures = covers.length === 1 ? covers[0]!.imagePaths.slice(0, DOOR_PICTURES).map((path) => ({ item: covers[0]!, path })) : covers.map((item) => ({ item, path: item.imagePaths[0]! }));
      return { ...type, pictures, sizes: sizesOf(all, type.value) };
    });

  const inSeason = all.filter((item) => traitsOf(item).season === time).length;
  // The photos that aren't at the top of the page already.
  const left = new Map(kinds.map((kind) => [kind, kind.own.filter((item) => hasPhoto(item) && !used.has(item)).length]));
  const shelves = kinds.filter((kind) => left.get(kind)! >= SHELF_PHOTOS).sort((a, b) => left.get(b)! - left.get(a)!).slice(0, MANY_SHELVES);
  const rail = kinds.filter((kind) => !shelves.includes(kind)).slice(0, MANY_RAILS);

  const brands = BRANDS.flatMap(([name, q]): (Omit<HomeBrand, "cover"> & { own: StoreItem[] })[] => {
    // Cheaper than a search for each: most aren't here. Without the spaces, as "Levi’s" is read as two words.
    const letters = q.replaceAll(" ", "");
    if (pieces.filter((item) => wordsOf(item).name.replaceAll(" ", "").includes(letters)).length < BRAND_MIN) return [];
    const found = searchItems(all, q);
    const own = found.items.filter(isInStock).sort(best);
    if (found.closest || !own.length) return [];
    return [{ name, count: found.items.length, fromPkr: Math.min(...own.map(({ pricePkr }) => pricePkr)), href: shopHref({ ...EMPTY, q }), own }];
  }).sort((a, b) => b.count - a.count).slice(0, MANY_BRANDS);
  // A photo where there is one. Otherwise what the brand is here for most, as long as the one before isn't the same.
  const drawn = new Set<string>();
  const coverOf = (own: readonly StoreItem[]): StoreItem => {
    if (hasPhoto(own[0]!)) return own[0]!;
    const grown = own.filter((item) => !isKids(item));
    const many = new Map<string, number>();
    for (const item of grown) many.set(kindOf(item), (many.get(kindOf(item)) ?? 0) + 1);
    const usual = [...many].sort((a, b) => b[1] - a[1]).map(([kind]) => kind);
    const kind = usual.find((value) => !drawn.has(value)) ?? usual[0];
    if (kind) drawn.add(kind);
    return grown.find((item) => kindOf(item) === kind) ?? own[0]!;
  };

  const sizes = applyShopQuery(all, EMPTY).facets.sizes.map(({ kind: scale, sizes: list }) => ({
    kind: scale,
    sizes: list.filter(({ count }) => count >= SIZE_MIN).map(({ value, label, count }): HomeSize => {
      const known = (item: StoreItem) => Number(sizesOffered(item).get(value) === "in");
      const own = all.filter((item) => sizesOffered(item).has(value));
      return {
        value,
        label,
        href: shopHref({ ...EMPTY, sizes: [value] }),
        total: count,
        inStock: own.filter(known).length,
        // Different kinds of clothing, those with a photo first, then what's known to be there before what has to be
        // checked.
        pieces: mixed(firstOfEach([...own].sort((a, b) => Number(hasPhoto(b)) - Number(hasPhoto(a)) || known(b) - known(a) || best(a, b)), (item) => item.styleGroup || item.id)).slice(0, SIZE_PIECES),
      };
    }),
  })).filter((group) => group.sizes.length);

  const children = all.filter(isKids).length;
  return {
    season: inSeason >= SEASON_MIN ? { value: time, count: inSeason, href: shopHref({ ...EMPTY, seasons: [time] }), cover: pieces.find((item) => hasPhoto(item) && fits(item) && !used.has(item)) ?? hero[0] ?? null } : null,
    kids: children ? { count: children, href: shopHref({ ...EMPTY, age: "kids" }) } : null,
    hero,
    doors,
    types: kinds.map(({ type }) => type),
    shelves: shelves.map(({ type, own }) => ({ ...type, pieces: take(own, SHELF_PIECES) })),
    rail: rail.map(({ type, own }) => ({ ...type, pieces: take(own, RAIL_PIECES) })),
    brands: brands.map(({ own, ...brand }) => ({ ...brand, cover: coverOf(own) })),
    sizes,
  };
}

// The catalog is the same list for as long as it's kept (catalog.ts), and so is what's worked out from it.
const built = new WeakMap<readonly StoreItem[], Home>();
export function homeOf(all: readonly StoreItem[], now = new Date()): Home {
  const known = built.get(all);
  if (known) return known;
  const home = build(all, now);
  built.set(all, home);
  return home;
}
