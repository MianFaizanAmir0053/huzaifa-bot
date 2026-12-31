import { StoreLink } from "./_components/store-link";

export default function StoreNotFound() {
  return (
    <main className="empty-shop wrap">
      <h1>That isn&apos;t here any more</h1>
      <p>The item may have sold out for good, or the address has a typo.</p>
      <StoreLink href="/?view=all" className="button pick">See the catalog</StoreLink>
    </main>
  );
}
