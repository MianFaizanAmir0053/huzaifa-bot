"use client";

import { useEffect } from "react";

// When even the frame of the page fails. It stands alone: no styles, fonts or shop data from elsewhere.
export default function GlobalError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100vh", display: "grid", alignContent: "center", gap: 18, padding: "8vw", boxSizing: "border-box", background: "#000", color: "#fff", font: "18px/1.5 system-ui, sans-serif" }}>
        <title>The shop didn&apos;t load</title>
        <h1 style={{ margin: 0, fontSize: 44, lineHeight: 1.1, fontWeight: 600 }}>The shop didn&apos;t load</h1>
        <p style={{ margin: 0 }}>This is on our side. Please try again in a moment.</p>
        <button type="button" onClick={() => retry()} style={{ justifySelf: "start", minHeight: 52, padding: "0 26px", border: 0, background: "#ffd400", color: "#000", font: "inherit", fontWeight: 700, cursor: "pointer" }}>Try again</button>
      </body>
    </html>
  );
}
