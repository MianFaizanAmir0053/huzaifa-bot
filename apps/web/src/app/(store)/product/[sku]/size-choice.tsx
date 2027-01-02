"use client";

import { createContext, useContext, useState, type ComponentProps } from "react";
import type { SizeChoice } from "@/storefront/sizes";
import { StoreLink } from "../../_components/store-link";

// In place of a size: the customer wants help with it.
export const UNSURE = "unsure";

type Picked = readonly [string | null, (value: string | null) => void];
const Choice = createContext<Picked>([null, () => {}]);

// The photo beside the order box: the size picked in one shows on the other.
export function ProductLayout({ initial, children }: { initial: string | null; children: React.ReactNode }) {
  return (
    <Choice value={useState(initial)}>
      <div className="product-layout">{children}</div>
    </Choice>
  );
}

export const useSizeChoice = () => useContext(Choice);

// Another colour of the same design, opened with the size that's picked here. The page stays as it is around it.
const COLOUR = ["colour"];
export function ColourLink({ href, ...props }: ComponentProps<typeof StoreLink>) {
  const [picked] = useSizeChoice();
  return <StoreLink href={picked && picked !== UNSURE ? `${href}?size=${encodeURIComponent(picked)}` : href} transitionTypes={COLOUR} {...props} />;
}

// The picked size on the photo, like the sticker on new clothes.
export function SizeTag({ choices }: { choices: SizeChoice[] }) {
  const [picked] = useSizeChoice();
  const choice = choices.find((entry) => entry.value === picked && entry.state !== "gone");
  if (!choice) return null;
  return <span key={choice.value} className="size-tag" aria-hidden="true">{choice.label.replace(/\s*(?:years?|yrs?)$/i, "Y")}</span>;
}
