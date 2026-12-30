import { describe, expect, it } from "vitest";
import { toCsv } from "../catalog/admin/product-csv";
import { customerRows, groupCustomers, parseCustomerParams, pickCustomers, type CustomerOrderRow } from "./customers";

const order = (row: Partial<CustomerOrderRow>): CustomerOrderRow => ({
  phone: "923001112223",
  customer_name: "Ayesha Khan",
  address: "House 5, Street 2, Model Town",
  city: "Lahore",
  status: "delivered",
  items_total_pkr: 3_500,
  placed_at: "2026-12-01T10:00:00+00:00",
  created_at: "2026-12-01T09:00:00+00:00",
  ...row,
});
const draft = (row: Partial<CustomerOrderRow>) => order({ status: "draft", placed_at: null, ...row });

describe("groupCustomers", () => {
  it("makes one customer of all orders with a number", () => {
    const [customer, ...others] = groupCustomers([
      order({}),
      order({ status: "placed", items_total_pkr: 2_000, placed_at: "2026-12-20T10:00:00+00:00", created_at: "2026-12-19T10:00:00+00:00" }),
      order({ status: "cancelled", items_total_pkr: 9_000, placed_at: "2026-12-05T10:00:00+00:00" }),
      order({ status: "cancelled", items_total_pkr: 9_000, placed_at: null, created_at: "2026-11-05T10:00:00+00:00" }),
      draft({ items_total_pkr: 9_000, created_at: "2026-12-24T10:00:00+00:00" }),
    ]);
    expect(others).toEqual([]);
    expect(customer).toMatchObject({ phone: "923001112223", orders: 2, spentPkr: 5_500, cancelled: 2, open: true, firstAt: "2026-11-05T10:00:00+00:00", lastAt: "2026-12-24T10:00:00+00:00" });
  });

  it("takes name, city and address each from the newest order that has it", () => {
    const [customer] = groupCustomers([
      order({ customer_name: "Ayesha", city: "Karachi", address: "Old address 1", placed_at: "2026-11-01T10:00:00+00:00" }),
      order({ customer_name: "Ayesha Khan", city: "Lahore", address: null, placed_at: "2026-12-01T10:00:00+00:00" }),
      draft({ customer_name: null, city: null, address: null, created_at: "2026-12-20T10:00:00+00:00" }),
    ]);
    expect(customer).toMatchObject({ name: "Ayesha Khan", city: "Lahore", address: "Old address 1" });
    expect(groupCustomers([draft({ customer_name: null, city: null, address: null })])[0]).toMatchObject({ name: null, city: null, address: null, orders: 0, spentPkr: 0 });
  });

  it("lists the newest activity first, and leaves out orders without a number", () => {
    const customers = groupCustomers([
      order({ phone: "923001112223" }),
      order({ phone: null, placed_at: "2026-12-27T10:00:00+00:00" }),
      draft({ phone: "923214445556", created_at: "2026-12-26T10:00:00+00:00" }),
      order({ phone: "923337778889", placed_at: "2026-12-10T10:00:00+00:00" }),
    ]);
    expect(customers.map((customer) => customer.phone)).toEqual(["923214445556", "923337778889", "923001112223"]);
    expect(groupCustomers([])).toEqual([]);
  });
});

describe("pickCustomers", () => {
  const customers = groupCustomers([
    order({}),
    order({ phone: "923214445556", customer_name: "Bilal Ahmed", city: "Karachi" }),
    draft({ phone: "923337778889", customer_name: "Sana", city: null }),
    order({ phone: "971501112223", customer_name: null, city: "Dubai", status: "cancelled" }),
  ]);
  const found = (raw: Record<string, string>) => pickCustomers(customers, parseCustomerParams(raw)).page.items.map((customer) => customer.phone);

  it("tells who bought from who didn't", () => {
    expect(found({})).toEqual(["923001112223", "923214445556"]);
    expect(found({ tab: "none" }).sort()).toEqual(["923337778889", "971501112223"]);
    expect(found({ tab: "all" })).toHaveLength(4);
    expect(pickCustomers(customers, parseCustomerParams({})).counts).toEqual({ bought: 2, none: 2, all: 4 });
  });

  it.each(["03001112223", "0300 1112223", "0300-1112223", "0300 111", "923001112223", "+92 300 1112223", "0092 300 1112223", "ayesha", "khan aye", "LAHORE", "ayesha lahore"])("finds a customer by %s", (q) => {
    expect(found({ q, tab: "all" })).toEqual(["923001112223"]);
  });

  it("finds a number from abroad, and nobody by something else", () => {
    expect(found({ q: "+971 50 1112223", tab: "all" })).toEqual(["971501112223"]);
    expect(found({ q: "Peshawar", tab: "all" })).toEqual([]);
  });

  it("counts what the search finds in every tab", () => {
    expect(pickCustomers(customers, parseCustomerParams({ q: "sana" }))).toMatchObject({ page: { total: 0 }, counts: { bought: 0, none: 1, all: 1 } });
  });

  it("falls back to the first page of who bought", () => {
    expect(parseCustomerParams({ tab: "x", page: "-1", q: ["a", "b"] })).toEqual({ tab: "bought", page: 1, q: "" });
    expect(parseCustomerParams({ tab: "none", page: "3", q: "  sana " })).toEqual({ tab: "none", page: 3, q: "sana" });
  });
});

describe("the export", () => {
  it("writes a customer in one line, on Pakistan days", () => {
    const customers = groupCustomers([order({ placed_at: "2026-12-01T20:00:00+00:00" }), draft({ created_at: "2026-12-05T10:00:00+00:00" })]);
    const [head, line] = customerRows(customers);
    expect(Object.fromEntries(head!.map((column, index) => [column, line![index]]))).toEqual({
      name: "Ayesha Khan",
      phone: "0300 1112223",
      city: "Lahore",
      address: "House 5, Street 2, Model Town",
      orders: 1,
      spent: 3_500,
      cancelled: 0,
      first_date: "2026-12-02",
      last_date: "2026-12-05",
    });
  });

  it("keeps a spreadsheet from running what a customer typed", () => {
    const csv = toCsv(customerRows(groupCustomers([order({ customer_name: "=1+1", address: "@SUM(A1)", city: "-2" })])));
    expect(csv.split("\r\n")[1]).toBe("'=1+1,0300 1112223,'-2,'@SUM(A1),1,3500,0,2026-12-01,2026-12-01");
  });
});
