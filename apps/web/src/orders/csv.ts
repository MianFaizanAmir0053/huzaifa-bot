import { toCsv } from "../catalog/admin/product-csv";
import { formatPhone } from "../lib/phone";
import { piecesOf, type AdminOrder } from "./admin-order";
import { labelOf } from "./labels";
import { courierCollects, receivedPkr, teamNote } from "./notes";
import { itemsTotal, orderTotal } from "./order";

export const ORDER_CSV_COLUMNS = ["order", "status", "started", "ordered", "paid_or_confirmed", "dispatched", "delivered", "cancelled", "customer", "phone", "city", "address", "pieces", "pieces_total", "delivery", "total", "payment", "received", "courier_collects", "tracking", "cancel_reason", "customer_note", "our_note"] as const;

// "2026-12-28 17:05" in Pakistan, which a spreadsheet reads as a date.
const time = (iso: string | null): string => (iso ? new Date(Date.parse(iso) + 5 * 60 * 60_000).toISOString().slice(0, 16).replace("T", " ") : "");

// Every order in one table, for a spreadsheet.
export const ordersCsv = (orders: readonly AdminOrder[]): string =>
  toCsv([
    ORDER_CSV_COLUMNS,
    ...orders.map((order) => {
      const { details } = order;
      return [
        order.number,
        labelOf(order).text,
        time(order.createdAt),
        time(order.placedAt),
        time(order.confirmedAt),
        time(order.shippedAt),
        time(order.deliveredAt),
        time(order.cancelledAt),
        order.customer,
        details.phone ? formatPhone(details.phone) : "",
        details.city ?? "",
        details.address ?? "",
        piecesOf(order),
        itemsTotal(order.lines),
        order.deliveryFeePkr ?? "",
        orderTotal(order),
        order.cod ? "Cash on delivery" : "Bank transfer",
        receivedPkr(order) ?? "",
        courierCollects(order),
        order.tracking ?? "",
        order.cancelReason ?? "",
        details.note ?? "",
        teamNote(order),
      ];
    }),
  ]);
