import { compareSizes, isUnknownSize, letterSize, normalizeSize, sizeKey } from "../catalog/admin/validation";
import { hasUnknownSizes, type CatalogItem } from "../catalog/search";
import { traitsOf } from "../catalog/traits";
import { isUpper, parseSizeChart, type ChartRow } from "../agent/fit";
import type { StoreSize } from "./types";

// The sizes a customer picks from on a product's page before the order button opens WhatsApp. A piece whose sizes the
// shop hasn't recorded offers the sizes such a piece usually comes in, and the team checks the one picked.

export type SizeChoice = {
  // As the page and the order message write it: "L", "32", "5-6 years".
  label: string;
  // As a link writes it: ?size=L, ?size=5-6-years.
  value: string;
  // "check": not recorded, so nobody has said yet that it's in stock.
  state: "in" | "low" | "gone" | "check";
  // The size guide's inches for it: "41-43".
  inches: string | null;
};

export type SizePicker = {
  kind: "letter" | "waist" | "age";
  // What the inches measure.
  measure: "chest" | "waist" | null;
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
// Joggers and the like come in letters; the guide's waist tells which.
const LETTER_BOTTOMS = /\b(?:trousers?|shorts?|boxers?|joggers?|pajamas?|pyjamas?)\b/i;

export const sizeValue = (label: string): string => label.trim().replace(/\s+/g, "-");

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
  const chart = parseSizeChart(guide)?.rows ?? [];
  const usual = !sizesUnknown || ONE_SIZE.test(item.category) ? [] : kids ? (FOR_LITTLE_ONES.test(item.name) ? LITTLE_AGES : AGES) : BY_WAIST.test(item.category) ? WAISTS : [...new Set([...chart.map((row) => row.size), ...LETTERS])];
  if (!recorded.length && !usual.length) return null;

  const measure = kids ? null : isUpper(item) ? "chest" : LETTER_BOTTOMS.test(item.category) ? "waist" : null;
  const inches = (label: string): string | null => {
    const row = chart.find((candidate: ChartRow) => candidate.size === letterSize(label));
    const range = measure === "chest" ? row : measure === "waist" ? row?.waist : undefined;
    return range ? (range.min === range.max ? `${range.min}` : `${range.min}-${range.max}`) : null;
  };
  const choice = (label: string, state: SizeChoice["state"]): SizeChoice => ({ label, value: sizeValue(label), state, inches: inches(label) });

  // With more pieces of unknown size, one recorded as sold out may still be there.
  const known = recorded.filter((size) => size.inStock || !sizesUnknown);
  const knownKeys = new Set(known.map((size) => sizeKey(size.size)));
  const choices = [
    ...known.map((size) => choice(size.size, !size.inStock ? "gone" : size.low ? "low" : "in")),
    ...usual.filter((label) => !knownKeys.has(sizeKey(label))).map((label) => choice(label, "check")),
  ].sort((a, b) => compareSizes(sizeKey(a.label), sizeKey(b.label)));
  const kind = kids ? "age" : choices.every((entry) => /^\d+$/.test(entry.label)) ? "waist" : "letter";
  return { kind, measure: choices.some((entry) => entry.inches) ? measure : null, choices };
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
function agesIn(label: string): number[] {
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
    const [from, to] = (choice.inches ?? "").split("-").map(Number);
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
// everything else as it was written.
export type GuideTable = { columns: string[]; rows: { size: string; cells: { inches: string; cm: string | null }[] }[] };
export type GuideBlock = { text: string } | GuideTable;

const GUIDE_ROW = /^([^:]{1,14}):\s*(.+)$/;
const GUIDE_CELL = /^([a-z][a-z ]*?)\s+(\d[\d.]*(?:\s*-\s*\d[\d.]*)?)\s*in(?:ch(?:es)?)?(?:\s*\((\d[\d.\s-]*?)\s*cm\))?$/i;

export function guideBlocks(guide: string): GuideBlock[] {
  const blocks: GuideBlock[] = [];
  for (const line of guide.split(/\r?\n/)) {
    const [, size, rest] = line.trim().match(GUIDE_ROW) ?? [];
    const cells = rest?.split(/\s*,\s*/).map((part) => part.match(GUIDE_CELL));
    const last = blocks.at(-1);
    if (size && cells?.every((cell) => cell !== null)) {
      const columns = cells.map((cell) => cell[1]!.charAt(0).toUpperCase() + cell[1]!.slice(1).toLowerCase());
      const row = { size: size.trim(), cells: cells.map((cell) => ({ inches: cell[2]!, cm: cell[3] ?? null })) };
      if (last && "rows" in last && last.columns.join() === columns.join()) last.rows.push(row);
      else blocks.push({ columns, rows: [row] });
    } else if (last && "text" in last) last.text += `\n${line}`;
    else blocks.push({ text: line });
  }
  return blocks.map((block) => ("rows" in block ? block : { text: block.text.trim() })).filter((block) => "rows" in block || block.text);
}
