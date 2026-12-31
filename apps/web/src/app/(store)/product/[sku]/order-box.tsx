"use client";

import { useRef, useState, type CSSProperties } from "react";
import { fitsText, productChatHref, productOrderHref, type OrderSize } from "@/storefront/chat";
import type { ChestSize, SizeChoice, SizePicker } from "@/storefront/sizes";
import { WhatsAppIcon } from "../../_components/whatsapp-icon";
import { ChestBox, useChest } from "./chest-box";
import { UNSURE, useSizeChoice } from "./size-choice";

type Props = {
  whatsappNumber: string;
  origin: string;
  product: { name: string; color: string | null; sku: string; href: string; pricePkr: number };
  inStock: boolean;
  // Null for a piece that comes in one size only.
  picker: SizePicker | null;
  // The size chart by the chest, for a piece that goes by it.
  chests: ChestSize[];
  hasGuide: boolean;
};

const TITLES = { letter: "Pick your size", waist: "Pick your waist size", age: "Pick the child's age" } as const;

function openGuide() {
  const guide = document.getElementById("size-guide");
  if (guide instanceof HTMLDetailsElement) guide.open = true;
}

// "5-6 years": the number large, the word under it.
const AGE = /^(\S+)\s+(years?)$/;

function noteFor(choice: SizeChoice): string {
  if (choice.state === "gone") return `${choice.label} is sold out right now. Please pick another size.`;
  return choice.state === "check" ? "We check it's in stock and confirm on WhatsApp." : choice.state === "low" ? "Only a few left." : "In stock.";
}

// How to read the sizes.
function howToRead({ measure, columns }: SizePicker): string | null {
  if (!measure) return null;
  if (columns.length > 1) return `Find your ${measure} in inches, then tap that row.`;
  return columns.length ? `The small numbers are your ${measure} in inches.` : "The number is the waist in inches.";
}

// Pick a size, then one tap opens WhatsApp with the order written out (storefront/chat.ts). The bot reads it there.
export function OrderBox({ whatsappNumber, origin, product, inStock, picker, chests, hasGuide }: Props) {
  const [picked, setPicked] = useSizeChoice();
  const [reminded, setReminded] = useState(false);
  const sizes = useRef<HTMLDivElement>(null);

  const choice = picker?.choices.find((entry) => entry.value === picked);
  const ready = !picker || picked === UNSURE || (choice !== undefined && choice.state !== "gone");
  // One measurement stands under its size; more of them need a table.
  const chart = picker && picker.columns.length > 1 ? picker.columns : null;
  const under = picker?.columns.length === 1 ? picker.columns[0]! : null;
  const reading = picker && howToRead(picker);
  const size: OrderSize = picked === UNSURE ? "unsure" : choice ? { ...choice, fits: fitsText(choice.measures) } : null;
  const asksChest = inStock && chests.length > 0;
  const chest = useChest().chest?.inches;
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

  const radio = (entry: SizeChoice) => (
    <input type="radio" name="size" value={entry.value} checked={picked === entry.value && entry.state !== "gone"} disabled={entry.state === "gone"} onChange={() => pick(entry.value)} />
  );

  const note = choice
    ? noteFor(choice)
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
            {hasGuide ? <a href="#size-guide" className="size-guide-link" onClick={openGuide}>Size chart</a> : null}
          </div>
          {reading ? <p className="size-measure">{reading}</p> : null}
          <div className={chart ? "size-chart" : "size-tiles"} data-count={picker.choices.length} style={chart ? ({ "--columns": chart.length } as CSSProperties) : undefined}>
            {chart ? (
              // Each row says its measurements by name to a screen reader.
              <div className="size-columns" aria-hidden="true"><span>Size</span>{chart.map((column) => <span key={column}>{column}</span>)}</div>
            ) : null}
            {picker.choices.map((entry) => {
              const age = entry.label.match(AGE);
              const inches = under && entry.state !== "gone" ? entry.measures.find(({ name }) => name === under)?.inches : undefined;
              return (
                <label key={entry.value} className={`${chart ? "size-row" : "size-tile"}${entry.state === "gone" ? " gone" : ""}`}>
                  {radio(entry)}
                  <span className="size-label">{age ? age[1] : entry.label}</span>
                  {chart
                    ? entry.state !== "gone" && chart.map((column) => {
                        const inches = entry.measures.find(({ name }) => name === column)?.inches;
                        return <span key={column}>{inches ? <><span className="sr-only">{column} </span>{inches}<span className="sr-only"> inches</span></> : <span aria-hidden="true">–</span>}</span>;
                      })
                    : inches ? <span className="size-under"><span className="sr-only">{under} </span>{inches}<span className="sr-only"> inches</span></span>
                    : age ? <span className="size-under">{age[2]}</span> : null}
                  {entry.state === "gone" ? <span className={chart ? "size-sold-out" : "sr-only"}>{chart ? "Sold out" : "sold out"}</span> : entry.state === "low" ? <span className="sr-only">only a few left</span> : null}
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
      {asksChest ? <ChestBox sizes={chests} choices={picker?.choices ?? []} picked={choice?.value} onPick={pick} /> : null}

      <div className="product-actions">
        <div className="order-bar">
          {!inStock ? (
            <a className="button pick wide" href={askHref} target="_blank" rel="noreferrer">
              <WhatsAppIcon /> Ask when it&apos;s back
            </a>
          ) : ready ? (
            <a className="button go wide" href={productOrderHref(whatsappNumber, product, size, origin, asksChest ? chest : undefined) ?? undefined} target="_blank" rel="noreferrer">
              <WhatsAppIcon /> {choice ? `Order size ${choice.label} on WhatsApp` : "Order on WhatsApp"}
            </a>
          ) : (
            // Another colour may not have the size they had picked.
            <button type="button" className="button pick wide" onClick={showSizes}>{choice ? `${choice.label} is sold out, pick another` : `${TITLES[picker?.kind ?? "letter"]} to order`}</button>
          )}
        </div>
        {inStock ? (
          <>
            <a className="button quiet wide" href={askHref} target="_blank" rel="noreferrer">Ask a question first</a>
            <p className="chat-note">WhatsApp opens with your order already written. Just press send and we confirm it there.</p>
          </>
        ) : (
          <p className="chat-note">Sold out for now.</p>
        )}
      </div>
    </>
  );
}
