import { knowsTotal, type OrderStatus } from "../orders/order";

// How far the orders started in a period have come by now. One that got further counts in every step before it, also when
// it was cancelled later.

export type StepRow = { status: OrderStatus; summary_fingerprint: string | null; placed_at: string | null; shipped_at: string | null; delivered_at: string | null };

export type OrderSteps = {
  started: number;
  // They were sent the total, with the account numbers or to pay the courier.
  billed: number;
  // A payment proof came in, or they pay the courier.
  paid: number;
  dispatched: number;
};

const isDispatched = (row: StepRow): boolean => row.shipped_at !== null || row.delivered_at !== null || ["shipped", "delivered"].includes(row.status);

const isPaid = (row: StepRow): boolean => isDispatched(row) || row.placed_at !== null || ["placed", "confirmed", "packed"].includes(row.status);

const isBilled = (row: StepRow): boolean => isPaid(row) || knowsTotal({ fingerprint: row.summary_fingerprint });

export function countSteps(rows: readonly StepRow[]): OrderSteps {
  return { started: rows.length, billed: rows.filter(isBilled).length, paid: rows.filter(isPaid).length, dispatched: rows.filter(isDispatched).length };
}
