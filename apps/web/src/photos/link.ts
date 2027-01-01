import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CONFIG_BUCKET, ensureConfigBucket, isNotFound } from "../shop/settings-store";

// The private link workers open to add photos (/photos/<key>). Whoever has it can add photos to products and undo
// their own, and note the size of a product's last piece (sizes.ts), nothing else. The owner makes a new one on the
// Products page, which stops the old one. Kept as a small private file next to the shop settings, so no migration is
// needed.
const OBJECT = "photo-link.json";
const CACHE_MS = 10_000;

let cache: { key: string | null; at: number } | undefined;

export async function readPhotoKey(client: SupabaseClient, options: { fresh?: boolean } = {}): Promise<string | null> {
  if (!options.fresh && cache && Date.now() - cache.at < CACHE_MS) return cache.key;
  const { data, error } = await client.storage.from(CONFIG_BUCKET).download(OBJECT);
  if (error && !isNotFound(error)) throw new Error(`Could not read the photo link: ${error.message}`);
  let key: string | null = null;
  try {
    const saved = data ? (JSON.parse(await data.text()) as { key?: unknown }) : null;
    if (typeof saved?.key === "string" && saved.key.length >= 20) key = saved.key;
  } catch {
    // An unreadable file means no link: the owner makes a new one.
  }
  cache = { key, at: Date.now() };
  return key;
}

export async function makePhotoKey(client: SupabaseClient): Promise<string> {
  const key = randomBytes(18).toString("base64url");
  await ensureConfigBucket(client);
  const { error } = await client.storage
    .from(CONFIG_BUCKET)
    .upload(OBJECT, new Blob([JSON.stringify({ key, madeAt: new Date().toISOString() })], { type: "application/json" }), { upsert: true, contentType: "application/json", cacheControl: "0" });
  if (error) throw new Error(`Could not save the photo link: ${error.message}`);
  cache = { key, at: Date.now() };
  return key;
}

export async function removePhotoKey(client: SupabaseClient): Promise<void> {
  const { error } = await client.storage.from(CONFIG_BUCKET).remove([OBJECT]);
  if (error) throw new Error(`Could not turn off the photo link: ${error.message}`);
  cache = { key: null, at: Date.now() };
}

export async function isPhotoKey(client: SupabaseClient, given: string | null | undefined): Promise<boolean> {
  if (!given) return false;
  const key = await readPhotoKey(client);
  if (!key) return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(given), digest(key));
}
