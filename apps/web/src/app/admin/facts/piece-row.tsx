import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Piece } from "./types";

// One product in a list, with the button that leaves it out of the line or takes it in. The button stays where it is, so
// a second tap, or the keyboard, undoes the first.
export function PieceRow({ piece, state, note, takeIn, disabled, onToggle }: { piece: Piece; state: "in" | "out" | "new"; note?: ReactNode; takeIn: string; disabled: boolean; onToggle: () => void }) {
  const label = state === "in" ? "Leave out" : takeIn;
  return (
    <li className="flex items-center gap-3 border-b py-2.5">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className={cn("font-medium break-words", state === "out" && "text-muted-foreground line-through")}>{piece.name}</span>
        <span className="text-xs break-words text-muted-foreground">
          {[state === "out" ? "Left out" : null, piece.sku, piece.kind].filter(Boolean).join(" · ")}
        </span>
        {note ? <span className="text-sm text-muted-foreground">{note}</span> : null}
      </div>
      <Button type="button" variant={state === "in" ? "outline" : "secondary"} size="sm" disabled={disabled} aria-label={`${label}: ${piece.name}, ${piece.sku}`} onClick={onToggle} className="min-w-24 shrink-0">
        {label}
      </Button>
    </li>
  );
}
