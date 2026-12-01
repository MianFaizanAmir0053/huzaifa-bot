"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { formatRs, type CartQuote } from "@/storefront/types";
import { BagLines } from "./bag-lines";
import { registerBagDrawer, useBag } from "./shopper";
import { useQuote } from "./use-quote";

export function bagMessage(quote: CartQuote): string {
  const items = quote.lines.filter((line) => line.problem !== "sold_out").map((line) => `- ${line.quantity} x ${line.name}${line.color ? ` (${line.color})` : ""}, size ${line.sizeLabel}, code ${line.sku}`);
  return ["Assalam o Alaikum, I'd like to order:", ...items].join("\n");
}

function FreeDelivery({ quote }: { quote: CartQuote }) {
  const from = quote.freeDeliveryFromPkr;
  if (from === null || from <= 0 || quote.itemsTotalPkr === 0) return null;
  const left = from - quote.itemsTotalPkr;
  return (
    <div className="free-delivery">
      <p>{left > 0 ? <>Add <strong>{formatRs(left)}</strong> more for free delivery</> : <strong>You get free delivery</strong>}</p>
      <span className="meter" aria-hidden="true"><span style={{ width: `${Math.min(100, (quote.itemsTotalPkr / from) * 100)}%` }} /></span>
    </div>
  );
}

export function BagDrawer({ checkoutEnabled, whatsappNumber }: { checkoutEnabled: boolean; whatsappNumber: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const lines = useBag();
  const { quote, failed, loading } = useQuote(lines, open && lines.length > 0);

  useEffect(
    () =>
      registerBagDrawer(() => {
        if (!dialog.current?.open) dialog.current?.showModal();
        setOpen(true);
      }),
    [],
  );
  useEffect(() => dialog.current?.close(), [pathname]);

  const empty = lines.length === 0;
  const sellable = quote?.lines.some((line) => line.problem !== "sold_out") ?? false;

  return (
    <dialog ref={dialog} className="side-sheet right" aria-label="Your bag" onClose={() => setOpen(false)} onClick={(event) => event.target === event.currentTarget && dialog.current?.close()}>
      <div className="sheet-body">
        <div className="sheet-head">
          <h2>Your bag</h2>
          <button type="button" className="icon-plain" onClick={() => dialog.current?.close()} aria-label="Close bag"><X size={22} /></button>
        </div>
        {empty ? (
          <div className="sheet-empty">
            <p>Your bag is empty.</p>
            <Link href="/shop" className="button" onClick={() => dialog.current?.close()}>Browse the shop</Link>
          </div>
        ) : quote ? (
          <>
            <FreeDelivery quote={quote} />
            <BagLines quote={quote} lines={lines} busy={loading} />
            <div className="sheet-foot" aria-live="polite">
              {failed ? <p className="notice error">We couldn&apos;t refresh your bag. Check your connection.</p> : null}
              <dl className="totals">
                <div><dt>Items</dt><dd>{formatRs(quote.itemsTotalPkr)}</dd></div>
                <div><dt>Delivery</dt><dd>{quote.deliveryFeePkr === null ? "Confirmed with your order" : quote.deliveryFeePkr === 0 ? "Free" : formatRs(quote.deliveryFeePkr)}</dd></div>
                <div className="grand"><dt>Total</dt><dd>{formatRs(quote.totalPkr)}</dd></div>
              </dl>
              {sellable && checkoutEnabled ? <Link href="/checkout" className="button wide">Checkout</Link> : null}
              {sellable && !checkoutEnabled && whatsappNumber ? (
                <a className="button wide" href={`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(bagMessage(quote))}`} target="_blank" rel="noreferrer">Order on WhatsApp</a>
              ) : null}
            </div>
          </>
        ) : (
          <p className="sheet-empty">{failed ? "We couldn't load your bag. Check your connection and open it again." : "Loading your bag…"}</p>
        )}
      </div>
    </dialog>
  );
}
