import Form from "next/form";
import Link from "next/link";
import { DEFAULT_RANGE, RANGES, bucketDays, trendText, type ReportRange } from "@/analytics/ranges";
import type { Report, Reports } from "@/analytics/report";
import type { OrderSteps } from "@/analytics/steps";
import { LOW_STOCK } from "@/catalog/admin/product-list";
import { Disclosure } from "@/components/admin/disclosure";
import { PageBody, PageHeader } from "@/components/admin/page-header";
import { Section } from "@/components/admin/section";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ORDER_TABS } from "@/orders/labels";
import type { OrderStatus } from "@/orders/order";
import { formatRs, titleCase } from "@/storefront/types";
import { NavTab, NavTabs } from "../_components/nav-link";
import { SalesChart } from "./sales-chart";

const PATH = "/admin/analytics";
// What becomes of a paid order, in the words of the orders page. As a type only, so that its code stays out of here.
const STATUSES: { name: (typeof ORDER_TABS)[keyof typeof ORDER_TABS]; of: OrderStatus[] }[] = [
  { name: "New", of: ["placed"] },
  { name: "To send", of: ["confirmed", "packed"] },
  { name: "On the way", of: ["shipped"] },
  { name: "Delivered", of: ["delivered"] },
  { name: "Cancelled", of: ["cancelled"] },
];

const whole = (value: number) => value.toLocaleString("en-PK");

// Everything the page shows. `reports` is null while the database doesn't have the function that works it out.
export function AnalyticsView({ range, reports }: { range: ReportRange; reports: Reports | null }) {
  if (!reports) {
    return (
      <PageBody>
        <PageHeader title="Analytics" />
        <Empty>
          <EmptyHeader>
            <EmptyTitle>Analytics are off</EmptyTitle>
            <EmptyDescription>Apply 202612020001_storefront.sql in the Supabase SQL Editor to switch them on.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      </PageBody>
    );
  }

  const { current, previous, steps, sizes } = reports;
  const sold = current.totals.orders > 0;
  // Nothing now is still worth a number when there was something in the period before.
  const counted = [current.totals, previous.totals].some(({ orders, cancelled }) => orders + cancelled > 0);

  return (
    <PageBody>
      <PageHeader title="Analytics" description={`${range.label}, Pakistan time`} />
      <Period range={range} />
      {counted ? <KeyNumbers now={current.totals} before={previous.totals} /> : <Nothing range={range} started={steps.started} />}
      {/* The key makes another period start with no day picked. */}
      {sold && range.days > 1 ? <SalesByDay key={`${range.fromDay} ${range.toDay}`} daily={current.daily} /> : null}
      {steps.started ? <Steps steps={steps} /> : null}
      {sold ? <Lists report={current} sizes={sizes.slice(0, 8)} /> : null}
      <Statuses statuses={current.statuses} />
      <Stock inventory={current.inventory} />
    </PageBody>
  );
}

function Period({ range }: { range: ReportRange }) {
  const day = "flex min-w-36 flex-1 flex-col gap-1.5 sm:flex-none";
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
      <NavTabs aria-label="Period">
        {Object.entries(RANGES).map(([key, label]) => (
          <NavTab key={key} href={key === DEFAULT_RANGE ? PATH : `${PATH}?range=${key}`} active={range.key === key}>{label}</NavTab>
        ))}
      </NavTabs>
      <Form key={`${range.fromDay} ${range.toDay}`} action={PATH} className="flex flex-wrap items-end gap-2">
        <label className={day}>
          <span className="text-sm font-medium">From</span>
          <Input type="date" name="from" defaultValue={range.fromDay} max={range.today} required />
        </label>
        <label className={day}>
          <span className="text-sm font-medium">To</span>
          <Input type="date" name="to" defaultValue={range.toDay} max={range.today} required />
        </label>
        <Button type="submit" variant="secondary">Show</Button>
      </Form>
    </div>
  );
}

function Nothing({ range, started }: { range: ReportRange; started: number }) {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyTitle>{started ? "Nothing paid" : "No orders"} {range.days === 1 ? "on" : "from"} {range.label}</EmptyTitle>
        <EmptyDescription>
          When customers order in the WhatsApp chat, you see here what you sell per day, which products, sizes and cities sell best, and how many orders were paid and
          dispatched.
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

function KeyNumbers({ now, before }: { now: Report["totals"]; before: Report["totals"] }) {
  const average = ({ sales, orders }: Report["totals"]) => (orders ? Math.round(sales / orders) : 0);
  const numbers = [
    { label: "Sales", value: formatRs(now.sales), trend: trendText(now.sales, before.sales) },
    { label: "Orders", value: whole(now.orders), trend: trendText(now.orders, before.orders) },
    { label: "Average order", value: now.orders ? formatRs(average(now)) : "—", trend: now.orders ? trendText(average(now), average(before)) : "No orders to work it out from" },
    { label: "Pieces sold", value: whole(now.units), trend: trendText(now.units, before.units) },
    { label: "Customers", value: whole(now.customers), trend: trendText(now.customers, before.customers) },
    { label: "Cancelled orders", value: whole(now.cancelled), trend: trendText(now.cancelled, before.cancelled) },
  ];
  return (
    <section aria-label="Key numbers" className="flex flex-col gap-6">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-7 lg:grid-cols-3 lg:gap-x-10">
        {numbers.map(({ label, value, trend }) => (
          <div key={label} className="flex min-w-0 flex-col gap-2 border-t pt-4">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="type-narrow text-2xl leading-none font-bold sm:text-3xl">{value}</dd>
            <dd className="text-sm text-muted-foreground">{trend}</dd>
          </div>
        ))}
      </dl>
      <p className="max-w-[65ch] text-sm text-muted-foreground">
        Sales are the pieces in orders with a payment proof or cash on delivery, even if your team still has to check them. Delivery charges and cancelled orders are left out.
        The cancelled orders counted here had come that far; one dropped before paying isn&apos;t among them.
      </p>
    </section>
  );
}

function SalesByDay({ daily }: { daily: Report["daily"] }) {
  const { unit, buckets } = bucketDays(daily);
  return (
    <Section title={`Sales per ${unit}`} description={unit === "week" ? "Each column is seven days, counted back from the last day." : undefined}>
      <SalesChart buckets={buckets} unit={unit} />
      <Disclosure summary="Show as a table">
        <Table aria-label={`Sales per ${unit}`}>
          <TableHeader>
            <TableRow>
              <TableHead>{titleCase(unit)}</TableHead>
              <TableHead className="text-right">Orders</TableHead>
              <TableHead className="text-right">Sales</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {buckets.toReversed().map((bucket) => (
              <TableRow key={bucket.day}>
                <TableCell>{bucket.label}</TableCell>
                <TableCell className="type-narrow text-right">{whole(bucket.orders)}</TableCell>
                <TableCell className="type-narrow text-right">{formatRs(bucket.sales)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Disclosure>
    </Section>
  );
}

type Bar = { key: string; name: React.ReactNode; value: number; figures: string[] };

// Names with their figures, and a bar under each: its share of `total`, or else of the longest one.
function Bars({ columns: [first, ...figures], bars, total }: { columns: [string, ...string[]]; bars: Bar[]; total?: number }) {
  const full = total ?? Math.max(...bars.map((bar) => bar.value), 1);
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{first}</TableHead>
          {figures.map((figure) => <TableHead key={figure} className="text-right">{figure}</TableHead>)}
        </TableRow>
      </TableHeader>
      <TableBody>
        {bars.map((bar) => (
          <TableRow key={bar.key} className="border-0">
            <TableCell className="w-full align-baseline whitespace-normal">
              {bar.name}
              <span aria-hidden="true" className="mt-2 block h-1.5 bg-foreground" style={{ width: `${(bar.value / full) * 100}%`, minWidth: bar.value ? 2 : 0 }} />
            </TableCell>
            {bar.figures.map((figure, index) => <TableCell key={figures[index]} className="type-narrow text-right align-baseline text-base font-semibold">{figure}</TableCell>)}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function Steps({ steps }: { steps: OrderSteps }) {
  const share = (value: number) => `${Math.round((value / steps.started) * 100)}%`;
  const bars = [
    { key: "started", name: "Started an order", value: steps.started },
    { key: "billed", name: "Got the account numbers", value: steps.billed },
    { key: "paid", name: "Paid, or cash on delivery", value: steps.paid },
    { key: "dispatched", name: "Dispatched", value: steps.dispatched },
  ].map((step) => ({ ...step, figures: [whole(step.value), share(step.value)] }));
  return (
    <Section title="From order to parcel" description="Orders started in this period, and how far they have come by now. One that got further counts in every step before it.">
      <Bars columns={["Step", "Orders", "Share"]} bars={bars} total={steps.started} />
    </Section>
  );
}

function Lists({ report, sizes }: { report: Report; sizes: Reports["sizes"] }) {
  const { topProducts, categories, cities } = report;
  return (
    <>
      <Section title="Best sellers" description="The top ten by sales.">
        <Bars
          columns={["Product", "Pieces", "Sales"]}
          bars={topProducts.map(({ id, name, sku, units, sales }) => ({
            key: sku,
            name: (
              <>
                {id ? <Link href={`/admin/products/${id}`} prefetch={false} className="font-semibold underline-offset-4 hover:underline">{name}</Link> : <strong className="font-semibold">{name}</strong>}{" "}
                <span className="text-xs text-muted-foreground">{sku}{id ? "" : ", deleted"}</span>
              </>
            ),
            value: sales,
            figures: [whole(units), formatRs(sales)],
          }))}
        />
      </Section>
      <Section title="Categories" description="The top eight by sales.">
        <Bars columns={["Category", "Pieces", "Sales"]} bars={categories.map(({ label, units, sales }) => ({ key: label, name: titleCase(label), value: sales, figures: [whole(units), formatRs(sales)] }))} />
      </Section>
      <Section title="Sizes" description="The top eight by pieces.">
        <Bars columns={["Size", "Pieces"]} bars={sizes.map(({ label, units }) => ({ key: label, name: label, value: units, figures: [whole(units)] }))} />
      </Section>
      {cities.length ? (
        <Section title="Cities" description="The top eight by sales.">
          <Bars columns={["City", "Orders", "Sales"]} bars={cities.map(({ label, orders, sales }) => ({ key: label, name: label, value: sales, figures: [whole(orders), formatRs(sales)] }))} />
        </Section>
      ) : null}
    </>
  );
}

function Statuses({ statuses }: { statuses: Report["statuses"] }) {
  const bars = STATUSES.flatMap(({ name, of }) => {
    const value = of.reduce((sum, status) => sum + (statuses[status] ?? 0), 0);
    return value ? [{ key: name, name, value, figures: [whole(value)] }] : [];
  });
  if (!bars.length) return null;
  return (
    <Section title="Order status" description="Where the orders paid in this period are now, cash on delivery included.">
      <Bars columns={["Status", "Orders"]} bars={bars} total={bars.reduce((sum, bar) => sum + bar.value, 0)} />
    </Section>
  );
}

function Stock({ inventory: { units, value, lowSizes, outSizes } }: { inventory: Report["inventory"] }) {
  const figure = "type-narrow font-semibold text-foreground";
  const link = `${figure} underline underline-offset-4 hover:text-signal`;
  return (
    <Section title="Stock on hand" description="Right now, whatever the period. Only products for sale.">
      <p className="max-w-[65ch] text-lg text-muted-foreground">
        <strong className={figure}>{whole(units)}</strong> piece{units === 1 ? "" : "s"} in stock, worth <strong className={figure}>{formatRs(value)}</strong> at today&apos;s prices.{" "}
        <Link href="/admin/inventory?stock=low" className={link}>{whole(lowSizes)} size{lowSizes === 1 ? "" : "s"} low</Link> ({LOW_STOCK} or fewer left),{" "}
        <Link href="/admin/inventory?stock=out" className={link}>{whole(outSizes)} sold out</Link>.
      </p>
    </Section>
  );
}
