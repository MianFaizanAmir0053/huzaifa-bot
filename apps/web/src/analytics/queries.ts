import "server-only";
import { z } from "zod";
import { isMissingSchema } from "@/catalog/repository";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { ReportRange } from "./ranges";

// The admin's numbers, worked out in the database (store_analytics checks that the caller is the admin).

const count = z.coerce.number();
const ReportSchema = z.object({
  totals: z.object({
    sales: count,
    delivery: count,
    orders: count,
    units: count,
    customers: count,
    deliveredSales: count,
    webOrders: count,
    cancelled: count,
    visitors: count,
  }),
  daily: z.array(
    z.object({
      day: z.string(),
      orders: count,
      web: count.nullish().transform((value) => value ?? 0),
      whatsapp: count.nullish().transform((value) => value ?? 0),
      visitors: count,
    }),
  ),
  statuses: z.record(z.string(), count),
  channels: z.record(z.string(), z.object({ orders: count, sales: count })),
  topProducts: z.array(z.object({ id: z.string().nullable(), name: z.string(), sku: z.string(), units: count, sales: count })),
  categories: z.array(z.object({ label: z.string(), units: count, sales: count })),
  sizes: z.array(z.object({ label: z.string(), units: count })),
  cities: z.array(z.object({ label: z.string(), orders: count, sales: count })),
  funnel: z.object({ visit: count, view_product: count, add_to_cart: count, begin_checkout: count, purchase: count }),
  topViewed: z.array(z.object({ id: z.string(), name: z.string(), sku: z.string(), views: count, visitors: count })),
  inventory: z.object({ units: count, value: count, lowSizes: count, outSizes: count }),
});
export type Report = z.output<typeof ReportSchema>;

export type ReportResult = { available: true; current: Report; previous: Report } | { available: false };

async function loadReport(from: Date, to: Date): Promise<Report | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("store_analytics", { p_from: from.toISOString(), p_to: to.toISOString() });
  if (error) {
    if (isMissingSchema(error)) return null;
    throw new Error(`Could not load analytics: ${error.message}`);
  }
  return ReportSchema.parse(data);
}

export async function loadReports(range: ReportRange): Promise<ReportResult> {
  const [current, previous] = await Promise.all([loadReport(range.from, range.to), loadReport(range.previous.from, range.previous.to)]);
  return current && previous ? { available: true, current, previous } : { available: false };
}

export type Customer = {
  phone: string;
  name: string | null;
  email: string | null;
  city: string | null;
  orders: number;
  spentPkr: number;
  cancelled: number;
  firstOrderAt: string;
  lastOrderAt: string;
};

export async function listCustomers(search: string, limit: number, offset: number): Promise<{ available: true; customers: Customer[]; total: number } | { available: false }> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .rpc("store_customers", { p_search: search.slice(0, 80), p_limit: limit, p_offset: offset })
    .returns<{ phone: string; name: string | null; email: string | null; city: string | null; orders: number; spent_pkr: number; cancelled: number; first_order_at: string; last_order_at: string; total_count: number }[]>();
  if (error) {
    if (isMissingSchema(error)) return { available: false };
    throw new Error(`Could not load customers: ${error.message}`);
  }
  const rows = Array.isArray(data) ? data : [];
  return {
    available: true,
    total: rows[0]?.total_count ?? 0,
    customers: rows.map((row) => ({
      phone: row.phone,
      name: row.name,
      email: row.email,
      city: row.city,
      orders: row.orders,
      spentPkr: row.spent_pkr,
      cancelled: row.cancelled,
      firstOrderAt: row.first_order_at,
      lastOrderAt: row.last_order_at,
    })),
  };
}
