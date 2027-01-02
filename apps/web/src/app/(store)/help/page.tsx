import { getShop } from "@/storefront/catalog";
import { pageMeta } from "@/storefront/page-meta";
import { pagesOf, questionsOf, safeJson } from "@/storefront/pages";
import { InfoPage } from "../_components/info-page";
import { StoreLink } from "../_components/store-link";

export const generateMetadata = () => pageMeta("Help", "How to order, pay, pick a size and follow your parcel.", "/help");

const DOORS: Record<string, string> = {
  "/delivery": "Charges, how to pay, how an order goes",
  "/returns": "If something isn't right",
  "/size-guide": "Measure once, pick right",
  "/track": "Where your parcel is",
};

export default async function HelpPage() {
  const shop = await getShop();
  const questions = questionsOf(shop);
  return (
    <InfoPage href="/help" title={<>How can we <em>help?</em></>}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJson({ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: questions.map(({ ask, answer }) => ({ "@type": "Question", name: ask, acceptedAnswer: { "@type": "Answer", text: answer } })) }) }}
      />
      <ul className="info-doors" data-rise="">
        {pagesOf(shop).filter(({ href }) => DOORS[href]).map(({ href, label }) => (
          <li key={href}><StoreLink href={href}><span className="info-door">{label}</span><span>{DOORS[href]}</span></StoreLink></li>
        ))}
      </ul>
      <section data-rise="">
        <h2>Questions people ask</h2>
        <div className="folds">
          {questions.map(({ ask, answer, link }) => (
            <details key={ask}><summary>{ask}</summary><p className="pre">{answer}{link ? <> <StoreLink href={link.href}>{link.label}</StoreLink></> : null}</p></details>
          ))}
          {shop.otherFaq ? <details><summary>Anything else</summary><p className="pre">{shop.otherFaq}</p></details> : null}
        </div>
      </section>
    </InfoPage>
  );
}
