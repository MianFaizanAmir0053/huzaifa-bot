"use client";

import { useEffect } from "react";

export default function StoreError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <main className="wrap empty-shop">
      <h1>The shop didn&apos;t load</h1>
      <p>This is on our side. Your bag is safe on this device.</p>
      <button type="button" className="button" onClick={reset}>Try again</button>
    </main>
  );
}
