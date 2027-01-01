"use client";

import { ArrowLeft, ArrowRight } from "lucide-react";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Drawing } from "@/storefront/garments";
import { formatRs } from "@/storefront/types";
import { Garment } from "./garment";
import { StoreLink } from "./store-link";

// The parts of the home page that move: the sliding row, the brands and the sizes.

// What a small picture with a name and price needs, without the rest of the product.
export type Piece = { href: string; name: string; pricePkr: number; image: string | null; drawing: Drawing };

export function Picture({ piece, sizes, eager = false }: { piece: Pick<Piece, "image" | "drawing">; sizes: string; eager?: boolean }) {
  return (
    <span className="picture">
      {piece.image ? <Image src={piece.image} alt="" width={600} height={800} sizes={sizes} loading={eager ? "eager" : "lazy"} /> : <Garment drawing={piece.drawing} />}
    </span>
  );
}

export function SlidingShelf({ title, link, children }: { title: React.ReactNode; link?: React.ReactNode; children: React.ReactNode }) {
  const row = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLElement>(null);
  const measure = useCallback(() => {
    if (!row.current || !bar.current) return;
    const { clientWidth, scrollWidth, scrollLeft } = row.current;
    bar.current.style.width = `${(clientWidth / scrollWidth) * 100}%`;
    bar.current.style.transform = `translateX(${(scrollLeft / clientWidth) * 100}%)`;
  }, []);
  useEffect(() => {
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure]);
  const slide = (way: 1 | -1) => row.current?.scrollBy({ left: way * row.current.clientWidth * 0.8, behavior: "smooth" });
  return (
    <>
      <div className="home-head">
        {title}
        <div className="shelf-tools">
          <div className="shelf-arrows">
            <button type="button" onClick={() => slide(-1)} aria-label="Slide back"><ArrowLeft size={20} strokeWidth={1.75} /></button>
            <button type="button" onClick={() => slide(1)} aria-label="Slide on"><ArrowRight size={20} strokeWidth={1.75} /></button>
          </div>
          {link}
        </div>
      </div>
      <div ref={row} className="shelf" onScroll={measure}>{children}</div>
      <div className="shelf-progress" aria-hidden="true"><i ref={bar} /></div>
    </>
  );
}

export type BrandPanel = { name: string; count: number; href: string; pieces: Piece[] };

// One brand open at a time; the others are narrow strips to tap.
export function BrandPanels({ brands }: { brands: BrandPanel[] }) {
  const [open, setOpen] = useState(0);
  return (
    <div className="brands">
      {brands.map((brand, index) => (
        <div key={brand.name} className="brand" data-open={index === open ? "" : undefined}>
          {index === open ? (
            <div className="brand-open">
              <StoreLink href={brand.href} tabIndex={-1} aria-hidden="true"><Picture piece={brand.pieces[0]!} sizes="(min-width: 900px) 35vw, 100vw" /></StoreLink>
              <div className="brand-info">
                <h3>{brand.name}</h3>
                <p>{brand.count} pieces</p>
                <ul>
                  {brand.pieces.slice(1).map((piece) => (
                    <li key={piece.href}><StoreLink href={piece.href} aria-label={`${piece.name}, ${formatRs(piece.pricePkr)}`}><Picture piece={piece} sizes="70px" /></StoreLink></li>
                  ))}
                </ul>
                <StoreLink href={brand.href} className="button go">See {brand.name}</StoreLink>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => setOpen(index)} aria-label={`${brand.name}, ${brand.count} pieces`}>
              <span>{brand.name}</span>
              <span className="brand-count">{brand.count}</span>
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

type SizeOption = { value: string; label: string; href: string; total: number; inStock: number; pieces: Piece[] };
export type SizeScale = { kind: "letter" | "waist" | "age"; sizes: SizeOption[] };

const SCALES = {
  letter: { tab: "Tops and trousers", hint: "", usual: "L" },
  waist: { tab: "Jeans", hint: "Your waist in inches.", usual: "34" },
  age: { tab: "Kids", hint: "The child’s age in years.", usual: "8Y" },
} as const;

const usualOf = (scale: SizeScale) => (scale.sizes.find(({ value }) => value === SCALES[scale.kind].usual) ?? scale.sizes[Math.floor(scale.sizes.length / 2)]!).value;

function stockText({ total, inStock }: SizeOption): string {
  if (!inStock) return "We check these for you on WhatsApp before you order.";
  return inStock === total ? `${inStock} in stock in this size.` : `${inStock} in stock in this size. We check the other ${total - inStock} for you on WhatsApp.`;
}

export function SizeShelf({ scales }: { scales: SizeScale[] }) {
  const [kind, setKind] = useState(scales[0]!.kind);
  const scale = scales.find((entry) => entry.kind === kind)!;
  const [picked, setPicked] = useState(usualOf(scale));
  const size = scale.sizes.find(({ value }) => value === picked)!;
  return (
    <div className="size-shelf">
      <div>
        <h2>What’s here <em>in your size</em></h2>
        <div className="size-scales" role="group" aria-label="Kind of size">
          {scales.map((entry) => (
            <button key={entry.kind} type="button" aria-pressed={entry.kind === kind} onClick={() => { setKind(entry.kind); setPicked(usualOf(entry)); }}>{SCALES[entry.kind].tab}</button>
          ))}
        </div>
        <div className="size-boxes" role="group" aria-label="Your size">
          {scale.sizes.map(({ value, label }) => (
            <button key={value} type="button" aria-pressed={value === picked} aria-label={`${kind === "age" ? "Age" : "Size"} ${label}`} onClick={() => setPicked(value)}>{label}</button>
          ))}
        </div>
        <p className="size-found" aria-live="polite">{SCALES[kind].hint} {stockText(size)}</p>
        <StoreLink href={size.href} className="more-link">See all {size.total} for {kind === "age" ? "age" : "size"} {size.label}</StoreLink>
      </div>
      <ul className="size-pieces">
        {size.pieces.map((piece) => (
          <li key={piece.href}>
            <StoreLink href={piece.href}>
              <Picture piece={piece} sizes="(min-width: 900px) 18vw, 33vw" />
              <span className="piece-name">{piece.name}</span>
              <span className="piece-price">{formatRs(piece.pricePkr)}</span>
            </StoreLink>
          </li>
        ))}
      </ul>
    </div>
  );
}
