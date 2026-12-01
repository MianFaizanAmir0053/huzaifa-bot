import { parseRange } from "@/analytics/ranges";
import { requireAdmin } from "@/auth/admin";
import { toCsv } from "@/catalog/admin/product-csv";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { OrderStatus } from "@/orders/cart";

const PAGE = 1_000;
const MAX_ROWS = 20_000;

type Row = {
  order_number: number;
  status: OrderStatus;
  channel?: string;
  payment_method?: string | null;
  email?: string | null;
  customer_name: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  customer_note: string | null;
  items_total_pkr: number;
  delivery_fee_pkr: number | null;
  cancel_reason: string | null;
  placed_at: string | null;
  delivered_at: string | null;
  order_items: { product_name: string; sku: string; size_label: string; quantity: number; unit_price_pkr: number; line_number: number }[];
};

const when = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() + 5 * 60 * 60 * 1_000).toISOString().slice(0, 16).replace("T", " ") : "");

// Every placed order as a CSV, one row per order; with ?from and ?to only those days (Pakistan time).
export async function GET(request: Request) {
  await requireAdmin();
  const search = new URL(request.url).searchParams;
  const limited = search.has("from") && search.has("to");
  const range = limited ? parseRange({ from: search.get("from") ?? undefined, to: search.get("to") ?? undefined }) : null;

  const supabase = await createSupabaseServerClient();
  const rows: Row[] = [];
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    let query = supabase.from("orders").select("*, order_items(product_name, sku, size_label, quantity, unit_price_pkr, line_number)").neq("status", "draft").order("order_number", { ascending: false }).range(from, from + PAGE - 1);
    if (range) query = query.gte("placed_at", range.from.toISOString()).lt("placed_at", range.to.toISOString());
    const { data, error } = await query.returns<Row[]>();
    if (error) {
      console.error("Order export failed", error.message);
      return new Response("Could not export orders. Try again.", { status: 500 });
    }
    rows.push(...data);
    if (data.length < PAGE) break;
  }

  const csv = toCsv([
    ["order", "placed (PKT)", "status", "channel", "payment", "customer", "phone", "email", "address", "city", "items", "pieces", "items_total", "delivery", "total", "note", "cancel_reason", "delivered (PKT)"],
    ...rows.map((row) => [
      row.order_number,
      when(row.placed_at),
      row.status,
      row.channel ?? "whatsapp",
      row.payment_method ?? "",
      row.customer_name ?? "",
      row.phone ?? "",
      row.email ?? "",
      row.address ?? "",
      row.city ?? "",
      [...row.order_items].sort((a, b) => a.line_number - b.line_number).map((item) => `${item.quantity} x ${item.product_name} ${item.sku} (${item.size_label}) @ ${item.unit_price_pkr}`).join("; "),
      row.order_items.reduce((sum, item) => sum + item.quantity, 0),
      row.items_total_pkr,
      row.delivery_fee_pkr ?? "",
      row.items_total_pkr + (row.delivery_fee_pkr ?? 0),
      row.customer_note ?? "",
      row.cancel_reason ?? "",
      when(row.delivered_at),
    ]),
  ]);
  const name = range ? `orders-${range.fromDay}-to-${range.toDay}` : `orders-${new Date().toISOString().slice(0, 10)}`;
  return new Response(csv, {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}.csv"`, "cache-control": "no-store" },
  });
}
