import Image from "next/image";
import Link from "next/link";
import { colorwaysOf, getShop, loadStoreItems, toStoreProduct } from "@/storefront/catalog";
import { isPale, swatch } from "@/storefront/colors";
import { categoryTiles, isInStock, isOnSale, type StoreItem } from "@/storefront/filter";
import { formatRs, titleCase } from "@/storefront/types";
import { productImagePublicUrl } from "@/lib/supabase/service";
import { KARACHI_LAUNCH_SHORT, pageItems } from "@/landing/pages";
import { landingImage, liveLandingPages, upcomingDrops } from "@/storefront/landing";
import { CollectionCard } from "./_components/collection-card";
import { ProductCard } from "./_components/product-card";

const newestFirst = (a: StoreItem, b: StoreItem) => b.createdAt.localeCompare(a.createdAt);

// One colour of each design, so a row doesn't show the same kurta three times.
function oneColorEach(items: readonly StoreItem[]): StoreItem[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (!item.styleGroup) return true;
    if (seen.has(item.styleGroup)) return false;
    seen.add(item.styleGroup);
    return true;
  });
}

function Row({ title, href, linkLabel, items, all, eager }: { title: string; href: string; linkLabel: string; items: StoreItem[]; all: StoreItem[]; eager?: boolean }) {
  if (!items.length) return null;
  return (
    <section className="home-row wrap">
      <div className="row-head">
        <h2>{title}</h2>
        <Link href={href}>{linkLabel}</Link>
      </div>
      <div className="card-grid">
        {items.map((item) => <ProductCard key={item.id} product={toStoreProduct(item)} colorways={colorwaysOf(all, item)} eager={eager} />)}
      </div>
    </section>
  );
}

export default async function HomePage() {
  const [shop, items, collections, drops] = await Promise.all([getShop(), loadStoreItems(), liveLandingPages(), upcomingDrops()]);
  // A drop that's coming is news, so featured ones go first.
  const featuredCollections = [...drops, ...collections].filter((page) => page.featured).slice(0, 3);
  const opensAt = new Map(drops.map((page) => [page.id, KARACHI_LAUNCH_SHORT.format(new Date(page.publishedAt!))]));
  const available = items.filter((item) => isInStock(item) && item.imagePaths.length);
  const featured = [...available].sort((a, b) => Number(b.featured) - Number(a.featured) || newestFirst(a, b));
  const picks = oneColorEach(featured).slice(0, 4);
  const pickIds = new Set(picks.map((item) => item.id));
  const newest = oneColorEach([...available].sort(newestFirst)).filter((item) => !pickIds.has(item.id)).slice(0, 4);
  const sale = oneColorEach(available.filter(isOnSale).sort((a, b) => a.pricePkr / a.compareAtPricePkr! - b.pricePkr / b.compareAtPricePkr!)).slice(0, 4);
  const categories = categoryTiles(items);
  const colors = [...available.reduce((map, item) => (item.color ? map.set(item.color, (map.get(item.color) ?? 0) + 1) : map), new Map<string, number>())].sort((a, b) => b[1] - a[1]).slice(0, 10);
  const hero = picks[0];
  const heroSide = picks[1];
  const name = shop.shopName || "our shop";
  const promises = [
    { title: "Delivery", text: shop.delivery, href: "/help#delivery" },
    { title: "Payment", text: shop.payment, href: "/help#payment" },
    { title: "Exchange", text: shop.returns, href: "/help#returns" },
  ].filter((promise) => promise.text);

  return (
    <main>
      <section className="hero">
        <div className="hero-text">
          <h1>{shop.storefront.heroTitle || `Welcome to ${name}`}</h1>
          <p>{shop.storefront.heroText || shop.about || "Browse what's in stock, pick your size and order in a minute."}</p>
          <div className="hero-actions">
            <Link href="/shop" className="button light">Shop everything</Link>
            {sale.length ? <Link href="/shop?sale=1" className="text-link light">See what&apos;s on sale</Link> : null}
          </div>
        </div>
        {hero ? (
          <div className="hero-media">
            <Link href={toStoreProduct(hero).href} className="hero-main">
              <Image src={productImagePublicUrl(hero.imagePaths[0]!)} alt={hero.name} width={900} height={1200} sizes="(min-width: 900px) 34vw, 60vw" loading="eager" fetchPriority="high" />
              <span className="hero-label"><strong>{hero.name}</strong>{formatRs(hero.pricePkr)}</span>
            </Link>
            {heroSide ? (
              <Link href={toStoreProduct(heroSide).href} className="hero-side">
                <Image src={productImagePublicUrl(heroSide.imagePaths[0]!)} alt={heroSide.name} width={600} height={800} sizes="(min-width: 900px) 20vw, 36vw" loading="eager" />
                <span className="hero-label"><strong>{heroSide.name}</strong>{formatRs(heroSide.pricePkr)}</span>
              </Link>
            ) : null}
          </div>
        ) : null}
      </section>
      <div className="ajrak-band" aria-hidden="true" />

      {featuredCollections.length ? (
        <section className="wrap home-row">
          <div className="row-head">
            <h2>Collections</h2>
            {collections.length + drops.length > featuredCollections.length ? <Link href="/collections">All collections</Link> : null}
          </div>
          <div className={`collection-grid home${featuredCollections.length === 1 ? " single" : ""}`}>
            {featuredCollections.map((page) => (
              <CollectionCard
                key={page.id}
                page={page}
                image={landingImage(page, items)}
                count={pageItems(page.productIds, items, isInStock).length}
                opens={opensAt.get(page.id)}
                wide={featuredCollections.length === 1}
              />
            ))}
          </div>
        </section>
      ) : null}

      {items.length === 0 ? (
        <section className="wrap empty-shop">
          <h2>The shelves are being filled</h2>
          <p>Nothing is for sale yet. Please check back soon.</p>
        </section>
      ) : null}

      {categories.length > 1 ? (
        <section className="wrap home-row">
          <div className="row-head"><h2>Shop by category</h2></div>
          <ul className="category-strip">
            {categories.slice(0, 10).map((category) => (
              <li key={category.value}>
                <Link href={`/shop?category=${encodeURIComponent(category.value)}`}>
                  {category.image ? <Image src={productImagePublicUrl(category.image)} alt="" width={360} height={480} sizes="(min-width: 900px) 16vw, 38vw" /> : <span className="no-photo" />}
                  <span className="category-name">{titleCase(category.value)}</span>
                  <span className="category-note">{category.count} style{category.count === 1 ? "" : "s"}, from {formatRs(category.fromPkr)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <Row title="Picked by the shop" href="/shop" linkLabel="See everything" items={picks} all={items} eager />

      {colors.length >= 4 ? (
        <section className="wrap home-row">
          <div className="row-head"><h2>Start with a colour</h2></div>
          <ul className="color-wall">
            {colors.map(([color, count]) => (
              <li key={color}>
                <Link href={`/shop?color=${encodeURIComponent(color.toLowerCase())}`} className={isPale(color) ? "pale" : undefined} style={{ background: swatch(color) }}>
                  <span>{color}</span>
                  <span>{count}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <Row title="Just in" href="/shop?sort=newest" linkLabel="All new arrivals" items={newest} all={items} />
      <Row title="On sale" href="/shop?sale=1" linkLabel="All sale items" items={sale} all={items} />

      {promises.length ? (
        <section className="promises">
          <div className="wrap">
            {promises.map((promise) => (
              <div key={promise.title}>
                <h2>{promise.title}</h2>
                <p>{promise.text}</p>
                <Link href={promise.href} className="text-link">More on {promise.title.toLowerCase()}</Link>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </main>
  );
}
