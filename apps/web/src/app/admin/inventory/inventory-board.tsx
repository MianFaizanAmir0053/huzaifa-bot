"use client";

import { Minus, Plus } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { LOW_STOCK } from "@/catalog/admin/product-list";
import { adjustTotals, stockLevel, type InventoryRow, type InventoryTotals } from "@/catalog/admin/inventory";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { adjustStock } from "./actions";

const LEVELS = { out: "Sold out", low: "Low", ok: "" } as const;

function StatCard({ label, value, note, attention }: { label: string; value: string; note?: string; attention?: boolean }) {
  return (
    <Card size="sm" className="min-w-0">
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardTitle className={cn("text-xl font-semibold break-words tabular-nums sm:text-2xl", attention && "text-destructive")}>{value}</CardTitle>
        {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
      </CardHeader>
    </Card>
  );
}

// The totals, the filters (children) and the sizes. Totals follow each change here instead of loading every size again.
export function InventoryBoard({ rows, totals: initial, children }: { rows: InventoryRow[]; totals: InventoryTotals; children: React.ReactNode }) {
  const [totals, setTotals] = useState(initial);

  return (
    <>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4" role="group" aria-label="Stock totals">
        <StatCard label="Units in stock" value={totals.units.toLocaleString("en-PK")} />
        <StatCard label="Retail value" value={`Rs ${totals.valuePkr.toLocaleString("en-PK")}`} />
        <StatCard label="Low sizes" value={String(totals.low)} note={`${LOW_STOCK} or fewer left`} attention={totals.low > 0} />
        <StatCard label="Sold-out sizes" value={String(totals.out)} note={`of ${totals.sizes.toLocaleString("en-PK")}`} attention={totals.out > 0} />
      </div>
      {children}
      {rows.length ? (
        <Card className="py-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Product</TableHead>
                <TableHead>Size</TableHead>
                <TableHead>Stock</TableHead>
                <TableHead className="pr-4"><span className="sr-only">Status</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <StockRow key={row.variantId} row={row} onChange={(from, to) => setTotals((current) => adjustTotals(current, row.pricePkr, from, to))} />
              ))}
            </TableBody>
          </Table>
        </Card>
      ) : null}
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
      // Not what was asked for: an order took or gave back some meanwhile.
      setStatus({ kind: "ok", text: result.stock === stock + delta ? "Saved" : `Saved: now ${result.stock}, as orders changed it meanwhile` });
    });
  }

  return (
    <TableRow className={cn(level === "out" && "bg-destructive/5")}>
      <TableCell className="min-w-40 pl-4 whitespace-normal">
        <div className="flex flex-col">
          <Link className="font-medium underline-offset-4 hover:underline" href={`/admin/products/${row.productId}`} prefetch={false}>{row.name}</Link>
          <span className="text-xs text-muted-foreground">{row.sku}{row.color ? ` · ${row.color}` : ""}{row.status === "draft" ? " · draft" : ""}</span>
        </div>
      </TableCell>
      <TableCell>
        <div className="flex items-center gap-2">
          <span className="font-medium">{row.sizeLabel}</span>
          {LEVELS[level] ? <Badge variant={level === "out" ? "destructive" : "secondary"}>{LEVELS[level]}</Badge> : null}
        </div>
      </TableCell>
      <TableCell>
        <form
          className="flex items-center gap-1"
          onSubmit={(event) => {
            event.preventDefault();
            if (/^\d{1,6}$/.test(draft)) change(Number(draft) - stock);
            else setStatus({ kind: "error", text: "Enter a whole number, 0 or more." });
          }}
        >
          <Button type="button" variant="outline" size="icon" aria-label={`One less of ${title}`} disabled={pending || changed || stock === 0} onClick={() => change(-1)}><Minus aria-hidden="true" /></Button>
          <Input
            aria-label={`Stock of ${title}`}
            className="w-16 text-center tabular-nums"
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
          <Button type="button" variant="outline" size="icon" aria-label={`One more of ${title}`} disabled={pending || changed} onClick={() => change(1)}><Plus aria-hidden="true" /></Button>
          {changed ? <Button type="submit" disabled={pending || draft === ""}>Save</Button> : null}
        </form>
      </TableCell>
      <TableCell className="min-w-24 pr-4 whitespace-normal">
        <span className={cn("flex items-center gap-1.5 text-sm", status?.kind === "error" ? "text-destructive" : "text-muted-foreground")} role={status?.kind === "error" ? "alert" : "status"}>
          {pending ? <><Spinner aria-hidden="true" /> Saving…</> : status?.text}
        </span>
      </TableCell>
    </TableRow>
  );
}
