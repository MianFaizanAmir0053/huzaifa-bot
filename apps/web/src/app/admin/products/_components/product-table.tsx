"use client";

import { ImageOff, Star } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { NavLink } from "../../_components/nav-link";
import type { AdminProductSummary } from "@/catalog/admin/product-list";
import { BulkBar } from "./bulk-bar";

const rs = (amount: number) => `Rs ${amount.toLocaleString("en-PK")}`;

// The products on this page, with checkboxes for changing many at once. The roles keep it a table for screen readers
// where CSS lays the rows out as cards on a phone.
export function ProductTable({ products }: { products: AdminProductSummary[] }) {
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const selected = products.filter((product) => chosen.has(product.id));
  const all = products.length > 0 && selected.length === products.length;
  const allBox = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (allBox.current) allBox.current.indeterminate = selected.length > 0 && !all;
  }, [selected.length, all]);

  const toggle = (id: string) =>
    setChosen((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <>
      {products.length ? (
        <label className="check select-all">
          <input ref={allBox} type="checkbox" checked={all} onChange={() => setChosen(all ? new Set() : new Set(products.map((product) => product.id)))} />
          Select all {products.length} on this page
        </label>
      ) : null}
      {/* The selection is kept after a price or status change, so several can be made in a row. */}
      <BulkBar selected={selected} onDone={(action) => (action === "delete" ? setChosen(new Set()) : undefined)} />
      {products.length ? (
        <div className="product-table" role="table" aria-label="Products">
          <div className="product-tr product-th" role="row">
            <span role="columnheader"><span className="sr-only">Select</span></span>
            <span role="columnheader"><span className="sr-only">Photo</span></span>
            <span role="columnheader">Product</span>
            <span role="columnheader">Price</span>
            <span role="columnheader">Stock</span>
            <span role="columnheader">Status</span>
          </div>
          {products.map((product) => (
            <div key={product.id} className={`product-tr${chosen.has(product.id) ? " selected" : ""}`} role="row">
              <span role="cell" className="cell-check">
                <input type="checkbox" checked={chosen.has(product.id)} onChange={() => toggle(product.id)} aria-label={`Select ${product.name} (${product.sku})`} />
              </span>
              <span role="cell" className="cell-photo">
                {product.thumbnailUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- public Supabase URL, no optimizer needed for thumbnails
                  <img src={product.thumbnailUrl} alt="" width={48} height={48} loading="lazy" />
                ) : (
                  <span className="cell-no-photo" aria-hidden="true"><ImageOff size={16} /></span>
                )}
              </span>
              <span role="cell" className="cell-name">
                <NavLink href={`/admin/products/${product.id}`} prefetch={false}>{product.name}</NavLink>
                <span className="muted small">
                  {product.sku} · {product.category}
                  {product.color ? ` · ${product.color}` : ""}
                  {product.featured ? <span className="featured-mark"><Star size={12} aria-hidden="true" /> Featured</span> : null}
                </span>
              </span>
              <span role="cell" className="cell-price">
                {rs(product.pricePkr)}
                {product.compareAtPricePkr ? <s className="muted small"><span className="sr-only">Was </span>{rs(product.compareAtPricePkr)}</s> : null}
              </span>
              <span role="cell" className={`cell-stock${product.totalStock === 0 ? " out" : product.lowStock ? " low" : ""}`}>
                {product.sizeCount === 0 ? "No sizes" : product.totalStock === 0 ? "Sold out" : `${product.totalStock.toLocaleString("en-PK")} in stock`}
                {product.sizeCount ? <span className="muted small">{product.sizesInStock}/{product.sizeCount} sizes{product.totalStock > 0 && product.lowStock ? ", some low" : ""}</span> : null}
              </span>
              <span role="cell" className="cell-status"><span className={`status-badge ${product.status}`}>{product.status}</span></span>
            </div>
          ))}
        </div>
      ) : null}
    </>
  );
}
