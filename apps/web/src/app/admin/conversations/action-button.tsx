"use client";

import { useActionState, useRef, useState } from "react";
import type { VariantProps } from "class-variance-authority";
import { FormStatus, type ActionState } from "@/components/admin/form-status";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button, type buttonVariants } from "@/components/ui/button";

type Variant = VariantProps<typeof buttonVariants>["variant"];
export type ConfirmText = { title: string; description?: string; cancelLabel?: string };

// The submit button of a form. With `confirm`, it first asks in an alert dialog and submits the form only on yes.
export function SubmitButton({ label, pendingLabel, pending, variant = "default", confirm }: { label: string; pendingLabel?: string; pending: boolean; variant?: Variant; confirm?: ConfirmText }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const text = pending ? (pendingLabel ?? label) : label;
  if (!confirm) {
    return (
      <Button type="submit" variant={variant} disabled={pending}>
        {text}
      </Button>
    );
  }
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger ref={trigger} render={<Button type="button" variant={variant} disabled={pending} />}>
        {text}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{confirm.title}</AlertDialogTitle>
          {confirm.description ? <AlertDialogDescription>{confirm.description}</AlertDialogDescription> : null}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{confirm.cancelLabel ?? "Go back"}</AlertDialogCancel>
          <AlertDialogAction
            variant={variant}
            onClick={() => {
              const form = trigger.current?.form;
              setOpen(false);
              form?.requestSubmit();
            }}
          >
            {label}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

// One button that runs a server action (resume the bot, mark a lead, delete data), with its result under it.
export function ConversationActionButton({
  action,
  label,
  pendingLabel,
  variant,
  confirm,
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  label: string;
  pendingLabel?: string;
  variant?: Variant;
  confirm?: ConfirmText;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="flex flex-col items-start gap-2">
      <SubmitButton label={label} pendingLabel={pendingLabel} pending={pending} variant={variant} confirm={confirm} />
      <FormStatus state={state} />
    </form>
  );
}
