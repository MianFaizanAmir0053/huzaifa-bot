import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import { isMissingSchema } from "../catalog/repository";
import { reopenRestocked } from "../photos/sizes";
import { readPages } from "../lib/supabase/pages";
import type { ProductPlan, ShopProduct, TillItem } from "./drafts";
import type { PosReport } from "./report";

export const POS_MIGRATION = "202612260001_pos_items.sql";
// As much as sync_pos_items writes at most.
const MAX_STOCK = 999_999;

// The till has this code in stock, and no size on the website follows it. No price: the till has none.
export type UnmatchedPosItem = { code: string; name: string; till: number; price: number | null };
// The till's number and the website's: pieces, or rupees (null: the till has no price).
export type DifferingPosItem = { code: string; name: string; productId: string; till: number | null; website: number };

// What the website couldn't take over (pos_report). A list may name only some; its `count` is all of them.
export type PosReportLists = {
  // Every item the till has told us about.
  items: number;
  // `count` has the sold-out ones too; only those in stock are named.
  unmatched: { count: number; inStock: number; items: UnmatchedPosItem[] };
  stockDiffers: { count: number; items: DifferingPosItem[] };
  priceDiffers: { count: number; items: DifferingPosItem[] };
};

// What sync_pos_items answers. The lists name at most 50 items each.
export type PosSync = PosReportLists & {
  saved: number;
  // Not saved: a newer reading of these had already arrived.
  older: number;
  stockChanged: number;
  priceChanged: number;
};

export type SavedPosReport = { ok: true; sync: PosSync } | { ok: false; error: string };

export async function savePosReport(supabase: SupabaseClient, report: PosReport): Promise<SavedPosReport> {
  const { data, error } = await supabase.rpc("sync_pos_items", { p_read_at: report.readAt, p_items: report.items });
  if (error && isMissingSchema(error)) return { ok: false, error: `The till's stock needs the database migration ${POS_MIGRATION}. Apply it in Supabase first.` };
  if (error) throw new Error(`Could not save the till's report: ${error.message}`);
  const sync = data as PosSync;
  try {
    return { ok: true, sync: await withReopened(supabase, sync) };
  } catch (failure) {
    // The report itself is saved, and the next one tries this again.
    console.error("Products with new pieces kept the size of their last one", { error: failure });
    return { ok: true, sync };
  }
}

// A product whose last piece had its size noted has two sizes under one code, which the database doesn't touch while the
// till has pieces: it only says that the two differ. More pieces there than here means that new ones have come.
async function withReopened(supabase: SupabaseClient, sync: PosSync): Promise<PosSync> {
  const { count, items } = sync.stockDiffers;
  let all = items;
  // The answer names only the first ones.
  if (count > items.length) {
    const { data, error } = await supabase.rpc("pos_report", { p_limit: null });
    if (error) throw new Error(`Could not read which counts differ: ${error.message}`);
    all = (data as PosReportLists).stockDiffers.items;
  }
  const pieces = new Map(
    all.flatMap(({ productId, till, website }) => {
      const counted = Math.min(MAX_STOCK, Math.floor(till ?? 0));
      return website <= 1 && counted > website ? [[productId, counted] as const] : [];
    }),
  );
  if (!pieces.size) return sync;
  const reopened = await reopenRestocked(supabase, pieces);
  return {
    ...sync,
    stockChanged: sync.stockChanged + reopened.length,
    stockDiffers: { count: count - reopened.length, items: items.filter(({ productId }) => !reopened.includes(productId)) },
  };
}

// How the till's connection stands, for the admin. Not ready: the migration isn't applied.
export type PosState = { ready: false } | { ready: true; heardAt: string | null; changedAt: string | null; lists: PosReportLists };

// `listed`: how many items each list names (null: all of them). For a signed-in admin: nobody else may read these.
export async function readPosState(supabase: SupabaseClient, listed: number | null): Promise<PosState> {
  const [sync, report] = await Promise.all([
    supabase.from("pos_sync").select("heard_at, changed_at").maybeSingle<{ heard_at: string; changed_at: string | null }>(),
    supabase.rpc("pos_report", { p_limit: listed }),
  ]);
  const error = sync.error ?? report.error;
  if (error && isMissingSchema(error)) return { ready: false };
  if (error) throw new Error(`Could not read the till's state: ${error.message}`);
  return { ready: true, heardAt: sync.data?.heard_at ?? null, changedAt: sync.data?.changed_at ?? null, lists: report.data as PosReportLists };
}

// Just when the shop PC last reported. Null: never, or the migration isn't applied.
export async function readPosHeardAt(supabase: SupabaseClient): Promise<string | null> {
  const { data, error } = await supabase.from("pos_sync").select("heard_at").maybeSingle<{ heard_at: string }>();
  if (error && !isMissingSchema(error)) throw new Error(`Could not read when the till last reported: ${error.message}`);
  return data?.heard_at ?? null;
}

async function readAll<Row>(what: string, read: Parameters<typeof readPages<Row>>[0]): Promise<Row[]> {
  const { data, error } = await readPages(read);
  if (error) throw new Error(`Could not read ${what}: ${error.message}`);
  return data;
}

// Everything the till has, and every product with its sizes' codes: for a signed-in admin or the service role.
export const readTillItems = (supabase: SupabaseClient): Promise<TillItem[]> =>
  readAll("the till's items", (from, to) => supabase.from("pos_items").select("code, name, category, quantity, customer_price").order("code").range(from, to).returns<TillItem[]>());
export const readShopProducts = (supabase: SupabaseClient): Promise<ShopProduct[]> =>
  readAll("the products", (from, to) =>
    supabase.from("products").select("id, sku, category, status, product_variants(normalized_size, variant_sku)").order("id").range(from, to).returns<ShopProduct[]>(),
  );

// Products first, then their sizes. Cut off in between, the next plan finds products without any sizes and finishes them.
export async function saveProductPlan(supabase: SupabaseClient, { products, sizes }: ProductPlan): Promise<PostgrestError | null> {
  if (products.length) {
    const { error } = await supabase.from("products").insert(products);
    if (error) return error;
  }
  if (!sizes.length) return null;
  // A size that was typed in without a code is there already, and gets its code and stock.
  const { error } = await supabase.from("product_variants").upsert(sizes, { onConflict: "product_id,normalized_size" });
  return error;
}
