import { z } from "zod";
import { matchesSearch, paginate, type Page, type RawParams } from "../catalog/admin/product-list";
import { formatPhone, normalizePhone } from "../lib/phone";
import type { OrderStatus } from "../orders/order";
import { karachiDay } from "./ranges";

// The shop's customers: everyone who gave a phone number for an order, one per number, whatever became of the order.

export type CustomerOrderRow = {
  phone: string | null;
  customer_name: string | null;
  address: string | null;
  city: string | null;
  status: OrderStatus;
  items_total_pkr: number;
  placed_at: string | null;
  created_at: string;
};

export type Customer = {
  // Digits with the country code, as wa.me takes them.
  phone: string;
  // From the newest order that has them.
  name: string | null;
  city: string | null;
  address: string | null;
  // Placed and not cancelled, and what their pieces cost.
  orders: number;
  spentPkr: number;
  cancelled: number;
  // They have an order that is still being made in the chat.
  open: boolean;
  firstAt: string;
  lastAt: string;
};

const dateOf = (row: CustomerOrderRow): string => row.placed_at ?? row.created_at;

// Newest activity first.
export function groupCustomers(rows: readonly CustomerOrderRow[]): Customer[] {
  const newestFirst = rows.filter((row) => row.phone).sort((a, b) => Date.parse(dateOf(b)) - Date.parse(dateOf(a)));
  return [...Map.groupBy(newestFirst, (row) => row.phone!)].map(([phone, theirs]) => {
    const latest = (field: "customer_name" | "city" | "address") => theirs.find((row) => row[field])?.[field] ?? null;
    const bought = theirs.filter((row) => row.status !== "draft" && row.status !== "cancelled");
    return {
      phone,
      name: latest("customer_name"),
      city: latest("city"),
      address: latest("address"),
      orders: bought.length,
      spentPkr: bought.reduce((sum, row) => sum + row.items_total_pkr, 0),
      cancelled: theirs.filter((row) => row.status === "cancelled").length,
      open: theirs.some((row) => row.status === "draft"),
      firstAt: dateOf(theirs.at(-1)!),
      lastAt: dateOf(theirs[0]!),
    };
  });
}

export const CUSTOMER_TABS = { bought: "Bought", none: "Didn't buy", all: "All" } as const;
export type CustomerTab = keyof typeof CUSTOMER_TABS;

// Anything unreadable in the address falls back to the default.
const CustomerParamsSchema = z.object({
  tab: z.enum(["bought", "none", "all"]).catch("bought"),
  q: z.string().trim().catch("").transform((value) => value.slice(0, 80)),
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
});
export type CustomerParams = z.output<typeof CustomerParamsSchema>;
export const parseCustomerParams = (raw: RawParams): CustomerParams => CustomerParamsSchema.parse({ ...raw });

// A number is found as it is stored (92300…), as the shop writes it (0300 …) and with the country in front (+92 300 …).
const matches = ({ name, city, phone }: Customer, query: string): boolean =>
  normalizePhone(query) === phone || matchesSearch(query, [name, city, phone, formatPhone(phone)]);

// One page of a tab. The counts follow the search too, so someone looked for in the wrong tab shows up in the other.
export function pickCustomers(customers: readonly Customer[], { tab, q, page }: CustomerParams): { page: Page<Customer>; counts: Record<CustomerTab, number> } {
  const all = customers.filter((customer) => matches(customer, q));
  const tabs: Record<CustomerTab, Customer[]> = { bought: all.filter((customer) => customer.orders > 0), none: all.filter((customer) => customer.orders === 0), all };
  return { page: paginate(tabs[tab], page), counts: { bought: tabs.bought.length, none: tabs.none.length, all: all.length } };
}

// For toCsv. The number is written 0300 1112223, because a spreadsheet makes 9.23E+11 of 923001112223.
export function customerRows(customers: readonly Customer[]): (string | number)[][] {
  return [
    ["name", "phone", "city", "address", "orders", "spent", "cancelled", "first_date", "last_date"],
    ...customers.map((customer) => [
      customer.name ?? "",
      formatPhone(customer.phone),
      customer.city ?? "",
      customer.address ?? "",
      customer.orders,
      customer.spentPkr,
      customer.cancelled,
      karachiDay(new Date(customer.firstAt)),
      karachiDay(new Date(customer.lastAt)),
    ]),
  ];
}
