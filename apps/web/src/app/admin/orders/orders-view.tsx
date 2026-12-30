import { CircleAlert, Search } from "lucide-react";
import Form from "next/form";
import Link from "next/link";
import { pageHref, type Page } from "@/catalog/admin/product-list";
import { AnchorButton } from "@/components/admin/link-button";
import { PageBody, PageHeader } from "@/components/admin/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { moment } from "@/lib/time-ago";
import { piecesOf, totalOf, type AdminOrder } from "@/orders/admin-order";
import { flagOf, labelOf, ORDER_TABS, type OrderTab } from "@/orders/labels";
import type { OrderParams } from "@/orders/search";
import { NavLink, NavTab, NavTabs } from "../_components/nav-link";
import { Pagination } from "../products/_components/pagination";

const PATH = "/admin/orders";
// Without the tab in the address it is the first one.
const inAddress = (tab: OrderTab) => (tab === "new" ? undefined : tab);

const NOTHING: Record<OrderTab, string> = {
  new: "No new orders. When a customer sends a payment screenshot in the chat, their order appears here.",
  send: "Nothing to send right now.",
  sent: "No parcels on the way.",
  delivered: "Nothing delivered yet.",
  unpaid: "Nobody has an order they still have to pay.",
  cancelled: "No cancelled orders.",
  all: "No orders yet. The bot takes them in the WhatsApp chat.",
};

type OrdersViewProps = OrderParams & {
  orders: Page<AdminOrder>;
  // How many wait for the team; null when they couldn't be counted.
  waiting: { new: number; send: number } | null;
  // Whether the bot takes orders at all (Shop info).
  takesOrders: boolean;
};

export function OrdersView({ orders, waiting, takesOrders, tab, q }: OrdersViewProps) {
  return (
    <PageBody>
      <PageHeader
        title="Orders"
        description="Orders from the WhatsApp chat. Those that wait for you come in the order they were made."
        // A download, not a page: it must not be prefetched or handled by the router.
        actions={<AnchorButton variant="secondary" href={`${PATH}/export`} download>Export CSV</AnchorButton>}
      />
      {takesOrders ? null : (
        <Alert role="status">
          <CircleAlert aria-hidden="true" />
          <AlertTitle>The bot doesn&apos;t take orders yet</AlertTitle>
          <AlertDescription>
            <span>Write your account numbers under <Link href="/admin/shop" className="underline underline-offset-4">Shop info</Link> and tick the box there. Until then it passes every buyer on to you.</span>
          </AlertDescription>
        </Alert>
      )}
      <div className="flex min-w-0 flex-col">
        <Form key={q} action={PATH} className="mb-4 flex max-w-xl gap-2" role="search">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Search orders</span>
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input name="q" type="search" defaultValue={q} placeholder="Search number, name, phone, city or tracking ID" maxLength={80} className="pl-9" />
          </label>
          {inAddress(tab) ? <input type="hidden" name="tab" value={tab} /> : null}
          <Button type="submit" variant="secondary">Search</Button>
        </Form>
        <NavTabs aria-label="Orders">
          {(Object.keys(ORDER_TABS) as OrderTab[]).map((key) => {
            const count = key === "new" || key === "send" ? waiting?.[key] : undefined;
            return (
              <NavTab key={key} href={pageHref(PATH, { tab: inAddress(key), q }, 1)} active={key === tab}>
                {ORDER_TABS[key]} {count ? <span className="type-narrow">{count.toLocaleString("en-PK")}</span> : null}
              </NavTab>
            );
          })}
        </NavTabs>
        {orders.items.length ? (
          <ul>
            {orders.items.map((order) => <OrderRow key={order.id} order={order} />)}
          </ul>
        ) : (
          <Empty className="mt-6">
            <EmptyHeader>
              <EmptyDescription>
                {q ? `Nothing here matches “${q}”.` : NOTHING[tab]} {q && tab !== "all" ? <NavLink href={pageHref(PATH, { tab: "all", q }, 1)}>Look in all orders</NavLink> : null}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </div>
      <Pagination page={orders} path={PATH} params={{ tab: inAddress(tab), q }} noun={orders.total === 1 ? "order" : "orders"} />
    </PageBody>
  );
}

// The whole row opens the order.
function OrderRow({ order }: { order: AdminOrder }) {
  const label = labelOf(order);
  const flag = flagOf(order);
  return (
    <li className="border-b">
      <NavLink
        href={`${PATH}/${order.id}`}
        prefetch={false}
        className="group grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-1 py-4 lg:grid-cols-[4rem_minmax(0,1fr)_7rem_9rem_10rem] lg:gap-x-6"
      >
        <span className="type-narrow hidden text-base font-semibold lg:block">#{order.number}</span>
        <span className="flex min-w-0 flex-col gap-0.5">
          <strong className="truncate font-semibold underline-offset-4 group-hover:underline">
            <span className="type-narrow lg:hidden">#{order.number} </span>
            {order.customer}
            {order.details.city ? <span className="font-normal text-muted-foreground">, {order.details.city}</span> : null}
          </strong>
          <span className="line-clamp-2 text-sm text-muted-foreground">{piecesOf(order) || "No pieces yet"}</span>
          {flag ? <span className="mt-1 text-sm font-medium">{flag}</span> : null}
        </span>
        <span className="contents max-lg:flex max-lg:flex-col max-lg:items-end max-lg:gap-1">
          <span className="type-narrow text-right text-base font-semibold" title={totalOf(order)}>{totalOf({ ...order, deliveryFeePkr: order.deliveryFeePkr ?? 0 })}</span>
          <span className="type-narrow text-right text-sm text-muted-foreground lg:pt-px">{moment(order.placedAt ?? order.createdAt)}</span>
          <span className="flex justify-end"><Badge variant={label.variant}>{label.text}</Badge></span>
        </span>
      </NavLink>
    </li>
  );
}
