import type { Metadata } from "next";
import { SavedList } from "./saved-list";

export const metadata: Metadata = { title: "Saved items", robots: { index: false } };

export default function SavedPage() {
  return (
    <main className="wrap shop">
      <div className="shop-head"><h1>Saved items</h1></div>
      <SavedList />
    </main>
  );
}
