"use client";

import { Heart } from "lucide-react";
import { toggleSaved, useSaved } from "./shopper";

export function SaveButton({ sku, name, labelled = false }: { sku: string; name: string; labelled?: boolean }) {
  const saved = useSaved().includes(sku);
  return (
    <button type="button" className={labelled ? "button ghost" : "save-button"} aria-pressed={saved} aria-label={labelled ? undefined : `Save ${name}`} onClick={() => toggleSaved(sku)}>
      <Heart size={18} fill={saved ? "currentColor" : "none"} aria-hidden="true" />
      {labelled ? (saved ? "Saved" : "Save") : null}
    </button>
  );
}
