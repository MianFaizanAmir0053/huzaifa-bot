import { ExternalLink, MessageSquare, Package } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AutoRefresh } from "../../_components/auto-refresh";
import { NoteForm } from "../../conversations/note-form";
import { cancelOrder, confirmOrder, creditOrder, markDelivered, markPacked, markShipped, saveOrderNote } from "../actions";
import { OrderActionForm } from "../order-action-form";
import { InfluencerCredit } from "./influencer-credit";
import { OrderHistory } from "./order-history";
import { PrintButton } from "./print-button";
import { formatPrice } from "@/agent/compose";
import { requireAdmin } from "@/auth/admin";
import { AnchorButton, LinkButton } from "@/components/admin/link-button";
import { PageBody, PageHeader } from "@/components/admin/page-header";
import { OrderStatusBadge } from "@/components/admin/status-badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatPhone } from "@/orders/cart";
import { PAYMENT_LABELS } from "@/storefront/checkout";
import { listInfluencerChoices } from "@/influencers/admin-queries";
import { ORDER_CHANNEL_LABELS, getOrder, listOrderEvents } from "@/orders/admin-queries";

function formatTime(iso: string | null): string {
  return iso ? new Date(iso).toLocaleString("en-PK", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Karachi" }) : "—";
}

// On the printed slip the cards lose their frame and don't split across pages.
const PRINT_CARD = "print:break-inside-avoid print:shadow-none print:ring-0";
const LINK = "font-medium underline-offset-4 hover:underline";
const DISCLOSURE = "w-fit cursor-pointer rounded-sm text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50";

function Facts({ children }: { children: React.ReactNode }) {
  return <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 [&>dd]:break-words [&>dt]:text-muted-foreground">{children}</dl>;
}

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin("orders");
  const owner = admin.role === "owner";
  const { id } = await params;
  // Influencer credit and chats are the owner's.
  const [order, influencers, history] = await Promise.all([getOrder(id), owner ? listInfluencerChoices() : null, listOrderEvents(id)]);
  if (!order) notFound();
  const sentBy = influencers?.find((influencer) => influencer.id === order.influencerId) ?? null;

  const fee = order.deliveryFeePkr;
  const total = order.itemsTotalPkr + (fee ?? 0);
  const cancellable = order.status !== "delivered" && order.status !== "cancelled";
  const stockTaken = order.status === "confirmed" || order.status === "packed" || order.status === "shipped";
  const shipForm = (
    <OrderActionForm
      action={markShipped.bind(null, order.id)}
      label="Mark as shipped"
      pendingLabel="Saving…"
      extraLabel="Tracking number (optional)"
      extraPlaceholder="e.g. TCS 1234567890"
      extraMaxLength={100}
    />
  );

  return (
    <PageBody className="print:gap-4 print:p-0">
      <AutoRefresh />
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            Order #{order.number} <OrderStatusBadge status={order.status} />
          </span>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            {order.conversationId && owner ? (
              <LinkButton variant="outline" href={`/admin/conversations/${order.conversationId}`}>
                <MessageSquare aria-hidden="true" /> Chat
              </LinkButton>
            ) : null}
            {order.accessToken && order.status !== "draft" ? (
              <LinkButton variant="outline" href={`/order/${order.accessToken}`} target="_blank">
                Customer&apos;s page
              </LinkButton>
            ) : null}
            <PrintButton />
            {order.whatsappPhone ? (
              <AnchorButton href={`https://wa.me/${order.whatsappPhone}`} target="_blank" rel="noopener noreferrer">
                <ExternalLink aria-hidden="true" /> Open in WhatsApp
              </AnchorButton>
            ) : null}
          </div>
        }
      />

      <Card role="region" aria-labelledby="items-heading" className={PRINT_CARD}>
        <CardHeader>
          <CardTitle>
            <h2 id="items-heading" className="flex items-center gap-2">
              <Package className="size-4" aria-hidden="true" /> Items
            </h2>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">Item</TableHead>
                <TableHead scope="col">Size</TableHead>
                <TableHead scope="col" className="text-right">Qty</TableHead>
                <TableHead scope="col" className="text-right">Price</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {order.items.map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="min-w-40 whitespace-normal">
                    {item.productId ? (
                      <Link href={`/admin/products/${item.productId}`} className={LINK}>
                        {item.name}
                      </Link>
                    ) : (
                      <span className="font-medium">{item.name}</span>
                    )}
                    <span className="text-xs text-muted-foreground"> · {item.sku}</span>
                  </TableCell>
                  <TableCell>{item.size}</TableCell>
                  <TableCell className="text-right tabular-nums">{item.quantity}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatPrice(item.unitPricePkr * item.quantity)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell colSpan={3} className="font-normal text-muted-foreground">Items</TableCell>
                <TableCell className="text-right tabular-nums">{formatPrice(order.itemsTotalPkr)}</TableCell>
              </TableRow>
              <TableRow>
                <TableCell colSpan={3} className="font-normal text-muted-foreground">Delivery</TableCell>
                <TableCell className="text-right tabular-nums">{fee === null ? "to confirm" : fee === 0 ? "free" : formatPrice(fee)}</TableCell>
              </TableRow>
              <TableRow>
                <TableHead scope="row" colSpan={3}>
                  Total{fee === null ? " (without delivery)" : ""}
                </TableHead>
                <TableCell className="text-right font-semibold tabular-nums">{formatPrice(total)}</TableCell>
              </TableRow>
            </TableFooter>
          </Table>
          <p className="text-xs text-muted-foreground">Prices as they were when the customer ordered.</p>
        </CardContent>
      </Card>

      {/* The history stays off the printed slip: it names the staff and repeats internal notes. */}
      <div className={`grid grid-cols-1 gap-6 lg:grid-cols-2 print:gap-4 ${history.ready ? "print:grid-cols-1" : "print:grid-cols-2"}`}>
        <Card role="region" aria-labelledby="deliver-heading" className={PRINT_CARD}>
          <CardHeader>
            <CardTitle>
              <h2 id="deliver-heading">Deliver to</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Facts>
              <dt>Name</dt>
              <dd>{order.customerName ?? "—"}</dd>
              <dt>Phone</dt>
              <dd>
                {order.phone ? (
                  <a href={`tel:+${order.phone}`} className={LINK}>
                    {formatPhone(order.phone)}
                  </a>
                ) : (
                  "—"
                )}
              </dd>
              <dt>Address</dt>
              <dd>{order.address ?? "—"}</dd>
              <dt>City</dt>
              <dd>{order.city ?? "—"}</dd>
              {order.email ? (
                <>
                  <dt>Email</dt>
                  <dd>
                    <a href={`mailto:${order.email}`} className={LINK}>
                      {order.email}
                    </a>
                  </dd>
                </>
              ) : null}
              {order.trackingNumber ? (
                <>
                  <dt>Tracking</dt>
                  <dd>{order.trackingNumber}</dd>
                </>
              ) : null}
              <dt>Came from</dt>
              <dd>{ORDER_CHANNEL_LABELS[order.channel]}</dd>
              {influencers && (influencers.length > 0 || sentBy) ? (
                <>
                  <dt id="sent-by-label">Sent by</dt>
                  <dd>
                    <span className="hidden print:inline">{sentBy?.name ?? "—"}</span>
                    <div className="print:hidden">
                      <InfluencerCredit current={order.influencerId} choices={influencers} action={creditOrder.bind(null, order.id)} labelId="sent-by-label" />
                      {sentBy ? (
                        <Link href={`/admin/influencers/${sentBy.id}`} className="mt-1 inline-block text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
                          See {sentBy.name}&apos;s numbers
                        </Link>
                      ) : null}
                    </div>
                  </dd>
                </>
              ) : null}
              {order.payment ? (
                <>
                  <dt>Payment</dt>
                  <dd>{PAYMENT_LABELS[order.payment]}</dd>
                </>
              ) : null}
              <dt>Customer note</dt>
              <dd>{order.note ?? "—"}</dd>
              {order.cancelReason ? (
                <>
                  <dt>Cancelled because</dt>
                  <dd>{order.cancelReason}</dd>
                </>
              ) : null}
            </Facts>
          </CardContent>
        </Card>

        {history.ready ? (
          <Card role="region" aria-labelledby="history-heading" className="print:hidden">
            <CardHeader>
              <CardTitle>
                <h2 id="history-heading">History</h2>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <OrderHistory events={history.events} more={history.more} />
            </CardContent>
          </Card>
        ) : (
          <Card role="region" aria-labelledby="timeline-heading" className={PRINT_CARD}>
            <CardHeader>
              <CardTitle>
                <h2 id="timeline-heading">Timeline</h2>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <Facts>
                <dt>Cart started</dt>
                <dd>{formatTime(order.times.created)}</dd>
                <dt>Placed</dt>
                <dd>{formatTime(order.times.placed)}</dd>
                <dt>Confirmed</dt>
                <dd>{formatTime(order.times.confirmed)}</dd>
                {order.packingReady ? (
                  <>
                    <dt>Packed</dt>
                    <dd>{formatTime(order.times.packed)}</dd>
                  </>
                ) : null}
                <dt>Shipped</dt>
                <dd>{formatTime(order.times.shipped)}</dd>
                <dt>Delivered</dt>
                <dd>{formatTime(order.times.delivered)}</dd>
                {order.times.cancelled ? (
                  <>
                    <dt>Cancelled</dt>
                    <dd>{formatTime(order.times.cancelled)}</dd>
                  </>
                ) : null}
              </Facts>
            </CardContent>
          </Card>
        )}
      </div>

      <Card role="region" aria-labelledby="next-heading" className="print:hidden">
        <CardHeader>
          <CardTitle>
            <h2 id="next-heading">Next step</h2>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {order.status === "draft" ? <p>The customer is still filling this cart in with the bot; it isn&apos;t an order yet.</p> : null}
          {order.status === "placed" ? (
            <>
              <p>The customer confirmed this order. Check it, then confirm: that takes the items out of stock.</p>
              <OrderActionForm action={confirmOrder.bind(null, order.id)} label="Confirm order" pendingLabel="Confirming…" />
            </>
          ) : null}
          {order.status === "confirmed" && order.packingReady ? (
            <>
              <p>Pack the items, then mark the order as packed. It waits under Packed until the courier collects it.</p>
              <OrderActionForm action={markPacked.bind(null, order.id)} label="Mark as packed" pendingLabel="Saving…" notifyByDefault={false} />
              <details>
                <summary className={DISCLOSURE}>Skip packing and mark as shipped</summary>
                <div className="pt-4">{shipForm}</div>
              </details>
            </>
          ) : null}
          {order.status === "confirmed" && !order.packingReady ? shipForm : null}
          {order.status === "packed" ? (
            <>
              <p>Packed and waiting for the courier. Mark it as shipped once it&apos;s handed over.</p>
              {shipForm}
            </>
          ) : null}
          {order.status === "shipped" ? <OrderActionForm action={markDelivered.bind(null, order.id)} label="Mark as delivered" pendingLabel="Saving…" notifyByDefault={false} /> : null}
          {order.status === "delivered" ? <p>Delivered. Nothing left to do.</p> : null}
          {order.status === "cancelled" ? <p>Cancelled{order.cancelReason ? `: ${order.cancelReason}` : "."}</p> : null}
          {cancellable ? (
            <>
              <Separator />
              <details>
                <summary className={DISCLOSURE}>Cancel this order</summary>
                <div className="pt-4">
                  <OrderActionForm
                    action={cancelOrder.bind(null, order.id)}
                    label="Cancel order"
                    pendingLabel="Cancelling…"
                    variant="destructive"
                    extraLabel="Reason (optional, the customer sees it)"
                    confirm={{
                      title: `Cancel order #${order.number}?`,
                      description: stockTaken ? "Its items go back into stock." : undefined,
                      cancelLabel: "Keep order",
                    }}
                    notifyByDefault={order.status !== "draft"}
                  />
                </div>
              </details>
            </>
          ) : null}
        </CardContent>
      </Card>

      <Card role="region" aria-labelledby="note-heading" className={PRINT_CARD}>
        <CardHeader>
          <CardTitle>
            <h2 id="note-heading">Internal note</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <NoteForm key={order.internalNote ?? ""} action={saveOrderNote.bind(null, order.id)} note={order.internalNote} />
        </CardContent>
      </Card>
    </PageBody>
  );
}
