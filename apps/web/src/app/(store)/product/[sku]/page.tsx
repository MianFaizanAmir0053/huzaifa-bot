import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { cache, ViewTransition } from "react";
import { siteOrigin } from "@/lib/site-origin";
import { colorwaysOf, getShop, loadStoreItems, toStoreProduct } from "@/storefront/catalog";
import { productChatHref } from "@/storefront/chat";
import type { StoreItem } from "@/storefront/filter";
import { shelvesOf } from "@/storefront/shelves";
import { sizeKey } from "@/catalog/admin/validation";
import { chestSizes, choiceFor, guideFor, sizePicker, sizeToOpen } from "@/storefront/sizes";
import { safeJson } from "@/storefront/pages";
import { categoryName, formatRs, shopCategoryHref, titleCase } from "@/storefront/types";
import { Garment } from "../../_components/garment";
import { ProductCard } from "../../_components/product-card";
import { SlidingShelf } from "../../_components/home-parts";
import { SlidingRow } from "../../_components/shop-controls";
import { SizeGuide } from "../../_components/size-guide";
import { StoreLink } from "../../_components/store-link";
import { Gallery } from "./gallery";
import { OrderBox } from "./order-box";
import { ColourLink, ProductLayout, SizeTag } from "./size-choice";

type Props = { params: Promise<{ sku: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const findItem = cache(async (param: string) => {
  let sku: string;
  try {
    sku = decodeURIComponent(param).toLowerCase();
  } catch {
    return null;
  }
  const items = await loadStoreItems();
  const item = items.find((candidate: StoreItem) => candidate.sku.toLowerCase() === sku);
  return item ? { item, items } : null;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await findItem((await params).sku);
  if (!found) return { title: "Not found" };
  const product = toStoreProduct(found.item);
  const title = product.color && !product.name.toLowerCase().includes(product.color.toLowerCase()) ? `${product.name}, ${product.color}` : product.name;
  const description = product.description || `${title}, ${formatRs(product.pricePkr)}`;
  return {
    title,
    description: description.slice(0, 160),
    alternates: { canonical: product.href },
    openGraph: { title, description: description.slice(0, 160), images: product.images.slice(0, 1) },
  };
}

// "</script>" inside a description must not end the script early.

export default async function ProductPage({ params, searchParams }: Props) {
  const found = await findItem((await params).sku);
  if (!found) notFound();
  const { item, items } = found;
  const [shop, origin, { size: wanted }] = await Promise.all([getShop(), siteOrigin(), searchParams]);
  const product = toStoreProduct(item);
  const colorways = colorwaysOf(items, item);
  // The shop's own lines on it, then its tags.
  const details = [...product.facts.map((fact) => fact.replace(/[.\s]+$/, "")), product.tags.join(", ")].filter(Boolean).join(". ");
  const { wornWith, related } = shelvesOf(items, item);
  const { whatsappNumber, sizeGuide } = shop.storefront;
  const askHref = productChatHref(whatsappNumber, product, origin);
  const picker = sizePicker(item, sizeGuide);
  const guide = guideFor([item], sizeGuide);
  // ?size=L: the bot's links carry the customer's own size.
  const asked = (picker && typeof wanted === "string" && choiceFor(picker, wanted)?.value) || null;
  // Their size goes along to the other pieces.
  const size = asked && typeof wanted === "string" ? sizeKey(wanted) : null;
  const card = (other: StoreItem) => <ProductCard key={other.id} product={toStoreProduct(other)} colorways={colorwaysOf(items, other)} size={sizeToOpen(other, size)} whatsapp={{ number: whatsappNumber, origin }} />;

  return (
    <ViewTransition enter={{ colour: "none", default: "page" }} exit={{ colour: "none", default: "page" }} default="none">
    <main className="product-page">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJson({
            "@context": "https://schema.org",
            "@type": "Product",
            name: product.name,
            sku: product.sku,
            description: product.description || undefined,
            color: product.color ?? undefined,
            material: product.material ?? undefined,
            category: product.category,
            image: product.images.length ? product.images : undefined,
            brand: { "@type": "Brand", name: shop.shopName },
            offers: {
              "@type": "Offer",
              priceCurrency: "PKR",
              price: product.pricePkr,
              availability: product.inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
              url: `${origin}${product.href}`,
            },
          }),
        }}
      />
      <ProductLayout key={product.id} initial={asked}>
        <Gallery id={product.id} images={product.images} name={product.name} drawing={product.drawing}>
          {picker ? <SizeTag choices={picker.choices} /> : null}
        </Gallery>

        <div className="product-info">
          <div className="product-title">
            <nav className="crumbs" aria-label="Breadcrumb">
              <StoreLink href="/">Home</StoreLink>
              <span aria-hidden="true">/</span>
              <StoreLink href={shopCategoryHref(product.category)}>{categoryName(product.category)}</StoreLink>
            </nav>
            <h1>{product.name}</h1>
            <p className="product-price">{formatRs(product.pricePkr)}</p>
          </div>

          {colorways.length ? (
            <div className="option">
              <p className="option-label">Colour <strong>{product.color}</strong></p>
              <SlidingRow current={product.sku} className="colorways">
                {colorways.map((colorway) => (
                  <li key={colorway.href}>
                    <ColourLink href={colorway.href} scroll={false} replace aria-current={colorway.current ? "true" : undefined} aria-label={`${colorway.color}${colorway.inStock ? "" : ", sold out"}`} title={colorway.color} className={colorway.inStock ? undefined : "gone"}>
                      {colorway.image ? <Image src={colorway.image} alt="" width={64} height={80} /> : <Garment drawing={colorway.drawing} />}
                    </ColourLink>
                  </li>
                ))}
              </SlidingRow>
            </div>
          ) : product.color ? (
            <p className="option-label">Colour <strong>{product.color}</strong></p>
          ) : null}

          {whatsappNumber ? (
            <OrderBox
              whatsappNumber={whatsappNumber}
              origin={origin}
              product={{ name: product.name, color: product.color, sku: product.sku, href: product.href, pricePkr: product.pricePkr }}
              inStock={product.inStock}
              picker={picker}
              chests={picker ? chestSizes(picker, sizeGuide) : []}
              hasGuide={guide.length > 0}
            />
          ) : (
            <div className="size-picker">
              {product.sizes.length ? (
                <>
                  <div className="size-head">
                    <h2>Sizes</h2>
                    {guide.length ? <a href="#size-guide" className="size-guide-link">Size chart</a> : null}
                  </div>
                  <ul className="size-tiles" data-count={product.sizes.length}>
                    {product.sizes.map((size) => (
                      <li key={size.normalized} className={`size-tile${size.inStock ? "" : " gone"}`}>
                        <span className="size-label">{size.size}</span>
                        <span className="sr-only">{size.inStock ? (size.low ? ", only a few left" : ", in stock") : ", sold out"}</span>
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
              <p className="size-note">{product.inStock ? "In stock." : "Sold out for now."}</p>
            </div>
          )}

          {product.description ? <p className="product-description" data-rise="">{product.description}</p> : null}
          <dl className="spec" data-rise="">
            {product.material ? <div><dt>Fabric</dt><dd>{titleCase(product.material)}</dd></div> : null}
            {details ? <div><dt>Details</dt><dd>{details}</dd></div> : null}
            <div><dt>Code</dt><dd>{product.sku}</dd></div>
          </dl>

          <div className="folds" data-rise="">
            {guide.length ? <details id="size-guide"><summary>Size chart</summary><SizeGuide blocks={guide} /></details> : null}
            {shop.payment ? <details><summary>Payment</summary><p className="pre">{shop.payment}</p></details> : null}
            {shop.delivery || shop.deliveryFeePkr !== null ? (
              <details>
                <summary>Delivery</summary>
                <p className="pre">{shop.delivery}</p>
                {shop.deliveryFeePkr !== null ? <p>{shop.deliveryFeePkr === 0 ? "Delivery is free." : `Delivery is ${formatRs(shop.deliveryFeePkr)}${shop.freeDeliveryFromPkr !== null ? `, free from ${formatRs(shop.freeDeliveryFromPkr)}` : ""}.`}</p> : null}
              </details>
            ) : null}
            {shop.returns ? <details><summary>Returns and exchange</summary><p className="pre">{shop.returns}</p></details> : null}
            {askHref && !shop.delivery && shop.deliveryFeePkr === null && !shop.returns ? (
              <details><summary>Delivery and returns</summary><p><a href={askHref} target="_blank" rel="noreferrer">Ask us on WhatsApp</a> and we&apos;ll tell you.</p></details>
            ) : null}
          </div>
        </div>
      </ProductLayout>

      {wornWith.length ? (
        <section className="related wrap">
          <SlidingShelf title={<h2>Goes well <em>with it</em></h2>}>{wornWith.map(card)}</SlidingShelf>
        </section>
      ) : null}

      {related.length ? (
        <section className="related wrap">
          <SlidingShelf title={<h2>You may <em>also like</em></h2>} link={<StoreLink href={shopCategoryHref(product.category)} className="more-link">All {categoryName(product.category).toLowerCase()}</StoreLink>}>
            {related.map(card)}
          </SlidingShelf>
        </section>
      ) : null}
    </main>
    </ViewTransition>
  );
}
