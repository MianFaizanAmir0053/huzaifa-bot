import { Download } from "lucide-react";
import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { NavLink } from "../_components/nav-link";
import { loadReports } from "@/analytics/queries";
import { RANGES, bucketDays, change, karachiDay, parseRange } from "@/analytics/ranges";
import { requireAdmin } from "@/auth/admin";
import { ORDER_STATUS_LABELS } from "@/orders/admin-queries";
import type { OrderStatus } from "@/orders/cart";
import { formatRs, titleCase } from "@/storefront/types";
import { SalesChart, VisitorsChart } from "./charts";

export const metadata: Metadata = { title: "Analytics" };

const whole = (value: number) => value.toLocaleString("en-PK");
const percent = (part: number, total: number) => (total > 0 ? (part / total) * 100 : 0);
const shownPercent = (value: number) => `${value < 10 && value > 0 ? value.toFixed(1) : Math.round(value)}%`;

function Delta({ now, before, goodWhenUp = true }: { now: number; before: number; goodWhenUp?: boolean }) {
  const value = change(now, before);
  if (value === null) return <span className="kpi-note">{now > 0 ? "Nothing to compare with yet" : "No change"}</span>;
  if (value === 0) return <span className="kpi-note">Same as the period before</span>;
  const good = value > 0 === goodWhenUp;
  return (
    <span className="kpi-note">
      <span className={`delta ${good ? "up" : "down"}`}>{value > 0 ? "▲" : "▼"} {Math.abs(value)}%</span> {value > 0 ? "up on" : "down on"} the period before
    </span>
  );
}

function Bars({ items, empty }: { items: { key: string; label: React.ReactNode; value: number; shown: string; note?: string }[]; empty: string }) {
  if (!items.length) return <p className="report-empty">{empty}</p>;
  const max = Math.max(1, ...items.map((item) => item.value));
  return (
    <ul className="bar-list">
      {items.map((item) => (
        <li key={item.key}>
          <span className="bar-row"><span>{item.label}</span><strong>{item.shown}{item.note ? <span className="muted"> {item.note}</span> : null}</strong></span>
          <span className="bar-track" aria-hidden="true"><span style={{ width: `${(item.value / max) * 100}%` }} /></span>
        </li>
      ))}
    </ul>
  );
}

const STATUS_ORDER: OrderStatus[] = ["placed", "confirmed", "shipped", "delivered", "cancelled"];

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const params = await searchParams;
  const text = (key: string) => (typeof params[key] === "string" ? (params[key] as string) : undefined);
  const range = parseRange({ range: text("range"), from: text("from"), to: text("to") });
  const result = await loadReports(range);

  const controls = (
    <div className="report-bar">
      <nav className="range-tabs" aria-label="Period">
        {Object.entries(RANGES).map(([key, label]) => (
          <NavLink key={key} href={`/admin/analytics?range=${key}`} aria-current={range.key === key ? "true" : undefined}>{label}</NavLink>
        ))}
      </nav>
      <Form action="/admin/analytics" className="range-form">
        <label className="sr-only" htmlFor="from">First day</label>
        <input key={range.fromDay} id="from" type="date" name="from" defaultValue={range.fromDay} max={karachiDay(new Date())} required />
        <span>to</span>
        <label className="sr-only" htmlFor="to">Last day</label>
        <input key={`to-${range.toDay}`} id="to" type="date" name="to" defaultValue={range.toDay} max={karachiDay(new Date())} required />
        <button type="submit" className="secondary">Show</button>
      </Form>
      <span className="report-export">
        <a className="button-link secondary-link" href={`/admin/orders/export?from=${range.fromDay}&to=${range.toDay}`} download><Download size={15} aria-hidden="true" /> Orders CSV</a>
      </span>
    </div>
  );

  if (!result.available) {
    return (
      <main className="admin-main">
        <div className="page-head"><h1>Analytics</h1></div>
        <p className="empty-state">Analytics are off until the database migration 202612020001_storefront.sql is applied in Supabase.</p>
      </main>
    );
  }

  const { current, previous } = result;
  const { totals } = current;
  const before = previous.totals;
  const { unit, buckets } = bucketDays(current.daily);
  const average = totals.orders ? Math.round(totals.sales / totals.orders) : 0;
  const averageBefore = before.orders ? Math.round(before.sales / before.orders) : 0;
  const conversion = percent(current.funnel.purchase, current.funnel.visit);
  const conversionBefore = percent(previous.funnel.purchase, previous.funnel.visit);
  const funnel = [
    { key: "visit", label: "Visited the store", value: current.funnel.visit },
    { key: "view_product", label: "Looked at a product", value: current.funnel.view_product },
    { key: "add_to_cart", label: "Added to the bag", value: current.funnel.add_to_cart },
    { key: "begin_checkout", label: "Started checkout", value: current.funnel.begin_checkout },
    { key: "purchase", label: "Ordered", value: current.funnel.purchase },
  ];
  const channels = [
    { key: "web", label: "Online store" },
    { key: "whatsapp", label: "WhatsApp" },
  ].map((channel) => ({ ...channel, ...(current.channels[channel.key] ?? { orders: 0, sales: 0 }) }));

  return (
    <main className="admin-main">
      <div className="page-head">
        <h1>Analytics</h1>
        <span className="muted small">{range.label}, Pakistan time</span>
      </div>
      {controls}

      <section className="kpi-grid" aria-label="Key numbers">
        <div className="kpi lead">
          <span className="kpi-label">Sales</span>
          <span className="kpi-value">{formatRs(totals.sales)}</span>
          <span className="kpi-note">Items in orders that weren&apos;t cancelled. Plus {formatRs(totals.delivery)} in delivery charges; {formatRs(totals.deliveredSales)} already delivered.</span>
          <Delta now={totals.sales} before={before.sales} />
        </div>
        <div className="kpi"><span className="kpi-label">Orders</span><span className="kpi-value">{whole(totals.orders)}</span><Delta now={totals.orders} before={before.orders} /></div>
        <div className="kpi"><span className="kpi-label">Average order</span><span className="kpi-value">{formatRs(average)}</span><Delta now={average} before={averageBefore} /></div>
        <div className="kpi"><span className="kpi-label">Pieces sold</span><span className="kpi-value">{whole(totals.units)}</span><Delta now={totals.units} before={before.units} /></div>
        <div className="kpi"><span className="kpi-label">Store visitors</span><span className="kpi-value">{whole(totals.visitors)}</span><Delta now={totals.visitors} before={before.visitors} /></div>
        <div className="kpi"><span className="kpi-label">Visitors who ordered</span><span className="kpi-value">{shownPercent(conversion)}</span><Delta now={Math.round(conversion * 100)} before={Math.round(conversionBefore * 100)} /></div>
        <div className="kpi"><span className="kpi-label">Cancelled orders</span><span className="kpi-value">{whole(totals.cancelled)}</span><Delta now={totals.cancelled} before={before.cancelled} goodWhenUp={false} /></div>
      </section>

      <section className="panel report-wide">
        <SalesChart buckets={buckets} unit={unit} />
      </section>

      <div className="report-grid">
        <section className="panel">
          <div className="chart-head"><h2>Best sellers</h2><span className="muted small">by sales</span></div>
          <Bars
            empty="No sales in this period."
            items={current.topProducts.map((product) => ({
              key: product.sku,
              label: product.id ? <Link href={`/admin/products/${product.id}`}>{product.name} <span className="muted small">{product.sku}</span></Link> : `${product.name} (deleted)`,
              value: product.sales,
              shown: formatRs(product.sales),
              note: `${whole(product.units)} sold`,
            }))}
          />
        </section>
        <section className="panel">
          <div className="chart-head"><h2>From visit to order</h2><span className="muted small">online store, visitors</span></div>
          <Bars
            empty=""
            items={funnel.map((step, index) => ({
              key: step.key,
              label: step.label,
              value: step.value,
              shown: whole(step.value),
              note: index > 0 && current.funnel.visit ? shownPercent(percent(step.value, current.funnel.visit)) : undefined,
            }))}
          />
        </section>
        <section className="panel">
          <div className="chart-head"><h2>Where orders come from</h2></div>
          <Bars empty="No orders in this period." items={channels.map((channel) => ({ key: channel.key, label: channel.label, value: channel.sales, shown: formatRs(channel.sales), note: `${whole(channel.orders)} order${channel.orders === 1 ? "" : "s"}` }))} />
        </section>
        <section className="panel">
          <div className="chart-head"><h2>Categories</h2></div>
          <Bars empty="No sales in this period." items={current.categories.map((item) => ({ key: item.label, label: titleCase(item.label), value: item.sales, shown: formatRs(item.sales), note: `${whole(item.units)} sold` }))} />
        </section>
        <section className="panel">
          <div className="chart-head"><h2>Cities</h2></div>
          <Bars empty="No orders in this period." items={current.cities.map((item) => ({ key: item.label, label: item.label, value: item.sales, shown: formatRs(item.sales), note: `${whole(item.orders)} order${item.orders === 1 ? "" : "s"}` }))} />
        </section>
        <section className="panel">
          <div className="chart-head"><h2>Sizes sold</h2></div>
          <Bars empty="No sales in this period." items={current.sizes.map((item) => ({ key: item.label, label: item.label, value: item.units, shown: whole(item.units) }))} />
        </section>
        <section className="panel">
          <VisitorsChart buckets={buckets} unit={unit} />
        </section>
        <section className="panel">
          <div className="chart-head"><h2>Most looked at</h2><span className="muted small">online store</span></div>
          <Bars empty="No product views in this period." items={current.topViewed.map((item) => ({ key: item.id, label: <Link href={`/admin/products/${item.id}`}>{item.name} <span className="muted small">{item.sku}</span></Link>, value: item.views, shown: `${whole(item.views)} views`, note: `${whole(item.visitors)} people` }))} />
        </section>
        <section className="panel">
          <div className="chart-head"><h2>Order status</h2><span className="muted small">orders placed in this period</span></div>
          <Bars empty="No orders in this period." items={STATUS_ORDER.filter((status) => current.statuses[status]).map((status) => ({ key: status, label: ORDER_STATUS_LABELS[status], value: current.statuses[status]!, shown: whole(current.statuses[status]!) }))} />
        </section>
        <section className="panel">
          <div className="chart-head"><h2>Stock on hand</h2><Link href="/admin/inventory" className="small">Open inventory</Link></div>
          <dl className="fact-list">
            <dt>Pieces</dt><dd>{whole(current.inventory.units)}</dd>
            <dt>Retail value</dt><dd>{formatRs(current.inventory.value)}</dd>
            <dt>Sizes running low</dt><dd>{whole(current.inventory.lowSizes)}</dd>
            <dt>Sizes sold out</dt><dd>{whole(current.inventory.outSizes)}</dd>
            <dt>Customers</dt><dd>{whole(totals.customers)} ordered in this period</dd>
          </dl>
        </section>
      </div>
    </main>
  );
}
