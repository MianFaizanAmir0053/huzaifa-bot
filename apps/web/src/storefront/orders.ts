import "server-only";
import { createHash } from "node:crypto";
import { formatPrice } from "@/agent/compose";
import { isMissingSchema } from "@/catalog/repository";
import { getAppBaseUrl } from "@/config/env";
import { sendGatewayMessage } from "@/gateway/admin-client";
import { createSupabaseServiceClient, productImagePublicUrl } from "@/lib/supabase/service";
import { formatPhone, normalizePhone, type DeliveryPricing, type OrderStatus } from "@/orders/cart";
import { describeOrderError, mergeLines, type CheckoutDetails, type PaymentMethod } from "./checkout";
import { productHref, type CartLine } from "./types";

// Website orders. The database prices and checks them; customers reach theirs through a private, unguessable link.

export type PlaceResult = { ok: true; number: number; token: string; duplicate: boolean; totalPkr: number } | { ok: false; error: string; refreshCart: boolean };

export async function placeWebOrder(input: {
  lines: readonly CartLine[];
  details: CheckoutDetails;
  pricing: DeliveryPricing;
  expectedItemsTotalPkr: number;
  clientToken: string;
  clientHash: string | null;
}): Promise<PlaceResult> {
  const { details } = input;
  const { data, error } = await createSupabaseServiceClient()
    .rpc("place_web_order", {
      p_items: mergeLines(input.lines).map((line) => ({ product_id: line.productId, size: line.size, quantity: line.quantity })),
      p_customer_name: details.name,
      p_phone: details.phone,
      p_email: details.email,
      p_address: details.address,
      p_city: details.city,
      p_customer_note: details.note,
      p_payment_method: details.payment,
      p_delivery_fee_pkr: input.pricing.deliveryFeePkr,
      p_free_delivery_from_pkr: input.pricing.freeDeliveryFromPkr,
      p_expected_items_total_pkr: input.expectedItemsTotalPkr,
      p_client_token: input.clientToken,
      p_client_hash: input.clientHash,
    })
    .returns<{ order_number: number; access_token: string; items_total_pkr: number; delivery_fee_pkr: number | null; duplicate: boolean }[]>();
  if (error) {
    if (isMissingSchema(error)) {
      console.error("Online ordering needs migration 202612020001_storefront.sql");
      return { ok: false, error: "Online ordering isn't switched on yet. Please message us to order.", refreshCart: false };
    }
    const described = describeOrderError(error.message ?? "");
    if (error.code !== "P0001") console.error("Web order failed", { code: error.code, message: error.message });
    return { ok: false, error: described.text, refreshCart: described.refreshCart };
  }
  const row = Array.isArray(data) ? data[0] : undefined;
  if (!row) return { ok: false, error: describeOrderError("").text, refreshCart: false };
  return { ok: true, number: row.order_number, token: row.access_token, duplicate: row.duplicate, totalPkr: row.items_total_pkr + (row.delivery_fee_pkr ?? 0) };
}

// The address a request came from, salted and hashed: enough to slow down fake orders without keeping it.
export function clientHash(headers: Headers): string | null {
  const address = headers.get("x-real-ip") ?? headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const salt = process.env.GATEWAY_HMAC_SECRET;
  if (!address || !salt) return null;
  return createHash("sha256").update(`${salt}|${address}`).digest("hex").slice(0, 40);
}

// Tells the owner on WhatsApp. The order is already saved, so a gateway that's off only means no alert.
export async function alertOwner(order: { number: number; totalPkr: number; details: CheckoutDetails; itemCount: number }): Promise<void> {
  const owner = process.env.SUPPORT_WA_ID;
  if (!owner) return;
  const base = getAppBaseUrl();
  const text = [
    `🛍️ New website order #${order.number}`,
    `${order.details.name} · ${formatPhone(order.details.phone)} · ${order.details.city}`,
    `${order.itemCount} item${order.itemCount === 1 ? "" : "s"} · ${formatPrice(order.totalPkr)} · ${order.details.payment === "cod" ? "cash on delivery" : "bank transfer"}`,
    base ? `${base}/admin/orders` : "",
  ]
    .filter(Boolean)
    .join("\n");
  const result = await sendGatewayMessage(owner, text);
  if (!result.ok) console.warn("Owner alert for a website order wasn't sent", { order: order.number, reason: result.reason });
}

export type CustomerOrder = {
  number: number;
  status: OrderStatus;
  name: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  note: string | null;
  payment: PaymentMethod | null;
  itemsTotalPkr: number;
  deliveryFeePkr: number | null;
  cancelReason: string | null;
  // False until the packing migration is applied: the page then leaves out the Packed step.
  packing: boolean;
  trackingNumber: string | null;
  times: Partial<Record<"placed" | "confirmed" | "packed" | "shipped" | "delivered" | "cancelled", string>>;
  items: { name: string; sku: string; size: string; quantity: number; unitPricePkr: number; href: string | null; image: string | null }[];
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type OrderRow = {
  order_number: number;
  status: OrderStatus;
  customer_name: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  customer_note: string | null;
  payment_method: PaymentMethod | null;
  items_total_pkr: number;
  delivery_fee_pkr: number | null;
  cancel_reason: string | null;
  placed_at: string | null;
  confirmed_at: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
  cancelled_at: string | null;
  // Missing until the packing migration is applied.
  packed_at?: string | null;
  tracking_number?: string | null;
  order_items: {
    product_name: string;
    sku: string;
    size_label: string;
    quantity: number;
    unit_price_pkr: number;
    line_number: number;
    products: { status: string; product_images: { storage_path: string; sort_order: number }[] } | null;
  }[];
};

const ORDER_COLUMNS =
  "order_number, status, customer_name, phone, address, city, customer_note, payment_method, items_total_pkr, delivery_fee_pkr, cancel_reason, placed_at, confirmed_at, shipped_at, delivered_at, cancelled_at";
const PACKING_COLUMNS = ", packed_at, tracking_number";
const ITEM_COLUMNS = ", order_items(product_name, sku, size_label, quantity, unit_price_pkr, line_number, products(status, product_images(storage_path, sort_order)))";

export async function getCustomerOrder(token: string): Promise<CustomerOrder | null> {
  if (!UUID.test(token)) return null;
  const select = (columns: string) => createSupabaseServiceClient().from("orders").select(columns).eq("access_token", token).neq("status", "draft").maybeSingle<OrderRow>();
  let { data, error } = await select(ORDER_COLUMNS + PACKING_COLUMNS + ITEM_COLUMNS);
  // Before the packing migration the order still shows, without its packing time and tracking number.
  if (error && isMissingSchema(error)) ({ data, error } = await select(ORDER_COLUMNS + ITEM_COLUMNS));
  if (error) {
    if (isMissingSchema(error)) return null;
    throw new Error(`Could not load the order: ${error.message}`);
  }
  if (!data) return null;
  return {
    number: data.order_number,
    status: data.status,
    name: data.customer_name,
    phone: data.phone,
    address: data.address,
    city: data.city,
    note: data.customer_note,
    payment: data.payment_method,
    itemsTotalPkr: data.items_total_pkr,
    deliveryFeePkr: data.delivery_fee_pkr,
    cancelReason: data.cancel_reason,
    packing: data.packed_at !== undefined,
    trackingNumber: data.tracking_number ?? null,
    times: {
      placed: data.placed_at ?? undefined,
      confirmed: data.confirmed_at ?? undefined,
      packed: data.packed_at ?? undefined,
      shipped: data.shipped_at ?? undefined,
      delivered: data.delivered_at ?? undefined,
      cancelled: data.cancelled_at ?? undefined,
    },
    items: [...data.order_items]
      .sort((a, b) => a.line_number - b.line_number)
      .map((item) => {
        const cover = [...(item.products?.product_images ?? [])].sort((a, b) => a.sort_order - b.sort_order)[0];
        return {
          name: item.product_name,
          sku: item.sku,
          size: item.size_label,
          quantity: item.quantity,
          unitPricePkr: item.unit_price_pkr,
          href: item.products?.status === "active" ? productHref(item.sku) : null,
          image: cover ? productImagePublicUrl(cover.storage_path) : null,
        };
      }),
  };
}

// Order number plus the phone it was placed with; both must match.
export async function findOrderToken(orderNumber: string, rawPhone: string): Promise<string | null> {
  const number = orderNumber.replace(/[#\s]/g, "");
  const phone = normalizePhone(rawPhone);
  if (!/^\d{1,9}$/.test(number) || !phone) return null;
  const { data, error } = await createSupabaseServiceClient()
    .from("orders")
    .select("access_token")
    .eq("order_number", Number(number))
    .eq("phone", phone)
    .neq("status", "draft")
    .maybeSingle<{ access_token: string }>();
  if (error) {
    if (isMissingSchema(error)) return null;
    throw new Error(`Could not look up the order: ${error.message}`);
  }
  return data?.access_token ?? null;
}
