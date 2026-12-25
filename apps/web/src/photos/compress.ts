import sharp from "sharp";
import type { ProductImageMimeType } from "../catalog/admin/validation";
import { imageTypeOf } from "./pick";
import { PhotoError } from "./types";

// Every product photo goes through here before it is stored, whoever sends it: the workers' page, the admin or the
// import. A JPEG, because WhatsApp takes no WebP photos.

export const PHOTO_MAX_SIDE = 1_280;
export const PHOTO_TARGET_BYTES = 150_000;
// Tried in turn until the photo is small enough. A very busy one (checks, fine knitting) also gets smaller.
const STEPS = [
  { side: PHOTO_MAX_SIDE, quality: 74 },
  { side: PHOTO_MAX_SIDE, quality: 64 },
  { side: 1_080, quality: 62 },
  { side: 900, quality: 58 },
] as const;
// 60 megapixels: more than any phone sends, less than a picture made to fill the server's memory.
const MAX_PIXELS = 60_000_000;

export type CompressedPhoto = { bytes: Buffer; mimeType: ProductImageMimeType };

export async function compressPhoto(original: Uint8Array): Promise<CompressedPhoto> {
  if (!imageTypeOf(original)) throw new PhotoError("That file isn't a photo. Use a JPEG, PNG or WebP picture.");
  try {
    const photo = sharp(original, { limitInputPixels: MAX_PIXELS });
    const { format, width, height, exif } = await photo.metadata();
    // Small enough already, with no camera details (place, phone) inside: doing it again would only blur it.
    if (format === "jpeg" && !exif && Math.max(width, height) <= PHOTO_MAX_SIDE && original.length <= PHOTO_TARGET_BYTES) return { bytes: Buffer.from(original), mimeType: "image/jpeg" };
    let bytes: Buffer | undefined;
    for (const { side, quality } of STEPS) {
      bytes = await photo
        .clone()
        // Upright first: the camera's own turn mark is dropped with the rest of its details.
        .rotate()
        .resize(side, side, { fit: "inside", withoutEnlargement: true })
        .flatten({ background: "#fff" })
        .jpeg({ quality, mozjpeg: true })
        .toBuffer();
      if (bytes.length <= PHOTO_TARGET_BYTES) break;
    }
    return { bytes: bytes!, mimeType: "image/jpeg" };
  } catch (error) {
    console.error("Compressing a photo failed", error instanceof Error ? error.message : error);
    throw new PhotoError("That photo couldn't be read. Try another picture.");
  }
}
