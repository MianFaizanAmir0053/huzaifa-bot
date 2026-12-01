"use client";

import { Minus, Plus } from "lucide-react";
import { useRef, useState } from "react";
import type { StoreSize } from "@/storefront/types";
import { addToBag, showBag, track } from "../../_components/shopper";

const MAX_QUANTITY = 10;

export function BuyBox({ productId, sizes, hasSizeGuide }: { productId: string; sizes: StoreSize[]; hasSizeGuide: boolean }) {
  const available = sizes.filter((size) => size.inStock);
  // A single size ("Free") is chosen for the customer.
  const [selected, setSelected] = useState<string | null>(sizes.length === 1 && available.length === 1 ? available[0]!.normalized : null);
  const [quantity, setQuantity] = useState(1);
  const [prompt, setPrompt] = useState(false);
  const group = useRef<HTMLFieldSetElement>(null);
  const chosen = sizes.find((size) => size.normalized === selected);

  if (!available.length) {
    return (
      <div className="buy-box">
        <p className="notice">Sold out in every size right now.</p>
      </div>
    );
  }

  function add() {
    if (!selected) {
      setPrompt(true);
      group.current?.querySelector<HTMLInputElement>("input:not(:disabled)")?.focus();
      return;
    }
    addToBag(productId, selected, quantity);
    track("add_to_cart", productId);
    setQuantity(1);
    showBag();
  }

  return (
    <div className="buy-box">
      <fieldset ref={group} className="option" aria-describedby={prompt ? "size-prompt" : undefined}>
        <legend className="option-label">
          Size {chosen ? <strong>{chosen.size}</strong> : null}
        </legend>
        {hasSizeGuide ? (
          <a
            href="#size-guide"
            className="text-link size-guide-link"
            onClick={() => {
              const guide = document.getElementById("size-guide");
              if (guide instanceof HTMLDetailsElement) guide.open = true;
            }}
          >
            Size guide
          </a>
        ) : null}
        <div className="size-options">
          {sizes.map((size) => (
            <label key={size.normalized} className={size.inStock ? undefined : "gone"}>
              <input
                type="radio"
                name="size"
                value={size.normalized}
                checked={selected === size.normalized}
                disabled={!size.inStock}
                onChange={() => {
                  setSelected(size.normalized);
                  setPrompt(false);
                }}
              />
              <span>
                {size.size}
                {size.inStock ? null : <span className="sr-only"> sold out</span>}
              </span>
            </label>
          ))}
        </div>
        <p id="size-prompt" className={prompt ? "field-error" : "stock-note"} aria-live="polite">
          {prompt ? "Choose a size first." : chosen?.low ? `Nearly gone in ${chosen.size}` : ""}
        </p>
      </fieldset>

      <div className="buy-row">
        <span className="stepper large" role="group" aria-label="Quantity">
          <button type="button" onClick={() => setQuantity((value) => Math.max(1, value - 1))} disabled={quantity <= 1} aria-label="One fewer"><Minus size={16} /></button>
          <output>{quantity}</output>
          <button type="button" onClick={() => setQuantity((value) => Math.min(MAX_QUANTITY, value + 1))} disabled={quantity >= MAX_QUANTITY} aria-label="One more"><Plus size={16} /></button>
        </span>
        <button type="button" className="button wide" onClick={add}>Add to bag</button>
      </div>
    </div>
  );
}
