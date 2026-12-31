import { claimedPaid, courierOwes, hasFailed, hasProof, lastWish, paysAfterAll } from "./notes";
import { awaitsYes, isHeld, missingDetails, type SavedOrder } from "./order";

// How the admin names where an order stands.

export const ORDER_TABS = { new: "New", send: "To send", sent: "On the way", delivered: "Delivered", unpaid: "Not paid yet", cancelled: "Cancelled", all: "All" } as const;
export type OrderTab = keyof typeof ORDER_TABS;
export const isOrderTab = (value: unknown): value is OrderTab => typeof value === "string" && Object.hasOwn(ORDER_TABS, value);

type Standing = Pick<SavedOrder, "status" | "cod" | "internalNote" | "fingerprint" | "details" | "lines" | "deliveryFeePkr">;

// "default" is the yellow one: only for what waits for the team.
export function labelOf(order: Standing): { text: string; variant: "default" | "secondary" | "outline" | "ghost" } {
  const toCheck = { text: "Check payment", variant: "default" } as const;
  switch (order.status) {
    case "draft":
      if (hasProof(order)) return missingDetails(order.details).length ? { text: "Details missing", variant: "default" } : toCheck;
      if (awaitsYes(order) && !claimedPaid(order)) return { text: "Not confirmed yet", variant: "outline" };
      return isHeld(order) ? { text: "Check the size", variant: "default" } : { text: "Not paid yet", variant: "outline" };
    case "placed":
      return order.cod && !paysAfterAll(order) ? { text: "Cash on delivery", variant: "default" } : toCheck;
    case "confirmed":
    case "packed":
      return paysAfterAll(order) ? toCheck : { text: "To send", variant: "secondary" };
    case "shipped":
      return { text: "On the way", variant: "ghost" };
    case "delivered":
      return courierOwes(order) ? { text: "Cash with the courier", variant: "secondary" } : { text: "Delivered", variant: "ghost" };
    case "cancelled":
      return { text: "Cancelled", variant: "outline" };
  }
}

const WISHES = { cancel: "Wants to cancel", refund: "Wants their money back", change: "Wants to change it" };

// What else the team should know about an order that is still in the shop: what the customer has asked for since, or what
// they say about a payment that hasn't been shown.
export function flagOf(order: Standing): string | null {
  // The courier must not collect what has been paid.
  if (order.status === "shipped" && paysAfterAll(order)) return "Says they paid";
  if (!["draft", "placed", "confirmed", "packed"].includes(order.status)) return null;
  const wish = lastWish(order);
  if (wish && wish !== "keep") return WISHES[wish];
  if (order.status !== "draft" || hasProof(order)) return null;
  if (claimedPaid(order)) return "Says they paid";
  return hasFailed(order) ? "Their payment failed" : null;
}
