"use client";

import { useRef, useState } from "react";
import { fitsText, productChatHref, productOrderHref, type OrderSize } from "@/storefront/chat";
import type { SizeChoice, SizePicker } from "@/storefront/sizes";
import { WhatsAppIcon } from "../../_components/whatsapp-icon";
import { UNSURE, useSizeChoice } from "./size-choice";

type Props = {
  whatsappNumber: string;
  origin: string;
  product: { name: string; color: string | null; sku: string; href: string; pricePkr: number };
  inStock: boolean;
  // Null for a piece that comes in one size only.
  picker: SizePicker | null;
  hasGuide: boolean;
};

const TITLES = { letter: "Pick your size", waist: "Pick your waist size", age: "Pick the child's age" } as const;

function openGuide() {
  const guide = document.getElementById("size-guide");
  if (guide instanceof HTMLDetailsElement) guide.open = true;
}

// "5-6 years": the number large, the word under it.
const AGE = /^(\S+)\s+(years?)$/;

function noteFor(choice: SizeChoice, measure: SizePicker["measure"]): string {
  if (choice.state === "gone") return `${choice.label} is sold out right now. Please pick another size.`;
  const fits = choice.inches && measure ? `${choice.label} fits a ${choice.inches} inch ${measure}. ` : "";
  return `${fits}${choice.state === "check" ? "We check it's in stock and confirm on WhatsApp." : choice.state === "low" ? "Only a few left." : "In stock."}`;
}

// Pick a size, then one tap opens WhatsApp with the order written out (storefront/chat.ts). The bot reads it there.
export function OrderBox({ whatsappNumber, origin, product, inStock, picker, hasGuide }: Props) {
  const [picked, setPicked] = useSizeChoice();
  const [reminded, setReminded] = useState(false);
  const sizes = useRef<HTMLDivElement>(null);

  const choice = picker?.choices.find((entry) => entry.value === picked);
  const ready = !picker || picked === UNSURE || (choice !== undefined && choice.state !== "gone");
  const size: OrderSize = picked === UNSURE ? "unsure" : choice ? { ...choice, fits: fitsText(picker?.measure ?? null, choice.inches) } : null;
  const askHref = productChatHref(whatsappNumber, product, origin) ?? undefined;

  const pick = (value: string) => {
    setPicked(value);
    setReminded(false);
    // In the address too: phones often reload the page on the way back from WhatsApp.
    window.history.replaceState(null, "", value === UNSURE ? product.href : `${product.href}?size=${encodeURIComponent(value)}`);
  };
  const showSizes = () => {
    setReminded(true);
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    sizes.current?.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" });
    sizes.current?.querySelector<HTMLInputElement>("input:enabled")?.focus({ preventScroll: true });
  };

  const note = choice
    ? noteFor(choice, picker?.measure ?? null)
    : picked === UNSURE
      ? "No problem. Send the order and we'll help you choose in the chat."
      : reminded
        ? "Tap your size first, then order."
        : picker?.choices.every((entry) => entry.state === "check")
          ? "Pick what you usually wear. We check it's in stock and confirm on WhatsApp."
          : "";

  return (
    <>
      {picker ? (
        <div ref={sizes} id="sizes" className="size-picker" role="radiogroup" aria-labelledby="size-title" aria-describedby="size-note">
          <div className="size-head">
            <h2 id="size-title">{inStock ? TITLES[picker.kind] : "Sizes"}</h2>
            {hasGuide ? <a href="#size-guide" className="size-guide-link" onClick={openGuide}>Size guide</a> : null}
          </div>
          {picker.measure ? <p className="size-measure">Under each size: your {picker.measure} in inches.</p> : null}
          <div className="size-tiles" data-count={picker.choices.length}>
            {picker.choices.map((entry) => {
              const age = entry.label.match(AGE);
              return (
                <label key={entry.value} className={`size-tile${entry.state === "gone" ? " gone" : ""}`}>
                  <input type="radio" name="size" value={entry.value} checked={picked === entry.value && entry.state !== "gone"} disabled={entry.state === "gone"} onChange={() => pick(entry.value)} />
                  <span className="size-label">{age ? age[1] : entry.label}</span>
                  {age ? <span className="size-under">{age[2]}</span> : null}
                  {entry.inches ? <span className="size-under">{entry.inches}<span className="sr-only"> inch {picker.measure}</span></span> : null}
                  {entry.state === "gone" ? <span className="sr-only">sold out</span> : entry.state === "low" ? <span className="sr-only">only a few left</span> : null}
                </label>
              );
            })}
            {inStock ? (
              <label className="size-tile unsure">
                <input type="radio" name="size" value={UNSURE} checked={picked === UNSURE} onChange={() => pick(UNSURE)} />
                <span>Not sure of the size? We&apos;ll help</span>
              </label>
            ) : null}
          </div>
          <p id="size-note" className={`size-note${(reminded && !ready) || choice?.state === "gone" ? " alert" : ""}`} aria-live="polite">{note}</p>
        </div>
      ) : null}

      <div className="product-actions">
        <div className="order-bar">
          {!inStock ? (
            <a className="button pick wide" href={askHref} target="_blank" rel="noreferrer">
              <WhatsAppIcon /> Ask when it&apos;s back
            </a>
          ) : ready ? (
            <a className="button go wide" href={productOrderHref(whatsappNumber, product, size, origin) ?? undefined} target="_blank" rel="noreferrer">
              <WhatsAppIcon /> {choice ? `Order size ${choice.label} on WhatsApp` : "Order on WhatsApp"}
            </a>
          ) : (
            // Another colour may not have the size they had picked.
            <button type="button" className="button pick wide" onClick={showSizes}>{choice ? `${choice.label} is sold out, pick another` : `${TITLES[picker?.kind ?? "letter"]} to order`}</button>
          )}
        </div>
        {inStock ? (
          <p className="chat-note">
            WhatsApp opens with your order already written. Just press send and we confirm it there. <a href={askHref} target="_blank" rel="noreferrer">Ask a question first</a>
          </p>
        ) : (
          <p className="chat-note">Sold out for now.</p>
        )}
      </div>
    </>
  );
}
