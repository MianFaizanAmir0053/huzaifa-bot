"use client";

import { useState } from "react";
import { FormStatus } from "@/components/admin/form-status";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { searchPieces } from "./actions";
import { PieceRow } from "./piece-row";
import { has, leaveOut, takeIn, type Draft, type Found } from "./types";
import { useAnswer } from "./use-answer";

function foundText({ pieces, total, closest }: Found): string {
  if (!total) return "No product found. Try another word of its name, or its code.";
  if (closest) return "No product is exactly that. These come close.";
  return total > pieces.length ? `${total.toLocaleString("en-PK")} found. These are the first ${pieces.length}.` : `${total} found.`;
}

// For the pieces whose name doesn't say it: most fleece shirts are just "shirt" in the till.
export function PickByHand({ draft, disabled, onChange }: { draft: Draft; disabled: boolean; onChange: (draft: Draft) => void }) {
  const [q, setQ] = useState("");
  const { answer, pending } = useAnswer(searchPieces, q.trim() ? { q: q.trim(), covers: draft.covers } : null, 300);
  const found = answer?.data;

  return (
    <div className="flex flex-col gap-3">
      <Field>
        <FieldLabel htmlFor="fact-pick">Add a piece by hand</FieldLabel>
        <Input
          id="fact-pick"
          type="search"
          autoComplete="off"
          maxLength={100}
          value={q}
          onChange={(event) => setQ(event.target.value)}
          // The results are there already, and the form isn't finished.
          onKeyDown={(event) => event.key === "Enter" && event.preventDefault()}
          placeholder="Name or code"
          aria-describedby="fact-pick-help"
        />
        <FieldDescription id="fact-pick-help">For pieces that belong here though their name doesn&apos;t say so.</FieldDescription>
      </Field>
      <p role="status" className="text-sm text-muted-foreground">{found ? foundText(found) : pending ? "Searching…" : null}</p>
      {answer?.error ? <FormStatus state={{ error: answer.error }} /> : null}
      {found?.pieces.length ? (
        <ul aria-label="Products found" className="border-t">
          {found.pieces.map((piece) => {
            const isIn = (piece.named || has(draft.also, piece.sku)) && !has(draft.except, piece.sku);
            return (
              <PieceRow
                key={piece.sku}
                piece={piece}
                state={isIn ? "in" : "new"}
                note={isIn ? "In the list" : undefined}
                takeIn="Add"
                disabled={disabled}
                onToggle={() => onChange(isIn ? leaveOut(draft, piece.sku) : takeIn(draft, piece.sku, piece.named))}
              />
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
