import { MessageCircle } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { getAppBaseUrl } from "@/config/env";
import { KARACHI_LAUNCH, landingHref, paragraphs, type LandingPage } from "@/landing/pages";
import { productImagePublicUrl } from "@/lib/supabase/service";
import { joinDropList } from "./actions";
import { Countdown } from "./countdown";
import { NotifyForm } from "./notify-form";

// What a drop's link shows until it opens: the cover, the story, a countdown and the WhatsApp sign-up. None of its
// products: they stay a surprise. `adminView` is the owner looking at it the way customers will.
export function DropTeaser({ page, pieces, now, whatsappNumber, adminView }: { page: LandingPage; pieces: number; now: number; whatsappNumber: string | null; adminView: boolean }) {
  const opensAt = new Date(page.publishedAt!);
  const launch = KARACHI_LAUNCH.format(opensAt);
  const cover = page.heroImagePath ? productImagePublicUrl(page.heroImagePath) : null;
  const text = paragraphs(page.intro);
  const base = getAppBaseUrl();
  const url = base ? `${base}${landingHref(page.slug)}` : null;
  const question = `Assalam o Alaikum, I have a question about ${page.title}.${url ? ` ${url}` : ""}`;

  return (
    <main className="collection-page drop-page">
      {adminView ? (
        <p className="preview-bar" role="status">
          This is what customers see until it opens.
          <Link href={landingHref(page.slug)}>See it with the products</Link>
          <Link href={`/admin/landing-pages/${page.id}`}>Edit in admin</Link>
        </p>
      ) : null}

      <section className={`collection-hero drop-hero${cover ? " with-cover" : ""}`}>
        <div className="collection-hero-text">
          <p className="eyebrow">{page.eyebrow || "Coming soon"}</p>
          <h1>{page.title}</h1>
          <p className="drop-opens">
            Opens {launch} <span>(Pakistan time)</span>
          </p>
          <Countdown opensAt={opensAt.getTime()} serverNow={now} />
          {text.map((paragraph, index) => (
            <p key={index} className="pre">{paragraph}</p>
          ))}
          <div className="hero-actions">
            <a href="#notify" className="button light">Tell me when it opens</a>
            {url ? (
              <a className="text-link light" href={`https://wa.me/?text=${encodeURIComponent(`${page.title}: opens ${launch} (Pakistan time) ${url}`)}`} target="_blank" rel="noreferrer">
                Share on WhatsApp
              </a>
            ) : null}
          </div>
        </div>
        {cover ? (
          <div className="collection-hero-media">
            <Image src={cover} alt="" width={1200} height={1500} sizes="(min-width: 900px) 48vw, 100vw" loading="eager" fetchPriority="high" />
          </div>
        ) : null}
      </section>
      <div className="ajrak-band" aria-hidden="true" />

      <section id="notify" className="wrap drop-notify" aria-labelledby="notify-heading">
        <div className="drop-notify-text">
          <h2 id="notify-heading">Be the first to know</h2>
          <p>
            {pieces > 1 ? `${pieces} new pieces arrive` : "It opens"} {launch}. Leave your WhatsApp number and we&apos;ll message you as soon as it&apos;s live.
          </p>
        </div>
        <NotifyForm action={joinDropList.bind(null, page.id)} />
      </section>

      {whatsappNumber ? (
        <section className="wrap collection-help">
          <h2>Questions about this drop?</h2>
          <p>Ask us about sizes, fabric or delivery on WhatsApp.</p>
          <a className="button ghost" href={`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(question)}`} target="_blank" rel="noreferrer">
            <MessageCircle size={18} aria-hidden="true" /> Ask on WhatsApp
          </a>
        </section>
      ) : null}
    </main>
  );
}
