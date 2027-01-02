import { notFound } from "next/navigation";
import { getShop } from "@/storefront/catalog";
import { pageMeta } from "@/storefront/page-meta";
import { guideBlocks } from "@/storefront/sizes";
import { InfoPage, InfoPart } from "../_components/info-page";
import { SizeGuide } from "../_components/size-guide";

export const generateMetadata = () => pageMeta("Size guide", "Body measurements for every size, in inches and centimetres.", "/size-guide");

export default async function SizeGuidePage() {
  const { storefront } = await getShop();
  if (!storefront.sizeGuide) notFound();
  return (
    <InfoPage href="/size-guide" title={<>Size <em>guide</em></>} lead="These are measurements of your body, not of the piece.">
      <InfoPart title="How to measure">
        <ul className="info-list">
          <li>Chest: around the widest part, under your arms, with the tape level.</li>
          <li>Waist: where you wear your trousers. The tape sits close, not tight.</li>
          <li>Between two sizes? Tell us in the chat how you like it to sit, and we help you choose.</li>
        </ul>
      </InfoPart>
      <section data-rise=""><h2>The chart</h2><SizeGuide blocks={guideBlocks(storefront.sizeGuide)} /></section>
    </InfoPage>
  );
}
