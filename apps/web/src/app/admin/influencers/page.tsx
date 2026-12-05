import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { requireAdmin } from "@/auth/admin";
import { LinkButton } from "@/components/admin/link-button";
import { PageBody, PageHeader } from "@/components/admin/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { karachiDay } from "@/analytics/ranges";
import { listInfluencersWithStats, storeOrigin } from "@/influencers/admin-queries";
import { commissionPkr, conversionLabel, influencerLink, INFLUENCERS_MIGRATION, percentLabel } from "@/influencers/links";
import { influencerPeriod, PERIODS } from "@/influencers/period";
import { formatRs } from "@/storefront/types";
import { CopyButton } from "@/components/admin/copy-button";

export const metadata: Metadata = { title: "Influencers" };

const LINK = "font-medium underline-offset-4 hover:underline";
const whole = (value: number) => value.toLocaleString("en-PK");

export default async function InfluencersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const params = await searchParams;
  const text = (key: string) => (typeof params[key] === "string" ? (params[key] as string) : undefined);
  const period = influencerPeriod({ period: text("period"), from: text("from"), to: text("to") });
  const [list, origin] = await Promise.all([listInfluencersWithStats(period), storeOrigin()]);
  const today = karachiDay(new Date());

  const newButton = (
    <LinkButton href="/admin/influencers/new">
      <Plus data-icon="inline-start" aria-hidden="true" /> Add influencer
    </LinkButton>
  );

  if (!list.ok) {
    return (
      <PageBody>
        <PageHeader title="Influencers" />
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>Influencer links are off</EmptyTitle>
            <EmptyDescription>Apply the database migration {INFLUENCERS_MIGRATION} in Supabase to switch them on.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      </PageBody>
    );
  }

  const rows = [...list.influencers].sort(
    (a, b) => b.stats.salesPkr - a.stats.salesPkr || b.stats.orders - a.stats.orders || b.stats.visits - a.stats.visits || a.name.localeCompare(b.name),
  );
  const total = rows.reduce(
    (sum, row) => ({
      visits: sum.visits + row.stats.visits,
      orders: sum.orders + row.stats.orders,
      sales: sum.sales + row.stats.salesPkr,
      delivered: sum.delivered + row.stats.deliveredSalesPkr,
      commission: sum.commission + (commissionPkr(row.stats.deliveredSalesPkr, row.commissionPercent) ?? 0),
    }),
    { visits: 0, orders: 0, sales: 0, delivered: 0, commission: 0 },
  );
  const anyCommission = rows.some((row) => row.commissionPercent !== null);

  return (
    <PageBody>
      <PageHeader
        title="Influencers"
        description="Each influencer gets their own link. Visits through it are counted, and website orders placed within 30 days of a visit are credited to them."
        actions={rows.length ? newButton : null}
      />

      {rows.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>No influencers yet</EmptyTitle>
            <EmptyDescription>Add the people who post about your shop. Each gets a link like {origin.replace(/^https?:\/\//, "")}/r/ayesha, and this page shows the visits, orders and sales each one brings in.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>{newButton}</EmptyContent>
        </Empty>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <nav aria-label="Period" className="inline-flex flex-wrap rounded-lg bg-muted p-[3px]">
              {Object.entries(PERIODS).map(([key, label]) => (
                <LinkButton
                  key={key}
                  href={`/admin/influencers?period=${key}`}
                  variant="ghost"
                  size="sm"
                  aria-current={period.key === key ? "true" : undefined}
                  className="aria-[current=true]:bg-background aria-[current=true]:shadow-sm"
                >
                  {label}
                </LinkButton>
              ))}
            </nav>
            <Form action="/admin/influencers" className="flex flex-wrap items-center gap-2">
              <Label htmlFor="from" className="sr-only">First day</Label>
              <Input key={period.fromDay} id="from" type="date" name="from" defaultValue={period.fromDay} max={today} required className="w-auto" />
              <span className="text-sm text-muted-foreground">to</span>
              <Label htmlFor="to" className="sr-only">Last day</Label>
              <Input key={`to-${period.toDay}`} id="to" type="date" name="to" defaultValue={period.toDay} max={today} required className="w-auto" />
              <Button type="submit" variant="outline">Show</Button>
            </Form>
          </div>

          <Card className="gap-0 py-0">
            <Table>
              <caption className="sr-only">Visits, orders and sales per influencer, {period.label}</caption>
              <TableHeader className="bg-muted/50">
                <TableRow>
                  <TableHead scope="col" className="pl-4">Influencer</TableHead>
                  <TableHead scope="col" className="text-right">Visits</TableHead>
                  <TableHead scope="col" className="text-right">Orders</TableHead>
                  <TableHead scope="col" className="text-right">Sales</TableHead>
                  <TableHead scope="col" className="text-right">Delivered</TableHead>
                  {anyCommission ? <TableHead scope="col" className="text-right">Commission</TableHead> : null}
                  <TableHead scope="col" className="pr-4"><span className="sr-only">Link</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => {
                  const commission = commissionPkr(row.stats.deliveredSalesPkr, row.commissionPercent);
                  const conversion = conversionLabel(row.stats.webOrders, row.stats.visits);
                  return (
                    <TableRow key={row.id}>
                      <TableCell className="pl-4">
                        <span className="flex flex-wrap items-center gap-2">
                          <Link href={`/admin/influencers/${row.id}`} className={LINK}>{row.name}</Link>
                          {row.active ? null : <Badge variant="outline">Paused</Badge>}
                        </span>
                        <div className="font-mono text-xs text-muted-foreground">/r/{row.code}</div>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{whole(row.stats.visits)}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {whole(row.stats.orders)}
                        {conversion && row.stats.webOrders > 0 ? <div className="text-xs text-muted-foreground">{conversion} of visits</div> : null}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{formatRs(row.stats.salesPkr)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatRs(row.stats.deliveredSalesPkr)}</TableCell>
                      {anyCommission ? (
                        <TableCell className="text-right tabular-nums">
                          {commission === null ? (
                            <span className="text-muted-foreground">None</span>
                          ) : (
                            <>
                              {formatRs(commission)}
                              <div className="text-xs text-muted-foreground">{percentLabel(row.commissionPercent!)}</div>
                            </>
                          )}
                        </TableCell>
                      ) : null}
                      <TableCell className="pr-4 text-right">
                        <CopyButton text={influencerLink(origin, row.code)} label={`Copy ${row.name}'s link`} variant="ghost" size="icon-sm" iconOnly />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
              {rows.length > 1 ? (
                <TableFooter>
                  <TableRow>
                    <TableHead scope="row" className="pl-4">All influencers</TableHead>
                    <TableCell className="text-right tabular-nums">{whole(total.visits)}</TableCell>
                    <TableCell className="text-right tabular-nums">{whole(total.orders)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatRs(total.sales)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatRs(total.delivered)}</TableCell>
                    {anyCommission ? <TableCell className="text-right tabular-nums">{formatRs(total.commission)}</TableCell> : null}
                    <TableCell className="pr-4" />
                  </TableRow>
                </TableFooter>
              ) : null}
            </Table>
          </Card>
          <p className="text-sm text-muted-foreground">
            {period.label}, Pakistan time. Orders and sales leave out cancelled orders; sales are the items without delivery. Commission is worked out on delivered sales only. A WhatsApp order counts once you credit it on the order&apos;s page.
          </p>
        </>
      )}
    </PageBody>
  );
}
