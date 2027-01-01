// Sizes for uppers (shirts, t-shirts, hoodies, jackets, kurtas, tracksuits): the shop's size chart, read from the size guide the
// owner edits in /admin/storefront, what the customer said about their size, and whether an order can go to the team
// yet. Code does the lookup and the gate; the model only does the asking.
import { letterSize } from "../catalog/admin/validation";
import { asciiDigits } from "../catalog/codes";
import { extractFilters, hasUnknownSizes, type CatalogItem } from "../catalog/search";
import { traitsOf } from "../catalog/traits";
import { categoryOf, isStopWord, NO_TIME_AFTER, NO_TIME_BEFORE, tokenize } from "../catalog/vocabulary";
import { readOrders, withoutAskedItem } from "../storefront/chat";
import { chestInches, rowForChest } from "../storefront/chest";
import { readCards, type StoredMessage } from "./memory";
import { asksForNumber, picksFrom, withoutLinks } from "./places";

// Chest in inches, and the waist when the guide gives one.
export type ChartRow = { size: string; min: number; max: number; waist?: { min: number; max: number } };
export type SizeChart = { rows: ChartRow[] };

const LETTER = "(?:[2-5]xl|xxxl|xxl|xl|xxs|xs|s|m|l)";
const LETTER_SIZE = /^(?:[45]XL|X{0,3}L|X{0,2}S|M)$/;

const RANGE_END = String.raw`(?:\s*(?:-|–|—|to|se)\s*(\d{2,3}(?:\.\d+)?))?`;
const CHART_LINE = new RegExp(String.raw`^\s*(${LETTER})\s*[:\-–]\s*.*?\bchest\s*:?\s*(\d{2,3}(?:\.\d+)?)${RANGE_END}`, "i");
const CHART_WAIST = new RegExp(String.raw`\bwaist\s*:?\s*(\d{2,3}(?:\.\d+)?)${RANGE_END}`, "i");

// One line per size, "M: chest 38-40 in, waist 32-34 in". A guide without such lines has no chart, and the bot then
// works as if there were none.
export function parseSizeChart(guide: string): SizeChart | null {
  const rows: ChartRow[] = [];
  for (const line of guide.split(/\r?\n/)) {
    const match = line.match(CHART_LINE);
    if (!match) continue;
    const min = Number(match[2]);
    const max = Number(match[3] ?? match[2]);
    // Inches only: a chart in cm would put everyone in the smallest size.
    if (max < min || max > 60) continue;
    const waist = line.match(CHART_WAIST);
    rows.push({ size: letterSize(match[1]!), min, max, ...(waist ? { waist: { min: Number(waist[1]), max: Number(waist[2] ?? waist[1]) } } : {}) });
  }
  rows.sort((a, b) => a.max - b.max);
  return rows.length >= 2 ? { rows } : null;
}

export const sizeForChest = (chart: SizeChart, chest: number): string | undefined => rowForChest(chart.rows, chest)?.size;

const CHEST_WORD = String.raw`(?:\bchest\b|\bseen[ae]h?\b|\bsina\b|\bch{1,2}a+ti\b|سینہ|سینے|چھاتی|چیسٹ)`;
const UNIT = String.raw`(?:\s*(cms?\b|centimet\w*|inch(?:es)?\b|in\b|["”″]|سینٹی\s*میٹر|انچ))?`;
const CHEST_THEN_NUMBER = new RegExp(String.raw`${CHEST_WORD}[^\d\n]{0,20}(\d{2,3}(?:\.\d+)?)(?!\d)${RANGE_END}${UNIT}`, "iu");
const NUMBER_THEN_CHEST = new RegExp(String.raw`(?<![\d.])(\d{2,3}(?:\.\d+)?)()${UNIT}\s*(?:(?:ka|ki|ke|hai|size)\s+)?${CHEST_WORD}`, "iu");
// The whole message is a number ("42", "mera naap 42 hai"), right after the bot asked for the chest.
const ONLY_NUMBER = new RegExp(String.raw`^[^\p{L}\p{N}]*(?:(?:mera|meri|my)\s+)?(?:(?:naa?p|measurement)\s+(?:is\s+)?)?(\d{2,3}(?:\.\d+)?)${RANGE_END}${UNIT}(?:\s*(?:hai|he|h|hy|ہے))?[^\p{L}\p{N}]*$`, "iu");
const ONLY_LETTER = new RegExp(String.raw`^[^\p{L}\p{N}]*(${LETTER})(?:\s*(?:hai|he|h|hy|wala|size))?[^\p{L}\p{N}]*$`, "iu");

function chestIn(match: RegExpMatchArray | null): number | undefined {
  if (!match) return undefined;
  // "38-40": the larger one, so it isn't tight.
  const value = Math.max(Number(match[1]), Number(match[2] || 0));
  return chestInches(value, /^(?:c|سینٹی)/i.test(match[3] ?? "") || value > 60);
}

// The chest a customer wrote, in inches ("chest 42", "42 inch seena", "chest 102 cm").
export function readChest(text: string, afterQuestion = false): number | undefined {
  const plain = asciiDigits(text);
  return chestIn(plain.match(CHEST_THEN_NUMBER) ?? plain.match(NUMBER_THEN_CHEST) ?? (afterQuestion ? plain.match(ONLY_NUMBER) : null));
}

// The message without its chest measurement: "chest size 42" is no size 42.
export function withoutChest(text: string): string {
  return readChest(text) === undefined ? text : asciiDigits(text).replace(CHEST_THEN_NUMBER, " ").replace(NUMBER_THEN_CHEST, " ").replace(/\s+/g, " ").trim();
}

// A waist and nothing else ("32", "32 size", "34 inch waist hai meri"): an answer about the jeans or trousers just shown.
const WAIST = /^(?:2[6-9]|3\d|4[0-6])$/;
const WAIST_WORD = /^(?:waist|kamar|kamr|pants?|inch|inches|کمر|ویسٹ|انچ)$/;
export function readWaist(text: string): string | undefined {
  const tokens = tokenize(asciiDigits(text).replace(/(\d)\s*(?:["”″]|inch(?:es)?\b)/giu, "$1 "));
  const numbers = tokens.filter((token) => WAIST.test(token));
  return numbers.length === 1 && tokens.every((token) => WAIST.test(token) || WAIST_WORD.test(token) || isStopWord(token)) ? numbers[0] : undefined;
}

// A child's age, for kids' pieces: "8 saal", "8-9 years", "my son is 8", "umar 8 hai", or just "8" when asked for it. And
// those of several children: "2 aur 6 saal ke", "ek dedh do saal ka hai aur ek paanch saal ka".
const YEARS = String.raw`(?:saal|sal|years?|yrs?|سال)(?!\p{L})`;
const UP_TO = String.raw`(?:-|–|_|/|se|to|ya|or|سے|یا)`;
// Said in words, as voice notes have them: half a year more takes the next size. "Do" and "char" also mean other things, so
// they count right before the years only.
const AGE_WORDS: Record<string, number> = {
  sava: 2, sawa: 2, dedh: 2, derh: 2, dehr: 2, "ڈیڑھ": 2, "سوا": 2, dhai: 3, dhaai: 3, dhayi: 3, "ڈھائی": 3, ek: 1, aik: 1, one: 1, "ایک": 1, do: 2, two: 2, "دو": 2,
  teen: 3, three: 3, "تین": 3, char: 4, chaar: 4, four: 4, "چار": 4, panch: 5, paanch: 5, five: 5, "پانچ": 5, che: 6, chay: 6, chhe: 6, chhay: 6, six: 6, "چھ": 6, "چھے": 6, sat: 7, saat: 7, seven: 7, "سات": 7,
  ath: 8, aath: 8, aanth: 8, eight: 8, "آٹھ": 8, nau: 9, no: 9, nine: 9, "نو": 9, das: 10, dus: 10, ten: 10, "دس": 10, gyara: 11, giyara: 11, eleven: 11, "گیارہ": 11, bara: 12, baara: 12, twelve: 12, "بارہ": 12, tera: 13, thirteen: 13, "تیرہ": 13, chauda: 14, choda: 14, fourteen: 14, "چودہ": 14,
};
const AGE_WORD = Object.keys(AGE_WORDS).sort((a, b) => b.length - a.length).join("|");
const BEFORE_YEARS = String.raw`(?=\s*(?:${UP_TO}?\s*(?:(?:saa?dh[ei]|ساڑھے)\s+)?(?:\d{1,2}(?:[.,]5)?|${AGE_WORD})\s*)?${YEARS})`;
const AGE_IN_WORDS = new RegExp(String.raw`(?<![\p{L}\p{N}])(?:(saa?dh[ei]|ساڑھے)\s+)?(${AGE_WORD})(?!\p{L})${BEFORE_YEARS}`, "giu");
const AND_A_HALF = new RegExp(String.raw`(?<![\p{N}.,])(\d{1,2})[.,]5${BEFORE_YEARS}`, "giu");
// "5 saal se thora upar".
const A_BIT_MORE = new RegExp(String.raw`(?<![\p{N}.,])(\d{1,2})\s*${YEARS}\s*(?:se|say|سے)\s+(?:(?:thor[aei]|تھوڑ[اےی])\s+)?(?:zy?ada|ziy?ada|upar|ooper|oper|bar[aei]|over|زیادہ|اوپر|بڑ[اےی])(?!\p{L})`, "giu");
const agesInDigits = (text: string): string =>
  text
    .replace(AGE_IN_WORDS, (_, half: string | undefined, word: string) => String(AGE_WORDS[word.toLowerCase()]! + (half ? 1 : 0)))
    .replace(AND_A_HALF, (_, years: string) => String(Number(years) + 1))
    .replace(A_BIT_MORE, (_, years: string) => `${Number(years) + 1} years`);
const ONE_AGE = String.raw`\d{1,2}(?:\s*${UP_TO}\s*\d{1,2}(?!\d)|\s+\d{1,2}(?!\d))?`;
const AGES_IN_YEARS = new RegExp(
  String.raw`(?<![\p{L}\p{N}.,])${NO_TIME_BEFORE}(${ONE_AGE}(?:\s*(?:,|،|&|aur|and|اور)\s*${ONE_AGE})*)\s*(?:(?:saal|sal|years?|yrs?|y/?o|سال)(?!\p{L})|y(?![\p{L}\p{N}]))${NO_TIME_AFTER}`,
  "giu",
);
// The larger of "5-6", so it lasts. "1 2 years" is a range too, "32 8 saal" isn't.
function ageOf(said: string): number {
  const [from = 0, to] = (said.match(/\d+/g) ?? []).map(Number);
  return to === undefined ? from : /[^\d\s]/.test(said) || (to > from && to - from <= 2) ? Math.max(from, to) : to;
}
const AGE_NAMED = /(?:\b(?:age|umar|umr)\b|عمر)[^\d\n]{0,15}(\d{1,2})(?!\d)()/iu;
const CHILD_IS = /(?:\b(?:sons?|daughters?|bet[aeiy]\w*|ba?ch[aei]\w*|kids?|child|boy|girl|baby)\b|بیٹ[اےی]|بچ[ہےی])(?:\s+(?:is|turning|abhi|ab|hai|he|k[aiey]|ہے|کی|کا))*\s+(\d{1,2})(?![\d,]|\s*(?:piece|pcs|inch|din|days?))()/iu;
const KIDS_SIZE = /(?:\bsize|سائز)\s*(\d{1,2})(?!\d)()/iu;
const PLAIN_AGE = /^\D{0,12}(\d{1,2})(?!\d)()\D{0,12}$/;
// "8", "size 8", "8 ka": right after kids' pieces, whatever we asked.
const ONLY_A_NUMBER = /^[^\p{L}\p{N}]*(?:size\s*)?\p{N}{1,2}(?:\s*(?:size|number|no|k[aie]|wal[aiey]|hai|he))?[^\p{L}\p{N}]*$/iu;
const isChildsAge = (age: number): boolean => age >= 1 && age <= 17;
// `plainFrom`: after our question, a number from there on is an age by itself.
export function readAges(text: string, plainFrom?: number): number[] {
  const plain = agesInDigits(asciiDigits(text));
  const inYears = [...plain.matchAll(AGES_IN_YEARS)].flatMap(([, ages]) => ages!.split(/\s*(?:,|،|&|aur|and|اور)\s*/iu).map(ageOf));
  if (inYears.length) return [...new Set(inYears.filter(isChildsAge))];
  const alone = plainFrom === undefined ? null : plain.match(PLAIN_AGE);
  const match = plain.match(AGE_NAMED) ?? plain.match(CHILD_IS) ?? (tokenize(text).some(isKidsWord) ? plain.match(KIDS_SIZE) : null) ?? (alone && Number(alone[1]) >= plainFrom! ? alone : null);
  return match && isChildsAge(Number(match[1])) ? [Number(match[1])] : [];
}
// The one child they speak of.
export function readAge(text: string, plainFrom?: number): number | undefined {
  const [age, ...others] = readAges(text, plainFrom);
  return others.length ? undefined : age;
}

function readLetter(text: string): string | undefined {
  const only = text.match(ONLY_LETTER)?.[1] ?? text.match(/\b([2-5]xl)\b/i)?.[1] ?? extractFilters(withoutChest(text)).size;
  const size = only ? letterSize(only) : undefined;
  return size && LETTER_SIZE.test(size) ? size : undefined;
}

// What they said about their size: the website's button wrote an order's text, so only the size picked and the chest
// entered there count, not the item's name or the inches the page adds.
function aboutSize(text: string): string {
  const { orders, rest } = readOrders(text);
  if (!orders.length) return withoutAskedItem(text);
  return [rest, ...orders.flatMap(({ size, chest }) => [size && `size ${size}`, chest && `chest ${chest} in`])].filter(Boolean).join("\n");
}

export type CustomerFit = {
  // The size to use: the newest one they named, or the chart's for their chest when they gave that later, unless we had
  // asked for it on top of the size.
  size?: string;
  chest?: number;
  // This message told us, or changed it.
  chestSaid: boolean;
  // The chart's size for their chest.
  chartSize?: string;
  // The age of the child they buy for, when they said it, and whether this message did. `ages`: of every child they
  // spoke of; `age` is open while that's several at once.
  age?: number;
  ages: number[];
  ageSaid: boolean;
  // Everything they wrote lately, newest first: kids' and numbered sizes are looked up in it per product.
  said: string[];
  // The bot's last reply asked for their size.
  justAsked: boolean;
  // Asked when they wanted to order, or they don't know even their chest: the team settles the size, the bot stops asking.
  settled: boolean;
};

const ASKS_CHEST = new RegExp(CHEST_WORD, "iu");
// Our words for the chest on top of the size (size-chart.ts).
export const ASKS_CHEST_TOO = /\bexact chest\b|اپنا سینہ بھی/;
const ASKS_AGE = /\b(?:age|umar|umr)\b|\bhow\s+old\b|عمر/iu;
export const UNSURE = /\b(?:pata|maloom|malum|idea)\s+(?:nahi|nhi|nahin)\b|\b(?:nahi|nhi|nahin)\s+(?:pata|maloom|malum)\b|\b(?:don'?t|dont|do not)\s+know\b|\bnot\s+sure\b|\bno\s+idea\b|پتہ\s*نہیں|پتا\s*نہیں|معلوم\s*نہیں/iu;

// Does this reply ask for the size? A link that opens a page with one picked ("…?size=L") asks nothing.
export const asksSize = (messages: readonly string[]) =>
  messages.map(withoutLinks).some((message) => (/\bsize\b|\bage\b|\bumar\b|سائز|عمر/iu.test(message) || ASKS_CHEST.test(message)) && /[?؟]|\bbata(?:\s*(?:dein|den|do|dijiye)|ein|en|iye)\b|\b(?:tell|let)\s+(?:me|us)\b|بتا/iu.test(message));

// `forKids`: whether what we sent names a piece for children.
type FitOptions = { currentId?: string; summary?: string | null; wantsToOrder?: (text: string) => boolean; forKids?: (sent: string) => boolean };

export function customerFit(text: string, rows: readonly StoredMessage[], chart: SizeChart, options: FitOptions = {}): CustomerFit {
  const said: { text: string; wrote: string; afterQuestion: boolean; besides: boolean; ageFrom?: number; pieces: number }[] = [];
  let afterQuestion = false;
  let besides = false;
  let ageFrom: number | undefined;
  // How many pieces the last reply listed by number: "2" is then one of them.
  let pieces = 0;
  let justAsked = false;
  let askedAtOrder = false;
  // What we sent since they last wrote.
  let sent: string[] = [];
  const agesFrom = (wrote: string) => ageFrom ?? (ONLY_A_NUMBER.test(wrote) && options.forKids?.(sent.join("\n\n")) ? pieces + 1 : undefined);
  for (const row of rows) {
    if (row.id === options.currentId) continue;
    if (row.direction === "inbound") {
      said.push({ text: aboutSize(row.text ?? ""), wrote: row.text ?? "", afterQuestion, besides, ageFrom: agesFrom(row.text ?? ""), pieces });
      afterQuestion = justAsked = false;
      ageFrom = undefined;
      pieces = 0;
      sent = [];
      continue;
    }
    if (row.source === "agent") {
      sent.push(row.text ?? "");
      besides ||= ASKS_CHEST_TOO.test(row.text ?? "");
    }
    if (row.source === "agent" && row.contentType === "text") {
      // Not the cards: each one without recorded sizes says "apna size batayein" by itself.
      const { words, cards, below, numbered } = readCards(row.text ?? "");
      if (numbered) pieces = cards.length;
      const forNumber = asksForNumber(words);
      if (forNumber) pieces = 0;
      if (!asksSize([words, below])) continue;
      justAsked = true;
      afterQuestion ||= ASKS_CHEST.test(words) || ASKS_CHEST_TOO.test(below);
      if (ASKS_AGE.test(withoutLinks(`${words}\n${below}`))) ageFrom = forNumber ? 1 : (ageFrom ?? pieces + 1);
      askedAtOrder ||= Boolean(said.length && options.wantsToOrder?.(said.at(-1)!.wrote));
    }
  }
  said.push({ text: aboutSize(text), wrote: text, afterQuestion, besides, ageFrom: agesFrom(text), pieces });
  said.reverse();

  let size: string | undefined;
  let chest: number | undefined;
  let chartSize: string | undefined;
  for (const entry of said) {
    const letter = readLetter(entry.text);
    if (letter && !size) size = letter;
    const measured = chest === undefined ? readChest(entry.text, entry.afterQuestion) : undefined;
    if (measured !== undefined) {
      chest = measured;
      chartSize = sizeForChest(chart, measured);
      if (!entry.besides) size ??= chartSize;
    }
  }
  size ??= chartSize;
  const [told, ...toldBefore] = said.map((entry) => readChest(entry.text, entry.afterQuestion));
  const chestSaid = told !== undefined && !toldBefore.includes(told);
  // Older than the messages loaded: only what the summary says outright.
  if (!size && chest === undefined && options.summary) {
    const noted = options.summary.match(new RegExp(String.raw`\bsize\s+(${LETTER})\b`, "i"))?.[1];
    chest = readChest(options.summary);
    chartSize = chest === undefined ? undefined : sizeForChest(chart, chest);
    size = noted ? letterSize(noted) : chartSize;
  }
  const settled = askedAtOrder || said.some((entry) => entry.afterQuestion && UNSURE.test(entry.text));
  const agesSaid = said.map((entry) => readAges(entry.text, entry.ageFrom));
  const [age, ...otherAges] = agesSaid.find((years) => years.length > 0) ?? [];
  // "1-2 years" after "ek 2 saal ka hai aur ek 6 ka": one of those two.
  const several = agesSaid.findIndex((years) => years.length > 1);
  const ages = several < 0 ? (age === undefined ? [] : [age]) : [...new Set(agesSaid.slice(0, several + 1).flat())].sort((a, b) => a - b);
  const picks = (entry: (typeof said)[number]) => picksFrom(entry.wrote, entry.pieces);
  return { size, chest, chestSaid, chartSize, age: otherAges.length ? undefined : age, ages, ageSaid: agesSaid[0]!.length > 0, said: said.filter((entry) => !picks(entry)).map((entry) => entry.text), justAsked, settled };
}

const UPPER_CONCEPTS = new Set(["shirt", "tshirt", "polo", "kurta", "jacket", "hoodie", "zipper", "sweatshirt", "sweater", "waistcoat", "tracksuit"]);
const UPPER_WORDS = /^(?:upper|blazer|jumper|top)s?$/;
const isUpperWord = (token: string) => UPPER_CONCEPTS.has(categoryOf(token) ?? "") || UPPER_WORDS.test(token);

export const isKidsWord = (token: string) => categoryOf(token) === "kids" || /^(?:girls?|boys?|infants?|juniors?|toddlers?)$/.test(token);

// Does the customer's message ask about an upper of an adult? (Kids' sizes go by age, not by the chart.)
export function asksForUpper(text: string): boolean {
  const tokens = tokenize(text);
  return tokens.some(isUpperWord) && !tokens.some((token) => isKidsWord(token) || /^(?:bach+[aeioy]\w*|saal|sal|years?|yrs?)$/.test(token));
}

export function isUpper(product: Pick<CatalogItem, "category" | "name">): boolean {
  const ofKind = (words: string[]) => {
    if (words.some((token) => ["suit", "shalwar", "frock", "lehenga", "abaya"].includes(categoryOf(token) ?? ""))) return false;
    return words.some(isUpperWord) ? true : undefined;
  };
  return ofKind(tokenize(product.category)) ?? ofKind(tokenize(product.name)) ?? false;
}

const sizesOf = (product: CatalogItem) => product.variants.map((variant) => letterSize(variant.normalizedSize));
const isKids = (product: CatalogItem) => [...tokenize(product.category), ...tokenize(product.name)].some(isKidsWord);
// Comes in the chart's sizes; kids' uppers (8Y, 10-12Y) don't. One whose sizes aren't recorded does unless it's for kids.
export const usesChart = (product: CatalogItem) => isUpper(product) && (sizesOf(product).some((size) => LETTER_SIZE.test(size)) || (hasUnknownSizes(product) && !isKids(product)));

// "10 saal", "11" for 10-12Y: a number they wrote that is one of the product's sizes. Any age will do when the sizes
// aren't recorded: the team looks for it.
function namesNumberedSize(said: readonly string[], product: CatalogItem): boolean {
  // The label, not the normalized size: that joins "10-12Y" into "1012Y".
  const ranges = product.variants.flatMap(({ size }) => {
    const numbers = (size.match(/\d+/g) ?? []).map(Number);
    return numbers.length ? [[Math.min(...numbers), Math.max(...numbers)] as const] : [];
  });
  if (hasUnknownSizes(product)) ranges.push([1, 18]);
  return said.some((text) => (asciiDigits(text).match(/(?<![\d.,])\d{1,2}(?![\d.,]*\d)/g) ?? []).map(Number).some((number) => ranges.some(([from, to]) => number >= from && number <= to)));
}

// The gate: must this upper's size be asked before the order goes to the team? Not for a one-size piece (unless that
// "size" is only a missing record: the team then needs to know which to look for), and not forever (`settled`): the
// team can still settle the size.
export function needsSize(product: CatalogItem, fit: CustomerFit): boolean {
  const unknown = hasUnknownSizes(product);
  if (!isUpper(product) || (product.variants.length < 2 && !unknown)) return false;
  if (fit.settled || (fit.ages.length > 0 && traitsOf(product).age === "kids")) return false;
  if (usesChart(product)) return !fit.size && fit.chest === undefined;
  if (unknown && fit.size) return false;
  return (unknown || sizesOf(product).some((size) => /\d/.test(size))) && !namesNumberedSize(fit.said, product);
}

export function chartLines(chart: SizeChart): string {
  return chart.rows.map((row) => `${row.size}: chest ${row.min === row.max ? row.min : `${row.min}-${row.max}`} in`).join("; ");
}

// What the model is told about this customer's size, every turn.
export function fitLine(fit: CustomerFit): string {
  const line = sizeLine(fit);
  if (!fit.ages.length) return line;
  const children = fit.ages.length > 1 ? `children of ${fit.ages.join(" and ")}: each needs their own piece in their own size. Kids'` : `a child of ${fit.ages[0]}: kids'`;
  return `${line} They also asked for ${children} sizes go by age, so don't ask the age again.`;
}

function sizeLine(fit: CustomerFit): string {
  if (fit.chest !== undefined && !fit.chartSize) return `chest ${fit.chest} in, which is outside the size chart: say the team will confirm the fit.`;
  if (fit.size && fit.chartSize && fit.size !== fit.chartSize) {
    return `they named size ${fit.size}, but for their chest (${fit.chest} in) the chart says ${fit.chartSize}: point that out once, and let them choose.`;
  }
  if (fit.size) return `${fit.size}${fit.chartSize ? ` (chest ${fit.chest} in, from the size chart)` : " (they named it)"}. Don't ask for it again.`;
  return fit.settled ? "they were asked and didn't say; don't ask again, the team will settle it with them." : "not known yet.";
}
