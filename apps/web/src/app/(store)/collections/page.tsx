import type { Metadata } from "next";
import Link from "next/link";
import { KARACHI_LAUNCH_SHORT, pageItems } from "@/landing/pages";
import { loadStoreItems } from "@/storefront/catalog";
import { isInStock } from "@/storefront/filter";
import { landingImage, liveLandingPages, upcomingDrops } from "@/storefront/landing";
import { CollectionCard } from "../_components/collection-card";

export const metadata: Metadata = { title: "Collections", alternates: { canonical: "/collections" } };

export default async function CollectionsPage() {
  const [pages, drops, items] = await Promise.all([liveLandingPages(), upcomingDrops(), loadStoreItems().catch(() => [])]);

  return (
    <main className="wrap collections-index">
      <h1>Collections</h1>
      {drops.length ? (
        <section className="collections-coming" aria-labelledby="coming-heading">
          <h2 id="coming-heading">Coming soon</h2>
          <div className="collection-grid">
            {drops.map((page, index) => (
              <CollectionCard key={page.id} page={page} image={landingImage(page, items)} count={0} opens={KARACHI_LAUNCH_SHORT.format(new Date(page.publishedAt!))} eager={index < 3} />
            ))}
          </div>
        </section>
      ) : null}
      {pages.length ? (
        <section aria-labelledby={drops.length ? "open-heading" : undefined}>
          {drops.length ? <h2 id="open-heading">Shop now</h2> : null}
          <div className="collection-grid">
            {pages.map((page, index) => (
              <CollectionCard key={page.id} page={page} image={landingImage(page, items)} count={pageItems(page.productIds, items, isInStock).length} eager={!drops.length && index < 3} />
            ))}
          </div>
        </section>
      ) : drops.length ? null : (
        <div className="empty-shop">
          <h2>No collections right now</h2>
          <p>New ones are on their way. Everything in stock is in the shop.</p>
          <Link href="/shop" className="button">Shop everything</Link>
        </div>
      )}
    </main>
  );
}
