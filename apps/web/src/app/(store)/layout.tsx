import type { Metadata } from "next";
import { Bodoni_Moda } from "next/font/google";
import { getAppBaseUrl } from "@/config/env";
import { productImagePublicUrl } from "@/lib/supabase/service";
import { getShop, loadStoreItems } from "@/storefront/catalog";
import { shopChatHref } from "@/storefront/chat";
import { categoryTiles, hasNewArrivals, isOnSale } from "@/storefront/filter";
import { drawingOf } from "@/storefront/garments";
import { homeOf } from "@/storefront/home";
import { PREVIEW } from "@/storefront/page-meta";
import { categoryName, EVERYTHING, shopCategoryHref } from "@/storefront/types";
import { Motion } from "./_components/motion";
import { StoreFooter } from "./_components/store-footer";
import { StoreHeader, type MenuTile } from "./_components/store-header";
import { WhatsAppIcon } from "./_components/whatsapp-icon";
import "./store.css";

// Headings and the shop's name; everything else is in Archivo (app/layout.tsx).
const bodoni = Bodoni_Moda({ subsets: ["latin"], style: ["normal", "italic"], axes: ["opsz"], variable: "--font-bodoni", display: "swap" });

const FOOTER_KINDS = 6;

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
    openGraph: { siteName: name, type: "website", locale: "en_PK", title: name, description, images: [PREVIEW] },
    twitter: { card: "summary_large_image" },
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

  return (
    <div className={`store ${bodoni.variable}`}>
      <a className="skip-link" href="#content">Skip to content</a>
      {announcement ? <p className="announcement">{chat ? <a href={chat} target="_blank" rel="noreferrer"><WhatsAppIcon size={18} />{announcement}</a> : announcement}</p> : null}
      <StoreHeader
        shopName={name}
        categories={categories.map((category) => ({ label: categoryName(category.value), href: shopCategoryHref(category.value), count: category.count }))}
        tiles={tiles}
        brands={brands.slice(0, 6).map((brand) => ({ label: brand.name, href: brand.href }))}
        total={items.length}
        hasNew={hasNewArrivals(items)}
        hasSale={items.some(isOnSale)}
        chatHref={chat}
      />
      <div id="content" tabIndex={-1}>{children}</div>
      <Motion />
      <StoreFooter
        shop={shop}
        shopLinks={[
          ...(hasNewArrivals(items) ? [{ label: "New in", href: "/?sort=newest" }] : []),
          ...(items.some(isOnSale) ? [{ label: "Sale", href: "/?sale=1" }] : []),
          ...categories.slice(0, FOOTER_KINDS).map((category) => ({ label: categoryName(category.value), href: shopCategoryHref(category.value) })),
          ...(kids ? [{ label: "Kids", href: kids.href }] : []),
          { label: "Everything", href: EVERYTHING },
        ]}
      />
    </div>
  );
}
