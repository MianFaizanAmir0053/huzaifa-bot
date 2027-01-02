import type { Metadata } from "next";
import { Bodoni_Moda } from "next/font/google";
import { getAppBaseUrl } from "@/config/env";
import { productImagePublicUrl } from "@/lib/supabase/service";
import { getShop, loadStoreItems } from "@/storefront/catalog";
import { shopChatHref } from "@/storefront/chat";
import { categoryTiles, hasNewArrivals, isOnSale } from "@/storefront/filter";
import { drawingOf } from "@/storefront/garments";
import { homeOf } from "@/storefront/home";
import { categoryName, formatRs, shopCategoryHref } from "@/storefront/types";
import { Motion } from "./_components/motion";
import { StoreHeader, type MenuTile } from "./_components/store-header";
import { StoreLink } from "./_components/store-link";
import { WhatsAppIcon } from "./_components/whatsapp-icon";
import "./store.css";

// Headings and the shop's name; everything else is in Archivo (app/layout.tsx).
const bodoni = Bodoni_Moda({ subsets: ["latin"], style: ["normal", "italic"], axes: ["opsz"], variable: "--font-bodoni", display: "swap" });

// Prices and stock are always current.
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const shop = await getShop();
  const name = shop.shopName || "Shop";
  const description = shop.storefront.heroText || shop.about || `Browse ${name} and ask about any piece on WhatsApp.`;
  const base = getAppBaseUrl();
  return {
    metadataBase: base ? new URL(base) : undefined,
    title: { default: name, template: `%s · ${name}` },
    description,
    openGraph: { siteName: name, type: "website", locale: "en_PK", title: name, description },
  };
}

export default async function StoreLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const [shop, items] = await Promise.all([getShop(), loadStoreItems().catch(() => [])]);
  const categories = categoryTiles(items);
  const { season, kids, brands } = homeOf(items);
  const { storefront } = shop;
  const name = shop.shopName || "Shop";
  const chat = shopChatHref(storefront.whatsappNumber);
  const announcement = storefront.announcement || (chat ? "Pick your size, order on WhatsApp" : "");
  const tiles: MenuTile[] = [];
  if (season) tiles.push({ label: season.value === "winter" ? "Winter" : "Summer", href: season.href, count: season.count, piece: { image: season.cover?.imagePaths[0] ? productImagePublicUrl(season.cover.imagePaths[0]) : null, drawing: season.cover ? drawingOf(season.cover) : { garment: "tee", cloth: null, pale: false } } });
  if (kids) tiles.push({ label: "Kids", href: kids.href, count: kids.count, piece: { image: null, drawing: { garment: "tee", cloth: null, pale: false } } });
  const socials = [
    { label: "Instagram", href: storefront.instagramUrl },
    { label: "Facebook", href: storefront.facebookUrl },
    { label: "TikTok", href: storefront.tiktokUrl },
  ].filter((social) => social.href);

  return (
    <div className={`store ${bodoni.variable}`}>
      <a className="skip-link" href="#content">Skip to content</a>
      {announcement ? <p className="announcement">{chat ? <a href={chat} target="_blank" rel="noreferrer"><WhatsAppIcon size={18} />{announcement}</a> : announcement}</p> : null}
      <StoreHeader
        shopName={name}
        categories={categories.map((category) => ({ label: categoryName(category.value), href: shopCategoryHref(category.value), count: category.count }))}
        tiles={tiles}
        brands={brands.map((brand) => ({ label: brand.name, href: brand.href }))}
        total={items.length}
        hasNew={hasNewArrivals(items)}
        hasSale={items.some(isOnSale)}
        chatHref={chat}
      />
      <div id="content" tabIndex={-1}>{children}</div>
      <Motion />
      <footer className="store-footer wrap">
        {chat ? <a href={chat} className="footer-ask" data-rise="" target="_blank" rel="noreferrer">Can’t find it? Ask us on WhatsApp</a> : null}
        {shop.about || shop.address ? (
          <div className="footer-about">
            {shop.about ? <p>{shop.about}</p> : null}
            {shop.address ? <p>{shop.address}</p> : null}
          </div>
        ) : null}
        <nav aria-label="Help">
          <ul className="footer-links">
            <li><StoreLink href="/help#delivery">Delivery</StoreLink></li>
            <li><StoreLink href="/help#returns">Returns and exchange</StoreLink></li>
            <li><StoreLink href="/help#payment">Payment</StoreLink></li>
            {storefront.sizeGuide ? <li><StoreLink href="/help#sizes">Size guide</StoreLink></li> : null}
            <li><StoreLink href="/help#contact">Contact</StoreLink></li>
            {socials.map((social) => (
              <li key={social.label}><a href={social.href} target="_blank" rel="noreferrer">{social.label}</a></li>
            ))}
          </ul>
        </nav>
        <p className="footer-base">
          <span>© {new Date().getFullYear()} {name}</span>
          {shop.freeDeliveryFromPkr !== null ? <span>Free delivery from {formatRs(shop.freeDeliveryFromPkr)}</span> : null}
        </p>
      </footer>
    </div>
  );
}
