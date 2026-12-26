import { firstOfEach, isInStock, type CatalogItem } from "./search";

// The name a product goes by in chat and on its card: the colour added when the name doesn't say it, so the colours of
// one design (all called "Cambric Straight Trouser") never read as the same piece. Same rule as the website's
// "Chat on WhatsApp" text (storefront/chat.ts).
export function productLabel(product: Pick<CatalogItem, "name" | "color">): string {
  const name = product.name.trim();
  const color = product.color?.trim();
  return color && !name.toLowerCase().includes(color.toLowerCase()) ? `${name} (${color})` : name;
}

// One design in several colours: the owner adds each colour as its own product (HZ602-BLA, HZ602-IVO, HZ602-WHI),
// usually under one name. Products count as one design when
// - they share the website's colour group (products.style_group, set by the owner), or
// - in one category, their codes differ only in a colour code at the end ("HZ602-" + "BLA" / "IVO").
// Never by the name alone: different designs often share a plain name ("Embroidered Lawn Suit" in pink, blue and green,
// codes 2001, 2003, 2007), and grouping them would hide two of them behind one card.
export type StyleIndex = {
  // The same key for every colour of a design.
  styleOf(product: Pick<CatalogItem, "id">): string;
  // The design's other colours in stock, as the owner wrote them ("Ivory"), lowest code first. Leaves out the product's
  // own colour and the products in `exclude` (cards sent in the same reply).
  otherColours(product: CatalogItem, exclude?: ReadonlySet<string>): string[];
};

// More colours than this don't fit a card's caption nicely.
const MAX_COLOURS = 6;

const bySku = (a: CatalogItem, b: CatalogItem) => a.sku.localeCompare(b.sku, "en", { numeric: true });

// "HZ602-BLA" → "HZ602": a code with a digit, then a colour code of letters only.
export function skuStem(sku: string): string | undefined {
  const match = sku.trim().match(/^(.+?)[-_ ]+([A-Za-z]{2,8})$/);
  const stem = match?.[1]?.toUpperCase();
  return stem && stem.length >= 3 && /\d/.test(stem) ? stem : undefined;
}

export function styleIndex(catalog: readonly CatalogItem[]): StyleIndex {
  const parent = new Map(catalog.map((product) => [product.id, product.id]));
  const root = (id: string): string => {
    let current = id;
    for (let next = parent.get(current); next !== undefined && next !== current; next = parent.get(current)) current = next;
    return current;
  };
  const join = (a: string, b: string) => {
    const [first, second] = [root(a), root(b)];
    if (first !== second) parent.set(second, first);
  };

  const buckets = new Map<string, CatalogItem[]>();
  const add = (key: string, product: CatalogItem) => buckets.set(key, [...(buckets.get(key) ?? []), product]);
  for (const product of catalog) {
    const category = product.category.trim().toLowerCase();
    const group = product.styleGroup?.trim().toUpperCase();
    if (group) add(`group ${group}`, product);
    const stem = skuStem(product.sku);
    if (stem) add(`code ${category} ${stem}`, product);
  }
  for (const members of buckets.values()) for (const member of members.slice(1)) join(members[0]!.id, member.id);

  const designs = new Map<string, CatalogItem[]>();
  for (const product of [...catalog].sort(bySku)) {
    const key = root(product.id);
    designs.set(key, [...(designs.get(key) ?? []), product]);
  }
  const styleOf = (product: Pick<CatalogItem, "id">) => (parent.has(product.id) ? `style:${root(product.id)}` : `product:${product.id}`);

  return {
    styleOf,
    otherColours(product, exclude = new Set()) {
      const own = product.color?.trim().toLowerCase();
      const seen = new Set(own ? [own] : []);
      const colours: string[] = [];
      for (const other of parent.has(product.id) ? (designs.get(root(product.id)) ?? []) : []) {
        const colour = other.color?.trim();
        if (other.id === product.id || exclude.has(other.id) || !colour || seen.has(colour.toLowerCase()) || !isInStock(other)) continue;
        seen.add(colour.toLowerCase());
        colours.push(colour);
      }
      return colours.slice(0, MAX_COLOURS);
    },
  };
}

// The first item of each design, in order: three colours of one trouser are one result.
export function onePerStyle<T>(items: readonly T[], styleOf: (item: T) => string): T[] {
  return firstOfEach(items, styleOf);
}
