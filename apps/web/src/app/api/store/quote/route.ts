import { productImagePublicUrl } from "@/lib/supabase/service";
import { readLimitedBody } from "@/security/request-body";
import { getShop, loadStoreItems } from "@/storefront/catalog";
import { CartLinesSchema, quoteCart } from "@/storefront/checkout";

export const runtime = "nodejs";

// The shopper's bag as it stands right now: current prices, what's still available and the delivery charge.
export async function POST(request: Request): Promise<Response> {
  const read = await readLimitedBody(request, 16 * 1024);
  if (!read.ok) return read.response;
  let body: unknown;
  try {
    body = JSON.parse(read.body);
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const lines = CartLinesSchema.safeParse((body as { lines?: unknown } | null)?.lines);
  if (!lines.success) return Response.json({ error: "Invalid bag" }, { status: 400 });

  try {
    const [items, shop] = await Promise.all([loadStoreItems(), getShop()]);
    const quote = quoteCart({ lines: lines.data, items: new Map(items.map((item) => [item.id, item])), pricing: shop, imageUrl: productImagePublicUrl });
    return Response.json(quote, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("Bag quote failed", error instanceof Error ? error.message : error);
    return Response.json({ error: "The shop is briefly unavailable." }, { status: 503 });
  }
}
