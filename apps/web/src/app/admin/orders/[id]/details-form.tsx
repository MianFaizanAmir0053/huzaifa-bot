"use client";

import { useActionState, useId } from "react";
import { FormStatus, type ActionState } from "@/components/admin/form-status";
import { keepInput } from "@/components/admin/keep-input";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

const FIELDS = [
  { name: "name", label: "Name", maxLength: 120 },
  { name: "phone", label: "Phone", maxLength: 20, type: "tel" },
  { name: "address", label: "Address", maxLength: 400 },
  { name: "city", label: "City", maxLength: 80 },
  { name: "note", label: "Their note", maxLength: 400 },
] as const;

type DetailsFormProps = {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  details: Record<(typeof FIELDS)[number]["name"], string>;
  // As in order-steps.tsx.
  seen: string;
};

export function DetailsForm({ action, details, seen }: DetailsFormProps) {
  const [state, formAction, pending] = useActionState(action, {});
  const id = useId();
  return (
    <form action={formAction} onSubmit={keepInput(formAction)} className="flex w-full flex-col items-start gap-4 text-foreground">
      <input type="hidden" name="seen" value={seen} />
      {FIELDS.map(({ name, label, ...input }) => (
        <Field key={name}>
          <FieldLabel htmlFor={`${id}-${name}`}>{label}</FieldLabel>
          {/* A new key when the customer has changed it meanwhile: the field shows that, the others keep what was typed. */}
          <Input key={details[name]} id={`${id}-${name}`} name={name} defaultValue={details[name]} autoComplete="off" {...input} />
        </Field>
      ))}
      <Button type="submit" variant="secondary" disabled={pending}>{pending ? "Saving…" : "Save"}</Button>
      <FormStatus state={state} />
    </form>
  );
}
