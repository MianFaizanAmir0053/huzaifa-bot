"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

// Copies a link and says so for two seconds. When the browser blocks the clipboard it says that instead, so the
// owner copies the link by hand from the field next to it.
export function CopyButton({ text, label = "Copy", variant = "outline", size = "sm", iconOnly = false }: { text: string; label?: string; variant?: "outline" | "ghost" | "default"; size?: "sm" | "icon-sm"; iconOnly?: boolean }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    if (state === "idle") return;
    const timer = setTimeout(() => setState("idle"), 2_000);
    return () => clearTimeout(timer);
  }, [state]);

  const shown = state === "copied" ? "Copied" : state === "failed" ? "Couldn't copy" : label;
  const Icon = state === "copied" ? Check : Copy;
  return (
    <>
      <Button
        type="button"
        variant={variant}
        size={size}
        aria-label={iconOnly ? label : undefined}
        title={iconOnly ? text : undefined}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setState("copied");
          } catch {
            setState("failed");
          }
        }}
      >
        <Icon data-icon={iconOnly ? undefined : "inline-start"} aria-hidden="true" />
        {iconOnly ? null : shown}
      </Button>
      <span role="status" className="sr-only">
        {state === "idle" ? "" : shown}
      </span>
    </>
  );
}
