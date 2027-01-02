import { getShop } from "@/storefront/catalog";
import { pageMeta } from "@/storefront/page-meta";
import { AskUs, InfoPage, InfoPart } from "../_components/info-page";

export const generateMetadata = () => pageMeta("Returns and exchange", "What to do when a piece doesn't fit or something isn't right.", "/returns");

export default async function ReturnsPage() {
  const shop = await getShop();
  return (
    <InfoPage href="/returns" title={<>Returns <em>and exchange</em></>}>
      <InfoPart title="Our terms">{shop.returns ? <p className="pre">{shop.returns}</p> : <AskUs about="before you order, and we'll tell you how returns and exchange work for your piece" />}</InfoPart>
      <InfoPart title="Something isn't right?">
        <p>Write in the same WhatsApp chat you ordered in. It goes fastest with:</p>
        <ul className="info-list">
          <li>your order number, which is in the message with your total</li>
          <li>a photo of the piece and its label</li>
          <li>what is wrong, or the size you need instead</li>
        </ul>
      </InfoPart>
    </InfoPage>
  );
}
