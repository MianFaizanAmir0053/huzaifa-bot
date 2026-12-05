"use client";

import { useActionState, useId } from "react";
import type { VariantProps } from "class-variance-authority";
import { SubmitButton, type ConfirmText } from "../conversations/action-button";
import { FormStatus, type ActionState } from "@/components/admin/form-status";
import type { buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

// One order step (confirm, pack, ship, deliver, cancel): an optional detail, "tell the customer" and a button.
export function OrderActionForm({
  action,
  label,
  pendingLabel,
  variant = "default",
  extraLabel,
  extraPlaceholder,
  extraMaxLength = 200,
  confirm,
  notifyByDefault = true,
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  label: string;
  pendingLabel: string;
  variant?: VariantProps<typeof buttonVariants>["variant"];
  // e.g. tracking number or cancellation reason
  extraLabel?: string;
  extraPlaceholder?: string;
  extraMaxLength?: number;
  // Asked in a dialog before the step runs.
  confirm?: ConfirmText;
  notifyByDefault?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const id = useId();
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <FieldGroup className="gap-4">
        {extraLabel ? (
          <Field className="max-w-md">
            <FieldLabel htmlFor={`${id}-extra`}>{extraLabel}</FieldLabel>
            <Input id={`${id}-extra`} name="extra" maxLength={extraMaxLength} placeholder={extraPlaceholder} />
          </Field>
        ) : null}
        <Field orientation="horizontal">
          {/* Base UI renders a hidden native checkbox named "notify": it posts "on" when ticked, nothing when not. */}
          <Checkbox id={`${id}-notify`} name="notify" defaultChecked={notifyByDefault} />
          <FieldLabel htmlFor={`${id}-notify`} className="font-normal">
            Tell the customer on WhatsApp
          </FieldLabel>
        </Field>
      </FieldGroup>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton label={label} pendingLabel={pendingLabel} pending={pending} variant={variant} confirm={confirm} />
        <FormStatus state={state} />
      </div>
    </form>
  );
}
