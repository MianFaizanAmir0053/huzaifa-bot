import { formatPhone } from "@/lib/phone";
import { offersCash } from "@/shop/settings";
import { getShop } from "@/storefront/catalog";
import { pageMeta } from "@/storefront/page-meta";
import { deliveryFee, orderSteps } from "@/storefront/pages";
import { formatRs } from "@/storefront/types";
import { AskUs, InfoPage, InfoPart } from "../_components/info-page";

export const generateMetadata = () => pageMeta("Delivery and payment", "What delivery costs, how you can pay and how an order goes.", "/delivery");

export default async function DeliveryPage() {
  const shop = await getShop();
  const number = shop.storefront.whatsappNumber;
  const delivery = [shop.delivery, deliveryFee(shop)].filter(Boolean).join("\n\n");
  return (
    <InfoPage href="/delivery" title={<>Delivery <em>and payment</em></>}>
      <InfoPart id="delivery" title="Delivery">{delivery ? <p className="pre">{delivery}</p> : <AskUs about="what delivery to your city costs" />}</InfoPart>
      <InfoPart id="payment" title="Payment">
        {shop.payment ? <p className="pre">{shop.payment}</p> : <AskUs about="how you can pay" />}
        {offersCash(shop) && shop.codUpToPkr !== null ? <p>Cash on delivery is for orders up to {formatRs(shop.codUpToPkr)}, delivery included.</p> : null}
        {number ? <p className="info-note">We send our account details only in our own WhatsApp chat, {formatPhone(number)}. Don&apos;t pay to an account that reaches you any other way.</p> : null}
      </InfoPart>
      <InfoPart id="order" title="How an order goes">
        <ol className="info-steps">{orderSteps(shop).map((step) => <li key={step}>{step}</li>)}</ol>
      </InfoPart>
    </InfoPage>
  );
}
