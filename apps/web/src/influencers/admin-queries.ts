import "server-only";
import { headers } from "next/headers";
import { isMissingSchema } from "@/catalog/repository";
import { getAppBaseUrl } from "@/config/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { formatPhone, type OrderStatus } from "@/orders/cart";
import { NO_STATS, type Influencer, type InfluencerStats } from "./links";

// The admin's view of influencers, read as the signed-in owner (RLS and influencer_stats check the admin).

const COLUMNS = "id, code, name, note, commission_percent, active, created_at, updated_at";

type Row = {
  id: string;
  code: string;
  name: string;
  note: string;
  commission_percent: number | string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
};

type StatsRow = {
  influencer_id: string;
  visits: number | string;
  orders: number | string;
  web_orders: number | string;
  sales_pkr: number | string;
  delivered_orders: number | string;
  delivered_sales_pkr: number | string;
  cancelled_orders: number | string;
};

function toInfluencer(row: Row): Influencer {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    note: row.note,
    // numeric comes back as a string from PostgREST.
    commissionPercent: row.commission_percent === null ? null : Number(row.commission_percent),
    active: row.active,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toStats(row: StatsRow): InfluencerStats {
  return {
    visits: Number(row.visits),
    orders: Number(row.orders),
    webOrders: Number(row.web_orders),
    salesPkr: Number(row.sales_pkr),
    deliveredOrders: Number(row.delivered_orders),
    deliveredSalesPkr: Number(row.delivered_sales_pkr),
    cancelledOrders: Number(row.cancelled_orders),
  };
}

export type Period = { from: Date | null; to: Date | null };

async function loadStats(period: Period, influencerId?: string): Promise<Map<string, InfluencerStats>> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .rpc("influencer_stats", { p_from: period.from?.toISOString() ?? null, p_to: period.to?.toISOString() ?? null, p_influencer_id: influencerId ?? null })
    .returns<StatsRow[]>();
  if (error) {
    if (isMissingSchema(error)) return new Map();
    throw new Error(`Could not load influencer numbers: ${error.message}`);
  }
  const rows: StatsRow[] = Array.isArray(data) ? data : [];
  return new Map(rows.map((row) => [row.influencer_id, toStats(row)]));
}

export type InfluencerWithStats = Influencer & { stats: InfluencerStats };

export async function listInfluencersWithStats(period: Period): Promise<{ ok: true; influencers: InfluencerWithStats[] } | { ok: false }> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("influencers").select(COLUMNS).order("created_at", { ascending: true }).limit(1000).returns<Row[]>();
  if (error) {
    if (isMissingSchema(error)) return { ok: false };
    throw new Error(`Could not load influencers: ${error.message}`);
  }
  const stats = data.length ? await loadStats(period) : new Map<string, InfluencerStats>();
  return { ok: true, influencers: data.map((row) => ({ ...toInfluencer(row), stats: stats.get(row.id) ?? NO_STATS })) };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function getInfluencerForAdmin(id: string): Promise<Influencer | null> {
  if (!UUID.test(id)) return null;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("influencers").select(COLUMNS).eq("id", id).maybeSingle<Row>();
  if (error) {
    if (isMissingSchema(error)) return null;
    throw new Error(`Could not load the influencer: ${error.message}`);
  }
  return data ? toInfluencer(data) : null;
}

export async function influencerStats(id: string, period: Period): Promise<InfluencerStats> {
  return (await loadStats(period, id)).get(id) ?? NO_STATS;
}

export type CreditedOrder = {
  id: string;
  number: number;
  status: OrderStatus;
  channel: "whatsapp" | "web";
  customer: string;
  itemsTotalPkr: number;
  placedAt: string | null;
};

export const CREDITED_ORDERS_SHOWN = 50;

export async function listCreditedOrders(influencerId: string): Promise<CreditedOrder[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("orders")
    .select("id, order_number, status, channel, customer_name, phone, items_total_pkr, placed_at")
    .eq("influencer_id", influencerId)
    .neq("status", "draft")
    .order("placed_at", { ascending: false, nullsFirst: false })
    .limit(CREDITED_ORDERS_SHOWN)
    .returns<{ id: string; order_number: number; status: OrderStatus; channel: "whatsapp" | "web"; customer_name: string | null; phone: string | null; items_total_pkr: number; placed_at: string | null }[]>();
  if (error) {
    if (isMissingSchema(error)) return [];
    throw new Error(`Could not load the influencer's orders: ${error.message}`);
  }
  return data.map((row) => ({
    id: row.id,
    number: row.order_number,
    status: row.status,
    channel: row.channel,
    customer: row.customer_name ?? (row.phone ? formatPhone(row.phone) : "Customer"),
    itemsTotalPkr: row.items_total_pkr,
    placedAt: row.placed_at,
  }));
}

export type InfluencerChoice = { id: string; name: string; code: string; active: boolean };

// For crediting an order by hand. Null until the influencers migration is applied, or when the list can't be read:
// the order page works without it.
export async function listInfluencerChoices(): Promise<InfluencerChoice[] | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("influencers").select("id, name, code, active").order("name").limit(1000).returns<InfluencerChoice[]>();
  if (error) {
    if (!isMissingSchema(error)) console.error("Could not load influencers for an order", { code: error.code, message: error.message });
    return null;
  }
  return data;
}

// Where the shop's links point: APP_BASE_URL when it is set, otherwise the address the admin is open on.
export async function storeOrigin(): Promise<string> {
  const base = getAppBaseUrl();
  if (base) return base;
  const list = await headers();
  const host = list.get("x-forwarded-host") ?? list.get("host") ?? "localhost:3000";
  const protocol = list.get("x-forwarded-proto") ?? (/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? "http" : "https");
  return `${protocol}://${host}`;
}
