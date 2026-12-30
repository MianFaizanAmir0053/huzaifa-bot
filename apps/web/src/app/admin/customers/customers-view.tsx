import { Search } from "lucide-react";
import Form from "next/form";
import Link from "next/link";
import { CUSTOMER_TABS, type Customer, type CustomerTab } from "@/analytics/customers";
import { shortDay } from "@/analytics/ranges";
import { pageHref, type Page } from "@/catalog/admin/product-list";
import { AnchorButton } from "@/components/admin/link-button";
import { PageBody, PageHeader } from "@/components/admin/page-header";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatPhone } from "@/lib/phone";
import { formatRs } from "@/storefront/types";
import { NavLink, NavTab, NavTabs } from "../_components/nav-link";
import { Pagination } from "../products/_components/pagination";

const PATH = "/admin/customers";
// Without the tab in the address it is the first one.
const inAddress = (tab: CustomerTab) => (tab === "bought" ? undefined : tab);

type CustomersViewProps = {
  page: Page<Customer>;
  // How many the search finds in each tab; everyone, without a search.
  counts: Record<CustomerTab, number>;
  tab: CustomerTab;
  q: string;
};

export function CustomersView({ page, counts, tab, q }: CustomersViewProps) {
  const nobodyYet = !counts.all && !q;
  return (
    <PageBody>
      <PageHeader
        title="Customers"
        description="Everyone who gave their phone number for an order in the chat."
        actions={
          // A download, not a page: it must not be prefetched or handled by the router.
          nobodyYet ? undefined : <AnchorButton variant="secondary" href={`${PATH}/export`} download>Export CSV</AnchorButton>
        }
      />
      {nobodyYet ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>No customers yet</EmptyTitle>
            <EmptyDescription>
              Whoever orders in the WhatsApp chat appears here with their number, their city and what they spent. People who gave their number but didn&apos;t buy are kept too, so
              you can write to them later.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          <div className="flex min-w-0 flex-col">
            <Form key={q} action={PATH} className="mb-4 flex max-w-xl gap-2" role="search">
              <label className="relative min-w-0 flex-1">
                <span className="sr-only">Search customers</span>
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <Input name="q" type="search" defaultValue={q} placeholder="Search name, phone or city" maxLength={80} className="pl-9" />
              </label>
              {inAddress(tab) ? <input type="hidden" name="tab" value={tab} /> : null}
              <Button type="submit" variant="secondary">Search</Button>
            </Form>
            <NavTabs aria-label="Customers">
              {(Object.keys(CUSTOMER_TABS) as CustomerTab[]).map((key) => (
                <NavTab key={key} href={pageHref(PATH, { tab: inAddress(key), q }, 1)} active={key === tab}>
                  {CUSTOMER_TABS[key]} <span className="type-narrow">{counts[key].toLocaleString("en-PK")}</span>
                </NavTab>
              ))}
            </NavTabs>
            {page.total ? <CustomerTable customers={page.items} /> : null}
          </div>
          {page.total ? null : (
            <Empty>
              <EmptyHeader>
                <EmptyDescription>
                  {q ? `Nobody ${counts.all ? "here " : ""}matches “${q}”.` : tab === "bought" ? "Nobody has bought yet." : "Everyone who gave their number has bought."}{" "}
                  {counts.all ? <NavLink href={pageHref(PATH, { tab: "all", q }, 1)}>{q ? "Search all customers" : "See all customers"}</NavLink> : null}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
          <Pagination page={page} path={PATH} params={{ tab: inAddress(tab), q }} noun={page.total === 1 ? "customer" : "customers"} />
        </>
      )}
    </PageBody>
  );
}

const count = (value: number, noun: string) => `${value.toLocaleString("en-PK")} ${noun}${value === 1 ? "" : "s"}`;

// Their orders that aren't sales.
const otherOrders = ({ open, cancelled }: Customer) => [open ? "one not finished" : null, cancelled ? `${cancelled} cancelled` : null].filter(Boolean).join(", ");

// On a narrow screen everything but the phone number moves under the name.
function CustomerTable({ customers }: { customers: Customer[] }) {
  return (
    <Table aria-label="Customers">
      <TableHeader>
        <TableRow>
          <TableHead>Customer</TableHead>
          <TableHead>Phone</TableHead>
          <TableHead className="hidden lg:table-cell">City</TableHead>
          <TableHead className="hidden text-right lg:table-cell">Orders</TableHead>
          <TableHead className="hidden text-right lg:table-cell">Spent</TableHead>
          <TableHead className="hidden text-right lg:table-cell">Last order</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {customers.map((customer) => {
          const { phone, name, city, orders, spentPkr } = customer;
          const lastDay = shortDay(new Date(customer.lastAt));
          const others = otherOrders(customer);
          return (
            <TableRow key={phone}>
              <TableCell className="relative w-full whitespace-normal">
                <div className="flex flex-col gap-0.5">
                  <Link
                    href={`/admin/orders?tab=all&q=${phone}`}
                    prefetch={false}
                    className="w-fit font-semibold break-words underline-offset-4 hover:underline pointer-coarse:after:absolute pointer-coarse:after:inset-0"
                  >
                    {name ?? "No name given"}
                  </Link>
                  <span className="type-narrow text-muted-foreground lg:hidden">
                    {[city, orders ? `${count(orders, "order")}, ${formatRs(spentPkr)}` : null, others, lastDay].filter(Boolean).join(" · ")}
                  </span>
                </div>
              </TableCell>
              <TableCell className="relative">
                <a
                  href={`https://wa.me/${phone}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Open in WhatsApp"
                  className="type-narrow text-base underline underline-offset-4 hover:text-signal pointer-coarse:after:absolute pointer-coarse:after:inset-0"
                >
                  {formatPhone(phone)}
                </a>
              </TableCell>
              <TableCell className="hidden lg:table-cell">{city ?? "—"}</TableCell>
              <TableCell className="type-narrow hidden text-right lg:table-cell">
                <span className="text-base font-semibold">{orders}</span>
                {others ? <span className="block text-xs text-muted-foreground">{others}</span> : null}
              </TableCell>
              <TableCell className="type-narrow hidden text-right text-base font-semibold lg:table-cell">{orders ? formatRs(spentPkr) : "—"}</TableCell>
              <TableCell className="type-narrow hidden text-right lg:table-cell">{lastDay}</TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
