import type { SupabaseClient } from "@supabase/supabase-js";
import { isUnknownSize } from "../catalog/admin/validation";
import { codeKey } from "../catalog/codes";
import { hasProof, isPaidWith, withNoted } from "./notes";
import { fromRow, HELD, ON_DELIVERY, toRows, type OrderDetails, type OrderLine, type OrderStatus, type SavedOrder } from "./order";

// Orders made in the chat, in the database (supabase/migrations/202609290003_orders.sql). One is open per chat, as a
// draft, until its payment screenshot comes in; nothing is ever deleted.

export type Draft = {
  lines: readonly OrderLine[];
  details: OrderDetails;
  deliveryFeePkr: number | null;
  // They want to pay the courier.
  cod: boolean;
};

export type ChatOrders = {
  open: SavedOrder | null;
  // All before it, the newest first, whatever became of them.
  earlier: SavedOrder[];
};

export interface OrderStore {
  load(conversationId: string): Promise<ChatOrders>;
  // Creates the chat's open order, or changes the one it had when the message came. It then has no fingerprint: nobody
  // has told them this total yet. Null when the team has taken or cancelled that one since.
  save(conversationId: string, draft: Draft, openId: string | null): Promise<SavedOrder | null>;
  // They were sent the order's total, and with it the accounts.
  tell(orderId: string, fingerprint: string): Promise<void>;
  // Both false when it isn't open any more.
  place(orderId: string, payment: "bank_transfer" | "cod", note: string): Promise<boolean>;
  cancel(orderId: string, reason: string): Promise<boolean>;
  // Here and in `place`, what the team has written in the note since it was read stays.
  setNote(orderId: string, note: string): Promise<void>;
  // The numbers of all other orders, of any customer, that were paid with this transaction ID.
  paidWith(reference: string, orderId: string): Promise<number[]>;
  // The open orders of other customers who have the accounts, and no payment shown yet, for one of these pieces.
  aboutToPay(lines: readonly OrderLine[], orderId: string): Promise<number[]>;
  // The orders with cash on delivery whose parcels came back from this chat, or from this phone number.
  cameBack(phone: string | null, conversationId: string, orderId: string): Promise<number[]>;
}

// For the bot and for the admin, each with its own rights.
export async function parcelsBack(client: SupabaseClient, phone: string | null, conversationId: string | null, orderId: string): Promise<number[]> {
  const theirs = [...(conversationId ? [`conversation_id.eq.${conversationId}`] : []), ...(phone && /^\d+$/.test(phone) ? [`phone.eq.${phone}`] : [])];
  if (!theirs.length) return [];
  const { data, error } = await client
    .from("orders")
    .select("order_number")
    .eq("status", "cancelled")
    .eq("payment_method", "cod")
    .not("shipped_at", "is", null)
    .neq("id", orderId)
    .or(theirs.join(","))
    .order("order_number")
    .limit(20)
    .returns<{ order_number: number }[]>();
  if (error) throw error;
  return data.map((row) => row.order_number);
}

export const ORDER_COLUMNS =
  "id, order_number, status, customer_name, phone, address, city, customer_note, delivery_fee_pkr, summary_fingerprint, internal_note, payment_method, placed_at, confirmed_at, packed_at, shipped_at, delivered_at, tracking_number, created_at, updated_at, order_items(product_id, product_name, sku, size_label, normalized_size, quantity, unit_price_pkr, line_number)";

export type OrderRow = {
  id: string;
  order_number: number;
  status: OrderStatus;
  customer_name: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  customer_note: string | null;
  delivery_fee_pkr: number | null;
  summary_fingerprint: string | null;
  internal_note: string | null;
  payment_method: string | null;
  placed_at: string | null;
  confirmed_at: string | null;
  packed_at: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
  tracking_number: string | null;
  created_at: string;
  updated_at: string;
  order_items: { product_id: string | null; product_name: string; sku: string; size_label: string; normalized_size: string; quantity: number; unit_price_pkr: number; line_number: number }[];
};

export function orderFrom(row: OrderRow): SavedOrder {
  return {
    id: row.id,
    number: row.order_number,
    status: row.status,
    lines: [...row.order_items]
      .sort((a, b) => a.line_number - b.line_number)
      .flatMap((item) =>
        fromRow({ productId: item.product_id ?? "", variant: item.normalized_size, quantity: item.quantity, label: item.size_label }).map((line) => ({ ...line, name: item.product_name, sku: item.sku, pricePkr: item.unit_price_pkr })),
      ),
    details: { name: row.customer_name, phone: row.phone, address: row.address, city: row.city, note: row.customer_note },
    deliveryFeePkr: row.delivery_fee_pkr,
    fingerprint: row.summary_fingerprint,
    cod: row.payment_method === "cod",
    internalNote: row.internal_note,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    placedAt: row.placed_at,
    movedAt: row.delivered_at ?? row.shipped_at ?? row.packed_at ?? row.confirmed_at,
    tracking: row.tracking_number,
  };
}

const MAX_REASON = 300;
// After so long an order that nobody paid is left behind (desk.ts, OPEN_FOR_MS).
const ABOUT_TO_PAY_MS = 7 * 24 * 60 * 60_000;

// The order itself is saved by then: a request that got lost is worth another try.
async function twice<T extends { error: unknown }>(request: () => PromiseLike<T>): Promise<T> {
  const first = await request();
  const result = first.error ? await request() : first;
  if (result.error) throw result.error;
  return result;
}

export class SupabaseOrderStore implements OrderStore {
  constructor(private readonly client: SupabaseClient) {}

  async load(conversationId: string): Promise<ChatOrders> {
    const { data, error } = await this.client.from("orders").select(ORDER_COLUMNS).eq("conversation_id", conversationId).order("created_at", { ascending: false }).limit(10).returns<OrderRow[]>();
    if (error) throw error;
    const orders = (data ?? []).map(orderFrom);
    const open = orders.find((order) => order.status === "draft") ?? null;
    return { open, earlier: orders.filter((order) => order !== open) };
  }

  async save(conversationId: string, draft: Draft, openId: string | null): Promise<SavedOrder | null> {
    if (openId) {
      const { data: open, error: unread } = await this.client.from("orders").select("status").eq("id", openId).maybeSingle<{ status: OrderStatus }>();
      if (unread) throw unread;
      if (open?.status !== "draft") return null;
    }
    const rows = toRows(draft.lines);
    const { details } = draft;
    // One transaction: it copies names, codes and prices from the catalog itself.
    const { data, error } = await this.client
      .rpc("save_order_draft", {
        p_conversation_id: conversationId,
        p_items: rows.map(({ productId, variant, quantity }) => ({ product_id: productId, size: variant, quantity })),
        p_customer_name: details.name,
        p_phone: details.phone,
        p_address: details.address,
        p_city: details.city,
        p_customer_note: details.note,
        p_delivery_fee_pkr: draft.deliveryFeePkr,
        p_summary_fingerprint: null,
      })
      .single<{ order_id: string }>();
    if (error) throw error;
    const orderId = data.order_id;
    if (openId && orderId !== openId) {
      // It was taken in this very moment, and the function has opened another one.
      await twice(() => this.client.from("orders").update({ status: "cancelled", cancelled_at: new Date().toISOString(), cancel_reason: "Opened twice by mistake" }).eq("id", orderId).eq("status", "draft"));
      return null;
    }
    // The size they asked for, where the catalog only says "Ask us".
    await Promise.all([
      ...rows
        .filter(({ label, variant }) => label !== null && isUnknownSize(variant))
        .map(({ productId, variant, label }) => twice(() => this.client.from("order_items").update({ size_label: label }).eq("order_id", orderId).eq("product_id", productId).eq("normalized_size", variant))),
      twice(() => this.client.from("orders").update({ payment_method: draft.cod ? "cod" : null }).eq("id", orderId)),
    ]);
    const saved = await twice(() => this.client.from("orders").select(ORDER_COLUMNS).eq("id", orderId).single<OrderRow>());
    return orderFrom(saved.data!);
  }

  async tell(orderId: string, fingerprint: string): Promise<void> {
    const { error } = await this.client.from("orders").update({ summary_fingerprint: fingerprint }).eq("id", orderId).eq("status", "draft");
    if (error) throw error;
  }

  async place(orderId: string, payment: "bank_transfer" | "cod", note: string): Promise<boolean> {
    return this.note(orderId, note, { status: "placed", placed_at: new Date().toISOString(), payment_method: payment }, "draft");
  }

  async cancel(orderId: string, reason: string): Promise<boolean> {
    const { data, error } = await this.client.from("orders").update({ status: "cancelled", cancelled_at: new Date().toISOString(), cancel_reason: reason.slice(0, MAX_REASON) }).eq("id", orderId).eq("status", "draft").select("id");
    if (error) throw error;
    return data.length > 0;
  }

  async setNote(orderId: string, note: string): Promise<void> {
    await this.note(orderId, note);
  }

  async paidWith(reference: string, orderId: string): Promise<number[]> {
    // With anything between its characters. The pattern finds too many at worst: which have this very ID is looked at here.
    const pattern = `%ref %${[...codeKey(reference)].join("%")}%`;
    const { data, error } = await this.client.from("orders").select("order_number, internal_note").ilike("internal_note", pattern).neq("id", orderId).order("order_number").limit(50).returns<{ order_number: number; internal_note: string }[]>();
    if (error) throw error;
    return data.filter((row) => isPaidWith({ internalNote: row.internal_note }, reference)).map((row) => row.order_number);
  }

  async aboutToPay(lines: readonly OrderLine[], orderId: string): Promise<number[]> {
    const { data, error } = await this.client
      .from("orders")
      .select("order_number, internal_note, order_items!inner(product_id, normalized_size)")
      .eq("status", "draft")
      .neq("id", orderId)
      .not("summary_fingerprint", "is", null)
      .not("summary_fingerprint", "like", `${HELD}%`)
      .not("summary_fingerprint", "like", `${ON_DELIVERY}%`)
      .gte("updated_at", new Date(Date.now() - ABOUT_TO_PAY_MS).toISOString())
      .in("order_items.product_id", [...new Set(lines.map(({ productId }) => productId))])
      .order("order_number")
      .limit(50)
      .returns<{ order_number: number; internal_note: string | null; order_items: { product_id: string; normalized_size: string }[] }[]>();
    if (error) throw error;
    return data.filter((row) => !hasProof({ internalNote: row.internal_note }) && row.order_items.some((item) => lines.some(({ productId, variant }) => productId === item.product_id && variant === item.normalized_size))).map((row) => row.order_number);
  }

  cameBack(phone: string | null, conversationId: string, orderId: string): Promise<number[]> {
    return parcelsBack(this.client, phone, conversationId, orderId);
  }

  // Adds what is new in the note to the one in the table, unless that changes in the same moment: then once more.
  private async note(orderId: string, note: string, values: Record<string, unknown> = {}, from?: OrderStatus): Promise<boolean> {
    for (let tries = 0; tries < 4; tries++) {
      const { data: now, error: unread } = await this.client.from("orders").select("status, internal_note, updated_at").eq("id", orderId).maybeSingle<{ status: OrderStatus; internal_note: string | null; updated_at: string }>();
      if (unread) throw unread;
      if (!now || (from && now.status !== from)) return false;
      const internalNote = withNoted({ internalNote: now.internal_note }, { internalNote: note });
      const { data, error } = await this.client.from("orders").update({ ...values, internal_note: internalNote || null }).eq("id", orderId).eq("updated_at", now.updated_at).select("id");
      if (error) throw error;
      if (data.length) return true;
    }
    throw new Error("The order kept changing while its note was saved");
  }
}
