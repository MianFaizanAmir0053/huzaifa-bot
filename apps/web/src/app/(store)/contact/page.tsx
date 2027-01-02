import { formatPhone } from "@/lib/phone";
import { oddHours, shopStatus } from "@/shop/settings";
import { getShop } from "@/storefront/catalog";
import { shopChatHref } from "@/storefront/chat";
import { pageMeta } from "@/storefront/page-meta";
import { mapHref } from "@/storefront/pages";
import { InfoPage } from "../_components/info-page";

export const generateMetadata = () => pageMeta("Contact", "How to reach us and when we're open.", "/contact");

const DAYS = { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" } as const;

export default async function ContactPage() {
  const shop = await getShop();
  const { storefront } = shop;
  const status = shopStatus(shop, new Date());
  const chat = shopChatHref(storefront.whatsappNumber);
  const closed = shop.closedDays.map((day) => DAYS[day]);
  return (
    <InfoPage href="/contact" title={<>Talk <em>to us</em></>} lead={chat ? "WhatsApp is the quickest way. Send a message, a photo or a voice note." : undefined}>
      <dl className="contact-facts" data-rise="">
        {chat ? <div><dt>WhatsApp</dt><dd><a href={chat} target="_blank" rel="noreferrer">{formatPhone(storefront.whatsappNumber)}</a></dd></div> : null}
        {storefront.email ? <div><dt>E-mail</dt><dd><a href={`mailto:${storefront.email}`}>{storefront.email}</a></dd></div> : null}
        {shop.address ? <div><dt>Shop</dt><dd><span className="pre">{shop.address}</span><a href={mapHref(shop.address)} className="contact-map" target="_blank" rel="noreferrer">Open in Maps</a></dd></div> : null}
        {oddHours(shop) ? null : (
          <div>
            <dt>Hours</dt>
            <dd>{status.hoursLabel}{closed.length ? <span className="contact-more">Closed on {closed.join(" and ")}</span> : null}<span className="contact-more">{status.open ? "We're open now" : `We're closed now and back ${status.nextOpenLabel}`}, Pakistan time</span></dd>
          </div>
        )}
      </dl>
    </InfoPage>
  );
}
