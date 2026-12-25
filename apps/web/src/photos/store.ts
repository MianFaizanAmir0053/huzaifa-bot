import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { contentAddressedImageName } from "../catalog/import/manifest";
import { compressPhoto } from "./compress";
import { PhotoError, type SavedPhoto } from "./types";

// Saving and undoing the workers' photos. Callers check the link's key first.

const BUCKET = "product-images";
const PAGE = 1_000;
const MAX_PER_PRODUCT = 12;
export const UNDO_MS = 60 * 60 * 1_000;

// product_images.ai_attributes also says where a picture came from. `sample`: a "photo coming soon" picture, which goes
// when a real photo comes. `from: worker`: added on the photo page, with the samples it replaced, for undo.
type Origin = { sample?: boolean; from?: string; replaced?: string[] };
type ImageRow = { id: string; storage_path: string; sort_order: number; created_at: string; ai_attributes: Origin | null };

const isSample = (image: Pick<ImageRow, "ai_attributes">) => image.ai_attributes?.sample === true;

// How many real photos each product has.
export async function countRealPhotos(client: SupabaseClient): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await client
      .from("product_images")
      .select("product_id, sample:ai_attributes->sample")
      .order("id")
      .range(from, from + PAGE - 1)
      .returns<{ product_id: string; sample: unknown }[]>();
    if (error) throw new Error(`Could not count photos: ${error.message}`);
    for (const image of data) if (image.sample !== true) counts.set(image.product_id, (counts.get(image.product_id) ?? 0) + 1);
    if (data.length < PAGE) return counts;
  }
}

async function readImages(client: SupabaseClient, productId: string): Promise<ImageRow[]> {
  const { data, error } = await client
    .from("product_images")
    .select("id, storage_path, sort_order, created_at, ai_attributes")
    .eq("product_id", productId)
    .order("sort_order")
    .order("id")
    .returns<ImageRow[]>();
  if (error) throw new Error(`Could not read the product's photos: ${error.message}`);
  return data;
}

export async function addPhoto(client: SupabaseClient, productId: string, original: Uint8Array): Promise<SavedPhoto> {
  const { bytes, mimeType } = await compressPhoto(original);
  const { data: product, error: productError } = await client.from("products").select("id").eq("id", productId).eq("status", "active").maybeSingle();
  if (productError) throw new Error(`Could not read the product: ${productError.message}`);
  if (!product) throw new PhotoError("That product isn't in the shop any more. Choose another one.");

  const images = await readImages(client, productId);
  const path = contentAddressedImageName(productId, createHash("sha256").update(bytes).digest("hex"), mimeType);
  // The same picture sent twice (a double tap, or a retry after the network dropped).
  const already = (rows: ImageRow[]) => rows.find((image) => image.storage_path === path);
  const before = already(images);
  if (before) return { imageId: before.id, added: false };
  if (images.filter((image) => !isSample(image)).length >= MAX_PER_PRODUCT) throw new PhotoError(`This product already has ${MAX_PER_PRODUCT} photos.`);

  const { error: uploadError } = await client.storage.from(BUCKET).upload(path, bytes, { contentType: mimeType, upsert: true, cacheControl: "31536000" });
  if (uploadError) throw new Error(`Could not store the photo: ${uploadError.message}`);

  const samples = images.filter(isSample);
  const origin: Origin = { from: "worker", ...(samples.length ? { replaced: samples.map((image) => image.storage_path) } : {}) };
  const { data: saved, error } = await client
    .from("product_images")
    .insert({ product_id: productId, storage_path: path, sort_order: Math.max(-1, ...images.map((image) => image.sort_order)) + 1, ai_attributes: origin })
    .select("id")
    .single<{ id: string }>();
  if (error) {
    const twin = error.code === "23505" ? already(await readImages(client, productId)) : undefined;
    if (twin) return { imageId: twin.id, added: false };
    await client.storage.from(BUCKET).remove([path]);
    throw new Error(`Could not save the photo: ${error.message}`);
  }
  // Only the row: the file stays, so undo can put the sample back.
  if (samples.length) {
    const { error: sampleError } = await client.from("product_images").delete().in("id", samples.map((image) => image.id));
    if (sampleError) console.error("Removing a sample picture failed", { productId, message: sampleError.message });
  }
  return { imageId: saved.id, added: true };
}

// Takes back photos added on the photo page within the hour, and puts the sample picture back if none is left.
export async function undoPhotos(client: SupabaseClient, productId: string, imageIds: readonly string[], now = Date.now()): Promise<number> {
  const images = await readImages(client, productId);
  const gone = images.filter((image) => imageIds.includes(image.id) && image.ai_attributes?.from === "worker" && now - Date.parse(image.created_at) < UNDO_MS);
  if (!gone.length) throw new PhotoError("That can't be undone any more. Ask the shop owner to remove the photo.");

  const { error } = await client.from("product_images").delete().in("id", gone.map((image) => image.id));
  if (error) throw new Error(`Could not undo: ${error.message}`);
  const { error: fileError } = await client.storage.from(BUCKET).remove(gone.map((image) => image.storage_path));
  if (fileError) console.error("Removing an undone photo's file failed", { productId, message: fileError.message });

  const replaced = [...new Set(gone.flatMap((image) => image.ai_attributes?.replaced ?? []))];
  if (!replaced.length) return gone.length;
  const left = images.filter((image) => !gone.includes(image));
  const heir = left.find((image) => image.ai_attributes?.from === "worker");
  const { error: restoreError } = left.length
    ? heir
      ? await client.from("product_images").update({ ai_attributes: { ...heir.ai_attributes, replaced } }).eq("id", heir.id)
      : { error: null }
    : await client.from("product_images").insert(replaced.map((path, index) => ({ product_id: productId, storage_path: path, sort_order: index, ai_attributes: { sample: true } })));
  if (restoreError) throw new Error(`Could not put the sample picture back: ${restoreError.message}`);
  return gone.length;
}
