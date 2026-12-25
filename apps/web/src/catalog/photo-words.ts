import { extractFilters, scoreProduct, type CatalogItem } from "./search";
import { PHOTO_CANDIDATE_BAND, type SemanticHit } from "./semantic";
import { canonicalToken, isStopWord, tokenize } from "./vocabulary";

// What a photo's caption says about the piece ("ye maroon kurta M mein hai?"): the garment, the colour, and other words
// that can describe a product (fabric, print, words of its name, its code). Sizes, prices, greetings and filler don't
// count. Photo similarity alone is a weak signal (catalog/semantic.ts); these words tell the close matches apart.
export type PhotoWords = { category?: string; color?: string; words: string[] };

// Caption words about the photo or the purchase, not about which product it is ("same design", "is jaisa", "kitne ka").
// (Stop words such as "wala", "hai" and "available" are dropped already.)
const FILLER_WORDS = [
  "same", "similar", "exact", "exactly", "design", "designs", "piece", "item", "items", "product", "products", "photo", "picture",
  "image", "screenshot", "post", "status", "story", "dekha", "dekhi", "dekho", "dekhein", "dekhen", "jaisa", "jaisi", "jesa",
  "jesi", "jaise", "jese", "isi", "iss", "isko", "iska", "iski", "uska", "uski", "kitne", "kitna", "kitni", "kitnay", "qeemat",
  "keemat", "kimat", "milega", "milegi", "milay", "colour", "color", "rang", "order", "lena", "leni", "chahte", "chahti", "new",
  "naya", "nayi", "batayein", "bataein", "bataiye", "saath", "sath", "iske", "uske", "inka", "inki", "inke", "unka", "unki", "unke",
  "یہ", "وہ", "والا", "والی", "جیسا", "جیسی", "قیمت", "کتنے", "کتنا", "کتنی", "ڈیزائن", "تصویر", "ملے", "رنگ",
];
const FILLER = new Set(FILLER_WORDS.flatMap((word) => tokenize(word)));
// More would only add noise: captions are short.
const MAX_WORDS = 6;

// "Is kurta ke saath trouser milega?", "iske sath dupatta bhi hai?", "kurta with matching trouser", "is ke liye dupatta": a
// garment named after "ke saath", "with" or "ke liye" goes with the photo's piece, it isn't the piece. That part of the
// sentence is left out when it names a garment ("kurta with embroidery" still describes the kurta).
const ALONG_WITH =
  /(?:(?<![\p{L}\p{N}])(?:saath|sath|with|(?:ke|k|kay)\s+(?:liye|liay|lye))(?![\p{L}\p{N}])|ساتھ(?!\p{L})|(?:کے|کی)\s*(?:لیے|لئے)(?!\p{L}))[^.!?۔\n]*/giu;
const withoutAlongWith = (caption: string) => caption.replace(ALONG_WITH, (part) => (extractFilters(part).category ? " " : part));

export function photoWords(caption: string): PhotoWords {
  const filters = extractFilters(withoutAlongWith(caption));
  const words = [
    ...new Set(
      tokenize(filters.text ?? "")
        .filter((token) => token.length >= 3 && !FILLER.has(token) && !isStopWord(token))
        .map(canonicalToken),
    ),
  ].slice(0, MAX_WORDS);
  return { ...(filters.category ? { category: filters.category } : {}), ...(filters.color ? { color: filters.color } : {}), words };
}

export function hasPhotoWords(words: PhotoWords): boolean {
  return Boolean(words.category || words.color || words.words.length);
}

// The words a product can be told apart by: its name, other names, style tags, fabric, what its photos show, its code.
// Not the description, whose general words ("elegant", "comfortable") would agree with any caption.
const productWords = new WeakMap<CatalogItem, Set<string>>();
function wordsOf(product: CatalogItem): Set<string> {
  const cached = productWords.get(product);
  if (cached) return cached;
  const text = [product.name, ...product.aliases, ...product.styleTags, product.material ?? "", product.aiText, product.sku].join(" ");
  const words = new Set(tokenize(text).filter((token) => !isStopWord(token)).map(canonicalToken));
  productWords.set(product, words);
  return words;
}

type Fit = { agreement: number; contradicts: boolean };

// How well a product fits the caption: the garment counts most (a related one, "shirt" for a kurta, less), then the
// colour, then each other word they share. The wrong garment contradicts the caption.
export function captionFit(product: CatalogItem, words: PhotoWords): Fit {
  const hit = scoreProduct(product, { category: words.category, color: words.color });
  const own = wordsOf(product);
  const shared = words.words.filter((word) => own.has(word)).length;
  const agreement =
    (hit.category === "exact" ? 3 : hit.category === "near" ? 1.5 : 0) + (hit.color === "exact" ? 2 : hit.color === "near" ? 1 : 0) + Math.min(shared, 3);
  return { agreement, contradicts: hit.category === "none" };
}

export type RankedPhotoHit<T extends SemanticHit> = T & { agreement: number };

// Photo hits put in order by the caption without overruling the photo: by similarity, the words only deciding the order
// among hits about as close as the most similar one (catalog/semantic.ts). So a near-identical match, a screenshot of the
// shop's own post, stays first whatever the caption says ("ye red kurta?" about a maroon one is a near colour). Once a
// hit fits the words without being the wrong garment, the other wrong garments are dropped ("kurta" can't be the abaya
// that merely looks close), but never the most similar hit. When none fits, nothing is dropped: the words may be wrong,
// the photo still counts. Hits for unknown products go.
export function narrowPhotoHits<T extends SemanticHit>(
  hits: readonly T[],
  words: PhotoWords,
  products: ReadonlyMap<string, CatalogItem>,
): RankedPhotoHit<T>[] {
  const known = hits.flatMap((hit) => {
    const product = products.get(hit.id);
    return product ? [{ hit, ...captionFit(product, words) }] : [];
  });
  const top = known.reduce<(typeof known)[number] | undefined>((best, entry) => (!best || entry.hit.similarity > best.hit.similarity ? entry : best), undefined);
  const close = (entry: (typeof known)[number]) => entry.hit.similarity >= (top?.hit.similarity ?? 0) - PHOTO_CANDIDATE_BAND;
  const anyFits = known.some((entry) => entry.agreement > 0 && !entry.contradicts);
  return known
    .filter((entry) => entry === top || !(anyFits && entry.contradicts))
    .sort((a, b) => Number(close(b)) - Number(close(a)) || (close(a) ? b.agreement - a.agreement : 0) || b.hit.similarity - a.hit.similarity)
    .map((entry) => ({ ...entry.hit, agreement: entry.agreement }));
}
