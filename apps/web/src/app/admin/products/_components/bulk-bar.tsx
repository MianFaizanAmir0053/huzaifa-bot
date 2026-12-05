"use client";

import { Trash2 } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { PriceChangeSchema, previewPriceChange } from "@/catalog/admin/bulk-price";
import type { AdminProductSummary } from "@/catalog/admin/product-list";
import { FormStatus } from "@/components/admin/form-status";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import { bulkUpdateProducts, type BulkInput, type BulkResult } from "../bulk-actions";

type Panel = "price" | "delete" | null;
type Confirm = { title: string; description: string; confirmLabel: string; destructive?: boolean; onConfirm: () => void };

// What can be done to the selected products. The result stays on screen after the selection changes.
export function BulkBar({ selected, onDone }: { selected: AdminProductSummary[]; onDone: (action: BulkInput["action"]) => void }) {
  const id = useId();
  const [pending, startTransition] = useTransition();
  const [panel, setPanel] = useState<Panel>(null);
  const [result, setResult] = useState<BulkResult>({});
  const [mode, setMode] = useState<"percent" | "amount">("percent");
  const [direction, setDirection] = useState<"up" | "down">("down");
  const [value, setValue] = useState("");
  const [confirmText, setConfirmText] = useState("");
  const [confirm, setConfirmState] = useState<Confirm | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  // The last question stays in the dialog while it closes.
  const setConfirm = (next: Confirm) => {
    setConfirmState(next);
    setConfirmOpen(true);
  };

  const ids = selected.map((product) => product.id);
  const count = `${selected.length} product${selected.length === 1 ? "" : "s"}`;
  const typed = Number(value);
  const change = PriceChangeSchema.safeParse({ mode, value: direction === "up" ? typed : -typed });
  const preview = change.success ? previewPriceChange(selected, change.data) : null;

  function run(input: BulkInput) {
    startTransition(async () => {
      let next: BulkResult;
      try {
        next = await bulkUpdateProducts(input);
      } catch {
        next = { error: "Could not reach the server. Try again." };
      }
      setResult(next);
      if (next.error) return;
      setPanel(null);
      setValue("");
      setConfirmText("");
      onDone(input.action);
    });
  }

  function runStatus(action: "publish" | "draft" | "archive" | "feature" | "unfeature", label: string, question?: string) {
    if (!question) return run({ action, ids });
    setConfirm({ title: label, description: question, confirmLabel: label, destructive: action === "archive", onConfirm: () => run({ action, ids }) });
  }

  return (
    <div className="flex flex-col gap-2">
      {selected.length ? (
        <section
          aria-label="Change the selected products"
          className="sticky top-14 z-10 flex flex-col gap-3 rounded-xl bg-card p-3 text-sm shadow-sm ring-1 ring-foreground/10"
        >
          <div className="flex flex-wrap items-center gap-2">
            <strong className="mr-1 font-medium">{selected.length} selected</strong>
            <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => runStatus("publish", "Publish", `Publish ${count}? They appear in the store and the bot can offer them.`)}>Publish</Button>
            <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => runStatus("draft", "Move to draft", `Move ${count} to draft? They leave the store.`)}>Move to draft</Button>
            <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => runStatus("archive", "Archive", `Archive ${count}? They leave the store. You can restore them later.`)}>Archive</Button>
            <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => runStatus("feature", "Mark featured")}>Mark featured</Button>
            <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => runStatus("unfeature", "Unmark featured")}>Unmark featured</Button>
            <Button type="button" variant="outline" size="sm" disabled={pending} aria-expanded={panel === "price"} onClick={() => setPanel(panel === "price" ? null : "price")}>Change price</Button>
            <Button type="button" variant="destructive" size="sm" disabled={pending} aria-expanded={panel === "delete"} onClick={() => setPanel(panel === "delete" ? null : "delete")}>
              <Trash2 data-icon="inline-start" aria-hidden="true" />
              Delete
            </Button>
          </div>

          {panel === "price" ? (
            <>
              <Separator />
              <form
                className="flex flex-col items-start gap-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!change.success || !preview?.changing) return;
                  const data = change.data;
                  const prices = `${preview.changing} price${preview.changing === 1 ? "" : "s"}`;
                  setConfirm({ title: `Change ${prices}?`, description: preview.text, confirmLabel: "Change prices", onConfirm: () => run({ action: "price", ids, change: data }) });
                }}
              >
                <div className="grid w-full grid-cols-1 gap-3 sm:max-w-xl sm:grid-cols-3">
                  <Field>
                    <FieldLabel htmlFor={`${id}-direction`}>Direction</FieldLabel>
                    <NativeSelect id={`${id}-direction`} className="w-full" value={direction} onChange={(event) => setDirection(event.target.value as "up" | "down")}>
                      <NativeSelectOption value="down">Lower</NativeSelectOption>
                      <NativeSelectOption value="up">Raise</NativeSelectOption>
                    </NativeSelect>
                  </Field>
                  <Field>
                    <FieldLabel htmlFor={`${id}-by`}>By</FieldLabel>
                    <Input
                      id={`${id}-by`}
                      value={value}
                      onChange={(event) => setValue(event.target.value.replace(/\D/g, ""))}
                      inputMode="numeric"
                      maxLength={7}
                      placeholder={mode === "percent" ? "10" : "200"}
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor={`${id}-unit`}>Unit</FieldLabel>
                    <NativeSelect id={`${id}-unit`} className="w-full" value={mode} onChange={(event) => setMode(event.target.value as "percent" | "amount")}>
                      <NativeSelectOption value="percent">percent</NativeSelectOption>
                      <NativeSelectOption value="amount">rupees</NativeSelectOption>
                    </NativeSelect>
                  </Field>
                </div>
                <FieldDescription aria-live="polite" className="max-w-prose">
                  {preview ? preview.text : value && change.error ? change.error.issues[0]?.message : "Prices are rounded to the nearest 10 rupees."}
                </FieldDescription>
                <Button type="submit" disabled={pending || !preview?.changing}>
                  {pending ? <Spinner aria-hidden data-icon="inline-start" /> : null}
                  {pending ? "Changing…" : "Change prices"}
                </Button>
              </form>
            </>
          ) : null}

          {panel === "delete" ? (
            <>
              <Separator />
              <form
                className="flex flex-col items-start gap-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  run({ action: "delete", ids, confirm: confirmText });
                }}
              >
                <p className="max-w-prose text-muted-foreground">
                  This deletes {count} for good, with their photos, sizes and stock. It can&apos;t be undone. Past orders keep what was bought,
                  but confirm or cancel waiting orders for these first. To only hide them, archive them instead.
                </p>
                <Field className="max-w-xs">
                  <FieldLabel htmlFor={`${id}-confirm`}>Type DELETE to confirm</FieldLabel>
                  <Input id={`${id}-confirm`} value={confirmText} onChange={(event) => setConfirmText(event.target.value)} autoComplete="off" autoCapitalize="characters" maxLength={10} />
                </Field>
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" variant="destructive" disabled={pending || confirmText.trim().toUpperCase() !== "DELETE"}>
                    {pending ? <Spinner aria-hidden data-icon="inline-start" /> : null}
                    {pending ? "Deleting…" : `Delete ${count}`}
                  </Button>
                  <Button type="button" variant="outline" disabled={pending} onClick={() => runStatus("archive", "Archive instead", `Archive ${count} instead?`)}>Archive instead</Button>
                </div>
              </form>
            </>
          ) : null}
        </section>
      ) : null}

      <div aria-live="polite" className="empty:hidden">
        {pending ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Spinner aria-hidden />
            Working…
          </p>
        ) : (
          <FormStatus state={result} />
        )}
        {!pending && result.details?.length ? (
          <ul className="mt-1.5 max-h-64 list-disc overflow-y-auto pl-5 text-sm break-words text-muted-foreground">
            {result.details.map((detail) => <li key={detail}>{detail}</li>)}
          </ul>
        ) : null}
      </div>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm?.title}</AlertDialogTitle>
            <AlertDialogDescription className="whitespace-pre-line">{confirm?.description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant={confirm?.destructive ? "destructive" : "default"}
              onClick={() => {
                setConfirmOpen(false);
                confirm?.onConfirm();
              }}
            >
              {confirm?.confirmLabel}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
