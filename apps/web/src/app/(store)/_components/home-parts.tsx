"use client";

import { ArrowLeft, ArrowRight, Pause, Play } from "lucide-react";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Drawing } from "@/storefront/garments";
import { formatRs } from "@/storefront/types";
import { Garment } from "./garment";
import { StoreLink } from "./store-link";

// The parts of the home page that move: the doors at the top, the sliding rows, the rail of tags, the sizes and the brands.

// What a small picture with a name and price needs, without the rest of the product.
export type Piece = { href: string; name: string; pricePkr: number; image: string | null; drawing: Drawing };

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function Picture({ piece, sizes, eager = false }: { piece: Pick<Piece, "image" | "drawing">; sizes: string; eager?: boolean }) {
  return (
    <span className="picture">
      {piece.image ? <Image src={piece.image} alt="" width={600} height={800} sizes={sizes} loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : undefined} /> : <Garment drawing={piece.drawing} />}
    </span>
  );
}

/* ---- The doors ---- */

// One kind of clothing. `heading`: in place of its name. `drawing`: shown while there is no photo of it.
export type Door = {
  label: string;
  heading?: React.ReactNode;
  line: string;
  href: string;
  action: string;
  pieces: Piece[];
  drawing: Drawing;
  sizes: { label: string; href: string }[];
};

// Like a wardrobe on a wide screen: one door open, the others narrow beside it. On phones one fills the screen and the
// next is a swipe away. It goes on by itself until they choose one: the bar that fills up is the clock.
export function Doors({ doors }: { doors: Door[] }) {
  const [open, setOpen] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [inView, setInView] = useState(true);
  // Nothing comes in by itself before the first change, so the page opens with its picture already there.
  const [moved, setMoved] = useState(false);
  const strip = useRef<HTMLUListElement>(null);
  // The slide a button or the clock is sliding to. The ones passed on the way there don't count.
  const aim = useRef<number | null>(null);

  useEffect(() => {
    if (!strip.current) return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry!.isIntersecting), { threshold: 0.4 });
    observer.observe(strip.current);
    return () => observer.disconnect();
  }, []);

  // A tablet that is turned keeps its slide.
  useEffect(() => {
    let width = window.innerWidth;
    const fit = () => {
      const row = strip.current;
      if (!row || window.innerWidth === width) return;
      width = window.innerWidth;
      if (row.scrollWidth > row.clientWidth + 1) row.scrollTo({ left: open * row.clientWidth, behavior: "instant" });
    };
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [open]);

  const show = (index: number) => {
    const row = strip.current;
    setOpen(index);
    setMoved(true);
    if (!row || row.scrollWidth <= row.clientWidth + 1 || Math.abs(row.scrollLeft - index * row.clientWidth) < 2) return;
    aim.current = index;
    row.scrollTo({ left: index * row.clientWidth, behavior: calm() ? "auto" : "smooth" });
  };
  const choose = (index: number) => {
    setPlaying(false);
    show(index);
  };

  return (
    <section className="doors" aria-label="Kinds of clothing" data-playing={playing && doors.length > 1 ? "" : undefined} data-held={inView ? undefined : ""} data-moved={moved ? "" : undefined} style={{ "--doors": doors.length } as React.CSSProperties}>
      <ul
        ref={strip}
        className="doors-strip"
        onPointerDown={() => {
          aim.current = null;
        }}
        onScroll={({ currentTarget: { scrollLeft, clientWidth, scrollWidth } }) => {
          if (!clientWidth || scrollWidth <= clientWidth + 1) return;
          const at = Math.round(scrollLeft / clientWidth);
          if (aim.current !== null) {
            if (Math.abs(scrollLeft - aim.current * clientWidth) < 2) aim.current = null;
          } else if (at !== open) {
            setOpen(at);
            setPlaying(false);
          }
        }}
        onScrollEnd={({ currentTarget: { scrollLeft, clientWidth, scrollWidth } }) => {
          // Stopped somewhere else than it was sliding to.
          aim.current = null;
          if (clientWidth && scrollWidth > clientWidth + 1) setOpen(Math.round(scrollLeft / clientWidth));
        }}
      >
        {doors.map((door, index) => (
          <li key={door.label} className="door" data-open={index === open ? "" : undefined}>
            <button
              type="button"
              className="door-label"
              onClick={({ detail, currentTarget }) => {
                choose(index);
                // With the keyboard: on to what is inside, as this button goes away.
                const inside = currentTarget.nextElementSibling;
                if (!detail) requestAnimationFrame(() => inside?.querySelector<HTMLElement>(".button")?.focus({ preventScroll: true }));
              }}
              aria-label={`Show ${door.label}`}
            >
              <span>{door.label}</span>
            </button>
            <div className="door-inside">
              {door.pieces.length ? (
                <ul className="door-pieces" data-count={door.pieces.length}>
                  {door.pieces.map((piece) => (
                    <li key={piece.image}>
                      <StoreLink href={piece.href} aria-label={`${piece.name}, ${formatRs(piece.pricePkr)}`}>
                        <Picture piece={piece} sizes={door.pieces.length === 1 ? "(min-width: 900px) 40vw, 100vw" : "(min-width: 900px) 25vw, 50vw"} eager={index === 0} />
                        <span className="door-price">{formatRs(piece.pricePkr)}</span>
                      </StoreLink>
                    </li>
                  ))}
                </ul>
              ) : (
                <StoreLink href={door.href} className="door-drawing" tabIndex={-1} aria-hidden="true"><Garment drawing={door.drawing} /></StoreLink>
              )}
              <div className="door-text">
                {door.heading ?? <h2>{door.label}</h2>}
                <p>{door.line}</p>
                {door.sizes.length ? (
                  <ul className="door-sizes" aria-label={`${door.label} in your size`}>
                    {door.sizes.map((size) => <li key={size.href}><StoreLink href={size.href} aria-label={`${door.label}, size ${size.label}`}>{size.label}</StoreLink></li>)}
                  </ul>
                ) : null}
                <StoreLink href={door.href} className="button go">{door.action} <ArrowRight size={19} strokeWidth={2} aria-hidden="true" /></StoreLink>
              </div>
            </div>
          </li>
        ))}
      </ul>
      {doors.length > 1 ? (
        <div className="door-ticks">
          {doors.map((door, index) => (
            <button key={door.label} type="button" onClick={() => choose(index)} aria-label={`Show ${door.label}`} aria-current={index === open ? "true" : undefined}>
              <i key={index === open ? `on ${playing}` : "off"} onAnimationEnd={() => show((open + 1) % doors.length)} />
            </button>
          ))}
          <button type="button" className="door-pause" onClick={() => setPlaying(!playing)} aria-label={playing ? "Stop the slides" : "Play the slides"}>
            {playing ? <Pause size={17} strokeWidth={2} /> : <Play size={17} strokeWidth={2} />}
          </button>
        </div>
      ) : null}
    </section>
  );
}

/* ---- Sliding rows ---- */

// The row, the line under it that shows how far along it is, and arrows that stop at its ends. `content`: what is in it
// now, when that changes.
function useRow<Row extends HTMLElement>(content?: string) {
  const row = useRef<Row>(null);
  const bar = useRef<HTMLElement>(null);
  const [ends, setEnds] = useState({ start: true, end: false });
  const measure = useCallback(() => {
    if (!row.current) return;
    const { clientWidth, scrollWidth, scrollLeft } = row.current;
    if (bar.current) {
      bar.current.style.width = `${(clientWidth / scrollWidth) * 100}%`;
      bar.current.style.transform = `translateX(${(scrollLeft / clientWidth) * 100}%)`;
    }
    const start = scrollLeft < 4;
    const end = scrollLeft + clientWidth > scrollWidth - 4;
    setEnds((was) => (was.start === start && was.end === end ? was : { start, end }));
  }, []);
  useEffect(() => {
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure, content]);
  const slide = (way: 1 | -1) => row.current?.scrollBy({ left: way * row.current.clientWidth * 0.8, behavior: calm() ? "auto" : "smooth" });
  const arrows = (
    <div className="shelf-arrows" data-still={ends.start && ends.end ? "" : undefined}>
      <button type="button" onClick={() => slide(-1)} disabled={ends.start} aria-label="Slide back"><ArrowLeft size={20} strokeWidth={1.75} /></button>
      <button type="button" onClick={() => slide(1)} disabled={ends.end} aria-label="Slide on"><ArrowRight size={20} strokeWidth={1.75} /></button>
    </div>
  );
  return { row, measure, arrows, progress: <div className="shelf-progress" data-still={ends.start && ends.end ? "" : undefined} aria-hidden="true"><i ref={bar} /></div> };
}

export function SlidingShelf({ title, link, className = "", children }: { title: React.ReactNode; link?: React.ReactNode; className?: string; children: React.ReactNode }) {
  const { row, measure, arrows, progress } = useRow<HTMLDivElement>();
  return (
    <>
      <div className="home-head" data-rise="">
        {title}
        <div className="shelf-tools">
          {arrows}
          {link}
        </div>
      </div>
      <div ref={row} className={`shelf ${className}`} data-rise="" onScroll={measure}>{children}</div>
      {progress}
    </>
  );
}

/* ---- The rail ---- */

export type Tag = Piece & { sizes: string[] };
export type Rail = { label: string; line: string; href: string; all: string; tags: Tag[] };

// The kinds of clothing with few photos yet hang here as price tags, one kind at a time. They sway when the row slides.
export function TagRail({ title, rails }: { title: React.ReactNode; rails: Rail[] }) {
  const [open, setOpen] = useState(0);
  const rail = rails[open] ?? rails[0]!;
  const { row, measure, arrows, progress } = useRow<HTMLUListElement>(rail.label);
  const last = useRef({ left: 0, at: 0 });
  const rest = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(rest.current), []);

  const sway = (element: HTMLElement) => {
    const now = performance.now();
    const speed = (element.scrollLeft - last.current.left) / Math.max(8, now - last.current.at);
    last.current = { left: element.scrollLeft, at: now };
    element.style.setProperty("--sway", `${Math.max(-7, Math.min(7, speed * 4)).toFixed(1)}deg`);
    clearTimeout(rest.current);
    rest.current = setTimeout(() => element.style.setProperty("--sway", "0deg"), 90);
  };

  return (
    <div className="rail-part">
      <div className="home-head" data-rise="">
        {title}
        <div className="shelf-tools">{arrows}</div>
      </div>
      <div className="rail-tabs" role="group" aria-label="Kind of clothing">
        {rails.map(({ label }, index) => (
          <button
            key={label}
            type="button"
            aria-pressed={label === rail.label}
            onClick={({ currentTarget }) => {
              setOpen(index);
              row.current?.scrollTo({ left: 0 });
              const tabs = currentTarget.parentElement!;
              tabs.scrollTo({ left: currentTarget.offsetLeft - (tabs.clientWidth - currentTarget.offsetWidth) / 2, behavior: calm() ? "auto" : "smooth" });
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <ul
        key={rail.label}
        ref={row}
        className="shelf rail"
        data-rise=""
        onScroll={({ currentTarget }) => {
          measure();
          sway(currentTarget);
        }}
      >
        {rail.tags.map((tag) => (
          <li key={tag.href}>
            <StoreLink href={tag.href} className="tag-card">
              <Garment drawing={tag.drawing} />
              <span className="tag-name">{tag.name}</span>
              <span className="tag-price">{formatRs(tag.pricePkr)}</span>
              <span className="tag-sizes">{tag.sizes.length ? tag.sizes.join("  ") : "See sizes"}</span>
            </StoreLink>
          </li>
        ))}
        <li>
          <StoreLink href={rail.href} className="tag-card tag-all">
            <span className="tag-name">{rail.all}</span>
            <span className="tag-sizes">{rail.line}</span>
            <ArrowRight size={30} strokeWidth={1.5} aria-hidden="true" />
          </StoreLink>
        </li>
      </ul>
      {progress}
    </div>
  );
}

/* ---- Brands ---- */

// Large names in one line that moves along with the page, and by hand.
export function BrandStrip({ brands }: { brands: { name: string; count: number; href: string }[] }) {
  const strip = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const row = strip.current;
    if (!row || calm()) return;
    let last = 0;
    let frame = 0;
    const move = () => {
      frame = 0;
      // Moved by hand: theirs from now on.
      if (Math.abs(row.scrollLeft - last) > 2) return stop();
      const { top, height } = row.getBoundingClientRect();
      // At its start when it comes up, and at its end well before it leaves.
      const way = (window.innerHeight - top) / (window.innerHeight + height);
      row.scrollLeft = Math.max(0, Math.min(1, (way - 0.25) / 0.5)) * (row.scrollWidth - row.clientWidth);
      last = row.scrollLeft;
    };
    const onScroll = () => {
      frame ||= requestAnimationFrame(move);
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return stop;
  }, []);
  return (
    <ul ref={strip} className="brand-strip">
      {brands.map((brand) => (
        <li key={brand.href}><StoreLink href={brand.href} aria-label={`${brand.name}, ${brand.count} pieces`}>{brand.name}<sup>{brand.count}</sup></StoreLink></li>
      ))}
    </ul>
  );
}

/* ---- Sizes ---- */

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
  const scale = scales.find((entry) => entry.kind === kind) ?? scales[0]!;
  const [picked, setPicked] = useState(usualOf(scale));
  // The last piece in a size can be sold while they look at it.
  const size = scale.sizes.find(({ value }) => value === picked) ?? scale.sizes.find(({ value }) => value === usualOf(scale))!;
  return (
    <div className="size-shelf">
      <div data-rise="">
        <h2>What’s here <em>in your size</em></h2>
        <div className="size-scales" role="group" aria-label="Kind of size">
          {scales.map((entry) => (
            <button key={entry.kind} type="button" aria-pressed={entry === scale} onClick={() => { setKind(entry.kind); setPicked(usualOf(entry)); }}>{SCALES[entry.kind].tab}</button>
          ))}
        </div>
        <div className="size-boxes" role="group" aria-label="Your size">
          {scale.sizes.map(({ value, label }) => (
            <button key={value} type="button" aria-pressed={value === size.value} aria-label={`${kind === "age" ? "Age" : "Size"} ${label}`} onClick={() => setPicked(value)}>{label}</button>
          ))}
        </div>
        <p className="size-found" aria-live="polite">{SCALES[kind].hint} {stockText(size)}</p>
        <StoreLink href={size.href} className="button pick">See all {size.total} for {kind === "age" ? "age" : "size"} {size.label} <ArrowRight size={19} strokeWidth={2} aria-hidden="true" /></StoreLink>
      </div>
      {/* Another size deals them out anew. */}
      <ul key={`${kind} ${picked}`} className="size-pieces" data-rise="">
        {size.pieces.map((piece) => (
          <li key={piece.href}>
            <StoreLink href={piece.href}>
              <Picture piece={piece} sizes="(min-width: 900px) 25vw, 50vw" />
              <span className="piece-name">{piece.name}</span>
              <span className="piece-price">{formatRs(piece.pricePkr)}</span>
            </StoreLink>
          </li>
        ))}
      </ul>
    </div>
  );
}
