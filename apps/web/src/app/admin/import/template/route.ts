import { requireAdmin } from "@/auth/admin";
import { templateCsv } from "@/catalog/admin/product-csv";

export async function GET() {
  await requireAdmin();
  return new Response(templateCsv(), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="products-template.csv"', "cache-control": "no-store" },
  });
}
