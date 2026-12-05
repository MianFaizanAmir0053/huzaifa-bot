"use client";

import { useActionState } from "react";
import { FormStatus, type ActionState } from "@/components/admin/form-status";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";

export function NoteForm({ action, note }: { action: (state: ActionState, formData: FormData) => Promise<ActionState>; note: string | null }) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="flex flex-col gap-3">
      <Field>
        <FieldLabel className="sr-only" htmlFor="internal-note">Internal note</FieldLabel>
        <Textarea id="internal-note" name="note" rows={3} maxLength={2000} defaultValue={note ?? ""} placeholder="Only you see this. E.g. wants delivery to Multan, call after 6pm." />
      </Field>
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <Button type="submit" variant="outline" disabled={pending}>{pending ? "Saving…" : "Save note"}</Button>
        <FormStatus state={state} />
      </div>
    </form>
  );
}
