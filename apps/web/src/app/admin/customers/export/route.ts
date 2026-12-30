import { customerRows } from "@/analytics/customers";
import { listCustomers } from "@/analytics/queries";
import { karachiDay } from "@/analytics/ranges";
import { requireAdmin } from "@/auth/admin";
import { toCsv } from "@/catalog/admin/product-csv";

// Every customer as a CSV, those who didn't buy included.
export async function GET() {
  await requireAdmin();
  return new Response(toCsv(customerRows(await listCustomers())), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="customers-${karachiDay(new Date())}.csv"`,
      "cache-control": "no-store",
    },
  });
}
