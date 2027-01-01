import { compareSizes, isUnknownSize, letterSize, normalizeSize, sizeKey } from "../catalog/admin/validation";
import { hasUnknownSizes, type CatalogItem } from "../catalog/search";
import { traitsOf } from "../catalog/traits";
import { isUpper, parseSizeChart } from "../agent/fit";
import type { StoreSize } from "./types";

// The sizes a customer picks from on a product's page before the order button opens WhatsApp. A piece whose sizes the
// shop hasn't recorded offers the sizes such a piece usually comes in, and the team checks the one picked.

// One measurement of a size: { name: "Chest", inches: "41-43" }.
export type Measure = { name: string; inches: string };

export type SizeChoice = {
  // As the page and the order message write it: "L", "32", "5-6 years".
  label: string;
  // As a link writes it: ?size=L, ?size=5-6-years.
  value: string;
  // "check": not recorded, so nobody has said yet that it's in stock.
  state: "in" | "low" | "gone" | "check";
  // What it measures by the shop's size guide, chest, waist and sleeve; jeans in inches are their own waist. Empty when
  // nobody wrote it down.
  measures: Measure[];
};

export type SizePicker = {
  kind: "letter" | "waist" | "age";
  // The measurement that decides the size, when it's known.
  measure: "chest" | "waist" | null;
  // The columns of the size guide's chart for these sizes, which the customer then picks from. Empty without one.
  columns: string[];
  choices: SizeChoice[];
};

// Sizes with this many pieces or fewer are shown as nearly gone.
const LOW_STOCK = 2;

const LETTERS = ["S", "M", "L", "XL", "XXL", "XXXL"];
const WAISTS = ["28", "30", "32", "34", "36", "38", "40", "42"];
const AGES = ["1-2", "3-4", "5-6", "7-8", "9-10", "11-12", "13-14", "15-16"].map((age) => `${age} years`);
// Infants' and toddlers' pieces are for children under five.
const FOR_LITTLE_ONES = /\b(?:infants?|newborns?|bab(?:y|ies)|todd?lers?|toldders?)\b/i;
const LITTLE_AGES = AGES.slice(0, 2);

const ONE_SIZE = /\b(?:socks?|caps?|hats?|beanies?|scar(?:f|ves)|mufflers?|shawls?|dupattas?|bags?|wallets?|perfumes?)\b/i;
const BY_WAIST = /\b(?:jeans?|pants?|chinos?|cargos?|belts?)\b/i;
const IN_INCHES = /^(?:2[2-9]|[345]\d)$/;
const IN_LETTERS = /^(?:\dXL|X*[SL]|M)$/;
export const isLetterSize = (label: string): boolean => IN_LETTERS.test(letterSize(label));
// Joggers and the like come in letters; the guide's waist tells which.
const LETTER_BOTTOMS = /\b(?:trousers?|shorts?|boxers?|joggers?|pajamas?|pyjamas?)\b/i;
export const isBottom = (item: Pick<CatalogItem, "category">): boolean => BY_WAIST.test(item.category) || LETTER_BOTTOMS.test(item.category);

export const sizeValue = (label: string): string => label.trim().replace(/\s+/g, "-");

const CHEST = /\bchest\b/i;
const WAIST = /\bwaist\b/i;
const AGE_KEY = /^\d[\d/]*(?:Y|M|MONTHS?)$/;
const inchesOf = ({ min, max }: { min: number; max: number }): string => (min === max ? `${min}` : `${min}-${max}`);

// The lines of the size guide about such a piece, by size. Trousers go by their own chart, else by the waist in the one
// for shirts; children by lines for their ages.
// `block`: the one of guideBlocks it stands in.
type GuideLine = { key: string; size: string; measures: Measure[]; block?: number };
function guideLines(item: CatalogItem, kids: boolean, guide: string): GuideLine[] {
  const lines = guideBlocks(guide).flatMap((block, index) =>
    "rows" in block ? block.rows.map(({ size, cells }): GuideLine => ({ key: sizeKey(size), size, measures: cells.map(({ inches }, column) => ({ name: block.columns[column]!, inches })), block: index })) : [],
  );
  if (kids) return lines.filter(({ key }) => AGE_KEY.test(key));
  const having = (name: RegExp) => lines.filter(({ key, measures }) => !AGE_KEY.test(key) && measures.some((measure) => name.test(measure.name)));
  const charted = having(CHEST);
  // Written too freely for a table, but the bot reads the chest in it.
  const uppers = charted.length
    ? charted
    : (parseSizeChart(guide)?.rows ?? []).map((row): GuideLine => ({ key: row.size, size: row.size, measures: [{ name: "Chest", inches: inchesOf(row) }, ...(row.waist ? [{ name: "Waist", inches: inchesOf(row.waist) }] : [])] }));
  if (isUpper(item)) return uppers;
  if (!isBottom(item)) return [];
  const bottoms = having(WAIST).filter((line) => !uppers.includes(line));
  return bottoms.length ? bottoms : uppers.map((line) => ({ ...line, measures: line.measures.filter(({ name }) => WAIST.test(name)) }));
}

// The sizes the shop has recorded for a piece, smallest first.
export function recordedSizes(item: CatalogItem): StoreSize[] {
  return item.variants
    .filter((variant) => !isUnknownSize(variant.normalizedSize))
    .sort((a, b) => compareSizes(sizeKey(a.size), sizeKey(b.size)))
    .map((variant) => ({ size: variant.size, normalized: variant.normalizedSize, inStock: variant.stockQty > 0, low: variant.stockQty > 0 && variant.stockQty <= LOW_STOCK }));
}

// The sizes to choose from, or null for a piece that comes in one size only (a cap, socks, "Free size").
export function sizePicker(item: CatalogItem, guide = ""): SizePicker | null {
  const sizesUnknown = hasUnknownSizes(item);
  const recorded = recordedSizes(item).filter((size) => normalizeSize(size.normalized) !== "FREE");
  const kids = traitsOf(item).age === "kids";
  const lines = guideLines(item, kids, guide);
  // The guide's own sizes are offered too: XS, or a waist of 44.
  const inGuide = (size: RegExp) => lines.flatMap(({ key }) => (size.test(key) ? [key] : []));
  const usual = !sizesUnknown || ONE_SIZE.test(item.category)
    ? []
    : kids
      ? FOR_LITTLE_ONES.test(item.name) ? LITTLE_AGES : AGES
      : [...new Set(BY_WAIST.test(item.category) ? [...inGuide(IN_INCHES), ...WAISTS] : [...inGuide(IN_LETTERS), ...LETTERS])];
  if (!recorded.length && !usual.length) return null;

  const byItself = !kids && isBottom(item);
  const measuresOf = (label: string): Measure[] => {
    const key = sizeKey(label);
    return lines.find((line) => line.key === key)?.measures ?? (byItself && IN_INCHES.test(key) ? [{ name: "Waist", inches: key }] : []);
  };
  const choice = (label: string, state: SizeChoice["state"]): SizeChoice => ({ label, value: sizeValue(label), state, measures: measuresOf(label) });

  // With more pieces of unknown size, one recorded as sold out may still be there.
  const known = recorded.filter((size) => size.inStock || !sizesUnknown);
  const knownKeys = new Set(known.map((size) => sizeKey(size.size)));
  const choices = [
    ...known.map((size) => choice(size.size, !size.inStock ? "gone" : size.low ? "low" : "in")),
    ...usual.filter((label) => !knownKeys.has(sizeKey(label))).map((label) => choice(label, "check")),
  ].sort((a, b) => compareSizes(sizeKey(a.label), sizeKey(b.label)));
  const kind = kids ? "age" : choices.every((entry) => /^\d+$/.test(entry.label)) ? "waist" : "letter";
  const has = (name: RegExp) => choices.some((entry) => entry.measures.some((measure) => name.test(measure.name)));
  const measure = kids ? null : isUpper(item) ? (has(CHEST) ? "chest" : null) : has(WAIST) ? "waist" : null;
  const inChart = choices.filter((entry) => lines.some((line) => line.key === sizeKey(entry.label)));
  return { kind, measure, columns: [...new Set(inChart.flatMap((entry) => entry.measures.map(({ name }) => name)))], choices };
}

// The size guide's chart for such a piece, with every size in it, also those the piece doesn't come in: a customer finds
// their own size in it. Null when it isn't picked from one (jeans by number, until they have a chart of their own).
export function chartOf(item: CatalogItem, guide: string): { columns: string[]; rows: { size: string; measures: Measure[] }[] } | null {
  if (!sizePicker(item, guide)?.columns.length) return null;
  const rows = guideLines(item, traitsOf(item).age === "kids", guide);
  return { columns: [...new Set(rows.flatMap(({ measures }) => measures.map(({ name }) => name)))], rows };
}

// The part of the size guide about such pieces: their charts, each with the heading above it, and whatever else the shop
// wrote. A hoodie's page needs no waists of trousers.
export function guideFor(items: readonly CatalogItem[], guide: string): GuideBlock[] {
  const theirs = new Set(items.flatMap((item) => (chartOf(item, guide) ? guideLines(item, traitsOf(item).age === "kids", guide).map(({ block }) => block) : [])));
  return guideBlocks(guide).flatMap((block, index, blocks): GuideBlock[] => {
    if ("rows" in block) return theirs.has(index) ? [block] : [];
    // The last paragraph above someone else's chart is its heading.
    const next = blocks[index + 1];
    const text = next && "rows" in next && !theirs.has(index + 1) ? block.text.split(/\n\s*\n/).slice(0, -1).join("\n\n") : block.text;
    return text ? [{ text }] : [];
  });
}

// The sizes of the chart by the chest they are for, where a customer can enter theirs. `value` is the piece's own choice
// of that size, if it comes in it.
export type ChestSize = { size: string; min: number; max: number; value: string | null };
export function chestSizes(picker: SizePicker, guide: string): ChestSize[] {
  if (picker.measure !== "chest") return [];
  return (parseSizeChart(guide)?.rows ?? []).map(({ size, min, max }) => ({ size, min, max, value: choiceFor(picker, size)?.value ?? null }));
}

// The years a child's size covers: 8 to 8 for "8Y", 7 to 8 for "7-8 years", 1 to 1 for "18 months".
function yearsOf(label: string): [number, number] | null {
  const perYear = /\d\s*m(?:onths?)?\b/i.test(label) ? 12 : 1;
  const years = (label.match(/\d+/g) ?? []).map((number) => Math.floor(Number(number) / perYear));
  return years.length ? [Math.min(...years), Math.max(...years)] : null;
}
function coversAge(label: string, age: number): boolean {
  const years = yearsOf(label);
  return years !== null && age >= years[0] && age <= years[1];
}

// A child's age as a size: "8Y".
export const ageSize = (age: number): string => `${age}Y`;
const AGE_SIZE = /^(\d{1,2})Y$/;

// Nobody's age: "24" on a child's jeans is a waist.
const OLDEST = 20;

// The ages a child's size is for: 7 and 8 for "7-8 years", none for one in letters.
export function agesIn(label: string): number[] {
  const years = yearsOf(label);
  return years && years[1] <= OLDEST ? Array.from({ length: years[1] - years[0] + 1 }, (_, index) => years[0] + index) : [];
}

type Offered = ReadonlyMap<string, "in" | "check">;
const offered = new WeakMap<CatalogItem, Offered>();

// The sizes the catalog's size filter finds a piece by, as sizeKey writes them: those in stock and, while its sizes
// aren't recorded, the ones such a piece usually comes in, for the team to check. A child's size counts for every age
// it covers.
export function sizesOffered(item: CatalogItem): Offered {
  const known = offered.get(item);
  if (known) return known;
  const sizes = new Map<string, "in" | "check">();
  const picker = sizePicker(item);
  for (const choice of picker?.choices ?? []) {
    if (choice.state === "gone") continue;
    const ages = picker?.kind === "age" ? agesIn(choice.label) : [];
    for (const size of ages.length ? ages.map(ageSize) : [sizeKey(choice.label)]) {
      if (sizes.get(size) !== "in") sizes.set(size, choice.state === "check" ? "check" : "in");
    }
  }
  offered.set(item, sizes);
  return sizes;
}

// A size as sizeKey writes it, in words: "Size L", "Size 32", "Age 8", "Age 7-8".
export function sizeName(size: string): string {
  const age = size.match(/^(\d[\d/]*)Y$/)?.[1];
  return `${age ? "Age" : "Size"} ${(age ?? size).replace("/", "-")}`;
}

// Whether a recorded size is the one asked for: "2XL" for XXL, "7-8Y" for a child of eight.
export function isSize(label: string, wanted: string): boolean {
  const age = wanted.match(AGE_SIZE)?.[1];
  return sizeKey(label) === wanted || (age !== undefined && agesIn(label).includes(Number(age)));
}

// Whether a kids' piece comes in a child's age. Null while nobody can tell: its sizes aren't recorded, or not by age.
export function fitsAge(item: CatalogItem, age: number): boolean | null {
  const sizes = recordedSizes(item);
  if (sizes.some(({ size, inStock }) => inStock && coversAge(size, age))) return true;
  if (hasUnknownSizes(item)) return age > 4 && FOR_LITTLE_ONES.test(item.name) ? false : null;
  return sizes.length > 0 && sizes.every(({ size }) => yearsOf(size)) ? false : null;
}

// The choice a link or a message names: "l", "2XL" for XXL, "5-6y", a child's age ("8" for 7-8 years), or a waist in
// inches for trousers that come in letters ("32" for M).
export function choiceFor(picker: SizePicker, size: string): SizeChoice | undefined {
  const wanted = sizeKey(size);
  if (!wanted) return undefined;
  const named = picker.choices.find((choice) => sizeKey(choice.label) === wanted);
  const age = picker.kind === "age" ? wanted.match(/^(\d{1,2})Y?$/)?.[1] : undefined;
  if (!named && age) {
    // At the end of one size and the start of the next, the larger one lasts longer.
    const fitting = picker.choices.filter((choice) => coversAge(choice.label, Number(age)));
    return fitting.findLast((choice) => choice.state !== "gone") ?? fitting.at(-1);
  }
  if (named || picker.measure !== "waist" || !/^\d{2}$/.test(wanted)) return named;
  return picker.choices.find((choice) => {
    const [from, to] = (choice.measures.find(({ name }) => WAIST.test(name))?.inches ?? "").split("-").map(Number);
    return Boolean(from) && Number(wanted) >= from! && Number(wanted) <= (to ?? from!);
  });
}

// The size a piece's page is opened with: the one they're after, unless it's sold out there or never comes in it.
export function sizeToOpen(item: CatalogItem, size: string | null): string | null {
  const picker = size ? sizePicker(item) : null;
  const choice = picker && size ? choiceFor(picker, size) : undefined;
  return choice && choice.state !== "gone" ? size : null;
}

// The shop's size guide is plain text. Lines like "L: chest 41-43 in (104-109 cm), waist 35-37 in" are shown as a table,
// everything else as it was written. After a size, "32: waist 32, hip 40" will do: inches, up to 60.
export type GuideTable = { columns: string[]; rows: { size: string; cells: { inches: string; cm: string | null }[] }[] };
export type GuideBlock = { text: string } | GuideTable;

const GUIDE_ROW = /^([^:]{1,14}):\s*(.+)$/;
const GUIDE_CELL = /^([a-z][a-z ]*?)(?:\s*:\s*|\s+)(\d[\d.]*(?:\s*-\s*\d[\d.]*)?)\s*(in(?:ch(?:es)?)?|"|″)?(?:\s*\((\d[\d.\s-]*?)\s*cm\))?$/i;
const isSizeName = (name: string): boolean => IN_LETTERS.test(sizeKey(name)) || /^\d[\d/]*(?:Y|M|MONTHS?)?$/.test(sizeKey(name));

function guideCells(size: string, rest: string): { name: string; inches: string; cm: string | null }[] | null {
  const cells = rest.split(/\s*,\s*/).map((part) => part.match(GUIDE_CELL));
  const sized = isSizeName(size);
  if (!cells.every((cell) => cell !== null && (cell[3] || (sized && cell[2]!.split("-").every((number) => Number(number) <= 60))))) return null;
  return cells.map((cell) => ({ name: cell![1]!.charAt(0).toUpperCase() + cell![1]!.slice(1).toLowerCase(), inches: cell![2]!.replace(/\s+/g, ""), cm: cell![4] ?? null }));
}

export function guideBlocks(guide: string): GuideBlock[] {
  const blocks: GuideBlock[] = [];
  for (const line of guide.split(/\r?\n/)) {
    const [, size, rest] = line.trim().replace(/[–—]/g, "-").match(GUIDE_ROW) ?? [];
    const cells = size && rest ? guideCells(size, rest) : null;
    const last = blocks.at(-1);
    if (size && cells) {
      const columns = cells.map(({ name }) => name);
      const row = { size: size.trim(), cells: cells.map(({ inches, cm }) => ({ inches, cm })) };
      if (last && "rows" in last && last.columns.join() === columns.join()) last.rows.push(row);
      else blocks.push({ columns, rows: [row] });
    } else if (last && "text" in last) last.text += `\n${line}`;
    else blocks.push({ text: line });
  }
  return blocks.map((block) => ("rows" in block ? block : { text: block.text.trim() })).filter((block) => "rows" in block || block.text);
}
