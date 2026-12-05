"use client";

import { Heart, Menu, Search, ShoppingBag, X } from "lucide-react";
import Form from "next/form";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { showBag, useBag, useSaved } from "./shopper";

type NavItem = { label: string; href: string };

// The desktop bar shows this many categories; the rest stay one tap away in the menu and on the shop page.
const BAR_CATEGORIES = 6;

function SearchForm({ onDone, autoFocus = false }: { onDone?: () => void; autoFocus?: boolean }) {
  const params = useSearchParams();
  const current = params.get("q") ?? "";
  return (
    <Form action="/shop" className="search-form" role="search" onSubmit={onDone}>
      <Search size={18} aria-hidden="true" />
      <input key={current} name="q" type="search" defaultValue={current} placeholder="Search: red kurta, laal jora, abaya" aria-label="Search products" maxLength={100} autoFocus={autoFocus} />
    </Form>
  );
}

// Closes the menu whenever the page changes, including a filter on the same page.
function CloseOnNavigate({ onNavigate }: { onNavigate: () => void }) {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const ref = useRef(onNavigate);
  useEffect(() => {
    ref.current = onNavigate;
  });
  useEffect(() => ref.current(), [pathname, search]);
  return null;
}

// `collections`: featured landing pages, shown by name before the categories.
export function StoreHeader({ shopName, categories, collections, hasCollections, hasSale }: { shopName: string; categories: NavItem[]; collections: NavItem[]; hasCollections: boolean; hasSale: boolean }) {
  const menu = useRef<HTMLDialogElement>(null);
  const [searching, setSearching] = useState(false);
  const bag = useBag();
  const saved = useSaved();
  const count = bag.reduce((sum, line) => sum + line.quantity, 0);

  return (
    <header className="store-header">
      <div className="header-row wrap">
        <button type="button" className="icon-plain menu-button" onClick={() => menu.current?.showModal()} aria-label="Open menu">
          <Menu size={22} />
        </button>
        <Link href="/" className="wordmark">{shopName}</Link>
        <nav className="header-nav" aria-label="Categories">
          <Link href="/shop?sort=newest">New in</Link>
          {collections.map((item) => (
            <Link key={item.href} href={item.href}>{item.label}</Link>
          ))}
          {categories.slice(0, Math.max(0, BAR_CATEGORIES - collections.length)).map((item) => (
            <Link key={item.href} href={item.href}>{item.label}</Link>
          ))}
          {hasSale ? <Link href="/shop?sale=1" className="sale-link">Sale</Link> : null}
        </nav>
        <div className="header-tools">
          <button type="button" className="icon-plain" aria-expanded={searching} aria-controls="header-search" aria-label="Search" onClick={() => setSearching((open) => !open)}>
            {searching ? <X size={21} /> : <Search size={21} />}
          </button>
          <Link href="/saved" className="icon-plain" aria-label={`Saved items${saved.length ? `, ${saved.length}` : ""}`}>
            <Heart size={21} />
            {saved.length ? <span className="count-dot" aria-hidden="true">{saved.length}</span> : null}
          </Link>
          <button type="button" className="icon-plain" onClick={showBag} aria-label={`Open bag, ${count} item${count === 1 ? "" : "s"}`}>
            <ShoppingBag size={21} />
            {count ? <span className="count-dot solid" aria-hidden="true">{count}</span> : null}
          </button>
        </div>
      </div>
      {searching ? (
        <div id="header-search" className="header-search wrap">
          <Suspense>
            <SearchForm autoFocus onDone={() => setSearching(false)} />
          </Suspense>
        </div>
      ) : null}

      <dialog ref={menu} className="side-sheet left" aria-label="Menu" onClick={(event) => event.target === event.currentTarget && menu.current?.close()}>
        <div className="sheet-body">
          <div className="sheet-head">
            <p className="wordmark">{shopName}</p>
            <button type="button" className="icon-plain" onClick={() => menu.current?.close()} aria-label="Close menu"><X size={22} /></button>
          </div>
          <Suspense>
            <SearchForm onDone={() => menu.current?.close()} />
            <CloseOnNavigate onNavigate={() => menu.current?.close()} />
          </Suspense>
          <nav aria-label="Menu" className="sheet-nav">
            <Link href="/shop?sort=newest">New in</Link>
            {collections.map((item) => <Link key={item.href} href={item.href}>{item.label}</Link>)}
            {hasCollections ? <Link href="/collections">All collections</Link> : null}
            <Link href="/shop">Everything</Link>
            {categories.map((item) => <Link key={item.href} href={item.href}>{item.label}</Link>)}
            {hasSale ? <Link href="/shop?sale=1" className="sale-link">Sale</Link> : null}
          </nav>
          <nav aria-label="Help" className="sheet-nav small">
            <Link href="/track">Track an order</Link>
            <Link href="/help">Delivery, returns and contact</Link>
          </nav>
        </div>
      </dialog>
    </header>
  );
}
