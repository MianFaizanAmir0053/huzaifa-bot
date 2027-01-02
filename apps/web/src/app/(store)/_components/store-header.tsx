"use client";

import { Menu, Search, X } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useLayoutEffect, useRef } from "react";
import { ThemeIcon, ThemeLabel } from "@/components/theme-switch";
import { switchTheme } from "@/lib/theme";
import { EVERYTHING } from "@/storefront/types";
import { Picture, type Piece } from "./home-parts";
import { SearchBox } from "./search-box";
import { StoreLink } from "./store-link";
import { WhatsAppIcon } from "./whatsapp-icon";

type NavItem = { label: string; href: string; count: number };
export type MenuTile = NavItem & { piece: Pick<Piece, "image" | "drawing"> };

// The links a wide screen shows in the header, the one of this page underlined.
function MainLinks({ links }: { links: Pick<NavItem, "label" | "href">[] }) {
  const here = `${usePathname()}?${useSearchParams()}`;
  return (
    <ul>
      {links.map((link) => <li key={link.href}><StoreLink href={link.href} aria-current={here === link.href ? "page" : undefined}>{link.label}</StoreLink></li>)}
    </ul>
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
  // Before the new page is shown: an effect would run after the page's transition, with the menu in the way until then.
  useLayoutEffect(() => ref.current(), [pathname, search]);
  return null;
}

function ThemeButton({ className }: { className: string }) {
  return (
    <button type="button" className={`icon-plain ${className}`} onClick={switchTheme}>
      <ThemeIcon size={22} strokeWidth={1.75} />
      <span className="sr-only"><ThemeLabel /></span>
    </button>
  );
}

type Props = { shopName: string; categories: NavItem[]; tiles: MenuTile[]; brands: Pick<NavItem, "label" | "href">[]; total: number; hasNew: boolean; hasSale: boolean; chatHref: string | null };

// How many kinds of clothing fit beside the name; the others are in the menu and on the home page.
const IN_HEADER = 5;

// `chatHref`: a WhatsApp chat with the shop's number, where the bot answers; null hides the link.
export function StoreHeader({ shopName, categories, tiles, brands, total, hasNew, hasSale, chatHref }: Props) {
  const menu = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLDialogElement>(null);
  const close = () => {
    menu.current?.close();
    search.current?.close();
  };
  const openSearch = () => {
    menu.current?.close();
    search.current?.showModal();
    // Inside the same tap, or a phone won't open its keyboard.
    search.current?.querySelector("input")?.focus();
  };
  const kids = tiles.find(({ href }) => href === "/?age=kids");
  const links = [...categories.slice(0, IN_HEADER), ...(kids ? [kids] : []), { label: "Everything", href: EVERYTHING }];

  return (
    <header className="store-header">
      <div className="header-row wrap">
        <button type="button" className="icon-plain menu-button" onClick={() => menu.current?.showModal()} aria-label="Open menu">
          <Menu size={24} strokeWidth={1.75} />
        </button>
        <StoreLink href="/" className="wordmark">{shopName}</StoreLink>
        <nav className="header-nav" aria-label="Main">
          <Suspense><MainLinks links={links} /></Suspense>
        </nav>
        <div className="header-tools">
          <button type="button" className="icon-plain" aria-label="Search" onClick={openSearch}><Search size={23} strokeWidth={1.75} /></button>
          <ThemeButton className="header-theme" />
          {chatHref ? <a href={chatHref} className="icon-plain" target="_blank" rel="noreferrer" aria-label="Chat on WhatsApp"><WhatsAppIcon size={22} /></a> : null}
        </div>
      </div>
      <Suspense><CloseOnNavigate onNavigate={close} /></Suspense>

      <dialog ref={search} className="search-sheet" aria-label="Search" onClick={(event) => event.target === event.currentTarget && close()}>
        <div className="search-body wrap">
          <div className="search-head">
            <h2>Search</h2>
            <button type="button" className="icon-plain" onClick={close} aria-label="Close search"><X size={24} strokeWidth={1.75} /></button>
          </div>
          <Suspense><SearchBox onDone={close} /></Suspense>
          <ul className="search-tries" aria-label="Often looked for">
            {[...tiles, ...brands].map((link) => <li key={link.href}><StoreLink href={link.href}>{link.label}</StoreLink></li>)}
          </ul>
        </div>
      </dialog>

      <dialog ref={menu} className="side-sheet menu-sheet" aria-label="Menu" onClick={(event) => event.target === event.currentTarget && close()}>
        <div className="sheet-body">
          <div className="sheet-head">
            <p className="wordmark">{shopName}</p>
            <ThemeButton className="sheet-theme" />
            <button type="button" className="icon-plain" onClick={close} aria-label="Close menu"><X size={24} strokeWidth={1.75} /></button>
          </div>
          <button type="button" className="menu-search" onClick={openSearch}><Search size={19} strokeWidth={1.75} aria-hidden="true" /> Search</button>
          {tiles.length ? (
            <ul className="menu-tiles">
              {tiles.map((tile) => (
                <li key={tile.href}>
                  <StoreLink href={tile.href}>
                    <Picture piece={tile.piece} sizes="200px" />
                    <span className="tile-name"><span>{tile.label}</span><span className="facet-count">{tile.count}</span></span>
                  </StoreLink>
                </li>
              ))}
            </ul>
          ) : null}
          <nav aria-label="Categories">
            <ul className="sheet-nav">
              <li><StoreLink href={EVERYTHING}>Everything <span className="facet-count">{total}</span></StoreLink></li>
              {hasNew ? <li><StoreLink href="/?sort=newest">New in</StoreLink></li> : null}
              {hasSale ? <li><StoreLink href="/?sale=1">Sale</StoreLink></li> : null}
              {categories.map((item) => (
                <li key={item.href}><StoreLink href={item.href}>{item.label} <span className="facet-count">{item.count}</span></StoreLink></li>
              ))}
            </ul>
          </nav>
          {brands.length ? <ul className="menu-brands" aria-label="Brands">{brands.map((brand) => <li key={brand.href}><StoreLink href={brand.href}>{brand.label}</StoreLink></li>)}</ul> : null}
          <ul className="sheet-help">
            <li><StoreLink href="/help">Help</StoreLink></li>
            <li><StoreLink href="/delivery">Delivery and payment</StoreLink></li>
            {chatHref ? <li><StoreLink href="/track">Track your order</StoreLink></li> : null}
            <li><StoreLink href="/contact">Contact</StoreLink></li>
          </ul>
          {chatHref ? <a href={chatHref} className="button go wide" target="_blank" rel="noreferrer"><WhatsAppIcon size={20} /> Chat on WhatsApp</a> : null}
        </div>
      </dialog>
    </header>
  );
}
