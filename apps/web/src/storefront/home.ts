import { garmentsOf, wordsOf } from "../catalog/words";
import { byStock, firstOfEach, isInStock } from "../catalog/search";
import { traitsOf } from "../catalog/traits";
import { tokenize } from "../catalog/vocabulary";
import { applyShopQuery, categoryTiles, parseShopQuery, searchItems, shopHref, type SizeGroup, type StoreItem } from "./filter";
import { sizesOffered } from "./sizes";
import { shopCategoryHref } from "./types";

// What the home page shows, worked out from the catalog as it is today: pieces marked "Featured" in the admin first, then
// those with a photo that suit the season. Nothing here is written by hand, so it never shows what's gone.

type InSeason = "winter" | "summer";

// In Pakistan: October to February, and the rest of the year.
export const seasonNow = (now: Date): InSeason => (now.getMonth() >= 9 || now.getMonth() <= 1 ? "winter" : "summer");

// Brands people come in asking for, as the search understands them. Only those with enough pieces are shown.
const BRANDS = [
  ["Zara", "zara"], ["Ralph Lauren", "ralph lauren"], ["Adidas", "adidas"], ["Ellesse", "ellesse"], ["Levi’s", "levis"], ["Nike", "nike"],
  ["Nautica", "nautica"], ["Tommy Hilfiger", "tommy hilfiger"], ["Lacoste", "lacoste"], ["Guess", "guess"], ["Hugo Boss", "hugo boss"], ["Armani", "armani"], ["The North Face", "north face"],
] as const;
const MANY_BRANDS = 6;
const BRAND_MIN = 5;

const MANY_CATEGORIES = 6;
// Kinds with fewer pieces than this are only in the menu.
const CATEGORY_MIN = 3;
const SEASON_MIN = 12;
const SIZE_MIN = 3;

export type HomeCategory = { value: string; count: number; href: string; cover: StoreItem | null };
export type HomeBrand = { name: string; count: number; href: string; pieces: StoreItem[] };
export type HomeSize = { value: string; label: string; href: string; total: number; inStock: number; pieces: StoreItem[] };
export type Home = {
  // Null when there is too little for the time of year to open the page with it.
  season: { value: InSeason; count: number; href: string; cover: StoreItem | null } | null;
  kids: { count: number; href: string } | null;
  hero: StoreItem[];
  row: { category: string; count: number; href: string; pieces: StoreItem[] } | null;
  categories: HomeCategory[];
  moreCategories: HomeCategory[];
  brands: HomeBrand[];
  sizes: { kind: SizeGroup["kind"]; sizes: HomeSize[] }[];
};

const EMPTY = parseShopQuery({});
const hasPhoto = (item: StoreItem) => item.imagePaths.length > 0;
const isKids = (item: StoreItem) => traitsOf(item).age === "kids";
const kindOf = (item: StoreItem) => item.category.toLowerCase();
// The best of each kind of clothing first, then the others.
const mixed = (list: readonly StoreItem[]): StoreItem[] => [...new Set([...firstOfEach(list, kindOf), ...list])];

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

  const tiles = categoryTiles(all);
  const covers = new Map<string, StoreItem>();
  for (const { value } of tiles.slice(0, MANY_CATEGORIES)) {
    // "Puffer jacket" may stand for jackets; a hoodie filed under jackets may not.
    const [cover] = take(pieces.filter((item) => hasPhoto(item) && !isKids(item) && garmentsOf(item).size <= 1 && ` ${kindOf(item)} `.includes(` ${value} `)), 1);
    if (cover) covers.set(value, cover);
  }
  const category = ({ value, count }: { value: string; count: number }): HomeCategory => ({ value, count, href: shopCategoryHref(value), cover: covers.get(value) ?? null });

  // Different kinds of clothing first, as far as there are photos of them.
  const seasonal = pieces.filter((item) => !isKids(item));
  const shown = seasonal.filter((item) => item.featured || hasPhoto(item));
  const hero = take([...new Set([...mixed(shown), ...seasonal.filter(fits), ...seasonal])], 4);

  const inSeason = all.filter((item) => traitsOf(item).season === time).length;
  // The sliding row: the season's kind of clothing with the most photos.
  const kinds = tiles.map(({ value, count }) => {
    const own = seasonal.filter((item) => kindOf(item) === value);
    return { value, count, own, photos: own.filter(hasPhoto).length, fitting: own.filter(fits).length };
  });
  const [kind] = kinds.filter(({ own, fitting }) => own.length >= 5 && fitting * 2 >= own.length).sort((a, b) => b.photos - a.photos || b.fitting - a.fitting);
  const row = kind ? { category: kind.value, count: kind.count, href: shopCategoryHref(kind.value), pieces: take(kind.own, 10) } : null;

  const brands = BRANDS.flatMap(([name, q]): HomeBrand[] => {
    const words = ` ${tokenize(q).join(" ")} `;
    // Cheaper than a search for each: most aren't here.
    if (pieces.filter((item) => wordsOf(item).name.includes(words)).length < BRAND_MIN) return [];
    const found = searchItems(all, q);
    const own = found.items.filter(isInStock).sort(best);
    return found.closest ? [] : [{ name, count: found.items.length, href: shopHref({ ...EMPTY, q }), pieces: mixed(firstOfEach(own, (item) => item.styleGroup || item.id)).slice(0, 4) }];
  }).sort((a, b) => Number(hasPhoto(b.pieces[0]!)) - Number(hasPhoto(a.pieces[0]!)) || b.count - a.count).slice(0, MANY_BRANDS);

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
        // What's known to be there before what has to be checked.
        pieces: [...new Set([1, 0].flatMap((sure) => mixed(firstOfEach(own.filter((item) => known(item) === sure).sort(best), (item) => item.styleGroup || item.id))))].slice(0, 3),
      };
    }),
  })).filter((group) => group.sizes.length);

  const children = all.filter(isKids).length;
  return {
    season: inSeason >= SEASON_MIN ? { value: time, count: inSeason, href: shopHref({ ...EMPTY, seasons: [time] }), cover: pieces.find((item) => hasPhoto(item) && fits(item) && !used.has(item)) ?? hero[0] ?? null } : null,
    kids: children ? { count: children, href: shopHref({ ...EMPTY, age: "kids" }) } : null,
    hero,
    row,
    // Those with a photo first: the first two are the large ones.
    categories: tiles.slice(0, MANY_CATEGORIES).map(category).sort((a, b) => Number(b.cover !== null) - Number(a.cover !== null)),
    moreCategories: tiles.slice(MANY_CATEGORIES).filter(({ count }) => count >= CATEGORY_MIN).slice(0, 7).map(category),
    brands,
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

