import { goesWith } from "../catalog/outfit";
import { styleIndex, type StyleIndex } from "../catalog/styles";
import { relatedItems, type StoreItem } from "./filter";

// The two rows at the end of a product's page: what is worn with it, then the pieces closest to it.

const WORN_WITH = 6;
const RELATED = 10;

// The catalog is the same list for as long as it's kept (catalog.ts). Finding its designs sorts all of it, too slow to do
// again for every visitor.
const indexes = new WeakMap<readonly StoreItem[], StyleIndex>();
function stylesOf(all: readonly StoreItem[]): StyleIndex {
  const known = indexes.get(all);
  if (known) return known;
  const styles = styleIndex(all);
  indexes.set(all, styles);
  return styles;
}

// A design is in one of the two only, whatever its colour.
export function shelvesOf(all: readonly StoreItem[], item: StoreItem, now = new Date()): { wornWith: StoreItem[]; related: StoreItem[] } {
  const { styleOf } = stylesOf(all);
  const wornWith = goesWith(item, all, { limit: WORN_WITH, styleOf, now });
  const taken = new Set(wornWith.map(styleOf));
  const closest = relatedItems(all.filter((other) => !taken.has(styleOf(other))), item, RELATED);
  // Those with a photo first.
  return { wornWith, related: closest.sort((a, b) => Number(b.imagePaths.length > 0) - Number(a.imagePaths.length > 0)) };
}
