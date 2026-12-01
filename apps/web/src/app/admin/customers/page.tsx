import { Download, Search } from "lucide-react";
import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { NavLink } from "../_components/nav-link";
import { listCustomers } from "@/analytics/queries";
import { requireAdmin } from "@/auth/admin";
import { formatPhone } from "@/orders/cart";
import { formatRs } from "@/storefront/types";

export const metadata: Metadata = { title: "Customers" };

const PER_PAGE = 50;
const day = (iso: string) => new Date(iso).toLocaleDateString("en-PK", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Karachi" });

export default async function CustomersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 80) : "";
  const requested = Number(params.page);
  const page = Number.isInteger(requested) && requested > 0 && requested < 10_000 ? requested : 1;
  const result = await listCustomers(query, PER_PAGE, (page - 1) * PER_PAGE);
  const pages = result.available ? Math.max(1, Math.ceil(result.total / PER_PAGE)) : 1;
  const href = (next: number) => `/admin/customers?${new URLSearchParams({ ...(query ? { q: query } : {}), page: String(next) })}`;

  return (
    <main className="admin-main">
      <div className="page-head">
        <h1>Customers</h1>
        {result.available ? <a className="button-link secondary-link" href="/admin/customers/export" download><Download size={15} aria-hidden="true" /> Export CSV</a> : null}
      </div>
      {!result.available ? (
        <p className="empty-state">Customers are off until the database migration 202612020001_storefront.sql is applied in Supabase.</p>
      ) : (
        <>
          <p className="muted">Everyone who has ordered, on WhatsApp or in the online store, one per phone number.</p>
          <Form action="/admin/customers" className="search-row" role="search">
            <input key={query} name="q" defaultValue={query} placeholder="Name, phone or city" aria-label="Search customers" maxLength={80} />
            <button type="submit" className="secondary"><Search size={15} aria-hidden="true" /> Search</button>
          </Form>
          {result.customers.length === 0 ? (
            <p className="empty-state">{query ? `Nobody matches “${query}”.` : "No customers yet. They appear with their first order."}</p>
          ) : (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Customer</th>
                    <th scope="col">Phone</th>
                    <th scope="col">City</th>
                    <th scope="col" className="num">Orders</th>
                    <th scope="col" className="num">Spent</th>
                    <th scope="col">Last order</th>
                  </tr>
                </thead>
                <tbody>
                  {result.customers.map((customer) => (
                    <tr key={customer.phone}>
                      <td>
                        <Link href={`/admin/orders?tab=all&q=${customer.phone}`}>{customer.name ?? "Customer"}</Link>
                        {customer.email ? <div className="muted small">{customer.email}</div> : null}
                      </td>
                      <td><a href={`https://wa.me/${customer.phone}`} target="_blank" rel="noreferrer">{formatPhone(customer.phone)}</a></td>
                      <td>{customer.city ?? "—"}</td>
                      <td className="num">
                        {customer.orders}
                        {customer.cancelled ? <div className="muted small">{customer.cancelled} cancelled</div> : null}
                      </td>
                      <td className="num">{formatRs(customer.spentPkr)}</td>
                      <td>{day(customer.lastOrderAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {pages > 1 ? (
            <nav className="pager-row" aria-label="Pages">
              {page > 1 ? <NavLink href={href(page - 1)}>Previous</NavLink> : <span />}
              <span>Page {page} of {pages}, {result.total} customers</span>
              {page < pages ? <NavLink href={href(page + 1)}>Next</NavLink> : <span />}
            </nav>
          ) : null}
        </>
      )}
    </main>
  );
}
