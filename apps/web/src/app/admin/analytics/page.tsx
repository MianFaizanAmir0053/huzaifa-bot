import { Download, TrendingDown, TrendingUp } from "lucide-react";
import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { AnchorButton, LinkButton } from "@/components/admin/link-button";
import { PageBody, PageHeader } from "@/components/admin/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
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

function Trend({ now, before, goodWhenUp = true }: { now: number; before: number; goodWhenUp?: boolean }) {
  const value = change(now, before);
  if (value === null || value === 0) return null;
  const Icon = value > 0 ? TrendingUp : TrendingDown;
  return (
    <Badge variant={value > 0 === goodWhenUp ? "outline" : "destructive"}>
      <Icon data-icon="inline-start" />
      {value > 0 ? "+" : "−"}
      {Math.abs(value)}%
    </Badge>
  );
}

function trendText(now: number, before: number): string {
  const value = change(now, before);
  if (value === null) return now > 0 ? "Nothing to compare with yet" : "Nothing yet";
  if (value === 0) return "Same as the period before";
  return `${value > 0 ? "Up" : "Down"} ${Math.abs(value)}% on the period before`;
}

function Stat({ label, value, now, before, note, goodWhenUp }: { label: string; value: string; now: number; before: number; note?: string; goodWhenUp?: boolean }) {
  return (
    <Card className="@container/card">
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">{value}</CardTitle>
        <CardAction>
          <Trend now={now} before={before} goodWhenUp={goodWhenUp} />
        </CardAction>
      </CardHeader>
      <CardFooter className="flex-col items-start gap-1 text-sm">
        <div className="font-medium">{trendText(now, before)}</div>
        {note ? <div className="text-muted-foreground">{note}</div> : null}
      </CardFooter>
    </Card>
  );
}

function Bars({ items, empty }: { items: { key: string; label: React.ReactNode; value: number; shown: string; note?: string }[]; empty: string }) {
  if (!items.length) return <p className="text-sm text-muted-foreground">{empty}</p>;
  const max = Math.max(1, ...items.map((item) => item.value));
  return (
    <ul className="grid gap-3">
      {items.map((item) => (
        <li key={item.key} className="grid gap-1.5">
          <div className="flex items-baseline justify-between gap-4 text-sm">
            <span className="min-w-0 truncate">{item.label}</span>
            <span className="shrink-0 font-medium tabular-nums">
              {item.shown}
              {item.note ? <span className="ml-1 font-normal text-muted-foreground">{item.note}</span> : null}
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
            <div className="h-full rounded-full bg-chart-2" style={{ width: `${Math.max(1, (item.value / max) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function ListCard({ title, description, action, children }: { title: string; description?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
        {action ? <CardAction>{action}</CardAction> : null}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

const STATUS_ORDER: OrderStatus[] = ["placed", "confirmed", "packed", "shipped", "delivered", "cancelled"];

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const params = await searchParams;
  const text = (key: string) => (typeof params[key] === "string" ? (params[key] as string) : undefined);
  const range = parseRange({ range: text("range"), from: text("from"), to: text("to") });
  const result = await loadReports(range);
  const today = karachiDay(new Date());

  const controls = (
    <div className="flex flex-wrap items-center gap-3">
      <nav aria-label="Period" className="inline-flex rounded-lg bg-muted p-[3px]">
        {Object.entries(RANGES).map(([key, label]) => (
          <LinkButton
            key={key}
            href={`/admin/analytics?range=${key}`}
            variant="ghost"
            size="sm"
            aria-current={range.key === key ? "true" : undefined}
            className="aria-[current=true]:bg-background aria-[current=true]:shadow-sm"
          >
            {label}
          </LinkButton>
        ))}
      </nav>
      <Form action="/admin/analytics" className="flex flex-wrap items-center gap-2">
        <Label htmlFor="from" className="sr-only">First day</Label>
        <Input key={range.fromDay} id="from" type="date" name="from" defaultValue={range.fromDay} max={today} required className="w-auto" />
        <span className="text-sm text-muted-foreground">to</span>
        <Label htmlFor="to" className="sr-only">Last day</Label>
        <Input key={`to-${range.toDay}`} id="to" type="date" name="to" defaultValue={range.toDay} max={today} required className="w-auto" />
        <Button type="submit" variant="outline">Show</Button>
      </Form>
    </div>
  );

  if (!result.available) {
    return (
      <PageBody>
        <PageHeader title="Analytics" />
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>Analytics are off</EmptyTitle>
            <EmptyDescription>Apply the database migration 202612020001_storefront.sql in Supabase to switch them on.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      </PageBody>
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
    <PageBody>
      <PageHeader
        title="Analytics"
        description={`${range.label}, Pakistan time`}
        actions={
          <AnchorButton variant="outline" href={`/admin/orders/export?from=${range.fromDay}&to=${range.toDay}`} download>
            <Download data-icon="inline-start" /> Orders CSV
          </AnchorButton>
        }
      />
      {controls}

      <section aria-label="Key numbers" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Sales" value={formatRs(totals.sales)} now={totals.sales} before={before.sales} note={`Plus ${formatRs(totals.delivery)} delivery · ${formatRs(totals.deliveredSales)} delivered`} />
        <Stat label="Orders" value={whole(totals.orders)} now={totals.orders} before={before.orders} note={`${whole(totals.webOrders)} from the online store`} />
        <Stat label="Average order" value={formatRs(average)} now={average} before={averageBefore} />
        <Stat label="Pieces sold" value={whole(totals.units)} now={totals.units} before={before.units} />
        <Stat label="Store visitors" value={whole(totals.visitors)} now={totals.visitors} before={before.visitors} />
        <Stat label="Visitors who ordered" value={shownPercent(conversion)} now={Math.round(conversion * 100)} before={Math.round(conversionBefore * 100)} />
        <Stat label="Customers" value={whole(totals.customers)} now={totals.customers} before={before.customers} note="Different phone numbers" />
        <Stat label="Cancelled orders" value={whole(totals.cancelled)} now={totals.cancelled} before={before.cancelled} goodWhenUp={false} />
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Sales per {unit}</CardTitle>
          <CardDescription>Items in orders that weren&apos;t cancelled, by where the order came from</CardDescription>
        </CardHeader>
        <CardContent>
          <SalesChart buckets={buckets} />
          <details className="mt-4 text-sm">
            <summary className="cursor-pointer text-muted-foreground">Show as a table</summary>
            <div className="mt-2 max-h-72 overflow-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{unit === "day" ? "Day" : "Week"}</TableHead>
                    <TableHead className="text-right">Online store</TableHead>
                    <TableHead className="text-right">WhatsApp</TableHead>
                    <TableHead className="text-right">Orders</TableHead>
                    <TableHead className="text-right">Visitors</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {[...buckets].reverse().map((bucket) => (
                    <TableRow key={bucket.day}>
                      <TableCell>{bucket.label}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatRs(bucket.web)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatRs(bucket.whatsapp)}</TableCell>
                      <TableCell className="text-right tabular-nums">{bucket.orders}</TableCell>
                      <TableCell className="text-right tabular-nums">{bucket.visitors}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </details>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ListCard title="Best sellers" description="By sales">
          <Bars
            empty="No sales in this period."
            items={current.topProducts.map((product) => ({
              key: product.sku,
              label: product.id ? (
                <Link href={`/admin/products/${product.id}`} className="hover:underline">
                  {product.name} <span className="text-muted-foreground">{product.sku}</span>
                </Link>
              ) : (
                `${product.name} (deleted)`
              ),
              value: product.sales,
              shown: formatRs(product.sales),
              note: `${whole(product.units)} sold`,
            }))}
          />
        </ListCard>
        <ListCard title="From visit to order" description="Online store visitors">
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
        </ListCard>
        <ListCard title="Where orders come from">
          <Bars empty="No orders in this period." items={channels.map((channel) => ({ key: channel.key, label: channel.label, value: channel.sales, shown: formatRs(channel.sales), note: `${whole(channel.orders)} order${channel.orders === 1 ? "" : "s"}` }))} />
        </ListCard>
        <ListCard title="Categories">
          <Bars empty="No sales in this period." items={current.categories.map((item) => ({ key: item.label, label: titleCase(item.label), value: item.sales, shown: formatRs(item.sales), note: `${whole(item.units)} sold` }))} />
        </ListCard>
        <ListCard title="Store visitors" description={`Per ${unit}`}>
          <VisitorsChart buckets={buckets} />
        </ListCard>
        <ListCard title="Most looked at" description="Online store">
          <Bars
            empty="No product views in this period."
            items={current.topViewed.map((item) => ({
              key: item.id,
              label: (
                <Link href={`/admin/products/${item.id}`} className="hover:underline">
                  {item.name} <span className="text-muted-foreground">{item.sku}</span>
                </Link>
              ),
              value: item.views,
              shown: `${whole(item.views)} views`,
              note: `${whole(item.visitors)} people`,
            }))}
          />
        </ListCard>
        <ListCard title="Cities">
          <Bars empty="No orders in this period." items={current.cities.map((item) => ({ key: item.label, label: item.label, value: item.sales, shown: formatRs(item.sales), note: `${whole(item.orders)} order${item.orders === 1 ? "" : "s"}` }))} />
        </ListCard>
        <ListCard title="Sizes sold">
          <Bars empty="No sales in this period." items={current.sizes.map((item) => ({ key: item.label, label: item.label, value: item.units, shown: whole(item.units) }))} />
        </ListCard>
        <ListCard title="Order status" description="Orders placed in this period">
          <Bars empty="No orders in this period." items={STATUS_ORDER.filter((status) => current.statuses[status]).map((status) => ({ key: status, label: ORDER_STATUS_LABELS[status], value: current.statuses[status]!, shown: whole(current.statuses[status]!) }))} />
        </ListCard>
        <ListCard title="Stock on hand" action={<LinkButton href="/admin/inventory" variant="outline" size="sm">Open inventory</LinkButton>}>
          <dl className="grid grid-cols-2 gap-4 text-sm">
            {[
              ["Pieces", whole(current.inventory.units)],
              ["Retail value", formatRs(current.inventory.value)],
              ["Sizes running low", whole(current.inventory.lowSizes)],
              ["Sizes sold out", whole(current.inventory.outSizes)],
            ].map(([label, value]) => (
              <div key={label} className="grid gap-1">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="text-xl font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        </ListCard>
      </div>
    </PageBody>
  );
}
