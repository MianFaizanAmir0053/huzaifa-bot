import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissingSchema } from "../catalog/repository";
import type { TillItem } from "./drafts";
import type { PosReport } from "./report";

export const POS_MIGRATION = "202612260001_pos_items.sql";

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
  return { ok: true, sync: data as PosSync };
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

// PostgREST answers at most 1,000 rows per request, and the shop has more items than that.
const PAGE = 1_000;

// Everything the till has, for a signed-in admin.
export async function readTillItems(supabase: SupabaseClient): Promise<TillItem[]> {
  const items: TillItem[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from("pos_items").select("code, name, category, quantity, customer_price").order("code").range(from, from + PAGE - 1).returns<TillItem[]>();
    if (error) throw new Error(`Could not read the till's items: ${error.message}`);
    items.push(...data);
    if (data.length < PAGE) return items;
  }
}
