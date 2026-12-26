import { z } from "zod";
import { afterCatalogChange } from "@/catalog/admin/catalog-data";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { isPhotoKey } from "@/photos/link";
import { listPhotoProducts } from "@/photos/list";
import { addPhoto, undoPhotos } from "@/photos/store";
import { MAX_PHOTOS_AT_ONCE, PHOTO_KEY_HEADER, PHOTO_MAX_BYTES, PICKS_PER_PAGE, PhotoError } from "@/photos/types";

export const runtime = "nodejs";

// The workers' photo page. Every call carries the private link's key. Photos come through here, not straight to
// storage, so a phone only needs to reach this site.

const refuse = (error: string, status: number) => Response.json({ error }, { status });

async function answer(request: Request, work: (params: URLSearchParams) => Promise<Response>): Promise<Response> {
  try {
    if (!(await isPhotoKey(createSupabaseServiceClient(), request.headers.get(PHOTO_KEY_HEADER)))) return refuse("This link doesn't work any more. Ask the shop owner for the new one.", 401);
    return await work(new URL(request.url).searchParams);
  } catch (error) {
    if (error instanceof PhotoError) return refuse(error.message, 422);
    console.error("Photo page request failed", error instanceof Error ? error.message : error);
    return refuse("Something went wrong. Try again.", 500);
  }
}

export async function GET(request: Request): Promise<Response> {
  return answer(request, async (params) => {
    const limit = Number(params.get("limit"));
    const picks = await listPhotoProducts((params.get("q") ?? "").slice(0, 100), Number.isInteger(limit) && limit > 0 ? limit : PICKS_PER_PAGE);
    return Response.json(picks, { headers: { "Cache-Control": "private, no-store" } });
  });
}

// The body is the photo itself.
export async function POST(request: Request): Promise<Response> {
  return answer(request, async (params) => {
    const product = z.uuid().safeParse(params.get("product"));
    if (!product.success) return refuse("Choose the product first.", 400);
    const tooBig = () => refuse("That photo is too big.", 413);
    if (Number(request.headers.get("content-length")) > PHOTO_MAX_BYTES) return tooBig();
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.length > PHOTO_MAX_BYTES) return tooBig();
    const saved = await addPhoto(createSupabaseServiceClient(), product.data, bytes);
    if (saved.added) afterCatalogChange([product.data]);
    return Response.json(saved);
  });
}

export async function DELETE(request: Request): Promise<Response> {
  return answer(request, async (params) => {
    const asked = z.object({ product: z.uuid(), images: z.array(z.uuid()).min(1).max(MAX_PHOTOS_AT_ONCE) }).safeParse({ product: params.get("product"), images: params.getAll("image") });
    if (!asked.success) return refuse("Nothing to undo.", 400);
    const removed = await undoPhotos(createSupabaseServiceClient(), asked.data.product, asked.data.images);
    afterCatalogChange([asked.data.product]);
    return Response.json({ removed });
  });
}
