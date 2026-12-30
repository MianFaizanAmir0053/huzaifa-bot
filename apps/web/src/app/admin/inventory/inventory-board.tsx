"use client";

import { Minus, Plus } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { LOW_STOCK } from "@/catalog/admin/product-list";
import { adjustTotals, stockLevel, type InventoryRow, type InventoryTotals } from "@/catalog/admin/inventory";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { formatRs } from "@/storefront/types";
import { adjustStock } from "./actions";

const LEVELS = { out: "Sold out", low: "Low", ok: "" } as const;

function Figure({ children }: { children: React.ReactNode }) {
  return <strong className="type-narrow font-semibold text-foreground">{children}</strong>;
}

// The totals, the filters (children) and the sizes. Totals follow each change here instead of loading every size again.
export function InventoryBoard({ rows, totals: initial, children }: { rows: InventoryRow[]; totals: InventoryTotals; children: React.ReactNode }) {
  const [totals, setTotals] = useState(initial);

  return (
    <>
      <p className="-mt-5 max-w-[65ch] text-lg text-muted-foreground" role="group" aria-label="Stock totals">
        <Figure>{totals.units.toLocaleString("en-PK")}</Figure> units in stock, worth <Figure>{formatRs(totals.valuePkr)}</Figure>.{" "}
        <Figure>{totals.low.toLocaleString("en-PK")}</Figure> size{totals.low === 1 ? "" : "s"} low ({LOW_STOCK} or fewer left),{" "}
        <Figure>{totals.out.toLocaleString("en-PK")}</Figure> of {totals.sizes.toLocaleString("en-PK")} sold out.
      </p>
      <div className="flex min-w-0 flex-col">
        {children}
        {rows.length ? (
          <Table aria-label="Stock of each size">
            <TableHeader>
              <TableRow>
                <TableHead>Product</TableHead>
                <TableHead className="hidden sm:table-cell">Size</TableHead>
                <TableHead>Stock</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <StockRow key={row.variantId} row={row} onChange={(from, to) => setTotals((current) => adjustTotals(current, row.pricePkr, from, to))} />
              ))}
            </TableBody>
          </Table>
        ) : null}
      </div>
    </>
  );
}

function StockRow({ row, onChange }: { row: InventoryRow; onChange: (from: number, to: number) => void }) {
  // The count the database last reported, and what's typed over it.
  const [stock, setStock] = useState(row.stockQty);
  const [draft, setDraft] = useState(String(row.stockQty));
  const [status, setStatus] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const level = stockLevel(stock);
  const title = `${row.name}, size ${row.sizeLabel}`;
  const changed = draft !== String(stock);

  function change(delta: number) {
    if (delta === 0) return setDraft(String(stock));
    startTransition(async () => {
      const result = await adjustStock({ variantId: row.variantId, delta }).catch(() => ({ ok: false as const, error: "Could not reach the server. Try again." }));
      if (!result.ok) {
        setStatus({ kind: "error", text: result.error });
        setDraft(String(stock));
        return;
      }
      setStock(result.stock);
      setDraft(String(result.stock));
      onChange(stock, result.stock);
      // Not what was asked for: the stock was changed meanwhile (another tab, or an import).
      setStatus({ kind: "ok", text: result.stock === stock + delta ? "Saved" : `Saved: now ${result.stock}, as it was changed meanwhile` });
    });
  }

  return (
    <TableRow>
      <TableCell className="w-full py-2 whitespace-normal">
        <div className="flex flex-col gap-0.5">
          <Link className="w-fit font-semibold underline-offset-4 hover:underline" href={`/admin/products/${row.productId}`} prefetch={false}>{row.name}</Link>
          <span className="text-xs text-muted-foreground">
            <span className="font-semibold text-foreground sm:hidden">Size {row.sizeLabel} · </span>
            {row.sku}{row.color ? ` · ${row.color}` : ""}{row.status === "draft" ? " · draft" : ""}
            {LEVELS[level] ? <> · <span className={cn(level === "low" && "text-signal light:px-1")}>{LEVELS[level]}</span></> : null}
            {row.setAside ? <> · <span className="font-medium text-foreground">{row.setAside} set aside for orders</span></> : null}
          </span>
        </div>
      </TableCell>
      <TableCell className="type-narrow hidden py-2 text-base font-semibold sm:table-cell">{row.sizeLabel}</TableCell>
      <TableCell className="py-2">
        <div className="flex flex-col gap-1 sm:w-88 sm:flex-row sm:items-center sm:gap-3">
          <form
            className="flex w-40 flex-wrap items-center gap-1 sm:w-auto sm:flex-nowrap"
            onSubmit={(event) => {
              event.preventDefault();
              if (/^\d{1,6}$/.test(draft)) change(Number(draft) - stock);
              else setStatus({ kind: "error", text: "Enter a whole number, 0 or more." });
            }}
          >
            <Button type="button" variant="secondary" size="icon" aria-label={`One less of ${title}`} disabled={pending || changed || stock === 0} onClick={() => change(-1)}><Minus aria-hidden="true" /></Button>
            <Input
              aria-label={`Stock of ${title}`}
              className="type-narrow w-16 text-center"
              value={draft}
              inputMode="numeric"
              maxLength={6}
              disabled={pending}
              onChange={(event) => {
                setDraft(event.target.value.replace(/\D/g, ""));
                setStatus(null);
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape") setDraft(String(stock));
              }}
            />
            <Button type="button" variant="secondary" size="icon" aria-label={`One more of ${title}`} disabled={pending || changed} onClick={() => change(1)}><Plus aria-hidden="true" /></Button>
            {changed ? <Button type="submit" className="max-sm:w-full" disabled={pending || draft === ""}>Save</Button> : null}
          </form>
          <span className={cn("flex items-center gap-1.5 text-xs whitespace-normal empty:hidden", status?.kind === "error" ? "text-destructive" : "text-muted-foreground")} role={status?.kind === "error" ? "alert" : "status"}>
            {pending ? <><Spinner aria-hidden="true" /> Saving…</> : status?.text}
          </span>
        </div>
      </TableCell>
    </TableRow>
  );
}
