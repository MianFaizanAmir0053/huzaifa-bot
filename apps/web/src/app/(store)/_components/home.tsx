import { ArrowRight } from "lucide-react";
import { ViewTransition } from "react";
import { productImagePublicUrl } from "@/lib/supabase/service";
import type { ShopSettings } from "@/shop/settings";
import { colorwaysOf, toStoreProduct } from "@/storefront/catalog";
import type { StoreItem } from "@/storefront/filter";
import { drawingOf, garmentFor } from "@/storefront/garments";
import { countLine, homeOf } from "@/storefront/home";
import { recordedSizes, sizeToOpen } from "@/storefront/sizes";
import { categoryName, EVERYTHING, formatRs, productHref } from "@/storefront/types";
import { BrandWall } from "./brand-wall";
import { Garment } from "./garment";
import { BrandBanner, type Door, Doors, type Piece, SizeShelf, SlidingShelf, TagRail } from "./home-parts";
import { ProductCard } from "./product-card";
import { StoreLink } from "./store-link";

// The front page: the kinds of clothing there are, one after the other. What it shows is picked in storefront/home.ts;
// the headline and the line under it can be the shop's own (Admin, Website).

const pieceOf = (item: StoreItem, size: string | null = null, path = item.imagePaths[0]): Piece => {
  const open = sizeToOpen(item, size);
  return {
    href: `${productHref(item.sku)}${open ? `?size=${encodeURIComponent(open)}` : ""}`,
    name: item.name,
    pricePkr: item.pricePkr,
    image: path ? productImagePublicUrl(path) : null,
    drawing: drawingOf(item),
  };
};

// One large and six small (store.css).
const BRANDS_ON_WALL = 7;

const drawnAs = (category: string) => ({ garment: garmentFor(category), cloth: null, pale: false });

// In the middle of a line: "jackets", but "T-shirts".
const inLine = (name: string) => name.replace(/^[A-Z](?=[a-z])/, (letter) => letter.toLowerCase());

function TypeTile({ label, note, href, garment }: { label: string; note: string; href: string; garment: string }) {
  return (
    <StoreLink href={href} className="type-tile">
      <span className="picture"><Garment drawing={drawnAs(garment)} /></span>
      <span className="type-name">{label}</span>
      <span className="type-note">{note}</span>
    </StoreLink>
  );
}

export function Home({ items, shop, origin }: { items: StoreItem[]; shop: ShopSettings; origin: string }) {
  const { season, kids, hero, doors, types, shelves, rail, brands, sizes } = homeOf(items);
  const { whatsappNumber, heroTitle, heroText } = shop.storefront;
  const whatsapp = { number: whatsappNumber, origin };
  const main = season ?? { value: null, count: items.length, href: EVERYTHING };

  const opening: Door = {
    label: main.value === "winter" ? "Winter" : main.value === "summer" ? "Summer" : "Everything",
    heading: <h1>{heroTitle || <>{main.value ? `${main.value === "winter" ? "Winter" : "Summer"} is in. ` : "Find your fit. "}<em>Pick your size.</em></>}</h1>,
    line: heroText || shop.about || `${main.count.toLocaleString("en")} ${main.value ? `${main.value} ` : ""}pieces in the shop right now.`,
    href: main.href,
    action: main.value ? `Shop ${main.value}` : "See everything",
    pieces: hero.map((item) => pieceOf(item)),
    drawing: drawnAs(main.value === "summer" ? "t-shirt" : "hoodie"),
    sizes: [],
  };
  const kinds = doors.map((door): Door => ({
    label: categoryName(door.value),
    line: countLine(door),
    href: door.href,
    action: `Shop ${inLine(categoryName(door.value))}`,
    pieces: door.pictures.map(({ item, path }) => pieceOf(item, null, path)),
    drawing: drawnAs(door.value),
    sizes: door.sizes,
  }));

  return (
    <ViewTransition enter="page" exit="page" default="none">
      <main className="home">
        <Doors doors={[opening, ...kinds]} />
        {brands.length > 3 ? <BrandBanner brands={brands.map(({ name, href }) => ({ name, href }))} /> : null}

        {types.length ? (
          <section className="home-part wrap">
            <SlidingShelf title={<h2>What are you <em>looking for?</em></h2>} link={<StoreLink href={EVERYTHING} className="more-link">Everything</StoreLink>} className="types">
              {types.map((type) => <TypeTile key={type.value} label={categoryName(type.value)} note={`${type.count}, from ${formatRs(type.fromPkr)}`} href={type.href} garment={type.value} />)}
              {kids ? <TypeTile label="Kids" note={String(kids.count)} href={kids.href} garment="t-shirt" /> : null}
            </SlidingShelf>
          </section>
        ) : null}

        {shelves.map((shelf) => (
          <section key={shelf.value} className="home-part wrap">
            <SlidingShelf
              title={<div><h2>{categoryName(shelf.value)}</h2><p className="head-note">{countLine(shelf)}</p></div>}
              link={<StoreLink href={shelf.href} className="more-link">See all</StoreLink>}
            >
              {shelf.pieces.map((item) => <ProductCard key={item.id} product={toStoreProduct(item)} colorways={colorwaysOf(items, item)} whatsapp={whatsapp} />)}
              <StoreLink href={shelf.href} className="shelf-end"><span>See all {inLine(categoryName(shelf.value))}</span><ArrowRight size={34} strokeWidth={1.5} aria-hidden="true" /></StoreLink>
            </SlidingShelf>
          </section>
        ))}

        {sizes.length ? (
          <section className="home-part size-band">
            <div className="wrap">
              <SizeShelf scales={sizes.map((scale) => ({ ...scale, sizes: scale.sizes.map((size) => ({ ...size, pieces: size.pieces.map((item) => pieceOf(item, size.value)) })) }))} />
            </div>
          </section>
        ) : null}

        {rail.length ? (
          <section className="home-part rail-band">
            <div className="wrap">
              <TagRail
                title={<h2>On <em>the rail</em></h2>}
                rails={rail.map((shelf) => ({
                  label: categoryName(shelf.value),
                  line: `From ${formatRs(shelf.fromPkr)}`,
                  href: shelf.href,
                  all: `See all ${inLine(categoryName(shelf.value))}`,
                  tags: shelf.pieces.map((item) => ({ ...pieceOf(item), sizes: recordedSizes(item).flatMap(({ size, inStock }) => (inStock ? [size] : [])).slice(0, 5) })),
                }))}
              />
            </div>
          </section>
        ) : null}

        {brands.length > 1 ? (
          <section className="home-part wrap">
            <div className="home-head" data-rise=""><h2>Pick <em>your brand</em></h2>{brands.length > BRANDS_ON_WALL ? <StoreLink href="/brands" className="more-link">All brands</StoreLink> : null}</div>
            <BrandWall brands={brands.slice(0, BRANDS_ON_WALL)} />
          </section>
        ) : null}
      </main>
    </ViewTransition>
  );
}
