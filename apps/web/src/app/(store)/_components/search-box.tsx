"use client";

import { Search, X } from "lucide-react";
import Form from "next/form";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { categoryName, EVERYTHING, formatRs, type SearchSuggestions } from "@/storefront/types";
import { Garment } from "./garment";
import { FormBusy, StoreLink } from "./store-link";

const WAIT_MS = 180;

// The search box, with matching categories and products underneath while typing. Enter opens the full results.
export function SearchBox({ onDone }: { onDone?: () => void }) {
  const params = new URLSearchParams(useSearchParams().toString());
  const current = params.get("q") ?? "";
  params.delete("q");
  params.delete("page");
  // Another search on the page puts its words in the box.
  return <SearchField key={current} current={current} without={params.size ? `/?${params}` : EVERYTHING} onDone={onDone} />;
}

// `without`: the page as it is without the search.
function SearchField({ current, without, onDone }: { current: string; without: string; onDone?: () => void }) {
  const [text, setText] = useState(current);
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState<{ q: string; data: SearchSuggestions } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const q = text.trim();

  useEffect(() => {
    if (q.length < 2 || q === current) return;
    const abort = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal: abort.signal });
        if (response.ok) setFound({ q, data: await response.json() });
      } catch {
        // Typing went on, or the network failed: Enter still searches.
      }
    }, WAIT_MS);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [q, current]);

  // The suggestions lie over the page, so a tap anywhere else puts them away.
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  const done = () => {
    setOpen(false);
    onDone?.();
  };

  // The last answer stays up while the next one loads.
  const data = open && q.length >= 2 && q !== current ? found?.data : undefined;
  return (
    <div
      ref={box}
      className="search-box"
      onKeyDown={(event) => event.key === "Escape" && setOpen(false)}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <Form action="/" className="search-form" role="search" onSubmit={done}>
        <Search size={19} strokeWidth={1.75} aria-hidden="true" />
        <input
          ref={input}
          name="q"
          type="search"
          value={text}
          onFocus={() => setOpen(true)}
          onChange={(event) => {
            setText(event.target.value);
            setOpen(true);
          }}
          placeholder="Brand, piece or code"
          aria-label="Search products"
          maxLength={100}
          autoComplete="off"
          enterKeyHint="search"
        />
        {current && text === current ? (
          <StoreLink href={without} className="icon-plain" aria-label="Clear search" onClick={done}><X size={20} strokeWidth={1.75} /></StoreLink>
        ) : text ? (
          <button type="button" className="icon-plain" aria-label="Clear" onClick={() => { setText(""); input.current?.focus(); }}><X size={20} strokeWidth={1.75} /></button>
        ) : null}
        <FormBusy />
      </Form>
      {data ? (
        <div className="suggestions" aria-live="polite">
          {data.corrected ? <p>Showing results for “{data.corrected}”</p> : null}
          {data.total === 0 ? <p>Nothing found for “{found?.q}”. Try a brand, a kind of clothing or a product code.</p> : null}
          {data.closest ? <p>{data.colourToCheck ? `Colours aren’t noted for these yet. We’ll check ${data.colourToCheck} for you.` : "No exact match. These are the closest."}</p> : null}
          {data.categories.length ? (
            <ul className="suggested-categories" aria-label="Categories">
              {data.categories.map((category) => (
                <li key={category.label}><StoreLink href={category.href} onClick={done}>{categoryName(category.label)} <span className="facet-count">{category.count}</span></StoreLink></li>
              ))}
            </ul>
          ) : null}
          {/* Above the products: a phone's keyboard covers the end of the list. */}
          {data.total > data.products.length ? <StoreLink className="see-all" href={`/?q=${encodeURIComponent(found!.q)}`} onClick={done}>See all {data.total} items</StoreLink> : null}
          {data.products.length ? (
            <ul className="suggested-products" aria-label="Products">
              {data.products.map((product) => (
                <li key={product.sku}>
                  <StoreLink href={product.href} onClick={done}>
                    <span className="thumb">
                      {/* eslint-disable-next-line @next/next/no-img-element -- a 48px thumbnail straight from storage */}
                      {product.image ? <img src={product.image} alt="" width={48} height={60} loading="lazy" /> : <Garment drawing={product.drawing} />}
                    </span>
                    <span>{product.name}</span>
                    <span className="suggested-price">{product.inStock ? formatRs(product.pricePkr) : "Sold out"}</span>
                  </StoreLink>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
