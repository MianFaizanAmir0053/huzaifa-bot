import { PRODUCT_IMAGE_MIME_TYPES, type ProductImageMimeType } from "@/catalog/admin/validation";
import { shrinkPhoto } from "@/photos/shrink";
import { addProductImage } from "../actions";

// Shrinks one photo in the browser, then sends it to be compressed and added to the product. The error names the file.
export async function uploadProductImage(productId: string, file: File): Promise<{ ok: true; imageId: string } | { ok: false; error: string }> {
  const failed = (error: string) => ({ ok: false as const, error: `${file.name}: ${error}` });
  if (!PRODUCT_IMAGE_MIME_TYPES.includes(file.type as ProductImageMimeType)) return failed("use JPEG, PNG or WebP.");
  const small = await shrinkPhoto(file).catch(() => null);
  if (!small) return failed("this picture couldn't be read.");
  const added = await addProductImage(productId, new File([small], "photo.jpg", { type: small.type }));
  return added.error || !added.imageId ? failed(added.error ?? "not saved") : { ok: true, imageId: added.imageId };
}
