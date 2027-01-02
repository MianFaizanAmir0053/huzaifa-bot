"use client";

import { useEffect } from "react";

export default function StoreError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <main className="empty-shop wrap">
      <h1>The shop didn&apos;t load</h1>
      <p>This is on our side. Please try again in a moment.</p>
      <button type="button" className="button pick" onClick={() => retry()}>Try again</button>
    </main>
  );
}
