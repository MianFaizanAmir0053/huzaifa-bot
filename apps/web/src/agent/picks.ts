import { asciiDigits } from "../catalog/codes";
import { isInStock, type CatalogItem } from "../catalog/search";
import { productLabel } from "../catalog/styles";
import { nameWords } from "../catalog/words";
import { lastReplyMessages, readCards, recentCardProductIds, type StoredMessage } from "./memory";
import { asksForNumber, asksWhich, inPlace, pricedAt } from "./places";

// Which piece a customer settled on: picked from our cards some messages ago, or one of several that share a name.

// Did our reply ask which piece they want, in its words or below its cards?
export const asksWhichOf = (reply: readonly StoredMessage[]): boolean =>
  reply.some((sent) => {
    const { words, below } = readCards(sent.text ?? "");
    return asksWhich(`${words}\n${below}`);
  });

// "2" after a list, then "M, chest 42": still the one they picked. New cards start over.
export function pickedEarlier(
  rows: readonly StoredMessage[],
  currentId: string | undefined,
  cardNames: ReadonlyMap<string, string>,
  products: ReadonlyMap<string, CatalogItem>,
): CatalogItem | undefined {
  const isTheirs = (row: StoredMessage) => row.direction === "inbound" && row.id !== currentId;
  // Their messages since the last cards, newest first, and what we had asked: a number ("how many?"), or which one.
  const since: { words: string; number: boolean; which: boolean }[] = [];
  for (let at = rows.length - 1; at >= 0; at -= 1) {
    if (!isTheirs(rows[at]!)) continue;
    const before = rows.slice(0, at);
    const reply = lastReplyMessages(before);
    const lists = reply.map((sent) => readCards(sent.text ?? ""));
    const asked = { number: lists.some((list) => asksForNumber(list.words)), which: asksWhichOf(reply) };
    since.push({ words: rows[at]!.text ?? "", ...asked });
    const shown = [...recentCardProductIds(before, cardNames, 1)].reverse().flatMap((id) => products.get(id) ?? []);
    if (!shown.length) continue;
    // Sent one after another, before we answered.
    for (const row of before.slice(before.lastIndexOf(reply[0]!) + 1).filter(isTheirs).reverse()) since.push({ words: row.text ?? "", ...asked });
    const numbered = lists.some((list) => list.numbered);
    for (const { words, number, which } of since) {
      const [byPlace, priced] = [inPlace(words, shown, numbered && !number), pricedAt(words, shown)];
      const picked = byPlace.length ? byPlace : priced.length || !which ? priced : byPrice(words, shown);
      if (picked.length) return picked.length === 1 ? picked[0] : undefined;
    }
    return undefined;
  }
  return undefined;
}

// "Zara Hoodie" is one piece at Rs 5,500 and another at Rs 1,850: every piece in stock by its name, itself first.
const names = new WeakMap<CatalogItem, string>();
const nameOf = (product: CatalogItem): string => {
  const name = names.get(product) ?? nameWords(productLabel(product)).sort().join(" ");
  names.set(product, name);
  return name;
};
export function namesakesOf(product: CatalogItem, catalog: readonly CatalogItem[]): CatalogItem[] {
  const name = nameOf(product);
  return [product, ...catalog.filter((other) => other.id !== product.id && isInStock(other) && nameOf(other) === name)];
}

export const pricesDiffer = (pieces: readonly CatalogItem[]) => new Set(pieces.map((piece) => piece.pricePkr)).size > 1;

const CHEAPER = /\b(?:sast[aiey]+|cheap(?:er|est)?|kam\s+(?:wal[aiey]|price|qee?mat|rate))\b|سست/iu;
const DEARER = /\b(?:me?he?ng[aiey]+|mahang[aiey]+|expensive|costl(?:y|ier))\b|مہنگ/iu;
const SHOW_ME = /\b(?:dikh\w*|show)\b|دکھا/iu;

// Of pieces that only the price tells apart, the one it names: "1850", "Rs 1,850 mein", "sasti wali". "Sasti dikhao"
// looks for others.
export function byPrice(words: string, namesakes: readonly CatalogItem[]): CatalogItem[] {
  const amounts = new Set([...asciiDigits(words).replace(/(?<=\d),(?=\d{3})/g, "").matchAll(/(?<!\d)\d{3,6}(?!\d)/g)].map(([amount]) => Number(amount)));
  const named = namesakes.filter((piece) => amounts.has(piece.pricePkr));
  if (named.length || SHOW_ME.test(words)) return named;
  const prices = namesakes.map((piece) => piece.pricePkr);
  const meant = CHEAPER.test(words) ? Math.min(...prices) : DEARER.test(words) ? Math.max(...prices) : undefined;
  return namesakes.filter((piece) => piece.pricePkr === meant);
}
