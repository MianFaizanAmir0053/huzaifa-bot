import { asciiDigits } from "../catalog/codes";
import type { CatalogItem } from "../catalog/search";

// Which of the pieces just shown a message means, by its place ("doosri wali", "2" after a numbered list) or its price.

// "Doosri wali", "first one", "last wali". "Pehli baar order" is no place.
const NOT_A_TIME = String.raw`(?!\s+(?:baa?r|time|dafa|order)\b)`;
const PLACES = [
  { at: 0, said: String.raw`(?:pehl[aiy]|first|1st)${NOT_A_TIME}|1\s+(?:number\s+)?wal[aiey]`, urdu: "پہل[ایے]\\s*وال" },
  { at: 1, said: String.raw`(?:d(?:oo|u|o)sr[aiey]|second|2nd)${NOT_A_TIME}|2\s+(?:number\s+)?wal[aiey]`, urdu: "دوسر[ایے]" },
  { at: 2, said: String.raw`(?:tees?r[aiey]|third|3rd)${NOT_A_TIME}|3\s+(?:number\s+)?wal[aiey]`, urdu: "تیسر[ایے]" },
  { at: -1, said: String.raw`(?:aa?khri|last)\s+(?:wal[aiey]|one)`, urdu: "آخری\\s*وال" },
].map(({ at, said, urdu }) => ({ at, pattern: new RegExp(`\\b(?:${said})\\b|${urdu}`, "iu") }));

// "Number 2", "#2", "option 2 ki price", "2 mein L hai?", "2 ka colour": a number that stands for a piece.
const NUMBER = String.raw`(?:no|num|number|nambar|nmbr|option|item)`;
const JOINED = String.raw`\s*(?:aur|or|and|&|,|اور)\s*`;
// "1 aur 3 ki price", but not "2, 3 din mein".
const TWO_NUMBERS = new RegExp(String.raw`(?<![\p{L}\p{N}.,/-])([1-9])${JOINED}([1-9])(?![\p{L}\p{N}]|\s*(?:din|days?|hours?|ghant\w*|weeks?|haft\w*|pcs|pieces?)\b)`, "giu");
const NAMES_A_NUMBER = new RegExp(
  String.raw`(?:#|\b${NUMBER}\b\.?|نمبر)\s*([1-9])(?![\p{L}\p{N}])|(?<![\p{L}\p{N}.,/-])([1-9])\s*(?:(?:${NUMBER}|mein|main|me|ki|ka|ke|ko)\b|نمبر|میں|کی|کا|کے|کو)(?!\s+(?:sets?|packs?|combos?|pieces?|pcs|din|days?)\b)`,
  "giu",
);
// Nothing but numbers, what joins them and a size: "2", "1 aur 3", "2 L", "3 size 32".
const ONLY_NUMBERS = new RegExp(String.raw`^(?:[\s#.,&+()/?؟!-]|(?<![\p{L}\p{N}])(?:[1-9]|\d{2}|${NUMBER}|aur|and|or|ya|size|wal[aiey]|x{0,3}[sl]|m|[2-5]xl|ji|please|plz|pls|اور|یا|نمبر|سائز|والا|والی)(?![\p{L}\p{N}]))+$`, "iu");
const LONE_DIGIT = /(?<![\p{L}\p{N}-])([1-9])(?![\p{L}\p{N}-])/gu;

// "Size 2" is a size.
const readable = (words: string) => asciiDigits(words).replace(/(?:\bsize|سائز)\s*\d{1,2}(?!\d)/giu, " size ");

function numbersIn(words: string): number[] {
  const text = readable(words);
  const named = [...text.matchAll(TWO_NUMBERS), ...text.matchAll(NAMES_A_NUMBER)].flatMap((match) => [match[1], match[2]]).filter(Boolean);
  const alone = onlyNumbers(words) ? [...text.matchAll(LONE_DIGIT)].map((match) => match[1]) : [];
  return [...named, ...alone].map(Number);
}

// Nothing but its number: "2", "no 2 L".
export function onlyNumbers(words: string): boolean {
  const text = readable(words);
  return ONLY_NUMBERS.test(text) && /\d/.test(text);
}

// Does a message pick from a numbered list of that many pieces, and say nothing else?
export const picksFrom = (words: string, pieces: number): boolean => onlyNumbers(words) && numbersIn(words).some((number) => number <= pieces);

// The rest of such a message: "2 mein L hai?" asks about L.
export function withoutNumbers(words: string): string {
  return asciiDigits(words).replace(TWO_NUMBERS, " ").replace(NAMES_A_NUMBER, " ").replace(/\s+/g, " ").trim();
}

// `numbered`: the pieces were sent as a numbered list, so a plain number is a place too.
export function inPlace<Piece>(words: string, shown: readonly Piece[], numbered = false): Piece[] {
  const placed = PLACES.flatMap(({ at, pattern }) => (pattern.test(words) ? (shown.at(at) ?? []) : []));
  return [...new Set([...placed, ...(numbered ? numbersIn(words).flatMap((number) => shown[number - 1] ?? []) : [])])];
}

// "Dono final kar dein": every piece they were shown.
export const ALL_OF_THEM = /\b(?:dono+n?|teeno+n?|charo+n?|sab|sabhi|sa+r[aeiy]y?|both|all)\b|دونوں|تینوں|سب|سارے/iu;

// The rest of a message that names a piece by its place: "doosri wali L mein" asks about L.
export function withoutPlace(words: string): string {
  const rest = onlyNumbers(words) ? readable(words).replace(LONE_DIGIT, " ") : withoutNumbers(words);
  return PLACES.reduce((left, { pattern }) => left.replace(pattern, " "), rest).replace(/\s+/g, " ").trim();
}

// A question of ours that a plain number answers: a child's age, how many. When it also asks which piece ("Kaunsa pasand
// aya? Bachay ki age bhi bata dein"), a number that stands in the list still names a piece. A link ("/?age=kids") asks nothing.
const NUMBER_QUESTION = /\b(?:age|umar|umr|saal|years?|kitn[aei]y?|how\s+many)\b|عمر|سال|کتن/iu;
const WHICH_PIECE = /\bkau?n\s?s[aiey]+\s+(?:pasand|wal[aiey]|chahiye)\b|\bwhich\s+(?:one|of)\b|کون\s*س[اےی]\s*(?:پسند|وال|چاہی)/iu;
// Which piece, not which size: "Kaunsa wala final karna hai?", "Which one would you like?".
export const WHICH = /\b(?:kau?n\w*|kon\w*|which|kis)\b|کون|کس/iu;
export const asksWhich = (words: string): boolean => WHICH.test(words.replace(/(?:\b(?:kau?n\s?s[aiey]+|kon\s?s[aiey]+|which)|کون\s*س[اےی])\s+(?:size|سائز)/giu, " "));
export const withoutLinks = (words: string): string => words.replace(/\bhttps?:\/\/\S+|\bwww\.\S+/gi, " ");
export const asksForNumber = (words: string): boolean => NUMBER_QUESTION.test(withoutLinks(words)) && !WHICH_PIECE.test(words);

// "3000 wali", "1,850 wli": by its price. Nothing but a price ("Rs 1850") answers "which one?".
const PRICE = String.raw`(\d[\d,]{2,})\s*(?:/-|rs\.?|rupees?|rupay|pkr)?`;
const PRICE_NAMED = new RegExp(String.raw`(?<![\d,])${PRICE}\s*(?:\s[wv]a?l[aiey]\b|وال[ایے])`, "giu");
const ONLY_A_PRICE = new RegExp(String.raw`^\s*(?:rs\.?|pkr)?\s*${PRICE}\s*(?:ji|jee|please|plz|pls)?[\s.!?؟]*$`, "iu");
export function pricedAt(words: string, shown: readonly CatalogItem[]): CatalogItem[] {
  const said = asciiDigits(words);
  const amounts = new Set([...said.matchAll(PRICE_NAMED), said.match(ONLY_A_PRICE)].flatMap((match) => (match ? [Number(match[1]!.replace(/,/g, ""))] : [])));
  return shown.filter((product) => amounts.has(product.pricePkr));
}
