"use client";

import { useActionState, useState } from "react";
import { FormStatus, type ActionState } from "@/components/admin/form-status";
import { keepInput } from "@/components/admin/keep-input";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { plainNote } from "@/lib/note-text";

export function NoteForm({ action, note, maxLength = 2000 }: { action: (state: ActionState, formData: FormData) => Promise<ActionState>; note: string | null; maxLength?: number }) {
  const [state, formAction, pending] = useActionState(action, {});
  const saved = plainNote(note);
  const [typed, setTyped] = useState(saved);
  // The saved note as this form last knew it, and whether it became another one under words that aren't saved yet.
  const [known, setKnown] = useState(saved);
  const [replaces, setReplaces] = useState(false);
  if (saved !== known) {
    const unsaved = typed !== known && plainNote(typed) !== saved;
    setKnown(saved);
    setReplaces(unsaved);
    if (!unsaved) setTyped(saved);
  }
  return (
    <form action={formAction} onSubmit={keepInput(formAction)} className="flex flex-col gap-3">
      <input type="hidden" name="was" value={saved} />
      {replaces ? (
        <p role="status" className="w-fit text-sm break-words whitespace-pre-wrap text-signal light:px-1">
          {saved ? `Somebody changed the note meanwhile. It says now: “${saved}”.` : "Somebody deleted the note meanwhile."} Yours takes its place when you save it.
        </p>
      ) : null}
      <Field>
        <FieldLabel className="sr-only" htmlFor="internal-note">Internal note</FieldLabel>
        <Textarea id="internal-note" name="note" rows={3} maxLength={maxLength} value={typed} onChange={(event) => setTyped(event.target.value)} placeholder="Customers never see this. E.g. wants delivery to Multan, call after 6pm." />
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="secondary" disabled={pending}>{pending ? "Saving…" : "Save note"}</Button>
        <FormStatus state={state} />
      </div>
    </form>
  );
}
