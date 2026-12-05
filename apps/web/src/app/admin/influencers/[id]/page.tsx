import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/auth/admin";
import { LinkButton } from "@/components/admin/link-button";
import { PageBody, PageHeader } from "@/components/admin/page-header";
import { OrderStatusBadge } from "@/components/admin/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CREDITED_ORDERS_SHOWN, getInfluencerForAdmin, influencerStats, listCreditedOrders, storeOrigin } from "@/influencers/admin-queries";
import { commissionPkr, conversionLabel, percentLabel } from "@/influencers/links";
import { influencerPeriod } from "@/influencers/period";
import { listLandingPagesForAdmin } from "@/landing/admin-queries";
import { KARACHI_LAUNCH_SHORT, landingHref, pageState } from "@/landing/pages";
import { ORDER_CHANNEL_LABELS } from "@/orders/admin-queries";
import { formatRs } from "@/storefront/types";
import { deleteInfluencer, saveInfluencer } from "../actions";
import { DeleteInfluencer } from "../_components/delete-influencer";
import { InfluencerForm } from "../_components/influencer-form";
import { LinkBuilder } from "../_components/link-builder";

type Props = { params: Promise<{ id: string }> };

const LINK = "font-medium underline-offset-4 hover:underline";
const PLACED = new Intl.DateTimeFormat("en-PK", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Karachi" });
const whole = (value: number) => value.toLocaleString("en-PK");

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requireAdmin();
  const influencer = await getInfluencerForAdmin((await params).id);
  return { title: influencer ? influencer.name : "Influencer" };
}

// Collection and drop pages people can open (drafts can't be shared), newest first.
async function sharablePages(): Promise<{ path: string; label: string }[]> {
  const list = await listLandingPagesForAdmin();
  if (!list.ok) return [];
  const now = Date.now();
  return list.pages.flatMap((page) => {
    const state = pageState(page, now);
    if (state === "draft") return [];
    const opens = state === "scheduled" && page.publishedAt ? ` (opens ${KARACHI_LAUNCH_SHORT.format(new Date(page.publishedAt))})` : "";
    return [{ path: landingHref(page.slug), label: `${page.title}${opens}` }];
  });
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <Card size="sm">
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-2xl font-semibold tabular-nums">{value}</CardTitle>
      </CardHeader>
      {note ? <CardFooter className="text-sm text-muted-foreground">{note}</CardFooter> : null}
    </Card>
  );
}

export default async function InfluencerPage({ params }: Props) {
  await requireAdmin();
  const { id } = await params;
  const influencer = await getInfluencerForAdmin(id);
  if (!influencer) notFound();
  const recent = influencerPeriod({});
  const [allTime, lastMonth, orders, pages, origin] = await Promise.all([
    influencerStats(id, { from: null, to: null }),
    influencerStats(id, recent),
    listCreditedOrders(id),
    sharablePages(),
    storeOrigin(),
  ]);
  const commission = commissionPkr(allTime.deliveredSalesPkr, influencer.commissionPercent);
  const conversion = conversionLabel(allTime.webOrders, allTime.visits);

  return (
    <PageBody className="mx-auto w-full max-w-4xl">
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            {influencer.name}
            {influencer.active ? null : <Badge variant="outline">Paused</Badge>}
          </span>
        }
        description={`Code ${influencer.code}${influencer.commissionPercent !== null ? ` · ${percentLabel(influencer.commissionPercent)} of delivered sales` : ""}`}
        actions={<LinkButton variant="ghost" href="/admin/influencers">All influencers</LinkButton>}
      />

      {influencer.active ? null : (
        <Alert>
          <AlertTitle>Paused</AlertTitle>
          <AlertDescription>Their links still open the shop, but new visits and orders aren&apos;t credited to them. Tick &ldquo;Credit visits and orders to them&rdquo; below to start again.</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle><h2>Links to send them</h2></CardTitle>
          <CardDescription>Anyone who opens one of these is credited to {influencer.name} for 30 days, until they open someone else&apos;s link.</CardDescription>
        </CardHeader>
        <CardContent>
          <LinkBuilder origin={origin} code={influencer.code} pages={pages} />
        </CardContent>
      </Card>

      <section aria-labelledby="numbers-heading" className="flex flex-col gap-3">
        <h2 id="numbers-heading" className="text-lg font-semibold">What they&apos;ve brought in</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Visits" value={whole(allTime.visits)} note={`${whole(lastMonth.visits)} in the last 30 days`} />
          <Stat
            label="Orders"
            value={whole(allTime.orders)}
            note={[`${whole(lastMonth.orders)} in the last 30 days`, conversion && allTime.webOrders > 0 ? `${conversion} of visits ordered online` : ""].filter(Boolean).join(" · ")}
          />
          <Stat label="Sales" value={formatRs(allTime.salesPkr)} note={`${formatRs(allTime.deliveredSalesPkr)} delivered · ${formatRs(lastMonth.salesPkr)} in the last 30 days`} />
          {commission !== null ? (
            <Stat label="Commission" value={formatRs(commission)} note={`${percentLabel(influencer.commissionPercent!)} of delivered sales`} />
          ) : (
            <Stat label="Cancelled orders" value={whole(allTime.cancelledOrders)} note="Not counted in orders or sales" />
          )}
        </div>
        <p className="text-sm text-muted-foreground">Since they were added. Sales are the items without delivery, from orders that weren&apos;t cancelled.</p>
      </section>

      <Card className="gap-0 pb-0">
        <CardHeader className="pb-4">
          <CardTitle><h2>Orders they sent</h2></CardTitle>
          <CardDescription>
            Website orders are credited by themselves. When a WhatsApp customer says {influencer.name} sent them, open the order and choose {influencer.name} under &ldquo;Sent by&rdquo;.
          </CardDescription>
        </CardHeader>
        {orders.length === 0 ? (
          <CardContent className="border-t py-6 text-sm text-muted-foreground">No orders yet.</CardContent>
        ) : (
          <Table>
            <TableHeader className="bg-muted/50">
              <TableRow>
                <TableHead scope="col" className="pl-4">Order</TableHead>
                <TableHead scope="col">Placed</TableHead>
                <TableHead scope="col">Customer</TableHead>
                <TableHead scope="col">Status</TableHead>
                <TableHead scope="col" className="pr-4 text-right">Items</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orders.map((order) => (
                <TableRow key={order.id}>
                  <TableCell className="pl-4">
                    <Link href={`/admin/orders/${order.id}`} className={LINK}>#{order.number}</Link>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{order.placedAt ? PLACED.format(new Date(order.placedAt)) : "—"}</TableCell>
                  <TableCell>
                    {order.customer}
                    <div className="text-xs text-muted-foreground">{ORDER_CHANNEL_LABELS[order.channel]}</div>
                  </TableCell>
                  <TableCell><OrderStatusBadge status={order.status} /></TableCell>
                  <TableCell className="pr-4 text-right tabular-nums">{formatRs(order.itemsTotalPkr)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {orders.length >= CREDITED_ORDERS_SHOWN ? <CardFooter className="border-t text-sm text-muted-foreground">The latest {CREDITED_ORDERS_SHOWN} orders.</CardFooter> : null}
      </Card>

      <section aria-labelledby="details-heading" className="flex flex-col gap-3">
        <h2 id="details-heading" className="text-lg font-semibold">Details</h2>
        <InfluencerForm influencer={influencer} action={saveInfluencer.bind(null, influencer.id)} />
      </section>

      <Card className="ring-destructive/30">
        <CardHeader>
          <CardTitle><h2>Delete</h2></CardTitle>
          <CardDescription>To stop crediting them for a while, pause them instead: their numbers stay.</CardDescription>
        </CardHeader>
        <CardContent>
          <DeleteInfluencer name={influencer.name} orders={allTime.orders + allTime.cancelledOrders} action={deleteInfluencer.bind(null, influencer.id)} />
        </CardContent>
      </Card>
    </PageBody>
  );
}
