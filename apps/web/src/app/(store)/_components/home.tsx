import { productImagePublicUrl } from "@/lib/supabase/service";
import type { ShopSettings } from "@/shop/settings";
import { colorwaysOf, toStoreProduct } from "@/storefront/catalog";
import { productOrderText } from "@/storefront/chat";
import type { StoreItem } from "@/storefront/filter";
import { drawingOf, garmentFor } from "@/storefront/garments";
import { homeOf, type HomeCategory } from "@/storefront/home";
import { sizeToOpen } from "@/storefront/sizes";
import { categoryName, EVERYTHING, formatRs, productHref } from "@/storefront/types";
import { BrandPanels, Picture, SizeShelf, SlidingShelf, type Piece } from "./home-parts";
import { Garment } from "./garment";
import { ProductCard } from "./product-card";
import { StoreLink } from "./store-link";

// The front page. What it shows is picked in storefront/home.ts; the headline and the line under it can be the shop's
// own (Admin, Website).

const pieceOf = (item: StoreItem, size: string | null = null): Piece => {
  const open = sizeToOpen(item, size);
  return {
    href: `${productHref(item.sku)}${open ? `?size=${encodeURIComponent(open)}` : ""}`,
    name: item.name,
    pricePkr: item.pricePkr,
    image: item.imagePaths[0] ? productImagePublicUrl(item.imagePaths[0]) : null,
    drawing: drawingOf(item),
  };
};

const drawnAs = (category: string) => ({ garment: garmentFor(category), cloth: null, pale: false });

function CategoryTile({ category }: { category: HomeCategory }) {
  const { value, count, href, cover } = category;
  return (
    <li>
      <StoreLink href={href}>
        <Picture piece={cover ? pieceOf(cover) : { image: null, drawing: drawnAs(value) }} sizes="(min-width: 900px) 45vw, 50vw" />
        <span className="tile-name"><span>{categoryName(value)}</span><span className="facet-count">{count}</span></span>
      </StoreLink>
    </li>
  );
}

export function Home({ items, shop, origin }: { items: StoreItem[]; shop: ShopSettings; origin: string }) {
  const { season, hero, row, categories, moreCategories, brands, sizes } = homeOf(items);
  const { whatsappNumber, heroTitle, heroText } = shop.storefront;
  const whatsapp = { number: whatsappNumber, origin };
  const [lead, ...others] = row?.pieces ?? [];
  const sample = hero.find((item) => sizeToOpen(item, "L")) ?? hero[0];
  const main = season ?? { value: null, count: items.length, href: EVERYTHING };
  const order = whatsappNumber ? "Tap your size and the order goes to us on WhatsApp." : "";
  const text = heroText || shop.about || `${main.count.toLocaleString("en")} ${main.value ? `${main.value} ` : ""}pieces. ${order}`.trim();

  return (
    <main className="home">
      <section className="hero">
        <div className="hero-text">
          <h1>{heroTitle || <>{main.value === "winter" ? "Winter is in. " : main.value === "summer" ? "Summer is in. " : "Find your fit. "}<em>Pick your size.</em></>}</h1>
          <p>{text}</p>
          <StoreLink href={main.href} className="button go">{main.value ? `Shop ${main.value}` : "See everything"}</StoreLink>
        </div>
        <ul className="hero-pieces">
          {hero.map((item) => {
            const piece = pieceOf(item);
            return (
              <li key={item.id}>
                <StoreLink href={piece.href}>
                  <Picture piece={piece} sizes="(min-width: 900px) 16vw, 50vw" eager />
                  <span className="hero-caption"><span className="piece-name">{piece.name}</span><span className="piece-price">{formatRs(piece.pricePkr)}</span></span>
                </StoreLink>
              </li>
            );
          })}
        </ul>
      </section>

      {row && lead ? (
        <section className="home-part wrap">
          <SlidingShelf title={<h2>{categoryName(row.category)}</h2>} link={<StoreLink href={row.href} className="more-link">All {row.count}</StoreLink>}>
            <StoreLink href={productHref(lead.sku)} className="shelf-lead">
              <Picture piece={pieceOf(lead)} sizes="(min-width: 900px) 20vw, 43vw" />
              <span className="lead-text">
                <span className="lead-name">{lead.name}</span>
                <span className="piece-price">{formatRs(lead.pricePkr)}</span>
                <span className="more-link">See it</span>
              </span>
            </StoreLink>
            {others.map((item) => <ProductCard key={item.id} product={toStoreProduct(item)} colorways={colorwaysOf(items, item)} whatsapp={whatsapp} />)}
          </SlidingShelf>
        </section>
      ) : null}

      {categories.length ? (
        <section className="home-part wrap">
          <div className="home-head">
            <h2>Start with <em>a category</em></h2>
            <StoreLink href={EVERYTHING} className="more-link">Everything</StoreLink>
          </div>
          <ul className="category-tiles">{categories.map((category) => <CategoryTile key={category.value} category={category} />)}</ul>
          {moreCategories.length ? (
            <ul className="category-chips">
              {moreCategories.map(({ value, count, href }) => (
                <li key={value}><StoreLink href={href}><Garment drawing={drawnAs(value)} /><span>{categoryName(value)}</span><span className="facet-count">{count}</span></StoreLink></li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}

      {brands.length > 1 ? (
        <section className="home-part home-band">
          <div className="wrap">
            <div className="home-head"><h2>By <em>brand</em></h2></div>
            <BrandPanels brands={brands.map((brand) => ({ ...brand, pieces: brand.pieces.map((item) => pieceOf(item)) }))} />
          </div>
        </section>
      ) : null}

      {sizes.length ? (
        <section className="home-part size-band">
          <div className="wrap">
            <SizeShelf scales={sizes.map((scale) => ({ ...scale, sizes: scale.sizes.map((size) => ({ ...size, pieces: size.pieces.map((item) => pieceOf(item, size.value)) })) }))} />
          </div>
        </section>
      ) : null}

      {whatsappNumber && sample ? (
        <section className="home-part how-to-order wrap">
          <div>
            <h2>Order <em>in one message</em></h2>
            <ol>
              <li>Open a piece you like.</li>
              <li>Tap your size. Not sure? Tell us and we help you choose.</li>
              <li>WhatsApp opens with the order written. Press send and we confirm it there.</li>
            </ol>
          </div>
          {/* The very message the order button writes (chat.ts). */}
          <p className="order-message">{productOrderText(toStoreProduct(sample), sizeToOpen(sample, "L") ? { label: "L", value: "L" } : null, origin)}</p>
        </section>
      ) : null}
    </main>
  );
}
