import { MessageCircle } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { checkAdmin } from "@/auth/admin";
import { getAppBaseUrl } from "@/config/env";
import { colorwaysOf, getShop, loadStoreItems, toStoreProduct } from "@/storefront/catalog";
import { relatedItems, type StoreItem } from "@/storefront/filter";
import { discountPercent, formatRs, productHref, titleCase } from "@/storefront/types";
import { ProductCard } from "../../_components/product-card";
import { SaveButton } from "../../_components/save-button";
import { ProductViewCounter } from "../../_components/visit-counter";
import { BuyBox } from "./buy-box";
import { Gallery } from "./gallery";

type Props = { params: Promise<{ sku: string }> };

const findItem = cache(async (param: string) => {
  let sku: string;
  try {
    sku = decodeURIComponent(param).toLowerCase();
  } catch {
    return null;
  }
  const matches = (candidate: StoreItem) => candidate.sku.toLowerCase() === sku;
  const items = await loadStoreItems();
  const item = items.find(matches);
  if (item) return { item, items, preview: false };
  // A piece waiting for a drop to open: only a signed-in admin can open it, as a preview.
  const all = await loadStoreItems({ withUnreleased: true });
  const waiting = all.find(matches);
  if (!waiting || !(await checkAdmin()).ok) return null;
  return { item: waiting, items: all, preview: true };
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
    robots: found.preview ? { index: false, follow: false } : undefined,
  };
}

// "</script>" inside a description must not end the script early.
const safeJson = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c");

export default async function ProductPage({ params }: Props) {
  const found = await findItem((await params).sku);
  if (!found) notFound();
  const { item, items, preview } = found;
  const shop = await getShop();
  const product = toStoreProduct(item);
  const colorways = colorwaysOf(items, item);
  const related = relatedItems(items, item);
  const off = discountPercent(product);
  const { whatsappNumber, sizeGuide } = shop.storefront;
  const base = getAppBaseUrl();
  const question = `Assalam o Alaikum, I have a question about ${product.name}${product.color ? ` (${product.color})` : ""}, code ${product.sku}.${base ? ` ${base}${product.href}` : ""}`;

  return (
    <main className="wrap product-page">
      {preview ? (
        <p className="notice product-preview" role="status">
          Preview: this piece is hidden until its drop opens. Only you can see it.
        </p>
      ) : (
        <ProductViewCounter productId={product.id} />
      )}
      {preview ? null : <script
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
            image: product.images,
            brand: { "@type": "Brand", name: shop.shopName },
            offers: {
              "@type": "Offer",
              priceCurrency: "PKR",
              price: product.pricePkr,
              availability: product.inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
              url: base ? `${base}${product.href}` : undefined,
            },
          }),
        }}
      />}
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link href="/shop">Shop</Link>
        <span aria-hidden="true">/</span>
        <Link href={`/shop?category=${encodeURIComponent(product.category.toLowerCase())}`}>{titleCase(product.category)}</Link>
      </nav>

      <div className="product-layout">
        <Gallery key={product.id} images={product.images} name={product.name} />

        <div className="product-info">
          <h1>{product.name}</h1>
          <p className="product-price">
            <span className={product.wasPkr ? "now" : undefined}>{formatRs(product.pricePkr)}</span>
            {product.wasPkr ? <s><span className="sr-only">was </span>{formatRs(product.wasPkr)}</s> : null}
            {off >= 1 ? <span className="off">{off}% off</span> : null}
          </p>

          {colorways.length ? (
            <div className="option">
              <p className="option-label">Colour <strong>{product.color}</strong></p>
              <ul className="colorways">
                {colorways.map((colorway) => (
                  <li key={colorway.href}>
                    <Link href={colorway.href} scroll={false} replace aria-current={colorway.current ? "true" : undefined} aria-label={`${colorway.color}${colorway.inStock ? "" : ", sold out"}`} title={colorway.color} className={colorway.inStock ? undefined : "gone"}>
                      {colorway.image ? <Image src={colorway.image} alt="" width={72} height={96} /> : <span className="no-photo">{colorway.color}</span>}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : product.color ? (
            <p className="option-label">Colour <strong>{product.color}</strong></p>
          ) : null}

          <BuyBox key={product.id} productId={product.id} sizes={product.sizes} hasSizeGuide={Boolean(sizeGuide)} />

          <div className="product-actions">
            <SaveButton sku={product.sku} name={product.name} labelled />
            {whatsappNumber ? (
              <a className="button ghost" href={`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(question)}`} target="_blank" rel="noreferrer">
                <MessageCircle size={18} aria-hidden="true" /> Ask on WhatsApp
              </a>
            ) : null}
          </div>

          {product.description ? <p className="product-description">{product.description}</p> : null}
          <dl className="spec">
            {product.material ? <div><dt>Fabric</dt><dd>{titleCase(product.material)}</dd></div> : null}
            <div><dt>Category</dt><dd>{titleCase(product.category)}</dd></div>
            {product.tags.length ? <div><dt>Details</dt><dd>{product.tags.join(", ")}</dd></div> : null}
            <div><dt>Code</dt><dd>{product.sku}</dd></div>
          </dl>

          <div className="folds">
            {sizeGuide ? <details id="size-guide"><summary>Size guide</summary><p className="pre">{sizeGuide}</p></details> : null}
            {shop.delivery || shop.deliveryFeePkr !== null ? (
              <details>
                <summary>Delivery</summary>
                <p className="pre">{shop.delivery}</p>
                {shop.deliveryFeePkr !== null ? <p>{shop.deliveryFeePkr === 0 ? "Delivery is free." : `Delivery is ${formatRs(shop.deliveryFeePkr)}${shop.freeDeliveryFromPkr !== null ? `, free from ${formatRs(shop.freeDeliveryFromPkr)}` : ""}.`}</p> : null}
              </details>
            ) : null}
            {shop.returns ? <details><summary>Returns and exchange</summary><p className="pre">{shop.returns}</p></details> : null}
          </div>
        </div>
      </div>

      {related.length ? (
        <section className="home-row">
          <div className="row-head"><h2>You may also like</h2><Link href={`/shop?category=${encodeURIComponent(product.category.toLowerCase())}`}>More {titleCase(product.category)}</Link></div>
          <div className="card-grid">
            {related.map((other) => <ProductCard key={other.id} product={toStoreProduct(other)} colorways={colorwaysOf(items, other).map((colorway) => ({ ...colorway, current: colorway.href === productHref(other.sku) }))} />)}
          </div>
        </section>
      ) : null}
    </main>
  );
}
