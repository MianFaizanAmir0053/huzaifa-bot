import { z } from "zod";
import { isUnknownSize, sizeKey } from "../catalog/admin/validation";
import type { OrderSteps } from "./steps";

// What store_analytics answers for one period (supabase/migrations/202612020001_storefront.sql), without the parts that
// nothing fills any more: visitors, views and the website's orders. Its sizes stay out too: it only has the eight most
// frequent labels, and one label can hold several sizes.

export type SizeSold = { label: string; units: number };

// XL and M in capitals, however the shop wrote them; "5-6 years" and "Free size" don't have to shout.
function sizeName(label: string): string {
  if (isUnknownSize(label)) return "Not recorded";
  const name = label.toUpperCase().replace(/[A-Z]{4,}/g, (word) => (/^X+[SL]$/.test(word) ? word : word.toLowerCase()));
  return name.charAt(0).toUpperCase() + name.slice(1);
}

// One line of an order holds several sizes ("M, M, L", one for each piece) when the shop hasn't recorded the product's
// sizes: each piece counts for its own size.
export function sizesSold(rows: readonly SizeSold[]): SizeSold[] {
  const sold = new Map<string, SizeSold>();
  for (const { label, units } of rows) {
    const listed = label.split(", ");
    const sizes = units % listed.length === 0 ? listed : [label];
    for (const size of sizes) {
      const before = sold.get(sizeKey(size));
      sold.set(sizeKey(size), { label: before?.label ?? sizeName(size), units: (before?.units ?? 0) + units / sizes.length });
    }
  }
  return [...sold.values()].sort((a, b) => b.units - a.units);
}

const count = z.coerce.number();
const ReportSchema = z.object({
  totals: z.object({ sales: count, orders: count, units: count, customers: count, cancelled: count }),
  // A day's sales come in two parts, by where the order was made.
  daily: z.array(
    z
      .object({ day: z.string(), orders: count, web: count.nullish(), whatsapp: count.nullish() })
      .transform(({ day, orders, web, whatsapp }) => ({ day, orders, sales: (web ?? 0) + (whatsapp ?? 0) })),
  ),
  statuses: z.record(z.string(), count),
  topProducts: z.array(z.object({ id: z.string().nullable(), name: z.string(), sku: z.string(), units: count, sales: count })),
  categories: z.array(z.object({ label: z.string(), units: count, sales: count })),
  cities: z.array(z.object({ label: z.string(), orders: count, sales: count })),
  inventory: z.object({ units: count, value: count, lowSizes: count, outSizes: count }),
});
export type Report = z.output<typeof ReportSchema>;

export const readReport = (data: unknown): Report => ReportSchema.parse(data);

// `sizes`: of the current period, the most sold first.
export type Reports = { current: Report; previous: Report; steps: OrderSteps; sizes: SizeSold[] };
