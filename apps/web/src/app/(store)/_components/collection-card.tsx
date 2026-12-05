import Image from "next/image";
import Link from "next/link";
import { landingHref, type LandingPage } from "@/landing/pages";

const GRID_SIZES = "(min-width: 1100px) 31vw, (min-width: 720px) 46vw, 92vw";

// `wide`: the only featured collection on the front page, shown as a banner. `opens`: a drop that's coming, with
// when it opens instead of its pieces (they're still a secret).
export function CollectionCard({ page, image, count, opens = null, eager = false, wide = false }: { page: LandingPage; image: string | null; count: number; opens?: string | null; eager?: boolean; wide?: boolean }) {
  return (
    <article className="collection-card">
      <Link href={landingHref(page.slug)}>
        <div className="collection-media">
          {image ? (
            <Image src={image} alt="" width={wide ? 1600 : 900} height={wide ? 1000 : 1125} sizes={wide ? "(min-width: 720px) 58vw, 92vw" : GRID_SIZES} loading={eager ? "eager" : "lazy"} />
          ) : (
            <span className="collection-blank" aria-hidden="true" />
          )}
        </div>
        <div className="collection-text">
          {page.eyebrow ? <p className="eyebrow">{page.eyebrow}</p> : null}
          <h3 className="collection-title">{page.title}</h3>
          <p className="collection-note">{opens ? `Opens ${opens}` : count ? `${count} piece${count === 1 ? "" : "s"}` : "Coming soon"}</p>
          <span className="collection-cta" aria-hidden="true">{opens ? "See what's coming" : "Shop the collection"}</span>
        </div>
      </Link>
    </article>
  );
}
