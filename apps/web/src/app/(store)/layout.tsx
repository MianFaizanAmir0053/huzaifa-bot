import type { Metadata } from "next";
import { Gloock, Hanken_Grotesk } from "next/font/google";
import Link from "next/link";
import { getAppBaseUrl } from "@/config/env";
import { getShop, loadStoreItems } from "@/storefront/catalog";
import { categoryTiles, isOnSale } from "@/storefront/filter";
import { liveLandingPages, upcomingDrops } from "@/storefront/landing";
import { landingHref } from "@/landing/pages";
import { formatRs, titleCase } from "@/storefront/types";
import { BagDrawer } from "./_components/bag-drawer";
import { StoreHeader } from "./_components/store-header";
import { VisitCounter } from "./_components/visit-counter";
import "./store.css";

const display = Gloock({ weight: "400", subsets: ["latin"], variable: "--font-display", display: "swap" });
const body = Hanken_Grotesk({ subsets: ["latin"], variable: "--font-body", display: "swap" });

// Prices and stock are always current.
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const shop = await getShop();
  const name = shop.shopName || "Shop";
  const description = shop.storefront.heroText || shop.about || `Shop ${name} online.`;
  const base = getAppBaseUrl();
  return {
    metadataBase: base ? new URL(base) : undefined,
    title: { default: name, template: `%s · ${name}` },
    description,
    openGraph: { siteName: name, type: "website", locale: "en_PK", title: name, description },
  };
}

export default async function StoreLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const [shop, items, collections, drops] = await Promise.all([getShop(), loadStoreItems().catch(() => []), liveLandingPages(), upcomingDrops()]);
  const hasCollections = collections.length + drops.length > 0;
  const categories = categoryTiles(items);
  const { storefront } = shop;
  const name = shop.shopName || "Shop";
  const socials = [
    { label: "Instagram", href: storefront.instagramUrl },
    { label: "Facebook", href: storefront.facebookUrl },
    { label: "TikTok", href: storefront.tiktokUrl },
    { label: "WhatsApp", href: storefront.whatsappNumber ? `https://wa.me/${storefront.whatsappNumber}` : "" },
  ].filter((social) => social.href);

  return (
    <div className={`store ${display.variable} ${body.variable}`}>
      <a className="skip-link" href="#content">Skip to content</a>
      {storefront.announcement ? <p className="announcement">{storefront.announcement}</p> : null}
      <StoreHeader
        shopName={name}
        categories={categories.map((category) => ({ label: titleCase(category.value), href: `/shop?category=${encodeURIComponent(category.value)}` }))}
        collections={collections
          .filter((page) => page.featured)
          .slice(0, 2)
          .map((page) => ({ label: page.title, href: landingHref(page.slug) }))}
        hasCollections={hasCollections}
        hasSale={items.some(isOnSale)}
      />
      <div id="content" tabIndex={-1}>{children}</div>
      <footer className="store-footer">
        <div className="ajrak-band" aria-hidden="true" />
        <div className="footer-grid wrap">
          <div className="footer-about">
            <p className="wordmark">{name}</p>
            {shop.about ? <p>{shop.about}</p> : null}
            {shop.address ? <p>{shop.address}</p> : null}
          </div>
          <nav aria-label="Shop">
            <h2>Shop</h2>
            <ul>
              <li><Link href="/shop">Everything</Link></li>
              {hasCollections ? <li><Link href="/collections">Collections</Link></li> : null}
              {categories.slice(0, 6).map((category) => (
                <li key={category.value}><Link href={`/shop?category=${encodeURIComponent(category.value)}`}>{titleCase(category.value)}</Link></li>
              ))}
            </ul>
          </nav>
          <nav aria-label="Help">
            <h2>Help</h2>
            <ul>
              <li><Link href="/track">Track an order</Link></li>
              <li><Link href="/help#delivery">Delivery</Link></li>
              <li><Link href="/help#returns">Returns and exchange</Link></li>
              <li><Link href="/help#payment">Payment</Link></li>
              {storefront.sizeGuide ? <li><Link href="/help#sizes">Size guide</Link></li> : null}
              <li><Link href="/help#contact">Contact</Link></li>
            </ul>
          </nav>
          {socials.length ? (
            <nav aria-label="Follow">
              <h2>Find us</h2>
              <ul>
                {socials.map((social) => (
                  <li key={social.label}><a href={social.href} target="_blank" rel="noreferrer">{social.label}</a></li>
                ))}
              </ul>
            </nav>
          ) : null}
        </div>
        <p className="footer-base wrap">
          <span>© {new Date().getFullYear()} {name}</span>
          {shop.freeDeliveryFromPkr !== null ? <span>Free delivery from {formatRs(shop.freeDeliveryFromPkr)}</span> : null}
        </p>
      </footer>
      <BagDrawer checkoutEnabled={storefront.checkoutEnabled} whatsappNumber={storefront.whatsappNumber} />
      <VisitCounter />
    </div>
  );
}
