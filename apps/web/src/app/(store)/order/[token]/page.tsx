import { Check } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formatPhone } from "@/orders/cart";
import { getShop } from "@/storefront/catalog";
import { PAYMENT_LABELS } from "@/storefront/checkout";
import { getCustomerOrder, type CustomerOrder } from "@/storefront/orders";
import { formatRs } from "@/storefront/types";

export const metadata: Metadata = { title: "Your order", robots: { index: false, follow: false }, referrer: "no-referrer" };

const STEPS = [
  { key: "placed", label: "Received" },
  { key: "confirmed", label: "Confirmed" },
  { key: "packed", label: "Packed" },
  { key: "shipped", label: "On its way" },
  { key: "delivered", label: "Delivered" },
] as const;

const MESSAGES: Record<CustomerOrder["status"], string> = {
  draft: "",
  placed: "We have your order and will confirm it with you shortly.",
  confirmed: "Your order is confirmed and being packed.",
  packed: "Your order is packed and will be handed to the courier soon.",
  shipped: "Your parcel is on its way.",
  delivered: "Delivered. Thank you for shopping with us.",
  cancelled: "This order was cancelled.",
};

const when = (iso: string) => new Date(iso).toLocaleString("en-PK", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Karachi" });

export default async function OrderPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ token }, query] = await Promise.all([params, searchParams]);
  const [order, shop] = await Promise.all([getCustomerOrder(token), getShop()]);
  if (!order) notFound();

  const isNew = query.new === "1" && order.status === "placed";
  // Shops that haven't switched packing on don't show the step.
  const steps = STEPS.filter((step) => step.key !== "packed" || order.packing);
  const reached = steps.findIndex((step) => step.key === order.status);
  const tracking = order.trackingNumber && (order.status === "shipped" || order.status === "delivered") ? order.trackingNumber : null;
  const { whatsappNumber, bankDetails } = shop.storefront;
  const total = order.itemsTotalPkr + (order.deliveryFeePkr ?? 0);

  return (
    <main className="wrap order-page">
      <div className="order-head">
        <h1>{isNew ? `Thank you${order.name ? `, ${order.name.split(" ")[0]}` : ""}` : `Order #${order.number}`}</h1>
        <p>{isNew ? `Your order number is #${order.number}. ` : ""}{MESSAGES[order.status]}</p>
        {order.status === "cancelled" && order.cancelReason ? <p>Reason: {order.cancelReason}</p> : null}
        {tracking ? <p>Courier tracking number: <strong>{tracking}</strong></p> : null}
      </div>

      {order.status !== "cancelled" ? (
        <ol className="order-steps">
          {steps.map((step, index) => {
            const done = index <= reached;
            const time = order.times[step.key];
            return (
              <li key={step.key} className={done ? "done" : undefined} aria-current={index === reached ? "step" : undefined}>
                <span className="step-dot" aria-hidden="true">{done ? <Check size={14} /> : null}</span>
                <strong>{step.label}<span className="sr-only">{done ? ", done" : ", not yet"}</span></strong>
                <span>{done && time ? when(time) : ""}</span>
              </li>
            );
          })}
        </ol>
      ) : null}

      {order.payment === "bank_transfer" && bankDetails && order.status === "placed" ? (
        <section className="notice bank">
          <h2>Pay {order.deliveryFeePkr === null ? "after we confirm the delivery charge" : formatRs(total)} by bank transfer</h2>
          <p className="pre">{bankDetails}</p>
          <p>Use order #{order.number} as the reference.</p>
        </section>
      ) : null}

      <div className="order-grid">
        <section>
          <h2>Items</h2>
          <ul className="bag-lines">
            {order.items.map((item, index) => (
              <li key={`${item.sku}-${item.size}-${index}`}>
                <span className="bag-thumb">{item.image ? <Image src={item.image} alt="" width={84} height={112} /> : null}</span>
                <div className="bag-line">
                  {item.href ? <Link href={item.href} className="bag-name">{item.name}</Link> : <span className="bag-name">{item.name}</span>}
                  <p className="bag-meta">Size {item.size} · {item.quantity} × {formatRs(item.unitPricePkr)}</p>
                  <div className="bag-row"><span className="bag-price">{formatRs(item.unitPricePkr * item.quantity)}</span></div>
                </div>
              </li>
            ))}
          </ul>
          <dl className="totals">
            <div><dt>Items</dt><dd>{formatRs(order.itemsTotalPkr)}</dd></div>
            <div><dt>Delivery</dt><dd>{order.deliveryFeePkr === null ? "We confirm it with you" : order.deliveryFeePkr === 0 ? "Free" : formatRs(order.deliveryFeePkr)}</dd></div>
            <div className="grand"><dt>Total</dt><dd>{formatRs(total)}</dd></div>
          </dl>
        </section>
        <section>
          <h2>Delivering to</h2>
          <address>
            {order.name}<br />
            {order.address}<br />
            {order.city}<br />
            {order.phone ? formatPhone(order.phone) : null}
          </address>
          {order.note ? <p className="muted-text">Note: {order.note}</p> : null}
          {order.payment ? <p>{PAYMENT_LABELS[order.payment]}</p> : null}
          <p className="muted-text">Keep this page&apos;s address to come back to your order. Only you have it.</p>
          <div className="order-actions">
            {whatsappNumber ? <a className="button ghost" href={`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(`Assalam o Alaikum, about my order #${order.number}:`)}`} target="_blank" rel="noreferrer">Message us about this order</a> : null}
            <Link href="/shop" className="button">Keep shopping</Link>
          </div>
        </section>
      </div>
    </main>
  );
}
