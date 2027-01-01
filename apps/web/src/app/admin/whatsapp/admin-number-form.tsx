"use client";

import { startTransition, useActionState } from "react";
import { FormStatus } from "@/components/admin/form-status";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { formatPhone } from "@/lib/phone";
import { saveAdminNumberAction } from "./actions";

// `number`: where the alerts go now. `botNumber`: the one the bot itself is linked to, when that is known.
export function AdminNumberForm({ number, botNumber }: { number?: string; botNumber?: string }) {
  const [state, save, saving] = useActionState(saveAdminNumberAction, {});

  return (
    <form
      className="flex flex-col gap-4"
      action={save}
      onSubmit={(event) => {
        // Sent by hand, so the field keeps what was typed.
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => save(data));
      }}
    >
      <Field>
        <FieldLabel htmlFor="admin-number">WhatsApp number</FieldLabel>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input id="admin-number" name="adminNumber" inputMode="tel" autoComplete="off" required maxLength={24} placeholder="0300 1234567" defaultValue={number && formatPhone(number)} aria-describedby="admin-number-help" className="sm:max-w-xs" />
          <Button type="submit" disabled={saving}>{saving ? <><Spinner aria-hidden="true" /> Saving…</> : "Save number"}</Button>
        </div>
        <FieldDescription id="admin-number-help">
          {number && number === botNumber
            ? "This is the bot's own number. Its alerts arrive in the chat with yourself (You), where the phone may not ring. To be sure you hear them, use another phone's number."
            : "When you save, the bot sends it a test message."}
        </FieldDescription>
      </Field>
      <FormStatus state={state} />
    </form>
  );
}
