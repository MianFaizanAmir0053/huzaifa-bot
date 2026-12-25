"use client";

import { Plus, X } from "lucide-react";
import { useActionState, useState } from "react";
import { FormStatus, type ActionState } from "@/components/admin/form-status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

// loadedSize/loadedStock: the size as it was when the page loaded ("" for new rows). The server applies the
// difference to the current stock, so a change made meanwhile (another tab, an import) isn't overwritten.
type Row = { key: number; sizeLabel: string; stockQty: string; variantSku: string; loadedSize: string; loadedStock: string };

export function VariantsEditor({
  action,
  variants,
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  variants: { sizeLabel: string; stockQty: number; variantSku: string | null }[];
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const [rows, setRows] = useState<Row[]>(() => {
    const initial = variants.map((variant, index) => ({
      key: index,
      sizeLabel: variant.sizeLabel,
      stockQty: String(variant.stockQty),
      variantSku: variant.variantSku ?? "",
      loadedSize: variant.sizeLabel,
      loadedStock: String(variant.stockQty),
    }));
    return initial.length ? initial : [{ key: 0, sizeLabel: "", stockQty: "0", variantSku: "", loadedSize: "", loadedStock: "" }];
  });

  const update = (key: number, field: "sizeLabel" | "stockQty" | "variantSku", value: string) =>
    setRows((current) => current.map((row) => (row.key === key ? { ...row, [field]: value } : row)));

  return (
    <form action={formAction} className="flex flex-col gap-4">
      {/* contain-inline-size: on a very narrow phone the rows scroll sideways instead of widening the page. */}
      <div className="max-w-2xl contain-inline-size">
        <Table aria-label="Sizes and stock" className="[&_td]:px-1.5 [&_th]:px-1.5">
          <TableHeader>
            <TableRow>
              <TableHead className="w-28">Size</TableHead>
              <TableHead className="w-28">In stock</TableHead>
              <TableHead>Variant SKU (optional)</TableHead>
              <TableHead className="w-10">
                <span className="sr-only">Remove</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.key} className="border-0">
                <TableCell className="py-1.5">
                  <Input name="sizeLabel" aria-label="Size" value={row.sizeLabel} onChange={(event) => update(row.key, "sizeLabel", event.target.value)} placeholder="M" maxLength={30} className="min-w-16" />
                </TableCell>
                <TableCell className="py-1.5">
                  <Input
                    name="stockQty"
                    aria-label="Stock quantity"
                    value={row.stockQty}
                    onChange={(event) => update(row.key, "stockQty", event.target.value)}
                    inputMode="numeric"
                    pattern="[0-9]*"
                    className="min-w-16 tabular-nums"
                  />
                </TableCell>
                <TableCell className="py-1.5">
                  <Input name="variantSku" aria-label="Variant SKU" value={row.variantSku} onChange={(event) => update(row.key, "variantSku", event.target.value)} maxLength={64} className="min-w-24" />
                </TableCell>
                <TableCell className="py-1.5">
                  <input type="hidden" name="loadedSize" value={row.loadedSize} />
                  <input type="hidden" name="loadedStock" value={row.loadedStock} />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Remove size ${row.sizeLabel || "row"}`}
                    onClick={() => setRows((current) => current.filter((item) => item.key !== row.key))}
                  >
                    <X />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="secondary"
          onClick={() =>
            setRows((current) => [...current, { key: Math.max(-1, ...current.map((row) => row.key)) + 1, sizeLabel: "", stockQty: "0", variantSku: "", loadedSize: "", loadedStock: "" }])
          }
        >
          <Plus aria-hidden="true" />
          Add size
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? <Spinner aria-hidden /> : null}
          {pending ? "Saving…" : "Save sizes"}
        </Button>
        <FormStatus state={state} />
      </div>
    </form>
  );
}
