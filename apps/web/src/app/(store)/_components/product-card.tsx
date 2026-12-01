import Image from "next/image";
import Link from "next/link";
import type { Colorway } from "@/storefront/catalog";
import { swatch } from "@/storefront/colors";
import { discountPercent, formatRs, type StoreProduct } from "@/storefront/types";
import { SaveButton } from "./save-button";

const CARD_SIZES = "(min-width: 1100px) 23vw, (min-width: 720px) 31vw, 47vw";

export function ProductCard({ product, colorways = [], eager = false }: { product: StoreProduct; colorways?: Colorway[]; eager?: boolean }) {
  const off = discountPercent(product);
  return (
    <article className={`card${product.inStock ? "" : " sold-out"}`}>
      <div className="card-media">
        <Link href={product.href} tabIndex={-1} aria-hidden="true">
          {product.images[0] ? (
            <Image src={product.images[0]} alt="" width={600} height={800} sizes={CARD_SIZES} loading={eager ? "eager" : "lazy"} className="card-front" />
          ) : (
            <span className="no-photo">No photo yet</span>
          )}
          {product.images[1] ? <Image src={product.images[1]} alt="" width={600} height={800} sizes={CARD_SIZES} className="card-back" /> : null}
        </Link>
        {!product.inStock ? <span className="tag">Sold out</span> : off >= 1 ? <span className="tag sale">{off}% off</span> : null}
        <SaveButton sku={product.sku} name={product.name} />
      </div>
      <div className="card-text">
        <h3><Link href={product.href}>{product.name}</Link></h3>
        <p className="card-price">
          <span className={product.wasPkr ? "now" : undefined}>{formatRs(product.pricePkr)}</span>
          {product.wasPkr ? <s><span className="sr-only">was </span>{formatRs(product.wasPkr)}</s> : null}
        </p>
        <p className="card-meta">{[product.color, product.material].filter(Boolean).join(" · ")}</p>
        {colorways.length > 1 ? (
          <ul className="card-swatches" aria-label="Colours">
            {colorways.map((colorway) => (
              <li key={colorway.href}>
                <Link href={colorway.href} aria-current={colorway.current ? "true" : undefined} aria-label={colorway.color} title={colorway.color} style={{ background: swatch(colorway.color) }} />
              </li>
            ))}
          </ul>
        ) : null}
        <p className="card-sizes" aria-label="Sizes">
          {product.sizes.map((size) => (
            <span key={size.normalized} className={size.inStock ? undefined : "gone"}>
              {size.size}
              {size.inStock ? null : <span className="sr-only"> sold out</span>}
            </span>
          ))}
        </p>
      </div>
    </article>
  );
}
