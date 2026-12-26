import { relatedItems } from "../storefront/filter";
import { isInStock, type CatalogItem } from "./search";
import { onePerStyle, styleIndex, type StyleIndex } from "./styles";
import { sameWearer, traitsOf } from "./traits";

// What to suggest after a product's card: up to `limit` pieces in stock. One other colour of the same design comes
// first, then what the website's "You may also like" ranks highest (same category, shared style tags, same fabric,
// closer price), one colour per design. Pieces that share none of category, style tag or fabric aren't suggested at
// all: a men's waistcoat is no follow-up to a lawn kurta, however close the price. A kids' piece leads to any kids' piece:
// there are few of each kind.
export function relatedProducts(
  product: CatalogItem,
  catalog: readonly CatalogItem[],
  exclude: ReadonlySet<string> = new Set(),
  limit = 3,
  styles: StyleIndex = styleIndex(catalog),
): CatalogItem[] {
  if (limit <= 0) return [];
  const style = styles.styleOf(product);
  const open = catalog.filter((other) => other.id !== product.id && !exclude.has(other.id) && isInStock(other));
  const colourway = open.filter((other) => styles.styleOf(other) === style).sort((a, b) => a.sku.localeCompare(b.sku, "en", { numeric: true }))[0];
  const category = product.category.toLowerCase();
  const material = product.material?.trim().toLowerCase();
  const kids = traitsOf(product).age === "kids";
  const related = open.filter(
    (other) =>
      styles.styleOf(other) !== style &&
      (other.category.toLowerCase() === category ||
        (kids && sameWearer(product, other)) ||
        other.styleTags.some((tag) => product.styleTags.includes(tag)) ||
        Boolean(material && other.material?.trim().toLowerCase() === material)),
  );
  const ranked = onePerStyle(relatedItems(related, product, related.length), (other) => styles.styleOf(other));
  return [...(colourway ? [colourway] : []), ...ranked].slice(0, limit);
}
