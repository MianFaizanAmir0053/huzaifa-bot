"use client";

import { ImageOff, Star } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { AdminProductSummary } from "@/catalog/admin/product-list";
import { ProductStatusBadge } from "@/components/admin/status-badge";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { BulkBar } from "./bulk-bar";
import { LinkPending } from "./link-pending";

const rs = (amount: number) => `Rs ${amount.toLocaleString("en-PK")}`;

// The products on this page, with checkboxes for changing many at once (selectable: the owner only). On a phone
// the table scrolls sideways.
export function ProductTable({ products, selectable = true }: { products: AdminProductSummary[]; selectable?: boolean }) {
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
      {/* The selection is kept after a price or status change, so several can be made in a row. */}
      {selectable ? <BulkBar selected={selected} onDone={(action) => (action === "delete" ? setChosen(new Set()) : undefined)} /> : null}
      {products.length ? (
        // contain-inline-size: a wide table scrolls inside its box instead of widening the page.
        <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10 contain-inline-size">
          <Table aria-label="Products">
            <TableHeader className="bg-muted/50">
              <TableRow className="hover:bg-transparent">
                {selectable ? (
                  <TableHead className="w-10 pl-4">
                    <Checkbox
                      checked={all}
                      indeterminate={selected.length > 0 && !all}
                      onCheckedChange={() => setChosen(all ? new Set() : new Set(products.map((product) => product.id)))}
                      aria-label={`Select all ${products.length} on this page`}
                    />
                  </TableHead>
                ) : null}
                <TableHead className={cn("w-14", !selectable && "pl-4")}>
                  <span className="sr-only">Photo</span>
                </TableHead>
                <TableHead>Product</TableHead>
                <TableHead>Price</TableHead>
                <TableHead>Stock</TableHead>
                <TableHead className="pr-4">Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {products.map((product) => {
                const isChosen = chosen.has(product.id);
                return (
                  <TableRow key={product.id} data-state={isChosen ? "selected" : undefined}>
                    {selectable ? (
                      <TableCell className="pl-4">
                        <Checkbox checked={isChosen} onCheckedChange={() => toggle(product.id)} aria-label={`Select ${product.name} (${product.sku})`} />
                      </TableCell>
                    ) : null}
                    <TableCell className={selectable ? undefined : "pl-4"}>
                      {product.thumbnailUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element -- public Supabase URL, no optimizer needed for thumbnails
                        <img src={product.thumbnailUrl} alt="" width={48} height={48} loading="lazy" className="size-12 rounded-md bg-muted object-cover" />
                      ) : (
                        <span className="flex size-12 items-center justify-center rounded-md bg-muted text-muted-foreground" aria-hidden="true">
                          <ImageOff className="size-4" />
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="min-w-56 whitespace-normal">
                      <div className="flex flex-col gap-0.5">
                        <Link href={`/admin/products/${product.id}`} prefetch={false} className="inline-flex items-center gap-1.5 font-medium break-words hover:underline">
                          {product.name}
                          <LinkPending />
                        </Link>
                        <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground">
                          <span>
                            {product.sku} · {product.category}
                            {product.color ? ` · ${product.color}` : ""}
                          </span>
                          {product.featured ? (
                            <Badge variant="outline">
                              <Star data-icon="inline-start" aria-hidden="true" />
                              Featured
                            </Badge>
                          ) : null}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="tabular-nums">
                      <div className="flex flex-col gap-0.5">
                        <span>{rs(product.pricePkr)}</span>
                        {product.compareAtPricePkr ? (
                          <s className="text-xs text-muted-foreground">
                            <span className="sr-only">Was </span>
                            {rs(product.compareAtPricePkr)}
                          </s>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="tabular-nums">
                      <div className="flex flex-col gap-0.5">
                        <span className={cn(product.sizeCount > 0 && product.totalStock === 0 && "font-medium text-destructive")}>
                          {product.sizeCount === 0 ? "No sizes" : product.totalStock === 0 ? "Sold out" : `${product.totalStock.toLocaleString("en-PK")} in stock`}
                        </span>
                        {product.sizeCount ? (
                          <span className={cn("text-xs text-muted-foreground", product.totalStock > 0 && product.lowStock && "text-destructive")}>
                            {product.sizesInStock}/{product.sizeCount} sizes{product.totalStock > 0 && product.lowStock ? ", some low" : ""}
                          </span>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="pr-4">
                      <ProductStatusBadge status={product.status} />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      ) : null}
    </div>
  );
}
