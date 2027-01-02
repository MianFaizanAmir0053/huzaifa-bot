"use client";

import { useState } from "react";
import { trackText } from "@/storefront/chat";
import { WhatsAppIcon } from "../_components/whatsapp-icon";

// Opens the chat with the question written. Orders are looked up there and not here: the chat shows whose order it is.
export function TrackForm({ whatsappNumber }: { whatsappNumber: string }) {
  const [number, setNumber] = useState("");
  return (
    <form className="track-form" action={`https://wa.me/${whatsappNumber}`} target="_blank" rel="noreferrer">
      <input type="hidden" name="text" value={trackText(number)} />
      <label htmlFor="order-number">Order number</label>
      <div>
        <input id="order-number" inputMode="numeric" autoComplete="off" maxLength={8} placeholder="1001" value={number} onChange={(event) => setNumber(event.target.value.replace(/\D/g, ""))} aria-describedby="order-number-help" />
        <button type="submit" className="button go"><WhatsAppIcon /> Ask where it is</button>
      </div>
      <p id="order-number-help">It&apos;s in the message with your total. Don&apos;t have it? Leave this empty.</p>
    </form>
  );
}
