import { PRODUCT_IMAGE_MAX_BYTES, PRODUCT_IMAGE_MIME_TYPES, type ProductImageMimeType } from "@/catalog/admin/validation";
import { attachProductImage, createProductImageUpload } from "../actions";

// Uploads one photo from the browser and adds it to the product. The error names the file.
export async function uploadProductImage(productId: string, file: File): Promise<{ ok: true; imageId: string } | { ok: false; error: string }> {
  const failed = (error: string) => ({ ok: false as const, error: `${file.name}: ${error}` });
  if (!PRODUCT_IMAGE_MIME_TYPES.includes(file.type as ProductImageMimeType)) return failed("use JPEG, PNG or WebP.");
  if (file.size > PRODUCT_IMAGE_MAX_BYTES) return failed("larger than 10 MB.");

  const grant = await createProductImageUpload(productId, file.type, file.size);
  if (!grant.ok) return failed(grant.error);

  // Bytes go browser → Supabase Storage directly, keeping them off the Vercel function body limit.
  const upload = await fetch(grant.signedUrl, {
    method: "PUT",
    headers: { "content-type": file.type, "x-upsert": "false", "cache-control": "max-age=31536000" },
    body: file,
  });
  if (!upload.ok) return failed(`upload failed (${upload.status}).`);

  const attached = await attachProductImage(productId, grant.objectPath);
  return attached.error || !attached.imageId ? failed(attached.error ?? "not saved") : { ok: true, imageId: attached.imageId };
}
