"use client";

import { Menu, Search, X } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ThemeIcon, ThemeLabel } from "@/components/theme-switch";
import { switchTheme } from "@/lib/theme";
import { SearchBox } from "./search-box";
import { StoreLink } from "./store-link";
import { WhatsAppIcon } from "./whatsapp-icon";

type NavItem = { label: string; href: string; count: number };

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

function ThemeButton({ className }: { className: string }) {
  return (
    <button type="button" className={`icon-plain ${className}`} onClick={switchTheme}>
      <ThemeIcon size={22} strokeWidth={1.75} />
      <span className="sr-only"><ThemeLabel /></span>
    </button>
  );
}

type Props = { shopName: string; categories: NavItem[]; hasNew: boolean; hasSale: boolean; chatHref: string | null };

// `chatHref`: a WhatsApp chat with the shop's number, where the bot answers; null hides the link.
export function StoreHeader({ shopName, categories, hasNew, hasSale, chatHref }: Props) {
  const menu = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLDivElement>(null);
  // For phones only: wider screens always show the search box.
  const [searching, setSearching] = useState(false);

  const toggleSearch = () => {
    // While the catalog's own search box is on the screen, a second one would only be in the way.
    const own = searching ? null : document.querySelector<HTMLInputElement>(".page-search input");
    const place = own?.getBoundingClientRect();
    if (own && place && place.top >= (search.current?.closest("header")?.getBoundingClientRect().bottom ?? 0) && place.bottom <= window.innerHeight) return own.focus();
    // Shown first and focused inside the same tap, or a phone won't open its keyboard.
    flushSync(() => setSearching((open) => !open));
    if (!searching) search.current?.querySelector("input")?.focus();
  };

  return (
    <header className="store-header">
      <div className="header-row wrap">
        <button type="button" className="icon-plain menu-button" onClick={() => menu.current?.showModal()} aria-label="Open menu">
          <Menu size={24} strokeWidth={1.75} />
        </button>
        <StoreLink href="/" className="wordmark">{shopName}</StoreLink>
        <div ref={search} id="header-search" className={`header-search${searching ? " open" : ""}`}>
          <Suspense>
            <SearchBox onDone={() => setSearching(false)} />
          </Suspense>
        </div>
        <div className="header-tools">
          <button type="button" className="icon-plain search-button" aria-expanded={searching} aria-controls="header-search" aria-label="Search" onClick={toggleSearch}>
            {searching ? <X size={23} strokeWidth={1.75} /> : <Search size={23} strokeWidth={1.75} />}
          </button>
          <StoreLink href="/help" className="header-help">Help</StoreLink>
          <ThemeButton className="header-theme" />
          {chatHref ? (
            <a href={chatHref} className="header-chat" target="_blank" rel="noreferrer" aria-label="Chat on WhatsApp">
              <WhatsAppIcon size={22} />
              <span>WhatsApp</span>
            </a>
          ) : null}
        </div>
      </div>

      <dialog ref={menu} className="side-sheet" aria-label="Menu" onClick={(event) => event.target === event.currentTarget && menu.current?.close()}>
        <div className="sheet-body">
          <div className="sheet-head">
            <p className="wordmark">{shopName}</p>
            <ThemeButton className="sheet-theme" />
            <button type="button" className="icon-plain" onClick={() => menu.current?.close()} aria-label="Close menu"><X size={24} strokeWidth={1.75} /></button>
          </div>
          <Suspense>
            <CloseOnNavigate onNavigate={() => menu.current?.close()} />
          </Suspense>
          <nav aria-label="Categories">
            <ul className="sheet-nav">
              <li><StoreLink href="/">Everything</StoreLink></li>
              {hasNew ? <li><StoreLink href="/?sort=newest">New in</StoreLink></li> : null}
              {hasSale ? <li><StoreLink href="/?sale=1">Sale</StoreLink></li> : null}
              {categories.map((item) => (
                <li key={item.href}><StoreLink href={item.href}>{item.label} <span className="facet-count">{item.count}</span></StoreLink></li>
              ))}
            </ul>
          </nav>
          <ul className="sheet-help">
            <li><StoreLink href="/help">Delivery, returns and contact</StoreLink></li>
            {chatHref ? <li><a href={chatHref} target="_blank" rel="noreferrer">Chat with us on WhatsApp</a></li> : null}
          </ul>
        </div>
      </dialog>
    </header>
  );
}
