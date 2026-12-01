"use client";

import { useEffect, useState } from "react";
import type { CartLine, CartQuote } from "@/storefront/types";

export type QuoteState = { quote: CartQuote | null; failed: boolean; loading: boolean };

// The bag priced by the server. While a change is on its way the last known prices stay on screen.
export function useQuote(lines: readonly CartLine[], active: boolean, refresh = 0): QuoteState {
  const key = JSON.stringify(lines);
  const [state, setState] = useState<{ key: string; refresh: number; quote: CartQuote | null; failed: boolean }>({ key: "", refresh: -1, quote: null, failed: false });

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    fetch("/api/store/quote", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lines: JSON.parse(key) as CartLine[] }), signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(String(response.status));
        const quote = (await response.json()) as CartQuote;
        setState({ key, refresh, quote, failed: false });
      })
      .catch(() => {
        if (!controller.signal.aborted) setState((current) => ({ ...current, key, refresh, failed: true }));
      });
    return () => controller.abort();
  }, [key, active, refresh]);

  return { quote: state.quote, failed: state.failed, loading: active && (state.key !== key || state.refresh !== refresh) };
}
