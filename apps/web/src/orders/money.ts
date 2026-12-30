import { formatRs } from "../storefront/types";

// What has arrived in the shop's account for an order, as the team types it on the order's page. The courier collects
// the rest. The page and the server both go by this file, so it stays free of what only the server has.

export type Money = {
  total: number;
  // No delivery charge is set: it comes on top of the total.
  plusDelivery: boolean;
  // What the team wrote down before.
  before: number;
  // What should be there by what they have sent or said since.
  expected: number;
  // The team has the order in hand already, and only the money changes.
  confirmed: boolean;
};

// "2,750", "Rs 500.00": whole rupees. Null when it can't be read.
export function rupeesFrom(text: string): number | null {
  const amount = text.trim().replace(/^(?:rs|pkr)\b\.?/i, "").replace(/(?:\/-|\brs\.?|\bpkr)$/i, "").trim().replace(/[.,]\d{1,2}$/, "").replace(/[,.\s]/g, "");
  return /^\d{1,8}$/.test(amount) ? Number(amount) : null;
}

export type HowPaid = "all" | "part" | "none";
export const howPaid = (received: number, total: number): HowPaid => (received >= total ? "all" : received > 0 ? "part" : "none");

// What it means for the parcel, while it is being typed. `received` is null when nobody could read it.
export function whatFollows(received: number | null, { total, plusDelivery }: Money): string {
  if (received === null) return "Write how much it is, or 0 if nothing has arrived.";
  if (received > total) return `That is ${formatRs(received - total)} more than ${plusDelivery ? "the pieces cost" : "the order costs"}. The courier collects nothing.`;
  if (received === total) return "That is all of it: the courier collects nothing.";
  const rest = `${formatRs(total - received)}${plusDelivery ? " plus delivery" : ""}`;
  return received ? `The courier collects the other ${rest}.` : `The courier collects all of it: ${rest}.`;
}

export function acceptButton(received: number | null, { before, confirmed }: Money): string {
  if (confirmed) return received !== null && received > before ? "Payment received" : "Save";
  return received === 0 ? "Confirm order" : "Payment received";
}
