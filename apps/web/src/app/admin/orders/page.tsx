import { ChevronLeft, ChevronRight, Download, Search } from "lucide-react";
import Form from "next/form";
import { AutoRefresh } from "../_components/auto-refresh";
import { NavLink, NavTab, NavTabs } from "../_components/nav-link";
import { formatPrice } from "@/agent/compose";
import { requireAdmin } from "@/auth/admin";
import { AnchorButton, LinkButton } from "@/components/admin/link-button";
import { PageBody, PageHeader } from "@/components/admin/page-header";
import { OrderStatusBadge } from "@/components/admin/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ORDERS_PER_PAGE, ORDER_CHANNEL_LABELS, ORDER_TABS, listOrders, orderPackingReady, type OrderSummary, type OrderTab } from "@/orders/admin-queries";
import { PACKING_MIGRATION } from "@/orders/history";

const EMPTY_TEXT: Record<OrderTab, string> = {
  new: "No new orders. Orders from the online store and confirmed WhatsApp orders show up here, and you get a WhatsApp alert.",
  confirmed: "No confirmed orders waiting to be packed or shipped.",
  packed: "Nothing packed and waiting for the courier.",
  shipped: "Nothing on its way right now.",
  done: "No delivered orders yet.",
  cancelled: "No cancelled orders.",
  carts: "No open carts. Carts are WhatsApp orders customers are still filling in with the bot, or haven't confirmed yet.",
  all: "No orders yet.",
};

function timeAgo(iso: string): string {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(iso).toLocaleDateString("en-PK", { day: "numeric", month: "short", timeZone: "Asia/Karachi" });
}

// Where an open cart stands: still being filled in, or waiting for the customer's confirm (and who was nudged).
function followUpLabel(followUp: NonNullable<OrderSummary["followUp"]>): string {
  if (!followUp.summarySentAt) return "Still filling in details";
  const parts = [`Summary sent ${timeAgo(followUp.summarySentAt)}, not confirmed`];
  if (followUp.remindedAt) parts.push(`reminded ${timeAgo(followUp.remindedAt)}`);
  if (followUp.ownerAlertedAt) parts.push("you were alerted");
  return parts.join(" · ");
}

export default async function OrdersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin("orders");
  const params = await searchParams;
  const tab: OrderTab = typeof params.tab === "string" && params.tab in ORDER_TABS ? (params.tab as OrderTab) : "new";
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 80) : "";
  const requested = Number(params.page);
  const page = Number.isInteger(requested) && requested > 0 && requested < 10_000 ? requested : 1;
  const [result, packingReady] = await Promise.all([listOrders(tab, { query, page }), orderPackingReady()]);
  // The Packed tab appears once the packing migration is applied.
  const tabs = (Object.keys(ORDER_TABS) as OrderTab[]).filter((key) => key !== "packed" || packingReady || tab === "packed");
  const pages = result.available ? Math.max(1, Math.ceil(result.data.total / ORDERS_PER_PAGE)) : 1;
  const href = (change: { tab?: OrderTab; page?: number }) => {
    const search = new URLSearchParams();
    const nextTab = change.tab ?? tab;
    if (nextTab !== "new") search.set("tab", nextTab);
    if (query) search.set("q", query);
    if (change.page && change.page > 1) search.set("page", String(change.page));
    const text = search.toString();
    return text ? `/admin/orders?${text}` : "/admin/orders";
  };

  return (
    <PageBody>
      <AutoRefresh />
      <PageHeader
        title="Orders"
        description="Updates every 15 seconds"
        actions={
          // A download of every customer's details: the owner's.
          admin.role === "owner" ? (
            <AnchorButton variant="outline" href="/admin/orders/export" download>
              <Download aria-hidden="true" /> Export CSV
            </AnchorButton>
          ) : null
        }
      />

      {!result.available ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>Orders are off until the database migration 202609290003_orders.sql is applied in Supabase.</EmptyTitle>
            <EmptyDescription>Until then the bot passes customers who want to buy to you on WhatsApp.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <NavTabs aria-label="Filter orders">
              {tabs.map((key) => (
                <NavTab key={key} href={href({ tab: key })} active={tab === key}>
                  {ORDER_TABS[key].label}
                </NavTab>
              ))}
            </NavTabs>
            <Form action="/admin/orders" className="flex w-full gap-2 xl:max-w-sm" role="search">
              {tab !== "new" ? <input type="hidden" name="tab" value={tab} /> : null}
              <Input key={query} name="q" defaultValue={query} placeholder="Order number, name, phone or city" aria-label="Search orders" maxLength={80} className="h-9" />
              <Button type="submit" variant="outline" size="lg">
                <Search aria-hidden="true" /> Search
              </Button>
            </Form>
          </div>

          {result.data.orders.length === 0 ? (
            <Empty className="border">
              <EmptyHeader>
                <EmptyDescription>
                  {tab === "packed" && !packingReady
                    ? `The Packed step needs the database migration ${PACKING_MIGRATION}. Apply it in Supabase to switch it on.`
                    : query
                      ? `No ${ORDER_TABS[tab].label.toLowerCase()} orders match “${query}”.`
                      : EMPTY_TEXT[tab]}
                </EmptyDescription>
              </EmptyHeader>
              {query && tab !== "all" ? (
                <EmptyContent>
                  <LinkButton variant="outline" href={`/admin/orders?tab=all&q=${encodeURIComponent(query)}`}>
                    Search all orders
                  </LinkButton>
                </EmptyContent>
              ) : null}
            </Empty>
          ) : (
            <Card className="gap-0 py-0">
              <Table>
                <TableHeader className="bg-muted/50">
                  <TableRow>
                    <TableHead scope="col" className="pl-4">Order</TableHead>
                    <TableHead scope="col">Customer</TableHead>
                    <TableHead scope="col">Items</TableHead>
                    <TableHead scope="col" className="text-right">Total</TableHead>
                    <TableHead scope="col">Channel</TableHead>
                    <TableHead scope="col">When</TableHead>
                    <TableHead scope="col" className="pr-4">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {result.data.orders.map((order) => (
                    <TableRow key={order.id} className="relative">
                      <TableCell className="pl-4 font-medium">
                        {/* The link covers the whole row, so any part of it opens the order. */}
                        <NavLink
                          href={`/admin/orders/${order.id}`}
                          className="rounded-sm outline-none after:absolute after:inset-0 hover:underline hover:underline-offset-4 focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50 focus-visible:after:ring-inset"
                        >
                          #{order.number}
                        </NavLink>
                      </TableCell>
                      <TableCell className="font-medium">{order.customer}</TableCell>
                      <TableCell className="max-w-72 min-w-48 whitespace-normal">
                        <span className="line-clamp-2 text-muted-foreground">{order.itemsLabel}</span>
                        {order.followUp ? <span className="mt-0.5 block text-xs text-muted-foreground">{followUpLabel(order.followUp)}</span> : null}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{formatPrice(order.itemsTotalPkr + (order.deliveryFeePkr ?? 0))}</TableCell>
                      <TableCell>
                        <Badge variant="outline">{ORDER_CHANNEL_LABELS[order.channel]}</Badge>
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {timeAgo(order.placedAt ?? order.updatedAt)}
                        {order.city ? <span className="block text-xs">{order.city}</span> : null}
                      </TableCell>
                      <TableCell className="pr-4">
                        <OrderStatusBadge status={order.status} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          )}

          {pages > 1 ? (
            <nav className="flex flex-wrap items-center justify-between gap-2 text-sm" aria-label="Pages">
              {page > 1 ? (
                <LinkButton variant="outline" href={href({ page: page - 1 })}>
                  <ChevronLeft aria-hidden="true" /> Newer
                </LinkButton>
              ) : (
                <span />
              )}
              <span className="text-muted-foreground">
                Page {page} of {pages}, {result.data.total} orders
              </span>
              {page < pages ? (
                <LinkButton variant="outline" href={href({ page: page + 1 })}>
                  Older <ChevronRight aria-hidden="true" />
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
