"use client";

import { Minus, Plus, Trash2 } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { formatRs, type CartLine, type CartQuote, type QuotedLine } from "@/storefront/types";
import { setQuantity } from "./shopper";

// Sizes are stored in the server's own spelling; a line from an older visit may differ in case.
function change(lines: readonly CartLine[], line: QuotedLine, quantity: number) {
  const [first, ...rest] = lines.filter((candidate) => candidate.productId === line.productId && candidate.size.toUpperCase() === line.size.toUpperCase());
  for (const extra of rest) setQuantity(extra.productId, extra.size, 0);
  if (first) setQuantity(first.productId, first.size, quantity);
}

export function BagLines({ quote, lines, busy }: { quote: CartQuote; lines: readonly CartLine[]; busy: boolean }) {
  return (
    <>
      {quote.removed ? <p className="notice">{quote.removed === 1 ? "One item is" : `${quote.removed} items are`} no longer sold and won&apos;t be ordered.</p> : null}
      <ul className="bag-lines" aria-busy={busy}>
        {quote.lines.map((line) => (
          <li key={`${line.productId}|${line.size}`} className={line.problem === "sold_out" ? "sold-out" : undefined}>
            <Link href={line.href} className="bag-thumb">{line.image ? <Image src={line.image} alt="" width={84} height={112} /> : null}</Link>
            <div className="bag-line">
              <Link href={line.href} className="bag-name">{line.name}</Link>
              <p className="bag-meta">{[line.color, `Size ${line.sizeLabel}`].filter(Boolean).join(" · ")}</p>
              {line.problem === "sold_out" ? <p className="bag-problem">Sold out. Remove it to continue.</p> : null}
              {line.problem === "reduced" ? <p className="bag-problem">Only {line.maxQuantity} available right now.</p> : null}
              <div className="bag-row">
                {line.problem === "sold_out" ? (
                  <span />
                ) : (
                  <span className="stepper" role="group" aria-label={`Quantity of ${line.name}, size ${line.sizeLabel}`}>
                    <button type="button" onClick={() => change(lines, line, line.quantity - 1)} disabled={line.quantity <= 1} aria-label="One fewer"><Minus size={14} /></button>
                    <output>{line.quantity}</output>
                    <button type="button" onClick={() => change(lines, line, line.quantity + 1)} disabled={line.quantity >= line.maxQuantity} aria-label="One more"><Plus size={14} /></button>
                  </span>
                )}
                <span className="bag-price">{formatRs(line.unitPricePkr * line.quantity)}</span>
                <button type="button" className="icon-plain small" onClick={() => change(lines, line, 0)} aria-label={`Remove ${line.name}, size ${line.sizeLabel}`}><Trash2 size={16} /></button>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
