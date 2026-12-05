import { ChevronLeft, ChevronRight, Download, Search } from "lucide-react";
import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { listCustomers } from "@/analytics/queries";
import { requireAdmin } from "@/auth/admin";
import { AnchorButton, LinkButton } from "@/components/admin/link-button";
import { PageBody, PageHeader } from "@/components/admin/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatPhone } from "@/orders/cart";
import { formatRs } from "@/storefront/types";

export const metadata: Metadata = { title: "Customers" };

const PER_PAGE = 50;
const LINK = "font-medium underline-offset-4 hover:underline";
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
    <PageBody>
      <PageHeader
        title="Customers"
        description={result.available ? "Everyone who has ordered, on WhatsApp or in the online store, one per phone number." : undefined}
        actions={
          result.available ? (
            <AnchorButton variant="outline" href="/admin/customers/export" download>
              <Download aria-hidden="true" /> Export CSV
            </AnchorButton>
          ) : undefined
        }
      />
      {!result.available ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>Customers are off until the database migration 202612020001_storefront.sql is applied in Supabase.</EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          <Form action="/admin/customers" className="flex w-full gap-2 sm:max-w-sm" role="search">
            <Input key={query} name="q" defaultValue={query} placeholder="Name, phone or city" aria-label="Search customers" maxLength={80} className="h-9" />
            <Button type="submit" variant="outline" size="lg">
              <Search aria-hidden="true" /> Search
            </Button>
          </Form>
          {result.customers.length === 0 ? (
            <Empty className="border">
              <EmptyHeader>
                <EmptyDescription>{query ? `Nobody matches “${query}”.` : "No customers yet. They appear with their first order."}</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <Card className="gap-0 py-0">
              <Table>
                <TableHeader className="bg-muted/50">
                  <TableRow>
                    <TableHead scope="col" className="pl-4">Customer</TableHead>
                    <TableHead scope="col">Phone</TableHead>
                    <TableHead scope="col">City</TableHead>
                    <TableHead scope="col" className="text-right">Orders</TableHead>
                    <TableHead scope="col" className="text-right">Spent</TableHead>
                    <TableHead scope="col" className="pr-4">Last order</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {result.customers.map((customer) => (
                    <TableRow key={customer.phone}>
                      <TableCell className="pl-4">
                        <Link href={`/admin/orders?tab=all&q=${customer.phone}`} className={LINK}>
                          {customer.name ?? "Customer"}
                        </Link>
                        {customer.email ? <div className="text-xs text-muted-foreground">{customer.email}</div> : null}
                      </TableCell>
                      <TableCell>
                        <a href={`https://wa.me/${customer.phone}`} target="_blank" rel="noreferrer" className="underline-offset-4 hover:underline">
                          {formatPhone(customer.phone)}
                        </a>
                      </TableCell>
                      <TableCell>{customer.city ?? "—"}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {customer.orders}
                        {customer.cancelled ? <div className="text-xs text-muted-foreground">{customer.cancelled} cancelled</div> : null}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{formatRs(customer.spentPkr)}</TableCell>
                      <TableCell className="pr-4">{day(customer.lastOrderAt)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          )}
          {pages > 1 ? (
            <nav className="flex flex-wrap items-center justify-between gap-2 text-sm" aria-label="Pages">
              {page > 1 ? (
                <LinkButton variant="outline" href={href(page - 1)}>
                  <ChevronLeft aria-hidden="true" /> Previous
                </LinkButton>
              ) : (
                <span />
              )}
              <span className="text-muted-foreground">
                Page {page} of {pages}, {result.total} customers
              </span>
              {page < pages ? (
                <LinkButton variant="outline" href={href(page + 1)}>
                  Next <ChevronRight aria-hidden="true" />
                </LinkButton>
              ) : (
                <span />
              )}
            </nav>
          ) : null}
        </>
      )}
    </PageBody>
  );
}
