import { loadStoreItems, toStoreProduct } from "@/storefront/catalog";

export const runtime = "nodejs";

// The saved-items page: the public details of the products a shopper saved on their device.
export async function GET(request: Request): Promise<Response> {
  const wanted = new Set((new URL(request.url).searchParams.get("skus") ?? "").slice(0, 8_000).split(",").map((sku) => sku.trim().toUpperCase()).filter(Boolean).slice(0, 100));
  try {
    const items = await loadStoreItems();
    return Response.json({ products: items.filter((item) => wanted.has(item.sku.toUpperCase())).map(toStoreProduct) }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("Saved items failed", error instanceof Error ? error.message : error);
    return Response.json({ error: "The shop is briefly unavailable." }, { status: 503 });
  }
}
