import { formatPhone } from "@/lib/phone";
import { oddHours, shopStatus, type ShopSettings } from "@/shop/settings";
import { shopChatHref } from "@/storefront/chat";
import { mapHref, pagesOf } from "@/storefront/pages";
import { formatRs } from "@/storefront/types";
import { StoreLink } from "./store-link";
import { WhatsAppIcon } from "./whatsapp-icon";

type FooterLink = { label: string; href: string };

function Column({ title, links }: { title: string; links: FooterLink[] }) {
  if (!links.length) return null;
  return (
    <nav className="footer-column" aria-label={title}>
      <h2>{title}</h2>
      <ul>{links.map((link) => <li key={link.href}><StoreLink href={link.href}>{link.label}</StoreLink></li>)}</ul>
    </nav>
  );
}

// `shopLinks`: the kinds of clothing there are today. Whatever isn't filled in (address, e-mail, Instagram) is left out.
export function StoreFooter({ shop, shopLinks }: { shop: ShopSettings; shopLinks: FooterLink[] }) {
  const { storefront } = shop;
  const name = shop.shopName || "Shop";
  const chat = shopChatHref(storefront.whatsappNumber);
  const status = shopStatus(shop, new Date());
  const pages = pagesOf(shop);
  const pick = (...hrefs: string[]) => pages.filter((page) => hrefs.includes(page.href));
  const socials = [
    { label: "Instagram", href: storefront.instagramUrl },
    { label: "Facebook", href: storefront.facebookUrl },
    { label: "TikTok", href: storefront.tiktokUrl },
  ].filter((social) => social.href);

  return (
    <footer className="store-footer">
      <div className="wrap">
        {chat ? <a href={chat} className="footer-ask" data-rise="" target="_blank" rel="noreferrer">Can’t find it? <em>Ask us on WhatsApp</em></a> : null}
        <div className="footer-columns">
          <div className="footer-shop">
            <StoreLink href="/" className="wordmark">{name}</StoreLink>
            <p>{shop.about || `Pick your size here${chat ? ", order on WhatsApp" : ""}. Prices and stock come from the till in our shop.`}</p>
            <ul>
              {chat ? <li><a href={chat} target="_blank" rel="noreferrer"><WhatsAppIcon size={18} />{formatPhone(storefront.whatsappNumber)}</a></li> : null}
              {storefront.email ? <li><a href={`mailto:${storefront.email}`}>{storefront.email}</a></li> : null}
              {shop.address ? <li><a href={mapHref(shop.address)} target="_blank" rel="noreferrer">{shop.address}</a></li> : null}
              {oddHours(shop) ? null : <li className="footer-hours" data-open={status.open || undefined}>{status.open ? `Open now, ${status.hoursLabel}` : `Closed now, back ${status.nextOpenLabel}`}</li>}
            </ul>
            {socials.length ? <ul className="footer-socials">{socials.map((social) => <li key={social.label}><a href={social.href} target="_blank" rel="noreferrer">{social.label}</a></li>)}</ul> : null}
          </div>
          <Column title="Shop" links={shopLinks} />
          <Column title="Help" links={pick("/help", "/delivery", "/returns", "/size-guide", "/track")} />
          <Column title="The shop" links={[...pick("/about"), { label: "Brands", href: "/brands" }, ...pick("/contact", "/privacy", "/terms")]} />
        </div>
        <p className="footer-base">
          <span>© {new Date().getFullYear()} {name}</span>
          <span>{shop.freeDeliveryFromPkr !== null ? `Free delivery from ${formatRs(shop.freeDeliveryFromPkr)}` : "All prices in Pakistani rupees"}</span>
        </p>
      </div>
    </footer>
  );
}
