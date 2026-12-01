"use client";

import { Minus, Plus } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { LOW_STOCK } from "@/catalog/admin/product-list";
import { adjustTotals, stockLevel, type InventoryRow, type InventoryTotals } from "@/catalog/admin/inventory";
import { adjustStock } from "./actions";

const LEVELS = { out: "Sold out", low: "Low", ok: "" } as const;

// The totals, the filters (children) and the sizes. Totals follow each change here instead of loading every size again.
export function InventoryBoard({ rows, totals: initial, children }: { rows: InventoryRow[]; totals: InventoryTotals; children: React.ReactNode }) {
  const [totals, setTotals] = useState(initial);

  return (
    <>
      <div className="stat-grid" role="group" aria-label="Stock totals">
        <div className="stat-tile"><span className="stat-label">Units in stock</span><span className="stat-value">{totals.units.toLocaleString("en-PK")}</span></div>
        <div className="stat-tile"><span className="stat-label">Retail value</span><span className="stat-value">Rs {totals.valuePkr.toLocaleString("en-PK")}</span></div>
        <div className={`stat-tile${totals.low ? " attention" : ""}`}><span className="stat-label">Low sizes</span><span className="stat-value">{totals.low}</span><span className="stat-note">{LOW_STOCK} or fewer left</span></div>
        <div className={`stat-tile${totals.out ? " attention" : ""}`}><span className="stat-label">Sold-out sizes</span><span className="stat-value">{totals.out}</span><span className="stat-note">of {totals.sizes.toLocaleString("en-PK")}</span></div>
      </div>
      {children}
      {rows.length ? (
        <ul className="inventory-list">
          {rows.map((row) => (
            <StockRow key={row.variantId} row={row} onChange={(from, to) => setTotals((current) => adjustTotals(current, row.pricePkr, from, to))} />
          ))}
        </ul>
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
    <li className={`inventory-row ${level}`}>
      <span className="inventory-name">
        <Link href={`/admin/products/${row.productId}`} prefetch={false}>{row.name}</Link>
        <span className="muted small">{row.sku}{row.color ? ` · ${row.color}` : ""}{row.status === "draft" ? " · draft" : ""}</span>
      </span>
      <span className="inventory-size">{row.sizeLabel}{LEVELS[level] ? <span className={`stock-mark ${level}`}>{LEVELS[level]}</span> : null}</span>
      <form
        className="stock-editor"
        onSubmit={(event) => {
          event.preventDefault();
          if (/^\d{1,6}$/.test(draft)) change(Number(draft) - stock);
          else setStatus({ kind: "error", text: "Enter a whole number, 0 or more." });
        }}
      >
        <button type="button" className="icon-button" aria-label={`One less of ${title}`} disabled={pending || changed || stock === 0} onClick={() => change(-1)}><Minus size={16} /></button>
        <input
          aria-label={`Stock of ${title}`}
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
        <button type="button" className="icon-button" aria-label={`One more of ${title}`} disabled={pending || changed} onClick={() => change(1)}><Plus size={16} /></button>
        {changed ? <button type="submit" className="stock-save" disabled={pending || draft === ""}>Save</button> : null}
      </form>
      <span className={`inventory-status form-status ${status?.kind ?? ""}`} role={status?.kind === "error" ? "alert" : "status"}>{pending ? "Saving…" : status?.text}</span>
    </li>
  );
}
