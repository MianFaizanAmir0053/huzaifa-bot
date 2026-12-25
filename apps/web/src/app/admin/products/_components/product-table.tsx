"use client";

import Link from "next/link";
import { useState } from "react";
import { Garment } from "@/app/(store)/_components/garment";
import type { AdminProductSummary } from "@/catalog/admin/product-list";
import { ProductStatusBadge } from "@/components/admin/status-badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { drawingOf } from "@/storefront/garments";
import { formatRs, titleCase } from "@/storefront/types";
import { BulkBar } from "./bulk-bar";
import { LinkPending } from "./link-pending";

function Price({ product }: { product: AdminProductSummary }) {
  return (
    <>
      <span>{formatRs(product.pricePkr)}</span>
      {product.compareAtPricePkr ? (
        <s className="text-xs text-muted-foreground">
          <span className="sr-only">Was </span>
          {formatRs(product.compareAtPricePkr)}
        </s>
      ) : null}
    </>
  );
}

function Stock({ product }: { product: AdminProductSummary }) {
  return (
    <>
      <span className={cn(product.totalStock === 0 && "text-muted-foreground")}>
        {product.sizeCount === 0 ? "No sizes" : product.totalStock === 0 ? "Sold out" : `${product.totalStock.toLocaleString("en-PK")} in stock`}
      </span>
      {product.sizeCount ? (
        <span className="text-xs text-muted-foreground">
          {product.sizesInStock}/{product.sizeCount} sizes
          {product.totalStock > 0 && product.lowStock ? <span className="text-primary">, some low</span> : null}
        </span>
      ) : null}
    </>
  );
}

// The products on this page, with checkboxes for changing many at once. On a narrow screen price and stock move under
// the name.
export function ProductTable({ products }: { products: AdminProductSummary[] }) {
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const selected = products.filter((product) => chosen.has(product.id));
  const all = products.length > 0 && selected.length === products.length;

  const toggle = (id: string) =>
    setChosen((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {products.length ? (
        // contain-inline-size: a wide table scrolls inside its box instead of widening the page.
        <div className="contain-inline-size">
          <Table aria-label="Products">
            <TableHeader>
              <TableRow>
                <TableHead className="w-8">
                  <Checkbox
                    checked={all}
                    indeterminate={selected.length > 0 && !all}
                    onCheckedChange={() => setChosen(all ? new Set() : new Set(products.map((product) => product.id)))}
                    aria-label={`Select all ${products.length} on this page`}
                  />
                </TableHead>
                <TableHead className="w-12 px-0">
                  <span className="sr-only">Photo</span>
                </TableHead>
                <TableHead>Product</TableHead>
                <TableHead className="hidden lg:table-cell">Price</TableHead>
                <TableHead className="hidden lg:table-cell">Stock</TableHead>
                <TableHead className="hidden lg:table-cell">Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {products.map((product) => {
                const isChosen = chosen.has(product.id);
                const href = `/admin/products/${product.id}`;
                return (
                  <TableRow key={product.id} data-state={isChosen ? "selected" : undefined}>
                    <TableCell className="py-2">
                      <Checkbox checked={isChosen} onCheckedChange={() => toggle(product.id)} aria-label={`Select ${product.name} (${product.sku})`} />
                    </TableCell>
                    <TableCell className="px-0 py-2">
                      <Link href={href} prefetch={false} tabIndex={-1} aria-hidden="true" className="block h-15 w-12 overflow-hidden bg-card [--cloth:#1f1f1f] [--seam-width:1px] [--seam:#9c9c9c] [&>svg]:size-full">
                        {product.thumbnailUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element -- public Supabase URL, no optimizer needed for thumbnails
                          <img src={product.thumbnailUrl} alt="" width={48} height={60} loading="lazy" className="size-full object-cover" />
                        ) : (
                          <Garment drawing={drawingOf(product)} />
                        )}
                      </Link>
                    </TableCell>
                    <TableCell className="relative py-2 whitespace-normal">
                      <div className="flex flex-col gap-0.5">
                        <Link href={href} prefetch={false} className="inline-flex w-fit items-center gap-1.5 font-semibold break-words underline-offset-4 hover:underline pointer-coarse:after:absolute pointer-coarse:after:inset-0">
                          {product.name}
                          <LinkPending />
                        </Link>
                        <span className="text-xs text-muted-foreground">
                          {product.sku} · {titleCase(product.category)}
                          {product.color ? ` · ${product.color}` : ""}
                          {product.featured ? <span className="text-foreground"> · Featured</span> : null}
                        </span>
                        <span className="type-narrow mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 lg:hidden">
                          <Price product={product} />
                          <Stock product={product} />
                          {product.status === "active" ? null : <ProductStatusBadge status={product.status} />}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="type-narrow hidden py-2 lg:table-cell">
                      <div className="flex flex-col"><Price product={product} /></div>
                    </TableCell>
                    <TableCell className="type-narrow hidden py-2 lg:table-cell">
                      <div className="flex flex-col"><Stock product={product} /></div>
                    </TableCell>
                    <TableCell className="hidden py-2 lg:table-cell">
                      <ProductStatusBadge status={product.status} />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      ) : null}
      {/* The selection is kept after a price or status change, so several can be made in a row. */}
      <BulkBar selected={selected} onDone={(action) => (action === "delete" ? setChosen(new Set()) : undefined)} />
    </div>
  );
}
