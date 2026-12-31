import "server-only";
import { PAGE_SIZE, type Page } from "../catalog/admin/product-list";
import type { CatalogItem } from "../catalog/search";
import { NEEDS_PERSON } from "@/conversations/admin-queries";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { loadShopSettings } from "@/shop/settings-store";
import { ADMIN_ORDER_COLUMNS, adminOrderFrom, otherSizes, pieceHint, type AdminOrder, type AdminOrderRow, type OtherSize } from "./admin-order";
import type { OrderEvent } from "./events";
import { isWithTheTeam, loadHolds, withoutHeld } from "./holds";
import type { OrderTab } from "./labels";
import { PROOF_FILTER, proofTimes } from "./notes";
import { HELD } from "./order";
import { parcelsBack } from "./store";
import { nameFilter, searchFilter } from "./search";

// Orders for the admin, read as the signed-in owner.

// The size has to be looked for before they can pay (order.ts, isHeld).
const HELD_FILTER = `summary_fingerprint.like."${HELD}*"`;
// Those that wait for the team: a payment or cash on delivery to agree to, also while the address is still missing.
const NEW = `status.eq.placed,and(status.eq.draft,${PROOF_FILTER}),and(status.eq.draft,${HELD_FILTER})`;
const TO_SEND = ["confirmed", "packed"];

// In an object, as a query that an async function returns by itself is sent at once.
async function ordersIn(tab: OrderTab, columns: string, options?: { count: "exact"; head?: boolean }) {
  const all = (await createSupabaseServerClient()).from("orders").select(columns, options);
  switch (tab) {
    case "new":
      return { query: all.or(NEW) };
    case "send":
      return { query: all.in("status", TO_SEND) };
    case "sent":
      return { query: all.eq("status", "shipped") };
    case "unpaid":
      return { query: all.eq("status", "draft").or(`internal_note.is.null,${PROOF_FILTER.replace(".like.", ".not.like.")}`).or(`summary_fingerprint.is.null,${HELD_FILTER.replace(".like.", ".not.like.")}`) };
    case "delivered":
    case "cancelled":
      return { query: all.eq("status", tab) };
    case "all":
      return { query: all };
  }
}

// What waits is shown in the order it came in, the rest with the newest first.
const isWaiting = (tab: OrderTab): boolean => tab === "new" || tab === "send";

// The customers with orders who are called so in WhatsApp. A request has room for this many of them; a search that finds
// more is too short to be of use anyway.
const MOST_NAMED = 100;
async function customersNamed(q: string): Promise<string[]> {
  const filter = nameFilter(q);
  if (!filter) return [];
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("contacts").select("id, orders!inner(id)").or(filter).limit(1, { referencedTable: "orders" }).limit(MOST_NAMED).returns<{ id: string }[]>();
  if (error) console.error("The customers couldn't be searched by name", { code: error.code, message: error.message });
  return (data ?? []).map(({ id }) => id);
}

export async function listOrders(tab: OrderTab, { q = "", page = 1 }: { q?: string; page?: number } = {}): Promise<Page<AdminOrder>> {
  const filter = searchFilter(q, await customersNamed(q));
  const read = async (number: number) => {
    const { query } = await ordersIn(tab, ADMIN_ORDER_COLUMNS, { count: "exact" });
    const start = (number - 1) * PAGE_SIZE;
    return (filter ? query.or(filter) : query).order("order_number", { ascending: isWaiting(tab) }).range(start, start + PAGE_SIZE - 1).returns<AdminOrderRow[]>();
  };
  let current = page;
  let { data, count, error } = await read(current);
  if (error?.code === "PGRST103") {
    // Past the end: the list got shorter since the link was made.
    current = 1;
    ({ data, count, error } = await read(current));
  }
  if (error) throw new Error(`Could not load orders: ${error.message}`);
  // The last page may just have become empty.
  if (current > 1 && !data?.length) {
    current = 1;
    ({ data, count, error } = await read(current));
    if (error) throw new Error(`Could not load orders: ${error.message}`);
  }
  const items = (data ?? []).map(adminOrderFrom);
  const total = count ?? items.length;
  const from = items.length ? (current - 1) * PAGE_SIZE + 1 : 0;
  return { items, page: current, pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)), total, from, to: from ? from + items.length - 1 : 0 };
}

// PostgREST answers with at most 1,000 rows at a time.
export async function listAllOrders(): Promise<AdminOrder[]> {
  const supabase = await createSupabaseServerClient();
  const orders: AdminOrder[] = [];
  for (let start = 0; ; start += 1_000) {
    const { data, error } = await supabase.from("orders").select(ADMIN_ORDER_COLUMNS).order("order_number", { ascending: false }).range(start, start + 999).returns<AdminOrderRow[]>();
    if (error) throw new Error(`Could not load orders: ${error.message}`);
    orders.push(...data.map(adminOrderFrom));
    if (data.length < 1_000) return orders;
  }
}

async function countIn(tab: OrderTab): Promise<number> {
  const { query } = await ordersIn(tab, "id", { count: "exact", head: true });
  const { count, error } = await query;
  if (error) throw new Error(`Could not count orders: ${error.message || error.code}`);
  return count ?? 0;
}

// `chats`: how many customers with a new order aren't waiting for a person anyway (conversations/admin-queries.ts,
// countNeedingHuman), for a number that counts everybody once.
export async function countWaitingOrders(): Promise<{ new: number; send: number; chats: number }> {
  const [{ query }, send] = await Promise.all([ordersIn("new", "conversation_id, conversations(state)", { count: "exact" }), countIn("send")]);
  const { data, count, error } = await query.returns<{ conversation_id: string; conversations: { state: string } | null }[]>();
  if (error) throw new Error(`Could not count orders: ${error.message || error.code}`);
  const chats = new Set(data.flatMap((order) => (NEEDS_PERSON.includes(order.conversations?.state ?? "") ? [] : [order.conversation_id])));
  return { new: count ?? data.length, send, chats: chats.size };
}

export async function getOrder(orderId: string): Promise<AdminOrder | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("orders").select(ADMIN_ORDER_COLUMNS).eq("id", orderId).maybeSingle<AdminOrderRow>();
  // An address that isn't an order's.
  if (error?.code === "22P02") return null;
  if (error) throw new Error(`Could not load the order: ${error.message}`);
  return data && adminOrderFrom(data);
}

// Their orders with cash on delivery whose parcels came back, while this one can still be stopped. Empty when nobody can
// tell: the order is shown all the same.
export async function returnsBefore(order: AdminOrder): Promise<number[]> {
  if (!order.cod || !(order.status === "draft" || isWithTheTeam(order))) return [];
  try {
    return await parcelsBack(await createSupabaseServerClient(), order.details.phone, order.conversationId, order.id);
  } catch (error) {
    console.error("Parcels that came back couldn't be read", { orderId: order.id, error });
    return [];
  }
}

// The orders of one chat, the newest first.
export async function listConversationOrders(conversationId: string): Promise<AdminOrder[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("orders").select(ADMIN_ORDER_COLUMNS).eq("conversation_id", conversationId).order("order_number", { ascending: false }).limit(10).returns<AdminOrderRow[]>();
  if (error) throw new Error(`Could not load the chat's orders: ${error.message}`);
  return data.map(adminOrderFrom);
}

// Empty when it can't be read: the order knows when each step was taken anyway.
export async function listOrderEvents(orderId: string): Promise<OrderEvent[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("order_events").select("kind, detail, created_at").eq("order_id", orderId).order("created_at").limit(200).returns<{ kind: string; detail: Record<string, unknown> | null; created_at: string }[]>();
  if (error) console.error("An order's history couldn't be read", { orderId, code: error.code, message: error.message });
  return (data ?? []).map((row) => ({ kind: row.kind, detail: row.detail ?? {}, at: row.created_at }));
}

type ProductRow = {
  id: string;
  sku: string;
  name: string;
  description: string;
  category: string;
  color: string | null;
  material: string | null;
  style_tags: string[] | null;
  aliases: string[] | null;
  price_pkr: number;
  created_at: string;
  product_variants: { size_label: string; normalized_size: string; stock_qty: number }[];
};

// What to look at before a piece is promised to them, and the other sizes there are for it.
export type Piece = { hint: string | null; sizes: OtherSize[] };

// In the order of the lines. Nothing once the parcel is out. While an order is open in the chat, they change its sizes
// there.
export async function loadPieces(order: AdminOrder, now = new Date()): Promise<Piece[]> {
  const nothing = order.lines.map((): Piece => ({ hint: null, sizes: [] }));
  const ids = [...new Set(order.lines.map((line) => line.productId).filter(Boolean))];
  if (!(order.status === "draft" || isWithTheTeam(order)) || !ids.length) return nothing;
  const supabase = await createSupabaseServerClient();
  const [{ data, error }, holds, guide] = await Promise.all([
    supabase
      .from("products")
      .select("id, sku, name, description, category, color, material, style_tags, aliases, price_pkr, created_at, product_variants(size_label, normalized_size, stock_qty)")
      .in("id", ids)
      .returns<ProductRow[]>(),
    loadHolds(supabase, now),
    loadShopSettings(createSupabaseServiceClient()).then((shop) => shop.storefront.sizeGuide, () => ""),
  ]);
  if (error) {
    console.error("The stock of an order's pieces couldn't be read", { orderId: order.id, code: error.code, message: error.message });
    return nothing;
  }
  const products = data.map((row): CatalogItem => ({
    id: row.id,
    sku: row.sku,
    name: row.name,
    description: row.description,
    category: row.category,
    color: row.color,
    material: row.material,
    styleTags: row.style_tags ?? [],
    aliases: row.aliases ?? [],
    pricePkr: row.price_pkr,
    createdAt: row.created_at,
    variants: withoutHeld(row.id, row.product_variants.map((variant) => ({ size: variant.size_label, normalizedSize: variant.normalized_size, stockQty: variant.stock_qty })), holds),
    imagePaths: [],
    aiText: "",
  }));
  return order.lines.map((line) => {
    const product = products.find(({ id }) => id === line.productId);
    return { hint: pieceHint(line, order, product), sizes: product && order.status !== "draft" ? otherSizes(line, order.id, product, guide) : [] };
  });
}

const MINUTE = 60_000;

// The pictures that came as payment screenshots. The order only knows when that was, so these are the pictures of its
// chat from around then. They are private: the links last ten minutes.
export async function paymentPictures(order: AdminOrder): Promise<{ url: string; at: string }[]> {
  const times = proofTimes(order, { failed: true });
  if (!order.conversationId || !times.length) return [];
  const isNear = (at: string) => times.some((time) => Date.parse(at) >= time - 3 * MINUTE && Date.parse(at) <= time + 2 * MINUTE);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("messages")
    .select("media_path, created_at")
    .eq("conversation_id", order.conversationId)
    .eq("direction", "inbound")
    .not("media_path", "is", null)
    .gte("created_at", new Date(Math.min(...times) - 3 * MINUTE).toISOString())
    .lte("created_at", new Date(Math.max(...times) + 2 * MINUTE).toISOString())
    .order("created_at")
    .limit(100)
    .returns<{ media_path: string; created_at: string }[]>();
  if (error) console.error("The payment pictures of an order couldn't be read", { orderId: order.id, code: error.code, message: error.message });
  const pictures = (data ?? []).filter((message) => isNear(message.created_at));
  if (!pictures.length) return [];
  const { data: links } = await createSupabaseServiceClient().storage.from("inbound-media").createSignedUrls(pictures.map((message) => message.media_path), 600);
  return pictures.flatMap((message) => {
    const url = links?.find((link) => link.path === message.media_path)?.signedUrl;
    return url ? [{ url, at: message.created_at }] : [];
  });
}
