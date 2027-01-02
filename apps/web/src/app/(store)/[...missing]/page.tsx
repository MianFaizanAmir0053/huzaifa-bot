import type { Metadata } from "next";
import { notFound } from "next/navigation";

export const metadata: Metadata = { title: "Page not found", robots: { index: false } };

// An address that leads nowhere: the shop's own page for it, with the menu and the search.
export default function Missing(): never {
  notFound();
}
