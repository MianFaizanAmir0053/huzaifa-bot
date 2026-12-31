"use client";

import Image from "next/image";
import { useState } from "react";
import type { Drawing } from "@/storefront/garments";
import { Garment } from "../../_components/garment";

type Props = { images: string[]; name: string; drawing: Drawing; children?: React.ReactNode };

// The photos: a strip to swipe on phones, all of them under each other on wider screens.
// `children` lie over the photo.
export function Gallery({ images, name, drawing, children }: Props) {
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

  return (
    <div className="gallery">
      <div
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
          <Image key={image} src={image} alt={index === 0 ? name : `${name}, photo ${index + 1}`} width={900} height={1200} sizes="(min-width: 900px) 50vw, 100vw" loading={index === 0 ? "eager" : "lazy"} fetchPriority={index === 0 ? "high" : undefined} />
        ))}
      </div>
      {children}
      {images.length > 1 ? <p className="gallery-count" aria-hidden="true">{current + 1} / {images.length}</p> : null}
    </div>
  );
}
