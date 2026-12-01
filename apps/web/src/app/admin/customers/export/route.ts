import { listCustomers, type Customer } from "@/analytics/queries";
import { requireAdmin } from "@/auth/admin";
import { toCsv } from "@/catalog/admin/product-csv";

const PAGE = 1_000;
const MAX_ROWS = 50_000;

export async function GET() {
  await requireAdmin();
  const customers: Customer[] = [];
  for (let offset = 0; offset < MAX_ROWS; offset += PAGE) {
    const result = await listCustomers("", PAGE, offset);
    if (!result.available) return new Response("Apply the database migration 202612020001_storefront.sql first.", { status: 503 });
    customers.push(...result.customers);
    if (result.customers.length < PAGE) break;
  }
  const csv = toCsv([
    ["name", "phone", "email", "city", "orders", "spent", "cancelled", "first_order", "last_order"],
    ...customers.map((customer) => [customer.name ?? "", customer.phone, customer.email ?? "", customer.city ?? "", customer.orders, customer.spentPkr, customer.cancelled, customer.firstOrderAt.slice(0, 10), customer.lastOrderAt.slice(0, 10)]),
  ]);
  return new Response(csv, {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="customers-${new Date().toISOString().slice(0, 10)}.csv"`, "cache-control": "no-store" },
  });
}
