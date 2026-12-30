import { requireAdmin } from "@/auth/admin";
import { karachiDay } from "@/analytics/ranges";
import { listAllOrders } from "@/orders/admin-queries";
import { ordersCsv } from "@/orders/csv";

// Every order as a CSV, also those that weren't paid.
export async function GET() {
  await requireAdmin();
  return new Response(ordersCsv(await listAllOrders()), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="orders-${karachiDay(new Date())}.csv"`,
      "cache-control": "no-store",
    },
  });
}
