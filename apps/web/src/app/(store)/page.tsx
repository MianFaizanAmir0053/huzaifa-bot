import { X } from "lucide-react";
import type { Metadata } from "next";
import Form from "next/form";
import { Suspense } from "react";
import { siteOrigin } from "@/lib/site-origin";
import { colorwaysOf, getShop, loadStoreItems, toStoreProduct } from "@/storefront/catalog";
import { searchChatHref } from "@/storefront/chat";
import { AGES, SEASONS, type Age, type Season } from "@/catalog/traits";
import { swatch } from "@/storefront/colors";
import { DEFAULT_SORT, SORTS, applyShopQuery, categoryTiles, hasFilters, parseShopQuery, shopHref, sortsFor, type Facet, type ShopQuery, type ShopResult } from "@/storefront/filter";
import { sizeName, sizeToOpen } from "@/storefront/sizes";
import { formatRs, titleCase } from "@/storefront/types";
import { ProductCard } from "./_components/product-card";
import { WhatsAppIcon } from "./_components/whatsapp-icon";
import { SearchBox } from "./_components/search-box";
import { FilterSheet, SlidingRow, SortSelect } from "./_components/shop-controls";
import { FormBusy, StoreLink } from "./_components/store-link";

// The whole site in one page: every product, by category, with filters. A size on a card opens that piece's page, where
// one button sends the order to the bot on WhatsApp.

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const EMPTY: ShopQuery = parseShopQuery({});

// The plain front page: no search, filter, other sort or later page.
const isFront = (query: ShopQuery) => !query.q && !hasFilters(query) && query.sort === EMPTY.sort && query.page === 1;

function heading(query: ShopQuery): string {
  if (query.q) return `“${query.q}”`;
  const kids = query.age === "kids";
  if (query.category) return `${kids ? "Kids " : ""}${titleCase(query.category)}`;
  if (kids) return AGES.kids;
  if (query.sale) return "Sale";
  return query.sort === "newest" ? "New in" : "Everything";
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const [params, shop] = await Promise.all([searchParams, getShop()]);
  const query = parseShopQuery(params);
  // The layout's title template doesn't reach a page in its own folder.
  const name = shop.shopName || "Shop";
  // Only plain category pages are worth a place in search results; filtered and searched ones point back to them.
  const canonical = query.category ? shopHref({ ...EMPTY, category: query.category }) : "/";
  return { title: isFront(query) ? name : `${query.q ? `Search: ${query.q}` : heading(query)} · ${name}`, alternates: { canonical }, robots: query.q ? { index: false } : undefined };
}

// While nothing is searched or filtered, kinds with fewer pieces than this are only in the menu.
const ROW_MIN = 3;

const SIZES = { letter: "Size", waist: "Waist in inches", age: "Child’s age in years" } as const;

const itemCount = (count: number) => (count === 1 ? "1 item" : `${count.toLocaleString("en")} items`);

const toggled = <T extends string>(list: readonly T[], value: T) => (list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);

function priceName({ min, max }: ShopQuery): string {
  if (min !== null && max !== null) return `${formatRs(min)} to ${formatRs(max)}`;
  return min !== null ? `From ${formatRs(min)}` : `Up to ${formatRs(max!)}`;
}

function FacetLinks({ facets, render }: { facets: (Facet & { href: string })[]; render?: (facet: Facet) => React.ReactNode }) {
  return (
    <ul className="facet-list">
      {facets.map((facet) => (
        <li key={facet.value}>
          <StoreLink href={facet.href} scroll={false} aria-current={facet.selected ? "true" : undefined} rel="nofollow">
            {render?.(facet)}
            <span>{facet.label}</span>
            <span className="facet-count">{facet.count}</span>
          </StoreLink>
        </li>
      ))}
    </ul>
  );
}

// What a size filter found, when some of it still has to be checked.
function SizeNotice({ total, sizesToCheck }: Pick<ShopResult, "total" | "sizesToCheck">) {
  const known = total - sizesToCheck;
  if (!known) return <p className="notice wrap">We check your size for {total === 1 ? "this one" : "these"} on WhatsApp before you order.</p>;
  return <p className="notice wrap">{known === 1 ? "1 has" : `${known} have`} your size in stock. We check the other {sizesToCheck === 1 ? "one" : sizesToCheck} on WhatsApp.</p>;
}

export default async function CatalogPage({ searchParams }: Props) {
  const query = parseShopQuery(await searchParams);
  const [shop, items, origin] = await Promise.all([getShop(), loadStoreItems(), siteOrigin()]);
  const result = applyShopQuery(items, query);
  const { facets } = result;
  const { whatsappNumber } = shop.storefront;
  const front = isFront(query);
  const name = shop.shopName || "Our shop";
  const intro = shop.storefront.heroText || shop.about;
  const askSearch = searchChatHref(whatsappNumber, query.q);

  // A filter that would change nothing isn't offered.
  const ages = facets.ages.length > 1 || query.age ? facets.ages.map((facet) => ({ ...facet, href: shopHref(query, { age: query.age === facet.value ? "" : (facet.value as Age) }) })) : [];
  const seasons = facets.seasons.length > 1 || query.seasons.length ? facets.seasons.map((facet) => ({ ...facet, href: shopHref(query, { seasons: toggled(query.seasons, facet.value as Season) }) })) : [];
  const prices = facets.prices.map((facet) => ({ ...facet, href: shopHref(query, { min: null, max: facet.selected ? null : Number(facet.value) }) }));
  const others = [
    facets.soldOut || query.inStock ? { label: "Only what’s in stock", selected: query.inStock, href: shopHref(query, { inStock: !query.inStock }) } : null,
    facets.onSale || query.sale ? { label: "Only sale items", selected: query.sale, href: shopHref(query, { sale: !query.sale }) } : null,
  ].filter((other) => other !== null);
  // Ages once they look for a child; the other sizes are no help then, and their pieces are gone from the list.
  const sizes = facets.sizes.filter((group) => group.kind !== "age" || query.age === "kids" || group.sizes.some((size) => size.selected));

  // What's picked, each with the address without it. The category has its own row.
  const picked = [
    query.age ? { label: AGES[query.age], href: shopHref(query, { age: "" }) } : null,
    ...query.sizes.map((size) => ({ label: sizeName(size), href: shopHref(query, { sizes: toggled(query.sizes, size) }) })),
    ...query.seasons.map((season) => ({ label: SEASONS[season], href: shopHref(query, { seasons: toggled(query.seasons, season) }) })),
    ...query.colors.map((color) => ({ label: titleCase(color), href: shopHref(query, { colors: toggled(query.colors, color) }) })),
    query.min !== null || query.max !== null ? { label: priceName(query), href: shopHref(query, { min: null, max: null }) } : null,
    query.sale ? { label: "On sale", href: shopHref(query, { sale: false }) } : null,
    query.inStock ? { label: "In stock", href: shopHref(query, { inStock: false }) } : null,
  ].filter((filter) => filter !== null);
  const clearHref = shopHref({ ...EMPTY, q: query.q, category: query.category, sort: query.sort });
  // The filters people reach for first, one tap away.
  const quick = [...ages, ...seasons].filter((facet) => !facet.selected);

  // Another category keeps the search and the filters, with what each leaves there.
  const counts = new Map(facets.categories.map((facet) => [facet.value, facet.count]));
  const categories = categoryTiles(items)
    .map(({ value }) => ({ value, count: counts.get(value) ?? 0 }))
    .filter(({ value, count }) => value === query.category || count >= (query.q || picked.length ? 1 : ROW_MIN));

  const filters = (
    <div className="filters">
      {ages.length ? (
        <section>
          <h3>Who it&apos;s for</h3>
          <FacetLinks facets={ages} />
        </section>
      ) : null}
      {sizes.map((group) => (
        <section key={group.kind}>
          <h3>{SIZES[group.kind]}</h3>
          <ul className="size-facets">
            {group.sizes.map((facet) => (
              <li key={facet.value}>
                <StoreLink href={shopHref(query, { sizes: toggled(query.sizes, facet.value) })} scroll={false} rel="nofollow" aria-current={facet.selected ? "true" : undefined} aria-label={`${sizeName(facet.value)}, ${itemCount(facet.count)}`}>
                  {facet.label}
                </StoreLink>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <section>
        <h3>Price</h3>
        <FacetLinks facets={prices} />
        <Form action="/" scroll={false} className="price-form">
          {/* The rest of the address. */}
          {[...new URLSearchParams(shopHref(query, { min: null, max: null }).slice(2))].map(([field, value]) => <input key={field} type="hidden" name={field} value={value} />)}
          <label><span className="sr-only">Lowest price in rupees</span><input key={query.min} name="min" inputMode="numeric" defaultValue={query.min ?? ""} placeholder={String(facets.priceMin)} /></label>
          <span aria-hidden="true">to</span>
          <label><span className="sr-only">Highest price in rupees</span><input key={query.max} name="max" inputMode="numeric" defaultValue={query.max ?? ""} placeholder={String(facets.priceMax)} /></label>
          <button type="submit" className="button">Apply</button>
          <FormBusy />
        </Form>
      </section>
      {seasons.length ? (
        <section>
          <h3>Season</h3>
          <FacetLinks facets={seasons} />
        </section>
      ) : null}
      {facets.colors.length ? (
        <section>
          <h3>Colour</h3>
          <FacetLinks
            facets={facets.colors.map((facet) => ({ ...facet, label: titleCase(facet.label), href: shopHref(query, { colors: toggled(query.colors, facet.value) }) }))}
            render={(facet) => <span className="facet-swatch" style={{ background: swatch(facet.value) }} aria-hidden="true" />}
          />
        </section>
      ) : null}
      {others.length ? (
        <ul className="facet-list">
          {others.map((other) => <li key={other.label}><StoreLink href={other.href} scroll={false} rel="nofollow" aria-current={other.selected ? "true" : undefined}><span>{other.label}</span></StoreLink></li>)}
        </ul>
      ) : null}
    </div>
  );

  return (
    <main className="shop">
      <div className="shop-head wrap">
        <h1 className={query.q ? "searched" : undefined}>{front ? shop.storefront.heroTitle || (whatsappNumber ? "Pick your size, order on WhatsApp" : name) : heading(query)}</h1>
        {front && intro ? <p className="shop-intro">{intro}</p> : null}
        {/* Wide screens have the search box in the header. */}
        {front || query.q ? <div className="page-search"><Suspense><SearchBox /></Suspense></div> : null}
      </div>

      {categories.length > 1 ? (
        <nav className="category-tabs" aria-label="Categories">
          <SlidingRow current={query.category}>
            <li><StoreLink href={shopHref(query, { category: "" })} scroll={false} aria-current={query.category ? undefined : "page"}>All</StoreLink></li>
            {categories.map((category) => (
              <li key={category.value}>
                <StoreLink href={shopHref(query, { category: category.value })} scroll={false} aria-current={query.category === category.value ? "page" : undefined}>
                  {titleCase(category.value)} <span className="facet-count">{category.count}</span>
                </StoreLink>
              </li>
            ))}
          </SlidingRow>
        </nav>
      ) : null}

      {result.total || picked.length ? (
        <div className="shop-bar wrap">
          <FilterSheet total={result.total}>{filters}</FilterSheet>
          <SlidingRow current={picked.map((filter) => filter.label).join()} className="quick-filters" aria-label="Filters">
            {picked.map((filter) => (
              <li key={filter.label}><StoreLink href={filter.href} scroll={false} rel="nofollow" aria-current="true" aria-label={`Remove filter: ${filter.label}`}>{filter.label}<X size={16} aria-hidden="true" /></StoreLink></li>
            ))}
            {picked.length > 1 ? <li><StoreLink href={clearHref} scroll={false} className="clear">Clear</StoreLink></li> : null}
            {quick.map((facet) => <li key={facet.label}><StoreLink href={facet.href} scroll={false} rel="nofollow">{facet.label}</StoreLink></li>)}
          </SlidingRow>
        </div>
      ) : null}

      {result.total ? (
        <div className="results wrap">
          <p aria-live="polite">{itemCount(result.total)}</p>
          <SortSelect value={query.sort} options={sortsFor(items, query.sort).map((value) => ({ value, label: query.q && value === DEFAULT_SORT ? "Best match" : SORTS[value], href: shopHref(query, { sort: value }) }))} />
        </div>
      ) : null}

      {result.corrected ? <p className="notice wrap">Showing results for “{result.corrected}”.</p> : null}
      {result.closest && result.total ? (
        result.colourToCheck ? (
          <p className="notice wrap">
            We haven’t noted the colours of these yet.{" "}
            {askSearch ? <a href={askSearch} target="_blank" rel="noopener noreferrer">Ask us for “{query.q}” on WhatsApp</a> : "Message us and we’ll check for you."}
          </p>
        ) : (
          <p className="notice wrap">Nothing matches “{query.q}” exactly. These are the closest.</p>
        )
      ) : null}
      {result.sizesToCheck ? <SizeNotice total={result.total} sizesToCheck={result.sizesToCheck} /> : null}

      {result.items.length ? (
        <div className="card-grid">
          {result.items.map((item, index) => <ProductCard key={item.id} product={toStoreProduct(item)} colorways={colorwaysOf(items, item)} eager={index < 4} whatsapp={{ number: whatsappNumber, origin }} size={sizeToOpen(item, result.size)} />)}
        </div>
      ) : items.length === 0 ? (
        <div className="empty-shop wrap">
          <h2>The shelves are being filled</h2>
          <p>Nothing is in the catalog yet. Please check back soon.</p>
        </div>
      ) : (
        <div className="empty-shop wrap">
          <h2>Nothing found</h2>
          <p>{picked.length ? "No item has all of these together. Remove a filter to see more." : query.q ? "Try a brand, a kind of clothing or a product code. Or message us and we’ll check for you." : "Please check back soon."}</p>
          <div className="empty-actions">
            {query.q && askSearch && !picked.length ? <a href={askSearch} className="button go" target="_blank" rel="noopener noreferrer"><WhatsAppIcon /> Ask us on WhatsApp</a> : null}
            <StoreLink href={picked.length ? clearHref : "/"} className="button pick">{picked.length ? "Clear filters" : "See everything"}</StoreLink>
          </div>
        </div>
      )}
      {result.page < result.pages ? (
        <div className="more wrap">
          <p>{result.shown.toLocaleString("en")} of {itemCount(result.total)}</p>
          {/* The same list, longer: going back from a product finds it as it was. */}
          <StoreLink href={shopHref(query, { page: result.page + 1 })} scroll={false} replace className="button pick">Show more</StoreLink>
        </div>
      ) : null}
    </main>
  );
}
