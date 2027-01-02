import { notFound } from "next/navigation";
import { getShop } from "@/storefront/catalog";
import { pageMeta } from "@/storefront/page-meta";
import { InfoPage, InfoPart } from "../_components/info-page";
import { TrackForm } from "./track-form";

export const generateMetadata = () => pageMeta("Track your order", "Ask where your parcel is, with your order number.", "/track");

export default async function TrackPage() {
  const { storefront } = await getShop();
  if (!storefront.whatsappNumber) notFound();
  return (
    <InfoPage href="/track" title={<>Where is <em>my order?</em></>} lead="You get the answer on WhatsApp, in the chat you ordered in.">
      <TrackForm whatsappNumber={storefront.whatsappNumber} />
      <InfoPart title="Good to know">
        <ul className="info-list">
          <li>Write from the same WhatsApp number you ordered with. We only talk about an order in its own chat.</li>
          <li>Once your parcel is with the courier, you get the tracking ID in that chat.</li>
        </ul>
      </InfoPart>
    </InfoPage>
  );
}
