import { z } from "zod";
import type { RawParams } from "../catalog/admin/product-list";
import { isOrderTab, type OrderTab } from "./labels";

// The orders page's address: a tab, a search and a page. Anything unreadable falls back to the default.
export type OrderParams = { tab: OrderTab; q: string; page: number };
const PageNumber = z.coerce.number().int().min(1).max(10_000).catch(1);
export const parseOrderParams = ({ tab, q, page }: RawParams): OrderParams => ({
  tab: isOrderTab(tab) ? tab : "new",
  q: typeof q === "string" ? q.trim().slice(0, 80) : "",
  page: PageNumber.parse(page),
});

// These have a meaning in the filter itself.
const plain = (q: string): string => q.replace(/[,()*%\\"]/g, " ").replace(/\s+/g, " ").trim();
const like = (column: string, value: string): string => `${column}.ilike."*${value}*"`;

// The search as a filter for the customers themselves: an order is shown by their name in WhatsApp until they give one
// for it. Null when it can't be a name.
export function nameFilter(q: string): string | null {
  const text = plain(q);
  return /^#|^[+\d\s.-]*$/.test(text) ? null : ["customer_name", "display_name"].map((column) => like(column, text)).join(",");
}

// The search as a filter for the orders: an order number, a phone number however it's written, a name, a city or a
// tracking ID. `customers`: those whom nameFilter has found. Null for a search that has nothing in it.
export function searchFilter(q: string, customers: readonly string[] = []): string | null {
  const text = plain(q);
  if (!text) return null;
  const number = text.match(/^#?(\d{1,9})$/)?.[1];
  // "0300 1112223" and "+92 300 1112223" are stored as 923001112223.
  const digits = /^[+\d\s().-]+$/.test(text) ? text.replace(/\D/g, "").replace(/^0+/, "") : "";
  return [
    ...(number ? [`order_number.eq.${number}`] : []),
    ...(digits.length >= 4 ? [like("phone", digits)] : []),
    ...(text.startsWith("#") ? [] : ["customer_name", "city", "tracking_number"].map((column) => like(column, text))),
    ...(customers.length ? [`contact_id.in.(${customers.join(",")})`] : []),
  ].join(",") || null;
}
