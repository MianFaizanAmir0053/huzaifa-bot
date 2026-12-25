import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Page not found" };

// Addresses that match nothing at all. Missing products have their own page inside the store.
export default function NotFound() {
  return (
    <main className="flex min-h-svh flex-col items-start justify-center gap-4 p-6 sm:p-12">
      <h1 className="text-4xl sm:text-6xl">Page not found</h1>
      <p className="text-muted-foreground">The address may have a typo, or the page has moved.</p>
      <Button nativeButton={false} render={<Link href="/" />} className="mt-2 h-12 bg-foreground px-6 text-base text-background hover:bg-foreground/85">Go to the catalog</Button>
    </main>
  );
}
