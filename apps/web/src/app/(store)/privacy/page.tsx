import { formatPhone } from "@/lib/phone";
import { getShop } from "@/storefront/catalog";
import { pageMeta } from "@/storefront/page-meta";
import { LEGAL_DATE } from "@/storefront/pages";
import { InfoPage, InfoPart } from "../_components/info-page";

export const generateMetadata = () => pageMeta("Privacy", "What we know about you, why, and who else sees it.", "/privacy");

// Keep this in step with the code: what the browser remembers (lib/theme.ts, chest-box.tsx), what the bot stores and which
// services read it.
export default async function PrivacyPage() {
  const shop = await getShop();
  const { whatsappNumber, email } = shop.storefront;
  const name = shop.shopName || "the shop";
  return (
    <InfoPage href="/privacy" title={<>Your <em>privacy</em></>} lead={`What ${name} knows about you, why, and who else sees it. Last changed on ${LEGAL_DATE}.`}>
      <InfoPart title="On this website">
        <p>You can look at everything without an account. We set no advertising or tracking cookies.</p>
        <p>Your own browser remembers two things, if you use them: whether you picked the light or the dark look, and the chest measurement you typed in. Your measurement reaches us only when you send it with an order.</p>
        <p>The company that hosts the website keeps technical records for a while, such as your IP address and the page you opened, to keep it running and safe.</p>
      </InfoPart>
      <InfoPart title="When you write to us on WhatsApp">
        <p>We keep your WhatsApp number and name, and what you send: messages, photos, voice notes and videos. For an order we also keep your name, delivery address and phone number, and your payment screenshot if you pay by transfer.</p>
        <p>We use this to answer you, to send your order, and to see what our customers buy.</p>
      </InfoPart>
      <InfoPart title="A computer assistant answers first">
        <p>Most messages are answered by an assistant that uses an AI service, Google Gemini. What you send in the chat is passed on to that service so that it can be understood, pictures and voice notes included. Our team reads along and can take over at any time.</p>
      </InfoPart>
      <InfoPart title="Who else sees it">
        <ul className="info-list">
          <li>The courier gets your name, address and phone number, to bring you the parcel.</li>
          <li>WhatsApp carries the messages, under its own privacy policy.</li>
          <li>The companies that run our website, our assistant and our database store the data for us: Vercel, Railway and Supabase.</li>
        </ul>
        <p>We don&apos;t sell your details.</p>
      </InfoPart>
      <InfoPart title="Your say">
        <p>Want to know what we have about you, or have it corrected or deleted? Write to us{whatsappNumber ? ` on WhatsApp, ${formatPhone(whatsappNumber)}` : ""}{email ? <>{whatsappNumber ? ", or" : ""} by e-mail to <a href={`mailto:${email}`}>{email}</a></> : null}. We may have to keep the record of an order that was paid.</p>
      </InfoPart>
    </InfoPage>
  );
}
