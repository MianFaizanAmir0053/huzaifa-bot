import type { Language } from "@huzaifa/contracts";
import type { CatalogItem } from "../catalog/search";
import { fitsText } from "../storefront/chat";
import { chartOf, guideBlocks, guideFor, type SizeChoice } from "../storefront/sizes";
import { ASKS_CHEST_TOO } from "./fit";

// The shop's size chart in the chat. It goes out below the question for the size, so that the customer picks theirs
// from it and the shop gets the measurements that go with it. Read from the size guide, never written by the model, who
// sees "[size chart]" in its place (memory.ts SIZE_CHART).

// WhatsApp shows what stands between ``` in letters of one width, so the columns line up.
function table(rows: readonly string[][]): string {
  const widths = rows[0]!.map((_, column) => Math.max(...rows.map((row) => row[column]!.length)));
  return `\`\`\`${rows.map((row) => row.map((cell, column) => cell.padEnd(widths[column]!)).join("  ").trimEnd()).join("\n")}\`\`\``;
}

const PICK_FROM_IT: Record<Language, string> = {
  en: "Pick your size from this chart (inches):",
  roman_ur: "Is chart se apna size chun lein (inches mein):",
  ur: "اس چارٹ سے اپنا سائز چن لیں (انچ میں):",
};

// Below a chart by the chest. The model reads it as part of the chart, by its example (memory.ts SIZE_CHART). Both ask in
// the words of fit.ts ASKS_CHEST_TOO.
const AND_YOUR_CHEST: Record<Language, string> = {
  en: 'Recommended: send your exact chest in inches too, like "L, chest 42".',
  roman_ur: 'Recommended: apna exact chest bhi inches mein likh dein, jaise "L, chest 42".',
  ur: 'بہتر ہے کہ اپنا سینہ بھی انچ میں لکھ دیں، جیسے "L, chest 42"۔',
};
// For someone who ordered without seeing the chart. Their order waits for nothing.
const YOUR_CHEST: Record<Language, string> = {
  en: "Recommended: tell us your exact chest in inches too, so the team can match the fit.",
  roman_ur: "Recommended: apna exact chest bhi inches mein bata dein, team usi hisaab se fitting dekh legi.",
  ur: "بہتر ہے کہ اپنا سینہ بھی انچ میں بتا دیں، ٹیم اسی حساب سے فٹنگ دیکھ لے گی۔",
};

// Asks for the exact chest once: null when one of our messages already did.
export const chestInvite = (language: Language, sent: readonly string[]): string | null => (sent.some((text) => ASKS_CHEST_TOO.test(text)) ? null : YOUR_CHEST[language]);

// The chart a piece's size is picked from, unless it stands in one of the messages they have already.
export function chartToPickFrom(item: CatalogItem, guide: string, language: Language, sent: readonly string[]): string | null {
  const chart = chartOf(item, guide);
  if (!chart) return null;
  const drawn = table([["Size", ...chart.columns], ...chart.rows.map(({ size, measures }) => [size, ...chart.columns.map((column) => measures.find(({ name }) => name === column)?.inches ?? "-")])]);
  const heading = drawn.split("\n")[0]!;
  if (sent.some((text) => text.includes(heading))) return null;
  return [PICK_FROM_IT[language], drawn, ...(chart.columns.includes("Chest") ? [AND_YOUR_CHEST[language]] : [])].join("\n");
}

// "Size chart bhejo": the guide for the pieces they ask about, else all of it. Its charts are tables in inches, the rest
// is as the shop wrote it.
export function sizeGuideText(guide: string, language: Language, pieces: readonly CatalogItem[] = []): string {
  const theirs = guideFor(pieces, guide);
  const blocks = theirs.some((block) => "rows" in block) ? theirs : guideBlocks(guide);
  const written = blocks.map((block) => ("rows" in block ? table([["Size", ...block.columns], ...block.rows.map(({ size, cells }) => [size, ...cells.map(({ inches }) => inches)])]) : block.text)).join("\n");
  return blocks.some((block) => "rows" in block) ? `${written}\n${{ en: "All in inches.", roman_ur: "Sab inches mein.", ur: "سب انچ میں۔" }[language]}` : written;
}

// What a size measures, "chest 41-43 in". Nothing for one that says it itself (waist 32).
export const measuresOf = (choice: SizeChoice): string => (choice.measures.some(({ inches }) => inches !== choice.label) ? fitsText(choice.measures) : "");

// For the customer whose order goes to the team: what the size they picked measures.
export const sizeMeasures = (size: string, fits: string, language: Language): string => `${language === "ur" ? "سائز" : "Size"} ${size}: ${fits}`;
