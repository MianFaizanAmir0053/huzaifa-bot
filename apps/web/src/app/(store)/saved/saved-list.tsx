"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { StoreProduct } from "@/storefront/types";
import { ProductCard } from "../_components/product-card";
import { useHydrated, useSaved } from "../_components/shopper";

export function SavedList() {
  const hydrated = useHydrated();
  const saved = useSaved();
  const [products, setProducts] = useState<StoreProduct[] | null>(null);
  const [failed, setFailed] = useState(false);
  const wanted = saved.join(",");

  useEffect(() => {
    if (!wanted) return;
    const controller = new AbortController();
    fetch(`/api/store/products?skus=${encodeURIComponent(wanted)}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(String(response.status));
        setProducts(((await response.json()) as { products: StoreProduct[] }).products);
        setFailed(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [wanted]);

  if (!hydrated) return <p className="checkout-wait">Loading…</p>;
  if (!saved.length) {
    return (
      <div className="empty-shop">
        <h2>Nothing saved yet</h2>
        <p>Tap the heart on anything you like and it waits for you here, on this device.</p>
        <Link href="/shop" className="button">Browse the shop</Link>
      </div>
    );
  }
  if (failed && !products) return <p className="notice error">We couldn&apos;t load your saved items. Check your connection and reload.</p>;
  if (!products) return <p className="checkout-wait">Loading…</p>;

  const shown = saved.map((sku) => products.find((product) => product.sku === sku)).filter((product) => product !== undefined);
  return shown.length ? (
    <div className="card-grid">{shown.map((product) => <ProductCard key={product.id} product={product} />)}</div>
  ) : (
    <div className="empty-shop">
      <h2>No longer sold</h2>
      <p>What you saved has left the shop.</p>
      <Link href="/shop" className="button">Browse the shop</Link>
    </div>
  );
}
