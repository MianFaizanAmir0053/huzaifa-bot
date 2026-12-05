"use client";

import { startTransition, useActionState, useEffect, useId, useRef } from "react";
import { PASSWORD_MAX, PASSWORD_MIN } from "@/auth/roles";
import { FormStatus, type ActionState } from "@/components/admin/form-status";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";

export function PasswordForm({ email, action }: { email: string; action: (state: ActionState, formData: FormData) => Promise<ActionState> }) {
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [state, formAction, pending] = useActionState(action, {});

  // Emptied once it's changed; a rejected try keeps what was typed.
  useEffect(() => {
    if (state.message) formRef.current?.reset();
  }, [state]);

  return (
    <form
      ref={formRef}
      action={formAction}
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => formAction(data));
      }}
    >
      <Card>
        <CardHeader>
          <CardTitle>Change password</CardTitle>
          <CardDescription>Your other phones and computers are signed out afterwards.</CardDescription>
        </CardHeader>
        <CardContent>
          {/* Tells password managers whose password this is. */}
          <input type="text" name="username" autoComplete="username" value={email} readOnly hidden />
          <FieldGroup className="max-w-sm">
            <Field>
              <FieldLabel htmlFor={`${id}-current`}>Current password</FieldLabel>
              <Input id={`${id}-current`} name="current" type="password" required autoComplete="current-password" />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-password`}>New password</FieldLabel>
              <Input id={`${id}-password`} name="password" type="password" required minLength={PASSWORD_MIN} maxLength={PASSWORD_MAX} autoComplete="new-password" aria-describedby={`${id}-hint`} />
              <FieldDescription id={`${id}-hint`}>At least {PASSWORD_MIN} characters. A few words you&apos;ll remember work well.</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-confirm`}>New password again</FieldLabel>
              <Input id={`${id}-confirm`} name="confirm" type="password" required minLength={PASSWORD_MIN} maxLength={PASSWORD_MAX} autoComplete="new-password" />
            </Field>
          </FieldGroup>
        </CardContent>
        <CardFooter className="flex flex-col items-start gap-3 border-t py-4">
          <Button type="submit" disabled={pending}>
            {pending ? <Spinner aria-hidden data-icon="inline-start" /> : null}
            {pending ? "Changing…" : "Change password"}
          </Button>
          <FormStatus state={state} />
        </CardFooter>
      </Card>
    </form>
  );
}
