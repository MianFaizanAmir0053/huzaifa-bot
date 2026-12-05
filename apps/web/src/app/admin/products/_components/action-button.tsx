"use client";

import { useActionState, useRef, useState } from "react";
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
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

type Variant = "primary" | "secondary" | "danger" | "icon";

const BUTTON: Record<Variant, { variant: "default" | "outline" | "destructive" | "ghost"; size: "default" | "icon-sm" }> = {
  primary: { variant: "default", size: "default" },
  secondary: { variant: "outline", size: "default" },
  danger: { variant: "destructive", size: "default" },
  icon: { variant: "ghost", size: "icon-sm" },
};

// One server action behind one button, with its result under it. With confirmText the button asks first.
export function ActionButton({
  action,
  label,
  pendingLabel,
  variant = "primary",
  confirmText,
  ariaLabel,
  children,
  className,
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  label?: string;
  pendingLabel?: string;
  variant?: Variant;
  confirmText?: string;
  ariaLabel?: string;
  children?: React.ReactNode;
  className?: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const [confirming, setConfirming] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const { variant: buttonVariant, size } = BUTTON[variant];

  const content = (
    <>
      {pending ? <Spinner aria-hidden data-icon="inline-start" /> : children}
      {label ? (pending ? pendingLabel ?? label : label) : null}
    </>
  );

  return (
    <form ref={formRef} action={formAction} className={cn("flex flex-col items-start gap-1.5", className)}>
      {confirmText ? (
        <AlertDialog open={confirming} onOpenChange={setConfirming}>
          <AlertDialogTrigger disabled={pending} aria-label={ariaLabel} render={<Button type="button" variant={buttonVariant} size={size} />}>
            {content}
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{label ?? ariaLabel}</AlertDialogTitle>
              <AlertDialogDescription>{confirmText}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                variant={variant === "danger" || variant === "icon" ? "destructive" : "default"}
                onClick={() => {
                  setConfirming(false);
                  formRef.current?.requestSubmit();
                }}
              >
                {label ?? ariaLabel}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : (
        <Button type="submit" variant={buttonVariant} size={size} disabled={pending} aria-label={ariaLabel}>
          {content}
        </Button>
      )}
      <FormStatus state={state} />
    </form>
  );
}
