import { z } from "zod";
import { afterCatalogChange } from "@/catalog/admin/catalog-data";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { answer, refuse } from "@/photos/answer";
import { listSizeProducts } from "@/photos/list";
import { noteSize, undoSize } from "@/photos/sizes";

export const runtime = "nodejs";

// The Sizes tab of the workers' page: notes which size the last piece of a product has, and undoes it.

export async function GET(request: Request): Promise<Response> {
  return answer(request, async () => Response.json({ products: await listSizeProducts() }, { headers: { "Cache-Control": "private, no-store" } }));
}

const askedFor = (params: URLSearchParams) => z.object({ product: z.uuid(), size: z.string() }).safeParse({ product: params.get("product"), size: params.get("size") });

export async function POST(request: Request): Promise<Response> {
  return answer(request, async (params) => {
    const asked = askedFor(params);
    if (!asked.success) return refuse("Choose the product and its size first.", 400);
    const size = await noteSize(createSupabaseServiceClient(), asked.data.product, asked.data.size);
    afterCatalogChange([asked.data.product]);
    return Response.json({ size });
  });
}

export async function DELETE(request: Request): Promise<Response> {
  return answer(request, async (params) => {
    const asked = askedFor(params);
    if (!asked.success) return refuse("Nothing to undo.", 400);
    await undoSize(createSupabaseServiceClient(), asked.data.product, asked.data.size);
    afterCatalogChange([asked.data.product]);
    return Response.json({ size: null });
  });
}
