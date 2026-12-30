"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

// Copies a text of several lines. Browsers allow that only on https and localhost.
export function CopyButton({ label, text }: { label: string; text: string }) {
  const [state, setState] = useState<"copied" | "failed" | null>(null);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button
        type="button"
        variant="secondary"
        onClick={() => void (navigator.clipboard?.writeText(text) ?? Promise.reject()).then(() => setState("copied"), () => setState("failed"))}
      >
        {state === "copied" ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />} {label}
      </Button>
      <span role="status" className="text-sm text-muted-foreground">{state === "copied" ? "Copied" : state === "failed" ? "Your browser doesn't allow it here" : ""}</span>
    </div>
  );
}
