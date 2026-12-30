"use client";

import { useState, type PointerEvent } from "react";
import { compactRs, niceScale, type Bucket } from "@/analytics/ranges";
import { cn } from "@/lib/utils";
import { formatRs } from "@/storefront/types";

// As many dates as fit under the columns on a phone.
const MAX_DATES = 6;

// One column per day or week. The line above it is about the best one, or about the one under the pointer or finger, or
// picked with the arrow keys.
export function SalesChart({ buckets, unit }: { buckets: Bucket[]; unit: "day" | "week" }) {
  const [picked, setPicked] = useState<number | null>(null);
  const best = buckets.reduce((top, { sales }, index) => (sales > buckets[top]!.sales ? index : top), 0);
  const shown = buckets[picked ?? best]!;
  const orders = `${shown.orders.toLocaleString("en-PK")} order${shown.orders === 1 ? "" : "s"}`;
  const { top, ticks } = niceScale(buckets[best]!.sales);
  const width = 100 / buckets.length;
  const every = Math.ceil(buckets.length / MAX_DATES);

  const pick = ({ currentTarget, clientX }: PointerEvent<HTMLElement>) => {
    const plot = currentTarget.getBoundingClientRect();
    const index = Math.floor(((clientX - plot.left) / plot.width) * buckets.length);
    setPicked(Math.min(Math.max(index, 0), buckets.length - 1));
  };

  return (
    <figure className="flex min-w-0 flex-col gap-6">
      <figcaption className="flex flex-col gap-1.5">
        <span className="text-sm text-muted-foreground">{picked === null ? `Best ${unit}: ${shown.label}` : shown.label}</span>
        <span className="flex flex-wrap items-baseline gap-x-2.5">
          <strong className="type-narrow text-3xl leading-none font-bold">{formatRs(shown.sales)}</strong>
          <span className="type-narrow text-muted-foreground">{orders}</span>
        </span>
      </figcaption>
      <div className="relative pl-12">
        <input
          type="range"
          min={0}
          max={buckets.length - 1}
          value={picked ?? best}
          onChange={(event) => setPicked(Number(event.target.value))}
          onFocus={() => setPicked(best)}
          onBlur={() => setPicked(null)}
          aria-label={`Sales per ${unit}`}
          aria-valuetext={`${shown.label}: ${formatRs(shown.sales)}, ${orders}`}
          className="peer sr-only"
        />
        <div
          aria-hidden="true"
          // A finger that moves sideways picks; up and down still scrolls the page.
          className="relative h-56 touch-pan-y select-none peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-ring sm:h-64"
          onPointerDown={pick}
          onPointerMove={pick}
          onPointerLeave={(event) => (event.pointerType === "mouse" ? setPicked(null) : undefined)}
        >
          {picked !== null ? <span className="absolute inset-y-0 bg-accent" style={{ left: `${picked * width}%`, width: `${width}%` }} /> : null}
          {ticks.map((tick) => (
            <span key={tick} className="absolute inset-x-0 border-t" style={{ bottom: `${(tick / top) * 100}%` }}>
              <span className="type-narrow absolute right-full mr-2 -translate-y-1/2 text-xs whitespace-nowrap text-muted-foreground">
                {tick === top ? `Rs ${compactRs(tick)}` : compactRs(tick)}
              </span>
            </span>
          ))}
          <div className="absolute inset-0 flex">
            {buckets.map((bucket, index) => (
              <span key={bucket.day} className="flex min-w-0 flex-1 items-end justify-center px-px">
                <span className={cn("w-full max-w-6 bg-foreground", index === picked && "bg-primary light:bg-foreground")} style={{ height: `${(bucket.sales / top) * 100}%`, minHeight: bucket.sales ? 2 : 0 }} />
              </span>
            ))}
          </div>
        </div>
        <div aria-hidden="true" className="mt-2 flex">
          {buckets.map((bucket, index) => (
            <span key={bucket.day} className="type-narrow flex min-w-0 flex-1 justify-center text-xs whitespace-nowrap text-muted-foreground">
              {/* Counted from the right, so the last day always has its date. */}
              {(buckets.length - 1 - index) % every === 0 ? bucket.short : null}
            </span>
          ))}
        </div>
      </div>
    </figure>
  );
}
