import Link from "next/link";

export default function StoreNotFound() {
  return (
    <main className="wrap empty-shop">
      <h1>That isn&apos;t here any more</h1>
      <p>The item may have sold out for good, or the address has a typo.</p>
      <Link href="/shop" className="button">See what&apos;s in stock</Link>
    </main>
  );
}
