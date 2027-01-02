"use client";

import { ArrowLeft, ArrowRight } from "lucide-react";
import Image from "next/image";
import { useEffect, useRef, useState, ViewTransition } from "react";
import type { Drawing } from "@/storefront/garments";
import { Garment } from "../../_components/garment";

type Props = { id: string; images: string[]; name: string; drawing: Drawing; children?: React.ReactNode };

// The same for the photo and its small copy, so the browser loads one file for both.
const SIZES = "(min-width: 900px) 50vw, 100vw";

// One photo at a time: swiped on phones, with arrows and small copies to click on wider screens.
// `children` lie over the photo.
export function Gallery({ id, images, name, drawing, children }: Props) {
  const [current, setCurrent] = useState(0);
  const strip = useRef<HTMLDivElement>(null);
  const thumbs = useRef<HTMLUListElement>(null);
  // The photo an arrow or a small copy is sliding to. The ones passed on the way there don't count.
  const aim = useRef<number | null>(null);

  useEffect(() => {
    const row = thumbs.current;
    const picked = row?.children[current] as HTMLElement | undefined;
    if (row && picked) row.scrollLeft = picked.offsetLeft - (row.clientWidth - picked.offsetWidth) / 2;
  }, [current]);

  // The picture of the card that was tapped grows into the first one here (product-card.tsx).
  const grown = (picture: React.ReactNode) => <ViewTransition key="first" name={`piece-${id}`} share="piece" default="none">{picture}</ViewTransition>;
  if (!images.length) {
    return (
      <figure className="gallery drawn">
        {grown(<Garment drawing={drawing} />)}
        <figcaption>Photo coming soon</figcaption>
        {children}
      </figure>
    );
  }

  const several = images.length > 1;
  const show = (index: number) => {
    if (!strip.current) return;
    aim.current = index;
    setCurrent(index);
    strip.current.scrollTo({ left: index * strip.current.clientWidth });
  };
  const letGo = () => {
    aim.current = null;
  };

  return (
    <div className="gallery">
      <div className="gallery-stage">
        <div
          ref={strip}
          className="gallery-strip"
          tabIndex={several ? 0 : undefined}
          role="group"
          aria-label={`Photos of ${name}`}
          onPointerDown={letGo}
          onWheel={letGo}
          onKeyDown={letGo}
          onScroll={({ currentTarget: { scrollLeft, clientWidth } }) => {
            if (!clientWidth) return;
            if (aim.current === null) setCurrent(Math.round(scrollLeft / clientWidth));
            else if (Math.abs(scrollLeft - aim.current * clientWidth) < 2) letGo();
          }}
        >
          {images.map((image, index) => {
            const photo = <Image key={image} src={image} alt={index === 0 ? name : `${name}, photo ${index + 1}`} width={900} height={1200} sizes={SIZES} loading={index === 0 ? "eager" : "lazy"} fetchPriority={index === 0 ? "high" : undefined} />;
            return index === 0 ? grown(photo) : photo;
          })}
        </div>
        {children}
        {several ? (
          <>
            <button type="button" className="gallery-arrow back" onClick={() => show(current - 1)} disabled={current === 0} aria-label="Previous photo"><ArrowLeft size={22} strokeWidth={1.75} /></button>
            <button type="button" className="gallery-arrow on" onClick={() => show(current + 1)} disabled={current === images.length - 1} aria-label="Next photo"><ArrowRight size={22} strokeWidth={1.75} /></button>
            <p className="gallery-count" aria-hidden="true">{current + 1} / {images.length}</p>
          </>
        ) : null}
      </div>
      {several ? (
        <ul ref={thumbs} className="gallery-thumbs">
          {images.map((image, index) => (
            <li key={image}>
              <button type="button" onClick={() => show(index)} aria-label={`Show photo ${index + 1} of ${images.length}`} aria-current={index === current ? "true" : undefined}>
                <Image src={image} alt="" width={900} height={1200} sizes={SIZES} loading="lazy" fetchPriority="low" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
