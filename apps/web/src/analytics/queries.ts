import "server-only";
import { readAllProducts } from "../catalog/admin/catalog-data";
import { sizesOf } from "../catalog/last-piece";
import { isMissingSchema } from "../catalog/repository";
import { createSupabaseServerClient } from "../lib/supabase/server";
import { groupCustomers, type Customer, type CustomerOrderRow } from "./customers";
import type { ReportRange } from "./ranges";
import { readReport, sizesSold, type Report, type Reports } from "./report";
import { countSteps, type StepRow } from "./steps";

type Period = { from: Date; to: Date };
type SoldRow = { status: string; order_items: { size_label: string; quantity: number }[] };

// PostgREST answers at most 1,000 rows per request.
const PAGE = 1_000;

// Every order, or those that were started or placed in a period, a page of rows at a time.
async function readOrders<Row>(columns: string, during?: { when: "created_at" | "placed_at"; period: Period }): Promise<Row[]> {
  const supabase = await createSupabaseServerClient();
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    let query = supabase.from("orders").select(columns);
    if (during) query = query.gte(during.when, during.period.from.toISOString()).lt(during.when, during.period.to.toISOString());
    const { data, error } = await query.order("id").range(from, from + PAGE - 1).returns<Row[]>();
    if (error) throw new Error(`Could not load orders: ${error.message}`);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return rows;
  }
}

export async function listCustomers(): Promise<Customer[]> {
  return groupCustomers(await readOrders<CustomerOrderRow>("phone, customer_name, address, city, status, items_total_pkr, placed_at, created_at"));
}

// Worked out in the database; it checks for itself that the owner asks.
async function loadReport({ from, to }: Period): Promise<Report | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("store_analytics", { p_from: from.toISOString(), p_to: to.toISOString() });
  if (error) {
    if (isMissingSchema(error)) return null;
    throw new Error(`Could not load analytics: ${error.message}`);
  }
  return readReport(data);
}

// "Ask us" without a piece, beside the size that was noted for the last one (catalog/last-piece.ts). The database counts
// it among the sizes that are sold out, but it isn't one: the inventory page leaves it out as well.
async function countPlaceholders(): Promise<number> {
  const products = await readAllProducts<{ product_variants: { normalized_size: string; stock_qty: number }[] }>("id, product_variants(normalized_size, stock_qty)", { column: "status", in: ["active"] });
  return products.reduce((sum, { product_variants: rows }) => sum + rows.length - sizesOf(rows).length, 0);
}

// Null while the database doesn't have the function yet.
export async function loadReports(range: ReportRange): Promise<Reports | null> {
  const [report, previous, started, placed, placeholders] = await Promise.all([
    loadReport(range),
    loadReport(range.previous),
    readOrders<StepRow>("status, summary_fingerprint, placed_at, shipped_at, delivered_at", { when: "created_at", period: range }),
    readOrders<SoldRow>("status, order_items(size_label, quantity)", { when: "placed_at", period: range }),
    countPlaceholders(),
  ]);
  const current = report && { ...report, inventory: { ...report.inventory, outSizes: Math.max(0, report.inventory.outSizes - placeholders) } };
  // The orders that count as sold for store_analytics.
  const sold = placed.filter(({ status }) => status !== "draft" && status !== "cancelled").flatMap((order) => order.order_items);
  return current && previous ? { current, previous, steps: countSteps(started), sizes: sizesSold(sold.map((item) => ({ label: item.size_label, units: item.quantity }))) } : null;
}
