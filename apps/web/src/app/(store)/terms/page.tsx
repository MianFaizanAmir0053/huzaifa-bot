import { formatPhone } from "@/lib/phone";
import { getShop } from "@/storefront/catalog";
import { pageMeta } from "@/storefront/page-meta";
import { LEGAL_DATE } from "@/storefront/pages";
import { InfoPage, InfoPart } from "../_components/info-page";
import { StoreLink } from "../_components/store-link";

export const generateMetadata = () => pageMeta("Terms", "What applies when you order from us.", "/terms");

// Only what follows from how ordering works here. Returns and delivery are the owner's to write (Admin, Shop info).
export default async function TermsPage() {
  const shop = await getShop();
  const name = shop.shopName || "the shop";
  const number = shop.storefront.whatsappNumber;
  return (
    <InfoPage href="/terms" title={<>Terms <em>of sale</em></>} lead={`What applies when you order from ${name}. Last changed on ${LEGAL_DATE}.`}>
      <InfoPart title="Ordering">
        <p>This website is our catalog. You order on WhatsApp: you tell us the piece and the size, and we answer with the total. Your order stands once our team has confirmed it in the chat.</p>
      </InfoPart>
      <InfoPart title="Prices">
        <p>All prices are in Pakistani rupees. Prices can change. The one that counts for your order is the one in the total we send you. Delivery is listed there separately.</p>
      </InfoPart>
      <InfoPart title="Payment">
        <p>How you can pay is on the page <StoreLink href="/delivery#payment">Delivery and payment</StoreLink>.{number ? ` Pay only to the accounts we send you in our own WhatsApp chat, ${formatPhone(number)}.` : ""}</p>
      </InfoPart>
      <InfoPart title="Stock">
        <p>The website follows the till in our shop. A piece can still be sold in the shop while you are ordering it. If that happens, we tell you in the chat.</p>
      </InfoPart>
      <InfoPart title="Photos and sizes">
        <p>Colours can look a little different on a screen. Where there is no photo yet, a line drawing shows the kind of piece, not exactly how it looks. The size guide gives body measurements; brands cut their sizes differently, so ask us when you are between two.</p>
      </InfoPart>
      <InfoPart title="Delivery, returns and exchange">
        <p>See <StoreLink href="/delivery">Delivery and payment</StoreLink> and <StoreLink href="/returns">Returns and exchange</StoreLink>. They are part of these terms.</p>
      </InfoPart>
      <InfoPart title="Brand names">
        <p>Brand names belong to their owners. We use them to say what a piece is. {name} is a shop of its own and isn&apos;t run by any of these brands.</p>
      </InfoPart>
      <InfoPart title="Your details"><p>What we keep and why is on the page <StoreLink href="/privacy">Privacy</StoreLink>.</p></InfoPart>
    </InfoPage>
  );
}
