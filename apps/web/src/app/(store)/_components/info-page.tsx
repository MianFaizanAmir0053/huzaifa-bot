import { ViewTransition } from "react";
import { getShop } from "@/storefront/catalog";
import { shopChatHref } from "@/storefront/chat";
import { pagesOf } from "@/storefront/pages";
import { StoreLink } from "./store-link";
import { WhatsAppIcon } from "./whatsapp-icon";

// The frame of the pages about the shop: the heading, what the page says, and the other pages beside it.
export async function InfoPage({ href, title, lead, children }: { href: string; title: React.ReactNode; lead?: React.ReactNode; children?: React.ReactNode }) {
  const shop = await getShop();
  const chat = shopChatHref(shop.storefront.whatsappNumber);
  return (
    <ViewTransition enter="page" exit="page" default="none">
      <main className="info wrap">
        <header className="info-head">
          <h1>{title}</h1>
          {lead ? <p className="info-lead">{lead}</p> : null}
        </header>
        <div className="info-grid">
          <div className="info-body">{children}</div>
          <aside className="info-side">
            <nav aria-label="About the shop">
              <ul>{pagesOf(shop).map((page) => <li key={page.href}><StoreLink href={page.href} aria-current={page.href === href ? "page" : undefined}>{page.label}</StoreLink></li>)}</ul>
            </nav>
            {chat ? <a href={chat} className="button go" target="_blank" rel="noreferrer"><WhatsAppIcon size={20} /> Ask on WhatsApp</a> : null}
          </aside>
        </div>
      </main>
    </ViewTransition>
  );
}

export function InfoPart({ id, title, children }: { id?: string; title: string; children: React.ReactNode }) {
  return <section id={id} data-rise=""><h2>{title}</h2>{children}</section>;
}

// For what the shop hasn't written down yet.
export async function AskUs({ about }: { about: string }) {
  const chat = shopChatHref((await getShop()).storefront.whatsappNumber);
  return <p>{chat ? <a href={chat} target="_blank" rel="noreferrer">Ask us on WhatsApp</a> : "Message us"} {about}.</p>;
}
