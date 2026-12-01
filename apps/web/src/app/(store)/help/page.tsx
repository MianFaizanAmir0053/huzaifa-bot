import type { Metadata } from "next";
import Link from "next/link";
import { getShop } from "@/storefront/catalog";
import { formatRs } from "@/storefront/types";
import { formatPhone } from "@/orders/cart";
import { shopStatus } from "@/shop/settings";

export const metadata: Metadata = { title: "Delivery, returns and contact" };

const ASK = "Message us and we'll tell you.";

export default async function HelpPage() {
  const shop = await getShop();
  const { storefront } = shop;
  const status = shopStatus(shop, new Date());
  const fee = shop.deliveryFeePkr === null ? "" : shop.deliveryFeePkr === 0 ? "Delivery is free." : `Delivery is ${formatRs(shop.deliveryFeePkr)}${shop.freeDeliveryFromPkr !== null ? `, and free from ${formatRs(shop.freeDeliveryFromPkr)}` : ""}.`;
  const sections = [
    { id: "delivery", title: "Delivery", text: [shop.delivery, fee].filter(Boolean).join("\n\n") || ASK },
    { id: "payment", title: "Payment", text: shop.payment || [storefront.codEnabled ? "Cash on delivery." : "", storefront.bankDetails ? "Bank transfer." : ""].filter(Boolean).join(" ") || ASK },
    { id: "returns", title: "Returns and exchange", text: shop.returns || ASK },
    ...(storefront.sizeGuide ? [{ id: "sizes", title: "Size guide", text: storefront.sizeGuide }] : []),
    ...(shop.otherFaq ? [{ id: "more", title: "Other questions", text: shop.otherFaq }] : []),
  ];

  return (
    <main className="wrap help">
      <h1>Delivery, returns and contact</h1>
      <div className="help-grid">
        <nav aria-label="On this page">
          <ul>
            {sections.map((section) => <li key={section.id}><a href={`#${section.id}`}>{section.title}</a></li>)}
            <li><a href="#contact">Contact</a></li>
          </ul>
        </nav>
        <div>
          {sections.map((section) => (
            <section key={section.id} id={section.id}>
              <h2>{section.title}</h2>
              <p className="pre">{section.text}</p>
            </section>
          ))}
          <section id="contact">
            <h2>Contact</h2>
            <p>{status.open ? "We're open now" : `We're closed now and back ${status.nextOpenLabel}`}. Hours are {status.hoursLabel}, Pakistan time.</p>
            <ul className="contact-list">
              {storefront.whatsappNumber ? <li><a href={`https://wa.me/${storefront.whatsappNumber}`} target="_blank" rel="noreferrer">WhatsApp {formatPhone(storefront.whatsappNumber)}</a></li> : null}
              {storefront.email ? <li><a href={`mailto:${storefront.email}`}>{storefront.email}</a></li> : null}
              {shop.address ? <li>{shop.address}</li> : null}
              <li><Link href="/track">Track an order</Link></li>
            </ul>
          </section>
        </div>
      </div>
    </main>
  );
}
