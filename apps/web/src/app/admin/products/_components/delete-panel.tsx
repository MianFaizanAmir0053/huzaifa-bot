"use client";

import { ChevronDown, Trash2 } from "lucide-react";
import { useActionState, useId, useState } from "react";
import { FormStatus, type ActionState } from "@/components/admin/form-status";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";

// The danger zone: closed until opened, and the button stays off until the SKU is typed.
export function DeletePanel({ sku, archived, action }: { sku: string; archived: boolean; action: (state: ActionState, formData: FormData) => Promise<ActionState> }) {
  const [state, formAction, pending] = useActionState(action, {});
  const [typed, setTyped] = useState("");
  const id = useId();

  return (
    <Card className="py-0 ring-destructive/30">
      <details className="group/delete">
        <summary className="flex cursor-pointer list-none items-center gap-2 rounded-xl px-4 py-3 text-sm font-medium text-destructive outline-none select-none focus-visible:ring-3 focus-visible:ring-destructive/20 [&::-webkit-details-marker]:hidden">
          <Trash2 className="size-4" aria-hidden="true" />
          <span className="flex-1">Delete permanently</span>
          <ChevronDown className="size-4 transition-transform group-open/delete:rotate-180" aria-hidden="true" />
        </summary>
        <div className="flex flex-col gap-4 border-t px-4 py-4">
          <p className="max-w-prose text-sm text-muted-foreground">
            Deletes this product for good, with its photos, sizes and stock. It can&apos;t be undone. Past orders keep what was bought, but confirm
            or cancel waiting orders for it first.{archived ? "" : " To only hide it, use Archive above: you can restore it later."}
          </p>
          <form action={formAction} className="flex flex-col gap-3">
            <div className="flex flex-wrap items-end gap-2">
              <Field className="w-full max-w-xs">
                <FieldLabel htmlFor={`${id}-confirm`}>Type {sku} to confirm</FieldLabel>
                {/* Controlled, so React's reset of the form after a failed try doesn't clear it. */}
                <Input id={`${id}-confirm`} name="confirm" value={typed} onChange={(event) => setTyped(event.target.value)} autoComplete="off" maxLength={64} />
              </Field>
              <Button type="submit" variant="destructive" disabled={pending || typed.trim().toUpperCase() !== sku.toUpperCase()}>
                {pending ? <Spinner aria-hidden data-icon="inline-start" /> : null}
                {pending ? "Deleting…" : "Delete permanently"}
              </Button>
            </div>
            <FormStatus state={state} />
          </form>
        </div>
      </details>
    </Card>
  );
}
