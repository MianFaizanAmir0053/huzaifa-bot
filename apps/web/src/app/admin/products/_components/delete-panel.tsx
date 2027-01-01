"use client";

import { useActionState, useId, useState } from "react";
import { Disclosure } from "@/components/admin/disclosure";
import { FormStatus, type ActionState } from "@/components/admin/form-status";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";

// The danger zone: closed until opened, and the button stays off until the SKU is typed.
export function DeletePanel({ sku, archived, action }: { sku: string; archived: boolean; action: (state: ActionState, formData: FormData) => Promise<ActionState> }) {
  const [state, formAction, pending] = useActionState(action, {});
  const [typed, setTyped] = useState("");
  const id = useId();

  return (
    <Disclosure summary={<span className="text-destructive">Delete permanently</span>}>
      <p className="max-w-[65ch]">
        Deletes this product for good, with its photos, sizes and stock. It can&apos;t be undone. While Candela has it in stock, it comes back by itself, as a new product.
        {archived ? " To keep it off the website, leave it archived." : " To keep it off the website, use Archive above: you can restore it later."}
      </p>
      <form action={formAction} className="flex w-full flex-col gap-3">
        <div className="flex flex-wrap items-end gap-2">
          <Field className="w-full max-w-xs text-foreground">
            <FieldLabel htmlFor={`${id}-confirm`}>Type {sku} to confirm</FieldLabel>
            {/* Controlled, so React's reset of the form after a failed try doesn't clear it. */}
            <Input id={`${id}-confirm`} name="confirm" value={typed} onChange={(event) => setTyped(event.target.value)} autoComplete="off" maxLength={64} />
          </Field>
          <Button type="submit" variant="destructive" disabled={pending || typed.trim().toUpperCase() !== sku.toUpperCase()}>
            {pending ? <Spinner aria-hidden /> : null}
            {pending ? "Deleting…" : "Delete permanently"}
          </Button>
        </div>
        <FormStatus state={state} />
      </form>
    </Disclosure>
  );
}
