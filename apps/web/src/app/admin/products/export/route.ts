import { requireAdmin } from "@/auth/admin";
import { productsCsv } from "@/catalog/admin/product-csv";
import { listProductsForExport } from "@/catalog/admin/queries";

// Every product as a CSV that the import page reads back.
export async function GET() {
  await requireAdmin();
  const csv = productsCsv(await listProductsForExport());
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="products-${new Date().toISOString().slice(0, 10)}.csv"`,
      "cache-control": "no-store",
    },
  });
}
