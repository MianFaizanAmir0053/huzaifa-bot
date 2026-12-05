"use client";

import { UserPlus } from "lucide-react";
import { startTransition, useActionState, useEffect, useId, useRef } from "react";
import { FormStatus } from "@/components/admin/form-status";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import type { TeamActionState } from "../actions";
import { TemporaryPassword } from "./temporary-password";

export function AddStaffForm({ action, loginUrl }: { action: (state: TeamActionState, formData: FormData) => Promise<TeamActionState>; loginUrl: string }) {
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [state, formAction, pending] = useActionState(action, {});

  // Cleared once they're added; a rejected try keeps what was typed.
  useEffect(() => {
    if (state.password) formRef.current?.reset();
  }, [state]);

  return (
    <div className="flex flex-col gap-4">
      <form
        ref={formRef}
        action={formAction}
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          startTransition(() => formAction(data));
        }}
        className="flex flex-wrap items-end gap-2"
      >
        <Field className="max-w-sm min-w-56 flex-1">
          <FieldLabel htmlFor={`${id}-email`}>Their email</FieldLabel>
          <Input id={`${id}-email`} name="email" type="email" required maxLength={320} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="name@gmail.com" />
        </Field>
        <Button type="submit" disabled={pending}>
          {pending ? <Spinner aria-hidden data-icon="inline-start" /> : <UserPlus data-icon="inline-start" aria-hidden="true" />}
          {pending ? "Adding…" : "Add staff"}
        </Button>
      </form>
      <FormStatus state={state} />
      {state.password && state.email ? <TemporaryPassword email={state.email} password={state.password} loginUrl={loginUrl} /> : null}
    </div>
  );
}
