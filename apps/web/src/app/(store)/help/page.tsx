import type { Metadata } from "next";
import { getShop } from "@/storefront/catalog";
import { formatRs } from "@/storefront/types";
import { shopChatHref } from "@/storefront/chat";
import { guideBlocks } from "@/storefront/sizes";
import { formatPhone } from "@/lib/phone";
import { shopStatus } from "@/shop/settings";
import { SizeGuide } from "../_components/size-guide";

export const metadata: Metadata = { title: "Delivery, returns and contact" };

export default async function HelpPage() {
  const shop = await getShop();
  const { storefront } = shop;
  const status = shopStatus(shop, new Date());
  const chat = shopChatHref(storefront.whatsappNumber);
  const fee = shop.deliveryFeePkr === null ? "" : shop.deliveryFeePkr === 0 ? "Delivery is free." : `Delivery is ${formatRs(shop.deliveryFeePkr)}${shop.freeDeliveryFromPkr !== null ? `, and free from ${formatRs(shop.freeDeliveryFromPkr)}` : ""}.`;
  const sections = [
    { id: "delivery", title: "Delivery", text: [shop.delivery, fee].filter(Boolean).join("\n\n") },
    { id: "payment", title: "Payment", text: shop.payment },
    { id: "returns", title: "Returns and exchange", text: shop.returns },
    ...(storefront.sizeGuide ? [{ id: "sizes", title: "Size guide", text: storefront.sizeGuide }] : []),
    ...(shop.otherFaq ? [{ id: "more", title: "Other questions", text: shop.otherFaq }] : []),
  ];

  return (
    <main className="help wrap">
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
              {section.id === "sizes" ? <SizeGuide blocks={guideBlocks(section.text)} /> : section.text ? <p className="pre">{section.text}</p> : <p>{chat ? <a href={chat} target="_blank" rel="noreferrer">Ask us on WhatsApp</a> : "Message us"} and we&apos;ll tell you.</p>}
            </section>
          ))}
          <section id="contact">
            <h2>Contact</h2>
            <p>{status.open ? "We're open now" : `We're closed now and back ${status.nextOpenLabel}`}. Hours are {status.hoursLabel}, Pakistan time.</p>
            <ul className="contact-list">
              {chat ? <li><a href={chat} target="_blank" rel="noreferrer">WhatsApp {formatPhone(storefront.whatsappNumber)}</a></li> : null}
              {storefront.email ? <li><a href={`mailto:${storefront.email}`}>{storefront.email}</a></li> : null}
              {shop.address ? <li>{shop.address}</li> : null}
            </ul>
          </section>
        </div>
      </div>
    </main>
  );
}
