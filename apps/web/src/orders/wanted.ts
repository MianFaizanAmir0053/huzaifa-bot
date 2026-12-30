import { sizeKey } from "../catalog/admin/validation";
import { asciiDigits } from "../catalog/codes";
import { withoutNameLetters, type CatalogItem } from "../catalog/search";
import { latinSizes, tokenize } from "../catalog/vocabulary";
import { countAfter, quantityIn, wholeWords } from "./words";

// The pieces of an order in words, each with the sizes and the number that stand beside it.

export type Wanted<T> = { piece: T; sizes: string[]; quantity?: number };

const LETTER = String.raw`(?:extra\s+large|xx?s|x{1,3}l|[2-5]xl|small|medium|large|s|m|l)`;
const YEARS = String.raw`(?:\d{1,2}\s*[-/]\s*\d{1,2}(?:\s*(?:years?|yrs?|y))?|\d{1,2}\s*(?:years?|yrs?|y))`;
// "2 pieces", "10 pcs" and "42 in" are no sizes.
const WAIST = String.raw`\d{2}(?!\s*(?:pcs?|pieces?|in|inch(?:es)?)(?![\p{L}\p{N}]))`;
const AND = String.raw`\s*(?:,|\+|&|and|aur)\s*(?:sizes?\s+)?`;
const NAMED_SIZES = wholeWords(String.raw`sizes?\s*:?\s*((?:${LETTER}|${YEARS}|${WAIST}|\d)(?:${AND}(?:${LETTER}|${YEARS}|${WAIST})(?![\p{L}\p{N}]))*)`, "giu");
const ONE_SIZE = wholeWords(`${LETTER}|${YEARS}|${WAIST}|\\d`, "giu");
// "Size M or L": they haven't made up their mind.
const UNDECIDED = wholeWords(String.raw`(?:${LETTER}|${WAIST})\s+(?:or|ya)\s+(?:size\s+)?(?:${LETTER}|${WAIST})`);

const once = (sizes: readonly string[]): string[] => [...new Map(sizes.map((size) => [sizeKey(size), size.replace(/\s+/g, " ").trim()])).values()];

// "Size L", "sizes L and M", "size 32 and size 34".
export const sizesIn = (text: string): string[] => once([...asciiDigits(text).matchAll(NAMED_SIZES)].flatMap(([, named]) => named!.match(ONE_SIZE) ?? []));

type Piece = Pick<CatalogItem, "name"> & Partial<Pick<CatalogItem, "variants">>;
const yearsIn = (size: string): number[] => (/^\d{1,2}(?:\/\d{1,2})?Y$/.test(sizeKey(size)) ? sizeKey(size).match(/\d+/g)!.map(Number) : []);

// Is this number a size it comes in? "8" is one of shoes, and 7-8 years on a child's shirt.
export const isSizeOf = ({ variants = [] }: Piece, number: number): boolean =>
  variants.some(({ size }) => {
    const [from, to = from] = yearsIn(size);
    return from === undefined ? sizeKey(size) === String(number) : number >= from && number <= to!;
  });

// "3 piece suit" is a name, not a number of pieces. `alone`: a number by itself may count them ("2 order kar dein"), but
// may as well be the age of the child it is for.
export function quantityOf(text: string, piece: Piece, alone = true): number | undefined {
  const said = quantityIn(text, false);
  if (said !== undefined) return tokenize(piece.name).includes(`${said}piece`) ? undefined : said;
  const number = alone && !piece.variants?.some(({ size }) => yearsIn(size).length) ? quantityIn(text) : undefined;
  // "Jordan 4 order kar dein" is one of them.
  return number === undefined || isSizeOf(piece, number) || tokenize(piece.name).includes(String(number)) ? undefined : number;
}

// What the model hands an order over with: "Wants to order: BDG Hoodie, size L; Zara Hoodie, size M, 2 pieces". `named`:
// the pieces a part of it names, in its order. Null when it can't be told what belongs to which.
export function wantedIn<T extends Pick<CatalogItem, "name">>(reason: string, named: (part: string) => readonly T[]): Wanted<T>[] | null {
  if (UNDECIDED.test(reason)) return null;
  const found: { piece: T; text: string }[] = [];
  const place = (part: string, pieces: readonly T[]) => {
    const [piece] = pieces;
    if (piece) found.push({ piece, text: part });
    // "…; size L", "…, 2 pieces": about the piece before it.
    else if (found.length) found.at(-1)!.text += `, ${part}`;
  };
  for (const part of reason.split(/\s*[;\n]\s*/).filter(Boolean)) {
    const pieces = named(part);
    if (pieces.length < 2) {
      place(part, pieces);
      continue;
    }
    // "BDG Hoodie, size L and Zara Hoodie, size M".
    const before = found.length;
    for (const smaller of part.split(/\s*(?:,|\+|&|(?<![\p{L}\p{N}])(?:and|aur|plus)(?![\p{L}\p{N}]))\s*/iu).filter(Boolean)) place(smaller, named(smaller));
    const apart = found.slice(before).map(({ piece }) => piece);
    if (apart.length !== pieces.length || !pieces.every((piece) => apart.includes(piece))) return null;
  }
  return found.map(({ piece, text }) => ({ piece, sizes: sizesIn(text), quantity: quantityOf(text, piece) }));
}

const LETTERS_SAID = [wholeWords("extra large|xx?s|x{1,3}l|[2-5]xl|small|medium|large", "giu"), /(?<![\p{L}\p{N}'’])[SML](?![\p{L}\p{N}'’])/gu, wholeWords(String.raw`(?<=sizes?\s*)[sml]`, "giu")];
const WAISTS_SAID = wholeWords(String.raw`(?:2[4-9]|3\d|4[0-6])(?!\s*(?:pcs?|pieces?)(?![\p{L}\p{N}]))`, "gu");

// The sizes a customer's words name: with two of them, only they or the model can tell which one is for what.
export function sizesSaid(text: string, byWaist = false): string[] {
  const said = withoutNameLetters(latinSizes(asciiDigits(text)));
  return once([...LETTERS_SAID, ...(byWaist ? [WAISTS_SAID] : [])].flatMap((pattern) => said.match(pattern) ?? []));
}

const HOW_MANY = String.raw`(\d{1,2}|ek|aik|one|do|two|teen|three|chaa?r|four|pa{1,2}nch|five|ایک|دو|تین|چار|پانچ)`;
const COUNT_THEN_SIZE = wholeWords(String.raw`${HOW_MANY}\s*(?:(?:pcs?|pieces?)\s+)?(?:sizes?\s+)?(${LETTER})`, "giu");
const SIZE_THEN_COUNT = wholeWords(String.raw`(${LETTER})\s*(?:sizes?\s+)?(?:(?:mein|main|me|ki|ka|ke)\s+)?[x×:=-]?\s*${HOW_MANY}`, "giu");

// "2 L aur 1 M", "L 2, XL 1": how many of each size, when every size they name has a number of its own.
export function countsBySize(text: string): { size: string; quantity: number }[] | null {
  const said = latinSizes(asciiDigits(text)).toLowerCase();
  const named = sizesSaid(text).map(sizeKey);
  for (const [pattern, size, count] of [[COUNT_THEN_SIZE, 2, 1], [SIZE_THEN_COUNT, 1, 2]] as const) {
    const pairs = [...said.matchAll(pattern)].map((match) => ({ size: match[size]!.toUpperCase(), quantity: count === 1 ? countAfter(said.slice(0, match.index), match[1]!) : countAfter("", match[2]!) }));
    const sizes = new Set(pairs.map((pair) => sizeKey(pair.size)));
    if (pairs.length > 1 && sizes.size === pairs.length && pairs.every(({ quantity }) => quantity > 0) && named.every((one) => sizes.has(one))) return pairs;
  }
  return null;
}

// Did they ever write this size? "large" and "ایل" are L, and "8 saal" is 7-8 years.
export function wroteSize(size: string, messages: readonly string[]): boolean {
  const wanted = sizeKey(size);
  const [from, to] = yearsIn(size);
  return messages.some((message) => {
    // "It's" names no size S.
    const words = latinSizes(asciiDigits(message)).replace(/['’]\p{L}+/gu, "").match(/[\p{L}\p{N}]+/gu) ?? [];
    return words.some((word, at) => sizeKey(word) === wanted || sizeKey(`${word} ${words[at + 1] ?? ""}`) === wanted || (from !== undefined && Number(word) >= from && Number(word) <= (to ?? from)));
  });
}
