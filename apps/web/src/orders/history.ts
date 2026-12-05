import { formatPrice } from "../agent/compose";
import { formatPhone } from "./cart";

// How an order's history reads in the admin: what happened, who did it and what changed. The database writes the
// history (order_events, from a trigger on orders); this only words it.

export const PACKING_MIGRATION = "202612050004_order_packing_history.sql";

export type OrderEventActor = "admin" | "customer" | "system";
export type OrderEvent = { id: number; kind: string; actor: OrderEventActor; actorEmail: string | null; detail: Record<string, unknown>; at: string };
export type EventText = { title: string; by: string | null; lines: string[] };

const FIELDS: Record<string, string> = {
  customer_name: "Name",
  phone: "Phone",
  address: "Address",
  city: "City",
  email: "Email",
  customer_note: "Customer note",
  payment_method: "Payment",
  delivery_fee_pkr: "Delivery",
};

const PAYMENTS: Record<string, string> = { cod: "Cash on delivery", bank_transfer: "Bank transfer" };

// What the customer was told about.
const UPDATES: Record<string, string> = {
  confirmed: "order confirmed",
  packed: "order packed",
  shipped: "order on its way",
  delivered: "order delivered",
  cancelled: "order cancelled",
};

// Statuses that hold stock: cancelling from one of them puts the items back.
const STOCK_TAKEN = new Set(["confirmed", "packed", "shipped"]);
const LONGEST = 160;

const TIME = new Intl.DateTimeFormat("en-PK", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Karachi" });

export function formatEventTime(iso: string): string {
  return TIME.format(new Date(iso));
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.replace(/\s+/g, " ").trim() : null;
}

function clip(value: string): string {
  return value.length > LONGEST ? `${value.slice(0, LONGEST - 1)}…` : value;
}

function humanize(kind: string): string {
  const words = kind.replace(/_/g, " ").trim();
  return words ? `${words[0]!.toUpperCase()}${words.slice(1)}` : "Change";
}

// One order field as the owner reads it.
function fieldValue(field: string, value: unknown): string {
  if (field === "delivery_fee_pkr") {
    if (typeof value !== "number") return "to confirm";
    return value === 0 ? "free" : formatPrice(value);
  }
  const plain = text(value);
  if (!plain) return "none";
  if (field === "phone") return formatPhone(plain);
  if (field === "payment_method") return PAYMENTS[plain] ?? plain;
  return clip(plain);
}

function changedBy(event: OrderEvent): string | null {
  // Steps rebuilt from the order's times when the history began: who did them wasn't recorded.
  if (event.detail.from_times === true) return null;
  if (event.actor === "customer") return "Customer";
  if (event.actor === "admin") return event.actorEmail ?? "Admin";
  // The store credits website orders that came through an influencer's link.
  return event.kind === "credit" && text(event.detail.influencer_id) ? "Automatically, from their link" : "System";
}

export function describeOrderEvent(event: OrderEvent): EventText {
  const { detail } = event;
  const lines: string[] = [];
  let title: string;
  switch (event.kind) {
    case "placed":
      title = detail.channel === "web" ? "Placed on the online store" : "Placed on WhatsApp";
      break;
    case "confirmed":
      title = "Confirmed, items taken out of stock";
      break;
    case "packed":
      title = "Packed";
      break;
    case "shipped":
      title = "Shipped";
      break;
    case "delivered":
      title = "Delivered";
      break;
    case "cancelled": {
      title = "Cancelled";
      const reason = text(detail.reason);
      if (reason) lines.push(`Reason: ${clip(reason)}`);
      if (typeof detail.from === "string" && STOCK_TAKEN.has(detail.from)) lines.push("Its items went back into stock.");
      break;
    }
    case "details": {
      title = "Details changed";
      const changes = detail.changes && typeof detail.changes === "object" ? (detail.changes as Record<string, { from?: unknown; to?: unknown } | null>) : {};
      for (const [field, change] of Object.entries(changes)) {
        lines.push(`${FIELDS[field] ?? humanize(field)}: ${fieldValue(field, change?.from)} → ${fieldValue(field, change?.to)}`);
      }
      break;
    }
    case "note": {
      const note = text(detail.text);
      title = note ? "Internal note changed" : "Internal note cleared";
      if (note) lines.push(clip(note));
      break;
    }
    case "tracking": {
      const number = text(detail.number);
      title = number ? `Tracking number ${clip(number)}` : "Tracking number removed";
      break;
    }
    case "credit": {
      const name = text(detail.name);
      title = name ? `Credited to ${name}` : text(detail.influencer_id) ? "Credited to an influencer" : "Influencer credit removed";
      break;
    }
    case "customer_told": {
      const update = typeof detail.update === "string" ? (UPDATES[detail.update] ?? humanize(detail.update).toLowerCase()) : "an update";
      if (detail.sent === true) {
        title = `Customer told on WhatsApp: ${update}`;
      } else {
        title = `WhatsApp message not sent: ${update}`;
        const error = text(detail.error);
        if (error) lines.push(clip(error));
      }
      break;
    }
    default:
      title = humanize(event.kind);
  }
  return { title, by: changedBy(event), lines };
}

// Whether some steps were rebuilt from the order's times (orders placed before the history was kept).
export function hasRebuiltSteps(events: readonly OrderEvent[]): boolean {
  return events.some((event) => event.detail.from_times === true);
}
