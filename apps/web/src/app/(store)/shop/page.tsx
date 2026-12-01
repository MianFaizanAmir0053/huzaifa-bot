import { X } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { colorwaysOf, loadStoreItems, toStoreProduct } from "@/storefront/catalog";
import { swatch } from "@/storefront/colors";
import { SORTS, applyShopQuery, hasFilters, parseShopQuery, shopHref, type Facet, type ShopQuery } from "@/storefront/filter";
import { formatRs, titleCase } from "@/storefront/types";
import { ProductCard } from "../_components/product-card";
import { FilterSheet, SortSelect } from "./controls";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

function heading(query: ShopQuery): string {
  if (query.q) return `“${query.q}”`;
  if (query.category) return titleCase(query.category);
  if (query.sale) return "Sale";
  return query.sort === "newest" ? "New in" : "Everything";
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const query = parseShopQuery(await searchParams);
  // Only plain category pages are worth a place in search results; filtered and searched ones point back to them.
  const canonical = query.category ? shopHref({ ...query, q: "", colors: [], sizes: [], min: null, max: null, sale: false, inStock: false, sort: "featured" }) : "/shop";
  return { title: query.q ? `Search: ${query.q}` : heading(query), alternates: { canonical }, robots: query.q ? { index: false } : undefined };
}

const toggled = (list: readonly string[], value: string) => (list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);

function FacetLinks({ facets, href, render }: { facets: Facet[]; href: (value: string) => string; render?: (facet: Facet) => React.ReactNode }) {
  return (
    <ul className="facet-list">
      {facets.map((facet) => (
        <li key={facet.value}>
          <Link href={href(facet.value)} scroll={false} aria-current={facet.selected ? "true" : undefined} rel="nofollow">
            {render?.(facet)}
            <span>{titleCase(facet.label)}</span>
            <span className="facet-count">{facet.count}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default async function ShopPage({ searchParams }: Props) {
  const query = parseShopQuery(await searchParams);
  const items = await loadStoreItems();
  const result = applyShopQuery(items, query);
  const { facets } = result;

  const chips = [
    query.category ? { label: titleCase(query.category), href: shopHref(query, { category: "" }) } : null,
    ...query.colors.map((color) => ({ label: titleCase(color), href: shopHref(query, { colors: toggled(query.colors, color) }) })),
    ...query.sizes.map((size) => ({ label: `Size ${size}`, href: shopHref(query, { sizes: toggled(query.sizes, size) }) })),
    query.min !== null || query.max !== null
      ? { label: query.min !== null && query.max !== null ? `${formatRs(query.min)} to ${formatRs(query.max)}` : query.min !== null ? `From ${formatRs(query.min)}` : `Up to ${formatRs(query.max!)}`, href: shopHref(query, { min: null, max: null }) }
      : null,
    query.sale ? { label: "On sale", href: shopHref(query, { sale: false }) } : null,
    query.inStock ? { label: "In stock", href: shopHref(query, { inStock: false }) } : null,
  ].filter((chip) => chip !== null);
  const clearHref = shopHref({ ...query, category: "", colors: [], sizes: [], min: null, max: null, sale: false, inStock: false });

  const filters = (
    <div className="filters">
      <section>
        <h3>Category</h3>
        <FacetLinks facets={facets.categories} href={(value) => shopHref(query, { category: query.category === value ? "" : value })} />
      </section>
      {facets.sizes.length ? (
        <section>
          <h3>Size in stock</h3>
          <ul className="size-facets">
            {facets.sizes.map((facet) => (
              <li key={facet.value}>
                <Link href={shopHref(query, { sizes: toggled(query.sizes, facet.value) })} scroll={false} rel="nofollow" aria-current={facet.selected ? "true" : undefined} aria-label={`Size ${facet.label}, ${facet.count} items`}>
                  {facet.label}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {facets.colors.length ? (
        <section>
          <h3>Colour</h3>
          <FacetLinks
            facets={facets.colors}
            href={(value) => shopHref(query, { colors: toggled(query.colors, value) })}
            render={(facet) => <span className="facet-swatch" style={{ background: swatch(facet.value) }} aria-hidden="true" />}
          />
        </section>
      ) : null}
      <section>
        <h3>Price</h3>
        <form action="/shop" className="price-form">
          {query.q ? <input type="hidden" name="q" value={query.q} /> : null}
          {query.category ? <input type="hidden" name="category" value={query.category} /> : null}
          {query.colors.length ? <input type="hidden" name="color" value={query.colors.join(",")} /> : null}
          {query.sizes.length ? <input type="hidden" name="size" value={query.sizes.join(",")} /> : null}
          {query.sale ? <input type="hidden" name="sale" value="1" /> : null}
          {query.inStock ? <input type="hidden" name="stock" value="1" /> : null}
          {query.sort !== "featured" ? <input type="hidden" name="sort" value={query.sort} /> : null}
          <label><span className="sr-only">Lowest price in rupees</span><input name="min" inputMode="numeric" defaultValue={query.min ?? ""} placeholder={String(facets.priceMin)} /></label>
          <span aria-hidden="true">to</span>
          <label><span className="sr-only">Highest price in rupees</span><input name="max" inputMode="numeric" defaultValue={query.max ?? ""} placeholder={String(facets.priceMax)} /></label>
          <button type="submit" className="button small ghost">Apply</button>
        </form>
      </section>
      <section>
        <ul className="facet-list">
          <li><Link href={shopHref(query, { inStock: !query.inStock })} scroll={false} rel="nofollow" aria-current={query.inStock ? "true" : undefined}><span>Only what&apos;s in stock</span></Link></li>
          <li><Link href={shopHref(query, { sale: !query.sale })} scroll={false} rel="nofollow" aria-current={query.sale ? "true" : undefined}><span>Only sale items</span></Link></li>
        </ul>
      </section>
    </div>
  );

  return (
    <main className="wrap shop">
      <div className="shop-head">
        <h1>{heading(query)}</h1>
        <p className="shop-count" aria-live="polite">{result.total === 1 ? "1 item" : `${result.total} items`}</p>
      </div>
      <div className="shop-bar">
        <FilterSheet count={chips.length}>{filters}</FilterSheet>
        <ul className="chips" aria-label="Active filters">
          {chips.map((chip) => (
            <li key={chip.label}><Link href={chip.href} scroll={false} aria-label={`Remove filter: ${chip.label}`}>{chip.label}<X size={14} aria-hidden="true" /></Link></li>
          ))}
          {chips.length > 1 ? <li><Link href={clearHref} scroll={false} className="clear">Clear all</Link></li> : null}
        </ul>
        <SortSelect value={query.sort} options={Object.entries(SORTS).map(([value, label]) => ({ value, label, href: shopHref(query, { sort: value as ShopQuery["sort"] }) }))} />
      </div>

      <div className="shop-grid">
        <aside className="shop-side" aria-label="Filters">{filters}</aside>
        <div>
          {result.closest && result.total ? <p className="notice">Nothing matches “{query.q}” exactly. These are the closest.</p> : null}
          {result.items.length ? (
            <div className="card-grid">
              {result.items.map((item, index) => <ProductCard key={item.id} product={toStoreProduct(item)} colorways={colorwaysOf(items, item)} eager={index < 4} />)}
            </div>
          ) : (
            <div className="empty-shop">
              <h2>Nothing here yet</h2>
              <p>{hasFilters(query) ? "No item has all of these together. Remove a filter to see more." : query.q ? "Try a colour, a fabric or a garment, in English, Urdu or Roman Urdu." : "Please check back soon."}</p>
              <Link href={hasFilters(query) ? clearHref : "/shop"} className="button">{hasFilters(query) ? "Clear filters" : "See everything"}</Link>
            </div>
          )}
          {result.pages > 1 ? (
            <nav className="pager" aria-label="Pages">
              {result.page > 1 ? <Link href={shopHref(query, { page: result.page - 1 })} rel="prev">Previous</Link> : <span />}
              <span>Page {result.page} of {result.pages}</span>
              {result.page < result.pages ? <Link href={shopHref(query, { page: result.page + 1 })} rel="next">Next</Link> : <span />}
            </nav>
          ) : null}
        </div>
      </div>
    </main>
  );
}
