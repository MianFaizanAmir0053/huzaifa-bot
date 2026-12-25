"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import type { Drawing } from "@/storefront/garments";
import { Garment } from "../../_components/garment";

type Props = { images: string[]; name: string; drawing: Drawing; children?: React.ReactNode };

// A strip of photos: swipe on phones, thumbnails beside it on wider screens. Works by plain scrolling.
// `children` lie over the photo.
export function Gallery({ images, name, drawing, children }: Props) {
  const strip = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(0);

  if (!images.length) {
    return (
      <figure className="gallery drawn">
        <Garment drawing={drawing} />
        <figcaption>Photo coming soon</figcaption>
        {children}
      </figure>
    );
  }

  const show = (index: number) => {
    const element = strip.current;
    if (!element) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    element.scrollTo({ left: (element.children[index] as HTMLElement | undefined)?.offsetLeft ?? 0, behavior: reduce ? "auto" : "smooth" });
  };

  return (
    <div className="gallery">
      <div
        ref={strip}
        className="gallery-strip"
        tabIndex={images.length > 1 ? 0 : undefined}
        role="group"
        aria-label={`Photos of ${name}`}
        onScroll={(event) => {
          const element = event.currentTarget;
          if (element.clientWidth) setCurrent(Math.round(element.scrollLeft / element.clientWidth));
        }}
      >
        {images.map((image, index) => (
          <Image key={image} src={image} alt={index === 0 ? name : `${name}, photo ${index + 1}`} width={900} height={1200} sizes="(min-width: 900px) 56vw, 100vw" loading={index === 0 ? "eager" : "lazy"} fetchPriority={index === 0 ? "high" : undefined} />
        ))}
      </div>
      {children}
      {images.length > 1 ? (
        <>
          <div className="thumbs" role="group" aria-label="Photos">
            {images.map((image, index) => (
              <button key={image} type="button" aria-label={`Photo ${index + 1} of ${images.length}`} aria-current={index === current ? "true" : undefined} onClick={() => show(index)}>
                <Image src={image} alt="" width={60} height={80} />
              </button>
            ))}
          </div>
          <p className="gallery-count" aria-hidden="true">{current + 1} / {images.length}</p>
        </>
      ) : null}
    </div>
  );
}
