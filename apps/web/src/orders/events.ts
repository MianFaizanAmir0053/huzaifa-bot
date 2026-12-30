import { formatPrice } from "../agent/compose";
import { formatPhone } from "../lib/phone";
import type { AdminOrder } from "./admin-order";
import { receipts, settlements } from "./notes";

// What happened to an order, for its page in the admin. The order itself knows when each step was taken. The history that
// the database keeps (order_events, written by a trigger on orders) adds what was changed and what the customer was told.

export type OrderEvent = { kind: string; detail: Record<string, unknown>; at: string };
export type Happened = { at: string; title: string; lines: string[] };

const FIELDS: Record<string, string> = { customer_name: "Name", phone: "Phone", address: "Address", city: "City", customer_note: "Their note", payment_method: "Payment", delivery_fee_pkr: "Delivery" };
const PAYMENTS: Record<string, string> = { cod: "cash on delivery", bank_transfer: "bank transfer" };
const TOLD: Record<string, string> = { billed: "your account numbers", changed: "the new size", confirmed: "what happens next", shipped: "it's on its way", delivered: "it was delivered", cancelled: "it was cancelled" };
const LONGEST = 160;

function shown(field: string, value: unknown): string {
  if (field === "delivery_fee_pkr") return typeof value === "number" ? (value === 0 ? "free" : formatPrice(value)) : "not set";
  const text = typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
  if (!text) return "none";
  if (field === "phone") return formatPhone(text);
  if (field === "payment_method") return PAYMENTS[text] ?? text;
  return text.length > LONGEST ? `${text.slice(0, LONGEST - 1)}…` : text;
}

const words = (value: unknown): string[] => (typeof value === "string" && value.trim() ? [value.trim()] : []);
// The order's own time and the history's come from two clocks.
const sameMoment = (one: string, other: string | null): boolean => other !== null && Math.abs(Date.parse(one) - Date.parse(other)) < 60_000;

function describe({ kind, detail, at }: OrderEvent, order: AdminOrder): Happened | null {
  switch (kind) {
    case "details": {
      const changes = Object.entries((detail.changes ?? {}) as Record<string, { from?: unknown; to?: unknown }>).filter(([field]) => FIELDS[field]);
      return changes.length ? { at, title: "Details changed", lines: changes.map(([field, { from, to }]) => `${FIELDS[field]}: ${shown(field, from)} → ${shown(field, to)}`) } : null;
    }
    case "tracking": {
      const [number] = words(detail.number);
      return { at, title: number ? "Courier and tracking ID" : "Tracking ID removed", lines: number ? [number] : [] };
    }
    case "customer_told": {
      const what = TOLD[String(detail.update)] ?? "an update";
      if (detail.sent === true) return { at, title: `Told on WhatsApp: ${what}`, lines: [] };
      const why = words(detail.error);
      // The gateway's answer when nobody knows whether it has arrived (gateway/admin-client.ts, "unsure").
      return { at, title: `${why[0]?.includes("may or may not") ? "Perhaps" : "Not"} told on WhatsApp: ${what}`, lines: why };
    }
    // Cancelled, and then taken up again.
    case "cancelled":
      return sameMoment(at, order.cancelledAt) ? null : { at, title: "Cancelled", lines: words(detail.reason) };
    default:
      return null;
  }
}

// The oldest first.
export function historyOf(order: AdminOrder, events: readonly OrderEvent[]): Happened[] {
  const step = (at: string | null, title: string, lines: string[] = []): Happened[] => (at ? [{ at, title, lines }] : []);
  // The team's own lines in the note know the minute.
  const looks = receipts(order).map(({ at, amountPkr }) => ({ at: new Date(at).toISOString(), amountPkr }));
  const first = looks.find(({ at }) => sameMoment(at, order.confirmedAt));
  return [
    ...step(order.createdAt, order.conversationId ? "Started in the chat" : "Started"),
    ...step(order.placedAt, "Ordered"),
    ...step(order.confirmedAt, first?.amountPkr ? "Payment received" : "Confirmed", first?.amountPkr ? [formatPrice(first.amountPkr)] : []),
    ...looks.flatMap((look) => (look === first ? [] : step(look.at, "Payment received", [`${formatPrice(look.amountPkr)} in all`]))),
    ...settlements(order).flatMap(({ at, text }) => step(new Date(at).toISOString(), text)),
    ...step(order.shippedAt, "Dispatched"),
    ...step(order.deliveredAt, "Delivered"),
    ...step(order.cancelledAt, "Cancelled", words(order.cancelReason)),
    ...events.flatMap((event) => describe(event, order) ?? []),
  ].sort((one, other) => Date.parse(one.at) - Date.parse(other.at));
}
