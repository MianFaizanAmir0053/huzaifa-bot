"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function CopyField({ label, value }: { label: string; value: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);

  async function copy() {
    ref.current?.select();
    // Browsers only allow the clipboard on https and localhost. Elsewhere the link stays selected, ready to copy.
    const ok = await navigator.clipboard?.writeText(value).then(() => true, () => false);
    setCopied(ok ?? false);
  }

  return (
    <div className="flex w-full max-w-2xl gap-2">
      <Input ref={ref} readOnly value={value} aria-label={label} onFocus={(event) => event.target.select()} />
      <Button type="button" variant="secondary" onClick={() => void copy()}>{copied ? "Copied" : "Copy"}</Button>
    </div>
  );
}
