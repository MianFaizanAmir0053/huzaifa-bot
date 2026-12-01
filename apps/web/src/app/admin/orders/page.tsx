import { Download, Search } from "lucide-react";
import Form from "next/form";
import { AutoRefresh } from "../_components/auto-refresh";
import { NavLink } from "../_components/nav-link";
import { formatPrice } from "@/agent/compose";
import { requireAdmin } from "@/auth/admin";
import { ORDERS_PER_PAGE, ORDER_CHANNEL_LABELS, ORDER_STATUS_LABELS, ORDER_TABS, listOrders, type OrderSummary, type OrderTab } from "@/orders/admin-queries";

const EMPTY_TEXT: Record<OrderTab, string> = {
  new: "No new orders. Orders from the online store and confirmed WhatsApp orders show up here, and you get a WhatsApp alert.",
  confirmed: "No confirmed orders waiting to ship.",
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
  await requireAdmin();
  const params = await searchParams;
  const tab: OrderTab = typeof params.tab === "string" && params.tab in ORDER_TABS ? (params.tab as OrderTab) : "new";
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 80) : "";
  const requested = Number(params.page);
  const page = Number.isInteger(requested) && requested > 0 && requested < 10_000 ? requested : 1;
  const result = await listOrders(tab, { query, page });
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
    <main className="admin-main">
      <AutoRefresh />
      <div className="page-head">
        <h1>Orders</h1>
        <div className="button-row">
          <span className="muted small">Updates every 15 seconds</span>
          <a className="button-link secondary-link" href="/admin/orders/export" download><Download size={15} aria-hidden="true" /> Export CSV</a>
        </div>
      </div>

      {!result.available ? (
        <div className="empty-state">
          <p>Orders are off until the database migration 202609290003_orders.sql is applied in Supabase.</p>
          <p className="muted">Until then the bot passes customers who want to buy to you on WhatsApp.</p>
        </div>
      ) : (
        <>
          <nav className="tab-row" aria-label="Filter orders">
            {(Object.keys(ORDER_TABS) as OrderTab[]).map((key) => (
              <NavLink key={key} href={href({ tab: key })} aria-current={tab === key ? "page" : undefined}>
                {ORDER_TABS[key].label}
              </NavLink>
            ))}
          </nav>
          <Form action="/admin/orders" className="search-row" role="search">
            {tab !== "new" ? <input type="hidden" name="tab" value={tab} /> : null}
            <input key={query} name="q" defaultValue={query} placeholder="Order number, name, phone or city" aria-label="Search orders" maxLength={80} />
            <button type="submit" className="secondary"><Search size={15} aria-hidden="true" /> Search</button>
          </Form>
          {result.data.orders.length === 0 ? (
            <div className="empty-state">
              <p>{query ? `No ${ORDER_TABS[tab].label.toLowerCase()} orders match “${query}”.` : EMPTY_TEXT[tab]}</p>
              {query && tab !== "all" ? <NavLink href={`/admin/orders?tab=all&q=${encodeURIComponent(query)}`}>Search all orders</NavLink> : null}
            </div>
          ) : (
            <ul className="product-list">
              {result.data.orders.map((order) => (
                <li key={order.id}>
                  <NavLink href={`/admin/orders/${order.id}`} className="conversation-row">
                    <span className="product-row-main">
                      <strong>
                        #{order.number} · {order.customer}
                      </strong>
                      <span className="muted conversation-preview">{order.itemsLabel}</span>
                      {order.followUp ? <span className="muted small">{followUpLabel(order.followUp)}</span> : null}
                    </span>
                    <span className="product-row-meta">
                      <span>{formatPrice(order.itemsTotalPkr + (order.deliveryFeePkr ?? 0))}</span>
                      <span className="muted">
                        {ORDER_CHANNEL_LABELS[order.channel]} · {timeAgo(order.placedAt ?? order.updatedAt)}
                        {order.city ? ` · ${order.city}` : ""}
                      </span>
                    </span>
                    <span className={`status-badge order-${order.status}`}>{ORDER_STATUS_LABELS[order.status]}</span>
                  </NavLink>
                </li>
              ))}
            </ul>
          )}
          {pages > 1 ? (
            <nav className="pager-row" aria-label="Pages">
              {page > 1 ? <NavLink href={href({ page: page - 1 })}>Newer</NavLink> : <span />}
              <span>Page {page} of {pages}, {result.data.total} orders</span>
              {page < pages ? <NavLink href={href({ page: page + 1 })}>Older</NavLink> : <span />}
            </nav>
          ) : null}
        </>
      )}
    </main>
  );
}
