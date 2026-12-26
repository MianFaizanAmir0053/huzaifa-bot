import { asciiDigits } from "../catalog/codes";

// A customer's own chest in inches, typed on a piece's page (product/[sku]/chest-box.tsx) or said in the chat
// (agent/fit.ts). The page reads it in the browser, so nothing here loads the catalog.

// Above 60 it can only be cm, whatever they call it. Undefined for what no chest measures.
export function chestInches(value: number, inCm = value > 60): number | undefined {
  const inches = inCm ? Math.round(value / 2.54) : value;
  return inches >= 20 && inches <= 60 ? inches : undefined;
}

// What stands in the box, or in the order's text: "42", "42.5 in", "104 cm", "۴۲".
const TYPED = /^\s*(\d{2,3}(?:[.,]\d{1,2})?)\s*(?:(cm)|in(?:ch(?:es)?)?|["”″])?\.?\s*$/i;
export function typedChest(typed: string): { inches: number; cm?: number } | undefined {
  const [, number, cm] = asciiDigits(typed).match(TYPED) ?? [];
  const value = Number(number?.replace(",", "."));
  const inCm = Boolean(cm) || value > 60;
  const inches = number ? chestInches(value, inCm) : undefined;
  return inches === undefined ? undefined : { inches, ...(inCm ? { cm: value } : {}) };
}

// The size chart's row for a chest: between two sizes the larger one fits. Undefined when the chart doesn't reach that far.
export function rowForChest<Row extends { min: number; max: number }>(rows: readonly Row[], chest: number): Row | undefined {
  return rows.length && chest >= rows[0]!.min - 2 ? rows.find((row) => chest <= row.max) : undefined;
}
