import Link from "next/link";

// Addresses that match nothing at all. Missing products and orders have their own page inside the store.
export default function NotFound() {
  return (
    <main className="login-shell">
      <div className="login-card">
        <h1>Page not found</h1>
        <p className="login-hint">The address may have a typo, or the page has moved.</p>
        <p><Link href="/shop">Go to the shop</Link></p>
      </div>
    </main>
  );
}
