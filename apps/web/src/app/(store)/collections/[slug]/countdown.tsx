"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { countdownParts } from "@/landing/drops";

const UNITS = [
  ["days", "Days"],
  ["hours", "Hours"],
  ["minutes", "Minutes"],
  ["seconds", "Seconds"],
] as const;

const MAX_ASKS = 5;

// Counts down to `opensAt`, then asks the server for the page again, which by then is the open collection. The
// first render matches the server's; after that the phone's clock counts. If the server says "not yet" (that
// clock runs fast), the server's fresh time is used from then on.
export function Countdown({ opensAt, serverNow }: { opensAt: number; serverNow: number }) {
  const router = useRouter();
  const [left, setLeft] = useState(opensAt - serverNow);
  const [stuck, setStuck] = useState(false);
  const asked = useRef(0);

  useEffect(() => {
    const skew = asked.current ? serverNow - Date.now() : 0;
    let lastAsked = 0;
    const timer = window.setInterval(() => {
      const now = Date.now() + skew;
      const remaining = opensAt - now;
      setLeft(remaining);
      if (remaining > 0 || now - lastAsked < 4_000) return;
      if (asked.current >= MAX_ASKS) {
        setStuck(true);
        window.clearInterval(timer);
        return;
      }
      asked.current += 1;
      lastAsked = now;
      router.refresh();
    }, 1_000);
    return () => window.clearInterval(timer);
  }, [opensAt, serverNow, router]);

  if (left <= 0) {
    return (
      <p className="countdown-open" role="status">
        {stuck ? (
          <>
            It&apos;s opening now.{" "}
            <button type="button" className="text-link light" onClick={() => window.location.reload()}>
              Refresh the page
            </button>
          </>
        ) : (
          "Opening now…"
        )}
      </p>
    );
  }

  const parts = countdownParts(left);
  return (
    <div className="countdown" role="timer">
      {UNITS.map(([key, label]) => (
        <span key={key} className="countdown-unit">
          <span className="countdown-value">{String(parts[key]).padStart(2, "0")}</span>
          <span className="countdown-label">{label}</span>
        </span>
      ))}
    </div>
  );
}
