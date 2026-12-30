import type { Language } from "@huzaifa/contracts";
import { sizeKey } from "../catalog/admin/validation";
import type { CatalogItem } from "../catalog/search";
import { aheadOf, forOrder, holdsPieces, isSetAside, ordersNamed, sizeIn } from "./holds";
import { formatPrice } from "../agent/compose";
import { formatPhone } from "../lib/phone";
import { courierCollects } from "./notes";
import { fullAddress, lineFor, needsSizeCheck, orderTotal, type SavedLine, type SavedOrder } from "./order";
import { ORDER_COLUMNS, orderFrom, type OrderRow } from "./store";
import { sizePicker } from "../storefront/sizes";

// An order as the admin shows it: with who it is from, where to write to them, and when each step was taken.
export type AdminOrder = SavedOrder & {
  createdAt: string;
  confirmedAt: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  // Null for an order that has no chat.
  conversationId: string | null;
  chatId: string | null;
  // The digits of the number they write from, or else of the one they gave for the courier.
  whatsapp: string | null;
  language: Language;
  // The name on the order, or else the one they gave before or have on WhatsApp.
  customer: string;
};

export const ADMIN_ORDER_COLUMNS = `${ORDER_COLUMNS}, conversation_id, created_at, cancelled_at, cancel_reason, contacts(whatsapp_chat_id, display_name, customer_name, phone_number, preferred_language)`;

type Contact = { whatsapp_chat_id: string; display_name: string | null; customer_name: string | null; phone_number: string | null; preferred_language: string | null };
export type AdminOrderRow = OrderRow & { conversation_id: string | null; created_at: string; cancelled_at: string | null; cancel_reason: string | null; contacts: Contact | null };

export function adminOrderFrom(row: AdminOrderRow): AdminOrder {
  const { contacts: contact } = row;
  const chatId = contact?.whatsapp_chat_id ?? null;
  const language = contact?.preferred_language;
  return {
    ...orderFrom(row),
    createdAt: row.created_at,
    confirmedAt: row.confirmed_at,
    shippedAt: row.shipped_at,
    deliveredAt: row.delivered_at,
    cancelledAt: row.cancelled_at,
    cancelReason: row.cancel_reason,
    conversationId: row.conversation_id,
    chatId,
    whatsapp: contact?.phone_number || (chatId?.endsWith("@c.us") ? chatId.slice(0, -"@c.us".length) : null) || row.phone,
    language: language === "en" || language === "ur" ? language : "roman_ur",
    customer: row.customer_name || contact?.customer_name || contact?.display_name || "Customer",
  };
}

const plusDelivery = (amountPkr: number, { deliveryFeePkr }: Pick<SavedOrder, "deliveryFeePkr">): string => `${formatPrice(amountPkr)}${deliveryFeePkr === null ? " plus delivery" : ""}`;
export const totalOf = (order: Pick<SavedOrder, "lines" | "deliveryFeePkr">): string => plusDelivery(orderTotal(order), order);
// What the courier has to collect for it.
export const collectedOf = (order: SavedOrder): string => plusDelivery(courierCollects(order), order);

// "BDG Hoodie (L), 2 × NY Cap"
export const piecesOf = (order: Pick<SavedOrder, "lines">): string => order.lines.map(({ name, size, quantity }) => `${quantity > 1 ? `${quantity} × ` : ""}${name}${size ? ` (${size})` : ""}`).join(", ");

// The team has taken it, so its parcel can be written on. Until then nobody has looked whether it is paid.
export const goesOut = ({ status }: Pick<SavedOrder, "status">): boolean => ["confirmed", "packed", "shipped", "delivered"].includes(status);

// For the courier's form or the label on the parcel.
export function parcelLabel(order: SavedOrder): string {
  const { name, phone } = order.details;
  const money = order.cod ? `Cash on delivery: ${collectedOf(order)}` : goesOut(order) ? "Paid" : "Not paid yet";
  return [name, phone && formatPhone(phone), fullAddress(order.details), `Order #${order.number}: ${piecesOf(order)}`, money].filter(Boolean).join("\n");
}

// WhatsApp with the message written already; the owner only has to send it.
export const whatsappLink = (order: Pick<AdminOrder, "whatsapp">, text: string): string | null => order.whatsapp && `https://wa.me/${order.whatsapp}?text=${encodeURIComponent(text)}`;

// What to look at before a piece is promised to them: that somebody else came first for it, that there is none, or that
// nobody has recorded its size. Null for a piece that is there. `product` as in otherSizes.
export function pieceHint(line: SavedLine, order: Pick<SavedOrder, "id" | "status" | "internalNote">, product: Pick<CatalogItem, "variants"> | undefined): string | null {
  if (!product?.variants.length) return "No longer in the catalog.";
  const size = sizeIn(forOrder(product, order.id).variants, line);
  if (!size) return "This size is no longer in the catalog.";
  const left = size.stockQty;
  if (left < line.quantity) {
    // One that has waited too long for its pieces to be kept (holds.ts) came before all the others.
    const ahead = holdsPieces(order) && !isSetAside(product, order.id) ? [] : aheadOf(product, line, order.id);
    return ahead.length ? `${ordersNamed(ahead).replace("o", "O")} came first for it.` : left ? `Only ${left} left by our records.` : "None left by our records.";
  }
  return needsSizeCheck({ size: line.size, variant: size.normalizedSize }) ? "Its size isn't recorded: please check the shelf." : null;
}

// A size that a piece can be had in instead. `check`: nobody has recorded it, so somebody has to look for it.
export type OtherSize = { size: string; variant: string; check: boolean };

// The other sizes there are for a piece, as many as they ordered. `product`: as the shop sells it, without what is set
// aside for orders; what is set aside for this one is its own.
export function otherSizes(line: SavedLine, orderId: string, product: CatalogItem, guide: string): OtherSize[] {
  if (line.size === null) return [];
  const own = forOrder(product, orderId);
  return (sizePicker(own, guide)?.choices ?? []).flatMap(({ label }) => {
    const other = sizeKey(label) === sizeKey(line.size!) ? null : lineFor(own, label, line.quantity, guide);
    return other && other.quantity === line.quantity ? [{ size: label, variant: other.variant, check: needsSizeCheck(other) }] : [];
  });
}
