import { z } from "zod";

// Changing many prices at once: "+10%" or "-200" rupees, each result rounded to the nearest 10.

export const PriceChangeSchema = z
  .object({ mode: z.enum(["percent", "amount"]), value: z.number().int("Use a whole number.") })
  .refine((change) => change.value !== 0, { message: "Enter how much to change the prices by." })
  .refine((change) => change.mode !== "percent" || (change.value >= -90 && change.value <= 300), { message: "Use a percentage from -90 to 300." })
  .refine((change) => change.mode !== "amount" || Math.abs(change.value) <= 1_000_000, { message: "That amount is too large." });
export type PriceChange = z.output<typeof PriceChangeSchema>;

const MAX_PRICE = 999_999_999;

// The new price, or null when the product has no price yet or the change would leave nothing. Whole-number maths
// throughout: 4,500 + 15% is 5,175 and must become 5,180, but 4500 * 1.15 can fall just short of it.
export function changedPrice(pricePkr: number, change: PriceChange): number | null {
  if (pricePkr <= 0) return null;
  const tens = change.mode === "percent" ? Math.round((pricePkr * (100 + change.value)) / 1_000) : Math.round((pricePkr + change.value) / 10);
  return tens > 0 && tens * 10 <= MAX_PRICE ? tens * 10 : null;
}

const rs = (amount: number) => `Rs ${amount.toLocaleString("en-PK")}`;

export const describePriceChange = (change: PriceChange): string =>
  `${change.value > 0 ? "+" : "-"}${change.mode === "percent" ? `${Math.abs(change.value)}%` : rs(Math.abs(change.value))}`;

// What the owner reads before confirming: a few examples, and what will be left alone.
export function previewPriceChange(products: readonly { sku: string; pricePkr: number }[], change: PriceChange): { text: string; changing: number } {
  const changing: string[] = [];
  let skipped = 0;
  for (const product of products) {
    const next = changedPrice(product.pricePkr, change);
    if (next === null) skipped += 1;
    else if (next !== product.pricePkr) changing.push(`${product.sku} ${rs(product.pricePkr)} → ${rs(next)}`);
  }
  const heading = `${describePriceChange(change)}, rounded to the nearest 10`;
  const left = skipped ? ` ${skipped} left alone (no price yet, or nothing would remain).` : "";
  if (!changing.length) return { text: `${heading}: no price changes.${left}`, changing: 0 };
  const more = changing.length > 3 ? ` and ${changing.length - 3} more` : "";
  return { text: `${heading}: ${changing.slice(0, 3).join(", ")}${more}.${left}`, changing: changing.length };
}
