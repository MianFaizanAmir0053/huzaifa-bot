import Image from "next/image";
import { ViewTransition } from "react";
import type { Colorway } from "@/storefront/catalog";
import { productChatHref, productOrderHref } from "@/storefront/chat";
import { swatch } from "@/storefront/colors";
import { isSize, sizeName, sizeValue } from "@/storefront/sizes";
import { formatRs, type StoreProduct } from "@/storefront/types";
import { Garment } from "./garment";
import { StoreLink } from "./store-link";
import { WhatsAppIcon } from "./whatsapp-icon";

const CARD_SIZES = "(min-width: 1800px) 20vw, (min-width: 1100px) 25vw, (min-width: 720px) 33vw, 50vw";

// As many dots as fit on one line of a phone's card.
const DOTS = 5;

// "10-12Y" stays on one line: a word joiner after the hyphen.
const oneLine = (size: string) => size.replace("-", "-\u2060");

// `size`: the one the customer is looking for (filter.ts), picked already on the page the card opens. `rise`: comes in by
// itself while they scroll (motion.tsx); the cards of a sliding row come in together.
type Props = { product: StoreProduct; colorways?: Colorway[]; eager?: boolean; whatsapp: { number: string; origin: string }; size?: string | null; rise?: boolean };

// One thing to tap under each piece: its sizes, which open its page with that size picked, or the order itself for a
// piece that comes in one size.
export function ProductCard({ product, colorways = [], eager = false, whatsapp, size = null, rise = false }: Props) {
  const picks = product.inStock && product.needsSize;
  const withSize = (href: string, value = picks ? size : null) => (value ? `${href}?size=${encodeURIComponent(value)}` : href);
  // The colour on the card first.
  const colours = [...colorways].sort((a, b) => Number(b.current) - Number(a.current));
  const dots = colours.slice(0, colours.length > DOTS ? DOTS - 1 : DOTS);
  return (
    <article className={`card${product.inStock ? "" : " sold-out"}`} data-rise={rise ? "" : undefined}>
      <div className="card-media">
        {/* Grows into the picture on the product's page (gallery.tsx). */}
        <ViewTransition name={`piece-${product.id}`} share="piece" default="none">
        <StoreLink href={withSize(product.href)} tabIndex={-1} aria-hidden="true">
          {product.images[0] ? <Image src={product.images[0]} alt="" width={600} height={800} sizes={CARD_SIZES} loading={eager ? "eager" : "lazy"} /> : <Garment drawing={product.drawing} />}
          {product.images[1] ? <Image src={product.images[1]} alt="" width={600} height={800} sizes={CARD_SIZES} className="card-back" /> : null}
        </StoreLink>
        </ViewTransition>
        {product.inStock ? null : <span className="tag">Sold out</span>}
      </div>
      <div className="card-text">
        <h3><StoreLink href={withSize(product.href)}>{product.name}</StoreLink></h3>
        <p className="card-price">{formatRs(product.pricePkr)}</p>
      </div>
      <div className="card-action">
        {colours.length > 1 ? (
          <ul className="card-swatches" aria-label="Colours">
            {dots.map((colorway) => (
              <li key={colorway.href}>
                <StoreLink href={withSize(colorway.href)} aria-current={colorway.current ? "true" : undefined} aria-label={colorway.color} title={colorway.color} style={{ background: swatch(colorway.color) }} />
              </li>
            ))}
            {colours.length > dots.length ? <li>+{colours.length - dots.length}<span className="sr-only"> more colours</span></li> : null}
          </ul>
        ) : null}
        {picks && product.sizes.some((entry) => entry.inStock) ? (
          <ul className="card-sizes" aria-label="Sizes">
            {product.sizes.map((entry) => (
              <li key={entry.normalized} className={entry.size.length > 4 ? "long" : undefined}>
                {entry.inStock ? (
                  <StoreLink href={withSize(product.href, sizeValue(entry.size))} aria-label={`${product.name}, size ${entry.size}`} aria-current={size && isSize(entry.size, size) ? "true" : undefined}>{oneLine(entry.size)}</StoreLink>
                ) : (
                  <span>{oneLine(entry.size)}<span className="sr-only"> sold out</span></span>
                )}
              </li>
            ))}
          </ul>
        ) : picks ? (
          // Under a photo the sizes are below the first screen; under a drawing they're in view.
          <StoreLink href={size || !product.images[0] ? withSize(product.href) : `${product.href}#sizes`} className="button" aria-label={size ? `${product.name}, ${sizeName(size)}` : `Choose a size for ${product.name}`}>{size ? sizeName(size) : "Choose size"}</StoreLink>
        ) : !whatsapp.number ? null : product.inStock ? (
          <a href={productOrderHref(whatsapp.number, product, null, whatsapp.origin) ?? undefined} className="button" target="_blank" rel="noreferrer" aria-label={`Order ${product.name} on WhatsApp`}>
            <WhatsAppIcon size={17} /> Order
          </a>
        ) : (
          <a href={productChatHref(whatsapp.number, product, whatsapp.origin) ?? undefined} className="button" target="_blank" rel="noreferrer" aria-label={`Ask when ${product.name} is back`}>Ask when it&apos;s back</a>
        )}
      </div>
    </article>
  );
}
