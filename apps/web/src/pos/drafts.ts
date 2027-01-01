import { UNKNOWN_SIZE_LABEL, isUnknownSize, letterSize, normalizeSize } from "../catalog/admin/validation";

// The till's items that the website doesn't have, as products: name, price and stock are the till's, photos and the rest
// are for a person to add. Of some products the till has a code for each size, and the size at the end of the name
// ("LEVI'S 511 GREY (40)"): those become one product. A size that can't be read is left open, never guessed.

export type TillItem = { code: string; name: string; category: string | null; quantity: number; customer_price: number | null };

export type ShopProduct = {
  id: string;
  sku: string;
  category: string;
  status: string;
  product_variants: { normalized_size: string; variant_sku: string | null }[];
};

// Rows to save, as the database has them.
export type ProductPlan = {
  products: { id: string; sku: string; name: string; category: string; price_pkr: number; status: "draft" | "active" }[];
  // Of these products, and of some that are here already and only miss this size.
  sizes: { product_id: string; size_label: string; normalized_size: string; stock_qty: number; variant_sku: string }[];
  // Products that need nothing added: the item is here already, or its code is a product here whose sizes were given other
  // codes, and only a person can say why.
  here: string[];
};

// What a person adds, as drafts to look over: the item with this code, or everything in stock that isn't here yet.
export const planDrafts = (items: readonly TillItem[], products: readonly ShopProduct[], only: string | null = null): ProductPlan => planProducts(items, products, "draft", only);

// What goes on sale by itself: everything in stock that isn't here yet, and that the till has a name and a price for.
export const planArrivals = (items: readonly TillItem[], products: readonly ShopProduct[]): ProductPlan => planProducts(items, products, "active", null);

function planProducts(items: readonly TillItem[], products: readonly ShopProduct[], status: "draft" | "active", only: string | null): ProductPlan {
  const bySku = new Map(products.map((product) => [product.sku.toUpperCase(), product]));
  const followed = new Map(products.flatMap((product) => codesOf(product).map((code) => [code, product] as const)));
  const usual = usualCategories(items, followed);
  const kinds = new Map([...products.map(({ category }) => [category, category] as const), ...usual]);
  const fileUnder = ({ category, name }: TillItem): string => (category === null ? kindIn(name, kinds) : (usual.get(category) ?? category.toLowerCase()));

  const read = items.map((item) => ({ ...item, ...readSize(item.name), category: fileUnder(item) }));
  // One product has one price, so another price is another product.
  const familyOf = (item: (typeof read)[number]) => JSON.stringify([item.category, item.base, item.customer_price]);
  const families = Map.groupBy(read.filter((item) => item.size), familyOf);

  const arrives = status === "active";
  const wanted = read.filter((item) =>
    only === null ? item.quantity >= 1 && !followed.has(item.code) && (!arrives || (item.name !== "" && item.customer_price !== null)) : item.code === only,
  );

  const plan: ProductPlan = { products: [], sizes: [], here: [] };
  // The product that a family's sizes go into, once its first one has been seen to.
  const started = new Map<string, string>();
  for (const item of wanted.sort((a, b) => a.code.localeCompare(b.code, "en", { numeric: true }))) {
    const key = familyOf(item);
    const family = families.get(key) ?? [];
    const sized = item.size !== null && (item.sure || family.length > 1) && new Set(family.map((member) => member.size)).size === family.length;
    const label = sized ? item.size! : UNKNOWN_SIZE_LABEL;
    const normalized = normalizeSize(label);
    const missesIt = sized ? family.map((member) => followed.get(member.code)).find((product) => product && missesSize(product, normalized)) : undefined;

    // Without any sizes: made by hand, or left behind when adding was cut off.
    const sameCode = bySku.get(item.code);
    // By itself nothing goes into one that somebody is still making, or has put away.
    if (arrives && sameCode && !sameCode.product_variants.length && sameCode.status !== "active") {
      plan.here.push(sameCode.id);
      continue;
    }
    const target = sameCode && !sameCode.product_variants.length ? sameCode : missesIt;
    const already = followed.get(item.code) ?? (target ? undefined : sameCode);
    if (already) {
      plan.here.push(already.id);
      continue;
    }

    let productId = target?.id ?? (sized ? started.get(key) : undefined);
    if (!productId) {
      productId = crypto.randomUUID();
      const name = draftName((sized ? item.base : item.name) || item.code, item.category, sized && family.every((member) => isAge(member.size!)));
      // Nobody looks at it before it is for sale, so it isn't left without a category.
      const category = item.category || (arrives ? "other" : "");
      plan.products.push({ id: productId, sku: item.code, name, category, price_pkr: item.customer_price ?? 0, status });
    }
    // Not for a product that is here already: whether it misses a size is a question for each one.
    if (sized && !missesIt) started.set(key, productId);
    plan.sizes.push({
      product_id: productId,
      size_label: label,
      normalized_size: normalized,
      // As sync_pos_items counts: below zero is none left.
      stock_qty: Math.min(999_999, Math.max(0, Math.floor(item.quantity))),
      variant_sku: item.code,
    });
  }
  return plan;
}

// The codes a product's sizes follow, as in the view pos_size_codes: their own, or the product's when none has its own.
function codesOf({ sku, product_variants: sizes }: ShopProduct): string[] {
  const own = sizes.flatMap((size) => size.variant_sku?.toUpperCase() ?? []);
  if (own.some((code) => code !== sku.toUpperCase())) return own;
  return sizes.length ? [sku.toUpperCase()] : [];
}

// A size may go into a product that is here already, except one that was put away, or whose own size nobody has entered.
// The size itself may be there without a code: then it gets the till's.
const missesSize = (product: ShopProduct, normalized: string): boolean =>
  product.status !== "archived" &&
  product.product_variants.every((size) => !isUnknownSize(size.normalized_size) && (size.normalized_size !== normalized || !size.variant_sku));

// The shop's own word for each of the till's groups ("SWEAT" is "sweatshirt" here): what most of its products have.
function usualCategories(items: readonly TillItem[], followed: ReadonlyMap<string, ShopProduct>): Map<string, string> {
  const known = items.flatMap(({ code, category }) => (category !== null && followed.has(code) ? [{ group: category, here: followed.get(code)!.category }] : []));
  return new Map(
    [...Map.groupBy(known, ({ group }) => group)].map(([group, members]) => {
      const votes = [...Map.groupBy(members, ({ here }) => here)].sort(([, a], [, b]) => b.length - a.length);
      return [group, votes[0]![0]];
    }),
  );
}

const plain = (text: string): string => ` ${text.toLowerCase().replace(/[^a-z\d]+/g, " ").trim()} `;

// An item that has no group in the till, by the first kind of clothing in its name: "MIX HOODIE /ZIPPER" is a hoodie.
// `kinds`: the till's groups and the shop's own categories, each with the category it stands for.
function kindIn(name: string, kinds: ReadonlyMap<string, string>): string {
  const words = plain(name);
  const found = [...kinds].map(([word, category]) => ({ at: words.indexOf(plain(word)), length: word.length, category })).filter(({ at }) => at >= 0);
  return found.sort((a, b) => a.at - b.at || b.length - a.length)[0]?.category ?? "";
}

// `sure` is false for a letter in brackets: "(L)" is also how the shop writes "ladies", so it only counts when the same
// product has other sizes too.
const SIZES: { pattern: RegExp; sure: boolean }[] = [
  { pattern: /\s*\((2[4-9]|[345]\d)\)$/, sure: true }, // LEVI'S 511 GREY (40)
  { pattern: /\s*\(([SML]|X{1,3}L|[2-5]XL)\)$/, sure: false }, // MILANO JERSEY TR (M)
  { pattern: /(?:\s*\(\d{3}\))?\s+(\d{1,2}(?:-\d{1,2})? ?Y)$/, sure: true }, // GUESS 7 Y, CRUYFF T SHIRT (116) 5-6Y
  { pattern: /\s+(\d{1,2} M)$/, sure: true }, // GUESS 18 M: months
  { pattern: /\s+(\d{2}-\d{2})$/, sure: true }, // HOODRICH T SHIRT 10-12
  { pattern: /\s+([SML]|X{1,3}L|[2-5]XL)$/, sure: true }, // JACK&JONES HOODIE XL
];

function readSize(name: string): { base: string; size: string | null; sure: boolean } {
  for (const { pattern, sure } of SIZES) {
    const size = name.match(pattern)?.[1];
    if (size) return { base: name.replace(pattern, ""), size: sizeLabel(size), sure };
  }
  return { base: name, size: null, sure: false };
}

const sizeLabel = (size: string): string => (/^\d/.test(size) && !size.endsWith("XL") ? size.replace(/ M$/, " months").replace(/ Y$/, "Y") : letterSize(size));
const isAge = (size: string): boolean => /(?:Y|months)$|^\d+-\d+$/.test(size);

// The till's short forms, and a misspelling it has in many names.
const WORDS: Record<string, string> = {
  tr: "trouser",
  jkt: "jacket",
  dnm: "denim",
  pln: "plain",
  wh: "white",
  dblue: "dark blue",
  midblue: "mid blue",
  iceblue: "ice blue",
  skyblue: "sky blue",
  rubgy: "rugby",
};
const GARMENT = /\b(?:shirts?|hoodies?|zippers?|jeans?|jackets?|polo|trousers?|pants?|shorts?|track ?suits?|sweat|sweaters?|boxer|belt|cap|socks|cargo|suit|fleece)\b/;

const letters = (text: string): string => text.replace(/[^a-z]/g, "");

// "LEVI'S 511 GREY" in the group JEANS: "Levi's 511 Grey Jeans". The bot's suggestions show the name and nothing else, so
// it has to say what the thing is, and that it is for children.
function draftName(name: string, category: string, forKids: boolean): string {
  let words = name.toLowerCase().replace(/[a-z]+/g, (word) => WORDS[word] ?? word);
  if (!GARMENT.test(words) && !letters(words).includes(letters(category))) words += ` ${category}`;
  if (forKids && !/\bkids?\b/.test(words)) words = `kids ${words}`;
  return (
    words
      .replace(/(^|[\s/(&.-])([a-z])/g, (_, before: string, letter: string) => before + letter.toUpperCase())
      // BDG, HS, LFC: without a vowel it is an abbreviation. And the others in this shop's names.
      .replace(/\b(?:(?!mr\b)[bcdfghjklmnpqrstvwxz]{2,}|dkny|exp|imp|jka|nba|org|us)\b/gi, (short) => short.toUpperCase())
  );
}
