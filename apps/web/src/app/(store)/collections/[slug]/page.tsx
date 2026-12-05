import { MessageCircle } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { checkAdmin } from "@/auth/admin";
import { getAppBaseUrl } from "@/config/env";
import { isUpcomingDrop } from "@/landing/drops";
import { excerpt, isValidSlug, KARACHI_DATE_TIME, KARACHI_LAUNCH, landingHref, pageItems, pageState, paragraphs } from "@/landing/pages";
import { productImagePublicUrl } from "@/lib/supabase/service";
import { colorwaysOf, getShop, loadStoreItems, toStoreProduct } from "@/storefront/catalog";
import { isInStock } from "@/storefront/filter";
import { findLandingPage, landingImage } from "@/storefront/landing";
import { formatRs, productHref } from "@/storefront/types";
import { ProductCard } from "../../_components/product-card";
import { DropTeaser } from "./drop-teaser";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ view?: string | string[] }> };

// A live page is open to everyone, and so is the countdown of a drop that's coming. Anything else only to a
// signed-in admin, as a preview (with ?view=teaser, a coming drop as customers see it); everyone else gets the same
// "not found" as for a page that doesn't exist.
const findPage = cache(async (slug: string, view: string | undefined) => {
  if (!isValidSlug(slug)) return null;
  const page = await findLandingPage(slug);
  if (!page) return null;
  const now = Date.now();
  const state = pageState(page, now);
  if (state === "live") return { page, state, now, mode: "live" as const, admin: false };
  // Previews of pages that aren't open yet are for the owner (staff look after photos and orders).
  const check = await checkAdmin();
  const admin = check.ok && check.session.role === "owner";
  if (isUpcomingDrop(page, now) && (!admin || view === "teaser")) return { page, state, now, mode: "teaser" as const, admin };
  return admin ? { page, state, now, mode: "preview" as const, admin } : null;
});

async function lookUp({ params, searchParams }: Props) {
  const [{ slug }, { view }] = await Promise.all([params, searchParams]);
  return findPage(slug, typeof view === "string" ? view : undefined);
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const found = await lookUp(props);
  if (!found) return { title: "Not found" };
  const { page, mode } = found;
  // A coming drop shows its cover only: its products are still a secret.
  const items = mode === "teaser" ? [] : await loadStoreItems({ withUnreleased: mode === "preview" }).catch(() => []);
  const image = landingImage(page, items);
  const opens = mode === "teaser" ? `Opens ${KARACHI_LAUNCH.format(new Date(page.publishedAt!))} (Pakistan time).` : undefined;
  const description = page.seoDescription || excerpt(page.intro) || opens;
  return {
    title: page.title,
    description,
    alternates: { canonical: landingHref(page.slug) },
    openGraph: { title: page.title, description, type: "website", images: image ? [image] : undefined },
    robots: mode === "live" || (mode === "teaser" && !found.admin) ? undefined : { index: false, follow: false },
  };
}

// "</script>" inside a title must not end the script early.
const safeJson = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c");

export default async function CollectionPage(props: Props) {
  const found = await lookUp(props);
  if (!found) notFound();
  const { page, state, mode } = found;
  const preview = mode === "preview";
  const [shop, items] = await Promise.all([getShop(), loadStoreItems({ withUnreleased: mode !== "live" })]);
  const shown = pageItems(page.productIds, items, isInStock);
  if (mode === "teaser") {
    return <DropTeaser page={page} pieces={shown.length} now={found.now} whatsappNumber={shop.storefront.whatsappNumber} adminView={found.admin} />;
  }
  const cover = page.heroImagePath ? productImagePublicUrl(page.heroImagePath) : null;
  // Without a cover photo, the first two pieces with photos stand in for it, like on the front page.
  const picks = cover ? [] : shown.filter((item) => isInStock(item) && item.imagePaths.length).slice(0, 2);
  const text = paragraphs(page.intro);
  const base = getAppBaseUrl();
  const url = base ? `${base}${landingHref(page.slug)}` : null;
  const { whatsappNumber } = shop.storefront;
  const question = `Assalam o Alaikum, I have a question about ${page.title}.${url ? ` ${url}` : ""}`;

  return (
    <main className="collection-page">
      {preview ? (
        <p className="preview-bar" role="status">
          {state === "scheduled" && page.publishedAt
            ? page.isDrop
              ? `Preview: this drop opens ${KARACHI_DATE_TIME.format(new Date(page.publishedAt))} (Pakistan time). Until then customers see a countdown, and these pieces are hidden everywhere in the store.`
              : `Preview: this page goes live ${KARACHI_DATE_TIME.format(new Date(page.publishedAt))} (Pakistan time). Until then only you can see it.`
            : page.isDrop
              ? "Preview: this drop is a draft. Only you can see it, and its pieces are hidden everywhere in the store."
              : "Preview: this page is a draft, so only you can see it."}
          {page.isDrop && state === "scheduled" ? <Link href={`${landingHref(page.slug)}?view=teaser`}>See the countdown</Link> : null}
          <Link href={`/admin/landing-pages/${page.id}`}>Edit in admin</Link>
        </p>
      ) : (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: safeJson({
              "@context": "https://schema.org",
              "@type": "CollectionPage",
              name: page.title,
              description: page.seoDescription || excerpt(page.intro) || undefined,
              url: url ?? undefined,
              mainEntity: {
                "@type": "ItemList",
                itemListElement: shown.map((item, index) => ({ "@type": "ListItem", position: index + 1, name: item.name, url: `${base ?? ""}${productHref(item.sku)}` })),
              },
            }),
          }}
        />
      )}

      <section className={`collection-hero${cover ? " with-cover" : picks.length ? " with-picks" : ""}`}>
        <div className="collection-hero-text">
          {page.eyebrow ? <p className="eyebrow">{page.eyebrow}</p> : null}
          <h1>{page.title}</h1>
          {text.map((paragraph, index) => (
            <p key={index} className="pre">{paragraph}</p>
          ))}
          <div className="hero-actions">
            {shown.length ? <a href="#pieces" className="button light">{shown.length === 1 ? "See the piece" : `See all ${shown.length} pieces`}</a> : null}
            {url ? (
              <a className="text-link light" href={`https://wa.me/?text=${encodeURIComponent(`${page.title} ${url}`)}`} target="_blank" rel="noreferrer">
                Share on WhatsApp
              </a>
            ) : null}
          </div>
        </div>
        {cover ? (
          <div className="collection-hero-media">
            <Image src={cover} alt="" width={1200} height={1500} sizes="(min-width: 900px) 48vw, 100vw" loading="eager" fetchPriority="high" />
          </div>
        ) : picks.length ? (
          <div className="hero-media">
            {picks.map((item, index) => (
              <Link key={item.id} href={productHref(item.sku)} className={index === 0 ? "hero-main" : "hero-side"}>
                <Image
                  src={productImagePublicUrl(item.imagePaths[0]!)}
                  alt={item.name}
                  width={index === 0 ? 900 : 600}
                  height={index === 0 ? 1200 : 800}
                  sizes={index === 0 ? "(min-width: 900px) 34vw, 60vw" : "(min-width: 900px) 20vw, 36vw"}
                  loading="eager"
                />
                <span className="hero-label"><strong>{item.name}</strong>{formatRs(item.pricePkr)}</span>
              </Link>
            ))}
          </div>
        ) : null}
      </section>
      <div className="ajrak-band" aria-hidden="true" />

      <section id="pieces" className="wrap home-row" aria-labelledby="pieces-heading">
        <div className="row-head">
          <h2 id="pieces-heading">{shown.length ? `${shown.length} piece${shown.length === 1 ? "" : "s"}` : "Coming soon"}</h2>
          <Link href="/shop">Shop everything</Link>
        </div>
        {shown.length ? (
          <div className="card-grid">
            {shown.map((item, index) => (
              <ProductCard key={item.id} product={toStoreProduct(item)} colorways={colorwaysOf(items, item)} eager={index < 4} />
            ))}
          </div>
        ) : (
          <p className="muted-text">The pieces for this collection are on their way. Please check back soon.</p>
        )}
      </section>

      {whatsappNumber ? (
        <section className="wrap collection-help">
          <h2>Questions about this collection?</h2>
          <p>Ask us about sizes, fabric or delivery on WhatsApp.</p>
          <a className="button ghost" href={`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(question)}`} target="_blank" rel="noreferrer">
            <MessageCircle size={18} aria-hidden="true" /> Ask on WhatsApp
          </a>
        </section>
      ) : null}
    </main>
  );
}
